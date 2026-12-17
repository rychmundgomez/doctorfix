// Shared constants: statuses, roles, permissions and the Google Sheets schema.

export const TZ = 'Africa/Accra'; // Ghana is UTC+0 all year (no daylight saving)

export const STATUSES = ['Received', 'In Progress', 'Ready for Collection', 'Collected', 'Cancelled'];
export const CLOSED_STATUSES = ['Collected', 'Cancelled'];
export const DONE_STATUSES = ['Ready for Collection', 'Collected'];
export const TECH_STATUSES = ['In Progress', 'Ready for Collection'];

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
  USERS: ['id', 'username', 'name', 'role', 'passwordHash', 'technicianId', 'active', 'failedAttempts', 'lockedUntil', 'passwordChangedAt', 'createdAt', 'lastLoginAt', 'credentialType', 'avatar', 'isEnvAdmin'],
  CUSTOMERS: ['id', 'name', 'phone', 'altPhone', 'email', 'notes', 'createdAt', 'updatedAt'],
  ORDERS: [
    'id', 'ref', 'idempotencyKey', 'customerId', 'deviceCategory', 'brand', 'model', 'imei', 'colour', 'condition', 'accessories',
    'reportedProblem', 'diagnosis', 'notes', 'repairService', 'estimatedCost', 'finalCost', 'technicianId', 'receivedAt',
    'expectedDate', 'completedAt', 'collectedAt', 'warrantyDays', 'warrantyExpiry', 'status', 'createdBy', 'createdAt', 'updatedAt', 'version', 'returnOfId',
  ],
  ORDER_ITEMS: ['id', 'orderId', 'inventoryId', 'description', 'qty', 'unitCost', 'unitPrice', 'recordedBy', 'createdAt', 'kind'],
  ORDER_PHOTOS: ['id', 'orderId', 'kind', 'data', 'createdBy', 'createdAt', 'driveId'],
  ORDER_STATUS_HISTORY: ['id', 'orderId', 'fromStatus', 'toStatus', 'note', 'userId', 'userName', 'at'],
  PAYMENTS: ['id', 'orderId', 'customerId', 'type', 'amount', 'method', 'reference', 'notes', 'recordedById', 'recordedBy', 'createdAt'],
  TECHNICIANS: ['id', 'name', 'phone', 'email', 'specialisation', 'dateJoined', 'status', 'createdAt', 'updatedAt', 'commission'],
  INVENTORY: ['id', 'name', 'compatible', 'category', 'qty', 'minQty', 'unitCost', 'price', 'supplier', 'dateAdded', 'updatedAt'],
  INVENTORY_MOVEMENTS: ['id', 'itemId', 'itemName', 'type', 'qty', 'unitCost', 'orderId', 'note', 'userName', 'balanceAfter', 'at'],
  EXPENSES: ['id', 'category', 'description', 'amount', 'method', 'date', 'reference', 'recordedBy', 'createdAt', 'updatedAt'],
  SMS_LOGS: ['id', 'orderId', 'customerId', 'phone', 'type', 'message', 'status', 'response', 'dedupeKey', 'attempts', 'userName', 'createdAt', 'updatedAt'],
  ACTIVITY_LOGS: ['id', 'at', 'userId', 'userName', 'action', 'entityType', 'entityId', 'summary', 'meta'],
  FEEDBACK: ['id', 'orderId', 'ref', 'customerId', 'technicianId', 'rating', 'comment', 'createdAt'],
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
  TECHNICIANS: ['commission'],
  FEEDBACK: ['rating'],
};

// Only two automatic texts: customers are not spammed. Staff can still send a manual SMS any time.
export const SMS_TYPES = {
  received: 'Order received',
  ready: 'Ready for collection',
  reminder: 'Pickup reminder',
  feedback: 'Feedback request',
};

export const DEFAULT_SETTINGS = {
  business_name: 'DoctorFix Premium Phone Repairs',
  business_phone: '054 334 4791',
  business_email: 'doctorfixprofessionalrepairs@gmail.com',
  business_address: 'Madina Zongo Junction, Accra, Ghana',
  default_warranty_days: '30',
  receipt_terms:
    'Devices not collected within 30 days of notification may be disposed of to recover costs.\nWe are not liable for data loss; back up your device before repair.\nWarranty covers the repaired part only and is void for physical or liquid damage after repair.\nBring this slip to collect your device.',
  site_url: 'https://doctorfixpremiumrepairs.pages.dev',
  // workflow
  order_prefix: 'DFX',
  default_turnaround_days: '',
  min_deposit_percent: '50',
  require_imei: 'no',
  payment_methods: '',
  open_hour: '8',
  close_hour: '20',
  // notifications
  reminder_first_days: '3',
  reminder_second_days: '7',
  closing_sms_phone: '',
  reminder_hour: '',
  closing_auto: 'no',
  closing_hour: '19:00',
  last_closing_date: '',
  last_reminder_date: '',
  low_stock_sms: 'yes',
  commission_basis: 'labour',
  commission_paid_only: 'no',
  feedback_days: '1',
  feedback_hour: '10:00',
  last_feedback_date: '',
  review_link: '',
  sms_track_link: 'yes',
  whatsapp_on: 'yes',
  wa_tpl_share:
    'Hello {name}, this is {shop}.\nYour {device} (order {ref}) is now: {status}.\nBalance: GHS {balance}\nTrack your repair: {track}',
  sms_on_received: 'yes',
  sms_on_ready: 'yes',
  sms_tpl_received:
    'Hello {name}, your {device} has been received by DoctorFix Premium Phone Repairs.\nOrder: {ref}\nTrack your repair: {track}\nThank you for choosing DoctorFix.',
  sms_on_feedback: 'yes',
  sms_tpl_feedback:
    'Hello {name}, thank you for choosing {shop}. How was the repair of your {device}? Tell us in 10 seconds: {feedback}',
  sms_on_reminder: 'yes',
  sms_tpl_reminder:
    'Hello {name}, your {device} is ready and waiting for you at DoctorFix Premium Phone Repairs.\nOrder: {ref}\nOutstanding Balance: GHS {balance}\nPlease pick it up at your earliest convenience.',
  sms_tpl_ready:
    'Hello {name}, your {device} is ready for collection.\nOrder: {ref}\nOutstanding Balance: GHS {balance}\nThank you for choosing DoctorFix Premium Phone Repairs.',
};
export const MIN_DEPOSIT_PERCENT = 50;
