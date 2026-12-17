# Préparer un examen

Module du site Remédiation : l'élève de terminale construit un planning de révision étalé jusqu'à son épreuve. Le planning s'appuie sur les 4 piliers de l'apprentissage (cadre de S. Dehaene) : **attention, engagement actif, retour d'information, consolidation**. L'outil explique aussi à l'élève pourquoi ces méthodes fonctionnent.

- **Physique-chimie (mode complet)** : les flashcards portent uniquement sur ce que l'élève doit savoir sans document le jour du bac. Les exercices de classe viennent uniquement des fichiers SENTRAINER. Chaque chapitre a au moins trois sujets de bac Labolycée chronométrés, avec un lien vers le site. Les questions de restitution et les points clés viennent des fichiers COURS.
- **Mathématiques et SVT (mode planning)** : des séances typées avec des consignes de méthode. L'élève indique ses propres ressources ; l'outil n'en propose aucune.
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
| `assets/planificateur.js` | Algorithme de planification (règles R1 à R11 commentées, chacune reliée à son pilier) |
| `assets/app.js` | Interface élève |
| `assets/piliers.js` | Chargement de `piliers.json`, page « Comment ça marche ? », étiquettes pilier · principe |
| `assets/pe.css` | Styles du module (après `../assets/style.css`, commun au site) |

Les fichiers JSON se modifient avec n'importe quel éditeur de texte. Garde les guillemets droits `"`, les virgules entre les éléments et les crochets. Vérifie ensuite le fichier sur https://jsonlint.com (copier-coller) avant de le publier.

