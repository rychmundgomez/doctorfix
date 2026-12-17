// End-to-end API tests against the fake Google Sheet. Run with:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeGoogle } from './fake-google.mjs';
import { hashPassword } from '../lib/auth.js';

const fake = installFakeGoogle();
fake.env.ADMIN_PASSWORD_HASH = await hashPassword('OwnerPass123');
const { onRequest } = await import('../functions/api/index.js');

let cookie = '';
let hits = 0; // a fresh client address per call so the login rate limit does not interfere
async function call(action, data = {}, { as, raw } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: 'https://crm.test', 'CF-Connecting-IP': `10.0.${Math.floor(++hits / 250)}.${hits % 250}`, ...(as !== undefined ? { Cookie: as } : cookie ? { Cookie: cookie } : {}) };
  const res = await onRequest({ env: fake.env, request: new Request('https://crm.test/api', { method: 'POST', headers, body: JSON.stringify({ action, data }) }) });
  const set = res.headers.get('Set-Cookie');
  if (set && as === undefined) cookie = set.split(';')[0];
  const body = await res.json();
  return raw ? { res, body, set } : Object.assign(body, { status: res.status });
}
const ok = (r, msg) => assert.equal(r.success, true, `${msg || ''} ${r.error || ''}`);

test('a new sheet called Untitled spreadsheet is renamed on first use', async () => {
  await call('auth.login', { username: 'owner', password: 'OwnerPass123' }, { as: '' });
  assert.equal(fake.state.title, 'DoctorFix CRM');
});

test('login, bad password, and the session cookie', async () => {
  const bad = await call('auth.login', { username: 'owner', password: 'nope' });
  assert.equal(bad.status, 401);
  assert.equal((await call('orders.list')).status, 401);
  const r = await call('auth.login', { username: 'owner', password: 'OwnerPass123' }, { raw: true });
  assert.equal(r.body.success, true);
  assert.match(r.set, /HttpOnly/);
  assert.match(r.set, /SameSite=Strict/);
  cookie = r.set.split(';')[0];
  ok(await call('auth.me'));
});

