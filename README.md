# AnySync

A powerful real-time web application built with Next.js, Express, and Socket.IO that enables seamless text and file sharing between multiple devices. Accounts, per-environment roles and revocable share links keep every workspace under control, while text and files still synchronize instantly across all connected devices. Pages are rendered by Next.js (App Router) with Tailwind CSS; Express keeps the REST API, Socket.IO and authorization.

## Screenshots

<img src="/images/v2.2.0/frontend.png" width="800">
<img src="/images/v2.2.0/phone.png" width="300">
<img src="/images/batch.png" width="800">

## Features

### Core Features

- **Accounts & Permissions**: First-run admin setup, user management and per-environment access control
- **Email Password Reset**: A 6-digit OTP by email restores an account without administrator help
- **Member Dashboard**: Recent boards for every signed-in user, plus a `/links` page with the status of every link they created
- **Share Links**: Invite guests with a custom `/s/...` tail, optional password, expiry and usage limit
- **Upload Links**: Let guests drop files without an account, capped at 50MB per file
- **Use Now**: Create a private workspace without registering; a device token reopens and manages it
- **Real-time Synchronization**: Text and files update instantly across all connected devices
- **Local history:** Keep track of **your** text changes with local history.
- **Multi-Device Support**: Share seamlessly between desktops, tablets, and mobile devices
- **CLI-Friendly**: Full support for `curl`, `wget`, and PowerShell commands

### File Management

- **Drag & Drop Upload**: Simple drag-and-drop interface for quick file uploads
- **Multiple File Upload**: Upload multiple files simultaneously with progress tracking
- **Large File Support**: Chunked upload system handles files of any size efficiently
- **File Versioning**: Automatic version control for all uploaded files
  - Keep track of all file versions with timestamps
  - Restore previous versions with one click
  - Compare and manage different file versions
- **Smart File Previews**:
  - In-browser preview for images (JPG, PNG, GIF, WebP, SVG, BMP, TIFF)
  - Text file preview with syntax highlighting
  - PDF viewer integrated in the browser
- **Clipboard Image Paste**: Paste images directly from clipboard (Ctrl+V/Cmd+V)
- **File Deletion**: Delete individual versions or all versions of a file

### Environment System

- **Multiple Environments**: Create isolated workspaces using custom paths (e.g., `/myproject`, `/team`)
- **Automatic Cleanup**: Empty environments are automatically cleaned up
- **Per-Environment Files**: Each environment has its own text and file storage
- **Named Editor Tabs**: Keep several named text tabs inside one workspace, each with its own real-time sync and local history
- **Easy Switching**: Navigate between environments with simple URL paths
- **Ownership & Roles**: Each environment has an owner plus `viewer` and `editor` members

### Authentication & Sharing

- **First-Run Setup**: The first visit creates the administrator account, no manual seeding required
- **Global Roles**: `admin` manages users and every environment; `member` only sees what is shared
- **Session Security**: scrypt password hashing, HMAC-signed session cookies and login rate limiting
- **Share Links**: Per-environment links that grant `viewer` or `editor` access, optionally protected by a password, an expiry date or a maximum number of uses, and revocable at any time
- **Read-Only Mode**: Viewers see the live text and files but every write route and socket event is rejected

### Modern UI/UX

- **Next.js App Router**: Server-rendered pages with React 19 and Tailwind CSS v4
- **Clean, Modern Interface**: Dark theme shared by the clipboard and account pages
- **Responsive Design**: Works perfectly on desktop, tablet, and mobile
- **Real-time Updates**: Changes appear instantly without page refresh
- **Upload Progress Tracking**: Visual progress bars for all uploads
- **Font Awesome Icons**: Professional iconography throughout

### Developer Features

- **RESTful API**: Complete API for programmatic access
- **WebSocket Support**: Real-time updates via Socket.IO
- **Next.js + Express**: One process serves pages and APIs on the same port
- **Docker Support**: Easy deployment with Docker and docker-compose
- **ES Modules**: Modern JavaScript module system
- **Comprehensive Testing**: Full test suite with Mocha and Chai
- **Sanitized Filenames**: Automatic filename sanitization for security

