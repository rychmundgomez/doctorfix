import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { money, dateTime, num } from '../core/format.js';
import { pageHead, table, cell, pager, searchInput, select, empty, kpiStrip, badge, field, input, moneyInput, textarea } from '../ui/kit.js';
import { modal, toast } from '../ui/overlay.js';

const val = (el) => (el.querySelector ? el.querySelector('input')?.value ?? el.value : el.value);

function partForm(p, cats, done) {
  const f = h('form', { onsubmit: (e) => e.preventDefault() }, h('div.form-grid',
    field('Part name', input({ name: 'name', value: p?.name || '', placeholder: 'iPhone 11 screen (OLED)' }), { full: true }), field('Compatible with', input({ name: 'compatible', value: p?.compatible || '' })), field('Category', select(cats, p?.category || 'Other', { name: 'category' })),
    field('Purchase cost', moneyInput({ name: 'unitCost', value: p?.unitCost ?? '' })), field('Selling price', moneyInput({ name: 'price', value: p?.price ?? '' })),
    field('Minimum stock', input({ name: 'minQty', type: 'number', min: 0, value: p?.minQty ?? 2 }), { hint: 'You are warned at or below this number' }), field('Supplier', input({ name: 'supplier', value: p?.supplier || '' })),
    !p && field('Opening stock', input({ name: 'qty', type: 'number', min: 0, value: 0 }))));
  const err = h('div.error'); f.append(err);
  modal({ title: p ? 'Edit part' : 'Add part', body: f, footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; err.textContent = ''; const data = Object.fromEntries([...f.querySelectorAll('[name]')].map((x) => [x.name, x.value.trim()])); try { await api(p ? 'inventory.update' : 'inventory.create', p ? { id: p.id, ...data } : data); close(); toast('Saved'); done(); } catch (ex) { err.textContent = ex.message; b.disabled = false; } } }, 'Save')] });
}

function stockForm(p, done) {
  const type = select([['purchase', 'Stock purchase (adds stock)'], ['adjustment', 'Correction (+ or −)'], ['return', 'Returned to stock']], 'purchase', { name: 'type' });
  const qty = input({ name: 'qty', type: 'number', value: 1 });
  const cost = moneyInput({ name: 'unitCost', value: p.unitCost || '' });
  const note = input({ name: 'note', placeholder: 'Reason' });
  const wCost = field('Cost per unit', cost, { hint: 'Also recorded as a Spare Parts expense' });
  const wNote = field('Note', note);
  const err = h('div.error');
  const sync = () => { wCost.hidden = type.value !== 'purchase'; };
  type.addEventListener('change', sync); sync();
  modal({ title: 'Update stock', sub: `${p.name} · ${p.qty} in stock`, body: h('div.stack-sm', field('What happened', type), field('Quantity', qty), wCost, wNote, err),
    footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; err.textContent = ''; try { await api('inventory.adjust', { itemId: p.id, type: type.value, qty: Number(qty.value), unitCost: Number(val(cost)) || 0, note: note.value.trim() }); close(); toast('Stock updated'); done(); } catch (ex) { err.textContent = ex.message; b.disabled = false; } } }, 'Save')] });
}

async function history(p) {
  const body = h('div', h('div.sk', { style: 'height:120px' }));
  modal({ title: 'Stock history', sub: p.name, body, wide: true });
  try { const r = await api('inventory.movements', { itemId: p.id, pageSize: 30 }); body.replaceChildren(r.items.length ? table({ rows: r.items, columns: [{ label: 'When', render: (m) => dateTime(m.at) }, { label: 'Type', render: (m) => badge(m.type, m.qty > 0 ? 'green' : 'slate', true) }, { label: 'Qty', right: true, render: (m) => h('span.num', `${m.qty > 0 ? '+' : ''}${m.qty}`) }, { label: 'Balance', right: true, render: (m) => h('span.num', m.balanceAfter) }, { label: 'By', hideMobile: true, render: (m) => m.userName }, { label: 'Note', hideMobile: true, render: (m) => h('span.muted', m.note) }] }) : empty('history', 'No movements yet')); } catch (e) { body.replaceChildren(h('div.error', e.message)); }
}

