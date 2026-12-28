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

test('MCP: tools that delete, send or share are denied by name', () => {
  assert.ok(blockedClaude('mcp__gmail__send_message', {}));
  assert.ok(blockedClaude('mcp__gmail__reply', {}));
  assert.ok(blockedClaude('mcp__gdrive__trash_file', {}));
  assert.ok(blockedClaude('mcp__backlog__delete_issue', {}));
  assert.ok(blockedClaude('mcp__postman__deleteCollection', {}));
  assert.ok(blockedClaude('mcp__notion__notion-delete-pages', {}));
  assert.ok(blockedClaude('mcp__claude_ai_Notion__notion-delete-pages', {}));
  assert.ok(blockedClaude('mcp__gdrive__create_file', { file_path: '.env' }));
  assert.ok(!blockedClaude('mcp__gdrive__search_files', { query: 'git commit' }));
  assert.ok(!blockedClaude('mcp__backlog__add_issue_comment', {}));
});

test('MCP: Cursor beforeMCPExecution', () => {
  const permission = (tool_name, tool_input = '{}') => JSON.parse(run('cursor', {
    hook_event_name: 'beforeMCPExecution', mcp_server_name: 'gmail', tool_name, tool_input, command: 'node x/.env',
  }).stdout).permission;
  assert.equal(permission('trash_message'), 'deny');
  assert.equal(permission('create_draft', '{"file_path":"/p/.env"}'), 'deny');
  assert.equal(permission('search_threads', '{"query":"a"}'), 'allow');
});

test('protected: per-account Claude folders and MCP configs', () => {
  for (const file_path of ['C:\\Users\\a\\.claude-me\\settings.json', '/p/.mcp.json', '/h/.cursor/mcp.json', '/h/.gemini/config/mcp_config.json']) {
    assert.ok(blockedClaude('Edit', { file_path }), file_path);
    assert.ok(!blockedClaude('Read', { file_path }), file_path);
  }
});

const light = (command, tool_name = 'Bash') => spawnSync(process.execPath, [guard, 'claude'], {
  input: JSON.stringify({ tool_name, tool_input: tool_name === 'Bash' ? { command } : { file_path: command } }), encoding: 'utf8',
  env: { ...process.env, AGENT_GUARD_TEST_POLICY: join(dirname(guard), 'policy.light.json') },
}).status === 2;

test('light policy: blocks only destructive commands', () => {
  for (const c of ['rm -rf dist', 'rm -fr dist', 'rm -Rf x', 'Remove-Item x -Recurse -Force', 'rd /s /q x', 'git reset --hard HEAD~1',
    'mysql -e "DROP TABLE users"', 'docker compose exec db mysql app -e "TRUNCATE users"', 'psql -c "truncate table a"',
    'docker compose exec app php artisan migrate:fresh --seed', 'php artisan db:wipe']) assert.ok(light(c), c);
  for (const c of ['git commit -m "feat: truncate long names"', 'git push origin feat/a', 'git reset HEAD a.txt', 'rm a.txt', 'rm -r dist',
    'cat .env', 'gh pr merge 1', 'truncate -s 0 a.log', 'docker compose exec app php artisan migrate']) assert.ok(!light(c), c);
  assert.ok(!light('/p/.env', 'Read'));
  assert.ok(!light('/p/CLAUDE.md', 'Edit'));
});

test('full policy: gh merge and delete are blocked, reading is not', () => {
  assert.ok(blockedClaude('Bash', { command: 'gh pr merge 12 --squash' }));
  assert.ok(blockedClaude('Bash', { command: 'gh repo delete a/b' }));
  assert.ok(!blockedClaude('Bash', { command: 'gh pr view 12' }));
});

test('MCP writes ask for approval, reads do not', () => {
  for (const file of ['policy.json', 'policy.light.json']) {
    const decide = (tool_name) => {
      const r = spawnSync(process.execPath, [guard, 'claude'], { input: JSON.stringify({ tool_name, tool_input: {} }), encoding: 'utf8',
        env: { ...process.env, AGENT_GUARD_TEST_POLICY: join(dirname(guard), file) } });
      return r.status === 2 ? 'deny' : r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : 'pass';
    };
    for (const t of ['mcp__gdrive__create_file', 'mcp__gdocs__update_doc', 'mcp__gsheets__append_values', 'mcp__gsheets__batch_clear_values',
      'mcp__claude_ai_Google_Docs__update_doc', 'mcp__claude_ai_Google_Drive_680a6f34__copy_file', 'mcp__gmail__create_draft',
      'mcp__backlog__add_issue_comment', 'mcp__postman__createCollection', 'mcp__claude_ai_Notion__notion-update-page']) assert.equal(decide(t), 'ask', `${file} ${t}`);
    for (const t of ['mcp__gdrive__search_files', 'mcp__gdrive__read_file_content', 'mcp__gsheets__get_values', 'mcp__backlog__get_issues',
      'mcp__postman__getCollections', 'mcp__claude_ai_Notion__notion-search', 'mcp__context7__resolve-library-id', 'Edit']) assert.equal(decide(t), 'pass', `${file} ${t}`);
  }
});

test('uploading a video to Gemini asks first', () => {
  const out = (command) => claude('Bash', { command }).stdout;
  assert.match(out('cd C:/x && node gemini-video.mjs "a.mp4" --prompt "q"'), /"ask"/);
  assert.match(out('node "C:/x/gemini-video/gemini-video.mjs" a.mp4'), /"ask"/);
  for (const c of ['node gemini-video.mjs --help', 'node C:/x/gemini-video/frames.mjs info a.mp4', 'cat gemini-video.mjs']) assert.equal(out(c), '', c);
  assert.equal(JSON.parse(run('antigravity', { toolCall: { name: 'run_command', args: { CommandLine: 'node gemini-video.mjs a.mp4' } } }).stdout).decision, 'deny');
});
