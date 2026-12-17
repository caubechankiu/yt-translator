# Design

## Context

Repo hiện chưa có mã nguồn. Động lực và phạm vi xem ở `proposal.md`; hành vi chi tiết xem ở `specs/`.

Các ràng buộc định hình thiết kế:
- Chỉ dùng cá nhân: không có tài khoản, không có đa người dùng, chi phí gần như bằng 0. Dịch bằng ChatGPT web bản free, không dùng API trả phí.
- YouTube siết endpoint `timedtext`. Gọi thẳng `baseUrl` của track mà thiếu token `pot` thường bị trả về rỗng. Server trên IP datacenter cũng dễ bị chặn, vì vậy mọi việc lấy phụ đề và dịch đều làm ở extension, trong trình duyệt của người dùng.
- PWA không thể chèn nội dung vào app YouTube gốc, nên phải phát video bằng IFrame Player.

## Goals / Non-Goals

**Goals:**
- Pipeline dịch dùng chung cho hai loại nguồn (`manual`, `asr`). Hai loại chỉ khác nhau ở prompt và bộ parse kết quả.
- Không mất công sức khi bị lỗi giữa chừng: lưu ngay sau mỗi chunk và có thể dịch tiếp.
- Gom phần tự động hóa ChatGPT (phần dễ vỡ nhất) vào một module, với selector tập trung ở một chỗ, để sửa nhanh khi ChatGPT đổi giao diện.

**Non-Goals:**
- Không đảm bảo phụ đề ASR khớp thời gian tới mức từng từ. Độ chính xác chỉ tới mức một mảnh ASR, khoảng 2–3 giây.
- Không tự động dịch khi mở video. Chỉ dịch khi người dùng bấm nút.
- Không có offline cache cho video trên PWA. Video luôn phát trực tuyến qua YouTube.

## Decisions

### 1. Kiến trúc tổng thể

```
 youtube.com (content script)        chatgpt.com (content script)
 +---------------------------+       +-----------------------------+
 | MAIN world: hook fetch/XHR|       | gõ prompt, bấm gửi,         |
 |  bắt URL timedtext, đọc   |       | chờ xong, đọc câu trả lời   |
 |  captionTracks            |       +--------------^--------------+
 | ISOLATED: UI nút, overlay |                      |
 +-------------+-------------+                      |
               |  chrome.runtime messages           |
               v                                    |
 +-------------+------------------------------------+-------------+
 | background service worker: điều phối lượt dịch                 |
 |  chia chunk -> mở tab tạm thời -> parse/validate -> retry      |
 |  -> PUT chunk lên backend -> báo tiến độ về tab YouTube        |
 +-------------+--------------------------------------------------+
               | HTTPS + header x-api-key
               v
 +-------------+--------------------------------------------------+
 | Next.js trên Vercel: /api/* (Route Handlers) + PWA (App Router)|
 |  postgres.js / Drizzle --> Supabase pooler (6543)              |
 |  schema: yt_translator                                         |
 +----------------------------------------------------------------+
```

- Extension là Manifest V3, viết bằng TypeScript, build bằng Vite (có thể dùng WXT hoặc CRXJS cho tiện). Monorepo dùng pnpm workspaces: `apps/extension`, `apps/web`, `packages/shared`. Package `packages/shared` chứa kiểu dữ liệu và logic thuần (chia chunk, xây prompt, parse, validate) để viết unit test độc lập và dùng chung giữa các phần.
- Phương án đã cân nhắc: tách API và PWA thành hai deployment. Không chọn vì dùng cá nhân thì một app Next.js là đủ, chỉ có một domain và một biến môi trường.

### 2. Lấy phụ đề

- Một script chạy ở MAIN world, inject sớm (`document_start`), để:
  - Đọc `ytInitialPlayerResponse` (hoặc gọi `player.getPlayerResponse()` khi người dùng điều hướng kiểu SPA). Từ `captions.playerCaptionsTracklistRenderer.captionTracks` lấy được `languageCode` và `kind` (`kind == "asr"` nghĩa là phụ đề tự động).
  - Hook `fetch` và `XMLHttpRequest` để ghi lại URL `/api/timedtext` mà player gửi đi (có `pot`).
