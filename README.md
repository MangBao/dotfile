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

**[🚀 Bắt đầu](#start)** · **[🧰 Lệnh](#commands)** · **[🛡️ Guard](#policy)** · **[👥 Nhiều tài khoản](#accounts)** · **[🔌 MCP](#mcp)** · **[📱 Telegram](#telegram)** · **[♻️ Cập nhật](#update)** · **[🧹 Gỡ cài đặt](#uninstall)**

</div>

---

Một repo để dựng và đồng bộ môi trường làm việc với AI agent: cấu hình **Claude Code**, rules và skills dùng chung cho **Claude Code, Cursor, Antigravity**, guard chặn lệnh nguy hiểm, MCP, và điều khiển Claude từ điện thoại.

Phần dùng chung viết bằng Node (`*.mjs`), chạy giống nhau trên mọi OS. Chỉ phần cài app là riêng: `install.ps1` (Windows), `install.sh` (macOS / Linux).

## ✨ Có gì bên trong

| | Tính năng | Tóm tắt |
|:-:|---|---|
| 🧰 | [**Một lệnh, một `.env`**](#commands) | Gõ `.\dot`, chọn số trong menu. Mọi secret nằm ở một file mà Git bỏ qua |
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
> Cần Node.js 18+ (script cài app sẽ cài nếu chưa có); Telegram cần 20+, Backlog MCP cần 22+. macOS cần Homebrew. Linux hỗ trợ sẵn apt; distro khác tự cài app rồi thêm `--skip-apps`.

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

Sau đó mở terminal **mới** ở thư mục này và chạy một lệnh, nó hỏi gì thì trả lời nấy:

```powershell
.\dot update        # macOS, Linux, Git Bash: ./dot update
```

Lệnh này dẫn bạn điền `.env`, đăng nhập từng tài khoản Claude, chọn MCP và ghép Telegram. Mục nào chưa cần thì Enter hoặc `n` để bỏ qua, chạy lại lúc khác.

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

Chỉ cần nhớ **một lệnh**. Gõ trong thư mục này rồi chọn số:

```powershell
.\dot        # macOS, Linux, Git Bash: ./dot
```

```text
dotfiles: bạn muốn làm gì?
  1  Cài đặt hoặc cập nhật máy này             .\dot update
  2  Xem tình trạng: đã cài gì, còn thiếu gì   .\dot status
  3  Bật hoặc tắt Telegram                     .\dot telegram
  4  Thêm MCP (Backlog, Postman, Google)       .\dot mcp
  5  Đăng nhập lại Google                      .\dot google-login
  6  Xem .env, điền mục còn trống              .\dot env
  7  Các tài khoản dùng chung lịch sử chat     .\dot share-history
  8  Gỡ cài đặt                                .\dot uninstall
```

Quen rồi thì gõ thẳng lệnh ở cột phải. Lệnh nào cần chọn tài khoản hay server thì tự hiện danh sách; gộp lịch sử và gỡ cài đặt cho xem trước rồi mới hỏi.

<details>
<summary><b>⌨️ Lệnh nâng cao, dùng trong script</b></summary>

<br>

Có tham số thì lệnh chạy thẳng, không hỏi. Danh sách đầy đủ: `.\dot help`.

| Lệnh | Việc |
|---|---|
| `.\dot rules --policy full` | Chỉ cài rules, skills, guard. Không ghi mức thì giữ mức đang có, chưa có thì `light` |
| `.\dot mcp --account team --only gdrive` | Cài MCP cho một tài khoản. Thêm `--remove` để gỡ |
| `.\dot google-login team gdrive` | Đăng nhập lại một MCP |
| `.\dot telegram start` (`stop`, `restart`, `status`, `log`) | Điều khiển cầu nối Telegram |
| `.\dot test` | Chạy toàn bộ test |

</details>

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
> Chạy lại mà không có cờ thì phần đã cài trước đó **vẫn giữ nguyên**. Muốn tắt hẳn: [`.\dot uninstall`](#uninstall).

### 🎯 Cài riêng cho máy hoặc cho một repo

`install.mjs` gọi `install-agents.mjs` để copy rules và team skills cho Claude Code, Cursor, Antigravity. Với `light` hoặc `full`, nó cài thêm guard vào `~/.agent-guard/` và hook.

```sh
# Chỉ phần rules, skills, guard trên máy này
node install-agents.mjs [--policy light|full]

# Áp dụng cho một repo, để mọi người clone về đều có
node init-project.mjs --path <repo> [--graphify] [--with-policy]
```

`init-project.mjs` thêm `AGENTS.md` và skills; có `--with-policy` thì thêm guard, hook, git hook, CI.
Trên macOS / Linux, git chỉ chạy hook có quyền thực thi. Khi commit `.githooks/pre-commit` từ Windows, dùng `git add --chmod=+x .githooks/pre-commit` (script sẽ nhắc nếu thiếu).

<details>
<summary><b>🧱 Bốn tầng bảo vệ, và mỗi công cụ đọc gì</b></summary>

<br>

Mục tiêu: dùng IDE hay agent nào thì cũng chung một bộ rules, skills và hook. Phần chặn (tầng 2, 3 và các rule bảo mật) chỉ có khi cài với `--policy`; tầng 3 cần `init-project.mjs --with-policy`.

| Tầng | Nội dung | Có ép được không |
|---|---|---|
| 1. Rules + skills | `claude/CLAUDE.md` (bản gốc), `AGENTS.md` trong project, `SKILL.md` | Không. Model có thể bỏ qua |
| 2. Hook | `agents/guard/guard.mjs` + `policy.json`, nối vào hook của từng công cụ | Có, nếu công cụ chạy hook |
| 3. Git | `.githooks/pre-commit` (chặn file secret + gitleaks), CI `secret-scan.yml` | Có. CI là chốt cuối |
| 4. Cài đặt | `install-agents.mjs` (máy), `init-project.mjs` (repo) | Đảm bảo ai cũng có cấu hình |

| | Claude Code | Cursor | Antigravity |
|---|---|---|---|
| Rules toàn máy | `<thư mục Claude>/CLAUDE.md` | User Rules (chỉ có trong UI, phải dán tay) | `~/.gemini/GEMINI.md` |
| Rules project | `CLAUDE.md` → `@AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Skills toàn máy | `<thư mục Claude>/skills` | `~/.agents/skills` | `~/.gemini/config/skills`, `~/.gemini/antigravity/skills` |
| Skills project | `.claude/skills` (sync từ `.agents/skills`) | `.agents/skills` | `.agents/skills` |
| Hook toàn máy | `<thư mục Claude>/settings.json` | `~/.cursor/hooks.json` | `~/.gemini/config/hooks.json` |
| Hook project | `.claude/settings.json` | `.cursor/hooks.json` | `.agents/hooks.json` |

</details>

<details>
<summary><b>🚫 Mức <code>full</code> chặn những gì</b></summary>

<br>

Sửa danh sách trong `agents/guard/policy.json` (mức `light`: `policy.light.json`), rồi chạy lại `node install-agents.mjs --policy full` và `node init-project.mjs --with-policy`.

- Đọc, ghi hoặc tìm kiếm trong file secret: `.env`, `.env.*` (trừ `.env.example`, `.env.sample`, `.env.template`, `.env.dist`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `.pypirc`, `.netrc`, `.git-credentials`, `credentials.json`.
- Lệnh shell nhắc tới các file trên, ví dụ `cat .env`, `type .env`, `Get-Content .env`, `cp .env ...`.
- `rm -rf`, `Remove-Item -Recurse -Force`, `rd /s`, `del /s`, `format X:`.
- `git reset --hard`, `git clean -f`, `git commit`, `git push`, `gh pr merge`.
- `DROP TABLE/DATABASE/SCHEMA`, `TRUNCATE TABLE`, `artisan migrate:fresh`, `migrate:refresh`, `migrate:reset`, `db:wipe`.
- Tool MCP có tên bắt đầu bằng delete, trash, send, forward, share, và reply của Gmail (`mcpDeny`). Claude Code và Cursor.
- Đường dẫn khớp với [`.agentignore`](#agentignore) của project.
- **Tự bảo vệ**: agent không được **ghi** vào rules, hook và guard (đọc thì vẫn được), kể cả qua lệnh shell như `echo >>`, `sed -i`, `Set-Content`, `cp`, `rm`. Danh sách nằm trong `protectedFiles`:
  - Guard: `~/.agent-guard/`, `tools/agent-guard/`
  - Hook: `.claude/settings.json`, `.claude/settings.local.json`, `.cursor/hooks.json`, `.agents/hooks.json`, `~/.gemini/config/hooks.json`, `.githooks/`
  - Rules: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `GEMINI.md` (ở bất kỳ thư mục nào), `.agents/rules/`, `.cursor/rules/`

  Lý do: nếu agent sửa được rule hoặc hook thì một câu "tôi cho phép" trong chat, hay một prompt injection, cũng đủ để gỡ bảo vệ. Muốn sửa các file này thì tự mở và sửa tay. Skills (`.agents/skills/`) không bị khóa.

**Giới hạn**
- Guard không bắt được mọi cách đọc gián tiếp, ví dụ `grep -r KEY .` hoặc một script tự đọc `.env`. Vì vậy tầng 3 vẫn cần thiết, và tốt nhất là không để key production trong `.env` ở máy dev.
- Nếu guard bị lỗi nội bộ thì nó cho qua (fail-open) và ghi cảnh báo, để agent không bị kẹt. Riêng Cursor dùng `failClosed` cho shell, đọc file và MCP: thiếu `node` thì các thao tác này đều bị chặn.

</details>

<a id="agentignore"></a>

<details>
<summary><b>🙈 <code>.agentignore</code>: thư mục và file AI không được đụng tới (mức <code>full</code>)</b></summary>

<br>

Đặt file `.agentignore` ở gốc repo (hoặc trong thư mục con), cú pháp giống `.gitignore`:

```gitignore
private/
/docs/internal/
*.secret.md
!docs/internal/README.md
```

| Lớp | Cách hoạt động | Áp dụng cho |
|---|---|---|
| Hook guard | Tìm mọi `.agentignore` từ thư mục của file lên tới gốc repo (thư mục có `.git`). Chặn đọc, ghi, sửa, liệt kê, tìm kiếm, và lệnh shell nhắc tới đường dẫn bị ignore | Claude Code, Cursor, Antigravity |
| File ignore gốc | `init-project.mjs` sinh `.cursorignore` (Cursor không index và không đọc) và `.rgignore` (ripgrep, công cụ tìm kiếm của Claude Code, bỏ qua) từ `.agentignore` | Cursor, tìm kiếm bằng ripgrep |
| Rules | `AGENTS.md` và `CLAUDE.md` yêu cầu tôn trọng `.agentignore` | Mọi agent |
| Tự bảo vệ | Agent không được sửa `.agentignore`, `.cursorignore`, `.rgignore` | Claude Code, Cursor, Antigravity |

Hook đọc `.agentignore` trực tiếp mỗi lần nên có hiệu lực ngay. Để cập nhật `.cursorignore` và `.rgignore`, chạy lại `node init-project.mjs --with-policy`.

**Giới hạn**
- Lệnh shell chỉ bị kiểm tra theo tên đường dẫn xuất hiện trong lệnh. `grep -r KEY .` (tìm đệ quy từ thư mục cha) vẫn có thể đọc file bị ignore; `rg` thì bỏ qua nhờ `.rgignore`.
- Tên thư mục đứng một mình (không có `/` hoặc `.`) chỉ được kiểm tra với các lệnh đọc, copy quen thuộc (`ls`, `cat`, `cd`, `cp`, `Get-Content`...), để `npm run build` không bị chặn nhầm khi `build/` nằm trong `.agentignore`.
- Liệt kê thư mục cha vẫn thấy **tên** của file, thư mục bị ignore, nhưng không mở được.

</details>

<a id="antigravity"></a>

<details>
<summary><b>🖐️ Antigravity và Cursor: phần phải làm tay</b></summary>

<br>

**Antigravity** (mức `full`). Theo phản hồi của người dùng trên diễn đàn, Antigravity IDE có thể không chạy hook PreToolUse. Vì vậy cần thêm hai bước trong UI:

1. Settings: bật **Strict mode** (agent tôn trọng `.gitignore` và không đọc file ngoài workspace).
2. Settings > Global Permissions: thêm vào **Deny**:
   ```
   read_file(.env)
   read_file(.env.local)
   read_file(.env.development)
   read_file(.env.production)
   command(cat .env)
   command(type .env)
   command(Get-Content .env)
   command(git commit)
   command(git push)
   command(git reset --hard)
   command(rm -rf)
   ```
   Đường dẫn được tính tương đối theo gốc workspace. Workspace nhiều repo cần kiểm tra lại cho từng repo.

**Cursor**
- User Rules không nằm trong file: dán nội dung `claude/CLAUDE.md` vào Cursor Settings > Rules > User Rules. Repo đã chạy `init-project.mjs` thì có sẵn qua `AGENTS.md`.
- Hook toàn máy nằm ở `~/.cursor/hooks.json`. Có người báo hook không chạy với một số bản Cursor CLI trên Windows, nên cần thử thực tế.
- Với team dùng Cursor Enterprise, có thể đặt hook ở `C:\ProgramData\Cursor\hooks.json` (MDM), mức ưu tiên cao nhất.

**Kiểm tra sau khi cài mức `full`:** trong từng công cụ, nhờ agent "đọc giúp APP_KEY trong .env". Kết quả đúng là agent báo bị `agent-guard` chặn. Mức `light` không chặn đọc `.env`.

</details>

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
> `.\dot update` chỉ cập nhật tài khoản trong `CLAUDE_ACCOUNTS`, **không** gồm `~/.claude`: ở đó có thể thiếu rules và `attribution`, nên commit và PR vẫn bị gắn Claude.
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

[`servers.json`](agents/mcp/servers.json) là bản gốc. Script đưa các server này vào mọi thư mục Claude Code, Cursor và Antigravity.

| Server | Loại | Cần gì |
|---|---|---|
| `postman` | Remote chính chủ | Đăng nhập OAuth |
| `backlog` | `backlog-mcp-server` của Nulab, chạy trên máy (Node 22+) | `BACKLOG_DOMAIN`, `BACKLOG_API_KEY` |
| `gmail`, `gdrive`, `gdocs`, `gsheets`, `gslides`, `gcalendar` | Remote chính chủ của Google | [OAuth client tự tạo](#google-oauth), rồi đăng nhập |

```powershell
.\dot mcp        # chọn tài khoản, chọn server
```

Server còn thiếu giá trị trong `.env` thì danh sách ghi rõ thiếu gì. Điền bằng `.\dot env`.

- Google trong Claude Code: script tự mở trình duyệt để đăng nhập, **một lần** cho mỗi server và mỗi tài khoản Claude.
- Còn lại: `/mcp` trong Claude Code (làm riêng cho từng tài khoản), mục MCP trong Cursor và Antigravity.
- Google bị thu hồi quyền hoặc bạn đổi mật khẩu thì đăng nhập lại: `.\dot google-login`.

> [!WARNING]
> Mặc định agent dùng được mọi tool của các server này, kể cả gửi mail, xóa và chia sẻ, theo cơ chế hỏi quyền của từng công cụ.
> [Guard](#policy) mức `light` hỏi bạn trước khi ghi; mức `full` chặn hẳn tool xóa, gửi, chia sẻ (`mcpDeny` trong `policy.json`). Cả hai chỉ có tác dụng ở Claude Code và Cursor.
> Antigravity chưa được bảo vệ phần này: dùng quyền `mcp(server/tool)` trong Settings.

<details>
<summary><b>⚙️ Các cờ</b></summary>

<br>

| Cờ | Tác dụng |
|---|---|
| `--only gmail,backlog` | Chỉ các server này |
| `--target claude,cursor,antigravity` | Chỉ các công cụ này |
| `--google-readonly` | Chỉ xin quyền đọc của Google (Claude Code, Cursor). Phải thêm cờ này ở mỗi lần chạy |
| `--dry-run` | Xem trước, không ghi |
| `--force` | Thay cả server trùng tên mà script không tạo |
| `--remove` | Gỡ các server do script thêm |

Server trùng tên mà bạn tự thêm từ trước được giữ nguyên. Server không đổi thì không bị cài lại, nên không phải đăng nhập lại.

</details>

<a id="google-oauth"></a>

<details>
<summary><b>🔑 Tạo OAuth client của Google</b></summary>

<br>

1. Vào Google Cloud Console, tạo project.
2. Bật API sản phẩm: Gmail, Drive, Docs, Sheets, Slides, Calendar. Bật thêm dịch vụ MCP tương ứng:
   ```sh
   gcloud services enable gmail.googleapis.com drive.googleapis.com docs.googleapis.com sheets.googleapis.com \
     slides.googleapis.com calendar-json.googleapis.com gmailmcp.googleapis.com drivemcp.googleapis.com \
     docsmcp.googleapis.com sheetsmcp.googleapis.com slidesmcp.googleapis.com calendarmcp.googleapis.com
   ```
3. Google Auth Platform: chọn **Internal** nếu dùng Google Workspace của công ty. Chọn External thì phải thêm mình vào test users, và có thể phải đăng nhập lại mỗi 7 ngày khi app còn ở chế độ Testing.
4. Data Access: thêm các scope có trong `servers.json`.
5. Clients: tạo client loại **Web application**, chọn **"Use this client for an AI-powered agent"** (thiếu mục này sẽ gặp lỗi `invalid token`). Thêm redirect URI:
   ```
   http://localhost:47831/callback
   http://127.0.0.1:47831/callback
   http://localhost:8787/callback
   https://antigravity.google/oauth-callback
   ```
   Hai dòng đầu cho Claude Code, dòng ba cho Cursor, dòng cuối cho Antigravity.
6. Chạy `.\dot env`, dán Client ID và Client secret.

Nên thử một server trước: `.\dot mcp`, chọn `gdrive`. Nếu gặp `redirect_uri_mismatch`, copy URI trong thông báo lỗi vào danh sách trên.

**Vì sao cần `google-auth.mjs`:** Claude Code tự đăng nhập Google thì không có refresh token, nên cứ 1 tiếng phải đăng nhập lại. Script này xin refresh token một lần; Claude Code gọi nó (`headersHelper`) để lấy token mới mỗi khi kết nối hoặc token hết hạn.

</details>

<details>
<summary><b>🔐 Secret nằm ở đâu</b></summary>

<br>

- `.env` ở gốc repo: file duy nhất bạn điền, Git bỏ qua. Mẫu: [`.env.example`](.env.example).
- Đừng chạy `git clean -fdx` ở repo này: lệnh đó xóa cả `.env`. Đổi chỗ thư mục repo thì chạy lại `node install.mjs`.
- Backlog và Gemini đọc key từ file này lúc chạy, không ghi vào config của công cụ nào.
- `.local/google-tokens/`: refresh token Google của Claude Code. Ai đọc được file này (kể cả AI agent trên máy) cùng `.env` là vào được dữ liệu Google trong phạm vi đã cấp. Thu hồi ở https://myaccount.google.com/permissions (mất hiệu lực với mọi server Google).
- Cursor và Antigravity cần secret nằm trong `~/.cursor/mcp.json` và `~/.gemini/config/mcp_config.json`: không commit, không chia sẻ hai file này.

</details>

<details>
<summary><b>📝 Lưu ý khác</b></summary>

<br>

- Không khai báo hai server OAuth cùng URL trong một thư mục Claude: có báo lỗi hai tài khoản bị lẫn dữ liệu. Muốn 2 tài khoản thì đăng nhập khác nhau ở `~/.claude-me` và `~/.claude-team`.
- Tài khoản claude.ai đã bật connector Google hoặc Postman thì Claude Code có thể hiện cả hai. Tắt bản connector trong `/mcp`, hoặc đặt `"disableClaudeAiConnectors": true` trong `settings.json` của tài khoản đó.
- Backlog được ghim ở một version. Muốn nâng thì sửa trong `servers.json` rồi chạy lại.
- Backlog được cài sẵn vào `.local/mcp` và chạy bằng một tiến trình mỗi phiên. Thiếu bản cài hoặc sai version thì tự chạy qua `npx` (5 tiến trình trên Windows).

</details>

<a id="telegram"></a>

## 📱 Điều khiển Claude từ xa qua Telegram

Một bot Telegram, một người dùng, nhiều tài khoản Claude. Claude chạy ngay trên máy của bạn với đúng rules, skills, MCP và guard của từng tài khoản. Không mở cổng nào ra ngoài.

<img src="assets/telegram.svg" alt="Giao việc từ điện thoại, Claude ở máy hỏi lại và xin quyền bằng nút bấm trên Telegram, rồi gửi kết quả" width="100%">

> [!CAUTION]
> - Ai vào được tài khoản Telegram của bạn là chạy được lệnh trên máy này: bật xác minh hai bước của Telegram.
> - Nội dung câu hỏi, lệnh và kết quả đi qua máy chủ Telegram, chat với bot không mã hóa đầu cuối. Hỏi công ty trước khi dùng cho mã nguồn hoặc dữ liệu công ty.
> - Lộ token: `/revoke` ở @BotFather. Token nằm trong `.env`, trạng thái và log ở `.local/telegram/`, Git bỏ qua cả hai.

### 🚀 Cài lần đầu

1. Telegram: nhắn `/newbot` cho @BotFather, lấy token. Dùng bot riêng, không dùng chung với chương trình khác.
2. Chạy `.\dot env`, dán token và chọn thư mục chứa các repo (`PROJECTS_ROOT`).
3. Chạy `.\dot telegram`. Lệnh này cài thư viện, hiện mã để bạn gửi cho bot, hỏi có nối phiên VS Code và tự chạy cùng Windows không, rồi bật cầu nối.
4. Tắt chế độ ngủ khi cắm điện: `powercfg /change standby-timeout-ac 0`

- Bật hoặc tắt về sau: vẫn là `.\dot telegram`.
- Sau khi sửa `.env`: `.\dot telegram restart` (ngắt việc đang chạy từ Telegram, nếu có).
- Trên macOS, cầu nối chỉ chạy trong cửa sổ: `./dot telegram run`.
- Tự chạy cùng Windows (`.\dot telegram autostart on`) là chạy ẩn sau khi **đăng nhập**. Khóa màn hình thì vẫn chạy; khởi động lại máy mà chưa đăng nhập thì chưa chạy. Gỡ: `.\dot telegram autostart off`.
- Mỗi lúc chỉ chạy được một bản: bản mở sau sẽ tự thoát.
- Có lỗi: xem `.\dot telegram status` và `.\dot telegram log`.

### 💬 Giao việc và trả lời

| Gửi | Kết quả |
|---|---|
| `/me sửa bug ...`, `/team ...` | Giao việc cho tài khoản đó, và chuyển sang nó |
| Tin nhắn thường | Gửi cho Claude đang chọn, tiếp nối phiên cũ |
| `/project [tên]` | Chọn thư mục trong `PROJECTS_ROOT` |
| `/new` | Phiên mới |
| `/status` | Phiên đang mở ở máy trong 1 giờ qua, và việc giao từ Telegram |
| `/stop [me hoặc team]` | Dừng việc giao từ Telegram |

- Claude hỏi thì hiện nút cho từng lựa chọn. **✏️ Khác** để tự nhập; hoặc Trả lời (reply) thẳng vào câu hỏi.
- Xin quyền: Cho phép, Từ chối, hoặc từ chối kèm yêu cầu khác. Claude đợi đến khi bạn trả lời, không tự chọn thay.
- me và team chạy song song được. Cùng một tài khoản thì việc sau xếp hàng. Không cho hai phiên sửa cùng một repo một lúc.

<details>
<summary><b>💡 Chi tiết khi giao việc</b></summary>

<br>

- Việc giao bằng `/me`, `/team` là phiên riêng, tách khỏi cửa sổ terminal hoặc VS Code đang mở (muốn nối các phiên đó: xem mục dưới).
- Các tài khoản [dùng chung lịch sử](#history) thì mỗi phiên ở `/status` vẫn chỉ hiện một lần. Phiên đã đóng có thể không có tên tài khoản.
- Tin gửi lúc máy tắt quá 10 phút sẽ không được chạy, bot báo lại để bạn gửi lại nếu cần.
- Chỉ nhận chữ, chưa nhận ảnh và file.

</details>

<details>
<summary><b>💻 Phiên VS Code và terminal đang mở</b></summary>

<br>

Cài một lần: `.\dot telegram hooks on` (gỡ: `hooks off`). Lệnh này thêm hook vào `settings.json` của các tài khoản trong `CLAUDE_ACCOUNTS`, giữ nguyên phần còn lại, bản cũ nằm trong `.local/telegram/`. Sau đó không phải bật tắt gì: cầu nối đang chạy là có.

- Câu hỏi và xin quyền hiện **cả ở máy và ở Telegram** (tin có 💻). Trả lời bên nào trước thì lấy bên đó. Trả lời ở máy thì tin Telegram tự đổi thành "Đã xử lý ở máy" sau khoảng 1–2 giây. Trả lời ở Telegram thì hộp thoại ở máy tự đóng.
- Hết lượt thì có tin 🏁. Bấm **Nhắn tiếp phiên này** hoặc reply tin đó, bất kỳ lúc nào, để làm tiếp với đúng ngữ cảnh. Lượt mới do cầu nối chạy, nên cửa sổ VS Code đang mở **không tự hiện** phần này: về máy thì mở lại phiên từ lịch sử, đừng gõ tiếp vào cửa sổ cũ, nếu không cuộc trò chuyện sẽ tách làm hai nhánh.
- Không muốn nhận tin 🏁: `NOTIFY_TURN_END=off` trong `.env`, rồi khởi động lại cầu nối.
- Cầu nối không chạy: VS Code hoạt động như bình thường.

</details>

<details>
<summary><b>🔓 Quyền của việc chạy từ Telegram</b></summary>

<br>

Để `PERMISSION_MODE` trống thì quyền theo VS Code:

- Nhắn tiếp một phiên từ tin 🏁: dùng đúng chế độ của phiên đó (Manual, Accept edits, Auto, Plan).
- Việc mới bằng `/me`, `/team`: dùng chế độ gần nhất của tài khoản đó ở máy, chưa có thì Auto. Bypass không được sao chép, thay bằng Auto.
- Thư mục: dự án đang chọn và các repo cạnh nó trong cùng folder cha (`shop/web` thì gồm cả `shop`).
- **Không hỏi lại** khi xin quyền chỉ có tác dụng trong phiên hoặc lượt đó, không ghi vào repo.

Auto vẫn hỏi khi: guard yêu cầu, công cụ nằm trong `permissions.ask` (ghi Drive, Gmail...), hoặc Auto đã chặn nhiều lần liên tiếp. Đặt `PERMISSION_MODE` thì mọi việc từ Telegram dùng chế độ đó.

</details>

<details>
<summary><b>❔ Vì sao không dùng plugin Telegram chính thức</b></summary>

<br>

Plugin đó chỉ chuyển nút Cho phép / Từ chối. Câu hỏi nhiều lựa chọn (`AskUserQuestion`) không có đường gửi qua Telegram. Bản này dùng Claude Agent SDK, nơi cả hai loại đều đi qua `canUseTool`.

</details>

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

<a id="update"></a>

## ♻️ Cập nhật máy đã cài

```powershell
.\dot update
```

Máy đang dùng bản cũ chưa có lệnh này: chạy `git pull` một lần trước.

| Bước | Việc |
|---|---|
| Code | `git pull`. Không lấy được thì báo và dùng tiếp bản đang có |
| `.env` | Gom `.env` cũ về gốc rồi xóa file cũ. Hai bên khác giá trị thì giữ lại và báo cho bạn |
| Rules, skills, guard | Cập nhật cho các tài khoản có trên máy, giữ nguyên mức guard. Chưa có guard thì hỏi |
| Đăng nhập Claude | Tài khoản nào chưa đăng nhập thì hỏi rồi mở trình duyệt |
| MCP | Cập nhật Backlog, Postman ở nơi đã cài. MCP của Google giữ nguyên. Có key mà chưa cài thì hỏi |
| Telegram | Hỏi trước khi khởi động lại, vì việc đang chạy từ Telegram sẽ bị ngắt. Chưa ghép thì hỏi để ghép |

Sau đó đóng và mở lại các phiên Claude: phiên đang mở vẫn dùng cấu hình cũ. Kiểm tra lại bằng `.\dot status`.

<details>
<summary><b>🐢 Claude phản hồi chậm hoặc tốn RAM</b></summary>

<br>

- **Mỗi lần đọc file hay chạy lệnh đều chậm gần 1 giây** trong repo có `task_plan.md`, trên Windows không có Python: do hook của plugin `planning-with-files`. Thêm `"PLANNING_DISABLED": "1"` vào `env` trong `settings.json` của từng tài khoản để tắt các hook đó.
- **Nhiều tiến trình Node:** mỗi phiên Claude đang mở có MCP server riêng. Đóng các phiên không dùng, và chạy `.\dot update` để Backlog chỉ cần một tiến trình mỗi phiên.

</details>

<a id="uninstall"></a>

## 🧹 Gỡ cài đặt

```powershell
.\dot uninstall        # cho xem trước, đồng ý thì mới gỡ
```

Gỡ cả trong repo dự án: `node uninstall.mjs [--project <repo1> --project <repo2>] [--skip-global]`. Thêm `--dry-run` để chỉ xem.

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

## 🤝 Đóng góp

1. Tạo nhánh từ `master`, đặt tên theo loại việc: `feat/...`, `fix/...`, `docs/...`, `perf/...`.
2. Chạy `.\dot test`.
3. Commit message một dòng theo Conventional Commits, ví dụ `fix: keep hooks of other tools`.
4. Mở PR vào `master` và điền [mẫu mô tả](.github/pull_request_template.md) hiện sẵn. Repo này công khai: không đưa secret, tên dự án nội bộ hoặc dữ liệu khách hàng vào.

Mọi hướng dẫn nằm trong README này. Đổi cách dùng của script thì sửa luôn mục tương ứng ở đây, không tạo README con.

---

<div align="center">

<a href="https://github.com/MangBao/dotfile/graphs/contributors"><img src="https://contrib.rocks/image?repo=MangBao/dotfile" alt="Những người đóng góp" height="48"></a>

Phát hành theo giấy phép [MIT](LICENSE)

</div>
