# NL-ESSAIS : valeurs attendues

Fiche produite par `valeurs-attendues-essais.mjs`, à ne pas modifier à la main. Jeu de données : `nl-essais.fre`.

Le jeu de données reprend `nl-collecteur.fre` sans changer le collecteur, et pose cinq questions en un seul passage du logiciel de référence. Les valeurs ci-dessous sont celles de l’application dans sa discrétisation par défaut : la comparaison fine se fera, comme pour le collecteur, dans la discrétisation du listing (`comparaison-listings.mjs`). Un écart de quelques dixièmes de pour-cent sur les efforts est donc normal à ce stade.

## Questions posées

| N° | Carte | Question | Réglage de l’application comparé |
|---|---|---|---|
| 1 | `TITL BL=3` | Le poids réparti du logiciel donne-t-il les réactions de l’application sans concentrer le poids aux points de masse ? | poids réparti (par défaut) |
| 2 | `TITL GC=1` | Réponses mode par mode et solutions rigides imprimées : contrôle terme à terme du cumul. | — |
| 3 | `FREQ RF=2 LO=1` | Modes au module à chaud : l’option « à chaud » de l’application donne-t-elle les mêmes fréquences ? | module des modes « à chaud » |
| 4 | `RCAS` 70 à 73 | Amortissement par défaut du cumul CQC, 5 % constant, méthode de Gupta, cumul quadratique. | voir § 4 |
| 5 | `CRED`, `ERED` | Indice de contrainte des réductions et de leurs soudures d’extrémité en RCC-M classe 2. | réductions, soudures brutes ou arasées |

Variante possible, en changeant une seule ligne : `BL=8` au lieu de `BL=3` ajoute l’inertie de rotation des masses (question 13 bis de QUESTIONS.md) ; à comparer aux fréquences de la question 3.

## 1. Poids réparti (`BL=3`) : réactions du cas 1

Cas 1 (`LCAS CA=1`, poids + pression, supports bilatéraux) dans l’application : supports non linéaires remplacés par des appuis bilatéraux, comme le fait le logiciel dans les cas `LCAS`. Réactions verticales (N, vers le haut positif) :

| Support | PF1 | PF2 | PF3 | PF4 | A1 | A2 | G2 | A3 | G1 | V1 | V2 | C1 | PF5 | PF6 | B1 | B2 | B3 | B4 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| F_Z (N) | -240 | 1301 | 269 | 679 | 3988 | 4481 | 0 | 3028 | 0 | 3458 | 5832 | 1180 | 1068 | 80 | 1332 | 587 | 70 | 157 |

Poids total repris : 27269 N. Avec `BL=0` (jeu de données du collecteur), le poids concentré aux points de masse déplaçait ces réactions de quelques pour-cent près des ancrages.

## 2. Réponses modales imprimées (`GC=1`)

Rien à calculer d’avance : le listing imprime les cas internes du logiciel (réponse de chaque mode, solution rigide, masse manquante). Ils servent à comparer terme à terme si l’un des séismes du § 4 s’écarte de l’application.

## 3. Modes au module à chaud (`FREQ RF=2`)

L’application calcule 47 modes jusqu’à 100 Hz avec E à 300 °C (184 GPa) au lieu de E à 20 °C. Le collecteur et la ligne des réductions sont indépendants : leurs modes alternent dans la liste. Dix premières fréquences (Hz) :

| Mode | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| f (Hz) | 4,674 | 5,852 | 7,137 | 8,632 | 9,097 | 10,654 | 12,127 | 13,379 | 16,739 | 19,949 |

Rapport attendu avec le module à froid : √(184/203) = 0,9521 sur chaque fréquence, l’ancien jeu de données ayant `RF=1` (cas 1 à 20 °C). La règle du logiciel est déjà confirmée sur le cas « NL-JEUX-SEISME » avec un module saisi à la main ; ici, c’est l’option « à chaud » de l’application qui est comparée.

## 4. Séisme : quatre combinaisons du même spectre

Méthode de Gupta : f₁ = SA_max/(2π·SV_max) = 3,000 Hz, f₂ = (f₁ + 2·f_ZPA)/3 = 67,667 Hz avec f_ZPA = 100 Hz (coupure). Ces valeurs sont données au logiciel sur la carte `SPEC EV=3` (`F1`, `F2` après chaque `DI`) ; sans elles, il considérerait chaque mode comme entièrement périodique ou rigide.

| Cas | Combinaison | Réglage de l’application |
|---|---|---|
| 70 | CQC, amortissement par défaut du logiciel (Code Case N-411-1) | `dampingLaw: "variable"`, `dampLow: 5`, `fLow: 10`, `dampHigh: 2`, `fHigh: 20` |
| 71 | CQC, amortissement de 5 % constant (réglage de l’application) | par défaut (5 %) |
| 72 | CQC à 5 %, part rigide des modes par la méthode de Gupta | `rigid: "gupta"` |
| 73 | cumul quadratique des modes (indépendant de l’amortissement) | `modal: "SRSS"` |

Réactions sismiques (valeurs maximales sans signe, N et N·m) :

