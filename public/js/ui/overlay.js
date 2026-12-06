// Toasts, modals, drawers, confirm dialogs, popup menus.
import { h, icon, $ } from '../core/dom.js';

let toastBox;
export function toast(msg, kind = 'ok') {
  toastBox ||= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const t = h('div.toast' + (kind === 'err' ? '.err' : ''), icon(kind === 'err' ? 'circle-alert' : 'circle-check', 18), h('span', msg));
  toastBox.append(t);
  setTimeout(() => { t.style.transition = 'opacity .2s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 220); }, kind === 'err' ? 6000 : 3200);
}

const stack = [];
function open(node, { right = false, onClose } = {}) {
  const prev = document.activeElement;
  const ov = h('div.overlay' + (right ? '.right' : ''), { onmousedown: (e) => { if (e.target === ov) close(); } }, node);
  const onKey = (e) => {
    if (e.key === 'Escape' && stack[stack.length - 1] === close) { e.stopPropagation(); close(); }
    if (e.key === 'Tab') { // keep focus inside
      const f = [...ov.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  function close(result) { document.removeEventListener('keydown', onKey, true); ov.remove(); stack.splice(stack.indexOf(close), 1); prev?.focus?.(); onClose?.(result); }
  stack.push(close);
  document.addEventListener('keydown', onKey, true);
  document.body.append(ov);
  setTimeout(() => (node.querySelector('[autofocus]') || node.querySelector('input:not([type=hidden]),select,textarea') || node.querySelector('button'))?.focus(), 30);
  return close;
}

// modal({title, sub, body: Node, footer: (close)=>Node[], wide})
export function modal({ title, sub, body, footer, wide = false, right = false }) {
  let close;
  const node = h(`div.${right ? 'drawer' : 'modal'}${wide ? '.wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div.modal-head', h('div', h('h2', { style: 'font-size:17px' }, title), sub && h('p', sub)), h('button.btn.ghost.icon-only', { 'aria-label': 'Close', onclick: () => close() }, icon('x'))),
    h('div.modal-body', body),
    footer && h('div.modal-foot', footer(() => close())));
  close = open(node, { right });
  return { close: (r) => close(r), el: node };
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, input }) {
  return new Promise((resolve) => {
    let field;
    const body = h('div.stack-sm', h('p.sub', message), input && (field = h('textarea.textarea', { placeholder: input.placeholder || '', 'aria-label': input.label || 'Reason', rows: 3 })));
    let done = false;
    const m = modal({
      title, body,
      footer: (close) => [
        h('button.btn', { onclick: () => { done = true; close(); resolve(null); } }, 'Cancel'),
        h('button.btn' + (danger ? '.danger-fill' : '.dark'), { onclick: () => {
          if (input?.required && !field.value.trim()) { field.setAttribute('aria-invalid', 'true'); field.focus(); return; }
          done = true; close(); resolve(field ? field.value.trim() : true);
        } }, confirmLabel),
      ],
    });
    const orig = m.close;
    // closing via Esc / backdrop resolves null
    const mo = new MutationObserver(() => { if (!document.body.contains(m.el)) { mo.disconnect(); if (!done) resolve(null); } });
    mo.observe(document.body, { childList: true });
    void orig;
  });
}

// Popup menu anchored under an element. items: [{label, icon, onClick, danger} | 'hr' | {head}]
export function menu(anchor, items, { align = 'left' } = {}) {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const el = h('div.menu', { role: 'menu' }, items.map((it) => it === 'hr' ? h('hr') : it.head ? h('div.head', it.head) : h('button', { role: 'menuitem', style: it.danger ? 'color:var(--danger)' : '', onclick: () => { el.remove(); it.onClick?.(); } }, it.icon && icon(it.icon, 16), it.label)));
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, hgt = el.offsetHeight;
  let left = align === 'right' ? r.right - w : r.left;
  left = Math.max(8, Math.min(left, innerWidth - w - 8));
  let top = r.bottom + 6;
  if (top + hgt > innerHeight - 8) top = Math.max(8, r.top - hgt - 6);
  Object.assign(el.style, { left: `${left}px`, top: `${top}px` });
  const off = (e) => { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', esc, true); } };
  const esc = (e) => { if (e.key === 'Escape') { el.remove(); document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', esc, true); anchor.focus?.(); } };
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', esc, true); }, 0);
  el.querySelector('button')?.focus();
  return el;
}
export { $ };
