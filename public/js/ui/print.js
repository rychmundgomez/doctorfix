// Printable receipt / job sheet. Rendered in a hidden iframe so the app's own styles never leak in.
import { money, dateOnly, dateTime, phoneFmt } from '../core/format.js';
import { state } from '../core/state.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function printOrder(d, kind = 'receipt') {
  const o = d.order, c = d.customer || o.customer, S = state.settings;
  const paid = (d.payments || []).filter((p) => p.type !== 'refund').reduce((x, p) => x + p.amount, 0) - (d.payments || []).filter((p) => p.type === 'refund').reduce((x, p) => x + p.amount, 0);
  const total = o.total ?? 0;
  const rows = [['Order no.', o.ref], ['Date', dateTime(o.receivedAt)], ['Customer', c?.name], ['Phone', phoneFmt(c?.phone)], ['Device', o.device], ['IMEI / serial', o.imei], ['Colour', o.colour], ['Condition', o.condition], ['Left with us', o.accessories], ['Problem', o.reportedProblem], ['Ready by', o.expectedDate ? dateOnly(o.expectedDate) : '']].filter((r) => r[1]);
  const lines = [['Workmanship', o.base ?? 0], ...(d.items || []).map((i) => [`${i.description}${i.qty > 1 ? ` × ${i.qty}` : ''}`, i.qty * (i.unitPrice || 0)])];
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.ref)}</title><style>
  @page{size:A5;margin:12mm}*{box-sizing:border-box}body{font:12px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#111;margin:0}
  .top{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:12px}
  .top img{height:44px}.top .r{text-align:right;font-size:11px;color:#444}h1{font-size:15px;margin:0 0 8px;letter-spacing:.02em;text-transform:uppercase}
  table{width:100%;border-collapse:collapse}td{padding:4px 0;border-bottom:1px solid #e5e5e5;vertical-align:top}td:first-child{color:#666;width:36%}
  .money{margin-top:12px}.money td{border:0;padding:3px 0}.money tr.t td{font-weight:700;border-top:1px solid #111;padding-top:6px}
  .terms{margin-top:14px;font-size:10px;color:#555;white-space:pre-line}.sig{display:flex;gap:24px;margin-top:26px}.sig div{flex:1;border-top:1px solid #111;padding-top:4px;font-size:10px;color:#555}
  .big{font:700 20px ui-monospace,Menlo,monospace;letter-spacing:.04em}</style></head><body>
  <div class="top"><img src="${location.origin}/assets/brand/logo-horizontal.png" alt=""><div class="r"><b>${esc(S.business_name || 'DoctorFix')}</b><br>${esc(S.business_address || '')}<br>${esc(S.business_phone || '')}</div></div>
  <h1>${kind === 'receipt' ? 'Drop-off receipt' : 'Job sheet'}</h1><div class="big">${esc(o.ref)}</div><br>
  <table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
  ${kind === 'receipt' ? `<table class="money">${lines.map(([k, v]) => `<tr><td>${esc(k)}</td><td style="text-align:right">${money(v)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td style="text-align:right"><b>${money(total)}</b></td></tr><tr><td>Paid so far</td><td style="text-align:right">${money(paid)}</td></tr><tr class="t"><td>Balance</td><td style="text-align:right">${money(Math.max(0, total - paid))}</td></tr></table>
  <div class="terms">${esc(S.receipt_terms || '')}</div><div class="sig"><div>Customer signature</div><div>Received by</div></div>` : `<div style="margin-top:14px"><b>Diagnosis / work done</b><div style="height:90px;border:1px solid #bbb;margin-top:4px"></div></div>`}
  </body></html>`;
  const f = document.createElement('iframe');
  Object.assign(f.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.append(f);
  f.srcdoc = html;
  f.onload = () => { setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 250); };
}
