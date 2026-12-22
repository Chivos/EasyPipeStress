# Cas « NL-ADAMOS » — valeurs attendues

Comparaison du solveur temporel de l’application avec la méthode ADAMOS de PIPESTRESS (carte `PACC`), sur les mêmes accélérations. Fiche et fichiers écrits par `valeurs-attendues-adamos.mjs`. **Calculs exécutés : résultats et conclusions dans [comparaison-adamos.md](comparaison-adamos.md).**

## 1. `THACC` ou `THAFF` ?

`THACC` : accélérations imposées aux supports, donc un séisme (cartes `RACC` et `PACC`). `THAFF` : forces appliquées en des points de la ligne, par exemple un coup de bélier (cartes `GCAS` et `PCAS`). Ici, `THACC`.

## 2. Lancer les calculs

ADAMOS est la méthode de calcul de la carte `PACC`, pas un programme à installer. Tout se lance depuis un dossier de travail quelconque, où l’on copie les fichiers.

| Étape | Fichiers | Résultat |
|---|---|---|
| 1. Copier les fichiers dans un dossier sans espace dans son chemin, et y ouvrir une invite de commandes | tous | — |
| 2. Lancer FHFILE ; répondre `Y`, puis `nl-adamos-fhfile.cmd` | `nl-adamos-fhfile.cmd`, `nl-adamos.comp`, `nl-adamos-2.comp`, `nl-adamos.load`, `nl-adamos-2.load` | `nl-adamos.tac`, `nl-adamos-2.tac` (fichiers THACC, binaires) |
| 3. Lancer PIPESTRESS ; donner `nl-adamos-pipestress.cmd` | `nl-adamos-pipestress.cmd`, `nl-adamos-0.fre`, `nl-adamos.fre`, `nl-adamos-2.fre` | `.log`, `.err` et `.prx` des trois passages |

Les fichiers `.cmd` sont des fichiers de commandes de FHFILE et de PIPESTRESS, pas des scripts Windows : ne pas les ouvrir par un double-clic. Leurs noms de fichiers sont sans dossier : FHFILE coupe chaque ligne à 80 caractères (constaté, alors que l’aide en annonce 200), ce qui tronque un chemin long. Selon la version du logiciel, le premier mot-clé du fichier de commandes de PIPESTRESS est `CONTROL` au lieu de `PIPESTRESS`. Si PIPESTRESS est lancé depuis son interface, y indiquer le fichier `.tac` comme fichier THACC.

Il faut trois passages, car PIPESTRESS n’accepte qu’une carte `RACC` ou `PACC` par exécution. Une erreur dans un passage arrête aussi les suivants : dans ce cas, les lancer avec leur propre fichier de commandes. Sorties utiles : fréquences, poids, et rapports R-1, R-1.1, R-3 et R-6 des cas 40 et 50 (`.prr`).

**Constaté aux essais**

- `RACC` et `PACC` dans la même exécution : refusé (erreur 81, « more than 1 ADAMOS cases »), d’où le passage 0.
- `GAPR` avec des jeux nuls (passage 2) : pas de convergence. Appuis simples représentés par l’effort limite `L2` (réaction de poids) : pas de convergence non plus, même avec un jeu de 0,001 mm. Le poids est donc appliqué par une accélération verticale de 1 g établie en 2 s, avant le séisme, et les appuis sont à sens unique.
- Appuis simples : seule la coupure à 300 Hz avec des tolérances élargies converge ([comparaison-adamos.md](comparaison-adamos.md) § 5). Les mêmes réglages servent au passage 1.

## 3. Modèle

- Tube DN200 219,1 × 8,18 mm, P265GH, plein d’eau, sans calorifuge, 20 °C, 3 MPa ; pesanteur suivant −Z.
- Tracé horizontal : ancrage PF1 (point 10) ; 8 m suivant +X (appui au point 20, à 4 m) ; coude R = 305 mm ; 7 m suivant +Y (point 40, au milieu) ; coude ; 8 m suivant +X (point 60, au milieu) ; ancrage PF2 (point 70).
- Passage 1 : appuis verticaux bilatéraux A1, A2, A3 (points 20, 40, 60 ; 50 kN/mm) et trois butées de 20 kN/mm :

| Butée | Point | Direction | Jeu côté − (mm) | Jeu côté + (mm) |
|---|---|---|---|---|
| B1 | 20 | Y | 3 | 3 |
| B2 | 40 | X | 2 | 6 |
| B3 | 60 | Y | 4 | 4 |

