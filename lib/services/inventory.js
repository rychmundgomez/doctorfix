// Spare parts. Stock only changes through INVENTORY_MOVEMENTS rows, so every change has a reason and an author.
import { INVENTORY_CATEGORIES, PAYMENT_METHODS } from '../constants.js';
import { ApiError, nowIso, uid, money, sumMoney, todayStr } from '../helpers.js';
import { v, paginate } from '../validation.js';
import { audit, clean } from './core.js';
import { sendManual } from '../sms.js';

const low = (i) => i.qty <= i.minQty;

export async function list(ctx, data) {
  let rows = (await ctx.db.read('INVENTORY')).map(clean);
  const q = String(data.q || '').trim().toLowerCase();
  if (q) rows = rows.filter((i) => [i.name, i.compatible, i.supplier, i.category].join(' ').toLowerCase().includes(q));
  if (data.category) rows = rows.filter((i) => i.category === data.category);
  const summary = { items: rows.length, units: rows.reduce((s, i) => s + i.qty, 0), valueAtCost: sumMoney(rows, (i) => i.qty * i.unitCost), valueAtPrice: sumMoney(rows, (i) => i.qty * i.price), lowStock: rows.filter(low).length };
  if (data.lowOnly) rows = rows.filter(low);
  rows.sort((a, b) => Number(low(b)) - Number(low(a)) || a.name.localeCompare(b.name));
  return { ...paginate(rows.map((i) => ({ ...i, low: low(i) })), v.page({ pageSize: 50, ...data })), summary, categories: INVENTORY_CATEGORIES };
}

function fields(data) {
  return {
    name: v.str(data.name, 'Part name', { required: true, max: 120 }), compatible: v.str(data.compatible, 'Compatible device', { max: 160 }),
    category: v.oneOf(data.category, INVENTORY_CATEGORIES, 'Category', { required: false, fallback: 'Other' }),
    minQty: v.num(data.minQty, 'Minimum stock', { max: 100000, int: true }), unitCost: v.num(data.unitCost, 'Purchase cost', { max: 1e7 }),
    price: v.num(data.price, 'Selling price', { max: 1e7 }), supplier: v.str(data.supplier, 'Supplier', { max: 120 }),
  };
}

export async function create(ctx, data) {
  const qty = v.num(data.qty, 'Opening quantity', { max: 100000, int: true });
  const rec = { id: uid('inv'), ...fields(data), qty, dateAdded: todayStr(), updatedAt: nowIso() };
  await ctx.db.append('INVENTORY', [rec]);
  if (qty > 0) await ctx.db.append('INVENTORY_MOVEMENTS', [{ id: uid('mov'), itemId: rec.id, itemName: rec.name, type: 'purchase', qty, unitCost: rec.unitCost, orderId: '', note: 'Opening stock', userName: ctx.user.name, balanceAfter: qty, at: nowIso() }]);
  await audit(ctx, 'inventory.create', 'inventory', rec.id, `Added part ${rec.name} (${qty})`);
  return { data: clean(rec), message: 'Part added' };
}

// Details only: quantity is never edited directly.
export async function update(ctx, data) {
  const id = v.id(data.id, 'Part');
  const rec = await ctx.db.update('INVENTORY', id, fields(data));
  await audit(ctx, 'inventory.update', 'inventory', id, `Updated part ${rec.name}`);
  return { data: clean(rec), message: 'Part updated' };
}

async function move(ctx, item, { type, qty, unitCost, orderId = '', note = '' }) {
  const before = item.qty, balance = item.qty + qty;
  await ctx.db.update('INVENTORY', item.id, { qty: balance, ...(unitCost !== undefined ? { unitCost } : {}) });
  const mov = { id: uid('mov'), itemId: item.id, itemName: item.name, type, qty, unitCost: unitCost ?? item.unitCost, orderId, note, userName: ctx.user.name, balanceAfter: balance, at: nowIso() };
  await ctx.db.append('INVENTORY_MOVEMENTS', [mov]);
  if (qty < 0) await lowStockAlert(ctx, item, before, balance);
  return mov;
}

// Texts the owner once when a part drops to its minimum, and again if it runs out. Never blocks the stock change.
async function lowStockAlert(ctx, item, before, balance) {
  try {
    const min = Number(item.minQty) || 0;
    const crossed = min > 0 && before > min && balance <= min, ranOut = before > 0 && balance <= 0 && min > 0;
    if (!crossed && !ranOut) return;
    const s = await ctx.settings();
    const phone = s.closing_sms_phone || s.business_phone;
    if (s.low_stock_sms === 'no' || !phone) return;
    const state = balance <= 0 ? 'is OUT of stock' : `is low: ${balance} left (minimum ${min})`;
    const message = `${s.business_name || 'DoctorFix'}: ${item.name} ${state}.${item.supplier ? ` Supplier: ${item.supplier}.` : ''} Time to reorder.`;
    await sendManual({ cfg: ctx.cfg, db: ctx.db, user: { name: 'Stock alert' } }, { phone, message, type: 'stock' });
  } catch (e) { console.error('low stock alert failed', e); }
}

