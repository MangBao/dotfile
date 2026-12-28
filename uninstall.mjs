#!/usr/bin/env node
// Put the machine and the given repositories back the way they were before install.mjs /
// install-agents.mjs / init-project.mjs, for everything that guards, restricts or instructs agents:
// agent-guard and its hooks (Claude Code, Cursor, Antigravity), permissions in the Claude settings,
// rules (~/.claude/CLAUDE.md always goes, GEMINI.md, AGENTS.md), team skills, the cc-safety-net and
// security-guidance plugins, and per project the git hook, secret-scan workflow and ignore files. Any OS.
// Kept on purpose: apps (git, node, uv, graphify, Oh My Posh), PATH, PowerShell profile and theme,
// other Claude plugins / marketplaces / statusLine / env / theme / model, a project's own skills.
//
// JSON settings and hook files are edited key by key: guard hooks are removed, and in Claude
// settings every value still equal to what the installer set goes back to the copy in the OLDEST
// backup-* folder (what was there before the first install), or away if there was none; your own
// later changes stay. The guard script is only deleted once no hook points to it any more.
// Every file this script changes or deletes is first copied to ~/.dotfiles-uninstall-<stamp>.
//   node uninstall.mjs [--project <repo root>]... [--skip-global] [--dry-run] [--claude-dir <dir>]...
// MCP servers are not touched here: node install-mcp.mjs --remove
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import {
  REPO, HOME, manual, stamp, step, printManual, exists, readText, lf, writeText, listFiles, listDirs, which, run, render,
  parseJsonc, claudeDirs, claudeEnv, withoutPolicyRules, POLICY_PLUGINS,
} from './lib/dotfiles.mjs';

const { values: opt } = parseArgs({ options: {
  project: { type: 'string', multiple: true, default: [] },
  'skip-global': { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  'claude-dir': { type: 'string', multiple: true, default: [] },
} });
const dry = opt['dry-run'];
const dirs = claudeDirs(opt['claude-dir']);
const guardDir = path.join(HOME, '.agent-guard');
const safeDir = path.join(HOME, `.dotfiles-uninstall-${stamp()}`);

// ---------------------------------------------------------------- file actions
function act(verb, done, target, fn) {
  if (dry) { console.log(`  would ${verb} ${target}`); return; }
  fn(); console.log(`  ${done} ${target}`);
}
function saveCurrent(p) {
  fs.mkdirSync(safeDir, { recursive: true });
  fs.copyFileSync(p, path.join(safeDir, p.replace(/[\\/:]/g, '_')));
}
function removeFile(p) {
  if (!exists(p) || !fs.statSync(p).isFile()) return;
  act('delete', 'deleted', p, () => { saveCurrent(p); fs.rmSync(p); });
}
function restoreFile(p, backup) {
  if (exists(p) && lf(readText(p)) === lf(readText(backup))) { console.log(`  unchanged ${p}`); return; }
  act('restore', 'restored', p, () => {
    if (exists(p)) saveCurrent(p);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.copyFileSync(backup, p);
  });
}
function editFile(p, text) {
  act('edit', 'edited', p, () => { saveCurrent(p); writeText(p, text); });
}
function removeEmptyDir(p) {
  if (exists(p) && fs.statSync(p).isDirectory() && !fs.readdirSync(p).length) act('remove', 'removed', p, () => fs.rmdirSync(p));
}
// Delete p if it still has exactly what the installer wrote from src (any version), else ask for a manual cleanup
function removeIfSame(p, src) {
  if (!exists(p)) return;
  if (isOurVersion(readText(p), src)) removeFile(p);
  else manual.push(`${p} was changed after install: remove the agent-guard parts by hand`);
}
function removeLines(p, lines) {
  const old = lf(readText(p));
  if (!old.split('\n').some(l => lines.includes(l))) return;
  const kept = old.split('\n').filter(l => !lines.includes(l)).join('\n');
  if (!kept.trim()) { removeFile(p); return; }
  let text = kept.trimEnd() + '\n';
  if (fs.readFileSync(p, 'utf8').includes('\r\n')) text = text.replace(/\n/g, '\r\n');
  editFile(p, text);
}

// ---------------------------------------------------------------- what the installer wrote
// What the installer writes from src: now, then at every commit in git history (newest first)
function versions(src) {
  const out = [lf(render(readText(src))).trimEnd()];
  // Rules are also written without the restricting sections (no --with-policy)
  const all = () => src.endsWith('.md') ? out.flatMap(t => [t, withoutPolicyRules(t).trimEnd()]) : out;
  if (!which('git')) return all();
  const rel = path.relative(REPO, src).split(path.sep).join('/');
  const log = spawnSync('git', ['-C', REPO, 'log', '--format=%H', '--', rel], { encoding: 'utf8' }).stdout || '';
  for (const h of log.split('\n').filter(Boolean)) {
    const old = spawnSync('git', ['-C', REPO, 'show', `${h}:${rel}`], { encoding: 'utf8' }).stdout;
    try { if (old) out.push(lf(render(old)).trimEnd()); } catch { /* old version not valid JSON */ }
  }
  return all();
}
// Re-running install backs up the previous install's output, so a backup can be "ours" too.
const isOurVersion = (text, src) => versions(src).includes(lf(text).trimEnd());
// Cut the block the installer wrote from src out of text. The team fills in "Project notes", so that part may differ.
function cutOurs(text, src) {
  for (const v of versions(src)) {
    for (const part of [v.trim(), v.split('## Project notes')[0].trim()]) {
      if (part && text.includes(part)) return text.replace(part, () => '');
    }
  }
  return text;
}
// Oldest backup-* under root holding name = the file before the first install, unless that
// backup is itself installer output (then the installer created the file).
function findOriginal(root, name, src) {
  for (const d of listDirs(root).filter(d => path.basename(d).startsWith('backup-')).sort()) {
    const f = path.join(d, name);
    if (exists(f)) return isOurVersion(readText(f), src) ? null : f;
  }
  return null;
}
// Restore the original, or delete the file if the installer created it and it is still unchanged
// (rules: cut our text out and keep what was added around it)
function undoGlobal(p, root, name, src, rules = false) {
  const bak = findOriginal(root, name, src);
  if (bak) { restoreFile(p, bak); return; }
  if (!exists(p)) return;
  const cur = lf(readText(p)), rest = rules ? cutOurs(cur, src) : cur;
  if (isOurVersion(cur, src)) removeFile(p);
  else if (rest !== cur) editFile(p, rest.trim() + '\n');
  else manual.push(`${p} has no original backup and was changed after install: delete it by hand if you want it gone`);
}

// ---------------------------------------------------------------- JSON, key by key
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const empty = v => (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);
const norm = v => Array.isArray(v) ? v.map(norm)
  : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, norm(v[k])])) : v;
