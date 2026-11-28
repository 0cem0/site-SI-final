/* Mesure la précision de reconnaissance : node bench.js old|new [filtre] */
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const fs = require('fs'), path = require('path');
const which = process.argv[2] || 'old', filt = process.argv[3];
const DATA = path.join(__dirname, 'data');
const SITE = process.env.SITE_JS || path.join(__dirname, '..', 'js') + '/';
const AW = 750, AH = 500, N = AW * AH;
if (which === 'old') require('./old_matgen.js');
else { require(SITE + 'recog.js'); }
const MG = globalThis.MatGen;
const meta = JSON.parse(fs.readFileSync(path.join(DATA, 'meta.json')));
const mk = (w, h) => createCanvas(w, h);
const CC = { 0: [243, 239, 226], 1: [75, 85, 99], 3: [236, 168, 64], 4: [96, 184, 78], 5: [47, 141, 224] };
function decodeCls(cv) {
  const d = cv.getContext('2d').getImageData(0, 0, AW, AH).data, o = new Uint8Array(N);
  for (let i = 0; i < N; i++) { let bd = 1e9, bi = 0; for (const k in CC) { const c = CC[k], e = (d[i * 4] - c[0]) ** 2 + (d[i * 4 + 1] - c[1]) ** 2 + (d[i * 4 + 2] - c[2]) ** 2; if (e < bd) { bd = e; bi = +k; } } o[i] = bi; }
  return o;
}
function grab(img, eff, smooth) {   // sous-image eff -> AW x AH
  const c = createCanvas(AW, AH), x = c.getContext('2d'); x.imageSmoothingEnabled = !!smooth;
  x.drawImage(img, eff.x, eff.y, eff.w, eff.h, 0, 0, AW, AH);
  return x.getImageData(0, 0, AW, AH).data;
}
const GTID = (v) => v < 40 ? 0 : v < 104 ? 3 : v < 152 ? 4 : v < 200 ? 5 : 1;
const M = { 0: 0, 3: 0, 1: 1, 4: 2, 5: 3 };   // fusion : autre / route / parc / eau
(async () => {
  const rows = [], tot = { tp: [0, 0, 0, 0], fp: [0, 0, 0, 0], fn: [0, 0, 0, 0] };
  const detail = {};
  for (const m of meta) {
    if (filt && !m.name.includes(filt)) continue;
    const img = await loadImage(path.join(DATA, m.name + '.' + m.ext));
    const gtImg = await loadImage(path.join(DATA, m.name + '.gt.png')), uiImg = await loadImage(path.join(DATA, m.name + '.ui.png'));
    const t0 = Date.now(); let cls, eff, info = {};
    if (which === 'old') {
      const src = createCanvas(img.width, img.height); src.getContext('2d').drawImage(img, 0, 0);
      const res = await MG.generate(src, { createCanvas: mk, seed: 1 });
      cls = decodeCls(res.classCanvas); const sc = Math.max(AW / img.width, AH / img.height), dw = AW / sc, dh = AH / sc;
      eff = { x: (img.width - dw) / 2, y: (img.height - dh) / 2, w: dw, h: dh }; info = { susp: res.stats.suspicious };
    } else {
      const src = createCanvas(img.width, img.height); src.getContext('2d').drawImage(img, 0, 0);
      const res = globalThis.Recog.run(src, { createCanvas: mk, autoCrop: true });
      cls = res.cls; eff = res.frame; info = { q: res.quality && res.quality.score, tc: res.quality && res.quality.topCover, issues: res.quality && res.quality.issues, crop: res.crop && res.crop.join('+'), hyp: res.hyp === 'light-roads' ? '' : res.hyp };
    }
    const ms = Date.now() - t0;
    const gtd = grab(gtImg, eff, false), uid = grab(uiImg, eff, false);
    const gt = new Uint8Array(N), ui = new Uint8Array(N);
    for (let i = 0; i < N; i++) { ui[i] = uid[i * 4] > 128 ? 1 : 0; gt[i] = ui[i] ? 0 : M[GTID(gtd[i * 4])]; }
    // zone de tolérance : pixels proches d'un bord de la vérité terrain
    const tol = new Uint8Array(N);
    for (let y = 2; y < AH - 2; y++) for (let x = 2; x < AW - 2; x++) { const i = y * AW + x, g = gt[i]; if (gt[i - 2] !== g || gt[i + 2] !== g || gt[i - 2 * AW] !== g || gt[i + 2 * AW] !== g || gt[i - 2 * AW - 2] !== g || gt[i + 2 * AW + 2] !== g) tol[i] = 1; }
    const tp = [0, 0, 0, 0], fp = [0, 0, 0, 0], fn = [0, 0, 0, 0], cnt = [0, 0, 0, 0]; let ok = 0, scored = 0, uiRoad = 0, uiN = 0;
    for (let i = 0; i < N; i++) {
      if (tol[i]) continue; const g = gt[i], p = M[cls[i]]; scored++; cnt[g]++;
      if (g === p) { ok++; tp[g]++; } else { fp[p]++; fn[g]++; }
      if (ui[i]) { uiN++; if (p === 1) uiRoad++; }
    }
    const iou = k => (cnt[k] / scored < 0.004 && fp[k] / scored < 0.004) ? null : tp[k] / Math.max(1, tp[k] + fp[k] + fn[k]);
    const r = { name: m.name, ms, rp: tp[1] / Math.max(1, tp[1] + fp[1]), rr: tp[1] / Math.max(1, tp[1] + fn[1]), acc: ok / scored, road: iou(1), park: iou(2), water: iou(3), roadPct: cnt[1] / scored, uiRoadPct: uiN ? uiRoad / uiN : null, ...info };
    rows.push(r);
    for (let k = 0; k < 4; k++) { tot.tp[k] += tp[k]; tot.fp[k] += fp[k]; tot.fn[k] += fn[k]; }
    // image de diagnostic : source | prédiction | vérité
    const sheet = createCanvas(AW * 3, AH), sx = sheet.getContext('2d');
    sx.drawImage(img, eff.x, eff.y, eff.w, eff.h, 0, 0, AW, AH);
    const PC = [[236, 232, 220], [60, 70, 90], [90, 180, 80], [60, 140, 230]];
    for (let pass = 0; pass < 2; pass++) { const id = sx.createImageData(AW, AH); const arr = pass ? gt : null;
      for (let i = 0; i < N; i++) { const c = PC[pass ? gt[i] : M[cls[i]]]; id.data[i * 4] = c[0]; id.data[i * 4 + 1] = c[1]; id.data[i * 4 + 2] = c[2]; id.data[i * 4 + 3] = 255; if (ui[i] && !pass) { id.data[i * 4] = c[0] * .6 + 100; } }
      sx.putImageData(id, AW * (pass + 1), 0); }
    fs.mkdirSync(path.join(__dirname, 'out_' + which), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'out_' + which, m.name + '.png'), sheet.toBuffer('image/png'));
    const f = v => v == null ? '  -  ' : (v * 100).toFixed(0).padStart(3) + '% ';
    console.log(m.name.padEnd(24), 'acc', f(r.acc), 'route', f(r.road), '(P' + (r.rp * 100).toFixed(0) + ' R' + (r.rr * 100).toFixed(0) + ')', 'parc', f(r.park), 'eau', f(r.water), 'ui→route', r.uiRoadPct == null ? '  - ' : (r.uiRoadPct * 100).toFixed(0).padStart(3) + '%', String(ms).padStart(5) + 'ms', r.q != null ? 'q=' + r.q.toFixed(2) + ' tc=' + (r.tc || 0).toFixed(2) : '', (r.issues || []).join(','), r.crop ? 'crop=' + JSON.stringify(r.crop) : '', r.hyp || '');
  }
  const I = k => tot.tp[k] / Math.max(1, tot.tp[k] + tot.fp[k] + tot.fn[k]);
  const avg = k => { const v = rows.map(r => r[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  console.log('\n== MOYENNE par image :', 'acc', (avg('acc') * 100).toFixed(1), '| route', (avg('road') * 100).toFixed(1), '| parc', (avg('park') * 100).toFixed(1), '| eau', (avg('water') * 100).toFixed(1));
  console.log('   pire route :', rows.filter(r => r.road != null).sort((a, b) => a.road - b.road).slice(0, 5).map(r => r.name + ' ' + (r.road * 100).toFixed(0) + '%').join(' ; '));
  console.log('   images avec route < 70% :', rows.filter(r => r.road != null && r.road < .7).length, '/', rows.length);
  fs.writeFileSync(path.join(__dirname, 'res_' + which + '.json'), JSON.stringify(rows, null, 1));
})();
