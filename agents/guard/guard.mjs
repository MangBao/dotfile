#!/usr/bin/env node
// Shared policy guard for AI agent hooks: Claude Code, Cursor, Antigravity.
// Usage:  node guard.mjs <claude|cursor|antigravity>   (hook JSON on stdin)
// Blocks: reading/writing secret files (.env*, keys), destructive and
// git commit/push commands, agents editing their own rules/hooks/guard, and
// anything listed in a project's .agentignore (see agentignore.mjs).
// MCP tools are checked by name (mcpDeny). Rules live in policy.json next to this file.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ignoredBy as findIgnore, toAbs } from './agentignore.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const policy = JSON.parse(readFileSync(process.env.AGENT_GUARD_TEST_POLICY || join(here, 'policy.json'), 'utf8'));
const ignoredBy = (p) => (policy.agentIgnore === false ? null : findIgnore(p));
const secretRes = policy.secretFiles.map((p) => new RegExp(p, 'i'));
const allowRes = policy.secretFileAllow.map((p) => new RegExp(p, 'i'));
const protectedRes = (policy.protectedFiles || []).map((p) => new RegExp(p, 'i'));
const writeCmdRe = policy.writeCommand ? new RegExp(policy.writeCommand, 'i') : null;
const cmdRules = policy.blockedCommands.map((r) => ({ re: new RegExp(r.pattern, r.flags || ''), reason: r.reason }));

const mcpRules = (policy.mcpDeny || []).map((r) => ({ re: new RegExp(r.pattern, r.flags || ''), reason: r.reason }));

// Commands that need the user's yes
const askCmds = (policy.askCommands || []).map((r) => ({ re: new RegExp(r.pattern, r.flags || ''), reason: r.reason }));

// Services where everything except reading needs the user's yes, in every permission mode
const askRule = policy.mcpAsk && { server: new RegExp(policy.mcpAsk.servers, 'i'), read: new RegExp(policy.mcpAsk.readTools) };
function needsYes(short) {
  const [server, name] = short.split(/\/(.*)/s);
  return Boolean(askRule && name && askRule.server.test(server) && !askRule.read.test(name));
}

