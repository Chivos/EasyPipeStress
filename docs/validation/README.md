# Validation : comparaisons avec un logiciel établi

## Ce qui est validé, et par quoi

| Calcul | Contre-calcul ou intégration indépendante | Cas publiés | Logiciel de référence |
|---|---|---|---|
| Statique linéaire, modes, séisme spectral | solutions analytiques | NUREG/CR-1677, Hovgaard, SSLL106, Kleinlogel… | oui, dont un collecteur à trois dérivations |
| Statique non linéaire | solutions analytiques | SSND116 | oui |
| Solveur temporel avec chocs | émulation d'ADAMOS, ligne simple et ligne « COMPLEXE » | quatre cas de Code_Aster | oui, ligne simple ; ligne « COMPLEXE » : oui sans butée, **à relancer** avec butées |
| Contraintes RCC-M classe 2 | oui, exact | — | oui, dont la ligne « COMPLEXE » ; solveur temporel : oui sans butée |
| Contraintes ASME B31.3 | oui, exact | annexe S, exemples 1 et 2 | oui, ligne « COMPLEXE » |
| Contraintes EN 13480-3 | oui, exact | — | **à relancer** |
| Contraintes CODETI | oui, exact | — | **à relancer** |

« À relancer » : un premier passage s'est arrêté ; les jeux de données `cx-*.fre`
sont corrigés, ou d'autres réglages sont à essayer (butées). Résultats de la
ligne « COMPLEXE » : [comparaison-complexe.md](comparaison-complexe.md). Le
contre-calcul est décrit dans [THEORIE.md](../THEORIE.md) § 5.1.

## Jeux de données et outils

Jeux de données pour le logiciel de comparaison et valeurs attendues calculées
par l'application, d'abord pour valider le solveur non linéaire
(§ 7 de [THEORIE.md](../THEORIE.md)). Les cinq premiers jeux de données ont été exécutés ;
résultats dans [comparaison.md](comparaison.md) (cas « NL-APPUI-JEU », sans et
avec frottement), [comparaison-jeux-seisme.md](comparaison-jeux-seisme.md) et
[comparaison-collecteur.md](comparaison-collecteur.md). Le jeu groupé
`nl-essais.fre` a été exécuté en deux passages (collecteur, puis ligne des
réductions seule) : résultats dans [comparaison-essais.md](comparaison-essais.md).
Le solveur temporel est comparé à la méthode ADAMOS dans
[comparaison-adamos.md](comparaison-adamos.md).

