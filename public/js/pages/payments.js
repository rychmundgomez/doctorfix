import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { money, dateTime, downloadCsv, today } from '../core/format.js';
import { pageHead, table, cell, pager, searchInput, select, empty, kpiStrip, badge, input } from '../ui/kit.js';
import { go } from '../main.js';
import { state } from '../core/state.js';

export default async function () {
  const st = { q: '', page: 1, method: '', from: '', to: '' };
  const card = h('div.card'), kp = h('div');
  async function load() {
    card.replaceChildren(h('div.list', Array.from({ length: 7 }, () => h('div.list-item', h('div.sk', { style: 'flex:1;height:16px' })))));
    try {
      const r = await api('payments.list', { ...st, pageSize: 20 });
      kp.replaceChildren(kpiStrip([{ label: 'Received', value: r.totals.received, format: 'money' }, { label: 'Refunded', value: r.totals.refunded, format: 'money' }, { label: 'Net collected', value: r.totals.net, format: 'money' }, { label: 'Transactions', value: r.totals.count }]));
      card.replaceChildren(r.items.length ? table({ rows: r.items, onRow: (p) => go(`orders/${p.orderId}`), columns: [
        { label: 'Date', render: (p) => h('span.nowrap', dateTime(p.createdAt)) }, { label: 'Order', render: (p) => h('span.ref', p.orderRef) },
        { label: 'Customer', render: (p) => cell(p.customerName, p.device) }, { label: 'Method', hideMobile: true, render: (p) => badge(p.method, 'slate', true) },
        { label: 'Recorded by', hideMobile: true, render: (p) => h('span.muted', p.recordedBy) },
        { label: 'Amount', right: true, render: (p) => h('span.num', { style: `font-weight:600;color:${p.type === 'refund' ? 'var(--danger)' : 'var(--text)'}` }, `${p.type === 'refund' ? '−' : ''}${money(p.amount)}`) },
      ] }) : empty('banknote', 'No payments found', 'Payments recorded on orders appear here.'), pager(r, (p) => { st.page = p; load(); }));
    } catch (e) { card.replaceChildren(empty('circle-alert', 'Could not load payments', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  const exp = async () => { const r = await api('payments.list', { ...st, page: 1, pageSize: 500 }); downloadCsv(`payments-${today()}.csv`, [['Date', 'Order', 'Customer', 'Type', 'Method', 'Reference', 'Amount', 'Recorded by'], ...r.items.map((p) => [p.createdAt, p.orderRef, p.customerName, p.type, p.method, p.reference, p.amount, p.recordedBy])]); };
  return h('div.stack', pageHead('Payments', 'The full ledger. Corrections are recorded as refunds, never edited.', h('button.btn', { onclick: exp }, icon('download', 16), 'Export CSV')), kp,
    h('div', h('div.toolbar', searchInput((v) => { st.q = v; st.page = 1; load(); }, 'Search order, customer or reference'), h('div.sp'),
      select([['', 'All methods'], ...(state.meta.paymentMethods || [])], '', { class: 'sm', style: 'width:auto', 'aria-label': 'Method', onchange: (e) => { st.method = e.target.value; st.page = 1; load(); } }),
      input({ type: 'date', class: 'input sm', style: 'width:auto', 'aria-label': 'From', onchange: (e) => { st.from = e.target.value; st.page = 1; load(); } }), h('span.muted', 'to'), input({ type: 'date', class: 'input sm', style: 'width:auto', 'aria-label': 'To', onchange: (e) => { st.to = e.target.value; st.page = 1; load(); } })), card));
}
