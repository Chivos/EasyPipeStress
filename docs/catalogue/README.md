# Catalogue privé de matériaux — remplir le fichier

Ce document explique comment écrire un fichier de catalogue de matériaux pour
EasyPipeStress. Il s'adresse à une personne comme à une IA locale chargée de
saisir les valeurs **en lisant le texte d'un code ou d'une norme** (RCC-M,
ASME B31.3, EN 13480, CODETI, normes de produits EN 10216, EN 10028…).

Le fichier reste **privé** : il est lu sur votre poste par le navigateur et gardé
dans le stockage local de ce navigateur. Il n'est jamais envoyé ni publié. Ne le
déposez pas dans le dépôt public d'EasyPipeStress : les valeurs des codes et des
normes sont protégées.

Modèle à copier : [modele-catalogue.csv](modele-catalogue.csv).

## 1. Utilisation dans l'application

1. Onglet **Projet**, section **Matériaux**, bouton **Catalogue…**.
2. **Charger des fichiers…** : un ou plusieurs fichiers CSV. Les erreurs sont
   listées avec leur ligne ; un matériau en erreur n'est pas chargé, les autres
   le sont.
3. Filtrer (famille, source, code), choisir une nuance, vérifier ses valeurs,
   puis **Ajouter au projet**. Le matériau est copié dans le projet, où il reste
   modifiable ; sa source est conservée et figure dans la note de calcul.
4. Le catalogue reste dans ce navigateur jusqu'à **Vider**. Recharger un fichier
   corrigé remplace les matériaux de même repère, même source et même édition.
   **Exporter le catalogue** regroupe tout en un seul fichier.

## 2. Format du fichier

- Texte CSV, encodage UTF-8 de préférence (un fichier enregistré par Excel en
  Windows-1252 est aussi lu).
- Séparateur `;` (recommandé), `,` ou tabulation. Avec `;` ou la tabulation, la
  virgule décimale est admise (`15,3`) ; avec `,` comme séparateur, utiliser le
  point (`15.3`).
- Une ligne d'en-tête, puis **une ligne par matériau et par température**.
- Les lignes qui commencent par `#` sont des commentaires, ignorées.
- Les colonnes descriptives (de `designation` à `allongement`, et `note`) se
  remplissent sur la **première ligne** du matériau ; elles peuvent rester vides
  sur les lignes suivantes. Si elles sont répétées, elles doivent être identiques.
- Les lignes d'un même matériau n'ont pas besoin d'être consécutives ni triées.

En-tête exact :

```
repere;designation;famille;source;edition;reference;codes;masse_volumique;poisson;Re_min;Rm_min;allongement;T;E;alpha;S;Sy;Rp1;Rm;note
```

Les colonnes facultatives (§ 3) peuvent manquer : un fichier sans `Re_min`,
`Rm_min`, `allongement`, `Rp1` et `Rm` se lit comme avant.

## 3. Colonnes

| Colonne | Obligatoire | Contenu |
|---|---|---|
| `repere` | oui | Repère court, unique pour une source et une édition : il devient le repère du matériau dans le projet. Exemples : `Z2CND17-12`, `P265GH`, `A106B`. |
| `designation` | non | Désignation complète : nuance, équivalences, forme de produit. |
| `famille` | oui | Une des valeurs du tableau du § 4. |
| `source` | oui | Code ou norme d'où viennent les valeurs : `RCC-M`, `ASME B31.3`, `EN 10216-2`, `CODETI`… Sert de filtre. |
| `edition` | non (recommandé) | Édition et modificatif : `2012 modif. 2015`, `2012`, `2013+A1:2014`. |
| `reference` | non (recommandé) | Tableaux ou pages lus : `Z I 1.2 et Z I 4.0, p. 12-15`. Sert à la traçabilité. |
| `codes` | oui | Codes du projet pour lesquels la colonne `S` est la bonne contrainte admissible : `rccm`, `en13480`, `b313`, `codeti`, séparés par une espace. Voir § 5. |
| `masse_volumique` | oui | kg/m³ (acier ≈ 7 850, inox ≈ 7 900 à 8 000). |
| `poisson` | non | Coefficient de Poisson ; 0,3 si vide. |
| `T` | oui | Température en °C. |
| `E` | oui | Module d'Young à T, en **MPa** (≈ 200 000 pour un acier). |
| `alpha` | oui | Coefficient de dilatation thermique **moyen entre 20 °C et T**, en **10⁻⁶/°C** (≈ 11 à 13 pour un acier au carbone, ≈ 15 à 18 pour un inox austénitique). Voir § 6. |
| `S` | oui, ou vide partout | Contrainte admissible à T, en **MPa**, au sens du code indiqué dans `codes` (§ 5). Laissée vide à **toutes** les températures, elle est calculée par l'application (§ 5 bis). |
| `Sy` | non | Limite d'élasticité Rp0,2 à T, en MPa. Sert au RCC-M (éq. (11) de la situation d'essai, à la température de référence du projet) et au calcul de S. Peut rester vide si S est donnée. |
| `Re_min` | non | Limite d'élasticité minimale spécifiée à l'ambiante (R_e min), en MPa, sur la première ligne du matériau. Pour calculer S (RCC-M, ASME B31.3). Vide : `Sy` de la première ligne. |
| `Rm_min` | non | Résistance à la traction minimale spécifiée à l'ambiante (R_m min), en MPa, sur la première ligne du matériau. Pour calculer S (tous les codes). Vide : `Rm` de la première ligne. |
| `allongement` | non | Allongement à rupture A, en %, sur la première ligne du matériau. Demandé pour calculer S d'un inox austénitique (EN 13480-3, CODETI). |
| `Rp1` | non | Limite d'élasticité Rp1,0 à T, en MPa (inox austénitiques), pour calculer S. |
| `Rm` | non | Résistance à la traction à T, en MPa (S_u du RCC-M). À chaud, demandée pour calculer S avec le RCC-M et l'ASME B31.3 seulement. |
| `note` | non | Remarque libre : conditions d'emploi, interpolations faites, réserves. |

