// Dashboard: stat cards, the money trend, running totals, recent activity and where the money came from.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { money, moneyShort, num, ago, dateShort } from '../core/format.js';
import { modal, toast } from '../ui/overlay.js';
import { can, state } from '../core/state.js';
import { empty, skeletonBlock } from '../ui/kit.js';
import { weekPicker } from '../ui/weekpicker.js';
import { trendChart, miniBars, bubbles, sparkline } from '../ui/charts.js';

const RANGES = [['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['custom', 'Custom']];
const STATUS_COLOUR = { Received: 'var(--c5)', 'In Progress': 'var(--c2)', 'Ready for Collection': 'var(--c3)', Collected: 'var(--c6)', Cancelled: 'var(--c1)' };
const METHOD_COLOUR = ['var(--c3)', 'var(--c0)', 'var(--c2)', 'var(--c5)', 'var(--c4)', 'var(--c6)'];
const sum = (a) => a.reduce((s, x) => s + x, 0);
const running = (a) => { let t = 0; return a.map((x) => (t += x)); };
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const dayLabel = (k) => (k.length === 10 ? [DAY.format(new Date(`${k}T00:00:00Z`)), String(+k.slice(8))] : k.length === 7 ? [new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${k}-01T00:00:00Z`)), k.slice(0, 4)] : [k, '']);

export default async function () {
  const st = { range: 'month', from: '', to: '' };
  const body = h('div.dash');
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Period' }, RANGES.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === st.range), onclick: () => { st.range = k; sync(); if (k !== 'custom') load(); else if (st.from && st.to) load(); } }, l)));
  const from = h('input.input', { type: 'date', 'aria-label': 'From' }), to = h('input.input', { type: 'date', 'aria-label': 'To' });
  const custom = h('div.custom-range', { hidden: true }, from, h('span', 'to'), to, h('button.btn.sm.dark', { type: 'button', onclick: () => { st.from = from.value; st.to = to.value; if (st.from && st.to) load(); } }, 'Apply'));
  const sync = () => { [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(RANGES[i][0] === st.range))); custom.hidden = st.range !== 'custom'; };
  const head = h('div.page-head', h('div', h('h1', 'Dashboard')), h('div.showing', h('span', 'Showing data for'), seg, custom, h('button.btn.sm', { type: 'button', onclick: closeDay }, icon('moon', 14), 'Close the day')));
  const pickWeek = (f, t) => { st.range = 'custom'; st.from = f; st.to = t; from.value = f; to.value = t; sync(); load(); };
  async function load() {
    body.replaceChildren(h('div.sk', { style: 'height:420px;border-radius:16px;grid-column:1/-1' }), skeletonBlock(300));
    try {
      const q = st.range === 'custom' ? { range: 'custom', from: st.from, to: st.to } : { range: st.range };
      const [o, a, bz] = await Promise.all([api('dashboard.overview', q), api('dashboard.analytics', { ...q, range: q.range === 'today' ? 'week' : q.range }), api('dashboard.busy', {}).catch(() => null)]);
      body.replaceChildren(...view(o, a, st, pickWeek, bz));
    } catch (e) { body.replaceChildren(empty('circle-alert', 'Could not load the dashboard', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return h('div.stack', head, body);
}

function stat(label, value, tone, series, foot) {
  return h('div.card.stat', h('div.stat-main', h('div.stat-label', label), h('div.stat-value.num', h('span.chip.' + tone, icon(tone === 'rose' ? 'clock' : tone === 'sun' ? 'clipboard-list' : 'banknote', 18)), value), foot && h('div.stat-foot', foot)), miniBars(series, { color: `var(--tone-${tone})` }));
}

function view(o, a, st, pickWeek, bz) {
  const range = st.range;
  const k = o.kpis;
  const vol = a.volume.map((x) => x.value), rev = a.revenue.map((x) => x.value);
  const prev = k.collectedChange != null && k.collectedChange > -100 ? k.collected / (1 + k.collectedChange / 100) : null;
  const statusCounts = Object.fromEntries(a.statusDistribution.map((x) => [x.status, x.count]));
  const methods = a.paymentBreakdown.filter((x) => x.total > 0).sort((p, q) => q.total - p.total).map((x, i) => ({ label: x.method, value: x.total, color: METHOD_COLOUR[i % 6] }));
  const billed = k.collected + k.outstanding, paidPct = billed > 0 ? Math.round((k.collected / billed) * 100) : 0;
  const rangeLabel = { today: 'today', week: 'this week', month: 'this month', year: 'this year' }[range] || `${st.from} to ${st.to}`;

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
    bz && bz.total > 0 && busyCard(bz),
    weekPicker({ from: range === 'custom' ? st.from : '', to: range === 'custom' ? st.to : '', onPick: pickWeek }),
    jobList('Ready to collect', 'package', o.readyForCollection, (x) => `${x.device} · ${ago(x.completedAt || x.receivedAt)}`, 'Nothing waiting for pickup'),
    jobList('Running late', 'clock', o.attention, (x) => x.reason, 'No late or stuck jobs'),
  ];
}

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hr12 = (n) => `${n % 12 || 12}${n < 12 ? 'am' : 'pm'}`;
function busyCard(bz) {
  const H0 = Math.min(23, Number(state.settings?.open_hour ?? 8) || 0), H1 = Math.max(H0 + 1, Math.min(23, Number(state.settings?.close_hour ?? 20) || 20)), hours = Array.from({ length: H1 - H0 + 1 }, (_, i) => H0 + i);
  const max = Math.max(1, ...bz.grid.flatMap((r) => r.slice(H0, H1 + 1)));
  const peak = bz.peak;
  const cell = (n, d, hh) => h('i.hm', { style: `--l:${n ? Math.round(18 + (n / max) * 82) : 0}%`, 'data-n': n ? '1' : '0', title: `${WD[d]} ${hr12(hh)}: ${n} ${n === 1 ? 'job or payment' : 'jobs and payments'}` });
  return h('div.card.busy',
    h('div.card-head', h('h2', 'Busy times'), h('span.muted.hm-sub', 'Last 12 weeks')),
    h('div.hm-wrap',
      h('div.hm-grid', { style: `--cols:${hours.length}` },
        h('span'), ...hours.map((x) => h('span.hm-h', (x - H0) % 2 === 0 ? hr12(x) : '')),
        ...WD.flatMap((w, d) => [h('span.hm-d', w), ...hours.map((hh) => cell(bz.grid[d][hh], d, hh))]))),
    h('div.hm-foot',
      peak ? h('span', 'Busiest: ', h('b', `${WD[peak.day]} ${hr12(peak.hour)}–${hr12((peak.hour + 1) % 24)}`)) : h('span'),
      h('span.hm-legend', 'Quiet', h('i.hm', { style: '--l:18%', 'data-n': '1' }), h('i.hm', { style: '--l:50%', 'data-n': '1' }), h('i.hm', { style: '--l:100%', 'data-n': '1' }), 'Busy')));
}

function jobList(title, ic, items = [], sub, none) {
  return h('div.card.joblist', h('div.card-head', h('h2', title), items.length > 0 && h('span.count', String(items.length))),
    items.length ? h('div.hlist', items.slice(0, 5).map((x) => h('a.hrow', { href: `#/orders/${x.id}` }, h('span.ht', h('b', x.customer), h('small', sub(x))), h('span.hw', x.ref || '')))) : empty(ic, none));
}

// End-of-day summary: cash in by method, jobs moved, what is still owed. Can be texted to the owner.
async function closeDay() {
  let s;
  try { s = await api('dashboard.closing'); } catch (e) { toast(e.message, 'err'); return; }
  const g = (n) => money(n);
  const row = (k, v) => h('div.row.between', { style: 'font-size:14px' }, h('span.sub', k), h('b.num', v));
  modal({ title: 'Close the day', sub: s.day,
    body: h('div.stack-sm', row('Cash in', g(s.collected)), ...s.methods.map((m) => h('div.row.between', { style: 'font-size:13px;padding-left:12px' }, h('span.muted', m.method), h('span.num', g(m.total)))), row('Expenses', g(s.expenses)), h('div.divider'),
      row('Phones received', String(s.received)), row('Repairs finished', String(s.ready)), row('Phones collected', String(s.collectedJobs)), h('div.divider'), row('Still in the shop', String(s.stillOpen)), row('Owed by customers', g(s.owed))),
    footer: (close) => [h('button.btn', { onclick: async () => { try { await navigator.clipboard.writeText(s.text); toast('Copied'); } catch { toast('Could not copy', 'err'); } } }, icon('copy', 14), 'Copy'),
      can('sms.send') && h('button.btn.dark', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { const r = await api('dashboard.sendClosing', {}); toast(r.__message || 'Sent'); close(); } catch (ex) { toast(ex.message, 'err'); b.disabled = false; } } }, icon('send', 14), 'Text to owner')] });
}
