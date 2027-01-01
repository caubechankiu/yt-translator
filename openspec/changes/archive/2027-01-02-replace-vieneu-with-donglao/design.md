# Design

## Context

Động lực xem ở `proposal.md`, hành vi xem ở `specs/`.

- `worker.py` và `render.py` chỉ dùng engine qua `voices()` và `speak(text, voice)`. `speak` phải trả sóng âm mono 48 kHz (`audio.SAMPLE_RATE`).
- Tên giọng được lưu trong `dubbings.voice` và trong cấu hình extension. HTTP API trả danh sách tên.
- DongLao xuất 24 kHz.

Kết quả thử trên Mac M1 16 GB (2027-01-01, 6 câu tiếng Việt, một lượt):

| | VieNeu 3.9.2 | DongLao v1 ONNX | DongLao v1 Rust |
|---|---|---|---|
| RTF | 0.296 | 0.088 | 0.183 |
| Nạp model | 6.3 giây | 0.7 giây | 0.5 giây |
| RAM tối đa | 1505 MB | 472 MB | 410 MB |

RTF ở bảng chưa gồm AudioSR; bước đó thêm khoảng 0.013.

Tổng thời lượng đọc 6 câu, để so tốc độ nói:

| Giọng | Tổng | So với Hải Đăng |
|---|---|---|
| Hải Đăng (VieNeu) | 31.26 giây | 1.00 |
| Giọng clone, mẫu nguyên bản | 32.70 giây | 1.05 |
| Giọng clone, mẫu đã rút ngắn khoảng lặng | 31.51 giây | 1.01 |

Người dùng đã nghe giọng clone và chọn dùng. Cả hai bản clone đó đều đã nâng lên 48 kHz bằng AudioSR. Chưa thử với một video đầy đủ.

## Goals / Non-Goals

**Goals:**
- Chỉ thay phần sau giao diện của engine; không đổi cách đặt câu (trừ tốc độ tối thiểu, mục 8), backend hay HTTP API.
- Giọng riêng là dữ liệu cá nhân: chỉ nằm trên máy, không vào git.

**Non-Goals:**
- Không giữ VieNeu làm phương án chọn được.
- Không đồng bộ giọng riêng giữa các máy.

## Decisions

### 1. DongLao v1, bản ONNX

Dùng `donglaotts[onnx,sr]==1.2.0`, model `DongLao/DongLao-TTS-v1-onnx`, cố định cả revision của model.

- Bản Rust chậm hơn khoảng 2 lần trên M1, vì ARM chưa được tối ưu.
- Bản PyTorch nặng hơn nhiều và không cần thiết trên CPU.
- v2 chưa phát hành trọng số. Giọng lưu cho v1 không dùng được với v2.
- Không giữ song song VieNeu: VieNeu cần `sea-g2p>=0.13.0`, còn DongLao khóa `0.10.0`.

### 2. Nâng lên 48 kHz trong engine

`speak()` nâng 24 kHz lên 48 kHz bằng AudioSR rồi mới trả về, nên các module khác không đổi. Đặt `TTS_SUPERRES=0` thì dùng `scipy.signal.resample_poly`, cho trường hợp giọng nghe bị gắt.

Phương án hạ cả pipeline xuống 24 kHz không được chọn: phải sửa `audio.py` và mất dải cao mà người dùng đã nghe và chấp nhận.

### 3. Giọng riêng là tệp `.npy`

- Lưu ở `apps/tts/voices/<tên>.npy`, thư mục này nằm trong `.gitignore`. Tên tệp là tên giọng.
- Tên được chuẩn hóa Unicode NFC cả khi lưu lẫn khi đọc, vì tên tệp trên macOS có thể ở dạng NFD và so sánh với tên trong database sẽ sai.
- Tên không rỗng, tối đa 100 ký tự (giới hạn của backend), không chứa `/` và không bắt đầu bằng dấu chấm.
- `voices()` đọc lại thư mục mỗi lần gọi, nên giọng mới dùng được ngay.
- Nạp bằng `OnnxTTS.load_voice`, không dùng thẳng `np.load`: model cần mảng ba chiều `[1, frames, 64]`, còn tệp lưu hai chiều.

