/* ============================================================
   derives.js — Visuels des produits dérivés (tasse, carte postale, tee-shirt)
   Le plan de l'utilisateur est « imprimé » sur chaque support (illustrations SVG).
   ============================================================ */
(function () {
  'use strict';
  var n = 0, LINE = '#CDD3DB';

  function mug(src, id) {
    return '<svg viewBox="0 0 120 100" role="img" aria-label="Tasse personnalisée">' +
      '<defs><clipPath id="' + id + '"><rect x="22" y="30" width="60" height="46"/></clipPath>' +
      '<linearGradient id="' + id + 'g" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset=".28" stop-color="#000" stop-opacity="0"/><stop offset=".72" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".26"/></linearGradient></defs>' +
      '<ellipse cx="52" cy="90" rx="34" ry="4" fill="#16202E" opacity=".12"/>' +
      '<path d="M82 36h7a13 13 0 0 1 0 28h-7" fill="none" stroke="' + LINE + '" stroke-width="10" stroke-linecap="round"/>' +
      '<path d="M82 36h7a13 13 0 0 1 0 28h-7" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>' +
      '<rect x="22" y="22" width="60" height="64" rx="9" fill="#fff" stroke="' + LINE + '" stroke-width="1.5"/>' +
      '<image href="' + src + '" x="14" y="30" width="76" height="46" preserveAspectRatio="xMidYMid slice" clip-path="url(#' + id + ')"/>' +
      '<rect x="22" y="22" width="60" height="64" rx="9" fill="url(#' + id + 'g)"/>' +
      '<ellipse cx="52" cy="23" rx="30" ry="4.200" fill="#F1F3F6" stroke="' + LINE + '" stroke-width="1.500"/></svg>';
  }
  function card(src, id) {
    return '<svg viewBox="0 0 120 100" role="img" aria-label="Carte postale illustrée">' +
      '<defs><clipPath id="' + id + '"><rect x="19" y="27" width="82" height="52" rx="2"/></clipPath></defs>' +
      '<g transform="rotate(7 60 52)"><rect x="16" y="22" width="92" height="62" rx="4" fill="#F4F6F9" stroke="' + LINE + '"/></g>' +
      '<g transform="rotate(-6 60 52)"><rect x="14" y="22" width="92" height="62" rx="4" fill="#fff" stroke="' + LINE + '" stroke-width="1.500"/>' +
      '<image href="' + src + '" x="19" y="27" width="82" height="52" preserveAspectRatio="xMidYMid slice" clip-path="url(#' + id + ')"/></g></svg>';
  }
  function tee(src, id) {
    return '<svg viewBox="0 0 120 100" role="img" aria-label="Tee-shirt personnalisé">' +
      '<defs><clipPath id="' + id + '"><rect x="44" y="36" width="32" height="24" rx="2.500"/></clipPath></defs>' +
      '<path d="M41 11 22 21 8 43l17 9 7-6v44h56V46l7 6 17-9-14-22-19-10c-4 9-34 9-38 0z" fill="#FFD66B" stroke="#E0A82E" stroke-width="1.500" stroke-linejoin="round"/>' +
      '<path d="M41 11c4 9 34 9 38 0" fill="none" stroke="#E0A82E" stroke-width="1.500"/>' +
      '<rect x="42" y="34" width="36" height="28" rx="4" fill="#fff"/>' +
      '<image href="' + src + '" x="40" y="36" width="40" height="24" preserveAspectRatio="xMidYMid slice" clip-path="url(#' + id + ')"/></svg>';
  }
  var MAKE = { mug: mug, card: card, tee: tee };

  window.MRDerives = {
    mock: function (kind, src) { return MAKE[kind](src, 'dv' + (n++)); },
    /* Image de référence : le tapis de l'utilisateur, ou l'exemple */
    source: function () { return MR.ensureMat().then(function (m) { return m.img; }); }
  };
})();
