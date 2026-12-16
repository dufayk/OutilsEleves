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
                                        Les chapitres prioritaires commencent plus tôt et reviennent plus souvent.
   [Consolidation · repetition-espacee] R2  Chaque chapitre revient à J, J+1, J+3, J+7, J+14
                                        (intervalles resserrés si l'examen est proche).
   [Engagement · entrelacement]    R3  2 à 3 chapitres par jour, jamais plus de 3.
   [Engagement · difficulte-desirable] R4  Progression cours → exercices → temps limité ;
                                        le temps limité seulement dans les 40 % finaux de la période.
   [Attention · concentration-pauses]  R5  Séances de 10 à 30 min séparées par 5 min de pause ;
                                        le total (pauses comprises) ne dépasse JAMAIS le temps déclaré.
                                        Exception assumée : un sujet en temps limité dure le temps de l'épreuve.
   [Consolidation · sommeil]       R6  Veille de l'examen : rappel léger seulement (30 min max), rien de nouveau.
                                        Jour de l'examen : aucune séance.
   [Retour · auto-evaluation]      R7  Temps insuffisant : les chapitres prioritaires passent d'abord ;
                                        ce qui n'a pas pu être placé est listé.
   [Consolidation · pratique-distribuee] R8  Plusieurs examens en parallèle : le temps est partagé selon
                                        l'urgence (travail restant / jours restants) : l'examen qui a reçu
                                        moins que sa part passe devant. Alerte si le travail total
                                        dépasse le temps disponible.
   [Consolidation · pratique-distribuee] R10 Quand toute la file d'un chapitre est placée, le temps restant
                                        sert à le consolider : on alterne se tester et refaire un exercice.
   [Retour · erreur]               R9  Une séance jugée « difficile » : le chapitre gagne en priorité et
                                        revient dès le lendemain (après une nuit de sommeil).
   ===================================================================== */
(function () {
  'use strict';

  var PAUSE = 5;                       // R5 : minutes de pause entre deux séances
  var ESPACEMENT = [0, 1, 3, 7, 14];   // R2 : jours après le premier passage
  var HORIZON_ESPACEMENT = 20;         // R2 : en dessous de 20 jours, on resserre les intervalles
  var ETALEMENT_DEBUTS = 0.35;         // R1 : tous les chapitres ont commencé avant 35 % de la période
  var MAX_CHAP_JOUR = 3;               // R3
  var MIN_CHAP_JOUR = 2;               // R3
  var FIN_PERIODE = 0.6;               // R4 : le temps limité commence à 60 % de la période
  var VEILLE_MAX = 30;                 // R6
  var BONUS_DIFFICILE = 2;             // R9
  var NB_EXERCICES = [6, 4, 2];        // nombre d'exercices visés selon le niveau en savoir-faire 1, 2, 3
  var NB_TEMPS_LIMITE = 2;             // sujets de bac si l'élève coche « temps limité »
  var MIN_TEMPS_LIMITE = 1;            // banque de la professeure : au moins un sujet de bac par chapitre, même sans cocher
  var NB_SANS_EXERCICES = 3;           // chapitre sans fichier SENTRAINER : les sujets de bac remplacent les exercices de classe
  var RANG_TYPE = { cours: 0, exercices: 1, temps_limite: 2 };

  /* ---------------- Dates (chaînes AAAA-MM-JJ, calculs à midi UTC pour éviter les changements d'heure) ---------------- */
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

  /**
   * File d'attente d'un chapitre : les activités dans l'ordre où elles seront proposées.
   * R4 [Engagement · difficulte-desirable] : cours, puis exercices, puis temps limité.
   * R1 [Retour · auto-evaluation] : le contenu dépend des besoins cochés et des niveaux ressentis.
   * [Engagement · rappel-actif] : la phase cours commence par « écris de mémoire » et des tests, jamais par une relecture.
   * [Consolidation · repetition-espacee] : des flashcards reviennent toutes les 2 séances d'exercices.
   */
  function fileChapitre(planning, ch, acts) {
    var par = {}; acts.forEach(function (a) { par[a.cle] = a; });
    var besoins = ch.besoins || [];
    var nb = {};
    var phases = { cours: [], exercices: [], temps_limite: [] };
    function ajoute(phase, a) {
      if (!a) return;
      nb[a.id] = (nb[a.id] || 0) + 1;
      phases[phase].push({ act: a, phase: phase, cle: planning.id + '|' + a.id + '#' + nb[a.id] });
    }
    var cartes = par.flashcards || null, fabrique = par.fabrique || null;
    var rest = acts.filter(function (a) { return /^restitution/.test(a.cle); });
    if (rest.length === 1) rest = [rest[0], rest[0]]; // mode planning : la même consigne revient deux fois

    if (besoins.indexOf('cours') >= 0) {
      [par.memoire, fabrique, cartes, rest[0], par.fiche].concat(rest.slice(1)).forEach(function (a) { ajoute('cours', a); });
    } else if (ch.conn < 3) {
      ajoute('cours', fabrique || cartes); ajoute('cours', rest[0]);
    } else {
      ajoute('cours', cartes || fabrique);
    }

    var exos = acts.filter(function (a) { return a.type === 'exercices'; })
      .sort(function (a, b) { return a.niveau - b.niveau || (a.id < b.id ? -1 : 1); });
    var nEx = besoins.indexOf('exercices') >= 0 ? NB_EXERCICES[ch.sf - 1] : (ch.sf < 3 ? 1 : 0);
    for (var i = 0; i < nEx; i++) {
      var a = exos.length === 1 && exos[0].repetable ? exos[0] : exos[i];
      if (!a) break;
      ajoute('exercices', a);
      if (i % 2 === 1 && cartes && i + 1 < nEx) ajoute('exercices', cartes);
    }

    var nTL = besoins.indexOf('temps_limite') >= 0 ? NB_TEMPS_LIMITE : 0;
    if (acts.some(function (a) { return a.mode === 'complet'; })) {
      nTL = Math.max(nTL, MIN_TEMPS_LIMITE);
      if (!exos.length && besoins.indexOf('exercices') >= 0) nTL = NB_SANS_EXERCICES;
    }
    if (nTL) {
      // les sujets les plus courts d'abord : ils tiennent plus facilement dans une journée
      var tl = acts.filter(function (a) { return a.type === 'temps_limite'; })
        .sort(function (a, b) { return a.duree - b.duree || a.niveau - b.niveau; });
      for (var k = 0; k < nTL; k++) ajoute('temps_limite', tl.length === 1 && tl[0].repetable ? tl[0] : tl[k]);
    }

    // Consolidation, une fois la file placée : on alterne se tester (flashcards, restitution)
    // et un exercice (d'abord ceux qui n'étaient pas dans la file).
    var tests = [cartes].concat(rest.filter(function (a, i) { return rest.indexOf(a) === i; })).filter(Boolean);
    var dansFile = {}; phases.exercices.forEach(function (it) { dansFile[it.act.id] = 1; });
    var exConso = besoins.indexOf('exercices') >= 0 || ch.sf < 3 ?
      exos.filter(function (a) { return !dansFile[a.id]; }).concat(exos.filter(function (a) { return dansFile[a.id]; })) : [];
    var rotation = [];
    for (var r = 0; r < Math.max(tests.length, exConso.length); r++) {
      if (tests.length) rotation.push(tests[r % tests.length]);
      if (exConso[r]) rotation.push(exConso[r]);
    }
    return { items: phases.cours.concat(phases.exercices, phases.temps_limite), phases: phases, rappel: par.rappel || null, rotation: rotation };
  }

  /** R1 [Retour · auto-evaluation] : niveaux 1 (fragile) à 3 (à l'aise) ; chaque besoin coché ajoute 1 ; R9 : chaque « difficile » ajoute 2. */
  function priorite(ch, nbDifficiles) {
    return (3 - ch.conn) + (3 - ch.sf) + (ch.besoins || []).length + BONUS_DIFFICILE * nbDifficiles;
  }

  /** R2 : intervalles de répétition, resserrés proportionnellement si la période est courte. */
  function intervalles(H) {
    if (H >= HORIZON_ESPACEMENT) return ESPACEMENT.slice();
    var o = ESPACEMENT.map(function (x) { return Math.round(x * H / HORIZON_ESPACEMENT); });
    for (var i = 1; i < o.length; i++) o[i] = Math.max(o[i], o[i - 1] + 1);
    return o.filter(function (x) { return x < Math.max(H, 1); });
  }

  /* =====================================================================
     planifier(E) – calcule toutes les séances à partir d'aujourd'hui.
     E = { plannings, dispo, seances (anciennes), suivi, difficiles,
           aujourdhui, banques {discipline: banque}, methodes }
     Les séances passées, et celles d'aujourd'hui déjà faites, sont gardées
     telles quelles ; tout le reste est recalculé.
     ===================================================================== */
  function planifier(E) {
    var auj = E.aujourdhui, suivi = E.suivi || {};
    var fait = function (s) { return suivi[s.id] && suivi[s.id].fait; };
    var gardees = (E.seances || []).filter(function (s) { return s.date < auj || (s.date === auj && fait(s)); });
    var faits = {}; gardees.forEach(function (s) { if (fait(s)) faits[s.cle] = s; });
    var nouvelles = [], ordre = 0;

    /* ----- Les jours, de aujourd'hui à la veille du dernier examen ----- */
    var jourExamen = {}; E.plannings.forEach(function (p) { jourExamen[p.date] = true; });
    var fin = E.plannings.reduce(function (m, p) { return p.date > m ? p.date : m; }, auj);
    var jours = {}, listeJours = [];
    for (var d = auj; d < fin; d = addJ(d, 1)) {
      // R6 : le jour d'un examen, pas de révision.
      jours[d] = { budget: jourExamen[d] ? 0 : budgetJour(E.dispo, d), used: 0, n: 0, parP: {} };
      listeJours.push(d);
    }
    gardees.forEach(function (s) { // séances d'aujourd'hui déjà faites : leur temps est déjà pris
      var j = jours[s.date]; if (!j) return;
      j.used += s.duree + (j.n > 0 ? PAUSE : 0); j.n++;
      etatP(j, s.planning).chaps[s.chapitre] = 1;
    });
    function etatP(j, pid) { return j.parP[pid] || (j.parP[pid] = { used: 0, chaps: {} }); }

    /* ----- Préparation de chaque examen ----- */
    var P = E.plannings.map(function (p) {
      var veille = addJ(p.date, -1);
      var chs = p.chapitres.map(function (ch, i) {
        var acts = activitesChapitre(p, ch, E.banques[p.discipline], E.methodes);
        var f = fileChapitre(p, ch, acts);
        var dif = (E.difficiles && E.difficiles[p.id + '|' + ch.id]) || [];
        var c = {
          ch: ch, acts: acts, rappel: f.rappel, ordre: i, rot: f.rotation, irot: 0,
          besoinPhase: {}, placesPhase: {}, faitsPhase: {}, nbSeances: 0, dernier: null,
          prio: priorite(ch, dif.length),
          recent: dif.some(function (x) { return ecart(x, auj) <= 1; }), // R9 : « difficile » d'hier ou d'aujourd'hui
          file: f.items.filter(function (it) { return !faits[it.cle]; })
        };
        Object.keys(f.phases).forEach(function (ph) { c.besoinPhase[ph] = f.phases[ph].length; c.placesPhase[ph] = 0; c.faitsPhase[ph] = 0; });
        gardees.forEach(function (s) { if (s.planning === p.id && s.chapitre === ch.id && fait(s) && s.phase in c.faitsPhase) c.faitsPhase[s.phase]++; });
        return c;
      });
      // R1 : les chapitres les plus prioritaires d'abord (à égalité, l'ordre choisi par l'élève).
      chs.sort(function (a, b) { return b.prio - a.prio || a.ordre - b.ordre; });
      var H = Math.max(0, ecart(auj, veille)); // jours de travail possibles avant la veille
      var besoin = 0; chs.forEach(function (c) { c.file.forEach(function (it) { besoin += it.act.duree + PAUSE; }); });
      return {
        p: p, veille: veille, chs: chs, H: H, besoin: besoin,
        coupure: addJ(auj, Math.floor(H * FIN_PERIODE)), // R4
        urgence: besoin / Math.max(1, H), recu: 0,       // R8
        travail: listeJours.filter(function (x) { return x < veille && jours[x].budget > 0; })
      };
    });

    /* ----- Outils de placement ----- */
    function cout(j, duree) { return duree + (j.n > 0 ? PAUSE : 0); } // R5 : une pause avant chaque nouvelle séance
    function peutPlacer(pp, c, d, it) {
      var j = jours[d], q = etatP(j, pp.p.id), k = cout(j, it.act.duree);
      if (j.used + k > j.budget) return false;                          // R5 : jamais plus que le temps déclaré
      if (!q.chaps[c.ch.id] && Object.keys(q.chaps).length >= MAX_CHAP_JOUR) return false; // R3
      if (it.act.type === 'temps_limite' && d < pp.coupure) return false; // R4
      return true;
    }
    /** Indice, dans la file du chapitre, de l'activité à placer ce jour-là (-1 si aucune). */
    function prochaine(pp, c, d) {
      var i;
      if (d >= pp.coupure) { // R4 : en fin de période, le temps limité passe devant s'il tient dans la journée
        for (i = 0; i < c.file.length; i++) if (c.file[i].act.type === 'temps_limite' && peutPlacer(pp, c, d, c.file[i])) return i;
      }
      for (i = 0; i < c.file.length; i++) {
        if (c.file[i].act.type === 'temps_limite') continue;
        return peutPlacer(pp, c, d, c.file[i]) ? i : -1; // R4 : on garde l'ordre, pas de saut
      }
      return -1;
    }
    /**
     * R8 : écart entre la part de temps qu'un examen devrait recevoir (selon son urgence)
     * et celle qu'il a déjà reçue depuis aujourd'hui. Positif = il est en retard sur sa part.
     */
    function retardPart(pp, actifs) {
      var urg = 0, recu = 0;
      actifs.forEach(function (q) { urg += q.urgence; recu += q.recu; });
      if (!urg) return 0;
      return pp.urgence / urg - (recu ? pp.recu / recu : 1 / actifs.length);
    }
    function ajouterSeance(pp, c, d, it, veille) {
      var j = jours[d], q = etatP(j, pp.p.id), k = cout(j, it.act.duree);
      j.used += k; j.n++; q.used += k; q.chaps[c.ch.id] = 1;
      nouvelles.push({
        id: it.cle + '@' + d, cle: it.cle, planning: pp.p.id, chapitre: c.ch.id, activite: it.act.id,
        date: d, duree: it.act.duree, type: it.act.type, phase: it.phase, veille: !!veille, ordre: ordre++
      });
      c.nbSeances++; c.dernier = d;
    }

    /* ----- R6 [Consolidation · sommeil] : la veille, rappel léger (réservé avant le reste) ----- */
    P.forEach(function (pp) {
      var j = jours[pp.veille];
      if (!j || !j.budget) return;
      var reste = Math.min(VEILLE_MAX, j.budget - j.used);
      pp.chs.forEach(function (c) {
        if (!c.rappel) return;
        var it = { act: c.rappel, phase: 'rappel', cle: pp.p.id + '|' + c.rappel.id + '#veille' };
        if (faits[it.cle]) return;
        var k = cout(j, it.act.duree);
        if (k > reste) return;
        ajouterSeance(pp, c, pp.veille, it, true); reste -= k;
      });
    });

    /* ----- R2 [Consolidation · repetition-espacee] + R3 + R8 : on avance jour après jour -----
       Ordre chronologique : la file de chaque chapitre est consommée dans l'ordre des dates,
       donc la progression cours → exercices → temps limité (R4) est respectée. */
    P.forEach(function (pp) {
      var off = intervalles(pp.H), n = pp.chs.length;
      var etale = Math.max(1, Math.floor(pp.H * ETALEMENT_DEBUTS));
      pp.chs.forEach(function (c, rang) {
        // R1 : le plus fragile commence aujourd'hui, les autres sont étalés ; R9 : « difficile » → dès demain.
        c.debut = addJ(auj, c.recent ? 1 : Math.floor(rang * etale / n));
        c.rdv = off.slice(0, c.prio >= 6 ? 5 : c.prio >= 4 ? 4 : 3); // R1 : plus prioritaire = plus de retours
        c.k = 0; c.premier = null;
      });
    });
    /** R2 : le chapitre a-t-il un rendez-vous (éventuellement en retard) ce jour-là ? */
    function rdvDu(c, d) {
      if (c.k >= c.rdv.length) return false;
      return d >= (c.premier ? addJ(c.premier, c.rdv[c.k]) : c.debut);
    }
    /**
     * Ce que le chapitre peut recevoir ce jour-là : la suite de sa file ; quand elle est placée,
     * une séance de consolidation ([Consolidation · pratique-distribuee] : on revient sur ce qui est su,
     * en se testant), une seule par jour et par chapitre.
     */
    function choisir(pp, c, d) {
      var i = prochaine(pp, c, d);
      if (i >= 0) return { i: i };
      var resteCours = c.file.some(function (it) { return it.act.type !== 'temps_limite'; });
      if (resteCours || !c.rot.length || etatP(jours[d], pp.p.id).chaps[c.ch.id]) return null;
      var a = c.rot[c.irot % c.rot.length];
      var it = { act: a, phase: 'consolidation', cle: pp.p.id + '|' + a.id + '#c' + (c.irot + 1) };
      return peutPlacer(pp, c, d, it) ? { sup: it } : null;
    }
    function placer(pp, c, d, x) {
      var it;
      if (x.sup) { it = x.sup; c.irot++; } else { it = c.file.splice(x.i, 1)[0]; c.placesPhase[it.phase]++; }
      if (!c.premier) c.premier = d;
      if (rdvDu(c, d)) c.k++;
      ajouterSeance(pp, c, d, it, false);
      pp.recu += it.act.duree;
    }

    listeJours.forEach(function (d) {
      var j = jours[d];
      if (!j.budget) return;
      var actifs = P.filter(function (pp) { return d < pp.veille; });
      // R8 : l'examen le plus en retard sur sa part de temps passe en premier.
      function parRetard() { return actifs.slice().sort(function (a, b) { return retardPart(b, actifs) - retardPart(a, actifs); }); }
      // 0. R4 : en fin de période, un sujet en temps limité passe en premier (il lui faut un long créneau d'un seul tenant).
      parRetard().forEach(function (pp) {
        if (d < pp.coupure) return;
        pp.chs.some(function (c) {
          if (!c.file.some(function (it) { return it.act.type === 'temps_limite'; })) return false;
          var x = choisir(pp, c, d);
          if (!x || x.sup || c.file[x.i].act.type !== 'temps_limite') return false;
          placer(pp, c, d, x); return true; // un seul par jour et par examen
        });
      });
      // 1. Rendez-vous espacés du jour (R2), chapitres prioritaires d'abord (R1).
      parRetard().forEach(function (pp) {
        pp.chs.forEach(function (c) {
          if (!rdvDu(c, d) || etatP(j, pp.p.id).chaps[c.ch.id]) return;
          var x = choisir(pp, c, d);
          if (x) placer(pp, c, d, x);
        });
      });
      // 2. Le temps qui reste, séance par séance : on prend à chaque fois la meilleure candidate.
      for (;;) {
        var best = null;
        actifs.forEach(function (pp) {
          var q = etatP(j, pp.p.id), nbChap = Object.keys(q.chaps).length;
          var bonusPart = Math.round(200 * retardPart(pp, actifs));  // R8 : partage équitable selon l'urgence
          pp.chs.forEach(function (c) {
            var x = choisir(pp, c, d);
            if (!x) return;
            var s = c.prio * 10 + Math.min(c.file.length, 10) + bonusPart;
            // R10 : la consolidation passe toujours après le programme de tous les chapitres (de tous les examens),
            // et tourne entre les chapitres (les plus fragiles un peu plus souvent).
            if (x.sup) s = -1000 + c.prio * 3 - 10 * c.irot + bonusPart;
            if (q.chaps[c.ch.id]) s -= 15;                   // R3 : préférer un autre chapitre…
            else if (nbChap < MIN_CHAP_JOUR) s += 8;         // R3 : …pour avoir au moins 2 chapitres dans la journée
            else if (!c.premier && d < c.debut) s -= 25;     // R1 : sinon, un chapitre attend son tour pour commencer
            if (c.dernier === addJ(d, -1)) s -= 5;           // pratique distribuée : laisser respirer un chapitre vu la veille
            if (!best || s > best.s) best = { pp: pp, c: c, x: x, s: s };
          });
        });
        if (!best) break;
        placer(best.pp, best.c, d, best.x);
      }
    });

    /* ----- R7 [Retour · auto-evaluation] : ce qui n'a pas pu être placé ----- */
    var analyse = { plannings: {}, alerte: null };
    var dispoTotal = 0;
    listeJours.forEach(function (d) { dispoTotal += jours[d].budget; });
    var besoinTotal = 0;
    P.forEach(function (pp) {
      besoinTotal += pp.besoin;
      var nonCouverts = [];
      pp.chs.forEach(function (c) {
        var manque = Object.keys(c.besoinPhase).filter(function (ph) {
          return c.besoinPhase[ph] > 0 && !c.placesPhase[ph] && !c.faitsPhase[ph];
        });
        // pour le temps limité, on indique la plus petite durée d'un seul tenant qu'il faudrait
        var minTL = c.file.filter(function (it) { return it.act.type === 'temps_limite'; })
          .reduce(function (m, it) { return Math.min(m, it.act.duree); }, Infinity);
        if (manque.length) nonCouverts.push({ chapitre: c.ch.id, titre: c.ch.titre, phases: manque, minTL: isFinite(minTL) ? minTL : null });
      });
      var restant = 0; pp.chs.forEach(function (c) { c.file.forEach(function (it) { restant += it.act.duree; }); });
      analyse.plannings[pp.p.id] = {
        nonCouverts: nonCouverts, restant: restant, besoin: pp.besoin, veille: pp.veille,
        raisons: raisons(pp, gardees.concat(nouvelles), nonCouverts)
      };
    });
    // R8 : alerte si, tous examens confondus, le travail dépasse le temps disponible.
    if (P.length > 1 && besoinTotal > dispoTotal) analyse.alerte = { besoin: besoinTotal, dispo: dispoTotal };

    var seances = gardees.concat(nouvelles).sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 :
        (RANG_TYPE[a.type] - RANG_TYPE[b.type]) || ((a.ordre || 0) - (b.ordre || 0));
    });
    return { seances: seances, analyse: analyse };
  }

  /* ---------------- « Pourquoi ton planning ressemble à ça » ---------------- */
  /**
   * Liste des raisons, chacune avec le principe qui la justifie (textes : piliers.json > raisons).
   * Seules les raisons vraiment visibles dans le planning de l'élève sont gardées.
   */
  function raisons(pp, toutes, nonCouverts) {
    var s = toutes.filter(function (x) { return x.planning === pp.p.id; });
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
    if (multi * 2 >= nbJours && multi > 0) r.push({ cle: 'entrelacement', principe: 'entrelacement', v: { n: (compte[3] || 0) > (compte[2] || 0) ? 3 : 2 } });
    var tl = s.filter(function (x) { return x.type === 'temps_limite'; })[0];
    if (tl) r.push({ cle: 'progression', principe: 'difficulte-desirable', v: { chapitre: titre[tl.chapitre] } });
    if (s.some(function (x) { return x.type === 'cours'; })) r.push({ cle: 'rappel_actif', principe: 'rappel-actif', v: {} });
    if (s.some(function (x) { return x.type !== 'cours'; })) r.push({ cle: 'erreur', principe: 'erreur', v: {} });
    r.push({ cle: 'seances', principe: 'concentration-pauses', v: {} });
    if (s.some(function (x) { return x.veille; })) r.push({ cle: 'veille', principe: 'sommeil', v: {} });
    if (nonCouverts.length) r.push({ cle: 'manque_temps', principe: 'auto-evaluation', v: {} });
    return r;
  }

  window.PE_PLAN = {
    planifier: planifier, activitesChapitre: activitesChapitre, fileChapitre: fileChapitre, priorite: priorite,
    addJ: addJ, ecart: ecart, dateLocale: dateLocale, budgetJour: budgetJour, jourSemaine: jourSemaine, remplir: remplir,
    PAUSE: PAUSE
  };
})();
