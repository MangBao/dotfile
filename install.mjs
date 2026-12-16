#!/usr/bin/env node
// Claude Code config (settings.json, CLAUDE.md, hooks), plugins, then the agent policy
// (install-agents.mjs). Any OS. Safe to re-run.
// install.ps1 (Windows) and install.sh (macOS / Linux) install the apps first, then call this.
//   node install.mjs [--skip-plugins] [--skip-agents]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import {
  REPO, HOME, IS_WIN, manual, stamp, step, printManual, exists, readText, writeText, listFiles, which, run,
  render, parseJsonc,
} from './lib/dotfiles.mjs';

const { values: opt } = parseArgs({ options: { 'skip-plugins': { type: 'boolean' }, 'skip-agents': { type: 'boolean' } } });
const srcClaude = path.join(REPO, 'claude');
const claudeDir = path.join(HOME, '.claude');
const backupDir = path.join(claudeDir, `backup-${stamp()}`);

// Write the rendered repo file; an existing different file is first copied to backup-<stamp>/<name>
function installConfig(src, dst) {
  const text = render(readText(src));
  if (exists(dst) && readText(dst) === text) { console.log(`  unchanged ${dst}`); return; }
  if (exists(dst)) {
    fs.mkdirSync(backupDir, { recursive: true });
    fs.copyFileSync(dst, path.join(backupDir, path.basename(dst)));
  }
  writeText(dst, text);
  if (!IS_WIN && dst.endsWith('.sh')) fs.chmodSync(dst, 0o755);
  console.log(`  wrote ${dst}`);
}

step('Claude Code config');
const settingsSrc = path.join(srcClaude, 'settings.json');
const settingsDst = path.join(claudeDir, 'settings.json');
if (exists(settingsSrc)) installConfig(settingsSrc, settingsDst);
else if (!exists(settingsDst)) installConfig(path.join(srcClaude, 'settings.base.json'), settingsDst);
else console.log('  no exported settings.json in repo; existing settings left untouched');
installConfig(path.join(srcClaude, 'CLAUDE.md'), path.join(claudeDir, 'CLAUDE.md'));
for (const f of listFiles(path.join(srcClaude, 'hooks'))) {
  installConfig(f, path.join(claudeDir, 'hooks', path.basename(f)));
}

if (!opt['skip-plugins']) {
  step('Claude Code plugins');
  if (!which('claude')) {
    manual.push('claude CLI not on PATH; open a new terminal and re-run');
  } else {
    const marketsFile = path.join(srcClaude, 'plugins', 'known_marketplaces.json');
    if (exists(marketsFile)) {
      for (const [name, m] of Object.entries(parseJsonc(render(readText(marketsFile)), marketsFile))) {
        const src = m.source ?? {};
        const target = src.source === 'github' ? src.repo : ['git', 'url'].includes(src.source) ? src.url : null;
        if (!target) { console.log(`  skip marketplace ${name} (source: ${src.source})`); continue; }
        console.log(`  marketplace ${name} <- ${target}`);
        if (run('claude', ['plugin', 'marketplace', 'add', target]).status !== 0) manual.push(`/plugin marketplace add ${target}`);
      }
    }
    if (exists(settingsDst)) {
      const cfg = parseJsonc(readText(settingsDst), settingsDst);
      for (const [name, on] of Object.entries(cfg.enabledPlugins ?? {})) {
        if (on !== true) continue;
        console.log(`  plugin ${name}`);
        if (run('claude', ['plugin', 'install', name]).status !== 0) manual.push(`/plugin install ${name}`);
      }
    }
  }
}

if (!opt['skip-agents']) {
  const r = spawnSync(process.execPath, [path.join(REPO, 'install-agents.mjs')], { stdio: 'inherit' });
  if (r.status !== 0) manual.push(`install-agents.mjs failed (exit ${r.status})`);
}

step('Done');
if (exists(backupDir)) console.log(`Previous files backed up to ${backupDir}`);
console.log('Next: open a new terminal, run "claude" and log in, then /doctor.');
printManual();
