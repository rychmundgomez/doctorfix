// Orders list: status filters, search, sort, pagination, CSV export.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { money, dateShort, ago, today, downloadCsv, dateOnly } from '../core/format.js';
import { pageHead, region, statusBadge, payBadge, table, cell, pager, searchInput, select, empty } from '../ui/kit.js';
import { query, go } from '../main.js';

const FILTERS = ['Active', 'Received', 'Awaiting Diagnosis', 'Awaiting Customer Approval', 'In Progress', 'Awaiting Parts', 'Quality Check', 'Ready for Collection', 'Collected', 'Cancelled', 'All'];

export default async function ({ user }) {
  const tech = user.role === 'technician';
  const q = query();
  const st = { status: q.get('status') || 'Active', q: '', page: 1, sort: 'newest', paymentStatus: '' };
  const filters = h('div.filters', { role: 'group', 'aria-label': 'Status filter' });
  const list = h('div.card');
  let counts = {};
  const paintFilters = () => filters.replaceChildren(...(tech ? ['Active', 'Ready for Collection', 'Collected', 'All'] : FILTERS).map((f) => h('button.pill-btn', { 'aria-pressed': String(st.status === f), onclick: () => { st.status = f; st.page = 1; load(); } }, f === 'Active' ? 'Active' : f, counts[f] != null && h('span.n', counts[f]))));
  async function load() {
    paintFilters();
    list.replaceChildren(h('div.list', Array.from({ length: 7 }, () => h('div.list-item', h('div.sk', { style: 'flex:1;height:16px' })))));
    try {
      const r = await api('orders.list', { ...st, pageSize: 20 });
      counts = r.counts; paintFilters();
      list.replaceChildren(
        r.items.length ? table({
          rows: r.items, onRow: (o) => go(`orders/${o.id}`),
          columns: [
            { label: 'Order', render: (o) => h('span.ref', o.ref) },
            { label: 'Device', render: (o) => cell(o.device, o.reportedProblem?.slice(0, 48)) },
            { label: 'Customer', hideMobile: tech, render: (o) => cell(o.customer?.name, tech ? null : ago(o.receivedAt)) },
            { label: 'Status', render: (o) => statusBadge(o.status) },
            ...(tech ? [{ label: 'Due', render: (o) => dateShort(o.expectedDate) }] : [
              { label: 'Payment', render: (o) => payBadge(o.paymentStatus), hideMobile: true },
              { label: 'Total', right: true, render: (o) => h('span.num', o.total ? money(o.total) : '—') },
              { label: 'Balance', right: true, render: (o) => h('span.num', { style: o.balance > 0 ? 'font-weight:600' : 'color:var(--text-3)' }, o.balance > 0 ? money(o.balance) : '—') },
              { label: 'Due', hideMobile: true, render: (o) => h('span', { style: o.expectedDate && o.expectedDate < today() && !['Collected', 'Cancelled', 'Ready for Collection'].includes(o.status) ? 'color:var(--danger);font-weight:500' : '' }, dateShort(o.expectedDate)) },
            ]),
          ],
        }) : empty('clipboard-list', st.q ? 'No matching orders' : 'No orders here', st.q ? 'Try a different name, phone number, order number or IMEI.' : 'Orders in this status will appear here.', can('orders.write') && !st.q && h('a.btn.primary', { href: '#/orders/new' }, icon('plus', 16), 'New order')),
        pager(r, (p) => { st.page = p; load(); }));
    } catch (e) { list.replaceChildren(empty('circle-alert', 'Could not load orders', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  const exportCsv = async () => {
    const r = await api('orders.list', { ...st, page: 1, pageSize: 500 });
    downloadCsv(`orders-${today()}.csv`, [['Order', 'Received', 'Customer', 'Phone', 'Device', 'Service', 'Status', 'Payment', 'Total', 'Paid', 'Balance'], ...r.items.map((o) => [o.ref, o.receivedAt.slice(0, 10), o.customer?.name, o.customer?.phone, o.device, o.repairService, o.status, o.paymentStatus, o.total, o.net, o.balance])]);
  };
  const root = h('div.stack',
    pageHead(tech ? 'My jobs' : 'Orders', tech ? 'Devices assigned to you' : 'Every repair, from drop-off to collection',
      !tech && h('button.btn', { onclick: exportCsv }, icon('download', 16), 'Export CSV'),
      can('orders.write') && h('a.btn.primary', { href: '#/orders/new' }, icon('plus', 16), 'New order')),
    h('div', filters,
      h('div.toolbar', searchInput((v) => { st.q = v; st.page = 1; load(); }, 'Search order no., name, phone, device, IMEI'),
        h('div.sp'),
        !tech && select([['', 'All payments'], 'Unpaid', 'Partially Paid', 'Fully Paid'], '', { class: 'sm', style: 'width:auto;min-width:140px', 'aria-label': 'Payment filter', onchange: (e) => { st.paymentStatus = e.target.value; st.page = 1; load(); } }),
        select([['newest', 'Newest first'], ['oldest', 'Oldest first'], ['expected', 'Due soonest']], st.sort, { class: 'sm', style: 'width:auto;min-width:140px', 'aria-label': 'Sort', onchange: (e) => { st.sort = e.target.value; load(); } })),
      list));
  load();
  void state; void dateOnly; void region;
  return root;
}
