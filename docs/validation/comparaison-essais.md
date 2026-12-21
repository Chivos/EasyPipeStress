# Cas « NL-ESSAIS » — comparaison avec le logiciel de référence

Fiche produite par `comparaison-listings.mjs` à partir des deux listings du jeu de données `nl-essais.fre`, exécuté en deux passages : le collecteur (100 points, 5614 valeurs comparées), puis la ligne des réductions seule (37 points, 1573 valeurs). Les deux structures, sans lien entre elles dans le jeu de données, arrêtaient le logiciel en un seul passage.

- **Référence** : valeur du listing, relevée par `lire-listing.mjs` (fichiers `listings/*.json`).
- **Application** : calcul normal de l’application, poids réparti le long des éléments.
- **Même discrétisation** : même modèle, recoupé aux points de masse du listing, poids et masses concentrés en ces points (un coude compté pour moitié à chaque extrémité), coudes maillés à 2°. C’est le réglage par défaut du logiciel de référence (`LOAD MODEL : LUMPED BODY LOADS` dans son rapport P-1).
- Efforts : action du support sur la tuyauterie, repère global. Séisme : valeurs maximales sans signe.
- L’écart relatif d’un groupe est rapporté à sa plus grande valeur : rapporter une différence de 2 N à une réaction de 5 N n’aurait pas de sens.

- Les deux calculs de l’application reprennent les cartes d’analyse du jeu de données : poids réparti, modes au module à chaud, amortissement N-411-1 pour le cas 70, méthode de Gupta pour le cas 72, cumul quadratique pour le cas 73, coupure juste au-dessus du dernier mode du listing (point 5).

## 1. Ce que montre la comparaison

1. **Poids réparti (`TITL BL=3`).** Le logiciel de référence répartit bien le poids, mais ne compte la dérivation d’un té qu’à partir de la paroi du collecteur : sur les 0,3 m de l’élément de dérivation, il retire la moitié du diamètre extérieur du collecteur (109,6 mm). Points 30, 50 et 80 : 88 N au lieu de 138 N, 45 N au lieu de 71 N, 30 N au lieu de 47 N, soit 93 N de moins sur 23 973 N. L’application compte toute la longueur, comme ce même logiciel en poids concentré (`BL=0`) et comme les deux matrices de masse (2 444,5 kg des deux côtés). L’écart reste local : 1,4 % sur les réactions (A1 : 3 909 N contre 3 988 N), 1,9 % sur les moments du collecteur près du point 20. Les états qui contiennent le poids en héritent (cas 100, 101, éq. 10). Choix fait : ce léger majorant est gardé (QUESTIONS § 13 ter).
2. **Réponses mode par mode (`TITL GC=1`).** Le listing imprime la réponse de chaque mode et des solutions rigides (cas 901 à 914 du second passage). Les séismes concordant à moins de 0,1 %, elles n’ont pas servi ; elles restent disponibles pour isoler un mode si un écart apparaît.
3. **Modes au module à chaud (`FREQ RF=2`).** Les 37 fréquences concordent à 0,05 % près dans la même discrétisation avec l’option « à chaud » de l’application (QUESTIONS § 2). Dans le calcul normal, l’écart de 4 % porte sur le mode local du robinet DN80 (mode 32), déjà connu (masse du robinet concentrée en son milieu par le logiciel de référence).
4. **Même séisme, quatre cumuls.** Dans la même discrétisation, sur les réactions et sur les moments : amortissement par défaut (N-411-1) 0,03 %, 5 % constant 0,03 %, méthode de Gupta 0,03 %, cumul quadratique des modes 0,03 %. C’est la première comparaison de la méthode de Gupta et du cumul quadratique : la part rigide des modes, ses fréquences f₁ et f₂ et les deux règles de cumul sont celles du logiciel de référence. Les séismes sont lus dans le fichier `.prr` du logiciel.
5. **Modes retenus au-delà de la coupure.** Avec `FR=100`, le logiciel de référence calcule les modes jusqu’au premier au-delà de 100 Hz (113,2 Hz pour le collecteur, 115,2 Hz pour la ligne des réductions) et le garde dans le cumul. L’application s’arrête à la coupure et compte le reste en masse manquante. Rejouée avec une coupure juste au-dessus du dernier mode, elle retrouve le listing ; à 100 Hz, l’écart atteignait 0,2 % sur le collecteur et 10 % sur la réaction axiale de l’ancrage PF6 de la ligne (388 N dans l’application contre 351 N). Pour la méthode de Gupta, la comparaison garde 100 Hz : l’application déduit f₂ de sa coupure, et le jeu de données donne f₂ calculé avec 100 Hz. Choix fait : la règle de l’application est gardée (QUESTIONS § 1 bis).
6. **Réductions : efforts et moments.** Ligne seule (second passage) : réactions à 0,27 % en poids, 0,73 % en dilatation, 0,9 % au plus en séisme. L’écart restant vient de la modélisation du cône (six tronçons de section variable dans l’application). Le module de flexion pris à chaque extrémité est celui de la section qui s’y raccorde, des deux côtés.
7. **Réductions : indices de contrainte (RCC-M, figure C 3680.1).** Le tableau du § 4 les donne extrémité par extrémité. Quatre règles du logiciel de référence apparaissent :
   - **angle non donné** (`AN` absent) : angle pris à 60°, d’où i = 2,0 sur le corps (R2, R3, R5). L’application prend aussi i = 2,0 sur le corps quand l’angle n’est pas saisi, avec un avertissement (choix fait, QUESTIONS § 7 bis) : même indice de corps sur ces trois réductions ;
   - **soudure d’extrémité** (`EW`) : déclarée pour l’extrémité de sortie seulement. À l’entrée, sans soudure déclarée (avertissement 377 du listing), le logiciel garde l’indice du corps (1,0 pour R1, 1,199 pour R4) et 1,0 sur le tube amont. L’application met une soudure aux deux extrémités ;
   - **soudure brute** : 1,8 sans défaut d’alignement déclaré, même au-delà de 4,75 mm (R1, t = 7,11 mm) ; 1,0 avec un défaut déclaré ≤ 0,1·t (R2, `MM=0.5`). C’est la règle de la figure C 3680.1, appliquée seulement quand le défaut est donné ;
   - **réduction excentrique** (R4) : même formule que la réduction concentrique, i = 1,199 sur le corps, comme l’application.
   Les deux règles de soudure expliquent les écarts de contrainte restants de la ligne (jusqu’à 82 % là où l’application met 1,8 et le logiciel 1,0). Choix à faire : QUESTIONS § 7 bis.

