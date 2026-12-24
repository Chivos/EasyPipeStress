# CODETI 2006, Division 1 — vérification des contraintes

| | |
|---|---|
| Texte suivi | **CODETI 2006, Division 1, partie C, section C3** « Analyse et critères d'acceptation » (section C10 de l'édition 2013) |
| Module | [`src/codes/codeti.js`](../../src/codes/codeti.js) |
| Relecture | Section C3 contrôlée sur le texte lors de l'implémentation ; critères C3.3.2 à C3.3.5 relus de nouveau en décembre 2026. Contraintes et taux comparés à PIPESTRESS (édition 2013) sur la ligne « COMPLEXE » : 1,2 % d'écart au plus, une fois f et le module de l'étendue pris comme lui ([comparaison](../validation/comparaison-complexe.md)) |
| Particularités | Épaisseur de référence e_f ; coefficient k de l'admissible occasionnel par niveau ; méthode alternative à moments dans le plan et hors plan en option ; module d'élasticité de M_C choisi comme le logiciel de comparaison |

Fiche au modèle commun des codes ([README](README.md)).

## 1. Équations appliquées

| Réf. | Critère | Formule |
|---|---|---|
| (C3.3.2) | Charges permanentes | σ₁ = p·D_o/(4e_f) + 0,75i·M_A/Z ≤ f_chaud |
| (C3.3.3) | Charges occasionnelles ou exceptionnelles (séisme) | σ₂ = p·D_o/(4e_f) + 0,75i·M_A/Z + 0,75i·M_B/Z ≤ k·f_chaud |
| (C3.3.4-1) | Étendue de variation de contrainte | σ₃ = i·M_C/Z ≤ f_a = U·(1,25·f_froid + 0,25·f_chaud)·E_chaud/E_froid |
| (C3.3.4-2) | Si (C3.3.4-1) non satisfaite | σ₄ = p·D_o/(4e_f) + 0,75i·M_A/Z + i·M_C/Z ≤ f_chaud + f_a |

## 2. Précisions

Coefficient k (C3.3.3), choisi par niveau du cas sismique : 1 (durée
d'application supérieure à 10 % de toute période de 24 h), 1,15 (inférieure à
10 %), 1,2 (inférieure à 1 % ; défaut du niveau 1), 1,3 (charges
exceptionnelles), 1,4 (essai de résistance), 1,5 (SMHV ; niveau 2), 1,8 (séisme
majoré de sécurité ; niveau 3). U suit le tableau C3.2.4.3 (mêmes valeurs que le
facteur f du RCC-M). 0,75i ≥ 1 (C3.2.6.2).

*Épaisseur de référence e_f* (C3.2.6.3) : épaisseur à la demi-plage des
tolérances diminuée de la corrosion. Elle est prise égale à l'épaisseur nominale,
diminuée de la surépaisseur de corrosion quand l'option « tolérance et
corrosion » du projet est cochée (terme de pression, module Z et coefficients i
recalculés avec e_f) ; la flexibilité reste calculée en épaisseur nominale
(C3.2.1.4).

*Coefficients* (tableau C3.2.6-1, D_m diamètre moyen) : coude ou cintre
h = 4e_f·R_c/D_m², k = 1,65/h, i = i_i = 0,9/h^(2/3), i_o = 0,75/h^(2/3) ; le
coefficient de flexibilité k est ramené à 1 pour une ouverture inférieure à 15°
et interpolé linéairement entre 15° et 45° (C3.2.6.1). Tés : k = 1,
i = i_o = 0,9/h^(2/3), i_i = 0,75·i_o + 0,25, avec h = 8,8e_f/D_m (té forgé),
2e_f/D_m (reconstitué non renforcé), 2(e_f + e_r/2)^(5/2)/(e_f^(3/2)·D_m)
(anneau ou selle de renfort, 8e_f/D_m si e_r > 1,5e_f). Réduction forgée :
i = 0,5 + α/100·√(D₂/e₂) ≤ 2. Soudure bout à bout : 1,0, ou 1,8 si e_n < 5 mm ou
δ > 0,1e_f. Module : π(D_o⁴ − D_i⁴)/(32D_o) ; dérivation réduite π/4·d_m²·e_x,
e_x = min(e_f ; i·e_b). Correction de pression des coudes (note 4) en option.
Les coefficients ne valent que pour D_m/e_f < 100 : un avertissement est émis
au-delà.

