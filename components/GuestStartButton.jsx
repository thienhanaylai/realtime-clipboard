'use client';

import { useState } from 'react';

const GUEST_STORAGE_KEY = 'rtc.guest.workspaces';

function rememberWorkspace(entry) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(GUEST_STORAGE_KEY) || '[]');
    const list = Array.isArray(parsed) ? parsed : [];
    const next = [
      entry,
      ...list.filter((item) => item && item.environment !== entry.environment),
    ].slice(0, 8);
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode or full storage: the guest cookie still opens the workspace.
  }
}

export default function GuestStartButton({ className = '' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/guest/workspace', {
        method: 'POST',
        headers: { accept: 'application/json' },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.path) {
        throw new Error(data.error || 'Không tạo được bảng tạm. Vui lòng thử lại.');
      }
      rememberWorkspace({
        environment: data.environment,
        token: data.token,
        createdAt: new Date().toISOString(),
      });
      window.location.assign(data.path);
    } catch (err) {
      setError(err.message || 'Không tạo được bảng tạm. Vui lòng thử lại.');
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={start}
        disabled={busy}
        className={className}
      >
        <i
          className={`${busy ? 'fas fa-spinner fa-spin' : 'fas fa-bolt'} text-xs text-emerald-400`}
          aria-hidden="true"
        />
        {busy ? 'Đang tạo bảng tạm…' : 'Dùng ngay không cần đăng nhập'}
      </button>
      {error && (
        <p className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}
    </div>
  );
}