| Support | cas 70 | cas 71 | cas 72 | cas 73 |
|---|---:|---:|---:|---:|
| PF1 FX | 3542 | 3682 | 4563 | 3469 |
| PF1 FY | 2986 | 2985 | 3173 | 2912 |
| PF1 FZ | 430 | 436 | 375 | 434 |
| PF1 MZ | 6560 | 6560 | 6755 | 6414 |
| PF2 FX | 2560 | 2556 | 2697 | 2554 |
| PF3 FZ | 2701 | 2701 | 2716 | 2678 |
| A1 FZ | 951 | 970 | 1130 | 960 |
| A2 FZ | 2849 | 2847 | 2927 | 2948 |
| G1 FX | 3085 | 3106 | 3254 | 3050 |
| SN1 FZ | 1824 | 1840 | 1787 | 1873 |
| SN3 FY | 4638 | 4658 | 4578 | 4617 |
| PF5 FX | 799 | 798 | 929 | 799 |
| PF5 MY | 167 | 167 | 133 | 167 |
| PF6 FY | 385 | 389 | 472 | 384 |
| B2 FZ | 102 | 102 | 131 | 102 |
| B4 FZ | 28 | 28 | 32 | 28 |

Le cas 70 reprend le constat de la comparaison du collecteur (QUESTIONS § 3 ter) : sans `BT`, le logiciel prend l’amortissement du Code Case N-411-1, et l’application rejouée avec cette loi concorde à 0,04 %. Le cas 71 vérifie l’autre sens : avec `BT=5.`, il doit concorder avec le réglage par défaut de l’application. Le cas 72 compare la méthode de Gupta, jamais comparée jusqu’ici ; le cas 73 le cumul quadratique avec masse manquante.

## 5. Réductions en RCC-M classe 2

Le logiciel modélise une réduction par un élément droit dont la section change à mi-longueur ; l’application la découpe en six tronçons de section variable. Les contraintes sont donc comparées aux extrémités, en indice et en contrainte.

Règles de l’application (figure C 3680.1) : corps i = 0,5 + 0,01·α·√(D₂/t₂), borné à [1 ; 2], avec l’angle saisi ; 2,0 sans angle saisi (avec un avertissement) et hors domaine (α > 60° ou D/t > 100) ; soudures d’extrémité i = 1,8 brutes (par défaut) ou 1,0 arasées. La figure donne aussi i = 1,0 à une soudure brute si t > 4,75 mm et si le défaut d’alignement reste sous 0,1·t (QUESTIONS § 7 bis) : les réductions R1 et R2 posent cette question.

| Réduction | Points | Sections | Carte | Question | α application (°) | i corps | i soudures (application) |
|---|---|---|---|---|---:|---:|---:|
| R1 | 210 → 211 | DN200 → DN150 | `CRED EW=2 AN=9.5` | angle donné, soudures brutes, t = 7,11 mm > 4,75 mm | 9,5 | 1,000 | 1,8 |
| R2 | 220 → 221 | DN150 → DN100 | `CRED EW=2 MM=0.5` | angle non donné, soudures brutes, défaut d’alignement 0,5 mm ≤ 0,1·t | non saisi | 2,000 | 1,8 |
| R3 | 240 → 241 | DN100 → DN80 | `CRED EW=1` | angle non donné, soudures arasées | non saisi | 2,000 | 1,0 |
| R4 | 250 → 251 | DN80 → DN50 | `ERED EW=2 AN=17.8` | excentrique, soudures brutes, t = 3,91 mm ≤ 4,75 mm | 17,8 | 1,199 | 1,8 |
| R5 | 260 → 261 | DN50 → DN80 | `CRED` | élargissement (petit bout en premier), ni angle ni soudure déclarés | non saisi | 2,000 | 1,8 |

Contraintes aux extrémités des réductions (MPa) : éq. (6) poids + pression (cas 1), éq. (7) dilatation (cas 2), éq. (10) niveau C avec le séisme 71 (cas 520). Pour chaque point, la valeur la plus forte des éléments qui y aboutissent :

| Point | Côté | i | Éq. (6) | Éq. (7) | Éq. (10) C |
|---|---|---:|---:|---:|---:|
| 210 | entrée R1 | 1,800 | 21,13 | 53,98 | 22,20 |
| 211 | sortie R1 | 1,800 | 19,70 | 100,11 | 21,46 |
| 220 | entrée R2 | 2,000 | 22,91 | 43,02 | 25,16 |
| 221 | sortie R2 | 2,000 | 25,88 | 95,93 | 31,91 |
| 240 | entrée R3 | 2,000 | 19,09 | 43,65 | 25,24 |
| 241 | sortie R3 | 2,000 | 19,94 | 76,99 | 31,88 |
| 250 | entrée R4 | 1,800 | 12,59 | 20,71 | 21,95 |
| 251 | sortie R4 | 1,800 | 12,79 | 54,77 | 39,52 |
| 260 | entrée R5 | 2,000 | 14,91 | 104,98 | 37,66 |
| 261 | sortie R5 | 2,000 | 12,91 | 37,37 | 21,48 |

Ce qu’il faut relever dans le listing, pour chaque réduction : l’indice i imprimé aux deux extrémités (corps et soudure), l’angle retenu quand `AN` est absent (R2, R3, R5), le petit bout retenu pour l’élargissement R5, et l’effet de `EW` absent (R5) ou arasé (R3).

## Avant de lancer

- La ligne des réductions commence par `JUNC PT=200` sur un point défini par `COOR` et n’est pas reliée au collecteur. Si le logiciel refuse une structure en deux parties, supprimer le bloc « LIGNE DES REDUCTIONS » et le relancer seul avec l’en-tête du jeu de données : les questions 1 à 4 ne dépendent pas de la ligne.
- L’emplacement de `F1` et `F2` (juste après `DI=`) suit l’aide en ligne de la carte `SPEC` ; à vérifier sur le premier passage.
- `GC=1` allonge nettement le listing (réponses de chaque mode pour quatre séismes).
