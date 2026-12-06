// Dashboard: stat cards, the money trend, running totals, recent activity and where the money came from.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { money, moneyShort, num, ago, dateShort } from '../core/format.js';
import { empty, skeletonBlock } from '../ui/kit.js';
import { trendChart, miniBars, bubbles, sparkline } from '../ui/charts.js';

const RANGES = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year']];
const STATUS_COLOUR = { Received: 'var(--c5)', 'In Progress': 'var(--c2)', 'Ready for Collection': 'var(--c3)', Collected: 'var(--c6)', Cancelled: 'var(--c1)' };
const METHOD_COLOUR = ['var(--c3)', 'var(--c0)', 'var(--c2)', 'var(--c5)', 'var(--c4)', 'var(--c6)'];
const sum = (a) => a.reduce((s, x) => s + x, 0);
const running = (a) => { let t = 0; return a.map((x) => (t += x)); };
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const dayLabel = (k) => (k.length === 10 ? [DAY.format(new Date(`${k}T00:00:00Z`)), String(+k.slice(8))] : k.length === 7 ? [new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${k}-01T00:00:00Z`)), k.slice(0, 4)] : [k, '']);

export default async function () {
  const st = { range: 'month' };
  const body = h('div.dash');
  const pick = h('select.select.range', { 'aria-label': 'Period', onchange: (e) => { st.range = e.target.value; load(); } }, RANGES.map(([k, l]) => h('option', { value: k, selected: k === st.range }, l)));
  const head = h('div.page-head', h('div', h('h1', 'Dashboard')), h('div.showing', h('span', 'Showing data for'), pick));
  async function load() {
    body.replaceChildren(h('div.sk', { style: 'height:420px;border-radius:16px;grid-column:1/-1' }), skeletonBlock(300));
    try {
      const [o, a] = await Promise.all([api('dashboard.overview', st), api('dashboard.analytics', { ...st, range: st.range === 'today' ? 'week' : st.range })]);
      body.replaceChildren(...view(o, a, st.range));
    } catch (e) { body.replaceChildren(empty('circle-alert', 'Could not load the dashboard', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return h('div.stack', head, body);
}

function stat(label, value, tone, series, foot) {
  return h('div.card.stat', h('div.stat-main', h('div.stat-label', label), h('div.stat-value.num', h('span.chip.' + tone, icon(tone === 'rose' ? 'clock' : tone === 'sun' ? 'clipboard-list' : 'banknote', 18)), value), foot && h('div.stat-foot', foot)), miniBars(series, { color: `var(--tone-${tone})` }));
}

function view(o, a, range) {
  const k = o.kpis;
  const vol = a.volume.map((x) => x.value), rev = a.revenue.map((x) => x.value);
  const prev = k.collectedChange != null && k.collectedChange > -100 ? k.collected / (1 + k.collectedChange / 100) : null;
  const statusCounts = Object.fromEntries(a.statusDistribution.map((x) => [x.status, x.count]));
  const methods = a.paymentBreakdown.filter((x) => x.total > 0).sort((p, q) => q.total - p.total).map((x, i) => ({ label: x.method, value: x.total, color: METHOD_COLOUR[i % 6] }));
  const billed = k.collected + k.outstanding, paidPct = billed > 0 ? Math.round((k.collected / billed) * 100) : 0;
  const rangeLabel = { today: 'today', week: 'this week', month: 'this month', year: 'this year' }[range];

  const trend = h('div.card.trend-card',
    h('div.card-title', `Money in ${rangeLabel}`),
    h('div.trend-top', h('div.big.num', money(k.collected)), prev != null && h('span.from', `from ${money(Math.round(prev))}`), h('div.sp'),
      k.collectedChange != null && h('div.profit', h('b' + (k.collectedChange >= 0 ? '.up' : '.down'), `${k.collectedChange >= 0 ? '+' : ''}${k.collectedChange}%`), h('span', 'vs previous period'))),
    trendChart(a.revenue, { height: 300, label: dayLabel }));

  const spark = (label, value, series, tone) => h('div.spark-row', sparkline(series, { width: 150, height: 56, color: `var(--tone-${tone})` }), h('div', h('div.sv.num', value), h('div.sl', label)));
  const runCard = h('div.card.pad.run', spark('Money in, running total', moneyShort(k.collected), running(rev), 'leaf'), h('hr'), spark('Orders received, running total', num(sum(vol)), running(vol), 'sun'));
  const progress = h('div.card.pad', h('div.card-title', 'Paid so far'), h('div.pbar-row', h('b.num', `${paidPct}%`), h('div.pbar', h('i', { style: `width:${paidPct}%` }))), h('div.stat-foot', `${money(k.collected)} of ${money(billed)} billed`));

  const dot = (s) => h('span.hdot', { style: `background:${STATUS_COLOUR[s] || 'var(--c6)'}`, title: s });
  const history = h('div.card.hist', h('div.card-head', h('h2', 'Recent orders'), h('a.show', { href: '#/orders' }, 'All orders')),
    o.recentOrders.length ? h('div.hlist', o.recentOrders.slice(0, 6).map((x) => h('a.hrow', { href: `#/orders/${x.id}` }, dot(x.status), h('span.ht', h('b', x.customer), ` · ${x.device}`, h('small', x.status)), h('span.hw', ago(x.receivedAt))))) : empty('clipboard-list', 'No orders yet', 'New repairs show up here.'));

  const recap = h('div.card.recap', h('div.card-head', h('h2', 'Payment methods')),
    methods.length ? [bubbles(methods), h('div.legend', methods.slice(0, 3).map((m) => h('span', h('i', { style: `background:${m.color}` }), m.label)))] : empty('banknote', 'No payments', 'Money received appears here.'),
    h('div.recap-foot', [['Received', statusCounts.Received || 0], ['In progress', statusCounts['In Progress'] || 0], ['Ready', statusCounts['Ready for Collection'] || 0]].map(([l, v]) => h('div', h('b.num', v), h('span', l)))));

  return [
    h('div.col-stats', stat('Orders received', num(sum(vol)), 'sun', vol, `${k.ordersToday} new today`), stat('Money in', moneyShort(k.collected), 'leaf', rev, k.collectedChange == null ? '' : `${k.collectedChange >= 0 ? '+' : ''}${k.collectedChange}% vs previous`), stat('Still owed', moneyShort(k.outstanding), 'rose', a.statusDistribution.map((x) => x.count), `${k.outstandingCount} order${k.outstandingCount === 1 ? '' : 's'} · ${k.awaitingCollection} ready to collect`)),
    trend,
    h('div.col-run', runCard, progress),
    history,
    recap,
  ];
}
