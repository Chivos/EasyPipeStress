# Ligne « COMPLEXE » — comparaison avec le logiciel de référence

Fiche produite par `comparaison-complexe.mjs`, à ne pas modifier à la main. Modèle et jeux de données : [cx-valeurs-attendues.md](cx-valeurs-attendues.md) et [cx-adamos-valeurs-attendues.md](cx-adamos-valeurs-attendues.md). Calculs exécutés en décembre 2026.

- **Référence** : valeurs relevées par `lire-listing.mjs` (`listings/cx-*.json`, nombres et repères de points seulement).
- **Application** : calcul normal, sans adapter le modèle au maillage du logiciel ; seule la coupure du séisme spectral passe de 100 à 105 Hz (QUESTIONS § 1 bis).

## 1. Conclusions

1. **Le dépouillement des quatre codes concorde.** 3245 valeurs comparées, contraintes et taux, sur toutes les équations, de chaque côté de tous les points de la ligne (les points de masse ajoutés par le logiciel n’ont pas d’équivalent dans l’application). Hors soudure d’entrée de la réduction (point 3), le plus fort écart est de 0,9 % en RCC-M, 0,9 % en EN 13480-3, 1,0 % en ASME B31.3, 1,2 % en CODETI. C’est la première comparaison des contraintes ASME B31.3, EN 13480-3 et CODETI avec un autre logiciel. En B31.3, elle confirme la part de torsion aux extrémités des coudes, corrigée en décembre 2026, le plafond de 138 MPa sur S_c et S_h et l’effort axial F_a/A.
2. **EN 13480-3 et CODETI : mêmes formules, mais des admissibles et un module choisis autrement.** Les écarts du point 1 sont obtenus après avoir ramené l’application aux trois règles du logiciel (`programRules`) :
   - *température de f* : le logiciel prend f à la température déclarée pour le cas de charge (20 °C pour le poids, dans nos jeux de données) ; l’application la prend à la température de calcul du tube, ce qui est plus sévère pour un matériau dont f baisse à chaud ;
   - *résistance au fluage* : en EN 13480-3, le logiciel plafonne f partout par la valeur `FL` du matériau. Nos jeux de données donnent 100 MPa, valeur sans objet ici : elle abaisse ses admissibles, ce n’est pas un défaut de l’application ;
   - *étendue de dilatation du CODETI* : calculé ici selon l’édition 2013, le logiciel la laisse au module à chaud. L’application est établie sur l’édition 2006, dont la section C3 ne précise pas ce module : elle ramène l’étendue au module à froid (E_froid/E_chaud), comme le logiciel l’annonce pour les éditions antérieures à 2013 (QUESTIONS § 4). Cela donne 5 à 10 % de plus ici.
