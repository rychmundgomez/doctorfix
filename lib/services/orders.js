// Repair orders: creation, editing, workflow, history, notes and the automatic SMS that goes with them.
import { enabledMethods } from './settings.js';
import { STATUSES, CLOSED_STATUSES, TECH_STATUSES, DEVICE_CATEGORIES, PAYMENT_METHODS, PAYMENT_STATUSES, DONE_STATUSES } from '../constants.js';
import { ApiError, nowIso, uid, money, todayStr, addDays, normalizePhone, groupBy } from '../helpers.js';
import { v, paginate } from '../validation.js';
import { notify } from '../sms.js';
import { audit, bundle, clean, shapeOrder } from './core.js';
import { createRecord as createCustomer } from './customers.js';
import { unuse as unuseItem } from './inventory.js';

const isTech = (ctx) => ctx.user.role === 'technician';
const mineOnly = (ctx, list) => (isTech(ctx) ? list.filter((o) => o.technicianId && o.technicianId === ctx.user.technicianId) : list);

async function nextRef(db, prefix = 'DFX') {
  const year = String(new Date().getUTCFullYear());
  const head = `${/^[A-Z]{2,6}$/.test(prefix) ? prefix : 'DFX'}-${year}-`;
  const orders = await db.read('ORDERS');
  const used = orders.filter((o) => o.ref.startsWith(head)).map((o) => Number(o.ref.slice(head.length)) || 0);
  return `${head}${String(Math.max(0, ...used) + 1).padStart(4, '0')}`;
}

async function loadOne(ctx, idOrRef) {
  const b = await bundle(ctx, ['ORDER_ITEMS', 'ORDER_STATUS_HISTORY', 'SMS_LOGS', 'ACTIVITY_LOGS']);
  const o = b.ORDERS.find((x) => x.id === idOrRef || x.ref === idOrRef);
  if (!o) throw new ApiError(404, 'Order not found');
  if (isTech(ctx) && o.technicianId !== ctx.user.technicianId) throw new ApiError(403, 'This job is not assigned to you');
  return { b, o };
}

export async function list(ctx, data) {
  const b = await bundle(ctx);
  let rows = mineOnly(ctx, b.ORDERS).map(b.enrich);
  const q = String(data.q || '').trim().toLowerCase();
  const qd = normalizePhone(q);
  if (q) {
    rows = rows.filter((o) => [o.ref, o.customer.name, o.brand, o.model, o.imei, o.reportedProblem].join(' ').toLowerCase().includes(q) || (qd.length >= 6 && (o.customer.phone || '').includes(qd)));
  }
  if (data.technicianId) rows = rows.filter((o) => o.technicianId === data.technicianId);
  if (data.paymentStatus && PAYMENT_STATUSES.includes(data.paymentStatus)) rows = rows.filter((o) => o.paymentStatus === data.paymentStatus);
  if (data.from) rows = rows.filter((o) => o.receivedAt.slice(0, 10) >= data.from);
  if (data.to) rows = rows.filter((o) => o.receivedAt.slice(0, 10) <= data.to);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  rows.forEach((o) => { counts[o.status] += 1; });
  counts.Active = rows.filter((o) => !CLOSED_STATUSES.includes(o.status)).length;
  counts.All = rows.length;
  const st = data.status || 'Active';
  if (st === 'Active') rows = rows.filter((o) => !CLOSED_STATUSES.includes(o.status));
  else if (st !== 'All') rows = rows.filter((o) => o.status === st);
  const sort = data.sort || 'newest';
  if (sort === 'oldest') rows.sort((a, c) => a.receivedAt.localeCompare(c.receivedAt));
  else if (sort === 'expected') rows.sort((a, c) => (a.expectedDate || '9999').localeCompare(c.expectedDate || '9999'));
  else rows.sort((a, c) => c.receivedAt.localeCompare(a.receivedAt));
  const page = paginate(rows, v.page(data));
  return { ...page, items: page.items.map((o) => shapeOrder(o, ctx.user)), counts };
}

