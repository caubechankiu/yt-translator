# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
