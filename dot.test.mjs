import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { accountDirs, plan } from './dot.mjs';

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
test('every command points to a script that exists', () => {
  for (const c of ['rules', 'share-history', 'uninstall', 'export', 'init', 'telegram', 'frames', 'video', 'evidence']) assert.ok(existsSync(plan(c, [], accounts)[0]) || existsSync(new URL(plan(c, [], accounts)[0], import.meta.url)), c);
  assert.throws(() => plan('nope', [], accounts), /Không có lệnh/);
});
