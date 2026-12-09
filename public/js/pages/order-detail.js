// Order detail: status workflow, repair info, parts, payments, customer, messages, timeline.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { money, dateOnly, dateTime, ago, phoneFmt, initials } from '../core/format.js';
import { statusBadge, payBadge, badge, empty, field, input, select, textarea, moneyInput, setError, formData, errorState } from '../ui/kit.js';
import { modal, toast, menu, confirmDialog } from '../ui/overlay.js';
import { printOrder } from '../ui/print.js';
import { photosCard } from '../ui/photos.js';
import { blankDraft } from './order-new.js';
import { combo } from '../ui/combo.js';
import { brandsFor, modelsFor } from '../core/devices.js';
import { query, go } from '../main.js';

const FLOW = ['Received', 'In Progress', 'Ready for Collection', 'Collected'];
const NEXT = { Received: 'In Progress', 'In Progress': 'Ready for Collection', 'Ready for Collection': 'Collected' };
const NEXT_LABEL = { 'In Progress': 'Start repair', 'Ready for Collection': 'Mark ready', Collected: 'Hand over phone' };

export default async function ({ params, query: q }) {
  const root = h('div.stack');
  const tech = state.user.role === 'technician';
  let d;
  async function load(first) {
    try { d = await api('orders.get', { id: params.id }); } catch (e) { root.replaceChildren(errorState(e.message, () => load())); return; }
    root.replaceChildren(...view());
    if (first && q.get('new') === '1') offerPrint();
  }
  const reload = () => load(false);

  function offerPrint() {
    modal({ title: `Order ${d.order.ref} created`, sub: 'Print the drop-off receipt for the customer to sign.',
      body: h('div.notice.blue', icon('info', 18), 'Staple the receipt to the device bag so the order number stays with the phone.'),
      footer: (close) => [h('button.btn', { onclick: close }, 'Skip'), h('button.btn.dark', { onclick: () => { printOrder(d, 'receipt'); close(); } }, icon('printer', 16), 'Print receipt')] });
  }

  function view() {
    const o = d.order, c = d.customer || o.customer;
    const idx = FLOW.indexOf(o.status);
    const closed = ['Collected', 'Cancelled'].includes(o.status);
    const next = NEXT[o.status];
    const nextBtn = !closed && next && can('orders.status') ? h('button.btn.primary', { onclick: () => changeStatus(next) }, NEXT_LABEL[next] || next, icon('arrow-right', 16)) : null;
    const more = h('button.btn.icon-only', { 'aria-label': 'More actions', onclick: (e) => menu(e.currentTarget, [
      ...(!closed && can('orders.status') ? [{ head: 'Set status' }, ...FLOW.filter((s) => s !== o.status && (!tech || ['In Progress', 'Ready for Collection'].includes(s))).map((s) => ({ label: s, onClick: () => changeStatus(s) })), 'hr'] : []),
      ...(o.status === 'Collected' && state.user.role === 'admin' ? [{ label: 'Reopen order…', icon: 'rotate-ccw', onClick: () => changeStatus('In Progress') }] : []),
      ...(!tech ? [{ label: 'Print receipt', icon: 'printer', onClick: () => printOrder(d, 'receipt') }] : []), { label: 'Print job sheet', icon: 'file-text', onClick: () => printOrder(d, 'job') },
      ...(can('sms.send') ? [{ label: 'Send SMS to customer', icon: 'send', onClick: sendSms }] : []),
      ...(!tech && waOn() ? [{ label: 'Share on WhatsApp', icon: 'message-square', onClick: () => window.open(waLink(), '_blank', 'noopener') }] : []),
      ...(!closed && can('orders.write') ? ['hr', { label: 'Cancel order…', icon: 'ban', danger: true, onClick: cancelOrder }] : []),
    ], { align: 'right' }) }, icon('ellipsis'));

    const head = h('div.page-head',
      h('div', h('div.row.wrap', { style: 'gap:10px;margin-bottom:6px' }, h('span.ref.mono', { style: 'color:var(--text-3)' }, o.ref), statusBadge(o.status), !tech && payBadge(o.paymentStatus)), h('h1', o.device), h('p.lead', `${c?.name || ''} · received ${dateOnly(o.receivedAt)}${o.expectedDate ? ` · due ${dateOnly(o.expectedDate)}` : ''}`)),
      h('div.actions', nextBtn, more));

    const progress = o.status === 'Cancelled' ? h('div.notice', icon('ban', 18), 'This order was cancelled.') : h('div.card.stepper-card',
      h('ol.stepper', FLOW.map((s, i) => h('li' + (i < idx ? '.done' : i === idx ? '.cur' : ''), { 'aria-current': i === idx ? 'step' : null }, h('span.dot', i < idx ? icon('check', 14) : String(i + 1)), h('span.lbl', s === 'Ready for Collection' ? 'Ready' : s)))));

    const dl = (rows) => h('dl.dl', rows.filter(Boolean).flatMap(([k, v]) => [h('dt', k), h('dd', v || '—')]));

    const repair = h('div.card', h('div.card-head', h('h2', 'Repair'), (can('orders.write') || (tech && !closed)) && h('button.btn.sm', { onclick: editOrder }, icon('pencil', 14), tech ? 'Add diagnosis' : 'Edit')),
      h('div.card-body', dl([['Problem', o.reportedProblem], ['Diagnosis', o.diagnosis], ['Technician', (d.technician || o.technician)?.name || 'Not assigned'], o.deviceCategory && o.deviceCategory !== 'Phone' && ['Type', o.deviceCategory], o.imei && ['IMEI / serial', h('span.mono', o.imei)], o.colour && ['Colour', o.colour], o.condition && ['Condition', o.condition], o.accessories && ['Left with us', o.accessories], o.notes && ['Notes', o.notes], o.warrantyExpiry && ['Warranty until', dateOnly(o.warrantyExpiry)]])));

    const KIND = { part: 'Part', labour: 'Labour', other: 'Other' };
    const partsCard = h('div.card', h('div.card-head', h('h2', 'Parts used'), !closed && can('inventory.use') && h('button.btn.sm', { onclick: addPart }, icon('plus', 14), 'Add part')),
      d.items.length ? h('div.list', d.items.map((i) => h('div.list-item', h('div.grow', h('div.t', i.description), h('div.s', `${i.qty} used${i.recordedBy ? ` · ${i.recordedBy}` : ''}`))))) : empty('package', 'No parts recorded', 'Parts taken from stock for this job appear here.'));
    const billCard = tech ? partsCard : h('div.card', h('div.card-head', h('h2', 'Bill'), !closed && can('orders.write') && h('button.btn.sm', { onclick: (e) => menu(e.currentTarget, [
        ...(can('inventory.use') ? [{ label: 'Part from stock', icon: 'package', onClick: addPart }] : []), { label: 'Extra labour', icon: 'wrench', onClick: () => addCharge('labour') }, { label: 'Other charge', icon: 'receipt', onClick: () => addCharge('other') }], { align: 'right' }) }, icon('plus', 14), 'Add to bill')),
      h('div.list',
        h('div.list-item', h('div.grow', h('div.t', 'Workmanship'), h('div.s', 'Repair charge quoted at drop-off')), h('span.num', money(o.base))),
        ...d.items.map((i) => h('div.list-item', h('div.grow', h('div.t', i.description), h('div.s', `${KIND[i.kind || 'part']}${i.qty > 1 ? ` · ${i.qty} × ${money(i.unitPrice)}` : ''}`)), h('span.num', money(i.qty * i.unitPrice)),
          !closed && can('orders.write') && h('button.btn.ghost.sm.icon-only', { 'aria-label': 'Remove', title: 'Remove', onclick: () => removeItem(i) }, icon('x', 15))))),
      h('div.card-foot', h('b', { style: 'color:var(--text)' }, 'Total'), h('b.num', { style: 'color:var(--text);font-size:16px' }, money(o.total))));

    const timeline = h('div.card', h('div.card-head', h('h2', 'Timeline')), h('div.card-body', h('div.tl', [
      ...d.history.map((x, i, arr) => h('div.tl-item.' + (i === arr.length - 1 && !closed ? 'now' : 'done'), h('div.tl-dot', i === arr.length - 1 && !closed ? null : icon('check', 12)), h('div', h('div.t', x.toStatus), h('div.s', `${dateTime(x.at)} · ${x.userName}${x.note ? ` · ${x.note}` : ''}`)))),
      ...(!closed ? FLOW.slice(Math.max(0, FLOW.indexOf(o.status)) + 1).slice(0, 3).map((s) => h('div.tl-item.todo', h('div.tl-dot'), h('div', h('div.t', s)))) : []),
    ])));

    const notes = h('div.card', h('div.card-head', h('h2', 'Notes'), can('orders.notes') || can('orders.write') ? h('button.btn.sm', { onclick: addNote }, icon('plus', 14), 'Add') : null),
      d.notes.length ? h('div.list', d.notes.map((n) => h('div.list-item', { style: 'align-items:flex-start' }, h('div.grow', h('div', n.summary), h('div.s', `${n.userName} · ${ago(n.at)}`))))) : empty('message-square', 'No notes yet'));

    const todayIso = new Date().toISOString().slice(0, 10);
    const underWarranty = !tech && o.status === 'Collected' && o.warrantyExpiry && o.warrantyExpiry.slice(0, 10) >= todayIso;
    const returnBack = () => {
      const dr = blankDraft();
      dr.step = 1; dr.returnOfId = o.id;
      dr.customer = { id: c.id, name: c.name, phone: c.phone };
      Object.assign(dr.device, { category: o.deviceCategory || 'Phone', brand: o.brand, model: o.model, imei: o.imei || '', colour: o.colour || '' });
      dr.repair.reportedProblem = `Warranty return of ${o.ref}: `; dr.repair.estimatedCost = '0';
      try { sessionStorage.setItem('df-order-draft-v2', JSON.stringify(dr)); } catch {}
      go('orders/new');
    };
    const warrantyBox = underWarranty ? h('div.notice.blue', icon('shield-check', 18), h('div.grow', `Under warranty until ${dateOnly(o.warrantyExpiry)}.`), can('orders.write') && h('button.btn.sm', { onclick: returnBack }, 'Log warranty return'))
      : o.returnOfId ? h('div.notice', icon('rotate-ccw', 18), 'This is a warranty return. ', h('a', { href: `#/orders/${o.returnOfId}` }, 'View the original order')) : null;
    const photos = photosCard(o.id, { canAdd: can('orders.status') && o.status !== 'Cancelled', canRemove: can('orders.write') });
    const left = [warrantyBox, repair, photos, billCard, timeline].filter(Boolean);
    const right = [];
    if (!tech) {
      right.push(h('div.card', h('div.card-head', h('h2', 'Customer'), h('a.btn.ghost.sm', { href: `#/customers/${c.id}` }, 'Profile', icon('arrow-right', 14))),
        h('div.card-body', h('div.row', { style: 'gap:12px;margin-bottom:12px' }, h('div.avatar.lg', initials(c.name)), h('div', { style: 'min-width:0' }, h('div', { style: 'font-weight:600' }, c.name), h('div.muted', phoneFmt(c.phone)), loyalty(d.customerStats))),
          h('div.row.wrap', h('a.btn.sm', { href: `tel:${c.phone}` }, icon('phone', 14), 'Call'), can('sms.send') && h('button.btn.sm', { onclick: sendSms }, icon('message-square', 14), 'SMS'), waOn() && h('a.btn.sm.wa-btn', { href: waLink(), target: '_blank', rel: 'noopener' }, icon('message-square', 14), 'WhatsApp'), c.email && h('a.btn.sm', { href: `mailto:${c.email}` }, icon('mail', 14), 'Email')))));
      const total = o.total || 0;
      right.push(h('div.card', h('div.card-head', h('h2', 'Payment'), can('payments.write') && o.status !== 'Cancelled' && h('button.btn.sm.dark', { onclick: () => recordPayment(false) }, icon('plus', 14), 'Record payment')),
        h('div.card-body', h('div.stack-sm', { style: 'gap:8px' },
          row('Total bill', money(total)), row('Paid', money(o.net)), h('div.divider', { style: 'margin:4px 0' }),
          h('div.row.between', h('b', 'Balance'), h('b.num', { style: `font-size:20px;color:${o.balance > 0 ? 'var(--text)' : 'var(--green)'}` }, o.balance > 0 ? money(o.balance) : total ? 'Settled' : '—')))),
        d.payments.length ? h('div.list', { style: 'border-top:1px solid var(--border)' }, d.payments.slice().reverse().map((p) => h('div.list-item', h('div.grow', h('div.t', p.type === 'refund' ? 'Refund' : p.method), h('div.s', `${dateTime(p.createdAt)} · ${p.recordedBy}`)), h('span.num', { style: `font-weight:500;color:${p.type === 'refund' ? 'var(--danger)' : 'var(--text)'}` }, `${p.type === 'refund' ? '−' : ''}${money(p.amount)}`)))) : null,
        can('payments.write') && o.net > 0 && o.status !== 'Cancelled' ? h('div.card-foot', h('span', 'Need to return money?'), h('button.btn.ghost.sm', { onclick: () => recordPayment(true) }, 'Record refund')) : null));
    }
    right.push(notes);
    if (!tech && d.sms?.length) right.push(h('div.card', h('div.card-head', h('h2', 'Messages')), h('div.list', d.sms.slice(0, 5).map((s) => h('div.list-item', { style: 'align-items:flex-start' }, h('div.grow', h('div.t', { style: 'font-size:13px;white-space:pre-line;font-weight:400' }, s.message.slice(0, 120) + (s.message.length > 120 ? '…' : '')), h('div.s', `${dateTime(s.createdAt)}`)), badge(s.status, s.status === 'sent' ? 'green' : s.status === 'failed' ? 'red' : 'amber', true))))));
    return [head, progress, h('div.grid.main-side', h('div.stack', left), h('div.stack', right))];
  }
  const row = (k, v, strike) => h('div.row.between', { style: 'font-size:14px' }, h('span.sub', k), h('span.num', { style: strike ? 'color:var(--text-3);text-decoration:line-through' : '' }, v));

  // ---- actions ----
  function changeStatus(to, override = false) {
    const note = textarea({ placeholder: 'Optional note for the history', rows: 2 });
    const needs = to === 'Collected' && d.order.balance > 0;
    modal({ title: `Move to “${to}”`, sub: `${d.order.ref} · ${d.order.device}`,
      body: h('div.stack-sm', needs && h('div.notice', icon('triangle-alert', 18), `GH₵${d.order.balance.toFixed(2)} is still owed on this order.`), to === 'Ready for Collection' && h('div.notice.blue', icon('message-square', 18), 'The customer gets one SMS that the phone is ready.'), field('Note', note)),
      footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), needs && state.user.role !== 'technician' && h('button.btn', { onclick: async (e) => { e.currentTarget.disabled = true; await submit(true); } }, 'Collect anyway'), h('button.btn.dark', { onclick: async (e) => { e.currentTarget.disabled = true; await submit(false); } }, needs ? 'Record payment first' : 'Confirm')].filter(Boolean),
    });
    async function submit(ov) {
      if (needs && !ov) { document.querySelector('.overlay')?.remove(); return recordPayment(); }
      try { const r = await api('orders.updateStatus', { id: d.order.id, status: to, note: note.value.trim(), override: ov }); document.querySelector('.overlay')?.remove(); toast(r.__message + (r.sms === 'failed' ? ' (SMS could not be sent)' : '')); reload(); }
      catch (e) { toast(e.message, 'err'); document.querySelectorAll('.modal-foot button').forEach((b) => (b.disabled = false)); }
    }
  }

  function recordPayment(refund = false) {
    refund = refund === true;
    const amount = moneyInput({ value: refund ? '' : d.order.balance || '', name: 'amount', autofocus: true });
    const method = select(state.meta.paymentMethods || ['Cash'], 'Cash', { name: 'method' });
    const ref = input({ name: 'reference', placeholder: 'Mobile Money transaction ID' });
    const err = h('div.error');
    const body = h('form', { class: 'stack-sm', onsubmit: (e) => e.preventDefault() }, h('div.form-grid', field(refund ? 'Amount to refund' : 'Amount', amount, { hint: refund ? `Paid so far: ${money(d.order.net)}` : `Balance: ${money(d.order.balance)}` }), field('Method', method), field('Reference', ref, { full: true, hint: 'Optional' })), err);
    modal({ title: refund ? 'Record refund' : 'Record payment', sub: d.order.ref, body,
      footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.' + (refund ? 'danger-fill' : 'dark'), { onclick: async (e) => {
        const btn = e.currentTarget; err.textContent = '';
        const a = Number(amount.querySelector('input').value);
        if (!(a > 0)) { err.textContent = 'Enter an amount greater than zero.'; return; }
        btn.disabled = true;
        try { const r = await api('payments.create', { orderId: d.order.id, amount: a, method: method.value, reference: ref.value.trim(), type: refund ? 'refund' : 'payment' }); close(); toast(r.__message || 'Saved'); reload(); }
        catch (ex) { err.textContent = ex.message; btn.disabled = false; }
      } }, refund ? 'Record refund' : 'Save payment')] });
  }

  function editOrder() {
    const o = d.order;
    const f = (n, v, a = {}) => input({ name: n, value: v ?? '', ...a });
    const diag = textarea({ name: 'diagnosis', value: o.diagnosis || '', rows: 3, placeholder: 'What did you find?' });
    const err = h('div.error');
    // Type decides which brands and models are suggested (typing a different one is still allowed).
    const cat = () => typeSel.value || 'Phone';
    const brandC = combo(f('brand', o.brand, { placeholder: 'Select or type a brand' }), brandsFor(o.deviceCategory || 'Phone'));
    const modelC = combo(f('model', o.model, { placeholder: 'Select or type a model' }), modelsFor(o.brand, o.deviceCategory || 'Phone'));
    const typeSel = select(state.meta.deviceCategories || ['Phone'], o.deviceCategory || 'Phone', { name: 'deviceCategory' });
    let prevCat = typeSel.value;
    typeSel.addEventListener('change', () => {
      const bi = brandC.querySelector('input'), mi = modelC.querySelector('input'), typed = bi.value.trim().toLowerCase();
      if (!typed || brandsFor(prevCat).some((x) => x.toLowerCase() === typed)) { bi.value = ''; mi.value = ''; }
      prevCat = typeSel.value; brandC.fill(brandsFor(cat())); modelC.fill(modelsFor(bi.value, cat()));
    });
    brandC.querySelector('input').addEventListener('input', (e) => modelC.fill(modelsFor(e.target.value, cat())));
    let fields;
    if (tech) fields = [field('Diagnosis', diag, { full: true })];
    else fields = [
      field('Type', typeSel), field('IMEI / serial', f('imei', o.imei)),
      field('Brand', brandC), field('Model', modelC), field('Colour', f('colour', o.colour)), field('Left with us', f('accessories', o.accessories), { hint: 'Charger, case, SIM…' }),
      field('Condition on arrival', textarea({ name: 'condition', value: o.condition || '', rows: 2 }), { full: true }),
      field('What is wrong?', textarea({ name: 'reportedProblem', value: o.reportedProblem, rows: 2 }), { full: true }), field('Diagnosis', diag, { full: true }),
      field('Workmanship', moneyInput({ name: 'estimatedCost', value: o.base || '' }), { hint: 'Parts and extras are added on the bill' }),
      field('Technician', select([['', 'Not assigned']], o.technicianId || '', { name: 'technicianId' })), field('Ready by', f('expectedDate', o.expectedDate, { type: 'date' })), field('Notes (staff only)', textarea({ name: 'notes', value: o.notes || '', rows: 2 }), { full: true }),
    ];
    const form = h('form', { onsubmit: (e) => e.preventDefault() }, h('div.form-grid', fields), err);
    if (!tech) api('technicians.list', {}).then((r) => { const s = form.querySelector('[name=technicianId]'); r.items.filter((t) => t.status === 'Active' || t.id === o.technicianId).forEach((t) => s.append(h('option', { value: t.id, selected: t.id === o.technicianId }, t.name))); }).catch(() => {});
    modal({ title: tech ? 'Diagnosis' : 'Edit order', sub: o.ref, body: form,
      footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => {
        const btn = e.currentTarget; btn.disabled = true; err.textContent = '';
        const data = formData(form);
        try { await api('orders.update', { id: o.id, version: o.version, ...data, finalCost: 0 }); close(); toast('Order updated'); reload(); }
        catch (ex) { err.textContent = ex.message; btn.disabled = false; }
      } }, 'Save changes')] });
  }

  function addCharge(kind) {
    const desc = input({ placeholder: kind === 'labour' ? 'e.g. Extra soldering' : 'e.g. Screen protector', autofocus: true });
    const amt = moneyInput();
    const err = h('div.error');
    modal({ title: kind === 'labour' ? 'Add extra labour' : 'Add other charge', sub: 'Added to the bill straight away.', body: h('div.stack-sm', field('What for', desc), field('Amount', amt), err),
      footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => {
        const a = Number(amt.querySelector('input').value);
        if (!desc.value.trim() || !(a > 0)) { err.textContent = 'Enter what it is for and an amount.'; return; }
        e.currentTarget.disabled = true;
        try { await api('orders.addCharge', { id: d.order.id, kind, description: desc.value.trim(), amount: a }); close(); toast('Added to the bill'); reload(); } catch (ex) { err.textContent = ex.message; e.currentTarget.disabled = false; }
      } }, 'Add')] });
  }

  async function removeItem(i) {
    const ok = await confirmDialog({ title: 'Remove from the bill?', message: `${i.description} · ${money(i.qty * i.unitPrice)}${!i.kind || i.kind === 'part' ? '. The part goes back into stock.' : ''}`, confirmLabel: 'Remove', danger: true });
    if (!ok) return;
    try { await api('orders.removeCharge', { id: d.order.id, itemId: i.id }); toast('Removed'); reload(); } catch (e) { toast(e.message, 'err'); }
  }

  async function addPart() {
    let items = [];
    const sel = select([['', 'Loading parts…']], '', { name: 'itemId' });
    const qty = input({ type: 'number', min: 1, value: 1, name: 'qty' });
    const err = h('div.error');
    api('inventory.list', { pageSize: 200 }).then((r) => { items = r.items; sel.replaceChildren(h('option', { value: '' }, 'Choose a part'), ...items.map((i) => h('option', { value: i.id, disabled: i.qty < 1 }, `${i.name} — ${i.qty} in stock`))); }).catch((e) => { err.textContent = e.message; });
    modal({ title: 'Add part used', sub: 'Stock goes down and the price is added to the bill.', body: h('div.stack-sm', h('div.form-grid', field('Part', sel, { full: true }), field('Quantity', qty)), err),
      footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => {
        if (!sel.value) { err.textContent = 'Choose a part.'; return; }
        e.currentTarget.disabled = true;
        try { const r = await api('inventory.use', { orderId: d.order.id, itemId: sel.value, qty: Number(qty.value) || 1 }); close(); toast(r.__message); reload(); } catch (ex) { err.textContent = ex.message; e.currentTarget.disabled = false; }
      } }, 'Add to order')] });
  }

  function addNote() {
    const t = textarea({ rows: 3, placeholder: 'e.g. Customer asked us to keep the SIM tray' });
    const err = h('div.error');
    modal({ title: 'Add note', sub: d.order.ref, body: h('div.stack-sm', t, err), footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => { if (!t.value.trim()) { err.textContent = 'Write a note first.'; return; } e.currentTarget.disabled = true; try { await api('orders.addNote', { id: d.order.id, text: t.value.trim() }); close(); toast('Note added'); reload(); } catch (ex) { err.textContent = ex.message; e.currentTarget.disabled = false; } } }, 'Save note')] });
  }

  // WhatsApp share: opens WhatsApp with the shop's template filled in for this order.
  function waLink() {
    const o = d.order, c = d.customer || o.customer, st = state.settings || {};
    const digits = String(c.phone || '').replace(/\D/g, ''), to = digits.startsWith('0') ? `233${digits.slice(1)}` : digits;
    const site = String(st.site_url || location.origin).replace(/\/+$/, '');
    const vars = { name: String(c.name || 'Customer').split(' ')[0], device: [o.brand, o.model].filter(Boolean).join(' ') || 'device', ref: o.ref, status: o.status, balance: Number(o.balance || 0).toFixed(2), estimate: Number(o.estimatedCost || 0).toFixed(2), expected: o.expectedDate || '', warranty: String(o.warrantyDays || st.default_warranty_days || 30), shop: st.business_name || 'DoctorFix', shopphone: st.business_phone || '', track: `${site}/#/track?ref=${o.ref}` };
    const text = String(st.wa_tpl_share || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
  }
  function loyalty(st) {
    if (!st) return null;
    return st.visits > 1 ? h('div.loyal', h('span.loyal-badge', icon('star', 12), st.visits >= 5 ? 'Loyal customer' : 'Repeat customer'), h('span.muted', `${st.visits} visits · ${money(st.spent)} spent`))
      : h('div.loyal', h('span.loyal-badge.new', 'First visit'));
  }
  function waOn() { return (state.settings || {}).whatsapp_on !== 'no'; }

  async function sendSms() {
    let tpl = '';
    const types = state.meta.smsTypes || {};
    const msg = textarea({ rows: 5, maxlength: 640 });
    const count = h('div.hint');
    const upd = () => { count.textContent = `${msg.value.length} characters · ${Math.max(1, Math.ceil(msg.value.length / 160))} SMS`; };
    msg.addEventListener('input', upd);
    const sel = select([['', 'Write my own'], ...Object.entries(types)], '', { onchange: async (e) => { if (!e.target.value) return; try { const r = await api('sms.preview', { orderId: d.order.id, type: e.target.value }); msg.value = r.message; upd(); } catch (ex) { toast(ex.message, 'err'); } } });
    const err = h('div.error');
    void tpl; upd();
    modal({ title: 'Send SMS', sub: `${(d.customer || d.order.customer).name} · ${phoneFmt((d.customer || d.order.customer).phone)}`, body: h('div.stack-sm', field('Start from a template', sel), field('Message', msg), count, err),
      footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => { if (!msg.value.trim()) { err.textContent = 'Write a message first.'; return; } e.currentTarget.disabled = true; try { const r = await api('sms.send', { orderId: d.order.id, message: msg.value.trim() }); close(); toast(r.__message, r.status === 'failed' ? 'err' : 'ok'); reload(); } catch (ex) { err.textContent = ex.message; e.currentTarget.disabled = false; } } }, icon('send', 16), 'Send')] });
  }

  async function cancelOrder() {
    const reason = await confirmDialog({ title: 'Cancel this order?', message: 'The customer’s device is not returned automatically. Refund any money paid separately.', confirmLabel: 'Cancel order', danger: true, input: { label: 'Reason', placeholder: 'Why is it being cancelled?', required: true } });
    if (!reason) return;
    try { await api('orders.cancel', { id: d.order.id, reason }); toast('Order cancelled'); reload(); } catch (e) { toast(e.message, 'err'); }
  }

  await load(true);
  void go; void query;
  return root;
}
