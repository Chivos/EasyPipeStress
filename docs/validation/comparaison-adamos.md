# Cas « NL-ADAMOS » — comparaison avec la méthode ADAMOS

Solveur temporel de l’application face à la carte `PACC` de PIPESTRESS, sur les mêmes accélérations. Modèle, jeux de données et marche à suivre : [nl-adamos-valeurs-attendues.md](nl-adamos-valeurs-attendues.md). Fiche écrite par `comparaison-adamos.mjs` à partir de `listings/nl-adamos.json`.

- **Application** : solveur temporel. Le taux d’amortissement s’applique aux modes de la configuration de départ.
- **Émulation** : méthode ADAMOS programmée d’après sa description (`emulation-adamos.mjs`), avec les masses et raideurs de l’application. Le taux s’applique aux modes de la configuration du moment.

## 1. Conclusions

**Sans contact, l’application est validée** : 0,2 % d’écart médian sur les déplacements, réactions et moments.

**L’émulation reproduit PIPESTRESS**, avec un écart médian de 0,7 % sur les butées et de 0,7 % sur les appuis simples. L’écart entre l’application et PIPESTRESS vient donc de ce qui les distingue : la règle d’amortissement.

| Butées à jeu, 5 % | Application | Émulation |
|---|---|---|
| Efforts sur les butées B1, B2, B3 | +14 à +19 % | −2 à +1 % |
| Efforts horizontaux aux ancrages | +6 à +14 % | −4 à +1 % |
| Déplacements horizontaux | +2 à +4 % | 0 % |
| Écart médian, toutes grandeurs | 4,1 % | 0,7 % |

| Appuis simples qui décollent, 5 % | Application | Émulation |
|---|---|---|
| Effort total sur les appuis A1, A2, A3 | −36 à −26 % | −2 % |
| Soulèvement au point 40 | −29 % | +2 % |
| Effort vertical aux ancrages | −61 % | −11 % |
| Écart médian, toutes grandeurs | 1,0 % | 0,7 % |

1. **Butées ouvertes au départ : l’application est majorante.** Le contact n’y est pas amorti.
2. **Appuis simples fermés au départ : l’application est minorante.** La ligne en l’air garde l’amortissement des modes « appuis fermés », plus rapides : il est trop fort pour elle. Le soulèvement et l’effort de retombée sont sous-estimés. C’est le point à corriger (QUESTIONS § 3 bis, point 9).
3. **Moments au droit des supports à contact** : l’émulation dépasse PIPESTRESS de +9 à +10 % aux points 20 et 60 avec les modes jusqu’à 300 Hz, et de +18 à +19 % jusqu’à 100 Hz. L’écart diminue quand PIPESTRESS garde plus de modes : il vient vraisemblablement de sa troncature modale, qui arrondit la pointe de moment sous un effort concentré. Même constat aux trois appuis simples (+10 à +11 %). Aux autres points, les moments de l’émulation concordent à 2 % près.
4. **À 0,5 % d’amortissement**, l’application n’est plus systématiquement majorante sur les butées (−12 à +14 %). Les chocs répétés sont alors très sensibles au moindre détail : même l’émulation s’écarte de PIPESTRESS (−10 à +31 %).

