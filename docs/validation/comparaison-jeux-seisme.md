# Cas « NL-JEUX-SEISME » — comparaison avec le logiciel de référence

Fiche produite par `comparaison-listings.mjs` à partir du listing du jeu de données `nl-jeux-seisme.fre` (18 points, 17 éléments, 898 valeurs comparées).

- **Référence** : valeur du listing, relevée par `lire-listing.mjs` (fichiers `listings/*.json`).
- **Application** : calcul normal de l’application, poids réparti le long des éléments.
- **Même discrétisation** : même modèle, recoupé aux points de masse du listing, poids et masses concentrés en ces points (un coude compté pour moitié à chaque extrémité), coudes maillés à 2°. C’est le réglage par défaut du logiciel de référence (`LOAD MODEL : LUMPED BODY LOADS` dans son rapport P-1).
- Efforts : action du support sur la tuyauterie, repère global. Séisme : valeurs maximales sans signe.
- L’écart relatif d’un groupe est rapporté à sa plus grande valeur : rapporter une différence de 2 N à une réaction de 5 N n’aurait pas de sens.

## 1. Ce que montre la comparaison

1. **Essai 1 — jeux différents de chaque côté.** La convention des côtés est confirmée : le côté − (`D1`) et le côté + (`D2`) d’une carte `NRST` suivent le sens de sa direction, comme la saisie « − / + » de l’application. À froid seul B1 porte ; en service B1 est bridé à +2 mm (zone 4), B2 bute à +4 mm, B3, placé 3 mm sous le tube, est atteint (zone 1), B4 bute à +8 mm et non à 2 mm. Efforts à 0,5 % près dans le calcul normal, à 1 N près dans la même discrétisation.
2. **Essai 2 — séisme sur le modèle à supports non linéaires.** En dynamique, les quatre supports agissent dans les deux sens et sans jeu, quel que soit leur état en statique : déplacements, réactions et moments sismiques concordent à 0,4 % près (0,1 % dans la même discrétisation), et l’éq. (10) aux niveaux B, C et D à 0,02 %. Le cumul du poids d’un cas non linéaire et du séisme (`CSTR ME=3`) fonctionne.
3. **Essai 3 — module de l’analyse modale.** Avec `FREQ RF=2`, le modal et le séisme sont bien calculés au module à 300 °C : fréquences à 0,06 Hz près dans la même discrétisation. L’application calcule toujours le modal au module à froid ; la colonne « application » est obtenue ici en lui donnant 184 GPa à toute température (point 2 de QUESTIONS.md).
4. **Poids concentré.** Ce jeu de données garde `MP=100` (un point de masse par mètre) : l’écart du calcul normal sur le poids atteint 2 à 3 %, comme sur le cas « NL-APPUI-JEU », et disparaît dans la même discrétisation.

## 2. Synthèse par cas

