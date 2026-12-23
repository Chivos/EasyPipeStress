# RCC-M, volume C (niveau 2) — vérification des contraintes

| | |
|---|---|
| Texte suivi | **RCC-M édition 2012, modificatif 2015**, volume C (matériels de niveau 2), tuyauteries : C 3640 (épaisseurs), C 3650 (critères), C 3672, C 3673, C 3680 |
| Module | [`src/codes/rccm-c.js`](../../src/codes/rccm-c.js) |
| Relecture | C 3641, C 3642, C 3651 à C 3658, C 3672, C 3673 et C 3680 relus sur le texte, paragraphe par paragraphe (§ 4 ci-dessous) ; C 3643, C 3659 et l'annexe Z I à relire (§ 5) |
| Particularités | Code par défaut des nouveaux projets ; seul code à situation d'essai (11) et à critères de niveau D (10′), (10″) |

Fiche au modèle commun des codes ([README](README.md)) : équations
appliquées, précisions, choix de l'application, suivi de conformité au texte,
paragraphes à relire. Elle ne reproduit pas le code : seules les formules et le
sens des exigences sont repris. Tant qu'un paragraphe n'est pas relu,
l'application y suit la formulation historique de la classe 2 (proche de
l'ASME III NC-3650).

## 1. Équations appliquées

Notations du code : D_o diamètre extérieur, t_n épaisseur nominale, Z module
d'inertie de la section, i indice de contrainte (C 3680), M moment résultant
√(Mx² + My² + Mz²) à chaque extrémité d'élément, S contrainte admissible du
matériau (annexe Z I), S_c à la température ambiante et S_h à chaud, P pression
de calcul. Les contraintes sont calculées avec l'épaisseur nominale ; la
tolérance de fabrication et la surépaisseur (option du projet) n'interviennent
que dans la vérification d'épaisseur minimale. Pour rester simple, chaque tube
porte une seule température T et une seule pression P, utilisées à la fois pour
la dilatation et comme conditions de calcul du code : P_max de l'inéquation
(10) est cette même pression.

| Réf. | Niveau | Critère | Formule |
|---|---|---|---|
| C 3641.1 (1) | — | Épaisseur minimale d'un tuyau droit (tenue à la pression seule, option du projet désactivée par défaut) | t_m = P·D_o / [2(S + y·P)] + A ≤ t_n·(1 − tol) ; y = 0,4, ou d/(d + D_o) si D_o/t_m < 6 ; A surépaisseur (ici : corrosion) |
| C 3642 | — | Épaisseur minimale à l'intrados des cintres et coudes | t_m × (K − 0,5)/(K − 1) ≤ t_n·(1 − tol), K = R/rᵢ, rᵢ rayon intérieur du tuyau |
| (6), C 3652 | 0 | Pression de calcul, poids et autres charges permanentes | S_SL = P·D_o/(4t_n) + 0,75i·M_A/Z ≤ S_h |
| (7), C 3653.2 a | A | Amplitude de variation des contraintes de dilatation | S_E = i·M_c/Z ≤ S_A = f·(1,25·S_c + 0,25·S_h) |
| (8), C 3653.2 b | A | Règle alternative à (7) | S_TE = P·D_o/(4t_n) + 0,75i·M_A/Z + i·M_c/Z ≤ S_h + S_A |
| (10), C 3654 | B | Pression, poids et charges occasionnelles (séisme) | S_a = P_max·D_o/(4t_n) + 0,75i·(M_A + M_B)/Z ≤ 1,2·S_h |
| (10), C 3655 | C | idem | même inéquation, limite 1,8·S_h |
| (10), C 3656 | D | idem | même inéquation, limite 2,4·S_h |
| (10′), C 3656 | D | Moments seuls, si P_max·D_o/(2t_n) ≤ S_h | 0,75i·(M_A + M_B)/Z ≤ 1,9·S_h |
| (10″), C 3656 | D | Contrainte de pression | P_max·D_o/(2t_n) ≤ 2·S_h |
| (11), C 3657 | essai | Situation d'essai, si la pression d'essai P_e est saisie | P_e·D_o/(2t_n) ≤ 0,95·S_y, S_y à la température de référence |

## 2. Précisions

0,75i est pris au moins égal à 1 (C 3652). L'inéquation (8) n'est évaluée
qu'aux points où (7) n'est pas satisfaite : un point est admis si (7) ou (8)
l'est.

