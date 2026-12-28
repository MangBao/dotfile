// Telegram <-> Claude Code. One private chat drives several Claude accounts on this machine.
// Claude's questions (AskUserQuestion) and permission prompts become Telegram buttons.
import { closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

const MAX_TEXT = 4000;          // Telegram's hard limit is 4096
const MAX_DETAIL_PARTS = 4;     // longest permission prompt, in messages
const STALE_SECONDS = 10 * 60;  // tasks sent while the machine was off are not run later by surprise
const PERMISSION_MODES = ['default', 'acceptEdits', 'auto', 'plan'];

const REMOTE_PROMPT = [
  'The user is away from this machine and talks to you through Telegram. They see only your final message of each turn, your AskUserQuestion questions and permission prompts.',
  'When you need a decision or a confirmation, call AskUserQuestion with concrete options instead of asking in plain text; the user can also type their own answer.',
  'Do not guess business rules: ask. Keep the final message short and readable on a phone: what was done, what was verified, what is left.',
].join('\n');

export function parseConfig(env, home) {
  const expand = p => resolve(p.replace(/^~(?=$|[\\/])/, () => home));
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is empty in .env of the dotfiles repo');
  if (!env.PROJECTS_ROOT) throw new Error('PROJECTS_ROOT is empty in .env of the dotfiles repo');
  const accounts = {};
  for (const item of (env.CLAUDE_ACCOUNTS || '').split(',').map(s => s.trim()).filter(Boolean)) {
    const m = /^([a-z][a-z0-9_]{0,15})=(.+)$/.exec(item);
    if (!m) throw new Error(`CLAUDE_ACCOUNTS: "${item}" is not <command>=<config dir>`);
    if (RESERVED.has(m[1])) throw new Error(`CLAUDE_ACCOUNTS: "${m[1]}" is already a bot command`);
    accounts[m[1]] = expand(m[2].trim());
  }
  if (!Object.keys(accounts).length) throw new Error('CLAUDE_ACCOUNTS is empty in .env of the dotfiles repo');
  const permissionMode = env.PERMISSION_MODE || undefined;
  if (permissionMode && !PERMISSION_MODES.includes(permissionMode)) {
    throw new Error(`PERMISSION_MODE must be one of: ${PERMISSION_MODES.join(', ')}`);
  }
  return { token: env.TELEGRAM_BOT_TOKEN, root: expand(env.PROJECTS_ROOT), accounts, permissionMode, notifyTurnEnd: env.NOTIFY_TURN_END !== 'off' };
}
const RESERVED = new Set(['start', 'help', 'project', 'new', 'status', 'stop', 'pair']);

const MODE_LABEL = { default: 'Manual', acceptEdits: 'Accept edits', auto: 'Auto', plan: 'Plan' };
// The mode of a session at the machine, as far as a remote run may copy it. Bypass is never copied.
export const mirrorMode = mode => (PERMISSION_MODES.includes(mode) ? mode : mode === 'dontAsk' ? 'default' : 'auto');

// Sibling repos of one project share a parent folder below the root: root/project/{fe,be}.
export function projectDirs(root, cwd) {
  const parts = relative(root, cwd).split(/[\\/]/).filter(Boolean);
  return parts.length > 1 && parts[0] !== '..' && !isAbsolute(relative(root, cwd)) ? [join(root, parts[0])] : [];
}

// What "allow and do not ask again" would add, kept to this session: nothing is written to a repo.
export function sessionGrant(suggestions = []) {
  const updates = suggestions
    .filter(u => (u.type === 'addRules' && u.behavior === 'allow') || u.type === 'addDirectories')
    .map(u => ({ ...u, destination: 'session' }));
  const text = updates.flatMap(u => (u.type === 'addRules'
    ? u.rules.map(x => (x.ruleContent ? `${x.toolName}(${x.ruleContent})` : x.toolName)) : u.directories.map(d => `thư mục ${d}`))).join(', ');
  return { updates, text };
}

export function splitText(text, size = MAX_TEXT) {
  const parts = [];
  let rest = text;
  while (rest.length > size) {
    const cut = rest.lastIndexOf('\n', size);
    let at = cut > size / 2 ? cut : size;
    if (/[\uD800-\uDBFF]/.test(rest[at - 1])) at--;   // keep emoji whole
    parts.push(rest.slice(0, at));
    rest = rest.slice(at).replace(/^\n/, '');
  }
  if (rest) parts.push(rest);
  return parts;
}

// Sessions of one account that changed within the last hour, read from Claude Code's transcripts.
// The format is internal to Claude Code: anything unexpected is skipped, never fatal.
export function recentSessions(configDir, nowSeconds, maxAgeSeconds = 3600) {
  const projects = join(configDir, 'projects');
  const found = [];
  let dirs = [];
  try { dirs = readdirSync(projects); } catch { return found; }
  for (const dir of dirs) {
    let files = [];
    try { files = readdirSync(join(projects, dir)).filter(f => f.endsWith('.jsonl')); } catch { continue; }
    for (const file of files) {
      try {
        const path = join(projects, dir, file);
        const age = nowSeconds - statSync(path).mtimeMs / 1000;
        if (age > maxAgeSeconds) continue;
        const session = readTail(path);
        if (session) found.push({ id: file.slice(0, -6), age: Math.max(0, age), ...session });
      } catch { /* being written, or gone */ }
    }
  }
  return found.sort((a, b) => a.age - b.age);
}
// Which account has each session open. Accounts may share one projects folder ("dot share-history"),
// so a transcript does not tell; <config dir>/sessions/<pid>.json does.
export function sessionOwners(accounts) {
  const owners = new Map();
  for (const [name, dir] of Object.entries(accounts)) {
    let files = [];
    try { files = readdirSync(join(dir, 'sessions')).filter(f => f.endsWith('.json')); } catch { continue; }
    for (const f of files) {
      try {
        const { sessionId, updatedAt = 0 } = JSON.parse(readFileSync(join(dir, 'sessions', f), 'utf8'));
        if (sessionId && !(owners.get(sessionId)?.updatedAt >= updatedAt)) owners.set(sessionId, { name, updatedAt });
      } catch { /* being written, or gone */ }
    }
  }
  return id => owners.get(id)?.name;
}
// Recent sessions of all accounts, each once. account is undefined if a shared history does not tell.
export function openSessions(accounts, nowSeconds, ownerOf = sessionOwners(accounts)) {
  const found = new Map();
  for (const [name, dir] of Object.entries(accounts)) {
    for (const s of recentSessions(dir, nowSeconds)) found.set(s.id, { ...s, account: found.has(s.id) ? undefined : name });
  }
  return [...found.values()].map(s => ({ ...s, account: ownerOf(s.id) ?? s.account }));
}

// Tool calls in the end of a transcript, and which of them have started running or have a result.
function toolCalls(path) {
  const calls = [], settled = new Set();
  for (const line of tailText(path).split('\n')) {
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type === 'call-started' && o.toolUseId) settled.add(o.toolUseId);
    if (!Array.isArray(o.message?.content)) continue;
    for (const b of o.message.content) {
      if (b.type === 'tool_use') calls.push(b);
      if (b.type === 'tool_result') settled.add(b.tool_use_id);
    }
  }
  return { calls, settled };
}

