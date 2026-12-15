# Remédiation Physique Chimie

Outil élève : choisir une notion → diagnostic → remédiation (fiche + exercices adaptatifs) → test final → rapport PDF.
Tout reste sur l'appareil de l'élève (localStorage + fichier de sauvegarde .json).

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Accueil : menu des notions, principe, « Qui es-tu ? », comment reprendre plus tard |
| `notion.html?n=<id>` | Parcours d'une notion (lien direct possible à donner aux élèves) |
| `notions/catalogue.js` | **Liste des domaines et des notions du menu** |
| `assets/accueil.js` | Accueil : cartes par domaine, jauge de progression, identité, sauvegarde |
| `assets/accueil.css` | Mise en forme propre à l'accueil |
| `notions/chiffres-significatifs.js` | Contenu de la notion : points, fiches, rappels, générateurs d'exercices |
| `notions/vecteurs.js` | Notion « Les vecteurs en physique-chimie » (7 points, figures SVG générées) |
| `notions/vecteurs-mouvement.js` | Notion « Vecteurs position, vitesse et accélération » (Terminale, 7 points) |
| `notions/tableau-avancement.js` | Notion « Tableau d'avancement » (Seconde → Terminale, 7 points) |
| `assets/parcours.js` | Moteur commun (diagnostic, remédiation, test final, rapport PDF) |
| `assets/num.js` | Outils numériques communs (lecture des réponses, correction, notation scientifique) |
| `assets/commun.js` | Sauvegarde, identité, fichier .json |
| `assets/style.css` | Mise en forme |

## Ajouter une notion

1. Copier `notions/chiffres-significatifs.js` en `notions/<id>.js` et remplacer les points, fiches et générateurs.
2. Ajouter une entrée dans `notions/catalogue.js` (même `id`), avec `domaine:` égal à l'`id` d'un domaine de `RPC_DOMAINES`. `bientot: true` l'affiche en « Bientôt disponible » (pas de fichier nécessaire).

## Ajouter un domaine

Ajouter une ligne `{ id, nom, couleur: [début, fin] }` dans `RPC_DOMAINES` (`notions/catalogue.js`), à la place voulue : l'ordre de la liste est l'ordre d'affichage. Choisir deux couleurs assez foncées (contraste ≥ 4,5:1 avec le texte blanc).

## Jauge de l'accueil

Jauge = points acquis / nombre de points de la notion (les points présents dans le test diagnostique). Pour chaque point, c'est le dernier événement qui compte : diagnostic ou test final réussi en entier sur ce point, ou série d'entraînement réussie à au moins 4 / 5. C'est la même règle que le statut « Acquis / Consolidé » de la page de la notion ; si `SEUIL` change dans `assets/parcours.js`, le changer aussi dans `assets/accueil.js`.
Pas de diagnostic terminé : jauge vide et grisée (« Pas commencé » ou « Diagnostic en cours »).

Types de questions disponibles (`assets/num.js`) :
- `qcm` : options + bonne réponse ;
- `int` : entier ;
- `num` : nombre jugé sur la valeur **et** le nombre de chiffres significatifs ;
- `val` : nombre signé jugé avec une tolérance (`tol`), avec des messages ciblés pour les erreurs typiques (`traps`, `signMsg`).

## Mode démo

`notion.html?n=chiffres-significatifs&demo` : parcours fictif pour tester le rapport PDF (stocké à part).

## Reprise de l'ancien outil

Si l'élève a déjà utilisé `chiffres-significatifs.html` sur le même site, sa progression est reprise automatiquement ; les anciens fichiers de sauvegarde sont aussi acceptés.

## Mise en ligne d'une modification de l'accueil

Dans `index.html`, les fichiers sont chargés avec un numéro de version (`?v=20261215`). Après une modification de `catalogue.js`, `accueil.js`, `accueil.css`, `commun.js` ou `style.css`, changer ce numéro sur les 5 lignes (par exemple la date du jour) : les navigateurs des élèves chargeront tout de suite la nouvelle version au lieu de garder l'ancienne en mémoire jusqu'à 10 minutes.
