import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, { Alert, Card, Field, inputClass, buttonClass } from '@/components/Shell';
import { RoleBadge } from '@/components/Nav';
import { AdminTabs, AdminPanel } from '@/components/AdminTabs';
import AdminOverview, { StorageUsage, StorageBrowser } from '@/components/AdminOverview';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Quản trị · AnySync' };

const compactSelect =
  'h-8 rounded-lg border border-slate-700 bg-slate-950/70 px-2 text-xs text-slate-100 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

const compactInput =
  'h-8 w-36 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

const compactButton =
  'inline-flex h-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 text-[11px] font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white';

const compactPrimary =
  'inline-flex h-8 items-center justify-center rounded-lg bg-blue-600 px-2.5 text-[11px] font-semibold text-white transition hover:bg-blue-500';

const compactDanger =
  'inline-flex h-8 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 text-[11px] font-medium text-rose-300 transition hover:border-rose-500/50 hover:bg-rose-500/10';

const summaryClass = 'cursor-pointer list-none [&::-webkit-details-marker]:hidden';

function StatGlyph({ name }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === 'users' && (
        <>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </>
      )}
      {name === 'grid' && (
        <>
          <rect x="3" y="3" width="7" height="7" rx="2" />
          <rect x="14" y="3" width="7" height="7" rx="2" />
          <rect x="3" y="14" width="7" height="7" rx="2" />
          <rect x="14" y="14" width="7" height="7" rx="2" />
        </>
      )}
      {name === 'link' && (
        <>
          <path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11 5" />
          <path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07L13 19" />
        </>
      )}
      {name === 'lock' && (
        <>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </>
      )}
      {name === 'server' && (
        <>
          <rect x="3" y="4" width="18" height="6" rx="2" />
          <rect x="3" y="14" width="18" height="6" rx="2" />
          <path d="M7 7h.01M7 17h.01" />
        </>
      )}
    </svg>
  );
}

function Stat({ label, value, hint, icon, tone = 'blue' }) {
  const tones = {
    blue: 'bg-blue-500/10 text-blue-300 ring-blue-500/20',
    sky: 'bg-sky-500/10 text-sky-300 ring-sky-500/20',
    indigo: 'bg-indigo-500/10 text-indigo-300 ring-indigo-500/20',
    amber: 'bg-amber-500/10 text-amber-300 ring-amber-500/20',
    slate: 'bg-slate-800/80 text-slate-300 ring-slate-700',
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${tones[tone]}`}>
          <StatGlyph name={icon} />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums text-white">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

function UserStatus({ disabled }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        disabled ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${disabled ? 'bg-rose-400' : 'bg-emerald-400'}`} />
      {disabled ? 'Đã khóa' : 'Hoạt động'}
    </span>
  );
}

function MfaBadge({ enabled }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        enabled ? 'bg-sky-500/15 text-sky-300' : 'bg-slate-800/80 text-slate-400'
      }`}
      title={enabled ? 'Đã bật Google Authenticator' : 'Chưa bật xác minh 2 bước'}
    >
      2FA
    </span>
  );
}

function StoragePill({ on, children }) {
  return (
    <span
      className={`inline-flex max-w-[280px] items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${
        on
          ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/25'
          : 'bg-slate-800/80 text-slate-400 ring-slate-700'
      }`}
      title={String(children)}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${on ? 'bg-emerald-400' : 'bg-slate-500'}`} />
      <span className="truncate">{children}</span>
    </span>
  );
}

function formatDate(value, withTime = false) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function shareStatus(share) {
  if (share.disabled) {
    return { label: 'Đã thu hồi', tone: 'bg-rose-500/15 text-rose-300', dot: 'bg-rose-400' };
  }
  if (share.expired) {
    return { label: 'Hết hạn', tone: 'bg-amber-500/15 text-amber-300', dot: 'bg-amber-400' };
  }
  if (share.exhausted) {
    return { label: 'Hết lượt', tone: 'bg-amber-500/15 text-amber-300', dot: 'bg-amber-400' };
  }
  return { label: 'Hoạt động', tone: 'bg-emerald-500/15 text-emerald-300', dot: 'bg-emerald-400' };
}

