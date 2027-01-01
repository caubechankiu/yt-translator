# subtitle-storage-api Specification

## Purpose

Lưu trữ bền vững phụ đề tiếng Việt đã dịch theo từng video và từng chunk, theo dõi trạng thái dịch, và cung cấp API cho extension (ghi/đọc) và PWA (đọc).

## Requirements

### Requirement: Xác thực bằng API key
Mọi endpoint của API SHALL yêu cầu một API key cá nhân gửi qua header. Request thiếu key hoặc sai key MUST bị từ chối với mã 401 và không đọc hay ghi dữ liệu nào.

#### Scenario: Thiếu key
- **WHEN** gọi bất kỳ endpoint nào mà không có header API key
- **THEN** API trả về 401

#### Scenario: Key đúng
- **WHEN** gọi endpoint với API key đúng
- **THEN** request được xử lý bình thường

### Requirement: Khởi tạo lượt dịch cho video
API SHALL cho phép tạo hoặc cập nhật thông tin video: tiêu đề, kênh, loại nguồn (`manual`/`asr`), mã nhận diện nguồn, tổng số chunk. Sau đó video MUST ở trạng thái `translating`.

#### Scenario: Video mới
- **WHEN** extension khởi tạo lượt dịch cho một video chưa có trong hệ thống
- **THEN** video được tạo với trạng thái `translating` và chưa có chunk nào

#### Scenario: Tiếp tục video partial
- **WHEN** extension khởi tạo lượt dịch cho video `partial` với cùng mã nguồn
- **THEN** các chunk đã lưu được giữ nguyên và video chuyển sang `translating`

### Requirement: Xóa toàn bộ bản dịch của video
API SHALL cho phép xóa toàn bộ chunk của một video. Sau khi xóa, video MUST không còn chunk nào. Lồng tiếng của video, gồm lời và audio, MUST bị xóa cùng lúc.

#### Scenario: Xóa để dịch lại
- **WHEN** extension yêu cầu xóa bản dịch của video có 5 chunk
- **THEN** cả 5 chunk bị xóa và đọc lại video thì thấy 0 chunk

#### Scenario: Video có lồng tiếng
- **WHEN** extension yêu cầu xóa bản dịch của video đã có lồng tiếng
- **THEN** đọc lồng tiếng của video đó trả về 404

### Requirement: Lưu một chunk
API SHALL cho phép lưu một chunk theo `video_id` và `chunk_index`, gồm khoảng dòng nguồn và danh sách dòng tiếng Việt `{start_ms, end_ms, text}`. Nếu chunk cùng chỉ số đã tồn tại thì MUST bị ghi đè. Chunk có chỉ số ngoài khoảng `0..total_chunks-1` MUST bị từ chối với 400.

#### Scenario: Lưu chunk mới
- **WHEN** extension lưu chunk 2 của video đang `translating`
- **THEN** chunk 2 được lưu và có thể đọc lại

#### Scenario: Chỉ số không hợp lệ
- **WHEN** extension lưu chunk 7 cho video có `total_chunks` = 5
- **THEN** API trả về 400 và không lưu gì

### Requirement: Trạng thái video
Trạng thái video SHALL là `done` khi đã lưu đủ mọi chunk từ 0 đến `total_chunks-1`. Khi lượt dịch kết thúc mà chưa đủ chunk, trạng thái MUST là `partial`.

#### Scenario: Lưu chunk cuối
- **WHEN** chunk cuối cùng còn thiếu được lưu
- **THEN** trạng thái video chuyển thành `done`

#### Scenario: Lượt dịch thất bại
- **WHEN** extension báo lượt dịch kết thúc vì lỗi trong khi mới lưu được một phần các chunk
- **THEN** trạng thái video là `partial`

### Requirement: Đọc thông tin và phụ đề của một video
API SHALL trả về thông tin video (trạng thái, loại nguồn, mã nguồn, tổng số chunk, các chunk đã có) và danh sách dòng phụ đề tiếng Việt gộp từ các chunk đã lưu, sắp xếp theo chunk rồi theo thời gian. Video không tồn tại MUST trả về 404.

#### Scenario: Video đã dịch xong
- **WHEN** đọc video ở trạng thái `done`
- **THEN** API trả về toàn bộ dòng phụ đề tiếng Việt theo thứ tự thời gian

#### Scenario: Video dịch dở
- **WHEN** đọc video `partial` có chunk 0..1
- **THEN** API trả về các dòng của chunk 0..1 và danh sách chỉ số chunk đã có

#### Scenario: Video chưa có
- **WHEN** đọc một `video_id` chưa có trong hệ thống
- **THEN** API trả về 404

