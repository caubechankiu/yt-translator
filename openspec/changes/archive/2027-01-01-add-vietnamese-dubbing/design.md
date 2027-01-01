# Design

## Context

Động lực và phạm vi xem ở `proposal.md`; hành vi chi tiết xem ở `specs/`.

Hiện trạng liên quan:
- Extension điều phối ChatGPT web theo từng chunk, lưu ngay sau mỗi chunk (`apps/extension/src/lib/translator.ts`), và chỉ cho một lượt chạy (`manager.ts`).
- Backend là Next.js trên Vercel, nối thẳng Postgres của Supabase, xác thực bằng `x-api-key`. Cột `chunks.source_lines` đã lưu toàn bộ lời gốc tiếng Anh.
- Vercel giới hạn body request/response 4.5 MB và không phù hợp để chạy model TTS.
- Máy tạo giọng là Mac M1 16 GB. VieNeu-TTS v3 Turbo chạy bằng ONNX trên CPU.

Kết quả thử nghiệm (2027-01-01, dữ liệu thật của người dùng):

| Điều đã thử | Kết quả |
|---|---|
| Tốc độ v3 Turbo trên M1 | RTF khoảng 0.30, nạp model khoảng 6 giây |
| Tốc độ đọc của giọng Hải Đăng | khoảng 21 ký tự/giây |
| Đọc thẳng phụ đề | Ngắt giữa câu, người dùng không chấp nhận |
| ChatGPT vừa ghép vừa dịch, tự ghi số dòng và từ neo | Neo sai vào đầu dòng, có câu cụt |
| ChatGPT dịch 1:1 các câu đã ghép | Đúng định dạng 5/5 và 12/12 mục |
| ChatGPT ghép một câu nói 63 giây | 96% từ khớp, 12/12 câu tìm được mốc, đúng thứ tự |
| Code tách đoạn đó ở liên từ rồi dịch | 2 chỗ sai nghĩa |

Mẫu thử nhỏ (hai đoạn dưới 80 giây), nên các ngưỡng dưới đây là giá trị khởi đầu.

Kết quả thử rủi ro trên Chrome 159, macOS (2027-01-01, task 1.2):

| Điều đã thử | Kết quả |
|---|---|
| Phát Blob URL trong content script trên youtube.com | Được, CSP không chặn; không cần offscreen document |
| Đặt `video.volume = 0.15` | YouTube không đặt lại trong 5 giây theo dõi |
| Background gọi `http://localhost` | Được, 41 ms, không có hộp hỏi quyền |
| Tua tới đoạn chưa tải | Video đứng yên dù `paused = false`, nên trình phát phải tự phát hiện đứng hình |

Kết quả trên Chrome Android thật với YouTube IFrame Player (2027-01-01, task 1.1), do người dùng nghe và trả lời:

| Mục | Kết quả |
|---|---|
| Phát song song hai nguồn âm thanh | Được |
| `setVolume(15)` | Tiếng video nhỏ hẳn, giọng Việt vẫn rõ |
| `mute` / `unMute` | Được |
| Tua | Cả hai phát tiếp; player báo đang chờ dữ liệu (`state = 3`) trước khi chạy lại |
| Tốc độ 1.5x | Cả hai nhanh lên, giọng không bị the thé |

Kết luận: dùng đúng phương án chính, `setVolume` ở mức 15%. Tắt hẳn tiếng gốc chỉ dùng cho thiết bị mà `setVolume` không có tác dụng.

Kết quả video đầy đủ đầu tiên, `S3NO9K2mSmU`, nguồn `asr`, 5 phần (2027-01-01, task 8.1):

| Chỉ số | Kết quả |
|---|---|
| Từ trả về khớp lời gốc, phần 1–4 | 98.8–100% |
| Từ gốc được giữ, phần 1–4 | 93–97% |
| Phần phải dùng dự phòng | 1/5 (phần 5, nhiều khả năng do lời chen ngang) |
| Tạo giọng | 815 giây audio trong 214 giây (RTF 0.26) |
| Dung lượng | 3.1 MB |
| Khoảng lặng dài nhất | 7.5 giây |
| Số lượt chat | Không ghi lại được; tối thiểu 10, cộng các lần thử lại ở phần 5 |

