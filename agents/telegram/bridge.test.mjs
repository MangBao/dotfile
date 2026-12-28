import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBridge, openSessions, parseConfig, projectDirs, recentSessions, saveState, splitText } from './bridge.mjs';
import { parseEnv } from '../../lib/env.mjs';

const OWNER = 7;
const tick = (ms = 15) => new Promise(r => setTimeout(r, ms));

function setup(script) {
  const dir = mkdtempSync(join(tmpdir(), 'tg-'));
  const root = join(dir, 'root');
  mkdirSync(join(root, 'shop-api'), { recursive: true });
  const statePath = join(dir, 'state.json');
  saveState(statePath, { ownerId: OWNER, offset: 0, active: null, cwd: {}, sessions: {} });
  const calls = [], runs = [];
  let mid = 100, uid = 0;
  const api = async (method, body) => { calls.push({ method, ...body }); return method === 'sendMessage' ? { message_id: ++mid } : true; };
  async function* query({ prompt, options }) {
    const run = { prompt, options };
    runs.push(run);
    yield { type: 'system', subtype: 'init', session_id: `s${runs.length}` };
    const result = await script(run, options);
    yield { type: 'result', subtype: 'success', result: String(result) };
  }
  const bridge = createBridge({ api, query, config: { root, accounts: { me: '/cfg/me', team: '/cfg/team' } }, statePath, watchMs: 20, log: () => {}, env: { TELEGRAM_BOT_TOKEN: 'x' } });
  const from = { id: OWNER }, chat = { id: OWNER, type: 'private' };
  const say = (text, extra = {}) => bridge.handleUpdate({ update_id: ++uid, message: { from, chat, date: Date.now() / 1000, text, ...extra } });
  const texts = () => calls.filter(c => c.method === 'sendMessage').map(c => c.text);
  const buttons = () => calls.findLast(c => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard.flat();
  const press = async (match, who = from) => {
    const b = buttons().find(x => x.text.includes(match));
    assert.ok(b, `no button ${match}`);
    await bridge.handleUpdate({ update_id: ++uid, callback_query: { id: 'cb', from: who, message: { chat }, data: b.callback_data } });
    await tick();
  };
  return { bridge, calls, runs, say, texts, buttons, press, root, statePath };
}
const QUESTION = { questions: [{ question: 'DB nào?', header: 'DB', multiSelect: false, options: [{ label: 'MySQL', description: 'cũ' }, { label: 'Postgres', description: 'mới' }] }] };
const MULTI = { questions: [{ question: 'Phần nào?', header: 'P', multiSelect: true, options: [{ label: 'API' }, { label: 'UI' }, { label: 'Batch' }] }] };
const signal = () => new AbortController().signal;
const ask = input => async (_, o) => JSON.stringify((await o.canUseTool('AskUserQuestion', input, { signal: signal() })).updatedInput.answers);

test('choosing an option returns its label', async () => {
  const t = setup(ask(QUESTION));
  await t.say('/team làm đi'); await tick();
  assert.equal(t.runs[0].options.env.CLAUDE_CONFIG_DIR, '/cfg/team');
  assert.equal(t.runs[0].options.env.TELEGRAM_BOT_TOKEN, undefined);
  await t.press('Postgres');
  assert.match(t.texts().at(-1), /"DB nào\?":"Postgres"/);
});
test('"Khác" sends the typed text as the answer, not as a new task', async () => {
  const t = setup(ask(QUESTION));
  await t.say('làm đi'); await tick();
  await t.press('Khác'); await t.say('SQLite'); await tick();
  assert.match(t.texts().at(-1), /"DB nào\?":"SQLite"/);
  assert.equal(t.runs.length, 1);
});
test('text that is not a reply is not taken as an answer', async () => {
  const t = setup(ask(QUESTION));
  await t.say('làm đi'); await tick();
  await t.say('ok'); await tick();
  assert.match(t.texts().at(-1), /đang chờ bạn trả lời/);
  assert.equal(t.runs.length, 1);
});
test('replying to the question message answers it', async () => {
  const t = setup(ask(QUESTION));
  await t.say('làm đi'); await tick();
  await t.say('MariaDB', { reply_to_message: { message_id: [...t.bridge.pending.values()][0].mainId } }); await tick();
  assert.match(t.texts().at(-1), /MariaDB/);
});
test('multi select toggles and submits; "Khác" keeps the ticked options', async () => {
  const t = setup(ask(MULTI));
  await t.say('x'); await tick();
  await t.press('Batch'); await t.press('API'); await t.press('UI'); await t.press('UI'); await t.press('Gửi');
  assert.match(t.texts().at(-1), /"Phần nào\?":"API, Batch"/);
  await t.say('y'); await tick();
  await t.press('UI'); await t.press('Khác'); await t.say('Docs'); await tick();
  assert.match(t.texts().at(-1), /"Phần nào\?":"UI, Docs"/);
});
test('several questions are asked one after another', async () => {
  const t = setup(ask({ questions: [...QUESTION.questions, ...MULTI.questions] }));
  await t.say('x'); await tick();
  assert.equal(t.bridge.pending.size, 1);
  await t.press('MySQL'); await t.press('UI'); await t.press('Gửi');
  assert.match(t.texts().at(-1), /MySQL.*UI/);
});
test('permission: allow, deny, deny with a reason', async () => {
  const t = setup(async (_, o) => JSON.stringify(await o.canUseTool('Bash', { command: 'npm publish' }, { signal: signal() })));
  await t.say('x'); await tick();
  assert.match(t.texts().at(-1), /npm publish/);
  await t.press('Cho phép'); assert.match(t.texts().at(-1), /"allow"/);
  await t.say('x'); await tick(); await t.press('❌'); assert.match(t.texts().at(-1), /"deny"/);
  await t.say('x'); await tick(); await t.press('yêu cầu khác'); await t.say('dry-run thôi'); await tick();
  assert.match(t.texts().at(-1), /declined and wrote: dry-run thôi/);
});
test('a cut permission prompt says so', async () => {
  const t = setup(async (_, o) => (await o.canUseTool('Bash', { command: 'a'.repeat(30000) }, { signal: signal() })).behavior);
  await t.say('x'); await tick(40);
  assert.match(t.texts().at(-1), /Nội dung bị cắt/);
  await t.press('❌');
});
test('strangers and groups are ignored', async () => {
  const t = setup(ask(QUESTION));
  const msg = { chat: { id: 9, type: 'private' }, date: Date.now() / 1000, text: '/me rm' };
  await t.bridge.handleUpdate({ update_id: 1, message: { ...msg, from: { id: 9 } } });
  await t.bridge.handleUpdate({ update_id: 2, message: { ...msg, from: { id: OWNER }, chat: { id: -1, type: 'group' } } });
  assert.equal(t.calls.length + t.runs.length, 0);
  await t.say('x'); await tick();
  await t.press('MySQL', { id: 9 });
  assert.equal(t.bridge.pending.size, 1);
});
test('tasks sent while the machine was off are not run', async () => {
  const t = setup(async () => 'ran');
  await t.say('xóa hết', { date: Date.now() / 1000 - 3600 }); await tick();
  assert.equal(t.runs.length, 0);
  assert.match(t.texts().at(-1), /Bỏ qua/);
});
test('session is resumed, survives a restart, and /new clears it', async () => {
  const t = setup(async () => 'ok');
  await t.say('a'); await tick(); await t.say('b'); await tick();
  assert.equal(t.runs[0].options.resume, undefined);
  assert.equal(t.runs[1].options.resume, 's1');
  assert.ok(Object.values(JSON.parse(readFileSync(t.statePath, 'utf8')).sessions).includes('s2'));
  await t.say('/new'); await t.say('c'); await tick();
  assert.equal(t.runs[2].options.resume, undefined);
});
test('both accounts run at once; the same account queues; /stop clears', async () => {
  const release = [];
  const t = setup(r => new Promise((ok, no) => { release.push(ok); r.options.abortController.signal.addEventListener('abort', () => no(new Error('aborted'))); }));
  await t.say('/me 1'); await t.say('/team 2'); await t.say('/me 3'); await tick();
  assert.deepEqual(t.runs.map(r => r.prompt), ['1', '2']);
  release[0]('xong'); await tick();
  assert.deepEqual(t.runs.map(r => r.prompt), ['1', '2', '3']);
  await t.say('/me 4'); await t.say('/stop me'); await tick();
  assert.equal(t.runs.length, 3);
  assert.equal(t.bridge.lanes.me.run, null);
  assert.ok(t.bridge.lanes.team.run);
  t.bridge.stopAll(); await tick();
});
test('project picker stays inside the root', async () => {
  const t = setup(async () => 'ok');
  await t.say('/project ../..');
  assert.match(t.texts().at(-1), /Không thấy/);
  await t.say('/project'); await t.press('shop-api');
  await t.say('x'); await tick();
  assert.equal(t.runs[0].options.cwd, join(t.root, 'shop-api'));
});
test('config and text helpers', () => {
  const c = parseConfig(parseEnv('TELEGRAM_BOT_TOKEN="1:a"\r\nPROJECTS_ROOT=/p\r\nCLAUDE_ACCOUNTS=me=~/.claude-me, team=~/.claude-team\r\nPERMISSION_MODE=\r\n'), '/h');
  assert.deepEqual(c.accounts, { me: resolve('/h/.claude-me'), team: resolve('/h/.claude-team') });
  assert.throws(() => parseConfig({ TELEGRAM_BOT_TOKEN: 'x', PROJECTS_ROOT: '/p', CLAUDE_ACCOUNTS: 'stop=~/a' }, '/h'), /already/);
  assert.throws(() => parseConfig({ TELEGRAM_BOT_TOKEN: 'x', PROJECTS_ROOT: '/p', CLAUDE_ACCOUNTS: 'a=~/a', PERMISSION_MODE: 'bypassPermissions' }, '/h'), /PERMISSION_MODE/);
  const parts = splitText('😀'.repeat(5000));
  assert.ok(parts.every(p => p.length <= 4000 && !/^[\uDC00-\uDFFF]/.test(p)));
  assert.equal(parts.join(''), '😀'.repeat(5000));
});

// Runs the real hook script against the bridge's local server.
function hook(t, input, env = {}) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./session-hook.mjs', import.meta.url))],
    { env: { ...process.env, TELEGRAM_LINK_FILE: join(dirname(t.statePath), 'link.json'), CLAUDE_PROJECT_DIR: '/w/shop', ...env } });
  let out = '';
  child.stdout.on('data', c => { out += c; });
  child.stdin.end(JSON.stringify({ session_id: 'abcdef', cwd: '/w/shop/sub', transcript_path: resolve('/cfg/team/projects/x.jsonl'), ...input }));
  return { child, done: new Promise(r => child.on('close', () => r(out && JSON.parse(out)))) };
}
const until = async f => { for (let i = 0; i < 200 && !f(); i++) await tick(20); assert.ok(f(), 'timed out'); };
const ASK = { hook_event_name: 'PermissionRequest', tool_name: 'AskUserQuestion', tool_input: QUESTION };

