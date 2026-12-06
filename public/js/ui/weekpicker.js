// Dark month calendar where picking a day selects its Monday–Sunday week.
import { h, icon } from '../core/dom.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => new Date(`${s}T00:00:00Z`);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const mondayOf = (d) => addDays(d, -((d.getUTCDay() + 6) % 7));
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Accra' }).format(new Date());

export function weekPicker({ from, to, onPick }) {
  const t = todayIso();
  let sel = { from: from || iso(mondayOf(parse(t))), to: to || iso(addDays(mondayOf(parse(t)), 6)) };
  let view = parse(sel.to); view = new Date(Date.UTC(view.getUTCFullYear(), view.getUTCMonth(), 1));
  const title = h('div.wk-title');
  const grid = h('div.wk-grid');
  const nav = (n) => h('button.wk-nav', { type: 'button', 'aria-label': n < 0 ? 'Previous month' : 'Next month', onclick: () => { view = new Date(Date.UTC(view.getUTCFullYear(), view.getUTCMonth() + n, 1)); draw(); } }, icon(n < 0 ? 'chevron-left' : 'chevron-right', 16));
  const draw = () => {
    title.textContent = `${MONTHS[view.getUTCMonth()]} ${view.getUTCFullYear()}`;
    const start = mondayOf(view), cells = [];
    const dim = new Date(Date.UTC(view.getUTCFullYear(), view.getUTCMonth() + 1, 0)).getUTCDate(), weeks = Math.ceil((((view.getUTCDay() + 6) % 7) + dim) / 7);
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i), k = iso(d);
      const inSel = k >= sel.from && k <= sel.to;
      const cls = ['wk-day', d.getUTCMonth() !== view.getUTCMonth() && 'out', inSel && 'in', k === sel.from && 'first', k === sel.to && 'last', k === t && 'today'].filter(Boolean).join(' ');
      cells.push(h('button', { type: 'button', class: cls, 'aria-label': k, 'aria-pressed': String(inSel), onclick: () => { const m = mondayOf(d); sel = { from: iso(m), to: iso(addDays(m, 6)) }; draw(); onPick(sel.from, sel.to); } }, h('span', String(d.getUTCDate()))));
    }
    grid.replaceChildren(...['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((x) => h('div.wk-dow', x)), ...cells);
  };
  draw();
  return h('div.card.weekpick', h('div.wk-head', nav(-1), title, nav(1)), grid, h('div.wk-foot', 'Pick any day to see that week'));
}
