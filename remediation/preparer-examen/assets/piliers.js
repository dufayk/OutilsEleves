/* =====================================================================
   Préparer un examen – les 4 piliers de l'apprentissage
   - chargement de data/piliers.json
   - page « Comment ça marche ? » (cartes pilier qui s'ouvrent sur leurs principes)
   - étiquette « Pilier · Principe » réutilisable dans l'application :
     au toucher, une phrase d'explication + un lien vers la carte.
   Tous les textes viennent de data/piliers.json : rien n'est écrit en dur ici.
   ===================================================================== */
(function () {
  'use strict';

  var CLE_VU = 'pe_comment_vu'; // mémorise que l'élève a vu (ou passé) la page au premier lancement

  /** Échappe un texte pour l'insérer dans du HTML, avec les espaces insécables de la typographie française. */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/« /g, '« ').replace(/ ([»:;!?])/g, ' $1')
      .replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /** Charge piliers.json et construit deux index : pilier par id, principe par id. */
  function charger(base) {
    return fetch((base || '') + 'data/piliers.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('piliers.json introuvable'); return r.json(); })
      .then(function (d) {
        d.parPilier = {}; d.parPrincipe = {};
        d.piliers.forEach(function (p) {
          d.parPilier[p.id] = p;
          p.principes.forEach(function (q) { q.pilier = p; d.parPrincipe[q.id] = q; });
        });
        return d;
      });
  }

  /** Variables CSS de couleur d'un pilier (utilisées par .pilier, .principe, .etq, .bulle). */
  function couleurs(p) { return '--pc:' + p.couleur + ';--pcl:' + p.couleur_claire; }

  /* ---------------- Page « Comment ça marche ? » ---------------- */

  function htmlPilier(p) {
    var liste = p.principes.map(function (q) { return '<li>' + esc(q.numero + ' ' + q.nom) + '</li>'; }).join('');
    var corps = p.principes.map(function (q) {
      return '<section class="principe" id="' + esc(q.id) + '" tabindex="-1">' +
        '<h3><span class="n">' + esc(q.numero) + '</span>' + esc(q.nom) + '</h3>' +
        '<div class="bloc"><b>Dans ton cerveau</b><p>' + esc(q.cerveau) + '</p></div>' +
        '<div class="bloc"><b>Concrètement dans ton planning</b><p>' + esc(q.planning) + '</p></div>' +
        '<div class="bloc eviter"><b>Ce qu\'il faut éviter</b><p>' + esc(q.eviter) + '</p></div>' +
        '</section>';
    }).join('');
    return '<article class="pilier" id="pilier-' + esc(p.id) + '" style="' + couleurs(p) + '">' +
      '<button class="p-tete" type="button" aria-expanded="false" aria-controls="corps-' + esc(p.id) + '">' +
        '<span class="p-ico" aria-hidden="true">' + esc(p.icone) + '</span>' +
        '<span class="p-txt"><span class="p-num">Pilier ' + esc(p.numero) + '</span>' +
        '<span class="p-nom">' + esc(p.nom) + '</span><span class="p-idee">' + esc(p.idee) + '</span></span>' +
        '<span class="p-fleche" aria-hidden="true">▾</span>' +
      '</button>' +
      '<ul class="p-liste">' + liste + '</ul>' +
      '<div class="p-corps" id="corps-' + esc(p.id) + '" hidden>' + corps + '</div>' +
      '</article>';
  }

  /** Ouvre ou ferme la carte d'un pilier. */
  function basculer(carte, ouvrir) {
    var btn = carte.querySelector('.p-tete');
    var corps = carte.querySelector('.p-corps');
    var liste = carte.querySelector('.p-liste');
    if (ouvrir === undefined) ouvrir = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', ouvrir ? 'true' : 'false');
    corps.hidden = !ouvrir; liste.hidden = ouvrir;
    carte.classList.toggle('ouvert', ouvrir);
  }

  /** Si l'adresse vise un principe (#rappel-actif) ou un pilier (#pilier-engagement), l'ouvre et y va. */
  function ouvrirAncre(d) {
    var id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    var q = d.parPrincipe[id];
    var carte = document.getElementById(q ? 'pilier-' + q.pilier.id : id);
    if (!carte || !carte.classList.contains('pilier')) return;
    basculer(carte, true);
    var cible = q ? document.getElementById(id) : carte;
    cible.scrollIntoView({ block: 'start' });
    if (q) cible.focus({ preventScroll: true });
  }

  function pageComment(conteneur) {
    var retour = new URLSearchParams(location.search).get('retour') || 'index.html';
    var premier = !localStorage.getItem(CLE_VU);
    charger('').then(function (d) {
      conteneur.innerHTML =
        '<section class="cm-intro"><h1>' + esc(d.intro.titre) + '</h1>' +
        '<p>' + esc(d.intro.texte) + '</p><p class="muted">' + esc(d.intro.consigne) + '</p></section>' +
        '<div class="piliers">' + d.piliers.map(htmlPilier).join('') + '</div>' +
        '<p class="cm-source">' + esc(d.source) + '</p>' +
        '<div class="cm-actions"><a class="btn" id="cm-go" href="' + esc(retour) + '">' +
          (premier ? 'C\'est compris, je construis mon planning' : 'Retour à mon planning') + '</a>' +
          (premier ? '<a class="btn ghost" id="cm-skip" href="' + esc(retour) + '">Passer</a>' : '') + '</div>';
      conteneur.querySelectorAll('.p-tete').forEach(function (b) {
        b.addEventListener('click', function () { basculer(b.closest('.pilier')); });
      });
      // L'élève a vu la page (ou l'a passée) : elle ne sera plus proposée d'office.
      conteneur.querySelectorAll('#cm-go,#cm-skip').forEach(function (a) {
        a.addEventListener('click', function () { localStorage.setItem(CLE_VU, '1'); });
      });
      ouvrirAncre(d);
      window.addEventListener('hashchange', function () { ouvrirAncre(d); });
    }).catch(function (e) {
      conteneur.innerHTML = '<div class="card fb ko"><b class="t">Impossible de charger les explications.</b>' + esc(e.message) + '</div>';
    });
  }

  /* ---------------- Étiquette réutilisable dans l'application ---------------- */

  /**
   * HTML d'une étiquette « Pilier · Principe » pour un id de principe.
   * Le bouton déplie une bulle (phrase courte + lien vers la carte) : voir activerEtiquettes.
   */
  function etiquette(d, idPrincipe) {
    var q = d.parPrincipe[idPrincipe];
    if (!q) return '';
    return '<button type="button" class="etq" style="' + couleurs(q.pilier) + '" data-principe="' + esc(q.id) + '" aria-expanded="false">' +
      '<span class="i" aria-hidden="true">' + esc(q.pilier.icone) + '</span>' + esc(q.pilier.nom.replace(/^(L['’]|La |Le )/, '').replace(/^./, function (c) { return c.toUpperCase(); })) +
      ' · ' + esc(q.nom) + '</button>';
  }

  /** Branche les étiquettes d'un conteneur : un toucher affiche ou masque la bulle d'explication. */
  function activerEtiquettes(d, conteneur, pageComment) {
    conteneur.addEventListener('click', function (ev) {
      var b = ev.target.closest('.etq');
      if (!b || !conteneur.contains(b)) return;
      var suiv = b.nextElementSibling;
      if (suiv && suiv.classList.contains('bulle')) { suiv.remove(); b.setAttribute('aria-expanded', 'false'); return; }
      var q = d.parPrincipe[b.dataset.principe];
      var div = document.createElement('div');
      div.className = 'bulle'; div.setAttribute('style', couleurs(q.pilier)); div.setAttribute('role', 'note');
      div.innerHTML = esc(q.bulle) + ' <a href="' + esc((pageComment || 'comment-ca-marche.html') + '#' + q.id) + '">' + esc(d.contexte.voir_carte) + ' →</a>';
      b.insertAdjacentElement('afterend', div);
      b.setAttribute('aria-expanded', 'true');
    });
  }

  window.PE_PILIERS = { charger: charger, pageComment: pageComment, etiquette: etiquette, activerEtiquettes: activerEtiquettes, couleurs: couleurs, esc: esc, CLE_VU: CLE_VU };
})();
