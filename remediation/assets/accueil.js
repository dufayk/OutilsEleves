/* =====================================================================
   Remédiation Physique Chimie – page d'accueil
   Menu des notions par domaines (liste : notions/catalogue.js),
   « Le principe », « Qui es-tu ? », « Comment reprendre plus tard ? ».
   Rien n'est envoyé sur internet : la jauge se calcule à partir de la
   progression enregistrée sur l'appareil (localStorage ou fichier .json).
   ===================================================================== */
(function () {
'use strict';
const R = window.RPC, CAT = window.RPC_CATALOGUE || [], DOM = window.RPC_DOMAINES || [], esc = R.esc;
const app = document.getElementById('app');
let S = R.load();
let resetArmed = false;
const wanted = R.param('n') && R.findNotion(R.param('n')) ? R.param('n') : null;   // lien direct vers une notion

function open(id) { location.href = 'notion.html?n=' + encodeURIComponent(id); }
if (wanted && S.student) { open(wanted); return; }

/* ---------- jauge : part des points acquis ----------
   Même règle que la page d'une notion (assets/parcours.js, status()) :
   pour chaque point, c'est le dernier événement qui compte —
   diagnostic ou test final réussi en entier sur ce point, ou série
   d'entraînement réussie à au moins SEUIL / 5.
   Les points de la notion sont ceux présents dans le test diagnostique. */
const SEUIL = 4;   // à garder identique à SEUIL dans assets/parcours.js
function themeOk(items, k) { const it = items.filter(x => x.theme === k); return it.length > 0 && it.every(x => x.ok); }
function progression(n) {
  if (!n || (!n.diag && !n.quiz)) return { etat: 'neuf' };
  if (!n.diag || !Array.isArray(n.diag.items) || !n.diag.items.length) return { etat: 'diag' };   // diagnostic en cours
  const keys = [...new Set(n.diag.items.map(x => x.theme))];
  const finals = Array.isArray(n.finals) ? n.finals : [], train = n.train || {};
  const acquis = keys.filter(k => {
    const ev = [{ t: n.diag.t || 0, ok: themeOk(n.diag.items, k) }];
    finals.forEach(f => { if ((f.items || []).some(x => x.theme === k)) ev.push({ t: f.t || 0, ok: themeOk(f.items, k) }); });
    (train[k] || []).forEach(s => ev.push({ t: s.t || 0, ok: s.ok >= SEUIL }));
    ev.sort((a, b) => a.t - b.t);
    return ev[ev.length - 1].ok;
  }).length;
  return { etat: 'cours', acquis, total: keys.length, pct: Math.round(100 * acquis / keys.length) };
}

/* ---------- cartes ---------- */
const RAYON = 42, TOUR = 2 * Math.PI * RAYON;
function jauge(p, titre) {
  const vide = p.etat !== 'cours';
  const frac = vide ? 0 : p.pct / 100;
  const centre = vide ? '<span class="g-val">–</span>' : '<span class="g-val">' + p.pct + '<small> %</small></span>';
  const sous = p.etat === 'neuf' ? 'Pas commencé' : p.etat === 'diag' ? 'Diagnostic en cours' : p.acquis + ' / ' + p.total + ' point' + (p.total > 1 ? 's' : '') + ' acquis';
  const lu = titre + ' : ' + (p.etat === 'neuf' ? 'pas commencé' : p.etat === 'diag' ? 'diagnostic en cours, aucun point évalué' : p.acquis + ' point' + (p.acquis > 1 ? 's' : '') + ' acquis sur ' + p.total + ', soit ' + p.pct + ' %');
  return '<div class="gauge' + (vide ? ' vide' : '') + '" role="img" aria-label="' + esc(lu) + '">' +
    '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle class="g-fond" cx="50" cy="50" r="' + RAYON + '"/>' +
    (frac > 0 ? '<circle class="g-arc" cx="50" cy="50" r="' + RAYON + '" stroke-dasharray="' + (TOUR * frac).toFixed(2) + ' ' + TOUR.toFixed(2) + '" transform="rotate(-90 50 50)"/>' : '') +
    '</svg><div class="g-centre" aria-hidden="true">' + centre + '</div></div>' +
    '<div class="g-sous" aria-hidden="true">' + sous + '</div>';
}
function carte(n, d) {
  const hid = 'nt-' + n.id;
  const tete = '<div class="c-tete"><span class="c-dom">' + esc(d.nom) + '</span><h3 class="c-titre" id="' + esc(hid) + '">' + esc(n.titre) + '</h3></div>';
  const infos = '<p class="c-niv">' + esc(n.niveau || '') + '</p><p class="c-res">' + esc(n.resume || '') + '</p>';
  if (n.bientot) {
    return '<article class="carte bientot" aria-labelledby="' + esc(hid) + '">' + tete +
      '<div class="c-corps"><span class="c-bientot">Bientôt disponible</span>' + infos + '</div></article>';
  }
  const p = progression(S.notions[n.id]);
  const cta = p.etat === 'neuf' ? 'Commencer' : 'Continuer';
  return '<article class="carte' + (n.id === wanted ? ' hl' : '') + '" aria-labelledby="' + esc(hid) + '">' + tete +
    '<div class="c-corps">' + jauge(p, n.titre) + infos +
    '<button class="btn c-btn" data-a="open" data-id="' + esc(n.id) + '" aria-label="' + esc(cta + ' : ' + n.titre) + '">' + cta + '</button></div></article>';
}
function domaines() {
  const connus = new Set(DOM.map(d => d.id));
  const liste = DOM.slice();
  if (CAT.some(n => !connus.has(n.domaine))) liste.push({ id: '__autres', nom: 'Autres notions', couleur: ['#4b5563', '#2f3742'] });
  return liste.map(d => {
    const ns = CAT.filter(n => d.id === '__autres' ? !connus.has(n.domaine) : n.domaine === d.id);
    if (!ns.length) return '';
    const c = d.couleur || ['#4b5563', '#2f3742'];
    const style = '--d1:' + c[0] + ';--d2:' + (c[1] || c[0]);
    return '<section class="domaine" style="' + esc(style) + '" aria-labelledby="dom-' + esc(d.id) + '">' +
      '<h2 class="d-titre" id="dom-' + esc(d.id) + '">' + esc(d.nom) + '</h2>' +
      '<div class="cartes">' + ns.map(n => carte(n, d)).join('') + '</div></section>';
  }).join('');
}
function vMenu() {
  return '<div class="intro"><h1>Que veux-tu travailler ?</h1>' +
    '<p class="muted">Les notions sont rangées par domaine. La jauge montre la part des points que tu as acquis dans chaque notion.</p>' +
    (wanted && !S.student ? '<div class="banner">Pour travailler sur « ' + esc(R.findNotion(wanted).titre) + ' », indique d\'abord ton nom plus bas.</div>' : '') + '</div>' +
    '<a class="card lien-examen" href="preparer-examen/"><span class="le-ico" aria-hidden="true">📅</span>' +
    '<span><b>Préparer un examen</b><br><span class="muted">Construis ton planning de révision jusqu\'à ton épreuve, avec des méthodes qui marchent.</span></span>' +
    '<span class="le-fleche" aria-hidden="true">→</span></a>' +
    domaines() +
    '<p class="muted note">D\'autres notions seront ajoutées au fil de l\'année.</p>';
}

/* ---------- autres blocs (contenu et fonctionnement inchangés) ---------- */
function vPrincipe() {
  return '<div class="card"><h2>Le principe</h2><p>Ce parcours <b>s\'adapte à toi</b>. Pour chaque notion :</p><ol class="steps-list">' +
    '<li><b>Test diagnostique</b> : on repère ce qui est acquis et ce qui ne l\'est pas.</li>' +
    '<li><b>Remédiation</b> : pour chaque point à retravailler, une fiche de cours puis des exercices corrigés qui deviennent plus difficiles quand tu réussis et plus simples quand tu bloques.</li>' +
    '<li><b>Test final</b> : tu mesures ta progression. Tu peux le refaire autant de fois que tu veux, les questions changent à chaque fois.</li>' +
    '<li><b>Rapport PDF</b> : tu le télécharges et tu l\'envoies à ton professeur.</li></ol>' +
    '<p class="muted" style="margin:0">Tu peux travailler plusieurs notions en parallèle : chacune garde sa propre progression.</p></div>';
}
function vWho() {
  if (S.student) {
    return '<div class="card"><h2>Qui es-tu ?</h2><p>Tu travailles en tant que <b>' + esc(S.student.prenom + ' ' + S.student.nom) + '</b>.</p>' +
      '<div class="row"><button class="btn ghost" data-a="reset">' + (resetArmed ? 'Confirmer : effacer ce parcours de cet appareil' : 'Ce n\'est pas moi / Nouvel élève') + '</button></div>' +
      (resetArmed ? '<p class="koc" style="margin-top:8px">Toute la progression de ' + esc(S.student.prenom) + ' (toutes les notions) sera effacée de cet appareil. Pense à la sauvegarder avant si besoin. Clique à nouveau pour confirmer.</p>' : '') + '</div>';
  }
  return '<div class="card" id="whocard"><h2>Qui es-tu ?</h2><div class="grid2">' +
    '<div><label class="f" for="nom">Nom</label><input class="t" id="nom" autocomplete="family-name"></div>' +
    '<div><label class="f" for="prenom">Prénom</label><input class="t" id="prenom" autocomplete="given-name"></div></div>' +
    '<p id="err" class="koc" style="margin-top:10px" role="alert"></p>' +
    '<div class="row"><button class="btn" data-a="ident">' + (wanted ? 'Valider et commencer « ' + esc(R.findNotion(wanted).titre) + ' »' : 'Valider') + '</button></div>' +
    '<p class="muted" style="margin:10px 0 0;font-size:.9rem">Ton nom apparaît seulement sur ton rapport PDF. Rien n\'est envoyé sur internet.</p></div>';
}
function vHelp() {
  return '<div class="card"><h2>Comment reprendre plus tard ?</h2><ul class="plain">' +
    '<li><b>Même appareil, même navigateur :</b> ta progression est enregistrée automatiquement. Reviens sur cette page et clique sur <b>« Continuer »</b> : tu reprendras là où tu t\'étais arrêté(e).</li>' +
    '<li><b>Autre appareil ou navigation privée :</b> avant de partir, clique sur <b>« Sauvegarder ma progression »</b>. Tu obtiens un petit fichier (.json) qui contient toutes tes notions, à garder (ENT, clé USB, mail…). La fois suivante, clique ici sur <b>« Reprendre depuis un fichier »</b>.</li>' +
    '<li><b>Ordinateur partagé du lycée :</b> sauvegarde ton fichier, puis clique sur <b>« Ce n\'est pas moi / Nouvel élève »</b> pour effacer ta progression de l\'ordinateur.</li></ul>' +
    '<div class="row">' + (S.student ? '<button class="btn ghost" data-a="saveFile">Sauvegarder ma progression</button>' : '') +
    '<button class="btn ghost" data-a="loadFile">Reprendre depuis un fichier</button><input type="file" id="loadinput" accept=".json,application/json" style="display:none"></div>' +
    '<p id="filemsg" style="margin-top:8px" aria-live="polite"></p></div>';
}
function render() {
  document.getElementById('who').textContent = S.student ? S.student.prenom + ' ' + S.student.nom : '';
  app.innerHTML = vMenu() + '<div class="blocs">' + vPrincipe() + vWho() + vHelp() + '</div>';
}
function identify() {
  const nom = document.getElementById('nom').value.trim(), prenom = document.getElementById('prenom').value.trim();
  if (!nom || !prenom) {
    document.getElementById('err').textContent = 'Indique ton nom et ton prénom pour commencer.';
    document.getElementById(nom ? 'prenom' : 'nom').focus();
    document.getElementById('whocard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }
  S = R.fresh(); S.student = { nom, prenom }; R.save(S);
  return true;
}
function fileMsg(html, bad) { const m = document.getElementById('filemsg'); if (m) { m.className = bad ? 'koc' : 'muted'; m.innerHTML = html; } }

app.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a !== 'reset') resetArmed = false;
  if (a === 'open') { if (S.student || identify()) open(b.dataset.id); }
  else if (a === 'ident') { if (identify()) { if (wanted) open(wanted); else { render(); window.scrollTo({ top: 0, behavior: 'smooth' }); } } }
  else if (a === 'reset') { if (!resetArmed) { resetArmed = true; render(); } else { resetArmed = false; R.wipe(); S = R.fresh(); render(); } }
  else if (a === 'saveFile') { const name = R.exportState(S); fileMsg('Fichier <b>' + esc(name) + '</b> téléchargé. Garde-le précieusement.'); }
  else if (a === 'loadFile') { const i = document.getElementById('loadinput'); if (i) { i.value = ''; i.click(); } }
});
app.addEventListener('change', e => {
  if (e.target.id !== 'loadinput' || !e.target.files || !e.target.files[0]) return;
  R.readFile(e.target.files[0], (err, st) => {
    if (err) { fileMsg(err, true); return; }
    S = st; R.save(S); resetArmed = false; render();
    fileMsg('Progression de <b>' + esc(S.student.prenom + ' ' + S.student.nom) + '</b> récupérée. Choisis une notion pour continuer.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});
app.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('#nom,#prenom')) { e.preventDefault(); app.querySelector('[data-a="ident"]').click(); }
});
/* retour sur la page avec le bouton « précédent » : on relit la progression pour que les jauges soient à jour */
window.addEventListener('pageshow', e => { if (e.persisted) { S = R.load(); render(); } });
render();
})();
