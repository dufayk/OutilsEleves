/* =====================================================================
   Préparer un examen – algorithme de planification
   ---------------------------------------------------------------------
   Ce fichier ne touche pas à l'affichage : il reçoit les examens de
   l'élève, son temps disponible et son suivi, et rend la liste des
   séances datées + les explications (« Pourquoi ton planning
   ressemble à ça »).

   Chaque règle est reliée à son pilier et à son principe
   (identifiants de data/piliers.json) :

   [Retour · auto-evaluation]      R1  Priorité d'un chapitre = f(niveaux ressentis faibles, nombre de besoins).
                                        Les chapitres prioritaires commencent plus tôt et sont enrichis en premier.
   [Consolidation · repetition-espacee] R2  Chaque chapitre revient à J, J+1, J+3, J+7, J+14…
                                        (intervalles resserrés ou élargis selon le temps qui reste).
   [Engagement · entrelacement]    R3  Physique et chimie alternent à CHAQUE séance, dans la journée et d'un jour
                                        à l'autre. Par jour : 1 chapitre par demi-heure, 3 au plus, et 20 min au moins
                                        par chapitre. Cette limite n'est jamais levée.
   [Engagement · difficulte-desirable] R4  Pour un chapitre : cours et exercices de classe alternés, puis temps limité.
                                        Jamais d'exercice de classe après un temps limité du même chapitre.
                                        Dès le 2e jour, chaque journée contient des exercices.
                                        Deux chapitres « éclaireurs » avancent plus vite : le premier temps limité
                                        arrive après 3 ou 4 jours de travail.
   [Attention · concentration-pauses]  R5  Séances séparées par 5 min de pause ;
                                        le total (pauses comprises) ne dépasse JAMAIS le temps déclaré.
   [Consolidation · sommeil]       R6  Veille de l'examen : rappel léger seulement (30 min max), rien de nouveau.
                                        Jour de l'examen : aucune séance.
   [Retour · auto-evaluation]      R7  Temps insuffisant : TOUS les chapitres sont travaillés. On garde le plus utile
                                        (le temps limité, en version courte s'il le faut) et on liste les arbitrages.
   [Consolidation · pratique-distribuee] R8  Plusieurs examens en parallèle : le temps est partagé selon
                                        l'urgence (travail restant / jours restants). Alerte si le travail total
                                        dépasse le temps disponible.
   [Retour · erreur]               R9  Une séance jugée « difficile » : le chapitre gagne en priorité et
                                        revient dès le lendemain (après une nuit de sommeil).
   [Consolidation · pratique-distribuee] R10 Quand rien n'est attendu, le temps restant consolide les chapitres
                                        commencés : surtout des exercices, et des flashcards.
   [Engagement · difficulte-desirable] R11 Épreuve blanche complète à la date choisie par l'élève, durée de la vraie
                                        épreuve, seule ce jour-là (en plus du temps déclaré).
   ===================================================================== */
