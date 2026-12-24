# Questions

Ce qui reste à trancher, à vérifier ou à faire, et les choix déjà faits qui
pourraient être revus. Les limites techniques de l'application sont décrites
dans [THEORIE.md](THEORIE.md) (§ 6, et § 8.7 pour le solveur temporel) ; le
détail des pistes du solveur temporel est dans
[validation/pistes-solveur-temporel.md](validation/pistes-solveur-temporel.md).

Trois catégories :

- **A. En cours** : décision attendue (**à décider**), comparaison à faire
  (**à vérifier**), texte de code à contrôler (**texte manquant**) ou travail
  ouvert (**évolution**, **en cours**) ;
- **B. Choix faits, révisables** : un choix est appliqué, avec ses raisons et
  l'alternative ; il peut être revu ;
- **C. Résolus** : réglés par le texte du code ou par une vérification.

Les numéros des points ne changent pas quand un point change de catégorie :
les autres documents y renvoient (« QUESTIONS § 3 bis »). Un point qui a à la
fois des choix faits et des questions ouvertes apparaît dans les deux
catégories, sous le même numéro.

| Point | Sujet | Catégorie |
|---|---|---|
| 1 | Fréquence f_ZPA de la réponse rigide | A – à décider |
| 1 bis | Mode retenu au-delà de la coupure | B |
| 2 | Module d'élasticité du modal et du séisme | B |
| 3 | Mouvements sismiques différentiels d'ancrages | A – évolution, mise de côté |
| 3 bis | Solveur temporel | A (points ouverts) et B (choix faits) |
| 3 ter | Cumul CQC et masse manquante : écart avec PIPESTRESS | C |
| 3 quater | Comparaisons à faire avec PIPESTRESS | A – à vérifier |
| 4 | CODETI : module de l'étendue M_C | B |
| 5 | CODETI : torsion de la méthode alternative | B |
| 5 bis | RCC-M : édition 2012, modificatif 2015 | A – en cours |
| 6 | RCC-M : renfort des tés de fabrication | C |
| 7 | RCC-M : réductions | C |
| 7 bis | Réductions : angle non saisi (B) ; soudures bout à bout (A) | A – à décider et B |
| 8 | RCC-M : type « piquage » | C |
| 8 bis | Piquage : minimum de la dérivation, autres codes | B |
| 9 | ASME B31.3 : facteur f et contrainte occasionnelle | A – à décider |
| 10 | Admissibles par code | A (textes à fournir) et B (choix faits) |
| 11 | Vérifications non reprises | A – évolution |
| 12 | Supports non linéaires | B |
| 12 bis | Poids en configuration de service : équations concernées | A – à décider |
| 12 ter | Support à ressort en butée sous séisme | B |
| 13 | Cas de la littérature à ajouter | A – évolution |
| 13 bis | Inertie de rotation des masses | A – à décider |
| 13 ter | Poids de la dérivation à l'intérieur du collecteur | B |
| 14 | Interface en anglais | C |
| 15 | Affichage des jeux sur la déformée amplifiée | B |
| 16 | Contrôle d'équilibre : seuil d'avertissement | B |
| 17 | Extrémités de coude : torsion et flexion hors plan | C |

# A. En cours

## Calcul sismique

### 1. Fréquence f_ZPA de la réponse rigide (Gupta) — à décider

- **Aujourd'hui** : f_ZPA de la formule f₂ = (f₁ + 2·f_ZPA)/3 est prise égale à
  la fréquence de coupure saisie.
- **Question** : la lire sur le spectre (fréquence où il rejoint l'accélération
  à période nulle), ou la faire saisir séparément de la coupure ?
- **Enjeu** : écart mesuré d'au plus 1,3 % sur l'exemple DN100. Un
  avertissement signale déjà une coupure placée dans la zone amplifiée du
  spectre.

### 3. Mouvements sismiques différentiels d'ancrages — évolution, mise de côté

Non traités (pas de déplacements imposés sismiques, pas de spectres multiples).
Mis de côté par l'utilisateur (décembre 2026) : à reprendre sur demande.

### 3 bis. Solveur temporel : points ouverts — à décider, à vérifier, évolution

