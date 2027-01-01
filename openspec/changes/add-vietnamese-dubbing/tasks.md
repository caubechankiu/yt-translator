# Tasks

## 1. Thử các rủi ro về phát audio

- [x] 1.1 Làm trang thử tạm ngoài luồng chính, phát một file audio mẫu cùng YouTube IFrame Player với nút bật, `setVolume` và `mute`. Xác nhận bằng cách mở trên Chrome Android thật và ghi kết quả từng mục: phát song song, giảm âm lượng, tắt tiếng, tua, đổi tốc độ.
- [x] 1.2 Thử trong extension trên youtube.com: phát audio từ Blob URL, đổi `video.volume`, và gọi một server mẫu ở `http://localhost` từ background. Xác nhận bằng kết quả quan sát trên Chrome, gồm cả hộp hỏi quyền nếu có.
- [x] 1.3 Ghi kết quả 1.1 và 1.2 vào `design.md`, chọn phương án dự phòng khi cần. Nếu Android không phát song song được thì dừng và hỏi người dùng. Xác nhận bằng `openspec validate add-vietnamese-dubbing --strict`, và trang thử đã được gỡ.

## 2. Logic dùng chung trong packages/shared

- [x] 2.1 Thêm kiểu dữ liệu lồng tiếng và hàm chuyển dòng nguồn thành dãy từ có mốc thời gian. Xác nhận bằng unit test có câu bắt đầu giữa dòng.
- [x] 2.2 Viết hàm chia phần theo cuối câu, dự phòng theo khoảng lặng, và chuyển câu dở sang phần sau. Xác nhận bằng unit test: phủ hết từ, kết quả cố định, có và không có dấu câu.
- [x] 2.3 Viết prompt ghép câu, hàm dò mốc và hàm kiểm tra. Xác nhận bằng unit test gồm câu trả lời thật 12 câu đã thu được, bản bị diễn đạt lại, bản bị tóm tắt, và từ lặp lại.
- [x] 2.4 Viết cách tách câu dự phòng bằng code. Xác nhận bằng unit test với câu dài 63 giây và lời gốc không có dấu câu.
- [x] 2.5 Viết prompt dịch lời lồng tiếng và phần kiểm tra 1:1. Xác nhận bằng unit test: thiếu mục, lặp mục, vượt ký tự, dấu `...` ở cuối, ngữ cảnh phần trước.
- [x] 2.6 Viết hàm quyết định đồng bộ và mức tiếng gốc. Xác nhận bằng unit test: lệch quá 300 ms, tua, tạm dừng, chuyển phần, phần thiếu audio, khoảng lặng dài hơn 1.5 giây.

## 3. Backend

- [x] 3.1 Thêm migration cho `dubbings` và `dubbing_parts`. Xác nhận bằng cách chạy migration trên database test và kiểm tra không có bảng mới trong `public`.
- [x] 3.2 Viết lớp truy cập Supabase Storage (lưu, tải, xóa theo tiền tố), có bản giả cho test. Xác nhận bằng test với bản giả và một lần lưu, tải, xóa trên bucket thật.
- [x] 3.3 Viết endpoint lời gốc, khởi tạo, đọc, xóa và báo dừng. Xác nhận bằng integration test cho 401, 404, 409, làm tiếp và đổi giọng.
- [x] 3.4 Viết endpoint lưu kết quả ghép, lời và audio. Xác nhận bằng integration test: ghi lại làm mất bước sau, `script_rev` cũ trả 409, quá 4 MB trả 413, trạng thái chuyển `done`.
- [x] 3.5 Cho thao tác xóa bản dịch xóa luôn lồng tiếng và file audio. Xác nhận bằng integration test và các test cũ vẫn đạt.
- [x] 3.6 Cập nhật `.env.example` và `apps/web/README.md` về bucket, biến môi trường và quyền của service role key. Xác nhận bằng cách làm theo hướng dẫn từ đầu.

## 4. Service tạo giọng apps/tts

