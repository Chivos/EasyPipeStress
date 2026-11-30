# Cas « NL-COLLECTEUR » — valeurs attendues

Valeurs calculées par EasyPipeStress (solveur non linéaire, RCC-M, module à chaud pour la dilatation) sur l’exemple « Cas non linéaire – collecteur à trois dérivations, ressorts, auto-bloquants ». À comparer aux résultats du jeu de données `nl-collecteur.fre`. Fiche et jeux de données produits par `valeurs-attendues-collecteur.mjs`.

Ce que le cas ajoute aux précédents :

- **trois types de dérivation** sur le même collecteur : té forgé, piquage renforcé, piquage non renforcé, tous à dérivation réduite (indice i, module Z de la dérivation) ;
- **supports à ressort** : deux supports variables et un support constant, dans les cas non linéaires ;
- **cinq supports non linéaires frottants** : trois appuis simples (dont un qui décolle) et deux butées à jeu (dont une à jeux différents de chaque côté) qui se ferment ;
- **dispositifs auto-bloquants** : libres en statique, actifs en modal et en séisme ;
- **séisme spectral** combiné au poids du cas non linéaire (éq. 10, niveau C).

## 1. Modèle

- P265GH, 300 °C, 3 MPa, tubes pleins d’eau, sans calorifuge ; pesanteur suivant −Z.
- Collecteur DN200 (219,1 × 8,18) : ancrage PF1 à l’origine, 13 m suivant +X, coude, 5 m suivant +Y, coude, montée de 3 m, coude, 2,5 m suivant +X, ancrage PF2. Coudes de rayon 305 mm.
- Dérivation 1, DN150 (168,3 × 7,11), au point 30 : 4 m suivant +Y avec un robinet de 150 kg, coude R = 229 mm, descente de 2,5 m, ancrage PF3.
- Dérivation 2, DN100 (114,3 × 6,02), au point 50 : montée de 1,2 m, coude R = 152 mm, 5 m suivant +Y, coude, 3 m suivant −X, ancrage PF4.
- Dérivation 3, purge DN80 (88,9 × 5,49), au point 80 : descente de 1,2 m avec un robinet de 40 kg, extrémité libre.
- Longueurs mesurées aux intersections des axes. Le tronçon de dérivation compris dans le collecteur (du centre à la paroi) est rigide dans les deux logiciels.

| Dérivation | Point | Type | Carte du jeu de données | Dans l’application |
|---|---|---|---|---|
| T1 | 30 | té forgé à souder (B16.9) DN200 × DN150 | `BRAN PT=31 TE=1 …` | Té forgé à souder |
| T2 | 50 | piquage renforcé DN200 × DN100, renfort de 8 mm | `BRAN PT=51 TE=3 PD=8. …` | Té de fabrication renforcé, renfort 8 mm |
| T3 | 80 | piquage non renforcé DN200 × DN80 | `BRAN PT=81 TE=3 …` | Té de fabrication non renforcé |

| Support | Point | Rôle | Carte du jeu de données |
|---|---|---|---|
| PF1 | 10 | ancrage | `ANCH PT=10` |
| PF2 | 110 | ancrage | `ANCH PT=110` |
| PF3 | 37 | ancrage | `ANCH PT=37` |
| PF4 | 57 | ancrage | `ANCH PT=57` |
| A1 | 20 | appui simple frottant | `NRST PT=20 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3` |
| A2 | 60 | appui simple frottant | `NRST PT=60 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3` |
| G2 | 60 | butée Y, jeu de 3 mm côté − et de 8 mm côté +, frottante | `NRST PT=60 DY=1 SP=1000. D1=-3. K1=1000. D2=8. K4=1000. MU=0.3` |
| A3 | 34 | appui simple frottant | `NRST PT=34 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3` |
| G1 | 32 | butée X, jeu de 10 mm de chaque côté, frottante | `NRST PT=32 DX=1 SP=1000. D1=-10. K1=1000. D2=10. K4=1000. MU=0.3` |
| V1 | 40 | support variable, 150 N/mm | `VSUP PT=40 DZ=1 FO=3.460 SP=0.150` |
| V2 | 85 | support variable, 100 N/mm | `VSUP PT=85 DZ=1 FO=5.830 SP=0.100` |
| C1 | 54 | support constant | `CSUP PT=54 DZ=1 FO=1.180` |
| SN1 | 40 | auto-bloquant vertical | `SNUB PT=40 DZ=1 SP=100.` |
| SN2 | 54 | auto-bloquant suivant X | `SNUB PT=54 DX=1 SP=100.` |
| SN3 | 95 | auto-bloquant suivant Y | `SNUB PT=95 DY=1 SP=100.` |