Solveur réalisé (expérimental, au choix dans l'onglet Projet, THEORIE § 8) ;
les choix faits sont au § 3 bis de la partie B.

1. **Validation externe** — à vérifier. Le cœur du solveur est comparé à quatre
   cas documentés de Code_Aster (masse-ressort avec choc, masse-ressort à jeu
   sous accélération d'appui, chocs répétés sous excitation sinusoïdale,
   impact de deux poutres), et la base réduite à
   deux références publiées sur des poutres (choc sur appui élastique de
   Salmon, console à butées de la méthode des pseudo-forces). Sur une
   tuyauterie, comparaison faite avec la méthode ADAMOS de PIPESTRESS, sur les
   mêmes accélérations (§ 3 quater, point 1) : 0,2 % d'écart médian sans
   contact, 0,8 % avec butées à jeu ou appuis qui décollent. Reste à comparer
   une ligne plus complexe (le collecteur). Cas reproduits et pistes :
   `docs/validation/pistes-solveur-temporel.md`.
2. **États de départ** — à décider. Le séisme part de chaque état statique
   (froid, service) et l'enveloppe est gardée. Ne partir que de l'état de
   service diviserait le temps de calcul par deux.
3. **Raideur de contact des supports rigides** — à décider : 1,75·10⁶ N/mm
   sous séisme (THEORIE § 8.2). L'effort de choc en dépend directement. À
   confirmer, ou à remplacer par une valeur saisie dans le projet.
4. **Variation de l'effort de dilatation sous séisme** — à décider. Quand un
   jeu fermé par la dilatation se rouvre pendant le séisme, la variation
   d'effort qui en résulte est comptée dans la réponse sismique, donc dans
   l'éq. (10) : c'est majorant. La séparer demanderait de garder les signes.
5. **Énergie perdue à l'impact** — évolution : seulement celle que retire
   l'amortissement du cas, appliqué aux modes contact fermé. Un coefficient de restitution réduirait les efforts de choc ;
   c'est un choix de modélisation à faire en connaissance de cause.
6. **Accélérogrammes : sujets à traiter** — évolution (détail, état et
   méthode de chaque point : `docs/validation/pistes-solveur-temporel.md`,
   § 3.8 et 3.9) :
   - **densité spectrale tenue signal par signal** (calcul à un seul jeu) :
     les ondelettes ne l'améliorent pas ; elle est tenue sur la moyenne des
     jeux ;
   - **lecture directe des formats d'enregistrements** (PEER AT2 et autres),
     une direction par fichier ;
   - **valeurs caractéristiques V/A et AD/V² du site** à saisir, pour juger
     ces rapports au lieu de seulement les afficher ;
   - **filtre passe-haut** contre la dérive du déplacement en cours de signal ;
   - **richesse en fréquences** à faible amortissement (critère de Levy :
     harmoniques assez serrées au-dessous de 1 à 2 Hz pour ξ de 1 à 2 %) ;
   - **règle de la bande utile** (facteur 1/3, pente plus raide que f²) à
     valider sur d'autres formes de spectres ;
   - reprises possibles de **GENE_ACCE_SEISME** (Code_Aster) : densité de
     départ par la formule de Vanmarcke, modulation calée sur la durée de phase
     forte, contenu en fréquence évolutif, choix de l'itération sur trois
     critères, signaux différents par ancrage.
7. **Efforts de haute fréquence propagés par un choc** — évolution : avec la
   base réduite, les efforts normaux et tranchants secondaires gardent un écart
   de 2 % et 1 % en moyenne (11 % au plus) avec un calcul à tous les modes
   (THEORIE § 8.2). Les moments, qui gouvernent les vérifications, sont à 0,1 %
   en moyenne et 1 % au plus.
8. **Lignes à très nombreux contacts qui se soulèvent ensemble** — évolution :
   sur un cas extrême (23 appuis décollant en même temps), un jeu demande 6 à
   8 s, contre 2,5 à 3,5 s avant la nouvelle règle d'amortissement. Sur le
   collecteur (5 contacts), l'intégration est environ 7 % plus longue.

### 3 quater. Comparaisons à faire avec PIPESTRESS — à faire

Points à comparer avec le logiciel de référence dès qu'un jeu de données
adapté est disponible :

1. **Solveur temporel** (méthode ADAMOS de PIPESTRESS) — fait : cas
   « NL-ADAMOS » (`validation/nl-adamos*`), mêmes accélérations des deux côtés.
   Résultats dans
   [validation/comparaison-adamos.md](validation/comparaison-adamos.md) :
   0,2 % d'écart médian sans contact, 0,8 % avec contacts à 5 %
   d'amortissement. La comparaison a fait changer la règle d'amortissement de
   l'application (partie B, § 3 bis).
2. **Jeu de données groupé `validation/nl-essais.fre`** : exécuté en deux
   passages (collecteur, puis ligne des réductions seule : les deux structures
   séparées arrêtaient le logiciel). Résultats dans
   [validation/comparaison-essais.md](validation/comparaison-essais.md) :
   - poids réparti (`TITL BL=3`) : la dérivation d'un té n'est comptée qu'à
     partir de la paroi du collecteur (93 N de moins, 1,4 % sur une
     réaction) : § 13 ter ;
   - réponses mode par mode (`TITL GC=1`) : imprimées, pas nécessaires ;
   - modes au module à chaud (`FREQ RF=2`) : 0,05 % (§ 2) ;
   - séisme : amortissement N-411-1, 5 % constant, méthode de Gupta et
     cumul quadratique des modes à 0,03 % ; premier mode au-delà de la
     coupure gardé par PIPESTRESS (§ 1 bis) ;
   - réductions : quatre règles de PIPESTRESS relevées (§ 7 bis).

   Reste à faire, si besoin : la variante `BL=8` au lieu de `BL=3` (inertie
   de rotation des masses, § 13 bis).
3. **Ligne « COMPLEXE », statique et séisme spectral, un jeu par code**
   (`validation/cx-*.fre`). Tracé dans l'espace, deux zones de température,
   trois spectres différents, équations combinées dépassées.
   - **Quatre codes : fait.** Toutes les contraintes à 1 % près et tous les taux à
     1,2 % près, 0,1 à 0,2 % en général, sauf la soudure d'entrée de la réduction
     concentrique, où l'application est plus sévère (§ 7 bis) :
     [validation/comparaison-complexe.md](validation/comparaison-complexe.md).
   - **EN 13480-3 et CODETI** : cet accord vaut une fois l'application ramenée aux
     règles de PIPESTRESS pour l'admissible (f à la température du cas de poids,
     plafonnée en EN 13480-3 par la résistance au fluage déclarée) et, en CODETI,
     pour le module de l'étendue (§ 4). L'application prend f à la température de
     calcul du tube : règle gardée.
4. **La même ligne en solveur temporel, quatre butées à jeu**
   (`validation/cx-adamos*`).
   - **Sans butée (temporel linéaire) : exécuté.** 0,3 à 0,6 % d'écart médian,
     contraintes comprises. L'écart le plus fort, 3,7 % sur une contrainte,
     vient des axes où les maxima des composantes du moment sont pris : ceux du
     tube dans l'application, ceux du plan du coude dans PIPESTRESS. Règle de
     l'application gardée : elle est du côté prudent, ou à 1,8 % près.
   - **Avec les butées : fait**, cinq passages d'une à quatre butées. 0,2 à 1,4 %
     d'écart médian ; efforts des butées à 3,3 % près. Les moments au droit d'une
     butée s'écartent davantage (jusqu'au double dans l'application) : PIPESTRESS
     ne garde que les modes sous sa coupure et place la masse d'un robinet en son
     milieu. L'émulation avec ces deux règles retrouve ses valeurs (3 % à 300 Hz).
   - **Reste à comprendre** : l'effort suivant X de l'ancrage PF2 avec les seules
     butées B2 et B3 (1,9 kN contre 2,9). Rejouer ce passage avec des coupures de
     600 et 900 Hz permettrait de conclure.
   - **Masse des robinets** : l'application en met la moitié à chaque bout,
     PIPESTRESS la met au milieu. Effet limité aux points voisins d'un robinet
     placé contre une butée (7 % sur le moment d'un point de cette ligne). À
     décider : la mettre au milieu aussi, ce qui changerait un peu les résultats
     de toutes les lignes à robinets.

## Codes de vérification

### 5 bis. RCC-M : mise en conformité avec l'édition 2012, modificatif 2015 — en cours

Le texte de référence est fixé : RCC-M édition 2012, modificatif 2015. Les
paragraphes relus, ceux qui restent à relire et les exigences non traitées sont
suivis dans [codes/RCC-M.md](codes/RCC-M.md). Restent à décider, une fois les pages
manquantes lues :

- inéquation (9), déplacement d'ancrage non répétitif (i·M_D/Z ≤ 3·S_c) : cas
  de chargement à ajouter ;
- amincissement garanti des cintres à déduire de t_n (C 3652) ;
- terme de pression alternatif P·d²/(D_o² − d²) (C 3651 d), en option ;
- P_max de l'inéquation (10) distincte de la pression de calcul ;
- réduction facultative de M_B à sa part primaire, τ = √(0,1·ξ) pour un
  amortissement de 2 à 5 % (C 3654) ;
- pression d'essai de l'inéquation (11) : une valeur pour tout le modèle, ou
  une valeur par tube ;
- épaisseur à l'intrados des cintres et coudes (C 3642) : la majoration
  (K − 0,5)/(K − 1) est appliquée à toute l'épaisseur de la formule (1),
  surépaisseur A comprise (lecture littérale) ; l'autre lecture ne majore que
  l'épaisseur de pression ;
- réactions à froid après relaxation et précontrainte à froid (C 3673.4).

Le module à froid imposé pour les contraintes de dilatation est au C 3672.3 :
la multiplication par Ec/Eh de l'application est confirmée.

### 7 bis. RCC-M : soudures bout à bout des réductions — à décider

La figure C 3680.1 donne i = 1,0 à une soudure bout à bout, même brute de
soudage, dès que t_n > 4,75 mm et que le défaut d'alignement ne dépasse pas
0,1·t_n ; i = 1,8 pour une soudure brute si t_n ≤ 4,75 mm ou si le défaut est
plus grand. L'application applique 1,8 par défaut aux soudures des réductions,
quelle que soit l'épaisseur, ou 1,0 au choix de l'utilisateur.

Ce que fait PIPESTRESS (cas « NL-ESSAIS », cinq réductions,
[validation/comparaison-essais.md](validation/comparaison-essais.md) § 4) :

| Règle | PIPESTRESS | Application |
|---|---|---|
| Soudure brute, t > 4,75 mm, sans défaut d'alignement déclaré | 1,8 | 1,8 |
| Soudure brute, défaut d'alignement déclaré ≤ 0,1·t (`MM`) | 1,0 | 1,8 (pas de saisie du défaut) |
| Soudure à l'entrée de la réduction | seulement si déclarée ; sinon indice du corps, et 1,0 sur le tube amont | toujours, aux deux extrémités |
| Angle du cône non donné | 60°, d'où i = 2,0 sur le corps | i = 2,0 sur le corps, avec avertissement (choix B, § 7 bis) |
| Réduction excentrique (`ERED`) | même carte et même formule que la concentrique (`CRED`), avec l'angle donné | idem |

**Réductions excentriques** : la figure C 3680.1 (note 7) ne couvre que les
concentriques, et le C 3680 d) donne alors i = C₂·K₂/2, sans valeurs pour ce
composant. PIPESTRESS leur applique la formule des concentriques : sur
« NL-ESSAIS », la réduction R4 a i = 1,199 = 0,5 + 0,01·17,8·√(60,3/3,91).
C'est aussi la conclusion rapportée d'une étude par éléments finis d'Avent, Sadd
et Rodabaugh (WRC Bulletin 285, 1983 ; texte non lu, résumé trouvé par recherche) :
la méthode du code pour les concentriques convient si α est l'angle de cône
maximal. L'application prend cet angle, celui de la génératrice inclinée,
et signale que le composant sort du tableau. Rien à changer.

