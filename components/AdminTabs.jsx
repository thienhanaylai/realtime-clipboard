'use client';

import { createContext, useContext, useEffect, useState } from 'react';

const TabContext = createContext('overview');

export function AdminTabs({ sections, children }) {
  const [active, setActive] = useState('overview');

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.slice(1);
      const saved = sessionStorage.getItem('anysync-admin-tab');
      const candidate = hash === 'new-user' ? 'users' : hash || saved;
      setActive(sections.some(section => section.id === candidate) ? candidate : 'overview');
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [sections]);

  function select(id) {
    setActive(id);
    sessionStorage.setItem('anysync-admin-tab', id);
    history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
  }

  return (
    <TabContext.Provider value={active}>
      <nav aria-label="Mục quản trị" className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/40 p-1.5">
        {sections.map(section => (
          <button key={section.id} type="button" onClick={() => select(section.id)}
            aria-current={active === section.id ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 ${active === section.id ? 'bg-blue-600 text-white shadow-lg shadow-blue-950/30' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>
            {section.label}
            {section.count != null && <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${active === section.id ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'}`}>{section.count}</span>}
          </button>
        ))}
      </nav>
      {children}
    </TabContext.Provider>
  );
}

export function AdminPanel({ id, children }) {
  const active = useContext(TabContext);
  return <div hidden={active !== id} className="space-y-6">{children}</div>;
}
