// Customers: one record per phone number, with history computed from orders and payments.
import { ApiError, nowIso, uid, normalizePhone, money, sumMoney } from '../helpers.js';
import { v, paginate } from '../validation.js';
import { audit, bundle, clean, shapeOrder } from './core.js';

function stats(customer, orders) {
  const mine = orders.filter((o) => o.customerId === customer.id);
  return {
    orderCount: mine.length,
    totalSpent: sumMoney(mine, (o) => o.net),
    outstanding: sumMoney(mine, (o) => o.balance),
    lastOrderAt: mine.reduce((m, o) => (o.receivedAt > m ? o.receivedAt : m), ''),
  };
}

export async function list(ctx, data) {
  const b = await bundle(ctx);
  const orders = b.ORDERS.map(b.enrich);
  const q = String(data.q || '').trim().toLowerCase();
  const qd = normalizePhone(q);
  let rows = b.CUSTOMERS.filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(qd.length > 5 ? qd : '~') || c.email.toLowerCase().includes(q));
  rows = rows.map((c) => ({ ...clean(c), ...stats(c, orders) }));
  const sort = data.sort || 'recent';
  if (sort === 'name') rows.sort((a, b2) => a.name.localeCompare(b2.name));
  else if (sort === 'spent') rows.sort((a, b2) => b2.totalSpent - a.totalSpent);
  else if (sort === 'owing') rows.sort((a, b2) => b2.outstanding - a.outstanding);
  else rows.sort((a, b2) => (b2.lastOrderAt || b2.createdAt).localeCompare(a.lastOrderAt || a.createdAt));
  return paginate(rows, v.page(data));
}

// Autocomplete + returning-customer recognition by phone number.
export async function search(ctx, data) {
  const q = String(data.q || '').trim().toLowerCase();
  if (q.length < 2) return { items: [] };
  const qd = q.replace(/\D/g, '');
  const phoneQ = qd.length >= 3 ? (qd.startsWith('0') ? qd.slice(1) : qd.replace(/^233/, '')) : '';
  const { CUSTOMERS, ORDERS } = await ctx.db.readMany(['CUSTOMERS', 'ORDERS']);
  const items = CUSTOMERS.filter((c) => c.name.toLowerCase().includes(q) || (phoneQ && (c.phone.slice(3).includes(phoneQ) || c.altPhone.replace(/\D/g, '').includes(phoneQ)))).slice(0, 8);
  return {
    items: items.map((c) => {
      const mine = ORDERS.filter((o) => o.customerId === c.id);
      const last = mine[mine.length - 1];
      return { ...clean(c), orderCount: mine.length, lastDevice: last ? [last.brand, last.model].filter(Boolean).join(' ') : '' };
    }),
  };
}

export async function get(ctx, data) {
  const id = v.id(data.id, 'Customer');
  const b = await bundle(ctx, ['SMS_LOGS']);
  const c = b.cust.get(id);
  if (!c) throw new ApiError(404, 'Customer not found');
  const orders = b.ORDERS.filter((o) => o.customerId === id).map(b.enrich).sort((x, y) => y.receivedAt.localeCompare(x.receivedAt));
  const devices = [...new Set(orders.map((o) => o.device))];
  return {
    customer: clean(c),
    ...stats(c, orders.length ? orders : []),
    orders: orders.map((o) => shapeOrder(o, ctx.user)),
    devices,
    complaints: orders.map((o) => ({ ref: o.ref, date: o.receivedAt, problem: o.reportedProblem, service: o.repairService })),
    sms: b.SMS_LOGS.filter((l) => l.customerId === id).sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, 30).map(clean),
  };
}

export async function create(ctx, data) {
  const rec = await createRecord(ctx, data);
  await audit(ctx, 'customer.create', 'customer', rec.id, `Added customer ${rec.name}`);
  return { data: clean(rec), message: 'Customer added' };
}

// Used by orders.create too: finds an existing customer by phone instead of creating a duplicate.
export async function createRecord(ctx, data) {
  const name = v.str(data.name, 'Customer name', { required: true, max: 100 });
  const phone = v.phone(data.phone, 'Phone number');
  const dup = (await ctx.db.read('CUSTOMERS')).find((c) => c.phone === phone);
  if (dup) throw new ApiError(409, `A customer with this phone number already exists (${dup.name})`, { existing: clean(dup) });
  const rec = {
    id: uid('cus'), name, phone, altPhone: v.phone(data.altPhone, 'Alternative phone', { required: false }),
    email: v.email(data.email), notes: v.str(data.notes, 'Notes', { max: 500, multiline: true }), createdAt: nowIso(), updatedAt: nowIso(),
  };
  await ctx.db.append('CUSTOMERS', [rec]);
  return rec;
}

export async function update(ctx, data) {
  const id = v.id(data.id, 'Customer');
  const cur = await ctx.db.find('CUSTOMERS', id);
  if (!cur) throw new ApiError(404, 'Customer not found');
  const phone = v.phone(data.phone, 'Phone number');
  const dup = (await ctx.db.read('CUSTOMERS')).find((c) => c.phone === phone && c.id !== id);
  if (dup) throw new ApiError(409, `Another customer already uses this number (${dup.name})`);
  const rec = await ctx.db.update('CUSTOMERS', id, {
    name: v.str(data.name, 'Customer name', { required: true, max: 100 }), phone,
    altPhone: v.phone(data.altPhone, 'Alternative phone', { required: false }), email: v.email(data.email),
    notes: v.str(data.notes, 'Notes', { max: 500, multiline: true }),
  });
  await audit(ctx, 'customer.update', 'customer', id, `Updated customer ${rec.name}`);
  return { data: clean(rec), message: 'Customer updated' };
}

export { money };
