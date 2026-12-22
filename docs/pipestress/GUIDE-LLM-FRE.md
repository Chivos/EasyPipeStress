# Écrire un fichier PIPESTRESS `.fre` — guide pour un LLM

**Ton rôle.** Tu écris un jeu de données PIPESTRESS (fichier `.fre`) pour une
tuyauterie simple, au **RCC-M niveau 2**, avec poids, pression, dilatation et
séisme spectral. Tu n'utilises **que** les cartes et champs décrits ici.

**Méthode, dans l'ordre :**

1. Relever les données (§ 1). S'il manque une donnée marquée ●, la demander.
2. Faire le tableau des points et des longueurs (§ 6.1).
3. Remplir le squelette (§ 3) avec les cartes des § 4 à 8.
4. Passer la liste de contrôle (§ 11).
5. Rendre **un seul bloc** de code, puis la liste des hypothèses prises.

**Ne jamais inventer** une contrainte admissible, un spectre, un amortissement
ou un niveau de critère. Ne jamais inventer une carte ou un champ : si le besoin
sort de ce guide (§ 12), le dire.

---

## 1. Données à relever

| Donnée | Si elle manque |
|---|---|
| ● Tracé : longueurs, directions, points fixes, supports | demander |
| ● Diamètre extérieur et épaisseur de chaque tube | demander (table § 5.3 si DN + schedule) |
| ● Matériau : E, α, S (admissible), Sy selon la température | demander ; valeurs du § 5.1 seulement comme exemple signalé |
| ● Pression et température (calcul, service) | demander |
| ● Spectres (Hz, g) par direction, amortissement, niveau B, C ou D | demander |
| ● Type de chaque té ou piquage | demander |
| Édition du RCC-M | `CV=10` (2018), à signaler |
| Fluide | eau, `SO=1`, à signaler |
| Rayon des coudes | 1,5 D (table § 5.3), à signaler |
| Température ambiante | 20 °C, à signaler |
| Raideur des supports | ne pas mettre `SP` (défaut 875 kN/mm), à signaler |

---

## 2. Règles d'écriture

- Nom de carte en colonnes 1 à 4, colonne 5 vide, champs à partir de la colonne 6.
- Un champ s'écrit `XX=valeur`, **sans espace** autour du `=`. Champs séparés par
  un espace au moins. Leur ordre est libre, sauf dans `SPEC`.
- **80 colonnes au plus** par ligne.
- Suite d'une carte : ligne commençant par **au moins 5 espaces**. On ne coupe
  jamais un champ en deux.
- Commentaire : ligne commençant par `*`. **Jamais** de ligne `*` ni de ligne
  vide entre une carte et sa ligne de suite.
- Texte entre barres obliques : `TI=/POIDS PROPRE/`. Pas de `/` à l'intérieur.
  Longueurs maximales : `TI` d'un cas 29 caractères, `AL` 32, `PL` 38, `EN` 19.
- Point décimal, jamais de virgule. Au plus 7 caractères par nombre.
- Pas d'accents.
- Nom de point : **1 à 4 caractères**, lettres et chiffres. Interdits : `9999`,
  et `Y` ou `Z` suivi de trois chiffres (`Z001`).
- Numéro de cas `CA` : entier de 1 à 900, unique pour toutes les cartes de cas.

### Unités (métrique, `IU=0 OU=0`) — source d'erreur n° 1

| Grandeur | Unité | Champs |
|---|---|---|
| Longueurs du tracé, rayons de coude | **m** | `DX DY DZ RA AX AY AZ` |
| Diamètre, épaisseur | **mm** | `OD WT PD R2` |
| Déplacement imposé d'un ancrage | **mm** | `AMVT DX DY DZ` |
| Masse linéique | **kg/m** | `CROS MA` |
| Masse ponctuelle, masse de robinet | **tonnes** (1000 kg) | `LUMP MA`, `VALV MA` |
| Pression, contraintes | **MPa** | `PR SH SY` |
| Module d'Young | **GPa** (10³ N/mm²) | `EH` |
| Dilatation moyenne | **10⁻⁶/°C** | `EX` de `MATD` |
| Raideur | **kN/mm** | `SP` |
| Force | **kN** | `FO` |
| Accélération du spectre | **g** (diviser les m/s² par 9,81) | `SPEC` |

Exemples : un robinet de 85 kg s'écrit `MA=0.085` ; 150 bar s'écrit `PR=15.`.

---

## 3. Squelette et ordre obligatoire

Le programme s'arrête si les cartes d'analyse ne sont pas dans cet ordre.

```text
IDEN   identification
TITL   options
FREQ   analyse modale                    \
LCAS   cas statiques (poids, thermique)   |
RCAS   cas sismiques                      |  cartes d'analyse,
CCAS   combinaisons generales             |  ordre impose
CSTR   combinaisons de contraintes        |
SPEC   spectres                          /
MATH / MATD   materiaux                  \
CROS   sections (definition)              |
MATL   materiau courant                   |  cartes de structure
DESN   conditions de calcul               |
OPER   conditions de chaque cas           |
COOR   coordonnees de controle            |
geometrie, supports, masses               |
ENDP   fin                               /
```

