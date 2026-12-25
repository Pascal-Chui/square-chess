# Square Chess

Un jeu d'échecs 2D indépendant, en français, anglais, espagnol, italien, portugais (Brésil) et allemand, avec une identité originale ivoire, onyx et or.

**Version 0.7.0** · [Jouer](https://pascal-chui.github.io/square-chess/)

## Fonctionnalités

- Démarrage sur un fond sombre uniforme, sans affichage intermédiaire du texte de secours SEO. Le contenu de secours reste lisible lorsque JavaScript est désactivé ; les métadonnées et aperçus de partage restent présents.

- **Mes parties (V0.7.0)** : l’onglet Partie ouvre la bibliothèque, même sans partie en cours. Reprise de la session active, historique filtrable (Stockfish, jeu local, multijoueur), résultats, cadence, consultation indépendante et export PGN. Les résumés sont chargés par lots de 12 et les coups uniquement à l’ouverture d’une archive. Voir [architecture de l’historique](docs/history.md).

- Navigation sans commandes redondantes : les réglages s’appliquent immédiatement, la navigation principale reste le seul moyen de choisir une destination. Barres de défilement fines et sombres ; aperçu d’échiquier issu de coups légaux.

- Cadre de navigation commun à tous les écrans : logo, en-tête, barre de navigation et marges stables ; réglages alignés entre les onglets, échiquier responsive conservé.

- Réponse immédiate des commandes : états mats sans halo ni fondu, accès rapides sans défilement animé, déplacement animé des pièces en 55 ms (désactivable), glissements rapides validés normalement.

- Identité visuelle unifiée sur tous les écrans : surfaces bleu nuit et ivoire, boutons en relief discret et état enfoncé, console de partie regroupée. Suppression des flèches décoratives et du drapeau d’abandon ; les commandes directionnelles utiles restent disponibles.

- Accueil cinématique plein écran, illustration originale en WebP avec composition et recadrage dédiés au mobile, modes de jeu accessibles et reprise de partie conservée. Les commandes sont de vrais boutons, indépendants du décor.

- Navigation permanente Accueil / Partie / Réglages, barre inférieure adaptée au mobile et retour navigateur pris en charge sans recréer la partie. Accueil avec trois modes de jeu, configuration et réglages séparés. Reprise d’une partie locale ou contre Stockfish depuis le menu, y compris après rechargement avec sa cadence, son niveau, son orientation, son historique et son temps restant.
- Quatre thèmes d’échiquier (Royal, Forêt, Noyer, Ardoise), deux collections de pièces 2D originales (Ivoire & Or, Atelier), combinables indépendamment. Préférences conservées sur l’appareil.
- Parties locales à deux joueurs, ordinateur à six niveaux avec Stockfish 19 Lite WASM, exécuté dans un worker séparé via le protocole UCI. Niveaux : Découverte, 1320, 1600, 1900, 2300 et puissance maximale non bridée (budget de réflexion de 2,5 secondes par coup hors contrainte d'horloge). Les Elo sont des cibles indicatives, pas des classements mesurés contre des joueurs humains.
- Moteur de règles Chess.js : mouvements légaux, échec et mat, roque, prise en passant, promotion, répétition et parties nulles.
- Centrage des deux atlas sur les contours alpha réels de chacune des 24 pièces et échiquier élargi, quasi bord à bord sur téléphone. Taille relative naturelle préservée.
- Annotations privées : clic droit sur une case pour la marquer, clic droit et glissement pour tracer une flèche. Sur mobile, bouton Tracer puis glisser ou toucher deux cases. Trois couleurs, suppression et bascule jeu/tracé. Les marques disparaissent lorsque la position affichée change.
- Historique interactif en lecture seule : premier coup, précédent, suivant, dernier, clic sur la notation, raccourcis ←/→ et Home/End. Le retour au direct rétablit la position réelle sans modifier la partie.
- **Premoves multiples (V0.5.2)** : pendant le tour de Stockfish ou de l’adversaire en ligne (serveur ou direct), programmez jusqu’à dix coups par clic, toucher ou glisser-déposer. Les pièces projetées sont translucides et les destinations numérotées en violet ; la position officielle ne change pas avant validation. Les coups sont exécutés dans l’ordre, un seul par tour. Si le prochain coup est illégal, toute la file est supprimée. Retirez le dernier avec ↶ ou effacez tout avec × / Échap. Les captures conditionnelles, prises en passant, roques et promotions (y compris le choix d'une sous-promotion) sont revalidés sur la position réelle.
- Réglages structurés en Apparence / Jeu / Application (installation, raccourcis, version), avec regroupements Déplacements, Premoves et Affichage et annotations : coordonnées, dernier coup, coups légaux, animation, annotations, promotion automatique en dame (facultative), activation des premoves (par défaut) et limite de 1 à 10 (10 par défaut). Les préférences sont conservées sur l’appareil.
- Accès rapide aux coups, à la position, au salon et aux actions ; commandes de l’échiquier séparées des actions de partie, confirmation d’abandon conservée. Chronomètre, historique SAN et aperçu, copie et téléchargement .pgn, retournement de l'échiquier, sélection puis destination au toucher ou au clic, glisser-déposer direct au doigt et à la souris, indicateurs de coups légaux et animation désactivables.
- Cadences de 1, 3, 5, 10, 15 et 30 minutes ou libre ; incréments de 0, 1, 2, 3, 5 ou 10 secondes par coup. Préférences de cadence conservées par mode. Historique défilant automatiquement, pièces capturées et avantage matériel, identification de 39 familles d’ouvertures courantes, évaluation facultative Stockfish (désactivée pendant une partie en ligne active).
- Résultat définitif, annonce du motif, rejouer/revoir/exporter, confirmation avant abandon et nulle par accord mutuel en local et en multijoueur. Annuler est réservé aux parties locales ou ordinateur en cours.
- Multijoueur V0.5 : serveur arbitre indépendant des navigateurs, validation légale et du tour, contrôle de version contre les doublons/conflits, chronomètre basé sur le temps du serveur, reprise automatique après coupure ou fermeture de page, proposition/refus/acceptation de nulle et abandon synchronisé. Les salons ont deux places privées et des secrets aléatoires conservés sur l'appareil ; aucun compte n'est encore nécessaire.
- **Activation serveur requise** : le dépôt contient le serveur, l'adaptateur PostgreSQL/Supabase et la migration, mais GitHub Pages seul ne les exécute pas. Si aucun serveur n'est configuré, le mode direct WebRTC de la V0.4 reste accessible avec l'indication « Direct · bêta ». Voir [Déploiement du multijoueur](docs/multiplayer.md).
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

### Adresse publique et référencement

L’adresse publique du site est définie à un seul endroit : `SITE_URL` dans `vite.config.ts` (barre oblique finale comprise). Le build s’en sert pour l’adresse canonique, les balises d’aperçu de lien (Open Graph et Twitter), `robots.txt` et `sitemap.xml`. Le jour d’un passage à un domaine propre, il suffit de changer cette ligne. Un moteur ne lit `robots.txt` qu’à la racine d’un domaine : à l’adresse `github.io/square-chess/`, le fichier est servi mais ignoré, et le sitemap se déclare directement dans la Search Console.

## Moteur Stockfish : licence et provenance

La version 19.0.2 du paquet npm `stockfish` est épinglée. Le build copie uniquement les fichiers non modifiés `stockfish-19-lite-single.js` et `stockfish-19-lite-single.wasm` (~1,8 Mo au total), la licence GPL v3 et un lien vers le code source correspondant dans `public/engine/`. L'interface Square Chess communique avec ce programme distinct par messages UCI ; le moteur Stockfish reste sous GPL v3.

- [Stockfish.js 19.0.2 — publication et fichiers](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2)
- [Source correspondante, auteurs et instructions de compilation](https://github.com/nmrugg/stockfish.js/tree/v19.0.2)
- [Archive source](https://github.com/nmrugg/stockfish.js/archive/refs/tags/v19.0.2.tar.gz)
- [Licence distribuée avec le moteur](https://pascal-chui.github.io/square-chess/engine/Copying.txt)

## Limites connues

- Stockfish 19 Lite utilise un réseau neuronal réduit à un seul thread pour s'adapter aux hébergements statiques et aux mobiles. Sa force dépend de l'appareil, du niveau et du temps de calcul. Les navigateurs modernes avec WebAssembly sont requis. En cas d'erreur du moteur, le jeu indique l'échec et propose une nouvelle tentative ; aucune IA faible de remplacement n'est utilisée.
- Le chronomètre n'est pas un arbitre FIDE certifié ; l'expiration du temps est simplifiée, et l’annulation restaure les horloges des coups disposant d’un instantané. Les sauvegardes antérieures à la V0.5.1 peuvent ne pas comporter ces instantanés.
- Square Chess conserve une partie hors ligne en cours et archive les parties terminées sur l’appareil (mode, PGN, niveau, cadence, orientation, temps restant et résultat). Les anciennes sauvegardes PGN n’incluaient pas ces réglages et sont importées comme parties locales. Le temps local/ordinateur est suspendu dans les menus.
- Avec le serveur activé, le chronomètre commence lorsque les deux places sont occupées. Le temps est déduit des horodatages du serveur, même sans navigateurs ouverts ; le résultat d'une expiration est matérialisé au prochain accès. Hors connexion, le navigateur affiche une estimation et interdit les coups jusqu'à la resynchronisation. La reprise automatique dépend du secret local ; effacer le stockage ou changer d'appareil perd l'accès. Les salons sont conservés sept jours depuis leur dernière modification (nettoyage à la création d'un nouveau salon).
- En mode direct de secours, le chronomètre reste détenu par l'hôte ; fermer son navigateur peut interrompre la partie. Ce mode ne promet pas de reprise persistante.
- Les premoves sont privés, non persistants et ne sont pas envoyés à l'adversaire. La file est vidée à la fin de la partie, lors de l'annulation d'un coup réel, d'une déconnexion, d'une erreur moteur, d'un changement de partie ou d'une sortie du direct (accueil, historique, réglages). La projection suppose des réponses adverses inconnues : elle ne garantit pas qu'une capture, un roque ou un déplacement soit légal au tour suivant. Une promotion non encore choisie est annulée si la position change. Sur serveur, le polling passe de 900 à 400 ms lorsqu’une file est active au premier plan ; l’exécution part dès que la réponse adverse est synchronisée ; le chronomètre serveur reste l’arbitre, sans temps artificiellement gratuit.
- Le mode direct dépend de PeerJS/WebRTC. Le mode serveur utilise des demandes HTTPS périodiques (environ une seconde en jeu, plus espacées en arrière-plan). Pas de matchmaking, de salon public, de tchat, de classement, de compte, ni d'anti-triche contre l'assistance externe. Les codes de salon sont des invitations ; les secrets individuels ne figurent jamais dans les liens. Le serveur est destiné à un jeu amical, pas à des compétitions homologuées.
- Pas de licence open-source attribuée au code original à ce stade ; les dépendances conservent leurs propres licences. La visibilité publique du dépôt n'impose pas de licence au code original.

## Fondations V0.6.0

Interface en six langues (Réglages → Application → Langue), résultats de partie structurés, stockage compatible V1, navigation clavier de l’échiquier et CI navigateur. Les codes métier et PGN ne dépendent pas de la langue. Voir [architecture et compatibilité](docs/architecture.md).

## Structure

`src/main.tsx` navigation et gestion de partie ; `src/navigation.ts` routes vérifiées et protection de la reprise ; `src/Board.tsx` interactions de l’échiquier ; `src/premoves.ts` géométrie spéculative et validation de la file ; `src/Menu.tsx` écrans d’accueil et réglages ; `src/themes.ts` registre des thèmes et pièces ; `src/stockfish.ts` commandes UCI et niveaux du moteur ; `src/spriteGeometry.ts` mesures pixel des atlas ; `scripts/prepare-engine.mjs` copie la distribution Stockfish à la compilation ;
`public/assets/` pièces et icônes ; `scripts/precache.mjs` cache PWA ; `tests/` tests de règles ; `e2e/` tests d’interface navigateur.

Les noms d’ouvertures courantes sont reconnus par position ; la couverture est volontairement limitée et ne remplace pas une base ECO complète. Référence : [chess-openings](https://github.com/lichess-org/chess-openings), données CC0.

Les fonctions de dessin, historique et réglages s’inspirent de comportements documentés sur Chess.com et Lichess sans reproduire leurs interfaces : https://support.chess.com/en/articles/8568781-how-can-i-draw-arrows-on-the-board-like-streamers-do et https://lichess.org/analysis/help.

Le mode direct reste bêta : le protocole hôte/invité est testé dans deux navigateurs via un transport déterministe ; la liaison WebRTC réelle entre deux réseaux distincts n'a pas été validée. Le mode serveur est vérifié avec des tests de protocole et deux contextes navigateur indépendants contre le serveur local. Le déploiement distant de la fonction et de la base doit encore être activé et vérifié.
