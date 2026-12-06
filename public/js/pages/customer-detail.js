import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can } from '../core/state.js';
import { money, dateOnly, ago, phoneFmt, initials, dateTime } from '../core/format.js';
import { statusBadge, payBadge, kpiStrip, empty, badge, errorState } from '../ui/kit.js';
import { customerForm } from './customers.js';
import { go } from '../main.js';

export default async function ({ params }) {
  const root = h('div.stack');
  async function load() {
    let d;
    try { d = await api('customers.get', { id: params.id }); } catch (e) { root.replaceChildren(errorState(e.message, load)); return; }
    const c = d.customer;
    root.replaceChildren(
      h('div.page-head', h('div.row', { style: 'gap:16px' }, h('div.avatar.lg', initials(c.name)), h('div', h('h1', c.name), h('p.lead', `${phoneFmt(c.phone)}${c.email ? ` · ${c.email}` : ''} · customer since ${dateOnly(c.createdAt)}`))),
        h('div.actions', h('a.btn', { href: `tel:${c.phone}` }, icon('phone', 16), 'Call'), can('customers.write') && h('button.btn', { onclick: () => customerForm(c, load) }, icon('pencil', 16), 'Edit'), can('orders.write') && h('button.btn.primary', { onclick: () => { try { sessionStorage.setItem('df-order-draft', JSON.stringify({ step: 1, key: crypto.randomUUID(), customer: { id: c.id, name: c.name, phone: c.phone, altPhone: c.altPhone || '', email: c.email || '' }, device: { category: 'Phone', brand: '', model: '', imei: '', colour: '', condition: '', accessories: '' }, repair: { reportedProblem: '', repairService: '', notes: '', estimatedCost: '', expectedDate: '', technicianId: '', warrantyDays: '30' }, payment: { amount: '', method: 'Cash', reference: '' } })); } catch {} go('orders/new'); } }, icon('plus', 16), 'New order'))),
      kpiStrip([{ label: 'Orders', value: d.orderCount }, { label: 'Total paid', value: d.totalSpent, format: 'money' }, { label: 'Owing', value: d.outstanding, format: 'money' }, { label: 'Last visit', value: 0, foot: d.lastOrderAt ? ago(d.lastOrderAt) : '—' }]),
      h('div.grid.main-side',
        h('div.card', h('div.card-head', h('h2', 'Repair history')), d.orders.length ? h('div.list', d.orders.map((o) => h('a.list-item.click', { href: `#/orders/${o.id}` }, h('div.grow', h('div.t.truncate', o.device), h('div.s.truncate', `${o.ref} · ${dateOnly(o.receivedAt)} · ${o.repairService || o.reportedProblem?.slice(0, 40)}`)), payBadge(o.paymentStatus), statusBadge(o.status)))) : empty('clipboard-list', 'No repairs yet')),
        h('div.stack',
          h('div.card', h('div.card-head', h('h2', 'Devices')), d.devices.length ? h('div.list', d.devices.map((x) => h('div.list-item', icon('smartphone', 18), h('div.grow', x)))) : empty('smartphone', 'No devices')),
          c.notes ? h('div.card', h('div.card-head', h('h2', 'Notes')), h('div.card-body', c.notes)) : null,
          h('div.card', h('div.card-head', h('h2', 'Messages')), d.sms.length ? h('div.list', d.sms.slice(0, 5).map((s) => h('div.list-item', { style: 'align-items:flex-start' }, h('div.grow', h('div', { style: 'font-size:13px;white-space:pre-line' }, s.message.slice(0, 100) + (s.message.length > 100 ? '…' : '')), h('div.s', dateTime(s.createdAt))), badge(s.status, s.status === 'sent' ? 'green' : 'red', true)))) : empty('message-square', 'No messages sent')))));
  }
  await load();
  return root;
}
