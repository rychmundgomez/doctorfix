// Gear artwork for the sign-in splash: a large gear with a ring of screws, and a small gear meshing with it.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, a = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); kids.forEach((k) => k && e.append(k)); return e; };

function gearPath(cx, cy, R, r, teeth, hole) {
  const s = (Math.PI * 2) / teeth, pts = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * s;
    for (const [off, rad] of [[0.08, r], [0.22, R], [0.5, R], [0.64, r]]) { const t = a + off * s * 1.4 - s * 0.1; pts.push([cx + Math.cos(t) * rad, cy + Math.sin(t) * rad]); }
  }
  return `M${pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join('L')}Z M${cx + hole},${cy} a${hole},${hole} 0 1 0 ${-hole * 2},0 a${hole},${hole} 0 1 0 ${hole * 2},0Z`;
}

export function gearArt(tone = 'light') {
  const dark = tone === 'dark';
  const C = dark ? { big: '#0f5a43', ring: '#ffffff', screw: '#ffffff', screwRing: '#0f5a43', slot: '#0f5a43', small: '#d6a21e', smallMark: '#ffffff' } : { big: '#ffffff', ring: '#0f5a43', screw: '#0f5a43', screwRing: '#7fd8ae', slot: '#d8efe2', small: '#7fd8ae', smallMark: '#0f5a43' };
  const svg = el('svg', { viewBox: '0 0 260 220', class: 'gear-art', 'aria-hidden': 'true' });
  const big = el('g', { class: 'g-big' });
  big.append(el('path', { d: gearPath(110, 110, 84, 70, 12, 30), fill: C.big, 'fill-rule': 'evenodd', opacity: 0.96 }));
  big.append(el('circle', { cx: 110, cy: 110, r: 56, fill: 'none', stroke: C.ring, 'stroke-opacity': 0.25, 'stroke-width': 2 }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, x = 110 + Math.cos(a) * 44, y = 110 + Math.sin(a) * 44;
    const screw = el('g', { class: 'g-screw', style: `transform-origin:${x.toFixed(1)}px ${y.toFixed(1)}px` });
    screw.append(el('circle', { cx: x, cy: y, r: 8, fill: C.screw }), el('circle', { cx: x, cy: y, r: 8, fill: 'none', stroke: C.screwRing, 'stroke-width': 1.2, opacity: 0.6 }), el('rect', { x: x - 5.5, y: y - 1.1, width: 11, height: 2.2, rx: 1, fill: C.slot }));
    big.append(screw);
  }
  const small = el('g', { class: 'g-small' });
  small.append(el('path', { d: gearPath(205, 168, 38, 30, 8, 11), fill: C.small, 'fill-rule': 'evenodd' }));
  small.append(el('rect', { x: 197, y: 166.9, width: 16, height: 2.2, rx: 1, fill: C.smallMark, opacity: 0.7 }), el('rect', { x: 203.9, y: 160, width: 2.2, height: 16, rx: 1, fill: C.smallMark, opacity: 0.7 }));
  svg.append(big, small);
  return svg;
}
