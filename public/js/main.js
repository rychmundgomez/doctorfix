// App entry: session check, shell (sidebar, top bar), hash router, theme, global search.
import { initDatePickers } from './ui/datepicker.js';
import { gearArt } from './ui/gear.js';
import { h, icon, $, mount } from './core/dom.js';
import { api } from './core/api.js';
import { state, can } from './core/state.js';
import { initials } from './core/format.js';
import { toast, menu, modal } from './ui/overlay.js';
import { avatar, photoDialog } from './ui/photo.js';
import { initFx } from './ui/fx.js';
import { initFilterBars } from './ui/filterbar.js';
import { showTrack } from './pages/track.js';
import { showFeedback } from './pages/feedback.js';
import { openSearch } from './ui/search.js';
import { secretInput } from './ui/secret.js';

const root = document.getElementById('root');

// ---- theme ----
const getTheme = () => { try { return localStorage.getItem('df-theme'); } catch { return null; } };
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('df-theme', t); } catch { /* private mode */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#111613' : '#f4f2ee');
}
setTheme(getTheme() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
const isDark = () => document.documentElement.dataset.theme === 'dark';

// ---- routes ----
const ROUTES = [
  { path: 'dashboard', title: 'Dashboard', icon: 'layout-dashboard', perm: 'dashboard.view', load: () => import('./pages/dashboard.js') },
  { path: 'orders/new', title: 'New order', parent: 'orders', perm: 'orders.write', load: () => import('./pages/order-new.js') },
  { path: 'orders/:id', title: 'Order', parent: 'orders', perm: 'orders.view', load: () => import('./pages/order-detail.js') },
  { path: 'orders', title: 'Orders', icon: 'clipboard-list', perm: 'orders.view', nav: true, load: () => import('./pages/orders.js') },
  { path: 'customers/:id', title: 'Customer', parent: 'customers', perm: 'customers.view', load: () => import('./pages/customer-detail.js') },
  { path: 'customers', title: 'Customers', icon: 'users', perm: 'customers.view', nav: true, load: () => import('./pages/customers.js') },
  { path: 'technicians', title: 'Technicians', icon: 'wrench', perm: 'technicians.view', nav: true, load: () => import('./pages/technicians.js') },
  { path: 'payments', title: 'Payments', icon: 'banknote', perm: 'payments.view', nav: true, load: () => import('./pages/payments.js') },
  { path: 'inventory', title: 'Inventory', icon: 'package', perm: 'inventory.view', nav: true, load: () => import('./pages/inventory.js') },
  { path: 'expenses', title: 'Expenses', icon: 'receipt', perm: 'expenses.view', nav: true, load: () => import('./pages/expenses.js') },
  { path: 'reports', title: 'Reports', icon: 'chart-column', perm: 'reports.view', nav: true, load: () => import('./pages/reports.js') },
  { path: 'messages', title: 'Messages', icon: 'message-square', perm: 'sms.view', nav: true, load: () => import('./pages/messages.js') },
  { path: 'settings', title: 'Settings', icon: 'settings', perm: 'settings.view', nav: true, load: () => import('./pages/settings.js') },
];
const GROUPS = [['Overview', ['dashboard']], ['Workshop', ['orders', 'customers', 'technicians']], ['Money & stock', ['payments', 'inventory', 'expenses', 'reports']], ['System', ['messages', 'settings']]];
const homeRoute = () => (can('dashboard.view') ? 'dashboard' : 'orders');

function match(hash) {
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
  const path = parts.join('/') || homeRoute();
  for (const r of ROUTES) {
    const rp = r.path.split('/');
    if (rp.length !== path.split('/').length) continue;
    const params = {};
    if (rp.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(path.split('/')[i])), true) : seg === path.split('/')[i]))) return { route: r, params };
  }
  return null;
}
export const go = (path) => { location.hash = `#/${path}`; };
export const query = () => new URLSearchParams((location.hash.split('?')[1] || ''));

let shell, view, navEl, tabEl, crumbEl, seq = 0;

function permFor(r) { return !r.perm || can(r.perm) || (r.path === 'settings' && can('settings.view')); }