| Fichier | Contenu |
|---|---|
| `nl-appui-jeu.fre` | Jeu de données sans frottement : appui simple qui décolle à chaud, butée à jeu de 5 mm qui se ferme |
| `nl-appui-jeu-valeurs-attendues.md` | Valeurs attendues : états 100 (poids seul) et 101 (poids + dilatation), étendue, contraintes, base linéaire, fréquences |
| `nl-appui-jeu-frottement.fre` | Même modèle avec un frottement μ = 0,3 sur les trois supports |
| `nl-appui-jeu-frottement-valeurs-attendues.md` | Valeurs attendues avec frottement |
| `valeurs-attendues.mjs` | Script qui réécrit les deux fiches : `node docs/validation/valeurs-attendues.mjs` |
| `nl-jeux-seisme.fre` | Trois essais sur la même géométrie : jeux différents de chaque côté et butées à un seul sens, séisme spectral sur le modèle à supports non linéaires, modal au module du cas de référence à 300 °C |
| `nl-jeux-seisme-valeurs-attendues.md` | Valeurs attendues des trois essais, avec ce que donnerait chaque hypothèse contraire (côtés des jeux inversés, supports inactifs en séisme, modal au module à froid) |
| `nl-jeux-seisme.json` | Modèle jumeau de ce cas, à ouvrir dans l'application (bouton Ouvrir) |
| `valeurs-attendues-jeux.mjs` | Script qui réécrit cette fiche et ce modèle : `node docs/validation/valeurs-attendues-jeux.mjs` |
| `nl-collecteur.fre` | Collecteur DN200 à trois dérivations (té forgé, piquage renforcé, piquage non renforcé), cinq supports non linéaires frottants, deux supports variables, un support constant, trois dispositifs auto-bloquants ; statique non linéaire, modal et séisme spectral |
| `nl-collecteur-piquage.fre` | Même jeu de données, la purge DN80 déclarée en piquage de la figure C 3680.2 (`TE=0`), type « Piquage » de l'application |
| `nl-collecteur-valeurs-attendues.md` | Valeurs attendues du cas « NL-COLLECTEUR », efforts dans la convention du logiciel de comparaison (action du support sur la tuyauterie) |
| `valeurs-attendues-collecteur.mjs` | Script qui réécrit ces deux jeux de données et cette fiche, après avoir contrôlé que leurs coordonnées sont celles du modèle : `node docs/validation/valeurs-attendues-collecteur.mjs` |
| `listings/*.json` | Valeurs relevées dans les listings du logiciel de comparaison (points, déplacements, supports, efforts et contraintes par élément, fréquences) : repères et nombres seulement |
| `lire-listing.mjs` | Outil qui produit ces fichiers à partir de la sortie d'un calcul : `node docs/validation/lire-listing.mjs sortie.txt > docs/validation/listings/cas.json` |
| `nl-essais.fre` | Jeu groupé, un seul passage pour cinq questions : poids réparti (`BL=3`), réponses modales imprimées (`GC=1`), modes au module à chaud (`FREQ RF=2`), même séisme combiné quatre fois (amortissement par défaut, 5 %, Gupta, cumul quadratique), ligne séparée à cinq réductions |
| `nl-essais-valeurs-attendues.md` | Questions posées par ce jeu et valeurs de l'application |
| `valeurs-attendues-essais.mjs` | Script qui réécrit ce jeu et cette fiche, après contrôle de l'ordre des cartes et des coordonnées : `node docs/validation/valeurs-attendues-essais.mjs` |
| `nl-adamos-0.fre`, `nl-adamos.fre`, `nl-adamos-2.fre` | Solveur temporel face à la méthode ADAMOS (carte `PACC`) : ligne DN200 horizontale sans butée (contrôle linéaire, carte `RACC`), à trois butées à jeu, puis à trois appuis simples qui décollent. Fréquences et poids contrôlés ; les deux premiers aboutissent, le troisième ne converge pas encore |
| `nl-adamos.comp`, `nl-adamos-2.comp`, `nl-adamos.load`, `nl-adamos-2.load` | Accélérations des supports, à convertir en fichiers THACC par FHFILE. Les valeurs de `nl-adamos.load` font foi : ne pas les régénérer. `nl-adamos-2.load` en est déduit (1 g vertical, puis séisme) |
| `nl-adamos-fhfile.cmd`, `nl-adamos-pipestress.cmd` | Fichiers de commandes de FHFILE et de PIPESTRESS (à lancer depuis le dossier des fichiers) |
| `nl-adamos.json`, `nl-adamos-2.json` | Modèles jumeaux, à ouvrir dans l'application (bouton Ouvrir) |
| `nl-adamos-valeurs-attendues.md` | Marche à suivre, contrôles et valeurs attendues des trois passages |
| `valeurs-attendues-adamos.mjs` | Script qui réécrit ces fichiers : `node docs/validation/valeurs-attendues-adamos.mjs` |
| `emulation-adamos.mjs` | Émulation de la méthode ADAMOS (modes recalculés à chaque configuration de contacts), utilisée par les fiches et par `tests/adamos.test.mjs` |
| `listings/nl-adamos.json` | Valeurs relevées dans les sorties de PIPESTRESS (`lire-listing.mjs --temporel`), et réglages qui n'ont pas convergé |
| `comparaison-adamos.mjs`, `comparaison-adamos.md` | Comparaison du solveur temporel avec ces valeurs : `node docs/validation/comparaison-adamos.mjs` |
| `comparaison-collecteur.md`, `comparaison-jeux-seisme.md`, `comparaison-essais.md` | Comparaison complète de ces trois cas : chaque valeur du listing face au calcul normal et au calcul dans la même discrétisation ; pour « NL-ESSAIS », indices des réductions et poids des dérivations en plus |
| `comparaison-listings.mjs` | Script qui réécrit ces trois fiches : `node docs/validation/comparaison-listings.mjs` |
| `comparaison.md` | Résultats de la comparaison : valeurs des listings du logiciel de comparaison, valeurs de l'application, écarts et leur origine |
| `empreinte-temporel.mjs` | Empreinte exacte des résultats du solveur temporel de chaque exemple, pour vérifier qu'une modification ne change aucun résultat : `node docs/validation/empreinte-temporel.mjs [dépôt] > empreinte.txt`, puis `diff` entre deux versions |
| `ligne-complexe.mjs` | Description unique de la ligne « COMPLEXE », dont sont tirés le modèle et les jeux de données |
| `cx-rccm.fre`, `cx-en13480.fre`, `cx-b313.fre`, `cx-codeti.fre` | Ligne « COMPLEXE » : poids, dilatation, séisme à trois spectres, contraintes ; un jeu par code. RCC-M et B31.3 exécutés, EN 13480-3 et CODETI corrigés, **à relancer** |
| `cx-pipestress.cmd` | Fichier de commandes des quatre passages |
| `cx-rccm.json`, `cx-valeurs-attendues.md` | Modèle jumeau et valeurs attendues des quatre codes, avec les écarts prévus |
| `valeurs-attendues-complexe.mjs` | Script qui réécrit ces fichiers : `node docs/validation/valeurs-attendues-complexe.mjs` |
| `cx-adamos-0.fre`, `cx-adamos.fre`, `cx-adamos.comp`, `cx-adamos.load`, `cx-adamos-fhfile.cmd`, `cx-adamos-pipestress.cmd` | La même ligne sous accélérogrammes : temporel linéaire, puis quatre butées à jeu (`PACC`). Le premier est exécuté ; le second n'a pas convergé avec les réglages essayés. Les valeurs de `cx-adamos.load` font foi |
| `cx-adamos.json`, `cx-adamos-valeurs-attendues.md` | Modèle jumeau, marche à suivre et valeurs attendues |
| `valeurs-attendues-complexe-adamos.mjs` | Script qui réécrit ces fichiers : `node docs/validation/valeurs-attendues-complexe-adamos.mjs` |
| `comparaison-complexe.md`, `comparaison-complexe.mjs` | Ligne « COMPLEXE » face au logiciel de référence : efforts, contraintes et taux de toutes les équations, calcul temporel linéaire ; fiche et script qui la réécrit |
| `pistes-solveur-temporel.md` | Solveur temporel : cas de Code_Aster reproduits (tests automatiques), préalable et pistes de comparaison à explorer |
| `comparaison.mjs` | Script qui réécrit cette fiche (`node docs/validation/comparaison.mjs`) ; contient les valeurs relevées dans les listings et le calcul « poids concentré aux points de masse » |