// Purchases, corrections and returns.
export async function adjust(ctx, data) {
  const item = await ctx.db.find('INVENTORY', v.id(data.itemId, 'Part'));
  if (!item) throw new ApiError(404, 'Part not found');
  const type = v.oneOf(data.type, ['purchase', 'adjustment', 'return'], 'Movement type');
  let qty = v.num(data.qty, 'Quantity', { min: type === 'adjustment' ? -100000 : 1, max: 100000, int: true, required: true });
  if (!qty) throw new ApiError(400, 'Quantity cannot be zero');
  const note = v.str(data.note, 'Note', { max: 200, required: type === 'adjustment' });
  if (item.qty + qty < 0 && !(data.override && ctx.user.role === 'admin')) throw new ApiError(409, `Only ${item.qty} in stock. Stock cannot go below zero.`);
  let unitCost;
  if (type === 'purchase') {
    const cost = v.num(data.unitCost, 'Unit cost', { max: 1e7, required: true });
    unitCost = item.qty + qty > 0 ? money((item.qty * item.unitCost + qty * cost) / (item.qty + qty)) : cost; // weighted average
    const mov = await move(ctx, item, { type, qty, unitCost, note: note || 'Stock purchase' });
    if (data.recordExpense !== false && cost * qty > 0) {
      await ctx.db.append('EXPENSES', [{ id: uid('exp'), category: 'Spare Parts', description: `Stock purchase: ${item.name} × ${qty}`, amount: money(cost * qty), method: v.oneOf(data.method, PAYMENT_METHODS, 'Payment method', { required: false, fallback: 'Cash' }), date: todayStr(), reference: mov.id, recordedBy: ctx.user.name, createdAt: nowIso(), updatedAt: nowIso() }]);
    }
    await audit(ctx, 'inventory.purchase', 'inventory', item.id, `Bought ${qty} × ${item.name}`);
    return { data: mov, message: `${qty} added to stock` };
  }
  const mov = await move(ctx, item, { type, qty, note });
  await audit(ctx, `inventory.${type}`, 'inventory', item.id, `${type} ${qty > 0 ? '+' : ''}${qty} × ${item.name}`);
  return { data: mov, message: 'Stock updated' };
}

// A technician uses a part on a job: stock goes down and the part is attached to the order.
export async function use(ctx, data) {
  const orderId = v.id(data.orderId, 'Order');
  const order = await ctx.db.find('ORDERS', orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  if (ctx.user.role === 'technician' && order.technicianId !== ctx.user.technicianId) throw new ApiError(403, 'This job is not assigned to you');
  if (['Collected', 'Cancelled'].includes(order.status)) throw new ApiError(409, 'This order is closed');
  const item = await ctx.db.find('INVENTORY', v.id(data.itemId, 'Part'));
  if (!item) throw new ApiError(404, 'Part not found');
  const qty = v.num(data.qty ?? 1, 'Quantity', { min: 1, max: 1000, int: true, required: true });
  if (item.qty < qty && !(data.override && ctx.user.role === 'admin')) throw new ApiError(409, `Only ${item.qty} of "${item.name}" in stock`);
  await move(ctx, item, { type: 'usage', qty: -qty, orderId, note: `Used on ${order.ref}` });
  const row = { id: uid('itm'), orderId, inventoryId: item.id, description: item.name, qty, unitCost: item.unitCost, unitPrice: item.price, recordedBy: ctx.user.name, createdAt: nowIso(), kind: 'part' };
  await ctx.db.append('ORDER_ITEMS', [row]);
  await audit(ctx, 'inventory.use', 'order', orderId, `${qty} × ${item.name} used on ${order.ref}`);
  return { data: clean(row), message: `${qty} × ${item.name} recorded` };
}

// Take a part back off an order (added by mistake): stock goes back up and the charge disappears from the bill.
export async function unuse(ctx, line) {
  const item = line.inventoryId ? await ctx.db.find('INVENTORY', line.inventoryId) : null;
  if (item) await move(ctx, item, { type: 'return', qty: line.qty, orderId: line.orderId, note: 'Removed from order' });
  await ctx.db.remove('ORDER_ITEMS', line.id);
}

export async function movements(ctx, data) {
  let rows = await ctx.db.read('INVENTORY_MOVEMENTS');
  if (data.itemId) rows = rows.filter((m) => m.itemId === data.itemId);
  if (data.orderId) rows = rows.filter((m) => m.orderId === data.orderId);
  if (data.type) rows = rows.filter((m) => m.type === data.type);
  const orders = new Map((await ctx.db.read('ORDERS')).map((o) => [o.id, o.ref]));
  rows = rows.map((m) => ({ ...clean(m), orderRef: orders.get(m.orderId) || '' })).sort((a, b) => b.at.localeCompare(a.at));
  return paginate(rows, v.page({ pageSize: 30, ...data }));
}
