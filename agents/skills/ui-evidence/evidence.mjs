#!/usr/bin/env node
// Run UI test cases in a real browser and keep a screenshot only after its expected result was checked.
// Everything is written outside the project's repo. Node 18+.
//   node evidence.mjs setup                      install Playwright into .local/ui-evidence of the dotfiles repo (once)
//   node evidence.mjs init --task <id>           create ~/ui-evidence/<project>/<id>/cases.mjs and print its path
//   node evidence.mjs run <cases.mjs> [--label before|after] [--only TC01,TC02] [--headed] [--allow-host <host>]...
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const PLAYWRIGHT = '1.66.1';
// The installer fills in the repo path
const dotfiles = '{{REPO_FWD}}';
const toolDir = path.join(dotfiles.startsWith('{{') ? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..') : dotfiles, '.local', 'ui-evidence');
const HELP = `usage:
  node evidence.mjs setup
  node evidence.mjs init --task <id> [--repo <dir>]
  node evidence.mjs run <cases.mjs> [options]
    --label <name>       run name, e.g. before / after (default: run)
    --only TC01,TC02     only these cases
    --headed             show the browser
    --repo <dir>         project the cases belong to (default: current folder)
    --allow-host <host>  allow a non-local host such as staging. Ask the user first; never production`;
function fail(msg) { console.error(`ui-evidence: ${msg}`); process.exit(2); }

let opt, args;
try {
  ({ values: opt, positionals: args } = parseArgs({ allowPositionals: true, options: {
    task: { type: 'string' }, repo: { type: 'string', default: process.cwd() }, label: { type: 'string', default: 'run' },
    only: { type: 'string' }, headed: { type: 'boolean' }, 'allow-host': { type: 'string', multiple: true, default: [] },
    help: { type: 'boolean', short: 'h' },
  } }));
} catch (e) { fail(`${e.message}\n${HELP}`); }
const git = (dir, ...a) => (spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).stdout ?? '').trim();
const safe = s => s.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80);
const repoRoot = git(opt.repo, 'rev-parse', '--show-toplevel') || path.resolve(opt.repo);

// ---------------------------------------------------------------- setup, init
function setup() {
  fs.mkdirSync(toolDir, { recursive: true });
  fs.writeFileSync(path.join(toolDir, 'package.json'), '{ "private": true }\n');
  // Uses the Chrome or Edge already on the machine, so no browser download
  const r = spawnSync(`npm install --no-fund --no-audit --silent @playwright/test@${PLAYWRIGHT}`,
    { cwd: toolDir, stdio: 'inherit', shell: true, env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' } });
  if (r.status !== 0) fail('npm install failed');
  console.log(`Playwright ${PLAYWRIGHT} is ready in ${toolDir}`);
}
const SAMPLE = `// Self-test cases. Rules:
// - check(expected, assertion): the assertion must await expect(...). The screenshot is taken only if it passes.
// - No sleeps. Wait for what the user would see: text, row, URL, button state.
// - Secrets come from environment variables, never from this file.
export default {
  title: 'TASK: short title',
  baseURL: 'http://localhost:8000',
  viewport: { width: 1440, height: 900 },
  // busy: ['.my-loading-overlay'],     // extra selectors that mean "still loading"
  // login: async ({ page, expect }) => {
  //   await page.goto('/login');
  //   await page.getByLabel('Email').fill(process.env.TEST_USER);
  //   await page.getByLabel('Password').fill(process.env.TEST_PASSWORD);
  //   await page.getByRole('button', { name: 'Login' }).click();
  //   await expect(page).toHaveURL(/dashboard/);
  // },
  cases: [
    {
      id: 'TC01',
      title: 'What is tested',
      type: 'happy path', // happy path | bug repro | boundary | invalid input | permission | persistence | regression
      run: async ({ page, expect, check }) => {
        await page.goto('/');
        await check('The heading is shown', () => expect(page.getByRole('heading').first()).toBeVisible(), {
          highlight: page.getByRole('heading').first(),
        });
      },
    },
  ],
};
`;
function init() {
  if (!opt.task) fail(`init needs --task\n${HELP}`);
  const dir = path.join(os.homedir(), 'ui-evidence', safe(path.basename(repoRoot)), safe(opt.task) || 'task');
  const file = path.join(dir, 'cases.mjs');
  if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, SAMPLE); }
  console.log(file);
}

