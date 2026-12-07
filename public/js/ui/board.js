// Order board: one column per status; drag a card (desktop) or tap its arrow (any screen) to move it.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { money, ago, dateShort } from '../core/format.js';
import { confirmDialog, toast } from './overlay.js';
import { go } from '../main.js';

const COLS = [['Received', 'Received'], ['In Progress', 'In repair'], ['Ready for Collection', 'Ready'], ['Collected', 'Collected']];
const NEXT = { Received: 'In Progress', 'In Progress': 'Ready for Collection', 'Ready for Collection': 'Collected' };

export async function renderBoard(host, st, reload) {
  const tech = state.user.role === 'technician';
  host.replaceChildren(h('div.board', COLS.map(() => h('div.board-col', h('div.sk', { style: 'height:22px;width:60%' }), h('div.sk', { style: 'height:90px;border-radius:12px' }), h('div.sk', { style: 'height:90px;border-radius:12px' })))));
  let items;
  try { items = (await api('orders.list', { ...st, status: 'All', page: 1, pageSize: 100 })).items; }
  catch (e) { host.replaceChildren(h('div.card', h('div.card-body', e.message))); return; }
  const allowed = (to) => can('orders.status') && (!tech || ['In Progress', 'Ready for Collection'].includes(to));

  async function move(o, to) {
    if (o.status === to || !allowed(to)) return;
    const ok = await confirmDialog({ title: `Move ${o.ref} to “${to === 'Ready for Collection' ? 'Ready' : to}”?`, message: to === 'Ready for Collection' ? 'The customer gets an SMS that the phone is ready.' : to === 'Collected' ? 'Only do this when the customer has the phone and has paid.' : `${o.customer?.name || 'Customer'} · ${o.device}`, confirmLabel: 'Move' });
    if (!ok) return;
    try { const r = await api('orders.updateStatus', { id: o.id, status: to }); toast(r.__message || 'Moved'); reload(); }
    catch (e) { toast(e.message, 'err'); }
  }

  const card = (o) => {
    const late = o.expectedDate && !['Ready for Collection', 'Collected'].includes(o.status) && o.expectedDate < new Date().toISOString().slice(0, 10);
    const next = NEXT[o.status];
    return h('article.board-card' + (late ? '.late' : ''), { draggable: can('orders.status') ? 'true' : 'false', tabindex: 0,
      ondragstart: (e) => { e.dataTransfer.setData('text/plain', o.id); e.currentTarget.classList.add('dragging'); },
      ondragend: (e) => e.currentTarget.classList.remove('dragging'),
      onclick: () => go(`orders/${o.id}`), onkeydown: (e) => { if (e.key === 'Enter') go(`orders/${o.id}`); } },
      h('div.board-card-top', h('span.mono.board-ref', o.ref), late ? h('span.board-late', 'Late') : h('span.muted', ago(o.receivedAt))),
      h('b.truncate', o.device || 'Device'),
      h('div.muted.truncate', o.customer?.name || ''),
      h('div.board-card-foot',
        o.financeHidden ? h('span.muted', o.expectedDate ? `Due ${dateShort(o.expectedDate)}` : '') : h('span.num', o.balance > 0 ? h('span.owe', `${money(o.balance)} owed`) : h('span.paid', 'Paid')),
        next && allowed(next) && h('button.btn.sm.board-next', { type: 'button', title: `Move to ${next}`, 'aria-label': `Move to ${next}`, onclick: (e) => { e.stopPropagation(); move(o, next); } }, icon('arrow-right', 14))));
  };

  const cols = COLS.map(([status, label]) => {
    let list = items.filter((o) => o.status === status);
    if (status === 'Collected') list = list.sort((a, b) => String(b.collectedAt || '').localeCompare(String(a.collectedAt || ''))).slice(0, 12);
    const body = h('div.board-list', list.length ? list.map(card) : h('div.board-empty', 'Nothing here'));
    return h('section.board-col', { 'data-status': status,
      ondragover: (e) => { if (allowed(status)) { e.preventDefault(); e.currentTarget.classList.add('over'); } },
      ondragleave: (e) => e.currentTarget.classList.remove('over'),
      ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); const o = items.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (o) move(o, status); } },
      h('header.board-head', h('span.board-dot'), h('b', label), h('span.board-count', String(items.filter((o) => o.status === status).length))), body);
  });
  host.replaceChildren(h('div.board', cols));
}