**Non traités.** Inéquation (9) du déplacement d'ancrage non répétitif
(tassement prévisible des bâtiments) : i·M_D/Z ≤ 3·S_c (C 3653.2 c). Terme de
pression alternatif P·d²/(D_o² − d²) admis à la place de P·D_o/(4t_n) dans (6),
(8) et (10) (C 3651 d). Déplacements d'ancrage d'origine sismique, à compter
dans (7) et (8) s'ils ne le sont pas dans (10). Amincissement garanti des
cintres, à déduire de t_n (C 3652). Réduction facultative de M_B à sa part
primaire, τ = √(0,1·ξ) pour un amortissement ξ de 2 à 5 % (C 3654) : M_B est
pris égal au moment calculé, ce que le code permet et qui est conservatif.

**Moments et module Z (C 3658).** Moment résultant √(Mx² + My² + Mz²) à
l'extrémité de chaque élément (pour un té, séparément pour chaque branche, au
nœud de jonction). Module Z = π·r²·t_n (r rayon moyen, t_n épaisseur nominale)
pour les parties droites, cintrées, coudes, tés et piquages égaux ; pour le
tronçon réduit d'un té ou d'un piquage réduit, Z = π·r′ₘ²·tₛ avec
tₛ = min(Tᵣ, i·T_b) (Tᵣ épaisseur du collecteur, T_b du piquage, i indice du
té). La faculté de prendre le moment du piquage à la surface du collecteur
quand r′ₘ/r < 0,5 n'est pas utilisée (moment à la jonction, conservatif).
Coudes : vérification à tous les nœuds du coude, ou aux seules extrémités A et
B (option de l'onglet Projet).

En niveau 2, seul l'indice de contrainte i intervient ; les indices de
contraintes primaires B₁, B₂ relèvent du niveau 1 (volume B) et ne sont pas
utilisés.

**Niveaux sismiques.** Un cas séisme est calculé une fois avec son spectre
d'entrée ; chaque niveau de critère vérifié (B, C, D) lui applique son propre
coefficient (réponse linéaire vis-à-vis du spectre) et est vérifié avec ses
propres admissibles. M_B est la part inertielle du séisme en simple amplitude
(enveloppe de la réponse spectrale) ; les moments de dilatation n'y entrent
pas (C 3654).

**Cumul des chargements.** (6) : moment résultant du poids propre M_A et
pression P ; (7) : amplitude de variation de la dilatation M_c seule, depuis
l'état froid (déplacements imposés compris) ; (8) : contraintes de (6) et de
(7) additionnées ; (10) : M_A + M_B, somme des moments résultants, avec M_B
enveloppe sismique (combinaisons modale et directionnelle) × coefficient du
niveau. Le volet « Cumul des chargements » de l'onglet Code détaille ces
cumuls à partir des cas actifs.

Les coefficients d'admissible (S_h pour (6) ; 1,2 / 1,8 / 2,4·S_h pour (10)
aux niveaux B / C / D ; 1,9 et 2·S_h pour (10′) et (10″) ; 0,95·S_y pour (11))
sont fixés par le code et ne sont pas paramétrables.

**Niveau D.** Outre (10), le C 3656 demande (10′) quand la contrainte de
pression est faible et (10″) dans tous les cas. (10′) borne les moments plus
bas que (10) dès que le terme de pression de (10) est inférieur à 0,5·S_h ; la
ligne la plus chargée des deux dépend du rapport entre moment et pression.
S_A ne comporte pas de report de marge f·(S_h − S_L) : cette majoration relève
de l'ASME B31.1 / B31.3, pas du RCC-M.

Facteur correctif f selon le nombre de cycles équivalents N (tableau du
C 3653.3) : 1 (N ≤ 7 000), 0,9 (≤ 14 000), 0,8 (≤ 22 000), 0,7 (≤ 45 000),
0,6 (≤ 100 000), 0,5 au-delà. Quand les amplitudes de température diffèrent,
N = N_E + Σ rᵢ⁵·Nᵢ avec rᵢ = ΔTᵢ/ΔT_E (C 3653.3 c) : ce cumul est à faire par
l'utilisateur, qui saisit N. Le code précise que f vaut pour des conditions
non corrosives ou des matériaux résistant à la corrosion.

M_A est le moment résultant du poids propre, M_B celui du séisme (enveloppe),
M_c celui de l'amplitude de variation de la dilatation (état froid → état
chaud, déplacements imposés compris). La somme M_A + M_B des moments résultants
est conservative.