L'angle non donné est tranché (partie B, § 7 bis). Questions restantes, sans
rien changer pour l'instant :

1. **Défaut d'alignement** : ajouter sa saisie pour appliquer 1,0 aux soudures
   brutes quand t > 4,75 mm et le défaut ≤ 0,1·t, comme le code et PIPESTRESS ?
   Ou garder 1,8 par défaut ?
2. **Soudure aux deux extrémités** : l'application est plus sévère (une
   réduction est soudée des deux côtés en pratique). Garder, ou permettre de
   préciser chaque extrémité ?

### 9. ASME B31.3 : facteur f et contrainte occasionnelle — à décider

- f est plafonné à 1,0. Le code admet f_m = 1,2 pour les aciers à
  R_m ≤ 517 MPa jusqu'à 371 °C, ce qui relève l'admissible sous 7 000 cycles.
- Le §302.3.6 ne donne pas la formule de la contrainte occasionnelle : elle est
  calculée comme S_L avec les efforts du séisme, puis ajoutée à S_L.

### 10. Admissibles par code : règles de calcul de S — textes à fournir

Une fiche de valeurs par code, et S calculée quand elle n'est pas saisie : fait
([THEORIE § 4.1](THEORIE.md), choix au § 10 (B)). Il reste à fournir :

- **CODETI, GA4.4 (catégories de construction, tableau GA4.4-2)** : ce qui conduit
  à retenir f₁ ou f₂. Le texte de GA4.6.1, lu, renvoie aux tableaux sans le dire ;
  la catégorie de construction est l'explication probable, à confirmer. Et
  tableau **GA5.6.1-1** pour les tuyauteries soumises à une réglementation.
- **EN 13480-3 §5.2** : règle reprise d'une documentation de logiciel, à
  confirmer sur le texte.
- **RCC-M, annexe Z I** : la note (2) du tableau des contraintes admissibles des
  aciers austénitiques, qui s'applique aux tubes.

À décider :

- **Anciennes valeurs indicatives de la bibliothèque**, comparées au RCC-M 2012.
  P265GH : S trop élevée à chaud (118 MPa à 300 °C, pour 99), et donnée à 350 °C,
  où le tableau s'arrête ; α plus élevé de 2 à 3 %. Z2CN18-10 : S proche (−2 à
  +1 MPa), α trop faible (−5 % à 100 °C, −2 % à 250 °C, −1 % à 350 °C). Les deux
  matériaux exacts sont à côté ; les anciens restent, les exemples et des projets
  s'en servant.
- **S_y absente à certaines températures**, comme celle du P265GH à 50 et 100 °C :
  S n'y est pas calculée. Avec un autre code que le RCC-M, un tube en
  `P265GH-RCCM` entre 20 et 150 °C n'est donc pas vérifié tant que S_y n'est pas
  complétée. Alternative : interpoler S_y entre deux températures données, comme
  pour les autres colonnes.

Évolution possible : **S en fluage avec le CODETI** (GA4.6.1 b, lu),
f_F = S_Rhᵗ/C_S, C_S de 1,20 à 1,5 selon la durée de vie. Il faudrait une colonne
de résistance à la rupture par fluage et la durée de vie du projet ; la
vérification σ₅ de C3.3.4-3 (§ 11) irait avec.

### 11. Vérifications non reprises — évolution

- Efforts occasionnels autres que le séisme (décharge d'une soupape, par
  exemple) : mis de côté par l'utilisateur (décembre 2026), à reprendre sur
  demande.
- Fluage (σ₅) et mouvement d'ancrage unique non répété (σ₆) : EN 13480-3 et
  CODETI.
- Brides aux extrémités des coudes, coudes à secteurs, tés extrudés, piquages
  forgés : les trois codes (pour le RCC-M, formules relevées dans
  [codes/RCC-M.md](codes/RCC-M.md)).
- Épaisseur minimale du CODETI (section C2, texte non disponible).
- EN 13480-3 : amendements postérieurs à la version 1 (A4:2021, édition 2024) ;
  ASME B31.3 : éditions 2020 et suivantes (facteurs B31J).

## Supports

### 12 bis. Poids en configuration de service : équations concernées — à décider

Avec le solveur non linéaire, quand le supportage change entre l'état froid et
le service, toutes les équations où le poids intervient sont vérifiées deux
fois : avec le poids à froid (lignes `W+P…`) et avec le poids recalculé dans la
configuration de service (lignes `W(T1)+P…`). La synthèse montre donc deux
lignes pour l'équation des charges permanentes, mais aussi pour chaque niveau
de l'équation du séisme (RCC-M : éq. (6) et (10B), (10C), (10D)) et pour le
cumul permanentes + dilatation (éq. (8)), ce qui surprend à la lecture.

Options :

1. garder les deux lignes pour chaque équation (état actuel) ;
2. une seule ligne par équation dans la synthèse, celle de la configuration la
   plus sévère, le détail des deux configurations restant dans les tableaux ;
3. limiter la configuration de service à l'équation des charges permanentes
   (éq. (6) du RCC-M et ses équivalents). C'est le périmètre de l'exemple 2 de
   l'annexe S de l'ASME B31.3, qui ne traite que S_L ; le séisme est par
   ailleurs calculé en linéaire, tous supports actifs. **Option recommandée.**

