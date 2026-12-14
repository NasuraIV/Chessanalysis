# Coup d'œil

Coach d'échecs gratuit qui tourne entièrement dans le navigateur : rien à installer, aucun compte, les données restent sur l'appareil.

- **Revue de partie** : Stockfish analyse chaque coup et le classe (brillant, très bon, meilleur, excellent, bon, théorique, imprécision, erreur, coup manqué, gaffe), avec précision par joueur, courbe d'évaluation et variantes libres.
- **Profil** : à partir d'un pseudo Chess.com ou Lichess (ou d'un fichier PGN), toutes les parties récentes sont analysées : classement, précision, phases de jeu, fins de partie, ouvertures.
- **Exercices** créés à partir de ses propres erreurs.
- **Problèmes classés et Puzzle Rush** (3 min, 5 min, survie) à partir de la base libre de problèmes Lichess.
- **Ouvertures** : répertoire, entraîneur (lignes théoriques, coups surprises, coups bizarres) et explorateur « Que répondre ? ».
- **Ambiance** : thème sombre ou clair, plusieurs plateaux et jeux de pièces, sons et animations.

## Lancer en local

C'est un site statique. Il faut seulement le servir en HTTP, par exemple :

```bash
python3 -m http.server 8000
```

puis ouvrir http://localhost:8000.

## Mise en ligne (GitHub Pages)

Settings → Pages → Source : « Deploy from a branch », branche `main`, dossier `/ (root)`.

## Licences et crédits

- Code de l'application : AGPL-3.0-or-later (voir `LICENSE`).
- Moteur : [Stockfish](https://stockfishchess.org/), version WebAssembly « lite » de stockfish.js 19 (nmrugg/stockfish.js). GPLv3 (voir `engine/COPYING-stockfish.txt`).
- [chess.js](https://github.com/jhlywa/chess.js) : licence BSD-2-Clause.
- Pièces : cburnett et merida (GPLv2+), chessnut (Apache 2.0), via le projet Lichess (lila).
- Sons : jeu « standard » de Lichess (lila), AGPLv3+.
- Problèmes : [base de données de problèmes Lichess](https://database.lichess.org/#puzzles) (CC0).
- Noms d'ouvertures : [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).

Projet indépendant, sans lien avec Chess.com ni Lichess.