**Après toute modification**, change le numéro `?v=…` des fichiers du module dans `index.html` et `comment-ca-marche.html` (par exemple `?v=20261217d` devient `?v=20270110`). Sinon, les navigateurs des élèves gardent l'ancienne version en cache.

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
  "flashcards": { "source": "connaissances à savoir pour le bac", "cartes": [ { "q": "Question", "r": "Réponse" } ] }
}
```

- `id` : une lettre (C ou P) et deux chiffres, sans doublon. **Ne change jamais l'id d'un chapitre existant** : les plannings des élèves y font référence.
- `theme` : `Chimie` ou `Physique`. C'est le groupe où le chapitre apparaît dans la liste.
- `flashcards` est facultatif (sans lui, l'outil propose « Fabrique tes flashcards »). Une carte = une définition, une relation, une démonstration courte ou une méthode exigible. Pas de valeur tabulée, ni de loi fournie dans les sujets (Bernoulli, loi de Newton thermique…).
- `sujets_par_niveau` : les sujets de bac du chapitre (identifiants `-tl…`), dans l'ordre où l'outil les propose, pour chaque niveau en savoir-faire (1, 2, 3). Exemple : `"sujets_par_niveau": { "1": ["P13-tl1", "P13-tl2"], "2": ["P13-tl2", "P13-tl1"], "3": ["P13-tl2", "P13-tl1"] }`. Sans cette ligne, l'ordre du fichier est gardé.
- `entrainement` vaut `null` si le chapitre n'a pas de fichier SENTRAINER. Il n'a alors aucun exercice de classe : l'outil propose trois sujets de bac à la place. Dès que le fichier existe, ajoute ses exercices (voir ci-dessous) et indique son nom ici.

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
  "nb_questions": 2,
  "duree": 8,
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
- **Durée d'un exercice de classe** : `nb_questions` × 4 min (20 min pour 5 questions). L'outil regroupe ensuite les exercices courts d'un même chapitre dans une seule séance d'environ 20 min.
- **Durée du chrono** : barème × 10,5 min (3 h 30 pour 20 points), arrondie à 5 min. Exception : les exercices de physique tirés de l'épreuve de sciences de l'ingénieur durent 30 min (durée de l'énoncé). La `duree` totale vaut `duree_chrono` + 15 min d'autocorrection.
- **`niveau`** : 1 = application directe, 2 = exercice de bac standard, 3 = exercice long ou d'approfondissement. Les niveaux 1 sont proposés en premier.
- **`version`** (en haut du fichier) : change-la après toute modification, pour que les plannings déjà enregistrés par les élèves soient recalculés.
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
| R1 | Retour · auto-évaluation | Priorité = (3 − niveau connaissances) + (3 − niveau savoir-faire) + nombre de besoins. Les chapitres fragiles commencent tôt et sont enrichis en premier. |
| R2 | Consolidation · répétition espacée | Retours à J, J+1, J+3, J+7, J+14… (intervalles resserrés ou élargis selon le temps qui reste). |
| R3 | Engagement · entrelacement | Nombre de chapitres par jour : 1 par demi-heure déclarée, 3 au plus (1 h = 2 chapitres, 1 h 30 = 3), tous examens confondus, avec 20 min au moins sur chacun. Cette limite n'est jamais levée. Physique et chimie alternent à chaque changement de chapitre, dans la journée et d'un jour à l'autre. Exceptions à l'alternance : temps très compté, ou choix très déséquilibré (10 chapitres de physique et 1 de chimie) ; l'élève en est averti dans « Pourquoi ? ». |
| R4 | Engagement · difficulté désirable | Pour un chapitre : cours et exercices de classe alternés, puis temps limité. Jamais d'exercice de classe après un temps limité du même chapitre. Les exercices commencent dès le 2e jour. Deux chapitres « éclaireurs » (un de physique, un de chimie) avancent plus vite, avec 3 séances d'exercices de classe au plus : le premier temps limité arrive après 3 ou 4 jours de travail. Il est en version courte si aucun sujet entier ne tient dans une journée ordinaire. Au moins un sujet de bac par chapitre, choisi selon le niveau en savoir-faire. |
| R5 | Attention · concentration et pauses | Séances de 10 à 30 min environ (plus pour un sujet de bac ou un long exercice). Les exercices de classe comptent 4 min par question ; les plus courts sont regroupés par chapitre pour faire 20 à 28 min, 5 min de pause entre deux séances. Jamais plus que le temps déclaré. |
| R6 | Consolidation · sommeil | La veille : rappel léger seulement, 30 min au plus. Le jour de l'examen : rien. |
| R7 | Retour · auto-évaluation | Temps insuffisant : tous les chapitres sont travaillés. L'outil part du minimum (un temps limité, en version courte s'il le faut), puis ajoute exercices et cours tant que tout tient. Les arbitrages sont listés dans « Pourquoi ? ». |
| R8 | Consolidation · pratique distribuée | Plusieurs examens : le temps est partagé selon l'urgence. Alerte si le total dépasse le temps disponible. |
| R9 | Retour · l'erreur pour apprendre | « Difficile » : le chapitre gagne en priorité, revient dès le lendemain, et le planning est recalculé. |
| R10 | Consolidation · pratique distribuée | Quand rien n'est attendu, le temps restant consolide les chapitres : surtout des exercices, et des flashcards. |
| R11 | Engagement · difficulté désirable | Épreuve blanche complète à la date choisie par l'élève, au plus tard l'avant-veille de l'épreuve. Elle dure le temps de l'épreuve (`duree_epreuve` dans `config.json`), en plus du temps déclaré, et elle est seule ce jour-là. |

Après une modification des règles, change `VERSION` en haut de `planificateur.js` : les plannings déjà enregistrés par les élèves sont alors recalculés.

Les séances passées et celles faites aujourd'hui ne sont jamais modifiées. Le recalcul part d'aujourd'hui.

**Tester à une autre date** : ajoute `?aujourdhui=2027-01-10` à l'adresse de `index.html`.

## Aperçu local

Les pages lisent des fichiers JSON : elles ne fonctionnent pas en double-cliquant sur le fichier (`file://`). Il faut les ouvrir depuis le site en ligne ou depuis un petit serveur local à la racine du dépôt.

---

## Version 2 – suivi enseignante (à l'étude, rien n'est implémenté)

**Objectif** : que la professeure voie, pour sa classe, où en sont les élèves. Elle verrait :
- les chapitres choisis et les niveaux ressentis ;
- les séances faites et prévues ;
- les auto-évaluations « difficile » ;
- les chapitres non couverts faute de temps.

