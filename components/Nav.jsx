import Link from 'next/link';

const roleLabels = {
  admin: 'Quản trị',
  owner: 'Chủ sở hữu',
  editor: 'Biên tập',
  viewer: 'Chỉ xem',
  member: 'Thành viên',
};

export function RoleBadge({ role }) {
  const colors = {
    admin: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
    owner: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
    editor: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
    viewer: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
    member: 'bg-slate-500/15 text-slate-300 ring-slate-500/30',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
        colors[role] || colors.member
      }`}
    >
      {roleLabels[role] || role}
    </span>
  );
}

export default function Nav({ user, currentPath = '', workspace = null, actions = null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur">
      <div
        className={`mx-auto flex h-14 w-full items-center gap-3 px-4 sm:px-6 ${
          workspace ? 'max-w-none' : 'max-w-6xl'
        }`}
      >
        <a href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 text-white shadow-lg shadow-blue-900/40">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
              <rect x="9" y="3" width="6" height="4" rx="1" />
              <path d="M9 12h6M9 16h4" />
            </svg>
          </span>
          <span className="inline">AnySync</span>
        </a>

        {workspace && (
          <div className="header-workspace-chip min-w-0 items-center gap-2 border-l border-slate-800 pl-3">
            <span className="header-workspace-label text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Workspace
            </span>
            <span
              className="max-w-[150px] truncate rounded-md bg-slate-900/80 px-2 py-1 font-mono text-xs text-slate-300 ring-1 ring-inset ring-slate-800 lg:max-w-[240px]"
              title={workspace.name}
            >
              {workspace.name}
            </span>
            {workspace.role && <RoleBadge role={workspace.role} />}
          </div>
        )}

        <div className="ml-auto flex min-w-0 items-center gap-2 text-sm">
          {actions}
          {user ? (
            <>
              <a
                href="/"
                className={`hidden rounded-md px-2 py-1 transition hover:bg-slate-800 sm:inline ${
                  currentPath === '/' ? 'text-white' : 'text-slate-300'
                }`}
              >
                Bảng tạm
              </a>
              {user.role === 'admin' && (
                <Link
                  href="/admin"
                  className={`rounded-md px-2 py-1.5 transition hover:bg-slate-800 ${
                    currentPath.startsWith('/admin') ? 'text-white' : 'text-slate-300'
                  }`}
                >
                  Quản trị
                </Link>
              )}
              <Link
                href="/account"
                className="flex max-w-[180px] items-center gap-2 rounded-md px-2 py-1.5 text-slate-300 transition hover:bg-slate-800"
                title={user.displayName || user.username}
              >
                <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-800 text-[11px] font-bold uppercase text-slate-300">
                  {(user.displayName || user.username || '?').slice(0, 1)}
                </span>
                <span className="hidden truncate sm:inline">{user.displayName || user.username}</span>
              </Link>
              <span className="hidden sm:inline-flex">
                <RoleBadge role={user.role} />
              </span>
              <form action="/logout" method="post">
                <button
                  type="submit"
                  className="rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800"
                >
                  Đăng xuất
                </button>
              </form>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              Đăng nhập
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
