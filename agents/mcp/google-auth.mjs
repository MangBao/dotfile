#!/usr/bin/env node
// Google sign-in for Claude Code. Its own sign-in never asks Google for a refresh token, so it ends after
// one hour. This script signs in once with access_type=offline and keeps the refresh token in
// .local/google-tokens/ (ignored by git). Claude Code runs "headers" on connect and after a 401.
//   node google-auth.mjs login   <account> <server>   account: claude-team, claude-me...; server: gdrive, gmail...
//   node google-auth.mjs headers <account> <server>   used as headersHelper: prints the Authorization header
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LOCAL_DIR, LOCAL_ENV, envValues, readText, parseJsonc } from '../../lib/dotfiles.mjs';

export const CALLBACK_PORT = 47831; // not 8080: dev servers and Docker often hold it. Must match the redirect URI at Google
export const GOOGLE = { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token' };
const SELF = fileURLToPath(import.meta.url);

export const accountOf = claudeDir => path.basename(claudeDir).replace(/^\./, '');
export const tokenFile = (account, server) => path.join(LOCAL_DIR, 'google-tokens', `${account}.${server}.json`);
export function helperCommand(account, server) {
  const script = SELF.replaceAll('\\', '/'); // works in both cmd and Git Bash
  return `node ${/\s/.test(script) ? `"${script}"` : script} headers ${account} ${server}`;
}
const loginCommand = (account, server) => `node dot.mjs google-login ${account} ${server}`;

function client() {
  const saved = envValues(), get = name => process.env[name] || saved[name];
  const id = get('GOOGLE_OAUTH_CLIENT_ID'), secret = get('GOOGLE_OAUTH_CLIENT_SECRET');
  if (!id || !secret) throw new Error(`fill GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET in ${LOCAL_ENV}`);
  return { client_id: id, client_secret: secret };
}

async function post(url, fields) {
  // Claude Code gives a headersHelper 10 seconds
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams(fields), signal: AbortSignal.timeout(8000) });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body;
  throw Object.assign(new Error(`Google: ${body.error_description || body.error || `HTTP ${res.status}`}`), { code: body.error });
}

// A new access token every time: a stored one may already be rejected, and Claude Code then shows no tools
export async function accessToken(account, server, urls = GOOGLE) {
  const file = tokenFile(account, server);
  const saved = readText(file);
  if (!saved) throw Object.assign(new Error('not signed in'), { code: 'no_login' });
  const { refresh_token } = parseJsonc(saved, file);
  return (await post(urls.token, { grant_type: 'refresh_token', refresh_token, ...client() })).access_token;
}

// Whether a new sign-in is needed. Network errors are thrown: signing in again would not fix them.
export async function needsLogin(account, server, scopes, urls = GOOGLE) {
  const file = tokenFile(account, server);
  const saved = readText(file);
  if (!saved) return true;
  const t = parseJsonc(saved, file);
  if (t.client_id !== client().client_id || [...t.scopes].sort().join() !== [...scopes].sort().join()) return true;
  try { await accessToken(account, server, urls); return false; } catch (e) {
    if (e.code === 'invalid_grant') return true;
    throw e;
  }
}

function openBrowser(url) {
  const [cmd, ...args] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

// Waits for Google's redirect. Loopback only; "localhost" may resolve to either address family.
function waitForCode(state, start) {
  return new Promise((resolve, reject) => {
    const servers = [];
    const finish = (fn, v) => { 
      clearTimeout(timer);
      for (const s of servers) { s.close(); setTimeout(() => s.closeAllConnections?.(), 200); } // let the last page arrive
      fn(v);
    };
    const timer = setTimeout(() => finish(reject, new Error('no sign-in within 5 minutes')), 300000);
    const onRequest = (req, res) => {
      const u = new URL(req.url, 'http://localhost');
      if (u.pathname !== '/callback' || u.searchParams.get('state') !== state) { res.writeHead(404, { connection: 'close' }).end(); return; }
      const code = u.searchParams.get('code');
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' });
      res.end(code ? 'Done. You can close this tab.' : 'Sign-in was not completed. See the terminal.', () =>
        code ? finish(resolve, code) : finish(reject, new Error(`Google: ${u.searchParams.get('error') || 'no code returned'}`)));
    };
    const listen = (host, optional) => new Promise((ok, fail) => {
      const s = http.createServer(onRequest);
      s.once('error', e => optional && e.code !== 'EADDRINUSE' ? ok() : fail(e));
      s.listen(CALLBACK_PORT, host, () => { servers.push(s); ok(); });
    });
    listen('127.0.0.1').then(() => listen('::1', true)).then(start)
      .catch(e => finish(reject, e.code === 'EADDRINUSE' ? new Error(`port ${CALLBACK_PORT} is in use: close the other sign-in and retry`) : e));
  });
}

export async function login(account, server, { url, scopes }, { urls = GOOGLE, open = openBrowser } = {}) {
  const app = client();
  const verifier = randomBytes(48).toString('base64url'), state = randomBytes(24).toString('base64url');
  const redirect_uri = `http://localhost:${CALLBACK_PORT}/callback`;
  const code = await waitForCode(state, () => {
    const link = `${urls.auth}?${new URLSearchParams({
      response_type: 'code', client_id: app.client_id, redirect_uri, scope: scopes.join(' '), state, resource: url,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      access_type: 'offline', prompt: 'consent select_account',
    })}`;
    console.log(`  sign in to Google for ${account} / ${server}. If no browser opens, open this link:\n  ${link}`);
    open(link);
  });
  const t = await post(urls.token, { grant_type: 'authorization_code', code, redirect_uri, code_verifier: verifier, ...app });
  if (!t.refresh_token) throw new Error('Google returned no refresh token');
  const granted = (t.scope ?? '').split(' ');
  const denied = scopes.filter(s => !granted.includes(s));
  if (denied.length) throw new Error(`not all permissions were ticked, missing: ${denied.join(', ')}`);
  const file = tokenFile(account, server);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify({ client_id: app.client_id, scopes, refresh_token: t.refresh_token }, null, 2) + '\n', { mode: 0o600 });
}

async function main([mode, account, server]) {
  const all = parseJsonc(readText(path.join(path.dirname(SELF), 'servers.json')), 'servers.json');
  if (!['login', 'headers'].includes(mode) || !/^[\w.-]+$/.test(account ?? '') || all[server]?.oauth !== 'GOOGLE') {
    throw new Error('usage: node google-auth.mjs login|headers <account> <server>');
  }
  if (mode === 'headers') {
    try { console.log(JSON.stringify({ Authorization: `Bearer ${await accessToken(account, server)}` })); } catch (e) {
      throw new Error(`${server}: ${e.message}${['no_login', 'invalid_grant'].includes(e.code) ? `. In the dotfiles repo run: ${loginCommand(account, server)}` : ''}`);
    }
    return;
  }
  // Keep the scopes of the previous sign-in, so that --google-readonly is not widened
  const saved = readText(tokenFile(account, server));
  await login(account, server, { url: all[server].url, scopes: saved ? parseJsonc(saved).scopes : all[server].scopes });
  console.log(`  signed in: ${account} / ${server}. Reconnect it in /mcp.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
