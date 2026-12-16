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
        <div className="mt-2 max-h-48 overflow-auto">{rows.slice().reverse().map(row => <div key={row.key} className="flex justify-between border-b border-slate-800 py-1"><span>{row.key}</span><span>{row.value}</span></div>)}</div>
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