- Khi cần tải phụ đề: lấy URL đã bắt được, thay `lang`/`kind` của track nguồn, đặt `fmt=json3`, rồi tải về. Nếu player chưa từng gửi request nào thì tạm bật CC bằng API của player để kích nó gửi, bắt URL xong thì trả CC về trạng thái cũ.
- Parse json3: mỗi `event` có `tStartMs` và `dDurationMs` thành một dòng, văn bản lấy từ việc nối các `segs[].utf8`. Bỏ qua các event chỉ chứa `\n` hoặc rỗng. Với ASR, các event "nối dòng" (`aAppend`) được gộp vào dòng trước.
- Mã nhận diện nguồn = SHA-256 của `lang|kind|` cộng với văn bản và mốc thời gian đã chuẩn hóa.
- Phương án đã cân nhắc: tự gọi `baseUrl` trực tiếp. Có thể vẫn chạy được, nhưng dễ bị trả về rỗng khi thiếu `pot`. Cách này được giữ làm đường dự phòng.

### 3. Chia chunk

- Tham số: kích thước mục tiêu `T = 70` dòng, cửa sổ `[T-15, T+15]`. Với mỗi chunk, chọn điểm cắt là khoảng lặng lớn nhất (`start[i+1] - end[i]`) nằm trong cửa sổ. Nếu phần còn lại không vượt quá `T+15` dòng thì gộp hết vào chunk cuối.
- Thuật toán cố định, chỉ phụ thuộc vào danh sách dòng. Nhờ vậy "Dịch" (dịch tiếp) khớp đúng ranh giới chunk khi mã nguồn không đổi.
- Các con số trên là hằng số trong `packages/shared` và sẽ được tinh chỉnh khi chạy thử (xem Open Questions).

### 4. Định dạng prompt và kết quả

Prompt viết bằng tiếng Việt và luôn có cấu trúc cố định:

```
Tiêu đề video: <title>
[Hướng dẫn: dịch sang tiếng Việt tự nhiên, giữ tên riêng/thuật ngữ, ...]
[Định dạng: chỉ trả về các dòng theo mẫu, không giải thích, đặt trong một khối code]

NGỮ CẢNH (KHÔNG DỊCH):            <- chỉ có khi chunk > 0, lấy 5 dòng cuối của chunk trước
[136] ... => ...

CẦN DỊCH:
[141] so what we're gonna
[142] do today is basically
...
```

- `manual`: yêu cầu trả về `[n] <bản dịch>` cho mỗi n.
- `asr`: yêu cầu gom các dòng liên tiếp thành câu và trả về `[a-b] <bản dịch>`. Ràng buộc: các khoảng phải liền nhau và phủ hết, mỗi câu tối đa 5 dòng nguồn và tối đa 8 giây. Mỗi dòng nguồn trong prompt ASR có kèm thời lượng (giây), để model không gộp vượt quá giới hạn. Khi model vẫn gộp quá giới hạn, hệ thống tự tách khoảng đó thành các dòng nhỏ hơn (chia câu dịch theo từ, tỉ lệ với độ dài văn bản nguồn, ưu tiên cắt sau dấu câu) thay vì loại cả chunk. Lý do: khi chạy thử thật, ChatGPT thường xuyên vượt giới hạn 8 giây, khiến chunk thất bại cả 3 lần thử.
- Yêu cầu model trả về trong một khối code để khi đọc từ DOM không bị markdown làm biến dạng. Bộ parse đọc `innerText` của khối code cuối cùng trong câu trả lời. Nếu không có khối code thì đọc toàn bộ câu trả lời.
- Bộ parse dùng regex theo từng dòng: `^\[(\d+)(?:-(\d+))?\]\s*(.+)$`. Dòng không khớp mẫu thì bỏ qua. Bộ validate kiểm tra theo spec `chatgpt-translation`. Kết quả không hợp lệ thì retry.
- Phương án đã cân nhắc: yêu cầu trả về JSON. Không chọn vì model hay làm hỏng JSON khi văn bản có dấu ngoặc kép, và JSON dài hơn nên dễ chạm giới hạn độ dài câu trả lời.

### 5. Tự động hóa ChatGPT web

