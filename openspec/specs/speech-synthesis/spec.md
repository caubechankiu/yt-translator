# speech-synthesis Specification

## Purpose

Biến lời lồng tiếng đã lưu thành audio tiếng Việt khớp thời gian với video, bằng một service chạy trên máy của người dùng, không gửi nội dung tới dịch vụ TTS bên ngoài.

## Requirements

### Requirement: Tạo giọng trên máy người dùng
Service SHALL tạo giọng tiếng Việt ngay trên máy của người dùng. Lời lồng tiếng MUST NOT được gửi tới dịch vụ TTS bên ngoài.

#### Scenario: Tạo giọng cho một phần
- **WHEN** một phần đã có lời lồng tiếng và chưa có audio
- **THEN** service tạo audio cho phần đó trên máy và tải kết quả lên backend

### Requirement: Chỉ nhận yêu cầu hợp lệ từ chính máy đó
Service SHALL chỉ lắng nghe trên địa chỉ loopback và yêu cầu API key cho mọi thao tác, trừ kiểm tra tình trạng hoạt động. Yêu cầu thiếu hoặc sai key MUST bị từ chối với mã 401.

#### Scenario: Trang web lạ gọi service
- **WHEN** một trang web khác đang mở trên máy gửi yêu cầu tạo giọng mà không có API key
- **THEN** service trả về 401 và không tạo giọng

### Requirement: Xử lý mọi phần đang chờ
Khi được yêu cầu cho một video, service SHALL lần lượt tạo giọng cho mọi phần có lời mà chưa có audio, theo thứ tự tăng dần. Yêu cầu lặp lại cho video đang xử lý MUST NOT tạo trùng audio.

#### Scenario: Gọi nhiều lần
- **WHEN** service nhận thêm yêu cầu cho một video đang được xử lý
- **THEN** mỗi phần chỉ được tạo giọng một lần, và các phần mới có lời cũng được xử lý

#### Scenario: Service bị tắt giữa chừng
- **WHEN** service dừng sau khi đã tải lên 3 trên 10 phần rồi được yêu cầu lại
- **THEN** service tiếp tục từ phần chưa có audio đầu tiên

### Requirement: Đặt câu đúng thời điểm
Trong audio của một phần, mỗi câu tiếng Việt SHALL bắt đầu không sớm hơn thời điểm của nó trên video, và các câu MUST NOT chồng lên nhau. Khi một mục gồm nhiều câu tiếng Việt, các câu được rải trong khoảng thời gian của mục đó theo tỉ lệ độ dài.

#### Scenario: Câu trước còn đang đọc
- **WHEN** câu trước chưa đọc xong tại thời điểm bắt đầu của câu sau
- **THEN** câu sau bắt đầu ngay sau khi câu trước kết thúc

#### Scenario: Mục có nhiều câu
- **WHEN** một mục dài 12 giây gồm hai câu tiếng Việt có độ dài gần bằng nhau
- **THEN** câu thứ hai bắt đầu ở khoảng giữa mục, không đọc dồn ở đầu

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

### Requirement: Rải bớt khoảng lặng
Khi câu đọc xong sớm hơn nhiều so với khoảng thời gian của nó, service SHALL kéo dài có giới hạn các chỗ ngắt tự nhiên bên trong câu, và MUST NOT chèn khoảng lặng vào giữa một từ.

#### Scenario: Câu có dấu phẩy và dư thời gian
- **WHEN** câu có hai chỗ ngắt ở dấu phẩy và còn dư 4 giây
- **THEN** hai chỗ ngắt dài hơn một chút và khoảng lặng ở cuối câu ngắn lại

### Requirement: Mốc thời gian thực tế
Cùng với audio, service SHALL lưu danh sách câu tiếng Việt với thời điểm bắt đầu và kết thúc thực tế theo thời gian video, để trình phát hiện chữ và chỉnh tiếng gốc đúng lúc.

#### Scenario: Câu bị đẩy trễ
- **WHEN** một câu bắt đầu trễ 0.8 giây so với dự kiến
- **THEN** mốc bắt đầu được lưu là thời điểm câu thật sự bắt đầu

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

### Requirement: Bỏ kết quả đã lỗi thời
Khi lời lồng tiếng hoặc giọng của một phần bị thay đổi hay bị xóa trong lúc service đang tạo giọng, kết quả cũ MUST NOT được lưu.

#### Scenario: Xóa lồng tiếng giữa chừng
- **WHEN** người dùng xóa lồng tiếng trong lúc service đang tạo giọng cho phần 2
- **THEN** audio của phần 2 không xuất hiện trên backend và service ngừng xử lý video đó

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