## Prerequisites

- Node.js 22 LTS recommended (Next.js 16 requires Node.js 20.9 or newer)
- npm (v10 or higher)

For the Docker setup you only need Docker Engine 24+ with the Compose v2 plugin (bundled with Docker Desktop and current Docker Engine packages on Linux).

## Installation

1. Clone the repository:

```bash
  git clone https://github.com/thienhanaylai/realtime-clipboard.git
  cd realtime-clipboard
```

2. Install the dependencies:

```bash
  npm install
```

3. Optional production build (Next.js pages):

```bash
  npm run build
```

`npm start` runs the custom server in development mode. For production, build first and start with `NODE_ENV=production npm start`.

## Usage

### Starting the Server

1. Start the server:

```bash
  npm start
  # or
  node server.js
```

  The default host is `0.0.0.0` and the default port is `8088`.

2. To specify a custom host and port:

```bash
  node server.js -a 0.0.0.0 -p 8088
```

  To specify a custom data directory where all uploaded files and shared text will be stored:

```bash
  node server.js --datadir /path/to/your/data
```

  You can also use an environment variable:

```bash
  DATA_DIR=/path/to/your/data node server.js
```

  By default, data is stored in the `./data` directory within the application folder.

4. Access the application:
   - Open your web browser and navigate to `http://localhost:8088`
   - Replace `localhost` with your machine's IP address to access from other devices on your network

### First Run

On a fresh data directory the application redirects to `/setup`, where you create the first administrator account. That account automatically owns the `default` environment (reachable at `/default`); signed-in visits to `/` open the dashboard with recent boards.

After setup:

- `/login` signs in an existing account
- `/register` lets visitors create a `member` account (enabled by default; set `ALLOW_REGISTRATION=false` to close it)
- `/account` lets a user change their password, update the email used for password recovery and lists the environments they own
- `/forgot-password` sends a 6-digit OTP by email and `/forgot-password/verify` sets a new password
- `/links` lists every share link the user created, including active, expired and used-up links
- `/admin` lets an administrator create users, change roles, reset passwords, lock accounts and assign environment owners; MongoDB and S3 settings are read-only there because they are configured in `.env` before startup

### Accounts and Permissions

Global roles:

| Role | Capabilities |
| --- | --- |
| `admin` | Manage users, environments and shares; full read/write access everywhere |
| `member` | Access only environments they own or were invited to |

Per-environment roles:

| Role | Capabilities |
| --- | --- |
| `owner` | Read/write plus sharing and membership management |
| `editor` | Read/write text and files |
| `viewer` | Read-only; every write request is rejected with `403` |

A user who navigates to an environment they cannot access gets a `403` page. If the environment has no owner yet, the page offers to create it, which makes the visitor its owner.

### Share Links

The homepage does not open a clipboard directly. Signed-in users see a dashboard with their recent boards and a **Tạo bảng mới** button, which creates a random 16-character workspace such as `/k3m9x2q7r4t8b1n6` and opens it, so every clipboard starts private by default. Visitors who are not signed in see a share-link entry page first: paste a code or a `/s/...` link to open it, with **Login** and (when enabled) **Register** offered below. Open the workspace and click **Share** in the header.

The quick share dialog can create a link with:

- a custom tail, e.g. `/s/nhom-cua-toi` (letters, digits and dashes, 3–48 characters; duplicates are rejected with `409`)
- `viewer` or `editor` access — only the workspace owner or an admin may pick `editor`
- no account required for the recipient

Guests who are not signed in always share with **viewer** access, even if they opened the workspace with an editor link. Leaving the custom tail empty generates a random token instead.

For passwords, expiry dates and usage limits, open the full **access page** (`/<environment>/access`) from the share dialog. Revoking a link invalidates it immediately, including for visitors who already opened it.

#### Upload links