- Mỗi lần thử, background mở một tab mới `https://chatgpt.com/?temporary-chat=true` (`active: false`), chờ content script báo sẵn sàng, gửi prompt, nhận kết quả, rồi đóng tab. Mỗi chunk và mỗi lần thử dùng một tab riêng, đúng với quyết định "mỗi chunk một chat tạm thời".
- Content script trên chatgpt.com:
  - Chờ ô nhập (`#prompt-textarea`, một editor ProseMirror) xuất hiện. Chèn văn bản bằng cách focus rồi gọi `document.execCommand('insertText')` hoặc giả lập sự kiện paste. Không gán `innerHTML`, vì editor sẽ không nhận được.
  - Bấm nút gửi (`[data-testid="send-button"]`).
  - Coi là "trả lời xong" khi: không còn nút dừng (`stop-button`) VÀ nội dung tin nhắn assistant cuối cùng không đổi trong 2 giây. Thời gian chờ tối đa 180 giây.
  - Phát hiện các trạng thái cần người dùng xử lý (form đăng nhập, Cloudflare challenge, thông báo hết giới hạn) bằng selector hoặc văn bản. Gặp trạng thái này thì trả về lỗi loại `needs_user`, không retry.
- Toàn bộ selector và các chuỗi văn bản dùng để nhận diện nằm trong một file `chatgpt-selectors.ts`.
- Tab không active có thể bị Chrome giảm tốc độ timer. Nếu thực tế bị chậm hoặc kẹt, chuyển sang mở tab `active: true` trong một cửa sổ riêng thu nhỏ. Việc này chỉ đổi cấu hình, không đổi thiết kế.
- Retry: tối đa 3 lần cho mỗi chunk, nghỉ 5–15 giây giữa các lần. Giữa hai chunk thành công cũng nghỉ ngẫu nhiên vài giây để giảm khả năng bị gắn cờ.
- Phương án đã cân nhắc: dùng một chat cho cả video để giữ ngữ cảnh. Người dùng đã chọn mỗi chunk một chat. Phần ngữ cảnh bị mất được bù bằng tiêu đề video và 5 dòng cuối của chunk trước kèm bản dịch.

### 6. Điều phối lượt dịch (background)

```
 [Dịch]                       [Dịch lại]
   |                              |
   v                              v
 GET video --(404)--> init     confirm -> DELETE chunks -> init
   |                              |
   | (partial & cùng source_hash) |
   v                              v
 todo = các chunk chưa có      todo = 0..N-1
   |                              |
   +------------->+<--------------+
                  v
   for k in todo (tuần tự):
       thử <= 3 lần: tab tạm thời -> parse -> validate
       ok   -> PUT chunk k -> báo tiến độ
       fail -> POST finish(error) -> status partial -> dừng
   hết -> status done (server tự tính)
```

- Nếu video là `partial` nhưng `source_hash` khác mã đã lưu, hoặc `total_chunks` khác, thì xử lý như "Dịch lại".
- Tại một thời điểm chỉ có một lượt dịch, quản lý bằng một biến trạng thái trong service worker và lưu vào `chrome.storage.session`. Service worker của MV3 có thể bị tắt khi rảnh. Trong lúc dịch luôn có tab và message hoạt động nên thường vẫn sống; ngoài ra dùng `chrome.alarms` làm keep-alive. Nếu service worker bị tắt giữa chừng, lượt dịch xem như dừng và video ở trạng thái `partial`. Người dùng bấm "Dịch" để dịch tiếp, nên không mất dữ liệu.
- Phần ngữ cảnh cho chunk k lấy từ kết quả chunk k-1 trong bộ nhớ. Khi dịch tiếp, lấy từ chunk k-1 đã lưu trên backend (có sẵn trong response `GET video`).

### 7. Lược đồ dữ liệu (schema `yt_translator`)

```sql
create schema yt_translator;

create table yt_translator.videos (
  video_id      text primary key,
  title         text not null,
  channel       text,
  source_kind   text not null check (source_kind in ('manual','asr')),
  source_hash   text not null,
  total_chunks  int  not null check (total_chunks > 0),
  status        text not null check (status in ('translating','partial','done')),
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table yt_translator.chunks (
  video_id      text not null references yt_translator.videos on delete cascade,
  chunk_index   int  not null,
  src_from      int  not null,   -- số thứ tự dòng nguồn đầu
  src_to        int  not null,   -- số thứ tự dòng nguồn cuối
  source_lines  jsonb not null,  -- [{n,start_ms,end_ms,text}] bản EN, để debug và làm ngữ cảnh
  cues          jsonb not null,  -- [{start_ms,end_ms,text}] bản VI
  translated_at timestamptz not null default now(),
  primary key (video_id, chunk_index)
);
```

