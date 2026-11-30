# Cas à supports non linéaires — comparaison avec le logiciel de référence

Fiche produite par `comparaison.mjs`. Les valeurs de référence sont relevées dans les listings du logiciel de référence (exécution du 30/11/2026 des jeux de données de ce dossier).

- **Référence** : valeur imprimée, arrondie comme dans le listing.
- **Application** : calcul normal de l’application, poids réparti le long des éléments.
- **Poids concentré** : même modèle, poids et masses concentrés aux points de masse du logiciel de référence (un point par mètre au plus sur les parties droites, le coude pour moitié à chaque extrémité), coudes maillés à 2° au lieu de 10°. Ce calcul n’existe que dans ce script, pour séparer l’effet de la discrétisation.
- Efforts : action du support sur la tuyauterie, repère global (convention du logiciel de référence, signe opposé à celui des fiches de valeurs attendues).

## 1. Ce que montre la comparaison

1. **Raideur identique.** Le cas de dilatation linéaire (cas 2), qui ne dépend pas du poids, concorde à 0,1 % près avec le maillage par défaut, et à 0,01 % près avec des coudes maillés à 2° : poutres avec cisaillement, coefficient de flexibilité des coudes, raideur des supports et module à chaud sont les mêmes.
2. **Solveur non linéaire confirmé.** Mêmes états de contact (A1 décolle de 7,05 mm, G1 rattrape son jeu de 5 mm du côté +X), mêmes efforts ; avec frottement, mêmes forces de glissement (μ·R) et même direction.
3. **Le seul écart systématique vient du poids.** Le logiciel de référence concentre le poids aux points de masse ; l’application le répartit, ce qui est le calcul exact. L’écart atteint 2 % sur les flèches de poids, 0,5 % sur les appuis, et davantage sur les petites valeurs (réaction et moment de l’ancrage PF2). En concentrant le poids de la même façon, l’application retrouve le listing à son arrondi près (colonne « Poids concentré »).
4. **Même constat en dynamique.** Avec les masses concentrées aux mêmes points, les dix premières fréquences concordent à 0,05 Hz près (moins de 0,1 %) ; l’écart du calcul normal (jusqu’à 1,2 %) vient du pas des masses, plus fin dans l’application.
5. **Étendue entre deux états non linéaires.** Le logiciel de référence ne ramène pas cette étendue au module à froid (les cas 100 et 101 sont des cas de poids) : l’éq. (7) du cas 200 est i·M/Z sans le facteur E_froid/E_chaud = 1,103, alors que ce facteur est bien appliqué au cas de dilatation linéaire (cas 2). L’application l’applique dans les deux situations (RCC-M C 3672.3) : ses contraintes d’étendue sont donc supérieures de 10,3 % à celles du cas 200.
6. **Hypothèses de saisie vérifiées.** Un cas de poids (`TY=3`) dont la carte `OPER` est à 300 °C contient bien le poids et la dilatation ; dans les cas linéaires et en modal, les supports non linéaires agissent comme des blocages bilatéraux sans jeu ; le modal de `FREQ RF=2` prend le module du cas 2 (300 °C).

Les grandeurs marquées * sont des forces d’adhérence à froid : elles dépendent de la raideur d’adhérence, différente dans les deux logiciels, et ne sont données que pour l’ordre de grandeur.

## 2. Jeu de données `nl-appui-jeu.fre` (sans frottement)

