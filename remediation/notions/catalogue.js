/* =====================================================================
   CATALOGUE – la seule liste à modifier pour le menu de l'accueil.

   DOMAINES (window.RPC_DOMAINES)
     Les domaines s'affichent dans l'ordre ci-dessous, chacun avec sa couleur.
     couleur : [début, fin] du dégradé de l'en-tête des cartes. Choisir des
     couleurs assez foncées pour que le texte blanc reste lisible
     (contraste ≥ 4,5:1 avec le blanc, pour les DEUX couleurs).
     Pour ajouter un domaine : ajouter une ligne { id, nom, couleur }.

   NOTIONS (window.RPC_CATALOGUE)
     Dans chaque domaine, les notions s'affichent dans l'ordre ci-dessous,
     deux par ligne sur ordinateur, une par ligne sur téléphone.
     Pour ajouter une notion :
       1. créer le fichier notions/<id>.js (sur le modèle de chiffres-significatifs.js)
       2. ajouter une entrée ci-dessous avec le même id et le domaine voulu.
     Mettre  bientot: true  pour annoncer une notion pas encore disponible
     (pas besoin de fichier dans ce cas).
     Mettre  lien: 'dossier/'  pour une tuile qui ouvre un outil à part
     (ex. Préparer un examen) : bouton « Ouvrir », sans jauge de progression.
     Une notion sans domaine (ou avec un domaine inconnu) s'affiche dans
     « Autres notions », en fin de page.
   ===================================================================== */
window.RPC_DOMAINES = [
  { id: 'apprendre',  nom: 'Apprendre à apprendre',   couleur: ['#7b3fa8', '#55267c'] },
  { id: 'organiser',  nom: 'Apprendre à s\'organiser', couleur: ['#0f766e', '#0b4f4a'] },
  { id: 'methodes',   nom: 'Méthodes scientifiques',  couleur: ['#c0392b', '#8e2a1f'] },
  { id: 'maths',      nom: 'Maths pour la physique',  couleur: ['#1f5fa8', '#163f73'] }
];

window.RPC_CATALOGUE = [
  /* ---- Apprendre à apprendre ---- */
  {
    id: 'apprendre-a-apprendre',
    domaine: 'apprendre',
    titre: 'Notion à venir',
    resume: 'Une première notion sur la manière d\'apprendre arrive bientôt.',
    niveau: 'Seconde à Terminale',
    bientot: true
  },
  /* ---- Apprendre à s'organiser ---- */
  {
    id: 'preparer-examen',
    domaine: 'organiser',
    titre: 'Préparer un examen',
    resume: 'Planifier ses révisions, choisir ses priorités et s\'entraîner dans les conditions de l\'épreuve.',
    niveau: 'Terminale',
    lien: 'preparer-examen/'
  },
  /* ---- Méthodes scientifiques ---- */
  {
    id: 'tableau-avancement',
    domaine: 'methodes',
    titre: 'Tableau d\'avancement',
    resume: 'Équation et coefficients, quantités de matière, remplir le tableau, réactif limitant et avancement maximal, état final, mélange stœchiométrique, taux d\'avancement.',
    niveau: 'Seconde à Terminale',
    fichier: 'notions/tableau-avancement.js'
  },
  {
    id: 'chiffres-significatifs',
    domaine: 'methodes',
    titre: 'Chiffres significatifs',
    resume: 'Compter les CS, notation scientifique, arrondir, écrire un résultat de calcul et l\'accorder avec son incertitude.',
    niveau: 'Seconde à Terminale',
    fichier: 'notions/chiffres-significatifs.js'
  },
  /* ---- Maths pour la physique ---- */
  {
    id: 'vecteurs',
    domaine: 'maths',
    titre: 'Les vecteurs en physique-chimie',
    resume: 'Vecteur ou valeur, coordonnées et norme, somme et différence (variation de vitesse), produit par un nombre, projection, produit scalaire et travail.',
    niveau: 'Seconde à Terminale',
    fichier: 'notions/vecteurs.js'
  },
  {
    id: 'vecteurs-mouvement',
    domaine: 'maths',
    titre: 'Vecteurs position, vitesse et accélération',
    resume: 'Équations horaires, dériver un vecteur, primitives et conditions initiales, chronophotographie, mouvement circulaire et repère de Frenet.',
    niveau: 'Terminale',
    fichier: 'notions/vecteurs-mouvement.js'
  }
];