// ---------------------------------------------------------------- run
const LOCAL = /^(localhost|127(\.\d+){3}|\[::1\]|host\.docker\.internal|.+\.(localhost|test|local))$/i;
const BUSY = ['[aria-busy="true"]', '.loading', '.loader', '.spinner', '.skeleton', '.spinner-border', '.ant-spin-spinning',
  '.el-loading-mask', '.v-skeleton-loader', '.MuiSkeleton-root', '.nprogress-busy #nprogress'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const firstLines = e => String(e?.message ?? e).replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter(l => l.trim()).slice(0, 6).join('\n');

async function run() {
  if (args.length !== 2) fail(HELP);
  const file = path.resolve(args[1]);
  if (!fs.existsSync(file)) fail(`no such file: ${file}`);
  if (git(path.dirname(file), 'rev-parse', '--is-inside-work-tree') === 'true') {
    fail(`${file} is inside a git repo. Keep cases and evidence outside it: node evidence.mjs init --task <id>`);
  }
  let pw;
  try { pw = createRequire(path.join(toolDir, 'package.json'))('@playwright/test'); }
  catch { fail('Playwright is not installed. Run: node evidence.mjs setup'); }
  const cfg = (await import(pathToFileURL(file))).default;
  if (!cfg?.baseURL || !Array.isArray(cfg.cases) || !cfg.cases.length) fail('cases file needs baseURL and cases');
  const host = new URL(cfg.baseURL).hostname;
  if (!LOCAL.test(host) && !opt['allow-host'].includes(host)) {
    fail(`${host} is not a local host. If the user agreed to test there, add --allow-host ${host}. Never production.`);
  }
  const ids = cfg.cases.map(c => c.id);
  if (ids.some((id, i) => !/^[\w-]+$/.test(id ?? '') || ids.indexOf(id) !== i)) fail('every case needs a unique id like TC01');
  const only = opt.only?.split(',').map(s => s.trim());
  const unknown = only?.filter(id => !ids.includes(id));
  if (unknown?.length) fail(`--only: unknown ${unknown.join(', ')}`);

  const now = new Date(), p2 = n => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const out = path.join(path.dirname(file), `${safe(opt.label) || 'run'}-${stamp}`);
  fs.mkdirSync(out, { recursive: true });

  const launch = async () => {
    const errors = [];
    for (const channel of ['chrome', 'msedge', undefined]) {
      try { return await pw.chromium.launch({ channel, headless: !opt.headed }); } catch (e) { errors.push(firstLines(e)); }
    }
    return fail(`no usable Chrome or Edge:\n${errors.join('\n')}`);
  };
  const browser = await launch();
  const timeout = cfg.timeout ?? 10_000;
  const busy = [...BUSY, ...(cfg.busy ?? [])].join(', ');
  const contextOptions = { baseURL: cfg.baseURL, viewport: cfg.viewport ?? { width: 1440, height: 900 }, locale: cfg.locale, timezoneId: cfg.timezone };

  // expect() that counts its calls, so that check() can refuse an assertion that asserts nothing
  let asserted = 0;
  const base = pw.expect.configure({ timeout });
  const expect = new Proxy(base, {
    apply(t, self, a) { asserted++; return Reflect.apply(t, self, a); },
    get(t, k) {
      if (k === 'soft') return () => { throw new Error('expect.soft is not allowed here: a failed expectation must stop the case'); };
      const v = Reflect.get(t, k);
      return k === 'poll' ? (...a) => { asserted++; return v(...a); } : v;
    },
  });

  // Page is ready for a picture: loaded, fonts and visible images in, no loading indicator, pixels stable
  async function settle(page, warn) {
    await page.waitForLoadState('load', { timeout: 30_000 });
    const deadline = Date.now() + timeout;
    for (;;) {
      const n = await page.locator(busy).filter({ visible: true }).count();
      if (!n) break;
      if (Date.now() > deadline) throw new Error(`still loading after ${timeout / 1000}s: ${n} visible element(s) match the loading selectors`);
      await sleep(100);
    }
    const pending = await page.evaluate(async ms => {
      const late = new Promise(r => setTimeout(r, ms, 'late'));
      await Promise.race([document.fonts.ready, late]);
      const seen = [...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; });
      await Promise.race([Promise.all(seen.filter(i => !i.complete).map(i => new Promise(r => { i.onload = i.onerror = r; }))), late]);
      return seen.filter(i => !i.complete || !i.naturalWidth).map(i => i.currentSrc || i.src);
    }, timeout);
    if (pending.length) warn(`image not loaded: ${pending.slice(0, 3).join(', ')}`);
    let last = null;
    for (let i = 0; i < 20; i++) {
      const shot = await page.screenshot({ animations: 'disabled', caret: 'hide' });
      if (last?.equals(shot)) return;
      last = shot;
      await sleep(150);
    }
    warn('page never stopped changing (carousel, clock, live data?): check the screenshot');
  }

  async function openPage(storageState, warn) {
    const context = await browser.newContext({ ...contextOptions, storageState });
    context.setDefaultTimeout(timeout);
    context.setDefaultNavigationTimeout(30_000);
    const watch = page => {
      page.waitForTimeout = () => { throw new Error('waitForTimeout is not allowed: wait for the expected result with expect(...)'); };
      page.on('pageerror', e => warn(`uncaught JS error: ${firstLines(e).split('\n')[0]}`));
      page.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) warn(`HTTP ${r.status()} ${r.request().method()} ${r.url()}`); });
    };
    context.on('page', watch); // also fires for newPage() and popups
    return { context, page: await context.newPage() };
  }

  let storage;
  if (cfg.login) {
    const { context, page } = await openPage(undefined, () => {});
    try { await cfg.login({ page, context, expect }); storage = await context.storageState(); }
    catch (e) { await page.screenshot({ path: path.join(out, 'login-FAIL.png') }).catch(() => {}); await browser.close(); fail(`login failed, no case was run:\n${firstLines(e)}\n${out}`); }
    await context.close();
  }

  const results = [];
  for (const c of cfg.cases) {
    if (only && !only.includes(c.id)) continue;
    const res = { id: c.id, title: c.title ?? '', type: c.type ?? '', status: 'PASS', checks: [], warnings: [] };
    results.push(res);
    const warn = m => { if (!res.warnings.includes(m)) res.warnings.push(m); };
    // An expect(...) without await fails after the fact: count it against this case
    const onReject = e => { res.status = 'FAIL'; res.error ??= `an expect(...) was not awaited: ${firstLines(e)}`; };
    process.on('unhandledRejection', onReject);
    const { context, page } = await openPage(c.anonymous ? undefined : storage, warn);
    let n = 0;
    const check = async (expected, assertion, { highlight, fullPage = false, mask, on = page } = {}) => {
      if (!expected || typeof assertion !== 'function') throw new Error('use check(expected text, async () => { await expect(...) }, options)');
      const name = `${c.id}-${String(++n).padStart(2, '0')}`;
      const entry = { expected, status: 'FAIL', file: `${name}-FAIL.png`, url: '' };
      res.checks.push(entry);
      const before = asserted;
      await assertion();
      if (asserted === before) throw new Error(`"${expected}" asserts nothing: call expect(...) inside check()`);
      await settle(on, warn);
      await assertion(); // still true now that the page is stable
      if (highlight) {
        await highlight.first().scrollIntoViewIfNeeded();
        await highlight.evaluateAll(els => els.forEach(e => { e.dataset.uiEvidence = e.style.cssText; e.style.outline = '3px solid #e11d48'; e.style.outlineOffset = '3px'; }));
      }
      entry.file = `${name}-${safe(expected).slice(0, 50)}.png`;
      await on.screenshot({ path: path.join(out, entry.file), fullPage, mask, animations: 'disabled', caret: 'hide' });
      if (highlight) await highlight.evaluateAll(els => els.forEach(e => { e.style.cssText = e.dataset.uiEvidence; delete e.dataset.uiEvidence; }));
      entry.url = on.url();
      entry.status = 'PASS';
    };
    try {
      await c.run({ page, context, expect, check });
      await sleep(50); // let a forgotten await surface
      if (!res.checks.length) throw new Error('the case has no check()');
    } catch (e) {
      res.status = 'FAIL';
      res.error = firstLines(e);
      let bad = res.checks.at(-1);
      if (!bad || bad.status === 'PASS') { bad = { expected: '(before the next check)', status: 'FAIL', file: `${c.id}-FAIL.png` }; res.checks.push(bad); }
      const shown = context.pages().at(-1) ?? page;
      bad.url = shown.url();
      await shown.screenshot({ path: path.join(out, bad.file), animations: 'disabled' }).catch(() => { bad.file = ''; });
    }
    await context.close().catch(() => {});
    await sleep(50); // an expect(...) still running without await rejects now
    process.off('unhandledRejection', onReject);
    console.log(`${res.status}  ${c.id}  ${res.title}${res.error ? `\n      ${res.error.replace(/\n/g, '\n      ')}` : ''}`);
    for (const w of res.warnings) console.log(`      warning: ${w}`);
  }
  const info = {
    title: cfg.title ?? '', label: opt.label, time: now.toISOString(), baseURL: cfg.baseURL,
    browser: `Chromium ${browser.version()}`, viewport: contextOptions.viewport, project: path.basename(repoRoot),
    branch: git(repoRoot, 'rev-parse', '--abbrev-ref', 'HEAD'), commit: git(repoRoot, 'rev-parse', '--short', 'HEAD'),
    uncommitted: git(repoRoot, 'status', '--porcelain') !== '',
    notRun: only ? ids.filter(id => !only.includes(id)) : [],
  };
  await browser.close();
  report(out, info, results);
  const failed = results.filter(r => r.status !== 'PASS').length;
  console.log(`\n${results.length - failed}/${results.length} passed${info.notRun.length ? `, not run: ${info.notRun.join(', ')}` : ''}\nReport: ${path.join(out, 'report.html')}`);
  process.exit(failed ? 1 : 0);
}