The share dialog also has **Tạo link nhận tệp** (create an upload link). An upload link:

- opens the workspace read-only, but shows the upload area to the recipient
- lets a guest push files without an account; text editing and file deletion stay blocked
- only keeps the share token on the recipient's device (`localStorage`), and upload requests also accept it through the `X-Share-Token` header
- limits guests who are not signed in to **files under 50MB each**; signed-in users keep the normal limits

Only the signed-in workspace owner or an admin may create upload links, and the checkbox “Cho phép người nhận tải tệp lên” on the access page adds the same permission to a password/expiry-protected link.

### Using Environments

The signed-in dashboard at `http://localhost:8088` lists the boards you own or were invited to, and **Tạo bảng mới** creates a workspace with a random 16-character name, so every clipboard starts private by default. Share the link when you want others to join; guests can also open a link directly from the homepage input. The **Liên kết** page (`/links`) shows every link you created with its active, expired or used-up status.

Existing environments stay reachable by their path:

- Legacy default environment: `http://localhost:8088/default`
- Named environments: `http://localhost:8088/myproject`, `http://localhost:8088/team-alpha`
- A path without an owner shows a "create this environment" page; creating it makes you the owner

Each environment maintains its own separate text and file storage.

#### Use now without an account

Anonymous visitors can press **Dùng ngay** on the homepage. The server creates a private 16-character workspace and returns a signed guest token, kept in `localStorage` (`rtc.guest.workspaces`) and in an HttpOnly cookie. The token is the only key to reopen or manage that workspace later: the homepage lists workspaces saved on the device with a **Quản lý link** button that restores the grant through `POST /guest/resume`.

Guest workspaces can edit their own text and upload files, but they are limited:

- every file must be **under 50MB**
- share links created there are always `viewer`; only a signed-in owner or admin can hand out `editor` or upload permission
- adding members by username is unavailable

Losing the browser storage and the cookie means losing access to that guest workspace, so keep its URL or token if the content matters.

### Web Interface

- **Text Sharing**: Type in the textarea and your text syncs automatically across all devices
- **File Upload**:
  - Drag and drop files onto the upload area
  - Click the upload area to browse and select files
  - Paste images directly with Ctrl+V (Cmd+V on Mac)
- **File Management**:
  - Click on files to download
  - View image, txt and PDF previews by clicking the preview icon
  - See file version history by clicking the version badge
  - Delete files or specific versions using the delete button

### Docker Deployment

The repository ships a production `Dockerfile` and a `docker-compose.yml` that runs the app together with MongoDB. The app always listens on port **8088** inside the container; Compose publishes it on the host as `8088` by default.

Requirements on the Linux machine:

- Docker Engine 24+ and the Compose v2 plugin (`docker compose version`)
- No Node.js, MongoDB or other runtime needs on the host

```bash
git clone https://github.com/thienhanaylai/realtime-clipboard.git
cd realtime-clipboard

# Configure MongoDB, S3, cookies and host port before starting.
# Edit .env now; storage settings are not changed from /admin.
cp .env.example .env

docker compose up -d --build
```

Then open `http://localhost:8088` (or `http://<server-ip>:8088`). On a fresh volume the app redirects to `/setup` so you can create the first administrator.

What Compose starts:

| Service | Purpose | Published port |
| --- | --- | --- |
| `app` | Next.js pages + Express API + Socket.IO, production build | `${APP_PORT:-8088}` → `8088` |
| `mongo` | MongoDB 8 for accounts, environments and share links | internal only |

Persistent data lives in two named volumes:

- `clipboard-data` → `/app/data`: uploads, shared text, JSON mirror, signing key
- `mongo-data` → `/data/db`: accounts, environments, share links

Useful commands:

```bash
docker compose logs -f app          # follow application logs
docker compose ps                   # service and health status
docker compose down                 # stop, keep all data
docker compose down -v              # stop and DELETE all data
docker compose up -d --build        # rebuild after pulling new code

# Publish the app on another host port, e.g. 9090
APP_PORT=9090 docker compose up -d
```

