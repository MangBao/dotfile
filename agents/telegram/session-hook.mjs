#!/usr/bin/env node
// Claude Code hook for sessions opened in VS Code or a terminal. It hands the event to the running
// bridge and waits for the answer given on Telegram. Claude Code shows its own dialog meanwhile and
// kills this process if that is answered first. Without a running bridge it prints nothing.
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const linkPath = process.env.TELEGRAM_LINK_FILE
  ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.local', 'telegram', 'link.json');
const RETRY_MS = 60_000;   // the bridge may be restarting

const readLink = () => { try { return JSON.parse(readFileSync(linkPath, 'utf8')); } catch { return null; } };
// node:http and not fetch: fetch gives up after five minutes without a response.
const post = ({ port, token }, body) => new Promise((ok, no) => {
  const req = request({ host: '127.0.0.1', port, method: 'POST', agent: false, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } }, res => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', c => { text += c; });
    res.on('end', () => (res.statusCode === 200 ? ok(text) : no(new Error(`HTTP ${res.statusCode}`))));
    res.on('error', no);
  });
  req.on('error', no);
  req.end(body);
});

if (!process.env.TELEGRAM_BRIDGE && readLink()) {
  let text = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
  const event = JSON.parse(text);
  const body = JSON.stringify({ ...event, project_dir: process.env.CLAUDE_PROJECT_DIR, config_dir: process.env.CLAUDE_CONFIG_DIR });
  let failedAt = 0;
  for (let link; (link = readLink());) {
    const began = Date.now();
    try {
      const out = await post(link, body);
      if (out !== '{}') process.stdout.write(out);
      break;
    } catch {
      if (event.hook_event_name === 'Stop') break;   // only a notice, not worth holding the turn
      if (!failedAt || began - failedAt > RETRY_MS * 2) failedAt = Date.now();
      if (Date.now() - failedAt > RETRY_MS) break;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}