Kết quả video `manual` đầu tiên, `vFYVF7IC8Zw`, 8 phần, 3303 giây (2027-01-01, task 8.1):

| Chỉ số | Kết quả |
|---|---|
| Từ trả về khớp lời gốc, 7 phần do ChatGPT ghép | 93.6–97.5% (ngưỡng lúc chạy: 90%) |
| Từ gốc được giữ, 7 phần do ChatGPT ghép | 76–89% (ngưỡng 65%) |
| Phần phải dùng dự phòng | 1/8 (phần 6: lần 1 bỏ liên tiếp 32 từ gốc; lần 2 và 3 chỉ khớp 87.3% và 89.3%) |
| Dung lượng | 12.5 MB |
| Khoảng lặng dài nhất | 9.4 giây |
| Số lượt chat | 18 (tối thiểu 16, thêm 2 lần thử lại ở phần 6) |
| Thời gian tạo giọng | Không ghi lại được |

Chưa thử trên hệ thống thật, theo quyết định của người dùng (2027-01-01): ngắt rồi làm tiếp (task 8.2) và xóa lồng tiếng rồi tải lại PWA (task 7.3). Hai hành vi này mới được kiểm tra bằng test tự động. Quảng cáo thật cũng chưa được kiểm tra.

## Goals / Non-Goals

**Goals:**
- Mỗi bước tốn kém (ghép, dịch, tạo giọng) được lưu riêng, hỏng ở đâu thì làm tiếp ở đó.
- Điện thoại nghe được mà không cần máy Mac đang bật.
- Logic thuần (chia phần, dò mốc, kiểm tra, quyết định đồng bộ) nằm trong `packages/shared` để test không cần trình duyệt.

**Non-Goals:**
- Không tách giọng người nói khỏi nhạc nền, không khớp khẩu hình.
- Không đảm bảo hết khoảng lặng. Lời Việt thường ngắn hơn lời gốc có nhiều từ đệm.
- Không đóng gói service thành app hay tự khởi động cùng máy.

## Decisions

### 1. Kiến trúc

```
 Chrome trên Mac                                     Mac (loopback)
 +---------------------------+   POST /synthesize   +------------------+
 | Extension                 |--------------------->| apps/tts         |
 |  lượt 1: ghép câu         |                      |  VieNeu + ffmpeg |
 |  lượt 2: dịch             |                      +---+----------^---+
 +-------+-----------^-------+                          |          |
         | sentences |                            audio |          | lời
         | script    | trạng thái, audio                v          |
 +-------v-----------+----------------------------------+----------+---+
 | Next.js /api/videos/:id/dubbing                                     |
 |   Postgres: dubbings, dubbing_parts     Supabase Storage: *.webm    |
 +-------------------------------+-------------------------------------+
                                 | trạng thái, audio
                                 v
                          PWA trên Android
```

Backend là nơi giữ trạng thái duy nhất. Extension và service không trao đổi kết quả trực tiếp: extension chỉ "đánh thức" service sau mỗi lần lưu lời, còn service tự đọc phần đang chờ từ backend.

Phương án khác: dùng server OpenAI-compatible có sẵn của VieNeu và để extension xử lý audio. Không chọn vì server đó bỏ qua `speed`, chỉ xuất WAV/PCM, và service worker MV3 không hợp với việc chạy dài.

### 2. Chia phần

- Nối mọi dòng nguồn thành một dãy từ. Thời điểm của mỗi từ được nội suy theo vị trí ký tự trong dòng.
- Kích thước mục tiêu tương đương 70 dòng, cửa sổ ±15, giống phụ đề. Trong cửa sổ, chọn chỗ có `.`, `?`, `!` gần mục tiêu nhất. Không có thì chọn khoảng lặng lớn nhất.
- Vị trí cắt dự kiến chỉ phụ thuộc lời gốc, nên số phần cố định. Nếu cắt tại khoảng lặng, câu cuối do ChatGPT ghép được chuyển sang phần sau: `word_to` thực tế của phần k được lưu lại, và phần k+1 bắt đầu từ đó. Phần cuối cùng không chuyển gì.
- Vì phần k+1 phụ thuộc `word_to` của phần k, các phần được xử lý tuần tự.

