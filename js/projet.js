/* ============================================================
   projet.js — Page « Dossier de projet » : visuels des produits dérivés
   ============================================================ */
(function () {
  'use strict';
  MRDerives.source().then(function (src) {
    document.querySelectorAll('.dcard .ph').forEach(function (el) { el.innerHTML = MRDerives.mock(el.dataset.kind, src); });
  });
})();
