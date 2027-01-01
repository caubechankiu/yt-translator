# apps/web — Backend API + PWA

Ứng dụng Next.js (App Router) gồm:

- **API** `/api/*` (Route Handlers) để extension lưu/đọc phụ đề đã dịch, bảo vệ bằng header `x-api-key` (xem `proxy.ts`).
- **PWA** (`/`, `/watch/[id]`, `/share`) để xem lại video đã dịch trên điện thoại.

Dữ liệu nằm trong Supabase Postgres, **schema riêng `yt_translator`** (không tạo bảng nào trong `public`).
Kết nối bằng `postgres.js` (không dùng `supabase-js`), nên không cần expose schema trong Supabase API settings.

## 1. Tạo schema và role trên Supabase

Mở **Supabase Dashboard → SQL Editor**, chạy (đổi mật khẩu):

```sql
-- Role riêng cho ứng dụng, chỉ có quyền trên schema yt_translator.
create role yt_app login password 'ĐỔI-MẬT-KHẨU-MẠNH';

-- Schema riêng, role yt_app làm chủ nên tạo được bảng bên trong.
create schema yt_translator authorization yt_app;

-- (Tùy chọn) Không cho role này tạo gì trong public.
revoke create on schema public from yt_app;
```

> Postgres 15+ (Supabase hiện tại) mặc định không cho `PUBLIC` tạo object trong `public`, nên dòng `revoke` chỉ để chắc chắn.

## 2. Chuỗi kết nối

Trong **Project Settings → Database → Connection string**:

| Dùng cho | Loại kết nối | Cổng | Ghi chú |
|---|---|---|---|
| Ứng dụng trên Vercel (`DATABASE_URL`) | Transaction pooler | 6543 | Bắt buộc `prepare: false` (đã cấu hình trong `lib/db.ts`) |
| Chạy migration | Session pooler hoặc Direct | 5432 | Migration chạy trong transaction, nên tránh transaction pooler |

Khi đi qua pooler của Supabase, user có dạng `<role>.<project-ref>`, ví dụ:

```
postgres://yt_app.abcdefghijklmnop:MẬT-KHẨU@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
```

## 3. Biến môi trường

Sao chép `.env.example` thành `.env.local` rồi điền:

```bash
cp .env.example .env.local
openssl rand -hex 32   # tạo API_KEY
```

- `DATABASE_URL`: chuỗi kết nối transaction pooler (cổng 6543) với role `yt_app`.
- `API_KEY`: API key cá nhân, nhập lại y hệt ở trang tùy chọn của extension và ở PWA.

### Lưu audio lồng tiếng

1. Supabase Dashboard → **Storage** → **New bucket**, đặt tên `dubbing`, để **Public bucket** tắt.
2. Điền các biến:
   - `SUPABASE_URL`: `https://<project-ref>.supabase.co`. `<project-ref>` là phần sau dấu chấm trong user của
     `DATABASE_URL` (`yt_app.<project-ref>`), cũng là đoạn mã trong địa chỉ Dashboard: `supabase.com/dashboard/project/<project-ref>`.
   - `SUPABASE_SERVICE_ROLE_KEY`: **Project Settings → API Keys**, lấy secret key (`sb_secret_...`) hoặc key `service_role` kiểu cũ.
   - `DUBBING_BUCKET`: tên bucket, mặc định `dubbing`.

> Key này có **toàn quyền trên cả project Supabase**, bỏ qua mọi RLS. Chỉ đặt ở `.env.local` và Vercel, không đưa vào
> extension, PWA hay `apps/tts`. Nếu lộ, hãy tạo key mới trong Dashboard.

## 4. Chạy migration

```bash
pnpm install                          # ở thư mục gốc repo
cd apps/web
DATABASE_URL='postgres://yt_app.<ref>:<pw>@...pooler.supabase.com:5432/postgres' pnpm migrate
```

`scripts/migrate.mjs` chạy lần lượt các file `migrations/*.sql` (mỗi file một transaction) và ghi lại file đã chạy
vào bảng `yt_translator.schema_migrations`. Chạy lại nhiều lần không sao. Nếu schema chưa tồn tại mà role có quyền,
script sẽ tự tạo.

Kiểm tra bảng đã nằm đúng schema (trong SQL Editor):

```sql
select table_schema, table_name from information_schema.tables
where table_schema in ('public', 'yt_translator') order by 1, 2;
-- Kỳ vọng: chunks, dubbing_parts, dubbings, schema_migrations, videos đều thuộc yt_translator.
```

## 5. Chạy local

```bash
pnpm dev                 # http://localhost:3000
curl -H "x-api-key: $API_KEY" http://localhost:3000/api/health   # {"db":"ok"}
curl -i http://localhost:3000/api/health                         # 401
```