export async function get(ctx, data) {
  const { b, o } = await loadOne(ctx, v.str(data.id || data.ref, 'Order', { required: true, max: 40 }));
  const e = b.enrich(o);
  const history = b.ORDER_STATUS_HISTORY.filter((h) => h.orderId === o.id).sort((x, y) => x.at.localeCompare(y.at)).map(clean);
  const notes = b.ACTIVITY_LOGS.filter((l) => l.entityId === o.id && l.action === 'order.note').sort((x, y) => y.at.localeCompare(x.at)).map(clean);
  const items = b.ORDER_ITEMS.filter((i) => i.orderId === o.id).map(clean);
  const payments = (b.pays.get(o.id) || []).slice().sort((x, y) => x.createdAt.localeCompare(y.createdAt)).map(clean);
  const sms = b.SMS_LOGS.filter((l) => l.orderId === o.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt)).map(clean);
  const out = { order: shapeOrder(e, ctx.user), history, notes, items: isTech(ctx) ? items.map(({ unitCost, unitPrice, ...r }) => r) : items };
  const theirs = b.ORDERS.filter((x) => x.customerId === o.customerId && x.status !== 'Cancelled').map(b.enrich);
  const customerStats = { visits: theirs.length, spent: money(theirs.reduce((s, x) => s + (Number(x.net) || 0), 0)), since: theirs.reduce((m, x) => (!m || x.receivedAt < m ? x.receivedAt : m), '') };
  if (!isTech(ctx)) Object.assign(out, { customerStats, payments, sms, customer: e.customer, technician: e.technician, partsCost: money(items.reduce((s, i) => s + i.unitCost * i.qty, 0)) });
  return out;
}

export async function create(ctx, data) {
  const key = v.str(data.idempotencyKey, 'Request key', { max: 60 });
  const orders = await ctx.db.read('ORDERS');
  if (key) {
    const dup = orders.find((o) => o.idempotencyKey === key);
    if (dup) return { data: { id: dup.id, ref: dup.ref, duplicate: true }, message: 'Order already created' };
  }
  const c = v.obj(data.customer || {}, 'Customer');
  const dev = v.obj(data.device || {}, 'Device');
  const rep = data.repair || {};
  const settings = await ctx.settings();

  // customer: use the chosen one, otherwise match by phone, otherwise create
  let customer;
  if (c.id) {
    customer = await ctx.db.find('CUSTOMERS', v.id(c.id, 'Customer'));
    if (!customer) throw new ApiError(404, 'Customer not found');
  } else {
    const phone = v.phone(c.phone, 'Customer phone');
    customer = (await ctx.db.read('CUSTOMERS')).find((x) => x.phone === phone) || (await createCustomer(ctx, c));
  }

  const techId = v.id(rep.technicianId, 'Technician', false);
  if (techId && !(await ctx.db.find('TECHNICIANS', techId))) throw new ApiError(400, 'Technician not found');
  const est = v.num(rep.estimatedCost, 'Estimated cost', { max: 1e7 });
  const initial = data.payment && Number(data.payment.amount) > 0 ? data.payment : null;
  if (initial && initial.amount > est && est > 0) throw new ApiError(400, 'The deposit is more than the estimated cost');
  if (settings.require_imei === 'yes' && !String(dev.imei || '').trim()) throw new ApiError(400, 'IMEI / serial number is required');
  if (settings.require_deposit === 'yes' && est > 0) {
    const pct = Number(settings.min_deposit_percent) || 0, need = Math.ceil(est * pct) / 100;
    if (!initial || (pct > 0 && Number(initial.amount) + 0.001 < need)) throw new ApiError(400, pct > 0 ? `A deposit of at least ${pct}% (GHS ${need.toFixed(2)}) is required` : 'A deposit is required');
  }
  if (initial && initial.method && !enabledMethods(settings).includes(initial.method)) throw new ApiError(400, `${initial.method} is not accepted. Turn it on in Settings first`);

  const now = nowIso();
  const order = {
    id: uid('ord'), ref: await nextRef(ctx.db, settings.order_prefix), idempotencyKey: key, customerId: customer.id,
    deviceCategory: v.oneOf(dev.category, DEVICE_CATEGORIES, 'Device category', { required: false, fallback: 'Phone' }),
    brand: v.str(dev.brand, 'Brand', { required: true, max: 60 }), model: v.str(dev.model, 'Model', { required: true, max: 80 }),
    imei: v.str(dev.imei, 'IMEI / serial', { max: 40 }), colour: v.str(dev.colour, 'Colour', { max: 40 }),
    condition: v.str(dev.condition, 'Physical condition', { max: 300, multiline: true }), accessories: v.str(dev.accessories, 'Accessories', { max: 200 }),
    reportedProblem: v.str(rep.reportedProblem, 'Reported problem', { required: true, max: 600, multiline: true }), diagnosis: '',
    notes: v.str(rep.notes, 'Notes', { max: 600, multiline: true }), repairService: v.str(rep.repairService, 'Repair service', { max: 60 }),
    estimatedCost: est, finalCost: 0, technicianId: techId, receivedAt: now, expectedDate: v.date(rep.expectedDate, 'Expected completion'),
    completedAt: '', collectedAt: '', warrantyDays: v.num(rep.warrantyDays ?? settings.default_warranty_days, 'Warranty days', { max: 3650, int: true }),
    warrantyExpiry: '', status: 'Received', createdBy: ctx.user.name, createdAt: now, updatedAt: now, version: 1, returnOfId: data.returnOfId ? v.id(data.returnOfId, 'Original order') : '',
  };
  await ctx.db.append('ORDERS', [order]);

  // another request may have taken the same reference at the same moment: detect and renumber
  const again = (await ctx.db.read('ORDERS')).filter((o) => o.ref === order.ref);
  if (again.length > 1 && again[0].id !== order.id) {
    order.ref = await nextRef(ctx.db, settings.order_prefix);
    await ctx.db.update('ORDERS', order.id, { ref: order.ref });
  }

  await ctx.db.append('ORDER_STATUS_HISTORY', [{ id: uid('his'), orderId: order.id, fromStatus: '', toStatus: 'Received', note: 'Order created', userId: ctx.user.id, userName: ctx.user.name, at: now }]);
  let payment = null;
  if (initial) {
    payment = { id: uid('pay'), orderId: order.id, customerId: customer.id, type: 'payment', amount: money(initial.amount), method: v.oneOf(initial.method, PAYMENT_METHODS, 'Payment method', { required: false, fallback: 'Cash' }), reference: v.str(initial.reference, 'Reference', { max: 60 }), notes: 'Deposit at drop-off', recordedById: ctx.user.id, recordedBy: ctx.user.name, createdAt: now };
    await ctx.db.append('PAYMENTS', [payment]);
  }
  await audit(ctx, 'order.create', 'order', order.id, `Created order ${order.ref} for ${customer.name} (${order.brand} ${order.model})`);
  const bal = Math.max(0, money(est - (payment ? payment.amount : 0)));
  const sms = await notify(ctx2(ctx, settings), 'received', { order, customer, balance: bal, userName: ctx.user.name });
  return { data: { id: order.id, ref: order.ref, sms: smsOutcome(sms) }, message: `Order ${order.ref} created` };
}

