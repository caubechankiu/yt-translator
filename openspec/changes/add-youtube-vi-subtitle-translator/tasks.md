# Tasks

## 1. Khởi tạo monorepo

- [x] 1.1 Tạo pnpm workspace gồm `apps/extension`, `apps/web`, `packages/shared`, cấu hình TypeScript strict và Vitest; kiểm tra bằng `pnpm install` và `pnpm -r typecheck` chạy không lỗi
- [x] 1.2 Thêm `.gitignore` (node_modules, .env*, dist, .next) và `.env.example` cho `apps/web` (`DATABASE_URL`, `API_KEY`); kiểm tra bằng `git status` không thấy file bí mật

## 2. Logic dùng chung (`packages/shared`)

- [x] 2.1 Định nghĩa kiểu dữ liệu chung: `SourceLine`, `Cue`, `SourceKind`, `VideoStatus`, payload request/response của API; kiểm tra bằng `pnpm typecheck`
- [x] 2.2 Viết parser json3 thành danh sách `SourceLine` (loại bỏ dòng rỗng, gộp event `aAppend` của ASR, đánh số 1..N); kiểm tra bằng unit test với fixture json3 của cả phụ đề người làm lẫn ASR
- [x] 2.3 Viết luật chọn track (bỏ qua nếu có VI người làm hoặc không có EN, ưu tiên EN người làm, coi `en-*` là EN); kiểm tra bằng unit test phủ hết các scenario trong spec `caption-extraction`
- [x] 2.4 Viết hàm tính `source_hash` (SHA-256, cố định với cùng đầu vào); kiểm tra bằng unit test "cùng nguồn cùng mã, khác nguồn khác mã"
- [x] 2.5 Viết hàm chia chunk tại khoảng lặng dài nhất (T=70, cửa sổ ±15, gộp phần đuôi); kiểm tra bằng unit test: phủ hết dòng, không chồng nhau, cho cùng kết quả khi chạy lại, nguồn ngắn ra đúng 1 chunk
- [x] 2.6 Viết hàm xây prompt cho `manual` và `asr` (tiêu đề, hướng dẫn, ngữ cảnh 5 dòng của chunk trước, kèm thời lượng mỗi dòng với ASR); kiểm tra bằng snapshot test cho chunk 0 và chunk k > 0
- [x] 2.7 Viết parser và validator kết quả kiểu `[n]` (manual) và `[a-b]` (asr), suy ra mốc thời gian VI; kiểm tra bằng unit test các trường hợp hợp lệ, thiếu, thừa, lặp, hở, chồng, sai thứ tự, câu quá dài

## 3. Backend và cơ sở dữ liệu (`apps/web`)

- [x] 3.1 Khởi tạo Next.js App Router; cấu hình kết nối `postgres.js` (`prepare: false`) qua Supabase pooler; kiểm tra bằng route `/api/health` trả về kết quả `select 1`
- [ ] 3.2 Viết migration tạo schema `yt_translator` cùng hai bảng `videos` và `chunks` theo design; kiểm tra bằng cách chạy migration trên Supabase rồi xác nhận bảng nằm trong `yt_translator`, không nằm trong `public`
- [x] 3.3 Viết middleware xác thực `x-api-key` (so sánh thời gian hằng) cho `/api/*`; kiểm tra bằng test: thiếu hoặc sai key trả 401, đúng key thì đi tiếp
- [x] 3.4 Viết `PUT /api/videos/:id` (khởi tạo/cập nhật metadata, đặt `translating`) và `DELETE /api/videos/:id/chunks`; kiểm tra bằng integration test với DB thật hoặc Postgres local
- [x] 3.5 Viết `PUT /api/videos/:id/chunks/:index` (upsert, trả 400 khi chỉ số ngoài khoảng, tự đặt `done` khi đủ chunk) và `POST /api/videos/:id/finish` (đặt `done`/`partial`, lưu `last_error`); kiểm tra bằng integration test cho các scenario trạng thái trong spec `subtitle-storage-api`
- [x] 3.6 Viết `GET /api/videos` (chỉ video có chunk, sắp xếp theo `updated_at` giảm dần) và `GET /api/videos/:id` (cues đã gộp, `chunk_indexes`, ngữ cảnh cuối mỗi chunk, trả 404); kiểm tra bằng integration test
- [ ] 3.7 Deploy lên Vercel với `DATABASE_URL` và `API_KEY`; kiểm tra bằng `curl` có key và không có key lên domain production
- [x] 3.8 Viết `apps/web/README.md` hướng dẫn tạo schema và role trên Supabase, chạy migration, cấu hình biến môi trường; kiểm tra bằng cách làm theo README trên một database trống

