#!/usr/bin/env node
// Start a local MCP server with secrets from the .env of this repo, so that no tool's MCP
// config holds them. Only the named variables are passed on.
//   node with-env.mjs VAR1,VAR2 -- <command> [args...]
// "npx -y <package>@<version>" runs inside this process when install-mcp.mjs has put that version in
// .local/mcp: one process per session instead of five. Otherwise npx starts it.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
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

// The entry file of an installed package, or null
function installed([yes, spec]) {
  const [, name, version] = (cmd === 'npx' && yes === '-y' && /^(@?[^@]+)@(.+)$/.exec(spec ?? '')) || [];
  if (!name) return null;
  const dir = join(dirname(LOCAL_ENV), '.local', 'mcp', 'node_modules', name);
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const bin = typeof pkg.bin === 'string' ? pkg.bin : Object.values(pkg.bin)[0];
    return pkg.version === version ? join(dir, bin) : null;
  } catch { return null; }
}

const entry = installed(args);
if (entry) {
  Object.assign(process.env, env);
  process.argv = [process.argv[0], entry, ...args.slice(2)];
  await import(pathToFileURL(entry));
} else {
  // npx is a .cmd file on Windows, which only starts through a shell. stdout belongs to the MCP protocol.
  const child = process.platform === 'win32'
    ? spawn([cmd, ...args].join(' '), { env, stdio: 'inherit', shell: true })
    : spawn(cmd, args, { env, stdio: 'inherit' });
  child.on('error', e => { console.error(e.message); process.exit(1); });
  child.on('exit', code => process.exit(code ?? 1));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
}
