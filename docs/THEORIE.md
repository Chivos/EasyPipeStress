# Bases théoriques d'EasyPipeStress

Ce document décrit les modèles mécaniques et les règles de dépouillement
implémentés, avec les références de la littérature sur lesquelles ils reposent.

## 1. Modélisation de la tuyauterie

### 1.1 Élément de poutre 3D

La tuyauterie est représentée par des éléments de poutre droite à deux nœuds et
six degrés de liberté par nœud (3 translations, 3 rotations). La matrice de
raideur est celle de Przemieniecki [1], avec déformation d'effort tranchant
(poutre de Timoshenko, coefficient φ = 12EI/(G·Aₛ·L²)) et aire réduite de
cisaillement d'un tube mince Aₛ = A/2 [2]. La raideur est évaluée au module
d'Young à la température de référence (Ec) pour le poids, la pression, l'analyse
modale et le séisme. Pour la dilatation, l'option du projet choisit le module :
- à chaud Eh (défaut, comme PIPESTRESS) : raideur au module à la température de
  chaque tube ; déplacements et réactions sont ceux de l'état chaud, et
  l'étendue de moments des éq. (7) et (8) est multipliée par Ec/Eh élément par
  élément, les contraintes de dilatation se calculant avec le module à froid
  (RCC-M C 3672.3) ;
- à froid Ec : calcul direct avec Ec (contraintes identiques, réactions
  majorées de Ec/Eh).

Les efforts de dilatation étant imposés par des déplacements, ils sont
proportionnels à E dans une ligne de module uniforme : les deux options donnent
alors les mêmes contraintes ; elles diffèrent légèrement en présence de
ressorts, de déplacements imposés ou de températures différentes selon les tubes.

Repère local : x suivant l'axe de l'élément ; y dans le plan contenant l'axe
vertical global (ou un axe horizontal si l'élément est vertical) ; z = x ∧ y.

### 1.2 Coudes

Le rayon R est soit saisi, soit déduit du type de coude : 1,5·Dₑ (par défaut),
ou coude normalisé ASME B16.9 d'après le NPS du tube (petit rayon 1D, grand
rayon 1,5D, 3D), ou coude cintré 5D. Le tableau des coudes affiche le rayon
retenu ; le modifier fait passer le type à « Manuel » (rayon saisi). Un ancien
projet dont le coude porte un rayon saisi est repris en type Manuel, avec le
même rayon. Les sections normalisées (diamètres et
épaisseurs ASME B36.10M et B36.19M) sont proposées par le catalogue de l'onglet
Projet.

Le sommet d'intersection des tangentes est remplacé par un arc de rayon R,
discrétisé en cordes (au plus 10° par élément par défaut, nombre pair pour disposer d'un
nœud milieu). Les nœuds créés sont nommés `<sommet>A`, `<sommet>M`,
`<sommet>B`. Un tube peut partir de l'un de ces points (`55B`) : il est placé
d'après la position réelle du point sur l'arc. Si un repère saisi est aussi celui
d'un point créé par l'application (coude, tronçon rigide d'un té) mais à une
autre position, à 1 mm près, le modèle est refusé avec un message
(`tests/bend-points.test.mjs`). La flexibilité de l'ovalisation de la section (von Kármán, 1911 ;
Rodabaugh & George, 1957 [3]) est représentée par le **facteur de flexibilité**
k appliqué sur l'inertie de flexion (I/k), dans et hors du plan :

- caractéristique de flexibilité h = eₙ·R / r² (r rayon moyen) ;
- k = 1,65 / h ≥ 1 ; i = 0,9 / h^(2/3) ≥ 1 (table des facteurs de flexibilité
  et d'intensification de la classe 2, équivalente à ASME NC-3673.2) ;
- correction optionnelle de raidissement par la pression (Kellogg [4], ASME
  NC-3673.2 note) : k / [1 + 6(P/E)(r/e)^(7/3)(R/r)^(1/3)] et
  i / [1 + 3,25(P/E)(r/e)^(5/2)(R/r)^(2/3)].

Le facteur est fourni par le **code de vérification** actif (les formules
d'EN 13480-3 ou d'ASME B31.3 diffèrent), ce qui garantit la cohérence entre
analyse et dépouillement.

### 1.3 Tés

Le té est placé au nœud de jonction de trois tubes ; il ne modifie ni la
géométrie ni la raideur (k = 1). Son indice de contrainte (RCC-M, figure
C 3680.1, d'après les essais de Markl [3]) s'applique aux extrémités des trois
éléments qui aboutissent au nœud, le plus pénalisant étant retenu si l'élément
porte déjà un indice (coude). Une jonction de trois tubes ou plus sans té
déclaré est calculée sans cette majoration ; un avertissement la signale, et les
onglets Géométrie et Résultats proposent d'y créer un té du type choisi. Avec
t_n et r du collecteur :

- té à souder conforme à l'ANSI B16.9 (té forgé) : h = 4,4·t_n/r ;
- piquage renforcé (té de fabrication renforcé) :
  h = (t_n + t_e/2)^(5/2) / (r·t_n^(3/2)), et h = 4,05·t_n/r quand l'épaisseur
  de renforcement t_e dépasse 1,5·t_n (note 5 de la figure) ;
- piquage non renforcé (té de fabrication non renforcé) : h = t_n/r ;
- i = 0,9/h^(2/3) ≥ 1, ou valeur imposée par l'utilisateur ;
- facteur des charges primaires 0,75·i ≥ 1.

Piquage de la figure C 3680.2 (RCC-M seulement) : indices distincts pour la
tuyauterie principale et la tuyauterie raccordée. La dérivation est l'élément
qui n'appartient pas à la paire la plus alignée du nœud ; le collecteur est la
plus grande section. Avec R_m, T_r rayon moyen et épaisseur du collecteur,
r′_m, T′_b rayon moyen et épaisseur de la dérivation, r_p son rayon extérieur :

- collecteur : Z = π·R_m²·T_r, i = 0,4·(R_m/T_r)^(2/3)·(r′_m/R_m) ≥ 1,5 ;
- dérivation : Z = π·r′_m²·T′_b,
  i = 1,5·(R_m/T_r)^(2/3)·(r′_m/R_m)^(1/2)·(T′_b/T_r)·(r′_m/r_p) ≥ 1 ; le
  plancher 1 est la règle générale de la note (2), le minimum propre de la
  figure pour la dérivation restant à confirmer ;
- conditions de la note (6) : R_m/T_r ≤ 50 et r′_m/R_m ≤ 0,5 signalées par un
  avertissement ; les autres (renforcement, axe normal, espacement, rayons de
  raccordement) ne sont pas contrôlées.

Avec les autres codes, qui n'ont pas ce type, le piquage est calculé comme un
té de fabrication non renforcé, avec un avertissement.

Tronçon rigide de dérivation (option du projet, activée par défaut comme dans
PIPESTRESS) : la dérivation est rigide de l'axe du collecteur jusqu'à sa paroi
(longueur De/2 du collecteur, raideur × 1000, masse du tube conservée) ; elle est
vérifiée au nœud du té, avec le facteur i du té et la section de la dérivation.

### 1.4 Réductions

La réduction (concentrique ou excentrique) relie deux sections : De₁, e₁ au nœud
de départ, De₂, e₂ au nœud d'arrivée, sur la longueur donnée par DX, DY, DZ.
Elle est découpée en six sous-éléments droits dont le diamètre et l'épaisseur
varient linéairement (section du milieu de chaque sous-élément pour la raideur,
la masse, le poids et le fluide) ; chaque extrémité de sous-élément est vérifiée
avec la section exacte de ce point, en particulier le petit bout avec D₂, t₂.
L'axe est la droite entre les deux nœuds : l'excentricité d'une réduction
excentrique se représente, si on le souhaite, par les composantes DX, DY, DZ.

Facteurs (RCC-M, figure C 3680.1, ligne « Réductions concentriques (ANSI B 16.9
ou MSS SP 43) », notes (2) et (7)) : k = 1 et
i = 0,5 + 0,01·α·(D₂/t₂)^½, avec 1 ≤ i ≤ 2,0, D₂, t₂ au petit bout et α le
demi-angle du cône en degrés (génératrice inclinée pour une excentrique). La
formule vaut pour α ≤ 60° et D/t ≤ 100 aux deux extrémités ; hors de ce
domaine, i = 2,0 (avertissement). Les réductions excentriques ne figurent pas au
tableau : la formule de la concentrique leur est appliquée (avertissement). La
formule n'est appliquée qu'avec un angle α saisi. Sans angle saisi, i = 2,0,
valeur maximale de la formule, avec un avertissement qui donne pour information
l'angle déduit de la géométrie, tan α = (D₁ − D₂)/(2L) pour une concentrique,
(D₁ − D₂)/L pour une excentrique (cône occupant toute la longueur) : cet angle
n'est l'angle réel que si la longueur saisie est celle du cône (choix QUESTIONS
§ 7 bis ; PIPESTRESS prend alors α = 60°, d'où le même 2,0). Cette règle vaut
pour les trois codes qui ont la formule (RCC-M, EN 13480-3, CODETI) ; ASME
B31.3 prend i = 1 sur les réductions. Soudures bout à bout aux deux extrémités : brutes de
soudage par défaut (i = 1,8, comme PIPESTRESS), sur les extrémités de tous les
éléments qui aboutissent à ces nœuds, ou arasées (i = 1,0). La figure C 3680.1
donne i = 1,0 à une soudure bout à bout, même brute, dès que t_n > 4,75 mm et
que le défaut d'alignement ne dépasse pas 0,1·t_n ; le défaut d'alignement
n'étant pas connu du modèle, le choix reste à l'utilisateur. Un coude ne peut
pas être placé directement contre une réduction.

### 1.5 Robinets

Le robinet est un élément de poutre « rigide » entre deux nœuds, de longueur
égale à son face-à-face : sa masse (robinet vide, calorifuge compris) est
répartie sur sa longueur, et s'y ajoute le fluide contenu (section intérieure du
tube raccordé × longueur, comme dans PIPESTRESS) pour le poids propre et
l'inertie sismique ; sa raideur vaut un facteur (10 par défaut) fois
celle du tube de raccordement, et il se dilate à la température du tube
raccordé. Ce facteur suit la pratique des logiciels de flexibilité : un corps
de robinet est beaucoup plus raide que le tube, mais une raideur « infinie »
dégraderait le conditionnement numérique sans changer les résultats (au-delà
de ×10, la souplesse du robinet devient négligeable devant celle du reste de la
ligne). Le corps du robinet n'est pas vérifié au titre du code (il relève de
la qualification du fabricant) ; les extrémités des tubes raccordés le sont.

**Centre de gravité excentré (réglage avancé).** Un actionneur, un volant ou un
chapeau décalé de l'axe porte le centre de gravité hors de l'axe du robinet.
Trois champs, affichés à la demande dans le tableau des robinets :

| Champ | Sens |
|---|---|
| Excentr. e (mm) | distance de l'axe du robinet au centre de gravité, mesurée au milieu du robinet ; vide = robinet centré |
| Angle θ (°) | direction du centre de gravité autour de l'axe : 0° vers le haut, 90° horizontal, 180° vers le bas, sens positif autour de l'axe De → À (règle de la main droite). Robinet d'axe vertical : 0° vers +X (vers +Y si son axe est X) |
| Masse exc. (kg) | part de la masse placée au centre de gravité (actionneur seul, par exemple) ; vide = toute la masse |

La direction est d = cos θ·y + sin θ·z, où y et z sont les axes locaux de
l'élément : x selon l'axe De → À, y projection de la verticale sur le plan de
section (+X, ou +Y pour un axe selon X, quand l'axe est vertical), z = x × y. Le
corps est alors coupé en deux moitiés au milieu du robinet, d'où part un bras
rigide perpendiculaire à l'axe, de longueur e, jusqu'à un nœud placé au centre
de gravité. Le bras n'a ni masse, ni pression, ni vérification de code ; sa
raideur est celle du robinet (facteur × tube raccordé). La masse excentrée est
concentrée au bout du bras, le reste de la masse et le fluide restent répartis
sur le corps. C'est la modélisation usuelle des logiciels de tuyauterie
(élément rigide jusqu'au centre de gravité de l'actionneur). Elle donne :
- en poids propre, le moment m·g·e de la masse excentrée (torsion de la ligne
  pour une tige horizontale, aucun moment supplémentaire pour une tige
  verticale) ;
- en dynamique, l'inertie de rotation m·e² de cette masse autour de l'axe, et
  le couplage entre flexion et torsion de la ligne.

Hors de ce réglage, les masses restent concentrées en translation, sans inertie
de rotation propre (§ 8.7 et QUESTIONS § 13 bis). Le centre de gravité est pris
au milieu du robinet dans le sens de l'axe : un décalage axial n'est pas
représenté. Un robinet sans excentrement donne exactement le même maillage
qu'auparavant.

### 1.6 Supports

Chaque support est un ensemble de ressorts linéaires orientés (translation ou
rotation). Un blocage rigide est un ressort de pénalité (au moins 10¹⁰ N/mm et
10¹⁴ N·mm/rad, porté pour les gros diamètres à 10⁴ fois la raideur d'un tronçon
de tube d'un diamètre de long, E·A/De et E·I/De), ce qui permet de traiter les directions biaises (guide d'un tube
incliné) et les déplacements imposés (mouvements de piquage, appliqués dans les
cas thermiques) sans modification de la numérotation. L'ancrage équivaut à
De/10⁴ de tube supplémentaire : erreur < 0,05 % sur une console d'un diamètre
de long, quel que soit le diamètre (elle atteignait 7 % sur un DN1200 épais avec
une pénalité fixe).

Les supports sont saisis par familles, chacune avec ses réglages avancés :

- **points fixes et blocages** : ancrage (6 DDL), guide latéral, butée axiale,
  appui vertical bilatéral, avec ou sans guide latéral, blocage
  personnalisé par DDL globaux ;
- **appuis simples** (tuyauterie posée), avec ou sans guide latéral ;
- **supports à ressort** : variable (raideur + précharge) ou constant, avec une
  course vers le haut et une course vers le bas indépendantes ;
- **dispositifs auto-bloquants**.

**Jeux.** Chaque direction bloquée en translation peut recevoir un jeu avant
contact, différent de chaque côté : « 5 » (5 mm des deux côtés), « 2/5 » (2 mm
côté −, 5 mm côté +), « - » à la place d'une valeur pour un côté sans butée. Le
côté + d'une direction est celui des coordonnées globales croissantes (le haut
pour une direction verticale), quel que soit le sens de saisie du tube. Cette
saisie couvre la butée à un seul sens (« 0/- » : au contact d'un côté, libre de
l'autre), l'appui placé sous le tube (« 3/- » sur un appui bilatéral) et l'appui
bilatéral à jeu haut (« 0/2 »).

**Supports à contact et calcul linéaire.** Le solveur est linéaire : il ne
cherche pas l'état des contacts. Chaque support à contact reçoit une hypothèse,
contrôlée après calcul sur les états statiques (poids, poids + dilatation) et
sous séisme ; un avertissement signale l'hypothèse mise en défaut :

| Support | Hypothèse du calcul | Contrôle |
|---|---|---|
| Appui simple | bilatéral dans tous les cas | effort vers le haut (appui soulevé) ; effort sismique vertical supérieur à la charge portée |
| Jeu des deux côtés d'une direction bloquée | direction libre en poids et en dilatation (jeu ouvert), bloquée en modal et en séisme (jeu fermé) | déplacement libre supérieur au jeu du côté où il se fait (jeu rattrapé) |
| Butée au contact d'un côté (jeu nul), libre ou à jeu de l'autre | bilatérale dans tous les cas, comme l'appui simple | effort dans le sens où la butée est libre |
| Dispositif auto-bloquant | libre en poids et en dilatation, bloqué en modal et en séisme | aucun (comportement exact) ; le détail donne la course thermique |
| Butées d'un support à ressort | ressort toujours actif, sans butée | déplacement vertical supérieur à la course haute ou basse, y compris sous séisme |

Deux systèmes de raideur sont donc assemblés quand le modèle contient un
auto-bloquant ou un jeu : le système statique, sans ces ressorts, et le système
dynamique, avec eux (analyse modale, réponse spectrale, masse manquante,
statique équivalent). Les constats de contact sont conservés dans le résultat
(`contacts`) : ils désignent les supports qu'un calcul non linéaire par états
aurait à modifier (appui à retirer, jeu ou butée à activer).

### 1.7 Résolution

- Renumérotation des nœuds par Cuthill-McKee inverse (réduction du profil).
- Factorisation de Cholesky en profil (« skyline ») de la matrice de raideur.
- Un pivot nul ou négatif signale un mécanisme : le message indique le nœud et
  le DDL non retenus.

### 1.8 Repère local des résultats (U, V, W)

Déplacements et efforts sur supports peuvent être présentés dans le repère
global (X, Y, Z) ou dans un repère local (U, V, W) propre à chaque nœud, utile
pour les tuyauteries non parallèles aux axes :

- W : axe de l'élément de référence du nœud, même orientation (tube droit de
  préférence à une corde de coude ou un robinet ; celui qui arrive au nœud,
  sinon celui qui en part) ;
- W non vertical : V dans le plan (W, verticale du projet), d'angle minimal
  avec la verticale (verticale projetée orthogonalement à W) ;
- W vertical : U suivant X (suivant Y si X est la verticale) ;
- troisième axe par la règle de la main droite (U × V = W).

Exemple : tube horizontal suivant +X, Z vertical → U = +Y, V = +Z, W = +X (W
effort axial, V effort vertical, U effort latéral horizontal). Pour un cas
sismique, la réponse de chaque mode et de chaque direction est projetée dans le
repère local avant les combinaisons modale et directionnelle : projeter
l'enveloppe globale, non signée, serait faux.

## 2. Chargements

| Cas | Modélisation |
|---|---|
| Poids propre | Charges réparties m·g (métal + fluide + calorifuge) par forces nodales équivalentes de poutre bi-encastrée, masses ponctuelles. |
| Pression | Pression de calcul Pd et maximale de service P1 portées par les tubes, utilisées dans les équations de contraintes (terme de membrane longitudinale) et la correction de flexibilité. Effet de fond auto-équilibré dans un circuit fermé. |
| Dilatation thermique | Déformation libre ε = ᾱ(T)·(T − T_réf), ᾱ coefficient moyen de dilatation entre T_réf et T, introduite par forces de blocage ±E·A·ε ; déplacements imposés des supports ; module à chaud par défaut (§ 1.1). |
| Séisme (inertie) | Analyse modale spectrale ou statique équivalente (cf. § 3). |
| Forces nodales | Forces et moments donnés aux nœuds (repère global). Cas présenté dans les résultats, non combiné dans les équations du code. |

## 3. Analyse sismique

### 3.1 Analyse modale

Matrice de masse concentrée (demi-masse de chaque élément à ses nœuds, masses
ponctuelles), sur les seuls DDL de translation. Le problème K·φ = ω²·M·φ est
condensé exactement sur les DDL massiques : C = M^½·K⁻¹ₘₘ·M^½ (symétrique, défini
positif), dont les valeurs propres sont μ = 1/ω². Les modes sont obtenus par
tridiagonalisation de Householder et algorithme QL implicite (EISPACK
tred2/tql2 [5]), puis étendus à tous les DDL par φ = K⁻¹·M·φ·ω². Ils sont normés
à la masse. Facteurs de participation Γᵢ = φᵢᵀ·M·r, masses effectives Γᵢ².

Sans inertie de rotation, un tube droit n'a pas de mode de torsion propre (cas
Code_Aster SSLL106 : mode à 157 Hz absent, modes de flexion et de traction
retrouvés ; QUESTIONS § 13 bis).