Appuis et butées : raideur 1000 kN/mm, frottement μ = 0,3. Auto-bloquants : 100 kN/mm. Les précharges des supports à ressort sont le poids repris quand ces trois supports sont bloqués verticalement.

| Point du jeu de données | Nœud EasyPipeStress | Position |
|---|---|---|
| 10 | 10 | ancrage PF1 |
| 20 | 20 | appui A1 |
| 30 | 30 | té forgé T1 |
| 40 | 40 | support variable V1, auto-bloquant SN1 |
| 50 | 50 | piquage renforcé T2 |
| 60 | 60 | appui A2, butée G2 |
| 70 | 70A | début du coude |
| 71 | 70B | fin du coude |
| 80 | 80 | piquage non renforcé T3 |
| 85 | 85 | support variable V2 |
| 90 | 90A | début du coude |
| 91 | 90B | fin du coude |
| 95 | 95 | auto-bloquant SN3 |
| 100 | 100A | début du coude |
| 101 | 100B | fin du coude |
| 110 | 110 | ancrage PF2 |
| 32 | 32 | dérivation 1 : butée G1, entrée du robinet |
| 33 | 33 | sortie du robinet |
| 34 | 34 | appui A3 |
| 35 | 35A | début du coude |
| 36 | 35B | fin du coude |
| 37 | 37 | ancrage PF3 |
| 52 | 52A | dérivation 2 : début du coude |
| 53 | 52B | fin du coude |
| 54 | 54 | support constant C1, auto-bloquant SN2 |
| 55 | 55A | début du coude |
| 56 | 55B | fin du coude |
| 57 | 57 | ancrage PF4 |
| 82 | 82 | dérivation 3 : entrée du robinet de purge |
| 83 | 83 | sortie du robinet de purge |
| 84 | 84 | extrémité libre |

**Conventions de cette fiche** : déplacements en mm dans le repère global ; efforts = action **du support sur la tuyauterie**, repère global, comme les imprime le logiciel de référence (signe opposé à celui affiché par l’application et par les fiches des cas précédents).

**Poids concentré.** Le logiciel de référence concentre le poids aux points de masse, l’application le répartit. Avec `MP=400` les points de masse sont espacés de 0,35 à 0,53 m selon le diamètre : attendre des écarts de 0,1 à 0,5 % sur les flèches et les réactions de poids, davantage en relatif sur les très petites valeurs (2 % avec `MP=100` sur le cas « NL-APPUI-JEU », voir `comparaison.md`). Les grandeurs gouvernées par la dilatation n’en dépendent presque pas.

## 2. Ce que le cas doit montrer

### Supports non linéaires

| Support | Cas 100 (poids seul, 20 °C) | Cas 101 (poids + dilatation, 300 °C) |
|---|---|---|
| A1, appui simple frottant | en contact, 3.984 kN | en contact, 4.555 kN |
| A1, frottement | adhère, 0.017 kN pour 1.195 kN admis | **glisse**, 1.367 kN (= μ·R), déplacement 8.1 mm |
| A2, appui simple frottant | en contact, 4.481 kN | en contact, 6.996 kN |
| A2, frottement | adhère, 0.132 kN pour 1.344 kN admis | **glisse**, 2.099 kN (= μ·R), déplacement 40.9 mm |
| G2, butée Y | jeu ouvert (DY = 0.00 mm), effort nul | **jeu rattrapé côté −Y** (DY = -3.01 mm), 6.987 kN |
| G2, frottement | sans objet, le support n’agit pas | **glisse**, 2.096 kN (= μ·R), déplacement 40.8 mm |
| A3, appui simple frottant | en contact, 3.061 kN | **décollé** de 7.20 mm, effort nul |
| A3, frottement | adhère, 0.086 kN pour 0.918 kN admis | sans objet, le support n’agit pas |
| G1, butée X | jeu ouvert (DX = 0.00 mm), effort nul | **jeu rattrapé côté +X** (DX = 10.01 mm), 10.872 kN |
| G1, frottement | sans objet, le support n’agit pas | **glisse**, 3.262 kN (= μ·R), déplacement 2.2 mm |