## 2. Synthèse, collecteur

| Cas | Grandeur | Valeurs | Plus grande valeur | Écart max, application | | Écart max, même discrétisation | |
|---|---|---:|---:|---:|---:|---:|---:|
| Cas 70 — séisme, CQC amortissement N-411-1 | déplacement | 297 | 13.964 mm | 0.012 mm | 0.08 % | 0.002 mm | 0.02 % |
| Cas 70 — séisme, CQC amortissement N-411-1 | support | 57 | 8385 N | 25 N | 0.29 % | 3 N | 0.03 % |
| Cas 70 — séisme, CQC amortissement N-411-1 | moment | 196 | 9606 N·m | 15 N·m | 0.15 % | 3 N·m | 0.03 % |
| Cas 500 — éq. (10) niveau C, séisme, CQC amortissement N-411-1 | contrainte | 188 | 75.08 MPa | 0.39 MPa | 0.52 % | 0.33 MPa | 0.44 % |
| Cas 1 — poids, supports bilatéraux | déplacement | 297 | 2.686 mm | 0.031 mm | 1.15 % | 0.031 mm | 1.15 % |
| Cas 1 — poids, supports bilatéraux | support | 57 | 5832 N | 79 N | 1.36 % | 80 N | 1.37 % |
| Cas 1 — poids, supports bilatéraux | moment | 196 | 2804 N·m | 53 N·m | 1.90 % | 54 N·m | 1.92 % |
| Cas 1 — poids, supports bilatéraux | contrainte | 188 | 30.46 MPa | 0.20 MPa | 0.66 % | 0.20 MPa | 0.65 % |
| Cas 2 — dilatation, supports bilatéraux | déplacement | 297 | 47.066 mm | 0.042 mm | 0.09 % | 0.003 mm | 0.01 % |
| Cas 2 — dilatation, supports bilatéraux | support | 57 | 47660 N | 86 N | 0.18 % | 7 N | 0.01 % |
| Cas 2 — dilatation, supports bilatéraux | moment | 196 | 42108 N·m | 68 N·m | 0.16 % | 8 N·m | 0.02 % |
| Cas 2 — dilatation, supports bilatéraux | contrainte | 188 | 512.70 MPa | 0.46 MPa | 0.09 % | 0.09 MPa | 0.02 % |
| Cas 100 — poids seul à froid, non linéaire | déplacement | 297 | 2.687 mm | 0.031 mm | 1.14 % | 0.031 mm | 1.17 % |
| Cas 100 — poids seul à froid, non linéaire | support | 57 | 5832 N | 79 N | 1.36 % | 80 N | 1.37 % |
| Cas 100 — poids seul à froid, non linéaire | frottement | 2 | 0 N | 0 N | 0.00 % | 0 N | 0.00 % |
| Cas 100 — poids seul à froid, non linéaire | moment | 196 | 2807 N·m | 53 N·m | 1.89 % | 53 N·m | 1.90 % |
| Cas 100 — poids seul à froid, non linéaire | contrainte | 188 | 30.47 MPa | 0.21 MPa | 0.69 % | 0.21 MPa | 0.67 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | déplacement | 297 | 47.135 mm | 0.036 mm | 0.08 % | 0.037 mm | 0.08 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | support | 57 | 20236 N | 84 N | 0.42 % | 89 N | 0.44 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | frottement | 17 | 3262 N | 26 N | 0.79 % | 27 N | 0.83 % |
| Cas 101 — poids + dilatation à 300 °C, non linéaire | moment | 196 | 15470 N·m | 50 N·m | 0.32 % | 54 N·m | 0.35 % |
| Cas 71 — séisme, CQC 5 % | déplacement | 297 | 13.964 mm | 0.011 mm | 0.08 % | 0.002 mm | 0.01 % |
| Cas 71 — séisme, CQC 5 % | support | 57 | 8386 N | 15 N | 0.18 % | 3 N | 0.03 % |
| Cas 71 — séisme, CQC 5 % | moment | 196 | 9615 N·m | 14 N·m | 0.15 % | 3 N·m | 0.03 % |
| Cas 520 — éq. (10) niveau C, séisme, CQC 5 % | contrainte | 188 | 75.07 MPa | 0.39 MPa | 0.52 % | 0.34 MPa | 0.45 % |
| Fréquences propres | fréquence | 37 | 113.23 Hz | 4.55 Hz | 4.02 % | 0.05 Hz | 0.05 % |
| Cas 72 — séisme, CQC 5 % Gupta | déplacement | 297 | 13.967 mm | 0.012 mm | 0.09 % | 0.002 mm | 0.02 % |
| Cas 72 — séisme, CQC 5 % Gupta | support | 57 | 8367 N | 14 N | 0.17 % | 2 N | 0.03 % |
| Cas 72 — séisme, CQC 5 % Gupta | moment | 196 | 9515 N·m | 14 N·m | 0.15 % | 3 N·m | 0.03 % |
| Cas 530 — éq. (10) niveau C, séisme, CQC 5 % Gupta | contrainte | 188 | 74.70 MPa | 0.39 MPa | 0.52 % | 0.34 MPa | 0.45 % |
| Cas 73 — séisme, SRSS des modes | déplacement | 297 | 13.946 mm | 0.012 mm | 0.09 % | 0.002 mm | 0.02 % |
| Cas 73 — séisme, SRSS des modes | support | 57 | 8440 N | 32 N | 0.38 % | 3 N | 0.03 % |
| Cas 73 — séisme, SRSS des modes | moment | 196 | 9648 N·m | 14 N·m | 0.15 % | 3 N·m | 0.03 % |

