# Tasks

## 1. Thay engine

- [x] 1.1 Trong `apps/tts/pyproject.toml`, bỏ `vieneu`, thêm `donglaotts[onnx,sr]==1.2.0`, sửa mô tả marker `model`, cập nhật `uv.lock`. Kiểm tra: `uv sync` thành công và `uv pip list` không còn `vieneu`
- [x] 1.2 Thay `VieneuEngine` bằng `DongLaoEngine` trong `engine.py` và `__main__.py`: nạp model ONNX với revision cố định ở luồng nền, `seed=0`, giữ nguyên `ready` và cách báo lỗi. Kiểm tra: `uv run pytest` qua, gồm `test_listens_on_loopback_only` đã sửa
- [x] 1.3 Nâng 24 kHz lên 48 kHz bằng AudioSR, `TTS_SUPERRES=0` thì dùng resample thường. Kiểm tra: unit test xác nhận cả hai cách cho ra số mẫu gấp đôi
- [x] 1.4 Thêm test `-m model`: một câu ngắn có tiếng, tạo hai lần giống hệt nhau, và một câu trên 300 ký tự không bị mất phần cuối. Kiểm tra: `uv run pytest -m model` qua
- [x] 1.5 Cập nhật README: engine, dung lượng tải, `TTS_SUPERRES`, giấy phép, và việc khởi động có cần mạng không. Kiểm tra: ngắt mạng rồi khởi động khi đã có model, ghi đúng kết quả quan sát được

## 2. Giọng riêng

- [x] 2.1 `voices()` trả giọng riêng trong `apps/tts/voices/` trước, rồi tới giọng tiếng Việt có sẵn; đọc lại thư mục mỗi lần gọi và chuẩn hóa tên NFC; thêm `voices/` vào `.gitignore`. Kiểm tra: unit test về thứ tự, tên tệp dạng NFD, không có giọng tiếng Anh, và giọng mới xuất hiện không cần khởi động lại
- [x] 2.2 Thêm lệnh `yt-tts-voice` theo mục 4 của `design.md`. Kiểm tra: unit test cho rút khoảng lặng, tệp hỏng, tiếng nói dưới 3 giây, tên không hợp lệ, trùng giọng riêng, trùng giọng có sẵn, và `--force`
- [x] 2.3 Viết phần "Giọng riêng" trong README: cách tạo, giữ bản ghi âm gốc, đặt tên mới khi muốn tạo lại audio cũ, chỉ dùng giọng đã được phép. Kiểm tra: chạy đúng lệnh trong README với một tệp ghi âm
- [x] 2.4 Tạo "Giọng của tôi" từ tệp ghi âm của người dùng. Kiểm tra: `GET /voices` trả tên này ở đầu, và `git status` không hiện tệp giọng

## 3. Extension

- [x] 3.1 Đổi `DEFAULT_VOICE` thành "Giọng của tôi". Kiểm tra: test của extension qua
- [x] 3.2 Sửa thông báo khi giọng của video không còn trong service, theo mục 7 của `design.md`. Kiểm tra: test trong `dubber.test.ts` cho video làm dở bằng giọng không tồn tại, xác nhận không có lượt ChatGPT nào được dùng

## 4. Kiểm tra với hệ thống thật

- [x] 4.1 Tạo lại giọng cho một video đã có lời bằng "Giọng của tôi". Kiểm tra: mọi phần có audio, không mở tab ChatGPT; ghi vào `design.md` RTF, số câu tràn khỏi phần, và khoảng lặng dài nhất
- [x] 4.2 Người dùng nghe video đó trên Chrome và trên điện thoại. Kiểm tra: ghi nhận xét của người dùng về chất giọng, độ gắt, câu ngắn, số và từ tiếng Anh vào `design.md`

## 5. Tốc độ đọc

- [x] 5.1 Nâng `MIN_TEMPO` lên 1.1 và cập nhật test. Kiểm tra: `uv run pytest` qua; tạo lại video ở 4.1, mọi câu có tiếng, không câu nào tràn khỏi phần, ghi khoảng lặng vào `design.md`
