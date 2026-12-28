#!/usr/bin/env node
// One entry point for every script in this repo. Without a command: a menu. PowerShell: .\dot. Elsewhere: ./dot
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ask, choose, confirm, interactive } from './lib/ask.mjs';
import { claudeEnv, run, which } from './lib/dotfiles.mjs';
import { LOCAL_ENV, envValues, gatherEnv, saveValues } from './lib/env.mjs';

const REPO = dirname(fileURLToPath(import.meta.url));
const DOT = process.platform === 'win32' ? '.\\dot' : './dot';
const HELP = `Chỉ cần nhớ: ${DOT}        mở menu, chọn số

Hay dùng
  update                      Cài hoặc cập nhật máy này. Còn thiếu gì thì hỏi rồi làm luôn: điền .env,
                              đăng nhập Claude, MCP, ghép Telegram
  status                      Xem đã cài gì, còn thiếu gì
  telegram                    Bật hoặc tắt cầu nối Telegram. Lần đầu tự cài và ghép luôn
  mcp                         Thêm MCP: chọn tài khoản và server từ danh sách
  google-login                Đăng nhập lại Google
  env                         Xem .env còn trống mục nào, điền luôn tại chỗ
  share-history               Các tài khoản dùng chung một lịch sử chat
  uninstall                   Gỡ guard, rules. Cho xem trước rồi mới hỏi

Nâng cao (không hỏi gì, dùng được trong script)
  rules [--policy full]       Chỉ cài rules, skills, guard cho các tài khoản trong CLAUDE_ACCOUNTS
  mcp --account team          Thêm --only gdrive, --dry-run, --remove...
  google-login team gdrive    Đăng nhập lại một MCP
  install --account team      Cài đầy đủ (config, plugin, rules, MCP). Thêm --policy light|full, --skip-mcp...
  share-history --dry-run     Chỉ xem trước. uninstall cũng có --dry-run
  telegram <lệnh>             start, stop, restart, status, log, setup, pair, hooks on|off, autostart on|off, run
  export                      Chụp config của máy này vào repo
  init [--path <repo>]        Thêm rules vào một repo dự án (có ghi vào repo đó)
  frames, video, evidence     Công cụ của skill gemini-video và ui-evidence
  test                        Chạy toàn bộ test của repo

--account <tên> lấy từ CLAUDE_ACCOUNTS trong .env, dùng nhiều lần được.`;

class UsageError extends Error {}

export function accountDirs(text) {
  const out = {};
  for (const item of (text ?? '').split(',').map(s => s.trim()).filter(Boolean)) {
    const at = item.indexOf('=');
    if (at > 0) out[item.slice(0, at).trim()] = resolve(item.slice(at + 1).trim().replace(/^~(?=$|[\\/])/, () => homedir()));
  }
  return out;
}
// --account team -> --claude-dir <dir>
export function withAccounts(args, accounts) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const m = /^--account(?:=(.*))?$/.exec(args[i]);
    if (!m) { out.push(args[i]); continue; }
    const name = m[1] ?? args[++i];
    if (!accounts[name]) throw new UsageError(`Không có tài khoản "${name ?? ''}". CLAUDE_ACCOUNTS trong .env có: ${Object.keys(accounts).join(', ') || '(trống)'}`);
    out.push('--claude-dir', accounts[name]);
  }
  return out;
}
const hasFlag = (args, flag) => args.some(a => a === flag || a.startsWith(`${flag}=`));