## 2. Passage 0 — linéaire, sans butée

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 18,89 | 18,90 | 0,0 % | 18,90 | 0,0 % |
| 31 DX | mm | 1,609 | 1,611 | +0,2 % | 1,611 | +0,2 % |
| 31 DY | mm | 51,22 | 51,23 | 0,0 % | 51,23 | 0,0 % |
| 40 DX | mm | 8,034 | 8,044 | +0,1 % | 8,044 | +0,1 % |
| 40 DY | mm | 51,22 | 51,23 | 0,0 % | 51,23 | 0,0 % |
| 51 DY | mm | 49,31 | 49,32 | 0,0 % | 49,32 | 0,0 % |
| 60 DY | mm | 18,89 | 18,90 | 0,0 % | 18,90 | 0,0 % |
| PF1 FX | kN | 2,997 | 3,017 | +0,7 % | 3,004 | +0,2 % |
| PF1 FY | kN | 4,175 | 4,192 | +0,4 % | 4,192 | +0,4 % |
| PF1 FZ | kN | 0,403 | 0,401 | −0,6 % | 0,401 | −0,6 % |
| PF1 MZ | kN·m | 19,45 | 19,50 | +0,2 % | 19,50 | +0,2 % |
| PF2 FX | kN | 2,997 | 3,017 | +0,7 % | 3,004 | +0,2 % |
| PF2 FY | kN | 4,175 | 4,192 | +0,4 % | 4,192 | +0,4 % |
| PF2 FZ | kN | 0,403 | 0,401 | −0,6 % | 0,401 | −0,6 % |
| PF2 MZ | kN·m | 19,45 | 19,50 | +0,2 % | 19,50 | +0,2 % |
| A1 FZ | kN | 1,685 | 1,680 | −0,3 % | 1,681 | −0,2 % |
| A2 FZ | kN | 2,478 | 2,478 | 0,0 % | 2,477 | 0,0 % |
| A3 FZ | kN | 1,685 | 1,680 | −0,3 % | 1,681 | −0,2 % |
| Moment en 10 | kN·m | 19,46 | 19,50 | +0,2 % | 19,50 | +0,2 % |
| Moment en 20 | kN·m | 5,509 | 5,515 | +0,1 % | 5,515 | +0,1 % |
| Moment en 30 | kN·m | 5,886 | 5,871 | −0,3 % | 5,871 | −0,3 % |
| Moment en 31 | kN·m | 6,692 | 6,691 | 0,0 % | 6,691 | 0,0 % |
| Moment en 40 | kN·m | 8,409 | 8,419 | +0,1 % | 8,419 | +0,1 % |
| Moment en 50 | kN·m | 6,692 | 6,691 | 0,0 % | 6,691 | 0,0 % |
| Moment en 51 | kN·m | 5,886 | 5,871 | −0,3 % | 5,871 | −0,3 % |
| Moment en 60 | kN·m | 5,509 | 5,515 | +0,1 % | 5,515 | +0,1 % |
| Moment en 70 | kN·m | 19,46 | 19,50 | +0,2 % | 19,50 | +0,2 % |

## 3. Passage 1 — butées à jeu