3. **Seule différence de règle : la soudure d’entrée de la réduction concentrique (point 90).** L’application met une soudure aux deux extrémités (i = 1,8) ; le logiciel ne la compte à l’entrée que si elle est déclarée. L’application est plus sévère en ce point (QUESTIONS § 7 bis).
4. **Efforts.** Dilatation à 0,06 % près, séisme à trois spectres différents à 0,39 % près. Poids : 1,2 % au plus, à cause du poids des dérivations dans le collecteur (QUESTIONS § 13 ter).
5. **Calcul temporel linéaire**, mêmes accélérations : écart médian 0,6 % sur les déplacements, 0,5 % sur les réactions, 0,6 % sur les moments et 0,3 % sur l’éq. (10). Les plus forts, 6,3 % sur un moment et 3,7 % sur une contrainte, sont au coude incliné (points 80 et 81). Ils viennent des axes où chacun prend les maxima des trois composantes du moment, avant d’en faire la résultante : le logiciel imprime les moments dans le repère global et calcule la contrainte d’un coude dans son plan ; l’application utilise les axes du tube. Aux extrémités des coudes, le moment sismique de l’application diffère de 8,8 % au plus de celui du logiciel ; pris lui aussi dans le plan du coude, de 1,3 %. L’application est du côté prudent ou à 1,8 % près.
6. **Butées à jeu : le solveur temporel concorde avec la méthode ADAMOS.** Cinq passages, de une à quatre butées. Écarts médians : 0,4 à 0,8 % sur les déplacements, 0,6 à 1,4 % sur les réactions, 0,5 à 1,0 % sur les moments, 0,2 à 0,4 % sur l’éq. (10). Efforts des butées à 3,3 % près au plus.
7. **Écarts localisés près des butées, expliqués.** Deux règles du logiciel jouent sur les moments au droit d’une butée : d’après l’émulation, il ne garde que les modes sous sa coupure, sans correction pour les efforts de choc ; et il place la masse d’un robinet en son milieu (l’application en met la moitié à chaque bout). Au point 60, à 300 mm de B1, il donne 2980 N·m avec 300 Hz ; l’émulation limitée aux mêmes modes donne 3021, et avec tous les modes elle rejoint l’application (6210). À 600 et 900 Hz, le logiciel se rapproche de l’application et l’émulation le suit à 12 % près. L’application est donc du côté prudent. Aux points 102 et 103, de part et d’autre du robinet voisin de B3, l’émulation avec ces deux règles retrouve le logiciel à 3,6 % près. L’application y donne plus au point 102 et moins au point 103.
8. **Réactions isolées, non expliquées.** 8 réactions d’ancrage ou d’amortisseur sur l’ensemble des passages s’écartent de plus de 5 % (tableau du § 8). Deux sont plus faibles dans l’application, toutes deux suivant X : PF1 dans un passage, où le logiciel lui-même change de 14 % entre 600 et 900 Hz, et surtout PF2 avec les seules butées B2 et B3. L’émulation limitée à 300 Hz donne 2,3 kN pour ce dernier, contre 1,9 avec tous les modes : la coupure n’explique qu’une partie de l’écart. Le même passage à 600 et 900 Hz permettrait de conclure ; il n’a pas été lancé.

## 2. Efforts (RCC-M)

| Cas | Grandeur | Valeurs | Plus grande valeur | Plus grand écart | Rapporté à la plus grande valeur |
|---|---|---:|---:|---:|---:|
| poids (cas 1) | déplacement | 144 | 19,12 mm | 0,05 mm | 0,26 % |
| poids (cas 1) | support | 57 | 7016 N | 86 N | 1,22 % |
| poids (cas 1) | moment | 94 | 5555 N·m | 60 N·m | 1,07 % |
| dilatation et déplacements d’ancrage (cas 2) | déplacement | 144 | 40,00 mm | 0,02 mm | 0,06 % |
| dilatation et déplacements d’ancrage (cas 2) | support | 57 | 34343 N | 12 N | 0,04 % |
| dilatation et déplacements d’ancrage (cas 2) | moment | 94 | 38427 N·m | 13 N·m | 0,03 % |
| séisme spectral (cas 40) | déplacement | 144 | 13,79 mm | 0,05 mm | 0,39 % |
| séisme spectral (cas 40) | support | 57 | 7708 N | 27 N | 0,35 % |
| séisme spectral (cas 40) | moment | 94 | 7088 N·m | 19 N·m | 0,27 % |
| Fréquences propres | fréquence | 39 | 103,69 Hz | 1,45 Hz | 1,40 % |

## 3. Contraintes : RCC-M CLASSE 2, ED. 2012

Écart relatif de chaque valeur, point 90 à part.

| Équation | Valeurs | Plus forte, référence | Plus forte, application | Écart médian | Plus fort écart | Au point | Soudure d’entrée 90 |
|---|---:|---:|---:|---:|---:|---|---:|
| éq. (6), poids + pression | 90 | 68,4 MPa | 68,6 MPa | 0,11 % | +0,5 % | 33 | +12,7 % |
| éq. (6), poids + pression : taux | 90 | 0,621 | 0,624 | 0,14 % | +0,6 % | 33 | +12,7 % |
| éq. (7), dilatation | 90 | 310,3 MPa | 310,4 MPa | 0,11 % | +0,5 % | 141 | +80,4 % |
| éq. (7), dilatation : taux | 86 | 0,990 | 0,990 | 0,12 % | +0,9 % | 140 | +80,9 % |
| éq. (8), poids + dilatation | 4 | 356,4 MPa | 356,7 MPa | 0,07 % | +0,1 % | 60 | – |
| éq. (8), poids + dilatation : taux | 2 | 0,836 | 0,836 | 0,06 % | +0,1 % | 37 | – |
| éq. (10), niveau B | 90 | 138,7 MPa | 139,3 MPa | 0,09 % | +0,8 % | 102 | +20,6 % |
| éq. (10), niveau B : taux | 88 | 0,998 | 0,998 | 0,13 % | +0,8 % | 102 | +20,7 % |
| éq. (10), niveau C | 90 | 138,7 MPa | 139,3 MPa | 0,09 % | +0,8 % | 102 | +20,6 % |
| éq. (10), niveau C : taux | 90 | 0,700 | 0,704 | 0,14 % | +0,8 % | 102 | +20,7 % |
| éq. (10), niveau D | 90 | 138,7 MPa | 139,3 MPa | 0,09 % | +0,8 % | 102 | +20,6 % |
| éq. (10), niveau D : taux | 90 | 0,525 | 0,528 | 0,18 % | +0,8 % | 102 | +20,4 % |

