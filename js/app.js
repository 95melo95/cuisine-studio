'use strict';
/* ==========================================================================
   Cuisine Studio — câblage de l'interface : panneaux, interactions canvas
   (déplacement, redimensionnement, zoom, panoramique), exports et fiche.
   ========================================================================== */

(function () {

  const $ = sel => document.querySelector(sel);
  const canvasEl = $('#plan');

  /* ---------- État global de l'interface ---------- */
  let project = null;
  const ui = {
    view: 'face',
    selectedId: null,
    selectedPointId: null,
    tr: null,
    needFit: true
  };
  let saveTimer = null;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const snap = v => Math.round(v); /* précision au centimètre */

  /* ---------- Définitions des panneaux ---------- */

  const SETTINGS_DEFS = [
    ['wallLength', 'Longueur du mur', 100, 1000],
    ['ceilingHeight', 'Hauteur sous plafond', 180, 400],
    ['baseDepth', 'Profondeur meubles bas', 30, 90],
    ['wallDepth', 'Profondeur meubles hauts', 15, 60],
    ['baseHeight', 'Hauteur des caissons bas', 50, 90],
    ['worktopThickness', 'Épaisseur du plan', 2, 12],
    ['plinthHeight', 'Hauteur de la plinthe', 5, 25],
    ['splashbackHeight', 'Hauteur de la crédence', 0, 80],
    ['worktopGap', 'Espace plan / hauts', 30, 90],
    ['worktopOverhang', 'Débord du plan', 0, 15]
  ];

  const OPTION_DEFS = [
    ['cotes', 'Cotes'],
    ['noms', 'Noms des éléments'],
    ['portes', 'Portes'],
    ['plinthes', 'Plinthes'],
    ['planTravail', 'Plan de travail'],
    ['credence', 'Crédence'],
    ['fileurs', 'Fileurs']
  ];

  const GROUPS = [
    ['Meubles bas', d => d.cat === 'bas'],
    ['Meubles hauts', d => d.cat === 'haut'],
    ['Colonnes', d => d.cat === 'colonne'],
    ['Électroménager', d => d.cat === 'electro']
  ];

  /* ---------- Utilitaires UI ---------- */

  function showToast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { t.hidden = true; }, 2200);
  }

  /* Rendu global : canvas + avertissements + sauvegarde automatique */
  function render() {
    Render.draw(canvasEl, project, ui);
    updateWarnings();
    if (ui.tr) $('#zoomVal').textContent = Math.round((ui.tr.s / ui.tr.s0) * 100) + ' %';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveCurrent(project), 300);
  }

  /* ---------- Panneau gauche : onglet Pièce ---------- */

  function buildPieceTab() {
    const host = $('#tab-piece');
    let html = '<h3>Projet</h3>';
    html += '<div class="field"><label>Client</label><input type="text" id="p-client" value="' + esc(project.client) + '"></div>';
    html += '<div class="field"><label>Adresse du chantier</label><input type="text" id="p-address" value="' + esc(project.address) + '"></div>';
    html += '<div class="field"><label>Date</label><input type="date" id="p-date" value="' + esc(project.date) + '"></div>';
    html += '<h3>Pièce et meubles (cm)</h3>';
    for (const [key, lab, min, max] of SETTINGS_DEFS) {
      html += '<div class="field"><label>' + lab + '</label>' +
        '<input type="number" data-setting="' + key + '" min="' + min + '" max="' + max + '" step="1" value="' + project.settings[key] + '"></div>';
    }
    html += '<h3>Remarques du poseur</h3>';
    html += '<textarea id="f-remarks" placeholder="Observations pour le chantier…">' + esc(project.remarks) + '</textarea>';
    host.innerHTML = html;

    host.querySelectorAll('input[data-setting]').forEach(inp => {
      inp.addEventListener('change', () => {
        const v = clamp(parseFloat(inp.value) || 0, parseFloat(inp.min), parseFloat(inp.max));
        inp.value = v;
        project.settings[inp.dataset.setting] = v;
        ui.needFit = true;
        render();
      });
    });
    $('#p-client').addEventListener('input', e => { project.client = e.target.value; });
    $('#p-address').addEventListener('input', e => { project.address = e.target.value; });
    $('#p-date').addEventListener('input', e => { project.date = e.target.value; });
    $('#f-remarks').addEventListener('input', e => { project.remarks = e.target.value; });
  }

  /* ---------- Panneau gauche : onglet Éléments ---------- */

  function buildElementsTab() {
    const host = $('#tab-elements');
    let html = '';
    for (const [title, filter] of GROUPS) {
      html += '<div class="cat-group"><h3>' + title + '</h3><div class="cat-grid">';
      for (const def of CATALOG.filter(filter)) {
        html += '<button data-type="' + def.type + '" data-w="' + def.w + '">' + esc(def.label) + '</button>';
      }
      html += '</div></div>';
    }
    host.innerHTML = html;

    host.querySelectorAll('button[data-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        const def = CATALOG.find(d => d.type === btn.dataset.type && d.w === parseFloat(btn.dataset.w));
        addElement(def);
      });
    });
  }

  /* Cherche la première position libre pour un élément de largeur w */
  function findFreeX(row, w) {
    const S = project.settings;
    const sorted = [...row].sort((a, b) => a.x - b.x);
    let x = 0;
    for (const e of sorted) {
      if (x + w <= e.x + 0.01) return x;
      if (e.x + e.w > x) x = e.x + e.w;
    }
    if (x + w <= S.wallLength) return x;
    return clamp(S.wallLength - w, 0, Math.max(0, S.wallLength - w));
  }

  function addElement(def) {
    const S = project.settings;
    const overlay = !!def.overlay;
    const row = Render.floorRow(project);
    let x;
    if (overlay) {
      /* posé/encastré : aligné sur le dernier meuble au sol */
      const sorted = [...row].sort((a, b) => a.x - b.x);
      x = sorted.length ? sorted[sorted.length - 1].x : 0;
    } else {
      x = findFreeX(row, def.w);
    }
    const el = makeElement(def, clamp(x, 0, Math.max(0, S.wallLength - def.w)), S);
    project.elements.push(el);
    select(el.id);
    render();
    showToast(def.label + ' ajouté');
  }

  /* ---------- Panneau gauche : onglet Arrivées ---------- */

  function buildPointsTab() {
    const host = $('#tab-points');
    let html = '<h3>Ajouter une arrivée</h3><div class="cat-grid">';
    for (const [type, t] of Object.entries(POINT_TYPES)) {
      html += '<button data-pt="' + type + '"><span class="pt-dot" style="background:' + t.color + ';display:inline-block;margin-right:5px"></span>' + esc(t.label) + '</button>';
    }
    html += '</div><h3>Arrivées placées</h3><div id="ptList"></div>';
    host.innerHTML = html;

    host.querySelectorAll('button[data-pt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.pt;
        const S = project.settings;
        const last = project.points[project.points.length - 1];
        const x = clamp(last ? last.x + 25 : S.wallLength / 2, 0, S.wallLength);
        const pt = { id: uid(), type: type, x: Math.round(x), h: POINT_TYPES[type].h };
        project.points.push(pt);
        selectPoint(pt.id);
        render();
        showToast(t_label(type) + ' ajoutée');
      });
    });
    refreshPointsList();
  }

  const t_label = type => (POINT_TYPES[type] || {}).label || type;

  function refreshPointsList() {
    const host = $('#ptList');
    if (!host) return;
    if (!project.points.length) {
      host.innerHTML = '<p class="muted">Aucune arrivée placée.</p>';
      return;
    }
    host.innerHTML = '';
    for (const pt of [...project.points].sort((a, b) => a.x - b.x)) {
      const t = POINT_TYPES[pt.type] || { label: pt.type, color: '#666' };
      const div = document.createElement('div');
      div.className = 'pt-item' + (pt.id === ui.selectedPointId ? ' sel' : '');
      div.innerHTML = '<span class="pt-dot" style="background:' + t.color + '"></span>' +
        esc(t.label) + '<span class="pt-pos">x ' + Math.round(pt.x) + ' • h ' + Math.round(pt.h) + '</span>';
      div.addEventListener('click', () => { selectPoint(pt.id); render(); });
      host.appendChild(div);
    }
  }

  /* ---------- Panneau gauche : onglet Affichage ---------- */

  function buildAffichageTab() {
    const host = $('#tab-affichage');
    let html = '<h3>Calques de la vue</h3>';
    for (const [key, lab] of OPTION_DEFS) {
      html += '<label class="opt-row"><input type="checkbox" data-opt="' + key + '"' +
        (project.options[key] ? ' checked' : '') + '> ' + lab + '</label>';
    }
    html += '<h3>Raccourcis</h3><p class="muted" style="font-size:12px;line-height:1.6">' +
      'Flèches : déplacer l\u2019élément (Maj : ×10)<br>Suppr : supprimer • Ctrl+D : dupliquer<br>' +
      'Molette : zoom • Maj + molette : ×5<br>Glisser le fond : déplacer la vue</p>';
    host.innerHTML = html;

    host.querySelectorAll('input[data-opt]').forEach(inp => {
      inp.addEventListener('change', () => {
        project.options[inp.dataset.opt] = inp.checked;
        render();
      });
    });
  }

  /* ---------- Panneau droit : sélection ---------- */

  function select(id) {
    ui.selectedId = id;
    ui.selectedPointId = null;
    buildSelPanel();
    refreshPointsList();
  }

  function selectPoint(id) {
    ui.selectedPointId = id;
    ui.selectedId = null;
    buildSelPanel();
    refreshPointsList();
  }

  function buildSelPanel() {
    const host = $('#selBody');
    const S = project.settings;

    const el = project.elements.find(e => e.id === ui.selectedId);
    if (el) {
      const f = el.facade;
      host.innerHTML =
        '<h4>' + esc(el.name) + '</h4>' +
        '<div class="field"><label>Nom</label><input type="text" id="f-name" value="' + esc(el.name) + '"></div>' +
        '<div class="field"><label>Largeur (cm)</label><input type="number" id="f-w" min="2" max="400" value="' + Math.round(el.w) + '"></div>' +
        '<div class="field"><label>Hauteur (cm)</label><input type="number" id="f-h" min="0" max="300" value="' + Math.round(Render.effH(el, S)) + '"></div>' +
        '<div class="field"><label>Profondeur (cm)</label><input type="number" id="f-d" min="5" max="120" value="' + Math.round(Render.effD(el, S)) + '"></div>' +
        '<div class="field"><label>Position depuis la gauche (cm)</label><input type="number" id="f-x" min="0" max="' + S.wallLength + '" value="' + Math.round(el.x) + '"></div>' +
        '<div class="field"><label>Type de façade</label><select id="f-facade">' +
          Object.entries(FACADE_LABELS).map(([k, v]) =>
            '<option value="' + k + '"' + (k === f ? ' selected' : '') + '>' + v + '</option>').join('') +
        '</select></div>' +
        '<div class="field" id="row-drawers" ' + (f === 'tiroirs' ? '' : 'hidden') + '><label>Nombre de tiroirs</label>' +
          '<input type="number" id="f-drawers" min="1" max="6" value="' + (el.drawers || 3) + '"></div>' +
        '<div class="field" id="row-shelves"><label>Nombre d\u2019étagères</label>' +
          '<input type="number" id="f-shelves" min="0" max="6" value="' + (el.shelves == null ? 2 : el.shelves) + '"></div>' +
        '<div class="field" id="row-hinge" ' + (f === 'porte' ? '' : 'hidden') + '><label>Sens d\u2019ouverture</label>' +
          '<select id="f-hinge">' +
            '<option value="gauche"' + (el.hinge === 'gauche' ? ' selected' : '') + '>Charnières à gauche</option>' +
            '<option value="droite"' + (el.hinge === 'droite' ? ' selected' : '') + '>Charnières à droite</option>' +
          '</select></div>' +
        '<div class="field"><label>Couleur de la façade</label><input type="color" id="f-color" value="' + (el.color || '#e7dbc2') + '"></div>' +
        '<label class="opt-row"><input type="checkbox" id="f-handle"' + (el.handle !== false ? ' checked' : '') + '> Poignée visible</label>' +
        '<div class="sel-actions">' +
          '<button id="f-dup">Dupliquer</button>' +
          '<button id="f-auto">↺ Dimensions auto</button>' +
          '<button id="f-del" class="danger">Supprimer</button>' +
        '</div>';

      const upd = () => { render(); };
      $('#f-name').addEventListener('input', e => { el.name = e.target.value; upd(); });
      $('#f-w').addEventListener('input', e => { el.w = clamp(parseFloat(e.target.value) || el.w, 2, 400); upd(); });
      $('#f-h').addEventListener('input', e => { el.h = clamp(parseFloat(e.target.value) || 0, 0, 300); upd(); });
      $('#f-d').addEventListener('input', e => { el.d = clamp(parseFloat(e.target.value) || el.d, 5, 120); upd(); });
      $('#f-x').addEventListener('input', e => { el.x = clamp(parseFloat(e.target.value) || 0, 0, S.wallLength); upd(); });
      $('#f-drawers').addEventListener('input', e => { el.drawers = clamp(parseInt(e.target.value) || 3, 1, 6); upd(); });
      $('#f-shelves').addEventListener('input', e => { el.shelves = clamp(parseInt(e.target.value) || 0, 0, 6); upd(); });
      $('#f-facade').addEventListener('change', e => {
        el.facade = e.target.value;
        buildSelPanel(); /* affiche/masque tiroirs et charnières */
        upd();
      });
      $('#f-hinge').addEventListener('change', e => { el.hinge = e.target.value; upd(); });
      $('#f-color').addEventListener('input', e => { el.color = e.target.value; upd(); });
      $('#f-handle').addEventListener('change', e => { el.handle = e.target.checked; upd(); });
      $('#f-dup').addEventListener('click', () => duplicateSelected());
      $('#f-del').addEventListener('click', () => deleteSelected());
      $('#f-auto').addEventListener('click', () => { el.h = null; el.d = null; el.elev = null; buildSelPanel(); upd(); });
      return;
    }

    const pt = project.points.find(q => q.id === ui.selectedPointId);
    if (pt) {
      host.innerHTML =
        '<h4>Arrivée technique</h4>' +
        '<div class="field"><label>Type</label><select id="pt-type">' +
          Object.entries(POINT_TYPES).map(([k, v]) =>
            '<option value="' + k + '"' + (k === pt.type ? ' selected' : '') + '>' + v.label + '</option>').join('') +
        '</select></div>' +
        '<div class="field"><label>Position depuis la gauche (cm)</label><input type="number" id="pt-x" min="0" max="' + S.wallLength + '" value="' + Math.round(pt.x) + '"></div>' +
        '<div class="field"><label>Hauteur depuis le sol (cm)</label><input type="number" id="pt-h" min="0" max="' + S.ceilingHeight + '" value="' + Math.round(pt.h) + '"></div>' +
        '<div class="sel-actions"><button id="pt-del" class="danger">Supprimer</button></div>';

      $('#pt-type').addEventListener('change', e => { pt.type = e.target.value; render(); refreshPointsList(); });
      $('#pt-x').addEventListener('input', e => { pt.x = clamp(parseFloat(e.target.value) || 0, 0, S.wallLength); render(); });
      $('#pt-h').addEventListener('input', e => { pt.h = clamp(parseFloat(e.target.value) || 0, 0, S.ceilingHeight); render(); });
      $('#pt-del').addEventListener('click', () => {
        project.points = project.points.filter(q => q.id !== pt.id);
        select(null); render();
      });
      return;
    }

    host.innerHTML = '<p class="muted">Cliquez sur un élément ou une arrivée dans la vue de face pour le configurer.<br><br>' +
      'Ajoutez des éléments depuis l\u2019onglet « Éléments » à gauche.</p>';
  }

  /* Met à jour les champs position/largeur pendant le glisser */
  function syncSelFields() {
    const el = project.elements.find(e => e.id === ui.selectedId);
    if (!el) return;
    const fx = $('#f-x'), fw = $('#f-w');
    if (fx) fx.value = Math.round(el.x);
    if (fw) fw.value = Math.round(el.w);
  }

  function duplicateSelected() {
    const el = project.elements.find(e => e.id === ui.selectedId);
    if (!el) return;
    const copy = JSON.parse(JSON.stringify(el));
    copy.id = uid();
    copy.name = el.name;
    copy.x = clamp(el.x + el.w, 0, Math.max(0, project.settings.wallLength - el.w));
    project.elements.push(copy);
    select(copy.id);
    render();
  }

  function deleteSelected() {
    if (!ui.selectedId) return;
    project.elements = project.elements.filter(e => e.id !== ui.selectedId);
    select(null);
    render();
  }

  /* ---------- Avertissements ---------- */

  function updateWarnings() {
    const warns = runChecks(project);
    const count = $('#warnCount');
    count.textContent = warns.length;
    count.classList.toggle('zero', warns.length === 0);
    const list = $('#warnList');
    if (!warns.length) {
      list.innerHTML = '<li class="empty">Aucun problème détecté.</li>';
      return;
    }
    list.innerHTML = '';
    for (const w of warns) {
      const li = document.createElement('li');
      li.innerHTML = '<span class="lvl ' + w.level + '">' + (w.level === 'warn' ? '⚠' : 'ℹ') + '</span>' + esc(w.msg);
      if (w.elId) {
        li.addEventListener('click', () => { select(w.elId); render(); });
      }
      list.appendChild(li);
    }
  }

  /* ---------- Barre d'outils ---------- */

  function bindToolbar() {
    $('#projName').value = project.name;
    $('#projName').addEventListener('input', e => { project.name = e.target.value; });

    $('#viewTabs').querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.view = btn.dataset.view;
        ui.needFit = true;
        $('#viewTabs').querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
        render();
      });
    });

    $('#btnZoomIn').addEventListener('click', () => zoomAt(canvasEl.clientWidth / 2, canvasEl.clientHeight / 2, 1.25));
    $('#btnZoomOut').addEventListener('click', () => zoomAt(canvasEl.clientWidth / 2, canvasEl.clientHeight / 2, 0.8));
    $('#btnFit').addEventListener('click', () => { ui.needFit = true; render(); });

    $('#btnNew').addEventListener('click', () => {
      if (!confirm('Créer un nouveau projet ? Le projet actuel sera remplacé (enregistrez-le si besoin).')) return;
      project = newProject('Nouveau projet');
      afterProjectLoad();
      showToast('Nouveau projet créé');
    });

    $('#btnSave').addEventListener('click', () => {
      project.name = $('#projName').value || 'Projet sans nom';
      saveProjectNamed(project);
      refreshOpenList();
      showToast('Projet « ' + project.name + ' » enregistré dans le navigateur');
    });

    $('#selOpen').addEventListener('change', e => {
      const name = e.target.value;
      if (!name) return;
      const p = loadProjectNamed(name);
      if (p) {
        project = p;
        afterProjectLoad();
        showToast('Projet « ' + name + ' » ouvert');
      }
      e.target.value = '';
    });

    $('#btnExportJson').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (project.name || 'cuisine').replace(/[^\w\-À-ÿ ]+/g, '') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });

    $('#btnImportJson').addEventListener('click', () => $('#fileJson').click());
    $('#fileJson').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const p = JSON.parse(reader.result);
          if (!p.settings || !Array.isArray(p.elements)) throw new Error('format');
          project = p;
          afterProjectLoad();
          showToast('Projet importé : ' + (p.name || 'sans nom'));
        } catch (err) {
          alert('Fichier JSON invalide : impossible d\u2019importer ce projet.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('#btnExportPng').addEventListener('click', exportPNG);

    $('#btnFiche').addEventListener('click', () => {
      buildFiche(project);
      $('#ficheOverlay').hidden = false;
    });
    $('#btnCloseFiche').addEventListener('click', () => { $('#ficheOverlay').hidden = true; });
    $('#btnPrint').addEventListener('click', () => window.print());

    $('#warnToggle').addEventListener('click', () => $('#warnBar').classList.toggle('open'));

    /* Panneaux repliables (tablette) */
    $('#tglLeft').addEventListener('click', () => { $('#leftPanel').classList.toggle('open'); $('#rightPanel').classList.remove('open'); });
    $('#tglRight').addEventListener('click', () => { $('#rightPanel').classList.toggle('open'); $('#leftPanel').classList.remove('open'); });

    /* Onglets du panneau gauche */
    $('#leftTabs').querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        $('#leftTabs').querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
        for (const id of ['piece', 'elements', 'points', 'affichage']) {
          $('#tab-' + id).hidden = (btn.dataset.tab !== id);
        }
        if (btn.dataset.tab === 'points') refreshPointsList();
      });
    });
  }

  function refreshOpenList() {
    const sel = $('#selOpen');
    const names = Object.keys(listSaved()).sort();
    sel.innerHTML = '<option value="">Ouvrir…</option>' +
      names.map(n => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('');
  }

  function afterProjectLoad() {
    ui.selectedId = null;
    ui.selectedPointId = null;
    ui.needFit = true;
    $('#projName').value = project.name;
    buildPieceTab();
    refreshPointsList();
    buildSelPanel();
    refreshOpenList();
    render();
  }

  /* ---------- Zoom / panoramique ---------- */

  function zoomAt(mx, my, k) {
    if (!ui.tr) return;
    const s2 = clamp(ui.tr.s * k, ui.tr.s0 * 0.3, ui.tr.s0 * 6);
    const f = s2 / ui.tr.s;
    ui.tr.ox = mx - (mx - ui.tr.ox) * f;
    ui.tr.oy = my - (my - ui.tr.oy) * f;
    ui.tr.s = s2;
    render();
  }

  /* ---------- Interactions canvas ---------- */

  let drag = null;
  let spaceDown = false;

  function canvasPos(e) {
    const r = canvasEl.getBoundingClientRect();
    return { mx: e.clientX - r.left, my: e.clientY - r.top };
  }

  function bindCanvas() {
    canvasEl.addEventListener('pointerdown', e => {
      const { mx, my } = canvasPos(e);
      const hit = Render.hitTest(project, ui, mx, my);
      const edge = hit && hit.kind === 'el' ? Render.edgeHit(project, ui, mx, my) : null;

      if (e.button === 1 || spaceDown || (!hit && !edge)) {
        drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, ox: ui.tr.ox, oy: ui.tr.oy };
        if (!hit) { select(null); render(); }
      } else if (hit.kind === 'point') {
        selectPoint(hit.id);
        const pt = project.points.find(q => q.id === hit.id);
        drag = { mode: 'point', id: pt.id, startX: pt.x, startY: pt.h, mx0: mx, my0: my };
        render();
      } else {
        select(hit.id);
        const el = project.elements.find(q => q.id === hit.id);
        if (edge) {
          drag = { mode: 'resize', side: edge, id: el.id, origW: el.w, origX: el.x, mx0: mx };
        } else {
          drag = { mode: 'move', id: el.id, origX: el.x, mx0: mx };
        }
        render();
      }
      canvasEl.setPointerCapture(e.pointerId);
    });

    canvasEl.addEventListener('pointermove', e => {
      const { mx, my } = canvasPos(e);

      if (!drag) {
        /* curseur contextuel */
        const hit = Render.hitTest(project, ui, mx, my);
        const edge = hit && hit.kind === 'el' ? Render.edgeHit(project, ui, mx, my) : null;
        canvasEl.style.cursor = spaceDown ? 'grab' : edge ? 'ew-resize' : hit ? 'move' : 'grab';
        return;
      }

      if (drag.mode === 'pan') {
        ui.tr.ox = drag.ox + (e.clientX - drag.sx);
        ui.tr.oy = drag.oy + (e.clientY - drag.sy);
        render();
      } else if (drag.mode === 'move') {
        const el = project.elements.find(q => q.id === drag.id);
        if (!el) return;
        const step = e.shiftKey ? 10 : 1;
        const delta = (mx - drag.mx0) / ui.tr.s;
        el.x = clamp(Math.round((drag.origX + delta) / step) * step, 0, project.settings.wallLength);
        syncSelFields();
        render();
      } else if (drag.mode === 'resize') {
        const el = project.elements.find(q => q.id === drag.id);
        if (!el) return;
        if (drag.side === 'r') {
          el.w = clamp(snap(drag.origW + (mx - drag.mx0) / ui.tr.s), 2, project.settings.wallLength - el.x);
        } else {
          const newLeft = clamp(snap(drag.origX + (mx - drag.mx0) / ui.tr.s), 0, drag.origX + drag.origW - 2);
          el.x = newLeft;
          el.w = drag.origX + drag.origW - newLeft;
        }
        syncSelFields();
        render();
      } else if (drag.mode === 'point') {
        const pt = project.points.find(q => q.id === drag.id);
        if (!pt) return;
        pt.x = clamp(snap(drag.startX + (mx - drag.mx0) / ui.tr.s), 0, project.settings.wallLength);
        pt.h = clamp(snap(drag.startY - (my - drag.my0) / ui.tr.s), 0, project.settings.ceilingHeight);
        render();
      }
    });

    const endDrag = () => { drag = null; updateWarnings(); };
    canvasEl.addEventListener('pointerup', endDrag);
    canvasEl.addEventListener('pointercancel', endDrag);

    canvasEl.addEventListener('wheel', e => {
      e.preventDefault();
      const { mx, my } = canvasPos(e);
      const k = Math.pow(1.0015, -e.deltaY) * (e.shiftKey ? 5 : 1);
      zoomAt(mx, my, k);
    }, { passive: false });

    canvasEl.addEventListener('dblclick', e => {
      const { mx, my } = canvasPos(e);
      const hit = Render.hitTest(project, ui, mx, my);
      if (hit && hit.kind === 'el') duplicateSelectedById(hit.id);
    });
  }

  function duplicateSelectedById(id) {
    const el = project.elements.find(q => q.id === id);
    if (!el) return;
    const copy = JSON.parse(JSON.stringify(el));
    copy.id = uid();
    copy.x = clamp(el.x + el.w, 0, Math.max(0, project.settings.wallLength - el.w));
    project.elements.push(copy);
    select(copy.id);
    render();
  }

  /* ---------- Clavier ---------- */

  function bindKeys() {
    window.addEventListener('keydown', e => {
      const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if (e.code === 'Space' && !inField) { spaceDown = true; canvasEl.style.cursor = 'grab'; }

      if (inField) return;
      const el = project.elements.find(q => q.id === ui.selectedId);

      if ((e.key === 'Delete' || e.key === 'Backspace')) {
        if (ui.selectedId) { deleteSelected(); e.preventDefault(); }
        else if (ui.selectedPointId) {
          project.points = project.points.filter(q => q.id !== ui.selectedPointId);
          select(null); render(); e.preventDefault();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (ui.selectedId) { duplicateSelected(); e.preventDefault(); }
      } else if (el && e.key.startsWith('Arrow')) {
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft') el.x = clamp(el.x - step, 0, project.settings.wallLength);
        if (e.key === 'ArrowRight') el.x = clamp(el.x + step, 0, project.settings.wallLength);
        syncSelFields();
        render();
        e.preventDefault();
      } else if (e.key === 'Escape') {
        select(null); render();
      } else if (e.key === '+' || e.key === '=') {
        zoomAt(canvasEl.clientWidth / 2, canvasEl.clientHeight / 2, 1.15);
      } else if (e.key === '-') {
        zoomAt(canvasEl.clientWidth / 2, canvasEl.clientHeight / 2, 0.87);
      }
    });
    window.addEventListener('keyup', e => {
      if (e.code === 'Space') { spaceDown = false; canvasEl.style.cursor = 'grab'; }
    });
  }

  /* ---------- Export PNG de la vue actuelle ---------- */

  function exportPNG() {
    const cw = canvasEl.clientWidth || 1200;
    const ch = canvasEl.clientHeight || 800;
    const c = document.createElement('canvas');
    c.width = cw * 2;
    c.height = ch * 2;
    Render.draw(c, project, {
      view: ui.view, tr: null, needFit: true,
      selectedId: null, selectedPointId: null
    });
    const a = document.createElement('a');
    a.download = (project.name || 'cuisine') + '-' + ui.view + '.png';
    a.href = c.toDataURL('image/png');
    a.click();
    showToast('Image PNG exportée');
  }

  /* ---------- Démarrage ---------- */

  function init() {
    project = loadCurrent() || sampleProject();
    buildPieceTab();
    buildElementsTab();
    buildPointsTab();
    buildAffichageTab();
    bindToolbar();
    bindCanvas();
    bindKeys();
    buildSelPanel();
    refreshOpenList();
    $('#projName').value = project.name;

    new ResizeObserver(() => render()).observe($('#canvasWrap'));
    render();
  }

  init();
})();
