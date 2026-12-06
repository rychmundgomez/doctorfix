// Profile photos: avatar element, and a dialog to choose, crop (square, 160px) and save one.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { state } from '../core/state.js';
import { initials } from '../core/format.js';
import { modal, toast } from './overlay.js';

// Short link instead of the long inline data; the version suffix refreshes it when the photo changes.
const src = (u) => {
  if (!u.id || String(u.avatar).startsWith('data:image/') === false) return u.avatar;
  let n = 0; const a = String(u.avatar); for (let i = 0; i < a.length; i += 7) n = (n * 31 + a.charCodeAt(i)) >>> 0;
  return `/api?avatar=${encodeURIComponent(u.id)}&v=${n.toString(36)}`;
};
export function avatar(u, cls = '') {
  const a = h('div.avatar' + cls, u?.avatar ? h('img', { src: src(u), alt: '' }) : initials(u?.name || ''));
  if (u?.avatar) a.classList.add('has-img');
  return a;
}

// Centre-crop to a square and shrink to 160px JPEG.
function crop(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = 160;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a readable image')); };
    img.src = url;
  });
}

// target: the user whose photo changes (self by default). done(updatedUser) runs after saving.
export function photoDialog(target, done) {
  const self = !target || target.id === state.user.id;
  const who = self ? state.user : target;
  let data = who.avatar || '';
  const preview = h('div.photo-preview');
  const err = h('div.error', { role: 'alert' });
  const draw = () => { preview.replaceChildren(avatar({ name: who.name, avatar: data }, '.xl')); };
  draw();
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const f = file.files[0]; if (!f) return; err.textContent = '';
    try { data = await crop(f); draw(); } catch (e) { err.textContent = e.message; }
  } });
  modal({ title: self ? 'Profile photo' : `Photo for ${who.name}`, sub: 'A square photo works best.',
    body: h('div.stack-sm', { style: 'align-items:center;text-align:center' }, preview, h('div.row', { style: 'gap:8px;justify-content:center' },
      h('button.btn', { type: 'button', onclick: () => file.click() }, icon('camera', 15), 'Choose photo'),
      h('button.btn.ghost', { type: 'button', onclick: () => { data = ''; draw(); } }, 'Remove')), file, err),
    footer: (close) => [h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.dark', { onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true; err.textContent = '';
      try {
        const r = await api('auth.setAvatar', { avatar: data, ...(self ? {} : { id: who.id }) });
        if (self) state.user.avatar = data;
        close(); toast(r.__message || 'Saved'); done?.(r.data);
      } catch (ex) { err.textContent = ex.message; b.disabled = false; }
    } }, 'Save')],
  });
}
