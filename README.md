# ENCORE !

[Rejoindre le blind test](https://encore-blind-test.vico17.chatgpt.site/)

Le dossier `docs` sert de point d’entrée statique sur GitHub Pages. Il ouvre la page de connexion du jeu sur son domaine sécurisé. Les joueurs y saisissent un pseudo et le mot de passe partagé. Les 15 dernières parties sont conservées sur le même navigateur pour chaque pseudo. Un pseudo n’est pas une preuve d’identité.

## Publication

Dans Settings puis Pages, choisir Deploy from a branch, la branche main et le dossier /docs. La page statique ne reçoit aucun identifiant. Le serveur du jeu vérifie la session avant chaque accès à la page de jeu, aux extraits et aux images.

## Sources

- `src/connexion.html` affiche le formulaire sur le serveur du jeu.
- `src/jeu.template.html` contient les filtres, le lecteur, les profils et le classement. Les données de la sélection sont injectées au moment de la compilation.
- `src/serveur.mjs` gère les sessions, la limitation des tentatives et l’accès au stockage privé.
- `src/schema.sql` définit les tables de session et de limitation des tentatives.

La version partagée fonctionne déjà. Aucun déploiement du serveur n’est nécessaire pour publier la page d’entrée. Le code seul ne contient ni les enregistrements, ni les réponses du catalogue, ni les secrets de production.

Pour une instance autonome, utiliser Node.js récent et un fichier de données privé avec les champs JSON nommés dans `src/assembler.mjs`. Définir les origines HTTPS PUBLIC_ROOT et MEDIA_ROOT, puis lancer `node src/assembler.mjs chemin/vers/catalogue.json`. Le résultat dans `dist/server/index.js` est un module Worker. Associer une base D1 nommée DB, appliquer le schéma et configurer les secrets PASS_SALT, PASS_DIGEST, SERVER_KEY et MEDIA_ACCESS chez l’hébergeur. Ne jamais déposer ces valeurs ou le dossier compilé dans le dépôt. Le serveur de médias est réservé à cette instance. Les bornes de la piste spéciale correspondent à sa version actuelle et dépendent du fichier utilisé.
