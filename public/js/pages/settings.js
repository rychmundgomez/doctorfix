// Settings: business details, SMS notifications and templates, receipt terms, team accounts (admin only).
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { ago, initials } from '../core/format.js';
import { pageHead, field, input, textarea, select, toggle, badge, empty, formData, paged } from '../ui/kit.js';
import { avatar, photoDialog } from '../ui/photo.js';
import { secretInput } from '../ui/secret.js';
import { modal, toast } from '../ui/overlay.js';

const VARS = '{name} {device} {ref} {balance} {estimate} {amount} {warranty} {shop} {shopphone} {track} {feedback}';

export default async function () {
  const admin = can('settings.manage');
  const TABS = [['business', 'Business'], ['workflow', 'Workflow'], ['sms', 'Notifications'], ['receipt', 'Receipt'], ...(admin ? [['team', 'Team']] : [])];
  let tab = 'business';
  const tabs = h('div.tabs', { role: 'tablist' }, TABS.map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(k === tab), onclick: () => { tab = k; [...tabs.children].forEach((b, i) => b.setAttribute('aria-selected', String(TABS[i][0] === k))); draw(); } }, l)));
  const body = h('div');
  const S = () => state.settings;

  function settingsForm(fields, intro) {
    const f = h('form', { onsubmit: (e) => e.preventDefault() }, h('div.card', h('div.card-body', intro, h('div.stack-sm', fields))),
      admin && h('div.row', { style: 'justify-content:flex-end;margin-top:16px' }, h('button.btn.dark', { type: 'submit' }, 'Save changes')));
    f.addEventListener('submit', async () => {
      const data = {}; for (const el of f.querySelectorAll('[name]')) data[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try { const r = await api('settings.update', { settings: data }); toast(r.__message); Object.assign(state.settings, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'boolean' ? (v ? 'yes' : 'no') : v]))); } catch (e) { toast(e.message, 'err'); }
      btn.disabled = false;
    });
    if (!admin) f.querySelectorAll('input,textarea,select').forEach((x) => (x.disabled = true));
    return f;
  }

  async function team() {
    const box = h('div.card', h('div.sk', { style: 'height:160px' }));
    let techs = [];
    try { techs = (await api('technicians.list', {})).items; } catch {}
    async function load() {
      try {
        const r = await api('users.list');
        const mine = (u) => u.username === state.user.username;
        box.replaceChildren(h('div.card-head', h('h2', 'Staff accounts'), h('button.btn.sm.dark', { onclick: () => userForm(null, techs, load) }, icon('user-plus', 14), 'Add user')),
          paged(r.items, (list) => h('div.list', list.map((u) => h('div.list-item', avatar(u, u.role === 'admin' ? '.red' : ''),
            h('div.grow', h('div.t.truncate', u.name, mine(u) && h('span.muted', ' (you)')), h('div.s.truncate', `${u.username} · ${u.credentialType === 'pin' ? 'PIN' : 'Password'} · ${u.lastLoginAt ? `signed in ${ago(u.lastLoginAt)}` : 'never signed in'}`)),
            u.locked && badge('Locked', 'red', true), u.active === 'no' && badge('Disabled', 'muted', true), badge(u.role, u.role === 'admin' ? 'accent' : 'slate', true),
            h('button.btn.ghost.sm.icon-only', { 'aria-label': `Change photo for ${u.name}`, onclick: () => photoDialog(u, load) }, icon('camera', 15)),
            h('button.btn.ghost.sm.icon-only', { 'aria-label': `Edit ${u.name}`, onclick: () => userForm(u, techs, load) }, icon('pencil', 15))))), 8));
      } catch (e) { box.replaceChildren(empty('circle-alert', 'Could not load users', e.message)); }
    }
    load();
    return box;
  }

  function userForm(u, techs, done) {
    const self = u && u.username === state.user.username;
    const role = select([['manager', 'Manager: orders, customers, payments, reports'], ['technician', 'Technician: assigned jobs only'], ['admin', 'Admin: everything']], u?.role || 'manager', { name: 'role', disabled: self });
    const tech = select([['', 'Choose technician profile'], ...techs.map((t) => [t.id, t.name])], u?.technicianId || '', { name: 'technicianId' });
    const wt = field('Technician profile', tech, { hint: 'Technicians only see jobs assigned to this profile' });
    const sync = () => { wt.hidden = role.value !== 'technician'; }; role.addEventListener('change', sync); sync();
    const sec = secretInput({ type: u?.credentialType || 'password', label: u ? 'Reset' : '', required: !u });
    const f = h('form', { onsubmit: (e) => e.preventDefault() }, h('div.form-grid', field('Full name', input({ name: 'name', value: u?.name || '', autocomplete: 'name' })), field('Username', input({ name: 'username', value: u?.username || '', autocapitalize: 'none', autocomplete: 'username' })), field('Role', role, { full: true }), wt, sec,
      u && !self && h('label.row', { style: 'gap:10px;grid-column:1/-1' }, toggle('active', u.active !== 'no'), 'Account active'), u?.locked && h('label.row', { style: 'gap:10px;grid-column:1/-1' }, toggle('unlock', false), 'Unlock this account')));
    const err = h('div.error', { role: 'alert' }); f.append(err);
    const save = async (e) => {
      const b = e.currentTarget; b.disabled = true; err.textContent = '';
      const data = formData(f);
      if (self) { data.role = u.role; data.active = true; }
      else if (u && data.active === undefined) data.active = true;
      data.secret = sec.value; data.credentialType = sec.kind;
      if (!data.secret) { delete data.secret; delete data.credentialType; }
      if (!u && !data.secret) { err.textContent = 'Set a password or PIN for this user.'; b.disabled = false; return; }
      try {
        const r = await api(u ? 'users.update' : 'users.create', u ? { id: u.id, ...data } : data);
        close(); toast(r.__message || 'Saved');
        if (r.signOut) { state.user = null; location.reload(); return; }
        if (self) { location.reload(); return; }
        done();
      } catch (ex) { err.textContent = ex.message; b.disabled = false; }
    };
    let close = () => {};
    modal({ title: u ? (self ? 'Edit your account' : 'Edit user') : 'Add user', body: f, footer: (c) => { close = c; return [h('button.btn', { onclick: c }, 'Cancel'), h('button.btn.dark', { onclick: save }, 'Save')]; } });
  }

  const sw = (name, label, hint) => h('label.set-row', h('div', h('b', label), hint && h('small', hint)), toggle(name, S()[name] === 'yes'));
  const sect = (title, ...kids) => h('div.set-sect', h('h3', title), ...kids);
  const hours = Array.from({ length: 24 }, (_, i) => [String(i), `${i % 12 || 12}:00 ${i < 12 ? 'am' : 'pm'}`]);
  function workflow() {
    const all = state.meta.allPaymentMethods || state.meta.paymentMethods || [];
    const on = new Set(String(S().payment_methods || '').split(',').filter(Boolean).length ? String(S().payment_methods).split(',') : all);
    const pm = h('input', { type: 'hidden', name: 'payment_methods', value: [...on].join(',') });
    const boxes = all.map((m) => h('label.chk', h('input', { type: 'checkbox', checked: on.has(m), onchange: (e) => { e.target.checked ? on.add(m) : on.delete(m); pm.value = all.filter((x) => on.has(x)).join(','); } }), m));
    return settingsForm([
      sect('New orders',
        h('div.form-grid',
          field('Order number prefix', input({ name: 'order_prefix', value: S().order_prefix || 'DFX', maxlength: 6, autocapitalize: 'characters' }), { hint: `Next order looks like ${(S().order_prefix || 'DFX').toUpperCase()}-${new Date().getFullYear()}-0001` }),
          field('Default turnaround (days)', input({ name: 'default_turnaround_days', type: 'number', min: 0, max: 60, value: S().default_turnaround_days, placeholder: 'Leave empty for none' }), { hint: 'Pre-fills “Ready by” on new orders' })),
        sw('require_imei', 'Require IMEI / serial', 'Staff cannot save an order without it'),
        sw('require_deposit', 'Require a deposit', 'Applies when a price is entered'),
        h('div.form-grid', field('Minimum deposit (%)', input({ name: 'min_deposit_percent', type: 'number', min: 0, max: 100, value: S().min_deposit_percent || '0' }), { hint: '0 means any amount' }))),
      sect('Payments accepted', h('div.chk-grid', boxes), pm, h('small.muted', 'Only ticked methods appear when taking payments. Old records keep their method.')),
      sect('Opening hours', h('div.form-grid',
        field('Opens', h('select.select', { name: 'open_hour' }, hours.map(([v, l]) => h('option', { value: v, selected: String(S().open_hour ?? '8') === v }, l)))),
        field('Closes', h('select.select', { name: 'close_hour' }, hours.map(([v, l]) => h('option', { value: v, selected: String(S().close_hour ?? '20') === v }, l))))),
        h('small.muted', 'Used for the Busy times chart on the dashboard.')),
      sect('Technician commission',
        field('Commission is worked out on', h('select.select', { name: 'commission_basis' }, [['labour', 'Labour: workmanship plus extra labour'], ['profit', 'Profit: the bill minus the cost of parts'], ['total', 'The whole bill']].map(([v, l]) => h('option', { value: v, selected: (S().commission_basis || 'labour') === v }, l)))),
        sw('commission_paid_only', 'Only count jobs that are paid in full', 'A job with a balance owed earns no commission yet'),
        h('small.muted', 'Set each technician\u2019s rate under Technicians, Edit. The report is on the Commission tab.')),
    ]);
  }
  // Time picker: tap "Set time" to open the phone/browser clock. Empty means "not set".
  function timeField(name, value, emptyLabel) {
    const norm = (v) => { const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(v || '')); return m ? `${m[1].padStart(2, '0')}:${m[2] || '00'}` : ''; };
    const fmt = (v) => { if (!v) return emptyLabel || 'Not set'; const [hh, mm] = v.split(':').map(Number); return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`; };
    const inp = h('input.time-native', { type: 'time', name, value: norm(value), step: 60, 'aria-label': 'Choose time' });
    const label = h('span.time-val', fmt(inp.value));
    const open = () => { try { inp.showPicker(); } catch { inp.focus(); inp.click(); } };
    const clear = emptyLabel && h('button.btn.ghost.sm', { type: 'button', onclick: () => { inp.value = ''; label.textContent = fmt(''); clear.hidden = true; } }, 'Clear');
    if (clear) clear.hidden = !inp.value;
    inp.addEventListener('input', () => { label.textContent = fmt(inp.value); if (clear) clear.hidden = !inp.value; });
    inp.addEventListener('change', () => { label.textContent = fmt(inp.value); if (clear) clear.hidden = !inp.value; });
    return h('div.time-field', h('button.btn.time-btn', { type: 'button', onclick: open }, icon('clock', 16), label, h('span.time-set', 'Set time')), inp, clear);
  }

  function smsExtras() {
    return [
      sect('Pickup reminders',
        h('div.form-grid',
          field('First reminder after (days)', input({ name: 'reminder_first_days', type: 'number', min: 1, max: 60, value: S().reminder_first_days || '3' })),
          field('Second reminder after (days)', input({ name: 'reminder_second_days', type: 'number', min: 0, max: 90, value: S().reminder_second_days || '7' }), { hint: '0 turns the second reminder off' }),
          field('Send reminders at', timeField('reminder_hour', S().reminder_hour, 'Whenever the app is open'), { hint: 'Set a time to send once a day. Needs the daily job installed.', full: true }))),
      sect('Low stock alerts',
        sw('low_stock_sms', 'Text the owner when a part runs low', 'Sent once when a part reaches its minimum, and again when it runs out'),
        h('small.muted', 'Goes to the number under \u201cSend the daily summary to\u201d below. Set each part\u2019s minimum on the Inventory page.')),
      sect('Customer feedback',
        h('div.form-grid',
          field('Ask after pickup (days)', input({ name: 'feedback_days', type: 'number', min: 1, max: 30, value: S().feedback_days || '1' }), { hint: '1 means the day after they collect' }),
          field('Send at', timeField('feedback_hour', S().feedback_hour || '10:00'), { hint: 'Needs the daily job installed. Turn the text on or off above, under Feedback request.' }),
          field('Google review link (optional)', input({ name: 'review_link', type: 'url', value: S().review_link || '', placeholder: 'https://g.page/r/\u2026' }), { hint: 'Customers who give 4 or 5 stars are offered this link', full: true }))),
      sect('Tracking and sharing',
        sw('sms_track_link', 'Add tracking link to the first SMS', 'Customers can follow their repair online'),
        sw('whatsapp_on', 'Show WhatsApp button on orders', 'Opens WhatsApp with the message below'),
        field('WhatsApp message', h('textarea.textarea', { name: 'wa_tpl_share', rows: 4, value: S().wa_tpl_share || '' }), { hint: 'Also supports {status}' })),
      sect('Close the day',
        sw('closing_auto', 'Send the day summary automatically', 'Needs the daily job installed (cron-worker)'),
        h('div.form-grid', field('Send it at', timeField('closing_hour', S().closing_hour || '19:00'))),
        h('div.form-grid', field('Send the daily summary to', input({ name: 'closing_sms_phone', type: 'tel', value: S().closing_sms_phone || '', placeholder: S().business_phone || 'Owner phone' }), { hint: 'Empty uses the business phone' }))),
    ];
  }

  function draw() {
    if (tab === 'business') body.replaceChildren(settingsForm([h('div.form-grid', field('Business name', input({ name: 'business_name', value: S().business_name })), field('Phone', input({ name: 'business_phone', value: S().business_phone })), field('Email', input({ name: 'business_email', value: S().business_email })), field('Default warranty (days)', input({ name: 'default_warranty_days', type: 'number', value: S().default_warranty_days })), field('Address', input({ name: 'business_address', value: S().business_address }), { full: true }))]));
    else if (tab === 'workflow') body.replaceChildren(workflow());
    else if (tab === 'receipt') body.replaceChildren(settingsForm([field('Terms printed on the receipt', textarea({ name: 'receipt_terms', rows: 7, value: S().receipt_terms }), { hint: 'One line per term.' })]));
    else if (tab === 'sms') {
      const types = state.meta.smsTypes || {};
      body.replaceChildren(settingsForm([...Object.entries(types).map(([k, l]) => h('div', { style: 'padding:14px 0;border-bottom:1px solid var(--border)' }, h('div.row.between', { style: 'margin-bottom:8px' }, h('b', l), h('label.row', { style: 'gap:8px;font-size:13px;color:var(--text-2)' }, 'Send automatically', toggle(`sms_on_${k}`, S()[`sms_on_${k}`] !== 'no'))), h('textarea.textarea', { name: `sms_tpl_${k}`, rows: 5, 'aria-label': `${l} message`, value: S()[`sms_tpl_${k}`] }))), ...smsExtras()],
        h('div.notice.blue', { style: 'margin-bottom:8px' }, icon('info', 18), h('div', 'Placeholders: ', h('span.mono', VARS), '. Keep messages free of special symbols (use “GHS”, not “GH₵”) so each SMS stays at 160 characters.'))));
    } else team().then((n) => body.replaceChildren(n));
  }
  draw();
  return h('div.stack', pageHead('Settings', admin ? null : 'Read-only. Ask an administrator to change these.'), tabs, h('div', { style: 'max-width:820px' }, body));
}
