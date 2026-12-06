// Global search (Ctrl/⌘+K): orders, customers and phone numbers.
import { h, icon, debounce } from '../core/dom.js';
import { api } from '../core/api.js';
import { can } from '../core/state.js';
import { statusBadge } from './kit.js';
import { phoneFmt } from '../core/format.js';

export function openSearch() {
  if (document.querySelector('.palette')) return;
  const input = h('input', { placeholder: 'Search by order no., customer, phone, IMEI…', 'aria-label': 'Search', autofocus: true });
  const res = h('div.res', h('div.empty', { style: 'padding:28px' }, h('p', 'Start typing to search.')));
  let items = [], idx = 0;
  const ov = h('div.overlay', { onmousedown: (e) => { if (e.target === ov) close(); } }, h('div.palette', { role: 'dialog', 'aria-label': 'Search' }, input, res));
  const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  const choose = (it) => { close(); location.hash = it.href; };
  const paint = () => {
    res.replaceChildren();
    if (!items.length) { res.append(h('div.empty', { style: 'padding:28px' }, h('p', input.value.length < 2 ? 'Start typing to search.' : 'No matches.'))); return; }
    let last = '';
    items.forEach((it, i) => {
      if (it.group !== last) { res.append(h('div.grp', it.group)); last = it.group; }
      res.append(h('button.it' + (i === idx ? '.active' : ''), { onclick: () => choose(it), onmousemove: () => { idx = i; paint(); } }, icon(it.icon, 18), h('div', { style: 'flex:1;min-width:0' }, h('div.truncate', it.title), h('div.s.truncate', it.sub)), it.badge));
    });
    res.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  };
  const run = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) { items = []; return paint(); }
    const [o, c] = await Promise.allSettled([
      can('orders.view') ? api('orders.list', { q, status: 'All', pageSize: 6 }) : null,
      can('customers.view') ? api('customers.list', { q, pageSize: 5 }) : null,
    ]);
    items = [
      ...((o.value?.items || []).map((x) => ({ group: 'Orders', icon: 'clipboard-list', title: `${x.ref} · ${x.device}`, sub: x.customer?.name, badge: statusBadge(x.status), href: `#/orders/${x.id}` }))),
      ...((c.value?.items || []).map((x) => ({ group: 'Customers', icon: 'user', title: x.name, sub: phoneFmt(x.phone), href: `#/customers/${x.id}` }))),
    ];
    idx = 0; paint();
  }, 200);
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); paint(); }
    else if (e.key === 'Enter' && items[idx]) { e.preventDefault(); choose(items[idx]); }
  };
  input.addEventListener('input', run);
  document.addEventListener('keydown', key, true);
  document.body.append(ov);
  input.focus();
}
