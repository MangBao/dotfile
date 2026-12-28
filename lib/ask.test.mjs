import test from 'node:test';
import assert from 'node:assert/strict';
import { picks } from './ask.mjs';

test('numbers typed at a list', () => {
  assert.deepEqual(picks('2', 3), [1]);
  assert.deepEqual(picks('1, 3 3', 3), [0, 2]);
  for (const bad of ['0', '4', 'x', '1,x', '1.5', ',']) assert.equal(picks(bad, 3), null, bad);
});