**Module d'Young des analyses dynamiques.** Réglage du projet « Module d'Young
des modes propres et du séisme » : à froid Ec par défaut, ou à chaud Eh à la
température de chaque tube. Il porte sur la raideur de toutes les analyses
dynamiques : modes propres, séisme spectral et statique équivalent, base
modale du solveur temporel (§ 8.2). Les masses ne changent pas : à chaud, les
fréquences sont multipliées par √(Eh/Ec) pour une tuyauterie à température
uniforme (−2,6 % à 200 °C pour un acier au carbone, −5 % à 300 °C), et les
déplacements du statique équivalent par Ec/Eh. Le poids et la dilatation ne
sont pas concernés (réglage propre à la dilatation, § 2). Pratique : PIPESTRESS
calcule le modal au module du cas désigné par la carte FREQ (champ RF), à froid
par défaut ; l'option permet de reproduire un calcul fait à la température de
service (QUESTIONS § 2).

Au-delà de 120 DDL massiques, les modes sont obtenus par la **méthode de
Lanczos** avec réorthogonalisation complète (Paige, 1972 ; Parlett, *The
Symmetric Eigenvalue Problem*) sur le même opérateur M^½·K⁻¹·M^½ : seuls les
modes utiles sont calculés, jusqu'au premier mode convergé au-dessus de la
fréquence de coupure (ou au nombre maximal de modes), au prix d'une résolution
par itération. Les résultats sont identiques à la résolution complète (écart
~10⁻¹³) pour un coût très inférieur (×13 plus rapide à 1 160 DDL).

**Contrôle de Sturm.** La méthode de Lanczos à un vecteur de départ peut en
théorie omettre un mode multiple ou très proche d'un autre (tuyauterie à
symétrie de révolution, par exemple une colonne verticale). Le nombre de modes
sous la fréquence de coupure est donc vérifié indépendamment : c'est le nombre
de pivots négatifs de la factorisation L·D·Lᵀ de K − (2πf)²·M (loi d'inertie de
Sylvester ; Bathe, *Finite Element Procedures*, § 10.2.2). En cas d'écart, les
modes sont recalculés par la résolution complète (jusqu'à 1 500 DDL massiques),
sinon un avertissement est émis.

### 3.2 Réponse spectrale

Par défaut, les deux directions horizontales (déduites de l'axe vertical du
projet) partagent un même spectre et un même facteur : une seule saisie pour
l'horizontal, une pour le vertical ; l'option peut être décochée pour saisir un
spectre par direction.

Pour chaque direction d'excitation (X, Y, Z) :

1. réponse du mode i : qᵢ = Γᵢ·Sa(fᵢ)/ωᵢ², avec interpolation log-log (ou linéaire en fréquence, ou linéaire en période, au choix) du
   spectre ;
2. combinaison modale **SRSS** ou **CQC** (Der Kiureghian, 1981 [6]) :
   ρᵢⱼ = 8ξ²(1+r)r^1,5 / [(1−r²)² + 4ξ²r(1+r)²], r = ωⱼ/ωᵢ ;
   avec amortissements propres à chaque mode (Der Kiureghian) :
   ρᵢⱼ = 8√(ξᵢξⱼ)(ξᵢ + rξⱼ)r^1,5 / [(1−r²)² + 4ξᵢξⱼr(1+r²) + 4(ξᵢ²+ξⱼ²)r²].
   L’amortissement du cas séisme ne modifie pas les accélérations (elles sont
   lues sur le spectre saisi) : il ne sert qu'à ces coefficients. Loi constante,
   ou variable selon la fréquence (ξ₁ jusqu'à f₁, ξ₂ au-delà de f₂, linéaire
   entre les deux, par ex. 5 % → 2 % entre 10 et 20 Hz) ; le spectre saisi est
   alors le spectre composite construit par l'utilisateur ;
3. **correction de masse manquante** (USNRC RG 1.92 rév. 3 [7], ASCE 4-16 [8]) :
   la masse non capturée par les modes inférieurs à la fréquence de coupure,
   Mr − Σ Γᵢ·M·φᵢ, est soumise statiquement à l'accélération à période nulle
   (ZPA) ;
4. **réponse rigide des modes** (méthode de Gupta, RG 1.92 rév. 3 §C.1.4.1,
   option par défaut) : pour chaque mode, αᵢ = ln(fᵢ/f₁)/ln(f₂/f₁) borné à
   [0 ; 1], avec f₁ = SA_max/(2π·SV_max) et f₂ = (f₁ + 2·f_ZPA)/3
   (f_ZPA = fréquence de coupure). La part rigide αᵢ·Rᵢ est cumulée
   algébriquement avec la réponse de masse manquante ; la part périodique
   √(1 − αᵢ²)·Rᵢ est combinée par SRSS ou CQC ; réponse = √(R_p² + R_r²).

Puis combinaison directionnelle **SRSS** ou **100-40-40** (Newmark).

Les résultats sismiques sont des enveloppes positives (non signées) ; les
moments résultants sont calculés à partir des composantes combinées.

### 3.3 Statique équivalente

Accélérations uniformes par direction (usuellement 1,5 × le pic du spectre de
plancher, ASME III Annexe N-1225 / pratique RCC-M), combinaison directionnelle.

## 4. Vérification selon le code

Quatre codes sont disponibles, au choix dans l'onglet Code ; le RCC-M classe 2
est le code par défaut des nouveaux projets. Ce paragraphe décrit ce qui est
commun aux quatre. Les équations, les coefficients, les choix propres à chaque
code et le suivi de conformité à son texte sont dans sa fiche, toutes au même
modèle ([docs/codes](codes/README.md)) :

| Code | Texte suivi | Fiche |
|---|---|---|
| RCC-M, volume C (niveau 2) | Édition 2012, modificatif 2015 | [codes/RCC-M.md](codes/RCC-M.md) |
| EN 13480-3 | Édition 2017 (F), version 1 | [codes/EN-13480-3.md](codes/EN-13480-3.md) |
| ASME B31.3 | Édition 2012 | [codes/ASME-B31.3.md](codes/ASME-B31.3.md) |
| CODETI | Édition 2006, Division 1, section C3 | [codes/CODETI.md](codes/CODETI.md) |

### 4.1 Ce que le code change, et ce qu'il ne change pas

Changer de code ne modifie ni le modèle ni le calcul des efforts, sauf les
facteurs de flexibilité k des coudes, fournis par le code. Seuls changent les
équations, les coefficients d'intensification de contrainte et les admissibles.

La colonne S des matériaux est la contrainte admissible de base **du code
retenu** (S du RCC-M ou du B31.3, f de l'EN 13480-3 ou du CODETI). Les valeurs
par défaut de la bibliothèque, établies pour le RCC-M, sont indicatives et à
remplacer par celles du code, sauf deux matériaux : `Z2CN18-10-RCCM` et
`P265GH-RCCM` portent les valeurs de l'annexe Z I du RCC-M 2012 (tubes M 3304 et
M 1143) : S, R_e et R_m minimales, S_y, S_u, coefficient moyen de dilatation
(tableau Z I 7.0) et E (tableau Z I 8.0). La règle Z III 310 appliquée à ces S_y
et S_u redonne S à 0,5 MPa près. Ne viennent pas des tableaux : S à 20 °C (règle
Z III 310), E et α à 340, 360 et 370 °C (interpolés) et la masse volumique (valeur
usuelle). Le P265GH-RCCM s'arrête à 300 °C, et S_y n'y est pas donnée à 50 et
100 °C, comme dans les tableaux.

**Une fiche par code.** Chaque matériau porte une fiche de valeurs (T, E, α, S,
résistances) par code ; le calcul utilise celle du code du projet. Changer de
code range la fiche quittée et reprend celle du nouveau code, ou la crée avec
E, α et les résistances, mais sans S.

**Valeur de S**, dans cet ordre ([`src/core/allowables.js`](../src/core/allowables.js)) :

1. S saisie : reprise telle quelle ;
2. colonne S vide : calculée à chaque température de la fiche par la règle du
   code, à partir des résistances saisies ;
3. donnée manquante, code sans règle ou température au-delà de la limite
   ci-dessous : pas de valeur. Les tubes concernés ne sont pas vérifiés, un
   avertissement dit pourquoi, et la conclusion est « Vérification incomplète ».

| Code | Règle, hors fluage |
|---|---|
| CODETI, tableau GA4.6.1-1 | f₁ = min(R_p0,2ᵗ/1,5 ; R_m/2,4), f₂ = min(R_p0,2ᵗ/1,6 ; R_m/2,7) ; inox austénitique à A > 30 % : R_p1,0ᵗ/1,5 et R_p1,0ᵗ/1,6 ; nickel : f₁ seulement. f₁ par défaut, f₂ au choix (onglet Code) |
| EN 13480-3 §5.2 | min(R_p0,2ᵗ/1,5 ; R_m/2,4) ; inox austénitique : R_p1,0ᵗ/1,5 si A ≥ 35 %, min(R_p1,0ᵗ/1,5 ; R_m/2,4) si 30 ≤ A < 35 % ; f_c plafonnée à R_m/3 |
| ASME B31.3 §302.3.2(d) | min(R_m/3 ; R_mᵗ/3 ; 2/3·R_e ; 2/3·R_p0,2ᵗ), 0,9 au lieu du dernier 2/3 pour les inox austénitiques ; un matériau du tableau A-1 prend la valeur du tableau |
| RCC-M, annexe Z III, Z III 310 | aciers ferritiques : min(R_m/3,5 ; S_u(T)/3,5 ; 2/3·R_e ; 2/3·S_y(T)) ; aciers austénitiques : 0,9·S_y(T) au lieu de 2/3·S_y(T) ; autres familles : S est à saisir |

L'exposant t désigne la valeur à la température T (colonnes Sy, Rp1,0 et Rm de la
fiche ; S_y(T) et S_u(T) du RCC-M sont Sy et Rm). R_e et R_m sans exposant sont
les valeurs minimales spécifiées à l'ambiante, saisies pour le matériau ; à
défaut, celles de la première ligne de la fiche si elle est à 40 °C au plus. Les
règles ne couvrent pas le fluage : S n'est pas calculée au-delà de 370 °C (425 °C
pour les inox austénitiques et le nickel, sauf avec le RCC-M, dont les tableaux
s'arrêtent à 370 °C). Entre deux températures de la fiche, S est
interpolée ; calculée, elle n'est jamais prolongée au-delà de la dernière.

Les valeurs du code se chargent depuis un catalogue privé (fichiers CSV de
l'utilisateur, format et règles de saisie dans
[catalogue/README.md](catalogue/README.md)). Chaque nuance du catalogue indique
les codes pour lesquels sa colonne S est valable ; ajoutée au projet, elle garde
cette origine, citée dans la note de calcul ; ses valeurs vont dans la fiche de
chacun de ces codes. Une cellule vide d'une table de matériau est
ignorée : la valeur est interpolée entre les températures où elle est donnée.
S_y peut manquer entièrement ; elle ne sert qu'au RCC-M (éq. (11) de la
situation d'essai, non vérifiée avec un avertissement si S_y manque).

Pour rester simple, chaque tube porte une seule température T et une seule
pression P, utilisées à la fois pour la dilatation et comme conditions de
calcul du code (pression des équations, admissibles à chaud, épaisseur
minimale).

### 4.2 Points vérifiés et moments

- Les contraintes sont calculées aux deux extrémités de chaque élément. Pour un
  té, chaque branche est vérifiée au nœud de jonction avec son propre moment.
  Pour un coude, tous ses nœuds, ou ses seules extrémités A et B (option de
  l'onglet Projet).
- Moment résultant √(Mx² + My² + Mz²) pour le RCC-M, l'EN 13480-3 et le CODETI
  (méthode directe). L'ASME B31.3, et les méthodes alternatives de l'EN 13480-3
  et du CODETI (en option), séparent les moments dans le plan et hors plan du
  coude ou du té, et la torsion ; la projection, linéaire, est faite mode par
  mode pour un séisme, avant les combinaisons (comme les repères locaux du
  § 1.8). Sur un coude, l'axe du tube est la tangente à l'arc, et non la corde de
  l'élément : les moments sont ceux du tube droit qui suit.
- Le terme 0,75i des charges permanentes et occasionnelles est pris au moins
  égal à 1 dans les quatre codes.
- Les contraintes sont calculées avec l'épaisseur nominale. L'option
  « tolérance et corrosion » du projet sert à l'épaisseur minimale pour tous les
  codes ; pour l'EN 13480-3, l'ASME B31.3 et le CODETI, elle diminue aussi
  l'épaisseur des contraintes primaires comme leur texte le demande (détail dans
  chaque fiche).

### 4.3 Familles d'équations

| Famille | Moments | RCC-M | EN 13480-3 | ASME B31.3 | CODETI |
|---|---|---|---|---|---|
| Charges permanentes : pression et poids | M_A | (6) ≤ S_h | (12.3.2-1) ≤ f_f | (23a) ≤ S_h | (C3.3.2) ≤ f_chaud |
| Charges occasionnelles : séisme, par niveau | M_A + M_B | (10) ≤ 1,2 / 1,8 / 2,4·S_h ; (10′), (10″) au niveau D | (12.3.3-1) ≤ k·f_f | §302.3.6 ≤ 1,33·S_h | (C3.3.3) ≤ k·f_chaud |
| Étendue de dilatation | M_C | (7) ≤ S_A | (12.3.4-1) ≤ f_a | (17) ≤ S_A (1a) | (C3.3.4-1) ≤ f_a |
| Règle alternative, aux points où la précédente n'est pas satisfaite | M_A et M_C | (8) ≤ S_h + S_A | (12.3.4-2) ≤ f_f + f_a | (17) ≤ S_A (1b) | (C3.3.4-2) ≤ f_chaud + f_a |
| Épaisseur minimale (option du projet) | — | C 3641.1, C 3642 | §6.1, §6.2.3 | §304.1.2, §304.2.1 | — |
| Situation d'essai (si la pression d'essai est saisie) | — | (11) | — | — | — |

- **M_A** : moment du poids propre (cas de poids actifs).
- **M_B** : part inertielle du séisme en simple amplitude (enveloppe de la
  réponse, combinaisons modale et directionnelle), sans moments de dilatation.
  Un cas séisme est calculé une fois avec son spectre d'entrée ; chaque niveau
  de critère coché lui applique son propre coefficient (réponse linéaire vis-à-vis
  du spectre) et est vérifié avec ses propres admissibles. La somme M_A + M_B
  des moments résultants est conservative.
- **M_C** : amplitude de variation de la dilatation, de l'état froid à l'état
  chaud, déplacements imposés compris.
- L'étendue de dilatation se rapporte à un module d'élasticité que chaque code
  fixe à sa manière : E_c pour le RCC-M, modules aux températures
  correspondantes avec E_h/E_c dans f_a pour l'EN 13480-3, module de référence à
  21 °C pour l'ASME B31.3, et pour le CODETI un choix documenté dans sa fiche.
  Avec l'option « module à chaud » du projet, les moments sont corrigés élément
  par élément.
