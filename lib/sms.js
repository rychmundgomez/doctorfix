// SMS via Arkesel (Ghana). Swap sendSms() body to use another provider.
import { appendRows, newId } from './sheets.js';
import { env } from './env.js';

export function normalizePhone(raw) {
  let p = String(raw || '').replace(/[^\d]/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('0') && p.length === 10) p = `233${p.slice(1)}`;
  if (p.length === 9) p = `233${p}`;
  return p;
}

export function fillTemplate(tpl, vars) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : '')).replace(/ {2,}/g, ' ');
}

export async function sendSms({ phone, message, repairId = '', type = 'manual' }) {
  const to = normalizePhone(phone);
  let status = 'failed';
  let response = '';
  if (!env.ARKESEL_API_KEY) {
    response = 'ARKESEL_API_KEY not set';
  } else if (to.length < 12) {
    response = `Invalid phone: ${phone}`;
  } else {
    try {
      const r = await fetch('https://sms.arkesel.com/api/v2/sms/send', {
        method: 'POST',
        headers: { 'api-key': env.ARKESEL_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: env.SMS_SENDER_ID || 'DoctorFix', message, recipients: [to] }),
      });
      const data = await r.json().catch(() => ({}));
      status = r.ok && data.status === 'success' ? 'sent' : 'failed';
      response = JSON.stringify(data).slice(0, 300);
    } catch (e) {
      response = String(e.message || e).slice(0, 300);
    }
  }
  const log = { id: newId('SMS'), repairId, phone: to || phone, message, type, status, response, createdAt: new Date().toISOString() };
  await appendRows('SmsLog', [log]);
  return log;
}
