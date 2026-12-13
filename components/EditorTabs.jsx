'use client';

import { useEffect, useState } from 'react';

export default function EditorTabs({
  initialTabs = [],
  initialTab = 'main',
  environmentPath = '',
  canEdit = false,
}) {
  const [tabs, setTabs] = useState(initialTabs);
  const [active, setActive] = useState(initialTab);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onTabs(event) {
      const next = event?.detail?.tabs;
      if (Array.isArray(next) && next.length > 0) {
        setTabs(next);
        setActive((current) =>
          next.some((tab) => tab.id === current) ? current : next[0].id
        );
      }
    }
    window.addEventListener('anySyncTabs', onTabs);
    return () => window.removeEventListener('anySyncTabs', onTabs);
  }, []);

  function switchTab(tabId) {
    if (!tabId || tabId === active) return;
    setActive(tabId);
    window.switchEditorTab?.(tabId);
  }

  function nextTabName() {
    const highestNumber = tabs.reduce((highest, tab) => {
      const match = /^Trang\s+(\d+)$/i.exec(tab.name || '');
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    return `Trang ${Math.max(highestNumber, tabs.length) + 1}`;
  }

  function notifyError(message) {
    if (typeof window.showNotification === 'function') {
      window.showNotification(message, 'error');
    } else {
      console.error(message);
    }
  }

  async function askForTabName(defaultValue) {
    if (typeof window.showPrompt !== 'function') return null;
    return window.showPrompt(
      'Đổi tên tab',
      defaultValue,
      'Tên mới sẽ hiển thị trên thanh tab của mọi người trong môi trường này.'
    );
  }

  async function confirmTabDelete(tab) {
    if (typeof window.showConfirm !== 'function') return false;
    return window.showConfirm(
      `Xoá tab "${tab.name}"? Nội dung trong tab sẽ bị xoá.`,
      'Xoá tab',
      'danger'
    );
  }

  async function createTab() {
    if (busy) return;
    const name = nextTabName();
    setBusy(true);
    try {
      const response = await fetch(`${environmentPath}/tabs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        notifyError(data.error || 'Không tạo được tab.');
        return;
      }
      const next = [...tabs, data.tab];
      setTabs(next);
      switchTab(data.tab.id);
    } finally {
      setBusy(false);
    }
  }

  async function renameTab(tab) {
    if (busy) return;
    const name = await askForTabName(tab.name);
    if (name === null || name.trim() === '' || name === tab.name) return;
    setBusy(true);
    try {
      const response = await fetch(`${environmentPath}/tabs/${encodeURIComponent(tab.id)}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        notifyError(data.error || 'Không đổi tên được tab.');
        return;
      }
      setTabs((current) => current.map((item) => (item.id === tab.id ? data.tab : item)));
    } finally {
      setBusy(false);
    }
  }

  async function deleteTab(tab) {
    if (busy) return;
    if (!(await confirmTabDelete(tab))) return;
    setBusy(true);
    try {
      const response = await fetch(`${environmentPath}/tabs/${encodeURIComponent(tab.id)}/delete`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        notifyError(data.error || 'Không xoá được tab.');
        return;
      }
      const next = data.tabs || tabs.filter((item) => item.id !== tab.id);
      setTabs(next);
      if (active === tab.id && next[0]) switchTab(next[0].id);
    } finally {
      setBusy(false);
    }
  }

  if (tabs.length === 0) return null;

  return (
    <div className="editor-tabs" role="tablist" aria-label="Các tab nội dung">
      <div className="editor-tabs-scroll">
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <div key={tab.id} className={`editor-tab ${isActive ? 'is-active' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                className="editor-tab-name"
                onClick={() => switchTab(tab.id)}
                title={tab.name}
              >
                {tab.name}
              </button>
              {canEdit && isActive && (
                <>
                  <button
                    type="button"
                    className="editor-tab-icon"
                    onClick={() => renameTab(tab)}
                    title="Đổi tên tab"
                    aria-label="Đổi tên tab"
                  >
                    <i className="fas fa-pen" />
                  </button>
                  <button
                    type="button"
                    className="editor-tab-icon danger"
                    onClick={() => deleteTab(tab)}
                    title="Xoá tab"
                    aria-label="Xoá tab"
                  >
                    <i className="fas fa-xmark" />
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {canEdit && (
        <button
          type="button"
          className="editor-tab-add"
          onClick={createTab}
          disabled={busy}
          title="Thêm tab"
        >
          <i className="fas fa-plus" />
          <span>Tab mới</span>
        </button>
      )}
    </div>
  );
}