Les propriétés des matériaux fournies dans la bibliothèque sont indicatives :
elles sont à remplacer par celles de l'annexe Z I.

## 3. Points vérifiés lors de l'audit de l'implémentation

Points vérifiés et corrigés lors de l'audit :

- formulation par le seul indice i (P·D_o/4t_n, 0,75i ≥ 1, i·M_c/Z) ;
  pas d'indices B₁/B₂ (classe 1) ;
- une seule pression P et une seule température T par tube, communes aux
  équations (6), (7), (8), (10) et à l'épaisseur minimale ;
- S_A = f(1,25 S_c + 0,25 S_h), sans report de marge (S_h − S_L), propre aux
  codes B31 ;
- coefficients des admissibles fixes : S_h (6), 1,2 / 1,8 / 2,4·S_h (10) aux
  niveaux B / C / D ;
- SIF des tés calculé avec les dimensions du collecteur et appliqué aux trois
  branches ; coudes : h, k, i avec l'épaisseur propre du coude ;
- moments résultants aux extrémités d'élément ; M_A + M_B en somme de
  résultants (conservatif) ; M_c calculé avec E à froid.

## 4. Suivi de conformité, paragraphe par paragraphe

États (communs aux fiches des codes) : **conforme** (relu, appliqué tel
quel), **hypothèse** (appliqué avec un choix à connaître), **non traité**
(exigence absente de l'application), **à relire** (texte non vu).


### C 3641.1 — Tuyau droit sous pression interne

| Exigence | Application | État |
|---|---|---|
| Formule (1) : t_m = P·D_o / [2(S + y·P)] + A | Vérification d'épaisseur minimale (option de l'onglet Projet) | conforme |
| y = 0,4 ; pour un tuyau épais (D_o/t_m < 6), y = d/(d + D_o), formule (4) | Appliqué ; d est le diamètre intérieur maximal, D_o − 2·t_n·(1 − tolérance) | conforme (ajouté pour les tuyaux épais) |
| Formules (2) (pression admissible pour une épaisseur donnée) et (3) (écriture avec le diamètre intérieur d) | Non reprises : (2) est la même relation résolue en P, (3) sert quand le diamètre intérieur est imposé | non traité |
| L'épaisseur nominale t_n doit couvrir t_m augmentée des tolérances de fabrication | t_m ≤ t_n·(1 − tolérance), si l'option « tolérance et surépaisseur » du projet est cochée ; sinon tolérance nulle | conforme (option) |
| A : surépaisseur pour filetage ou usinage, tenue mécanique, corrosion ou usure | A = surépaisseur de corrosion saisie dans la section | hypothèse |
| D_o : diamètre extérieur nominal ; S : contrainte admissible à la température de calcul (annexe Z I) | Diamètre extérieur de la section ; S du matériau à la température T du tube | conforme |
| Domaine : températures ne dépassant pas celles des tableaux Z I 1.4 à Z I 1.6 | Pas de contrôle de la température limite | non traité |

### C 3641.2 — Tuyau droit sous pression extérieure

| Exigence | Application | État |
|---|---|---|
| Règles de l'annexe Z IV | Pas de vérification en pression extérieure | non traité |

### C 3642 — Parties courbes de tuyauterie

| Exigence | Application | État |
|---|---|---|
| C 3642.1 a) Cintrages : l'épaisseur après cintrage n'est pas inférieure à celle du tuyau droit, majorée à l'intrados de (K − 0,5)/(K − 1) et minorée à l'extrados de (K + 0,5)/(K + 1), K rapport du rayon de courbure au rayon intérieur du tuyau | Coudes et cintres : t_m de la formule (1) × (K − 0,5)/(K − 1), K = R/(D_o/2 − t_n), comparée à l'épaisseur nominale diminuée de la tolérance | conforme pour l'intrados (corrigé : K était pris sur le rayon extérieur, et le coefficient introduit dans la formule au lieu de la multiplier) |
| La majoration porte sur l'épaisseur exigée pour le tuyau droit | Lecture littérale : la surépaisseur A est comprise dans l'épaisseur majorée | hypothèse |
| Extrados : épaisseur minorée de (K + 0,5)/(K + 1) | Non exploité : l'épaisseur réelle à l'extrados après cintrage (amincissement) n'est pas connue du modèle | non traité |
| C 3642.1 b) Tolérances d'ovalisation après formage (F 4216) | — | non traité (fabrication) |
| Épaisseur conseillée avant cintrage : 1,06·t_m (rayon de 6 diamètres et plus), 1,08 (5), 1,16 (4), 1,25 (3) | Non utilisé | information |
| C 3642.2 Coudes à souder normalisés : utilisables avec des tuyauteries de même épaisseur nominale et de même matériau ; le respect de l'épaisseur majorée à l'intrados dispense des essais d'éclatement | La majoration à l'intrados est vérifiée pour tous les coudes, normalisés ou non | conforme (majorant pour un coude normalisé) |

