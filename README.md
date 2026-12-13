<p align="center">
  <img src="public/brand-icon.svg" width="76" alt="AnySync" />
</p>

<h1 align="center">AnySync</h1>

<p align="center">
  Bảng tạm thời gian thực, chia sẻ tệp và cộng tác theo môi trường — có tài khoản, phân quyền và link chia sẻ.
</p>

AnySync là ứng dụng web tự host gồm hai phần chạy chung một cổng:

- **Next.js 16 + React 19 + Tailwind CSS 4** cho toàn bộ giao diện.
- **Express 4 + Socket.IO 4** cho API, xác thực, tệp và đồng bộ thời gian thực.

Mỗi môi trường (workspace) có nội dung văn bản riêng, nhiều tab, danh sách tệp, phiên bản tệp và quyền truy cập độc lập.

---

## Tính năng

### Bảng tạm thời gian thực

- Đồng bộ văn bản tức thời giữa những người đang mở cùng một môi trường.
- Nhiều tab trong một môi trường; tab mới tự đặt tên **Trang 2**, **Trang 3**…
- Đổi tên, xoá tab bằng hộp thoại của trang web.
- Lịch sử nội dung và khôi phục phiên bản văn bản.
- Chế độ chỉ xem cho người được chia sẻ quyền `viewer`.

### Tệp và tải lên

- Kéo thả, chọn tệp hoặc dán ảnh trực tiếp.
- Tải nhiều tệp, hỗ trợ tệp lớn bằng cơ chế chia nhỏ.
- Xem trước ảnh, văn bản, PDF và video.
- Quản lý phiên bản tệp, tải xuống và khôi phục phiên bản cũ.
- Khách chưa đăng nhập: tối đa **50MB mỗi tệp**.
- Có thể lưu tệp trên đĩa hoặc sao lưu sang **S3 tương thích** (AWS S3, MinIO, R2, B2…).

### Tài khoản và phân quyền

- Vai trò hệ thống: **admin** và **member**.
- Vai trò trong từng môi trường: **owner**, **editor**, **viewer**.
- Admin quản lý toàn bộ hệ thống; chủ sở hữu quản lý thành viên và link của môi trường mình.
- Đăng ký tự do có thể bật/tắt bằng `ALLOW_REGISTRATION`.
- Đổi mật khẩu, cập nhật email khôi phục và đặt lại mật khẩu bằng OTP qua email.

### Link chia sẻ

- Link ngắn `/s/<slug>` với phần đuôi tuỳ chỉnh.
- Quyền **chỉ xem**, **chỉnh sửa** hoặc **nhận tệp** (upload-only).
- Tuỳ chọn mật khẩu, ngày hết hạn chính xác, giới hạn số lượt dùng.
- Thu hồi link bất kỳ lúc nào.
- Chỉ người đã đăng nhập và có quyền quản lý mới tạo được link `editor` / nhận tệp; khách chỉ tạo được link `viewer`.
- Trang `/links` để thành viên xem lại link đã tạo, trạng thái còn hạn / hết hạn / hết lượt.

### Dùng ngay không cần tài khoản

- Tạo workspace tạm bằng nút **Dùng ngay**.
- Thiết bị lưu token quản lý trong `localStorage` và cookie.
- Khách sở hữu workspace của mình, sửa văn bản, tải tệp và tạo link viewer.
- Giới hạn 50MB mỗi tệp và không thể cấp quyền chỉnh sửa cho người khác.

### Giao diện

- Chủ đề tối navy và chủ đề sáng, chuyển bằng nút mặt trời / mặt trăng.
- Ghi nhớ lựa chọn; lần đầu theo cài đặt hệ thống, không nháy màu khi tải.
- Responsive cho desktop, tablet và mobile.
- Trạng thái kết nối realtime hiển thị ngay trên thanh soạn thảo: xanh khi kết nối, đỏ khi mất kết nối.

### Quản trị

Trang `/admin` gồm:

- thống kê tài khoản, môi trường, liên kết, bộ nhớ máy chủ;
- tạo tài khoản, đổi vai trò, khoá/mở khoá, đặt lại mật khẩu, xoá tài khoản;
- cập nhật email khôi phục;
- xem và thu hồi mọi link chia sẻ;
- đổi chủ sở hữu môi trường;
- trạng thái MongoDB, S3 và dịch vụ email (chỉ đọc — cấu hình trong `.env`).

