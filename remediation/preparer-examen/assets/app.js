/* =====================================================================
   Préparer un examen – application élève (version 1)
   ---------------------------------------------------------------------
   - Aucune donnée personnelle : pas de nom, pas de compte. Tout est
     enregistré dans le navigateur (localStorage) ; l'élève peut exporter
     ou importer un fichier pour changer d'appareil.
   - Données : data/config.json (examens, disciplines, OneNote),
     data/piliers.json (textes des piliers), data/methodes.json (mode
     planning), data/activites-pc.json (banque de physique-chimie).
   - Calcul du planning : assets/planificateur.js (règles commentées).
   - Pour tester à une autre date : index.html?aujourdhui=2027-01-10
   ===================================================================== */
(function () {
  'use strict';

  var PL = window.PE_PLAN, PI = window.PE_PILIERS, esc = PI.esc;
  var CLE = 'pe_etat_v1';
  var VERSION_EXPORT = 1;

  /* ---------------- Textes de l'interface ---------------- */
  var NIVEAUX = ['Je ne sais pas encore', 'Je sais en partie', 'Je sais bien'];
  var BESOINS = [
    { id: 'cours', nom: 'Revoir le cours' },
    { id: 'exercices', nom: 'Refaire les exercices de classe' },
    { id: 'temps_limite', nom: 'M\'entraîner en temps limité' }
  ];
  var TYPES = {
    cours: { nom: 'Cours', ico: '📘' },
    exercices: { nom: 'Exercices', ico: '✏️' },
    temps_limite: { nom: 'Temps limité', ico: '⏱️' },
    blanche: { nom: 'Épreuve blanche', ico: '📝' }
  };
  var EVALS = [
    { id: 'reussi', nom: 'Réussi', ico: '✓' },
    { id: 'partiel', nom: 'Partiel', ico: '≈' },
    { id: 'difficile', nom: 'Difficile', ico: '✗' }
  ];
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var ORDRE_SEMAINE = [1, 2, 3, 4, 5, 6, 0];
  var SEMAINE_DEFAUT = [120, 60, 60, 90, 60, 60, 120]; // dimanche → samedi, en minutes
  var CLE_BROUILLON = 'pe_brouillon_v1'; // formulaire en cours : gardé si l'élève quitte la page (les 4 piliers, par exemple)
  var VUES = [
    { id: 'aujourdhui', nom: 'Aujourd\'hui' },
    { id: 'calendrier', nom: 'Calendrier' },
    { id: 'pourquoi', nom: 'Pourquoi ?' },
    { id: 'reglages', nom: 'Mes examens' }
  ];

  /* ---------------- État ---------------- */
  var E = {
    app: null, config: null, piliers: null, methodes: null, banques: {},
    etat: null, auj: null, vue: null, message: null, brouillon: null,
    ouverts: {}, fermes: {}, jourVu: null, moisVu: null, editJour: null, decks: {}, chrono: null,
    sidx: {}, cat: {}, impression: false
  };

  function etatVide() {
    return {
      version: 1, plannings: [],
      dispo: { semaine: SEMAINE_DEFAUT.slice(), jours: {} },
      seances: [], suivi: {}, difficiles: {}, analyse: null, calcule: null
    };
  }
  function lireEtat() {
    try {
      var e = JSON.parse(localStorage.getItem(CLE));
      if (e && e.version === 1 && Array.isArray(e.plannings)) {
        // aucun examen enregistré et anciens temps par défaut jamais modifiés : on passe aux nouveaux
        if (!e.plannings.length && String(e.dispo.semaine) === '60,45,45,60,45,45,90') e.dispo.semaine = SEMAINE_DEFAUT.slice();
        return e;
      }
    } catch (err) { /* fichier abîmé : on repart de zéro */ }
    return etatVide();
  }
  function sauver() { localStorage.setItem(CLE, JSON.stringify(E.etat)); }

  /** Le formulaire en cours est enregistré à chaque réponse. ouvert = l'élève était sur le formulaire. */
  function garderBrouillon() {
    if (!E.brouillon) { localStorage.removeItem(CLE_BROUILLON); return; }
    localStorage.setItem(CLE_BROUILLON, JSON.stringify({ brouillon: E.brouillon, ouvert: E.vue === 'assistant' }));
  }
  /** Rend true si l'élève avait quitté la page au milieu du formulaire. */
  function reprendreBrouillon() {
    var x = null;
    try { x = JSON.parse(localStorage.getItem(CLE_BROUILLON)); } catch (err) { /* abîmé : on l'ignore */ }
    if (!x || !x.brouillon || !Array.isArray(x.brouillon.chapitres)) return false;
    if (x.brouillon.id && !planning(x.brouillon.id)) return false; // examen supprimé entre-temps
    E.brouillon = x.brouillon;
    return !!x.ouvert;
  }

  /* ---------------- Outils ---------------- */
  function getJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' introuvable');
      return r.json();
    });
  }
  function fmtDate(d, court) {
    return new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', court ?
      { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' } :
      { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  }
  function fmtMin(m) {
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60), r = m % 60;
    return h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : '');
  }
  function discipline(id) { return E.config.disciplines.filter(function (d) { return d.id === id; })[0]; }
  function planning(pid) { return E.etat.plannings.filter(function (p) { return p.id === pid; })[0]; }
  var TOUS_CHAPITRES = { id: '*', titre: 'Tous les chapitres de l\'examen', libre: true }; // épreuve blanche
  function chapitre(p, cid) { return cid === '*' ? TOUS_CHAPITRES : p.chapitres.filter(function (c) { return c.id === cid; })[0]; }
  function code(ch) { return ch.libre ? '' : ch.id.replace(/^([CP])0?(\d+)/, '$1$2').replace('C6', 'C6-C7'); }
  function nomChap(ch) { return (code(ch) ? code(ch) + ' · ' : '') + ch.titre; }
  function nomPlanning(p) { return p.examen_nom + ' – ' + p.discipline_nom; }
  function suivi(s) { return E.etat.suivi[s.id] || {}; }
  function annoncer(texte, type) { E.message = { texte: texte, type: type || 'ok' }; }
  function compteRebours(d) {
    var n = PL.ecart(E.auj, d);
    return n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain' : 'Dans ' + n + ' jours';
  }

  /** Activité d'une séance (catalogue construit par examen). */
  function activite(s) {
    var p = planning(s.planning); if (!p) return null;
    if (!E.cat[p.id]) {
      var m = {};
      p.chapitres.forEach(function (ch) {
        PL.activitesChapitre(p, ch, E.banques[p.discipline], E.methodes).forEach(function (a) { m[a.id] = a; });
      });
      m.blanche = {
        id: 'blanche', cle: 'blanche', type: 'blanche', mode: 'blanche', titre: 'Épreuve blanche complète',
        consigne: 'Fais le sujet complet fourni par ton professeur, seul et à la maison, dans les conditions de l\'épreuve : ' + fmtMin(p.duree_blanche || 210) +
          ' d\'affilée, sur copie, sans cours, téléphone dans une autre pièce. Tu n\'as pas encore le sujet ? Demande-le avant ce jour. Corrige-toi ensuite avec le corrigé et note les chapitres à retravailler.',
        autoevaluation: 'Réussi : la plupart des points. Partiel : environ la moitié des points. Difficile : moins de la moitié des points.',
        principes: ['une-seule-tache', 'difficulte-desirable', 'erreur']
      };
      E.cat[p.id] = m;
    }
    var a = E.cat[p.id][s.activite] || null;
    if (a && a.type === 'exercices') return exercicesDeSeance(a, s, E.cat[p.id]);
    return a && s.extrait ? enVersionCourte(a, s) : a;
  }
  /** Séance d'exercices de classe : un ou plusieurs exercices du même chapitre, avec le temps conseillé (4 min par question). */
  function exercicesDeSeance(a, s, cat) {
    var liste = (s.exercices || [a.id]).map(function (id) { return cat[id]; }).filter(Boolean), temps = E.piliers.contexte.temps_exercice;
    if (a.mode !== 'complet') return Object.assign({}, a, { temps_note: temps });
    var x = { liste: liste, temps_note: temps, consigne: a.consigne };
    if (liste.length > 1) {
      x.titre = liste.map(function (e) { return e.titre; }).join(' + ');
      x.consigne = a.consigne.replace(/^Refais .*?\([^)]*sentrainer\)/i, 'Refais ces ' + liste.length + ' exercices l\'un après l\'autre,');
    }
    return Object.assign({}, a, x);
  }
  /** Les exercices de la séance : document, temps conseillé, capacité, questions. */
  function htmlExercices(liste) {
    return liste.map(function (e) {
      var r = e.ressource || {};
      return '<div class="exo"><p class="ress">📄 <b>' + esc(r.document || '') + '</b> – ' + esc(r.exercice || e.titre) +
        (r.source_bac ? ' <span class="muted">(' + esc(r.source_bac) + ')</span>' : '') + ' · <b>environ ' + fmtMin(e.duree) + '</b></p>' +
        (e.capacite ? '<p class="petit"><b>Capacité travaillée :</b> ' + esc(e.capacite) + '</p>' : '') +
        (e.questions && e.questions.length ? '<ul class="questions">' + e.questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>' : '') +
        (e.remarque ? '<p class="muted petit">⚠ ' + esc(e.remarque) + '</p>' : '') + '</div>';
    }).join('') + '<p class="muted petit">' + esc(E.config.documents_pc) + '</p>' +
      (liste.some(function (e) { return /sentrainer/i.test((e.ressource || {}).document || ''); }) ? '<p class="muted petit">' + esc(E.config.corriges_pc) + '</p>' : '');
  }
  /** Sujet de bac raccourci (temps compté, ou premier sujet placé tôt dans une journée courte) : mêmes conditions, premières questions seulement. */
  function enVersionCourte(a, s) {
    var pc = a.mode === 'complet';
    return Object.assign({}, a, {
      titre: a.titre + ' (version courte)', duree_chrono: s.extrait,
      consigne: (s.phase === 'consolidation' ? 'Ta journée est trop courte pour le sujet entier : tu n\'en fais que le début. ' : 'Tu ne fais que le début du sujet, pour que la séance tienne dans ta journée. ') + (pc ? 'Ouvre le sujet sur Labolycée (bouton « Sujet »).' : 'Prends un sujet type examen sur ce chapitre (annale, devoir, sujet de ton manuel).') +
        ' Lance un chrono de ' + s.extrait + ' minutes et traite les questions dans l\'ordre, sur copie, sans cours, téléphone dans une autre pièce. Au signal, pose ton stylo et corrige-toi pendant ' + (s.duree - s.extrait) +
        ' minutes, seulement sur les questions traitées. Si tu as du temps un autre jour, termine le sujet.'
    });
  }
  function principesDe(a) { return (a && a.principes) || []; }
  function piliersDe(a) {
    var vu = {};
    principesDe(a).forEach(function (q) { var x = E.piliers.parPrincipe[q]; if (x) vu[x.pilier.id] = 1; });
    return Object.keys(vu);
  }

  /** Charge les banques d'activités des disciplines en mode « complet » utilisées. */
  function chargerBanques(ids) {
    return Promise.all(ids.filter(function (id, i) { return ids.indexOf(id) === i; }).map(function (id) {
      var d = discipline(id);
      if (!d || d.mode !== 'complet' || E.banques[id]) return null;
      return getJSON(d.banque).then(function (b) { E.banques[id] = b; });
    }));
  }

  /* ---------------- Recalcul ---------------- */
  function recalculer() {
    E.cat = {};
    var r = PL.planifier({
      plannings: E.etat.plannings, dispo: E.etat.dispo, seances: E.etat.seances, suivi: E.etat.suivi,
      difficiles: E.etat.difficiles, aujourdhui: E.auj, banques: E.banques, methodes: E.methodes
    });
    E.etat.seances = r.seances; E.etat.analyse = r.analyse; E.etat.calcule = E.auj;
    sauver();
  }

  /* =====================================================================
     Affichage
     ===================================================================== */
  function render() {
    var garde = document.activeElement && document.activeElement.id;
    E.sidx = {};
    var v = E.vue;
    if (!E.etat.plannings.length && v !== 'assistant') v = E.vue = 'assistant';
    var h = '';
    if (!localStorage.getItem(PI.CLE_VU)) {
      h += '<section class="card premier"><b>Première fois ici ?</b> Découvre en quelques minutes pourquoi ton planning est construit ainsi : les 4 piliers de l\'apprentissage.' +
        '<div class="actions"><a class="btn" href="comment-ca-marche.html">Découvrir</a> <button class="btn ghost" type="button" data-act="passer-intro">Passer</button></div></section>';
    }
    if (E.etat.plannings.length) {
      h += '<nav class="onglets" aria-label="Vues du planning">' + VUES.map(function (x) {
        return '<a href="#' + x.id + '"' + (x.id === v || (v === 'assistant' && x.id === 'reglages') ? ' aria-current="page"' : '') + '>' + esc(x.nom) + '</a>';
      }).join('') + '</nav>';
    }
    h += '<div id="pe-statut" role="status" aria-live="polite">' +
      (E.message ? '<div class="card fb ' + (E.message.type === 'ko' ? 'ko' : 'ok') + '">' + esc(E.message.texte) + '</div>' : '') + '</div>';
    h += ({ aujourdhui: vueAujourdhui, calendrier: vueCalendrier, pourquoi: vuePourquoi, reglages: vueReglages, assistant: vueAssistant }[v] || vueAujourdhui)();
    E.app.innerHTML = h;
    garderBrouillon();
    if (garde && document.getElementById(garde)) document.getElementById(garde).focus();
    majChrono();
  }

  /* ---------------- Séance ---------------- */
  function idSeance(s) { var n = Object.keys(E.sidx).length; E.sidx[n] = s; return n; }

  function htmlSeance(s, ouvertParDefaut) {
    var a = activite(s), p = planning(s.planning), ch = chapitre(p, s.chapitre);
    if (!a || !ch) return '';
    var n = idSeance(s), su = suivi(s), t = TYPES[a.type];
    var ouvert = ouvertParDefaut ? !E.fermes[s.id] : !!E.ouverts[s.id];
    var h = '<article class="seance card' + (su.fait ? ' fait' : '') + '" data-sid="' + n + '">' +
      '<div class="s-tete"><span class="s-type t-' + a.type + '"><span aria-hidden="true">' + t.ico + '</span> ' + esc(t.nom) + '</span>' +
      '<span class="s-duree">' + fmtMin(s.duree) + '</span>' +
      (E.etat.plannings.length > 1 ? '<span class="s-exam">' + esc(p.discipline_nom) + '</span>' : '') + '</div>' +
      '<p class="s-chap">' + esc(nomChap(ch)) + '</p>' +
      '<h3>' + (su.fait ? '<span class="coche" aria-hidden="true">✓ </span>' : '') + esc(a.titre) + '</h3>' +
      '<div class="etqs">' + principesDe(a).map(function (q) { return PI.etiquette(E.piliers, q); }).join('') + '</div>' +
      '<button type="button" class="lien s-ouvrir" data-act="ouvrir" data-sid="' + n + '" aria-expanded="' + ouvert + '">' +
      (ouvert ? 'Masquer la consigne' : 'Voir la consigne') + '</button>';
    if (ouvert) h += '<div class="s-corps">' + corpsSeance(s, a, p, ch, n) + '</div>';
    h += htmlSuivi(s, a, n) + '</article>';
    return h;
  }

  function corpsSeance(s, a, p, ch, n) {
    var h = '<p class="consigne">' + esc(a.consigne) + '</p>';
    if (a.temps_note) h += '<p class="consigne">⏱️ <b>Note toujours ton temps.</b> ' + esc(a.temps_note) + '</p>';
    if (a.liste) return h + htmlExercices(a.liste) + htmlChrono(s, a, n);
    var r = a.ressource || {};
    if (a.mode === 'planning') {
      h += '<p class="ress">📂 <b>Tes ressources :</b> ' + esc(a.ressources_eleve || E.methodes.ressources_vides) + '</p>';
    } else if (r.type === 'labolycee') {
      h += '<p class="ress"><a class="btn" href="' + esc(r.url) + '" target="_blank" rel="noopener">Sujet sur Labolycée ↗</a></p>' +
        '<p class="muted petit">' + esc(r.source) + ' · ' + esc(String(r.bareme).replace('.', ',')) + ' points · chrono ' + fmtMin(a.duree_chrono) + ' + ' + fmtMin(s.duree - a.duree_chrono) + ' d\'autocorrection</p>';
    } else if (r.type === 'flashcards') {
      h += htmlDeck(s, a, p, n);
    } else if (r.document) {
      h += '<p class="ress">📄 <b>' + esc(r.document) + '</b>' + (r.exercice ? ' – ' + esc(r.exercice) : '') +
        (r.source_bac ? ' <span class="muted">(' + esc(r.source_bac) + ')</span>' : '') + '</p>' +
        '<p class="muted petit">' + esc(E.config.documents_pc) + '</p>';
    }
    if (a.capacite) h += '<p class="petit"><b>Capacité travaillée :</b> ' + esc(a.capacite) + '</p>';
    if (a.points_cles && a.points_cles.length) {
      h += '<details class="rep"><summary>Afficher les points clés (seulement après avoir écrit)</summary><ul>' +
        a.points_cles.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><p class="muted petit">Tiré de ' + esc(r.document || '') + '.</p></details>';
    }
    if (a.questions && a.questions.length && typeof a.questions[0] === 'object') {
      h += '<ol class="questions">' + a.questions.map(function (q) { return '<li>' + esc(q.q) + '</li>'; }).join('') + '</ol>' +
        '<details class="rep"><summary>Afficher les réponses (après avoir répondu)</summary><ol class="questions">' +
        a.questions.map(function (q) { return '<li><b>' + esc(q.q) + '</b><br>' + esc(q.r) + (q.source ? ' <span class="muted petit">(' + esc(q.source) + ')</span>' : '') + '</li>'; }).join('') +
        '</ol></details>';
    } else if (a.questions && a.questions.length) {
      h += '<p class="petit"><b>Questions de l\'exercice :</b></p><ul class="questions">' +
        a.questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>';
    }
    if (a.remarque) h += '<p class="muted petit">⚠ ' + esc(a.remarque) + '</p>';

    h += htmlChrono(s, a, n);
    if (a.depot_onenote && p.discipline === 'pc') h += htmlDepot(s, a, ch);
    return h;
  }

  /* ----- Minuteur avec pause intégrée [Attention · concentration-pauses] ----- */
  function dureeTravail(s, a) { return (a.duree_chrono || s.duree) * 60000; }
  function htmlChrono(s, a, n) {
    var c = E.chrono && E.chrono.sid === s.id ? E.chrono : null;
    var lib = !c ? 'Démarrer' : c.actif ? 'Mettre en pause' : 'Reprendre';
    return '<div class="chrono">' +
      '<p class="attention-rappel"><span aria-hidden="true">🎯</span> ' + esc(E.piliers.contexte.rappel_attention) + '</p>' +
      '<div class="chrono-ligne"><span class="chrono-aff" id="chrono-' + n + '">' + mmss(c ? c.reste : dureeTravail(s, a)) + '</span>' +
      '<span class="chrono-phase" id="chrono-ph-' + n + '">' + (c && c.phase === 'pause' ? 'Pause' : 'Travail') + '</span>' +
      '<button type="button" class="btn" data-act="chrono" data-sid="' + n + '">' + lib + '</button>' +
      (c ? '<button type="button" class="btn ghost" data-act="chrono-raz" data-sid="' + n + '">Arrêter</button>' : '') + '</div></div>';
  }
  function mmss(ms) { var t = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }
  function majChrono() {
    var c = E.chrono; if (!c) return;
    var n = Object.keys(E.sidx).filter(function (k) { return E.sidx[k].id === c.sid; })[0];
    if (n == null) return;
    var el = document.getElementById('chrono-' + n), ph = document.getElementById('chrono-ph-' + n);
    if (el) el.textContent = mmss(c.reste);
    if (ph) ph.textContent = c.phase === 'pause' ? 'Pause' : 'Travail';
  }
  function bip() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)(), o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.value = 0.15;
      o.start(); o.stop(ctx.currentTime + 0.4);
    } catch (e) { /* pas de son : tant pis */ }
    if (navigator.vibrate) navigator.vibrate(300);
  }
  setInterval(function () {
    var c = E.chrono; if (!c || !c.actif) return;
    c.reste = c.fin - Date.now();
    if (c.reste <= 0) {
      bip();
      if (c.phase === 'travail') {
        c.phase = 'pause'; c.reste = PL.PAUSE * 60000; c.fin = Date.now() + c.reste;
        annoncer(PL.remplir(E.piliers.contexte.pause, { minutes: PL.PAUSE }));
        render(); return;
      }
      E.chrono = null; annoncer('Pause terminée. Passe à la séance suivante, ou arrête-toi là pour aujourd\'hui.');
      render(); return;
    }
    majChrono();
  }, 1000);

  /* ----- Flashcards [Engagement · rappel-actif] ----- */
  function cartesDe(p, ch) {
    var b = E.banques[p.discipline]; if (!b) return [];
    var c = b.chapitres.filter(function (x) { return x.id === ch.id; })[0];
    return (c && c.flashcards && c.flashcards.cartes) || [];
  }
  function htmlDeck(s, a, p, n) {
    var cartes = cartesDe(p, chapitre(p, s.chapitre)), dk = E.decks[s.id];
    var h = '<p class="ress">🃏 <b>' + cartes.length + ' flashcards</b> <span class="muted">(' + esc(a.ressource.document) + ')</span></p>';
    if (!dk) return h + '<button type="button" class="btn" data-act="deck" data-sid="' + n + '">Lancer les flashcards</button>';
    if (!dk.reste.length) return h + '<div class="deck fini"><p><b>Paquet terminé.</b> ' + dk.premierCoup + ' cartes sues du premier coup sur ' + cartes.length + '.</p>' +
      '<button type="button" class="btn ghost" data-act="deck" data-sid="' + n + '">Recommencer</button></div>';
    var c = cartes[dk.reste[0]];
    return h + '<div class="deck" aria-live="polite"><p class="muted petit">Carte ' + (cartes.length - dk.reste.length + 1) + ' · reste ' + dk.reste.length + '</p>' +
      '<p class="recto">' + esc(c.q) + '</p>' +
      (dk.montre ? '<p class="verso">' + esc(c.r) + '</p><div class="actions">' +
        '<button type="button" class="btn" data-act="deck-su" data-sid="' + n + '">Je savais</button>' +
        '<button type="button" class="btn ghost" data-act="deck-revoir" data-sid="' + n + '">À revoir</button></div>' :
        '<p class="muted petit">Réponds à voix haute avant de retourner la carte.</p><button type="button" class="btn" data-act="deck-voir" data-sid="' + n + '">Retourner la carte</button>') +
      '</div>';
  }

  /* ----- Dépôt OneNote ----- */
  function nomPage(s, a, ch) {
    return PL.remplir(E.config.onenote.nommage_page, { // nom court : 17/12 C5 Acidité totale d'un vin
      date: E.auj.slice(8) + '/' + E.auj.slice(5, 7), chapitre: code(ch) || ch.titre,
      activite: a.titre.replace(/^Labolycée chronométré : /, '').replace(/ \(version courte\)$/, '')
    });
  }
  function htmlDepot(s, a, ch) {
    var o = E.config.onenote;
    return '<div class="depot"><p>' + esc(PL.remplir(E.piliers.contexte.depot, { section: o.section_depot, nom_page: nomPage(s, a, ch) })) + '</p>' +
      '<a class="btn ghost" href="' + esc(o.lien) + '" target="_blank" rel="noopener">Déposer dans OneNote ↗</a> ' +
      '<button type="button" class="btn ghost" data-act="copier" data-texte="' + esc(nomPage(s, a, ch)) + '">Copier le nom de la page</button></div>';
  }

  /* ----- Case « fait » + auto-évaluation [Retour · auto-evaluation] ----- */
  function htmlSuivi(s, a, n) {
    var su = suivi(s);
    var h = '<div class="suivi"><label class="case"><input type="checkbox" data-act="fait" data-sid="' + n + '"' + (su.fait ? ' checked' : '') + '> C\'est fait</label>';
    if (su.fait) {
      h += '<fieldset class="eval"><legend>Comment ça s\'est passé ?</legend><div class="eval-choix">' + EVALS.map(function (x) {
        return '<label class="ev ev-' + x.id + '"><input type="radio" name="ev' + n + '" value="' + x.id + '" data-act="eval" data-sid="' + n + '"' + (su.eval === x.id ? ' checked' : '') + '>' +
          '<span aria-hidden="true">' + x.ico + '</span> ' + x.nom + '</label>';
      }).join('') + '</div><p class="muted petit">' + esc(a.autoevaluation) + '</p></fieldset>';
    }
    return h + '</div>';
  }

  /* ---------------- Vue « Aujourd'hui » ---------------- */
  function vueAujourdhui() {
    var h = '<section class="rebours">' + E.etat.plannings.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (p) {
      var n = PL.ecart(E.auj, p.date);
      return '<div class="card cr"><span class="cr-j">' + (n >= 0 ? 'J-' + n : 'Passé') + '</span><span><b>' + esc(nomPlanning(p)) + '</b><br>' +
        '<span class="muted">' + esc(fmtDate(p.date)) + ' · ' + esc(n >= 0 ? compteRebours(p.date) : 'examen passé') + '</span></span></div>';
    }).join('') + '</section>';
    h += alertes();
    var retard = E.etat.seances.filter(function (s) { return s.date < E.auj && !suivi(s).fait; }).length;
    if (retard) h += '<div class="card note">' + retard + ' séance' + (retard > 1 ? 's' : '') + ' des jours précédents ' + (retard > 1 ? 'ne sont pas faites' : 'n\'est pas faite') +
      '. <button type="button" class="btn ghost" data-act="recalculer">Les replacer dans mon planning</button></div>';
    E.etat.plannings.forEach(function (p) {
      if (PL.addJ(p.date, -1) === E.auj) h += '<div class="card veille">🌙 <b>' + esc(nomPlanning(p)) + '</b> – ' + esc(E.piliers.contexte.veille) + '</div>';
      if (p.date === E.auj) h += '<div class="card veille">🎓 <b>' + esc(nomPlanning(p)) + '</b> : c\'est aujourd\'hui. Pas de révision : bonne épreuve !</div>';
    });
    var du = E.etat.seances.filter(function (s) { return s.date === E.auj; });
    var budget = PL.budgetJour(E.etat.dispo, E.auj);
    h += '<h1 class="titre-jour">Aujourd\'hui <span class="muted">· ' + esc(fmtDate(E.auj)) + '</span></h1>';
    if (!du.length) {
      var suiv = E.etat.seances.filter(function (s) { return s.date > E.auj; })[0];
      h += '<div class="card"><p>' + (budget ? 'Rien de prévu aujourd\'hui.' : 'Jour sans révision : profites-en pour te reposer.') + '</p>' +
        (suiv ? '<p class="muted">Prochaine séance : ' + esc(fmtDate(suiv.date)) + '.</p>' : '') + '</div>';
      return h;
    }
    var total = du.reduce(function (t, s) { return t + s.duree; }, 0) + PL.PAUSE * (du.length - 1);
    h += '<p class="muted">' + du.length + ' séance' + (du.length > 1 ? 's' : '') + ' · ' + fmtMin(total) + ' pauses comprises' + (du.some(function (s) { return s.type === 'blanche'; }) ? '' : ' (tu as prévu ' + fmtMin(budget) + ')') + '</p>';
    h += du.map(function (s, i) {
      return (i ? '<div class="pause-sep"><span aria-hidden="true">☕</span> Pause ' + PL.PAUSE + ' min : lève-toi, bouge, sans écran</div>' : '') + htmlSeance(s, true);
    }).join('');
    return h;
  }

  function alertes() {
    var h = '', an = E.etat.analyse; if (!an) return '';
    if (an.alerte) {
      h += '<div class="card fb ko"><b class="t">Ton temps ne suffit pas pour tous tes examens.</b>Ils demandent environ ' + fmtMin(an.alerte.besoin) +
        ' de travail, et tu as prévu ' + fmtMin(an.alerte.dispo) + ' d\'ici là. L\'outil a partagé ton temps selon l\'urgence de chaque examen. ' +
        'Pour tout couvrir, ajoute du temps dans « Mes examens » ou retire des chapitres déjà bien sus.</div>';
    }
    E.etat.plannings.forEach(function (p) {
      var a = an.plannings[p.id];
      if (a && a.nonCouverts.length) {
        h += '<div class="card fb ko"><b class="t">' + esc(nomPlanning(p)) + ' : il n\'y a pas assez de temps pour tous tes chapitres.</b>' +
          'Ajoute du temps dans « Mes examens ». <a href="#pourquoi">Voir les chapitres concernés</a></div>';
      } else if (a && a.arbitrages && a.arbitrages.length) {
        h += '<div class="card note">⏳ <b>' + esc(nomPlanning(p)) + '</b> : tous tes chapitres sont travaillés, mais ton temps est compté. L\'outil a fait des choix. <a href="#pourquoi">Voir lesquels</a></div>';
      }
    });
    return h;
  }

  /* ---------------- Vue « Calendrier » : un mois à la fois, une semaine par ligne ---------------- */
  function lundiDe(d) { return PL.addJ(d, -((PL.jourSemaine(d) + 6) % 7)); }
  function moisPlus(m, n) { // m = « 2026-12 »
    var t = +m.slice(0, 4) * 12 + (+m.slice(5)) - 1 + n;
    return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0');
  }
  function nomMois(m) {
    var t = new Date(m + '-01T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  /** Premier et dernier jour du calendrier : de la première séance (ou aujourd'hui) au dernier examen. */
  function bornesCalendrier() {
    var debut = E.etat.seances.reduce(function (m, s) { return s.date < m ? s.date : m; }, E.auj);
    var fin = E.etat.plannings.reduce(function (m, p) { return p.date > m ? p.date : m; }, E.auj);
    return { debut: debut, fin: fin };
  }
  function seancesDu(d) { return E.etat.seances.filter(function (s) { return s.date === d; }); }
  function totalMin(ss) { return ss.reduce(function (t, s) { return t + s.duree; }, 0); }

  function vueCalendrier() {
    var b = bornesCalendrier();
    if (!E.jourVu || E.jourVu < b.debut || E.jourVu > b.fin) { E.jourVu = E.auj; E.moisVu = null; }
    if (!E.moisVu) E.moisVu = E.jourVu.slice(0, 7);
    var h = E.impression ? '' : '<div class="barre"><h1>Mon calendrier</h1><div class="actions">' +
      '<button type="button" class="btn ghost" data-act="imprimer">Imprimer</button>' +
      '<button type="button" class="btn ghost" data-act="ics">Ajouter à mon agenda (.ics)</button></div></div>' + alertes();
    if (E.impression) { // sur papier : tous les mois, avec le titre des séances
      for (var m = b.debut.slice(0, 7); m <= b.fin.slice(0, 7); m = moisPlus(m, 1)) {
        h += '<section class="cal-mois"><h2>' + 'Mes révisions – ' + esc(nomMois(m)) + '</h2>' + grilleMois(m, b) + '</section>';
      }
      return h;
    }
    var prec = E.moisVu > b.debut.slice(0, 7), suiv = E.moisVu < b.fin.slice(0, 7);
    h += '<section class="card cal-mois"><div class="m-nav">' +
      '<button type="button" class="btn ghost" id="mois-prec" data-act="mois" data-n="-1" aria-label="Mois précédent"' + (prec ? '' : ' aria-disabled="true"') + '>◀</button>' +
      '<h2 aria-live="polite">' + esc(nomMois(E.moisVu)) + '</h2>' +
      '<button type="button" class="btn ghost" id="mois-suiv" data-act="mois" data-n="1" aria-label="Mois suivant"' + (suiv ? '' : ' aria-disabled="true"') + '>▶</button></div>' +
      grilleMois(E.moisVu, b) +
      '<p class="m-legende petit">' + Object.keys(TYPES).map(function (t) {
        return '<span class="m-s t-' + t + '"><span aria-hidden="true">' + TYPES[t].ico + '</span> ' + esc(TYPES[t].nom) + '</span>';
      }).join(' ') + ' <span class="muted">Clique sur un jour pour voir le détail.</span></p></section>';
    return h + detailJour(E.jourVu) + progression();
  }

  /** Grille d'un mois, du lundi au dimanche. Les jours voisins complètent la première et la dernière semaine. */
  function grilleMois(m, b) {
    var h = '<div class="m-grille"><div class="m-noms" aria-hidden="true">' + ORDRE_SEMAINE.map(function (j) {
      return '<span>' + JOURS[j].slice(0, 3) + '<i>' + JOURS[j].slice(3) + '</i></span>';
    }).join('') + '</div>';
    var dernier = PL.addJ(moisPlus(m, 1) + '-01', -1);
    for (var l = lundiDe(m + '-01'); l <= dernier; l = PL.addJ(l, 7)) {
      if (E.impression && (PL.addJ(l, 6) < b.debut || l > b.fin)) continue; // papier : pas de semaine vide
      h += '<div class="m-sem">';
      for (var i = 0; i < 7; i++) h += caseJour(PL.addJ(l, i), m, b);
      h += '</div>';
    }
    return h + '</div>';
  }

  function caseJour(d, m, b) {
    var num = '<span class="m-num">' + (+d.slice(8)) + '</span>', hors = d.slice(0, 7) !== m;
    if (d < b.debut || d > b.fin || (hors && E.impression)) return '<div class="m-jour vide' + (hors ? ' hors' : '') + '">' + num + '</div>';
    var ss = seancesDu(d), faites = ss.filter(function (s) { return suivi(s).fait; }).length;
    var exams = E.etat.plannings.filter(function (p) { return p.date === d; });
    var veille = E.etat.plannings.some(function (p) { return PL.addJ(p.date, -1) === d; });
    var repos = !ss.length && !exams.length && d >= E.auj && !PL.budgetJour(E.etat.dispo, d);
    var lu = fmtDate(d) + (d === E.auj ? ', aujourd\'hui' : '') + ' : ' + (exams.length ? 'examen, ' + exams.map(nomPlanning).join(', ') :
      ss.length ? ss.length + ' séance' + (ss.length > 1 ? 's' : '') + ', ' + fmtMin(totalMin(ss)) + (faites ? ', ' + faites + ' faite' + (faites > 1 ? 's' : '') : '') :
        repos ? 'sans révision' : 'rien de prévu') + (veille ? ', veille d\'examen' : '');
    return '<button type="button" id="cal-' + d + '" class="m-jour' + (hors ? ' hors' : '') + (d === E.auj ? ' auj' : '') + (d < E.auj ? ' passe' : '') + (exams.length ? ' examen' : '') +
      '" data-act="jour" data-jour="' + d + '" aria-pressed="' + (d === E.jourVu) + '" aria-label="' + esc(lu) + '">' +
      '<span class="m-haut">' + num + (veille ? '<span class="m-veille">🌙</span>' : '') + (ss.length ? '<span class="m-duree">' + fmtMin(totalMin(ss)) + '</span>' : '') + '</span>' +
      exams.map(function (p) { return '<span class="m-ex">🎓 <span>' + esc(p.examen_nom) + '</span></span>'; }).join('') +
      ss.map(function (s) {
        var a = activite(s), ch = chapitre(planning(s.planning), s.chapitre); if (!a || !ch) return '';
        return '<span class="m-s t-' + a.type + (suivi(s).fait ? ' fait' : '') + '"><span class="m-ico">' + (suivi(s).fait ? '✓' : TYPES[a.type].ico) + '</span> ' +
          esc(code(ch) || (a.type === 'blanche' ? 'Épreuve blanche' : ch.titre)) + (E.impression ? ' – ' + esc(a.titre) : '') + '</span>';
      }).join('') + (repos ? '<span class="m-repos">repos</span>' : '') + '</button>';
  }

  /** Détail du jour choisi, sous la grille. */
  function detailJour(d) {
    var ss = seancesDu(d), budget = PL.budgetJour(E.etat.dispo, d);
    var exams = E.etat.plannings.filter(function (p) { return p.date === d; });
    var titre = fmtDate(d);
    var h = '<section class="j-detail" aria-live="polite"><div class="j-tete"><h2 id="jour-vu">' + esc(titre.charAt(0).toUpperCase() + titre.slice(1)) + (d === E.auj ? ' <span class="muted">· aujourd\'hui</span>' : '') + '</h2>' +
      (d >= E.auj && !exams.length && !ss.some(function (s) { return s.type === 'blanche'; }) ? '<button type="button" class="lien j-edit" data-act="edit-jour" data-jour="' + d + '">' + fmtMin(budget) + ' dispo · modifier</button>' : '') + '</div>';
    if (E.editJour === d) {
      h += '<form class="j-form card" data-form="jour" data-jour="' + d + '"><label for="min-' + d + '">Minutes disponibles le ' + esc(titre) + ' (0 = jour sans révision)</label>' +
        '<input id="min-' + d + '" type="number" min="0" max="600" step="5" value="' + budget + '"> <button class="btn" type="submit">Enregistrer</button> ' +
        '<button class="btn ghost" type="button" data-act="annuler-jour">Annuler</button></form>';
    }
    exams.forEach(function (p) { h += '<p class="j-exam">🎓 <b>' + esc(nomPlanning(p)) + '</b></p>'; });
    E.etat.plannings.forEach(function (p) {
      if (PL.addJ(p.date, -1) === d) h += '<p class="j-veille">🌙 Veille de « ' + esc(p.examen_nom) + ' » : rappel léger, coucher tôt.</p>';
    });
    if (!ss.length && !exams.length) h += '<p class="muted">' + (d < E.auj || budget ? 'Rien de prévu ce jour-là.' : 'Jour sans révision.') + '</p>';
    return h + ss.map(function (s) { return htmlSeance(s, false); }).join('') + '</section>';
  }

  /** Change de mois et choisit un jour utile : aujourd'hui, sinon le premier jour avec une séance. */
  function changerMois(n) {
    var b = bornesCalendrier(), m = moisPlus(E.moisVu, n);
    if (m < b.debut.slice(0, 7) || m > b.fin.slice(0, 7)) return;
    var js = E.etat.seances.map(function (s) { return s.date; }).filter(function (d) { return d.slice(0, 7) === m; }).sort();
    E.moisVu = m; E.editJour = null;
    E.jourVu = E.auj.slice(0, 7) === m ? E.auj : js[0] || (b.fin.slice(0, 7) === m ? b.fin : m + '-01');
    render();
  }

  /** Jauges d'avancement par chapitre (séances faites / prévues, dernière auto-évaluation). */
  function progression() {
    return '<section class="card prog"><h2>Ma progression</h2>' + E.etat.plannings.map(function (p) {
      return (E.etat.plannings.length > 1 ? '<h3>' + esc(nomPlanning(p)) + '</h3>' : '') + p.chapitres.map(function (ch) {
        var ss = E.etat.seances.filter(function (s) { return s.planning === p.id && s.chapitre === ch.id; });
        var f = ss.filter(function (s) { return suivi(s).fait; });
        var der = f.filter(function (s) { return suivi(s).eval; }).pop();
        var ev = der && EVALS.filter(function (x) { return x.id === suivi(der).eval; })[0];
        var id = 'g-' + p.id + '-' + ch.id;
        return '<div class="jauge"><label for="' + id + '">' + esc(nomChap(ch)) + '</label>' +
          '<progress id="' + id + '" max="' + Math.max(1, ss.length) + '" value="' + f.length + '"></progress>' +
          '<span class="petit">' + f.length + '/' + ss.length + ' séances' + (ev ? ' · dernière : ' + ev.ico + ' ' + ev.nom.toLowerCase() : '') + '</span></div>';
      }).join('');
    }).join('') + '</section>';
  }

  /* ---------------- Vue « Pourquoi ? » ---------------- */
  function vuePourquoi() {
    var c = E.piliers.contexte, an = E.etat.analyse || { plannings: {} };
    var h = '<h1>' + esc(c.titre_pourquoi) + '</h1>';
    E.etat.plannings.forEach(function (p) {
      var a = an.plannings[p.id]; if (!a) return;
      h += '<section class="card pq"><h2>' + esc(nomPlanning(p)) + '</h2>';
      if (a.nonCouverts.length) {
        h += '<div class="fb ko"><b class="t">Les chapitres qui ne rentrent pas, même en version courte</b><ul>' + a.nonCouverts.map(function (x) {
          return '<li>' + esc(nomChap(chapitre(p, x.chapitre) || { titre: x.titre, libre: true })) + '</li>';
        }).join('') + '</ul><p class="petit">Pour les travailler : ajoute du temps (calendrier ou « Mes examens »).</p></div>';
      }
      h += htmlArbitrages(p, a);
      E.piliers.piliers.forEach(function (pil) {
        var rs = a.raisons.filter(function (r) { return E.piliers.parPrincipe[r.principe] && E.piliers.parPrincipe[r.principe].pilier.id === pil.id; });
        if (!rs.length) return;
        h += '<div class="pq-pilier" style="' + PI.couleurs(pil) + '"><h3><span aria-hidden="true">' + esc(pil.icone) + '</span> ' + esc(pil.nom) + '</h3><ul>' +
          rs.map(function (r) { return '<li><p>' + esc(PL.remplir(E.piliers.raisons[r.cle], r.v)) + '</p>' + PI.etiquette(E.piliers, r.principe) + '</li>'; }).join('') + '</ul></div>';
      });
      h += bilan(p) + '</section>';
    });
    return h + '<p><a class="btn ghost" href="comment-ca-marche.html?retour=index.html%23pourquoi">Comprendre les 4 piliers</a></p>';
  }

  /** R7 : les choix faits par l'outil quand le temps ne suffit pas, chapitre par chapitre (regroupés s'ils sont identiques). */
  function htmlArbitrages(p, a) {
    var h = '';
    if (a.arbitrages && a.arbitrages.length) {
      var groupes = {}, ordre = [];
      a.arbitrages.forEach(function (x) {
        var t = [];
        if (x.rappelSeul) t.push('seulement un rappel de 10 minutes la veille');
        if (x.extrait) t.push('un sujet de bac en version courte (' + x.extrait + ' min de chrono, les premières questions)' +
          (x.jourMin ? ' : pour un sujet entier, il te faut un jour avec au moins ' + fmtMin(x.jourMin) : ''));
        if (x.tl) t.push(x.tl[0] ? x.tl[0] + ' sujet' + (x.tl[0] > 1 ? 's' : '') + ' de bac au lieu de ' + x.tl[1] : 'pas de sujet de bac');
        if (x.ex) t.push(x.ex[0] ? x.ex[0] + ' séance' + (x.ex[0] > 1 ? 's' : '') + ' d\'exercices de classe au lieu de ' + x.ex[1] : 'pas d\'exercice de classe : tu passes directement au sujet de bac');
        if (x.cours) t.push(x.cours[0] ? x.cours[0] + ' séance' + (x.cours[0] > 1 ? 's' : '') + ' de cours au lieu de ' + x.cours[1] : 'pas de séance de cours : revois ton cours en corrigeant le sujet');
        var k = t.join(' ; ');
        if (!groupes[k]) { groupes[k] = []; ordre.push(k); }
        var ch = chapitre(p, x.chapitre) || { titre: x.chapitre, libre: true };
        groupes[k].push(code(ch) || ch.titre);
      });
      h += '<div class="card note"><b>Les choix que l\'outil a dû faire</b><p>' + esc(E.piliers.raisons.manque_temps) + '</p><ul>' + ordre.map(function (k) {
        return '<li><b>' + groupes[k].map(esc).join(', ') + '</b> : ' + esc(k) + '.</li>';
      }).join('') + '</ul><p class="petit">Pour en faire plus : ajoute du temps (calendrier ou « Mes examens »).</p></div>';
    }
    if (a.ruptures && a.themes) {
      h += '<div class="card note"><b>Alternance physique / chimie</b><p>Tu as choisi ' + (a.themes.Physique || 0) + ' chapitre(s) de physique et ' + (a.themes.Chimie || 0) + ' de chimie. ' +
        'L\'alternance n\'a pas pu être respectée ' + a.ruptures + ' fois : l\'outil a préféré travailler tous tes chapitres plutôt que de répéter toujours les mêmes.</p></div>';
    }
    return h;
  }

  /** Bilan visuel : part du temps de révision consacrée à chaque pilier. */
  function bilan(p) {
    var c = E.piliers.contexte, min = {}, tot = 0, parJour = {};
    E.etat.seances.forEach(function (s) {
      if (s.planning !== p.id) return;
      var pil = piliersDe(activite(s)); if (!pil.length) return;
      pil.forEach(function (x) { min[x] = (min[x] || 0) + s.duree / pil.length; });
      tot += s.duree;
      parJour[s.date] = (parJour[s.date] || 0) + 1;
    });
    // les pauses entre deux séances comptent pour l'attention (principe concentration-pauses)
    Object.keys(parJour).forEach(function (d) {
      var pause = PL.PAUSE * (parJour[d] - 1);
      min.attention = (min.attention || 0) + pause; tot += pause;
    });
    if (!tot) return '';
    var lignes = E.piliers.piliers.map(function (pil) {
      var m = min[pil.id] || 0, pc = Math.round(100 * m / tot);
      return { pil: pil, m: m, pc: pc };
    });
    return '<div class="bilan"><h3>' + esc(c.titre_bilan) + '</h3>' +
      '<div class="barre-piliers" aria-hidden="true">' + lignes.map(function (l) {
        return l.pc ? '<span style="width:' + l.pc + '%;' + PI.couleurs(l.pil) + '" title="' + esc(l.pil.nom) + '">' + esc(l.pil.icone) + '</span>' : '';
      }).join('') + '</div>' +
      '<table class="t-bilan"><caption class="sr">Temps par pilier</caption><tbody>' + lignes.map(function (l) {
        return '<tr style="' + PI.couleurs(l.pil) + '"><th scope="row"><span aria-hidden="true">' + esc(l.pil.icone) + '</span> ' + esc(l.pil.nom) + '</th>' +
          '<td>' + fmtMin(Math.round(l.m)) + '</td><td><b>' + l.pc + ' %</b></td></tr>';
      }).join('') + '</tbody></table><p class="muted petit">' + esc(c.aide_bilan) + '</p></div>';
  }

  /* ---------------- Vue « Mes examens » (réglages, temps, sauvegarde) ---------------- */
  function vueReglages() {
    var h = '<h1>Mes examens</h1>';
    h += E.etat.plannings.map(function (p) {
      return '<div class="card exam"><div><b>' + esc(nomPlanning(p)) + '</b><br><span class="muted">' + esc(fmtDate(p.date)) + ' · ' +
        p.chapitres.length + ' chapitre' + (p.chapitres.length > 1 ? 's' : '') + '<br>' +
        (p.date_blanche ? 'Épreuve blanche : ' + esc(fmtDate(p.date_blanche)) : 'Épreuve blanche : pas encore de date (clique sur « Modifier »)') + '</span></div><div class="actions">' +
        '<button type="button" class="btn ghost" data-act="modifier" data-pid="' + esc(p.id) + '">Modifier</button>' +
        '<button type="button" class="btn ghost" data-act="supprimer" data-pid="' + esc(p.id) + '">Supprimer</button></div></div>';
    }).join('');
    h += '<p><button type="button" class="btn" data-act="nouveau">+ Ajouter un examen</button></p>';
    h += '<form class="card" data-form="semaine"><h2>Mon temps disponible</h2>' + champsSemaine(E.etat.dispo.semaine) +
      '<p class="muted petit">Valable pour tous tes examens. Pour un jour précis (sortie, jour sans révision…), modifie-le dans le calendrier.</p>' +
      '<button class="btn" type="submit">Enregistrer et recalculer</button></form>';
    h += '<section class="card"><h2>Sauvegarde</h2><p class="muted">Tout reste sur cet appareil, dans ce navigateur : aucun nom, aucun compte, rien n\'est envoyé. ' +
      'Pour changer d\'appareil, exporte ton fichier puis importe-le sur l\'autre.</p><div class="actions">' +
      '<button type="button" class="btn ghost" data-act="exporter">Exporter (.json)</button>' +
      '<label class="btn ghost" for="import">Importer un fichier</label><input id="import" type="file" accept=".json,application/json" data-act="importer" class="sr">' +
      '<button type="button" class="btn ghost" data-act="imprimer">Imprimer</button>' +
      '<button type="button" class="btn ghost" data-act="ics">Agenda (.ics)</button>' +
      '<button type="button" class="btn ghost danger" data-act="effacer">Tout effacer</button></div></section>';
    return h;
  }

  function champsSemaine(semaine) {
    return '<div class="semaine-grille">' + ORDRE_SEMAINE.map(function (j) {
      return '<label><span class="nj">' + JOURS[j] + '</span><input type="number" min="0" max="600" step="5" name="j' + j + '" value="' + semaine[j] + '"><span class="petit muted">min</span></label>';
    }).join('') + '</div>';
  }

  /* ---------------- Assistant : créer ou modifier un examen ---------------- */
  function nouveauBrouillon() {
    return { id: null, examen: '', date: '', date_blanche: '', discipline: '', chapitres: [], semaine: E.etat.dispo.semaine.slice() };
  }
  /** Dernier jour possible pour l'épreuve blanche : l'avant-veille de l'épreuve (la veille reste légère). */
  function maxBlanche(b) { return b.date ? PL.addJ(b.date, -2) : ''; }
  function blancheObligatoire(b) { return !!b.date && maxBlanche(b) >= E.auj; }

  function vueAssistant() {
    var b = E.brouillon || (E.brouillon = nouveauBrouillon());
    var d = discipline(b.discipline), demain = PL.addJ(E.auj, 1);
    var h = '<form class="assistant" data-form="assistant" novalidate><h1>' + (b.id ? 'Modifier mon examen' : 'Construire mon planning') + '</h1>';
    if (!E.etat.plannings.length) h += '<p class="muted">Réponds honnêtement : le planning s\'appuie sur ce que tu dis de toi. Tu pourras tout modifier ensuite.</p>';
    h += '<div id="erreurs" role="alert"></div>';

    h += '<fieldset class="card"><legend>1. Ton examen</legend>' +
      '<label for="f-examen">Examen</label><select id="f-examen" data-champ="examen" required><option value="">– choisis –</option>' +
      E.config.examens.map(function (x) { return '<option value="' + esc(x.id) + '"' + (b.examen === x.id ? ' selected' : '') + '>' + esc(x.nom) + '</option>'; }).join('') + '</select>' +
      '<label for="f-date">Date de l\'épreuve</label><input id="f-date" type="date" data-champ="date" min="' + demain + '" value="' + esc(b.date) + '" required>' +
      '<label for="f-blanche">Date de ton épreuve blanche complète' + (d && d.duree_epreuve ? ' (' + fmtMin(d.duree_epreuve) + ')' : '') + '</label>' +
      '<input id="f-blanche" type="date" data-champ="date_blanche" min="' + E.auj + '" max="' + maxBlanche(b) + '" value="' + esc(b.date_blanche || '') + '" aria-describedby="aide-blanche" required>' +
      '<p class="muted petit" id="aide-blanche">À faire seul, à la maison, avant le jour de l\'épreuve. Le sujet te sera fourni. Choisis un jour où tu as ' + (d && d.duree_epreuve ? fmtMin(d.duree_epreuve) : '3 h 30') +
      ' d\'affilée, par exemple un samedi ou un dimanche, une à deux semaines avant l\'épreuve.</p>' +
      '<label for="f-disc">Discipline</label><select id="f-disc" data-champ="discipline" required><option value="">– choisis –</option>' +
      E.config.disciplines.map(function (x) { return '<option value="' + esc(x.id) + '"' + (b.discipline === x.id ? ' selected' : '') + '>' + esc(x.nom) + '</option>'; }).join('') + '</select>' +

      (d && d.mode === 'planning' ? '<p class="muted petit">Pour cette discipline, l\'outil organise tes séances et te donne des méthodes. C\'est toi qui indiques tes ressources (cours, fiches, annales…).</p>' : '') +
      '</fieldset>';

    if (d) {
      h += '<fieldset class="card"><legend>2. Tes chapitres</legend>';
      var banque = d.mode === 'complet' ? E.banques[d.id] : null;
      if (d.mode === 'complet' && !banque) h += '<p class="muted">Chargement des chapitres…</p>';
      if (banque) {
        var themes = {};
        banque.chapitres.forEach(function (c) { (themes[c.theme] = themes[c.theme] || []).push(c); });
        Object.keys(themes).forEach(function (t) {
          h += '<p class="theme-t">' + esc(t) + '</p><div class="liste-chap">' + themes[t].map(function (c) {
            var pris = b.chapitres.some(function (x) { return x.id === c.id; });
            return '<label class="chk"><input type="checkbox" data-act="chap" value="' + esc(c.id) + '"' + (pris ? ' checked' : '') + '> ' + esc(nomChap(c)) + '</label>';
          }).join('') + '</div>';
        });
      }
      h += '<label for="f-libre">' + (banque ? 'Un chapitre qui n\'est pas dans la liste ?' : 'Ajoute tes chapitres un par un') + '</label>' +
        '<div class="ligne"><input id="f-libre" maxlength="80" placeholder="Nom du chapitre"><button type="button" class="btn ghost" data-act="ajout-libre">Ajouter</button></div>' +
        '</fieldset>';
    }

    if (b.chapitres.length) {
      h += '<fieldset class="card"><legend>3. Où en es-tu ?</legend><p class="muted petit">Pour chaque chapitre : 1 = je ne sais pas encore, 3 = je sais bien.</p>';
      h += b.chapitres.map(function (c, i) {
        var nn = 'c' + i;
        function niveau(champ, titre) {
          return '<div class="niv" role="radiogroup" aria-label="' + esc(titre + ' – ' + c.titre) + '"><span class="niv-t">' + titre + '</span>' + [1, 2, 3].map(function (v) {
            return '<label class="nv"><input type="radio" name="' + nn + champ + '" value="' + v + '" data-act="niveau" data-i="' + i + '" data-champ="' + champ + '"' + (c[champ] === v ? ' checked' : '') + '>' +
              '<span><b>' + v + '</b> ' + NIVEAUX[v - 1] + '</span></label>';
          }).join('') + '</div>';
        }
        return '<div class="chap-detail" id="cd-' + i + '"><div class="cd-tete"><b>' + esc(nomChap(c)) + '</b>' +
          '<button type="button" class="lien" data-act="retirer" data-i="' + i + '">Retirer</button></div>' +
          niveau('conn', 'Mes connaissances (le cours)') + niveau('sf', 'Mes savoir-faire (les exercices)') +
          '<div class="besoins"><span class="niv-t">J\'ai besoin de :</span>' + BESOINS.map(function (x) {
            return '<label class="chk"><input type="checkbox" data-act="besoin" data-i="' + i + '" value="' + x.id + '"' + (c.besoins.indexOf(x.id) >= 0 ? ' checked' : '') + '> ' + esc(x.nom) + '</label>';
          }).join('') + '</div>' +
          (sansExercices(b, c) ? '<p class="muted petit">Pas de feuille « S\'entraîner » pour ce chapitre : tu travailleras sur des sujets de bac en temps limité.</p>' : '') +
          (c.libre ? '<label for="res-' + i + '">Mes ressources <span class="muted">(facultatif : cours, fiche, manuel p. 120, annale…)</span></label>' +
            '<input id="res-' + i + '" data-act="ressources" data-i="' + i + '" maxlength="200" value="' + esc(c.ressources || '') + '">' : '') +
          '</div>';
      }).join('') + '</fieldset>';
    }

    h += '<fieldset class="card"><legend>' + (b.chapitres.length ? '4' : '3') + '. Ton temps disponible</legend><p class="muted petit">Minutes de révision possibles chaque jour, pour tous tes examens. 0 = jour sans révision. Tu pourras changer un jour précis dans le calendrier.</p>' +
      champsSemaine(b.semaine || E.etat.dispo.semaine) + '</fieldset>';
    h += '<div class="actions"><button class="btn" type="submit">' + (b.id ? 'Enregistrer et recalculer' : 'Construire mon planning') + '</button>' +
      (E.etat.plannings.length ? '<button type="button" class="btn ghost" data-act="annuler">Annuler</button>' : '') + '</div></form>';
    return h;
  }

  /** Chapitre de la banque qui n'a aucun exercice de classe (pas de fichier SENTRAINER). */
  function sansExercices(b, c) {
    var banque = !c.libre && E.banques[b.discipline];
    return !!banque && !banque.activites.some(function (a) { return a.chapitre === c.id && a.type === 'exercices'; });
  }

  function validerBrouillon(b) {
    var err = [], d = discipline(b.discipline);
    if (!b.examen) err.push('Choisis ton examen.');
    if (!b.date) err.push('Indique la date de l\'épreuve.');
    else if (b.date <= E.auj) err.push('La date de l\'épreuve est passée ou c\'est aujourd\'hui : choisis une date à partir de demain.');
    if (b.date > E.auj) {
      var p = b.id && planning(b.id), passee = p && p.date_blanche === b.date_blanche && b.date_blanche < E.auj; // déjà passée : on n'y touche pas
      if (!b.date_blanche) { if (blancheObligatoire(b)) err.push('Choisis la date de ton épreuve blanche complète, avant le jour de l\'épreuve.'); }
      else if (b.date_blanche > maxBlanche(b)) err.push('L\'épreuve blanche doit avoir lieu au moins deux jours avant l\'épreuve : la veille, on se repose.');
      else if (b.date_blanche < E.auj && !passee) err.push('La date de l\'épreuve blanche est déjà passée : choisis une date à partir d\'aujourd\'hui.');
    }
    if (!d) err.push('Choisis la discipline.');
    if (!b.chapitres.length) err.push('Ajoute au moins un chapitre.');
    b.chapitres.forEach(function (c) {
      if (!c.conn || !c.sf) err.push('« ' + c.titre + ' » : indique ton niveau en connaissances et en savoir-faire.');
    });
    return err;
  }

  function enregistrerBrouillon() {
    var b = E.brouillon, d = discipline(b.discipline), ex = E.config.examens.filter(function (x) { return x.id === b.examen; })[0];
    var p = {
      id: b.id || 'p' + Date.now().toString(36), examen: b.examen, examen_nom: ex.nom, date: b.date,
      date_blanche: b.date_blanche || null, duree_blanche: d.duree_epreuve || 210,
      discipline: d.id, discipline_nom: d.nom, cree: b.cree || E.auj,
      chapitres: b.chapitres.map(function (c) {
        return { id: c.id, titre: c.titre, libre: !!c.libre, conn: c.conn, sf: c.sf, besoins: c.besoins.slice(), ressources: (c.ressources || '').trim() };
      })
    };
    var i = E.etat.plannings.map(function (x) { return x.id; }).indexOf(p.id);
    if (i >= 0) E.etat.plannings[i] = p; else E.etat.plannings.push(p);
    if (i >= 0) { // chapitres retirés : on oublie leurs séances à venir
      E.etat.seances = E.etat.seances.filter(function (s) { return s.planning !== p.id || chapitre(p, s.chapitre); });
    }
    E.brouillon = null;
    return chargerBanques([p.discipline]).then(function () {
      recalculer();
      annoncer(i >= 0 ? 'Ton planning est recalculé.' : 'Ton planning est prêt ! Commence par la première séance d\'aujourd\'hui.');
      aller('aujourdhui');
    });
  }

  function lireSemaine(form) {
    var s = [];
    ORDRE_SEMAINE.forEach(function (j) {
      var v = parseInt(form.querySelector('[name="j' + j + '"]').value, 10);
      s[j] = isNaN(v) ? 0 : Math.max(0, Math.min(600, Math.round(v / 5) * 5));
    });
    return s;
  }

  /* =====================================================================
     Exports : JSON (sauvegarde + suivi enseignante en v2), .ics, impression
     ===================================================================== */
  function telecharger(nom, contenu, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([contenu], { type: type }));
    a.download = nom; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /** Format d'export (documenté dans le README, section « Version 2 »). */
  function exporter() {
    var synthese = E.etat.plannings.map(function (p) {
      var ss = E.etat.seances.filter(function (s) { return s.planning === p.id; });
      return {
        examen: p.examen, examen_nom: p.examen_nom, discipline: p.discipline, discipline_nom: p.discipline_nom, date_examen: p.date, date_epreuve_blanche: p.date_blanche || null,
        minutes_prevues: ss.reduce(function (t, s) { return t + s.duree; }, 0),
        minutes_faites: ss.filter(function (s) { return suivi(s).fait; }).reduce(function (t, s) { return t + s.duree; }, 0),
        chapitres: p.chapitres.map(function (ch) {
          var sc = ss.filter(function (s) { return s.chapitre === ch.id; }), ev = { reussi: 0, partiel: 0, difficile: 0 };
          sc.forEach(function (s) { var e = suivi(s).eval; if (e) ev[e]++; });
          return {
            id: ch.id, titre: ch.titre, libre: ch.libre, niveau_connaissances: ch.conn, niveau_savoir_faire: ch.sf, besoins: ch.besoins,
            seances_prevues: sc.length, seances_faites: sc.filter(function (s) { return suivi(s).fait; }).length, evaluations: ev
          };
        })
      };
    });
    var donnees = JSON.parse(JSON.stringify(E.etat)); delete donnees.analyse;
    var doc = { format: 'preparer-examen', version: VERSION_EXPORT, exporte_le: new Date().toISOString(), aujourdhui: E.auj, synthese: synthese, donnees: donnees };
    telecharger('preparer-examen-' + E.auj + '.json', JSON.stringify(doc, null, 2), 'application/json');
  }

  function importer(fichier) {
    var lecteur = new FileReader();
    lecteur.onload = function () {
      var doc;
      try { doc = JSON.parse(lecteur.result); } catch (e) { doc = null; }
      if (!doc || doc.format !== 'preparer-examen' || !doc.donnees || !Array.isArray(doc.donnees.plannings)) {
        annoncer('Ce fichier n\'est pas une sauvegarde de « Préparer un examen ».', 'ko'); render(); return;
      }
      if (E.etat.plannings.length && !confirm('Remplacer ton planning actuel par celui du fichier ? Le planning actuel sera perdu.')) return;
      E.etat = Object.assign(etatVide(), doc.donnees);
      chargerBanques(E.etat.plannings.map(function (p) { return p.discipline; })).then(function () {
        recalculer(); annoncer('Planning importé.'); aller('aujourdhui');
      });
    };
    lecteur.readAsText(fichier);
  }

  /** Agenda : un événement « journée entière » par jour de révision. */
  function exporterIcs() {
    function txt(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
    function plier(l) { var r = [], i = 0; while (l.length - i > 73) { r.push((i ? ' ' : '') + l.slice(i, i + 73)); i += 73; } r.push((i ? ' ' : '') + l.slice(i)); return r.join('\r\n'); }
    var parJour = {};
    E.etat.seances.forEach(function (s) { if (s.date >= E.auj) (parJour[s.date] = parJour[s.date] || []).push(s); });
    var stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    var l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OutilsEleves//Preparer un examen//FR', 'CALSCALE:GREGORIAN'];
    Object.keys(parJour).sort().forEach(function (d) {
      var ss = parJour[d], tot = ss.reduce(function (t, s) { return t + s.duree; }, 0) + PL.PAUSE * (ss.length - 1);
      var desc = ss.map(function (s) { var a = activite(s), ch = chapitre(planning(s.planning), s.chapitre); return '• ' + (ch ? nomChap(ch) : '') + ' : ' + (a ? a.titre : '') + ' (' + s.duree + ' min)'; }).join('\n');
      l.push('BEGIN:VEVENT', 'UID:' + d + '-revisions@preparer-examen', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + PL.addJ(d, 1).replace(/-/g, ''),
        plier('SUMMARY:' + txt('Révisions – ' + fmtMin(tot))), plier('DESCRIPTION:' + txt(desc)), 'TRANSP:TRANSPARENT', 'END:VEVENT');
    });
    E.etat.plannings.forEach(function (p) {
      l.push('BEGIN:VEVENT', 'UID:' + p.id + '-examen@preparer-examen', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + p.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + PL.addJ(p.date, 1).replace(/-/g, ''),
        plier('SUMMARY:' + txt('Examen : ' + nomPlanning(p))), 'END:VEVENT');
    });
    l.push('END:VCALENDAR');
    telecharger('revisions.ics', l.join('\r\n') + '\r\n', 'text/calendar');
  }

  function imprimer() {
    E.vue = 'calendrier'; E.impression = true; render();
    setTimeout(function () { window.print(); E.impression = false; render(); }, 50);
  }

  /* =====================================================================
     Événements (délégation sur #app)
     ===================================================================== */
  function aller(v) { E.vue = v; if (location.hash !== '#' + v) location.hash = v; else render(); window.scrollTo(0, 0); }

  function surClic(ev) {
    var el = ev.target.closest('[data-act]'); if (!el || !E.app.contains(el)) return;
    var act = el.dataset.act, s = E.sidx[el.dataset.sid];
    if (el.tagName === 'INPUT' && el.type !== 'button') return; // géré par surChangement
    switch (act) {
      case 'passer-intro': localStorage.setItem(PI.CLE_VU, '1'); render(); break;
      case 'ouvrir':
        if (s) { var ouvert = el.getAttribute('aria-expanded') === 'true'; if (E.vue === 'aujourdhui') E.fermes[s.id] = ouvert; else E.ouverts[s.id] = !ouvert; render(); }
        break;
      case 'chrono':
        if (!E.chrono || E.chrono.sid !== s.id) {
          E.chrono = { sid: s.id, phase: 'travail', reste: dureeTravail(s, activite(s)), actif: true };
          E.chrono.fin = Date.now() + E.chrono.reste; E.message = null;
        } else if (E.chrono.actif) { E.chrono.actif = false; E.chrono.reste = E.chrono.fin - Date.now(); }
        else { E.chrono.actif = true; E.chrono.fin = Date.now() + E.chrono.reste; }
        render(); break;
      case 'chrono-raz': E.chrono = null; render(); break;
      case 'deck': {
        var n = cartesDe(planning(s.planning), chapitre(planning(s.planning), s.chapitre)).length;
        E.decks[s.id] = { reste: Array.from({ length: n }, function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; }), montre: false, premierCoup: 0, vus: {} };
        render(); break;
      }
      case 'deck-voir': E.decks[s.id].montre = true; render(); break;
      case 'deck-su': case 'deck-revoir': {
        var dk = E.decks[s.id], c = dk.reste.shift();
        if (act === 'deck-su') { if (!dk.vus[c]) dk.premierCoup++; } else { dk.vus[c] = 1; dk.reste.push(c); } // [Retour · erreur] la carte ratée revient en fin de paquet
        dk.vus[c] = 1; dk.montre = false; render(); break;
      }
      case 'copier':
        if (navigator.clipboard) navigator.clipboard.writeText(el.dataset.texte).then(function () { annoncer('Nom de la page copié.'); render(); });
        break;
      case 'recalculer': recalculer(); annoncer('Les séances non faites sont replacées dans les jours qui viennent.'); render(); break;
      case 'jour':
        E.jourVu = el.dataset.jour; E.editJour = null; render();
        document.getElementById('jour-vu').scrollIntoView({ block: 'nearest' }); break;
      case 'mois': changerMois(+el.dataset.n); break;
      case 'edit-jour': E.editJour = el.dataset.jour; render(); var inp = document.getElementById('min-' + el.dataset.jour); if (inp) inp.focus(); break;
      case 'annuler-jour': E.editJour = null; render(); break;
      case 'imprimer': imprimer(); break;
      case 'ics': exporterIcs(); break;
      case 'exporter': exporter(); break;
      case 'effacer':
        if (confirm('Effacer tous tes examens, ton planning et ton suivi sur cet appareil ? C\'est définitif (sauf si tu as exporté un fichier).')) {
          E.etat = etatVide(); sauver(); E.brouillon = null; annoncer('Tout est effacé.'); aller('assistant');
        }
        break;
      case 'nouveau': E.brouillon = nouveauBrouillon(); aller('assistant'); break;
      case 'modifier': {
        var p = planning(el.dataset.pid);
        E.brouillon = JSON.parse(JSON.stringify({ id: p.id, examen: p.examen, date: p.date, date_blanche: p.date_blanche || '',
          discipline: discipline(p.discipline) ? p.discipline : '', cree: p.cree, chapitres: p.chapitres, semaine: E.etat.dispo.semaine }));
        chargerBanques([p.discipline]).then(function () { aller('assistant'); });
        break;
      }
      case 'supprimer': {
        var q = planning(el.dataset.pid);
        if (!confirm('Supprimer « ' + nomPlanning(q) + ' » et son suivi ? C\'est définitif.')) return;
        E.etat.plannings = E.etat.plannings.filter(function (x) { return x.id !== q.id; });
        E.etat.seances = E.etat.seances.filter(function (x) { return x.planning !== q.id; });
        Object.keys(E.etat.suivi).forEach(function (k) { if (k.indexOf(q.id + '|') === 0) delete E.etat.suivi[k]; });
        Object.keys(E.etat.difficiles).forEach(function (k) { if (k.indexOf(q.id + '|') === 0) delete E.etat.difficiles[k]; });
        recalculer(); annoncer('Examen supprimé.'); render(); break;
      }
      case 'annuler': E.brouillon = null; aller('aujourdhui'); break;
      case 'ajout-libre': {
        var champ = document.getElementById('f-libre'), t = champ.value.trim();
        if (!t) { champ.focus(); return; }
        var b = E.brouillon, num = 1;
        while (b.chapitres.some(function (c) { return c.id === 'L' + num; })) num++;
        b.chapitres.push({ id: 'L' + num, titre: t, libre: true, conn: null, sf: null, besoins: [], ressources: '' });
        render(); document.getElementById('f-libre').focus(); break;
      }
      case 'retirer': E.brouillon.chapitres.splice(+el.dataset.i, 1); render(); break;
    }
  }

  function surChangement(ev) {
    var el = ev.target, b = E.brouillon, s = E.sidx[el.dataset.sid];
    var f = el.closest('form[data-form="assistant"]');
    if (f && b && /^j\d$/.test(el.name)) { b.semaine = lireSemaine(f); garderBrouillon(); return; }
    changer(el, b, s);
    if (b && E.brouillon) garderBrouillon();
  }
  function changer(el, b, s) {
    if (el.dataset.champ && !el.dataset.act && b) {
      b[el.dataset.champ] = el.value;
      if (el.dataset.champ === 'discipline') {
        b.chapitres = [];
        var d = discipline(el.value);
        if (d && d.mode === 'complet') chargerBanques([d.id]).then(render);
        render();
      } else if (el.dataset.champ === 'date') {
        document.getElementById('f-blanche').max = maxBlanche(b);
        document.getElementById('erreurs').innerHTML = el.value && el.value <= E.auj ? '<div class="card fb ko">La date de l\'épreuve doit être à partir de demain.</div>' : '';
      }
      return;
    }
    switch (el.dataset.act) {
      case 'chap': {
        var c = E.banques[b.discipline].chapitres.filter(function (x) { return x.id === el.value; })[0];
        if (el.checked) b.chapitres.push({ id: c.id, titre: c.titre, libre: false, conn: null, sf: null, besoins: [], ressources: '' });
        else b.chapitres = b.chapitres.filter(function (x) { return x.id !== c.id; });
        render(); break;
      }
      case 'niveau': b.chapitres[+el.dataset.i][el.dataset.champ] = +el.value; break;
      case 'besoin': {
        var bs = b.chapitres[+el.dataset.i].besoins;
        if (el.checked) { if (bs.indexOf(el.value) < 0) bs.push(el.value); } else bs.splice(bs.indexOf(el.value), 1);
        break;
      }
      case 'ressources': b.chapitres[+el.dataset.i].ressources = el.value; break;
      case 'fait': {
        var su = E.etat.suivi[s.id] = E.etat.suivi[s.id] || {};
        su.fait = el.checked; su.le = E.auj;
        if (!el.checked) { retirerDifficile(s, su); delete su.eval; }
        sauver(); render(); break;
      }
      case 'eval': evaluer(s, el.value); break;
      case 'importer': if (el.files[0]) importer(el.files[0]); break;
    }
  }

  /** R9 [Retour · erreur] : « difficile » rapproche la prochaine révision du chapitre et recalcule. */
  function evaluer(s, v) {
    var su = E.etat.suivi[s.id], p = planning(s.planning), ch = chapitre(p, s.chapitre);
    var avant = su.eval; su.eval = v;
    if (avant === 'difficile' && v !== 'difficile') retirerDifficile(s, su);
    if (v === 'difficile' && avant !== 'difficile' && s.chapitre !== '*') {
      var k = p.id + '|' + ch.id;
      (E.etat.difficiles[k] = E.etat.difficiles[k] || []).push(E.auj);
      su.difficileLe = E.auj;
      recalculer();
      var proch = E.etat.seances.filter(function (x) { return x.planning === p.id && x.chapitre === ch.id && x.date > E.auj; })[0];
      annoncer(PL.remplir(E.piliers.contexte.difficile, { chapitre: nomChap(ch), date: proch ? fmtDate(proch.date) : 'dès que possible' }));
    } else sauver();
    render();
    var st = document.getElementById('pe-statut'); if (v === 'difficile' && st) st.scrollIntoView({ block: 'nearest' });
  }
  function retirerDifficile(s, su) {
    if (!su.difficileLe) return;
    var l = E.etat.difficiles[s.planning + '|' + s.chapitre] || [], i = l.indexOf(su.difficileLe);
    if (i >= 0) l.splice(i, 1);
    delete su.difficileLe;
  }

  function surEnvoi(ev) {
    var f = ev.target.closest('form[data-form]'); if (!f) return;
    ev.preventDefault();
    if (f.dataset.form === 'assistant') {
      E.brouillon.semaine = lireSemaine(f);
      var err = validerBrouillon(E.brouillon);
      if (err.length) {
        var z = document.getElementById('erreurs');
        z.innerHTML = '<div class="card fb ko"><b class="t">Il manque quelque chose :</b><ul>' + err.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
        z.scrollIntoView({ block: 'start' }); return;
      }
      E.etat.dispo.semaine = E.brouillon.semaine;
      sauver(); enregistrerBrouillon();
    } else if (f.dataset.form === 'semaine') {
      E.etat.dispo.semaine = lireSemaine(f); recalculer(); annoncer('Temps disponible enregistré, planning recalculé.'); render();
    } else if (f.dataset.form === 'jour') {
      var d = f.dataset.jour, v = parseInt(f.querySelector('input').value, 10);
      E.etat.dispo.jours[d] = isNaN(v) ? 0 : Math.max(0, Math.min(600, Math.round(v / 5) * 5));
      E.editJour = null; recalculer();
      annoncer(v === 0 ? fmtDate(d) + ' : jour sans révision. Planning recalculé.' : fmtDate(d) + ' : ' + fmtMin(E.etat.dispo.jours[d]) + ' disponibles. Planning recalculé.');
      render();
    }
  }

  /* =====================================================================
     Démarrage
     ===================================================================== */
  function init() {
    E.app = document.getElementById('app');
    var force = new URLSearchParams(location.search).get('aujourdhui');
    E.auj = /^\d{4}-\d{2}-\d{2}$/.test(force || '') ? force : PL.dateLocale();
    E.etat = lireEtat();
    Promise.all([getJSON('data/config.json'), PI.charger(''), getJSON('data/methodes.json')]).then(function (r) {
      E.config = r[0]; E.piliers = r[1]; E.methodes = r[2];
      E.repris = reprendreBrouillon();
      return chargerBanques(E.etat.plannings.map(function (p) { return p.discipline; }).concat(E.brouillon ? [E.brouillon.discipline] : []));
    }).then(function () {
      // La banque a changé depuis le dernier calcul : on refait le planning (le travail déjà fait est gardé).
      var versions = PL.VERSION + '|' + E.etat.plannings.map(function (p) { return E.banques[p.discipline] ? p.discipline + ':' + E.banques[p.discipline].version : ''; }).join(',');
      if (E.etat.plannings.length && (!E.etat.analyse || E.etat.banque !== versions)) { E.etat.banque = versions; recalculer(); }
      E.vue = location.hash.slice(1) || (E.etat.plannings.length && !E.repris ? 'aujourdhui' : 'assistant');
      E.app.addEventListener('click', surClic);
      E.app.addEventListener('change', surChangement);
      E.app.addEventListener('submit', surEnvoi);
      PI.activerEtiquettes(E.piliers, E.app, 'comment-ca-marche.html');
      window.addEventListener('hashchange', function () { E.vue = location.hash.slice(1) || 'aujourdhui'; E.message = null; render(); });
      render();
    }).catch(function (e) {
      E.app.innerHTML = '<div class="card fb ko"><b class="t">Impossible de charger l\'outil.</b>' + esc(e.message) + '</div>';
    });
  }
  init();
})();
