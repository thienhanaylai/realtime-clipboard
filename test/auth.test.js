import { spawn } from 'child_process';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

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

  async function request(method, url, { jar, body, html = true } = {}) {
    const res = await fetch(base + url, {
      method,
      redirect: 'manual',
      headers: {
        accept: html ? 'text/html,application/xhtml+xml' : 'application/json',
        ...(jar && jar.header ? { cookie: jar.header } : {}),
        ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      },
      body,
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

  it('redirects to first-run setup while no account exists', async () => {
    const res = await request('GET', '/', { jar: jars.anon });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/setup');
  });

  it('creates the first admin and signs it in', async () => {
    const res = await request('POST', '/setup', {
      jar: jars.admin,
      body: 'username=admin&displayName=Quan+tri&password=adminpass123&confirm=adminpass123',
    });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/');
    expect(jars.admin.header).to.contain('rtc_session=');
  });

  it('lets the admin edit the default environment', async () => {
    const res = await request('GET', '/', { jar: jars.admin });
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

  it('creates a password protected viewer share link', async () => {
    const res = await request('POST', '/demo/access/shares', {
      jar: jars.admin,
      body: 'role=viewer&label=Demo&expiresInDays=1&maxUses=5&password=sharepass',
    });
    expect(res.status).to.equal(302);

    const page = await request('GET', '/demo/access', { jar: jars.admin });
    const match = page.text.match(/\/s\/([A-Za-z0-9_-]{20,})/);
    expect(match, 'share URL rendered on access page').to.not.be.null;
    shareToken = match[1];
  });

  it('asks for the share password and rejects a wrong one', async () => {
    const page = await request('GET', `/s/${shareToken}`, { jar: jars.guest });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('Mật khẩu của liên kết');

    const wrong = await request('POST', `/s/${shareToken}`, { jar: jars.guest, body: 'password=wrong' });
    expect(wrong.status).to.equal(302);
    expect(wrong.location).to.contain(`/s/${shareToken}?error=`);
  });

  it('grants read-only access with the right password', async () => {
    const res = await request('POST', `/s/${shareToken}`, { jar: jars.guest, body: 'password=sharepass' });
    expect(res.status).to.equal(302);
    expect(res.location).to.equal('/demo');
    expect(jars.guest.header).to.contain('rtc_share=');

    const page = await request('GET', '/demo', { jar: jars.guest });
    expect(page.status).to.equal(200);
    expect(page.text).to.contain('readonly-banner');
    expect(page.text).to.contain('data-can-edit="false"');
    expect(page.text).not.to.contain('id="upload-form"');
  });

  it('blocks write requests from the viewer grant', async () => {
    const paste = await request('POST', '/demo/paste-image', { jar: jars.guest, html: false, body: '{}' });
    expect(paste.status).to.equal(403);

    const remove = await request('DELETE', '/demo/files/some.txt', { jar: jars.guest, html: false });
    expect(remove.status).to.equal(403);

    const list = await request('GET', '/demo/files?json=true', { jar: jars.guest, html: false });
    expect(list.status).to.equal(200);
  });

  it('returns JSON 401 for anonymous API calls', async () => {
    const res = await request('GET', '/demo/files?json=true', { jar: jars.anon, html: false });
    expect(res.status).to.equal(401);
    expect(res.text).to.contain('Authentication required');
  });

  it('registers a member who cannot read the admin environment', async () => {
    const res = await request('POST', '/register', {
      jar: jars.bob,
      body: 'username=bob&displayName=Bob&password=bobpass123&confirm=bobpass123',
    });
    expect(res.status).to.equal(302);

    const denied = await request('GET', '/demo', { jar: jars.bob });
    expect(denied.status).to.equal(403);

    const claimable = await request('GET', '/free-env', { jar: jars.bob });
    expect(claimable.status).to.equal(404);
    expect(claimable.text).to.contain('Tạo môi trường');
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

    const member = await request('GET', '/admin', { jar: jars.bob });
    expect(member.status).to.equal(403);
  });

  it('revokes the share link and the guest loses access', async () => {
    const page = await request('GET', '/demo/access', { jar: jars.admin });
    const match = page.text.match(/shares\/(shr_[A-Za-z0-9_-]+)\/delete/);
    expect(match, 'share id rendered on access page').to.not.be.null;

    const revoke = await request('POST', `/demo/access/shares/${match[1]}/delete`, {
      jar: jars.admin,
      body: '',
    });
    expect(revoke.status).to.equal(302);

    const denied = await request('GET', '/demo', { jar: jars.guest });
    expect(denied.status).to.equal(403);
  });

  it('logs out and logs back in', async () => {
    const logout = await request('POST', '/logout', { jar: jars.admin, body: '' });
    expect(logout.status).to.equal(302);
    expect(logout.location).to.equal('/login');

    const redirected = await request('GET', '/', { jar: jars.admin });
    expect(redirected.status).to.equal(302);
    expect(redirected.location).to.match(/^\/login/);

    const login = await request('POST', '/login', {
      jar: jars.admin,
      body: 'username=admin&password=adminpass123&next=%2F',
    });
    expect(login.status).to.equal(302);
    expect(login.location).to.equal('/');
  });
});