---

## 4. Cartes d'analyse

### 4.1 `IDEN` et `TITL`

```text
IDEN JB=1 CD=8 IU=0 OU=0 GR=-Z VA=0 PL=/NOM DU PROJET/ EN=/AUTEUR/
TITL CV=10 MD=1 BL=3 SU=1 HS=1 PR=0 TI=/TITRE DU CALCUL/
```

| Champ | Sens | Valeur |
|---|---|---|
| `JB` | numéro de calcul, 1 à 9999 | 1 |
| `CD` | code : **8 = RCC-M niveau 2** | 8 |
| `IU`, `OU` | unités : 0 = métrique | 0 |
| `GR` | sens de la gravité (Z vertical vers le haut) | `-Z` |
| `VA` | 0 = calculer ; 2 = seulement vérifier les données | 0 |
| `CV` | édition : 6 = 2007, 7 = 2012, 8 = 2016, 9 = 2017, 10 = 2018, 11 = 2020, 12 = 2022 | 10 |
| `MD` | 1 = module à chaud | 1 |
| `BL` | 3 = poids réparti en statique, masses concentrées en dynamique | 3 |
| `SU`, `HS` | 1 = bilan des supports ; 1 = points les plus chargés | 1, 1 |
| `PR` | 0 = terme de pression P·D/4t | 0 |

Avec `MD=1`, PIPESTRESS ramène lui-même les efforts des cas thermiques au module
à froid. Ne rien corriger à la main.

### 4.2 `FREQ` — analyse modale

```text
FREQ RF=1 FR=50 MP=100 RP=9 TI=/ANALYSE MODALE/
```

| Champ | Sens |
|---|---|
| `RF` | cas statique qui donne le module E. `RF=1` (poids à 20 °C) : E à froid |
| `FR` | fréquence de coupure (Hz). Prendre le début du palier rigide du spectre |
| `MP` | fréquence de maillage des masses (Hz), **supérieure ou égale à `FR`** |
| `RP` | 9 = pas d'impression des modes ; 0 = tous les modes |

Une seule carte `FREQ` par fichier.

### 4.3 `LCAS` — cas statiques

```text
LCAS CA=1 TY=3 EQ=2 TI=/POIDS + PRESSION/
LCAS CA=2 TY=0 EQ=7 CY=7000 TI=/DILATATION/
```

| Champ | Sens |
|---|---|
| `TY` | **3** = poids en service ; **0** = dilatation ; 4 = poids en épreuve |
| `EQ` | équation vérifiée : **2** = éq. (6) ; **7** = éq. (7) |
| `CY` | nombre de cycles thermiques (cas thermique seulement) |
| `RF` | ne pas l'utiliser ici : chaque cas a sa propre carte `OPER` |

Une carte `LCAS TY=0` par état thermique (`CA=2`, `CA=3`…).

**Piège.** Le cas de poids doit avoir une carte `OPER` à la température ambiante.
À 300 °C, il contiendrait aussi la dilatation.

### 4.4 `RCAS` — cas sismiques

```text
RCAS CA=70 EV=1 TY=1 SU=C LO=0 FX=1. FY=1. FZ=1. TI=/SEISME SDD/
RCAS CA=71 EV=2 TY=2 SU=C LO=0 FX=1. FY=1. FZ=1. TI=/SEISME SMS/
```

| Champ | Sens |
|---|---|
| `EV` | numéro du spectre (`SPEC` de même `EV`) |
| `TY` | 1 = séisme avec maintien en service ; 2 = séisme d'arrêt sûr |
| `SU` | `C` = modes en CQC, directions en SRSS |
| `LO` | 0 = correction de masse manquante incluse |
| `FX FY FZ` | coefficients par direction. **Un champ absent vaut 0** : la direction est ignorée |

Un cas `RCAS` ne contient que le séisme. La vérification se fait en ajoutant le
poids, par `CSTR` (§ 4.6).

### 4.5 `CCAS` — combinaisons générales

Sert ici à deux choses.

**a) Charges sur supports et déplacements** (`OP=3` : pas de contraintes).

```text
CCAS CA=300 RF=1 ME=0 OP=3 C1=1 C2=2 TI=/POIDS+THERMIQUE/
CCAS CA=310 RF=1 ME=3 OP=3 C1=70 C2=1 TI=/POIDS + SEISME/
CCAS CA=311 RF=1 ME=3 OP=3 F1=-1. C1=70 C2=1 TI=/POIDS - SEISME/
CCAS CA=312 RF=1 ME=3 OP=3 C1=70 C2=1 C3=2 TI=/POIDS+THERM + SEISME/
CCAS CA=313 RF=1 ME=3 OP=3 F1=-1. C1=70 C2=1 C3=2 TI=/POIDS+THERM - SEISME/
```

**b) Étendue entre plusieurs états thermiques** (inutile avec un seul état).

```text
CCAS CA=200 RF=2 ME=9 EQ=7 OP=6 C1=2 C2=3 TI=/ETENDUE THERMIQUE/
```