PIPESTRESS : modes jusqu’à 300 Hz, tolérances élargies.

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 3,700 | 3,836 | +3,7 % | 3,704 | +0,1 % |
| 31 DX | mm | 1,398 | 1,501 | +7,4 % | 1,407 | +0,6 % |
| 31 DY | mm | 25,07 | 25,47 | +1,6 % | 25,11 | +0,1 % |
| 31 DZ | mm | 1,337 | 1,342 | +0,4 % | 1,342 | +0,3 % |
| 40 DX | mm | 6,445 | 6,562 | +1,8 % | 6,438 | −0,1 % |
| 40 DY | mm | 25,07 | 25,47 | +1,6 % | 25,11 | +0,1 % |
| 51 DY | mm | 23,63 | 23,99 | +1,5 % | 23,66 | +0,1 % |
| 51 DZ | mm | 1,408 | 1,413 | +0,3 % | 1,413 | +0,3 % |
| 60 DY | mm | 4,626 | 4,737 | +2,4 % | 4,617 | −0,2 % |
| PF1 FX | kN | 13,89 | 14,91 | +7,4 % | 13,77 | −0,9 % |
| PF1 FY | kN | 6,417 | 7,324 | +14,1 % | 6,164 | −3,9 % |
| PF1 MZ | kN·m | 7,241 | 7,538 | +4,1 % | 7,271 | +0,4 % |
| PF2 FX | kN | 14,14 | 14,93 | +5,6 % | 13,93 | −1,5 % |
| PF2 FY | kN | 5,589 | 6,295 | +12,6 % | 5,669 | +1,4 % |
| PF2 MZ | kN·m | 8,509 | 8,639 | +1,5 % | 8,625 | +1,4 % |
| A1 FZ | kN | 1,685 | 1,680 | −0,3 % | 1,681 | −0,2 % |
| B1 FY | kN | 13,99 | 16,71 | +19,4 % | 14,09 | +0,7 % |
| A2 FZ | kN | 2,480 | 2,478 | −0,1 % | 2,477 | −0,1 % |
| B2 FX | kN | 16,60 | 18,95 | +14,2 % | 16,44 | −1,0 % |
| A3 FZ | kN | 1,685 | 1,680 | −0,3 % | 1,681 | −0,2 % |
| B3 FY | kN | 12,53 | 14,74 | +17,7 % | 12,34 | −1,5 % |
| Moment en 10 | kN·m | 7,256 | 7,553 | +4,1 % | 7,286 | +0,4 % |
| Moment en 20 | kN·m | 13,06 | 15,39 | +17,9 % | 14,31 | +9,6 % |
| Moment en 30 | kN·m | 7,144 | 7,508 | +5,1 % | 7,090 | −0,8 % |
| Moment en 31 | kN·m | 7,472 | 7,907 | +5,8 % | 7,610 | +1,8 % |
| Moment en 40 | kN·m | 7,376 | 7,658 | +3,8 % | 7,257 | −1,6 % |
| Moment en 50 | kN·m | 6,960 | 7,538 | +8,3 % | 7,103 | +2,1 % |
| Moment en 51 | kN·m | 6,924 | 7,284 | +5,2 % | 6,865 | −0,8 % |
| Moment en 60 | kN·m | 11,78 | 13,93 | +18,3 % | 12,86 | +9,2 % |
| Moment en 70 | kN·m | 8,522 | 8,652 | +1,5 % | 8,638 | +1,4 % |

Avec les modes jusqu’à 100 Hz seulement :

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 3,702 | 3,836 | +3,6 % | 3,702 | 0,0 % |
| 31 DX | mm | 1,413 | 1,501 | +6,3 % | 1,411 | −0,1 % |
| 31 DY | mm | 25,03 | 25,47 | +1,7 % | 25,11 | +0,3 % |
| 31 DZ | mm | 1,336 | 1,342 | +0,4 % | 1,342 | +0,4 % |
| 40 DX | mm | 6,478 | 6,562 | +1,3 % | 6,443 | −0,5 % |
| 40 DY | mm | 25,04 | 25,47 | +1,7 % | 25,11 | +0,3 % |
| 51 DY | mm | 23,60 | 23,99 | +1,6 % | 23,65 | +0,2 % |
| 51 DZ | mm | 1,408 | 1,413 | +0,3 % | 1,413 | +0,3 % |
| 60 DY | mm | 4,640 | 4,737 | +2,1 % | 4,617 | −0,5 % |
| PF1 FX | kN | 11,93 | 14,91 | +25,0 % | 10,91 | −8,5 % |
| PF1 FY | kN | 5,675 | 7,324 | +29,0 % | 6,031 | +6,3 % |
| PF1 MY | kN·m | 0,380 | 0,387 | +1,9 % | 0,387 | +1,9 % |
| PF1 MZ | kN·m | 7,448 | 7,538 | +1,2 % | 6,997 | −6,1 % |
| PF2 FX | kN | 11,31 | 14,93 | +32,0 % | 10,94 | −3,3 % |
| PF2 FY | kN | 5,734 | 6,295 | +9,8 % | 5,147 | −10,2 % |
| PF2 MY | kN·m | 0,380 | 0,387 | +1,9 % | 0,387 | +1,9 % |
| PF2 MZ | kN·m | 8,596 | 8,639 | +0,5 % | 8,349 | −2,9 % |
| A1 FZ | kN | 1,660 | 1,680 | +1,2 % | 1,681 | +1,3 % |
| B1 FY | kN | 14,03 | 16,71 | +19,1 % | 14,05 | +0,1 % |
| A2 FZ | kN | 2,505 | 2,478 | −1,1 % | 2,477 | −1,1 % |
| B2 FX | kN | 17,68 | 18,95 | +7,2 % | 16,50 | −6,6 % |
| A3 FZ | kN | 1,660 | 1,680 | +1,2 % | 1,681 | +1,3 % |
| B3 FY | kN | 12,81 | 14,74 | +15,1 % | 12,35 | −3,6 % |
| Moment en 10 | kN·m | 7,462 | 7,553 | +1,2 % | 7,013 | −6,0 % |
| Moment en 20 | kN·m | 12,00 | 15,39 | +28,2 % | 14,31 | +19,2 % |
| Moment en 30 | kN·m | 7,231 | 7,508 | +3,8 % | 7,130 | −1,4 % |
| Moment en 31 | kN·m | 7,361 | 7,907 | +7,4 % | 7,572 | +2,9 % |
| Moment en 40 | kN·m | 7,376 | 7,658 | +3,8 % | 7,278 | −1,3 % |
| Moment en 50 | kN·m | 6,892 | 7,538 | +9,4 % | 7,083 | +2,8 % |
| Moment en 51 | kN·m | 6,952 | 7,284 | +4,8 % | 6,904 | −0,7 % |
| Moment en 60 | kN·m | 10,89 | 13,93 | +27,9 % | 12,87 | +18,2 % |
| Moment en 70 | kN·m | 8,608 | 8,652 | +0,5 % | 8,362 | −2,9 % |

