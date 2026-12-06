// Reports. Definitions (shown in the UI too):
//   Invoiced  = value of orders received in the period, excluding cancelled orders
//   Collected = actual cash received (payments minus refunds) dated in the period
//   Profit    = Collected - Expenses  (cash basis, an estimate: it does not value parts stock)
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, REPAIR_SERVICES } from '../constants.js';
import { money, sumMoney, groupBy, weekStart, diffDays } from '../helpers.js';
import { bundle, collectedIn, resolveRange } from './core.js';

const rangeOf = (data) => resolveRange({ range: data.range || 'month', from: data.from, to: data.to });
const within = (iso, r) => iso && iso.slice(0, 10) >= r.from && iso.slice(0, 10) <= r.to;
const group = (list, keyFn, valFn) => {
  const out = [];
  for (const [k, rows] of groupBy(list, keyFn)) out.push({ key: k || 'Unspecified', count: rows.length, ...valFn(rows) });
  return out.sort((a, b) => (b.invoiced ?? b.count) - (a.invoiced ?? a.count));
};

export async function sales(ctx, data) {
  const r = rangeOf(data);
  const b = await bundle(ctx);
  const orders = b.ORDERS.map(b.enrich).filter((o) => within(o.receivedAt, r) && o.status !== 'Cancelled');
  const pays = b.PAYMENTS.filter((p) => within(p.createdAt, r));
  const series = (keyFn) => {
    const m = new Map();
    for (const p of pays) {
      const k = keyFn(p.createdAt.slice(0, 10));
      m.set(k, money((m.get(k) || 0) + (p.type === 'refund' ? -p.amount : p.amount)));
    }
    return [...m].sort(([a], [c]) => a.localeCompare(c)).map(([key, collected]) => ({ key, collected }));
  };
  const val = (rows) => ({ invoiced: sumMoney(rows, (o) => o.total), collected: sumMoney(rows, (o) => o.net) });
  return {
    range: { from: r.from, to: r.to },
    totals: { invoiced: sumMoney(orders, (o) => o.total), collected: collectedIn(b.PAYMENTS, r.from, r.to), orders: orders.length },
    daily: series((d) => d), weekly: series(weekStart), monthly: series((d) => d.slice(0, 7)),
    byService: group(orders, (o) => o.repairService, val), byBrand: group(orders, (o) => o.brand, val), byTechnician: group(orders, (o) => o.technician?.name, val),
  };
}

export async function repairs(ctx, data) {
  const r = rangeOf(data);
  const b = await bundle(ctx);
  const all = b.ORDERS.map(b.enrich);
  const received = all.filter((o) => within(o.receivedAt, r));
  const done = all.filter((o) => within(o.completedAt, r));
  const hours = done.filter((o) => o.receivedAt).map((o) => (Date.parse(o.completedAt) - Date.parse(o.receivedAt)) / 3600000);
  const avgHours = hours.length ? Math.round((hours.reduce((a, c) => a + c, 0) / hours.length) * 10) / 10 : null;
  return {
    range: { from: r.from, to: r.to },
    totals: { received: received.length, completed: all.filter((o) => within(o.collectedAt, r)).length, cancelled: received.filter((o) => o.status === 'Cancelled').length, pending: all.filter((o) => !['Collected', 'Cancelled'].includes(o.status)).length, avgHours, avgDays: avgHours === null ? null : Math.round((avgHours / 24) * 10) / 10 },
    commonFaults: group(received, (o) => o.repairService, (rows) => ({ examples: [...new Set(rows.map((o) => o.reportedProblem.slice(0, 60)))].slice(0, 2).join(' · ') })).map((x) => ({ ...x, invoiced: undefined })),
    topBrands: group(received, (o) => o.brand, () => ({})),
    topModels: group(received, (o) => o.device, () => ({})).slice(0, 10),
  };
}

export async function financial(ctx, data) {
  const r = rangeOf(data);
  const b = await bundle(ctx, ['EXPENSES']);
  const orders = b.ORDERS.map(b.enrich);
  const pays = b.PAYMENTS.filter((p) => within(p.createdAt, r));
  const exp = b.EXPENSES.filter((e) => e.date >= r.from && e.date <= r.to);
  const received = sumMoney(pays.filter((p) => p.type !== 'refund'), (p) => p.amount);
  const refunded = sumMoney(pays.filter((p) => p.type === 'refund'), (p) => p.amount);
  const expenses = sumMoney(exp, (e) => e.amount);
  const invoiced = sumMoney(orders.filter((o) => within(o.receivedAt, r) && o.status !== 'Cancelled'), (o) => o.total);
  const owing = orders.filter((o) => o.balance > 0);
  return {
    range: { from: r.from, to: r.to },
    totals: { invoiced, received, refunded, collected: money(received - refunded), expenses, profit: money(received - refunded - expenses), outstanding: sumMoney(owing, (o) => o.balance), outstandingOrders: owing.length },
    methods: PAYMENT_METHODS.map((m) => ({ key: m, total: money(sumMoney(pays.filter((p) => p.method === m && p.type !== 'refund'), (p) => p.amount) - sumMoney(pays.filter((p) => p.method === m && p.type === 'refund'), (p) => p.amount)) })).filter((x) => x.total !== 0),
    expensesByCategory: EXPENSE_CATEGORIES.map((c) => ({ key: c, total: sumMoney(exp.filter((e) => e.category === c), (e) => e.amount) })).filter((x) => x.total > 0).sort((a, c) => c.total - a.total),
    outstanding: owing.sort((a, c) => c.balance - a.balance).slice(0, 50).map((o) => ({ ref: o.ref, customer: o.customer.name, phone: o.customer.phone, status: o.status, total: o.total, paid: o.net, balance: o.balance, age: diffDays(r.to, o.receivedAt.slice(0, 10)) })),
  };
}

export async function inventory(ctx, data) {
  const r = rangeOf(data);
  const b = await ctx.db.readMany(['INVENTORY', 'INVENTORY_MOVEMENTS']);
  const mov = b.INVENTORY_MOVEMENTS.filter((m) => within(m.at, r));
  const used = new Map();
  for (const m of mov.filter((x) => x.type === 'usage')) {
    const cur = used.get(m.itemId) || { key: m.itemName, qty: 0, cost: 0 };
    cur.qty += -m.qty;
    cur.cost = money(cur.cost + -m.qty * m.unitCost);
    used.set(m.itemId, cur);
  }
  const purchases = mov.filter((m) => m.type === 'purchase' && m.note !== 'Opening stock');
  return {
    range: { from: r.from, to: r.to },
    totals: { items: b.INVENTORY.length, units: b.INVENTORY.reduce((s, i) => s + i.qty, 0), valueAtCost: sumMoney(b.INVENTORY, (i) => i.qty * i.unitCost), valueAtPrice: sumMoney(b.INVENTORY, (i) => i.qty * i.price), purchaseValue: sumMoney(purchases, (m) => m.qty * m.unitCost), partsCost: sumMoney([...used.values()], (u) => u.cost) },
    stock: b.INVENTORY.map((i) => ({ key: i.name, category: i.category, qty: i.qty, minQty: i.minQty, unitCost: i.unitCost, value: money(i.qty * i.unitCost), low: i.qty <= i.minQty })).sort((a, c) => a.key.localeCompare(c.key)),
    lowStock: b.INVENTORY.filter((i) => i.qty <= i.minQty).map((i) => ({ key: i.name, qty: i.qty, minQty: i.minQty, supplier: i.supplier })),
    consumed: [...used.values()].sort((a, c) => c.qty - a.qty),
  };
}
export { REPAIR_SERVICES };