### C 3651 — Exigences générales

| Exigence | Application | État |
|---|---|---|
| a) Étude entre points d'ancrage : dilatation, poids, autres charges permanentes ou occasionnelles | Cas de poids, de dilatation et de séisme ; les forces nodales sont calculées mais n'entrent dans aucune inéquation | hypothèse |
| b) Moments et charges issus des analyses de flexibilité du C 3672 | Calcul de flexibilité de l'application | conforme (voir C 3672, C 3673) |
| c) Indices de contrainte i et facteurs de flexibilité : C 3680 | Formules de coudes, tés et réductions du module | conforme (voir la figure C 3680.1) |
| d) Dans (6), (8) et (10), le terme de pression peut être remplacé par S_LP = P·d²/(D_o² − d²), d diamètre intérieur nominal | Seul P·D_o/(4t_n) est calculé | non traité |
| e) Liaisons à brides : C 3659 | — | non traité (C 3659 non lu) |

### C 3652 — Critères de niveau 0

| Exigence | Application | État |
|---|---|---|
| (6) : S_SL = P·D_o/(4t_n) + 0,75i·M_A/Z ≤ S_h | Inéquation (6) | conforme |
| P pression de calcul ; S_h à la température de calcul | Pression P et température T du tube (une seule valeur de chaque par tube) | conforme |
| M_A : moment résultant du poids et des autres charges permanentes (C 3658) | Moment résultant des cas de poids actifs | conforme pour le poids ; autres charges permanentes non représentées |
| 0,75i au moins égal à 1 | Appliqué | conforme |
| Cintres : t_n est l'épaisseur du tube droit avant cintrage, diminuée de l'amincissement maximal garanti | Épaisseur nominale de la section, sans amincissement | **non traité** (écart du côté non conservatif pour les cintres) |

### C 3653 — Critères de niveau A

| Exigence | Application | État |
|---|---|---|
| C 3653.1 a) L'amplitude de variation des contraintes de dilatation ne dépasse pas S_A ; en alternative, la somme pression + poids + dilatation ne dépasse pas S_h + S_A | (7), et (8) évaluée aux points où (7) n'est pas satisfaite ; un point est admis si l'une des deux l'est | conforme |
| C 3653.2 a) (7) : S_E = i·M_c/Z ≤ S_A, M_c amplitude de variation des moments de dilatation | Inéquation (7), M_c entre l'état froid et l'état chaud, déplacements imposés compris | conforme |
| Les moments des déplacements d'ancrage d'origine sismique entrent dans M_c s'ils ne sont pas dans (10) | Pas de déplacements d'ancrage sismiques | non traité |
| C 3653.2 b) (8) : S_TE = P·D_o/(4t_n) + 0,75i·M_A/Z + i·M_c/Z ≤ S_h + S_A | Inéquation (8) | conforme |
| C 3653.1 b) et C 3653.2 c) (9) : déplacement d'ancrage non répétitif (tassement prévisible), i·M_D/Z ≤ 3·S_c | — | **non traité** |
| C 3653.3 a) S_A = f·(1,25·S_c + 0,25·S_h), S_c à la température ambiante, S_h à la température maximale | Appliqué ; S_c à la température de référence du projet | conforme |
| Tableau de f : 1 jusqu'à 7 000 cycles, 0,9 / 0,8 / 0,7 / 0,6 jusqu'à 14 000 / 22 000 / 45 000 / 100 000, 0,5 au-delà | Même tableau | conforme |
| C 3653.3 b) f vaut pour des conditions non corrosives ou des matériaux résistant à la corrosion | Rappelé dans la documentation, non contrôlé | hypothèse |
| C 3653.3 c) Cycles équivalents : N = N_E + Σ rᵢ⁵·Nᵢ, rᵢ = ΔTᵢ/ΔT_E | N est saisi par l'utilisateur ; le cumul n'est pas calculé | hypothèse |

