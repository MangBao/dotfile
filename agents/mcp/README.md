# MCP dùng chung

`servers.json` là bản gốc. `install-mcp.mjs` đưa các server này vào mọi thư mục Claude Code
(`~/.claude-me`, `~/.claude-team`...), Cursor và Antigravity.

| Server | Loại | Cần gì |
|---|---|---|
| `postman` | Remote chính chủ | Đăng nhập OAuth |
| `backlog` | `backlog-mcp-server` của Nulab, chạy trên máy (Node 22+) | `BACKLOG_DOMAIN`, `BACKLOG_API_KEY` |
| `gmail`, `gdrive`, `gdocs`, `gsheets`, `gslides`, `gcalendar` | Remote chính chủ của Google | OAuth client tự tạo, rồi đăng nhập |

## Cài

```sh
node dot.mjs mcp --account team          # lần 1: cài postman, tạo .env
# điền .env ở gốc repo
node dot.mjs mcp --account team          # lần 2: cài các server còn lại
```

- Google trong Claude Code: script tự mở trình duyệt để đăng nhập, **một lần** cho mỗi server và mỗi tài khoản Claude.
- Còn lại: `/mcp` trong Claude Code (làm riêng cho từng tài khoản), mục MCP trong Cursor và Antigravity.

### Vì sao Google dùng `google-auth.mjs`

Claude Code tự đăng nhập Google thì không có refresh token, nên cứ 1 tiếng phải đăng nhập lại. `google-auth.mjs` xin
refresh token một lần; Claude Code gọi nó (`headersHelper`) để lấy token mới mỗi khi kết nối hoặc token hết hạn.
Bị thu hồi quyền hoặc đổi mật khẩu thì đăng nhập lại:

```sh
node dot.mjs google-login team gdrive
```

| Cờ | Tác dụng |
|---|---|
| `--only gmail,backlog` | Chỉ các server này |
| `--target claude,cursor,antigravity` | Chỉ các công cụ này |
| `--google-readonly` | Chỉ xin quyền đọc của Google (Claude Code, Cursor). Phải thêm cờ này ở mỗi lần chạy |
| `--dry-run` | Xem trước, không ghi |
| `--force` | Thay cả server trùng tên mà script không tạo |
| `--remove` | Gỡ các server do script thêm |

Server trùng tên mà bạn tự thêm từ trước được giữ nguyên. Server không đổi thì không bị cài lại, nên không phải đăng nhập lại.

## Tạo OAuth client của Google

1. Vào Google Cloud Console, tạo project.
2. Bật API sản phẩm: Gmail, Drive, Docs, Sheets, Slides, Calendar. Bật thêm dịch vụ MCP tương ứng:
   ```sh
   gcloud services enable gmail.googleapis.com drive.googleapis.com docs.googleapis.com sheets.googleapis.com \
     slides.googleapis.com calendar-json.googleapis.com gmailmcp.googleapis.com drivemcp.googleapis.com \
     docsmcp.googleapis.com sheetsmcp.googleapis.com slidesmcp.googleapis.com calendarmcp.googleapis.com
   ```
3. Google Auth Platform: chọn **Internal** nếu dùng Google Workspace của công ty. Chọn External thì phải thêm
   mình vào test users, và có thể phải đăng nhập lại mỗi 7 ngày khi app còn ở chế độ Testing.
4. Data Access: thêm các scope có trong `servers.json`.
5. Clients: tạo client loại **Web application**, chọn **"Use this client for an AI-powered agent"**
   (thiếu mục này sẽ gặp lỗi `invalid token`). Thêm redirect URI:
   ```
   http://localhost:47831/callback
   http://127.0.0.1:47831/callback
   http://localhost:8787/callback
   https://antigravity.google/oauth-callback
   ```
   Hai dòng đầu cho Claude Code, dòng ba cho Cursor, dòng cuối cho Antigravity.
6. Dán Client ID và Client secret vào `.env` ở gốc repo.

Nên thử `node dot.mjs mcp --account team --only gdrive` trước. Nếu gặp `redirect_uri_mismatch`, copy URI trong thông báo lỗi vào danh sách trên.

## Secret nằm ở đâu

- `.env` ở gốc repo: file duy nhất bạn điền. Nằm trong thư mục repo nhưng được Git bỏ qua. Mẫu: `.env.example`.
- Đừng chạy `git clean -fdx` ở repo này: lệnh đó xóa cả `.env`. Đổi chỗ thư mục repo thì chạy lại `node install.mjs`.
- Backlog và Gemini đọc key từ file này lúc chạy, không ghi vào config của công cụ nào.
- `.local/google-tokens/`: refresh token Google của Claude Code. Ai đọc được file này (kể cả AI agent trên máy) cùng `.env`
  là vào được dữ liệu Google trong phạm vi đã cấp. Thu hồi ở https://myaccount.google.com/permissions (mất hiệu lực với mọi server Google).
- Cursor và Antigravity cần secret
  nằm trong `~/.cursor/mcp.json` và `~/.gemini/config/mcp_config.json`: không commit, không chia sẻ hai file này.

## Lưu ý

- Mặc định agent dùng được mọi tool của các server này, kể cả gửi mail, xóa và chia sẻ, theo cơ chế hỏi quyền
  của từng công cụ. Cài với `--with-policy` thì guard chặn các tool xóa, gửi, chia sẻ ở Claude Code và Cursor
  (`mcpDeny` trong `agents/guard/policy.json`). Antigravity chưa được chặn: dùng quyền `mcp(server/tool)` trong Settings.
- Không khai báo hai server OAuth cùng URL trong một thư mục Claude: có báo lỗi hai tài khoản bị lẫn dữ liệu.
  Muốn 2 tài khoản thì đăng nhập khác nhau ở `~/.claude-me` và `~/.claude-team`.
- Tài khoản claude.ai đã bật connector Google/Postman thì Claude Code có thể hiện cả hai. Tắt bản connector trong `/mcp`,
  hoặc đặt `"disableClaudeAiConnectors": true` trong `settings.json` của tài khoản đó.
- Backlog được ghim ở một version. Muốn nâng thì sửa trong `servers.json` rồi chạy lại.
- Backlog được cài sẵn vào `.local/mcp` và chạy bằng một tiến trình mỗi phiên. Thiếu bản cài hoặc sai version thì tự chạy qua `npx` (5 tiến trình trên Windows).