// The script and arguments of a command. Without an account, MCP servers would go into every Claude folder.
// level: the guard already on this machine, so that "rules" does not lower it
export function plan(command, args, accounts, level = 'light') {
  const wantAccount = list => {
    if (!hasFlag(list, '--claude-dir')) throw new UsageError(`Hãy chọn tài khoản: ${DOT} ${command} --account ${Object.keys(accounts).at(-1) ?? 'team'} ${args.join(' ')}`.trim());
    return list;
  };
  const skill = (name, file) => [`agents/skills/${name}/${file}`, args];
  switch (command) {
    case 'rules': {
      const list = withAccounts(args, accounts);
      const dirs = hasFlag(list, '--claude-dir') ? [] : Object.values(accounts).flatMap(d => ['--claude-dir', d]);
      if (!dirs.length && !hasFlag(list, '--claude-dir')) throw new UsageError('CLAUDE_ACCOUNTS trong .env đang trống.');
      const policy = hasFlag(list, '--policy') || hasFlag(list, '--with-policy') ? [] : ['--policy', level === 'full' ? 'full' : 'light'];
      return ['install.mjs', ['--skip-mcp', '--skip-plugins', ...policy, ...dirs, ...list]];
    }
    case 'share-history': {
      const list = withAccounts(args, accounts);
      const dirs = hasFlag(list, '--claude-dir') ? [] : Object.values(accounts).flatMap(d => ['--claude-dir', d]);
      if (!dirs.length && !hasFlag(list, '--claude-dir')) throw new UsageError('CLAUDE_ACCOUNTS trong .env đang trống.');
      return ['share-history.mjs', [...dirs, ...list]];
    }
    case 'install': { const list = withAccounts(args, accounts); return ['install.mjs', hasFlag(list, '--skip-mcp') ? list : wantAccount(list)]; }
    case 'mcp': {
      const list = withAccounts(args, accounts);
      const at = list.findIndex(a => /^--target(=|$)/.test(a));
      const target = at < 0 ? 'claude' : list[at].split('=')[1] ?? list[at + 1] ?? '';
      return ['install-mcp.mjs', target.split(',').includes('claude') ? wantAccount(list) : list];
    }
    case 'google-login': {
      if (args.length !== 2) throw new UsageError(`Dùng: ${DOT} google-login <me|team> <gdrive|gmail|...>`);
      return ['agents/mcp/google-auth.mjs', ['login', accounts[args[0]] ? accounts[args[0]].split(/[\\/]/).at(-1).replace(/^\./, '') : args[0], args[1]]];
    }
    case 'uninstall': return ['uninstall.mjs', withAccounts(args, accounts)];
    case 'export': return ['export.mjs', withAccounts(args, accounts)];
    case 'init': return ['init-project.mjs', args];
    case 'telegram': return ['agents/telegram/cli.mjs', args];
    case 'frames': return skill('gemini-video', 'frames.mjs');
    case 'video': return skill('gemini-video', 'gemini-video.mjs');
    case 'evidence': return skill('ui-evidence', 'evidence.mjs');
    default: throw new UsageError(`Không có lệnh "${command}".\n\n${HELP}`);
  }
}

