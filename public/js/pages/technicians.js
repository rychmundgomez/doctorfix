import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can } from '../core/state.js';
import { money, initials, phoneFmt, dateOnly, downloadCsv } from '../core/format.js';
import { pageHead, field, input, select, badge, empty, paged, kpiStrip } from '../ui/kit.js';
import { modal, toast } from '../ui/overlay.js';

function form(t, done) {
  const f = h('form', { onsubmit: (e) => e.preventDefault() }, h('div.form-grid', field('Full name', input({ name: 'name', value: t?.name || '' })), field('Phone', input({ name: 'phone', value: t?.phone || '' })), field('Email', input({ name: 'email', value: t?.email || '' })), field('Specialisation', input({ name: 'specialisation', value: t?.specialisation || '', placeholder: 'Screens, motherboards…' })), field('Date joined', input({ name: 'dateJoined', type: 'date', value: t?.dateJoined || '' })), field('Status', select(['Active', 'Inactive'], t?.status || 'Active', { name: 'status' })), field('Commission (%)', input({ name: 'commission', type: 'number', min: 0, max: 100, step: '0.5', value: t?.commission ?? 0 }), { hint: 'Share of each finished job paid to this technician' })));
  const err = h('div.error'); f.append(err);
  modal({ title: t ? 'Edit technician' : 'Add technician', body: f, footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; err.textContent = ''; const data = Object.fromEntries([...f.querySelectorAll('[name]')].map((x) => [x.name, x.value.trim()])); try { await api(t ? 'technicians.update' : 'technicians.create', t ? { id: t.id, ...data } : data); close(); toast('Saved'); done(); } catch (ex) { err.textContent = ex.message; b.disabled = false; } } }, 'Save')] });
}

