# Cas « NL-ADAMOS » — comparaison avec la méthode ADAMOS

Solveur temporel de l’application face à la carte `PACC` de PIPESTRESS, sur les mêmes accélérations. Modèle, jeux de données et marche à suivre : [nl-adamos-valeurs-attendues.md](nl-adamos-valeurs-attendues.md). Fiche écrite par `comparaison-adamos.mjs` à partir de `listings/nl-adamos.json`.

- **Application** : solveur temporel.
- **Émulation** : méthode ADAMOS programmée d’après sa description (`emulation-adamos.mjs`), avec les masses et raideurs de l’application.

Dans les trois calculs, le taux d’amortissement s’applique aux modes de la configuration du moment, contacts compris. Jusqu’en décembre 2026, l’application l’appliquait aux modes de la configuration de départ ; c’est cette comparaison qui a fait changer la règle (THEORIE § 8.3).

## 1. Conclusions

**Sans contact, l’application est validée** : 0,2 % d’écart médian sur les déplacements, réactions et moments.

**Avec contacts, l’application est validée à 5 % d’amortissement** : 0,8 % d’écart médian sur les butées à jeu et 0,8 % sur les appuis simples qui décollent. L’émulation, par une méthode différente, donne les mêmes valeurs.

| Butées à jeu, 5 % | Application | Émulation |
|---|---|---|
| Efforts sur les butées B1, B2, B3 | −1 à +1 % | −2 à +1 % |
| Efforts horizontaux aux ancrages | −7 à −2 % | −4 à +1 % |
| Déplacements horizontaux | 0 % | 0 % |
| Écart médian, toutes grandeurs | 0,8 % | 0,7 % |

| Appuis simples qui décollent, 5 % | Application | Émulation |
|---|---|---|
| Effort total sur les appuis A1, A2, A3 | −2 % | −2 % |
| Soulèvement au point 40 | +2 % | +2 % |
| Effort vertical aux ancrages | −7 à −6 % | −11 % |
| Écart médian, toutes grandeurs | 0,8 % | 0,7 % |

1. **Effet de la nouvelle règle d’amortissement.** Avec l’ancienne, l’application majorait les efforts de choc sur les butées (+14 à +19 %) et minorait les appuis qui décollent : effort total −26 à −36 %, soulèvement −29 %, effort vertical aux ancrages −61 %.
2. **Moments au droit des supports à contact** : l’application dépasse PIPESTRESS de +9 % aux points 20 et 60 avec les modes jusqu’à 300 Hz, et de +18 à +19 % jusqu’à 100 Hz ; l’émulation aussi. L’écart diminue quand PIPESTRESS garde plus de modes : il vient vraisemblablement de sa troncature modale, qui arrondit la pointe de moment sous un effort concentré. Même constat aux trois appuis simples (+10 à +11 %). Aux autres points, les moments de l’application concordent à 2 % près.
3. **Petits efforts verticaux aux ancrages** : −7 à −6 % au passage 2, et leur moment MY. L’émulation s’en écarte dans le même sens (−11 %).
4. **À 0,5 % d’amortissement, un seul signal ne permet pas de comparer.** L’application s’écarte de −38 à −28 % sur les butées, l’émulation de −10 à +31 %. Les chocs répétés sont alors chaotiques : multiplier le séisme par 1,0001 fait passer l’effort sur B1 de 25 à 34 kN, et pour des variations de 0,5 % au plus il va de 25 à 43 kN (24 à 48 kN avec l’ancienne règle). À 5 %, il varie de moins de 1 %. D’où l’intérêt de plusieurs jeux d’accélérogrammes.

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
| 20 DY | mm | 3,700 | 3,708 | +0,2 % | 3,704 | +0,1 % |
| 31 DX | mm | 1,398 | 1,406 | +0,6 % | 1,407 | +0,6 % |
| 31 DY | mm | 25,07 | 25,08 | 0,0 % | 25,11 | +0,1 % |
| 31 DZ | mm | 1,337 | 1,342 | +0,4 % | 1,342 | +0,3 % |
| 40 DX | mm | 6,445 | 6,437 | −0,1 % | 6,438 | −0,1 % |
| 40 DY | mm | 25,07 | 25,08 | 0,0 % | 25,11 | +0,1 % |
| 51 DY | mm | 23,63 | 23,63 | 0,0 % | 23,66 | +0,1 % |
| 51 DZ | mm | 1,408 | 1,414 | +0,4 % | 1,413 | +0,3 % |
| 60 DY | mm | 4,626 | 4,621 | −0,1 % | 4,617 | −0,2 % |
| PF1 FX | kN | 13,89 | 13,66 | −1,7 % | 13,77 | −0,9 % |
| PF1 FY | kN | 6,417 | 6,109 | −4,8 % | 6,164 | −3,9 % |
| PF1 MZ | kN·m | 7,241 | 7,140 | −1,4 % | 7,271 | +0,4 % |
| PF2 FX | kN | 14,14 | 13,68 | −3,3 % | 13,93 | −1,5 % |
| PF2 FY | kN | 5,589 | 5,215 | −6,7 % | 5,669 | +1,4 % |
| PF2 MZ | kN·m | 8,509 | 8,452 | −0,7 % | 8,625 | +1,4 % |
| A1 FZ | kN | 1,685 | 1,681 | −0,2 % | 1,681 | −0,2 % |
| B1 FY | kN | 13,99 | 14,16 | +1,2 % | 14,09 | +0,7 % |
| A2 FZ | kN | 2,480 | 2,479 | 0,0 % | 2,477 | −0,1 % |
| B2 FX | kN | 16,60 | 16,54 | −0,4 % | 16,44 | −1,0 % |
| A3 FZ | kN | 1,685 | 1,681 | −0,2 % | 1,681 | −0,2 % |
| B3 FY | kN | 12,53 | 12,42 | −0,9 % | 12,34 | −1,5 % |
| Moment en 10 | kN·m | 7,256 | 7,155 | −1,4 % | 7,286 | +0,4 % |
| Moment en 20 | kN·m | 13,06 | 14,27 | +9,3 % | 14,31 | +9,6 % |
| Moment en 30 | kN·m | 7,144 | 7,081 | −0,9 % | 7,090 | −0,8 % |
| Moment en 31 | kN·m | 7,472 | 7,592 | +1,6 % | 7,610 | +1,8 % |
| Moment en 40 | kN·m | 7,376 | 7,258 | −1,6 % | 7,257 | −1,6 % |
| Moment en 50 | kN·m | 6,960 | 7,068 | +1,6 % | 7,103 | +2,1 % |
| Moment en 51 | kN·m | 6,924 | 6,823 | −1,5 % | 6,865 | −0,8 % |
| Moment en 60 | kN·m | 11,78 | 12,82 | +8,9 % | 12,86 | +9,2 % |
| Moment en 70 | kN·m | 8,522 | 8,464 | −0,7 % | 8,638 | +1,4 % |

