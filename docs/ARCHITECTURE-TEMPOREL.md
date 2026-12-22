# Solveur temporel : architecture du code

Fiche de relecture du solveur temporel et des accélérogrammes : où est quoi,
par où passent les données, ce qui doit toujours rester vrai, et comment
vérifier une modification. La théorie (méthodes, seuils et leur provenance) est
dans [THEORIE.md](THEORIE.md) § 8 ; les écarts restants et les pistes dans
[validation/pistes-solveur-temporel.md](validation/pistes-solveur-temporel.md)
§ 3.8 ; les décisions ouvertes dans [QUESTIONS.md](QUESTIONS.md) § 3 bis.

## Périmètre

Le solveur temporel est le troisième solveur, choisi dans l'onglet Projet. Il
ne remplace que le séisme : poids et dilatation sont ceux du solveur non
linéaire (`src/nonlinear.js`). Les solveurs linéaire et non linéaire
n'appellent aucun des fichiers ci-dessous, sauf `src/fem/spectral.js` (commun)
et les champs du cas sismique (`src/loads/seismic.js`), dont les champs propres
au temporel ne sont affichés et lus qu'avec ce solveur.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/transient.js` | Organisation : plan des signaux (`signalPlan`, `planSet`), modèle réduit (`prepareTimeHistory`), calcul d'un jeu (`runSet`), dépouillement (`finishTimeHistory`) |
| `src/fem/accelerogram.js` | Génération des accélérogrammes : jeux (`accelerogramSets`), tirages (`generateAccelerogram`, `drawAccelerogram`), bande utile, réglages `GENERATOR`, mémoire des signaux |
| `src/fem/wavelet.js` | Ajustement par ondelettes dans le domaine temporel (`matchWavelets`), réglages `WAVELET` |
| `src/fem/motion-checks.js` | Contrôles d'un signal ou d'un jeu, générés ou importés : critères `MATCH` et `SRP`, prolongement jusqu'à 50 Hz (`extendCheck`), caractéristiques (`groundMotion`), signal importé (`recordCheck`), spectre moyen des jeux (`averageCheck`) |
| `src/fem/psd.js` | Densité spectrale : densité cible d'un spectre (`targetPsd`), densité d'un signal et contrôle (`psdProfile`, `psdCheck`), réglages `PSD` |
| `src/fem/signal.js` | Outils de base, sans dépendance : tirage pseudo-aléatoire, FFT, intégration exacte de l'oscillateur, spectre de réponse, correction de ligne de base, corrélation |
| `src/fem/transient.js` | Base réduite (`reducedBasis` : modes, vecteurs de correction, vecteurs de Ritz des contacts) et intégration (`integrate` : partie linéaire exacte, état des contacts, bilan d'énergie) |
| `src/fem/contact-damping.js` | Amortissement des modes de la configuration du moment : loi ajustée une fois par cas (`fitDamping`), application par configuration (`contactDamping`) ; appelé par `integrate` |
| `src/fem/extremes.js` | Recherche des extrêmes des grandeurs suivies (`extremesSearch`), en écartant sans calcul celles qui ne peuvent pas changer ; réglages `SEARCH`, sans effet sur les résultats |
| `src/fem/contact.js` | Lois des contacts (zones, branches, effort) : communes au solveur non linéaire |
| `src/core/records.js` | Lecture et écriture des fichiers d'accélérogrammes (import, export CSV) |
| `src/transient-worker.js` | Tâche de fond : calcule un jeu, ou génère et garde en mémoire les signaux d'un jeu |
| `src/ui/pool.js` | Répartition des jeux sur les tâches de fond (une par cœur, 8 au plus) ; préparation en fond ; export |
| `src/analysis.js` | `timeHistoryRuns` : un calcul par coefficient de niveau (avec contacts), ou un seul mis à l'échelle (sans contact) |
| `src/main.js` | Calcul en deux passes, préparation dès la saisie du séisme, export des signaux |
| `src/diagnostics.js` | Avertissements propres au temporel (contrôles des signaux, contacts, résolution des chocs, bilan d'énergie) |
| `src/ui/results.js`, `src/ui/report.js` | Carte du calcul temporel et note de calcul |
| `src/ui/panels.js` | Champs du cas sismique, tableau des accélérogrammes importés |
| `tests/transient.test.mjs`, `tests/integration.test.mjs`, `tests/records.test.mjs`, `tests/wavelet.test.mjs` | Tests du solveur, du schéma d'intégration, des signaux et des ondelettes |
| `tests/contact-damping.test.mjs` | Loi d'amortissement ajustée, taux de chaque mode d'une configuration quelconque, oscillation d'une ligne décollée, aucun effet dans l'état de départ |
| `tests/transient-reactions.test.mjs` | Réactions de chaque exemple livré : base réduite comparée à tous les modes ; valeurs figées du collecteur |
| `tests/adamos.test.mjs`, `tests/adamos-listing.test.mjs` | Cas « NL-ADAMOS » : fichiers PIPESTRESS, recoupement par une méthode indépendante, comparaison aux valeurs relevées |
| `tests/aster.test.mjs`, `tests/contact-references.test.mjs` | Comparaisons du solveur à des cas publiés |

Dépendances entre les modules des signaux, sans cycle : `signal.js` ←
`psd.js` ← `motion-checks.js` ← `accelerogram.js` ; `wavelet.js` ne dépend que
de `signal.js` et n'est appelé que par `accelerogram.js`. Un module de
contrôle ne doit jamais importer le générateur : un signal importé est
contrôlé sans lui. Un test (`tests/wavelet.test.mjs`, « modules des signaux ») fige
ces dépendances : en ajouter une demande de mettre à jour ce paragraphe.

## Parcours des données

```
saisie du séisme ──► signalPlan(lc) ──► prepareSignals (pool.js) ──► tâches de fond : planSet → mémoire
                          │ clé du plan
clic « Calculer »         ▼
  passe 1 : runAnalysis(model, { history }) ──► prepareTimeHistory ──► collector.pending (shared, count)
  runSets (pool.js) ──► tâches de fond : runSet(shared, s) ──► sorties des jeux ──► collector.results
  passe 2 : runAnalysis(model, { history }) ──► finish(sorties) ──► réponse du cas
                                                      ▼
                          vérification du code, diagnostics.js, results.js, report.js
```

1. **Plan** (`signalPlan`) : spectres cibles, directions, bande, pas de temps,
   durée, nombre de jeux, signaux importés. Il ne dépend que du cas sismique et
   du nombre de jeux du projet. Sa `key` identifie les signaux.
2. **Préparation en fond** (`main.js` → `prepareSignals`) : une seconde après
   une modification d'un cas sismique, avec le solveur temporel. Chaque jeu
   va toujours à la même tâche de fond (`s % nombre de tâches`), qui garde ses
   signaux en mémoire et renvoie leur contrôle allégé (rapports au spectre).
   Quand tous les jeux sont prêts, `spectrumFitFindings` (`diagnostics.js`)
   relève un spectre que les signaux ne peuvent pas suivre ; `setSignalFit`
   (`main.js`) l'affiche sous les spectres et dans la barre d'état, sans
   redessiner le panneau pendant une saisie.
3. **Passe 1** : `runAnalysis` calcule le poids et la dilatation, puis
   `prepareTimeHistory` construit le modèle réduit (`shared`, données simples
   transmissibles) et inscrit le cas dans `collector.pending` ; la réponse
   rendue est nulle (`info.pending`).
4. **Jeux** : `runSets` envoie `shared` et le numéro du jeu à la tâche de fond
   qui a préparé ce jeu ; `runSet` reprend les signaux en mémoire (sinon les
   génère), intègre depuis chaque état de départ et rend maxima, extrêmes
   signés, contrôles des signaux et caractéristiques.
5. **Passe 2** : `runAnalysis` est relancé ; `runTimeHistory` trouve les
   sorties des jeux dans `collector.results` (clé `id du cas|coefficient`) et
   `finish` les dépouille. Le modèle réduit construit en passe 1 est repris
   (`collector.jobs`) : le poids et la dilatation y sont recalculés à
   l'identique.
6. **Sans tâches de fond** (navigateur ancien, page ouverte hors serveur) : un
   seul `runAnalysis(model, { record: true })`, les jeux s'enchaînent sur la
   page. Les tests suivent ce chemin.

## Étapes de `prepareTimeHistory`

| Étape | Fonction | Produit |
|---|---|---|
| 1. Signaux | `signalPlan` | plan (bande, pas, durée, jeux) |
| 2. Supports | `splitSupports` | ressorts linéaires, auto-bloquants ; contacts et leur loi sous séisme |
| 3. États de départ | `startingGroups` | états statiques regroupés par configuration des contacts |
| 4. Modèle réduit | `reduceConfiguration` | par configuration : système de base, modes, base réduite, réponses unitaires compressées (`unitRows` : efforts tirés de l'équilibre, jamais de K·u) |
| 5. Pas de temps | `timeSteps` | pas d'intégration, pas fins des chocs |
| 6. Données d'un jeu | `sharedData` | `shared`, envoyé aux tâches de fond |
| Dépouillement | `finishTimeHistory` → `directionSummary`, `signedExtremes`, `recordedHistory`, `timeHistoryInfo` | réponse du cas et `info` |

## Étapes d'un intervalle de `integrate`

| Étape | Fonction |
|---|---|
| 1. Coefficients | `unitResponses`, `stepScheme` : réponse exacte de chaque coordonnée sur le pas ; un jeu pour le pas de base, un pour le pas fin |
| 2. Pas de base | `advance` : tous les contacts dans leur état de départ et au repos depuis `SETTLE` intervalles ; le résultat est exact |
| 3. Contrôle | si un contact quitte son état de départ, l'intervalle est repris depuis son début, en pas fins |
| 4. Pas fin | `contactSolver` : zones supposées, petit système en efforts de contact, zones contrôlées et corrigées (toutes ensemble, puis une à la fois) ; systèmes factorisés gardés par combinaison de zones. Hors de l'état de départ, l'amortissement vient de `contactDamping` et la partie exacte est prise sans amortissement (`scheme.free`) |
| 5. Bilan | travail des contacts comparé à l'énergie de leurs ressorts (`energy.defect`, `energy.peak`) |

## Étapes d'un tirage (`drawAccelerogram`)

| Étape | Fonction |
|---|---|
| 1. Grille | `harmonicGrid` : harmoniques, enveloppe, fréquences de contrôle, bande utile |
| 2. Ajustement | `fitSpectrum` (avec `synthesize`, `assess`, `correctAmplitudes`, `redrawPsdGaps`) |
| 3. Écrêtage | `clipPeaks` (1,1 fois l'accélération à période nulle) |
| 4. Ondelettes | `matchWavelets` (`wavelet.js`) sur la bande utile jusqu'au début de la zone rigide (`rigidRangeStart`) : spectre ramené entre 1,04 et 1,2 fois la cible ; puis `clipPeaks` à 1,04 |
| 5. Dérive et échelle | `rescale` : correction de ligne de base (`baseline`), mise à l'échelle sur les minima, jamais vers le bas après les ondelettes ; garde : si le dépassement passe 30 % et que le signal d'avant les ondelettes dépassait moins, il est repris (`check.wavelets.kept = false`) |
| 6. Contrôle | `finalCheck`, puis `psdCheck` (densité) et `extendCheck` (jusqu'à 50 Hz) |

L'option `wavelets: false` de `drawAccelerogram` omet l'étape 4 ; elle sert
aux essais et aux comparaisons, pas au calcul.

`generateAccelerogram` fait jusqu'à deux tirages (trois avec la densité) et
garde le meilleur ; `accelerogramSets` tire les trois composantes d'un jeu et
contrôle leur corrélation. Un signal importé passe par `recordCheck`, qui
produit le même contrôle qu'un signal généré.

## Mémoires et clés

| Mémoire | Où | Clé | Vidée |
|---|---|---|---|
| Signaux générés | `cache` de `fem/accelerogram.js` (dans chaque tâche de fond) | spectres, amortissement, bande, pas, graine, jeu | au-delà de 64 entrées |
| Densités cibles | `psdCache` de `fem/psd.js` | spectre, interpolation, amortissement, bande | au-delà de 16 entrées |
| Jeux préparés | `prepared` de `ui/pool.js` | `clé du plan|jeu` | avec les tâches de fond (`closePool`) |
| Contrôles des jeux préparés | `fits` de `ui/pool.js` (lus par `preparedFits`) | `clé du plan|jeu` | avec les tâches de fond (`closePool`) |
| Sorties des jeux | `collector.results` (`main.js`) | `id du cas|coefficient` | à chaque calcul |

La clé du plan inclut tout ce dont dépendent les signaux. Un paramètre qui
change les signaux doit y entrer, sinon des signaux anciens seraient
réutilisés.

## Ce qui doit toujours rester vrai

- Les solveurs linéaire et non linéaire ne changent pas quand on modifie le
  solveur temporel.
- Les signaux ne dépendent que du cas sismique et du nombre de jeux : rien de
  la tuyauterie n'entre dans `signalPlan`. La tuyauterie n'intervient qu'au
  dépouillement, pour les avertissements (`pipingFrom`, première fréquence
  propre).
- Les tirages sont à graine fixe : un même cas redonne les mêmes signaux, au
  bit près, avec ou sans tâches de fond.
- Un signal généré finit avec une vitesse et un déplacement nuls : toute étape
  qui modifie le signal (écrêtage, ondelettes) doit précéder la correction de
  ligne de base de `rescale`.
- `shared` et les sorties de `runSet` ne contiennent que des données simples
  (nombres, tableaux, tableaux typés) : elles passent entre la page et les
  tâches de fond.
- Tant qu'aucun contact ne change d'état, le calcul est exactement linéaire
  (§ 8.2 de la théorie), et son résultat ne dépend pas du pas de temps.
- Le taux d'amortissement s'applique aux modes de la configuration du moment :
  dans l'état de départ par les ξᵢ de la partie exacte, ailleurs par
  `contactDamping`, jamais par les deux à la fois.
- Les vecteurs de la base réduite sont orthonormés par rapport à la masse, modes
  compris : sans cela, l'intégration avec contacts diverge.
- `extremesSearch` rend les extrêmes du calcul complet : ses réglages ne jouent
  que sur le temps de calcul.

## Vérifier une modification

1. `npm test`, dont les critères du SRP 3.7.1 et l'aller-retour
   export puis import.
2. Résultats temporels : empreinte de chaque exemple, avant et après.
   ```
   git worktree add ../main-wt origin/main
   node docs/validation/empreinte-temporel.mjs ../main-wt > avant.txt
   node docs/validation/empreinte-temporel.mjs . > apres.txt
   diff avant.txt apres.txt
   ```
   Une refactorisation ne doit changer aucune ligne. Une modification voulue
   change les lignes des exemples concernés : chiffrer alors l'écart sur les
   efforts sismiques.
3. Solveurs linéaire et non linéaire : la même comparaison avec le solveur de
   chaque exemple (non couvert par ce script ; les tests de non-régression des
   deux solveurs s'en chargent).
4. Interface : ouvrir l'application (`python3 -m http.server`), calculer un
   exemple avec le solveur temporel, exporter puis réimporter les signaux.

## Ajouter un contrôle ou une option

- **Nouveau critère sur les signaux** : le calculer dans `fem/motion-checks.js`
  (dans `recordCheck` ou `groundMotion`, et `finalCheck` de
  `fem/accelerogram.js` pour les signaux générés), le faire suivre par
  `runSet` (`out.checks` ou `out.motions`), le résumer dans
  `directionSummary`, l'afficher dans `results.js` et l'avertir dans
  `diagnostics.js`. Ajouter sa ligne au tableau des seuils (THEORIE § 8.1.2).
- **Nouveau paramètre du séisme** qui change les signaux : champ dans
  `loads/seismic.js`, lecture dans `signalPlan`, et entrée dans la clé du plan.
- **Nouveau réglage du calcul** (sans effet sur les signaux) : dans
  `prepareTimeHistory` ou `TRANSIENT`, sans toucher à la clé du plan.
