#!/usr/bin/env node
// One entry point for every script in this repo. PowerShell: .\dot <command>. Elsewhere: node dot.mjs <command>.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCAL_ENV, envValues, gatherEnv } from './lib/env.mjs';

const REPO = dirname(fileURLToPath(import.meta.url));
const HELP = `Dùng: .\\dot <lệnh> [tùy chọn]        (Git Bash, macOS, Linux: node dot.mjs <lệnh>)

Cấu hình
  env                         Tạo hoặc gom về một file .env ở gốc repo, và xem mục nào còn trống
  rules                       Cài rules, skills, guard mức light cho các tài khoản trong CLAUDE_ACCOUNTS
  mcp --account team          Cài MCP. Thêm --only gdrive, --dry-run, --remove...
  google-login team gdrive    Đăng nhập lại Google cho một MCP
  install --account team      Cài đầy đủ (config, plugin, rules, MCP). Thêm --policy light|full, --skip-mcp...
  share-history               Các tài khoản dùng chung một lịch sử chat. Xem trước bằng --dry-run
  export                      Chụp config của máy này vào repo
  uninstall                   Gỡ guard, rules. Xem trước bằng --dry-run
  init [--path <repo>]        Thêm rules vào một repo dự án (có ghi vào repo đó)

Telegram
  telegram setup              Cài thư viện (một lần)
  telegram pair               Ghép tài khoản Telegram (một lần)
  telegram hooks on|off       Nối phiên VS Code và terminal với Telegram
  telegram start|stop|restart Chạy ẩn, dừng, khởi động lại
  telegram status|log         Có đang chạy không, xem log
  telegram autostart on|off   Tự chạy khi đăng nhập Windows
  telegram run                Chạy ngay trong cửa sổ này

Công cụ
  frames <info|sheet|shot>    Cắt ảnh từ video trên máy
  video <file>                Hỏi Gemini về video (gửi video lên Google)
  evidence <setup|init|run>   Test UI và chụp evidence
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
export function plan(command, args, accounts) {
  const wantAccount = list => {
    if (!hasFlag(list, '--claude-dir')) throw new UsageError(`Hãy chọn tài khoản: .\\dot ${command} --account ${Object.keys(accounts).at(-1) ?? 'team'} ${args.join(' ')}`.trim());
    return list;
  };
  const skill = (name, file) => [`agents/skills/${name}/${file}`, args];
  switch (command) {
    case 'rules': {
      const list = withAccounts(args, accounts);
      const dirs = hasFlag(list, '--claude-dir') ? [] : Object.values(accounts).flatMap(d => ['--claude-dir', d]);
      if (!dirs.length && !hasFlag(list, '--claude-dir')) throw new UsageError('CLAUDE_ACCOUNTS trong .env đang trống.');
      const policy = hasFlag(list, '--policy') || hasFlag(list, '--with-policy') ? [] : ['--policy', 'light'];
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
      if (args.length !== 2) throw new UsageError('Dùng: .\\dot google-login <me|team> <gdrive|gmail|...>');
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

function env() {
  const { conflicts, removed, values } = gatherEnv();
  console.log(`File: ${LOCAL_ENV}\n`);
  const optional = new Set(['PERMISSION_MODE', 'NOTIFY_TURN_END']);
  for (const [k, v] of Object.entries(values)) console.log(`  ${v ? '✅ đã điền' : optional.has(k) ? '➖ để trống được' : '⬜ còn trống'}  ${k}`);
  for (const f of removed) console.log(`\nĐã xóa file cũ: ${f}`);
  if (conflicts.length) {
    console.log(`\n⚠️ Giá trị trong .env khác với file cũ: ${conflicts.join(', ')}. Đang dùng giá trị trong .env.\nFile cũ được giữ lại. So sánh, sửa .env nếu cần, xóa giá trị trong file cũ rồi chạy lại.`);
  }
  if (removed.length) console.log('\nChạy tiếp: .\\dot rules        (để skill gemini-video đã cài đọc đúng file mới)');
}

function main([command, ...args]) {
  if (!command || ['help', '-h', '--help'].includes(command)) { console.log(HELP); return 0; }
  if (command === 'env') { env(); return 0; }
  const node = (file, list) => spawnSync(process.execPath, [...(file ? [join(REPO, file)] : []), ...list], { stdio: 'inherit' }).status ?? 1;
  if (command === 'test') {
    const tests = ['agents/guard/guard.test.mjs', 'agents/guard/agentignore.test.mjs', 'agents/mcp/google-auth.test.mjs', 'agents/mcp/with-env.test.mjs', 'agents/telegram/bridge.test.mjs', 'lib/env.test.mjs', 'share-history.test.mjs', 'dot.test.mjs'];
    return node(null, ['--test', ...tests.map(t => join(REPO, t)).filter(existsSync)]);
  }
  return node(...plan(command, args, accountDirs(envValues().CLAUDE_ACCOUNTS)));
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    console.error(e instanceof UsageError ? e.message : e);
    process.exitCode = 2;
  }
}
