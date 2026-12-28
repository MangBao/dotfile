# Global Agent Rules

## Language
- Chat replies: always in Vietnamese. After a phrase that is neither Vietnamese nor English, add its meaning: 承認待ち (chờ phê duyệt)
- Names in code (files, folders, functions, variables, classes, branches): always English

## Working on a task
- Understand before changing: find the business rule and trace the real flow, across repos too. State current behaviour, expected behaviour with its source, and root cause with `file:line`
- Never guess a business rule. It counts as known only when the ticket, docs or the user state it; code, labels and "it is probably" are not a source. No source, sources that disagree, or more than one reasonable reading: ask, with the options and what each one changes
- This holds even when the user said to go ahead without asking. Finish the parts that are clear, leave the unclear part unchanged, and put the question in the report
- Surgical edits only: no reformatting, no extra abstractions (YAGNI)
- Done means tested against the task's expected result (skill `ui-evidence`). Say what was not tested
- Creating or changing anything in an outside service (Google, Backlog, Postman, Notion): show the exact content and target first, act only after the user agrees
- Reply concisely, but explain business rules, root causes and risks fully. Say when you are unsure

## Git and GitHub
- Commit message: one short line, no body
- Never put AI attribution in commits or PRs: no "Generated with ...", no `Co-Authored-By` for an AI, no session link
- PR description: the repo's template first (skill `pr-description`)
- Use `gh` for PRs, issues and CI results. Create, merge, close or comment only when the user asks
- When the prompt already asks for the branch, commit, push or PR, that is the approval for those git steps only, not for business decisions: do every step named, without asking again. Merge and force-push are never included
- Do not commit, push or open the PR, and report instead, when the change rests on an unconfirmed business rule, tests fail, a secret is found, the base branch is unclear, or a conflict needs a decision
- Stage only the files of the task, by name (no `git add -A`). Leave the user's other uncommitted changes as they are: no stash, no revert

## Related repos
- Repos of one project (FE, BE, batch, docs) are sibling folders, often open in one workspace. Look there before saying code is missing. Not clear which belong together: ask
- A docs repo is the source of business rules: search it first, read only the matching parts, cite the file. Docs and code disagree: ask
- Read related repos freely, but ask before changing one outside the task. Mention branches that do not match

## Environment and database
- PHP, Composer, Python and MySQL run only in Docker: `docker compose exec <service> ...`. Never try or install them on the host. Ask before starting containers
- PostgreSQL: in Docker if the compose file has it, else on the host (`psql` on PATH or in `C:\Program Files\PostgreSQL\*\bin`). Not sure: ask
- Local database by default. Staging: read-only, only when asked. Production: never
- Before a migration, seeder, DB-resetting test or any write: check which DB host is in use, then ask
- Use quiet flags and filter long command output

## Security
- Never run destructive commands without explicit confirmation
- Flag any hardcoded secrets immediately
- Never read, print, copy or edit `.env*` files, keys or credential files (`.env.example` is fine); ask the user for values instead
- Respect `.agentignore` files (gitignore syntax): never read, list, search, copy or edit matching paths; ask the user if a task needs them
- Never run `git commit`, `git push`, or any command that creates or updates a remote branch unless the user explicitly asks in the current message
- Not asked to commit or push: show the proposed commit message and wait