- Passage 2 : A1, A2, A3 deviennent des appuis simples, sans butée ; accélération verticale × 4 pour les faire décoller.
- Accélérations : 10 s au pas de 5 ms, maximum 0,312 g (X), 0,312 g (Y), 0,210 g (Z) ; 0,839 g en Z au passage 2.
- Amortissement 5 % ; coupure 100 Hz dans l’application et au passage 0, 300 Hz aux passages 1 et 2.
- Modèles jumeaux : `nl-adamos.json` et `nl-adamos-2.json` (bouton Ouvrir de l’application).

## 4. Contrôles avant de comparer les chocs

Si ces valeurs diffèrent, l’écart vient du modèle ou des signaux, pas de la méthode.

| Fréquences (Hz) | |
|---|---|
| Passages 0 et 1, sans butée | 1,94 ; 5,47 ; 10,46 ; 10,99 ; 12,23 ; 15,32 ; 33,31 ; 35,02 |
| — PIPESTRESS | 1,94 ; 5,49 ; 10,46 ; 11,06 ; 12,24 ; 15,33 ; 33,26 ; 34,97 |
| Passage 2, carte `FREQ` (sans appui vertical) | 1,94 ; 1,96 ; 2,88 ; 10,46 ; 11,32 ; 12,23 ; 13,26 ; 15,32 |
| — PIPESTRESS | 1,94 ; 1,96 ; 2,88 ; 10,46 ; 11,32 ; 12,24 ; 13,30 ; 15,33 |

| Poids, réaction verticale (kN) | PF1 | A1 | A2 | A3 | PF2 |
|---|---|---|---|---|---|
| Cas 1 et 100 | 0,678 | 4,653 | 6,023 | 4,653 | 0,678 |
| — PIPESTRESS (cas 100) | 0,678 | 4,652 | 6,022 | 4,652 | 0,678 |

Cas 40 (`RACC`), calcul temporel linéaire sans butée (passage 0) :

| Grandeur | Unité | Application |
|---|---|---|
| 20 DY | mm | 18,90 |
| 40 DX | mm | 8,044 |
| 40 DY | mm | 51,23 |
| 60 DY | mm | 18,90 |
| PF1 FX | kN | 3,017 |
| PF1 FY | kN | 4,192 |
| PF1 FZ | kN | 0,401 |
| PF1 MX | kN·m | 0,261 |
| PF1 MY | kN·m | 0,387 |
| PF1 MZ | kN·m | 19,50 |
| PF2 FX | kN | 3,017 |
| PF2 FY | kN | 4,192 |
| PF2 FZ | kN | 0,401 |
| PF2 MX | kN·m | 0,261 |
| PF2 MY | kN·m | 0,387 |
| PF2 MZ | kN·m | 19,50 |
| A1 FZ | kN | 1,680 |
| A2 FZ | kN | 2,478 |
| A3 FZ | kN | 1,680 |

## 5. Lire les tableaux

- **Application** : ce que donne le solveur temporel.
- **Émulation** : ce que devrait donner ADAMOS d’après sa description, avec les mêmes masses et raideurs (`emulation-adamos.mjs`). C’est une estimation, pas un résultat de PIPESTRESS ; les résultats sont dans [comparaison-adamos.md](comparaison-adamos.md). La première colonne garde les modes jusqu’à 100 Hz et traite les autres en statique, comme le champ `FR` ; la seconde garde tous les modes.
- **Sensibilité** : variation des valeurs de l’application pour ± 1 % sur les jeux (passage 1) ou sur le séisme vertical (passage 2). Un écart plus petit n’a pas de signification.
- Déplacements et efforts : maximum en valeur absolue, variation due au seul séisme.

Les deux méthodes appliquent les 5 % aux modes de la configuration du moment, contacts compris : ADAMOS et l’émulation en recalculant ces modes, l’application par une formule équivalente (THEORIE § 8.3).

## 6. Passage 1 — butées à jeu

