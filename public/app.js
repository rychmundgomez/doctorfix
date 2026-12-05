/* DoctorFix — frontend (vanilla JS, no build step) */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const S = { token: localGet('rd_token'), role: localGet('rd_role'), data: null, statuses: [], jobFilter: 'Open', jobQuery: '' };

  function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
  function localSet(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } }

  // ---------- helpers ----------
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const money = (v) => `GHS ${num(v).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fmtDate = (v, time = false) => {
    if (!v) return '—';
    const d = new Date(v);
    if (isNaN(d)) return esc(v);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) });
  };
  const chip = (s) => `<span class="chip ${esc(String(s).split(' ')[0])}">${esc(s)}</span>`;
  const isOwner = () => S.role === 'owner';
  const OPEN = ['Received', 'Diagnosing', 'Awaiting Parts', 'Repairing', 'Ready'];

  const D = () => S.data;
  const cust = (id) => D().Customers.find((c) => c.id === id) || { name: 'Unknown', phone: '' };
  const paidFor = (jobId) => D().Payments.filter((p) => p.repairId === jobId).reduce((s, p) => s + num(p.amount), 0);
  const balanceOf = (job) => Math.max(0, num(job.quote) - paidFor(job.id));

  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = `toast show${bad ? ' bad' : ''}`;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.className = 'toast'; }, 3200);
  }

  async function api(action, params = {}) {
    const res = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: `Bearer ${S.token}` } : {}) },
      body: JSON.stringify({ action, ...params }),
    });
    const data = await res.json().catch(() => ({ error: 'Bad server response' }));
    if (res.status === 401 && action !== 'login') { logout(); throw new Error(data.error || 'Log in again'); }
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  async function withBusy(btn, fn) {
    if (btn) btn.disabled = true;
    try { return await fn(); } catch (e) { toast(e.message, true); return null; } finally { if (btn) btn.disabled = false; }
  }

  function smsToast(list) {
    (list || []).forEach((s) => toast(s.status === 'sent' ? `SMS sent to ${s.phone}` : `SMS failed: ${s.response}`, s.status !== 'sent'));
  }

  // ---------- auth ----------
  function showLogin() { $('#shell').classList.add('hidden'); $('#login').classList.remove('hidden'); $('#password').focus(); }
  function logout() { S.token = null; S.role = null; S.data = null; localSet('rd_token', null); localSet('rd_role', null); showLogin(); }

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#loginError').textContent = '';
    const btn = e.submitter;
    btn.disabled = true;
    try {
      const r = await api('login', { password: $('#password').value });
      S.token = r.token; S.role = r.role;
      localSet('rd_token', r.token); localSet('rd_role', r.role);
      $('#password').value = '';
      await start();
    } catch (err) { $('#loginError').textContent = err.message; } finally { btn.disabled = false; }
  });
  $('#logout').addEventListener('click', logout);

  async function load() {
    const r = await api('bootstrap');
    S.role = r.role; S.statuses = r.statuses;
    S.data = r;
    $('#shopName').textContent = r.Settings.shop_name || 'DoctorFix';
    document.title = `${r.Settings.shop_name || 'DoctorFix'} · CRM`;
  }

  async function start() {
    $('#login').classList.add('hidden');
    $('#shell').classList.remove('hidden');
    $('#view').innerHTML = '<p class="muted">Loading…</p>';
    try { await load(); } catch (e) { $('#view').innerHTML = `<div class="panel"><p class="error">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Retry</button></div>`; return; }
    route();
  }

  // ---------- nav / routing ----------
  const NAV = [
    ['dashboard', 'Dashboard', true],
    ['jobs', 'Jobs', true],
    ['new', 'New job', true],
    ['customers', 'Customers', true],
    ['parts', 'Parts', true],
    ['sms', 'SMS', true],
    ['settings', 'Settings', false],
  ];

  function renderNav(active) {
    const openCount = D().Repairs.filter((r) => OPEN.includes(r.status)).length;
    $('#nav').innerHTML = NAV.filter(([, , all]) => all || isOwner())
      .map(([k, label]) => `<a href="#/${k}" class="${active === k ? 'active' : ''}">${label}${k === 'jobs' ? `<span class="muted">${openCount}</span>` : ''}</a>`).join('');
    $('#bottomNav').innerHTML = [['dashboard', 'Home'], ['jobs', 'Jobs'], ['new', '+ New'], ['customers', 'Clients'], ['more', 'More']]
      .map(([k, l]) => `<a href="#/${k}" class="${active === k || (k === 'more' && ['parts', 'sms', 'settings', 'more'].includes(active)) ? 'active' : ''} ${k === 'new' ? 'new' : ''}">${l}</a>`).join('');
  }

  const routes = {
    dashboard: viewDashboard, jobs: viewJobs, job: viewJob, new: viewNewJob, customers: viewCustomers,
    customer: viewCustomer, parts: viewParts, sms: viewSms, settings: viewSettings, more: viewMore,
  };

  function route() {
    if (!S.data) return;
    const [, name = 'dashboard', id] = location.hash.split('/');
    const fn = routes[name] || viewDashboard;
    if (name === 'settings' && !isOwner()) { location.hash = '#/dashboard'; return; }
    renderNav(name === 'job' ? 'jobs' : name === 'customer' ? 'customers' : name);
    $('#view').innerHTML = '';
    fn(id ? decodeURIComponent(id) : undefined);
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

  // ---------- Dashboard ----------
  function viewDashboard() {
    const R = D().Repairs;
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const pays = D().Payments;
    const paidToday = pays.filter((p) => String(p.createdAt).startsWith(today)).reduce((s, p) => s + num(p.amount), 0);
    const paidMonth = pays.filter((p) => String(p.createdAt).startsWith(month)).reduce((s, p) => s + num(p.amount), 0);
    const owed = R.filter((r) => r.status !== 'Cancelled').reduce((s, r) => s + balanceOf(r), 0);
    const inToday = R.filter((r) => String(r.receivedAt).startsWith(today)).length;
    const partsMonth = isOwner() ? R.filter((r) => String(r.collectedAt).startsWith(month)).reduce((s, r) => s + num(r.partsCost), 0) : 0;
    const overdue = R.filter((r) => OPEN.slice(0, 4).includes(r.status) && r.dueDate && r.dueDate < today);
    const ready = R.filter((r) => r.status === 'Ready');

    $('#view').innerHTML = `
      <div class="head"><h1>Dashboard</h1><div class="actions"><a class="btn primary" href="#/new">+ New job</a></div></div>
      <div class="stats">
        <div class="stat"><div class="k">Jobs in today</div><div class="v">${inToday}</div></div>
        <div class="stat"><div class="k">Taken today</div><div class="v">${money(paidToday)}</div></div>
        <div class="stat"><div class="k">This month</div><div class="v">${money(paidMonth)}</div>${isOwner() ? `<div class="s">Parts on collected jobs: ${money(partsMonth)}</div>` : ''}</div>
        <div class="stat"><div class="k">Owed by clients</div><div class="v">${money(owed)}</div></div>
      </div>
      <div class="pipeline">
        ${OPEN.map((s) => `<a class="pipe" href="#/jobs" data-filter="${esc(s)}"><b>${R.filter((r) => r.status === s).length}</b><span>${esc(s)}</span></a>`).join('')}
      </div>
      <div class="cols">
        <div class="panel"><h2>Ready for pickup</h2>${jobRows(ready, 'Nothing waiting for pickup.')}</div>
        <div class="panel"><h2>Overdue</h2>${jobRows(overdue, 'No overdue jobs.')}</div>
      </div>`;
    $$('.pipe').forEach((a) => a.addEventListener('click', () => { S.jobFilter = a.dataset.filter; }));
  }

  function jobRows(list, emptyMsg) {
    if (!list.length) return `<p class="empty">${emptyMsg}</p>`;
    return `<div class="row-list">${list.map((r) => `
      <a class="row-item" href="#/job/${encodeURIComponent(r.id)}" style="text-decoration:none">
        <span><b>${esc(r.device)}</b><br><span class="muted">${esc(cust(r.customerId).name)} · <span class="mono">${esc(r.id)}</span></span></span>
        <span style="text-align:right">${money(balanceOf(r))}<br><span class="muted">${r.dueDate ? `due ${fmtDate(r.dueDate)}` : ''}</span></span>
      </a>`).join('')}</div>`;
  }

  // ---------- Jobs list ----------
  function viewJobs() {
    const filters = ['Open', ...S.statuses, 'All'];
    $('#view').innerHTML = `
      <div class="head"><h1>Jobs</h1><div class="actions"><a class="btn primary" href="#/new">+ New job</a></div></div>
      <input id="jobSearch" placeholder="Search job no, customer, phone, device, IMEI…" value="${esc(S.jobQuery)}" style="margin-bottom:10px">
      <div class="filters">${filters.map((f) => `<button class="btn small ${S.jobFilter === f ? 'on' : ''}" data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div>
      <div id="jobList"></div>`;
    const draw = () => {
      const q = S.jobQuery.toLowerCase();
      let list = [...D().Repairs].reverse();
      if (S.jobFilter === 'Open') list = list.filter((r) => OPEN.includes(r.status));
      else if (S.jobFilter !== 'All') list = list.filter((r) => r.status === S.jobFilter);
      if (q) list = list.filter((r) => { const c = cust(r.customerId); return [r.id, r.device, r.imei, r.fault, c.name, c.phone].join(' ').toLowerCase().includes(q); });
      $('#jobList').innerHTML = !list.length ? '<div class="panel empty">No jobs found.</div>' : `
        <div class="panel table-wrap has-cards"><table class="table">
          <thead><tr><th>Job</th><th>Customer</th><th>Device / fault</th><th>Status</th><th class="num">Quote</th><th class="num">Balance</th><th>In</th></tr></thead>
          <tbody>${list.map((r) => { const c = cust(r.customerId); return `
            <tr class="click" data-id="${esc(r.id)}">
              <td class="mono">${esc(r.id)}</td>
              <td>${esc(c.name)}<br><span class="muted">${esc(c.phone)}</span></td>
              <td><b>${esc(r.device)}</b><br><span class="muted">${esc(String(r.fault).slice(0, 60))}</span></td>
              <td>${chip(r.status)}</td>
              <td class="num">${money(r.quote)}</td>
              <td class="num">${money(balanceOf(r))}</td>
              <td>${fmtDate(r.receivedAt)}</td>
            </tr>`; }).join('')}</tbody></table></div>
        <div class="cards">${list.map((r) => { const c = cust(r.customerId); return `
          <a class="card" href="#/job/${encodeURIComponent(r.id)}">
            <div class="top"><b>${esc(r.device)}</b>${chip(r.status)}</div>
            <div class="muted">${esc(c.name)} · ${esc(c.phone)}</div>
            <div class="top"><span class="mono muted">${esc(r.id)}</span><span>Bal ${money(balanceOf(r))}</span></div>
          </a>`; }).join('')}</div>`;
      $$('#jobList tr.click').forEach((tr) => tr.addEventListener('click', () => go(`#/job/${encodeURIComponent(tr.dataset.id)}`)));
    };
    $('#jobSearch').addEventListener('input', (e) => { S.jobQuery = e.target.value; draw(); });
    $$('.filters .btn').forEach((b) => b.addEventListener('click', () => { S.jobFilter = b.dataset.f; $$('.filters .btn').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
    draw();
  }

  // ---------- Job form (shared by new + edit) ----------
  function jobFields(r = {}) {
    const w = r.warrantyDays || D().Settings.default_warranty_days || '30';
    return `
      <div class="grid g2">
        <label>Device (brand & model)*<input name="device" required value="${esc(r.device)}" placeholder="e.g. iPhone 12 Pro"></label>
        <label>IMEI / Serial<input name="imei" value="${esc(r.imei)}" class="mono"></label>
        <label class="span2">Fault reported*<textarea name="fault" required placeholder="What the customer says is wrong">${esc(r.fault)}</textarea></label>
        <label>Accessories left<input name="accessories" value="${esc(r.accessories)}" placeholder="SIM, case, charger…"></label>
        <label>Passcode / pattern<input name="passcode" value="${esc(r.passcode)}"></label>
        <label>Quote (GHS)<input name="quote" type="number" step="0.01" min="0" value="${esc(r.quote || '')}"></label>
        <label>Promised date<input name="dueDate" type="date" value="${esc(r.dueDate)}"></label>
        <label>Technician<input name="technician" value="${esc(r.technician)}"></label>
        <label>Warranty (days)<input name="warrantyDays" type="number" min="0" value="${esc(w)}"></label>
        ${r.id ? `<label class="span2">Diagnosis / work done<textarea name="diagnosis">${esc(r.diagnosis)}</textarea></label>` : ''}
        ${r.id && isOwner() ? `<label>Parts cost (GHS)<input name="partsCost" type="number" step="0.01" min="0" value="${esc(r.partsCost || 0)}"><span class="hint">Auto-adds when you use stock parts.</span></label>` : ''}
        <label class="span2">Internal notes<textarea name="notes">${esc(r.notes)}</textarea></label>
      </div>`;
  }
  const formData = (form) => Object.fromEntries(new FormData(form).entries());

  // ---------- New job ----------
  function viewNewJob(customerId) {
    let picked = customerId ? D().Customers.find((c) => c.id === customerId) : null;
    $('#view').innerHTML = `
      <div class="head"><h1>New repair job</h1></div>
      <form id="newJob" class="stack">
        <div class="panel"><h2>Customer</h2><div id="custBox"></div></div>
        <div class="panel"><h2>Device</h2>${jobFields()}</div>
        <div class="head"><span class="hint">${D().Settings.auto_sms_received === 'yes' ? 'Customer gets a "job received" SMS.' : ''}</span>
          <button class="btn primary" type="submit">Create job</button></div>
      </form>`;

    const drawCust = () => {
      const box = $('#custBox');
      if (picked) {
        box.innerHTML = `<div class="picked"><span><b>${esc(picked.name)}</b> · ${esc(picked.phone)}</span><button type="button" class="btn small ghost" id="unpick">Change</button></div>`;
        $('#unpick').onclick = () => { picked = null; drawCust(); };
        return;
      }
      box.innerHTML = `
        <input id="custSearch" placeholder="Search existing customer by name or phone">
        <div id="custResults"></div>
        <p class="hint" style="margin:12px 0 8px">Or new customer:</p>
        <div class="grid g2">
          <label>Name*<input id="cName"></label>
          <label>Phone*<input id="cPhone" type="tel" placeholder="024 000 0000"></label>
        </div>`;
      $('#custSearch').addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        const res = q.length < 2 ? [] : D().Customers.filter((c) => `${c.name} ${c.phone}`.toLowerCase().includes(q)).slice(0, 8);
        $('#custResults').innerHTML = res.length ? `<div class="search-results">${res.map((c) => `<button type="button" data-id="${esc(c.id)}"><b>${esc(c.name)}</b> · ${esc(c.phone)}</button>`).join('')}</div>` : '';
        $$('#custResults button').forEach((b) => b.addEventListener('click', () => { picked = D().Customers.find((c) => c.id === b.dataset.id); drawCust(); }));
      });
    };
    drawCust();

    $('#newJob').addEventListener('submit', (e) => {
      e.preventDefault();
      const repair = formData(e.target);
      const params = { repair };
      if (picked) repair.customerId = picked.id;
      else {
        const name = $('#cName').value.trim(); const phone = $('#cPhone').value.trim();
        if (!name || !phone) { toast('Pick a customer or enter name and phone', true); return; }
        params.customer = { name, phone };
      }
      withBusy(e.submitter, async () => {
        const r = await api('saveRepair', params);
        smsToast(r.sms);
        await load();
        toast('Job created');
        go(`#/job/${encodeURIComponent(r.repair.id)}`);
      });
    });
  }

  // ---------- Job detail ----------
  function viewJob(id) {
    const r = D().Repairs.find((x) => x.id === id);
    if (!r) { $('#view').innerHTML = '<div class="panel empty">Job not found.</div>'; return; }
    const c = cust(r.customerId);
    const pays = D().Payments.filter((p) => p.repairId === id);
    const used = D().PartUsage.filter((u) => u.repairId === id);
    const sms = D().SmsLog.filter((s) => s.repairId === id).reverse();
    const paid = paidFor(id);
    const parts = D().Parts.filter((p) => num(p.qty) > 0);

    $('#view').innerHTML = `
      <div class="head">
        <div><h1>${esc(r.device)}</h1><span class="mono muted">${esc(r.id)}</span> ${chip(r.status)}</div>
        <div class="actions"><button class="btn" id="printBtn">Print ticket</button></div>
      </div>
      <div class="panel" style="margin-bottom:16px">
        <h2>Status</h2>
        <div class="status-bar">${S.statuses.map((s) => `<button class="btn small ${s === r.status ? 'on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
        <p class="hint" style="margin:10px 0 0">Ready ${D().Settings.auto_sms_ready === 'yes' ? 'sends' : 'does not send'} a pickup SMS. Collected ${D().Settings.auto_sms_collected === 'yes' ? 'sends' : 'does not send'} a thank-you SMS.</p>
      </div>
      <div class="cols">
        <div class="stack">
          <form id="jobForm" class="panel"><h2>Job details</h2>${jobFields(r)}<div style="margin-top:14px;text-align:right"><button class="btn dark" type="submit">Save changes</button></div></form>
          <div class="panel"><h2>Timeline</h2>
            <dl class="kv"><dt>Received</dt><dd>${fmtDate(r.receivedAt, true)}</dd><dt>Ready</dt><dd>${fmtDate(r.readyAt, true)}</dd><dt>Collected</dt><dd>${fmtDate(r.collectedAt, true)}</dd><dt>Last update</dt><dd>${fmtDate(r.updatedAt, true)}</dd></dl>
          </div>
        </div>
        <div class="stack">
          <div class="panel"><h2>Customer</h2>
            <dl class="kv"><dt>Name</dt><dd><a href="#/customer/${encodeURIComponent(c.id)}">${esc(c.name)}</a></dd><dt>Phone</dt><dd><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></dd></dl>
          </div>
          <div class="panel"><h2>Payments</h2>
            <div class="money-box"><div><small>Quote</small><b>${num(r.quote).toFixed(2)}</b></div><div><small>Paid</small><b>${paid.toFixed(2)}</b></div><div><small>Balance</small><b>${balanceOf(r).toFixed(2)}</b></div></div>
            <div class="row-list">${pays.map((p) => `<div class="row-item"><span>${money(p.amount)} · ${esc(p.method)}<br><span class="muted">${fmtDate(p.createdAt, true)}${p.note ? ` · ${esc(p.note)}` : ''}</span></span>${isOwner() ? `<button class="btn small ghost danger" data-del="${esc(p.id)}">Remove</button>` : ''}</div>`).join('') || '<p class="muted">No payments yet.</p>'}</div>
            <form id="payForm" class="grid" style="margin-top:12px">
              <div class="inline"><label>Amount<input name="amount" type="number" step="0.01" min="0.01" required value="${balanceOf(r) ? balanceOf(r).toFixed(2) : ''}"></label>
              <label>Method<select name="method"><option>Cash</option><option>Mobile Money</option><option>Bank</option><option>Card</option></select></label></div>
              <div class="inline"><label>Note<input name="note" placeholder="Deposit, full payment…"></label><button class="btn primary" type="submit">Add</button></div>
            </form>
          </div>
          <div class="panel"><h2>Parts used</h2>
            <div class="row-list">${used.map((u) => `<div class="row-item"><span>${esc(u.partName)} × ${esc(u.qty)}</span><span class="muted">${isOwner() ? money(u.cost) : ''}</span></div>`).join('') || '<p class="muted">None recorded.</p>'}</div>
            ${parts.length ? `<form id="useForm" class="inline" style="margin-top:12px">
              <label>Part<select name="partId">${parts.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.qty)} left)</option>`).join('')}</select></label>
              <label style="max-width:70px">Qty<input name="qty" type="number" min="1" value="1"></label>
              <button class="btn" type="submit">Use</button></form>` : '<p class="hint">Add stock in Parts to track usage here.</p>'}
          </div>
          <div class="panel"><h2>SMS</h2>
            <form id="smsForm" class="grid">
              <textarea name="message" maxlength="640" placeholder="Write a message to ${esc(c.name)}"></textarea>
              <div style="text-align:right"><button class="btn primary" type="submit">Send SMS</button></div>
            </form>
            <div style="margin-top:8px">${sms.map((s) => `<div class="sms-item">${chip(s.status)} <span class="muted">${esc(s.type)} · ${fmtDate(s.createdAt, true)}</span><div>${esc(s.message)}</div></div>`).join('') || '<p class="muted">No messages yet.</p>'}</div>
          </div>
        </div>
      </div>`;

    const saveRepair = (patch, btn) => withBusy(btn, async () => {
      const res = await api('saveRepair', { repair: { ...r, ...formData($('#jobForm')), ...patch } });
      smsToast(res.sms);
      await load();
      toast('Saved');
      route();
    });

    $$('.status-bar .btn').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.s === r.status) return;
      if (b.dataset.s === 'Collected' && balanceOf(r) > 0 && !confirm(`Balance of ${money(balanceOf(r))} is unpaid. Mark collected anyway?`)) return;
      saveRepair({ status: b.dataset.s }, b);
    }));
    $('#jobForm').addEventListener('submit', (e) => { e.preventDefault(); saveRepair({}, e.submitter); });
    $('#payForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy(e.submitter, async () => { await api('addPayment', { repairId: id, ...formData(e.target) }); await load(); toast('Payment recorded'); route(); });
    });
    $$('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (!confirm('Remove this payment?')) return;
      withBusy(b, async () => { await api('deletePayment', { id: b.dataset.del }); await load(); route(); });
    }));
    $('#useForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy(e.submitter, async () => { await api('usePart', { repairId: id, ...formData(e.target) }); await load(); toast('Part recorded'); route(); });
    });
    $('#smsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const message = e.target.message.value.trim();
      if (!message) return;
      withBusy(e.submitter, async () => { const s = await api('sendSms', { phone: c.phone, message, repairId: id }); smsToast([s]); await load(); route(); });
    });
    $('#printBtn').addEventListener('click', () => printTicket(r, c));
  }

  function printTicket(r, c) {
    const st = D().Settings;
    $('#printArea').innerHTML = `
      <h3>${esc(st.shop_name)}</h3>${st.shop_phone ? `<div>${esc(st.shop_phone)}</div>` : ''}
      <hr><div class="r"><b>Job</b><b>${esc(r.id)}</b></div><div class="r"><span>Date</span><span>${fmtDate(r.receivedAt, true)}</span></div>
      <hr><div><b>${esc(c.name)}</b> · ${esc(c.phone)}</div><div>${esc(r.device)}${r.imei ? ` · ${esc(r.imei)}` : ''}</div>
      <div>Fault: ${esc(r.fault)}</div>${r.accessories ? `<div>Left with: ${esc(r.accessories)}</div>` : ''}
      <hr><div class="r"><span>Quote</span><span>${money(r.quote)}</span></div><div class="r"><span>Paid</span><span>${money(paidFor(r.id))}</span></div>
      <div class="r"><b>Balance</b><b>${money(balanceOf(r))}</b></div>
      <hr><div>Warranty: ${esc(r.warrantyDays || st.default_warranty_days)} days from collection. Bring this ticket to collect your device.</div>`;
    window.print();
  }

  // ---------- Customers ----------
  function viewCustomers() {
    $('#view').innerHTML = `
      <div class="head"><h1>Customers</h1></div>
      <input id="cs" placeholder="Search name or phone" style="margin-bottom:12px">
      <div id="clist"></div>`;
    const draw = (q = '') => {
      const list = D().Customers.filter((c) => `${c.name} ${c.phone}`.toLowerCase().includes(q.toLowerCase())).reverse();
      $('#clist').innerHTML = !list.length ? '<div class="panel empty">No customers yet. They are added when you create a job.</div>' : `
        <div class="panel table-wrap"><table class="table"><thead><tr><th>Name</th><th>Phone</th><th class="num">Jobs</th><th class="num">Owes</th></tr></thead><tbody>
        ${list.map((c) => { const jobs = D().Repairs.filter((r) => r.customerId === c.id); const owes = jobs.filter((r) => r.status !== 'Cancelled').reduce((s, r) => s + balanceOf(r), 0); return `
          <tr class="click" data-id="${esc(c.id)}"><td><b>${esc(c.name)}</b></td><td>${esc(c.phone)}</td><td class="num">${jobs.length}</td><td class="num">${owes ? money(owes) : '—'}</td></tr>`; }).join('')}
        </tbody></table></div>`;
      $$('#clist tr.click').forEach((tr) => tr.addEventListener('click', () => go(`#/customer/${encodeURIComponent(tr.dataset.id)}`)));
    };
    $('#cs').addEventListener('input', (e) => draw(e.target.value));
    draw();
  }

  function viewCustomer(id) {
    const c = D().Customers.find((x) => x.id === id);
    if (!c) { $('#view').innerHTML = '<div class="panel empty">Customer not found.</div>'; return; }
    const jobs = D().Repairs.filter((r) => r.customerId === id).reverse();
    $('#view').innerHTML = `
      <div class="head"><h1>${esc(c.name)}</h1><div class="actions"><a class="btn primary" href="#/new/${encodeURIComponent(id)}">+ New job for customer</a></div></div>
      <div class="cols">
        <div class="panel"><h2>Repair history</h2>${jobs.length ? `<div class="row-list">${jobs.map((r) => `
          <a class="row-item" href="#/job/${encodeURIComponent(r.id)}" style="text-decoration:none"><span><b>${esc(r.device)}</b><br><span class="muted mono">${esc(r.id)}</span> · <span class="muted">${fmtDate(r.receivedAt)}</span></span><span style="text-align:right">${chip(r.status)}<br>${money(r.quote)}</span></a>`).join('')}</div>` : '<p class="muted">No jobs.</p>'}</div>
        <form id="custForm" class="panel grid"><h2>Details</h2>
          <label>Name<input name="name" required value="${esc(c.name)}"></label>
          <label>Phone<input name="phone" required value="${esc(c.phone)}"></label>
          <label>Other phone<input name="altPhone" value="${esc(c.altPhone)}"></label>
          <label>Notes<textarea name="notes">${esc(c.notes)}</textarea></label>
          <div style="text-align:right"><button class="btn dark" type="submit">Save</button></div>
        </form>
      </div>`;
    $('#custForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy(e.submitter, async () => { await api('saveCustomer', { customer: { id, ...formData(e.target) } }); await load(); toast('Saved'); route(); });
    });
  }

  // ---------- Parts ----------
  function viewParts() {
    const P = D().Parts;
    $('#view').innerHTML = `
      <div class="head"><h1>Parts & stock</h1></div>
      ${isOwner() ? `<form id="partForm" class="panel grid g3" style="margin-bottom:16px">
        <input type="hidden" name="id">
        <label>Part name*<input name="name" required placeholder="iPhone 11 screen"></label>
        <label>Fits models<input name="compatible" placeholder="iPhone 11"></label>
        <label>Qty in stock<input name="qty" type="number" min="0" value="0"></label>
        <label>Cost price (GHS)<input name="cost" type="number" step="0.01" min="0"></label>
        <label>Selling price (GHS)<input name="price" type="number" step="0.01" min="0"></label>
        <div style="align-self:end;display:flex;gap:8px"><button class="btn primary" type="submit" id="partSave">Add part</button><button class="btn ghost hidden" type="button" id="partCancel">Cancel</button></div>
      </form>` : ''}
      ${!P.length ? '<div class="panel empty">No parts yet.</div>' : `<div class="panel table-wrap"><table class="table">
        <thead><tr><th>Part</th><th>Fits</th><th class="num">Qty</th>${isOwner() ? '<th class="num">Cost</th>' : ''}<th class="num">Price</th>${isOwner() ? '<th></th>' : ''}</tr></thead>
        <tbody>${P.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.compatible)}</td><td class="num ${num(p.qty) <= 1 ? 'low' : ''}">${esc(p.qty)}</td>${isOwner() ? `<td class="num">${money(p.cost)}</td>` : ''}<td class="num">${money(p.price)}</td>${isOwner() ? `<td class="num"><button class="btn small ghost" data-edit="${esc(p.id)}">Edit</button></td>` : ''}</tr>`).join('')}</tbody>
      </table></div>`}`;
    if (!isOwner()) return;
    const f = $('#partForm');
    $$('[data-edit]').forEach((b) => b.addEventListener('click', () => {
      const p = P.find((x) => x.id === b.dataset.edit);
      ['id', 'name', 'compatible', 'qty', 'cost', 'price'].forEach((k) => { f.elements[k].value = p[k]; });
      $('#partSave').textContent = 'Update part'; $('#partCancel').classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    $('#partCancel').addEventListener('click', () => route());
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy(e.submitter, async () => { await api('savePart', { part: formData(f) }); await load(); toast('Part saved'); route(); });
    });
  }

  // ---------- SMS ----------
  function viewSms() {
    const logs = [...D().SmsLog].reverse();
    $('#view').innerHTML = `
      <div class="head"><h1>SMS</h1></div>
      <form id="bulk" class="panel grid" style="margin-bottom:16px"><h2>Send a message</h2>
        <div class="grid g2"><label>Phone number<input name="phone" type="tel" required placeholder="024 000 0000"></label><span></span></div>
        <label>Message<textarea name="message" maxlength="640" required></textarea><span class="hint" id="cnt">0 / 160 (1 SMS)</span></label>
        <div style="text-align:right"><button class="btn primary" type="submit">Send</button></div>
      </form>
      <div class="panel"><h2>Message log</h2>
        ${logs.map((s) => `<div class="sms-item">${chip(s.status)} <span class="muted">${esc(s.phone)} · ${esc(s.type)} · ${fmtDate(s.createdAt, true)}</span>${s.repairId ? ` · <a class="mono" href="#/job/${encodeURIComponent(s.repairId)}">${esc(s.repairId)}</a>` : ''}<div>${esc(s.message)}</div>${s.status === 'failed' ? `<div class="hint">${esc(s.response)}</div>` : ''}</div>`).join('') || '<p class="muted">No messages yet.</p>'}
      </div>`;
    const ta = $('#bulk textarea');
    ta.addEventListener('input', () => { const n = ta.value.length; $('#cnt').textContent = `${n} / 160 (${Math.max(1, Math.ceil(n / 153))} SMS)`; });
    $('#bulk').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy(e.submitter, async () => { const s = await api('sendSms', formData(e.target)); smsToast([s]); await load(); route(); });
    });
  }

  // ---------- Settings ----------
  function viewSettings() {
    const st = D().Settings;
    const yes = (k) => (st[k] === 'yes' ? 'checked' : '');
    $('#view').innerHTML = `
      <div class="head"><h1>Settings</h1></div>
      <form id="setForm" class="stack">
        <div class="panel grid g3"><h2 class="span3">Shop</h2>
          <label>Shop name<input name="shop_name" value="${esc(st.shop_name)}"></label>
          <label>Shop phone<input name="shop_phone" value="${esc(st.shop_phone)}"></label>
          <label>Default warranty (days)<input name="default_warranty_days" type="number" min="0" value="${esc(st.default_warranty_days)}"></label>
        </div>
        <div class="panel grid"><h2>SMS templates</h2>
          <p class="hint" style="margin:0">Placeholders: {name} {device} {job} {balance} {warranty} {shop} {shopphone}</p>
          ${[['received', 'When a job is created'], ['ready', 'When status changes to Ready'], ['collected', 'When status changes to Collected (after customer receives phone)']].map(([k, label]) => `
            <label>${label}<textarea name="sms_${k}" maxlength="640">${esc(st[`sms_${k}`])}</textarea></label>
            <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" name="auto_sms_${k}" ${yes(`auto_sms_${k}`)} style="width:auto"> Send automatically</label>`).join('')}
        </div>
        <div style="text-align:right"><button class="btn primary" type="submit">Save settings</button></div>
      </form>`;
    $('#setForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const settings = formData(f);
      ['received', 'ready', 'collected'].forEach((k) => { settings[`auto_sms_${k}`] = f.elements[`auto_sms_${k}`].checked ? 'yes' : 'no'; });
      withBusy(e.submitter, async () => { await api('saveSettings', { settings }); await load(); toast('Settings saved'); route(); });
    });
  }

  function viewMore() {
    $('#view').innerHTML = `<div class="head"><h1>More</h1></div><div class="stack">
      <a class="btn" href="#/parts">Parts & stock</a><a class="btn" href="#/sms">SMS</a>
      ${isOwner() ? '<a class="btn" href="#/settings">Settings</a>' : ''}
      <button class="btn danger" id="lo2">Log out</button></div>`;
    $('#lo2').addEventListener('click', logout);
  }

  // ---------- boot ----------
  if (S.token) start(); else showLogin();
})();