Avec les modes jusqu’à 100 Hz seulement :

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 3,702 | 3,708 | +0,2 % | 3,702 | 0,0 % |
| 31 DX | mm | 1,413 | 1,406 | −0,5 % | 1,411 | −0,1 % |
| 31 DY | mm | 25,03 | 25,08 | +0,2 % | 25,11 | +0,3 % |
| 31 DZ | mm | 1,336 | 1,342 | +0,5 % | 1,342 | +0,4 % |
| 40 DX | mm | 6,478 | 6,437 | −0,6 % | 6,443 | −0,5 % |
| 40 DY | mm | 25,04 | 25,08 | +0,2 % | 25,11 | +0,3 % |
| 51 DY | mm | 23,60 | 23,63 | +0,1 % | 23,65 | +0,2 % |
| 51 DZ | mm | 1,408 | 1,414 | +0,4 % | 1,413 | +0,3 % |
| 60 DY | mm | 4,640 | 4,621 | −0,4 % | 4,617 | −0,5 % |
| PF1 FX | kN | 11,93 | 13,66 | +14,5 % | 10,91 | −8,5 % |
| PF1 FY | kN | 5,675 | 6,109 | +7,6 % | 6,031 | +6,3 % |
| PF1 MY | kN·m | 0,380 | 0,387 | +2,0 % | 0,387 | +1,9 % |
| PF1 MZ | kN·m | 7,448 | 7,140 | −4,1 % | 6,997 | −6,1 % |
| PF2 FX | kN | 11,31 | 13,68 | +20,9 % | 10,94 | −3,3 % |
| PF2 FY | kN | 5,734 | 5,215 | −9,0 % | 5,147 | −10,2 % |
| PF2 MY | kN·m | 0,380 | 0,387 | +2,0 % | 0,387 | +1,9 % |
| PF2 MZ | kN·m | 8,596 | 8,452 | −1,7 % | 8,349 | −2,9 % |
| A1 FZ | kN | 1,660 | 1,681 | +1,3 % | 1,681 | +1,3 % |
| B1 FY | kN | 14,03 | 14,16 | +0,9 % | 14,05 | +0,1 % |
| A2 FZ | kN | 2,505 | 2,479 | −1,0 % | 2,477 | −1,1 % |
| B2 FX | kN | 17,68 | 16,54 | −6,4 % | 16,50 | −6,6 % |
| A3 FZ | kN | 1,660 | 1,681 | +1,3 % | 1,681 | +1,3 % |
| B3 FY | kN | 12,81 | 12,42 | −3,0 % | 12,35 | −3,6 % |
| Moment en 10 | kN·m | 7,462 | 7,155 | −4,1 % | 7,013 | −6,0 % |
| Moment en 20 | kN·m | 12,00 | 14,27 | +18,9 % | 14,31 | +19,2 % |
| Moment en 30 | kN·m | 7,231 | 7,081 | −2,1 % | 7,130 | −1,4 % |
| Moment en 31 | kN·m | 7,361 | 7,592 | +3,1 % | 7,572 | +2,9 % |
| Moment en 40 | kN·m | 7,376 | 7,258 | −1,6 % | 7,278 | −1,3 % |
| Moment en 50 | kN·m | 6,892 | 7,068 | +2,6 % | 7,083 | +2,8 % |
| Moment en 51 | kN·m | 6,952 | 6,823 | −1,8 % | 6,904 | −0,7 % |
| Moment en 60 | kN·m | 10,89 | 12,82 | +17,7 % | 12,87 | +18,2 % |
| Moment en 70 | kN·m | 8,608 | 8,464 | −1,7 % | 8,362 | −2,9 % |