**Contrainte** : le site reste sur GitHub Pages, sans serveur à nous. La version 1 ne collecte aucune donnée personnelle. Dès que des données d'élèves (mineurs pour la plupart) remontent vers l'enseignante, il s'agit d'un traitement de données personnelles :
- **le DPO de l'établissement** doit valider le dispositif ;
- le traitement doit être **inscrit au registre** ;
- **les familles** doivent être informées ;
- on applique le **principe de minimisation** : ne remonter que la synthèse, jamais le détail.

### Trois architectures possibles

**A. Dépôt du fichier d'export dans l'ENT, tableau de bord local** *(recommandée pour commencer)*
- **Principe** : l'élève clique sur « Exporter » et dépose le fichier `.json` dans un devoir Canvas ou Teams, ou dans OneNote. La professeure télécharge les fichiers, puis les ouvre dans une page `suivi.html` du site. Cette page lit les fichiers **dans son navigateur** : rien n'est envoyé nulle part.
- **Coût** : nul.
- **Complexité** : faible. Il faut une page statique de plus. L'export existe déjà.
- **RGPD** : la situation la plus simple. Les données restent dans les outils de l'établissement, déjà couverts par ses contrats. L'élève sait ce qu'il dépose et quand. L'identité de l'élève vient du dépôt (son compte ENT), pas du fichier.
- **Expérience élève** : un geste volontaire à chaque point d'étape, par exemple une fois par semaine ou avant le bac blanc. Le risque est l'oubli : il faut le rappeler en classe.
- **Expérience enseignante** : télécharger les dépôts, puis glisser les fichiers dans la page. Le suivi n'est pas en temps réel.

**B. Microsoft 365 de l'établissement (Forms ou Power Automate, puis Excel)**
- **Principe** : un bouton « Envoyer mon point d'étape » ouvre un formulaire Microsoft Forms de l'établissement, connecté avec le compte de l'élève. Une synthèse courte est copiée automatiquement et l'élève la colle dans le formulaire. Les réponses arrivent dans un classeur Excel, et un modèle de classeur ou Power BI sert de tableau de bord.
- **Variante** : un flux Power Automate qui reçoit directement les données. À vérifier : un déclencheur HTTP relève en général des licences « premium ». Il faudrait aussi gérer l'authentification depuis une page publique.
- **Coût** : nul avec Forms et Excel, déjà dans la licence de l'établissement. Pour la variante, il dépend des licences.
- **Complexité** : moyenne. Il faut le formulaire, le format de la synthèse à coller et le classeur de suivi.
- **RGPD** : données hébergées dans le Microsoft 365 de l'établissement, sous son contrat. L'identité vient du compte Microsoft de l'élève.
- **Expérience élève** : un clic, coller, envoyer. C'est assez fluide.
- **Expérience enseignante** : un tableau qui se remplit tout seul, filtrable par élève et par chapitre.

**C. Petit service en ligne avec base de données (type Supabase ou Firebase)**
- **Principe** : l'application envoie les données à une base hébergée chez un prestataire, avec un code classe donné par la professeure. Un tableau de bord en ligne affiche la classe en temps réel.
- **Coût** : souvent gratuit à petite échelle, mais lié aux conditions du prestataire, qui peuvent changer.
- **Complexité** : élevée. Il faut gérer les comptes ou les codes, les règles d'accès, la sécurité, la maintenance et les sauvegardes.
- **RGPD** : la plus exigeante. Il faut :
  - choisir un nouveau sous-traitant et signer un contrat avec lui ;
  - un hébergement dans l'Union européenne, et vérifier les transferts de données hors UE ;
  - une analyse de sécurité, et probablement une analyse d'impact (AIPD) puisque les données concernent des mineurs ;
  - une information des familles et une durée de conservation définie.

  La clé d'accès de la base serait visible dans une page publique : toute la sécurité repose sur les règles d'accès côté base.
- **Expérience élève** : invisible, synchronisation automatique.
- **Expérience enseignante** : la meilleure, en temps réel et sans manipulation. Mais il faut assumer l'hébergement et sa sécurité.

