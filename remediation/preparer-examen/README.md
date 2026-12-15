# Préparer un examen

Module du site Remédiation : l'élève de terminale construit un planning de révision étalé jusqu'à son épreuve. Le planning s'appuie sur les 4 piliers de l'apprentissage (cadre de S. Dehaene) : **attention, engagement actif, retour d'information, consolidation**. L'outil explique aussi à l'élève pourquoi ces méthodes fonctionnent.

- **Physique-chimie (mode complet)** : les activités viennent des fichiers COURS et SENTRAINER de la professeure. On y trouve des questions de restitution avec leurs réponses, des points clés, des flashcards et les questions des exercices. S'y ajoutent des exercices Labolycée chronométrés, avec un lien vers le site.
- **Autres disciplines (mode planning)** : des séances typées avec des consignes de méthode. L'élève indique ses propres ressources ; l'outil n'en propose aucune.
- **Aucune donnée personnelle** : pas de nom, pas de compte. Tout est enregistré dans le navigateur de l'élève (`localStorage`). L'élève peut exporter et importer un fichier JSON pour changer d'appareil.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Application élève (assistant, Aujourd'hui, Calendrier, Pourquoi ?, Mes examens) |
| `comment-ca-marche.html` | Page « Comment ça marche ? » : les 4 piliers, proposée au premier lancement |
| `data/config.json` | Examens proposés, disciplines, lien OneNote, phrases sur les documents et les corrigés |
| `data/piliers.json` | **Tous** les textes des piliers : cartes, bulles des étiquettes, messages en contexte, raisons de l'encart « Pourquoi » |
| `data/methodes.json` | Consignes de méthode du mode planning (autres disciplines et chapitres ajoutés par l'élève) |
| `data/activites-pc.json` | Banque de physique-chimie : chapitres, flashcards et activités |
| `assets/planificateur.js` | Algorithme de planification (règles R1 à R10 commentées, chacune reliée à son pilier) |
| `assets/app.js` | Interface élève |
| `assets/piliers.js` | Chargement de `piliers.json`, page « Comment ça marche ? », étiquettes pilier · principe |
| `assets/pe.css` | Styles du module (après `../assets/style.css`, commun au site) |

Les fichiers JSON se modifient avec n'importe quel éditeur de texte. Garde les guillemets droits `"`, les virgules entre les éléments et les crochets. Vérifie ensuite le fichier sur https://jsonlint.com (copier-coller) avant de le publier.

**Après toute modification**, change le numéro `?v=…` des fichiers du module dans `index.html` et `comment-ca-marche.html` (par exemple `?v=20261215e` devient `?v=20270110`). Sinon, les navigateurs des élèves gardent l'ancienne version en cache.

## Ajouter un chapitre de physique-chimie

Dans `data/activites-pc.json`, ajoute un objet dans la liste `chapitres` :

```json
{
  "id": "P13",
  "theme": "Physique",
  "titre": "Titre du chapitre",
  "cours": ["P13 COURS"],
  "entrainement": "P13 SENTRAINER",
  "savoirs": ["Ce que je dois savoir…", "Ce que je dois savoir faire…"],
  "flashcards": { "source": "P13 COURS", "cartes": [ { "q": "Question", "r": "Réponse" } ] }
}
```

- `id` : une lettre (C ou P) et deux chiffres, sans doublon. **Ne change jamais l'id d'un chapitre existant** : les plannings des élèves y font référence.
- `theme` : `Chimie` ou `Physique`. C'est le groupe où le chapitre apparaît dans la liste.
- `flashcards` est facultatif. Si le chapitre n'en a pas, l'outil les remplace par « Fabrique tes flashcards ».

Ajoute ensuite les activités du chapitre (voir ci-dessous). L'algorithme utilise celles qui existent et ignore les rôles manquants.

## Ajouter une activité

Dans `data/activites-pc.json`, ajoute un objet dans la liste `activites`. L'**id** commence par l'id du chapitre suivi d'un tiret. La partie après le tiret indique à l'algorithme le rôle de l'activité :

| Fin de l'id | Rôle dans le planning |
|---|---|
| `-memoire` | « Écris de mémoire » : première séance du chapitre ; affiche sa liste `points_cles` (à ajouter dans l'activité) |
| `-flashcards` | Flashcards du chapitre (reviennent régulièrement) |
| `-fabrique` | « Fabrique tes flashcards » (chapitre sans flashcards) |
| `-restitution1`, `-restitution2`… | Séries de questions de restitution (avec `questions` : `q`, `r`, `source`) |
| `-fiche` | Fiche « je sais / je sais faire » |
| `-rappel` | Rappel express, réservé à la veille de l'examen |
| `-ex01`, `-ex02`… | Exercices (`type` : `exercices`) |
| `-tl1`, `-tl2`… | Sujets en temps limité (`type` : `temps_limite`) |

Exemple d'exercice tiré d'un fichier SENTRAINER :

```json
{
  "id": "C04-ex07",
  "chapitre": "C04",
  "type": "exercices",
  "niveau": 2,
  "titre": "EXO7 Titre de l'exercice",
  "consigne": "Refais « EXO7 … » (C4 SENTRAINER) sans regarder le corrigé ni le cours. …",
  "duree": 25,
  "ressource": { "type": "fichier", "document": "C4 SENTRAINER", "exercice": "EXO7 Titre de l'exercice" },
  "questions": ["Q1. …", "Q2. …"],
  "autoevaluation": "Réussi : juste sans aide. Partiel : … Difficile : …",
  "depot_onenote": false,
  "piliers": ["engagement", "retour"],
  "principes": ["difficulte-desirable", "erreur"]
}
```

Exemple de sujet Labolycée chronométré. Ne recopie jamais l'énoncé : on renvoie seulement vers le site.

```json
{
  "id": "C04-tl4",
  "chapitre": "C04",
  "type": "temps_limite",
  "niveau": 2,
  "titre": "Labolycée chronométré : Titre de l'exercice",
  "consigne": "Ouvre le sujet sur Labolycée (bouton « Sujet »). Lance un chrono de 55 minutes … Dépose ta copie corrigée dans OneNote.",
  "duree": 70,
  "duree_chrono": 55,
  "ressource": { "type": "labolycee", "url": "https://www.labolycee.org/exercices/…", "source": "Centre Année jour 1, exercice 2", "bareme": 5, "difficulte_site": "Abordable" },
  "autoevaluation": "Réussi : la plupart des points. Partiel : … Difficile : …",
  "depot_onenote": true,
  "piliers": ["attention", "engagement", "retour"],
  "principes": ["une-seule-tache", "difficulte-desirable", "erreur"]
}
```

Règles à respecter :
- **Durée du chrono** : barème × 10,5 min (3 h 30 pour 20 points), arrondie à 5 min. La `duree` totale vaut `duree_chrono` + 15 min d'autocorrection.
- **`niveau`** : 1 = application directe, 2 = exercice de bac standard, 3 = exercice long ou d'approfondissement. Les niveaux 1 sont proposés en premier.
- **`principes`** : identifiants de `data/piliers.json`. Chaque principe donne une étiquette sur l'activité.
- **`depot_onenote: true`** affiche le bouton « Déposer dans OneNote » et le rappel du nom de la page.

## Modifier un pilier ou un texte d'explication

Tout est dans `data/piliers.json`. Aucun texte des piliers n'est écrit dans le code.

- `piliers[].principes[]` : pour chaque principe, `bulle` (phrase de l'étiquette), `cerveau`, `planning` et `eviter` (blocs de la carte).
- `contexte` : rappel « Attention » en début de séance, pause, veille, message après « difficile », dépôt OneNote, titres de l'encart et du bilan.
- `raisons` : phrases de l'encart « Pourquoi ton planning ressemble à ça ». Les mots entre accolades (`{chapitre}`, `{n}`, `{niveau}`) sont remplacés par l'outil : garde-les.
- **Ne change pas les `id`** (ni ceux des piliers ni ceux des principes) : les activités et l'algorithme les utilisent. Les couleurs (`couleur`, `couleur_claire`) doivent garder un contraste d'au moins 4,5:1 avec le blanc et entre elles.
- **Sources** : Dehaene est crédité uniquement pour le cadre des 4 piliers. N'ajoute ni chiffre ni citation qui ne soit pas vérifié.

## Modifier les autres réglages

- **Examens proposés, disciplines, lien OneNote** : `data/config.json`. Chaque réglage est expliqué dans une clé `_aide_…`.
- **Consignes des autres disciplines** : `data/methodes.json`. `{chapitre}`, `{ressources}` et `{chrono}` sont remplacés par l'outil.

## L'algorithme en bref (`assets/planificateur.js`)

| Règle | Pilier · principe | Ce qu'elle fait |
|---|---|---|
| R1 | Retour · auto-évaluation | Priorité = (3 − niveau connaissances) + (3 − niveau savoir-faire) + nombre de besoins. Les chapitres fragiles commencent tôt et reviennent plus souvent. |
| R2 | Consolidation · répétition espacée | Retours à J, J+1, J+3, J+7, J+14 (intervalles resserrés si l'examen est à moins de 20 jours). |
| R3 | Engagement · entrelacement | 2 à 3 chapitres par jour, jamais plus de 3. |
| R4 | Engagement · difficulté désirable | Cours, puis exercices, puis temps limité. Le temps limité arrive seulement dans les 40 % finaux de la période. |
| R5 | Attention · concentration et pauses | Séances de 10 à 30 min, 5 min de pause entre deux séances. Jamais plus que le temps déclaré. |
| R6 | Consolidation · sommeil | La veille : rappel léger seulement, 30 min au plus. Le jour de l'examen : rien. |
| R7 | Retour · auto-évaluation | Temps insuffisant : les chapitres fragiles passent d'abord, et ce qui manque est listé et expliqué. |
| R8 | Consolidation · pratique distribuée | Plusieurs examens : le temps est partagé selon l'urgence. Alerte si le total dépasse le temps disponible. |
| R9 | Retour · l'erreur pour apprendre | « Difficile » : le chapitre gagne en priorité, revient dès le lendemain, et le planning est recalculé. |
| R10 | Consolidation · pratique distribuée | Une fois tout placé, le temps restant consolide les chapitres : se tester, refaire un exercice. |

Les séances passées et celles faites aujourd'hui ne sont jamais modifiées. Le recalcul part d'aujourd'hui.

**Tester à une autre date** : ajoute `?aujourdhui=2027-01-10` à l'adresse de `index.html`.

## Aperçu local

Les pages lisent des fichiers JSON : elles ne fonctionnent pas en double-cliquant sur le fichier (`file://`). Il faut les ouvrir depuis le site en ligne ou depuis un petit serveur local à la racine du dépôt.
