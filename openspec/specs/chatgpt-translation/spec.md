# chatgpt-translation Specification

## Purpose

Dịch danh sách dòng phụ đề tiếng Anh sang tiếng Việt bằng cách tự động thao tác ChatGPT web (bản free): chia chunk, gửi từng chunk trong một cuộc trò chuyện tạm thời, kiểm tra kết quả, và điều phối luồng "Dịch" / "Dịch lại" với việc lưu theo từng chunk.

## Requirements

### Requirement: Chia chunk tại khoảng lặng
Hệ thống SHALL chia danh sách dòng nguồn thành các chunk liên tiếp, không chồng nhau, phủ hết mọi dòng. Ranh giới mỗi chunk MUST nằm tại khoảng lặng dài nhất giữa hai dòng liền kề trong một cửa sổ quanh kích thước chunk mục tiêu. Cùng một nguồn MUST luôn cho cùng một cách chia.

#### Scenario: Chia chunk
- **WHEN** nguồn có nhiều dòng hơn kích thước chunk mục tiêu
- **THEN** các chunk được đánh số từ 0, phủ hết các dòng 1..N, và mỗi ranh giới rơi vào khoảng lặng lớn nhất trong cửa sổ cho phép

#### Scenario: Nguồn ngắn
- **WHEN** số dòng nguồn không vượt quá cửa sổ của một chunk
- **THEN** hệ thống tạo đúng một chunk

#### Scenario: Chia lại cùng nguồn
- **WHEN** chia chunk hai lần trên cùng một danh sách dòng nguồn
- **THEN** hai lần cho cùng số chunk và cùng ranh giới

### Requirement: Mỗi chunk dịch trong một cuộc trò chuyện tạm thời riêng
Hệ thống SHALL dịch mỗi chunk bằng cách mở một cuộc trò chuyện tạm thời mới trên ChatGPT web, gửi đúng một prompt và đọc câu trả lời hoàn chỉnh. Cuộc trò chuyện MUST NOT được dùng lại cho chunk khác. Các chunk MUST được dịch tuần tự theo thứ tự tăng dần.

#### Scenario: Dịch một chunk
- **WHEN** hệ thống bắt đầu dịch chunk k
- **THEN** một cuộc trò chuyện tạm thời mới được mở, prompt của chunk k được gửi, và câu trả lời chỉ được đọc sau khi ChatGPT trả lời xong

#### Scenario: Không chạy song song
- **WHEN** chunk k đang được dịch
- **THEN** chunk k+1 chưa được gửi cho đến khi chunk k hoàn tất (thành công hoặc thất bại hẳn)

### Requirement: Prompt kèm ngữ cảnh
Prompt của mỗi chunk SHALL gồm tiêu đề video, hướng dẫn định dạng đầu ra, và các dòng cần dịch kèm số thứ tự toàn cục. Với chunk k > 0, prompt MUST kèm thêm vài dòng cuối của chunk k-1 (tiếng Anh và bản tiếng Việt đã dịch) làm ngữ cảnh, đánh dấu rõ là không cần dịch lại.

#### Scenario: Chunk đầu
- **WHEN** xây prompt cho chunk 0
- **THEN** prompt không có phần ngữ cảnh của chunk trước

#### Scenario: Chunk sau
- **WHEN** xây prompt cho chunk k > 0 và chunk k-1 đã có bản dịch
- **THEN** prompt chứa vài dòng cuối của chunk k-1 cùng bản dịch, được đánh dấu là ngữ cảnh

### Requirement: Dịch 1:1 cho phụ đề do người làm
Với nguồn loại `manual`, câu trả lời SHALL chứa đúng một dòng dịch `[n] <văn bản>` cho mỗi số thứ tự n của chunk. Mỗi dòng phụ đề tiếng Việt MUST giữ nguyên mốc thời gian của dòng nguồn n.

#### Scenario: Kết quả hợp lệ
- **WHEN** câu trả lời chứa đúng các số thứ tự của chunk, mỗi số một lần, văn bản không rỗng
- **THEN** mỗi dòng dịch được gán `start_ms`/`end_ms` của dòng nguồn cùng số

#### Scenario: Thiếu hoặc thừa dòng
- **WHEN** câu trả lời thiếu một số thứ tự, lặp số, hoặc có số nằm ngoài chunk
- **THEN** kết quả bị coi là không hợp lệ

### Requirement: Ghép câu và dịch cho phụ đề tự động
Với nguồn loại `asr`, câu trả lời SHALL gồm các mục `[a-b] <văn bản>` (hoặc `[a] <văn bản>` khi a = b). Mỗi mục là một câu tiếng Việt ghép từ các dòng nguồn a..b. Các khoảng MUST tăng dần, liền nhau, không chồng nhau và phủ hết mọi dòng của chunk. Dòng tiếng Việt có `start_ms` của dòng a và `end_ms` của dòng b.

