import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mergeEnv, parseEnv, setValues } from './env.mjs';

const TEMPLATE = '# head\nA=\nB=def\n# note\nC=\n';
test('merge: .env wins, then old files, then the template; comments stay, unknown keys are kept', () => {
  assert.equal(mergeEnv(TEMPLATE, '', { A: '"$1 x"', Z: '9' }), '# head\nA="$1 x"\nB=def\n# note\nC=\n\n# Added by "dot env"\nZ=9\n');
  assert.equal(mergeEnv(TEMPLATE, '# mine\r\nA=1\r\nC=\r\n', { A: '2', C: '3' }), '# mine\nA=1\nC=3\n\n# Added by "dot env"\nB=def\n');
  assert.deepEqual(parseEnv('A="x y"\r\n B = c=d \r\n#C=1'), { A: 'x y', B: 'c=d' });
});

// Works on a copy of the module inside a fake repo, so the real .env is never touched
async function repo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'env-'));
  for (const d of ['lib', 'agents/mcp', 'agents/telegram']) mkdirSync(join(dir, d), { recursive: true });
  cpSync(fileURLToPath(new URL('./env.mjs', import.meta.url)), join(dir, 'lib', 'env.mjs'));
  writeFileSync(join(dir, '.env.example'), TEMPLATE);
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
  return { dir, ...await import(pathToFileURL(join(dir, 'lib', 'env.mjs')).href) };
}
test('old files are read until they are moved, then removed', async () => {
  const r = await repo({ 'agents/mcp/.env': 'A=1\n', 'agents/telegram/.env': 'C=3\r\nB=\r\n', 'agents/mcp/.env.example': 'A=\n' });
  assert.deepEqual(r.envValues(), { A: '1', C: '3' });
  assert.equal(r.gatherEnv().removed.length, 3);
  assert.deepEqual(r.envValues(), { A: '1', B: 'def', C: '3' });
  const text = readFileSync(join(r.dir, '.env'), 'utf8');
  assert.deepEqual(r.gatherEnv().removed, []);
  assert.equal(readFileSync(join(r.dir, '.env'), 'utf8'), text);
});
test('a conflicting old value is reported and its file kept', async () => {
  const r = await repo({ '.env': 'A=new\n', 'agents/mcp/.env': 'A=old\n' });
  assert.deepEqual(r.gatherEnv().conflicts, ['A']);
  assert.ok(existsSync(join(r.dir, 'agents/mcp/.env')));
  assert.equal(r.envValues().A, 'new');
});
test('setValues replaces a line, keeps the rest and adds what is missing', () => {
  assert.equal(setValues('# note\nA=1\nB=\n', { B: 'x=$1 y', C: '3' }), '# note\nA=1\nB=x=$1 y\nC=3\n');
});
