// Shared constants: statuses, roles, permissions and the Google Sheets schema.

export const TZ = 'Africa/Accra'; // Ghana is UTC+0 all year (no daylight saving)

export const STATUSES = [
  'Received',
  'Awaiting Diagnosis',
  'Awaiting Customer Approval',
  'Approved',
  'Awaiting Parts',
  'In Progress',
  'Quality Check',
  'Ready for Collection',
  'Collected',
  'Cancelled',
];
export const CLOSED_STATUSES = ['Collected', 'Cancelled'];
export const DONE_STATUSES = ['Ready for Collection', 'Collected'];
export const TECH_STATUSES = ['Awaiting Customer Approval', 'Awaiting Parts', 'In Progress', 'Quality Check', 'Ready for Collection'];

export const PAYMENT_METHODS = ['Cash', 'Mobile Money', 'Bank Transfer', 'Card', 'Other'];
export const PAYMENT_STATUSES = ['Unpaid', 'Partially Paid', 'Fully Paid', 'Refunded'];
export const EXPENSE_CATEGORIES = ['Spare Parts', 'Rent', 'Utilities', 'Transportation', 'Salaries', 'Internet', 'Equipment', 'Maintenance', 'Marketing', 'Miscellaneous'];
export const DEVICE_CATEGORIES = ['Phone', 'Tablet', 'Laptop', 'Smartwatch', 'Console', 'Audio', 'Other'];
export const REPAIR_SERVICES = [
  'Screen Replacement', 'Battery Replacement', 'Charging Port', 'Back Glass', 'Camera', 'Speaker / Microphone',
  'Water Damage', 'Software / Unlocking', 'Motherboard', 'Diagnostics Only', 'Other',
];
export const INVENTORY_CATEGORIES = ['Screens', 'Batteries', 'Charging Ports', 'Cameras', 'Speakers', 'Back Covers', 'Cables & Chargers', 'Tools', 'Accessories', 'Other'];

export const ROLES = ['admin', 'manager', 'technician'];

// Permission map. Every API action names the permission it needs; the router enforces it.
export const PERMISSIONS = {
  admin: ['*'],
  manager: [
    'dashboard.view', 'orders.view', 'orders.write', 'orders.status', 'customers.view', 'customers.write',
    'payments.view', 'payments.write', 'technicians.view', 'technicians.write', 'inventory.view', 'inventory.use',
    'inventory.stock', 'expenses.view', 'expenses.write', 'reports.view', 'sms.view', 'sms.send', 'settings.view',
  ],
  technician: ['orders.view', 'orders.status', 'orders.notes', 'inventory.view', 'inventory.use'],
};

export const SHEETS = {
  USERS: ['id', 'username', 'name', 'role', 'passwordHash', 'technicianId', 'active', 'failedAttempts', 'lockedUntil', 'passwordChangedAt', 'createdAt', 'lastLoginAt'],
  CUSTOMERS: ['id', 'name', 'phone', 'altPhone', 'email', 'notes', 'createdAt', 'updatedAt'],
  ORDERS: [
    'id', 'ref', 'idempotencyKey', 'customerId', 'deviceCategory', 'brand', 'model', 'imei', 'colour', 'condition', 'accessories',
    'reportedProblem', 'diagnosis', 'notes', 'repairService', 'estimatedCost', 'finalCost', 'technicianId', 'receivedAt',
    'expectedDate', 'completedAt', 'collectedAt', 'warrantyDays', 'warrantyExpiry', 'status', 'createdBy', 'createdAt', 'updatedAt', 'version',
  ],
  ORDER_ITEMS: ['id', 'orderId', 'inventoryId', 'description', 'qty', 'unitCost', 'unitPrice', 'recordedBy', 'createdAt'],
  ORDER_STATUS_HISTORY: ['id', 'orderId', 'fromStatus', 'toStatus', 'note', 'userId', 'userName', 'at'],
  PAYMENTS: ['id', 'orderId', 'customerId', 'type', 'amount', 'method', 'reference', 'notes', 'recordedById', 'recordedBy', 'createdAt'],
  TECHNICIANS: ['id', 'name', 'phone', 'email', 'specialisation', 'dateJoined', 'status', 'createdAt', 'updatedAt'],
  INVENTORY: ['id', 'name', 'compatible', 'category', 'qty', 'minQty', 'unitCost', 'price', 'supplier', 'dateAdded', 'updatedAt'],
  INVENTORY_MOVEMENTS: ['id', 'itemId', 'itemName', 'type', 'qty', 'unitCost', 'orderId', 'note', 'userName', 'balanceAfter', 'at'],
  EXPENSES: ['id', 'category', 'description', 'amount', 'method', 'date', 'reference', 'recordedBy', 'createdAt', 'updatedAt'],
  SMS_LOGS: ['id', 'orderId', 'customerId', 'phone', 'type', 'message', 'status', 'response', 'dedupeKey', 'attempts', 'userName', 'createdAt', 'updatedAt'],
  ACTIVITY_LOGS: ['id', 'at', 'userId', 'userName', 'action', 'entityType', 'entityId', 'summary', 'meta'],
  SETTINGS: ['key', 'value'],
};

