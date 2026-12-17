// New order in three short steps: who, what phone and fault, price. A request key stops double-submits.
import { h, icon, uuid, debounce } from '../core/dom.js';
import { api } from '../core/api.js';
import { state } from '../core/state.js';
import { money, phoneFmt } from '../core/format.js';
import { pageHead, field, input, textarea, moneyInput, select, setError } from '../ui/kit.js';
import { toast } from '../ui/overlay.js';
import { go } from '../main.js';
import { combo } from '../ui/combo.js';
import { COLOURS, brandsFor, modelsFor } from '../core/devices.js';

const STEPS = ['Customer', 'Phone', 'Price'];
const TITLES = ['Who is the customer?', 'About the phone', 'Workmanship and deposit'];
const KEY = 'df-order-draft-v2';
const S = () => state.settings || {};
const readyBy = () => { const n = Number(S().default_turnaround_days); if (!n) return ''; const t = new Date(); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); };
export const blankDraft = () => ({ step: 0, key: uuid(), customer: { id: '', name: '', phone: '' }, device: { category: 'Phone', brand: '', model: '', imei: '', colour: '', condition: '', accessories: '' }, repair: { reportedProblem: '', estimatedCost: '', expectedDate: readyBy(), technicianId: '' }, payment: { amount: '', method: 'Cash' } });

