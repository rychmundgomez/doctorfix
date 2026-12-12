// Customer feedback: a rating page the customer reaches from the feedback SMS, and the summary for the owner.
// The link carries a signed key for that one order, so customers never have to type a phone number.
import { ApiError, nowIso, uid } from '../helpers.js';
import { v } from '../validation.js';
import { bundle, clean, resolveRange } from './core.js';
import { DEFAULT_SETTINGS } from '../constants.js';

async function keyFor(cfg, orderId) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(cfg.sessionSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`feedback:${orderId}`));
  return [...new Uint8Array(sig)].slice(0, 9).map((b) => b.toString(16).padStart(2, '0')).join('');
}
const same = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

export async function feedbackLink(cfg, settings, order) {
  const site = String(settings.site_url || DEFAULT_SETTINGS.site_url).replace(/\/+$/, '');
  return `${site}/#/feedback?ref=${encodeURIComponent(order.ref)}&k=${await keyFor(cfg, order.id)}`;
}

async function orderFor(cfg, db, data) {
  const ref = String(data.ref || '').trim().toUpperCase();
  const k = String(data.k || '');
  const order = ref && (await db.read('ORDERS')).find((o) => String(o.ref).toUpperCase() === ref);
  if (!order || !k || !same(k, await keyFor(cfg, order.id))) throw new ApiError(404, 'This feedback link is not valid. Please use the link in your SMS.');
  return order;
}

// Public: show the page (device name, and whether it was already answered).
export async function open(cfg, db, data) {
  const order = await orderFor(cfg, db, data);
  const settings = await db.settingsMap();
  const done = (await db.read('FEEDBACK')).find((f) => f.orderId === order.id);
  return { data: { ref: order.ref, device: [order.brand, order.model].filter(Boolean).join(' ') || order.deviceCategory || 'device', shop: settings.business_name || DEFAULT_SETTINGS.business_name, reviewLink: /^https?:\/\//.test(settings.review_link || '') ? settings.review_link : '', done: !!done, rating: done ? Number(done.rating) : 0 } };
}

// Public: one rating per order.
export async function submit(cfg, db, data) {
  const order = await orderFor(cfg, db, data);
  if (order.status === 'Cancelled') throw new ApiError(400, 'This order was cancelled.');
  const rating = v.num(data.rating, 'Rating', { min: 1, max: 5, int: true, required: true });
  const comment = v.str(data.comment, 'Comment', { max: 400, multiline: true });
  if ((await db.read('FEEDBACK')).some((f) => f.orderId === order.id)) throw new ApiError(409, 'You have already sent your feedback. Thank you!');
  await db.append('FEEDBACK', [{ id: uid('fbk'), orderId: order.id, ref: order.ref, customerId: order.customerId, technicianId: order.technicianId || '', rating, comment, createdAt: nowIso() }]);
  return { data: { rating } };
}

// Staff: ratings in a date range, with the comments.
export async function list(ctx, data) {
  const b = await bundle(ctx, ['FEEDBACK']);
  const r = resolveRange({ range: data.range || 'year', from: data.from, to: data.to });
  const rows = b.FEEDBACK.filter((f) => f.createdAt.slice(0, 10) >= r.from && f.createdAt.slice(0, 10) <= r.to).sort((a, c) => c.createdAt.localeCompare(a.createdAt));
  const count = rows.length, avg = count ? Math.round((rows.reduce((t, f) => t + Number(f.rating), 0) / count) * 10) / 10 : null;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ rating: n, count: rows.filter((f) => Number(f.rating) === n).length }));
  const items = rows.slice(0, 40).map((f) => { const o = b.ORDERS.find((x) => x.id === f.orderId); const e = o && b.enrich(o); return { ...clean(f), customer: e?.customer?.name || '', device: e?.device || '', technician: e?.technician?.name || '' }; });
  return { range: { from: r.from, to: r.to }, summary: { count, avg, dist }, items };
}