Sans modification tant que le choix n'est pas fait.

## Validation

### 13. Cas de la littérature à ajouter — évolution

Fait : NUREG/CR-1677 vol. 1, problèmes 3, 5 et 7, relus dans le rapport
(`tests/reference.test.mjs`, exemples de l'application ; résultats dans
[THEORIE](THEORIE.md) § 6).

- **Problème 3** : la contradiction du rapport est levée. Ses fréquences
  viennent d'un calcul où les ressorts des nœuds 11 et 13 sont suivant Z, ses
  déplacements et réactions d'un calcul où ils sont suivant Y. L'application
  retrouve les deux.
- **Problème 5** : les modules et les appuis raides supposés sont confirmés par
  le listing. Trois données sont corrigées : module des robinets (75,6 au lieu
  de 78,6·10⁶ psi), ressort du nœud 13 (450 au lieu de 430 lb/in) et masse du
  nœud 25 (0,59369 au lieu de 0,77519 lb·s²/in). L'écart de 1 % sur la septième
  fréquence venait d'une valeur de référence inexacte (22,58 au lieu de 22,38 Hz).
- **Problème 7** : retrouvé, y compris les deux solutions à modes voisins
  regroupés, recomposées dans le test à partir des modes.

Fait : cas Code_Aster SSLL106 (tuyau droit oblique encastré, V3.01.106), en
validation interne (`tests/aster-ssll106.test.mjs`) : six efforts en bout,
pesanteur, dilatation libre et fréquences propres, à 10⁻⁴ près des formules
pour les déplacements et à 0,3 % pour les fréquences. Le mode de torsion du
document (157 Hz) n'existe pas dans l'application : voir § 13 bis.

Fait : portiques de Kleinlogel, formes 1 et 99, repris du manuel de vérification
de ROHR2 (`tests/kleinlogel.test.mjs`) : moments aux angles et réactions sous
dilatation, charge répartie (poids de la seule traverse) et charge ponctuelle,
à 10⁻⁵ près de la méthode des forces avec souplesse axiale ; les valeurs
publiées (flexion seule) sont retrouvées à 0,55 % au plus, comme par ROHR2.

Faisables avec l'application actuelle, par ordre d'intérêt (le rapport et le
manuel de vérification de ROHR2, rév. 1.7, donnent les données) :

- problème 6 sans regroupement des modes (31 modes, un spectre par direction) ;
- problème 4 (circuit primaire à deux boucles, 30 modes, valeurs propres quasi
  doubles) ;
- NUREG/CR-1677 vol. 2, problèmes 1a, 2a, 3a (spectre enveloppe).

Hors de portée aujourd'hui : regroupement des modes voisins à 10 % dans
l'application elle-même (les tests des problèmes 2 et 7 le recomposent à partir
des modes ; sur le problème 7, il augmente certains déplacements de 18 à 21 %
par rapport à la SRSS), mouvements d'appuis indépendants (volume 2, variantes b
et c), étendue entre deux cas d'exploitation (ASME B31.3, annexe S, exemple 3),
charges réparties et profilés (cas de Timoshenko).

### 13 bis. Inertie de rotation des masses — à décider

Les masses sont concentrées aux nœuds en translation seulement, sans inertie
de rotation (pratique des logiciels de tuyauterie ; THEORIE § 6.1). Sur le cas
SSLL106, les modes de flexion et de traction concordent avec la référence,
mais le mode de torsion du tuyau (157 Hz) n'existe pas. Pour une tuyauterie,
l'inertie de torsion du tube est faible et ces modes sont hors de la bande
sismique ; elle compte davantage pour les robinets à gros actionneur décalé de
l'axe. Ce cas est traité depuis décembre 2026 par le réglage avancé des robinets
(centre de gravité excentré : bras rigide et masse au centre de gravité,
THEORIE § 1.5), qui en donne le moment de poids et l'inertie m·e².

- **Question** : ajouter l'inertie de rotation propre des masses (torsion du
  tube, inertie d'un actionneur autour de son propre centre de gravité) ?
- **Enjeu** : les fréquences et réponses sismiques de tous les modèles
  bougeraient un peu ; à faire en option, ou avec comparaison sur les exemples.

## Interface

# B. Choix faits, révisables

## Calcul sismique

### 1 bis. Mode retenu au-delà de la coupure — décidé : règle actuelle gardée

- **Constat** (cas « NL-ESSAIS », [validation/comparaison-essais.md](validation/comparaison-essais.md),
  point 5) : avec une coupure de 100 Hz (carte `FREQ FR=100`), PIPESTRESS
  calcule les modes jusqu'au premier au-delà de 100 Hz et le garde dans le
  cumul (113,2 Hz et 115,2 Hz sur les deux passages). L'application garde les
  modes jusqu'à la coupure et compte le reste en masse manquante.
- **Effet** : 0,2 % sur les réactions sismiques du collecteur ; 10 % sur la
  réaction axiale de l'ancrage PF6 de la ligne des réductions (388 N dans
  l'application, 351 N dans PIPESTRESS : l'application est ici plus forte).
  Rejouée avec une coupure juste au-dessus de ce mode, l'application retrouve
  le listing à 0,03 % (collecteur) et 0,8 % (ligne).
- **Choix (décembre 2026)** : la règle actuelle est gardée : modes jusqu'à la
  coupure, reste en masse manquante, comme le dit le texte des codes. Seule la
  comparaison rejoue la règle de PIPESTRESS.
- **Alternative** : inclure le premier mode au-delà de la coupure, comme
  PIPESTRESS.

### 2. Module d'élasticité : modal et séisme — option du projet, à froid par défaut

Le module à chaud est traité chargement par chargement.