### Cas 1 — poids, supports bilatéraux

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| cas 1 DY point 20 | mm | -0.131 | -0.128 | -2.10 % | -0.131 | 0.01 % |
| cas 1 DZ point 40 | mm | -0.915 | -0.898 | -1.86 % | -0.915 | -0.03 % |
| cas 1 DZ point 41 | mm | -0.802 | -0.787 | -1.89 % | -0.803 | 0.07 % |
| cas 1 PF1 FZ | N | 2300 | 2297 | -0.15 % | 2300 | 0.01 % |
| cas 1 PF1 MX | N·m | -205 | -201 | -2.19 % | -205 | -0.11 % |
| cas 1 PF1 MZ | N·m | -65 | -63 | -2.68 % | -65 | -0.64 % |
| cas 1 A1 FZ | N | 3459 | 3465 | 0.17 % | 3460 | 0.02 % |
| cas 1 A2 FZ | N | 4210 | 4187 | -0.54 % | 4211 | 0.02 % |
| cas 1 G1 FX | N | 33 | 32 | -1 N | 34 | 1 N |
| cas 1 PF2 FZ | N | 111 | 133 | 19.91 % | 111 | 0.15 % |
| cas 1 PF2 MX | N·m | 475 | 393 | -17.28 % | 476 | 0.11 % |
| cas 1 PF2 MY | N·m | -118 | -111 | -5.64 % | -118 | -0.10 % |
| éq. (6) point 30 | MPa | 26.23 | 26.32 | 0.35 % | 26.23 | 0.01 % |
| éq. (6) point 50 | MPa | 28.82 | 28.88 | 0.21 % | 28.82 | 0.01 % |

### Cas 2 — dilatation, supports bilatéraux

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| cas 2 DX point 20 | mm | -11.691 | -11.693 | 0.01 % | -11.691 | 0.00 % |
| cas 2 DY point 20 | mm | -3.317 | -3.320 | 0.08 % | -3.317 | 0.00 % |
| cas 2 DZ point 20 | mm | 10.003 | 10.003 | 0.00 % | 10.003 | 0.00 % |
| cas 2 DX point 30 | mm | -2.970 | -2.968 | -0.07 % | -2.970 | 0.01 % |
| cas 2 DY point 30 | mm | -12.805 | -12.813 | 0.06 % | -12.806 | 0.01 % |
| cas 2 DZ point 40 | mm | -4.201 | -4.204 | 0.07 % | -4.202 | 0.01 % |
| cas 2 DY point 50 | mm | -11.165 | -11.165 | 0.00 % | -11.165 | 0.00 % |
| cas 2 PF1 FX | N | 16540 | 16552 | 0.07 % | 16540 | 0.00 % |
| cas 2 PF1 FY | N | 2378 | 2380 | 0.10 % | 2378 | -0.01 % |
| cas 2 PF1 FZ | N | 12278 | 12290 | 0.10 % | 12278 | 0.00 % |
| cas 2 PF1 MX | N·m | -7158 | -7165 | 0.09 % | -7158 | 0.00 % |
| cas 2 PF1 MY | N·m | 32384 | 32397 | 0.04 % | 32384 | 0.00 % |
| cas 2 PF1 MZ | N·m | 3487 | 3489 | 0.07 % | 3487 | 0.00 % |
| cas 2 A1 FZ | N | -16183 | -16196 | 0.08 % | -16183 | 0.00 % |
| cas 2 A2 FZ | N | 7755 | 7758 | 0.04 % | 7755 | 0.00 % |
| cas 2 G1 FX | N | -27567 | -27585 | 0.06 % | -27567 | 0.00 % |
| cas 2 PF2 FX | N | 11027 | 11032 | 0.05 % | 11027 | 0.00 % |
| cas 2 PF2 FZ | N | -3850 | -3852 | 0.06 % | -3850 | 0.01 % |
| cas 2 PF2 MZ | N·m | 10780 | 10785 | 0.05 % | 10780 | 0.00 % |
| éq. (7) point 10, avec E_froid/E_chaud | MPa | 128.69 | 128.78 | 0.07 % | 128.73 | 0.03 % |
| éq. (7) coude, point 21, avec E_froid/E_chaud | MPa | 129.53 | 129.77 | 0.19 % | 129.59 | 0.04 % |