(function () {
  'use strict';

  var VERSION = '2026-12-17c';         // à changer quand les règles changent : les plannings enregistrés sont alors recalculés
  var PAUSE = 5;                       // R5 : minutes de pause entre deux séances
  var ESPACEMENT = [0, 1, 3, 7, 14];   // R2 : jours après le premier passage
  var ETALEMENT_DEBUTS = 0.3;          // R1 : tous les chapitres ont commencé avant 30 % de la période
  var MAX_CHAP_JOUR = 3;               // R3 : chapitres par jour, au plus (tous examens confondus)
  var MIN_PAR_CHAP = 30;               // R3 : un chapitre par demi-heure déclarée (1 h = 2 chapitres, 1 h 30 = 3)
  var BLOC_MIN = 20;                   // R3 : minutes passées au moins sur un chapitre dans la journée
  var NB_ECLAIREURS = 2;               // R4 : chapitres menés rapidement jusqu'au temps limité
  var RELAIS = 4;                      // R4 : avance donnée ensuite aux chapitres les plus proches de leur temps limité
  var EXOS_ECLAIREUR = 3;              // R4 : exercices de classe, au plus, avant leur premier temps limité
  var RYTHME = [0, 1, 3, 5, 7, 9, 11, 13]; // R4 : jours au plus tard des séances qui précèdent le premier temps limité
  var VEILLE_MAX = 30;                 // R6
  var BONUS_DIFFICILE = 2;             // R9
  var NB_EXERCICES = [6, 4, 2];        // nombre de séances d'exercices visées selon le niveau en savoir-faire 1, 2, 3
  var SEANCE_EXOS = [20, 24, 28];      // une séance regroupe les exercices d'un chapitre jusqu'à 20 min (5 questions), 24 au plus (28 pour caser un exercice très court)
  var NB_TEMPS_LIMITE = 2;             // sujets de bac si l'élève coche « temps limité » (1 sinon)
  var NB_SANS_EXERCICES = 3;           // chapitre sans fichier SENTRAINER : les sujets de bac remplacent les exercices de classe
  var DUREE_BLANCHE = 210;             // R11 : 3 h 30 si la discipline n'indique pas de duree_epreuve

  /* ---------------- Dates (chaînes AAAA-MM-JJ, calculs à midi UTC pour éviter les changements d'heure) ---------------- */
  /** R3 : nombre de chapitres différents possibles dans une journée de « budget » minutes. */
  function maxChapitres(budget) { return Math.max(1, Math.min(MAX_CHAP_JOUR, Math.round(budget / MIN_PAR_CHAP))); }
  function addJ(s, n) { var d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function ecart(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function jourSemaine(s) { return new Date(s + 'T12:00:00Z').getUTCDay(); } // 0 = dimanche
  function dateLocale(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  /** Minutes déclarées pour un jour : valeur du jour si l'élève l'a changée, sinon celle du jour de la semaine. */
  function budgetJour(dispo, d) {
    var v = dispo.jours && dispo.jours[d];
    return v != null ? v : (dispo.semaine[jourSemaine(d)] || 0);
  }

  function remplir(t, v) { return String(t).replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }); }

  /* ---------------- Activités d'un chapitre ---------------- */

  /** Mode planning : consignes de méthode de data/methodes.json, avec les ressources de l'élève. Aucune ressource proposée. */
  function activitesPlanning(planning, ch, methodes) {
    var v = {
      chapitre: ch.titre, discipline: planning.discipline_nom,
      ressources: (ch.ressources || '').trim() ? '« ' + ch.ressources.trim() + ' »' : methodes.ressources_vides
    };
    return methodes.activites.map(function (m) {
      v.chrono = m.chrono || '';
      return {
        id: ch.id + '-' + m.cle, cle: m.cle, chapitre: ch.id, type: m.type, niveau: m.niveau,
        titre: m.titre, consigne: remplir(m.consigne, v), duree: m.duree, duree_chrono: m.chrono || null,
        autoevaluation: m.auto, depot_onenote: !!m.depot, principes: m.principes, repetable: !!m.repetable,
        mode: 'planning', ressources_eleve: (ch.ressources || '').trim()
      };
    });
  }

  /** Toutes les activités possibles pour un chapitre (banque de la discipline, ou mode planning). */
  function activitesChapitre(planning, ch, banque, methodes) {
    if (ch.libre || !banque) return activitesPlanning(planning, ch, methodes);
    return banque.activites.filter(function (a) { return a.chapitre === ch.id; }).map(function (a) {
      var cle = a.id.slice(ch.id.length + 1);
      return Object.assign({ cle: cle, mode: 'complet', repetable: cle === 'flashcards' }, a);
    });
  }
  /* ---------------- Contenu possible d'un chapitre ---------------- */

  /** Durées possibles d'un sujet de bac « en version courte » : [chrono, autocorrection] en minutes. */
  var EXTRAITS = [[15, 5], [20, 5], [30, 10], [40, 15]]; // deux séances de 25 min + la pause tiennent dans 1 h
  var DEMANDE = 5;       // niveau de contenu « ce que l'élève a demandé » (voir quantites)
  var CONTENU_MAX = 8;
  var ECART_REFAIRE = 14; // R10 : jours avant de refaire le même sujet (7 pour un exercice de classe)
  var FORME_COURT = 4;   // formes du temps limité : 0 à 3 = version courte, 4 = sujet entier le plus court, 5 = sujet prévu pour le niveau
  var FORME_NIVEAU = 5;
  /**
   * R7 : échelle d'enrichissement. On part du minimum vital (20 min de temps limité par chapitre),
   * puis on ajoute dans cet ordre, tant que tout tient dans le temps déclaré.
   * f = forme du temps limité, q = quantité de contenu.
   */
  var ECHELLE = [['f', 1], ['f', 2], ['q', 1], ['q', 2], ['f', 3], ['q', 3], ['f', 4], ['q', 4], ['q', 5], ['f', 5], ['q', 6], ['q', 7], ['q', 8]];

  /**
   * Séances d'exercices de classe : un exercice dure 4 min par question, donc les plus courts sont regroupés
   * (toujours dans le même chapitre) pour remplir environ 20 minutes. maxJour : la plus longue journée de l'élève.
   */
  function grouperExercices(exos, maxJour) {
    var reste = exos.slice(), groupes = [], cible = Math.min(SEANCE_EXOS[0], maxJour);
    function total(g) { return g.reduce(function (t, a) { return t + a.duree; }, 0); }
    while (reste.length) {
      var g = [reste.shift()];
      for (var i = 0; i < reste.length && total(g) < cible;) {
        if (total(g) + reste[i].duree <= Math.min(SEANCE_EXOS[1], maxJour)) g.push(reste.splice(i, 1)[0]); else i++;
      }
      groupes.push(g);
    }
    for (var n = groupes.length - 1; n >= 0; n--) { // séance trop courte : on la réunit à la suivante ou à la précédente si elle y tient
      if (total(groupes[n]) >= cible) continue;
      var tient = function (g) { return g && total(g) + total(groupes[n]) <= Math.min(SEANCE_EXOS[2], maxJour); };
      var m = tient(groupes[n + 1]) ? n : tient(groupes[n - 1]) ? n - 1 : -1;
      if (m >= 0) groupes.splice(m, 2, groupes[m].concat(groupes[m + 1]));
    }
    return groupes.map(function (g) { return Object.assign({}, g[0], { duree: total(g), exercices: g.map(function (a) { return a.id; }) }); });
  }

  /**
   * Tout ce que l'on peut proposer pour un chapitre, une fois retiré ce qui est déjà fait.
   * nbFaits : { id d'activité: nombre de fois faite }.
   */
  function contenuChapitre(ch, acts, infos, nbFaits, maxJour) {
    var par = {}; acts.forEach(function (a) { par[a.cle] = a; });
    var besoins = ch.besoins || [];
    function veut(b) { return besoins.indexOf(b) >= 0; }
    function nFait(a) { return nbFaits[a.id] || 0; }
    var cartes = par.flashcards || null, fabrique = par.fabrique || null;
    var rest = acts.filter(function (a) { return /^restitution/.test(a.cle); });

    /* Cours [Engagement · rappel-actif] : toujours se tester, jamais une simple relecture. */
    var cours = (veut('cours') || ch.conn === 1 ? [par.memoire] : [])
      .concat([fabrique, cartes, rest[0], veut('cours') ? par.fiche : null, rest[1], cartes, rest[2]]).filter(Boolean);
    var reste = {}, coursFaits = 0;
    cours = cours.filter(function (a) {
      if (reste[a.id] == null) reste[a.id] = nFait(a);
      if (reste[a.id] > 0) { reste[a.id]--; coursFaits++; return false; }
      return true;
    });

    /* Exercices de classe (fichiers SENTRAINER), les plus simples d'abord. */
    var exos = acts.filter(function (a) { return a.type === 'exercices'; })
      .sort(function (a, b) { return a.niveau - b.niveau || (a.id < b.id ? -1 : 1); });
    var exFaits = nbFaits['seances|' + ch.id] || 0; // en séances, pas en exercices
    var avecExos = exos.length > 0;
    if (exos.length === 1 && exos[0].repetable) { // mode planning : la même consigne, avec un exercice différent à chaque fois
      var e0 = exos[0]; exos = []; for (var i = 0; i < 12 - exFaits; i++) exos.push(e0);
    } else exos = grouperExercices(exos.filter(function (a) { return !nFait(a); }), maxJour);

    /* Sujets de bac, dans l'ordre choisi pour le niveau de l'élève (chapitres[].sujets_par_niveau). */
    var tl = acts.filter(function (a) { return a.type === 'temps_limite'; });
    var tlFaits = tl.reduce(function (n, a) { return n + nFait(a); }, 0);
    var ordre = infos && infos.sujets_par_niveau && infos.sujets_par_niveau[ch.sf];
    if (ordre) tl.sort(function (a, b) { return (ordre.indexOf(a.id) + 1 || 99) - (ordre.indexOf(b.id) + 1 || 99); });
    var tlTous = tl.slice();
    if (tl.length === 1 && tl[0].repetable) tl = [tl[0], tl[0], tl[0]];
    else tl = tl.filter(function (a) { return !nFait(a); });

    // R4 : un exercice de classe ne vient jamais après un sujet en temps limité du même chapitre.
    if (tlFaits) exos = [];

    /* Ce que l'élève a demandé. */
    var vE = !avecExos ? 0 : veut('exercices') ? NB_EXERCICES[ch.sf - 1] : (ch.sf < 3 ? 2 : 1);
    if (avecExos && !tlFaits) vE = Math.min(vE, exFaits + exos.length); // pas plus que ce que contient le chapitre
    var vT = veut('temps_limite') ? NB_TEMPS_LIMITE : 1;
    if (!avecExos) vT = veut('exercices') ? NB_SANS_EXERCICES : Math.max(vT, ch.sf < 3 ? 2 : 1);
    var vC = veut('cours') ? 5 - ch.conn : (ch.conn < 3 ? 2 : 1);
    vC = Math.min(vC, Math.max(veut('cours') ? 2 : 1, 1 + Math.floor((vE + vT) / 2))); // plus d'exercices que de cours
    return {
      par: par, cartes: cartes, fabrique: fabrique, rest: rest, cours: cours, exos: exos, tl: tl, tlTous: tlTous,
      faits: { c: coursFaits, e: exFaits, t: tlFaits }, voulu: { c: vC, e: vE, t: vT }
    };
  }

  /** Nombre total de séances de cours (c), d'exercices (e) et de temps limité (t) pour un niveau de contenu q (0 à 8). */
  function quantites(k, q) {
    var v = k.voulu;
    if (q === 0) return { c: 0, e: 0, t: 1 };
    if (q === 1) return { c: 1, e: 0, t: 1 };
    if (q === 2) return { c: 1, e: Math.min(1, v.e), t: 1 };
    if (q === 3) return { c: 1, e: Math.min(2, v.e), t: 1 };
    if (q === 4) return { c: Math.min(2, v.c), e: Math.min(Math.max(2, Math.ceil(v.e / 2)), v.e), t: 1 };
    var sup = q - DEMANDE, e = v.e + (k.exos.length ? [0, 0, 1, 2][sup] : 0), t = Math.max(v.t, [0, 2, 3, 3][sup]);
    return { c: Math.max(v.c, sup ? Math.min(6, 1 + Math.floor((Math.min(e, k.exos.length + k.faits.e) + t) / 2)) : 0), e: e, t: t };
  }

  /** Le sujet n° i (parmi ceux qui restent) pour une forme donnée, adapté au plus long créneau de l'élève (maxJour). */
  function sujet(k, i, f, maxJour) {
    if (!k.tl[i]) return null;
    var tri = k.tl.slice();
    if (f < FORME_NIVEAU) tri.sort(function (a, b) { return a.duree - b.duree; }); // le plus court d'abord (tri stable : l'ordre du niveau départage)
    var entiers = tri.filter(function (a) { return a.duree <= maxJour; });
    var limite = f < FORME_COURT ? EXTRAITS[f][0] + EXTRAITS[f][1] : maxJour;
    if (entiers[i] && entiers[i].duree <= limite) return { act: entiers[i], duree: entiers[i].duree };
    if (f >= FORME_COURT && entiers.length) return null; // pas d'autre sujet entier possible : on s'arrête là
    for (var x = Math.min(f, EXTRAITS.length - 1); x >= 0; x--) {
      var d = EXTRAITS[x][0] + EXTRAITS[x][1];
      if (d <= maxJour) return { act: k.tl[i], duree: d, extrait: EXTRAITS[x][0] };
    }
    return null;
  }

  /**
   * File d'un chapitre : une séance de cours, puis exercices et cours alternés, puis les sujets en temps limité.
   * R4 [Engagement · difficulte-desirable] : tous les exercices de classe viennent avant le premier sujet en temps limité.
   */
  function fileChapitre(k, q, f, maxJour, median) { // median : donné pour un chapitre éclaireur (R4), durée d'une journée ordinaire
    var n = quantites(k, q);
    function court(a) { return a.duree <= maxJour; }
    if (median) n.e = Math.min(n.e, k.maxExos);
    var dispo = k.cours.filter(court);
    if (k.cartes && !k.faits.c && court(k.cartes) && (n.c === 1 || maxJour < 45)) { // temps compté : commencer par les flashcards (10 min)
      dispo.splice(dispo.indexOf(k.cartes), 1); dispo.unshift(k.cartes);
    }
    var cours = dispo.slice(0, Math.max(0, n.c - k.faits.c))
      .map(function (a) { return { act: a, duree: a.duree, phase: 'cours' }; });
    var travail = k.exos.filter(court).slice(0, Math.max(0, n.e - k.faits.e))
      .map(function (a) { return { act: a, duree: a.duree, phase: 'exercices' }; });
    var suite = k, decale = 0, nTL = n.t - k.faits.t;
    if (median && nTL > 0) { // R4 : le premier sujet d'un éclaireur tient dans une journée ordinaire, sans attendre le week-end
      var s1 = sujet(k, 0, f, Math.min(median, maxJour));
      if (s1) {
        s1.phase = 'temps_limite'; travail.push(s1); decale = 1;
        suite = { tl: k.tl.slice() }; suite.tl.splice(suite.tl.indexOf(s1.act), 1);
      }
    }
    for (var i = 0; i < nTL - decale; i++) {
      var s = sujet(suite, i, f, maxJour);
      if (s) { s.phase = 'temps_limite'; travail.push(s); }
    }
    if (!travail.length && !cours.length && !k.faits.c && k.cartes && court(k.cartes)) cours = [{ act: k.cartes, duree: k.cartes.duree, phase: 'cours' }];
    if (median && decale) { // éclaireur : une séance de cours, les exercices, le temps limité ; le reste du cours vient après
      var tete = k.faits.c ? [] : cours.splice(0, 1), fin = [];
      var iTL = travail.indexOf(s1) + 1;
      travail.slice(iTL).forEach(function (t) { if (cours.length) fin.push(cours.shift()); fin.push(t); });
      return tete.concat(travail.slice(0, iTL), fin, cours);
    }
    var file = [], pas = Math.max(1, Math.min(2, Math.floor(travail.length / Math.max(1, cours.length)))), ic = 0;
    if (cours.length) file.push(cours[ic++]);
    travail.forEach(function (t, j) {
      file.push(t);
      if ((j + 1) % pas === 0 && j < travail.length - 1 && cours[ic]) file.push(cours[ic++]);
    });
    return file;
  }

  /** R1 [Retour · auto-evaluation] : niveaux 1 (fragile) à 3 (à l'aise) ; chaque besoin coché ajoute 1 ; R9 : chaque « difficile » ajoute 2. */
  function priorite(ch, nbDifficiles) {
    return (3 - ch.conn) + (3 - ch.sf) + (ch.besoins || []).length + BONUS_DIFFICILE * nbDifficiles;
  }

  /** R2 : jours (depuis le début du chapitre) où les n séances de sa file sont attendues, sur une période de « dispo » jours. */
  function rendezVous(n, dispo) {
    var o = [];
    for (var i = 0; i < n; i++) o.push(i < ESPACEMENT.length ? ESPACEMENT[i] : ESPACEMENT[ESPACEMENT.length - 1] + 8 * (i - ESPACEMENT.length + 1));
    var der = o[n - 1] || 1, x = dispo / der;
    if (x < 1) return o.map(function (v) { return Math.floor(v * x); });
    x = Math.min(3, Math.max(1, x * 0.9));
    return o.map(function (v, i) { return i < 2 ? v : Math.round(v * x); });
  }

  /** R4 : jours attendus pour chaque séance de la file ; le premier temps limité ne doit pas arriver tard. */
  function cibles(file, dispo, eclaireur) {
    var r = rendezVous(file.length, dispo), t0 = -1;
    file.some(function (it, i) { if (it.act.type === 'temps_limite') { t0 = i; return true; } return false; });
    if (t0 < 0) return r;
    return r.map(function (v, i) {
      if (i <= t0) return Math.min(v, eclaireur ? i : i < RYTHME.length ? RYTHME[i] : v);
      return eclaireur ? Math.min(v, t0 + 4 * (i - t0)) : v; // les sujets suivants reviennent régulièrement
    });
  }

  /** Met les chapitres de physique et de chimie en alternance (chacun dans l'ordre de priorité). R3 */
  function alterner(chs, apres) {
    var t = {}, ordre = [];
    chs.forEach(function (c) { var x = c.theme || ''; if (!t[x]) { t[x] = []; ordre.push(x); } t[x].push(c); });
    if (ordre.length < 2) return chs.slice();
    if (apres != null && ordre[0] === apres) ordre.push(ordre.shift());
    var r = [];
    while (r.length < chs.length) ordre.forEach(function (x) { if (t[x].length) r.push(t[x].shift()); });
    return r;
  }

  /* =====================================================================
     planifier(E) – calcule toutes les séances à partir d'aujourd'hui.
     E = { plannings, dispo, seances (anciennes), suivi, difficiles,
           aujourdhui, banques {discipline: banque}, methodes }
     Les séances passées, et celles d'aujourd'hui déjà faites, sont gardées
     telles quelles ; tout le reste est recalculé.

     Méthode : simuler() remplit le calendrier pour un contenu donné par
     chapitre. On part du minimum (un temps limité par chapitre) et on
     enrichit tant que TOUT tient (ECHELLE). Aucun chapitre n'est donc
     abandonné au profit d'un autre (R7).
     ===================================================================== */
  function planifier(E) {
    var auj = E.aujourdhui, suivi = E.suivi || {};
    var fait = function (s) { return suivi[s.id] && suivi[s.id].fait; };
    var gardees = (E.seances || []).filter(function (s) { return s.date < auj || (s.date === auj && fait(s)); });
    var nbFaits = {}, blancheFaite = {}; // par examen
    gardees.forEach(function (s) {
      if (!fait(s)) return;
      var n = nbFaits[s.planning] = nbFaits[s.planning] || {}; (s.exercices || [s.activite]).forEach(function (id) { n[id] = (n[id] || 0) + 1; });
      if (s.type === 'exercices') n['seances|' + s.chapitre] = (n['seances|' + s.chapitre] || 0) + 1;
      if (s.type === 'blanche') blancheFaite[s.planning + '|' + s.date] = 1;
    });
    var ordre0 = gardees.reduce(function (m, s) { return Math.max(m, (s.ordre || 0) + 1); }, 0);

    /* ----- Les jours, de aujourd'hui à la veille du dernier examen ----- */
    var occupe = {}, blanches = [];
    E.plannings.forEach(function (p) {
      occupe[p.date] = true;                     // R6 : le jour d'un examen, pas de révision
      if (p.date_blanche && p.date_blanche >= auj && p.date_blanche < p.date) {
        occupe[p.date_blanche] = true;           // R11 : le jour de l'épreuve blanche, rien d'autre
        if (!blancheFaite[p.id + '|' + p.date_blanche]) blanches.push(p);
      }
    });
    var fin = E.plannings.reduce(function (m, p) { return p.date > m ? p.date : m; }, auj);
    var listeJours = [], base = {};
    for (var d = auj; d < fin; d = addJ(d, 1)) {
      listeJours.push(d);
      base[d] = { budget: occupe[d] ? 0 : budgetJour(E.dispo, d), used: 0, n: 0, exo: false, vus: {}, max: maxChapitres(budgetJour(E.dispo, d)) };
    }
    gardees.forEach(function (s) { // séances d'aujourd'hui déjà faites : leur temps est déjà pris
      var j = base[s.date]; if (!j) return;
      j.used += s.duree + (j.n > 0 ? PAUSE : 0); j.n++;
      if (s.type !== 'cours') j.exo = true;
      j.vus[s.planning + '|' + s.chapitre] = 1;
    });

    /* ----- Préparation de chaque examen ----- */
    var P = E.plannings.map(function (p) {
      var veille = addJ(p.date, -1), banque = E.banques[p.discipline];
      var jv = base[veille], rappels = 0;
      var travail = listeJours.filter(function (x) { return x < veille && base[x].budget > 0; });
      var maxJour = travail.reduce(function (m, x) { return Math.max(m, base[x].budget - (x === auj && base[x].n ? base[x].used + PAUSE : 0)); }, 0);
      var tries = travail.map(function (x) { return base[x].budget; }).sort(function (a, b) { return a - b; });
      var chs = p.chapitres.map(function (ch, i) {
        var infos = !ch.libre && banque ? banque.chapitres.filter(function (x) { return x.id === ch.id; })[0] : null;
        var acts = activitesChapitre(p, ch, banque, E.methodes);
        var dif = (E.difficiles && E.difficiles[p.id + '|' + ch.id]) || [];
        var vues = gardees.filter(function (s) { return s.planning === p.id && s.chapitre === ch.id && fait(s); });
        return {
          ch: ch, ordre: i, theme: infos ? infos.theme : null, prio: priorite(ch, dif.length),
          recent: dif.some(function (x) { return ecart(x, auj) <= 1; }), // R9 : « difficile » d'hier ou d'aujourd'hui
          k: contenuChapitre(ch, acts, infos, nbFaits[p.id] || {}, Math.max(maxJour, 15)),
          derniere: vues.length ? vues[vues.length - 1].date : null, nbVues: vues.length, q: 0, f: 0
        };
      });
      // R1 : les chapitres les plus prioritaires d'abord (à égalité, l'ordre choisi par l'élève).
      chs.sort(function (a, b) { return b.prio - a.prio || a.ordre - b.ordre; });
      /* R4 : les éclaireurs, tant que NB_ECLAIREURS chapitres n'ont pas eu leur temps limité. Les plus avancés
         d'abord (pour ne pas en changer à chaque recalcul), puis les plus prioritaires ; un par matière. */
      var median = tries[Math.floor(tries.length / 2)] || 0;
      var lances = chs.filter(function (c) { return c.k.faits.t; }), pris = {};
      lances.forEach(function (c) { pris[c.theme] = 1; });
      var rangs = chs.filter(function (c) { return !c.k.faits.t && c.k.tl.length; })
        .sort(function (a, b) { return b.nbVues - a.nbVues || chs.indexOf(a) - chs.indexOf(b); });
      for (var ne = lances.length; ne < NB_ECLAIREURS && rangs.length; ne++) {
        var el = rangs.filter(function (c) { return !c.theme || !pris[c.theme]; })[0] || rangs[0];
        rangs.splice(rangs.indexOf(el), 1); pris[el.theme] = 1;
        el.eclaireur = true; el.k.maxExos = maxChapitres(median) > 1 ? EXOS_ECLAIREUR : 1; // un seul chapitre par jour : on va plus vite
        el.k.voulu.e = Math.min(el.k.voulu.e, Math.max(el.k.maxExos, el.k.faits.e));
      }
      var besoin = 0;
      chs.forEach(function (c) { fileChapitre(c.k, DEMANDE, FORME_NIVEAU, Math.max(maxJour, 15)).forEach(function (it) { besoin += it.duree + PAUSE; }); });
      // R6 [Consolidation · sommeil] : la veille, rappel léger (temps réservé avant le reste)
      if (jv && jv.budget) {
        var reste = Math.min(VEILLE_MAX, jv.budget - jv.used);
        var avec = chs.filter(function (c) { return c.k.par.rappel && !(veille === auj && (nbFaits[p.id] || {})[c.k.par.rappel.id]); });
        while (rappels < avec.length) {
          var cr = avec[rappels].k.par.rappel.duree + (jv.n ? PAUSE : 0);
          if (cr > reste) break;
          reste -= cr; jv.used += cr; jv.n++; rappels++;
          jv.max = Math.max(0, jv.max - 1); // R3 : ces rappels comptent dans les chapitres du jour
        }
      }
      var themes = {}; chs.forEach(function (c) { if (c.theme) themes[c.theme] = (themes[c.theme] || 0) + 1; });
      var nbs = Object.keys(themes).map(function (t) { return themes[t]; });
      var dern = gardees.filter(function (s) { return s.planning === p.id && fait(s) && s.type !== 'blanche'; }).pop();
      var cd = dern && chs.filter(function (c) { return c.ch.id === dern.chapitre; })[0];
      var H = Math.max(0, ecart(auj, veille));
      return {
        p: p, veille: veille, chs: chs, H: H, besoin: besoin, rappels: rappels, maxJour: maxJour,
        median: median,
        deux: nbs.length > 1, equilibre: Math.min.apply(null, nbs) * 3 >= Math.max.apply(null, nbs), // trop déséquilibré (10 et 1) : l'alternance ne peut pas être totale
        dernTheme: cd ? cd.theme : null, dernChap: cd ? cd.ch.id : null,
        urgence: besoin / Math.max(1, H) // R8
      };
    });

    /* =================================================================
       Remplissage du calendrier pour le contenu choisi (c.q et c.f).
       large : le temps en trop sert à consolider (R10) quand rien n'est attendu dans les « large » jours qui
       viennent ; false = la file d'abord, pour savoir si tout tient.
       ================================================================= */
    function simuler(large) {
      var jours = {}, sorties = [], ordre = ordre0, ruptures = {};
      listeJours.forEach(function (d) {
        var b = base[d];
        jours[d] = { budget: b.budget, used: b.used, n: b.n, exo: b.exo, tl: 0, max: b.max, vus: Object.assign({}, b.vus), bloc: null };
      });
      var S = P.map(function (pp) {
        var etale = Math.max(1, Math.floor(pp.H * ETALEMENT_DEBUTS));
        var cs = alterner(pp.chs, pp.dernTheme).map(function (c, rang) {
          var file = fileChapitre(c.k, c.q, c.f, pp.maxJour, c.eclaireur ? pp.median : 0);
          // R1 : les plus fragiles commencent tout de suite, les autres sont étalés ; R9 : « difficile » → dès demain.
          var debut = c.recent ? 1 : c.eclaireur ? 0 : c.derniere ? (ecart(c.derniere, auj) <= 1 ? 1 : 0) : Math.floor(rang * etale / pp.chs.length);
          var rdv = cibles(file, Math.max(1, pp.H - 1 - debut), c.eclaireur);
          file.forEach(function (it, i) { it.cible = debut + rdv[i]; });
          return {
            c: c, file: file, i: 0, nb: {}, vu: c.derniere, conso: null, irot: 0, commence: !!c.derniere, revoir: c.recent,
            exosFaits: [], tlFait: c.k.faits.t > 0, refaits: {}, jour: {}
          };
        });
        return { pp: pp, cs: cs, theme: pp.dernTheme, chap: pp.dernChap, recu: 0, serre: pp.serre };
      });

      function reste(x, theme) { return x.cs.some(function (c) { return c.i < c.file.length && c.c.theme !== theme; }); }
      /**
       * R10 [Consolidation · pratique-distribuee] : séance en plus, une fois le chapitre commencé. Surtout des exercices.
       * sansCours : pas de séance de cours (il y en a déjà eu une juste avant).
       */
      function consolidation(c, place, court, exoDabord, sansCours, numJour) {
        var k = c.c.k, seq = court ? ['carte', 'exo', 'question'] : ['exo', 'carte', 'exo', 'exo', 'question'];
        function pret(ecartMin) { return function (a) { return c.refaits[a.id] == null || numJour - c.refaits[a.id] >= ecartMin; }; }
        function plusAncien(l) { return l.reduce(function (m, a) { return !m || (c.refaits[a.id] == null ? -1 : c.refaits[a.id]) < (c.refaits[m.id] == null ? -1 : c.refaits[m.id]) ? a : m; }, null); }
        for (var t = exoDabord ? -1 : 0; t < seq.length; t++) {
          var genre = t < 0 ? 'exo' : seq[(c.irot + t) % seq.length], a = null;
          if (genre !== 'exo') {
            if (!sansCours) a = genre === 'carte' ? k.cartes : k.rest.length ? k.rest[c.irot % k.rest.length] : null;
          } else if (!c.tlFait) a = plusAncien(c.exosFaits.filter(pret(ECART_REFAIRE / 2))); // avant le temps limité : refaire un exercice de classe
          else { // après : d'autres sujets, puis les mêmes deux semaines plus tard au moins ; version courte si la journée est trop courte
            var l = k.tlTous.filter(pret(ECART_REFAIRE));
            a = plusAncien(l.filter(function (z) { return z.duree <= place; }));
            if (!a && l.length) for (var x = EXTRAITS.length - 1; x > 1; x--) {
              if (EXTRAITS[x][0] + EXTRAITS[x][1] <= place) return { act: plusAncien(l), duree: EXTRAITS[x][0] + EXTRAITS[x][1], extrait: EXTRAITS[x][0], phase: 'consolidation' };
            }
          }
          if (a && a.duree <= place) return { act: a, duree: a.duree, phase: 'consolidation' };
        }
        return null;
      }

      listeJours.forEach(function (d, numJour) {
        var j = jours[d];
        if (!j.budget) return;
        var actifs = S.filter(function (x) { return d < x.pp.veille; });
        if (!actifs.length) return;

        /** R8 : écart entre la part de temps que l'examen devrait recevoir (urgence) et celle déjà reçue. */
        function retard(x) {
          var urg = 0, recu = 0;
          actifs.forEach(function (y) { urg += y.pp.urgence; recu += y.recu; });
          return urg ? x.pp.urgence / urg - (recu ? x.recu / recu : 1 / actifs.length) : 0;
        }
        /** Les candidates d'un examen pour la prochaine séance du jour. */
        function candidates(x) {
          var place = j.budget - j.used - (j.n ? PAUSE : 0);
          if (place <= 0) return [];
          var plein = Object.keys(j.vus).length >= j.max;
          function vu(c) { return j.vus[x.pp.p.id + '|' + c.c.ch.id]; }
          function possible(c) { return vu(c) || (!plein && (place >= BLOC_MIN || j.budget < BLOC_MIN)); } // R3
          /** R3 : une séance très courte n'ouvre un chapitre que si l'on peut y passer au moins BLOC_MIN minutes. */
          function assez(c, it) {
            if (vu(c) || it.duree >= BLOC_MIN || j.budget < BLOC_MIN + PAUSE + it.duree) return true;
            return !!complement(c, place - it.duree - PAUSE, it) || !complement(c, 999, it);
          }
          function note(c, it) {
            var s = numJour - it.cible + c.c.prio * 0.5;
            if (it.duree > x.pp.median) s += 12;                        // long sujet : on profite des rares journées assez longues
            if (c.c.eclaireur && !c.tlFait) s += 15;                    // R4 : mener vite deux chapitres jusqu'au temps limité
            else if (relais.indexOf(c) >= 0) s += RELAIS;               // puis deux autres, et ainsi de suite : des sujets toute la période
            if (vu(c)) s -= 6;                                          // R3 : préférer un autre chapitre
            if (x.chap === c.c.ch.id && x.cs.length > 1) s -= 20;       // jamais deux fois de suite le même, si possible
            if (c.vu === addJ(d, -1)) s -= 2;                           // laisser respirer un chapitre vu la veille
            if (it.act.type === 'cours') s -= j.exo ? 0 : it.duree * 0.1;
            return s;
          }
          var l = [], sup = [], relais = [], parTheme = {};
          x.cs.filter(function (c) { return c.commence && !c.tlFait && c.i < c.file.length; })
            .sort(function (a, b) { return (b.i + b.c.nbVues) - (a.i + a.c.nbVues); })
            .forEach(function (c) { if (relais.length < NB_ECLAIREURS && (!c.c.theme || !parTheme[c.c.theme])) { relais.push(c); parTheme[c.c.theme] = 1; } });
          x.cs.forEach(function (c) {
            if (!possible(c)) return;
            var it = c.file[c.i];
            if (it && it.duree <= place && assez(c, it) && !(it.act.type === 'temps_limite' && j.tl >= 2 && !x.serre)) l.push({ x: x, c: c, it: it, s: note(c, it), attente: it.cible - numJour });
          });
          function enPlus(filtre, court, lien) { // court : 25 min au plus, pour laisser la place au programme ; lien : séance qui permet d'alterner, elle peut revenir dès le lendemain
            x.cs.forEach(function (c) {
              if (!possible(c) || !filtre(c) || !(c.commence || c.c.recent)) return;
              var retour = plein && vu(c) && x.chap !== c.c.ch.id; // R3 : plus de nouveau chapitre aujourd'hui, on revient sur un de ceux du jour
              if (!retour && (c.vu === d || (c.conso && ecart(c.conso, d) < (lien ? 1 : 3) && !c.revoir))) return;
              var it = consolidation(c, court ? Math.min(place, 25) : place, court, !x.serre && (!j.exo || x.dernier === 'cours'), !x.serre && j.n > 0 && x.dernier === 'cours', numJour);
              if (it && !c.jour[d + it.act.id] && assez(c, it)) sup.push({ x: x, c: c, it: it, sup: true, attente: 0, s: (c.vu ? ecart(c.vu, d) : 5) + c.c.prio * 0.5 - c.irot * 1.5 + (c.revoir ? 30 : 0) });
            });
          }
          /* R3 [Engagement · entrelacement] : physique et chimie alternent à chaque changement de chapitre, d'un jour à l'autre aussi. */
          var regle = x.pp.deux && x.theme;
          function autre(c) { return c.c.theme !== x.theme; }
          if (regle) {
            var l2 = l.filter(function (z) { return autre(z.c); });
            if (!l2.length) {
              enPlus(autre, !large || (large > 15 && reste(x)), true); // rien de prévu dans l'autre matière : une courte séance de consolidation fait le lien
              if (sup.length) return sup.map(function (z) { z.sup = false; return z; });
              if (j.n && !x.serre && (x.pp.equilibre || reste(x, x.theme))) return []; // la suite attend demain plutôt que de rompre l'alternance
            } else l = l2;
          }
          if (large && l.every(function (z) { return z.attente > large; })) { // R10 : rien d'attendu ces jours-ci → consolider
            sup = []; enPlus(regle ? autre : function () { return true; }, false);
            if (sup.length) return sup;
          }
          if (!x.serre && !j.exo && numJour > 0 && l.length && l.every(function (z) { return z.it.act.type === 'cours'; })) {
            // une journée sans exercice en vue : on en refait un déjà travaillé
            sup = []; enPlus(regle ? autre : function () { return true; }, true, true);
            sup = sup.filter(function (z) { return z.it.act.type !== 'cours'; });
            if (sup.length) return sup.map(function (z) { z.sup = false; return z; });
          }
          return l;
        }

        /** R3 : de quoi compléter une séance très courte du chapitre c (it : séance pas encore placée, sinon null). */
        function complement(c, place, it) {
          var i0 = c.i + (it && it === c.file[c.i] ? 1 : 0), suite = c.file[i0], idx = -1;
          function ok(z) { return z && z.duree <= place && !c.jour[d + z.act.id] && !(it && it.act.id === z.act.id); }
          for (var i = i0; i < c.file.length && idx < 0; i++) if (c.file[i].act.type === 'cours' && ok(c.file[i])) idx = i;
          if (ok(suite) && (idx < 0 || (numJour > 0 && place >= 55))) return { idx: i0 };
          if (idx >= 0) return { idx: idx };
          var a = [c.c.k.cartes].concat(c.c.k.rest).filter(function (z) { return z && ok({ act: z, duree: z.duree }); })[0];
          return a ? { it: { act: a, duree: a.duree, phase: 'consolidation' } } : null;
        }

        for (;;) {
          var l = [];
          if (j.bloc) { // R3 : au moins BLOC_MIN minutes sur le chapitre commencé
            var z0 = j.bloc, comp = complement(z0.c, j.budget - j.used - PAUSE, null); j.bloc = null;
            if (comp) {
              if (comp.it) placer({ x: z0.x, c: z0.c, it: comp.it });
              else {
                var fl = z0.c.file, av = fl.splice(comp.idx, 1)[0]; fl.splice(z0.c.i, 0, av); // cette séance passe devant
                placer({ x: z0.x, c: z0.c, it: av });
              }
              continue;
            }
          }
          actifs.forEach(function (x) {
            var r = 40 * retard(x);
            candidates(x).forEach(function (z) { z.s += r - (z.sup ? 1000 : 0); l.push(z); });
          });
          if (!l.length) break;
          // Dès le 2e jour, chaque journée contient des exercices : ils passent en premier.
          if (!j.exo && numJour > 0) { var ex = l.filter(function (z) { return z.it.act.type !== 'cours'; }); if (ex.length) l = ex; }
          var b = l.reduce(function (m, z) { return !m || z.s > m.s ? z : m; }, null);
          placer(b);
        }

        function placer(z) {
          var x = z.x, c = z.c, it = z.it, a = it.act, pid = x.pp.p.id;
          var memeTheme = x.pp.deux && x.theme && c.c.theme === x.theme && !(x.chap === c.c.ch.id && c.vu === d);
          if (memeTheme) ruptures[pid] = (ruptures[pid] || 0) + 1;
          if (it.phase === 'consolidation') { c.conso = d; c.irot++; c.revoir = false; } else c.i++;
          if (a.type !== 'cours') c.refaits[a.id] = numJour;
          if (a.type === 'temps_limite') { c.tlFait = true; j.tl++; }
          if (a.type === 'exercices' && c.exosFaits.indexOf(a) < 0) c.exosFaits.push(a);
          if (a.type !== 'cours') j.exo = true;
          x.dernier = a.type;
          c.commence = true; c.vu = d; x.theme = c.c.theme; x.chap = c.c.ch.id; x.recu += it.duree;
          j.used += it.duree + (j.n ? PAUSE : 0); j.n++;
          j.vus[pid + '|' + c.c.ch.id] = 1; c.jour[d + a.id] = 1;
          c.jour[d] = (c.jour[d] || 0) + it.duree;
          if (c.jour[d] < BLOC_MIN) j.bloc = { x: x, c: c };
          var dejaFait = (nbFaits[pid] || {})[a.id] || 0;
          c.nb[a.id] = (c.nb[a.id] || 0) + 1;
          var cle = pid + '|' + a.id + '#' + (dejaFait + c.nb[a.id]);
          var s = { id: cle + '@' + d, cle: cle, planning: pid, chapitre: c.c.ch.id, activite: a.id, date: d, duree: it.duree, type: a.type, phase: it.phase, veille: false, ordre: ordre++ };
          if (it.extrait) s.extrait = it.extrait;
          if (a.exercices) s.exercices = a.exercices;
          sorties.push(s);
        }
      });

      var manque = 0; S.forEach(function (x) { x.cs.forEach(function (c) { manque += c.file.length - c.i; }); });
      return { seances: sorties, manque: manque, etats: S, ruptures: ruptures, ordre: ordre };
    }

    /* ----- R7 [Retour · auto-evaluation] : enrichir tant que tout tient ----- */
    var tous = []; P.forEach(function (pp) { pp.chs.forEach(function (c) { tous.push(c); }); });
    tous.sort(function (a, b) { return b.prio - a.prio; });
    function enrichir() {
      tous.forEach(function (c) { c.q = 0; c.f = 0; });
      if (simuler(false).manque) return false;
      ECHELLE.forEach(monter);
      return true;
    }
    function monter(e) {
      var champ = e[0], v = e[1];
      var prets = tous.filter(function (c) { return c[champ] === v - 1; });
      function essai(liste) {
        liste.forEach(function (c) { c[champ] = v; });
        if (simuler(false).manque === 0) return true;
        liste.forEach(function (c) { c[champ] = v - 1; });
        return false;
      }
      if (prets.length && !essai(prets) && prets.length > 1) prets.forEach(function (c) { essai([c]); });
    }
    // D'abord avec toutes les règles ; si un chapitre n'a pas au moins 30 min de temps limité, le temps est compté :
    // on lève alors l'alternance obligatoire (R3) pour l'examen concerné, jamais la limite de chapitres par jour.
    P.forEach(function (pp) { pp.serre = false; });
    var ok = enrichir();
    var serres = P.filter(function (pp) { return !ok || pp.chs.some(function (c) { return c.f < 2 && c.k.tl.length && !c.k.faits.t; }); });
    if (serres.length) { serres.forEach(function (pp) { pp.serre = true; }); enrichir(); }
    var R = null;
    [4, 8, 15, 999, false].some(function (x) { // le plus espacé possible, tant que tout tient
      var r = simuler(x);
      if (!R || r.manque < R.manque) R = r;
      return !R.manque;
    });
    var nouvelles = R.seances, ordre = R.ordre;

    /* ----- R11 : l'épreuve blanche complète (hors temps déclaré : elle dure le temps de l'épreuve) ----- */
    blanches.forEach(function (p) {
      var cle = p.id + '|blanche#' + p.date_blanche;
      nouvelles.push({ id: cle + '@' + p.date_blanche, cle: cle, planning: p.id, chapitre: '*', activite: 'blanche', date: p.date_blanche,
        duree: p.duree_blanche || DUREE_BLANCHE, type: 'blanche', phase: 'blanche', veille: false, ordre: ordre++ });
    });

    /* ----- R6 : les rappels de la veille, en alternance avec la dernière séance ----- */
    R.etats.forEach(function (x) {
      var dejaVeille = x.pp.veille === auj ? (nbFaits[x.pp.p.id] || {}) : {};
      function oublie(c) { return c.derniere || nouvelles.some(function (s) { return s.planning === x.pp.p.id && s.chapitre === c.ch.id; }) ? 0 : 1; }
      var cs = x.pp.chs.filter(function (c) { return c.k.par.rappel && !dejaVeille[c.k.par.rappel.id]; });
      alterner(cs.filter(oublie), x.theme).concat(alterner(cs.filter(function (c) { return !oublie(c); }), x.theme)).slice(0, x.pp.rappels).forEach(function (c) {
        var a = c.k.par.rappel, cle = x.pp.p.id + '|' + a.id + '#veille';
        nouvelles.push({ id: cle + '@' + x.pp.veille, cle: cle, planning: x.pp.p.id, chapitre: c.ch.id, activite: a.id, date: x.pp.veille,
          duree: a.duree, type: a.type, phase: 'rappel', veille: true, ordre: ordre++ });
      });
    });

    /* ----- Analyse : ce qui a été réduit, et pourquoi ----- */
    var analyse = { plannings: {}, alerte: null }, dispoTotal = 0, besoinTotal = 0, unArbitrage = false;
    listeJours.forEach(function (d) { dispoTotal += base[d].budget; });
    P.forEach(function (pp) {
      besoinTotal += pp.besoin;
      var nonCouverts = [], arbitrages = [];
      pp.chs.slice().sort(function (a, b) { return a.ordre - b.ordre; }).forEach(function (c) {
        var ss = nouvelles.filter(function (s) { return s.planning === pp.p.id && s.chapitre === c.ch.id; });
        if (!ss.length && !c.derniere) { nonCouverts.push({ chapitre: c.ch.id, titre: c.ch.titre }); return; }
        var rappelSeul = !c.derniere && ss.every(function (s) { return s.veille; });
        if (rappelSeul) { arbitrages.push({ chapitre: c.ch.id, rappelSeul: true }); return; }
        ss = ss.filter(function (s) { return !s.veille; });
        function nb(type) { // séances différentes : refaire le même exercice ne compte pas deux fois
          var vus = {};
          return ss.filter(function (s) {
            if (s.type !== type || (s.phase === 'consolidation' && (vus[s.activite] || type === 'cours'))) return false;
            vus[s.activite] = 1; return true;
          }).length;
        }
        var v = c.k.voulu, x = { chapitre: c.ch.id }, dit = false;
        var e = nb('exercices') + c.k.faits.e, t = nb('temps_limite') + c.k.faits.t, co = nb('cours') + c.k.faits.c;
        var eMax = Math.min(v.e, c.k.exos.length + c.k.faits.e);
        if (e < eMax) { x.ex = [e, eMax]; dit = true; }
        if (t < Math.min(v.t, c.k.tl.length + c.k.faits.t)) { x.tl = [t, v.t]; dit = true; }
        if (co < v.c) { x.cours = [co, v.c]; dit = true; }
        var ext = ss.filter(function (s) { return s.extrait && s.phase !== 'consolidation'; })[0];
        if (ext && !(c.eclaireur && c.f >= FORME_COURT)) { // éclaireur : sujet raccourci pour démarrer tôt, pas faute de temps
          x.extrait = ext.extrait; dit = true;
          var min = c.k.tl.reduce(function (m, a) { return Math.min(m, a.duree); }, Infinity);
          if (pp.maxJour < min) x.jourMin = min; // le blocage vient de la longueur des journées, pas du temps total
        }
        if (dit) arbitrages.push(x);
      });
      if (arbitrages.length || nonCouverts.length) unArbitrage = true;
      var compte = {}; pp.chs.forEach(function (c) { if (c.theme) compte[c.theme] = (compte[c.theme] || 0) + 1; });
      analyse.plannings[pp.p.id] = {
        nonCouverts: nonCouverts, arbitrages: arbitrages, besoin: pp.besoin, veille: pp.veille,
        ruptures: R.ruptures[pp.p.id] || 0, themes: compte,
        raisons: raisons(pp, gardees.concat(nouvelles))
      };
    });
    // R8 : alerte si, tous examens confondus, le travail dépasse le temps disponible.
    if (P.length > 1 && unArbitrage && besoinTotal > dispoTotal) analyse.alerte = { besoin: besoinTotal, dispo: dispoTotal };

    var seances = gardees.concat(nouvelles).sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ordre || 0) - (b.ordre || 0);
    });
    return { seances: seances, analyse: analyse };
  }

  /* ---------------- « Pourquoi ton planning ressemble à ça » ---------------- */
  /**
   * Liste des raisons, chacune avec le principe qui la justifie (textes : piliers.json > raisons).
   * Seules les raisons vraiment visibles dans le planning de l'élève sont gardées.
   */
  function raisons(pp, toutes) {
    var s = toutes.filter(function (x) { return x.planning === pp.p.id && x.chapitre !== '*'; });
    var titre = {}; pp.chs.forEach(function (c) { titre[c.ch.id] = c.ch.titre; });
    var r = [];
    if (pp.chs.length > 1) {
      var f = pp.chs[0];
      r.push({ cle: 'priorite', principe: 'auto-evaluation', v: { chapitre: f.ch.titre, niveau: Math.min(f.ch.conn, f.ch.sf) + ' sur 3' } });
    }
    var joursParChap = {};
    s.forEach(function (x) { (joursParChap[x.chapitre] = joursParChap[x.chapitre] || {})[x.date] = 1; });
    var max = null;
    Object.keys(joursParChap).forEach(function (c) {
      var n = Object.keys(joursParChap[c]).length;
      if (!max || n > max.n) max = { c: c, n: n };
    });
    if (max && max.n >= 2) r.push({ cle: 'espacement', principe: 'repetition-espacee', v: { chapitre: titre[max.c], n: max.n } });
    var chapParJour = {};
    s.forEach(function (x) { if (!x.veille) (chapParJour[x.date] = chapParJour[x.date] || {})[x.chapitre] = 1; });
    var compte = {}, nbJours = 0;
    Object.keys(chapParJour).forEach(function (d) { var n = Object.keys(chapParJour[d]).length; compte[n] = (compte[n] || 0) + 1; nbJours++; });
    var multi = (compte[2] || 0) + (compte[3] || 0);
    if (pp.deux) r.push({ cle: 'alternance', principe: 'entrelacement', v: {} });
    if (pp.p.date_blanche) r.push({ cle: 'epreuve_blanche', principe: 'difficulte-desirable', v: {} });
    if (multi * 2 >= nbJours && multi > 0) r.push({ cle: 'entrelacement', principe: 'entrelacement', v: { n: (compte[3] || 0) > (compte[2] || 0) ? 3 : 2 } });
    var tl = s.filter(function (x) { return x.type === 'temps_limite' && x.phase === 'temps_limite'; })[0];
    if (tl && s.some(function (x) { return x.chapitre === tl.chapitre && x.type === 'exercices'; })) r.push({ cle: 'progression', principe: 'difficulte-desirable', v: { chapitre: titre[tl.chapitre] } });
    if (s.some(function (x) { return x.type === 'cours'; })) r.push({ cle: 'rappel_actif', principe: 'rappel-actif', v: {} });
    if (s.some(function (x) { return x.type !== 'cours'; })) r.push({ cle: 'erreur', principe: 'erreur', v: {} });
    r.push({ cle: 'seances', principe: 'concentration-pauses', v: {} });
    if (s.some(function (x) { return x.veille; })) r.push({ cle: 'veille', principe: 'sommeil', v: {} });

    return r;
  }

  window.PE_PLAN = {
    planifier: planifier, activitesChapitre: activitesChapitre, priorite: priorite, VERSION: VERSION,
    addJ: addJ, ecart: ecart, dateLocale: dateLocale, budgetJour: budgetJour, jourSemaine: jourSemaine, remplir: remplir,
    PAUSE: PAUSE
  };
})();
