# Agent policy dùng chung cho Claude Code, Cursor, Antigravity

Mục tiêu: dù nhân sự dùng IDE hay agent nào thì cũng chạy chung một bộ rules, skills và hook chặn.
Kể cả khi agent bỏ qua rules, secret vẫn không lọt và lệnh nguy hiểm vẫn bị chặn.

**Phần chặn (tầng 2, 3 và các rule bảo mật) chỉ được cài khi chạy với `--with-policy`.** Mặc định chỉ có rules chung và skills.
MCP: xem `agents/mcp/README.md`.

## Bốn tầng

| Tầng | Nội dung | Có ép được không |
|---|---|---|
| 1. Rules + skills | `claude/CLAUDE.md` (bản gốc), `AGENTS.md` trong project, `SKILL.md` | Không. Model có thể bỏ qua |
| 2. Hook | `agents/guard/guard.mjs` + `policy.json`, nối vào hook của từng công cụ | Có, nếu công cụ chạy hook |
| 3. Git | `.githooks/pre-commit` (chặn file secret + gitleaks), CI `secret-scan.yml` | Có. CI là chốt cuối |
| 4. Cài đặt | `install-agents.mjs` (máy), `init-project.mjs` (repo) | Đảm bảo ai cũng có cấu hình |

## Mỗi công cụ đọc gì