### Fréquences propres — module à froid, supports bilatéraux

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| mode 1 | Hz | 9.02 | 9.04 | 0.19 % | 9.01 | -0.09 % |
| mode 2 | Hz | 11.66 | 11.70 | 0.32 % | 11.65 | -0.07 % |
| mode 3 | Hz | 18.13 | 18.27 | 0.78 % | 18.12 | -0.08 % |
| mode 4 | Hz | 22.91 | 23.02 | 0.47 % | 22.90 | -0.03 % |
| mode 5 | Hz | 55.50 | 55.86 | 0.65 % | 55.47 | -0.06 % |
| mode 6 | Hz | 58.31 | 58.33 | 0.04 % | 58.28 | -0.06 % |
| mode 7 | Hz | 79.30 | 79.13 | -0.21 % | 79.26 | -0.05 % |
| mode 8 | Hz | 84.12 | 84.79 | 0.80 % | 84.08 | -0.05 % |
| mode 9 | Hz | 86.83 | 87.90 | 1.23 % | 86.79 | -0.05 % |
| mode 10 | Hz | 90.39 | 91.24 | 0.94 % | 90.34 | -0.05 % |

### Cas 100 — poids seul à froid

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| cas 100 DY point 20 | mm | -0.131 | -0.129 | -1.74 % | -0.131 | 0.38 % |
| cas 100 DZ point 40 | mm | -0.915 | -0.899 | -1.80 % | -0.915 | 0.03 % |
| cas 100 DZ point 41 | mm | -0.803 | -0.787 | -1.95 % | -0.803 | 0.00 % |
| cas 100 DX point 50 | mm | -0.012 | -0.011 | 0.001 mm | -0.012 | 0.000 mm |
| cas 100 A1 FZ | N | 3453 | 3460 | 0.19 % | 3454 | 0.03 % |
| cas 100 A2 FZ | N | 4211 | 4188 | -0.54 % | 4212 | 0.03 % |
| cas 100 G1 FX | N | 0 | 0 | 0 N | 0 | 0 N |
| cas 100 PF1 FX | N | -15 | -15 | 0 N | -15 | 0 N |
| cas 100 PF1 FY | N | -18 | -18 | 0 N | -18 | 0 N |
| cas 100 PF1 FZ | N | 2305 | 2301 | -0.17 % | 2305 | 0.00 % |
| cas 100 PF1 MX | N·m | -206 | -202 | -2.13 % | -206 | -0.03 % |
| cas 100 PF1 MZ | N·m | -64 | -63 | -1.48 % | -64 | 0.56 % |
| cas 100 PF2 FZ | N | 111 | 133 | 19.40 % | 111 | -0.39 % |
| cas 100 PF2 MX | N·m | 476 | 393 | -17.34 % | 476 | 0.02 % |
| cas 100 PF2 MY | N·m | -118 | -111 | -5.67 % | -118 | -0.13 % |
| éq. (6) point 50 | MPa | 28.82 | 28.88 | 0.22 % | 28.83 | 0.02 % |

