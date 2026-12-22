# Solveur temporel : cas de comparaison et pistes de recherche

État au 17 décembre 2026. Ce fichier recense ce qui a été comparé à une
référence extérieure pour le solveur temporel (THEORIE § 8), et ce qui reste à
chercher ou à faire. Il est tenu à la main.

## 1. Cas reproduits

### 1.1 Cas de validation de Code_Aster, sur le cœur du solveur

Quatre cas de validation documentés de Code_Aster, résolus là-bas par
recombinaison modale avec chocs, la méthode de ce solveur. Ils sont rejoués à
chaque `npm test` (`tests/aster.test.mjs`).

| Cas | Document | Système | Référence | Écart obtenu |
|---|---|---|---|---|
| SDND101, lâcher d'un système masse-ressort avec choc | V5.01.101 | 100 kg, ressort 10⁴ N/m, butée 10⁶ N/m, jeu nul, vitesse initiale 1 m/s | Analytique : effort maximal 9950 N, durée du choc 0,03126 s, impulsion 198,0 N·s, second choc à 0,361 s | 0,01 % sur l'effort au pas du document (5·10⁻⁴ s) ; moins de 1 % avec un pas dix fois plus grand, repris en pas fins pendant le choc |
| SDND102, réponse sismique d'un système masse-ressort à jeu | V5.01.102, modélisation A | 25 kg, 98 696 N/m (10 Hz), paroi fixe à 0,5 mm, butée 5,76·10⁷ N/m, amortissement 7 %, accélération de l'ancrage sin(20πt) | Huit déplacements absolus tabulés entre 0,05 et 1 s | 0,8 % du plus grand déplacement, au pas de 1 ms comme à 0,25 ms |
| SDND121, masse-ressort avec chocs sous effort imposé | V5.01.121 | 156 kg, ressort 2·10⁶ N/m, butée 10¹⁰ N/m à 1 mm, sans amortissement, effort 3 kN·sin(2π·5t) pendant 4 s | Analytique par morceaux : instants d'entrée et de sortie du premier et du dernier choc (tolérance du document 1,2·10⁻⁵ s), bilan d'énergie (0,1 J) | Au pas du document (4·10⁻⁶ s) : 70 chocs, instants à 3·10⁻⁶ s au plus, écart d'énergie 0,002 J. Au pas de 1 ms : premier choc à 2·10⁻⁶ s, effort du premier choc à 0,4 % |
| SDNL111, impact de deux poutres | V5.02.111 | Barre libre lancée à 1 m/s contre une barre encastrée, acier, 1 m, section 2 cm × 2 cm, 20 modes par barre, butée 5·10⁹ N/m | Analytique (ondes) : déplacement du point de choc, effort E·S·V₀/(2c), durée 4L/c, impulsion 2·m·V₀ | 0,4 % du plus grand déplacement, 0,5 % sur l'impulsion, 0,2 % sur la durée, 0,8 % sur le palier d'effort. Deux des cinq valeurs arrondies du document sont hors de ses tolérances : voir ci-dessous |

Précisions utiles à qui reprendrait ces cas :

- **SDND102.** Le document ne dit pas comment le déplacement d'entraînement
  est défini. La seule convention qui redonne les huit valeurs tabulées est :
  x_b = −sin(ωt)/ω² (sans dérive), paroi du côté des x positifs, amortissement
  modal de 7 % (le résumé du document dit « non amortis », la modélisation A
  en met 7 %). Les sept autres combinaisons de signes et de conventions
  essayées s'écartent de plus de 100 %. Une intégration indépendante à pas
  très fin (Runge-Kutta, 2 µs) redonne les valeurs tabulées à 0,5 %.
