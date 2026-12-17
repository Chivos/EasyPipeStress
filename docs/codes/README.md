# Codes de vérification

L'application vérifie les contraintes selon quatre codes, au choix dans l'onglet
Code. Le principe commun (ce qui change d'un code à l'autre, ce qui reste
identique) est décrit dans [THEORIE § 4](../THEORIE.md). Chaque code a sa fiche,
toutes construites sur le même modèle.

| Code | Texte suivi | Fiche | Module | Relecture sur le texte |
|---|---|---|---|---|
| RCC-M, volume C (niveau 2) — code par défaut | Édition 2012, modificatif 2015 : C 3640, C 3650, C 3672, C 3673, C 3680 | [RCC-M.md](RCC-M.md) | [`rccm-c.js`](../../src/codes/rccm-c.js) | Paragraphe par paragraphe ; C 3643, C 3659 et annexe Z I à relire |
| EN 13480-3 | Édition 2017 (F), version 1 : article 12, annexe H, §6.1 et §6.2.3 | [EN-13480-3.md](EN-13480-3.md) | [`en13480.js`](../../src/codes/en13480.js) | À l'implémentation ; nouvelle relecture en attente du texte |
| ASME B31.3 | Édition 2012 : §302.3.5, §302.3.6, §304, §319, §320, Appendix D | [ASME-B31.3.md](ASME-B31.3.md) | [`b31-3.js`](../../src/codes/b31-3.js) | À l'implémentation et sur les exemples de l'annexe S ; critères et notes du tableau D300 relus de nouveau |
| CODETI | Édition 2006, Division 1, partie C, section C3 | [CODETI.md](CODETI.md) | [`codeti.js`](../../src/codes/codeti.js) | À l'implémentation ; critères C3.3 relus de nouveau |

## Modèle d'une fiche

1. **En-tête** : texte et édition suivis, module de l'application, état de la
   relecture, particularités du code.
2. **Équations appliquées** : tableau des critères vérifiés, avec leur
   référence dans le texte.
3. **Précisions** : moments et modules d'inertie, coefficients
   d'intensification et de flexibilité, admissibles, niveaux, cumuls.
4. **Choix de l'application** : là où le texte laisse une latitude, ou n'est
   pas suivi à la lettre.
5. **Suivi de conformité** : chaque exigence, ce que fait l'application et son
   état.
6. **Non repris et paragraphes à relire.**

La fiche du RCC-M comporte en plus l'audit de l'implémentation et la liste des
évolutions qui découlent du texte.

États : **conforme** (relu, appliqué tel quel), **hypothèse** (appliqué avec un
choix à connaître), **non traité** (exigence absente de l'application), **à
relire** (texte non vu). « (option) » signale une exigence appliquée par un
réglage du projet ou du code.

Les fiches ne reproduisent pas les textes : seules les formules et le sens des
exigences sont repris.
