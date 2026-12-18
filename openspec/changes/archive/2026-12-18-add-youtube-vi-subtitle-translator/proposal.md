# Proposal

## Why

Tính năng tự động dịch phụ đề của YouTube dịch từng mảnh phụ đề rời rạc, nhất là với phụ đề tự động (ASR) không có dấu câu, nên bản tiếng Việt thường khó hiểu. Cần một công cụ dùng cá nhân để dịch phụ đề tiếng Anh sang tiếng Việt với chất lượng tốt hơn, nhờ ghép câu theo ngữ cảnh. Kết quả dịch được lưu lại để xem trên Chrome (extension) và trên điện thoại (PWA).

## What Changes

- Thêm **Chrome extension** chạy trên `youtube.com`:
  - Phát hiện các track phụ đề của video và chọn track nguồn theo luật: bỏ qua nếu video đã có phụ đề tiếng Việt do người làm, hoặc không có phụ đề tiếng Anh nào. Nếu không, ưu tiên phụ đề tiếng Anh do người làm, sau đó đến phụ đề tiếng Anh tự động.
  - Lấy nội dung phụ đề bằng cách bắt request `timedtext` do player phát ra (có kèm token hợp lệ).
  - Chia phụ đề thành các chunk (cắt tại khoảng lặng dài nhất). Dịch tuần tự từng chunk bằng cách tự động thao tác trên ChatGPT web (bản free), mỗi chunk dùng một cuộc trò chuyện tạm thời riêng.
  - Phụ đề do người làm: dịch 1:1 theo từng dòng. Phụ đề ASR: ChatGPT vừa ghép các mảnh thành câu vừa dịch, trả về theo khoảng dòng để suy ra mốc thời gian.
  - Dịch xong chunk nào thì lưu ngay chunk đó lên backend.
  - Nút "Dịch" (dịch mới hoặc dịch tiếp các chunk còn thiếu) và nút "Dịch lại" (xóa toàn bộ bản cũ rồi dịch lại từ đầu).
  - Hiển thị overlay phụ đề **chỉ tiếng Việt** trên player YouTube cho các video đã dịch.
- Thêm **backend** Next.js deploy trên Vercel: API lưu và đọc phụ đề đã dịch theo video và chunk, bảo vệ bằng API key cá nhân. Dữ liệu nằm trong Supabase Postgres, ở một schema riêng.
- Thêm **PWA** (cùng ứng dụng Next.js) để xem lại các video đã dịch trên điện thoại: hiện danh sách video, phát video bằng YouTube IFrame Player và hiển thị phụ đề tiếng Việt đồng bộ theo thời gian.

Ngoài phạm vi:
- Dịch phụ đề trực tiếp từ PWA hoặc từ backend. Mọi việc dịch đều do extension thực hiện.
- Hiển thị song ngữ, tra từ, học từ vựng.
- Nhiều người dùng, tài khoản, đăng nhập, phát hành lên Chrome Web Store.
- Ngôn ngữ nguồn khác tiếng Anh và ngôn ngữ đích khác tiếng Việt.
- Dùng API trả phí (OpenAI API, DeepL, ...).

## Capabilities

### New Capabilities
- `caption-extraction`: Phát hiện các track phụ đề của video YouTube, chọn track nguồn theo luật ưu tiên và bỏ qua, rồi lấy nội dung phụ đề thành danh sách dòng có mốc thời gian.
- `chatgpt-translation`: Chia chunk, xây prompt, tự động thao tác ChatGPT web bằng chat tạm thời, phân tích và kiểm tra kết quả (kiểu 1:1 cho phụ đề người làm, kiểu ghép câu theo khoảng dòng cho ASR), retry, và điều phối luồng "Dịch" / "Dịch lại".
- `subtitle-storage-api`: API và lược đồ dữ liệu để lưu phụ đề đã dịch theo từng chunk, theo dõi trạng thái dịch của video, xóa khi dịch lại, đọc danh sách video và phụ đề, xác thực bằng API key.
- `extension-overlay`: Giao diện trong trang YouTube, gồm nút Dịch/Dịch lại, hiển thị tiến độ và lỗi, và overlay phụ đề tiếng Việt đồng bộ với video.
- `pwa-viewer`: PWA cài được trên điện thoại, hiện danh sách video đã dịch, phát video bằng IFrame Player và hiển thị phụ đề tiếng Việt đồng bộ.

### Modified Capabilities
<!-- Không có: dự án chưa có spec nào. -->

## Impact

- **Mã nguồn mới**: Chrome extension (Manifest V3: content script cho `youtube.com` và `chatgpt.com`, background service worker) và ứng dụng Next.js (API routes + PWA).
- **Hạ tầng**: Supabase Postgres (một schema riêng), Vercel (deploy).
- **Phụ thuộc bên ngoài, dễ vỡ**:
  - Cấu trúc DOM của ChatGPT web và giới hạn của bản free (giới hạn tin nhắn, captcha).
  - Cơ chế `timedtext` và token `pot` của YouTube.
  - Tự động hóa ChatGPT web có thể vi phạm điều khoản sử dụng của OpenAI. Người dùng đã chấp nhận rủi ro này vì chỉ dùng cá nhân với lưu lượng thấp.
- **Bảo mật**: một API key cá nhân, cấu hình ở cả extension và PWA.