## 3. Synthèse, ligne des réductions

| Cas | Grandeur | Valeurs | Plus grande valeur | Écart max, application | | Écart max, même discrétisation | |
|---|---|---:|---:|---:|---:|---:|---:|
| Cas 70 — séisme, CQC amortissement N-411-1 | déplacement | 108 | 3.809 mm | 0.056 mm | 1.46 % | 0.049 mm | 1.28 % |
| Cas 70 — séisme, CQC amortissement N-411-1 | support | 24 | 799 N | 13 N | 1.59 % | 7 N | 0.82 % |
| Cas 70 — séisme, CQC amortissement N-411-1 | moment | 70 | 768 N·m | 12 N·m | 1.62 % | 7 N·m | 0.88 % |
| Cas 500 — éq. (10) niveau C, séisme, CQC amortissement N-411-1 | contrainte | 70 | 39.41 MPa | 6.04 MPa | 15.33 % | 6.06 MPa | 15.38 % |
| Cas 1 — poids | déplacement | 108 | 0.572 mm | 0.011 mm | 1.98 % | 0.011 mm | 1.97 % |
| Cas 1 — poids | support | 24 | 1330 N | 4 N | 0.27 % | 4 N | 0.27 % |
| Cas 1 — poids | moment | 70 | 563 N·m | 4 N·m | 0.65 % | 4 N·m | 0.65 % |
| Cas 1 — poids | contrainte | 70 | 25.84 MPa | 2.75 MPa | 10.64 % | 2.75 MPa | 10.64 % |
| Cas 2 — dilatation | déplacement | 108 | 22.739 mm | 0.076 mm | 0.33 % | 0.080 mm | 0.35 % |
| Cas 2 — dilatation | support | 24 | 12164 N | 90 N | 0.74 % | 89 N | 0.73 % |
| Cas 2 — dilatation | moment | 70 | 12164 N·m | 90 N·m | 0.74 % | 89 N·m | 0.73 % |
| Cas 2 — dilatation | contrainte | 70 | 104.37 MPa | 42.29 MPa | 40.52 % | 42.26 MPa | 40.49 % |
| Cas 71 — séisme, CQC 5 % | déplacement | 108 | 3.808 mm | 0.056 mm | 1.46 % | 0.049 mm | 1.28 % |
| Cas 71 — séisme, CQC 5 % | support | 24 | 798 N | 12 N | 1.47 % | 6 N | 0.80 % |
| Cas 71 — séisme, CQC 5 % | moment | 70 | 789 N·m | 12 N·m | 1.47 % | 7 N·m | 0.84 % |
| Cas 520 — éq. (10) niveau C, séisme, CQC 5 % | contrainte | 70 | 39.39 MPa | 6.05 MPa | 15.36 % | 6.07 MPa | 15.40 % |
| Fréquences propres | fréquence | 11 | 115.19 Hz | 0.34 Hz | 0.30 % | 0.79 Hz | 0.68 % |
| Cas 72 — séisme, CQC 5 % Gupta | déplacement | 108 | 3.801 mm | 0.055 mm | 1.45 % | 0.049 mm | 1.28 % |
| Cas 72 — séisme, CQC 5 % Gupta | support | 24 | 931 N | 11 N | 1.18 % | 7 N | 0.74 % |
| Cas 72 — séisme, CQC 5 % Gupta | moment | 70 | 883 N·m | 11 N·m | 1.25 % | 7 N·m | 0.79 % |
| Cas 530 — éq. (10) niveau C, séisme, CQC 5 % Gupta | contrainte | 70 | 39.12 MPa | 5.98 MPa | 15.28 % | 6.00 MPa | 15.34 % |
| Cas 73 — séisme, SRSS des modes | déplacement | 108 | 3.809 mm | 0.055 mm | 1.46 % | 0.048 mm | 1.27 % |
| Cas 73 — séisme, SRSS des modes | support | 24 | 799 N | 14 N | 1.69 % | 7 N | 0.90 % |
| Cas 73 — séisme, SRSS des modes | moment | 70 | 764 N·m | 13 N·m | 1.74 % | 7 N·m | 0.97 % |