- Le facteur de réduction lié au nombre de cycles (f, U) suit le tableau de
  chaque code ; le nombre de cycles équivalents N est saisi dans l'onglet Code.
- Le volet « Cumul des chargements » de l'onglet Code détaille ces cumuls à
  partir des cas actifs.

## 5. Audit de l'implémentation

### 5.1 Codes de vérification

L'audit de chaque code est tenu dans sa fiche ([docs/codes](codes/README.md)) :
équations relues sur le texte, choix, exigences non traitées et paragraphes à
relire.

| Code | Contrôle sur le texte |
|---|---|
| RCC-M | C 3641, C 3642, C 3651 à C 3658, C 3672, C 3673 et C 3680 relus paragraphe par paragraphe ; inéquations (10′), (10″) et (11) ajoutées à cette occasion ; points vérifiés et corrigés lors de l'audit dans la fiche ([§ 3](codes/RCC-M.md)) |
| EN 13480-3 | Article 12 et annexe H contrôlés à l'implémentation ; nouvelle relecture en attente du texte |
| ASME B31.3 | Contrôlé à l'implémentation et sur les exemples chiffrés 1 et 2 de l'annexe S (§ 5.2) ; §302.3.5, §302.3.6, §319.4.4, §320 et notes du tableau D300 relus de nouveau en décembre 2026 |
| CODETI | Section C3 contrôlée à l'implémentation ; critères C3.3.2 à C3.3.5 relus de nouveau en décembre 2026 |

**Contre-calcul indépendant** (`tests/contre-calcul.mjs`,
`tests/codes-independants.test.mjs`). Les formules des quatre codes y sont
réécrites à part, sans aucune fonction de l'application : à partir des seuls
efforts, contraintes et admissibles sont recalculés à chaque point et comparés
aux lignes de l'application, qui ne doit en oublier ni en ajouter aucune. La
ligne « COMPLEXE » (`docs/validation/ligne-complexe.mjs`) réunit coudes hors des
axes, té forgé, piquages renforcé et non renforcé, réductions concentrique et
excentrique, deux zones de température et des étendues au-delà de l'admissible.
Écart : arrondi numérique, pour les quatre codes, avec les solveurs linéaire et
non linéaire, et pour le RCC-M et l'ASME B31.3 avec le solveur temporel. Ce
contrôle garantit la programmation des formules, pas leur lecture dans le texte :
une erreur d'interprétation commune aux deux écritures lui échapperait.

**Comparaison à PIPESTRESS** sur la même ligne
(`docs/validation/comparaison-complexe.md`), pour les quatre codes : contraintes
de toutes les équations à 1 % près au plus et taux à 1,2 %, 0,04 à 0,2 % en
médiane, sauf la soudure d'entrée de la réduction concentrique, que l'application
compte toujours (QUESTIONS § 7 bis). Pour l'EN 13480-3 et le CODETI, cet accord
suppose les règles de PIPESTRESS sur la température de f et, en CODETI, sur le
module de l'étendue de dilatation ; l'application garde les siennes (QUESTIONS
§ 3 quater et § 4).

### 5.2 Solveur

Vérifications numériques (tests automatiques) :

| Contrôle | Référence | Écart |
|---|---|---|
| Console, charge ponctuelle, avec/sans cisaillement | PL³/3EI + PL/GAₛ | < 10⁻³ |
| Console, poids réparti | wL⁴/8EI | < 10⁻⁴ (pénalité) |
| Tube bridé, dilatation | E·A·α·ΔT | < 10⁻⁴ |
| Dilatation libre, T_réf ≠ 20 °C | ᾱ(T)(T−20) − ᾱ(T_réf)(T_réf−20) | < 10⁻⁹ |
| Coude 90°, flexion hors plan + torsion | Castigliano avec I/k | < 0,5 % (10°/élément) |
| Cadre 3D bi-encastré, dilatation (moments aux nœuds) | méthode des forces (EI, GJ, EA) | < 10⁻⁴ |
| Cadre 3D à deux coudes LR, dilatation | méthode des forces sur l'arc exact, EI/k | < 0,1 % |
| Ligne DN100 × 3,6 (3 coudes LR, 2 ancrages, appui bilatéral guidé), éq. (7) RCC-M C | PIPESTRESS (même modèle, coudes vérifiés aux extrémités) | < 0,3 % sur S_E et le taux |
| Même ligne, poids propre (tube plein d'eau) + pression, éq. (6) | PIPESTRESS | Σ réactions < 0,1 % ; réactions et déplacements ≈ 1 % ; taux < 0,5 % (max 0,594 contre 0,592) |
| Même ligne, analyse modale | PIPESTRESS | masse totale identique (239,3 kg) ; 6 premières fréquences < 0,8 % ; masses modales effectives ≈ 1 % |
| Même ligne, séisme spectral (CQC, SRSS directions) + éq. (10C) | PIPESTRESS | contraintes de l'éq. (10C) < 0,5 % aux points critiques (taux 1,369 contre 1,368 en 50, 1,080 contre 1,079 au coude 40) ; déplacements W + S ≈ 1 % |
| Ligne DN200 P265GH à supports à ressort (exemple 3) : supports variables 150 N/mm + précharge, support constant, robinet avec fluide, masse ponctuelle ; spectre à interpolation linéaire, modes jusqu'à 100 Hz + masse manquante | PIPESTRESS | poids : réactions < 0,1 % ; fréquences < 1 % ; éq. (6) < 0,5 % ; éq. (7) < 0,6 % ; éq. (10C) < 0,1 % ; efforts sismiques des ressorts < 0,1 % ; réactions thermiques des ressorts 3 à 4 % (calcul alors au module à froid ; PIPESTRESS les imprime à Eh) |
| Cas test collecteur DN200 (exemple « Cas test ») : té forgé avec tronçon rigide de dérivation, réduction concentrique α = 9,5° à soudures brutes, robinet, deux supports variables, appuis 876 kN/mm, dilatation au module à chaud | PIPESTRESS | éq. (6), (7), (8), (10C) < 1 % aux points critiques (té : 232,5 contre 232,3 MPa en éq. (7), 251,8 contre 251,5 en éq. (8)) ; réactions de dilatation < 0,5 % (AG1 suivant X : 3 %) ; poids < 1 % (ancrage Équipement 1,5 %) ; fréquences des modes 1 à 9 < 1 %, modes 10 à 12 + 3 à 4 % ; réactions sismiques poids + séisme ≈ 1 à 3 % |
| Problème de Hovgaard (Code_Aster SSLL101 ; Kellogg 1956, pb 5.9) : tuyauterie non plane à deux coudes R 922 mm, encastrée aux deux bouts, k = 1,65/h ; poids, dilatation ΔT = 472,22 °C, forces nodales | POUX, ADL, TITUS (poutre) | déplacements du point 3 < 0,2 % dans les trois cas ; moment résultant au point 1 sous poids < 0,05 % ; maillage du modèle A de SDLX02 (tubes droits non subdivisés, 4,5° par élément de coude) ; maillage fin (100 mm, 2,25°) : < 0,1 % |
| Même ligne, analyse modale et réponse spectrale (Code_Aster SDLX02) : spectre 2 % (2 g de 10 à 30 Hz en X et Y, moitié en Z), interpolation log-log, SRSS modes et directions, sans correction statique | POUX, ADL, TITUS | fréquences (masses concentrées) < 2 % sur les 7 premiers modes ; déplacements < 1,3 % ; réactions aux encastrements < 3 % ; efforts généralisés aux points 3, 7, 11 de 1 à 4 % (Mz au point 3 : 7 %, axes locaux différents dans le coude) ; maillage fin : fréquences 0,2 à 3,3 % sous les valeurs à masse complète |
| Hovgaard à masses concentrées (NUREG/CR-1677 vol. 1, problème 1) : tube sans masse, neuf masses ponctuelles, spectre tabulé en période (interpolation linéaire en période), facteurs 1 / 0,667 / 1, cinq modes en SRSS, sans masse manquante | rapport NRC (programme EPIPE, BNL 1980) | cinq fréquences < 0,05 % (28,54 contre 28,53 Hz…) ; facteurs de participation identiques à quatre chiffres ; déplacements et rotations < 0,2 % ; efforts et moments aux deux ancrages < 0,3 % |
| Structure à quatre pieds (NUREG/CR-1677 vol. 1, problème 2, « coffee table ») : cadre de 27,25 × 17,25 in sur quatre pieds de 98,6 in encastrés, tube 2,375 × 0,154 in sans masse, quatorze masses ponctuelles, spectre du problème 1, facteurs 1 / 0,667 / 1, cinq modes en SRSS, sans masse manquante ; données relevées dans le modèle du manuel de vérification de ROHR2 | rapport NRC (programme EPIPE, BNL 1980) ; manuel de vérification de ROHR2 (rév. 1.7, 2023) | cinq fréquences < 0,005 % (8,7119 contre 8,7120 Hz, 41,6255 contre 41,6264 Hz) ; déplacements horizontaux des nœuds 1 et 7 < 0,2 % ; déplacements et réactions identiques aux quatre pieds (double symétrie) ; composante verticale du nœud 1 : 9,26·10⁻⁴ in en SRSS, comme ROHR2 (0,91·10⁻³), et 1,28·10⁻³ en ajoutant en valeur absolue les deux modes voisins à 8,71 et 8,81 Hz, comme le rapport (1,27·10⁻³) |
| Ligne à piquage et appui incliné (NUREG/CR-1677 vol. 1, problème 3) : problème 1 prolongé par un piquage, quatre coudes raidis par 350 psi (correction de pression du § 1.2), masse répartie concentrée aux nœuds du rapport, deux ressorts de 10⁴ lb/in, trois appuis de 10⁸ lb/in dont un incliné (−1 ; 1 ; 1,4) représenté par une bielle, une extrémité rotulée ; dix modes en SRSS, sans masse manquante | rapport NRC (déplacements, réactions) ; jeu de vérification ANSYS vm-nr1677-1-3a (fréquences) | dix fréquences < 0,05 % ; déplacements et rotations de six nœuds < 0,5 % ; réactions < 0,3 %. Les fréquences imprimées dans le rapport (7,118 Hz…) ne correspondent pas à ses déplacements : elles viennent d'un calcul où les ressorts sont couchés suivant Z, deux nœuds étant échangés dans sa table ; avec cette direction, l'application les retrouve à 0,15 % près. Sans correction de pression, les fréquences baissent de 0,4 à 2 % |
| Ligne à deux robinets (NUREG/CR-1677 vol. 1, problème 5), tirée d'une installation réelle : tube de 14 × 0,438 in puis de 12,75 × 1,312 in, dix coudes dont deux qui se suivent sans partie droite, deux robinets en tubes épais à module triplé avec leur tige, deux ancrages, deux appuis raides (10⁷ lb/in) et trois ressorts verticaux (450, 600, 800 lb/in), tube sans masse et quatorze masses ponctuelles ; spectre du problème, facteurs 1 / 0,667 / 1, onze modes en SRSS, sans masse manquante. Données contrôlées sur le listing du rapport | rapport NRC (programme EPIPE, BNL 1980) | onze fréquences ≤ 0,2 % (22,37 contre 22,38 Hz) ; déplacements et rotations des nœuds 8, 10, 15, 23 et 25 < 0,5 % |
| Réseau à cinq ancrages (NUREG/CR-1677 vol. 1, problème 7), tiré d'une installation réelle : tubes de 4 et 3 in, treize coudes, huit vannes à module triplé, vingt-trois masses ponctuelles, spectres horizontal et vertical différents ; vingt-deux modes, sans masse manquante | rapport NRC, solutions 7a et 7b | vingt-deux fréquences < 0,03 % ; déplacements et rotations < 0,2 % là où le regroupement des modes voisins est sans effet. Ailleurs, la SRSS de l'application est jusqu'à 18 % sous le rapport, qui ajoute en valeur absolue les modes distants de moins de 10 % ; en appliquant cette règle aux modes de l'application, les deux solutions du rapport sont retrouvées à 0,4 % près |
| Ligne BM3 (NUREG/CR-6645 ; Code_Aster SDLL149) : trois diamètres, dix coudes, trois ancrages, sept appuis élastiques, masses concentrées aux 38 nœuds du rapport ; spectre à 1 % suivant X, 14 modes en SRSS, masse manquante à 0,54 g | rapport NRC ; cibles du manuel de vérification ANSYS (valeur NRC × rapport publié, arrondies à 1 % environ) | 14 fréquences < 0,3 % ; 21 réactions d'appui < 2 % (critères NRC : 2 % et 10 %) ; masse volumique de la section 3 du rapport (1,2908·10⁻³ lb·s²/in⁴ ; avec la valeur d'ANSYS, 1,253·10⁻³, écarts jusqu'à 9 %) |
| SSLL106 (Code_Aster V3.01.106) : tuyau droit de 5 m selon (4, 3, 0), encastré, 80 × 8 mm ; six efforts de 500 N ou 500 N·m en bout, pesanteur, dilatation libre de 100 °C, fréquences propres (`tests/aster-ssll106.test.mjs`) | formules du document (RDM) | déplacements et efforts à l'encastrement < 10⁻⁴ ; fréquences de flexion et de traction < 0,3 % (masses concentrées) ; mode de torsion absent (§ 3.1) |
| Portiques de Kleinlogel (« Rahmenformeln », 1947), formes 1 et 99, repris du manuel de vérification de ROHR2 (chap. 14 et 15) : portique en L (h = 1 m, l = 2 m) et portique à six côtés (l = 3,5 m, h = 2 m), angles vifs, pieds articulés, 114,3 × 5,6 et 114,3 × 3,6 ; dilatation ΔT = 80 °C, charge répartie de 10 kN/m (poids de la seule traverse), charge ponctuelle horizontale de 10 kN (`tests/kleinlogel.test.mjs`) | formules de Kleinlogel (flexion seule), recalculées par la méthode des forces avec et sans souplesse axiale | moments aux angles et réactions < 10⁻⁵ de la méthode des forces avec souplesse axiale ; écart aux valeurs publiées dû à la souplesse axiale : 0,55 % (forme 1, charge), 0,33 % (forme 1, dilatation), 0,1 % au plus (forme 99) ; mêmes valeurs que ROHR2 à l'arrondi près. Coquille du manuel de ROHR2 : M_C = M_D = −0,210 kN·m en dilatation (forme 99), et non −2,10 |
| SDLL14 (guide VPCS AFNOR 1990 ; Code_Aster V2.02.014) : modes d'un coude mince à 90° (R = 1 m, tube 20 × 2), bras de 0, 0,6 et 2 m | PIPESTRESS et AFNOR (valeurs de la fiche Code_Aster) | quatre premières fréquences des trois configurations : < 0,25 % de PIPESTRESS, < 1,6 % de la solution analytique AFNOR (PIPESTRESS et Code_Aster en sont au même écart) |
| ASME B31.3-2012, annexe S, exemple 1 : ligne plane DN400 × 9,53 entre deux ancrages, deux coudes LR, calorifuge, eau, 260 °C et 3 450 kPa, raidissement des coudes par la pression | tableaux S301.5.1, S301.5.2 et S301.6 du code | réactions du cas de service < 0,3 % (FY de l'ancrage 50 : 0,6 %) ; déplacements à 0,1 mm près ; S_L aux cinq points < 0,3 % (99,1 contre 99,2 MPa au nœud 20) ; masse totale 0,1 %. L'étendue S_E du tableau S301.7 est donnée sans la contrainte axiale, que l'éq. (17) de l'édition 2012 ajoute |
| ASME B31.3-2012, annexe S, exemple 2 (solveur non linéaire) : même ligne doublée par symétrie, appui Y+ central, 288 °C et 3 795 kPa | tableaux S302.5.1 et S302.6.3.1 du code | appui du nœud 50 décollé en service (19 mm) ; réactions du cas de service < 0,3 % ; S_L appui retiré (condition 3) aux cinq points < 0,2 % : 129,8 contre 129,98 MPa au nœud 20, au-dessus de S_h = 124,5 MPa, alors que le calcul à froid donne 103,2 MPa |
| Cas non linéaire « appui qui décolle, jeu rattrapé », sans puis avec frottement μ = 0,3 (exemple livré et jeux de données de `docs/validation/`) : états de poids seul à froid et de poids + dilatation, étendue, base linéaire, modal | PIPESTRESS | mêmes états de contact (appui décollé de 7,05 mm, jeu de 5 mm rattrapé) ; dilatation linéaire < 0,2 % ; efforts de dilatation de l'état de service < 0,2 % ; forces de frottement en glissement < 0,5 % ; fréquences < 1,3 % ; poids : flèches 2 %, appuis 0,5 %, PIPESTRESS concentrant le poids aux points de masse. Avec le poids et les masses concentrés aux mêmes points, le listing est retrouvé à son arrondi près et les dix premières fréquences à 0,05 Hz près (`docs/validation/comparaison.md`) |
| Cas « NL-JEUX-SEISME » (`docs/validation/`) : jeux différents de chaque côté, butée à un seul sens, appui placé sous le tube ; séisme spectral sur le modèle à supports non linéaires ; modal au module à 300 °C | PIPESTRESS | mêmes zones de contact, efforts < 0,5 % ; séisme et éq. (10) aux niveaux B, C, D < 0,4 % ; dans la même discrétisation, les 898 valeurs du listing à son arrondi près (`comparaison-jeux-seisme.md`) |
| Cas « NL-COLLECTEUR » (exemple livré) : collecteur DN200 à trois dérivations (té forgé, piquage renforcé, piquage non renforcé), cinq supports non linéaires frottants, supports variables et constant, auto-bloquants, séisme CQC avec masse manquante | PIPESTRESS | mêmes états de contact ; efforts de service < 0,1 % ; frottement à 4 N près ; poids < 0,6 % (points de masse resserrés) ; indices et modules des dérivations identiques ; 36 modes, fréquences < 0,8 % sauf un mode local (2,7 %) ; séisme, avec l'amortissement par défaut du logiciel (Code Case N-411-1, absent du jeu de données) : déplacements 0,1 %, moments 0,2 %, réactions 0,3 %. Dans la même discrétisation, 3 400 valeurs statiques, les 36 fréquences et le séisme (0,04 %) à l'arrondi du listing (`comparaison-collecteur.md`) |
| Cas « NL-ESSAIS » (`docs/validation/`) : collecteur « NL-COLLECTEUR » rejoué avec le poids réparti (`BL=3`), les modes au module à chaud et quatre cumuls du même séisme (amortissement N-411-1, 5 %, méthode de Gupta, cumul quadratique) ; ligne séparée à cinq réductions (concentriques, excentrique, élargissement ; soudures brutes, arasées ou non déclarées ; angle donné ou non) | PIPESTRESS | fréquences à chaud < 0,05 % ; séisme < 0,05 % pour les quatre cumuls, Gupta et cumul quadratique compris, en gardant comme PIPESTRESS le premier mode au-delà de la coupure ; ligne des réductions : efforts < 0,8 % ; écarts de poids (dérivation dans le collecteur) et d'indices des réductions expliqués, choix ouverts (QUESTIONS § 1 bis, 7 bis, 13 ter) |
| Ligne « COMPLEXE » (`docs/validation/`) : quatre tronçons reliés par trois dérivations, coudes hors des axes, réductions concentrique et excentrique, deux zones de température, déplacements d'ancrage, trois spectres différents ; quatre codes ; calcul temporel linéaire, puis avec une à quatre butées à jeu | PIPESTRESS | dilatation < 0,1 % ; séisme < 0,4 % ; poids < 1,3 % (poids des dérivations dans le collecteur) ; contraintes < 1 %, taux < 1,2 % ; temporel linéaire : 0,3 à 0,6 % en médiane ; avec butées : 0,2 à 1,4 % en médiane, efforts des butées < 3,4 % (`comparaison-complexe.md`) |
| Fréquence propre d'une console | 1,875²/2π·√(EI/mL⁴) | < 0,5 % |
| Oscillateur simple, spectre plat | m·Sa·L | < 10⁻⁴ |
| Masse manquante, modes tronqués | réponse statique rigide | < 10⁻⁶ |
| Σ masses modales effectives (tous modes) | masse globale | < 10⁻⁶ |
| Gupta, oscillateur simple | réponse sans Gupta (invariance) | < 10⁻⁹ |

Discrétisation : avec 500 mm par élément droit (défaut), les fréquences de
l'exemple sont à moins de 1 % d'un maillage de 100 mm (contre 3 % avec
1 000 mm) ; les contraintes y sont insensibles. Les coudes discrétisés en
cordes de 22,5° sous-estimaient la souplesse de 1,5 % ; 10° par élément
ramène l'écart sous 0,5 %.

Poids : l'application répartit le poids le long de chaque élément (charges
équivalentes exactes), alors que PIPESTRESS le concentre aux points de masse,
comme les masses du calcul dynamique. C'est l'origine des écarts de l'ordre de
1 à 2 % relevés sur les déplacements et les réactions de poids des comparaisons
ci-dessus, et d'écarts plus grands sur les petites valeurs (réaction d'un
ancrage peu chargé). La comparaison du cas non linéaire le démontre : le même
modèle, poids concentré aux mêmes points, redonne le listing à son arrondi près.
C'est un choix de PIPESTRESS (« lumped body loads », option `BL` de la carte
`TITL` ; `BL=3` répartit le poids en statique). Pour les comparaisons, le modèle
de l'application accepte le réglage `settings.bodyLoads = 'lumped'`, sans saisie
dans l'interface : le poids de chaque élément est alors concentré pour moitié à
ses deux nœuds, un coude étant compté d'un bloc, et les masses du calcul
dynamique suivent la même règle. Le poids réparti reste le calcul normal.

