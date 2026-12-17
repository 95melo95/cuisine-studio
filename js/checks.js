'use strict';
/* ==========================================================================
   Contrôles automatiques (avertissements non bloquants) et calcul du
   plan de travail.
   ========================================================================== */

/*
 * Analyse le projet et renvoie une liste d'avertissements :
 * { level: 'warn' | 'info', msg: string, elId: id|null }
 */
function runChecks(p) {
  const warns = [];
  const S = p.settings;
  const add = function (msg, level, elId) {
    warns.push({ level: level || 'warn', msg: msg, elId: elId || null });
  };

  const row = Render.floorRow(p);
  const wr = Render.wallRow(p);

  /* 1. Dépassement de la longueur du mur */
  let maxR = 0, worst = null;
  for (const e of p.elements) {
    if (e.cutout) continue; /* évier/plaque posés sur le plan */
    const r = e.x + e.w;
    if (r > maxR) { maxR = r; worst = e; }
  }
  if (worst && maxR > S.wallLength) {
    add('Dépassement du mur : « ' + worst.name + ' » se termine à ' + Math.round(maxR) +
        ' cm pour un mur de ' + S.wallLength + ' cm.', 'warn', worst.id);
  }

  /* 2. Chevauchements dans chaque rangée */
  const checkOverlap = function (list, label) {
    const L = [...list].sort((a, b) => a.x - b.x);
    for (let i = 0; i < L.length - 1; i++) {
      const a = L[i], b = L[i + 1];
      if (a.x + a.w > b.x + 0.5) {
        add('Chevauchement entre « ' + a.name + ' » et « ' + b.name + ' » (' + label + ').', 'warn', b.id);
      }
    }
  };
  checkOverlap(row, 'meubles bas / colonnes');
  checkOverlap(wr, 'meubles hauts');

  /* 3. Espaces libres trop petits ou trop grands (rangée au sol) */
  const sorted = [...row].sort((a, b) => a.x - b.x);
  let prev = 0;
  const gapList = [];
  for (const el of sorted) {
    if (el.x - prev > 0.5) gapList.push([prev, el.x]);
    prev = el.x + el.w;
  }
  if (S.wallLength - prev > 0.5) gapList.push([prev, S.wallLength]);
  for (const g of gapList) {
    const w = g[1] - g[0];
    if (w < 15) {
      add('Espace libre de ' + Math.round(w) + ' cm : trop petit pour un rangement utile.', 'info', null);
    } else if (w > 60) {
      add('Espace libre de ' + Math.round(w) + ' cm : assez grand pour un meuble supplémentaire.', 'info', null);
    }
  }

  /* 4. Plaque de cuisson sans hotte au-dessus */
  for (const pl of p.elements.filter(e => e.type === 'plaque')) {
    const hasHood = wr.some(h =>
      (h.type === 'hotte' || h.type === 'hotte-aspirante') &&
      h.x < pl.x + pl.w && h.x + h.w > pl.x);
    if (!hasHood) {
      add('Aucune hotte au-dessus de la plaque de cuisson.', 'warn', pl.id);
    }
  }

  /* 5. Évier / lave-vaisselle éloignés des arrivées d'eau (si renseignées) */
  const water = p.points.filter(pt => ['eau-froide', 'eau-chaude', 'evacuation'].includes(pt.type));
  if (water.length) {
    for (const e of p.elements.filter(e => e.type === 'evier' || e.type === 'lv')) {
      const cx = e.x + e.w / 2;
      const dist = Math.min.apply(null, water.map(pt => Math.abs(pt.x - cx)));
      if (dist > 150) {
        add('« ' + e.name + ' » est à ' + Math.round(dist) +
            ' cm des arrivées d\u2019eau (recommandé : moins de 150 cm).', 'info', e.id);
      }
    }
  }

  /* 6. Portes risquant de cogner un mur ou une autre porte */
  for (const e of p.elements) {
    if (e.overlay || (e.cat !== 'bas' && e.cat !== 'colonne')) continue;
    const f = e.facade;
    if (f === 'porte') {
      /* charnière du côté du mur : la porte ouvre dans le mur */
      if (e.x <= 2 && e.hinge === 'droite') {
        add('« ' + e.name + ' » : la porte risque de cogner le mur de gauche (changez le sens d\u2019ouverture).', 'warn', e.id);
      }
      if (e.x + e.w >= S.wallLength - 2 && e.hinge === 'gauche') {
        add('« ' + e.name + ' » : la porte risque de cogner le mur de droite (changez le sens d\u2019ouverture).', 'warn', e.id);
      }
    } else if (f === 'deux-portes') {
      if (e.x <= 2 || e.x + e.w >= S.wallLength - 2) {
        add('« ' + e.name + ' » collé au mur : les portes risquent de cogner en s\u2019ouvrant.', 'warn', e.id);
      }
    }
  }
  /* Poignées face à face entre deux éléments adjacents */
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (b.x - (a.x + a.w) > 1.5) continue;
    const aDoor = a.facade === 'porte' || a.facade === 'deux-portes';
    const bDoor = b.facade === 'porte' || b.facade === 'deux-portes';
    if (aDoor && bDoor && a.hinge === 'droite' && b.hinge === 'gauche') {
      add('Poignées de « ' + a.name + ' » et « ' + b.name + ' » face à face : risque de choc.', 'info', b.id);
    }
  }

  /* 7. Largeurs non standard */
  for (const e of p.elements) {
    if (e.overlay || e.type === 'fileur') continue;
    if (!STANDARD_WIDTHS.includes(Math.round(e.w))) {
      add('« ' + e.name + ' » a une largeur non standard (' + Math.round(e.w) + ' cm).', 'info', e.id);
    }
  }

  /* Découpes sans meuble en dessous pour porter le plan */
  for (const e of p.elements.filter(e => e.cutout)) {
    const supported = row.some(b => b.x <= e.x + 0.5 && b.x + b.w >= e.x + e.w - 0.5);
    if (!supported) {
      add('« ' + e.name + ' » : aucun meuble complet en dessous pour porter le plan de travail.', 'warn', e.id);
    }
  }

  return warns;
}

/* Calcul du plan de travail pour la fiche technique */
function computeWorktop(p) {
  const row = Render.floorRow(p);
  if (!row.length) return null;
  const S = p.settings;
  const left = Math.min.apply(null, row.map(e => e.x));
  const right = Math.max.apply(null, row.map(e => e.x + e.w));
  const cutouts = p.elements
    .filter(e => e.cutout && e.x + e.w > left && e.x < right)
    .map(e => ({ name: e.name, x: e.x, w: e.w }));
  return {
    left: left,
    right: right,
    length: right - left,
    depth: S.baseDepth + S.worktopOverhang,
    thickness: S.worktopThickness,
    cutouts: cutouts,
    retG: left,                    /* espace entre le mur gauche et le plan */
    retD: S.wallLength - right     /* espace entre le plan et le mur droit */
  };
}