| | A. Dépôt ENT + page locale | B. Microsoft 365 | C. Base en ligne |
|---|---|---|---|
| Coût | Nul | Nul (variante : selon licences) | Gratuit à petite échelle, non garanti |
| Complexité | Faible | Moyenne | Élevée |
| RGPD (mineurs) | Le plus simple : rien ne sort de l'ENT | Simple : contrat existant de l'établissement | Nouveau sous-traitant, AIPD probable |
| Élève | Dépôt manuel | Clic + coller | Automatique |
| Enseignante | Glisser des fichiers, pas de temps réel | Tableau qui se remplit seul | Temps réel |

**Recommandation** : commencer par A. Il n'y a rien à héberger, l'export existe déjà, et le DPO aura peu de choses à examiner. Passer à B si le dépôt manuel s'avère trop peu suivi. Éviter C, sauf besoin fort de temps réel et accord préalable du DPO.

### Format d'export JSON (déjà produit par la version 1)

Bouton « Exporter (.json) » dans « Mes examens ». Le fichier s'appelle `preparer-examen-AAAA-MM-JJ.json`. Le **même fichier** sert à la sauvegarde de l'élève (`donnees`) et au futur suivi (`synthese`). Le tableau de bord de la v2 ne lirait que `synthese`.

```json
{
  "format": "preparer-examen",
  "version": 1,
  "exporte_le": "2026-12-15T15:29:45.000Z",
  "aujourdhui": "2026-12-15",
  "synthese": [
    {
      "examen": "bb1",
      "examen_nom": "Bac blanc 1",
      "discipline": "pc",
      "discipline_nom": "Physique-chimie",
      "date_examen": "2027-01-20",
      "minutes_prevues": 1250,
      "minutes_faites": 20,
      "chapitres": [
        {
          "id": "C04",
          "titre": "Acides, bases et mesures de pH",
          "libre": false,
          "niveau_connaissances": 1,
          "niveau_savoir_faire": 1,
          "besoins": ["cours", "exercices", "temps_limite"],
          "seances_prevues": 21,
          "seances_faites": 1,
          "evaluations": { "reussi": 0, "partiel": 0, "difficile": 1 }
        }
      ]
    }
  ],
  "donnees": { "version": 1, "plannings": [], "dispo": {}, "seances": [], "suivi": {}, "difficiles": {}, "calcule": "2026-12-15" }
}
```

| Champ | Contenu |
|---|---|
| `format`, `version` | Identifient le fichier. Toute évolution du format fera passer `version` à 2, et la page de suivi lira les deux versions. |
| `exporte_le`, `aujourdhui` | Date de l'export (horodatage, et date du jour pour l'élève). |
| `synthese[]` | Un objet par examen : identifiants de `config.json`, date de l'épreuve, minutes prévues et faites. |
| `synthese[].chapitres[]` | Pour chaque chapitre : id (celui de la banque, ou `L1`, `L2`… pour un chapitre libre), titre, niveaux déclarés (1 à 3), besoins cochés, séances prévues et faites, nombre d'auto-évaluations par niveau. |
| `donnees` | Sauvegarde complète de l'élève, utilisée par « Importer » : examens, temps disponible, séances, suivi. Elle n'a pas à être lue par l'enseignante. |

**Pas de nom ni d'identifiant d'élève dans le fichier** : l'identité vient du dépôt (architectures A et B).

Attention : les titres des chapitres libres (`titre` quand `libre` vaut `true`) et le champ « mes ressources » (dans `donnees`) sont du **texte libre saisi par l'élève**. Ils peuvent contenir n'importe quoi. Une page de suivi devrait les afficher comme du texte, sans jamais l'interpréter comme du HTML, et ne pas les conserver au-delà du besoin.

**Ajouts envisagés pour `version: 2`** (non implémentés) :
- `synthese[].chapitres[].journal` : liste `{ "date", "type", "evaluation" }` des séances faites, pour voir l'évolution d'un chapitre dans le temps ;
- `synthese[].non_couverts` : chapitres et phases que le temps de l'élève ne permet pas de couvrir (déjà calculés par l'algorithme) ;
- `synthese[].temps_declare` : minutes disponibles par jour de la semaine, pour repérer un élève qui a prévu trop peu de temps.