- **SDNL111.** Les valeurs du document sont arrondies avec L/c = 2·10⁻⁴ s ;
  la célérité réelle donne L/c = 1,975·10⁻⁴ s. Le test compare donc à la
  solution exacte (1·10⁻⁵ m, soit 5 % du plus grand déplacement, aux cinq
  instants ; écart obtenu : 0,08·10⁻⁵ m au plus). Face aux valeurs arrondies du
  document, les trois premiers instants sont dans ses tolérances et les deux
  derniers en sortent, comme la solution exacte elle-même :

  | Instant | Document et tolérance | Solution exacte | Calcul |
  |---|---|---|---|
  | 2·10⁻⁴ s | −1·10⁻⁴ m (1 %) | −1,000·10⁻⁴ | −1,006·10⁻⁴ |
  | 4·10⁻⁴ s | −2·10⁻⁴ m (3,5 %) | −1,950·10⁻⁴ | −1,950·10⁻⁴ |
  | 6·10⁻⁴ s | −1·10⁻⁴ m (5 %) | −0,950·10⁻⁴ | −0,953·10⁻⁴ |
  | 8·10⁻⁴ s | 0 (1·10⁻⁵ m) | 1,006·10⁻⁵ | 1,002·10⁻⁵ |
  | 1·10⁻³ s | 2·10⁻⁴ m (3,5 %) | 2,101·10⁻⁴ | 2,092·10⁻⁴ |

  Notre calcul est sans amortissement de choc ; le document en met un
  (2·10⁴ N·s/m).
- **SDND121.** L'effort imposé est porté par l'accélération d'ancrage −F/m,
  comme pour SDND102. La suite des chocs est sensible : de 1 ms à 0,1 ms de
  pas, on retrouve les 70 chocs du document, mais l'instant du dernier s'écarte
  de 0,8·10⁻⁴ à 2,2·10⁻⁴ s, sans se réduire avec le pas. C'est le propre d'un oscillateur à chocs entretenu
  (le document lui-même calcule à 4·10⁻⁶ s) ; le test ne contrôle donc, au pas
  courant, que le premier choc. Le document fournit une solution par morceaux,
  non des formules : la première entrée est recalculée par le vol libre
  analytique (2,4867876·10⁻² s, identique).
- **Portée.** Ces cas contrôlent le cœur du solveur : intégration, loi de
  contact, pas adaptatif, conditions initiales. Ils ne contrôlent ni la
  génération des accélérogrammes, ni la base réduite (modes et vecteurs de
  Ritz), ni les efforts dans la tuyauterie. La base réduite est contrôlée par
  les cas du § 1.2.

### 1.2 Références publiées, sur des modèles de poutres

Ces cas passent par les éléments de poutre de l'application et, pour les deux
premiers, par la vraie base réduite du solveur temporel : modes de la poutre
et suites de vecteurs de Ritz au contact (`tests/contact-references.test.mjs`).

| Cas | Source | Référence | Écart obtenu |
|---|---|---|---|
| Poutre encastrée aux deux bouts, vibrant sur son premier mode, qui heurte un appui élastique à mi-portée | Salmon, Verma et Youtsos, J. Pressure Vessel Technology 107, 1985 | Solution exacte : effort maximal F = 1,761·v₀·k^0,33, moment au point de choc M/v₀ = 1,088 (k = 10⁴) et 1,29 (k = 10⁶) | k = 10⁴ : 0,1 % sur l'effort et 0,5 % sur le moment, avec tous les modes comme avec 3 modes et 8 vecteurs de Ritz. k = 10⁶ : voir ci-dessous |
| Console de 20 in à butées à jeu en bout, sous accélération du sol | Problème d'essai de la méthode des pseudo-forces (Molnar, Vashi et Gay 1976 ; BNL-NUREG-27834), repris dans Bezler, Simos et Wang, BNL-66292, fig. 22 à 24 | Déplacements des nœuds 21 et 10 dans le temps, relevés sur la figure 24 | Dans la précision de lecture de la figure (0,05·10⁻⁵ in) : premier creux, tenue du bout sur la butée, passage par zéro à 13,8 ms pour 14 ms, butée opposée ; un mode et des vecteurs de Ritz donnent le même résultat que tous les modes |
| Console plaquée sur un support rigide par son poids (statique) | Bosten et al., ZAMM 103, 2023 | Solution exacte d'Euler-Bernoulli : longueur libre (72·g·EI/p)^¼, effort tranchant 2·p·d/3 et moment √(2·p·g·EI) à l'encastrement | 0,01 % sur l'effort tranchant et le moment ; premier contact à un pas de butée près ; 120 butées à jeu résolues par le solveur statique non linéaire |

Précisions :

