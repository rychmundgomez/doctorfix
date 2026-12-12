// Technicians and their performance, all computed from real orders.
import { CLOSED_STATUSES, DONE_STATUSES } from '../constants.js';
import { ApiError, nowIso, uid, sumMoney, money } from '../helpers.js';
import { v } from '../validation.js';
import { audit, bundle, clean, resolveRange } from './core.js';

function perf(tech, orders, from, to) {
  const mine = orders.filter((o) => o.technicianId === tech.id);
  const inRange = (iso) => iso && iso.slice(0, 10) >= from && iso.slice(0, 10) <= to;
  const finished = mine.filter((o) => inRange(o.completedAt));
  const hours = finished.filter((o) => o.receivedAt && o.completedAt).map((o) => (Date.parse(o.completedAt) - Date.parse(o.receivedAt)) / 3600000);
  return {
    assigned: mine.filter((o) => o.status !== 'Cancelled').length,
    inProgress: mine.filter((o) => o.status === 'In Progress').length,
    pending: mine.filter((o) => o.status === 'Received').length,
    completed: finished.length,
    avgHours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : null,
    revenue: sumMoney(finished, (o) => o.total),
    collectedJobs: mine.filter((o) => o.status === 'Collected' && inRange(o.collectedAt)).length,
  };
}

export async function list(ctx, data) {
  const b = await bundle(ctx);
  const r = resolveRange({ range: data.range || 'month', from: data.from, to: data.to });
  const orders = b.ORDERS.map(b.enrich);
  return { range: { from: r.from, to: r.to }, items: b.TECHNICIANS.map((t) => ({ ...clean(t), ...perf(t, orders, r.from, r.to) })).sort((a, c) => a.name.localeCompare(c.name)) };
}

export async function performance(ctx, data) {
  const b = await bundle(ctx);
  const r = resolveRange(data);
  const orders = b.ORDERS.map(b.enrich);
  const t = data.id ? b.tech.get(v.id(data.id, 'Technician')) : null;
  if (data.id && !t) throw new ApiError(404, 'Technician not found');
  const techs = t ? [t] : b.TECHNICIANS;
  return {
    range: { from: r.from, to: r.to },
    items: techs.map((x) => ({ id: x.id, name: x.name, ...perf(x, orders, r.from, r.to), jobs: orders.filter((o) => o.technicianId === x.id && !CLOSED_STATUSES.includes(o.status)).slice(0, 25).map((o) => ({ id: o.id, ref: o.ref, device: o.device, status: o.status, expectedDate: o.expectedDate })) })),
  };
}

function fields(data) {
  return {
    name: v.str(data.name, 'Name', { required: true, max: 100 }), phone: v.phone(data.phone, 'Phone', { required: false }), email: v.email(data.email),
    specialisation: v.str(data.specialisation, 'Specialisation', { max: 100 }), dateJoined: v.date(data.dateJoined, 'Date joined'),
    status: v.oneOf(data.status, ['Active', 'Inactive'], 'Employment status', { required: false, fallback: 'Active' }),
    commission: v.num(data.commission ?? 0, 'Commission (%)', { min: 0, max: 100 }),
  };
}

export async function create(ctx, data) {
  const rec = { id: uid('tec'), ...fields(data), createdAt: nowIso(), updatedAt: nowIso() };
  await ctx.db.append('TECHNICIANS', [rec]);
  await audit(ctx, 'technician.create', 'technician', rec.id, `Added technician ${rec.name}`);
  return { data: clean(rec), message: 'Technician added' };
}

export async function update(ctx, data) {
  const id = v.id(data.id, 'Technician');
  const rec = await ctx.db.update('TECHNICIANS', id, fields(data));
  await audit(ctx, 'technician.update', 'technician', id, `Updated technician ${rec.name}`);
  return { data: clean(rec), message: 'Technician updated' };
}
// What each technician earned in a date range: jobs finished in the range x their commission rate, on the basis chosen in Settings
// (labour = workmanship + extra labour; profit = bill minus the cost of parts; total = the whole bill).
export async function commission(ctx, data) {
  const b = await bundle(ctx);
  const r = resolveRange({ range: data.range || 'month', from: data.from, to: data.to });
  const s = await ctx.settings();
  const basis = ['labour', 'profit', 'total'].includes(s.commission_basis) ? s.commission_basis : 'labour';
  const paidOnly = s.commission_paid_only === 'yes';
  const inRange = (iso) => iso && iso.slice(0, 10) >= r.from && iso.slice(0, 10) <= r.to;
  const orders = b.ORDERS.map(b.enrich).filter((o) => o.technicianId && o.status !== 'Cancelled' && inRange(o.completedAt));
  const items = b.TECHNICIANS.map((t) => {
    const rate = Number(t.commission) || 0;
    const jobs = orders.filter((o) => o.technicianId === t.id).sort((x, y) => y.completedAt.localeCompare(x.completedAt)).map((o) => {
      const partsCost = sumMoney((b.itemsBy.get(o.id) || []).filter((i) => !i.kind || i.kind === 'part'), (i) => i.qty * i.unitCost);
      const amount = basis === 'total' ? o.total : basis === 'profit' ? money(o.total - partsCost) : money(o.base + o.labourTotal);
      const counted = !paidOnly || o.balance <= 0;
      return { id: o.id, ref: o.ref, device: o.device, customer: o.customer.name, completedAt: o.completedAt, total: o.total, amount, counted, commission: counted ? money((amount * rate) / 100) : 0 };
    });
    const counted = jobs.filter((j) => j.counted);
    return { id: t.id, name: t.name, status: t.status, rate, jobs: jobs.length, notCounted: jobs.length - counted.length, amount: sumMoney(counted, (j) => j.amount), commission: sumMoney(counted, (j) => j.commission), list: jobs };
  }).filter((t) => t.status === 'Active' || t.jobs).sort((a, c) => c.commission - a.commission || a.name.localeCompare(c.name));
  return { range: { from: r.from, to: r.to }, basis, paidOnly, items, totals: { jobs: items.reduce((n, t) => n + t.jobs, 0), amount: sumMoney(items, (t) => t.amount), commission: sumMoney(items, (t) => t.commission) } };
}
export { DONE_STATUSES, money };
