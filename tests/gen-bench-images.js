/* Banc d'essai : fabrique de fausses captures de cartes + vérité terrain.
   Usage : node gen-bench-images.js  -> écrit tests/data/<nom>.{png|jpg}, <nom>.gt.png, <nom>.json */
const { createCanvas } = require('@napi-rs/canvas');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'data');
fs.mkdirSync(OUT, { recursive: true });

function rngFrom(seed) {
  let a = (seed | 0) + 0x9E3779B9;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const hex = c => [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16));
const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function jit(c, r, amt) { const d = (r() - .5) * 2 * amt; return toHex(hex(c).map(v => v + d + (r() - .5) * amt * .5)); }

/* ---------- styles ---------- */
const STYLES = {
  gmaps: { land: '#F5F5F5', bld: '#E8E6E1', park: '#C8E6C9', water: '#AADAFF', minor: ['#FFFFFF', '#DADCE0'], major: ['#FDE9A2', '#F2C867'], hwy: ['#FFD36A', '#E8A93A'], text: '#5F6368', halo: 'rgba(255,255,255,.92)', parkText: '#2E7D32', waterText: '#4A8FD0', pin: ['#EA8600', '#1A73E8', '#D93025', '#F9AB00'], buildings: true },
  gretro: { land: '#F2EFE9', bld: '#E4E0D6', park: '#C5E8C5', water: '#A2CBFC', minor: ['#FFFFFF', '#D6D3CB'], major: ['#FFF1B0', '#E9C766'], hwy: ['#FBC96B', '#E09B2D'], text: '#5B5B5B', halo: 'rgba(255,255,255,.9)', parkText: '#3C7A3E', waterText: '#4A7FC0', pin: ['#E8710A', '#1A73E8', '#D93025'], buildings: true },
  apple: { land: '#F1EEE8', bld: '#E5DFD3', park: '#CAE5B6', water: '#9DCDF0', minor: ['#FFFFFF', '#D8D3C9'], major: ['#FFF3B5', '#E4C979'], hwy: ['#F7D79D', '#D9A55A'], text: '#4A4A4A', halo: 'rgba(255,255,255,.85)', parkText: '#3B7A2C', waterText: '#3B7CB8', pin: ['#FF6B3D', '#3A86FF', '#FF3B5C'], buildings: true },
  osm: { land: '#F2EFE9', bld: '#D9D0C9', bldLine: '#BCA9A9', park: '#CDEBB0', water: '#AAD3DF', minor: ['#FFFFFF', '#BBBBBB'], major: ['#F7FABF', '#B9B96B'], hwy: ['#FCD6A4', '#C99A55'], text: '#222222', halo: 'rgba(255,255,255,.8)', parkText: '#2E6F1C', waterText: '#3B7FC4', pin: ['#734A08', '#0092DA', '#AC39AC'], buildings: true },
  dark: { land: '#242F3E', bld: '#2D394A', park: '#263C3F', water: '#17263C', minor: ['#38414E', '#212A37'], major: ['#746855', '#1F2835'], hwy: ['#9E7D3A', '#1F2835'], text: '#8EA0B6', halo: 'rgba(29,38,52,.9)', parkText: '#6B9A76', waterText: '#515C6D', pin: ['#D59563', '#4F7FBF', '#9C6B6B'], buildings: true }
};