Amortissement de 0,5 %, modes jusqu’à 100 Hz :

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 4,868 | 5,135 | +5,5 % | 5,448 | +11,9 % |
| 31 DX | mm | 2,057 | 1,925 | −6,4 % | 1,973 | −4,1 % |
| 31 DY | mm | 31,70 | 33,13 | +4,5 % | 31,37 | −1,0 % |
| 31 DZ | mm | 1,850 | 1,719 | −7,1 % | 1,719 | −7,1 % |
| 40 DX | mm | 7,457 | 7,702 | +3,3 % | 6,973 | −6,5 % |
| 40 DY | mm | 31,73 | 33,15 | +4,4 % | 31,42 | −1,0 % |
| 51 DY | mm | 29,97 | 31,72 | +5,9 % | 29,95 | 0,0 % |
| 51 DZ | mm | 1,950 | 1,811 | −7,1 % | 1,811 | −7,1 % |
| 60 DY | mm | 5,988 | 6,021 | +0,5 % | 5,797 | −3,2 % |
| PF1 FX | kN | 29,96 | 41,87 | +39,8 % | 24,16 | −19,4 % |
| PF1 FY | kN | 20,35 | 23,72 | +16,6 % | 25,04 | +23,0 % |
| PF1 MY | kN·m | 0,769 | 0,761 | −1,0 % | 0,761 | −1,0 % |
| PF1 MZ | kN·m | 18,65 | 21,29 | +14,2 % | 22,32 | +19,7 % |
| PF2 FX | kN | 30,13 | 43,68 | +45,0 % | 23,79 | −21,1 % |
| PF2 FY | kN | 19,57 | 21,88 | +11,8 % | 21,89 | +11,8 % |
| PF2 MY | kN·m | 0,769 | 0,761 | −1,0 % | 0,761 | −1,0 % |
| PF2 MZ | kN·m | 20,14 | 20,41 | +1,3 % | 18,23 | −9,5 % |
| A1 FZ | kN | 1,939 | 1,962 | +1,2 % | 1,962 | +1,2 % |
| B1 FY | kN | 37,37 | 42,69 | +14,3 % | 48,95 | +31,0 % |
| A2 FZ | kN | 3,185 | 2,969 | −6,8 % | 2,967 | −6,8 % |
| B2 FX | kN | 39,09 | 34,45 | −11,9 % | 35,10 | −10,2 % |
| A3 FZ | kN | 1,939 | 1,962 | +1,2 % | 1,962 | +1,2 % |
| B3 FY | kN | 39,76 | 40,41 | +1,7 % | 35,93 | −9,6 % |
| Moment en 10 | kN·m | 18,67 | 21,31 | +14,2 % | 22,34 | +19,7 % |
| Moment en 20 | kN·m | 20,91 | 25,10 | +20,0 % | 23,84 | +14,0 % |
| Moment en 30 | kN·m | 11,31 | 10,93 | −3,4 % | 9,421 | −16,7 % |
| Moment en 31 | kN·m | 12,00 | 13,77 | +14,8 % | 12,61 | +5,1 % |
| Moment en 40 | kN·m | 12,82 | 12,71 | −0,9 % | 11,07 | −13,7 % |
| Moment en 50 | kN·m | 10,43 | 11,41 | +9,3 % | 9,771 | −6,3 % |
| Moment en 51 | kN·m | 11,08 | 10,28 | −7,2 % | 10,18 | −8,0 % |
| Moment en 60 | kN·m | 18,14 | 21,71 | +19,7 % | 21,19 | +16,8 % |
| Moment en 70 | kN·m | 20,16 | 20,43 | +1,3 % | 18,25 | −9,5 % |

