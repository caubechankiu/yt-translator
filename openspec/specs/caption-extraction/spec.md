# caption-extraction Specification

## Purpose

Xác định track phụ đề nguồn phù hợp cho một video YouTube và lấy nội dung phụ đề thành danh sách dòng có mốc thời gian, làm đầu vào cho bước dịch.

## Requirements

### Requirement: Bỏ qua video đã có phụ đề tiếng Việt do người làm
Hệ thống SHALL coi video là "không cần dịch" khi video có track phụ đề tiếng Việt do người làm (không phải tự động), và MUST NOT bắt đầu dịch video đó.

#### Scenario: Video có phụ đề VI do người làm
- **WHEN** người dùng mở video có track phụ đề tiếng Việt loại người làm
- **THEN** hệ thống báo video đã có phụ đề tiếng Việt và không cho phép dịch

#### Scenario: Video chỉ có phụ đề VI tự động
- **WHEN** video chỉ có track tiếng Việt loại tự động (ASR) và có track tiếng Anh
- **THEN** hệ thống không coi đó là phụ đề tiếng Việt do người làm và vẫn cho phép dịch

### Requirement: Bỏ qua video không có phụ đề tiếng Anh
Hệ thống SHALL coi video là "không dịch được" khi video không có bất kỳ track phụ đề tiếng Anh nào, kể cả do người làm lẫn tự động.

#### Scenario: Không có track tiếng Anh
- **WHEN** người dùng mở video không có track tiếng Anh nào
- **THEN** hệ thống báo video không có phụ đề tiếng Anh và không cho phép dịch

### Requirement: Ưu tiên chọn track nguồn
Khi được phép dịch, hệ thống SHALL chọn track tiếng Anh do người làm nếu có; nếu không có thì chọn track tiếng Anh tự động (ASR). Các biến thể tiếng Anh theo vùng (ví dụ `en-US`, `en-GB`) MUST được coi là tiếng Anh.

#### Scenario: Có cả EN người làm và EN tự động
- **WHEN** video có cả track tiếng Anh do người làm và track tiếng Anh tự động
- **THEN** hệ thống chọn track tiếng Anh do người làm và ghi nhận loại nguồn là `manual`

#### Scenario: Chỉ có EN tự động
- **WHEN** video chỉ có track tiếng Anh tự động
- **THEN** hệ thống chọn track đó và ghi nhận loại nguồn là `asr`

#### Scenario: EN theo vùng
- **WHEN** video chỉ có track do người làm với mã `en-GB`
- **THEN** hệ thống chọn track đó làm nguồn loại `manual`

### Requirement: Lấy nội dung phụ đề thành danh sách dòng
Hệ thống SHALL lấy nội dung track nguồn và chuyển thành danh sách dòng theo thứ tự thời gian. Mỗi dòng gồm số thứ tự liên tục bắt đầu từ 1, thời điểm bắt đầu và kết thúc (mili giây), và văn bản tiếng Anh. Dòng có văn bản rỗng MUST bị loại bỏ.

#### Scenario: Lấy phụ đề thành công
- **WHEN** track nguồn được tải thành công
- **THEN** hệ thống tạo danh sách dòng với số thứ tự 1..N, mỗi dòng có `start_ms`, `end_ms` và văn bản không rỗng

#### Scenario: Không tải được phụ đề
- **WHEN** không tải được nội dung track nguồn, hoặc nội dung trả về rỗng
- **THEN** hệ thống báo lỗi "không lấy được phụ đề" và không bắt đầu dịch

### Requirement: Nhận diện track nguồn
Hệ thống SHALL tạo một mã nhận diện track nguồn từ ngôn ngữ, loại track và nội dung đã lấy được. Cùng một nội dung nguồn MUST cho cùng một mã; nội dung nguồn khác nhau MUST cho mã khác nhau.

#### Scenario: Cùng nguồn
- **WHEN** lấy cùng một track hai lần mà nội dung không đổi
- **THEN** hai lần cho cùng một mã nhận diện

#### Scenario: Nguồn thay đổi
- **WHEN** video có thêm track tiếng Anh do người làm sau lần lấy trước (lần trước dùng ASR)
- **THEN** mã nhận diện mới khác với mã của lần trước
