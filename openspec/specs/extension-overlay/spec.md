# extension-overlay Specification

## Purpose

Cung cấp giao diện trong trang xem video YouTube trên Chrome: các nút điều khiển việc dịch, hiển thị tiến độ và lỗi, và overlay phụ đề tiếng Việt đồng bộ với video.

## Requirements

### Requirement: Nút điều khiển theo trạng thái
Trên trang xem video, extension SHALL hiển thị một nút điều khiển tùy theo trạng thái video. Chưa có trên backend hoặc `partial` thì hiện "Dịch". `done` thì hiện "Dịch lại". Đang dịch thì hiện tiến độ và không bấm được. Video bị bỏ qua (đã có VI người làm, không có EN) thì hiện lý do và không cho dịch.

#### Scenario: Video chưa dịch
- **WHEN** người dùng mở video có phụ đề tiếng Anh và chưa có trên backend
- **THEN** extension hiển thị nút "Dịch"

#### Scenario: Video đã dịch xong
- **WHEN** người dùng mở video có trạng thái `done`
- **THEN** extension hiển thị nút "Dịch lại"

#### Scenario: Video dịch dở
- **WHEN** người dùng mở video có trạng thái `partial`
- **THEN** extension hiển thị nút "Dịch"

#### Scenario: Video bị bỏ qua
- **WHEN** người dùng mở video đã có phụ đề tiếng Việt do người làm
- **THEN** extension hiển thị lý do bỏ qua và không có nút dịch

### Requirement: Xác nhận trước khi dịch lại
Khi người dùng bấm "Dịch lại", extension SHALL hỏi xác nhận rằng bản dịch cũ sẽ bị xóa. Nếu video có lồng tiếng, hộp xác nhận MUST nói rõ lồng tiếng cũng bị xóa. Chỉ khi người dùng đồng ý thì mới bắt đầu.

#### Scenario: Hủy dịch lại
- **WHEN** người dùng bấm "Dịch lại" rồi chọn hủy ở hộp xác nhận
- **THEN** không có dữ liệu nào bị xóa và không có lượt dịch nào bắt đầu

#### Scenario: Video có lồng tiếng
- **WHEN** người dùng bấm "Dịch lại" trên video đã có lồng tiếng
- **THEN** hộp xác nhận cho biết cả phụ đề và lồng tiếng sẽ bị xóa

### Requirement: Hiển thị tiến độ và lỗi
Trong lúc dịch, extension SHALL hiển thị số chunk đã xong trên tổng số chunk. Khi lượt dịch thất bại, extension MUST hiển thị lý do và chunk bị lỗi.

#### Scenario: Đang dịch
- **WHEN** đã dịch xong 3 trên 10 chunk
- **THEN** extension hiển thị tiến độ "3/10"

#### Scenario: Thất bại
- **WHEN** lượt dịch dừng vì ChatGPT yêu cầu xác minh captcha ở chunk 4
- **THEN** extension hiển thị lỗi nêu rõ chunk 4 và lý do

### Requirement: Overlay phụ đề tiếng Việt
Với video có ít nhất một chunk đã lưu, extension SHALL tự động hiển thị phụ đề tiếng Việt chồng lên player. Dòng hiển thị là dòng có `start_ms <= thời điểm hiện tại < end_ms`. Khi lồng tiếng đang bật và đoạn hiện tại có audio, overlay MUST hiện câu đang được đọc thay cho phụ đề thường. Overlay MUST hoạt động cả ở chế độ xem thường, chế độ rạp hát và toàn màn hình.

#### Scenario: Đồng bộ khi phát
- **WHEN** video đang phát tại thời điểm nằm trong khoảng của một dòng tiếng Việt
- **THEN** overlay hiển thị đúng dòng đó

#### Scenario: Tua video
- **WHEN** người dùng tua đến một thời điểm khác
- **THEN** overlay cập nhật ngay theo dòng tương ứng với thời điểm mới

#### Scenario: Khoảng không có phụ đề
- **WHEN** thời điểm hiện tại không thuộc dòng nào
- **THEN** overlay không hiển thị chữ

#### Scenario: Toàn màn hình
- **WHEN** người dùng chuyển player sang toàn màn hình
- **THEN** phụ đề tiếng Việt vẫn hiển thị trên video

#### Scenario: Đang bật lồng tiếng
- **WHEN** lồng tiếng đang bật và giọng Việt đang đọc một câu
- **THEN** overlay hiển thị câu đó, không hiển thị dòng phụ đề thường

### Requirement: Bật/tắt overlay
Extension SHALL cung cấp nút bật/tắt overlay phụ đề tiếng Việt trên trang xem video.

