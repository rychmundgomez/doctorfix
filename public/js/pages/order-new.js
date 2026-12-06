// New order: five short steps. Draft survives accidental refresh; a request key stops double-submits.
import { h, icon, uuid, debounce } from '../core/dom.js';
import { api } from '../core/api.js';
import { state } from '../core/state.js';
import { money, phoneFmt } from '../core/format.js';
import { pageHead, field, input, select, textarea, moneyInput, setError } from '../ui/kit.js';
import { toast } from '../ui/overlay.js';
import { go } from '../main.js';

const STEPS = ['Customer', 'Device', 'Problem', 'Estimate', 'Review'];
const CAT_ICON = { Phone: 'smartphone', Tablet: 'tablet', Laptop: 'laptop', Smartwatch: 'watch', Console: 'gamepad-2', Audio: 'headphones', Other: 'cpu' };
const KEY = 'df-order-draft';

export default async function () {
  const meta = state.meta;
  let d = (() => { try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; } })() || { step: 0, key: uuid(), customer: { id: '', name: '', phone: '', altPhone: '', email: '' }, device: { category: 'Phone', brand: '', model: '', imei: '', colour: '', condition: '', accessories: '' }, repair: { reportedProblem: '', repairService: '', notes: '', estimatedCost: '', expectedDate: '', technicianId: '', warrantyDays: state.settings.default_warranty_days || '30' }, payment: { amount: '', method: 'Cash', reference: '' } };
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
  let techs = [];
  api('technicians.list', {}).then((r) => { techs = r.items.filter((t) => t.status === 'Active'); if (d.step === 3) draw(); }).catch(() => {});

  const stepper = h('div.stepper', { 'aria-label': 'Progress' });
  const content = h('div.card-body');
  const foot = h('div.wizard-foot');
  const card = h('div.card', { style: 'max-width:760px' }, h('div.card-body', { style: 'padding-bottom:0' }, stepper), content, foot);
  let busy = false;

  const bind = (obj, key, el) => { const src = el.matches('input,textarea,select') ? el : el.querySelector('input'); src.addEventListener('input', () => { obj[key] = src.value; save(); }); return el; };

  const steps = [
    // 1 customer
    () => {
      const phone = bind(d.customer, 'phone', input({ value: d.customer.phone, inputmode: 'tel', placeholder: '024 123 4567', autofocus: true }));
      const name = bind(d.customer, 'name', input({ value: d.customer.name, placeholder: 'Full name' }));
      const sug = h('div');
      const look = debounce(async () => {
        const q = phone.value.trim();
        if (q.replace(/\D/g, '').length < 4) { sug.replaceChildren(); return; }
        try {
          const r = await api('customers.search', { q });
          sug.replaceChildren(r.items.length ? h('div.suggest', r.items.slice(0, 4).map((c) => h('button', { type: 'button', onclick: () => { d.customer = { id: c.id, name: c.name, phone: c.phone, altPhone: c.altPhone || '', email: c.email || '' }; save(); draw(); } }, h('div', h('div', { style: 'font-weight:500' }, c.name), h('div.muted', { style: 'font-size:12px' }, `${phoneFmt(c.phone)}${c.lastDevice ? ` · last: ${c.lastDevice}` : ''}`)), h('span.badge.green.plain', `${c.orderCount} order${c.orderCount === 1 ? '' : 's'}`)))) : '');
        } catch { sug.replaceChildren(); }
      }, 250);
      phone.addEventListener('input', () => { if (d.customer.id) { d.customer.id = ''; } look(); });
      return h('div.stack-sm',
        d.customer.id && h('div.notice.blue', icon('user', 18), h('div', h('b', 'Returning customer. '), `Details filled in for ${d.customer.name}.`, ' ', h('button.btn.ghost.sm', { type: 'button', style: 'height:22px;padding:0 6px', onclick: () => { d.customer = { id: '', name: '', phone: '', altPhone: '', email: '' }; save(); draw(); } }, 'Not them'))),
        h('div.form-grid', h('div.field', h('label', { for: 'c-phone' }, 'Phone number'), Object.assign(phone, { id: 'c-phone' }), sug, h('div.hint', 'Type a number to find a returning customer')), field('Full name', Object.assign(name, { id: 'c-name' })),
          field('Alternative phone', bind(d.customer, 'altPhone', input({ value: d.customer.altPhone, inputmode: 'tel' })), { hint: 'Optional' }), field('Email', bind(d.customer, 'email', input({ value: d.customer.email, type: 'email' })), { hint: 'Optional' })));
    },
    // 2 device
    () => h('div.stack-sm',
      h('div.field', h('label.label', 'Device type'), h('div.choice', (meta.deviceCategories || Object.keys(CAT_ICON)).map((c) => h('button', { type: 'button', 'aria-pressed': String(d.device.category === c), onclick: () => { d.device.category = c; save(); draw(); } }, icon(CAT_ICON[c] || 'cpu', 22), c)))),
      h('div.form-grid', field('Brand', bind(d.device, 'brand', input({ value: d.device.brand, placeholder: 'Samsung, iPhone, Tecno…' }))), field('Model', bind(d.device, 'model', input({ value: d.device.model, placeholder: 'Galaxy A14' }))),
        field('IMEI / serial', bind(d.device, 'imei', input({ value: d.device.imei, class: 'mono' })), { hint: 'Dial *#06# on the phone to see the IMEI' }), field('Colour', bind(d.device, 'colour', input({ value: d.device.colour }))),
        field('Physical condition', bind(d.device, 'condition', textarea({ value: d.device.condition, placeholder: 'Cracked screen, scratches on back…', rows: 2 })), { full: true }),
        field('Accessories left with us', bind(d.device, 'accessories', input({ value: d.device.accessories, placeholder: 'Charger, case, SIM…' })), { full: true }))),
    // 3 problem
    () => h('div.stack-sm', h('div.form-grid',
      field('What is wrong?', bind(d.repair, 'reportedProblem', textarea({ value: d.repair.reportedProblem, rows: 3, placeholder: 'In the customer’s words' })), { full: true }),
      field('Repair needed', select([['', 'Not sure yet'], ...(meta.repairServices || [])], d.repair.repairService, { onchange: (e) => { d.repair.repairService = e.target.value; save(); } })),
      field('Assign technician', select([['', 'Unassigned'], ...techs.map((t) => [t.id, t.name])], d.repair.technicianId, { onchange: (e) => { d.repair.technicianId = e.target.value; save(); } })),
      field('Expected ready by', bind(d.repair, 'expectedDate', input({ type: 'date', value: d.repair.expectedDate }))),
      field('Warranty (days)', bind(d.repair, 'warrantyDays', input({ type: 'number', min: 0, value: d.repair.warrantyDays }))),
      field('Internal notes', bind(d.repair, 'notes', textarea({ value: d.repair.notes, rows: 2 })), { full: true, hint: 'Only staff see this' }))),
    // 4 estimate
    () => h('div.stack-sm', h('div.form-grid',
      field('Estimated cost', bind(d.repair, 'estimatedCost', moneyInput({ value: d.repair.estimatedCost })), { hint: 'Leave empty if you will quote after diagnosis' }),
      h('div'),
      field('Deposit paid now', bind(d.payment, 'amount', moneyInput({ value: d.payment.amount })), { hint: 'Optional' }),
      field('Payment method', select(meta.paymentMethods || ['Cash'], d.payment.method, { onchange: (e) => { d.payment.method = e.target.value; save(); } })),
      field('Reference no.', bind(d.payment, 'reference', input({ value: d.payment.reference })), { hint: 'Mobile Money transaction ID, if any' }))),
    // 5 review
    () => {
      const row = (k, v) => [h('dt', k), h('dd', v || '—')];
      const bal = Math.max(0, (Number(d.repair.estimatedCost) || 0) - (Number(d.payment.amount) || 0));
      return h('div.stack-sm', h('dl.dl',
        row('Customer', `${d.customer.name} · ${phoneFmt(d.customer.phone)}`), row('Device', `${d.device.brand} ${d.device.model} (${d.device.category})`), row('IMEI', d.device.imei), row('Problem', d.repair.reportedProblem),
        row('Technician', techs.find((t) => t.id === d.repair.technicianId)?.name || 'Unassigned'), row('Ready by', d.repair.expectedDate), row('Estimate', d.repair.estimatedCost ? money(d.repair.estimatedCost) : 'To be quoted'),
        row('Deposit', Number(d.payment.amount) ? `${money(d.payment.amount)} (${d.payment.method})` : 'None'), row('Balance', Number(d.repair.estimatedCost) ? money(bal) : '—')),
        h('div.notice.blue', icon('message-square', 18), 'The customer will receive an SMS confirmation with their order number.'));
    },
  ];

  function validate() {
    const bad = [];
    if (d.step === 0) { if (!d.customer.name.trim()) bad.push(['c-name', 'Enter the customer’s name']); if (!/^\+?[\d\s-]{9,15}$/.test(d.customer.phone.trim())) bad.push(['c-phone', 'Enter a valid phone number']); }
    if (d.step === 1) { if (!d.device.brand.trim()) bad.push([0, 'Enter the brand']); if (!d.device.model.trim()) bad.push([1, 'Enter the model']); }
    if (d.step === 2 && !d.repair.reportedProblem.trim()) bad.push([0, 'Describe the problem']);
    if (d.step === 3) { const dep = Number(d.payment.amount) || 0, est = Number(d.repair.estimatedCost) || 0; if (dep > 0 && est > 0 && dep > est) bad.push([3, 'The deposit is more than the estimate']); }
    return bad;
  }
  function showErrors(bad) {
    const ins = [...content.querySelectorAll('.input,.textarea')];
    bad.forEach(([k, msg]) => { const el = typeof k === 'string' ? content.querySelector(`#${k}`) : ins[k]; if (el) setError(el, msg); });
    (typeof bad[0][0] === 'string' ? content.querySelector(`#${bad[0][0]}`) : ins[bad[0][0]])?.focus();
  }

  async function submit(btn) {
    if (busy) return; busy = true; btn.disabled = true; btn.replaceChildren(icon('loader-circle', 16, 'spin'), 'Creating…');
    try {
      const num = (x) => (x === '' || x == null ? 0 : Number(x));
      const r = await api('orders.create', { idempotencyKey: d.key, customer: d.customer.id ? { id: d.customer.id } : d.customer, device: d.device, repair: { ...d.repair, estimatedCost: num(d.repair.estimatedCost), warrantyDays: num(d.repair.warrantyDays) }, payment: Number(d.payment.amount) > 0 ? { ...d.payment, amount: Number(d.payment.amount) } : undefined });
      try { sessionStorage.removeItem(KEY); } catch {}
      toast(r.__message || 'Order created');
      go(`orders/${r.id}?new=1`);
    } catch (e) { toast(e.message, 'err'); busy = false; btn.disabled = false; btn.replaceChildren('Create order'); }
  }

  function draw() {
    stepper.replaceChildren(...STEPS.map((s, i) => h('div.st' + (i < d.step ? '.done' : i === d.step ? '.cur' : ''), h('i'), h('span', `${i + 1}. ${s}`))));
    content.replaceChildren(h('h2', { style: 'font-size:18px;margin-bottom:16px' }, ['Who is the customer?', 'What device is it?', 'What is the problem?', 'Cost and deposit', 'Check and create'][d.step]), steps[d.step]());
    const last = d.step === STEPS.length - 1;
    const next = h('button.btn.' + (last ? 'primary' : 'dark'), { type: 'button', onclick: (e) => { const bad = validate(); if (bad.length) return showErrors(bad); if (last) return submit(e.currentTarget); d.step += 1; save(); draw(); window.scrollTo(0, 0); } }, last ? 'Create order' : 'Continue', !last && icon('arrow-right', 16));
    foot.replaceChildren(h('button.btn', { type: 'button', onclick: () => { if (d.step === 0) { go('orders'); } else { d.step -= 1; save(); draw(); } } }, d.step === 0 ? 'Cancel' : 'Back'), next);
    content.querySelectorAll('input:not([type=date]),textarea').forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && el.tagName === 'INPUT') { e.preventDefault(); next.click(); } }));
  }
  draw();
  return h('div.stack', pageHead('New order', 'Takes about a minute. You can print the receipt right after.'), card);
}