*Méthode alternative* (C3.3.2 à C3.3.4, C3.4.3), paramètre du code : les termes
i·M/Z sont remplacés par σ = √(σ_b² + 4σ_T²), σ_b = √[(i_i·M_i)² + (i_o·M_o)²]/Z,
avec 0,75·i_i et 0,75·i_o ≥ 1 pour σ₁ et σ₂. Le texte imprime σ_T = M_T/Z ; la
valeur M_T/(2Z) est retenue, seule à redonner la méthode directe pour un tube
droit (i = 1) et conforme à l'usage (ASME B31.3, EN 13480-3). Ce point est une
interprétation à valider par l'utilisateur.


## 3. Choix de l'application

*Module d'élasticité de M_C* : la section C3 ne précise pas le module du calcul
de M_C. **Choix retenu** : celui du logiciel de comparaison (PIPESTRESS) pour le
CODETI antérieur à 2013 — l'étendue M_C est ramenée au module à froid (moments
calculés à chaud multipliés par E_froid/E_chaud) et f_a porte toujours
E_chaud/E_froid. Le résultat est le même que la dilatation soit calculée à chaud
ou à froid. *Alternative non retenue* : le traitement de l'EN 13480-3 (§12.3.4),
où M_C reste au module à chaud ; le critère serait moins sévère d'un facteur
E_froid/E_chaud, soit environ 10 % à 300 °C.

*Torsion de la méthode alternative* : σ_T = M_T/(2Z) au lieu du M_T/Z imprimé
(§ 2) ; interprétation à valider par l'utilisateur.

## 4. Suivi de conformité, paragraphe par paragraphe

