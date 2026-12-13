'use client';

import { useState } from 'react';

async function copyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path for browsers that block the API.
    }
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function CopyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export default function CopyButton({ value, label = 'Sao chép', iconOnly = false }) {
  const [status, setStatus] = useState('idle');

  async function copy() {
    const ok = await copyText(value);
    setStatus(ok ? 'copied' : 'error');
    setTimeout(() => setStatus('idle'), 2000);
  }

  const title =
    status === 'copied' ? 'Đã sao chép' : status === 'error' ? 'Không sao chép được' : label;

  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={copy}
        title={title}
        aria-label={label}
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${
          status === 'copied'
            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
            : status === 'error'
              ? 'border-rose-500/50 bg-rose-500/10 text-rose-300'
              : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:border-slate-600 hover:text-white'
        }`}
      >
        {status === 'copied' ? <CheckIcon /> : <CopyIcon />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="rounded-md border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800"
    >
      {status === 'copied' ? 'Đã chép' : status === 'error' ? 'Không chép được' : label}
    </button>
  );
}
