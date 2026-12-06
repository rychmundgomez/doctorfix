// Small shared helpers: errors, ids, money (integer pesewas), dates, phone numbers.

export class ApiError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const nowIso = () => new Date().toISOString();

// ---- ids ----
export function uid(prefix) {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const s = [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 11);
  return `${prefix}_${s}`;
}

// ---- money: all arithmetic happens in whole pesewas to avoid floating point drift ----
export const toPes = (v) => Math.round((Number(v) || 0) * 100);
export const fromPes = (p) => Math.round(p) / 100;
export const money = (v) => fromPes(toPes(v));
export const sumMoney = (list, pick = (x) => x) => fromPes(list.reduce((s, x) => s + toPes(pick(x)), 0));

// ---- dates (Africa/Accra == UTC) ----
export const dayOf = (iso) => String(iso || '').slice(0, 10);
export const todayStr = (d = new Date()) => d.toISOString().slice(0, 10);
export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const diffDays = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
export const inRange = (iso, from, to) => {
  const d = dayOf(iso);
  return d && d >= from && d <= to;
};
export function weekStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return addDays(dateStr, -dow);
}

// ---- phone numbers (Ghana) ----
// 0244123456 / +233244123456 / 233244123456 / 244123456 -> 233244123456
export function normalizePhone(raw) {
  let p = String(raw ?? '').replace(/[^\d]/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('233') && p.length === 12) return p;
  if (p.startsWith('0') && p.length === 10) return `233${p.slice(1)}`;
  if (p.length === 9) return `233${p}`;
  return p;
}
export const isValidPhone = (p) => /^233[235]\d{8}$/.test(normalizePhone(p));
export const displayPhone = (p) => {
  const n = normalizePhone(p);
  return n.length === 12 ? `0${n.slice(3, 5)} ${n.slice(5, 8)} ${n.slice(8)}` : String(p || '');
};

export const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
export const groupBy = (list, fn) => {
  const m = new Map();
  for (const x of list) {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};
