import Link from 'next/link';
import { redirect } from 'next/navigation';
import { apiJson } from '@/lib/api';
import Shell, { Card, secondaryButtonClass } from '@/components/Shell';
import { RoleBadge } from '@/components/Nav';
import CopyButton from '@/components/CopyButton';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Liên kết của tôi · AnySync' };

const statusMeta = {
  active: {
    label: 'Đang hoạt động',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
  expired: {
    label: 'Đã hết hạn',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
  exhausted: {
    label: 'Hết lượt dùng',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
  revoked: {
    label: 'Đã thu hồi',
    className: 'border-slate-600 bg-slate-800/70 text-slate-400',
  },
};

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatusBadge({ status }) {
  const meta = statusMeta[status] || statusMeta.revoked;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

function Summary({ label, value, tone = 'text-white' }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}

export default async function MyLinksPage({ searchParams }) {
  const session = await apiJson('/api/session', { user: null });
  if (!session.user) redirect('/login?next=%2Flinks');

  const data = await apiJson('/api/links', {
    links: [],
    counts: { total: 0, active: 0, expired: 0, revoked: 0, exhausted: 0 },
  });
  const query = await searchParams;
  const allLinks = data.links || [];
  const selectedEnvironment = typeof query?.environment === 'string' ? query.environment : '';
  const links = selectedEnvironment ? allLinks.filter(link => link.environment === selectedEnvironment) : allLinks;
  const groups = Array.from(new Set(links.map(link => link.environment))).map(environment => ({
    environment, links: links.filter(link => link.environment === environment),
  }));
  const inactive = links.filter(link => link.status !== 'active').length;

  return (
    <Shell user={session.user} currentPath="/links">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-blue-400">
            AnySync
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Liên kết và môi trường
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            Mỗi trình duyệt được tính một lượt cho từng liên kết trong 7 ngày. Tải lại trang không cộng thêm lượt.
          </p>
        </div>
        <Link href="/" className={secondaryButtonClass}>
          Về trang chủ
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Summary label="Tổng lượt truy cập" value={links.reduce((sum, link) => sum + link.uses, 0).toLocaleString('vi-VN')} tone="text-blue-300" />
        <Summary label="Tổng liên kết" value={links.length} />
        <Summary label="Đang hoạt động" value={links.filter(link => link.status === 'active').length} tone="text-emerald-300" />
        <Summary label="Không hoạt động" value={inactive} tone="text-amber-300" />
      </div>

      <Card
        title={`Danh sách liên kết (${links.length})`}
        description="Bao gồm liên kết trong môi trường bạn quản lý và liên kết bạn tạo trong môi trường được chia sẻ."
        className="mt-6"
      >
        {selectedEnvironment && <Link href="/links" className="mb-4 inline-block text-sm text-blue-300 hover:underline">← Xem tất cả môi trường</Link>}
        {links.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-200">Chưa có liên kết nào trong phạm vi này</p>
            <p className="mt-1 text-sm text-slate-400">
              Mở một bảng và dùng nút <span className="font-medium text-slate-200">Chia sẻ</span> để
              tạo liên kết đầu tiên.
            </p>
            <Link href="/" className={`${secondaryButtonClass} mt-4`}>
              Xem bảng gần đây
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {groups.map(group => (
              <section key={group.environment} className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900/30 p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="break-all font-mono text-sm font-semibold text-white">Môi trường: {group.environment}</h2>
                  <span className="text-xs text-slate-400">{group.links.length} liên kết · {group.links.reduce((sum, item) => sum + item.uses, 0)} lượt truy cập</span>
                </div>
            {group.links.map((link) => (
              <article
                key={link.id}
                className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-semibold text-white">
                        {link.label || 'Liên kết chia sẻ'}
                      </h3>
                      <StatusBadge status={link.status} />
                      <RoleBadge role={link.role} />
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${link.hasPassword ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-slate-700 text-slate-400'}`}>
                        {link.hasPassword ? 'Có mật khẩu' : 'Không mật khẩu'}
                      </span>
                      {link.allowUpload && (
                        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                          Nhận tệp
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Bảng{' '}
                      <Link
                        href={link.environmentPath}
                        className="font-mono text-slate-200 hover:text-white"
                      >
                        {link.environment}
                      </Link>
                    </p>
                  </div>
                  <p className="shrink-0 text-xs text-slate-500">
                    Tạo {formatDateTime(link.createdAt)}
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-300">
                    {link.url}
                  </span>
                  <CopyButton value={link.url} iconOnly label="Sao chép liên kết" />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                  <span>
                    Hết hạn:{' '}
                    <span className="text-slate-200">
                      {link.expiresAt ? formatDateTime(link.expiresAt) : 'Không hết hạn'}
                    </span>
                  </span>
                  <span>
                    Lượt truy cập:{' '}
                    <span className="text-slate-200">
                      {link.maxUses ? `${link.uses}/${link.maxUses}` : link.uses}
                    </span>
                  </span>
                  {link.lastUsedAt && <span>Truy cập gần nhất: {formatDateTime(link.lastUsedAt)}</span>}
                  {link.canManage && (
                    <Link
                      href={`${link.environmentPath}/access`}
                      className="ml-auto font-medium text-blue-300 hover:text-blue-200"
                    >
                      Quản lý chia sẻ
                    </Link>
                  )}
                </div>
              </article>
            ))}
              </section>
            ))}
          </div>
        )}
      </Card>
    </Shell>
  );
}