## 4. Contraintes : EN 13480-3:2017

Écart relatif de chaque valeur, point 90 à part. Contraintes et admissibles de l’application ramenés aux règles du logiciel (conclusion 2).

| Équation | Valeurs | Plus forte, référence | Plus forte, application | Écart médian | Plus fort écart | Au point | Soudure d’entrée 90 |
|---|---:|---:|---:|---:|---:|---|---:|
| σ₁, charges permanentes | 90 | 70,9 MPa | 71,2 MPa | 0,11 % | +0,5 % | 20 | +13,0 % |
| σ₁, charges permanentes : taux | 90 | 0,709 | 0,712 | 0,13 % | +0,6 % | 20 | +12,9 % |
| σ₃, étendue de dilatation | 90 | 281,4 MPa | 281,4 MPa | 0,08 % | +0,5 % | 141 | +80,4 % |
| σ₃, étendue de dilatation : taux | 84 | 0,974 | 0,974 | 0,10 % | +0,8 % | 140 | +81,1 % |
| σ₄, permanentes + dilatation | 6 | 327,5 MPa | 327,6 MPa | 0,05 % | +0,1 % | 33 | – |
| σ₄, permanentes + dilatation : taux | 4 | 0,938 | 0,938 | 0,08 % | +0,1 % | 35 | – |
| σ₂, niveau B | 90 | 140,1 MPa | 140,1 MPa | 0,09 % | +0,9 % | 102 | +20,9 % |
| σ₂, niveau B : taux | 82 | 0,980 | 0,984 | 0,15 % | +0,8 % | 102 | +20,9 % |
| σ₂, niveau C | 90 | 140,1 MPa | 140,1 MPa | 0,09 % | +0,9 % | 102 | +20,9 % |
| σ₂, niveau C : taux | 86 | 0,979 | 0,978 | 0,14 % | +0,9 % | 102 | +20,8 % |
| σ₂, niveau D | 90 | 140,1 MPa | 140,1 MPa | 0,09 % | +0,9 % | 102 | +20,9 % |
| σ₂, niveau D : taux | 90 | 0,778 | 0,778 | 0,11 % | +0,8 % | 102 | +20,8 % |

## 5. Contraintes : ASME B31.3, ED. 2014

Écart relatif de chaque valeur, point 90 à part.

| Équation | Valeurs | Plus forte, référence | Plus forte, application | Écart médian | Plus fort écart | Au point | Soudure d’entrée 90 |
|---|---:|---:|---:|---:|---:|---|---:|
| S_L, poids + pression | 90 | 64,9 MPa | 65,2 MPa | 0,13 % | +0,5 % | 20 | +0,1 % |
| S_L, poids + pression : taux | 90 | 0,590 | 0,593 | 0,16 % | +0,6 % | 36 | +0,1 % |
| S_E, dilatation | 90 | 358,1 MPa | 358,2 MPa | 0,14 % | +0,5 % | 141 | +0,3 % |
| S_E, dilatation : taux | 85 | 0,935 | 0,937 | 0,10 % | +0,6 % | 141 | −0,2 % |
| S_E, admissible (1b) | 5 | 358,1 MPa | 358,2 MPa | 0,04 % | +0,1 % | 60 | – |
| S_E, admissible (1b) : taux | 4 | 0,995 | 0,996 | 0,05 % | +0,1 % | 60 | – |
| occasionnel, poids + séisme | 90 | 135,2 MPa | 135,2 MPa | 0,10 % | +1,0 % | 102 | +0,1 % |
| occasionnel, poids + séisme : taux | 90 | 0,924 | 0,924 | 0,12 % | +0,9 % | 102 | +0,1 % |

