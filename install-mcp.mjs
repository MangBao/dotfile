#!/usr/bin/env node
// Install the MCP servers in agents/mcp/servers.json for every Claude Code account folder, Cursor and
// Antigravity. Any OS. Safe to re-run: unchanged servers are left alone (so you stay signed in), and a
// server with the same name that this script did not add is kept.
//   node install-mcp.mjs [--only gmail,backlog] [--target claude,cursor,antigravity] [--google-readonly]
//                        [--remove] [--force] [--dry-run] [--claude-dir <dir>]...
//   --google-readonly  ask Google only for read scopes (Claude Code, Cursor)
//   --remove           take out the servers this script added
//   --force            replace a server with the same name that this script did not add
// Secrets come from .env of this repo (ignored by git; template: .env.example) or the environment.
// The configs point into this repo: after moving the folder, run this again.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import {
  REPO, HOME, LOCAL_DIR, LOCAL_ENV, envValues, gatherEnv, manual, stamp, step, printManual, exists, readText, writeText, which, run,
  parseJsonc, claudeDirs, claudeEnv,
} from './lib/dotfiles.mjs';
import { accountOf, helperCommand, login, needsLogin, tokenFile } from './agents/mcp/google-auth.mjs';

const TARGETS = ['claude', 'cursor', 'antigravity'];
const { values: opt } = parseArgs({ options: {
  only: { type: 'string' },
  target: { type: 'string', default: TARGETS.join(',') },
  'google-readonly': { type: 'boolean' },
  remove: { type: 'boolean' },
  force: { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  'claude-dir': { type: 'string', multiple: true, default: [] },
} });
const dry = opt['dry-run'];
const srcDir = path.join(REPO, 'agents', 'mcp');
const all = parseJsonc(readText(path.join(srcDir, 'servers.json')), 'servers.json');
const split = s => s.split(',').map(x => x.trim()).filter(Boolean);
function checked(list, known, flag) {
  const bad = list.filter(x => !known.includes(x));
  if (bad.length) { console.error(`${flag}: unknown ${bad.join(', ')}. Known: ${known.join(', ')}`); process.exit(1); }
  return list;
}
const names = opt.only ? checked(split(opt.only), Object.keys(all), '--only') : Object.keys(all);
const targets = checked(split(opt.target), TARGETS, '--target');

// ---------------------------------------------------------------- secrets and state (never in the repo)
const stateFile = path.join(LOCAL_DIR, 'mcp-state.json');
const state = exists(stateFile) ? parseJsonc(readText(stateFile), stateFile) : {};
const saveState = () => { if (!dry) writeText(stateFile, JSON.stringify(state, null, 2) + '\n'); };
// The hash covers the client secret too, so a new secret is picked up without storing it in the state file
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

const wrapper = path.join(srcDir, 'with-env.mjs');
if (!opt.remove && !dry && !exists(LOCAL_ENV)) {
  gatherEnv();
  console.log(`Created ${LOCAL_ENV}: fill in what is empty, then re-run`);
}
const secrets = envValues();
const secret = n => process.env[n] || secrets[n];

// ---------------------------------------------------------------- which servers can be installed
const ready = {};
if (!opt.remove) {
  const missing = new Map();
  for (const name of names) {
    const s = all[name];
    const need = s.oauth ? [`${s.oauth}_OAUTH_CLIENT_ID`, `${s.oauth}_OAUTH_CLIENT_SECRET`] : s.env ?? [];
    const lack = need.filter(n => !secret(n));
    if (lack.length) { const k = lack.join(', '); missing.set(k, [...(missing.get(k) ?? []), name]); continue; }
    ready[name] = s.command
      ? { command: 'node', args: [wrapper, need.join(','), '--', s.command, ...s.args] }
      : { url: s.url, ...(s.oauth && {
        id: secret(need[0]), secret: secret(need[1]),
        scopes: opt['google-readonly'] ? s.scopes.filter(x => x.endsWith('.readonly')) : s.scopes,
      }) };
  }
  for (const [vars, list] of missing) manual.push(`skipped ${list.join(', ')}: fill ${vars} in ${LOCAL_ENV}, then re-run node install-mcp.mjs`);
}

// npx packages are installed once in .local/mcp, so that with-env.mjs can run them without npx
for (const name of dry ? [] : Object.keys(ready).filter(n => all[n].command === 'npx')) {
  const spec = all[name].args.at(-1), at = spec.lastIndexOf('@'), dir = path.join(LOCAL_DIR, 'mcp');
  const have = readText(path.join(dir, 'node_modules', spec.slice(0, at), 'package.json'));
  if (have && JSON.parse(have).version === spec.slice(at + 1)) continue;
  step(`Install ${spec}`);
  fs.mkdirSync(dir, { recursive: true });
  if (run('npm', ['install', '--prefix', dir, '--silent', '--no-audit', '--no-fund', '--save-exact', spec]).status !== 0) {
    manual.push(`npm install ${spec} failed: ${name} still works through npx, with more processes. Re-run to try again`);
  }
}

// ---------------------------------------------------------------- Claude Code (through its CLI)
async function installClaude(dir) {
  step(`Claude Code MCP: ${dir}`);
  const done = state[`claude:${dir}`] ??= {};
  const account = accountOf(dir);
  const env = claudeEnv(dir), at = `[${path.basename(dir)}]`;
  const claude = args => run('claude', ['mcp', ...args], { env, cwd: HOME, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  if (opt.remove) {
    for (const name of names.filter(n => n in done)) {
      if (dry) { console.log(`  would remove ${name}`); continue; }
      const r = claude(['remove', '--scope', 'user', name]);
      if (r.status === 0 || claude(['get', name]).status !== 0) {
        delete done[name];
        fs.rmSync(tokenFile(account, name), { force: true });
        console.log(`  removed ${name}`);
      }
      else manual.push(`${at} claude mcp remove ${name}: ${(r.stderr || r.stdout).trim()}`);
    }
    return;
  }
  for (const [name, s] of Object.entries(ready)) {
    // Google: a headersHelper instead of Claude Code's own sign-in, which ends after an hour (google-auth.mjs)
    const cfg = s.command ? { type: 'stdio', command: s.command, args: s.args }
      : { type: 'http', url: s.url, ...(s.id && { headersHelper: helperCommand(account, name) }) };
    const h = hash(s.id ? cfg : s), have = claude(['get', name]).status === 0;
    if (have && !(name in done) && !opt.force) {
      manual.push(`${at} ${name} already exists and was not added by this script: kept (--force replaces it)`);
      continue;
    }
    const same = have && done[name] === h;
    if (dry) { console.log(`  ${same ? 'unchanged' : `would ${have ? 'replace' : 'add'}`} ${name}`); continue; }
    if (s.id) {
      try { if (await needsLogin(account, name, s.scopes)) await login(account, name, s); } catch (e) {
        manual.push(`${at} ${name}: Google sign-in failed, config left as it was: ${e.message}`);
        continue;
      }
    }
    if (same) { console.log(`  unchanged ${name}`); continue; }
    if (have) claude(['remove', '--scope', 'user', name]);
    const r = claude(['add-json', '--scope', 'user', name, JSON.stringify(cfg)]);
    if (r.status === 0) { done[name] = h; console.log(`  added ${name}`); }
    else { delete done[name]; manual.push(`${at} claude mcp add-json ${name} failed: ${(r.stderr || r.stdout || String(r.error ?? '')).trim()}`); }
    saveState();
  }
}

// ---------------------------------------------------------------- Cursor, Antigravity (JSON files, merged)
const forCursor = s => s.command ? { command: s.command, args: s.args }
  : { url: s.url, ...(s.id && { auth: { CLIENT_ID: s.id, CLIENT_SECRET: s.secret, scopes: s.scopes } }) };
const forAntigravity = s => s.command ? { command: s.command, args: s.args }
  : { serverUrl: s.url, ...(s.id && { oauth: { clientId: s.id, clientSecret: s.secret } }) };

function installFile(tool, file, convert) {
  step(`${tool} MCP: ${file}`);
  const done = state[tool] ??= {};
  const old = readText(file);
  let cfg;
  try { cfg = old.trim() ? parseJsonc(old, file) : {}; } catch (e) { manual.push(`${e.message}: left untouched`); return; }
  const servers = cfg.mcpServers ??= {};
  let changed = false;
  if (opt.remove) {
    for (const name of names.filter(n => n in done)) {
      if (name in servers) { delete servers[name]; changed = true; console.log(`  ${dry ? 'would remove' : 'removed'} ${name}`); }
      if (!dry) delete done[name];
    }
  }
  for (const [name, s] of Object.entries(ready)) {
    const want = convert(s);
    if (name in servers && !(name in done) && !opt.force) {
      manual.push(`${tool}: ${name} already exists and was not added by this script: kept (--force replaces it)`);
      continue;
    }
    if (JSON.stringify(servers[name]) === JSON.stringify(want)) console.log(`  unchanged ${name}`);
    else { console.log(`  ${dry ? 'would write' : 'wrote'} ${name}`); servers[name] = want; changed = true; }
    if (!dry) done[name] = hash(s);
  }
  if (!changed || dry) return;
  if (old) writeText(path.join(LOCAL_DIR, `backup-${stamp()}`, `${tool}-${path.basename(file)}`), old);
  writeText(file, JSON.stringify(cfg, null, 2) + '\n');
  fs.chmodSync(file, 0o600); // may hold the Google client secret
}

if (targets.includes('claude')) {
  if (!which('claude')) manual.push('claude CLI not on PATH; open a new terminal and re-run node install-mcp.mjs');
  else for (const d of claudeDirs(opt['claude-dir'])) await installClaude(d);
}
if (targets.includes('cursor') && exists(path.join(HOME, '.cursor'))) installFile('cursor', path.join(HOME, '.cursor', 'mcp.json'), forCursor);
if (targets.includes('antigravity') && exists(path.join(HOME, '.gemini'))) {
  installFile('antigravity', path.join(HOME, '.gemini', 'config', 'mcp_config.json'), forAntigravity);
}
saveState();

step('MCP done');
if (!opt.remove && Object.keys(ready).length) {
  console.log('Google in Claude Code: signed in above, nothing more to do. Other servers: /mcp in Claude Code; the MCP settings in Cursor and Antigravity.');
}
printManual('MCP - needs manual follow-up');
