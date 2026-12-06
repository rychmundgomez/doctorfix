// Dashboard: every figure is computed from the real records for the selected period.
import { STATUSES, CLOSED_STATUSES, PAYMENT_METHODS } from '../constants.js';
import { money, sumMoney, addDays, diffDays, groupBy, todayStr } from '../helpers.js';
import { bundle, clean, collectedIn, resolveRange, shapeOrder, isActive } from './core.js';

const pct = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
const slim = (o) => ({ id: o.id, ref: o.ref, device: o.device, customer: o.customer.name, status: o.status, balance: o.balance, total: o.total, receivedAt: o.receivedAt, expectedDate: o.expectedDate, paymentStatus: o.paymentStatus, technician: o.technician?.name || '' });

export async function overview(ctx, data) {
  const r = resolveRange(data);
  const b = await bundle(ctx, ['EXPENSES', 'INVENTORY', 'ACTIVITY_LOGS']);
  const orders = b.ORDERS.map(b.enrich);
  const live = orders.filter((o) => o.status !== 'Cancelled');
  const inR = (iso, from = r.from, to = r.to) => iso && iso.slice(0, 10) >= from && iso.slice(0, 10) <= to;
  const ordersIn = (from, to) => orders.filter((o) => inR(o.receivedAt, from, to));
  const expensesIn = (from, to) => sumMoney(b.EXPENSES.filter((e) => e.date >= from && e.date <= to), (e) => e.amount);

  const today = r.today;
  const weekFrom = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const collected = collectedIn(b.PAYMENTS, r.from, r.to);
  const prevCollected = collectedIn(b.PAYMENTS, r.prevFrom, r.prevTo);
  const expenses = expensesIn(r.from, r.to);
  const prevExpenses = expensesIn(r.prevFrom, r.prevTo);
  const inRange = ordersIn(r.from, r.to);
  const prevRange = ordersIn(r.prevFrom, r.prevTo);
  const collectedOrders = orders.filter((o) => o.status === 'Collected' && inR(o.collectedAt));
  const count = (...s) => orders.filter((o) => s.includes(o.status)).length;

  const kpis = {
    totalOrders: orders.length,
    ordersToday: ordersIn(today, today).length,
    ordersInRange: inRange.length,
    ordersPrev: prevRange.length,
    ordersChange: pct(inRange.length, prevRange.length),
    awaitingDiagnosis: count('Received'),
    inRepair: count('In Progress'),
    awaitingCollection: count('Ready for Collection'),
    completed: collectedOrders.length,
    cancelled: orders.filter((o) => o.status === 'Cancelled' && inR(o.updatedAt)).length,
    active: orders.filter(isActive).length,
    collectedToday: collectedIn(b.PAYMENTS, today, today),
    collectedWeek: collectedIn(b.PAYMENTS, weekFrom, today),
    collectedMonth: collectedIn(b.PAYMENTS, `${today.slice(0, 7)}-01`, today),
    collected,
    collectedPrev: prevCollected,
    collectedChange: pct(collected, prevCollected),
    invoiced: sumMoney(inRange.filter((o) => o.status !== 'Cancelled'), (o) => o.total),
    outstanding: sumMoney(live, (o) => o.balance),
    outstandingCount: live.filter((o) => o.balance > 0).length,
    expenses,
    expensesPrev: prevExpenses,
    expensesChange: pct(expenses, prevExpenses),
    netProfit: money(collected - expenses),
    avgRepairValue: collectedOrders.length ? money(sumMoney(collectedOrders, (o) => o.total) / collectedOrders.length) : 0,
  };

  const attention = [];
  for (const o of orders.filter(isActive)) {
    if (o.expectedDate && o.expectedDate < today && o.status !== 'Ready for Collection') attention.push({ ...slim(o), reason: `Overdue by ${diffDays(today, o.expectedDate)} day(s)`, level: 'high' });
    else if (o.status === 'Ready for Collection' && o.completedAt && diffDays(today, o.completedAt.slice(0, 10)) >= 3) attention.push({ ...slim(o), reason: `Waiting for pickup ${diffDays(today, o.completedAt.slice(0, 10))} days`, level: 'medium' });
  }
  attention.sort((x, y) => (x.level === y.level ? 0 : x.level === 'high' ? -1 : 1));

  const recent = orders.slice().sort((x, y) => y.receivedAt.localeCompare(x.receivedAt));
  const pays = b.PAYMENTS.slice().sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, 8).map((p) => ({ ...clean(p), orderRef: b.ORDERS.find((o) => o.id === p.orderId)?.ref || '', customerName: b.cust.get(p.customerId)?.name || '' }));

  return {
    range: { range: r.range, from: r.from, to: r.to, prevFrom: r.prevFrom, prevTo: r.prevTo },
    kpis,
    attention: attention.slice(0, 8),
    recentOrders: recent.slice(0, 8).map(slim),
    readyForCollection: recent.filter((o) => o.status === 'Ready for Collection').slice(0, 8).map(slim),
    outstandingPayments: live.filter((o) => o.balance > 0).sort((x, y) => y.balance - x.balance).slice(0, 8).map(slim),
    recentTransactions: pays,
    lowStock: b.INVENTORY.filter((i) => i.qty <= i.minQty).sort((x, y) => x.qty - y.qty).slice(0, 8).map(clean),
    activity: b.ACTIVITY_LOGS.filter((l) => l.action !== 'order.note' || true).slice(-10).reverse().map(({ id, at, userName, action, summary }) => ({ id, at, userName, action, summary })),
  };
}

