// Before / after / other photos on an order. A small copy stays in the sheet; the full picture goes to Google Drive when it is set up.
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { modal, toast, menu, confirmDialog } from './overlay.js';
import { empty } from './kit.js';

function shrink(file, max = 520, limit = 42000) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.62, out = c.toDataURL('image/jpeg', q);
      while (out.length > limit && q > 0.3) { q -= 0.08; out = c.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a readable image')); };
    img.src = url;
  });
}

export function photosCard(orderId, { canAdd, canRemove }) {
  const body = h('div');
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  let kind = 'before';
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    try { await api('photos.add', { orderId, kind, data: await shrink(f), full: await shrink(f, 1600, 1500000) }); toast('Photo added'); load(); } catch (e) { toast(e.message, 'err'); }
  });
  const add = canAdd && h('button.btn.sm', { onclick: (e) => menu(e.currentTarget, [{ label: 'Before repair', icon: 'camera', onClick: () => { kind = 'before'; file.click(); } }, { label: 'After repair', icon: 'camera', onClick: () => { kind = 'after'; file.click(); } }, { label: 'Other', icon: 'camera', onClick: () => { kind = 'other'; file.click(); } }], { align: 'right' }) }, icon('camera', 14), 'Add photo');
  const card = h('div.card', h('div.card-head', h('h2', 'Photos'), add), body, file);
  const LABEL = { before: 'Before repair', after: 'After repair', other: 'Other' };
  function open(p) {
    const img = h('img.photo-full', { src: p.data, alt: `${p.kind} photo` });
    if (p.driveId) api('photos.get', { id: p.id }).then((src) => { img.src = src; }).catch(() => {});
    modal({ title: LABEL[p.kind] || 'Photo', sub: `${p.createdBy} · ${new Date(p.createdAt).toLocaleString('en-GB')}`, body: img,
      footer: (close) => [h('button.btn', { onclick: close }, 'Close'), canRemove && h('button.btn.danger', { onclick: async () => { close(); if (!(await confirmDialog({ title: 'Remove this photo?', message: 'This cannot be undone.', confirmLabel: 'Remove', danger: true }))) return; try { await api('photos.remove', { id: p.id }); toast('Photo removed'); load(); } catch (e) { toast(e.message, 'err'); } } }, 'Remove')] });
  }
  async function load() {
    try {
      const r = await api('photos.list', { orderId });
      body.replaceChildren(r.items.length ? h('div.photo-grid', r.items.map((p) => h('button.photo-thumb', { type: 'button', onclick: () => open(p), 'aria-label': `${p.kind} photo` }, h('img', { src: p.data, alt: '' }), h('span.tag.' + p.kind, p.kind === 'after' ? 'After' : p.kind === 'other' ? 'Other' : 'Before')))) : empty('camera', 'No photos yet', 'Take a before photo when the phone comes in.'));
    } catch (e) { body.replaceChildren(empty('circle-alert', 'Could not load photos', e.message)); }
  }
  load();
  return card;
}