### C 3654 — Critères de niveau B

| Exigence | Application | État |
|---|---|---|
| (10) : S_a = P_max·D_o/(4t_n) + 0,75i·(M_A + M_B)/Z ≤ 1,2·S_h | Inéquation (10) au niveau B, coefficient 1,2 fixe | conforme |
| P_max : pression maximale atteinte dans les situations considérées | Pression P du tube | hypothèse |
| M_B : charges occasionnelles (poussées de soupapes, transitoires de pression, séisme spécifié) | Seul le séisme est traité (spectre ou statique équivalente) | hypothèse |
| Séisme et charges dynamiques réversibles : seule la moitié de la variation (simple amplitude) de la part inertielle ; pas de moments de dilatation | M_B = enveloppe de la réponse sismique, sans dilatation | conforme |
| Déplacements d'ancrage sismiques : pas à ce niveau s'ils sont comptés dans (7) et (8) | Non représentés | non traité |
| M_B est la part primaire de la part inertielle ; elle peut être prise égale au moment calculé (analyse temporelle ou spectrale) quand l'amortissement est d'au moins 10 % | Moment calculé pris tel quel, quel que soit l'amortissement | conforme (choix conservatif) |
| Spectres de plancher élargis et amortissement inférieur à 10 % : la part primaire peut être inférieure au moment calculé, réduction à justifier au cas par cas ; pour 2 % ≤ ξ ≤ 5 %, M_B = τ·M_Dyn avec τ = √(0,1·ξ), ξ en % | Aucune réduction : M_B = M_Dyn | non traité (réduction facultative ; τ = 0,71 à 5 %, 0,45 à 2 %) |
| M_B est le moment maximal pouvant se produire, les chargements non permanents étant simultanés ou non ; M_A et M_B pouvant être de signes opposés, la somme M_A + M_B est à maximiser | Somme des moments résultants de M_A et de M_B (majorant) | conforme |
| b) Les exigences (7) ou (8) s'appliquent aussi aux situations de niveau B | (7) et (8) vérifiées pour chaque cas de dilatation, sans distinction de niveau | conforme |

### C 3655 — Critères de niveau C

| Exigence | Application | État |
|---|---|---|
| Inéquation (10) avec la limite 1,8·S_h | Niveau C, coefficient 1,8 fixe | conforme |

### C 3656 — Critères de niveau D

| Exigence | Application | État |
|---|---|---|
| Inéquation (10) avec la limite 2,4·S_h | Niveau D, coefficient 2,4 fixe | conforme |
| Si la contrainte de pression est faible, P_max·D_o/(2t_n) ≤ S_h : (10′) 0,75i·(M_A + M_B)/Z ≤ 1,9·S_h | Ligne « Éq. (10′) niveau D » aux points où la condition est remplie | conforme (ajouté) |
| (10″) : P_max·D_o/(2t_n) ≤ 2·S_h | Ligne « Éq. (10″) niveau D » sur les tubes sous pression | conforme (ajouté) |

### C 3657 — Situation d'essai

| Exigence | Application | État |
|---|---|---|
| (11) : P_e·D_o/(2t_n) ≤ 0,95·S_y, P_e pression d'essai, S_y à la température d'essai | Vérifiée si la pression d'essai est saisie (onglet Code) ; S_y pris à la température de référence du projet ; une seule pression d'essai pour le modèle | hypothèse (ajouté) |

### C 3658 — Moments et modules d'inertie de section

| Exigence | Application | État |
|---|---|---|
| a) Moment résultant M_j = √(M_xj² + M_yj² + M_zj²), j = A, B, C, D, pour les parties droites, cintrées et les coudes | Moment résultant à chaque extrémité d'élément | conforme |
| b) Z = π·r²·t_n pour les parties droites, cintrées, coudes, tés et piquages égaux (r rayon moyen) | Même formule | conforme |
| c) Tés et piquages égaux : moment résultant calculé séparément pour chaque branche, à la jonction des trois tronçons | Chaque branche vérifiée au nœud du té avec son propre moment | conforme |
| d) Tés et piquages réduits : pour le tronçon réduit, Z = π·r′ₘ²·t_s, t_s = min(T_r, i·T_b) ; pour la tuyauterie principale, a) et c) | Même formule | conforme |
| d) Si r′ₘ/r < 0,5, le moment du tronçon raccordé peut être pris à la surface externe de la tuyauterie principale | Moment pris à la jonction (majorant) | conforme (faculté non utilisée) |