Itérations (calculs complets) : 2 pour le cas 100, 3 pour le cas 101.

Direction des forces de frottement dans le cas 101 (force exercée par le support sur la tuyauterie, opposée au glissement) :

- A1 : (-0.918 ; 0.396 ; 0.000)
- A2 : (-0.997 ; 0.073 ; 0.000)
- G2 : (-1.000 ; 0.000 ; 0.000)
- G1 : (0.000 ; 0.199 ; -0.980)

À froid (cas 100), les forces d’adhérence sont petites et dépendent de la raideur d’adhérence, différente dans les deux logiciels : n’y comparer que l’ordre de grandeur.

### Supports à ressort

| Support | Précharge (kN) | Raideur (N/mm) | DZ cas 100 (mm) | Effort cas 100 (kN) | DZ cas 101 (mm) | Effort cas 101 (kN) | Variation |
|---|---:|---:|---:|---:|---:|---:|---:|
| V1 | 3.460 | 150 | 0.01 | 3.458 | -0.08 | 3.472 | 0.4 % |
| V2 | 5.830 | 100 | -0.02 | 5.832 | -11.79 | 7.009 | 20.2 % |
| C1 | 1.180 | – | 0.03 | 1.180 | 3.08 | 1.180 | 0.0 % |

Effort d’un support variable = précharge − raideur × DZ ; le support constant garde sa précharge.

### Dispositifs auto-bloquants

Libres dans les cas 1, 2, 100 et 101 (effort nul) ; déplacement de leur point suivant leur direction dans le cas 101, c’est-à-dire la course à prévoir :

| Dispositif | Point | Direction | Déplacement cas 101 (mm) | Effort sismique, cas 70 (kN) |
|---|---|---|---:|---:|
| SN1 | 40 | Z | -0.08 | 1.805 |
| SN2 | 54 | X | 24.88 | 0.472 |
| SN3 | 95 | Y | 9.61 | 4.611 |

## 3. Cas non linéaires 100 et 101

### Déplacements (mm)

| Point | 100 DX | DY | DZ | 101 DX | DY | DZ |
|---|---:|---:|---:|---:|---:|---:|
| 10 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 20 | 0.00 | 0.00 | 0.00 | 7.41 | -3.19 | 0.00 |
| 30 | 0.00 | 0.00 | -0.36 | 14.82 | -6.01 | -0.49 |
| 40 | 0.00 | 0.01 | 0.01 | 24.11 | -5.02 | -0.08 |
| 50 | 0.00 | 0.02 | 0.12 | 33.40 | -3.89 | 0.18 |
| 60 | 0.00 | 0.00 | 0.00 | 40.83 | -3.01 | -0.01 |
| 70 | 0.00 | -0.03 | -0.98 | 47.13 | -2.26 | -1.02 |
| 71 | -0.01 | -0.02 | -1.14 | 46.74 | -0.10 | -1.87 |
| 80 | -0.28 | -0.02 | -0.31 | 23.21 | 9.92 | -9.83 |
| 85 | -0.39 | -0.02 | -0.02 | 14.02 | 13.64 | -11.79 |
| 90 | -0.46 | -0.02 | -0.02 | 8.08 | 16.22 | -12.65 |
| 91 | -0.41 | 0.00 | -0.05 | 4.41 | 16.46 | -11.10 |
| 95 | -0.19 | 0.03 | -0.05 | -2.11 | 9.61 | -6.66 |
| 100 | -0.03 | 0.03 | -0.05 | -8.29 | 2.46 | -2.22 |
| 101 | 0.00 | 0.03 | -0.07 | -8.17 | 1.23 | -0.40 |
| 110 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 32 | 0.00 | 0.00 | -0.35 | 10.01 | -0.44 | 2.21 |
| 33 | 0.00 | 0.00 | -0.27 | 8.18 | 1.05 | 3.44 |
| 34 | 0.00 | 0.00 | 0.00 | 3.56 | 5.13 | 7.20 |
| 35 | 0.00 | 0.00 | 0.01 | 0.81 | 7.99 | 9.36 |
| 36 | 0.00 | -0.01 | 0.00 | 0.14 | 8.38 | 8.44 |
| 37 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 52 | 0.02 | -0.02 | 0.12 | 33.35 | -3.64 | 4.08 |
| 53 | 0.04 | -0.04 | 0.14 | 33.03 | -3.08 | 4.64 |
| 54 | 0.02 | -0.04 | 0.03 | 24.88 | 5.66 | 3.08 |
| 55 | 0.00 | -0.04 | -2.69 | 12.18 | 14.39 | -1.66 |
| 56 | 0.00 | -0.03 | -2.69 | 10.61 | 13.93 | -1.84 |
| 57 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 82 | -0.57 | 0.23 | -0.31 | 25.62 | 8.29 | -12.44 |
| 83 | -0.67 | 0.32 | -0.31 | 26.48 | 7.71 | -13.37 |
| 84 | -0.77 | 0.42 | -0.31 | 27.34 | 7.13 | -14.30 |