## 4. Indices de contrainte des réductions (éq. 7, cas de dilatation)

Indice i aux deux extrémités de chaque réduction et sur les tubes qui s’y raccordent : logiciel de référence / application (une seule valeur quand elles sont égales).

| Réduction | Question | Tube amont | Entrée | Sortie | Tube aval |
|---|---|---:|---:|---:|---:|
| R1 (210–211) | angle donné, soudures brutes, t = 7,11 mm > 4,75 mm | 1,000 / 1,800 | 1,000 / 1,800 | 1,800 | 1,800 |
| R2 (220–221) | angle non donné, soudures brutes, défaut d’alignement 0,5 mm ≤ 0,1·t | 1,000 / 1,800 | 2,000 | 2,000 | 1,000 / 1,800 |
| R3 (240–241) | angle non donné, soudures arasées | 1,000 | 2,000 | 2,000 | 1,000 |
| R4 (250–251) | excentrique, soudures brutes, t = 3,91 mm ≤ 4,75 mm | 1,000 / 1,800 | 1,199 / 1,800 | 1,800 | 1,800 |
| R5 (260–261) | élargissement (petit bout en premier), ni angle ni soudure déclarés | 1,000 / 1,800 | 2,000 | 2,000 | 1,000 / 1,800 |

## 5. Poids des éléments de dérivation, cas 1

| Té | Longueur | Ø collecteur | Listing | Toute la longueur | Hors du collecteur |
|---|---:|---:|---:|---:|---:|
| 30 | 300 mm | 219,1 mm | 88 N | 138 N | 88 N |
| 50 | 300 mm | 219,1 mm | 45 N | 71 N | 45 N |
| 80 | 300 mm | 219,1 mm | 30 N | 47 N | 30 N |

