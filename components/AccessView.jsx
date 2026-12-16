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
import CopyButton from '@/components/CopyButton';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Chia sẻ môi trường · AnySync' };

function shareStatus(share) {
  if (share.disabled) return { label: 'Đã thu hồi', tone: 'text-rose-300 bg-rose-500/10' };
  if (share.expired) return { label: 'Hết hạn', tone: 'text-amber-300 bg-amber-500/10' };
  if (share.exhausted) return { label: 'Hết lượt', tone: 'text-amber-300 bg-amber-500/10' };
  return { label: 'Hoạt động', tone: 'text-emerald-300 bg-emerald-500/10' };
}

export default async function AccessView({ environment }) {
  const data = await apiJson(`/api/access/${encodeURIComponent(environment)}`, null);

  if (!data) {
    return (
      <Shell narrow>
        <Card title="Không đủ quyền" description="Chỉ chủ sở hữu môi trường hoặc quản trị viên mới quản lý được chia sẻ.">
          <Link href={`/${encodeURIComponent(environment)}`} className={buttonClass}>
            Quay lại môi trường
          </Link>
        </Card>
      </Shell>
    );
  }

  const {
    environmentName,
    environmentPath,
    owner,
    members = [],
    shares = [],
    ok,
    error,
    authenticated = true,
    guestMB = 50,
    canChooseRole = false,
  } = data;

  return (
    <Shell user={data.currentUser} currentPath={`/${environmentName}/access`}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">Chia sẻ môi trường</p>
            <h1 className="mt-1 font-mono text-2xl font-bold text-white">/{environmentName}</h1>
          </div>
          <Link href={environmentPath} className={`${secondaryButtonClass} ml-auto`}>
            Mở môi trường
          </Link>
        </div>

        <Alert tone="success">{ok}</Alert>
        <Alert tone="error">{error}</Alert>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Thành viên" description="Cấp quyền trực tiếp cho tài khoản đã tồn tại.">
            <div className="mb-5 flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-sm">
              <span className="text-slate-500">Chủ sở hữu:</span>
              {owner ? (
                <>
                  <span className="font-medium text-slate-200">{owner.displayName}</span>
                  <span className="font-mono text-xs text-slate-500">@{owner.username}</span>
                  <span className="ml-auto">
                    <RoleBadge role="owner" />
                  </span>
                </>
              ) : (
                <span className="text-slate-400">Chưa có</span>
              )}
            </div>

            <form action={`${environmentPath}/access/members`} method="post" className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
              {authenticated ? (
                <>
              <Field label="Tên đăng nhập" htmlFor="member-username">
                <input
                  id="member-username"
                  name="username"
                  className={inputClass}
                  placeholder="vd: an.nguyen"
                  required
                />
              </Field>
              <Field label="Quyền" htmlFor="member-role">
                <select id="member-role" name="role" className={inputClass} defaultValue="viewer">
                  <option value="viewer">Chỉ xem</option>
                  <option value="editor">Chỉnh sửa</option>
                </select>
              </Field>
              <div className="flex items-end">
                <button type="submit" className={`${buttonClass} w-full sm:w-auto`}>
                  Thêm
                </button>
              </div>
                </>
              ) : (
                <p className="sm:col-span-3 text-sm text-slate-400">
                  Bảng tạm dùng ngay không thêm thành viên bằng tài khoản. Hãy chia sẻ bằng liên kết
                  bên cạnh.
                </p>
              )}
            </form>

            <div className="mt-5 divide-y divide-slate-800">
              {members.length === 0 ? (
                <p className="py-3 text-sm text-slate-400">Chưa có thành viên nào.</p>
              ) : (
                members.map((member) => (
                  <div key={member.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-200">{member.displayName}</p>
                      <p className="font-mono text-[11px] text-slate-500">@{member.username}</p>
                    </div>
                    <RoleBadge role={member.role} />
                    <form
                      action={`${environmentPath}/access/members/${member.id}/delete`}
                      method="post"
                      className="ml-auto"
                    >
                      <button
                        type="submit"
                        className="text-[11px] font-medium text-rose-400 hover:text-rose-300"
                      >
                        Thu hồi
                      </button>
                    </form>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card
            title="Tạo liên kết chia sẻ"
            description="Người nhận không cần tài khoản. Có thể đặt mật khẩu, thời hạn và số lượt."
          >
            <form action={`${environmentPath}/access/shares`} method="post" className="space-y-4">
              <Field label="Nhãn (tuỳ chọn)" htmlFor="share-label">
                <input id="share-label" name="label" className={inputClass} maxLength={80} placeholder="vd: Nhóm thiết kế" />
              </Field>
              <Field label="Đuôi liên kết (tuỳ chọn)" htmlFor="share-slug">
                <div className="flex items-center rounded-lg border border-slate-700 bg-slate-950/60 pl-3 focus-within:border-blue-500">
                  <span className="text-xs text-slate-500">/</span>
                  <input
                    id="share-slug"
                    name="slug"
                    className="w-full bg-transparent px-2 py-2 text-sm text-slate-100 outline-none"
                    maxLength={48}
                    pattern="[A-Za-z0-9 _-]*"
                    placeholder="vd: nhom-thiet-ke"
                  />
                </div>
                <span className="mt-1 block text-[11px] text-slate-500">
                  Chữ, số và dấu gạch ngang (3–48 ký tự). Để trống để tạo mã ngẫu nhiên 6 ký tự.
                </span>
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Quyền" htmlFor="share-role">
                  {canChooseRole ? (
                    <select id="share-role" name="role" className={inputClass} defaultValue="viewer">
                      <option value="viewer">Chỉ xem</option>
                      <option value="editor">Chỉnh sửa</option>
                    </select>
                  ) : (
                    <>
                      <input type="hidden" name="role" value="viewer" />
                      <div className={`${inputClass} text-slate-400`}>Chỉ xem</div>
                      <span className="mt-1 block text-[11px] text-slate-500">
                        {authenticated
                          ? 'Chỉ chủ sở hữu mới đổi được quyền của liên kết.'
                          : 'Bảng tạm dùng ngay chỉ tạo được liên kết chỉ xem.'}
                      </span>
                    </>
                  )}
                </Field>
                <Field label="Hết hạn (ngày)" htmlFor="share-days">
                  <input
                    id="share-days"
                    name="expiresInDays"
                    type="number"
                    min="0"
                    max="3650"
                    className={inputClass}
                    defaultValue="0"
                  />
                </Field>
                <Field label="Số lượt tối đa" htmlFor="share-uses">
                  <input
                    id="share-uses"
                    name="maxUses"
                    type="number"
                    min="0"
                    max="100000"
                    className={inputClass}
                    defaultValue="0"
                  />
                </Field>
              </div>
              <Field label="Hoặc chọn thời điểm hết hạn" htmlFor="share-expires-at">
                <input
                  id="share-expires-at"
                  name="expiresAt"
                  type="datetime-local"
                  className={inputClass}
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  Nếu nhập, thời điểm này được dùng thay cho số ngày ở trên.
                </span>
              </Field>
              <Field label="Mật khẩu (tuỳ chọn)" htmlFor="share-password">
                <input
                  id="share-password"
                  name="password"
                  type="password"
                  className={inputClass}
                  minLength={4}
                  autoComplete="new-password"
                  placeholder="Để trống nếu không cần"
                />
              </Field>
              {canChooseRole && (
                <label className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-sm text-slate-300">
                  <input
                    type="checkbox"
                    name="allowUpload"
                    value="1"
                    className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900"
                  />
                  <span>
                    Cho phép người nhận tải tệp lên
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      Khách được tải tối đa {guestMB} MiB mỗi tệp.
                    </span>
                  </span>
                </label>
              )}
              <button type="submit" className={`${buttonClass} w-full`}>
                Tạo liên kết
              </button>
            </form>
          </Card>
        </div>

        <Card title={`Liên kết chia sẻ (${shares.length})`}>
          {shares.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có liên kết nào.</p>
          ) : (
            <div className="space-y-3">
              {shares.map((share) => {
                const status = shareStatus(share);
                return (
                  <div
                    key={share.id}
                    className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/40 p-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <RoleBadge role={share.role} />
                        {share.allowUpload && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                            Nhận tệp
                          </span>
                        )}
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}>
                          {status.label}
                        </span>
                        <span className="text-xs text-slate-400">
                          {share.uses || 0}
                          {share.maxUses ? `/${share.maxUses}` : ''} lượt truy cập
                        </span>
                        {share.expiresAt && (
                          <span className="text-xs text-slate-500">
                            đến {new Date(share.expiresAt).toLocaleDateString('vi-VN')}
                          </span>
                        )}
                        {share.label && <span className="text-xs text-slate-400">“{share.label}”</span>}
                      </div>
                      <p className="mt-2 truncate font-mono text-[11px] text-slate-400">{share.url}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <CopyButton value={share.url} />
                      <form action={`${environmentPath}/access/shares/${share.id}/delete`} method="post">
                        <button
                          type="submit"
                          className="text-[11px] font-medium text-rose-400 hover:text-rose-300"
                        >
                          Thu hồi
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </Shell>
  );
}