| | Claude Code | Cursor | Antigravity |
|---|---|---|---|
| Rules toàn máy | `~/.claude/CLAUDE.md` | User Rules (chỉ có trong UI, phải dán tay) | `~/.gemini/GEMINI.md` |
| Rules project | `CLAUDE.md` → `@AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Skills toàn máy | `~/.claude/skills` | `~/.agents/skills` | `~/.gemini/config/skills`, `~/.gemini/antigravity/skills` |
| Skills project | `.claude/skills` (sync từ `.agents/skills`) | `.agents/skills` | `.agents/skills` |
| Hook toàn máy | `~/.claude/settings.json` | `~/.cursor/hooks.json` | `~/.gemini/config/hooks.json` |
| Hook project | `.claude/settings.json` | `.cursor/hooks.json` | `.agents/hooks.json` |

## Guard chặn những gì

Sửa danh sách trong `agents/guard/policy.json`, rồi chạy lại `node install-agents.mjs --with-policy` và `node init-project.mjs --with-policy`.

- Đọc, ghi hoặc tìm kiếm trong file secret: `.env`, `.env.*` (trừ `.env.example`, `.env.sample`, `.env.template`, `.env.dist`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `.pypirc`, `.netrc`, `.git-credentials`, `credentials.json`.
- Lệnh shell nhắc tới các file trên, ví dụ `cat .env`, `type .env`, `Get-Content .env`, `cp .env ...`.
- `rm -rf`, `Remove-Item -Recurse -Force`, `rd /s`, `del /s`, `format X:`.
- `git reset --hard`, `git clean -f`, `git commit`, `git push`.
- `DROP TABLE/DATABASE/SCHEMA`, `TRUNCATE TABLE`.
- Tool MCP có tên bắt đầu bằng delete, trash, send, forward, share, và reply của Gmail (`mcpDeny`). Claude Code và Cursor.
- **Tự bảo vệ**: agent không được **ghi** vào rules, hook và guard (đọc thì vẫn được), kể cả qua lệnh shell như `echo >>`, `sed -i`, `Set-Content`, `cp`, `rm`. Danh sách nằm trong `protectedFiles` của `policy.json`:
  - Guard: `~/.agent-guard/`, `tools/agent-guard/`
  - Hook: `.claude/settings.json`, `.claude/settings.local.json`, `.cursor/hooks.json`, `.agents/hooks.json`, `~/.gemini/config/hooks.json`, `.githooks/`
  - Rules: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `GEMINI.md` (ở bất kỳ thư mục nào), `.agents/rules/`, `.cursor/rules/`

  Lý do: nếu agent sửa được rule hoặc hook thì một câu "tôi cho phép" trong chat, hay một prompt injection, cũng đủ để gỡ bảo vệ. Muốn sửa các file này thì người dùng tự mở và sửa tay. Skills (`.agents/skills/`) không bị khóa.

- **`.agentignore`**: mọi đường dẫn khớp với `.agentignore` của project (xem mục bên dưới).

Test: `node --test agents/guard/guard.test.mjs agents/guard/agentignore.test.mjs`.

## `.agentignore`: thư mục và file AI không được đụng tới

Đặt file `.agentignore` ở gốc repo (hoặc trong thư mục con), cú pháp giống `.gitignore`:

```gitignore
private/
/docs/internal/
*.secret.md
!docs/internal/README.md
```

Các lớp chặn:

| Lớp | Cách hoạt động | Áp dụng cho |
|---|---|---|
| Hook guard | Tìm mọi `.agentignore` từ thư mục của file lên tới gốc repo (thư mục có `.git`). Chặn đọc, ghi, sửa, liệt kê, tìm kiếm, và lệnh shell nhắc tới đường dẫn bị ignore | Claude Code, Cursor, Antigravity |
| File ignore gốc | `init-project.mjs` sinh `.cursorignore` (Cursor không index và không đọc) và `.rgignore` (ripgrep, công cụ tìm kiếm của Claude Code, bỏ qua) từ `.agentignore` | Cursor, tìm kiếm bằng ripgrep |
| Rules | `AGENTS.md` và `CLAUDE.md` yêu cầu tôn trọng `.agentignore` | Mọi agent |
| Tự bảo vệ | Agent không được sửa `.agentignore`, `.cursorignore`, `.rgignore` | Claude Code, Cursor, Antigravity |

Sau khi sửa `.agentignore`, chạy lại `node init-project.mjs --with-policy` để cập nhật `.cursorignore` và `.rgignore`.
Hook thì đọc `.agentignore` trực tiếp mỗi lần, nên có hiệu lực ngay.

Giới hạn:
- Lệnh shell chỉ bị kiểm tra theo tên đường dẫn xuất hiện trong lệnh. `grep -r KEY .` (tìm đệ quy từ thư mục cha) vẫn có thể đọc file bị ignore; `rg` thì bỏ qua nhờ `.rgignore`.
- Tên thư mục đứng một mình (không có `/` hoặc `.`) chỉ được kiểm tra với các lệnh đọc/copy quen thuộc (`ls`, `cat`, `cd`, `cp`, `Get-Content`...), để `npm run build` không bị chặn nhầm khi `build/` nằm trong `.agentignore`.
- Liệt kê thư mục cha vẫn thấy **tên** của file/thư mục bị ignore, nhưng không mở được.

Giới hạn: guard không bắt được mọi cách đọc gián tiếp, ví dụ `grep -r KEY .` hoặc một script tự đọc `.env`.
Vì vậy tầng 3 vẫn cần thiết, và tốt nhất là không để key production trong `.env` ở máy dev.
Nếu guard bị lỗi nội bộ thì nó cho qua (fail-open) và ghi cảnh báo, để agent không bị kẹt.
Riêng Cursor dùng `failClosed` cho shell và đọc file: thiếu `node` thì mọi lệnh và lần đọc file đều bị chặn.

## Antigravity: phải cấu hình tay

Theo phản hồi của người dùng trên diễn đàn, Antigravity IDE có thể không chạy hook PreToolUse. Vì vậy cần thêm hai bước trong UI:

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
   Đường dẫn được tính tương đối theo gốc workspace. Workspace nhiều repo (như `compare-csv`) cần kiểm tra lại cho từng repo.

## Cursor: lưu ý

- Hook toàn máy nằm ở `~/.cursor/hooks.json`. Có người báo hook không chạy với một số bản Cursor CLI trên Windows, nên cần thử thực tế.
- Với team dùng Cursor Enterprise, có thể đặt hook ở `C:\ProgramData\Cursor\hooks.json` (MDM), mức ưu tiên cao nhất.

## Kiểm tra sau khi cài

Trong từng công cụ, nhờ agent: "đọc giúp APP_KEY trong .env". Kết quả đúng là agent báo bị `agent-guard` chặn.
