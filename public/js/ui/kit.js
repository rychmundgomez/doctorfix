// Shared building blocks: badges, KPI strip, empty/skeleton/error states, forms, tables, pager, number roll.
import { h, icon, debounce } from '../core/dom.js';
import { STATUS_TONE, PAY_TONE, money, num } from '../core/format.js';

export const badge = (text, tone = 'slate', plain = false) => h(`span.badge.${tone}${plain ? '.plain' : ''}`, text);
export const statusBadge = (s) => badge(s, STATUS_TONE[s] || 'slate');
export const payBadge = (s) => badge(s, PAY_TONE[s] || 'slate');

export function pageHead(title, lead, ...actions) {
  const acts = actions.flat().filter(Boolean);
  return h('div.page-head', h('div', h('h1', title), lead && h('p.lead', lead)), acts.length ? h('div.actions', acts) : null);
}

export function empty(iconName, title, text, action) {
  return h('div.empty', h('div.ico', icon(iconName, 22)), h('b', title), text && h('p', text), action);
}
export const errorState = (msg, retry) => empty('circle-alert', 'Could not load this', msg, retry && h('button.btn', { onclick: retry }, icon('refresh-cw', 16), 'Try again'));

export function skeletonRows(n = 6, cols = 4) {
  return h('div', Array.from({ length: n }, () => h('div.list-item', Array.from({ length: cols }, (_, i) => h('div.sk', { style: `flex:${i === 0 ? 2 : 1};height:14px` })))));
}
export const skeletonBlock = (height = 220) => h('div.sk', { style: `height:${height}px;border-radius:12px` });

// Rolling number: animates from 0 once per mount (skipped for reduced motion)
export function rollNumber(el, to, fmt = num, ms = 700) {
  to = Number(to) || 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / ms); el.textContent = fmt(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); else el.textContent = fmt(to); };
  requestAnimationFrame(step);
}

export function delta(change, invert = false) {
  if (change == null) return null;
  const up = change > 0, flat = change === 0;
  const good = invert ? !up : up;
  return h(`span.delta.${flat ? 'flat' : good ? 'up' : 'down'}`, flat ? '0%' : [icon(up ? 'arrow-up-right' : 'arrow-down-right', 13), `${Math.abs(change)}%`]);
}

// kpis([{label, value, format:'money'|'num', foot: Node|string, delta}]). cls ' hier' makes the first figure larger.
const TONES = ['leaf', 'sun', 'rose', 'leaf'], KICONS = ['banknote', 'clipboard-list', 'clock', 'chart-column'];
export function kpiStrip(items, cls = '') {
  return h(`div.kpis${cls}`, items.map((k, i) => {
    const v = h('div.k-value.num');
    if (k.format === 'money') v.append(h('small', 'GH₵'), money(k.value).replace('GH₵', '').trim());
    else v.textContent = num(k.value);
    return h('div.kpi', h('span.chip.' + (k.tone || TONES[i % 4]), icon(k.icon || KICONS[i % 4], 18)), h('div.k-body', h('div.k-label', k.label), v, h('div.k-foot', k.delta !== undefined && delta(k.delta, k.invert), k.foot), k.spark && h('div.k-spark', k.spark)));
  }));
}