## 4. Passage 2 — appuis simples

PIPESTRESS : poids appliqué par 1 g vertical, puis séisme ; modes jusqu’à 300 Hz, tolérances élargies. Les valeurs sont des totaux, poids compris. Dans l’application et l’émulation, le poids est ajouté aux variations extrêmes avec son signe.

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 18,89 | 18,90 | 0,0 % | 18,90 | 0,0 % |
| 20 DZ | mm | 1,592 | 1,214 | −23,7 % | 1,605 | +0,8 % |
| 31 DX | mm | 1,609 | 1,611 | +0,2 % | 1,611 | +0,2 % |
| 31 DY | mm | 51,22 | 51,23 | 0,0 % | 51,23 | 0,0 % |
| 31 DZ | mm | 7,220 | 7,308 | +1,2 % | 7,389 | +2,3 % |
| 40 DX | mm | 8,038 | 8,044 | +0,1 % | 8,044 | +0,1 % |
| 40 DY | mm | 51,22 | 51,23 | 0,0 % | 51,23 | 0,0 % |
| 40 DZ | mm | 4,430 | 3,134 | −29,3 % | 4,512 | +1,9 % |
| 51 DY | mm | 49,32 | 49,32 | 0,0 % | 49,32 | 0,0 % |
| 51 DZ | mm | 7,597 | 7,678 | +1,1 % | 7,759 | +2,1 % |
| 60 DY | mm | 18,89 | 18,90 | 0,0 % | 18,90 | 0,0 % |
| 60 DZ | mm | 1,591 | 1,214 | −23,7 % | 1,605 | +0,9 % |
| PF1 FX | kN | 2,994 | 3,016 | +0,7 % | 3,016 | +0,7 % |
| PF1 FY | kN | 4,163 | 4,192 | +0,7 % | 4,192 | +0,7 % |
| PF1 FZ | kN | 6,140 | 2,390 | −61,1 % | 5,461 | −11,1 % |
| PF1 MX | kN·m | 1,398 | 1,394 | −0,3 % | 1,404 | +0,4 % |
| PF1 MY | kN·m | 4,664 | 2,678 | −42,6 % | 4,269 | −8,5 % |
| PF1 MZ | kN·m | 19,45 | 19,50 | +0,2 % | 19,50 | +0,2 % |
| PF2 FX | kN | 2,994 | 3,017 | +0,8 % | 3,016 | +0,7 % |
| PF2 FY | kN | 4,163 | 4,192 | +0,7 % | 4,192 | +0,7 % |
| PF2 FZ | kN | 6,133 | 2,390 | −61,0 % | 5,461 | −11,0 % |
| PF2 MX | kN·m | 1,398 | 1,394 | −0,3 % | 1,404 | +0,4 % |
| PF2 MY | kN·m | 4,666 | 2,678 | −42,6 % | 4,269 | −8,5 % |
| PF2 MZ | kN·m | 19,45 | 19,50 | +0,2 % | 19,50 | +0,2 % |
| A1 FZ | kN | 16,69 | 10,74 | −35,7 % | 16,31 | −2,3 % |
| A2 FZ | kN | 20,83 | 15,34 | −26,3 % | 20,33 | −2,4 % |
| A3 FZ | kN | 16,70 | 10,74 | −35,7 % | 16,31 | −2,3 % |
| Moment en 10 | kN·m | 20,05 | 19,73 | −1,6 % | 20,01 | −0,2 % |
| Moment en 20 | kN·m | 8,948 | 9,860 | +10,2 % | 9,940 | +11,1 % |
| Moment en 30 | kN·m | 6,384 | 6,317 | −1,0 % | 6,324 | −0,9 % |
| Moment en 31 | kN·m | 6,986 | 6,922 | −0,9 % | 6,975 | −0,2 % |
| Moment en 40 | kN·m | 15,82 | 17,19 | +8,7 % | 17,39 | +9,9 % |
| Moment en 50 | kN·m | 6,986 | 6,922 | −0,9 % | 6,975 | −0,1 % |
| Moment en 51 | kN·m | 6,384 | 6,317 | −1,0 % | 6,324 | −0,9 % |
| Moment en 60 | kN·m | 8,948 | 9,860 | +10,2 % | 9,940 | +11,1 % |
| Moment en 70 | kN·m | 20,05 | 19,73 | −1,6 % | 20,01 | −0,2 % |

