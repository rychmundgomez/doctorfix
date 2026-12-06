// In-memory stand-in for Google OAuth, the Sheets REST API and Arkesel. Used by the tests and `npm run dev:fake`.
// It follows the real API closely enough to exercise lib/sheets.js, including range reads, appends and row updates.
import crypto from 'node:crypto';

export function installFakeGoogle() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const state = { title: 'Untitled spreadsheet', sheets: {}, nextId: 1, sms: [], smsFail: false, calls: 0 };
  const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
  const parse = (r) => {
    const [t, a] = decodeURIComponent(r).split('!');
    const m = (a || 'A1').match(/^[A-Z]+(\d+)(?::[A-Z]+(\d*))?$/);
    return { t, start: +m[1], end: m && m[2] ? +m[2] : null, single: !!(m && m[2] && +m[2] === +m[1]) };
  };
  const slice = (name, r) => {
    const rows = state.sheets[name].rows;
    const out = rows.slice(r.start - 1, r.end ? r.end : undefined).map((x) => x.slice());
    while (out.length && out[out.length - 1].every((c) => c === '' || c === undefined)) out.pop();
    return out;
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    if (u.host === 'oauth2.googleapis.com') {
      const jwt = new URLSearchParams(String(opts.body)).get('assertion');
      const [h, p, s] = jwt.split('.');
      const ok = crypto.verify('sha256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'));
      return ok ? J({ access_token: 'tok', expires_in: 3600 }) : J({ error: 'invalid_grant' }, 400);
    }
    if (u.host === 'sms.arkesel.com') {
      const body = JSON.parse(opts.body);
      if (opts.headers['api-key'] !== 'test-key') return J({ status: 'error', message: 'bad key' }, 401);
      if (state.smsFail) return J({ status: 'error', message: 'down' }, 500);
      state.sms.push(body);
      return J({ status: 'success', data: [{ recipient: body.recipients[0], id: `m${state.sms.length}` }] });
    }
    if (u.host === 'drive.test') {
      const b = JSON.parse(opts.body); state.drive ||= { files: {}, n: 0 };
      if (b.secret !== 'drive-secret') return J({ ok: false, error: 'denied' });
      if (b.action === 'save') { const id = `f${++state.drive.n}`; state.drive.files[id] = { folder: b.folder, name: b.name, base64: b.base64 }; return J({ ok: true, id }); }
      if (b.action === 'get') return J(state.drive.files[b.id] ? { ok: true, base64: state.drive.files[b.id].base64 } : { ok: false, error: 'missing' });
      if (b.action === 'remove') { delete state.drive.files[b.id]; return J({ ok: true }); }
    }
    if (u.host !== 'sheets.googleapis.com') return realFetch(url, opts);
    state.calls++;
    if (opts.headers.Authorization !== 'Bearer tok') return J({ error: { message: 'unauthenticated' } }, 401);
    const method = opts.method || 'GET';
    const data = opts.body ? JSON.parse(opts.body) : null;
    const p = u.pathname.replace(/^\/v4\/spreadsheets\/[^/:]+/, '');
    if (p === '' && method === 'GET') return J({ properties: { title: state.title }, sheets: Object.entries(state.sheets).map(([title, s]) => ({ properties: { title, sheetId: s.id } })) });
    if (p === ':batchUpdate') {
      for (const r of data.requests) {
        if (r.updateSpreadsheetProperties) state.title = r.updateSpreadsheetProperties.properties.title;
        if (r.addSheet) state.sheets[r.addSheet.properties.title] = { id: state.nextId++, rows: [] };
        if (r.deleteDimension) {
          const s = Object.values(state.sheets).find((x) => x.id === r.deleteDimension.range.sheetId);
          s.rows.splice(r.deleteDimension.range.startIndex, 1);
        }
      }
      return J({});
    }
    if (p === '/values:batchGet') return J({ valueRanges: u.searchParams.getAll('ranges').map((r) => { const pr = parse(r); const v = slice(pr.t, pr); return v.length ? { values: v } : {}; }) });
    if (p === '/values:batchUpdate') {
      for (const d of data.data) { const pr = parse(d.range); state.sheets[pr.t].rows[pr.start - 1] = d.values[0]; }
      return J({});
    }
    const m = p.match(/^\/values\/([^:]+)(:append)?$/);
    if (m) {
      const pr = parse(m[1]);
      const sheet = state.sheets[pr.t];
      if (m[2]) {
        const first = sheet.rows.length + 1;
        sheet.rows.push(...data.values);
        return J({ updates: { updatedRange: `${pr.t}!A${first}:Z${first + data.values.length - 1}` } });
      }
      if (method === 'PUT') { sheet.rows[pr.start - 1] = data.values[0]; return J({}); }
      const v = slice(pr.t, pr);
      return J(v.length ? { values: v } : {});
    }
    return J({ error: { message: `fake: unhandled ${method} ${p}` } }, 500);
  };
  return {
    state,
    env: {
      GOOGLE_SHEET_ID: 'fake-sheet', GOOGLE_SERVICE_ACCOUNT_EMAIL: 'svc@test.iam.gserviceaccount.com',
      GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n'),
      SESSION_SECRET: 'test-secret-test-secret-1234', ADMIN_USERNAME: 'owner', ARKESEL_API_KEY: 'test-key', ARKESEL_SENDER_ID: 'DoctorFix',
    },
  };
}
