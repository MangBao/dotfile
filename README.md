<div align="center">

<img src="assets/hero.svg" alt="dotfiles: môi trường Claude Code trong một lệnh, cho Windows, macOS, Linux" width="100%">

<br>

[![License](https://img.shields.io/github/license/MangBao/dotfile?style=flat-square&color=a78bfa)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/MangBao/dotfile?style=flat-square&color=f4a27a)](https://github.com/MangBao/dotfile/commits/master)
[![Commit activity](https://img.shields.io/github/commit-activity/m/MangBao/dotfile?style=flat-square&color=60a5fa)](https://github.com/MangBao/dotfile/graphs/commit-activity)
[![Top language](https://img.shields.io/github/languages/top/MangBao/dotfile?style=flat-square&logo=javascript&logoColor=white)](https://github.com/MangBao/dotfile)
[![Code size](https://img.shields.io/github/languages/code-size/MangBao/dotfile?style=flat-square&color=34d399)](https://github.com/MangBao/dotfile)
![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-5fa04e?style=flat-square&logo=nodedotjs&logoColor=white)

<img src="https://skillicons.dev/icons?i=nodejs,powershell,bash,git,github,vscode" alt="Node.js, PowerShell, Bash, Git, GitHub, VS Code" height="40">

**[🚀 Bắt đầu](#start)** · **[🧰 Lệnh](#commands)** · **[🛡️ Guard](#policy)** · **[👥 Nhiều tài khoản](#accounts)** · **[🔌 MCP](#mcp)** · **[📱 Telegram](#telegram)** · **[🧹 Gỡ cài đặt](#uninstall)**

</div>

---

Một repo để dựng và đồng bộ môi trường làm việc với AI agent: cấu hình **Claude Code**, rules và skills dùng chung cho **Claude Code, Cursor, Antigravity**, guard chặn lệnh nguy hiểm, MCP, và điều khiển Claude từ điện thoại.

Phần dùng chung viết bằng Node (`*.mjs`), chạy giống nhau trên mọi OS. Chỉ phần cài app là riêng: `install.ps1` (Windows), `install.sh` (macOS / Linux).

## ✨ Có gì bên trong

| | Tính năng | Tóm tắt |
|:-:|---|---|
| 🧰 | [**Một lệnh, một `.env`**](#commands) | Mọi việc chạy qua `dot`, mọi secret nằm ở một file mà Git bỏ qua |
| 👥 | [**Nhiều tài khoản Claude**](#accounts) | Cài cho từng `~/.claude-<tên>`, có thể dùng chung lịch sử chat |
| 🛡️ | [**Guard theo mức**](#policy) | `off`, `light`, `full`: chặn lệnh phá hủy, hỏi trước khi MCP ghi dữ liệu |
| 🔌 | [**MCP dùng chung**](#mcp) | Google Workspace, Postman, Backlog cho cả ba công cụ |
| 📱 | [**Telegram**](#telegram) | Giao việc, trả lời câu hỏi, duyệt quyền bằng nút bấm |
| 🧪 | [**Skills**](#skills) | Tự test UI có bằng chứng, xem video, chuẩn bị commit, viết mô tả PR |

### 📊 Số liệu trực tiếp

Các badge này tự tính từ file trên nhánh `master` mỗi khi được tải, không phải sửa tay.

![Guard light](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FMangBao%2Fdotfile%2Fmaster%2Fagents%2Fguard%2Fpolicy.light.json&query=%24.blockedCommands.length&label=Guard%20light&suffix=%20rule%20l%E1%BB%87nh&color=fbbf24&style=for-the-badge)
![Guard full](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FMangBao%2Fdotfile%2Fmaster%2Fagents%2Fguard%2Fpolicy.json&query=%24.blockedCommands.length&label=Guard%20full&suffix=%20rule%20l%E1%BB%87nh&color=f87171&style=for-the-badge)
![Skills](https://img.shields.io/github/directory-file-count/MangBao/dotfile/agents/skills?type=dir&label=Skills&color=a78bfa&style=for-the-badge)
![Claude Agent SDK](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FMangBao%2Fdotfile%2Fmaster%2Fagents%2Ftelegram%2Fpackage.json&query=%24.dependencies%5B%27%40anthropic-ai%2Fclaude-agent-sdk%27%5D&label=Agent%20SDK&color=f4a27a&style=for-the-badge)

![MCP servers](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FMangBao%2Fdotfile%2Fmaster%2Fagents%2Fmcp%2Fservers.json&query=%24.*~&label=MCP&color=60a5fa&style=for-the-badge)

## 🗺️ Cách hoạt động

<img src="assets/architecture.svg" alt="Rules, skills, guard, MCP và .env đi qua dot, vào Cursor, Antigravity và Claude Code. Claude Code nối với điện thoại qua cầu nối Telegram." width="100%">

<a id="start"></a>

## 🚀 Bắt đầu nhanh

> [!NOTE]
> Cần Node.js 18+ (script cài app sẽ cài nếu chưa có). macOS cần Homebrew. Linux hỗ trợ sẵn apt; distro khác tự cài app rồi thêm `--skip-apps`.

**🪟 Windows** (PowerShell)

```powershell
git clone https://github.com/MangBao/dotfile.git dotfiles
cd dotfiles
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Policy light
```

**🍎 macOS / 🐧 Linux**

```sh
git clone https://github.com/MangBao/dotfile.git dotfiles
cd dotfiles
bash install.sh --policy=light
```

Sau đó đóng và mở lại terminal, chạy `claude` để đăng nhập, rồi `/doctor`.

- Bỏ `-Policy light` / `--policy=light` nếu không muốn cài [guard](#policy).
- Bước nào lỗi thì cuối output có mục "Needs manual follow-up".
- Chạy lại bao nhiêu lần cũng được: bước nào đã xong thì bỏ qua.
- File cũ bị thay được backup vào `<thư mục Claude>/backup-<thời gian>/`.

<details>
<summary><b>⚙️ Tất cả tùy chọn cài đặt</b></summary>

<br>

| Windows (`install.ps1`) | macOS / Linux (`install.sh`) | Đã có sẵn app (`node install.mjs`) | Tác dụng |
|---|---|---|---|
| `-SkipApps` | `--skip-apps` | — | Không cài app |
| `-SkipPlugins` | `--skip-plugins` | `--skip-plugins` | Không cài plugin Claude Code |
| `-SkipProfile` | — | — | Không đụng PowerShell profile |
| `-SkipAgents` | `--skip-agents` | `--skip-agents` | Không cài rules và skills cho các IDE |
| `-SkipMcp` | `--skip-mcp` | `--skip-mcp` | Không cài MCP |
| `-Policy light\|full` | `--policy=light\|full` | `--policy light\|full` | Mức [guard](#policy) |

</details>

<details>
<summary><b>📦 Script cài những gì</b></summary>

<br>

| Bước | Windows (`install.ps1`) | macOS / Linux (`install.sh`) |
|---|---|---|
| Apps | winget: Git (machine scope, có Git Bash), uv, Node LTS, Gitleaks, GitHub CLI, ffmpeg, Oh My Posh | brew / apt: git, node, uv, gitleaks, gh, ffmpeg |
| PATH | Tự dò `Git\bin` và thêm vào PATH (cho `sh` trong hook) | — |
| Python | `uv python install 3.12`, `graphifyy[mcp,pdf,sql]` | như Windows |
| Claude Code | Native installer | Native installer |
| Profile | PowerShell profile + theme Oh My Posh | — |
| Config (`install.mjs`) | `CLAUDE.md`, `settings.json`, hooks | như Windows (không có `CLAUDE_CODE_GIT_BASH_PATH`) |
| Plugins (`install.mjs`) | Add marketplace + install các plugin đang bật | như Windows |

</details>

<a id="commands"></a>

## 🧰 Một lệnh, một file `.env`

Mọi việc chạy từ thư mục này bằng `.\dot <lệnh>`. Trên Git Bash, macOS, Linux: `node dot.mjs <lệnh>`. Chạy `.\dot` không kèm gì để xem toàn bộ lệnh.

| Lệnh | Việc |
|---|---|
| `.\dot env` | Tạo `.env` ở gốc repo, hoặc gom `.env` cũ về đó; xem mục nào còn trống |
| `.\dot rules` | Cài rules, skills, guard `light` cho các tài khoản trong `CLAUDE_ACCOUNTS` |
| `.\dot mcp --account team --only gdrive` | Cài MCP cho một tài khoản |
| `.\dot google-login team gdrive` | Đăng nhập lại Google |
| `.\dot share-history` | Các tài khoản [dùng chung một lịch sử chat](#history) |
| `.\dot telegram start` (`stop`, `restart`, `status`, `log`) | Cầu nối Telegram chạy ẩn |
| `.\dot test` | Chạy toàn bộ test |

`.env` là file cấu hình và secret duy nhất, Git bỏ qua; mẫu là [`.env.example`](.env.example). Các script `*.mjs` vẫn chạy trực tiếp được.

<a id="policy"></a>

## 🛡️ Guard: bật / tắt phần giới hạn AI

<img src="assets/guard.svg" alt="Guard chặn rm -rf, hỏi bạn trước khi MCP ghi dữ liệu, và cho git status đi qua" width="100%">

Mặc định installer **không** cài phần này. Chọn mức bằng `--policy` (PowerShell: `-Policy light`):

| Thành phần | Mặc định | `light` | `full` (`--with-policy`) |
|---|:-:|:-:|:-:|
| Rules chung, skills, plugin thường, MCP | ✅ | ✅ | ✅ |
| Chặn `rm -rf` (và lệnh tương đương trên Windows), `git reset --hard`, `DROP` / `TRUNCATE`, `artisan migrate:fresh`, `migrate:refresh`, `migrate:reset`, `db:wipe` | ➖ | ✅ | ✅ |
| Hỏi bạn trước khi MCP tạo, sửa, xóa, gửi (Google, Backlog, Postman, Notion). Đọc thì không hỏi | ➖ | ✅ | ✅ |
| Chặn commit, push, `gh pr merge`, `git clean -f`, đọc `.env`, MCP xóa / gửi, sửa rules | ➖ | ➖ | ✅ |
| `permissions`, plugin `cc-safety-net`, `security-guidance`, rule bảo mật | ➖ | ➖ | ✅ |
| `init-project --with-policy`: guard, `.agentignore`, pre-commit, CI quét secret | ➖ | Không có mức này | ✅ |

> [!IMPORTANT]
> Chạy lại mà không có cờ thì phần đã cài trước đó **vẫn giữ nguyên**. Muốn tắt hẳn: [`node uninstall.mjs`](#uninstall).

### Cài riêng cho máy hoặc cho một repo

`install.mjs` gọi `install-agents.mjs` để copy rules và team skills cho Claude Code, Cursor, Antigravity. Với `light` hoặc `full`, nó cài thêm guard vào `~/.agent-guard/` và hook.

```sh
# Chỉ phần rules, skills, guard trên máy này
node install-agents.mjs [--policy light|full]

# Áp dụng cho một repo, để mọi người clone về đều có
node init-project.mjs --path <repo> [--graphify] [--with-policy]
```

`init-project.mjs` thêm `AGENTS.md` và skills; có `--with-policy` thì thêm guard, hook, git hook, CI.
Trên macOS / Linux, git chỉ chạy hook có quyền thực thi. Khi commit `.githooks/pre-commit` từ Windows, dùng `git add --chmod=+x .githooks/pre-commit` (script sẽ nhắc nếu thiếu).

📖 Chi tiết, giới hạn và các bước phải làm tay cho Antigravity: [`agents/README.md`](agents/README.md)

<a id="accounts"></a>

## 👥 Nhiều tài khoản Claude

Script tự cài vào mọi thư mục `~/.claude-<tên>` đang dùng, và `~/.claude` nếu có. Chỉ định thư mục: `--claude-dir <dir>` (lặp lại được).
`settings.json` có sẵn được giữ, script chỉ thêm giá trị còn thiếu. `CLAUDE.md` được thay bằng bản trong repo (bản cũ có backup).

| Mở VS Code bằng | Claude dùng |
|---|---|
| `code-me` | `~/.claude-me` |
| `code-team` | `~/.claude-team` |
| Start, taskbar, file `.code-workspace` | `~/.claude`, trừ khi đã đặt tài khoản mặc định |

Xem cửa sổ đang dùng tài khoản nào: gõ `$env:CLAUDE_CONFIG_DIR` trong terminal của nó.

<details>
<summary><b>📌 Đặt tài khoản mặc định trên Windows</b></summary>

<br>

Chạy một lần, thoát hẳn VS Code rồi mở lại. `code-team` vẫn chọn đúng claude-team.

```powershell
[Environment]::SetEnvironmentVariable('CLAUDE_CONFIG_DIR', "$HOME\.claude-me", 'User')    # bỏ mặc định: thay "$HOME\.claude-me" bằng $null
```

</details>

> [!WARNING]
> `.\dot rules` chỉ cài cho tài khoản trong `CLAUDE_ACCOUNTS`, **không** gồm `~/.claude`: ở đó có thể thiếu rules và `attribution`, nên commit và PR vẫn bị gắn Claude.
> Cài cho nó: `node install.mjs --claude-dir ~/.claude --skip-mcp`.

<a id="history"></a>

### 💬 Dùng chung lịch sử chat

Mặc định mỗi tài khoản có lịch sử riêng ở `<thư mục Claude>/projects`. Để mở chat của tài khoản này bằng tài khoản kia, đóng VS Code và mọi phiên Claude Code, rồi:

```powershell
.\dot share-history --dry-run    # xem trước
.\dot share-history
```

Lệnh gộp chat của các tài khoản vào `~/.claude/projects`, rồi thay `projects` của từng tài khoản bằng liên kết (junction) tới đó. Đăng nhập, settings, plugin, MCP vẫn riêng.
Không xóa gì: bản gốc còn ở `projects-backup-<thời gian>`. Chạy lại nhiều lần không sao.

> [!CAUTION]
> - Không mở cùng một chat ở hai tài khoản cùng lúc: hai bên ghi đè lên cùng một file.
> - Không xóa `~/.claude`: lịch sử chung nằm ở đó.
> - Không dùng `Remove-Item -Recurse` trên liên kết.

<details>
<summary><b>🔎 Cần biết thêm, và cách bỏ dùng chung</b></summary>

<br>

- Memory theo dự án cũng thành chung. File trùng tên thì giữ bản mới hơn.
- Dữ liệu rewind vẫn riêng, nên chat của tài khoản kia có thể không quay lại được code ở các mốc cũ.
- Nhắn tiếp một chat thì nội dung chat đó được gửi qua tài khoản đang dùng.
- Claude Code tự xóa chat cũ quá 30 ngày. Muốn giữ lâu hơn, đặt `"cleanupPeriodDays": 365` trong `settings.json` của **mọi** thư mục, kể cả `~/.claude`: mức ngắn nhất áp dụng cho tất cả.
- Bỏ dùng chung: `cmd /c rmdir "%USERPROFILE%\.claude-me\projects"` (chỉ gỡ liên kết), rồi đổi tên bản backup về `projects`. Chat tạo sau khi gộp chỉ có ở `~/.claude/projects`.

</details>

<a id="mcp"></a>

## 🔌 MCP dùng chung

`node install-mcp.mjs` cài Gmail, Google Drive, Docs, Sheets, Slides, Calendar, Postman, Backlog cho Claude Code, Cursor, Antigravity.

📖 Tạo OAuth client của Google, các cờ và nơi lưu secret: [`agents/mcp/README.md`](agents/mcp/README.md)

<a id="telegram"></a>

## 📱 Điều khiển Claude từ xa qua Telegram

Giao việc cho claude-me hoặc claude-team từ điện thoại, trả lời câu hỏi và duyệt quyền bằng nút bấm.

<img src="assets/telegram.svg" alt="Giao việc từ điện thoại, Claude ở máy hỏi lại và xin quyền bằng nút bấm trên Telegram, rồi gửi kết quả" width="100%">

📖 Cài riêng, cách dùng và lưu ý an toàn: [`agents/telegram/README.md`](agents/telegram/README.md)

<a id="skills"></a>

## 🧪 Skills

| Skill | Dùng khi |
|---|---|
| [`ui-evidence`](agents/skills/ui-evidence/SKILL.md) | Dev tự test UI trước khi bàn giao: AI lập test case theo expect của task, chạy bằng Playwright, chỉ chụp ảnh khi expect đã đúng, rồi xuất báo cáo |
| [`gemini-video`](agents/skills/gemini-video/SKILL.md) | Xem video. Ngắn hoặc cần đọc số: cắt ảnh trên máy bằng ffmpeg. Dài hoặc có tiếng: nhờ Gemini (cần `GEMINI_API_KEY` trong `.env`) |
| [`commit-prep`](agents/skills/commit-prep/SKILL.md) | Kiểm tra secret trong phần staged và đề xuất commit message |
| [`pr-description`](agents/skills/pr-description/SKILL.md) | Viết mô tả PR, theo template của repo nếu có |

Case và evidence của `ui-evidence` nằm ở `~/ui-evidence/<project>/<task>/`, ngoài repo. Lần đầu cần `node evidence.mjs setup` (AI sẽ nhắc).

## 🔄 Chụp config của máy đang dùng vào repo

```sh
node export.mjs [--force] [--claude-dir <dir>]
```

Script copy `settings.json` (của thư mục Claude đầu tiên đang dùng, hoặc `--claude-dir`), hooks, danh sách marketplace plugin vào repo; trên Windows thêm PowerShell profile và theme Oh My Posh.
Đường dẫn home được thay bằng token `{{HOME}}`, nên dùng được trên máy có username khác.
`claude/CLAUDE.md` trong repo là bản gốc: export không ghi đè trừ khi chạy với `--force`.

> [!WARNING]
> Đọc lại `claude/settings.json` trước khi commit. Script sẽ dừng nếu thấy thứ giống secret, nhưng không thay được việc tự xem lại.
> Không bao giờ commit `.credentials.json`, `settings.local.json`, `.env*` (đã có trong `.gitignore`, trừ `.env.example`).

<details>
<summary><b>🌿 Không làm bẩn repo dự án</b></summary>

<br>

`install.mjs` chỉ ghi vào máy, không đụng tới repo dự án. Nó thêm `task_plan.md`, `findings.md`, `progress.md`, `.planning/`, `graphify-out/`, `CLAUDE.local.md` vào file ignore toàn máy của Git, để file do agent tạo không hiện trong `git status`.
Uninstall không gỡ các dòng này. Chỉ `init-project.mjs` ghi vào repo: không chạy nếu muốn mọi thứ ở local.

</details>

<details>
<summary><b>🕸️ Dùng graphify cho một project</b></summary>

<br>

Copy nội dung `templates/project-CLAUDE.md` vào `CLAUDE.md` ở gốc project, rồi:

```sh
graphify extract . --code-only
graphify cluster-only . --no-label
```

</details>

<a id="uninstall"></a>

## 🧹 Gỡ cài đặt

Chạy `--dry-run` trước để xem:

```sh
node uninstall.mjs --dry-run
node uninstall.mjs [--project <repo1> --project <repo2>] [--skip-global]
```

| 🗑️ Gỡ | 📌 Giữ lại |
|---|---|
| Guard và hook của nó (Claude Code, Cursor, Antigravity) | Apps (git, node, uv, graphify, Oh My Posh), PATH |
| `permissions` do installer đặt trong `settings.json` | `statusLine`, `env`, `theme`, `model` |
| Rules (`CLAUDE.md`, `GEMINI.md`, `AGENTS.md`), skills của team | Skills riêng của project |
| Plugin `cc-safety-net`, `security-guidance` | Các Claude plugin khác |
| Trong project: git hook, workflow secret-scan, các file ignore | PowerShell profile và theme |
| | MCP: gỡ riêng bằng `node install-mcp.mjs --remove` |

Mọi file bị sửa hoặc xóa được copy trước vào `~/.dotfiles-uninstall-<stamp>/`.

<details>
<summary><b>🔎 Script xử lý từng loại file thế nào</b></summary>

<br>

- `CLAUDE.md` trong thư mục Claude luôn bị xóa hẳn.
- File khác có bản gốc trước khi cài thì được trả về bản gốc. Nội dung bạn hoặc tool khác viết thêm vào file rules được giữ.
- Rules, skills đã bị sửa ngay trong phần của bộ cài thì script chỉ nhắc xóa tay.
- File JSON được sửa theo từng key: thay đổi của bạn sau khi cài vẫn giữ.
- Guard chỉ bị xóa khi không còn hook nào trỏ tới nó.

</details>

---

<div align="center">

<a href="https://github.com/MangBao/dotfile/graphs/contributors"><img src="https://contrib.rocks/image?repo=MangBao/dotfile" alt="Những người đóng góp" height="48"></a>

Phát hành theo giấy phép [MIT](LICENSE)

</div>