## 6. Efforts sismiques dans les supports, collecteur

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF1 FX | N | 3567 | 3542 | 3568 |
| PF1 FY | N | 2989 | 2986 | 2989 |
| PF1 FZ | N | 429 | 430 | 429 |
| PF1 MX | N·m | 248 | 249 | 248 |
| PF1 MY | N·m | 257 | 257 | 257 |
| PF1 MZ | N·m | 6567 | 6560 | 6569 |
| PF2 FX | N | 2571 | 2560 | 2572 |
| PF2 FY | N | 1839 | 1846 | 1839 |
| PF2 FZ | N | 3161 | 3165 | 3163 |
| PF2 MX | N·m | 1271 | 1276 | 1271 |
| PF2 MY | N·m | 8385 | 8393 | 8388 |
| PF2 MZ | N·m | 4512 | 4528 | 4513 |
| PF3 FX | N | 405 | 405 | 405 |
| PF3 FY | N | 3165 | 3162 | 3166 |
| PF3 FZ | N | 2700 | 2701 | 2701 |
| PF3 MX | N·m | 5393 | 5387 | 5394 |
| PF3 MY | N·m | 688 | 690 | 688 |
| PF3 MZ | N·m | 72 | 73 | 72 |
| PF4 FX | N | 346 | 347 | 346 |
| PF4 FY | N | 599 | 597 | 599 |
| PF4 FZ | N | 649 | 648 | 649 |
| PF4 MX | N·m | 110 | 111 | 110 |
| PF4 MY | N·m | 1475 | 1476 | 1476 |
| PF4 MZ | N·m | 1068 | 1067 | 1068 |
| A1 FX | N | 0 | 0 | 0 |
| A1 FY | N | 0 | 0 | 0 |
| A1 FZ | N | 950 | 951 | 950 |
| V1 FX | N | 0 | 0 | 0 |
| V1 FY | N | 0 | 0 | 0 |
| V1 FZ | N | 3 | 3 | 3 |
| SN1 FX | N | 0 | 0 | 0 |
| SN1 FY | N | 0 | 0 | 0 |
| SN1 FZ | N | 1819 | 1824 | 1820 |
| A2 FX | N | 0 | 0 | 0 |
| A2 FY | N | 0 | 0 | 0 |
| A2 FZ | N | 2836 | 2849 | 2837 |
| G2 FX | N | 0 | 0 | 0 |
| G2 FY | N | 3965 | 3964 | 3967 |
| G2 FZ | N | 0 | 0 | 0 |
| V2 FX | N | 0 | 0 | 0 |
| V2 FY | N | 0 | 0 | 0 |
| V2 FZ | N | 307 | 307 | 307 |
| SN3 FX | N | 0 | 0 | 0 |
| SN3 FY | N | 4636 | 4638 | 4637 |
| SN3 FZ | N | 0 | 0 | 0 |
| G1 FX | N | 3077 | 3070 | 3077 |
| G1 FY | N | 0 | 0 | 0 |
| G1 FZ | N | 0 | 0 | 0 |
| A3 FX | N | 0 | 0 | 0 |
| A3 FY | N | 0 | 0 | 0 |
| A3 FZ | N | 2857 | 2856 | 2858 |
| C1 FX | N | 0 | 0 | 0 |
| C1 FY | N | 0 | 0 | 0 |
| C1 FZ | N | 0 | 0 | 0 |
| SN2 FX | N | 476 | 478 | 476 |
| SN2 FY | N | 0 | 0 | 0 |
| SN2 FZ | N | 0 | 0 | 0 |
| PF1 FX | N | 3694 | 3682 | 3695 |
| PF1 FY | N | 2988 | 2985 | 2989 |
| PF1 FZ | N | 435 | 436 | 435 |
| PF1 MX | N·m | 247 | 247 | 247 |
| PF1 MY | N·m | 261 | 261 | 261 |
| PF1 MZ | N·m | 6568 | 6560 | 6569 |
| PF2 FX | N | 2567 | 2556 | 2568 |
| PF2 FY | N | 1850 | 1856 | 1850 |
| PF2 FZ | N | 3162 | 3166 | 3163 |
| PF2 MX | N·m | 1272 | 1277 | 1273 |
| PF2 MY | N·m | 8386 | 8393 | 8389 |
| PF2 MZ | N·m | 4528 | 4543 | 4529 |
| PF3 FX | N | 431 | 432 | 431 |
| PF3 FY | N | 3165 | 3162 | 3166 |
| PF3 FZ | N | 2701 | 2701 | 2702 |
| PF3 MX | N·m | 5394 | 5388 | 5395 |
| PF3 MY | N·m | 730 | 735 | 731 |
| PF3 MZ | N·m | 80 | 82 | 80 |
| PF4 FX | N | 343 | 345 | 343 |
| PF4 FY | N | 594 | 593 | 594 |
| PF4 FZ | N | 646 | 645 | 646 |
| PF4 MX | N·m | 107 | 108 | 107 |
| PF4 MY | N·m | 1473 | 1473 | 1473 |
| PF4 MZ | N·m | 1063 | 1063 | 1064 |
| A1 FX | N | 0 | 0 | 0 |
| A1 FY | N | 0 | 0 | 0 |
| A1 FZ | N | 968 | 971 | 968 |
| V1 FX | N | 0 | 0 | 0 |
| V1 FY | N | 0 | 0 | 0 |
| V1 FZ | N | 3 | 3 | 3 |
| SN1 FX | N | 0 | 0 | 0 |
| SN1 FY | N | 0 | 0 | 0 |
| SN1 FZ | N | 1834 | 1840 | 1835 |
| A2 FX | N | 0 | 0 | 0 |
| A2 FY | N | 0 | 0 | 0 |
| A2 FZ | N | 2835 | 2847 | 2836 |
| G2 FX | N | 0 | 0 | 0 |
| G2 FY | N | 3987 | 3985 | 3988 |
| G2 FZ | N | 0 | 0 | 0 |
| V2 FX | N | 0 | 0 | 0 |
| V2 FY | N | 0 | 0 | 0 |
| V2 FZ | N | 307 | 307 | 307 |
| SN3 FX | N | 0 | 0 | 0 |
| SN3 FY | N | 4658 | 4658 | 4659 |
| SN3 FZ | N | 0 | 0 | 0 |
| G1 FX | N | 3096 | 3091 | 3096 |
| G1 FY | N | 0 | 0 | 0 |
| G1 FZ | N | 0 | 0 | 0 |
| A3 FX | N | 0 | 0 | 0 |
| A3 FY | N | 0 | 0 | 0 |
| A3 FZ | N | 2861 | 2860 | 2862 |
| C1 FX | N | 0 | 0 | 0 |
| C1 FY | N | 0 | 0 | 0 |
| C1 FZ | N | 0 | 0 | 0 |
| SN2 FX | N | 473 | 474 | 473 |
| SN2 FY | N | 0 | 0 | 0 |
| SN2 FZ | N | 0 | 0 | 0 |
| PF1 FX | N | 4570 | 4563 | 4571 |
| PF1 FY | N | 3176 | 3173 | 3177 |
| PF1 FZ | N | 374 | 375 | 374 |
| PF1 MX | N·m | 246 | 247 | 246 |
| PF1 MY | N·m | 244 | 245 | 244 |
| PF1 MZ | N·m | 6762 | 6755 | 6763 |
| PF2 FX | N | 2709 | 2697 | 2709 |
| PF2 FY | N | 1740 | 1746 | 1741 |
| PF2 FZ | N | 3205 | 3209 | 3207 |
| PF2 MX | N·m | 1249 | 1254 | 1249 |
| PF2 MY | N·m | 8367 | 8374 | 8369 |
| PF2 MZ | N·m | 4356 | 4370 | 4357 |
| PF3 FX | N | 493 | 494 | 493 |
| PF3 FY | N | 3268 | 3265 | 3269 |
| PF3 FZ | N | 2715 | 2716 | 2716 |
| PF3 MX | N·m | 5501 | 5496 | 5502 |
| PF3 MY | N·m | 751 | 756 | 751 |
| PF3 MZ | N·m | 79 | 81 | 79 |
| PF4 FX | N | 368 | 369 | 368 |
| PF4 FY | N | 616 | 615 | 616 |
| PF4 FZ | N | 650 | 649 | 650 |
| PF4 MX | N·m | 97 | 98 | 97 |
| PF4 MY | N·m | 1467 | 1467 | 1467 |
| PF4 MZ | N·m | 1071 | 1071 | 1071 |
| A1 FX | N | 0 | 0 | 0 |
| A1 FY | N | 0 | 0 | 0 |
| A1 FZ | N | 1127 | 1130 | 1128 |
| V1 FX | N | 0 | 0 | 0 |
| V1 FY | N | 0 | 0 | 0 |
| V1 FZ | N | 3 | 3 | 3 |
| SN1 FX | N | 0 | 0 | 0 |
| SN1 FY | N | 0 | 0 | 0 |
| SN1 FZ | N | 1782 | 1787 | 1782 |
| A2 FX | N | 0 | 0 | 0 |
| A2 FY | N | 0 | 0 | 0 |
| A2 FZ | N | 2917 | 2927 | 2918 |
| G2 FX | N | 0 | 0 | 0 |
| G2 FY | N | 4639 | 4638 | 4640 |
| G2 FZ | N | 0 | 0 | 0 |
| V2 FX | N | 0 | 0 | 0 |
| V2 FY | N | 0 | 0 | 0 |
| V2 FZ | N | 305 | 305 | 305 |
| SN3 FX | N | 0 | 0 | 0 |
| SN3 FY | N | 4577 | 4578 | 4579 |
| SN3 FZ | N | 0 | 0 | 0 |
| G1 FX | N | 3260 | 3254 | 3260 |
| G1 FY | N | 0 | 0 | 0 |
| G1 FZ | N | 0 | 0 | 0 |
| A3 FX | N | 0 | 0 | 0 |
| A3 FY | N | 0 | 0 | 0 |
| A3 FZ | N | 2922 | 2922 | 2922 |
| C1 FX | N | 0 | 0 | 0 |
| C1 FY | N | 0 | 0 | 0 |
| C1 FZ | N | 0 | 0 | 0 |
| SN2 FX | N | 502 | 502 | 502 |
| SN2 FY | N | 0 | 0 | 0 |
| SN2 FZ | N | 0 | 0 | 0 |
| PF1 FX | N | 3502 | 3470 | 3503 |
| PF1 FY | N | 2917 | 2913 | 2917 |
| PF1 FZ | N | 434 | 434 | 434 |
| PF1 MX | N·m | 259 | 260 | 259 |
| PF1 MY | N·m | 260 | 260 | 260 |
| PF1 MZ | N·m | 6423 | 6414 | 6424 |
| PF2 FX | N | 2564 | 2553 | 2565 |
| PF2 FY | N | 1821 | 1827 | 1821 |
| PF2 FZ | N | 3181 | 3186 | 3183 |
| PF2 MX | N·m | 1271 | 1275 | 1271 |
| PF2 MY | N·m | 8440 | 8448 | 8443 |
| PF2 MZ | N·m | 4498 | 4511 | 4499 |
| PF3 FX | N | 377 | 376 | 378 |
| PF3 FY | N | 3108 | 3103 | 3108 |
| PF3 FZ | N | 2679 | 2678 | 2679 |
| PF3 MX | N·m | 5294 | 5286 | 5295 |
| PF3 MY | N·m | 647 | 644 | 647 |
| PF3 MZ | N·m | 64 | 64 | 64 |
| PF4 FX | N | 345 | 346 | 345 |
| PF4 FY | N | 619 | 618 | 619 |
| PF4 FZ | N | 665 | 664 | 665 |
| PF4 MX | N·m | 122 | 123 | 122 |
| PF4 MY | N·m | 1502 | 1503 | 1503 |
| PF4 MZ | N·m | 1097 | 1098 | 1098 |
| A1 FX | N | 0 | 0 | 0 |
| A1 FY | N | 0 | 0 | 0 |
| A1 FZ | N | 960 | 960 | 960 |
| V1 FX | N | 0 | 0 | 0 |
| V1 FY | N | 0 | 0 | 0 |
| V1 FZ | N | 3 | 3 | 3 |
| SN1 FX | N | 0 | 0 | 0 |
| SN1 FY | N | 0 | 0 | 0 |
| SN1 FZ | N | 1869 | 1873 | 1870 |
| A2 FX | N | 0 | 0 | 0 |
| A2 FY | N | 0 | 0 | 0 |
| A2 FZ | N | 2934 | 2948 | 2935 |
| G2 FX | N | 0 | 0 | 0 |
| G2 FY | N | 3772 | 3765 | 3773 |
| G2 FZ | N | 0 | 0 | 0 |
| V2 FX | N | 0 | 0 | 0 |
| V2 FY | N | 0 | 0 | 0 |
| V2 FZ | N | 313 | 313 | 313 |
| SN3 FX | N | 0 | 0 | 0 |
| SN3 FY | N | 4615 | 4617 | 4616 |
| SN3 FZ | N | 0 | 0 | 0 |
| G1 FX | N | 3045 | 3034 | 3045 |
| G1 FY | N | 0 | 0 | 0 |
| G1 FZ | N | 0 | 0 | 0 |
| A3 FX | N | 0 | 0 | 0 |
| A3 FY | N | 0 | 0 | 0 |
| A3 FZ | N | 2866 | 2864 | 2867 |
| C1 FX | N | 0 | 0 | 0 |
| C1 FY | N | 0 | 0 | 0 |
| C1 FZ | N | 0 | 0 | 0 |
| SN2 FX | N | 475 | 478 | 475 |
| SN2 FY | N | 0 | 0 | 0 |
| SN2 FZ | N | 0 | 0 | 0 |

