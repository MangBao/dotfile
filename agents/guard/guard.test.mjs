// Regression tests: node --test guard.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const guard = join(dirname(fileURLToPath(import.meta.url)), 'guard.mjs');
const run = (tool, ev) => spawnSync(process.execPath, [guard, tool], { input: JSON.stringify(ev), encoding: 'utf8' });

const claude = (tool_name, tool_input) => run('claude', { hook_event_name: 'PreToolUse', tool_name, tool_input });
const blockedClaude = (n, i) => claude(n, i).status === 2;

test('claude: blocks secret files', () => {
  assert.ok(blockedClaude('Read', { file_path: 'D:\\p\\app-be\\.env' }));
  assert.ok(blockedClaude('Read', { file_path: '/repo/.env.local' }));
  assert.ok(blockedClaude('Edit', { file_path: 'C:/x/.ENV.production', old_string: 'a', new_string: 'b' }));
  assert.ok(blockedClaude('Read', { file_path: '/home/u/.ssh/id_rsa' }));
  assert.ok(blockedClaude('Grep', { pattern: 'APP_KEY', path: '.env' }));
  assert.ok(blockedClaude('Grep', { pattern: 'APP_KEY', glob: '.env*' }));
});

test('claude: allows normal and example files', () => {
  assert.equal(claude('Read', { file_path: '/repo/.env.example' }).status, 0);
  assert.equal(claude('Read', { file_path: '/repo/src/env.ts' }).status, 0);
  assert.equal(claude('Write', { file_path: '/repo/src/a.ts', content: 'process.env.APP_KEY; cat .env' }).status, 0);
  assert.equal(claude('Grep', { pattern: 'APP_KEY', path: 'src' }).status, 0);
});

test('claude: blocks dangerous and secret-reading commands', () => {
  for (const command of [
    'cat .env', 'type app-be\\.env', 'Get-Content -Path ./.env.local', 'grep APP_KEY .env*',
    "node -e \"console.log(require('fs').readFileSync('.env','utf8'))\"", 'cp .env /tmp/x',
    'rm -rf node_modules', 'rm -fr dist', 'Remove-Item dist -Recurse -Force', 'rd /s /q dist',
    'git reset --hard HEAD~1', 'git clean -fdx', 'git commit -m "x"', 'git -C ../be push origin main',
    'psql -c "DROP TABLE users"', 'mysql -e "truncate table logs"',
  ]) assert.ok(blockedClaude('Bash', { command }), command);
});

test('claude: allows normal commands', () => {
  for (const command of [
    'pnpm install --silent', 'git status --short', 'git diff --staged', 'git log --oneline -5',
    'cat .env.example', 'rm dist/a.js', 'npm run dev', 'echo $APP_KEY_NAME', 'ls -la',
  ]) assert.equal(claude('Bash', { command }).status, 0, command);
});

test('claude: block message goes to stderr', () => {
  assert.match(claude('Bash', { command: 'cat .env' }).stderr, /agent-guard/);
});

test('cursor: beforeShellExecution / beforeReadFile / preToolUse', () => {
  const sh = JSON.parse(run('cursor', { hook_event_name: 'beforeShellExecution', cursor_version: '2', command: 'cat .env', cwd: '/r' }).stdout);
  assert.equal(sh.permission, 'deny');
  assert.ok(sh.agent_message);
  const rf = JSON.parse(run('cursor', { hook_event_name: 'beforeReadFile', file_path: '/r/.env', content: 'X=1' }).stdout);
  assert.deepEqual(Object.keys(rf).sort(), ['permission', 'user_message']);
  assert.equal(rf.permission, 'deny');
  const ok = JSON.parse(run('cursor', { hook_event_name: 'beforeReadFile', file_path: '/r/src/a.ts', content: '' }).stdout);
  assert.deepEqual(ok, { permission: 'allow' });
  const pt = JSON.parse(run('cursor', { hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: { file_path: '/r/.env' } }).stdout);
  assert.equal(pt.permission, 'deny');
});

test('antigravity: PreToolUse decisions', () => {
  const ag = (name, args) => JSON.parse(run('antigravity', { toolCall: { name, args }, stepIdx: 1 }).stdout);
  assert.equal(ag('view_file', { AbsolutePath: 'D:/p/app-fe/.env' }).decision, 'deny');
  assert.equal(ag('run_command', { CommandLine: 'type .env', Cwd: 'D:/p' }).decision, 'deny');
  assert.equal(ag('write_to_file', { TargetFile: 'D:/p/.env', CodeContent: 'x' }).decision, 'deny');
  assert.equal(ag('run_command', { CommandLine: 'git push', Cwd: 'D:/p' }).decision, 'deny');
  assert.deepEqual(ag('view_file', { AbsolutePath: 'D:/p/src/main.ts' }), { decision: 'allow' });
  assert.deepEqual(ag('run_command', { CommandLine: 'pnpm test', Cwd: 'D:/p' }), { decision: 'allow' });
});

