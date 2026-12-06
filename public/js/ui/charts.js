// Hand-rolled SVG charts: line/area, bars, donut. No dependencies.
import { h } from '../core/dom.js';
import { moneyShort, money, num, dateShort } from '../core/format.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, a = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); kids.flat().forEach((k) => k && e.append(k)); return e; };
const niceMax = (m) => { if (m <= 0) return 10; const p = 10 ** Math.floor(Math.log10(m)); const n = m / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
export const PALETTE = ['#17171b', '#fd0b0b', '#2457c6', '#138a00', '#9a5b00', '#6a3cc4', '#8b8b96'];
export const palette = (i) => `var(--c${i % 7})`;
const darkAware = () => document.documentElement.dataset.theme === 'dark';

// area/line chart. data: [{key, value}], fmt for y, label(key) for x
export function lineChart(data, { height = 240, fmt = moneyShort, label = (k) => (k.length === 7 ? k : dateShort(k)), tipFmt = money, color = 'var(--brand-strong)' } = {}) {
  const W = 760, H = height, m = { t: 12, r: 12, b: 28, l: 46 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const x = (i) => m.l + (data.length < 2 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v) => m.t + ih - (v / max) * ih;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Line chart' });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    svg.append(el('line', { class: 'grid-line', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
    const t = el('text', { class: 'axis', x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = fmt(v); svg.append(t);
  }
  const step = Math.max(1, Math.ceil(data.length / 7));
  data.forEach((d, i) => { if (i % step === 0 || i === data.length - 1) { const t = el('text', { class: 'axis', x: x(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle' }); t.textContent = label(d.key); svg.append(t); } });
  const pts = data.map((d, i) => [x(i), y(d.value)]);
  if (pts.length > 1) {
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    svg.append(el('path', { d: `${path} L${pts.at(-1)[0]},${m.t + ih} L${pts[0][0]},${m.t + ih} Z`, fill: color, 'fill-opacity': 0.08 }));
    svg.append(el('path', { d: path, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, class: 'draw' }));
  } else if (pts.length === 1) svg.append(el('circle', { cx: pts[0][0], cy: pts[0][1], r: 4, fill: color }));
  const dot = el('circle', { r: 4.5, fill: 'var(--surface)', stroke: color, 'stroke-width': 2, style: 'display:none' });
  svg.append(dot);
  const tip = h('div.tip', { style: 'display:none' });
  const wrap = h('div.chart-wrap.chart', svg, tip);
  const move = (ev) => {
    if (!data.length) return;
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(data.length - 1, Math.round(((px - m.l) / iw) * (data.length - 1))));
    const [cx, cy] = pts[i];
    dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.style.display = '';
    tip.style.display = ''; tip.style.left = `${(cx / W) * r.width}px`; tip.style.top = `${(cy / H) * r.height}px`;
    tip.textContent = `${label(data[i].key)} · ${tipFmt(data[i].value)}`;
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', () => { dot.style.display = 'none'; tip.style.display = 'none'; });
  if (!data.length || data.every((d) => !d.value)) wrap.append(h('div', { style: 'position:absolute;inset:0;display:grid;place-items:center;color:var(--text-3);font-size:13px;pointer-events:none' }, 'No data in this period'));
  return wrap;
}

export function barChart(data, { height = 200, color = 'var(--text)', tipFmt = num, label = (k) => (k.length === 7 ? k : dateShort(k)) } = {}) {
  const W = 760, H = height, m = { t: 10, r: 8, b: 26, l: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const max = Math.max(2, niceMax(Math.max(...data.map((d) => d.value), 0)));
  const bw = Math.max(2, Math.min(28, iw / data.length - 4));
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Bar chart' });
  for (let i = 0; i <= 2; i++) { const v = (max / 2) * i, yy = m.t + ih - (v / max) * ih; svg.append(el('line', { class: 'grid-line', x1: m.l, x2: W - m.r, y1: yy, y2: yy })); const t = el('text', { class: 'axis', x: m.l - 8, y: yy + 4, 'text-anchor': 'end' }); t.textContent = Math.round(v); svg.append(t); }
  const step = Math.max(1, Math.ceil(data.length / 8));
  const tip = h('div.tip', { style: 'display:none' });
  data.forEach((d, i) => {
    const cx = m.l + (i + 0.5) * (iw / data.length), bh = (d.value / max) * ih;
    const r = el('rect', { x: cx - bw / 2, y: m.t + ih - bh, width: bw, height: Math.max(bh, d.value ? 2 : 0), rx: 3, fill: color, opacity: 0.88, class: 'grow' });
    r.addEventListener('pointerenter', () => { const b = svg.getBoundingClientRect(); tip.style.display = ''; tip.style.left = `${(cx / W) * b.width}px`; tip.style.top = `${((m.t + ih - bh) / H) * b.height}px`; tip.textContent = `${label(d.key)} · ${tipFmt(d.value)}`; r.setAttribute('opacity', 1); });
    r.addEventListener('pointerleave', () => { tip.style.display = 'none'; r.setAttribute('opacity', 0.88); });
    svg.append(r);
    if (i % step === 0) { const t = el('text', { class: 'axis', x: cx, y: H - 8, 'text-anchor': 'middle' }); t.textContent = label(d.key); svg.append(t); }
  });
  return h('div.chart-wrap.chart', svg, tip);
}

// Horizontal ranked bars (pure HTML). rows: [{label, value, sub?}]
export function hbars(rows, { fmt = money, color } = {}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return h('div', rows.map((r) => h('div.hbar', h('span.truncate', r.label), h('div.track', h('i', { style: `width:${Math.max(2, (r.value / max) * 100)}%${color ? `;background:${color}` : ''}` })), h('span.num', { style: 'font-weight:500' }, fmt(r.value)))));
}

// Donut. rows: [{label, value, color}]
export function donut(rows, { size = 150, center, fmt = (v) => v } = {}) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const R = 52, C = 2 * Math.PI * R;
  const svg = el('svg', { viewBox: '0 0 140 140', width: size, height: size, role: 'img', 'aria-label': 'Breakdown' });
  svg.append(el('circle', { cx: 70, cy: 70, r: R, fill: 'none', stroke: 'var(--surface-3)', 'stroke-width': 16 }));
  let off = 0;
  if (total > 0) rows.forEach((r) => { const len = (r.value / total) * C; svg.append(el('circle', { cx: 70, cy: 70, r: R, fill: 'none', stroke: r.color, 'stroke-width': 16, 'stroke-dasharray': `${Math.max(0, len - 2)} ${C}`, 'stroke-dashoffset': -off, transform: 'rotate(-90 70 70)' })); off += len; });
  const c = el('text', { x: 70, y: 70, 'text-anchor': 'middle', 'dominant-baseline': 'central', style: `font-size:${String(center ?? total).length > 5 ? 14 : 22}px;font-weight:600;fill:var(--text);font-family:var(--font)` }); c.textContent = center ?? total; svg.append(c);
  return h('div.row', { style: 'gap:20px;align-items:center;flex-wrap:wrap' }, svg,
    h('div.stack-sm', { style: 'gap:8px;min-width:0;flex:1' }, rows.map((r) => h('div.row', { style: 'gap:8px;font-size:13px' }, h('i', { style: `width:8px;height:8px;border-radius:2px;background:${r.color};flex:none` }), h('span.truncate', { style: 'flex:1' }, r.label), h('span.num.muted', fmt(r.value))))));
}
// Tiny trend line for a KPI cell
export function sparkline(values, { width = 200, height = 44, color = 'var(--brand-strong)' } = {}) {
  const max = Math.max(...values, 1), n = values.length;
  if (n < 2) return null;
  const pts = values.map((v, i) => [(i / (n - 1)) * (width - 2) + 1, height - 3 - (v / max) * (height - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width, height, 'aria-hidden': 'true', class: 'spark' });
  svg.append(el('path', { d: `${d} L${width - 1},${height} L1,${height} Z`, fill: color, 'fill-opacity': 0.1 }), el('path', { d, fill: 'none', stroke: color, 'stroke-width': 1.75, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  return svg;
}
void darkAware; void palette; void PALETTE;
