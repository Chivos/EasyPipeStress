# Cas « NL-JEUX-SEISME » — valeurs attendues

Valeurs calculées par EasyPipeStress (solveur non linéaire, RCC-M, module à chaud pour la dilatation) sur le modèle jumeau du jeu de données `nl-jeux-seisme.fre`. Le modèle est fourni dans `nl-jeux-seisme.json` (bouton Ouvrir de l’application).

Le jeu de données regroupe trois essais :

1. **Jeux dissymétriques** (§ 2 et 3) : la convention des côtés − et + d’un jeu, qui n’a encore été comparée à rien.
2. **Séisme sur le modèle à supports non linéaires** (§ 6) : en dynamique, les supports sont-ils tous comptés actifs et sans jeu ?
3. **Module de l’analyse modale** (§ 5) : la carte `FREQ` désigne le cas 2, à 300 °C ; les fréquences suivent-elles le module à chaud ?

## 1. Modèle

- Tube DN200 219,1 × 8,18 mm, P265GH, plein d’eau, sans calorifuge ; 300 °C, 3 MPa ; pesanteur suivant −Z.
- Tracé identique à celui du cas « NL-APPUI-JEU » : ancrage PF1 (0 ; 0 ; 0), montée de 3 m suivant +Z, coude R = 305 mm, 6 m suivant +X, coude R = 305 mm, 5 m suivant +Y, ancrage PF2.
- Quatre supports de raideur 1000 kN/mm, sans frottement :

| Support | Point | Direction | Jeu côté − / côté + (mm) | Rôle | Carte du jeu de données |
|---|---|---|---|---|---|
| B1 | 30 | Z | 0 / 2 | appui sous le tube (jeu nul) et bridage à 2 mm au-dessus | `NRST PT=30 DZ=1 … D1=0. K1=1000. D2=2. K4=1000.` |
| B2 | 30 | X | − / 4 | butée du seul côté +X, à 4 mm ; libre vers −X | `NRST PT=30 DX=1 … D1=0. K1=0. D2=4. K4=1000.` |
| B3 | 50 | Z | 3 / − | appui placé 3 mm sous le tube ; libre vers le haut | `NRST PT=50 DZ=1 … D1=-3. K1=1000.` |
| B4 | 50 | X | 2 / 8 | butée suivant X : jeu de 2 mm côté −X, de 8 mm côté +X | `NRST PT=50 DX=1 … D1=-2. K1=1000. D2=8. K4=1000.` |

Dans l’application, ces jeux se saisissent dans la colonne « Jeu » des réglages avancés : `0/2`, `-/4`, `3/-`, `2/8`. Le côté + est celui des coordonnées globales croissantes.

| Point du jeu de données | Nœud EasyPipeStress | Position |
|---|---|---|
| 10 | 10 | ancrage PF1 |
| 20 | 20A | début du coude 1 |
| 21 | 20B | fin du coude 1 |
| 30 | 30 | supports B1 et B2 |
| 40 | 40A | début du coude 2 |
| 41 | 40B | fin du coude 2 |
| 50 | 50 | supports B3 et B4 |
| 60 | 60 | ancrage PF2 |

Conventions : déplacements en mm dans le repère global ; efforts exercés **par la tuyauterie sur le support**, repère global.

## 2. Essai 1 — ce que les jeux doivent montrer

Chaque support change d’état entre le poids seul et le service :

| Support | Cas 100 (poids seul, 20 °C) | Cas 101 (poids + dilatation, 300 °C) |
|---|---|---|
| B1 | **en contact côté −Z** (DZ = -0.01 mm), 6.210 kN | **en contact côté +Z** (DZ = 2.00 mm), 3.521 kN |
| B2 | ouvert (DX = -0.18 mm), effort nul | **en contact côté +X** (DX = 4.00 mm), 1.592 kN |
| B3 | ouvert (DZ = -2.44 mm), effort nul | **en contact côté −Z** (DZ = -3.00 mm), 4.511 kN |
| B4 | ouvert (DX = -0.10 mm), effort nul | **en contact côté +X** (DX = 8.00 mm), 4.288 kN |

Itérations (calculs complets) : 1 pour le cas 100, 3 pour le cas 101.

Pour reconnaître une convention de côtés inversée, voici ce que donnerait le même calcul en échangeant les côtés − et + de chaque jeu (2/0, 4/−, −/3, 8/2) :

| Support | Cas 100, côtés échangés | Cas 101, côtés échangés |
|---|---|---|
| B1 | **en contact côté −Z** (DZ = -2.00 mm), 4.518 kN | **en contact côté +Z** (DZ = 0.00 mm), 4.066 kN |
| B2 | ouvert (DX = 0.42 mm), effort nul | ouvert (DX = -1.21 mm), effort nul |
| B3 | ouvert (DZ = -3.75 mm), effort nul | ouvert (DZ = -7.55 mm), effort nul |
| B4 | ouvert (DX = 0.18 mm), effort nul | **en contact côté +X** (DX = 2.02 mm), 21.720 kN |