export default async function AdminPage({ searchParams }) {
  const query = await searchParams;
  const data = await apiJson('/api/admin', null);

  if (!data) {
    return (
      <Shell narrow>
        <Card title="Không đủ quyền" description="Chỉ quản trị viên mới truy cập được trang này.">
          <a href="/" className={buttonClass}>
            Về trang chủ
          </a>
        </Card>
      </Shell>
    );
  }

  const {
    users = [],
    environments = [],
    shares = [],
    stats = {},
    config = {},
    system = {},
    ok,
    error,
  } = data;
  const mongo = config.mongo || {};
  const s3 = config.s3 || {};
  const mail = config.mail || {};
  const mongoActive = data.storage?.auth?.mode === 'mongodb';
  const s3Active = Boolean(data.storage?.files?.enabled);
  const uptimeMinutes = Math.floor((system.uptimeSeconds || 0) / 60);
  const uptimeText =
    uptimeMinutes >= 60
      ? `${Math.floor(uptimeMinutes / 60)} giờ ${uptimeMinutes % 60} phút`
      : `${uptimeMinutes} phút`;

  const sections = [
    { id: 'overview', label: 'Tổng quan' },
    { id: 'users', label: 'Người dùng', count: users.length },
    { id: 'shares', label: 'Liên kết', count: shares.length },
    { id: 'environments', label: 'Môi trường', count: environments.length },
    { id: 'upload', label: 'Tải tệp' },
    { id: 'storage', label: 'Lưu trữ' },
    { id: 'system', label: 'Hệ thống' },
  ];

  return (
    <Shell user={data.currentUser} currentPath="/admin">
      <div className="space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-400">AnySync Admin</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Quản trị hệ thống
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">
              Quản lý tài khoản, liên kết chia sẻ, môi trường và cấu hình lưu trữ của AnySync.
            </p>
          </div>
          <a href="#new-user" className={buttonClass}>
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Thêm người dùng
          </a>
        </header>

        <Alert tone="success">{query?.ok || ok}</Alert>
        <Alert tone="error">{query?.err || error}</Alert>

        <AdminTabs sections={sections}>
        <AdminPanel id="overview">
        <section aria-label="Tổng quan">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Tài khoản"
              value={stats.users ?? users.length}
              hint={`${stats.admins ?? 0} quản trị viên`}
              icon="users"
              tone="blue"
            />
            <Stat
              label="Môi trường"
              value={stats.environments ?? environments.length}
              hint={`${stats.guestEnvironments ?? 0} của khách`}
              icon="grid"
              tone="sky"
            />
            <Stat
              label="Liên kết"
              value={stats.shares ?? shares.length}
              hint={`${stats.activeShares ?? 0} đang hoạt động`}
              icon="link"
              tone="indigo"
            />
            <Stat
              label="Đã khóa"
              value={stats.disabledUsers ?? 0}
              hint="tài khoản bị vô hiệu hóa"
              icon="lock"
              tone="amber"
            />
          </div>
        </section>
        <AdminOverview users={users} environments={environments} shares={shares} />
        </AdminPanel>
        <AdminPanel id="users">
        <Card
          id="new-user"
          title="Thêm người dùng"
          description="Tạo tài khoản mới với tên đăng nhập, email, tên hiển thị và mật khẩu tối thiểu 8 ký tự."
          className="scroll-mt-24"
        >
          <form
            action="/admin/users"
            method="post"
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6 xl:items-end"
          >
            <Field label="Tên đăng nhập" htmlFor="new-username">
              <input
                id="new-username"
                name="username"
                className={inputClass}
                pattern="[a-zA-Z0-9._\-]{3,32}"
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Tên hiển thị" htmlFor="new-displayName">
              <input id="new-displayName" name="displayName" className={inputClass} autoComplete="off" />
            </Field>
            <Field label="Email" htmlFor="new-email">
              <input
                id="new-email"
                name="email"
                type="email"
                className={inputClass}
                autoComplete="email"
                required
              />
            </Field>
            <Field label="Mật khẩu" htmlFor="new-password">
              <input
                id="new-password"
                name="password"
                type="password"
                className={inputClass}
                minLength={8}
                autoComplete="new-password"
                required
              />
            </Field>
            <Field label="Vai trò" htmlFor="new-role">
              <select id="new-role" name="role" className={inputClass} defaultValue="member">
                <option value="member">Thành viên</option>
                <option value="admin">Quản trị viên</option>
              </select>
            </Field>
            <button type="submit" className={`${buttonClass} w-full`}>
              Tạo tài khoản
            </button>
          </form>
        </Card>

        <Card
          id="users"
          title={`Người dùng (${users.length})`}
          description="Vai trò, trạng thái và mật khẩu của từng tài khoản. Chỉ quản trị viên mới thấy mục này."
          className="scroll-mt-24"
        >
          {users.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/30 px-4 py-8 text-center text-sm text-slate-400">
              Chưa có tài khoản nào. Dùng biểu mẫu phía trên để tạo quản trị viên đầu tiên.
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {users.map((user) => {
                const displayName = user.displayName || user.username;
                const lastLogin = formatDate(user.lastLoginAt, true);
                const createdAt = formatDate(user.createdAt);

                return (
                  <li key={user.id} className="py-5 first:pt-0 last:pb-0">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-500/15 text-sm font-bold uppercase text-blue-300 ring-1 ring-inset ring-blue-500/20">
                          {displayName.slice(0, 1)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold text-white">{displayName}</p>
                            <RoleBadge role={user.role} />
                            <UserStatus disabled={user.disabled} />
                            <MfaBadge enabled={user.mfaEnabled} />
                          </div>
                          <p className="mt-0.5 truncate font-mono text-xs text-slate-400">
                            @{user.username}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {user.email || 'Chưa có email đặt lại mật khẩu'}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                            <span>{user.ownedEnvironmentCount ?? 0} môi trường</span>
                            <span className="h-1 w-1 rounded-full bg-slate-700" />
                            <span>{user.shareCount ?? 0} liên kết</span>
                            <span className="h-1 w-1 rounded-full bg-slate-700" />
                            <span>{lastLogin ? `Đăng nhập ${lastLogin}` : 'Chưa đăng nhập'}</span>
                            {createdAt ? (
                              <>
                                <span className="h-1 w-1 rounded-full bg-slate-700" />
                                <span>Tạo {createdAt}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                        <form
                          action={`/admin/users/${user.id}/role`}
                          method="post"
                          className="flex items-center gap-1.5"
                        >
                          <span className="sr-only">Vai trò của {user.username}</span>
                          <select
                            name="role"
                            defaultValue={user.role}
                            className={compactSelect}
                            aria-label={`Vai trò của ${user.username}`}
                          >
                            <option value="member">Thành viên</option>
                            <option value="admin">Quản trị viên</option>
                          </select>
                          <button type="submit" className={compactButton}>
                            Lưu
                          </button>
                        </form>

                        <form action={`/admin/users/${user.id}/status`} method="post">
                          <input type="hidden" name="disabled" value={user.disabled ? 'false' : 'true'} />
                          <button type="submit" className={compactButton}>
                            {user.disabled ? 'Mở khóa' : 'Khóa'}
                          </button>
                        </form>

                        <details className="relative">
                          <summary className={`${compactButton} ${summaryClass}`}>Email</summary>
                          <form
                            action={`/admin/users/${user.id}/email`}
                            method="post"
                            className="absolute right-0 top-full z-20 mt-2 flex w-[300px] max-w-[calc(100vw-4rem)] flex-col gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-xl shadow-slate-950/50"
                          >
                            <input
                              name="email"
                              type="email"
                              defaultValue={user.email || ''}
                              placeholder="email@example.com"
                              className={`${compactInput} w-full`}
                              autoComplete="email"
                              aria-label={`Email của ${user.username}`}
                              required
                            />
                            <button type="submit" className={compactPrimary}>
                              Lưu email
                            </button>
                          </form>
                        </details>

                        <details className="relative">
                          <summary className={`${compactButton} ${summaryClass}`}>Đổi mật khẩu</summary>
                          <form
                            action={`/admin/users/${user.id}/password`}
                            method="post"
                            className="absolute right-0 top-full z-20 mt-2 flex w-[260px] max-w-[calc(100vw-4rem)] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-xl shadow-slate-950/50"
                          >
                            <input
                              name="password"
                              type="password"
                              placeholder="Mật khẩu mới"
                              minLength={8}
                              className={compactInput}
                              autoComplete="new-password"
                              aria-label={`Mật khẩu mới cho ${user.username}`}
                              required
                            />
                            <button type="submit" className={compactPrimary}>
                              Đặt
                            </button>
                          </form>
                        </details>

                        {user.mfaEnabled && (
                          <details className="relative">
                            <summary className={`${compactButton} ${summaryClass}`}>Tắt 2FA</summary>
                            <form
                              action={`/admin/users/${user.id}/mfa`}
                              method="post"
                              className="absolute right-0 top-full z-20 mt-2 w-56 max-w-[calc(100vw-4rem)] rounded-xl border border-amber-500/25 bg-slate-900 p-3 shadow-xl shadow-slate-950/50"
                            >
                              <p className="text-[11px] leading-4 text-amber-100">
                                Tắt xác minh 2 bước cho @{user.username}? Người dùng sẽ đăng nhập chỉ
                                bằng mật khẩu.
                              </p>
                              <button type="submit" className={`${compactDanger} mt-2`}>
                                Xác nhận tắt
                              </button>
                            </form>
                          </details>
                        )}

                        <details className="relative">
                          <summary className={`${compactDanger} ${summaryClass}`}>Xóa</summary>
                          <form
                            action={`/admin/users/${user.id}/delete`}
                            method="post"
                            className="absolute right-0 top-full z-20 mt-2 w-56 max-w-[calc(100vw-4rem)] rounded-xl border border-rose-500/25 bg-slate-900 p-3 shadow-xl shadow-slate-950/50"
                          >
                            <p className="text-[11px] text-rose-200">Xóa tài khoản @{user.username}?</p>
                            <button type="submit" className={`${compactDanger} mt-2`}>
                              Xác nhận xóa
                            </button>
                          </form>
                        </details>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        </AdminPanel>
        <AdminPanel id="shares">
        <Card
          id="shares"
          title={`Liên kết chia sẻ (${shares.length})`}
          description="Tất cả liên kết do tài khoản và khách tạo, có thể thu hồi ngay."
          className="scroll-mt-24"
        >
          {shares.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/30 px-4 py-8 text-center text-sm text-slate-400">
              Chưa có liên kết chia sẻ nào.
            </div>
          ) : (
            <div className="-mx-1 overflow-x-auto px-1">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3 font-medium">Liên kết</th>
                    <th className="px-3 py-2 font-medium">Môi trường</th>
                    <th className="px-3 py-2 font-medium">Người tạo</th>
                    <th className="px-3 py-2 font-medium">Quyền</th>
                    <th className="px-3 py-2 font-medium">Hết hạn</th>
                    <th className="px-3 py-2 font-medium">Lượt truy cập</th>
                    <th className="px-3 py-2 font-medium">Trạng thái</th>
                    <th className="px-3 py-2 font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {shares.map((share) => {
                    const status = shareStatus(share);
                    return (
                      <tr key={`${share.environment}-${share.id}`} className="transition hover:bg-slate-950/30">
                        <td className="max-w-[240px] py-3 pr-3">
                          <a
                            href={share.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate font-mono text-[11px] text-blue-400 hover:text-blue-300"
                            title={share.url}
                          >
                            {new URL(share.url).pathname}
                          </a>
                          {share.label ? (
                            <p className="truncate text-[11px] text-slate-500">{share.label}</p>
                          ) : null}
                        </td>
                        <td className="px-3 py-3">
                          <Link
                            href={`/${encodeURIComponent(share.environment)}`}
                            className="font-mono text-xs text-slate-300 hover:text-white"
                          >
                            /{share.environment}
                          </Link>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-400">{share.createdByName}</td>
                        <td className="px-3 py-3">
                          <RoleBadge role={share.role} />
                          {share.allowUpload ? (
                            <span className="mt-1 block text-[10px] text-emerald-300">Nhận tệp</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-400">
                          {formatDate(share.expiresAt, true) || 'Không'}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-400">
                          {share.uses || 0}
                          {share.maxUses ? ` / ${share.maxUses}` : ''}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                            {status.label}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <form
                            action={`/admin/shares/${encodeURIComponent(share.environment)}/${encodeURIComponent(share.id)}/delete`}
                            method="post"
                          >
                            <button type="submit" className={compactDanger}>
                              Thu hồi
                            </button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        </AdminPanel>
        <AdminPanel id="environments">
        <Card
          id="environments"
          title={`Môi trường (${environments.length})`}
          description="Không gian làm việc của tài khoản và khách dùng ngay. Có thể gán lại chủ sở hữu."
          className="scroll-mt-24"
        >
          {environments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/30 px-4 py-8 text-center text-sm text-slate-400">
              Chưa có môi trường nào.
            </div>
          ) : (
            <div className="-mx-1 overflow-x-auto px-1">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3 font-medium">Môi trường</th>
                    <th className="px-3 py-2 font-medium">Chủ sở hữu</th>
                    <th className="px-3 py-2 font-medium">Thành viên</th>
                    <th className="px-3 py-2 font-medium">Liên kết</th>
                    <th className="px-3 py-2 font-medium">Gán chủ sở hữu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {environments.map((env) => (
                    <tr key={env.name} className="transition hover:bg-slate-950/30">
                      <td className="max-w-[260px] py-3 pr-3">
                        <Link
                          href={`/${encodeURIComponent(env.name)}`}
                          className="block truncate font-mono text-xs text-blue-400 hover:text-blue-300"
                          title={env.name}
                        >
                          /{env.name}
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-300">{env.ownerName || '—'}</td>
                      <td className="px-3 py-3 text-xs tabular-nums text-slate-400">{env.memberCount}</td>
                      <td className="px-3 py-3 text-xs tabular-nums text-slate-400">{env.shareCount}</td>
                      <td className="px-3 py-3">
                        <form
                          action={`/admin/environments/${encodeURIComponent(env.name)}/owner`}
                          method="post"
                          className="flex items-center gap-1.5"
                        >
                          <select
                            name="ownerId"
                            defaultValue={env.ownerId || ''}
                            className={compactSelect}
                            aria-label={`Chủ sở hữu của ${env.name}`}
                          >
                            <option value="">— Không —</option>
                            {users.map((user) => (
                              <option key={user.id} value={user.id}>
                                {user.username}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className={compactButton}>
                            Lưu
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        </AdminPanel>
        <AdminPanel id="upload">
        <div id="upload" className="scroll-mt-24">
          <Card title="Cấu hình tải tệp" description="Áp dụng cho mọi môi trường, cả lưu trữ trên máy chủ và S3.">
            <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-blue-500/20 bg-blue-500/5 p-3 text-sm">
              <strong className="text-blue-300">{data.upload.scanner.name}</strong>
              <span>{data.upload.scanner.message}</span>
              <span className="text-xs text-slate-400 sm:ml-auto">
                {data.upload.scanEnabled ? 'Đang bật quét trước khi lưu' : 'Đang tắt quét virus'}
              </span>
            </div>
            {data.upload.scanner.waiting != null && (
              <div className="mb-5 space-y-1 text-sm text-slate-400">
                <p>Quét từng tệp · Tối đa 120 giây/tệp · Đang chờ: {data.upload.scanner.waiting}/4</p>
                <p>Từ khi khởi động: {data.upload.scanner.clean} đạt · {data.upload.scanner.rejected} bị từ chối · {data.upload.scanner.errors} lỗi</p>
              </div>
            )}
            <form method="post" action="/admin/upload-policy" className="space-y-5">
              <label className="flex items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-sm">
                <input className="mt-1 accent-blue-500" type="checkbox" name="disableScan" value="on" defaultChecked={!data.upload.scanEnabled} />
                <span>
                  <strong className="block text-amber-200">Tắt quét virus khi tải tệp</strong>
                  <span className="text-xs text-slate-400">Tệp sẽ được lưu mà không qua ClamAV/Defender. Tên, định dạng, dung lượng và các kiểm tra upload khác vẫn được áp dụng. Chỉ bật nếu bạn chấp nhận rủi ro bảo mật.</span>
                </span>
              </label>
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  ['guestMB', 'Khách · MiB/tệp', 50],
                  ['memberMB', 'Tài khoản · MiB/tệp', 256],
                  ['maxFiles', 'Số tệp mỗi lần tải', 20],
                ].map(([key, label, max]) => (
                  <Field key={key} label={label} htmlFor={key}>
                    <input className={inputClass} required type="number" id={key} name={key} min={1} max={max} defaultValue={data.upload[key]} />
                    <span className="text-xs text-slate-400">Từ 1 đến {max}</span>
                  </Field>
                ))}
              </div>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Định dạng được phép</legend>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
                  {data.upload.formats.map(ext => (
                    <label key={ext} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 p-2 text-xs has-[:checked]:border-blue-500/40 has-[:checked]:bg-blue-500/10">
                      <input className="accent-blue-500" type="checkbox" name={`ext_${ext}`} defaultChecked={data.upload.extensions.includes(ext)} />.{ext}
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-400">Chọn ít nhất một định dạng. Tệp .exe không được hỗ trợ. .vbs là script có thể chạy trên Windows, mặc định bị tắt; chỉ bật nếu cần và tin cậy người nhận.</p>
              </fieldset>
              <div className="flex flex-wrap items-center gap-3">
                <button className={buttonClass} type="submit">Lưu cấu hình</button>
                <button className={compactButton} type="submit" name="reset" value="yes" formNoValidate>Khôi phục mặc định</button>
              </div>
            </form>
          </Card>
        </div>

        </AdminPanel>
        <AdminPanel id="storage">
        <StorageUsage />
        <StorageBrowser />
        <div id="storage" className="grid scroll-mt-24 gap-6 lg:grid-cols-2">
          <Card
            title="Cấu hình cơ sở dữ liệu"
            description="Đặt trong .env trước khi chạy docker compose; cần khởi động lại để áp dụng."
            actions={
              <StoragePill on={mongoActive}>
                {mongoActive ? `MongoDB · ${data.storage?.auth?.database || mongo.dbName}` : 'Tệp JSON cục bộ'}
              </StoragePill>
            }
          >
            <dl className="grid gap-3 text-sm">
              <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Chuỗi kết nối</dt>
                <dd className="mt-1 break-all font-mono text-xs text-slate-300">
                  {mongo.uri || 'Chưa đặt — dùng tệp JSON trong DATA_DIR/auth'}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Tên database</dt>
                <dd className="mt-1 font-mono text-xs text-slate-300">{mongo.dbName || 'realtime_clipboard'}</dd>
              </div>
            </dl>
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">.env</p>
              <pre className="mt-2 overflow-x-auto text-xs leading-6 text-slate-300">
                <code>{`MONGODB_URI=mongodb://mongo:27017
MONGODB_DB=realtime_clipboard`}</code>
              </pre>
            </div>
            <p className="mt-3 text-[11px] leading-5 text-slate-500">
              Cấu hình được đọc khi khởi động. Sửa <code>.env</code> rồi chạy lại{' '}
              <code>docker compose up -d</code>.
            </p>
          </Card>

          <Card
            title="Cấu hình S3"
            description="Đặt trong .env trước khi chạy docker compose; cần khởi động lại để áp dụng."
            actions={
              <StoragePill on={s3Active}>
                {s3Active ? `Đã bật · ${data.storage.files.bucket}` : 'Chưa cấu hình'}
              </StoragePill>
            }
          >
            <dl className="grid gap-3 text-sm">
              <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Bucket</dt>
                <dd className="mt-1 break-all font-mono text-xs text-slate-300">
                  {s3.bucket || 'Chưa đặt — lưu tệp trên ổ đĩa cục bộ'}
                </dd>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                  <dt className="text-[11px] uppercase tracking-wide text-slate-500">Endpoint</dt>
                  <dd className="mt-1 break-all font-mono text-xs text-slate-300">{s3.endpoint || 'AWS mặc định'}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                  <dt className="text-[11px] uppercase tracking-wide text-slate-500">Region</dt>
                  <dd className="mt-1 font-mono text-xs text-slate-300">{s3.region || '—'}</dd>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Access key</dt>
                <dd className="mt-1 font-mono text-xs text-slate-300">
                  {s3.accessKeyId || 'Chưa đặt'} · {s3.hasSecret ? 'secret đã đặt' : 'chưa có secret'}
                </dd>
              </div>
            </dl>
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">.env</p>
              <pre className="mt-2 overflow-x-auto text-xs leading-6 text-slate-300">
                <code>{`S3_BUCKET=realtime-clipboard
S3_REGION=ap-southeast-1
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_FORCE_PATH_STYLE=false`}</code>
              </pre>
            </div>
            <p className="mt-3 text-[11px] leading-5 text-slate-500">
              Để trống <code>S3_BUCKET</code> nếu muốn lưu tệp trên ổ đĩa. Sửa <code>.env</code> rồi chạy lại{' '}
              <code>docker compose up -d</code>.
            </p>
          </Card>
        </div>

        </AdminPanel>
        <AdminPanel id="system">
        <Card
          title="Email đặt lại mật khẩu"
          description="Resend hoặc SMTP dùng để gửi mã OTP. Cấu hình trong .env trước khi chạy docker compose."
          actions={
            <StoragePill on={mail.enabled}>
              {mail.provider === 'resend'
                ? 'Resend đã bật'
                : mail.provider === 'smtp'
                  ? 'SMTP đã bật'
                  : mail.devLog
                    ? 'Chế độ ghi log'
                    : 'Chưa cấu hình'}
            </StoragePill>
          }
        >
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Nhà cung cấp</dt>
              <dd className="mt-1 break-all font-mono text-xs text-slate-300">
                {mail.provider === 'resend'
                  ? 'Resend API'
                  : mail.provider === 'smtp'
                    ? `SMTP · ${mail.host}:${mail.port || 587}`
                    : 'Chưa cấu hình'}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Người gửi</dt>
              <dd className="mt-1 break-all font-mono text-xs text-slate-300">{mail.from || '—'}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Ghi OTP ra log</dt>
              <dd className="mt-1 font-mono text-xs text-slate-300">{mail.devLog ? 'Bật' : 'Tắt'}</dd>
            </div>
          </dl>
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">.env</p>
            <pre className="mt-2 overflow-x-auto text-xs leading-6 text-slate-300">
              <code>{`RESEND_API_KEY=re_...
RESEND_FROM=AnySync <no-reply@yourdomain.com>
MAIL_DEV_LOG=false

# Dự phòng: dùng SMTP khi không có RESEND_API_KEY
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=`}</code>
            </pre>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-slate-500">
            Khi có <code>RESEND_API_KEY</code>, hệ thống luôn ưu tiên Resend; SMTP chỉ là phương án dự
            phòng. Tên miền gửi cần được xác minh trong Resend, và <code>RESEND_FROM</code> phải dùng
            đúng tên miền đó. Cần khởi động lại sau khi sửa <code>.env</code>.
          </p>
        </Card>

        <Card title="Thông tin máy chủ" description="Tình trạng tiến trình AnySync đang chạy.">
          <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">AnySync</dt>
              <dd className="mt-1 font-mono text-slate-200">v{system.version || '—'}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Node.js</dt>
              <dd className="mt-1 font-mono text-slate-200">{system.node || '—'}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Thời gian chạy</dt>
              <dd className="mt-1 text-slate-200">{uptimeText}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Bộ nhớ (RSS)</dt>
              <dd className="mt-1 text-slate-200">{system.memoryMb || 0} MB</dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] text-slate-500">
            MongoDB và S3 chỉ được cấu hình trong tệp <code className="text-slate-400">.env</code> trước khi
            chạy <code className="text-slate-400">docker compose</code>. Không chia sẻ tệp này ra ngoài.
          </p>
        </Card>
        </AdminPanel>
        </AdminTabs>
      </div>
    </Shell>
  );
}
