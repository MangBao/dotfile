import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MENU, accountDirs, guardLevel, mcpOffers, mcpUpdates, plan, summary } from './dot.mjs';

const accounts = accountDirs('me=~/.claude-me, team=~/.claude-team');
const me = join(homedir(), '.claude-me'), team = join(homedir(), '.claude-team');
test('accounts become config folders', () => {
  assert.deepEqual(accounts, { me, team });
  assert.deepEqual(plan('rules', [], accounts), ['install.mjs', ['--skip-mcp', '--skip-plugins', '--policy', 'light', '--claude-dir', me, '--claude-dir', team]]);
  assert.deepEqual(plan('rules', ['--account', 'me', '--policy=full'], accounts)[1], ['--skip-mcp', '--skip-plugins', '--claude-dir', me, '--policy=full']);
  assert.deepEqual(plan('mcp', ['--account=team', '--only', 'gdrive'], accounts), ['install-mcp.mjs', ['--claude-dir', team, '--only', 'gdrive']]);
  assert.deepEqual(plan('share-history', ['--dry-run'], accounts), ['share-history.mjs', ['--claude-dir', me, '--claude-dir', team, '--dry-run']]);
  assert.deepEqual(plan('google-login', ['team', 'gdrive'], accounts)[1], ['login', 'claude-team', 'gdrive']);
});
test('MCP is never installed into every account by accident', () => {
  assert.throws(() => plan('mcp', ['--only', 'gdrive'], accounts), /--account/);
  assert.throws(() => plan('install', [], accounts), /--account/);
  assert.throws(() => plan('mcp', ['--account', 'x'], accounts), /me, team/);
  assert.deepEqual(plan('mcp', ['--target', 'cursor'], accounts)[1], ['--target', 'cursor']);
});
test('rules keeps the guard level of the machine', () => {
  const read = f => JSON.parse(readFileSync(new URL(`agents/guard/${f}`, import.meta.url), 'utf8'));
  assert.deepEqual([null, read('policy.light.json'), read('policy.json')].map(guardLevel), ['off', 'light', 'full']);
  assert.equal(plan('rules', [], accounts, 'full')[1][3], 'full');
  assert.ok(!plan('rules', ['--policy', 'light'], accounts, 'full')[1].includes('full'));
});
test('an update touches only MCP servers that are installed, never Google ones', () => {
  const all = { backlog: {}, postman: {}, gdrive: { oauth: 'GOOGLE' } };
  const state = { [`claude:${team}`]: { backlog: 'h', gdrive: 'h', gone: 'h' }, [`claude:${me}`]: { gdrive: 'h' }, cursor: { postman: 'h' } };
  assert.deepEqual(mcpUpdates(state, all), [
    ['install-mcp.mjs', ['--target', 'claude', '--claude-dir', team, '--only', 'backlog']],
    ['install-mcp.mjs', ['--target', 'cursor', '--only', 'postman']],
  ]);
});
test('MCP is offered only when its values are there and no account has it', () => {
  const all = { postman: {}, backlog: { env: ['K'] }, gmail: { oauth: 'GOOGLE' }, gdrive: { oauth: 'GOOGLE' } };
  const yes = () => true;
  assert.deepEqual(mcpOffers({}, all, yes), ['Backlog', 'Google']);
  assert.deepEqual(mcpOffers({ [`claude:${me}`]: { backlog: 'h' }, cursor: { gdrive: 'h' } }, all, yes), ['Google']);
  assert.deepEqual(mcpOffers({ [`claude:${me}`]: { gdrive: 'h' } }, all, s => Boolean(s.oauth)), []);
});
test('an update shows totals and what is left to do by hand', () => {
  assert.equal(summary('== A\n  wrote /a\r\n  unchanged /b\n  unchanged /c\n  updated /d (other hooks kept)\nNeeds manual follow-up:\n  - do this\n'), '✅ 2 file cập nhật, 2 file không đổi\n  - do this');
});
test('every menu entry is a command', () => {
  const args = { mcp: ['--account', 'me'], 'google-login': ['me', 'gdrive'] };
  for (const [c] of MENU) if (!['update', 'status', 'env'].includes(c)) assert.ok(plan(c, args[c] ?? [], accounts), c);
});
test('every command points to a script that exists', () => {
  for (const c of ['rules', 'share-history', 'uninstall', 'export', 'init', 'telegram', 'frames', 'video', 'evidence']) assert.ok(existsSync(plan(c, [], accounts)[0]) || existsSync(new URL(plan(c, [], accounts)[0], import.meta.url)), c);
  assert.throws(() => plan('nope', [], accounts), /Không có lệnh/);
});
