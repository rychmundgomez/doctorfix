// Public repair tracking: a customer proves it is theirs with the order number plus the phone number on it.
// Returns status only: no prices, balances, notes or contact details.
import { ApiError, normalizePhone } from '../helpers.js';

const last9 = (p) => String(normalizePhone(p) || p || '').replace(/\D/g, '').slice(-9);

export async function lookup(db, data) {
  const ref = String(data.ref || '').trim().toUpperCase().replace(/\s+/g, '');
  const phone = last9(data.phone);
  if (!ref || phone.length < 9) throw new ApiError(400, 'Enter your order number and the phone number you gave us');
  const order = (await db.read('ORDERS')).find((o) => String(o.ref).toUpperCase() === ref);
  const cust = order && (await db.read('CUSTOMERS')).find((c) => c.id === order.customerId);
  const ok = cust && [cust.phone, cust.altPhone].some((p) => p && last9(p) === phone);
  if (!ok) throw new ApiError(404, 'We could not find that order. Check the order number and phone number.');
  return { data: { ref: order.ref, device: [order.brand, order.model].filter(Boolean).join(' ') || order.deviceCategory || 'Your device', status: order.status, receivedAt: order.receivedAt, expectedDate: order.expectedDate || '', completedAt: order.completedAt || '', collectedAt: order.collectedAt || '' } };
}