- **Salmon, k = 10⁶ (appui très raide).** Avec tous les modes du maillage,
  l'effort vaut 687 pour 673 d'après la loi de l'article (2 %, la figure de
  l'article donnant environ 680) et le moment 1,283 pour 1,29. Avec trois modes
  et la règle du solveur (vecteurs couvrant six fois la fréquence de contact,
  THEORIE § 8.2), la base réduite redonne les mêmes valeurs. Une suite limitée à
  12 vecteurs, comme avant décembre 2026, surestimait le moment de 15 %.
  Raideurs intermédiaires (10⁴ à 10⁵) : effort à 0,5 % et moment à 1 % du calcul
  avec tous les modes. Pour situer : k = 10⁶
  représente vingt fois la raideur de contact d'un support rigide
  (1,75·10⁶ N/mm) sur un DN150 de 4 m ; ce support correspond à k ≈ 5·10⁴.
- **Salmon, constat commun avec l'article.** Avec peu de modes et sans
  vecteur de Ritz, l'effort de choc n'est pas convergé : plus de 20 % d'écart
  avec deux modes à k = 10⁴, avec dix modes à k = 10⁶.
- **Console à butées.** La référence est une courbe, pas un tableau : la
  comparaison est limitée par la lecture de la figure. Le maximum final du
  bout sort à 0,69·10⁻⁵ in à 15,1 ms, pour environ 0,62·10⁻⁵ in à 15,5 ms sur
  la figure.
