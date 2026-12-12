import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, { Alert, Field, inputClass, buttonClass } from '@/components/Shell';
import { RoleBadge } from '@/components/Nav';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Liên kết chia sẻ · RealTime Clipboard' };

const stateCopy = {
  missing: {
    title: 'Liên kết không tồn tại',
    body: 'Liên kết này không đúng hoặc đã bị xóa. Hãy kiểm tra lại đường dẫn.',
    tone: 'error',
  },
  revoked: {
    title: 'Liên kết đã bị thu hồi',
    body: 'Chủ sở hữu môi trường đã thu hồi liên kết chia sẻ này.',
    tone: 'warning',
  },
  expired: {
    title: 'Liên kết đã hết hạn',
    body: 'Liên kết này đã quá thời hạn sử dụng. Hãy xin một liên kết mới.',
    tone: 'warning',
  },
  exhausted: {
    title: 'Liên kết đã hết lượt',
    body: 'Liên kết này đã đạt số lần sử dụng tối đa. Hãy xin một liên kết mới.',
    tone: 'warning',
  },
};

export default async function SharePage({ params, searchParams }) {
  const { token } = await params;
  const query = await searchParams;
  const data = await apiJson(`/api/share/${encodeURIComponent(token)}`, {
    state: 'missing',
    needsPassword: false,
  });
  const session = await apiJson('/api/session', {});

  if (data.state && data.state !== 'ok') {
    const copy = stateCopy[data.state] || stateCopy.missing;
    return (
      <Shell user={session.user} narrow>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center shadow-xl shadow-slate-950/40">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-slate-800 text-xl">
            🔒
          </div>
          <h1 className="text-xl font-bold text-white">{copy.title}</h1>
          <p className="mt-2 text-sm text-slate-400">{copy.body}</p>
          <Link href="/" className={`${buttonClass} mt-6`}>
            Về trang chủ
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell user={session.user} narrow>
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl shadow-slate-950/40 sm:p-8">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
            Được mời truy cập
          </p>
          <h1 className="mt-2 text-2xl font-bold text-white">
            /{data.environmentName}
          </h1>
          <div className="mt-3 flex items-center justify-center gap-2 text-sm text-slate-400">
            <span>Quyền được cấp</span>
            <RoleBadge role={data.role === 'editor' ? 'editor' : 'viewer'} />
            {data.allowUpload && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                Nhận tệp
              </span>
            )}
          </div>
          {data.allowUpload && (
            <p className="mt-2 text-xs text-emerald-200/80">
              Liên kết này cho phép bạn tải tệp lên môi trường.
            </p>
          )}
          {data.label && <p className="mt-2 text-sm text-slate-400">“{data.label}”</p>}
        </div>

        <div className="mt-6 space-y-4">
          <Alert tone="error">{data.error || query.error}</Alert>

          {data.needsPassword ? (
            <form action={`/s/${encodeURIComponent(token)}`} method="post" className="space-y-4">
              <Field label="Mật khẩu của liên kết" htmlFor="password">
                <input
                  id="password"
                  name="password"
                  type="password"
                  className={inputClass}
                  autoComplete="off"
                  autoFocus
                  required
                />
              </Field>
              <button type="submit" className={`${buttonClass} w-full`}>
                Mở môi trường
              </button>
            </form>
          ) : (
            <Link href={`/${encodeURIComponent(data.environmentName)}`} className={`${buttonClass} w-full`}>
              Mở môi trường
            </Link>
          )}
        </div>
      </div>
    </Shell>
  );
}
