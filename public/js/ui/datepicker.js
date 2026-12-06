// Calendar date picker. Any <input type="date"> added to the page is swapped for a button that opens a month grid;
// the original input stays in the DOM (hidden) and keeps the ISO value, so existing code reading .value keeps working.
import { h, icon } from '../core/dom.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Accra' }).format(new Date());
const pretty = (v) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return ''; const [y, m, d] = v.split('-').map(Number); return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`; };

let openPop = null;
function closePop() { if (openPop) { openPop.remove(); openPop = null; document.removeEventListener('keydown', onKey, true); } }
const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePop(); } };

function calendar(anchor, { value, min, max, onPick }) {
  closePop();
  const t = todayIso();
  let [vy, vm] = /^\d{4}-\d{2}/.test(value || '') ? value.split('-').map(Number) : t.split('-').map(Number);
  let year = vy, month = vm - 1;
  const title = h('b.cal-title'), grid = h('div.cal-grid');
  const draw = () => {
    title.textContent = `${MONTHS[month]} ${year}`;
    const first = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7, total = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells = DAYS.map((d) => h('span.cal-dow', d));
    for (let i = 0; i < first; i++) cells.push(h('span'));
    for (let d = 1; d <= total; d++) {
      const v = iso(year, month, d), off = (min && v < min) || (max && v > max);
      cells.push(h('button.cal-day' + (v === value ? '.sel' : '') + (v === t ? '.today' : ''), { type: 'button', disabled: off, onclick: () => { onPick(v); closePop(); } }, String(d)));
    }
    grid.replaceChildren(...cells);
  };
  const go = (n) => { month += n; if (month < 0) { month = 11; year--; } if (month > 11) { month = 0; year++; } draw(); };
  const pop = h('div.cal', { role: 'dialog', 'aria-label': 'Choose a date' },
    h('div.cal-head', h('button.cal-nav', { type: 'button', 'aria-label': 'Previous month', onclick: () => go(-1) }, icon('chevron-left', 16)), title, h('button.cal-nav', { type: 'button', 'aria-label': 'Next month', onclick: () => go(1) }, icon('chevron-right', 16))),
    grid,
    h('div.cal-foot', h('button.btn.sm.ghost', { type: 'button', onclick: () => { onPick(''); closePop(); } }, 'Clear'), h('button.btn.sm', { type: 'button', onclick: () => { onPick(t); closePop(); } }, 'Today')));
  draw();
  document.body.append(pop); openPop = pop;
  const r = anchor.getBoundingClientRect(), w = 320;
  if (innerWidth > 640) { const left = Math.min(Math.max(8, r.left), innerWidth - w - 8), below = innerHeight - r.bottom > 400; pop.style.left = `${left}px`; pop.style[below ? 'top' : 'bottom'] = below ? `${r.bottom + 8}px` : `${innerHeight - r.top + 8}px`; } else pop.classList.add('sheet');
  document.addEventListener('keydown', onKey, true);
  setTimeout(() => document.addEventListener('pointerdown', function away(e) { if (!pop.contains(e.target) && !anchor.contains(e.target)) { closePop(); document.removeEventListener('pointerdown', away); } }), 0);
}

function convert(input) {
  if (input.dataset.cal) return; input.dataset.cal = '1';
  const initial = input.value, min = input.getAttribute('min'), max = input.getAttribute('max');
  const cls = input.className, style = input.getAttribute('style') || '';
  input.type = 'hidden'; input.setAttribute('value', initial);
  const label = h('span.date-text');
  const btn = h('button', { type: 'button', class: `${cls} date-btn`, style, 'aria-haspopup': 'dialog', 'aria-label': input.getAttribute('aria-label') || 'Choose a date', onclick: () => calendar(btn, { value: input.value, min, max, onPick: (v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); } }) }, icon('calendar', 16), label);
  const refresh = () => { const p = pretty(input.value); label.textContent = p || (input.getAttribute('placeholder') || 'Select date'); label.classList.toggle('ph', !p); };
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', { get() { return this.getAttribute('value') ?? ''; }, set(v) { this.setAttribute('value', v ?? ''); refresh(); } });
  void proto; refresh();
  input.after(btn);
}

export function initDatePickers() {
  const scan = (root) => root.querySelectorAll?.('input[type=date]').forEach(convert);
  scan(document);
  new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) { if (n.nodeType !== 1) continue; if (n.matches?.('input[type=date]')) convert(n); scan(n); } }).observe(document.body, { childList: true, subtree: true });
}
