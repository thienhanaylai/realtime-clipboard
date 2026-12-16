'use client';

import { useEffect, useMemo, useState } from 'react';

const options = [
  { key: 'users', label: 'Tài khoản', color: '#60a5fa' },
  { key: 'environments', label: 'Môi trường', color: '#22d3ee' },
  { key: 'shares', label: 'Liên kết', color: '#a78bfa' },
];

export default function AdminOverview({ users, environments, shares }) {
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('users');
  const rows = useMemo(() => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const counts = new Map();
    for (const item of { users, environments, shares }[metric]) {
      const date = new Date(item.createdAt);
      if (!item.createdAt || Number.isNaN(date.getTime())) continue;
      const key = date.toISOString().slice(0, 10);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from({ length: days }, (_, i) => {
      const date = new Date(today.getTime() - (days - 1 - i) * 86400000);
      const key = date.toISOString().slice(0, 10);
      return { key, value: counts.get(key) || 0 };
    });
  }, [users, environments, shares, metric, days]);
  const max = Math.max(1, ...rows.map(row => row.value));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const current = options.find(option => option.key === metric);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-white">Hoạt động theo ngày</h2>
          <p className="mt-1 text-sm text-slate-400">Số bản ghi được tạo · ngày UTC</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="chart-metric">Loại dữ liệu</label>
          <select id="chart-metric" value={metric} onChange={event => setMetric(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">
            {options.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
          <label className="sr-only" htmlFor="chart-days">Khoảng thời gian</label>
          <select id="chart-days" value={days} onChange={event => setDays(Number(event.target.value))} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">
            {[7, 30, 90].map(day => <option key={day} value={day}>{day} ngày</option>)}
          </select>
        </div>
      </div>
      <p className="mt-5 text-3xl font-semibold text-white">{total.toLocaleString('vi-VN')} <span className="text-sm font-normal text-slate-400">{current.label.toLowerCase()} trong kỳ</span></p>
      <div className="mt-4 flex h-44 items-end gap-px border-b border-slate-700 sm:gap-1" role="img" aria-label={`${current.label}: ${total} bản ghi trong ${days} ngày gần nhất`}>
        {rows.map(row => <div key={row.key} title={`${row.key}: ${row.value}`} className="flex h-full min-w-0 flex-1 items-end">
          <div className="w-full rounded-t-sm" style={{ height: `${Math.max(row.value ? 3 : 1, row.value / max * 100)}%`, backgroundColor: row.value ? current.color : '#334155' }} />
        </div>)}
      </div>
      <div className="mt-2 flex justify-between text-xs text-slate-500"><span>{rows[0].key}</span><span>{rows.at(-1).key}</span></div>
      <p className="mt-4 text-xs leading-5 text-slate-400">Chỉ tính bản ghi hiện còn trong hệ thống. Bản ghi đã xóa không có trong lịch sử; lượt truy cập link chưa được lưu theo ngày.</p>
      <details className="mt-3 text-xs text-slate-400"><summary className="cursor-pointer">Xem số liệu từng ngày</summary>
        <div className="mt-2 max-h-48 overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{rows.slice().reverse().map(row => <div key={row.key} className="flex justify-between border-b border-slate-800 py-1"><span>{row.key}</span><span>{row.value}</span></div>)}</div>
      </details>
    </section>
  );
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return 'Không khả dụng';
  if (bytes === 0) return '0 B';
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 4);
  return `${(bytes / 1024 ** unit).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ${['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit]}`;
}

export function StorageUsage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/usage', { signal: controller.signal, cache: 'no-store' })
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(setData).catch(err => { if (err.name !== 'AbortError') setError(true); });
    return () => controller.abort();
  }, []);
  const value = usage => error ? 'Không khả dụng' : !data ? 'Đang tính…' : formatBytes(usage?.bytes);
  return (
    <section className="grid gap-4 sm:grid-cols-2" aria-label="Dung lượng lưu trữ">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
        <p className="text-sm text-slate-400">Dung lượng local</p>
        <p className="mt-2 text-2xl font-semibold text-white">{value(data?.local)}</p>
        <p className="mt-2 text-xs text-slate-500">Thư mục tệp tải lên, bao gồm phiên bản và metadata; không gồm toàn bộ ổ đĩa.</p>
      </div>
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
        <p className="text-sm text-slate-400">Dung lượng S3</p>
        <p className="mt-2 text-2xl font-semibold text-white">{data && !data.s3Enabled ? 'Chưa cấu hình' : value(data?.s3)}</p>
        <p className="mt-2 text-xs text-slate-500">Các object hiện tại trong prefix AnySync; không gồm phiên bản bucket cũ. Có thể cần quyền ListBucket.</p>
      </div>
      {data && <p className="text-xs text-slate-500 sm:col-span-2">Cập nhật: {new Date(data.measuredAt).toLocaleString('vi-VN')} · Làm mới tối đa mỗi phút</p>}
    </section>
  );
}

