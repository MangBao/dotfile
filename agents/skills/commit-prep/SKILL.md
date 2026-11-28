---
name: commit-prep
description: Use when the user asks to prepare, review or write a commit. Checks staged changes for secrets and proposes a commit message without committing.
---

# Commit prep

1. Run `git status --short` and `git diff --staged --stat`.
   If nothing is staged, list the changed files and ask which to stage.
   Never stage `.env*` files (except `.env.example`), keys or credential files.
2. Review `git diff --staged` and flag anything that looks like a secret
   (API keys, tokens, passwords, private keys, connection strings).
   If `gitleaks` is installed, also run: `gitleaks git --pre-commit --staged --redact --no-banner`.
3. Propose a Conventional Commit message: `type(scope): subject` (max 72 chars),
   then up to 3 short bullets explaining why.
4. Stop there. Do not run `git commit` or `git push`; the user does that themselves.
