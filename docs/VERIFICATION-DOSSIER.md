# Vérification du site face au dossier de projet SI

| Point du dossier | Où dans le site |
|---|---|
| Concept : capture Google Maps devenue tapis de jeu (voitures, camions, figurines) | Accueil (hero), `projet.html#concept` |
| Étape 1 : capture d'écran en vue plan | `creer.html` (import, glisser-déposer, coller), conseils de capture |
| Étape 2 : routes ludiques (lignes jaunes, pointillés), parcs et jardins (pelouses, arbres, terrains de sport), maisons colorées, rivières et étangs | Moteur `js/recog.js` + `js/matgen.js`, accueil (légende), `creer.html` |
| Étape 3 : 3D, rotations, zooms, véhicules sur les voies, **densité des habitations et de la végétation** | `visualiser.html` (rotation, zoom, voitures, curseurs Maisons / Arbres ajoutés) |
| Étape 4 : formats 120×80, 150×100, 180×120 ; tissu doux ou mousse lavable antidérapante | `creer.html` étape 3, `paiement.html` |
| Analyse financière : Made in France vs fournisseur chinois (coût, transport, prix de vente, option mousse +10 €) | `projet.html#finance` ; les deux filières sont vendables (choix « fabrication » dans `creer.html` et `paiement.html`) |
| Prix : France 79,99 / 99,99 / 109,99 € ; Chine 49 / 79 / 89 € ; mousse +10 € | `js/common.js` (`MR.PRICES`), accueil (tarifs) |
| Sécurité mécanique NF EN 71-1 (bords surpiqués, coutures, pièces détachables, essais) | `projet.html#securite` |
| Sécurité chimique EN 71-3, REACH, OEKO-TEX | `projet.html#securite` |
| Comportement au feu EN 71-2 et consigne « éloigner de toute flamme nue » | `projet.html#securite`, `creer.html`, `paiement.html`, FAQ accueil |
| Tenue au sol, durabilité (EN 1307, EN 14041 au cas par cas) | `projet.html#securite` |
| Marquage CE (directive 2009/48/CE), 4 obligations | `projet.html#securite` |
| Étiquetage (produit, n° de lot, fabricant, composition, avertissements) | Modèle d'étiquette dans `projet.html`, n° de lot dans la confirmation de commande |
| Règle d'or : aucune mention de norme ou certification sans rapports d'essais | Bandeau « Statut du projet » + encadré « Règle d'or » dans `projet.html`, pied de page de toutes les pages. Aucun logo CE ni mention de conformité acquise. |
| Produits dérivés : tasses ~15 €, cartes postales 5 €, tee-shirts 25 € | Accueil (`#derives`), ajout à la commande dans `paiement.html`, `projet.html#derives-projet` |