### 3. Hai lượt ChatGPT cho mỗi phần

**Lượt 1, ghép câu.** Prompt đưa các dòng gốc không đánh số, nhận về `[n] câu tiếng Anh`. Người dùng đã chọn luôn chạy lượt này, kể cả khi lời gốc có dấu câu. Đổi lại là gấp đôi số lượt chat, nhưng chỉ có một luồng xử lý và câu đầu vào của lượt 2 sạch hơn.

**Dò mốc thời gian.** Chuẩn hóa từ (chữ thường, bỏ dấu câu) rồi so khớp dãy từ trả về với dãy từ gốc bằng thuật toán tìm khối khớp dài nhất. Mốc bắt đầu của câu là thời điểm từ khớp đầu tiên của nó.

Chấp nhận khi:
- Ít nhất 85% số từ trả về khớp lời gốc. Ban đầu là 90%, hạ xuống sau khi đoạn nói vấp nhiều của `vFYVF7IC8Zw` chỉ đạt 89.3%.
- Ít nhất 65% số từ gốc (không tính từ đệm) được phủ, và không có đoạn nào bị bỏ liên tiếp quá 25 từ. Trong thử nghiệm, ChatGPT giữ 193/233 từ.
- Mọi câu có mốc, tăng dần. Riêng câu tối đa 5 từ không dò được mốc thì gộp vào câu trước: đó thường là lời chen ngang mà ChatGPT đặt ra sau câu bị ngắt.

**Dự phòng bằng code.** Sau 3 lần không hợp lệ, hoặc lỗi thao tác không thuộc loại `needs_user`, cắt tại dấu kết câu, rồi cắt thêm ở liên từ khi đoạn dài hơn 6 giây. Chất lượng kém hơn (xem bảng thử nghiệm) nhưng không làm dừng video.

**Lượt 2, dịch.** Mỗi mục là `[n] (tối đa X ký tự) câu tiếng Anh`, với `X = max(15, thời lượng × 20)`. Dùng lại `parseResponse` và cách kiểm tra 1:1 của `validateManual`. Vượt X không bị coi là lỗi, vì ChatGPT đếm ký tự không chính xác và bước tạo giọng xử lý được. Dấu `...` ở cuối mục được đổi thành dấu chấm.

Dùng lại hàm gửi prompt, số lần thử và thời gian nghỉ hiện có. `TranslationManager` được tổng quát hóa để khóa chung cho cả dịch phụ đề và tạo lời.

### 4. Service tạo giọng (`apps/tts`)

- Python, quản lý bằng `uv`, cố định phiên bản `vieneu` (đã thử 3.9.2) vì danh sách giọng thay đổi theo phiên bản. HTTP bằng FastAPI, một worker và một hàng đợi.
- Endpoint: `GET /health` (không cần key), `GET /voices`, `POST /synthesize {videoId}`, `GET /status`.
- Lắng nghe ở `127.0.0.1`. Dùng chung `API_KEY` của backend qua header `x-api-key`, và không trả header CORS, để trang web lạ không gọi được. Extension gọi qua `http://localhost`, đã có trong `host_permissions`.
- Không tạo song song nhiều câu: tài liệu của VieNeu cho biết CPU chỉ đáp ứng khoảng một luồng fp32.

Xử lý một phần:

1. Tách mỗi mục thành các câu tiếng Việt, chia khoảng thời gian theo tỉ lệ ký tự.
2. Tạo giọng từng câu, cắt khoảng lặng ở hai đầu.
3. Đặt câu tại `max(mốc dự kiến, lúc câu trước kết thúc + 80 ms)`.
4. Chỉnh tốc độ bằng `atempo` trong khoảng 0.92–1.3x.
5. Còn dư hơn 0.5 giây thì kéo dài các chỗ ngắt có sẵn (im lặng từ 100 ms trở lên), mỗi chỗ thêm tối đa 0.45 giây.
6. Nếu câu cuối tràn khỏi phần, cho phép tới 1.6x. Vẫn tràn thì giảm nhỏ dần rồi cắt, và ghi cảnh báo vào log.
7. Trộn thành một file dài đúng bằng phần đó, nén Opus mono 32 kbps trong WebM.

Mỗi phần là một file có mốc 0 trùng đầu phần, nên trình phát chỉ cần `audio.currentTime = video.currentTime - part.start`. Phương án mỗi câu một file cho phép sửa lẻ từng câu, nhưng sinh hàng trăm file và request cho mỗi video.

### 5. Dữ liệu

```sql
create table yt_translator.dubbings (
  video_id     text primary key references yt_translator.videos on delete cascade,
  source_hash  text not null,
  total_parts  int  not null check (total_parts > 0),
  voice        text not null,
  status       text not null check (status in ('processing','partial','done')),
  last_error   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table yt_translator.dubbing_parts (
  video_id     text not null references yt_translator.dubbings on delete cascade,
  part_index   int  not null check (part_index >= 0),
  word_from    int  not null,
  word_to      int  not null,
  start_ms     int  not null,
  end_ms       int  not null,
  sentences    jsonb not null,   -- [{start_ms,end_ms,text}] tiếng Anh, từ lượt 1
  script       jsonb,            -- [{start_ms,end_ms,text}] tiếng Việt, từ lượt 2
  script_rev   uuid,             -- đổi mỗi khi lời hoặc giọng thay đổi
  cues         jsonb,            -- [{start_ms,end_ms,text}] theo mốc thực tế của audio
  audio_path   text,
  audio_bytes  int,
  updated_at   timestamptz not null default now(),
  primary key (video_id, part_index)
);
```

- `deleteChunks` xóa luôn dòng trong `dubbings`, vì dòng `videos` không bị xóa nên cascade không tự chạy.
- Audio nằm trong bucket private `dubbing`, đường dẫn `<video_id>/<script_rev>/<part>.webm`. Khóa theo `script_rev` nên file cũ không bao giờ bị phát nhầm.
- Khi xóa: xóa dữ liệu trong DB trước, rồi xóa mọi file có tiền tố `<video_id>/`. Nếu bước sau lỗi thì chỉ còn file mồ côi, được dọn ở lần xóa kế tiếp.
- Phương án lưu audio trong Postgres (`bytea`) bỏ được một credential, nhưng làm phình database. 32 kbps tương đương khoảng 14 MB mỗi giờ.

### 6. API

| Method | Path | Mục đích |
|---|---|---|
| GET | `/api/videos/:id/source` | Mọi dòng tiếng Anh đã lưu |
| GET | `/api/videos/:id/dubbing` | Trạng thái, các phần, `cues` |
| PUT | `/api/videos/:id/dubbing` | Khởi tạo, làm tiếp, hoặc đổi giọng |
| DELETE | `/api/videos/:id/dubbing` | Xóa lồng tiếng |
| POST | `/api/videos/:id/dubbing/finish` | Báo dừng vì lỗi |
| PUT | `/api/videos/:id/dubbing/parts/:i/sentences` | Lưu lượt 1 |
| PUT | `/api/videos/:id/dubbing/parts/:i/script` | Lưu lượt 2 |
| GET | `/api/videos/:id/dubbing/parts/:i/script` | Service đọc lời và `script_rev` |
| PUT | `/api/videos/:id/dubbing/parts/:i/audio` | Lưu audio và `cues`, kèm `script_rev` |
| GET | `/api/videos/:id/dubbing/parts/:i/audio` | Tải audio |

Audio đi qua API thay vì signed URL, để chỉ có một cơ chế xác thực. Mỗi phần khoảng 1–2 MB, dưới giới hạn của Vercel; API chặn ở 4 MB.

### 7. Phát và đồng bộ

