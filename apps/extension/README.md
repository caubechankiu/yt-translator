# apps/extension — Chrome extension (Manifest V3)

Dịch phụ đề YouTube tiếng Anh sang tiếng Việt bằng ChatGPT web (bản free), lưu từng chunk lên backend
(`apps/web`) và hiển thị overlay phụ đề tiếng Việt trên player YouTube. Build bằng [WXT](https://wxt.dev).

## Build

```bash
pnpm install                  # ở thư mục gốc repo
cd apps/extension
pnpm build                    # -> .output/chrome-mv3
```

Domain backend được cấp quyền sẵn: `https://*.vercel.app/*` và `http://localhost/*`. Nếu backend dùng domain khác,
có thể (a) để trang tùy chọn tự xin quyền khi bấm Lưu, hoặc (b) build kèm domain:

```bash
WXT_BACKEND_HOSTS='https://subs.example.com/*' pnpm build
```

Chế độ phát triển (tự reload): `pnpm dev`.

## Cài đặt (load unpacked)

1. Mở `chrome://extensions`, bật **Developer mode**.
2. **Load unpacked** → chọn thư mục `apps/extension/.output/chrome-mv3`.
3. Sau mỗi lần build lại, bấm nút ⟳ trên thẻ extension rồi tải lại tab YouTube.

## Cấu hình (trang tùy chọn)

Nhấp chuột phải vào icon extension → **Options** (hoặc nút "Cấu hình" hiện trên trang YouTube khi có lỗi API key):

- **URL backend**: ví dụ `https://your-app.vercel.app`.
- **API key**: giống `API_KEY` trên Vercel.
- **Cách mở ChatGPT**: `Tab nền` (mặc định). Nếu tab nền bị Chrome làm chậm/kẹt, chọn `Cửa sổ riêng thu nhỏ`.
- Bấm **Lưu**, rồi **Kiểm tra kết nối** (kỳ vọng: "Kết nối tốt").

- **URL service tạo giọng**: mặc định `http://localhost:8765` (xem `apps/tts/README.md`). Chrome không hỏi thêm quyền với `localhost`.
- **Giọng lồng tiếng**: danh sách lấy từ service, nên cần bật service khi chọn.

Đăng nhập **chatgpt.com** trên cùng profile Chrome trước khi dịch (chat tạm thời cần đăng nhập).

## Sử dụng

Trên trang xem video, ngay dưới tiêu đề có thanh điều khiển:

| Trạng thái | Hiển thị |
|---|---|
| Chưa dịch / dịch dở (`partial`) | Nút **Dịch** (dịch mới hoặc dịch tiếp chunk còn thiếu), kèm lỗi lần trước nếu có |
| Đã dịch xong (`done`) | Nút **Dịch lại** (hỏi xác nhận, xóa bản cũ rồi dịch từ đầu) |
| Đang dịch | `Đang dịch x/y` (không bấm được) |
| Có phụ đề VI do người làm / không có phụ đề EN | Lý do bỏ qua, không có nút |

Nút **Tắt/Bật phụ đề VI** ẩn/hiện overlay. Mỗi lúc chỉ chạy một lượt dịch; bấm dịch video khác khi đang bận sẽ bị từ chối.

Khi ChatGPT yêu cầu đăng nhập, captcha hoặc báo hết giới hạn, lượt dịch dừng và video ở trạng thái `partial`.
Xử lý xong trên chatgpt.com rồi bấm **Dịch** để dịch tiếp các chunk còn thiếu.

### Lồng tiếng

Với video đã dịch xong, bật service `apps/tts` rồi bấm **Lồng tiếng**. Mỗi phần tốn 2 lượt ChatGPT (ghép câu, dịch);
tiến độ hiện dạng `lời 5/10, giọng 3/10`. Phần nào có giọng thì nghe được phần đó.

- **Làm tiếp lồng tiếng**: chạy tiếp từ bước chưa lưu, giữ giọng cũ của video.
- **Tạo lại bằng giọng …**: hiện khi giọng đang chọn khác giọng của video; không dùng ChatGPT.
- **Bật/Tắt lồng tiếng**: được nhớ cho các video sau. **Xóa lồng tiếng** không ảnh hưởng phụ đề; **Dịch lại** thì xóa cả hai.

## Cấu trúc

| File | Vai trò |
|---|---|
| `entrypoints/youtube-main.content.ts` | MAIN world, `document_start`: hook `fetch`/XHR bắt URL `/api/timedtext` (có `pot`), đọc `captionTracks`, tải phụ đề `json3` |
| `entrypoints/youtube.content.ts` | ISOLATED world: chọn track, thanh điều khiển, overlay, theo dõi `yt-navigate-finish` |
| `entrypoints/chatgpt.content.ts` | Thao tác ChatGPT: chèn prompt, gửi, chờ trả lời xong, đọc khối code cuối |
| `entrypoints/background.ts` | Service worker: API client, mở tab ChatGPT, điều phối lượt dịch, khóa một lượt, keep-alive |
| `src/lib/chatgpt-selectors.ts` | **Mọi selector, chuỗi nhận diện và thời gian chờ của ChatGPT** |
| `src/lib/translator.ts` | Điều phối "Dịch"/"Dịch lại": chọn chunk, retry 3 lần, PUT sau mỗi chunk, finish |
| `src/lib/dubber.ts` | Tạo lời lồng tiếng: ghép câu, dịch, dự phòng, làm tiếp |
| `src/lib/tts.ts` | Client gọi service `apps/tts` |
| `src/lib/manager.ts` | Một lượt dùng ChatGPT (dịch hoặc lồng tiếng) tại một thời điểm (`chrome.storage.session`), sự kiện tiến độ |

Logic thuần (parse json3, chọn track, hash, chia chunk, prompt, validate) nằm ở `packages/shared`.

## Khi ChatGPT đổi giao diện

Triệu chứng: lượt dịch dừng với lỗi như `Không tìm thấy ô nhập ChatGPT (#prompt-textarea)`,
`Không tìm thấy nút gửi ChatGPT (...)`, `ChatGPT không bắt đầu trả lời`, hoặc kết quả luôn "không hợp lệ".

1. Mở `https://chatgpt.com/?temporary-chat=true`, mở DevTools (Elements).
2. Tìm phần tử tương ứng và sửa **chỉ** `src/lib/chatgpt-selectors.ts`:
   - `SEL.input`: ô nhập (editor contenteditable/ProseMirror).
   - `SEL.sendButton`, `SEL.stopButton`: nút gửi và nút dừng (thường có `data-testid`).
   - `SEL.assistantMessage`: khung tin nhắn assistant (`[data-message-author-role="assistant"]`).
   - `SEL.codeBlock`/`SEL.preBlock`: khối code trong câu trả lời.
   - `SEL.loginButton`, `SEL.challenge`, `TEXT_PATTERNS`: nhận diện chưa đăng nhập, Cloudflare, hết giới hạn.
   - `TIMEOUTS`: thời gian chờ (mặc định trả lời tối đa 180 giây, ổn định 2 giây).
3. Thử nhanh trong Console của trang ChatGPT: `document.querySelector('<selector mới>')`.
4. `pnpm build`, bấm ⟳ ở `chrome://extensions`, dịch thử một video ngắn.

Log của lượt dịch nằm ở **Service worker** của extension (`chrome://extensions` → "Inspect views: service worker"),
tiền tố `[yt-vi]`. Log của trang YouTube (track, URL `timedtext`) ở Console của tab YouTube, mức **Verbose**.

## Test

```bash
pnpm test        # API client, nhận diện needs_user, điều phối dịch, khóa một lượt, trạng thái nút, URL timedtext
pnpm typecheck
```