S3 storage is configured through the `S3_*` variables in `.env` before starting (see the S3 section below). Leave `S3_BUCKET` empty to store files on the `clipboard-data` volume instead.

If you terminate HTTPS in a reverse proxy (Nginx, Caddy, Traefik), set `COOKIE_SECURE=true` in `.env` and restart with `docker compose up -d`.

Run the image without Compose (JSON auth store, no MongoDB container):

```bash
docker build -t realtime-clipboard .
docker run -d --name realtime-clipboard \
  -p 8088:8088 \
  -v realtime-clipboard-data:/app/data \
  realtime-clipboard
```

To connect an external MongoDB in that case, add `-e MONGODB_URI=mongodb://host:27017`.

## API Reference

The AnySync provides a comprehensive REST API for programmatic access. All endpoints support both the default environment and custom environments.

### Authentication

Environment endpoints require either a signed-in session or a valid share-link grant. Without one the API replies `401` with a JSON error (`{"error":"Authentication required",...}`); the browser is redirected to `/login` instead.

Sign in once and reuse the cookie jar for every call:

```bash
curl -c cookies.txt -X POST http://localhost:8088/login \
  -d "username=admin" -d "password=your-password"

curl -b cookies.txt http://localhost:8088/myproject/files?json=true
```

Share-link visitors can do the same through the share URL, including its optional password:

```bash
curl -c cookies.txt -X POST http://localhost:8088/s/<token> -d "password=..."
curl -b cookies.txt http://localhost:8088/<environment>/files?json=true
```

Requests with a `viewer` grant are read-only: `POST`, `PUT` and `DELETE` return `403`. Set `AUTH_ENABLED=false` to restore the original unauthenticated API.

### Text Operations

#### Get Shared Text

```bash
# Default environment
curl http://localhost:8088

# Custom environment
curl http://localhost:8088/myproject
```

Each workspace has named editor tabs. Without `?tab=`, the API reads the first
tab; pass a tab id (from `GET /myproject/tabs`) to read another one.

#### Update Shared Text

```bash
# Default environment
curl -X POST http://localhost:8088 -d "your text here"

# Custom environment
curl -X POST http://localhost:8088/myproject -d "your text here"

# A specific editor tab
curl -X POST "http://localhost:8088/myproject?tab=<tabId>" -d "your text here"
```

#### Editor Tabs

```bash
# List tabs
curl -b cookies.txt http://localhost:8088/myproject/tabs

# Create a named tab
curl -b cookies.txt -X POST http://localhost:8088/myproject/tabs \
  -H "Content-Type: application/json" -d '{"name":"Ghi chú"}'

# Rename a tab
curl -b cookies.txt -X POST http://localhost:8088/myproject/tabs/<tabId>/rename \
  -H "Content-Type: application/json" -d '{"name":"Kế hoạch"}'

# Delete a tab (the last tab cannot be deleted)
curl -b cookies.txt -X POST http://localhost:8088/myproject/tabs/<tabId>/delete
```

#### Create a Share Link

Anyone who can read the environment may create a viewer link. Only the signed-in owner or an admin may ask for `editor` or upload permission; guests always get `viewer`.

```bash
curl -b cookies.txt -X POST http://localhost:8088/myproject/share-links \
  -H "Content-Type: application/json" \
  -d '{"slug":"nhom-cua-toi","role":"editor"}'
# => {"ok":true,"slug":"nhom-cua-toi","role":"editor","url":"http://localhost:8088/s/nhom-cua-toi",...}

# Upload link: recipients may upload files but not edit text
curl -b cookies.txt -X POST http://localhost:8088/myproject/share-links \
  -H "Content-Type: application/json" \
  -d '{"slug":"nop-bai","allowUpload":true}'
# => {"ok":true,"slug":"nop-bai","role":"viewer","allowUpload":true,...}
```

A duplicate custom tail answers `409`; an invalid tail answers `400`.

