# pwa-viewer Specification

## Purpose

Cho phép xem lại trên điện thoại các video đã dịch, qua một PWA cài được: hiện danh sách video, phát video bằng YouTube IFrame Player và hiển thị phụ đề tiếng Việt đồng bộ.

## Requirements

### Requirement: Cài đặt như ứng dụng
PWA SHALL có web app manifest và service worker để cài được lên màn hình chính trên Android (Chrome) và iOS (Safari), mở ở chế độ standalone.

#### Scenario: Cài lên màn hình chính
- **WHEN** người dùng chọn "Thêm vào màn hình chính" trên điện thoại
- **THEN** PWA được cài và khi mở thì chạy ở chế độ standalone, không có thanh địa chỉ

### Requirement: Nhập API key
PWA SHALL yêu cầu người dùng nhập API key khi chưa có và lưu key trên thiết bị để dùng cho các lần sau. Khi API trả về 401, PWA MUST yêu cầu nhập lại key.

#### Scenario: Lần đầu mở
- **WHEN** người dùng mở PWA lần đầu trên một thiết bị
- **THEN** PWA hiển thị màn hình nhập API key trước khi tải dữ liệu

#### Scenario: Key sai
- **WHEN** API trả về 401
- **THEN** PWA xóa key đã lưu và hiển thị lại màn hình nhập key

### Requirement: Danh sách video đã dịch
PWA SHALL hiển thị danh sách video có phụ đề đã lưu, gồm ảnh thu nhỏ, tiêu đề, kênh và trạng thái, sắp xếp theo thời điểm cập nhật giảm dần. Video `partial` MUST được đánh dấu là dịch chưa hết. PWA MUST NOT có chức năng dịch.

#### Scenario: Xem danh sách
- **WHEN** người dùng mở PWA với API key hợp lệ
- **THEN** PWA hiển thị các video đã dịch, video cập nhật gần nhất đứng đầu

#### Scenario: Video dịch dở
- **WHEN** danh sách có video ở trạng thái `partial`
- **THEN** video đó được hiển thị kèm dấu hiệu "dịch chưa hết"

### Requirement: Tìm video theo tiêu đề
PWA SHALL cho phép lọc danh sách video theo từ khóa trong tiêu đề, không phân biệt hoa thường.

#### Scenario: Lọc
- **WHEN** người dùng nhập từ khóa "react"
- **THEN** danh sách chỉ còn các video có tiêu đề chứa "react" (không phân biệt hoa thường)

### Requirement: Phát video với phụ đề tiếng Việt
Khi người dùng chọn một video, PWA SHALL phát video đó bằng YouTube IFrame Player ngay trong PWA và hiển thị phụ đề tiếng Việt chồng lên video. Dòng hiển thị là dòng có `start_ms <= thời điểm hiện tại < end_ms`, và MUST cập nhật đúng khi phát, tạm dừng và tua. Khi lồng tiếng đang bật và đoạn hiện tại có audio, PWA MUST hiện câu đang được đọc thay cho phụ đề thường.

#### Scenario: Phát và đồng bộ
- **WHEN** video đang phát tại thời điểm thuộc một dòng tiếng Việt
- **THEN** PWA hiển thị đúng dòng đó trên video

#### Scenario: Tua
- **WHEN** người dùng tua video
- **THEN** phụ đề cập nhật theo thời điểm mới

#### Scenario: Đang bật lồng tiếng
- **WHEN** lồng tiếng đang bật và giọng Việt đang đọc một câu
- **THEN** PWA hiển thị câu đó, không hiển thị dòng phụ đề thường

### Requirement: Chế độ toàn màn hình giữ phụ đề
PWA SHALL có chế độ toàn màn hình của riêng ứng dụng (video và phụ đề chiếm toàn bộ màn hình, ưu tiên hướng ngang). Ở chế độ này phụ đề tiếng Việt MUST vẫn hiển thị, kể cả trên iOS, nơi toàn màn hình gốc của player che mất lớp phụ đề.

#### Scenario: Toàn màn hình trên điện thoại
- **WHEN** người dùng bật chế độ toàn màn hình của PWA trong lúc xem video
- **THEN** video lấp đầy màn hình và phụ đề tiếng Việt vẫn hiển thị trên video

### Requirement: Mở video từ link chia sẻ
PWA SHALL nhận link video YouTube qua Web Share Target (trên nền tảng có hỗ trợ) hoặc qua ô dán link. Nếu video đã được dịch thì mở trình xem; nếu chưa thì MUST báo video chưa được dịch.

#### Scenario: Chia sẻ video đã dịch
- **WHEN** người dùng chia sẻ link một video đã dịch từ app YouTube sang PWA trên Android
- **THEN** PWA mở trình xem của video đó

#### Scenario: Video chưa dịch
- **WHEN** người dùng dán link một video chưa có trên backend
- **THEN** PWA báo video chưa được dịch, cần dịch trên Chrome extension

### Requirement: Bật, tắt lồng tiếng trong PWA
Với video có ít nhất một phần đã có audio, trình xem SHALL hiển thị nút bật/tắt lồng tiếng nằm ngoài khung player và dùng được cả ở chế độ toàn màn hình của PWA. PWA MUST nhớ lựa chọn trên thiết bị. Tính năng này MUST hoạt động trên Chrome cho Android.

#### Scenario: Nghe trên Android khi máy Mac đã tắt
- **WHEN** người dùng mở video đã có lồng tiếng trên Android và bấm bật lồng tiếng
- **THEN** giọng Việt phát cùng video mà không cần service trên máy Mac đang chạy

#### Scenario: Video chưa có lồng tiếng
- **WHEN** người dùng mở video chỉ có phụ đề
- **THEN** PWA không hiển thị nút lồng tiếng và phụ đề hoạt động như cũ

### Requirement: PWA không tạo lồng tiếng
PWA SHALL chỉ phát lồng tiếng đã có và MUST NOT có chức năng tạo, đổi giọng hay xóa lồng tiếng.

#### Scenario: Lồng tiếng dở dang
- **WHEN** người dùng mở video có lồng tiếng `partial`
- **THEN** PWA phát được các phần đã có và báo lồng tiếng chưa đủ, không có nút tạo tiếp
