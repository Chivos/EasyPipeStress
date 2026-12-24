# Ligne « COMPLEXE », solveur temporel : valeurs attendues

Fiche produite par `valeurs-attendues-complexe-adamos.mjs`, à ne pas modifier à la main. La ligne de `cx-valeurs-attendues.md`, à 20 °C, avec quatre butées à jeu. Les résultats du logiciel, avec et sans butées, sont comparés dans [comparaison-complexe.md](comparaison-complexe.md).

## 1. Lancer les calculs

| Étape | Fichiers | Résultat |
|---|---|---|
| 1. FHFILE, avec `cx-adamos-fhfile.cmd` | `cx-adamos.comp`, `cx-adamos.load` | `cx-adamos.tac` (fichier THACC) |
| 2. PIPESTRESS, avec `cx-adamos-pipestress.cmd` | `cx-adamos-0.fre`, `cx-adamos.fre` | `.prr`, `.prd` et `.pri` des deux passages |

Même façon de faire que pour le cas « NL-ADAMOS » (`nl-adamos-valeurs-attendues.md` § 2). Si une erreur arrête le passage 0, le passage 1 ne part pas : les lancer alors séparément.

**Convergence du passage 1.** Elle dépend de `FR`, qui a la même valeur sur les cartes `FREQ` et `PACC`. Un arrêt survient lors d’un changement d’état d’une butée.

| Butées | `FR` | Tolérances | Résultat |
|---|---:|---|---|
| B1 à B4, 20 kN/mm | 100 Hz | celles du jeu de données, ou `IT=999` seul | arrêt à 1,004 s (B4) |
| B1 à B4, 20 kN/mm | 300 Hz | celles du jeu de données, avec ou sans `HD=150.` | arrêt à 2,006 s (B1) |
| B1 à B4, 20 kN/mm | **600 Hz** | celles du jeu de données ci-joint | **abouti** |
| B1 à B4, 20 kN/mm | 900 Hz | les mêmes | abouti |
| B1 à B4, 5 kN/mm | 300 et 600 Hz | les mêmes | arrêt à 1,045 s (B3) |
| B1 à B4, 5 kN/mm | 900 Hz | les mêmes, `E1` et `E2` dix fois plus grands | abouti |
| B2 et B3 seules, ou B1 seule, 20 kN/mm | 300 Hz | les mêmes | abouti |

La carte `CSTR` donne l’avertissement 256 avec le cas 50 (cumul d’un cas non linéaire) ; les contraintes imprimées avec le cas `PACC` suffisent.

## 2. Modèle

- Ligne, sections et matériau de `cx-valeurs-attendues.md` ; 20 °C partout, sans dilatation ni déplacement d’ancrage.
- Accélérations : 10 s au pas de 5 ms, compatibles avec les trois spectres ; maxima 0,35 g (X), 0,42 g (Y), 0,31 g (Z).
- Amortissement 5 % ; coupure 100 Hz dans l’application et au passage 0, 600 Hz au passage 1.
- Au passage 1, la butée B4 remplace le guide G2.

| Butée | Point | Direction | Raideur (kN/mm) | Jeux du modèle, − / + (mm) | Jeux une fois la ligne posée, − / + (mm) |
|---|---|---|---:|---:|---:|
| B1 | 61 | Y | 20 | 4,0 / 2,0 | 2,659 / 3,341 |
| B2 | 130 | X | 20 | 10,0 / 2,0 | 3,987 / 8,013 |
| B3 | 102 | X | 20 | 3,5 / 4,5 | 4,080 / 3,920 |
| B4 | 160 | Y | 20 | 1,5 / 2,0 | 1,988 / 1,512 |

ADAMOS part du repos, sans le poids. Le jeu de données contient donc les jeux de la dernière colonne.

## 3. Passage 0 : temporel linéaire, sans butée

Premières fréquences (Hz) : 3,38 ; 3,84 ; 5,00 ; 5,87 ; 7,41 ; 8,74 ; 10,57 ; 12,28 ; 13,40 ; 15,73. Si les valeurs de ce passage diffèrent, l’écart vient du modèle ou des signaux, pas des contacts.