| Chargement | Module utilisé | État |
|---|---|---|
| Dilatation thermique | à chaud par défaut, option du projet pour revenir à froid ; contraintes ramenées à l'équivalent froid selon le code | **réglé** (PR #43) |
| Poids propre | à froid | peu d'enjeu : la répartition des efforts dépend très peu du module ; seules les flèches augmenteraient de E_c/E_h |
| Analyse modale, séisme | à froid par défaut, option du projet pour passer à chaud | **réglé** (option « Module d'Young des modes propres et du séisme ») |

- **Enjeu** : il porte sur les fréquences propres, pas sur les contraintes de
  dilatation. À 300 °C elles sont environ 5 % plus basses au module à chaud
  (½·(1 − E_h/E_c)), ce qui déplace les modes sur le spectre.
- **Règle de PIPESTRESS** (aide en ligne, carte FREQ, champ RF) : le modal est
  calculé au module du cas de référence désigné par la carte FREQ, et au module
  à froid si ce champ est omis.
- **Constat** : dans le fichier d'entrée du cas test collecteur, la carte FREQ
  désigne le cas 1 (`RF=1`), dont les conditions (`OPER CA=1`) sont à 20 °C. Le
  modal de comparaison était donc calculé avec le module à 20 °C, c'est-à-dire à
  froid, comme celui de l'application.
- **Indice** : sur le cas test collecteur DN200 (300 °C, E_h/E_c = 0,906), les
  modes 1 à 9 concordent à moins de 1 % avec le calcul de comparaison alors que
  l'application calcule le modal à froid. Un modal de référence au module à
  chaud donnerait des fréquences environ 5 % plus basses : cohérent avec le
  constat ci-dessus.
- **Décision** : option du projet « Module d'Young des modes propres et du
  séisme », à froid par défaut (les cas validés ne bougent pas). À chaud, la
  raideur des analyses dynamiques (modes propres, séisme spectral, statique
  équivalent, base modale du solveur temporel) prend le module Eh à la
  température de chaque tube ; les masses ne changent pas (THEORIE § 6.1).
- **Effet mesuré sur les exemples** : première fréquence 2 à 5 % plus basse
  (8,14 → 7,78 Hz sur la ligne DN150) ; efforts sismiques aux supports de −4 %
  à +7 %, selon la position des modes sur le spectre. Les cas de validation à
  température ambiante ne changent pas.
- **Comparaison avec PIPESTRESS** : la règle est confirmée sur le cas
  « NL-JEUX-SEISME » (`RF=2`, module saisi à la main, fréquences à 0,06 Hz).
  Confirmée aussi avec l'option « à chaud » de l'application sur le cas
  « NL-ESSAIS » : 37 fréquences à 0,05 % près dans la même discrétisation
  ([validation/comparaison-essais.md](validation/comparaison-essais.md)).

### 3 bis. Solveur temporel : choix faits

Troisième solveur, au choix dans l'onglet Projet (THEORIE § 8). Poids et
dilatation par états comme le solveur non linéaire ; séisme intégré dans le
temps sous des accélérogrammes compatibles avec les spectres du cas, supports à
contact avec leur loi réelle, sans frottement. Les solveurs linéaire et non
linéaire ne sont pas modifiés.

| Sujet | Choix retenu | Alternative ou réserve |
|---|---|---|
| Critères de compatibilité des accélérogrammes | USNRC SRP 3.7.1 rév. 4, option 1, approche 2, relus sur le texte : jamais plus de 10 % sous le spectre, au plus 9 fréquences de suite en dessous (100 par décade), dépassement de 30 % au plus sur la bande utile, de 0,1 à 50 Hz ; comparaison point par point en THEORIE § 8.1 | EN 1998-1 (moins exigeant) |
| Nombre de jeux et dépouillement | 5 jeux par défaut (SRP : plus de 4 en non linéaire), avertissement sous 4 (linéaire) ou 5 (supports à contact) ; valeur la plus défavorable sous sept jeux, moyenne à partir de sept (EN 1998-1, SRP) | 7 jeux : plus près du calcul spectral, calcul plus long |
| Calcul à un seul jeu | possible seulement avec des signaux importés (les jeux générés sont 3 au moins) ; accepté mais signalé comme déconseillé, sous la liste des jeux importés et avec les résultats. Le SRP (option 1) l'admet si le signal tient seul tous les critères : la densité spectrale est alors jugée sur ce seul signal (la « moyenne » des jeux se réduit à lui), sans compensation entre jeux, et pas du tout si la densité cible ne peut pas être établie | refuser le calcul sous 3 jeux (minimum de l'EN 1998-1), ou l'accepter sans avertissement pour suivre une chaîne où le bâtiment fournit une seule accélération de plancher |
| Option 2 du SRP (plusieurs jeux) | à partir de 4 jeux, critères de spectre et densité spectrale jugés sur la moyenne des jeux ; les signaux générés tiennent en plus le minimum et les 9 fréquences signal par signal | densité tenue signal par signal (point ouvert, partie A) |
| Accélérogrammes et tuyauterie | les signaux ne dépendent que du cas sismique (bande déduite du spectre seul), préparés en fond dès la saisie ; le dépassement est jugé de nouveau au calcul à partir de la moitié de la première fréquence propre (EN 1998-1) | bande fixée par la tuyauterie (ancien fonctionnement) |
| Amortissement de l'ajustement | champ « spectres saisis donnés à un autre amortissement » : signaux ajustés à cette valeur, modes à l'amortissement du cas ; par défaut, spectre supposé donné à l'amortissement du cas | — |
| Ajustement des signaux | itérations sur les amplitudes de Fourier, puis ondelettes dans le temps (Al Atik et Abrahamson) sur une bande admise de 1,04 à 1,2 fois la cible ; dérive corrigée en fin de génération | une seule valeur visée : plus serré, mais creusait la densité (ligne BM3) et a été abandonnée |
| Spectre que les signaux ne peuvent pas suivre | avertissement dès la saisie, d'après les jeux préparés en fond (dépassement de plus de 30 % sur la bande utile), et de nouveau au calcul ; l'import de l'accélération de plancher est conseillé | critère a priori sur la forme du spectre (rapport pic / accélération à période nulle de Levy) : écarté, il se trompait sur les exemples |
| Intégration dans le temps | partie linéaire exacte (Nigam et Jennings, analyse modale rapide de Wilson), sans amortissement numérique ; effort de contact appliqué à sa valeur moyenne sur le pas, ce qui conserve l'énergie (THEORIE § 8.3) | schéma HHT-α (α = −0,05), utilisé jusqu'en décembre 2026 : amortissait et ralentissait les modes élevés |
| Amortissement quand les contacts changent d'état | le taux s'applique aux modes de la configuration du moment, comme la méthode ADAMOS (THEORIE § 8.3) ; écart médian de 0,8 % avec PIPESTRESS à 5 %. Loi ajustée : 1,6 % du taux s'il est constant, 15 % localement s'il est variable | modes de la configuration de départ (jusqu'en décembre 2026) : chocs sur butées surestimés de 14 à 19 %, appuis qui décollent **sous-estimés** de 26 à 36 % ; ou modes recalculés à chaque configuration : mêmes résultats, durée prohibitive avec de nombreux contacts |
| Pas de temps | vingtième de la période de coupure ; quarante pas par période de contact tant qu'un contact est hors de son état de départ | pas plus fins : écart de 0,1 % en moyenne sur le collecteur |
| Vecteurs de la base réduite par contact | suite allongée jusqu'à six fois la fréquence de contact, 32 au plus | 97 % de la masse du nœud, 12 au plus (jusqu'en décembre 2026) : efforts de choc surestimés jusqu'à 49 % et efforts normaux secondaires sous-estimés jusqu'à 55 % sur le collecteur |
| Bilan d'énergie des chocs | affiché avec les résultats, avertissement au-delà de 2 % (choix EasyPipeStress) | — |
| Signaux importés | fichiers texte ou CSV, un ou plusieurs jeux, contrôlés comme les signaux générés ; export des signaux générés au même format | — |

Temps de calcul : de quelques secondes à une minute sur les exemples, les jeux
étant calculés en parallèle et les accélérogrammes générés en fond dès la saisie
du séisme.

## Codes de vérification

### 4. CODETI : module d'élasticité de l'étendue M_C — décidé

La section C3 du CODETI 2006 ne précise pas le module du calcul de M_C.

- **Choix retenu** : comme PIPESTRESS. Son aide en ligne (carte LCAS) indique
  qu'avec l'option module à chaud, les efforts des cas de dilatation sont
  multipliés par E_froid/E_chaud pour tous les codes sauf, notamment, l'EN
  13480-3 et le CODETI à partir de l'édition 2013. Pour le CODETI 2006, M_C est
  donc ramené au module à froid, et f_a porte toujours E_chaud/E_froid.
