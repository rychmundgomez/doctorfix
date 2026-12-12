// Order photos, header alerts and the daily closing summary.
import { PAYMENT_METHODS, CLOSED_STATUSES } from '../constants.js';
import { ApiError, money, sumMoney, nowIso, uid, diffDays } from '../helpers.js';
import { v } from '../validation.js';
import { bundle, resolveRange, collectedIn, audit } from './core.js';
import { sendManual, notify } from '../sms.js';
import { driveOn, driveSave, driveGet, driveRemove } from '../drive.js';
import { feedbackLink } from './feedback.js';

const FOLDER = { before: 'Before photos', after: 'After photos', other: 'Other photos' };

const MAX_PHOTOS = 8;

// ---- photos: before / after pictures kept on the order ----
export async function photosList(ctx, data) {
  const orderId = v.id(data.orderId, 'Order');
  const items = (await ctx.db.read('ORDER_PHOTOS')).filter((p) => p.orderId === orderId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { items };
}
export async function photosAdd(ctx, data) {
  const orderId = v.id(data.orderId, 'Order');
  const kind = ['before', 'after', 'other'].includes(data.kind) ? data.kind : 'before';
  if (!(await ctx.db.find('ORDERS', orderId))) throw new ApiError(404, 'Order not found');
  const have = (await ctx.db.read('ORDER_PHOTOS')).filter((p) => p.orderId === orderId);
  if (have.length >= MAX_PHOTOS) throw new ApiError(400, `An order can hold ${MAX_PHOTOS} photos. Remove one first.`);
  const thumb = v.photo(data.data);   // small copy kept in the sheet for the picture grid
  let driveId = '';
  if (driveOn(ctx.cfg) && data.full) {
    const order = await ctx.db.find('ORDERS', orderId);
    driveId = await driveSave(ctx.cfg, { folder: FOLDER[kind], name: `${order.ref}-${kind}-${Date.now()}.jpg`, dataUrl: v.photoFull(data.full) });
  }
  const rec = { id: uid('pho'), orderId, kind, data: thumb, driveId, createdBy: ctx.user.name, createdAt: nowIso() };
  await ctx.db.append('ORDER_PHOTOS', [rec]);
  await audit(ctx, 'order.photo', 'order', orderId, `Added ${kind} photo`);
  return { data: rec, message: 'Photo added' };
}
export async function photosRemove(ctx, data) {
  const id = v.id(data.id, 'Photo');
  const cur = await ctx.db.find('ORDER_PHOTOS', id);
  if (!cur) throw new ApiError(404, 'Photo not found');
  if (cur.driveId && driveOn(ctx.cfg)) await driveRemove(ctx.cfg, cur.driveId);
  await ctx.db.remove('ORDER_PHOTOS', id);
  await audit(ctx, 'order.photo', 'order', cur.orderId, 'Removed a photo');
  return { data: {}, message: 'Photo removed' };
}

// Full-size picture for one photo: from Drive when it lives there, otherwise the copy in the sheet.
export async function photosGet(ctx, data) {
  const cur = await ctx.db.find('ORDER_PHOTOS', v.id(data.id, 'Photo'));
  if (!cur) throw new ApiError(404, 'Photo not found');
  return { data: cur.driveId && driveOn(ctx.cfg) ? await driveGet(ctx.cfg, cur.driveId) : cur.data };
}

// ---- alerts: late jobs, jobs waiting for pickup, parts running low ----
export async function alerts(ctx) {
  const b = await bundle(ctx, ['INVENTORY']);
  const today = resolveRange({ range: 'today' }).today;
  const orders = b.ORDERS.map(b.enrich);
  const late = orders.filter((o) => !CLOSED_STATUSES.includes(o.status) && o.status !== 'Ready for Collection' && o.expectedDate && o.expectedDate < today)
    .map((o) => ({ id: o.id, ref: o.ref, text: `${o.customer.name}: overdue by ${diffDays(today, o.expectedDate)} day(s)` }));
  const settings = await ctx.settings();
  const first = Number(settings.reminder_first_days) || 3, second = Number(settings.reminder_second_days) || 0;
  const waiting = orders.filter((o) => o.status === 'Ready for Collection' && o.completedAt && diffDays(today, o.completedAt.slice(0, 10)) >= first)
    .map((o) => ({ id: o.id, ref: o.ref, text: `${o.customer.name}: waiting for pickup ${diffDays(today, o.completedAt.slice(0, 10))} days` }));
  const low = b.INVENTORY.filter((i) => Number(i.minQty) > 0 && Number(i.qty) <= Number(i.minQty)).map((i) => ({ id: i.id, name: i.name, qty: Number(i.qty), minQty: Number(i.minQty) }));
  // Pickup reminders when no fixed send hour is set: sent while someone has the app open (max 5 per check).
  if (settings.sms_on_reminder === 'yes' && settings.reminder_hour === '') {
    await sendDueReminders(ctx, settings, orders, today, 5);
  }
  return { late: late.slice(0, 10), waiting: waiting.slice(0, 10), low: low.slice(0, 10), total: late.length + waiting.length + low.length };
}

// Pickup reminders that are due (first and second), deduplicated per order. Used by the alerts check and the daily job.
async function sendDueReminders(ctx, settings, orders, today, max) {
  const first = Number(settings.reminder_first_days) || 3, second = Number(settings.reminder_second_days) || 0;
  let sent = 0;
  {
    let budget = max;
    for (const o of orders.filter((x) => x.status === 'Ready for Collection' && x.completedAt)) {
      if (budget <= 0) break;
      const days = diffDays(today, o.completedAt.slice(0, 10));
      const key = second > first && days >= second ? `reminder:auto${second}` : days >= first ? `reminder:auto${first}` : '';
      if (!key) continue;
      const r = await notify({ cfg: ctx.cfg, db: ctx.db, settings }, 'reminder', { order: o, customer: o.customer, balance: o.balance, key, userName: 'auto reminder' });
      if (!r.skipped) { budget -= 1; if (r.sent) sent += 1; }
    }
  }
  return sent;
}

// Feedback requests: customers who collected their device N days ago (a 2-day catch-up window if the job missed a day), once per order.
async function sendFeedbackRequests(ctx, settings, orders, today, max) {
  const days = Number(settings.feedback_days) || 1;
  const done = new Set((await ctx.db.read('FEEDBACK')).map((f) => f.orderId));
  let sent = 0, budget = max;
  for (const o of orders.filter((x) => x.status === 'Collected' && x.collectedAt && !done.has(x.id))) {
    if (budget <= 0) break;
    const age = diffDays(today, o.collectedAt.slice(0, 10));
    if (age < days || age > days + 2) continue;
    const link = await feedbackLink(ctx.cfg, settings, o);
    const r = await notify({ cfg: ctx.cfg, db: ctx.db, settings }, 'feedback', { order: o, customer: o.customer, balance: o.balance, key: 'feedback', extra: { feedback: link }, userName: 'auto feedback' });
    if (!r.skipped) { budget -= 1; if (r.sent) sent += 1; }
  }
  return sent;
}

// Daily scheduled job, called every 15 minutes by the cron worker. Each task runs once a day,
// on the first check at or after the time set in Settings (HH:MM, Accra time = UTC).
const hhmm = (v) => { const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(v || '').trim()); return m ? `${m[1].padStart(2, '0')}:${m[2] || '00'}` : ''; };
export async function dailyJob(ctx, now) {
  const settings = await ctx.settings();
  const today = resolveRange({ range: 'today' }).today;
  const time = hhmm(now) || new Date().toISOString().slice(11, 16);
  const out = { time, reminders: 0, closing: false, feedback: 0 };
  const at = hhmm(settings.reminder_hour);
  if (settings.sms_on_reminder === 'yes' && at && time >= at && settings.last_reminder_date !== today) {
    await ctx.db.setSetting('last_reminder_date', today);
    const b = await bundle(ctx);
    out.reminders = await sendDueReminders(ctx, settings, b.ORDERS.map(b.enrich), today, 60);
  }
  const ask = hhmm(settings.feedback_hour);
  if (settings.sms_on_feedback === 'yes' && ask && time >= ask && settings.last_feedback_date !== today) {
    await ctx.db.setSetting('last_feedback_date', today);
    const b = await bundle(ctx);
    out.feedback = await sendFeedbackRequests(ctx, settings, b.ORDERS.map(b.enrich), today, 40);
  }
  const close = hhmm(settings.closing_hour);
  if (settings.closing_auto === 'yes' && close && time >= close && settings.last_closing_date !== today) {
    await ctx.db.setSetting('last_closing_date', today);
    const r = await sendClosing(ctx, {});
    out.closing = r.data.sent;
  }
  return out;
}