// ---------------------------------------------------------------- report
function report(out, info, results) {
  const h = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const cell = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const meta = [
    ['Project', `${info.project}${info.branch ? ` (${info.branch} @ ${info.commit}${info.uncommitted ? ', uncommitted changes' : ''})` : ''}`],
    ['Run', `${info.label}, ${info.time}`], ['URL', info.baseURL], ['Browser', `${info.browser}, ${info.viewport.width}x${info.viewport.height}`],
    ...(info.notRun.length ? [['Not run', info.notRun.join(', ')]] : []),
  ];
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ ...info, results }, null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'report.md'), [
    `# ${info.title}`, '', ...meta.map(([k, v]) => `- ${k}: ${v}`), '',
    '| ID | Type | Case | Result |', '|---|---|---|---|', ...results.map(r => `| ${r.id} | ${cell(r.type)} | ${cell(r.title)} | ${r.status} |`), '',
    ...results.flatMap(r => [`## ${r.id} ${r.title}: ${r.status}`, '', ...(r.error ? ['```', r.error, '```', ''] : []),
      ...r.warnings.map(w => `- Warning: ${w}`), ...(r.warnings.length ? [''] : []),
      ...r.checks.flatMap(k => [`**${k.status}** ${k.expected}`, '', ...(k.file ? [`![${k.expected.replace(/[[\]]/g, '')}](<${k.file}>)`, ''] : [])])]),
  ].join('\n'));
  fs.writeFileSync(path.join(out, 'report.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${h(info.title)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:1100px;margin:32px auto;padding:0 16px;color:#1f2937}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d1d5db;padding:6px 10px;text-align:left}img{max-width:100%;border:1px solid #d1d5db}pre{background:#f3f4f6;padding:10px;white-space:pre-wrap}.PASS{color:#15803d;font-weight:600}.FAIL{color:#b91c1c;font-weight:600}.w{color:#92400e}h2{margin-top:40px}</style>
<h1>${h(info.title)}</h1><ul>${meta.map(([k, v]) => `<li>${k}: ${h(v)}</li>`).join('')}</ul>
<table><tr><th>ID<th>Type<th>Case<th>Result</tr>${results.map(r => `<tr><td><a href="#${r.id}">${r.id}</a><td>${h(r.type)}<td>${h(r.title)}<td class="${r.status}">${r.status}</tr>`).join('')}</table>
${results.map(r => `<h2 id="${r.id}">${r.id} ${h(r.title)} <span class="${r.status}">${r.status}</span></h2>${r.error ? `<pre>${h(r.error)}</pre>` : ''}${r.warnings.map(w => `<p class="w">Warning: ${h(w)}</p>`).join('')}
${r.checks.map(k => `<p><span class="${k.status}">${k.status}</span> ${h(k.expected)}</p>${k.file ? `<a href="${encodeURIComponent(k.file)}"><img loading="lazy" alt="${h(k.expected)}" src="${encodeURIComponent(k.file)}"></a>` : ''}`).join('')}`).join('')}\n`);
}

if (opt.help || !args.length) console.log(HELP);
else if (args[0] === 'setup') setup();
else if (args[0] === 'init') init();
else if (args[0] === 'run') await run();
else fail(`unknown command "${args[0]}"\n${HELP}`);
