import Link from 'next/link';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';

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
    <header className="app-header sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur">
      <div
        className={`mx-auto flex h-14 w-full items-center gap-3 px-4 sm:px-6 ${
          workspace ? 'max-w-none' : 'max-w-6xl'
        }`}
      >
        <a
          href="/"
          className={`nav-brand flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight ${
            workspace ? 'workspace-brand' : ''
          }`}
        >
          <BrandMark className="h-8 w-8" />
          <span className="nav-brand-text inline">AnySync</span>
        </a>

        {workspace && (
          <div className="header-workspace-chip min-w-0 items-center gap-2">
            <span className="header-workspace-label hidden text-[10px] font-semibold uppercase tracking-wider text-slate-500 xl:inline">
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

        <div className="ml-auto flex min-w-0 items-center gap-2 text-sm lg:gap-5 xl:gap-6">
          <ThemeToggle />
          {actions}
          {user ? (
            <>
              <a
                href="/"
                aria-current={currentPath === '/' ? 'page' : undefined}
                className={`hidden h-9 items-center rounded-lg border px-2.5 text-xs font-semibold transition lg:inline-flex ${
                  currentPath === '/'
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-100'
                    : 'border-slate-700/80 bg-slate-900/60 text-slate-200 hover:border-slate-600 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Trang chủ
              </a>
              <Link
                href="/links"
                aria-current={currentPath.startsWith('/links') ? 'page' : undefined}
                className={`hidden h-9 items-center rounded-lg border px-2.5 text-xs font-semibold transition lg:inline-flex ${
                  currentPath.startsWith('/links')
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-100'
                    : 'border-slate-700/80 bg-slate-900/60 text-slate-200 hover:border-slate-600 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Liên kết
              </Link>
              {user.role === 'admin' && (
                <Link
                  href="/admin"
                  aria-current={currentPath.startsWith('/admin') ? 'page' : undefined}
                  className={`hidden h-9 items-center rounded-lg border px-2.5 text-xs font-semibold transition lg:inline-flex ${
                    currentPath.startsWith('/admin')
                      ? 'border-blue-500/40 bg-blue-500/15 text-blue-100'
                      : 'border-slate-700/80 bg-slate-900/60 text-slate-200 hover:border-slate-600 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  Quản trị
                </Link>
              )}
              <Link
                href="/account"
                className="flex h-9 max-w-[180px] items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/60 px-2 text-xs font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
                title={user.displayName || user.username}
              >
                <span className="grid h-5 w-5 place-items-center rounded-full bg-slate-700 text-[10px] font-bold uppercase text-slate-100">
                  {(user.displayName || user.username || '?').slice(0, 1)}
                </span>
                <span className="hidden truncate sm:inline">{user.displayName || user.username}</span>
              </Link>
              <form action="/logout" method="post">
                <button
                  type="submit"
                  className="inline-flex h-9 items-center rounded-lg border border-slate-700 bg-slate-900/60 px-2.5 text-xs font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
                >
                  Đăng xuất
                </button>
              </form>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              Đăng nhập
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