## 4. Extension: khung và lấy phụ đề (`apps/extension`)

- [x] 4.1 Khởi tạo extension MV3 (Vite/WXT): manifest gồm `host_permissions` cho youtube.com, chatgpt.com và domain backend; có background service worker và trang options để nhập URL backend và API key; kiểm tra bằng cách load unpacked và lưu được cấu hình
- [x] 4.2 Viết API client trong background (gửi header `x-api-key`, xử lý lỗi 401/404/400); kiểm tra bằng unit test với fetch mock
- [ ] 4.3 Viết MAIN-world script: đọc `captionTracks` từ player response (cả khi điều hướng SPA) và hook fetch/XHR để bắt URL `timedtext`; kiểm tra thủ công trên một video có phụ đề người làm và một video chỉ có ASR (log ra track và URL)
- [ ] 4.4 Viết hàm tải phụ đề track nguồn dạng `json3` (dùng URL đã bắt; nếu chưa có thì tạm bật CC; dự phòng bằng `baseUrl`), rồi parse bằng `packages/shared`; kiểm tra thủ công: lấy được danh sách dòng cho cả 2 loại video, và báo đúng trường hợp bỏ qua (có VI người làm, không có EN)

## 5. Extension: tự động hóa ChatGPT

- [ ] 5.1 Tạo `chatgpt-selectors.ts` và content script cho chatgpt.com: chờ ô nhập, chèn prompt, bấm gửi, chờ trả lời xong (không còn nút dừng và nội dung ổn định 2 giây, timeout 180 giây), đọc khối code cuối; kiểm tra thủ công với một prompt mẫu trên `?temporary-chat=true`
- [x] 5.2 Phát hiện các trạng thái `needs_user` (chưa đăng nhập, Cloudflare challenge, hết giới hạn) và lỗi selector, trả về mã lỗi rõ ràng; kiểm tra thủ công khi đăng xuất và bằng unit test cho hàm nhận diện văn bản
- [x] 5.3 Viết hàm trong background: mở tab tạm thời (không active), chờ content script sẵn sàng, gửi prompt, nhận kết quả, đóng tab (kể cả khi lỗi); kiểm tra thủ công: tab được mở rồi đóng, kết quả trả về đúng

## 6. Extension: điều phối lượt dịch

- [x] 6.1 Viết bộ điều phối "Dịch": GET video, chọn danh sách chunk cần dịch (dịch mới, dịch tiếp, hoặc chuyển sang dịch lại khi `source_hash`/`total_chunks` khác), dịch tuần tự, validate, retry 3 lần có nghỉ, PUT ngay sau mỗi chunk, POST finish; kiểm tra bằng unit test với ChatGPT và API được mock (các scenario dịch tiếp, nguồn đổi, hết số lần thử)
- [x] 6.2 Viết bộ điều phối "Dịch lại": DELETE chunks, init, dịch từ chunk 0; kiểm tra bằng unit test với mock: lỗi giữa chừng thì chỉ còn các chunk mới
- [ ] 6.3 Giới hạn một lượt dịch tại một thời điểm (lưu trạng thái vào `chrome.storage.session`), keep-alive bằng `chrome.alarms`, phát sự kiện tiến độ về tab YouTube; kiểm tra bằng unit test từ chối lượt thứ hai, và kiểm tra thủ công tiến độ hiển thị đúng
- [ ] 6.4 Chạy thử end-to-end trên một video ngắn có phụ đề người làm và một video ASR dài khoảng 20 phút; kiểm tra bằng cách đối chiếu dữ liệu trên backend (đủ chunk, trạng thái `done`, mốc thời gian hợp lý), rồi ghi lại các tham số cần chỉnh vào design

