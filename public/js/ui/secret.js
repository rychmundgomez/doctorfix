// Password-or-PIN input. Passwords are 8 to 12 characters; PINs are 4 to 6 digits.
import { h } from '../core/dom.js';

const RULES = { password: { hint: '8 to 12 characters', label: 'Password' }, pin: { hint: '4 to 6 digits', label: 'PIN' } };

export function secretInput({ type = 'password', label, required = true } = {}) {
  let kind = type;
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Sign in with' }, ['password', 'pin'].map((k) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: () => set(k) }, RULES[k].label)));
  const input = h('input.input', { type: 'password', autocomplete: 'new-password', name: 'secret', 'aria-describedby': 'secret-hint' });
  const hint = h('div.hint', { id: 'secret-hint' });
  const lab = h('label', { for: input.id = `sec-${Math.random().toString(36).slice(2, 7)}` });
  const node = h('div.field.secret.full', lab, seg, input, hint);

  function set(k) {
    kind = k;
    [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(['password', 'pin'][i] === k)));
    input.value = '';
    input.maxLength = k === 'pin' ? 6 : 12;
    input.inputMode = k === 'pin' ? 'numeric' : 'text';
    input.pattern = k === 'pin' ? '[0-9]*' : '.*';
    lab.textContent = label ? `${label} ${RULES[k].label.toLowerCase()}` : `New ${RULES[k].label.toLowerCase()}`;
    hint.textContent = RULES[k].hint + (required ? '' : '. Leave empty to keep the current one');
  }
  input.addEventListener('input', () => { if (kind === 'pin') input.value = input.value.replace(/\D/g, '').slice(0, 6); });
  set(kind);
  Object.defineProperties(node, { kind: { get: () => kind }, value: { get: () => input.value } });
  return node;
}