## 6. Contraintes : CODETI, ED. 2013

Écart relatif de chaque valeur, point 90 à part. Contraintes et admissibles de l’application ramenés aux règles du logiciel (conclusion 2).

| Équation | Valeurs | Plus forte, référence | Plus forte, application | Écart médian | Plus fort écart | Au point | Soudure d’entrée 90 |
|---|---:|---:|---:|---:|---:|---|---:|
| σ₁, charges permanentes | 90 | 70,6 MPa | 70,9 MPa | 0,11 % | +0,5 % | 33 | +13,0 % |
| σ₁, charges permanentes : taux | 90 | 0,471 | 0,473 | 0,19 % | +0,6 % | 20 | +13,0 % |
| σ₃, étendue de dilatation | 90 | 281,1 MPa | 281,1 MPa | 0,08 % | +0,5 % | 141 | +80,4 % |
| σ₃, étendue de dilatation : taux | 85 | 0,982 | 0,982 | 0,12 % | +1,2 % | 140 | +80,3 % |
| σ₄, permanentes + dilatation | 7 | 327,4 MPa | 327,5 MPa | 0,05 % | +0,1 % | 33 | – |
| σ₄, permanentes + dilatation : taux | 7 | 0,873 | 0,873 | 0,05 % | +0,1 % | 60 | – |
| σ₂, niveau B | 90 | 140,3 MPa | 140,4 MPa | 0,09 % | +0,8 % | 102 | +20,9 % |
| σ₂, niveau B : taux | 90 | 0,780 | 0,780 | 0,13 % | +1,0 % | 102 | +21,1 % |
| σ₂, niveau C | 90 | 140,3 MPa | 140,4 MPa | 0,09 % | +0,8 % | 102 | +20,9 % |
| σ₂, niveau C : taux | 90 | 0,624 | 0,624 | 0,13 % | +0,7 % | 102 | +20,9 % |
| σ₂, niveau D | 90 | 140,3 MPa | 140,4 MPa | 0,09 % | +0,8 % | 102 | +20,9 % |
| σ₂, niveau D : taux | 90 | 0,520 | 0,520 | 0,16 % | +0,7 % | 102 | +20,9 % |

## 7. Calcul temporel linéaire

| Cas | Grandeur | Valeurs | Plus grande valeur | Plus grand écart | Rapporté à la plus grande valeur |
|---|---|---:|---:|---:|---:|
| séisme temporel (cas 40) | déplacement | 144 | 19,10 mm | 0,16 mm | 0,85 % |
| séisme temporel (cas 40) | support | 57 | 10617 N | 61 N | 0,58 % |
| séisme temporel (cas 40) | moment | 94 | 9378 N·m | 379 N·m | 4,05 % |

| Équation | Valeurs | Plus forte, référence | Plus forte, application | Écart médian | Plus fort écart | Au point | Soudure d’entrée 90 |
|---|---:|---:|---:|---:|---:|---|---:|
| éq. (10), niveau B | 90 | 149,6 MPa | 149,6 MPa | 0,30 % | +3,7 % | 81 | +21,2 % |

## 8. Calcul temporel avec butées à jeu

Mêmes accélérations, méthode ADAMOS (carte PACC) du côté du logiciel. L’application garde sa coupure de 100 Hz et corrige l’effet des modes plus élevés sur les chocs ; elle donne donc le même résultat face aux passages à 600 et 900 Hz.

**Écarts médians**, grandeurs d’au moins 5 % de la plus grande :