Le modèle jumeau est l'exemple « Cas non linéaire – appui qui décolle, jeu
rattrapé, frottement » de l'application (bouton Exemple). Pour la variante sans
frottement, vider la colonne « Frottement μ » des trois supports.

Le modèle jumeau du cas « NL-COLLECTEUR » est l'exemple « Cas non linéaire –
collecteur à trois dérivations, ressorts, auto-bloquants ».

Chaque jeu de données contient deux cas linéaires et un modal (les supports non
linéaires y agissent comme des blocages ordinaires), pour contrôler d'abord que
les deux modèles sont identiques, puis les deux états non linéaires et leur
combinaison en étendue.

Les valeurs principales des fiches sont figées par les tests
(`tests/friction.test.mjs`, et `tests/gaps.test.mjs` pour le cas
« NL-JEUX-SEISME ») : si un test échoue après une modification du solveur,
relancer les scripts et relire les fiches. Les valeurs des listings sont
rejouées par `tests/reference.test.mjs`, pour les cinq jeux de données.

## Ce que la première exécution a établi

Exécution du 30/11/2026 (détail dans [comparaison.md](comparaison.md)) :

- un cas de poids (`TY=3`) dont la carte `OPER` est à 300 °C contient bien le
  poids et la dilatation : le déplacement vertical du point 21 vaut +11,40 mm
  dans le cas 101, pour +11,40 mm attendus ;
- l'étendue (cas 200) formée par `CCAS ME=9` entre les cas 100 et 101 n'est pas
  ramenée au module à froid, bien que l'en-tête du rapport l'annonce : c'est la
  colonne « sans le facteur E_froid/E_chaud » des fiches qui sort. Le logiciel
  signale aussi (avertissement 256) que les cas non linéaires ne se combinent
  que par la méthode `ME=8`, qui prend l'étendue par composante en incluant
  l'état sans moment : elle est plus enveloppe que la différence 101 − 100 ;