### C 3672 — Expansion thermique et flexibilité des tuyauteries

| Exigence | Application | État |
|---|---|---|
| C 3672.2 a) à c) Coefficients de dilatation et modules d'élasticité des tableaux Z I 7.0 et Z I 8.0 ; coefficient moyen entre la température la plus basse et la température maximale ; E_c et E_h | Tables du matériau : coefficient moyen depuis 20 °C, E en fonction de la température ; valeurs de la bibliothèque indicatives | hypothèse (valeurs à saisir d'après l'annexe Z I) |
| C 3672.2 d) Coefficient de Poisson 0,3 pour tous les matériaux à toutes les températures | 0,3 par défaut, modifiable par matériau | conforme |
| C 3672.3 Contraintes calculées sur la plus petite section, à partir des dimensions nominales | Dimensions nominales ; réductions vérifiées à chaque bout avec sa section | conforme |
| C 3672.3 Les contraintes de dilatation S_E se calculent avec le module à la température ambiante E_c | Module à chaud (défaut) : l'amplitude des moments est multipliée par E_c/E_h élément par élément ; module à froid : calcul direct avec E_c | conforme |
| C 3672.3 a) L'amplitude de variation entre états chaud et froid est la grandeur retenue | Inéquations (7) et (8) sur l'amplitude | conforme |
| C 3672.3 b), c) et C 3672.4 Excès de déformations locales (systèmes non équilibrés), matériaux peu ductiles, souplesse suffisante | Jugement de conception, non contrôlé | information |

### C 3673 — Exigences relatives aux méthodes d'analyse

| Exigence | Application | État |
|---|---|---|
| C 3673.2 a) Le système entre ancrages est étudié comme un tout, avec les tuyauteries connectées et tous les supports | Modèle complet, tous supports | conforme |
| C 3673.2 b) Facteurs de flexibilité des composants autres que les parties droites (C 3680) | Coudes (k) ; tés et réductions k = 1 | conforme |
| C 3673.2 c) Variation totale de la dilatation dans tous les calculs, avec ou sans précontrainte à froid ; mouvements des équipements et supports | Dilatation complète depuis l'état froid ; déplacements imposés des supports ; pas de précontrainte à froid | conforme |
| C 3673.2 e) Calculs de flexibilité avec les dimensions nominales | Dimensions nominales | conforme |
| C 3673.3 Précontrainte à froid : aucun bénéfice sur l'amplitude des contraintes ; réduction possible des efforts sur les équipements | Pas de précontrainte à froid | non traité |
| C 3673.4 a) Réactions à chaud R_h = (1 − 2C/3)·(E_h/E_c)·R, R étant la réaction du calcul fait avec E_c | Sans précontrainte (C = 0) : R_h = (E_h/E_c)·R. Module à chaud (défaut) : réactions calculées directement avec E_h, élément par élément ; module à froid : réactions R, majorantes | conforme pour C = 0 |
| C 3673.4 a) Réactions à froid R_c = max(C·R ; (1 − (S_h/S_E)·(E_c/E_h))·R), si (S_h/S_E)·(E_c/E_h) < 1 ; C facteur de précontrainte à froid (0 sans précontrainte, 1 pour 100 %), S_E contrainte de dilatation calculée, R réaction maximale de l'amplitude de dilatation calculée avec E_c | Non calculées : la réaction à froid après relaxation n'est pas donnée | non traité |
| C 3673.4 b) Précontraintes inégales selon les directions : (11) et (12) inapplicables, analyse d'ensemble avec au plus 2/3 de la précontrainte pour les réactions à chaud | Pas de précontrainte à froid | non traité |
| C 3673.5 Les déplacements sont déterminés pour évaluer les déplacements empêchés et calculer les supports ; les réactions ne dépassent pas ce que les matériels connectés supportent | Déplacements et efforts sur supports fournis par cas et par combinaison ; la comparaison aux efforts admissibles des matériels reste à l'utilisateur | conforme (résultats fournis) |

### C 3680 — Indices de contrainte et facteurs de flexibilité