Choix de modélisation conformes à la pratique : masses concentrées en
translation (inertie de rotation négligée), raideur à E froid, supports
linéaires par pénalité (erreur relative ~10⁻⁵), spectre à fournir pour
l'amortissement retenu (le même ξ est utilisé par la CQC).

### 5.3 Tests automatiques

Les tests automatiques (`npm test`) comparent le solveur à des solutions
analytiques : console sous charge ponctuelle (avec et sans cisaillement) et
répartie, effort thermique bridé E·A·α·ΔT, dilatation libre, équilibre global
des réactions, fréquence propre d'une console (1,875²/2π·√(EI/mL⁴)), oscillateur
simple sous spectre plat, correction de masse manquante (égalité avec la réponse
statique rigide), coefficients CQC, facteurs k et i des coudes, contrôle de
Sturm (modes doubles), température de référence de 0 °C, plafond du renfort des
tés. Les autres codes (`tests/codes.test.mjs`) sont contrôlés sur des cas
calculables à la main : σ₁ et S_L d'une console sous poids et pression, flexions
dans le plan / hors plan d'un coude, admissibles (1a)/(1b), f_a et rapport
E_h/E_c, coefficients k, tableau C3.2.6-1 et méthode alternative du CODETI. Les cas de la littérature (`tests/reference.test.mjs`) sont rejoués à
chaque exécution : NUREG/CR-1677 problèmes 1, 2, 3, 5 et 7, ligne BM3, SDLL14, listings des cinq jeux de données de `docs/validation/` ; les exemples 1
et 2 de l'annexe S de l'ASME B31.3-2012 le sont dans `tests/sustained.test.mjs`. Le solveur temporel a ses
propres contrôles (`tests/transient.test.mjs`, § 8.6). Le cas Code_Aster SSLL106
(`tests/aster-ssll106.test.mjs`) contrôle un tube oblique sous les six efforts
élémentaires, la pesanteur, la dilatation et ses fréquences propres ; les
portiques de Kleinlogel (`tests/kleinlogel.test.mjs`), des cadres plans à angles
vifs sous dilatation, charge répartie et charge ponctuelle ; l'option
du module à chaud des analyses dynamiques est contrôlée dans
`tests/modal-modulus.test.mjs`. Le solveur statique non
linéaire est contrôlé sur la solution exacte d'une console plaquée sur un
support rigide par son poids, avec 120 butées à jeu (Bosten et al. 2023,
`tests/contact-references.test.mjs`).

L'interface a ses propres tests (`tests/ui`, lancés par `npm run test:ui`) :
l'application est ouverte et utilisée dans un navigateur, et les résultats
affichés sont comparés à ceux du calcul lancé hors du navigateur.

### 5.4 Avertissements de validité

Le calcul signale les situations où ses hypothèses conduisent à un résultat à
interpréter avec prudence (`src/diagnostics.js`), sans modifier les résultats :

- **appui simple soulevé** : effort de la tuyauterie vers le haut sur un appui
  simple sous poids, ou poids + dilatation (le calcul linéaire retient la
  tuyauterie, un appui réel décollerait) ; appui qui décollerait sous séisme ;
- **jeu rattrapé** et **course de support à ressort dépassée** (§ 1.6) ;
- **plusieurs cas de poids actifs** : leurs moments sont cumulés dans M_A ;
- **coupure dans la zone amplifiée du spectre** : la masse manquante, prise à
  l'accélération à période nulle, sous-estime alors les modes non retenus ;
- **SRSS avec des modes de fréquences voisines** (écart ≤ 10 %) : la CQC est
  recommandée (USNRC RG 1.92) ;
- **maillage trop lâche pour la coupure** : moins de deux éléments par demi-onde
  de flexion λ/2 = √(π/(2f))·(EI/m)^¼ (masses concentrées) ;
- **modes omis** : écart au contrôle de Sturm non corrigé ;
- **réactions qui n'équilibrent pas les charges** (§ 5.5).

### 5.5 Équilibre des charges et des réactions

À chaque calcul, et pour chaque cas statique (poids, dilatation, forces nodales,
poids en configuration de service), la somme des charges appliquées à la
tuyauterie et des efforts des supports sur elle doit être nulle, en force et en
moment (`src/equilibrium.js`) :

    Σ F + Σ R = 0        Σ (x − c) × F + Σ [(x − c) × R + M_R] = 0

c étant le centre de l'encombrement de la ligne. Les charges sont recalculées à
partir des masses (tubes, fluide, calorifuge, masses ponctuelles) et des forces
saisies, sans passer par le système d'équations. La dilatation et les
déplacements imposés n'appliquent aucune charge : leurs réactions s'équilibrent
entre elles. Le contrôle porte donc sur l'assemblage des charges, la résolution
et les réactions (contacts et frottement compris), mais pas sur les données
saisies, ni sur la raideur de la ligne.

L'écart est rapporté à la somme des intensités des charges ou, si elle est plus
grande, des réactions (au moins 1 000 N) ; pour les moments, à cette somme
multipliée par la demi-diagonale de l'encombrement (au moins 1 000 N·m). Un
avertissement est donné au-delà de 0,1 %. Sur les exemples, l'écart ne dépasse pas
3·10⁻¹⁰. Sur 3 000 lignes tirées au hasard, il reste sous 4·10⁻⁶ tant que la
flèche est inférieure à 1 m ; il ne dépasse la limite que pour des lignes
irréalistes, dont la flèche calculée se compte en kilomètres (perte de précision
de la résolution).

Les cas sismiques n'en relèvent pas : leurs réactions sont des enveloppes, sans
signe. Le solveur temporel a son bilan d'énergie (§ 8).

## 6. Limites actuelles et évolutions

Les points en attente d'une décision ou d'un texte de code sont suivis dans
[QUESTIONS.md](QUESTIONS.md).

- Solveur linéaire (par défaut) : décollement, jeux et butées sont contrôlés
  après calcul et signalés (§ 1.6), sans recherche de l'état des contacts ; le
  frottement est ignoré et signalé. Le solveur non linéaire expérimental (§ 7)
  calcule l'état des contacts et le frottement.
- Poids au module à froid Ec. Analyse modale et séisme à froid par défaut,
  avec l'option du module à chaud (§ 3.1) : en service à haute température, les
  fréquences réelles sont plus basses d'environ ½·(1 − Eh/Ec), soit 5 % à
  300 °C.
- Masses concentrées en translation, sans inertie de rotation (§ 3.1) : pas de
  mode de torsion propre d'un tube. L'inertie d'un actionneur de robinet décalé
  de l'axe est représentée par le réglage avancé du robinet (centre de gravité
  excentré, § 1.5), pas autrement.
- Réponse rigide (Gupta) : la fréquence f_ZPA de la formule f₂ = (f₁ + 2·f_ZPA)/3
  est prise égale à la fréquence de coupure saisie ; la coupure doit donc être la
  fréquence où le spectre rejoint l'accélération à période nulle.
- Coudes : pas de correction de k et i pour les extrémités à brides ; tés : indices
  distincts collecteur / dérivation pour le seul piquage de la figure C 3680.2
  (RCC-M).
- Supports variables (ressorts) : raideur verticale k dans tous les cas, précharge P
  vers le haut dans le cas poids propre (effort repris P − k·u) ; supports constants :
  précharge P seule. Variabilité thermique |ΔF|/P indiquée par support.
- Pas d'effet de Bourdon ni de poussée de pression sur compensateurs.
- Pas de mouvements sismiques différentiels (SAM, éq. 10a) ni de spectres
  multiples.