/* ---------- scène ---------- */
function makeScene(seed, W, H, z, opts) {
  const r = rngFrom(seed);
  const S = { W, H, z, roads: [], parks: [], water: [], ponds: [], blds: [], labels: [], pois: [], paths: [], islands: [] };
  const ang = (r() - .5) * 0.5 * (opts.rot === false ? 0 : 1);
  const sx = (150 + r() * 80) * z, sy = (115 + r() * 70) * z;
  const cx = W / 2, cy = H / 2, ca = Math.cos(ang), sa = Math.sin(ang);
  const P = (u, v) => [cx + u * ca - v * sa, cy + u * sa + v * ca];
  const ext = Math.hypot(W, H);
  const nx = Math.ceil(ext / sx / 2) + 1, ny = Math.ceil(ext / sy / 2) + 1;
  const xsU = [], ysV = [];
  for (let i = -nx; i <= nx; i++) xsU.push(i * sx + (r() - .5) * sx * .12);
  for (let j = -ny; j <= ny; j++) ysV.push(j * sy + (r() - .5) * sy * .12);
  const minorW = (13 + r() * 5) * z, majorW = (24 + r() * 6) * z;
  const majV = xsU[(nx + (r() * 3 | 0) - 1)], majH = ysV[(ny + (r() * 3 | 0) - 1)];
  xsU.forEach((u, i) => {
    if (u !== majV && r() < .16) return;
    const a = r() < .3 ? -ext / 2 + r() * ext * .4 : -ext;
    const b = r() < .3 ? ext / 2 - r() * ext * .4 : ext;
    S.roads.push({ pts: [P(u, a), P(u, b)], w: u === majV ? majorW : minorW, kind: u === majV ? 'major' : 'minor', ang: ang + Math.PI / 2 });
  });
  ysV.forEach((v, j) => {
    if (v !== majH && r() < .16) return;
    S.roads.push({ pts: [P(-ext, v), P(ext, v)], w: v === majH ? majorW : minorW, kind: v === majH ? 'major' : 'minor', ang });
  });
  // avenue diagonale + route courbe
  { const a0 = r() * 6.28, d = ext * .6, q = [cx + Math.cos(a0) * d, cy + Math.sin(a0) * d], q2 = [cx - Math.cos(a0) * d, cy - Math.sin(a0) * d];
    S.roads.push({ pts: [q, q2], w: 20 * z, kind: 'major', ang: a0 + 3.14 }); }
  { const pts = []; const y0 = H * (.25 + r() * .5), amp = 70 * z * (r() + .5);
    for (let x = -50; x <= W + 50; x += 40) pts.push([x, y0 + Math.sin(x / (160 * z) + seed) * amp]);
    S.roads.push({ pts, w: 16 * z, kind: 'minor', ang: 0 }); }
  // route principale (jaune/orange) large
  { const y1 = H * (.15 + r() * .7);
    S.roads.push({ pts: [[-50, y1], [W + 50, y1 + (r() - .5) * 60]], w: 30 * z, kind: 'hwy', ang: 0 }); }
  // rond-point
  { const rx = W * (.3 + r() * .4), ry = H * (.3 + r() * .4), R = 34 * z;
    S.roundabout = { x: rx, y: ry, R, w: 14 * z };
    S.roads.push({ ring: true, x: rx, y: ry, R, w: 14 * z, kind: 'minor' }); }
  // rivière
  if (opts.river !== false && r() < .65) {
    const vertical = r() < .5, pts = [], wdt = (46 + r() * 36) * z, off = (r() - .5) * .5;
    for (let t = -60; t <= (vertical ? H : W) + 60; t += 30) {
      const m = Math.sin(t / (210 * z) + seed * .7) * 70 * z + Math.sin(t / (90 * z) + seed) * 18 * z;
      pts.push(vertical ? [W * (.5 + off) + m, t] : [t, H * (.5 + off) + m]);
    }
    S.water.push({ pts, w: wdt });
  }
  if (opts.pond !== false && r() < .5) S.ponds.push({ x: W * (.15 + r() * .7), y: H * (.15 + r() * .7), rx: (30 + r() * 30) * z, ry: (20 + r() * 20) * z });
  // parcs (cellules de la grille)
  const nPark = opts.parks === false ? 0 : 1 + (r() * 3 | 0);
  for (let k = 0; k < nPark; k++) {
    const i = (r() * (xsU.length - 2)) | 0, j = (r() * (ysV.length - 2)) | 0;
    const u0 = xsU[i] + minorW * .7, u1 = xsU[i + 1] - minorW * .7, v0 = ysV[j] + minorW * .7, v1 = ysV[j + 1] - minorW * .7;
    S.parks.push({ poly: [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)] });
    // allées blanches fines
    S.paths.push([P(u0, v1), P((u0 + u1) / 2, (v0 + v1) / 2), P(u1, v0)]);
    S.paths.push([P(u0, v0), P(u1, v1)]);
  }
  // bâtiments
  if (opts.buildings !== false) {
    for (let i = 0; i < xsU.length - 1; i++) for (let j = 0; j < ysV.length - 1; j++) {
      const u0 = xsU[i] + minorW * .6 + 2, u1 = xsU[i + 1] - minorW * .6 - 2, v0 = ysV[j] + minorW * .6 + 2, v1 = ysV[j + 1] - minorW * .6 - 2;
      if (u1 - u0 < 30 || v1 - v0 < 30) continue;
      const cols = Math.max(1, Math.round((u1 - u0) / ((46 + r() * 34) * z))), rows = Math.max(1, Math.round((v1 - v0) / ((38 + r() * 30) * z)));
      const dens = opts.dense ? .97 : .82;
      for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) {
        if (r() > dens) continue;
        const cw = (u1 - u0) / cols, ch = (v1 - v0) / rows, g = (3 + r() * 4) * z;
        const bu0 = u0 + a * cw + g / 2, bv0 = v0 + b * ch + g / 2, bw = cw - g, bh = ch - g;
        S.blds.push({ poly: [P(bu0, bv0), P(bu0 + bw, bv0), P(bu0 + bw, bv0 + bh), P(bu0, bv0 + bh)] });
      }
    }
  }
  // libellés
  const names = ['Rue Pasteur', 'Avenue de la République', 'Rue des Lilas', 'Boulevard Jean Jaurès', 'Rue Mozart', 'Rue Victor Hugo', 'Chemin du Moulin', 'Allée des Tilleuls'];
  S.roads.filter(q => !q.ring && q.pts && q.pts.length === 2).forEach((q, i) => {
    if (i % 2) return;
    const t = .3 + r() * .4, x = q.pts[0][0] + (q.pts[1][0] - q.pts[0][0]) * t, y = q.pts[0][1] + (q.pts[1][1] - q.pts[0][1]) * t;
    if (x > 40 && x < W - 40 && y > 40 && y < H - 40) S.labels.push({ x, y, txt: names[i % names.length], rot: Math.atan2(q.pts[1][1] - q.pts[0][1], q.pts[1][0] - q.pts[0][0]), kind: 'road' });
  });
  if (S.parks[0]) { const p = S.parks[0].poly; S.labels.push({ x: (p[0][0] + p[2][0]) / 2, y: (p[0][1] + p[2][1]) / 2 - 14, txt: 'Parc Saint-Martin', rot: 0, kind: 'park' }); }
  if (S.water[0]) { const q = S.water[0].pts[(S.water[0].pts.length / 2) | 0]; S.labels.push({ x: q[0], y: q[1], txt: 'La Seine', rot: 0, kind: 'water', italic: true }); }
  const np = 6 + (r() * 8 | 0);
  for (let k = 0; k < np; k++) S.pois.push({ x: 30 + r() * (W - 60), y: 30 + r() * (H - 60), c: (r() * 4) | 0, txt: r() < .6 ? ['Boulangerie', 'Café', 'Pharmacie', 'Supermarché', 'Restaurant', 'École'][(r() * 6) | 0] : null });
  return S;
}

