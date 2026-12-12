// Public page for customers: no sign-in. Opened from the feedback SMS at  /#/feedback?ref=...&k=...
import { h, icon, mount } from '../core/dom.js';
import { api } from '../core/api.js';

const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

export function showFeedback(root) {
  document.title = 'How did we do? · DoctorFix';
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const key = { ref: q.get('ref') || '', k: q.get('k') || '' };
  const col = h('div.login-col');
  mount(root, h('div.login.track',
    h('aside.login-side', h('img', { src: '/assets/brand/logo-white.png', alt: 'DoctorFix Premium Phone Repairs' })),
    h('main.login-main', col)));

  const thanks = (info, rating) => h('div.fb-done', h('div.fb-check', icon('check', 28)), h('h1', 'Thank you'), h('p', rating >= 4 ? 'We are glad you are happy with the repair.' : 'We are sorry it was not perfect. We will use your comments to do better.'),
    rating >= 4 && info.reviewLink && h('a.btn.dark.lg.block', { href: info.reviewLink, target: '_blank', rel: 'noopener' }, icon('star', 16), 'Share it on Google'));

  function form(info) {
    let rating = 0;
    const word = h('div.fb-word', { 'aria-live': 'polite' }, 'Tap a star');
    const err = h('div.err', { role: 'alert' });
    const stars = h('div.fb-stars', { role: 'radiogroup', 'aria-label': 'Rating' }, [1, 2, 3, 4, 5].map((n) => h('button.fb-star', { type: 'button', role: 'radio', 'aria-checked': 'false', 'aria-label': `${n} star${n === 1 ? '' : 's'}: ${WORDS[n]}`, onclick: () => set(n) }, icon('star', 34))));
    const set = (n) => { rating = n; [...stars.children].forEach((b, i) => { b.classList.toggle('on', i < n); b.setAttribute('aria-checked', String(i + 1 === n)); }); word.textContent = WORDS[n]; err.textContent = ''; };
    const comment = h('textarea.textarea', { rows: 3, maxlength: 400, placeholder: 'Anything we should know? (optional)', 'aria-label': 'Comment' });
    const btn = h('button.btn.dark.lg.block', { type: 'submit' }, 'Send feedback');
    return h('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (!rating) { err.textContent = 'Tap a star to rate us.'; return; }
      btn.disabled = true; btn.textContent = 'Sending…'; err.textContent = '';
      try { await api('feedback.submit', { ...key, rating, comment: comment.value.trim() }); col.replaceChildren(thanks(info, rating)); }
      catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Send feedback'; }
    } },
    h('div.login-head', h('h1', 'How did we do?'), h('p', `Your ${info.device} repair at ${info.shop}`)),
    h('div.fb-rate', stars, word), h('div.field', comment), err, btn);
  }

  (async () => {
    col.replaceChildren(h('div.sk', { style: 'height:220px;border-radius:12px' }));
    try {
      const info = await api('feedback.open', key);
      col.replaceChildren(info.done ? thanks(info, info.rating) : form(info), h('div.foot', h('span', info.shop)));
    } catch (e) { col.replaceChildren(h('div.login-head', h('h1', 'Link not valid'), h('p', e.message))); }
  })();
}
