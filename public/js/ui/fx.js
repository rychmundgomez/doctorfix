// Effects: staggered entrances, animated counters, magnetic hover. Pure enhancement; safe to remove.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const STAGGER = '.kpi, .stat, .dash > .card, .dash > div, .page .card, .list-item, .hrow, tbody tr, .grid > .card';
const COUNT = '.k-value.num, .stat-value.num, .trend-top .big, .sv.num, .recap-foot b.num, .pbar-row b.num';

function countNode(el) {
  if (el.dataset.counted) return; el.dataset.counted = '1';
  const node = [...el.childNodes].reverse().find((n) => n.nodeType === 3 && /\d/.test(n.textContent)); if (!node) return;
  const m = node.textContent.match(/^(\D*?)(-?[\d,]*\.?\d+)(.*)$/s); if (!m) return;
  const [, pre, num, post] = m, target = parseFloat(num.replace(/,/g, '')); if (!isFinite(target) || target === 0) return;
  const dec = (num.split('.')[1] || '').length, t0 = performance.now(), dur = 900;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
    node.textContent = pre + (target * e).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + post;
    if (k < 1) requestAnimationFrame(step); else node.textContent = m[0];
  };
  requestAnimationFrame(step);
}

function enhance(root) {
  if (calm()) return;
  const hold = document.documentElement.classList.contains('splashing');
  let i = 0;
  root.querySelectorAll(STAGGER).forEach((n) => { if (n.dataset.fx != null || n.closest('.modal, .drawer, .menu, .combo-list, .weekpick .wk-grid')) return; n.dataset.fx = ''; n.style.setProperty('--i', i++); });
  root.querySelectorAll('.tcol').forEach((n, k) => n.style.setProperty('--k', k));
  if (!hold) root.querySelectorAll(COUNT).forEach(countNode);
}

export function initFx() {
  const main = document.getElementById('app') || document.body;
  let queued = false;
  const run = () => enhance(document.getElementById('main-content') || main);
  new MutationObserver(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; run(); }); }).observe(main, { childList: true, subtree: true });
  window.addEventListener('df:splash-end', run);

  if (!fine() || calm()) return;
  const MAG = '.btn.primary, .btn.dark, .fab, .top-user';
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest?.(MAG);
    document.querySelectorAll('.mag-on').forEach((n) => { if (n !== t) { n.classList.remove('mag-on'); n.style.removeProperty('--mx'); n.style.removeProperty('--my'); } });
    if (!t || t.disabled) return;
    const r = t.getBoundingClientRect(), dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    t.classList.add('mag', 'mag-on'); t.style.setProperty('--mx', `${(dx * 8).toFixed(1)}px`); t.style.setProperty('--my', `${(dy * 6).toFixed(1)}px`);
  }, { passive: true });
  document.addEventListener('pointerleave', () => document.querySelectorAll('.mag-on').forEach((n) => { n.classList.remove('mag-on'); n.style.removeProperty('--mx'); n.style.removeProperty('--my'); }), true);
}