États (communs aux fiches des codes) : **conforme** (relu, appliqué tel
quel), **hypothèse** (appliqué avec un choix à connaître), **non traité**
(exigence absente de l'application), **à relire** (texte non vu).

| Paragraphe | Exigence | Application | État |
|---|---|---|---|
| C3.2.1.4 | Calculs de flexibilité en épaisseur nominale | Appliqué | conforme |
| C3.2.4 | f_a = U·(1,25·f_froid + 0,25·f_chaud)·E_chaud/E_froid ; U du tableau C3.2.4.3 | Appliqué ; U mêmes valeurs que le facteur f du RCC-M | conforme |
| C3.2.6.1 | k des coudes ramené à 1 sous 15° d'ouverture, interpolé de 15° à 45° | Appliqué | conforme |
| C3.2.6.2 | 0,75i ≥ 1 ; coefficients valables pour D_m/e_f < 100 | Appliqué ; avertissement au-delà | conforme |
| C3.2.6.3 | e_f : épaisseur à la demi-plage des tolérances, diminuée de la corrosion | Épaisseur nominale, diminuée de la corrosion si l'option du projet est cochée | hypothèse |
| Tableau C3.2.6-1 | Coudes, tés forgés, reconstitués, renforcés ; réductions forgées ; soudures bout à bout ; dérivation réduite | Appliqué (§ 2) | conforme |
| Tableau C3.2.6-1, note 3 | Brides aux extrémités des coudes | — | non traité |
| Tableau C3.2.6-1, note 4 | Correction de pression des coudes | Paramètre du code | conforme (option) |
| C3.3.2 | (C3.3.2) σ₁ = p·D_o/(4e_f) + 0,75i·M_A/Z ≤ f_chaud | Appliqué | conforme (relu) |
| C3.3.3 | (C3.3.3) σ₂ ≤ k·f_chaud, k = 1 ; 1,15 ; 1,2 ; 1,3 ; 1,4 ; 1,5 ; 1,8 | k par niveau du cas sismique | conforme (relu) |
| C3.3.3 | Déplacements d'ancrage sismiques exclus de σ₂ s'ils sont dans (C3.3.5) | Pas de déplacements d'ancrage sismiques | non traité |
| C3.3.4 | (C3.3.4-1) σ₃ = i·M_C/Z ≤ f_a ; (C3.3.4-2) si non satisfaite | (C3.3.4-2) aux points où (C3.3.4-1) ne l'est pas | conforme (relu) |
| C3.3.4 | Prise en compte des charges variables autres que la dilatation : responsabilité du concepteur | Dilatation et déplacements imposés seulement | hypothèse |
| C3.3.4 | Fluage σ₅ (C3.3.4-3) | — | non traité |
| C3.3.5 | Mouvement d'ancrage unique non répété σ₆ ≤ min(3·f_froid ; 2·R_e) | — | non traité |
| C3.3.2 à C3.3.4, C3.4.3 | Méthode alternative, moments dans le plan et hors plan | Paramètre du code ; σ_T = M_T/(2Z) | hypothèse (§ 3) |

## 5. Non repris et paragraphes à relire

Brides aux extrémités des coudes (note 3), coudes à sections, piquages forgés,
extrudés et à selle insérée (lignes 8 à 10, 12, 13 et tableau C3.2.6-2), fluage
σ₅ (C3.3.4-3), mouvement d'ancrage unique non répété σ₆ (C3.3.5), épaisseur
minimale (section C2, hors de la section C3 fournie). Contrainte nominale de
calcul (tableau GA4.6.1-1, lu ; [THEORIE § 4.1](../THEORIE.md)) : option de la
note 1 pour les austénitiques (R_p1,0ᵗ/1,2 et R_mᵗ/3), cas où seule R_mᵗ est
connue, aluminium, cuivre et pièces moulées. Situation d'essai (tableau
GA5.6.1-3, lu) : pas de vérification d'essai avec ce code.

Ce que disent GA4.6.1 et GA4.6.2 (texte lu) :

- **a) Service normal sans fluage** : tableaux GA4.6.1-1 et GA4.6.1-2, règle
  programmée. Le paragraphe ne dit pas quand retenir f₁ ou f₂.
- **b) Service normal avec fluage** : f_F = S_Rhᵗ/C_S, résistance moyenne à la
  rupture par fluage divisée par 1,20 (250 000 h), 1,25 (200 000 h), 1,35
  (150 000 h) ou 1,5 (100 000 h). Non programmé : au-delà de la limite de
  température de l'application, S se saisit.
- **c) Situation exceptionnelle ou essai** : tableaux GA4.6.1-3 et GA5.6.1-4.
  L'application vérifie ces charges par k·f_chaud (C3.3.3).
- **d) Produits moulés** : 15/19 de la valeur de a) ou b). Non programmé : saisir S.
- **Coefficient de soudure z** (GA4.6.2) : il ne s'applique pas aux soudures
  transversales entre deux tubes de même axe. Les équations de la section C3
  reprises ici ne le comportent pas ; il servirait à l'épaisseur minimale.

| À relire | Ce qu'il doit confirmer |
|---|---|
| GA4.4 (catégories de construction), dont le tableau GA4.4-2 | Ce qui conduit à retenir f₁ ou f₂ (f₁ par défaut dans l'application, f₂ au choix) : GA4.6.1, lu, ne le dit pas ; le lien avec la catégorie de construction est une supposition |
| Tableau GA5.6.1-1 | Contrainte nominale des tuyauteries soumises à une réglementation |
| Section C2 | Épaisseur minimale, pour l'ajouter comme pour les autres codes |