### File Operations

#### Upload File (using curl -T)

```bash
# Default environment - single file
curl http://localhost:8088 -T document.pdf

# Custom environment
curl http://localhost:8088/myproject -T document.pdf

# Upload multiple files (multiple -T flags)
curl http://localhost:8088 -T file1.txt -T file2.txt
```

#### List Files

```bash
# Default environment - simple list
curl http://localhost:8088/files

# JSON format
curl http://localhost:8088/files?json=true

# Custom environment
curl http://localhost:8088/myproject/files
```

#### Download File

```bash
# Default environment
curl http://localhost:8088/files/document.pdf --output document.pdf

# Or use -o shorthand
curl http://localhost:8088/files/document.pdf -o document.pdf

# Custom environment
curl http://localhost:8088/myproject/files/document.pdf -o document.pdf
```

#### Delete File

```bash
# Default environment - deletes all versions
curl -X DELETE http://localhost:8088/files/document.pdf

# Custom environment
curl -X DELETE http://localhost:8088/myproject/files/document.pdf
```

**Note**: The API always deletes all versions of a file. Version-specific operations are only available through the web interface.

### File Preview Operations

#### Preview Text Files

```bash
# Returns JSON with file content
curl http://localhost:8088/files/readme.txt/preview

# Custom environment
curl http://localhost:8088/myproject/files/readme.txt/preview
```

Supports: `.txt`, `.md`, `.json`, `.xml`, `.csv`, `.log`, `.yaml`, `.yml`, code files, and more

#### PDF Preview

Access PDF files directly in browser:

```
http://localhost:8088/files/document.pdf/pdf-preview
```

## Project Structure

```
realtime-clipboard/
├── server.js                 # Express + Socket.IO + API, hosts Next.js
├── app/                      # Next.js App Router pages (Tailwind CSS)
│   ├── layout.jsx           # Root layout and global styles
│   ├── page.jsx             # Default environment clipboard
│   ├── [environment]/       # Clipboard and access page per environment
│   ├── login/ setup/        # Sign-in and first-run setup
│   ├── register/ account/   # Registration and profile
│   ├── admin/               # User and environment administration
│   ├── access/              # Sharing page for the default environment
│   ├── error/               # Access denied / not found pages
│   └── s/[token]/           # Share-link landing and password prompt
├── components/              # Shared React UI (Nav, Shell, ClipboardShell, ...)
├── lib/
│   ├── auth.js              # Users, sessions, roles, environments and share links
│   ├── mailer.js            # SMTP password-reset email (OTP/nodemailer)
│   ├── mongo-store.js       # MongoDB persistence (accounts, environments, shares)
│   ├── s3-storage.js        # Optional S3 mirror and presigned downloads
│   ├── text-store.js        # Named live-editor tabs per environment
│   └── api.js               # Server-side JSON API client used by pages
├── public/
│   ├── clipboard.js         # Realtime clipboard client logic
│   ├── styles.css           # Clipboard layout and widget styles
├── .env.example             # MongoDB, S3 and server configuration template
├── next.config.mjs          # Next.js configuration
├── postcss.config.mjs       # Tailwind CSS v4 PostCSS plugin
├── package.json             # Project dependencies and scripts
├── docker-compose.yml       # App + MongoDB + optional S3 configuration
├── Dockerfile               # Multi-stage production image (Node 22, port 8088)
├── .dockerignore            # Keeps node_modules, data and secrets out of the image
├── data/
│   ├── auth/               # Local mirror/backup of accounts and shares
│   │   ├── users.json
│   │   ├── environments.json
│   │   ├── shares.json
│   │   └── secret.key      # HMAC key for sessions and share grants
│   ├── uploads/            # Uploaded files organized by environment
│   │   ├── default/        # Default environment files
│   │   │   └── .versions/  # File version history
│   │   └── [env-name]/     # Custom environment files
│   ├── temp/               # Temporary storage for chunked uploads
│   └── sharedText/         # Text content per environment
│       ├── default.txt     # Legacy single text (imported into the first tab)
│       └── [env-name]/     # tabs.json plus one file per named editor tab
├── temp/                    # Temporary storage for chunked uploads
├── test/                    # Test suite
│   ├── test.js             # Legacy API and real-time tests
│   ├── auth.test.js        # Authentication, roles and share-link tests
│   └── test files/         # Test fixtures
└── images/                  # Documentation images
```

