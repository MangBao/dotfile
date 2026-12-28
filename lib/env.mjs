// The one .env of this repo: <repo>/.env (ignored by git; template: .env.example).
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
export const LOCAL_ENV = join(REPO, '.env');
// Where the values lived before. Still read until "dot env" has moved them.
const LEGACY_ENV = [join(REPO, 'agents', 'mcp', '.env'), join(REPO, 'agents', 'telegram', '.env')];
const LEGACY_FILES = [...LEGACY_ENV, ...LEGACY_ENV.map(f => `${f}.example`)];

const LINE = /^\s*([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/;
const read = file => { try { return readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
const unquote = v => v.replace(/^(["'])(.*)\1$/, '$2');
function rawValues(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) { const m = LINE.exec(line); if (m) out[m[1]] = m[2]; }
  return out;
}
export const parseEnv = text => Object.fromEntries(Object.entries(rawValues(text)).map(([k, v]) => [k, unquote(v)]));
const filled = values => Object.fromEntries(Object.entries(values).filter(([, v]) => v));

export function envValues() {
  return Object.assign({}, ...[...LEGACY_ENV, LOCAL_ENV].map(f => filled(parseEnv(read(f)))));
}

// current: text of .env ('' if there is none). Its filled values always win; then old values, then the template's.
export function mergeEnv(template, current, old) {
  const has = filled(rawValues(current)), defaults = rawValues(template);
  const known = rawValues(current || template);
  const pick = k => has[k] ?? filled(old)[k] ?? defaults[k] ?? '';
  const lines = (current || template).replace(/\s+$/, '').split(/\r?\n/)
    .map(line => { const m = LINE.exec(line); return m ? `${m[1]}=${pick(m[1])}` : line; });
  const extra = [...new Set([...Object.keys(defaults), ...Object.keys(old)])].filter(k => !(k in known));
  if (extra.length) lines.push('', '# Added by "dot env"', ...extra.map(k => `${k}=${pick(k)}`));
  return `${lines.join('\n')}\n`;
}

// Sets values in the text of a .env file; a name that is not in it yet is added at the end
export function setValues(text, values) {
  const left = { ...values };
  const lines = text.replace(/\s+$/, '').split(/\r?\n/).map(line => {
    const k = LINE.exec(line)?.[1];
    if (!(k in left)) return line;
    const v = left[k];
    delete left[k];
    return `${k}=${v}`;
  });
  return `${[...lines, ...Object.entries(left).map(([k, v]) => `${k}=${v}`)].join('\n')}\n`;
}
export function saveValues(values) {
  writeFileSync(LOCAL_ENV, setValues(read(LOCAL_ENV), values), { mode: 0o600 });
}

// Creates or completes .env, then removes the old files once their values are confirmed to be in it.
export function gatherEnv() {
  const old = Object.assign({}, ...LEGACY_ENV.map(f => filled(rawValues(read(f)))));
  const before = read(LOCAL_ENV);
  const conflicts = Object.keys(old).filter(k => rawValues(before)[k] && rawValues(before)[k] !== old[k]);
  const text = mergeEnv(read(`${LOCAL_ENV}.example`), before, old);
  if (text !== before) writeFileSync(LOCAL_ENV, text, { mode: 0o600 });
  chmodSync(LOCAL_ENV, 0o600);
  const saved = rawValues(read(LOCAL_ENV));
  const removed = [];
  if (!conflicts.length && Object.entries(old).every(([k, v]) => saved[k] === v)) {
    for (const f of LEGACY_FILES) if (existsSync(f)) { rmSync(f); removed.push(f); }
  }
  return { conflicts, removed, values: saved };
}