### Action des supports sur la tuyauterie

Cas 100 — poids seul :

| Support | Point | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---|---:|---:|---:|---:|---:|---:|
| PF1 | 10 | 0.001 | -0.004 | -0.238 | 0.085 | 0.363 | -0.002 |
| PF2 | 110 | -0.061 | -0.112 | 1.300 | -0.038 | 0.817 | 0.146 |
| PF3 | 37 | 0.011 | 0.061 | 0.237 | -0.053 | 0.007 | 0.005 |
| PF4 | 57 | -0.003 | 0.006 | 0.679 | 0.154 | -0.887 | 0.011 |
| A1 | 20 | 0.004 | 0.016 | 3.984 | – | – | – |
| A2 | 60 | 0.060 | 0.118 | 4.481 | – | – | – |
| G2 | 60 | 0.000 | 0.000 | 0.000 | – | – | – |
| A3 | 34 | -0.011 | -0.085 | 3.061 | – | – | – |
| G1 | 32 | 0.000 | 0.000 | 0.000 | – | – | – |
| V1 | 40 | 0.000 | 0.000 | 3.458 | – | – | – |
| V2 | 85 | 0.000 | 0.000 | 5.832 | – | – | – |
| C1 | 54 | 0.000 | 0.000 | 1.180 | – | – | – |
| SN1 | 40 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN2 | 54 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN3 | 95 | 0.000 | 0.000 | 0.000 | – | – | – |

Cas 101 — poids + dilatation :

| Support | Point | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---|---:|---:|---:|---:|---:|---:|
| PF1 | 10 | 20.272 | 6.763 | -0.503 | -0.947 | 0.530 | 13.181 |
| PF2 | 110 | -3.771 | -6.206 | -2.211 | -8.108 | -0.893 | 7.227 |
| PF3 | 37 | -0.156 | -7.777 | 6.058 | 12.776 | -0.232 | -1.646 |
| PF4 | 57 | -0.028 | -1.113 | 0.618 | 0.251 | -0.713 | -2.952 |
| A1 | 20 | -1.255 | 0.541 | 4.554 | – | – | – |
| A2 | 60 | -2.093 | 0.154 | 6.996 | – | – | – |
| G2 | 60 | -2.096 | 6.987 | 0.000 | – | – | – |
| A3 | 34 | 0.000 | 0.000 | -0.001 | – | – | – |
| G1 | 32 | -10.872 | 0.651 | -3.196 | – | – | – |
| V1 | 40 | 0.000 | 0.000 | 3.472 | – | – | – |
| V2 | 85 | 0.000 | 0.000 | 7.009 | – | – | – |
| C1 | 54 | 0.000 | 0.000 | 1.180 | – | – | – |
| SN1 | 40 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN2 | 54 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN3 | 95 | 0.000 | 0.000 | 0.000 | – | – | – |

Somme des efforts verticaux : 23.976 kN dans le cas 100 et 23.976 kN dans le cas 101 (poids total).

## 4. Dérivations : indices, modules et contraintes

