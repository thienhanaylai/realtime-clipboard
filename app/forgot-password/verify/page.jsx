import Link from 'next/link';
import { Alert } from '@/components/Shell';
import BrandMark from '@/components/BrandMark';
import ThemeToggle from '@/components/ThemeToggle';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Nhập mã OTP · AnySync' };

const inputClass =
  'w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3.5 text-base text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

export default async function VerifyResetPage({ searchParams }) {
  const params = await searchParams;
  const email = typeof params.email === 'string' ? params.email : '';
  const sent = params.sent === '1';
  const error = typeof params.error === 'string' ? params.error : '';

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden">
      <link
        href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css"
        rel="stylesheet"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(77, 163, 255, 0.18),transparent)]"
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
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-blue-500/15 text-lg text-blue-300">
              <i className="fas fa-shield-halved" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold leading-snug text-white sm:text-xl">Đặt lại mật khẩu</h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-400">
                Nhập mã 6 chữ số trong email và chọn mật khẩu mới.
              </p>
            </div>
          </div>

          {sent && (
            <div className="mb-4">
              <Alert tone="info">
                Nếu email <strong>{email}</strong> thuộc một tài khoản, mã OTP đã được gửi. Hãy kiểm tra cả thư rác.
              </Alert>
            </div>
          )}
          {error && (
            <div className="mb-4">
              <Alert tone="error">{error}</Alert>
            </div>
          )}

          <form action="/forgot-password/verify" method="post" className="space-y-4">
            <label htmlFor="email" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Email</span>
              <input
                id="email"
                name="email"
                type="email"
                className={inputClass}
                defaultValue={email}
                autoComplete="email"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                required
              />
            </label>

            <label htmlFor="code" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Mã OTP</span>
              <input
                id="code"
                name="code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                className={`${inputClass} text-center text-xl tracking-[0.4em]`}
                placeholder="000000"
                autoComplete="one-time-code"
                required
              />
              <span className="block text-[11px] text-slate-500">Mã có hiệu lực 10 phút.</span>
            </label>

            <label htmlFor="password" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Mật khẩu mới</span>
              <input
                id="password"
                name="password"
                type="password"
                className={inputClass}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <span className="block text-[11px] text-slate-500">Tối thiểu 8 ký tự.</span>
            </label>

            <label htmlFor="confirm" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Xác nhận mật khẩu mới</span>
              <input
                id="confirm"
                name="confirm"
                type="password"
                className={inputClass}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-blue-500 active:bg-blue-700"
            >
              <i className="fas fa-lock text-xs" aria-hidden="true" />
              Đặt lại mật khẩu
            </button>
          </form>

          <form action="/forgot-password" method="post" className="mt-3">
            <input type="hidden" name="email" value={email} />
            <button
              type="submit"
              className="w-full rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              Gửi lại mã OTP
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link href="/login" className="text-xs font-medium text-blue-300 transition hover:text-blue-200">
              Quay lại đăng nhập
            </Link>
          </div>
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-600">
          Sau khi đổi mật khẩu, tất cả phiên đăng nhập cũ sẽ bị đăng xuất.
        </p>
      </main>
    </div>
  );
}
