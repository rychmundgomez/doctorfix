// Dashboard: four numbers, the money chart, and what needs doing.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can } from '../core/state.js';
import { money, ago, dateShort } from '../core/format.js';
import { kpiStrip, statusBadge, empty, badge, skeletonBlock } from '../ui/kit.js';
import { lineChart } from '../ui/charts.js';

const RANGES = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year']];

export default async function () {
  const st = { range: 'month' };
  const body = h('div.stack');
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Period' }, RANGES.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === st.range), onclick: () => { st.range = k; [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(RANGES[i][0] === k))); load(); } }, l)));
  const lead = h('p.lead', '');
  const head = h('div.page-head', h('div', h('h1', 'Dashboard'), lead), h('div.actions', seg));
  async function load() {
    body.replaceChildren(h('div.sk', { style: 'height:104px;border-radius:8px' }), skeletonBlock(300));
    try {
      const [o, a] = await Promise.all([api('dashboard.overview', st), api('dashboard.analytics', { ...st, range: st.range === 'today' ? 'week' : st.range })]);
      lead.textContent = `${dateShort(o.range.from)} – ${dateShort(o.range.to)}, compared with the previous period`;
      body.replaceChildren(...view(o, a));
    } catch (e) { body.replaceChildren(empty('circle-alert', 'Could not load the dashboard', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return h('div.stack', head, body);
}

function view(o, a) {
  const k = o.kpis;
  const label = { today: 'today', week: 'this week', month: 'this month', year: 'this year' }[o.range.range] || '';
  const list = (items, render, emptyNode) => (items.length ? h('div.list', items.slice(0, 5).map(render)) : emptyNode);
  return [
    kpiStrip([
      { label: `Money in ${label}`, value: k.collected, format: 'money', delta: k.collectedChange, foot: k.collectedChange == null ? '' : 'vs previous period' },
      { label: 'Still owed', value: k.outstanding, format: 'money', foot: `${k.outstandingCount} order${k.outstandingCount === 1 ? '' : 's'}` },
      { label: 'In the shop', value: k.active, foot: `${k.ordersToday} new today` },
      { label: 'Ready to collect', value: k.awaitingCollection },
    ], '.hier'),
    h('div.grid.main-side',
      h('div.card', h('div.card-head', h('h2', o.range.range === 'today' ? 'Money in, last 7 days' : 'Money in'), h('span.meta', `${dateShort(a.revenue[0]?.key || o.range.from)} – ${dateShort(a.revenue.at(-1)?.key || o.range.to)}`)), h('div.card-body', lineChart(a.revenue, { height: 260 }))),
      h('div.card', h('div.card-head', h('h2', 'Ready to collect')),
        list(o.readyForCollection, (x) => h('a.list-item.click', { href: `#/orders/${x.id}` }, h('div.grow', h('div.t.truncate', x.device), h('div.s.truncate', x.customer)), x.balance > 0 ? h('span.num', { style: 'font-weight:600' }, money(x.balance)) : badge('Paid', 'green', true)), empty('check', 'Nothing waiting'))),
    ),
    h('div.grid.c2',
      h('div.card', h('div.card-head', h('h2', 'Recent orders'), h('a.btn.ghost.sm', { href: '#/orders' }, 'All orders', icon('arrow-right', 14))),
        list(o.recentOrders, (x) => h('a.list-item.click', { href: `#/orders/${x.id}` }, h('div.grow', h('div.t.truncate', x.device), h('div.s.truncate', `${x.ref} · ${x.customer} · ${ago(x.receivedAt)}`)), x.balance > 0 && x.status !== 'Cancelled' && h('span.num.owed', money(x.balance)), statusBadge(x.status)), empty('clipboard-list', 'No orders yet', 'New repairs show up here.', can('orders.write') && h('a.btn.primary', { href: '#/orders/new' }, 'Create the first order')))),
      h('div.card', h('div.card-head', h('h2', 'Running late'), o.attention.length ? badge(String(o.attention.length), 'red', true) : null),
        list(o.attention, (x) => h('a.list-item.click', { href: `#/orders/${x.id}` }, h('div.grow', h('div.t.truncate', `${x.device}`), h('div.s.truncate', `${x.customer} · ${x.reason}`)), badge('Late', 'red', true)), empty('circle-check', 'All on time')))),
  ];
}