Les deux tableaux diffèrent nettement sur chaque support : une inversion se verrait dès la lecture des réactions du cas 101.

## 3. Cas non linéaires 100 et 101

### Déplacements (mm)

| Point | 100 DX | DY | DZ | 101 DX | DY | DZ |
|---|---:|---:|---:|---:|---:|---:|
| 10 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| 20 | -0.131 | -0.179 | 0.000 | -5.238 | -2.870 | 10.017 |
| 21 | -0.183 | -0.228 | 0.065 | -4.154 | -4.276 | 10.760 |
| 30 | -0.183 | -0.134 | -0.006 | 4.002 | -11.798 | 2.004 |
| 40 | -0.183 | 0.000 | -4.133 | 15.878 | -19.018 | -7.621 |
| 41 | -0.178 | 0.000 | -4.253 | 16.190 | -17.475 | -7.333 |
| 50 | -0.099 | 0.000 | -2.441 | 8.004 | -11.166 | -3.005 |
| 60 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### Efforts sur les supports

Cas 100 — poids seul :

| Support | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---:|---:|---:|---:|---:|---:|
| PF1 (point 10) | 0.063 | 0.036 | -0.799 | 0.269 | -0.165 | 0.099 |
| PF2 (point 60) | -0.063 | -0.036 | -3.073 | 5.809 | 1.039 | -0.197 |
| B1 (point 30) | 0.000 | 0.000 | -6.210 | – | – | – |
| B2 (point 30) | 0.000 | 0.000 | 0.000 | – | – | – |
| B3 (point 50) | 0.000 | 0.000 | 0.000 | – | – | – |
| B4 (point 50) | 0.000 | 0.000 | 0.000 | – | – | – |

Cas 101 — poids + dilatation :

| Support | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---:|---:|---:|---:|---:|---:|
| PF1 (point 10) | -8.369 | -1.988 | -8.220 | 6.132 | -15.350 | -3.228 |
| PF2 (point 60) | 2.489 | 1.988 | -0.871 | 4.034 | 1.397 | 12.321 |
| B1 (point 30) | 0.000 | 0.000 | 3.521 | – | – | – |
| B2 (point 30) | 1.592 | 0.000 | 0.000 | – | – | – |
| B3 (point 50) | 0.000 | 0.000 | -4.511 | – | – | – |
| B4 (point 50) | 4.288 | 0.000 | 0.000 | – | – | – |

Somme des efforts verticaux dans les deux cas : -10.082 kN (poids total).

### Moments résultants √(MX² + MY² + MZ²) et étendue (kN·m)

| Point | Cas 100 | Cas 101 | Étendue 101 − 100 (cas 200) |
|---|---:|---:|---:|
| 10 | 0.331 | 16.841 | 16.614 |
| 20 | 0.507 | 7.933 | 8.252 |
| 21 | 0.395 | 8.347 | 8.306 |
| 30 | 5.215 | 3.682 | 8.620 |
| 40 | 0.943 | 8.321 | 8.273 |
| 41 | 1.171 | 6.790 | 6.804 |
| 50 | 1.044 | 6.914 | 6.862 |
| 60 | 5.905 | 13.039 | 12.648 |

L’étendue est le module de la différence des moments, composante par composante.

## 4. Contraintes RCC-M des cas statiques (MPa)

| Point | Éq. (6), cas 100 | Éq. (7) EasyPipeStress | Éq. (7) sans le facteur E_froid/E_chaud |
|---|---:|---:|---:|
| 10 | 21.25 | 64.13 | 58.13 |
| 20 | 23.33 | 77.65 | 70.39 |
| 21 | 22.62 | 78.16 | 70.85 |
| 30 | 38.34 | 33.28 | 30.16 |
| 40 | 26.12 | 77.85 | 70.56 |
| 41 | 27.58 | 64.03 | 58.03 |
| 50 | 23.74 | 26.49 | 24.01 |
| 60 | 40.75 | 48.82 | 44.25 |

EasyPipeStress ramène l’étendue au module à froid : éq. (7) = i·M_c·(E_froid/E_chaud)/Z, avec E_froid/E_chaud = 203/184 = 1.1033. Si le cas 200 du logiciel de référence ne porte pas ce facteur, comparer à la dernière colonne.

Admissibles : S_h = 118 MPa pour l’éq. (6), S_A = 177 MPa pour l’éq. (7).

## 5. Essai 3 — analyse modale : module du cas de référence