/* ---------- rendu ---------- */
function stroke(c, pts, w, col, cap) {
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = cap || 'butt'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke();
}
function fillPoly(c, poly, col) { c.fillStyle = col; c.beginPath(); c.moveTo(poly[0][0], poly[0][1]); for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1]); c.closePath(); c.fill(); }
function label(c, S, st, L) {
  const size = Math.max(10, 13 * Math.min(1.4, Math.max(.8, S.z)));
  c.save(); c.translate(L.x, L.y);
  let rot = L.rot; if (rot > Math.PI / 2) rot -= Math.PI; if (rot < -Math.PI / 2) rot += Math.PI; c.rotate(rot);
  c.font = (L.italic ? 'italic ' : '') + '500 ' + size + 'px "Liberation Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = st.halo; c.strokeText(L.txt, 0, 0);
  c.fillStyle = L.kind === 'park' ? st.parkText : L.kind === 'water' ? st.waterText : st.text; c.fillText(L.txt, 0, 0); c.restore();
}
function drawScene(c, S, st, detail) {
  // st: couleurs (GT : land/bld/park/water/minor.. = ids)
  c.fillStyle = st.land; c.fillRect(0, 0, S.W, S.H);
  S.blds.forEach(b => { fillPoly(c, b.poly, st.bld); if (detail && st.bldLine) { c.strokeStyle = st.bldLine; c.lineWidth = 1; c.beginPath(); b.poly.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.stroke(); } });
  S.parks.forEach(p => fillPoly(c, p.poly, st.park));
  S.ponds.forEach(p => { c.fillStyle = st.water; c.beginPath(); c.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, 7); c.fill(); });
  S.water.forEach(w => stroke(c, w.pts, w.w, st.water, 'round'));
  if (detail) S.paths.forEach(p => stroke(c, p, Math.max(1.5, 2.2 * S.z), '#FFFFFF', 'round'));
  const kinds = ['hwy', 'major', 'minor'];
  const rd = (q, col, extra) => { if (q.ring) { c.strokeStyle = col; c.lineWidth = q.w + extra; c.beginPath(); c.arc(q.x, q.y, q.R, 0, 7); c.stroke(); } else stroke(c, q.pts, q.w + extra, col, 'butt'); };
  if (detail) { kinds.forEach(k => S.roads.filter(q => q.kind === k).forEach(q => rd(q, st[k][1], 2.6))); }
  kinds.slice().reverse().forEach(k => S.roads.filter(q => q.kind === k).forEach(q => rd(q, detail ? st[k][0] : st[k], 0)));
  // îlot du rond-point
  if (S.roundabout) { const R = S.roundabout; c.fillStyle = detail ? st.park : st.park; c.beginPath(); c.arc(R.x, R.y, R.R - R.w / 2 - 1, 0, 7); c.fill(); }
  if (detail) {
    S.labels.forEach(L => label(c, S, st, L));
    S.pois.forEach(p => {
      c.fillStyle = st.pin[p.c % st.pin.length]; c.beginPath(); c.arc(p.x, p.y, 9, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x, p.y, 3, 0, 7); c.fill();
      if (p.txt) { c.save(); c.font = '500 12px "Liberation Sans", sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = st.halo; c.strokeText(p.txt, p.x + 14, p.y); c.fillStyle = st.text; c.fillText(p.txt, p.x + 14, p.y); c.restore(); }
    });
  }
}
function satellite(c, W, H, r) {
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#4b5a38'); g.addColorStop(.5, '#6e6a55'); g.addColorStop(1, '#3a4630'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { const x = r() * W, y = r() * H, s = 2 + r() * 14, k = 40 + r() * 120; c.fillStyle = `rgba(${k * (.7 + r() * .5) | 0},${k * (.8 + r() * .4) | 0},${k * (.5 + r() * .4) | 0},${.25 + r() * .5})`; c.fillRect(x, y, s, s * (.5 + r())); }
  for (let i = 0; i < 12; i++) stroke(c, [[r() * W, 0], [r() * W, H]], 6 + r() * 6, 'rgba(190,190,185,.85)');
}

