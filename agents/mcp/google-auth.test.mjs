// node --test agents/mcp/google-auth.test.mjs   (local fake of Google; never touches real sign-ins)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createHash } from 'node:crypto';
process.env.GOOGLE_OAUTH_CLIENT_ID = 'id';
process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'secret';
const { login, needsLogin, accessToken, tokenFile, helperCommand, accountOf, CALLBACK_PORT } = await import('./google-auth.mjs');

const account = `test-${process.pid}`, server = 'gdrive';
const target = { url: 'https://example.test/mcp', scopes: ['a', 'b'] };
const grant = { scope: 'a b', refresh: 'r1', revoked: false };
let challenge, n = 0;
const google = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const q = new URLSearchParams(raw);
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json', connection: 'close' }); res.end(JSON.stringify(body)); };
  assert.equal(q.get('client_secret'), 'secret');
  if (q.get('grant_type') === 'authorization_code') {
    assert.equal(createHash('sha256').update(q.get('code_verifier')).digest('base64url'), challenge);
    return send(200, { access_token: 'first', refresh_token: grant.refresh, scope: grant.scope });
  }
  if (grant.revoked || q.get('refresh_token') !== 'r1') return send(400, { error: 'invalid_grant' });
  send(200, { access_token: `access-${++n}` });
});
await new Promise(r => google.listen(0, '127.0.0.1', r));
const urls = { auth: 'https://accounts.example.test/auth', token: `http://127.0.0.1:${google.address().port}/token` };
// Plays the browser: checks the link, then follows Google's redirect
const open = answer => async link => {
  const q = new URL(link).searchParams;
  assert.equal(q.get('access_type'), 'offline');
  challenge = q.get('code_challenge');
  const cb = p => fetch(`http://127.0.0.1:${CALLBACK_PORT}/callback?${new URLSearchParams(p)}`);
  assert.equal((await cb({ state: 'forged', code: 'x' })).status, 404);
  await cb({ state: q.get('state'), ...answer });
};
const signIn = (answer = { code: 'c' }) => login(account, server, target, { urls, open: open(answer) });
test.after(() => { google.close(); fs.rmSync(tokenFile(account, server), { force: true }); });

test('one sign-in, then a new access token each time without a browser', async () => {
  assert.equal(await needsLogin(account, server, target.scopes, urls), true);
  await signIn();
  assert.equal(await needsLogin(account, server, ['b', 'a'], urls), false);
  const a = await accessToken(account, server, urls), b = await accessToken(account, server, urls);
  assert.match(a, /^access-/); assert.notEqual(a, b);
});
test('signs in again when scopes change or access is revoked, not on a network error', async () => {
  assert.equal(await needsLogin(account, server, ['a'], urls), true);
  grant.revoked = true;
  assert.equal(await needsLogin(account, server, target.scopes, urls), true);
  grant.revoked = false;
  await assert.rejects(needsLogin(account, server, target.scopes, { ...urls, token: 'http://127.0.0.1:1/' }));
});
test('a cancelled or partial sign-in keeps the previous one', async () => {
  const before = fs.readFileSync(tokenFile(account, server), 'utf8');
  await assert.rejects(signIn({ error: 'access_denied' }), /access_denied/);
  grant.scope = 'a';
  await assert.rejects(signIn(), /missing: b/);
  assert.equal(fs.readFileSync(tokenFile(account, server), 'utf8'), before);
});
test('account name and helper command', () => {
  assert.equal(accountOf('/home/x/.claude-team'), 'claude-team');
  assert.match(helperCommand('claude-team', 'gdrive'), /^node \S.*google-auth\.mjs"? headers claude-team gdrive$/);
});
