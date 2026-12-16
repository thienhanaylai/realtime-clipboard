/**
 * Authentication, authorization and share-link storage for AnySync.
 *
 * Everything is persisted as small JSON files inside <dataDir>/auth so the app
 * keeps working without a database:
 *
 *   users.json        - accounts (password hashes only, never plaintext)
 *   environments.json - owner + member permissions per environment
 *   shares.json       - share links (token, role, expiry, optional password)
 *   secret.key        - HMAC key used to sign session / share cookies
 *
 * Sessions are stateless HMAC-signed cookies; the signature key is persisted so
 * sessions survive a restart. Password hashing uses scrypt from node:crypto.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createMongoStore } from './mongo-store.js';
import { generateSecret, otpauthUrl, verifyToken } from './totp.js';

export const SESSION_COOKIE = 'rtc_session';
export const SHARE_COOKIE = 'rtc_share';
export const VISITS_COOKIE = 'rtc_visits';
export const GUEST_COOKIE = 'rtc_guest';
export const MFA_COOKIE = 'rtc_mfa';
export const USER_ROLES = ['admin', 'member'];
export const ENV_ROLES = ['viewer', 'editor'];

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MFA_PENDING_TTL_MS = 15 * 60 * 1000;
const SHARE_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const GUEST_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_GRANTS_PER_COOKIE = 8;
const ROLE_RANK = { none: 0, viewer: 1, editor: 2, owner: 3, admin: 4 };

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const RESET_TTL_MS = 10 * 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;
const RESET_WINDOW_MS = 15 * 60 * 1000;
const RESET_MAX_REQUESTS = 5;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export function parseCookies(header = '') {
  const cookies = {};
  if (typeof header !== 'string' || header.length === 0) return cookies;

  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      cookies[name] = part.slice(eq + 1).trim();
    }
  }
  return cookies;
}

export function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge / 1000))}`);
  }
  if (options.httpOnly !== false) parts.push('HttpOnly');
  parts.push(`SameSite=${options.sameSite || 'Lax'}`);
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const N = 16384;
  const r = 8;
  const p = 1;
  const hash = crypto.scryptSync(password, salt, 32, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

function verifyHashedPassword(password, stored) {
  try {
    const [scheme, N, r, p, salt, hash] = String(stored || '').split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(hash, 'base64url');
    if (expected.length === 0) return false;
    const actual = crypto.scryptSync(password, Buffer.from(salt, 'base64url'), expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(`[auth] Cannot read ${path.basename(file)}:`, error.message);
    }
    return fallback;
  }
}

function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function nowIso() {
  return new Date().toISOString();
}

const CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function validateEmail(value, { required = false } = {}) {
  const email = normalizeEmail(value);
  if (!email) {
    if (required) throw new Error('Vui lòng nhập email.');
    return '';
  }
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    throw new Error('Email không hợp lệ.');
  }
  return email;
}

const SHARE_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const SHARE_SLUG_MIN = 3;
const SHARE_SLUG_MAX = 48;
const RESERVED_PATHS = new Set([
  'default', 'login', 'logout', 'setup', 'register', 'forgot-password', 'account',
  'admin', 'links', 'boards', 'environments', 'guest', 'error', 'ping', 'api',
  'access', 'share-links', 'files', 'upload', 'uploads', 'paste-image', 'tabs', 's',
  'con', 'prn', 'aux', 'nul',
]);

/** Turn free text into a URL-safe share slug: "My Team" -> "my-team". */
function normalizeShareSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

function shareSlugError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/* ------------------------------------------------------------------ */
/* Auth service                                                        */
/* ------------------------------------------------------------------ */