| Grandeur | Unité | Application | Émulation, modes ≤ 100 Hz | Émulation, tous les modes | Sensibilité (± 1 %) |
|---|---|---|---|---|---|
| 20 DY | mm | 3,708 | 3,702 | 3,704 | 1,1 % |
| 40 DX | mm | 6,437 | 6,443 | 6,438 | 0,9 % |
| 40 DY | mm | 25,08 | 25,11 | 25,11 | 0,8 % |
| 60 DY | mm | 4,621 | 4,617 | 4,617 | 0,9 % |
| PF1 FX | kN | 13,66 | 10,91 | 13,83 | 0,7 % |
| PF1 FY | kN | 6,109 | 6,031 | 6,200 | 0,1 % |
| PF1 FZ | kN | 0,401 | 0,401 | 0,401 | 0,0 % |
| PF1 MX | kN·m | 0,262 | 0,261 | 0,261 | 0,0 % |
| PF1 MY | kN·m | 0,387 | 0,387 | 0,387 | 0,0 % |
| PF1 MZ | kN·m | 7,140 | 6,997 | 7,251 | 0,8 % |
| PF2 FX | kN | 13,68 | 10,94 | 14,00 | 0,7 % |
| PF2 FY | kN | 5,215 | 5,147 | 5,574 | 0,8 % |
| PF2 FZ | kN | 0,401 | 0,401 | 0,401 | 0,0 % |
| PF2 MX | kN·m | 0,262 | 0,261 | 0,261 | 0,0 % |
| PF2 MY | kN·m | 0,387 | 0,387 | 0,387 | 0,0 % |
| PF2 MZ | kN·m | 8,452 | 8,349 | 8,594 | 0,9 % |
| A1 FZ | kN | 1,681 | 1,681 | 1,681 | 0,0 % |
| A2 FZ | kN | 2,479 | 2,477 | 2,477 | 0,0 % |
| A3 FZ | kN | 1,681 | 1,681 | 1,681 | 0,0 % |
| B1 FY | kN | 14,16 | 14,05 | 14,09 | 1,4 % |
| B2 FX | kN | 16,54 | 16,50 | 16,44 | 0,2 % |
| B3 FY | kN | 12,42 | 12,35 | 12,34 | 0,4 % |

Changements d’état B1 / B2 / B3 : 146 / 82 / 134 pour l’application (calcul prolongé de 3 s après le signal), 146 / 84 / 130 pour l’émulation.

## 7. Passage 2 — appuis simples

| Grandeur | Unité | Application | Émulation, modes ≤ 100 Hz | Émulation, tous les modes | Sensibilité (± 1 %) |
|---|---|---|---|---|---|
| 20 DY | mm | 18,90 | 18,90 | 18,90 | 0,0 % |
| 20 DZ | mm | 1,697 | 1,699 | 1,698 | 4,0 % |
| 40 DX | mm | 8,047 | 8,044 | 8,044 | 0,0 % |
| 40 DY | mm | 51,25 | 51,23 | 51,23 | 0,0 % |
| 40 DZ | mm | 4,632 | 4,635 | 4,633 | 3,5 % |
| 60 DY | mm | 18,90 | 18,90 | 18,90 | 0,0 % |
| 60 DZ | mm | 1,697 | 1,699 | 1,698 | 4,0 % |
| PF1 FX | kN | 3,017 | 3,004 | 3,016 | 0,0 % |
| PF1 FY | kN | 4,193 | 4,192 | 4,192 | 0,0 % |
| PF1 FZ | kN | 6,419 | 2,850 | 6,394 | 10,6 % |
| PF1 MX | kN·m | 0,911 | 0,911 | 0,911 | 1,4 % |
| PF1 MY | kN·m | 4,359 | 3,014 | 4,362 | 9,4 % |
| PF1 MZ | kN·m | 19,50 | 19,50 | 19,50 | 0,0 % |
| PF2 FX | kN | 3,017 | 3,004 | 3,016 | 0,0 % |
| PF2 FY | kN | 4,193 | 4,192 | 4,192 | 0,0 % |
| PF2 FZ | kN | 6,418 | 2,850 | 6,394 | 10,6 % |
| PF2 MX | kN·m | 0,911 | 0,911 | 0,911 | 1,4 % |
| PF2 MY | kN·m | 4,359 | 3,014 | 4,362 | 9,4 % |
| PF2 MZ | kN·m | 19,50 | 19,50 | 19,50 | 0,0 % |
| A1 FZ | kN | 11,74 | 8,550 | 11,71 | 8,4 % |
| A2 FZ | kN | 14,33 | 13,08 | 14,31 | 4,4 % |
| A3 FZ | kN | 11,74 | 8,550 | 11,71 | 8,4 % |

Changements d’état A1 / A2 / A3 : 10 / 24 / 10 pour l’application, 10 / 24 / 10 pour l’émulation. Les efforts sur A1, A2 et A3 sont des variations : l’effort total sur l’appui s’obtient en ajoutant le poids.