| Passage | Coupure du logiciel | Déplacements | Réactions | Moments | Éq. (10) | Éq. (10) la plus forte, référence → application |
|---|---:|---:|---:|---:|---:|---:|
| Quatre butées, 20 kN/mm | 600 Hz | 0,6 % | 1,3 % | 1,0 % | 0,4 % | 265,6 → 275,1 MPa |
| Quatre butées, 20 kN/mm | 900 Hz | 0,5 % | 1,4 % | 0,9 % | 0,4 % | 268,7 → 275,1 MPa |
| Quatre butées, 5 kN/mm | 900 Hz | 0,6 % | 0,6 % | 1,0 % | 0,4 % | 279,7 → 273,8 MPa |
| Butées B2 et B3, 20 kN/mm | 300 Hz | 0,4 % | 0,9 % | 0,5 % | 0,2 % | 277,3 → 277,2 MPa |
| Butée B1, 20 kN/mm | 300 Hz | 0,8 % | 1,2 % | 0,7 % | 0,3 % | 216,2 → 219,7 MPa |

**Effort maximal des butées** (kN), référence → application :

| Passage | Coupure du logiciel | B1 | B2 | B3 | B4 |
|---|---:|---:|---:|---:|---:|
| Quatre butées, 20 kN/mm | 600 Hz | 21,39 → 20,83 (−2,6 %) | 10,96 → 10,82 (−1,3 %) | 6,06 → 6,00 (−1,0 %) | 4,26 → 4,35 (+2,1 %) |
| Quatre butées, 20 kN/mm | 900 Hz | 21,20 → 20,83 (−1,7 %) | 11,00 → 10,82 (−1,6 %) | 6,07 → 6,00 (−1,3 %) | 4,26 → 4,35 (+2,2 %) |
| Quatre butées, 5 kN/mm | 900 Hz | 8,64 → 8,54 (−1,2 %) | 6,68 → 6,82 (+2,2 %) | 4,49 → 4,60 (+2,4 %) | 3,79 → 3,78 (−0,2 %) |
| Butées B2 et B3, 20 kN/mm | 300 Hz | – | 9,57 → 9,45 (−1,2 %) | 5,93 → 5,73 (−3,3 %) | – |
| Butée B1, 20 kN/mm | 300 Hz | 22,37 → 21,80 (−2,6 %) | – | – | – |

**Moments voisins des butées** (N·m), référence / application / émulation avec les modes du logiciel et la masse des robinets en leur milieu :

| Passage | Coupure du logiciel | Point 60 | Point 102 | Point 103 |
|---|---:|---:|---:|---:|
| Quatre butées, 20 kN/mm | 600 Hz | 3972 / 6358 / 3490 | 1222 / 1323 / 1246 | 1301 / 1093 / 1321 |
| Quatre butées, 20 kN/mm | 900 Hz | 4714 / 6358 / 4126 | 1203 / 1323 / 1246 | 1244 / 1093 / 1283 |
| Quatre butées, 5 kN/mm | 900 Hz | 3132 / 3714 / 2888 | 946 / 1168 / 973 | 839 / 717 / 860 |
| Butées B2 et B3, 20 kN/mm | 300 Hz | 2621 / 2628 / 2625 | 1029 / 1248 / 1055 | 1062 / 917 / 1091 |
| Butée B1, 20 kN/mm | 300 Hz | 2980 / 6210 / 3021 | 616 / 629 / 622 | 340 / 331 / 343 |

**Réactions isolées à plus de 5 % d’écart** (kN), butées à part, à partir de 5 % de la plus grande :

| Passage | Coupure du logiciel | Réaction | Référence → application |
|---|---:|---|---:|
| Quatre butées, 20 kN/mm | 600 Hz | PF2 FY | 1,67 → 1,99 (+18,8 %) |
| Quatre butées, 20 kN/mm | 600 Hz | PF4 FY | 1,19 → 1,28 (+8,1 %) |
| Quatre butées, 20 kN/mm | 900 Hz | PF1 FX | 3,33 → 2,89 (−13,0 %) |
| Quatre butées, 20 kN/mm | 900 Hz | PF2 FY | 1,67 → 1,99 (+19,1 %) |
| Quatre butées, 5 kN/mm | 900 Hz | PF2 FY | 1,26 → 1,39 (+10,7 %) |
| Butées B2 et B3, 20 kN/mm | 300 Hz | PF2 FX | 2,91 → 1,93 (−33,6 %) |
| Butée B1, 20 kN/mm | 300 Hz | PF3 FZ | 2,06 → 2,23 (+8,2 %) |
| Butée B1, 20 kN/mm | 300 Hz | SN2 FY | 2,10 → 2,27 (+7,9 %) |
