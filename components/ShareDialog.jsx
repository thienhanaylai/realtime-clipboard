'use client';

import { useEffect, useState } from 'react';
import CopyButton from './CopyButton';

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2.5 text-base text-slate-100 outline-none transition focus:border-blue-500 sm:text-sm';

export default function ShareDialog({
  environmentPath = '',
  canEdit = false,
  canManage = false,
  currentUser = null,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState('');
  const [role, setRole] = useState('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdUrl, setCreatedUrl] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function openDialog() {
    setSlug('');
    setRole('viewer');
    setError('');
    setCreatedUrl('');
    setBusy(false);
    setOpen(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${environmentPath}/share-links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          slug,
          role: currentUser && canEdit ? role : 'viewer',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Không tạo được liên kết chia sẻ.');
      } else {
        setCreatedUrl(data.url);
      }
    } catch {
      setError('Không kết nối được máy chủ, hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const triggerClass = compact ? 'mobile-icon-btn' : 'env-switch-btn';

  return (
    <>
      <button
        type="button"
        className={triggerClass}
        onClick={openDialog}
        title="Tạo liên kết chia sẻ"
        aria-label="Tạo liên kết chia sẻ"
      >
        <i className="fas fa-share-nodes" />
        {!compact && <span className="env-switch-text">Share</span>}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/75 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-dialog-title"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-700 bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-slate-100 shadow-2xl sm:rounded-2xl sm:pb-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="share-dialog-title" className="text-base font-semibold">
                  Chia sẻ môi trường này
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Người nhận không cần tài khoản. Ai có liên kết đều có thể mở môi trường.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-1 text-lg leading-none text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
                aria-label="Đóng"
              >
                ×
              </button>
            </div>

            {createdUrl ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <p className="text-xs font-semibold text-emerald-300">Đã tạo liên kết</p>
                  <p className="mt-2 break-all font-mono text-[11px] text-slate-200">{createdUrl}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <CopyButton value={createdUrl} label="Sao chép liên kết" />
                  <a
                    href={createdUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800"
                  >
                    Mở thử
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatedUrl('');
                      setSlug('');
                      setError('');
                    }}
                    className="rounded-md border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800"
                  >
                    Tạo liên kết khác
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-4 space-y-4">
                {error && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                <label className="block text-xs font-medium text-slate-300">
                  Đuôi liên kết (tuỳ chọn)
                  <div className="mt-1 flex items-center rounded-lg border border-slate-700 bg-slate-950/70 pl-3 focus-within:border-blue-500">
                    <span className="text-xs text-slate-500">/s/</span>
                    <input
                      value={slug}
                      onChange={(event) => setSlug(event.target.value)}
                      maxLength={48}
                      pattern="[A-Za-z0-9 _-]*"
                      placeholder="vd: nhom-cua-toi"
                      className="w-full bg-transparent px-2 py-2.5 text-base text-slate-100 outline-none sm:text-sm"
                    />
                  </div>
                  <span className="mt-1 block text-[11px] font-normal text-slate-500">
                    Chỉ chữ, số và dấu gạch ngang (3–48 ký tự). Để trống để dùng mã ngẫu nhiên.
                  </span>
                </label>

                {currentUser ? (
                  <label className="block text-xs font-medium text-slate-300">
                    Quyền của liên kết
                    <select
                      value={role}
                      onChange={(event) => setRole(event.target.value)}
                      className={inputClass}
                    >
                      <option value="viewer">Chỉ xem</option>
                      <option value="editor" disabled={!canEdit}>
                        Chỉnh sửa
                      </option>
                    </select>
                    {!canEdit && (
                      <span className="mt-1 block text-[11px] font-normal text-slate-500">
                        Bạn chỉ có quyền xem nên chỉ tạo được liên kết chỉ xem.
                      </span>
                    )}
                  </label>
                ) : (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    Bạn chưa đăng nhập, liên kết tạo ra mặc định chỉ có quyền xem.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-blue-600 px-3 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60 sm:py-2"
                >
                  {busy ? 'Đang tạo…' : 'Tạo liên kết'}
                </button>

                {canManage && (
                  <a
                    href={`${environmentPath}/access`}
                    className="block text-center text-[11px] text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
                  >
                    Quản lý thành viên, mật khẩu và thời hạn
                  </a>
                )}
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