| Champ | Sens |
|---|---|
| `RF` | cas statique de référence, qui donne la pression. **Obligatoire** avec `MD=1` |
| `ME` | 0 = somme algébrique ; 1 = somme des valeurs absolues ; 2 = SRSS ; 3 = séisme ± ; 9 = étendue des moments |
| `C1`, `C2`, `C3`… | numéros des cas combinés |
| `F1`, `F2`, `F3`… | coefficients (1 si absent) |
| `OP` | 0 = tout ; 3 = déplacements et réactions ; 5 = réactions ; 6 = efforts et contraintes |

**Avec `ME=3`, le cas sismique est toujours `C1`** ; les cas signés viennent après.

### 4.6 `CSTR` — combinaisons de contraintes

```text
CSTR CA=400 RF=1 ME=0 EQ=8 OP=6 MA=1 MC=2 TI=/EQ 8/
CSTR CA=500 RF=1 ME=3 EQ=3 OP=6 MA=1 MB=70 TI=/EQ 10 NIVEAU B/
CSTR CA=520 RF=1 ME=3 EQ=5 OP=6 MA=1 MB=71 TI=/EQ 10 NIVEAU D/
```

`MA` = cas de poids, `MB` = cas sismique, `MC` = cas thermique ou étendue.
`RF` est obligatoire et vaut le cas de poids.

| À vérifier | Carte | `EQ` | Limite (RCC-M C) |
|---|---|---|---|
| Éq. (6), poids + pression | `LCAS TY=3` | 2 | S_h |
| Éq. (7), dilatation | `LCAS TY=0` (ou `CCAS ME=9`) | 7 | S_A |
| Éq. (8), poids + pression + dilatation | `CSTR ME=0 MA MC` | 8 | S_h + S_A |
| Éq. (10) niveau B | `CSTR ME=3 MA MB` | 3 | 1,2 S_h |
| Éq. (10) niveau C | `CSTR ME=3 MA MB` | 4 | 1,8 S_h |
| Éq. (10) niveau D | `CSTR ME=3 MA MB` | 5 | 2,4 S_h |

L'équation (8) n'est à justifier qu'aux points où (7) n'est pas satisfaite.
Le niveau de critère de chaque séisme est une donnée du projet : le demander.

Si l'utilisateur ne veut que des `CCAS`, l'équation (10) s'écrit aussi
`CCAS CA=500 RF=1 ME=3 EQ=3 OP=6 C1=70 C2=1`. Préférer `CSTR`.

### 4.7 `SPEC` — spectres

```text
SPEC EV=1 FP=0 ME=3 BT=5. TI=/SDD 5 POUR CENT/
     LV=1
     DI=XY
     0.5/0.10 3.0/0.60 12.0/0.60 25.0/0.25 33.0/0.20 100.0/0.20
     DI=Z
     0.5/0.07 3.0/0.40 12.0/0.40 25.0/0.17 33.0/0.13 100.0/0.13
```

- Couples `frequence/acceleration` : Hz croissants, accélération en **g**.
- `FP=0` : fréquence. `ME` : interpolation, 0 = linéaire, 3 = log(f) – linéaire,
  4 = log – log.
- `BT` : amortissement en %. **Toujours le donner** : sans lui, PIPESTRESS prend
  l'amortissement variable du Code Case N-411-1.
- `LV=1` : un seul niveau de supports. `DI` : `X`, `Y`, `Z`, `XY` ou `XYZ`.
  Les trois directions doivent être couvertes.
- Ordre fixe : `LV`, puis `DI`, puis ses couples, puis le `DI` suivant.
- Le spectre commence sous la première fréquence propre et va **jusqu'à `FR` au
  moins**. Sinon, prolonger à l'accélération du palier rigide et le signaler.

---

## 5. Matériaux, sections, conditions

### 5.1 `MATH`, `MATD`, `MATL`

```text
MATH CD=100 EX=2 TY=1 TX=350. TA=20. AL=/P265GH/
MATD TE=20.  EH=203. EX=11.2 SH=118. SY=265.
MATD TE=100. EH=198. EX=11.7 SH=118. SY=226.
MATD TE=200. EH=191. EX=12.5 SH=118. SY=192.
MATD TE=300. EH=184. EX=13.3 SH=118. SY=154.
MATD TE=350. EH=180. EX=13.6 SH=116. SY=141.
```

| Champ | Sens |
|---|---|
| `CD` | numéro choisi, **supérieur à 20** (100, 101…) |
| `EX=2` (de `MATH`) | `EX` des `MATD` est le coefficient moyen α depuis `TA` |
| `TY` | 1 = acier au carbone ; 2 = faiblement allié ; 4 = inox austénitique |
| `TX`, `TA` | température maximale ; température ambiante |
| `TE EH EX SH SY` | température, E, α, contrainte admissible S, limite d'élasticité |

Deux cartes `MATD` au moins, températures croissantes, couvrant de 20 °C à la
température de calcul. Autre exemple, inox type 304L :