/* ---------- chrome (interface) ---------- */
function rr(c, x, y, w, h, rad) { c.beginPath(); c.moveTo(x + rad, y); c.arcTo(x + w, y, x + w, y + h, rad); c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad); c.arcTo(x, y, x + w, y, rad); c.closePath(); }
function txt(c, s, x, y, size, col, bold) { c.font = (bold ? 'bold ' : '') + size + 'px "Liberation Sans", sans-serif'; c.fillStyle = col; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(s, x, y); }
function overlay(c, W, H, mapX, mapY, mapW, mapH, dark) {   // éléments flottants sur la carte
  c.save();
  c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 6; c.shadowOffsetY = 1;
  c.fillStyle = '#fff'; rr(c, mapX + 16, mapY + 16, 392, 48, 24); c.fill();
  rr(c, mapX + mapW - 56, mapY + mapH - 140, 40, 80, 6); c.fill();
  rr(c, mapX + 16, mapY + mapH - 90, 56, 56, 6); c.fill();
  c.restore();
  txt(c, 'Rechercher dans Google Maps', mapX + 56, mapY + 40, 15, '#70757A');
  c.fillStyle = '#666'; c.fillRect(mapX + mapW - 46, mapY + mapH - 100, 20, 2); c.fillRect(mapX + mapW - 46, mapY + mapH - 120, 20, 2); c.fillRect(mapX + mapW - 37, mapY + mapH - 129, 2, 20);
  c.fillStyle = '#e8eaed'; c.fillRect(mapX + 24, mapY + mapH - 82, 40, 40);
  c.fillStyle = 'rgba(255,255,255,.72)'; c.fillRect(mapX, mapY + mapH - 20, mapW, 20);
  txt(c, 'Google', mapX + 10, mapY + mapH - 10, 12, '#5f6368', true);
  txt(c, 'Données cartographiques ©2026 Google   France   Conditions d’utilisation   Envoyer des commentaires   50 m', mapX + mapW - 560, mapY + mapH - 10, 11, '#5f6368');
}
function panel(c, W, H, x0, y0, pw, ph, r) {
  c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 10; c.fillStyle = '#fff'; c.fillRect(x0, y0, pw, ph); c.restore();
  c.fillStyle = '#fff'; c.fillRect(x0, y0, pw, ph);
  c.strokeStyle = '#dadce0'; c.lineWidth = 1; rr(c, x0 + 16, y0 + 14, pw - 32, 44, 22); c.stroke();
  txt(c, '12 Rue Pasteur, Lyon', x0 + 40, y0 + 36, 15, '#202124');
  const g = c.createLinearGradient(x0, y0 + 74, x0 + pw, y0 + 270); g.addColorStop(0, '#8a9bb0'); g.addColorStop(.5, '#c7b79a'); g.addColorStop(1, '#6d8d6a'); c.fillStyle = g; c.fillRect(x0, y0 + 74, pw, 200);
  txt(c, 'Boulangerie du Centre', x0 + 18, y0 + 306, 22, '#202124', true);
  txt(c, '4,5  ★★★★☆  (1 284)', x0 + 18, y0 + 336, 14, '#70757a');
  for (let i = 0; i < 4; i++) { c.fillStyle = '#e8f0fe'; c.beginPath(); c.arc(x0 + 40 + i * 86, y0 + 392, 20, 0, 7); c.fill(); c.fillStyle = '#1a73e8'; c.fillRect(x0 + 32 + i * 86, y0 + 390, 16, 4); }
  for (let i = 0; i < 6; i++) { txt(c, ['12 Rue Pasteur, 69003 Lyon', 'Ouvert ⋅ Ferme à 19:30', 'boulangerie-centre.fr', '04 78 12 34 56', 'Ajouter un libellé', 'Suggérer une modification'][i], x0 + 54, y0 + 450 + i * 40, 14, '#3c4043'); c.fillStyle = '#5f6368'; c.fillRect(x0 + 18, y0 + 444 + i * 40, 18, 12); }
  for (let i = 0; i < 3; i++) { c.fillStyle = ['#c9a27a', '#7aa3c9', '#b6c97a'][i]; c.fillRect(x0 + 18 + i * 128, y0 + 700, 118, 90); }
}
function browser(c, W) {
  c.fillStyle = '#dee1e6'; c.fillRect(0, 0, W, 40);
  c.fillStyle = '#fff'; rr(c, 10, 8, 230, 32, 8); c.fill(); txt(c, 'Google Maps', 40, 24, 13, '#202124');
  txt(c, 'Nouvel onglet', 270, 24, 13, '#5f6368');
  c.fillStyle = '#fff'; c.fillRect(0, 40, W, 56);
  c.fillStyle = '#f1f3f4'; rr(c, 120, 48, Math.min(W - 260, 900), 40, 20); c.fill(); txt(c, 'google.com/maps/@45.7578,4.8320,17z', 150, 68, 14, '#202124');
  c.fillStyle = '#fff'; c.fillRect(0, 96, W, 30); txt(c, '★ Favoris    Actualités    Courrier    Drive', 16, 111, 13, '#3c4043');
  c.fillStyle = '#dadce0'; c.fillRect(0, 125, W, 1);
}
function mobile(c, W, H, d) {
  const u = d;   // dpr
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, 47 * u); txt(c, '9:41', 24 * u, 24 * u, 15 * u, '#000', true);
  c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 8 * u; c.fillStyle = '#fff'; rr(c, 16 * u, 56 * u, W - 32 * u, 48 * u, 24 * u); c.fill(); c.restore();
  txt(c, 'Rechercher ici', 60 * u, 80 * u, 16 * u, '#5f6368');
  c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 12 * u; c.fillStyle = '#fff'; rr(c, 0, H - 280 * u, W, 280 * u, 16 * u); c.fill(); c.restore();
  c.fillStyle = '#fff'; c.fillRect(0, H - 270 * u, W, 270 * u);
  c.fillStyle = '#dadce0'; rr(c, W / 2 - 18 * u, H - 270 * u, 36 * u, 4 * u, 2 * u); c.fill();
  txt(c, 'Explorer les environs', 18 * u, H - 236 * u, 17 * u, '#202124', true);
  for (let i = 0; i < 4; i++) { c.fillStyle = ['#c9a27a', '#7aa3c9', '#b6c97a', '#c97a9a'][i]; c.fillRect(18 * u + i * 92 * u, H - 210 * u, 84 * u, 84 * u); }
  for (let i = 0; i < 5; i++) { c.fillStyle = i ? '#9aa0a6' : '#1a73e8'; c.beginPath(); c.arc(W / 10 + i * W / 5, H - 70 * u, 11 * u, 0, 7); c.fill(); txt(c, ['Explorer', 'Trajets', 'Enreg.', 'Contrib.', 'Mises à jour'][i], W / 10 + i * W / 5 - 26 * u, H - 40 * u, 10 * u, '#5f6368'); }
  c.fillStyle = '#fff'; c.beginPath(); c.arc(W - 40 * u, H - 330 * u, 22 * u, 0, 7); c.fill();
}

