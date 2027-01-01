# Spec Delta

## MODIFIED Requirements

### Requirement: Xóa toàn bộ bản dịch của video
API SHALL cho phép xóa toàn bộ chunk của một video. Sau khi xóa, video MUST không còn chunk nào. Lồng tiếng của video, gồm lời và audio, MUST bị xóa cùng lúc.

#### Scenario: Xóa để dịch lại
- **WHEN** extension yêu cầu xóa bản dịch của video có 5 chunk
- **THEN** cả 5 chunk bị xóa và đọc lại video thì thấy 0 chunk

#### Scenario: Video có lồng tiếng
- **WHEN** extension yêu cầu xóa bản dịch của video đã có lồng tiếng
- **THEN** đọc lồng tiếng của video đó trả về 404

## ADDED Requirements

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