## Key Technologies

- **Pages**: Next.js (v16.5, App Router) & React (v19)
- **Styling**: Tailwind CSS (v4)
- **Backend Framework**: Express.js (v4.19.2)
- **Real-time Engine**: Socket.IO (v4.7.5)
- **File Upload**: Multer (v1.4.5) & Busboy (v1.6.0)
- **Icons**: Font Awesome (v6.5.0)
- **Testing**: Mocha (v11) & Chai (v5.1.1)
- **Security**: sanitize-filename (v1.6.3), Node.js `crypto` (scrypt, HMAC-SHA256)
- **Unique IDs**: UUID (v13.0.0)

## Configuration

### Environment Variables

```bash
HOST=0.0.0.0          # Server host (default: 0.0.0.0)
PORT=8088             # Server port (default: 8088)
DATA_DIR=./data       # Local data directory for uploads, text and backups (default: ./data)
AUTH_ENABLED=true     # Require accounts and access control (default: true)
ALLOW_REGISTRATION=true  # Allow self-service sign-up at /register (default: true)
COOKIE_SECURE=false   # Send session cookies with the Secure flag (default: false)

RESEND_API_KEY=        # Resend API key; enables password reset email
RESEND_FROM=          # Verified sender, e.g. AnySync <no-reply@example.com>
SMTP_HOST=            # SMTP fallback; ignored when RESEND_API_KEY is set
SMTP_PORT=587
SMTP_SECURE=false     # true for implicit TLS (usually port 465)
SMTP_USER=
SMTP_PASS=
SMTP_FROM=            # Sender address; defaults to SMTP_USER
MAIL_DEV_LOG=false    # Print OTP to the server log for local testing only

MONGODB_URI=mongodb://127.0.0.1:27017 # MongoDB connection string
MONGODB_DB=realtime_clipboard         # Database name (default: realtime_clipboard)

S3_ENDPOINT=          # Optional custom endpoint (MinIO, R2, B2...)
S3_REGION=ap-southeast-1
S3_BUCKET=            # Leave empty to keep files on local disk
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_FORCE_PATH_STYLE=false # true for MinIO and some S3-compatible providers
S3_PREFIX=            # Optional key prefix, e.g. realtime-clipboard/
```

The server reads a local `.env` file automatically; copy `.env.example` to `.env` and adjust it. Real environment variables always win over the file.

Set `AUTH_ENABLED=false` to run in the original open mode, where every environment is readable and writable without signing in. `COOKIE_SECURE=true` is recommended whenever the app is served over HTTPS; restart the server after changing configuration.

### Password reset email

Accounts created at `/setup` or `/register` include an email address, and `/admin` lets an administrator add or change one later. The same address can be updated by the account owner at `/account`.

Resend is the recommended provider. Create an API key in the Resend dashboard, verify the sending domain there, then add both values to `.env` before starting the app:

```bash
RESEND_API_KEY=re_your_api_key
RESEND_FROM=AnySync <no-reply@yourdomain.com>
```

