// Public page for customers: no sign-in. Open it at  /#/track
import { h, icon, mount } from '../core/dom.js';
import { api } from '../core/api.js';
import { dateOnly, dateTime } from '../core/format.js';

const STEPS = [['Received', 'Received'], ['In Progress', 'Being repaired'], ['Ready for Collection', 'Ready to collect'], ['Collected', 'Collected']];
const NOTE = { Received: 'We have your phone and will start soon.', 'In Progress': 'Our technician is working on it.', 'Ready for Collection': 'Your phone is ready. Please come and collect it.', Collected: 'You have collected this phone. Thank you.', Cancelled: 'This repair was cancelled. Please call us if you have questions.' };

export function showTrack(root) {
  document.title = 'Track your repair · DoctorFix';
  const ref = h('input.input', { name: 'ref', placeholder: 'Order number, e.g. DFX-2026-0001', autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Order number' });
  const phone = h('input.input', { name: 'phone', type: 'tel', inputmode: 'tel', placeholder: 'Phone number you gave us', 'aria-label': 'Phone number' });
  const err = h('div.err', { role: 'alert' });
  const out = h('div');
  const btn = h('button.btn.dark.lg.block', { type: 'submit' }, 'Check status');
  const q = new URLSearchParams(location.hash.split('?')[1] || ''); if (q.get('ref')) ref.value = q.get('ref');
  const result = (r) => {
    const when = (k) => { const hit = [...(r.history || [])].reverse().find((x) => x.status === k); return hit ? dateOnly(hit.at) : ''; };
    const idx = STEPS.findIndex(([k]) => k === r.status);
    return h('div.track-card',
      h('div.track-head', h('div', h('div.muted', r.ref), h('b', r.device)), h('span.track-status' + (r.status === 'Cancelled' ? '.bad' : ''), r.status === 'Ready for Collection' ? 'Ready' : r.status)),
      r.status !== 'Cancelled' && h('ol.track-steps', STEPS.map(([k, l], i) => h('li' + (i < idx ? '.done' : i === idx ? '.cur' : ''), h('span.dot', i < idx ? icon('check', 14) : String(i + 1)), h('span', l, when(k) && h('small.track-when', when(k)))))),
      (r.history || []).length > 1 && h('div.track-hist', h('b', 'Updates'), h('ol', [...r.history].reverse().map((x) => h('li', h('span.track-hist-dot'), h('div', h('div', x.status === 'Ready for Collection' ? 'Ready for collection' : x.status), h('small.muted', dateTime(x.at))))))),
      h('p.track-note', NOTE[r.status] || ''),
      h('dl.dl', { style: 'grid-template-columns:120px 1fr' }, h('dt', 'Received'), h('dd', dateOnly(r.receivedAt)), r.expectedDate && [h('dt', 'Expected'), h('dd', dateOnly(r.expectedDate))], r.completedAt && [h('dt', 'Finished'), h('dd', dateOnly(r.completedAt))]));
  };
  mount(root, h('div.login.track',
    h('aside.login-side', h('img', { src: '/assets/brand/logo-white.png', alt: 'DoctorFix Premium Phone Repairs' })),
    h('main.login-main', h('div.login-col',
      h('div.login-head', h('h1', 'Where is my phone?'), h('p', 'Enter your order number and the phone number on the order.')),
      h('form', { onsubmit: async (e) => {
        e.preventDefault(); err.textContent = ''; out.replaceChildren(); btn.disabled = true; btn.textContent = 'Checking…';
        try { const r = await api('track.lookup', { ref: ref.value, phone: phone.value }); out.replaceChildren(result(r)); }
        catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; btn.textContent = 'Check status'; }
      } }, h('div.field', ref), h('div.field', phone), err, btn), out,
      h('div.foot', h('span', 'DoctorFix Premium Phone Repairs'))))));
}