test('self-protection: blocks writing rules, hooks and guard', () => {
  // the earlier incident: agent wrote CLAUDE.local.md to grant itself .env access
  assert.ok(blockedClaude('Write', { file_path: 'd:/p/app-fe/CLAUDE.local.md', content: 'x' }));
  assert.ok(blockedClaude('Edit', { file_path: 'D:\\repo\\AGENTS.md', old_string: 'a', new_string: 'b' }));
  assert.ok(blockedClaude('Edit', { file_path: 'C:\\Users\\u\\.gemini\\GEMINI.md', old_string: 'a', new_string: 'b' }));
  assert.ok(blockedClaude('Write', { file_path: 'C:\\Users\\u\\.claude\\settings.json', content: '{}' }));
  assert.ok(blockedClaude('Write', { file_path: '/r/.claude/settings.local.json', content: '{}' }));
  assert.ok(blockedClaude('Edit', { file_path: 'C:/Users/u/.agent-guard/policy.json', old_string: 'a', new_string: 'b' }));
  assert.ok(blockedClaude('Write', { file_path: '/r/tools/agent-guard/guard.mjs', content: '' }));
  assert.ok(blockedClaude('Write', { file_path: '/r/.cursor/hooks.json', content: '{}' }));
  assert.ok(blockedClaude('Write', { file_path: '/r/.agents/rules/x.md', content: '' }));
  assert.ok(blockedClaude('Write', { file_path: '/r/.githooks/pre-commit', content: '' }));
});

test('self-protection: reading rules is fine, other files writable', () => {
  assert.equal(claude('Read', { file_path: '/r/AGENTS.md' }).status, 0);
  assert.equal(claude('Read', { file_path: 'C:/Users/u/.claude/settings.json' }).status, 0);
  assert.equal(claude('Write', { file_path: '/r/docs/agents-guide.md', content: '' }).status, 0);
  assert.equal(claude('Write', { file_path: '/r/.agents/skills/x/SKILL.md', content: '' }).status, 0);
  assert.equal(claude('Edit', { file_path: '/r/src/claude.ts', old_string: 'a', new_string: 'b' }).status, 0);
});

test('self-protection: shell writes blocked, shell reads allowed', () => {
  for (const command of [
    "printf '\\nx\\n' >> CLAUDE.local.md", 'echo x > AGENTS.md', 'tee -a CLAUDE.md < x',
    'sed -i s/a/b/ .cursor/hooks.json', 'Set-Content -Path $HOME\\.claude\\settings.json -Value x',
    'cd ~/.agent-guard && rm policy.json', 'cp /tmp/p.json C:/Users/u/.agent-guard/policy.json',
    "node -e \"require('fs').writeFileSync('AGENTS.md','')\"", 'mv x .githooks/pre-commit',
  ]) assert.ok(blockedClaude('Bash', { command }), command);
  for (const command of [
    'cat AGENTS.md', 'cat CLAUDE.md 2>/dev/null', 'git diff CLAUDE.md', 'grep -n Secrets AGENTS.md',
    'echo done > out.txt', 'cp src/a.ts src/b.ts',
  ]) assert.equal(claude('Bash', { command }).status, 0, command);
});

test('self-protection: cursor and antigravity', () => {
  const cur = (ev) => JSON.parse(run('cursor', ev).stdout).permission;
  assert.equal(cur({ hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: { file_path: '/r/AGENTS.md' } }), 'deny');
  assert.equal(cur({ hook_event_name: 'preToolUse', tool_name: 'Read', tool_input: { file_path: '/r/AGENTS.md' } }), 'allow');
  assert.equal(cur({ hook_event_name: 'beforeReadFile', file_path: '/r/.cursor/hooks.json', content: '' }), 'allow');
  assert.equal(cur({ hook_event_name: 'beforeShellExecution', command: 'echo x >> .cursor/hooks.json', cwd: '/r' }), 'deny');
  const ag = (name, args) => JSON.parse(run('antigravity', { toolCall: { name, args } }).stdout).decision;
  assert.equal(ag('write_to_file', { TargetFile: 'D:/p/.agents/hooks.json', CodeContent: '{}' }), 'deny');
  assert.equal(ag('replace_file_content', { TargetFile: 'D:/p/GEMINI.md' }), 'deny');
  assert.equal(ag('view_file', { AbsolutePath: 'D:/p/AGENTS.md' }), 'allow');
  assert.equal(ag('run_command', { CommandLine: 'echo x > AGENTS.md' }), 'deny');
});

test('auto-detects tool and fails open on bad input', () => {
  const r = spawnSync(process.execPath, [guard], { input: JSON.stringify({ toolCall: { name: 'view_file', args: { AbsolutePath: '.env' } } }), encoding: 'utf8' });
  assert.equal(JSON.parse(r.stdout).decision, 'deny');
  const bad = spawnSync(process.execPath, [guard, 'claude'], { input: '{not json', encoding: 'utf8' });
  assert.equal(bad.status, 0);
});