```text
MATH CD=101 EX=2 TY=4 TX=350. TA=20. AL=/Z2CN18-10/
MATD TE=20.  EH=197. EX=15.3 SH=115. SY=172.
MATD TE=100. EH=191. EX=16.0 SH=115. SY=145.
MATD TE=200. EH=184. EX=16.8 SH=108. SY=121.
MATD TE=300. EH=176. EX=17.5 SH=98.  SY=108.
MATD TE=350. EH=172. EX=17.8 SH=94.  SY=104.
```

> Ces valeurs sont **indicatives**. Les remplacer par celles du RCC-M (annexe Z I)
> applicables au projet, et le rappeler à l'utilisateur.

`MATL CD=100` choisit le matériau des éléments qui suivent, jusqu'au prochain `MATL`.

### 5.2 `CROS`

```text
CROS CD=1 OD=219.1 WT=8.18 MA=42.55 SO=1. ST=1.
```

`MA` = masse du tube **et du calorifuge**, sans le fluide (kg/m). `SO` = densité
du fluide (eau 1, gaz 0). `ST` = densité du fluide d'épreuve (1).

- Première fois : définir la section avec tous ses champs.
- Ensuite : `CROS CD=1` seul la rappelle. Elle vaut pour les éléments suivants,
  jusqu'au prochain `CROS`.

Masse du tube : `π·(OD − WT)·WT·ρ·10⁻⁶`, avec ρ = 7850 (carbone) ou 7900 (inox).
Masse du calorifuge à ajouter : `π·(OD + e)·e·ρc·10⁻⁶` (mm et kg/m³).

### 5.3 Dimensions courantes

Épaisseur (mm) / masse du tube nu (kg/m). Rayon de coude 1,5 D (ASME B16.9).

| DN | OD | Carbone Sch 40 | Carbone Sch 80 | Inox 10S | Inox 40S | RA (m) |
|---|---|---|---|---|---|---|
| 25 | 33.4 | 3.38 / 2.50 | 4.55 / 3.24 | 2.77 / 2.11 | 3.38 / 2.52 | 0.038 |
| 40 | 48.3 | 3.68 / 4.05 | 5.08 / 5.41 | 2.77 / 3.13 | 3.68 / 4.08 | 0.057 |
| 50 | 60.3 | 3.91 / 5.44 | 5.54 / 7.48 | 2.77 / 3.96 | 3.91 / 5.47 | 0.076 |
| 65 | 73.0 | 5.16 / 8.63 | 7.01 / 11.41 | 3.05 / 5.29 | 5.16 / 8.69 | 0.095 |
| 80 | 88.9 | 5.49 / 11.29 | 7.62 / 15.27 | 3.05 / 6.50 | 5.49 / 11.36 | 0.114 |
| 100 | 114.3 | 6.02 / 16.08 | 8.56 / 22.32 | 3.05 / 8.42 | 6.02 / 16.18 | 0.152 |
| 150 | 168.3 | 7.11 / 28.26 | 10.97 / 42.56 | 3.40 / 13.91 | 7.11 / 28.44 | 0.229 |
| 200 | 219.1 | 8.18 / 42.55 | 12.70 / 64.64 | 3.76 / 20.10 | 8.18 / 42.82 | 0.305 |
| 250 | 273.1 | 9.27 / 60.31 | 15.09 / 96.02 | 4.19 / 27.96 | 9.27 / 60.70 | 0.381 |
| 300 | 323.9 | 10.31 / 79.73 | 17.48 / 132.09 | 4.57 / 36.22 | 9.53 / 74.36 | 0.457 |

### 5.4 `DESN` et `OPER`

```text
DESN TE=300. PR=3.
OPER CA=1 TE=20. PR=3.
OPER CA=2 TE=280. PR=3.
```

- `DESN` : température et pression de calcul. `TE` fixe la contrainte S_h.
- **Une carte `OPER` par carte `LCAS`**, et seulement pour elles : jamais pour
  `RCAS`, `CCAS` ou `CSTR`.
- Cas de poids : température ambiante (celle de `TA`) et pression de calcul.
- Cas thermique : température de l'état étudié.
- Ces cartes valent pour les éléments qui suivent. Pour une dérivation à une
  autre température, écrire de nouvelles cartes `OPER` après sa carte `JUNC`, puis
  remettre les anciennes avant la branche suivante.

---

## 6. Géométrie

### 6.1 Principe

La ligne part d'un point connu. Chaque élément donne le **vecteur** vers le point
suivant. Commencer par un tableau :

| De | À | Élément | DX | DY | DZ |
|---|---|---|---|---|---|
| 10 | 20 | TANG | 2.0 | | |

Numéroter de 10 en 10. Créer un point à chaque support, masse, té, changement de
section, robinet et extrémité.

### 6.2 `COOR` et `ANCH`

```text
COOR PT=10 AX=0. AY=0. AZ=0.
COOR PT=60 AX=3.5 AY=3.5 AZ=2.5
ANCH PT=10
```

`COOR` : coordonnées du départ, et de chaque ancrage ou extrémité libre pour
contrôle. Elles doivent être égales au départ plus la somme des vecteurs.

