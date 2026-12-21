# Cas « NL-COLLECTEUR » — comparaison avec le logiciel de référence

Fiche produite par `comparaison-listings.mjs` à partir du listing du jeu de données `nl-collecteur.fre` (99 points, 98 éléments, 4347 valeurs comparées).

- **Référence** : valeur du listing, relevée par `lire-listing.mjs` (fichiers `listings/*.json`).
- **Application** : calcul normal de l’application, poids réparti le long des éléments.
- **Même discrétisation** : même modèle, recoupé aux points de masse du listing, poids et masses concentrés en ces points (un coude compté pour moitié à chaque extrémité), coudes maillés à 2°. C’est le réglage par défaut du logiciel de référence (`LOAD MODEL : LUMPED BODY LOADS` dans son rapport P-1).
- Efforts : action du support sur la tuyauterie, repère global. Séisme : valeurs maximales sans signe.
- L’écart relatif d’un groupe est rapporté à sa plus grande valeur : rapporter une différence de 2 N à une réaction de 5 N n’aurait pas de sens.

## 1. Ce que montre la comparaison

1. **États de contact identiques.** À froid, A1, A2 et A3 portent, G1 et G2 sont ouverts ; en service, A3 décolle, G2 se ferme du côté − (jeu de 3 mm) et G1 du côté + (jeu de 10 mm). Les efforts concordent à 0,1 % près dans le calcul normal et à l’arrondi du listing dans la même discrétisation.
2. **Frottement.** Les quatre supports en contact glissent en service : mêmes forces (μ·R à 4 N près sur 3 263 N), mêmes directions. Même les forces d’adhérence à froid, pourtant sensibles à la raideur d’adhérence, sont retrouvées (17, 133 et 86 N).
3. **Supports à ressort.** Le support variable V2 descend de 11,8 mm et passe de 5 832 à 7 008 N (7 009 N dans l’application) ; le support constant C1 garde ses 1 180 N. Dans un cas non linéaire de poids, précharge et raideur agissent donc comme dans l’application.
4. **Dispositifs auto-bloquants.** Sans effort dans les cas 1, 2, 100 et 101, chargés dans le cas sismique.
5. **Dérivations.** Mêmes indices et mêmes modules : 0,75 i = 1,382 (té forgé), 1,911 (piquage renforcé) et 3,711 (piquage non renforcé), appliqués aux trois branches ; module de la dérivation réduite Z = π·r′ₘ²·tₛ. Les contraintes des éq. (6), (7), (8) et (10) aux trois dérivations suivent.
6. **Poids concentré.** Avec `MP=400` (points de masse tous les 0,35 à 0,5 m), l’écart du calcul normal sur le poids tombe à 0,2 à 0,6 %, contre 2 % avec `MP=100` sur le cas « NL-APPUI-JEU ». Dans la même discrétisation il disparaît (0,05 %). L’option `BL=3` de la carte `TITL` du logiciel de référence répartit le poids en statique, comme l’application, mais ne compte alors la dérivation d’un té qu’à partir de la paroi du collecteur (cas « NL-ESSAIS », [comparaison-essais.md](comparaison-essais.md)).
7. **Étendue.** Le cas 200 (étendue entre les deux états non linéaires) n’est pas ramené au module à froid, comme constaté sur le cas « NL-APPUI-JEU » : ses contraintes sont retrouvées sans le facteur E_froid/E_chaud. Le cas de dilatation linéaire (cas 2) le porte, avec un module à froid pris à 21,1 °C (202 931 MPa) : 0,03 % de moins que dans l’application.
8. **Robinets.** Le logiciel de référence modélise un robinet par un tube de même rayon moyen et d’épaisseur multipliée par le facteur `TH` ; son inertie de flexion est alors multipliée par 11,9 (DN150) ou 14,3 (DN80) pour `TH=10`, et non par 10 comme la « rigidité × tube » de l’application. C’est l’origine des 0,1 à 0,2 % d’écart du cas de dilatation dans le calcul normal ; la même discrétisation reprend ces facteurs. Il concentre aussi la masse du robinet en son milieu, quand l’application la répartit sur sa longueur : d’où l’écart de 2,7 % sur le mode 28 du calcul normal.
9. **Analyse modale.** 36 modes des deux côtés. Dans la même discrétisation, les 36 fréquences concordent à 0,06 Hz près.
10. **Séisme : amortissement par défaut du logiciel.** Le jeu de données ne donne pas d’amortissement (champ `BT` de la carte `SPEC`) : le logiciel de référence prend alors celui du Code Case N-411-1, 5 % jusqu’à 10 Hz, 2 % à partir de 20 Hz, variation linéaire entre les deux. L’application est rejouée avec cette loi (réglage « amortissement variable » du cas sismique ; l’exemple livré garde 5 % constant). Le cumul CQC et la correction de masse manquante concordent alors à 0,04 % dans la même discrétisation, éq. (10) comprise. Avec 5 % constant, l’écart atteignait 1,5 % sur les réactions (3,6 % sur la réaction axiale de PF1).
11. **Variante « piquage » (figure C 3680.2).** Le jeu de données `nl-collecteur-piquage.fre` (`TE=0` au point 80) donne exactement les mêmes déplacements, efforts et moments ; seules changent les contraintes au point 80. Indices retenus par le logiciel de référence : i = 1,5 pour le collecteur (0,75 i = 1,125) et i = 3,266 pour la dérivation (0,75 i = 2,449), module de la dérivation 30 × 10³ mm³ = π·r′ₘ²·T′_b. Ce sont les valeurs de la figure, calculées d’avance dans la fiche des valeurs attendues (1,5 et 3,266). Le type « Piquage » de l’application les retrouve : le jeu de données y est rejoué en entier, sans écart hors tolérance.

