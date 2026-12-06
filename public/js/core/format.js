// Formatting: cedis, dates (Africa/Accra), relative time, status colours.
const nf = new Intl.NumberFormat('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-GH', { maximumFractionDigits: 0 });
export const money = (n) => `GH₵${nf.format(Number(n) || 0)}`;
export const moneyShort = (n) => { n = Number(n) || 0; return Math.abs(n) >= 1e6 ? `GH₵${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e4 ? `GH₵${(n / 1e3).toFixed(1)}k` : `GH₵${nf0.format(n)}`; };
export const num = (n) => nf0.format(Number(n) || 0);
const TZ = 'Africa/Accra';
const dfmt = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o });
export const dateOnly = (iso) => (iso ? dfmt({ day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso)) : '—');
export const dateShort = (iso) => (iso ? dfmt({ day: 'numeric', month: 'short' }).format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso)) : '—');
export const timeOnly = (iso) => (iso ? dfmt({ hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)) : '');
export const dateTime = (iso) => (iso ? `${dateShort(iso)}, ${timeOnly(iso)}` : '—');
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export function ago(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return dateOnly(iso);
}
export const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?';
export const phoneFmt = (p = '') => { const d = String(p).replace(/\D/g, ''); return d.length === 12 && d.startsWith('233') ? `0${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : p; };
export const STATUS_TONE = {
  Received: 'blue', 'Awaiting Diagnosis': 'blue', 'Awaiting Customer Approval': 'amber', Approved: 'violet', 'Awaiting Parts': 'amber',
  'In Progress': 'violet', 'Quality Check': 'violet', 'Ready for Collection': 'green', Collected: 'muted', Cancelled: 'muted',
};
export const PAY_TONE = { Unpaid: 'red', 'Partially Paid': 'amber', 'Fully Paid': 'green', Refunded: 'muted' };
export const csvEscape = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function downloadCsv(name, rows) {
  const blob = new Blob(['﻿' + rows.map((r) => r.map(csvEscape).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