export default async function () {
  const st = { q: '', page: 1, category: '', lowOnly: false };
  const card = h('div.card'), kp = h('div');
  let cats = state.meta.inventoryCategories || [];
  async function load() {
    card.replaceChildren(h('div.list', Array.from({ length: 6 }, () => h('div.list-item', h('div.sk', { style: 'flex:1;height:16px' })))));
    try {
      const r = await api('inventory.list', { ...st, pageSize: 25 }); cats = r.categories || cats;
      kp.replaceChildren(kpiStrip([{ label: 'Parts', value: r.summary.items }, { label: 'Units in stock', value: r.summary.units }, { label: 'Stock value (cost)', value: r.summary.valueAtCost, format: 'money' }, { label: 'Low stock', value: r.summary.lowStock, foot: r.summary.lowStock ? 'reorder soon' : 'all healthy' }]));
      card.replaceChildren(r.items.length ? table({ rows: r.items, columns: [
        { label: 'Part', render: (i) => cell(i.name, i.compatible || i.category) },
        { label: 'In stock', right: true, render: (i) => h('span.row', { style: 'justify-content:flex-end;gap:8px' }, i.low && badge(i.qty === 0 ? 'Out' : 'Low', i.qty === 0 ? 'red' : 'amber', true), h('span.num', { style: 'font-weight:600' }, i.qty)) },
        { label: 'Cost', right: true, hideMobile: true, render: (i) => h('span.num', money(i.unitCost)) }, { label: 'Price', right: true, hideMobile: true, render: (i) => h('span.num', money(i.price)) },
        { label: 'Supplier', hideMobile: true, render: (i) => h('span.muted', i.supplier || '—') },
        { label: '', right: true, render: (i) => h('div.row', { style: 'justify-content:flex-end;gap:4px' }, can('inventory.stock') && h('button.btn.sm', { onclick: (e) => { e.stopPropagation(); stockForm(i, load); } }, 'Stock'), h('button.btn.ghost.sm.icon-only', { 'aria-label': 'History', title: 'History', onclick: () => history(i) }, icon('history', 15)), can('inventory.manage') && h('button.btn.ghost.sm.icon-only', { 'aria-label': 'Edit', onclick: () => partForm(i, cats, load) }, icon('pencil', 15))) },
      ] }) : empty('package', 'No parts found', st.q || st.lowOnly ? 'Try clearing the filters.' : 'Add the screens, batteries and parts you keep in stock.', can('inventory.manage') && !st.q && h('button.btn.primary', { onclick: () => partForm(null, cats, load) }, 'Add part')), pager(r, (p) => { st.page = p; load(); }));
    } catch (e) { card.replaceChildren(empty('circle-alert', 'Could not load inventory', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return h('div.stack', pageHead('Inventory', 'Spare parts. Every change to stock is recorded with who and why.', can('inventory.manage') && h('button.btn.primary', { onclick: () => partForm(null, cats, load) }, icon('package-plus', 16), 'Add part')), kp,
    h('div', h('div.toolbar', searchInput((v) => { st.q = v; st.page = 1; load(); }, 'Search part, device or supplier'), h('div.sp'), select([['', 'All categories'], ...(state.meta.inventoryCategories || [])], '', { class: 'sm', style: 'width:auto', 'aria-label': 'Category', onchange: (e) => { st.category = e.target.value; st.page = 1; load(); } }), h('button.pill-btn', { 'aria-pressed': 'false', onclick: (e) => { st.lowOnly = !st.lowOnly; e.currentTarget.setAttribute('aria-pressed', String(st.lowOnly)); st.page = 1; load(); } }, icon('triangle-alert', 14), 'Low stock only')), card));
}
void num; void textarea;
