// All server calls go through here: POST /api {action, data}.
import { state } from './state.js';
export class ApiFail extends Error { constructor(msg, status, details) { super(msg); this.status = status; this.details = details; } }
export async function api(action, data = {}) {
  let res;
  try {
    res = await fetch('/api', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data }) });
  } catch {
    throw new ApiFail('No connection. Check your internet and try again.', 0);
  }
  let body = null;
  try { body = await res.json(); } catch { /* fall through */ }
  if (res.status === 401 && action !== 'auth.login' && action !== 'auth.me') { state.user = null; window.dispatchEvent(new CustomEvent('df:signedout')); }
  if (!res.ok || !body?.success) throw new ApiFail(body?.error || `Request failed (${res.status})`, res.status, body?.details);
  return body.message ? Object.assign(Object(body.data) === body.data ? body.data : { value: body.data }, { __message: body.message }) : body.data;
}