| Grandeur | Unité | Application |
|---|---|---:|
| 61 DX | mm | 3,324 |
| 61 DY | mm | 9,401 |
| 61 DZ | mm | 7,973 |
| 64 DX | mm | 3,348 |
| 64 DZ | mm | 4,339 |
| 65 DY | mm | 9,686 |
| 65 DZ | mm | 9,099 |
| 102 DX | mm | 7,505 |
| 102 DY | mm | 5,306 |
| 102 DZ | mm | 13,21 |
| 106 DX | mm | 9,211 |
| 106 DY | mm | 4,569 |
| 106 DZ | mm | 19,08 |
| 130 DX | mm | 11,37 |
| 130 DY | mm | 12,38 |
| 130 DZ | mm | 10,54 |
| 141 DX | mm | 7,580 |
| 141 DY | mm | 12,52 |
| 141 DZ | mm | 0,982 |
| PF1 FX | kN | 3,296 |
| PF1 FY | kN | 2,033 |
| PF1 FZ | kN | 7,177 |
| PF1 MX | kN·m | 2,164 |
| PF1 MY | kN·m | 4,051 |
| PF1 MZ | kN·m | 4,834 |
| A1 FZ | kN | 10,61 |
| G1 FX | kN | 7,888 |
| V1 FZ | kN | 1,092 |
| A2 FZ | kN | 4,412 |
| SN1 FY | kN | 6,082 |
| A3 FZ | kN | 3,174 |
| A4 FZ | kN | 4,181 |
| G2 FY | kN | 7,845 |
| PF2 FX | kN | 1,376 |
| PF2 FY | kN | 5,152 |
| PF2 FZ | kN | 3,090 |
| PF2 MX | kN·m | 0,543 |
| PF2 MY | kN·m | 1,194 |
| PF2 MZ | kN·m | 1,995 |
| A5 FZ | kN | 5,350 |
| PF3 FX | kN | 2,035 |
| PF3 FY | kN | 4,229 |
| PF3 FZ | kN | 1,762 |
| PF3 MX | kN·m | 5,692 |
| PF3 MY | kN·m | 2,656 |
| PF3 MZ | kN·m | 0,543 |
| SN2 FY | kN | 3,802 |
| PF4 FX | kN | 2,176 |
| PF4 FY | kN | 1,811 |
| PF4 FZ | kN | 0,603 |
| PF4 MX | kN·m | 0,893 |
| PF4 MY | kN·m | 0,495 |
| PF4 MZ | kN·m | 2,650 |

## 4. Passage 1 : butées à jeu

- **Émulation** : ce que devrait donner ADAMOS d’après sa description (`emulation-adamos.mjs`), avec les masses et raideurs de l’application. C’est une estimation, pas un résultat du logiciel.
- **Sensibilité** : variation des valeurs de l’application pour ± 1 % sur les jeux.
- Maxima en valeur absolue, variation due au seul séisme.

| Grandeur | Unité | Application | Émulation, modes ≤ 600 Hz | Écart | Sensibilité (± 1 %) |
|---|---|---:|---:|---:|---:|
| 61 DX | mm | 2,457 | 2,455 | 0,1 % | 2,5 % |
| 61 DY | mm | 4,383 | 4,383 | 0,0 % | 0,5 % |
| 61 DZ | mm | 8,274 | 8,267 | 0,1 % | 1,0 % |
| 64 DX | mm | 2,435 | 2,437 | −0,1 % | 0,5 % |
| 64 DZ | mm | 4,583 | 4,581 | 0,0 % | 0,5 % |
| 65 DY | mm | 4,585 | 4,584 | 0,0 % | 0,6 % |
| 65 DZ | mm | 7,781 | 7,775 | 0,1 % | 1,0 % |
| 102 DX | mm | 4,360 | 4,360 | 0,0 % | 1,1 % |
| 102 DY | mm | 4,074 | 4,079 | −0,1 % | 0,3 % |
| 102 DZ | mm | 8,906 | 8,925 | −0,2 % | 1,7 % |
| 106 DX | mm | 8,462 | 8,466 | 0,0 % | 1,7 % |
| 106 DY | mm | 5,296 | 5,298 | −0,1 % | 1,4 % |
| 106 DZ | mm | 12,82 | 12,85 | −0,2 % | 2,0 % |
| 130 DX | mm | 8,519 | 8,519 | 0,0 % | 0,3 % |
| 130 DY | mm | 14,03 | 14,03 | 0,0 % | 0,8 % |
| 130 DZ | mm | 6,176 | 6,183 | −0,1 % | 1,8 % |
| 141 DX | mm | 5,475 | 5,475 | 0,0 % | 0,5 % |
| 141 DY | mm | 14,10 | 14,10 | 0,0 % | 0,8 % |
| 141 DZ | mm | 0,576 | 0,576 | −0,1 % | 1,2 % |
| 160 DY | mm | 2,138 | 2,138 | 0,0 % | 0,8 % |
| PF1 FX | kN | 2,893 | 2,890 | 0,1 % | 0,2 % |
| PF1 FY | kN | 1,967 | 1,967 | 0,0 % | 0,3 % |
| PF1 FZ | kN | 6,743 | 6,738 | 0,1 % | 0,5 % |
| PF1 MX | kN·m | 2,004 | 2,003 | 0,1 % | 0,5 % |
| PF1 MY | kN·m | 3,779 | 3,776 | 0,1 % | 0,6 % |
| PF1 MZ | kN·m | 4,399 | 4,395 | 0,1 % | 0,3 % |
| A1 FZ | kN | 9,635 | 9,632 | 0,0 % | 0,5 % |
| G1 FX | kN | 8,262 | 8,269 | −0,1 % | 0,9 % |
| V1 FZ | kN | 0,934 | 0,933 | 0,1 % | 1,0 % |
| A2 FZ | kN | 4,630 | 4,625 | 0,1 % | 0,5 % |
| SN1 FY | kN | 7,057 | 7,053 | 0,0 % | 0,4 % |
| A3 FZ | kN | 2,288 | 2,288 | 0,0 % | 0,7 % |
| A4 FZ | kN | 2,775 | 2,775 | 0,0 % | 0,9 % |
| PF2 FX | kN | 2,166 | 2,154 | 0,6 % | 1,0 % |
| PF2 FY | kN | 1,987 | 1,986 | 0,1 % | 0,4 % |
| PF2 FZ | kN | 1,874 | 1,876 | −0,1 % | 1,1 % |
| PF2 MX | kN·m | 0,318 | 0,318 | 0,0 % | 1,0 % |
| PF2 MY | kN·m | 0,730 | 0,731 | −0,1 % | 1,0 % |
| PF2 MZ | kN·m | 2,160 | 2,162 | −0,1 % | 0,7 % |
| A5 FZ | kN | 6,227 | 6,223 | 0,1 % | 1,0 % |
| PF3 FX | kN | 1,992 | 1,989 | 0,1 % | 0,4 % |
| PF3 FY | kN | 3,626 | 3,626 | 0,0 % | 1,6 % |
| PF3 FZ | kN | 2,312 | 2,298 | 0,6 % | 0,5 % |
| PF3 MX | kN·m | 4,826 | 4,824 | 0,0 % | 0,6 % |
| PF3 MY | kN·m | 2,593 | 2,590 | 0,1 % | 0,5 % |
| PF3 MZ | kN·m | 0,479 | 0,479 | 0,1 % | 1,7 % |
| SN2 FY | kN | 2,673 | 2,662 | 0,4 % | 1,5 % |
| PF4 FX | kN | 1,670 | 1,670 | 0,0 % | 2,2 % |
| PF4 FY | kN | 1,282 | 1,285 | −0,2 % | 0,7 % |
| PF4 FZ | kN | 0,671 | 0,672 | −0,2 % | 1,1 % |
| PF4 MX | kN·m | 0,926 | 0,926 | 0,0 % | 0,2 % |
| PF4 MY | kN·m | 0,531 | 0,531 | 0,1 % | 0,7 % |
| PF4 MZ | kN·m | 1,931 | 1,933 | −0,1 % | 0,5 % |
| B1 FY | kN | 20,83 | 20,84 | 0,0 % | 0,3 % |
| B2 FX | kN | 10,82 | 10,79 | 0,4 % | 1,5 % |
| B3 FX | kN | 5,996 | 6,003 | −0,1 % | 1,6 % |
| B4 FY | kN | 4,353 | 4,354 | 0,0 % | 0,3 % |

