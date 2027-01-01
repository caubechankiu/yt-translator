# dubbing-script Specification

## Purpose

Tạo lời lồng tiếng tiếng Việt gồm những câu nói trọn vẹn, có mốc thời gian, từ phụ đề tiếng Anh đã lưu, bằng hai lượt ChatGPT web cho mỗi phần của video.

## Requirements

### Requirement: Điều kiện tạo lời lồng tiếng
Hệ thống SHALL chỉ tạo lời lồng tiếng cho video có phụ đề ở trạng thái `done`, và MUST dùng lời gốc tiếng Anh đã lưu trên backend, không tải lại phụ đề từ YouTube. Việc này áp dụng cho cả nguồn `manual` và `asr`. Phụ đề tiếng Việt hiện có MUST NOT bị thay đổi.

#### Scenario: Video đã dịch từ trước
- **WHEN** người dùng tạo lồng tiếng cho một video `done` đã dịch trước khi có tính năng này
- **THEN** lời lồng tiếng được tạo từ lời gốc đã lưu và phụ đề của video giữ nguyên

#### Scenario: Video dịch dở
- **WHEN** video đang ở trạng thái `partial`
- **THEN** hệ thống từ chối tạo lồng tiếng và báo cần dịch xong phụ đề trước

### Requirement: Chia phần không cắt giữa câu
Hệ thống SHALL chia lời gốc thành các phần liên tiếp, phủ hết lời gốc, và cắt tại chỗ kết thúc câu khi có dấu câu. Khi không có dấu câu để cắt, hệ thống cắt tại khoảng lặng, và câu còn dở ở cuối phần MUST được chuyển sang đầu phần sau. Cùng một lời gốc MUST luôn cho cùng số phần và cùng vị trí cắt dự kiến.

#### Scenario: Lời gốc có dấu câu
- **WHEN** gần kích thước phần mục tiêu có một chỗ kết thúc câu, kể cả ở giữa một dòng phụ đề
- **THEN** ranh giới phần nằm ngay sau chỗ kết thúc câu đó

#### Scenario: Lời gốc không có dấu câu
- **WHEN** phần k bị cắt tại khoảng lặng và câu cuối sau khi ghép còn dở
- **THEN** câu dở đó không thuộc phần k mà được ghép cùng phần k+1

### Requirement: Lượt ghép câu
Với mỗi phần, hệ thống SHALL gửi lời gốc cho ChatGPT để ghép thành các câu tiếng Anh hoàn chỉnh trước khi dịch. Yêu cầu gửi đi MUST nêu rõ: bỏ từ đệm và chỗ nói vấp, lược bỏ ý bị bỏ lửng, tách câu quá dài, giữ nguyên từ ngữ và thứ tự, không tóm tắt.

#### Scenario: Câu nói rất dài
- **WHEN** lời gốc có một câu nói liên tục hơn 60 giây
- **THEN** kết quả gồm nhiều câu tiếng Anh ngắn hơn, theo đúng thứ tự người nói

### Requirement: Mốc thời gian của câu
Hệ thống SHALL tự xác định thời điểm bắt đầu của mỗi câu bằng cách đối chiếu từ ngữ của câu với lời gốc, không dựa vào số dòng hay thời gian do ChatGPT cung cấp. Mỗi câu kéo dài đến khi câu kế tiếp bắt đầu, hoặc đến hết phần.

#### Scenario: Câu bắt đầu giữa một dòng phụ đề
- **WHEN** dòng gốc là "engineering. And when you see agents" và câu được ghép bắt đầu bằng "And when you see"
- **THEN** thời điểm bắt đầu của câu nằm bên trong dòng đó, không phải ở đầu dòng

### Requirement: Kiểm tra kết quả ghép câu
Kết quả ghép câu SHALL chỉ được chấp nhận khi: ít nhất 85% số từ trả về khớp với lời gốc, lời gốc không bị mất một phần đáng kể, và mọi câu đều có thời điểm bắt đầu tăng dần. Một câu không quá 5 từ mà không đối chiếu được thời điểm bắt đầu SHALL được gộp vào câu ngay trước nó, thay vì làm cả kết quả không hợp lệ.

#### Scenario: Lời chen ngang
- **WHEN** lời gốc là "books you'd read / That's right. / as a kid" và ChatGPT trả về "…books you'd read as a kid." rồi đến "That's right."
- **THEN** "That's right." được gộp vào câu trước và kết quả vẫn hợp lệ

