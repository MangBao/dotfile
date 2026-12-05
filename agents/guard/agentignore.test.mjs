// Tests for .agentignore: node --test agentignore.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseIgnore } from './agentignore.mjs';

const guard = join(dirname(fileURLToPath(import.meta.url)), 'guard.mjs');
const run = (tool, ev) => spawnSync(process.execPath, [guard, tool], { input: JSON.stringify(ev), encoding: 'utf8' });

let root; // a fake repo
const p = (...xs) => join(root, ...xs);

before(() => {
  root = mkdtempSync(join(tmpdir(), 'agi-'));
  for (const d of ['.git', 'src', 'private/contracts', 'docs/internal', 'docs/public', 'apps/web/secret-data', 'build'])
    mkdirSync(p(d), { recursive: true });
  for (const f of ['src/a.ts', 'private/contracts/x.pdf', 'docs/internal/plan.md', 'docs/public/readme.md',
    'customers.csv', 'src/customers.csv', 'apps/web/secret-data/a.json', 'apps/web/page.tsx', 'notes.secret.md'])
    writeFileSync(p(f), 'x');
  writeFileSync(p('.agentignore'), [
    '# folders and files agents must never touch',
    'private/',
    'docs/internal/',
    '/customers.csv',
    '*.secret.md',
    'build/',
  ].join('\n'));
  // nested file, relative to apps/web, plus a re-include
  writeFileSync(p('apps/web/.agentignore'), 'secret-data/\n!secret-data/a.json\n');
});
after(() => rmSync(root, { recursive: true, force: true }));

const claude = (tool_name, tool_input) =>
  run('claude', { hook_event_name: 'PreToolUse', tool_name, tool_input, cwd: root });
const blocked = (n, i) => claude(n, i).status === 2;

test('parseIgnore: comments, negation, anchoring, dir-only', () => {
  const r = parseIgnore('# c\n\n!keep.md\n/root.txt\nlogs/\n**/tmp/*.log\n');
  assert.deepEqual(r.map((x) => [x.neg, x.dirOnly]), [[true, false], [false, false], [false, true], [false, false]]);
  assert.ok(r[1].re.test('root.txt') && !r[1].re.test('a/root.txt'));
  assert.ok(r[3].re.test('tmp/a.log') && r[3].re.test('x/y/tmp/a.log') && !r[3].re.test('tmp/x/a.log'));
});

test('blocks reads and writes inside ignored folders and files', () => {
  assert.ok(blocked('Read', { file_path: p('private/contracts/x.pdf') }));
  assert.ok(blocked('Read', { file_path: p('docs/internal/plan.md') }));
  assert.ok(blocked('Write', { file_path: p('private/new.md'), content: '' }));   // new file in ignored folder
  assert.ok(blocked('Read', { file_path: p('customers.csv') }));                 // anchored to root
  assert.ok(blocked('Read', { file_path: p('notes.secret.md') }));               // glob at any depth
  assert.ok(blocked('Grep', { pattern: 'x', path: p('private') }));             // the folder itself
  assert.ok(blocked('Glob', { pattern: '*.pdf', path: p('private/contracts') }));
  assert.ok(blocked('Read', { file_path: 'docs/internal/plan.md' }));            // relative to cwd
});

test('allows everything else', () => {
  assert.equal(claude('Read', { file_path: p('src/a.ts') }).status, 0);
  assert.equal(claude('Read', { file_path: p('docs/public/readme.md') }).status, 0);
  assert.equal(claude('Read', { file_path: p('src/customers.csv') }).status, 0); // /customers.csv is root-only
  assert.equal(claude('Read', { file_path: p('.agentignore') }).status, 0);      // reading the list is fine
  assert.equal(claude('Grep', { pattern: 'x', path: p('src') }).status, 0);
});

test('nested .agentignore and re-include', () => {
  assert.ok(blocked('Read', { file_path: p('apps/web/secret-data/b.json') }));
  assert.equal(claude('Read', { file_path: p('apps/web/secret-data/a.json') }).status, 0);
  assert.equal(claude('Read', { file_path: p('apps/web/page.tsx') }).status, 0);
});

test('shell commands touching ignored paths', () => {
  for (const command of ['cat private/contracts/x.pdf', 'ls private', 'type docs\\internal\\plan.md',
    'Get-Content customers.csv', 'cp notes.secret.md /tmp/', 'grep -n TODO docs/internal/plan.md', 'cd private && ls'])
    assert.ok(blocked('Bash', { command }), command);
  for (const command of ['npm run build', 'pnpm test', 'cat src/a.ts', 'ls src', 'git status --short'])
    assert.equal(claude('Bash', { command }).status, 0, command);
});

test('cursor and antigravity', () => {
  const cur = (ev) => JSON.parse(run('cursor', { cwd: root, ...ev }).stdout).permission;
  assert.equal(cur({ hook_event_name: 'beforeReadFile', file_path: p('private/contracts/x.pdf'), content: '' }), 'deny');
  assert.equal(cur({ hook_event_name: 'beforeShellExecution', command: 'cat docs/internal/plan.md' }), 'deny');
  assert.equal(cur({ hook_event_name: 'beforeReadFile', file_path: p('src/a.ts'), content: '' }), 'allow');
  const ag = (name, args) => JSON.parse(run('antigravity', { toolCall: { name, args }, workspacePaths: [root] }).stdout).decision;
  assert.equal(ag('view_file', { AbsolutePath: p('docs/internal/plan.md') }), 'deny');
  assert.equal(ag('list_dir', { DirectoryPath: p('private') }), 'deny');
  assert.equal(ag('run_command', { CommandLine: 'ls private', Cwd: root }), 'deny');
  assert.equal(ag('view_file', { AbsolutePath: p('src/a.ts') }), 'allow');
});

test('agents cannot edit the ignore files', () => {
  assert.ok(blocked('Write', { file_path: p('.agentignore'), content: '' }));
  assert.ok(blocked('Edit', { file_path: p('.cursorignore'), old_string: 'a', new_string: '' }));
  assert.ok(blocked('Bash', { command: 'echo "" > .agentignore' }));
});