## 2. Synthèse par cas

| Cas | Grandeur | Valeurs | Plus grande valeur | Écart max, application | | Écart max, même discrétisation | |
|---|---|---:|---:|---:|---:|---:|---:|
| Cas 1 — poids, supports bilatéraux | déplacement | 297 | 2.693 mm | 0.005 mm | 0.19 % | 0.001 mm | 0.05 % |
| Cas 1 — poids, supports bilatéraux | support | 57 | 5832 N | 17 N | 0.28 % | 2 N | 0.04 % |
| Cas 1 — poids, supports bilatéraux | moment | 196 | 2807 N·m | 17 N·m | 0.60 % | 2 N·m | 0.08 % |
| Cas 1 — poids, supports bilatéraux | contrainte | 188 | 30.44 MPa | 0.14 MPa | 0.46 % | 0.01 MPa | 0.03 % |
| Cas 2 — dilatation, supports bilatéraux | déplacement | 297 | 47.066 mm | 0.042 mm | 0.09 % | 0.003 mm | 0.01 % |
| Cas 2 — dilatation, supports bilatéraux | support | 57 | 47660 N | 86 N | 0.18 % | 7 N | 0.01 % |
| Cas 2 — dilatation, supports bilatéraux | moment | 196 | 42108 N·m | 68 N·m | 0.16 % | 8 N·m | 0.02 % |
| Cas 2 — dilatation, supports bilatéraux | contrainte | 188 | 512.70 MPa | 0.46 MPa | 0.09 % | 0.09 MPa | 0.02 % |
| Cas 100 — poids seul à froid, non linéaire | déplacement | 297 | 2.694 mm | 0.005 mm | 0.19 % | 0.002 mm | 0.06 % |
| Cas 100 — poids seul à froid, non linéaire | support | 57 | 5832 N | 16 N | 0.28 % | 3 N | 0.06 % |
| Cas 100 — poids seul à froid, non linéaire | frottement | 2 | 0 N | 0 N | 0.00 % | 0 N | 0.00 % |
| Cas 100 — poids seul à froid, non linéaire | moment | 196 | 2809 N·m | 16 N·m | 0.58 % | 2 N·m | 0.08 % |
| Cas 100 — poids seul à froid, non linéaire | contrainte | 188 | 30.45 MPa | 0.14 MPa | 0.46 % | 0.01 MPa | 0.03 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | déplacement | 297 | 47.135 mm | 0.007 mm | 0.02 % | 0.002 mm | 0.00 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | support | 57 | 20271 N | 17 N | 0.08 % | 2 N | 0.01 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | frottement | 17 | 3263 N | 4 N | 0.11 % | 1 N | 0.04 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | moment | 196 | 15472 N·m | 20 N·m | 0.13 % | 3 N·m | 0.02 % |
| Cas 70 — séisme spectral | déplacement | 297 | 12.658 mm | 0.010 mm | 0.08 % | 0.002 mm | 0.02 % |
| Cas 70 — séisme spectral | support | 57 | 8322 N | 24 N | 0.29 % | 3 N | 0.04 % |
| Cas 70 — séisme spectral | moment | 196 | 9525 N·m | 15 N·m | 0.16 % | 3 N·m | 0.04 % |
| Cas 200 — étendue 101 − 100 | moment | 196 | 15503 N·m | 14 N·m | 0.09 % | 3 N·m | 0.02 % |
| Cas 200 — étendue 101 − 100 | contrainte | 188 | 171.16 MPa | 0.14 MPa | 0.08 % | 0.03 MPa | 0.02 % |
| Cas 400 — éq. (8), poids + pression + étendue | contrainte | 188 | 190.37 MPa | 0.28 MPa | 0.14 % | 0.03 MPa | 0.02 % |
| Cas 500 — éq. (10) niveau C, poids du cas 1 | contrainte | 188 | 74.38 MPa | 0.20 MPa | 0.26 % | 0.02 MPa | 0.02 % |
| Cas 510 — éq. (10) niveau C, poids du cas 100 | contrainte | 188 | 74.35 MPa | 0.20 MPa | 0.26 % | 0.02 MPa | 0.02 % |
| Fréquences propres | fréquence | 36 | 103.91 Hz | 2.16 Hz | 2.08 % | 0.06 Hz | 0.05 % |

