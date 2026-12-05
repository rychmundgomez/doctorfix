// Google Sheets data layer (Sheets REST API via a service account — no Apps Script)
import { env } from './env.js';

export const SCHEMA = {
  Customers: ['id', 'name', 'phone', 'altPhone', 'notes', 'createdAt'],
  Repairs: ['id', 'customerId', 'device', 'imei', 'accessories', 'passcode', 'fault', 'diagnosis',
    'status', 'technician', 'quote', 'partsCost', 'dueDate', 'warrantyDays', 'notes',
    'receivedAt', 'readyAt', 'collectedAt', 'updatedAt'],
  Payments: ['id', 'repairId', 'amount', 'method', 'note', 'createdAt'],
  Parts: ['id', 'name', 'compatible', 'qty', 'cost', 'price', 'updatedAt'],
  PartUsage: ['id', 'repairId', 'partId', 'partName', 'qty', 'cost', 'createdAt'],
  SmsLog: ['id', 'repairId', 'phone', 'message', 'type', 'status', 'response', 'createdAt'],
  Settings: ['key', 'value'],
};

export const DEFAULT_SETTINGS = {
  shop_name: 'DoctorFix',
  shop_phone: '',
  default_warranty_days: '30',
  auto_sms_received: 'yes',
  auto_sms_ready: 'yes',
  auto_sms_collected: 'yes',
  sms_received: 'Hi {name}, we have received your {device} for repair. Job No: {job}. We will notify you when it is ready. - {shop}',
  sms_ready: 'Hi {name}, your {device} is ready for pickup. Balance due: GHS {balance}. Job No: {job}. - {shop}',
  sms_collected: 'Thank you {name} for choosing {shop}! Your {device} carries a {warranty}-day warranty on this repair. Job No: {job}. Call {shopphone} for any issue.',
};

let schemaReady = false;
let token = { value: '', exp: 0 };

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlStr = (str) => b64url(new TextEncoder().encode(str));

// Service-account OAuth: sign a JWT with Web Crypto and swap it for an access token
async function accessToken() {
  if (token.value && Date.now() < token.exp - 60_000) return token.value;
  if (!env.GOOGLE_CLIENT_EMAIL || !env.GOOGLE_PRIVATE_KEY) throw new Error('Google service account env vars are not set');
  const pem = env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const unsigned = `${b64urlStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64urlStr(JSON.stringify({
    iss: env.GOOGLE_CLIENT_EMAIL,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat,
    exp: iat + 3600,
  }))}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Google auth failed: ${data.error_description || data.error || res.status}`);
  token = { value: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 };
  return token.value;
}

async function call(path, method = 'GET', data) {
  if (!env.GOOGLE_SHEET_ID) throw new Error('GOOGLE_SHEET_ID is not set');
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env.GOOGLE_SHEET_ID}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(data ? { 'Content-Type': 'application/json' } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google Sheets error: ${out.error?.message || res.status}`);
  return out;
}

const col = (n) => String.fromCharCode(64 + n); // 1 -> A (schemas stay under 26 columns)
const enc = encodeURIComponent;

function toObjects(tab, values = []) {
  const [header = SCHEMA[tab], ...rows] = values;
  return rows
    .map((r, i) => {
      const o = { _row: i + 2 };
      header.forEach((h, j) => { o[h] = r[j] ?? ''; });
      return o;
    })
    .filter((o) => o[header[0]] !== '');
}

export async function ensureSchema() {
  if (schemaReady) return;
  const meta = await call('?fields=sheets.properties.title');
  const existing = new Set((meta.sheets || []).map((s) => s.properties.title));
  const missing = Object.keys(SCHEMA).filter((t) => !existing.has(t));
  if (missing.length) {
    await call(':batchUpdate', 'POST', {
      requests: missing.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })),
    });
  }
  // Write headers where row 1 is empty
  const ranges = Object.keys(SCHEMA).map((t) => `ranges=${enc(`${t}!A1:${col(SCHEMA[t].length)}1`)}`).join('&');
  const got = await call(`/values:batchGet?${ranges}`);
  const data = [];
  Object.keys(SCHEMA).forEach((t, i) => {
    if (!got.valueRanges[i].values) {
      data.push({ range: `${t}!A1`, values: [SCHEMA[t]] });
    }
  });
  if (data.length) await call('/values:batchUpdate', 'POST', { valueInputOption: 'RAW', data });

  // Seed default settings that don't exist yet
  const settings = await readTab('Settings');
  const have = new Set(settings.map((s) => s.key));
  const seed = Object.entries(DEFAULT_SETTINGS).filter(([k]) => !have.has(k));
  if (seed.length) await appendRows('Settings', seed.map(([key, value]) => ({ key, value })));
  schemaReady = true;
}

export async function readTab(tab) {
  const r = await call(`/values/${enc(`${tab}!A1:Z`)}?valueRenderOption=UNFORMATTED_VALUE`);
  return toObjects(tab, r.values);
}

export async function readTabs(tabs) {
  const q = tabs.map((t) => `ranges=${enc(`${t}!A1:Z`)}`).join('&');
  const r = await call(`/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE`);
  const out = {};
  tabs.forEach((t, i) => { out[t] = toObjects(t, r.valueRanges[i].values); });
  return out;
}

const rowOf = (tab, obj) => SCHEMA[tab].map((h) => (obj[h] === undefined || obj[h] === null ? '' : obj[h]));

export async function appendRows(tab, objs) {
  await call(`/values/${enc(`${tab}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, 'POST', {
    values: objs.map((o) => rowOf(tab, o)),
  });
  return objs;
}

export async function updateById(tab, id, patch, key = 'id') {
  const rows = await readTab(tab);
  const cur = rows.find((r) => String(r[key]) === String(id));
  if (!cur) throw new Error(`${tab} record not found: ${id}`);
  const next = { ...cur, ...patch };
  const n = SCHEMA[tab].length;
  await call(`/values/${enc(`${tab}!A${cur._row}:${col(n)}${cur._row}`)}?valueInputOption=RAW`, 'PUT', {
    values: [rowOf(tab, next)],
  });
  delete next._row;
  return { before: cur, after: next };
}

export async function deleteById(tab, id) {
  const meta = await call('?fields=sheets.properties');
  const sheet = meta.sheets.find((s) => s.properties.title === tab);
  const rows = await readTab(tab);
  const cur = rows.find((r) => String(r.id) === String(id));
  if (!cur) return;
  await call(':batchUpdate', 'POST', {
    requests: [{ deleteDimension: { range: { sheetId: sheet.properties.sheetId, dimension: 'ROWS', startIndex: cur._row - 1, endIndex: cur._row } } }],
  });
}

export function newId(prefix) {
  const d = new Date();
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${ymd}-${rand}`;
}