const ctx2 = (ctx, settings) => ({ cfg: ctx.cfg, db: ctx.db, settings });
const smsOutcome = (r) => (r.skipped ? 'skipped' : r.sent ? 'sent' : 'failed');

// Staff edit everything except status; technicians may only add the diagnosis.
export async function update(ctx, data) {
  const { b, o } = await loadOne(ctx, v.id(data.id, 'Order'));
  if (o.status === 'Cancelled') throw new ApiError(409, 'A cancelled order cannot be edited');
  const patch = {};
  if (isTech(ctx)) {
    patch.diagnosis = v.str(data.diagnosis, 'Diagnosis', { max: 1000, multiline: true });
  } else {
    const techId = v.id(data.technicianId, 'Technician', false);
    if (techId && !b.tech.get(techId)) throw new ApiError(400, 'Technician not found');
    Object.assign(patch, {
      deviceCategory: v.oneOf(data.deviceCategory, DEVICE_CATEGORIES, 'Device category', { required: false, fallback: o.deviceCategory }),
      brand: v.str(data.brand, 'Brand', { required: true, max: 60 }), model: v.str(data.model, 'Model', { required: true, max: 80 }),
      imei: v.str(data.imei, 'IMEI / serial', { max: 40 }), colour: v.str(data.colour, 'Colour', { max: 40 }),
      condition: v.str(data.condition, 'Physical condition', { max: 300, multiline: true }), accessories: v.str(data.accessories, 'Accessories', { max: 200 }),
      reportedProblem: v.str(data.reportedProblem, 'Reported problem', { required: true, max: 600, multiline: true }),
      diagnosis: v.str(data.diagnosis, 'Diagnosis', { max: 1000, multiline: true }), notes: v.str(data.notes, 'Notes', { max: 600, multiline: true }),
      repairService: v.str(data.repairService, 'Repair service', { max: 60 }), estimatedCost: v.num(data.estimatedCost, 'Estimated cost', { max: 1e7 }),
      finalCost: v.num(data.finalCost, 'Final cost', { max: 1e7 }), technicianId: techId, expectedDate: v.date(data.expectedDate, 'Expected completion'),
      warrantyDays: v.num(data.warrantyDays, 'Warranty days', { max: 3650, int: true }),
    });
    const cur = b.enrich(o);
    const net = cur.net;
    const newTotal = (patch.finalCost > 0 ? patch.finalCost : patch.estimatedCost) + cur.extras;
    if (newTotal > 0 && newTotal < net) throw new ApiError(400, `The customer has already paid GHS ${net.toFixed(2)}. The total cannot be lower than that. Record a refund first.`);
  }
  if (data.version && Number(data.version) !== o.version) throw new ApiError(409, 'This order was changed by someone else. Refresh and try again.');
  const changed = Object.keys(patch).filter((k) => String(patch[k]) !== String(o[k]));
  if (!changed.length) return { data: { id: o.id }, message: 'No changes to save' };
  const saved = await ctx.db.update('ORDERS', o.id, patch);
  await audit(ctx, 'order.update', 'order', o.id, `Updated ${o.ref}: ${changed.join(', ')}`);
  void saved;
  return { data: { id: o.id }, message: 'Order updated' };
}

