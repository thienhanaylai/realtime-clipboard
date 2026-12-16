import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, {
  Alert,
  Card,
  Field,
  inputClass,
  buttonClass,
} from '@/components/Shell';
import { RoleBadge } from '@/components/Nav';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Tài khoản · AnySync' };

export default async function AccountPage() {
  const data = await apiJson('/api/account', { user: null, ownedEnvironments: [] });
  const { user, ownedEnvironments = [], ok, error } = data;

  if (!user) {
    return (
      <Shell>
        <Card title="Chưa đăng nhập">
          <Link href="/login" className={buttonClass}>
            Đăng nhập
          </Link>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell user={user} currentPath="/account">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-white">Tài khoản</h1>
          <RoleBadge role={user.role} />
          <Link
            href="/links"
            className="ml-auto rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-blue-300 transition hover:border-blue-500/50 hover:text-blue-200"
          >
            Liên kết đã tạo
          </Link>
        </div>

        <Alert tone="success">{ok}</Alert>
        <Alert tone="error">{error}</Alert>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <Card title="Thông tin" description="Tên đăng nhập không thể thay đổi.">
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Tên đăng nhập</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-200">{user.username}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Tên hiển thị</dt>
                  <dd className="mt-1 text-sm text-slate-200">{user.displayName || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Email</dt>
                  <dd className="mt-1 truncate text-sm text-slate-200">{user.email || 'Chưa cập nhật'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Vai trò</dt>
                  <dd className="mt-1 text-sm text-slate-200">{user.role === 'admin' ? 'Quản trị viên' : 'Thành viên'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Đăng nhập gần nhất</dt>
                  <dd className="mt-1 text-sm text-slate-200">
                    {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('vi-VN') : '—'}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card
              title="Môi trường bạn sở hữu"
              description="Bạn có thể chia sẻ quyền xem hoặc chỉnh sửa cho từng môi trường."
            >
              {ownedEnvironments.length === 0 ? (
                <p className="text-sm text-slate-400">Bạn chưa sở hữu môi trường nào.</p>
              ) : (
                <ul className="divide-y divide-slate-800">
                  {ownedEnvironments.map((env) => (
                    <li key={env.name} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <span className="break-all font-mono text-sm text-slate-200">/{env.name}</span>
                        <p className="mt-1 text-xs text-slate-400">
                          {Object.keys(env.members || {}).length} thành viên · {env.shareCount || 0} liên kết · {env.shareVisits || 0} lượt truy cập
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs font-medium">
                        <Link href={`/links?environment=${encodeURIComponent(env.name)}`} className="text-blue-300 hover:underline">Xem liên kết</Link>
                        <Link href={`/${encodeURIComponent(env.name)}/access`} className="text-blue-300 hover:underline">Quản lý chia sẻ</Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="space-y-6">
            <Card
              title="Email khôi phục"
              description="Dùng để nhận mã OTP khi bạn quên mật khẩu."
            >
              {!user.email && (
                <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Tài khoản chưa có email. Hãy thêm email để có thể đặt lại mật khẩu.
                </p>
              )}
              <form action="/account/email" method="post" className="space-y-4">
                <Field label="Email" htmlFor="accountEmail" hint="Email chỉ dùng để gửi mã đặt lại mật khẩu.">
                  <input
                    id="accountEmail"
                    name="email"
                    type="email"
                    className={inputClass}
                    defaultValue={user.email || ''}
                    autoComplete="email"
                    required
                  />
                </Field>
                <button type="submit" className={`${buttonClass} w-full`}>
                  Lưu email
                </button>
              </form>
            </Card>

            <Card
              title="Xác minh 2 bước"
              description="Dùng Google Authenticator để thêm một lớp bảo vệ khi đăng nhập."
            >
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2.5">
                <span className="text-sm text-slate-300">Trạng thái</span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
                    user.mfaEnabled
                      ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                      : 'bg-slate-500/15 text-slate-300 ring-slate-500/30'
                  }`}
                >
                  {user.mfaEnabled ? 'Đã bật' : 'Đang tắt'}
                </span>
              </div>

              {user.mfaEnabled ? (
                <form action="/account/mfa/disable" method="post" className="space-y-4">
                  <p className="text-xs leading-5 text-slate-400">
                    Để tắt, xác nhận mật khẩu và mã hiện tại trong ứng dụng xác thực.
                  </p>
                  <Field label="Mật khẩu hiện tại" htmlFor="mfaPassword">
                    <input
                      id="mfaPassword"
                      name="password"
                      type="password"
                      className={inputClass}
                      autoComplete="current-password"
                      required
                    />
                  </Field>
                  <Field label="Mã xác minh" htmlFor="mfaDisableCode">
                    <input
                      id="mfaDisableCode"
                      name="code"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      autoComplete="one-time-code"
                      placeholder="000000"
                      className={inputClass}
                      required
                    />
                  </Field>
                  <button type="submit" className={`${buttonClass} w-full`}>
                    Tắt xác minh 2 bước
                  </button>
                </form>
              ) : (
                <Link href="/account/mfa" className={`${buttonClass} inline-flex w-full justify-center`}>
                  Thiết lập Google Authenticator
                </Link>
              )}
            </Card>

            <Card title="Đổi mật khẩu" description="Các phiên đăng nhập khác sẽ bị đăng xuất.">
              <form action="/account/password" method="post" className="space-y-4">
              <Field label="Mật khẩu hiện tại" htmlFor="currentPassword">
                <input
                  id="currentPassword"
                  name="currentPassword"
                  type="password"
                  className={inputClass}
                  autoComplete="current-password"
                  required
                />
              </Field>
              <Field label="Mật khẩu mới" htmlFor="newPassword" hint="Tối thiểu 8 ký tự.">
                <input
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  className={inputClass}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </Field>
              <Field label="Xác nhận mật khẩu mới" htmlFor="confirmPassword">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  className={inputClass}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </Field>
              <button type="submit" className={`${buttonClass} w-full`}>
                Cập nhật mật khẩu
              </button>
            </form>
          </Card>
          </div>
        </div>
      </div>
    </Shell>
  );
}
