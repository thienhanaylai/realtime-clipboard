import Nav from './Nav';

export default function Shell({ user, currentPath = '', narrow = false, children }) {
  return (
    <>
      <Nav user={user} currentPath={currentPath} />
      <main
        className={`mx-auto w-full px-4 py-8 sm:px-6 sm:py-10 ${
          narrow ? 'max-w-xl' : 'max-w-6xl'
        }`}
      >
        {children}
      </main>
    </>
  );
}

export function Alert({ tone = 'info', children }) {
  if (!children) return null;
  const tones = {
    error: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
    success: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
    warning: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
    info: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
  };
  return (
    <div className={`rounded-lg border px-3 py-2 text-sm ${tones[tone] || tones.info}`} role="alert">
      {children}
    </div>
  );
}

export function Field({ label, htmlFor, hint, children }) {
  return (
    <label className="block space-y-1.5" htmlFor={htmlFor}>
      <span className="text-sm font-medium text-slate-200">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2.5 text-base text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 sm:text-sm';

export const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60';

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800';

export function Card({
  id,
  title,
  description,
  children,
  className = '',
  actions = null,
}) {
  const hasHeader = Boolean(title || description || actions);

  return (
    <section
      id={id}
      className={`rounded-2xl border border-slate-800 bg-slate-900/60 p-5 shadow-xl shadow-slate-950/40 sm:p-6 ${className}`}
    >
      {hasHeader && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-lg font-semibold text-white">{title}</h2>}
            {description && <p className="mt-1 max-w-3xl text-sm text-slate-400">{description}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      )}
      {hasHeader ? <div className="mt-4">{children}</div> : children}
    </section>
  );
}