export default async function () {
  const st = { range: 'month', tab: 'team' };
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
          h('dt', 'Commission'), h('dd.num', t.commission ? `${t.commission}%` : 'Not set'), h('dt', 'Avg. turnaround'), h('dd.num', turnaround(t)), h('dt', 'Revenue'), h('dd.num', money(t.revenue)))),
      footer: (close) => [h('button.btn', { onclick: close }, 'Close'), can('technicians.write') && h('button.btn.dark', { onclick: () => { close(); form(t, load); } }, icon('pencil', 14), 'Edit')] });
  }
  // Commission: what each technician earned on the jobs they finished in the chosen period.
  function jobsModal(t, r) {
    let m;
    m = modal({ title: t.name, sub: `${t.rate}% · ${dateOnly(r.range.from)} to ${dateOnly(r.range.to)}`,
      body: t.list.length ? h('div.list', t.list.map((j) => h('a.list-item.click', { href: `#/orders/${j.id}`, onclick: () => m && m.close() },
        h('div.grow', h('div.t.truncate', `${j.ref} · ${j.device}`), h('div.s.truncate', `${j.customer} · finished ${dateOnly(j.completedAt)}`)),
        h('div', { style: 'text-align:right' }, h('b.num', money(j.commission)), h('div.s.num', j.counted ? `of ${money(j.amount)}` : 'balance owed')))))
        : empty('wrench', 'No finished jobs in this period'),
      footer: (close) => [h('button.btn.dark', { onclick: close }, 'Close')] });
  }
  function commissionView(r) {
    const basisText = { labour: 'workmanship plus extra labour', profit: 'the bill minus the cost of parts', total: 'the whole bill' }[r.basis];
    const text = () => [`Commission ${dateOnly(r.range.from)} to ${dateOnly(r.range.to)}`, ...r.items.filter((t) => t.jobs).map((t) => `${t.name}: ${t.jobs} job${t.jobs === 1 ? '' : 's'}, ${money(t.commission)} (${t.rate}% of ${money(t.amount)})`), `Total: ${money(r.totals.commission)}`].join('\n');
    const csv = () => downloadCsv(`commission-${r.range.from}-to-${r.range.to}.csv`, [['Technician', 'Rate %', 'Jobs', 'Amount', 'Commission'], ...r.items.map((t) => [t.name, t.rate, t.jobs, t.amount, t.commission]), [], ['Order', 'Technician', 'Device', 'Customer', 'Finished', 'Counted', 'Amount', 'Commission'], ...r.items.flatMap((t) => t.list.map((j) => [j.ref, t.name, j.device, j.customer, j.completedAt.slice(0, 10), j.counted ? 'yes' : 'no', j.amount, j.commission]))]);
    const noRate = r.items.some((t) => t.status === 'Active' && !t.rate);
    return h('div.stack',
      kpiStrip([{ label: 'Commission to pay', value: r.totals.commission, format: 'money' }, { label: 'Jobs finished', value: r.totals.jobs }, { label: 'Worked out on', value: r.totals.amount, format: 'money', foot: basisText }]),
      noRate && h('div.notice.blue', icon('info', 18), h('div', 'Some technicians have no commission rate. Open Team, pick the technician and tap Edit to set it.')),
      r.items.length ? h('div.card', h('div.list', r.items.map((t) => h('div.list-item.click', { role: 'button', tabindex: 0, onclick: () => jobsModal(t, r), onkeydown: (e) => { if (e.key === 'Enter') jobsModal(t, r); } },
        h('div.avatar', initials(t.name)),
        h('div.grow', h('div.t.truncate', t.name), h('div.s.truncate', t.rate ? `${t.jobs} ${t.jobs === 1 ? 'job' : 'jobs'} · ${t.rate}% of ${money(t.amount)}${t.notCounted ? ` · ${t.notCounted} unpaid` : ''}` : `${t.jobs} ${t.jobs === 1 ? 'job' : 'jobs'} · no rate set`)),
        h('b.num', money(t.commission)), icon('chevron-right', 16)))))
        : empty('wrench', 'No technicians yet', 'Add your repair staff first.'),
      h('div.row.wrap', { style: 'gap:8px' },
        h('button.btn', { onclick: async () => { try { await navigator.clipboard.writeText(text()); toast('Summary copied'); } catch { toast('Could not copy', 'err'); } } }, icon('copy', 16), 'Copy summary'),
        h('button.btn', { onclick: csv }, icon('download', 16), 'Export CSV')),
      h('p.muted', { style: 'font-size:12.5px' }, `Counted when a job is finished in this period. Worked out on ${basisText}${r.paidOnly ? ', and only once the customer has paid in full' : ''}. Change this in Settings, Workflow.`));
  }
  async function load() {
    body.replaceChildren(h('div.sk', { style: 'height:240px;border-radius:12px' }));
    if (st.tab === 'commission') {
      try { body.replaceChildren(commissionView(await api('technicians.commission', { range: st.range }))); }
      catch (e) { body.replaceChildren(empty('circle-alert', 'Could not work out commission', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
      return;
    }
    try {
      const r = await api('technicians.list', st);
      body.replaceChildren(r.items.length ? h('div.card', paged(r.items, (list) => h('div.list', list.map((t) => row(t))), 8)) : empty('wrench', 'No technicians yet', 'Add your repair staff to assign jobs and track performance.', can('technicians.write') && h('button.btn.primary', { onclick: () => form(null, load) }, 'Add technician')));
    } catch (e) { body.replaceChildren(empty('circle-alert', 'Could not load technicians', e.message, h('button.btn', { onclick: load }, 'Try again'))); }
  }
  const tabs = h('div.tabs', { role: 'tablist' }, [['team', 'Team'], ['commission', 'Commission']].map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(k === st.tab), onclick: () => { st.tab = k; [...tabs.children].forEach((b, i) => b.setAttribute('aria-selected', String(['team', 'commission'][i] === k))); load(); } }, l)));
  load();
  return h('div.stack', pageHead('Technicians', null, seg, can('technicians.write') && h('button.btn.primary', { onclick: () => form(null, load) }, icon('plus', 16), 'Add technician')), tabs, body);
}