## 3. Supports non linéaires, cas 100 (poids seul à froid)

Effort : celui de la tuyauterie sur le support, suivant la direction du support. Les grandeurs marquées * sont des forces d’adhérence.

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| A1 actif (1) ou non (0) |  | 1 | 1 | 1 |
| A1 zone |  | 1 | 1 | 1 |
| A1 effort | N | -3985 | -3984 | -3987 |
| A1 résultante * | N | 17 | 17 | 17 |
| A2 actif (1) ou non (0) |  | 1 | 1 | 1 |
| A2 zone |  | 1 | 1 | 1 |
| A2 effort | N | -4480 | -4481 | -4482 |
| A2 résultante * | N | 133 | 132 | 131 |
| G2 actif (1) ou non (0) |  | 0 | 0 | 0 |
| G2 effort | N | 0 | 0 | 0 |
| G2 résultante | N | 0 | 0 | 0 |
| G1 actif (1) ou non (0) |  | 0 | 0 | 0 |
| G1 effort | N | 0 | 0 | 0 |
| G1 résultante | N | 0 | 0 | 0 |
| A3 actif (1) ou non (0) |  | 1 | 1 | 1 |
| A3 zone |  | 1 | 1 | 1 |
| A3 effort | N | -3056 | -3061 | -3057 |
| A3 résultante * | N | 86 | 86 | 86 |

## 4. Supports non linéaires, cas 101 (poids + dilatation)

Zone 1 : contact du côté −, zone 4 : contact du côté +. Frottement : force de la tuyauterie sur le support.

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| A1 actif (1) ou non (0) |  | 1 | 1 | 1 |
| A1 zone |  | 1 | 1 | 1 |
| A1 effort | N | -4560 | -4555 | -4562 |
| A1 résultante | N | 1367 | 1367 | 1368 |
| A1 FX | N | 1256 | 1255 | 1257 |
| A1 FY | N | -541 | -541 | -542 |
| A1 FZ | N | 0 | 0 | 0 |
| A2 actif (1) ou non (0) |  | 1 | 1 | 1 |
| A2 zone |  | 1 | 1 | 1 |
| A2 effort | N | -6992 | -6996 | -6994 |
| A2 résultante | N | 2098 | 2099 | 2098 |
| A2 FX | N | 2092 | 2093 | 2093 |
| A2 FY | N | -154 | -154 | -154 |
| A2 FZ | N | 0 | 0 | 0 |
| G2 actif (1) ou non (0) |  | 1 | 1 | 1 |
| G2 zone |  | 1 | 1 | 1 |
| G2 effort | N | -6978 | -6987 | -6979 |
| G2 résultante | N | 2094 | 2096 | 2094 |
| G2 FX | N | 2094 | 2096 | 2094 |
| G2 FY | N | 0 | 0 | 0 |
| G2 FZ | N | 0 | 0 | 0 |
| G1 actif (1) ou non (0) |  | 1 | 1 | 1 |
| G1 zone |  | 4 | 4 | 4 |
| G1 effort | N | 10880 | 10872 | 10878 |
| G1 résultante | N | 3263 | 3262 | 3263 |
| G1 FX | N | 0 | 0 | 0 |
| G1 FY | N | -647 | -651 | -647 |
| G1 FZ | N | 3198 | 3196 | 3198 |
| A3 actif (1) ou non (0) |  | 0 | 0 | 0 |
| A3 effort | N | 0 | 0 | 0 |
| A3 résultante | N | 0 | 0 | 0 |

