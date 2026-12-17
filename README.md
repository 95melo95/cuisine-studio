# Cuisine Studio — conception de cuisine sur mesure

Application web autonome (HTML / CSS / JavaScript, sans serveur ni inscription)
pour les poseurs de cuisines : dessin d'une implantation pendant la pré-visite,
cotes automatiques, contrôles de cohérence et fiche technique imprimable A3.

## Lancer l'application

Ouvrir simplement `index.html` dans un navigateur (ordinateur ou tablette).
Aucune installation, aucun compte, aucune connexion nécessaire.

## Fonctions principales

- **Vues** : face, dessus, isométrique (3D), technique sans portes, technique avec portes.
- **Réglages de la pièce** (onglet « Pièce ») : mur, plafond, profondeurs, hauteurs,
  plan de travail, plinthe, crédence — tout en centimètres.
- **Éléments** (onglet « Éléments ») : meubles bas et hauts, colonnes,
  électroménager, évier et plaque (découpes du plan).
- **Arrivées techniques** (onglet « Arrivées ») : eau, évacuation, électricité, gaz, VMC,
  chacune avec position horizontale et hauteur.
- **Édition** : clic pour sélectionner, glisser pour déplacer, bords pour redimensionner,
  double-clic pour dupliquer, `Suppr` pour supprimer, `Ctrl+D` pour dupliquer,
  flèches pour ajuster au centimètre.
- **Cotes automatiques** : largeurs, positions, espaces libres, hauteurs (plinthe,
  caissons, plan, espace, meubles hauts), longueur du mur.
- **Contrôles automatiques** : dépassements, chevauchements, espaces libres,
  plaque sans hotte, distance aux arrivées d'eau, portes risquant de cogner,
  largeurs non standards — affichés en bas sans bloquer la saisie.
- **Fiche technique** : A3 paysage imprimable / PDF (vues, dimensions, listes du
  matériel, arrivées, remarques, avertissements).
- **Projets** : enregistrement dans le navigateur, export/import JSON,
  export PNG de la vue courante.

## Structure du code

```
index.html        structure de l'interface
css/styles.css    style, impression A3, responsive tablette
js/catalog.js     catalogue des éléments, arrivées, largeurs standard
js/state.js       projet, valeurs par défaut, exemple, sauvegarde locale
js/render.js      rendu des vues et des cotes (canvas)
js/checks.js      contrôles automatiques et calcul du plan de travail
js/fiche.js       fiche technique A3
js/app.js         câblage de l'interface et interactions
test/smoke.test.js  tests hors navigateur (node test/smoke.test.js)
```
