import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, { Alert, Field, inputClass, buttonClass } from '@/components/Shell';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Đăng ký · RealTime Clipboard' };

export default async function RegisterPage({ searchParams }) {
  const params = await searchParams;
  const session = await apiJson('/api/session', {});

  return (
    <Shell user={session.user} narrow>
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-white">Tạo tài khoản</h1>
        <p className="mt-1 text-sm text-slate-400">
          Tài khoản mới chỉ thấy những môi trường được chủ sở hữu chia sẻ.
        </p>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl shadow-slate-950/40">
        <Alert tone="error">{params.error}</Alert>

        <form action="/register" method="post" className="space-y-4">
          <Field label="Tên đăng nhập" htmlFor="username">
            <input
              id="username"
              name="username"
              className={inputClass}
              defaultValue={params.username || ''}
              pattern="[a-zA-Z0-9._\-]{3,32}"
              autoComplete="username"
              autoFocus
              required
            />
          </Field>
          <Field label="Tên hiển thị" htmlFor="displayName">
            <input
              id="displayName"
              name="displayName"
              className={inputClass}
              defaultValue={params.displayName || ''}
              autoComplete="name"
            />
          </Field>
          <Field label="Mật khẩu" htmlFor="password" hint="Tối thiểu 8 ký tự.">
            <input
              id="password"
              name="password"
              type="password"
              className={inputClass}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>
          <Field label="Xác nhận mật khẩu" htmlFor="confirm">
            <input
              id="confirm"
              name="confirm"
              type="password"
              className={inputClass}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>
          <button type="submit" className={`${buttonClass} w-full`}>
            Đăng ký
          </button>
        </form>

        <p className="text-center text-sm text-slate-400">
          Đã có tài khoản?{' '}
          <Link href="/login" className="font-medium text-blue-400 hover:text-blue-300">
            Đăng nhập
          </Link>
        </p>
      </div>
    </Shell>
  );
}
