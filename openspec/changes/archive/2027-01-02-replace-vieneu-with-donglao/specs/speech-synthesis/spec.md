# Spec Delta

## ADDED Requirements

### Requirement: Tạo giọng riêng từ bản ghi âm
Service SHALL cho phép người dùng tạo một giọng riêng có tên từ một tệp ghi âm trên máy. Bản ghi âm và giọng tạo ra MUST NOT được gửi ra khỏi máy. Giọng mới MUST xuất hiện trong danh sách giọng mà không cần khởi động lại service.

#### Scenario: Thêm giọng mới
- **WHEN** người dùng tạo giọng "Giọng của tôi" từ một tệp ghi âm dài 8 giây
- **THEN** giọng đó có trong danh sách và dùng được để tạo lồng tiếng

#### Scenario: Bản ghi âm không dùng được
- **WHEN** tệp không đọc được, hoặc có ít hơn 3 giây tiếng nói
- **THEN** lệnh báo lỗi nêu lý do và không tạo giọng

#### Scenario: Trùng tên giọng riêng
- **WHEN** người dùng tạo giọng trùng tên một giọng riêng đã có mà không yêu cầu ghi đè
- **THEN** lệnh từ chối và giọng cũ được giữ nguyên

#### Scenario: Trùng tên giọng có sẵn
- **WHEN** người dùng tạo giọng trùng tên một giọng có sẵn
- **THEN** lệnh từ chối và yêu cầu chọn tên khác

### Requirement: Kết quả lặp lại được
Với cùng phiên bản service, trên cùng một máy, cùng một câu và cùng một giọng SHALL luôn cho ra cùng một giọng đọc.

#### Scenario: Tạo lại cùng một câu
- **WHEN** một câu được tạo giọng hai lần bằng cùng một giọng
- **THEN** hai kết quả giống hệt nhau

## MODIFIED Requirements

### Requirement: Chọn giọng đọc
Service SHALL cung cấp danh sách giọng, gồm các giọng riêng của người dùng ở đầu, sau đó là các giọng tiếng Việt có sẵn. Mỗi video MUST dùng một giọng cho mọi phần. Khi người dùng chưa chọn, giọng mặc định là "Giọng của tôi".

#### Scenario: Giọng không tồn tại
- **WHEN** giọng được yêu cầu không có trong danh sách
- **THEN** service từ chối kèm thông báo, không tự đổi sang giọng khác

#### Scenario: Chưa tạo giọng mặc định
- **WHEN** người dùng chưa chọn giọng và máy chưa có giọng "Giọng của tôi"
- **THEN** yêu cầu lồng tiếng bị từ chối kèm thông báo, không tự đổi sang giọng khác

#### Scenario: Thứ tự danh sách
- **WHEN** máy có một giọng riêng và extension lấy danh sách giọng
- **THEN** giọng riêng đứng đầu, theo sau là các giọng tiếng Việt có sẵn, và không có giọng tiếng Anh

### Requirement: Giới hạn thay đổi tốc độ đọc
Service SHALL đọc nhanh hơn giọng gốc mà không đổi cao độ, trong khoảng 1.1x đến 1.3x: 1.1x khi câu vừa khoảng thời gian, nhanh hơn khi không vừa. Câu cuối của một phần được phép nhanh tới 1.6x để audio không tràn sang phần sau.

#### Scenario: Câu ngắn hơn khoảng thời gian
- **WHEN** câu cần 2 giây và có 20 giây
- **THEN** câu được đọc ở 1.1x, không bị kéo chậm để lấp chỗ trống

#### Scenario: Câu dài hơn khoảng thời gian
- **WHEN** câu cần 6 giây nhưng chỉ có 5 giây
- **THEN** câu được đọc nhanh hơn khoảng 1.2 lần và kết thúc trong 5 giây

#### Scenario: Câu dài hơn mức cho phép
- **WHEN** một câu không phải câu cuối vẫn không vừa ở tốc độ 1.3x
- **THEN** câu được đọc ở 1.3x và câu sau bắt đầu trễ hơn