## 4. Familles

| Valeur | Libellé |
|---|---|
| `carbone` | Acier au carbone (P235GH, P265GH, A106 B, A333 6…) |
| `faiblement-allie` | Acier faiblement allié (16Mo3, 13CrMo4-5, A335 P11, P22…) |
| `inox-austenitique` | Inox austénitique (304L, 316L, 321, 347…) |
| `inox-austeno-ferritique` | Inox austéno-ferritique (duplex) |
| `inox-ferritique` | Inox ferritique ou martensitique |
| `nickel` | Alliage de nickel |
| `autre` | Autre |

## 5. La colonne S dépend du code

La colonne `S` n'est pas la même grandeur d'un code à l'autre. Elle doit être
celle des codes indiqués dans `codes`. Ajoutées à un projet, les valeurs vont dans
la fiche de chacun de ces codes ; si le code du projet n'en fait pas partie, sa
contrainte admissible reste à saisir ou à calculer.

| `codes` | Code du projet | Valeur à mettre dans `S` |
|---|---|---|
| `rccm` | RCC-M classe 2 (C 3650) | Contrainte admissible S des classes 2 et 3 donnée par l'annexe Z I de l'édition applicable. |
| `b313` | ASME B31.3 | Contrainte admissible de base S du tableau A-1 (ou A-1M, métrique) de l'édition applicable. |
| `en13480` | EN 13480-3 | Contrainte de calcul f de l'EN 13480-3 § 5.2, calculée à partir des caractéristiques de la norme du produit (Rp0,2/t, Rp1,0/t, Rm) selon les règles de ce paragraphe. |
| `codeti` | CODETI | Contrainte admissible f du CODETI (annexes GA4 ou GA5, selon la nuance et la catégorie de construction). |

Mettre plusieurs codes dans `codes` seulement si le texte montre que la valeur
est la même pour chacun. Sinon, une entrée par code avec le **même repère** et la
`source` de chaque code : ajoutées au projet, elles remplissent les fiches du
même matériau, et l'application prend celle du code du projet.

## 5 bis. Laisser l'application calculer S

Quand le texte lu est une **norme de produit** (EN 10216, EN 10028…), elle donne
des résistances et non S. Laisser alors `S` vide à toutes les températures, et
donner `Rm_min`, `Sy` (Rp0,2) ou `Rp1` (Rp1,0), et `allongement` pour un inox
austénitique. L'application calcule S par la règle du code du projet, sans
arrondi, et la note de calcul cite la formule.

- Codes concernés : `en13480`, `codeti`, `b313` (pour un matériau absent du
  tableau A-1 ; sinon saisir la valeur du tableau) et `rccm` (aciers ferritiques
  et austénitiques, règle Z III 310 ; donner `Sy` et `Rm` à chaque température ;
  pour un matériau des tableaux Z I, saisir la valeur du tableau).
- Températures : jusqu'à 370 °C, 425 °C pour les inox austénitiques et le nickel
  hors RCC-M.
  Au-delà (fluage), S est à saisir.
- Une donnée manquante n'est jamais supposée : S reste absente, et les tubes ne
  sont pas vérifiés.

## 6. Dilatation : coefficient moyen entre 20 °C et T

L'application attend le coefficient **moyen** entre 20 °C et T :
α_moy(T) = ΔL / (L · (T − 20)).

- Le texte donne un coefficient moyen depuis 20 °C : le reprendre tel quel.
- Le texte donne à la fois un coefficient instantané et un coefficient moyen :
  prendre le **moyen**.
- Le texte donne seulement le coefficient instantané α_inst(θ) : intégrer,
  α_moy(T) = (1 / (T − 20)) · ∫ de 20 à T de α_inst(θ) dθ (méthode des trapèzes
  entre les températures du tableau), et l'écrire dans `note`.