test('open session: question and permission are answered on Telegram', async () => {
  const t = setup(async () => 'x');
  await t.bridge.startLink();
  let h = hook(t, ASK);
  await until(() => t.bridge.pending.size);
  assert.match(t.texts().at(-1), /💻 team · shop #abcd/);
  await t.say('ok'); assert.equal(t.runs.length, 0);   // plain text must not start a new task
  await t.press('Khác'); await t.say('SQLite');
  assert.deepEqual((await h.done).hookSpecificOutput.decision, { behavior: 'allow', updatedInput: { ...QUESTION, answers: { 'DB nào?': 'SQLite' } } });
  h = hook(t, { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'gh pr create' } });
  await until(() => t.bridge.pending.size); await t.press('Cho phép');
  assert.deepEqual((await h.done).hookSpecificOutput.decision, { behavior: 'allow' });
  t.bridge.stopLink();
});
test('open session: end of turn does not block, and a reply resumes that session', async () => {
  const t = setup(async () => 'x');
  await t.bridge.startLink();
  assert.equal(await hook(t, { hook_event_name: 'Stop', last_assistant_message: 'Mở PR không?' }).done, '');
  assert.match(t.texts().at(-1), /Mở PR không\?/);
  await t.press('Nhắn tiếp');
  const id = t.bridge.state.ended[0].messageIds.at(-1);
  await t.say('mở đi', { reply_to_message: { message_id: id } }); await tick();
  assert.equal(t.runs[0].prompt, 'mở đi');
  assert.equal(t.runs[0].options.resume, 'abcdef');
  assert.equal(t.runs[0].options.cwd, '/w/shop');
  assert.equal(t.runs[0].options.env.CLAUDE_CONFIG_DIR, '/cfg/team');
  t.bridge.stopLink();
});
test('open session: falls back when the bridge is off, owns the session, or the machine answers first', async () => {
  const t = setup(async () => 'x');
  assert.equal(await hook(t, ASK).done, '');
  await t.bridge.startLink();
  assert.equal(await hook(t, ASK, { TELEGRAM_BRIDGE: '1' }).done, '');
  let h = hook(t, ASK);
  await until(() => t.bridge.pending.size); h.child.kill();
  await until(() => !t.bridge.pending.size);
  assert.match(t.calls.at(-1).text, /Đã xử lý ở máy/);
  h = hook(t, ASK);
  await until(() => t.bridge.pending.size); t.bridge.stopLink();
  assert.equal(await h.done, '');
});

