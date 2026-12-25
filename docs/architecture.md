# Fondations évolutives — 0.6.0

Base auditée : `ed86d88232392e46cb12ffbb2235aa73fdb14e79` (main, 0.5.8).
Cette version prépare les fondations évolutives et la prise en charge de six langues. Le déploiement GitHub Pages ne déclenche aucune activation de service Supabase.

## Décisions et interfaces à conserver

- **Langues** — `src/i18n/` centralise les clés stables, les paramètres et les six catalogues (français, anglais, espagnol, italien, portugais du Brésil et allemand) ; `I18nProvider` persiste la langue, adapte `lang`, `dir` et le titre, sans remonter l'application ni recommencer la partie. Les nombres interpolés utilisent Intl, les pluriels disposent d'une clé stable et le genre grammatical des pièces dépend de la langue. Ajouter une langue via un catalogue complet et le registre des locales ; tester l'intégralité des clés/paramètres. L'échiquier, les coordonnées et la notation SAN/PGN gardent leur sens propre (LTR), indépendamment de la langue du document. Les métadonnées HTML/manifest restent françaises, les langues RTL, dates et formats complexes restent à tester lors de leur ajout.
- **Résultats** — `supabase/functions/_shared/game-result.mjs` fournit un résultat structuré `{status,winner,reason}` commun au client, serveur Node et Edge Function. L'interface traduit au rendu ; le résultat PGN provient du gagnant et du motif, jamais du texte traduit. Une ancienne valeur française reconnue se convertit sans inventer de résultat ; les valeurs inconnues restent terminées mais non classables (PGN `*`). Les anciens clients continuent à lire `ended`. L'expiration avec un roi adverse seul est maintenant unifiée en partie amicale ; la règle complète d'impossibilité de mat FIDE demeure hors périmètre.
- **Domaine** — `src/domain/game.ts` et `clock.ts` isolent la restauration de l'historique, les coups et les opérations de chronomètre. Chess.js reste l'autorité sur la légalité. Stockfish demeure un moteur isolé par Worker. `src/main.tsx` conserve l'orchestration des écrans et des sessions : ne pas prétendre à une séparation complète, prévoir une extraction incrémentale contrôlée plutôt qu'une réécriture.
- **Stockage** — `src/storage.ts` est la frontière d'accès à localStorage. Les clés historiques sont conservées. Le format de session conserve `version:1` et ajoute `schemaVersion:2` et `outcome`, sans conversion destructive à la lecture ; un ancien PGN est importable si la clé de session n'existe pas. L'écriture refuse un schéma futur non compris. Les anciennes versions peuvent ignorer les champs additionnels, mais ne doivent pas être utilisées comme outil de migration d'un futur schéma. Les sauvegardes locales restent limitées à une partie et un salon par navigateur ; absence d'historique multi-appareils, sauvegarde cloud ou gestion complète des quotas.
- **Réseau** — `src/multiplayer/direct-protocol.ts` valide les messages directs ; `polling.ts` gère le cycle du polling, la reprise, le backoff et évite les réponses obsolètes. Le protocole serveur V1 accepte les anciens clients qui omettent `protocol`, le nouveau client l'envoie systématiquement et le serveur rejette les versions inconnues. Ne jamais confondre `protocol` (contrat réseau), `version` (révision CAS d'un salon) et `schemaVersion` (stockage local). La réponse ajoute `outcome` et les erreurs ajoutent `detail` sans retirer les anciens champs. Les accès restent anonymes via secrets de place ; aucun compte créé, aucune dépendance à une infrastructure nouvelle. Le mode serveur conserve son autorité, le mode direct reste une bêta non classée.
- **Design et accessibilité** — `src/ui/tokens.css` regroupe les couleurs et surfaces du thème existant ; `src/ui/Dialog.tsx` centralise le focus et Échap des fenêtres modales. L'échiquier utilise le focus mobile au clavier (flèches, Entrée/Espace) et des descriptions traduites des pièces ; l'accord grammatical de dame et tour est corrigé. Une vérification manuelle des lecteurs d'écran et des contrastes, une vraie langue RTL, davantage de primitives UI et de tokens restent nécessaires. Pas de refonte visuelle ni remplacement du framework.
- **Livraison** — les workflows CI de PR et Pages exécutent tests déterministes, compilation et tests navigateur. Le workflow Pages recompile APRÈS Playwright afin d'éviter de publier le bundle de test configuré pour localhost. La protection de main par CI obligatoire devra être configurée dans GitHub séparément, avec autorisation. Le build PWA et le cache Stockfish existants sont conservés.

## Feuille de route après cette fondation

| Niveau | Déclencheur / chantier | Règle importante |
|---|---|---|
| P0 | Validation de cette branche, revue et CI verte | aucune régression fonctionnelle ; vérifier de vrais navigateurs/mobiles avant publication |
| P1 | Séparer progressivement contrôleur de partie, état de session, moteur, UI et transport | un seul propriétaire de chaque état ; fixtures PGN conservées ; ne pas dupliquer Chess.js |
| P1 | Contrats d'enregistrement, identifiants de partie/joueur stables, migrations SQL et environnement test/staging | distinguer identité authentifiée, siège invité, partie et préférences ; ne pas réécrire l'historique |
| P1 | Sécurité réseau, limites de débit, journaux expurgés, récupération et rétention | aucune clé administrative côté client ; CORS adapté ; tester reprise sur panne et CAS |
| P1 | Conformité des assets/Stockfish, dépendances, disponibilité PWA, accessibilité et matrice Chromium/WebKit/Firefox | vérifier notices de licence, mise à jour et compatibilité des clients mis en cache ; audit a11y manuel |
| P2 | Comptes, profils, synchronisation, historique cloud | préférences versionnées ; import explicite des parties invité ; export/suppression des données |
| P2 | Matchmaking, transport push, classement Elo | serveur autoritaire ; opérations idempotentes ; résultat officiel une seule fois ; mode direct jamais classé |
| P2 | Nouvelles langues, date/heure, RTL, natif | garder les identifiants métier invariants ; contrôler layout, direction de lecture et stockage |
| P3 | Microservices, event sourcing intégral, framework natif, anti-triche ML | éviter avant besoin mesuré et trafic prouvé |

Le protocole, la persistance et le classement ne doivent jamais dépendre d'une phrase affichée ou d'un thème. Évaluer charge, latence, taille des PGN, stockage, quotas et coûts avant évolution de l'infrastructure ; ne pas activer de base ou service tiers par défaut.

## Validation

```bash
npm ci
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

Les nouveaux scénarios couvrent les catalogues, les résultats et PGN, la migration non destructive, les commandes directes, le protocole V1, le polling, la conservation de partie après changement de langue/rechargement, les parties multilingues, le clavier/focus et l'affichage 320px dans les six langues. Les tests serveur utilisent une instance Node locale, les tests directs un transport déterministe ; ils ne valident pas une instance Supabase déployée ou le service de matchmaking PeerJS public.