### Cas 101 — poids + dilatation à 300 °C

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| cas 101 DX point 20 | mm | -7.836 | -7.838 | 0.02 % | -7.836 | 0.00 % |
| cas 101 DY point 20 | mm | -2.489 | -2.488 | -0.04 % | -2.489 | 0.02 % |
| cas 101 DZ point 21 | mm | 11.401 | 11.402 | 0.01 % | 11.401 | 0.00 % |
| cas 101 DY point 30 | mm | -11.595 | -11.598 | 0.02 % | -11.595 | 0.00 % |
| cas 101 DZ point 30 | mm | 7.048 | 7.049 | 0.01 % | 7.047 | -0.01 % |
| cas 101 DX point 40 | mm | 12.681 | 12.681 | 0.00 % | 12.681 | 0.00 % |
| cas 101 DZ point 40 | mm | -0.874 | -0.856 | -2.02 % | -0.874 | 0.02 % |
| cas 101 DZ point 41 | mm | -1.146 | -1.130 | -1.39 % | -1.147 | 0.05 % |
| cas 101 DX point 50 | mm | 5.012 | 5.012 | -0.01 % | 5.012 | -0.01 % |
| cas 101 DY point 50 | mm | -11.166 | -11.166 | 0.00 % | -11.166 | 0.00 % |
| cas 101 A1 FZ | N | 0 | 0 | 0 N | 0 | 0 N |
| cas 101 A2 FZ | N | 4197 | 4176 | -0.51 % | 4198 | 0.03 % |
| cas 101 G1 FX | N | -11735 | -11746 | 0.10 % | -11735 | 0.00 % |
| cas 101 PF1 FX | N | 9729 | 9737 | 0.08 % | 9729 | 0.00 % |
| cas 101 PF1 FY | N | 2117 | 2119 | 0.10 % | 2117 | -0.02 % |
| cas 101 PF1 FZ | N | 6001 | 6003 | 0.04 % | 6002 | 0.01 % |
| cas 101 PF1 MX | N·m | -5663 | -5664 | 0.01 % | -5663 | 0.01 % |
| cas 101 PF1 MY | N·m | 20515 | 20525 | 0.05 % | 20515 | 0.00 % |
| cas 101 PF1 MZ | N·m | 3479 | 3483 | 0.10 % | 3479 | 0.00 % |
| cas 101 PF2 FX | N | 2006 | 2009 | 0.15 % | 2006 | 0.00 % |
| cas 101 PF2 FY | N | -2117 | -2119 | 0.10 % | -2117 | -0.02 % |
| cas 101 PF2 FZ | N | -118 | -97 | -17.56 % | -118 | 0.32 % |
| cas 101 PF2 MX | N·m | 701 | 619 | -11.64 % | 701 | 0.03 % |
| cas 101 PF2 MY | N·m | -1497 | -1491 | -0.39 % | -1497 | -0.02 % |
| cas 101 PF2 MZ | N·m | -4219 | -4216 | -0.08 % | -4219 | -0.01 % |

### Cas 200 — étendue 101 − 100

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| moment résultant point 10 | N·m | 21527 | 21539 | 0.06 % | 21527 | 0.00 % |
| moment résultant point 21 | N·m | 8172 | 8183 | 0.14 % | 8172 | 0.01 % |
| moment résultant point 30 | N·m | 2096 | 2100 | 0.16 % | 2096 | 0.00 % |
| moment résultant point 40 | N·m | 8764 | 8773 | 0.11 % | 8764 | 0.01 % |
| moment résultant point 50 | N·m | 10325 | 10331 | 0.06 % | 10325 | 0.00 % |
| moment résultant point 60 | N·m | 4474 | 4470 | -0.09 % | 4473 | -0.01 % |
| éq. (7) point 10, sans E_froid/E_chaud | MPa | 75.32 | 75.36 | 0.06 % | 75.32 | 0.00 % |
| éq. (7) coude, point 21, sans E_froid/E_chaud | MPa | 69.70 | 69.80 | 0.14 % | 69.70 | 0.00 % |
| éq. (7) coude, point 40, sans E_froid/E_chaud | MPa | 74.75 | 74.83 | 0.11 % | 74.75 | 0.00 % |
| éq. (7) point 50, sans E_froid/E_chaud | MPa | 36.13 | 36.15 | 0.05 % | 36.13 | -0.01 % |

## 3. Jeu de données `nl-appui-jeu-frottement.fre` (μ = 0,3)

La base linéaire (cas 1, cas 2, modal) est celle du § 2 : seuls les états non linéaires sont repris.