## 5. Action des supports, cas 100

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF1 FX | N | 0 | 1 | 1 |
| PF1 FY | N | -4 | -4 | -4 |
| PF1 FZ | N | -238 | -238 | -239 |
| PF1 MX | N·m | 83 | 85 | 83 |
| PF1 MY | N·m | 378 | 363 | 379 |
| PF1 MZ | N·m | -2 | -2 | -2 |
| PF2 FX | N | -61 | -61 | -61 |
| PF2 FY | N | -112 | -112 | -112 |
| PF2 FZ | N | 1299 | 1300 | 1300 |
| PF2 MX | N·m | -38 | -38 | -38 |
| PF2 MY | N·m | 801 | 817 | 803 |
| PF2 MZ | N·m | 145 | 146 | 145 |
| PF3 FX | N | 11 | 11 | 11 |
| PF3 FY | N | 61 | 61 | 61 |
| PF3 FZ | N | 240 | 237 | 240 |
| PF3 MX | N·m | -53 | -53 | -53 |
| PF3 MY | N·m | 7 | 7 | 7 |
| PF3 MZ | N·m | 5 | 5 | 5 |
| PF4 FX | N | -3 | -3 | -3 |
| PF4 FY | N | 6 | 6 | 6 |
| PF4 FZ | N | 679 | 679 | 679 |
| PF4 MX | N·m | 154 | 154 | 154 |
| PF4 MY | N·m | -885 | -887 | -885 |
| PF4 MZ | N·m | 11 | 11 | 11 |
| A1 FX | N | 2 | 4 | 4 |
| A1 FY | N | 17 | 16 | 16 |
| A1 FZ | N | 3985 | 3984 | 3987 |
| V1 FX | N | 0 | 0 | 0 |
| V1 FY | N | 0 | 0 | 0 |
| V1 FZ | N | 3458 | 3458 | 3458 |
| SN1 FX | N | 0 | 0 | 0 |
| SN1 FY | N | 0 | 0 | 0 |
| SN1 FZ | N | 0 | 0 | 0 |
| A2 FX | N | 63 | 60 | 60 |
| A2 FY | N | 117 | 118 | 117 |
| A2 FZ | N | 4480 | 4481 | 4482 |
| G2 FX | N | 0 | 0 | 0 |
| G2 FY | N | 0 | 0 | 0 |
| G2 FZ | N | 0 | 0 | 0 |
| V2 FX | N | 0 | 0 | 0 |
| V2 FY | N | 0 | 0 | 0 |
| V2 FZ | N | 5832 | 5832 | 5832 |
| SN3 FX | N | 0 | 0 | 0 |
| SN3 FY | N | 0 | 0 | 0 |
| SN3 FZ | N | 0 | 0 | 0 |
| G1 FX | N | 0 | 0 | 0 |
| G1 FY | N | 0 | 0 | 0 |
| G1 FZ | N | 0 | 0 | 0 |
| A3 FX | N | -12 | -11 | -12 |
| A3 FY | N | -85 | -85 | -85 |
| A3 FZ | N | 3056 | 3061 | 3057 |
| C1 FX | N | 0 | 0 | 0 |
| C1 FY | N | 0 | 0 | 0 |
| C1 FZ | N | 1180 | 1180 | 1180 |
| SN2 FX | N | 0 | 0 | 0 |
| SN2 FY | N | 0 | 0 | 0 |
| SN2 FZ | N | 0 | 0 | 0 |

