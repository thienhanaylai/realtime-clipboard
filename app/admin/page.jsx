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

export const metadata = { title: 'Quản trị · AnySync' };

const selectClass =
  'rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-500';

const smallLink =
  'text-[11px] font-medium text-blue-400 underline-offset-2 hover:text-blue-300 hover:underline';

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 px-4 py-3">
      <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-white">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

function shareStatus(share) {
  if (share.disabled) return { label: 'Đã thu hồi', tone: 'bg-rose-500/15 text-rose-300' };
  if (share.expired) return { label: 'Hết hạn', tone: 'bg-amber-500/15 text-amber-300' };
  if (share.exhausted) return { label: 'Hết lượt', tone: 'bg-amber-500/15 text-amber-300' };
  return { label: 'Hoạt động', tone: 'bg-emerald-500/15 text-emerald-300' };
}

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

  return (
    <Shell user={data.currentUser} currentPath="/admin">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Quản trị hệ thống</h1>
          <p className="mt-1 text-sm text-slate-400">
            Tài khoản, liên kết chia sẻ, môi trường và cấu hình lưu trữ trong một trang.
          </p>
        </div>

        <Alert tone="success">{ok}</Alert>
        <Alert tone="error">{error}</Alert>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Tài khoản" value={stats.users ?? users.length} hint={`${stats.admins ?? 0} quản trị`} />
          <Stat label="Môi trường" value={stats.environments ?? environments.length} hint={`${stats.guestEnvironments ?? 0} khách`} />
          <Stat label="Liên kết" value={stats.shares ?? shares.length} hint={`${stats.activeShares ?? 0} đang hoạt động`} />
          <Stat label="Đã khóa" value={stats.disabledUsers ?? 0} hint="tài khoản" />
          <Stat label="Máy chủ" value={`${system.memoryMb ?? 0} MB`} hint={`Node ${system.node || ''}`} />
        </div>

        <Card title="Liên kết chia sẻ" description="Tất cả liên kết do tài khoản và khách tạo, có thể thu hồi ngay.">
          {shares.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có liên kết chia sẻ nào.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3 font-medium">Liên kết</th>
                    <th className="px-3 py-2 font-medium">Môi trường</th>
                    <th className="px-3 py-2 font-medium">Người tạo</th>
                    <th className="px-3 py-2 font-medium">Quyền</th>
                    <th className="px-3 py-2 font-medium">Hết hạn</th>
                    <th className="px-3 py-2 font-medium">Lượt dùng</th>
                    <th className="px-3 py-2 font-medium">Trạng thái</th>
                    <th className="px-3 py-2 font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {shares.map((share) => {
                    const status = shareStatus(share);
                    return (
                      <tr key={`${share.environment}-${share.id}`}>
                        <td className="max-w-[220px] py-3 pr-3">
                          <a
                            href={share.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate font-mono text-[11px] text-blue-400 hover:text-blue-300"
                            title={share.url}
                          >
                            /s/{share.slug || share.token}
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
                          {share.expiresAt
                            ? new Date(share.expiresAt).toLocaleString('vi-VN')
                            : 'Không'}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-400">
                          {share.uses || 0}
                          {share.maxUses ? ` / ${share.maxUses}` : ''}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <form
                            action={`/admin/shares/${encodeURIComponent(share.environment)}/${encodeURIComponent(share.id)}/delete`}
                            method="post"
                          >
                            <button type="submit" className="text-[11px] font-medium text-rose-400 hover:text-rose-300">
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
              <table className="w-full min-w-[720px] border-separate border-spacing-y-2 px-2 text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-2 pb-2 font-medium">Tài khoản</th>
                    <th className="px-2 pb-2 font-medium">Sở hữu</th>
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
                      <td className="border-y border-slate-800 bg-slate-900/40 px-2 py-3 text-[11px] text-slate-400">
                        <p>{user.ownedEnvironmentCount} môi trường</p>
                        <p>{user.shareCount} liên kết</p>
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
              <table className="w-full min-w-[720px] text-sm">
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

        <div id="storage" className="scroll-mt-24" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Card
            title="Cấu hình cơ sở dữ liệu"
            description="Lưu vào .env; cần khởi động lại server để áp dụng."
          >
            <div className="mb-4 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-400">
              Trạng thái:{' '}
              <span className="font-medium text-slate-200">
                {data.storage?.auth?.mode === 'mongodb'
                  ? `MongoDB · ${data.storage.auth.database || mongo.dbName}`
                  : 'Tệp JSON cục bộ'}
              </span>
            </div>
            <form action="/admin/storage" method="post" className="space-y-4">
              <input type="hidden" name="form" value="mongo" />
              <Field label="Chuỗi kết nối MongoDB" htmlFor="mongoUri">
                <input
                  id="mongoUri"
                  name="mongoUri"
                  className={inputClass}
                  placeholder={mongo.uri || 'mongodb://127.0.0.1:27017'}
                  autoComplete="off"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Để trống để giữ nguyên. Định dạng: mongodb://user:pass@host:27017
                </p>
              </Field>
              <Field label="Tên database" htmlFor="mongoDb">
                <input
                  id="mongoDb"
                  name="mongoDb"
                  className={inputClass}
                  defaultValue={mongo.dbName || 'realtime_clipboard'}
                />
              </Field>
              <label className="flex items-center gap-2 text-xs text-slate-400">
                <input type="checkbox" name="disableMongo" value="1" className="h-4 w-4" />
                Tắt MongoDB, quay lại lưu bằng tệp JSON (sau khi khởi động lại)
              </label>
              <button type="submit" className={`${buttonClass} w-full`}>
                Lưu cấu hình database
              </button>
            </form>
          </Card>

          <Card title="Cấu hình S3" description="Áp dụng ngay, không cần khởi động lại.">
            <div className="mb-4 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-400">
              Trạng thái:{' '}
              <span className="font-medium text-slate-200">
                {data.storage?.files?.enabled
                  ? `Đã bật · ${data.storage.files.bucket}`
                  : 'Chưa bật (dùng ổ đĩa cục bộ)'}
              </span>
            </div>
            <form action="/admin/storage" method="post" className="space-y-3">
              <input type="hidden" name="form" value="s3" />
              <Field label="Endpoint" htmlFor="s3Endpoint">
                <input
                  id="s3Endpoint"
                  name="s3Endpoint"
                  className={inputClass}
                  defaultValue={s3.endpoint || ''}
                  placeholder="https://s3.amazonaws.com"
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Region" htmlFor="s3Region">
                  <input id="s3Region" name="s3Region" className={inputClass} defaultValue={s3.region || ''} />
                </Field>
                <Field label="Bucket" htmlFor="s3Bucket">
                  <input id="s3Bucket" name="s3Bucket" className={inputClass} defaultValue={s3.bucket || ''} />
                </Field>
              </div>
              <Field label="Access key ID" htmlFor="s3AccessKeyId">
                <input
                  id="s3AccessKeyId"
                  name="s3AccessKeyId"
                  className={inputClass}
                  placeholder={s3.accessKeyId || 'AKIA...'}
                  autoComplete="off"
                />
              </Field>
              <Field label="Secret access key" htmlFor="s3SecretAccessKey">
                <input
                  id="s3SecretAccessKey"
                  name="s3SecretAccessKey"
                  type="password"
                  className={inputClass}
                  placeholder={s3.hasSecret ? 'Đã cấu hình — để trống để giữ nguyên' : 'Nhập secret key'}
                  autoComplete="new-password"
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Tiền tố (prefix)" htmlFor="s3Prefix">
                  <input id="s3Prefix" name="s3Prefix" className={inputClass} defaultValue={s3.prefix || ''} />
                </Field>
                <label className="flex items-end gap-2 pb-2 text-xs text-slate-400">
                  <input
                    type="checkbox"
                    name="s3ForcePathStyle"
                    value="1"
                    defaultChecked={s3.forcePathStyle}
                    className="h-4 w-4"
                  />
                  Force path style (MinIO)
                </label>
              </div>
              <button type="submit" className={`${buttonClass} w-full`}>
                Lưu và áp dụng S3
              </button>
            </form>
            <form action="/admin/storage" method="post" className="mt-3">
              <input type="hidden" name="form" value="s3" />
              <input type="hidden" name="clearS3" value="1" />
              <button type="submit" className={`${secondaryButtonClass} w-full text-xs`}>
                Tắt S3 và quay lại ổ đĩa cục bộ
              </button>
            </form>
          </Card>
        </div>

        <Card title="Thông tin máy chủ">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
              <dt className="text-xs text-slate-500">Node.js</dt>
              <dd className="mt-1 font-mono text-slate-200">{system.node || '—'}</dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
              <dt className="text-xs text-slate-500">Thời gian chạy</dt>
              <dd className="mt-1 text-slate-200">
                {Math.floor((system.uptimeSeconds || 0) / 60)} phút
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
              <dt className="text-xs text-slate-500">Bộ nhớ (RSS)</dt>
              <dd className="mt-1 text-slate-200">{system.memoryMb || 0} MB</dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] text-slate-500">
            Cấu hình được ghi vào tệp <code className="text-slate-400">.env</code> với quyền hạn chế.
            Không chia sẻ tệp này ra ngoài.
          </p>
        </Card>
      </div>
    </Shell>
  );
}
