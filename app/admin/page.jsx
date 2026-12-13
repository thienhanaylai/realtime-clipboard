import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, {
  Alert,
  Card,
  Field,
  inputClass,
  buttonClass,
  secondaryButtonClass,
} from '@/components/Shell';
import { RoleBadge } from '@/components/Nav';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Quản trị · RealTime Clipboard' };

const selectClass =
  'rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-500';

export default async function AdminPage() {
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

  const { users = [], environments = [], ok, error } = data;

  return (
    <Shell user={data.currentUser} currentPath="/admin">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Quản trị</h1>
          <p className="mt-1 text-sm text-slate-400">
            Quản lý tài khoản, vai trò và chủ sở hữu môi trường.
          </p>
        </div>

        <Alert tone="success">{ok}</Alert>
        <Alert tone="error">{error}</Alert>

        <Card
          title="Lưu trữ"
          description="Cấu hình bằng biến môi trường; khởi động lại server sau khi thay đổi."
        >
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
              <dt className="text-xs text-slate-500">Cơ sở dữ liệu</dt>
              <dd className="mt-1 text-slate-200">
                {data.storage?.auth?.mode === 'mongodb'
                  ? `MongoDB · ${data.storage.auth.database || 'realtime_clipboard'}`
                  : 'Tệp JSON cục bộ'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
              <dt className="text-xs text-slate-500">Lưu tệp S3</dt>
              <dd className="mt-1 text-slate-200">
                {data.storage?.files?.enabled
                  ? `Đã bật · ${data.storage.files.bucket}`
                  : 'Chưa cấu hình (dùng ổ đĩa cục bộ)'}
              </dd>
            </div>
          </dl>
        </Card>

        <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          <Card title="Tạo người dùng" description="Mật khẩu tối thiểu 8 ký tự.">
            <form action="/admin/users" method="post" className="space-y-4">
              <Field label="Tên đăng nhập" htmlFor="new-username">
                <input
                  id="new-username"
                  name="username"
                  className={inputClass}
                  pattern="[a-zA-Z0-9._\-]{3,32}"
                  required
                />
              </Field>
              <Field label="Tên hiển thị" htmlFor="new-displayName">
                <input id="new-displayName" name="displayName" className={inputClass} />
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

          <Card title={`Người dùng (${users.length})`}>
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[620px] border-separate border-spacing-y-2 px-2 text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-2 pb-2 font-medium">Tài khoản</th>
                    <th className="px-2 pb-2 font-medium">Vai trò</th>
                    <th className="px-2 pb-2 font-medium">Trạng thái</th>
                    <th className="px-2 pb-2 font-medium">Đổi mật khẩu</th>
                    <th className="px-2 pb-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id} className="align-top">
                      <td className="rounded-l-lg border-y border-l border-slate-800 bg-slate-900/40 px-2 py-3">
                        <p className="font-mono text-xs text-slate-200">{user.username}</p>
                        <p className="text-xs text-slate-500">{user.displayName || '—'}</p>
                        <p className="mt-1 text-[11px] text-slate-600">
                          {user.lastLoginAt
                            ? `Đăng nhập: ${new Date(user.lastLoginAt).toLocaleDateString('vi-VN')}`
                            : 'Chưa đăng nhập'}
                        </p>
                      </td>
                      <td className="border-y border-slate-800 bg-slate-900/40 px-2 py-3">
                        <form
                          action={`/admin/users/${user.id}/role`}
                          method="post"
                          className="flex items-center gap-1.5"
                        >
                          <select name="role" defaultValue={user.role} className={selectClass}>
                            <option value="member">Thành viên</option>
                            <option value="admin">Quản trị</option>
                          </select>
                          <button type="submit" className={`${secondaryButtonClass} px-2 py-1 text-xs`}>
                            Lưu
                          </button>
                        </form>
                      </td>
                      <td className="border-y border-slate-800 bg-slate-900/40 px-2 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            user.disabled
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {user.disabled ? 'Đã khóa' : 'Hoạt động'}
                        </span>
                        <form
                          action={`/admin/users/${user.id}/status`}
                          method="post"
                          className="mt-2"
                        >
                          <input type="hidden" name="disabled" value={user.disabled ? 'false' : 'true'} />
                          <button
                            type="submit"
                            className="text-[11px] font-medium text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
                          >
                            {user.disabled ? 'Mở khóa' : 'Khóa'}
                          </button>
                        </form>
                      </td>
                      <td className="border-y border-slate-800 bg-slate-900/40 px-2 py-3">
                        <form
                          action={`/admin/users/${user.id}/password`}
                          method="post"
                          className="flex items-center gap-1.5"
                        >
                          <input
                            name="password"
                            type="password"
                            placeholder="Mật khẩu mới"
                            minLength={8}
                            className={`${selectClass} w-32`}
                            autoComplete="new-password"
                            required
                          />
                          <button type="submit" className={`${secondaryButtonClass} px-2 py-1 text-xs`}>
                            Đặt
                          </button>
                        </form>
                      </td>
                      <td className="rounded-r-lg border-y border-r border-slate-800 bg-slate-900/40 px-2 py-3 text-right">
                        <form action={`/admin/users/${user.id}/delete`} method="post">
                          <button
                            type="submit"
                            className="text-[11px] font-medium text-rose-400 underline-offset-2 hover:text-rose-300 hover:underline"
                          >
                            Xóa
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <Card title={`Môi trường (${environments.length})`}>
          {environments.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có môi trường nào.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3 font-medium">Môi trường</th>
                    <th className="px-3 py-2 font-medium">Chủ sở hữu</th>
                    <th className="px-3 py-2 font-medium">Thành viên</th>
                    <th className="px-3 py-2 font-medium">Liên kết</th>
                    <th className="px-3 py-2 font-medium">Gán chủ sở hữu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {environments.map((env) => (
                    <tr key={env.name}>
                      <td className="py-3 pr-3">
                        <Link
                          href={`/${encodeURIComponent(env.name)}`}
                          className="font-mono text-xs text-blue-400 hover:text-blue-300"
                        >
                          /{env.name}
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-slate-300">{env.ownerName || '—'}</td>
                      <td className="px-3 py-3 text-slate-400">{env.memberCount}</td>
                      <td className="px-3 py-3 text-slate-400">{env.shareCount}</td>
                      <td className="px-3 py-3">
                        <form
                          action={`/admin/environments/${encodeURIComponent(env.name)}/owner`}
                          method="post"
                          className="flex items-center gap-1.5"
                        >
                          <select name="ownerId" defaultValue={env.ownerId || ''} className={selectClass}>
                            <option value="">— Không —</option>
                            {users.map((user) => (
                              <option key={user.id} value={user.id}>
                                {user.username}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className={`${secondaryButtonClass} px-2 py-1 text-xs`}>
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
      </div>
    </Shell>
  );
}
