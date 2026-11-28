/* ============================================================
   recog.js — Reconnaissance de la carte (v2)
   Lit une capture de plan (Google Maps, Apple Plans, OpenStreetMap,
   mode sombre...) et en tire une carte de classes :
     0 fond · 1 route · 3 bâtiment · 4 parc · 5 eau
   Méthode : au lieu de seuils de couleur fixes, on cherche les
   « couleurs plates » réellement présentes dans l'image (palette),
   puis on déduit le rôle de chacune d'après sa teinte, sa clarté et
   sa forme (fine et allongée = route, large = fond...).
   Les éléments d'interface (panneau latéral, barre de recherche,
   boutons) sont repérés et ignorés. Un score de confiance et une
   liste de problèmes sont renvoyés pour guider l'utilisateur.
   ============================================================ */
(function (root) {
  'use strict';

  var AW = 750, AH = 500;

  function defaultCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function sizeOf(src) { return [src.naturalWidth || src.width, src.naturalHeight || src.height]; }

  /* ---------- distance au pixel « feature » le plus proche (chanfrein 3-4) ---------- */
  function dt(feat, w, h) {
    var INF = 1e8, d = new Int32Array(w * h), i, x, y, v;
    for (i = 0; i < d.length; i++) d[i] = feat[i] ? 0 : INF;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x; v = d[i]; if (!v) continue;
      if (x > 0 && d[i - 1] + 3 < v) v = d[i - 1] + 3;
      if (y > 0) {
        if (d[i - w] + 3 < v) v = d[i - w] + 3;
        if (x > 0 && d[i - w - 1] + 4 < v) v = d[i - w - 1] + 4;
        if (x < w - 1 && d[i - w + 1] + 4 < v) v = d[i - w + 1] + 4;
      }
      d[i] = v;
    }
    for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) {
      i = y * w + x; v = d[i]; if (!v) continue;
      if (x < w - 1 && d[i + 1] + 3 < v) v = d[i + 1] + 3;
      if (y < h - 1) {
        if (d[i + w] + 3 < v) v = d[i + w] + 3;
        if (x < w - 1 && d[i + w + 1] + 4 < v) v = d[i + w + 1] + 4;
        if (x > 0 && d[i + w - 1] + 4 < v) v = d[i + w - 1] + 4;
      }
      d[i] = v;
    }
    var out = new Float32Array(w * h);
    for (i = 0; i < out.length; i++) out[i] = d[i] >= INF ? 999 : d[i] / 3;
    return out;
  }

  /* ---------- couleur : sRGB -> CIE Lab ---------- */
  var SRGB = new Float32Array(256);
  (function () { for (var i = 0; i < 256; i++) { var c = i / 255; SRGB[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); } })();
  function labF(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
  function rgb2lab(r, g, b) {
    var R = SRGB[r | 0], G = SRGB[g | 0], B = SRGB[b | 0];
    var fx = labF((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047);
    var fy = labF(0.2126729 * R + 0.7151522 * G + 0.0721750 * B);
    var fz = labF((0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function toLab(data, n, L, A, B) {
    for (var i = 0; i < n; i++) {
      var R = SRGB[data[i * 4]], G = SRGB[data[i * 4 + 1]], Bl = SRGB[data[i * 4 + 2]];
      var fx = labF((0.4124564 * R + 0.3575761 * G + 0.1804375 * Bl) / 0.95047);
      var fy = labF(0.2126729 * R + 0.7151522 * G + 0.0721750 * Bl);
      var fz = labF((0.0193339 * R + 0.1191920 * G + 0.9503041 * Bl) / 1.08883);
      L[i] = 116 * fy - 16; A[i] = 500 * (fx - fy); B[i] = 200 * (fy - fz);
    }
  }

  // Lissage qui respecte les bords : chaque pixel est moyenné avec les voisins de couleur proche (5x5).
  // Efface le bruit de compression JPEG dans les aplats sans flouter les contours des routes.
  function denoise(L, A, B, w, h, T) {
    var n = w * h, oL = new Float32Array(L), oA = new Float32Array(A), oB = new Float32Array(B), x, y, dx, dy, i, j;
    for (y = 2; y < h - 2; y++) for (x = 2; x < w - 2; x++) {
      i = y * w + x; var l0 = L[i], a0 = A[i], b0 = B[i], sl = 0, sa = 0, sb = 0, c = 0;
      for (dy = -2; dy <= 2; dy++) {
        j = i + dy * w - 2;
        for (dx = -2; dx <= 2; dx++, j++) {
          var dl = L[j] - l0, da = A[j] - a0, db = B[j] - b0;
          if ((dl < 0 ? -dl : dl) + (da < 0 ? -da : da) + (db < 0 ? -db : db) <= T) { sl += L[j]; sa += A[j]; sb += B[j]; c++; }
        }
      }
      oL[i] = sl / c; oA[i] = sa / c; oB[i] = sb / c;
    }
    L.set(oL); A.set(oA); B.set(oB);
  }

  /* ---------- cadrage ---------- */
  // Rectangle 3:2 (en pixels de la source) qui remplit le cadre `crop` (fractions 0..1 de la source).
  function coverRect(sw, sh, crop, ratio) {
    ratio = ratio || AW / AH;
    var x = 0, y = 0, w = sw, h = sh;
    if (crop) { x = crop.x * sw; y = crop.y * sh; w = crop.w * sw; h = crop.h * sh; }
    if (w / h > ratio) { var nw = h * ratio; x += (w - nw) / 2; w = nw; }
    else { var nh = w / ratio; y += (h - nh) / 2; h = nh; }
    return { x: x, y: y, w: w, h: h };
  }
  // Réduit par moitiés successives (évite le crénelage des routes fines sur les grandes captures).
  function renderFrame(src, eff, mk, tw, th) {
    var cur = src, cx = eff.x, cy = eff.y, cw = eff.w, ch = eff.h, t, tx;
    while (cw > tw * 2.01) {
      var nw = Math.max(tw, Math.round(cw / 2)), nh = Math.max(th, Math.round(ch / 2));
      t = mk(nw, nh); tx = t.getContext('2d'); tx.imageSmoothingEnabled = true; tx.imageSmoothingQuality = 'high';
      tx.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh); cur = t; cx = 0; cy = 0; cw = nw; ch = nh;
    }
    var fin = mk(tw, th), fx = fin.getContext('2d');
    fx.imageSmoothingEnabled = true; fx.imageSmoothingQuality = 'high';
    fx.fillStyle = '#f5f5f5'; fx.fillRect(0, 0, tw, th);
    fx.drawImage(cur, cx, cy, cw, ch, 0, 0, tw, th);
    return fx.getImageData(0, 0, tw, th).data;
  }

  /* ---------- 0. interface autour de la carte : panneau latéral, barres, bandeau ---------- */
  // Profil de « blanc pur » le long d'un axe ; renvoie la taille (en lignes) de la bande d'interface au bord.
  function edgeStrip(p, len, minSize, maxSize, win) {
    var cum = new Float64Array(len + 1), j;
    for (j = 0; j < len; j++) cum[j + 1] = cum[j] + p[j];
    function mean(a, b) { return b > a ? (cum[b] - cum[a]) / (b - a) : 0; }
    // début de bande : doit être majoritairement blanc
    if (mean(0, Math.min(len, win)) < 0.5) return 0;
    for (j = minSize; j <= maxSize && j + win <= len; j++) {
      var after = mean(j, j + win), before = mean(Math.max(0, j - win), j);
      if (after < 0.36 && before - after >= 0.18 && mean(0, j) >= 0.5) {
        // la bande ne doit pas avoir de « trou » de carte en son sein
        var hole = false;
        for (var q = 0; q + win <= j; q += win) if (mean(q, q + win) < 0.28) { hole = true; break; }
        if (!hole) return j;
      }
    }
    return 0;
  }

  function detectChrome(src, mk) {
    mk = mk || defaultCanvas;
    var sz = sizeOf(src), sw = sz[0], sh = sz[1];
    var k = Math.min(1, 640 / Math.max(sw, sh)), dw = Math.max(8, Math.round(sw * k)), dh = Math.max(8, Math.round(sh * k));
    var c = mk(dw, dh), x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, dw, dh);
    var d = x.getImageData(0, 0, dw, dh).data, col = new Float32Array(dw), row = new Float32Array(dh), i, X, Y;
    for (Y = 0; Y < dh; Y++) for (X = 0; X < dw; X++) {
      i = (Y * dw + X) * 4;
      if (d[i] >= 253 && d[i + 1] >= 253 && d[i + 2] >= 253) { col[X]++; row[Y]++; }
    }
    for (X = 0; X < dw; X++) col[X] /= dh;
    for (Y = 0; Y < dh; Y++) row[Y] /= dw;
    function rev(a) { var o = new Float32Array(a.length); for (var q = 0; q < a.length; q++) o[q] = a[a.length - 1 - q]; return o; }
    var wX = Math.max(5, Math.round(dw * 0.012)), wY = Math.max(5, Math.round(dh * 0.014));
    var left = edgeStrip(col, dw, Math.round(dw * 0.1), Math.round(dw * 0.55), wX);
    var right = edgeStrip(rev(col), dw, Math.round(dw * 0.1), Math.round(dw * 0.55), wX);
    var top = edgeStrip(row, dh, Math.round(dh * 0.035), Math.round(dh * 0.5), wY);
    var bottom = edgeStrip(rev(row), dh, Math.round(dh * 0.035), Math.round(dh * 0.5), wY);
    var notes = [];
    var padX = Math.round(dw * 0.012), padY = Math.round(dh * 0.012);   // ombre portée du panneau
    var l = left ? left + padX : 0, r = right ? right + padX : 0, t = top ? top + padY : 0, b = bottom ? bottom + padY : 0;
    if (left) notes.push('panneau latéral'); if (right) notes.push('panneau à droite');
    if (top) notes.push('bandeau en haut'); if (bottom) notes.push('feuille en bas');
    // bandeau « Données cartographiques © » des captures Google : marge de sécurité en bas
    if (!bottom && sw >= 900) { b = Math.round(dh * 0.03); notes.push('mentions légales'); }
    var rw = dw - l - r, rh = dh - t - b;
    if (rw < dw * 0.35 || rh < dh * 0.35 || (!left && !right && !top && !bottom && !notes.length)) return { rect: null, notes: [], strips: { left: 0, right: 0, top: 0, bottom: 0 } };
    var rect = { x: l / dw, y: t / dh, w: rw / dw, h: rh / dh };
    var found = !!(left || right || top || bottom);
    return { rect: rect, notes: notes, found: found, strips: { left: l / dw, right: r / dw, top: t / dh, bottom: b / dh } };
  }

  /* ---------- 1. palette de couleurs plates (modes) ---------- */
  var NL = 101, NA = 96, NB = 96, OA = 48, OB = 48, SZ = NL * NA * NB;

  function boxAxis(src, dst, axis) {
    var strides = [NA * NB, NB, 1], dims = [NL, NA, NB], st = strides[axis], dim = dims[axis], i, j, k, idx, c;
    for (i = 0; i < NL; i++) for (j = 0; j < NA; j++) for (k = 0; k < NB; k++) {
      idx = (i * NA + j) * NB + k; c = axis === 0 ? i : axis === 1 ? j : k;
      var s = src[idx];
      if (c > 0) s += src[idx - st];
      if (c < dim - 1) s += src[idx + st];
      dst[idx] = s;
    }
  }

  function findModes(L, A, B, flat, n) {
    var hist = new Float32Array(SZ), i, nFlat = 0;
    for (i = 0; i < n; i++) {
      if (!flat[i]) continue; nFlat++;
      var li = Math.max(0, Math.min(NL - 1, Math.round(L[i]))), ai = Math.max(0, Math.min(NA - 1, Math.round(A[i] / 2) + OA)), bi = Math.max(0, Math.min(NB - 1, Math.round(B[i] / 2) + OB));   // teinte par pas de 2 (couvre ±96)
      hist[(li * NA + ai) * NB + bi]++;
    }
    if (nFlat < 200) return { modes: [], nFlat: nFlat, mad: 0 };
    var s1 = new Float32Array(SZ), s2 = new Float32Array(SZ), s3 = new Float32Array(SZ);
    s1.set(hist); boxAxis(s1, s2, 1); boxAxis(s2, s3, 2);   // pas de lissage sur la clarté : un fond et une route à 2 points d'écart restent distincts
    var minS = Math.max(24, nFlat * 0.0012), peaks = [], idx, p, q, nb, ok, ii, jj, kk, di, dj, dk, ni, nj, nk, nidx;
    for (ii = 0; ii < NL; ii++) for (jj = 0; jj < NA; jj++) for (kk = 0; kk < NB; kk++) {
      idx = (ii * NA + jj) * NB + kk;
      if (s3[idx] < minS) continue;       // le sommet lissé peut tomber entre deux bacs occupés
      ok = true;
      for (di = -1; di <= 1 && ok; di++) for (dj = -1; dj <= 1 && ok; dj++) for (dk = -1; dk <= 1; dk++) {
        if (!di && !dj && !dk) continue;
        ni = ii + di; nj = jj + dj; nk = kk + dk;
        if (ni < 0 || nj < 0 || nk < 0 || ni >= NL || nj >= NA || nk >= NB) continue;
        nidx = (ni * NA + nj) * NB + nk;
        // à somme lissée égale, le bac réellement occupé l'emporte (une couleur exacte donne 27 bacs de même somme)
        if (s3[nidx] > s3[idx] || (s3[nidx] === s3[idx] && (hist[nidx] > hist[idx] || (hist[nidx] === hist[idx] && nidx < idx)))) { ok = false; break; }
      }
      if (ok) peaks.push({ L: ii, a: (jj - OA) * 2, b: (kk - OB) * 2, s: s3[idx], bl: ii, ba: jj, bb: kk });
    }
    peaks.sort(function (a, b) { return b.s - a.s; });
    var kept = [];
    for (p = 0; p < peaks.length && kept.length < 18; p++) {
      var pk = peaks[p], near = false;
      for (q = 0; q < kept.length; q++) {
        var dL = pk.L - kept[q].L, da = pk.a - kept[q].a, db = pk.b - kept[q].b;
        if (dL * dL + da * da + db * db < 1.7 * 1.7) { near = true; break; }
      }
      if (!near) kept.push(pk);
    }
    // affine chaque pic : moyenne des pixels plats les plus proches
    var m = kept.length, sum = new Float64Array(m * 4), madSum = 0, madN = 0, it;
    // 1) position exacte de chaque sommet : moyenne des pixels plats de son bac (±1 en teinte)
    for (i = 0; i < n; i++) {
      if (!flat[i]) continue;
      var li2 = Math.max(0, Math.min(NL - 1, Math.round(L[i]))), ai2 = Math.max(0, Math.min(NA - 1, Math.round(A[i] / 2) + OA)), bi2 = Math.max(0, Math.min(NB - 1, Math.round(B[i] / 2) + OB));
      for (q = 0; q < m; q++) {
        var pk2 = kept[q];
        if (pk2.bl === li2 && Math.abs(pk2.ba - ai2) <= 1 && Math.abs(pk2.bb - bi2) <= 1) { sum[q * 4] += L[i]; sum[q * 4 + 1] += A[i]; sum[q * 4 + 2] += B[i]; sum[q * 4 + 3]++; break; }
      }
    }
    for (q = 0; q < m; q++) if (sum[q * 4 + 3] > 0) { kept[q].L = sum[q * 4] / sum[q * 4 + 3]; kept[q].a = sum[q * 4 + 1] / sum[q * 4 + 3]; kept[q].b = sum[q * 4 + 2] / sum[q * 4 + 3]; }
    // 2) deux tours de k-moyennes serrées (rayon 2,6) pour recaler sur la couleur réelle
    for (it = 0; it < 2; it++) {
      var rad2 = 2.6 * 2.6;
      sum.fill(0); madSum = 0; madN = 0;
      for (i = 0; i < n; i++) {
        if (!flat[i]) continue;
        var bd = rad2, bm = -1;
        for (q = 0; q < m; q++) {
          var e0 = L[i] - kept[q].L, e1 = A[i] - kept[q].a, e2 = B[i] - kept[q].b, e = e0 * e0 + e1 * e1 + e2 * e2;
          if (e < bd) { bd = e; bm = q; }
        }
        if (bm >= 0) { sum[bm * 4] += L[i]; sum[bm * 4 + 1] += A[i]; sum[bm * 4 + 2] += B[i]; sum[bm * 4 + 3]++; }
      }
      if (it === 0) for (q = 0; q < m; q++) if (sum[q * 4 + 3] > 0) { kept[q].L = sum[q * 4] / sum[q * 4 + 3]; kept[q].a = sum[q * 4 + 1] / sum[q * 4 + 3]; kept[q].b = sum[q * 4 + 2] / sum[q * 4 + 3]; }
    }
    var modes = [];
    for (q = 0; q < m; q++) {
      var c = sum[q * 4 + 3];
      if (c < Math.max(30, n * 0.0012)) continue;
      var mo = { L: sum[q * 4] / c, a: sum[q * 4 + 1] / c, b: sum[q * 4 + 2] / c, flatN: c };
      mo.C = Math.sqrt(mo.a * mo.a + mo.b * mo.b);
      mo.h = (Math.atan2(mo.b, mo.a) * 180 / Math.PI + 360) % 360;
      modes.push(mo);
    }
    modes.sort(function (a, b) { return b.flatN - a.flatN; });
    // bruit réel : écart moyen des pixels plats à la couleur affinée de leur mode
    madSum = 0; madN = 0;
    for (i = 0; i < n; i += 3) {
      if (!flat[i]) continue;
      var bd2 = 2.6 * 2.6;
      for (q = 0; q < modes.length; q++) {
        var f0 = L[i] - modes[q].L, f1 = A[i] - modes[q].a, f2 = B[i] - modes[q].b, ee = f0 * f0 + f1 * f1 + f2 * f2;
        if (ee < bd2) bd2 = ee;
      }
      if (bd2 < 2.6 * 2.6) { madSum += Math.sqrt(bd2); madN++; }
    }
    return { modes: modes, nFlat: nFlat, mad: madN ? madSum / madN : 0 };
  }

  /* ---------- composantes connexes d'une carte d'étiquettes ---------- */
  function components(lab, w, h, minArea) {
    var n = w * h, seen = new Uint8Array(n), stack = new Int32Array(n), list = [], i;
    for (i = 0; i < n; i++) {
      if (seen[i] || lab[i] === 255) continue;
      var k = lab[i], sp = 0, area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      stack[sp++] = i; seen[i] = 1;
      while (sp) {
        var p = stack[--sp], x = p % w, y = (p / w) | 0, q; area++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && !seen[q = p - 1] && lab[q] === k) { seen[q] = 1; stack[sp++] = q; }
        if (x < w - 1 && !seen[q = p + 1] && lab[q] === k) { seen[q] = 1; stack[sp++] = q; }
        if (y > 0 && !seen[q = p - w] && lab[q] === k) { seen[q] = 1; stack[sp++] = q; }
        if (y < h - 1 && !seen[q = p + w] && lab[q] === k) { seen[q] = 1; stack[sp++] = q; }
      }
      if (area >= minArea) list.push({ k: k, area: area, x0: x0, y0: y0, x1: x1, y1: y1, seed: i });
    }
    return list;
  }

  /* ---------- 2. rôle de chaque couleur ---------- */
  // Renvoie une classe par mode : 0 fond, 1 route, 3 bâtiment, 4 parc, 5 eau, 9 « trait » (ignoré)
  function assignRoles(modes, st, hyp) {
    var k = modes.length, role = new Uint8Array(k), i, landL = 90, big = 0, ref = null;
    for (i = 0; i < k; i++) if (st[i].frac > big && modes[i].C < 14) { big = st[i].frac; landL = modes[i].L; ref = modes[i]; }
    if (!ref) ref = modes[0];
    var dark = landL < 45, neutral = [];
    for (i = 0; i < k; i++) {
      var m = modes[i], s = st[i], C = m.C, h = m.h;
      if (s.tmed <= 0.8 && s.frac < 0.03 && !(C >= 12 && m.L >= 70)) { role[i] = 9; continue; }   // liseré, contour : ignoré (une route fine et colorée n'est pas un liseré)
      if (dark) {
        // carte sombre : tout est teinté de bleu, on compare donc au fond (couleur dominante)
        var dC = C - ref.C, dA = m.a - ref.a;
        if (m.L > ref.L + 28 && C < 14) { role[i] = 9; continue; }                       // texte, boutons blancs
        if (h >= 235 && h <= 305 && dC >= 3 && m.L <= ref.L + 2) { role[i] = 5; continue; }
        if (dA <= -4 && m.L >= ref.L - 12) { role[i] = 4; continue; }
        if (C >= 12 && m.L >= 30 && h >= 10 && h < 105) { role[i] = !(s.tmed > 14 && s.fill >= 0.4) ? 1 : 3; continue; }
        if (C >= 22 && s.frac < 0.02) { role[i] = 9; continue; }
        neutral.push(i); continue;
      }
      var water = h >= 185 && h <= 295;
      var green = h >= 105 && h < 185;
      var thinShape = !(s.tmed > 14 && s.fill >= 0.4);                                        // une zone teintée est massive et compacte ; une route est une bande
      if (C >= 12 && m.L >= 55 && h >= 10 && h < 125 && !(h >= 105 && !thinShape)) {          // jaune, orange, rose, jaune-vert : route (fine) ou zone teintée
        role[i] = thinShape ? 1 : 3;
      }
      else if (C >= 6 && water) role[i] = 5;
      else if (C >= 5 && green) role[i] = 4;
      else if (C >= 22 || (C >= 12 && m.L < 55)) { role[i] = s.frac < 0.02 ? 9 : 3; }       // icônes, épingles
      else neutral.push(i);
    }
    if (!neutral.length) return role;
    neutral.sort(function (a, b) { return modes[b].L - modes[a].L; });
    var cand = neutral.filter(function (j) { return st[j].frac >= 0.004; });
    if (!cand.length) { neutral.forEach(function (j) { role[j] = 0; }); return role; }
    var roadSet = [], landIdx = -1;
    if (hyp === 'dark-roads') {
      // routes plus sombres que le fond : traits fins et sombres
      var lm = -1, la = 0; cand.forEach(function (j) { if (st[j].frac > la) { la = st[j].frac; lm = j; } });
      landIdx = lm;
      cand.forEach(function (j) { if (j !== lm && modes[j].L <= modes[lm].L - 7 && st[j].tmed <= 7) roadSet.push(j); });
    } else {
      // la couleur de route = le groupe le plus clair, relié de proche en proche (écart < 1,5 entre voisines)
      var edge = modes[cand[0]].L; roadSet.push(cand[0]);
      for (var ci = 1; ci < cand.length; ci++) { if (edge - modes[cand[ci]].L < 1.5) { roadSet.push(cand[ci]); edge = modes[cand[ci]].L; } else break; }
      var la2 = 0; cand.forEach(function (j) { if (roadSet.indexOf(j) < 0 && st[j].frac > la2) { la2 = st[j].frac; landIdx = j; } });
    }
    neutral.forEach(function (j) {
      if (roadSet.indexOf(j) >= 0) role[j] = 1;
      else if (landIdx < 0) role[j] = 0;
      else if (j === landIdx) role[j] = 0;
      else role[j] = modes[j].L < modes[landIdx].L - 2.5 ? 3 : 0;
    });
    if (hyp === 'dark-roads' && landIdx < 0) neutral.forEach(function (j) { role[j] = 0; });
    return role;
  }

  /* ---------- 3. nettoyage de la carte de classes ---------- */
  // Réduit d'un facteur 2 : un bloc 2x2 contenant au moins 2 pixels de route devient route (les routes fines survivent).
  function downClass(cls, w, h) {
    var W = w >> 1, H = h >> 1, out = new Uint8Array(W * H), cnt = new Uint8Array(6), x, y, i0, q, bi, bc;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i0 = (2 * y) * w + 2 * x;
      cnt[0] = cnt[1] = cnt[2] = cnt[3] = cnt[4] = cnt[5] = 0;
      cnt[cls[i0]]++; cnt[cls[i0 + 1]]++; cnt[cls[i0 + w]]++; cnt[cls[i0 + w + 1]]++;
      if (cnt[1] >= 2) { out[y * W + x] = 1; continue; }
      bi = cls[i0]; bc = cnt[bi];
      for (q = 0; q < 6; q++) if (q !== 1 && cnt[q] > bc) { bc = cnt[q]; bi = q; }
      out[y * W + x] = bi;
    }
    return out;
  }

  function fillUnknown(cls, w, h, UNK) {
    var i, x, y, pass;
    for (pass = 0; pass < 3; pass++) {
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        i = y * w + x; if (cls[i] !== UNK) continue;
        if (x > 0 && cls[i - 1] !== UNK) cls[i] = cls[i - 1]; else if (y > 0 && cls[i - w] !== UNK) cls[i] = cls[i - w];
      }
      for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) {
        i = y * w + x; if (cls[i] !== UNK) continue;
        if (x < w - 1 && cls[i + 1] !== UNK) cls[i] = cls[i + 1]; else if (y < h - 1 && cls[i + w] !== UNK) cls[i] = cls[i + w];
      }
    }
    for (i = 0; i < cls.length; i++) if (cls[i] === UNK) cls[i] = 0;
  }

  function modeFilter(cls, w, h, rad) {
    var out = new Uint8Array(w * h), cnt = new Float32Array(6);
    var wt = [1, 1.2, 1.2, 1, 1, 1];
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      cnt[0] = cnt[1] = cnt[2] = cnt[3] = cnt[4] = cnt[5] = 0;
      var y0 = Math.max(0, y - rad), y1 = Math.min(h - 1, y + rad), x0 = Math.max(0, x - rad), x1 = Math.min(w - 1, x + rad);
      for (var yy = y0; yy <= y1; yy++) { var row = yy * w; for (var xx = x0; xx <= x1; xx++) cnt[cls[row + xx]]++; }
      var bi = cls[y * w + x], bc = cnt[bi] * wt[bi];
      for (var q = 0; q < 6; q++) if (cnt[q] * wt[q] > bc) { bc = cnt[q] * wt[q]; bi = q; }
      out[y * w + x] = bi;
    }
    return out;
  }

  // Petites taches isolées (icônes, halos de libellés) : elles prennent la classe voisine.
  function despeckle(cls, w, h) {
    var n = w * h, seen = new Uint8Array(n), stack = new Int32Array(n), comps = [], maxRoad = 0;
    for (var i = 0; i < n; i++) {
      var k = cls[i];
      if (!k || seen[i]) continue;
      var sp = 0, list = [], nbc = [0, 0, 0, 0, 0, 0];
      stack[sp++] = i; seen[i] = 1;
      while (sp) {
        var p = stack[--sp]; list.push(p);
        var x = p % w, y = (p / w) | 0, q;
        if (x > 0) { q = p - 1; if (cls[q] === k) { if (!seen[q]) { seen[q] = 1; stack[sp++] = q; } } else nbc[cls[q]]++; }
        if (x < w - 1) { q = p + 1; if (cls[q] === k) { if (!seen[q]) { seen[q] = 1; stack[sp++] = q; } } else nbc[cls[q]]++; }
        if (y > 0) { q = p - w; if (cls[q] === k) { if (!seen[q]) { seen[q] = 1; stack[sp++] = q; } } else nbc[cls[q]]++; }
        if (y < h - 1) { q = p + w; if (cls[q] === k) { if (!seen[q]) { seen[q] = 1; stack[sp++] = q; } } else nbc[cls[q]]++; }
      }
      comps.push({ k: k, list: list, nbc: nbc });
      if (k === 1 && list.length > maxRoad) maxRoad = list.length;
    }
    var lim = { 1: Math.max(140, maxRoad * 0.03), 3: 30, 4: 120, 5: 220 };
    comps.forEach(function (cmp) {
      if (cmp.list.length >= lim[cmp.k]) return;
      var best = 0, bc = -1;
      for (var c = 0; c < 6; c++) if (cmp.nbc[c] > bc) { bc = cmp.nbc[c]; best = c; }
      for (var j = 0; j < cmp.list.length; j++) cls[cmp.list[j]] = best;
    });
    return cls;
  }

  // Une « rivière » très fine et très longue est en réalité un réseau de routes mal reconnu.
  function fixThinWater(cls, w, h) {
    var n = w * h, wm = new Uint8Array(n), i;
    for (i = 0; i < n; i++) wm[i] = cls[i] === 5 ? 1 : 0;
    var inv = new Uint8Array(n); for (i = 0; i < n; i++) inv[i] = wm[i] ? 0 : 1;
    var din = dt(inv, w, h), seen = new Uint8Array(n), stack = new Int32Array(n);
    for (i = 0; i < n; i++) {
      if (!wm[i] || seen[i]) continue;
      var sp = 0, list = [], maxD = 0;
      stack[sp++] = i; seen[i] = 1;
      while (sp) {
        var p = stack[--sp]; list.push(p); if (din[p] > maxD) maxD = din[p];
        var x = p % w, y = (p / w) | 0, q;
        if (x > 0 && wm[q = p - 1] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
        if (x < w - 1 && wm[q = p + 1] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
        if (y > 0 && wm[q = p - w] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
        if (y < h - 1 && wm[q = p + w] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
      }
      if (maxD < 6 && list.length > 8 * Math.PI * maxD * maxD + 40) for (var k = 0; k < list.length; k++) cls[list[k]] = 1;
    }
    return cls;
  }

  /* ---------- 4. éléments d'interface restés dans le cadre ---------- */
  // Blocs de « route » beaucoup plus épais qu'une vraie route et bien rectangulaires :
  // barre de recherche, boutons de zoom, panneau latéral ou bandeau resté dans l'image.
  function removeChromeBlobs(cls, w, h, info) {
    var n = w * h, road = new Uint8Array(n), inv = new Uint8Array(n), i, x, y, nRoad = 0;
    for (i = 0; i < n; i++) if (cls[i] === 1) { road[i] = 1; nRoad++; } else inv[i] = 1;
    if (nRoad < 200) return 0;
    var din = dt(inv, w, h);
    // épaisseur typique du réseau : médiane de la demi-largeur sur les crêtes (maxima locaux)
    var hist = new Uint32Array(80), tot = 0;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      i = y * w + x; var d = din[i];
      if (d < 1 || !road[i]) continue;
      if (d >= din[i - 1] && d >= din[i + 1] && d >= din[i - w] && d >= din[i + w]) { hist[Math.min(79, Math.round(d))]++; tot++; }
    }
    var acc = 0, wmed = 3;
    for (i = 0; i < 80; i++) { acc += hist[i]; if (acc >= tot * 0.25) { wmed = Math.max(2, i); break; } }   // 25e centile : les routes fines dominent
    var t0 = Math.max(6, Math.round(wmed * 1.7));
    var core = new Uint8Array(n), any = false;
    for (i = 0; i < n; i++) if (road[i] && din[i] >= t0) { core[i] = 1; any = true; }
    if (!any) return 0;
    var comps = components(core, w, h, 12), kill = new Uint8Array(n), nKill = 0, eps = 0.003;
    comps.forEach(function (c) {
      if (c.k !== 1) return;
      var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, fill = c.area / (bw * bh);
      var tl = c.x0 <= eps * w, tt = c.y0 <= eps * h, tr = c.x1 >= w - 1 - eps * w, tb = c.y1 >= h - 1 - eps * h;
      var touches = (tl ? 1 : 0) + (tt ? 1 : 0) + (tr ? 1 : 0) + (tb ? 1 : 0);
      var corner = (tl && tt) || (tt && tr) || (tr && tb) || (tb && tl);
      var panel = (touches >= 3 && fill > 0.55) || (corner && touches === 2 && bw > 0.12 * w && bh > 0.12 * h && fill > 0.7);
      // zones où l'interface de cartographie pose ses boutons (coins et bords)
      var zone = ((c.x1 < 0.36 * w && c.y1 < 0.2 * h) || (c.x0 > 0.88 * w && c.y0 > 0.5 * h) || (c.x1 < 0.14 * w && c.y0 > 0.55 * h) || (c.x0 > 0.88 * w && c.y1 < 0.3 * h)) && fill > 0.6 && c.area >= 30;
      if (panel || zone) { kill[c.seed] = 1; nKill++; }
    });
    if (!nKill) return 0;
    // on retire les pixels de route proches des cœurs retenus
    var sel = new Uint8Array(n), sc = components(core, w, h, 12);
    var stack = new Int32Array(n);
    sc.forEach(function (c) {
      if (c.k !== 1 || !kill[c.seed]) return;
      var sp = 0; stack[sp++] = c.seed; sel[c.seed] = 1;
      while (sp) {
        var p = stack[--sp], px = p % w, py = (p / w) | 0, q;
        if (px > 0 && core[q = p - 1] && !sel[q]) { sel[q] = 1; stack[sp++] = q; }
        if (px < w - 1 && core[q = p + 1] && !sel[q]) { sel[q] = 1; stack[sp++] = q; }
        if (py > 0 && core[q = p - w] && !sel[q]) { sel[q] = 1; stack[sp++] = q; }
        if (py < h - 1 && core[q = p + w] && !sel[q]) { sel[q] = 1; stack[sp++] = q; }
      }
    });
    var dsel = dt(sel, w, h), removed = 0;
    for (i = 0; i < n; i++) if (road[i] && dsel[i] <= t0 + 1.5) { cls[i] = 0; removed++; }
    if (info) { info.t0 = t0; info.wmed = wmed; }
    return removed;
  }

  /* ---------- reconnaissance complète ---------- */
  // data : RGBA (w x h). Renvoie { cls, quality, modes, ... }
  // sc : facteur de sur-échantillonnage de l'analyse (1 ou 2). À 2, la palette et le classement se font sur 1500x1000
  // (les routes fines gardent un cœur de couleur franche), puis la carte est ramenée à 750x500.
  function classify(data, w, h, opts, sc) {
    opts = opts || {}; sc = sc || 1;
    var n = w * h, i, k;
    var L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
    toLab(data, n, L, A, B);
    denoise(L, A, B, w, h, 2.6);
    // pixels « plats » : voisinage presque uniforme (ni bord ni texte ni compression)
    var flat = new Uint8Array(n), nFlatAll = 0, x, y;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      i = y * w + x;
      var l0 = L[i], a0 = A[i], b0 = B[i], ok = true, nb = [i - 1, i + 1, i - w, i + w];
      for (k = 0; k < 4; k++) { var j = nb[k]; if (Math.abs(L[j] - l0) + Math.abs(A[j] - a0) + Math.abs(B[j] - b0) > 4.2) { ok = false; break; } }
      if (ok) { flat[i] = 1; nFlatAll++; }
    }
    var fm = findModes(L, A, B, flat, n), modes = fm.modes;
    var issues = [], q = { issues: issues, flatPct: nFlatAll / n }, topCover = 0;
    for (k = 0; k < Math.min(3, modes.length); k++) topCover += modes[k].flatN / n;
    q.topCover = topCover;
    if (!modes.length || nFlatAll / n < 0.3 || topCover < 0.5) {
      issues.push('notmap'); q.score = 0.05;
      return { cls: new Uint8Array(n), quality: q, modes: modes, hyp: 'none', info: {} };
    }
    // carte d'étiquettes : mode le plus proche (tolérance 4.5), sinon inconnu
    var tolv = Math.max(2.4, Math.min(4.6, 2.2 + 3.5 * fm.mad)), lab = new Uint8Array(n), m = modes.length, tol2 = tolv * tolv, nUnk = 0;
    q.noise = fm.mad; q.tol = tolv;
    for (i = 0; i < n; i++) {
      var bd = tol2, bm = 255;
      for (k = 0; k < m; k++) {
        var e0 = L[i] - modes[k].L, e1 = A[i] - modes[k].a, e2 = B[i] - modes[k].b, e = e0 * e0 + e1 * e1 + e2 * e2;
        if (e < bd) { bd = e; bm = k; }
      }
      lab[i] = bm; if (bm === 255) nUnk++;
    }
    q.unknownPct = nUnk / n;
    // épaisseur de chaque couleur (distance au bord de sa zone)
    var feat = new Uint8Array(n);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x; var lb = lab[i];
      if ((x > 0 && lab[i - 1] !== lb) || (x < w - 1 && lab[i + 1] !== lb) || (y > 0 && lab[i - w] !== lb) || (y < h - 1 && lab[i + w] !== lb)) feat[i] = 1;
    }
    var dth = dt(feat, w, h), st = [], th = [];
    for (k = 0; k < m; k++) { st.push({ frac: 0, tmed: 0, aspect: 1, fill: 0 }); th.push(new Uint32Array(64)); }
    for (i = 0; i < n; i++) { var lk = lab[i]; if (lk === 255) continue; st[lk].frac++; th[lk][Math.min(63, Math.round(dth[i]))]++; }
    var comps = components(lab, w, h, 60 * sc * sc);
    for (k = 0; k < m; k++) {
      var cnt = st[k].frac, acc = 0, med = 0;
      for (i = 0; i < 64; i++) { acc += th[k][i]; if (acc >= cnt * 0.5) { med = i; break; } }
      st[k].tmed = med / sc; st[k].n = cnt; st[k].frac = cnt / n;
    }
    comps.forEach(function (c) {
      var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, asp = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
      if (c.area > (st[c.k].best || 0)) { st[c.k].best = c.area; st[c.k].aspect = asp; st[c.k].fill = c.area / (bw * bh); }
    });
    // rôle de chaque couleur ; on essaie une 2e hypothèse si la première donne un résultat absurde
    var hyp = 'light-roads', role = assignRoles(modes, st, hyp);
    function roadFrac(r) { var s = 0; for (var j = 0; j < m; j++) if (r[j] === 1) s += st[j].frac; return s; }
    var rf = roadFrac(role);
    if (rf < 0.015 || rf > 0.5) {
      var role2 = assignRoles(modes, st, 'dark-roads'), rf2 = roadFrac(role2);
      if (rf2 >= 0.015 && rf2 <= 0.5) { role = role2; rf = rf2; hyp = 'dark-roads'; }
    }
    q.roadModes = rf;
    // classe de chaque pixel
    var cls = new Uint8Array(n), UNK = 255;
    for (i = 0; i < n; i++) { var lb2 = lab[i]; cls[i] = lb2 === 255 ? UNK : (role[lb2] === 9 ? UNK : role[lb2]); }
    // pipette : couleurs désignées à la main par l'utilisateur (priment sur l'automatique)
    var pal = opts.palette, samples = [], key, CLSID = { land: 0, road: 1, building: 3, park: 4, water: 5 };
    if (pal) for (key in pal) if (CLSID[key] != null && pal[key] && pal[key].length) pal[key].forEach(function (c) { var lc = rgb2lab(c[0], c[1], c[2]); samples.push({ id: CLSID[key], L: lc[0], a: lc[1], b: lc[2] }); });
    if (samples.length) {
      samples.forEach(function (sm) {
        var dm = 40;
        samples.forEach(function (t) { if (t.id !== sm.id) { var dd = Math.sqrt(Math.pow(sm.L - t.L, 2) + Math.pow(sm.a - t.a, 2) + Math.pow(sm.b - t.b, 2)); if (dd < dm) dm = dd; } });
        for (var j = 0; j < m; j++) if (role[j] !== 9 && role[j] !== sm.id) { var dd2 = Math.sqrt(Math.pow(sm.L - modes[j].L, 2) + Math.pow(sm.a - modes[j].a, 2) + Math.pow(sm.b - modes[j].b, 2)); if (dd2 < dm) dm = dd2; }
        sm.rad2 = Math.pow(Math.max(3.5, Math.min(16, dm * 0.5)), 2);
      });
      for (i = 0; i < n; i++) {
        var bd2 = 1e9, bid = -1;
        for (k = 0; k < samples.length; k++) {
          var s = samples[k], d0 = L[i] - s.L, d1 = A[i] - s.a, d2 = B[i] - s.b, dd3 = d0 * d0 + d1 * d1 + d2 * d2;
          if (dd3 < s.rad2 && dd3 < bd2) { bd2 = dd3; bid = s.id; }
        }
        if (bid >= 0) cls[i] = bid;
      }
    }
    fillUnknown(cls, w, h, UNK);
    if (sc > 1) { cls = downClass(cls, w, h); w = w / sc; h = h / sc; n = w * h; }
    cls = fixThinWater(despeckle(modeFilter(cls, w, h, 2), w, h), w, h);
    var info = {};
    var removed = opts.keepChrome ? 0 : removeChromeBlobs(cls, w, h, info);
    if (removed) { q.chromeRemoved = removed / n; issues.push('chrome'); cls = despeckle(cls, w, h); }

    // bilan de qualité
    var cnt2 = [0, 0, 0, 0, 0, 0];
    for (i = 0; i < n; i++) cnt2[cls[i]]++;
    q.roadPct = cnt2[1] / n; q.waterPct = cnt2[5] / n; q.parkPct = cnt2[4] / n;
    var rc = components((function () { var r = new Uint8Array(n); for (var j = 0; j < n; j++) r[j] = cls[j] === 1 ? 1 : 255; return r; })(), w, h, 1), tot = 0, big = 0;
    rc.forEach(function (c) { tot += c.area; if (c.area > big) big = c.area; });
    q.netShare = tot ? big / tot : 0;
    var score = 1;
    if (q.roadPct < 0.02) { issues.push('noroad'); score -= 0.55; }
    else if (q.roadPct < 0.04) score -= 0.15;
    if (q.roadPct > 0.45) { issues.push('toomuchroad'); score -= 0.5; }
    if (q.waterPct > 0.45) { issues.push('toomuchwater'); score -= 0.4; }
    else if (q.waterPct > 0.12 && q.waterPct > 2 * q.roadPct) { issues.push('riverroads'); score -= 0.4; }
    if (q.netShare < 0.4 && q.roadPct >= 0.02) { issues.push('fragmented'); score -= 0.2; }
    if (q.unknownPct > 0.35) { score -= 0.15; }
    if (hyp === 'dark-roads') issues.push('darkroads');
    q.score = Math.max(0, Math.min(1, score));
    return { cls: cls, quality: q, modes: modes, roles: role, hyp: hyp, info: info };
  }

  // Recadre/réduit la source puis reconnaît. opts.crop : fractions de la source ; opts.autoCrop : repère l'interface.
  function run(src, opts) {
    opts = opts || {};
    var mk = opts.createCanvas || defaultCanvas, sz = sizeOf(src), crop = opts.crop || null, det = null;
    if (!crop && opts.autoCrop) { det = detectChrome(src, mk); if (det.rect) crop = det.rect; }
    var eff = coverRect(sz[0], sz[1], crop);
    var sc = (opts.hires === false || eff.w < 1100) ? 1 : 2;
    var data = renderFrame(src, eff, mk, AW * sc, AH * sc);
    var res = classify(data, AW * sc, AH * sc, opts, sc);
    res.frame = eff; res.crop = det ? det.notes : null; res.detect = det; res.scale = sc;
    return res;
  }

  root.Recog = { AW: AW, AH: AH, run: run, classify: classify, detectChrome: detectChrome, coverRect: coverRect, renderFrame: renderFrame, dt: dt, modeFilter: modeFilter, despeckle: despeckle, fixThinWater: fixThinWater, rgb2lab: rgb2lab };
})(typeof window !== 'undefined' ? window : globalThis);
