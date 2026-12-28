# dotfiles — môi trường Claude Code (Windows, macOS, Linux)

Phần dùng chung (config Claude Code, plugins, agent guard, init/gỡ project) viết bằng Node (`*.mjs`),
chạy giống nhau trên mọi OS. Chỉ phần cài app là riêng: `install.ps1` (Windows), `install.sh` (macOS / Linux).
Cần Node.js 18+ (script cài app sẽ cài nếu chưa có).

## Một lệnh, một file `.env`

Mọi việc chạy từ thư mục này bằng `.\dot <lệnh>` (Git Bash, macOS, Linux: `node dot.mjs <lệnh>`). `.\dot` không kèm gì thì in danh sách lệnh.

| Lệnh | Việc |
|---|---|
| `.\dot env` | Tạo `.env` ở gốc repo, hoặc gom `.env` cũ về đó; xem mục nào còn trống |
| `.\dot rules` | Cài rules, skills, guard `light` cho các tài khoản trong `CLAUDE_ACCOUNTS` |
| `.\dot mcp --account team --only gdrive` | Cài MCP cho một tài khoản |
| `.\dot google-login team gdrive` | Đăng nhập lại Google |
| `.\dot share-history` | Các tài khoản dùng chung một lịch sử chat (xem mục Nhiều tài khoản Claude) |
| `.\dot telegram start` (`stop`, `restart`, `status`, `log`) | Cầu nối Telegram chạy ẩn |
| `.\dot test` | Chạy toàn bộ test |

`.env` là file cấu hình và secret duy nhất, Git bỏ qua; mẫu là `.env.example`. Các script `*.mjs` bên dưới vẫn chạy trực tiếp được như cũ.

## Bật / tắt phần giới hạn AI

Mặc định installer **không** cài phần giới hạn agent. Chọn mức bằng `--policy` (PowerShell: `-Policy light`):

| Thành phần | Mặc định | `--policy light` | `--policy full` (`--with-policy`) |
|---|---|---|---|
| Rules chung, skills, plugin thường, MCP | Có | Có | Có |
| Chặn `rm -rf` (và lệnh tương đương trên Windows), `git reset --hard`, `DROP` / `TRUNCATE`, `artisan migrate:fresh`, `migrate:refresh`, `migrate:reset`, `db:wipe` | Không | Có | Có |
| Hỏi bạn trước khi MCP tạo, sửa, xóa, gửi (Google, Backlog, Postman, Notion). Đọc thì không hỏi | Không | Có | Có |
| Chặn commit, push, `gh pr merge`, `git clean -f`, đọc `.env`, MCP xóa / gửi, sửa rules | Không | Không | Có |
| `permissions`, plugin `cc-safety-net`, `security-guidance`, rule bảo mật | Không | Không | Có |
| `init-project --with-policy`: guard, `.agentignore`, pre-commit, CI quét secret | Không | Không có mức này | Có |

Chạy lại mà không có cờ thì phần đã cài trước đó **vẫn giữ nguyên**. Muốn tắt hẳn: `node uninstall.mjs`.

## Nhiều tài khoản Claude

Script tự cài vào mọi thư mục `~/.claude-<tên>` đang dùng, và `~/.claude` nếu có. Chỉ định thư mục: `--claude-dir <dir>` (lặp lại được).
`settings.json` có sẵn được giữ: script chỉ thêm giá trị còn thiếu. `CLAUDE.md` được thay bằng bản trong repo (bản cũ có backup).

Mở VS Code bằng `code-me`, `code-team` thì Claude dùng `~/.claude-me`, `~/.claude-team`. Mở kiểu thường (Start, taskbar, file `.code-workspace`) thì dùng `~/.claude`,
trừ khi đã đặt tài khoản mặc định. Đặt `claude-me` làm mặc định trên Windows, chạy một lần rồi thoát hẳn VS Code và mở lại:

```powershell
[Environment]::SetEnvironmentVariable('CLAUDE_CONFIG_DIR', "$HOME\.claude-me", 'User')    # bỏ mặc định: thay "$HOME\.claude-me" bằng $null
```

`code-team` vẫn chọn đúng claude-team. Xem cửa sổ đang dùng tài khoản nào: gõ `$env:CLAUDE_CONFIG_DIR` trong terminal của nó.