- le logiciel de comparaison concentre le poids aux points de masse (ici un
  point par mètre au plus) : c'est l'origine des écarts de 2 % sur les flèches
  de poids, et de la différence sur les petites réactions de l'ancrage PF2. Les
  fiches de valeurs attendues donnent le poids réparti, calcul exact ;
- les efforts imprimés sont l'action du support sur la tuyauterie : signe
  opposé à celui des fiches ;
- en modal et dans les cas linéaires, les supports non linéaires agissent dans
  les deux sens, sans jeu, avec la raideur `SP` ; `FREQ RF=2` prend bien le
  module du cas 2 (300 °C) ;
- les cartes d'analyse doivent se suivre dans un ordre imposé : `FREQ`, `LCAS`,
  `NCAS`, `RCAS`, `CCAS`, `CSTR`, puis `SPEC`, avant les cartes de structure
  (aide en ligne, début du chapitre « Analysis Cards »). Une carte `RCAS`
  placée avant une carte `LCAS` ou `NCAS`, ou une carte `SPEC` avant la
  dernière carte `CSTR`, arrête le calcul sur l'erreur 2 « ANALYSIS CONTROL
  CARD MISSING OR OUT OF ORDER ». C'est ce qui a arrêté `nl-jeux-seisme.fre`
  deux fois (la première correction ne déplaçait que `SPEC`) et la première
  exécution de `nl-collecteur.fre`. Les jeux de données sont corrigés, et
  `tests/gaps.test.mjs` contrôle cet ordre sur tous les fichiers `.fre`.

## Ce que les exécutions suivantes ont établi

Cas « NL-JEUX-SEISME » et « NL-COLLECTEUR » (détail dans les deux fiches de
comparaison) :

- la convention des côtés d'un jeu est la même : `D1` du côté −, `D2` du côté +
  de la direction du support ;
- en dynamique, tous les supports non linéaires agissent dans les deux sens et
  sans jeu ; les dispositifs auto-bloquants sont libres en statique et actifs
  en dynamique ; le poids d'un cas non linéaire se cumule au séisme par
  `CSTR ME=3` ;
- dans un cas non linéaire de poids, supports variables et constants agissent
  par leur précharge et leur raideur, comme dans l'application ;
- té forgé (`TE=1`), piquage renforcé (`TE=3 PD=`) et piquage non renforcé
  (`TE=3`) : mêmes indices et mêmes modules que l'application. Piquage de la
  figure C 3680.2 (`TE=0`) : i = 1,5 pour le collecteur, 3,266 pour la
  dérivation DN80 sur DN200, valeurs de la figure ;
- le logiciel de comparaison concentre le poids par défaut (`LOAD MODEL :
  LUMPED BODY LOADS` dans son rapport P-1). L'option `BL=3` de la carte `TITL`
  le répartit en statique, comme l'application ;
- un robinet y est un tube de même rayon moyen et d'épaisseur multipliée par
  `TH` : l'inertie de flexion est multipliée par 11,9 (DN150) ou 14,3 (DN80)
  pour `TH=10`, par 10 dans l'application ; sa masse est concentrée en son
  milieu, répartie sur sa longueur dans l'application ;
- le module à froid du facteur E_froid/E_chaud est pris à 21,1 °C (202 931 MPa
  pour 203 000 à 20 °C) : 0,03 % d'écart sur l'éq. (7) du cas de dilatation
  linéaire.

Pour comparer sans cet effet de discrétisation, `comparaison-listings.mjs`
recoupe le modèle de l'application aux points de masse du listing et y
concentre poids et masses (réglage `bodyLoads: 'lumped'` du modèle, sans saisie
dans l'interface). Dans cette même discrétisation, tous les résultats statiques
et les fréquences sont retrouvés à l'arrondi du listing.

Séisme du collecteur (CQC, correction de masse manquante) : l'écart de 1,5 %
d'abord constaté sur les réactions venait de l'amortissement. Le jeu de données
n'en donne pas (champ `BT` de la carte `SPEC`), et le logiciel prend alors celui
du Code Case N-411-1 : 5 % jusqu'à 10 Hz, 2 % à partir de 20 Hz. Avec cette loi
(réglage « amortissement variable » de l'application), le séisme concorde à
0,04 % dans la même discrétisation. `comparaison-listings.mjs` l'applique au
collecteur ; l'exemple livré garde 5 % constant.