async function render() {
  if (!state.user) return;
  const m = match(location.hash);
  if (!m || !permFor(m.route)) { if (m) toast('You do not have access to that page.', 'err'); return go(homeRoute()); }
  const mine = ++seq;
  const { route, params } = m;
  const top = route.parent ? ROUTES.find((r) => r.path === route.parent) : route;
  [...navEl.querySelectorAll('a'), ...tabEl.querySelectorAll('a')].forEach((a) => (a.getAttribute('href') === `#/${top.path}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const tabTitle = state.user.role === 'technician' && top.path === 'orders' ? 'My jobs' : route.title;
  mount(crumbEl, route.parent ? [h('a.parent', { href: `#/${top.path}` }, top.title), h('span.parent', '/')] : null, h('b', tabTitle));
  document.title = `${tabTitle} · DoctorFix`;
  $('.app').classList.remove('drawer-open'); $('.scrim')?.remove();
  view.replaceChildren(h('div.page', h('div.stack', h('div.sk', { style: 'height:28px;width:220px' }), h('div.sk', { style: 'height:120px;border-radius:12px' }), h('div.sk', { style: 'height:280px;border-radius:12px' }))));
  try {
    const mod = await route.load();
    const node = await mod.default({ params, query: query(), user: state.user });
    if (mine !== seq) return;
    const swap = () => { view.replaceChildren(h('div.page', node)); window.scrollTo(0, 0); };
    swap();
    $('#main-content').focus({ preventScroll: true });
  } catch (e) {
    if (mine !== seq) return;
    view.replaceChildren(h('div.page', h('div.empty', h('div.ico', icon('circle-alert', 22)), h('b', 'Could not open this page'), h('p', e.message || 'Something went wrong.'), h('button.btn', { onclick: render }, 'Try again'))));
  }
}

function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('.k-value.num').forEach((el) => {
    const node = [...el.childNodes].reverse().find((n) => n.nodeType === 3 && /\d/.test(n.textContent)); if (!node) return;
    const txt = node.textContent, target = parseFloat(txt.replace(/,/g, '')); if (!isFinite(target) || target === 0) return;
    const dec = (txt.split('.')[1] || '').length, t0 = performance.now(), dur = 700;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); node.textContent = (target * e).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }); if (k < 1) requestAnimationFrame(step); else node.textContent = txt; };
    requestAnimationFrame(step);
  });
}