// Manual pickup reminder for one or more ready orders (at most one per order per day).
export async function remind(ctx, data) {
  const ids = Array.isArray(data.ids) ? data.ids.slice(0, 30).map((x) => v.id(x, 'Order')) : [v.id(data.id, 'Order')];
  const b = await bundle(ctx);
  const today = resolveRange({ range: 'today' }).today;
  const settings = { ...(await ctx.settings()), sms_on_reminder: 'yes' };
  let sent = 0, skipped = 0, failed = 0;
  for (const id of ids) {
    const raw = b.ORDERS.find((x) => x.id === id);
    const o = raw && b.enrich(raw);
    if (!o || o.status !== 'Ready for Collection') { skipped++; continue; }
    const r = await notify({ cfg: ctx.cfg, db: ctx.db, settings }, 'reminder', { order: o, customer: o.customer, balance: o.balance, key: `reminder:${today}`, userName: ctx.user.name });
    if (r.sent) sent++; else if (r.skipped) skipped++; else failed++;
  }
  await audit(ctx, 'sms.remind', 'order', ids.join(',').slice(0, 200), `Pickup reminders: ${sent} sent, ${skipped} skipped, ${failed} failed`);
  const message = sent ? `${sent} reminder${sent === 1 ? '' : 's'} sent${failed ? `, ${failed} failed` : ''}` : failed ? 'Reminder failed. Check Messages for the reason.' : 'Already reminded today';
  return { data: { sent, skipped, failed }, message };
}

