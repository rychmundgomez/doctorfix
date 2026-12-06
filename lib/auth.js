// Authentication: PBKDF2 password hashes, signed session cookies, role permissions, login throttling.
import { PERMISSIONS } from './constants.js';
import { ApiError, nowIso } from './helpers.js';

const enc = new TextEncoder();
const ITERATIONS = 100000; // Cloudflare Workers allow at most 100,000 PBKDF2 iterations
const COOKIE = 'df_session';
const SESSION_HOURS = 12;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64urlStr = (s) => new TextDecoder().decode(unb64(s.replace(/-/g, '+').replace(/_/g, '/')));

// ---------- passwords ----------
async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}
export async function verifyPassword(password, stored) {
  const [scheme, iter, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2' || !iter || !salt || !hash) return false;
  const got = await derive(password, unb64(salt), Number(iter));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i]; // constant-time compare
  return diff === 0;
}

// ---------- session tokens ----------
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
async function safeEqual(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))));
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
export async function signSession(cfg, user) {
  const payload = b64url(enc.encode(JSON.stringify({ uid: user.id, role: user.role, pv: user.pv || '', exp: Date.now() + SESSION_HOURS * 3600_000 })));
  return `${payload}.${await hmac(cfg.sessionSecret, payload)}`;
}
export async function readSession(cfg, token) {
  if (!token || !cfg.sessionSecret) return null;
  const [payload, sig] = String(token).split('.');
  if (!payload || !sig || !(await safeEqual(sig, await hmac(cfg.sessionSecret, payload)))) return null;
  try {
    const data = JSON.parse(fromB64urlStr(payload));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

export function getCookie(request, name = COOKIE) {
  const m = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
export function sessionCookie(request, token) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}`;
}
export function clearCookie(request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

// ---------- permissions ----------
export const can = (role, perm) => {
  const list = PERMISSIONS[role] || [];
  return list.includes('*') || list.includes(perm);
};

// ---------- login throttling ----------
// Per-account lockout is stored in the USERS sheet (survives restarts). The in-memory IP limiter below is
// best-effort only: Workers isolates are short-lived, so it slows bursts but is not a hard guarantee.
const ipHits = new Map();
export function throttleIp(ip) {
  const now = Date.now();
  const hits = (ipHits.get(ip) || []).filter((t) => now - t < 60_000);
  hits.push(now);
  ipHits.set(ip, hits);
  if (ipHits.size > 500) ipHits.clear();
  if (hits.length > 12) throw new ApiError(429, 'Too many login attempts. Wait a minute and try again.');
}

// The built-in administrator's row in USERS (it keeps working after being renamed).
export const envAdminRow = (rows, cfg) => rows.find((x) => x.isEnvAdmin === 'yes') || (cfg.adminUsername ? rows.find((x) => x.username === cfg.adminUsername) : undefined);

export async function login(cfg, db, username, password) {
  const uname = String(username || '').trim().toLowerCase();
  if (!uname || !password) throw new ApiError(400, 'Enter your username and password or PIN');
  const fail = new ApiError(401, 'Wrong username, password or PIN');

  const rows = await db.read('USERS');
  const user = rows.find((u) => u.username === uname);

  // Built-in administrator (environment variables): used until the administrator's account is edited in Settings,
  // which copies it into the USERS sheet. Set ADMIN_USERNAME / ADMIN_PASSWORD_HASH in Cloudflare to get in first time.
  if (!user && cfg.adminUsername && uname === cfg.adminUsername && !envAdminRow(rows, cfg)) {
    if (!(await verifyPassword(password, cfg.adminPasswordHash))) throw fail;
    return { id: 'env-admin', username: uname, name: 'Administrator', role: 'admin', technicianId: '', pv: cfg.adminPasswordHash.slice(-8) };
  }
  if (!user) {
    await verifyPassword(password, 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='); // equalise timing
    throw fail;
  }
  if (user.active !== 'yes') throw new ApiError(403, 'This account is disabled. Contact the administrator.');
  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
    throw new ApiError(429, `Too many failed attempts. Try again in ${Math.ceil((Date.parse(user.lockedUntil) - Date.now()) / 60000)} minute(s).`);
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    const fails = (user.failedAttempts || 0) + 1;
    await db.update('USERS', user.id, { failedAttempts: fails, lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : '' });
    throw fail;
  }
  await db.update('USERS', user.id, { failedAttempts: 0, lockedUntil: '', lastLoginAt: nowIso() });
  return { id: user.id, username: user.username, name: user.name, role: user.role, technicianId: user.technicianId, pv: user.passwordHash.slice(-8) };
}

// Resolve the signed-in user for a request (and make sure the account still exists and is active).
export async function currentUser(cfg, db, request) {
  const s = await readSession(cfg, getCookie(request));
  if (!s) return null;
  if (s.uid === 'env-admin') {
    const row = envAdminRow(await db.read('USERS'), cfg);
    if (row) { // the administrator has since been copied into the USERS sheet
      if (row.active !== 'yes' || row.passwordHash.slice(-8) !== s.pv) return null;
      return { id: row.id, username: row.username, name: row.name, role: row.role, technicianId: '', avatar: row.avatar || '', renew: s.exp - Date.now() < SESSION_HOURS * 1800_000 };
    }
    if (s.pv !== cfg.adminPasswordHash.slice(-8)) return null;
    return { id: 'env-admin', username: cfg.adminUsername, name: 'Administrator', role: 'admin', technicianId: '', builtIn: true, renew: s.exp - Date.now() < SESSION_HOURS * 1800_000 };
  }
  const u = (await db.read('USERS')).find((x) => x.id === s.uid);
  if (!u || u.active !== 'yes' || u.passwordHash.slice(-8) !== s.pv) return null;
  return { id: u.id, username: u.username, name: u.name, role: u.role, technicianId: u.technicianId, avatar: u.avatar || '', renew: s.exp - Date.now() < SESSION_HOURS * 1800_000 };
}
