#!/usr/bin/env node
// Run through dot.mjs in the repo root: dot telegram <command>
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, renameSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { connect, createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { createBridge, loadState, parseConfig, saveState, telegramApi } from './bridge.mjs';
import { confirm } from '../../lib/ask.mjs';
import { LOCAL_ENV, envValues } from '../../lib/env.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const local = join(here, '..', '..', '.local', 'telegram');
const statePath = join(local, 'state.json');
const logPath = join(local, 'bridge.log');

function log(line) {
  const text = `${new Date().toISOString()} ${line}`;
  console.log(text);
  mkdirSync(local, { recursive: true });
  try { if (statSync(logPath).size > 5_000_000) renameSync(logPath, `${logPath}.old`); } catch { /* no log yet */ }
  appendFileSync(logPath, `${text}\n`);
}

function readConfig() {
  const values = envValues();
  if (!values.TELEGRAM_BOT_TOKEN) throw new Error(`Chưa có TELEGRAM_BOT_TOKEN trong ${LOCAL_ENV}. Điền bằng: .\\dot env`);
  const config = parseConfig(values, homedir());
  if (!existsSync(config.root)) throw new Error(`PROJECTS_ROOT không tồn tại: ${config.root}`);
  for (const [name, dir] of Object.entries(config.accounts)) if (!existsSync(dir)) throw new Error(`Tài khoản ${name}: không thấy ${dir}`);
  return config;
}

async function pair() {
  const api = telegramApi(readConfig().token);
  const me = await api('getMe');
  const code = String(randomInt(100_000, 1_000_000));
  console.log(`Mở Telegram, vào @${me.username}, gửi:\n\n  /pair ${code}\n\nĐang chờ (tối đa 5 phút)...`);
  const state = loadState(statePath);
  const until = Date.now() + 5 * 60_000;
  let tries = 0;
  while (Date.now() < until) {
    for (const u of await api('getUpdates', { offset: state.offset, timeout: 20, allowed_updates: ['message'] }, 40_000)) {
      state.offset = u.update_id + 1;
      const msg = u.message;
      if (msg?.chat.type !== 'private' || !msg.text?.startsWith('/pair')) continue;
      if (msg.text.trim() !== `/pair ${code}`) {
        if (++tries >= 5) throw new Error('Sai mã quá 5 lần. Chạy lại lệnh pair.');
        continue;
      }
      state.ownerId = msg.from.id;
      saveState(statePath, state);
      await api('sendMessage', { chat_id: msg.chat.id, text: 'Đã ghép. Chỉ tài khoản Telegram này điều khiển được Claude ở máy văn phòng.' });
      console.log(`Đã ghép với ${msg.from.first_name} (${msg.from.id}).`);
      return;
    }
  }
  throw new Error('Hết giờ chờ. Chạy lại lệnh pair.');
}

// Two bridges would fight over the bot and over the hook link. The OS frees the name when the process ends.
// "stop" on the same name asks the running bridge to finish.
const INSTANCE = { win32: '\\\\.\\pipe\\claude-telegram-bridge', linux: '\0claude-telegram-bridge' }[process.platform];
function claimSingleInstance(onStop) {
  if (!INSTANCE) return Promise.resolve();
  return new Promise((ok, no) => {
    const lock = createServer(socket => {
      socket.on('error', () => {});
      socket.once('data', d => { if (String(d).trim() === 'stop') onStop(); });
    }).listen(INSTANCE, () => { lock.unref(); ok(); });
    lock.on('error', e => no(e.code === 'EADDRINUSE' || e.code === 'EACCES' ? new Error('Cầu nối đã chạy sẵn, không mở thêm bản nữa.') : e));
  });
}

async function run() {
  const config = readConfig();
  let shutdown = () => process.exit(0);
  await claimSingleInstance(() => shutdown());
  if (!loadState(statePath).ownerId) throw new Error('Chưa ghép Telegram. Chạy: .\\dot telegram pair');
  const { query } = await import('@anthropic-ai/claude-agent-sdk');
  const api = telegramApi(config.token);
  const bridge = createBridge({ api, query, config, statePath, log });
  process.on('unhandledRejection', e => log(`unhandled: ${e?.stack ?? e}`));
  const stop = new AbortController();
  shutdown = () => { bridge.stopAll(); bridge.stopLink(); stop.abort(); setTimeout(() => process.exit(0), 1500); };
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => shutdown());
  // Right after sign-in the network may not be up yet.
  for (let i = 0; ; i++) {
    try {
      await api('setMyCommands', { commands: [
        ...bridge.names.map(n => ({ command: n, description: `Giao việc cho claude-${n}` })),
        { command: 'project', description: 'Chọn dự án' }, { command: 'new', description: 'Phiên mới' },
        { command: 'status', description: 'Đang làm gì' }, { command: 'stop', description: 'Dừng việc' }, { command: 'help', description: 'Hướng dẫn' },
      ] });
      break;
    } catch (e) {
      if (e.code || i >= 60) throw e;
      log(`chờ mạng: ${e.message}`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  await bridge.startLink();
  log(`running: ${bridge.names.join(', ')} in ${config.root}`);
  await bridge.send('🟢 Máy văn phòng đã sẵn sàng. /help để xem lệnh.').catch(e => log(e.message));
  await bridge.poll(stop.signal);
}

const wait = ms => new Promise(r => setTimeout(r, ms));
// Sends a word to the running bridge; false if none is running
const contact = word => new Promise(done => {
  const socket = connect(INSTANCE, () => { if (word) socket.write(word); setTimeout(() => { socket.destroy(); done(true); }, 200); });
  socket.on('error', () => done(false));
});
async function waitUntil(running, seconds) {
  for (let i = 0; i < seconds * 2; i++) { if (await contact() === running) return true; await wait(500); }
  return false;
}
function needInstance() {
  if (!INSTANCE) throw new Error('Lệnh này chỉ có trên Windows và Linux. Dùng: telegram run');
}

// A script that starts the bridge with a hidden console, which Claude Code and its hooks then share.
function writeHiddenStarter(file) {
  const q = s => `""${s}""`;
  mkdirSync(dirname(file), { recursive: true });
  // UTF-16 with BOM: Windows Script Host reads other encodings as the ANSI code page.
  writeFileSync(file, `\ufeffCreateObject("WScript.Shell").Run "${q(process.execPath)} ${q(join(here, 'cli.mjs'))} run", 0, False\r\n`, 'utf16le');
}

// Whether node_modules holds what package-lock.json asks for: an update may have changed it.
function librariesReady() {
  const packages = file => { try { return JSON.parse(readFileSync(join(here, file), 'utf8')).packages; } catch { return null; } };
  const want = packages('package-lock.json'), have = packages('node_modules/.package-lock.json');
  return Boolean(have) && Object.entries(want).every(([k, p]) => !k || (have[k] ? have[k].version === p.version : p.optional || p.peer));
}

async function start() {
  needInstance();
  if (await contact()) { console.log('Cầu nối đang chạy sẵn.'); return; }
  readConfig();
  if (!loadState(statePath).ownerId) throw new Error('Chưa ghép Telegram. Chạy: .\\dot telegram pair');
  if (!librariesReady()) setup();
  if (process.platform === 'win32') {
    const file = join(local, 'start.vbs');
    writeHiddenStarter(file);
    spawn('wscript.exe', [file], { detached: true, stdio: 'ignore' }).unref();
  } else spawn(process.execPath, [join(here, 'cli.mjs'), 'run'], { detached: true, stdio: 'ignore' }).unref();
  if (!await waitUntil(true, 20)) throw new Error('Cầu nối không khởi động được. Xem: .\\dot telegram log');
  console.log('Cầu nối đang chạy ẩn. Đóng cửa sổ này được.');
}

async function stop() {
  needInstance();
  if (!await contact('stop')) { console.log('Cầu nối không chạy.'); return; }
  if (!await waitUntil(false, 6)) {
    // A bridge started before this command existed does not know "stop".
    if (process.platform !== 'win32') throw new Error('Cầu nối không dừng. Tìm và dừng tiến trình cli.mjs run bằng tay.');
    spawnSync('powershell.exe', ['-NoProfile', '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match '(telegram[\\\\/]|\\s)cli\\.mjs"?\\s+run' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { stdio: 'inherit' });
    if (!await waitUntil(false, 6)) throw new Error('Cầu nối không dừng được. Dừng node.exe của nó trong Task Manager.');
  }
  console.log('Đã dừng cầu nối.');
}

// "dot telegram": does the steps that are still missing, then starts; offers to stop a running bridge.
async function toggle() {
  needInstance();
  if (await contact()) {
    await status();
    if (await confirm('Tắt cầu nối? Việc đang chạy từ Telegram sẽ bị ngắt.', false)) await stop();
    return;
  }
  readConfig();
  if (!librariesReady()) setup();
  if (!loadState(statePath).ownerId) {
    await pair();
    if (await confirm('\nCâu hỏi và xin quyền của phiên VS Code, terminal cũng gửi qua Telegram?')) hooks('on');
    if (process.platform === 'win32' && await confirm('Tự chạy khi bạn đăng nhập Windows?')) autostart('on');
  }
  await start();
}

// After an update: a running bridge still has the old code. On a new machine: offers the first setup.
async function refresh() {
  if (!INSTANCE || !await contact()) {
    const waiting = INSTANCE && envValues().TELEGRAM_BOT_TOKEN && !loadState(statePath).ownerId;
    if (waiting && await confirm('Đã có token nhưng chưa ghép với điện thoại. Ghép và bật luôn?')) await toggle();
    else console.log(`Cầu nối không chạy${INSTANCE ? '. Bật: .\\dot telegram' : ''}`);
    return;
  }
  if (!await confirm('Khởi động lại cầu nối để dùng bản mới? Việc đang chạy từ Telegram sẽ bị ngắt.')) { console.log('Cầu nối vẫn chạy bản cũ. Khi rảnh, chạy: .\\dot telegram restart'); return; }
  await stop();
  await start();
}

async function status() {
  if (!INSTANCE) { console.log('➖ Trên macOS, cầu nối chỉ chạy trong cửa sổ: ./dot telegram run'); return; }
  const on = await contact();
  console.log(on ? '🟢 Cầu nối đang chạy.' : '⚪ Cầu nối không chạy. Bật: .\\dot telegram');
  const values = envValues();
  console.log(`Token: ${values.TELEGRAM_BOT_TOKEN ? 'có' : 'chưa có'}. Ghép Telegram: ${loadState(statePath).ownerId ? 'rồi' : 'chưa'}. Thư viện: ${existsSync(join(here, 'node_modules')) ? 'đã cài' : 'chưa cài'}.`);
}

function showLog() {
  if (!existsSync(logPath)) { console.log('Chưa có log.'); return; }
  console.log(`${logPath}\n\n${readFileSync(logPath, 'utf8').trimEnd().split('\n').slice(-40).join('\n')}`);
}

function setup() {
  // npm is a .cmd file on Windows, which only starts through a shell
  const r = spawnSync('npm ci', { cwd: here, stdio: 'inherit', shell: true });
  if (r.status !== 0) throw new Error('npm ci không chạy được. Nếu cầu nối đang chạy thì dừng trước: .\\dot telegram stop');
}

function autostart(mode) {
  if (process.platform !== 'win32') throw new Error('autostart chỉ hỗ trợ Windows.');
  const file = join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'telegram-bridge.vbs');
  if (mode === 'off') { rmSync(file, { force: true }); console.log(`Đã gỡ ${file}`); return; }
  if (mode !== 'on') throw new Error('Dùng: .\\dot telegram autostart on|off');
  writeHiddenStarter(file);
  console.log(`Đã thêm ${file}\nCầu nối sẽ tự chạy ẩn sau khi bạn đăng nhập Windows. Log: ${logPath}`);
}

const STOP_CAP = 'CLAUDE_CODE_STOP_HOOK_BLOCK_CAP';

// Adds or removes our entries in each account's settings.json. Everything else in it is kept.
function hooks(mode) {
  if (mode !== 'on' && mode !== 'off') throw new Error('Dùng: .\\dot telegram hooks on|off');
  const script = join(here, 'session-hook.mjs').replaceAll('\\', '/');
  const hook = { type: 'command', command: 'node', args: [script], timeout: 86400 };
  const ours = { PermissionRequest: { hooks: [hook] }, Stop: { hooks: [{ ...hook, timeout: 60 }] } };
  for (const [name, dir] of Object.entries(readConfig().accounts)) {
    const file = join(dir, 'settings.json');
    const before = existsSync(file) ? readFileSync(file, 'utf8') : '{}';
    const s = JSON.parse(before.replace(/^\ufeff/, ''));
    s.hooks ??= {};
    for (const event of new Set([...Object.keys(s.hooks), ...Object.keys(ours)])) {
      const kept = (s.hooks[event] ?? [])
        .map(g => ({ ...g, hooks: (g.hooks ?? []).filter(h => !(h.args ?? []).some(a => /\/agents\/telegram\/(away|session)-hook\.mjs$/.test(String(a)))) }))
        .filter(g => g.hooks.length);
      s.hooks[event] = mode === 'on' && ours[event] ? [...kept, ours[event]] : kept;
      if (!s.hooks[event].length) delete s.hooks[event];
    }
    if (!Object.keys(s.hooks).length) delete s.hooks;
    // Set by the first version of this command, no longer needed.
    if (s.env?.[STOP_CAP] === '30') { delete s.env[STOP_CAP]; if (!Object.keys(s.env).length) delete s.env; }
    mkdirSync(local, { recursive: true });
    const backup = join(local, `settings-${name}-${Date.now()}.bak.json`);
    writeFileSync(backup, before);
    writeFileSync(file, `${JSON.stringify(s, null, 2)}\n`);
    console.log(`${name}: đã ${mode === 'on' ? 'thêm' : 'gỡ'} hook Telegram trong ${file} (bản cũ: ${backup})`);
  }
}

const [cmd, arg] = process.argv.slice(2);
try {
  if (!cmd) await toggle();
  else if (cmd === 'refresh') await refresh();
  else if (cmd === 'pair') await pair();
  else if (cmd === 'run') await run();
  else if (cmd === 'start') await start();
  else if (cmd === 'stop') await stop();
  else if (cmd === 'restart') { await stop(); await start(); }
  else if (cmd === 'status') await status();
  else if (cmd === 'log') showLog();
  else if (cmd === 'setup') setup();
  else if (cmd === 'autostart') autostart(arg);
  else if (cmd === 'hooks') hooks(arg);
  else { console.log('Dùng: .\\dot telegram setup | pair | hooks on|off | start | stop | restart | status | log | autostart on|off | run'); process.exitCode = 2; }
} catch (e) {
  if (cmd === 'run') log(`fatal: ${e.message}`); else console.error(e.message);
  process.exitCode = 1;
  if (cmd === 'run') setTimeout(() => process.exit(1), 200);
}
