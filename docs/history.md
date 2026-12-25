# Historique des parties — V0.7.0

## Comportement

L'onglet Partie ouvre **Mes parties**, avec un raccourci vers la session courante (ou le dernier échiquier) et vers l'accueil pour créer une nouvelle partie. Les parties archivées sont triées de la plus récente à la plus ancienne, filtrables par mode. Une archive s'ouvre en lecture seule, avec navigation des coups et export PGN. La session courante ne figure pas en double dans la liste.

Une fin de partie déclenche l'archivage. Une partie jouée mais remplacée avant son résultat est conservée comme interrompue (PGN `*`). Une annulation sans coup n'est pas archivée. Le remplacement ou l'oubli d'une session jouée est bloqué si son archivage échoue, afin de ne pas perdre la partie silencieusement. Les règles de confirmation, les horloges et la politique de reconnexion ne changent pas.

## Persistance et évolutivité

- La sauvegarde active existante reste dans localStorage, enrichie d'un `gameId` facultatif et stable. Les anciennes sauvegardes restent lisibles; leur identifiant est ajouté à la prochaine sauvegarde. Les parties locales et contre Stockfish utilisent un UUID; le multijoueur utilise l'identifiant de salon et la couleur du joueur.
- IndexedDB `square-chess-history`, version 1 : deux magasins atomiques, `summaries` (métadonnées légères, résultat métier, cadence, niveau, couleur) et `details` (PGN). Index composés par date + identifiant, et mode + date + identifiant. Les égalités de date sont départagées par identifiant.
- Transactions idempotentes : un même identifiant est mis à jour, un résultat terminé ne peut pas être écrasé par une version interrompue. Pas de secrets d'authentification ni de coordonnées réseau dans les archives.
- L'interface est chargée séparément via import dynamique; chaque page lit au plus 12 résumés visibles et un résumé de vérification supplémentaire (plus éventuellement la session active exclue). Aucun PGN n'est lu avec ces pages; un seul est lu lorsqu'une archive est ouverte. Le bouton Charger plus déclenche la lecture du lot suivant. Aucune base de données externe ou nouvelle dépendance.
- Les titres et résultats restent indépendants de la langue stockée; le rendu est localisé dans les six langues et la date suit les formats locaux.

## Limites délibérées

- Archive locale au navigateur/appareil: pas encore de compte, synchronisation cloud, classement ou nom de profil adverse. Effacer les données du navigateur efface également les archives. Une partie qui s'achève en ligne alors que le client est absent n'est archivée qu'après réception de son résultat; le mode direct peut être interrompu et ne promet pas la récupération après fermeture.
- Le dernier état récupérable de l'ancienne sauvegarde est conservé; les parties écrasées dans les anciennes versions ne peuvent pas être reconstruites.
- Les parties interrompues et l'historique local n'ont pas valeur de résultat officiel pour un futur classement. Un futur serveur devra attribuer les identifiants et résultats classés de manière autoritative, et pourra réutiliser le contrat de métadonnées/PGN avec une migration de schéma.
- Les annotations privées, premoves et horloges intermédiaires ne sont pas archivés; le PGN préserve la notation officielle des coups et du résultat.