Chaque branche est vérifiée au point d’intersection des axes, avec son propre moment. Indice i du collecteur pour les trois branches ; module Z = π·r²·tₙ pour le collecteur et Z = π·r′ₘ²·tₛ pour la dérivation réduite, avec tₛ = min(tₙ du collecteur ; i × tₙ de la dérivation).

| Dérivation | Branche | i | 0,75 i | Z (mm³) |
|---|---|---:|---:|---:|
| T1, té forgé | collecteur, côté amont | 1.843 | 1.382 | 285811 |
| T1, té forgé | collecteur, côté aval | 1.843 | 1.382 | 285811 |
| T1, té forgé | dérivation | 1.843 | 1.382 | 166924 |
| T2, piquage renforcé | collecteur, côté amont | 2.549 | 1.911 | 285811 |
| T2, piquage renforcé | collecteur, côté aval | 2.549 | 1.911 | 285811 |
| T2, piquage renforcé | dérivation | 2.549 | 1.911 | 75325 |
| T3, piquage non renforcé | collecteur, côté amont | 4.948 | 3.711 | 285811 |
| T3, piquage non renforcé | collecteur, côté aval | 4.948 | 3.711 | 285811 |
| T3, piquage non renforcé | dérivation | 4.948 | 3.711 | 44697 |

Formules de la figure C 3680.1 : i = 0,9/h^(2/3), avec h = 4,4·tₙ/r (té forgé), h = (tₙ + tₑ/2)^(5/2)/(r·tₙ^(3/2)) (piquage renforcé, tₑ = 8 mm) et h = tₙ/r (piquage non renforcé), r et tₙ du collecteur.

### Moments (N·m) et contraintes (MPa) aux dérivations

| Dérivation | Branche | M_A cas 100 | Éq. (6) cas 100 | M_C étendue 101 − 100 | Éq. (7) sans E_froid/E_chaud | Éq. (7) EasyPipeStress | M_B séisme | Éq. (10) poids du cas 100 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| T1 | collecteur, côté amont | 1512 | 27.40 | 16515 | 96.52 | 106.49 | 4037 | 46.92 |
| T1 | collecteur, côté aval | 1493 | 27.31 | 1770 | 10.35 | 11.41 | 1523 | 34.67 |
| T1 | dérivation | 179 | 19.23 | 17100 | 171.11 | 188.78 | 3792 | 50.63 |
| T2 | collecteur, côté amont | 100 | 20.76 | 1798 | 14.54 | 16.04 | 3116 | 41.60 |
| T2 | collecteur, côté aval | 105 | 20.79 | 2926 | 23.65 | 26.09 | 3276 | 42.70 |
| T2 | dérivation | 76 | 16.18 | 1376 | 42.19 | 46.54 | 1146 | 45.26 |
| T3 | collecteur, côté amont | 526 | 26.92 | 6630 | 104.05 | 114.79 | 3650 | 74.31 |
| T3 | collecteur, côté aval | 526 | 26.92 | 6630 | 104.05 | 114.79 | 3263 | 69.30 |
| T3 | dérivation | 0 | 12.14 | 0 | 0.00 | 0.00 | 611 | 62.88 |

L’application ramène l’étendue au module à froid (E_froid/E_chaud = 203/184 = 1.1033, RCC-M C 3672.3) ; le logiciel de référence ne le fait pas pour une étendue entre deux cas non linéaires (cas 200) : comparer le cas 200 à la colonne « sans E_froid/E_chaud ».

### Points les plus chargés

| Équation | Cas du jeu de données | Point | Composant | Contrainte (MPa) | Admissible (MPa) | Taux |
|---|---|---|---|---:|---:|---:|
| (6) poids + pression | 100 | 57 | Tube | 30.48 | 118.0 | 0.258 |
| (7) étendue, sans E_froid/E_chaud | 200 | 30 | Té 30 | 171.11 | 177.0 | 0.967 |
| (7) étendue, EasyPipeStress | – | 30 | Té 30 | 188.78 | 177.0 | 1.067 |
| (8) poids + pression + étendue, EasyPipeStress | – | 30 | Té 30 | 208.02 | 295.0 | 0.705 |
| (10) niveau C, poids du cas 100 | 510 | 80 | Té 80 | 74.31 | 212.4 | 0.350 |
| (10) niveau C, poids du cas 1 | 500 | 80 | Té 80 | 74.34 | 212.4 | 0.350 |

