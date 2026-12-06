import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can } from '../core/state.js';
import { money, ago, phoneFmt, initials, downloadCsv, today } from '../core/format.js';
import { pageHead, table, cell, pager, searchInput, select, empty, field, input, textarea } from '../ui/kit.js';
import { modal, toast } from '../ui/overlay.js';
import { go } from '../main.js';

export function customerForm(c, done) {
  const f = h('form', { onsubmit: (e) => e.preventDefault() }, h('div.form-grid',
    field('Full name', input({ name: 'name', value: c?.name || '' })), field('Phone', input({ name: 'phone', value: c?.phone || '', inputmode: 'tel' })),
    field('Alternative phone', input({ name: 'altPhone', value: c?.altPhone || '' })), field('Email', input({ name: 'email', type: 'email', value: c?.email || '' })),
    field('Notes', textarea({ name: 'notes', value: c?.notes || '', rows: 2 }), { full: true })));
  const err = h('div.error'); f.append(err);
  modal({ title: c ? 'Edit customer' : 'Add customer', body: f, footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => {
    const b = e.currentTarget; b.disabled = true; err.textContent = '';
    const data = Object.fromEntries([...f.querySelectorAll('[name]')].map((x) => [x.name, x.value.trim()]));
    try { const r = await api(c ? 'customers.update' : 'customers.create', c ? { id: c.id, ...data } : data); close(); toast(c ? 'Customer updated' : 'Customer added'); done(r); } catch (ex) { err.textContent = ex.message; b.disabled = false; }
  } }, 'Save')] });
}

export default async function () {
  const st = { q: '', page: 1, sort: 'recent' };
  const card = h('div.card');
  async function load() {
    card.replaceChildren(h('div.list', Array.from({ length: 7 }, () => h('div.list-item', h('div.sk', { style: 'flex:1;height:16px' })))));
    try {
      const r = await api('customers.list', { ...st, pageSize: 20 });
      card.replaceChildren(r.items.length ? table({ rows: r.items, onRow: (c) => go(`customers/${c.id}`), columns: [
        { label: 'Customer', render: (c) => h('div.row', h('div.avatar', initials(c.name)), cell(c.name, phoneFmt(c.phone))) },
        { label: 'Orders', right: true, render: (c) => h('span.num', c.orderCount) },
        { label: 'Total spent', right: true, hideMobile: true, render: (c) => h('span.num', money(c.totalSpent)) },
        { label: 'Owing', right: true, render: (c) => h('span.num', { style: c.outstanding > 0 ? 'font-weight:600' : 'color:var(--text-3)' }, c.outstanding > 0 ? money(c.outstanding) : '—') },
        { label: 'Last visit', hideMobile: true, render: (c) => h('span.muted', c.lastOrderAt ? ago(c.lastOrderAt) : '—') },
      ] }) : empty('users', st.q ? 'No matching customers' : 'No customers yet', st.q ? 'Check the spelling or try the phone number.' : 'Customers are added automatically when you create an order.'), pager(r, (p) => { st.page = p; load(); }));
    } catch (e) { card.replaceChildren(empty('circle-alert', 'Could not load customers', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return h('div.stack', pageHead('Customers', 'Everyone you have repaired a device for',
    h('button.btn', { onclick: async () => { const r = await api('customers.list', { page: 1, pageSize: 500 }); downloadCsv(`customers-${today()}.csv`, [['Name', 'Phone', 'Email', 'Orders', 'Total spent', 'Owing'], ...r.items.map((c) => [c.name, c.phone, c.email, c.orderCount, c.totalSpent, c.outstanding])]); } }, icon('download', 16), 'Export CSV'),
    can('customers.write') && h('button.btn.primary', { onclick: () => customerForm(null, (r) => go(`customers/${r.id}`)) }, icon('user-plus', 16), 'Add customer')),
    h('div', h('div.toolbar', searchInput((v) => { st.q = v; st.page = 1; load(); }, 'Search name, phone or email'), h('div.sp'), select([['recent', 'Recent first'], ['name', 'Name A–Z'], ['spent', 'Top spenders'], ['owing', 'Most owing']], st.sort, { class: 'sm', style: 'width:auto;min-width:140px', 'aria-label': 'Sort', onchange: (e) => { st.sort = e.target.value; load(); } })), card));
}
