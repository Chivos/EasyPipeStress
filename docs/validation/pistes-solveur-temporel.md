# Solveur temporel : cas de comparaison et pistes de recherche

État au 30 novembre 2026. Ce fichier recense ce qui a été comparé à une
référence extérieure pour le solveur temporel (THEORIE § 8), et ce qui reste à
chercher ou à faire. Il est tenu à la main.

## 1. Cas reproduits

Trois cas de validation documentés de Code_Aster, résolus là-bas par
recombinaison modale avec chocs, la méthode de ce solveur. Ils sont rejoués à
chaque `npm test` (`tests/aster.test.mjs`).

| Cas | Document | Système | Référence | Écart obtenu |
|---|---|---|---|---|
| SDND101, lâcher d'un système masse-ressort avec choc | V5.01.101 | 100 kg, ressort 10⁴ N/m, butée 10⁶ N/m, jeu nul, vitesse initiale 1 m/s | Analytique : effort maximal 9950 N, durée du choc 0,03126 s, impulsion 198,0 N·s, second choc à 0,361 s | 0,01 % sur l'effort au pas du document (5·10⁻⁴ s) ; moins de 1 % avec un pas dix fois plus grand, repris en pas fins pendant le choc |
| SDND102, réponse sismique d'un système masse-ressort à jeu | V5.01.102, modélisation A | 25 kg, 98 696 N/m (10 Hz), paroi fixe à 0,5 mm, butée 5,76·10⁷ N/m, amortissement 7 %, accélération de l'ancrage sin(20πt) | Huit déplacements absolus tabulés entre 0,05 et 1 s | 0,8 % du plus grand déplacement au pas de 1 ms, 0,7 % à 0,25 ms |
| SDNL111, impact de deux poutres | V5.02.111 | Barre libre lancée à 1 m/s contre une barre encastrée, acier, 1 m, section 2 cm × 2 cm, 20 modes par barre, butée 5·10⁹ N/m | Analytique (ondes) : déplacement du point de choc, effort E·S·V₀/(2c), durée 4L/c, impulsion 2·m·V₀ | 0,4 % du plus grand déplacement, 0,4 % sur l'impulsion, 0,3 % sur la durée, 3 % sur le palier d'effort |

Précisions utiles à qui reprendrait ces cas :

- **SDND102.** Le document ne dit pas comment le déplacement d'entraînement
  est défini. La seule convention qui redonne les huit valeurs tabulées est :
  x_b = −sin(ωt)/ω² (sans dérive), paroi du côté des x positifs, amortissement
  modal de 7 % (le résumé du document dit « non amortis », la modélisation A
  en met 7 %). Les sept autres combinaisons de signes et de conventions
  essayées s'écartent de plus de 100 %. Une intégration indépendante à pas
  très fin (Runge-Kutta, 2 µs) redonne les valeurs tabulées à 0,5 %.
- **SDNL111.** Les valeurs du document sont arrondies avec L/c = 2·10⁻⁴ s ;
  la célérité réelle donne L/c = 1,975·10⁻⁴ s. Le test compare à la solution
  exacte, et aux valeurs du document dans leurs tolérances pour les quatre
  premiers instants. Au dernier (10⁻³ s), la solution exacte vaut 2,10·10⁻⁴ m
  pour 2·10⁻⁴ m dans le document : notre calcul, sans amortissement de choc,
  suit la solution exacte.
- **Portée.** Ces cas contrôlent le cœur du solveur : intégration, loi de
  contact, pas adaptatif, conditions initiales. Ils ne contrôlent ni la
  génération des accélérogrammes, ni la base réduite d'un modèle de
  tuyauterie (modes et vecteurs de Ritz), ni les efforts dans la tuyauterie.

## 2. Préalable à toute comparaison sur une tuyauterie

Toutes les références extérieures imposent leur excitation : vitesse initiale,
sinus, accélérogramme donné. Le solveur complet ne sait que tirer ses
accélérogrammes d'un spectre. Il faut donc d'abord pouvoir lui **imposer un
signal** (fichier temps, aX, aY, aZ), à la place des jeux tirés du spectre.
Le cœur du solveur l'accepte déjà ; il reste l'entrée dans le modèle et dans
l'interface. C'est le point 1 de QUESTIONS 3 bis.

## 3. Pistes

### 3.1 Convergence modale des chocs sur un modèle de poutres