## 7. Efforts sismiques dans les supports, ligne des réductions

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| PF5 FX | N | 799 | 799 | 798 |
| PF5 FY | N | 416 | 410 | 413 |
| PF5 FZ | N | 193 | 194 | 193 |
| PF5 MX | N·m | 14 | 14 | 13 |
| PF5 MY | N·m | 167 | 167 | 165 |
| PF5 MZ | N·m | 750 | 737 | 743 |
| PF6 FX | N | 290 | 290 | 290 |
| PF6 FY | N | 346 | 346 | 345 |
| PF6 FZ | N | 19 | 19 | 19 |
| PF6 MX | N·m | 4 | 3 | 4 |
| PF6 MY | N·m | 3 | 3 | 3 |
| PF6 MZ | N·m | 455 | 454 | 454 |
| B1 FX | N | 0 | 0 | 0 |
| B1 FY | N | 0 | 0 | 0 |
| B1 FZ | N | 175 | 177 | 174 |
| B2 FX | N | 0 | 0 | 0 |
| B2 FY | N | 0 | 0 | 0 |
| B2 FZ | N | 103 | 102 | 102 |
| B3 FX | N | 0 | 0 | 0 |
| B3 FY | N | 0 | 0 | 0 |
| B3 FZ | N | 50 | 50 | 49 |
| B4 FX | N | 0 | 0 | 0 |
| B4 FY | N | 0 | 0 | 0 |
| B4 FZ | N | 28 | 28 | 28 |
| PF5 FX | N | 798 | 798 | 798 |
| PF5 FY | N | 431 | 426 | 429 |
| PF5 FZ | N | 194 | 195 | 194 |
| PF5 MX | N·m | 14 | 14 | 13 |
| PF5 MY | N·m | 168 | 167 | 166 |
| PF5 MZ | N·m | 771 | 759 | 765 |
| PF6 FX | N | 288 | 288 | 288 |
| PF6 FY | N | 351 | 351 | 350 |
| PF6 FZ | N | 19 | 19 | 19 |
| PF6 MX | N·m | 4 | 3 | 4 |
| PF6 MY | N·m | 3 | 3 | 3 |
| PF6 MZ | N·m | 453 | 453 | 453 |
| B1 FX | N | 0 | 0 | 0 |
| B1 FY | N | 0 | 0 | 0 |
| B1 FZ | N | 177 | 179 | 176 |
| B2 FX | N | 0 | 0 | 0 |
| B2 FY | N | 0 | 0 | 0 |
| B2 FZ | N | 103 | 102 | 102 |
| B3 FX | N | 0 | 0 | 0 |
| B3 FY | N | 0 | 0 | 0 |
| B3 FZ | N | 50 | 50 | 49 |
| B4 FX | N | 0 | 0 | 0 |
| B4 FY | N | 0 | 0 | 0 |
| B4 FZ | N | 28 | 28 | 28 |
| PF5 FX | N | 931 | 929 | 930 |
| PF5 FY | N | 612 | 608 | 610 |
| PF5 FZ | N | 221 | 220 | 220 |
| PF5 MX | N·m | 13 | 13 | 13 |
| PF5 MY | N·m | 134 | 133 | 133 |
| PF5 MZ | N·m | 873 | 862 | 866 |
| PF6 FX | N | 300 | 300 | 300 |
| PF6 FY | N | 473 | 472 | 472 |
| PF6 FZ | N | 16 | 16 | 16 |
| PF6 MX | N·m | 3 | 2 | 3 |
| PF6 MY | N·m | 3 | 3 | 3 |
| PF6 MZ | N·m | 456 | 456 | 456 |
| B1 FX | N | 0 | 0 | 0 |
| B1 FY | N | 0 | 0 | 0 |
| B1 FZ | N | 283 | 284 | 283 |
| B2 FX | N | 0 | 0 | 0 |
| B2 FY | N | 0 | 0 | 0 |
| B2 FZ | N | 131 | 131 | 130 |
| B3 FX | N | 0 | 0 | 0 |
| B3 FY | N | 0 | 0 | 0 |
| B3 FZ | N | 31 | 31 | 31 |
| B4 FX | N | 0 | 0 | 0 |
| B4 FY | N | 0 | 0 | 0 |
| B4 FZ | N | 32 | 32 | 32 |
| PF5 FX | N | 799 | 799 | 799 |
| PF5 FY | N | 412 | 405 | 409 |
| PF5 FZ | N | 193 | 194 | 192 |
| PF5 MX | N·m | 14 | 14 | 13 |
| PF5 MY | N·m | 167 | 167 | 165 |
| PF5 MZ | N·m | 745 | 731 | 738 |
| PF6 FX | N | 290 | 291 | 290 |
| PF6 FY | N | 345 | 345 | 344 |
| PF6 FZ | N | 19 | 19 | 19 |
| PF6 MX | N·m | 4 | 3 | 4 |
| PF6 MY | N·m | 3 | 3 | 3 |
| PF6 MZ | N·m | 455 | 455 | 455 |
| B1 FX | N | 0 | 0 | 0 |
| B1 FY | N | 0 | 0 | 0 |
| B1 FZ | N | 175 | 177 | 174 |
| B2 FX | N | 0 | 0 | 0 |
| B2 FY | N | 0 | 0 | 0 |
| B2 FZ | N | 103 | 102 | 102 |
| B3 FX | N | 0 | 0 | 0 |
| B3 FY | N | 0 | 0 | 0 |
| B3 FZ | N | 50 | 50 | 49 |
| B4 FX | N | 0 | 0 | 0 |
| B4 FY | N | 0 | 0 | 0 |
| B4 FZ | N | 28 | 28 | 28 |