`.\dot rules` chỉ cài cho tài khoản trong `CLAUDE_ACCOUNTS`, **không** gồm `~/.claude`: ở đó có thể thiếu rules và `attribution`, nên commit và PR vẫn bị gắn Claude.
Cài cho nó: `node install.mjs --claude-dir ~/.claude --skip-mcp`.

### Dùng chung lịch sử chat

Mặc định mỗi tài khoản có lịch sử riêng ở `<thư mục Claude>/projects`. Để mở chat của tài khoản này bằng tài khoản kia, đóng VS Code và mọi phiên Claude Code, rồi:

```powershell
.\dot share-history --dry-run    # xem trước
.\dot share-history
```

Lệnh gộp chat của các tài khoản vào `~/.claude/projects`, rồi thay `projects` của từng tài khoản bằng liên kết (junction) tới đó. Đăng nhập, settings, plugin, MCP vẫn riêng.
Không xóa gì: bản gốc còn ở `projects-backup-<thời gian>`. Chạy lại nhiều lần không sao.

- Không mở cùng một chat ở hai tài khoản cùng lúc: hai bên ghi đè lên cùng một file.
- Không xóa `~/.claude`: lịch sử chung nằm ở đó.
- Memory theo dự án cũng thành chung. File trùng tên thì giữ bản mới hơn.
- Dữ liệu rewind vẫn riêng, nên chat của tài khoản kia có thể không quay lại được code ở các mốc cũ.
- Nhắn tiếp một chat thì nội dung chat đó được gửi qua tài khoản đang dùng.
- Claude Code tự xóa chat cũ quá 30 ngày. Muốn giữ lâu hơn, đặt `"cleanupPeriodDays": 365` trong `settings.json` của **mọi** thư mục, kể cả `~/.claude`: mức ngắn nhất áp dụng cho tất cả.
- Bỏ dùng chung: `cmd /c rmdir "%USERPROFILE%\.claude-me\projects"` (chỉ gỡ liên kết), rồi đổi tên bản backup về `projects`. Chat tạo sau khi gộp chỉ có ở `~/.claude/projects`. Không dùng `Remove-Item -Recurse` trên liên kết.

## Không làm bẩn repo dự án

`install.mjs` chỉ ghi vào máy, không đụng tới repo dự án. Nó thêm `task_plan.md`, `findings.md`, `progress.md`, `.planning/`,
`graphify-out/`, `CLAUDE.local.md` vào file ignore toàn máy của Git, để file do agent tạo không hiện trong `git status`.
Uninstall không gỡ các dòng này. Chỉ `init-project.mjs` ghi vào repo: không chạy nếu muốn mọi thứ ở local.

## MCP và xem video

- `node install-mcp.mjs`: Gmail, Google Drive, Docs, Sheets, Slides, Calendar, Postman, Backlog cho Claude Code, Cursor, Antigravity. Xem `agents/mcp/README.md`.
- Skill `gemini-video`: xem video. Video ngắn hoặc cần đọc số thì cắt ảnh trên máy bằng ffmpeg; video dài hoặc có tiếng thì nhờ Gemini (cần `GEMINI_API_KEY` trong `.env`).

## Điều khiển Claude từ xa qua Telegram

`agents/telegram`: giao việc cho claude-me hoặc claude-team từ điện thoại, trả lời câu hỏi và xin quyền bằng nút bấm. Cài riêng, xem `agents/telegram/README.md`.

## Dev tự test UI trước khi bàn giao

Skill `ui-evidence`: AI lập test case theo expect của task, chạy bằng Playwright, chỉ chụp ảnh khi expect đã đúng, rồi xuất báo cáo.
Case và evidence nằm ở `~/ui-evidence/<project>/<task>/`, ngoài repo. Lần đầu cần `node evidence.mjs setup` (AI sẽ nhắc).

## Máy hiện tại (đã setup xong): chụp config vào repo

```sh
cd <thư mục repo>
node export.mjs [--force] [--claude-dir <dir>]
```

Script sẽ copy `settings.json` (của thư mục Claude đầu tiên đang dùng, hoặc `--claude-dir`), hooks, danh sách marketplace plugin vào repo
(trên Windows thêm PowerShell profile và theme Oh My Posh). Đường dẫn home được thay bằng token
`{{HOME}}`, nên dùng được trên máy có username khác.
`claude/CLAUDE.md` trong repo là bản gốc: export không ghi đè trừ khi chạy với `--force`.