Rejouer SDNL111 non plus avec la base modale analytique du document, mais
avec un modèle de poutres et la base réduite du solveur (modes sous la
coupure et suites de vecteurs de Ritz aux contacts). C'est le contrôle direct
du point faible connu : la convergence de l'effort de choc quand peu de modes
sont retenus. Demande une barre libre (mode rigide) dans le système
d'éléments finis.

### 3.2 Poutre sur appui élastique à jeu

- M. A. Salmon, « Elastic analysis of beam support impact », 1982
  (CONF-820601). Solutions exactes pour une poutre, appuyée ou encastrée aux
  deux bouts, qui heurte un appui élastique à mi-portée, établies comme
  références pour les supports à jeu des tuyauteries. Valables jusqu'à la
  perte de contact. Seul le résumé a été lu : **se procurer l'article** pour
  les valeurs (effort de contact et moment au point de choc, selon la raideur
  de l'appui).
- Bosten et al., « A beam contact benchmark with analytic solution », ZAMM,
  2023. Non lu. À vérifier : cas statique ou dynamique.

### 3.3 Autres cas de Code_Aster à examiner

Fascicules V5.01 (systèmes discrets) et V5.02 (poutres). Repérés, non lus :
SDND100 (lâcher d'un patin frottant : frottement dynamique, hors du périmètre
actuel), SDND103 (liaison non linéaire en traction-compression), SDND120
(dispositif anti-sismique), SDND124.

### 3.4 Tuyauteries à supports non linéaires sous séisme

Résumés lus seulement. Dans chaque texte intégral, chercher : géométrie
complète, raideurs et jeux des supports, accélérogramme d'entrée, résultats
chiffrés.

- P. Bezler, « Implementation of seismic stops in piping systems »,
  BNL-66292. Ligne de contournement du circuit primaire de Byron 2 équipée de
  supports à jeu ; calcul temporel non linéaire comparé à une méthode de
  linéarisation équivalente.
- D. A. Barta, « Seismic analysis of piping with nonlinear supports », 1980
  (HEDL-SA-1994-FP). Calculs temporels non linéaires de trois tuyauteries sur
  amortisseurs mécaniques, comparés au spectral.
- M. G. Srinivasan, NUREG/CR-5841. Essais sismiques HDR et calculs
  a posteriori ; réponse plastique, hors de notre domaine élastique.

### 3.5 ROHR2

Le site de l'éditeur publie des cas de vérification (« Verification –
General problems », page du problème de Hovgaard). La page n'a pas pu être
lue. À vérifier : existence d'un cas temporel, d'un cas à jeux ou à
décollement sous chargement dynamique, et de cas du module ROHR2stoss.
D'après le résumé de recherche, chaque cas a son dossier dans l'installation
du logiciel.

### 3.6 Logiciel de comparaison

Sa méthode temporelle à contacts (modes réévalués à chaque changement d'état)
permettrait une comparaison sur le collecteur de ce dossier, dont les jeux de
données existent déjà. Demande le préalable du § 2 et les mêmes
accélérogrammes des deux côtés.

### 3.7 Manuels de vérification d'autres logiciels

À chercher : cas de choc ou de jeu avec solution de référence dans les
manuels de vérification des logiciels d'éléments finis généralistes.

## 4. Accès aux sources

| Source | État |
|---|---|
| code-aster.org (V5.01.101, V5.01.102, V5.02.111) | Lus |
| osti.gov (Salmon, Bezler, Barta, Srinivasan) | Résumés lus ; textes intégraux à lire |
| rohr2.com | Non lu |
| orbi.uliege.be (Bosten et al.) | Non lu |

## Sources

- SDND101 : https://code-aster.org/doc/default/fr/man_v/v5/v5.01.101.pdf
- SDND102 : https://code-aster.org/doc/default/fr/man_v/v5/v5.01.102.pdf
- SDNL111 : https://code-aster.org/doc/default/fr/man_v/v5/v5.02.111.pdf
- Salmon : https://www.osti.gov/biblio/5346472
- Bezler : https://www.osti.gov/biblio/11440
- Barta : https://www.osti.gov/biblio/5026013
- Srinivasan : https://www.osti.gov/biblio/5372260
- ROHR2 : https://www.rohr2.com/en/general-test-systems.html
- Bosten et al. : https://orbi.uliege.be/handle/2268/304364