---

## Công nghệ

| Thành phần | Công nghệ |
| --- | --- |
| Giao diện | Next.js 16 (App Router), React 19, Tailwind CSS 4 |
| Máy chủ | Node.js 22 LTS khuyến nghị, Express 4 |
| Realtime | Socket.IO 4 |
| Cơ sở dữ liệu | MongoDB 8 (tùy chọn), JSON dự phòng |
| Tệp | Đĩa cục bộ hoặc S3 tương thích |
| Email | Resend (ưu tiên) hoặc SMTP |
| Kiểm thử | Mocha 11, Chai, Supertest |

---

## Chạy nhanh

### Yêu cầu

- Node.js **20.9+** (khuyến nghị 22 LTS), npm 10+
- MongoDB 8 nếu muốn dùng cơ sở dữ liệu thật
- Docker Engine 24+ và Compose v2 nếu chạy bằng Docker

### Chạy trực tiếp

```bash
git clone https://github.com/thienhanaylai/realtime-clipboard.git
cd realtime-clipboard

npm install
cp .env.example .env     # tùy chọn, sửa cấu hình nếu cần
npm start
```

Mở `http://localhost:8088`.

Lần đầu truy cập, hệ thống chuyển tới `/setup` để tạo tài khoản quản trị đầu tiên. Tài khoản này sở hữu môi trường `default`.

Chạy production:

```bash
npm run build
NODE_ENV=production npm start
```

> Trên Windows PowerShell: `$env:NODE_ENV="production"; npm start`

### Chạy bằng Docker

```bash
git clone https://github.com/thienhanaylai/realtime-clipboard.git
cd realtime-clipboard

cp .env.example .env
# Sửa .env: mật khẩu/URI MongoDB, S3, Resend/SMTP, COOKIE_SECURE...

docker compose up -d --build
```

Mở `http://localhost:8088`.

Compose khởi động kèm:

- `app`: AnySync, cổng nội bộ `8088`, publish ra `${APP_PORT:-8088}`;
- `mongo`: MongoDB 8, chỉ truy cập trong mạng Docker;
- volume `clipboard-data` cho dữ liệu ứng dụng;
- volume `mongo-data` cho cơ sở dữ liệu.

Lệnh thường dùng:

```bash
docker compose logs -f app     # xem log
docker compose ps              # trạng thái
docker compose down            # dừng, giữ dữ liệu
docker compose down -v         # dừng và xoá toàn bộ dữ liệu
APP_PORT=9090 docker compose up -d   # đổi cổng host
```

---

## Cấu hình

Sao chép `.env.example` thành `.env`. Biến môi trường thật luôn có độ ưu tiên cao hơn file.

### Máy chủ

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Địa chỉ lắng nghe |
| `PORT` | `8088` | Cổng ứng dụng |
| `DATA_DIR` | `./data` | Thư mục dữ liệu, upload, bản sao JSON |
| `AUTH_ENABLED` | `true` | `false` trả về chế độ mở cũ, không đăng nhập |
| `ALLOW_REGISTRATION` | `true` | Cho phép tự đăng ký tại `/register` |
| `COOKIE_SECURE` | `false` | Đặt `true` khi chạy sau HTTPS |
| `APP_PORT` | `8088` | Cổng host khi dùng Docker Compose |

### MongoDB

| Biến | Mô tả |
| --- | --- |
| `MONGODB_URI` | Chuỗi kết nối, ví dụ `mongodb://127.0.0.1:27017` |
| `MONGODB_DB` | Tên database, mặc định `realtime_clipboard` |

- Trong Docker Compose, mặc định dùng `mongodb://mongo:27017`.
- Ngoài Docker, nếu bỏ trống `MONGODB_URI`, AnySync lưu JSON trong `<DATA_DIR>/auth`.
- Khi MongoDB trống, dữ liệu JSON hiện có sẽ được nhập một lần.
- MongoDB lưu tài khoản, môi trường, link chia sẻ và khoá ký phiên.

### S3

