---
name: pr-description
description: Use when the user asks to write, update or fix a pull request description or title. Uses the repo's PR template when there is one.
---

# Pull request description

1. Find the base branch: the one the user named, else the PR's base (`gh pr view --json baseRefName,body`),
   else the default branch. Read `git log --oneline <base>..HEAD`, `git diff --stat <base>...HEAD` and the diff itself.
   Describe what the code does, not what the commit messages claim.
2. Look for a template (any letter case): `.github/pull_request_template.md`, `pull_request_template.md`,
   `docs/pull_request_template.md`, or a `PULL_REQUEST_TEMPLATE/` folder in one of those places.
   If a folder holds several, pick the one that fits the change and say which.
3. **With a template:** keep its headings, order, checkboxes and language. Fill every section; write N/A where one
   does not apply. Tick a box only when the diff or a command you ran proves it.
4. **Without a template:** choose the sections that fit the change and leave out empty ones. Usually:
   - What changes for the user or the system, and why (1-3 sentences)
   - Main changes, grouped by behaviour, not file by file
   - How to test: steps or commands
   - Only if they apply: migrations, new env vars or config, breaking changes, risks, screenshots needed
   Keep it short, but name every behaviour change. Write in the language of the repo's recent PRs; if that is
   unclear, write in English.
5. Never invent test results, ticket numbers or reasons. If the diff does not show why, ask.
6. No AI attribution: no `Generated with ...`, no `Co-Authored-By`, no session link. When editing an existing
   description, remove such lines and keep everything else the user wrote.
7. The user asked to create or update the PR: do it now with `gh`, without showing a draft first, then give the link.
   Not asked: show the title (one line) and the description. A PR that solves only part of a ticket must say what is left and which question it waits for.
