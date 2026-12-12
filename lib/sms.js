// SMS service (Arkesel). The API key lives in a Cloudflare secret and is never sent to the browser.
// An SMS failure is logged and reported, but never undoes the business action that triggered it.
import { SMS_TYPES } from './constants.js';
import { ApiError, isValidPhone, normalizePhone, nowIso, uid, money } from './helpers.js';

export { normalizePhone };

export function render(template, vars) {
  return String(template || '')
    .replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function buildVars({ order, customer, settings, balance = 0, extra = {} }) {
  return {
    name: String(customer?.name || 'Customer').split(' ')[0],
    device: [order?.brand, order?.model].filter(Boolean).join(' ') || 'device',
    ref: order?.ref || '',
    balance: money(balance).toFixed(2),
    estimate: money(order?.estimatedCost).toFixed(2),
    expected: order?.expectedDate || '',
    warranty: String(order?.warrantyDays || settings.default_warranty_days || 30),
    shop: settings.business_name || 'DoctorFix',
    shopphone: settings.business_phone || '',
    track: settings.site_url ? `${String(settings.site_url).replace(/\/+$/, '')}/#/track?ref=${order?.ref || ''}` : '',
    ...extra,
  };
}

// One raw call to Arkesel. Returns { ok, response } and never throws.
async function deliver(cfg, phone, message) {
  const to = normalizePhone(phone);
  if (!isValidPhone(to)) return { ok: false, response: `Invalid phone number: ${phone}` };
  if (!cfg.arkeselKey) return { ok: false, response: 'ARKESEL_API_KEY is not configured' };
  try {
    const res = await fetch('https://sms.arkesel.com/api/v2/sms/send', {
      method: 'POST',
      headers: { 'api-key': cfg.arkeselKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: cfg.arkeselSender, message, recipients: [to] }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.status === 'success', response: JSON.stringify(data).slice(0, 400) };
  } catch (e) {
    return { ok: false, response: String(e.message || e).slice(0, 300) };
  }
}

async function logSend(db, { orderId = '', customerId = '', phone, type, message, result, dedupeKey = '', userName = '' }) {
  const row = {
    id: uid('sms'), orderId, customerId, phone: normalizePhone(phone) || phone, type, message,
    status: result.ok ? 'sent' : 'failed', response: result.response, dedupeKey, attempts: 1, userName, createdAt: nowIso(), updatedAt: nowIso(),
  };
  await db.append('SMS_LOGS', [row]);
  return row;
}

// Automatic notification for a business event. Safe to call: swallows its own errors.
export async function notify({ cfg, db, settings }, type, { order, customer, balance = 0, key = '', extra = {}, userName = 'system' }) {
  try {
    if (!SMS_TYPES[type] || settings[`sms_on_${type}`] !== 'yes' || !customer?.phone) return { skipped: true };
    const dedupeKey = `${order.id}:${key || type}`;
    const prior = (await db.read('SMS_LOGS')).find((l) => l.dedupeKey === dedupeKey && l.status === 'sent');
    if (prior) return { skipped: true, reason: 'already sent' };
    const message = render(settings[`sms_tpl_${type}`], buildVars({ order, customer, settings, balance, extra }));
    if (!message) return { skipped: true };
    const result = await deliver(cfg, customer.phone, message);
    const row = await logSend(db, { orderId: order.id, customerId: customer.id, phone: customer.phone, type, message, result, dedupeKey, userName });
    return { sent: result.ok, log: row };
  } catch (e) {
    console.error('sms.notify failed', e);
    return { sent: false, error: String(e.message || e) };
  }
}

// Manual message typed by staff.
export async function sendManual({ cfg, db, user }, { phone, message, orderId = '', customerId = '', type = 'custom' }) {
  const to = normalizePhone(phone);
  if (!isValidPhone(to)) throw new ApiError(400, 'Enter a valid Ghana phone number');
  if (!message || !String(message).trim()) throw new ApiError(400, 'Write a message first');
  const result = await deliver(cfg, to, String(message).trim().slice(0, 640));
  return logSend(db, { orderId, customerId, phone: to, type, message: String(message).trim().slice(0, 640), result, userName: user.name });
}

// Retry one failed message safely (only failed ones; a sent message is never re-sent).
export async function retry({ cfg, db }, id) {
  const log = await db.find('SMS_LOGS', id);
  if (!log) throw new ApiError(404, 'Message not found');
  if (log.status === 'sent') throw new ApiError(409, 'This message was already delivered');
  const result = await deliver(cfg, log.phone, log.message);
  return db.update('SMS_LOGS', id, { status: result.ok ? 'sent' : 'failed', response: result.response, attempts: log.attempts + 1 });
}
