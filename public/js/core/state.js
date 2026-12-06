// Session + settings held in memory. Permissions mirror lib/constants.js; the server enforces them regardless.
const PERMS = {
  admin: ['*'],
  manager: ['dashboard.view', 'orders.view', 'orders.write', 'orders.status', 'customers.view', 'customers.write', 'payments.view', 'payments.write', 'technicians.view', 'technicians.write', 'inventory.view', 'inventory.use', 'inventory.stock', 'expenses.view', 'expenses.write', 'reports.view', 'sms.view', 'sms.send', 'settings.view'],
  technician: ['orders.view', 'orders.status', 'orders.notes', 'inventory.view', 'inventory.use'],
};
export const state = { user: null, settings: {}, meta: {}, counts: {} };
export const can = (p) => { const l = PERMS[state.user?.role] || []; return l.includes('*') || l.includes(p); };