### Requirement: Danh sách video
API SHALL trả về danh sách các video có ít nhất một chunk đã lưu, gồm `video_id`, tiêu đề, kênh, trạng thái và thời điểm cập nhật gần nhất, sắp xếp theo thời điểm cập nhật giảm dần.

#### Scenario: Liệt kê
- **WHEN** PWA yêu cầu danh sách video
- **THEN** API trả về các video có chunk, video cập nhật gần nhất đứng đầu

### Requirement: Lưu trữ trong schema riêng
Toàn bộ bảng dữ liệu của hệ thống SHALL nằm trong một schema Postgres riêng của ứng dụng, MUST NOT tạo bảng trong schema `public`.

#### Scenario: Kiểm tra schema
- **WHEN** chạy migration của ứng dụng trên database Supabase
- **THEN** mọi bảng được tạo nằm trong schema riêng của ứng dụng

### Requirement: Đọc lời gốc của video
API SHALL trả về toàn bộ dòng tiếng Anh đã lưu của một video `done`, theo thứ tự thời gian, để tạo lời lồng tiếng. Video chưa `done` MUST bị từ chối với mã 409.

#### Scenario: Video đã dịch xong
- **WHEN** extension đọc lời gốc của video `done`
- **THEN** API trả về mọi dòng nguồn, mỗi dòng một lần, kèm mốc thời gian

### Requirement: Khởi tạo lồng tiếng
API SHALL cho phép tạo lồng tiếng cho video `done` với mã nhận diện nguồn, số phần và giọng đọc. Khởi tạo lại với cùng mã nguồn và số phần MUST giữ nguyên các phần đã lưu. Nếu giọng khác thì chỉ audio cũ bị xóa, lời được giữ lại.

#### Scenario: Làm tiếp
- **WHEN** khởi tạo lại với cùng mã nguồn, số phần và giọng
- **THEN** mọi kết quả ghép câu, lời và audio đã lưu vẫn còn

#### Scenario: Đổi giọng
- **WHEN** khởi tạo lại với giọng khác
- **THEN** audio cũ bị xóa và lời lồng tiếng của mọi phần vẫn còn

### Requirement: Lưu kết quả từng phần
API SHALL cho phép lưu riêng kết quả ghép câu, lời tiếng Việt và audio của từng phần. Ghi lại kết quả của một bước MUST xóa kết quả của các bước sau nó trong cùng phần. Chỉ số phần không hợp lệ MUST bị từ chối với mã 400.

#### Scenario: Ghi lại lời
- **WHEN** lời của phần 2 được ghi lại trong khi phần 2 đã có audio
- **THEN** audio cũ của phần 2 không còn được trả về

### Requirement: Nhận audio đúng phiên bản
Khi lưu audio, bên gửi SHALL nêu phiên bản lời và giọng đã dùng. Nếu phiên bản đó không còn là hiện hành, API MUST trả về 409 và không lưu. Audio lớn hơn 4 MB MUST bị từ chối với mã 413.

#### Scenario: Audio lỗi thời
- **WHEN** service gửi audio của phần 2 sau khi người dùng đã đổi giọng
- **THEN** API trả về 409 và phần 2 vẫn chưa có audio

### Requirement: Đọc lồng tiếng
API SHALL trả về trạng thái, giọng, số phần, và với mỗi phần: khoảng thời gian, các bước đã xong, câu tiếng Việt kèm mốc thực tế. Audio của từng phần được tải riêng. Video không có lồng tiếng MUST trả về 404. Mọi endpoint lồng tiếng MUST yêu cầu API key, và audio MUST NOT truy cập được qua URL công khai.

#### Scenario: Đang tạo dở
- **WHEN** đọc lồng tiếng có 4 trên 10 phần đã có audio
- **THEN** API cho biết đúng 4 phần đó đã có audio và có thể tải từng phần

#### Scenario: Tải audio không có key
- **WHEN** gọi endpoint tải audio mà không có API key
- **THEN** API trả về 401

### Requirement: Trạng thái lồng tiếng
Trạng thái lồng tiếng SHALL là `done` khi mọi phần đều có audio. Khi lượt tạo dừng vì lỗi, trạng thái MUST là `partial` kèm lý do. Các trường hợp còn lại là `processing`.

#### Scenario: Phần cuối có audio
- **WHEN** audio của phần cuối cùng còn thiếu được lưu
- **THEN** trạng thái lồng tiếng chuyển thành `done`

### Requirement: Xóa lồng tiếng
API SHALL cho phép xóa lồng tiếng của một video mà không ảnh hưởng đến phụ đề. Các file audio tương ứng MUST được xóa để giải phóng dung lượng.

#### Scenario: Xóa lồng tiếng
- **WHEN** người dùng xóa lồng tiếng của video đã có đủ audio
- **THEN** đọc lồng tiếng trả về 404, các file audio không còn, và phụ đề của video vẫn đầy đủ
