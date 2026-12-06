import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { money, dateOnly, downloadCsv, today } from '../core/format.js';
import { pageHead, table, cell, pager, searchInput, select, empty, kpiStrip, badge, field, input, moneyInput } from '../ui/kit.js';
import { modal, toast, confirmDialog } from '../ui/overlay.js';
import { hbars } from '../ui/charts.js';

function expForm(e, cats, done) {
  const f = h('form', { onsubmit: (ev) => ev.preventDefault() }, h('div.form-grid',
    field('Category', select(cats, e?.category || cats[0], { name: 'category' })), field('Date', input({ name: 'date', type: 'date', value: e?.date || today(), max: today() })),
    field('Description', input({ name: 'description', value: e?.description || '', placeholder: 'What was it for?' }), { full: true }),
    field('Amount', moneyInput({ name: 'amount', value: e?.amount || '' })), field('Paid by', select(state.meta.paymentMethods || ['Cash'], e?.method || 'Cash', { name: 'method' })),
    field('Reference / notes', input({ name: 'reference', value: e?.reference || '' }), { full: true })));
  const err = h('div.error'); f.append(err);
  modal({ title: e ? 'Edit expense' : 'Record expense', body: f, footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (ev) => { const b = ev.currentTarget; b.disabled = true; err.textContent = ''; const data = Object.fromEntries([...f.querySelectorAll('[name]')].map((x) => [x.name, x.value.trim()])); try { await api(e ? 'expenses.update' : 'expenses.create', e ? { id: e.id, ...data } : data); close(); toast('Saved'); done(); } catch (ex) { err.textContent = ex.message; b.disabled = false; } } }, 'Save')] });
}

export default async function () {
  const st = { q: '', page: 1, category: '', from: '', to: '' };
  const card = h('div.card'), side = h('div'), kp = h('div');
  let cats = state.meta.expenseCategories || [];
  async function load() {
    card.replaceChildren(h('div.list', Array.from({ length: 6 }, () => h('div.list-item', h('div.sk', { style: 'flex:1;height:16px' })))));
    try {
      const r = await api('expenses.list', { ...st, pageSize: 20 }); cats = r.categories || cats;
      const top = r.byCategory[0];
      kp.replaceChildren(kpiStrip([{ label: 'Total in view', value: r.total, format: 'money' }, { label: 'Biggest category', value: top ? top.total : 0, format: 'money', foot: top ? top.category : '—' }, { label: 'Categories used', value: r.byCategory.length }, { label: 'Share of top category', value: top && r.total ? Math.round((top.total / r.total) * 100) : 0, foot: '% of spending' }]));
      side.replaceChildren(h('div.card', h('div.card-head', h('h2', 'By category')), h('div.card-body', r.byCategory.length ? hbars(r.byCategory.map((c) => ({ label: c.category, value: c.total }))) : empty('receipt', 'No expenses'))));
      card.replaceChildren(r.items.length ? table({ rows: r.items, columns: [
        { label: 'Date', render: (x) => h('span.nowrap', dateOnly(x.date)) }, { label: 'Description', render: (x) => cell(x.description, x.reference) }, { label: 'Category', hideMobile: true, render: (x) => badge(x.category, 'slate', true) },
        { label: 'Paid by', hideMobile: true, render: (x) => h('span.muted', x.method) }, { label: 'Amount', right: true, render: (x) => h('span.num', { style: 'font-weight:600' }, money(x.amount)) },
        { label: '', right: true, render: (x) => can('expenses.write') && h('div.row', { style: 'justify-content:flex-end;gap:2px' }, h('button.btn.ghost.sm.icon-only', { 'aria-label': 'Edit', onclick: () => expForm(x, cats, load) }, icon('pencil', 15)), can('expenses.delete') && h('button.btn.ghost.sm.icon-only', { 'aria-label': 'Delete', onclick: async () => { if (await confirmDialog({ title: 'Delete this expense?', message: `${x.description} · ${money(x.amount)}. This is recorded in the activity log.`, confirmLabel: 'Delete', danger: true })) { try { await api('expenses.delete', { id: x.id }); toast('Expense deleted'); load(); } catch (e) { toast(e.message, 'err'); } } } }, icon('trash-2', 15))) },
      ] }) : empty('receipt', 'No expenses recorded', 'Rent, parts, transport and other costs go here so profit is accurate.', can('expenses.write') && h('button.btn.primary', { onclick: () => expForm(null, cats, load) }, 'Record expense')), pager(r, (p) => { st.page = p; load(); }));
    } catch (e) { card.replaceChildren(empty('circle-alert', 'Could not load expenses', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  const exp = async () => { const r = await api('expenses.list', { ...st, page: 1, pageSize: 500 }); downloadCsv(`expenses-${today()}.csv`, [['Date', 'Category', 'Description', 'Method', 'Amount', 'Reference'], ...r.items.map((x) => [x.date, x.category, x.description, x.method, x.amount, x.reference])]); };
  return h('div.stack', pageHead('Expenses', 'What the shop spends. Feeds profit in Reports.', h('button.btn', { onclick: exp }, icon('download', 16), 'Export CSV'), can('expenses.write') && h('button.btn.primary', { onclick: () => expForm(null, cats, load) }, icon('plus', 16), 'Record expense')), kp,
    h('div.grid.main-side', h('div', h('div.toolbar', searchInput((v) => { st.q = v; st.page = 1; load(); }, 'Search expenses'), h('div.sp'), select([['', 'All categories'], ...(state.meta.expenseCategories || [])], '', { class: 'sm', style: 'width:auto', 'aria-label': 'Category', onchange: (e) => { st.category = e.target.value; st.page = 1; load(); } }), input({ type: 'date', class: 'input sm', style: 'width:auto', 'aria-label': 'From', onchange: (e) => { st.from = e.target.value; st.page = 1; load(); } }), input({ type: 'date', class: 'input sm', style: 'width:auto', 'aria-label': 'To', onchange: (e) => { st.to = e.target.value; st.page = 1; load(); } })), card), side));
}