test('rejects cross-site requests', async () => {
  const res = await onRequest({ env: fake.env, request: new Request('https://crm.test/api', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.test', Cookie: cookie }, body: '{"action":"auth.me"}' }) });
  assert.equal(res.status, 403);
});

let order; let customer;
test('create an order: new customer, deposit, SMS, unique reference, idempotent retry', async () => {
  const payload = { idempotencyKey: 'key-1', customer: { name: 'Kwame Mensah', phone: '0244123456' }, device: { category: 'Phone', brand: 'Apple', model: 'iPhone 12', imei: '3566' }, repair: { reportedProblem: 'Cracked screen', repairService: 'Screen Replacement', estimatedCost: 500, expectedDate: '2999-01-01' }, payment: { amount: 250, method: 'Mobile Money' } };
  const r = await call('orders.create', payload);
  ok(r);
  assert.match(r.data.ref, /^DFX-\d{4}-0001$/);
  assert.equal(r.data.sms, 'sent');
  assert.equal(fake.state.sms[0].recipients[0], '233244123456');
  assert.match(fake.state.sms[0].message, /Hello Kwame, your Apple iPhone 12 has been received/);
  const again = await call('orders.create', payload);
  assert.equal(again.data.duplicate, true);
  assert.equal(fake.state.sheets.ORDERS.rows.length, 2); // header + one order
  const g = await call('orders.get', { id: r.data.id });
  order = g.data.order; customer = g.data.customer;
  assert.equal(order.balance, 250);
  assert.equal(order.paymentStatus, 'Partially Paid');
  assert.equal(g.data.history.length, 1);
});

test('returning customer is matched by phone, not duplicated', async () => {
  const r = await call('orders.create', { customer: { name: 'Kwame M.', phone: '+233244123456' }, device: { brand: 'Samsung', model: 'A14' }, repair: { reportedProblem: 'No charge', estimatedCost: 120 }, payment: { amount: 60, method: 'Cash' } });
  ok(r);
  assert.equal(fake.state.sheets.CUSTOMERS.rows.length, 2);
  assert.match(r.data.ref, /0002$/);
  const dup = await call('customers.create', { name: 'X', phone: '0244123456' });
  assert.equal(dup.status, 409);
  const s = await call('customers.search', { q: '0244123' });
  assert.equal(s.data.items[0].orderCount, 2);
});

test('payments: partial, overpayment blocked, ledger never edited, balance maths', async () => {
  const over = await call('payments.create', { orderId: order.id, amount: 400 });
  assert.equal(over.status, 400);
  ok(await call('payments.create', { orderId: order.id, amount: 150.5, method: 'Cash' }));
  ok(await call('payments.create', { orderId: order.id, amount: 99.5, method: 'Cash' }));
  const g = await call('orders.get', { id: order.id });
  assert.equal(g.data.order.balance, 0);
  assert.equal(g.data.order.paymentStatus, 'Fully Paid');
  assert.equal(g.data.payments.length, 3);
  assert.equal(fake.state.sheets.PAYMENTS.rows.length, 5);
});

test('workflow: collection is blocked while a balance is owed, history is recorded, SMS sent once', async () => {
  const o2 = (await call('orders.list', { q: 'Samsung' })).data.items[0];
  const blocked = await call('orders.updateStatus', { id: o2.id, status: 'Collected' });
  assert.equal(blocked.status, 409);
  ok(await call('orders.updateStatus', { id: order.id, status: 'In Progress' }));
  const before = fake.state.sms.length;
  ok(await call('orders.updateStatus', { id: order.id, status: 'Ready for Collection' }));
  assert.equal(fake.state.sms.length, before + 1);
  assert.match(fake.state.sms.at(-1).message, /ready for collection/);
  ok(await call('orders.updateStatus', { id: order.id, status: 'In Progress' }));
  ok(await call('orders.updateStatus', { id: order.id, status: 'Ready for Collection' }));
  assert.equal(fake.state.sms.length, before + 1, 'no duplicate SMS when the same status is reached again');
  ok(await call('orders.updateStatus', { id: order.id, status: 'Collected' }));
  const g = await call('orders.get', { id: order.id });
  assert.ok(g.data.order.warrantyExpiry);
  assert.deepEqual(g.data.history.map((h) => h.toStatus), ['Received', 'In Progress', 'Ready for Collection', 'In Progress', 'Ready for Collection', 'Collected']);
});

test('SMS failure does not undo the business action; failed message can be retried', async () => {
  fake.state.smsFail = true;
  const r = await call('orders.create', { customer: { name: 'Ama', phone: '0551112222' }, device: { brand: 'Tecno', model: 'Spark 10' }, repair: { reportedProblem: 'Battery', estimatedCost: 80 }, payment: { amount: 40, method: 'Cash' } });
  ok(r);
  assert.equal(r.data.sms, 'failed');
  fake.state.smsFail = false;
  const h = await call('sms.history', { status: 'failed' });
  assert.equal(h.data.counts.failed, 1);
  const retry = await call('sms.retry', { id: h.data.items[0].id });
  assert.equal(retry.data.status, 'sent');
});

test('inventory: purchase adds stock + expense, use deducts and links to order, negative stock blocked', async () => {
  const part = await call('inventory.create', { name: 'iPhone 12 Screen', compatible: 'iPhone 12', category: 'Screens', qty: 2, minQty: 2, unitCost: 250, price: 450, supplier: 'Accra Parts' });
  ok(part);
  const o3 = (await call('orders.list', { q: 'Tecno' })).data.items[0];
  ok(await call('inventory.use', { orderId: o3.id, itemId: part.data.id, qty: 1 }));
  assert.equal((await call('inventory.use', { orderId: o3.id, itemId: part.data.id, qty: 5 })).status, 409);
  ok(await call('inventory.adjust', { itemId: part.data.id, type: 'purchase', qty: 4, unitCost: 280 }));
  const list = await call('inventory.list', {});
  const item = list.data.items[0];
  assert.equal(item.qty, 5);
  assert.equal(item.unitCost, 274); // weighted average of 1@250 (left after use) and 4@280
  const exp = await call('expenses.list', {});
  assert.equal(exp.data.total, 1120);
  const mv = await call('inventory.movements', { itemId: part.data.id });
  assert.equal(mv.data.total, 3);
});

test('expenses, dashboard and reports reflect real records', async () => {
  ok(await call('expenses.create', { category: 'Rent', description: 'Shop rent', amount: 300 }));
  const d = await call('dashboard.overview', { range: 'year' });
  ok(d);
  assert.equal(d.data.kpis.totalOrders, 3);
  assert.equal(d.data.kpis.collected, 600);
  assert.equal(d.data.kpis.expenses, 1420);
  assert.equal(d.data.kpis.netProfit, -820);
  assert.equal(d.data.kpis.completed, 1);
  assert.equal(d.data.kpis.avgRepairValue, 500);
  assert.equal(d.data.kpis.outstanding, 550); // 60 (Samsung) + 40 (Tecno) + 450 (screen used on the Tecno order is added to its bill)
  assert.equal(d.data.lowStock.length, 0);
  const a = await call('dashboard.analytics', { range: 'month' });
  ok(a);
  assert.equal(a.data.paymentBreakdown.reduce((s, x) => s + x.total, 0), 600);
  const f = await call('reports.financial', { range: 'year' });
  assert.equal(f.data.totals.profit, -820);
  assert.equal(f.data.totals.invoiced, 1150);
  const s = await call('reports.sales', { range: 'year' });
  assert.ok(s.data.byBrand.some((x) => x.key === 'Apple'));
});

test('cancel keeps the record and flags money to refund; refund restores the ledger', async () => {
  const o = (await call('orders.list', { q: 'Samsung' })).data.items[0];
  ok(await call('payments.create', { orderId: o.id, amount: 50 }));
  const c = await call('orders.cancel', { id: o.id, reason: 'Customer changed mind' });
  assert.equal(c.data.refundDue, 110);
  ok(await call('payments.create', { orderId: o.id, amount: 110, type: 'refund' }));
  const g = await call('orders.get', { id: o.id });
  assert.equal(g.data.order.status, 'Cancelled');
  assert.equal(g.data.order.paymentStatus, 'Refunded');
  assert.equal((await call('orders.update', { id: o.id, brand: 'x', model: 'y', reportedProblem: 'z' })).status, 409);
});

test('roles: technician sees only assigned jobs, no money, cannot create or see customers', async () => {
  const tech = await call('technicians.create', { name: 'Yaw Boateng', specialisation: 'Screens' });
  ok(tech);
  const o = (await call('orders.list', { q: 'Tecno' })).data.items[0];
  const full = (await call('orders.get', { id: o.id })).data.order;
  ok(await call('orders.update', { ...full, technicianId: tech.data.id, expectedDate: '', version: full.version }));
  ok(await call('users.create', { username: 'yaw', name: 'Yaw Boateng', role: 'technician', technicianId: tech.data.id, password: 'TechPass123' }));
  const login = await call('auth.login', { username: 'yaw', password: 'TechPass123' }, { raw: true, as: '' });
  assert.equal(login.body.success, true);
  const tc = login.set.split(';')[0];
  const list = await call('orders.list', {}, { as: tc });
  ok(list);
  assert.equal(list.data.items.length, 1);
  assert.equal(list.data.items[0].estimatedCost, undefined);
  assert.equal(list.data.items[0].customer.phone, undefined);
  assert.equal((await call('customers.list', {}, { as: tc })).status, 403);
  assert.equal((await call('payments.list', {}, { as: tc })).status, 403);
  assert.equal((await call('orders.create', {}, { as: tc })).status, 403);
  assert.equal((await call('dashboard.overview', {}, { as: tc })).status, 403);
  assert.equal((await call('orders.updateStatus', { id: o.id, status: 'Collected' }, { as: tc })).status, 403);
  ok(await call('orders.updateStatus', { id: o.id, status: 'In Progress' }, { as: tc }));
  ok(await call('orders.addNote', { id: o.id, text: 'Replaced the battery' }, { as: tc }));
  const other = (await call('orders.list', { status: 'All' })).data.items.find((x) => x.id !== o.id);
  assert.equal((await call('orders.get', { id: other.id }, { as: tc })).status, 403);
});

test('account lockout after repeated failures; validation rejects bad input', async () => {
  for (let i = 0; i < 5; i++) await call('auth.login', { username: 'yaw', password: 'wrong' }, { as: '' });
  const locked = await call('auth.login', { username: 'yaw', password: 'TechPass123' }, { as: '' });
  assert.equal(locked.status, 429);
  assert.equal((await call('orders.create', { customer: { name: 'A', phone: '123' }, device: { brand: 'a', model: 'b' }, repair: { reportedProblem: 'x' } })).status, 400);
  assert.equal((await call('expenses.create', { category: 'Nonsense', description: 'x', amount: 5 })).status, 400);
  assert.equal((await call('expenses.create', { category: 'Rent', description: '=HYPERLINK("x")', amount: 5 })).success, true);
  assert.ok(fake.state.sheets.EXPENSES.rows.some((r) => r[2] === "'=HYPERLINK(\"x\")"), 'formula injection neutralised');
  assert.equal((await call('nope.nothing')).status, 404);
});

test('accounts: password 8-12 or PIN 4-6, admin edits and resets, staff change their own, built-in admin is editable', async () => {
  // length rules
  const base = { username: 'ama', name: 'Ama Mensah', role: 'manager' };
  assert.equal((await call('users.create', { ...base, password: 'short' })).status, 400);
  assert.equal((await call('users.create', { ...base, password: 'waytoolongpassword' })).status, 400);
  assert.equal((await call('users.create', { ...base, credentialType: 'pin', password: '123' })).status, 400);
  assert.equal((await call('users.create', { ...base, credentialType: 'pin', password: '1234567' })).status, 400);
  assert.equal((await call('users.create', { ...base, credentialType: 'pin', password: '12ab' })).status, 400);
  const ama = await call('users.create', { ...base, credentialType: 'pin', secret: '4821' });
  ok(ama);
  assert.equal(ama.data.credentialType, 'pin');
  const inPin = await call('auth.login', { username: 'ama', password: '4821' }, { raw: true, as: '' });
  assert.equal(inPin.body.success, true);
  const amaCookie = inPin.set.split(';')[0];

  // admin resets her PIN to a password
  const reset = await call('users.update', { id: ama.data.id, name: 'Ama Mensah', role: 'manager', active: true, credentialType: 'password', secret: 'Secret2024' });
  ok(reset);
  assert.equal((await call('auth.me', {}, { as: amaCookie })).status, 401, 'old session ends when the secret is reset');
  assert.equal((await call('auth.login', { username: 'ama', password: '4821' }, { as: '' })).status, 401);
  const inPass = await call('auth.login', { username: 'ama', password: 'Secret2024' }, { raw: true, as: '' });
  assert.equal(inPass.body.success, true);
  const c2 = inPass.set.split(';')[0];

  // she switches back to a PIN herself; the current secret is required
  assert.equal((await call('auth.changeCredential', { current: 'nope', type: 'pin', secret: '9090' }, { as: c2 })).status, 400);
  assert.equal((await call('auth.changeCredential', { current: 'Secret2024', type: 'pin', secret: '90' }, { as: c2 })).status, 400);
  ok(await call('auth.changeCredential', { current: 'Secret2024', type: 'pin', secret: '9090' }, { as: c2 }));
  assert.equal((await call('auth.login', { username: 'ama', password: '9090' }, { as: '' })).status, 200);

  // built-in administrator: rename, then sign in with the same password; reset to a PIN
  const listed = (await call('users.list')).data.items.find((u) => u.builtIn);
  assert.ok(listed, 'built-in admin is listed');
  const renamed = await call('users.update', { id: listed.id, name: 'Ofori Gideon', role: 'admin', active: true });
  ok(renamed);
  assert.equal((await call('auth.me')).data.user.name, 'Ofori Gideon', 'current session continues after the first edit');
  assert.equal((await call('users.list')).data.items.some((u) => u.builtIn), false);
  assert.equal((await call('users.update', { id: renamed.data.id, name: 'x', role: 'manager', active: true })).status, 400, 'cannot demote yourself');
  assert.equal((await call('auth.login', { username: 'owner', password: 'OwnerPass123' }, { as: '' })).status, 200);
  const pinned = await call('users.update', { id: renamed.data.id, name: 'Ofori Gideon', role: 'admin', active: true, credentialType: 'pin', secret: '2468' });
  ok(pinned);
  assert.equal(pinned.data.signOut, true);
  assert.equal((await call('auth.login', { username: 'owner', password: 'OwnerPass123' }, { as: '' })).status, 401);
  const back = await call('auth.login', { username: 'owner', password: '2468' }, { raw: true, as: '' });
  assert.equal(back.body.success, true);
  cookie = back.set.split(';')[0];
});

test('audit log captured the important actions', async () => {
  const log = fake.state.sheets.ACTIVITY_LOGS.rows.map((r) => r[4]);
  for (const a of ['order.create', 'order.status', 'payment.payment', 'payment.refund', 'order.cancel', 'inventory.use', 'expense.create', 'user.create']) assert.ok(log.includes(a), `missing ${a}`);
});

test('everything added to an order is added to its price automatically', async () => {
  const c = await call('orders.create', { idempotencyKey: 'key-charges', customer: { name: 'Ato Quaye', phone: '0207778899' }, device: { brand: 'Tecno', model: 'Camon 20' }, repair: { reportedProblem: 'Broken screen', estimatedCost: 100 }, payment: { amount: 50, method: 'Cash' } });
  ok(c);
  const id = c.data.id;
  let o = (await call('orders.get', { id })).data.order;
  assert.equal(o.total, 100); assert.equal(o.balance, 50);
  const part = (await call('inventory.create', { name: 'Camon 20 Screen', category: 'Screens', qty: 3, minQty: 1, unitCost: 200, price: 300 })).data;
  ok(await call('inventory.use', { orderId: id, itemId: part.id, qty: 2 }));
  o = (await call('orders.get', { id })).data.order;
  assert.equal(o.partsTotal, 600); assert.equal(o.total, 700); assert.equal(o.balance, 650);
  const ch = await call('orders.addCharge', { id, kind: 'labour', description: 'Extra soldering', amount: 50 });
  ok(ch);
  o = (await call('orders.get', { id })).data.order;
  assert.equal(o.labourTotal, 50); assert.equal(o.total, 750); assert.equal(o.balance, 700); assert.equal(o.base, 100);
  assert.equal((await call('orders.addCharge', { id, kind: 'part', description: 'x', amount: 5 })).status, 400);
  ok(await call('orders.removeCharge', { id, itemId: ch.data.id }));
  const g = await call('orders.get', { id });
  assert.equal(g.data.order.total, 700);
  // removing the screens puts them back in stock and takes them off the bill
  const screens = g.data.items.find((i) => i.kind === 'part');
  ok(await call('orders.removeCharge', { id, itemId: screens.id }));
  assert.equal((await call('orders.get', { id })).data.order.total, 100);
  assert.equal((await call('inventory.list', { q: 'Camon 20' })).data.items[0].qty, 3);
});

test('profile photos: own photo, admin sets another, bad data and other people are refused', async () => {
  const pic = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  const kofi = await call('users.create', { username: 'kofi', name: 'Kofi Boateng', role: 'manager', secret: 'Secret2024' });
  ok(kofi);
  const login = await call('auth.login', { username: 'kofi', password: 'Secret2024' }, { raw: true, as: '' });
  const kc = login.set.split(';')[0];
  ok(await call('auth.setAvatar', { avatar: pic }, { as: kc }), 'own photo');
  assert.equal((await call('auth.me', {}, { as: kc })).data.user.avatar, pic);
  assert.equal((await call('auth.setAvatar', { avatar: 'data:text/html;base64,AAAA' }, { as: kc })).status, 400);
  assert.equal((await call('auth.setAvatar', { avatar: 'x'.repeat(50) }, { as: kc })).status, 400);
  assert.equal((await call('auth.setAvatar', { avatar: pic, id: 'env-admin' }, { as: kc })).status, 403);
  ok(await call('auth.setAvatar', { avatar: '', id: kofi.data.id }), 'admin clears it');
  assert.equal((await call('auth.me', {}, { as: kc })).data.user.avatar, '');
  ok(await call('auth.setAvatar', { avatar: pic, id: kofi.data.id }), 'admin sets it');
  assert.equal((await call('users.list')).data.items.find((u) => u.username === 'kofi').avatar, pic);
});

test('public tracking: order number plus phone shows status only; wrong phone is refused', async () => {
  const list = await call('orders.list', { status: 'All', pageSize: 5 });
  const o = list.data.items[0];
  const full = await call('orders.get', { id: o.id });
  const phone = full.data.customer.phone;
  const good = await call('track.lookup', { ref: o.ref.toLowerCase(), phone }, { as: '' });
  ok(good);
  assert.equal(good.data.status, o.status);
  assert.equal(good.data.balance, undefined);
  assert.equal(good.data.customer, undefined);
  assert.equal((await call('track.lookup', { ref: o.ref, phone: '0200000000' }, { as: '' })).status, 404);
  assert.equal((await call('track.lookup', { ref: o.ref, phone: '' }, { as: '' })).status, 400);
});

test('photos, alerts, closing summary and warranty return link', async () => {
  const list = await call('orders.list', { status: 'All', pageSize: 5 });
  const o = list.data.items[0];
  const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  const added = await call('photos.add', { orderId: o.id, kind: 'before', data: jpg });
  ok(added);
  assert.equal((await call('photos.add', { orderId: o.id, kind: 'after', data: 'data:image/png;base64,AAAA' })).status, 400);
  assert.equal((await call('photos.list', { orderId: o.id })).data.items.length, 1);
  ok(await call('photos.remove', { id: added.data.id }));
  assert.equal((await call('photos.list', { orderId: o.id })).data.items.length, 0);
  const a = await call('dashboard.alerts');
  ok(a); assert.equal(typeof a.data.total, 'number');
  const c = await call('dashboard.closing');
  ok(c); assert.match(c.data.text, /closing/); assert.equal(typeof c.data.collected, 'number');
  const full = await call('orders.get', { id: o.id });
  const ret = await call('orders.create', { customer: { id: full.data.customer.id }, device: { category: 'Phone', brand: 'Tecno', model: 'Spark 10' }, repair: { reportedProblem: 'Same fault again', estimatedCost: 0 }, returnOfId: o.id });
  ok(ret);
  assert.equal((await call('orders.get', { id: ret.data.id })).data.order.returnOfId, o.id);
});

test('Google Drive photos: full picture goes to the right folder, thumbnail stays, removal trashes it', async () => {
  fake.env.DRIVE_UPLOAD_URL = 'https://drive.test/exec'; fake.env.DRIVE_UPLOAD_SECRET = 'drive-secret';
  try {
    const o = (await call('orders.list', { status: 'All', pageSize: 5 })).data.items[0];
    const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
    const full = 'data:image/jpeg;base64,/9j/FULLFULLFULL==';
    const a = await call('photos.add', { orderId: o.id, kind: 'other', data: jpg, full });
    ok(a, 'add');
    const files = Object.values(fake.state.drive.files);
    assert.equal(files.at(-1).folder, 'Other photos');
    assert.equal(a.data.driveId.startsWith('f'), true);
    const g = await call('photos.get', { id: a.data.id }); assert.equal(g.data, full);
    ok(await call('photos.remove', { id: a.data.id }));
    assert.equal(fake.state.drive.files[a.data.driveId], undefined);
    const me = (await call('auth.me')).data.user;
    ok(await call('auth.setAvatar', { avatar: jpg }));
    assert.equal(Object.values(fake.state.drive.files).some((f) => f.folder === 'Profile pictures'), true, me.username);
  } finally { delete fake.env.DRIVE_UPLOAD_URL; delete fake.env.DRIVE_UPLOAD_SECRET; }
});

test('profile photo is served as a short image link to signed-in users only', async () => {
  const me = (await call('auth.me')).data.user;
  ok(await call('auth.setAvatar', { avatar: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==' }));
  const get = (c) => onRequest({ env: fake.env, request: new Request(`https://crm.test/api?avatar=${me.id}`, { headers: c ? { Cookie: c } : {} }) });
  const r = await get(cookie);
  assert.equal(r.status, 200); assert.equal(r.headers.get('Content-Type'), 'image/jpeg');
  assert.equal((await get('')).status, 401);
});

test('admin can rename accounts (own and others); duplicates and bad names are refused; renamed owner can still sign in', async () => {
  await call('auth.login', { username: 'owner', password: '2468' });
  const users = (await call('users.list')).data.items;
  const me = users.find((u) => u.username === 'owner');
  const other = await call('users.create', { username: 'rename.me', name: 'Rename Me', role: 'manager', secret: 'Secret1234', credentialType: 'password' });
  ok(other, 'create');
  const upd = (u, username, extra = {}) => call('users.update', { id: u.id, name: u.name, role: u.role, active: u.active !== 'no', technicianId: u.technicianId || '', username, ...extra });
  const oid = other.data.id;
  assert.equal((await upd({ id: oid, name: 'Rename Me', role: 'manager' }, 'owner')).status, 409);
  assert.equal((await upd({ id: oid, name: 'Rename Me', role: 'manager' }, 'a b')).status, 400);
  ok(await upd({ id: oid, name: 'Rename Me', role: 'manager' }, 'Renamed.User'), 'rename other');
  assert.equal((await call('auth.login', { username: 'renamed.user', password: 'Secret1234' }, { as: '' })).status, 200);
  assert.equal((await call('auth.login', { username: 'rename.me', password: 'Secret1234' }, { as: '' })).status, 401);
  // the built-in owner renames themself: new name works, old name stops working, session stays valid
  ok(await upd(me, 'boss'), 'rename owner');
  assert.equal((await call('auth.me')).data.user.username, 'boss');
  { const r = await call('auth.login', { username: 'boss', password: '2468' }, { as: '' }); assert.equal(r.status, 200, JSON.stringify(r)); }
  assert.equal((await call('auth.login', { username: 'owner', password: '2468' }, { as: '' })).status, 401);
  const names = (await call('users.list')).data.items.map((u) => u.username);
  assert.equal(names.includes('owner'), false); assert.equal(names.includes('boss'), true);
});

test('busy times heat map returns a weekday-by-hour grid', async () => {
  const r = await call('dashboard.busy', {});
  ok(r, 'busy');
  assert.equal(r.data.grid.length, 7); assert.equal(r.data.grid[0].length, 24);
  assert.equal(r.data.grid.flat().reduce((s, n) => s + n, 0), r.data.total);
});

test('first SMS carries the tracking link even when the saved template has none', async () => {
  ok(await call('settings.update', { settings: { sms_tpl_received: 'Hello {name}, {device} received. Order: {ref}' } }));
  const before = fake.state.sms.length;
  ok(await call('orders.create', { idempotencyKey: 'key-track', customer: { name: 'Ama Track', phone: '0201112223' }, device: { category: 'Phone', brand: 'Apple', model: 'iPhone 11' }, repair: { reportedProblem: 'Battery', repairService: 'Battery', estimatedCost: 100, expectedDate: '2099-01-01' }, payment: { amount: 50, method: 'Cash' } }), 'order');
  assert.equal(fake.state.sms.length, before + 1);
  assert.match(fake.state.sms.at(-1).message, /Track your repair: https:\/\/.+\/#\/track\?ref=DFX-/);
});

test('pickup reminder: only ready orders, once per day', async () => {
  const list = (await call('orders.list', { status: 'All', pageSize: 50 })).data.items;
  const notReady = list.find((o) => o.status !== 'Ready for Collection');
  const r1 = await call('orders.remind', { ids: [notReady.id] });
  ok(r1, 'remind'); assert.equal(r1.data.sent, 0);
  const ready = list.find((o) => o.status === 'Ready for Collection');
  if (ready) {
    const a = await call('orders.remind', { ids: [ready.id] }); ok(a);
    const b = await call('orders.remind', { ids: [ready.id] }); assert.equal(b.data.sent, 0);
  }
});

test('workflow settings change how orders and payments behave', async () => {
  const base = (k) => ({ idempotencyKey: k, customer: { name: 'Set Ting', phone: '0207654321' }, device: { category: 'Phone', brand: 'Tecno', model: 'Spark 10' }, repair: { reportedProblem: 'Screen', repairService: 'Screen', estimatedCost: 400, expectedDate: '2099-01-01' } });
  assert.equal((await call('settings.update', { settings: { order_prefix: 'x1' } })).status, 400);
  ok(await call('settings.update', { settings: { order_prefix: 'drx', require_imei: true, min_deposit_percent: '60', payment_methods: 'Cash' } }));
  assert.equal((await call('orders.create', base('w1'))).status, 400); // no IMEI
  const withImei = (k, pay) => ({ ...base(k), device: { ...base(k).device, imei: '35123' }, payment: pay });
  assert.equal((await call('orders.create', withImei('w2', { amount: 200, method: 'Cash' }))).status, 400); // under 60%
  assert.equal((await call('orders.create', withImei('w3', { amount: 240, method: 'Mobile Money' }))).status, 400); // method off
  assert.equal((await call('orders.create', withImei('w3b', { amount: 400, method: 'Cash' }))).status, 400); // deposit equals workmanship
  assert.equal((await call('orders.create', { ...base('w3c'), device: { ...base('w3c').device, imei: '35123' } })).status, 400); // no deposit
  const good = await call('orders.create', withImei('w4', { amount: 240, method: 'Cash' }));
  ok(good, 'order'); assert.match(good.data.order?.ref || good.data.ref, /^DRX-\d{4}-0001$/);
  const meta = (await call('settings.get')).data.meta;
  assert.deepEqual(meta.paymentMethods, ['Cash']);
  ok(await call('settings.update', { settings: { order_prefix: 'DFX', require_imei: false, min_deposit_percent: '50', payment_methods: meta.allPaymentMethods.join(',') } }));
});

test('daily job: needs the secret; sends the closing summary once at the closing hour', async () => {
  const run = (secret, hour) => onRequest({ env: { ...fake.env, CRON_SECRET: 'cron-secret-123' }, request: new Request('https://crm.test/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(secret ? { 'X-Cron-Secret': secret } : {}) }, body: JSON.stringify({ action: 'cron.run', data: { time: hour } }) }) }).then((r) => r.json().then((j) => ({ status: r.status, ...j })));
  assert.equal((await run('', 19)).status, 401);
  assert.equal((await run('wrong-secret-12', 19)).status, 401);
  ok(await call('settings.update', { settings: { closing_auto: true, closing_hour: '19:30', last_closing_date: '' } }));
  assert.equal((await run('cron-secret-123', '19:15')).data.closing, false);
  const before = fake.state.sms.length;
  const a = await run('cron-secret-123', '19:45'); assert.equal(a.status, 200); assert.equal(a.data.closing, true);
  const b = await run('cron-secret-123', '20:00'); assert.equal(b.data.closing, false);
  assert.equal(fake.state.sms.length, before + 1);
  ok(await call('settings.update', { settings: { closing_auto: false } }));
});

test('tracking shows status history without private details', async () => {
  const o = (await call('orders.list', { status: 'All', pageSize: 50 })).data.items.find((x) => x.status !== 'Received');
  const full = (await call('orders.get', { id: o.id })).data;
  const r = await call('track.lookup', { ref: o.ref, phone: full.customer.phone }, { as: '' });
  assert.equal(r.status, 200);
  assert.equal(r.data.history[0].status, 'Received');
  assert.equal(Object.keys(r.data.history[0]).sort().join(), 'at,status');
  assert.ok(full.customerStats.visits >= 1);
});

const newOrder = async (key, extra = {}) => { const r = await call('orders.create', { idempotencyKey: key, customer: { name: 'Ama Boateng', phone: '0201112233' }, device: { category: 'Phone', brand: 'Samsung', model: 'Galaxy A14' }, repair: { reportedProblem: 'Screen', estimatedCost: 300, expectedDate: '2999-01-01', ...extra }, payment: { amount: (extra.estimatedCost ?? 300) / 2, method: 'Cash' } }); ok(r); return r.data; };

test('low stock: the owner is texted once when a part hits its minimum, and again when it runs out', async () => {
  ok(await call('settings.update', { settings: { closing_sms_phone: '0245556677', low_stock_sms: true } }));
  const part = (await call('inventory.create', { name: 'A14 Battery', category: 'Batteries', qty: 4, minQty: 2, unitCost: 40, price: 90, supplier: 'Accra Parts' })).data;
  const o = await newOrder('low-1');
  const n0 = fake.state.sms.length;
  ok(await call('inventory.use', { orderId: o.id, itemId: part.id, qty: 1 })); // 3 left: above the minimum
  assert.equal(fake.state.sms.length, n0);
  ok(await call('inventory.use', { orderId: o.id, itemId: part.id, qty: 1 })); // 2 left: at the minimum
  assert.equal(fake.state.sms.length, n0 + 1);
  assert.equal(fake.state.sms.at(-1).recipients[0], '233245556677');
  assert.match(fake.state.sms.at(-1).message, /A14 Battery is low: 2 left \(minimum 2\)/);
  ok(await call('inventory.use', { orderId: o.id, itemId: part.id, qty: 1 })); // 1 left: no repeat
  assert.equal(fake.state.sms.length, n0 + 1);
  ok(await call('inventory.use', { orderId: o.id, itemId: part.id, qty: 1 })); // 0 left: out of stock
  assert.match(fake.state.sms.at(-1).message, /A14 Battery is OUT of stock/);
  const log = (await call('sms.history', {})).data.items.find((m) => /OUT of stock/.test(m.message));
  assert.equal(log.type, 'stock');
  ok(await call('settings.update', { settings: { low_stock_sms: false } }));
  const p2 = (await call('inventory.create', { name: 'A14 Port', category: 'Charging Ports', qty: 2, minQty: 2, unitCost: 10, price: 30 })).data;
  const n1 = fake.state.sms.length;
  ok(await call('inventory.use', { orderId: o.id, itemId: p2.id, qty: 1 }));
  assert.equal(fake.state.sms.length, n1, 'switched off in Settings');
  ok(await call('settings.update', { settings: { low_stock_sms: true } }));
});

test('technician commission: rate x job amount on the chosen basis, only jobs finished in the range', async () => {
  const t = (await call('technicians.create', { name: 'Yaw Tetteh', commission: 10 })).data;
  assert.equal(t.commission, 10);
  const o = await newOrder('com-1', { technicianId: t.id, estimatedCost: 200 });
  ok(await call('orders.addCharge', { id: o.id, kind: 'labour', description: 'Extra soldering', amount: 50 }));
  const part = (await call('inventory.create', { name: 'A14 Screen', category: 'Screens', qty: 5, minQty: 0, unitCost: 100, price: 180 })).data;
  ok(await call('inventory.use', { orderId: o.id, itemId: part.id, qty: 1 }));
  assert.equal((await call('technicians.commission', { range: 'month' })).data.items.find((x) => x.id === t.id).jobs, 0, 'not finished yet');
  ok(await call('orders.updateStatus', { id: o.id, status: 'In Progress' }));
  ok(await call('orders.updateStatus', { id: o.id, status: 'Ready for Collection' }));
  const get = async () => (await call('technicians.commission', { range: 'month' })).data;
  let r = await get(); let row = r.items.find((x) => x.id === t.id);
  assert.equal(r.basis, 'labour');
  assert.equal(row.jobs, 1); assert.equal(row.amount, 250); assert.equal(row.commission, 25);   // (200 + 50) x 10%
  ok(await call('settings.update', { settings: { commission_basis: 'profit' } }));
  row = (await get()).items.find((x) => x.id === t.id); assert.equal(row.amount, 330); assert.equal(row.commission, 33); // 430 bill - 100 part cost
  ok(await call('settings.update', { settings: { commission_basis: 'total', commission_paid_only: true } }));
  row = (await get()).items.find((x) => x.id === t.id); assert.equal(row.commission, 0); assert.equal(row.notCounted, 1); // balance still owed
  ok(await call('payments.create', { orderId: o.id, amount: 330, method: 'Cash' }));
  row = (await get()).items.find((x) => x.id === t.id); assert.equal(row.amount, 430); assert.equal(row.commission, 43);
  assert.equal((await call('technicians.commission', { range: 'week' }, {})).success, true);
  assert.equal((await call('settings.update', { settings: { commission_basis: 'bogus' } })).status, 400);
  ok(await call('settings.update', { settings: { commission_basis: 'labour', commission_paid_only: false } }));
});

test('feedback: SMS goes out the day after pickup, the link rates the order once, staff see the ratings', async () => {
  const run = (hour) => onRequest({ env: { ...fake.env, CRON_SECRET: 'cron-secret-123' }, request: new Request('https://crm.test/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cron-Secret': 'cron-secret-123', Origin: 'https://crm.test', 'CF-Connecting-IP': '10.9.9.9' }, body: JSON.stringify({ action: 'cron.run', data: { time: hour } }) }) }).then((r) => r.json());
  const o = await newOrder('fb-1', { estimatedCost: 100 });
  ok(await call('payments.create', { orderId: o.id, amount: 50, method: 'Cash' }));
  for (const s of ['In Progress', 'Ready for Collection', 'Collected']) ok(await call('orders.updateStatus', { id: o.id, status: s }));
  ok(await call('settings.update', { settings: { feedback_hour: '10:00', last_feedback_date: '', sms_on_feedback: true } }));
  let n = fake.state.sms.length;
  assert.equal((await run('09:30')).data.feedback, 0, 'too early in the day');
  assert.equal((await run('10:15')).data.feedback, 0, 'collected today: wait until tomorrow');
  // pretend it was collected yesterday
  const sheet = fake.state.sheets.ORDERS; const head = sheet.rows[0]; const ci = head.indexOf('collectedAt'); const idI = head.indexOf('id');
  const row = sheet.rows.find((r) => r[idI] === o.id); const y = new Date(Date.now() - 86400000).toISOString(); row[ci] = y;
  ok(await call('settings.update', { settings: { last_feedback_date: '' } }));
  const out = await run('10:20'); assert.equal(out.data.feedback, 1);
  assert.equal(fake.state.sms.length, n + 1);
  const msg = fake.state.sms.at(-1).message;
  assert.match(msg, /Hello Ama, thank you for choosing/);
  const link = /#\/feedback\?ref=([^&\s]+)&k=([0-9a-f]+)/.exec(msg); assert.ok(link, msg);
  const [, ref, k] = link;
  assert.equal((await call('feedback.open', { ref, k: 'bad' }, { as: '' })).status, 404);
  const open = await call('feedback.open', { ref, k }, { as: '' });
  assert.equal(open.status, 200); assert.equal(open.data.done, false); assert.match(open.data.device, /Galaxy A14/);
  assert.equal((await call('feedback.submit', { ref, k, rating: 9 }, { as: '' })).status, 400);
  const sub = await call('feedback.submit', { ref, k, rating: 5, comment: 'Fast and neat work' }, { as: '' });
  assert.equal(sub.status, 200);
  assert.equal((await call('feedback.submit', { ref, k, rating: 1 }, { as: '' })).status, 409);
  assert.equal((await call('feedback.open', { ref, k }, { as: '' })).data.rating, 5);
  const list = (await call('feedback.list', { range: 'year' })).data;
  assert.equal(list.summary.count, 1); assert.equal(list.summary.avg, 5); assert.equal(list.items[0].comment, 'Fast and neat work'); assert.equal(list.items[0].customer, 'Ama Boateng');
  ok(await call('settings.update', { settings: { last_feedback_date: '' } }));
  assert.equal((await run('11:00')).data.feedback, 0, 'already rated: no second text');
  assert.equal(fake.state.sms.length, n + 1);
});

test('closing summary mentions parts to reorder', async () => {
  const s = (await call('dashboard.closing', {})).data;
  assert.ok(s.low >= 1); assert.match(s.text, /Low stock: \d+ part/);
});
