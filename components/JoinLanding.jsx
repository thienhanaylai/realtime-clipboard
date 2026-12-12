'use client';

import { useState } from 'react';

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

export default function JoinLanding({ registrationOpen = false }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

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
          Không có liên kết? Hãy đăng nhập — mỗi lần mở trang chủ sẽ tạo một bảng tạm riêng.
        </p>
      </main>
    </div>
  );
}
