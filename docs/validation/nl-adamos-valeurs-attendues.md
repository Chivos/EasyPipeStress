# Cas « NL-ADAMOS » — valeurs attendues

Comparaison du solveur temporel de l’application avec la méthode ADAMOS de PIPESTRESS (carte `PACC`), sur les mêmes accélérations. Fiche et fichiers écrits par `valeurs-attendues-adamos.mjs`. Les essais ont validé les fichiers d’accélérations, les fréquences et le poids (§ 4). **Les passages 0 et 1 aboutissent ; le passage 2 ne converge pas encore.**

## 1. `THACC` ou `THAFF` ?

`THACC` : accélérations imposées aux supports, donc un séisme (cartes `RACC` et `PACC`). `THAFF` : forces appliquées en des points de la ligne, par exemple un coup de bélier (cartes `GCAS` et `PCAS`). Ici, `THACC`.

## 2. Lancer les calculs

ADAMOS est la méthode de calcul de la carte `PACC`, pas un programme à installer. Tout se lance depuis un dossier de travail quelconque, où l’on copie les fichiers.

| Étape | Fichiers | Résultat |
|---|---|---|
| 1. Copier les fichiers dans un dossier sans espace dans son chemin, et y ouvrir une invite de commandes | tous | — |
| 2. Lancer FHFILE ; répondre `Y`, puis `nl-adamos-fhfile.cmd` | `nl-adamos-fhfile.cmd`, `nl-adamos.comp`, `nl-adamos-2.comp`, `nl-adamos.load` | `nl-adamos.tac`, `nl-adamos-2.tac` (fichiers THACC, binaires) |
| 3. Lancer PIPESTRESS ; donner `nl-adamos-pipestress.cmd` | `nl-adamos-pipestress.cmd`, `nl-adamos-0.fre`, `nl-adamos.fre`, `nl-adamos-2.fre` | `.log`, `.err` et `.prx` des trois passages |

Les fichiers `.cmd` sont des fichiers de commandes de FHFILE et de PIPESTRESS, pas des scripts Windows : ne pas les ouvrir par un double-clic. Leurs noms de fichiers sont sans dossier : FHFILE coupe chaque ligne à 80 caractères (constaté, alors que l’aide en annonce 200), ce qui tronque un chemin long. Selon la version du logiciel, le premier mot-clé du fichier de commandes de PIPESTRESS est `CONTROL` au lieu de `PIPESTRESS`. Si PIPESTRESS est lancé depuis son interface, y indiquer le fichier `.tac` comme fichier THACC.

Il faut trois passages, car PIPESTRESS n’accepte qu’une carte `RACC` ou `PACC` par exécution. Une erreur dans un passage arrête aussi les suivants : dans ce cas, les lancer avec leur propre fichier de commandes. Sorties utiles : fréquences, poids, et rapports R-1, R-1.1, R-3 et R-6 des cas 40 et 50 (`.prr`).

**Constaté aux essais**

- `RACC` et `PACC` dans la même exécution : refusé (erreur 81, « more than 1 ADAMOS cases »), d’où le passage 0.
- `GAPR` avec des jeux nuls (passage 2) : pas de convergence à t = 0,15 ms. Avec un jeu de 0,001 mm de chaque côté, l’arrêt n’est repoussé qu’à t = 7 ms (`FR=100.`), 80 ms (`FR=300.`) ou 0,39 s (tolérances `E1` et `E2` élargies). Ce jeu est à comparer aux 0,093 mm d’écrasement de l’appui A1 sous le poids.

**Points à surveiller**

- `GAPR` avec l’effort limite `L2` (passage 2) : c’est la représentation choisie ici pour un appui simple chargé par le poids, puisqu’ADAMOS part du repos sans le poids. Elle suppose que l’appui se recharge par le même chemin (courbe sans hystérésis), comme le montre la figure de l’aide.
- Durée du calcul : toute la durée du signal. Le champ `AT` de `PACC` permet de la réduire.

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
- Amortissement 5 % ; coupure 100 Hz.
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
- **Émulation** : ce que devrait donner ADAMOS d’après sa description, avec les mêmes masses et raideurs (`emulation-adamos.mjs`). C’est une estimation, pas un résultat de PIPESTRESS. La première colonne garde les modes jusqu’à 100 Hz et traite les autres en statique, comme le champ `FR` ; la seconde garde tous les modes.
- **Sensibilité** : variation des valeurs de l’application pour ± 1 % sur les jeux (passage 1) ou sur le séisme vertical (passage 2). Un écart plus petit n’a pas de signification.
- Déplacements et efforts : maximum en valeur absolue, variation due au seul séisme.

**La différence attendue tient à l’amortissement.** ADAMOS applique les 5 % aux modes de la configuration du moment, contacts compris ; l’application, aux modes de la configuration de départ. Sans amortissement, l’application et l’émulation concordent (test automatique `tests/adamos.test.mjs`).

## 6. Passage 1 — butées à jeu

