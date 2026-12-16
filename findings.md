# Findings

- Backup layout must stay the same for uninstall of old installs:
  ~/.claude/backup-<stamp>/<leaf>, ~/.agent-guard/backup-<stamp>/<path rel HOME, [\/:] -> _>
- {{GIT_BASH_JSON}} only exists in claude/settings*.json (env.CLAUDE_CODE_GIT_BASH_PATH); drop that key off Windows.
- Live ~/.claude/settings.json can contain // comments (JSONC): parse tolerantly.
- Node >= 18.20 refuses to spawn .cmd without shell: needed for npm-style `claude.cmd`.
- Git hooks need the exec bit on macOS/Linux; files committed from Windows are 100644.
- os.homedir() follows USERPROFILE on Windows, HOME on POSIX -> fake HOME for tests.
- macOS ships bash 3.2: no `${arr[@]}` on empty arrays under `set -u`.
