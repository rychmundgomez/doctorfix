// Shared building blocks for the service modules: audit trail, order enrichment, finance maths, date ranges.
import { CLOSED_STATUSES, DEFAULT_SETTINGS } from '../constants.js';
import { groupBy, money, sumMoney, nowIso, uid, todayStr, addDays, weekStart, diffDays, ApiError } from '../helpers.js';

export function makeCtx({ cfg, db, user }) {
  let settingsP;
  return { cfg, db, user, settings: () => (settingsP ||= db.settingsMap().then(renameLegacy)) };
}

// ---- audit trail (never blocks the action that triggered it) ----
export async function audit(ctx, action, entityType, entityId, summary, meta) {
  try {
    await ctx.db.append('ACTIVITY_LOGS', [{
      id: uid('log'), at: nowIso(), userId: ctx.user?.id || '', userName: ctx.user?.name || 'system', action, entityType, entityId,
      summary: String(summary || '').slice(0, 300), meta: meta ? JSON.stringify(meta).slice(0, 1500) : '',
    }]);
  } catch (e) {
    console.error('audit failed', action, e);
  }
}

// ---- money for one order ----
// total = workmanship (the quoted/base price) + every charge added to the order (parts at selling price, extra labour, other).
export function finance(order, payments, items = []) {
  const base = money(order.finalCost > 0 ? order.finalCost : order.estimatedCost);
  const line = (i) => money(i.qty * i.unitPrice);
  const partsTotal = sumMoney(items.filter((i) => !i.kind || i.kind === 'part'), line);
  const labourTotal = sumMoney(items.filter((i) => i.kind === 'labour'), line);
  const otherTotal = sumMoney(items.filter((i) => i.kind === 'other'), line);
  const extras = money(partsTotal + labourTotal + otherTotal);
  const total = money(base + extras);
  const paid = sumMoney(payments.filter((p) => p.type !== 'refund'), (p) => p.amount);
  const refunded = sumMoney(payments.filter((p) => p.type === 'refund'), (p) => p.amount);
  const net = money(paid - refunded);
  const balance = order.status === 'Cancelled' ? 0 : Math.max(0, money(total - net));
  let paymentStatus = 'Unpaid';
  if (refunded > 0 && net <= 0) paymentStatus = 'Refunded';
  else if (net > 0 && net >= total && total > 0) paymentStatus = 'Fully Paid';
  else if (net > 0) paymentStatus = 'Partially Paid';
  return { base, partsTotal, labourTotal, otherTotal, extras, total, paid, refunded, net, balance, paymentStatus };
}

// "Samsung" + "Samsung A07" reads as "Samsung A07"
const deviceName = (o) => (o.brand && o.model && o.model.toLowerCase().startsWith(o.brand.toLowerCase()) ? o.model : [o.brand, o.model].filter(Boolean).join(' '));

// Load orders with everything needed to display them. `enrich(order)` is cheap and can be called per row.
export async function bundle(ctx, extra = []) {
  const d = await ctx.db.readMany([...new Set(['ORDERS', 'CUSTOMERS', 'PAYMENTS', 'TECHNICIANS', 'ORDER_ITEMS', ...extra])]);
  const cust = new Map(d.CUSTOMERS.map((c) => [c.id, c]));
  const tech = new Map(d.TECHNICIANS.map((t) => [t.id, t]));
  const pays = groupBy(d.PAYMENTS, (p) => p.orderId);
  const itemsBy = groupBy(d.ORDER_ITEMS, (i) => i.orderId);
  const enrich = (o) => {
    const c = cust.get(o.customerId);
    const t = tech.get(o.technicianId);
    return {
      ...o,
      device: deviceName(o) || o.deviceCategory,
      customer: c ? { id: c.id, name: c.name, phone: c.phone, altPhone: c.altPhone, email: c.email } : { id: o.customerId, name: 'Unknown', phone: '' },
      technician: t ? { id: t.id, name: t.name } : null,
      ...finance(o, pays.get(o.id) || [], itemsBy.get(o.id) || []),
    };
  };
  return { ...d, cust, tech, pays, itemsBy, enrich };
}

// What each role may see of an order.
export function shapeOrder(o, user) {
  const { __row, idempotencyKey, ...rest } = o;
  if (user.role !== 'technician') return rest;
  const { estimatedCost, finalCost, base, partsTotal, labourTotal, otherTotal, extras, total, paid, refunded, net, balance, paymentStatus, createdBy, ...safe } = rest;
  return { ...safe, customer: { id: o.customer.id, name: o.customer.name }, financeHidden: true };
}
export const clean = (r) => {
  const { __row, ...rest } = r;
  return rest;
};

// ---- date ranges ----
export function resolveRange(data = {}) {
  const today = todayStr();
  const p = data.range || 'month';
  let from;
  let to = today;
  if (p === 'today') from = today;
  else if (p === 'yesterday') from = to = addDays(today, -1);
  else if (p === 'week') from = weekStart(today);
  else if (p === 'year') from = `${today.slice(0, 4)}-01-01`;
  else if (p === 'custom') {
    from = data.from;
    to = data.to;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '')) throw new ApiError(400, 'Choose a start and end date');
    if (from > to) throw new ApiError(400, 'Start date must be before end date');
  } else from = `${today.slice(0, 7)}-01`;
  const days = diffDays(to, from) + 1;
  return { range: p, from, to, days, prevFrom: addDays(from, -days), prevTo: addDays(from, -1), today };
}

export const isActive = (o) => !CLOSED_STATUSES.includes(o.status);

// net cash collected in [from,to] by payment date (refunds subtract)
export function collectedIn(payments, from, to) {
  const inR = payments.filter((p) => p.createdAt.slice(0, 10) >= from && p.createdAt.slice(0, 10) <= to);
  return money(sumMoney(inR.filter((p) => p.type !== 'refund'), (p) => p.amount) - sumMoney(inR.filter((p) => p.type === 'refund'), (p) => p.amount));
}

// Saved settings may still carry the old trading name; show the current one everywhere.
function renameLegacy(map) {
  const out = {};
  for (const [k, val] of Object.entries(map || {})) out[k] = typeof val === 'string' ? val.replace(/Instant Phone Repairs/gi, 'Premium Phone Repairs') : val;
  // The first (received) SMS always carries the tracking link, even when a saved template predates it.
  if (!out.site_url) out.site_url = DEFAULT_SETTINGS.site_url;
  const t = out.sms_tpl_received;
  if (out.sms_track_link !== 'no' && typeof t === 'string' && t.trim() && !t.includes('{track}')) out.sms_tpl_received = `${t.trim()}\nTrack your repair: {track}`;
  if (out.sms_track_link === 'no' && typeof out.sms_tpl_received === 'string') out.sms_tpl_received = out.sms_tpl_received.replace(/\n?Track your repair: \{track\}/g, '');
  return out;
}