`ANCH` : point fixe (6 blocages rigides). Il se place au début de la ligne, ou
juste après l'élément qui arrive au point. Une extrémité libre n'a pas de carte.

Déplacement d'un ancrage dans un cas thermique (mm), juste après son `ANCH` :

```text
ANCH PT=60
AMVT CA=2 PT=60 DX=1.5 DZ=3.
```

### 6.3 `TANG` — tube droit

`TANG PT=20 DX=2.0` : du point précédent au point 20. Tube oblique : donner
plusieurs composantes, `TANG PT=30 DX=1.0 DZ=1.0`.

### 6.4 `BRAD` — coude

```text
TANG PT=20 DX=3.0
BRAD PT=21 RA=0.305
TANG PT=30 DY=2.0
```

- `BRAD` se place **entre deux éléments droits** de directions différentes.
  L'angle se déduit de ces directions.
- **Les longueurs des deux `TANG` vont jusqu'à l'intersection des axes**, pas
  jusqu'au début du coude. Ne pas retrancher le rayon.
- Le point 20 devient le **début** du coude, le point 21 sa **fin**. Donc le point
  du `TANG` qui précède un `BRAD` ne peut être ni un té, ni un support censé être
  à l'intersection.
- Tout changement de direction demande un `BRAD`.
- Longueur minimale d'un `TANG` voisin d'un coude : plus de `RA` à 90°
  (`RA·tan(θ/2)` pour un angle θ). Entre deux coudes : plus de la somme des deux.
- Coude collé à un ancrage, à un té ou à un autre coude : remplacer le `TANG` de
  longueur nulle par `TANP`, sans `PT`, qui donne le vecteur jusqu'à l'intersection :

```text
ANCH PT=10
TANP DX=0.305
BRAD PT=20 RA=0.305
TANG PT=30 DY=-4.5
```

> Certains utilisateurs écrivent « BRAND ». La carte de coude est `BRAD` ; la
> carte de départ de dérivation est `BRAN`. Il n'existe pas de carte `BRAND`.

### 6.5 Tés et piquages : `JUNC` + `CROS` + `BRAN`

D'abord **tout le collecteur**, avec un point à l'intersection des axes. Ensuite
chaque dérivation, repartant de ce point :

```text
CROS CD=1
TANG PT=30 DX=2.0
TANG PT=40 DX=2.0
* ... fin du collecteur, puis derivation :
JUNC PT=30
CROS CD=2
BRAN PT=101 TE=1 DZ=0.3
TANG PT=102 DZ=1.5
```

1. `JUNC PT=30` : reprise au point du té, déjà créé.
2. `CROS` : section de la dérivation (toujours la remettre).
3. `BRAN` : **premier élément** de la dérivation, qui porte le type de té. Sa
   longueur part de **l'axe** du collecteur : elle doit dépasser OD/2 du collecteur.
4. La suite est en `TANG`, `BRAD`, etc.

| Type | Champs de `BRAN` |
|---|---|
| Té forgé à souder (ASME B16.9) | `TE=1` |
| Piquage soudé **non renforcé** | `TE=3` |
| Piquage soudé **avec anneau de renfort** d'épaisseur e (mm) | `TE=3 PD=e` (e ≤ 1,5 × épaisseur du collecteur) |
| Piquage conforme à la figure C 3680.2, congé de rayon r (mm) | `TE=0 R2=r` |

Contraintes de forme :

- Au té, **trois éléments exactement** : deux `TANG` alignés de même section
  (collecteur) et un `BRAN`. Ni coude, ni robinet, ni réduction au contact du
  point : intercaler un `TANG`.
- La dérivation est perpendiculaire au collecteur (tolérance 5°) et n'est pas plus
  grosse que lui.
- Avec `TE=0`, sans `R2` l'indice de contrainte peut être doublé : demander le rayon.
- Type inconnu : le demander. À défaut, `TE=3` sans `PD`, à signaler.

### 6.6 `CRED` — réduction concentrique

```text
CRED PT=56 EW=2 DX=0.152 AN=9.5
CROS CD=2
```

La carte `CROS` de sortie doit suivre **immédiatement**. `AN` = angle du cône en
degrés (60 si absent, pénalisant). `EW` = soudure : 2 = brute, 1 = arasée.

### 6.7 `VALV` — robinet

```text
VALV PT=102 DX=0.4 MA=0.12 PB=102B TH=10.
```

`DX` = longueur totale face à face. `MA` = masse en **tonnes**, hors fluide. `PB` =
nom du point milieu où la masse s'applique. `TH` = facteur d'épaisseur qui rigidifie
(1 à 10, défaut 3). Motorisation excentrée : ajouter `PC=102C BZ=0.5` (décalage en m) ;
la masse passe alors au point `PC`.

---

## 7. Supports

### 7.1 `RSTN` — blocage dans une direction

Une carte par direction, avec un vecteur directeur :

```text
RSTN PT=20 DZ=1.
RSTN PT=20 DY=1.
```

