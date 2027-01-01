# Proposal

## Why

Người dùng muốn lồng tiếng bằng giọng riêng, clone từ một đoạn ghi âm ngắn, thay cho giọng có sẵn của VieNeu-TTS. DongLao-TTS làm được việc này trên CPU, và trong thử nghiệm trên máy Mac M1 của người dùng còn nhanh hơn khoảng 3 lần, dùng ít RAM hơn khoảng 3 lần.

## What Changes

- **BREAKING**: thay hẳn VieNeu-TTS bằng DongLao-TTS v1 trong service tạo giọng. Các giọng của VieNeu, kể cả "Hải Đăng", không còn.
- Thêm lệnh tạo giọng riêng từ một tệp ghi âm. Giọng được lưu trên máy và không đưa vào git.
- Giọng mặc định đổi từ "Hải Đăng" thành "Giọng của tôi", là giọng riêng của người dùng.
- Danh sách giọng gồm giọng riêng ở đầu, sau đó là 611 giọng tiếng Việt có sẵn của DongLao.
- Cùng một lời và cùng một giọng luôn cho ra cùng một kết quả.
- Tốc độ đọc tối thiểu tăng từ 0.92x lên 1.1x, áp dụng cho mọi giọng.
- Khi video làm dở dùng giọng không còn tồn tại, extension hướng dẫn đúng cách tạo lại bằng giọng mới.

Ngoài phạm vi: đổi cách dịch hay giới hạn 20 ký tự/giây, đổi giao diện chọn giọng, tự tạo lại audio của video đã xong, và quản lý giọng riêng từ extension.

## Capabilities

### New Capabilities

Không có.

### Modified Capabilities

- `speech-synthesis`: đổi giọng mặc định và thứ tự danh sách giọng; thêm yêu cầu về tạo giọng riêng và về kết quả lặp lại được; đổi khoảng tốc độ đọc.

## Impact

- `apps/tts`: `engine.py`, `timing.py`, `__main__.py`, `pyproject.toml`, `uv.lock`, `.gitignore`, README, test, và một lệnh mới để thêm giọng.
- `apps/extension`: giọng mặc định trong `src/lib/tts.ts`, thông báo lỗi trong `src/lib/dubber.ts`, và test liên quan.
- Phụ thuộc: bỏ `vieneu`, thêm `donglaotts[onnx,sr]`. Lần đầu chạy tải khoảng 520 MB model từ Hugging Face.
- Không đổi: HTTP API của service, backend, database, PWA, và audio đã tạo.