| Biến | Mô tả |
| --- | --- |
| `S3_ENDPOINT` | Endpoint tùy chỉnh, bỏ trống với AWS |
| `S3_REGION` | Region, mặc định `ap-southeast-1` |
| `S3_BUCKET` | Tên bucket; bỏ trống để dùng đĩa cục bộ |
| `S3_ACCESS_KEY_ID` | Access key |
| `S3_SECRET_ACCESS_KEY` | Secret key |
| `S3_FORCE_PATH_STYLE` | `true` với MinIO hoặc nhà cung cấp cần path-style |
| `S3_PREFIX` | Tiền tố key tùy chọn |

Tệp được sao lưu lên S3 sau khi tải lên; lượt tải xuống dùng presigned URL hết hạn sau 10 phút. Nên để bucket ở chế độ **private**.

### Email đặt lại mật khẩu

| Biến | Mô tả |
| --- | --- |
| `RESEND_API_KEY` | API key Resend; có key thì Resend được dùng trước |
| `RESEND_FROM` | Địa chỉ gửi, phải thuộc domain đã xác thực trong Resend |
| `SMTP_HOST` | SMTP dự phòng khi không có Resend key |
| `SMTP_PORT` | Mặc định `587`; dùng `465` với TLS |
| `SMTP_SECURE` | `true` cho cổng 465 |
| `SMTP_USER` / `SMTP_PASS` | Thông tin đăng nhập SMTP |
| `SMTP_FROM` | Địa chỉ gửi SMTP |
| `MAIL_DEV_LOG` | `true` chỉ khi test local: in OTP ra log, không dùng production |

Thay đổi cấu hình lưu trữ/email cần khởi động lại server hoặc `docker compose up -d`.

### Dòng lệnh

```bash
node server.js --port 9090 --host 127.0.0.1 --datadir ./data
```

---

## Sử dụng

### Quy trình cơ bản

1. Truy cập `/setup` và tạo admin đầu tiên.
2. Vào trang chủ, bấm **Tạo bảng mới** để tạo workspace ngẫu nhiên 16 ký tự.
3. Nhập văn bản, tạo thêm tab hoặc tải tệp lên.
4. Bấm **Chia sẻ** để tạo link, tuỳ chỉnh đuôi, quyền, mật khẩu, hạn dùng.
5. Người nhận mở `/s/<slug>`; nếu có mật khẩu thì nhập trước khi vào.

### Trang của thành viên

- `/` — dashboard: bảng gần đây, thống kê, tạo bảng mới.
- `/links` — link đã tạo, trạng thái, hạn dùng, số lượt, sao chép và quản lý.
- `/account` — thông tin tài khoản, email khôi phục, đổi mật khẩu.
- `/admin` — bảng điều khiển (chỉ admin).
- `/forgot-password` — yêu cầu OTP; `/forgot-password/verify` — nhập OTP và mật khẩu mới.

### Quên mật khẩu

1. Nhập email đã gắn với tài khoản.
2. Nhận mã OTP 6 chữ số, hiệu lực **10 phút**, dùng một lần.
3. Nhập sai tối đa 5 lần; yêu cầu mới sẽ thay mã cũ.
4. Đặt mật khẩu mới; mọi phiên đăng nhập cũ bị đăng xuất.
5. Giới hạn 5 yêu cầu / IP / 15 phút; phản hồi luôn giống nhau để tránh dò email tồn tại.

---

## API rút gọn

Yêu cầu HTML và API dùng chung phiên đăng nhập qua cookie `rtc_session`.

### Xác thực

| Phương thức | Đường dẫn | Mô tả |
| --- | --- | --- |
| `POST` | `/setup` | Tạo admin đầu tiên |
| `POST` | `/login` | Đăng nhập |
| `POST` | `/logout` | Đăng xuất |
| `POST` | `/register` | Đăng ký (nếu bật) |
| `GET` | `/api/session` | Trạng thái đăng nhập |
| `POST` | `/forgot-password` | Gửi OTP |
| `POST` | `/forgot-password/verify` | Đặt lại mật khẩu bằng OTP |

### Môi trường và bảng tạm

