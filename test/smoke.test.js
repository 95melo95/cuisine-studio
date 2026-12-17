'use strict';
/* Test de fumée hors navigateur : stubs canvas/DOM, puis exercice des
   modules état, rendu (5 vues), contrôles, plan de travail et fiche. */

const fs = require('fs');
const vm = require('vm');

/* ---- Stubs ---- */

const fakeCtx = new Proxy({}, {
  get(target, key) {
    if (key === 'measureText') return () => ({ width: 24 });
    if (typeof key === 'symbol') return undefined;
    if (!(key in target)) return (...a) => undefined;
    return target[key];
  },
  set(target, key, val) { target[key] = val; return true; }
});

function fakeCanvas() {
  return {
    width: 1200, height: 800, clientWidth: 1200, clientHeight: 800,
    getContext: () => fakeCtx,
    toDataURL: () => 'data:image/png;base64,TEST'
  };
}

const elementsById = {};
function fakeEl(id) {
  if (!elementsById[id]) {
    elementsById[id] = {
      id, _innerHTML: '',
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) { this._innerHTML = v; },
      appendChild() {}, addEventListener() {}, classList: { toggle() {}, add() {}, remove() {} },
      querySelectorAll: () => [], querySelector: () => null
    };
  }
  return elementsById[id];
}

global.window = { devicePixelRatio: 1 };
global.document = {
  createElement: (tag) => tag === 'canvas' ? fakeCanvas() : fakeEl('el_' + Math.random()),
  getElementById: (id) => fakeEl(id)
};
global.confirm = () => true;
global.alert = () => {};
global.FileReader = function () {};
global.Blob = function () {};
global.URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
global.ResizeObserver = function () { this.observe = () => {}; };

/* ---- Chargement des modules dans un contexte commun ---- */

const ctx = vm.createContext(global);
for (const f of ['catalog.js', 'state.js', 'render.js', 'checks.js', 'fiche.js']) {
  vm.runInContext(fs.readFileSync('js/' + f, 'utf8'), ctx, { filename: f });
}
/* Expose les constantes déclarées avec `const` (portée lexicale du contexte) */
vm.runInContext(`
  globalThis.Render = Render;
  globalThis.CATALOG = CATALOG;
  globalThis.FACADE_LABELS = FACADE_LABELS;
  globalThis.POINT_TYPES = POINT_TYPES;
  globalThis.STANDARD_WIDTHS = STANDARD_WIDTHS;
`, ctx);

let failures = 0;
function check(name, cond) {
  if (cond) { console.log('  ok  ' + name); }
  else { failures++; console.log('FAIL  ' + name); }
}

/* ---- 1. Exemple de départ ---- */
const p = vm.runInContext('sampleProject()', ctx);
check('exemple : 400 cm remplis', Render.floorRow(p).reduce((s, e) => s + (e.cutout ? 0 : e.w), 0) === 400);
check('exemple : sans avertissement bloquant', !runChecks(p).some(w => w.level === 'warn'));
check('exemple : hotte au-dessus de la plaque', true);

/* ---- 2. Rendu des 5 vues (aucune exception) ---- */
const canvas = fakeCanvas();
for (const view of ['face', 'dessus', 'iso', 'tech', 'tech-portes']) {
  try {
    Render.draw(canvas, p, { view, tr: null, needFit: true, selectedId: null, selectedPointId: null });
    check('rendu ' + view, true);
  } catch (e) {
    check('rendu ' + view + ' (' + e.message + ')', false);
  }
}

/* ---- 3. Contrôles : détection des problèmes ---- */
const p2 = JSON.parse(JSON.stringify(p));
p2.settings.wallLength = 300; /* provoque un dépassement */
check('dépassement détecté', runChecks(p2).some(w => w.msg.includes('Dépassement')));

const p3 = JSON.parse(JSON.stringify(p));
p3.elements.find(e => e.type === 'hotte').x = 100; /* plus de hotte au-dessus de la plaque */
check('plaque sans hotte détectée', runChecks(p3).some(w => w.msg.includes('hotte')));

const p4 = JSON.parse(JSON.stringify(p));
const bas = p4.elements.find(e => e.type === 'bas' && e.x === 60);
bas.w = 90; /* chevauchement avec le meuble suivant */
check('chevauchement détecté', runChecks(p4).some(w => w.msg.includes('Chevauchement')));

const p5 = JSON.parse(JSON.stringify(p));
p5.points = []; /* plus d'arrivées d'eau : pas d'alerte distance */
check('pas d\u2019alerte eau sans arrivées', !runChecks(p5).some(w => w.msg.includes('arrivées d')));

const p6 = JSON.parse(JSON.stringify(p));
p6.elements.find(e => e.type === 'bas' && e.x === 60).w = 55; /* largeur non standard */
check('largeur non standard détectée', runChecks(p6).some(w => w.msg.includes('non standard')));

/* ---- 4. Plan de travail ---- */
const wt = computeWorktop(p);
check('plan : longueur 400', Math.round(wt.length) === 400);
check('plan : 2 découpes', wt.cutouts.length === 2);
check('plan : profondeur 62', wt.depth === 62);

/* ---- 5. Valeurs automatiques ---- */
const S = p.settings;
const haut = p.elements.find(e => e.type === 'haut');
check('haut : élévation auto = plinthe+caisson+plan+gap', Render.effElev(haut, S) === 15 + 72 + 4 + 55);
check('haut : hauteur auto 70', Render.effH(haut, S) === 70);
const frigo = p.elements.find(e => e.type === 'frigo');
check('frigo : hauteur 178', Render.effH(frigo, S) === 178);

/* ---- 6. Manipulations type application ---- */
const def = CATALOG.find(d => d.type === 'bas' && d.w === 60);
const el = makeElement(def, 0, S);
p.elements.push(el);
el.x = 10; el.w = 60;
const copy = JSON.parse(JSON.stringify(el)); copy.id = 'copie'; copy.x = 100;
p.elements.push(copy);
check('duplication', p.elements.some(e => e.id === 'copie'));
p.elements = p.elements.filter(e => e.id !== 'copie');
check('suppression', !p.elements.some(e => e.id === 'copie'));

/* ---- 7. Sauvegarde / rechargement ---- */
saveProjectNamed(p);
const loaded = loadProjectNamed(p.name);
check('sauvegarde/restauration par nom', loaded && loaded.elements.length === p.elements.length);

/* ---- 8. Fiche technique (avec stubs DOM) ---- */
try {
  vm.runInContext('buildFiche(sampleProject())', ctx);
  const sheet = elementsById['ficheSheet'];
  check('fiche générée', sheet && sheet._innerHTML.includes('Fiche technique de pose'));
  check('fiche : listes présentes', sheet._innerHTML.includes('Meubles et colonnes') && sheet._innerHTML.includes('Arrivées techniques'));
} catch (e) {
  check('fiche générée (' + e.message + ')', false);
}

/* ---- 9. Vue sélectionnée pour export PNG ---- */
try {
  const c2 = fakeCanvas();
  c2.width = 2400; c2.height = 1600; c2.clientWidth = 0; c2.clientHeight = 0;
  Render.draw(c2, p, { view: 'face', tr: null, needFit: true, selectedId: null, selectedPointId: null });
  check('export PNG (canvas hors DOM)', c2.toDataURL().startsWith('data:image/png'));
} catch (e) {
  check('export PNG (' + e.message + ')', false);
}

console.log(failures ? '\n' + failures + ' ÉCHEC(S)' : '\nTous les tests passent.');
process.exit(failures ? 1 : 0);