| Support, tube horizontal suivant X | Cartes |
|---|---|
| Appui vertical | `DZ=1.` |
| Appui guidé (vertical + latéral) | `DZ=1.` et `DY=1.` |
| Butée axiale | `DX=1.` |

- Tube vertical suivant Z : le guidage est `DX=1.` et `DY=1.`.
- `SP=` raideur en kN/mm. Absente : 875 kN/mm.
- `RSTN` agit **dans les deux sens**, sans jeu ni frottement. Un appui simple est
  donc aussi retenu vers le haut : le signaler.
- Placer la carte juste après l'élément qui crée le point.
- **Jamais de `RSTN` sur un point `ANCH`.**

### 7.2 Autres supports

| Carte | Usage | Exemple |
|---|---|---|
| `SNUB` | dispositif auto-bloquant : actif en séisme seulement | `SNUB PT=40 DY=1. SP=100.` |
| `VSUP` | support à ressort : raideur (kN/mm) et effort de poids (kN) vers le haut | `VSUP PT=40 DZ=1. SP=0.15 FO=3.46` |
| `CSUP` | support constant : effort (kN), sans raideur | `CSUP PT=54 DZ=1. FO=1.18` |

---

## 8. Masses

- **Tube, calorifuge** : `CROS MA`, en kg/m. **Fluide** : `CROS SO`.
- **Robinet** : `VALV MA`, en tonnes.
- **Bride, instrument** : `LUMP`, en **tonnes**, placée **immédiatement** après
  l'élément qui arrive au même point (avant les supports de ce point) :

```text
TANG PT=202 DZ=-0.5
LUMP PT=202 MA=0.015
```

---

## 9. Exemple A — ligne simple

DN100 Sch 40, P265GH, 3 MPa, 200 °C, eau. Deux coudes, deux appuis guidés, un
séisme au niveau C. Remplacer matériau et spectre par ceux du projet.

```fre
IDEN JB=1 CD=8 IU=0 OU=0 GR=-Z VA=0 PL=/EXEMPLE A/
TITL CV=10 MD=1 BL=3 SU=1 HS=1 PR=0 TI=/LIGNE SIMPLE DN100/
* ---------- ANALYSES
FREQ RF=1 FR=50 MP=100 RP=9 TI=/ANALYSE MODALE/
LCAS CA=1 TY=3 EQ=2 TI=/POIDS + PRESSION/
LCAS CA=2 TY=0 EQ=7 CY=7000 TI=/DILATATION 200 C/
RCAS CA=70 EV=1 TY=2 SU=C LO=0 FX=1. FY=1. FZ=1. TI=/SEISME/
CCAS CA=300 RF=1 ME=0 OP=3 C1=1 C2=2 TI=/POIDS+THERMIQUE/
CCAS CA=310 RF=1 ME=3 OP=3 C1=70 C2=1 TI=/POIDS + SEISME/
CCAS CA=311 RF=1 ME=3 OP=3 F1=-1. C1=70 C2=1 TI=/POIDS - SEISME/
CCAS CA=312 RF=1 ME=3 OP=3 C1=70 C2=1 C3=2 TI=/POIDS+THERM + SEISME/
CCAS CA=313 RF=1 ME=3 OP=3 F1=-1. C1=70 C2=1 C3=2 TI=/POIDS+THERM - SEISME/
CSTR CA=400 RF=1 ME=0 EQ=8 OP=6 MA=1 MC=2 TI=/EQ 8/
CSTR CA=510 RF=1 ME=3 EQ=4 OP=6 MA=1 MB=70 TI=/EQ 10 NIVEAU C/
SPEC EV=1 FP=0 ME=3 BT=5. TI=/SPECTRE 5 POUR CENT/
     LV=1
     DI=XY
     0.5/0.10 3.0/0.60 12.0/0.60 25.0/0.25 33.0/0.20 100.0/0.20
     DI=Z
     0.5/0.07 3.0/0.40 12.0/0.40 25.0/0.17 33.0/0.13 100.0/0.13
* ---------- MATERIAU, SECTION, CONDITIONS
MATH CD=100 EX=2 TY=1 TX=350. TA=20. AL=/P265GH/
MATD TE=20.  EH=203. EX=11.2 SH=118. SY=265.
MATD TE=100. EH=198. EX=11.7 SH=118. SY=226.
MATD TE=200. EH=191. EX=12.5 SH=118. SY=192.
MATD TE=300. EH=184. EX=13.3 SH=118. SY=154.
CROS CD=1 OD=114.3 WT=6.02 MA=16.08 SO=1. ST=1.
MATL CD=100
DESN TE=200. PR=3.
OPER CA=1 TE=20. PR=3.
OPER CA=2 TE=200. PR=3.
COOR PT=10 AX=0. AY=0. AZ=0.
COOR PT=60 AX=3.5 AY=3.5 AZ=2.5
* ---------- GEOMETRIE
CROS CD=1
ANCH PT=10
TANG PT=20 DX=2.0
RSTN PT=20 DZ=1.
RSTN PT=20 DY=1.
TANG PT=30 DX=1.5
BRAD PT=31 RA=0.152
TANG PT=40 DZ=2.5
BRAD PT=41 RA=0.152
TANG PT=50 DY=1.5
RSTN PT=50 DZ=1.
RSTN PT=50 DX=1.
TANG PT=60 DY=2.0
ANCH PT=60
ENDP
```