Admissibles : S_h = 118 MPa pour l’éq. (6), S_A = 177 MPa pour l’éq. (7), S_h + S_A = 295 MPa pour l’éq. (8), 1,8·S_h = 212,4 MPa pour l’éq. (10) au niveau C. L’application ne joue l’éq. (8) qu’aux points où l’éq. (7) est dépassée ; le cas 400 du jeu de données la donne partout, sans le facteur E_froid/E_chaud sur l’étendue.

## 5. Base linéaire (cas 1 et 2) et analyse modale

Dans les cas 1 et 2, les cinq supports non linéaires sont des blocages ordinaires, dans les deux sens, sans jeu ni frottement ; les supports variables agissent par leur raideur (et leur précharge dans le cas 1), le support constant par sa précharge dans le cas 1 ; les auto-bloquants sont libres. Ces cas servent à contrôler que les deux modèles sont identiques avant de regarder le reste.

### Déplacements (mm)

| Point | Cas 1 DX | DY | DZ | Cas 2 DX | DY | DZ |
|---|---:|---:|---:|---:|---:|---:|
| 20 | 0.00 | 0.02 | 0.00 | 7.36 | -5.13 | -0.01 |
| 30 | 0.00 | 0.04 | -0.36 | 14.72 | -6.40 | -2.05 |
| 40 | 0.00 | 0.05 | 0.01 | 24.02 | -0.50 | -2.29 |
| 50 | 0.00 | 0.04 | 0.12 | 33.32 | 0.56 | -1.11 |
| 60 | 0.00 | 0.00 | 0.00 | 40.76 | -0.01 | 0.00 |
| 70 | 0.00 | -0.04 | -0.98 | 47.07 | -0.63 | 0.96 |
| 80 | -0.28 | -0.04 | -0.31 | 24.50 | 11.35 | -9.56 |
| 85 | -0.38 | -0.04 | -0.02 | 15.66 | 15.07 | -11.99 |
| 90 | -0.45 | -0.04 | -0.02 | 9.94 | 17.65 | -12.92 |
| 95 | -0.19 | 0.02 | -0.05 | -1.25 | 10.47 | -6.87 |
| 100 | -0.03 | 0.02 | -0.05 | -8.16 | 2.85 | -2.42 |
| 32 | 0.00 | 0.04 | -0.35 | 0.05 | -0.84 | -4.30 |
| 34 | 0.01 | 0.04 | 0.00 | -10.80 | 4.72 | 0.04 |
| 54 | 0.03 | -0.02 | 0.03 | 25.83 | 11.10 | 2.07 |
| 84 | -0.76 | 0.40 | -0.31 | 29.85 | 7.83 | -14.03 |

### Action des supports sur la tuyauterie

Cas 1 — poids :

| Support | Point | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---|---:|---:|---:|---:|---:|---:|
| PF1 | 10 | 0.043 | -0.030 | -0.240 | 0.085 | 0.364 | -0.071 |
| PF2 | 110 | -0.061 | -0.109 | 1.301 | -0.033 | 0.821 | 0.140 |
| PF3 | 37 | 0.004 | 0.026 | 0.269 | 0.007 | -0.006 | 0.005 |
| PF4 | 57 | -0.003 | 0.004 | 0.679 | 0.154 | -0.887 | 0.007 |
| A1 | 20 | 0.000 | 0.000 | 3.988 | – | – | – |
| A2 | 60 | 0.000 | 0.000 | 4.481 | – | – | – |
| G2 | 60 | 0.000 | 0.109 | 0.000 | – | – | – |
| A3 | 34 | 0.000 | 0.000 | 3.028 | – | – | – |
| G1 | 32 | 0.017 | 0.000 | 0.000 | – | – | – |
| V1 | 40 | 0.000 | 0.000 | 3.458 | – | – | – |
| V2 | 85 | 0.000 | 0.000 | 5.832 | – | – | – |
| C1 | 54 | 0.000 | 0.000 | 1.180 | – | – | – |
| SN1 | 40 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN2 | 54 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN3 | 95 | 0.000 | 0.000 | 0.000 | – | – | – |