### Cas 100 — poids seul à froid

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| cas 100 DY point 20 | mm | -0.057 | -0.056 | -1.55 % | -0.057 | 0.62 % |
| cas 100 DZ point 40 | mm | -0.906 | -0.889 | -1.83 % | -0.906 | 0.00 % |
| cas 100 DZ point 41 | mm | -0.796 | -0.780 | -1.97 % | -0.796 | -0.02 % |
| cas 100 DX point 50 | mm | 0.000 | 0.000 | 0.000 mm | 0.000 | 0.000 mm |
| cas 100 A1 FZ | N | 3449 | 3455 | 0.17 % | 3450 | 0.02 % |
| cas 100 A2 FZ | N | 4208 | 4185 | -0.55 % | 4208 | 0.01 % |
| cas 100 G1 FX | N | 0 | 0 | 0 N | 0 | 0 N |
| cas 100 A1 FX | N | 39 | 37 | -2 N | 39 | 0 N |
| cas 100 A1 FY | N | 131 | 128 | -2.16 % | 131 | -0.03 % |
| cas 100 A2 FX | N | -17 | -17 | 0 N | -17 | 0 N |
| cas 100 A2 FY * | N | -43 | -35 | 8 N | -36 | 7 N |
| cas 100 PF1 FX | N | -25 | -23 | 2 N | -25 | 0 N |
| cas 100 PF1 FY | N | -88 | -86 | -2.42 % | -88 | -0.31 % |
| cas 100 PF1 FZ | N | 2305 | 2302 | -0.13 % | 2306 | 0.03 % |
| cas 100 PF1 MX | N·m | -20 | -19 | 1 N·m | -20 | 0 N·m |
| cas 100 PF1 MZ | N·m | -89 | -87 | -2.02 % | -89 | 0.00 % |
| cas 100 PF2 FZ | N | 118 | 140 | 18.41 % | 118 | -0.03 % |
| cas 100 PF2 MX | N·m | 469 | 386 | -17.61 % | 469 | -0.03 % |
| cas 100 PF2 MY | N·m | -113 | -107 | -5.73 % | -113 | -0.02 % |
| éq. (6) point 50 | MPa | 28.77 | 28.83 | 0.22 % | 28.77 | 0.01 % |

### Cas 101 — poids + dilatation à 300 °C

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| cas 101 DX point 20 | mm | -7.835 | -7.837 | 0.03 % | -7.836 | 0.01 % |
| cas 101 DY point 20 | mm | -2.489 | -2.487 | -0.07 % | -2.489 | -0.01 % |
| cas 101 DZ point 21 | mm | 11.401 | 11.402 | 0.01 % | 11.401 | 0.00 % |
| cas 101 DY point 30 | mm | -11.589 | -11.591 | 0.02 % | -11.589 | 0.00 % |
| cas 101 DZ point 30 | mm | 7.048 | 7.049 | 0.01 % | 7.048 | -0.01 % |
| cas 101 DX point 40 | mm | 12.681 | 12.682 | 0.00 % | 12.681 | 0.00 % |
| cas 101 DZ point 40 | mm | -0.874 | -0.856 | -2.04 % | -0.874 | 0.00 % |
| cas 101 DZ point 41 | mm | -1.146 | -1.130 | -1.40 % | -1.146 | 0.03 % |
| cas 101 DX point 50 | mm | 5.011 | 5.011 | 0.00 % | 5.011 | 0.00 % |
| cas 101 DY point 50 | mm | -11.152 | -11.152 | 0.00 % | -11.152 | 0.00 % |
| cas 101 A1 FZ | N | 0 | 0 | 0 N | 0 | 0 N |
| cas 101 A2 FZ | N | 4196 | 4174 | -0.51 % | 4197 | 0.03 % |
| cas 101 G1 FX | N | -11220 | -11234 | 0.12 % | -11220 | 0.00 % |
| cas 101 A2 FX | N | -516 | -513 | -0.52 % | -516 | 0.02 % |
| cas 101 A2 FY | N | 1148 | 1142 | -0.50 % | 1149 | 0.04 % |
| cas 101 G1 FY | N | 3366 | 3370 | 0.12 % | 3366 | 0.00 % |
| cas 101 PF1 FX | N | 9728 | 9737 | 0.09 % | 9729 | 0.01 % |
| cas 101 PF1 FY | N | 2116 | 2118 | 0.11 % | 2116 | 0.00 % |
| cas 101 PF1 FZ | N | 6001 | 6003 | 0.04 % | 6002 | 0.01 % |
| cas 101 PF1 MX | N·m | -5662 | -5662 | 0.00 % | -5662 | 0.00 % |
| cas 101 PF1 MY | N·m | 20515 | 20525 | 0.05 % | 20515 | 0.00 % |
| cas 101 PF1 MZ | N·m | 3477 | 3481 | 0.10 % | 3477 | 0.00 % |
| cas 101 PF2 FX | N | 2007 | 2010 | 0.16 % | 2007 | 0.01 % |
| cas 101 PF2 FY | N | -6630 | -6631 | 0.01 % | -6630 | 0.00 % |
| cas 101 PF2 FZ | N | -118 | -97 | -17.66 % | -118 | 0.22 % |
| cas 101 PF2 MX | N·m | 701 | 619 | -11.66 % | 701 | 0.01 % |
| cas 101 PF2 MY | N·m | -1497 | -1491 | -0.40 % | -1497 | -0.03 % |
| cas 101 PF2 MZ | N·m | -4217 | -4214 | -0.07 % | -4217 | 0.00 % |

