// .agentignore support: gitignore-style patterns that agents must never touch.
// Every .agentignore from the target's folder up to the repo root (the folder
// with .git) applies, outermost first, so nested files can add or re-include.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

const FILE = '.agentignore';

function escapeRe(s) { return s.replace(/[.+^${}()|[\]\\]/g, '\\$&'); }

// Translate one gitignore glob to a regex body (no anchors).
function globToRe(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slashAfter = glob[i + 2] === '/';
        out += slashAfter ? '(?:.*/)?' : '.*';
        i += slashAfter ? 2 : 1;
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end < 0) { out += '\\['; continue; }
      out += '[' + glob.slice(i + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\') + ']';
      i = end;
    } else out += escapeRe(c);
  }
  return out;
}

export function parseIgnore(text) {
  const rules = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/(?<!\\)\s+$/, '');
    if (!line || line.startsWith('#')) continue;
    let neg = false;
    if (line.startsWith('!')) { neg = true; line = line.slice(1); }
    if (line.startsWith('\\')) line = line.slice(1); // escaped leading # or !
    let dirOnly = false;
    if (line.endsWith('/')) { dirOnly = true; line = line.replace(/\/+$/, ''); }
    if (!line) continue;
    const anchored = line.includes('/');
    line = line.replace(/^\/+/, '');
    const body = globToRe(line);
    const re = new RegExp((anchored ? '^' : '^(?:.*/)?') + body + '$', 'i');
    rules.push({ neg, dirOnly, re, pattern: (neg ? '!' : '') + line + (dirOnly ? '/' : '') });
  }
  return rules;
}

// .agentignore files that govern absPath, outermost first.
function ignoreFilesFor(absPath) {
  const found = [];
  let dir = dirname(absPath);
  for (;;) {
    const f = join(dir, FILE);
    if (existsSync(f)) found.push(dir);
    if (existsSync(join(dir, '.git'))) break;
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return found.reverse();
}

const cache = new Map();
function rulesIn(dir) {
  if (!cache.has(dir)) {
    let rules = [];
    try { rules = parseIgnore(readFileSync(join(dir, FILE), 'utf8')); } catch { /* unreadable: no rules */ }
    cache.set(dir, rules);
  }
  return cache.get(dir);
}

function isDir(p) { try { return statSync(p).isDirectory(); } catch { return false; } }

// Returns the matching pattern if absPath (or a parent folder) is ignored, else null.
export function ignoredBy(absPath) {
  absPath = resolve(absPath);
  let hit = null;
  for (const base of ignoreFilesFor(absPath)) {
    const rel = relative(base, absPath).replace(/\\/g, '/');
    if (!rel || rel.startsWith('..')) continue;
    // Candidates: each parent folder (a matched folder hides everything inside), then the path itself.
    const parts = rel.split('/');
    const candidates = parts.map((_, i) => ({ p: parts.slice(0, i + 1).join('/'), dir: i < parts.length - 1 }));
    candidates[candidates.length - 1].dir = isDir(absPath);
    for (const rule of rulesIn(base)) {
      if (candidates.some((c) => (!rule.dirOnly || c.dir) && rule.re.test(c.p))) {
        hit = rule.neg ? null : `${relative(process.cwd(), join(base, FILE)) || FILE}: ${rule.pattern}`;
      }
    }
  }
  return hit;
}

// Resolve a path-like string from a tool call against the call's working dir.
export function toAbs(p, cwd) {
  const s = String(p).replace(/[*?]+$/, '');
  if (!s || /^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return null; // URLs
  if (s.startsWith('~')) return null;
  return isAbsolute(s) || /^[a-zA-Z]:[\\/]/.test(s) ? resolve(s) : resolve(cwd || process.cwd(), s);
}
