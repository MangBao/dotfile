#!/usr/bin/env node
// Start a local MCP server with secrets from the .env of this repo, so that no tool's MCP
// config holds them. Only the named variables are passed on.
//   node with-env.mjs VAR1,VAR2 -- <command> [args...]
import { spawn } from 'node:child_process';
import { LOCAL_ENV, envValues } from '../../lib/env.mjs';

const [names, sep, cmd, ...args] = process.argv.slice(2);
if (!names || sep !== '--' || !cmd) {
  console.error('usage: node with-env.mjs VAR1,VAR2 -- <command> [args...]');
  process.exit(2);
}
const file = envValues();
const env = { ...process.env };
for (const n of names.split(',')) {
  env[n] = process.env[n] || file[n];
  if (!env[n]) { console.error(`${n} is not set: fill it in ${LOCAL_ENV}`); process.exit(1); }
}
// npx is a .cmd file on Windows, which only starts through a shell. stdout belongs to the MCP protocol.
const child = process.platform === 'win32'
  ? spawn([cmd, ...args].join(' '), { env, stdio: 'inherit', shell: true })
  : spawn(cmd, args, { env, stdio: 'inherit' });
child.on('error', e => { console.error(e.message); process.exit(1); });
child.on('exit', code => process.exit(code ?? 1));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