Service worker chỉ đăng ký ở bản production (`pnpm build && pnpm start`).

## 6. Deploy lên Vercel

1. Import repo vào Vercel, đặt **Root Directory** = `apps/web` (Vercel tự nhận pnpm workspace).
2. Thêm biến môi trường `DATABASE_URL` (pooler 6543), `API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DUBBING_BUCKET` cho môi trường Production.
3. Deploy, rồi kiểm tra:

```bash
curl -i https://<domain>/api/health                          # 401
curl -H "x-api-key: <API_KEY>" https://<domain>/api/health   # {"db":"ok"}
```

Đổi key: sửa `API_KEY` trên Vercel, redeploy, rồi nhập key mới ở extension và PWA (PWA sẽ tự hỏi lại khi gặp 401).

## 7. Cài PWA trên điện thoại

Mở `https://<domain>` → nhập API key → **Thêm vào màn hình chính** (Android: menu Chrome; iOS: nút Chia sẻ của Safari).
Trên Android, sau khi cài, có thể chia sẻ link từ app YouTube sang "Phụ đề Việt". iOS không hỗ trợ Web Share Target,
hãy dán link vào ô "Dán link YouTube".

### Nghe lồng tiếng

Video đã có lồng tiếng (tạo từ extension trên máy tính) sẽ có nút **Bật lồng tiếng** ngay dưới video, và ở góc trái trên
khi toàn màn hình. Lựa chọn được nhớ trên thiết bị. Nghe được khi máy Mac đã tắt. Nếu trình duyệt chặn tự phát, nút đổi
thành **Bấm để bật lồng tiếng**. PWA chỉ phát, không tạo, đổi giọng hay xóa lồng tiếng.

Service worker không lưu đệm `/api/*`, nên lồng tiếng đã xóa sẽ biến mất ngay lần tải lại sau.

## API

Mọi route yêu cầu header `x-api-key`.

| Method | Path | Mục đích |
|---|---|---|
| GET | `/api/health` | Kiểm tra kết nối DB (`select 1`) |
| GET | `/api/videos` | Video có ít nhất 1 chunk, mới cập nhật đứng đầu |
| GET | `/api/videos/:id` | Thông tin video, `chunk_indexes`, `cues` đã gộp, `contexts` (ngữ cảnh cuối mỗi chunk); 404 nếu chưa có |
| PUT | `/api/videos/:id` | Khởi tạo/cập nhật metadata, đặt `translating` (giữ chunk đã lưu) |
| DELETE | `/api/videos/:id/chunks` | Xóa toàn bộ chunk và lồng tiếng ("Dịch lại") |
| PUT | `/api/videos/:id/chunks/:index` | Lưu/ghi đè một chunk; 400 nếu ngoài `0..total_chunks-1`; tự `done` khi đủ |
| POST | `/api/videos/:id/finish` | `{ok, error?}` → `done` nếu đủ chunk, ngược lại `partial` + `last_error` |
| GET | `/api/videos/:id/source` | Mọi dòng tiếng Anh đã lưu; 409 nếu video chưa `done` |
| GET / PUT / DELETE | `/api/videos/:id/dubbing` | Đọc; khởi tạo, làm tiếp hoặc đổi giọng; xóa lồng tiếng |
| POST | `/api/videos/:id/dubbing/finish` | `{error}` → `partial` + `last_error` |
| PUT | `/api/videos/:id/dubbing/parts/:i/sentences` | Lưu câu tiếng Anh đã ghép |
| GET / PUT | `/api/videos/:id/dubbing/parts/:i/script` | Đọc, lưu lời tiếng Việt |
| GET / PUT | `/api/videos/:id/dubbing/parts/:i/audio` | Tải, lưu audio; 409 nếu `script_rev` cũ, 413 nếu quá 4 MB |

## Test

```bash
pnpm test                                              # unit + component test
# Integration test với Postgres thật (database đã chạy migration):
TEST_DATABASE_URL=postgres://yt_app:pw@localhost:5432/yt pnpm test
```

Có thể dựng Postgres local bằng Docker:

```bash
docker run -d --name yt-pg -e POSTGRES_PASSWORD=pw -e POSTGRES_DB=yt -p 5432:5432 postgres:17-alpine
docker exec -i yt-pg psql -U postgres -d yt -c "create role yt_app login password 'pw'; create schema yt_translator authorization yt_app;"
DATABASE_URL=postgres://yt_app:pw@localhost:5432/yt pnpm migrate
```

Icon PWA/favicon và icon extension (`apps/extension/public/icon/`) được sinh từ cùng một nguồn SVG bằng `node scripts/gen-icons.mjs`.
