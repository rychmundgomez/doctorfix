import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can } from '../core/state.js';
import { money, initials, phoneFmt } from '../core/format.js';
import { pageHead, field, input, select, badge, empty, paged } from '../ui/kit.js';
import { modal, toast } from '../ui/overlay.js';

function form(t, done) {
  const f = h('form', { onsubmit: (e) => e.preventDefault() }, h('div.form-grid', field('Full name', input({ name: 'name', value: t?.name || '' })), field('Phone', input({ name: 'phone', value: t?.phone || '' })), field('Email', input({ name: 'email', value: t?.email || '' })), field('Specialisation', input({ name: 'specialisation', value: t?.specialisation || '', placeholder: 'Screens, motherboards…' })), field('Date joined', input({ name: 'dateJoined', type: 'date', value: t?.dateJoined || '' })), field('Status', select(['Active', 'Inactive'], t?.status || 'Active', { name: 'status' }))));
  const err = h('div.error'); f.append(err);
  modal({ title: t ? 'Edit technician' : 'Add technician', body: f, footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; err.textContent = ''; const data = Object.fromEntries([...f.querySelectorAll('[name]')].map((x) => [x.name, x.value.trim()])); try { await api(t ? 'technicians.update' : 'technicians.create', t ? { id: t.id, ...data } : data); close(); toast('Saved'); done(); } catch (ex) { err.textContent = ex.message; b.disabled = false; } } }, 'Save')] });
}

export default async function () {
  const st = { range: 'month' };
  const body = h('div');
  const seg = h('div.seg', [['week', 'This week'], ['month', 'This month'], ['year', 'This year']].map(([k, l]) => h('button', { 'aria-pressed': String(st.range === k), onclick: () => { st.range = k; [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(['week', 'month', 'year'][i] === k))); load(); } }, l)));
  const turnaround = (t) => (t.avgHours == null ? '—' : t.avgHours < 48 ? `${t.avgHours} hours` : `${(t.avgHours / 24).toFixed(1)} days`);
  function row(t) {
    return h('div.list-item.click', { role: 'button', tabindex: 0, onclick: () => details(t), onkeydown: (e) => { if (e.key === 'Enter') details(t); } },
      h('div.avatar', initials(t.name)),
      h('div.grow', h('div.t.truncate', t.name), h('div.s.truncate', t.specialisation || phoneFmt(t.phone) || 'Technician')),
      t.status !== 'Active' && badge('Inactive', 'muted', true),
      h('div.tech-stats', h('span', h('b.num', t.completed), ' done'), h('span', h('b.num', t.inProgress + t.pending), ' open')),
      h('div.num.tech-rev', money(t.revenue)), icon('chevron-right', 16));
  }
  function details(t) {
    const stat = (k, v) => h('div', h('div.num', { style: 'font-size:22px;font-weight:600' }, v), h('div.muted', { style: 'font-size:12px' }, k));
    modal({ title: t.name, sub: t.status === 'Active' ? 'Technician' : 'Technician · Inactive',
      body: h('div.stack-sm',
        h('div.row', { style: 'gap:14px' }, h('div.avatar.lg', initials(t.name)), h('div', h('div', { style: 'font-weight:600' }, t.name), h('div.muted', t.specialisation || 'No specialisation set'))),
        h('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center' }, stat('Done', t.completed), stat('In repair', t.inProgress), stat('Queued', t.pending)),
        h('div.divider'),
        h('dl.dl', { style: 'grid-template-columns:130px 1fr' },
          h('dt', 'Phone'), h('dd', t.phone ? phoneFmt(t.phone) : '—'), h('dt', 'Email'), h('dd', t.email || '—'), h('dt', 'Date joined'), h('dd', t.dateJoined || '—'), h('dt', 'Status'), h('dd', t.status || 'Active'),
          h('dt', 'Avg. turnaround'), h('dd.num', turnaround(t)), h('dt', 'Revenue'), h('dd.num', money(t.revenue)))),
      footer: (close) => [h('button.btn', { onclick: close }, 'Close'), can('technicians.write') && h('button.btn.dark', { onclick: () => { close(); form(t, load); } }, icon('pencil', 14), 'Edit')] });
  }
  async function load() {
    body.replaceChildren(h('div.sk', { style: 'height:240px;border-radius:12px' }));
    try {
      const r = await api('technicians.list', st);
      body.replaceChildren(r.items.length ? h('div.card', paged(r.items, (list) => h('div.list', list.map((t) => row(t))), 8)) : empty('wrench', 'No technicians yet', 'Add your repair staff to assign jobs and track performance.', can('technicians.write') && h('button.btn.primary', { onclick: () => form(null, load) }, 'Add technician')));
    } catch (e) { body.replaceChildren(empty('circle-alert', 'Could not load technicians', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  load();
  return h('div.stack', pageHead('Technicians', null, seg, can('technicians.write') && h('button.btn.primary', { onclick: () => form(null, load) }, icon('plus', 16), 'Add technician')), body);
}