// In a terminal, Claude Code leaves the hook running after the dialog is answered there, so the
// transcript is the only sign of it. Returns a function that stops watching.
export function watchAnswered(h, onAnswered, everyMs = 1500) {
  const paths = [h.transcript_path];
  if (h.agent_id && h.transcript_path) {
    paths.push(join(h.transcript_path.replace(/\.jsonl$/, ''), 'subagents', `agent-${h.agent_id}.jsonl`));
  }
  const isSame = c => c.name === h.tool_name && (h.tool_input?.command !== undefined
    ? c.input?.command === h.tool_input.command : JSON.stringify(c.input) === JSON.stringify(h.tool_input));
  const before = new Set(), sizes = new Map();
  const look = first => {
    for (const path of paths) {
      try {
        const { size } = statSync(path);
        if (sizes.get(path) === size) continue;
        sizes.set(path, size);
        const { calls, settled } = toolCalls(path);
        if (first) for (const id of settled) before.add(id);   // an earlier run of the same command
        else if (calls.some(c => isSame(c) && settled.has(c.id) && !before.has(c.id))) return true;
      } catch { /* not written yet */ }
    }
    return false;
  };
  look(true);
  const timer = setInterval(() => { if (look(false)) { clearInterval(timer); onAnswered(); } }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
function tailText(path, size = 512 * 1024) {
  const fd = openSync(path, 'r');
  try {
    const total = fstatSync(fd).size, buf = Buffer.alloc(Math.min(size, total));
    readSync(fd, buf, 0, buf.length, total - buf.length);
    return buf.toString('utf8');
  } finally { closeSync(fd); }
}
function readTail(path) {
  const text = tailText(path);
  let title, cwd, step, working;
  for (const line of text.split('\n').reverse()) {
    let o;
    try { o = JSON.parse(line); } catch { continue; }   // the first line is usually cut
    title ??= o.customTitle ?? o.aiTitle;
    cwd ??= o.cwd;
    if (o.isSidechain || o.isMeta || (o.type !== 'user' && o.type !== 'assistant')) continue;
    const content = o.message?.content;
    const blocks = Array.isArray(content) ? content : [{ type: 'text', text: String(content ?? '') }];
    if (o.type === 'user' && /^<(local-)?command-/.test(blocks[0]?.text ?? '')) continue;
    if (working === undefined) {
      working = o.type === 'assistant'
        ? !['end_turn', 'stop_sequence', 'max_tokens', 'refusal'].includes(o.message?.stop_reason)
        : !blocks.some(b => /^\[Request interrupted/.test(b.text ?? ''));
    }
    const tool = blocks.findLast(b => b.type === 'tool_use');
    if (o.type === 'assistant' && tool) step ??= tool.input?.description || tool.name;
    if (title && step && cwd) break;
  }
  return working === undefined ? null : { title, cwd: cwd ?? '', step, working };
}

export function telegramApi(token, base = 'https://api.telegram.org') {
  return async function call(method, body = {}, timeoutMs = 30_000) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${base}/bot${token}/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
      });
      const data = await res.json();
      if (data.ok) return data.result;
      if (data.error_code === 429 && attempt < 3) {
        await new Promise(r => setTimeout(r, (data.parameters?.retry_after ?? 1) * 1000));
        continue;
      }
      throw Object.assign(new Error(`${method}: ${data.description}`), { code: data.error_code });
    }
  };
}

