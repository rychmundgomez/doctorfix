// Dropdown that behaves like a select: click to open a short scrollable list, pick one, click again to change it.
// Typing filters the list; anything typed that is not listed is still accepted.
import { h, icon } from '../core/dom.js';

export function combo(inputEl, items = []) {
  let all = [...items], shown = [], hi = -1, open = false;
  inputEl.setAttribute('autocomplete', 'off'); inputEl.setAttribute('role', 'combobox'); inputEl.setAttribute('aria-expanded', 'false');
  const list = h('ul.combo-list', { role: 'listbox', hidden: true });
  const chev = h('button.combo-chev', { type: 'button', tabindex: -1, 'aria-label': 'Show options' }, icon('chevron-down', 16));
  const wrap = h('div.combo', inputEl, chev, list);

  const draw = (q = '') => {
    const s = q.trim().toLowerCase();
    shown = s ? all.filter((x) => x.toLowerCase().includes(s)) : all;
    hi = -1;
    list.replaceChildren(...(shown.length ? shown.map((x, i) => h('li.combo-opt', { role: 'option', 'data-i': i, class: x === inputEl.value ? 'sel' : '' }, x)) : [h('li.combo-none', 'No match. Your text will be used.')]));
  };
  const reveal = (li) => { if (!li) return; const t = li.offsetTop, b = t + li.offsetHeight; if (t < list.scrollTop) list.scrollTop = t - 4; else if (b > list.scrollTop + list.clientHeight) list.scrollTop = b - list.clientHeight + 4; };
  const show = (q = '') => { if (!all.length) return; draw(q); list.hidden = false; open = true; inputEl.setAttribute('aria-expanded', 'true'); reveal(list.querySelector('.sel')); };
  const hide = () => { list.hidden = true; open = false; inputEl.setAttribute('aria-expanded', 'false'); };
  const pick = (v) => { inputEl.value = v; inputEl.dispatchEvent(new Event('input', { bubbles: true })); hide(); };
  const mark = () => [...list.children].forEach((li, i) => { li.classList.toggle('hi', i === hi); if (i === hi) reveal(li); });

  // Mouse picks on press. Touch picks on release and only if the finger did not move, so scrolling the list never selects or drags the page.
  let down = null;
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('pointerdown', (e) => { const li = e.target.closest('.combo-opt'); if (!li) return; if (e.pointerType === 'mouse') { e.preventDefault(); pick(shown[+li.dataset.i]); } else down = { x: e.clientX, y: e.clientY, i: +li.dataset.i, top: list.scrollTop }; });
  list.addEventListener('pointerup', (e) => { const d = down; down = null; if (!d || e.pointerType === 'mouse') return; if (Math.abs(e.clientX - d.x) < 8 && Math.abs(e.clientY - d.y) < 8 && list.scrollTop === d.top) pick(shown[d.i]); });
  list.addEventListener('pointercancel', () => { down = null; });
  // Keep the touch inside the list: when it is at its top/bottom (or too short to scroll) the page must not move with it.
  let y0 = 0;
  list.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  list.addEventListener('touchmove', (e) => {
    const y = e.touches[0].clientY, dy = y - y0, max = list.scrollHeight - list.clientHeight;
    if (max <= 0 || (list.scrollTop <= 0 && dy > 0) || (list.scrollTop >= max - 1 && dy < 0)) { if (e.cancelable) e.preventDefault(); }
    y0 = y; e.stopPropagation();
  }, { passive: false });
  chev.addEventListener('pointerdown', (e) => { e.preventDefault(); if (open) hide(); else { inputEl.focus(); show(); } });
  inputEl.addEventListener('focus', () => show());
  inputEl.addEventListener('click', () => { if (!open) show(); });
  inputEl.addEventListener('input', (e) => { if (e.isTrusted) show(inputEl.value); });
  inputEl.addEventListener('blur', () => setTimeout(hide, 120));
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) show(); hi = Math.min(shown.length - 1, hi + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); hi = Math.max(0, hi - 1); mark(); }
    else if (e.key === 'Enter' && open && hi >= 0) { e.preventDefault(); pick(shown[hi]); }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); hide(); }
  });
  return Object.assign(wrap, { fill(xs) { all = [...xs]; if (open) draw(); } });
}
