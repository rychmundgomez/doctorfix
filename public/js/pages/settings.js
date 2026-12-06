// Settings: business details, SMS notifications and templates, receipt terms, team accounts (admin only).
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { can, state } from '../core/state.js';
import { ago, initials } from '../core/format.js';
import { pageHead, field, input, textarea, select, toggle, badge, empty, formData, paged } from '../ui/kit.js';
import { avatar, photoDialog } from '../ui/photo.js';
import { secretInput } from '../ui/secret.js';
import { modal, toast } from '../ui/overlay.js';

const VARS = '{name} {device} {ref} {balance} {estimate} {amount} {warranty} {shopphone}';

export default async function () {
  const admin = can('settings.manage');
  const TABS = [['business', 'Business'], ['sms', 'Notifications'], ['receipt', 'Receipt'], ...(admin ? [['team', 'Team']] : [])];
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

  function draw() {
    if (tab === 'business') body.replaceChildren(settingsForm([h('div.form-grid', field('Business name', input({ name: 'business_name', value: S().business_name })), field('Phone', input({ name: 'business_phone', value: S().business_phone })), field('Email', input({ name: 'business_email', value: S().business_email })), field('Default warranty (days)', input({ name: 'default_warranty_days', type: 'number', value: S().default_warranty_days })), field('Address', input({ name: 'business_address', value: S().business_address }), { full: true }))]));
    else if (tab === 'receipt') body.replaceChildren(settingsForm([field('Terms printed on the receipt', textarea({ name: 'receipt_terms', rows: 7, value: S().receipt_terms }), { hint: 'One line per term.' })]));
    else if (tab === 'sms') {
      const types = state.meta.smsTypes || {};
      body.replaceChildren(settingsForm(Object.entries(types).map(([k, l]) => h('div', { style: 'padding:14px 0;border-bottom:1px solid var(--border)' }, h('div.row.between', { style: 'margin-bottom:8px' }, h('b', l), h('label.row', { style: 'gap:8px;font-size:13px;color:var(--text-2)' }, 'Send automatically', toggle(`sms_on_${k}`, S()[`sms_on_${k}`] !== 'no'))), h('textarea.textarea', { name: `sms_tpl_${k}`, rows: 3, 'aria-label': `${l} message`, value: S()[`sms_tpl_${k}`] }))),
        h('div.notice.blue', { style: 'margin-bottom:8px' }, icon('info', 18), h('div', 'Placeholders: ', h('span.mono', VARS), '. Keep messages free of special symbols (use “GHS”, not “GH₵”) so each SMS stays at 160 characters.'))));
    } else team().then((n) => body.replaceChildren(n));
  }
  draw();
  return h('div.stack', pageHead('Settings', admin ? null : 'Read-only. Ask an administrator to change these.'), tabs, h('div', { style: 'max-width:820px' }, body));
}
