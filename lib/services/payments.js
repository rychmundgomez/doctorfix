// Payments are an append-only ledger. A correction is a refund row, never an edited or deleted payment.
import { PAYMENT_METHODS } from '../constants.js';
import { ApiError, nowIso, uid, money, sumMoney } from '../helpers.js';
import { v, paginate } from '../validation.js';
import { notify } from '../sms.js';
import { audit, bundle, clean, finance } from './core.js';
import { enabledMethods } from './settings.js';

const shape = (p, b) => {
  const o = b.ORDERS.find((x) => x.id === p.orderId);
  return { ...clean(p), orderRef: o?.ref || '', customerName: b.cust.get(p.customerId)?.name || 'Unknown', device: o ? [o.brand, o.model].filter(Boolean).join(' ') : '' };
};

export async function list(ctx, data) {
  const b = await bundle(ctx);
  let rows = b.PAYMENTS;
  if (data.from) rows = rows.filter((p) => p.createdAt.slice(0, 10) >= data.from);
  if (data.to) rows = rows.filter((p) => p.createdAt.slice(0, 10) <= data.to);
  if (data.method && PAYMENT_METHODS.includes(data.method)) rows = rows.filter((p) => p.method === data.method);
  if (data.orderId) rows = rows.filter((p) => p.orderId === data.orderId);
  let out = rows.map((p) => shape(p, b));
  const q = String(data.q || '').trim().toLowerCase();
  if (q) out = out.filter((p) => [p.id, p.orderRef, p.customerName, p.reference].join(' ').toLowerCase().includes(q));
  out.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const received = sumMoney(out.filter((p) => p.type !== 'refund'), (p) => p.amount);
  const refunded = sumMoney(out.filter((p) => p.type === 'refund'), (p) => p.amount);
  return { ...paginate(out, v.page(data)), totals: { received, refunded, net: money(received - refunded), count: out.length } };
}

export async function get(ctx, data) {
  const b = await bundle(ctx);
  const p = b.PAYMENTS.find((x) => x.id === v.id(data.id, 'Payment'));
  if (!p) throw new ApiError(404, 'Payment not found');
  return shape(p, b);
}

export async function create(ctx, data) {
  const b = await bundle(ctx);
  const o = b.ORDERS.find((x) => x.id === v.id(data.orderId, 'Order'));
  if (!o) throw new ApiError(404, 'Order not found');
  const type = data.type === 'refund' ? 'refund' : 'payment';
  if (type === 'refund' && !['admin', 'manager'].includes(ctx.user.role)) throw new ApiError(403, 'You cannot record refunds');
  if (o.status === 'Cancelled' && type === 'payment') throw new ApiError(409, 'This order is cancelled. Only refunds can be recorded.');
  const amount = v.num(data.amount, 'Amount', { min: 0.01, max: 1e7, required: true });
  const e = b.enrich(o);
  if (type === 'payment' && money(amount) > money(e.balance) + 0.001) throw new ApiError(400, `The balance is only GHS ${e.balance.toFixed(2)}`);
  if (type === 'refund' && money(amount) > money(e.net) + 0.001) throw new ApiError(400, `Only GHS ${e.net.toFixed(2)} has been paid on this order`);
  if (type === 'payment' && data.method && !enabledMethods(await ctx.settings()).includes(data.method)) throw new ApiError(400, `${data.method} is not accepted. Turn it on in Settings first`);
  const rec = {
    id: uid('pay'), orderId: o.id, customerId: o.customerId, type, amount: money(amount),
    method: v.oneOf(data.method, PAYMENT_METHODS, 'Payment method', { required: false, fallback: 'Cash' }),
    reference: v.str(data.reference, 'Reference number', { max: 60 }), notes: v.str(data.notes, 'Notes', { max: 300, multiline: true }),
    recordedById: ctx.user.id, recordedBy: ctx.user.name, createdAt: nowIso(),
  };
  await ctx.db.append('PAYMENTS', [rec]);
  await audit(ctx, `payment.${type}`, 'payment', rec.id, `${type === 'refund' ? 'Refund' : 'Payment'} of GHS ${rec.amount.toFixed(2)} on ${o.ref} (${rec.method})`);
  let sms = 'skipped';
  if (type === 'payment') {
    const after = finance(o, [...(b.pays.get(o.id) || []), rec], b.itemsBy.get(o.id) || []);
    const r = await notify({ cfg: ctx.cfg, db: ctx.db, settings: await ctx.settings() }, 'payment', { order: o, customer: b.cust.get(o.customerId), balance: after.balance, key: `payment:${rec.id}`, extra: { amount: rec.amount.toFixed(2) }, userName: ctx.user.name });
    sms = r.skipped ? 'skipped' : r.sent ? 'sent' : 'failed';
  }
  return { data: { ...clean(rec), sms }, message: type === 'refund' ? 'Refund recorded' : 'Payment recorded' };
}