- **Bosten.** Cas statique : il contrôle le solveur non linéaire (recherche
  de l'état de nombreux contacts), pas le solveur temporel. Seule la solution
  d'Euler-Bernoulli est reprise ; l'article traite aussi la poutre de
  Timoshenko, où la réaction de contact est répartie.

## 2. Préalable à toute comparaison sur une tuyauterie

Toutes les références extérieures imposent leur excitation : vitesse initiale,
sinus, accélérogramme donné. **Fait pour les accélérogrammes** : le cas
sismique accepte des signaux importés (fichiers texte ou CSV, temps, aX, aY,
aZ, un ou plusieurs jeux), contrôlés par rapport aux spectres du cas, et les
signaux générés s'exportent au même format (THEORIE § 8.1.9). Une comparaison
avec un autre logiciel sur les mêmes signaux est donc possible (QUESTIONS
§ 3 quater, point 1). Reste à faire pour les autres références : une
excitation par forces imposées aux nœuds ou par vitesse initiale (§ 3.2).

## 3. Pistes

### 3.1 Convergence modale des chocs sur un modèle de poutres

Fait en flexion par le cas de Salmon (§ 1.2), qui a montré la limite de la
base réduite pour le moment au point de choc quand l'appui est très raide.
Restent à faire : chercher une suite de vecteurs qui converge mieux pour ce
moment (par exemple en ajoutant les modes de la poutre avec l'appui en
place), et rejouer SDNL111 (choc axial) avec un modèle de poutres, ce qui
demande une barre libre (mode rigide) dans le système d'éléments finis.

### 3.2 Coude de Hovgaard à trois ressorts à jeu

Second problème d'essai de la méthode des pseudo-forces, décrit dans
BNL-66292 (§ 5, fig. 16 à 21, tableau 9) : coude à trois dimensions entre
deux ancrages (nœuds 1 et 12), trois ressorts à jeu aux nœuds 4, 6 et 10
(0,250 in et 2,0·10⁶ lb/in ; 0,125 in et 3,0·10⁶ lb/in ; 0,062 in et
1,5·10⁶ lb/in), chacun dans une direction, trois forces appliquées en ces
nœuds (rampes jusqu'à 2223,6 puis 3057,5 kN ; 889,4 kN ; échelon de
1334,2 kN ; durée 0,5 s). Références : efforts des ressorts dans le temps
(courbes) et efforts aux ancrages (tableau 9). D'après le rapport, trois
organismes ont obtenu des résultats quasi identiques.

Non rejouable avec ce seul rapport. Il manque : la géométrie et la section du
coude, les masses, l'amortissement, la direction de chaque ressort et de
chaque force, l'affectation des trois forces aux trois nœuds, la durée de la
rampe de la deuxième force. **À se procurer** : Molnar, Vashi et Gay,
« Application of normal mode theory and pseudo force methods to solve
problems with nonlinearities », J. Pressure Vessel Technology, mai 1976,
p. 151-156 ; Bezler, Prachuktam et Hartzman, « Nonlinear dynamic analysis of
piping system using the pseudo force method », BNL-NUREG-27834, janvier 1980.
Ce serait le premier cas de tuyauterie à jeux à référence chiffrée. Les
forces étant appliquées aux nœuds, il demande aussi une excitation imposée
(§ 2).

### 3.3 Autres cas de Code_Aster à examiner

Fascicules V5.01 et V6.08 (systèmes discrets), V5.02 et V6.02 (poutres). À garder :
SDND100 et SDND106 (patin frottant, frottement de Coulomb en dynamique,
solutions analytiques : utiles seulement si le frottement sous séisme était
pris en compte, ce qui n'est pas le choix actuel), SDND103 (liaison non
linéaire en traction-compression, non lu), SDND120 (dispositif anti-sismique,
absent de l'application).
Examinés et écartés (décembre 2026) : SDNL113 (lyre des essais ELSA sous
séisme : non-linéarité par plasticité des coudes), SDNL112 (tube de générateur
de vapeur à support à jeu : excitation fluide-élastique, référence de
non-régression), SSNL117 et SSNL132 (élastoplasticité), SSND118 (efforts en
non-régression), SDND105 et SDND124 (flambage d'obstacle, ressort
écrouissable). SSND116 (jeu et frottement en statique) est repris dans
`tests/friction.test.mjs`.

### 3.4 Tuyauteries à supports non linéaires sous séisme

- P. Bezler, N. Simos, Y. K. Wang, « Implementation of seismic stops in
  piping systems », BNL-66292. **Lu.** Ligne de contournement du circuit
  primaire de Byron 2 : 294 nœuds, 379 éléments, huit supports à jeu, calcul
  temporel non linéaire comparé à une méthode de linéarisation équivalente.
  Non rejouable : le modèle n'est décrit que par un tableau de synthèse et
  les accélérogrammes ne sont donnés qu'en courbes. À retenir : les efforts
  sur supports du calcul temporel y dépassaient l'autre méthode d'un facteur
  1,5 à 10, et le rapport conclut qu'ils n'étaient pas fiables, le pas de
  temps (0,5 ms) étant trop grand — diviser le pas par 250 divisait l'effort
  par 100. C'est le défaut que le pas fin pendant les chocs corrige ici
  (THEORIE § 8.3). Le rapport contient aussi les deux problèmes d'essai des
  § 1.2 et 3.2.
- D. A. Barta, « Seismic analysis of piping with nonlinear supports », 1980
  (HEDL-SA-1994-FP). Résumé lu seulement : calculs temporels non linéaires de
  trois tuyauteries sur amortisseurs mécaniques, comparés au spectral.
- M. G. Srinivasan, NUREG/CR-5841. Résumé lu seulement : essais sismiques HDR
  et calculs a posteriori ; réponse plastique, hors de notre domaine
  élastique.

### 3.5 ROHR2

Manuel de vérification (révision 1.7, mai 2023, 151 pages) **lu** : il ne
contient aucun cas temporel et aucun cas à jeux en dynamique. Ses chapitres :
résistance des matériaux (traction, flexion, poids propre, problèmes
hyperstatiques), système conforme au code, décollement d'un appui en statique
et inversion de moment (exemples de l'annexe S de l'ASME B31.3), dilatation
et charges réparties, puis réponse spectrale (problème de Hovgaard, problèmes
de NUREG/CR-1677 volumes 1 et 2). Le seul cas à support non linéaire est le
décollement statique, déjà rejoué par l'application. Rien à en tirer pour le
solveur temporel ; les problèmes du volume 2 (mouvements d'appuis
indépendants) relèvent du point 3 de QUESTIONS.

### 3.6 Logiciel de comparaison

Sa méthode temporelle à contacts (modes réévalués à chaque changement d'état)
est ADAMOS (carte `PACC`). **Comparaison faite** sur le cas « NL-ADAMOS », une
ligne plus simple que le collecteur, qui isole les butées à jeu puis les appuis
simples ([comparaison-adamos.md](comparaison-adamos.md)). `emulation-adamos.mjs`
reproduit la méthode avec les masses et raideurs de l'application. La
comparaison a fait changer la règle d'amortissement de l'application, qui
retrouve maintenant PIPESTRESS à 0,8 % près en médiane (THEORIE § 8.3). Le
collecteur pourra suivre.

### 3.7 Manuels de vérification d'autres logiciels

À chercher : cas de choc ou de jeu avec solution de référence dans les
manuels de vérification des logiciels d'éléments finis généralistes.

### 3.8 Accélérogrammes

Critères et méthode comparés à l'USNRC SRP 3.7.1 révision 4, à Levy et Wilkinson
(1976) et à Nie, Xu et Braverman (2015) : THEORIE § 8.1 et 8.7. Faits et
restant à faire :

- Contrôle de densité spectrale de puissance (SRP 3.7.1 annexe B) : fait
  (THEORIE § 8.1), sur la moyenne des jeux (option 2) ; tenu sur les exemples
  sauf la ligne BM3 (spectre de plancher non suivable : relève de l'import d'un
  accélérogramme). Les ondelettes (fait, point suivant) ne l'améliorent pas
  signal par signal : elles resserrent le spectre de réponse, pas la densité
  (ajustées sur une bande admise de 1,04 à 1,2 fois la cible, pour ne pas la
  dégrader).
  Pour la tenir signal par signal (calcul à un seul jeu) : phase forte
  allongée (estimation moins dispersée, intégration plus longue), ou
  ondelettes visant aussi la densité (ajout d'énergie dans les bandes en
  creux de la phase forte).
- Le générateur n'a été comparé à aucun autre (SIMQKE, GENE_ACCE_SEISME de
  Code_Aster, voir § 3.9). Une comparaison signal à signal n'aurait pas de sens
  (phases tirées au hasard) ; on peut comparer les critères et les
  statistiques d'une série de tirages.
- Ajustement plus fin par ondelettes : fait (THEORIE § 8.1.3, `fem/wavelet.js`,
  méthode de Lilhanand et Tseng, Abrahamson, Al Atik et Abrahamson). Le spectre
  des signaux est resserré sur la cible de la bande utile au début de la zone
  rigide. Restent : les spectres non suivables (dépassement signalé), et le
  coût (génération environ 1,3 fois plus longue, en tâche de fond ; efforts
  temporels +1,5 à +6 % en médiane).
- Dérive du déplacement : la vitesse et le déplacement finaux sont de nouveau
  nuls (la correction de ligne de base est refaite après l'écrêtage, qui la
  défaisait : jusqu'à plusieurs mètres de déplacement final sur certains
  exemples avant décembre 2026, sans effet sur le calcul). En cours de signal :
  filtrage passe-haut ou correction de ligne de base d'ordre plus élevé.
- Spectre que les signaux ne peuvent pas suivre : fait, avertissement dès la
  saisie (solveur temporel), d'après les jeux préparés en fond (dépassement de
  plus de 30 % sur la bande utile : spectre moyen des jeux à partir de 4 jeux,
  pire signal en dessous). Un critère a priori sur la forme du spectre a été
  écarté : le repère de Levy et Wilkinson (accélération à période nulle
  inférieure au quart du maximum) signalait aussi des spectres que les signaux
  suivent (NUREG/CR-1677 problèmes 1 et 2, rapport 8,2 ; ligne DN100 en X,
  5,3), et le rapport ne sépare pas ces spectres des spectres non suivables
  (Hovgaard 10, BM3 13,8).
- Lire le maximum de l'oscillateur entre les pas de temps (0,5 % aujourd'hui).
- Import d'accélérogrammes et export des signaux générés : faits (§ 2,
  THEORIE § 8.1.9). Reste : joindre à l'export la fiche de contrôle (rapports
  au spectre, phase forte, corrélation).