// ---- closing summary for one day ----
async function summary(ctx) {
  const b = await bundle(ctx, ['EXPENSES', 'INVENTORY']);
  const day = resolveRange({ range: 'today' }).today;
  const pays = b.PAYMENTS.filter((p) => p.createdAt.slice(0, 10) === day);
  const orders = b.ORDERS.map(b.enrich);
  const methods = PAYMENT_METHODS.map((m) => ({ method: m, total: money(sumMoney(pays.filter((p) => p.method === m && p.type !== 'refund'), (p) => p.amount) - sumMoney(pays.filter((p) => p.method === m && p.type === 'refund'), (p) => p.amount)) })).filter((x) => x.total !== 0);
  const expenses = money(sumMoney(b.EXPENSES.filter((e) => e.date === day), (e) => e.amount));
  const owed = money(sumMoney(orders.filter((o) => o.status !== 'Cancelled' && o.balance > 0), (o) => o.balance));
  const s = {
    day, collected: collectedIn(b.PAYMENTS, day, day), methods, expenses,
    received: orders.filter((o) => o.receivedAt.slice(0, 10) === day).length,
    ready: orders.filter((o) => o.completedAt && o.completedAt.slice(0, 10) === day).length,
    collectedJobs: orders.filter((o) => o.collectedAt && o.collectedAt.slice(0, 10) === day).length,
    stillOpen: orders.filter((o) => !CLOSED_STATUSES.includes(o.status)).length, owed,
    low: b.INVENTORY.filter((i) => Number(i.minQty) > 0 && Number(i.qty) <= Number(i.minQty)).length,
  };
  const g = (n) => `GHS ${n.toFixed(2)}`;
  s.text = [`${(await ctx.settings()).business_name || 'DoctorFix'} closing ${day}`, `Cash in: ${g(s.collected)}${methods.length ? ` (${methods.map((m) => `${m.method} ${g(m.total)}`).join(', ')})` : ''}`, `Expenses: ${g(expenses)}`, `Jobs: ${s.received} received, ${s.ready} finished, ${s.collectedJobs} collected`, `Still open: ${s.stillOpen}. Owed by customers: ${g(owed)}`, ...(s.low ? [`Low stock: ${s.low} part${s.low === 1 ? '' : 's'} to reorder`] : [])].join('\n');
  return s;
}
export async function closing(ctx) { return summary(ctx); }
export async function sendClosing(ctx, data) {
  const s = await summary(ctx);
  const settings = await ctx.settings();
  const phone = String(data.phone || settings.closing_sms_phone || settings.business_phone || '');
  const r = await sendManual(ctx, { phone, message: s.text });
  return { data: { sent: r?.status !== 'failed', status: r?.status || 'sent' }, message: r?.status === 'failed' ? 'The SMS could not be sent. Check the phone number and SMS settings.' : 'Summary sent by SMS' };
}