## 7. Extension: giao diện và overlay trên YouTube

- [ ] 7.1 Gắn nút điều khiển theo trạng thái (Dịch / Dịch lại / đang dịch x/y / lý do bỏ qua / lỗi) và hộp xác nhận "Dịch lại"; kiểm tra thủ công theo từng scenario trong spec `extension-overlay`
- [x] 7.2 Viết overlay trong Shadow DOM gắn vào `#movie_player`, đồng bộ bằng binary search theo `currentTime`, có nút bật/tắt; kiểm tra bằng unit test hàm tìm cue, và thủ công khi phát, tua, ở chế độ rạp hát và toàn màn hình
- [ ] 7.3 Cập nhật overlay ngay khi có chunk mới và khi điều hướng SPA (`yt-navigate-finish`); kiểm tra thủ công: xem video đang dịch thấy phụ đề tăng dần, chuyển video thì overlay và nút đổi theo
- [x] 7.4 Viết `apps/extension/README.md` (build, load unpacked, cấu hình options, cách cập nhật selector khi ChatGPT đổi giao diện); kiểm tra bằng cách build và cài lại theo README

## 8. PWA (`apps/web`)

- [ ] 8.1 Thêm manifest, icon, service worker cache app shell; kiểm tra bằng Lighthouse báo installable và cài thử được trên Android và iOS
- [x] 8.2 Viết màn hình nhập API key (lưu `localStorage`, xóa và hỏi lại khi gặp 401); kiểm tra thủ công lần đầu mở và khi nhập sai key
- [ ] 8.3 Viết trang danh sách video (thumbnail, tiêu đề, kênh, đánh dấu `partial`, ô lọc theo tiêu đề không phân biệt hoa thường); kiểm tra bằng component test cho bộ lọc, và thủ công trên điện thoại
- [ ] 8.4 Viết trang xem: IFrame Player (`playsinline`, tắt CC gốc), poll `getCurrentTime`, lớp phụ đề VI, xử lý lỗi video bị tắt nhúng; kiểm tra thủ công khi phát, tạm dừng, tua trên Android và iOS
- [ ] 8.5 Viết chế độ toàn màn hình của PWA (container fixed, `requestFullscreen`/khóa hướng ngang khi có thể); kiểm tra thủ công: phụ đề vẫn hiện ở chế độ toàn màn hình trên iOS và Android
- [ ] 8.6 Viết Web Share Target và ô dán link (`/share?url=...`, trích `videoId`, mở trình xem hoặc báo chưa dịch); kiểm tra bằng unit test hàm trích `videoId` từ các dạng link YouTube, và thủ công bằng cách chia sẻ từ app YouTube trên Android

## 9. Kiểm tra tích hợp

- [ ] 9.1 Kịch bản đầy đủ: dịch một video trên Chrome, xem trên overlay, mở PWA trên điện thoại thấy video trong danh sách và xem được với phụ đề đồng bộ
- [ ] 9.2 Kịch bản lỗi: đang dịch thì đăng xuất ChatGPT → video `partial` với lỗi rõ ràng → đăng nhập lại, bấm "Dịch" → chỉ dịch các chunk còn thiếu → `done`; sau đó bấm "Dịch lại" → dữ liệu cũ bị xóa và dịch lại từ đầu
