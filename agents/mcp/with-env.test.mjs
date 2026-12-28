import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('an installed package runs in the same process, with the secrets and its own arguments', () => {
  const repo = mkdtempSync(join(tmpdir(), 'with env-')), pkg = join(repo, '.local/mcp/node_modules/fake-mcp');
  for (const f of ['agents/mcp/with-env.mjs', 'lib/env.mjs']) cpSync(fileURLToPath(new URL(`../../${f}`, import.meta.url)), join(repo, f));
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(repo, '.env'), 'FAKE_KEY=secret\n');
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'fake-mcp', version: '1.2.3', type: 'module', bin: { 'fake-mcp': './main.js' } }));
  writeFileSync(join(pkg, 'main.js'), 'console.log(JSON.stringify([process.pid, process.env.FAKE_KEY, process.argv.slice(2)]));');
  const r = spawnSync(process.execPath, [join(repo, 'agents/mcp/with-env.mjs'), 'FAKE_KEY', '--', 'npx', '-y', 'fake-mcp@1.2.3', '--x'], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(r.stdout), [r.pid, 'secret', ['--x']]);
});