Đọc lại `claude/settings.json` trước khi commit. Script sẽ dừng nếu thấy thứ giống secret.

## Máy mới

Windows (PowerShell):

```powershell
git clone <repo-private-cua-ban> D:\fumirai-dev\dotfiles
cd D:\fumirai-dev\dotfiles
powershell -ExecutionPolicy Bypass -File .\install.ps1 [-SkipApps] [-SkipPlugins] [-SkipProfile] [-SkipAgents] [-SkipMcp] [-Policy light|full]
```

macOS / Linux (cần Homebrew trên macOS; Linux hỗ trợ sẵn apt, distro khác tự cài app rồi dùng `--skip-apps`):

```sh
git clone <repo-private-cua-ban> ~/dotfiles
cd ~/dotfiles
bash install.sh [--skip-apps] [--skip-plugins] [--skip-agents] [--skip-mcp] [--policy=light|full]
```

Đã có sẵn app thì chỉ cần phần dùng chung: `node install.mjs [--skip-plugins] [--skip-agents] [--skip-mcp] [--policy light|full]`.

Sau đó đóng và mở lại terminal, chạy `claude` để đăng nhập, rồi `/doctor`.
Nếu có bước nào lỗi, cuối output sẽ có mục "Needs manual follow-up".
Script chạy lại bao nhiêu lần cũng được: bước nào đã xong thì bỏ qua.
File cũ bị thay được backup vào `<thư mục Claude>/backup-<thời gian>/`.

## Script cài những gì

| Bước | Windows (`install.ps1`) | macOS / Linux (`install.sh`) |
|---|---|---|
| Apps | winget: Git (machine scope, có Git Bash), uv, Node LTS, Gitleaks, GitHub CLI, ffmpeg, Oh My Posh | brew / apt: git, node, uv, gitleaks, gh, ffmpeg |
| PATH | Tự dò `Git\bin` và thêm vào PATH (cho `sh` trong hook) | — |
| Python | `uv python install 3.12`, `graphifyy[mcp,pdf,sql]` | như Windows |
| Claude Code | Native installer | Native installer |
| Profile | PowerShell profile + theme Oh My Posh | — |
| Config (`install.mjs`) | `CLAUDE.md`, `settings.json`, hooks | như Windows (không có `CLAUDE_CODE_GIT_BASH_PATH`) |
| Plugins (`install.mjs`) | Add marketplace + install các plugin đang bật | như Windows |

## Agent policy cho mọi IDE (Claude Code, Cursor, Antigravity)

`install.mjs` gọi `install-agents.mjs` (bỏ qua bằng `--skip-agents`). Script này copy rules và team skills cho
Claude Code, Cursor, Antigravity. Với `--policy light` hoặc `full`, nó cài thêm guard vào `~/.agent-guard/` và hook. Có thể chạy riêng:

```sh
node install-agents.mjs [--policy light|full]
```

Áp dụng cho một repo, để mọi người clone về đều có (`AGENTS.md`, skills; thêm guard, hook, git hook, CI nếu có `--with-policy`):

```sh
node init-project.mjs --path <repo> [--graphify] [--with-policy]
```

Trên macOS / Linux, git chỉ chạy hook có quyền thực thi. Khi commit `.githooks/pre-commit` từ Windows,
dùng `git add --chmod=+x .githooks/pre-commit` (script sẽ nhắc nếu thiếu).

Gỡ (global + các repo đã `init-project`): mọi thứ bảo vệ, hạn chế hoặc ra lệnh cho agent, gồm agent-guard + hook của nó (Claude Code, Cursor, Antigravity),
`permissions` installer đặt trong `~/.claude/settings.json`, rules (`CLAUDE.md`, `GEMINI.md`, `AGENTS.md`), skills của team, plugin `cc-safety-net` và `security-guidance`, và trong project: git hook, workflow secret-scan, các file ignore.
`CLAUDE.md` trong thư mục Claude luôn bị xóa hẳn. MCP không bị đụng tới: gỡ bằng `node install-mcp.mjs --remove`. File khác có bản gốc trước khi cài thì được trả về bản gốc; nội dung bạn hoặc tool khác viết thêm vào file rules được giữ. Rules/skills đã bị sửa ngay trong phần của bộ cài thì script chỉ nhắc xóa tay.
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