// ---------------------------------------------------------------- what is on this machine
const readJson = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
export function guardLevel(policy) {
  return !policy ? 'off' : policy.secretFiles?.length ? 'full' : 'light';
}
const installedGuard = () => guardLevel(readJson(join(homedir(), '.agent-guard', 'policy.json')));
const servers = () => readJson(join(REPO, 'agents', 'mcp', 'servers.json'));
const mcpState = () => readJson(join(REPO, '.local', 'mcp-state.json')) ?? {};
const needs = s => s.oauth ? [`${s.oauth}_OAUTH_CLIENT_ID`, `${s.oauth}_OAUTH_CLIENT_SECRET`] : s.env ?? [];
const short = dir => dir.replace(homedir(), '~');
// PROJECTS_ROOT has a default in the template, which may not exist on this machine
const empty = names => {
  const saved = envValues();
  return names.filter(n => !(process.env[n] || saved[n]) || (n === 'PROJECTS_ROOT' && !existsSync(saved[n].replace(/^~(?=$|[\\/])/, () => homedir()))));
};
const ENV_GROUPS = [
  ['Backlog MCP', ['BACKLOG_DOMAIN', 'BACKLOG_API_KEY'], 'Backlog > Personal settings > API. Domain không kèm https://'],
  ['Google MCP', ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'], 'Cách tạo: README.md, mục "Tạo OAuth client của Google"'],
  ['Skill gemini-video', ['GEMINI_API_KEY'], 'https://aistudio.google.com/app/apikey'],
  ['Telegram', ['TELEGRAM_BOT_TOKEN', 'PROJECTS_ROOT'], 'Token: nhắn /newbot cho @BotFather. PROJECTS_ROOT: thư mục chứa các repo của bạn'],
];
// Whether the account folder is signed in, and as whom. null: the claude CLI is not there
function signedIn(dir) {
  if (!which('claude')) return null;
  const r = run('claude', ['auth', 'status'], { env: claudeEnv(dir), stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
  try { const s = JSON.parse(r.stdout); return { ok: s.loggedIn, email: s.email ?? '' }; } catch { return { ok: r.status === 0, email: '' }; }
}
// Server groups with their values filled in, but installed for no Claude account yet
export function mcpOffers(state, all, isReady) {
  const have = new Set(Object.entries(state).filter(([place]) => place.startsWith('claude:')).flatMap(([, done]) => Object.keys(done)));
  const groups = { Backlog: ['backlog'], Google: Object.keys(all).filter(n => all[n].oauth) };
  return Object.keys(groups).filter(g => !groups[g].some(n => have.has(n)) && isReady(all[groups[g][0]]));
}

// Only servers this repo already added, each in the place it is in. Google ones are left out: their config
// holds nothing that goes out of date, and a different scope list would ask for a new sign-in.
export function mcpUpdates(state, all) {
  return Object.entries(state).flatMap(([place, done]) => {
    const only = Object.keys(done).filter(n => all[n] && !all[n].oauth);
    if (!only.length) return [];
    const at = place.startsWith('claude:') ? ['--target', 'claude', '--claude-dir', place.slice('claude:'.length)] : ['--target', place];
    return [['install-mcp.mjs', [...at, '--only', only.join(',')]]];
  });
}

const node = (file, list) => spawnSync(process.execPath, [...(file ? [join(REPO, file)] : []), ...list], { stdio: 'inherit' }).status ?? 1;

// ---------------------------------------------------------------- commands
function moveOldEnv() {
  const { conflicts, removed, values } = gatherEnv();
  for (const f of removed) console.log(`Đã chuyển giá trị sang .env và xóa file cũ: ${f}`);
  if (conflicts.length) {
    console.log(`⚠️ Giá trị trong .env khác với file cũ: ${conflicts.join(', ')}. Đang dùng giá trị trong .env.\nFile cũ được giữ lại. So sánh, sửa .env nếu cần, xóa giá trị trong file cũ rồi chạy lại.`);
  }
  return { removed, values };
}

async function fillEnv() {
  console.log('Dán giá trị rồi Enter. Chưa có thì Enter để bỏ qua, điền sau cũng được.');
  for (const [label, names, hint] of ENV_GROUPS) {
    const lack = empty(names);
    if (lack.length) console.log(`\n${label}\n  ${hint}`);
    for (const name of lack) {
      const suggested = name === 'PROJECTS_ROOT' ? dirname(REPO) : '';
      const value = await ask(`  ${name}${suggested ? ` [${suggested}]` : ''}: `);
      if (value === null) return;
      if (value || suggested) saveValues({ [name]: value || suggested });
    }
  }
  console.log(`\nĐã lưu vào ${LOCAL_ENV}`);
}

async function env() {
  const { removed, values } = moveOldEnv();
  console.log(`File: ${LOCAL_ENV}\n`);
  const optional = new Set(['PERMISSION_MODE', 'NOTIFY_TURN_END']);
  for (const [k, v] of Object.entries(values)) console.log(`  ${v ? '✅ đã điền' : optional.has(k) ? '➖ để trống được' : '⬜ còn trống'}  ${k}`);
  if (removed.length) console.log(`\nChạy tiếp: ${DOT} update        (để skill gemini-video đã cài đọc đúng file mới)`);
  if (ENV_GROUPS.some(([, names]) => empty(names).length) && await confirm('\nĐiền các mục còn trống ngay bây giờ?')) await fillEnv();
  return 0;
}

function status(accounts) {
  const all = servers(), state = mcpState(), level = installedGuard();
  console.log('Tài khoản Claude');
  for (const [name, dir] of Object.entries(accounts)) {
    const mcp = Object.keys(state[`claude:${dir}`] ?? {}), login = existsSync(dir) ? signedIn(dir) : null;
    console.log(existsSync(dir) ? `  ${login?.ok ? '✅' : '⬜'} ${name}  ${short(dir)}  ${login?.ok ? login.email : login ? `chưa đăng nhập. Đăng nhập: ${DOT} update` : 'chưa có lệnh claude'}\n       MCP: ${mcp.join(', ') || 'chưa có'}` : `  ⬜ ${name}  chưa có thư mục ${short(dir)}`);
  }
  if (!Object.keys(accounts).length) console.log(`  ⬜ CLAUDE_ACCOUNTS trong .env đang trống. Xem: ${DOT} env`);
  console.log(`\nGuard\n  ${level === 'off' ? `⬜ chưa cài. Cài: ${DOT} update` : `✅ mức ${level}`}`);
  console.log('\nGiá trị trong .env');
  for (const [label, names] of ENV_GROUPS) {
    const lack = empty(names);
    console.log(lack.length ? `  ⬜ ${label}: còn trống ${lack.join(', ')}` : `  ✅ ${label}`);
  }
  console.log('\nTelegram');
  return node('agents/telegram/cli.mjs', ['status']);
}

// install.mjs prints a line per file: show the totals and what is left to do by hand. Failed: show everything.
export function summary(output) {
  const lines = output.split(/\r?\n/), count = re => lines.filter(l => re.test(l)).length;
  return [`✅ ${count(/^ {2}(wrote|updated|added) /)} file cập nhật, ${count(/^ {2}unchanged /)} file không đổi`, ...lines.filter(l => l.startsWith('  - '))].join('\n');
}

async function signIn(accounts) {
  for (const [name, dir] of accounts) {
    let login = signedIn(dir);
    if (!login) { console.log(`⚠️ Chưa thấy lệnh claude. Mở terminal mới rồi chạy lại ${DOT} update.`); return; }
    if (!login.ok && await confirm(`\nTài khoản ${name} chưa đăng nhập. Mở trình duyệt để đăng nhập?`)) {
      console.log('Xem đúng email rồi mới bấm đồng ý: trình duyệt có thể tự chọn tài khoản đang mở.');
      run('claude', ['auth', 'login'], { env: claudeEnv(dir) });
      login = signedIn(dir);
    }
    console.log(login.ok ? `✅ ${name}: ${login.email || 'đã đăng nhập'}` : `⬜ ${name}: chưa đăng nhập`);
  }
}

async function update(args) {
  if (args.some(a => a !== '--no-pull')) throw new UsageError(`Dùng: ${DOT} update`);
  if (!args.length) {
    console.log('[1/6] Lấy code mới');
    if (spawnSync('git', ['pull', '--ff-only'], { cwd: REPO, stdio: 'inherit' }).status !== 0) console.log('⚠️ Không lấy được code mới (xem lỗi ở trên). Tiếp tục với bản đang có.');
    return node('dot.mjs', ['update', '--no-pull']); // the pull may have changed this file
  }
  const failed = [];
  const step = (title, file, list) => { console.log(`\n${title}`); if (node(file, list) !== 0) failed.push(title); };

  console.log('\n[2/6] File .env');
  moveOldEnv();
  const lack = ENV_GROUPS.filter(([, names]) => empty(names).length);
  if (lack.length === ENV_GROUPS.length && await confirm('.env chưa có key hay token nào. Điền ngay bây giờ?')) await fillEnv();
  else console.log(lack.length ? `Còn trống: ${lack.map(([label]) => label).join(', ')}. Điền: ${DOT} env` : '✅ Đã điền đủ');

  const accounts = Object.entries(accountDirs(envValues().CLAUDE_ACCOUNTS)); // only now: a new machine had no .env before
  if (accounts.length && !accounts.some(([, d]) => existsSync(d)) && await confirm(`\nMáy này chưa có thư mục nào cho các tài khoản ${accounts.map(([n]) => n).join(', ')}. Tạo luôn?`)) {
    for (const [, d] of accounts) mkdirSync(d, { recursive: true });
  }
  // Folders that do not exist are accounts this machine does not have. None at all: install.mjs finds the ones in use.
  const here = accounts.filter(([, d]) => existsSync(d));

  let level = installedGuard();
  if (level === 'off' && await confirm('\nMáy này chưa có guard (chặn lệnh phá hủy, hỏi trước khi MCP ghi dữ liệu). Cài mức light?')) level = 'light';
  console.log('\n[3/6] Rules, skills, guard');
  const r = spawnSync(process.execPath, [join(REPO, 'install.mjs'), '--skip-mcp', '--skip-plugins', ...(level === 'off' ? [] : ['--policy', level]), ...here.flatMap(([, d]) => ['--claude-dir', d])], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1e8 });
  console.log(r.status === 0 ? summary(r.stdout) : r.stdout);
  if (r.status !== 0) failed.push('[3/6] Rules, skills, guard');

  console.log('\n[4/6] Đăng nhập Claude');
  await signIn(here.length ? here : [['claude', join(homedir(), '.claude')]]);

  console.log('\n[5/6] MCP');
  for (const [file, list] of mcpUpdates(mcpState(), servers())) step(`Cập nhật MCP: ${short(list.includes('--claude-dir') ? list[3] : list[1])}`, file, list);
  const offers = mcpOffers(mcpState(), servers(), s => !empty(needs(s)).length);
  if (offers.length && await confirm(`\n${offers.join(' và ')} đã có key trong .env nhưng chưa cài. Chọn MCP để cài?`)) node('dot.mjs', ['mcp']);

  step('[6/6] Telegram', 'agents/telegram/cli.mjs', ['refresh']);
  console.log(failed.length
    ? `\n⚠️ Chưa xong: ${failed.join('; ')}. Xem lỗi ở trên, sửa rồi chạy lại ${DOT} update.`
    : `\n✅ Xong. Đóng và mở lại các phiên Claude để dùng cấu hình mới. Kiểm tra: ${DOT} status`);
  return failed.length ? 1 : 0;
}

async function pickAccounts(accounts, title, many) {
  const names = Object.keys(accounts);
  if (!names.length) throw new UsageError(`CLAUDE_ACCOUNTS trong .env đang trống. Xem: ${DOT} env`);
  return names.length === 1 ? names : choose(title, names.map(n => ({ label: `${n}  ${short(accounts[n])}`, value: n })), { many });
}
async function previewed(command, accounts, question) {
  if (node(...plan(command, ['--dry-run'], accounts)) !== 0) return null;
  return await confirm(`\n${question}`, false) ? [] : null;
}
// Arguments chosen from lists, for a command typed without any. null: go back
const GUIDED = {
  async mcp(accounts) {
    const chosen = await pickAccounts(accounts, 'Thêm MCP cho tài khoản nào?', true);
    if (!chosen) return null;
    const state = mcpState(), done = name => chosen.every(a => name in (state[`claude:${accounts[a]}`] ?? {}));
    const only = await choose('Thêm server nào? (Cursor và Antigravity trên máy này cũng được thêm)', Object.entries(servers()).map(([name, s]) => {
      const lack = empty(needs(s));
      return { label: `${name}${done(name) ? '  ✅ đã có' : lack.length ? `  ⬜ cần điền ${lack.join(', ')} trong .env` : ''}`, value: name };
    }), { many: true });
    return only && [...chosen.flatMap(a => ['--account', a]), '--only', only.join(',')];
  },
  async 'google-login'(accounts) {
    const chosen = await pickAccounts(accounts, 'Đăng nhập lại Google cho tài khoản nào?');
    if (!chosen) return null;
    const [account] = chosen;
    const all = servers(), google = Object.keys(mcpState()[`claude:${accounts[account]}`] ?? {}).filter(n => all[n]?.oauth);
    if (!google.length) { console.log(`Tài khoản ${account} chưa có MCP nào của Google. Thêm: ${DOT} mcp`); return null; }
    const server = await choose('MCP nào?', google.map(n => ({ label: n, value: n })));
    return server && [account, server[0]];
  },
  'share-history': accounts => previewed('share-history', accounts, 'Đóng VS Code và mọi phiên Claude trước. Gộp lịch sử chat như trên?'),
  uninstall: accounts => previewed('uninstall', accounts, 'Gỡ những thứ ở trên?'),
};

export const MENU = [
  ['update', 'Cài đặt hoặc cập nhật máy này'],
  ['status', 'Xem tình trạng: đã cài gì, còn thiếu gì'],
  ['telegram', 'Bật hoặc tắt Telegram'],
  ['mcp', 'Thêm MCP (Backlog, Postman, Google)'],
  ['google-login', 'Đăng nhập lại Google'],
  ['env', 'Xem .env, điền mục còn trống'],
  ['share-history', 'Các tài khoản dùng chung lịch sử chat'],
  ['uninstall', 'Gỡ cài đặt'],
];
async function menu() {
  for (;;) {
    const chosen = await choose('dotfiles: bạn muốn làm gì?', MENU.map(([command, label]) => ({ label: `${label.padEnd(42)}${DOT} ${command}`, value: command })), { back: 'thoát' });
    if (!chosen) return 0;
    console.log();
    node('dot.mjs', chosen);
    if (await ask('\nEnter để về menu ') === null) return 0;
  }
}

async function main([command, ...args]) {
  if (!command && interactive()) return menu();
  if (!command || ['help', '-h', '--help'].includes(command)) { console.log(HELP); return 0; }
  if (command === 'env') return env();
  if (command === 'test') {
    const tests = ['agents/guard/guard.test.mjs', 'agents/guard/agentignore.test.mjs', 'agents/mcp/google-auth.test.mjs', 'agents/mcp/with-env.test.mjs', 'agents/telegram/bridge.test.mjs', 'lib/ask.test.mjs', 'lib/env.test.mjs', 'share-history.test.mjs', 'dot.test.mjs'];
    return node(null, ['--test', ...tests.map(t => join(REPO, t)).filter(f => existsSync(f))]);
  }
  const accounts = accountDirs(envValues().CLAUDE_ACCOUNTS);
  if (command === 'status') return status(accounts);
  if (command === 'update') return update(args);
  if (!args.length && GUIDED[command] && interactive()) {
    args = await GUIDED[command](accounts);
    if (!args) return 0;
  }
  return node(...plan(command, args, accounts, installedGuard()));
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  try { process.exitCode = await main(process.argv.slice(2)); } catch (e) {
    console.error(e instanceof UsageError ? e.message : e);
    process.exitCode = 2;
  }
}