const STATUS_SMS = { 'Ready for Collection': 'ready' };

export async function updateStatus(ctx, data) {
  const { b, o } = await loadOne(ctx, v.id(data.id, 'Order'));
  const to = v.oneOf(data.status, STATUSES, 'Status');
  if (to === 'Cancelled') throw new ApiError(400, 'Use Cancel order to cancel a job');
  if (to === o.status) throw new ApiError(400, `This order is already "${to}"`);
  if (o.status === 'Cancelled') throw new ApiError(409, 'A cancelled order cannot be reopened');
  if (isTech(ctx)) {
    if (!TECH_STATUSES.includes(to)) throw new ApiError(403, 'You are not allowed to set that status');
    if (CLOSED_STATUSES.includes(o.status)) throw new ApiError(403, 'This order is closed');
  } else if (o.status === 'Collected' && ctx.user.role !== 'admin') {
    throw new ApiError(403, 'Only an administrator can reopen a collected order');
  }
  const e = b.enrich(o);
  if (to === 'Collected' && e.balance > 0 && !(data.override && v.bool(data.override))) {
    throw new ApiError(409, `GHS ${e.balance.toFixed(2)} is still owed. Record the payment first.`, { balance: e.balance, needsOverride: true });
  }
  if (to === 'Collected' && !(e.total > 0) && !data.override) throw new ApiError(409, 'Set the repair cost before collection');
  const now = nowIso();
  const patch = { status: to };
  if (to === 'Ready for Collection') patch.completedAt = now;
  if (to === 'Collected') {
    patch.collectedAt = now;
    if (!o.completedAt) patch.completedAt = now;
    patch.warrantyExpiry = o.warrantyDays > 0 ? addDays(now.slice(0, 10), o.warrantyDays) : '';
  }
  if (!CLOSED_STATUSES.includes(to) && !DONE_STATUSES.includes(to)) { patch.completedAt = ''; patch.collectedAt = ''; patch.warrantyExpiry = ''; }
  const saved = await ctx.db.update('ORDERS', o.id, patch);
  await ctx.db.append('ORDER_STATUS_HISTORY', [{ id: uid('his'), orderId: o.id, fromStatus: o.status, toStatus: to, note: v.str(data.note, 'Note', { max: 300, multiline: true }), userId: ctx.user.id, userName: ctx.user.name, at: now }]);
  await audit(ctx, 'order.status', 'order', o.id, `${o.ref}: ${o.status} → ${to}`);
  let sms = 'skipped';
  const type = STATUS_SMS[to];
  if (type) {
    const settings = await ctx.settings();
    sms = smsOutcome(await notify(ctx2(ctx, settings), type, { order: saved, customer: b.cust.get(saved.customerId), key: type, balance: e.balance, userName: ctx.user.name }));
  }
  return { data: { id: o.id, status: to, sms }, message: `Status changed to ${to}` };
}

