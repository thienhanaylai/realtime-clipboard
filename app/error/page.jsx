import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, { buttonClass, secondaryButtonClass } from '@/components/Shell';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Không truy cập được · RealTime Clipboard' };

export default async function ErrorPage({ searchParams }) {
  const params = await searchParams;
  const session = await apiJson('/api/session', {});
  const status = params.status || '403';
  const title = params.title || 'Không truy cập được';
  const message = params.message || 'Bạn không có quyền truy cập trang này.';
  const claim = params.claim || null;

  return (
    <Shell user={session.user} narrow>
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center shadow-xl shadow-slate-950/40">
        <p className="text-6xl font-black tracking-tight text-slate-700">{status}</p>
        <h1 className="mt-3 text-xl font-bold text-white">{title}</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">{message}</p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className={buttonClass}>
            Về trang chủ
          </Link>
          {!session.user && (
            <Link href="/login" className={secondaryButtonClass}>
              Đăng nhập
            </Link>
          )}
        </div>

        {claim && session.user && (
          <form
            action={`/environments/${encodeURIComponent(claim)}/create`}
            method="post"
            className="mt-6 border-t border-slate-800 pt-6"
          >
            <p className="text-sm text-slate-400">
              Môi trường <span className="font-mono text-slate-200">/{claim}</span> chưa có chủ sở hữu.
            </p>
            <button type="submit" className={`${buttonClass} mt-3`}>
              Tạo môi trường và trở thành chủ sở hữu
            </button>
          </form>
        )}
      </div>
    </Shell>
  );
}
