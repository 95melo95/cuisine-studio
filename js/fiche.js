'use strict';
/* ==========================================================================
   Fiche technique imprimable (A3 paysage) : vues, dimensions, listes du
   matériel, arrivées techniques, remarques et avertissements.
   ========================================================================== */

/* Échappement HTML pour les textes saisis par l'utilisateur */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/*
 * Rend une vue sur un canvas hors écran et renvoie une image PNG.
 * Les cotes, noms, portes... sont forcés à « visible » pour la fiche.
 */
function viewImage(p, view, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const p2 = JSON.parse(JSON.stringify(p));
  Object.assign(p2.options, {
    cotes: true, noms: true, portes: true, plinthes: true,
    planTravail: true, credence: true, fileurs: true
  });
  Render.draw(c, p2, { view: view, tr: null, needFit: true, selectedId: null, selectedPointId: null });
  return c.toDataURL('image/png');
}

function fig(src, caption) {
  return '<figure><img src="' + src + '" alt="' + esc(caption) + '">' +
         '<figcaption>' + esc(caption) + '</figcaption></figure>';
}

function ficheTable(headers, rows) {
  let h = '<table><thead><tr>';
  for (const t of headers) h += '<th>' + esc(t) + '</th>';
  h += '</tr></thead><tbody>';
  for (const r of rows) {
    h += '<tr>';
    for (const c of r) h += '<td>' + c + '</td>';
    h += '</tr>';
  }
  h += '</tbody></table>';
  return h;
}

/* Construit toute la fiche dans #ficheSheet */
function buildFiche(p) {
  const S = p.settings;
  const wt = computeWorktop(p);
  const warns = runChecks(p);
  const sh = document.getElementById('ficheSheet');

  /* Dimensions générales */
  const dims = [
    ['Longueur du mur', S.wallLength + ' cm'],
    ['Hauteur sous plafond', S.ceilingHeight + ' cm'],
    ['Profondeur meubles bas', S.baseDepth + ' cm'],
    ['Profondeur meubles hauts', S.wallDepth + ' cm'],
    ['Hauteur des caissons bas', S.baseHeight + ' cm'],
    ['Hauteur du plan de travail', (S.plinthHeight + S.baseHeight) + ' cm'],
    ['Épaisseur du plan', S.worktopThickness + ' cm'],
    ['Hauteur de la plinthe', S.plinthHeight + ' cm'],
    ['Hauteur de la crédence', S.splashbackHeight + ' cm'],
    ['Espace plan / meubles hauts', S.worktopGap + ' cm']
  ];

  /* Plan de travail */
  const wtRows = wt ? [
    ['Longueur totale', Math.round(wt.length) + ' cm'],
    ['Profondeur', Math.round(wt.depth) + ' cm'],
    ['Épaisseur', wt.thickness + ' cm'],
    ['Retombée côté gauche (mur → plan)', Math.round(wt.retG) + ' cm'],
    ['Retombée côté droit (plan → mur)', Math.round(wt.retD) + ' cm'],
    ['Découpes', wt.cutouts.length
      ? wt.cutouts.map(c => esc(c.name) + ' : à ' + Math.round(c.x) + ' cm, largeur ' + Math.round(c.w) + ' cm').join('<br>')
      : 'Aucune']
  ] : [['Plan de travail', 'Aucun meuble bas : plan non défini']];

  /* Liste des meubles (hors électroménager encastré) */
  const meubles = p.elements
    .filter(e => !e.overlay && (e.cat === 'bas' || e.cat === 'colonne' || e.cat === 'haut'))
    .sort((a, b) => a.x - b.x)
    .map(e => [
      esc(e.name),
      Math.round(e.w) + '',
      Math.round(Render.effH(e, S)) + '',
      Math.round(Render.effD(e, S)) + '',
      Math.round(e.x) + '',
      esc(FACADE_LABELS[e.facade] || e.facade)
    ]);

  /* Électroménager */
  const electro = p.elements
    .filter(e => e.cat === 'electro')
    .sort((a, b) => a.x - b.x)
    .map(e => [
      esc(e.name),
      Math.round(e.w) + '',
      e.cutout ? '—' : Math.round(Render.effH(e, S)) + '',
      e.cutout ? '—' : Math.round(Render.effD(e, S)) + '',
      Math.round(e.x) + '',
      e.cutout ? 'Découpe plan à ' + Math.round(S.plinthHeight + S.baseHeight) + ' cm'
               : 'Posé à ' + Math.round(Render.effElev(e, S)) + ' cm du sol'
    ]);

  /* Arrivées techniques */
  const points = [...p.points].sort((a, b) => a.x - b.x).map(pt => {
    const t = POINT_TYPES[pt.type] || { label: pt.type };
    return [esc(t.label), Math.round(pt.x) + '', Math.round(pt.h) + ''];
  });

  /* Avertissements */
  const warnsHtml = warns.length
    ? '<ul class="f-warns">' + warns.map(w =>
        '<li><strong>' + (w.level === 'warn' ? '⚠' : 'ℹ') + '</strong> ' + esc(w.msg) + '</li>').join('') + '</ul>'
    : '<p class="f-ok">Aucun avertissement : l\u2019implantation est cohérente.</p>';

  sh.innerHTML =
    '<div class="f-head">' +
      '<div><h1>Fiche technique de pose</h1><div class="f-sub">' + esc(p.name) + '</div></div>' +
      '<table class="f-meta">' +
        '<tr><td>Client</td><td>' + (esc(p.client) || '—') + '</td></tr>' +
        '<tr><td>Chantier</td><td>' + (esc(p.address) || '—') + '</td></tr>' +
        '<tr><td>Date</td><td>' + (esc(p.date) || '—') + '</td></tr>' +
      '</table>' +
    '</div>' +
    '<div class="f-views">' +
      fig(viewImage(p, 'face', 1100, 780), 'Vue de face — avec portes') +
      fig(viewImage(p, 'tech', 1100, 780), 'Vue de face — sans portes') +
      fig(viewImage(p, 'dessus', 1100, 460), 'Vue de dessus') +
      fig(viewImage(p, 'iso', 1100, 780), 'Vue isométrique') +
    '</div>' +
    '<div class="f-cols">' +
      '<div><h3>Dimensions générales</h3>' + ficheTable(['Réglage', 'Valeur'], dims) +
      '<h3>Plan de travail</h3>' + ficheTable(['Caractéristique', 'Valeur'], wtRows) + '</div>' +
      '<div><h3>Meubles et colonnes</h3>' + ficheTable(
        ['Élément', 'Larg. (cm)', 'Haut. (cm)', 'Prof. (cm)', 'Pos. X (cm)', 'Façade'], meubles) + '</div>' +
      '<div><h3>Électroménager</h3>' + ficheTable(
        ['Appareil', 'Larg. (cm)', 'Haut. (cm)', 'Prof. (cm)', 'Pos. X (cm)', 'Implantation'], electro) +
      '<h3>Arrivées techniques</h3>' + ficheTable(
        ['Type', 'Position X (cm)', 'Hauteur (cm)'], points) + '</div>' +
    '</div>' +
    '<div class="f-bottom">' +
      '<div><h3>Avertissements</h3>' + warnsHtml + '</div>' +
      '<div><h3>Remarques du poseur</h3><div class="f-remarks">' + (esc(p.remarks) || '—') + '</div></div>' +
    '</div>';
}
