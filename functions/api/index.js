// POST /api  { "action": "orders.create", "data": {...} }
// This file only routes: it authenticates, checks the permission for the action, and calls a service in lib/services.
import { readEnv, missingEnv } from '../../lib/env.js';
import { createDb } from '../../lib/sheets.js';
import { ApiError } from '../../lib/helpers.js';
import { can, clearCookie, currentUser, login, sessionCookie, signSession, throttleIp } from '../../lib/auth.js';
import { makeCtx } from '../../lib/services/core.js';
import * as customers from '../../lib/services/customers.js';
import * as orders from '../../lib/services/orders.js';
import * as payments from '../../lib/services/payments.js';
import * as technicians from '../../lib/services/technicians.js';
import * as inventory from '../../lib/services/inventory.js';
import * as expenses from '../../lib/services/expenses.js';
import * as dashboard from '../../lib/services/dashboard.js';
import * as reports from '../../lib/services/reports.js';
import * as messages from '../../lib/services/messages.js';
import * as settings from '../../lib/services/settings.js';
import * as extras from '../../lib/services/extras.js';
import * as track from '../../lib/services/track.js';
import * as feedback from '../../lib/services/feedback.js';
import * as users from '../../lib/services/users.js';

// action -> [permission needed, handler]. A handler returns either data, or { data, message }.
const ACTIONS = {
  'dashboard.overview': ['dashboard.view', dashboard.overview],
  'dashboard.analytics': ['dashboard.view', dashboard.analytics],
  'dashboard.busy': ['dashboard.view', dashboard.busy],

  'dashboard.alerts': ['orders.view', extras.alerts],
  'orders.remind': ['orders.write', extras.remind],
  'dashboard.closing': ['dashboard.view', extras.closing],
  'dashboard.sendClosing': ['sms.send', extras.sendClosing],
  'photos.list': ['orders.view', extras.photosList],
  'photos.get': ['orders.view', extras.photosGet],
  'photos.add': ['orders.status', extras.photosAdd],
  'photos.remove': ['orders.write', extras.photosRemove],

  'orders.list': ['orders.view', orders.list],
  'orders.get': ['orders.view', orders.get],
  'orders.create': ['orders.write', orders.create],
  'orders.update': ['orders.view', orders.update], // technicians may add a diagnosis; the service limits what they can change
  'orders.updateStatus': ['orders.status', orders.updateStatus],
  'orders.cancel': ['orders.write', orders.cancel],
  'orders.history': ['orders.view', orders.history],
  'orders.addNote': ['orders.notes', orders.addNote],
  'orders.addCharge': ['orders.write', orders.addCharge],
  'orders.removeCharge': ['orders.write', orders.removeCharge],

  'customers.list': ['customers.view', customers.list],
  'customers.get': ['customers.view', customers.get],
  'customers.create': ['customers.write', customers.create],
  'customers.update': ['customers.write', customers.update],
  'customers.search': ['customers.view', customers.search],

  'payments.list': ['payments.view', payments.list],
  'payments.get': ['payments.view', payments.get],
  'payments.create': ['payments.write', payments.create],

  'technicians.list': ['technicians.view', technicians.list],
  'technicians.create': ['technicians.write', technicians.create],
  'technicians.update': ['technicians.write', technicians.update],
  'technicians.performance': ['technicians.view', technicians.performance],

  'inventory.list': ['inventory.view', inventory.list],
  'inventory.create': ['inventory.manage', inventory.create],
  'inventory.update': ['inventory.manage', inventory.update],
  'inventory.adjust': ['inventory.stock', inventory.adjust],
  'inventory.use': ['inventory.use', inventory.use],
  'inventory.movements': ['inventory.view', inventory.movements],

  'expenses.list': ['expenses.view', expenses.list],
  'expenses.create': ['expenses.write', expenses.create],
  'expenses.update': ['expenses.write', expenses.update],
  'expenses.delete': ['expenses.delete', expenses.remove],

  'reports.sales': ['reports.view', reports.sales],
  'reports.repairs': ['reports.view', reports.repairs],
  'reports.financial': ['reports.view', reports.financial],
  'reports.inventory': ['reports.view', reports.inventory],

  'feedback.list': ['reports.view', feedback.list],
  'technicians.commission': ['technicians.view', technicians.commission],

  'sms.history': ['sms.view', messages.history],
  'sms.preview': ['sms.send', messages.preview],
  'sms.send': ['sms.send', messages.send],
  'sms.retry': ['sms.send', messages.retryFailed],
  'sms.settings': ['settings.view', settings.get],

  'settings.get': [null, settings.get], // any signed-in user (needs business name, templates etc.)
  'settings.update': ['settings.manage', settings.update],

  'users.list': ['users.manage', users.list],
  'users.create': ['users.manage', users.create],
  'users.update': ['users.manage', users.update],
  'auth.changeCredential': [null, users.changeCredential],
  'auth.setAvatar': [null, users.setAvatar],
};

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
const fail = (status, error, extra) => json({ success: false, error, ...(extra ? { details: extra } : {}) }, status);

