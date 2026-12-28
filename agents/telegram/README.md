# Điều khiển Claude ở máy văn phòng qua Telegram

Một bot Telegram, một người dùng, nhiều tài khoản Claude. Claude chạy ngay trên máy này với đúng rules, skills, MCP và guard
của từng thư mục cấu hình (`~/.claude-me`, `~/.claude-team`). Không mở cổng nào ra ngoài.

## Cài lần đầu

1. Telegram: nhắn `/newbot` cho @BotFather, lấy token. Dùng bot riêng, không dùng chung với chương trình khác.
2. Trong thư mục gốc dotfiles:
   ```powershell
   .\dot env                  # tạo .env, rồi điền TELEGRAM_BOT_TOKEN
   .\dot telegram setup       # cài thư viện
   .\dot telegram pair        # gửi mã hiện ra cho bot
   .\dot telegram hooks on    # nối phiên VS Code và terminal
   .\dot telegram start       # chạy ẩn
   .\dot telegram autostart on
   ```
   Sau khi sửa `.env` hoặc cập nhật code: `.\dot telegram restart` (ngắt việc đang chạy từ Telegram, nếu có).
3. Tắt chế độ ngủ khi cắm điện: `powercfg /change standby-timeout-ac 0`

`autostart on` cho cầu nối chạy ẩn sau khi **đăng nhập** Windows. Khóa màn hình thì vẫn chạy; khởi động lại máy mà chưa đăng nhập thì chưa chạy.
Gỡ: `.\dot telegram autostart off`. Mỗi lúc chỉ chạy được một bản: bản mở sau sẽ tự thoát.

## Dùng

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
- Các tài khoản dùng chung lịch sử (`.\dot share-history`) thì mỗi phiên ở `/status` vẫn chỉ hiện một lần. Phiên đã đóng có thể không có tên tài khoản.
- me và team chạy song song được. Cùng một tài khoản thì việc sau xếp hàng.
- Tin gửi lúc máy tắt quá 10 phút sẽ không được chạy, bot báo lại để bạn gửi lại nếu cần.
- Chỉ nhận chữ, chưa nhận ảnh và file.

Việc giao bằng `/me`, `/team` là phiên riêng, tách khỏi cửa sổ terminal hoặc VS Code đang mở (muốn nối các phiên đó: xem mục dưới). Không cho hai phiên sửa cùng một repo một lúc.

## Phiên VS Code và terminal đang mở

Cài một lần: `.\dot telegram hooks on` (gỡ: `hooks off`). Lệnh này thêm hook vào `settings.json` của các tài khoản trong `CLAUDE_ACCOUNTS`,
giữ nguyên phần còn lại, bản cũ nằm trong `.local/telegram/`. Sau đó không phải bật tắt gì: cầu nối đang chạy là có.

- Câu hỏi và xin quyền hiện **cả ở máy và ở Telegram** (tin có 💻). Trả lời bên nào trước thì lấy bên đó.
  Trả lời ở máy thì tin Telegram tự đổi thành "Đã xử lý ở máy" sau khoảng 1–2 giây. Trả lời ở Telegram thì hộp thoại ở máy tự đóng.
- Hết lượt thì có tin 🏁. Bấm **Nhắn tiếp phiên này** hoặc reply tin đó, bất kỳ lúc nào, để làm tiếp với đúng ngữ cảnh.
  Lượt mới do cầu nối chạy, nên cửa sổ VS Code đang mở **không tự hiện** phần này: về máy thì mở lại phiên từ lịch sử,
  đừng gõ tiếp vào cửa sổ cũ, nếu không cuộc trò chuyện sẽ tách làm hai nhánh.
- Không muốn nhận tin 🏁: `NOTIFY_TURN_END=off` trong `.env`, rồi khởi động lại cầu nối.
- Cầu nối không chạy: VS Code hoạt động như bình thường.

## Quyền

Để `PERMISSION_MODE` trống thì quyền theo VS Code:

- Nhắn tiếp một phiên từ tin 🏁: dùng đúng chế độ của phiên đó (Manual, Accept edits, Auto, Plan).
- Việc mới bằng `/me`, `/team`: dùng chế độ gần nhất của tài khoản đó ở máy, chưa có thì Auto. Bypass không được sao chép, thay bằng Auto.
- Thư mục: dự án đang chọn và các repo cạnh nó trong cùng folder cha (`shop/web` thì gồm cả `shop`).
- **Không hỏi lại** khi xin quyền chỉ có tác dụng trong phiên hoặc lượt đó, không ghi vào repo.

Auto vẫn hỏi khi: guard yêu cầu, công cụ nằm trong `permissions.ask` (ghi Drive, Gmail...), hoặc Auto đã chặn nhiều lần liên tiếp.
Đặt `PERMISSION_MODE` thì mọi việc từ Telegram dùng chế độ đó.

## An toàn

- Ai vào được tài khoản Telegram của bạn là chạy được lệnh trên máy này: bật xác minh hai bước của Telegram.
- Nội dung câu hỏi, lệnh và kết quả đi qua máy chủ Telegram, chat với bot không mã hóa đầu cuối. Hỏi công ty trước khi dùng cho mã nguồn hoặc dữ liệu công ty.
- Lộ token: `/revoke` ở @BotFather. Token nằm trong `.env`, trạng thái và log ở `.local/telegram/`, Git bỏ qua cả hai.

## Vì sao không dùng plugin Telegram chính thức

Plugin đó chỉ chuyển nút Cho phép / Từ chối. Câu hỏi nhiều lựa chọn (`AskUserQuestion`) không có đường gửi qua Telegram.
Bản này dùng Claude Agent SDK, nơi cả hai loại đều đi qua `canUseTool`.

Test: `.\dot test`. Kiểm tra lỗi: `.\dot telegram log`.