**Écarts restants avec le SRP 3.7.1 rév. 4 et les références** (relevés en
décembre 2026 ; tableau de comparaison dans THEORIE § 8.1) :

| Écart | Aujourd'hui | Amélioration à faire |
|---|---|---|
| Densité spectrale de puissance (SRP, annexe B) | contrôlée (0,3 à 24 Hz) sur la moyenne des jeux, visée signal par signal par le générateur, signalée si elle n'est pas tenue | la tenir signal par signal, et pour les spectres non suivables (premier point ci-dessus) |
| Nombre de jeux (SRP, option 2) | fait : 5 par défaut, avertissement sous 4 (linéaire) ou 5 (contacts) | — |
| Amortissement de l'ajustement (SRP, approche 2 : 5 %) | fait : champ « Spectres saisis donnés à un autre amortissement » ; signaux ajustés et contrôlés à cette valeur, modes à l'amortissement du cas | — |
| Dépassement de 30 % au plus (SRP, approche 2, d) | fait pour les spectres suivables : ajustement par ondelettes (dépassement de 1,1 à 1,3 sur les exemples) ; avertissement si le spectre ne peut pas être suivi | — |
| Borne haute de la comparaison (SRP : 50 Hz ou Nyquist) | fait : signaux ajustés et contrôlés jusqu'à 50 Hz (ou la coupure si elle est plus haute), pas d'intégration inchangé | — |
| Pas de dérive du déplacement (SRP) | vitesse et déplacement nuls à la fin (correction refaite après l'écrêtage et les ondelettes), dérive possible en cours de signal ; vitesse et déplacement maximaux affichés | filtre passe-haut (§ 3.9, point 1) |
| Richesse en fréquences (Levy et Wilkinson : espacement relatif < 2ξ) | harmoniques espacées de 0,04 Hz : critère tenu au-dessus de 0,4 Hz à 5 %, 1 Hz à 2 %, 2 Hz à 1 % | allonger la transformée (zéros ajoutés) pour serrer l'espacement à faible amortissement, sans allonger le signal |
| Bande utile (début déduit du spectre) | règle propre à l'application (facteur 1/3, pente 2), calée sur les spectres des exemples | la valider sur d'autres formes de spectres (EN 1998-1, NUREG/CR-6728, spectres de plancher à pics étroits) |
| Spectre non suivable (Levy et Wilkinson) | fait : avertissement dès la saisie, d'après les jeux préparés en fond, et de nouveau au calcul | — |
| Signaux fournis (enregistrements, signaux de plancher du génie civil) | fait : import de fichiers texte ou CSV (un ou plusieurs jeux par fichier), contrôlés comme les signaux générés ; export des signaux générés au même format | lecture directe des formats d'enregistrements (PEER AT2…) ; signaux différents par ancrage |
| Spectre moyen des jeux (SRP, option 2 : critères (c) et (d) sur la moyenne) | fait : affiché ; jugé (avertissements) à partir de 4 jeux | — |
| Phase forte, V/A, AD/V² (SRP ; RG 1.208, annexe D) | fait : calculés et affichés ; phase forte < 6 s, durée < 20 s, Nyquist < 50 Hz signalés | comparer V/A et AD/V² à des valeurs caractéristiques saisies pour le site |

### 3.9 À intégrer : générateur GENE_ACCE_SEISME de Code_Aster

Sources lues : documentation de référence R4.05.05 « Génération de signaux
sismiques » et notice d'utilisation U4.36.04 « Opérateur GENE_ACCE_SEISME »
(code-aster.org). Ce qui suit les compare au générateur de l'application et dit
quoi en reprendre.

**Ce que fait Code_Aster.** Le séisme est une réalisation d'un processus
gaussien, décrit par sa densité spectrale de puissance (DSP), multiplié par une
fonction de modulation de l'amplitude. Trois manières d'obtenir des signaux
compatibles avec un spectre de réponse cible :

- `SPEC_UNIQUE` : chaque signal est ajusté pour son compte, par itérations sur
  son contenu spectral, A ← A·S_cible/S_signal (R4.05.05 éq. 24) ;
- `SPEC_MEDIANE` / `SPEC_MOYENNE` : c'est le spectre médian (ou moyen) du jeu de
  signaux qui est ajusté, avec le même facteur de correction pour tous. Les
  signaux restent indépendants, et chacun garde la dispersion d'un séisme réel ;
- `SPEC_FRACTILE` : on donne le spectre médian et le spectre à un écart-type
  (fractile 84 %) ; les signaux reproduisent la dispersion d'un enregistrement à
  l'autre (loi lognormale des accélérations spectrales, corrélation entre
  fréquences de Baker). Pour les études « best-estimate », sans itération.

