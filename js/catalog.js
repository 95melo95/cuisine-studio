'use strict';
/* ==========================================================================
   Catalogue des éléments de cuisine, types d'arrivées techniques,
   largeurs standard et libellés des façades.
   ========================================================================== */

/* Largeurs de meubles considérées comme standard (contrôle automatique) */
const STANDARD_WIDTHS = [30, 40, 45, 50, 60, 80, 90, 100, 120];

/* Libellés français des types de façade */
const FACADE_LABELS = {
  'porte': 'Porte',
  'deux-portes': 'Deux portes',
  'tiroirs': 'Tiroirs',
  'fixe': 'Façade fixe',
  'ouvert': 'Ouvert'
};

/*
 * Catalogue : chaque définition décrit un bouton d'ajout.
 *  - type  : identifiant de comportement
 *  - cat   : 'bas' | 'haut' | 'colonne' | 'electro'
 *  - w     : largeur par défaut (cm)
 *  - h     : hauteur par défaut (cm) ; si absente, hauteur automatique
 *  - facade: façade imposée ; sinon déduite de la largeur
 *  - overlay: ne fait pas partie de la rangée au sol (posé sur le plan,
 *             encastré dans une colonne, suspendu...)
 *  - cutout : découpe dans le plan de travail (évier, plaque)
 */
const CATALOG = [
  /* ----- Meubles bas ----- */
  { type: 'bas', cat: 'bas', w: 30,  label: 'Meuble bas 30' },
  { type: 'bas', cat: 'bas', w: 40,  label: 'Meuble bas 40' },
  { type: 'bas', cat: 'bas', w: 45,  label: 'Meuble bas 45' },
  { type: 'bas', cat: 'bas', w: 50,  label: 'Meuble bas 50' },
  { type: 'bas', cat: 'bas', w: 60,  label: 'Meuble bas 60' },
  { type: 'bas', cat: 'bas', w: 80,  label: 'Meuble bas 80' },
  { type: 'bas', cat: 'bas', w: 90,  label: 'Meuble bas 90' },
  { type: 'bas', cat: 'bas', w: 100, label: 'Meuble bas 100' },
  { type: 'bas', cat: 'bas', w: 120, label: 'Meuble bas 120' },
  { type: 'sous-evier', cat: 'bas', w: 80, label: 'Meuble sous-évier', facade: 'deux-portes' },
  { type: 'angle', cat: 'bas', w: 90, label: "Meuble d'angle", facade: 'deux-portes' },
  { type: 'tiroirs', cat: 'bas', w: 60, label: 'Meuble à tiroirs', facade: 'tiroirs', drawers: 3 },
  { type: 'poubelle', cat: 'bas', w: 45, label: 'Meuble poubelle' },
  { type: 'fileur', cat: 'bas', w: 10, label: 'Fileur (remplage)' },

  /* ----- Meubles hauts ----- */
  { type: 'haut', cat: 'haut', w: 30,  label: 'Meuble haut 30' },
  { type: 'haut', cat: 'haut', w: 40,  label: 'Meuble haut 40' },
  { type: 'haut', cat: 'haut', w: 45,  label: 'Meuble haut 45' },
  { type: 'haut', cat: 'haut', w: 50,  label: 'Meuble haut 50' },
  { type: 'haut', cat: 'haut', w: 60,  label: 'Meuble haut 60' },
  { type: 'haut', cat: 'haut', w: 80,  label: 'Meuble haut 80' },
  { type: 'haut', cat: 'haut', w: 90,  label: 'Meuble haut 90' },
  { type: 'haut', cat: 'haut', w: 100, label: 'Meuble haut 100' },
  { type: 'haut', cat: 'haut', w: 120, label: 'Meuble haut 120' },
  { type: 'hotte', cat: 'haut', w: 60, h: 50, label: 'Hotte' },
  { type: 'etageres', cat: 'haut', w: 60, h: 70, label: 'Étagères ouvertes', facade: 'ouvert', shelves: 3 },

  /* ----- Colonnes ----- */
  { type: 'col-four', cat: 'colonne', w: 60, h: 195, label: 'Colonne four' },
  { type: 'col-four-mo', cat: 'colonne', w: 60, h: 195, label: 'Colonne four + micro-ondes' },
  { type: 'col-frigo', cat: 'colonne', w: 60, h: 195, label: 'Colonne réfrigérateur' },
  { type: 'col-rangement', cat: 'colonne', w: 60, h: 195, label: 'Colonne rangement' },
  { type: 'col-lv', cat: 'colonne', w: 60, h: 195, label: 'Colonne LV en hauteur' },

  /* ----- Électroménager et équipements ----- */
  { type: 'evier', cat: 'electro', w: 60, label: 'Évier', overlay: true, cutout: true },
  { type: 'plaque', cat: 'electro', w: 60, label: 'Plaque de cuisson', overlay: true, cutout: true },
  { type: 'four', cat: 'electro', w: 60, h: 60, label: 'Four', overlay: true },
  { type: 'micro-ondes', cat: 'electro', w: 60, h: 40, label: 'Micro-ondes', overlay: true },
  { type: 'lv', cat: 'electro', w: 60, h: 82, label: 'Lave-vaisselle' },
  { type: 'frigo', cat: 'electro', w: 60, h: 178, label: 'Réfrigérateur' },
  { type: 'lave-linge', cat: 'electro', w: 60, h: 85, label: 'Lave-linge' },
  { type: 'hotte-aspirante', cat: 'electro', w: 60, h: 50, label: 'Hotte aspirante', overlay: true }
];

/*
 * Arrivées techniques : symbole court dessiné dans le cercle,
 * couleur d'identification et hauteur par défaut (cm du sol).
 */
const POINT_TYPES = {
  'eau-froide':   { label: 'Eau froide',            color: '#2b6cb0', sym: 'EF', h: 50 },
  'eau-chaude':   { label: 'Eau chaude',            color: '#c0392b', sym: 'EC', h: 50 },
  'evacuation':   { label: 'Évacuation',            color: '#6b7280', sym: 'EV', h: 50 },
  'prise':        { label: 'Prise électrique',      color: '#b7791f', sym: 'PE', h: 110 },
  'prise-plaque': { label: 'Sortie plaque',         color: '#b7791f', sym: 'PP', h: 70 },
  'prise-four':   { label: 'Sortie four',           color: '#b7791f', sym: 'PF', h: 70 },
  'prise-hotte':  { label: 'Prise hotte',           color: '#b7791f', sym: 'PH', h: 190 },
  'prise-frigo':  { label: 'Prise réfrigérateur',   color: '#b7791f', sym: 'PR', h: 100 },
  'prise-lv':     { label: 'Prise lave-vaisselle',  color: '#b7791f', sym: 'PL', h: 50 },
  'gaz':          { label: 'Arrivée de gaz',        color: '#d69e2e', sym: 'GZ', h: 50 },
  'vmc':          { label: 'VMC / sortie d\u2019air', color: '#2f855a', sym: 'VM', h: 200 }
};

/* Palette de couleurs de façade proposée dans le panneau de réglage */
const FACADE_COLORS = [
  ['Blanc', '#f4f4f2'],
  ['Crème', '#efe6d2'],
  ['Chêne clair', '#e7dbc2'],
  ['Chêne moyen', '#c89f6a'],
  ['Noyer', '#7d5a3a'],
  ['Gris clair', '#c9ced4'],
  ['Gris', '#9aa0a6'],
  ['Anthracite', '#3c4043'],
  ['Bleu', '#4a6fa5'],
  ['Vert sauge', '#5f8d6b'],
  ['Bordeaux', '#7c2d3a']
];
