// Google Sheets data layer (REST API + service account, no Apps Script, no Google SDK).
//
// IMPORTANT: Google Sheets is not a transactional database. This layer reduces the risks but cannot remove them:
//  * Records are found by unique id, never by row number held across requests.
//  * Ledgers (payments, stock movements, status history, logs) are append-only: rows are never rewritten.
//  * Updates re-read the row just before writing and fail with 409 if someone else changed it (optimistic check).
//    A very small window between that check and the write still exists.
//  * Order creation is idempotent (client key) and order references are re-checked for duplicates after insert.
//  * All access goes through this file so the store can later be swapped for a real database.
import { SHEETS, NUMERIC, DEFAULT_SETTINGS } from './constants.js';
import { ApiError, uid, nowIso } from './helpers.js';

const tokenCache = new Map(); // service-account email -> { token, exp }   (same credentials, safe to share)
const schemaRuns = new Map(); // sheet id -> in-flight/finished setup promise, so parallel first requests share one setup
const schemaDone = new Set(); // sheet ids whose tabs/headers have been verified in this isolate

const colLetter = (n) => {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};
const lastCol = (name) => colLetter(SHEETS[name].length);
const enc = encodeURIComponent;
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlStr = (s) => b64url(new TextEncoder().encode(s));

async function accessToken(cfg) {
  const hit = tokenCache.get(cfg.serviceEmail);
  if (hit && Date.now() < hit.exp - 60_000) return hit.token;
  let key;
  try {
    const pem = cfg.privateKey.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
    key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch {
    throw new ApiError(500, 'GOOGLE_PRIVATE_KEY is not a valid private key');
  }
  const iat = Math.floor(Date.now() / 1000);
  const unsigned = `${b64urlStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64urlStr(
    JSON.stringify({ iss: cfg.serviceEmail, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }),
  )}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new ApiError(502, `Google sign-in failed: ${data.error_description || data.error || res.status}`);
  tokenCache.set(cfg.serviceEmail, { token: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 });
  return data.access_token;
}

function toObject(name, row, index) {
  const header = SHEETS[name];
  const nums = NUMERIC[name] || [];
  const o = { __row: index + 2 };
  header.forEach((h, i) => {
    const raw = row[i];
    o[h] = nums.includes(h) ? Number(raw) || 0 : raw === undefined || raw === null ? '' : String(raw);
  });
  return o;
}
const toRow = (name, obj) => SHEETS[name].map((h) => (obj[h] === undefined || obj[h] === null ? '' : obj[h]));

export function createDb(cfg) {
  const memo = new Map(); // per-request read cache: sheet name -> rows
  let sheetIds = null;

  async function call(path, method = 'GET', body, attempt = 0) {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cfg.sheetId}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await accessToken(cfg)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        return call(path, method, body, attempt + 1);
      }
      const msg = out.error?.message || `status ${res.status}`;
      if (res.status === 403 || res.status === 404) throw new ApiError(502, `Cannot open the Google Sheet (${msg}). Check GOOGLE_SHEET_ID and share the sheet with the service account as Editor.`);
      if (res.status === 429) throw new ApiError(503, 'Google Sheets is busy. Please try again in a few seconds.');
      throw new ApiError(502, `Google Sheets error: ${msg}`);
    }
    return out;
  }

  function ensureSchema() {
    if (schemaDone.has(cfg.sheetId)) return Promise.resolve();
    if (!schemaRuns.has(cfg.sheetId)) schemaRuns.set(cfg.sheetId, setupSchema().catch((e) => { schemaRuns.delete(cfg.sheetId); throw e; }));
    return schemaRuns.get(cfg.sheetId);
  }

  async function setupSchema() {
    const meta = await call('?fields=properties.title,sheets.properties');
    sheetIds = Object.fromEntries((meta.sheets || []).map((s) => [s.properties.title, s.properties.sheetId]));
    // A brand-new Google Sheet is called "Untitled spreadsheet": give it a proper name (a name the owner chose is left alone).
    if (/^untitled/i.test(meta.properties?.title || '')) {
      try { await call(':batchUpdate', 'POST', { requests: [{ updateSpreadsheetProperties: { properties: { title: 'DoctorFix CRM' }, fields: 'title' } }] }); } catch (e) { console.error('could not rename spreadsheet', e.message); }
    }
    const names = Object.keys(SHEETS);
    const missing = names.filter((n) => !(n in sheetIds));
    if (missing.length) {
      try {
        await call(':batchUpdate', 'POST', { requests: missing.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) });
      } catch (e) {
        if (!/already exists/i.test(e.message || '')) throw e; // another instance created them a moment ago
      }
      const again = await call('?fields=sheets.properties');
      sheetIds = Object.fromEntries((again.sheets || []).map((s) => [s.properties.title, s.properties.sheetId]));
      const still = names.filter((n) => !(n in sheetIds));
      if (still.length) throw new Error(`The Google Sheet already has tabs with these names in a different form: ${still.join(', ')}. Delete the old tabs or use a blank sheet.`);
    }
    const got = await call(`/values:batchGet?${names.map((n) => `ranges=${enc(`${n}!A1:${lastCol(n)}1`)}`).join('&')}`);
    const updates = [];
    names.forEach((n, i) => {
      const have = (got.valueRanges[i].values || [[]])[0] || [];
      if (have.join('|') !== SHEETS[n].join('|')) updates.push({ range: `${n}!A1`, values: [SHEETS[n]] });
    });
    if (updates.length) await call('/values:batchUpdate', 'POST', { valueInputOption: 'RAW', data: updates });
    schemaDone.add(cfg.sheetId);
    // seed default settings that are not there yet
    const settings = await read('SETTINGS');
    const have = new Set(settings.map((s) => s.key));
    const seed = Object.entries(DEFAULT_SETTINGS).filter(([k]) => !have.has(k)).map(([key, value]) => ({ key, value }));
    if (seed.length) await append('SETTINGS', seed);
  }

  async function sheetId(name) {
    if (!sheetIds) {
      const meta = await call('?fields=sheets.properties');
      sheetIds = Object.fromEntries((meta.sheets || []).map((s) => [s.properties.title, s.properties.sheetId]));
    }
    return sheetIds[name];
  }

  // Read several sheets in ONE API call (cached for the rest of this request).
  async function readMany(names) {
    const need = names.filter((n) => !memo.has(n));
    if (need.length) {
      const r = await call(`/values:batchGet?${need.map((n) => `ranges=${enc(`${n}!A2:${lastCol(n)}`)}`).join('&')}&valueRenderOption=UNFORMATTED_VALUE`);
      need.forEach((n, i) => {
        const rows = r.valueRanges[i].values || [];
        memo.set(n, rows.map((row, idx) => toObject(n, row, idx)).filter((o) => o[SHEETS[n][0]] !== ''));
      });
    }
    return Object.fromEntries(names.map((n) => [n, memo.get(n)]));
  }
  const read = async (name) => (await readMany([name]))[name];
  const find = async (name, id, key = 'id') => (await read(name)).find((r) => String(r[key]) === String(id)) || null;

  async function append(name, objs) {
    if (!objs.length) return [];
    const r = await call(`/values/${enc(`${name}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, 'POST', { values: objs.map((o) => toRow(name, o)) });
    const m = /!A(\d+)/.exec(r.updates?.updatedRange || '');
    const first = m ? Number(m[1]) : null;
    const cached = memo.get(name);
    objs.forEach((o, i) => {
      o.__row = first ? first + i : undefined;
      if (cached) cached.push(o);
    });
    return objs;
  }

  async function update(name, id, patch, key = 'id') {
    const cur = await find(name, id, key);
    if (!cur) throw new ApiError(404, 'Record not found');
    const header = SHEETS[name];
    // optimistic check: has the row changed since we read it?
    const live = await call(`/values/${enc(`${name}!A${cur.__row}:${lastCol(name)}${cur.__row}`)}?valueRenderOption=UNFORMATTED_VALUE`);
    const liveRow = (live.values || [[]])[0] || [];
    if (String(liveRow[0] ?? '') !== String(cur[header[0]])) {
      memo.delete(name);
      throw new ApiError(409, 'This record was changed by someone else. Refresh and try again.');
    }
    const ui = header.indexOf('updatedAt');
    if (ui >= 0 && String(liveRow[ui] ?? '') !== String(cur.updatedAt)) {
      memo.delete(name);
      throw new ApiError(409, 'This record was changed by someone else. Refresh and try again.');
    }
    const next = { ...cur, ...patch };
    if (ui >= 0) next.updatedAt = nowIso();
    if (header.includes('version')) next.version = (Number(cur.version) || 0) + 1;
    await call(`/values/${enc(`${name}!A${cur.__row}:${lastCol(name)}${cur.__row}`)}?valueInputOption=RAW`, 'PUT', { values: [toRow(name, next)] });
    Object.assign(cur, next); // keep this request's cache current
    return cur;
  }

  async function remove(name, id) {
    const cur = await find(name, id);
    if (!cur) throw new ApiError(404, 'Record not found');
    const sid = await sheetId(name);
    await call(':batchUpdate', 'POST', { requests: [{ deleteDimension: { range: { sheetId: sid, dimension: 'ROWS', startIndex: cur.__row - 1, endIndex: cur.__row } } }] });
    memo.delete(name);
  }

  const settingsMap = async () => Object.fromEntries((await read('SETTINGS')).map((s) => [s.key, String(s.value)]));
  async function setSetting(key, value) {
    const cur = await find('SETTINGS', key, 'key');
    if (cur) await update('SETTINGS', key, { value }, 'key');
    else await append('SETTINGS', [{ key, value }]);
  }

  return { ensureSchema, readMany, read, find, append, update, remove, settingsMap, setSetting, newId: uid };
}
