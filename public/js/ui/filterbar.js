// Phones: a list page's filters fold behind one "Filters" button next to the search box.
// Works on every .toolbar that has a search box plus other controls; desktop is unchanged.
import { h, icon } from '../core/dom.js';

function activeCount(bar) {
  let n = 0;
  bar.querySelectorAll('select').forEach((s) => { if (s.selectedIndex > 0) n++; });
  bar.querySelectorAll('input[type=date]').forEach((i) => { if (i.value) n++; });
  bar.querySelectorAll('[aria-pressed="true"]').forEach(() => n++);
  return n;
}

function enhance(bar) {
  if (bar.dataset.fb) return;
  const search = bar.querySelector(':scope > .grow');
  const others = [...bar.children].filter((c) => c !== search && !c.classList.contains('sp'));
  if (!search || !others.length) return;
  bar.dataset.fb = '1';
  bar.classList.add('fb');
  const badge = h('span.fb-count', { hidden: true });
  const btn = h('button.btn.fb-toggle', { type: 'button', 'aria-expanded': 'false', 'aria-label': 'Filters' }, icon('sliders-horizontal', 18), badge);
  btn.onclick = () => { const open = bar.classList.toggle('fb-open'); btn.setAttribute('aria-expanded', String(open)); };
  search.after(btn);
  const sync = () => { const n = activeCount(bar); badge.hidden = !n; badge.textContent = String(n); };
  bar.addEventListener('change', () => requestAnimationFrame(sync));
  bar.addEventListener('click', () => requestAnimationFrame(sync));
  new MutationObserver(() => requestAnimationFrame(sync)).observe(bar, { subtree: true, attributes: true, attributeFilter: ['value', 'aria-pressed'] });
  sync();
}

export function initFilterBars() {
  let queued = false;
  const run = () => { queued = false; document.querySelectorAll('.toolbar:not([data-fb])').forEach(enhance); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(document.body, { childList: true, subtree: true });
  run();
}