## 6. Action des supports, cas 101

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF1 FX | N | 20271 | 20272 | 20270 |
| PF1 FY | N | 6762 | 6763 | 6761 |
| PF1 FZ | N | -506 | -504 | -507 |
| PF1 MX | N·m | -951 | -947 | -951 |
| PF1 MY | N·m | 549 | 532 | 549 |
| PF1 MZ | N·m | 13180 | 13181 | 13178 |
| PF2 FX | N | -3767 | -3771 | -3767 |
| PF2 FY | N | -6199 | -6206 | -6199 |
| PF2 FZ | N | -2209 | -2211 | -2208 |
| PF2 MX | N·m | -8099 | -8108 | -8099 |
| PF2 MY | N·m | -910 | -894 | -908 |
| PF2 MZ | N·m | 7219 | 7227 | 7220 |
| PF3 FX | N | -154 | -156 | -154 |
| PF3 FY | N | -7772 | -7777 | -7772 |
| PF3 FZ | N | 6055 | 6057 | 6056 |
| PF3 MX | N·m | 12772 | 12775 | 12772 |
| PF3 MY | N·m | -228 | -232 | -228 |
| PF3 MZ | N·m | -1646 | -1646 | -1646 |
| PF4 FX | N | -28 | -28 | -28 |
| PF4 FY | N | -1112 | -1113 | -1112 |
| PF4 FZ | N | 617 | 618 | 618 |
| PF4 MX | N·m | 251 | 251 | 251 |
| PF4 MY | N·m | -711 | -713 | -712 |
| PF4 MZ | N·m | -2951 | -2952 | -2951 |
| A1 FX | N | -1256 | -1255 | -1257 |
| A1 FY | N | 541 | 541 | 542 |
| A1 FZ | N | 4560 | 4555 | 4562 |
| V1 FX | N | 0 | 0 | 0 |
| V1 FY | N | 0 | 0 | 0 |
| V1 FZ | N | 3472 | 3472 | 3472 |
| SN1 FX | N | 0 | 0 | 0 |
| SN1 FY | N | 0 | 0 | 0 |
| SN1 FZ | N | 0 | 0 | 0 |
| A2 FX | N | -2092 | -2093 | -2093 |
| A2 FY | N | 154 | 154 | 154 |
| A2 FZ | N | 6992 | 6996 | 6994 |
| G2 FX | N | -2094 | -2096 | -2094 |
| G2 FY | N | 6978 | 6987 | 6979 |
| G2 FZ | N | 0 | 0 | 0 |
| V2 FX | N | 0 | 0 | 0 |
| V2 FY | N | 0 | 0 | 0 |
| V2 FZ | N | 7008 | 7009 | 7008 |
| SN3 FX | N | 0 | 0 | 0 |
| SN3 FY | N | 0 | 0 | 0 |
| SN3 FZ | N | 0 | 0 | 0 |
| G1 FX | N | -10880 | -10872 | -10878 |
| G1 FY | N | 647 | 651 | 647 |
| G1 FZ | N | -3198 | -3196 | -3198 |
| A3 FX | N | 0 | 0 | 0 |
| A3 FY | N | 0 | 0 | 0 |
| A3 FZ | N | 0 | 0 | 0 |
| C1 FX | N | 0 | 0 | 0 |
| C1 FY | N | 0 | 0 | 0 |
| C1 FZ | N | 1180 | 1180 | 1180 |
| SN2 FX | N | 0 | 0 | 0 |
| SN2 FY | N | 0 | 0 | 0 |
| SN2 FZ | N | 0 | 0 | 0 |