export default async function () {
  const meta = state.meta;
  let d = (() => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } })() || blankDraft();
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
  let techs = [];
  api('technicians.list', {}).then((r) => { techs = r.items.filter((t) => t.status === 'Active'); if (d.step === 2) draw(); }).catch(() => {});

  const stepper = h('div.stepper', { 'aria-label': 'Progress' });
  const content = h('div.card-body');
  const foot = h('div.wizard-foot');
  const card = h('div.card', { style: 'max-width:640px' }, h('div.card-body', { style: 'padding-bottom:0' }, stepper), content, foot);
  let busy = false;
  const bind = (obj, key, el) => { const src = el.matches('input,textarea,select') ? el : el.querySelector('input'); src.addEventListener('input', () => { obj[key] = src.value; save(); }); return el; };

  const steps = [
    () => {
      const phone = bind(d.customer, 'phone', input({ id: 'c-phone', value: d.customer.phone, inputmode: 'tel', placeholder: '024 123 4567', autofocus: true }));
      const name = bind(d.customer, 'name', input({ id: 'c-name', value: d.customer.name, placeholder: 'Full name' }));
      const sug = h('div');
      const look = debounce(async () => {
        const q = phone.value.trim();
        if (q.replace(/\D/g, '').length < 4) { sug.replaceChildren(); return; }
        try {
          const r = await api('customers.search', { q });
          sug.replaceChildren(r.items.length ? h('div.suggest', r.items.slice(0, 4).map((c) => h('button', { type: 'button', onclick: () => { d.customer = { id: c.id, name: c.name, phone: c.phone }; save(); draw(); } }, h('div', h('div', { style: 'font-weight:500' }, c.name), h('div.muted', { style: 'font-size:12px' }, phoneFmt(c.phone))), h('span.badge.green.plain', `${c.orderCount} before`)))) : '');
        } catch { sug.replaceChildren(); }
      }, 250);
      phone.addEventListener('input', () => { d.customer.id = ''; look(); });
      return h('div.stack-sm',
        d.customer.id && h('div.notice.blue', icon('user', 18), h('div', 'Returning customer. ', h('button.btn.ghost.sm', { type: 'button', style: 'height:22px;padding:0 6px', onclick: () => { d.customer = { id: '', name: '', phone: '' }; save(); draw(); } }, 'Not them'))),
        field('Phone number', phone, { id: 'c-phone' }), sug, field('Full name', name, { id: 'c-name' }));
    },
    () => {
      const cat = () => d.device.category || 'Phone';
      const brandIn = combo(input({ value: d.device.brand, placeholder: 'Select or type a brand', autofocus: true }), brandsFor(cat()));
      const modelIn = combo(input({ value: d.device.model, placeholder: 'Select or type a model' }), modelsFor(d.device.brand, cat()));
      brandIn.querySelector('input').addEventListener('input', (e) => modelIn.fill(modelsFor(e.target.value, cat())));
      const idHint = () => (['Phone', 'Tablet'].includes(cat()) ? 'Dial *#06# on the phone' : 'Serial number is on the label or under the device');
      const imeiField = field(S().require_imei === 'yes' ? 'IMEI / serial *' : 'IMEI / serial', bind(d.device, 'imei', input({ id: 'd-imei', value: d.device.imei, class: 'mono' })), { hint: idHint() });
      // Changing the Type swaps the brand and model lists; a brand picked from the old list is cleared, a typed one is kept.
      const onType = (e) => {
        const was = brandsFor(cat()).map((x) => x.toLowerCase()), typed = d.device.brand.trim().toLowerCase();
        d.device.category = e.target.value;
        const bi = brandIn.querySelector('input'), mi = modelIn.querySelector('input');
        if (!typed || was.includes(typed)) { bi.value = ''; mi.value = ''; d.device.brand = ''; d.device.model = ''; }
        brandIn.fill(brandsFor(cat())); modelIn.fill(modelsFor(d.device.brand, cat()));
        imeiField.querySelector('.hint').textContent = idHint();
        save();
      };
      return h('div.stack-sm', h('div.form-grid',
      field('Type', select(meta.deviceCategories || ['Phone'], d.device.category, { onchange: onType })), imeiField,
      field('Brand', bind(d.device, 'brand', brandIn)), field('Model', bind(d.device, 'model', modelIn)),
      field('Colour', bind(d.device, 'colour', combo(input({ value: d.device.colour, placeholder: 'Select or type a colour' }), COLOURS))), field('Left with us', bind(d.device, 'accessories', input({ value: d.device.accessories, placeholder: 'Charger, case, SIM…' }))),
      field('Condition on arrival', bind(d.device, 'condition', textarea({ value: d.device.condition, rows: 2, placeholder: 'Scratches, cracks, dents…' })), { full: true }),
      field('What is wrong?', bind(d.repair, 'reportedProblem', textarea({ value: d.repair.reportedProblem, rows: 3, placeholder: 'e.g. Cracked screen' })), { full: true })));
    },
    () => {
      const bal = Math.max(0, (Number(d.repair.estimatedCost) || 0) - (Number(d.payment.amount) || 0));
      return h('div.stack-sm', h('div.form-grid',
        field('Workmanship', bind(d.repair, 'estimatedCost', moneyInput({ value: d.repair.estimatedCost, autofocus: true })), { hint: 'Repair charge. Parts and extras are added later and raise the total.' }),
        field(`Deposit paid now (min ${minPct()}%)`, bind(d.payment, 'amount', moneyInput({ id: 'p-amount', value: d.payment.amount })), { hint: Number(d.repair.estimatedCost) ? `Between GHS ${need().toFixed(2)} and GHS ${(Number(d.repair.estimatedCost) - 0.01).toFixed(2)}` : 'Required once workmanship is entered' }),
        field('Paid by', select(meta.paymentMethods || ['Cash'], d.payment.method, { onchange: (e) => { d.payment.method = e.target.value; save(); } })),
        field('Ready by', bind(d.repair, 'expectedDate', input({ type: 'date', value: d.repair.expectedDate }))),
        techs.length ? field('Technician', select([['', 'Not assigned'], ...techs.map((t) => [t.id, t.name])], d.repair.technicianId, { onchange: (e) => { d.repair.technicianId = e.target.value; save(); } }), { full: true }) : null),
        h('div.card', { style: 'background:var(--surface-2);box-shadow:none' }, h('div.card-body', { style: 'padding:14px 16px' }, h('div.row.between', h('span.sub', `${d.device.brand} ${d.device.model} · ${d.customer.name}`), h('b.num', Number(d.repair.estimatedCost) ? `Balance ${money(bal)}` : 'Workmanship to be agreed')))));
    },
  ];

  const minPct = () => Math.max(50, Number(S().min_deposit_percent) || 0);
  const need = () => Math.ceil((Number(d.repair.estimatedCost) || 0) * minPct()) / 100;
  function validate() {
    const bad = [];
    if (d.step === 0) { if (!d.customer.name.trim()) bad.push(['c-name', 'Enter the customer’s name']); if (!/^\+?[\d\s-]{9,15}$/.test(d.customer.phone.trim())) bad.push(['c-phone', 'Enter a valid phone number']); }
    if (d.step === 1) { if (!d.device.brand.trim()) bad.push([0, 'Enter the brand']); if (!d.device.model.trim()) bad.push([1, 'Enter the model']); if (!d.repair.reportedProblem.trim()) bad.push([2, 'Describe the problem']); if (S().require_imei === 'yes' && !String(d.device.imei || '').trim()) bad.push(['d-imei', 'IMEI / serial is required']); }
    if (d.step === 2) { const dep = Number(d.payment.amount) || 0, est = Number(d.repair.estimatedCost) || 0; if (est > 0) { if (dep + 0.001 < need()) bad.push(['p-amount', `Deposit of at least GHS ${need().toFixed(2)} (${minPct()}%) is required`]); else if (dep >= est) bad.push(['p-amount', 'The deposit must be less than the workmanship']); } }
    return bad;
  }
  function showErrors(bad) {
    const ins = [...content.querySelectorAll('.input,.textarea')];
    const get = (k) => (typeof k === 'string' ? content.querySelector(`#${k}`) : ins[k]);
    bad.forEach(([k, msg]) => { const el = get(k); if (el) setError(el, msg); });
    get(bad[0][0])?.focus();
  }

  async function submit(btn) {
    if (busy) return; busy = true; btn.disabled = true; btn.replaceChildren(icon('loader-circle', 16, 'spin'), 'Saving…');
    try {
      const est = Number(d.repair.estimatedCost) || 0, dep = Number(d.payment.amount) || 0;
      const r = await api('orders.create', { idempotencyKey: d.key, returnOfId: d.returnOfId || '', customer: d.customer.id ? { id: d.customer.id } : { name: d.customer.name, phone: d.customer.phone }, device: { ...d.device }, repair: { reportedProblem: d.repair.reportedProblem, estimatedCost: est, expectedDate: d.repair.expectedDate, technicianId: d.repair.technicianId }, payment: dep > 0 ? { amount: dep, method: d.payment.method } : undefined });
      try { sessionStorage.removeItem(KEY); } catch {}
      toast(r.__message || 'Order created');
      go(`orders/${r.id}?new=1`);
    } catch (e) { toast(e.message, 'err'); busy = false; btn.disabled = false; btn.replaceChildren('Create order'); }
  }

  function draw() {
    stepper.replaceChildren(...STEPS.map((s, i) => h('div.st' + (i < d.step ? '.done' : i === d.step ? '.cur' : ''), h('i'), h('span', `${i + 1}. ${s}`))));
    content.replaceChildren(h('h2', { style: 'font-size:18px;margin-bottom:16px' }, TITLES[d.step]), steps[d.step]());
    const last = d.step === STEPS.length - 1;
    const next = h('button.btn.' + (last ? 'primary' : 'dark'), { type: 'button', onclick: (e) => { const bad = validate(); if (bad.length) return showErrors(bad); if (last) return submit(e.currentTarget); d.step += 1; save(); draw(); window.scrollTo(0, 0); } }, last ? 'Create order' : 'Continue', !last && icon('arrow-right', 16));
    foot.replaceChildren(h('button.btn', { type: 'button', onclick: () => { if (d.step === 0) go('orders'); else { d.step -= 1; save(); draw(); } } }, d.step === 0 ? 'Cancel' : 'Back'), next);
    content.querySelectorAll('input:not([type=date])').forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); next.click(); } }));
  }
  draw();
  return h('div.stack', pageHead('New order', null), card);
}