| Grandeur | Unité | Application | Émulation, modes ≤ 100 Hz | Émulation, tous les modes | Sensibilité (± 1 %) |
|---|---|---|---|---|---|
| 20 DY | mm | 3,836 | 3,702 | 3,704 | 0,9 % |
| 40 DX | mm | 6,562 | 6,443 | 6,438 | 0,8 % |
| 40 DY | mm | 25,47 | 25,11 | 25,11 | 0,9 % |
| 60 DY | mm | 4,737 | 4,617 | 4,617 | 0,9 % |
| PF1 FX | kN | 14,91 | 10,91 | 13,83 | 1,0 % |
| PF1 FY | kN | 7,324 | 6,031 | 6,200 | 0,7 % |
| PF1 FZ | kN | 0,401 | 0,401 | 0,401 | 0,0 % |
| PF1 MX | kN·m | 0,261 | 0,261 | 0,261 | 0,0 % |
| PF1 MY | kN·m | 0,387 | 0,387 | 0,387 | 0,0 % |
| PF1 MZ | kN·m | 7,538 | 6,997 | 7,251 | 1,5 % |
| PF2 FX | kN | 14,93 | 10,94 | 14,00 | 1,1 % |
| PF2 FY | kN | 6,295 | 5,147 | 5,574 | 0,8 % |
| PF2 FZ | kN | 0,401 | 0,401 | 0,401 | 0,0 % |
| PF2 MX | kN·m | 0,261 | 0,261 | 0,261 | 0,0 % |
| PF2 MY | kN·m | 0,387 | 0,387 | 0,387 | 0,0 % |
| PF2 MZ | kN·m | 8,639 | 8,349 | 8,594 | 1,2 % |
| A1 FZ | kN | 1,680 | 1,681 | 1,681 | 0,0 % |
| A2 FZ | kN | 2,478 | 2,477 | 2,477 | 0,0 % |
| A3 FZ | kN | 1,680 | 1,681 | 1,681 | 0,0 % |
| B1 FY | kN | 16,71 | 14,05 | 14,09 | 0,6 % |
| B2 FX | kN | 18,95 | 16,50 | 16,44 | 0,5 % |
| B3 FY | kN | 14,74 | 12,35 | 12,34 | 0,6 % |

Changements d’état B1 / B2 / B3 : 172 / 96 / 164 pour l’application (calcul prolongé de 3 s après le signal), 146 / 84 / 130 pour l’émulation.

Les butées sont ouvertes au départ. Pendant un choc, l’émulation amortit aussi le contact : ses efforts de choc sont plus faibles. L’application est ici **majorante**.

## 7. Passage 2 — appuis simples

| Grandeur | Unité | Application | Émulation, modes ≤ 100 Hz | Émulation, tous les modes | Sensibilité (± 1 %) |
|---|---|---|---|---|---|
| 20 DY | mm | 18,90 | 18,90 | 18,90 | 0,0 % |
| 20 DZ | mm | 1,307 | 1,699 | 1,698 | 3,9 % |
| 40 DX | mm | 8,044 | 8,044 | 8,044 | 0,0 % |
| 40 DY | mm | 51,23 | 51,23 | 51,23 | 0,0 % |
| 40 DZ | mm | 3,255 | 4,635 | 4,633 | 3,2 % |
| 60 DY | mm | 18,90 | 18,90 | 18,90 | 0,0 % |
| 60 DZ | mm | 1,307 | 1,699 | 1,698 | 3,9 % |
| PF1 FX | kN | 3,016 | 3,004 | 3,016 | 0,0 % |
| PF1 FY | kN | 4,192 | 4,192 | 4,192 | 0,0 % |
| PF1 FZ | kN | 2,851 | 2,850 | 6,394 | 15,2 % |
| PF1 MX | kN·m | 0,901 | 0,911 | 0,911 | 1,4 % |
| PF1 MY | kN·m | 2,687 | 3,014 | 4,362 | 14,5 % |
| PF1 MZ | kN·m | 19,50 | 19,50 | 19,50 | 0,0 % |
| PF2 FX | kN | 3,017 | 3,004 | 3,016 | 0,0 % |
| PF2 FY | kN | 4,192 | 4,192 | 4,192 | 0,0 % |
| PF2 FZ | kN | 2,851 | 2,850 | 6,394 | 15,2 % |
| PF2 MX | kN·m | 0,901 | 0,911 | 0,911 | 1,4 % |
| PF2 MY | kN·m | 2,687 | 3,014 | 4,362 | 14,5 % |
| PF2 MZ | kN·m | 19,50 | 19,50 | 19,50 | 0,0 % |
| A1 FZ | kN | 6,085 | 8,550 | 11,71 | 1,6 % |
| A2 FZ | kN | 9,320 | 13,08 | 14,31 | 1,9 % |
| A3 FZ | kN | 6,085 | 8,550 | 11,71 | 1,6 % |

Changements d’état A1 / A2 / A3 : 8 / 18 / 8 pour l’application, 10 / 24 / 10 pour l’émulation. Les efforts sur A1, A2 et A3 sont des variations : l’effort total sur l’appui s’obtient en ajoutant le poids.

Les appuis sont fermés au départ, avec des modes verticaux plus rapides. Quand la ligne décolle, l’application garde l’amortissement de ces modes, trop fort pour la ligne en l’air. Le soulèvement et l’effort de retombée y sont plus faibles : l’application est ici **minorante**.

C’est la question principale posée à PIPESTRESS : si ses résultats suivent l’émulation, la convention d’amortissement du solveur temporel est à revoir (QUESTIONS § 3 bis).
