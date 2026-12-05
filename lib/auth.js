// Password login + signed session tokens (HMAC via Web Crypto). Roles: owner, staff.
import { env } from './env.js';

const DAY = 24 * 60 * 60 * 1000;
const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

async function hmac(data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

// Constant-time compare of SHA-256 digests (lengths always match)
async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([a, b].map(async (v) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(v))))));
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

export async function login(password) {
  if (!env.SESSION_SECRET) throw new Error('SESSION_SECRET is not set');
  let role = null;
  if (env.OWNER_PASSWORD && (await safeEqual(password, env.OWNER_PASSWORD))) role = 'owner';
  else if (env.STAFF_PASSWORD && (await safeEqual(password, env.STAFF_PASSWORD))) role = 'staff';
  if (!role) return null;
  const payload = b64url(enc.encode(JSON.stringify({ role, exp: Date.now() + 7 * DAY })));
  return { token: `${payload}.${await hmac(payload)}`, role };
}

export async function verify(token) {
  if (!token || !env.SESSION_SECRET) return null;
  const [payload, sig] = String(token).split('.');
  if (!payload || !sig || !(await safeEqual(sig, await hmac(payload)))) return null;
  try {
    const data = JSON.parse(fromB64url(payload));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}