- Le texte donne une dilatation totale e en mm/m entre la température de
  référence et T : α_moy = 1 000 · e / (T − T_réf). Si T_réf n'est pas 20 °C
  (21 °C pour l'ASME B31.3, tableau C-1 converti), le dire dans `note`.
- À 20 °C, reprendre la valeur que le texte donne à 20 °C.

## 7. Règles de saisie

1. **Ne recopier que des valeurs lues dans le texte.** Aucune valeur estimée,
   « typique » ou tirée de mémoire. Une valeur facultative absente (`Sy`) reste
   vide ; une valeur obligatoire absente : ne pas créer la ligne de cette
   température.
2. Une ligne par température du tableau des contraintes admissibles. Si le
   module ou la dilatation sont donnés à d'autres températures, les interpoler
   linéairement entre les deux valeurs voisines du texte, et l'écrire dans
   `note`. Ne pas extrapoler au-delà des températures du texte.
3. Ne pas arrondir : garder les chiffres du texte.
4. Convertir les unités :
   - ksi → MPa : × 6,894 757 ;
   - Msi (10⁶ psi) → MPa : × 6 894,757 ;
   - °F → °C : (°F − 32) / 1,8 ;
   - coefficient en 10⁻⁶/°F → 10⁻⁶/°C : × 1,8 ;
   - GPa → MPa : × 1 000 ;
   - coefficient en 10⁻⁵/°C → 10⁻⁶/°C : × 10.
5. Remplir `source`, `edition` et `reference` avec précision (numéro de
   tableau, page) : c'est ce qui permet de relire la saisie.
6. Une nuance qui a des valeurs différentes selon la forme de produit, l'épaisseur
   ou l'état de livraison : un repère par cas (`P265GH-e16`, `P265GH-e40`), avec
   le domaine dans `designation`.
7. Signaler dans `note` toute lecture incertaine (scan peu lisible, renvoi à une
   note du tableau qui limite l'emploi).

## 8. Exemple

```
repere;designation;famille;source;edition;reference;codes;masse_volumique;poisson;Re_min;Rm_min;allongement;T;E;alpha;S;Sy;Rp1;Rm;note
EXEMPLE-304L;Exemple Z2CN18-10 — valeurs indicatives;inox-austenitique;Exemple EasyPipeStress;;bibliothèque par défaut;rccm;7900;0,3;;;;20;197000;15,3;115;172;;;À remplacer
EXEMPLE-304L;;;;;;;;;;;;100;191000;16,0;115;145;;;
EXEMPLE-304L;;;;;;;;;;;;150;187000;16,4;115;131;;;
```

Les valeurs de cet exemple sont indicatives : elles ne viennent d'aucun code.

## 9. Consigne type pour une IA locale

> Lis les tableaux de matériaux du document joint (code ou norme). Pour chaque
> nuance demandée, écris les lignes d'un fichier CSV conforme à
> `docs/catalogue/README.md` d'EasyPipeStress : en-tête exact du § 2, une ligne
> par température, unités et conventions des § 3 à 6, règles du § 7. N'écris que
> des valeurs lues dans le document ; laisse vide une colonne facultative qui n'y
> figure pas. Si le document donne des résistances et pas de contrainte
> admissible, laisse `S` vide partout (§ 5 bis) : ne la calcule pas.
> Remplis `source`, `edition` et `reference` avec le titre, l'édition, les
> numéros de tableaux et les pages. Réponds uniquement par le contenu du fichier
> CSV, puis, séparément, la liste des points incertains.

## 10. Contrôles faits au chargement

L'application refuse un matériau (message avec le numéro de ligne) quand :

- une colonne obligatoire de l'en-tête manque ;
- `T`, `E` ou `alpha` manque ou est illisible sur une ligne ;
- `S` manque à certaines températures seulement, ou partout sans les résistances
  qui permettent de la calculer (`Rm_min` ou `Rm`, et `Sy` ou `Rp1` à chaque
  température) ;
- `famille` ou un code de `codes` n'est pas dans les listes ci-dessus ;
- `source`, `codes` ou `masse_volumique` est vide ;
- une température est en double, ou une valeur est nulle ou négative ;
- une colonne descriptive diffère entre deux lignes du même matériau.

Elle charge le matériau mais avertit quand un ordre de grandeur évoque une erreur
d'unité : E hors de 50 000 à 300 000 MPa, alpha hors de 5 à 30·10⁻⁶/°C, S hors de
10 à 800 MPa, Sy et Rp1 hors de 50 à 1 500 MPa, Rm hors de 100 à 2 000 MPa, masse volumique hors de 2 000 à
10 000 kg/m³.

Relire ensuite chaque nuance dans l'aperçu de la fenêtre avant de l'ajouter au
projet : la saisie reste sous la responsabilité de l'utilisateur.
