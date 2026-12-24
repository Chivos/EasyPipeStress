# Ligne « COMPLEXE » — comparaison avec le logiciel de référence

Fiche produite par `comparaison-complexe.mjs`, à ne pas modifier à la main. Modèle et jeux de données : [cx-valeurs-attendues.md](cx-valeurs-attendues.md) et [cx-adamos-valeurs-attendues.md](cx-adamos-valeurs-attendues.md). Calculs exécutés en décembre 2026.

- **Référence** : valeurs relevées par `lire-listing.mjs` (`listings/cx-*.json`, nombres et repères de points seulement).
- **Application** : calcul normal, sans adapter le modèle au maillage du logiciel ; seule la coupure du séisme spectral passe de 100 à 105 Hz (QUESTIONS § 1 bis).

## 1. Conclusions

1. **RCC-M et ASME B31.3 : le dépouillement concorde.** 1444 valeurs comparées, contraintes et taux, sur toutes les équations, de chaque côté de tous les points de la ligne (les points de masse ajoutés par le logiciel n’ont pas d’équivalent dans l’application). Hors soudure d’entrée de la réduction (point 3), le plus fort écart est de 0,9 % en RCC-M et 1,0 % en B31.3. Les taux comprennent les contraintes admissibles, prises à la température de chaque zone.
2. **ASME B31.3 : première comparaison avec un autre logiciel.** Elle confirme la part de torsion aux extrémités des coudes, corrigée en décembre 2026 : avant la correction, l’écart atteignait 2,5 % sur S_L et 2,2 % sur l’occasionnel aux points de coude. Elle confirme aussi le plafond de 138 MPa sur S_c et S_h et l’effort axial F_a/A, que le logiciel compte comme l’application.
3. **Seule différence de règle : la soudure d’entrée de la réduction concentrique (point 90).** L’application met une soudure aux deux extrémités (i = 1,8) ; le logiciel ne la compte à l’entrée que si elle est déclarée. L’application est plus sévère en ce point (QUESTIONS § 7 bis).
4. **Efforts.** Dilatation à 0,06 % près, séisme à trois spectres différents à 0,39 % près. Poids : 1,2 % au plus, à cause du poids des dérivations dans le collecteur (QUESTIONS § 13 ter).
5. **Calcul temporel linéaire**, mêmes accélérations : écart médian 0,6 % sur les déplacements, 0,5 % sur les réactions, 0,6 % sur les moments et 0,3 % sur l’éq. (10). Les plus forts, 6,3 % sur un moment et 3,7 % sur une contrainte, sont au coude incliné (points 80 et 81). Ils viennent des axes où chacun prend les maxima des trois composantes du moment, avant d’en faire la résultante : le logiciel imprime les moments dans le repère global et calcule la contrainte d’un coude dans son plan ; l’application utilise les axes du tube. Aux extrémités des coudes, le moment sismique de l’application diffère de 8,8 % au plus de celui du logiciel ; pris lui aussi dans le plan du coude, de 1,3 %. L’application est du côté prudent ou à 1,8 % près.
6. **Pas encore comparés.** EN 13480-3 et CODETI : les jeux de données déclaraient une soudure arasée (`EW=1`) que le logiciel refuse avec ces codes ; ils sont corrigés, à relancer. Butées à jeu : la méthode ADAMOS n’a pas convergé avec les quatre réglages essayés (arrêt à 1,004 s sur la butée B4 pour 100 Hz, à 2,006 s sur B1 pour 300 Hz) ; d’autres réglages sont à essayer.

## 2. Efforts (RCC-M)

| Cas | Grandeur | Valeurs | Plus grande valeur | Plus grand écart | Rapporté à la plus grande valeur |
|---|---|---:|---:|---:|---:|
| poids (cas 1) | déplacement | 336 | 19,12 mm | 0,05 mm | 0,26 % |
| poids (cas 1) | support | 57 | 7016 N | 86 N | 1,22 % |
| poids (cas 1) | moment | 222 | 5555 N·m | 60 N·m | 1,07 % |
| dilatation et déplacements d’ancrage (cas 2) | déplacement | 336 | 40,00 mm | 0,02 mm | 0,06 % |
| dilatation et déplacements d’ancrage (cas 2) | support | 57 | 34343 N | 12 N | 0,04 % |
| dilatation et déplacements d’ancrage (cas 2) | moment | 222 | 38427 N·m | 13 N·m | 0,03 % |
| séisme spectral (cas 40) | déplacement | 336 | 13,79 mm | 0,05 mm | 0,39 % |
| séisme spectral (cas 40) | support | 57 | 7708 N | 27 N | 0,35 % |
| séisme spectral (cas 40) | moment | 222 | 7088 N·m | 19 N·m | 0,27 % |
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

## 4. Contraintes : ASME B31.3, ED. 2014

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

## 5. Calcul temporel linéaire

| Cas | Grandeur | Valeurs | Plus grande valeur | Plus grand écart | Rapporté à la plus grande valeur |
|---|---|---:|---:|---:|---:|
| séisme temporel (cas 40) | déplacement | 336 | 19,10 mm | 0,16 mm | 0,85 % |
| séisme temporel (cas 40) | support | 57 | 10617 N | 61 N | 0,58 % |
| séisme temporel (cas 40) | moment | 222 | 9378 N·m | 379 N·m | 4,05 % |

| Équation | Valeurs | Plus forte, référence | Plus forte, application | Écart médian | Plus fort écart | Au point | Soudure d’entrée 90 |
|---|---:|---:|---:|---:|---:|---|---:|
| éq. (10), niveau B | 90 | 149,6 MPa | 149,6 MPa | 0,30 % | +3,7 % | 81 | +21,2 % |