Amortissement de 0,5 %, modes jusqu’à 100 Hz :

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 4,868 | 4,245 | −12,8 % | 5,448 | +11,9 % |
| 31 DX | mm | 2,057 | 1,408 | −31,5 % | 1,973 | −4,1 % |
| 31 DY | mm | 31,70 | 27,35 | −13,7 % | 31,37 | −1,0 % |
| 31 DZ | mm | 1,850 | 1,720 | −7,0 % | 1,719 | −7,1 % |
| 40 DX | mm | 7,457 | 6,709 | −10,0 % | 6,973 | −6,5 % |
| 40 DY | mm | 31,73 | 27,34 | −13,8 % | 31,42 | −1,0 % |
| 51 DY | mm | 29,97 | 25,67 | −14,3 % | 29,95 | 0,0 % |
| 51 DZ | mm | 1,950 | 1,813 | −7,0 % | 1,811 | −7,1 % |
| 60 DY | mm | 5,988 | 5,433 | −9,3 % | 5,797 | −3,2 % |
| PF1 FX | kN | 29,96 | 28,57 | −4,7 % | 24,16 | −19,4 % |
| PF1 FY | kN | 20,35 | 15,28 | −24,9 % | 25,04 | +23,0 % |
| PF1 MY | kN·m | 0,769 | 0,762 | −0,9 % | 0,761 | −1,0 % |
| PF1 MZ | kN·m | 18,65 | 16,47 | −11,7 % | 22,32 | +19,7 % |
| PF2 FX | kN | 30,13 | 29,75 | −1,2 % | 23,79 | −21,1 % |
| PF2 FY | kN | 19,57 | 15,02 | −23,3 % | 21,89 | +11,8 % |
| PF2 MY | kN·m | 0,769 | 0,762 | −0,9 % | 0,761 | −1,0 % |
| PF2 MZ | kN·m | 20,14 | 16,53 | −18,0 % | 18,23 | −9,5 % |
| A1 FZ | kN | 1,939 | 1,962 | +1,2 % | 1,962 | +1,2 % |
| B1 FY | kN | 37,37 | 24,89 | −33,4 % | 48,95 | +31,0 % |
| A2 FZ | kN | 3,185 | 2,969 | −6,8 % | 2,967 | −6,8 % |
| B2 FX | kN | 39,09 | 24,32 | −37,8 % | 35,10 | −10,2 % |
| A3 FZ | kN | 1,939 | 1,962 | +1,2 % | 1,962 | +1,2 % |
| B3 FY | kN | 39,76 | 28,65 | −27,9 % | 35,93 | −9,6 % |
| Moment en 10 | kN·m | 18,67 | 16,49 | −11,7 % | 22,34 | +19,7 % |
| Moment en 20 | kN·m | 20,91 | 17,80 | −14,9 % | 23,84 | +14,0 % |
| Moment en 30 | kN·m | 11,31 | 8,434 | −25,4 % | 9,421 | −16,7 % |
| Moment en 31 | kN·m | 12,00 | 8,809 | −26,6 % | 12,61 | +5,1 % |
| Moment en 40 | kN·m | 12,82 | 11,17 | −12,9 % | 11,07 | −13,7 % |
| Moment en 50 | kN·m | 10,43 | 8,372 | −19,8 % | 9,771 | −6,3 % |
| Moment en 51 | kN·m | 11,08 | 7,749 | −30,0 % | 10,18 | −8,0 % |
| Moment en 60 | kN·m | 18,14 | 16,47 | −9,2 % | 21,19 | +16,8 % |
| Moment en 70 | kN·m | 20,16 | 16,55 | −17,9 % | 18,25 | −9,5 % |

