import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { retention, shareHistory } from './share-history.mjs';

function setup() {
  const home = fs.mkdtempSync(join(tmpdir(), 'hist-'));
  const put = (file, text, time) => {
    const p = join(home, file);
    fs.mkdirSync(dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
    if (time) fs.utimesSync(p, time, time);
  };
  const read = file => fs.readFileSync(join(home, file), 'utf8');
  const me = join(home, '.claude-me'), team = join(home, '.claude-team'), shared = join(home, '.claude', 'projects');
  put('.claude/projects/blog/a.jsonl', 'a', 1000);
  put('.claude/projects/shop/memory/MEMORY.md', 'old', 1000);
  put('.claude-me/projects/home/b.jsonl', 'b', 2000);
  put('.claude-team/projects/shop/c.jsonl', 'c', 3000);
  put('.claude-team/projects/shop/memory/MEMORY.md', 'new', 4000);
  const lines = [];
  const share = opt => shareHistory([me, team], { shared, log: l => lines.push(l), ...opt });
  const backup = dir => join(dir, fs.readdirSync(dir).find(f => f.startsWith('projects-backup-')) ?? 'none');
  return { home, put, read, me, team, shared, share, lines, backup };
}
test('chats of every account are merged, linked and backed up', () => {
  const t = setup();
  t.share();
  for (const dir of [t.me, t.team]) {
    assert.ok(fs.lstatSync(join(dir, 'projects')).isSymbolicLink());
    for (const f of ['blog/a.jsonl', 'home/b.jsonl', 'shop/c.jsonl']) assert.ok(fs.existsSync(join(dir, 'projects', f)), f);
  }
  assert.equal(t.read('.claude/projects/shop/memory/MEMORY.md'), 'new');
  assert.equal(fs.readFileSync(join(t.backup(join(t.home, '.claude')), 'shop/memory/MEMORY.md'), 'utf8'), 'old');
  assert.equal(fs.readFileSync(join(t.backup(t.team), 'shop/c.jsonl'), 'utf8'), 'c');
  assert.equal(fs.statSync(join(t.shared, 'shop/c.jsonl')).mtimeMs, 3000 * 1000);
  t.put('.claude-me/projects/blog/d.jsonl', 'd');
  assert.equal(t.read('.claude-team/projects/blog/d.jsonl'), 'd');
});
test('running it again changes nothing', () => {
  const t = setup();
  t.share();
  const before = fs.readdirSync(t.team);
  t.lines.length = 0;
  t.share();
  assert.deepEqual(fs.readdirSync(t.team), before);
  assert.equal(t.lines.filter(l => l.includes('đã dùng chung')).length, 2);
});
test('an older file never replaces a newer one', () => {
  const t = setup();
  t.put('.claude/projects/shop/memory/MEMORY.md', 'newest', 9000);
  t.share();
  assert.equal(t.read('.claude/projects/shop/memory/MEMORY.md'), 'newest');
});
test('dry run and a running session leave everything as it is', () => {
  const t = setup();
  t.share({ dryRun: true });
  t.put('.claude-team/sessions/1.json', JSON.stringify({ pid: process.pid, cwd: '/w/shop' }));
  assert.throws(() => t.share(), new RegExp(`PID ${process.pid}`));
  assert.ok(fs.lstatSync(join(t.me, 'projects')).isDirectory());
  assert.ok(!fs.existsSync(join(t.shared, 'home')));
});
test('a link to another place is not touched, and a fresh account works', () => {
  const t = setup();
  const other = join(t.home, 'other'), fresh = join(t.home, '.claude-new');
  fs.mkdirSync(other); fs.mkdirSync(fresh);
  shareHistory([fresh], { shared: t.shared, log: () => {} });
  assert.ok(fs.existsSync(join(fresh, 'projects/blog/a.jsonl')));
  fs.renameSync(join(t.me, 'projects'), join(t.me, 'x'));
  fs.symlinkSync(other, join(t.me, 'projects'), 'junction');
  assert.throws(() => t.share(), /chỗ khác/);
  assert.ok(!fs.lstatSync(join(t.team, 'projects')).isSymbolicLink());
});
test('retention defaults to 30 days', () => {
  const t = setup();
  t.put('.claude-me/settings.json', '{"cleanupPeriodDays":365}');
  assert.deepEqual(retention([t.me, t.team]).map(r => r.days), [365, 30]);
});