function buildShell() {
  const collapsed = (() => { try { return localStorage.getItem('df-collapsed') === '1'; } catch { return false; } })();
  const u = state.user;
  navEl = h('nav.nav', { 'aria-label': 'Main' });
  for (const [group, paths] of GROUPS) {
    const items = paths.map((p) => ROUTES.find((r) => r.path === p)).filter((r) => r && permFor(r));
    if (!items.length) continue;
    if (u.role !== 'technician') navEl.append(h('div.nav-group', group));
    for (const r of items) navEl.append(h('a', { href: `#/${r.path}`, title: r.title }, icon(r.icon, 19), h('span.label', u.role === 'technician' && r.path === 'orders' ? 'My jobs' : r.title)));
  }
  const canAdd = can('orders.write');
  const tabItems = (canAdd ? ['dashboard', 'orders', 'payments'] : ['dashboard', 'orders', 'customers', 'payments']).map((p) => ROUTES.find((r) => r.path === p)).filter((r) => r && permFor(r));
  const tabLink = (r) => h('a', { href: `#/${r.path}`, 'aria-label': r.title }, icon(r.icon, 22), h('span', u.role === 'technician' && r.path === 'orders' ? 'My jobs' : r.title));
  const openDrawer = () => { shell.classList.add('drawer-open'); shell.append(h('div.scrim', { onclick: () => { shell.classList.remove('drawer-open'); $('.scrim')?.remove(); } })); };
  tabEl = h('nav.tabbar', { 'aria-label': 'Quick navigation' },
    tabItems.slice(0, 2).map(tabLink),
    canAdd && h('a.tab-add', { href: '#/orders/new', 'aria-label': 'New order' }, icon('plus', 26)),
    tabItems.slice(2).map(tabLink),
    h('button', { type: 'button', 'aria-label': 'More', onclick: openDrawer }, icon('menu', 22), h('span', 'More')));
  crumbEl = h('div.crumbs');
  const app = h('div.app' + (collapsed ? '.collapsed' : ''),
    h('aside.sidebar', { 'aria-label': 'Sidebar' },
      h('div.brand-row',
        h('a.brand', { href: `#/${homeRoute()}`, 'aria-label': 'DoctorFix home' },
          h('span.brand-tile', h('img', { src: '/assets/brand/icon-white.png', alt: '' })),
          h('span.brand-text', h('b', 'DoctorFix'), h('span', 'Premium Repairs'))),
        h('button.collapse-top', { type: 'button', 'aria-label': 'Collapse or expand the sidebar', title: collapsed ? 'Show names' : 'Hide names', onclick: (e) => { app.classList.toggle('collapsed'); const c = app.classList.contains('collapsed'); e.currentTarget.title = c ? 'Show names' : 'Hide names'; try { localStorage.setItem('df-collapsed', c ? '1' : '0'); } catch {} } }, icon('panel-left', 19))),
      navEl,
      h('div.sidebar-foot',
        h('button.rail-btn.rail-logout', { type: 'button', title: 'Sign out', onclick: confirmSignOut }, icon('log-out', 20), h('span.label', 'Sign out')),
        h('button.user-chip', { onclick: (e) => profileMenu(e.currentTarget) }, avatar(u), h('div.who', h('b.truncate', u.name), h('span', u.role)), h('span.chev', { style: 'margin-left:auto;color:var(--text-3)' }, icon('chevron-down', 16))))),
    h('div.main',
      h('header.topbar',
        h('button.btn.ghost.icon-only.menu-btn', { 'aria-label': 'Open menu', onclick: () => { app.classList.add('drawer-open'); app.append(h('div.scrim', { onclick: () => { app.classList.remove('drawer-open'); $('.scrim')?.remove(); } })); } }, icon('menu')),
        crumbEl, h('div.spacer'),
        can('customers.view') || can('orders.view') ? h('button.search-trigger', { 'aria-label': 'Search', onclick: openSearch }, icon('search', 16), h('span', 'Search orders, customers…'), h('kbd', navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K')) : null,
        can('orders.view') ? bellBtn() : null,
        h('button.btn.ghost.icon-only', { 'aria-label': 'Toggle dark mode', title: 'Toggle dark mode', onclick: () => { setTheme(isDark() ? 'light' : 'dark'); render(); } }, icon('moon', 18)),
        h('button.top-user', { 'aria-label': 'Account menu', onclick: (e) => profileMenu(e.currentTarget) }, avatar(u), h('b.truncate', u.name), icon('chevron-down', 16)),
        can('orders.write') ? h('a.btn.primary', { href: '#/orders/new' }, icon('plus', 16), h('span', 'New order')) : null),
      can('orders.write') ? h('a.fab', { href: '#/orders/new', 'aria-label': 'New order' }, icon('plus', 24)) : null,
      (view = h('main', { id: 'main-content', tabindex: '-1', style: 'outline:none' })),
      tabEl));
  shell = app;
  mount(root, h('a.skip', { href: '#main-content' }, 'Skip to content'), app);
}

// Alerts bell: late jobs, jobs waiting for pickup, parts running low. Refreshes every few minutes.
let bellTimer;
function remindBtn(ids, label, primary) {
  return h('button.btn.sm' + (primary ? '.dark' : ''), { type: 'button', onclick: async (e) => {
    e.preventDefault(); e.stopPropagation(); const b = e.currentTarget; b.disabled = true;
    try { const r = await api('orders.remind', { ids }); toast(r.__message || 'Done', r.failed ? 'err' : undefined); b.textContent = r.sent ? 'Sent' : 'Done'; }
    catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
  } }, icon('send', 14), label);
}

function bellBtn() {
  const badge = h('span.bell-badge', { hidden: true });
  const btn = h('button.btn.ghost.icon-only.bell', { 'aria-label': 'Alerts', title: 'Alerts' }, icon('bell', 18), badge);
  let data = null;
  const refresh = async () => { try { data = await api('dashboard.alerts'); badge.textContent = data.total > 9 ? '9+' : String(data.total); badge.hidden = !data.total; } catch { /* quiet */ } };
  refresh(); clearInterval(bellTimer); bellTimer = setInterval(() => { if (state.user && document.visibilityState === 'visible') refresh(); }, 300000);
  btn.addEventListener('click', async () => {
    await refresh();
    const d = data || { late: [], waiting: [], low: [], total: 0 };
    const row = (ic, title, sub, href) => h('a.alert-row', { href }, h('span.chip.' + (ic === 'package' ? 'sun' : ic === 'clock' ? 'rose' : 'leaf'), icon(ic, 16)), h('span', h('b', title), h('small', sub)));
    const items = [...d.late.map((x) => row('clock', x.ref, x.text, `#/orders/${x.id}`)), ...d.waiting.map((x) => h('div.alert-item', row('clipboard-check', x.ref, x.text, `#/orders/${x.id}`), can('orders.write') && remindBtn([x.id], 'Remind'))), ...d.low.map((x) => row('package', x.name, `${x.qty} left (min ${x.minQty})`, '#/inventory'))];
    modal({ title: 'Alerts', sub: d.total ? `${d.total} need attention` : 'Nothing needs attention', body: items.length ? h('div.alert-list', items) : h('div.muted', 'No late jobs, no phones waiting for pickup, and stock levels are fine.'), footer: (close) => [h('button.btn', { onclick: close }, 'Close'), d.waiting.length > 1 && can('orders.write') && remindBtn(d.waiting.map((x) => x.id), `Remind all (${d.waiting.length})`, true)] });
    document.querySelector('.alert-list')?.addEventListener('click', (e) => { if (e.target.closest('a')) document.querySelector('.overlay')?.remove(); });
  });
  return btn;
}

function profileMenu(anchor) {
  menu(anchor, [
    { head: `Signed in as ${state.user.username}` },
    { label: 'Change profile photo', icon: 'camera', onClick: () => photoDialog(null, () => { buildShell(); render(); }) },
    { label: 'Change password or PIN', icon: 'key-round', onClick: changePassword },
    'hr',
    { label: 'Sign out', icon: 'log-out', onClick: confirmSignOut },
  ], { align: 'left' });
}
function confirmSignOut() {
  modal({ title: 'Sign out?', sub: 'You will need your username and password or PIN to get back in.',
    body: h('div'), footer: (close) => [h('button.btn', { onclick: close }, 'Stay signed in'), h('button.btn.dark', { autofocus: true, onclick: () => { close(); signOut(); } }, icon('log-out', 15), 'Sign out')] });
}
async function signOut() { try { await api('auth.logout'); } catch {} state.user = null; showLogin(); }

function changePassword() {
  const cur = h('input.input', { type: 'password', autocomplete: 'current-password', id: 'cp-cur' });
  const sec = secretInput({ type: 'password' });
  const err = h('div.error', { role: 'alert' });
  modal({ title: 'Change password or PIN', sub: 'You will be asked to sign in again.',
    body: h('div.stack-sm', h('div.field', h('label', { for: 'cp-cur' }, 'Current password or PIN'), cur), sec, err),
    footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true; err.textContent = '';
      try { const r = await api('auth.changeCredential', { current: cur.value, type: sec.kind, secret: sec.value }); close(); toast(r.__message); state.user = null; showLogin(); }
      catch (ex) { err.textContent = ex.message; b.disabled = false; }
    } }, 'Save')],
  });
}

