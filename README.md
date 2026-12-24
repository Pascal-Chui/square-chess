# Square Chess

Un jeu d'échecs 2D indépendant, en français, avec une identité originale ivoire, onyx et or.

**Version 0.2.0** · [Jouer](https://pascal-chui.github.io/square-chess/)

## Fonctionnalités

- Accueil avec trois modes de jeu, écran de configuration, partie et réglages d’apparence séparés. Reprise d’une partie locale en cours depuis le menu.
- Quatre thèmes d’échiquier (Royal, Forêt, Noyer, Ardoise), deux collections de pièces 2D originales (Ivoire & Or, Atelier), combinables indépendamment. Préférences conservées sur l’appareil.
- Parties locales à deux joueurs, ordinateur à quatre niveaux (moteur minimax simple et matériel/centre, exécuté dans un worker).
- Moteur de règles Chess.js : mouvements légaux, échec et mat, roque, prise en passant, promotion, répétition et parties nulles.
- Chronomètre, historique SAN et copie PGN, retournement de l'échiquier, sélection puis destination au toucher ou au clic, glisser-déposer direct au doigt et à la souris, indicateurs de coups légaux et animation désactivables.
- Salon en ligne privé via lien / code : WebRTC (PeerJS, service de signalisation public par défaut). L'hôte valide les coups et tient les horloges ; l'invité reçoit l'état. Pas de serveur de parties, classement, compte, persistance en ligne ni reconnexion garantie. Certains réseaux stricts nécessiteront un relais TURN. Ne pas utiliser pour des matchs compétitifs homologués.
- PWA : installation sur Android/ordinateur compatible et ajout à l'écran d'accueil iOS. Après une première visite réussie sur HTTPS, modes locaux disponibles hors connexion. Le service worker ne fonctionne pas en ouvrant directement index.html.
- Les deux sprites PNG 2D originaux ont été générés pour ce projet. La palette reprend la maquette générée avec Pascal. Aucune interface de Chess.com ou de Battle Chess n'a été reproduite.

## Lancer

Node.js 24 recommandé.

```sh
npm ci
npm run dev
```

Build et aperçu :

```sh
npm test
npm run build
npm run preview
```

Tests navigateur (Chromium, y compris simulation tactile mobile) :

```sh
npx playwright install chromium
npm run test:e2e
```

## Publication GitHub Pages

Créer un dépôt public vide nommé `square-chess` dans votre compte, puis pousser les fichiers.

```sh
git init -b main
git add .
git commit -m "Initial Square Chess game"
git remote add origin <URL-du-depot>
git push -u origin main
```

Dans Settings → Pages → Build and deployment, choisir **GitHub Actions**. Le workflow fourni compile, teste et déploie le site. Le dépôt public ne donne pas automatiquement un droit de modification à tous les visiteurs. Aucune clé ni aucun secret n’est requis pour cette version.

## Limites connues

- Le moteur ordinateur n'est pas Stockfish ; il s'agit d'une IA d'entraînement simple.
- Le chronomètre n'est pas un arbitre FIDE certifié ; l'expiration du temps est simplifiée, et annuler un coup ne restaure pas le temps écoulé.
- Un rechargement en local restaure la notation PGN, pas la cadence ni le temps précédent.
- Le mode en ligne dépend du service PeerJS et de la connectivité WebRTC des deux appareils. Le jeu n'inclut pas de service de rencontre aléatoire ni de matchmaking. Les liens de salon sont des invitations, non des mots de passe.
- Pas de licence open-source attribuée au code original à ce stade ; les dépendances conservent leurs propres licences. La visibilité publique du dépôt n'impose pas de licence au code original.

## Structure

`src/main.tsx` navigation et gestion de partie ; `src/Board.tsx` interactions de l’échiquier ; `src/Menu.tsx` écrans d’accueil et réglages ; `src/themes.ts` registre des thèmes et pièces ; `src/engine.ts` moteur ordinateur ; `src/bot.worker.ts` worker ;
`public/assets/` pièces et icônes ; `scripts/precache.mjs` cache PWA ; `tests/` tests de règles ; `e2e/` tests d’interface navigateur.

Le mode en ligne est actuellement bêta : la création du salon et le contact du service de signalisation ont été vérifiés en production, mais le transfert de coups entre deux réseaux distincts reste à valider. Une tentative de liaison dans le navigateur de test n'a pas abouti.