const PATH_KEY = /(path|file|dir|includes?|glob|target)/i;
const HINT_CMD = 'Lenh nay de nguoi dung tu chay neu that su can. Khong tim cach khac de lach.';
const HINT = 'Neu can gia tri trong file nay, hay hoi nguoi dung. Neu can commit/push, de nguoi dung tu chay.';
const HINT_PROTECTED = 'Rules, hook va guard chi duoc nguoi dung tu sua tay.';
const HINT_MCP = 'Hoi nguoi dung de ho tu lam buoc nay, hoac sua mcpDeny trong policy.json.';
const HINT_IGNORED = 'Duong dan nay nam trong .agentignore: khong doc, liet ke, tim kiem hay sua. Hoi nguoi dung neu that su can.';
// Commands that take bare folder/file names (e.g. `ls private`); other commands only have tokens with / \\ or . checked.
const READ_CMD = /(^|[\s;&|(])(cat|type|ls|dir|tree|cd|pushd|more|less|head|tail|grep|rg|findstr|find|Get-Content|gc|Get-ChildItem|gci|Select-String|sls|code|start|explorer|cp|copy|mv|move|xcopy|robocopy|tar|zip|7z)(?=\s|$)/i;

// Tools that write files; everything else with a path is treated as a read.
const WRITE_TOOLS = {
  claude: /^(Edit|MultiEdit|Write|NotebookEdit)$/,
  antigravity: /^(write_to_file|replace_file_content|multi_replace_file_content)$/,
  cursor: /^(?!(read|grep|glob|search|list|ls|codebase|semantic|fetch|web))/i,
};

const normPath = (p) => String(p).replace(/\\/g, '/').replace(/[*?]+$/, '');
function baseName(p) {
  return normPath(p).split('/').filter(Boolean).pop() || '';
}

export function isSecretPath(p) {
  const name = baseName(p);
  if (!name) return false;
  if (allowRes.some((re) => re.test(name))) return false;
  return secretRes.some((re) => re.test(name));
}

export function isProtectedPath(p) {
  const n = normPath(p);
  return n !== '' && protectedRes.some((re) => re.test(n));
}

export function checkCommand(cmd, cwd) {
  for (const r of cmdRules) if (r.re.test(cmd)) return { why: `lenh bi chan: ${r.reason}`, command: true };
  const tokens = cmd.split(/[\s"'`|;&<>()=,{}\[\]]+/).filter(Boolean);
  const secret = tokens.find(isSecretPath);
  if (secret) return { why: `lenh dung toi file bi mat: ${baseName(secret)}` };
  if (writeCmdRe && writeCmdRe.test(cmd)) {
    const prot = tokens.find(isProtectedPath);
    if (prot) return { why: `lenh ghi vao file cau hinh agent: ${baseName(prot)}`, protected: true };
  }
  const bare = READ_CMD.test(cmd);
  for (const t of tokens) {
    if (t.startsWith('-') || (!bare && !/[\\/.]/.test(t))) continue;
    const abs = toAbs(t, cwd);
    const by = abs && ignoredBy(abs);
    if (by) return { why: `lenh dung toi duong dan bi ignore (${by})`, ignored: true };
  }
  return null;
}

// "server/tool" of an MCP call, or '' for built-in tools
function mcpName(tool, ev) {
  if (tool === 'claude') {
    const m = /^mcp__(.+?)__(.+)$/.exec(ev.tool_name || '');
    return m ? `${m[1]}/${m[2]}` : '';
  }
  if (tool === 'cursor' && ev.hook_event_name === 'beforeMCPExecution') return `${ev.mcp_server_name || ev.server || 'mcp'}/${ev.tool_name || ''}`;
  return '';
}

// Collect command strings and path-like strings from any tool-input object.
function collect(input, out = { cmds: [], paths: [] }, key = '') {
  if (input == null) return out;
  if (typeof input === 'string') {
    if (/^(command|commandline|cmd)$/i.test(key)) out.cmds.push(input);
    else if (PATH_KEY.test(key)) out.paths.push(input);
    return out;
  }
  if (Array.isArray(input)) { input.forEach((v) => collect(v, out, key)); return out; }
  if (typeof input === 'object') for (const [k, v] of Object.entries(input)) collect(v, out, k);
  return out;
}

// Returns { why, protected? } when the action must be blocked, else null.
export function evaluate(tool, ev) {
  let target, toolName = '', isWrite, cwd;
  const mcp = mcpName(tool, ev);
  // Notion-style tools repeat the server name: notion/notion-delete-pages -> notion/delete-pages
  const short = mcp.replace(/^(([^/]*_)?([a-z0-9]+))\/\3[-_]/i, '$1/');
  const denied = mcp && mcpRules.find((r) => r.re.test(short));
  if (denied) return { why: `tool MCP ${mcp}: ${denied.reason}`, mcp: true };
  if (tool === 'antigravity') {
    target = ev.toolCall?.args; toolName = ev.toolCall?.name || '';
    cwd = target?.Cwd || ev.workspacePaths?.[0];
  } else if (tool === 'cursor') {
    if (ev.hook_event_name === 'preToolUse') { target = ev.tool_input; toolName = ev.tool_name || ''; }
    else if (mcp) {
      // ev.command is the command that starts the MCP server, not something the agent runs
      target = ev.tool_input ?? ev.arguments; isWrite = false;
      if (typeof target === 'string') { try { target = JSON.parse(target); } catch { target = {}; } }
    } else { target = { command: ev.command, file_path: ev.file_path }; isWrite = false; }
  } else { target = ev.tool_input; toolName = ev.tool_name || ''; }
  if (tool === 'cursor') cwd = ev.cwd || target?.working_directory || ev.workspace_roots?.[0];
  if (tool === 'claude') cwd = ev.cwd;
  if (isWrite === undefined) isWrite = WRITE_TOOLS[tool].test(toolName);

  const { cmds, paths } = collect(target);
  for (const c of cmds) { const hit = checkCommand(c, cwd); if (hit) return hit; }
  const secret = paths.find(isSecretPath);
  if (secret) return { why: `file bi mat: ${baseName(secret)}` };
  if (isWrite) {
    const prot = paths.find(isProtectedPath);
    if (prot) return { why: `ghi vao file cau hinh agent: ${normPath(prot)}`, protected: true };
  }
  for (const p of paths) {
    const abs = toAbs(p, cwd);
    const by = abs && ignoredBy(abs);
    if (by) return { why: `duong dan bi ignore (${by})`, ignored: true };
  }
  if (mcp && needsYes(short)) return { why: `${mcp}: AI muon tao hoac thay doi du lieu`, ask: true };
  for (const c of cmds) {
    // Only when the script is run, not when it is read or listed
    const rule = /\bnode(\.exe)?\b/i.test(c) && askCmds.find((r) => r.re.test(c));
    if (rule) return { why: `AI muon ${rule.reason}`, ask: true };
  }
  return null;
}

function respond(tool, ev, hit) {
  if (hit?.ask && tool === 'antigravity') hit = { ...hit, ask: false, command: true }; // no known way to ask there: block
  if (hit?.ask) {
    const text = `[agent-guard] ${hit.why}. Xem ky noi dung roi hay dong y.`;
    process.stdout.write(JSON.stringify(tool === 'claude'
      ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: text } }
      : { permission: 'ask', user_message: text }));
    process.exit(0);
  }
  const msg = hit ? `[agent-guard] Da chan ${hit.why}. ${hit.protected ? HINT_PROTECTED : hit.ignored ? HINT_IGNORED : hit.mcp ? HINT_MCP : hit.command ? HINT_CMD : HINT}` : '';
  if (tool === 'claude') {
    if (hit) { process.stderr.write(msg + '\n'); process.exit(2); }
    process.exit(0);
  }
  if (tool === 'cursor') {
    const out = { permission: hit ? 'deny' : 'allow' };
    if (hit) {
      out.user_message = msg;
      if (ev.hook_event_name !== 'beforeReadFile') out.agent_message = msg;
    }
    process.stdout.write(JSON.stringify(out));
    process.exit(0);
  }
  if (tool === 'antigravity') {
    process.stdout.write(JSON.stringify(hit ? { decision: 'deny', reason: msg } : { decision: 'allow' }));
    process.exit(0);
  }
}

function detect(ev) {
  if (ev.toolCall) return 'antigravity';
  if (ev.cursor_version || /^(before|pre)[A-Z]/.test(ev.hook_event_name || '')) return 'cursor';
  return 'claude';
}

if (!process.env.AGENT_GUARD_NO_MAIN) {
  let raw = '';
  try { raw = readFileSync(0, 'utf8'); } catch { /* no stdin */ }
  let ev = {};
  let tool = process.argv[2];
  try {
    ev = raw.trim() ? JSON.parse(raw) : {};
    tool = tool || detect(ev);
    if (!WRITE_TOOLS[tool]) throw new Error(`unknown tool "${tool}"`);
    respond(tool, ev, evaluate(tool, ev));
  } catch (e) {
    // Fail open on guard bugs so the agent keeps working; the warning shows in hook logs.
    process.stderr.write(`[agent-guard] loi noi bo, bo qua kiem tra: ${e.message}\n`);
    respond(WRITE_TOOLS[tool] ? tool : 'claude', ev, null);
  }
}