export function createAuth({ dataDir, enabled = true, mongo = null, logger = console }) {
  const authDir = path.join(dataDir, 'auth');
  fs.mkdirSync(authDir, { recursive: true, mode: 0o700 });

  const usersFile = path.join(authDir, 'users.json');
  const environmentsFile = path.join(authDir, 'environments.json');
  const sharesFile = path.join(authDir, 'shares.json');
  const secretFile = path.join(authDir, 'secret.key');

  let users = [];
  let environments = {};
  const environmentNames = new Map();
  function indexEnvironmentNames() {
    environmentNames.clear();
    for (const name of Object.keys(environments)) environmentNames.set(name.toLowerCase(), name);
  }

  function normalizeEnvironment(name) {
    const key = String(name || 'default').trim().toLowerCase();
    return environmentNames.get(key) || key;
  }
  let shares = [];
  let store = null;
  let storageMode = 'json';
  let pendingWrites = Promise.resolve();
  const passwordResets = new Map();
  const resetRequests = new Map();

  // Persisted HMAC key so signed cookies survive a restart.
  let secret;
  try {
    secret = Buffer.from(fs.readFileSync(secretFile, 'utf8').trim(), 'hex');
    if (secret.length < 32) throw new Error('key too short');
  } catch {
    secret = crypto.randomBytes(32);
    fs.writeFileSync(secretFile, secret.toString('hex'), { mode: 0o600 });
  }

  function backfill() {
    // Backfill fields introduced by later versions.
    for (const user of users) {
      if (user.disabled === undefined) user.disabled = false;
      if (typeof user.sessionVersion !== 'number') user.sessionVersion = 1;
      user.email = typeof user.email === 'string' ? normalizeEmail(user.email) : '';
      if (typeof user.mfaEnabled !== 'boolean') user.mfaEnabled = false;
      if (typeof user.mfaSecret !== 'string') user.mfaSecret = '';
      if (typeof user.mfaPendingSecret !== 'string') user.mfaPendingSecret = '';
      if (typeof user.mfaPendingAt !== 'number') user.mfaPendingAt = 0;
    }
    for (const record of Object.values(environments)) {
      if (!record.members || typeof record.members !== 'object') record.members = {};
    }
  }

  function reload() {
    users = readJson(usersFile, []);
    if (!Array.isArray(users)) users = [];
    environments = readJson(environmentsFile, {});
    if (!environments || typeof environments !== 'object' || Array.isArray(environments)) environments = {};
    indexEnvironmentNames();
    shares = readJson(sharesFile, []);
    if (!Array.isArray(shares)) shares = [];
    backfill();
  }

  function queueWrite(task) {
    pendingWrites = pendingWrites.then(task).catch((error) => {
      logger.error('[auth] Cannot persist to MongoDB:', error.message);
    });
  }

  function saveUsers() {
    writeJson(usersFile, users);
    if (storageMode === 'mongodb' && store) {
      const snapshot = structuredClone(users);
      queueWrite(() => store.saveUsers(snapshot));
    }
  }
  function saveEnvironments() {
    writeJson(environmentsFile, environments);
    if (storageMode === 'mongodb' && store) {
      const snapshot = structuredClone(environments);
      queueWrite(() => store.saveEnvironments(snapshot));
    }
  }
  function saveShares() {
    writeJson(sharesFile, shares);
    if (storageMode === 'mongodb' && store) {
      const snapshot = structuredClone(shares);
      queueWrite(() => store.saveShares(snapshot));
    }
  }

  /**
   * Load persisted state. Without `mongo.uri` the service keeps using the JSON
   * files in <dataDir>/auth; with MongoDB, accounts, environments and shares
   * live in the database and the JSON files remain a local backup.
   */
  async function init() {
    if (!mongo || !mongo.uri) {
      storageMode = 'json';
      logger.log('[auth] Storage: JSON files (set MONGODB_URI to use MongoDB)');
      return { mode: 'json' };
    }

    store = createMongoStore({
      uri: mongo.uri,
      dbName: mongo.dbName || 'realtime_clipboard',
      logger,
    });
    await store.connect();

    const [snapshot, storedKey] = await Promise.all([
      store.loadAll(),
      store.getSetting('signingKey'),
    ]);

    // Keep the cookie signing key in MongoDB so sessions survive a lost data dir.
    if (typeof storedKey === 'string' && /^[0-9a-f]{64}$/i.test(storedKey)) {
      const key = Buffer.from(storedKey, 'hex');
      if (key.length === 32) {
        secret = key;
        fs.writeFileSync(secretFile, key.toString('hex'), { mode: 0o600 });
      }
    } else {
      await store.saveSetting('signingKey', secret.toString('hex'));
    }

    const hasMongoData =
      snapshot.users.length > 0 ||
      Object.keys(snapshot.environments).length > 0 ||
      snapshot.shares.length > 0;
    const hasJsonData =
      users.length > 0 || Object.keys(environments).length > 0 || shares.length > 0;

    if (hasMongoData) {
      users = snapshot.users;
      environments = snapshot.environments;
      indexEnvironmentNames();
      shares = snapshot.shares;
      backfill();
      // Mirror the database back to local files for offline inspection.
      writeJson(usersFile, users);
      writeJson(environmentsFile, environments);
      writeJson(sharesFile, shares);
      logger.log('[auth] Loaded accounts, environments and shares from MongoDB');
    } else if (hasJsonData) {
      await Promise.all([
        store.saveUsers(users),
        store.saveEnvironments(environments),
        store.saveShares(shares),
      ]);
      logger.log('[auth] Imported existing JSON data into MongoDB');
    }

    storageMode = 'mongodb';
    return { mode: 'mongodb', dbName: store.databaseName };
  }

  async function flush() {
    await pendingWrites;
  }

  function getStorageInfo() {
    return {
      mode: storageMode,
      database: storageMode === 'mongodb' && store ? store.databaseName : null,
    };
  }

  reload();

  /* ---------------- signing ---------------- */

  function sign(payload) {
    const body = b64url(JSON.stringify(payload));
    const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    return `${body}.${mac}`;
  }

  function mfaEncryptionKey() {
    return crypto.createHash('sha256').update(secret).update('anysync-mfa').digest();
  }

  /** MFA secrets are encrypted at rest with the auth signing key. */
  function encryptMfaSecret(value) {
    if (!value) return '';
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', mfaEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
  }

  function decryptMfaSecret(value) {
    if (!value) return '';
    try {
      const [version, iv, tag, encrypted] = String(value).split('.');
      if (version !== 'v1' || !iv || !tag || !encrypted) return '';
      const decipher = crypto.createDecipheriv('aes-256-gcm', mfaEncryptionKey(), Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(encrypted, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      return '';
    }
  }

  function unsign(token) {
    if (typeof token !== 'string') return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const mac = token.slice(dot + 1);
    const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const a = Buffer.from(mac);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
  }

  /* ---------------- users ---------------- */

  function publicUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName || user.username,
      role: user.role,
      email: user.email || '',
      mfaEnabled: Boolean(user.mfaEnabled),
    };
  }

  function findUserById(id) {
    return users.find((user) => user.id === id) || null;
  }

  function findUserByUsername(username) {
    const needle = String(username || '').trim().toLowerCase();
    return users.find((user) => user.username.toLowerCase() === needle) || null;
  }

  function findUserByEmail(email) {
    const needle = normalizeEmail(email);
    if (!needle) return null;
    return users.find((user) => normalizeEmail(user.email) === needle) || null;
  }

  function hasUsers() {
    return users.length > 0;
  }

  function countAdmins() {
    return users.filter((user) => user.role === 'admin' && !user.disabled).length;
  }

  function createUser({ username, password, displayName, email = '', role = 'member' }) {
    const cleanUsername = String(username || '').trim();
    if (!USERNAME_RE.test(cleanUsername)) {
      throw new Error('Tên đăng nhập phải dài 3-32 ký tự và chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.');
    }
    if (String(password || '').length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
    }
    if (!USER_ROLES.includes(role)) {
      throw new Error('Vai trò không hợp lệ.');
    }
    const cleanEmail = validateEmail(email);
    if (findUserByUsername(cleanUsername)) {
      throw new Error('Tên đăng nhập đã tồn tại.');
    }
    if (cleanEmail && findUserByEmail(cleanEmail)) {
      throw new Error('Email đã được dùng cho tài khoản khác.');
    }

    const user = {
      id: `usr_${crypto.randomBytes(9).toString('hex')}`,
      username: cleanUsername,
      displayName: String(displayName || '').trim() || cleanUsername,
      email: cleanEmail,
      password: hashPassword(password),
      role,
      disabled: false,
      sessionVersion: 1,
      mfaEnabled: false,
      mfaSecret: '',
      mfaPendingSecret: '',
      mfaPendingAt: 0,
      createdAt: nowIso(),
      lastLoginAt: null,
    };
    users.push(user);
    saveUsers();
    return user;
  }

  function authenticate(username, password) {
    const user = findUserByUsername(username);
    if (!user || user.disabled) {
      // Burn the same amount of time as a real check to avoid user enumeration.
      verifyHashedPassword(String(password || ''), hashPassword('invalid-password-placeholder'));
      return null;
    }
    if (!verifyHashedPassword(String(password || ''), user.password)) return null;
    user.lastLoginAt = nowIso();
    saveUsers();
    return user;
  }

  /**
   * Changes a password and invalidates every existing session for that user.
   * Callers that should stay signed in (self-service password change) must
   * issue a fresh session cookie afterwards.
   */
  function setPassword(userId, password) {
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    if (String(password || '').length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
    }
    user.password = hashPassword(password);
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    saveUsers();
    return user;
  }

  function setEmail(userId, email, { required = false } = {}) {
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    const cleanEmail = validateEmail(email, { required });
    const owner = cleanEmail ? findUserByEmail(cleanEmail) : null;
    if (owner && owner.id !== userId) {
      throw new Error('Email đã được dùng cho tài khoản khác.');
    }
    user.email = cleanEmail;
    saveUsers();
    return user;
  }

  function startMfaSetup(userId) {
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    if (user.mfaEnabled) throw new Error('Xác minh 2 bước đã được bật.');

    let secret = '';
    if (user.mfaPendingSecret && Date.now() - user.mfaPendingAt < MFA_PENDING_TTL_MS) {
      secret = decryptMfaSecret(user.mfaPendingSecret);
    }
    if (!secret) {
      secret = generateSecret();
      user.mfaPendingSecret = encryptMfaSecret(secret);
      user.mfaPendingAt = Date.now();
      saveUsers();
    }

    return {
      secret,
      otpauthUrl: otpauthUrl({ secret, account: user.username, issuer: 'AnySync' }),
    };
  }

  function enableMfa(userId, code) {
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    if (user.mfaEnabled) throw new Error('Xác minh 2 bước đã được bật.');
    if (!user.mfaPendingSecret || Date.now() - user.mfaPendingAt >= MFA_PENDING_TTL_MS) {
      throw new Error('Mã thiết lập đã hết hạn. Hãy tạo lại mã QR.');
    }
    const secret = decryptMfaSecret(user.mfaPendingSecret);
    if (!verifyToken(secret, code)) {
      throw new Error('Mã xác minh không đúng. Kiểm tra lại ứng dụng Google Authenticator.');
    }
    user.mfaSecret = user.mfaPendingSecret;
    user.mfaEnabled = true;
    user.mfaPendingSecret = '';
    user.mfaPendingAt = 0;
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    saveUsers();
    return user;
  }

  function verifyMfaCode(userId, code) {
    const user = findUserById(userId);
    if (!user || !user.mfaEnabled) return false;
    return verifyToken(decryptMfaSecret(user.mfaSecret), code);
  }

  function disableMfa(userId) {
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    user.mfaEnabled = false;
    user.mfaSecret = '';
    user.mfaPendingSecret = '';
    user.mfaPendingAt = 0;
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    saveUsers();
    return user;
  }

  function resetMfa(userId) {
    return disableMfa(userId);
  }

  function issueMfaChallenge(user, next = '') {
    const safeNext = String(next || '');
    const payload = {
      t: 'mfa',
      uid: user.id,
      ver: user.sessionVersion || 1,
      iat: Date.now(),
      exp: Date.now() + MFA_CHALLENGE_TTL_MS,
      next:
        safeNext.startsWith('/') && !safeNext.startsWith('//') && !safeNext.includes('\\')
          ? safeNext
          : '',
    };
    return sign(payload);
  }

  function mfaChallengeCookie(user, next = '') {
    return serializeCookie(MFA_COOKIE, issueMfaChallenge(user, next), {
      maxAge: MFA_CHALLENGE_TTL_MS,
      secure: process.env.COOKIE_SECURE === 'true',
    });
  }

  function readMfaChallenge(raw) {
    const payload = unsign(raw);
    if (!payload || payload.t !== 'mfa' || !payload.exp || payload.exp < Date.now()) return null;
    const user = findUserById(payload.uid);
    if (!user || user.disabled || !user.mfaEnabled) return null;
    if ((user.sessionVersion || 1) !== payload.ver) return null;
    return { user, next: typeof payload.next === 'string' ? payload.next : '' };
  }

  function clearMfaCookie() {
    return serializeCookie(MFA_COOKIE, '', { maxAge: 0 });
  }

  function resetHash(code, userId) {
    return crypto.createHash('sha256').update(`${code}:${userId}`).digest('hex');
  }

  function requestPasswordReset(email) {
    const user = findUserByEmail(email);
    if (!user || user.disabled || !user.email) return null;
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = Date.now() + RESET_TTL_MS;
    passwordResets.set(user.id, {
      hash: resetHash(code, user.id),
      expiresAt,
      attempts: 0,
    });
    return { user, code, expiresAt };
  }

  function verifyPasswordReset(email, code) {
    const user = findUserByEmail(email);
    if (!user) return null;
    const record = passwordResets.get(user.id);
    if (!record) return null;
    if (record.expiresAt < Date.now() || record.attempts >= RESET_MAX_ATTEMPTS) {
      passwordResets.delete(user.id);
      return null;
    }
    record.attempts += 1;
    const actual = Buffer.from(resetHash(String(code || '').trim(), user.id));
    const expected = Buffer.from(record.hash);
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      return null;
    }
    passwordResets.delete(user.id);
    return user;
  }

  function pruneResetRequests() {
    const now = Date.now();
    for (const [key, entry] of resetRequests) {
      if (now - entry.first > RESET_WINDOW_MS) resetRequests.delete(key);
    }
  }

  function canRequestPasswordReset(key) {
    pruneResetRequests();
    const entry = resetRequests.get(key);
    return !entry || entry.count < RESET_MAX_REQUESTS;
  }

  function recordPasswordResetRequest(key) {
    pruneResetRequests();
    const entry = resetRequests.get(key) || { count: 0, first: Date.now() };
    entry.count += 1;
    resetRequests.set(key, entry);
  }

  function setRole(userId, role) {
    if (!USER_ROLES.includes(role)) throw new Error('Vai trò không hợp lệ.');
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    if (user.role === 'admin' && role !== 'admin' && countAdmins() <= 1) {
      throw new Error('Không thể hạ quyền quản trị viên cuối cùng.');
    }
    user.role = role;
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    saveUsers();
    return user;
  }

  function setDisabled(userId, disabled) {
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    if (disabled && user.role === 'admin' && countAdmins() <= 1) {
      throw new Error('Không thể khoá quản trị viên cuối cùng.');
    }
    user.disabled = Boolean(disabled);
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    saveUsers();
    return user;
  }

  function deleteUser(userId) {
    const user = findUserById(userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    if (user.role === 'admin' && countAdmins() <= 1) {
      throw new Error('Không thể xoá quản trị viên cuối cùng.');
    }
    users = users.filter((item) => item.id !== userId);
    for (const record of Object.values(environments)) {
      delete record.members[userId];
      if (record.ownerId === userId) record.ownerId = null;
    }
    saveUsers();
    saveEnvironments();
    return true;
  }

  function listUsers() {
    return users.map((user) => ({
      ...publicUser(user),
      disabled: Boolean(user.disabled),
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    }));
  }

  /* ---------------- sessions ---------------- */

  function issueSession(user) {
    const payload = {
      uid: user.id,
      ver: user.sessionVersion || 1,
      iat: Date.now(),
      exp: Date.now() + SESSION_TTL_MS,
    };
    return sign(payload);
  }

  function sessionCookie(user) {
    return serializeCookie(SESSION_COOKIE, issueSession(user), {
      maxAge: SESSION_TTL_MS,
      secure: process.env.COOKIE_SECURE === 'true',
    });
  }

  function clearSessionCookie() {
    return serializeCookie(SESSION_COOKIE, '', { maxAge: 0 });
  }

  function verifySession(raw) {
    const payload = unsign(raw);
    if (!payload || typeof payload !== 'object') return null;
    if (!payload.exp || payload.exp < Date.now()) return null;
    const user = findUserById(payload.uid);
    if (!user || user.disabled) return null;
    if ((user.sessionVersion || 1) !== payload.ver) return null;
    return user;
  }

  /* ---------------- environments / permissions ---------------- */

  function getEnvironment(envName) {
    return environments[normalizeEnvironment(envName)] || null;
  }

  function ensureEnvironment(envName, ownerId = null, { preserveCase = false } = {}) {
    const name = preserveCase ? envName : normalizeEnvironment(envName);
    if (!environments[name]) {
      environmentNames.set(name.toLowerCase(), name);
      environments[name] = {
        ownerId: ownerId || null,
        members: {},
        createdAt: nowIso(),
      };
      saveEnvironments();
    } else if (ownerId && !environments[name].ownerId) {
      environments[name].ownerId = ownerId;
      saveEnvironments();
    }
    return environments[name];
  }

  function setEnvironmentOwner(envName, ownerId) {
    const record = ensureEnvironment(envName, ownerId);
    record.ownerId = ownerId || null;
    saveEnvironments();
    return record;
  }

  function setMember(envName, userId, role) {
    if (!ENV_ROLES.includes(role)) throw new Error('Quyền chia sẻ không hợp lệ.');
    if (!findUserById(userId)) throw new Error('Người dùng không tồn tại.');
    const record = ensureEnvironment(envName);
    if (record.ownerId === userId) throw new Error('Chủ sở hữu đã có toàn quyền.');
    record.members[userId] = role;
    saveEnvironments();
    return record;
  }

  function removeMember(envName, userId) {
    const record = getEnvironment(envName);
    if (!record) return false;
    if (!record.members[userId]) return false;
    delete record.members[userId];
    saveEnvironments();
    return true;
  }

  function listEnvironments() {
    return Object.entries(environments).map(([name, record]) => ({
      name,
      ownerId: record.ownerId || null,
      members: { ...record.members },
      createdAt: record.createdAt || null,
    }));
  }

  function resolveAccess(envName, user, grants = {}, guestGrants = {}) {
    const env = normalizeEnvironment(envName);
    const access = {
      env,
      role: 'none',
      canRead: false,
      canWrite: false,
      canUpload: false,
      canManage: false,
      source: 'none',
      canClaim: false,
      isAdmin: false,
      ownerId: null,
    };

    if (!enabled) {
      return {
        ...access,
        role: 'admin',
        canRead: true,
        canWrite: true,
        canUpload: true,
        canManage: true,
        source: 'auth-disabled',
        isAdmin: true,
      };
    }

    const record = environments[env];
    access.ownerId = record?.ownerId || null;

    if (user) {
      if (user.role === 'admin') {
        access.role = 'admin';
        access.canRead = true;
        access.canWrite = true;
        access.canUpload = true;
        access.canManage = true;
        access.source = 'admin';
        access.isAdmin = true;
        return access;
      }

      if (!record) {
        access.canClaim = true;
      } else if (record.ownerId === user.id) {
        access.role = 'owner';
        access.canRead = true;
        access.canWrite = true;
        access.canUpload = true;
        access.canManage = true;
        access.source = 'owner';
        return access;
      } else if (record.members[user.id]) {
        access.role = record.members[user.id];
        access.canRead = true;
        access.canWrite = access.role === 'editor';
        access.canUpload = access.canWrite;
        access.source = 'member';
      }
    }

    // "Use now" guests own their workspace through a signed token kept on the
    // device. The token only counts while the environment still names that
    // guest as owner.
    const guestGrant = guestGrants && guestGrants[env];
    if (!user && guestGrant && guestGrant.gid && record && record.ownerId === guestGrant.gid) {
      access.role = 'owner';
      access.canRead = true;
      access.canWrite = true;
      access.canUpload = true;
      access.canManage = true;
      access.source = 'guest';
      return access;
    }

    const grant = grants && grants[env];
    if (grant && grant.token) {
      const share = getShare(grant.token);
      const shareValid =
        share &&
        !share.disabled &&
        normalizeEnvironment(share.environment) === env &&
        (!share.expiresAt || Date.parse(share.expiresAt) > Date.now());
      if (shareValid && ROLE_RANK[share.role] > ROLE_RANK[access.role]) {
        access.role = share.role;
        access.canRead = true;
        access.canWrite = share.role === 'editor';
        // Upload-only links grant file upload without text editing.
        access.canUpload = access.canWrite || share.allowUpload === true;
        access.canManage = false;
        access.source = 'share';
      } else if (shareValid && share.allowUpload === true) {
        access.canRead = true;
        access.canUpload = true;
        if (access.source === 'none') access.source = 'share';
      }
    }

    return access;
  }

  /* ---------------- share links ---------------- */

  function getShare(identifier) {
    const value = String(identifier || '');
    if (!value) return null;
    return (
      shares.find((share) => share.token === value || (share.slug && share.slug === value)) || null
    );
  }

  function rootPathTaken(code) {
    return RESERVED_PATHS.has(code.toLowerCase()) || /^(com|lpt)[1-9]$/i.test(code) || Boolean(getEnvironment(code));
  }

  function shareCodeTaken(code) {
    const key = code.toLowerCase();
    return shares.some(share => (share.slug || '').toLowerCase() === key || share.token.toLowerCase() === key);
  }

  function newShortCode() {
    for (let attempt = 0; attempt < 32; attempt++) {
      let code;
      do {
        code = '';
        while (code.length < 6) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      } while (!/[a-z]/.test(code) || !/[A-Z]/.test(code) || !/[0-9]/.test(code));
      if (!rootPathTaken(code) && !shareCodeTaken(code)) return code;
    }
    throw new Error('Không thể tạo mã ngắn, vui lòng thử lại.');
  }

  function sharePath(share) {
    const code = share.slug || share.token;
    // Older links may share a name with an existing board or application route.
    return `${rootPathTaken(code) ? '/s/' : '/'}${encodeURIComponent(code)}`;
  }

  function isShareUsable(share) {
    if (!share || share.disabled) return false;
    if (share.expiresAt && Date.parse(share.expiresAt) <= Date.now()) return false;
    if (share.maxUses && share.uses >= share.maxUses) return false;
    return true;
  }

  function createShare({
    environment,
    role,
    createdBy,
    expiresAt = null,
    maxUses = null,
    password = '',
    label = '',
    slug = '',
    allowUpload = false,
  }) {
    if (!ENV_ROLES.includes(role)) throw new Error('Quyền chia sẻ không hợp lệ.');
    if (password && String(password).length < 4) {
      throw new Error('Mật khẩu chia sẻ phải có ít nhất 4 ký tự.');
    }

    let normalizedSlug = null;
    if (String(slug || '').trim()) {
      normalizedSlug = normalizeShareSlug(slug);
      if (!SHARE_SLUG_RE.test(normalizedSlug)) {
        throw shareSlugError(
          'Đuôi liên kết chỉ được chứa chữ thường, số và dấu gạch ngang.',
          'INVALID_SLUG'
        );
      }
      if (normalizedSlug.length < SHARE_SLUG_MIN || normalizedSlug.length > SHARE_SLUG_MAX) {
        throw shareSlugError(
          `Đuôi liên kết phải dài từ ${SHARE_SLUG_MIN} đến ${SHARE_SLUG_MAX} ký tự.`,
          'INVALID_SLUG'
        );
      }
      if (rootPathTaken(normalizedSlug) || shareCodeTaken(normalizedSlug)) {
        throw shareSlugError('Đuôi liên kết này đã được sử dụng, hãy chọn đuôi khác.', 'DUPLICATE_SLUG');
      }
    } else {
      normalizedSlug = newShortCode();
    }

    const share = {
      id: `shr_${crypto.randomBytes(9).toString('hex')}`,
      token: crypto.randomBytes(24).toString('base64url'),
      slug: normalizedSlug,
      environment: normalizeEnvironment(environment),
      role,
      allowUpload: Boolean(allowUpload),
      label: String(label || '').trim().slice(0, 80),
      password: password ? hashPassword(String(password)) : null,
      createdBy: createdBy || null,
      createdAt: nowIso(),
      expiresAt: expiresAt || null,
      maxUses: maxUses ? Number(maxUses) : null,
      uses: 0,
      lastUsedAt: null,
      disabled: false,
    };
    shares.push(share);
    saveShares();
    return share;
  }

  function listShares(envName) {
    const env = normalizeEnvironment(envName);
    return shares
      .filter((share) => share.environment === env)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  function verifySharePassword(share, password) {
    if (!share || !share.password) return true;
    return verifyHashedPassword(String(password || ''), share.password);
  }

  // Grants are keyed by workspace, but visiting two links to the same
  // workspace must not discard the first link's counting window.
  function readShareVisits(raw) {
    const payload = unsign(raw);
    if (!Array.isArray(payload?.visits)) return new Map();
    return new Map(payload.visits.filter(([, exp]) => exp > Date.now()));
  }

  function registerShareUse(share, visits, existingGrant) {
    const exp = visits.get(share.id) || existingGrant?.exp;
    if (!exp) share.uses = (share.uses || 0) + 1;
    share.lastUsedAt = nowIso();
    saveShares();
    visits.delete(share.id);
    visits.set(share.id, exp || Date.now() + SHARE_SESSION_TTL_MS);
    return serializeCookie(VISITS_COOKIE, sign({ visits: [...visits].slice(-64) }), {
      maxAge: SHARE_SESSION_TTL_MS,
      secure: process.env.COOKIE_SECURE === 'true',
    });
  }

  function deleteShare(envName, shareId) {
    const env = normalizeEnvironment(envName);
    const before = shares.length;
    shares = shares.filter((share) => !(share.id === shareId && share.environment === env));
    if (shares.length !== before) {
      saveShares();
      return true;
    }
    return false;
  }

  /* ---------------- share access cookie ---------------- */

  function readShareGrants(rawCookie) {
    const payload = unsign(rawCookie);
    if (!payload || typeof payload !== 'object' || !payload.g) return {};
    const result = {};
    for (const [env, grant] of Object.entries(payload.g)) {
      if (!grant || typeof grant !== 'object') continue;
      if (grant.exp && grant.exp < Date.now()) continue;
      result[normalizeEnvironment(env)] = grant;
    }
    return result;
  }

  function grantShareAccess(grants, share, visitExpiry) {
    const next = { ...(grants || {}) };
    const ttl = share.expiresAt
      ? Math.min(SHARE_SESSION_TTL_MS, Math.max(0, Date.parse(share.expiresAt) - Date.now()))
      : SHARE_SESSION_TTL_MS;
    next[normalizeEnvironment(share.environment)] = {
      token: share.token,
      role: share.role,
      exp: Math.min(Date.now() + ttl, visitExpiry || Infinity),
    };

    // Keep the cookie small: drop expired grants, then the oldest ones.
    const entries = Object.entries(next)
      .filter(([, grant]) => grant.exp > Date.now())
      .sort((a, b) => b[1].exp - a[1].exp)
      .slice(0, MAX_GRANTS_PER_COOKIE);

    const cookie = serializeCookie(SHARE_COOKIE, sign({ g: Object.fromEntries(entries) }), {
      maxAge: SHARE_SESSION_TTL_MS,
      secure: process.env.COOKIE_SECURE === 'true',
    });
    return { grants: Object.fromEntries(entries), cookie };
  }

  /* ---------------- guest workspace access ---------------- */

  // A "use now" guest gets a signed token that names the environment it owns.
  // The token is stored in localStorage and in an HttpOnly cookie so the
  // workspace can be reopened and its share links managed from this device.
  function createGuestToken(environment, ownerId) {
    const env = normalizeEnvironment(environment);
    if (!env || !ownerId) throw new Error('Không tạo được quyền cho khách.');
    return sign({ t: 'guest', env, gid: ownerId, exp: Date.now() + GUEST_TOKEN_TTL_MS });
  }

  function readGuestGrants(raw) {
    if (!raw || typeof raw !== 'string') return {};
    let tokens = [];
    try {
      const parsed = JSON.parse(raw);
      tokens = Array.isArray(parsed) ? parsed : [raw];
    } catch {
      tokens = raw.split(',').map((value) => value.trim()).filter(Boolean);
    }

    const result = {};
    for (const token of tokens) {
      if (typeof token !== 'string') continue;
      const payload = unsign(token);
      if (!payload || payload.t !== 'guest' || !payload.env || !payload.gid) continue;
      if (!payload.exp || payload.exp < Date.now()) continue;
      result[normalizeEnvironment(payload.env)] = {
        token,
        gid: payload.gid,
        exp: payload.exp,
      };
    }
    return result;
  }

  function grantGuestAccess(raw, token) {
    let tokens = [];
    try {
      const parsed = JSON.parse(raw || '[]');
      tokens = Array.isArray(parsed) ? parsed : [raw];
    } catch {
      if (typeof raw === 'string' && raw.includes('.') && raw !== token) tokens = [raw];
    }

    const payload = unsign(token);
    const env = payload && payload.t === 'guest' ? normalizeEnvironment(payload.env) : '';
    const kept = tokens.filter((value) => {
      const p = unsign(value);
      return p && p.t === 'guest' && normalizeEnvironment(p.env) !== env;
    });
    const next = [token, ...kept].slice(0, MAX_GRANTS_PER_COOKIE);
    const cookie = serializeCookie(GUEST_COOKIE, JSON.stringify(next), {
      maxAge: GUEST_TOKEN_TTL_MS,
      secure: process.env.COOKIE_SECURE === 'true',
    });
    return { tokens: next, cookie };
  }

  /* ---------------- login rate limiting ---------------- */

  const attempts = new Map();
  const WINDOW_MS = 15 * 60 * 1000;
  const MAX_ATTEMPTS = 10;

  function pruneAttempts() {
    const cutoff = Date.now() - WINDOW_MS;
    for (const [key, entry] of attempts) {
      if (entry.first < cutoff) attempts.delete(key);
    }
  }

  function canAttempt(key) {
    pruneAttempts();
    const entry = attempts.get(key);
    return !entry || entry.count < MAX_ATTEMPTS;
  }

  function failAttempt(key) {
    pruneAttempts();
    const entry = attempts.get(key) || { count: 0, first: Date.now() };
    entry.count += 1;
    attempts.set(key, entry);
  }

  function clearAttempts(key) {
    attempts.delete(key);
  }

  return {
    enabled,
    authDir,
    hasUsers,
    listUsers,
    publicUser,
    findUserById,
    findUserByUsername,
    findUserByEmail,
    createUser,
    authenticate,
    setPassword,
    setEmail,
    startMfaSetup,
    enableMfa,
    verifyMfaCode,
    disableMfa,
    resetMfa,
    mfaChallengeCookie,
    readMfaChallenge,
    clearMfaCookie,
    requestPasswordReset,
    verifyPasswordReset,
    canRequestPasswordReset,
    recordPasswordResetRequest,
    setRole,
    setDisabled,
    deleteUser,
    countAdmins,
    sessionCookie,
    clearSessionCookie,
    verifySession,
    getEnvironment,
    normalizeEnvironment,
    shareCodeTaken,
    ensureEnvironment,
    setEnvironmentOwner,
    setMember,
    removeMember,
    listEnvironments,
    resolveAccess,
    getShare,
    sharePath,
    newShortCode,
    isShareUsable,
    createShare,
    listShares,
    verifySharePassword,
    registerShareUse,
    readShareVisits,
    deleteShare,
    readShareGrants,
    grantShareAccess,
    createGuestToken,
    readGuestGrants,
    grantGuestAccess,
    canAttempt,
    failAttempt,
    clearAttempts,
    reload,
    init,
    flush,
    getStorageInfo,
    hashPassword,
  };
}
