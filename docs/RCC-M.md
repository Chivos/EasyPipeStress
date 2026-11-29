# RCC-M : suivi de conformité au texte

Texte de référence : **RCC-M édition 2012, modificatif 2015**, volume C
(matériels de niveau 2), tuyauteries.

Ce fichier suit, paragraphe par paragraphe, ce que le texte demande et ce que
fait l'application (module [`src/codes/rccm-c.js`](../src/codes/rccm-c.js)).
Il ne reproduit pas le code : seules les formules et le sens des exigences sont
repris. Les paragraphes non encore relus sur le texte sont listés à la fin ;
tant qu'ils ne le sont pas, l'application y suit la formulation historique de
la classe 2 (proche de l'ASME III NC-3650).

États : **conforme** (relu, appliqué tel quel), **hypothèse** (appliqué avec un
choix à connaître), **non traité** (exigence absente de l'application),
**à relire** (texte non vu).

## Paragraphes relus

### C 3641.1 — Tuyau droit sous pression interne

| Exigence | Application | État |
|---|---|---|
| Formule (1) : t_m = P·D_o / [2(S + y·P)] + A | Vérification d'épaisseur minimale (option de l'onglet Projet), avec y = 0,4 | conforme pour la formule ; **à relire** pour y (défini à la page suivante) |
| Formules (2) (pression admissible pour une épaisseur donnée) et (3) (écriture avec le diamètre intérieur d) | Non reprises : (2) est la même relation résolue en P, (3) sert quand le diamètre intérieur est imposé | non traité |
| L'épaisseur nominale t_n doit couvrir t_m augmentée des tolérances de fabrication | t_m ≤ t_n·(1 − tolérance), si l'option « tolérance et surépaisseur » du projet est cochée ; sinon tolérance nulle | conforme (option) |
| A : surépaisseur pour filetage ou usinage, tenue mécanique, corrosion ou usure | A = surépaisseur de corrosion saisie dans la section | hypothèse |
| D_o : diamètre extérieur nominal ; S : contrainte admissible à la température de calcul (annexe Z I) | Diamètre extérieur de la section ; S du matériau à la température T du tube | conforme |
| Domaine : températures ne dépassant pas celles des tableaux Z I 1.4 à Z I 1.6 | Pas de contrôle de la température limite | non traité |

### C 3651 — Exigences générales

| Exigence | Application | État |
|---|---|---|
| a) Étude entre points d'ancrage : dilatation, poids, autres charges permanentes ou occasionnelles | Cas de poids, de dilatation et de séisme ; les forces nodales sont calculées mais n'entrent dans aucune inéquation | hypothèse |
| b) Moments et charges issus des analyses de flexibilité du C 3672 | Calcul de flexibilité de l'application | **à relire** (C 3672, notamment le module d'élasticité à employer) |
| c) Indices de contrainte i et facteurs de flexibilité : C 3680 | Formules de coudes, tés et réductions du module | **à relire** (figures C 3680.1 et 2) |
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

### C 3680 — Indices de contrainte et facteurs de flexibilité (texte, sans les figures)

| Exigence | Application | État |
|---|---|---|
| a) Indices et facteurs donnés par les figures C 3680.1 et 2 | Formules du module | **à relire** (figures) |
| c) Valeurs à employer, sauf justification, comme minimales (indices) ou maximales (facteurs de flexibilité), pour des composants normalisés | Appliqué tel quel ; l'indice d'un té peut être imposé par l'utilisateur | conforme |
| d) Composant non couvert par la figure C 3680.1 : i = C₂·K₂/2, avec les indices du niveau 1 (B 3680) | Non calculé ; valeur à saisir par l'utilisateur pour un té | non traité |

## Paragraphes à relire

| Paragraphe | Ce qu'il doit confirmer |
|---|---|
| C 3641.1 (suite), C 3642 | Valeurs de y ; formule d'intrados des cintres et coudes (facteur I de l'application) |
| C 3659 | Liaisons à brides |
| C 3672, C 3673 | Analyse de flexibilité : module d'élasticité (à froid ou à chaud), déplacements imposés |
| Figures C 3680.1 et 2 | Indices i et facteurs k : coudes, tés forgés ou de fabrication (plafond du renfort), réductions (notes), piquages, soudures, correction de pression, brides en extrémité de coude |
| Annexe Z I | S, E, coefficient de dilatation, limites d'élasticité des nuances de la bibliothèque |

## Évolutions qui découlent du texte

Par ordre de priorité proposé :

1. **Inéquation (9)** : cas de chargement « déplacement d'ancrage non
   répétitif » (déplacements imposés aux supports), vérifié par
   i·M_D/Z ≤ 3·S_c.
2. **Amincissement des cintres** : paramètre d'amincissement garanti des
   coudes, déduit de t_n dans les inéquations.
3. **Terme de pression alternatif** P·d²/(D_o² − d²) (C 3651 d), en option.
4. **Part primaire du séisme** : réduction facultative M_B = τ·M_Dyn,
   τ = √(0,1·ξ), pour un amortissement de 2 à 5 % (C 3654).
5. **P_max** distincte de la pression de calcul pour l'inéquation (10).
6. **Déplacements d'ancrage sismiques** (voir aussi le point 3 de
   [QUESTIONS.md](QUESTIONS.md)).
7. **Cycles équivalents** : aide au calcul de N à partir de plusieurs
   amplitudes de température.