Cas 2 — dilatation, efforts au module à chaud (tels qu’imprimés) :

| Support | Point | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---|---:|---:|---:|---:|---:|---:|
| PF1 | 10 | 44.057 | 14.393 | -4.558 | 2.147 | 2.877 | 23.427 |
| PF2 | 110 | -3.835 | -6.453 | -3.532 | -8.512 | -1.320 | 7.945 |
| PF3 | 37 | 7.269 | -13.003 | 34.006 | 17.170 | 15.100 | -0.364 |
| PF4 | 57 | 0.082 | -1.697 | -0.029 | 0.061 | 0.108 | -4.209 |
| A1 | 20 | 0.000 | 0.000 | 10.719 | – | – | – |
| A2 | 60 | 0.000 | 0.000 | 2.774 | – | – | – |
| G2 | 60 | 0.000 | 6.761 | 0.000 | – | – | – |
| A3 | 34 | 0.000 | 0.000 | -40.923 | – | – | – |
| G1 | 32 | -47.574 | 0.000 | 0.000 | – | – | – |
| V1 | 40 | 0.000 | 0.000 | 0.343 | – | – | – |
| V2 | 85 | 0.000 | 0.000 | 1.199 | – | – | – |
| C1 | 54 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN1 | 40 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN2 | 54 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN3 | 95 | 0.000 | 0.000 | 0.000 | – | – | – |

Les butées G1 et G2 bloquent ici la dilatation dans les deux sens, sans jeu : les efforts du cas 2 sont grands, c’est attendu.

### Fréquences propres (Hz)

| Mode | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| f (Hz) | 4.91 | 6.15 | 7.49 | 9.05 | 11.19 | 12.73 | 14.04 | 17.58 | 20.95 | 22.08 |

| Mode | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| f (Hz) | 22.79 | 24.74 | 29.18 | 31.34 | 31.66 | 32.21 | 36.34 | 40.03 | 44.10 | 45.29 |

Module à froid (carte `FREQ RF=1`) ; 35 modes jusqu’à 100 Hz. En dynamique, les cinq supports non linéaires agissent dans les deux sens et sans jeu, les trois auto-bloquants sont actifs, les supports variables agissent par leur raideur ; le frottement n’intervient pas.

## 6. Séisme (cas 70) et équation (10)

Spectre à 5 %, identique suivant X et Y, multiplié par 2/3 suivant Z ; interpolation linéaire ; combinaison CQC des modes, racine de la somme des carrés des directions ; modes jusqu’à 100 Hz et correction de masse manquante.

| Fréquence (Hz) | 0.5 | 1.0 | 2.0 | 3.0 | 8.0 | 15.0 | 33.0 | 50.0 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Accélération (g) | 0.10 | 0.25 | 0.60 | 1.00 | 1.00 | 0.55 | 0.30 | 0.30 |

### Déplacements sismiques (mm, valeurs maximales sans signe)

| Point | Cas 70 DX | DY | DZ |
|---|---:|---:|---:|
| 20 | 0.01 | 1.52 | 0.00 |
| 30 | 0.01 | 3.57 | 0.16 |
| 40 | 0.02 | 4.36 | 0.02 |
| 50 | 0.02 | 2.62 | 0.73 |
| 60 | 0.02 | 0.00 | 0.00 |
| 70 | 0.03 | 2.08 | 2.27 |
| 80 | 8.35 | 2.54 | 2.52 |
| 85 | 10.92 | 2.54 | 2.76 |
| 90 | 12.53 | 2.54 | 3.16 |
| 95 | 6.35 | 0.05 | 3.43 |
| 100 | 1.05 | 1.38 | 3.43 |
| 32 | 0.00 | 3.57 | 0.14 |
| 34 | 0.36 | 3.56 | 0.00 |
| 54 | 0.00 | 3.60 | 4.30 |
| 84 | 12.65 | 3.98 | 2.53 |

### Efforts sismiques dans les supports (valeurs maximales sans signe)

