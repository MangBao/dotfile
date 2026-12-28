---
name: ui-evidence
description: Use when working on a feature or bug fix that shows in a web UI (reproduce before fixing, self-test after), or when the user asks to test a screen or capture evidence. Developer self-test in a real browser against the task's expected result, before handing over to a tester.
---

# Developer self-test with evidence

Goal: the tester should find no bug that the developer could have found. This is the developer's own check, not the
tester's plan: do not copy or replace a tester's format unless the user asks.
The project's own conventions win. If it has a test guide, template or UI tests (Playwright, Cypress, Dusk), follow and run those first.

`evidence.mjs` is in the same folder as this file. It takes a screenshot only after its expected result passed and
the page finished loading. Run it by full path, from the project folder.

## 1. Understand the business before judging it
Already done earlier in this session: reuse it, only fill the gaps.
- **Rule:** read the ticket with its comments, business docs (often a separate docs repo next to this one), API spec and existing tests. Who does this, for what purpose, under which conditions? List the rules, statuses and allowed transitions, roles, calculations and rounding that touch this change.
- **Flow:** trace the code from screen to API, service, DB, and on to batch jobs, mail and other repos (sibling folders of this repo, or the open workspace). Note `file:line` for each step. Look at what comes before and after this screen: where the data is created and who uses it next.
- **History:** odd-looking code may be a business rule. Check `git log` / `git blame` and the related ticket before calling it a bug.
- **Root cause:** explain why the reported data gives the wrong result. If the fix only hides the symptom, or other places share the cause, say so.
- Write 5-10 lines for the user: flow, rules with their source, expected vs current behaviour, assumptions. Docs, code and ticket disagree, or a rule has no source: **ask before fixing or testing**. Never invent a business rule.

## 2. Know what "correct" means
- Collect the expected result from the task, ticket, design and the user's words. Write each as something visible:
  not "saves OK" but "message `Saved` appears and the new row is first".
- Unclear, or the ticket and the code disagree: ask. Do not take the expected result from your own code.
- Read the whole diff, then find what else uses the changed code (callers, shared components, same API or table, later steps of the flow). That is the regression scope.

## 3. Bug fix: reproduce first
Run the reported steps **before** fixing (`--label before`) and see them fail for the reported reason. After the fix run the
same case with `--label after`. Fix already done and the old state is not available: say in the report that it was not reproduced.

## 4. Choose cases by risk
Show a short table before running: ID, type, precondition and data, steps, expected result. Small fix: about 3-6 cases;
feature: about 8-15. Wait for approval only if the user asked to review it or something is unclear. Pick what applies:

| Type | Ask yourself |
|---|---|
| happy path | Does every acceptance criterion have a case? |
| bug repro | The exact reported steps and data, plus one variation |
| business rule | Each rule, status transition and calculation from step 1, with a value worked out by hand from the rule, not read from the app |
| end to end | Does the next step of the flow (next screen, batch, export, mail) still get the right data? |
| persistence | Still right after reload, on the list and detail screens, and in the DB? |
| invalid input | Empty, wrong format, server error: clear message, input kept, nothing saved? |
| boundary | 0, 1, max, max+1, long text, Japanese / Vietnamese / emoji, dates at month end, time zone |
| permission | Other role, not logged in, URL opened directly, someone else's record |
| interaction | Double click on submit, Back button, two tabs, cancel |
| list | No data, many pages, sort + filter + paging together |
| regression | The neighbours found in step 2 |
| layout | Only when it changed: the sizes the project supports |

## 5. Run
**Always test on the real front end and the real back end** (real API, local database, real login and OTP). A mocked API
is only a quick check while coding, or a way to force a case the real system cannot produce (server error, timeout); it is
never the final evidence.
- Before the run: both servers run the code under test (check branch and commit of each repo), and the back end uses the
  local database (check the live connection or the startup log, not `.env`). List what the cases will write and ask first.
- OTP and mail: read them from the back end's log or the local mail catcher. Only real mail goes out: ask the user for the code.
- Changes in several branches or repos: test them together, in separate worktrees on other ports if the user is working in the repos.
- After the run: put changed data back, then check it in the database.
- Real run not possible (no account, server or data): say so, name what is missing and ask for it. Do not call the work done
  on mocked results; mark every mocked case "mock" in the table.

1. First use on a machine: `node evidence.mjs setup` (installs Playwright into the dotfiles repo's `.local` folder, uses the installed Chrome or Edge). Tell the user before running it.
2. `node evidence.mjs init --task <ticket>` prints the path of `cases.mjs`, outside the repo. Write the cases there.
3. `node evidence.mjs run <cases.mjs> --label after`. `--only TC02` repeats one case; `--headed` shows the browser.

```js
run: async ({ page, expect, check }) => {
  await page.goto('/items');
  await page.getByRole('button', { name: 'Save' }).click();
  await check('Message shown and new row is first', async () => {
    await expect(page.getByText('Saved')).toBeVisible();
    await expect(page.getByRole('row').nth(1)).toContainText('Item A');
  }, { highlight: page.getByRole('row').nth(1) }); // also: fullPage, mask: [locator], on: popupPage
}
```
- Find elements the way a user does: `getByRole`, `getByLabel`, `getByText`. Look at the page or its source first; do not guess selectors.
- Always `await expect(...)`. Never sleep. App-specific loading overlays go in `busy`.
- Each case starts in a clean browser and must not depend on another case. Use `login` for a shared session; pass test accounts by environment variable and ask the user for them.
- Local environment and test data only. Staging needs the user's yes, then `--allow-host`. Never production. Mask personal data. Remove test data you created, or list it.

## 6. Judge the result
- **Open every screenshot and look.** Right screen, user and data? Is the expected result really visible? Anything else broken: layout, wrong text, wrong number? A PASS with a wrong picture is a wrong case: fix the case.
- Explain every warning (JS error, HTTP 4xx/5xx): caused by this change, or there before?
- Check what the UI cannot show: DB row, API response, log, mail, exported file.
- A case failed: decide whether the app, the case or the environment is wrong, with proof. App bug: fix it, then rerun **all** cases, since the earlier passes are out of date.
- Never loosen an expected result, drop a case or raise a timeout just to get a pass. Only the user changes what is expected.
- Failed once and passed on retry is not a pass. Find the cause or report it as unstable.

## 7. Hand over
Reply in chat, short:
1. Verdict: ready for the tester, or not, and why
2. Table: case, expected, result, and real or mock back end
3. Path of `report.html` (and the `before` run for a bug)
4. **Not tested**, and why; known risks; problems that existed before
5. For the tester: areas affected, how to set up data, what deserves a closer look

Never claim a case that was not run, or call it done while a case fails. Upload or attach evidence only when the user asks.

No UI in the change (API, batch, job)? Follow every step except the browser part of 5, with the project's tests, real requests and DB checks as evidence.