export async function cancel(ctx, data) {
  const { b, o } = await loadOne(ctx, v.id(data.id, 'Order'));
  if (o.status === 'Cancelled') throw new ApiError(409, 'This order is already cancelled');
  if (o.status === 'Collected') throw new ApiError(409, 'A collected order cannot be cancelled');
  const reason = v.str(data.reason, 'Reason for cancelling', { required: true, max: 300, multiline: true });
  const e = b.enrich(o);
  await ctx.db.update('ORDERS', o.id, { status: 'Cancelled' });
  await ctx.db.append('ORDER_STATUS_HISTORY', [{ id: uid('his'), orderId: o.id, fromStatus: o.status, toStatus: 'Cancelled', note: reason, userId: ctx.user.id, userName: ctx.user.name, at: nowIso() }]);
  await audit(ctx, 'order.cancel', 'order', o.id, `Cancelled ${o.ref}: ${reason}`);
  return { data: { id: o.id, refundDue: e.net > 0 ? e.net : 0 }, message: e.net > 0 ? `Order cancelled. GHS ${e.net.toFixed(2)} was paid; record a refund.` : 'Order cancelled' };
}

export async function history(ctx, data) {
  const { b, o } = await loadOne(ctx, v.id(data.id, 'Order'));
  return b.ORDER_STATUS_HISTORY.filter((h) => h.orderId === o.id).sort((x, y) => x.at.localeCompare(y.at)).map(clean);
}

// Extra labour or other charges. Parts are added through inventory.use so stock stays right.
export async function addCharge(ctx, data) {
  const { o } = await loadOne(ctx, v.id(data.id, 'Order'));
  if (CLOSED_STATUSES.includes(o.status)) throw new ApiError(409, 'This order is closed');
  const kind = v.oneOf(data.kind, ['labour', 'other'], 'Charge type');
  const row = {
    id: uid('itm'), orderId: o.id, inventoryId: '', description: v.str(data.description, 'Description', { required: true, max: 100 }),
    qty: v.num(data.qty ?? 1, 'Quantity', { min: 1, max: 1000, int: true }), unitCost: 0,
    unitPrice: v.num(data.amount, 'Amount', { min: 0.01, max: 1e7, required: true }), recordedBy: ctx.user.name, createdAt: nowIso(), kind,
  };
  await ctx.db.append('ORDER_ITEMS', [row]);
  await audit(ctx, 'order.charge', 'order', o.id, `${o.ref}: added ${row.description} GHS ${money(row.qty * row.unitPrice).toFixed(2)}`);
  return { data: clean(row), message: 'Added to the bill' };
}

export async function removeCharge(ctx, data) {
  const { b, o } = await loadOne(ctx, v.id(data.id, 'Order'));
  if (CLOSED_STATUSES.includes(o.status)) throw new ApiError(409, 'This order is closed');
  const line = b.ORDER_ITEMS.find((i) => i.id === v.id(data.itemId, 'Item') && i.orderId === o.id);
  if (!line) throw new ApiError(404, 'Item not found');
  const e = b.enrich(o);
  if (money(e.total - line.qty * line.unitPrice) < e.net - 0.001) throw new ApiError(400, `The customer has already paid GHS ${e.net.toFixed(2)}, more than the bill would be. Record a refund first.`);
  if (!line.kind || line.kind === 'part') await unuseItem(ctx, line);
  else await ctx.db.remove('ORDER_ITEMS', line.id);
  await audit(ctx, 'order.charge', 'order', o.id, `${o.ref}: removed ${line.description}`);
  return { data: { id: o.id }, message: 'Removed from the bill' };
}

export async function addNote(ctx, data) {
  const { o } = await loadOne(ctx, v.id(data.id, 'Order'));
  const text = v.str(data.text, 'Note', { required: true, max: 500, multiline: true });
  await audit(ctx, 'order.note', 'order', o.id, text);
  return { data: { id: o.id }, message: 'Note added' };
}

export { groupBy, todayStr, PAYMENT_METHODS };
