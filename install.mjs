#!/usr/bin/env node
// Claude Code config (settings.json, CLAUDE.md, hooks) and plugins for every Claude account folder, then
// team rules / skills (install-agents.mjs) and MCP servers (install-mcp.mjs). Any OS. Safe to re-run.
// install.ps1 (Windows) and install.sh (macOS / Linux) install the apps first, then call this.
//   node install.mjs [--policy light|full] [--skip-plugins] [--skip-agents] [--skip-mcp] [--claude-dir <dir>]...
//   --policy light  guard hook that only blocks rm -rf, git reset --hard and DROP / TRUNCATE
//   --policy full   (or --with-policy) guard with every rule, permissions / deny rules, guard plugins,
//                  security rules. Off by default. Running without it never removes a policy that is
//                  already installed (use uninstall.mjs for that).
//   --claude-dir   Claude config folder; default: every ~/.claude-<name> in use, and ~/.claude
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import {
  REPO, IS_WIN, manual, stamp, step, printManual, exists, readText, writeText, listFiles, which, run,
  render, parseJsonc, claudeDirs, claudeEnv, withoutPolicyRules, hasPolicyRules, POLICY_PLUGINS,
  POLICY_OPTIONS, policyLevel,
} from './lib/dotfiles.mjs';

const { values: opt } = parseArgs({ options: {
  ...POLICY_OPTIONS,
  'skip-plugins': { type: 'boolean' },
  'skip-agents': { type: 'boolean' },
  'skip-mcp': { type: 'boolean' },
  'claude-dir': { type: 'string', multiple: true, default: [] },
} });
const level = policyLevel(opt), policy = level === 'full', guard = level !== 'off';
const srcClaude = path.join(REPO, 'claude');
const dirs = claudeDirs(opt['claude-dir']);
const backupName = `backup-${stamp()}`;

// Write text; an existing different file is first copied to <claude dir>/backup-<stamp>/<name>
function installConfig(text, dst, claudeDir) {
  const backupDir = path.join(claudeDir, backupName);
  if (exists(dst) && readText(dst) === text) { console.log(`  unchanged ${dst}`); return; }
  if (exists(dst)) {
    fs.mkdirSync(backupDir, { recursive: true });
    fs.copyFileSync(dst, path.join(backupDir, path.basename(dst)));
  }
  writeText(dst, text);
  if (!IS_WIN && dst.endsWith('.sh')) fs.chmodSync(dst, 0o755);
  console.log(`  wrote ${dst}`);
}

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
// Add what is missing in cur; values already there win, arrays are joined
function mergeMissing(cur, add) {
  for (const [k, v] of Object.entries(add)) {
    if (!(k in cur)) cur[k] = structuredClone(v);
    else if (isObj(cur[k]) && isObj(v)) mergeMissing(cur[k], v);
    else if (Array.isArray(cur[k]) && Array.isArray(v)) {
      const have = new Set(cur[k].map(e => JSON.stringify(e)));
      cur[k].push(...v.filter(e => !have.has(JSON.stringify(e))));
    }
  }
  return cur;
}
function dropGuardHooks(s) {
  for (const [event, groups] of Object.entries(s.hooks ?? {})) {
    s.hooks[event] = groups.map(g => ({ ...g, hooks: (g.hooks ?? []).filter(h => !String(h.command).includes('agent-guard')) }))
      .filter(g => g.hooks.length);
    if (!s.hooks[event].length) delete s.hooks[event];
  }
  if (s.hooks && !Object.keys(s.hooks).length) delete s.hooks;
  return s;
}
// Settings this repo wants. settings.json is the exported copy, settings.base.json holds the policy part.
function repoSettings() {
  const read = f => exists(f) ? parseJsonc(render(readText(f)), f) : {};
  const base = read(path.join(srcClaude, 'settings.base.json'));
  const s = mergeMissing(dropGuardHooks(read(path.join(srcClaude, 'settings.json'))), { env: base.env ?? {} });
  if (policy) return mergeMissing(s, base);
  delete s.permissions;
  if (guard) mergeMissing(s, { hooks: base.hooks, permissions: { ask: base.permissions?.ask ?? [] } });
  for (const id of POLICY_PLUGINS) {
    delete s.enabledPlugins?.[id];
    // the marketplace that only carries the guard plugin
    if (id.startsWith('cc-safety-net@')) delete s.extraKnownMarketplaces?.[id.split('@')[1]];
  }
  return s;
}

