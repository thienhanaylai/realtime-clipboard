import Link from 'next/link';
import { apiJson } from '@/lib/api';
import { Alert } from '@/components/Shell';
import GuestStartButton from '@/components/GuestStartButton';
import BrandMark from '@/components/BrandMark';
import ThemeToggle from '@/components/ThemeToggle';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Đăng ký · AnySync' };

const registerInputClass =
  'w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3.5 text-base text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

export default async function RegisterPage({ searchParams }) {
  const params = await searchParams;
  const session = await apiJson('/api/session', {});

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
              <i className="fas fa-user-plus" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold leading-snug text-white sm:text-xl">Tạo tài khoản</h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-400">
                Tài khoản mới chỉ thấy những môi trường được chủ sở hữu chia sẻ.
              </p>
            </div>
          </div>

          {params.error && (
            <div className="mb-4">
              <Alert tone="error">{params.error}</Alert>
            </div>
          )}

          <form action="/register" method="post" className="space-y-4">
            <label htmlFor="username" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Tên đăng nhập</span>
              <input
                id="username"
                name="username"
                className={registerInputClass}
                defaultValue={params.username || ''}
                pattern="[a-zA-Z0-9._\-]{3,32}"
                title="3–32 ký tự: chữ, số, dấu chấm, gạch dưới hoặc gạch ngang."
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                required
              />
              <span className="block text-[11px] text-slate-500">
                3–32 ký tự, dùng chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.
              </span>
            </label>

            <label htmlFor="displayName" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Tên hiển thị</span>
              <input
                id="displayName"
                name="displayName"
                className={registerInputClass}
                defaultValue={params.displayName || ''}
                autoComplete="name"
                placeholder="Không bắt buộc"
              />
            </label>

            <label htmlFor="email" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Email</span>
              <input
                id="email"
                name="email"
                type="email"
                className={registerInputClass}
                defaultValue={params.email || ''}
                autoComplete="email"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                required
              />
              <span className="block text-[11px] text-slate-500">
                Dùng để nhận mã đặt lại mật khẩu.
              </span>
            </label>

            <label htmlFor="password" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Mật khẩu</span>
              <input
                id="password"
                name="password"
                type="password"
                className={registerInputClass}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <span className="block text-[11px] text-slate-500">Tối thiểu 8 ký tự.</span>
            </label>

            <label htmlFor="confirm" className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Xác nhận mật khẩu</span>
              <input
                id="confirm"
                name="confirm"
                type="password"
                className={registerInputClass}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-blue-500 active:bg-blue-700"
            >
              <i className="fas fa-user-plus text-xs" aria-hidden="true" />
              Đăng ký
            </button>
          </form>

          <div className="my-6 flex items-center gap-3 text-[11px] uppercase tracking-wide text-slate-600">
            <span className="h-px flex-1 bg-slate-700/70" />
            hoặc
            <span className="h-px flex-1 bg-slate-700/70" />
          </div>

          <div className="space-y-2.5">
            <Link
              href="/login"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-slate-500 hover:bg-slate-800"
            >
              <i className="fas fa-right-to-bracket text-xs text-blue-400" aria-hidden="true" />
              Đã có tài khoản? Đăng nhập
            </Link>
            {session.registrationOpen && (
              <GuestStartButton className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-800 px-4 py-3 text-sm font-medium text-slate-300 transition hover:border-slate-600 hover:text-white disabled:cursor-wait disabled:opacity-70" />
            )}
          </div>
        </div>

        <p className="mt-5 text-center text-[11px] text-slate-600">
          Sau khi đăng ký, bạn có thể tạo bảng tạm, tải tệp và chia sẻ link với quyền tuỳ chỉnh.
        </p>
      </main>
    </div>
  );
}