#### Scenario: Câu dài không có trong lời gốc
- **WHEN** một câu dài hơn 5 từ không đối chiếu được với lời gốc
- **THEN** kết quả bị coi là không hợp lệ

#### Scenario: ChatGPT diễn đạt lại
- **WHEN** chỉ 70% số từ trong kết quả khớp với lời gốc
- **THEN** kết quả bị coi là không hợp lệ

#### Scenario: ChatGPT tóm tắt
- **WHEN** mọi từ trả về đều khớp nhưng phần lớn lời gốc bị bỏ qua
- **THEN** kết quả bị coi là không hợp lệ

### Requirement: Dự phòng khi ghép câu thất bại
Khi lượt ghép của một phần không hợp lệ ở mọi lần thử, hệ thống SHALL tự tách câu theo dấu câu và độ dài cho riêng phần đó rồi tiếp tục lượt dịch. Cả video MUST NOT bị dừng chỉ vì lý do này.

#### Scenario: Ghép câu sai ba lần
- **WHEN** lượt ghép của phần 4 không hợp lệ ở cả ba lần thử
- **THEN** phần 4 dùng các câu do hệ thống tự tách, được dịch tiếp, và phần 5 vẫn được xử lý

### Requirement: Lượt dịch lời lồng tiếng
Với mỗi phần, hệ thống SHALL gửi các câu đã ghép, mỗi câu kèm số ký tự tối đa tính theo thời lượng, và nhận về đúng một mục tiếng Việt cho mỗi câu. Yêu cầu gửi đi MUST nêu rõ: viết như lời nói, câu trọn ý, xưng "tôi" và gọi "bạn", không thêm ý. Với phần k > 0 MUST kèm vài câu cuối của phần trước làm ngữ cảnh.

#### Scenario: Kết quả hợp lệ
- **WHEN** phần có 5 câu và câu trả lời có đúng các mục [1] đến [5], không mục nào rỗng
- **THEN** mỗi mục tiếng Việt nhận khoảng thời gian của câu tiếng Anh cùng số

#### Scenario: Thiếu mục
- **WHEN** câu trả lời thiếu mục [3]
- **THEN** kết quả bị coi là không hợp lệ

#### Scenario: Dài hơn số ký tự tối đa
- **WHEN** một mục dài hơn số ký tự tối đa nhưng các điều kiện khác đều đạt
- **THEN** kết quả vẫn được chấp nhận, và độ dài được xử lý khi tạo giọng

### Requirement: Cuộc trò chuyện và thử lại
Mỗi lượt ghép hoặc dịch SHALL dùng một cuộc trò chuyện tạm thời mới và được thử tối đa 3 lần. Khi lượt dịch thất bại ở mọi lần thử, hoặc khi ChatGPT cần người dùng thao tác (đăng nhập, captcha, hết giới hạn), hệ thống MUST dừng và báo lý do kèm số phần.

#### Scenario: Hết giới hạn ChatGPT
- **WHEN** ChatGPT báo hết giới hạn ở lượt ghép của phần 7
- **THEN** hệ thống dừng ngay, không dùng cách tách dự phòng, và người dùng thấy lỗi ở phần 7

### Requirement: Lưu sau mỗi lượt và làm tiếp
Hệ thống SHALL lưu kết quả lên backend ngay sau mỗi lượt ghép và mỗi lượt dịch. Khi chạy lại trên cùng lời gốc, hệ thống MUST bỏ qua các lượt đã lưu. Nếu lời gốc đã thay đổi thì lồng tiếng cũ MUST bị xóa và làm lại từ đầu.

#### Scenario: Gián đoạn giữa hai lượt
- **WHEN** phần 3 đã lưu kết quả ghép nhưng chưa dịch, rồi trình duyệt bị đóng
- **THEN** lần chạy sau bắt đầu từ lượt dịch của phần 3, không ghép lại các phần 0 đến 3

### Requirement: Không chạy cùng lúc với dịch phụ đề
Hệ thống SHALL chỉ chạy tối đa một lượt dùng ChatGPT tại một thời điểm, tính chung cho dịch phụ đề và tạo lời lồng tiếng. Yêu cầu đến sau MUST bị từ chối kèm thông báo.

#### Scenario: Đang tạo lời lồng tiếng
- **WHEN** đang tạo lời lồng tiếng cho video A và người dùng bấm "Dịch" trên video B
- **THEN** yêu cầu cho video B bị từ chối và người dùng được báo lý do
