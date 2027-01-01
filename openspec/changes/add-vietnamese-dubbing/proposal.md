# Proposal

## Why

Hiện người dùng phải nhìn màn hình để đọc phụ đề tiếng Việt. Lồng tiếng cho phép nghe nội dung video, cả trên Chrome lẫn trên điện thoại Android, mà không cần đọc liên tục.

Thử nghiệm trên dữ liệu thật cho thấy VieNeu-TTS v3 Turbo chạy đủ nhanh trên máy Mac M1 của người dùng (khoảng 18 giây cho mỗi phút audio). Đọc thẳng phụ đề thì bị ngắt giữa câu, nên lồng tiếng cần một bản dịch riêng.

## What Changes

- Thêm nút "Lồng tiếng" trên trang xem video YouTube, dùng được cho video đã dịch phụ đề xong.
- Tạo **lời lồng tiếng riêng** bằng ChatGPT web, mỗi phần hai lượt: lượt 1 ghép phụ đề tiếng Anh thành câu hoàn chỉnh, lượt 2 dịch từng câu sang tiếng Việt. Phụ đề hiện có không bị thay đổi.
- Thêm một service chạy trên máy Mac, dùng VieNeu-TTS để đọc lời lồng tiếng, khớp thời gian với video, nén và tải lên backend.
- Lưu lời lồng tiếng và audio trên backend. Phần nào xong thì nghe được phần đó, và lượt bị gián đoạn thì làm tiếp được.
- Phát lồng tiếng đồng bộ với video trên YouTube (Chrome) và trong PWA (Android). Tiếng gốc nhỏ lại khi có giọng Việt, và màn hình hiện lời lồng tiếng thay cho phụ đề.
- Cho chọn giọng đọc, tạo lại giọng mà không phải dịch lại, và xóa lồng tiếng.
- "Dịch lại" phụ đề sẽ xóa luôn lồng tiếng của video đó, và hộp xác nhận nói rõ điều này.

Ngoài phạm vi:
- Nghe khi tắt màn hình hoặc khi PWA chạy nền.
- Nhiều giọng trong một video, nhái giọng người nói.
- Ra lệnh tạo lồng tiếng từ điện thoại.
- Cam kết hỗ trợ iOS.
- Sửa prompt và cách tách dòng của phụ đề hiện có.

## Capabilities

### New Capabilities
- `dubbing-script`: tạo lời lồng tiếng từ phụ đề tiếng Anh đã lưu, gồm chia phần, ghép câu, dịch, kiểm tra kết quả và làm tiếp khi bị gián đoạn.
- `speech-synthesis`: biến lời lồng tiếng thành audio khớp thời gian với video bằng service trên máy người dùng.
- `dubbing-playback`: quy tắc phát lồng tiếng đồng bộ với video, xử lý tiếng gốc và chữ hiển thị, dùng chung cho extension và PWA.

### Modified Capabilities
- `subtitle-storage-api`: thêm lưu, đọc và xóa lồng tiếng; xóa bản dịch thì xóa cả lồng tiếng.
- `extension-overlay`: thêm nút tạo, bật/tắt, xóa lồng tiếng và tiến độ; overlay hiện lời lồng tiếng khi đang bật; hộp xác nhận "Dịch lại" nhắc đến lồng tiếng.
- `pwa-viewer`: thêm nút bật/tắt lồng tiếng; trình xem hiện lời lồng tiếng khi đang bật.

## Impact

- **Mã nguồn**: `packages/shared` (chia phần, prompt, dò mốc thời gian, logic đồng bộ), `apps/extension`, `apps/web`, và thư mục mới `apps/tts` (Python).
- **API và dữ liệu**: nhóm endpoint mới `/api/videos/:id/dubbing`, hai bảng mới trong schema `yt_translator`, một bucket private trên Supabase Storage.
- **Cấu hình**: backend cần thêm URL và key của Supabase Storage; service trên Mac cần URL backend và API key.
- **Phụ thuộc mới**: `vieneu` (Apache-2.0, cả weights), `ffmpeg`, `uv`, Python 3.10 trở lên.
- **ChatGPT**: mỗi phần tốn 2 lượt chat. Video khoảng 24 phần cần khoảng 48 lượt, chưa tính thử lại, nên dễ chạm giới hạn bản free hơn.
