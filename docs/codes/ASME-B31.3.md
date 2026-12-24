# ASME B31.3-2012 — vérification des contraintes

| | |
|---|---|
| Texte suivi | **ASME B31.3-2012** (révision de l'édition 2010) : §302.3.5, §302.3.6, §304.1.2, §304.2.1, §319.2.2, §319.3.5, §319.4.4, §320 et Appendix D (tableau D300) |
| Module | [`src/codes/b31-3.js`](../../src/codes/b31-3.js) |
| Relecture | Contrôlé sur le texte lors de l'implémentation, et sur les exemples chiffrés 1 et 2 de l'annexe S ([THEORIE § 5.2](../THEORIE.md)). §302.3.5, §302.3.6, §319.4.4, §320 et notes du tableau D300 relus de nouveau en décembre 2026. Contraintes et taux comparés à PIPESTRESS (édition 2014) sur la ligne « COMPLEXE » : 1 % d'écart au plus ([comparaison](../validation/comparaison-complexe.md)) |
| Particularités | Flexions dans le plan (M_i) et hors plan (M_o) avec des facteurs distincts ; torsion non intensifiée ; effort normal pris en compte ; un seul critère occasionnel |

Fiche au modèle commun des codes ([README](README.md)).

## 1. Équations appliquées

| Réf. | Critère | Formule |
|---|---|---|
| (23a) | Charges permanentes | S_L = √[(\|S_a\| + S_b)² + (2S_t)²] ≤ S_h ; S_a = I_a·F_a/A_p, S_b = √[(I_i·M_i)² + (I_o·M_o)²]/Z, S_t = I_t·M_t/(2Z) ; I_i, I_o = max(1 ; 0,75i), I_a = I_t = 1 |
| (17), (1a) | Étendue des contraintes de déplacement | S_E = √[(\|S_a\| + S_b)² + (2S_t)²] ≤ S_A = f·(1,25·S_c + 0,25·S_h) ; S_a = i_a·F_a/A_p, S_b = √[(i_i·M_i)² + (i_o·M_o)²]/Z, S_t = i_t·M_t/(2Z) |
| (1b) | Si (1a) non satisfaite et S_h > S_L | S_E ≤ f·[1,25·(S_c + S_h) − S_L] |
| §302.3.6 | Charges occasionnelles (séisme) | S_L + S_occ ≤ 1,33·S_h, S_occ calculée comme S_L avec les efforts du séisme |
| §304.1.2, §304.2.1 | Épaisseur minimale (option) | t = P·D/[2(S·E·W/I + P·Y)] (3a, 3c), Y = 0,4, E = W = 1 ; I = (4R₁/D − 1)/(4R₁/D − 2) à l'intrados (3d) |

## 2. Précisions

F_a des charges permanentes : effort normal du poids + effet de fond P·A_f
(§320.2). f = 6·N^−0,2 borné entre 0,15 et f_m (1c) ; f_m = 1,0 est retenu (le
code admet 1,2 pour les aciers à R_m ≤ 517 MPa jusqu'à 371 °C). Dans S_A, S_c et
S_h sont plafonnés à 138 MPa (§302.3.5 d). i_a = 1 pour les coudes, i_o pour les
autres composants ; i_t = 1. Z = π(D⁴ − d⁴)/(32D) ; flexion du tronçon réduit d'un
té ou piquage réduit (éq. 20) : Z_e = π·r₂²·T_s, T_s = min(T_h ; i_i·T_b), la
torsion restant rapportée au module du tube. S_L est calculée avec l'épaisseur
diminuée des surépaisseurs (§320.1) quand l'option « tolérance et corrosion » du
projet est cochée, le poids restant calculé en épaisseur nominale ; S_E toujours
avec les dimensions nominales (§319.3.5) et au module de référence à 21 °C
(§319.2.2 b 4 : efforts calculés à chaud multipliés par E_a/E, élément par
élément). Tableau D300 : coude h = T·R₁/r₂², k = 1,65/h, i_i = 0,9/h^(2/3),
i_o = 0,75/h^(2/3) ; tés i_o = 0,9/h^(2/3), i_i = 0,75·i_o + 0,25, avec
h = 3,1·T/r₂ (té forgé B16.9), (T + T_r/2)^2,5/(T^1,5·r₂) (renforcé ; 4·T/r₂ si
T_r > 1,5·T, note 10), T/r₂ (non renforcé) ; réduction et soudure bout à bout :
i = 1,0 (l'option « soudures brutes » des réductions est sans effet). Les
facteurs valent pour D/T ≤ 100 (note 1) : un avertissement est émis au-delà. Un
seul critère occasionnel : le premier niveau coché du cas sismique ; le code ne
donne pas la formule de la contrainte occasionnelle, calculée ici comme S_L.

*Moments dans le plan et hors plan.* M_i est la composante du moment de flexion
portée par la normale au plan du coude, ou du té (plan du collecteur et du
piquage) quand le facteur du té gouverne ; M_o est l'autre composante. La
projection est linéaire : pour un séisme, elle est faite mode par mode, avant les
combinaisons modale et directionnelle (comme les repères locaux, [THEORIE § 1.8](../THEORIE.md)).
Sur un coude, la torsion est prise suivant la tangente à l'arc (corrigé en
décembre 2026, [QUESTIONS § 17](../QUESTIONS.md)).

## 3. Choix de l'application

- f_m = 1,0 retenu dans (1c), alors que le code admet 1,2 pour les aciers à
  R_m ≤ 517 MPa jusqu'à 371 °C (majorant).
- Un seul critère occasionnel : le premier niveau coché du cas sismique.
- La contrainte occasionnelle S_occ n'est pas définie par le code : elle est
  calculée comme S_L, avec les efforts du séisme.
- N est saisi par l'utilisateur ; le cumul (1d) de plusieurs étendues n'est pas
  calculé.

## 4. Suivi de conformité, paragraphe par paragraphe

États (communs aux fiches des codes) : **conforme** (relu, appliqué tel
quel), **hypothèse** (appliqué avec un choix à connaître), **non traité**
(exigence absente de l'application), **à relire** (texte non vu).

| Paragraphe | Exigence | Application | État |
|---|---|---|---|
| 302.3.5 (c) | S_L des charges permanentes ≤ S_h à la température de service | Appliqué | conforme |
| 302.3.5 (d) | (1a) S_A = f·(1,25·S_c + 0,25·S_h) ; (1b) S_A = f·[1,25·(S_c + S_h) − S_L] si S_h > S_L | (1b) aux points où (1a) n'est pas satisfaite | conforme |
| 302.3.5 (d) | (1c) f = 6·N^−0,2 ≤ f_m, minimum 0,15 ; f_m = 1,2 sous conditions, sinon 1,0 | f_m = 1,0 | hypothèse (majorant) |
| 302.3.5 (d) | S_c et S_h dans S_A : 138 MPa au plus | Plafond appliqué | conforme |
| 302.3.5 (d) | (1d) N = N_E + Σ(rᵢ⁵·Nᵢ) quand l'étendue varie | N saisi ; cumul non calculé | hypothèse |
| 302.3.6 (a) | S_L + contraintes occasionnelles ≤ 1,33 fois la contrainte de base ; vent et séisme non simultanés | S_L + S_occ ≤ 1,33·S_h ; un seul cas sismique par critère | conforme |
| 304.1.2, 304.2.1 | Épaisseur (3a), Y = 0,4 ; coudes (3c), (3d) avec I à l'intrados | Option du projet, E = W = 1 | conforme (option) |
| 319.2.2 (b)(4) | Étendue rapportée au module de référence E_a à 21 °C | Efforts calculés à chaud × E_a/E, élément par élément | conforme |
| 319.3.5 | Dimensions nominales pour S_E | Appliqué | conforme |
| 319.4.4 (a) | (17) S_E = √[(\|S_a\| + S_b)² + (2S_t)²] ; S_a = i_a·F_a/A_p ; S_t = i_t·M_t/(2Z) ; i_a = 1 pour les coudes, i_o pour les autres composants ; i_t = 1 | Appliqué | conforme |
| 319.4.4 (b), (c) | (18) à (20) : S_b = √[(i_i·M_i)² + (i_o·M_o)²]/Z ; dérivation réduite avec Z_e | Appliqué ; Z_e = π·r₂²·T_s, T_s = min(T_h ; i_i·T_b) ; torsion rapportée au module du tube | conforme |
| 320.1 | Z et A_p avec les dimensions nominales diminuées des surépaisseurs ; poids en épaisseur nominale ; indices ≥ 1 | Option « tolérance et corrosion » du projet | conforme (option) |
| 320.2 | (23a) à (23d) : S_L avec I_i = max(0,75·i_i ; 1), I_o = max(0,75·i_o ; 1), I_t = I_a = 1 ; F_a comprend l'effet de fond P·A_f | Appliqué | conforme |
| Tableau D300 | Coudes h = T·R₁/r₂², k = 1,65/h, i_i = 0,9/h^(2/3), i_o = 0,75/h^(2/3) ; tés i_o = 0,9/h^(2/3), i_i = 0,75·i_o + 0,25 ; h des tés forgés, renforcés et non renforcés | Appliqué ; réduction et soudure bout à bout : i = 1,0 | conforme |
| D300, note 1 | Validité D/T ≤ 100 | Avertissement au-delà | conforme |
| D300, note 3 | Facteur unique 0,9/h^(2/3) pour i_i et i_o, au choix | Facteurs distincts | conforme (faculté non utilisée) |
| D300, note 5 | Brides aux extrémités des coudes (facteurs C₁) | — | non traité |
| D300, note 7 | Correction de pression de k et i des coudes | Paramètre du code | conforme (option) |
| D300, note 8 | h = 4,4·T/r₂ pour les tés forgés à gorge épaisse (r_x ≥ D_b/8 et T_c ≥ 1,5·T) | — | non traité |
| D300, note 10 | h = 4·T/r₂ quand T_r > 1,5·T | Appliqué | conforme |

## 5. Non repris et paragraphes à relire

Coudes à onglets ; tés extrudés et piquages forgés ; limite alternative des
charges occasionnelles à haute température ; éditions 2020 et suivantes, qui
renvoient à l'ASME B31J pour les facteurs. Contrainte admissible calculée quand
elle n'est pas saisie (§302.3.2 d, [THEORIE § 4.1](../THEORIE.md)) : critères de
fluage, facteur 0,92 des nuances de construction.

| À relire | Ce qu'il doit confirmer |
|---|---|
| D300, note 14 | Facteur de flexibilité en torsion égal à 0,9 : champ d'application de la note, à confronter au traitement de la torsion dans l'application |