Points de méthode :

- **DSP de départ compatible avec le spectre** (formule de Vanmarcke, éq. 21,
  par le facteur de pic du premier passage), améliorée par les formules de Rice
  (éq. 23), avant toute itération sur les signaux. Puis DSP rationnelle (une
  généralisation de Kanai-Tajimi, éq. 25) recalée par la méthode du simplexe,
  avec un filtre de Clough-Penzien qui supprime les très basses fréquences.
- **Modulation** : fonction Gamma ou de Jennings-Housner, dont les paramètres
  sont calés pour que la phase forte moyenne (5 à 95 % de l'intensité d'Arias)
  ait la durée demandée (`DUREE_PHASE_FORTE`) ; ou modulation constante.
- **Contenu fréquentiel évolutif** (`FREQ_PENTE`) : la fréquence centrale décroît
  pendant la phase forte, comme dans les enregistrements réels. R4.05.05 le
  recommande pour les structures non linéaires, dont les fréquences baissent
  aussi pendant le séisme.
- **Filtres** : passe-haut sur l'accélération (`FREQ_FILTRE`, 0,05 Hz conseillé)
  contre la dérive du déplacement ; passe-bas au-delà de la fréquence de l'accélération
  à période nulle (`FREQ_FILTRE_ZPA`), pour qu'un spectre recalculé à un
  amortissement plus faible que celui de l'ajustement garde la bonne asymptote.
