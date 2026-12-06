// App entry: session check, shell (sidebar, top bar), hash router, theme, global search.
import { h, icon, $, mount } from './core/dom.js';
import { api } from './core/api.js';
import { state, can } from './core/state.js';
import { initials } from './core/format.js';
import { toast, menu, modal } from './ui/overlay.js';
import { openSearch } from './ui/search.js';

const root = document.getElementById('root');

// ---- theme ----
const getTheme = () => { try { return localStorage.getItem('df-theme'); } catch { return null; } };
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('df-theme', t); } catch { /* private mode */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0d0d10' : '#f6f6f3');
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

let shell, view, navEl, crumbEl, seq = 0;

function permFor(r) { return !r.perm || can(r.perm) || (r.path === 'settings' && can('settings.view')); }

async function render() {
  if (!state.user) return;
  const m = match(location.hash);
  if (!m || !permFor(m.route)) { if (m) toast('You do not have access to that page.', 'err'); return go(homeRoute()); }
  const mine = ++seq;
  const { route, params } = m;
  const top = route.parent ? ROUTES.find((r) => r.path === route.parent) : route;
  [...navEl.querySelectorAll('a')].forEach((a) => (a.getAttribute('href') === `#/${top.path}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const tabTitle = state.user.role === 'technician' && top.path === 'orders' ? 'My jobs' : route.title;
  mount(crumbEl, route.parent ? [h('a.parent', { href: `#/${top.path}` }, top.title), h('span.parent', '/')] : null, h('b', tabTitle));
  document.title = `${tabTitle} · DoctorFix`;
  $('.app').classList.remove('drawer-open'); $('.scrim')?.remove();
  view.replaceChildren(h('div.page', h('div.stack', h('div.sk', { style: 'height:28px;width:220px' }), h('div.sk', { style: 'height:120px;border-radius:12px' }), h('div.sk', { style: 'height:280px;border-radius:12px' }))));
  try {
    const mod = await route.load();
    const node = await mod.default({ params, query: query(), user: state.user });
    if (mine !== seq) return;
    view.replaceChildren(h('div.page', node));
    window.scrollTo(0, 0);
    $('#main-content').focus({ preventScroll: true });
  } catch (e) {
    if (mine !== seq) return;
    view.replaceChildren(h('div.page', h('div.empty', h('div.ico', icon('circle-alert', 22)), h('b', 'Could not open this page'), h('p', e.message || 'Something went wrong.'), h('button.btn', { onclick: render }, 'Try again'))));
  }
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
  crumbEl = h('div.crumbs');
  const app = h('div.app' + (collapsed ? '.collapsed' : ''),
    h('aside.sidebar', { 'aria-label': 'Sidebar' },
      h('a.brand', { href: `#/${homeRoute()}`, 'aria-label': 'DoctorFix home' },
        h('img.brand-full', { src: isDark() ? '/assets/brand/logo-horizontal-on-dark.png' : '/assets/brand/logo-horizontal.png', alt: 'DoctorFix', id: 'brand-img' }),
        h('img.brand-icon', { src: '/assets/brand/icon.png', alt: '' })),
      navEl,
      h('div.sidebar-foot',
        h('button.btn.ghost.icon-only.collapse-btn', { 'aria-label': 'Collapse sidebar', title: 'Collapse sidebar', onclick: () => { app.classList.toggle('collapsed'); try { localStorage.setItem('df-collapsed', app.classList.contains('collapsed') ? '1' : '0'); } catch {} } }, icon('panel-left')),
        h('button.user-chip', { onclick: (e) => profileMenu(e.currentTarget) }, h('div.avatar', initials(u.name)), h('div.who', h('b.truncate', u.name), h('span', u.role)), h('span.chev', { style: 'margin-left:auto;color:var(--text-3)' }, icon('chevron-down', 16))))),
    h('div.main',
      h('header.topbar',
        h('button.btn.ghost.icon-only.menu-btn', { 'aria-label': 'Open menu', onclick: () => { app.classList.add('drawer-open'); app.append(h('div.scrim', { onclick: () => { app.classList.remove('drawer-open'); $('.scrim')?.remove(); } })); } }, icon('menu')),
        crumbEl, h('div.spacer'),
        can('customers.view') || can('orders.view') ? h('button.search-trigger', { 'aria-label': 'Search', onclick: openSearch }, icon('search', 16), h('span', 'Search orders, customers…'), h('kbd', navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K')) : null,
        h('button.btn.ghost.icon-only', { 'aria-label': 'Toggle dark mode', title: 'Toggle dark mode', onclick: () => { setTheme(isDark() ? 'light' : 'dark'); $('#brand-img').src = isDark() ? '/assets/brand/logo-horizontal-on-dark.png' : '/assets/brand/logo-horizontal.png'; render(); } }, icon('moon', 18)),
        can('orders.write') ? h('a.btn.primary', { href: '#/orders/new' }, icon('plus', 16), h('span', 'New order')) : null),
      (view = h('main', { id: 'main-content', tabindex: '-1', style: 'outline:none' }))));
  shell = app;
  mount(root, h('a.skip', { href: '#main-content' }, 'Skip to content'), app);
}

function profileMenu(anchor) {
  menu(anchor, [
    { head: `Signed in as ${state.user.username}` },
    { label: 'Change password', icon: 'key-round', onClick: changePassword },
    'hr',
    { label: 'Sign out', icon: 'log-out', onClick: signOut },
  ], { align: 'left' });
}
async function signOut() { try { await api('auth.logout'); } catch {} state.user = null; showLogin(); }

function changePassword() {
  const cur = h('input.input', { type: 'password', autocomplete: 'current-password' }), nw = h('input.input', { type: 'password', autocomplete: 'new-password' });
  const err = h('div.error');
  modal({ title: 'Change password', sub: 'At least 10 characters. You will be asked to sign in again.',
    body: h('div.stack-sm', h('div.field', h('label', 'Current password'), cur), h('div.field', h('label', 'New password'), nw), err),
    footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => {
      e.currentTarget.disabled = true; err.textContent = '';
      try { await api('auth.changePassword', { currentPassword: cur.value, newPassword: nw.value, current: cur.value, password: nw.value }); close(); toast('Password changed. Please sign in again.'); state.user = null; showLogin(); }
      catch (ex) { err.textContent = ex.message; e.currentTarget.disabled = false; }
    } }, 'Update password')],
  });
}

function showLogin(note) {
  const user = h('input.input', { name: 'username', autocomplete: 'username', autocapitalize: 'none', autofocus: true, 'aria-label': 'Username', placeholder: 'Username' });
  const pass = h('input.input', { name: 'password', type: 'password', autocomplete: 'current-password', 'aria-label': 'Password', placeholder: 'Password' });
  const err = h('div.err', { role: 'alert' }, note || '');
  const btn = h('button.btn.dark.lg.block', { type: 'submit' }, 'Sign in');
  const eye = h('button.btn.ghost.icon-only.sm', { type: 'button', 'aria-label': 'Show password', style: 'position:absolute;right:5px;top:5px', onclick: () => { const s = pass.type === 'password'; pass.type = s ? 'text' : 'password'; eye.replaceChildren(icon(s ? 'eye-off' : 'eye', 16)); } }, icon('eye', 16));
  document.title = 'Sign in · DoctorFix';
  mount(root, h('div.login',
    h('div.login-main', h('div.login-col',
      h('div.login-art', h('img', { src: isDark() ? '/assets/brand/logo-reversed.png' : '/assets/brand/logo-primary.png', alt: 'DoctorFix Instant Phone Repairs' })),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        if (!user.value.trim() || !pass.value) { err.textContent = 'Enter your username and password.'; return; }
        btn.disabled = true; btn.textContent = 'Signing in…'; err.textContent = '';
        try { const r = await api('auth.login', { username: user.value.trim(), password: pass.value }); state.user = r.user; await boot(); }
        catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Sign in'; pass.value = ''; pass.focus(); }
      } }, h('div.field', user), h('div.field', h('div', { style: 'position:relative' }, pass, eye)), err, btn))),
    h('div.foot', h('span', 'DoctorFix Instant Phone Repairs'), h('span', 'Authorised staff only'))));
}

async function loadSettings() { try { const r = await api('settings.get'); state.settings = r.settings; state.meta = r.meta; } catch { /* non-fatal */ } }

async function boot() {
  await loadSettings();
  buildShell();
  if (!location.hash || location.hash === '#') location.hash = `#/${homeRoute()}`;
  render();
}

window.addEventListener('hashchange', render);
window.addEventListener('df:signedout', () => showLogin('Your session has expired. Please sign in again.'));
document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && state.user) { e.preventDefault(); openSearch(); } });
window.addEventListener('beforeprint', () => document.body.classList.add('printing'));
window.addEventListener('afterprint', () => document.body.classList.remove('printing'));

(async function init() {
  try { const r = await api('auth.me'); state.user = r.user; await boot(); }
  catch (e) { showLogin(e.status === 500 ? e.message : ''); }
})();
void shell;
