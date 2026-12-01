---
workflow: motion-graphics
flow: automation
storyboard: no
message: "Nestor s'approche réellement du judas, regarde, cligne de l'œil, puis le plan revient à son état initial"
destination: in-app-interaction
aspect: 1:1
language: fr
length: 5s
---

## Intent

Créer un court film muet déclenché au clic dans l'image centrale du panneau
latéral droit. Le mouvement doit être fluide comme un film, pas une suite de
transformations CSS ou de fondus saccadés.

## Assets

- `src/frontend/apps/conversations/public/assets/nestor.webp` — image initiale de Nestor et image de retour finale.
- feuille de poses de rapprochement déjà produite — progression physique de Nestor vers le judas.
- feuille d'états de l'œil déjà produite — regard gauche/droite, paupière à demi fermée, œil fermé.

## Customizations

- Fichier vidéo 60 i/s lu dans le rond au clic.
- Interpolation temporelle entre les poses pour supprimer l'effet diaporama.
- Le rond reste strictement à 72 × 72 px ; seule la scène filmée à l'intérieur change.
- Lecture unique : aucun bouclage ni redémarrage automatique.

## Notes

- Commencer avec Nestor à sa taille habituelle, sans départ lointain.
- Nestor avance de façon continue, place son œil dans le judas, regarde légèrement, puis ferme l'œil.
- À la réouverture, couper sur l'image initiale de Nestor et s'arrêter proprement.
- Un nouveau clic est obligatoire pour rejouer le film.
- Aucun changement au reste du panneau et aucun déploiement.
