
## Secrets
- Never read, print, copy or edit `.env*` files, keys or credential files. `.env.example` is fine.
- If a task needs a secret value, ask the user; reference variables by name only.
- A hook (`tools/agent-guard`) enforces this for Claude Code, Cursor and Antigravity. Do not try to work around a block.

## Ignored paths
- Respect `.agentignore` files (gitignore syntax, nested files apply too): never read, list, search, copy or edit matching paths, and do not ask tools to do it indirectly.
- If a task seems to need an ignored path, stop and ask the user.
- Only the user edits `.agentignore`, `.cursorignore` and `.rgignore`.

## Skills
- Project skills live in `.agents/skills/<name>/SKILL.md` (Cursor and Antigravity read them directly; `init-project.ps1` copies them to `.claude/skills/`).

## Project notes
- <!-- Stack, run/test commands, folder layout, conventions specific to this repo -->