| Phương thức | Đường dẫn | Mô tả |
| --- | --- | --- |
| `GET` | `/api/home` | Dashboard: bảng gần đây, thống kê |
| `POST` | `/boards` | Tạo workspace ngẫu nhiên |
| `GET` | `/api/context?environment=<env>` | Quyền và thông tin môi trường |
| `GET` | `/<env>/files` | Danh sách tệp (`?json=true`) |
| `POST` | `/<env>` | Ghi văn bản môi trường |
| `GET/POST` | `/<env>/tabs` | Liệt kê / tạo tab |
| `POST` | `/<env>/tabs/:id/rename` | Đổi tên tab |
| `POST` | `/<env>/tabs/:id/delete` | Xoá tab |

### Chia sẻ

| Phương thức | Đường dẫn | Mô tả |
| --- | --- | --- |
| `POST` | `/<env>/share-links` | Tạo nhanh link (JSON) |
| `GET` | `/<env>/access` | Trang quản lý quyền và link |
| `GET` | `/s/<slug>` | Mở link chia sẻ |
| `GET` | `/api/links` | Link do tài khoản hiện tại tạo |

### Tệp

| Phương thức | Đường dẫn | Mô tả |
| --- | --- | --- |
| `POST` | `/<env>/upload` | Tải tệp lên |
| `GET` | `/<env>/files/:name` | Tải xuống |
| `DELETE` | `/<env>/files/:name` | Xoá tệp |
| `GET` | `/<env>/files/:name/versions` | Danh sách phiên bản |

---

## Cấu trúc dự án

```text
AnySync/
├── app/                     # Next.js App Router
│   ├── admin/               # Bảng điều khiển
│   ├── account/             # Tài khoản
│   ├── links/               # Link đã tạo
│   ├── [environment]/       # Workspace và trang chia sẻ
│   ├── forgot-password/     # Yêu cầu / nhập OTP
│   ├── login/ register/ setup/
│   ├── layout.jsx globals.css
│   └── page.jsx             # Landing hoặc dashboard
├── components/              # Nav, Shell, ClipboardShell, dialog, theme...
├── lib/
│   ├── auth.js              # Tài khoản, phiên, quyền, OTP
│   ├── mongo-store.js       # MongoDB
│   ├── s3-storage.js        # S3 presigned
│   ├── mailer.js            # Resend / SMTP
│   ├── text-store.js        # Tab và nội dung
│   └── api.js               # SSR -> API nội bộ
├── public/                  # clipboard.js, styles.css, icon
├── test/                    # Mocha: auth, quyền, link, Resend
├── server.js                # Express + Socket.IO + Next
├── docker-compose.yml
├── Dockerfile
└── .env.example
```

---

## Kiểm thử

```bash
npm test
```

Lệnh này chạy `next build` trước, sau đó toàn bộ test Mocha. Bộ test dùng thư mục dữ liệu tạm và không ảnh hưởng dữ liệu thật.

Chạy nhanh không build lại:

```bash
npx mocha --timeout 20000 --exit
```

---

## Bảo mật và vận hành

- Mật khẩu băm bằng **scrypt** kèm salt ngẫu nhiên.
- Phiên đăng nhập là cookie HMAC ký, `HttpOnly`, `SameSite=Lax`, hết hạn sau 7 ngày.
- Đổi mật khẩu, vai trò hoặc khoá tài khoản sẽ vô hiệu hoá phiên cũ.
- Kiểm tra quyền ở cả HTTP và Socket.IO; không tin quyền phía client.
- Link chia sẻ có token ngẫu nhiên, mật khẩu tuỳ chọn, hạn dùng và số lượt.
- Giới hạn đăng nhập và yêu cầu OTP theo IP.
- Chạy sau HTTPS và đặt `COOKIE_SECURE=true` trước khi mở Internet.
- Không mở tệp HTML/SVG do người khác tải lên nếu không tin cậy — tệp được phục vụ từ cùng tên miền ứng dụng.
- Không commit `.env`, log, `data/` hoặc thông tin đăng nhập.

---

## Giấy phép

ISC. Dự án phát triển từ ý tưởng [realtime-clipboard](https://github.com/SaidTorres3/realtime-clipboard) của SaidTorres3.

<p align="center"><sub>AnySync — đồng bộ nhanh, chia sẻ gọn.</sub></p>