## 7. Efforts sismiques dans les supports, cas 70

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF1 FX | N | 3557 | 3533 | 3558 |
| PF1 FY | N | 2972 | 2969 | 2972 |
| PF1 FZ | N | 420 | 421 | 420 |
| PF1 MX | N·m | 245 | 246 | 245 |
| PF1 MY | N·m | 251 | 251 | 251 |
| PF1 MZ | N·m | 6537 | 6529 | 6538 |
| PF2 FX | N | 2567 | 2556 | 2568 |
| PF2 FY | N | 1807 | 1814 | 1807 |
| PF2 FZ | N | 3092 | 3096 | 3093 |
| PF2 MX | N·m | 1267 | 1272 | 1267 |
| PF2 MY | N·m | 8322 | 8330 | 8325 |
| PF2 MZ | N·m | 4457 | 4473 | 4459 |
| PF3 FX | N | 414 | 415 | 414 |
| PF3 FY | N | 3154 | 3150 | 3154 |
| PF3 FZ | N | 2691 | 2691 | 2692 |
| PF3 MX | N·m | 5374 | 5368 | 5375 |
| PF3 MY | N·m | 679 | 681 | 679 |
| PF3 MZ | N·m | 70 | 71 | 70 |
| PF4 FX | N | 345 | 346 | 345 |
| PF4 FY | N | 594 | 593 | 594 |
| PF4 FZ | N | 647 | 646 | 647 |
| PF4 MX | N·m | 106 | 108 | 106 |
| PF4 MY | N·m | 1472 | 1473 | 1473 |
| PF4 MZ | N·m | 1062 | 1061 | 1062 |
| A1 FX | N | 0 | 0 | 0 |
| A1 FY | N | 0 | 0 | 0 |
| A1 FZ | N | 928 | 929 | 928 |
| V1 FX | N | 0 | 0 | 0 |
| V1 FY | N | 0 | 0 | 0 |
| V1 FZ | N | 3 | 3 | 3 |
| SN1 FX | N | 0 | 0 | 0 |
| SN1 FY | N | 0 | 0 | 0 |
| SN1 FZ | N | 1785 | 1791 | 1786 |
| A2 FX | N | 0 | 0 | 0 |
| A2 FY | N | 0 | 0 | 0 |
| A2 FZ | N | 2778 | 2790 | 2779 |
| G2 FX | N | 0 | 0 | 0 |
| G2 FY | N | 3886 | 3884 | 3887 |
| G2 FZ | N | 0 | 0 | 0 |
| V2 FX | N | 0 | 0 | 0 |
| V2 FY | N | 0 | 0 | 0 |
| V2 FZ | N | 276 | 276 | 276 |
| SN3 FX | N | 0 | 0 | 0 |
| SN3 FY | N | 4587 | 4589 | 4588 |
| SN3 FZ | N | 0 | 0 | 0 |
| G1 FX | N | 3086 | 3076 | 3086 |
| G1 FY | N | 0 | 0 | 0 |
| G1 FZ | N | 0 | 0 | 0 |
| A3 FX | N | 0 | 0 | 0 |
| A3 FY | N | 0 | 0 | 0 |
| A3 FZ | N | 2845 | 2844 | 2846 |
| C1 FX | N | 0 | 0 | 0 |
| C1 FY | N | 0 | 0 | 0 |
| C1 FZ | N | 0 | 0 | 0 |
| SN2 FX | N | 475 | 476 | 475 |
| SN2 FY | N | 0 | 0 | 0 |
| SN2 FZ | N | 0 | 0 | 0 |

## 8. Contraintes aux dérivations, cas 100 : éq. (6)

Points 30 (té forgé), 50 (piquage renforcé), 80 (piquage non renforcé) ; les deux premières lignes de chaque point sont le collecteur, la troisième la dérivation.

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| tangent Z006–30, point 30 | MPa | 27.48 | 27.40 | 27.48 |
| tangent 30–Z007, point 30 | MPa | 27.39 | 27.31 | 27.39 |
| tangent Z014–50, point 50 | MPa | 20.75 | 20.76 | 20.75 |
| tangent 50–Z015, point 50 | MPa | 20.85 | 20.79 | 20.85 |
| tangent Z025–80, point 80 | MPa | 26.78 | 26.92 | 26.78 |
| tangent 80–Z026, point 80 | MPa | 26.78 | 26.92 | 26.78 |
| tangent 30–31, point 30 | MPa | 19.22 | 19.23 | 19.22 |
| tangent 50–51, point 50 | MPa | 16.19 | 16.18 | 16.19 |
| tangent 80–81, point 80 | MPa | 12.14 | 12.14 | 12.14 |

