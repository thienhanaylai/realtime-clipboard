import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, { Alert, Field, inputClass, buttonClass } from '@/components/Shell';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Đăng nhập · RealTime Clipboard' };

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const session = await apiJson('/api/session', {});
  const error = params.error || null;
  const message = params.msg || null;
  const username = params.username || '';
  const next = params.next || '';

  return (
    <Shell user={session.user} narrow>
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-white">Đăng nhập</h1>
        <p className="mt-1 text-sm text-slate-400">
          Truy cập bảng tạm và các môi trường được chia sẻ cho bạn.
        </p>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl shadow-slate-950/40">
        <Alert tone="error">{error}</Alert>
        <Alert tone="info">{message}</Alert>

        <form action="/login" method="post" className="space-y-4">
          {next && <input type="hidden" name="next" value={next} />}
          <Field label="Tên đăng nhập" htmlFor="username">
            <input
              id="username"
              name="username"
              className={inputClass}
              defaultValue={username}
              autoComplete="username"
              autoFocus
              required
            />
          </Field>
          <Field label="Mật khẩu" htmlFor="password">
            <input
              id="password"
              name="password"
              type="password"
              className={inputClass}
              autoComplete="current-password"
              required
            />
          </Field>
          <button type="submit" className={`${buttonClass} w-full`}>
            Đăng nhập
          </button>
        </form>

        {session.registrationOpen && (
          <p className="text-center text-sm text-slate-400">
            Chưa có tài khoản?{' '}
            <Link href="/register" className="font-medium text-blue-400 hover:text-blue-300">
              Đăng ký
            </Link>
          </p>
        )}
      </div>
    </Shell>
  );
}
