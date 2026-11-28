/* ============================================================
   common.js — Code partagé par toutes les pages
   (tarifs, mémoire entre les pages, en-tête, pied de page, animations)
   ============================================================ */
(function () {
  'use strict';
  var MR = window.MR = window.MR || {};

  /* ---------- Catalogue (prix du dossier de projet) ---------- */
  MR.SIZES = {
    a: { label: '120 × 80 cm', w: 1.2, h: 0.8, sub: 'Idéal pour une chambre' },
    b: { label: '150 × 100 cm', w: 1.5, h: 1.0, sub: 'Le plus choisi' },
    c: { label: '180 × 120 cm', w: 1.8, h: 1.2, sub: 'Pour une salle de jeux' }
  };
  // Deux filières d'approvisionnement étudiées : prix de vente par format
  MR.ORIGINS = {
    cn: { label: 'Fournisseur chinois', sub: 'Prix le plus bas, fabriqué en Chine' },
    fr: { label: 'Made in France', sub: 'Fabrication locale, circuit court' }
  };
  MR.PRICES = {
    cn: { a: 49, b: 79, c: 89 },
    fr: { a: 79.99, b: 99.99, c: 109.99 }
  };
  // le prix d'un format dépend de la filière choisie (MR.state.origin)
  Object.keys(MR.SIZES).forEach(function (k) {
    Object.defineProperty(MR.SIZES[k], 'price', { enumerable: true, get: function () { return MR.PRICES[MR.state.origin][k]; } });
  });
  MR.MATS = {
    tissu: { label: 'Tissu doux', price: 0, sub: 'Toucher doux, nettoyage à la main' },
    mousse: { label: 'Mousse lavable antidérapante', price: 10, sub: 'Essuyable, tient bien au sol' }
  };
  // Produits dérivés (dossier de projet, §4)
  MR.EXTRAS = {
    mug: { label: 'Tasse personnalisée', price: 15, sub: 'Votre quartier et vos véhicules' },
    card: { label: 'Carte postale illustrée', price: 5, sub: 'La carte stylisée de votre rue' },
    tee: { label: 'Tee-shirt personnalisé', price: 25, sub: 'Le plan coloré de votre quartier' }
  };

  /* ---------- Mémoire entre les pages (navigateur) ---------- */
  var K = { state: 'minirue.state', mat: 'minirue.mat', orig: 'minirue.orig', paths: 'minirue.paths', isSample: 'minirue.isSample', sample: 'minirue.sample', samplePaths: 'minirue.samplePaths', cls: 'minirue.cls', sampleCls: 'minirue.sampleCls' };
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  MR.state = { size: 'b', mat: 'tissu', origin: 'cn', houses: 1, trees: 1, seed: 1, extras: { mug: 0, card: 0, tee: 0 } };
  try { Object.assign(MR.state, JSON.parse(get(K.state) || '{}')); } catch (e) {}
  if (!MR.SIZES[MR.state.size]) MR.state.size = 'b';
  if (!MR.MATS[MR.state.mat]) MR.state.mat = 'tissu';
  if (!MR.ORIGINS[MR.state.origin]) MR.state.origin = 'cn';
  (function () {                                            // quantités de produits dérivés : entiers de 0 à 9
    var ex = {}, src = (MR.state.extras && typeof MR.state.extras === 'object') ? MR.state.extras : {};
    Object.keys(MR.EXTRAS).forEach(function (k) { var q = Math.round(+src[k]); ex[k] = q >= 0 && q <= 9 ? q : 0; });
    MR.state.extras = ex;
  })();
  MR.save = function () { set(K.state, JSON.stringify(MR.state)); };
  MR.round2 = function (n) { return Math.round(n * 100) / 100; };
  MR.extrasTotal = function () {
    return MR.round2(Object.keys(MR.EXTRAS).reduce(function (t, k) { return t + MR.EXTRAS[k].price * (MR.state.extras[k] || 0); }, 0));
  };
  MR.matTotal = function () { return MR.round2(MR.SIZES[MR.state.size].price + MR.MATS[MR.state.mat].price); };
  MR.total = function () { return MR.round2(MR.matTotal() + MR.extrasTotal()); };
  // 79,99 € ; 49 € (virgule française, deux décimales seulement si besoin)
  MR.euro = function (n) { n = MR.round2(n); return (n % 1 === 0 ? String(n) : n.toFixed(2).replace('.', ',')) + ' \u20AC'; };

  /* Carte des classes (route, parc, eau...) compressée : permet de régénérer le tapis sans refaire la reconnaissance */
  MR.packCls = function (u8) {
    var out = [], i = 0, n = u8.length;
    while (i < n) { var v = u8[i], j = i + 1; while (j < n && u8[j] === v) j++; out.push(v + (j - i).toString(36)); i = j; }
    return out.join(',');
  };
  MR.unpackCls = function (str, n) {
    if (!str) return null;
    var u8 = new Uint8Array(n), pos = 0, parts = str.split(',');
    for (var k = 0; k < parts.length; k++) {
      var v = +parts[k].charAt(0), len = parseInt(parts[k].slice(1), 36);
      if (!(len > 0) || pos + len > n || v > 9) return null;
      u8.fill(v, pos, pos + len); pos += len;
    }
    return pos === n ? u8 : null;
  };
  MR.getCls = function () { return MR.unpackCls(get(K.cls), 750 * 500); };

  MR.getMat = function () {
    var p = null; try { p = JSON.parse(get(K.paths) || 'null'); } catch (e) {}
    return { img: get(K.mat), orig: get(K.orig), paths: p, isSample: get(K.isSample) === '1' };
  };
  MR.setMat = function (img, orig, paths, isSample, cls) {
    var ok = set(K.mat, img);
    if (orig) set(K.orig, orig);
    if (cls) set(K.cls, cls);
    set(K.paths, JSON.stringify(paths || []));
    set(K.isSample, isSample ? '1' : '0');
    return ok;
  };

  /* Tapis d'exemple (généré une seule fois puis mémorisé) */
  MR.sampleMat = function (onProgress) {
    var img = get(K.sample), p = null;
    try { p = JSON.parse(get(K.samplePaths) || 'null'); } catch (e) {}
    if (img && p) return Promise.resolve({ img: img, paths: p, cls: get(K.sampleCls) });
    var c = document.createElement('canvas'); Sample.draw(c, 1500, 1000);
    return MatGen.generate(c, { seed: 3, onProgress: onProgress }).then(function (res) {
      var d = res.canvas.toDataURL('image/jpeg', 0.86);
      var cp = MR.packCls(res.recog.cls);
      set(K.sample, d); set(K.samplePaths, JSON.stringify(res.paths)); set(K.sampleCls, cp);
      return { img: d, paths: res.paths, cls: cp };
    });
  };
  /* Garantit qu'il existe un tapis (sinon prend l'exemple) */
  MR.ensureMat = function (onProgress) {
    var m = MR.getMat();
    if (m.img) return Promise.resolve(m);
    return MR.sampleMat(onProgress).then(function (s) {
      MR.setMat(s.img, null, s.paths, true, s.cls);
      return MR.getMat();
    });
  };

  /* ---------- Petits outils ---------- */
  MR.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  MR.reduced = function () { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  MR.countUp = function (el, to, ms) {
    if (!el) return;
    if (MR.reduced()) { el.textContent = to; return; }
    var s = performance.now();
    (function f(now) {
      var t = Math.min(1, (now - s) / (ms || 900));
      el.textContent = Math.round(to * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(f);
    })(s);
  };
  MR.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  /* ---------- En-tête et pied de page ---------- */
  var LOGO = '<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#5DA62E"/><rect x="12" y="0" width="8" height="32" fill="#8A8E94"/><path d="M16 2v28" stroke="#FFC83D" stroke-width="2" stroke-dasharray="4 3"/><rect x="3" y="5" width="7" height="8" rx="1.5" fill="#E04A3A"/><rect x="22" y="19" width="7" height="8" rx="1.5" fill="#2F72CC"/></svg>';

  function mountChrome() {
    var page = document.body.getAttribute('data-page') || '';
    var h = document.getElementById('site-header');
    if (h) {
      var links = [['index.html', 'Accueil', 'home'], ['index.html#video', 'Vidéo', 'video'], ['creer.html', 'Créer', 'creer'], ['visualiser.html', 'Voir en 3D', 'viewer'], ['projet.html', 'Le projet', 'projet'], ['paiement.html', 'Commander', 'pay']];
      h.innerHTML = '<header class="site"><div class="container bar">' +
        '<a class="logo" href="index.html" aria-label="Minirue, accueil">' + LOGO + '<span>Minirue</span></a>' +
        '<nav class="links" id="nav" aria-label="Navigation principale">' +
        links.map(function (l) { return '<a href="' + l[0] + '"' + (l[2] === page ? ' aria-current="page"' : '') + '>' + l[1] + '</a>'; }).join('') +
        '</nav>' +
        '<a class="btn btn-primary btn-sm cta-head" href="creer.html">Créer mon tapis</a>' +
        '<button class="burger" id="burger" aria-label="Ouvrir le menu" aria-expanded="false"><span></span><span></span></button>' +
        '</div></header>';
      var b = document.getElementById('burger'), nav = document.getElementById('nav');
      b.addEventListener('click', function () {
        var open = nav.classList.toggle('open'); b.setAttribute('aria-expanded', open);
      });
      var onScroll = function () { h.firstChild.classList.toggle('scrolled', window.scrollY > 8); };
      window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    }
    var f = document.getElementById('site-footer');
    if (f) {
      f.innerHTML = '<footer class="site"><div class="container foot">' +
        '<div><a class="logo" href="index.html">' + LOGO + '<span>Minirue</span></a>' +
        '<p>Transformez votre rue en terrain de jeu.</p></div>' +
        '<div class="foot-links"><a href="index.html#video">Vidéo</a><a href="creer.html">Créer mon tapis</a><a href="visualiser.html">Voir en 3D</a><a href="projet.html">Dossier projet</a><a href="paiement.html">Commander</a></div>' +
        '<p class="demo-note">Site de démonstration : la génération du tapis est simulée dans votre navigateur et le paiement est factice. Aucune image ni donnée n\'est envoyée. Aucun marquage CE ni certification n\'est revendiqué : les essais en laboratoire restent à réaliser (voir le <a href="projet.html#securite">dossier projet</a>).</p>' +
        '</div></footer>';
    }
  }

  /* ---------- Apparition au défilement ---------- */
  function setupReveal() {
    var els = document.querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window) || MR.reduced()) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ---------- Titre animé mot par mot ---------- */
  MR.splitWords = function (el) {
    if (!el || MR.reduced()) return;
    var words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words.map(function (w, i) { return '<span class="w" style="--i:' + i + '"><span>' + MR.esc(w) + '</span></span>'; }).join(' ');
  };

  document.addEventListener('DOMContentLoaded', function () { mountChrome(); setupReveal(); });
})();
