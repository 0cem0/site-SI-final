# Reconnaissance de la carte (js/recog.js)

Le moteur lit une capture de plan (Google Maps, Apple Plans, OpenStreetMap, Waze, mode sombre...) et produit une carte de classes
750 × 500 : fond, route, bâtiment, parc, eau. `matgen.js` en fait ensuite le tapis.

## Principe
1. **Interface** : bandes blanches (panneau latéral, barre, feuille) repérées sur les bords ; boutons, barre de recherche et vignettes effacés ensuite.
2. **Palette** : les couleurs « plates » de l'image (zones sans bord ni texte) sont regroupées dans l'espace Lab. Pas de couleurs écrites en dur.
3. **Rôle de chaque couleur** : déduit de sa teinte, de sa clarté et de la forme de ses zones (largeur, allongement, remplissage). Les routes sont des
   bandes allongées, les parcs des surfaces vertes, l'eau des surfaces bleues. Les cartes sombres suivent des règles relatives.
4. **Classification** à double résolution (1500 × 1000 puis réduction à 750 × 500), tolérance adaptée au bruit JPEG.
5. **Contrôle** : un score et une liste de problèmes (`notmap`, `noroad`, `toomuchroad`, `riverroads`, `toomuchwater`, `fragmented`, `chrome`, `darkroads`)
   que la page affiche en conseils clairs.

## Corrections manuelles (page Créer)
- **Recadrer** : cadre 3:2 déplaçable, détection automatique, rotation.
- **Pinceau** : peindre route, parc, eau, bâtiment ou gomme ; les retouches l'emportent sur la reconnaissance.
- **Pipette** : désigner une couleur de route, de parc, d'eau, de bâtiment ou de fond.

## Mesures (28 captures synthétiques avec vérité terrain : `node tests/bench-reconnaissance.js new`)
| | ancien moteur | nouveau moteur |
|---|---|---|
| précision moyenne par pixel | 74 % | 96,6 % |
| routes (IoU) | 50 % | 85,8 % |
| parcs / eau (IoU) | - | 89,4 % / 90,6 % |

## Limites connues
- Vue satellite ou photo : détectée et signalée (`notmap`), le plan doit être en vue « Par défaut ».
- Capture entière d'écran avec barre d'adresse du navigateur : à recadrer à la main.
- Zoom très éloigné, JPEG très compressé, réseau très dense : peut échouer (signalé, à corriger au pinceau).
- Les tests utilisent des images synthétiques : aucun plan réel n'a pu être téléchargé depuis l'environnement de développement.