const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

// Drop hook entries that run the guard, groups left without hooks, and Antigravity's "agent-guard" block
const isGuard = v => typeof v?.command === 'string' && v.command.includes('agent-guard');
function strip(v) {
  if (Array.isArray(v)) {
    return v.filter(e => !isGuard(e)).map(strip).filter(e => !(isObj(e) && Array.isArray(e.hooks) && !e.hooks.length));
  }
  if (isObj(v)) return Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'agent-guard').map(([k, x]) => [k, strip(x)]));
  return v;
}
// Copy of settings without the deny rules and hooks that any version of the installer wrote: the
// "original" backup can itself come from an older version, and must not bring those back.
function dropOld(settings, src) {
  const out = structuredClone(settings);
  const drop = (o, k, items) => {
    if (Array.isArray(o?.[k]) && Array.isArray(items)) o[k] = o[k].filter(e => !items.some(x => same(x, e)));
  };
  for (const text of versions(src)) {
    let v;
    try { v = parseJsonc(text); } catch { continue; }
    drop(out.permissions, 'deny', v.permissions?.deny);
    for (const k of Object.keys(v.hooks ?? {})) drop(out.hooks, k, v.hooks[k]);
  }
  return out;
}
// Values still equal to what was installed go back to the original (or away); array items the installer
// added go away. The installer wrote the whole file, so original keys / array items it dropped come back too.
function revert(cur, inst, orig, skip = new Set()) {
  for (const k of Object.keys(orig)) if (!(k in cur) && !(k in inst)) cur[k] = orig[k];
  for (const k of Object.keys(inst)) {
    if (skip.has(k) || !(k in cur)) continue;
    const c = cur[k], i = inst[k], o = orig[k];
    if (isObj(c) && isObj(i)) revert(c, i, isObj(o) ? o : {});
    else if (Array.isArray(c) && Array.isArray(i)) {
      const back = Array.isArray(o) ? o.filter(x => !c.some(e => same(e, x))) : [];
      const ours = e => i.some(x => same(x, e)) && !(Array.isArray(o) && o.some(x => same(x, e)));
      cur[k] = [...c.filter(e => !ours(e)), ...back];
    } else if (same(c, i)) {
      if (k in orig) cur[k] = o; else delete cur[k];
    }
  }
}
// Remove containers that became empty, unless they were already empty in ref
function prune(v, ref) {
  for (const k of Object.keys(v)) {
    if (isObj(v[k])) prune(v[k], isObj(ref?.[k]) ? ref[k] : undefined);
    if (empty(v[k]) && !(ref && k in ref && empty(ref[k]))) delete v[k];
  }
  return v;
}
// Take agent-guard (and in 'settings' mode the installer's values, except top-level keep keys) out of
// a JSON file. 'hooks' mode deletes the file if only the installer's skeleton is left.
// false = file left as is, so a hook may still point to the guard.
function undoJson(p, src, mode, origPath = null, keep = []) {
  if (!exists(p)) return true;
  const curText = readText(p);
  let cur, inst, orig = null;
  try {
    cur = parseJsonc(curText, p);
    inst = parseJsonc(render(readText(src)), 'installed copy');
    if (origPath) orig = parseJsonc(readText(origPath), origPath);
  } catch (e) {
    manual.push(`${e.message}: remove the agent-guard hook by hand`);
    return false;
  }
  let result, text;
  if (mode === 'hooks') {
    result = prune(strip(cur), cur);
    if (same(result, prune(strip(inst), inst))) text = orig ? readText(origPath) : null;
  } else {
    const rawOrig = orig;
    if (orig) orig = prune(dropOld(orig, src), rawOrig);
    result = dropOld(strip(cur), src);
    revert(result, strip(inst), orig ?? {}, new Set(keep));
    prune(result, orig ?? {});
    if (orig && same(result, rawOrig)) text = readText(origPath);
    else if (!orig && empty(result)) text = null;
  }
  if (text === null) { removeFile(p); return true; }
  if (text === undefined) {
    if (same(result, cur)) { console.log(`  unchanged ${p}`); return true; }
    text = JSON.stringify(result, null, 2) + '\n';
    if (curText.includes('\r\n')) text = text.replace(/\n/g, '\r\n');
    if (/^\s*\/[/*]/m.test(curText)) console.log(`  ${p}: ${dry ? 'would be ' : ''}rewritten without its comments (old copy is saved)`);
  }
  if (lf(text) === lf(curText)) console.log(`  unchanged ${p}`);
  else editFile(p, text);
  return true;
}

// ---------------------------------------------------------------- global
if (!opt['skip-global']) {
  let settingsSrc = path.join(REPO, 'claude', 'settings.json');
  if (!exists(settingsSrc)) settingsSrc = path.join(REPO, 'claude', 'settings.base.json');
  let guardFree = true;
  for (const claudeDir of dirs) {
    step(`Claude Code settings (install.mjs): ${claudeDir}`);
    // Plugins stay installed, so keep the keys that enable them; env / theme / model do not restrict agents
    const ok = undoJson(path.join(claudeDir, 'settings.json'), settingsSrc, 'settings',
      findOriginal(claudeDir, 'settings.json', settingsSrc),
      ['enabledPlugins', 'extraKnownMarketplaces', 'statusLine', 'env', 'theme', 'model']);
    guardFree = ok && guardFree;

    let enabled = {};
    try { enabled = parseJsonc(readText(path.join(claudeDir, 'settings.json')) || '{}').enabledPlugins ?? {}; } catch { /* reported above */ }
    for (const id of POLICY_PLUGINS) {
      if (!(id in enabled)) continue;
      if (dry) console.log(`  would uninstall ${id}`);
      else if (!which('claude') || run('claude', ['plugin', 'uninstall', id], { env: claudeEnv(claudeDir) }).status !== 0) {
        manual.push(`[${path.basename(claudeDir)}] claude plugin uninstall ${id}`);
      }
    }
  }

  step('Rules and team skills');
  // install-agents.mjs names backups by path relative to HOME, separators -> '_'
  const undoAgentFile = (rel, src, rules) => undoGlobal(path.join(HOME, rel), guardDir, rel.replace(/[\\/:]/g, '_'), src, rules);
  const rulesSrc = path.join(REPO, 'claude', 'CLAUDE.md');
  for (const d of dirs) removeFile(path.join(d, 'CLAUDE.md')); // always, also when there is an older version in backup-*
  undoAgentFile(path.join('.gemini', 'GEMINI.md'), rulesSrc, true);
  for (const skill of listDirs(path.join(REPO, 'agents', 'skills'))) {
    for (const t of [...dirs.map(d => path.relative(HOME, d)), '.agents', path.join('.gemini', 'config'), path.join('.gemini', 'antigravity')]) {
      const rel = path.join(t, 'skills', path.basename(skill));
      for (const f of listFiles(skill)) undoAgentFile(path.join(rel, path.relative(skill, f)), f);
      removeEmptyDir(path.join(HOME, rel));
    }
  }
  manual.push('Cursor: if you pasted the rules into Cursor Settings > Rules > User Rules, delete them there');

  step('Agent guard and hooks (install-agents.mjs)');
  for (const [rel, file] of [[path.join('.cursor', 'hooks.json'), 'cursor.hooks.json'],
                             [path.join('.gemini', 'config', 'hooks.json'), 'antigravity.hooks.json']]) {
    const src = path.join(REPO, 'agents', 'hooks', file);
    const ok = undoJson(path.join(HOME, rel), src, 'hooks', findOriginal(guardDir, rel.replace(/[\\/:]/g, '_'), src));
    guardFree = ok && guardFree;
  }
  if (guardFree) {
    for (const f of ['guard.mjs', 'agentignore.mjs', 'policy.json']) removeFile(path.join(guardDir, f));
    removeEmptyDir(guardDir);
  } else manual.push(`${guardDir} kept: a hook above still points to it. Remove the hook, then re-run.`);
}

// ---------------------------------------------------------------- projects
const tpl = path.join(REPO, 'templates', 'project');
for (const pp of opt.project) {
  const proj = path.resolve(pp);
  if (!exists(proj)) { manual.push(`${proj}: no such folder`); continue; }
  step(`Project ${proj} (init-project.mjs)`);
  const P = (...a) => path.join(proj, ...a);

  // init-project.mjs never overwrites these, so there is no original to go back to: just take the guard out
  let guardFree = undoJson(P('.claude', 'settings.json'), path.join(tpl, 'claude-dir', 'settings.json'), 'settings');
  for (const h of [['.cursor', 'hooks.json'], ['.agents', 'hooks.json']]) {
    const ok = undoJson(P(...h), path.join(tpl, ...h), 'hooks');
    guardFree = ok && guardFree;
  }
  if (guardFree) {
    for (const f of ['guard.mjs', 'agentignore.mjs', 'policy.json', 'policy.light.json', 'guard.test.mjs', 'agentignore.test.mjs']) {
      removeFile(P('tools', 'agent-guard', f));
    }
  } else manual.push(`${P('tools', 'agent-guard')} kept: a hook above still points to it. Remove the hook, then re-run.`);

  for (const [rel, from] of [[['.githooks', 'pre-commit'], ['.githooks', 'pre-commit']],
                             [['.github', 'workflows', 'secret-scan.yml'], ['github-dir', 'workflows', 'secret-scan.yml']],
                             [['.agentignore'], ['.agentignore']]]) {
    removeIfSame(P(...rel), path.join(tpl, ...from));
  }
  for (const native of ['.cursorignore', '.rgignore']) {
    if (readText(P(native)).startsWith('# GENERATED from .agentignore')) removeFile(P(native));
  }

  // Cut our sections out of AGENTS.md. What the team wrote stays, and then CLAUDE.md must keep importing it.
  const agentsMd = P('AGENTS.md'), curRules = lf(readText(agentsMd));
  const rest = cutOurs(cutOurs(curRules, path.join(REPO, 'claude', 'CLAUDE.md')), path.join(tpl, 'AGENTS.project.md')).trim();
  if (!rest) {
    removeFile(agentsMd);
    removeLines(P('CLAUDE.md'), ['@AGENTS.md']);
  } else {
    if (rest !== curRules.trim()) editFile(agentsMd, rest + '\n');
    if (/agent-guard|\.agentignore/.test(rest)) manual.push(`${agentsMd} was changed after install: remove the rules you no longer want by hand`);
  }

  removeLines(P('.gitattributes'), ['.githooks/* text eol=lf', '*.mjs text eol=lf']);
  console.log('  kept .env lines in .gitignore (removing them could leak secrets)');

  for (const d of [['tools', 'agent-guard'], ['tools'], ['.claude', 'skills'], ['.claude'], ['.cursor'], ['.agents', 'skills'],
                   ['.agents'], ['.githooks'], ['.github', 'workflows'], ['.github']]) {
    removeEmptyDir(P(...d));
  }
  if (exists(P('.git')) && !exists(P('.githooks')) &&
      spawnSync('git', ['-C', proj, 'config', 'core.hooksPath'], { encoding: 'utf8' }).stdout.trim() === '.githooks') {
    act('unset core.hooksPath in', 'unset core.hooksPath in', proj, () => spawnSync('git', ['-C', proj, 'config', '--unset', 'core.hooksPath']));
  }
  if (/core\.hooksPath/.test(readText(P('package.json')))) {
    manual.push(`${P('package.json')}: remove the "prepare": "git config core.hooksPath .githooks" script`);
  }
}

// ---------------------------------------------------------------- summary
step('Done');
if (exists(safeDir)) console.log(`Files changed or deleted here were copied to ${safeDir}`);
console.log('Install backups kept in <claude dir>/backup-* and ~/.agent-guard/backup-*; delete them by hand when satisfied.');
console.log('Kept on purpose: apps (git, node, uv, graphify, Oh My Posh), PATH, PowerShell profile and theme, other Claude plugins.');
if (opt.project.length) console.log('Projects: review with "git status", then commit the removal yourself.');
printManual();