| Exigence | Application | État |
|---|---|---|
| a) Indices et facteurs donnés par les figures C 3680.1 et 2 | Voir le tableau suivant | — |
| c) Valeurs à employer, sauf justification, comme minimales (indices) ou maximales (facteurs de flexibilité), pour des composants normalisés | Appliqué tel quel ; l'indice d'un té peut être imposé par l'utilisateur | conforme |
| d) Composant non couvert par la figure C 3680.1 : i = C₂·K₂/2, avec les indices du niveau 1 (B 3680) | Non calculé ; valeur à saisir par l'utilisateur pour un té | non traité |

### Figure C 3680.1 — Indices de contrainte et facteurs de flexibilité

Domaine de la figure : D_o/t_n ≤ 100 (l'application signale les points au-delà).

| Ligne de la figure | Application | État |
|---|---|---|
| Coudes à souder ou tuyauteries cintrées : h = t_n·R/r², k = 1,65/h, i = 0,9/h^(2/3) | Mêmes formules | conforme |
| Coudes à secteurs, rapprochés (s < r(1 + tan θ)) : h = s·t_n·cot θ/(2r²) ; espacés : h = t_n(1 + cot θ)/(2r) ; k = 1,52/h^(5/6), i = 0,9/h^(2/3) | Pas de coude à secteurs | non traité |
| Tés à souder conformes à l'ANSI B 16.9 : h = 4,4·t_n/r, k = 1, i = 0,9/h^(2/3) | Type « té forgé à souder (B16.9) » | conforme |
| Piquages renforcés : h = (t_n + t_e/2)^(5/2)/(r·t_n^(3/2)) ; note (5) : h = 4,05·t_n/r quand t_e > 1,5·t_n | Type « té de fabrication renforcé » ; valeur de la note appliquée au-delà de 1,5·t_n | conforme (seuil mis exactement à la valeur de la note) |
| Piquages non renforcés : h = t_n/r | Type « té de fabrication non renforcé » | conforme |
| Piquages de la figure C 3680.2 : tuyauterie principale Z = π·R_m²·T_r, i = 0,4·(R_m/T_r)^(2/3)·(r′_m/R_m) ≥ 1,5 ; tuyauterie raccordée Z = π·r′_m²·T′_b, i = 1,5·(R_m/T_r)^(2/3)·(r′_m/R_m)^(1/2)·(T′_b/T_r)·(r′_m/r_p) ; conditions de la note (6), dont R_m/T_r ≤ 50 et r′_m/R_m ≤ 0,5 | Type « Piquage (RCC-M, fig. C 3680.2) » : mêmes formules, dérivation identifiée géométriquement, r_p = rayon extérieur de la dérivation ; indice de la dérivation au moins égal à 1 (note 2). Vérifié sur la variante piquage du cas « NL-COLLECTEUR » (DN80 sur DN200 : i = 1,5 et 3,266, Z = 29 998 mm³) | conforme (minimum propre de la dérivation à confirmer) |
| Soudures bout à bout : i = 1,0 si t_n > 4,75 mm et δ/t_n ≤ 0,1 ; sinon 1,0 (affleurée) ou 1,8 (brute de soudage) | Aux extrémités des réductions seulement, au choix de l'utilisateur : 1,8 (défaut) ou 1,0, sans test sur l'épaisseur ni saisie du défaut d'alignement. PIPESTRESS applique 1,0 quand le défaut est déclaré (cas « NL-ESSAIS », QUESTIONS § 7 bis) | hypothèse (majorant par défaut) |
| Soudure d'angle ou bride emmanchée soudée : 2,1 ; brasure : 2,1 ; soudure d'angle complète : 1,3 ; filetage ou bride filetée : 2,3 | Pas de composant « liaison » | non traité |
| Joints à raccordement progressif ≤ 30° : 1,3 + 0,0036·D_o/T_n + 3,6·δ/T_n, 1,9 au plus | — | non traité |
| Réductions concentriques (ANSI B 16.9 ou MSS SP 43) : k = 1, i = 0,5 + 0,01·α·(D₂/t₂)^(1/2), 2,0 au plus | Même formule, α en degrés, D₂ et t₂ au petit bout ; sans angle saisi, i = 2,0 avec un avertissement, comme PIPESTRESS qui prend alors 60° (QUESTIONS § 7 bis) | conforme |
| Tuyauteries droites ou cintres plissés : k = 5, i = 2,5 | — | non traité |

| Note de la figure | Application | État |
|---|---|---|
| (1) r et t_n sont ceux de la tuyauterie correspondante pour les coudes et les tés | Section du tube pour les coudes (épaisseur propre du coude possible, voir note 9) ; section du collecteur pour les tés | conforme |
| (2) i et k valent pour une flexion dans un plan quelconque et ne sont jamais inférieurs à 1 ; ils s'appliquent sur l'axe des coudes et au point d'intersection des axes des tés | Appliqué | conforme |
| (3) Brides à une ou deux extrémités : i et k corrigés par c = h^(1/6) ou h^(1/3) | Pas de correction | non traité |
| (5) Piquage renforcé, t_e > 1,5·t_n : h = 4,05·t_n/r | Appliqué | conforme |
| (6) Conditions d'emploi des formules de piquage (renforcement du C 3643, axe normal, espacement, rayons de raccordement, R_m/T_r ≤ 50, r′_m/R_m ≤ 0,5) | R_m/T_r ≤ 50 et r′_m/R_m ≤ 0,5 signalées par un avertissement ; les autres conditions ne sont pas contrôlées | partiel |
| (7) Réductions : α ≤ 60° et réduction concentrique ; D/t ≤ 100 aux deux bouts ; épaisseur du corps au moins égale à t₁, à t₂ dans la partie cylindrique du petit bout | Hors de ces conditions, i = 2,0 avec avertissement ; réduction excentrique : formule appliquée avec l'angle de la génératrice inclinée et un avertissement, comme PIPESTRESS (QUESTIONS § 7 bis) ; épaisseur du corps non contrôlée | conforme (condition c non contrôlée) |
| (9) Les coudes moulés peuvent être bien plus épais que les tubes ; négliger cette surépaisseur peut fausser le calcul | Une épaisseur propre au coude peut être saisie (h, k, i, raideur et Z) | conforme |
| Correction de pression de k et i des coudes | Absente de la figure ; proposée en option dans l'application (formule des codes ASME), décochée par défaut | hors code |

## 5. Paragraphes à relire

| Paragraphe | Ce qu'il doit confirmer |
|---|---|
| C 3643 | Renforcement des piquages (condition a de la note 6 de la figure C 3680.1) |
| C 3659 | Liaisons à brides |
| Annexe Z I | Note (2) du tableau des contraintes admissibles S des aciers austénitiques, qui s'applique aux tubes. Les valeurs de `P265GH-RCCM` et `Z2CN18-10-RCCM` sont relues (S, S_y, S_u, α, E) ; celles des autres nuances de la bibliothèque sont indicatives |

## 6. Évolutions qui découlent du texte

Par ordre de priorité proposé :

1. **Inéquation (9)** : cas de chargement « déplacement d'ancrage non
   répétitif » (déplacements imposés aux supports), vérifié par
   i·M_D/Z ≤ 3·S_c.
2. ~~**Piquages de la figure C 3680.2**~~ : fait (type « Piquage » des tés).
3. **Liaisons** : indice imposé à un nœud selon le type de liaison (soudure
   d'angle 2,1, filetage 2,3, soudure bout à bout 1,0 ou 1,8, raccordement
   progressif), utile pour les petits diamètres emboîtés-soudés.
4. **Amincissement des cintres** : paramètre d'amincissement garanti des
   coudes, déduit de t_n dans les inéquations (C 3652) et utilisé pour
   vérifier l'épaisseur à l'extrados, minorée de (K + 0,5)/(K + 1) (C 3642.1).
   En attendant, l'épaisseur propre du coude peut recevoir l'épaisseur amincie
   (elle sert alors aussi au calcul de h, k et i).
5. **Coudes à brides** (facteur c de la note 3) et **coudes à secteurs**.
6. **Terme de pression alternatif** P·d²/(D_o² − d²) (C 3651 d), en option.
7. **Part primaire du séisme** : réduction facultative M_B = τ·M_Dyn,
   τ = √(0,1·ξ), pour un amortissement de 2 à 5 % (C 3654).
8. **P_max** distincte de la pression de calcul pour l'inéquation (10).
9. **Déplacements d'ancrage sismiques** (voir aussi le point 3 de
   [QUESTIONS.md](../QUESTIONS.md)).
10. **Cycles équivalents** : aide au calcul de N à partir de plusieurs
    amplitudes de température.
11. **Réactions à froid après relaxation** (C 3673.4, formule (12)) et
    précontrainte à froid.