`RESEND_FROM` must use the verified domain. While testing without a domain, Resend's `onboarding@resend.dev` only delivers to the email address that owns the Resend account, so use your own address. When `RESEND_API_KEY` is set it always takes priority; SMTP is only a fallback for self-hosted mail servers:

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=no-reply@example.com
SMTP_PASS=your-smtp-password
SMTP_FROM=AnySync <no-reply@example.com>
```

The reset flow is:

1. `/forgot-password` accepts an email and always shows the same confirmation, whether or not the address exists.
2. A 6-digit OTP valid for 10 minutes is emailed. It can be used once, allows at most 5 wrong attempts and is replaced by a newer request.
3. `/forgot-password/verify` checks the OTP and sets the new password. Every existing session is signed out.

Requests are limited to 5 per IP within 15 minutes. If neither Resend nor SMTP is configured, the app stays usable but cannot send codes; for local testing only, set `MAIL_DEV_LOG=true` to print the OTP to the server log. Never enable that in production.

### MongoDB

Accounts, environment permissions, share links and the cookie signing key are stored in MongoDB. The JSON files in `DATA_DIR/auth` are kept as a local backup/mirror, but the database is the source of truth once `MONGODB_URI` is set.

- On first start with an empty database, any existing JSON data is imported automatically.
- With no `MONGODB_URI`, the app keeps working with the JSON files only (useful for tests and offline demos).
- The bundled `docker-compose.yml` starts a `mongo:8` service and points the app at it. Set `MONGODB_URI` and `MONGODB_DB` in `.env` before `docker compose up -d`; Compose falls back to `mongodb://mongo:27017` when the variable is unset.
- A local MongoDB installation is enough for development: `mongodb://127.0.0.1:27017`.
- MongoDB settings are read at startup. `/admin` only shows the active connection; change `.env` and restart the app container to apply a new URI.

Share links created from the clipboard dialog or the access page can expire at an exact date/time or after a number of days. Expiry, usage limits, roles and upload permission are all persisted in MongoDB.

### S3 file storage

When `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` are set, every uploaded file and file version is mirrored to S3 under:

```text
<prefix><environment>/files/<filename>
<prefix><environment>/versions/<filename>/<version-file>
```

Downloads are served through short-lived presigned URLs, so the browser fetches the file directly from S3 while the app keeps local metadata for listings, previews and versions. If S3 is not configured, everything stays on the local disk. Keep the bucket private: access is granted only through the signed URLs.

Set the `S3_*` variables in `.env` before starting the container. S3 is read at startup, `/admin` only displays the current configuration, and editing `.env` requires `docker compose up -d` to recreate the app.

Example for MinIO:

```bash
S3_ENDPOINT=http://127.0.0.1:9000
S3_REGION=us-east-1
S3_BUCKET=realtime-clipboard
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin
S3_FORCE_PATH_STYLE=true
```

Reset a password: signed-in users can update their email and password at `/account`, or use `/forgot-password` to receive an OTP. An administrator can also reset any password from `/admin`. If no administrator can sign in, remove the user document from MongoDB (`users` collection) with MongoDB disabled, edit/delete `DATA_DIR/auth/users.json`. Sessions are signed with a key stored in MongoDB (`settings` collection) and mirrored to `DATA_DIR/auth/secret.key`; deleting both signs every user out.

### Command Line Options

```bash
node server.js -a <host> -p <port> --datadir <data_directory>
```

Example:

```bash
node server.js -a 127.0.0.1 -p 3000 --datadir /path/to/data
```

## Testing

Run the test suite:

```bash
npm test
```

The test suite includes:

- Text synchronization tests
- File upload and download tests
- Multi-environment tests
- API endpoint tests
- Real-time update tests
- Authentication, role and share-link tests (`test/auth.test.js`, run against a temporary data directory)

The legacy API suite runs with `AUTH_ENABLED=false` so it keeps exercising the original open endpoints.

## Performance & Scalability

- **Chunked Uploads**: Files larger than 10MB are automatically chunked for reliable transfer
- **Automatic Cleanup**:
  - Stale upload sessions cleaned every 10 seconds
  - Empty environments cleaned every 5 minutes
  - Orphaned temporary files removed on startup
- **Memory Efficient**: Text is cached in memory and persisted to disk
- **Version Control**: Old file versions stored separately with efficient metadata tracking

## Security Features

