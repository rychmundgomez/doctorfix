// Request validation. Every value from the browser goes through these before it touches a sheet.
import { ApiError, isValidPhone, normalizePhone } from './helpers.js';

const bad = (msg) => {
  throw new ApiError(400, msg);
};
const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();

// Spreadsheet formula injection: a cell starting with = + - @ would be run as a formula when opened in Sheets/Excel.
const safe = (s) => (/^[=+\-@]/.test(s) ? `'${s}` : s);

export const v = {
  str(val, label, { max = 300, required = false, multiline = false } = {}) {
    let s = clean(val);
    if (!multiline) s = s.replace(/\s+/g, ' ');
    if (!s && required) bad(`${label} is required`);
    if (s.length > max) bad(`${label} is too long (max ${max} characters)`);
    return safe(s);
  },
  id(val, label = 'ID', required = true) {
    const s = clean(val);
    if (!s && required) bad(`${label} is required`);
    if (s && !/^[A-Za-z0-9_\-]{3,40}$/.test(s)) bad(`${label} is not valid`);
    return s;
  },
  num(val, label, { min = 0, max = 1e9, required = false, int = false } = {}) {
    if (val === '' || val === null || val === undefined) {
      if (required) bad(`${label} is required`);
      return 0;
    }
    const n = Number(val);
    if (!Number.isFinite(n)) bad(`${label} must be a number`);
    if (n < min) bad(`${label} must be at least ${min}`);
    if (n > max) bad(`${label} is too large`);
    if (int && !Number.isInteger(n)) bad(`${label} must be a whole number`);
    return int ? n : Math.round(n * 100) / 100;
  },
  oneOf(val, list, label, { required = true, fallback = '' } = {}) {
    const s = clean(val);
    if (!s) {
      if (required) bad(`${label} is required`);
      return fallback;
    }
    if (!list.includes(s)) bad(`${label} is not valid`);
    return s;
  },
  date(val, label, { required = false } = {}) {
    const s = clean(val);
    if (!s) {
      if (required) bad(`${label} is required`);
      return '';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) bad(`${label} must be a valid date`);
    return s;
  },
  phone(val, label = 'Phone number', { required = true } = {}) {
    const s = clean(val);
    if (!s) {
      if (required) bad(`${label} is required`);
      return '';
    }
    if (!isValidPhone(s)) bad(`${label} must be a valid Ghana number, e.g. 0244 123 456`);
    return normalizePhone(s);
  },
  email(val, label = 'Email', { required = false } = {}) {
    const s = clean(val).toLowerCase();
    if (!s) {
      if (required) bad(`${label} is required`);
      return '';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) || s.length > 120) bad(`${label} is not a valid email address`);
    return s;
  },
  bool: (val) => val === true || val === 'true' || val === 'yes' || val === 1,
  obj(val, label) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) bad(`${label} is required`);
    return val;
  },
  page(data) {
    const page = Math.max(1, Math.floor(Number(data.page) || 1));
    const pageSize = Math.min(100, Math.max(5, Math.floor(Number(data.pageSize) || 25)));
    return { page, pageSize };
  },
  // A sign-in secret is either a password (8 to 12 characters) or a PIN (4 to 6 digits).
  secret(val, type, label) {
    const s = String(val ?? '');
    if (type === 'pin') {
      if (!/^\d{4,6}$/.test(s)) bad(`${label || 'PIN'} must be 4 to 6 digits`);
    } else if (s.length < 8 || s.length > 12) bad(`${label || 'Password'} must be 8 to 12 characters`);
    return s;
  },
  // Profile photo: a small data URL (the browser crops it to ~160px). Empty clears it.
  // Order photo: a JPEG data URL, kept small enough for one sheet cell.
  photo(val) {
    const s = String(val ?? '');
    if (s.length > 45000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)) bad('Photo must be a small JPEG image');
    return s;
  },
  // Full-size photo sent to Google Drive (never stored in the sheet).
  photoFull(val) {
    const s = String(val ?? '');
    if (s.length > 1_800_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)) bad('Photo must be a JPEG image under about 1.3 MB');
    return s;
  },
  avatar(val) {
    const s = String(val ?? '');
    if (!s) return '';
    if (s.length > 40000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) bad('Profile photo must be a small JPEG, PNG or WebP image');
    return s;
  },
  credentialType(val) {
    return val === 'pin' ? 'pin' : 'password';
  },
};

export function paginate(list, { page, pageSize }) {
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(page, pages);
  return { items: list.slice((p - 1) * pageSize, p * pageSize), page: p, pageSize, total, pages };
}

export function dateRange(data) {
  const from = v.date(data.from, 'Start date');
  const to = v.date(data.to, 'End date');
  if (from && to && from > to) bad('Start date must be before end date');
  return { from, to };
}
