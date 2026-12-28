<!--
Tiêu đề PR theo Conventional Commits, ví dụ "fix: keep hooks of other tools".
Mục nào không áp dụng thì ghi N/A. Chỉ tick ô đã thật sự làm.
-->

## Summary

<!-- 1-3 câu: người dùng hoặc hệ thống thấy gì khác, và vì sao cần. Có issue thì thêm: Closes #123 -->

## Changes

<!-- Gom theo hành vi, không liệt kê từng file. Nêu mọi thay đổi hành vi. -->

-

## How to test

<!-- Các bước hoặc lệnh để người review tự kiểm tra, kèm kết quả mong đợi. -->

1. `node dot.mjs test`

Tested on (tick OS đã chạy thật):

- [ ] Windows
- [ ] macOS
- [ ] Linux

**Not tested:** <!-- phần chưa kiểm tra và lý do; hoặc N/A -->

## Impact

- **Breaking changes:** <!-- cờ, lệnh, mặc định bị đổi; hoặc N/A -->
- **New config:** <!-- biến mới trong .env.example; hoặc N/A -->
- **Machines already set up:** <!-- lệnh cần chạy lại sau git pull, ví dụ .\dot update; hoặc N/A -->
- **Risks and rollback:** <!-- điều có thể hỏng và cách quay lại; hoặc N/A -->

## Screenshots

<!-- Khi đổi README, SVG hoặc output của lệnh; hoặc N/A -->

## Checklist

- [ ] I reviewed the whole diff myself
- [ ] `node dot.mjs test` passes, and changed behaviour has a test
- [ ] No secrets, internal project names or customer data (this repo is public)
- [ ] Installers are still safe to re-run and keep the user's existing settings
- [ ] `README.md` and `.env.example` are updated if usage or config changed
