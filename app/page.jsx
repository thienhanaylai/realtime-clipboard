import Link from 'next/link';
import { apiJson } from '@/lib/api';
import ClipboardShell from '@/components/ClipboardShell';
import JoinLanding from '@/components/JoinLanding';
import Shell, { Card, buttonClass, secondaryButtonClass } from '@/components/Shell';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'AnySync' };

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function MiniStat({ label, value, hint }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 shadow-lg shadow-slate-950/20">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export default async function HomePage({ searchParams }) {
  const session = await apiJson('/api/session', { authEnabled: true, user: null });

  // Visitors without an account land on the share-link entry page first;
  // signing in stays available below it.
  if (session.authEnabled !== false && !session.user) {
    return <JoinLanding registrationOpen={Boolean(session.registrationOpen)} />;
  }

  const { tab } = await searchParams;

  // AUTH_ENABLED=false keeps the old single shared clipboard on the homepage.
  if (!session.user) {
    const context = await apiJson('/api/context?environment=default', null);
    return (
      <ClipboardShell
        context={context}
        authEnabled={session.authEnabled !== false}
        initialTab={tab || 'main'}
      />
    );
  }

  const home = await apiJson('/api/home', {
    boards: [],
    totalBoards: 0,
    ownedBoards: 0,
    links: { total: 0, active: 0 },
  });
  const user = session.user;
  const displayName = user.displayName || user.username || 'bạn';

  return (
    <Shell user={user} currentPath="/">
      <section className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/60 p-5 shadow-2xl shadow-slate-950/30 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-blue-400">
              AnySync
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Xin chào, {displayName}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
              Mở lại các bảng gần đây hoặc tạo một bảng mới để bắt đầu chia sẻ nội dung.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form action="/boards" method="post">
              <button type="submit" className={buttonClass}>
                <span aria-hidden="true">+</span>
                Tạo bảng mới
              </button>
            </form>
            <Link href="/links" className={secondaryButtonClass}>
              Liên kết của tôi
            </Link>
            {user.role === 'admin' && (
              <Link href="/admin" className={secondaryButtonClass}>
                Quản trị
              </Link>
            )}
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <MiniStat label="Bảng có thể mở" value={home.totalBoards} hint="Bạn sở hữu hoặc được chia sẻ" />
          <MiniStat label="Bảng bạn sở hữu" value={home.ownedBoards} />
          <MiniStat
            label="Liên kết đang hoạt động"
            value={home.links?.active ?? 0}
            hint={`${home.links?.total ?? 0} liên kết đã tạo`}
          />
        </div>
      </section>

      <Card
        title="Bảng gần đây"
        description="Các bảng bạn sở hữu hoặc được chia sẻ quyền truy cập."
        className="mt-6"
        actions={
          <Link href="/links" className="text-sm font-medium text-blue-300 hover:text-blue-200">
            Xem liên kết đã tạo
          </Link>
        }
      >
        {home.boards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-200">Chưa có bảng nào</p>
            <p className="mt-1 text-sm text-slate-400">
              Tạo bảng mới để bắt đầu lưu nội dung và chia sẻ liên kết.
            </p>
            <form action="/boards" method="post" className="mt-4">
              <button type="submit" className={buttonClass}>
                Tạo bảng đầu tiên
              </button>
            </form>
          </div>
        ) : (
          <ul className="space-y-2" aria-label="Danh sách bảng gần đây">
            {home.boards.map((board) => (
              <li key={board.name}>
              <Link
                href={board.path}
                className="group flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4 transition hover:border-blue-500/50 hover:bg-slate-900 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-all font-mono text-sm font-semibold text-white">
                      {board.name === 'default' ? 'Bảng mặc định' : board.name}
                    </span>
                    {board.role === 'owner' ? (
                      <span className="rounded-full border border-blue-500/40 bg-blue-500/10 px-2.5 py-0.5 text-xs font-semibold text-blue-300">Bảng của bạn</span>
                    ) : (
                      <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                        {board.role === 'admin' ? 'Bảng của người khác · Quản trị' : board.role === 'editor' ? 'Được chia sẻ · Chỉnh sửa' : 'Được chia sẻ · Chỉ xem'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-400">
                    {board.role === 'owner' ? 'Bạn là chủ sở hữu' : `Chủ sở hữu: ${board.ownerName}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 sm:justify-end">
                  <span>{board.memberCount} thành viên</span>
                  <span aria-hidden="true">·</span>
                  <span>{board.shareCount} liên kết</span>
                  <span aria-hidden="true">·</span>
                  <span>{board.shareVisits || 0} lượt truy cập link</span>
                  <span aria-hidden="true">·</span>
                  <span>Tạo {formatDate(board.createdAt)}</span>
                  <span aria-hidden="true" className="ml-1 text-blue-300">→</span>
                </div>
              </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Shell>
  );
}
