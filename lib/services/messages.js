// SMS actions exposed to the API: history, preview, manual send, retry, settings.
import { SMS_TYPES } from '../constants.js';
import { ApiError } from '../helpers.js';
import { v, paginate } from '../validation.js';
import { sendManual, retry as retryOne, render, buildVars } from '../sms.js';
import { audit, bundle, clean } from './core.js';

export async function history(ctx, data) {
  let rows = await ctx.db.read('SMS_LOGS');
  if (data.status) rows = rows.filter((r) => r.status === data.status);
  if (data.orderId) rows = rows.filter((r) => r.orderId === data.orderId);
  if (data.type) rows = rows.filter((r) => r.type === data.type);
  const q = String(data.q || '').trim().toLowerCase();
  if (q) rows = rows.filter((r) => [r.phone, r.message].join(' ').toLowerCase().includes(q));
  const all = await ctx.db.read('SMS_LOGS');
  const orders = new Map((await ctx.db.read('ORDERS')).map((o) => [o.id, o.ref]));
  rows = rows.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({ ...clean(r), orderRef: orders.get(r.orderId) || '' }));
  return { ...paginate(rows, v.page(data)), counts: { sent: all.filter((r) => r.status === 'sent').length, failed: all.filter((r) => r.status === 'failed').length }, types: { ...SMS_TYPES, stock: 'Low stock alert' } };
}

// Build the message for an order from a template so staff can read it before sending.
export async function preview(ctx, data) {
  const type = v.oneOf(data.type, Object.keys(SMS_TYPES), 'Message type');
  const b = await bundle(ctx);
  const o = b.ORDERS.find((x) => x.id === v.id(data.orderId, 'Order'));
  if (!o) throw new ApiError(404, 'Order not found');
  const e = b.enrich(o);
  const settings = await ctx.settings();
  return { phone: e.customer.phone, message: render(settings[`sms_tpl_${type}`], buildVars({ order: o, customer: b.cust.get(o.customerId), settings, balance: e.balance })) };
}

export async function send(ctx, data) {
  let customerId = '';
  let orderId = '';
  let phone = data.phone;
  if (data.orderId) {
    const o = await ctx.db.find('ORDERS', v.id(data.orderId, 'Order'));
    if (!o) throw new ApiError(404, 'Order not found');
    orderId = o.id;
    customerId = o.customerId;
    if (!phone) phone = (await ctx.db.find('CUSTOMERS', o.customerId))?.phone;
  }
  const log = await sendManual(ctx, { phone, message: v.str(data.message, 'Message', { required: true, max: 640, multiline: true }), orderId, customerId });
  await audit(ctx, 'sms.send', 'sms', log.id, `Manual SMS to ${log.phone}: ${log.status}`);
  return { data: clean(log), message: log.status === 'sent' ? 'Message sent' : `Message failed: ${log.response}` };
}

export async function retryFailed(ctx, data) {
  const log = await retryOne(ctx, v.id(data.id, 'Message'));
  await audit(ctx, 'sms.retry', 'sms', log.id, `Retried SMS to ${log.phone}: ${log.status}`);
  return { data: clean(log), message: log.status === 'sent' ? 'Message sent' : `Still failing: ${log.response}` };
}
