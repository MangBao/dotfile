
## Secrets
- Never read, print, copy or edit `.env*` files, keys or credential files. `.env.example` is fine.
- If a task needs a secret value, ask the user; reference variables by name only.
- A hook (`tools/agent-guard`) enforces this for Claude Code, Cursor and Antigravity. Do not try to work around a block.

## Skills
- Project skills live in `.agents/skills/<name>/SKILL.md` (Cursor and Antigravity read them directly; `init-project.ps1` copies them to `.claude/skills/`).

## Project notes
- <!-- Stack, run/test commands, folder layout, conventions specific to this repo -->