Changements d’état B1 / B2 / B3 / B4 : 62 / 42 / 72 / 26 pour l’application (calcul prolongé après le signal), 62 / 42 / 72 / 26 pour l’émulation.

## 5. Contraintes : équation (10) du RCC-M

Poids, pression et séisme temporel, contrainte la plus forte au point (MPa).

| Point | Passage 0 | Passage 1 |
|---|---:|---:|
| 10 | 58,8 | 57,0 |
| 20 | 79,3 | 77,1 |
| 30 | 88,6 | 84,2 |
| 31 | 61,7 | 57,6 |
| 32 | 56,6 | 56,1 |
| 33 | 56,6 | 56,5 |
| 34 | 52,2 | 52,1 |
| 35 | 37,0 | 35,2 |
| 36 | 30,9 | 33,1 |
| 37 | 60,4 | 55,2 |
| 40 | 68,7 | 61,0 |
| 41 | 71,9 | 67,7 |
| 50 | 48,3 | 46,8 |
| 51 | 57,6 | 52,6 |
| 60 | 135,4 | 220,3 |
| 61 | 85,2 | 73,3 |
| 62 | 57,6 | 48,7 |
| 63 | 49,9 | 43,9 |
| 64 | 72,8 | 52,8 |
| 65 | 63,8 | 64,2 |
| 66 | 63,2 | 56,8 |
| 67 | 54,9 | 54,0 |
| 68 | 90,1 | 79,3 |
| 70 | 86,6 | 79,6 |
| 71 | 86,1 | 80,6 |
| 80 | 81,7 | 74,7 |
| 81 | 80,6 | 75,0 |
| 90 | 80,5 | 82,4 |
| 91 | 122,7 | 125,6 |
| 100 | 148,6 | 275,1 |
| 101 | 48,2 | 86,4 |
| 102 | 29,7 | 64,9 |
| 103 | 22,3 | 54,6 |
| 104 | 19,7 | 46,8 |
| 105 | 18,7 | 40,8 |
| 106 | 16,2 | 16,2 |
| 110 | 70,1 | 77,8 |
| 111 | 66,9 | 74,5 |
| 120 | 67,5 | 62,2 |
| 121 | 68,2 | 64,7 |
| 130 | 47,3 | 50,0 |
| 131 | 44,2 | 49,0 |
| 140 | 65,5 | 63,2 |
| 141 | 120,7 | 113,6 |
| 150 | 82,1 | 81,8 |
| 151 | 75,8 | 73,4 |
| 160 | 149,6 | 122,5 |
| 170 | 83,4 | 83,1 |
