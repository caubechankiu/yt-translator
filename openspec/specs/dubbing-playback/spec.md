# dubbing-playback Specification

## Purpose

Quy định cách phát lồng tiếng tiếng Việt đồng bộ với video YouTube, cách xử lý tiếng gốc và chữ hiển thị, áp dụng chung cho extension trên Chrome và PWA trên Android.

## Requirements

### Requirement: Đồng bộ với video
Khi lồng tiếng đang bật, audio SHALL bám theo thời điểm, trạng thái phát và tốc độ phát của video. Khi lệch quá 300 ms, audio MUST được chỉnh về đúng vị trí. Cao độ giọng MUST được giữ nguyên khi đổi tốc độ.

#### Scenario: Tạm dừng
- **WHEN** video bị tạm dừng hoặc dừng để tải thêm dữ liệu
- **THEN** lồng tiếng dừng theo và tiếp tục khi video chạy lại

#### Scenario: Tua
- **WHEN** người dùng tua đến một thời điểm đã có lồng tiếng
- **THEN** lồng tiếng phát tiếp từ đúng thời điểm đó

#### Scenario: Đổi tốc độ
- **WHEN** người dùng phát video ở tốc độ 1.5x
- **THEN** lồng tiếng cũng chạy ở 1.5x với cao độ không đổi

### Requirement: Chuyển phần liền mạch
Trình phát SHALL tải trước phần kế tiếp để khi chuyển phần không có khoảng ngắt do tải dữ liệu, trong điều kiện mạng bình thường.

#### Scenario: Hết một phần
- **WHEN** video phát từ phần 2 sang phần 3 và cả hai đều có audio
- **THEN** lồng tiếng của phần 3 phát tiếp mà người dùng không phải thao tác

### Requirement: Phần chưa có audio
Tại những đoạn chưa có audio, trình phát SHALL giữ tiếng gốc ở mức bình thường và hiện phụ đề tiếng Việt thường. Khi audio của đoạn đó có sẵn thì MUST dùng được mà không cần tải lại trang, nếu lồng tiếng đang được tạo.

#### Scenario: Mới tạo được một nửa
- **WHEN** chỉ phần 0 đến 4 có audio và video phát sang phần 5
- **THEN** tiếng gốc trở lại mức bình thường và phụ đề thường được hiển thị

### Requirement: Giảm tiếng gốc
Khi giọng Việt đang đọc, tiếng gốc SHALL nhỏ lại. Khi khoảng lặng giữa hai câu dài hơn 1.5 giây, tiếng gốc MUST tăng dần trở lại rồi giảm dần trước câu kế tiếp. Nếu thiết bị không cho giảm âm lượng video, tiếng gốc MUST được tắt khi giọng Việt đang đọc.

#### Scenario: Khoảng lặng dài
- **WHEN** giọng Việt đọc xong và câu kế tiếp còn cách 4 giây
- **THEN** người dùng nghe tiếng gốc to dần lên rồi nhỏ lại trước câu kế tiếp

#### Scenario: Người dùng chỉnh âm lượng
- **WHEN** người dùng đổi âm lượng video trong lúc lồng tiếng đang bật
- **THEN** mức mới được dùng làm mức bình thường và không bị ghi đè bằng mức cũ

### Requirement: Khôi phục tiếng gốc
Khi lồng tiếng bị tắt, gặp lỗi, hoặc người dùng chuyển sang video khác, trình phát SHALL trả âm lượng và trạng thái tắt tiếng của video về như người dùng đã đặt.

#### Scenario: Tắt lồng tiếng
- **WHEN** người dùng tắt lồng tiếng trong lúc tiếng gốc đang nhỏ
- **THEN** tiếng gốc trở lại mức người dùng đã đặt và giọng Việt dừng ngay

### Requirement: Chữ khớp với giọng đọc
Khi lồng tiếng đang bật và đoạn hiện tại có audio, chữ hiển thị SHALL là câu đang được đọc, lấy theo mốc thời gian thực tế của audio, thay cho phụ đề thường.

#### Scenario: Bật lồng tiếng
- **WHEN** giọng Việt đang đọc một câu
- **THEN** màn hình hiện đúng câu đó và không hiện đồng thời dòng phụ đề thường

### Requirement: Trình duyệt chặn phát tiếng
Khi trình duyệt không cho phát audio vì chưa có thao tác của người dùng, trình phát SHALL báo cần bấm để bật lồng tiếng và MUST giữ tiếng gốc ở mức bình thường.

#### Scenario: Bị chặn tự phát
- **WHEN** trang vừa mở và trình duyệt từ chối phát lồng tiếng
- **THEN** người dùng thấy hướng dẫn bấm nút, và video vẫn có tiếng gốc
