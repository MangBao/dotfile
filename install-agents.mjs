#!/usr/bin/env node
// Machine-wide team rules and skills for Claude Code, Cursor and Antigravity. Any OS. Safe to re-run.
// Called by install.mjs; can also run on its own.
//   node install-agents.mjs [--policy light|full] [--claude-dir <dir>]...
//   --policy light  guard hook that only blocks rm -rf, git reset --hard and DROP / TRUNCATE
//   --policy full   (or --with-policy) every guard rule, and the rules that restrict agents. Default: off
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import {
  REPO, HOME, manual, stamp, step, printManual, exists, readText, writeText, listFiles, listDirs, which, render,
  claudeDirs, withoutPolicyRules, hasPolicyRules, POLICY_OPTIONS, policyLevel, parseJsonc,
} from './lib/dotfiles.mjs';

const { values: opt } = parseArgs({ options: {
  ...POLICY_OPTIONS,
  'claude-dir': { type: 'string', multiple: true, default: [] },
} });
const level = policyLevel(opt), policy = level === 'full', guard = level !== 'off';
const guardDir = path.join(HOME, '.agent-guard');
const backupDir = path.join(guardDir, `backup-${stamp()}`);

// Backups are named by path relative to HOME, separators -> '_' (uninstall.mjs relies on this)
function backupFile(p) {
  if (!exists(p)) return;
  fs.mkdirSync(backupDir, { recursive: true });
  fs.copyFileSync(p, path.join(backupDir, path.relative(HOME, p).replace(/[\\/:]/g, '_')));
}
function installText(src, dst, edit = t => t) {
  const text = edit(render(readText(src)));
  if (exists(dst) && readText(dst) === text) { console.log(`  unchanged ${dst}`); return; }
  backupFile(dst);
  writeText(dst, text);
  console.log(`  wrote ${dst}`);
}
// Add our hook entries to a hooks file. Hooks of other tools in it are kept.
const isOurs = e => JSON.stringify(e).includes('/.agent-guard/guard.mjs');
function installHookFile(src, dst, tool) {
  if (!exists(dst) || !readText(dst).trim()) { installText(src, dst); return; }
  const ours = parseJsonc(render(readText(src)), src);
  let cur;
  try { cur = parseJsonc(readText(dst), dst); }
  catch (e) { manual.push(`${tool}: ${e.message}: hook not installed, fix the file and re-run`); return; }
  const before = JSON.stringify(cur);
  if (ours.hooks) { // Cursor: { version, hooks: { event: [entries] } }
    cur.version ??= ours.version;
    cur.hooks ??= {};
    for (const [event, entries] of Object.entries(ours.hooks)) {
      const have = cur.hooks[event] ?? [];
      if (JSON.stringify(have.filter(isOurs)) !== JSON.stringify(entries)) cur.hooks[event] = [...have.filter(e => !isOurs(e)), ...entries];
    }
  } else if (JSON.stringify(cur['agent-guard']) !== JSON.stringify(ours['agent-guard'])) Object.assign(cur, ours); // Antigravity: one block per tool
  if (JSON.stringify(cur) === before) { console.log(`  unchanged ${dst}`); return; }
  backupFile(dst);
  writeText(dst, JSON.stringify(cur, null, 2) + '\n');
  console.log(`  updated ${dst} (other hooks kept)`);
}

if (guard) {
  step(`Guard script (${level})`);
  if (!which('node')) manual.push('node not on PATH: the hooks need Node.js on PATH');
  for (const f of ['guard.mjs', 'agentignore.mjs', 'policy.json']) {
    installText(path.join(REPO, 'agents', 'guard', f === 'policy.json' && !policy ? 'policy.light.json' : f), path.join(guardDir, f));
  }
}

step('Team rules');
// claude/CLAUDE.md is the single source; install.mjs already copies it to the Claude folders
const geminiMd = path.join(HOME, '.gemini', 'GEMINI.md');
installText(path.join(REPO, 'claude', 'CLAUDE.md'), geminiMd,
  policy || hasPolicyRules(readText(geminiMd)) ? undefined : withoutPolicyRules);
manual.push('Cursor: global User Rules are not file-based. Paste claude/CLAUDE.md into Cursor Settings > Rules > User Rules (projects get them via AGENTS.md).');

step('Team skills');
const skillTargets = [
  ...claudeDirs(opt['claude-dir']).map(d => path.join(d, 'skills')), // Claude Code, one per account
  path.join(HOME, '.agents', 'skills'),              // Cursor (and other Agent Skills tools)
  path.join(HOME, '.gemini', 'config', 'skills'),    // Antigravity app / CLI
  path.join(HOME, '.gemini', 'antigravity', 'skills'), // Antigravity IDE
];
for (const skill of listDirs(path.join(REPO, 'agents', 'skills'))) {
  for (const t of skillTargets) {
    for (const f of listFiles(skill)) installText(f, path.join(t, path.basename(skill), path.relative(skill, f)));
  }
}

step('Global git ignore');
// Files that agents write into a repo but that belong to this machine only. Repos themselves are not touched.
const IGNORE = ['task_plan.md', 'findings.md', 'progress.md', '.planning/', 'graphify-out/', 'CLAUDE.local.md'];
if (!which('git')) manual.push('git not on PATH: global git ignore not set');
else {
  const set = spawnSync('git', ['config', '--global', '--type=path', 'core.excludesFile'], { encoding: 'utf8' }).stdout.trim();
  const file = set ? path.resolve(HOME, set) : path.join(process.env.XDG_CONFIG_HOME || path.join(HOME, '.config'), 'git', 'ignore');
  const cur = readText(file), have = cur.split(/\r?\n/).map(l => l.trim());
  const add = IGNORE.filter(l => !have.includes(l));
  if (!add.length) console.log(`  unchanged ${file}`);
  else {
    backupFile(file);
    writeText(file, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}# AI agent working files (dotfiles)\n${add.join('\n')}\n`);
    console.log(`  added to ${file}: ${add.join(', ')}`);
  }
}

if (guard) {
  step('Hooks (Cursor, Antigravity)');
  installHookFile(path.join(REPO, 'agents', 'hooks', 'cursor.hooks.json'), path.join(HOME, '.cursor', 'hooks.json'), 'Cursor');
  installHookFile(path.join(REPO, 'agents', 'hooks', 'antigravity.hooks.json'), path.join(HOME, '.gemini', 'config', 'hooks.json'), 'Antigravity');
  if (policy) manual.push('Antigravity: Settings > enable Strict mode, and add the deny list from README.md, Antigravity (hooks may not fire in the IDE).');

  step('Self-test');
  const testCmd = policy ? 'cat .env' : 'rm -rf x';
  const r = spawnSync(process.execPath, [path.join(guardDir, 'guard.mjs'), 'claude'],
    { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: testCmd } }), encoding: 'utf8' });
  if (r.status === 2) console.log('\x1b[32m  guard blocks "' + testCmd + '": OK\x1b[0m');
  else manual.push(`guard self-test failed (exit ${r.status}): ${(r.stderr || r.stdout || '').trim()}`);
}

step('Agents done');
if (exists(backupDir)) console.log(`Previous files backed up to ${backupDir}`);
console.log('Restart Cursor and Antigravity so they reload hooks, rules and skills.');
printManual('Agents - needs manual follow-up');