- Brides : à représenter par une masse ; pas de composant dédié.
- CODETI : édition 2006 (section C3), sans fluage ni épaisseur minimale ; EN 13480-3 :
  édition 2017 version 1 (pas d'A4:2021 / 2024) ; ASME B31.3 : édition
  2012 (pas de facteurs B31J). Admissibles saisis par code, ou calculés à partir
  des caractéristiques du matériau, sans les critères de fluage (§ 4.1).
- Codes à ajouter : RCC-M classe 1 (B 3600, indices C, K, analyse en fatigue),
  classe 3 (D 3600), ASME B31.1.

## 7. Calcul non linéaire des supports : principes retenus

> **Expérimental.** Second solveur, au choix dans l'onglet Projet, destiné aux
> supports non linéaires. Le solveur linéaire décrit plus haut reste le solveur
> par défaut et n'est pas modifié. Sont en place : le calcul statique par états,
> la raideur par zones (appuis simples, jeux, butées des supports à ressort) et
> le frottement, qui alimentent directement les équations des codes. Reste à
> faire : la comparaison avec le logiciel de référence.

Les principes sont alignés sur le calcul statique non linéaire du logiciel de
comparaison (PIPESTRESS, aide en ligne, « Non-Linear Static Analysis » et cartes
NCAS, NRST, TITL), pour que les résultats soient directement comparables.

### 7.1 Ce qui change : la superposition

Le calcul linéaire traite chaque chargement séparément (poids, dilatation,
séisme) puis les codes combinent les résultats. Avec des contacts, ce n'est plus
permis : un appui peut porter sous le poids seul et décoller à chaud, un jeu peut
se fermer en cours de dilatation. La superposition des solutions de deux
chargements n'est pas la solution des chargements superposés, et ne l'est presque
jamais avec du frottement. Les codes ne donnent pas de règle stricte pour ce cas :
c'est à l'utilisateur de définir des cas qui respectent leur intention.

Le calcul non linéaire porte donc sur des **états** réels de la tuyauterie,
chacun avec son propre état des contacts :

- état froid (montage) : poids seul ;
- état chaud (service) : poids + dilatation, pour chaque cas thermique.

Les équations des codes demandent pourtant des moments par nature de chargement
(M_A pour le poids, M_C pour la dilatation, M_B pour le séisme). Les paragraphes
suivants disent comment les obtenir à partir des états.

### 7.2 Étendue de dilatation : différence entre états

Le poids est inclus dans tous les cas de dilatation ; M_C est l'étendue entre
ces états et l'état « poids seul » (plus grande différence entre deux états).
C'est la méthode que la documentation du logiciel de comparaison donne en exemple,
et la définition même de l'étendue dans les codes :

- EN 13480-3:2017, §12.3.4 : M_C est déterminé « à partir de la plus grande
  différence entre les moments », l'état nul devant être pris en compte ; §12.3.7,
  éq. (12.3.7-3) : les moments variables sont la différence M_Te − M_Ta entre
  deux instants ;
- CODETI 2006, C3.3.4 : étendue « déterminée pour la plus grande différence entre
  les moments » ;
- ASME B31.3-2012, §319.3.1 (a) et annexe S, exemple 3 : l'étendue se calcule
  par différence algébrique entre les conditions, y compris entre deux
  conditions de service.

Un calcul de « dilatation seule », sans le poids, n'a pas de sens avec des
contacts : sans le poids, les appuis n'ont pas le bon état.

### 7.3 Part du poids : état froid, et configuration de service

Une pratique obtient la part du poids à chaud par soustraction : état de service
moins un calcul de dilatation seule. Elle n'est pas retenue, parce que les deux
calculs soustraits n'ont pas le même état des contacts : leur différence ne
correspond à aucune structure réelle.

**Choix retenu** : M_A est le moment du cas « poids seul », calculé en non
linéaire (état froid). C'est le M_A de l'exemple de la documentation du logiciel
de comparaison (PIPESTRESS), donc directement comparable.

**Complément : le poids dans la configuration de service.** Quand un appui
décolle à chaud, le poids qu'il portait se reporte sur les autres supports, et le
calcul à froid ne le voit pas. L'application vérifie donc aussi les équations du
code avec le poids recalculé dans chaque configuration de supportage de service
qui diffère de l'état froid :

- la tuyauterie est celle de l'état froid, au module à froid ;
- les contacts sont figés dans leur état de service : un contact actif (appui en
  contact, jeu fermé, butée atteinte) devient un blocage ordinaire dans les deux
  sens ; un contact inactif (appui décollé, jeu ouvert) est retiré ;
- le chargement est le poids seul : pas de dilatation, pas de déplacement imposé,
  pas de frottement (ce n'est pas un appui pour les charges permanentes).

Ce cas, noté W(T1) pour l'état de service W+T1, apparaît parmi les cas de calcul
(déplacements, efforts sur les supports, efforts internes). Toutes les équations
où le poids intervient sont rejouées avec lui : charges permanentes, charges
occasionnelles, somme poids + étendue. Leurs lignes portent le cas W(T1)+P… et
la synthèse retient la configuration la plus sévère ; les lignes du calcul de
base (W+P…) restent celles du logiciel de comparaison. Si le supportage est le
même à froid et en service, rien n'est ajouté.

C'est le principe de l'ASME B31.3-2012, §320.1 (« the greatest S_L for each
operating condition ») et annexe S, exemple 2 (« Anticipated sustained
conditions considering pipe lift-off »), dont la condition 3 « reflects the
support scenario of the Operating Case 1, excludes thermal effects ». L'annexe
précise que le même principe vaut pour les guides et butées à un seul sens ou à
jeu. Les autres codes ne l'écrivent pas, mais la contrainte primaire due au
poids doit être admise dans toute configuration que la ligne prend réellement :
la vérification est faite pour tous.

*Limite.* Un contact figé actif est bilatéral : si le poids seul le sollicite en
sens inverse (jeu fermé par la dilatation, que le poids tend à rouvrir), il reste
actif, ce qui allège le reste de la ligne. Ce cas est signalé par un
avertissement.

### 7.4 Modèle de support et algorithme

**Raideur par zones.** Chaque direction d'un support non linéaire a une raideur
qui dépend du déplacement d le long de cette direction, sur quatre zones séparées
par d₁ ≤ 0 ≤ d₂ : k₁ pour d < d₁, k₂ pour d₁ ≤ d < 0, k₃ pour 0 ≤ d < d₂, k₄ pour
d ≥ d₂. Le problème reste linéaire par morceaux. Ce modèle couvre :

| Support | d₁, d₂ | Raideurs |
|---|---|---|
| Appui simple (tuyauterie posée) | d₁ = 0 | k₁ rigide, les autres nulles : n'agit que contre la descente |
| Jeu de part et d'autre | d₁ = −jeu côté −, d₂ = +jeu côté + | k₁ et k₄ rigides, k₂ = k₃ = 0 ; raideur nulle du côté sans butée |
| Butées d'un support à ressort | courses basse et haute | k₂ = k₃ = raideur du ressort, k₁ et k₄ majorées de la butée |

**Frottement.** Coefficient de Coulomb μ par support (réglages avancés des
supports ; vide : pas de frottement). Chaque direction bloquée d'un support
(chaque contact) frotte pour son compte. La force s'oppose au glissement de la
tuyauterie sur ce contact, mesuré depuis la position de montage, dans le plan
perpendiculaire à la direction bloquée. Elle suit une loi à deux régimes, δ étant
ce glissement et L = μ·|R| la limite de frottement, R étant la réaction du
contact :

- *adhérence* : la force vaut k_max·δ et reste inférieure à L ;
- *glissement* : la force vaut L, dirigée suivant le glissement.

| Support | Glissement | Limite L |
|---|---|---|
| Appui simple, appui vertical bilatéral | plan horizontal | μ·\|R vertical\| |
| Guide ou butée à une direction | plan transversal à la direction bloquée | μ·\|R\| |
| Appui guidé (vertical et latéral) | l'appui et le guide glissent tous deux suivant l'axe du tube | μ·\|R vertical\| pour l'appui, μ·\|R latéral\| pour le guide ; les deux forces s'ajoutent suivant l'axe |
| Guide d'un tube vertical (deux directions) | chaque direction suivant l'axe du tube | μ·\|R₁\| et μ·\|R₂\| |

**Plusieurs contacts au même nœud.** Quand d'autres contacts agissent au même
nœud — l'autre direction du même support, ou un autre support saisi au même
nœud —, le tube ne peut plus glisser que dans les directions qu'ils laissent
tous libres. Le glissement d'un contact est alors la somme de deux termes :

- le déplacement dans ces directions libres ;
- le jeu parcouru dans les directions bloquées avant que les autres contacts ne
  se ferment (nul pour un contact sans jeu).

La déformation élastique d'un support souple n'est pas comptée comme un
glissement. Exemple : un appui simple à côté d'un guide à jeu de 2 mm, le tube
glissant de 13 mm suivant son axe. Le frottement de l'appui, μ·|R vertical|, est
dirigé suivant le glissement (13 mm ; 2 mm), composante transversale comprise,
même une fois le jeu fermé ; celui du guide est suivant l'axe seul.

Un support combiné « appui guidé » et les mêmes fonctions saisies en deux
supports au même nœud donnent ainsi exactement le même calcul (contrôlé : mêmes
déplacements, mêmes réactions, mêmes frottements, avec ou sans jeu, supports
rigides ou souples). Les tableaux de résultats donnent le bilan du nœud (somme
des efforts de ses supports) puis chaque support, et l'état des contacts donne
le frottement de chaque contact.

Seuls les contacts actifs comptent : un appui décollé ne frotte pas ; un guide
dont le jeu est ouvert non plus, et sa direction redevient libre. La force est
produite par une raideur ajoutée dans les directions libres, ajustée jusqu'à
donner la bonne force (et par une force constante pour la part du glissement due
aux jeux parcourus) : force et glissement sont colinéaires par construction. La
raideur d'adhérence k_max vaut 1,75·10⁶ N/mm, valeur du logiciel de comparaison
(10⁷ lb/in). Le frottement est sans objet pour un ancrage, un support à ressort
ou un dispositif auto-bloquant.

*Écart avec le logiciel de comparaison.* Chaque direction bloquée y porte aussi
son propre frottement, dans tout son plan transversal, y compris suivant une
autre direction bloquée au même point : la déformation élastique de cette autre
direction y est comptée comme un glissement. L'application ne la compte pas.
Essayé à l'identique, ce couplage empêche parfois le calcul d'aboutir quand les
supports sont plus souples que la raideur d'adhérence et le frottement fort
(exemple « Cas test » à supports bilatéraux, μ de 1,2 à 1,6). L'effet est
faible : sur les cas de comparaison (supports de 1000 kN/mm), 1 N sur 11 kN, et
l'écart avec le logiciel de comparaison, à discrétisation égale, reste inférieur
à 0,15 % sur les efforts des supports frottants.

**Itérations.** À chaque itération, deux hypothèses : la zone où se trouve le
déplacement de chaque contact, et la raideur de frottement de chaque contact
frottant. Un calcul linéaire est fait sur ces hypothèses, puis elles sont
contrôlées :

1. *zone* : le déplacement calculé est dans la zone supposée ;
2. *frottement* : l'une des trois conditions suivantes, F_c étant la force
   calculée et L la limite :
   - |F_c/L − 1| < 10⁻⁶ (0,001 par défaut dans le logiciel de comparaison) ;
   - |F_c − L| inférieur à 10⁻³ N ;
   - raideur au plafond k_max et F_c ≤ L : le support adhère.

Si une hypothèse est fausse, elle est corrigée et le calcul repris. Au-delà d'un
nombre maximal d'itérations, le calcul échoue explicitement : aucun résultat non
convergé n'est rendu.

**Mise en œuvre des zones.** Dans une zone donnée, un contact apporte sa
raideur et un terme de charge qui assure la continuité de l'effort ; chaque
itération est donc un calcul linéaire ordinaire. Le contrôle de zone est fait sur
l'effort : un contact est cohérent si l'effort de la branche supposée égale celui
de la loi par morceaux au déplacement calculé (écart inférieur à 10⁻³ N ou à 10⁻⁹
de l'effort de contact le plus grand). Ce critère évite toute hésitation à la
frontière d'une zone. Toutes les zones fausses sont corrigées à la fois ; si un
état des contacts se répète (cycle), une seule correction est faite par
itération, celle du contact le plus en défaut. Le calcul échoue explicitement
après 60 itérations (200 avec frottement), si le cycle persiste, ou si la
tuyauterie n'est plus retenue quand des supports cessent d'agir (les supports en
cause sont nommés).

**Mise en œuvre du frottement.** Quand les zones sont cohérentes mais pas le
frottement, les raideurs de frottement sont recalculées d'un coup. Les zones
étant fixées, la tuyauterie répond linéairement aux forces appliquées aux nœuds
frottants : avec C la souplesse du système à ces nœuds, les déplacements valent
w = w₀ − C·g, g étant les forces de frottement. La loi de frottement donnant g en
fonction de w, il reste un petit système non linéaire, g = g(w₀ − C·g), de trois
inconnues par nœud frottant. Il est résolu par la méthode de Newton, avec le
jacobien exact :

- départ : tous les supports frottants adhérents (problème linéaire) ; ceux dont
  la force dépasse la limite passent ensuite en glissement ;
- recherche linéaire sur le résidu de force ; le long d'un pas, les points où un
  support glissant entre dans le domaine d'adhérence sont essayés aussi, la loi
  changeant de pente à cet endroit ;
- le résultat n'est qu'une proposition : le calcul complet suivant applique ces
  raideurs et contrôle zones et frottement avec les critères ci-dessus.

Un état demande ainsi deux à trois calculs complets dans les cas courants. Si le
frottement modifie l'état des contacts (appui déchargé, jeu qui ne se ferme
plus), les zones sont corrigées en gardant les raideurs de frottement comme
départ, puis le frottement est repris.

**États et frottement.** Chaque état est calculé depuis la position de montage,
avec son propre frottement, comme dans le logiciel de comparaison : à froid les
déplacements horizontaux sont faibles et les supports adhèrent le plus souvent ;
en service ils glissent sous la dilatation. L'étendue de dilatation, différence
de deux états, contient donc le frottement. Le retour à froid après un cycle, où
le frottement s'inverse, n'est pas calculé. Un problème avec frottement peut
avoir plusieurs solutions d'équilibre : celle rendue est celle que l'algorithme
atteint en partant de l'adhérence.

**Cas rendus au reste de l'application.** Pour que les équations des codes, les
tableaux et les combinaisons gardent leur sens :

- le cas de poids est l'état froid (poids seul, module à froid) : M_A ;
- chaque cas de dilatation est la différence entre l'état de service (poids +
  dilatation) et l'état « poids seul », tous deux calculés au module de la
  dilatation : M_C. Avec le module à chaud, cela demande un troisième calcul, le
  poids seul au module à chaud ;
- quand le supportage de service diffère de celui de l'état froid, un cas
  supplémentaire W(T1) : le poids dans cette configuration (§ 7.3).

La somme des cas de poids et de dilatation redonne l'état de service, au module près : le poids y est
compté au module à froid, comme dans le solveur linéaire. La répartition du poids
dépendant un peu du module (supports à ressort, tronçons à des températures
différentes), cette somme laisse sur un appui décollé un petit effort résiduel,
de l'ordre du newton sur le cas test collecteur. L'état des contacts affiché, lui,
est celui de l'état de service calculé : effort nul sur un appui décollé.

**Limites de cette version.** Un seul cas de poids propre actif ; les cas de
forces nodales restent calculés en linéaire, sans frottement ; le frottement
part de la position de montage dans chaque état (pas d'histoire du chargement,
pas de retour à froid) ; le séisme et l'analyse modale l'ignorent ; les
dispositifs auto-bloquants restent libres en statique.

### 7.5 Séisme : supports linéaires

L'analyse modale et spectrale est linéaire par nature : elle est faite sur une
structure dont l'état des contacts est fixé à l'avance. Dans le logiciel de
comparaison, un support non linéaire est calculé comme un support linéaire
ordinaire, avec sa raideur, pour l'analyse dynamique : le jeu est ignoré, l'appui
est bilatéral. C'est déjà l'hypothèse du solveur linéaire de l'application
(§ 1.6), qui reste donc valable telle quelle pour le solveur non linéaire.

Le traitement exact des jeux sous séisme relève de l'analyse temporelle linéaire
par morceaux (méthode « adaptive modal summation », ADAMOS, du logiciel de
comparaison : modes et amplitudes modales réévalués à chaque choc ou
relâchement). Le solveur non linéaire ne la fait pas ; c'est l'objet du
troisième solveur, dit temporel (§ 8).

**Choix retenu** : supports actifs, comme le logiciel de comparaison. Un support
décollé ou à jeu ouvert en service est compté actif, avec sa raideur ; les
constats après calcul (§ 1.6) le signalent.

*Alternatives non retenues* :

| Convention | Support décollé ou jeu ouvert en service | Remarque |
|---|---|---|
| Supports actifs (retenu) | actif, avec sa raideur | compte un support qui peut ne jamais s'engager |
| État figé | libre | ignore un support que le séisme engagerait |
| Enveloppe | deux calculs, libre puis actif, résultats enveloppés | le calcul « libre » dit si le déplacement sismique atteint le jeu restant ; coût doublé |

L'enveloppe serait le raffinement à privilégier si le choix retenu se révélait
insuffisant. Aucune des trois n'est rigoureuse.

### 7.6 Fiabilité

- Sans support non linéaire actif, le solveur non linéaire doit redonner
  exactement les résultats du solveur linéaire : tous les cas de validation
  existants le contrôlent.
- À chaque calcul : équilibre global, conditions de contact (pas de traction sur
  un appui posé, pas de pénétration au-delà d'un jeu), compte rendu de
  convergence ; un calcul non convergé échoue explicitement.
- Cas à solution analytique sur une console (`tests/nonlinear.test.mjs`) :
  appui qui décolle quand l'encastrement monte, jeu ouvert ou rattrapé, butée
  d'un support à ressort ; équilibre vertical et état des contacts sur le cas
  test collecteur avec un appui posé qui décolle à chaud.
- Frottement, cas à solution analytique sur la même console
  (`tests/friction.test.mjs`) : glissement axial sous dilatation (force μ·R,
  dilatation freinée), adhérence puis glissement latéral, force colinéaire au
  déplacement, appui décollé sans frottement, appui guidé (l'appui et le guide
  glissent suivant l'axe, chacun de μ fois sa réaction, support rigide ou
  souple), guide à jeu, appui bilatéral, glissement d'un contact quand d'autres contacts
  du nœud agissent. Support combiné ou deux supports au même nœud
  (`tests/support-groups.test.mjs`) : même calcul, avec ou sans jeu. Cas de
  validation de Code_Aster SSND116, modélisation A (V6.08.116) : appui à jeu
  frottant en parallèle d'un ressort, effort normal puis tangent croissant ;
  fermeture du jeu, adhérence puis glissement à la solution analytique
  (1e-6). Les deux instants de décharge du document ne sont pas repris : ils
  dépendent du glissement déjà fait, alors que chaque état est calculé depuis
  la position de montage. Sur les modèles complets : loi
  de frottement et équilibre contrôlés pour tous les exemples avec μ de 0,05 à
  1,5 ; résultats inchangés quand μ est nul ou absent.
- Robustesse : le frottement a été éprouvé sur 3 200 lignes tirées au hasard
  (appuis, guides, butées, jeux, deux supports au même nœud, μ de 0,1 à 0,6),
  sans échec et en deux calculs complets par état en médiane.
- Jeux différents de chaque côté (`tests/gaps.test.mjs`), sur la même console :
  butée basse proche et butée haute éloignée, butée à un seul sens (identique à
  l'appui simple), appui placé sous le tube, appui bilatéral à jeu haut, côtés − et +
  indépendants du sens de saisie du tube, courses haute et basse d'un support à
  ressort ; contrôles du solveur linéaire par côté.
- Poids dans la configuration de service (`tests/sustained.test.mjs`) : console
  dont l'appui décolle (moment d'encastrement wL²/2 appui retiré, contre wL²/8 à
  froid), jeu fermé gardé actif, sens inverse signalé, aucun ajout quand le
  supportage ne change pas ; exemple 2 de l'annexe S de l'ASME B31.3-2012
  reproduit à 0,2 % (§ 5.2).
- Reste à faire : comparaison avec le logiciel de référence, sans puis avec
  frottement. Les jeux de données et les valeurs attendues sont dans
  [validation/](validation/README.md) ; le modèle jumeau est l'exemple livré
  « Cas non linéaire ».

## 8. Analyse sismique temporelle : solveur temporel (expérimental)

Troisième solveur, au choix dans l'onglet Projet. Il ne modifie ni le solveur
linéaire ni le solveur non linéaire : le poids et la dilatation sont calculés
par états, comme au § 7 ; seul le séisme change. Au lieu d'une analyse
spectrale sur une structure aux contacts figés (§ 7.5), la réponse est intégrée
dans le temps, chaque support à contact gardant sa loi : appui simple qui
décolle et retombe, jeu qui se ferme et se rouvre, support à ressort qui
atteint sa fin de course. Le frottement n'agit pas sous séisme, comme dans les
deux autres solveurs. Code : `src/transient.js` (organisation),
`src/fem/accelerogram.js` (accélérogrammes), `src/fem/transient.js` (base
réduite, intégration). Organisation du code, parcours des données et
vérification d'une modification : [ARCHITECTURE-TEMPOREL.md](ARCHITECTURE-TEMPOREL.md).

### 8.1 Accélérogrammes

Le séisme reste donné par les spectres de réponse du cas. Le solveur applique
à la tuyauterie des jeux d'accélérogrammes : un **jeu** comprend un
accélérogramme par direction excitée, appliqués ensemble (les directions ne
sont pas cumulées après coup).

#### 8.1.1 La chaîne en bref

1. **Source des signaux** (champ « Accélérogrammes » du cas) : générés à
   partir des spectres (défaut), ou importés de fichiers.
2. **Plan des signaux** (`signalPlan`, `src/transient.js`) : spectres cibles,
   bande de fréquences, pas de temps, durée, nombre de jeux. Il ne dépend que
   du cas sismique, jamais de la tuyauterie, comme dans la pratique
   industrielle où les accélérogrammes sont une donnée d'entrée produite en
   amont. Sa clé décide si les signaux en mémoire sont réutilisés.
3. **Signaux d'un jeu** (`planSet`) : générés (§ 8.1.3) ou lus, puis contrôlés
   par rapport aux spectres (§ 8.1.4 à 8.1.6). Les jeux générés sont préparés
   en tâche de fond dès la saisie du séisme, et une modification de la
   tuyauterie ne les change pas.
4. **Calcul** (§ 8.2 à 8.4) : chaque jeu est intégré depuis chaque état
   statique de départ.
5. **Dépouillement** : valeur la plus défavorable des jeux, ou moyenne à
   partir de sept (§ 8.1.7) ; contrôles des signaux affichés et avertissements
   (§ 8.6).

#### 8.1.2 Seuils et provenance

Chaque seuil vient soit d'un texte, soit d'un choix propre à l'application
(« choix EasyPipeStress »), réglé sur les exemples. Les constantes sont dans
`src/fem/motion-checks.js` (`MATCH`, `SRP`), `src/fem/psd.js` (`PSD`),
`src/fem/accelerogram.js` (`GENERATOR`), `src/fem/wavelet.js` (`WAVELET`) et
`src/transient.js` (`TRANSIENT`).

| Grandeur | Valeur | Provenance | Constante |
|---|---|---|---|
| Durée d'un signal généré | 20 s | SRP 3.7.1 [20] : 20 s au moins | `TRANSIENT.duration` |
| Enveloppe : montée, palier, décroissance | 2 s en t², 10 s, exponentielle | choix EasyPipeStress (type SIMQKE [15]) | `intensityEnvelope` |
| Pas des signaux | dixième de la période de coupure (3 ms au plus) | choix EasyPipeStress ; SRP : Nyquist ≥ 50 Hz | `TRANSIENT.signalSteps` |
| Fréquences de contrôle | 100 par décade | SRP 3.7.1 | `MATCH.perDecade` |
| Bande d'ajustement et de contrôle | plus basse fréquence des spectres (0,1 Hz au moins) à 50 Hz | SRP 3.7.1 (0,1 à 50 Hz) | `SRP.fTop` |
| Minimum du spectre obtenu | 90 % du spectre demandé | SRP 3.7.1 ; aussi EN 1998-1 [17] | `MATCH.minRatio` |
| Fréquences de suite sous le spectre | 9 au plus | SRP 3.7.1 | `MATCH.window` |
| Moyenne des rapports sur la bande utile | 1 au moins | choix EasyPipeStress (l'EN 1998-1 et l'ASCE 4 [8] limitent la moyenne, cités de mémoire) | `MATCH.meanRatio` |
| Dépassement sur la bande utile | 30 % au plus, visé | SRP 3.7.1 (exigé) | `MATCH.maxRatio` |
| Second tirage | si le dépassement passe 30 % et reste sous 50 % | choix EasyPipeStress | `GENERATOR.retryBelow`, `GENERATOR.attempts` |
| Début de la bande utile | règle du facteur 1/3 et de la pente f² (§ 8.1.4) | choix EasyPipeStress (aucun texte ne donne de critère) | `usefulBandStart` |
| Dépassement jugé à partir de | la moitié de la première fréquence propre | EN 1998-1 § 3.2.3.1.2 (jusqu'à 2 T₁) | `pipingFrom` |
| Écrêtage des pics | 1,1 fois l'accélération à période nulle ; 1,04 fois pendant et après les ondelettes | choix EasyPipeStress | `GENERATOR.clip`, `GENERATOR.waveletClip` |
| Ondelettes : bande ajustée | du début de la bande utile jusqu'où le spectre retombe à 1,2 fois l'accélération à période nulle | choix EasyPipeStress | `GENERATOR.waveletRigid` |
| Ondelettes : fréquences, bande admise | 50 par décade ; spectre ramené entre 1,04 et 1,2 fois la cible, à 3 % près | choix EasyPipeStress (d'après Al Atik et Abrahamson [26]) | `WAVELET.perDecade`, `aim`, `upper`, `tolerance` |
| Ondelettes : forme | cosinus amorti, γ = 1,178·f^−0,93 s | Al Atik et Abrahamson [26] | `waveletOf` |
| Ondelettes : régularisation | 2 % du carré moyen de la diagonale | choix EasyPipeStress | `WAVELET.ridge` |
| Corrélation entre composantes | 0,16 au plus | SRP 3.7.1 ; Levy et Wilkinson [21] | `MATCH.maxCorrelation` |
| Densité spectrale : seuil | 70 % de la densité cible, moyennée sur ±20 % | SRP 3.7.1 annexe B | `PSD.ratio`, `PSD.halfBand` |
| Densité spectrale : bande | 0,3 à 24 Hz, limitée à la zone amplifiée du spectre | SRP annexe B (0,3 à 24 Hz) ; limite à 1,3 fois l'accélération à période nulle : choix EasyPipeStress | `PSD.lowest`, `PSD.highest` |
| Densité : retirage des phases | bandes sous 80 % de la cible | choix EasyPipeStress | `PSD.redraw` |
| Densité cible fiable | spectre reproduit à 20 % près | choix EasyPipeStress | `PSD.fitTolerance` |
| Phase forte (5 à 75 % d'Arias) | 6 s au moins | SRP 3.7.1 | `SRP.minStrong` |
| Durée totale, Nyquist (signaux importés) | 20 s, 50 Hz au moins | SRP 3.7.1 | `SRP.minDuration`, `SRP.minNyquist` |
| Sol immobile après un signal importé | 3 s | choix EasyPipeStress | `TRANSIENT.tail` |
| Nombre de jeux | 5 par défaut, 3 au moins | EN 1998-1 (3) ; SRP (4 en linéaire, plus en non linéaire) | `TRANSIENT.count`, `minCount`, `advised` |
| Moyenne des maxima | à partir de 7 jeux | EN 1998-1 § 4.3.3.4.3 ; SRP 3.7.1 | `TRANSIENT.meanFrom` |
| Spectre moyen des jeux jugé | à partir de 4 jeux | SRP 3.7.1, option 2 | `averageCheck` |

Les réglages purement numériques du générateur (20 itérations, 40 avec la
densité ; arrêt quand le maximum passe sous 1,15 et la moyenne sous 1,01 ;
harmoniques dès 0,75 fois la plus basse fréquence) n'ont pas de source : ils
ne changent que la vitesse de convergence et le tirage obtenu.

#### 8.1.3 Génération

Méthode de Gasparini et Vanmarcke [15], celle aussi de Levy et Wilkinson [21] :

- signal somme d'harmoniques à phases aléatoires (transformée de Fourier
  inverse), modulé par l'enveloppe, puis corrigé de sa dérive (vitesse et
  déplacement nuls en fin de signal) ;
- spectre de réponse du signal calculé par intégration exacte de l'oscillateur
  sous une excitation linéaire par morceaux [16], à l'amortissement des
  spectres (§ 8.1.8) ;
- amplitudes de Fourier corrigées par le rapport spectre demandé / spectre
  obtenu, interpolé en fréquence et borné à un facteur 3 par itération ;
- la correction n'étant pas monotone, le meilleur signal rencontré est gardé :
  d'abord le plus petit dépassement au-delà de 30 %, puis le plus petit manque
  de densité (§ 8.1.6), puis le spectre le plus près du spectre demandé en
  moyenne ;
- mise à l'échelle pour tenir le minimum de 90 %, les 9 fréquences de suite et
  la moyenne ; écrêtage des pics isolés (ils fixent seuls l'accélération
  maximale, donc le spectre aux hautes fréquences) ;
- **ajustement par ondelettes** dans le domaine temporel (méthode de Lilhanand
  et Tseng [23], reprise par Abrahamson [24], Hancock et al. [25] et Al Atik
  et Abrahamson [26]), décrit ci-dessous ;
- correction de dérive refaite (l'écrêtage et les ondelettes la font
  réapparaître), puis mise à l'échelle sur les critères de minimum ; un signal
  ajusté par ondelettes n'est jamais réduit, pour ne pas perdre de densité ;
- second tirage si le dépassement passe 30 % alors qu'il paraît évitable
  (troisième avec le contrôle de densité) ; le meilleur est gardé.

*Ajustement par ondelettes.* Après la correction en fréquence, le spectre du
signal oscille encore autour de la cible : quelques pour-cent en dessous à
certaines fréquences, 20 à 30 % au-dessus à d'autres, car corriger une
amplitude de Fourier modifie toutes les fréquences voisines. Les outils
industriels d'ajustement corrigent alors le signal dans le temps :

- à 50 fréquences par décade, de la bande utile au début de la zone rigide du
  spectre (là où il retombe à 1,2 fois l'accélération à période nulle), on
  relève l'instant et le signe de la réponse maximale de chaque oscillateur ;
- on ajoute à cet instant une ondelette brève (cosinus amorti) accordée sur sa
  fréquence, qui ne change presque que la réponse de cet oscillateur ; les
  amplitudes des ondelettes résolvent ensemble, par moindres carrés
  régularisés, l'écart à une bande admise : une réponse sous 1,04 fois la
  cible est remontée à 1,04, une réponse au-dessus de 1,2 fois est ramenée à
  1,2, une réponse entre les deux n'est pas touchée ;
- le signal est écrêté à 1,04 fois l'accélération à période nulle à chaque
  itération, ce qui fixe la zone rigide ; les itérations s'arrêtent à 3 %
  d'écart ou quand l'écart ne diminue plus, et le meilleur signal est gardé.

Le signal garde sa phase forte, sa forme non stationnaire et l'essentiel de
son contenu ; seule l'enveloppe de son spectre est resserrée. Le retard de la
réponse sur le centre de l'ondelette est calculé numériquement : la formule
approchée d'Al Atik et Abrahamson le sous-estime d'environ une période, ce qui
faisait dépasser la cible. Au-delà du début de la zone rigide, les ondelettes
ne sont pas utilisées : le spectre n'y dépend que de l'accélération maximale,
fixée par l'écrêtage.

Une bande plutôt qu'une valeur unique : ramener tout le spectre sur 1,04 fois
la cible retire de l'énergie partout où le signal dépassait un peu, sans que
le SRP le demande (il admet 0,9 à 1,3). Sur la ligne BM3, cela creusait la
densité spectrale vers 0,3 à 0,6 Hz : à ces fréquences, la densité d'un signal
de 9 s de phase forte ne repose que sur une ou deux raies de Fourier, et un
signal tombait à 0,18 fois la cible. Avec la bande admise, la densité des
signaux reste au niveau d'avant les ondelettes.

Sur un spectre que les signaux ne peuvent pas suivre,
les ondelettes peuvent creuser une fréquence en en gonflant une autre : si le
dépassement passe alors 30 % et que le signal d'avant les ondelettes dépassait
moins, c'est ce dernier qui est gardé.

Le code suit ces étapes (`drawAccelerogram` : `harmonicGrid`, `fitSpectrum`,
`clipPeaks`, `matchWavelets`, `rescale`, `finalCheck`). Les tirages sont à graine fixe : un même cas
sismique redonne les mêmes signaux. Les composantes d'un jeu sont tirées
indépendamment, et leur corrélation est contrôlée.

Le spectre du signal est lu aux pas de temps seulement : il est sous-estimé de
0,5 % au plus vers les hautes fréquences (recoupé par une intégration de
Newmark à pas fin), dans le sens de la sécurité.

#### 8.1.4 Bandes de fréquences

Trois bandes interviennent ; aucune ne dépend de la tuyauterie, sauf la
dernière, qui ne sert qu'aux avertissements.

- **Bande d'ajustement et de contrôle** : de la plus basse fréquence des
  spectres (0,1 Hz au moins) jusqu'à 50 Hz, même quand la coupure est plus
  basse. Contrôlé seulement jusqu'à la coupure, le spectre des signaux passait
  un peu sous la cible juste au-dessus (33 à 40 Hz), plus de 9 fréquences de
  suite. Le pas d'intégration reste fixé par la coupure (sa fréquence de
  Nyquist, 5 fois la coupure, dépasse 50 Hz).
- **Bande utile**, par direction, déduite de la forme du spectre seul. Un
  signal qui atteint le spectre à une fréquence g donne, à une fréquence f bien
  plus basse, une réponse quasi statique de l'ordre de S(g)·(f/g)²/3 au moins :
  un spectre qui décroît plus vite que f² vers les basses fréquences ne peut
  pas y être suivi. Une fréquence f est hors de la bande utile si
  S(f) < (1/3)·f²·max S(g)/g² pour g ≥ 2f et si le spectre y est plus raide
  que f² (pente log-log supérieure à 2) ; la bande utile commence au-dessus de
  la plus haute de ces fréquences. En dessous, le minimum et les 9 fréquences
  de suite restent contrôlés, mais ni la moyenne ni le dépassement ne sont
  comptés : sans cette distinction, l'excès inévitable aux basses fréquences
  suffisait à tenir la moyenne pendant que la bande des modes restait quelques
  pour-cent sous le spectre. Cette règle est un choix EasyPipeStress : les
  textes (SRP 3.7.1, R4.05.05 de Code_Aster, Nie et al. [22]) reconnaissent
  qu'un spectre peut ne pas être suivable, sans donner de critère. Sur les
  exemples, la bande utile commence à la première fréquence du spectre, sauf
  pour un spectre qui chute en f³ sous 2 Hz (à partir de 0,6 Hz) et un spectre
  à pic étroit (à partir de 2 Hz).
- **Bande où la tuyauterie répond**, connue seulement au calcul : à partir de
  la moitié de la première fréquence propre (EN 1998-1 § 3.2.3.1.2 : jusqu'à
  deux fois la première période). Le dépassement n'est signalé que là. Les
  signaux n'ont pas de contenu sous la plus basse fréquence des spectres :
  quand la moitié de la première fréquence propre y est inférieure, un
  avertissement demande de prolonger les spectres vers les basses fréquences.

#### 8.1.5 Compatibilité avec les spectres

Origine des critères : le guide de l'autorité de sûreté américaine, USNRC
SRP 3.7.1 révision 4 [20], § II.1.B, option 1, approche 2 (un jeu), et
option 2 (plusieurs jeux), relu sur le texte.

| SRP 3.7.1 rév. 4 | Application |
|---|---|
| Durée d'au moins 20 s, Nyquist ≥ 50 Hz | signaux générés : 20 s, pas de 3 ms au plus ; signaux importés : durée et Nyquist contrôlés, avertissement en dessous |
| Spectre calculé sur 100 fréquences par décade, de 0,1 à 50 Hz ou sur la bande d'intérêt | identique (§ 8.1.4) |
| Spectre à 5 % d'amortissement | à l'amortissement du cas, ou à celui auquel les spectres sont donnés (§ 8.1.8) |
| Jamais plus de 10 % sous le spectre ; au plus 9 fréquences de suite en dessous | identique |
| Jamais plus de 30 % au-dessus, sur la bande d'intérêt | visé sur la bande utile ; signalé quand le spectre ne peut pas être suivi |
| Densité spectrale sans creux (annexe B) | contrôlée (§ 8.1.6) |
| Composantes indépendantes : corrélation de 0,16 au plus | identique |
| Phase forte d'au moins 6 s | 8 à 10 s pour les signaux générés ; affichée, avertissement sous 6 s |
| Rapports V/A et AD/V² cohérents avec les séismes de contrôle (RG 1.208, annexe D) | calculés et affichés ; comparaison laissée à l'utilisateur, les valeurs dépendant du site |
| Pas de dérive du déplacement | vitesse et déplacement finaux nuls (correction refaite après l'écrêtage et les ondelettes) ; maxima affichés ; dérive possible en cours de signal (§ 8.7) |
| Option 2 (plusieurs jeux) : critères d'enveloppe et densité vérifiables sur la moyenne des jeux | spectre moyen des jeux affiché ; à partir de 4 jeux, minimum, 9 fréquences de suite et dépassement jugés sur lui, signal par signal en dessous ; densité jugée sur la moyenne des jeux. Les signaux générés tiennent en plus le minimum et les 9 fréquences signal par signal |
| Signaux enregistrés ou artificiels fournis | importés, contrôlés comme les signaux générés (§ 8.1.9) |

Le dépassement de 30 % n'est pas toujours tenable : palier très au-dessus de
l'accélération à période nulle (le signal qui atteint le palier a une
accélération maximale plus forte), front raide du spectre, amortissement faible
(1 à 2 %). Levy et Wilkinson [21] donnent un repère : un spectre dont
l'accélération à période nulle est inférieure au quart environ de son maximum
n'a pas de signal qui le suive. Le calcul est alors majoré aux fréquences
concernées ; un avertissement donne le rapport et sa fréquence.

Ce cas est signalé dès la saisie, avec le solveur temporel, sans attendre le
calcul : quand les jeux préparés en fond sont tous prêts, le dépassement est
relevé sur la bande utile du spectre (spectre moyen des jeux à partir de 4
jeux, pire signal en dessous), et un avertissement s'affiche sous les spectres
du cas et dans la barre d'état. Il conseille, pour un spectre de plancher,
d'importer l'accélération de plancher. Au calcul, le dépassement est jugé de
nouveau, sur la bande où la tuyauterie répond. Un critère a priori sur la
forme du spectre (repère de Levy et Wilkinson ci-dessus) a été écarté : sur
les exemples, il signale aussi des spectres que les signaux suivent bien.

**Caractéristiques des signaux.** Pour chaque signal : vitesse et déplacement
maximaux du sol (intégration par trapèzes), rapports V/A et AD/V², phase forte
de 5 à 75 % de l'intensité d'Arias, durée totale et fréquence de Nyquist. Le
calcul n'utilise que l'accélération : vitesse et déplacement sont des contrôles.

#### 8.1.6 Densité spectrale de puissance

SRP 3.7.1 rév. 4, annexe B [20] ; Nie, Xu et Braverman [22]. Contrôle
secondaire, qui détecte un manque d'énergie sur une bande de fréquences que
les critères sur le spectre de réponse laisseraient passer.

- *Densité cible*, compatible avec chaque spectre, par la procédure de l'annexe
  B : des signaux stationnaires sont tirés de la densité courante (phases
  aléatoires, 4096 points au pas de 5 ms), modulés par l'enveloppe de l'annexe
  (montée 1,4 s, phase forte 10,24 s, décroissance 7 s), et la densité est
  corrigée par (spectre cible / spectre moyen)², sur dix itérations de 10 à 100
  signaux, à l'amortissement des spectres. Elle ne dépend que du spectre :
  calculée une fois par spectre, en tâche de fond.
- *Densité d'un signal* : unilatérale, S₀ = 2|F|²/(2π·T_D) sur la phase forte
  (5 à 75 % de l'intensité d'Arias, extrémités adoucies), moyennée sur ±20 %
  autour de chaque fréquence.
- *Critère* : la moyenne des densités des jeux, pour chaque direction, atteint
  au moins 70 % de la densité cible (option 2) ; le pire signal est affiché
  pour information. Bande : de 0,3 Hz (ou du début de la bande utile) à 24 Hz
  au plus, sans dépasser la fin de la zone amplifiée du spectre (où il retombe
  à 1,3 fois l'accélération à période nulle : la réponse n'y dépend plus que de
  l'accélération maximale), la moyenne sur ±20 % restant dans la bande des
  signaux.
- *Génération* : un creux de densité vient du tirage des phases (énergie qui
  tombe hors de la phase forte), pas des amplitudes, réglées sur le spectre de
  réponse. Pendant l'ajustement, les phases des raies d'une bande sous 80 % de
  la densité cible sont tirées à nouveau. Le spectre de réponse reste le
  critère principal (§ 8.1.3).
- *Densité cible non établie* : quand les signaux tirés de la densité cible ne
  reproduisent pas le spectre à 20 % près dans la bande contrôlée (spectre non
  physique, marche brutale), le contrôle n'est pas fait pour cette direction ;
  le tableau de compatibilité l'indique par un tiret.

#### 8.1.7 Nombre de jeux et dépouillement

Le nombre de jeux est choisi dans l'onglet Projet : 5 par défaut, 3 au minimum
(EN 1998-1). L'USNRC SRP 3.7.1 en demande 4 au moins pour un calcul linéaire et
plus de 4 pour un calcul non linéaire : en dessous (4 sans support à contact,
5 avec), un avertissement le signale, dès la saisie et avec les résultats, et
rappelle la règle de dépouillement (EN 1998-1 § 4.3.3.4.3, SRP 3.7.1) : avec
moins de sept jeux, la valeur la plus défavorable ; à partir de sept, la
moyenne des maxima. Cette règle s'applique à tous les modèles : identique au
SRP en non linéaire, plus sévère en linéaire, où le SRP permet la moyenne.

Un calcul à un seul jeu n'est possible qu'avec des signaux importés (fichier
d'un seul jeu). Il est accepté mais déconseillé, et l'avertissement le dit,
sous la liste des jeux importés et avec les résultats : le résultat dépend d'un
seul signal par direction, et le SRP 3.7.1 (option 1) ne l'admet que si ce
signal tient à lui seul tous les critères. La densité spectrale est alors
jugée sur ce seul signal, sans la compensation entre jeux du critère sur la
moyenne, et pas du tout quand la densité cible ne peut pas être établie (§ 8.1.6).
Choix révisable : QUESTIONS § 3 bis (B).

#### 8.1.8 Amortissement des spectres

Par défaut, les spectres saisis sont supposés donnés à l'amortissement du cas,
qui est aussi celui des modes. Le SRP ajuste les signaux au spectre à 5 % puis
calcule la structure avec son propre amortissement : champ du cas « Spectres
saisis donnés à un autre amortissement ». Rempli, les signaux sont ajustés et
contrôlés à cette valeur, et chaque mode est calculé avec l'amortissement du
cas.

#### 8.1.9 Signaux importés et export

Pratique industrielle : les signaux sont souvent une donnée d'entrée, fournie
par le génie civil (signaux de plancher, signaux recalés sur des
enregistrements). Choix du cas « Accélérogrammes : importés » : fichiers texte
ou CSV, une colonne de temps à pas constant puis une colonne par direction
(repère global), un ou plusieurs jeux par fichier (en-tête t;X1;Y1;Z1;X2…),
accélérations en g, m/s², cm/s² ou mm/s² (converties en g). Lecture :
`src/core/records.js`.

- Les jeux sont rangés dans le fichier de projet ; leur nombre remplace celui
  du projet (règle des 7 calculs inchangée).
- Les signaux sont appliqués tels quels, multipliés par le coefficient du
  niveau ; le calcul dure jusqu'à la fin du plus long signal, plus 3 s de sol
  immobile (oscillations libres).
- Ils sont contrôlés comme les signaux générés : spectre par signal et moyen,
  densité, phase forte, durée, Nyquist, corrélation entre composantes. Une
  direction sans spectre n'est pas contrôlée (avertissement).
- Les signaux générés s'exportent au même format (bouton de la carte du calcul
  temporel) et se réimportent tels quels : export puis import donnent le même
  calcul (efforts à 1 % près, seules les 3 s d'oscillations libres diffèrent ;
  `tests/records.test.mjs`).

#### 8.1.10 Résultats sur les exemples

Avec 5 jeux, à 5 % d'amortissement, sur la bande utile des spectres que les
signaux peuvent suivre : moyenne des rapports de 1,04 à 1,10 ; dépassement de
1,20 à 1,30 (1,31 sur une direction) ; jamais plus de 9 fréquences de suite
sous le spectre, et le plus souvent 1 à 6 ; accélération maximale du signal égale à 1,04 fois
l'accélération à période nulle ; vitesse et déplacement finaux nuls. Avant
l'ajustement par ondelettes (décembre 2026), le dépassement atteignait 1,43 et
les plages sous le spectre allaient jusqu'à 9 fréquences sur presque tous les
exemples ; le déplacement final pouvait atteindre plusieurs mètres.

Densité spectrale : la moyenne des jeux atteint 0,83 à 1,08 fois la densité
cible pour neuf cas sur dix où le contrôle s'applique ; le pire signal descend
à 0,60. La part des signaux qui tiennent 70 % à eux seuls est de 93 % (95 %
avant les ondelettes). La ligne BM3, spectre de plancher très pointu à 1 %
d'amortissement que les signaux ne peuvent pas suivre, reste en dessous (0,58,
contre 0,60 avant) ; un avertissement le signale. Sans
le retirage des phases dans le générateur, la moyenne des jeux descendrait à
0,47 sur certains exemples.

Effet des ondelettes sur le calcul temporel : efforts sismiques de +1,5 % à
+6 % en médiane sur quatre exemples, le spectre des signaux étant plus
régulièrement au-dessus de la cible (aucune plage sous elle). La génération
prend environ 1,3 fois plus de temps, en tâche de fond dès la saisie du
séisme.

Les écarts restants avec le SRP et les améliorations prévues sont listés dans
`docs/validation/pistes-solveur-temporel.md`, § 3.8. L'organisation du code
est décrite dans `docs/ARCHITECTURE-TEMPOREL.md`.

### 8.2 Modèle dynamique réduit

Le séisme part de chaque état statique calculé (à froid, en service). Pour
chacun, le système « de base » est la tuyauterie dans cet état : supports
linéaires, dispositifs auto-bloquants, et contacts tels qu'ils sont — un appui
en contact y est un ressort, un jeu ouvert n'y figure pas. C'est le système
réel avant séisme : ses modes portent l'amortissement modal du cas, et tant
qu'aucun contact ne change d'état le calcul est exactement linéaire. Quand un
contact change d'état, l'amortissement suit (§ 8.3). Deux états
qui laissent les mêmes contacts actifs partagent le même système. Sa raideur prend le
module choisi pour les analyses dynamiques (à froid par défaut, § 3.1), quel que
soit l'état de départ.

Les modes propres affichés avec ce solveur (carte « Analyse modale », onglet
« Modes propres », vue 3D, note de calcul, export) sont ceux de ces systèmes
de base, un jeu par configuration de départ : ce sont les modes du calcul. Les
modes « tous supports à contact actifs » du calcul spectral n'y figurent pas.
Entre deux changements d'état, la tuyauterie a bien des fréquences propres,
celles de sa configuration du moment ; elles ne sont ni recalculées ni
affichées, le changement de configuration étant porté par les efforts de
contact (ci-dessous).

Le mouvement est projeté sur une base réduite (méthode des vecteurs de Ritz
dépendant du chargement, Wilson, Yuan et Dickens [18]) :

- les modes propres du système de base jusqu'à la fréquence de coupure ;
- un vecteur de correction statique par direction d'excitation (réponse
  statique à M·r, privée de sa part modale) : c'est l'équivalent exact de la
  masse manquante ;
- par contact, une suite de vecteurs w₁ = K⁻¹·b, wⱼ₊₁ = K⁻¹·M·wⱼ (b : force
  unité au contact), qui restitue la souplesse locale de la tuyauterie puis sa
  réponse aux hautes fréquences.

La base est orthonormée par rapport à la masse et diagonalise la raideur : le
système réduit est un ensemble d'oscillateurs découplés, que seuls les contacts
couplent. Un contact qui quitte son état de départ agit par l'écart de son
effort au ressort linéaire du système de base (méthode des pseudo-forces).

**Efforts tirés de l'équilibre.** Les déplacements sont ceux de la base réduite.
Les efforts dans la tuyauterie et sur les supports ne sont pas pris comme K·u,
mais comme la réponse statique à l'ensemble des charges du moment (sol,
contacts, inertie, amortissement) :

    K·u = P − Σᵢ M·vᵢ·(vᵢᵀ·P − ωᵢ²·qᵢ)

où vᵢ, ωᵢ et qᵢ sont les vecteurs de la base, leurs pulsations et leurs
coordonnées, et P les charges du sol et des contacts (méthode des accélérations
modales). Pour un mode propre, les deux écritures sont égales. Pour un vecteur
de Ritz, qui n'est qu'une approximation, K·u multiplie l'erreur de déplacement
par la raideur du support : 10⁻⁶ mm sur un ancrage rigide (10¹⁰ N/mm) font
10 kN. Entre la révision de décembre 2026 et cette correction, des réactions
d'ancrage de lignes à contacts étaient ainsi surestimées, de 3 à 10 fois sur
certaines composantes du collecteur ; les efforts et moments dans les tubes ne
l'étaient pas. Elles sont maintenant à moins de 1 % du plus grand effort sur
support, par rapport à un calcul avec tous les modes, sur tous les exemples
livrés (3 % sur un essai où butées et appuis simples battent ensemble). Le test
`tests/transient-reactions.test.mjs` refait cette comparaison à chaque fois.

**Pourquoi une suite de vecteurs par contact.** Un choc sur une butée raide
dure de l'ordre de la milliseconde, soit 500 à 1000 Hz : bien au-delà de la
coupure sismique. Avec les seuls modes sous la coupure et une correction
statique, ni l'effort de choc ni les efforts qu'il propage dans la tuyauterie
ne sont convergés. Chaque suite est donc allongée jusqu'à ce que ses vecteurs
couvrent six fois la fréquence de contact (fréquence du dernier vecteur :
quotient de Rayleigh), dans la limite de 32 vecteurs par contact. Écart avec
une base contenant tous les modes du maillage, en moyenne quadratique sur les
grandeurs d'au moins un dixième du maximum :

| Collecteur de validation (5 contacts) | Vecteurs | Effort de choc (écart maximal) | Efforts normaux | Efforts tranchants | Moments |
|---|---|---|---|---|---|
| ancien critère (97 % de la masse du nœud, 12 vecteurs au plus) | 75 | 49 % | 24 % | 16 % | 2 % |
| critère actuel | 173 | < 0,1 % | 2 % | 0,8 % | 0,1 % |
| tous les modes | 441 | — | — | — | — |

L'ancien critère ne regardait que la masse du nœud de contact. Le plus grand
effort de choc était juste (0,9 %), mais deux autres étaient surestimés de 40 et
49 %, et des efforts normaux secondaires étaient sous-estimés, jusqu'à 55 %.

**Raideur de contact.** Un support « rigide » est une pénalité numérique
(≥ 10¹⁰ N/mm, § 1.6) : un choc y durerait quelques microsecondes, sans réalité
physique. Sous séisme, un contact rigide reçoit la raideur usuelle d'un support
rigide, 1,75·10⁶ N/mm (10⁷ lb/in), l'effort statique de départ étant conservé.
Une raideur saisie est respectée. L'effort de choc dépend directement de cette
raideur : donner aux supports qui choquent leur raideur réelle.

### 8.3 Intégration

**Partie linéaire : exacte.** Chaque coordonnée de la base est un oscillateur
sous un chargement qui varie linéairement sur le pas. Sa réponse a une forme
fermée (Nigam et Jennings [16], analyse modale rapide de Wilson [19]) : il n'y a
ni amortissement numérique, ni allongement des périodes, quel que soit le pas.

**Contacts.** L'écart ΔF de l'effort d'un contact au ressort du système de base
est appliqué à sa valeur moyenne sur le pas, F̄ = (ΔF₀ + ΔF₁)/2. Son travail est
alors exactement l'énergie prise ou rendue par le ressort tant que le contact
reste sur la même branche de sa loi : le schéma ne crée pas d'énergie et reste
stable pour toute raideur. Le pas se résout dans l'espace des contacts : la
zone de chaque contact est supposée, un petit système (autant d'inconnues que
de contacts) donne les efforts, et l'hypothèse est contrôlée jusqu'à cohérence.
Les zones sont corrigées toutes ensemble pendant huit itérations, puis une
seule à la fois, la première incohérente (règle de Murty [27], qui exclut les
cycles).

**Amortissement : celui des modes du moment.** Quand un contact quitte son état
de départ, les modes de la tuyauterie ne sont plus les mêmes, et le taux du cas
doit s'appliquer aux nouveaux. C'est la règle de la méthode ADAMOS, qui les
recalcule à chaque changement d'état. Sans les recalculer, elle s'écrit

    C = f(K),   f(ω²) = 2·ξ(ω)·ω

où K est la raideur réduite de la configuration du moment : f appliquée à une
matrice donne à chacun de ses modes l'amortissement f(ω²). La fonction est
ajustée une fois par cas, sur une somme de sept fractions,

    f(x) ≈ Σₚ aₚ·x/(x + sₚ²)

et chaque fraction se calcule exactement pour toute configuration (formule de
Woodbury) avec un petit système, à autant d'inconnues que de contacts ayant
changé d'état. Les systèmes sont gardés par configuration. L'amortissement
C·q̇ est appliqué en effort constant sur le pas fin, à la vitesse moyenne prévue
sur ce pas ; les autres termes restent exacts.

- *Précision de la loi* : 1,6 % du taux de 0,2 à 2000 Hz pour un taux constant.
  Pour le taux variable (§ 8.1.8), quatre fractions sont ajoutées autour des
  changements de pente ; l'écart y atteint localement 15 % du taux.
- *Précision sur une oscillation libre* (ligne en l'air, 0,5 à 2 Hz) : taux
  obtenu entre 0,99 et 1,00 fois le taux saisi.
- *Vérification* : à 5 % d'amortissement, 0,8 % d'écart médian avec la méthode
  ADAMOS de PIPESTRESS sur des butées à jeu et sur des appuis simples qui
  décollent (`validation/comparaison-adamos.md`).

*Règle précédente.* Jusqu'en décembre 2026, l'amortissement restait celui des
modes de la configuration de départ. Une ligne décollée de ses appuis gardait
donc l'amortissement, trop fort pour elle, de la ligne posée : face à
PIPESTRESS, l'effort total des appuis était sous-estimé de 26 à 36 % et le
soulèvement de 29 %, sur un cas à fort séisme vertical. À l'inverse, un choc sur
une butée ouverte au départ n'était pas amorti, et son effort surestimé de 14 à
19 %.

**Pas de temps.** Un vingtième de la période de coupure (1,5 ms à 33 Hz). Tant
que tous les contacts sont dans leur état de départ, le résultat est exact à ces
instants ; le pas ne joue que sur la lecture des pics (1,2 % au plus, pour une
sinusoïde à la coupure). Ce pas est bien trop long pour un choc : dès qu'un
contact quitte son état de départ, l'intervalle est repris avec un pas fin d'un
quarantième de la période de contact (raideur du contact sur la masse qu'il met
en jeu), gardé jusqu'à deux intervalles après son retour. Sur le collecteur,
l'écart avec un calcul de référence (pas fins cinq fois plus courts) est de
0,1 % en moyenne quadratique ; au plus, 0,4 % sur les efforts, chocs compris, et
0,2 % sur les moments (grandeurs d'au moins un dixième du maximum).

**Bilan d'énergie.** Le seul écart possible vient des pas où un contact change de
branche. Il est cumulé, rapporté à la plus grande énergie de la réponse, affiché
avec les résultats et signalé au-delà de 2 % (choix EasyPipeStress) ; 0,05 % sur
le collecteur.

**Dépouillement.** Les grandeurs suivies (déplacements, efforts dans les
éléments, efforts sur les supports, en repères global et local) sont évaluées à
la fin de chaque pas, à huit instants par intervalle pendant les chocs et à
l'instant du pic de chaque effort de contact. Sur un bloc d'états voisins,
chaque coordonnée reste dans un intervalle connu, donc chaque grandeur aussi :
celles qui ne peuvent pas dépasser les extrêmes déjà trouvés sont écartées sans
être calculées. Le résultat est celui du calcul complet.

*Schéma précédent.* Jusqu'en décembre 2026, l'intégration était un schéma
HHT-α (α = −0,05) au dixième de la période de coupure, avec des pas fins au
seul voisinage des changements d'état. Face à la même référence, il s'écartait
de −9 à +13 % sur certains efforts d'une ligne sans contact à modes élevés
(SDLL14) et de −8 à +16 % sur ceux du collecteur.

### 8.4 Résultat et cumul

Pour chaque grandeur, le résultat est le maximum en valeur absolue de sa
variation autour de l'état de départ : enveloppe des états de départ, puis
règle de dépouillement des jeux (§ 8.1). Il est sans signe et se cumule au
poids dans les équations du code exactement comme une réponse spectrale.

Les tableaux d'efforts sur supports, d'efforts internes et de déplacements
présentent des totaux : état statique plus séisme. Avec une réponse spectrale,
le total est l'état ± l'enveloppe. Ici, les variations minimale et maximale de
chaque grandeur sont gardées avec leur signe, pour chaque état de départ, et le
total affiché est celui du séisme parti de l'état combiné : « poids + séisme »
vient du départ à froid, « poids + dilatation + séisme » du départ en service.
Un appui simple n'y apparaît donc jamais en traction, et un jeu ouvert à froid
mais fermé en service n'y reçoit pas, en service, le choc qu'il reçoit à
froid. Les équations du code gardent l'enveloppe sans signe, tous états
confondus.

Le coefficient d'un niveau de critère multiplie les accélérogrammes. Avec des
supports à contact, la réponse n'est pas proportionnelle : chaque coefficient
distinct est calculé. Sans contact, un seul calcul est mis à l'échelle.

Chaque jeu est un calcul indépendant. Dans l'application, les jeux sont confiés
à des tâches de fond (Web Workers), menées de front : la page reste utilisable
et l'attente est celle d'un jeu ou deux. Hors navigateur (tests), ils
s'enchaînent ; les résultats sont identiques.

### 8.5 Séisme rejoué à l'écran

Dans l'application, le mouvement du premier jeu d'accélérogrammes est
enregistré pour chaque état de départ : les coordonnées de la base réduite et
l'effort de chaque contact, toutes les 2 ms environ, et un pas fin sur quatre
(dix images par période de contact) tant qu'un contact est hors de son état de
départ. Au-delà d'une taille limite (`TRANSIENT.frameValues`), les images
détaillées s'arrêtent et le reste est enregistré toutes les 2 ms ; le calcul
n'en dépend pas. Le mode d'affichage « Séisme animé » le
rejoue : la tuyauterie est dessinée à son déplacement total, état statique de
départ plus mouvement sismique, u(t) = u₀ + Σ qᵢ(t)·vᵢ, les coordonnées étant
interpolées entre deux images.

Les butées des supports à contact sont dessinées en retrait du tube, du jeu
multiplié par l'amplification de la déformée : le tube déformé touche la butée
à l'écran quand le contact a lieu dans le calcul. L'amplification
proposée est limitée pour que le plus grand jeu dessiné ne dépasse pas les trois
quarts du diamètre du tube, sans descendre sous le cinquième de sa valeur
habituelle ; le curseur permet de l'augmenter. Une butée active passe en
rouge, avec son effort ; une fin de course de support à ressort est repérée
sur une réglette, dont l'index suit le tube. Un choc dure une milliseconde :
la lecture se fait au ralenti (jusqu'à 1/200), et une commande place la
lecture quelques millisecondes avant le choc suivant.

Chaque niveau de séisme a son animation. Deux niveaux de même coefficient
partagent le même enregistrement ; sans support à contact, un niveau déduit
d'un autre par proportionnalité rejoue le même mouvement, mis à l'échelle.

Ce qui est rejoué est un tirage, pas le résultat : les valeurs dépouillées
(§ 8.4) sont l'enveloppe ou la moyenne de tous les jeux et de tous les états
de départ. L'effort affiché à une butée est celui de l'image la plus proche ;
le maximum exact du choc est celui du tableau des contacts.

### 8.6 Contrôles

Tests automatiques (`tests/transient.test.mjs`) :

- intégration exacte de l'oscillateur ; compatibilité, accélération maximale,
  durée de phase forte et indépendance des accélérogrammes ; critères recalculés
  sur une série de 16 tirages (minimum, plages sous le spectre, moyenne,
  dépassement, fréquences hors grille) ; spectre de réponse recoupé par une
  intégration de Newmark ; spectre trop raide aux basses fréquences : critères
  tenus sur la bande utile ; spectre qui ne peut pas être suivi : dépassement
  signalé ;
- réponse harmonique d'un oscillateur ; choc d'une masse sur une butée raide
  (effort maximal analytique à 2 %) ;
- base réduite orthonormée, souplesse statique exacte au contact ; efforts d'un
  choc comparés à ceux d'une base contenant tous les modes (5 % sur les efforts,
  2 % sur les moments, 1 % sur l'effort de choc) ;
- schéma d'intégration (`tests/integration.test.mjs`) : partie linéaire
  indépendante du pas (10⁻⁹), énergie conservée avec un contact dont la raideur
  n'est pas résolue par le pas, état des contacts toujours trouvé sur 60 systèmes
  tirés au hasard (2 à 8 contacts), bilan d'énergie qui se réduit avec le pas,
  recherche des extrêmes identique au calcul complet ;
- modèle linéaire : le calcul temporel recoupe le calcul spectral (médiane des
  rapports entre 0,95 et 1,25 pour l'enveloppe de trois jeux) ;
- appui simple qui reste en contact : réponse égale à celle du même tuyau tenu
  dans les deux sens (0,2 %) ; séisme fort : décollement et retombée ;
- coefficients de niveau : proportionnalité sans contact, recalcul avec ;
- cœur du solveur sur quatre cas de validation de Code_Aster résolus par
  recombinaison modale avec chocs (`tests/aster.test.mjs`) : masse-ressort
  lancée contre une butée (SDND101, effort de choc analytique à 0,01 %),
  masse-ressort à jeu sous accélération d'appui sinusoïdale (SDND102, huit
  déplacements tabulés à 0,8 %), masse-ressort à butée raide sous effort
  sinusoïdal (SDND121, 70 chocs en 4 s : instants du premier et du dernier
  choc à 3·10⁻⁶ s au pas du document, bilan d'énergie à 0,002 J), barre libre
  lancée contre une barre encastrée (SDNL111, solution exacte des ondes à
  0,4 % du plus grand déplacement) ;
- base réduite et contacts sur deux références publiées, rejouées sur des
  modèles de poutres (`tests/contact-references.test.mjs`) : poutre encastrée
  heurtant un appui élastique à mi-portée (Salmon, Verma et Youtsos 1985 :
  effort de choc à 0,1 % et moment à 0,5 % de la solution publiée pour
  k = 10⁴ ; à 1 % des mêmes calculs avec tous les modes de k = 10⁴ à 10⁶), console à butées à jeu sous accélération du sol (problème d'essai
  de la méthode des pseudo-forces, repris dans BNL-66292 : déplacements dans
  la précision de lecture de la courbe de référence) ;
- calcul en deux temps (tâches de fond) identique au calcul direct ;
- mouvement enregistré : images dans l'ordre du temps, déplacement de départ
  de chaque contact égal à celui de l'état statique ; à chaque instant rejoué,
  un appui simple est actif si et seulement si le tube est à son niveau.

### 8.7 Limites

- Le cœur du solveur est comparé à quatre cas documentés de Code_Aster
  (§ 8.6). Le solveur complet l'est à la méthode ADAMOS de PIPESTRESS sur une
  ligne DN200 horizontale, avec butées à jeu puis appuis qui décollent
  (`docs/validation/comparaison-adamos.md`) : 0,8 % d'écart médian à 5 %
  d'amortissement. Il l'est aussi sur une ligne à trois dérivations, avec une à
  quatre butées (`docs/validation/comparaison-complexe.md`) : 0,2 à 1,4 % en
  médiane, efforts des butées à 3,3 % près. Au droit d'une butée, les moments
  dépendent des modes élevés que chaque logiciel garde : ceux de l'application
  vont jusqu'au double, du côté prudent. Une réaction d'ancrage reste
  inexpliquée (QUESTIONS § 3 quater). Les pistes sont dans
  `docs/validation/pistes-solveur-temporel.md`.
- Le générateur d'accélérogrammes n'a été comparé à aucun autre : seuls ses
  critères sont contrôlés. Des accélérogrammes fournis peuvent être importés
  (§ 8.1) : c'est la voie d'une comparaison avec un autre logiciel sur les
  mêmes signaux. Format texte ou CSV à pas constant seulement (pas de lecture
  directe des formats d'enregistrements, PEER AT2 par exemple) ; les jeux
  importés alourdissent le fichier de projet (environ 0,2 Mo par jeu de 20 s
  au pas de 5 ms) et peuvent dépasser la mémoire du navigateur réservée à la
  sauvegarde automatique : enregistrer le projet en fichier.
- Densité spectrale de puissance (§ 8.1) : jugée sur la moyenne des jeux (ce
  que le SRP 3.7.1 admet avec plusieurs jeux) ; un signal isolé peut descendre
  sous 70 %. Non garantie pour un spectre que les signaux ne peuvent pas suivre ;
  signalée quand elle n'est pas tenue. Contrôlée jusqu'à 24 Hz au
  plus. Densité cible non établie pour un spectre non physique : contrôle non
  fait pour cette direction. La génération prend environ deux fois plus de
  temps (40 itérations au lieu de 20), en tâche de fond dès la saisie du
  séisme.
- Le déplacement du sol intégré peut dériver en cours de signal (il revient à
  zéro à la fin ; avant la correction refaite après l'écrêtage, il pouvait
  finir à plusieurs dizaines de centimètres, voire quelques mètres). Sans effet sur le calcul, qui n'utilise que l'accélération ;
  à corriger avant tout usage des signaux en déplacement imposé.
- Corrélation entre composantes : contrôlée sans décalage (0,16 au plus). Avec
  un décalage de ±2,7 s, le maximum mesuré sur 8 jeux est de 0,27 : c'est le
  niveau attendu de signaux indépendants.
- Amortissement faible : la phase forte ne dure qu'une dizaine de secondes, et
  les harmoniques sont espacées de 0,03 à 0,04 Hz. Le critère de richesse de
  Levy et Wilkinson [21] (espacement relatif inférieur à 2ξ) n'est tenu qu'à
  partir de 0,4 Hz à 5 %, 1 Hz à 2 % et 2 Hz à 1 % d'amortissement ; en dessous,
  le spectre des signaux est plus irrégulier entre les fréquences contrôlées.
- Le spectre des signaux est en moyenne 4 à 10 % au-dessus du spectre demandé
  sur la bande utile : l'ajustement par ondelettes le maintient entre 1,04 et
  1,2 fois la cible, pour tenir les critères de minimum sans retirer d'énergie
  aux signaux (§ 8.1.3). C'est une marge du côté de la sécurité.
- La base réduite laisse un écart sur les efforts de haute fréquence qu'un choc
  propage : sur le collecteur, 2 % en moyenne et 11 % au plus sur des efforts
  normaux secondaires (§ 8.2). Au-delà, c'est la finesse du maillage qui limite
  la représentation de ces ondes.
- Un problème à chocs est sensible aux détails du calcul : deux calculs
  également légitimes (bases différentes, pas différents) s'écartent de
  quelques pour-cent sur les maxima. C'est la raison d'être des jeux multiples.
  À très faible amortissement, des chocs répétés deviennent chaotiques : à
  0,5 %, sur la ligne « NL-ADAMOS », multiplier le séisme par 1,0001 fait passer
  un effort de choc de 25 à 34 kN. À 5 %, il varie de moins de 1 %.
- Amortissement variable avec la fréquence : hors de l'état de départ des
  contacts, le taux appliqué s'écarte de la loi saisie, de 15 % au plus autour
  des changements de pente (§ 8.3).
- L'effort de choc dépend de la raideur du contact et de la finesse du
  maillage près du contact ; aucun amortissement propre au choc n'est ajouté à
  celui des modes.
- Le spectre du cas est supposé donné à l'amortissement du cas, sauf si un
  autre amortissement est indiqué pour les spectres (§ 8.1) ; avec la loi
  d'amortissement variable et sans cette indication, l'accélérogramme est
  ajusté à cette loi.
- Rapports V/A et AD/V² : calculés, non jugés (les valeurs caractéristiques
  dépendent des séismes de contrôle du site, RG 1.208 annexe D).
- Mouvements différentiels d'ancrages et frottement sous séisme : non traités.
- Le résultat, sans signe, se cumule au poids comme une réponse spectrale : la
  variation de l'effort de dilatation quand un contact s'ouvre sous séisme y
  est comptée comme un effort sismique, ce qui est majorant.

## Références

1. J. S. Przemieniecki, *Theory of Matrix Structural Analysis*, McGraw-Hill, 1968.
2. L. C. Peng, T.-L. Peng, *Pipe Stress Engineering*, ASME Press, 2009.
3. E. C. Rodabaugh, H. H. George, « Effect of internal pressure on flexibility and stress-intensification factors of curved pipe or welding elbows », *Trans. ASME* 79, 1957 ; A. R. C. Markl, « Fatigue tests of piping components », *Trans. ASME* 74, 1952.
4. M. W. Kellogg Co., *Design of Piping Systems*, 2ᵉ éd., Wiley, 1956.
5. B. T. Smith et al., *Matrix Eigensystem Routines – EISPACK Guide*, Springer, 1976 ; JAMA (domaine public).
6. A. Der Kiureghian, « A response spectrum method for random vibration analysis of MDF systems », *Earthquake Eng. Struct. Dyn.* 9, 1981.
7. U.S. NRC, Regulatory Guide 1.92 rév. 3, *Combining modal responses and spatial components in seismic response analysis*, 2012.
8. ASCE/SEI 4-16, *Seismic Analysis of Safety-Related Nuclear Structures*, 2017.
9. AFCEN, *RCC-M – Règles de conception et de construction des matériels mécaniques des îlots nucléaires REP*, Section I, sous-sections B, C, Annexe Z I.
10. ASME Boiler & Pressure Vessel Code, Section III, Division 1, Subsections NB, NC (NB-3600, NC-3600) et Appendix N.
12. EN 13480-3:2017 (F), version 1 (décembre 2017), *Tuyauteries industrielles métalliques – Partie 3 : conception et calcul*, article 12 et annexe H.
13. ASME B31.3-2012 (révision de l'ASME B31.3-2010), *Process Piping*, §302.3, §304, §319, §320, Appendix D et Appendix S (exemples 1 et 2).
14. SNCT, *CODETI 2006 – Code de construction des tuyauteries industrielles*, Division 1, partie C, section C3 « Analyse et critères d'acceptation ».
11. WRC Bulletin 300, *Technical position on damping values for piping*, 1984 ; NUREG-1061, 1985.
15. D. A. Gasparini, E. H. Vanmarcke, *Simulated earthquake motions compatible with prescribed response spectra* (SIMQKE), MIT, R76-4, 1976.
16. N. C. Nigam, P. C. Jennings, « Calculation of response spectra from strong-motion earthquake records », *Bull. Seismol. Soc. Am.* 59, 1969.
17. EN 1998-1:2004, *Eurocode 8 – Calcul des structures pour leur résistance aux séismes – Partie 1*, § 3.2.3.1.2 et 4.3.3.4.3.
18. E. L. Wilson, M.-W. Yuan, J. M. Dickens, « Dynamic analysis by direct superposition of Ritz vectors », *Earthquake Eng. Struct. Dyn.* 10, 1982.
19. E. L. Wilson, *Three-Dimensional Static and Dynamic Analysis of Structures*, Computers and Structures Inc., 3ᵉ éd., 2002, chap. 18 « Fast Nonlinear Analysis ».
20. USNRC, NUREG-0800, *Standard Review Plan*, section 3.7.1 « Seismic Design Parameters », révision 4, décembre 2014 (ML14198A460), § II.1.B et annexes A et B.
21. S. Levy, J. P. D. Wilkinson, « Generation of artificial time-histories, rich in all frequencies, from given response spectra », *Nuclear Engineering and Design* 38, 1976, p. 241-251.
22. J. R. Nie, J. Xu, J. I. Braverman, « Development of target power spectral density functions compatible with design response spectra », ASME PVP2015-45243, 2015.
23. P. Lilhanand, W. S. Tseng, « Development and application of realistic earthquake time histories compatible with multiple-damping design spectra », *Proc. 9th World Conf. Earthquake Eng.*, Tokyo-Kyoto, 1988, vol. II, p. 819-824.
24. N. A. Abrahamson, « Non-stationary spectral matching », *Seismological Research Letters* 63(1), 1992, p. 30 (programme RSPMATCH).
25. J. Hancock, J. Watson-Lamprey, N. A. Abrahamson, J. J. Bommer, A. Markatis, E. McCoy, R. Mendis, « An improved method of matching response spectra of recorded earthquake ground motion using wavelets », *Journal of Earthquake Engineering* 10, 2006, p. 67-89.
26. L. Al Atik, N. A. Abrahamson, « An improved method for nonstationary spectral matching », *Earthquake Spectra* 26(3), 2010, p. 601-617.
27. K. G. Murty, « Note on a Bard-type scheme for solving the complementarity problem », *Opsearch* 11, 1974, p. 123-130.