Phương án lưu giọng lên backend không được chọn: giọng chỉ cần ở nơi tạo audio, và là dữ liệu nhạy cảm.

### 4. Lệnh thêm giọng

```bash
uv run yt-tts-voice "Giọng của tôi" ~/duong-dan/ghi-am.mp3    # thêm --force để ghi đè
```

1. Đọc tệp bằng ffmpeg (đã là phụ thuộc sẵn có), đổi sang mono 24 kHz.
2. Rút mỗi khoảng lặng dài hơn 0.25 giây xuống còn khoảng 0.15 giây.
3. Từ chối nếu còn dưới 3 giây tiếng nói.
4. Mã hóa bằng `VoiceEncoder` và ghi tệp. Ghi qua tệp tạm rồi đổi tên, để lỗi giữa chừng không làm hỏng giọng cũ.

Model chỉ dùng tối đa 5 giây tham chiếu, nên rút khoảng lặng giúp chứa được nhiều tiếng nói hơn. Trong thử nghiệm, bước này đưa tổng thời lượng từ 1.05 về 1.01 lần Hải Đăng; người dùng không nghe ra khác biệt về chất giọng.

Không thêm endpoint HTTP cho việc này, để service không phải nhận tệp tải lên.

### 5. Tên giọng có sẵn

Dùng tên hiển thị ("Chiến Điền") thay vì id (`chien-dien`), giống cách hiện tại, và engine tự tra ngược ra id. 655 tên trong bản 1.2.0 không trùng nhau. Chỉ lấy giọng có `lang == "vi"`, xếp theo tên.

### 6. Seed và độ dài đuôi

`seed=0` cho mọi câu. Giữ `eos_countdown` mặc định: giá trị 4 kéo dài đuôi, và theo changelog của DongLao dễ để lại tạp âm. Sáu câu ngắn thử với 4 seed không có dấu hiệu bị cụt.

Câu một từ thì có thể không ra tiếng (xem "Kết quả với video thật"). Khi một câu có dưới 0.1 giây tiếng, engine đọc lại câu đó với `eos_threshold=2` và cùng seed. Các câu khác giữ nguyên ngưỡng mặc định `-4`, vì ngưỡng cao có thể kéo dài đuôi. Phương án đọc liền với câu sau không được chọn: hai câu sẽ chung một mốc thời gian, và câu cuối phần không có gì để ghép.

### 7. Video và cấu hình cũ

- Extension đã lưu "Hải Đăng" thì giữ nguyên giá trị đó. Trang tùy chọn đã có sẵn cảnh báo giọng không còn trong danh sách, và người dùng chọn lại một lần. Không tự chuyển, vì spec không cho tự đổi giọng.
- Video làm dở bằng "Hải Đăng" không làm tiếp được, vì làm tiếp luôn giữ giọng cũ của video. Thông báo hiện tại chỉ bảo chọn lại giọng, chưa đủ. Thông báo mới nêu hai bước: chọn giọng ở trang tùy chọn, rồi bấm **Tạo lại bằng giọng …** trên YouTube. Nếu không có nút đó (video chưa có lời nào) thì xóa lồng tiếng và tạo mới.

### 8. Tốc độ đọc tối thiểu 1.1x

Trước đây câu dư thời gian bị kéo chậm tới 0.92x. Với "Giọng của tôi", 80/100 câu đo được bị đọc chậm hơn giọng gốc, và người dùng thấy hơi chậm. Người dùng chọn `MIN_TEMPO = 1.1`; mức tối đa giữ nguyên 1.3x. Đánh đổi: câu xong sớm hơn nên có nhiều khoảng trống hơn, vì mốc bắt đầu vẫn bám theo video.

