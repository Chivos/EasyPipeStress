# Cas de comparaison à supports non linéaires

Jeux de données pour le logiciel de comparaison et valeurs attendues calculées
par l'application, pour valider le solveur non linéaire (§ 7 de
[THEORIE.md](../THEORIE.md)). La comparaison est faite pour les deux premiers
jeux de données et pour le modal du troisième : résultats dans
[comparaison.md](comparaison.md). Reste à comparer : les essais 1 et 2 du cas
« NL-JEUX-SEISME » (point 12 de [QUESTIONS.md](../QUESTIONS.md)).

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
| `nl-collecteur-piquage.fre` | Même jeu de données, la purge DN80 déclarée en piquage de la figure C 3680.2 (`TE=0`), type que l'application n'a pas encore |
| `nl-collecteur-valeurs-attendues.md` | Valeurs attendues du cas « NL-COLLECTEUR », efforts dans la convention du logiciel de comparaison (action du support sur la tuyauterie) |
| `valeurs-attendues-collecteur.mjs` | Script qui réécrit ces deux jeux de données et cette fiche, après avoir contrôlé que leurs coordonnées sont celles du modèle : `node docs/validation/valeurs-attendues-collecteur.mjs` |
| `comparaison.md` | Résultats de la comparaison : valeurs des listings du logiciel de comparaison, valeurs de l'application, écarts et leur origine |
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
rejouées par `tests/reference.test.mjs`.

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

Pour le cas « NL-JEUX-SEISME », restent à contrôler à la prochaine exécution :

- les cartes du séisme (`RCAS`, `SPEC`, `CSTR` 410 à 412) n'ont pas encore été
  exécutées jusqu'au bout. Si le calcul s'arrête sur une autre erreur de
  saisie, les supprimer laisse intact l'essai 1 ;
- la butée B2 n'a de raideur que du côté + (`K1=0.`) : vérifier qu'elle est
  bien libre vers −X dans le cas 100 ;
- le poids étant concentré aux points de masse dans le logiciel de comparaison,
  attendre 2 % d'écart sur les déplacements dus au poids seul (cas 100).

Pour le cas « NL-COLLECTEUR », la première exécution s'est arrêtée sur l'ordre
des cartes d'analyse, après la lecture de la structure et l'analyse modale, qui
se sont bien passées : les cartes `BRAN TE=3 PD=8.`, `SNUB`, `VSUP`, `CSUP`,
`VALV`, la purge à extrémité libre et `FREQ MP=400` sont acceptées (63 points
de masse ajoutés), et le modal donne 36 modes comme l'application, les modes 20
à 36 à moins de 1 % (2,7 % pour le mode 28). Restent à contrôler à la prochaine
exécution :

- jamais exécutées jusqu'au bout : la présence simultanée de `RCAS` et de
  `NCAS`, et `CSTR CA=510` (poids d'un cas non linéaire + séisme) ;
- si le calcul s'arrête sur une carte du séisme, retirer `RCAS`, `SPEC`,
  `CSTR CA=500` et `CSTR CA=510` laisse intacts les cas statiques et le modal ;
- `MP=400` resserre les points de masse (0,35 à 0,53 m selon le diamètre, deux
  fois moins qu'avec `MP=100`), pour réduire l'effet du poids concentré ; les
  positions réelles se lisent dans le listing (points `Z…`) et serviront au
  calcul « poids concentré » de la comparaison ;
- les auto-bloquants doivent être sans effort dans les cas 1, 2, 100 et 101 et
  chargés dans le cas 70 ;
- la variante `nl-collecteur-piquage.fre` ne diffère que par `TE=0` sur la
  carte `BRAN PT=81` : mêmes déplacements et mêmes efforts, seules les
  contraintes au point 80 changent. Si la carte est refusée (conditions
  d'emploi, champ manquant), le jeu principal n'est pas touché.