function showLogin(note) {
  const user = h('input.input', { name: 'username', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, enterkeyhint: 'next', 'aria-label': 'Username', placeholder: 'Username' });
  const pass = h('input.input', { name: 'password', type: 'password', autocomplete: 'current-password', enterkeyhint: 'go', 'aria-label': 'Password or PIN', placeholder: 'Password or PIN' });
  const err = h('div.err', { role: 'alert' }, note || '');
  const btn = h('button.btn.dark.lg.block.signin', { type: 'submit' }, 'Sign in');
  const eye = h('button.btn.ghost.icon-only.sm', { type: 'button', 'aria-label': 'Show password or PIN', onclick: () => { const s = pass.type === 'password'; pass.type = s ? 'text' : 'password'; eye.replaceChildren(icon(s ? 'eye-off' : 'eye', 16)); } }, icon('eye', 16));
  document.title = 'Sign in · DoctorFix';
  mount(root, h('div.login',
    h('aside.login-side', h('div.login-gear', gearArt()), h('img', { src: '/assets/brand/logo-white.png', alt: 'DoctorFix Premium Phone Repairs' })),
    h('main.login-main', h('div.login-col',
      h('div.login-spin', gearArt('dark')), h('div.login-head', h('h1', 'Sign in'), h('p', 'Use your username and your password or PIN.')),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        if (!user.value.trim() || !pass.value) { err.textContent = 'Enter your username and password or PIN.'; return; }
        btn.disabled = true; btn.textContent = 'Signing in…'; err.textContent = '';
        try { const r = await api('auth.login', { username: user.value.trim(), password: pass.value }); state.user = r.user; const sp = splash(r.user.name); await boot(); sp.finish(); }
        catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Sign in'; pass.value = ''; pass.focus(); }
      } }, h('div.field', h('div.lf', icon('user', 18), user)), h('div.field', h('div.lf', icon('lock', 18), pass, eye)), err, btn),
      h('div.foot', h('span', 'DoctorFix Premium Phone Repairs'), h('span', 'Authorised staff only'))))));
}

