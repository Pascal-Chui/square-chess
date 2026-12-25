# Multijoueur V0.5 — exploitation

## Fonctionnement

Le navigateur envoie des commandes au serveur `square-chess`, jamais une position ou une horloge imposée par le joueur. Le serveur reconstruit la partie avec Chess.js, vérifie le secret de la place (blanc/noir), la version de la partie et le tour, puis enregistre la modification atomiquement. La base stocke uniquement les empreintes SHA-256 des secrets, pas les secrets eux-mêmes. Les liens contiennent le code aléatoire du salon, jamais les secrets.

Le chronomètre utilise les millisecondes du serveur et démarre lorsque le second joueur rejoint le salon. Depuis la V0.5.1, le joueur qui effectue un coup légal reçoit l’incrément choisi à la création du salon (0, 1, 2, 3, 5 ou 10 secondes) ; la cadence initiale peut être d’une minute. Les anciens salons n’ont pas d’incrément. En cas de perte de connexion, le client affiche une estimation du temps et se resynchronise automatiquement. Le temps continue après fermeture des deux navigateurs ou redémarrage du serveur ; l'expiration est calculée lors du prochain accès. Les joueurs doivent se reconnecter sur le même navigateur/appareil (ou le même profil) pour retrouver leur secret. Un joueur ne peut pas prendre une place déjà réservée.

Les salons sont anonymes, créés uniquement par invitation, sans classement. Les salons expirent sept jours après leur dernière modification ; le nettoyage se fait lors de la création de nouveaux salons. La capacité est plafonnée à 10 000 salons ; avant une ouverture publique massive, ajouter limites de débit, surveillance, modération, sauvegardes, comptes et service temps réel. Les cas complexes FIDE d'impossibilité de mat au drapeau ne sont pas entièrement implémentés. La V0.5 n'est pas un arbitre homologué.

## Développement local

Depuis le dépôt, Node.js 24 recommandé :

```bash
npm ci
npm run server
```

Cette commande expose `http://127.0.0.1:8787/api`, utilise le fichier ignoré `data/rooms.json` et n'écoute que localement. Dans un autre terminal :

```bash
VITE_MULTIPLAYER_URL=http://127.0.0.1:8787/api npm run dev
```

Ouvrir l'URL Vite affichée dans deux profils de navigateur indépendants (une fenêtre privée et une normale, par exemple). Créer un salon dans le premier et entrer son code dans le second. Les données persistent si le processus Node est redémarré avec le même fichier. Pour les tests éphémères, `SQUARE_ROOM_FILE=:memory:` désactive le fichier ; celui-ci n'est qu'un stockage de développement pour un processus unique.

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

## Hébergement recommandé : Supabase

GitHub Pages est un hébergement statique : il ne peut pas exécuter le serveur de jeu. L'interface reste sur Pages et le serveur est une Edge Function reliée à PostgreSQL. Créer un **projet dédié Square Chess**, et vérifier les quotas/conditions/coûts du plan choisi avant activation. Ne pas réutiliser la base de données d'un autre projet. Aucun accès administrateur ne doit être inclus dans le dépôt public.

1. Dans le projet dédié, appliquer la migration `supabase/migrations/20261224000000_square_rooms.sql`. RLS activée ; accès table et fonction de création refusés aux rôles publics, autorisés au service backend.
2. Déployer la fonction `supabase/functions/square-chess/index.ts` et son module `core.mjs`, avec les modules communs de `supabase/functions/_shared/`. Les secrets projet sont injectés côté serveur. La fonction utilise le secret de salon individuel plutôt que les JWT de comptes Supabase : le réglage `verify_jwt = false` est volontaire pour les salons anonymes. Ne jamais désactiver les vérifications de place dans le protocole.
3. Configurer le frontend en éditant `public/multiplayer-config.json` avec l'URL HTTPS exacte de la fonction, par exemple : `{"url":"https://VOTRE-PROJET.supabase.co/functions/v1/square-chess"}`. Cette URL est publique, sans clé. Pousser la modification ; GitHub Actions redéploie Pages.
4. Vérifier un salon depuis deux appareils/réseaux distincts, un rechargement de page, une expiration du chronomètre et une coupure de réseau.
5. Mesurer l'usage des invocations : la V0.5.2 interroge environ toutes les 0,9 s lorsqu’une partie est visible (0,4 s si des premoves sont programmés), 1,5 s en attente, 4 s en arrière-plan, avec un délai progressif en cas de panne. Pour une audience importante, remplacer le polling par WebSocket/Supabase Realtime et ajouter une limite de débit avant commercialisation.

Alternative CLI, une fois le projet dédié créé et le CLI Supabase connecté localement :

```bash
supabase link --project-ref VOTRE-PROJET
supabase db push
supabase functions deploy square-chess --no-verify-jwt
```

Le CLI peut demander une authentification ; ne transmettez pas de mot de passe, token privé ou secret de service dans un fichier ou une conversation.

Sources officielles : [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site), [configuration des fonctions](https://supabase.com/docs/guides/functions/function-configuration), [sécurité des clés](https://supabase.com/docs/guides/getting-started/api-keys).

## Alternative : serveur Node

Le même protocole fonctionne via `npm run server`. Pour une production mono-instance, utiliser un volume persistant dédié, un proxy HTTPS, un pare-feu et un gestionnaire de processus. Le fichier JSON n'est pas prévu pour un cluster ou un trafic important ; l'adaptateur PostgreSQL utilise des mises à jour conditionnelles atomiques et convient mieux au déploiement multi-instance.

## État de la publication

Tant que l'URL publique est vide, les joueurs utilisent le multijoueur direct (bêta) précédent : il ne garantit pas la reprise après fermeture du navigateur de l'hôte. Les liens des nouveaux salons persistants commencent par `s-` et ne basculent jamais silencieusement sur WebRTC. L'activation du serveur nécessite l'accès à un hébergeur / projet de base de données.