- **Choix du signal parmi les itérations** : erreur pondérée sur trois critères,
  écart maximal sur la bande, écart sur l'accélération à période nulle, écart
  quadratique moyen (`ERRE_MAX`, `ERRE_ZPA`, `ERRE_RMS`), avec alarme si l'un
  dépasse le seuil donné.
- **Plusieurs composantes** : deux horizontales de corrélation imposée
  (`COEF_CORR`, nulle possible) et une verticale indépendante, au rapport
  vertical/horizontal donné (`RATIO_HV`).
- **Champ variable dans l'espace** : fonctions de cohérence de Mita-Luco ou
  d'Abrahamson entre les nœuds d'appui (`MATR_COHE`) et déphasage par passage
  d'onde (`PHASE`) : signaux différents d'un ancrage à l'autre.
- Spectre de réponse par calcul harmonique (FFT, `HARMO`, par défaut) ou par la
  méthode de Nigam-Jennings (`NIGAM`, celle de l'application).

**Comparaison avec l'application.**

| Point | Application | GENE_ACCE_SEISME |
|---|---|---|
| Ajustement | chaque signal (≈ `SPEC_UNIQUE`) | chaque signal, ou le jeu en médiane / moyenne, ou médiane + fractile 84 % |
| Départ des itérations | amplitudes proportionnelles au spectre cible | DSP de Vanmarcke, puis Rice |
| Modulation | fixe : montée en t² sur 2 s, palier 10 s, décroissance | Gamma ou Jennings-Housner calées sur la phase forte demandée, ou constante |
| Contenu fréquentiel | stationnaire | stationnaire ou évolutif |
| Dérive | correction linéaire de ligne de base (vitesse et déplacement finaux nuls) | filtre passe-haut, plus filtre de Clough-Penzien sur la DSP |
| Choix de l'itération | plus près du spectre en moyenne, sous un dépassement de 30 % | erreur pondérée maximum / ZPA / RMS |
| Composantes | 3 indépendantes (corrélation ≤ 0,16) | horizontales de corrélation donnée, verticale indépendante |
| Variabilité spatiale | non (même mouvement à tous les appuis) | cohérence et passage d'onde |
| Spectre de réponse | Nigam-Jennings exact | FFT harmonique ou Nigam-Jennings |

**À reprendre, par ordre d'intérêt.**

1. *Filtre passe-haut* de l'accélération (0,05 Hz) en plus de la correction de
   ligne de base : supprime la dérive du déplacement en cours de signal (limite
   notée en THEORIE § 8.7). Petit travail. Vérifier ensuite que les critères
   d'enveloppe restent tenus aux basses fréquences.
2. *DSP de départ de Vanmarcke* : partir d'une DSP compatible plutôt que du
   spectre lui-même. Moins d'itérations, et la même DSP sert de cible au
   contrôle de densité spectrale du SRP 3.7.1 (§ 3.8). C'est la brique commune
   aux deux pistes.
3. *Ajustement du jeu en médiane ou en moyenne* (`SPEC_MOYENNE`) : c'est
   l'option 2 du SRP 3.7.1 (critères tenus par la moyenne du jeu). Les
   signaux, moins retouchés un à un, gardent une variabilité réaliste ; avec
   7 jeux et plus, la règle de la moyenne des réponses devient cohérente avec
   l'ajustement. À proposer en option, l'ajustement par signal restant la
   valeur par défaut, plus sévère.
4. *Modulation calée sur la phase forte* (Gamma ou Jennings-Housner), avec la
   durée de phase forte en donnée facultative du cas sismique.
5. *Choix de l'itération sur trois critères* (maximum, ZPA, RMS) : compléter le
   critère actuel par l'écart à l'accélération à période nulle et l'écart
   quadratique moyen, affichés avec les résultats.
6. *Contenu fréquentiel évolutif* (`FREQ_PENTE`) pour le solveur temporel à
   contacts : à évaluer sur un cas où l'ouverture des contacts fait baisser les
   fréquences de la tuyauterie.
7. *Signaux différents d'un ancrage à l'autre* (cohérence, passage d'onde) :
   lié aux mouvements différentiels d'ancrages, non traités aujourd'hui. Gros
   travail ; à garder pour plus tard.
8. *Médiane + fractile 84 %* (`SPEC_FRACTILE`) : utile en étude probabiliste,
   hors du cadre des codes de dimensionnement. Non prioritaire.

**Comparaison chiffrée possible.** Comme pour le SRP (§ 3.8), une comparaison
signal à signal n'a pas de sens. On peut comparer, sur une série de tirages et
un même spectre : rapports spectre obtenu / demandé (minimum, moyenne,
maximum), accélération maximale, durée de phase forte, dérive du déplacement.
Les cas-tests de Code_Aster qui exercent GENE_ACCE_SEISME restent à identifier
dans le manuel de validation, et Code_Aster n'est pas installé dans
l'environnement de calcul.

## 4. Accès aux sources

| Source | État |
|---|---|
| code-aster.org (V5.01.101, V5.01.102, V5.02.111) | Lus |
| Salmon, Verma et Youtsos 1985 | Lu (article fourni) ; cas reproduit |
| Bezler, Simos et Wang, BNL-66292 | Lu (rapport fourni) ; un cas reproduit, un cas à compléter |
| Bosten et al. 2023 | Lu (article fourni) ; cas statique reproduit |
| Manuel de vérification ROHR2, rév. 1.7 | Lu (manuel fourni) ; aucun cas temporel |
| Molnar, Vashi et Gay 1976 ; BNL-NUREG-27834 | À se procurer |
| osti.gov (Barta, Srinivasan) | Résumés lus seulement |

## Sources

- SDND101 : https://code-aster.org/doc/default/fr/man_v/v5/v5.01.101.pdf
- SDND102 : https://code-aster.org/doc/default/fr/man_v/v5/v5.01.102.pdf
- SDND121 : https://code-aster.org/doc/default/fr/man_v/v5/v5.01.121.pdf
- SDNL111 : https://code-aster.org/doc/default/fr/man_v/v5/v5.02.111.pdf
- SSND116 : https://code-aster.org/doc/default/fr/man_v/v6/v6.08.116.pdf
- Salmon (communication de 1982, résumé) : https://www.osti.gov/biblio/5346472
- Salmon, Verma et Youtsos, J. Pressure Vessel Technology 107, février 1985, p. 64-67
- Bezler, Simos et Wang, BNL-66292 : https://www.osti.gov/biblio/11440
- Barta : https://www.osti.gov/biblio/5026013
- Srinivasan : https://www.osti.gov/biblio/5372260
- ROHR2, Verification Manual, rév. 1.7, SIGMA Ingenieurgesellschaft, mai 2023
- Bosten, Denoël, Cosimo, Linn et Brüls, ZAMM 103, 2023, e202200151, https://doi.org/10.1002/zamm.202200151
- GENE_ACCE_SEISME, référence : R4.05.05 « Génération de signaux sismiques », https://code-aster.org/doc/default/fr/man_r/r4/r4.05.05.pdf
- GENE_ACCE_SEISME, utilisation : U4.36.04 « Opérateur GENE_ACCE_SEISME », https://code-aster.org/doc/default/fr/man_u/u4/u4.36.04.pdf