## Risks / Trade-offs

- [Giọng riêng bị mất khi xóa thư mục hoặc đổi máy] → README nhắc giữ bản ghi âm gốc; tạo lại bằng một lệnh.
- [Ghi đè giọng riêng không làm audio cũ được tạo lại, vì database chỉ lưu tên] → README hướng dẫn đặt tên mới khi muốn tạo lại audio cũ.
- [AudioSR sinh ra dải trên 12 kHz và có thể nghe gắt] → Tắt bằng `TTS_SUPERRES=0`.
- [Câu có số và chữ viết tắt đọc lâu hơn: 1.06 lần Hải Đăng ở câu có "GPT-4", "86.4%", "MMLU"] → Vẫn trong mức tăng tốc 1.3x; kiểm tra lại với video thật.
- [Model giới hạn khoảng 20 giây mỗi câu] → `synthesize_long` tự tách câu dài; kiểm tra bằng một câu dài trong test cần model.
- [Dự án DongLao còn mới, giọng có sẵn từng bị thay hết ở bản 1.0.3] → Cố định phiên bản gói và revision model.
- [Clone giọng người khác khi chưa được đồng ý] → README nhắc chỉ dùng giọng đã được phép.

## Migration Plan

1. Dừng service, chạy `uv sync` trong `apps/tts`.
2. Tạo "Giọng của tôi" bằng lệnh ở mục 4, rồi khởi động service.
3. Nạp lại extension, chọn "Giọng của tôi" ở trang tùy chọn.

Không cần deploy backend hay chạy migration. Rollback: quay lại commit trước, chạy `uv sync` và chọn lại giọng cũ. Video tạo bằng giọng mới vẫn nghe được.

## Kết quả với video thật

Video `S3NO9K2mSmU` (13,6 phút, 5 phần), tạo lại từ lời đã có bằng "Giọng của tôi" ngày 2027-01-01. Không dùng ChatGPT.

| | Hải Đăng (VieNeu) | Giọng của tôi (DongLao) |
|---|---|---|
| Phần có audio | 5/5 | 5/5 |
| RTF (thời gian tạo / thời lượng phần, gồm AudioSR và nén) | không đo | 0.11 |
| Câu tràn khỏi phần | không đo | 0 |
| Khoảng lặng dài nhất | 7.66 giây | 8.28 giây |
| Khoảng lặng trên 2 giây | 21 | 27 |
| Câu có tiếng | 169/169 | 169/169 |

Lượt đầu chỉ có 167/169 câu có tiếng: cả hai câu thiếu đều là "Không.". Với câu một từ, model có thể báo kết thúc ngay ở khung thứ hai (0.16 giây), nên
audio rỗng. Thử 7 câu rất ngắn với 8 seed bằng "Giọng của tôi": ngưỡng kết thúc mặc định (`eos_threshold=-4`) thường mất
tiếng, còn `eos_threshold=2` có tiếng ở cả 56 lượt. Bảng trên là lượt thứ hai, sau khi thêm bước đọc lại ở mục 6; 167 câu kia
giữ nguyên mốc thời gian.

Còn hạn chế: bước đọc lại chỉ nhận ra câu mất hẳn tiếng, không nhận ra câu rất ngắn bị mất một phần, như "Không, không.".

Nhận xét của người dùng (2027-01-01), sau khi được mời nghe trên Chrome và điện thoại và hỏi về chất giọng, độ gắt, câu
ngắn, số và từ tiếng Anh: "oke rồi". Người dùng chấp nhận chung, không nêu nhận xét riêng cho từng mục. Giữ AudioSR bật mặc định.

Sau khi nâng tốc độ tối thiểu lên 1.1x (mục 8), cùng video đó: 169/169 câu có tiếng, 0 câu tràn khỏi phần, khoảng lặng dài
nhất 9.01 giây (trước là 8.28), 44 khoảng lặng trên 2 giây (trước là 27).
