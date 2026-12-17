'use strict';
/* ==========================================================================
   État du projet : réglages par défaut, création d'éléments, exemple de
   départ et sauvegarde dans le navigateur (localStorage).
   ========================================================================== */

/* Réglages par défaut de la pièce (en centimètres) */
const DEFAULT_SETTINGS = {
  wallLength: 400,        // longueur du mur
  ceilingHeight: 250,     // hauteur sous plafond
  baseDepth: 60,          // profondeur des meubles bas
  wallDepth: 35,          // profondeur des meubles hauts
  baseHeight: 72,         // hauteur des caissons bas (hors plan)
  worktopThickness: 4,    // épaisseur du plan de travail
  plinthHeight: 15,       // hauteur de la plinthe
  splashbackHeight: 55,   // hauteur de la crédence
  worktopGap: 55,         // distance plan de travail -> meubles hauts
  worktopOverhang: 2      // débord du plan devant les meubles
};

/* Options d'affichage (cases à cocher) */
const DEFAULT_OPTIONS = {
  cotes: true,
  noms: true,
  portes: true,
  plinthes: true,
  planTravail: true,
  credence: true,
  fileurs: true
};

/* Identifiant unique */
let _uidCounter = 0;
function uid() {
  _uidCounter += 1;
  return 'e' + Date.now().toString(36) + '_' + _uidCounter;
}

/*
 * Crée un élément à partir d'une définition du catalogue.
 * h / d / elev valent null tant que l'utilisateur ne les a pas figés :
 * ils suivent alors automatiquement les réglages de la pièce.
 */
function makeElement(def, x, S) {
  let facade = def.facade;
  if (!facade) facade = def.w >= 80 ? 'deux-portes' : 'porte';
  return {
    id: uid(),
    type: def.type,
    cat: def.cat,
    name: def.label,
    overlay: !!def.overlay,     // posé/encastré, hors rangée au sol
    cutout: !!def.cutout,       // découpe dans le plan de travail
    x: x,                       // position depuis le mur de gauche (cm)
    w: def.w,                   // largeur (cm)
    h: def.h != null ? def.h : null,
    d: null,                    // profondeur (null = automatique)
    elev: null,                 // hauteur du bas depuis le sol (null = auto)
    facade: facade,
    drawers: def.drawers != null ? def.drawers : 3,
    shelves: def.shelves != null ? def.shelves : 2,
    hinge: 'droite',            // sens d'ouverture : 'gauche' | 'droite'
    color: def.color || null,   // couleur de façade (null = défaut catégorie)
    handle: true                // poignée visible
  };
}

/* Projet vierge */
function newProject(name) {
  return {
    id: uid(),
    name: name || 'Nouveau projet',
    client: '',
    address: '',
    date: new Date().toISOString().slice(0, 10),
    remarks: '',
    settings: Object.assign({}, DEFAULT_SETTINGS),
    options: Object.assign({}, DEFAULT_OPTIONS),
    elements: [],
    points: []
  };
}

/* Cuisine d'exemple affichée au premier lancement (400 cm) */
function sampleProject() {
  const p = newProject('Cuisine exemple');
  p.client = 'M. et Mme Dupont';
  p.address = '12 rue des Lilas, 44000 Nantes';
  const S = p.settings;

  const add = function (type, x, w) {
    const def = CATALOG.find(function (d) { return d.type === type && (w == null || d.w === w); });
    const el = makeElement(def, x, S);
    p.elements.push(el);
    return el;
  };
  const pt = function (type, x, h) {
    p.points.push({ id: uid(), type: type, x: x, h: h != null ? h : POINT_TYPES[type].h });
  };

  /* Rangée basse : 60+60+60+80+60+60+20 = 400 cm, plan continu */
  add('frigo', 0);
  add('bas', 60, 60);
  add('lv', 120);
  add('sous-evier', 180);
  add('evier', 180);           // évier posé sur le meuble sous-évier
  add('bas', 260, 60);
  add('bas', 320, 60);
  add('plaque', 320);          // posée sur le meuble bas à 320
  add('fileur', 380);          // fileur de 20 cm (élargi pour fermer le mur)
  p.elements.find(e => e.type === 'fileur').w = 20;

  /* Meubles hauts et hotte au-dessus de la plaque */
  add('haut', 60, 60);
  add('haut', 120, 60);
  add('haut', 180, 60);
  add('haut', 260, 60);
  add('hotte', 320);
  add('etageres', 380);
  p.elements.find(e => e.type === 'etageres').w = 20; // au-dessus du fileur

  /* Arrivées techniques */
  pt('eau-froide', 200, 50);
  pt('eau-chaude', 212, 50);
  pt('evacuation', 188, 50);
  pt('prise-frigo', 20, 100);
  pt('prise', 90, 110);
  pt('prise-lv', 145, 50);
  pt('prise-plaque', 340, 70);
  pt('prise-hotte', 330, 190);
  pt('vmc', 390, 205);

  return p;
}

/* ---------- Sauvegarde locale (localStorage) ---------- */

const LS_CURRENT = 'cuisineStudio.current';
const LS_PROJECTS = 'cuisineStudio.projects';

function saveCurrent(p) {
  try { localStorage.setItem(LS_CURRENT, JSON.stringify(p)); } catch (e) { /* quota dépassé : ignoré */ }
}

function loadCurrent() {
  try {
    const raw = localStorage.getItem(LS_CURRENT);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function listSaved() {
  try {
    return JSON.parse(localStorage.getItem(LS_PROJECTS) || '{}');
  } catch (e) { return {}; }
}

function saveProjectNamed(p) {
  const all = listSaved();
  all[p.name] = p;
  try { localStorage.setItem(LS_PROJECTS, JSON.stringify(all)); } catch (e) { /* ignoré */ }
}

function loadProjectNamed(name) {
  return listSaved()[name] || null;
}

function deleteProjectNamed(name) {
  const all = listSaved();
  delete all[name];
  try { localStorage.setItem(LS_PROJECTS, JSON.stringify(all)); } catch (e) { /* ignoré */ }
}