- **Filename Sanitization**: All filenames are sanitized to prevent path traversal attacks
- **Password Hashing**: scrypt with per-user salts; passwords are never stored or logged in clear text
- **Signed Sessions**: HMAC-SHA256 cookies with expiry and a per-user session version, so password, role or status changes sign old sessions out
- **Share-Link Grants**: Signed per-environment grants that are revalidated against the share store on every request
- **Persistent Accounts**: Passwords and permissions live in MongoDB; the JSON files in `data/auth` are only a local backup
- **Private S3 Downloads**: Files are served through short-lived presigned URLs, so the bucket never needs to be public
- **Login Rate Limiting**: 10 failed attempts per IP and username within 15 minutes
- **MIME Type Detection**: Proper content-type headers for secure file serving
- **Isolated Environments**: Each environment has completely separate storage
- **Upload Limits**: Authenticated users keep the normal limits; guests without an account may only upload files under 50MB each
- **Session Cleanup**: Automatic cleanup of abandoned upload sessions

## Use Cases

- **Quick File Transfer**: Share files between your devices without USB drives or cloud storage
- **Development Teams**: Share code snippets, logs, and files in isolated team environments
- **Cross-Platform Clipboard**: Universal clipboard that works across Windows, Mac, Linux, iOS, and Android
- **Temporary File Sharing**: Quick file sharing with expiring, revocable share links
- **Local Network Sharing**: Fast file transfer within your local network
- **CI/CD Integration**: Use the API to upload build artifacts or download configuration files
- **Remote Support**: Share logs and files with remote team members instantly

## Browser Support

- Chrome/Edge (v90+)
- Firefox (v88+)
- Safari (v14+)
- Mobile browsers (iOS Safari, Chrome Mobile)

## Troubleshooting

### Port Already in Use

If port 8088 is already in use:

```bash
node server.js -p 8089
```

### Cannot Access from Other Devices

1. Check your firewall settings - ensure port 8088 is open
2. Verify you're using your machine's IP address, not `localhost`
3. Ensure devices are on the same network

### Upload Fails for Large Files

- Files are automatically chunked if larger than 10MB
- Check available disk space in the `data/uploads` directory
- Increase upload limits if needed in `server.js`

### Environment Not Showing Files

- Refresh the page to resync
- Check browser console for WebSocket connection errors
- Verify the environment path in the URL

### Locked Out or Forgot the Admin Password

- The administrator can reset any password from `/admin`; use it to recover a member account
- If no administrator can sign in, stop the server and start it with a fresh `DATA_DIR` to reach `/setup` again (existing files stay in the old directory)
- Deleting `DATA_DIR/auth/secret.key` signs everybody out without touching accounts

## License

This project is licensed under the MIT License - see the `LICENSE` file for details.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request. For major changes:

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Please make sure to:

- Update tests as appropriate
- Update documentation for new features
- Follow the existing code style
- Test your changes thoroughly

## Support

If you encounter any issues or have questions:

- Open an issue on GitHub
- Check existing issues for solutions
- Review the troubleshooting section above

## Acknowledgements

Built with these amazing open-source projects:

- **[Next.js](https://nextjs.org/)** - React framework for the pages
- **[React](https://react.dev/)** - UI library
- **[Express](https://expressjs.com/)** - Fast, unopinionated web framework
- **[Socket.IO](https://socket.io/)** - Real-time bidirectional event-based communication
- **[Multer](https://github.com/expressjs/multer)** - Node.js middleware for handling multipart/form-data
- **[Tailwind CSS](https://tailwindcss.com/)** - Utility-first CSS framework
- **[Font Awesome](https://fontawesome.com/)** - Icon library and toolkit
- **[Busboy](https://github.com/mscdex/busboy)** - Streaming parser for HTML form data
- **[UUID](https://github.com/uuidjs/uuid)** - Generate RFC-compliant UUIDs
- **[Mocha](https://mochajs.org/)** & **[Chai](https://www.chaijs.com/)** - Testing frameworks

Special thanks to all contributors and users who have helped improve this project!

---

**Made with ❤️ for the open-source community**

⭐ Star this repository if you find it useful!