export function loadState(path) {
  let raw;
  try { raw = readFileSync(path, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { ownerId: null, offset: 0, active: null, cwd: {}, sessions: {} };
    throw e;
  }
  return JSON.parse(raw);
}
export function saveState(path, state) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(state, null, 2));
  renameSync(`${path}.tmp`, path);
}

export function createBridge({ api, query, config, statePath, log = console.log, env = process.env, now = () => Date.now() / 1000, watchMs = 1500 }) {
  const state = loadState(statePath);
  const save = () => saveState(statePath, state);
  const names = Object.keys(config.accounts);
  if (!names.includes(state.active)) state.active = names[0];
  const lanes = Object.fromEntries(names.map(n => [n, { name: n, queue: [], run: null }]));
  const pending = new Map();   // id -> open question or permission prompt
  const pickers = new Map();   // id -> { account, dirs }
  const newId = () => randomBytes(4).toString('hex');

  const send = (text, extra = {}) => api('sendMessage', { chat_id: state.ownerId, text, link_preview_options: { is_disabled: true }, ...extra });
  async function sendLong(text) { for (const part of splitText(text)) await send(part); }
  const cwdOf = name => state.cwd[name] ?? config.root;
  const label = name => `[${name} · ${basename(cwdOf(name))}]`;
  const sessionKey = name => `${name}|${cwdOf(name)}`;
  const isInsideRoot = p => { const r = relative(config.root, p); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };

  // --- prompts that wait for the user -------------------------------------------------------
  function waitFor(entry, signal) {
    const id = newId();
    return new Promise((resolveAnswer, reject) => {
      const onAbort = () => { close(entry, signal.reason?.note ?? 'Đã hủy.'); reject(new Error('aborted')); };
      Object.assign(entry, {
        id, messageIds: new Set(),
        finish(value, note) {
          signal?.removeEventListener('abort', onAbort);
          close(entry, note);
          resolveAnswer(value);
        },
      });
      pending.set(id, entry);
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });
      render(entry).catch(e => {
        signal?.removeEventListener('abort', onAbort);
        pending.delete(id);
        reject(e);
      });
    });
  }
  async function render(entry) {
    const parts = splitText(entry.text);
    for (const part of parts.slice(0, -1)) await send(part);
    entry.shown = parts.at(-1);
    const msg = await send(entry.shown, { reply_markup: { inline_keyboard: entry.keyboard() } });
    entry.messageIds.add(msg.message_id);
    entry.mainId = msg.message_id;
  }
  function close(entry, note) {
    pending.delete(entry.id);
    if (!entry.mainId) return;
    api('editMessageText', { chat_id: state.ownerId, message_id: entry.mainId, text: splitText(`${entry.shown}\n\n➡️ ${note}`)[0] })
      .catch(e => log(`edit failed: ${e.message}`));
  }

  // who: { account, tag }. account is null for a session that the bridge did not start.
  async function askQuestions(who, input, signal) {
    const answers = {};
    for (const [i, q] of input.questions.entries()) {
      const options = q.options ?? [];
      const count = input.questions.length > 1 ? ` (${i + 1}/${input.questions.length})` : '';
      const entry = {
        kind: 'question', account: who.account, session: who.session, options, multi: !!q.multiSelect, picked: new Set(),
        text: `❓ ${who.tag}${count} ${q.question}\n\n`
          + options.map((o, n) => `${n + 1}. ${o.label}${o.description ? `\n    ${o.description}` : ''}`).join('\n')
          + (q.multiSelect ? '\n\nChọn được nhiều mục, xong thì bấm Gửi.' : ''),
        keyboard() {
          const rows = options.map((o, n) => [{
            text: `${this.multi ? (this.picked.has(n) ? '☑️ ' : '⬜ ') : ''}${n + 1}. ${o.label}`.slice(0, 60),
            callback_data: `${this.id}:o${n}`,
          }]);
          if (this.multi) rows.push([{ text: '✅ Gửi', callback_data: `${this.id}:done` }]);
          rows.push([{ text: '✏️ Khác (tự nhập)', callback_data: `${this.id}:text` }]);
          return rows;
        },
      };
      answers[q.question] = await waitFor(entry, signal);
    }
    return { behavior: 'allow', updatedInput: { ...input, answers } };
  }

  async function askPermission(who, tool, input, opts) {
    const detail = tool === 'Bash' || tool === 'PowerShell' ? String(input.command ?? '')
      : tool === 'ExitPlanMode' && input.plan ? String(input.plan)
      : JSON.stringify(input, null, 2);
    const max = MAX_TEXT * MAX_DETAIL_PARTS - 1000;
    const cut = detail.length > max;
    const grant = sessionGrant(opts.suggestions);
    const scope = who.account ? 'lượt này' : 'phiên này';
    const entry = {
      kind: 'permission', account: who.account, session: who.session,
      text: [
        `🔐 ${who.tag} xin phép: ${tool}`,
        input.description && tool !== 'ExitPlanMode' ? String(input.description) : '',
        opts.decisionReason ? `Lý do: ${opts.decisionReason}` : '',
        '', cut ? detail.slice(0, max) : detail,
        cut ? `\n⚠️ Nội dung bị cắt, còn ${detail.length - max} ký tự chưa hiển thị.` : '',
        grant.text ? `\n🔁 "Không hỏi lại" sẽ cho phép trong ${scope}: ${grant.text}` : '',
      ].filter((s, i) => s || i === 3).join('\n'),
      keyboard() {
        return [
          [{ text: '✅ Cho phép', callback_data: `${this.id}:allow` }, { text: '❌ Từ chối', callback_data: `${this.id}:deny` }],
          ...(grant.text ? [[{ text: `🔁 Không hỏi lại trong ${scope}`, callback_data: `${this.id}:always` }]] : []),
          [{ text: '✏️ Từ chối và nhập yêu cầu khác', callback_data: `${this.id}:text` }],
        ];
      },
    };
    const answer = await waitFor(entry, opts.signal);
    return answer.allow
      ? { behavior: 'allow', updatedInput: input, ...(answer.always ? { updatedPermissions: grant.updates } : {}) }
      : { behavior: 'deny', message: answer.reason ? `The user declined and wrote: ${answer.reason}` : 'The user declined this action.' };
  }

  function answerWithText(entry, text) {
    if (entry.kind === 'permission') return entry.finish({ allow: false, reason: text }, `Từ chối: ${text}`);
    const extra = [...entry.picked].sort((a, b) => a - b).map(n => entry.options[n].label);
    const value = [...extra, text].join(', ');
    entry.finish(value, value);
  }

  // --- sessions open in VS Code or a terminal, forwarded by session-hook.mjs ----------------
  // Claude Code shows its own dialog at the same time; the first answer wins and closes the other.
  const linkPath = join(dirname(statePath), 'link.json');
  const hookWaits = new Set();
  let server = null;

  async function handleHook(h, signal) {
    const account = names.find(n => h.config_dir && relative(config.accounts[n], h.config_dir) === '') ?? names.find(n => {
      const r = relative(config.accounts[n], h.transcript_path ?? '');
      return r && !r.startsWith('..') && !isAbsolute(r);
    });
    const cwd = h.project_dir || h.cwd || '';
    const who = { account: null, session: h.session_id, tag: `[💻 ${account ?? '?'} · ${basename(cwd)} #${String(h.session_id ?? '').slice(0, 4)}]` };
    // VS Code starts new conversations in the mode picked last, Plan excepted. Tasks from Telegram do the same.
    if (account && h.permission_mode && mirrorMode(h.permission_mode) !== 'plan' && state.lastMode?.[account] !== mirrorMode(h.permission_mode)) {
      state.lastMode = { ...state.lastMode, [account]: mirrorMode(h.permission_mode) };
      save();
    }
    if (h.hook_event_name === 'PermissionRequest') {
      const isQuestion = h.tool_name === 'AskUserQuestion';
      const a = isQuestion ? await askQuestions(who, h.tool_input, signal)
        : await askPermission(who, h.tool_name, h.tool_input ?? {}, { signal, suggestions: h.permission_suggestions });
      const decision = a.behavior === 'deny' ? { behavior: 'deny', message: a.message }
        : isQuestion ? { behavior: 'allow', updatedInput: a.updatedInput }
        : { behavior: 'allow', ...(a.updatedPermissions ? { updatedPermissions: a.updatedPermissions } : {}) };
      return { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } };
    }
    if (h.hook_event_name === 'Stop' && account && config.notifyTurnEnd !== false && !h.background_tasks?.length) {
      const said = h.last_assistant_message ?? '', max = MAX_TEXT * MAX_DETAIL_PARTS - 1000;
      const parts = splitText(`🏁 ${who.tag} xong lượt.\n\n${said.length > max ? `(bỏ bớt phần đầu)\n${said.slice(-max)}` : said}`);
      for (const part of parts.slice(0, -1)) await send(part);
      const id = newId();
      const msg = await send(parts.at(-1), { reply_markup: { inline_keyboard: [[{ text: '✏️ Nhắn tiếp phiên này', callback_data: `${id}:resume` }]] } });
      state.ended = [...(state.ended ?? []), { id, messageIds: [msg.message_id], account, cwd, session: h.session_id, mode: h.permission_mode }].slice(-50);
      save();
    }
    return {};
  }

  async function startLink() {
    if (server) return;
    const token = randomBytes(24).toString('hex');
    server = createServer((req, res) => {
      if (req.method !== 'POST' || req.headers.authorization !== `Bearer ${token}`) { res.writeHead(403).end(); return; }
      let body = '';
      req.setEncoding('utf8');
      req.on('data', c => { body += c; });
      req.on('end', async () => {
        const abort = new AbortController();
        const answeredHere = { note: 'Đã xử lý ở máy.' };
        let h = {};
        try { h = JSON.parse(body); } catch { /* handled as an unknown event */ }
        abort.sessionId = h.session_id;
        // The turn is over, so nothing it asked can still be open.
        if (h.hook_event_name === 'Stop' && !h.background_tasks?.length) {
          for (const w of hookWaits) if (w.sessionId === h.session_id) w.abort(answeredHere);
        }
        hookWaits.add(abort);
        const unwatch = h.hook_event_name === 'PermissionRequest' ? watchAnswered(h, () => abort.abort(answeredHere), watchMs) : () => {};
        // VS Code: Claude Code kills the hook when the prompt is answered there.
        res.on('close', () => { if (!res.writableEnded) abort.abort(answeredHere); });
        let out = {};
        try { out = await handleHook(h, abort.signal); } catch (e) { if (!abort.signal.aborted) log(`session hook: ${e.stack ?? e}`); }
        unwatch();
        hookWaits.delete(abort);
        if (!res.destroyed) res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out));
      });
    });
    server.requestTimeout = 0;
    await new Promise((ok, no) => server.once('error', no).listen(0, '127.0.0.1', ok));
    server.unref();
    mkdirSync(dirname(linkPath), { recursive: true });
    writeFileSync(linkPath, JSON.stringify({ port: server.address().port, token }), { mode: 0o600 });
  }
  function stopLink() {
    rmSync(linkPath, { force: true });
    for (const a of hookWaits) a.abort({ note: 'Cầu nối đã tắt, trả lời ở máy.' });
    server?.close();
    server = null;
  }

  // --- running Claude -----------------------------------------------------------------------
  // from: { cwd, session } of a session that was opened at the machine
  function start(name, prompt, from) {
    const lane = lanes[name];
    if (lane.run) {
      lane.queue.push({ prompt, from });
      return send(`🕒 [${name}] đang bận, đã xếp hàng (${lane.queue.length}). /stop ${name} để dừng việc hiện tại.`);
    }
    if (from) {
      state.active = name;
      state.cwd[name] = from.cwd;
      state.sessions[sessionKey(name)] = from.session;
      state.modes = { ...state.modes, [from.session]: from.mode ? mirrorMode(from.mode) : undefined };
      save();
    }
    lane.run = { startedAt: now(), last: 'đang bắt đầu', abort: new AbortController(), prompt };
    lane.done = execute(lane, prompt).finally(() => {
      lane.run = null;
      const next = lane.queue.shift();
      if (next) Promise.resolve(start(name, next.prompt, next.from)).catch(e => log(e.message));
    });
    return send(`▶️ ${label(name)} đã nhận. Chế độ: ${MODE_LABEL[modeOf(name)]}`);
  }

  const modeOf = name => config.permissionMode ?? state.modes?.[state.sessions[sessionKey(name)]] ?? state.lastMode?.[name] ?? 'auto';

  async function execute(lane, prompt) {
    const { name, run } = lane;
    const key = sessionKey(name), cwd = cwdOf(name), tag = label(name);
    const typing = setInterval(() => {
      if (![...pending.values()].some(p => p.account === name)) api('sendChatAction', { chat_id: state.ownerId, action: 'typing' }).catch(() => {});
    }, 5000).unref();
    const mode = modeOf(name);
    const childEnv = { ...env, CLAUDE_CONFIG_DIR: config.accounts[name], CLAUDE_AGENT_SDK_CLIENT_APP: 'telegram-bridge/1.0.0', TELEGRAM_BRIDGE: '1' };
    delete childEnv.CLAUDECODE;
    delete childEnv.TELEGRAM_BOT_TOKEN;
    let result;
    try {
      for await (const m of query({
        prompt,
        options: {
          cwd, env: childEnv, abortController: run.abort,
          additionalDirectories: projectDirs(config.root, cwd),
          permissionMode: mode,
          ...(state.sessions[key] ? { resume: state.sessions[key] } : {}),
          systemPrompt: { type: 'preset', preset: 'claude_code', append: REMOTE_PROMPT },
          canUseTool: (tool, input, opts) => tool === 'AskUserQuestion'
            ? askQuestions({ account: name, tag }, input, opts.signal) : askPermission({ account: name, tag }, tool, input, opts),
          stderr: line => log(`[${name}] ${line.trimEnd()}`),
        },
      })) {
        if (m.type === 'system' && m.subtype === 'init') {
          state.sessions[key] = m.session_id;
          save();
          if (m.permissionMode && m.permissionMode !== mode) {
            await send(`ℹ️ ${tag} không chạy được chế độ ${MODE_LABEL[mode]}, đang dùng ${MODE_LABEL[m.permissionMode] ?? m.permissionMode}.`);
          }
        }
        if (m.type === 'assistant') for (const b of m.message.content) if (b.type === 'tool_use') run.last = b.name;
        if (m.type === 'result') result = m;
      }
      if (run.abort.signal.aborted) return;
      if (result?.subtype === 'success' && !result.is_error) await sendLong(`✅ ${tag}\n${result.result || '(xong, không có nội dung trả lời)'}`);
      else await sendLong(`⚠️ ${tag} dừng vì lỗi: ${result ? (result.errors?.join('\n') || result.result || result.subtype) : 'Claude không trả kết quả'}`);
    } catch (e) {
      log(`[${name}] ${e.stack ?? e}`);
      if (!run.abort.signal.aborted) {
        const hint = state.sessions[key] ? '\nNếu gửi lại vẫn lỗi, dùng /new để mở phiên mới.' : '';
        await sendLong(`⚠️ ${tag} lỗi: ${e.message}${hint}`).catch(err => log(err.message));
      }
    } finally {
      clearInterval(typing);
      for (const p of [...pending.values()]) if (p.account === name) close(p, 'Hết hiệu lực.');
    }
  }

  function statusText() {
    const waitingFor = id => [...pending.values()].some(p => p.session === id);
    const mine = new Set(names.filter(n => lanes[n].run).map(n => state.sessions[sessionKey(n)]));
    const open = openSessions(config.accounts, now()).filter(s => !mine.has(s.id))
      .map(s => ({ ...s, account: s.account ?? state.ended?.findLast(e => e.session === s.id)?.account }))
      .sort((a, b) => b.working - a.working || a.age - b.age);
    const ago = s => s < 60 ? 'vừa xong' : `${Math.round(s / 60)} phút trước`;
    const lines = open.slice(0, 8).map(s => {
      const what = waitingFor(s.id) ? '❓ đang chờ bạn trả lời'
        : s.working ? `⚙️ đang làm${s.step ? `: ${s.step}` : ''} (cập nhật ${ago(s.age)})` : `💤 xong lượt ${ago(s.age)}`;
      return `• [${s.account ? `${s.account} · ` : ''}${basename(s.cwd)}] ${s.title ?? `#${s.id.slice(0, 4)}`}\n   ${what}`;
    });
    return ['💻 Phiên mở ở máy (1 giờ qua):', ...(lines.length ? lines : ['Không có.']), '', '📱 Việc giao từ Telegram:',
      ...names.map(n => {
        const { run, queue } = lanes[n];
        const waiting = [...pending.values()].some(p => p.account === n);
        return `${n === state.active ? '👉 ' : ''}${label(n)} ${!run ? 'không có việc' : waiting ? 'đang chờ bạn trả lời' : `đang chạy ${Math.round((now() - run.startedAt) / 60)} phút, bước gần nhất: ${run.last}`}${queue.length ? `, ${queue.length} việc chờ` : ''}`;
      })].join('\n');
  }

  // --- commands -----------------------------------------------------------------------------
  const help = () => [
    ...names.map(n => `/${n} <việc cần làm>: giao cho claude-${n} (không kèm nội dung thì chỉ chuyển sang ${n})`),
    'Nhắn không có lệnh: gửi cho Claude đang chọn, tiếp nối phiên cũ.',
    '/project [tên]: chọn thư mục dự án', '/new: mở phiên mới',
    '/status: đang làm gì', 'Tin có 💻 là của phiên đang mở ở máy. Reply tin 🏁 để nhắn tiếp phiên đó.',
    `/stop [${names.join('|')}]: dừng việc và xóa hàng đợi`,
    '', `Đang chọn: ${label(state.active)}`,
  ].join('\n');

  function setProject(name, dir) {
    state.cwd[name] = dir;
    save();
    return send(`📁 ${label(name)} ${dir}\n${state.sessions[sessionKey(name)] ? 'Tiếp nối phiên cũ ở đây. /new nếu muốn phiên mới.' : 'Phiên mới.'}`);
  }

  async function pickProject(name, arg) {
    if (lanes[name].run) return send(`[${name}] đang chạy. Đợi xong hoặc /stop ${name} rồi hãy đổi dự án.`);
    if (arg) {
      const dir = resolve(config.root, arg);
      if (isInsideRoot(dir)) { try { if (statSync(dir).isDirectory()) return setProject(name, dir); } catch { /* fall through to search */ } }
    }
    const dirs = readdirSync(config.root, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.') && d.name.toLowerCase().includes(arg.toLowerCase()))
      .map(d => join(config.root, d.name));
    if (!dirs.length) return send(`Không thấy thư mục "${arg}" trong ${config.root}`);
    const id = newId();
    pickers.clear();
    pickers.set(id, { account: name, dirs: [config.root, ...dirs] });
    const shown = pickers.get(id).dirs.slice(0, 60);
    return send(`Chọn thư mục cho [${name}]${dirs.length > 59 ? ' (còn nữa, gõ /project <tên> để lọc)' : ''}:`, {
      reply_markup: { inline_keyboard: shown.map((d, i) => [{ text: i ? basename(d) : `📂 ${d}`, callback_data: `${id}:p${i}` }]) },
    });
  }

  async function onText(msg) {
    const text = msg.text.trim();
    // A reply to a question, or the text asked for by "Khác", is an answer and not a task.
    const target = msg.reply_to_message && [...pending.values()].find(p => p.messageIds.has(msg.reply_to_message.message_id));
    if (target) return answerWithText(target, text);
    const ended = msg.reply_to_message && state.ended?.find(e => e.messageIds.includes(msg.reply_to_message.message_id));
    if (ended && lanes[ended.account]) return start(ended.account, text, ended);

    const m = /^\/([a-z0-9_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(text);
    if (!m) {
      const waiting = [...pending.values()].filter(p => p.awaitingText);
      if (waiting.length === 1) return answerWithText(waiting[0], text);
      if (waiting.length > 1) return send('Đang có nhiều câu hỏi chờ nhập. Hãy Trả lời (reply) đúng câu hỏi cần điền.');
      if ([...pending.values()].some(p => p.account === state.active)) {
        return send(`[${state.active}] đang chờ bạn trả lời câu hỏi ở trên. Bấm nút, hoặc Trả lời (reply) vào câu hỏi đó để nhập ý khác.`);
      }
      if ([...pending.values()].some(p => p.account === null)) {
        return send(`Tin này trả lời phiên nào? Hãy Trả lời (reply) đúng tin 💻 ở trên. Còn muốn giao việc mới thì dùng /${names.join(' hoặc /')}.`);
      }
      return start(state.active, text);
    }
    const cmd = m[1].toLowerCase(), arg = (m[2] ?? '').trim();
    if (lanes[cmd]) {
      state.active = cmd;
      save();
      return arg ? start(cmd, arg) : send(`Đã chuyển sang ${label(cmd)}`);
    }
    switch (cmd) {
      case 'start': case 'help': return send(help());
      case 'project': return pickProject(state.active, arg);
      case 'new':
        if (lanes[state.active].run) return send(`[${state.active}] đang chạy. /stop ${state.active} trước.`);
        delete state.sessions[sessionKey(state.active)];
        save();
        return send(`🆕 ${label(state.active)} phiên mới.`);
      case 'status':
        return sendLong(statusText());
      case 'stop': {
        const name = arg || state.active;
        if (!lanes[name]) return send(`Không có "${name}". Dùng: ${names.join(', ')}`);
        const { run, queue } = lanes[name];
        const dropped = queue.splice(0).length;
        if (!run) return send(`[${name}] không có việc nào đang chạy.`);
        run.abort.abort();
        return send(`⏹ Đã dừng [${name}]${dropped ? `, bỏ ${dropped} việc trong hàng đợi` : ''}. File đã sửa vẫn giữ nguyên.`);
      }
      default: return send(`Không có lệnh /${cmd}.\n\n${help()}`);
    }
  }

  async function onButton(cb) {
    const [id, action] = (cb.data ?? '').split(':');
    const ack = text => api('answerCallbackQuery', { callback_query_id: cb.id, ...(text ? { text } : {}) }).catch(() => {});
    const picker = pickers.get(id);
    if (picker && /^p\d+$/.test(action)) {
      await ack();
      if (lanes[picker.account].run) return send(`[${picker.account}] đang chạy, chưa đổi được dự án.`);
      return setProject(picker.account, picker.dirs[Number(action.slice(1))]);
    }
    const ended = action === 'resume' && state.ended?.find(e => e.id === id);
    if (ended) {
      await ack();
      const msg = await send('✏️ Nhập tin nhắn cho phiên này:', { reply_markup: { force_reply: true } });
      ended.messageIds.push(msg.message_id);
      return save();
    }
    const entry = pending.get(id);
    if (!entry) return ack('Câu hỏi này đã hết hiệu lực.');
    if (action === 'text') {
      await ack();
      entry.awaitingText = true;
      const msg = await send(entry.kind === 'question' ? '✏️ Nhập câu trả lời của bạn:' : '✏️ Nhập yêu cầu của bạn:', { reply_markup: { force_reply: true } });
      entry.messageIds.add(msg.message_id);
      return;
    }
    if (entry.kind === 'permission') {
      await ack();
      if (action === 'allow') entry.finish({ allow: true }, 'Cho phép');
      if (action === 'always') entry.finish({ allow: true, always: true }, 'Cho phép, không hỏi lại');
      if (action === 'deny') entry.finish({ allow: false }, 'Từ chối');
      return;
    }
    if (action === 'done') {
      if (!entry.picked.size) return ack('Chọn ít nhất một mục.');
      await ack();
      const value = [...entry.picked].sort((a, b) => a - b).map(n => entry.options[n].label).join(', ');
      return entry.finish(value, value);
    }
    const n = /^o\d+$/.test(action ?? '') ? Number(action.slice(1)) : -1;
    if (!entry.options[n]) return ack();
    await ack();
    if (!entry.multi) return entry.finish(entry.options[n].label, entry.options[n].label);
    entry.picked.has(n) ? entry.picked.delete(n) : entry.picked.add(n);
    return api('editMessageReplyMarkup', { chat_id: state.ownerId, message_id: entry.mainId, reply_markup: { inline_keyboard: entry.keyboard() } });
  }

  async function handleUpdate(u) {
    const from = u.message?.from ?? u.callback_query?.from;
    const chat = u.message?.chat ?? u.callback_query?.message?.chat;
    if (!from || !state.ownerId || from.id !== state.ownerId || chat?.type !== 'private') return;   // silent for strangers
    if (u.callback_query) return onButton(u.callback_query);
    if (now() - u.message.date > STALE_SECONDS) {
      return send(`⏭ Bỏ qua tin gửi lúc máy văn phòng không hoạt động: "${(u.message.text ?? '(không phải chữ)').slice(0, 200)}". Gửi lại nếu vẫn cần.`);
    }
    if (!u.message.text) return send('Hiện chỉ nhận tin nhắn chữ.');
    return onText(u.message);
  }

  async function poll(signal) {
    let conflicts = 0;
    while (!signal?.aborted) {
      try {
        const updates = await api('getUpdates', { offset: state.offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }, 70_000);
        conflicts = 0;
        for (const u of updates) {
          state.offset = u.update_id + 1;
          save();                       // before handling: a crash must not run a task twice
          await handleUpdate(u).catch(e => log(`update ${u.update_id}: ${e.stack ?? e}`));
        }
      } catch (e) {
        if (signal?.aborted) return;
        if (e.code === 401 || e.code === 404) throw new Error('Telegram không nhận token. Kiểm tra TELEGRAM_BOT_TOKEN.');
        if (e.code === 409 && ++conflicts >= 5) throw new Error('Một chương trình khác đang dùng bot này (409). Có thể cầu nối đã chạy sẵn.');
        log(`poll: ${e.message}`);
        await new Promise(r => setTimeout(r, 3000));
      }
    }
  }

  return { state, save, lanes, pending, send, handleUpdate, poll, names, startLink, stopLink,
    stopAll() { for (const l of Object.values(lanes)) { l.queue.length = 0; l.run?.abort.abort(); } } };
}