## 8. Fréquences propres (module à chaud), collecteur

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| mode 1 | Hz | 4.69 | 4.67 | 4.69 |
| mode 2 | Hz | 5.87 | 5.85 | 5.86 |
| mode 3 | Hz | 7.14 | 7.14 | 7.14 |
| mode 4 | Hz | 8.64 | 8.63 | 8.64 |
| mode 5 | Hz | 10.68 | 10.65 | 10.68 |
| mode 6 | Hz | 12.17 | 12.13 | 12.17 |
| mode 7 | Hz | 13.46 | 13.38 | 13.45 |
| mode 8 | Hz | 16.81 | 16.74 | 16.80 |
| mode 9 | Hz | 20.08 | 19.95 | 20.07 |
| mode 10 | Hz | 21.22 | 21.03 | 21.21 |
| mode 11 | Hz | 21.89 | 21.70 | 21.88 |
| mode 12 | Hz | 23.63 | 23.56 | 23.62 |
| mode 13 | Hz | 28.01 | 27.82 | 27.99 |
| mode 14 | Hz | 30.35 | 29.84 | 30.33 |
| mode 15 | Hz | 30.80 | 30.14 | 30.79 |
| mode 16 | Hz | 30.98 | 30.68 | 30.96 |
| mode 17 | Hz | 34.92 | 34.64 | 34.90 |
| mode 18 | Hz | 38.96 | 38.31 | 38.94 |
| mode 19 | Hz | 42.02 | 41.99 | 41.99 |
| mode 20 | Hz | 43.18 | 43.14 | 43.16 |
| mode 21 | Hz | 44.41 | 44.36 | 44.39 |
| mode 22 | Hz | 45.56 | 45.49 | 45.54 |
| mode 23 | Hz | 56.12 | 55.79 | 56.10 |
| mode 24 | Hz | 56.90 | 56.44 | 56.87 |
| mode 25 | Hz | 57.94 | 57.60 | 57.91 |
| mode 26 | Hz | 60.55 | 60.71 | 60.51 |
| mode 27 | Hz | 68.49 | 68.14 | 68.46 |
| mode 28 | Hz | 76.12 | 74.06 | 76.09 |
| mode 29 | Hz | 77.25 | 76.32 | 77.22 |
| mode 30 | Hz | 80.33 | 79.82 | 80.29 |
| mode 31 | Hz | 87.48 | 87.26 | 87.44 |
| mode 32 | Hz | 90.50 | 90.20 | 90.45 |
| mode 33 | Hz | 91.34 | 90.84 | 91.29 |
| mode 34 | Hz | 94.11 | 94.11 | 94.06 |
| mode 35 | Hz | 95.71 | 95.42 | 95.67 |
| mode 36 | Hz | 99.24 | 98.77 | 99.19 |
| mode 37 | Hz | 113.23 | 108.68 | 113.18 |

## 9. Fréquences propres (module à chaud), ligne des réductions

| Grandeur | Unité | Référence | Application | Même discrétisation |
|---|---|---:|---:|---:|
| mode 1 | Hz | 9.06 | 9.10 | 9.09 |
| mode 2 | Hz | 20.76 | 20.68 | 20.92 |
| mode 3 | Hz | 24.40 | 24.47 | 24.49 |
| mode 4 | Hz | 29.01 | 29.01 | 29.08 |
| mode 5 | Hz | 52.34 | 52.39 | 52.54 |
| mode 6 | Hz | 61.33 | 61.67 | 61.49 |
| mode 7 | Hz | 70.60 | 70.79 | 70.81 |
| mode 8 | Hz | 77.74 | 77.48 | 77.93 |
| mode 9 | Hz | 83.63 | 83.51 | 83.90 |
| mode 10 | Hz | 95.16 | 95.46 | 95.95 |
| mode 11 | Hz | 115.19 | 115.20 | 115.48 |