---

## 10. Exemple B — collecteur avec té, piquage, réduction, robinet

Collecteur DN200 réduit en DN150, dérivation DN150 sur té forgé avec robinet de
120 kg, purge DN50 en piquage non renforcé avec bride de 15 kg en bout. Séisme SDD
au niveau B, SMS au niveau D. Ancrage 107 déplacé à chaud.

```fre
IDEN JB=2 CD=8 IU=0 OU=0 GR=-Z VA=0 PL=/EXEMPLE B/
TITL CV=10 MD=1 BL=3 SU=1 HS=1 PR=0 TI=/COLLECTEUR DN200 ET DERIVATIONS/
* ---------- ANALYSES
FREQ RF=1 FR=50 MP=100 RP=9 TI=/ANALYSE MODALE/
LCAS CA=1 TY=3 EQ=2 TI=/POIDS + PRESSION/
LCAS CA=2 TY=0 EQ=7 CY=7000 TI=/DILATATION 280 C/
RCAS CA=70 EV=1 TY=1 SU=C LO=0 FX=1. FY=1. FZ=1. TI=/SEISME SDD/
RCAS CA=71 EV=2 TY=2 SU=C LO=0 FX=1. FY=1. FZ=1. TI=/SEISME SMS/
CCAS CA=300 RF=1 ME=0 OP=3 C1=1 C2=2 TI=/POIDS+THERMIQUE/
CCAS CA=310 RF=1 ME=3 OP=3 C1=71 C2=1 TI=/POIDS + SMS/
CCAS CA=311 RF=1 ME=3 OP=3 F1=-1. C1=71 C2=1 TI=/POIDS - SMS/
CCAS CA=312 RF=1 ME=3 OP=3 C1=71 C2=1 C3=2 TI=/POIDS+THERM + SMS/
CCAS CA=313 RF=1 ME=3 OP=3 F1=-1. C1=71 C2=1 C3=2 TI=/POIDS+THERM - SMS/
CSTR CA=400 RF=1 ME=0 EQ=8 OP=6 MA=1 MC=2 TI=/EQ 8/
CSTR CA=500 RF=1 ME=3 EQ=3 OP=6 MA=1 MB=70 TI=/EQ 10 NIVEAU B - SDD/
CSTR CA=520 RF=1 ME=3 EQ=5 OP=6 MA=1 MB=71 TI=/EQ 10 NIVEAU D - SMS/
SPEC EV=1 FP=0 ME=3 BT=5. TI=/SDD/
     LV=1
     DI=XY
     0.5/0.10 3.0/0.60 12.0/0.60 25.0/0.25 33.0/0.20 100.0/0.20
     DI=Z
     0.5/0.07 3.0/0.40 12.0/0.40 25.0/0.17 33.0/0.13 100.0/0.13
SPEC EV=2 FP=0 ME=3 BT=5. TI=/SMS/
     LV=1
     DI=XY
     0.5/0.20 3.0/1.20 12.0/1.20 25.0/0.50 33.0/0.40 100.0/0.40
     DI=Z
     0.5/0.14 3.0/0.80 12.0/0.80 25.0/0.34 33.0/0.26 100.0/0.26
* ---------- MATERIAU, SECTIONS, CONDITIONS
MATH CD=100 EX=2 TY=1 TX=350. TA=20. AL=/P265GH/
MATD TE=20.  EH=203. EX=11.2 SH=118. SY=265.
MATD TE=100. EH=198. EX=11.7 SH=118. SY=226.
MATD TE=200. EH=191. EX=12.5 SH=118. SY=192.
MATD TE=300. EH=184. EX=13.3 SH=118. SY=154.
MATD TE=350. EH=180. EX=13.6 SH=116. SY=141.
CROS CD=1 OD=219.1 WT=8.18 MA=42.55 SO=1. ST=1.
CROS CD=2 OD=168.3 WT=7.11 MA=28.26 SO=1. ST=1.
CROS CD=3 OD=60.3 WT=3.91 MA=5.44 SO=1. ST=1.
MATL CD=100
DESN TE=300. PR=3.
OPER CA=1 TE=20. PR=3.
OPER CA=2 TE=280. PR=3.
COOR PT=10 AX=0. AY=0. AZ=0.
COOR PT=70 AX=11.152 AY=0. AZ=0.
COOR PT=107 AX=4.0 AY=4.0 AZ=1.7
COOR PT=202 AX=7.5 AY=0. AZ=-0.7
* ---------- COLLECTEUR
CROS CD=1
ANCH PT=10
TANG PT=20 DX=2.0
RSTN PT=20 DZ=1.
RSTN PT=20 DY=1.
TANG PT=30 DX=2.0
TANG PT=40 DX=2.0
RSTN PT=40 DZ=1.
TANG PT=50 DX=1.5
TANG PT=55 DX=0.5
CRED PT=56 EW=2 DX=0.152 AN=9.5
CROS CD=2
TANG PT=60 DX=1.5
RSTN PT=60 DZ=1.
RSTN PT=60 DY=1.
TANG PT=70 DX=1.5
ANCH PT=70
* ---------- DERIVATION DN150, TE FORGE AU POINT 30
JUNC PT=30
CROS CD=2
BRAN PT=101 TE=1 DZ=0.3
VALV PT=102 DZ=0.4 MA=0.12 PB=102B TH=10.
TANG PT=104 DZ=1.0
BRAD PT=105 RA=0.229
TANG PT=106 DY=2.0
RSTN PT=106 DZ=1.
RSTN PT=106 DX=1.
TANG PT=107 DY=2.0
ANCH PT=107
AMVT CA=2 PT=107 DZ=3.
* ---------- PURGE DN50, PIQUAGE NON RENFORCE AU POINT 50
JUNC PT=50
CROS CD=3
BRAN PT=201 TE=3 DZ=-0.2
TANG PT=202 DZ=-0.5
LUMP PT=202 MA=0.015
ENDP
```

