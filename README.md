# dotfiles — môi trường Claude Code (Windows, macOS, Linux)

Phần dùng chung (config Claude Code, plugins, agent guard, init/gỡ project) viết bằng Node (`*.mjs`),
chạy giống nhau trên mọi OS. Chỉ phần cài app là riêng: `install.ps1` (Windows), `install.sh` (macOS / Linux).
Cần Node.js 18+ (script cài app sẽ cài nếu chưa có).

## Máy hiện tại (đã setup xong): chụp config vào repo

```sh
cd <thư mục repo>
node export.mjs [--force]
```

Script sẽ copy `~/.claude/settings.json`, hooks, danh sách marketplace plugin vào repo
(trên Windows thêm PowerShell profile và theme Oh My Posh). Đường dẫn home được thay bằng token
`{{HOME}}`, nên dùng được trên máy có username khác.
`claude/CLAUDE.md` trong repo là bản gốc: export không ghi đè trừ khi chạy với `--force`.

Đọc lại `claude/settings.json` trước khi commit. Script sẽ dừng nếu thấy thứ giống secret.

## Máy mới

Windows (PowerShell):

```powershell
git clone <repo-private-cua-ban> D:\fumirai-dev\dotfiles
cd D:\fumirai-dev\dotfiles
powershell -ExecutionPolicy Bypass -File .\install.ps1 [-SkipApps] [-SkipPlugins] [-SkipProfile] [-SkipAgents]
```

macOS / Linux (cần Homebrew trên macOS; Linux hỗ trợ sẵn apt, distro khác tự cài app rồi dùng `--skip-apps`):

```sh
git clone <repo-private-cua-ban> ~/dotfiles
cd ~/dotfiles
bash install.sh [--skip-apps] [--skip-plugins] [--skip-agents]
```

Đã có sẵn app thì chỉ cần phần dùng chung: `node install.mjs [--skip-plugins] [--skip-agents]`.

Sau đó đóng và mở lại terminal, chạy `claude` để đăng nhập, rồi `/doctor`.
Nếu có bước nào lỗi, cuối output sẽ có mục "Needs manual follow-up".
Script chạy lại bao nhiêu lần cũng được: bước nào đã xong thì bỏ qua.
File cũ bị thay được backup vào `~/.claude/backup-<thời gian>/`.

## Script cài những gì

| Bước | Windows (`install.ps1`) | macOS / Linux (`install.sh`) |
|---|---|---|
| Apps | winget: Git (machine scope, có Git Bash), uv, Node LTS, Gitleaks, Oh My Posh | brew / apt: git, node, uv, gitleaks |
| PATH | Tự dò `Git\bin` và thêm vào PATH (cho `sh` trong hook) | — |
| Python | `uv python install 3.12`, `graphifyy[mcp,pdf,sql]` | như Windows |
| Claude Code | Native installer | Native installer |
| Profile | PowerShell profile + theme Oh My Posh | — |
| Config (`install.mjs`) | `CLAUDE.md`, `settings.json`, hooks | như Windows (không có `CLAUDE_CODE_GIT_BASH_PATH`) |
| Plugins (`install.mjs`) | Add marketplace + install các plugin đang bật | như Windows |

## Agent policy cho mọi IDE (Claude Code, Cursor, Antigravity)

`install.mjs` gọi `install-agents.mjs` (bỏ qua bằng `--skip-agents`). Script này cài guard vào `~/.agent-guard/`,
copy rules, team skills và hook cho Cursor, Antigravity. Có thể chạy riêng:

```sh
node install-agents.mjs
```

Áp dụng cho một repo, để mọi người clone về đều có (guard, hook theo từng tool, `AGENTS.md`, git hook, CI):

```sh
node init-project.mjs --path <repo> [--graphify]
```

Trên macOS / Linux, git chỉ chạy hook có quyền thực thi. Khi commit `.githooks/pre-commit` từ Windows,
dùng `git add --chmod=+x .githooks/pre-commit` (script sẽ nhắc nếu thiếu).

Gỡ (global + các repo đã `init-project`): mọi thứ bảo vệ, hạn chế hoặc ra lệnh cho agent, gồm agent-guard + hook của nó (Claude Code, Cursor, Antigravity),
`permissions` installer đặt trong `~/.claude/settings.json`, rules (`CLAUDE.md`, `GEMINI.md`, `AGENTS.md`), skills của team, plugin `cc-safety-net` và `security-guidance`, và trong project: git hook, workflow secret-scan, các file ignore.
`~/.claude/CLAUDE.md` luôn bị xóa hẳn. File khác có bản gốc trước khi cài thì được trả về bản gốc; nội dung bạn hoặc tool khác viết thêm vào file rules được giữ. Rules/skills đã bị sửa ngay trong phần của bộ cài thì script chỉ nhắc xóa tay.
**Giữ lại**: apps (git, node, uv, graphify, Oh My Posh), PATH, PowerShell profile và theme, các Claude plugin khác, `statusLine`/`env`/`theme`/`model`, skills riêng của project.
File JSON được sửa theo từng key (thay đổi của bạn sau khi cài vẫn giữ); guard chỉ bị xóa khi không còn hook nào trỏ tới nó.
Mọi file bị sửa/xóa được copy trước vào `~/.dotfiles-uninstall-<stamp>/`. Chạy `--dry-run` trước để xem:

```sh
node uninstall.mjs [--project <repo1> --project <repo2>] [--skip-global] [--dry-run]
```

Chi tiết, giới hạn và các bước phải làm tay cho Antigravity: xem `agents/README.md`.

## Dùng graphify cho một project

Copy nội dung `templates/project-CLAUDE.md` vào `CLAUDE.md` ở gốc project, rồi:

```sh
graphify extract . --code-only
graphify cluster-only . --no-label
```

## Không bao giờ commit

`.credentials.json`, `settings.local.json`, `.env*` (đã có trong `.gitignore`).
