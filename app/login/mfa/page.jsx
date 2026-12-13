import Link from 'next/link';
import { apiJson } from '@/lib/api';
import { Alert } from '@/components/Shell';
import BrandMark from '@/components/BrandMark';
import ThemeToggle from '@/components/ThemeToggle';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Xác minh 2 bước · AnySync' };

const inputClass =
  'w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3.5 text-center font-mono text-2xl tracking-[0.35em] text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

export default async function LoginMfaPage({ searchParams }) {
  const params = await searchParams;
  const challenge = await apiJson('/api/mfa-challenge', null);
  const error = params.error || null;

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden">
      <link
        href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css"
        rel="stylesheet"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(77,163,255,0.18),transparent)]"
      />
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <a href="/" className="flex items-center gap-2.5 text-slate-100 no-underline">
          <BrandMark className="h-9 w-9" />
          <span className="text-sm font-semibold tracking-tight sm:text-base">AnySync</span>
        </a>
        <div className="flex items-center gap-4 sm:gap-6">
          <ThemeToggle />
          <a
            href="/"
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            Trang chủ
          </a>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-8 pt-2 sm:px-6 sm:pb-16">
        <div className="rounded-3xl border border-slate-700/80 bg-slate-900/70 p-5 shadow-2xl shadow-black/30 backdrop-blur sm:p-8">
          <div className="mb-5 flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-500/15 text-lg text-emerald-300">
              <i className="fas fa-shield-halved" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold leading-snug text-white sm:text-xl">
                Xác minh 2 bước
              </h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-400">
                {challenge
                  ? `Nhập mã 6 số trong Google Authenticator cho ${challenge.displayName || challenge.username}.`
                  : 'Phiên xác minh đã hết hạn. Hãy đăng nhập lại.'}
              </p>
            </div>
          </div>

          <Alert tone="error">{error}</Alert>

          {challenge ? (
            <form action="/login/mfa" method="post" className="mt-4 space-y-4">
              <label htmlFor="code" className="block space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">Mã xác minh</span>
                <input
                  id="code"
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  placeholder="000000"
                  className={inputClass}
                  autoFocus
                  required
                />
              </label>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-blue-500"
              >
                <i className="fas fa-check text-xs" aria-hidden="true" />
                Xác minh
              </button>
            </form>
          ) : (
            <Link
              href="/login"
              className="mt-4 flex w-full items-center justify-center rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white"
            >
              Về trang đăng nhập
            </Link>
          )}

          <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">
            Mất thiết bị? Nhờ quản trị viên tắt xác minh 2 bước cho tài khoản của bạn.
          </p>
        </div>
      </main>
    </div>
  );
}
