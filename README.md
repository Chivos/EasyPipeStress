# EasyPipeStress

**[English](#english) · [Français](#français)**

Browser-based piping flexibility and stress analysis · Analyse de flexibilité
et de contraintes des tuyauteries dans le navigateur.

**Live app / Application en ligne : https://chivos.github.io/EasyPipeStress/**

---

## English

EasyPipeStress is a **piping flexibility and stress analysis** application
that runs entirely in the web browser. It builds a 3D beam finite-element model
of the line, solves weight, pressure, thermal expansion and seismic load cases,
and checks the results against a selectable **design code**. Beyond the usual
linear analysis, it offers **nonlinear solvers** for supports with gaps, lift-off,
travel stops and friction, including a **seismic time-history** analysis.

No installation and no calculation server: it is a static page (native
JavaScript modules, no dependency, no build step) published on GitHub Pages.
Projects are stored in the browser and can be exported and imported as JSON.

### Design codes

The code is chosen per project in the *Code* tab. Each code brings its own
flexibility and stress intensification factors, its equations, its allowable
stresses and its load combinations.

| Code | Scope | Checks |
|---|---|---|
| **RCC-M** 2012 edition, 2015 addendum — volume C (level 2), C 3650 | Class 2 nuclear piping | Eq. (6) sustained, (7) thermal expansion, (8) = (6) + (7), (10) seismic at criteria levels B, C, D, (10′) and (10″) at level D, (11) test condition |
| **EN 13480-3:2017** (version 1), clause 12 | Industrial metallic piping (Europe) | Eq. (12.3.2-1) sustained, (12.3.3-1) occasional, (12.3.4-1) expansion range, (12.3.4-2) sustained + expansion; factors from Annex H |
| **ASME B31.3-2012** | Process piping | Sustained (23a), displacement stress range (17) with the liberal allowable (1b), occasional loads §302.3.6; factors from Appendix D |
| **CODETI 2006** Division 1, section C3 | Industrial piping (France) | Eq. (C3.3.2) sustained, (C3.3.3) occasional, (C3.3.4-1) expansion range, (C3.3.4-2) sustained + expansion |

For every code, an optional check of the minimum wall thickness under pressure
can be enabled in the *Project* tab. New projects start with RCC-M class 2;
the choice can be changed at any time without re-entering the model. Each code has
its own sheet in [docs/codes](docs/codes/README.md) (in French): equations
applied, choices made and compliance with the code text, paragraph by
paragraph.

The interface is available in **English and French**: it starts in the
browser's language and the FR / EN buttons at the top left switch it at any
time. The calculation report and the Excel export follow the interface
language.

### Analyses

**Linear solver (default).** Static analysis of weight (pipe, fluid,
insulation), pressure (end-cap effect) and thermal expansion (with imposed
displacements of nozzles); modal analysis with Sturm check, at the cold modulus
or, as a project option, at the hot modulus of each pipe; seismic analysis by
response spectrum (CQC or SRSS modal combination, missing mass, SRSS or
100-40-40 directional combination, one horizontal spectrum shared by both
horizontal directions or one spectrum per direction, B, C, D levels with their
own factors) or by equivalent static method. Contact supports receive an
assumption that is checked after the calculation: a lifted support, a closed
gap or a reached travel stop is reported.

**Nonlinear static solver (experimental).** Weight and thermal expansion are
solved by states (installation, then each operating state), each support with
its real contact law:

- rest supports that lift off, guides and stops with gaps (different on each
  side, one-way stops), travel limits of variable and constant spring hangers;
- Coulomb **friction** on every contact (stick or slip, force opposed to the
  sliding, μ times the contact reaction), including several supports at the
  same node;
- when the support configuration changes in operation (support lifted, gap
  closed), the code equations involving weight are also checked with the weight
  recomputed in that configuration (as required by ASME B31.3 Appendix S);
- seismic analysis remains spectral, with all supports active and without
  friction.

**Time-history seismic solver (experimental).** Weight and expansion as in the
nonlinear solver; the seismic response is integrated in time instead of being
combined spectrally:

- artificial accelerograms generated from the input spectra (Fourier
  amplitude iterations, then time-domain wavelet matching as in industrial
  spectral-matching tools), three independent components per set (correlation ≤ 0.16), compatibility criteria
  of USNRC SRP 3.7.1 rev. 4 (never more than 10 % below the target, no more
  than 9 consecutive frequencies below it, target of 30 % maximum exceedance
  in the frequency band of interest, with a warning when the input spectrum
  cannot be followed that closely); they depend on the seismic input only,
  not on the piping, and are prepared in the background as soon as the
  earthquake is entered; power spectral density checked against a target
  density compatible with the spectrum (SRP 3.7.1 Appendix B, at least 70 %
  for the average of the sets); fitted and checked from 0.1 Hz up to 50 Hz;
  with four sets or more, the spectrum criteria are judged on the average
  spectrum of the sets (SRP option 2); strong-motion duration, V/A, AD/V²,
  peak velocity and displacement, total duration and Nyquist frequency are
  reported and checked against the SRP minima; input spectra may be given
  at another damping than the piping damping;
  five sets by default (warning below the SRP minimum), worst value below
  seven sets, mean from seven sets (EN 1998-1);
- recorded or externally generated accelerograms can be imported (CSV/text
  files, one set per file or several sets per file) and checked against the
  spectra in the same way; generated accelerograms can be exported to CSV;
- each contact support keeps its real behaviour during the earthquake
  (lift-off, impacts on gaps, travel stops), starting from each static state;
- reduced model: modes, static correction and Ritz vectors per contact;
  exact modal integration, with adaptive sub-steps and an energy balance check
  during contact changes; run in background workers;
- the earthquake can be replayed in slow motion on the 3D view, with contact
  states and forces.

### Modelling

- **Geometry**: quick entry of pipes by DX/DY/DZ from a node, bends inserted
  automatically at changes of direction (radius from ASME B16.9 or entered),
  tees (forged, fabricated reinforced or not, RCC-M branch connection with
  separate run and branch indices, or imposed SIF), concentric and
  eccentric reducers, valves and rigid in-line equipment (optionally with an
  off-axis centre of gravity: actuator, handwheel), point masses.
  Standard pipe sizes from ASME B36.10M / B36.19M. Tools to split a pipe or to
  turn it into a reducer or a valve.
- **Materials**: properties versus temperature (E, mean α, allowable S, Sy), with
  one data sheet per code. S is entered, or computed from the strengths by the
  code rule (RCC-M, EN 13480-3, B31.3, CODETI); without it, pipes are reported as not
  verified.
  A private material catalogue can be loaded from your own CSV files (filled by
  hand or by a local AI reading the code text, see
  [docs/catalogue](docs/catalogue/README.md)): it stays in your browser, is
  never uploaded, and offers filters by family, source and code.
- **Supports**: anchors and restraints (guides, axial stops, vertical
  double-acting supports, custom restraints, imposed nozzle displacements),
  rest supports, variable and constant spring hangers, snubbers; advanced
  settings on demand (stiffness, gaps, travel limits, friction).
- **Results**: code check summary, stress ratios coloured on the 3D view,
  deformed shapes, animated mode shapes, tables of displacements, support loads
  (grouped by node) and internal forces, printable **calculation report**, and
  **Excel export**. At every run, the balance between applied loads and support
  reactions is checked for each static case and shown in the report.
- **Undo / redo** of every change to the model (Ctrl+Z, Ctrl+Y).

### Examples and validation

The *Example* button opens ready-made models: stainless and carbon steel
lines with valves, tees and spring hangers, a complete header test case,
two nonlinear cases (support lifting off, gap closing, friction; header with
three branches, spring hangers and snubbers) and published validation cases:
Hovgaard problem (Code_Aster SSLL101 and SDLX02), NUREG/CR-1677 problems 1, 2,
3, 5 and 7, NUREG/CR-6645 BM3 line, ASME B31.3 Appendix S example 2, thin elbow
modes (SDLL14).

`npm test` runs 320 automated tests:

- **Linear solver** against analytical solutions (cantilever, restrained
  thermal force, free expansion, natural frequencies, flat-spectrum
  oscillator, missing mass, CQC coefficients, bend factors), the Code_Aster
  straight pipe case SSLL106 (end loads, gravity, free expansion, natural
  frequencies), the Kleinlogel portal frames (forms 1 and 99: thermal
  expansion, line load, point load) and the published benchmarks above.
- **Nonlinear static solver** against analytical contact and friction solutions,
  including the Code_Aster case SSND116 (gapped support with Coulomb friction);
  three cases with gaps, lift-off and friction were also compared, value by
  value, with an established commercial piping program (same contact states;
  displacements and support loads within a few tenths of a percent once the
  mass discretisation is the same; datasets and comparisons in
  [docs/validation](docs/validation/README.md)).
- **Time-history solver** against four Code_Aster validation cases solved by
  modal recombination with impacts (SDND101 0.01 %, SDND102 0.8 %, SDND121
  70 impacts in 4 s, SDNL111 0.4 %), the impacted beam of Salmon, Verma and Youtsos (1985), the
  pseudo-force cantilever benchmark (BNL-66292) and a static beam-contact
  solution (Bosten et al., 2023); on a linear model, it is cross-checked
  against the spectral solution. On two lines with gapped supports, it was
  compared with an established commercial piping program under the same
  accelerations, at 5 % damping: median difference of about 1 %, stop forces
  within 3.5 %.
- **Code checks**: the formulas of the four codes are rewritten separately,
  without any function of the application, and every stress and allowable is
  recomputed on a complex line (skew runs, three branch types, two reducers, two
  temperature zones). On the same line, the stresses of the four codes match those
  of an established commercial piping program within 1 %, for the same allowable
  and modulus rules, except at one reducer weld where the application is more
  severe.

`npm run test:ui` opens the application in a real browser and uses it: entry,
undo, analysis with the three solvers, tables and views, report, Excel export,
save and reopen, FR / EN.

The formulation and references are in [docs/THEORIE.md](docs/THEORIE.md) (in
French); open questions are listed in [docs/QUESTIONS.md](docs/QUESTIONS.md).

### Run locally

```bash
python3 -m http.server 8000     # then open http://localhost:8000
npm test                        # automated tests (Node ≥ 20)

# interface tests: need Playwright, with its browser or an installed Chrome
npm install --no-save playwright
npm run test:ui
```

The workflow `.github/workflows/pages.yml` runs the tests and publishes the
site on every push to `main` (one-time setting: *Settings → Pages → Build and
deployment → Source: GitHub Actions*).

### Architecture

```
index.html, css/          user interface
src/
  core/                   model (JSON), mesher, linear algebra, materials, sections, pipe catalogue
  components/             modelling components: pipe, bend, reducer, valve, tee, mass, support
  fem/                    3D Timoshenko beam, assembly, modal and spectral analysis,
                          contact laws, nonlinear solver, friction, accelerograms, time integration
  loads/                  load cases: weight, pressure, thermal, seismic, nodal forces
  codes/                  design codes: rccm-c, en13480, b31-3, codeti
  analysis.js             orchestration (runs outside the browser)
  nonlinear.js            nonlinear static analysis by states
  transient.js            time-history seismic analysis (+ background worker)
  ui/                     3D canvas view, panels, results, report, Excel export
  i18n.js, i18n/en.js     interface language: French text as key, English table
tests/                    analytical validation and non-regression; tests/ui: interface in a browser
docs/                     theory, code sheets (docs/codes), open questions, validation datasets
```

The time-history solver and the accelerograms have their own code map
(in French): [docs/ARCHITECTURE-TEMPOREL.md](docs/ARCHITECTURE-TEMPOREL.md),
with the data flow, the invariants and how to check that a change leaves the
results unchanged (`docs/validation/empreinte-temporel.mjs`).

The calculation core (`core`, `fem`, `loads`, `codes`, `analysis.js`) does not
depend on the browser: it is tested under Node and could run in a server.
Components, load types and design codes are **registries**: a new one is a new
module registered in its `index.js`, and the input forms are generated from its
`fields` descriptors. Internal units: mm, N, MPa, tonne, s.

### Disclaimer

This is an analysis aid. The material properties supplied are **indicative**
(values loaded from a private catalogue are the user's responsibility),
and the checks must be compared with the applicable edition of the code. The
nonlinear and time-history solvers are experimental. Results must be verified
by a qualified engineer before being used to qualify any equipment.

### Licence

MIT.

---

## Français

EasyPipeStress est une application d'**analyse de flexibilité et de
contraintes des tuyauteries** qui fonctionne entièrement dans le navigateur.
Elle construit un modèle 3D en éléments finis de poutres, calcule les cas de
poids, de pression, de dilatation thermique et de séisme, et vérifie les
résultats selon un **code de construction** au choix. Au-delà du calcul
linéaire habituel, elle propose des **solveurs non linéaires** pour les
supports à jeu, qui décollent, en butée ou frottants, y compris une analyse
**sismique temporelle**.

Aucune installation ni serveur de calcul : c'est une page statique (modules
JavaScript natifs, sans dépendance ni étape de compilation), publiée sur GitHub
Pages. Les études sont enregistrées dans le navigateur et exportables ou
importables en JSON.

### Codes de construction

Le code se choisit par projet dans l'onglet *Code*. Chaque code apporte ses
facteurs de flexibilité et d'intensification de contraintes, ses équations,
ses contraintes admissibles et ses cumuls de chargements.

| Code | Domaine | Vérifications |
|---|---|---|
| **RCC-M** édition 2012, modificatif 2015 — volume C (niveau 2), C 3650 | Tuyauteries nucléaires de classe 2 | Inéquations (6) poids + pression, (7) dilatation, (8) = (6) + (7), (10) séisme aux niveaux de critères B, C, D, (10′) et (10″) au niveau D, (11) situation d'essai |
| **EN 13480-3:2017** (version 1), article 12 | Tuyauteries industrielles métalliques (Europe) | Équations (12.3.2-1) charges permanentes, (12.3.3-1) occasionnelles, (12.3.4-1) étendue de dilatation, (12.3.4-2) permanentes + dilatation ; facteurs de l'annexe H |
| **ASME B31.3-2012** | Tuyauteries de procédé | Charges permanentes (23a), étendue de dilatation (17) avec l'admissible étendu (1b), charges occasionnelles §302.3.6 ; facteurs de l'Appendix D |
| **CODETI 2006** Division 1, section C3 | Tuyauteries industrielles (France) | Équations (C3.3.2) charges permanentes, (C3.3.3) occasionnelles, (C3.3.4-1) étendue de variation, (C3.3.4-2) permanentes + dilatation |

Pour chaque code, une vérification de l'épaisseur minimale sous pression peut
être activée dans l'onglet *Projet*. Les nouveaux projets partent du RCC-M
classe 2 ; le choix se change à tout moment sans ressaisir le modèle. Chaque
code a sa fiche dans [docs/codes](docs/codes/README.md) : équations appliquées,
choix faits et conformité au texte du code, paragraphe par paragraphe.

L'interface existe en **français et en anglais** : elle s'ouvre dans la langue
du navigateur, et les boutons FR / EN en haut à gauche la changent à tout
moment. La note de calcul et l'export Excel suivent la langue de
l'interface.

### Analyses

**Solveur linéaire (par défaut).** Statique du poids (tube, fluide,
calorifuge), de la pression (effet de fond) et de la dilatation thermique
(déplacements imposés de piquages compris) ; analyse modale avec contrôle de
Sturm, au module à froid ou, en option du projet, au module à chaud de chaque
tube ; séisme par spectre de réponse (combinaison modale CQC ou SRSS, masse
manquante, combinaison directionnelle SRSS ou 100-40-40, spectre horizontal
commun aux deux directions horizontales ou un spectre par direction, niveaux
B, C, D avec leur coefficient) ou par méthode statique équivalente. Les
supports à contact reçoivent une hypothèse contrôlée après calcul : appui
soulevé, jeu rattrapé ou butée atteinte sont signalés.

**Solveur non linéaire statique (expérimental).** Poids et dilatation sont
calculés par états (montage, puis chaque état de service), chaque support avec
sa loi de contact réelle :

- appuis simples qui décollent, guides et butées à jeu (différent de chaque
  côté, butées à un seul sens), fins de course des supports variables et
  constants ;
- **frottement** de Coulomb sur chaque contact (adhérence ou glissement, force
  opposée au glissement, μ fois la réaction du contact), y compris avec
  plusieurs supports au même nœud ;
- quand le supportage change en service (appui décollé, jeu fermé), les
  équations du code où le poids intervient sont aussi vérifiées avec le poids
  recalculé dans cette configuration (exigence de l'annexe S de l'ASME B31.3) ;
- le séisme reste spectral, tous supports actifs et sans frottement.

**Solveur sismique temporel (expérimental).** Poids et dilatation comme le
solveur non linéaire ; la réponse sismique est intégrée dans le temps au lieu
d'être cumulée spectralement :

- accélérogrammes artificiels tirés des spectres saisis (itérations sur les
  amplitudes de Fourier, puis ajustement par ondelettes dans le domaine
  temporel, comme les outils industriels), trois composantes indépendantes
  par jeu (corrélation ≤ 0,16), critères de compatibilité de
  l'USNRC SRP 3.7.1 rév. 4 (jamais plus de 10 % sous le spectre, au plus 9
  fréquences de suite en dessous, dépassement visé de 30 % au plus sur la
  bande utile, avec un avertissement quand le spectre saisi ne peut pas être
  suivi d'aussi près) ; ils ne dépendent que du séisme, pas de la tuyauterie,
  et sont préparés en tâche de fond dès la saisie du séisme ; densité
  spectrale de puissance contrôlée par rapport à une densité cible compatible
  avec le spectre (SRP 3.7.1 annexe B, 70 % au moins pour la moyenne des
  jeux) ; ajustement et contrôle de 0,1 Hz jusqu'à 50 Hz ; à partir de
  quatre jeux, les critères de spectre portent sur le spectre moyen des jeux
  (option 2 du SRP) ; durée de phase forte, V/A, AD/V², vitesse et
  déplacement maximaux, durée totale et fréquence de Nyquist affichés et
  comparés aux minima du SRP ; spectres saisis possiblement donnés à un autre
  amortissement que celui de la tuyauterie ; cinq jeux par défaut
  (avertissement sous le minimum du SRP), valeur la plus défavorable sous sept jeux,
  moyenne à partir de sept (EN 1998-1) ;
- accélérogrammes enregistrés ou produits par un autre outil importables
  (fichiers CSV ou texte, un ou plusieurs jeux par fichier), contrôlés de la
  même façon par rapport aux spectres ; accélérogrammes générés exportables
  en CSV ;
- chaque support à contact garde son comportement réel pendant le séisme
  (décollement, chocs sur les jeux, fins de course), depuis chaque état
  statique ;
- modèle réduit : modes, correction statique et vecteurs de Ritz par contact ;
  intégration modale exacte, avec sous-pas adaptatifs et bilan d'énergie
  pendant les changements d'état des contacts ; calcul en tâches de fond ;
- le séisme peut être rejoué au ralenti sur la vue 3D, avec l'état et l'effort
  des contacts.

### Modélisation

- **Géométrie** : saisie rapide des tubes par DX/DY/DZ depuis un nœud, coudes
  insérés automatiquement aux changements de direction (rayon ASME B16.9 ou
  saisi), tés (forgé, de fabrication renforcé ou non, piquage du RCC-M à indices
  distincts collecteur / dérivation, ou SIF imposé),
  réductions concentriques et excentriques, robinets et équipements rigides en
  ligne (centre de gravité excentré en option : actionneur, volant), masses
  ponctuelles. Sections normalisées ASME B36.10M / B36.19M.
  Outils pour diviser un tube ou le transformer en réduction ou en robinet.
- **Matériaux** : propriétés selon la température (E, α moyen, admissible S,
  Sy), avec une fiche par code. S est saisie, ou calculée à partir des
  résistances par la règle du code (RCC-M, EN 13480-3, B31.3, CODETI) ; sans elle, les
  tubes sont signalés comme non vérifiés. Un catalogue privé de matériaux se charge depuis vos propres fichiers
  CSV (remplis à la main ou par une IA locale qui lit le texte du code, voir
  [docs/catalogue](docs/catalogue/README.md)) : il reste dans votre navigateur,
  n'est jamais envoyé, et se filtre par famille, source et code.
- **Supports** : points fixes et blocages (guides, butées axiales, appuis
  verticaux bilatéraux, blocages personnalisés, déplacements imposés de
  piquage), appuis simples, supports variables et constants, dispositifs
  auto-bloquants ; réglages avancés à la demande (raideur, jeux, courses,
  frottement).
- **Résultats** : synthèse de la vérification, taux de travail en couleur sur
  la vue 3D, déformées, modes propres animés, tableaux de déplacements,
  d'efforts sur supports (regroupés par nœud) et d'efforts internes, **note de
  calcul** imprimable et **export Excel**. À chaque calcul, l'équilibre des
  charges appliquées et des réactions est contrôlé pour chaque cas statique, et
  repris dans la note.
- **Annuler / rétablir** toute modification du modèle (Ctrl+Z, Ctrl+Y).

### Exemples et validation

Le bouton *Exemple* ouvre des modèles prêts à l'emploi : lignes inox et acier
carbone avec robinets, tés et supports à ressort, cas test complet de
collecteur, deux cas non linéaires (appui qui décolle, jeu rattrapé,
frottement ; collecteur à trois dérivations avec supports à ressort et
auto-bloquants) et cas de validation publiés : problème de Hovgaard
(Code_Aster SSLL101 et SDLX02), NUREG/CR-1677 problèmes 1, 2, 3, 5 et 7, ligne
BM3 du NUREG/CR-6645, exemple 2 de l'annexe S de l'ASME B31.3, modes d'un coude
mince (SDLL14).

`npm test` exécute 320 tests automatiques :

- **Solveur linéaire** : solutions analytiques (console, effort thermique
  bridé, dilatation libre, fréquences propres, oscillateur sous spectre plat,
  masse manquante, coefficients CQC, facteurs de coude), cas du tuyau droit
  SSLL106 de Code_Aster (efforts en bout, pesanteur, dilatation libre,
  fréquences propres), portiques de Kleinlogel (formes 1 et 99 : dilatation,
  charge répartie, charge ponctuelle) et cas publiés ci-dessus.
- **Solveur non linéaire statique** : solutions analytiques de contact et de
  frottement, dont le cas SSND116 de Code_Aster (appui à jeu avec frottement de
  Coulomb) ; trois cas à jeux, décollement et frottement ont aussi été
  comparés, valeur par valeur, à un logiciel de calcul de tuyauteries établi
  (mêmes états de contact ; déplacements et efforts sur supports à quelques
  dixièmes de pour-cent à discrétisation des masses égale ; jeux de données et
  comparaisons dans [docs/validation](docs/validation/README.md)).
- **Solveur temporel** : quatre cas de validation de Code_Aster résolus par
  recombinaison modale avec chocs (SDND101 0,01 %, SDND102 0,8 %, SDND121
  70 chocs en 4 s, SDNL111 0,4 %), poutre heurtant un appui de Salmon, Verma et Youtsos (1985), console
  à butées de la méthode des pseudo-forces (BNL-66292) et solution statique de
  contact de poutre (Bosten et al., 2023) ; sur un modèle linéaire, recoupement
  avec le calcul spectral. Sur deux lignes à butées à jeu, comparaison à un
  logiciel de calcul de tuyauteries établi, sous les mêmes accélérations et à 5 %
  d'amortissement : écart médian d'environ 1 %, efforts des butées à 3,5 % près.
- **Vérifications des codes** : les formules des quatre codes sont réécrites à
  part, sans aucune fonction de l'application, et chaque contrainte et chaque
  admissible sont recalculés sur une ligne complexe (tronçons en biais, trois
  types de dérivation, deux réductions, deux zones de température). Sur la même
  ligne, les contraintes des quatre codes concordent à 1 % près avec celles d'un
  logiciel de calcul de tuyauteries établi, à règles d'admissible et de module
  égales, sauf à une soudure de réduction où l'application est plus sévère.

`npm run test:ui` ouvre l'application dans un vrai navigateur et l'utilise :
saisie, annulation, calcul avec les trois solveurs, tableaux et vues, note de
calcul, export Excel, enregistrement et réouverture, FR / EN.

La formulation et les références sont dans [docs/THEORIE.md](docs/THEORIE.md) ;
les questions ouvertes dans [docs/QUESTIONS.md](docs/QUESTIONS.md).

### Lancer en local

```bash
python3 -m http.server 8000     # puis ouvrir http://localhost:8000
npm test                        # tests automatiques (Node ≥ 20)

# tests de l'interface : demandent Playwright, avec son navigateur ou un Chrome installé
npm install --no-save playwright
npm run test:ui
```

Le workflow `.github/workflows/pages.yml` exécute les tests puis publie le site
à chaque push sur `main` (réglage à faire une seule fois : *Settings → Pages →
Build and deployment → Source : « GitHub Actions »*).

### Architecture

```
index.html, css/          interface
src/
  core/                   modèle (JSON), mailleur, algèbre linéaire, matériaux, sections, catalogue
  components/             composants : tube, coude, réduction, robinet, té, masse, support
  fem/                    poutre 3D de Timoshenko, assemblage, analyses modale et spectrale,
                          lois de contact, solveur non linéaire, frottement, accélérogrammes,
                          intégration temporelle
  loads/                  chargements : poids, pression, dilatation, séisme, forces nodales
  codes/                  codes : rccm-c, en13480, b31-3, codeti
  analysis.js             orchestration (utilisable hors navigateur)
  nonlinear.js            calcul statique non linéaire par états
  transient.js            séisme temporel (+ tâche de fond)
  ui/                     vue 3D canvas, panneaux, résultats, note de calcul, export Excel
  i18n.js, i18n/en.js     langue de l'interface : texte français comme clé, table anglaise
tests/                    validation analytique et non-régression ; tests/ui : interface dans un navigateur
docs/                     théorie, fiches des codes (docs/codes), questions ouvertes, jeux de validation
```

Le solveur temporel et les accélérogrammes ont leur propre fiche :
[docs/ARCHITECTURE-TEMPOREL.md](docs/ARCHITECTURE-TEMPOREL.md) (fichiers,
parcours des données, ce qui doit rester vrai, et comment vérifier qu'une
modification ne change pas les résultats avec
`docs/validation/empreinte-temporel.mjs`).

Le cœur de calcul (`core`, `fem`, `loads`, `codes`, `analysis.js`) ne dépend
pas du navigateur : il est testé sous Node et pourrait tourner sur un serveur.
Composants, types de chargement et codes sont des **registres** : un nouvel
élément est un nouveau module inscrit dans son `index.js`, et les formulaires de
saisie sont générés à partir de ses descripteurs `fields`. Unités internes :
mm, N, MPa, tonne, s.

### Avertissement

Outil d'aide à l'analyse. Les propriétés matériaux fournies sont
**indicatives** (celles chargées d'un catalogue privé sont sous la
responsabilité de l'utilisateur) et les vérifications doivent être confrontées à l'édition du
code applicable. Les solveurs non linéaire et temporel sont expérimentaux. Les
résultats doivent être vérifiés par un ingénieur qualifié avant toute
utilisation pour la justification d'un matériel.

### Licence

MIT.