export async function analytics(ctx, data) {
  const r = resolveRange(data);
  const b = await bundle(ctx);
  const orders = b.ORDERS.map(b.enrich);
  const monthly = r.days > 92;
  const keys = [];
  if (monthly) {
    for (let d = new Date(`${r.from.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 10) <= r.to; d.setUTCMonth(d.getUTCMonth() + 1)) keys.push(d.toISOString().slice(0, 7));
  } else {
    for (let i = 0; i < r.days; i++) keys.push(addDays(r.from, i));
  }
  const bucket = (iso) => (monthly ? iso.slice(0, 7) : iso.slice(0, 10));
  const rev = Object.fromEntries(keys.map((k) => [k, 0]));
  const vol = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const p of b.PAYMENTS) {
    const d = p.createdAt.slice(0, 10);
    if (d < r.from || d > r.to) continue;
    rev[bucket(p.createdAt)] = money((rev[bucket(p.createdAt)] || 0) + (p.type === 'refund' ? -p.amount : p.amount));
  }
  for (const o of orders) if (o.receivedAt.slice(0, 10) >= r.from && o.receivedAt.slice(0, 10) <= r.to) vol[bucket(o.receivedAt)] += 1;
  const methods = groupBy(b.PAYMENTS.filter((p) => p.createdAt.slice(0, 10) >= r.from && p.createdAt.slice(0, 10) <= r.to), (p) => p.method);
  return {
    granularity: monthly ? 'month' : 'day',
    revenue: keys.map((k) => ({ key: k, value: rev[k] })),
    volume: keys.map((k) => ({ key: k, value: vol[k] })),
    statusDistribution: STATUSES.map((s) => ({ status: s, count: orders.filter((o) => o.status === s && (!CLOSED_STATUSES.includes(s) || o.updatedAt.slice(0, 10) >= r.from)).length })).filter((x) => x.count > 0),
    paymentBreakdown: PAYMENT_METHODS.map((m) => ({ method: m, total: money(sumMoney((methods.get(m) || []).filter((p) => p.type !== 'refund'), (p) => p.amount) - sumMoney((methods.get(m) || []).filter((p) => p.type === 'refund'), (p) => p.amount)) })).filter((x) => x.total !== 0),
  };
}
// When the shop is busy: orders received and payments taken, by weekday and hour, over the last 12 weeks (Accra time == UTC).
export async function busy(ctx) {
  const b = await bundle(ctx);
  const from = addDays(todayStr(), -83);
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  const add = (iso) => {
    if (!iso || iso.slice(0, 10) < from) return;
    const d = new Date(iso); if (Number.isNaN(+d)) return;
    grid[(d.getUTCDay() + 6) % 7][d.getUTCHours()] += 1;
  };
  b.ORDERS.filter((o) => o.status !== 'Cancelled').forEach((o) => add(o.createdAt || o.receivedAt));
  b.PAYMENTS.filter((p) => !(Number(p.amount) < 0)).forEach((p) => add(p.createdAt));
  let peak = null, total = 0;
  grid.forEach((row, d) => row.forEach((n, hr) => { total += n; if (n > (peak?.n || 0)) peak = { day: d, hour: hr, n }; }));
  return { data: { grid, total, peak, from } };
}

export { shapeOrder };
