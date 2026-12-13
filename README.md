<p align="center">
  <img src="public/brand-icon.svg" alt="AnySync" width="76" height="76" />
</p>

<h1 align="center">AnySync</h1>

<p align="center">
  Bảng tạm thời gian thực, chia sẻ tệp và cộng tác nhóm trên một không gian duy nhất.
</p>

<p align="center">
  Next.js 16 · React 19 · Tailwind CSS 4 · Express · Socket.IO · MongoDB · S3 · Resend
</p>

---

AnySync là ứng dụng web tự lưu trữ để mọi người cùng soạn nội dung, mở nhiều tab ghi chú, tải tệp lên và chia sẻ một không gian làm việc chỉ bằng một liên kết. Dữ liệu văn bản được đồng bộ tức thời qua Socket.IO; tệp có thể lưu trên ổ đĩa máy chủ hoặc trên S3.

Phiên bản hiện tại: **2.3.0** · Giấy phép **ISC**.

## Mục lục

- [AnySync làm được gì](#anysync-làm-được-gì)
- [Kiến trúc](#kiến-trúc)
- [Chạy nhanh](#chạy-nhanh)
- [Docker](#docker)
- [Cấu hình](#cấu-hình)
- [Sử dụng](#sử-dụng)
- [Phân quyền](#phân-quyền)
- [API](#api)
- [Cấu trúc dự án](#cấu-trúc-dự-án)
- [Kiểm thử](#kiểm-thử)
- [Bảo mật và vận hành](#bảo-mật-và-vận-hành)
- [Khắc phục sự cố](#khắc-phục-sự-cố)
- [Giấy phép và ghi công](#giấy-phép-và-ghi-công)

## AnySync làm được gì

### Bảng tạm và soạn thảo

- Đồng bộ văn bản realtime giữa mọi người trong cùng môi trường.
- Nhiều tab ghi chú độc lập, tab mới tự đặt tên **Trang 2**, **Trang 3**…; có thể đổi tên hoặc xoá tab.
- Lịch sử chỉnh sửa, khôi phục phiên bản văn bản trước đó.
- Chế độ chỉ xem cho người được chia sẻ quyền xem.
- Giao diện sáng/tối, ghi nhớ lựa chọn trên từng trình duyệt.

### Tệp và tải lên

- Kéo thả, chọn nhiều tệp hoặc dán ảnh trực tiếp từ clipboard.
- Tải tệp lớn theo từng phần (chunked upload), có thanh tiến trình và huỷ giữa chừng.
- Xem trước ảnh, văn bản, PDF và video ngay trong trình duyệt.
- Quản lý phiên bản tệp: xem, tải, khôi phục và xoá phiên bản cũ.
- Tải tệp xuống, đổi tên hiển thị gọn khi tên quá dài.
- Khách chưa đăng nhập chỉ được tải tệp **dưới 50 MB** mỗi tệp.

### Tài khoản và chia sẻ

- Đăng ký, đăng nhập, đổi mật khẩu, cập nhật email.
- Quên mật khẩu bằng **mã OTP 6 số gửi qua email**, hiệu lực 10 phút.
- Phân quyền toàn hệ thống: **quản trị viên** và **thành viên**.
- Phân quyền trong từng môi trường: **chủ sở hữu**, **biên tập** và **chỉ xem**.
- Liên kết chia sẻ tuỳ chỉnh đuôi `/s/ten-goi-nho`, có thể đặt:
  - quyền chỉ xem hoặc biên tập;
  - link chỉ nhận tệp (người nhận được tải lên, không sửa văn bản);
  - mật khẩu truy cập;
  - thời điểm hết hạn chính xác;
  - giới hạn số lượt sử dụng.
- Thu hồi liên kết bất cứ lúc nào.
- Trang **Liên kết của tôi** để xem link còn hạn, hết hạn, hết lượt, số lần dùng và sao chép nhanh.
- **Dùng ngay** tạo bảng tạm không cần tài khoản; token quản lý được lưu trên thiết bị.

### Quản trị

- Thống kê tài khoản, môi trường, liên kết và bộ nhớ máy chủ.
- Tạo, khoá, mở khoá, đổi vai trò, đặt lại mật khẩu và xoá tài khoản.
- Xem toàn bộ liên kết chia sẻ, người tạo, trạng thái và thu hồi.
- Gán chủ sở hữu cho từng môi trường.
- Xem trạng thái MongoDB, S3 và nhà cung cấp email.

## Kiến trúc

```text
Trình duyệt
   │  HTTP + WebSocket (cùng cổng 8088)
   ▼
Express  ──────────────►  API JSON, xác thực, phân quyền
   │                          │
   │  mọi route giao diện     ├── MongoDB (tài khoản, môi trường, liên kết)
   ▼                          ├── JSON cục bộ (dự phòng khi không có MongoDB)
Next.js 16 (SSR)              ├── Ổ đĩa máy chủ hoặc S3 (tệp)
   │                          └── Resend / SMTP (OTP)
   ▼
React 19 + Tailwind CSS 4
```

- **Một cổng duy nhất**: Express phục vụ API và Socket.IO, đồng thời chuyển các trang giao diện cho Next.js.
- **Next.js** render giao diện phía máy chủ; dữ liệu lấy từ API nội bộ với cookie hiện tại.
- **Socket.IO** chỉ phát sự kiện trong đúng “phòng” của môi trường, không rò rỉ nội dung sang bảng khác.
- **Express** là nơi kiểm tra đăng nhập và quyền trước khi bất kỳ trang hoặc API nào chạy.

## Chạy nhanh

### Yêu cầu

| Thành phần | Phiên bản |
| --- | --- |
| Node.js | 20.9 trở lên (khuyến nghị 22 LTS) |
| npm | 10 trở lên |
| Docker (tuỳ chọn) | Engine 24+ và Compose v2 |
| MongoDB (tuỳ chọn) | 7 hoặc 8 |

### Cài đặt trực tiếp

```bash
git clone https://github.com/thienhanaylai/realtime-clipboard.git
cd realtime-clipboard
npm install
cp .env.example .env
```

Mở `.env` và điền cấu hình cần dùng. Có thể để trống MongoDB/S3/email để chạy ở chế độ đơn giản nhất.

```bash
npm start
```

Mở [http://localhost:8088](http://localhost:8088). Lần đầu truy cập, AnySync chuyển tới `/setup` để tạo **quản trị viên đầu tiên**.

Chạy production:

```bash
npm run build
NODE_ENV=production npm start
```

PowerShell:

```powershell
$env:NODE_ENV = 'production'
npm start
```

`npm run dev` cũng dùng `server.js` nhưng chạy Next.js ở chế độ phát triển.

## Docker

Docker Compose khởi động AnySync cùng MongoDB 8:

```bash
cp .env.example .env
# sửa .env trước khi khởi động
docker compose up -d --build
```

Mở [http://localhost:8088](http://localhost:8088).

| Thành phần | Mặc định | Ghi chú |
| --- | --- | --- |
| Cổng ứng dụng | `8088` | Đổi bằng `APP_PORT` nếu bị chiếm |
| MongoDB | `mongo:27017` | Chỉ trong mạng nội bộ Docker |
| Dữ liệu ứng dụng | volume `clipboard-data` | Lưu `DATA_DIR` |
| Dữ liệu MongoDB | volume `mongo-data` | Lưu database |

Lệnh thường dùng:

```bash
docker compose logs -f app
docker compose ps
docker compose down
docker compose down -v   # xoá luôn dữ liệu
```

Đổi cổng máy chủ:

```bash
APP_PORT=9090 docker compose up -d
```

MongoDB và S3 được đọc từ `.env` **trước khi** container khởi động. Trang `/admin` chỉ hiển thị trạng thái, không cho sửa cấu hình.

## Cấu hình

AnySync đọc `.env` một lần khi khởi động. Sau khi sửa, cần khởi động lại server hoặc chạy lại container.

### Máy chủ

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Địa chỉ lắng nghe |
| `PORT` | `8088` | Cổng HTTP và WebSocket |
| `DATA_DIR` | `./data` | Thư mục dữ liệu cục bộ |
| `AUTH_ENABLED` | `true` | `false` để tắt đăng nhập (chỉ dùng khi thử nghiệm) |
| `ALLOW_REGISTRATION` | `true` | `false` để đóng đăng ký công khai |
| `COOKIE_SECURE` | `false` | Đặt `true` khi chạy sau HTTPS |
| `APP_PORT` | `8088` | Cổng công khai của Docker Compose |

### MongoDB

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `MONGODB_URI` | trống | Ví dụ `mongodb://127.0.0.1:27017` |
| `MONGODB_DB` | `realtime_clipboard` | Tên database |

- Trong Docker, nếu để trống `MONGODB_URI`, ứng dụng dùng `mongodb://mongo:27017`.
- Ngoài Docker, để trống sẽ lưu JSON trong `DATA_DIR/auth`.
- Khi MongoDB trống và đã có dữ liệu JSON, AnySync tự nhập một lần.
- Khoá ký phiên cũng được lưu trong MongoDB, nên phiên đăng nhập không mất khi đổi máy.

### S3

| Biến | Mô tả |
| --- | --- |
| `S3_ENDPOINT` | Endpoint S3 hoặc MinIO |
| `S3_REGION` | Vùng, ví dụ `ap-southeast-1` |
| `S3_BUCKET` | Tên bucket, để trống nếu lưu ổ đĩa |
| `S3_ACCESS_KEY_ID` | Access key |
| `S3_SECRET_ACCESS_KEY` | Secret key |
| `S3_FORCE_PATH_STYLE` | `true` với MinIO |
| `S3_PREFIX` | Tiền tố khoá, mặc định `realtime-clipboard/` |

Tệp được tải lên S3 và khi tải xuống, AnySync trả liên kết có chữ ký hết hạn sau 10 phút. Nên giữ bucket ở chế độ riêng tư.

### Email đặt lại mật khẩu

Resend được ưu tiên; SMTP là phương án dự phòng.

| Biến | Mô tả |
| --- | --- |
| `RESEND_API_KEY` | API key của Resend |
| `RESEND_FROM` | Tên và địa chỉ gửi, ví dụ `AnySync <no-reply@example.com>` |
| `SMTP_HOST` | Host SMTP nếu không dùng Resend |
| `SMTP_PORT` | Mặc định `587` |
| `SMTP_SECURE` | `true` cho cổng 465 |
| `SMTP_USER`, `SMTP_PASS` | Tài khoản SMTP |
| `SMTP_FROM` | Địa chỉ gửi dự phòng |
| `MAIL_DEV_LOG` | `true` chỉ để in OTP vào log khi thử máy cục bộ |

Tên miền gửi phải được xác thực trong Resend. Địa chỉ `onboarding@resend.dev` chỉ gửi được tới email chủ tài khoản Resend.

### Dòng lệnh

```bash
node server.js --port 9000
node server.js --host 127.0.0.1
node server.js --datadir /srv/anysync-data
```

## Sử dụng

### Quy trình cơ bản

1. Mở `/setup` và tạo quản trị viên.
2. Đăng nhập, vào trang chủ và bấm **Tạo bảng mới**.
3. Soạn văn bản, tạo thêm tab hoặc tải tệp lên.
4. Bấm **Chia sẻ** để tạo liên kết; chọn quyền, đuôi liên kết, mật khẩu và thời hạn nếu cần.
5. Gửi liên kết cho người khác. Họ không cần tài khoản nếu link cho phép.

### Các trang chính

| Đường dẫn | Chức năng |
| --- | --- |
| `/` | Landing cho khách; dashboard bảng gần đây cho người đã đăng nhập |
| `/<môi-trường>` | Bảng tạm realtime |
| `/<môi-trường>/access` | Quản lý thành viên và liên kết chia sẻ |
| `/s/<đuôi-link>` | Mở liên kết chia sẻ |
| `/links` | Liên kết do tài khoản hiện tại đã tạo |
| `/account` | Thông tin, email và mật khẩu |
| `/admin` | Bảng điều khiển quản trị |
| `/forgot-password` | Yêu cầu OTP |
| `/forgot-password/verify` | Nhập OTP và mật khẩu mới |

### Chia sẻ không cần tài khoản

- Khách mở link `/s/...` chỉ được cấp đúng quyền ghi trong link.
- Link chỉ xem: không sửa văn bản, không xoá tệp.
- Link nhận tệp: được tải tệp lên, nhưng văn bản vẫn chỉ đọc.
- **Dùng ngay** tạo bảng tạm riêng; token lưu trong `localStorage`. Xoá dữ liệu trình duyệt sẽ mất quyền quản lý bảng đó.
- Chỉ chủ sở hữu hoặc quản trị viên đã đăng nhập mới được tạo link biên tập/nhận tệp.

### Quên mật khẩu

1. Vào `/forgot-password`, nhập email của tài khoản.
2. Nhận mã OTP 6 số qua Resend hoặc SMTP.
3. Nhập mã, mật khẩu mới và xác nhận.
4. Mọi phiên đăng nhập cũ bị đăng xuất.

Quy tắc bảo vệ:

- OTP hết hạn sau 10 phút và chỉ dùng một lần.
- Sai quá 5 lần phải yêu cầu mã mới.
- Mã mới thay thế mã cũ.
- Tối đa 5 yêu cầu mỗi IP trong 15 phút.
- Phản hồi luôn giống nhau để tránh dò email tồn tại.

## Phân quyền

### Cấp hệ thống

| Vai trò | Quyền |
| --- | --- |
| Quản trị viên | Toàn quyền, quản lý tài khoản, môi trường, liên kết, cấu hình |
| Thành viên | Tạo bảng riêng, tham gia bảng được chia sẻ |

### Trong một môi trường

| Vai trò | Đọc | Sửa văn bản | Tải/xoá tệp | Quản lý chia sẻ |
| --- | --- | --- | --- | --- |
| Chủ sở hữu | Có | Có | Có | Có |
| Biên tập | Có | Có | Có | Không |
| Chỉ xem | Có | Không | Không | Không |
| Link nhận tệp | Có | Không | Chỉ tải lên | Không |

Quyền được kiểm tra lại ở máy chủ cho cả HTTP và Socket.IO, không chỉ ẩn nút trên giao diện.

## API

API dùng cookie phiên `rtc_session`. Ví dụ đăng nhập và tạo bảng:

```bash
curl -c cookies.txt -X POST http://localhost:8088/login \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data 'username=admin&password=mat-khau'

curl -b cookies.txt http://localhost:8088/api/session
curl -b cookies.txt -X POST http://localhost:8088/boards
```

Một số endpoint chính:

| Nhóm | Endpoint |
| --- | --- |
| Phiên | `GET /api/session` |
| Bảng | `GET /api/home`, `POST /boards` |
| Ngữ cảnh | `GET /api/context?environment=<tên>` |
| Văn bản | `POST /<môi-trường>` |
| Tab | `GET/POST /<môi-trường>/tabs`, `POST /<môi-trường>/tabs/:id/rename`, `POST /<môi-trường>/tabs/:id/delete` |
| Liên kết | `GET /api/links`, `POST /<môi-trường>/share-links` |
| Tệp | `GET /<môi-trường>/files?json=true`, `POST /<môi-trường>/upload` |
| Chia sẻ công khai | `GET /s/<token-hoặc-đuôi-link>` |

`POST /<môi-trường>/share-links` nhận JSON:

```json
{
  "slug": "nhom-cua-toi",
  "role": "viewer",
  "allowUpload": false,
  "expiresAt": "2026-12-31T17:00:00.000Z"
}
```

Đuôi liên kết dài 3–48 ký tự, chỉ gồm chữ thường, số và dấu gạch ngang. Đuôi trùng trả `409`; dữ liệu không hợp lệ trả `400`. Bỏ trống đuôi để dùng token ngẫu nhiên.

## Cấu trúc dự án

```text
realtime-clipboard/
├── app/                  # Next.js App Router
│   ├── page.jsx          # Landing / dashboard
│   ├── [environment]/    # Bảng tạm và trang chia sẻ
│   ├── account/          # Tài khoản
│   ├── admin/            # Quản trị
│   ├── links/            # Liên kết của tôi
│   ├── login/ register/ setup/
│   ├── forgot-password/
│   └── globals.css       # Tailwind + theme sáng/tối
├── components/           # Nav, Shell, ClipboardShell, ShareDialog, ThemeToggle…
├── lib/
│   ├── auth.js           # Tài khoản, phiên, quyền, liên kết, OTP
│   ├── mongo-store.js    # Lưu trữ MongoDB
│   ├── s3-storage.js     # Tệp trên S3
│   ├── mailer.js         # Resend / SMTP
│   ├── text-store.js     # Tab và lịch sử văn bản
│   └── api.js            # Gọi API nội bộ từ server component
├── public/               # CSS/JS cho bảng tạm, logo, favicon
├── test/                 # Mocha + Chai
├── server.js             # Express, Socket.IO, xác thực, API
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Kiểm thử

```bash
npm test
```

Lệnh này chạy `next build` trước rồi chạy toàn bộ test Mocha. Bộ test kiểm tra:

- đăng ký, đăng nhập, phân quyền và liên kết chia sẻ;
- Dùng ngay, dashboard thành viên và trang `/links`;
- tải tệp thường, tải theo phần và giới hạn 50 MB;
- OTP quên mật khẩu và gửi mail qua Resend;
- các API tương thích với bản cũ.

Chạy nhanh lại test mà không build:

```bash
npx mocha --timeout 20000 --exit
```

## Bảo mật và vận hành

- Mật khẩu băm bằng **scrypt** với salt riêng.
- Phiên đăng nhập là cookie **HttpOnly, SameSite=Lax**, ký HMAC; đổi mật khẩu hoặc vai trò sẽ vô hiệu hoá phiên cũ.
- Liên kết chia sẻ có token ngẫu nhiên, thời hạn, số lượt và có thể thu hồi.
- Giới hạn đăng nhập và yêu cầu OTP được áp dụng phía máy chủ.
- Khi chạy công khai, hãy đặt sau HTTPS (Caddy/Nginx/Cloudflare) rồi bật `COOKIE_SECURE=true`.
- Không commit `.env`, dữ liệu trong `data/`, log hay khoá bí mật.
- Tệp tải lên được phục vụ cùng tên miền; không nên mở công khai các tệp HTML/SVG do người lạ tải lên nếu chưa có biện pháp cách ly.
- Nên sao lưu MongoDB và volume `clipboard-data` định kỳ.

## Khắc phục sự cố

**Không kết nối được cổng 8088**

Kiểm tra tiến trình đang giữ cổng và tường lửa:

```bash
# Linux/macOS
lsof -i :8088

# Windows PowerShell
Get-NetTCPConnection -LocalPort 8088
```

**MongoDB báo lỗi kết nối**

Kiểm tra `MONGODB_URI`, dịch vụ Mongo đã chạy chưa và cổng 27017 có mở trong mạng Docker không.

**Không nhận được email OTP**

Kiểm tra `RESEND_API_KEY`/`RESEND_FROM` hoặc `SMTP_*`, xem log server, xác thực tên miền gửi. Khi thử cục bộ có thể đặt `MAIL_DEV_LOG=true` để OTP xuất hiện trong log.

**Tải tệp báo 413**

Khách chưa đăng nhập bị giới hạn 50 MB mỗi tệp. Đăng nhập hoặc dùng tệp nhỏ hơn.

**Favicon hoặc giao diện còn bản cũ**

Nhấn `Ctrl+F5`; với favicon, đóng tab rồi mở lại để trình duyệt xoá cache biểu tượng.

## Giấy phép và ghi công

AnySync phát hành theo giấy phép **ISC**.

Dự án phát triển từ [SaidTorres3/realtime-clipboard](https://github.com/SaidTorres3/realtime-clipboard). Xin cảm ơn tác giả và cộng đồng mã nguồn mở đã tạo nền tảng ban đầu.
