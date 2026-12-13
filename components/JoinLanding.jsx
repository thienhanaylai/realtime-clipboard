'use client';

import { useEffect, useState } from 'react';

const GUEST_STORAGE_KEY = 'rtc.guest.workspaces';

function extractShareCode(raw) {
  let value = String(raw || '').trim();
  if (!value) return '';

  // Full URL: only accept the /s/<code> path.
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const match = url.pathname.match(/\/s\/([^/]+)\/?$/);
      value = match ? decodeURIComponent(match[1]) : '';
    } catch {
      value = '';
    }
  }

  // Bare path or domain/path without a protocol.
  const marker = value.lastIndexOf('/s/');
  if (marker !== -1) value = value.slice(marker + 3);

  value = value.replace(/^\/+|\/+$/g, '');
  value = value.split(/[/?#]/)[0];
  return value.trim();
}

function environmentPath(environment) {
  return environment === 'default' ? '/' : `/${encodeURIComponent(environment)}`;
}

function readGuestWorkspaces() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(GUEST_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry) => entry && typeof entry.environment === 'string' && typeof entry.token === 'string'
    );
  } catch {
    return [];
  }
}

function saveGuestWorkspaces(list) {
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // Private mode or full storage: the cookie still keeps the workspace open.
  }
}

export default function JoinLanding({ registrationOpen = false }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [guestBusy, setGuestBusy] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [restoring, setRestoring] = useState('');

  useEffect(() => {
    setWorkspaces(readGuestWorkspaces());
  }, []);

  function submit(event) {
    event.preventDefault();
    const shareCode = extractShareCode(code);
    if (!shareCode) {
      setError('Nhập mã chia sẻ hoặc dán liên kết có dạng /s/…');
      return;
    }
    setError('');
    window.location.assign(`/s/${encodeURIComponent(shareCode)}`);
  }

  async function startGuestWorkspace() {
    setGuestBusy(true);
    setError('');
    try {
      const response = await fetch('/guest/workspace', {
        method: 'POST',
        headers: { accept: 'application/json' },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.path) {
        throw new Error(data.error || 'Không tạo được bảng tạm. Vui lòng thử lại.');
      }
      const entry = {
        environment: data.environment,
        token: data.token,
        createdAt: new Date().toISOString(),
      };
      const next = [entry, ...workspaces.filter((item) => item.environment !== entry.environment)];
      setWorkspaces(next);
      saveGuestWorkspaces(next);
      window.location.assign(data.path);
    } catch (err) {
      setError(err.message || 'Không tạo được bảng tạm. Vui lòng thử lại.');
      setGuestBusy(false);
    }
  }

  async function resumeWorkspace(entry, destination) {
    setRestoring(entry.environment);
    setError('');
    try {
      const response = await fetch('/guest/resume', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ token: entry.token }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.path) {
        throw new Error(data.error || 'Token không còn hiệu lực.');
      }
      window.location.assign(destination || data.path);
    } catch (err) {
      setError(err.message || 'Không khôi phục được quyền quản lý.');
      setRestoring('');
    }
  }

  function forgetWorkspace(environment) {
    const next = workspaces.filter((item) => item.environment !== environment);
    setWorkspaces(next);
    saveGuestWorkspaces(next);
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden">
      <link
        href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css"
        rel="stylesheet"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(37,99,235,0.25),transparent)]"
      />

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <a href="/" className="flex items-center gap-2.5 text-slate-100 no-underline">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-violet-500 text-white shadow-lg shadow-blue-500/20">
            <i className="fas fa-clipboard" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-tight sm:text-base">RealTime Clipboard</span>
        </a>
        <a
          href="/login"
          className="hidden rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white sm:inline-block"
        >
          Đăng nhập
        </a>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-8 pt-2 sm:px-6 sm:pb-16">
        <div className="rounded-3xl border border-slate-700/80 bg-slate-900/70 p-5 shadow-2xl shadow-black/30 backdrop-blur sm:p-8">
          <div className="mb-5 flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-blue-500/15 text-lg text-blue-300">
              <i className="fas fa-link" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold leading-snug text-white sm:text-xl">
                Mở bằng liên kết chia sẻ
              </h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-400">
                Dán mã hoặc liên kết được chia sẻ. Bạn không cần tài khoản để xem hoặc chỉnh sửa.
              </p>
            </div>
          </div>

          <form onSubmit={submit} className="space-y-3" noValidate>
            <label htmlFor="share-code" className="block text-xs font-medium text-slate-300">
              Mã chia sẻ hoặc liên kết
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="share-code"
                name="code"
                type="text"
                inputMode="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  if (error) setError('');
                }}
                placeholder="vd: nhom-cua-toi hoặc …/s/nhom-cua-toi"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'share-code-error' : 'share-code-hint'}
                className="w-full flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3.5 text-base text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-blue-500 active:bg-blue-700 sm:py-3"
              >
                Mở liên kết
              </button>
            </div>
            {error ? (
              <p id="share-code-error" role="alert" className="text-xs font-medium text-rose-300">
                {error}
              </p>
            ) : (
              <p id="share-code-hint" className="text-xs text-slate-500">
                Chấp nhận mã ngắn, đường dẫn <span className="font-mono">/s/…</span> hoặc URL đầy đủ.
              </p>
            )}
          </form>

          <div className="my-6 flex items-center gap-3 text-[11px] uppercase tracking-wide text-slate-600">
            <span className="h-px flex-1 bg-slate-700/70" />
            hoặc
            <span className="h-px flex-1 bg-slate-700/70" />
          </div>

          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <i className="fas fa-bolt" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">Dùng ngay không cần đăng nhập</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Tạo bảng tạm riêng trong một bước. Tệp tải lên dưới 50MB, liên kết chia sẻ chỉ có
                  quyền chỉ xem. Quyền quản lý được lưu bằng token trên thiết bị này.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={startGuestWorkspace}
              disabled={guestBusy}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 active:bg-emerald-700 disabled:cursor-wait disabled:opacity-70"
            >
              <i className={`fas ${guestBusy ? 'fa-circle-notch fa-spin' : 'fa-arrow-right'}`} aria-hidden="true" />
              {guestBusy ? 'Đang tạo bảng tạm…' : 'Dùng ngay'}
            </button>
          </div>

          {workspaces.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Bảng tạm trên thiết bị này
              </p>
              <ul className="space-y-2">
                {workspaces.map((entry) => (
                  <li
                    key={entry.environment}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <a
                        href={environmentPath(entry.environment)}
                        className="block truncate font-mono text-xs text-slate-200 no-underline hover:text-white"
                      >
                        /{entry.environment}
                      </a>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        {entry.createdAt
                          ? new Date(entry.createdAt).toLocaleString('vi-VN')
                          : 'Đã lưu trên thiết bị'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => resumeWorkspace(entry, `${environmentPath(entry.environment)}/access`)}
                        disabled={restoring === entry.environment}
                        className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-60"
                      >
                        {restoring === entry.environment ? 'Đang mở…' : 'Quản lý link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => forgetWorkspace(entry.environment)}
                        title="Xoá khỏi thiết bị"
                        aria-label={`Xoá ${entry.environment} khỏi thiết bị`}
                        className="grid h-7 w-7 place-items-center rounded-lg border border-slate-800 text-[11px] text-slate-500 transition hover:border-rose-500/50 hover:text-rose-300"
                      >
                        <i className="fas fa-trash" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="my-6 flex items-center gap-3 text-[11px] uppercase tracking-wide text-slate-600">
            <span className="h-px flex-1 bg-slate-700/70" />
            hoặc dùng tài khoản
            <span className="h-px flex-1 bg-slate-700/70" />
          </div>

          <div className="space-y-2.5">
            <a
              href="/login"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-slate-500 hover:bg-slate-800"
            >
              <i className="fas fa-right-to-bracket text-xs" aria-hidden="true" />
              Đăng nhập
            </a>
            {registrationOpen && (
              <a
                href="/register"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-800 px-4 py-3 text-sm font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
              >
                <i className="fas fa-user-plus text-xs" aria-hidden="true" />
                Tạo tài khoản
              </a>
            )}
            <p className="pt-1 text-center text-xs leading-relaxed text-slate-500">
              Đăng nhập để tạo bảng tạm mới, quản lý tệp và chia sẻ với quyền tuỳ chỉnh.
            </p>
          </div>
        </div>

        <p className="mt-5 text-center text-[11px] text-slate-600">
          Không có liên kết? Dùng ngay hoặc đăng nhập — mỗi lần mở trang chủ sẽ tạo một bảng tạm riêng.
        </p>
      </main>
    </div>
  );
}