La carte `FREQ RF=2` désigne le cas 2, dont les conditions (`OPER CA=2`) sont à 300 °C. D’après l’aide en ligne, le modal est alors calculé avec le module à 300 °C (184 GPa) ; avec la carte `FREQ RF=1` du cas « NL-APPUI-JEU », il l’était à 20 °C (203 GPa).

| Mode | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Module à chaud, 184 GPa (attendu) | 9.09 | 17.38 | 21.80 | 53.18 | 55.53 | 73.70 | 79.95 | 83.44 |
| Module à froid, 203 GPa | 9.55 | 18.25 | 22.90 | 55.85 | 58.33 | 77.36 | 83.94 | 87.60 |
| Rapport | 0.9521 | 0.9523 | 0.9521 | 0.9522 | 0.9521 | 0.9527 | 0.9524 | 0.9526 |

Le rapport théorique est √(184/203) = 0.9521 : les fréquences au module à chaud sont plus basses de 4.8 %. L’application calcule toujours le modal au module à froid (deuxième ligne) ; la première ligne est obtenue en lui donnant 184 GPa à toute température.

Dans ces deux lignes, les quatre supports sont actifs dans les deux sens et sans jeu, comme le prévoit l’aide en ligne pour les cartes `NRST` en dynamique.

## 6. Essai 2 — séisme sur le modèle à supports non linéaires

Cas 30 : spectre d’essai identique suivant X, Y et Z, interpolation linéaire en fréquence, combinaison des modes et des directions en racine de la somme des carrés (`SU=3`), sans correction de masse manquante (`LO=1`), modes jusqu’à 100 Hz.

| Fréquence (Hz) | 0.5 | 3.0 | 12.0 | 25.0 | 33.0 | 100.0 |
|---|---:|---:|---:|---:|---:|---:|
| Accélération (g) | 0.10 | 0.60 | 0.60 | 0.25 | 0.20 | 0.20 |

### Les supports sont-ils actifs ?

Hypothèse de l’application, tirée de l’aide en ligne : en dynamique, un support non linéaire agit comme un blocage ordinaire de raideur `SP`, quel que soit son état en statique. Si le logiciel de référence ne retenait que les supports en contact à froid (B1 seul), les fréquences seraient celles de la dernière ligne :

| Mode | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---:|---:|---:|---:|---:|---:|
| Quatre supports actifs (attendu) | 9.09 | 17.38 | 21.80 | 53.18 | 55.53 | 73.70 |
| B1 seul actif | 7.12 | 8.42 | 9.20 | 21.08 | 31.19 | 31.37 |

Les deux lignes sont au module à chaud. L’écart sur le premier mode suffit à trancher.

### Déplacements sismiques (mm, valeurs maximales sans signe)

| Point | Module à chaud DX | DY | DZ | Module à froid DX | DY | DZ |
|---|---:|---:|---:|---:|---:|---:|
| 10 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| 20 | 0.009 | 1.936 | 0.001 | 0.008 | 1.755 | 0.001 |
| 21 | 0.001 | 2.270 | 0.012 | 0.001 | 2.057 | 0.010 |
| 30 | 0.001 | 2.020 | 0.001 | 0.001 | 1.831 | 0.001 |
| 40 | 0.003 | 0.132 | 0.528 | 0.003 | 0.120 | 0.462 |
| 41 | 0.074 | 0.005 | 0.455 | 0.067 | 0.004 | 0.397 |
| 50 | 0.001 | 0.003 | 0.001 | 0.001 | 0.003 | 0.001 |
| 60 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### Efforts sismiques sur les supports (valeurs maximales sans signe)

Module à chaud (attendu) :

| Support | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---:|---:|---:|---:|---:|---:|
| PF1 (point 10) | 0.201 | 1.853 | 0.346 | 4.561 | 0.154 | 0.174 |
| PF2 (point 60) | 0.205 | 0.998 | 0.595 | 0.563 | 0.128 | 0.187 |
| B1 (point 30) | 0.000 | 0.000 | 0.749 | – | – | – |
| B2 (point 30) | 0.726 | 0.000 | 0.000 | – | – | – |
| B3 (point 50) | 0.000 | 0.000 | 1.136 | – | – | – |
| B4 (point 50) | 0.915 | 0.000 | 0.000 | – | – | – |

Module à froid :

| Support | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---:|---:|---:|---:|---:|---:|
| PF1 (point 10) | 0.191 | 1.853 | 0.317 | 4.561 | 0.148 | 0.174 |
| PF2 (point 60) | 0.204 | 0.998 | 0.571 | 0.540 | 0.127 | 0.187 |
| B1 (point 30) | 0.000 | 0.000 | 0.708 | – | – | – |
| B2 (point 30) | 0.723 | 0.000 | 0.000 | – | – | – |
| B3 (point 50) | 0.000 | 0.000 | 1.081 | – | – | – |
| B4 (point 50) | 0.915 | 0.000 | 0.000 | – | – | – |

