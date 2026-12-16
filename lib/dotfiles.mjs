// Shared helpers for install.mjs, install-agents.mjs, init-project.mjs, uninstall.mjs, export.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (Number(process.versions.node.split('.')[0]) < 18) {
  console.error(`Node.js 18+ is required (found ${process.version}).`);
  process.exit(1);
}

export const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const HOME = os.homedir();
export const IS_WIN = process.platform === 'win32';
export const manual = [];

export function stamp() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
export const step = msg => console.log(`\n\x1b[36m== ${msg}\x1b[0m`);
export function printManual(title = 'Needs manual follow-up') {
  if (!manual.length) return;
  console.log(`\n\x1b[33m${title}:`);
  for (const m of manual) console.log(`  - ${m}`);
  process.stdout.write('\x1b[0m');
}

export const exists = p => fs.existsSync(p);
export const readText = p => exists(p) ? fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '') : '';
export const lf = s => s.replace(/\r\n/g, '\n');
export function writeText(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
// All files under dir, recursively
export function listFiles(dir) {
  if (!exists(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? listFiles(path.join(dir, e.name)) : e.isFile() ? [path.join(dir, e.name)] : []);
}
export const listDirs = dir => exists(dir)
  ? fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(dir, e.name)) : [];

// Executable on PATH (with PATHEXT on Windows), or null
export function which(cmd) {
  const exts = IS_WIN ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const f = path.join(dir, cmd + ext);
      try { if (fs.statSync(f).isFile()) return f; } catch { /* not here */ }
    }
  }
  return null;
}
// Run a command, output to the console. Node refuses to spawn .cmd/.bat without a shell.
export function run(cmd, args, opts = {}) {
  const exe = which(cmd) ?? cmd;
  const shell = IS_WIN && /\.(cmd|bat)$/i.test(exe);
  return spawnSync(shell ? `"${exe}"` : exe, args, { stdio: 'inherit', shell, ...opts });
}

// Git Bash location differs per machine (machine vs user scope, custom dir). Windows only.
export function findGitBash() {
  if (!IS_WIN) return null;
  const cands = [];
  const git = which('git');
  if (git) cands.push(path.join(path.dirname(path.dirname(git)), 'bin'));
  const machine = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin');
  cands.push(machine);
  if (process.env.LOCALAPPDATA) cands.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'bin'));
  const bin = cands.find(c => exists(path.join(c, 'bash.exe'))) ?? machine;
  return path.join(bin, 'bash.exe');
}

// Claude Code accepts // and /* */ comments and trailing commas in settings files
export function parseJsonc(text, label = 'JSON') {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1); i = j;
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (ch === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2); if (i < 0) i = text.length; else i++;
    } else out += ch;
  }
  try { return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1')); }
  catch (e) { throw new Error(`${label}: ${e.message}`); }
}

// Repo files hold {{HOME}}-style tokens so they work for any user. {{GIT_BASH_JSON}} (Claude
// settings, env.CLAUDE_CODE_GIT_BASH_PATH) only means something on Windows: elsewhere the key is dropped.
export function render(text) {
  text = text.replaceAll('{{HOME_JSON}}', HOME.replaceAll('\\', '\\\\'))
    .replaceAll('{{HOME_FWD}}', HOME.replaceAll('\\', '/'))
    .replaceAll('{{HOME}}', HOME);
  if (!text.includes('{{GIT_BASH_JSON}}')) return text;
  if (IS_WIN) return text.replaceAll('{{GIT_BASH_JSON}}', findGitBash().replaceAll('\\', '\\\\'));
  const o = parseJsonc(text, 'settings');
  if (o.env) {
    delete o.env.CLAUDE_CODE_GIT_BASH_PATH;
    if (!Object.keys(o.env).length) delete o.env;
  }
  return JSON.stringify(o, null, 2) + '\n';
}

// Path of the current user's Windows PowerShell profile ($PROFILE), or null
export function psProfile() {
  if (!IS_WIN) return null;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', '$PROFILE'], { encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null;
}
