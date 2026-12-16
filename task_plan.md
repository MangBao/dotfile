# Task: cross-platform dotfiles (Windows + macOS + Linux)

Goal: shared logic in Node (.mjs), thin OS bootstraps for apps only.

1. lib/dotfiles.mjs: HOME, render tokens, which/run, read/write, JSONC parse
2. install.mjs: Claude settings, CLAUDE.md, hooks, plugins, then install-agents.mjs
3. install-agents.mjs: port of install-agents.ps1
4. init-project.mjs: port of init-project.ps1 (+ exec bit for pre-commit)
5. uninstall.mjs: port of uninstall.ps1 + strip-guard.mjs (--dry-run)
6. export.mjs: port of export.ps1 (PS profile part only on Windows)
7. install.ps1: keep apps/PATH/uv/Claude CLI/profile, then `node install.mjs`
8. install.sh: brew/apt + uv + Claude CLI, then `node install.mjs`
9. Delete old .ps1 (install-agents, init-project, uninstall, export), strip-guard.mjs
10. Update README.md, agents/README.md, templates mentioning .ps1
11. Test with a fake HOME (USERPROFILE) on Windows; bash -n install.sh

Non-Windows: no CLAUDE_CODE_GIT_BASH_PATH; no shell profile / Oh My Posh.
