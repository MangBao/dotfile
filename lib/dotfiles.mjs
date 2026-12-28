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
  if (!shell) return spawnSync(exe, args, { stdio: 'inherit', ...opts });
  const line = args.map(a => /[\s"&|<>^]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a);
  return spawnSync([`"${exe}"`, ...line].join(' '), { stdio: 'inherit', shell, ...opts });
}

// Claude Code config folders on this machine: --claude-dir values if given, else every ~/.claude-<name>
// in use (one per account, see CLAUDE_CONFIG_DIR) plus ~/.claude if it exists or nothing else does.
export function claudeDirs(explicit = []) {
  const expand = p => path.resolve(p.replace(/^~(?=$|[\\/])/, () => HOME));
  if (explicit.length) return [...new Set(explicit.map(expand))];
  const used = d => ['settings.json', '.claude.json', 'plugins', 'sessions'].some(f => exists(path.join(d, f)));
  const dirs = listDirs(HOME).filter(d => path.basename(d).startsWith('.claude-') && used(d));
  if (process.env.CLAUDE_CONFIG_DIR) dirs.push(expand(process.env.CLAUDE_CONFIG_DIR));
  const def = path.join(HOME, '.claude');
  if (exists(def) || !dirs.length) dirs.unshift(def);
  return [...new Set(dirs)];
}
// Environment that makes the claude CLI use that folder
export function claudeEnv(dir) {
  const env = { ...process.env };
  if (dir === path.join(HOME, '.claude')) delete env.CLAUDE_CONFIG_DIR;
  else env.CLAUDE_CONFIG_DIR = dir;
  return env;
}

// ---- Agent policy (guard, deny rules, restrictions) is opt-in: --policy light|full (--with-policy = full)
export const POLICY_OPTIONS = { policy: { type: 'string' }, 'with-policy': { type: 'boolean' } };
export function policyLevel(opt) {
  const level = opt.policy ?? (opt['with-policy'] ? 'full' : 'off');
  if (!['off', 'light', 'full'].includes(level)) { console.error(`--policy must be off, light or full (got "${level}")`); process.exit(1); }
  return level;
}
export const POLICY_PLUGINS = ['cc-safety-net@cc-safety-net-dev', 'security-guidance@claude-plugins-official'];
const POLICY_SECTIONS = /^## (Security|Secrets|Ignored paths)$/;
// Rules text without the sections that restrict agents
export function withoutPolicyRules(text) {
  let skip = false;
  return lf(text).split('\n').filter(l => {
    if (/^#{1,2} /.test(l)) skip = POLICY_SECTIONS.test(l.trim());
    return !skip;
  }).join('\n').trimEnd() + '\n';
}
export const hasPolicyRules = text => lf(text).split('\n').some(l => POLICY_SECTIONS.test(l.trim()));

// Machine-local files, inside the repo but ignored by git: secrets, and .local/ for state, backups and tools
export const LOCAL_DIR = path.join(REPO, '.local');
export { LOCAL_ENV, envValues, gatherEnv } from './env.mjs';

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
  text = text.replaceAll('{{REPO_FWD}}', REPO.replaceAll('\\', '/')).replaceAll('{{HOME_JSON}}', HOME.replaceAll('\\', '\\\\'))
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
