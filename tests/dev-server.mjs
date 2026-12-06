// Local preview server: serves /public and the real /api handler against an in-memory fake Google Sheet, seeded with demo data.
// Used for browser testing only:  node tests/dev-server.mjs   (login: owner / OwnerPass123)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { installFakeGoogle } from './fake-google.mjs';
import { hashPassword } from '../lib/auth.js';

const fake = installFakeGoogle();
fake.env.ADMIN_PASSWORD_HASH = await hashPassword('OwnerPass123');
const { onRequest } = await import('../functions/api/index.js');
const PORT = Number(process.env.PORT || 8788);
const PUB = path.resolve('public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.json': 'application/json' };

let cookie = '';
async function call(action, data = {}, as) {
  const res = await onRequest({ env: fake.env, request: new Request(`http://localhost:${PORT}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${PORT}`, Cookie: as ?? cookie }, body: JSON.stringify({ action, data }) }) });
  const set = res.headers.get('Set-Cookie'); if (set && as === undefined) cookie = set.split(';')[0];
  const b = await res.json(); if (!b.success) throw new Error(`${action}: ${b.error}`); return b.data;
}
if (process.env.SEED !== '0') {
  await call('auth.login', { username: 'owner', password: 'OwnerPass123' });
  const t1 = (await call('technicians.create', { name: 'Kofi Boateng', phone: '0244000111', specialisation: 'Screens & batteries', dateJoined: '2024-02-01' })).id;
  const t2 = (await call('technicians.create', { name: 'Ama Serwaa', phone: '0201000222', specialisation: 'Motherboards, water damage', dateJoined: '2024-06-10' })).id;
  const parts = [['iPhone 11 Screen', 'iPhone 11', 'Screens', 6, 3, 180, 320], ['Galaxy A14 Screen', 'Samsung A14', 'Screens', 1, 3, 90, 200], ['iPhone 12 Battery', 'iPhone 12', 'Batteries', 8, 3, 70, 150], ['Type-C Charging Port', 'Universal', 'Charging Ports', 0, 4, 12, 60], ['Tecno Spark Back Cover', 'Tecno Spark 10', 'Back Covers', 9, 3, 15, 50]];
  const ids = [];
  for (const [name, compatible, category, qty, minQty, unitCost, price] of parts) ids.push((await call('inventory.create', { name, compatible, category, qty, minQty, unitCost, price, supplier: 'Accra Parts Hub' })).id);
  const people = [['Kwame Mensah', '0244123456'], ['Abena Owusu', '0551234567'], ['Yaw Asante', '0277654321'], ['Efua Quartey', '0504445566'], ['Nana Adjei', '0269998877'], ['Esi Tetteh', '0243332211']];
  const devs = [['Phone', 'Apple', 'iPhone 11', 'Cracked screen', 'Screen Replacement', 420], ['Phone', 'Samsung', 'Galaxy A14', 'Battery drains fast', 'Battery Replacement', 180], ['Phone', 'Tecno', 'Spark 10', 'Does not charge', 'Charging Port', 120], ['Phone', 'Apple', 'iPhone 12', 'Water damage, no power', 'Water Damage', 600], ['Tablet', 'Apple', 'iPad 9th gen', 'Broken glass', 'Screen Replacement', 700], ['Phone', 'Infinix', 'Hot 30', 'Speaker crackles', 'Speaker / Microphone', 90]];
  const flow = [['Awaiting Diagnosis'], ['Awaiting Diagnosis', 'Awaiting Customer Approval', 'Approved', 'In Progress'], ['Awaiting Diagnosis', 'Awaiting Customer Approval', 'Approved', 'In Progress', 'Quality Check', 'Ready for Collection'], ['Awaiting Diagnosis', 'Awaiting Customer Approval', 'Approved', 'In Progress', 'Quality Check', 'Ready for Collection', 'Collected'], [], ['Awaiting Diagnosis', 'Awaiting Customer Approval']];
  for (let i = 0; i < 6; i++) {
    const [category, brand, model, reportedProblem, repairService, est] = devs[i];
    const r = await call('orders.create', { idempotencyKey: `seed-${i}`, customer: { name: people[i][0], phone: people[i][1] }, device: { category, brand, model, imei: `35${i}9${i}4021884${i}`, colour: ['Black', 'Blue', 'White'][i % 3] }, repair: { reportedProblem, repairService, estimatedCost: est, technicianId: i % 2 ? t2 : t1, expectedDate: i === 1 ? '2020-01-02' : '2999-12-31' }, payment: i % 3 === 0 ? { amount: Math.round(est / 2), method: 'Mobile Money' } : undefined });
    for (const s of flow[i]) { if (s === 'Collected') await call('payments.create', { orderId: r.id, amount: (await call('orders.get', { id: r.id })).order.balance, method: 'Cash' }).catch(() => {}); await call('orders.updateStatus', { id: r.id, status: s }); }
    if (i === 3) await call('inventory.use', { orderId: r.id, itemId: ids[2], qty: 1 }).catch(() => {});
  }
  for (const [category, description, amount] of [['Rent', 'Shop rent', 800], ['Utilities', 'Electricity', 140], ['Spare Parts', 'Screens from supplier', 650], ['Transportation', 'Delivery of parts', 40]]) await call('expenses.create', { category, description, amount, method: 'Cash' });
  await call('users.create', { name: 'Kofi Boateng', username: 'kofi', role: 'technician', technicianId: t1, password: 'TechPass1234' });
  await call('users.create', { name: 'Gideon Ofori', username: 'gideon', role: 'manager', password: 'ManagerPass1234' });
  cookie = '';
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname === '/api') {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await onRequest({ env: fake.env, request: new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }) });
      const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); res.writeHead(r.status, h); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let p = path.join(PUB, decodeURIComponent(url.pathname)); if (!p.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(PUB, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(p).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
