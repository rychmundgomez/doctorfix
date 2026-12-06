// Business settings and SMS settings (templates + on/off switches).
import { DEFAULT_SETTINGS, SMS_TYPES, STATUSES, PAYMENT_METHODS, EXPENSE_CATEGORIES, DEVICE_CATEGORIES, REPAIR_SERVICES, INVENTORY_CATEGORIES, PAYMENT_STATUSES } from '../constants.js';
import { ApiError } from '../helpers.js';
import { v } from '../validation.js';
import { audit } from './core.js';

export const META = { statuses: STATUSES, paymentMethods: PAYMENT_METHODS, paymentStatuses: PAYMENT_STATUSES, expenseCategories: EXPENSE_CATEGORIES, deviceCategories: DEVICE_CATEGORIES, repairServices: REPAIR_SERVICES, inventoryCategories: INVENTORY_CATEGORIES, smsTypes: SMS_TYPES };

export async function get(ctx) {
  return { settings: await ctx.settings(), meta: META };
}

export async function update(ctx, data) {
  const incoming = v.obj(data.settings, 'Settings');
  const keys = Object.keys(incoming).filter((k) => k in DEFAULT_SETTINGS);
  if (!keys.length) throw new ApiError(400, 'Nothing to save');
  const current = await ctx.settings();
  const changed = [];
  for (const k of keys) {
    const isToggle = k.startsWith('sms_on_');
    const val = isToggle ? (v.bool(incoming[k]) ? 'yes' : 'no') : v.str(incoming[k], k, { max: k.startsWith('sms_tpl') ? 640 : 600, multiline: k.startsWith('sms_tpl') || k === 'receipt_terms' });
    if (k === 'default_warranty_days') v.num(val, 'Warranty days', { max: 3650, int: true });
    if (val !== current[k]) {
      await ctx.db.setSetting(k, val);
      changed.push(k);
    }
  }
  if (changed.length) await audit(ctx, 'settings.update', 'settings', '', `Changed settings: ${changed.join(', ')}`);
  return { data: { changed }, message: changed.length ? 'Settings saved' : 'No changes to save' };
}