console.log(`Agent policy: ${level}${guard ? '' : ' (--policy light or --policy full installs one)'}`);
for (const claudeDir of dirs) {
  step(`Claude Code config: ${claudeDir}`);
  const settingsDst = path.join(claudeDir, 'settings.json');
  let cfg = repoSettings();
  try {
    // Existing settings are kept: only missing values are added
    if (exists(settingsDst)) {
      const cur = parseJsonc(readText(settingsDst), settingsDst), before = JSON.stringify(cur);
      if (level === 'light' && cur.permissions?.deny?.includes('Bash(git commit:*)')) {
        manual.push(`${settingsDst} still has the full policy's deny rules (git commit / push): run uninstall.mjs first to switch to light`);
      }
      cfg = mergeMissing(guard ? dropGuardHooks(cur) : cur, cfg);
      if (JSON.stringify(cfg) === before) console.log(`  unchanged ${settingsDst}`);
      else installConfig(JSON.stringify(cfg, null, 2) + '\n', settingsDst, claudeDir);
    } else installConfig(JSON.stringify(cfg, null, 2) + '\n', settingsDst, claudeDir);
  } catch (e) {
    manual.push(`${e.message}: settings left untouched, fix the file and re-run`);
  }
  // Without --with-policy the restricting sections are left out, unless the installed file already has them
  const rules = render(readText(path.join(srcClaude, 'CLAUDE.md'))), rulesDst = path.join(claudeDir, 'CLAUDE.md');
  installConfig(policy || hasPolicyRules(readText(rulesDst)) ? rules : withoutPolicyRules(rules), rulesDst, claudeDir);
  for (const f of listFiles(path.join(srcClaude, 'hooks'))) {
    installConfig(render(readText(f)), path.join(claudeDir, 'hooks', path.basename(f)), claudeDir);
  }

  if (opt['skip-plugins']) continue;
  step(`Claude Code plugins: ${claudeDir}`);
  if (!which('claude')) { manual.push('claude CLI not on PATH; open a new terminal and re-run'); continue; }
  const env = claudeEnv(claudeDir), at = `[${path.basename(claudeDir)}]`;
  const marketsFile = path.join(srcClaude, 'plugins', 'known_marketplaces.json');
  if (exists(marketsFile)) {
    for (const [name, m] of Object.entries(parseJsonc(render(readText(marketsFile)), marketsFile))) {
      if (!policy && name === 'cc-safety-net-dev') continue;
      const src = m.source ?? {};
      const target = src.source === 'github' ? src.repo : ['git', 'url'].includes(src.source) ? src.url : null;
      if (!target) { console.log(`  skip marketplace ${name} (source: ${src.source})`); continue; }
      console.log(`  marketplace ${name} <- ${target}`);
      if (run('claude', ['plugin', 'marketplace', 'add', target], { env }).status !== 0) manual.push(`${at} /plugin marketplace add ${target}`);
    }
  }
  for (const [name, on] of Object.entries(cfg.enabledPlugins ?? {})) {
    if (on !== true) continue;
    console.log(`  plugin ${name}`);
    if (run('claude', ['plugin', 'install', name], { env }).status !== 0) manual.push(`${at} /plugin install ${name}`);
  }
}

// Language server plugins need their server on PATH
const LSP = {
  'typescript-lsp': ['typescript-language-server', 'npm install -g typescript typescript-language-server'],
  'php-lsp': ['intelephense', 'npm install -g intelephense'],
  'pyright-lsp': ['pyright-langserver', 'npm install -g pyright'],
};
for (const [plugin, [bin, cmd]] of Object.entries(LSP)) {
  const on = dirs.some(d => {
    try { return parseJsonc(readText(path.join(d, 'settings.json')) || '{}').enabledPlugins?.[`${plugin}@claude-plugins-official`] === true; }
    catch { return false; }
  });
  if (on && !which(bin)) manual.push(`${plugin} needs ${bin}: ${cmd}`);
}

// GitHub CLI: used by every agent through the terminal, one login for all
if (!which('gh')) manual.push(`GitHub CLI missing: ${IS_WIN ? 'winget install --id GitHub.cli' : 'see https://cli.github.com'}, open a new terminal, then: gh auth login`);
else if (run('gh', ['auth', 'status'], { stdio: 'ignore' }).status !== 0) manual.push('GitHub CLI is not signed in: gh auth login');

const dirArgs = dirs.flatMap(d => ['--claude-dir', d]);
if (!opt['skip-agents']) {
  const r = spawnSync(process.execPath, [path.join(REPO, 'install-agents.mjs'), ...dirArgs, '--policy', level], { stdio: 'inherit' });
  if (r.status !== 0) manual.push(`install-agents.mjs failed (exit ${r.status})`);
}

if (!opt['skip-mcp']) {
  const r = spawnSync(process.execPath, [path.join(REPO, 'install-mcp.mjs'), ...dirArgs], { stdio: 'inherit' });
  if (r.status !== 0) manual.push(`install-mcp.mjs failed (exit ${r.status})`);
}

step('Done');
for (const d of dirs) if (exists(path.join(d, backupName))) console.log(`Previous files backed up to ${path.join(d, backupName)}`);
console.log(`Next: open a new terminal in this folder and run ${IS_WIN ? '.\\dot' : './dot'} update. It fills .env, signs in to Claude, adds MCP servers and sets up Telegram.`);
printManual();