### Cas 200 — étendue 101 − 100

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| moment résultant point 10 | N·m | 21600 | 21608 | 0.04 % | 21600 | 0.00 % |
| moment résultant point 21 | N·m | 8182 | 8192 | 0.13 % | 8182 | 0.00 % |
| moment résultant point 30 | N·m | 2233 | 2234 | 0.03 % | 2233 | 0.02 % |
| moment résultant point 40 | N·m | 8718 | 8729 | 0.13 % | 8719 | 0.01 % |
| moment résultant point 50 | N·m | 10336 | 10342 | 0.06 % | 10336 | 0.00 % |
| moment résultant point 60 | N·m | 4447 | 4445 | -0.06 % | 4447 | 0.00 % |
| éq. (7) point 10, sans E_froid/E_chaud | MPa | 75.57 | 75.60 | 0.04 % | 75.57 | 0.01 % |
| éq. (7) coude, point 21, sans E_froid/E_chaud | MPa | 69.78 | 69.87 | 0.13 % | 69.78 | 0.01 % |
| éq. (7) coude, point 40, sans E_froid/E_chaud | MPa | 74.36 | 74.45 | 0.13 % | 74.37 | 0.01 % |
| éq. (7) point 50, sans E_froid/E_chaud | MPa | 36.16 | 36.19 | 0.07 % | 36.16 | 0.01 % |

## 4. Jeu de données `nl-jeux-seisme.fre`

Le calcul s’est arrêté sur une erreur d’ordre des cartes d’analyse (ordre imposé : `FREQ`, `LCAS`, `NCAS`, `RCAS`, `CCAS`, `CSTR`, puis `SPEC` ; jeu de données corrigé depuis). L’analyse modale avait déjà tourné : elle confirme l’essai 3 de la fiche (module à 300 °C, quatre supports actifs dans les deux sens). Les essais 1 et 2 restent à comparer.

### Fréquences propres — module à 300 °C, quatre supports bilatéraux

| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |
|---|---|---:|---:|---:|---:|---:|
| mode 1 | Hz | 9.07 | 9.09 | 0.26 % | 9.06 | -0.07 % |
| mode 2 | Hz | 17.24 | 17.38 | 0.79 % | 17.23 | -0.07 % |
| mode 3 | Hz | 21.70 | 21.80 | 0.47 % | 21.69 | -0.04 % |
| mode 4 | Hz | 52.83 | 53.18 | 0.66 % | 52.81 | -0.04 % |
| mode 5 | Hz | 55.51 | 55.53 | 0.04 % | 55.48 | -0.05 % |
| mode 6 | Hz | 73.96 | 73.70 | -0.35 % | 73.92 | -0.05 % |
| mode 7 | Hz | 79.37 | 79.95 | 0.73 % | 79.32 | -0.06 % |
| mode 8 | Hz | 82.45 | 83.44 | 1.21 % | 82.40 | -0.06 % |
| mode 9 | Hz | 86.06 | 86.87 | 0.94 % | 86.01 | -0.06 % |
| mode 10 | Hz | 97.59 | 98.01 | 0.43 % | 97.54 | -0.05 % |
