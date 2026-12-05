// Single API endpoint: POST /api  { action, ...params }  with  Authorization: Bearer <token>
// Cloudflare Pages Function — served at /api
import { ensureSchema, readTab, readTabs, appendRows, updateById, deleteById, newId } from '../../lib/sheets.js';
import { login, verify } from '../../lib/auth.js';
import { sendSms, fillTemplate } from '../../lib/sms.js';
import { setEnv } from '../../lib/env.js';

const STATUSES = ['Received', 'Diagnosing', 'Awaiting Parts', 'Repairing', 'Ready', 'Collected', 'Cancelled'];
const now = () => new Date().toISOString();
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);

class HttpError extends Error {
  constructor(code, msg) { super(msg); this.code = code; }
}

async function settingsMap() {
  const rows = await readTab('Settings');
  return Object.fromEntries(rows.map((r) => [r.key, String(r.value)]));
}

async function notify(type, repair, settings) {
  if (settings[`auto_sms_${type}`] !== 'yes') return null;
  const { Customers, Payments } = await readTabs(['Customers', 'Payments']);
  const cust = Customers.find((c) => c.id === repair.customerId);
  if (!cust || !cust.phone) return null;
  const paid = Payments.filter((p) => p.repairId === repair.id).reduce((s, p) => s + num(p.amount), 0);
  const vars = {
    name: String(cust.name).split(' ')[0],
    device: repair.device,
    job: repair.id,
    balance: Math.max(0, num(repair.quote) - paid).toFixed(2),
    shop: settings.shop_name,
    shopphone: settings.shop_phone,
    warranty: repair.warrantyDays || settings.default_warranty_days,
  };
  return sendSms({ phone: cust.phone, message: fillTemplate(settings[`sms_${type}`], vars), repairId: repair.id, type });
}

function stripCosts(data) {
  data.Repairs.forEach((r) => delete r.partsCost);
  data.Parts.forEach((p) => delete p.cost);
  data.PartUsage.forEach((u) => delete u.cost);
  data.SmsLog = data.SmsLog.slice(-100);
  return data;
}