## 5. Convergence de la carte `PACC`

- **Butées à jeu** : tous les réglages aboutissent, sauf 300 Hz avec les tolérances par défaut (arrêt à 3,8 s). Élargir les tolérances à 100 Hz ne change les efforts que de 0,1 % au plus.
- **Appuis simples** : seuls deux réglages sur 20 aboutissent, tous deux avec des appuis de 50 kN/mm, le poids appliqué par 1 g, les modes jusqu’à 300 Hz et des tolérances élargies (`IT=999 E1=0.001 E2=1. E3=.00001 E4=10000.`), sans ou avec `HD=150.`. Le second donne des efforts d’appui de 2 à 4 % plus grands.

| Raideur des appuis (kN/mm) | Poids | Réglages | Arrêt à (s) |
|---|---|---|---|
| 50 | accélération de 1 g | 100 Hz, `IT=999` | 3,8 |
| 50 | accélération de 1 g | 100 Hz, tolérances | 3,7 |
| 50 | accélération de 1 g | 300 Hz, tolérances, `HD=100` `ID=0.0005` | 8,3 |
| 10 | accélération de 1 g | 100 Hz, `IT=999` | 3,6 |
| 10 | accélération de 1 g | 100 Hz, tolérances | 3,6 |
| 10 | accélération de 1 g | 300 Hz, tolérances | 3,8 |
| 10 | accélération de 1 g | 300 Hz, tolérances, `HD=150` | 7,7 |
| 5 | accélération de 1 g | 100 Hz, `IT=999` | 3,6 |
| 5 | accélération de 1 g | 100 Hz, tolérances | 3,6 |
| 5 | accélération de 1 g | 300 Hz, tolérances | 3,6 |
| 5 | accélération de 1 g | 300 Hz, tolérances, `HD=150` | 3,6 |
| 50 | effort limite `L2` | 300 Hz, tolérances, `HD=150` | 1,2 |
| 50 | effort limite `L2` | 300 Hz, tolérances, `HD=100` `ID=0.0005` | 0,315 |
| 10 | effort limite `L2` | 100 Hz, `IT=999` | 0,007 |
| 10 | effort limite `L2` | 100 Hz, tolérances | 1,0 |
| 10 | effort limite `L2` | 300 Hz, tolérances, `HD=150` | 1,2 |
| 5 | effort limite `L2` | 100 Hz, tolérances | 0,502 |
| 5 | effort limite `L2` | 300 Hz, tolérances, `HD=150` | 0,631 |