// Columns that hold numbers; everything else is read back as text.
export const NUMERIC = {
  USERS: ['failedAttempts'],
  ORDERS: ['estimatedCost', 'finalCost', 'warrantyDays', 'version'],
  ORDER_ITEMS: ['qty', 'unitCost', 'unitPrice'],
  PAYMENTS: ['amount'],
  INVENTORY: ['qty', 'minQty', 'unitCost', 'price'],
  INVENTORY_MOVEMENTS: ['qty', 'unitCost', 'balanceAfter'],
  EXPENSES: ['amount'],
  SMS_LOGS: ['attempts'],
};

export const SMS_TYPES = {
  received: 'Order received',
  diagnosed: 'Device diagnosed',
  quotation: 'Quotation ready',
  approved: 'Repair approved',
  delayed: 'Repair delayed',
  ready: 'Ready for collection',
  payment: 'Payment received',
  collected: 'Device collected',
};

export const DEFAULT_SETTINGS = {
  business_name: 'DoctorFix Instant Phone Repairs',
  business_phone: '054 334 4791',
  business_email: 'doctorfixprofessionalrepairs@gmail.com',
  business_address: 'Madina Zongo Junction, Accra, Ghana',
  default_warranty_days: '30',
  receipt_terms:
    'Devices not collected within 30 days of notification may be disposed of to recover costs.\nWe are not liable for data loss; back up your device before repair.\nWarranty covers the repaired part only and is void for physical or liquid damage after repair.\nBring this slip to collect your device.',
  sms_on_received: 'yes',
  sms_on_diagnosed: 'yes',
  sms_on_quotation: 'yes',
  sms_on_approved: 'yes',
  sms_on_delayed: 'yes',
  sms_on_ready: 'yes',
  sms_on_payment: 'yes',
  sms_on_collected: 'yes',
  sms_tpl_received:
    'Hello {name}, your {device} has been received by DoctorFix Instant Phone Repairs.\nOrder: {ref}\nWe will keep you updated on your repair progress.\nThank you for choosing DoctorFix.',
  sms_tpl_diagnosed: 'Hello {name}, we have diagnosed your {device} (Order {ref}). We will send your quotation shortly. - DoctorFix',
  sms_tpl_quotation: 'Hello {name}, the repair quotation for your {device} is GHS {estimate} (Order {ref}). Please reply or call {shopphone} to approve. - DoctorFix',
  sms_tpl_approved: 'Hello {name}, thank you for approving the repair of your {device} (Order {ref}). We have started work. - DoctorFix',
  sms_tpl_delayed: 'Hello {name}, your {device} (Order {ref}) is taking longer than planned. We apologise and will update you soon. - DoctorFix',
  sms_tpl_ready:
    'Hello {name}, your {device} is ready for collection.\nOrder: {ref}\nOutstanding Balance: GHS {balance}\nThank you for choosing DoctorFix Instant Phone Repairs.',
  sms_tpl_payment: 'Hello {name}, we received GHS {amount} for order {ref}. Balance: GHS {balance}. Thank you. - DoctorFix',
  sms_tpl_collected: 'Thank you {name} for choosing DoctorFix! Your {device} (Order {ref}) carries a {warranty}-day warranty on this repair. Call {shopphone} for any issue.',
};
