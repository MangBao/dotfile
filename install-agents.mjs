#!/usr/bin/env node
// Machine-wide agent policy for Claude Code, Cursor and Antigravity: shared guard hook,
// team rules and team skills. Any OS. Safe to re-run. Called by install.mjs; can also run on its own.
//   node install-agents.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  REPO, HOME, manual, stamp, step, printManual, exists, readText, writeText, listFiles, listDirs, which, render,
} from './lib/dotfiles.mjs';

const guardDir = path.join(HOME, '.agent-guard');
const backupDir = path.join(guardDir, `backup-${stamp()}`);

// Backups are named by path relative to HOME, separators -> '_' (uninstall.mjs relies on this)
function backupFile(p) {
  if (!exists(p)) return;
  fs.mkdirSync(backupDir, { recursive: true });
  fs.copyFileSync(p, path.join(backupDir, path.relative(HOME, p).replace(/[\\/:]/g, '_')));
}
function installText(src, dst) {
  const text = render(readText(src));
  if (exists(dst) && readText(dst) === text) { console.log(`  unchanged ${dst}`); return; }
  backupFile(dst);
  writeText(dst, text);
  console.log(`  wrote ${dst}`);
}
function installHookFile(src, dst, tool) {
  if (exists(dst) && !readText(dst).includes('agent-guard')) {
    manual.push(`${tool}: ${dst} had other hooks; it was replaced (old copy in ${backupDir}). Merge them back if needed.`);
  }
  installText(src, dst);
}

step('Guard script');
if (!which('node')) manual.push('node not on PATH: the hooks need Node.js on PATH');
for (const f of ['guard.mjs', 'agentignore.mjs', 'policy.json']) {
  installText(path.join(REPO, 'agents', 'guard', f), path.join(guardDir, f));
}

step('Team rules');
// claude/CLAUDE.md is the single source; install.mjs already copies it to ~/.claude/CLAUDE.md
installText(path.join(REPO, 'claude', 'CLAUDE.md'), path.join(HOME, '.gemini', 'GEMINI.md'));
manual.push('Cursor: global User Rules are not file-based. Paste claude/CLAUDE.md into Cursor Settings > Rules > User Rules (projects get them via AGENTS.md).');

step('Team skills');
const skillTargets = [
  path.join(HOME, '.claude', 'skills'),              // Claude Code
  path.join(HOME, '.agents', 'skills'),              // Cursor (and other Agent Skills tools)
  path.join(HOME, '.gemini', 'config', 'skills'),    // Antigravity app / CLI
  path.join(HOME, '.gemini', 'antigravity', 'skills'), // Antigravity IDE
];
for (const skill of listDirs(path.join(REPO, 'agents', 'skills'))) {
  for (const t of skillTargets) {
    for (const f of listFiles(skill)) installText(f, path.join(t, path.basename(skill), path.relative(skill, f)));
  }
}

step('Hooks (Cursor, Antigravity)');
installHookFile(path.join(REPO, 'agents', 'hooks', 'cursor.hooks.json'), path.join(HOME, '.cursor', 'hooks.json'), 'Cursor');
installHookFile(path.join(REPO, 'agents', 'hooks', 'antigravity.hooks.json'), path.join(HOME, '.gemini', 'config', 'hooks.json'), 'Antigravity');
manual.push('Antigravity: Settings > enable Strict mode, and add the deny list from agents/README.md (hooks may not fire in the IDE).');

step('Self-test');
const r = spawnSync(process.execPath, [path.join(guardDir, 'guard.mjs'), 'claude'],
  { input: '{"tool_name":"Bash","tool_input":{"command":"cat .env"}}', encoding: 'utf8' });
if (r.status === 2) console.log('\x1b[32m  guard blocks "cat .env": OK\x1b[0m');
else manual.push(`guard self-test failed (exit ${r.status}): ${(r.stderr || r.stdout || '').trim()}`);

step('Agents done');
if (exists(backupDir)) console.log(`Previous files backed up to ${backupDir}`);
console.log('Restart Cursor and Antigravity so they reload hooks, rules and skills.');
printManual('Agents - needs manual follow-up');
