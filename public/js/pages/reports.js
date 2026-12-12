// Reports: sales, repairs, financial, inventory. Definitions are shown next to the numbers.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { money, dateOnly, num, downloadCsv, today } from '../core/format.js';
import { pageHead, kpiStrip, table, pagedTable, empty, badge, input } from '../ui/kit.js';
import { trendChart, hbars, barChart } from '../ui/charts.js';

const TABS = [['sales', 'Sales'], ['repairs', 'Repairs'], ['financial', 'Financial'], ['inventory', 'Inventory'], ['feedback', 'Feedback']];
const RANGES = [['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['custom', 'Custom']];
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const MON = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const dayLabel = (k) => (k.length === 10 ? [DAY.format(new Date(`${k}T00:00:00Z`)), String(+k.slice(8))] : k.length === 7 ? [MON.format(new Date(`${k}-01T00:00:00Z`)), k.slice(0, 4)] : [k, '']);
const card = (title, ...body) => h('div.card', h('div.card-head', h('h2', title)), h('div.card-body', ...body));
// Ranked list with a share bar: reads cleanly at any width (replaces the cramped 4-column tables).
function rankCard(title, rows) {
  const top = Math.max(1, ...rows.map((x) => Number(x.invoiced) || 0));
  const total = rows.reduce((t, x) => t + (Number(x.invoiced) || 0), 0) || 1;
  const list = [...rows].sort((a, b) => (b.invoiced || 0) - (a.invoiced || 0));
  return h('div.card.rank-card', h('div.card-head', h('h2', title), h('span.rank-legend', h('span', h('i'), 'Collected'), h('span', h('i.inv'), 'Invoiced'))),
    list.length ? h('ol.rank', list.slice(0, 10).map((x) => h('li',
      h('div.rank-top',
        h('div.rank-name', h('b.truncate', x.key || 'Unspecified'), h('span.muted', `${x.count} ${x.count === 1 ? 'order' : 'orders'} · ${Math.round(((Number(x.invoiced) || 0) / total) * 100)}%`)),
        h('div.rank-amt', h('b.num', money(x.collected)), Number(x.collected) !== Number(x.invoiced) && h('span.muted.num', `of ${money(x.invoiced)}`))),
      h('div.rank-bar', h('i', { style: `width:${Math.max(3, ((Number(x.invoiced) || 0) / top) * 100)}%` }), h('i.paid', { style: `width:${Math.max(0, ((Number(x.collected) || 0) / top) * 100)}%` }))))) : empty('inbox', 'No data in this period'));
}

const tableCard = (title, cols, rows, emptyText) => h('div.card', h('div.card-head', h('h2', title)), rows.length ? pagedTable({ columns: cols, rows }, 8) : empty('inbox', emptyText || 'No data in this period'));

export default async function () {
  const st = { tab: 'sales', range: 'month', from: '', to: '' };
  const tabs = h('div.tabs', { role: 'tablist' }, TABS.map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(k === st.tab), onclick: () => { st.tab = k; [...tabs.children].forEach((b, i) => b.setAttribute('aria-selected', String(TABS[i][0] === k))); load(); } }, l)));
  const seg = h('div.seg', RANGES.map(([k, l]) => h('button', { 'aria-pressed': String(k === st.range), onclick: () => { st.range = k; [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(RANGES[i][0] === k))); custom.hidden = k !== 'custom'; if (k !== 'custom') load(); } }, l)));
  const from = input({ type: 'date', class: 'input sm', style: 'width:auto', 'aria-label': 'From' }), to = input({ type: 'date', class: 'input sm', style: 'width:auto', 'aria-label': 'To', value: today() });
  const custom = h('div.row.custom-row', { hidden: true }, from, h('span.muted', 'to'), to, h('button.btn.sm.dark.apply-btn', { 'aria-label': 'Apply dates', onclick: () => { st.from = from.value; st.to = to.value; load(); } }, icon('check', 16), h('span', 'Apply')));
  const body = h('div.stack');
  let exportRows = null;

  async function load() {
    body.replaceChildren(h('div.kpis', { style: 'height:100px' }), h('div.sk', { style: 'height:260px;border-radius:12px' }));
    exportRows = null;
    try { const r = await api(st.tab === 'feedback' ? 'feedback.list' : `reports.${st.tab}`, { range: st.range, from: from.value || st.from, to: to.value || st.to }); body.replaceChildren(...build(st.tab, r)); }
    catch (e) { body.replaceChildren(empty('circle-alert', 'Could not build this report', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }

  function build(tab, r) {
    const note = (t) => h('p.muted', { style: 'font-size:12.5px' }, t);
    const period = h('div.muted', `${dateOnly(r.range.from)} – ${dateOnly(r.range.to)}`);
    if (tab === 'sales') {
      exportRows = [['Group', 'Name', 'Orders', 'Invoiced', 'Collected'], ...['byService', 'byBrand', 'byTechnician'].flatMap((g) => r[g].map((x) => [g.slice(2), x.key, x.count, x.invoiced, x.collected]))];
      const cols = (l) => [{ label: l, render: (x) => x.key }, { label: 'Orders', right: true, render: (x) => h('span.num', x.count) }, { label: 'Invoiced', right: true, render: (x) => h('span.num', money(x.invoiced)) }, { label: 'Collected', right: true, render: (x) => h('span.num', money(x.collected)) }];
      return [period, kpiStrip([{ label: 'Invoiced', value: r.totals.invoiced, format: 'money', foot: 'orders received' }, { label: 'Collected', value: r.totals.collected, format: 'money', foot: 'cash in, net of refunds' }, { label: 'Orders', value: r.totals.orders }, { label: 'Average order', value: r.totals.orders ? r.totals.invoiced / r.totals.orders : 0, format: 'money' }]),
        card('Collected over time', trendChart(r.daily.map((x) => ({ key: x.key, value: x.collected })), { height: 260, label: dayLabel })),
        h('div.grid.c2.rank-grid', rankCard('By service', r.byService), rankCard('By brand', r.byBrand), rankCard('By technician', r.byTechnician)),
        note('Invoiced = value of orders received in the period (cancelled excluded). Collected = payments received minus refunds, by payment date.')];
    }
    if (tab === 'repairs') {
      exportRows = [['Fault / service', 'Count'], ...r.commonFaults.map((x) => [x.key, x.count]), [], ['Brand', 'Count'], ...r.topBrands.map((x) => [x.key, x.count])];
      const t = r.totals;
      return [period, kpiStrip([{ label: 'Received', value: t.received }, { label: 'Collected', value: t.completed }, { label: 'Still pending', value: t.pending }, { label: 'Avg. turnaround', value: 0, foot: t.avgHours == null ? 'no finished jobs' : t.avgHours < 48 ? `${t.avgHours} hours` : `${t.avgDays} days` }]),
        h('div.grid.c2', card('Most common repairs', r.commonFaults.length ? hbars(r.commonFaults.slice(0, 8).map((x) => ({ label: x.key, value: x.count })), { fmt: num }) : empty('wrench', 'No repairs in this period')), card('Top brands', r.topBrands.length ? hbars(r.topBrands.slice(0, 8).map((x) => ({ label: x.key, value: x.count })), { fmt: num }) : empty('smartphone', 'No data'))),
        tableCard('Top models', [{ label: 'Model', render: (x) => x.key }, { label: 'Repairs', right: true, render: (x) => h('span.num', x.count) }], r.topModels), note(`${t.cancelled} cancelled in this period.`)];
    }
    if (tab === 'financial') {
      const t = r.totals;
      exportRows = [['Metric', 'Amount'], ['Invoiced', t.invoiced], ['Received', t.received], ['Refunded', t.refunded], ['Collected (net)', t.collected], ['Expenses', t.expenses], ['Profit (cash basis)', t.profit], ['Outstanding', t.outstanding], [], ['Order', 'Customer', 'Phone', 'Status', 'Total', 'Paid', 'Balance', 'Age (days)'], ...r.outstanding.map((o) => [o.ref, o.customer, o.phone, o.status, o.total, o.paid, o.balance, o.age])];
      return [period, kpiStrip([{ label: 'Collected', value: t.collected, format: 'money', foot: `${money(t.refunded)} refunded` }, { label: 'Expenses', value: t.expenses, format: 'money' }, { label: 'Profit (cash basis)', value: t.profit, format: 'money', foot: 'collected − expenses' }, { label: 'Outstanding', value: t.outstanding, format: 'money', foot: `${t.outstandingOrders} orders` }]),
        h('div.grid.c2', card('Payment methods', r.methods.length ? hbars(r.methods.map((m) => ({ label: m.key, value: m.total }))) : empty('banknote', 'No payments')), card('Expenses by category', r.expensesByCategory.length ? hbars(r.expensesByCategory.map((m) => ({ label: m.key, value: m.total }))) : empty('receipt', 'No expenses'))),
        tableCard('Outstanding balances', [{ label: 'Order', render: (o) => h('a.ref', { href: `#/orders` }, o.ref) }, { label: 'Customer', render: (o) => o.customer }, { label: 'Status', hideMobile: true, render: (o) => badge(o.status, 'slate', true) }, { label: 'Age', right: true, hideMobile: true, render: (o) => `${o.age} d` }, { label: 'Balance', right: true, render: (o) => h('span.num', { style: 'font-weight:600' }, money(o.balance)) }], r.outstanding, 'Nothing owing'),
        note('Profit is an estimate on a cash basis: money collected minus money spent. It does not value parts still in stock.')];
    }
    if (tab === 'feedback') {
      const f = r.summary, stars = (n) => h('span.fb-mini', { 'aria-label': `${n} out of 5` }, [1, 2, 3, 4, 5].map((i) => h('i' + (i <= n ? '.on' : ''), icon('star', 13))));
      exportRows = [['Date', 'Order', 'Customer', 'Technician', 'Rating', 'Comment'], ...r.items.map((x) => [x.createdAt.slice(0, 10), x.ref, x.customer, x.technician, x.rating, x.comment])];
      const ks = kpiStrip([{ label: 'Average rating', value: 0, foot: f.avg == null ? 'no ratings yet' : 'out of 5', icon: 'star' }, { label: 'Responses', value: f.count, foot: 'in this period' }, { label: '5-star', value: f.dist[0].count, foot: f.count ? `${Math.round((f.dist[0].count / f.count) * 100)}% of responses` : '' }, { label: '1-2 star', value: f.dist[3].count + f.dist[4].count, foot: 'worth a call back' }]);
      ks.querySelector('.k-value').textContent = f.avg == null ? '—' : f.avg.toFixed(1);
      return [period, ks,
        h('div.grid.c2', card('Ratings', f.count ? hbars(f.dist.map((d) => ({ label: `${d.rating} star${d.rating === 1 ? '' : 's'}`, value: d.count })), { fmt: num }) : empty('star', 'No feedback yet', 'Customers are asked the day after they collect their device.')),
          card('Latest comments', r.items.length ? h('ol.fb-list', r.items.slice(0, 12).map((x) => h('li', h('div.row.between', { style: 'gap:8px' }, stars(x.rating), h('span.muted', { style: 'font-size:12px' }, dateOnly(x.createdAt))), x.comment && h('p', x.comment), h('div.muted', { style: 'font-size:12.5px' }, `${x.customer} · ${x.device}${x.technician ? ` · ${x.technician}` : ''} · `, h('a.ref', { href: `#/orders/${x.orderId}` }, x.ref))))) : empty('message-square', 'No comments yet'))),
        note('Each customer can rate an order once, using the link in the feedback SMS. Turn it on or off in Settings, Notifications.')];
    }
    const t = r.totals;
    exportRows = [['Part', 'Category', 'Qty', 'Min', 'Unit cost', 'Value'], ...r.stock.map((s) => [s.key, s.category, s.qty, s.minQty, s.unitCost, s.value])];
    return [period, kpiStrip([{ label: 'Parts', value: t.items }, { label: 'Units', value: t.units }, { label: 'Stock value (cost)', value: t.valueAtCost, format: 'money' }, { label: 'Parts used (cost)', value: t.partsCost, format: 'money', foot: 'in this period' }]),
      h('div.grid.c2', card('Most used parts', r.consumed.length ? hbars(r.consumed.slice(0, 8).map((x) => ({ label: x.key, value: x.qty })), { fmt: num }) : empty('package', 'No parts used')), tableCard('Low stock', [{ label: 'Part', render: (x) => x.key }, { label: 'Left', right: true, render: (x) => h('span.num', `${x.qty} / ${x.minQty}`) }, { label: 'Supplier', hideMobile: true, render: (x) => x.supplier || '—' }], r.lowStock, 'Stock levels are fine')),
      tableCard('Stock valuation', [{ label: 'Part', render: (x) => x.key }, { label: 'Qty', right: true, render: (x) => h('span.num', x.qty) }, { label: 'Value', right: true, render: (x) => h('span.num', money(x.value)) }], r.stock)];
  }
  load();
  void barChart;
  return h('div.stack', pageHead('Reports', null, h('button.btn', { onclick: () => exportRows ? downloadCsv(`${st.tab}-report-${today()}.csv`, exportRows) : null }, icon('download', 16), 'Export CSV'), h('button.btn', { onclick: () => window.print() }, icon('printer', 16), 'Print')),
    h('div.row.wrap.between', tabs, h('div.row.wrap', seg, custom)), body);
}
