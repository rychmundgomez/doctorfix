// Business expenses. Deleting is limited to administrators and is always audited.
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../constants.js';
import { ApiError, nowIso, uid, money, sumMoney, todayStr } from '../helpers.js';
import { v, paginate } from '../validation.js';
import { audit, clean } from './core.js';

export async function list(ctx, data) {
  let rows = await ctx.db.read('EXPENSES');
  if (data.from) rows = rows.filter((e) => e.date >= data.from);
  if (data.to) rows = rows.filter((e) => e.date <= data.to);
  if (data.category) rows = rows.filter((e) => e.category === data.category);
  const q = String(data.q || '').trim().toLowerCase();
  if (q) rows = rows.filter((e) => [e.description, e.reference, e.category, e.recordedBy].join(' ').toLowerCase().includes(q));
  rows = rows.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const byCategory = EXPENSE_CATEGORIES.map((c) => ({ category: c, total: sumMoney(rows.filter((e) => e.category === c), (e) => e.amount) })).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  return { ...paginate(rows.map(clean), v.page(data)), total: sumMoney(rows, (e) => e.amount), byCategory, categories: EXPENSE_CATEGORIES };
}

function fields(data) {
  const date = v.date(data.date, 'Date') || todayStr();
  if (date > todayStr()) throw new ApiError(400, 'The date cannot be in the future');
  return {
    category: v.oneOf(data.category, EXPENSE_CATEGORIES, 'Category'), description: v.str(data.description, 'Description', { required: true, max: 200 }),
    amount: v.num(data.amount, 'Amount', { min: 0.01, max: 1e7, required: true }), method: v.oneOf(data.method, PAYMENT_METHODS, 'Payment method', { required: false, fallback: 'Cash' }),
    date, reference: v.str(data.reference, 'Reference / notes', { max: 200 }),
  };
}

export async function create(ctx, data) {
  const rec = { id: uid('exp'), ...fields(data), recordedBy: ctx.user.name, createdAt: nowIso(), updatedAt: nowIso() };
  await ctx.db.append('EXPENSES', [rec]);
  await audit(ctx, 'expense.create', 'expense', rec.id, `${rec.category}: GHS ${money(rec.amount).toFixed(2)} (${rec.description})`);
  return { data: clean(rec), message: 'Expense recorded' };
}

export async function update(ctx, data) {
  const id = v.id(data.id, 'Expense');
  const rec = await ctx.db.update('EXPENSES', id, fields(data));
  await audit(ctx, 'expense.update', 'expense', id, `Edited expense: ${rec.description}`);
  return { data: clean(rec), message: 'Expense updated' };
}

export async function remove(ctx, data) {
  const id = v.id(data.id, 'Expense');
  const cur = await ctx.db.find('EXPENSES', id);
  if (!cur) throw new ApiError(404, 'Expense not found');
  await ctx.db.remove('EXPENSES', id);
  await audit(ctx, 'expense.delete', 'expense', id, `Deleted expense: ${cur.description} (GHS ${cur.amount.toFixed(2)})`, clean(cur));
  return { data: { id }, message: 'Expense deleted' };
}
