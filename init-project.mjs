#!/usr/bin/env node
// Add the team rules and skills (and, with --with-policy, the agent policy) to one repository so it applies to everyone who clones it, whatever
// IDE or agent they use. Any OS. Safe to re-run: existing files are kept, and anything that needs
// a manual merge is listed at the end.
//   node init-project.mjs [--path <repo root, default: current dir>] [--graphify] [--with-policy]
//   --with-policy  also add the guard and its hooks, .agentignore, security rules, pre-commit hook and
//                  secret-scan workflow. Off by default; a policy the repo already has is left alone.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { REPO, IS_WIN, manual, step, printManual, exists, readText, lf, writeText, listDirs, withoutPolicyRules } from './lib/dotfiles.mjs';

const { values: opt } = parseArgs({ options: { path: { type: 'string' }, graphify: { type: 'boolean' }, 'with-policy': { type: 'boolean' } } });
const policy = opt['with-policy'];
const rulesText = p => policy ? readText(p) : withoutPolicyRules(readText(p));
const tpl = path.join(REPO, 'templates', 'project');
const proj = path.resolve(opt.path ?? process.cwd());
if (!exists(proj)) { console.error(`No such folder: ${proj}`); process.exit(1); }

// LF everywhere: git hooks run under sh and break on CRLF
function write(p, text) {
  writeText(p, lf(text));
  console.log(`  wrote ${p}`);
}
// Copy a template file unless the project already has its own version.
// `from` is the template path when it differs ('.claude' and '.github' are stored as claude-dir, github-dir).
function addTemplateFile(rel, from = rel) {
  const src = path.join(tpl, from), dst = path.join(proj, rel);
  if (!exists(dst)) { write(dst, readText(src)); return; }
  if (/agent-guard|gitleaks/.test(readText(dst))) { console.log(`  ok ${rel}`); return; }
  manual.push(`${rel} already exists: merge in ${src} by hand`);
}
function addLines(file, lines) {
  const p = path.join(proj, file), cur = readText(p);
  const have = cur.split(/\r?\n/);
  const missing = lines.filter(l => !have.includes(l));
  if (!missing.length) { console.log(`  ok ${file}`); return; }
  const prefix = cur && !cur.endsWith('\n') ? '\n' : '';
  fs.appendFileSync(p, prefix + missing.join('\n') + '\n');
  console.log(`  added to ${file}: ${missing.join(', ')}`);
}
const git = args => spawnSync('git', ['-C', proj, ...args], { encoding: 'utf8' });

console.log(`Project: ${proj}`);
console.log(`Agent policy: ${policy ? 'ON' : 'off (add --with-policy to install it)'}`);

if (policy) {
  step('Guard (tools/agent-guard)');
  for (const f of ['guard.mjs', 'agentignore.mjs', 'policy.json', 'policy.light.json', 'guard.test.mjs', 'agentignore.test.mjs']) {
    write(path.join(proj, 'tools', 'agent-guard', f), readText(path.join(REPO, 'agents', 'guard', f)));
  }

  step('Hooks per tool');
  addTemplateFile(path.join('.claude', 'settings.json'), path.join('claude-dir', 'settings.json'));
  addTemplateFile(path.join('.cursor', 'hooks.json'));
  addTemplateFile(path.join('.agents', 'hooks.json'));
}