- **Alternative non retenue** : le traitement de l'EN 13480-3, où M_C reste au
  module à chaud ; critère moins sévère d'un facteur E_froid/E_chaud (environ
  10 % à 300 °C).

### 5. CODETI : torsion de la méthode alternative — décidé

Le texte imprime σ_T = M_T/Z dans σ = √(σ_b² + 4σ_T²). La valeur M_T/(2Z) est
retenue : c'est la seule qui redonne la méthode directe sur un tube droit
(décision de l'utilisateur). Reste à faire : tracer cette hypothèse dans la note
de calcul quand la méthode alternative est choisie.

### 7 bis. Réductions : angle du cône non saisi — décidé : i = 2,0

- **Choix (décembre 2026)** : sans angle saisi, l'indice du corps de la
  réduction vaut 2,0, valeur maximale de la formule (RCC-M, EN 13480-3,
  CODETI). Un avertissement le signale, donne l'angle déduit de la géométrie
  pour information et demande de saisir l'angle. Avec un angle saisi, la
  formule du code s'applique (i = 0,5 + 0,01·α·√(D₂/t₂), entre 1,0 et 2,0).
  ASME B31.3 n'est pas concerné (i = 1 sur les réductions).
- **Raison** : l'angle déduit de la longueur saisie n'est l'angle réel que si
  cette longueur est celle du cône ; prendre la valeur maximale est sûr. C'est
  aussi le résultat de PIPESTRESS (angle pris à 60° quand `AN` manque) : sur le
  cas « NL-ESSAIS », les réductions R2, R3 et R5 ont maintenant le même indice
  de corps (2,0) que le listing.
- **Effet** : les projets qui ont une réduction sans angle voient l'indice du
  corps passer à 2,0 et leurs contraintes à cet endroit augmenter. Les exemples
  livrés sont inchangés (l'angle de la réduction du « Cas test », 9,5°, est
  maintenant saisi, comme dans le jeu de données de référence).
- **Alternative** : déduire l'angle des diamètres et de la longueur (règle
  précédente), moins sévère.

## Supports

### 8 bis. Piquage de la figure C 3680.2 : minimum et autres codes — choix faits

- Indice de la dérivation au moins égal à 1, règle générale de la note (2) : le
  minimum propre de la figure pour la dérivation n'est pas relevé (il n'est pas
  atteint sur le cas comparé). À confirmer sur le texte.
- Avec l'EN 13480-3, l'ASME B31.3 et le CODETI, qui n'ont pas ce type, le
  piquage est calculé comme un té de fabrication non renforcé, avec un
  avertissement. C'est majorant (DN80 sur DN200 : i = 4,95 au lieu de 1,5 et
  3,27). Alternative : refuser le type hors RCC-M.

### 10 (B). Admissibles par code — choix faits

| Choix | Alternative |
|---|---|
| S saisie toujours prioritaire ; S calculée seulement si toute la colonne est vide | Compléter les seules cellules vides (mélange de deux origines) |
| Au changement de code, la fiche du nouveau code est créée **sans S** ; la reprise des valeurs d'une autre fiche est proposée par un bouton et signalée jusqu'à vérification | Garder les valeurs S du code quitté, avec un avertissement |
| Sans S, les tubes concernés ne sont pas vérifiés et la conclusion est « Vérification incomplète » ; efforts et déplacements sont calculés | Refuser le calcul |
| CODETI : colonne **f₁** par défaut, f₂ au choix dans l'onglet Code (demande de l'utilisateur) | f₂ par défaut, plus basse de 6 % (R_p) ou 11 % (R_m) |
| S n'est pas calculée au-delà de **370 °C** (425 °C pour les inox austénitiques et le nickel hors RCC-M), les règles reprises ne couvrant pas le fluage | Limite saisie par l'utilisateur, ou critères de fluage |
| Une donnée manquante (famille, A, R_m, R_p…) arrête le calcul de S | Appliquer les seuls termes connus (non prudent) |
| RCC-M : S_u(T) et S_y(T) demandées à chaque température | Les supposer égales aux valeurs à 20 °C (non prudent) |
| Bibliothèque : matériaux `Z2CN18-10-RCCM` et `P265GH-RCCM` ajoutés à la suite ; le matériau par défaut des nouveaux tubes reste le premier, `Z2CN18-10` indicatif | Les placer en tête, ou à la place des valeurs indicatives |
| EN 13480-3 : f_c plafonnée à R_m/3 quand S est calculée | Plafond laissé à la saisie, comme pour une S saisie |
| Projets existants d'un autre code avec les valeurs S de la bibliothèque : mêmes résultats, avertissement ajouté | Les passer en « non vérifiés » |

### 12. Supports non linéaires — choix alignés sur PIPESTRESS

Second solveur, expérimental et au choix dans le projet ; le solveur linéaire
reste le défaut. Principes consignés au § 7 de [THEORIE.md](THEORIE.md), alignés
sur le calcul statique non linéaire de PIPESTRESS (aide en ligne).

