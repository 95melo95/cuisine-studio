'use strict';
/* ==========================================================================
   Moteur de rendu : vue de face, vue de dessus, isométrique et vues
   techniques. Toutes les mesures sont en centimètres ; les transformations
   X() et Y() convertissent en pixels à partir du transform ui.tr =
   { s (px/cm), ox, oy } calculé par fit().
   ========================================================================== */

const Render = (function () {

  /* ---------- Couleurs ---------- */
  const PAL = {
    bg: '#eef2f7',
    wall: '#e3e9f0', wallLine: '#8fa1b3',
    floor: '#334155',
    plinth: '#5b6472',
    worktop: '#d8d1c5', worktopLine: '#8c8375',
    credence: '#dde7f0',
    cote: '#475569',
    ok: '#15803d',
    sel: '#2563eb',
    tech: '#111827'
  };
  const FACADE_DEFAULT = { bas: '#e7dbc2', haut: '#f3f3f0', colonne: '#dfd3b8', electro: '#c7ccd2' };

  /* ---------- Valeurs automatiques (champ null = suit les réglages) ---------- */

  function autoElev(el, S) {
    const wtTop = S.plinthHeight + S.baseHeight + S.worktopThickness;
    if (el.cat === 'bas' || el.cat === 'colonne') return S.plinthHeight;
    if (el.cat === 'haut') return el.type === 'hotte' ? wtTop + 65 : wtTop + S.worktopGap;
    if (el.cutout) return wtTop;
    if (el.type === 'four') return S.plinthHeight + 60;
    if (el.type === 'micro-ondes') return S.plinthHeight + 145;
    return S.plinthHeight;
  }

  function autoH(el, S) {
    if (el.cutout) return 0;
    if (el.cat === 'bas') return S.baseHeight;
    if (el.cat === 'colonne') return 195;
    if (el.cat === 'haut') return el.type === 'hotte' ? 50 : 70;
    return ({ 'four': 60, 'micro-ondes': 40, 'lv': 82, 'frigo': 178, 'lave-linge': 85, 'hotte-aspirante': 50 })[el.type] || 60;
  }

  function autoD(el, S) {
    if (el.cat === 'haut') return S.wallDepth;
    if (el.cat === 'electro') {
      if (el.cutout) return S.baseDepth;
      return ({ 'lv': 60, 'frigo': 65, 'lave-linge': 60 })[el.type] || S.baseDepth;
    }
    return S.baseDepth;
  }

  const effElev = (el, S) => (el.elev == null ? autoElev(el, S) : el.elev);
  const effH = (el, S) => (el.h == null ? autoH(el, S) : el.h);
  const effD = (el, S) => (el.d == null ? autoD(el, S) : el.d);

  /* ---------- Rangées d'éléments ---------- */

  const FLOOR_TYPES = ['lv', 'frigo', 'lave-linge'];

  /* Éléments posés au sol : meubles bas, colonnes, électro au sol */
  function floorRow(p) {
    return p.elements.filter(function (e) {
      return (e.cat === 'bas' || e.cat === 'colonne' || FLOOR_TYPES.includes(e.type)) && !e.overlay;
    });
  }

  /* Éléments fixés en hauteur : meubles hauts, étagères, hottes */
  function wallRow(p) {
    return p.elements.filter(function (e) {
      return e.cat === 'haut' || e.type === 'hotte-aspirante';
    });
  }

  /* Emprise du plan de travail = étendue de la rangée au sol */
  function worktopExtent(p) {
    const row = floorRow(p);
    if (!row.length) return null;
    return {
      left: Math.min.apply(null, row.map(function (e) { return e.x; })),
      right: Math.max.apply(null, row.map(function (e) { return e.x + e.w; }))
    };
  }

  function visibleEl(e, O) { return O.fileurs || e.type !== 'fileur'; }

  /* ---------- Aides de dessin ---------- */

  function line(ctx, x1, y1, x2, y2) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  function arrowHead(ctx, x, y, angle) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 7 * Math.cos(angle - 0.35), y - 7 * Math.sin(angle - 0.35));
    ctx.lineTo(x - 7 * Math.cos(angle + 0.35), y - 7 * Math.sin(angle + 0.35));
    ctx.closePath(); ctx.fill();
  }

  /* Cote horizontale : ligne, flèches, graduations et texte centré au-dessus */
  function dimH(ctx, x1, x2, y, label, color) {
    if (x2 < x1) { const t = x1; x1 = x2; x2 = t; }
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1;
    line(ctx, x1, y, x2, y);
    if (x2 - x1 > 16) { arrowHead(ctx, x1, y, Math.PI); arrowHead(ctx, x2, y, 0); }
    line(ctx, x1, y - 4, x1, y + 4);
    line(ctx, x2, y - 4, x2, y + 4);
    ctx.font = '10px system-ui, Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(label, (x1 + x2) / 2, y - 2);
  }

  /* Cote verticale : texte pivoté à gauche de la ligne */
  function dimV(ctx, x, y1, y2, label, color) {
    if (y2 < y1) { const t = y1; y1 = y2; y2 = t; }
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1;
    line(ctx, x, y1, x, y2);
    if (y2 - y1 > 16) { arrowHead(ctx, x, y1, -Math.PI / 2); arrowHead(ctx, x, y2, Math.PI / 2); }
    line(ctx, x - 4, y1, x + 4, y1);
    line(ctx, x - 4, y2, x + 4, y2);
    ctx.save();
    ctx.translate(x - 3, (y1 + y2) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = '10px system-ui, Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* Nom d'élément, tronqué pour tenir dans la largeur du meuble */
  function label(ctx, txt, x1, yTop, wpx, tech) {
    ctx.font = '10.5px system-ui, Arial';
    ctx.fillStyle = tech ? PAL.tech : 'rgba(40, 30, 10, 0.75)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const t = txt.length > 16 ? txt.slice(0, 15) + '…' : txt;
    ctx.fillText(t, x1 + wpx / 2, yTop + 3, Math.max(20, wpx - 4));
  }

  function shade(hex, k) {
    if (typeof hex !== 'string' || hex[0] !== '#') return hex;
    let m = hex.slice(1);
    if (m.length === 3) m = m.split('').map(function (c) { return c + c; }).join('');
    const n = parseInt(m, 16);
    if (isNaN(n)) return hex;
    const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
    const b = Math.min(255, Math.round((n & 255) * k));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function poly(ctx, pts, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
  }

  /* ---------- Façades ---------- */

  /*
   * Dessine le détail d'une façade dans le rectangle (x1..x2, y1 haut, y2 bas).
   * colored = false pour les vues techniques (traits noirs uniquement).
   */
  function drawFacade(ctx, el, x1, y1, x2, y2, s, colored) {
    const w = x2 - x1, h = y2 - y1;
    const i = Math.max(1.5, 1.2 * s);
    ctx.lineWidth = 1;
    ctx.strokeStyle = colored ? 'rgba(60, 50, 30, 0.55)' : PAL.tech;
    const f = el.facade || 'porte';

    if (f === 'porte') {
      ctx.strokeRect(x1 + i, y1 + i, w - 2 * i, h - 2 * i);
      /* marque du côté des charnières */
      const hx = el.hinge === 'gauche' ? x1 + i : x2 - i;
      ctx.lineWidth = Math.max(2, 1.6 * s);
      line(ctx, hx, y1 + i + 2, hx, y2 - i - 2);
      ctx.lineWidth = 1;
      /* poignée du côté opposé aux charnières */
      if (el.handle !== false) {
        const hxh = el.hinge === 'gauche' ? x2 - i - Math.max(2.5, 1.2 * s) : x1 + i;
        const hl = Math.min(h * 0.28, Math.max(8, 14 * s));
        ctx.fillStyle = colored ? '#5b5346' : PAL.tech;
        ctx.fillRect(hxh, (y1 + y2) / 2 - hl / 2, Math.max(2.5, 1.2 * s), hl);
      }
    } else if (f === 'deux-portes') {
      const mid = (x1 + x2) / 2;
      ctx.strokeRect(x1 + i, y1 + i, w / 2 - 1.5 * i, h - 2 * i);
      ctx.strokeRect(mid + i / 2, y1 + i, w / 2 - 1.5 * i, h - 2 * i);
      if (el.handle !== false) {
        ctx.fillStyle = colored ? '#5b5346' : PAL.tech;
        const hl = Math.min(h * 0.28, Math.max(8, 14 * s));
        const hw = Math.max(2.5, 1.2 * s);
        ctx.fillRect(mid - Math.max(5, 3 * s), (y1 + y2) / 2 - hl / 2, hw, hl);
        ctx.fillRect(mid + Math.max(2.5, 1.8 * s), (y1 + y2) / 2 - hl / 2, hw, hl);
      }
    } else if (f === 'tiroirs') {
      const n = Math.max(1, el.drawers || 3);
      ctx.strokeRect(x1 + i, y1 + i, w - 2 * i, h - 2 * i);
      for (let k = 1; k < n; k++) line(ctx, x1 + i, y1 + (h * k) / n, x2 - i, y1 + (h * k) / n);
      if (el.handle !== false) {
        ctx.fillStyle = colored ? '#5b5346' : PAL.tech;
        const hw = Math.min(w * 0.4, Math.max(12, 20 * s));
        const hh = Math.max(2.5, 1.4 * s);
        for (let k = 0; k < n; k++) {
          const cy = y1 + (h * (k + 0.5)) / n;
          ctx.fillRect((x1 + x2) / 2 - hw / 2, cy - hh / 2, hw, hh);
        }
      }
    } else if (f === 'ouvert') {
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(x1 + i, y1 + i, w - 2 * i, h - 2 * i);
      ctx.setLineDash([]);
      const n = Math.max(0, el.shelves == null ? 2 : el.shelves);
      for (let k = 1; k <= n; k++) line(ctx, x1 + i, y1 + (h * k) / (n + 1), x2 - i, y1 + (h * k) / (n + 1));
    } else { /* façade fixe */
      ctx.strokeRect(x1 + i, y1 + i, w - 2 * i, h - 2 * i);
    }
  }

  /* Face avant simplifiée de l'électroménager */
  function drawApplianceFace(ctx, el, x1, y1, x2, y2) {
    ctx.strokeStyle = '#5c6670'; ctx.lineWidth = 1;
    if (el.type === 'four') {
      ctx.strokeRect(x1 + 5, y1 + 5, x2 - x1 - 10, y2 - y1 - 10);
      ctx.fillStyle = '#37404a';
      ctx.fillRect(x1 + 8, y1 + (y2 - y1) * 0.35, x2 - x1 - 16, (y2 - y1) * 0.45);
      ctx.fillStyle = '#5b5346';
      ctx.fillRect(x1 + 8, y1 + 8, x2 - x1 - 16, 3);
    } else if (el.type === 'frigo') {
      ctx.strokeRect(x1 + 4, y1 + 4, x2 - x1 - 8, y2 - y1 - 8);
      line(ctx, x1 + 5, (y1 + y2) / 2 - 4, x2 - 5, (y1 + y2) / 2 - 4);
      ctx.fillStyle = '#5b5346';
      ctx.fillRect(x2 - 12, y1 + 10, 3, (y2 - y1) * 0.3);
      ctx.fillRect(x2 - 12, (y1 + y2) / 2, 3, (y2 - y1) * 0.3);
    } else if (el.type === 'lave-linge' || el.type === 'lv') {
      ctx.strokeRect(x1 + 4, y1 + 4, x2 - x1 - 8, y2 - y1 - 8);
      ctx.beginPath();
      ctx.arc((x1 + x2) / 2, (y1 + y2) / 2 + 4, Math.min(x2 - x1, y2 - y1) * 0.28, 0, Math.PI * 2);
      ctx.stroke();
    } else if (el.type === 'micro-ondes') {
      ctx.strokeRect(x1 + 5, y1 + 5, x2 - x1 - 10, y2 - y1 - 10);
      ctx.fillStyle = '#37404a';
      ctx.fillRect(x1 + 8, y1 + 8, (x2 - x1) * 0.55, y2 - y1 - 16);
    } else if (el.type === 'hotte-aspirante') {
      line(ctx, x1 + 4, y2 - 5, x2 - 4, y2 - 5);
    }
  }

  /* ---------- Éléments ---------- */

  function drawUnitBox(ctx, el, p, mode, X, Y, s) {
    const S = p.settings, O = p.options;
    const tech = mode !== 'face';
    const h = effH(el, S), elev = effElev(el, S);
    const x1 = X(el.x), x2 = X(el.x + el.w);
    const yB = Y(elev), yT = Y(elev + h);
    const isApp = el.cat === 'electro';

    ctx.fillStyle = tech ? '#ffffff' : (el.color || FACADE_DEFAULT[el.cat] || '#dddddd');
    ctx.strokeStyle = tech ? PAL.tech : '#7c6f5d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.rect(x1, yT, x2 - x1, yB - yT);
    ctx.fill(); ctx.stroke();

    if (tech) {
      if (isApp) line(ctx, x1 + 2, yT + 2, x2 - 2, yB - 2);
      if (mode === 'techp' && O.portes) drawFacade(ctx, el, x1, yT, x2, yB, s, false);
    } else {
      if (el.cat === 'electro') drawApplianceFace(ctx, el, x1, yT, x2, yB);
      else if (O.portes) drawFacade(ctx, el, x1, yT, x2, yB, s, true);
    }
    if (O.noms) label(ctx, el.name, x1, yT, x2 - x1, tech);
  }

  function drawPlinth(ctx, el, p, X, Y, s) {
    const S = p.settings;
    ctx.fillStyle = PAL.plinth;
    ctx.fillRect(X(el.x), Y(S.plinthHeight), el.w * s, S.plinthHeight * s);
  }

  function drawHotte(ctx, el, p, mode, X, Y, s) {
    const S = p.settings, O = p.options;
    const elev = effElev(el, S), h = effH(el, S);
    const x1 = X(el.x), x2 = X(el.x + el.w);
    const yB = Y(elev), yT = Y(elev + h);
    ctx.fillStyle = mode === 'face' ? '#b9c1c9' : '#ffffff';
    ctx.strokeStyle = mode === 'face' ? '#6b7683' : PAL.tech;
    ctx.lineWidth = 1.2;
    const inset = (x2 - x1) * 0.22;
    ctx.beginPath();
    ctx.moveTo(x1, yB); ctx.lineTo(x1 + inset, yT);
    ctx.lineTo(x2 - inset, yT); ctx.lineTo(x2, yB);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    const ductH = Math.max(10 * s, 14);
    ctx.fillRect(x1 + (x2 - x1) * 0.38, yT - ductH, (x2 - x1) * 0.24, ductH);
    ctx.strokeRect(x1 + (x2 - x1) * 0.38, yT - ductH, (x2 - x1) * 0.24, ductH);
    if (O.noms) label(ctx, el.name, x1, yB - 16, x2 - x1, mode !== 'face');
  }

  function drawWorktop(ctx, p, mode, X, Y, s) {
    const S = p.settings;
    const wt = worktopExtent(p);
    if (!wt) return;
    const top = S.plinthHeight + S.baseHeight + S.worktopThickness;
    ctx.fillStyle = mode === 'face' ? PAL.worktop : '#ffffff';
    ctx.strokeStyle = mode === 'face' ? PAL.worktopLine : PAL.tech;
    ctx.lineWidth = 1.2;
    ctx.fillRect(X(wt.left), Y(top), (wt.right - wt.left) * s, S.worktopThickness * s);
    ctx.strokeRect(X(wt.left), Y(top), (wt.right - wt.left) * s, S.worktopThickness * s);
  }

  /* Évier et plaque : découpes dessinées sur le plan de travail */
  function drawCutouts(ctx, p, mode, X, Y, s) {
    const S = p.settings;
    const top = S.plinthHeight + S.baseHeight + S.worktopThickness;
    const y = Y(top);
    for (const el of p.elements) {
      if (!el.cutout) continue;
      const cx1 = X(el.x + 4), cx2 = X(el.x + el.w - 4);
      ctx.strokeStyle = mode === 'face' ? '#55503f' : PAL.tech;
      ctx.fillStyle = mode === 'face' ? '#9aa5ad' : 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 1;
      if (el.type === 'evier') {
        const bh = Math.max(3, 2.2 * s);
        ctx.beginPath();
        roundRectPath(ctx, cx1, y - bh, cx2 - cx1, bh + Math.max(2, 1.5 * s), 3);
        ctx.fill(); ctx.stroke();
        /* robinet */
        const tx = X(el.x + el.w - 8);
        const tr = Math.max(2, 1.5 * s);
        ctx.beginPath(); ctx.arc(tx, y - Math.max(6, 6 * s), tr, 0, Math.PI * 2); ctx.stroke();
        line(ctx, tx, y - Math.max(4.5, 4.5 * s), tx, y);
      } else {
        /* plaque : rectangle + 4 foyers */
        const ph = Math.max(3, 2 * s);
        ctx.strokeRect(cx1, y - ph, cx2 - cx1, ph + Math.max(2, 1.5 * s));
        const r = Math.max(3, 4.5 * s);
        const cy = y - Math.max(1.5, s);
        for (const fx of [0.28, 0.72]) {
          for (const fz of [-1.4, 1.4]) {
            ctx.beginPath();
            ctx.arc(X(el.x + el.w * fx), cy + fz * s, r, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }
  }

  /* Arrivées techniques : cercle coloré + symbole (+ nom si affiché) */
  function drawPoints(ctx, p, mode, X, Y, showNames) {
    for (const pt of p.points) {
      const t = POINT_TYPES[pt.type] || { label: pt.type, color: '#666666', sym: '?' };
      const x = X(pt.x), y = Y(pt.h);
      ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = t.color; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px system-ui, Arial';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t.sym, x, y);
      if (showNames) {
        ctx.font = '9.5px system-ui, Arial';
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#334155';
        ctx.fillText(t.label, x + 11, y);
      }
    }
  }

  /* ---------- Vue de face (aussi utilisée pour les vues techniques) ---------- */

  function drawFace(ctx, cw, ch, p, ui, mode) {
    const S = p.settings, O = p.options;
    const tr = ui.tr, s = tr.s;
    const tech = mode !== 'face';
    const X = cm => tr.ox + cm * s;
    const Y = cm => tr.oy - cm * s;

    ctx.fillStyle = tech ? '#ffffff' : PAL.bg;
    ctx.fillRect(0, 0, cw, ch);

    /* Mur et sol */
    ctx.fillStyle = tech ? '#ffffff' : PAL.wall;
    ctx.fillRect(X(0), Y(S.ceilingHeight), S.wallLength * s, S.ceilingHeight * s);
    ctx.strokeStyle = PAL.wallLine; ctx.lineWidth = 1;
    ctx.strokeRect(X(0), Y(S.ceilingHeight), S.wallLength * s, S.ceilingHeight * s);
    ctx.strokeStyle = PAL.floor; ctx.lineWidth = Math.max(2, 1.5 * s);
    line(ctx, X(-4), tr.oy, X(S.wallLength + 4), tr.oy);
    ctx.lineWidth = 1;

    const row = floorRow(p).filter(e => visibleEl(e, O));
    const wt = worktopExtent(p);
    const wtTop = S.plinthHeight + S.baseHeight + S.worktopThickness;

    /* Crédence (derrière les meubles) */
    if (O.credence && wt && S.splashbackHeight > 0) {
      ctx.fillStyle = tech ? '#ffffff' : PAL.credence;
      ctx.fillRect(X(wt.left), Y(wtTop + S.splashbackHeight), (wt.right - wt.left) * s, S.splashbackHeight * s);
      ctx.strokeStyle = PAL.wallLine;
      ctx.strokeRect(X(wt.left), Y(wtTop + S.splashbackHeight), (wt.right - wt.left) * s, S.splashbackHeight * s);
    }

    /* Plinthes */
    if (O.plinthes) {
      for (const el of row) {
        if (el.cat === 'bas' || el.cat === 'colonne') drawPlinth(ctx, el, p, X, Y, s);
      }
    }

    /* Meubles hauts puis rangée basse (devant) */
    for (const el of wallRow(p)) {
      if (el.type === 'hotte' || el.type === 'hotte-aspirante') drawHotte(ctx, el, p, mode, X, Y, s);
      else drawUnitBox(ctx, el, p, mode, X, Y, s);
    }
    for (const el of row) drawUnitBox(ctx, el, p, mode, X, Y, s);

    /* Plan de travail, électroménager encastré et découpes */
    if (O.planTravail) drawWorktop(ctx, p, mode, X, Y, s);
    for (const el of p.elements) {
      /* hotte-aspirante déjà dessinée dans la rangée haute */
      if (el.overlay && !el.cutout && el.type !== 'hotte-aspirante') drawUnitBox(ctx, el, p, mode, X, Y, s);
    }
    if (O.planTravail) drawCutouts(ctx, p, mode, X, Y, s);

    /* Arrivées techniques et sélection */
    drawPoints(ctx, p, mode, X, Y, O.noms);
    drawSelection(ctx, p, ui, X, Y, s);

    if (O.cotes) drawCotesFace(ctx, cw, ch, p, tr, s, X, Y, row, wt, wtTop);
  }

  function drawSelection(ctx, p, ui, X, Y, s) {
    const S = p.settings;
    const el = p.elements.find(e => e.id === ui.selectedId);
    if (el) {
      const h = effH(el, S), elev = effElev(el, S);
      const x1 = X(el.x), x2 = X(el.x + el.w);
      const yT = Y(elev + h), yB = Y(elev);
      ctx.strokeStyle = PAL.sel; ctx.lineWidth = 2;
      ctx.strokeRect(x1 - 2, yT - 2, x2 - x1 + 4, yB - yT + 4);
      ctx.fillStyle = PAL.sel;
      for (const hx of [x1, x2]) ctx.fillRect(hx - 3, (yT + yB) / 2 - 3, 6, 6);
    }
    const pt = p.points.find(q => q.id === ui.selectedPointId);
    if (pt) {
      ctx.strokeStyle = PAL.sel; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(pt.x), Y(pt.h), 11, 0, Math.PI * 2); ctx.stroke();
    }
  }

  /* ---------- Cotes de la vue de face ---------- */

  function drawCotesFace(ctx, cw, ch, p, tr, s, X, Y, row, wt, wtTop) {
    const S = p.settings;
    const col = PAL.cote;
    const sorted = [...row].sort((a, b) => a.x - b.x);

    /* Chaîne des largeurs sous le sol */
    const y1 = tr.oy + 22;
    for (const el of sorted) dimH(ctx, X(el.x), X(el.x + el.w), y1, Math.round(el.w) + '', col);

    /* Chaîne des espaces libres */
    const y2 = y1 + 20;
    let prev = 0;
    const gaps = [];
    for (const el of sorted) {
      if (el.x - prev > 0.5) gaps.push([prev, el.x]);
      prev = el.x + el.w;
    }
    if (S.wallLength - prev > 0.5) gaps.push([prev, S.wallLength]);
    for (const g of gaps) dimH(ctx, X(g[0]), X(g[1]), y2, Math.round(g[1] - g[0]) + ' libre', PAL.ok);

    /* Chaîne des positions depuis la gauche */
    const y3 = y2 + 20;
    const bounds = new Set([0, S.wallLength]);
    for (const el of sorted) { bounds.add(Math.round(el.x)); bounds.add(Math.round(el.x + el.w)); }
    const bs = Array.from(bounds).sort((a, b) => a - b);
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    line(ctx, X(0), y3 - 6, X(S.wallLength), y3 - 6);
    ctx.fillStyle = col; ctx.font = '10px system-ui, Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    for (const b of bs) {
      line(ctx, X(b), y3 - 9, X(b), y3 - 3);
      ctx.fillText(b + '', X(b), y3 - 10);
    }
    ctx.textAlign = 'left';
    ctx.fillText('positions (cm)', X(0), y3 + 8);

    /* Longueur totale du mur */
    dimH(ctx, X(0), X(S.wallLength), y3 + 26, 'Mur : ' + S.wallLength + ' cm', col);

    /* Chaîne des largeurs des meubles hauts, au-dessus */
    const wr = wallRow(p).filter(e => visibleEl(e, p.options)).sort((a, b) => a.x - b.x);
    if (wr.length) {
      const tops = wr.map(e => Y(effElev(e, S) + effH(e, S)));
      const yw = Math.min.apply(null, tops) - 34;
      for (const el of wr) dimH(ctx, X(el.x), X(el.x + el.w), yw, Math.round(el.w) + '', col);
      dimH(ctx, X(0), X(S.wallLength), yw - 20, 'Mur : ' + S.wallLength + ' cm', col);
    } else {
      dimH(ctx, X(0), X(S.wallLength), Y(S.ceilingHeight) - 24, 'Mur : ' + S.wallLength + ' cm', col);
    }

    /* Chaîne verticale à gauche : plinthe, caissons, plan, espace, hauts, reste */
    const bands = [[0, S.plinthHeight, 'Plinthe ' + S.plinthHeight]];
    const last = bands[bands.length - 1];
    if (row.some(e => e.cat === 'bas' || e.cat === 'colonne')) {
      bands.push([S.plinthHeight, S.plinthHeight + S.baseHeight, 'Caissons ' + S.baseHeight]);
    }
    if (wt && p.options.planTravail) {
      bands.push([S.plinthHeight + S.baseHeight, wtTop, 'Plan ' + S.worktopThickness]);
    }
    const wallCabinets = wr.filter(e => e.cat === 'haut');
    if (wt && wallCabinets.length) {
      bands.push([wtTop, wtTop + S.worktopGap, 'Espace ' + S.worktopGap]);
      const hMax = Math.max.apply(null, wallCabinets.map(e => effH(e, S)));
      bands.push([wtTop + S.worktopGap, wtTop + S.worktopGap + hMax, 'Hauts ' + Math.round(hMax)]);
    }
    const topY = bands[bands.length - 1][1];
    const reste = S.ceilingHeight - topY;
    if (reste > 3) bands.push([topY, S.ceilingHeight, 'Reste ' + Math.round(reste)]);
    for (const b of bands) dimV(ctx, 26, Y(b[0]), Y(b[1]), b[2], col);

    /* À droite : hauteur du plan et hauteur sous plafond */
    let rx = cw - 30;
    if (wt && p.options.planTravail) {
      dimV(ctx, rx, Y(wtTop), tr.oy, 'Plan à ' + wtTop + ' cm', col);
      rx -= 28;
    }
    dimV(ctx, rx, Y(S.ceilingHeight), tr.oy, S.ceilingHeight + ' cm', col);

    /* Hauteur de chaque colonne, à côté de celle-ci */
    for (const el of row.filter(e => e.cat === 'colonne')) {
      const elev = effElev(el, S), h = effH(el, S);
      dimV(ctx, X(el.x + el.w) + 8, Y(elev + h), Y(elev), Math.round(h) + '', col);
    }
  }

  /* ---------- Vue de dessus ---------- */

  function drawTop(ctx, cw, ch, p, ui) {
    const S = p.settings, O = p.options;
    const tr = ui.tr, s = tr.s;
    const X = cm => tr.ox + cm * s;
    const Yd = t => tr.oy + t * s; /* t = distance depuis le mur */

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);

    /* Mur */
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(X(0), tr.oy - 8, S.wallLength * s, 8);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(X(0), tr.oy - 8, S.wallLength * s, 8);

    const row = floorRow(p).filter(e => visibleEl(e, O));
    const wt = worktopExtent(p);
    const dBase = S.baseDepth, dWall = S.wallDepth, ovh = S.worktopOverhang;

    /* Plan de travail */
    if (O.planTravail && wt) {
      ctx.fillStyle = PAL.worktop;
      ctx.fillRect(X(wt.left), Yd(0), (wt.right - wt.left) * s, (dBase + ovh) * s);
      ctx.strokeStyle = PAL.worktopLine; ctx.lineWidth = 1.2;
      ctx.strokeRect(X(wt.left), Yd(0), (wt.right - wt.left) * s, (dBase + ovh) * s);
    }

    /* Rangée basse */
    for (const el of row) {
      const d = Math.min(effD(el, S), dBase);
      ctx.fillStyle = el.color || FACADE_DEFAULT[el.cat] || '#cccccc';
      ctx.fillRect(X(el.x), Yd(0), el.w * s, d * s);
      ctx.strokeStyle = '#7c6f5d'; ctx.lineWidth = 1;
      ctx.strokeRect(X(el.x), Yd(0), el.w * s, d * s);
      if (O.noms) label(ctx, el.name, X(el.x), Yd(0) + 2, el.w * s, false);
    }

    /* Découpes évier / plaque */
    for (const el of p.elements) {
      if (!el.cutout) continue;
      const cx1 = X(el.x + 4), cx2 = X(el.x + el.w - 4);
      const cy = Yd(dBase * 0.55);
      ctx.strokeStyle = '#55503f'; ctx.lineWidth = 1;
      if (el.type === 'evier') {
        ctx.fillStyle = 'rgba(120, 170, 210, 0.5)';
        ctx.beginPath();
        roundRectPath(ctx, cx1, cy, cx2 - cx1, (dBase * 0.35) * s, 3);
        ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(X(el.x + el.w / 2), Yd(dBase * 0.15), Math.max(2, 2 * s), 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.strokeRect(cx1, cy - (dBase * 0.2) * s, cx2 - cx1, (dBase * 0.4) * s);
        const r = Math.max(3, 5 * s);
        for (const fx of [0.32, 0.68]) {
          for (const fz of [-0.5, 0.5]) {
            ctx.beginPath();
            ctx.arc(X(el.x + el.w * fx), cy + fz * (dBase * 0.18) * s, r, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    /* Meubles hauts : en pointillés, ils masquent la vue du dessus */
    for (const el of wallRow(p)) {
      if (!visibleEl(el, O)) continue;
      const d = Math.min(effD(el, S), dWall);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.strokeStyle = '#64748b';
      ctx.setLineDash([5, 3]); ctx.lineWidth = 1;
      ctx.fillRect(X(el.x), Yd(0), el.w * s, d * s);
      ctx.strokeRect(X(el.x), Yd(0), el.w * s, d * s);
      ctx.setLineDash([]);
      if (O.noms) label(ctx, el.name, X(el.x), Yd(d) - 14, el.w * s, false);
    }

    /* Arrivées techniques projetées sur le mur */
    for (const pt of p.points) {
      const t = POINT_TYPES[pt.type] || { color: '#666666' };
      ctx.beginPath(); ctx.arc(X(pt.x), tr.oy - 16, 6, 0, Math.PI * 2);
      ctx.fillStyle = t.color; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
    }

    /* Cotes */
    if (O.cotes) {
      const col = PAL.cote;
      const yc = Yd(dBase + ovh) + 22;
      for (const el of [...row].sort((a, b) => a.x - b.x)) {
        dimH(ctx, X(el.x), X(el.x + el.w), yc, Math.round(el.w) + '', col);
      }
      dimH(ctx, X(0), X(S.wallLength), yc + 24, 'Mur : ' + S.wallLength + ' cm', col);

      let rx = X(S.wallLength) + 26;
      dimV(ctx, rx, Yd(0), Yd(dWall), 'Hauts ' + dWall, col);
      dimV(ctx, rx + 24, Yd(0), Yd(dBase), 'Bas ' + dBase, col);
      dimV(ctx, rx + 48, Yd(0), Yd(dBase + ovh), 'Plan ' + (dBase + ovh), col);
    }
  }

  /* ---------- Vue isométrique (pseudo-3D) ---------- */

  /*
   * Projection oblique : la profondeur t (0 = devant, d = contre le mur)
   * décale le point vers le haut-droite. On voit donc la face avant,
   * le dessus et le flanc droit de chaque caisson.
   */
  function box3(ctx, P, x, w, z0, z1, t0, t1, fill) {
    const A = P(x, z0, t0), B = P(x + w, z0, t0), C = P(x + w, z1, t0), D = P(x, z1, t0);
    const A2 = P(x, z0, t1), B2 = P(x + w, z0, t1), C2 = P(x + w, z1, t1), D2 = P(x, z1, t1);
    poly(ctx, [B, B2, C2, C], shade(fill, 0.82), '#6b6250'); /* flanc droit */
    poly(ctx, [D, C, C2, D2], shade(fill, 1.12), '#6b6250'); /* dessus */
    poly(ctx, [A, B, C, D], fill, '#6b6250');                /* face avant */
  }

  function drawIso(ctx, cw, ch, p, ui) {
    const S = p.settings, O = p.options;
    const tr = ui.tr, s = tr.s;
    const dMax = S.baseDepth + S.worktopOverhang;
    const KX = 0.55, KY = 0.45;
    const P = (x, z, t) => [tr.ox + (x + t * KX) * s, tr.oy - (z + t * KY) * s];

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);

    const wallT = dMax + 2;

    /* Mur et sol */
    poly(ctx, [P(0, 0, wallT), P(S.wallLength, 0, wallT), P(S.wallLength, S.ceilingHeight, wallT), P(0, S.ceilingHeight, wallT)], PAL.wall, PAL.wallLine);
    poly(ctx, [P(0, 0, 0), P(S.wallLength, 0, 0), P(S.wallLength, 0, wallT), P(0, 0, wallT)], '#e8edf2', '#cbd5e1');

    const row = floorRow(p).filter(e => visibleEl(e, O));
    const wt = worktopExtent(p);
    const wtTop = S.plinthHeight + S.baseHeight + S.worktopThickness;

    /* Crédence sur le mur */
    if (O.credence && wt && S.splashbackHeight > 0) {
      poly(ctx,
        [P(wt.left, wtTop, wallT), P(wt.right, wtTop, wallT),
         P(wt.right, wtTop + S.splashbackHeight, wallT), P(wt.left, wtTop + S.splashbackHeight, wallT)],
        PAL.credence, PAL.wallLine);
    }

    /* Plinthes */
    if (O.plinthes) {
      for (const el of row) {
        if (el.cat === 'bas' || el.cat === 'colonne') {
          box3(ctx, P, el.x, el.w, 0, S.plinthHeight, 0, S.baseDepth, PAL.plinth);
        }
      }
    }

    /* Meubles hauts */
    for (const el of wallRow(p)) {
      const fill = el.color || FACADE_DEFAULT.haut;
      if (el.type === 'hotte' || el.type === 'hotte-aspirante') {
        box3(ctx, P, el.x, el.w, effElev(el, S), effElev(el, S) + effH(el, S), 0, S.wallDepth * 0.6, '#b9c1c9');
      } else {
        box3(ctx, P, el.x, el.w, effElev(el, S), effElev(el, S) + effH(el, S), 0, effD(el, S), fill);
      }
    }

    /* Rangée basse */
    for (const el of row) {
      const fill = el.color || FACADE_DEFAULT[el.cat] || '#cccccc';
      box3(ctx, P, el.x, el.w, S.plinthHeight, S.plinthHeight + effH(el, S), 0, Math.min(effD(el, S), S.baseDepth), fill);
    }

    /* Plan de travail (avec débord avant) */
    if (O.planTravail && wt) {
      box3(ctx, P, wt.left, wt.right - wt.left, wtTop, wtTop + S.worktopThickness, -S.worktopOverhang, dMax, PAL.worktop);
    }

    /* Électroménager encastré et découpes */
    for (const el of p.elements) {
      if (el.overlay && !el.cutout && el.type !== 'hotte-aspirante') {
        box3(ctx, P, el.x, el.w, effElev(el, S), effElev(el, S) + effH(el, S), 0, effD(el, S) * 0.5, el.color || FACADE_DEFAULT.electro);
      }
    }
    for (const el of p.elements) {
      if (!el.cutout) continue;
      const z = wtTop;
      const [ex, ey] = P(el.x + el.w * 0.3, z + 0.2, S.baseDepth * 0.5);
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(3, 4 * s), 0, Math.PI * 2);
      ctx.fillStyle = el.type === 'evier' ? 'rgba(120, 170, 210, 0.7)' : '#55503f';
      ctx.fill();
    }

    /* Arrivées techniques sur le mur */
    for (const pt of p.points) {
      const t = POINT_TYPES[pt.type] || { color: '#666666' };
      const [x, y] = P(pt.x, pt.h, wallT);
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = t.color; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
    }

    /* Noms */
    if (O.noms) {
      ctx.font = '10px system-ui, Arial';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      for (const el of [...row, ...wallRow(p)]) {
        const [x, y] = P(el.x, effElev(el, S) + effH(el, S), 0);
        ctx.fillText(el.name, x + 3, y - 2);
      }
    }
  }

  /* ---------- Ajustement de la vue (fit) ---------- */

  function fit(cw, ch, p, view) {
    const S = p.settings;
    let s, ox, oy;
    if (view === 'dessus') {
      const mh = S.baseDepth + S.worktopOverhang + 8;
      s = Math.min((cw - 130) / (S.wallLength + 8), (ch - 130) / mh);
      ox = Math.max(40, (cw - S.wallLength * s) / 2);
      oy = 50;
    } else if (view === 'iso') {
      const dMax = S.baseDepth + S.worktopOverhang;
      const mw = S.wallLength + dMax * 0.55 + 8;
      const mh = S.ceilingHeight + dMax * 0.45 + 8;
      s = Math.min((cw - 90) / mw, (ch - 110) / mh);
      ox = (cw - (S.wallLength + dMax * 0.55) * s) / 2;
      oy = ch - 55;
    } else {
      s = Math.min((cw - 120) / (S.wallLength + 8), (ch - 155) / (S.ceilingHeight + 8));
      ox = Math.max(46, (cw - S.wallLength * s) / 2);
      oy = ch - 100; /* laisse la place aux chaînes de cotes sous le sol */
    }
    return { s: s, s0: s, ox: ox, oy: oy, view: view };
  }

  /* ---------- Entrée principale ---------- */

  function draw(canvas, p, ui) {
    const inDom = !!canvas.clientWidth;
    const dpr = inDom ? (window.devicePixelRatio || 1) : 1;
    const cw = canvas.clientWidth || canvas.width;
    const ch = canvas.clientHeight || canvas.height;

    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!ui.tr || ui.needFit || ui.tr.view !== ui.view) {
      ui.tr = fit(cw, ch, p, ui.view);
      ui.needFit = false;
    }

    if (ui.view === 'dessus') drawTop(ctx, cw, ch, p, ui);
    else if (ui.view === 'iso') drawIso(ctx, cw, ch, p, ui);
    else if (ui.view === 'tech') drawFace(ctx, cw, ch, p, ui, 'tech');
    else if (ui.view === 'tech-portes') drawFace(ctx, cw, ch, p, ui, 'techp');
    else drawFace(ctx, cw, ch, p, ui, 'face');
  }

  /* ---------- Tests de clic (édition dans les vues de face/technique) ---------- */

  function hitTest(p, ui, mx, my) {
    const tr = ui.tr;
    if (!tr || tr.view === 'iso' || tr.view === 'dessus') return null;
    const S = p.settings;

    /* Arrivées techniques d'abord (cercles plus petits que les meubles) */
    for (let i = p.points.length - 1; i >= 0; i--) {
      const pt = p.points[i];
      const dx = mx - (tr.ox + pt.x * tr.s);
      const dy = my - (tr.oy - pt.h * tr.s);
      if (dx * dx + dy * dy <= 121) return { kind: 'point', id: pt.id };
    }

    const els = p.elements.filter(e => visibleEl(e, p.options));
    for (let i = els.length - 1; i >= 0; i--) {
      const el = els[i];
      const h = effH(el, S), elev = effElev(el, S);
      const yB = tr.oy - elev * tr.s;
      let yT = tr.oy - (elev + h) * tr.s;
      if (el.cutout) yT = yB - 14; /* zone cliquable élargie pour évier/plaque */
      const x1 = tr.ox + el.x * tr.s;
      const x2 = x1 + el.w * tr.s;
      if (mx >= x1 - 2 && mx <= x2 + 2 && my >= yT - 2 && my <= yB + 2) {
        return { kind: 'el', id: el.id };
      }
    }
    return null;
  }

  /* Bord de l'élément sélectionné proche du curseur : 'l' | 'r' | null */
  function edgeHit(p, ui, mx, my) {
    const el = p.elements.find(e => e.id === ui.selectedId);
    if (!el || el.cutout) return null;
    const tr = ui.tr;
    if (!tr) return null;
    const S = p.settings;
    const elev = effElev(el, S), h = effH(el, S);
    const yT = tr.oy - (elev + h) * tr.s;
    const yB = tr.oy - elev * tr.s;
    if (my < yT - 6 || my > yB + 6) return null;
    const x1 = tr.ox + el.x * tr.s;
    const x2 = x1 + el.w * tr.s;
    if (Math.abs(mx - x1) <= 7) return 'l';
    if (Math.abs(mx - x2) <= 7) return 'r';
    return null;
  }

  /* API publique */
  return {
    draw: draw,
    fit: fit,
    hitTest: hitTest,
    edgeHit: edgeHit,
    autoElev: autoElev,
    autoH: autoH,
    autoD: autoD,
    effElev: effElev,
    effH: effH,
    effD: effD,
    floorRow: floorRow,
    wallRow: wallRow,
    worktopExtent: worktopExtent
  };
})();
