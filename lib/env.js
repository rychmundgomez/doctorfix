// Environment access. Cloudflare hands the bindings to every request, so nothing here is global:
// each request builds its own frozen config object and passes it down explicitly.

export function readEnv(raw = {}) {
  const cfg = {
    sheetId: raw.GOOGLE_SHEET_ID || '',
    serviceEmail: raw.GOOGLE_SERVICE_ACCOUNT_EMAIL || '',
    privateKey: (raw.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    arkeselKey: raw.ARKESEL_API_KEY || '',
    arkeselSender: raw.ARKESEL_SENDER_ID || 'DoctorFix',
    sessionSecret: raw.SESSION_SECRET || '',
    adminUsername: (raw.ADMIN_USERNAME || '').trim().toLowerCase(),
    adminPasswordHash: raw.ADMIN_PASSWORD_HASH || '',
    driveUrl: raw.DRIVE_UPLOAD_URL || '',
    driveSecret: raw.DRIVE_UPLOAD_SECRET || '',
    cronSecret: raw.CRON_SECRET || '',
  };
  return Object.freeze(cfg);
}

// Names of anything required before the API can run, for a clear error message.
export function missingEnv(cfg) {
  const m = [];
  if (!cfg.sheetId) m.push('GOOGLE_SHEET_ID');
  if (!cfg.serviceEmail) m.push('GOOGLE_SERVICE_ACCOUNT_EMAIL');
  if (!cfg.privateKey) m.push('GOOGLE_PRIVATE_KEY');
  if (!cfg.sessionSecret || cfg.sessionSecret.length < 16) m.push('SESSION_SECRET (16+ characters)');
  if (!cfg.adminUsername) m.push('ADMIN_USERNAME');
  if (!cfg.adminPasswordHash) m.push('ADMIN_PASSWORD_HASH');
  return m;
}