- `packages/shared` có một hàm thuần: nhận thời điểm video, trạng thái phát, tốc độ, danh sách phần và `cues`; trả về phần cần phát, vị trí audio, có cần seek không, và mức tiếng gốc. Extension và PWA chỉ viết phần nối với player.
- Dùng phần tử `<audio>` với Blob URL vì có `preservesPitch`. Web Audio không giữ cao độ khi đổi tốc độ. Header `x-api-key` không gắn được vào `<audio src>`, nên audio được tải bằng `fetch`.
- Mức tiếng gốc khi có giọng Việt là 15% mức người dùng đặt, chuyển mức trong khoảng 300 ms. Trình phát ghi nhớ mức do chính nó đặt để phân biệt với thay đổi của người dùng.
- Extension: background tải audio rồi chuyển cho content script dạng base64, vì message của Chrome chỉ mang JSON. Nếu CSP của YouTube chặn Blob URL thì phát trong offscreen document.
- PWA: mở rộng `YTPlayer` với `setVolume`, `getVolume`, `mute`, `unMute`, `isMuted`, `getPlaybackRate`. Dùng lại vòng poll 150 ms của `Viewer.tsx`.
- Khi đang tạo dở, giao diện hỏi lại backend 5 giây một lần.

### 8. Cấu hình

| Nơi | Biến |
|---|---|
| Vercel | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DUBBING_BUCKET` |
| `apps/tts/.env` | `BACKEND_URL`, `API_KEY`, `PORT` |
| Options của extension | URL service, giọng đọc |

## Risks / Trade-offs

- [Android không phát ổn định hai nguồn âm thanh, hoặc `setVolume` không có tác dụng] → Thử ở task đầu tiên. Không giảm được âm lượng thì tắt tiếng gốc khi có giọng Việt. Không phát song song được thì dừng lại và xem lại phần PWA cùng người dùng.
- [CSP của YouTube chặn Blob URL, hoặc YouTube tự đặt lại `video.volume`] → Thử ở nhóm task đầu tiên; có phương án offscreen document.
- [Chrome chặn hoặc hỏi quyền khi extension gọi localhost] → Thử cùng lúc với mục trên và ghi cách cấp quyền vào README.
- [Gấp đôi lượt ChatGPT, chạm giới hạn bản free] → Lưu sau từng lượt và làm tiếp được. Nếu thường xuyên chạm giới hạn, có thể chỉ ghép những câu dài, không cần đổi dữ liệu.
- [Các ngưỡng 85%, 65%, 25 từ dựa trên mẫu nhỏ] → Đặt thành hằng số, ghi log tỉ lệ khớp của mỗi phần, và chỉnh sau khi chạy video đầy đủ.
- [`SUPABASE_SERVICE_ROLE_KEY` có toàn quyền trên project Supabase] → Chỉ đặt trên Vercel, chỉ dùng trong code phía server, không ghi log. Người dùng nên biết điều này trước khi cấu hình.
- [Vẫn còn khoảng lặng vài giây] → Tiếng gốc to dần lên trong khoảng lặng dài hơn 1.5 giây. Chưa thử với video thật.
- [Service bị tắt khi extension đang tạo lời] → Lời vẫn được lưu. Bấm "Làm tiếp" để tạo phần audio còn thiếu.
- [Đầy dung lượng Storage] → Có nút xóa lồng tiếng.

## Migration Plan

1. Chạy migration thêm hai bảng. Bảng cũ không đổi.
2. Tạo bucket private, đặt biến môi trường trên Vercel, rồi deploy `apps/web`.
3. Cài và chạy `apps/tts` trên Mac, rồi nạp lại extension.

Các video đã dịch dùng được ngay, không cần dịch lại. Rollback: deploy lại bản trước, rồi có thể xóa hai bảng mới và bucket; phụ đề không bị ảnh hưởng.

## Open Questions

Không còn. Mức 15% của tiếng gốc và ngưỡng 1.5 giây được giữ nguyên sau khi người dùng nghe video `S3NO9K2mSmU` trên Chrome và trên Android với service đã tắt (2027-01-01).