// GET /api?avatar=<userId> — a profile photo as a normal image, so "copy image address" gives a short link. Signed-in users only.
async function avatarImage(request, env) {
  const id = new URL(request.url).searchParams.get('avatar');
  if (!id) return fail(405, 'Use POST');
  try {
    const cfg = readEnv(env), db = createDb(cfg);
    if (missingEnv(cfg).length || !(await currentUser(cfg, db, request))) return new Response('Sign in first', { status: 401 });
    const row = await db.find('USERS', id);
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(row?.avatar || '');
    if (!m) return new Response('Not found', { status: 404 });
    const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { 'Content-Type': m[1], 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return new Response('Not found', { status: 404 }); }
}

const timingSafeEq = (a, b) => { let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

export async function onRequest({ request, env }) {
  if (request.method === 'GET') return avatarImage(request, env);
  if (request.method !== 'POST') return fail(405, 'Use POST');
  // CSRF defence on top of SameSite=Strict cookies: browsers always send Origin on cross-site POSTs
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return fail(403, 'Cross-site requests are not allowed');
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) return fail(415, 'Send JSON');

  const cfg = readEnv(env);
  const missing = missingEnv(cfg);
  if (missing.length) return fail(500, `The server is not configured yet. Missing: ${missing.join(', ')}`);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Invalid JSON');
  }
  const action = String(body?.action || '');
  const data = body?.data && typeof body.data === 'object' ? body.data : {};

  try {
    const db = createDb(cfg);

    // ---- sign in / out (no session needed) ----
    if (action === 'auth.login') {
      throttleIp(request.headers.get('CF-Connecting-IP') || 'local');
      await db.ensureSchema();
      const user = await login(cfg, db, data.username, data.password);
      const token = await signSession(cfg, user);
      return json({ success: true, data: { user: publicUser(user) }, message: 'Signed in' }, 200, { 'Set-Cookie': sessionCookie(request, token) });
    }
    if (action === 'track.lookup') {
      throttleIp(`track:${request.headers.get('CF-Connecting-IP') || 'local'}`);
      await db.ensureSchema();
      const r = await track.lookup(db, data);
      return json({ success: true, data: r.data }, 200);
    }
    if (action === 'feedback.open' || action === 'feedback.submit') {
      throttleIp(`feedback:${request.headers.get('CF-Connecting-IP') || 'local'}`);
      await db.ensureSchema();
      const r = await (action === 'feedback.open' ? feedback.open : feedback.submit)(cfg, db, data);
      return json({ success: true, data: r.data }, 200);
    }
    if (action === 'cron.run') {
      // Called hourly by cron-worker with the shared secret; runs the daily job as a system user.
      const given = request.headers.get('X-Cron-Secret') || '';
      if (!cfg.cronSecret || given.length !== cfg.cronSecret.length || !timingSafeEq(given, cfg.cronSecret)) return fail(401, 'Not allowed');
      await db.ensureSchema();
      const ctx = makeCtx({ cfg, db, user: { id: 'system', name: 'Scheduled job', role: 'admin', username: 'system' } });
      const r = await extras.dailyJob(ctx, typeof data.time === 'string' ? data.time : undefined);
      return json({ success: true, data: r }, 200);
    }
    if (action === 'auth.logout') return json({ success: true, data: {}, message: 'Signed out' }, 200, { 'Set-Cookie': clearCookie(request) });

    // ---- everything else needs a valid session ----
    await db.ensureSchema();
    const user = await currentUser(cfg, db, request);
    if (!user) return json({ success: false, error: 'Your session has expired. Please sign in again.' }, 401, { 'Set-Cookie': clearCookie(request) });
    const headers = {};
    if (user.renew) headers['Set-Cookie'] = sessionCookie(request, await signSession(cfg, { ...user, pv: await pvFor(cfg, db, user) }));

    if (action === 'auth.me') return json({ success: true, data: { user: publicUser(user) } }, 200, headers);
    const entry = ACTIONS[action];
    if (!entry) return fail(404, 'Unknown action');
    const [perm, handler] = entry;
    if (perm && !can(user.role, perm)) return fail(403, 'You do not have permission to do that');

    const ctx = makeCtx({ cfg, db, user });
    const out = await handler(ctx, data);
    const isWrapped = out && typeof out === 'object' && 'data' in out && Object.keys(out).every((k) => k === 'data' || k === 'message');
    return json({ success: true, data: isWrapped ? out.data : out, message: isWrapped ? out.message : undefined }, 200, headers);
  } catch (e) {
    if (e instanceof ApiError) return fail(e.status, e.message, e.extra);
    console.error('API error', action, e);
    return fail(500, 'Something went wrong on the server. Please try again.');
  }
}

const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, technicianId: u.technicianId || '', avatar: u.avatar || '' });

async function pvFor(cfg, db, user) {
  if (user.id === 'env-admin') return cfg.adminPasswordHash.slice(-8);
  const row = await db.find('USERS', user.id);
  return row ? row.passwordHash.slice(-8) : '';
}
