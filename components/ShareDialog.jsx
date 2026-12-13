'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import CopyButton from './CopyButton';

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2.5 text-base text-slate-100 outline-none transition focus:border-blue-500 sm:text-sm';

export default function ShareDialog({
  environmentPath = '',
  canEdit = false,
  canManage = false,
  currentUser = null,
  compact = false,
  header = false,
}) {
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState('');
  const [role, setRole] = useState('viewer');
  const [allowUpload, setAllowUpload] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdUrl, setCreatedUrl] = useState('');
  const [createdUpload, setCreatedUpload] = useState(false);
  const [createdExpiry, setCreatedExpiry] = useState('');
  const [mounted, setMounted] = useState(false);
  const canChooseRole = Boolean(currentUser) && canManage;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  function openDialog() {
    setSlug('');
    setRole('viewer');
    setAllowUpload(false);
    setExpiresAt('');
    setError('');
    setCreatedUrl('');
    setCreatedUpload(false);
    setCreatedExpiry('');
    setBusy(false);
    setOpen(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const mode = event.nativeEvent?.submitter?.value || 'share';
    const uploadOnly = mode === 'upload' && canChooseRole;
    const wantsUpload = canChooseRole && (uploadOnly || allowUpload);
    const effectiveRole = uploadOnly ? 'viewer' : canChooseRole ? role : 'viewer';
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${environmentPath}/share-links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          slug,
          role: effectiveRole,
          allowUpload: wantsUpload,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : '',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Không tạo được liên kết chia sẻ.');
      } else {
        setCreatedUrl(data.url);
        setCreatedUpload(Boolean(data.allowUpload));
        setCreatedExpiry(data.expiresAt || '');
      }
    } catch {
      setError('Không kết nối được máy chủ, hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const triggerClass = compact
    ? 'mobile-icon-btn'
    : header
      ? 'inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-lg shadow-blue-900/30 transition hover:bg-blue-500'
      : 'env-switch-btn';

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
        {!compact && (
          <span className={header ? 'header-action-label' : 'env-switch-text'}>Chia sẻ</span>
        )}
      </button>

      {open && mounted && createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-dialog-title"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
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
                  <p className="text-xs font-semibold text-emerald-300">
                    {createdUpload ? 'Đã tạo liên kết nhận tệp' : 'Đã tạo liên kết'}
                  </p>
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-slate-950/60 py-1.5 pl-3 pr-1.5">
                    <input
                      readOnly
                      value={createdUrl}
                      onFocus={(event) => event.target.select()}
                      spellCheck={false}
                      aria-label="Liên kết chia sẻ"
                      className="min-w-0 flex-1 truncate bg-transparent font-mono text-[11px] text-slate-200 outline-none"
                    />
                    <CopyButton value={createdUrl} iconOnly label="Sao chép liên kết" />
                  </div>
                  {createdExpiry && (
                    <p className="mt-2 text-[11px] text-slate-400">
                      Hết hạn: {new Date(createdExpiry).toLocaleString('vi-VN')}
                    </p>
                  )}
                  {createdUpload && (
                    <p className="mt-2 text-[11px] text-emerald-200/80">
                      Người nhận có thể xem và tải tệp lên. Khách chưa đăng nhập chỉ tải được tệp dưới
                      50MB.
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={createdUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800"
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
                    className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800"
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

                <label className="block text-xs font-medium text-slate-300">
                  Hết hạn (tuỳ chọn)
                  <input
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(event) => setExpiresAt(event.target.value)}
                    className={inputClass}
                  />
                  <span className="mt-1 block text-[11px] font-normal text-slate-500">
                    Để trống nếu muốn liên kết dùng mãi.
                  </span>
                </label>

                {canChooseRole ? (
                  <label className="block text-xs font-medium text-slate-300">
                    Quyền của liên kết
                    <select
                      value={role}
                      onChange={(event) => setRole(event.target.value)}
                      className={inputClass}
                    >
                      <option value="viewer">Chỉ xem</option>
                      <option value="editor">Chỉnh sửa</option>
                    </select>
                  </label>
                ) : (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {currentUser
                      ? 'Chỉ chủ sở hữu môi trường mới đổi được quyền của liên kết. Liên kết tạo ra chỉ có quyền xem.'
                      : 'Bạn chưa đăng nhập, liên kết tạo ra mặc định chỉ có quyền xem.'}
                  </div>
                )}

                {canChooseRole && (
                  <label className="flex items-start gap-2 rounded-lg border border-slate-700 bg-slate-950/50 px-3 py-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={allowUpload}
                      onChange={(event) => setAllowUpload(event.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900"
                    />
                    <span>
                      Cho phép người nhận tải tệp lên
                      <span className="mt-0.5 block text-[11px] text-slate-500">
                        Khách chưa đăng nhập chỉ tải được tệp dưới 50MB.
                      </span>
                    </span>
                  </label>
                )}

                {canChooseRole ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="submit"
                      value="share"
                      disabled={busy}
                      className="h-10 w-full rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {busy ? 'Đang tạo…' : 'Tạo liên kết'}
                    </button>
                    <button
                      type="submit"
                      value="upload"
                      disabled={busy}
                      className="h-10 w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Tạo link nhận tệp
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-10 w-full rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? 'Đang tạo…' : 'Tạo liên kết'}
                  </button>
                )}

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
        </div>,
        document.body,
      )}
    </>
  );
}