test('open sessions are read from transcripts: working, finished, interrupted, old', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cfg-')), p = join(dir, 'projects', 'x');
  mkdirSync(p, { recursive: true });
  const say = (type, content, extra = {}) => ({ type, cwd: '/w/shop', message: { content, ...extra } });
  const tool = say('assistant', [{ type: 'tool_use', name: 'Bash', input: { description: 'Read docs' } }], { stop_reason: 'tool_use' });
  const put = (name, rows, age = 5) => {
    writeFileSync(join(p, `${name}.jsonl`), 'cut line"}\n' + rows.map(r => JSON.stringify(r)).join('\n') + '\n');
    utimesSync(join(p, `${name}.jsonl`), 100000 - age, 100000 - age);
  };
  put('work', [{ type: 'ai-title', aiTitle: 'Bug của Bảo' }, tool, say('user', [{ type: 'tool_result' }]), { type: 'last-prompt' }]);
  put('done', [tool, say('assistant', [{ type: 'text', text: 'ok' }], { stop_reason: 'end_turn' }), say('user', '<local-command-stdout>')], 10);
  put('stop', [tool, say('user', [{ type: 'text', text: '[Request interrupted by user]' }])], 20);
  put('old', [tool], 9000);
  assert.deepEqual(recentSessions(dir, 100000).map(s => [s.id, s.working]), [['work', true], ['done', false], ['stop', false]]);
  assert.deepEqual(recentSessions(dir, 100000)[0], { id: 'work', age: 5, title: 'Bug của Bảo', cwd: '/w/shop', step: 'Read docs', working: true });
  assert.deepEqual(recentSessions('/none', 1000), []);
});