- Lưu `cues` dạng jsonb theo chunk chứ không lưu mỗi dòng một bản ghi, vì mọi truy vấn đều đọc hoặc ghi nguyên chunk. Mỗi video có khoảng 10–30 chunk, nên số dòng bảng nhỏ.
- `status = done` được tính lại trong cùng transaction khi PUT chunk, bằng điều kiện `count(chunks) = total_chunks`.
- Migration dùng Drizzle Kit (hoặc file SQL thuần) với `schemaFilter = yt_translator`.

### 8. API (Next.js Route Handlers)

| Method | Path | Mục đích |
|---|---|---|
| GET | `/api/videos` | Danh sách video có ít nhất 1 chunk |
| GET | `/api/videos/:id` | Thông tin video + `chunk_indexes` + `cues` đã gộp + 5 dòng cuối của mỗi chunk (để làm ngữ cảnh khi dịch tiếp) |
| PUT | `/api/videos/:id` | Khởi tạo/cập nhật metadata, đặt `translating` |
| DELETE | `/api/videos/:id/chunks` | Xóa toàn bộ chunk ("Dịch lại") |
| PUT | `/api/videos/:id/chunks/:index` | Lưu hoặc ghi đè một chunk |
| POST | `/api/videos/:id/finish` | Báo kết thúc lượt dịch (`ok` hoặc `error` + thông báo), server đặt `done` hoặc `partial` |

- Xác thực: header `x-api-key` được so sánh với biến môi trường `API_KEY` bằng phép so sánh thời gian hằng (constant-time). Có middleware cho `/api/*`.
- CORS: cho phép origin `chrome-extension://<id>`. Thực ra extension gọi từ background với `host_permissions` nên không bị CORS. PWA gọi cùng origin.
- Kết nối DB: dùng `postgres.js` với `prepare: false`, qua Supabase transaction pooler (cổng 6543) cho phù hợp với môi trường serverless. Không dùng `supabase-js`, nên không cần expose schema trong Supabase API settings. Nên tạo một role Postgres riêng, chỉ có quyền trên schema `yt_translator`.
- Phương án đã cân nhắc: `supabase-js` + RLS. Không chọn vì phải expose schema, và không cần RLS khi chỉ có một người dùng phía sau API key.

### 9. Overlay trên youtube.com

- Overlay là một phần tử gắn vào `#movie_player`, chứa trong Shadow DOM để tránh xung đột CSS. Nhờ nằm trong player nên vẫn hiển thị khi toàn màn hình.
- Đồng bộ bằng `requestAnimationFrame` (hoặc `timeupdate` kèm nội suy), đọc `video.currentTime`, rồi tìm dòng bằng binary search trên mảng cues đã sắp xếp.
- Theo dõi sự kiện `yt-navigate-finish` để xử lý điều hướng kiểu SPA.
- Các nút (Dịch/Dịch lại, bật/tắt, tiến độ) đặt cạnh khu vực tiêu đề hoặc thanh action dưới video. Vị trí chính xác chốt lúc làm.
- Khi background báo vừa lưu xong một chunk của video đang xem, overlay gộp thêm cues của chunk đó vào mảng.

### 10. PWA

- Next.js App Router. Có `app/manifest.ts`. Service worker tối giản, chỉ cache app shell (có thể dùng Serwist). Dữ liệu phụ đề luôn lấy từ API.
- API key lưu trong `localStorage`, gửi kèm header trong mọi request.
- Trình xem: YouTube IFrame Player API (`playsinline: 1`, tắt CC gốc bằng `cc_load_policy: 0`). Poll `getCurrentTime()` khoảng 100–250ms một lần, và tìm dòng bằng binary search như extension.
- Toàn màn hình của PWA: dùng một container `position: fixed; inset: 0`, bên trong là iframe và lớp phụ đề. Thử gọi `requestFullscreen()` trên container (Android hỗ trợ) và `screen.orientation.lock('landscape')` nếu được phép. Trên iOS, khi cài PWA ở chế độ standalone, container fixed đã gần như toàn màn hình. Nút toàn màn hình gốc của player bị ẩn hoặc không khuyến khích dùng.
- Web Share Target (`share_target` trong manifest) dẫn tới `/share?url=...`, trang này trích `videoId` rồi chuyển hướng. iOS không hỗ trợ Share Target nên dùng ô dán link.
- Ảnh thu nhỏ lấy từ `https://i.ytimg.com/vi/<id>/mqdefault.jpg`, không cần lưu vào DB.