const actions = {
  async bootstrap(_, user) {
    const data = await readTabs(['Customers', 'Repairs', 'Payments', 'Parts', 'PartUsage', 'SmsLog', 'Settings']);
    data.Settings = Object.fromEntries(data.Settings.map((r) => [r.key, String(r.value)]));
    data.SmsLog = data.SmsLog.slice(-300);
    for (const t of Object.keys(data)) if (Array.isArray(data[t])) data[t].forEach((r) => delete r._row);
    return { role: user.role, statuses: STATUSES, ...(user.role === 'owner' ? data : stripCosts(data)) };
  },

  async saveCustomer({ customer = {} }) {
    const c = { name: str(customer.name, 120), phone: str(customer.phone, 30), altPhone: str(customer.altPhone, 30), notes: str(customer.notes) };
    if (!c.name || !c.phone) throw new HttpError(400, 'Customer name and phone are required');
    if (customer.id) return (await updateById('Customers', customer.id, c)).after;
    const rec = { id: newId('CUS'), ...c, createdAt: now() };
    await appendRows('Customers', [rec]);
    return rec;
  },

  async saveRepair({ repair = {}, customer }, user) {
    const settings = await settingsMap();
    let customerId = repair.customerId;
    if (!customerId && customer) customerId = (await actions.saveCustomer({ customer })).id;
    if (!customerId) throw new HttpError(400, 'Select or add a customer');

    const fields = {
      customerId,
      device: str(repair.device, 120), imei: str(repair.imei, 40), accessories: str(repair.accessories, 200),
      passcode: str(repair.passcode, 60), fault: str(repair.fault, 1000), diagnosis: str(repair.diagnosis, 1000),
      technician: str(repair.technician, 60), quote: num(repair.quote), dueDate: str(repair.dueDate, 20),
      warrantyDays: str(repair.warrantyDays || settings.default_warranty_days, 5), notes: str(repair.notes, 1000),
    };
    if (user.role === 'owner' && repair.partsCost !== undefined) fields.partsCost = num(repair.partsCost);
    if (!fields.device || !fields.fault) throw new HttpError(400, 'Device and fault are required');
    const status = STATUSES.includes(repair.status) ? repair.status : 'Received';
    const sms = [];

    if (!repair.id) {
      const rec = { id: newId('JOB'), ...fields, partsCost: fields.partsCost || 0, status, receivedAt: now(), readyAt: '', collectedAt: '', updatedAt: now() };
      await appendRows('Repairs', [rec]);
      const s = await notify('received', rec, settings);
      if (s) sms.push(s);
      return { repair: rec, sms };
    }

    const patch = { ...fields, status, updatedAt: now() };
    const before = (await readTab('Repairs')).find((r) => r.id === repair.id);
    if (!before) throw new HttpError(404, 'Job not found');
    if (status !== before.status) {
      if (status === 'Ready') patch.readyAt = now();
      if (status === 'Collected') patch.collectedAt = now();
    }
    const { after } = await updateById('Repairs', repair.id, patch);
    if (status !== before.status && status === 'Ready') { const s = await notify('ready', after, settings); if (s) sms.push(s); }
    if (status !== before.status && status === 'Collected') { const s = await notify('collected', after, settings); if (s) sms.push(s); }
    return { repair: after, sms };
  },

  async addPayment({ repairId, amount, method, note }) {
    if (!repairId || num(amount) <= 0) throw new HttpError(400, 'Enter a valid amount');
    const rec = { id: newId('PAY'), repairId, amount: num(amount), method: str(method, 30) || 'Cash', note: str(note, 200), createdAt: now() };
    await appendRows('Payments', [rec]);
    return rec;
  },

  async deletePayment({ id }, user) {
    if (user.role !== 'owner') throw new HttpError(403, 'Owner only');
    await deleteById('Payments', id);
    return { ok: true };
  },

  async savePart({ part = {} }, user) {
    if (user.role !== 'owner') throw new HttpError(403, 'Owner only');
    const p = { name: str(part.name, 120), compatible: str(part.compatible, 200), qty: num(part.qty), cost: num(part.cost), price: num(part.price), updatedAt: now() };
    if (!p.name) throw new HttpError(400, 'Part name is required');
    if (part.id) return (await updateById('Parts', part.id, p)).after;
    const rec = { id: newId('PRT'), ...p };
    await appendRows('Parts', [rec]);
    return rec;
  },

  async usePart({ repairId, partId, qty }) {
    const q = Math.max(1, Math.floor(num(qty) || 1));
    const { Parts, Repairs } = await readTabs(['Parts', 'Repairs']);
    const part = Parts.find((p) => p.id === partId);
    const job = Repairs.find((r) => r.id === repairId);
    if (!part || !job) throw new HttpError(404, 'Part or job not found');
    if (num(part.qty) < q) throw new HttpError(400, `Only ${part.qty} in stock`);
    const cost = num(part.cost) * q;
    await updateById('Parts', partId, { qty: num(part.qty) - q, updatedAt: now() });
    await updateById('Repairs', repairId, { partsCost: num(job.partsCost) + cost, updatedAt: now() });
    const rec = { id: newId('USE'), repairId, partId, partName: part.name, qty: q, cost, createdAt: now() };
    await appendRows('PartUsage', [rec]);
    return rec;
  },

  async sendSms({ phone, message, repairId }) {
    if (!phone || !str(message)) throw new HttpError(400, 'Phone and message are required');
    return sendSms({ phone, message: str(message, 640), repairId: repairId || '', type: 'manual' });
  },

  async saveSettings({ settings = {} }, user) {
    if (user.role !== 'owner') throw new HttpError(403, 'Owner only');
    const current = await settingsMap();
    const add = [];
    for (const [k, v] of Object.entries(settings)) {
      if (!/^[a-z_]{2,40}$/.test(k)) continue;
      if (k in current) { if (current[k] !== String(v)) await updateById('Settings', k, { value: str(v, 640) }, 'key'); }
      else add.push({ key: k, value: str(v, 640) });
    }
    if (add.length) await appendRows('Settings', add);
    return settingsMap();
  },
};

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ error: 'POST only' }, 405);
  setEnv(env);
  try {
    const { action, ...params } = await request.json().catch(() => ({}));

    if (action === 'login') {
      const session = await login(String(params.password || ''));
      return session ? json(session) : json({ error: 'Wrong password' }, 401);
    }

    const user = await verify((request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!user) return json({ error: 'Session expired. Log in again.' }, 401);
    if (!actions[action]) return json({ error: 'Unknown action' }, 400);

    await ensureSchema();
    return json(await actions[action](params, user));
  } catch (e) {
    console.error(e);
    return json({ error: e.message || 'Server error' }, e instanceof HttpError ? e.code : 500);
  }
}
