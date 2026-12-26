import { spawn } from 'child_process';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { generateToken } from '../lib/totp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// These tests run the real server in a child process with a throwaway data
// directory, so they never touch ./data and cannot see the AUTH_ENABLED=false
// that the legacy API tests set in this same process.
describe('Authentication, roles and share links', function () {
  this.timeout(30000);

  const port = 18000 + Math.floor(Math.random() * 500);
  const base = `http://127.0.0.1:${port}`;
  let server;
  let dataDir;
  let serverLog = '';

  const jars = {
    admin: createJar(),
    bob: createJar(),
    guest: createJar(),
    anon: createJar(),
    uploadGuest: createJar(),
    guestOwner: createJar(),
    restoredGuest: createJar(),
    mfa: createJar(),
  };

  function createJar() {
    const store = new Map();
    return {
      get header() {
        return [...store.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
      },
      capture(res) {
        for (const line of res.headers.getSetCookie?.() || []) {
          const [pair] = line.split(';');
          const index = pair.indexOf('=');
          const name = pair.slice(0, index).trim();
          const value = pair.slice(index + 1).trim();
          if (!value || /Max-Age=0/i.test(line)) store.delete(name);
          else store.set(name, value);
        }
      },
    };
  }

  async function request(method, url, { jar, body, html = true, json = null, text = null, headers = null } = {}) {
    const res = await fetch(base + url, {
      method,
      redirect: 'manual',
      headers: {
        accept: html ? 'text/html,application/xhtml+xml' : 'application/json',
        ...(html ? { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } : {}),
        ...(jar && jar.header ? { cookie: jar.header } : {}),
        ...(text !== null
          ? { 'content-type': 'text/plain' }
          : json || body
            ? { 'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded' }
            : {}),
        ...(headers || {}),
      },
      body: text !== null ? text : json ? JSON.stringify(json) : body,
    });
    jar?.capture(res);
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  }

  async function waitForServer() {
    for (let attempt = 0; attempt < 150; attempt += 1) {
      try {
        const res = await fetch(base + '/ping');
        if (res.ok) return;
      } catch {
        // server not up yet
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`server did not start:\n${serverLog}`);
  }

  async function waitForOtp(email) {
    const prefix = `[mail] OTP for ${email}: `;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const line = serverLog.split('\n').reverse().find((entry) => entry.includes(prefix));
      const match = line?.slice(line.indexOf(prefix) + prefix.length).match(/^\d{6}/);
      if (match) return match[0];
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`no OTP email logged for ${email}:\n${serverLog}`);
  }

  before(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtc-auth-test-'));
    server = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: {
        ...process.env,
        AUTH_ENABLED: 'true',
        DATA_DIR: dataDir,
        PORT: String(port),
        NODE_ENV: 'production',
        ALLOW_REGISTRATION: 'true',
        COOKIE_SECURE: 'false',
        // Keep tests on the JSON store inside the temporary data directory.
        MONGODB_URI: '',
        ALLOW_JSON_STORAGE: 'true',
        S3_BUCKET: '',
        // Password reset emails are written to the child log in tests.
        RESEND_API_KEY: '',
        RESEND_FROM: '',
        SMTP_HOST: '',
        MAIL_DEV_LOG: 'true',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.on('data', (chunk) => { serverLog += chunk; });
    server.stderr.on('data', (chunk) => { serverLog += chunk; });
    await waitForServer();
  });

  after(async () => {
    if (server) {
      server.kill();
      await new Promise((resolve) => server.once('exit', resolve));
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  let shareToken;
  let homeEnvironment;
  let guestEnvironment;
  let guestToken;

  it('redirects to first-run setup while no account exists', async () => {
    const res = await request('GET', '/', { jar: jars.anon });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/setup');
  });

  it('creates the first admin and signs it in', async () => {
    const res = await request('POST', '/setup', {
      jar: jars.admin,
      body: 'username=admin&displayName=Quan+tri&email=admin%40example.com&password=adminpass123&confirm=adminpass123',
    });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/');
    expect(jars.admin.header).to.contain('rtc_session=');
  });

  it('shows the share-link landing page to anonymous visitors', async () => {
    const res = await request('GET', '/', { jar: jars.anon });
    expect(res.status).to.equal(200);
    expect(res.text).to.contain('Mở bằng liên kết chia sẻ');
    expect(res.text).to.contain('name="code"');
    expect(res.text).to.contain('href="/login"');
  });

  it('shows the signed-in dashboard and creates a fresh workspace', async () => {
    const dashboard = await request('GET', '/', { jar: jars.admin });
    expect(dashboard.status).to.equal(200);
    expect(dashboard.text).to.contain('Bảng gần đây');
    expect(dashboard.text).to.contain('Danh sách bảng gần đây');
    expect(dashboard.text).to.contain('Bảng của bạn');
    expect(dashboard.text).to.contain('Tạo bảng mới');
    expect(dashboard.text).to.contain('Liên kết của tôi');

    const res = await request('POST', '/boards', { jar: jars.admin, body: '' });
    expect(res.status).to.equal(302);
    expect(res.location, 'new board redirects to a random workspace').to.match(/^\/(?=.*[A-Z])(?=.*[a-z])(?=.*\d)[a-zA-Z0-9]{6}$/);
    homeEnvironment = res.location.slice(1);

    const page = await request('GET', res.location, { jar: jars.admin });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('data-can-edit="true"');
    expect(page.text).to.contain('id="upload-form"');
  });

  it('lets the admin edit the default environment', async () => {
    const res = await request('GET', '/default', { jar: jars.admin });
    expect(res.status).to.equal(200);
    expect(res.text).to.contain('id="upload-form"');
    expect(res.text).not.to.contain('readonly-banner');
    expect(res.text).to.contain('data-can-edit="true"');
  });

  it('creates a new environment owned by the admin', async () => {
    const res = await request('POST', '/environments/demo/create', { jar: jars.admin, body: '' });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/demo');
  });

  it('creates a custom share slug and blocks duplicates', async () => {
    const created = await request('POST', `/${homeEnvironment}/share-links`, {
      jar: jars.admin,
      json: { slug: 'Team-Demo 2026', role: 'editor' },
    });
    expect(created.status).to.equal(200);
    const data = JSON.parse(created.text);
    expect(data.path).to.equal('/team-demo-2026');
    expect(data.url).to.equal(`http://127.0.0.1:${port}/team-demo-2026`);
    expect(data.role).to.equal('editor');

    const duplicate = await request('POST', `/${homeEnvironment}/share-links`, {
      jar: jars.admin,
      json: { slug: 'team-demo-2026' },
    });
    expect(duplicate.status).to.equal(409);
    expect(JSON.parse(duplicate.text).error).to.contain('đã được sử dụng');

    const open = await request('GET', '/s/team-demo-2026', { jar: jars.guest });
    expect(open.status).to.equal(302);
    expect(open.location).to.equal(`/${homeEnvironment}`);

    const page = await request('GET', `/${homeEnvironment}`, { jar: jars.guest });
    expect(page.text).to.contain('data-can-edit="true"');
  });

  it('keeps short links distinct from boards and built-in routes', async () => {
    for (const slug of ['admin', 'files', homeEnvironment]) {
      const taken = await request('POST', '/demo/share-links', { jar: jars.admin, json: { slug } });
      expect(taken.status).to.equal(409);
    }
    const created = await request('POST', '/demo/share-links', { jar: jars.admin, json: {} });
    const link = JSON.parse(created.text);
    expect(link.path).to.match(/^\/(?=.*[A-Z])(?=.*[a-z])(?=.*\d)[a-zA-Z0-9]{6}$/);
    expect(link.token).not.to.equal(link.slug);
    const claim = await request('POST', `/environments/${link.slug}/create`, { jar: jars.admin, body: '' });
    expect(claim.location).not.to.equal(link.path);
    const open = await request('GET', link.path, { jar: jars.guest });
    expect(open.location).to.equal('/demo');
  });

  it('forces the viewer role for people without an account', async () => {
    const guest = await request('POST', `/${homeEnvironment}/share-links`, {
      jar: jars.guest,
      json: { slug: 'guest-link', role: 'editor' },
    });
    expect(guest.status).to.equal(200);
    expect(JSON.parse(guest.text).role).to.equal('viewer');

    const anonymous = await request('POST', `/${homeEnvironment}/share-links`, {
      jar: jars.anon,
      html: false,
      json: { slug: 'anon-link' },
    });
    expect(anonymous.status).to.equal(401);
  });

  it('creates an upload-only link and lets a guest push files under 50MB', async () => {
    const env = await request('POST', '/environments/upload-env/create', { jar: jars.admin, body: '' });
    expect(env.status).to.equal(302);

    const created = await request('POST', '/upload-env/share-links', {
      jar: jars.admin,
      json: { slug: 'drop-zone', role: 'viewer', allowUpload: true },
    });
    expect(created.status).to.equal(200);
    const data = JSON.parse(created.text);
    expect(data.path).to.equal('/drop-zone');
    expect(data.allowUpload).to.equal(true);
    expect(data.role).to.equal('viewer');

    const open = await request('GET', '/drop-zone', { jar: jars.uploadGuest });
    expect(open.status).to.equal(302);
    expect(open.location).to.equal('/upload-env');

    const page = await request('GET', '/upload-env', { jar: jars.uploadGuest });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('data-can-upload="true"');
    expect(page.text).to.contain('data-can-edit="false"');
    expect(page.text).to.contain('id="upload-form"');
    expect(page.text).to.contain('readonly-banner');

    const small = await request('POST', '/upload-env/upload/initiate', {
      jar: jars.uploadGuest,
      html: false,
      json: { fileName: 'note.txt', fileSize: 1024, totalChunks: 1 },
    });
    expect(small.status).to.equal(200);

    const tooBig = await request('POST', '/upload-env/upload/initiate', {
      jar: jars.uploadGuest,
      html: false,
      json: { fileName: 'big.bin', fileSize: 51 * 1024 * 1024, totalChunks: 2 },
    });
    expect(tooBig.status).to.equal(413);
    expect(JSON.parse(tooBig.text).error).to.contain('50 MiB');

    // Upload permission never implies permission to edit the shared text.
    const text = await request('POST', '/upload-env', { jar: jars.uploadGuest, body: 'hello' });
    expect(text.status).to.equal(403);
  });

  it('creates a password protected viewer share link', async () => {
    const res = await request('POST', '/demo/access/shares', {
      jar: jars.admin,
      body: 'role=viewer&label=Demo&expiresInDays=1&maxUses=5&password=sharepass',
    });
    expect(res.status).to.equal(302);

    const page = await request('GET', '/demo/access', { jar: jars.admin });
    const match = page.text.match(/https?:\/\/[^/]+\/([a-zA-Z0-9]{6})["<]/);
    expect(match, 'share URL rendered on access page').to.not.be.null;
    shareToken = match[1];
  });

  it('asks for the share password and rejects a wrong one', async () => {
    const page = await request('GET', `/${shareToken}`, { jar: jars.guest });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('Mật khẩu của liên kết');

    const wrong = await request('POST', `/${shareToken}`, { jar: jars.guest, body: 'password=wrong' });
    expect(wrong.status).to.equal(302);
    expect(wrong.location).to.contain(`/${shareToken}?error=`);
  });

  it('grants read-only access with the right password', async () => {
    const res = await request('POST', `/${shareToken}`, { jar: jars.guest, body: 'password=sharepass' });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/demo');
    expect(jars.guest.header).to.contain('rtc_share=');

    const page = await request('GET', '/demo', { jar: jars.guest });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('readonly-banner');
    expect(page.text).to.contain('data-can-edit="false"');
    expect(page.text).not.to.contain('id="upload-form"');
    const response = await request('GET', '/api/links', { jar: jars.admin, html: false });
    const link = JSON.parse(response.text).links.find(item => item.slug === shareToken);
    expect(link.hasPassword).to.equal(true);
    expect(link).not.to.have.property('password');
  });

  it('requires the quick-share password before granting editor or upload access', async () => {
    const created = await request('POST', '/demo/share-links', {
      jar: jars.admin, html: false,
      json: { role: 'editor', allowUpload: true, password: 'sample-secret' },
    });
    expect(created.status).to.equal(200);
    const share = JSON.parse(created.text);
    expect(share.role).to.equal('editor');
    expect(share).not.to.have.property('password');
    const visitor = createJar();
    const landing = await request('GET', share.path, { jar: visitor });
    expect(landing.status).to.equal(200);
    const denied = await request('POST', '/demo/upload/initiate', {
      jar: visitor, html: false, headers: { 'x-share-token': share.token },
      json: { fileName: 'notes.txt', fileSize: 4, totalChunks: 1 },
    });
    expect(denied.status).to.not.equal(200);
    await request('POST', share.path, { jar: visitor, body: 'password=wrong' });
    expect((await request('POST', '/demo', { jar: visitor, html: false, text: 'test' })).status).to.not.equal(200);
    const accepted = await request('POST', share.path, { jar: visitor, body: 'password=sample-secret' });
    expect(accepted.location).to.equal('/demo');
    expect((await request('POST', '/demo', { jar: visitor, html: false, text: 'test' })).status).to.equal(200);
    expect((await request('POST', '/demo/upload/initiate', {
      jar: visitor, html: false, headers: { 'x-share-token': share.token },
      json: { fileName: 'notes.txt', fileSize: 4, totalChunks: 1 },
    })).status).to.equal(200);
  });

  it('counts each link once per browser across reloads, aliases and switching links', async () => {
    const create = async maxUses => {
      const result = await request('POST', '/demo/share-links', { jar: jars.admin, json: { maxUses }, html: false });
      expect(result.status).to.equal(200);
      return JSON.parse(result.text).path;
    };
    const first = await create(2);
    const second = await create(1);
    const jar = createJar();
    const counts = async () => {
      const result = await request('GET', '/api/links', { jar: jars.admin, html: false });
      const { links } = JSON.parse(result.text);
      return [first, second].map(path => links.find(link => new URL(link.url).pathname === path).uses);
    };
    await request('GET', first, { headers: { purpose: 'prefetch' } });
    expect(await counts()).to.deep.equal([0, 0]);
    for (const url of [first, ...Array(10).fill(first), `/s${first}`, '/demo', second, first, second]) {
      const res = await request('GET', url, { jar });
      if (url !== '/demo') expect(res.location).to.equal('/demo');
    }
    expect(await counts()).to.deep.equal([1, 1]);
    const other = createJar();
    expect((await request('GET', first, { jar: other })).location).to.equal('/demo');
    expect((await request('GET', second, { jar: other })).location).not.to.equal('/demo');
    expect(await counts()).to.deep.equal([2, 1]);
    const allLinks = JSON.parse((await request('GET', '/api/links', { jar: jars.admin, html: false })).text).links;
    const expectedVisits = allLinks.filter(link => link.environment === 'demo').reduce((sum, link) => sum + link.uses, 0);
    const home = await request('GET', '/api/home', { jar: jars.admin, html: false });
    const demo = JSON.parse(home.text).boards.find(board => board.name === 'demo');
    expect(demo.shareVisits).to.equal(expectedVisits);
    expect((await request('GET', '/api/home', { jar: jars.admin, html: false })).text)
      .to.contain(`"shareVisits":${expectedVisits}`);
  });

  it('blocks write requests from the viewer grant', async () => {
    const paste = await request('POST', '/demo/paste-image', { jar: jars.guest, html: false, body: '{}' });
    expect(paste.status).to.equal(403);

    const remove = await request('DELETE', '/demo/files/some.txt', { jar: jars.guest, html: false });
    expect(remove.status).to.equal(403);

    const initiate = await request('POST', '/demo/upload/initiate', {
      jar: jars.guest,
      html: false,
      json: { fileName: 'note.txt', fileSize: 1024, totalChunks: 1 },
    });
    expect(initiate.status).to.equal(403);

    const list = await request('GET', '/demo/files?json=true', { jar: jars.guest, html: false });
    expect(list.status).to.equal(200);
  });

  it('returns JSON 401 for anonymous API calls', async () => {
    const res = await request('GET', '/demo/files?json=true', { jar: jars.anon, html: false });
    expect(res.status).to.equal(401);
    expect(res.text).to.contain('Authentication required');
  });

  it('redirects non-browser homepage requests to the login page', async () => {
    const res = await request('GET', '/', { jar: jars.anon, html: false });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/login?next=%2F');
  });

  it('registers a member who cannot read the admin environment', async () => {
    const res = await request('POST', '/register', {
      jar: jars.bob,
      body: 'username=bob&displayName=Bob&email=bob%40example.com&password=bobpass123&confirm=bobpass123',
    });
    expect(res.status).to.equal(302);

    const denied = await request('GET', '/demo', { jar: jars.bob });
    expect(denied.status).to.equal(403);

    const home = await request('GET', '/', { jar: jars.bob });
    expect(home.status).to.equal(200);
    expect(home.text).to.contain('Bảng gần đây');
    expect(home.text).not.to.contain('Không có quyền truy cập');
    expect(home.text, 'does not list boards the member cannot open').not.to.contain(homeEnvironment);
    const privateLinks = JSON.parse((await request('GET', '/api/links', { jar: jars.bob, html: false })).text).links;
    expect(privateLinks.some(link => link.environment === 'demo')).to.equal(false);

    const claimable = await request('GET', '/free-env', { jar: jars.bob });
    expect(claimable.status).to.equal(404);
    expect(claimable.text).to.contain('Tạo môi trường');
  });

  it('lets signed-in viewers create viewer links only', async () => {
    const add = await request('POST', `/${homeEnvironment}/access/members`, {
      jar: jars.admin,
      body: 'username=bob&role=viewer',
    });
    expect(add.status).to.equal(302);

    const page = await request('GET', `/${homeEnvironment}`, { jar: jars.bob });
    expect(page.text).to.contain('data-can-edit="false"');

    const created = await request('POST', `/${homeEnvironment}/share-links`, {
      jar: jars.bob,
      json: { slug: 'bob-link', role: 'editor' },
    });
    expect(created.status).to.equal(200);
    expect(JSON.parse(created.text).role).to.equal('viewer');

    const linksPage = await request('GET', '/links', { jar: jars.bob });
    expect(linksPage.status).to.equal(200);
    expect(linksPage.text).to.contain('Liên kết của tôi');
    expect(linksPage.text).to.contain('bob-link');
    expect(linksPage.text).to.contain('Đang hoạt động');

    // Server components call the API over loopback; the public host is carried
    // in x-forwarded-* and must be used for generated share URLs.
    const proxied = await request('GET', '/links', {
      jar: jars.bob,
      headers: { 'x-forwarded-host': 'clip.example.test', 'x-forwarded-proto': 'https' },
    });
    expect(proxied.text).to.contain('https://clip.example.test/bob-link');
    expect(proxied.text).not.to.contain('127.0.0.1');
  });

  it('upgrades the member to editor and lets them edit', async () => {
    const add = await request('POST', '/demo/access/members', {
      jar: jars.admin,
      body: 'username=bob&role=editor',
    });
    expect(add.status).to.equal(302);

    const page = await request('GET', '/demo', { jar: jars.bob });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('data-can-edit="true"');
    expect(page.text).not.to.contain('readonly-banner');
  });

  it('restricts the admin panel to admins', async () => {
    const admin = await request('GET', '/admin', { jar: jars.admin });
    expect(admin.status).to.equal(200);
    expect(admin.text).to.contain('Quản trị hệ thống');
    expect(admin.text).to.contain('Thêm người dùng');
    expect(admin.text).to.contain('Người dùng (');
    expect(admin.text).to.contain('Liên kết chia sẻ');
    expect(admin.text).to.contain('Cấu hình cơ sở dữ liệu');
    expect(admin.text).to.contain('Cấu hình S3');
    expect(admin.text).to.contain('Đặt trong .env');
    expect(admin.text).not.to.contain('action="/admin/storage"');

    const member = await request('GET', '/admin', { jar: jars.bob });
    expect(member.status).to.equal(403);
    const usageDenied = await request('GET', '/api/admin/usage', { jar: jars.bob, html: false });
    expect(usageDenied.status).to.equal(403);
    const usage = await request('GET', '/api/admin/usage', { jar: jars.admin, html: false });
    expect(usage.status).to.equal(200);
    const storage = JSON.parse(usage.text);
    expect(storage.local.bytes).to.be.a('number');
    expect(storage.s3Enabled).to.equal(false);
    expect(storage.s3).to.equal(null);
    expect((await request('GET', '/api/admin/storage-list?location=local', { jar: jars.bob, html: false })).status).to.equal(403);
    expect((await request('GET', '/api/admin/storage-list?location=local&folder=..%2F', { jar: jars.admin, html: false })).status).to.equal(400);
    const list = await request('GET', '/api/admin/storage-list?location=local', { jar: jars.admin, html: false });
    expect(list.status).to.equal(200);
    expect(JSON.parse(list.text).folders).to.be.an('array');
  });

  it('only lets admins set upload limits and applies the saved formats immediately', async () => {
    const save = (body, jar = jars.admin) => request('POST', '/admin/upload-policy', { jar, body });
    const init = (fileName, fileSize) => request('POST', '/demo/upload/initiate', {
      jar: jars.admin, html: false, json: { fileName, fileSize, totalChunks: 1 },
    });
    const fields = 'guestMB=1&memberMB=2&maxFiles=3&ext_txt=on';
    expect((await save(fields, jars.bob)).status).to.equal(403);
    expect((await save('guestMB=1&memberMB=2&maxFiles=3')).location).to.include('?err=');
    expect((await save(fields)).location).to.include('?ok=');
    try {
      const config = JSON.parse((await request('GET', '/api/admin', { jar: jars.admin, html: false })).text).upload;
      expect(config.extensions).to.deep.equal(['txt']);
      expect(config.maxFiles).to.equal(3);
      expect(config.scanEnabled).to.equal(true);
      expect(fs.existsSync(path.join(dataDir, 'upload-policy.json'))).to.equal(true);
      expect((await save(`${fields}&disableScan=on`)).location).to.include('?ok=');
      const scanDisabled = JSON.parse((await request('GET', '/api/admin', { jar: jars.admin, html: false })).text).upload;
      expect(scanDisabled.scanEnabled).to.equal(false);
      expect((await init('notes.pdf', 100)).status).to.equal(415);
      const oversized = await init('notes.txt', 2097153);
      expect(oversized.status).to.equal(413);
      expect(JSON.parse(oversized.text).error).to.include('2 MiB');
      expect((await init('notes.txt', 2097152)).status).to.equal(200);
    } finally {
      await save('reset=yes');
    }
    expect((await init('notes.pdf', 100)).status).to.equal(200);
    expect((await init('notes.vbs', 100)).status).to.equal(415);
    const initialConfig = JSON.parse((await request('GET', '/api/admin', { jar: jars.admin, html: false })).text).upload;
    expect(initialConfig.formats).to.include('vbs');
    expect(initialConfig.extensions).not.to.include('vbs');
    try {
      expect((await save(`${fields}&ext_vbs=on`)).location).to.include('?ok=');
      expect((await init('notes.vbs', 100)).status).to.equal(200);
      const enabled = JSON.parse((await request('GET', '/api/admin', { jar: jars.admin, html: false })).text).upload;
      expect(enabled.extensions).to.include('vbs');
    } finally {
      await save('reset=yes');
    }
    expect((await init('notes.vbs', 100)).status).to.equal(415);
    const unsupported = await init('sample.exe', 142793600);
    expect(unsupported.status).to.equal(415);
    expect(JSON.parse(unsupported.text).error).to.include('.exe');
  });

  it('revokes the share link and the guest loses access', async () => {
    const page = await request('GET', '/demo/access', { jar: jars.admin });
    const links = await request('GET', '/api/links', { jar: jars.admin, html: false });
    const target = JSON.parse(links.text).links.find(link => link.slug === shareToken);
    expect(page.text).to.contain(`/demo/access/shares/${target.id}/delete`);

    const revoke = await request('POST', `/demo/access/shares/${target.id}/delete`, {
      jar: jars.admin,
      body: '',
    });
    expect(revoke.status).to.equal(302);

    const denied = await request('GET', '/demo', { jar: jars.guest });
    expect(denied.status).to.equal(403);
  });

  it('lets a guest use the app immediately with a local management token', async () => {
    const created = await request('POST', '/guest/workspace', {
      jar: jars.guestOwner,
      html: false,
    });
    expect(created.status).to.equal(200);
    const data = JSON.parse(created.text);
    expect(data.environment).to.match(/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)[a-zA-Z0-9]{6}$/);
    expect(data.token).to.be.a('string').and.not.empty;
    expect(data.path).to.equal(`/${data.environment}`);

    guestEnvironment = data.environment;
    guestToken = data.token;

    const page = await request('GET', `/${data.environment}`, { jar: jars.guestOwner });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('data-can-edit="true"');
    expect(page.text).to.contain('id="upload-form"');
    expect(page.text).not.to.contain('readonly-banner');

    const access = await request('GET', `/${data.environment}/access`, { jar: jars.guestOwner });
    expect(access.status).to.equal(200);
    expect(access.text).to.contain('chỉ tạo được liên kết chỉ xem');
  });

  it('forces viewer links and the 50MB cap for use-now guests', async () => {
    const created = await request('POST', `/${guestEnvironment}/share-links`, {
      jar: jars.guestOwner,
      json: { slug: 'guest-workspace-link', role: 'editor', allowUpload: true },
    });
    expect(created.status).to.equal(200);
    const data = JSON.parse(created.text);
    expect(data.role).to.equal('viewer');
    expect(data.allowUpload).to.equal(false);

    const accessCreate = await request('POST', `/${guestEnvironment}/access/shares`, {
      jar: jars.guestOwner,
      body: 'role=editor&slug=access-editor',
    });
    expect(accessCreate.status).to.equal(302);

    const accessApi = await request('GET', `/api/access/${guestEnvironment}`, {
      jar: jars.guestOwner,
      html: false,
    });
    const shares = JSON.parse(accessApi.text).shares;
    expect(shares.find((share) => share.slug === 'access-editor').role).to.equal('viewer');

    const open = await request('GET', '/s/guest-workspace-link', { jar: jars.anon });
    expect(open.status).to.equal(302);
    expect(open.location).to.equal(`/${guestEnvironment}`);

    const viewer = await request('GET', `/${guestEnvironment}`, { jar: jars.anon });
    expect(viewer.text).to.contain('data-can-edit="false"');
    expect(viewer.text).to.contain('readonly-banner');

    const tooBig = await request('POST', `/${guestEnvironment}/upload/initiate`, {
      jar: jars.guestOwner,
      html: false,
      json: { fileName: 'big.bin', fileSize: 51 * 1024 * 1024, totalChunks: 2 },
    });
    expect(tooBig.status).to.equal(413);
    expect(JSON.parse(tooBig.text).error).to.contain('50 MiB');
  });

  it('restores a guest workspace from the token kept on the device', async () => {
    const resumed = await request('POST', '/guest/resume', {
      jar: jars.restoredGuest,
      html: false,
      json: { token: guestToken },
    });
    expect(resumed.status).to.equal(200);
    expect(JSON.parse(resumed.text).environment).to.equal(guestEnvironment);

    const page = await request('GET', `/${guestEnvironment}`, { jar: jars.restoredGuest });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('data-can-edit="true"');
  });

  it('creates named live editor tabs with isolated text', async () => {
    const page = await request('GET', `/${homeEnvironment}`, { jar: jars.admin });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('Tab mới');
    expect(page.text).to.contain('Trang 1');

    const created = await request('POST', `/${homeEnvironment}/tabs`, {
      jar: jars.admin,
      html: false,
      json: { name: 'Ghi chú' },
    });
    expect(created.status).to.equal(200);
    const tab = JSON.parse(created.text).tab;
    expect(tab.name).to.equal('Ghi chú');

    const list = await request('GET', `/${homeEnvironment}/tabs`, {
      jar: jars.admin,
      html: false,
    });
    expect(JSON.parse(list.text).tabs.length).to.equal(2);

    const write = await request('POST', `/${homeEnvironment}?tab=${tab.id}`, {
      jar: jars.admin,
      html: false,
      text: 'nội dung tab phụ',
    });
    expect(write.status).to.equal(200);

    const read = await request('GET', `/${homeEnvironment}?textonly=1&tab=${tab.id}`, {
      jar: jars.admin,
      html: false,
    });
    expect(read.text).to.contain('nội dung tab phụ');

    const main = await request('GET', `/${homeEnvironment}?textonly=1`, {
      jar: jars.admin,
      html: false,
    });
    expect(main.text).not.to.contain('nội dung tab phụ');

    const renamed = await request('POST', `/${homeEnvironment}/tabs/${tab.id}/rename`, {
      jar: jars.admin,
      html: false,
      json: { name: 'Đã đổi tên' },
    });
    expect(renamed.status).to.equal(200);
    expect(JSON.parse(renamed.text).tab.name).to.equal('Đã đổi tên');

    const deleted = await request('POST', `/${homeEnvironment}/tabs/${tab.id}/delete`, {
      jar: jars.admin,
      html: false,
    });
    expect(deleted.status).to.equal(200);
    expect(JSON.parse(deleted.text).tabs.length).to.equal(1);
  });

  it('logs out and logs back in', async () => {
    const logout = await request('POST', '/logout', { jar: jars.admin, body: '' });
    expect(logout.status).to.equal(302);
    expect(logout.location).to.equal('/login');

    const landing = await request('GET', '/', { jar: jars.admin });
    expect(landing.status).to.equal(200);
    expect(landing.text).to.contain('Mở bằng liên kết chia sẻ');

    const login = await request('POST', '/login', {
      jar: jars.admin,
      body: 'username=admin&password=adminpass123&next=%2F',
    });
    expect(login.status).to.equal(302);
    expect(login.location).to.equal('/');
  });

  it('resets a forgotten password with the emailed OTP', async () => {
    const account = await request('GET', '/account', { jar: jars.bob });
    expect(account.status).to.equal(200);
    expect(account.text).to.contain('bob@example.com');

    const requested = await request('POST', '/forgot-password', {
      jar: jars.anon,
      body: 'email=bob%40example.com',
    });
    expect(requested.status).to.equal(302);
    expect(requested.location).to.contain('/forgot-password/verify?sent=1');

    const verifyPage = await request('GET', requested.location, { jar: jars.anon });
    expect(verifyPage.status).to.equal(200);
    expect(verifyPage.text).to.contain('Đặt lại mật khẩu');

    const code = await waitForOtp('bob@example.com');
    const wrongCode = code === '000000' ? '111111' : '000000';
    const wrong = await request('POST', '/forgot-password/verify', {
      jar: jars.anon,
      body: `email=bob%40example.com&code=${wrongCode}&password=bobnewpass123&confirm=bobnewpass123`,
    });
    expect(wrong.status).to.equal(302);
    expect(wrong.location).to.contain('M%C3%A3+OTP+kh%C3%B4ng+%C4%91%C3%BAng');

    const reset = await request('POST', '/forgot-password/verify', {
      jar: jars.anon,
      body: `email=bob%40example.com&code=${code}&password=bobnewpass123&confirm=bobnewpass123`,
    });
    expect(reset.status).to.equal(302);
    expect(reset.location).to.contain('/login?msg=');

    // Resetting the password bumps sessionVersion, so the old cookie stops working.
    const stale = await request('GET', '/account', { jar: jars.bob });
    expect(stale.status).to.equal(302);
    expect(stale.location).to.contain('/login');

    const login = await request('POST', '/login', {
      jar: jars.bob,
      body: 'username=bob&password=bobnewpass123&next=%2F',
    });
    expect(login.status).to.equal(302);
    expect(login.location).to.equal('/');
  });

  it('supports optional Google Authenticator MFA for an account', async () => {
    const created = await request('POST', '/admin/users', {
      jar: jars.admin,
      body: 'username=mfauser&displayName=MFA+User&email=mfa%40example.com&password=mfapass123&role=member',
    });
    expect(created.status).to.equal(302);

    const login = await request('POST', '/login', {
      jar: jars.mfa,
      body: 'username=mfauser&password=mfapass123&next=%2F',
    });
    expect(login.status).to.equal(302);
    expect(login.location).to.equal('/');

    const accountPage = await request('GET', '/account', { jar: jars.mfa, html: true });
    expect(accountPage.text).to.contain('Thiết lập Google Authenticator');
    const setupPage = await request('GET', '/account/mfa', { jar: jars.mfa, html: true });
    expect(setupPage.status).to.equal(200);
    expect(setupPage.text).to.contain('Google Authenticator');

    const setup = await request('GET', '/api/account/mfa', { jar: jars.mfa, html: false });
    expect(setup.status).to.equal(200);
    const setupData = JSON.parse(setup.text);
    expect(setupData.enabled).to.equal(false);
    expect(setupData.secret).to.match(/^[A-Z2-7]{16,}$/);
    expect(setupData.qrDataUrl).to.match(/^data:image\/png;base64,/);

    const enabled = await request('POST', '/account/mfa/enable', {
      jar: jars.mfa,
      body: `code=${generateToken(setupData.secret)}`,
    });
    expect(enabled.status).to.equal(302);
    expect(enabled.location).to.contain('/account?ok=');

    const storedUser = JSON.parse(fs.readFileSync(path.join(dataDir, 'auth', 'users.json'), 'utf8')).find(
      (user) => user.username === 'mfauser'
    );
    expect(storedUser.mfaEnabled).to.equal(true);
    expect(storedUser.mfaSecret).to.match(/^v1\./);
    expect(storedUser.mfaSecret).to.not.contain(setupData.secret);

    await request('POST', '/logout', { jar: jars.mfa });
    const passwordOnly = await request('POST', '/login', {
      jar: jars.mfa,
      body: 'username=mfauser&password=mfapass123&next=%2F',
    });
    expect(passwordOnly.status).to.equal(302);
    expect(passwordOnly.location).to.equal('/login/mfa');

    const challengePage = await request('GET', '/login/mfa', { jar: jars.mfa, html: true });
    expect(challengePage.status).to.equal(200);
    expect(challengePage.text).to.contain('Xác minh 2 bước');

    const code = generateToken(setupData.secret);
    const wrongCode = code === '000000' ? '111111' : '000000';
    const rejected = await request('POST', '/login/mfa', {
      jar: jars.mfa,
      body: `code=${wrongCode}`,
    });
    expect(rejected.status).to.equal(302);
    expect(rejected.location).to.contain('/login/mfa?error=');

    const verified = await request('POST', '/login/mfa', {
      jar: jars.mfa,
      body: `code=${generateToken(setupData.secret)}`,
    });
    expect(verified.status).to.equal(302);
    expect(verified.location).to.equal('/');

    const session = await request('GET', '/api/session', { jar: jars.mfa, html: false });
    expect(JSON.parse(session.text).user.username).to.equal('mfauser');

    const disabled = await request('POST', '/account/mfa/disable', {
      jar: jars.mfa,
      body: `password=mfapass123&code=${generateToken(setupData.secret)}`,
    });
    expect(disabled.status).to.equal(302);
    expect(disabled.location).to.contain('/account?ok=');
  });

  it('creates an administrator headlessly with --create-admin', async () => {
    const cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtc-cli-test-'));
    const run = () =>
      new Promise((resolve) => {
        const child = spawn(
          process.execPath,
          ['server.js', '--create-admin', 'cliadmin', 'clipass123', '--email', 'cli@example.com'],
          {
            cwd: path.join(__dirname, '..'),
            env: {
              ...process.env,
              NODE_ENV: 'production',
              DATA_DIR: cliDir,
              MONGODB_URI: '',
              ALLOW_JSON_STORAGE: 'true',
              S3_BUCKET: '',
              RESEND_API_KEY: '',
              SMTP_HOST: '',
            },
            stdio: ['ignore', 'pipe', 'pipe'],
          }
        );
        let output = '';
        child.stdout.on('data', (chunk) => { output += chunk; });
        child.stderr.on('data', (chunk) => { output += chunk; });
        child.on('close', (code) => resolve({ code, output }));
      });

    try {
      const first = await run();
      expect(first.code, first.output).to.equal(0);
      expect(first.output).to.contain('cliadmin');
      expect(first.output).to.contain('Password: clipass123');

      const users = JSON.parse(fs.readFileSync(path.join(cliDir, 'auth', 'users.json'), 'utf8'));
      const created = users.find((user) => user.username === 'cliadmin');
      expect(created?.role).to.equal('admin');
      expect(created?.email).to.equal('cli@example.com');

      const second = await run();
      expect(second.code).to.equal(1);
      expect(second.output).to.contain('đã tồn tại');
    } finally {
      fs.rmSync(cliDir, { recursive: true, force: true });
    }
  });
});