## Risks / Trade-offs

- [OpenAI đổi DOM của ChatGPT] → Gom selector vào một file. Lỗi được báo rõ "không tìm thấy ô nhập/nút gửi" để biết cần sửa ở đâu. Kết quả vẫn có validate nên lỗi được phát hiện ngay, không âm thầm lưu dữ liệu sai.
- [Bản free bị giới hạn, chuyển sang model yếu hơn, hoặc hiện captcha] → Phát hiện và dừng với lỗi `needs_user`. Nhờ lưu theo chunk nên chỉ cần bấm "Dịch" để tiếp tục sau. Giữa các chunk có nghỉ để giảm tần suất.
- [Vi phạm ToS của OpenAI, tài khoản bị gắn cờ] → Người dùng đã chấp nhận vì chỉ dùng cá nhân với lưu lượng thấp. Không có biện pháp kỹ thuật nào loại bỏ hẳn rủi ro này.
- [YouTube đổi cơ chế `timedtext`/`pot`] → Có hai đường lấy phụ đề (bắt URL từ player, gọi `baseUrl` trực tiếp). Lỗi được báo "không lấy được phụ đề".
- [Model trả sai định dạng hoặc ghép câu sai luật] → Validate chặt rồi retry tối đa 3 lần. Prompt ASR kèm thời lượng mỗi dòng để model tôn trọng giới hạn độ dài.
- [Mỗi chunk một chat làm thuật ngữ không nhất quán] → Đưa tiêu đề video và ngữ cảnh 5 dòng cuối (kèm bản dịch) vào prompt. Chấp nhận còn chút không nhất quán.
- [Câu ASR vắt qua ranh giới chunk] → Cắt chunk tại khoảng lặng dài nhất. Đôi khi vẫn có câu bị cắt đôi, chấp nhận được.
- [Dịch lại thất bại giữa chừng thì mất bản cũ] → Đây là đánh đổi người dùng đã chọn (phương án X) cho đơn giản. Có hộp xác nhận trước khi xóa.
- [MV3 service worker bị tắt giữa lượt dịch] → Dùng keep-alive. Nếu vẫn bị tắt thì video ở trạng thái `partial` và có thể dịch tiếp.
- [Video bị chủ kênh tắt nhúng (embedding disabled)] → PWA không phát được video đó. Hiển thị lỗi từ IFrame Player kèm link mở trên YouTube.
- [Lộ API key] → Key chỉ nằm trên thiết bị của người dùng, API chỉ chấp nhận HTTPS. Khi cần thì xoay key bằng cách đổi biến môi trường.

## Migration Plan

Đây là triển khai lần đầu, không có dữ liệu cũ.
1. Tạo schema `yt_translator` và role riêng trên Supabase, rồi chạy migration.
2. Cấu hình `DATABASE_URL` (pooler 6543) và `API_KEY` trên Vercel, rồi deploy `apps/web`.
3. Load unpacked extension trong Chrome. Trong trang options của extension, nhập URL backend và API key.
4. Mở PWA trên điện thoại, nhập API key, rồi thêm vào màn hình chính.

Rollback: gỡ extension hoặc revert deployment trên Vercel. Dữ liệu nằm riêng trong schema `yt_translator`, có thể `drop schema yt_translator cascade` mà không ảnh hưởng gì khác.

## Open Questions

- Các con số tinh chỉnh: kích thước chunk (70 ± 15), giới hạn câu ASR (5 dòng / 8 giây), thời gian chờ và số lần retry. Sẽ chốt sau khi chạy thử vài video thật.
- Style của overlay (cỡ chữ, nền mờ, vị trí) và có tự ẩn phụ đề gốc của YouTube khi overlay bật không.
- Vị trí chính xác của các nút trong giao diện YouTube.