| Cas | Grandeur | Valeurs | Plus grande valeur | Écart max, application | | Écart max, même discrétisation | |
|---|---|---:|---:|---:|---:|---:|---:|
| Cas 1 — poids, supports bilatéraux | déplacement | 54 | 0.915 mm | 0.017 mm | 1.86 % | 0.001 mm | 0.06 % |
| Cas 1 — poids, supports bilatéraux | support | 24 | 4210 N | 83 N | 1.97 % | 1 N | 0.03 % |
| Cas 1 — poids, supports bilatéraux | moment | 34 | 2496 N·m | 82 N·m | 3.28 % | 0 N·m | 0.02 % |
| Cas 1 — poids, supports bilatéraux | contrainte | 34 | 28.82 MPa | 0.28 MPa | 0.98 % | 0.00 MPa | 0.02 % |
| Cas 2 — dilatation, supports bilatéraux | déplacement | 54 | 19.675 mm | 0.008 mm | 0.04 % | 0.001 mm | 0.00 % |
| Cas 2 — dilatation, supports bilatéraux | support | 24 | 34827 N | 15 N | 0.04 % | 1 N | 0.00 % |
| Cas 2 — dilatation, supports bilatéraux | moment | 34 | 29535 N·m | 19 N·m | 0.06 % | 1 N·m | 0.00 % |
| Cas 2 — dilatation, supports bilatéraux | contrainte | 34 | 113.97 MPa | 0.22 MPa | 0.19 % | 0.04 MPa | 0.04 % |
| Cas 100 — poids seul à froid, non linéaire | déplacement | 54 | 4.287 mm | 0.034 mm | 0.80 % | 0.001 mm | 0.03 % |
| Cas 100 — poids seul à froid, non linéaire | support | 24 | 6219 N | 48 N | 0.78 % | 1 N | 0.01 % |
| Cas 100 — poids seul à froid, non linéaire | moment | 34 | 5859 N·m | 45 N·m | 0.77 % | 1 N·m | 0.02 % |
| Cas 100 — poids seul à froid, non linéaire | contrainte | 34 | 40.59 MPa | 0.16 MPa | 0.39 % | 0.01 MPa | 0.01 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | déplacement | 54 | 19.016 mm | 0.017 mm | 0.09 % | 0.001 mm | 0.00 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | support | 24 | 15338 N | 81 N | 0.53 % | 1 N | 0.01 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | moment | 34 | 16830 N·m | 31 N·m | 0.18 % | 1 N·m | 0.00 % |
| Cas 30 — séisme spectral, module à 300 °C | déplacement | 54 | 2.286 mm | 0.009 mm | 0.41 % | 0.001 mm | 0.03 % |
| Cas 30 — séisme spectral, module à 300 °C | support | 24 | 4576 N | 17 N | 0.37 % | 6 N | 0.13 % |
| Cas 30 — séisme spectral, module à 300 °C | moment | 34 | 4582 N·m | 18 N·m | 0.39 % | 1 N·m | 0.02 % |
| Cas 200 — étendue 101 − 100 | moment | 34 | 16599 N·m | 14 N·m | 0.09 % | 1 N·m | 0.01 % |
| Cas 200 — étendue 101 − 100 | contrainte | 34 | 70.73 MPa | 0.12 MPa | 0.16 % | 0.01 MPa | 0.01 % |
| Cas 400 — éq. (8), poids + pression + étendue | contrainte | 34 | 96.77 MPa | 0.13 MPa | 0.13 % | 0.01 MPa | 0.01 % |
| Cas 410 — éq. (10) niveau B | contrainte | 34 | 43.74 MPa | 0.17 MPa | 0.39 % | 0.01 MPa | 0.02 % |
| Cas 411 — éq. (10) niveau C | contrainte | 34 | 43.74 MPa | 0.17 MPa | 0.39 % | 0.01 MPa | 0.02 % |
| Cas 412 — éq. (10) niveau D | contrainte | 34 | 43.74 MPa | 0.17 MPa | 0.39 % | 0.01 MPa | 0.02 % |
| Fréquences propres | fréquence | 11 | 115.88 Hz | 1.38 Hz | 1.19 % | 0.06 Hz | 0.06 % |

## 3. Supports non linéaires, cas 100 (poids seul à froid)

Effort : celui de la tuyauterie sur le support, suivant la direction du support.

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| B1 actif (1) ou non (0) |  | 1 | 1 | 1 |
| B1 zone |  | 1 | 1 | 1 |
| B1 effort | N | -6219 | -6210 | -6220 |
| B2 actif (1) ou non (0) |  | 0 | 0 | 0 |
| B2 effort | N | 0 | 0 | 0 |
| B3 actif (1) ou non (0) |  | 0 | 0 | 0 |
| B3 effort | N | 0 | 0 | 0 |
| B4 actif (1) ou non (0) |  | 0 | 0 | 0 |
| B4 effort | N | 0 | 0 | 0 |

## 4. Supports non linéaires, cas 101 (poids + dilatation)

Zone 1 : contact du côté −, zone 4 : contact du côté +.

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| B1 actif (1) ou non (0) |  | 1 | 1 | 1 |
| B1 zone |  | 4 | 4 | 4 |
| B1 effort | N | 3518 | 3521 | 3518 |
| B2 actif (1) ou non (0) |  | 1 | 1 | 1 |
| B2 zone |  | 4 | 4 | 4 |
| B2 effort | N | 1590 | 1592 | 1590 |
| B3 actif (1) ou non (0) |  | 1 | 1 | 1 |
| B3 zone |  | 1 | 1 | 1 |
| B3 effort | N | -4532 | -4511 | -4532 |
| B4 actif (1) ou non (0) |  | 1 | 1 | 1 |
| B4 zone |  | 4 | 4 | 4 |
| B4 effort | N | 4277 | 4288 | 4278 |

