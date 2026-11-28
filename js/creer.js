/* ============================================================
   creer.js — Import de la capture, recadrage, correction, génération du tapis
   ------------------------------------------------------------
   fullC      : capture entière (réduite à 2600 px max), jamais déformée
   cropRect   : zone gardée, en fractions de fullC (null = l'image entière, centrée en 3:2)
   srcCanvas  : la zone gardée en 1500×1000 (affichage + pipette)
   overrides  : retouches au pinceau (AW×AH, valeur = classe + 1)
   ============================================================ */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var W = 1500, H = 1000, AW = MatGen.AW, AH = MatGen.AH, MAXSIDE = 2600, RATIO = 3 / 2;

  var origC = $('#origC'), matC = $('#matC'), compare = $('#compare'), slider = $('#slider');
  var clsC = $('#clsC'), palette = {}, pickKey = null, lastCls = null;
  var fullC = document.createElement('canvas');
  var srcCanvas = document.createElement('canvas');
  var cropRect = null, autoInfo = null, screenHint = '';
  var overrides = new Uint8Array(AW * AH), undoStack = [];
  var gen = 0, cache = null;                       // cache de la reconnaissance, valable tant que gen ne change pas
  var label = 'Exemple', isSample = true, busy = false, pending = false, pendQuick = true, debounce = null;
  clsC.width = AW; clsC.height = AH;

  function invalidate() { gen++; cache = null; }
  function hasOverrides() { for (var i = 0; i < overrides.length; i++) if (overrides[i]) return true; return false; }

  /* ---------- Options taille / matière / fabrication ---------- */
  function buildOpts(host, data, key, name) {
    host.innerHTML = '';
    Object.keys(data).forEach(function (k) {
      var d = data[k], id = name + '_' + k, w = document.createElement('div');
      w.className = 'opt';
      var price = name === 'mat' ? (d.price ? '+ ' + MR.euro(d.price) : 'Inclus') : name === 'origin' ? '' : MR.euro(d.price);
      w.innerHTML = '<input type="radio" name="' + name + '" id="' + id + '" value="' + k + '"' + (MR.state[key] === k ? ' checked' : '') + '>' +
        '<label for="' + id + '"><span><b>' + d.label + '</b><small>' + d.sub + '</small></span><span class="p">' + price + '</span></label>';
      w.querySelector('input').addEventListener('change', function () {
        MR.state[key] = k; MR.save();
        if (key === 'origin') buildOpts($('#sizes'), MR.SIZES, 'size', 'size');      // les prix des formats changent avec la fabrication
        refresh();
      });
      host.appendChild(w);
    });
  }
  function refresh() {
    var s = MR.SIZES[MR.state.size], m = MR.MATS[MR.state.mat];
    $('#sumSize').textContent = 'Tapis ' + s.label; $('#sumSizeP').textContent = MR.euro(s.price);
    $('#sumMat').textContent = m.label; $('#sumMatP').textContent = m.price ? MR.euro(m.price) : 'Inclus';
    $('#sumOrigin').textContent = MR.ORIGINS[MR.state.origin].label;
    var ex = MR.extrasTotal(); $('#sumExtraRow').hidden = !ex; $('#sumExtraP').textContent = MR.euro(ex);
    $('#total').textContent = MR.euro(MR.total());
  }
  buildOpts($('#sizes'), MR.SIZES, 'size', 'size');
  buildOpts($('#mats'), MR.MATS, 'mat', 'mat');
  buildOpts($('#origins'), MR.ORIGINS, 'origin', 'origin');
  refresh();

  /* ---------- Curseurs de style ---------- */
  var words = ['Aucun', 'Très peu', 'Peu', 'Un peu moins', 'Normal', 'Un peu plus', 'Beaucoup', 'Énormément', 'Maximum'];
  function sliderLabel(v) { return words[Math.round(v * 4)]; }
  ['houses', 'trees'].forEach(function (k) {
    var el = $('#' + k), out = $('#' + k + 'Out');
    el.value = MR.state[k]; out.textContent = sliderLabel(+el.value);
    el.addEventListener('input', function () {
      MR.state[k] = +el.value; out.textContent = sliderLabel(+el.value); MR.save();
      clearTimeout(debounce); debounce = setTimeout(function () { run(true); }, 350);
    });
  });
  $('#reroll').addEventListener('click', function () { MR.state.seed = (MR.state.seed % 9999) + 1; MR.save(); run(true); });

  /* ---------- Comparateur ---------- */
  function setPos(v) { compare.style.setProperty('--pos', v + '%'); slider.value = v; }
  slider.addEventListener('input', function () { stopReveal(); setPos(slider.value); });
  var revealTok = 0;
  function stopReveal() { revealTok++; }
  function reveal() {
    var tok = ++revealTok;
    if (MR.reduced()) { setPos(50); return; }
    var s = performance.now();
    (function f(now) {
      if (tok !== revealTok) return;                    // une autre action a repris la main sur le curseur
      var t = Math.min(1, (now - s) / 1300), e = 1 - Math.pow(1 - t, 3);
      setPos(100 - 50 * e);
      if (t < 1) requestAnimationFrame(f);
    })(s);
  }

  /* ---------- Image source : capture entière + zone gardée ---------- */
  function loadInto(im, sw, sh) {
    var k = Math.min(1, MAXSIDE / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    fullC.width = w; fullC.height = h;
    var c = fullC.getContext('2d');
    c.imageSmoothingQuality = 'high'; c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, w, h);   // PNG transparents : fond blanc
    c.drawImage(im, 0, 0, w, h);
  }
  function frame() {
    var eff = Recog.coverRect(fullC.width, fullC.height, cropRect);
    srcCanvas.width = W; srcCanvas.height = H;
    var c = srcCanvas.getContext('2d');
    c.imageSmoothingQuality = 'high'; c.fillStyle = '#F5F5F5'; c.fillRect(0, 0, W, H);
    c.drawImage(fullC, eff.x, eff.y, eff.w, eff.h, 0, 0, W, H);
    origC.width = W; origC.height = H;
    origC.getContext('2d').drawImage(srcCanvas, 0, 0);
  }
  function clearStrokes() { overrides.fill(0); undoStack = []; syncBrushBtns(); }

  function setStatus(html) { $('#status').innerHTML = html; }
  function esc(s) { return MR.esc ? MR.esc(s) : String(s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); }
  var PK_DEFAULT = { road: '#FFFFFF', park: '#CBE8C8', water: '#AADAFF', building: '#E9E6E0', land: '#F5F5F5' };
  function resetPalette() {
    palette = {};
    document.querySelectorAll('#pick .pk').forEach(function (b) { b.querySelector('i').style.background = PK_DEFAULT[b.dataset.k]; });
    if (pickKey) setPick(pickKey);
  }
  function fileStatus() {
    setStatus('<i style="background:var(--ok)"></i><span>' + esc(label) + '</span><button class="lnk" id="backSample" type="button">Revoir l\'exemple</button>');
    $('#backSample').addEventListener('click', useSample);
  }
  // ligne d'information sous l'aperçu : interface retirée automatiquement, ou conseil de recadrage
  function toolsNote() {
    var n = $('#toolsNote'), cb = $('#cropBtn');
    cb.classList.remove('hot');
    if (autoInfo) {
      n.innerHTML = 'Interface retirée automatiquement (' + esc(autoInfo.notes.filter(function (t) { return t !== 'mentions légales'; }).join(', ')) + '). <button type="button" class="lnk" id="undoAuto">Annuler</button>';
      $('#undoAuto').addEventListener('click', function () {
        cropRect = null; autoInfo = null; screenHint = ''; invalidate(); clearStrokes(); frame(); toolsNote(); run(false);
      });
    } else if (screenHint) {
      n.textContent = screenHint; cb.classList.add('hot');
    } else n.textContent = '';
  }

  function useSample() {
    Sample.draw(fullC, W, H);
    cropRect = null; autoInfo = null; screenHint = ''; invalidate(); clearStrokes(); frame(); toolsNote();
    label = 'Exemple'; isSample = true; resetPalette();
    setStatus('<i></i><span>Exemple affiché. Importez votre propre capture pour la remplacer.</span>');
    run(false);
  }
  function useFile(file) {
    if (!file || !/^image\//.test(file.type)) {
      setStatus('<i style="background:var(--danger)"></i><span style="color:var(--danger)">Ce fichier n\'est pas une image. Importez un PNG ou un JPG.</span>'); return;
    }
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      var nw = im.naturalWidth, nh = im.naturalHeight;
      loadInto(im, nw, nh); URL.revokeObjectURL(url);
      label = file.name || 'Capture collée'; isSample = false; resetPalette(); clearStrokes(); invalidate();
      var det = null;
      try { det = MatGen.detectFrame(fullC); } catch (e) { console.warn('détection de l\'interface', e); }
      cropRect = det && det.rect ? det.rect : null;
      autoInfo = det && det.found ? det : null;
      screenHint = '';
      if (!autoInfo) {
        var r = nw / nh;
        if (nw >= 1500 && r >= 1.55 && r <= 1.85) screenHint = 'Capture d\'écran entière ? Recadrez sur la carte pour de meilleurs résultats.';
        else if (nh / nw > 1.25) screenHint = 'Capture en hauteur : seule une bande en 3:2 est utilisée. Recadrez pour choisir laquelle.';
      }
      frame(); fileStatus(); toolsNote();
      run(false);
    };
    im.onerror = function () { URL.revokeObjectURL(url); setStatus('<i style="background:var(--danger)"></i><span style="color:var(--danger)">Impossible de lire cette image.</span>'); };
    im.src = url;
  }

  var drop = $('#drop'), file = $('#file');
  drop.addEventListener('click', function () { file.click(); });
  file.addEventListener('change', function () { useFile(file.files[0]); file.value = ''; });
  ['dragenter', 'dragover'].forEach(function (e) { drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (e) { drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (ev) { useFile(ev.dataTransfer.files[0]); });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files[0]) useFile(e.dataTransfer.files[0]); });
  window.addEventListener('paste', function (e) {
    var items = (e.clipboardData || {}).items || [];
    for (var i = 0; i < items.length; i++) if (items[i].type.indexOf('image') === 0) { useFile(items[i].getAsFile()); break; }
  });

  /* ---------- Recadrage manuel ---------- */
  var dlg = $('#cropDlg'), cropC = $('#cropC'), cropEl = $('#cropRect'), dlgFull = null, dlgRotated = false, cr = null;   // cr : {x, y, w} en pixels de dlgFull, hauteur = w / RATIO
  function cropMinW() { return Math.max(40, Math.min(dlgFull.width, dlgFull.height * RATIO) * 0.12); }
  function cropMaxW() { return Math.min(dlgFull.width, dlgFull.height * RATIO); }
  function rectFromFrac(f) { var e = Recog.coverRect(dlgFull.width, dlgFull.height, f); return { x: e.x, y: e.y, w: e.w }; }
  function drawCrop() {
    var k = Math.min(1, 1400 / dlgFull.width);
    cropC.width = Math.round(dlgFull.width * k); cropC.height = Math.round(dlgFull.height * k);
    var c = cropC.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(dlgFull, 0, 0, cropC.width, cropC.height);
  }
  function layoutCrop() {
    var k = cropC.clientWidth / dlgFull.width;
    cropEl.style.left = (cr.x * k) + 'px'; cropEl.style.top = (cr.y * k) + 'px';
    cropEl.style.width = (cr.w * k) + 'px'; cropEl.style.height = (cr.w / RATIO * k) + 'px';
  }
  function clampCrop() {
    cr.w = Math.max(cropMinW(), Math.min(cropMaxW(), cr.w));
    cr.x = Math.max(0, Math.min(dlgFull.width - cr.w, cr.x));
    cr.y = Math.max(0, Math.min(dlgFull.height - cr.w / RATIO, cr.y));
  }
  function cropNote(t) { $('#cropNote').textContent = t || ''; }
  function openCrop() {
    dlgFull = document.createElement('canvas'); dlgFull.width = fullC.width; dlgFull.height = fullC.height;
    dlgFull.getContext('2d').drawImage(fullC, 0, 0); dlgRotated = false;
    drawCrop();
    cr = rectFromFrac(cropRect);
    cropNote('');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    requestAnimationFrame(function () { layoutCrop(); cropEl.focus({ preventScroll: true }); });
  }
  function closeCrop() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
  window.addEventListener('resize', function () { if (dlg.open && cr) layoutCrop(); });

  var drag = null;
  function imgPoint(e) {
    var b = cropC.getBoundingClientRect(), k = dlgFull.width / b.width;
    return { x: (e.clientX - b.left) * k, y: (e.clientY - b.top) * k };
  }
  cropEl.addEventListener('pointerdown', function (e) {
    var h = e.target.dataset && e.target.dataset.h, p = imgPoint(e);
    e.preventDefault(); cropEl.setPointerCapture(e.pointerId);
    if (h) {
      var sx = h.charAt(1) === 'r' ? 1 : -1, sy = h.charAt(0) === 'b' ? 1 : -1, hgt = cr.w / RATIO;
      drag = { type: 'size', sx: sx, sy: sy, ax: sx > 0 ? cr.x : cr.x + cr.w, ay: sy > 0 ? cr.y : cr.y + hgt };
    } else drag = { type: 'move', px: p.x, py: p.y, x0: cr.x, y0: cr.y };
  });
  cropEl.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var p = imgPoint(e);
    if (drag.type === 'move') { cr.x = drag.x0 + p.x - drag.px; cr.y = drag.y0 + p.y - drag.py; }
    else {
      var availX = drag.sx > 0 ? dlgFull.width - drag.ax : drag.ax, availY = drag.sy > 0 ? dlgFull.height - drag.ay : drag.ay;
      var w = Math.max(drag.sx * (p.x - drag.ax), drag.sy * (p.y - drag.ay) * RATIO);
      w = Math.max(cropMinW(), Math.min(w, availX, availY * RATIO));
      cr.w = w; cr.x = drag.sx > 0 ? drag.ax : drag.ax - w; cr.y = drag.sy > 0 ? drag.ay : drag.ay - w / RATIO;
    }
    clampCrop(); layoutCrop();
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) { cropEl.addEventListener(t, function () { drag = null; }); });
  cropEl.addEventListener('keydown', function (e) {
    var st = Math.max(2, dlgFull.width * 0.01), used = true;
    if (e.key === 'ArrowLeft') cr.x -= st; else if (e.key === 'ArrowRight') cr.x += st;
    else if (e.key === 'ArrowUp') cr.y -= st; else if (e.key === 'ArrowDown') cr.y += st;
    else if (e.key === '+' || e.key === '=') { cr.w += st * 2; } else if (e.key === '-') { cr.w -= st * 2; }
    else used = false;
    if (used) { e.preventDefault(); clampCrop(); layoutCrop(); }
  });

  $('#cropAuto').addEventListener('click', function () {
    var det = null;
    try { det = MatGen.detectFrame(dlgFull); } catch (e) { console.warn(e); }
    if (det && det.found) { cr = rectFromFrac(det.rect); cropNote('Interface repérée : ' + det.notes.join(', ') + '. Ajustez le cadre si besoin.'); }
    else { cr = rectFromFrac(det && det.rect ? det.rect : null); cropNote('Aucun panneau ni menu évident repéré. Placez le cadre à la main sur la carte.'); }
    clampCrop(); layoutCrop();
  });
  $('#cropFull').addEventListener('click', function () { cr = rectFromFrac(null); cropNote(''); clampCrop(); layoutCrop(); });
  $('#cropRot').addEventListener('click', function () {
    var t = document.createElement('canvas'); t.width = dlgFull.height; t.height = dlgFull.width;
    var c = t.getContext('2d'); c.translate(t.width, 0); c.rotate(Math.PI / 2); c.drawImage(dlgFull, 0, 0);
    dlgFull = t; dlgRotated = true; drawCrop(); cr = rectFromFrac(null); cropNote(''); clampCrop(); layoutCrop();
  });
  $('#cropCancel').addEventListener('click', closeCrop);
  $('#cropOk').addEventListener('click', function () {
    if (dlgFull.width !== fullC.width || dlgFull.height !== fullC.height || dlgRotated) {
      fullC.width = dlgFull.width; fullC.height = dlgFull.height; fullC.getContext('2d').drawImage(dlgFull, 0, 0);
    }
    cropRect = { x: cr.x / dlgFull.width, y: cr.y / dlgFull.height, w: cr.w / dlgFull.width, h: (cr.w / RATIO) / dlgFull.height };
    autoInfo = null; screenHint = '';
    closeCrop(); invalidate(); clearStrokes(); frame(); toolsNote(); run(false);
  });
  $('#cropBtn').addEventListener('click', openCrop);

  /* ---------- Pipette : corriger les couleurs reconnues ---------- */
  function paintCls() {
    if (!lastCls || brush.down) return;
    clsC.width = lastCls.width; clsC.height = lastCls.height;
    clsC.getContext('2d').drawImage(lastCls, 0, 0);
  }
  var pickBtns = document.querySelectorAll('#pick .pk');
  function setPick(k) {
    var wasOn = !!pickKey;
    pickKey = (pickKey === k) ? null : k;
    pickBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.k === pickKey ? 'true' : 'false'); });
    compare.classList.toggle('picking', !!pickKey);
    if (pickKey) {
      if (brushOn) closeBrush(true);
      compare.classList.remove('show-cls'); $('#viewCls').textContent = 'Voir ce que le générateur a compris';
      stopReveal(); setPos(100);
    } else if (wasOn) reveal();
  }
  pickBtns.forEach(function (b) { b.addEventListener('click', function () { setPick(b.dataset.k); }); });
  compare.addEventListener('click', function (e) {
    if (!pickKey || busy) return;
    var rect = compare.getBoundingClientRect();
    var fx = Math.round((e.clientX - rect.left) / rect.width * W), fy = Math.round((e.clientY - rect.top) / rect.height * H);
    var d = srcCanvas.getContext('2d').getImageData(Math.max(0, fx - 1), Math.max(0, fy - 1), 3, 3).data, r = 0, g = 0, b = 0, m = d.length / 4;
    for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    var col = [Math.round(r / m), Math.round(g / m), Math.round(b / m)];
    (palette[pickKey] = palette[pickKey] || []).push(col);
    if (palette[pickKey].length > 8) palette[pickKey].shift();
    var sw = document.querySelector('#pick .pk[data-k="' + pickKey + '"] i');
    if (sw) sw.style.background = 'rgb(' + col.join(',') + ')';
    invalidate();
    clearTimeout(debounce); debounce = setTimeout(function () { run(true); }, 250);
  });
  $('#viewCls').addEventListener('click', function () {
    var on = compare.classList.toggle('show-cls');
    this.textContent = on ? 'Revenir au tapis' : 'Voir ce que le générateur a compris';
    if (on) { paintCls(); if (pickKey) setPick(pickKey); if (brushOn) closeBrush(true); }
  });
  $('#resetPal').addEventListener('click', function () { resetPalette(); invalidate(); run(true); });

  /* ---------- Pinceau : peindre à la main ce que la reconnaissance a raté ---------- */
  var CLS_RGB = { 0: [243, 239, 226], 1: [75, 85, 99], 3: [236, 168, 64], 4: [96, 184, 78], 5: [47, 141, 224] };
  var brush = { cls: 1, size: 12, down: false, last: null }, brushOn = false, brushRun = null;
  var bcur = document.createElement('div'); bcur.className = 'bcur'; compare.appendChild(bcur);
  function syncBrushBtns() {
    $('#brushUndo').disabled = !undoStack.length;
    $('#brushClear').disabled = !hasOverrides();
  }
  function sizeCursor() { var d = brush.size / AW * compare.clientWidth; bcur.style.width = d + 'px'; bcur.style.height = d + 'px'; }
  function painting() { return brushOn; }
  function openBrush() {
    if (pickKey) setPick(pickKey);
    brushOn = true; $('#brushbar').hidden = false; $('#brushBtn').setAttribute('aria-pressed', 'true');
    compare.classList.remove('show-cls'); $('#viewCls').textContent = 'Voir ce que le générateur a compris';
    compare.classList.add('painting'); stopReveal(); setPos(100); paintCls(); sizeCursor(); syncBrushBtns();
  }
  function closeBrush(silent) {
    brushOn = false; $('#brushbar').hidden = true; $('#brushBtn').setAttribute('aria-pressed', 'false');
    compare.classList.remove('painting'); bcur.classList.remove('on');
    if (!silent) reveal();
  }
  $('#brushBtn').addEventListener('click', function () { brushOn ? closeBrush() : openBrush(); });
  $('#brushDone').addEventListener('click', function () { closeBrush(); });
  document.querySelectorAll('#brushPick .pk').forEach(function (b) {
    b.addEventListener('click', function () {
      brush.cls = +b.dataset.c;
      document.querySelectorAll('#brushPick .pk').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    });
  });
  $('#brushSize').addEventListener('input', function () { brush.size = +this.value; $('#brushSizeOut').textContent = this.value; sizeCursor(); });

  function toAW(e) {
    var r = compare.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * AW, y: (e.clientY - r.top) / r.height * AH, px: e.clientX - r.left, py: e.clientY - r.top };
  }
  function stamp(x, y) {
    var rad = brush.size / 2, v = brush.cls + 1, r2 = rad * rad;
    var x0 = Math.max(0, Math.floor(x - rad)), x1 = Math.min(AW - 1, Math.ceil(x + rad)), y0 = Math.max(0, Math.floor(y - rad)), y1 = Math.min(AH - 1, Math.ceil(y + rad));
    for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
      var dx = xx + 0.5 - x, dy = yy + 0.5 - y;
      if (dx * dx + dy * dy <= r2) overrides[yy * AW + xx] = v;
    }
  }
  function strokeTo(p) {
    var a = brush.last || p, dist = Math.hypot(p.x - a.x, p.y - a.y), steps = Math.max(1, Math.ceil(dist / Math.max(1, brush.size / 3)));
    for (var i = 1; i <= steps; i++) stamp(a.x + (p.x - a.x) * i / steps, a.y + (p.y - a.y) * i / steps);
    // aperçu immédiat sur la vue « classes »
    var c = clsC.getContext('2d'), col = CLS_RGB[brush.cls];
    c.save(); c.strokeStyle = c.fillStyle = 'rgb(' + col.join(',') + ')'; c.lineCap = 'round'; c.lineWidth = brush.size;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(p.x + 0.01, p.y); c.stroke(); c.restore();
    brush.last = p;
  }
  compare.addEventListener('pointerdown', function (e) {
    if (!brushOn || e.button > 0) return;
    e.preventDefault();
    if (clsC.width !== AW || clsC.height !== AH) { clsC.width = AW; clsC.height = AH; }
    compare.setPointerCapture(e.pointerId);
    undoStack.push(overrides.slice()); if (undoStack.length > 20) undoStack.shift();
    brush.down = true; brush.last = null;
    var p = toAW(e); strokeTo(p);
    bcur.style.left = p.px + 'px'; bcur.style.top = p.py + 'px'; bcur.classList.add('on');
  });
  compare.addEventListener('pointermove', function (e) {
    if (!brushOn) return;
    var p = toAW(e);
    bcur.style.left = p.px + 'px'; bcur.style.top = p.py + 'px'; bcur.classList.add('on');
    if (brush.down) strokeTo(p);
  });
  function endStroke() {
    if (!brush.down) return;
    brush.down = false; brush.last = null; syncBrushBtns();
    clearTimeout(brushRun); brushRun = setTimeout(function () { run(true); }, 140);
  }
  compare.addEventListener('pointerup', endStroke);
  compare.addEventListener('pointercancel', endStroke);
  compare.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !brush.down) bcur.classList.remove('on'); });
  $('#brushUndo').addEventListener('click', function () {
    if (!undoStack.length) return;
    overrides.set(undoStack.pop()); syncBrushBtns(); run(true);
  });
  $('#brushClear').addEventListener('click', function () {
    if (!hasOverrides()) return;
    undoStack.push(overrides.slice()); overrides.fill(0); syncBrushBtns(); run(true);
  });

  /* ---------- Génération ---------- */
  function setBusy(on, soft) {
    var b = $('#busy');
    b.classList.toggle('on', on); b.classList.toggle('soft', !!soft);
    ['#go3d', '#order'].forEach(function (s) { $(s).classList.toggle('disabled', on); });
  }
  function setProgress(p, txt) {
    $('#barI').style.width = (p * 100) + '%';
    $('#bcar').style.left = (p * 100) + '%';
    $('#busyTxt').textContent = txt;
  }

  async function run(quick) {
    if (busy) { pending = true; pendQuick = pendQuick && !!quick; return; }
    busy = true; pending = false; pendQuick = true;
    var myGen = gen, rec = cache && cache.gen === myGen ? cache.rec : undefined;
    setBusy(true, quick); setProgress(0.02, rec ? 'Mise à jour du tapis' : 'Lecture de la carte');
    if (!quick) { stopReveal(); setPos(100); }
    var res, ov = hasOverrides() ? overrides.slice() : null;
    try {
      res = await MatGen.generate(fullC, {
        seed: MR.state.seed, houses: MR.state.houses, trees: MR.state.trees,
        palette: palette, crop: cropRect, recog: rec, overrides: ov, onProgress: setProgress
      });
    } catch (err) {
      console.error(err); busy = false; setBusy(false);
      setStatus('<i style="background:var(--danger)"></i><span style="color:var(--danger)">La génération a échoué. Essayez une autre image.</span>'); return;
    }
    if (myGen !== gen && pending) { busy = false; return run(pendQuick); }     // l'image a changé entre-temps : on ne montre pas un résultat périmé
    if (!rec && myGen === gen) cache = { gen: myGen, rec: res.recog };
    matC.width = res.canvas.width; matC.height = res.canvas.height;
    matC.getContext('2d').drawImage(res.canvas, 0, 0);
    lastCls = res.classCanvas; paintCls();
    await MR.sleep(quick ? 60 : 350);
    setBusy(false); busy = false;
    if (!painting() && !pickKey) reveal();
    showStats(res);

    // mémorise pour les pages suivantes (3D et paiement)
    var thumb = document.createElement('canvas'); thumb.width = 900; thumb.height = 600;
    thumb.getContext('2d').drawImage(srcCanvas, 0, 0, 900, 600);
    // carte des classes finale (retouches comprises) : la 3D peut ainsi changer le nombre de maisons et d'arbres sans tout relire
    var fcls = new Uint8Array(res.recog.cls);
    if (ov) for (var ci = 0; ci < fcls.length; ci++) if (ov[ci]) fcls[ci] = ov[ci] - 1;
    var packed = MR.packCls(fcls);
    var ok = MR.setMat(res.canvas.toDataURL('image/jpeg', 0.86), thumb.toDataURL('image/jpeg', 0.78), res.paths, isSample, packed);
    if (!ok) ok = MR.setMat(res.canvas.toDataURL('image/jpeg', 0.7), thumb.toDataURL('image/jpeg', 0.6), res.paths, isSample, packed);
    if (!ok) MR.setMat(res.canvas.toDataURL('image/jpeg', 0.7), null, res.paths, isSample);
    if (pending) { var q = pendQuick; pending = false; pendQuick = true; run(q); }
  }

  /* ---------- Messages d'aide selon la qualité de lecture ---------- */
  var ACT = {
    crop: '<button type="button" class="btn btn-ghost" data-act="crop">Recadrer sur la carte</button>',
    brush: '<button type="button" class="btn btn-ghost" data-act="brush">Retoucher au pinceau</button>',
    pipette: '<button type="button" class="btn btn-ghost" data-act="pipette">Corriger les couleurs</button>',
    sample: '<button type="button" class="btn btn-ghost" data-act="sample">Voir l\'exemple</button>'
  };
  function diagnose(res) {
    var st = res.stats, q = res.quality || { issues: [] }, is = q.issues || [], has = function (k) { return is.indexOf(k) >= 0; };
    if (hasOverrides()) {                                    // les retouches priment : on ne juge plus que le résultat final
      if (st.roadPct < 0.015) return { kind: 'warn', html: '<b>Presque aucune route.</b> Peignez les routes avec le pinceau « Route ».', acts: [] };
      return null;
    }
    if (has('notmap')) return { kind: 'bad', html: '<b>Ce n\'est pas un plan.</b> L\'image ressemble à une vue satellite, à une photo ou à une carte trop chargée. Dans Google Maps, ouvrez « Calques » puis « Par défaut » (vue plan) et refaites la capture.', acts: ['sample'] };
    if (has('noroad')) return { kind: 'warn', html: '<b>Presque aucune route trouvée.</b> Vérifiez que la capture montre le plan sans barre d\'outils, ou peignez les routes à la main.', acts: ['crop', 'brush'] };
    if (has('toomuchroad')) return { kind: 'warn', html: '<b>Trop de routes détectées.</b> Un fond coloré ou des éléments d\'interface ont sans doute été pris pour des routes. Recadrez sur la carte ou gommez au pinceau.', acts: ['crop', 'brush'] };
    if (has('riverroads') || has('toomuchwater')) return { kind: 'warn', html: '<b>Beaucoup d\'eau détectée.</b> Sauf s\'il y a un lac ou la mer, des routes ou des zones claires ont été prises pour de l\'eau. Corrigez au pinceau ou avec la pipette.', acts: ['brush', 'pipette'] };
    if (has('fragmented')) return { kind: 'warn', html: '<b>Le réseau de routes est morcelé.</b> Des routes sont coupées ou manquantes : rejoignez-les au pinceau, ou prenez une capture plus zoomée.', acts: ['brush'] };
    var inf = [];
    if (has('chrome')) inf.push('Boutons et barres de recherche de la carte effacés automatiquement.');
    if (has('darkroads')) inf.push('Carte sombre reconnue : vérifiez que les routes sont bien celles de votre capture.');
    return inf.length ? { kind: 'info', html: inf.join(' '), acts: [] } : null;
  }
  function showStats(res) {
    var st = res.stats;
    MR.countUp($('#stRoad'), Math.round(st.roadPct * 100), 800);
    MR.countUp($('#stHouses'), st.houses, 800);
    MR.countUp($('#stTrees'), st.trees, 900);
    MR.countUp($('#stPads'), st.pads.length, 700);
    var al = $('#alert'), d = diagnose(res);
    if (!d) { al.hidden = true; al.className = 'alert'; al.innerHTML = ''; return; }
    al.hidden = false; al.className = 'alert' + (d.kind === 'info' ? ' info' : d.kind === 'bad' ? ' bad' : '');
    al.innerHTML = d.html + (d.acts.length ? '<div class="acts">' + d.acts.map(function (a) { return ACT[a]; }).join('') + '</div>' : '');
  }
  $('#alert').addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-act]'); if (!a) return;
    var k = a.dataset.act;
    if (k === 'crop') openCrop(); else if (k === 'brush') { openBrush(); compare.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else if (k === 'pipette') { var f = $('#fix'); f.open = true; f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else if (k === 'sample') useSample();
  });

  /* ---------- Démarrage : reprend la dernière capture ou l'exemple ---------- */
  var saved = MR.getMat();
  if (saved.img && saved.orig && !saved.isSample) {
    var o = new Image();
    o.onload = function () {
      loadInto(o, o.naturalWidth, o.naturalHeight); cropRect = null; invalidate(); frame();
      label = 'Votre dernière capture'; isSample = false;
      fileStatus(); toolsNote();
      run(false);
    };
    o.onerror = useSample;
    o.src = saved.orig;
  } else useSample();
})();