/* ---------- scénarios ---------- */
const SC = [
  // nom, style, zoom, chrome, W, H, dpr, jpeg, seed, extra
  ['g01_none_png', 'gmaps', 1, 'none', 1440, 810, 1, 0, 1],
  ['g02_overlay_png', 'gmaps', 1, 'overlay', 1440, 810, 1, 0, 2],
  ['g03_panel_png', 'gmaps', 1, 'panel', 1920, 1080, 1, 0, 3],
  ['g04_browser_panel', 'gmaps', 1, 'browser+panel', 1920, 1080, 1, 0, 4],
  ['g05_dense_jpg80', 'gmaps', .6, 'overlay', 1920, 1080, 1, 80, 5],
  ['g06_closeup', 'gmaps', 2.2, 'overlay', 1440, 810, 1, 0, 6],
  ['g07_retina_jpg70', 'gmaps', 1, 'overlay', 1440, 810, 2, 70, 7],
  ['g08_mobile', 'gretro', 1, 'mobile', 390, 844, 3, 0, 8],
  ['g09_jpg60', 'gmaps', 1, 'none', 1440, 810, 1, 60, 9],
  ['g10_blurry', 'gmaps', 1.3, 'none', 1440, 810, 1, 0, 10, { blur: true }],
  ['g11_noparks', 'gmaps', 1, 'overlay', 1440, 810, 1, 0, 11, { parks: false, river: false, pond: false }],
  ['g12_dense_bld', 'gmaps', 1, 'overlay', 1440, 810, 1, 0, 12, { dense: true }],
  ['g13_browser', 'gmaps', 1.2, 'browser', 1920, 1080, 1, 85, 13],
  ['g14_nobld', 'gmaps', 1, 'overlay', 1440, 810, 1, 0, 14, { buildings: false }],
  ['r01_retro', 'gretro', 1, 'overlay', 1440, 810, 1, 0, 15],
  ['r02_retro_panel', 'gretro', .8, 'panel', 1920, 1080, 1, 85, 16],
  ['a01_apple', 'apple', 1, 'overlay', 1440, 810, 1, 0, 17],
  ['a02_apple_jpg', 'apple', .8, 'none', 1440, 810, 1, 85, 18],
  ['a03_apple_mobile', 'apple', 1, 'mobile', 390, 844, 3, 80, 19],
  ['o01_osm', 'osm', 1, 'none', 1440, 810, 1, 0, 20],
  ['o02_osm_dense', 'osm', .7, 'overlay', 1440, 810, 1, 75, 21],
  ['o03_osm_close', 'osm', 1.6, 'none', 1440, 810, 1, 0, 22],
  ['d01_dark', 'dark', 1, 'overlay', 1440, 810, 1, 0, 23],
  ['d02_dark_panel', 'dark', 1, 'panel', 1920, 1080, 1, 85, 24],
  ['x01_satellite', 'sat', 1, 'overlay', 1440, 810, 1, 80, 25],
  ['g15_zoom15', 'gmaps', .45, 'none', 1920, 1080, 1, 85, 26],
  ['g16_wide_panel_retina', 'gmaps', 1, 'panel', 1440, 810, 2, 80, 27],
  ['g17_seed', 'gmaps', 1.1, 'overlay', 1440, 810, 1, 90, 28],
];

