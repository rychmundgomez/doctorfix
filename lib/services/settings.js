// Business settings and SMS settings (templates + on/off switches).
import { DEFAULT_SETTINGS, SMS_TYPES, STATUSES, PAYMENT_METHODS, EXPENSE_CATEGORIES, DEVICE_CATEGORIES, REPAIR_SERVICES, INVENTORY_CATEGORIES, PAYMENT_STATUSES } from '../constants.js';
import { ApiError } from '../helpers.js';
import { v } from '../validation.js';
import { audit } from './core.js';

// Payment methods the shop accepts (all when the setting is blank).
export function enabledMethods(settings) {
  const list = String(settings?.payment_methods || '').split(',').map((x) => x.trim()).filter((x) => PAYMENT_METHODS.includes(x));
  return list.length ? list : PAYMENT_METHODS;
}

export const META = { statuses: STATUSES, paymentMethods: PAYMENT_METHODS, paymentStatuses: PAYMENT_STATUSES, expenseCategories: EXPENSE_CATEGORIES, deviceCategories: DEVICE_CATEGORIES, repairServices: REPAIR_SERVICES, inventoryCategories: INVENTORY_CATEGORIES, smsTypes: SMS_TYPES };

export async function get(ctx) {
  const settings = await ctx.settings();
  return { settings, meta: { ...META, allPaymentMethods: PAYMENT_METHODS, paymentMethods: enabledMethods(settings) } };
}

const TOGGLES = ['require_deposit', 'require_imei', 'sms_track_link', 'whatsapp_on', 'closing_auto', 'low_stock_sms', 'commission_paid_only'];
const NUMBERS = {
  default_turnaround_days: ['Default turnaround (days)', 0, 60], min_deposit_percent: ['Minimum deposit (%)', 0, 100],
  open_hour: ['Opening hour', 0, 23], close_hour: ['Closing hour', 1, 23],
  reminder_first_days: ['First reminder (days)', 1, 60], reminder_second_days: ['Second reminder (days)', 0, 90], feedback_days: ['Feedback request (days after pickup)', 1, 30],
};

export async function update(ctx, data) {
  const incoming = v.obj(data.settings, 'Settings');
  const keys = Object.keys(incoming).filter((k) => k in DEFAULT_SETTINGS);
  if (!keys.length) throw new ApiError(400, 'Nothing to save');
  const current = await ctx.settings();
  const changed = [];
  for (const k of keys) {
    const isToggle = k.startsWith('sms_on_') || TOGGLES.includes(k);
    const tpl = k.startsWith('sms_tpl') || k.startsWith('wa_tpl');
    let val = isToggle ? (v.bool(incoming[k]) ? 'yes' : 'no') : v.str(incoming[k], k, { max: tpl ? 640 : 600, multiline: tpl || k === 'receipt_terms' });
    if (k === 'default_warranty_days') v.num(val, 'Warranty days', { max: 3650, int: true });
    if (NUMBERS[k] && val !== '') { const [label, min, max] = NUMBERS[k]; const n = v.num(val, label, { min, max, int: true }); val = String(n); }
    if ((k === 'reminder_hour' || k === 'closing_hour' || k === 'feedback_hour') && val !== '') { const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(val); if (!m || +m[1] > 23 || +(m[2] || 0) > 59) throw new ApiError(400, 'Pick a valid time'); val = `${m[1].padStart(2, '0')}:${m[2] || '00'}`; }
    if (k === 'commission_basis' && !['labour', 'profit', 'total'].includes(val)) throw new ApiError(400, 'Choose how commission is worked out');
    if (k === 'review_link' && val !== '' && !/^https?:\/\/\S+$/.test(val)) throw new ApiError(400, 'The review link must start with https://');
    if (k === 'order_prefix') { val = val.toUpperCase(); if (!/^[A-Z]{2,6}$/.test(val)) throw new ApiError(400, 'Order prefix must be 2 to 6 letters'); }
    if (k === 'payment_methods') { const list = val.split(',').map((x) => x.trim()).filter((x) => PAYMENT_METHODS.includes(x)); if (!list.length) throw new ApiError(400, 'Keep at least one payment method'); val = list.join(','); }
    if (k === 'close_hour' || k === 'open_hour') { const o = Number(k === 'open_hour' ? val : incoming.open_hour ?? current.open_hour), c = Number(k === 'close_hour' ? val : incoming.close_hour ?? current.close_hour); if (c <= o) throw new ApiError(400, 'Closing hour must be after opening hour'); }
    if (val !== current[k]) {
      await ctx.db.setSetting(k, val);
      changed.push(k);
    }
  }
  if (changed.length) await audit(ctx, 'settings.update', 'settings', '', `Changed settings: ${changed.join(', ')}`);
  return { data: { changed }, message: changed.length ? 'Settings saved' : 'No changes to save' };
}