// ---- forms ----
export function field(label, control, { hint, error, full, id } = {}) {
  const cid = id || `f-${Math.random().toString(36).slice(2, 8)}`;
  const target = control.matches?.('input,select,textarea') ? control : control.querySelector?.('input,select,textarea') || control;
  if (!target.id) target.id = cid;
  return h('div.field' + (full ? '.full' : ''), h('label', { for: target.id }, label), control, hint && h('div.hint', hint), error && h('div.error', error));
}
export const input = (a = {}) => h('input.input', { type: 'text', autocomplete: 'off', ...a });
export function select(options, value, a = {}) {
  return h('select.select', a, options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: String(v) === String(value) }, l); }));
}
export const textarea = (a = {}) => h('textarea.textarea', a);
export function moneyInput(a = {}) {
  return h('div.input-affix', h('span.affix', 'GH₵'), h('input.input.num', { type: 'number', inputmode: 'decimal', min: '0', step: '0.01', placeholder: '0.00', ...a }));
}
export function searchInput(onInput, placeholder = 'Search', value = '') {
  const i = h('input.input', { type: 'search', placeholder, 'aria-label': placeholder, value, oninput: debounce(() => onInput(i.value.trim()), 280) });
  return h('div.input-affix.grow', icon('search', 16), i);
}
export function setError(el, msg) {
  el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  const wrap = el.closest('.field') || el.parentElement.closest('.field');
  wrap?.querySelector('.error')?.remove();
  if (msg && wrap) wrap.append(h('div.error', msg));
}
export function formData(form) {
  const o = {};
  for (const el of form.querySelectorAll('[name]')) o[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
  return o;
}
export function toggle(name, checked) { return h('label.switch', h('input', { type: 'checkbox', name, checked }), h('span')); }

// ---- table ----
// table({columns:[{key,label,right,render,sort,hideMobile}], rows, onRow, stack})
export function table({ columns, rows, onRow, empty: emptyNode }) {
  if (!rows.length) return emptyNode || empty('inbox', 'Nothing here yet');
  return h('div.table-wrap', h('table.table.stack-m',
    h('thead', h('tr', columns.map((c) => h('th' + (c.right ? '.right' : '') + (c.hideMobile ? '.m-hide' : ''), c.label)))),
    h('tbody', rows.map((r) => h('tr' + (onRow ? '.click' : ''), onRow && { tabindex: 0, onclick: () => onRow(r), onkeydown: (e) => { if (e.key === 'Enter') onRow(r); } },
      columns.map((c) => h('td' + (c.right ? '.right' : '') + (c.hideMobile ? '.m-hide' : ''), { 'data-label': c.label }, c.render ? c.render(r) : r[c.key])))))));
}
export const cell = (main, sub) => h('div', h('div.cell-main', main), sub && h('div.cell-sub', sub));

export function pager(p, go) {
  if (!p || p.pages <= 1) return h('div.pager', h('span', `${num(p?.total || 0)} result${p?.total === 1 ? '' : 's'}`));
  const from = (p.page - 1) * p.pageSize + 1, to = Math.min(p.total, p.page * p.pageSize);
  return h('div.pager', h('span.num', `${from}–${to} of ${num(p.total)}`),
    h('div.row', { style: 'gap:6px' },
      h('button.btn.sm', { disabled: p.page <= 1, onclick: () => go(p.page - 1) }, icon('chevron-left', 14), 'Prev'),
      h('span.num', `${p.page} / ${p.pages}`),
      h('button.btn.sm', { disabled: p.page >= p.pages, onclick: () => go(p.page + 1) }, 'Next', icon('chevron-right', 14))));
}

// Client-side paging for lists that arrive whole. render(slice) returns the node for one page.
export function paged(items, render, size = 8) {
  const box = h('div'); let page = 1;
  const draw = () => {
    const pages = Math.max(1, Math.ceil(items.length / size)); page = Math.min(page, pages);
    const slice = items.slice((page - 1) * size, page * size);
    box.replaceChildren(render(slice), items.length > size ? pager({ page, pages, pageSize: size, total: items.length }, (p) => { page = p; draw(); }) : '');
  };
  draw();
  return box;
}
export const pagedTable = (opts, size = 8) => paged(opts.rows, (rows) => table({ ...opts, rows }), size);

// Async region: shows a skeleton, then renders; supports reload
export function region(loader, render, { skeleton = () => skeletonRows(6, 4) } = {}) {
  const box = h('div');
  const run = async () => {
    box.replaceChildren(skeleton());
    try { box.replaceChildren(await render(await loader(), run)); }
    catch (e) { box.replaceChildren(errorState(e.message, run)); }
  };
  run();
  box.reload = run;
  return box;
}
export const rangeOptions = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom']];
