// Photo storage in Google Drive, through the owner's Apps Script web app (apps-script/DriveUploader.gs).
// Optional: when DRIVE_UPLOAD_URL / DRIVE_UPLOAD_SECRET are not set, photos stay in the Google Sheet.
import { ApiError } from './helpers.js';

export const driveOn = (cfg) => !!(cfg.driveUrl && cfg.driveSecret);

async function call(cfg, body) {
  let res;
  try {
    res = await fetch(cfg.driveUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: cfg.driveSecret, ...body }), redirect: 'follow' });
  } catch { throw new ApiError(502, 'Could not reach Google Drive storage'); }
  let out; try { out = await res.json(); } catch { throw new ApiError(502, 'Google Drive storage gave an unreadable answer'); }
  if (!out.ok) throw new ApiError(502, `Google Drive storage refused the request${out.error ? `: ${out.error}` : ''}`);
  return out;
}

const b64 = (dataUrl) => String(dataUrl).replace(/^data:image\/jpeg;base64,/, '');

export async function driveSave(cfg, { folder, name, dataUrl }) {
  const r = await call(cfg, { action: 'save', folder, name, base64: b64(dataUrl) });
  return r.id;
}
export async function driveGet(cfg, id) {
  const r = await call(cfg, { action: 'get', id });
  return `data:image/jpeg;base64,${r.base64}`;
}
export async function driveRemove(cfg, id) { try { await call(cfg, { action: 'remove', id }); } catch { /* the sheet row is removed regardless */ } }