### Équation (10) : poids du cas 100 + pression + séisme (MPa)

Le même séisme est vérifié aux niveaux B, C et D (cas 410, 411, 412) ; seul l’admissible change. La contrainte est P·D_o/(4t_n) + 0,75i·(M_A + M_B)/Z, avec M_A du cas 100 et M_B du cas 30.

| Point | M_B, module à chaud (kN·m) | Éq. (10), module à chaud | M_B, module à froid (kN·m) | Éq. (10), module à froid |
|---|---:|---:|---:|---:|
| 10 | 4.567 | 37.23 | 4.567 | 37.23 |
| 20 | 0.239 | 24.86 | 0.234 | 24.83 |
| 21 | 0.528 | 25.99 | 0.526 | 25.98 |
| 30 | 1.544 | 43.74 | 1.532 | 43.69 |
| 40 | 0.964 | 32.29 | 0.962 | 32.28 |
| 41 | 1.015 | 34.07 | 1.015 | 34.07 |
| 50 | 1.129 | 27.69 | 1.087 | 27.55 |
| 60 | 0.607 | 42.87 | 0.585 | 42.80 |

Admissibles : 1,2·S_h = 141,6 MPa (niveau B), 1,8·S_h = 212,4 MPa (niveau C), 2,4·S_h = 283,2 MPa (niveau D).

### Niveau D : à relever dans la sortie du cas 412

Le RCC-M (édition 2012, C 3656) ajoute au niveau D deux inéquations que l’application vérifie depuis peu. Il serait utile de noter si le logiciel de référence les imprime, et avec quels admissibles :

- (10′) moments seuls, 0,75i·(M_A + M_B)/Z ≤ 1,9·S_h = 224,2 MPa, quand P·D_o/(2t_n) ≤ S_h : l’application trouve au plus 23.61 MPa (module à froid), au point 30 ;
- (10″) contrainte de pression, P·D_o/(2t_n) ≤ 2·S_h = 236 MPa : 40.18 MPa partout (tube unique).

## 7. Base linéaire (cas 1 et 2)

Dans ces cas, les quatre supports sont des blocages ordinaires, dans les deux sens et sans jeu. Ils servent à contrôler que les deux modèles sont identiques avant de regarder le reste.

### Déplacements (mm)

| Point | Cas 1 DX | DY | DZ | Cas 2 DX | DY | DZ |
|---|---:|---:|---:|---:|---:|---:|
| 10 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| 20 | 0.004 | -0.128 | -0.003 | -9.020 | -3.762 | 10.006 |
| 21 | 0.000 | -0.164 | 0.003 | -8.152 | -5.437 | 10.737 |
| 30 | 0.000 | -0.105 | -0.003 | -0.007 | -13.833 | 0.015 |
| 40 | 0.000 | -0.005 | -0.898 | 11.825 | -19.678 | -4.130 |
| 41 | -0.003 | 0.000 | -0.787 | 11.320 | -17.471 | -3.266 |
| 50 | 0.000 | 0.000 | -0.004 | 0.035 | -11.164 | -0.008 |
| 60 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### Efforts sur les supports

Cas 1 — poids :

| Support | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---:|---:|---:|---:|---:|---:|
| PF1 (point 10) | 0.024 | 0.019 | -2.298 | 0.199 | 0.027 | 0.064 |
| PF2 (point 60) | 0.007 | -0.019 | -0.133 | -0.393 | 0.111 | 0.007 |
| B1 (point 30) | 0.000 | 0.000 | -3.464 | – | – | – |
| B2 (point 30) | 0.007 | 0.000 | 0.000 | – | – | – |
| B3 (point 50) | 0.000 | 0.000 | -4.188 | – | – | – |
| B4 (point 50) | -0.039 | 0.000 | 0.000 | – | – | – |

Cas 2 — dilatation, efforts au module à chaud :

| Support | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---:|---:|---:|---:|---:|---:|
| PF1 (point 10) | -13.553 | -2.779 | -11.159 | 8.190 | -25.680 | -3.762 |
| PF2 (point 60) | -14.113 | 2.779 | 3.770 | -3.688 | -0.162 | -13.798 |
| B1 (point 30) | 0.000 | 0.000 | 14.896 | – | – | – |
| B2 (point 30) | -7.175 | 0.000 | 0.000 | – | – | – |
| B3 (point 50) | 0.000 | 0.000 | -7.507 | – | – | – |
| B4 (point 50) | 34.842 | 0.000 | 0.000 | – | – | – |

Si le logiciel de référence imprime les efforts du cas 2 ramenés au module à froid, les multiplier par 1.1033. Les butées B2 et B4 bloquent ici la dilatation suivant X dans les deux sens : les efforts du cas 2 sont grands, c’est attendu.