// After sign-in: a gear and its screws turn while the app loads underneath, then it fades away.
function splash(name) {
  const t0 = performance.now(), quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const node = h('div.splash', { role: 'status', 'aria-label': 'Signing in' }, gearArt(), h('div.splash-text', h('b', `Welcome, ${(name || '').split(' ')[0] || 'there'}`), h('span', 'Getting your workshop ready')));
  document.body.append(node); document.documentElement.classList.add('splashing');
  return { finish: () => { const wait = Math.max(0, (quick ? 200 : 2000) - (performance.now() - t0)); setTimeout(() => { node.classList.add('out'); document.documentElement.classList.remove('splashing'); window.dispatchEvent(new Event('df:splash-end')); setTimeout(() => node.remove(), 500); }, wait); } };
}

async function loadSettings() { try { const r = await api('settings.get'); state.settings = r.settings; state.meta = r.meta; } catch { /* non-fatal */ } }

async function boot() {
  await loadSettings();
  buildShell();
  if (!location.hash || location.hash === '#') location.hash = `#/${homeRoute()}`;
  render();
}

// Material ripple on buttons; KPI count-up
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('.btn, .tabbar a, .tabbar button, .fab');
  if (!b || b.disabled) return;
  const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2;
  const rip = h('span.ripple', { style: `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px` });
  b.append(rip); setTimeout(() => rip.remove(), 600);
});
initDatePickers();
initFx();
initFilterBars();
window.addEventListener('hashchange', render);
// iOS keeps the old layout viewport after a rotation; re-assert the viewport and publish the real height.
{
  const meta = document.querySelector('meta[name=viewport]'), base = meta?.content;
  const root = document.documentElement;
  // Some iPad browsers keep the old (landscape) layout width after rotating, so the page runs off the screen.
  // If the visible width is clearly smaller than the layout width, pin the page to the visible width.
  const measure = () => {
    const vv = window.visualViewport, vw = vv ? Math.round(vv.width) : window.innerWidth;
    root.style.setProperty('--app-h', `${Math.round(vv ? vv.height : window.innerHeight)}px`);
    const off = vv && vv.scale <= 1.01 && window.innerWidth - vw > 30;
    root.classList.toggle('vp-fix', !!off);
    if (off) root.style.setProperty('--vw', `${vw}px`);
  };
  const refresh = () => {
    measure();
    if (!meta) return;
    meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';
    setTimeout(() => { meta.content = base; measure(); window.dispatchEvent(new Event('resize')); }, 250);
  };
  measure();
  window.addEventListener('resize', measure);
  window.visualViewport?.addEventListener('resize', measure);
  [300, 900, 2000].forEach((t) => setTimeout(measure, t));
  window.addEventListener('orientationchange', () => { measure(); setTimeout(refresh, 120); });
  screen.orientation?.addEventListener?.('change', () => setTimeout(refresh, 120));
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
window.addEventListener('offline', () => toast('You are offline. Changes will not save until you reconnect.', 'err'));
window.addEventListener('online', () => toast('Back online'));
window.addEventListener('df:signedout', () => showLogin('Your session has expired. Please sign in again.'));
document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && state.user) { e.preventDefault(); openSearch(); } });
window.addEventListener('beforeprint', () => document.body.classList.add('printing'));
window.addEventListener('afterprint', () => document.body.classList.remove('printing'));

(async function init() {
  if (location.hash.startsWith('#/track')) { showTrack(root); return; }
  if (location.hash.startsWith('#/feedback')) { showFeedback(root); return; }
  try { const r = await api('auth.me'); state.user = r.user; await boot(); }
  catch (e) { showLogin(e.status === 500 ? e.message : ''); }
})();
void shell;
