# apps/tts — Service tạo giọng lồng tiếng

Chạy trên máy Mac của bạn: đọc lời lồng tiếng từ backend (`apps/web`), tạo giọng bằng
[DongLao-TTS](https://github.com/DongLaoAI/donglao-tts) v1 (bản ONNX, chạy bằng CPU), khớp thời gian với video, nén Opus rồi tải lên backend.
Lời lồng tiếng không được gửi tới dịch vụ TTS nào bên ngoài. Chỉ cần bật khi tạo lồng tiếng, không cần khi nghe.

## Cài đặt

```bash
brew install uv ffmpeg
cd apps/tts
uv sync
cp .env.example .env    # rồi điền BACKEND_URL và API_KEY (giống backend)
```

## Chạy

```bash
uv run --env-file .env yt-tts
curl http://localhost:8765/health    # {"ok":true,"ready":true} khi đã nạp xong model
```

Lần đầu service tải model từ Hugging Face (khoảng 520 MB, lưu ở `~/.cache/donglaotts`). Những lần sau không tải lại,
nhưng khởi động vẫn cần mạng để kiểm tra danh sách tệp: khi mất mạng, `/health` giữ `"ready":false` và service báo
`Không nạp được model`. Có mạng lại thì khởi động lại service. Dừng bằng Ctrl+C; phần đã tải lên được
giữ lại, bấm **Làm tiếp lồng tiếng** trên YouTube để tạo nốt.

DongLao xuất 24 kHz; service nâng lên 48 kHz bằng DongLao-AudioSR, model này sinh thêm dải cao. Nếu giọng nghe bị gắt,
thêm `TTS_SUPERRES=0` vào `.env` để dùng resample thường, rồi khởi động lại.

## Giọng riêng

Giọng mặc định của extension là “Giọng của tôi”, bạn cần tự tạo từ một bản ghi âm:

```bash
uv run yt-tts-voice "Giọng của tôi" ~/duong-dan/ghi-am.mp3    # thêm --force để ghi đè
```

- Ghi âm một người nói, ít tiếng ồn, khoảng 5–10 giây. Cần ít nhất 3 giây tiếng nói; model chỉ dùng tối đa 5 giây đầu
  sau khi khoảng lặng dài đã được rút ngắn. Tệp nào ffmpeg đọc được cũng dùng được.
- Bản ghi âm và giọng không rời khỏi máy. Giọng nằm ở `apps/tts/voices/`, không vào git.
- Giọng mới có ngay trong danh sách, không cần khởi động lại service.
- **Giữ bản ghi âm gốc.** Xóa thư mục hoặc đổi máy là mất giọng; khi đó chạy lại lệnh trên.
- Ghi đè bằng `--force` không làm audio cũ được tạo lại, vì backend chỉ lưu tên giọng. Muốn tạo lại audio cũ thì đặt
  **tên mới**, chọn giọng đó ở trang tùy chọn, rồi bấm **Tạo lại bằng giọng …** trên YouTube.
- Chỉ dùng giọng của chính bạn hoặc của người đã cho phép.

## API

Chỉ lắng nghe ở `127.0.0.1`. Mọi endpoint trừ `/health` cần header `x-api-key`. Service không trả header CORS.

| Method | Path | Mục đích |
|---|---|---|
| GET | `/health` | Service có đang chạy, model đã nạp xong chưa |
| GET | `/voices` | Danh sách giọng: giọng riêng trước, rồi tới giọng tiếng Việt có sẵn |
| GET | `/status` | Video đang xử lý và hàng đợi |
| POST | `/synthesize` | `{"videoId": "..."}`: tạo giọng cho mọi phần đã có lời mà chưa có audio |

## Xử lý lỗi

| Triệu chứng | Cách xử lý |
|---|---|
| `Thiếu BACKEND_URL hoặc API_KEY` | Tạo `.env` và chạy kèm `--env-file .env` |
| `Không tìm thấy ffmpeg` | `brew install ffmpeg` |
| `address already in use` | Service đã chạy ở cửa sổ khác, hoặc đổi `PORT` và sửa URL service ở trang tùy chọn |
| Extension báo sai API key | `API_KEY` trong `.env` phải giống API key của extension |
| `Giọng “…” không có trong danh sách` | Tạo giọng đó (xem [Giọng riêng](#giọng-riêng)), hoặc chọn giọng khác ở trang tùy chọn rồi bấm **Tạo lại bằng giọng …** |
| `Không nạp được model` | Kiểm tra mạng rồi khởi động lại service |
| Log `Câu tràn khỏi phần` | Lời quá dài so với video; câu cuối phần đó bị cắt bớt |

## Test

```bash
uv run pytest             # nhanh, không cần model
uv run pytest -m model    # tạo giọng thật, tải model nếu chưa có
```

## Giấy phép

- DongLao-TTS (mã nguồn, model và giọng có sẵn): MIT.
- DongLao-AudioSR: Apache-2.0, phát triển từ LavaSR v2 (Apache-2.0) và Vocos (MIT).
- sea-g2p: Apache-2.0.

Phiên bản `donglaotts` được cố định trong `pyproject.toml` và revision của model trong `engine.py`, vì danh sách giọng
và giọng đọc thay đổi theo phiên bản.
