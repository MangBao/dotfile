#!/usr/bin/env node
// One chat history for every Claude account on this machine: <account>/projects becomes a link to ~/.claude/projects.
// Sign-in, settings, plugins and MCP stay separate. Existing chats are merged first and nothing is deleted.
//   node share-history.mjs --claude-dir <dir>... [--dry-run]        usually: .\dot share-history
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { HOME, listFiles, stamp } from './lib/dotfiles.mjs';

const stat = p => { try { return fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const real = p => { try { return fs.realpathSync(p); } catch { return null; } };

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
// Claude Code writes <config dir>/sessions/<pid>.json for each running session.
export function runningSessions(dir) {
  let files = [];
  try { files = fs.readdirSync(path.join(dir, 'sessions')).filter(f => f.endsWith('.json')); } catch { return []; }
  return files.flatMap(f => {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', f), 'utf8'));
      return Number.isInteger(s.pid) && alive(s.pid) ? [{ pid: s.pid, cwd: s.cwd, name: s.name }] : [];
    } catch { return []; }
  });
}

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  const { atime, mtime } = fs.statSync(from);
  fs.utimesSync(to, atime, mtime);   // Claude Code cleans up old chats by file age
}

// Copies what target lacks or has an older version of. A replaced file is kept in backup.
export function merge(source, target, backup, dryRun = false) {
  const done = { added: 0, replaced: 0, kept: 0 };
  for (const file of listFiles(source)) {
    const rel = path.relative(source, file), to = path.join(target, rel), old = stat(to);
    if (old && fs.statSync(file).mtimeMs <= old.mtimeMs) { done.kept++; continue; }
    if (old && !dryRun) copy(to, path.join(backup, rel));
    if (!dryRun) copy(file, to);
    done[old ? 'replaced' : 'added']++;
  }
  return done;
}

export function shareHistory(dirs, { shared = path.join(HOME, '.claude', 'projects'), dryRun = false, log = console.log } = {}) {
  const todo = [];
  for (const dir of dirs) {
    const projects = path.join(dir, 'projects');
    if (path.resolve(projects) === path.resolve(shared)) continue;
    if (!stat(dir)) throw new Error(`Không thấy thư mục ${dir}`);
    if (!stat(projects)?.isSymbolicLink()) { todo.push(projects); continue; }
    if (!real(projects) || !real(shared) || path.relative(real(projects), real(shared)) !== '') throw new Error(`${projects} đang liên kết tới chỗ khác, không phải ${shared}`);
    log(`${projects}: đã dùng chung, bỏ qua.`);
  }
  if (!todo.length) return;
  const running = [...new Set([path.dirname(shared), ...dirs])].flatMap(runningSessions);
  if (running.length && !dryRun) {
    throw new Error(`Claude Code còn đang chạy, hãy đóng hết rồi chạy lại:\n${running.map(s => `  PID ${s.pid}  ${s.name ?? ''}  ${s.cwd ?? ''}`).join('\n')}`);
  }
  const at = stamp(), backup = `${shared}-backup-${at}`;
  if (!dryRun) fs.mkdirSync(shared, { recursive: true });
  for (const projects of todo) {
    const kept = `${projects}-backup-${at}`, had = stat(projects);
    if (had) {
      const n = merge(projects, shared, backup, dryRun);
      log(`${projects}: ${dryRun ? 'sẽ thêm' : 'đã thêm'} ${n.added} file, thay ${n.replaced} file cũ hơn, bỏ qua ${n.kept} file đã có.`);
    }
    if (dryRun) { log(`  sẽ liên kết tới ${shared}`); continue; }
    if (had) fs.renameSync(projects, kept);
    try { fs.symlinkSync(shared, projects, 'junction'); } catch (e) { if (had) fs.renameSync(kept, projects); throw e; }
    log(`  đã liên kết tới ${shared}${had ? `\n  bản gốc: ${kept}` : ''}`);
  }
}

// The history is shared, so the account with the shortest retention decides for all.
export function retention(dirs) {
  return dirs.map(dir => {
    let days;
    try { days = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').replace(/^\uFEFF/, '')).cleanupPeriodDays; } catch { /* no settings */ }
    return { dir, days: days ?? 30 };
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  try {
    const { values: opt } = parseArgs({ options: { 'claude-dir': { type: 'string', multiple: true, default: [] }, 'dry-run': { type: 'boolean', default: false } } });
    if (!opt['claude-dir'].length) throw new Error('Dùng: .\\dot share-history [--dry-run]');
    const dirs = opt['claude-dir'].map(d => path.resolve(d.replace(/^~(?=$|[\\/])/, () => HOME)));
    shareHistory(dirs, { dryRun: opt['dry-run'] });
    const kept = retention([path.join(HOME, '.claude'), ...dirs]);
    console.log('\nThời gian giữ chat (cleanupPeriodDays, mức ngắn nhất áp dụng cho tất cả):');
    for (const { dir, days } of kept) console.log(`  ${days} ngày  ${dir}`);
    if (kept.some(k => k.days < 365)) console.log('Muốn giữ lâu hơn: thêm "cleanupPeriodDays": 365 vào settings.json của các thư mục trên.');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
