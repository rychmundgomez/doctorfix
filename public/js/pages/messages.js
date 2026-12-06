import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { dateTime, phoneFmt } from '../core/format.js';
import { pageHead, pager, searchInput, select, empty, kpiStrip, badge, field, input, textarea } from '../ui/kit.js';
import { modal, toast } from '../ui/overlay.js';

function compose(done) {
  const phone = input({ name: 'phone', inputmode: 'tel', placeholder: '024 123 4567' });
  const msg = textarea({ rows: 5, maxlength: 640 });
  const cnt = h('div.hint'); const upd = () => { cnt.textContent = `${msg.value.length} characters · ${Math.max(1, Math.ceil(msg.value.length / 160))} SMS`; }; msg.addEventListener('input', upd); upd();
  const err = h('div.error');
  modal({ title: 'Send a message', sub: 'For something that does not belong to an order.', body: h('div.stack-sm', field('Phone number', phone), field('Message', msg), cnt, err), footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => { if (!phone.value.trim() || !msg.value.trim()) { err.textContent = 'Enter a phone number and a message.'; return; } const b = e.currentTarget; b.disabled = true; try { const r = await api('sms.send', { phone: phone.value.trim(), message: msg.value.trim() }); close(); toast(r.__message, r.status === 'failed' ? 'err' : 'ok'); done(); } catch (ex) { err.textContent = ex.message; b.disabled = false; } } }, icon('send', 16), 'Send')] });
}

// One message: a compact row; clicking it opens the full text and details.
function row(m, types, reload) {
  const kind = types[m.type] || (m.type === 'manual' ? 'Manual' : m.type);
  const bodyId = `msg-${m.id}`;
  const body = h('div.msg-body', { id: bodyId, hidden: true },
    h('div.msg-text', m.message),
    h('div.msg-meta', badge(kind, 'slate', true), badge(m.status, m.status === 'sent' ? 'green' : m.status === 'failed' ? 'red' : 'amber'), h('span', dateTime(m.createdAt)), h('span', `${m.message.length} characters`), m.userName && h('span', `Sent by ${m.userName}`), m.orderRef && h('a.ref', { href: `#/orders/${m.orderId}` }, m.orderRef)),
    m.status === 'failed' && h('div.msg-err', m.response || 'The message could not be sent.'),
    m.status === 'failed' && can('sms.send') && h('div', h('button.btn.sm', { onclick: async (e) => { e.currentTarget.disabled = true; try { const x = await api('sms.retry', { id: m.id }); toast(x.__message, x.status === 'failed' ? 'err' : 'ok'); reload(); } catch (ex) { toast(ex.message, 'err'); e.currentTarget.disabled = false; } } }, icon('rotate-cw', 14), 'Retry')));
  const btn = h('button.msg-row', { type: 'button', 'aria-expanded': 'false', 'aria-controls': bodyId, onclick: () => { const open = btn.getAttribute('aria-expanded') === 'true'; btn.setAttribute('aria-expanded', String(!open)); body.hidden = open; } },
    h('span.msg-dot' + (m.status === 'failed' ? '.failed' : m.status === 'sent' ? '' : '.pending'), { title: m.status }),
    h('span.msg-to', phoneFmt(m.phone), m.orderRef && h('small', m.orderRef)),
    h('span.msg-prev', m.message),
    h('span.msg-when', dateTime(m.createdAt)),
    h('span.msg-chev', icon('chevron-down', 16)));
  return h('div.msg', btn, body);
}

export default async function () {
  const st = { q: '', page: 1, status: '', type: '' };
  const card = h('div.card'), kp = h('div');
  async function load() {
    card.replaceChildren(h('div.list', Array.from({ length: 6 }, () => h('div.list-item', h('div.sk', { style: 'flex:1;height:16px' })))));
    try {
      const r = await api('sms.history', { ...st, pageSize: 20 });
      kp.replaceChildren(kpiStrip([{ label: 'Delivered', value: r.counts.sent }, { label: 'Failed', value: r.counts.failed, foot: r.counts.failed ? 'retry from the list' : 'none' }, { label: 'Automatic types', value: Object.keys(r.types).length, foot: 'set in Settings' }]));
      card.replaceChildren(r.items.length ? h('div.msgs', r.items.map((m) => row(m, r.types, load))) : empty('message-square', 'No messages yet', 'Customers are texted automatically as their repair moves along.'), pager(r, (p) => { st.page = p; load(); }));
    } catch (e) { card.replaceChildren(empty('circle-alert', 'Could not load messages', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return h('div.stack', pageHead('Messages', null, can('sms.send') && h('button.btn.primary', { onclick: () => compose(load) }, icon('send', 16), 'New message')), kp,
    h('div', h('div.toolbar', searchInput((v) => { st.q = v; st.page = 1; load(); }, 'Search number or text'), h('div.sp'), select([['', 'All statuses'], ['sent', 'Sent'], ['failed', 'Failed']], '', { class: 'sm', style: 'width:auto', 'aria-label': 'Status', onchange: (e) => { st.status = e.target.value; st.page = 1; load(); } }), select([['', 'All types'], ...Object.entries(state.meta.smsTypes || {})], '', { class: 'sm', style: 'width:auto', 'aria-label': 'Type', onchange: (e) => { st.type = e.target.value; st.page = 1; load(); } })), card));
}
