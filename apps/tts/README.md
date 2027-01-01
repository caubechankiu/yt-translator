# apps/tts — Service tạo giọng lồng tiếng

Chạy trên máy Mac của bạn: đọc lời lồng tiếng từ backend (`apps/web`), tạo giọng bằng
[VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS) v3 Turbo, khớp thời gian với video, nén Opus rồi tải lên backend.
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

Lần đầu service tải model (khoảng 600 MB). Mỗi lần khởi động vẫn cần mạng. Dừng bằng Ctrl+C; phần đã tải lên được
giữ lại, bấm **Làm tiếp lồng tiếng** trên YouTube để tạo nốt.

## API

Chỉ lắng nghe ở `127.0.0.1`. Mọi endpoint trừ `/health` cần header `x-api-key`. Service không trả header CORS.

| Method | Path | Mục đích |
|---|---|---|
| GET | `/health` | Service có đang chạy, model đã nạp xong chưa |
| GET | `/voices` | Danh sách giọng |
| GET | `/status` | Video đang xử lý và hàng đợi |
| POST | `/synthesize` | `{"videoId": "..."}`: tạo giọng cho mọi phần đã có lời mà chưa có audio |

## Xử lý lỗi

| Triệu chứng | Cách xử lý |
|---|---|
| `Thiếu BACKEND_URL hoặc API_KEY` | Tạo `.env` và chạy kèm `--env-file .env` |
| `Không tìm thấy ffmpeg` | `brew install ffmpeg` |
| `address already in use` | Service đã chạy ở cửa sổ khác, hoặc đổi `PORT` và sửa URL service ở trang tùy chọn |
| Extension báo sai API key | `API_KEY` trong `.env` phải giống API key của extension |
| `Giọng “…” không có trong danh sách` | Chọn giọng khác ở trang tùy chọn rồi tạo lại giọng |
| Log `Câu tràn khỏi phần` | Lời quá dài so với video; câu cuối phần đó bị cắt bớt |

## Test

```bash
uv run pytest
```

## Giấy phép

VieNeu-TTS (mã nguồn và model): Apache-2.0, Copyright 2025-2026 Pham Nguyen Ngoc Bao.
Phiên bản `vieneu` được cố định trong `pyproject.toml` vì danh sách giọng thay đổi theo phiên bản.