#### Scenario: Tắt overlay
- **WHEN** người dùng tắt overlay
- **THEN** phụ đề tiếng Việt không còn hiển thị cho đến khi bật lại

### Requirement: Cập nhật phụ đề trong lúc dịch
Trong lúc đang dịch video đang xem, overlay SHALL hiển thị cả các chunk vừa được lưu mà không cần tải lại trang.

#### Scenario: Chunk mới xong
- **WHEN** chunk 3 vừa được lưu trong khi người dùng đang xem chính video đó
- **THEN** các dòng của chunk 3 hiển thị được khi video phát đến đoạn đó

### Requirement: Điều hướng trong YouTube
Khi người dùng chuyển sang video khác trong cùng tab (YouTube không tải lại trang), extension SHALL cập nhật nút điều khiển và overlay theo video mới.

#### Scenario: Chuyển video
- **WHEN** người dùng bấm sang video B từ video A trong cùng tab
- **THEN** overlay không còn hiển thị phụ đề của A, và nút điều khiển phản ánh trạng thái của B

### Requirement: Nút tạo lồng tiếng
Trên trang xem video có phụ đề `done`, extension SHALL hiển thị nút "Lồng tiếng" khi chưa có lồng tiếng, và "Làm tiếp lồng tiếng" khi lồng tiếng chưa xong và không có lượt nào đang chạy. Video chưa `done` MUST NOT có các nút này.

#### Scenario: Chưa có lồng tiếng
- **WHEN** người dùng mở video `done` chưa có lồng tiếng
- **THEN** extension hiển thị nút "Lồng tiếng"

#### Scenario: Lượt trước bị gián đoạn
- **WHEN** người dùng mở video có lồng tiếng `partial`
- **THEN** extension hiển thị nút "Làm tiếp lồng tiếng" kèm lý do lần trước dừng

### Requirement: Kiểm tra service trước khi bắt đầu
Trước khi dùng lượt ChatGPT nào, extension SHALL kiểm tra service tạo giọng trên máy có đang chạy không. Nếu không, extension MUST báo lỗi kèm cách khởi động và không bắt đầu lượt tạo.

#### Scenario: Service chưa chạy
- **WHEN** người dùng bấm "Lồng tiếng" khi service chưa được bật
- **THEN** extension hiển thị hướng dẫn bật service và không mở tab ChatGPT nào

### Requirement: Tiến độ lồng tiếng
Trong lúc tạo, extension SHALL hiển thị số phần đã có lời và số phần đã có audio trên tổng số phần. Khi thất bại, MUST hiển thị bước và phần bị lỗi cùng lý do.

#### Scenario: Đang tạo
- **WHEN** 5 trên 10 phần đã có lời và 3 phần đã có audio
- **THEN** extension hiển thị tiến độ "lời 5/10, giọng 3/10"

### Requirement: Bật, tắt lồng tiếng trên YouTube
Khi có ít nhất một phần đã có audio, extension SHALL cho phép bật/tắt lồng tiếng, và MUST nhớ lựa chọn cho các video sau. Khi player đang chiếu quảng cáo, lồng tiếng MUST tạm dừng và âm lượng quảng cáo không bị thay đổi.

#### Scenario: Nghe khi chưa tạo xong
- **WHEN** mới có phần 0 và người dùng bật lồng tiếng
- **THEN** phần 0 phát được trong khi các phần sau vẫn đang được tạo

#### Scenario: Quảng cáo giữa video
- **WHEN** quảng cáo bắt đầu trong lúc đang nghe lồng tiếng
- **THEN** lồng tiếng dừng và tiếp tục đúng chỗ khi video chính chạy lại

### Requirement: Chọn giọng và quản lý lồng tiếng
Trang tùy chọn SHALL cho chọn giọng đọc từ danh sách của service. Với video đã có lồng tiếng bằng giọng khác giọng đang chọn, extension MUST cho phép tạo lại giọng mà không dùng ChatGPT. Extension MUST có nút xóa lồng tiếng, có hỏi xác nhận.

#### Scenario: Tạo lại bằng giọng khác
- **WHEN** video có lồng tiếng giọng Hải Đăng, người dùng chọn Mai Anh rồi bấm tạo lại giọng
- **THEN** audio mới được tạo bằng giọng Mai Anh và không có tab ChatGPT nào được mở

#### Scenario: Hủy xóa
- **WHEN** người dùng bấm xóa lồng tiếng rồi chọn hủy
- **THEN** lồng tiếng vẫn còn nguyên