| Support | Point | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |
|---|---|---:|---:|---:|---:|---:|---:|
| PF1 | 10 | 3.674 | 2.969 | 0.426 | 0.243 | 0.255 | 6.531 |
| PF2 | 110 | 2.552 | 1.825 | 3.097 | 1.274 | 8.331 | 4.490 |
| PF3 | 37 | 0.440 | 3.151 | 2.692 | 5.370 | 0.724 | 0.080 |
| PF4 | 57 | 0.344 | 0.588 | 0.642 | 0.104 | 1.470 | 1.055 |
| A1 | 20 | 0.000 | 0.000 | 0.947 | – | – | – |
| A2 | 60 | 0.000 | 0.000 | 2.788 | – | – | – |
| G2 | 60 | 0.000 | 3.910 | 0.000 | – | – | – |
| A3 | 34 | 0.000 | 0.000 | 2.847 | – | – | – |
| G1 | 32 | 3.096 | 0.000 | 0.000 | – | – | – |
| V1 | 40 | 0.000 | 0.000 | 0.003 | – | – | – |
| V2 | 85 | 0.000 | 0.000 | 0.276 | – | – | – |
| C1 | 54 | 0.000 | 0.000 | 0.000 | – | – | – |
| SN1 | 40 | 0.000 | 0.000 | 1.805 | – | – | – |
| SN2 | 54 | 0.472 | 0.000 | 0.000 | – | – | – |
| SN3 | 95 | 0.000 | 4.611 | 0.000 | – | – | – |

### Équation (10), niveau C, aux dérivations (MPa)

P·Dₒ/(4tₙ) + 0,75i·(M_A + M_B)/Z ≤ 1,8·S_h, avec M_B du cas 70. Cas 500 : M_A du cas 1 (poids linéaire). Cas 510 : M_A du cas 100 (poids non linéaire).

| Dérivation | Branche | M_B (N·m) | M_A cas 1 (N·m) | Éq. (10), cas 500 | M_A cas 100 (N·m) | Éq. (10), cas 510 |
|---|---|---:|---:|---:|---:|---:|
| T1 | collecteur, côté amont | 4037 | 1513 | 46.93 | 1512 | 46.92 |
| T1 | collecteur, côté aval | 1523 | 1495 | 34.69 | 1493 | 34.67 |
| T1 | dérivation | 3792 | 184 | 50.67 | 179 | 50.63 |
| T2 | collecteur, côté amont | 3116 | 100 | 41.60 | 100 | 41.60 |
| T2 | collecteur, côté aval | 3276 | 106 | 42.70 | 105 | 42.70 |
| T2 | dérivation | 1146 | 77 | 45.28 | 76 | 45.26 |
| T3 | collecteur, côté amont | 3650 | 528 | 74.34 | 526 | 74.31 |
| T3 | collecteur, côté aval | 3263 | 528 | 69.32 | 526 | 69.30 |
| T3 | dérivation | 611 | 0 | 62.88 | 0 | 62.88 |

L’application vérifie aussi le poids dans la configuration de service (appui A3 retiré, jeux fermés), sans équivalent dans le jeu de données ; ces lignes W(T1) ne figurent pas ici.

## 7. Variante `nl-collecteur-piquage.fre`

Même jeu de données, la purge DN80 étant déclarée en « piquage » de la figure C 3680.2 (`BRAN PT=81 TE=0`) au lieu de piquage non renforcé. L’application n’a pas encore ce type ; la raideur étant la même, déplacements, efforts et moments doivent être identiques à ceux du jeu principal, et seules les contraintes au point 80 changent. Le listing donnera les indices retenus pour le collecteur et pour la dérivation, à rapprocher de la figure :

- collecteur : i = 0,4·(R_m/T_r)^(2/3)·(r′_m/R_m) = 0.870, porté au minimum de la figure (1,5 d’après notre relevé) ; Z = π·R_m²·T_r = 285811 mm³ ;
- dérivation : i = 1,5·(R_m/T_r)^(2/3)·(r′_m/R_m)^(1/2)·(T′_b/T_r)·(r′_m/r_p) = 3.266 avec T′_b = 5,49 mm et r_p = 44,45 mm (tube de dérivation sans surépaisseur) ; Z = π·r′_m²·T′_b = 29998 mm³ ;
- conditions d’emploi : R_m/T_r = 12,9 ≤ 50 et r′_m/R_m = 0,395 ≤ 0,5.

Ces valeurs sont tirées de la figure, pas de l’application : elles sont à confirmer par le listing avant d’ajouter le type.