---

## 11. Liste de contrôle avant de rendre le fichier

**Écriture**
- [ ] Aucune ligne de plus de 80 colonnes ; suites avec au moins 5 espaces.
- [ ] Points de 4 caractères au plus ; numéros de cas uniques, de 1 à 900.

**Analyses**
- [ ] Ordre `IDEN TITL FREQ LCAS RCAS CCAS CSTR SPEC`, puis structure, puis `ENDP`.
- [ ] Une carte `OPER` par `LCAS`, et aucune autre ; poids à la température ambiante.
- [ ] Chaque `RCAS` a `FX FY FZ` et un `SPEC` de même `EV`, avec `BT`.
- [ ] Chaque `CCAS` et `CSTR` a `RF` et ne cite que des cas définis avant.
- [ ] Avec `CCAS ME=3`, le séisme est en `C1`.
- [ ] `MP` ≥ `FR` ; les spectres couvrent `FR`, en g.

**Géométrie**
- [ ] Chaque point est créé une seule fois ; seul `JUNC` y revient.
- [ ] Chaque changement de direction a son `BRAD`, avec des longueurs suffisantes.
- [ ] Chaque té : deux `TANG` alignés de même section, plus un `BRAN`.
- [ ] Chaque dérivation commence par `JUNC`, `CROS`, `BRAN`.
- [ ] Chaque `CRED` est suivi immédiatement d'un `CROS`.
- [ ] La somme des vecteurs redonne les coordonnées des `COOR`.
- [ ] Aucun `RSTN` sur un `ANCH`.

**Unités**
- [ ] `LUMP` et `VALV` en tonnes, `CROS` en kg/m, tracé en m, sections en mm.

## Erreurs fréquentes au calcul

| Message (extrait) | Cause probable |
|---|---|
| `ANALYSIS CONTROL CARD MISSING OR OUT OF ORDER` | ordre du § 3 non respecté |
| `Card following reducer must be ... CROS` | `CROS` absent juste après `CRED` |
| `Only junction points may be multiply defined` | point créé deux fois |
| `Point no. of mass ... does not agree` | `LUMP` pas placé juste après son point |
| `Restraints are not permitted at anchor points` | `RSTN` sur un `ANCH` |
| `All members meeting at a tee must be tangents` | coude, robinet ou réduction collé au té |
| `Length of branch member is less than half the run diameter` | `BRAN` trop court |
| `Next element is too short for the bend` | `TANG` plus court que `RA·tan(θ/2)` |
| `Operating cards may not be present for load cases using reference case` | `OPER` donnée à un cas qui a `RF` |
| `Coordinate error` | `COOR` différente de la somme des vecteurs |
| `Structure not simply connected` | dérivation non raccordée : `JUNC` absent ou faux |

Messages d'erreur dans `nom.err` ; vérification des données dans `nom.pri` ;
résultats statiques `nom.prl`, séisme `nom.prr`, combinaisons `nom.prc`, bilan des
supports `nom.pre`.

---

## 12. Hors du guide

À signaler à l'utilisateur, sans improviser : déplacements sismiques différentiels
d'ancrages, spectres différents selon les supports, jeux et frottements, appuis qui
décollent, chocs hydrauliques, tassements, fatigue et niveau 1, brides, soufflets,
tuyauterie enterrée, tés obliques, coudes à onglets.

## Sources

- **PIPESTRESS Help, version 5** (Hexagon, docs.hexagonppm.com) : syntaxe, champs,
  unités, valeurs par défaut, tableaux 2.1, 2.2c, 2.2-1, 2.6, 3.1, 3.2a, 3.4, 3.5 et
  3.10, messages d'erreur.
- **Jeux de données déjà exécutés** du dépôt ([`docs/validation`](../validation/README.md)) :
  ordre des cartes, combinaisons `CSTR`, tés, réduction, supports.
- **RCC-M niveau 2** : limites des équations, d'après la fiche
  [`docs/codes/RCC-M.md`](../codes/RCC-M.md).