## 5. Action des supports, cas 100

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF1 FX | N | -64 | -63 | -64 |
| PF1 FY | N | -37 | -36 | -37 |
| PF1 FZ | N | 794 | 799 | 794 |
| PF1 MX | N·m | -274 | -269 | -274 |
| PF1 MY | N·m | 167 | 165 | 167 |
| PF1 MZ | N·m | -101 | -99 | -101 |
| PF2 FX | N | 64 | 63 | 64 |
| PF2 FY | N | 37 | 36 | 37 |
| PF2 FZ | N | 3067 | 3073 | 3068 |
| PF2 MX | N·m | -5761 | -5809 | -5762 |
| PF2 MY | N·m | -1050 | -1039 | -1051 |
| PF2 MZ | N·m | 199 | 197 | 199 |
| B1 FX | N | 0 | 0 | 0 |
| B1 FY | N | 0 | 0 | 0 |
| B1 FZ | N | 6219 | 6210 | 6220 |
| B2 FX | N | 0 | 0 | 0 |
| B2 FY | N | 0 | 0 | 0 |
| B2 FZ | N | 0 | 0 | 0 |
| B3 FX | N | 0 | 0 | 0 |
| B3 FY | N | 0 | 0 | 0 |
| B3 FZ | N | 0 | 0 | 0 |
| B4 FX | N | 0 | 0 | 0 |
| B4 FY | N | 0 | 0 | 0 |
| B4 FZ | N | 0 | 0 | 0 |

## 6. Action des supports, cas 101

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF1 FX | N | 8359 | 8369 | 8359 |
| PF1 FY | N | 1986 | 1988 | 1986 |
| PF1 FZ | N | 8216 | 8220 | 8216 |
| PF1 MX | N·m | -6132 | -6132 | -6132 |
| PF1 MY | N·m | 15338 | 15350 | 15338 |
| PF1 MZ | N·m | 3225 | 3228 | 3225 |
| PF2 FX | N | -2492 | -2489 | -2492 |
| PF2 FY | N | -1986 | -1988 | -1986 |
| PF2 FZ | N | 851 | 871 | 851 |
| PF2 MX | N·m | -3953 | -4034 | -3953 |
| PF2 MY | N·m | -1403 | -1397 | -1403 |
| PF2 MZ | N·m | -12324 | -12321 | -12323 |
| B1 FX | N | 0 | 0 | 0 |
| B1 FY | N | 0 | 0 | 0 |
| B1 FZ | N | -3518 | -3521 | -3518 |
| B2 FX | N | -1590 | -1592 | -1590 |
| B2 FY | N | 0 | 0 | 0 |
| B2 FZ | N | 0 | 0 | 0 |
| B3 FX | N | 0 | 0 | 0 |
| B3 FY | N | 0 | 0 | 0 |
| B3 FZ | N | 4532 | 4511 | 4532 |
| B4 FX | N | -4277 | -4288 | -4278 |
| B4 FY | N | 0 | 0 | 0 |
| B4 FZ | N | 0 | 0 | 0 |

## 7. Efforts sismiques dans les supports, cas 30

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF1 FX | N | 199 | 201 | 199 |
| PF1 FY | N | 1854 | 1853 | 1854 |
| PF1 FZ | N | 349 | 346 | 349 |
| PF1 MX | N·m | 4576 | 4561 | 4577 |
| PF1 MY | N·m | 154 | 154 | 154 |
| PF1 MZ | N·m | 170 | 174 | 170 |
| PF2 FX | N | 206 | 205 | 204 |
| PF2 FY | N | 996 | 998 | 990 |
| PF2 FZ | N | 602 | 595 | 602 |
| PF2 MX | N·m | 572 | 563 | 572 |
| PF2 MY | N·m | 130 | 128 | 130 |
| PF2 MZ | N·m | 188 | 187 | 187 |
| B1 FX | N | 0 | 0 | 0 |
| B1 FY | N | 0 | 0 | 0 |
| B1 FZ | N | 752 | 749 | 753 |
| B2 FX | N | 725 | 726 | 722 |
| B2 FY | N | 0 | 0 | 0 |
| B2 FZ | N | 0 | 0 | 0 |
| B3 FX | N | 0 | 0 | 0 |
| B3 FY | N | 0 | 0 | 0 |
| B3 FZ | N | 1153 | 1136 | 1154 |
| B4 FX | N | 915 | 915 | 911 |
| B4 FY | N | 0 | 0 | 0 |
| B4 FZ | N | 0 | 0 | 0 |

## 8. Fréquences propres (module à 300 °C)

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| mode 1 | Hz | 9.07 | 9.09 | 9.06 |
| mode 2 | Hz | 17.24 | 17.38 | 17.23 |
| mode 3 | Hz | 21.70 | 21.80 | 21.69 |
| mode 4 | Hz | 52.83 | 53.18 | 52.81 |
| mode 5 | Hz | 55.51 | 55.53 | 55.48 |
| mode 6 | Hz | 73.96 | 73.70 | 73.92 |
| mode 7 | Hz | 79.37 | 79.95 | 79.32 |
| mode 8 | Hz | 82.45 | 83.44 | 82.40 |
| mode 9 | Hz | 86.06 | 86.87 | 86.01 |
| mode 10 | Hz | 97.59 | 98.01 | 97.54 |
| mode 11 | Hz | 115.88 | 117.26 | 115.82 |