- [x] 4.1 Tạo project `uv` với phiên bản `vieneu` cố định và server có `/health`, `/voices`, xác thực API key. Xác nhận bằng test cho 401, và kiểm tra server chỉ nghe ở loopback.
- [x] 4.2 Viết bước tính thời điểm đặt câu, tốc độ và kéo dài chỗ ngắt dưới dạng hàm thuần. Xác nhận bằng unit test cho mọi scenario về thời gian trong spec `speech-synthesis`, không cần nạp model.
- [x] 4.3 Nối VieNeu và ffmpeg để tạo file WebM Opus và `cues` cho một phần. Xác nhận bằng cách tạo một phần thật, kiểm tra độ dài file khớp với phần và nghe thử.
- [x] 4.4 Viết hàng đợi `/synthesize`: đọc phần đang chờ, tải lên, bỏ kết quả lỗi thời, làm tiếp. Xác nhận bằng test với backend giả: gọi trùng, bị tắt giữa chừng, bị xóa giữa chừng.
- [x] 4.5 Viết `apps/tts/README.md`: cài đặt, chạy, xử lý lỗi, ghi nhận giấy phép VieNeu-TTS. Xác nhận bằng cách làm theo trên một môi trường sạch.

## 5. Extension: tạo lồng tiếng

- [x] 5.1 Thêm hàm gọi API lồng tiếng và client cho service. Xác nhận bằng unit test với server giả.
- [x] 5.2 Tổng quát hóa `TranslationManager` để khóa chung cho dịch phụ đề và tạo lời. Xác nhận bằng test hai loại lượt chặn nhau và các test cũ vẫn đạt.
- [x] 5.3 Viết luồng tạo lời: kiểm tra service, hai lượt mỗi phần, lưu sau mỗi lượt, dự phòng, đánh thức service. Xác nhận bằng test với ChatGPT giả: làm tiếp giữa hai lượt, ghép sai 3 lần, hết giới hạn, nguồn đã đổi.
- [x] 5.4 Thêm các nút tạo, làm tiếp, tạo lại giọng, xóa, cùng tiến độ và lỗi; sửa hộp xác nhận "Dịch lại". Xác nhận bằng unit test cho trạng thái giao diện.
- [x] 5.5 Thêm URL service và chọn giọng vào trang tùy chọn, cập nhật `apps/extension/README.md`. Xác nhận bằng cách đổi giọng rồi tạo lại mà không mở tab ChatGPT.

## 6. Extension: phát lồng tiếng

- [x] 6.1 Viết trình phát trên YouTube: tải trước, đồng bộ, chỉnh và khôi phục tiếng gốc, quảng cáo, chuyển video. Xác nhận bằng unit test với video và audio giả, rồi kiểm tra trên một video thật.
- [x] 6.2 Cho overlay hiện lời lồng tiếng khi đang bật, thêm nút bật/tắt có ghi nhớ, và nhận phần mới trong lúc đang tạo. Xác nhận bằng unit test và kiểm tra cả toàn màn hình.

## 7. PWA: phát lồng tiếng

- [x] 7.1 Mở rộng `YTPlayer` và viết trình phát cho PWA theo kết quả nhóm 1. Xác nhận bằng test với player giả: tua, đổi tốc độ, bị chặn tự phát, khôi phục âm lượng.
- [x] 7.2 Thêm nút bật/tắt ngoài khung player, dùng được ở chế độ toàn màn hình, và hiện lời lồng tiếng. Xác nhận bằng component test cho video có, không có và có một phần lồng tiếng.
- [x] 7.3 Đảm bảo service worker không lưu đệm audio và trạng thái lồng tiếng, cập nhật `apps/web/README.md`. Xác nhận bằng cách xóa lồng tiếng rồi tải lại PWA. (Người dùng quyết định bỏ qua bước thử thật ngày 2027-01-01; mới kiểm tra bằng test tự động.)

## 8. Kiểm tra toàn luồng

- [x] 8.1 Tạo lồng tiếng trọn vẹn cho một video `asr` và một video `manual` đã dịch. Ghi lại số lượt chat, tỉ lệ từ khớp, số phần phải dùng dự phòng, thời gian tạo giọng và dung lượng.
- [x] 8.2 Ngắt lượt tạo ở giữa lượt ghép, giữa lượt dịch và khi đang tạo giọng. Xác nhận bấm "Làm tiếp" không lặp lại bước đã lưu. (Người dùng quyết định bỏ qua bước thử thật ngày 2027-01-01; mới kiểm tra bằng test tự động.)
- [x] 8.3 Nghe trên Chrome và trên Android khi máy Mac đã tắt, cùng người dùng chốt mức tiếng gốc và các ngưỡng. Xác nhận bằng việc cập nhật hằng số và phần Open Questions trong `design.md`.
- [x] 8.4 Chạy toàn bộ test, typecheck và build của workspace cùng test của `apps/tts`. Xác nhận tất cả đều đạt.
