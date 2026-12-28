#!/usr/bin/env node
// Snapshot the current machine's Claude Code config (and, on Windows, the PowerShell profile +
// Oh My Posh theme) into this repo. Run on the machine that is already set up. Home paths are
// replaced by tokens so the files work for any username.
//   node export.mjs [--force] [--claude-dir <dir>]
//   --claude-dir  Claude config folder to export; default: the first one in use
//   --force  overwrite claude/CLAUDE.md with the live CLAUDE.md, and export settings.json
//            even if it looks like it contains secrets.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { REPO, HOME, IS_WIN, exists, readText, writeText, psProfile, claudeDirs } from './lib/dotfiles.mjs';

const { values: opt } = parseArgs({ options: { force: { type: 'boolean' }, 'claude-dir': { type: 'string' } } });
const claudeDir = claudeDirs(opt['claude-dir'] ? [opt['claude-dir']] : [])[0];
const outClaude = path.join(REPO, 'claude');
const outPs = path.join(REPO, 'powershell');

function toTokens(text) {
  text = text.replace(/("CLAUDE_CODE_GIT_BASH_PATH"\s*:\s*")[^"]*"/, '$1{{GIT_BASH_JSON}}"');
  if (!IS_WIN) return text.replaceAll(HOME, '{{HOME_FWD}}');
  return text.replaceAll(HOME.replaceAll('\\', '\\\\'), '{{HOME_JSON}}')
    .replaceAll(HOME.replaceAll('\\', '/'), '{{HOME_FWD}}').replaceAll(HOME, '{{HOME}}');
}
function saveTokenized(src, dst) {
  writeText(dst, toTokens(readText(src)));
  console.log(`  exported ${src}`);
}

console.log(`== Claude Code config: ${claudeDir}`);

const settings = path.join(claudeDir, 'settings.json');
if (exists(settings)) {
  const raw = readText(settings);
  if (/"[A-Z0-9_]*(API_KEY|TOKEN|SECRET|PASSWORD)[A-Z0-9_]*"\s*:/i.test(raw) && !opt.force) {
    console.error('settings.json looks like it contains a secret (API_KEY/TOKEN/SECRET/PASSWORD). Remove it, or re-run with --force if you are sure it is safe.');
    process.exit(1);
  }
  if (raw.includes('hook-guard')) console.warn('WARNING: settings.json still contains graphify hook-guard hooks (global). Consider running "graphify claude uninstall" first.');
  saveTokenized(settings, path.join(outClaude, 'settings.json'));
} else {
  console.warn(`WARNING: no ${settings} found; install.mjs will fall back to settings.base.json`);
}

// CLAUDE.md: the repo copy is the source of truth unless --force
const liveMd = path.join(claudeDir, 'CLAUDE.md');
const repoMd = path.join(outClaude, 'CLAUDE.md');
if (exists(liveMd)) {
  if (exists(repoMd) && !opt.force) console.log('  skipped CLAUDE.md (repo copy kept; use --force to overwrite)');
  else saveTokenized(liveMd, repoMd);
}

const hooksDir = path.join(claudeDir, 'hooks');
for (const e of exists(hooksDir) ? fs.readdirSync(hooksDir, { withFileTypes: true }) : []) {
  if (e.isFile()) saveTokenized(path.join(hooksDir, e.name), path.join(outClaude, 'hooks', e.name));
}

// Plugin marketplaces (list of sources only, not plugin caches)
const markets = path.join(claudeDir, 'plugins', 'known_marketplaces.json');
if (exists(markets)) saveTokenized(markets, path.join(outClaude, 'plugins', 'known_marketplaces.json'));

const profile = psProfile();
if (profile) {
  console.log('== PowerShell profile');
  if (exists(profile)) {
    saveTokenized(profile, path.join(outPs, 'profile.ps1'));
    const m = readText(profile).match(/--config\s+["']?([^"'\s|)]+)/);
    if (m) {
      const themePath = m[1].replace('$env:POSH_THEMES_PATH', process.env.POSH_THEMES_PATH ?? '')
        .replace('$HOME', HOME).replace('~', HOME).replace(/%([^%]+)%/g, (all, v) => process.env[v] ?? all);
      if (!/^https?:\/\//.test(themePath) && exists(themePath)) {
        fs.copyFileSync(themePath, path.join(outPs, path.basename(themePath)));
        writeText(path.join(outPs, 'theme-path.txt'), toTokens(themePath));
        console.log(`  exported Oh My Posh theme ${themePath}`);
      }
    }
  } else console.log(`  no profile at ${profile}`);
}

console.log('\nDone. Review the files (especially claude/settings.json) before committing.');