export function StorageBrowser() {
  const [location, setLocation] = useState('local');
  const [folder, setFolder] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [cursor, setCursor] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    const query = new URLSearchParams({ location, folder });
    if (cursor) query.set('cursor', cursor);
    fetch(`/api/admin/storage-list?${query}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Không thể đọc danh sách.');
        return result;
      })
      .then(setData)
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [location, folder, cursor]);
  function open(next) { setCursor(''); setFolder(next); }
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-base font-semibold text-white">Danh sách lưu trữ</h2><p className="mt-1 text-xs text-slate-400">Chỉ xem · tối đa 100 mục mỗi trang</p></div>
        <div className="flex gap-2">{[['local', 'Local'], ['s3', 'S3']].map(([key, label]) =>
          <button key={key} type="button" onClick={() => { setLocation(key); open(''); }}
            className={`rounded-lg px-3 py-2 text-sm ${location === key ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300'}`}>{label}</button>)}</div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-400">
        <button type="button" className="text-blue-300 hover:underline" onClick={() => open('')}>{location === 'local' ? 'uploads' : 'S3'}</button>
        {folder.split('/').filter(Boolean).map((part, index, parts) => <span key={index}> / <button type="button" className="break-all text-blue-300 hover:underline" onClick={() => open(parts.slice(0, index + 1).join('/') + '/')}>{part}</button></span>)}
      </div>
      {loading && <p className="mt-4 text-sm text-slate-400">Đang tải danh sách…</p>}
      {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
      {data && <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="text-xs text-slate-500"><tr><th className="pb-2">Tên</th><th className="pb-2">Dung lượng</th><th className="pb-2">Cập nhật</th></tr></thead>
          <tbody>
            {data.folders.map(item => <tr key={item} className="border-t border-slate-800"><td className="py-2"><button type="button" className="break-all text-left text-blue-300 hover:underline" onClick={() => open(item)}>📁 {item.slice(0, -1).split('/').at(-1)}</button></td><td>—</td><td>—</td></tr>)}
            {data.files.map(item => <tr key={item.name} className="border-t border-slate-800 text-slate-300"><td className="break-all py-2">📄 {item.name}</td><td className="whitespace-nowrap">{formatBytes(item.size)}</td><td className="whitespace-nowrap">{item.modified ? new Date(item.modified).toLocaleString('vi-VN') : '—'}</td></tr>)}
          </tbody>
        </table>
        {!data.folders.length && !data.files.length && <p className="py-4 text-sm text-slate-400">Thư mục trống.</p>}
      </div>}
      <div className="mt-3 flex gap-3 text-sm">
        {cursor && <button type="button" onClick={() => setCursor('')} className="text-blue-300 hover:underline">Về trang đầu</button>}
        {data?.next && <button type="button" onClick={() => setCursor(data.next)} className="text-blue-300 hover:underline">Trang tiếp theo →</button>}
      </div>
    </section>
  );
}