| Sujet | Choix retenu (comme PIPESTRESS) | Alternative notée |
|---|---|---|
| Étendue de dilatation M_C | différence entre états, le poids étant inclus dans tous les cas de dilatation | — (c'est aussi la définition des codes) |
| Part du poids M_A | cas « poids seul » en non linéaire, à froid | en complément, **fait** : M_A vérifié aussi dans la configuration de service à contacts figés (ASME B31.3, annexe S, exemple 2), le plus sévère gouvernant |
| Supports sous séisme | supports non linéaires comptés actifs, avec leur raideur | état figé dans l'état de service, ou enveloppe de deux calculs (supports libres / actifs) |
| Modèle et algorithme | raideur par zones (d₁, d₂, k₁ à k₄), frottement par raideur ajustée dans les directions libres, mêmes critères de convergence (plus serrés) | — |
| Frottement de plusieurs directions bloquées au même nœud (support à deux directions, ou deux supports) | chaque direction frotte pour son compte, de μ fois sa réaction, comme PIPESTRESS ; écart assumé : la déformation élastique d'une autre direction bloquée n'est pas comptée comme un glissement (effet inférieur à 0,15 % sur les cas comparés) | comme PIPESTRESS exactement : chaque direction frotte dans tout son plan transversal, y compris suivant l'autre direction bloquée. Essayé : le calcul n'aboutit pas toujours quand le frottement est fort (μ de 1,2 à 1,6) et les supports plus souples que la raideur d'adhérence |

- **Fait (lot A)** : choix du solveur dans l'onglet Projet, calcul statique par
  états, raideur par zones (appuis simples, jeux, butées des supports à ressort),
  état des contacts affiché. Les équations des codes sont alimentées par les
  états sans autre changement (le lot B prévu n'a plus d'objet).
- **Fait (frottement)** : coefficient μ par support, adhérence ou glissement de chaque contact dans
  chaque état, affiché avec l'état des contacts ; ignoré par le solveur linéaire,
  qui le signale.
- **Fait (exemple)** : exemple livré « Cas non linéaire – appui qui décolle, jeu
  rattrapé, frottement », jumeau des jeux de données de comparaison de
  [validation/](validation/README.md).
- **Fait (poids en configuration de service)** : quand le supportage change
  entre l'état froid et le service, le poids est recalculé contacts figés et les
  équations où il intervient sont vérifiées aussi dans cette configuration
  (cas W(T1), lignes W(T1)+P…). Validé sur l'exemple 2 de l'annexe S de l'ASME
  B31.3-2012, livré comme exemple.
  Les équations concernées restent à décider (point 12 bis).
- **Fait (jeux par côté)** : jeu différent de chaque côté d'une direction
  bloquée, butée à un seul sens, appui placé sous le tube ; les supports à
  ressort avaient déjà une course haute et une course basse séparées. Les côtés
  − et + suivent les axes globaux, comme D1 et D2 d'une carte NRST dont la
  direction est donnée dans le sens positif.
- **Fait (comparaison avec PIPESTRESS)** : cas « appui qui décolle, jeu
  rattrapé », sans puis avec frottement, exécuté le 30/11/2026 ; résultats dans
  [validation/comparaison.md](validation/comparaison.md). Mêmes états de
  contact, efforts de dilatation de l'état de service à moins de 0,2 %, forces
  de frottement en glissement à moins de 0,5 %. Le seul écart systématique vient du poids, que
  PIPESTRESS concentre aux points de masse (2 % sur les flèches de poids) : en
  le concentrant de la même façon, l'application retrouve le listing à son
  arrondi près, fréquences comprises.
- **Constaté à cette occasion** : PIPESTRESS ne ramène pas au module à froid
  l'étendue formée entre deux cas non linéaires de poids (cas 200), alors qu'il
  le fait pour un cas de dilatation linéaire. L'application applique le facteur
  E_froid/E_chaud dans les deux situations (RCC-M C 3672.3) : ses contraintes
  d'étendue sont supérieures de 10,3 % sur ce cas. Choix conservé.
- **Fait (cas « NL-JEUX-SEISME » et « NL-COLLECTEUR »)** : exécutés et comparés
  valeur par valeur ([validation/comparaison-jeux-seisme.md](validation/comparaison-jeux-seisme.md),
  [validation/comparaison-collecteur.md](validation/comparaison-collecteur.md)).
  Mêmes états de contact, convention des côtés d'un jeu confirmée, supports
  actifs sans jeu en dynamique, supports à ressort et auto-bloquants conformes,
  té forgé, piquage renforcé et piquage non renforcé aux mêmes indices. Dans la
  même discrétisation que PIPESTRESS (poids et masses concentrés aux points de
  masse, réglage `bodyLoads: 'lumped'` sans saisie dans l'interface), tous les
  résultats statiques et les fréquences sont retrouvés à l'arrondi du listing.
- **Séisme du collecteur** : avec l'amortissement par défaut du logiciel
  (Code Case N-411-1, le jeu de données n'en donnant pas), cumul CQC et masse
  manquante concordent à 0,04 % dans la même discrétisation (point 3 ter,
  partie C).
- **Écarts de modélisation relevés, sans modification pour le moment** :
  robinet = tube de même rayon moyen et d'épaisseur × `TH` dans PIPESTRESS
  (inertie de flexion × 11,9 à 14,3 pour `TH=10`), raideur × 10 uniforme dans
  l'application ; masse du robinet concentrée en son milieu dans PIPESTRESS,
  répartie sur sa longueur dans l'application (2,7 % sur un mode local) ;
  module à froid pris à 21,1 °C dans PIPESTRESS (0,03 %).
- **Limites** : un seul cas de poids actif, forces nodales en linéaire ;
  frottement compté depuis la position de montage dans chaque état, sans retour
  à froid ; séisme sans frottement ; fins de course des supports à ressort
  ignorées en séisme (point 12 ter).

### 12 ter. Support à ressort en butée sous séisme — traité par le solveur temporel

Constat. En statique, le solveur non linéaire arrête un support variable ou
constant sur ses fins de course (butée rigide, effort repris affiché). En
séisme, il n'en tient pas compte : l'analyse spectrale est linéaire, le support
y reste un ressort de raideur k (sans raideur pour un support constant), qu'il
soit déjà en butée en service ou que le déplacement sismique lui fasse
atteindre sa butée. Un avertissement le signale (« Course de support à ressort
dépassée sous séisme »), sans effet sur les résultats.

Réponse retenue : le solveur temporel (point 3 bis), où les fins de course sont
des contacts comme les autres. Vérifié sur le collecteur avec une course de
6 mm : V2 est en butée basse en service (9,1 kN sur la butée) ; son effort
sismique passe de 276 N (ressort seul, solveur non linéaire) à 3,5 kN (butée
active, solveur temporel), soit 12,1 kN au plus sur la butée, et
l'avertissement disparaît.

Le solveur non linéaire reste inchangé (ressort libre sous séisme, avec
avertissement). Les deux mises en cohérence envisagées dans le cadre spectral
— compter bloqué un support déjà en butée en service ; enveloppe de deux
calculs spectraux, support libre puis bloqué — ne sont pas mises en œuvre :
à reprendre seulement si le temps de calcul du solveur temporel se révélait
gênant.

## Modélisation

### 13 ter. Poids de la dérivation à l'intérieur du collecteur — décidé : majorant gardé

- **Constat** (cas « NL-ESSAIS », [validation/comparaison-essais.md](validation/comparaison-essais.md),
  point 1) : en poids réparti (`TITL BL=3`), PIPESTRESS ne compte la dérivation
  d'un té qu'à partir de la paroi du collecteur : il retire la moitié du
  diamètre extérieur du collecteur de la longueur de l'élément de dérivation.
  En poids concentré (`BL=0`) et dans la matrice de masse, il compte toute la
  longueur.
- **Application** : toute la longueur, en poids comme en masse. Le tronçon
  situé dans le collecteur est donc compté deux fois (avec le collecteur et
  avec la dérivation) : c'est un léger majorant.
- **Effet** : 93 N de plus sur 23 973 N pour le collecteur DN200 à trois
  dérivations ; 1,4 % sur la réaction de l'appui A1, 1,9 % sur les moments de
  poids près du point 20.
- **Choix (décembre 2026)** : le majorant est gardé ; toute la longueur de la
  dérivation est comptée, en poids comme en masse.
- **Alternative** : retirer la part de la dérivation située dans le
  collecteur, en poids seulement (comme PIPESTRESS) ou en poids et en masse.

## Interface

### 15. Affichage des jeux sur la déformée amplifiée — choix fait, à revoir à l'usage

- **Constat** (issue 108) : dans le séisme animé et la déformée de poids, la
  butée d'un support à jeu est dessinée à la distance amplifiée comme les
  déplacements, pour que le tube la touche à l'écran quand le contact a lieu.
  Avec l'amplification d'office (×53 sur le collecteur à trois dérivations), un
  jeu de 10 mm paraissait très grand.
- **Choix (décembre 2026)** : l'amplification d'office est limitée pour que le
  plus grand jeu dessiné ne dépasse pas 0,75 diamètre du tube, sans descendre
  sous 1/5 de sa valeur habituelle (`totalScale`, `src/ui/results.js`). Le
  curseur l'augmente. En contrepartie, la déformée est moins ample, et les jeux
  restent agrandis sur la déformée de poids.
- **Alternatives** : revenir à l'amplification d'office sans limite ; annoter le
  jeu réel sur le dessin (essayé, écarté : trop chargé) ; dessiner la butée à
  une distance fixe, le contact à l'écran n'étant alors plus celui du calcul.

### 16. Contrôle d'équilibre : seuil d'avertissement — choix fait

- **Choix (validé en décembre 2026)** : un avertissement est donné quand l'écart entre
  charges et réactions dépasse 0,1 %, rapporté à la somme des intensités (au
  moins 1 000 N et 1 000 N·m). Détail : [THEORIE](THEORIE.md) § 5.5.
- **Raisons** : l'écart mesuré est au plus de 3·10⁻¹⁰ sur les exemples, et de
  4·10⁻⁶ sur des lignes au hasard de flèche inférieure à 1 m. Le seuil ne donne
  donc pas de fausse alerte, et il reste très en dessous de la précision
  attendue d'une réaction.
- **Alternatives** : un seuil plus serré (0,01 %), ou un échec du calcul au lieu
  d'un avertissement.

# C. Résolus

### 3 ter. Cumul CQC et masse manquante : écart avec PIPESTRESS — résolu

Sur le cas « NL-COLLECTEUR », les réactions sismiques s'écartaient de 1,5 % de
la plus grande (3,6 % sur la réaction axiale de PF1). Cause : le jeu de données
ne donne pas d'amortissement sur la carte `SPEC` (champ `BT`), et PIPESTRESS
prend alors celui du Code Case N-411-1 (aide en ligne, carte SPEC) : 5 %
jusqu'à 10 Hz, 2 % à partir de 20 Hz, variation linéaire entre les deux.
Rejoué avec la loi d'amortissement variable de l'application (5 % → 2 %, de 10
à 20 Hz), le séisme concorde à 0,04 % dans la même discrétisation (contre
1,5 %). Le cumul CQC et la correction de masse manquante de l'application sont
donc ceux du logiciel. La comparaison (`comparaison-listings.mjs`) reprend
désormais cet amortissement pour le collecteur ; l'exemple de l'application
garde 5 % constant. Le cas « NL-ESSAIS » le vérifie dans l'autre sens
(`BT=5.`), avec la méthode de Gupta et avec le cumul quadratique : 0,03 %
([validation/comparaison-essais.md](validation/comparaison-essais.md)).

### 6. RCC-M : renfort des tés de fabrication — résolu

La note (5) de la figure C 3680.1 donne h = 4,05·t_n/r quand l'épaisseur de
renforcement dépasse 1,5·t_n. C'est la valeur appliquée.

### 7. RCC-M : réductions — résolu

Les notes (2) et (7) de la figure C 3680.1 confirment les hypothèses : i au
moins égal à 1, formule valable pour une réduction concentrique avec α ≤ 60° et
D/t ≤ 100 aux deux bouts, 2,0 au plus. L'épaisseur du corps de la réduction
(condition c de la note 7) n'est pas contrôlée.

### 8. RCC-M : type « piquage » de la figure C 3680.2 — résolu

Ajouté à la liste des types de tés (décembre 2026) : indices distincts pour le
collecteur et la dérivation, module de la dérivation Z = π·r′ₘ²·T′_b,
conditions R_m/T_r ≤ 50 et r′_m/R_m ≤ 0,5 signalées (THEORIE § 1.3). Le
listing `validation/listings/nl-collecteur-piquage.json` est retrouvé : seules
les contraintes au point 80 diffèrent du jeu principal, et elles concordent
(éq. (10) de la dérivation 61,93 MPa contre 61,90). Deux choix en découlent,
notés au § 8 bis de la partie B.

### 17. Extrémités de coude : torsion et flexion hors plan — résolu

- **Constat (décembre 2026)**, trouvé par le contre-calcul indépendant des
  contraintes (`tests/codes-independants.test.mjs`) : aux extrémités d'un coude,
  la torsion et la flexion hors plan étaient séparées suivant la corde de
  l'élément, inclinée de 5° environ sur le tube, au lieu de la tangente à l'arc.
- **Correction** : la direction de l'axe est maintenant la tangente. Les moments
  du coude sont ceux du tube droit qui le suit.
- **Effet** : ASME B31.3, et méthodes alternatives de l'EN 13480-3 et du CODETI.
  Jusqu'à ± 5 % sur la contrainte de certains points de coude ; taux maximal
  inchangé sur les exemples, sauf le collecteur, où il passe de 1,00 à 0,86 (un
  point de coude dépasse maintenant tout juste S_A : l'admissible (1b)
  s'applique). RCC-M, et méthodes directes de l'EN 13480-3 et du CODETI :
  inchangés, car seul le moment résultant y intervient.

### 14. Interface en anglais — résolu

L'interface entière existe en français et en anglais (décembre 2026) : bouton
FR / EN en haut à gauche, langue du navigateur au premier chargement. Elle se
traduit par `t('texte français')` (`src/i18n.js`), avec la table anglaise
`src/i18n/en.js` ; le test `tests/i18n.test.mjs` refuse une phrase sans
traduction ou une traduction inutilisée. Il relève les phrases écrites
`t('…')`, `help('…')`, `title: '…'`, `placeholder: '…'`, les deux branches
d'une condition (`t(cond ? '…' : '…')`) et les libellés des définitions
(composants, supports, chargements, codes, exemples).

Trois étapes :

- **Étape 1** : onglets, boutons, en-têtes de tableaux, libellés des champs et
  des listes, fenêtres, titres et légendes des résultats, états des contacts.
- **Étape 2** : aides et infobulles, messages courts, avertissements et erreurs
  du calcul, contenu des codes affiché (formules au point décimal en anglais),
  textes des cartes de résultats, exemples.
- **Étape 3** : note de calcul (titres, hypothèses, tableaux, paramètres des
  chargements, mentions finales, date au format de la langue) et export Excel
  (noms des feuilles, en-têtes, synthèse), titre du fichier d'export des
  accélérogrammes. La note et le classeur sont rédigés dans la langue de
  l'interface au moment où on les produit ; les messages du calcul qu'ils
  reprennent restent dans la langue où le calcul a été lancé. Les colonnes à
  liste de la note (type de coude, de té, de réduction, soudures) donnent
  maintenant le libellé du choix, comme l'interface, et non plus sa valeur
  enregistrée.

Le contenu des exemples (titre, notes, noms des cas de charge, des supports,
des matériaux et des sections) est construit dans la langue de l'interface au
moment où l'exemple est chargé ; un projet déjà chargé ou enregistré garde ses
textes si l'on change de langue ensuite. Les noms saisis par l'utilisateur
(cas de charge, repères, titre, notes) ne se traduisent pas ; les références
aux codes (« éq. (10) », « C 3650 ») et leurs notations (f_chaud du CODETI) non
plus. Toute nouvelle phrase de l'interface s'écrit en français dans `t()` et
reçoit sa traduction dans `src/i18n/en.js`, sans quoi le test échoue.