test('accounts with a shared history: each session once, under the account that has it open', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cfg-')), accounts = { me: join(dir, 'me'), team: join(dir, 'team') };
  mkdirSync(join(dir, 'shared', 'x'), { recursive: true });
  for (const d of Object.values(accounts)) { mkdirSync(join(d, 'sessions'), { recursive: true }); symlinkSync(join(dir, 'shared'), join(d, 'projects'), 'junction'); }
  for (const id of ['a', 'b', 'c']) {
    writeFileSync(join(dir, 'shared', 'x', `${id}.jsonl`), `${JSON.stringify({ type: 'assistant', cwd: '/w/shop', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] } })}\n`);
  }
  const open = (name, pid, sessionId, updatedAt) => writeFileSync(join(accounts[name], 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId, updatedAt }));
  open('team', 1, 'a', 10); open('team', 2, 'b', 10); open('me', 3, 'b', 20);
  const found = openSessions(accounts, Date.now() / 1000);
  assert.deepEqual(Object.fromEntries(found.map(s => [s.id, s.account])), { a: 'team', b: 'me', c: undefined });
  assert.equal(found.length, 3);
});
test('open session: the account comes from the config folder, not from the shared transcript', async () => {
  const t = setup(async () => 'x');
  await t.bridge.startLink();
  await hook(t, { hook_event_name: 'Stop', last_assistant_message: 'xong', transcript_path: '/cfg/shared/projects/x/abcdef.jsonl' }, { CLAUDE_CONFIG_DIR: '/cfg/me' }).done;
  assert.match(t.texts().at(-1), /💻 me · shop/);
  t.bridge.stopLink();
});