## 4. Passage 2 — appuis simples

PIPESTRESS : poids appliqué par 1 g vertical, puis séisme ; modes jusqu’à 300 Hz, tolérances élargies. Les valeurs sont des totaux, poids compris. Dans l’application et l’émulation, le poids est ajouté aux variations extrêmes avec son signe.

| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |
|---|---|---|---|---|---|---|
| 20 DY | mm | 18,89 | 18,90 | +0,1 % | 18,90 | 0,0 % |
| 20 DZ | mm | 1,592 | 1,604 | +0,8 % | 1,605 | +0,8 % |
| 31 DX | mm | 1,609 | 1,612 | +0,2 % | 1,611 | +0,2 % |
| 31 DY | mm | 51,22 | 51,25 | 0,0 % | 51,23 | 0,0 % |
| 31 DZ | mm | 7,220 | 7,389 | +2,3 % | 7,389 | +2,3 % |
| 40 DX | mm | 8,038 | 8,047 | +0,1 % | 8,044 | +0,1 % |
| 40 DY | mm | 51,22 | 51,25 | 0,0 % | 51,23 | 0,0 % |
| 40 DZ | mm | 4,430 | 4,512 | +1,8 % | 4,512 | +1,9 % |
| 51 DY | mm | 49,32 | 49,34 | 0,0 % | 49,32 | 0,0 % |
| 51 DZ | mm | 7,597 | 7,759 | +2,1 % | 7,759 | +2,1 % |
| 60 DY | mm | 18,89 | 18,90 | +0,1 % | 18,90 | 0,0 % |
| 60 DZ | mm | 1,591 | 1,604 | +0,8 % | 1,605 | +0,9 % |
| PF1 FX | kN | 2,994 | 3,017 | +0,8 % | 3,016 | +0,7 % |
| PF1 FY | kN | 4,163 | 4,193 | +0,7 % | 4,192 | +0,7 % |
| PF1 FZ | kN | 6,140 | 5,741 | −6,5 % | 5,461 | −11,1 % |
| PF1 MX | kN·m | 1,398 | 1,404 | +0,5 % | 1,404 | +0,4 % |
| PF1 MY | kN·m | 4,664 | 4,350 | −6,7 % | 4,269 | −8,5 % |
| PF1 MZ | kN·m | 19,45 | 19,50 | +0,3 % | 19,50 | +0,2 % |
| PF2 FX | kN | 2,994 | 3,017 | +0,8 % | 3,016 | +0,7 % |
| PF2 FY | kN | 4,163 | 4,193 | +0,7 % | 4,192 | +0,7 % |
| PF2 FZ | kN | 6,133 | 5,740 | −6,4 % | 5,461 | −11,0 % |
| PF2 MX | kN·m | 1,398 | 1,404 | +0,5 % | 1,404 | +0,4 % |
| PF2 MY | kN·m | 4,666 | 4,350 | −6,8 % | 4,269 | −8,5 % |
| PF2 MZ | kN·m | 19,45 | 19,50 | +0,3 % | 19,50 | +0,2 % |
| A1 FZ | kN | 16,69 | 16,39 | −1,8 % | 16,31 | −2,3 % |
| A2 FZ | kN | 20,83 | 20,35 | −2,3 % | 20,33 | −2,4 % |
| A3 FZ | kN | 16,70 | 16,39 | −1,9 % | 16,31 | −2,3 % |
| Moment en 10 | kN·m | 20,05 | 20,03 | −0,1 % | 20,01 | −0,2 % |
| Moment en 20 | kN·m | 8,948 | 9,942 | +11,1 % | 9,940 | +11,1 % |
| Moment en 30 | kN·m | 6,384 | 6,334 | −0,8 % | 6,324 | −0,9 % |
| Moment en 31 | kN·m | 6,986 | 6,975 | −0,2 % | 6,975 | −0,2 % |
| Moment en 40 | kN·m | 15,82 | 17,40 | +9,9 % | 17,39 | +9,9 % |
| Moment en 50 | kN·m | 6,986 | 6,975 | −0,2 % | 6,975 | −0,1 % |
| Moment en 51 | kN·m | 6,384 | 6,334 | −0,8 % | 6,324 | −0,9 % |
| Moment en 60 | kN·m | 8,948 | 9,942 | +11,1 % | 9,940 | +11,1 % |
| Moment en 70 | kN·m | 20,05 | 20,03 | −0,1 % | 20,01 | −0,2 % |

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
