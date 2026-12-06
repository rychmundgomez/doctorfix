// Dashboard: what needs attention now, then the numbers.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can } from '../core/state.js';
import { money, moneyShort, ago, dateShort, dateOnly, today } from '../core/format.js';
import { pageHead, kpiStrip, region, statusBadge, empty, badge, skeletonBlock, select, input } from '../ui/kit.js';
import { lineChart, barChart, donut } from '../ui/charts.js';

const RANGES = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom']];
const SC = { Received: '#2457c6', 'Awaiting Diagnosis': '#5b83d6', 'Awaiting Customer Approval': '#b36b00', Approved: '#6a3cc4', 'Awaiting Parts': '#d29a3a', 'In Progress': '#8b5fe0', 'Quality Check': '#a98aea', 'Ready for Collection': '#138a00', Collected: '#8b8b96', Cancelled: '#c4c4cc' };

export default async function ({ user }) {
  const st = { range: 'month', from: '', to: '' };
  const body = h('div.stack');
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Period' }, RANGES.filter((r) => r[0] !== 'custom').map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === st.range), onclick: () => { st.range = k; paintSeg(); load(); } }, l)));
  const paintSeg = () => [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(RANGES[i][0] === st.range)));
  const hour = new Date().getUTCHours();
  const hello = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${user.name.split(' ')[0]}`;
  const root = h('div.stack', pageHead(hello, dateOnly(today()) + ' · here is how the shop is doing', seg), body);

  async function load() {
    body.replaceChildren(h('div.kpis', { style: 'height:112px' }), skeletonBlock(300));
    try {
      const [o, a] = await Promise.all([api('dashboard.overview', st), api('dashboard.analytics', st)]);
      body.replaceChildren(...view(o, a));
    } catch (e) { body.replaceChildren(empty('circle-alert', 'Could not load the dashboard', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return root;
}

function view(o, a) {
  const k = o.kpis;
  const rows = [];
  const label = { today: 'today', week: 'this week', month: 'this month', year: 'this year' }[o.range.range] || 'in period';
  rows.push(kpiStrip([
    { label: `Collected ${label}`, value: k.collected, format: 'money', delta: k.collectedChange, foot: k.collectedChange == null ? 'nothing to compare yet' : 'vs previous period' },
    { label: 'Outstanding balances', value: k.outstanding, format: 'money', foot: `${k.outstandingCount} order${k.outstandingCount === 1 ? '' : 's'} owing` },
    { label: 'Orders received', value: k.ordersInRange, delta: k.ordersChange, foot: `${k.ordersToday} today` },
    { label: 'Active repairs', value: k.active, foot: `${k.awaitingCollection} ready for pickup` },
  ]));
  rows.push(kpiStrip([
    { label: 'Awaiting diagnosis', value: k.awaitingDiagnosis },
    { label: 'In repair', value: k.inRepair },
    { label: 'Expenses', value: k.expenses, format: 'money', delta: k.expensesChange, invert: true },
    { label: 'Net profit (cash)', value: k.netProfit, format: 'money', foot: 'collected − expenses' },
  ], '.sec'));

  rows.push(h('div.grid.main-side',
    h('div.card', h('div.card-head', h('h2', 'Revenue collected'), h('span.meta', `${dateShort(o.range.from)} – ${dateShort(o.range.to)}`)), h('div.card-body', lineChart(a.revenue, { height: 250 }))),
    h('div.card', h('div.card-head', h('h2', 'Needs attention'), o.attention.length ? badge(String(o.attention.length), 'amber', true) : null),
      o.attention.length ? h('div.list', o.attention.slice(0, 6).map((x) => h('a.list-item.click', { href: `#/orders/${x.id}` },
        h('div.grow', h('div.t.truncate', `${x.ref} · ${x.device}`), h('div.s', `${x.customer} · ${x.reason}`)), badge(x.level === 'high' ? 'Overdue' : 'Stalled', x.level === 'high' ? 'red' : 'amber', true))))
        : empty('circle-check', 'All clear', 'No overdue or stalled repairs.'))));

  rows.push(h('div.grid.c2',
    h('div.card', h('div.card-head', h('h2', 'Recent orders'), h('a.btn.ghost.sm', { href: '#/orders' }, 'View all', icon('arrow-right', 14))),
      o.recentOrders.length ? h('div.list', o.recentOrders.slice(0, 6).map((x) => h('a.list-item.click', { href: `#/orders/${x.id}` },
        h('div.grow', h('div.t.truncate', x.device), h('div.s.truncate', `${x.ref} · ${x.customer} · ${ago(x.receivedAt)}`)), statusBadge(x.status)))) : empty('clipboard-list', 'No orders yet', 'New repairs will show up here.', can('orders.write') && h('a.btn.primary', { href: '#/orders/new' }, 'Create the first order'))),
    h('div.card', h('div.card-head', h('h2', 'Ready for collection'), badge(String(k.awaitingCollection), 'green', true)),
      o.readyForCollection.length ? h('div.list', o.readyForCollection.slice(0, 6).map((x) => h('a.list-item.click', { href: `#/orders/${x.id}` },
        h('div.grow', h('div.t.truncate', x.device), h('div.s.truncate', `${x.ref} · ${x.customer}`)), x.balance > 0 ? h('span.num', { style: 'font-weight:500' }, money(x.balance)) : badge('Paid', 'green', true)))) : empty('check', 'Nothing waiting', 'Finished devices will appear here.'))));

  rows.push(h('div.grid.c3',
    h('div.card', h('div.card-head', h('h2', 'Orders by status')), h('div.card-body', a.statusDistribution.length ? donut(a.statusDistribution.map((s) => ({ label: s.status, value: s.count, color: SC[s.status] || '#8b8b96' })), { center: a.statusDistribution.reduce((s, x) => s + x.count, 0) }) : empty('inbox', 'No data'))),
    h('div.card', h('div.card-head', h('h2', 'Order volume')), h('div.card-body', barChart(a.volume, { height: 190 }))),
    h('div.card', h('div.card-head', h('h2', 'Outstanding payments')),
      o.outstandingPayments.length ? h('div.list', o.outstandingPayments.slice(0, 5).map((x) => h('a.list-item.click', { href: `#/orders/${x.id}` }, h('div.grow', h('div.t.truncate', x.customer), h('div.s', x.ref)), h('span.num', { style: 'font-weight:600' }, money(x.balance))))) : empty('circle-check', 'No balances owing'))));

  if (can('inventory.view') || o.recentTransactions?.length) rows.push(h('div.grid.c2',
    h('div.card', h('div.card-head', h('h2', 'Recent payments'), can('payments.view') && h('a.btn.ghost.sm', { href: '#/payments' }, 'View all', icon('arrow-right', 14))),
      o.recentTransactions.length ? h('div.list', o.recentTransactions.slice(0, 6).map((p) => h('div.list-item', h('div.grow', h('div.t.truncate', p.customerName || 'Customer'), h('div.s', `${p.orderRef} · ${p.method} · ${ago(p.createdAt)}`)), h('span.num', { style: `font-weight:500;color:${p.type === 'refund' ? 'var(--danger)' : 'var(--text)'}` }, `${p.type === 'refund' ? '−' : '+'}${money(p.amount)}`)))) : empty('banknote', 'No payments yet')),
    h('div.card', h('div.card-head', h('h2', 'Low stock'), can('inventory.view') && h('a.btn.ghost.sm', { href: '#/inventory' }, 'Inventory', icon('arrow-right', 14))),
      o.lowStock.length ? h('div.list', o.lowStock.slice(0, 6).map((i) => h('div.list-item', h('div.grow', h('div.t.truncate', i.name), h('div.s.truncate', i.compatible || i.category)), badge(`${i.qty} left`, i.qty === 0 ? 'red' : 'amber', true)))) : empty('package', 'Stock levels are fine'))));
  void moneyShort; void select; void input;
  return rows;
}