#### Scenario: Kết quả hợp lệ
- **WHEN** chunk gồm dòng 41..45 và câu trả lời là `[41-43] ...` và `[44-45] ...`
- **THEN** hệ thống tạo hai dòng tiếng Việt với thời gian lần lượt từ `start(41)` đến `end(43)` và từ `start(44)` đến `end(45)`

#### Scenario: Khoảng bị hở hoặc chồng
- **WHEN** câu trả lời bỏ sót một dòng nguồn, có hai khoảng chồng nhau, hoặc các khoảng không theo thứ tự tăng dần
- **THEN** kết quả bị coi là không hợp lệ

#### Scenario: Câu quá dài
- **WHEN** một khoảng vượt giới hạn số dòng nguồn hoặc thời lượng tối đa cho một câu
- **THEN** hệ thống MUST tự tách khoảng đó thành nhiều dòng tiếng Việt, mỗi dòng không vượt giới hạn, bằng cách chia câu dịch theo từ, tỉ lệ với độ dài văn bản nguồn và ưu tiên cắt sau dấu câu
- **AND** kết quả không bị coi là không hợp lệ chỉ vì lý do này

### Requirement: Retry khi kết quả không hợp lệ
Hệ thống SHALL thử dịch lại một chunk trong một cuộc trò chuyện tạm thời mới khi kết quả không hợp lệ, hoặc khi thao tác ChatGPT thất bại (hết thời gian chờ, không tìm thấy ô nhập, bị giới hạn). Số lần thử MUST có giới hạn. Hết số lần thử thì hệ thống MUST dừng toàn bộ lượt dịch và báo lỗi kèm số thứ tự chunk.

#### Scenario: Thành công ở lần thử lại
- **WHEN** lần đầu kết quả chunk k không hợp lệ và lần thứ hai hợp lệ
- **THEN** chunk k được coi là dịch thành công và lượt dịch tiếp tục

#### Scenario: Hết số lần thử
- **WHEN** chunk k thất bại ở mọi lần thử
- **THEN** lượt dịch dừng lại, các chunk sau không được gửi, và người dùng thấy lỗi tại chunk k

#### Scenario: Cần thao tác của người dùng
- **WHEN** ChatGPT web yêu cầu đăng nhập, xác minh captcha, hoặc báo hết giới hạn
- **THEN** lượt dịch dừng lại và người dùng được báo rõ lý do

### Requirement: Lưu ngay sau mỗi chunk
Hệ thống SHALL gửi kết quả của từng chunk lên backend ngay khi chunk đó dịch thành công, trước khi bắt đầu chunk tiếp theo.

#### Scenario: Lỗi giữa chừng
- **WHEN** chunk 0 và 1 đã dịch xong, còn chunk 2 thất bại hẳn
- **THEN** chunk 0 và 1 đã được lưu trên backend và video ở trạng thái `partial`

### Requirement: Hành động "Dịch"
Khi người dùng bấm "Dịch", hệ thống SHALL chỉ dịch những chunk chưa được lưu trên backend, với điều kiện mã nhận diện nguồn hiện tại trùng với mã đã lưu. Nếu chưa có dữ liệu thì dịch từ chunk 0. Nếu mã nguồn khác mã đã lưu thì MUST xử lý như "Dịch lại".

#### Scenario: Dịch tiếp
- **WHEN** video ở trạng thái `partial` với chunk 0..1 đã lưu và cùng mã nguồn
- **THEN** hệ thống bắt đầu dịch từ chunk 2 và không gửi lại chunk 0..1

#### Scenario: Nguồn đã đổi
- **WHEN** video ở trạng thái `partial` nhưng mã nguồn hiện tại khác mã đã lưu
- **THEN** hệ thống xóa dữ liệu cũ và dịch lại từ chunk 0

### Requirement: Hành động "Dịch lại"
Khi người dùng bấm "Dịch lại", hệ thống SHALL xóa toàn bộ chunk đã lưu của video trên backend trước, rồi mới dịch lại từ chunk 0 như một video chưa từng dịch.

#### Scenario: Dịch lại video đã xong
- **WHEN** người dùng bấm "Dịch lại" trên video ở trạng thái `done`
- **THEN** mọi chunk cũ bị xóa, video chuyển sang `translating`, và việc dịch bắt đầu từ chunk 0

#### Scenario: Dịch lại thất bại giữa chừng
- **WHEN** đang "Dịch lại" thì chunk 2 thất bại hẳn
- **THEN** chỉ còn các chunk mới 0..1 trên backend, bản cũ không được khôi phục, và video ở trạng thái `partial`

### Requirement: Một lượt dịch tại một thời điểm
Hệ thống SHALL chỉ chạy tối đa một lượt dịch tại một thời điểm. Khi đang có lượt dịch chạy, yêu cầu dịch khác MUST bị từ chối kèm thông báo.

#### Scenario: Bấm dịch video khác khi đang bận
- **WHEN** đang dịch video A và người dùng bấm "Dịch" trên video B
- **THEN** yêu cầu cho video B bị từ chối và người dùng được báo đang có lượt dịch khác
