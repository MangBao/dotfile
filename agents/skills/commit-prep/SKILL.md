---
name: commit-prep
description: Use when the user asks to prepare, review or write a commit. Checks staged changes for secrets and proposes a commit message; commits only if the user asked for it.
---

# Commit prep

1. Run `git status --short` and `git diff --staged --stat`.
   If nothing is staged: stage the files of the current task by name when the user asked for the commit, else list the changes and ask.
   Leave unrelated changes alone and mention them.
   Never stage `.env*` files (except `.env.example`), keys or credential files.
2. Review `git diff --staged` and flag anything that looks like a secret
   (API keys, tokens, passwords, private keys, connection strings).
   If `gitleaks` is installed, also run: `gitleaks git --pre-commit --staged --redact --no-banner`.
3. Propose a Conventional Commit message on one line: `type(scope): subject` (max 72 chars).
   No body, no bullets, no AI attribution (`Generated with ...`, `Co-Authored-By`). Follow the language of the
   recent commits in `git log --oneline -10`. If the staged changes are unrelated, suggest splitting the commit.
4. The user asked to commit, push or open a PR in this task: do exactly those steps now, without asking again.
   Not asked: stop here, the user commits. A secret was found: always stop.