test('permission mode follows the session at the machine', async () => {
  const t = setup(async () => 'x');
  await t.say('/team a'); await tick();
  assert.equal(t.runs[0].options.permissionMode, 'auto');
  await t.bridge.startLink();
  const stop = (session_id, permission_mode) => hook(t, { hook_event_name: 'Stop', session_id, permission_mode, last_assistant_message: 'x' }).done;
  await stop('edits', 'acceptEdits'); await stop('plan', 'plan'); await stop('bypass', 'bypassPermissions');
  const reply = async n => { await t.say('go', { reply_to_message: { message_id: t.bridge.state.ended[n].messageIds[0] } }); await tick(); return t.runs.at(-1).options.permissionMode; };
  assert.equal(await reply(0), 'acceptEdits');
  assert.equal(await reply(1), 'plan');
  assert.equal(await reply(2), 'auto');
  await stop('manual', 'default');
  await t.say('/new'); await t.say('b'); await tick();
  assert.equal(t.runs.at(-1).options.permissionMode, 'default');
  t.bridge.stopLink();
});
test('"do not ask again" is limited to the session and leaves out mode changes', async () => {
  const suggestions = [{ type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'npm test:*' }] }, { type: 'setMode', mode: 'acceptEdits', destination: 'session' }];
  const t = setup(async (_, o) => JSON.stringify(await o.canUseTool('Bash', { command: 'npm test' }, { signal: signal(), suggestions })));
  await t.say('x'); await tick();
  assert.match(t.texts().at(-1), /Bash\(npm test:\*\)/);
  await t.press('Không hỏi lại');
  assert.deepEqual(JSON.parse(t.texts().at(-1).split('\n').slice(1).join('')).updatedPermissions, [{ ...suggestions[0], destination: 'session' }]);
});
test('access covers the sibling repos of the project and nothing more', () => {
  assert.deepEqual(projectDirs('/r', '/r/shop/fe'), [join('/r', 'shop')]);
  assert.deepEqual(projectDirs('/r', '/r/shop'), []);
  assert.deepEqual(projectDirs('/r', '/r'), []);
  assert.deepEqual(projectDirs('/r', '/other/x/y'), []);
});

test('open session: a prompt answered in the terminal is closed on Telegram', async () => {
  const t = setup(async () => 'x');
  await t.bridge.startLink();
  const transcript_path = join(dirname(t.statePath), 's.jsonl');
  const use = id => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'gh pr view' } }] } });
  const started = id => JSON.stringify({ type: 'call-started', toolUseId: id });
  const result = id => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id }] } });
  const input = { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'gh pr view' }, transcript_path };
  for (const settle of [started, result]) {
    writeFileSync(transcript_path, [use('old'), result('old'), use('new')].join('\n'));   // same command ran before
    const h = hook(t, input);
    await until(() => t.bridge.pending.size); await tick(80);
    assert.equal(t.bridge.pending.size, 1);
    writeFileSync(transcript_path, [use('old'), result('old'), use('new'), settle('new')].join('\n'));
    assert.equal(await h.done, '');
    assert.equal(t.bridge.pending.size, 0);
    assert.match(t.calls.at(-1).text, /Đã xử lý ở máy/);
  }
  const h = hook(t, { ...input, transcript_path: '/none' });   // unreadable transcript: the end of the turn closes it
  await until(() => t.bridge.pending.size);
  await hook(t, { hook_event_name: 'Stop', last_assistant_message: 'x' }).done;
  assert.equal(await h.done, '');
  t.bridge.stopLink();
});