step('Rules (AGENTS.md is the source, CLAUDE.md imports it)');
const agentsMd = path.join(proj, 'AGENTS.md');
if (!exists(agentsMd)) {
  write(agentsMd, rulesText(path.join(REPO, 'claude', 'CLAUDE.md')).trimEnd() + '\n' + rulesText(path.join(tpl, 'AGENTS.project.md')));
} else if (policy && !readText(agentsMd).includes('agent-guard')) {
  manual.push(`AGENTS.md exists: add the Secrets section from ${path.join(tpl, 'AGENTS.project.md')}`);
} else console.log('  ok AGENTS.md');
if (opt.graphify && !readText(agentsMd).includes('graphify')) {
  fs.appendFileSync(agentsMd, '\n' + lf(readText(path.join(REPO, 'templates', 'project-CLAUDE.md'))));
  console.log('  added graphify section to AGENTS.md');
}
const claudeMd = path.join(proj, 'CLAUDE.md');
if (!/^@AGENTS\.md/m.test(readText(claudeMd))) {
  fs.appendFileSync(claudeMd, `${exists(claudeMd) ? '\n' : ''}@AGENTS.md\n`);
  console.log('  CLAUDE.md now imports AGENTS.md');
} else console.log('  ok CLAUDE.md');

if (policy) {
  step('.agentignore (-> .cursorignore, .rgignore)');
  const agentIgnore = path.join(proj, '.agentignore');
  if (!exists(agentIgnore)) addTemplateFile('.agentignore');
  const header = '# GENERATED from .agentignore by init-project.mjs. Edit .agentignore, then re-run init-project.mjs --with-policy.\n';
  for (const native of ['.cursorignore', '.rgignore']) {
    const dst = path.join(proj, native);
    const text = header + readText(agentIgnore);
    if (exists(dst) && !readText(dst).startsWith('# GENERATED from .agentignore')) {
      manual.push(`${native} exists and was not generated: merge .agentignore into it by hand`);
    } else if (lf(readText(dst)) !== lf(text)) write(dst, text);
    else console.log(`  ok ${native}`);
  }
}

step('Skills (.agents/skills -> .claude/skills)');
const skillsSrc = path.join(proj, '.agents', 'skills');
fs.mkdirSync(skillsSrc, { recursive: true });
for (const d of listDirs(skillsSrc)) {
  fs.cpSync(d, path.join(proj, '.claude', 'skills', path.basename(d)), { recursive: true, force: true });
  console.log(`  synced ${path.basename(d)}`);
}

step('.gitignore');
addLines('.gitignore', ['.env', '.env.*', '!.env.example']);

if (policy) {
  step('Git safety net');
  addTemplateFile(path.join('.githooks', 'pre-commit'));
  const preCommit = path.join(proj, '.githooks', 'pre-commit');
  if (!IS_WIN && exists(preCommit)) fs.chmodSync(preCommit, 0o755);
  addTemplateFile(path.join('.github', 'workflows', 'secret-scan.yml'), path.join('github-dir', 'workflows', 'secret-scan.yml'));
  addLines('.gitattributes', ['.githooks/* text eol=lf', '*.mjs text eol=lf']);
  if (exists(path.join(proj, '.git'))) {
    git(['config', 'core.hooksPath', '.githooks']);
    console.log('  core.hooksPath = .githooks (this clone)');
    // Git only runs executable hooks on macOS / Linux; a file added on Windows is stored without the bit
    if (!/^100755/.test(git(['ls-files', '-s', '.githooks/pre-commit']).stdout)) {
      manual.push('when you commit .githooks/pre-commit, keep it executable for macOS / Linux clones: git add --chmod=+x .githooks/pre-commit');
    }
  }
  const pkg = path.join(proj, 'package.json');
  if (exists(pkg) && !/core\.hooksPath/.test(readText(pkg))) {
    manual.push('package.json: add  "prepare": "git config core.hooksPath .githooks"  to scripts so every clone enables the git hook on install');
  }

  step('Self-test');
  const r = spawnSync(process.execPath, [path.join(proj, 'tools', 'agent-guard', 'guard.mjs'), 'claude'],
    { input: '{"tool_name":"Read","tool_input":{"file_path":".env"}}', encoding: 'utf8' });
  if (r.status === 2) console.log('\x1b[32m  guard blocks reading .env: OK\x1b[0m');
  else manual.push(`guard self-test failed (exit ${r.status}): ${(r.stderr || r.stdout || '').trim()}`);
}

step('Done');
console.log('Review with "git status", then commit the new files yourself.');
printManual();