const CLS = { land: 0, road: 1, bld: 3, park: 4, water: 5 };
const GTCOL = { land: '#000000', bld: '#505050', park: '#808080', water: '#B0B0B0', minor: '#E0E0E0', major: '#E0E0E0', hwy: '#E0E0E0' };

const only = process.argv[2];
const meta = [];
SC.forEach(([name, style, z, chrome, W, H, dpr, jpg, seed, extra]) => {
  if (only && !name.includes(only)) return;
  extra = extra || {};
  const w = W * dpr, h = H * dpr;
  const cv = createCanvas(w, h), c = cv.getContext('2d'), gt = createCanvas(w, h), g = gt.getContext('2d');
  const r = rngFrom(seed * 77 + 5);
  const isSat = style === 'sat';
  const base = STYLES[isSat ? 'gmaps' : style];
  // couleurs légèrement variées
  const st = JSON.parse(JSON.stringify(base));
  ['land', 'bld', 'park', 'water'].forEach(k => { st[k] = jit(st[k], r, 3); });
  ['minor', 'major', 'hwy'].forEach(k => { st[k][0] = jit(st[k][0], r, 2); });
  // zone « carte » en pixels CSS (hors navigateur)
  let top = 0, panelW = 0;
  if (chrome.includes('browser')) top = 126;
  if (chrome.includes('panel')) panelW = 408;
  const mapW = W, mapH = H - top;
  const S = makeScene(seed, mapW, mapH, z, extra);
  for (const ctx of [c, g]) { ctx.save(); ctx.scale(dpr, dpr); ctx.translate(0, top); }
  if (isSat) satellite(c, mapW, mapH, r); else drawScene(c, S, st, true);
  const gtSt = { land: GTCOL.land, bld: GTCOL.bld, park: GTCOL.park, water: GTCOL.water, minor: GTCOL.minor, major: GTCOL.major, hwy: GTCOL.hwy };
  drawScene(g, S, gtSt, false);
  c.restore(); g.restore();
  // masque d'interface (pixels couverts) : on redessine le chrome sur un canevas blanc/noir
  const cm = createCanvas(w, h), m = cm.getContext('2d');
  m.fillStyle = '#000'; m.fillRect(0, 0, w, h);
  function chromeDraw(ctx, forMask) {
    ctx.save(); ctx.scale(dpr, dpr);
    if (chrome === 'mobile') mobile(ctx, W, H, 1);
    else {
      if (chrome.includes('browser')) browser(ctx, W);
      if (chrome.includes('panel')) panel(ctx, W, H, 0, top, panelW, H - top);
      if (chrome.includes('overlay') || chrome.includes('panel')) overlay(ctx, W, H, panelW, top, mapW - panelW, mapH, false);
    }
    ctx.restore();
  }
  if (chrome === 'mobile') { c.save(); c.scale(1, 1); c.restore(); }
  // mobile : dimensions déjà en pixels CSS * dpr -> on dessine à l'échelle dpr avec des unités CSS
  if (chrome === 'mobile') { c.save(); c.scale(dpr, dpr); mobile(c, W, H, 1); c.restore(); m.save(); m.scale(dpr, dpr); m.fillStyle = '#fff'; m.fillRect(0, 0, W, 47); m.fillRect(0, 56, W, 50); m.fillRect(0, H - 280, W, 280); m.beginPath(); m.arc(W - 40, H - 330, 22, 0, 7); m.fill(); m.restore(); }
  else {
    chromeDraw(c, false);
    // le masque = tout ce que le chrome recouvre
    m.save(); m.scale(dpr, dpr); m.fillStyle = '#fff';
    if (top) m.fillRect(0, 0, W, top);
    if (panelW) m.fillRect(0, top, panelW, H - top);
    if (chrome.includes('overlay') || chrome.includes('panel')) {
      const mx = panelW; m.fillRect(mx + 16, top + 16, 392, 48); m.fillRect(mx + mapW - panelW - 56, top + mapH - 140, 40, 80); m.fillRect(mx + 16, top + mapH - 90, 56, 56); m.fillRect(mx, top + mapH - 20, mapW - panelW, 20);
    }
    m.restore();
  }
  let outCv = cv;
  if (extra.blur) { // capture floue (agrandie puis réduite)
    const t = createCanvas(w >> 2, h >> 2), tc = t.getContext('2d'); tc.drawImage(cv, 0, 0, w >> 2, h >> 2);
    const b2 = createCanvas(w, h), bc = b2.getContext('2d'); bc.imageSmoothingQuality = 'high'; bc.drawImage(t, 0, 0, w, h); outCv = b2;
  }
  const ext = jpg ? 'jpg' : 'png';
  fs.writeFileSync(path.join(OUT, name + '.' + ext), jpg ? outCv.toBuffer('image/jpeg', jpg) : outCv.toBuffer('image/png'));
  fs.writeFileSync(path.join(OUT, name + '.gt.png'), gt.toBuffer('image/png'));
  fs.writeFileSync(path.join(OUT, name + '.ui.png'), cm.toBuffer('image/png'));
  meta.push({ name, ext, style, z, chrome, w, h, jpg, sat: isSat });
  console.log('ok', name, w + 'x' + h);
});
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 1));