## 9. Contraintes aux dérivations, cas 200 : éq. (7) sans E_froid/E_chaud

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| tangent Z006–30, point 30 | MPa | 96.52 | 96.52 | 96.51 |
| tangent 30–Z007, point 30 | MPa | 10.35 | 10.35 | 10.34 |
| tangent Z014–50, point 50 | MPa | 14.53 | 14.54 | 14.53 |
| tangent 50–Z015, point 50 | MPa | 23.63 | 23.65 | 23.63 |
| tangent Z025–80, point 80 | MPa | 103.91 | 104.05 | 103.92 |
| tangent 80–Z026, point 80 | MPa | 103.91 | 104.05 | 103.92 |
| tangent 30–31, point 30 | MPa | 171.16 | 171.11 | 171.13 |
| tangent 50–51, point 50 | MPa | 42.17 | 42.18 | 42.16 |
| tangent 80–81, point 80 | MPa | 0.00 | 0.00 | 0.00 |

## 10. Contraintes aux dérivations, cas 510 : éq. (10) niveau C

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| tangent Z006–30, point 30 | MPa | 47.01 | 46.91 | 47.02 |
| tangent 30–Z007, point 30 | MPa | 34.82 | 34.76 | 34.82 |
| tangent Z014–50, point 50 | MPa | 41.60 | 41.67 | 41.61 |
| tangent 50–Z015, point 50 | MPa | 42.79 | 42.79 | 42.79 |
| tangent Z025–80, point 80 | MPa | 74.35 | 74.33 | 74.35 |
| tangent 80–Z026, point 80 | MPa | 69.37 | 69.32 | 69.38 |
| tangent 30–31, point 30 | MPa | 50.68 | 50.64 | 50.68 |
| tangent 50–51, point 50 | MPa | 45.91 | 45.95 | 45.92 |
| tangent 80–81, point 80 | MPa | 62.77 | 62.97 | 62.75 |

## 11. Fréquences propres

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| mode 1 | Hz | 4.92 | 4.91 | 4.92 |
| mode 2 | Hz | 6.16 | 6.15 | 6.16 |
| mode 3 | Hz | 7.50 | 7.49 | 7.50 |
| mode 4 | Hz | 9.06 | 9.05 | 9.05 |
| mode 5 | Hz | 11.22 | 11.19 | 11.21 |
| mode 6 | Hz | 12.78 | 12.73 | 12.78 |
| mode 7 | Hz | 14.13 | 14.04 | 14.12 |
| mode 8 | Hz | 17.65 | 17.58 | 17.64 |
| mode 9 | Hz | 21.09 | 20.95 | 21.08 |
| mode 10 | Hz | 22.28 | 22.08 | 22.27 |
| mode 11 | Hz | 22.99 | 22.79 | 22.98 |
| mode 12 | Hz | 24.81 | 24.74 | 24.80 |
| mode 13 | Hz | 29.37 | 29.18 | 29.36 |
| mode 14 | Hz | 31.87 | 31.34 | 31.85 |
| mode 15 | Hz | 32.34 | 31.66 | 32.32 |
| mode 16 | Hz | 32.54 | 32.21 | 32.52 |
| mode 17 | Hz | 36.64 | 36.34 | 36.62 |
| mode 18 | Hz | 40.70 | 40.03 | 40.68 |
| mode 19 | Hz | 44.12 | 44.10 | 44.10 |
| mode 20 | Hz | 45.33 | 45.29 | 45.31 |
| mode 21 | Hz | 46.62 | 46.57 | 46.60 |
| mode 22 | Hz | 47.78 | 47.71 | 47.77 |
| mode 23 | Hz | 58.93 | 58.59 | 58.91 |
| mode 24 | Hz | 59.76 | 59.27 | 59.73 |
| mode 25 | Hz | 60.86 | 60.50 | 60.82 |
| mode 26 | Hz | 63.59 | 63.77 | 63.55 |
| mode 27 | Hz | 71.93 | 71.57 | 71.90 |
| mode 28 | Hz | 79.88 | 77.72 | 79.84 |
| mode 29 | Hz | 81.00 | 80.01 | 80.97 |
| mode 30 | Hz | 84.29 | 83.78 | 84.25 |
| mode 31 | Hz | 91.88 | 91.65 | 91.84 |
| mode 32 | Hz | 94.92 | 94.63 | 94.86 |
| mode 33 | Hz | 95.93 | 95.40 | 95.88 |
| mode 34 | Hz | 98.83 | 98.83 | 98.78 |
| mode 35 | Hz | 99.49 | 99.16 | 99.44 |
| mode 36 | Hz | 103.91 | 103.42 | 103.86 |
