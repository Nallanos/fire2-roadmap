<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 3. Fermer le plan de contrôle

[Feuille de route](../ROADMAP.md#étape-3-fermer-le-plan-de-contrôle) · [avant : 2. Un exec qui rend la main](02-exec.md) · [après : 4. Un moteur à jour](04-moteur.md)

Aujourd’hui tout hôte qui joint le port gRPC (appels entre processus, sur HTTP/2) de l’orchestrateur peut s’inscrire comme worker : `RegisterWorker` ne vérifie aucune identité (`event_grpc.go:124`), et un second appel sous le même id remplace l’adresse du vrai worker (`repository.go:118`). L’orchestrateur envoie ensuite à cette adresse les `exec` des utilisateurs. L’inscription HTTP est ouverte à tous (`auth_http.go:48`). Le réseau de l’étape 6 donnera une IP aux VM : fermer le plan de contrôle avant, pas après. Le jeton de chaque worker reste exigé quand l’étape 6 posera son pare-feu, qui jette ce qui arrive des VM vers l’hôte : deux barrières. Les plafonds par compte (3.4) restent en option, utiles dès qu’une deuxième personne a un compte.

**À la fin** : fire2 refuse tout appel gRPC sans le jeton du worker concerné, n’écoute plus hors réseau privé sans option explicite, ferme son inscription et accepte des clés d’API révocables pour les agents.

**Si tu t’arrêtes ici** : Après 3.1, 3.2, 3.3, 3.11 et 3.10, le plan de contrôle est fermé dans les deux sens ; 3.12 le prouve de bout en bout : le dépôt peut être annoncé sans qu’un hôte du réseau puisse prendre la place d’un worker. 3.4 (plafonds par compte) peut attendre.

| Tâche | Durée |
|---|---|
| [3.1 Refuser l’écoute hors adresse privée](#31-refuser-lécoute-hors-adresse-privée) | 1 h |
| [3.2 Fermer l’inscription et le mot de passe public](#32-fermer-linscription-et-le-mot-de-passe-public) | 1 h 30 |
| [3.3 Créer des clés d’API révocables](#33-créer-des-clés-dapi-révocables) | 1 h 45 |
| [3.4 Plafonner les sandboxes et le TTL](#34-plafonner-les-sandboxes-et-le-ttl) | 1 h 30 |
| [3.5 Calculer le jeton de chaque worker](#35-calculer-le-jeton-de-chaque-worker) | 1 h 15 |
| [3.6 Poser les intercepteurs gRPC des deux sens](#36-poser-les-intercepteurs-grpc-des-deux-sens) | 1 h 30 |
| [3.7 Exiger le jeton côté orchestrateur](#37-exiger-le-jeton-côté-orchestrateur) | 2 h |
| [3.8 Envoyer le jeton depuis chaque worker](#38-envoyer-le-jeton-depuis-chaque-worker) | 1 h 30 |
| [3.9 Présenter le jeton de l’orchestrateur à chaque worker](#39-présenter-le-jeton-de-lorchestrateur-à-chaque-worker) | 1 h 30 |
| [3.10 Lister les workers sans adresse](#310-lister-les-workers-sans-adresse) | 1 h |
| [3.11 Exiger le jeton de l’orchestrateur côté worker](#311-exiger-le-jeton-de-lorchestrateur-côté-worker) | 1 h 45 |
| [3.12 Rejouer trois refus et le chemin qui marche](#312-rejouer-trois-refus-et-le-chemin-qui-marche) | 1 h 45 |

## 3.1 Refuser l’écoute hors adresse privée

*1 h ; après 2.8*

Le worker et l’API refusent de démarrer leur serveur gRPC sur une adresse qui n’est ni locale, ni privée, ni Tailscale, sauf si `FIRE2_ALLOW_PUBLIC_GRPC_BIND=1` est posé.

Quand `tailscale ip -4` échoue, le worker retombe sur une écoute sur toutes les interfaces (`cmd/worker/main.go:66`) et l’API fait pareil (`internal/app/config.go:87`) : un serveur sans authentification, qui crée des VM et lance des commandes en root, devient joignable depuis Internet avec pour seule trace un avertissement dans le journal. Le jeton des tâches suivantes circule en clair dans gRPC : c’est cette tâche qui l’empêche de sortir du réseau privé.

**Avant de commencer, parie.** Sur ta machine de dev sans Tailscale, `go run ./cmd/worker` avec `WORKER_GRPC_BIND_HOST` vide écoute sur quelle adresse, et que dit le journal ? Écris ta réponse avant de relire `cmd/worker/main.go` de la ligne 51 à 69.

### Le travail

1. Écris d’abord `TestCheckBind` dans `internal/packages/tailscale/bind_test.go`, un tableau de cas. Refusés : `""`, `0.0.0.0`, `::`, `203.0.113.7`, `100.128.0.1`, `172.32.0.1`, `example.com`. Acceptés : `127.0.0.1`, `::1`, `10.1.2.3`, `172.16.0.9`, `192.168.0.5`, `100.64.0.1`, `100.127.255.254`, `fd7a:115c:a1e0::1`. Avec l’option explicite, tout passe. Le test échoue : la fonction n’existe pas.
2. Crée `internal/packages/tailscale/bind.go` avec `CheckBind(host string, allowAny bool) error`. Une adresse passe si `netip.ParseAddr` la lit et que `IsLoopback()`, `IsPrivate()` ou le préfixe `100.64.0.0/10` la contient. Le message d’erreur nomme la variable `FIRE2_ALLOW_PUBLIC_GRPC_BIND`.
3. Dans `cmd/worker/main.go`, appelle `CheckBind(grpcBindHost, os.Getenv("FIRE2_ALLOW_PUBLIC_GRPC_BIND") == "1")` juste après le calcul de `grpcBindHost`, avant `sandboxmgr.ConfigFromEnv()`.
   - Emplacement : lignes 66 à 69. En cas d’erreur, fais `slog.Error` puis `os.Exit(1)`.
   - Exception `-reap-all` : ne fais pas ce contrôle quand `*reapAll` est vrai. Ce mode se lance à la main, service arrêté, sans l’environnement de `worker.env`, et ne sert aucun port.
   - Adresse jointe : remplace `grpcBindHost+":"+workerPort` (ligne 131) par `net.JoinHostPort(grpcBindHost, workerPort)`. Avec `::1`, la concaténation donne `::1:0` et `net.Listen` répond « too many colons ».
4. Même contrôle dans `cmd/api/main.go` pour `cfg.OrchestratorGRPCBindHost`, juste après `app.ConfigFromEnv()` (ligne 24), donc avant toute connexion à la base, et même `net.JoinHostPort` à la ligne 76. Une phrase pour le développement local : la cible `sandbox-start` de `make/sandbox.mk` pose `127.0.0.1` pour `ORCHESTRATOR_GRPC_BIND_HOST` (API), `WORKER_GRPC_BIND_HOST` et `WORKER_ADVERTISED_HOST` (chaque worker), sinon rien ne démarre sans Tailscale (`make sandbox-smoke` n’est pas vérifié ici : il faut `/dev/kvm`).

### Où regarder

- [`cmd/worker/main.go:66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L66) : le repli sur toutes les interfaces quand l’adresse Tailscale manque
- [`internal/app/config.go:87`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L87) : le même repli côté API
- [`cmd/api/main.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L75) : la goroutine qui ouvre le gRPC de l’API
- [`internal/packages/tailscale/tailscale.go:19`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/tailscale/tailscale.go#L19) : `IPv4()`, à côté de qui poser `bind.go`
- [`make/sandbox.mk:40`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L40) : `sandbox-start`, qui lance l’API et les workers en local
- [`internal/packages/worker/monitoring.go:21`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L21) : `detectWorkerAddress` saute le loopback : d’où `WORKER_ADVERTISED_HOST`

Notions : Adresse d’écoute (bind), Plage 100.64.0.0/10.

### La preuve

```bash
echo "== règle d'adresse"
go test -count=1 -v -run '^TestCheckBind$' ./internal/packages/tailscale/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== binaires lancés avec 0.0.0.0"
bin=$(mktemp -d)
go build -o "$bin/worker" ./cmd/worker && go build -o "$bin/api" ./cmd/api || echo "build=echec"
sortie=$(WORKER_ID=essai-refus ORCHESTRATOR_GRPC_ADDR=127.0.0.1:1 WORKER_GRPC_BIND_HOST=0.0.0.0 FIRECRACKER_SANDBOX_DIR="$bin/sandboxes" timeout 20 "$bin/worker" 2>&1); code=$?
echo "worker_refuse_bind=$(grep -q FIRE2_ALLOW_PUBLIC_GRPC_BIND <<<"$sortie" && [ $code -ne 0 ] && echo oui || echo non)"
sortie=$(ORCHESTRATOR_GRPC_BIND_HOST=0.0.0.0 timeout 20 "$bin/api" 2>&1); code=$?
echo "api_refuse_bind=$(grep -q FIRE2_ALLOW_PUBLIC_GRPC_BIND <<<"$sortie" && [ $code -ne 0 ] && echo oui || echo non)"
sortie=$(ORCHESTRATOR_GRPC_BIND_HOST=0.0.0.0 FIRE2_ALLOW_PUBLIC_GRPC_BIND=1 FIRE2_CONTROL_AUTH=off DATABASE_URL=postgresql://nobody@127.0.0.1:1/none timeout 20 "$bin/api" 2>&1)
echo "api_option_lue=$(grep -qiE 'connection refused|failed to connect|river migrate' <<<"$sortie" && ! grep -q FIRE2_ALLOW_PUBLIC_GRPC_BIND <<<"$sortie" && echo oui || echo non)"
rm -rf "$bin"
```

Le test de la règle passe, puis le worker et l’API, lancés avec `0.0.0.0`, sortent en erreur avec un message qui nomme `FIRE2_ALLOW_PUBLIC_GRPC_BIND`, sans avoir ouvert de port ; avec l’option posée, l’API ne refuse plus pour cette raison et échoue plus loin, sur la base inaccessible.

- [ ] le test de la règle d’adresse passe
- [ ] le worker refuse d’écouter sur 0.0.0.0
- [ ] l’API refuse d’écouter sur 0.0.0.0
- [ ] l’option explicite est lue : l’API ne refuse plus pour cette raison et va jusqu’à la base
- [ ] rien n’a échoué ni paniqué

<details><summary>Trois indices</summary>

1. Où regarder : `cmd/worker/main.go` de la ligne 51 à 69 pour le repli, et la documentation du paquet `net/netip` (`ParseAddr`, `IsPrivate`, `IsLoopback`, `Prefix.Contains`).
2. Notion : une écoute sur `0.0.0.0` ou sur une chaîne vide accepte les connexions de toutes les interfaces, publiques comprises ; Tailscale numérote ses machines dans `100.64.0.0/10`.
3. Écris les refus avant les acceptations : chaque refus est un cas où le service serait joignable de l’extérieur.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `100.64.0.1` passe et `100.128.0.1` non, alors que ni l’une ni l’autre ne vient des plages privées classiques, et pourquoi refuser `localhost` au lieu de le résoudre ?

- `IsPrivate` couvre les plages privées de la RFC 1918 (10/8, 172.16/12, 192.168/16) et `fc00::/7`, pas `100.64.0.0/10` : Tailscale y numérote ses machines, donc le préfixe est écrit à part.
- Un nom se résout par le DNS ou `/etc/hosts` au moment de l’écoute : l’adresse réelle échappe au contrôle. On exige une adresse littérale.
- Un contrôle au démarrage qui sort en erreur arrête le service ; un avertissement dans un journal n’arrête rien.

</details>

## 3.2 Fermer l’inscription et le mot de passe public

*1 h 30*

`POST /api/auth/signup` répond 403 sans code d’invitation valide, `cmd/devtoken` exige un mot de passe, et `EnsureUser` refuse un compte existant dont le mot de passe diffère.

Aujourd’hui une adresse avec `@` et 8 caractères suffisent pour créer un compte (`auth_http.go:53`). `cmd/devtoken` a une adresse et un mot de passe par défaut écrits dans le code (`cmd/devtoken/main.go:20`), et `EnsureUser` rend un jeton sans expiration pour un compte existant sans comparer le mot de passe (`service.go:92`).

### Le travail

1. Écris d’abord `TestSignupPolicy` dans `internal/packages/orchestrator/auth_http_test.go`, avec un faux `authpkg.Repository` en mémoire (les six méthodes de `repository_postgres.go:14`) : sans invitation configurée, 403 ; code faux, 403 ; code juste, 201 ; mode ouvert explicite, 201 sans code. Puis `TestEnsureUserRefusesAnotherPassword` dans `internal/packages/auth/service_test.go`.
2. Ajoute à `app.Config` et à `ConfigFromEnv` (`config.go:67`) `SIGNUP_INVITE_CODES` (liste séparée par des virgules) et `SIGNUP_OPEN=1`. Aucun code et pas d’ouverture explicite : inscription fermée.
3. `NewAuthHandlers` (`auth_http.go:21`) reçoit cette politique par une option ; `app.go:54` la lui passe. `signUp` (`auth_http.go:48`) la vérifie avant de lire l’e-mail et le mot de passe : champ `invite` du corps JSON, comparé à chaque code avec `subtle.ConstantTimeCompare`, sinon 403.
4. `EnsureUser` (`service.go:92`) : si l’e-mail existe, `bcrypt.CompareHashAndPassword` sur le mot de passe donné, et `ErrInvalidCreds` en cas d’écart.
5. Dans `cmd/devtoken/main.go`, retire le mot de passe par défaut et lis `-password` ou `FIRE2_DEV_PASSWORD`.
   - Sans mot de passe : sors avec le code 2 et un message d’usage qui nomme `-password`, avant d’ouvrir la base.
   - `make/sandbox.mk`, cible `sandbox-token` (ligne 67) : échoue avec un message si `FIRE2_DEV_PASSWORD` est vide. Le Makefile exporte déjà le `.env`.
   - Compte de développement existant : il a le mot de passe par défaut que tu retires de `cmd/devtoken/main.go`. Mets cette ancienne valeur dans `FIRE2_DEV_PASSWORD` de ton `.env` : `make sandbox-token` appelle `devtoken` sans `-email`, donc toujours ce compte.
   - Si tu ne le fais pas, `make sandbox-token` échoue avec `ErrInvalidCreds` le jour où `.sandbox/token-local` est supprimé.
6. Documente les deux variables et le champ `invite` dans le `README.md` (tableau des routes) et dans `internal/app/CLAUDE.md`, puis relance l’API d’essai.
   - Formulaire : `web/src/pages/Signup.tsx` n’envoie pas de code (`web/src/api/client.ts:67`). Il recevra 403 tant que tu ne l’adaptes pas : note-le.
   - Relance : `SIGNUP_INVITE_CODES=code-essai-3-2 bash ~/fire2-api-essai.sh`, sans `SIGNUP_OPEN`. `FIRE2_DEV_PASSWORD` vient du `.env`, que le script lit.
   - Vérification : `f2 api GET /health`. Sans relance, l’ancien binaire répond 201 à l’inscription sans code.
   - Le compte créé par la preuve reste dans la base d’essai.

### Où regarder

- [`internal/packages/orchestrator/auth_http.go:48`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L48) : `signUp`, où poser la politique
- [`internal/packages/auth/service.go:92`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L92) : `EnsureUser`, qui ne compare pas le mot de passe
- [`cmd/devtoken/main.go:20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/devtoken/main.go#L20) : les deux défauts publics
- [`internal/app/config.go:67`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L67) : `ConfigFromEnv`, où lire les variables
- [`internal/packages/auth/repository_postgres.go:14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/repository_postgres.go#L14) : l’interface à simuler dans le test

Notions : Comparaison à temps constant.

### La preuve

```bash
source ../fire2-roadmap/outils/f2.sh
echo "== inscription anonyme"
if f2 api GET /health | grep -q '^http=200'; then
  anon() { curl -s -o /dev/null -w '%{http_code}' -X POST "http://$API_HOST/api/auth/signup" -H 'Content-Type: application/json' -d "$1"; }
  echo "signup_sans_invitation=$(anon '{"email":"anonyme@exemple.test","password":"motdepasse-essai"}')"
  echo "signup_mauvaise_invitation=$(anon '{"email":"anonyme@exemple.test","password":"motdepasse-essai","invite":"code-faux"}')"
  echo "signup_bonne_invitation=$(anon '{"email":"essai-'$$'-'$RANDOM'@exemple.test","password":"motdepasse-essai","invite":"code-essai-3-2"}')"
else
  echo "api_injoignable_ou_refusee"
fi
echo "== tests"
go test -count=1 -v -run '^(TestSignupPolicy|TestEnsureUserRefusesAnotherPassword)$' ./internal/packages/orchestrator/ ./internal/packages/auth/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== devtoken"
sortie=$(DATABASE_URL=postgresql://nobody@127.0.0.1:1/none FIRE2_DEV_PASSWORD= go run ./cmd/devtoken 2>&1); code=$?
echo "devtoken_sans_mot_de_passe=$([ $code -ne 0 ] && grep -q -- '-password' <<<"$sortie" && echo refuse || echo accepte)"
```

Une inscription sans code et une avec un faux code répondent 403, une avec le bon code répond 201, les deux tests passent, et `devtoken` sans mot de passe sort en erreur en nommant `-password`. Le compte créé par l’essai reste dans la base d’essai.

L’orchestrateur d’essai tourne avec le binaire de cette tâche, `SIGNUP_INVITE_CODES=code-essai-3-2` et sans `SIGNUP_OPEN`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] sans code et avec un faux code, l’inscription est refusée
- [ ] le bon code d’invitation est accepté
- [ ] les deux tests passent
- [ ] devtoken refuse de démarrer sans mot de passe
- [ ] rien n’a échoué et l’API répondait

<details><summary>Trois indices</summary>

1. Où regarder : `auth_http.go` de la ligne 48 à 74 et `service.go` de la ligne 89 à 111.
2. Notion : comparer un code d’invitation avec `==` s’arrête au premier octet différent et laisse deviner le code par mesure de durée ; `crypto/subtle` compare en temps constant.
3. Que doit répondre `signUp` quand aucune politique n’est configurée : fermé ou ouvert ? Le choix par défaut est celui qu’un oubli de configuration produit.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `EnsureUser` doit-il comparer le mot de passe d’un compte existant, alors que `devtoken` tourne chez toi avec un accès direct à la base ?

- Un compte peut exister déjà sous l’adresse demandée, créé par quelqu’un d’autre ; sans comparaison, `devtoken` rend alors un jeton pour ce compte-là.
- Le jeton rendu n’expire jamais (`CreateNonExpiringSession`) : l’accès à ce compte durerait aussi longtemps que la session reste en base.
- L’échec doit être bruyant et arriver avant d’écrire le jeton : un jeton valide dans `.sandbox/token-local` serait pris pour le tien.

</details>

## 3.3 Créer des clés d’API révocables

*1 h 45 ; après 2.8*

Un agent appelle l’API avec l’en-tête `X-API-Key` ; la clé se crée par `POST /api/keys`, se révoque par `DELETE /api/keys/{id}`, et la base n’en garde que l’empreinte SHA-256.

Un agent de dev (un client MCP, le protocole d’outils des agents, ou Claude Code) n’a aujourd’hui qu’une session : `cmd/devtoken` en fabrique une sans expiration (`service.go:116`) que seul son porteur peut fermer, et `sessions.token` est stocké en clair (`008_users_and_sessions.sql:13`). Une clé dédiée se révoque seule, et une fuite de la base ne donne rien d’utilisable.

### Le travail

1. Écris d’abord `TestAPIKeyLifecycle` (tag `integration`, comme `internal/app/app_integration_test.go`) : créer une clé, l’utiliser (200), la révoquer, la réutiliser (401), essayer une clé inconnue (401), vérifier qu’une clé ne crée pas de clé (403) et que la ligne en base ne contient pas la clé en clair.
2. Migration `internal/db/migrations/016_api_keys.sql` : table `api_keys` (`id`, `user_id` avec `ON DELETE CASCADE` vers `users`, `name`, `prefix`, `key_hash` unique, `created_at`, `last_used_at` et `revoked_at` nullables), index sur `user_id`, et la section `migrate:down`. Prends le premier numéro libre après celui de l’étape 2 (`015_sandbox_expires_at.sql`).
3. Dans `internal/packages/auth`, ajoute `CreateAPIKey`, `AuthenticateAPIKey` et `RevokeAPIKey(userID, id)`.
   - `CreateAPIKey` : rend la clé en clair une seule fois (`f2k_` suivi de 32 octets aléatoires en hexadécimal, sur le modèle de `randomToken`, `service.go:148`). Elle stocke `prefix` (les 8 premiers caractères) et `sha256(clé)`.
   - `AuthenticateAPIKey` : hache la clé, la cherche, refuse une clé révoquée et met `last_used_at` à jour au plus une fois par minute.
   - Interface : ces méthodes entrent dans `authpkg.Repository`. Ajoute-les aussi au faux dépôt en mémoire de `TestSignupPolicy` (3.2), qui n’en a que six.
4. Ajoute les routes dans `app.go:56`, sous `RequireAuth` : `POST /api/keys`, `GET /api/keys` et `DELETE /api/keys/{id}`.
   - `POST /api/keys` : corps `{"name":"…"}`, réponse 201 avec `id`, `name`, `prefix`, `key`. Elle répond 403 quand l’appel est authentifié par une clé.
   - `GET /api/keys` : jamais la clé. Un tableau JSON à la racine, sans objet qui l’enveloppe (la preuve lit le tableau directement), avec par clé `id`, `name`, `prefix`, `created_at`, `last_used_at`.
   - `DELETE /api/keys/{id}` : 204 ; 404 si la clé n’est pas à toi, comme `http.go:345`.
5. `RequireAuth` (`auth_http.go:143`) lit d’abord `X-API-Key`, sinon `Authorization: Bearer`, et note dans le contexte si une clé a servi : pose-le par une fonction `authedByAPIKey(ctx) bool`, que la création de clé (pas 4) lit et que l’étape 16 reprend sous ce nom. Ajoute `X-API-Key` à `AllowedHeaders` (`app.go:38`).
6. Branche la clé dans le serveur MCP (`cmd/mcp/main.go`), applique la migration, puis relance l’API d’essai.
   - Variable : `FIRE2_API_KEY`, envoyée en `X-API-Key` au lieu de `Authorization` par `send` (`client.go:155`).
   - Gardes : celles qui sortent sans `FIRE2_TOKEN` ni e-mail et mot de passe (`main.go:40`, `client.go:120`) doivent accepter aussi une clé, sinon le serveur refuse de démarrer avec elle seule. Ajoute la variable au tableau du `README.md`, à côté de `FIRE2_TOKEN`.
   - Migration : `make sandbox-migrate`, comme en 2.6. `DATABASE_URL` (avec `sslmode=disable`) et `DBMATE_NO_DUMP_SCHEMA` viennent du `.env` de 1.7. Seule garde : `DATABASE_URL` non vide (`make/sandbox.mk:26`).
   - Base visée : affiche `DATABASE_URL` et vérifie qu’elle vise la base de l’orchestrateur d’essai, jamais la production.
   - Relance : `bash ~/fire2-api-essai.sh`. Sans elle, `POST /api/keys` répond 404 ou 500.

### Où regarder

- [`internal/packages/auth/service.go:116`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L116) : `CreateNonExpiringSession`, la session sans expiration que remplace une clé
- [`internal/db/migrations/008_users_and_sessions.sql:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L13) : `token` en clair comme clé primaire
- [`internal/packages/orchestrator/auth_http.go:143`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L143) : `RequireAuth`, où lire le nouvel en-tête
- [`internal/app/app.go:56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L56) : les routes de `/api` et leur middleware
- [`cmd/mcp/client.go:155`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L155) : l’envoi de `Authorization` par le serveur MCP
- [`e2b-dev/infra packages/shared/pkg/keys/key.go:18`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/keys/key.go#L18) : E2B hache ses clés en SHA-256 et ne garde pas la clé

Notions : Empreinte d’une clé, Comparaison à temps constant.

### La preuve

```bash
source ../fire2-roadmap/outils/f2.sh
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
if f2 api GET /health | grep -q '^http=200'; then
  rep=$(f2 api POST /api/keys '{"name":"essai-3-3"}')
  corps=$(grep -v '^http=' <<<"$rep")
  cle=$(jq -r '.key // empty' <<<"$corps"); id=$(jq -r '.id // empty' <<<"$corps")
  echo "== création"
  echo "creation_$(grep '^http=' <<<"$rep")"
  echo "== usage"
  echo "avec_cle=$(code -H "X-API-Key: $cle" "http://$API_HOST/api/sandboxes")"
  echo "cle_inconnue=$(code -H 'X-API-Key: f2k_inconnue' "http://$API_HOST/api/sandboxes")"
  echo "cle_ne_cree_pas_de_cle=$(code -X POST -H "X-API-Key: $cle" -H 'Content-Type: application/json' -d '{"name":"x"}' "http://$API_HOST/api/keys")"
  echo "liste_sans_secret=$(f2 api GET /api/keys | grep -v '^http=' | jq -r 'if length > 0 and all(.[]; has("key") | not) then "oui" else "non" end')"
  echo "== révocation"
  f2 api DELETE "/api/keys/$id" | grep '^http=' | sed 's/^/revocation_/'
  echo "apres_revocation=$(code -H "X-API-Key: $cle" "http://$API_HOST/api/sandboxes")"
else
  echo "api_injoignable_ou_refusee"
fi
echo "== test"
go test -tags integration -count=1 -v -run '^TestAPIKeyLifecycle$' ./internal/app/ 2>&1 | grep -E '^(--- |ok|FAIL)'
```

La clé créée ouvre la liste des sandboxes, ne peut pas créer d’autre clé, n’apparaît pas dans la liste des clés, cesse de marcher dès qu’elle est révoquée, et le test d’intégration confirme que la base ne contient pas la clé en clair.

Docker tourne. L’orchestrateur d’essai tourne avec le binaire de cette tâche, migration 016 appliquée (`make sandbox-migrate` en local).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la clé ouvre l’API
- [ ] une clé ne crée pas de clé
- [ ] création en 201, inconnue refusée, liste sans secret, révocation en 204
- [ ] la clé révoquée est refusée
- [ ] le cycle de vie des clés passe, base comprise

<details><summary>Trois indices</summary>

1. Où regarder : `auth_http.go` de la ligne 129 à 160 (lecture du jeton et contexte) et `repository_postgres.go` pour le modèle d’accès à la base.
2. Notion : on stocke `sha256(clé)` ; à l’usage on hache la clé reçue et on cherche la ligne par égalité sur l’empreinte, ce qui évite de comparer des secrets en Go.
3. Que doit voir l’utilisateur de `GET /api/keys` pour reconnaître une clé sans pouvoir la rejouer ? Pense à ce que `prefix` permet.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la création d’une clé exige une session et refuse une clé, alors que lister et révoquer sont permis aux deux ?

- Une clé volée qui pourrait créer des clés se renouvellerait elle-même : révoquer la première ne couperait plus l’accès du voleur.
- Lister et révoquer ne donnent aucun pouvoir nouveau : un agent peut se couper lui-même sans risque.
- L’empreinte SHA-256 suffit parce que la clé est aléatoire sur 256 bits : un sel ou bcrypt ne servent qu’aux mots de passe choisis par des humains.

</details>

## 3.4 Plafonner les sandboxes et le TTL

*1 h 30 ; en option*

Un compte ne peut pas avoir plus de `SANDBOX_MAX_PER_USER` sandboxes actives (429 au-delà) ni demander un `ttl` au-dessus de `SANDBOX_MAX_TTL` (400), à la création comme à la prolongation. Tâche facultative : elle devient utile dès qu’une deuxième personne a un compte.

Le `ttl` accepte n’importe quel entier positif (`http.go:121`) et rien ne compte les sandboxes d’un compte : une boucle de `POST` suffit à remplir toutes les places de la flotte pour des années. Les clés de la tâche précédente rendent cette boucle facile à écrire pour un agent.

**Avant de commencer, parie.** Sans verrou, 20 créations simultanées avec un quota de 3 : combien passent ? Écris un nombre avant de lancer le test, puis compare.

### Le travail

1. Écris d’abord `TestCreateSandboxRefusesOverQuotaAndTTL` (tag `integration`, dans `internal/app`, avec les assistants de `app_integration_test.go`) : quota de 2, la troisième création répond 429 ; `ttl` au-dessus du plafond, 400 ; 20 créations simultanées avec un quota de 3, exactement 3 réussissent. Pose explicitement les deux plafonds dans la `Config` du test.
2. Ajoute `SANDBOX_MAX_PER_USER` (entier, défaut 10) et `SANDBOX_MAX_TTL` (durée Go, défaut `24h`) à `app.Config` et `ConfigFromEnv`, avec `durationFromEnv` (`config.go:121`) ; passe-les à `NewHTTPHandlers` (`http.go:38`). Une valeur à `0` veut dire sans plafond : le banc (`test/divergence/cluster.go:116`) et `app_integration_test.go:69` construisent `Config` par un littéral, donc à 0, et leurs `POST` (ttl 3600 par défaut) doivent continuer à passer.
3. Dans `createSandbox`, juste après le calcul du TTL (`http.go:121`), refuse `body.TTL` au-dessus du plafond en 400 avec le plafond dans le message : l’agent apprend la limite au lieu de recevoir une durée tronquée.
4. Ajoute `CountActiveByUser` à `sandbox.Repository` (`repository_postgres.go:17`, une seule implémentation) et applique le quota dans la transaction de `createSandbox`.
   - Statuts comptés : ceux de `ClaimTTLExpired` (`repository_reconcile.go:80`), plus `pausing`, `paused` et `resuming` dès que l’étape 15 les crée. Une sandbox en pause garde sa place ; sans cela, un compte contourne le quota en mettant en pause puis en recréant.
   - Verrou : dans la transaction ouverte à `http.go:178`, avant le `Create` de la ligne 186, prends `pg_advisory_xact_lock(hashtext(<id du compte>))`, puis compte.
   - Refus : au-delà du quota, 429 avec un message qui donne le compte et le maximum.
   - Code d’erreur : le refus passe par `writeError` avec le code `quota_exceeded`, non réessayable, dès que 17.8 est faite.
5. Applique la même fonction de plafond à `POST /api/sandboxes/{id}/timeout` créée à l’étape 2 (non vérifié ici : son code n’existe pas au commit épinglé), avant l’appel à `ExtendExpiry` : un `ttl` trop grand doit rendre 400, pas 409.
6. Documente les deux variables, dont le sens de `0`, dans `internal/app/CLAUDE.md` et le `README.md`.
7. Avant la preuve, relance l’orchestrateur d’essai avec les deux plafonds : `SANDBOX_MAX_PER_USER=2 SANDBOX_MAX_TTL=1h bash ~/fire2-api-essai.sh`, puis vérifie `f2 api GET /health`.
   - Sans cette relance, la preuve reçoit 201 au lieu de 400 et de 429.
   - Après la preuve : relance sans les deux variables (défauts). Avec un quota de 2, les démos qui gardent plusieurs sandboxes vivantes recevraient un 429 : la mesure de l’étape 7 en crée cinq, et la rafale de l’étape 17 (`-charge`) en crée autant que de places.

### Où regarder

- [`internal/packages/orchestrator/http.go:121`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L121) : le TTL accepté sans borne
- [`internal/packages/orchestrator/http.go:178`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L178) : la transaction de création, où compter sous verrou
- [`internal/packages/sandbox/repository_reconcile.go:80`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L80) : la liste des statuts non terminaux
- [`internal/app/config.go:121`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L121) : `durationFromEnv`
- [`internal/packages/orchestrator/http.go:345`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L345) : le 404 donné à un sandbox qui n’est pas à toi, modèle de réponse

Notions : Verrou consultatif Postgres.

### La preuve

```bash
source ../fire2-roadmap/outils/f2.sh
code() { sed -n 's/^http=//p'; }
echo "== course"
go test -tags integration -count=1 -v -run '^TestCreateSandboxRefusesOverQuotaAndTTL$' ./internal/app/ 2>&1 | grep -E '^(--- |ok|FAIL)'
if f2 api GET /health | grep -q '^http=200'; then
  echo "== plafond de durée"
  rep=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":7200}')
  echo "ttl_trop_long=$(code <<<"$rep")"
  [ "$(code <<<"$rep")" = 201 ] && f2 rm "$(grep -v '^http=' <<<"$rep" | jq -r .id)" >/dev/null
  echo "== quota"
  ids=""; refus=""
  for i in 1 2 3 4 5; do
    rep=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":300}')
    c=$(code <<<"$rep")
    if [ "$c" = 201 ]; then ids="$ids $(grep -v '^http=' <<<"$rep" | jq -r .id)"; else refus=$c; break; fi
  done
  echo "crees_avant_refus=$(wc -w <<<"$ids" | tr -d ' ')"
  echo "refus_quota=$refus"
  premier=$(cut -d' ' -f2 <<<"$ids")
  echo "prolongation_trop_longue=$(f2 api POST "/api/sandboxes/$premier/timeout" '{"ttl":86400000}' | code)"
  for id in $ids; do f2 rm "$id" >/dev/null; done
else
  echo "api_injoignable_ou_refusee"
fi
```

Un `ttl` de 2 heures donne 400 à la création et un `ttl` démesuré à la prolongation, au plus 2 sandboxes sont créées avant un 429, et le test des 20 créations simultanées passe.

Docker tourne. L’orchestrateur d’essai tourne avec le binaire de cette tâche, `SANDBOX_MAX_PER_USER=2` et `SANDBOX_MAX_TTL=1h`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] un TTL au-dessus du plafond est refusé à la création
- [ ] au plus 2 sandboxes avant le refus
- [ ] le refus de quota est un 429
- [ ] la prolongation au-delà du plafond est refusée
- [ ] le test de quota et de course passe

<details><summary>Trois indices</summary>

1. Où regarder : `http.go` de la ligne 101 à 200 (création) et la documentation de Postgres sur les verrous consultatifs (`pg_advisory_xact_lock`).
2. Notion : un verrou consultatif est un verrou que l’application nomme par un entier ; Postgres garantit seulement l’exclusion entre ceux qui demandent le même entier.
3. Quelle valeur de `Retry-After` donnerais-tu à un 429 de quota ? Réponds avant de coder : la bonne réponse est peut-être de ne pas en mettre.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi compter et insérer dans la même transaction, sous un verrou par compte, plutôt qu’un `SELECT COUNT` avant l’insertion ?

- Deux requêtes simultanées lisent toutes deux `quota - 1` actifs puis insèrent chacune : le quota est dépassé sans qu’aucune des deux ait un bug visible.
- `pg_advisory_xact_lock` sérialise les créations d’un même compte sans verrouiller de ligne et se relâche au commit ou au rollback.
- Refuser un TTL trop long en 400 plutôt que le tronquer en silence : l’agent sait quelle limite il a touchée.

</details>

## 3.5 Calculer le jeton de chaque worker

*1 h 15*

Un paquet `internal/packages/controlauth` calcule le jeton d’un worker à partir d’une graine et de son id ; `cmd/workertoken` imprime le jeton d’un id. Rien n’est encore branché.

Aucun appel gRPC ne porte d’identité aujourd’hui (`worker_pool.go:84`, `event_grpc.go:344`). L’orchestrateur doit présenter au worker un jeton qu’il peut produire : un hash stocké en base ne se renvoie pas. Un jeton `HMAC(graine, id)` se recalcule des deux côtés, est lié à l’id par construction et ne demande aucune table.

### Le travail

1. Écris d’abord `TestWorkerTokenIsBoundToItsID` dans `internal/packages/controlauth/controlauth_test.go` : même graine et même id donnent le même jeton ; un autre id ou une autre graine, un autre jeton ; 64 caractères hexadécimaux ; `ParseSeed` refuse une graine de moins de 32 octets. Il échoue : le paquet n’existe pas.
2. `WorkerToken(seed []byte, workerID string) string` rend l’hexadécimal de HMAC-SHA256 de la graine sur `"fire2/worker/v1\x00" + workerID`. `ParseSeed(hex string)` refuse moins de 32 octets.
3. `cmd/workertoken/main.go` : `-worker-id` obligatoire, graine lue dans `FIRE2_CONTROL_SEED`, jeton seul sur la sortie standard, code de sortie non nul sans graine, comme `cmd/devtoken`.

### Où regarder

- [`internal/packages/orchestrator/worker_pool.go:84`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L84) : la connexion de l’orchestrateur vers un worker, en clair
- [`internal/packages/orchestrator/event_grpc.go:344`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L344) : la connexion d’un worker vers l’orchestrateur, en clair
- [`cmd/devtoken/main.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/devtoken/main.go#L45) : modèle d’une commande qui imprime un secret seul

Notions : HMAC.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run '^TestWorkerTokenIsBoundToItsID$' ./internal/packages/controlauth/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== jetons"
graine=$(printf 'ab%.0s' $(seq 32))
a1=$(FIRE2_CONTROL_SEED=$graine go run ./cmd/workertoken -worker-id essai-a)
a2=$(FIRE2_CONTROL_SEED=$graine go run ./cmd/workertoken -worker-id essai-a)
b=$(FIRE2_CONTROL_SEED=$graine go run ./cmd/workertoken -worker-id essai-b)
echo "meme_id_meme_jeton=$([ -n "$a1" ] && [ "$a1" = "$a2" ] && echo oui || echo non)"
echo "ids_differents_jetons_differents=$([ -n "$b" ] && [ "$a1" != "$b" ] && echo oui || echo non)"
echo "longueur_jeton=${#a1}"
echo "sans_graine_refuse=$(FIRE2_CONTROL_SEED= go run ./cmd/workertoken -worker-id essai-a >/dev/null 2>&1 && echo non || echo oui)"
```

Le test passe ; deux appels sur le même id donnent le même jeton de 64 caractères, un autre id en donne un autre, et la commande refuse de produire un jeton sans graine.

- [ ] le test du jeton passe
- [ ] le jeton est stable pour un id
- [ ] deux ids donnent deux jetons
- [ ] le jeton fait 64 caractères
- [ ] sans graine, la commande refuse

<details><summary>Trois indices</summary>

1. Où regarder : la documentation de `crypto/hmac` et de `encoding/hex`, et `cmd/devtoken/main.go` pour une commande qui imprime un secret seul.
2. Notion : un HMAC mélange une clé secrète et un message ; ici le message est l’id du worker, donc le jeton de B n’est jamais celui de A.
3. Que doit faire `ParseSeed` d’une graine trop courte : refuser, ou compléter ? Une graine devinable donne tous les jetons.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un jeton calculé avec une graine plutôt qu’un hash stocké en base, et que perd-on avec ce choix ?

- L’orchestrateur doit présenter le jeton au worker : un hash ne se renvoie pas, un HMAC se recalcule.
- Le jeton est lié à l’id par construction : celui de B ne produit jamais le jeton de A, et aucune table n’est à tenir à jour.
- On perd la révocation d’un seul worker : on change la graine, puis on redéploie tous les jetons, et une graine volée donne tous les jetons.

</details>

## 3.6 Poser les intercepteurs gRPC des deux sens

*1 h 30 ; après 3.5*

`controlauth` fournit les intercepteurs gRPC unaire et de flux des deux services et l’option de connexion qui porte le jeton, testés sur un vrai serveur gRPC. Rien n’est encore branché.

Sans intercepteur, chaque méthode gRPC (`RegisterWorker`, `ExecInSandbox`…) devrait vérifier le jeton elle-même, et une méthode ajoutée à l’étape 8 sans cette vérification resterait ouverte. L’intercepteur est l’endroit unique du contrôle.

### Le travail

1. Écris d’abord dans `controlauth_test.go` `TestOrchestratorInterceptorRefuses` : vrai serveur gRPC sur `127.0.0.1:0` qui sert `OrchestratorService` ; sans jeton, `Unauthenticated` ; jeton d’un autre id, `Unauthenticated` ; bon jeton mais `worker_id` du corps différent de l’en-tête, `PermissionDenied` ; bon jeton, succès ; jeton calculé avec une ancienne graine, accepté. Puis `TestWorkerInterceptorRefuses` : même chose pour `WorkerService`.
2. Côté appelant : `DialOption(workerID, token)` pose `authorization: Bearer <jeton>` et `x-fire2-worker-id` par `grpc.WithPerRPCCredentials`. `RequireTransportSecurity()` répond `false` : sans cela gRPC refuse d’envoyer des credentials sur un canal en clair, ce qu’est `insecure.NewCredentials()` ici.
3. Côté serveur, écris `OrchestratorServerOptions(seeds ...[]byte)` et `WorkerServerOptions(workerID, token string)`, qui rendent chacun un intercepteur unaire et un intercepteur de flux.
   - Flux : les `.proto` de contrôle n’en ont aucun aujourd’hui, mais 8.10 ajoute `FollowProcessLog` et 18.x `TunnelPort` côté worker. L’intercepteur de flux écrit ici les couvre dès leur création.
   - Pose-les avec `grpc.ChainUnaryInterceptor` et `grpc.ChainStreamInterceptor`, jamais avec `grpc.UnaryInterceptor` : un serveur qui en a déjà un (celui de `simworker.go:127`) paniquerait à la construction (« already set and may not be reset »).
   - Comparaison du jeton avec `hmac.Equal`.
   - Orchestrateur : compare aussi l’id de l’en-tête au `GetWorkerId()` de la requête, par une petite interface locale.
4. Écris dans `docs/ARCHITECTURE.md` une section « Authentification du plan de contrôle ».
   - Contenu : le schéma, l’ordre de déploiement, la rotation, et ce qui n’est pas couvert (révoquer un seul worker).
   - Ordre de déploiement : chaque côté envoie avant que l’autre exige, parce que gRPC ignore les métadonnées qu’il ne connaît pas.
   - Rotation : nouvelle graine, puis nouveaux jetons à redéployer. `FIRE2_CONTROL_SEED_PREVIOUS` ne couvre que les appels des workers vers l’orchestrateur.
   - Piège : un worker n’accepte qu’un seul jeton, donc une rotation coupe les appels de l’orchestrateur vers les workers pas encore redéployés.
   - Garde la graine précédente jusqu’à ce que tous les workers aient leur nouveau jeton. Sinon leurs heartbeats sont refusés pour de bon et ils sortent en 78 après 10 minutes, que systemd ne relance pas.

### Où regarder

- [`internal/packages/orchestrator/worker_pool.go:84`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L84) : la connexion de l’orchestrateur vers un worker, en clair
- [`internal/packages/orchestrator/event_grpc.go:344`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L344) : la connexion d’un worker vers l’orchestrateur, en clair
- [`internal/packages/worker/grpc_client.go:216`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L216) : le serveur du worker et sa chaîne d’intercepteurs
- [`proto/orchestrator/v1/orchestrator.proto:11`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L11) : les trois appels que l’orchestrateur reçoit

Notions : Intercepteur gRPC, Credentials par appel, Comparaison à temps constant.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run '^(TestOrchestratorInterceptorRefuses|TestWorkerInterceptorRefuses)$' ./internal/packages/controlauth/ 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Les deux tests passent : chaque intercepteur refuse sans jeton, avec le jeton d’un autre id et avec un `worker_id` qui ne correspond pas, et laisse passer le bon.

- [ ] l’intercepteur de l’orchestrateur refuse et accepte comme prévu
- [ ] l’intercepteur du worker refuse et accepte comme prévu
- [ ] rien n’a échoué

<details><summary>Trois indices</summary>

1. Où regarder : la documentation de `google.golang.org/grpc/credentials` (`PerRPCCredentials`) et de `grpc.ChainUnaryInterceptor`, `grpc.ChainStreamInterceptor`.
2. Notion : un intercepteur lit les métadonnées de la requête (`metadata.FromIncomingContext`) avant d’appeler le vrai handler ; il refuse en renvoyant une erreur `status`.
3. Écris le test du bon jeton avec le mauvais `worker_id` dans le corps : c’est le cas où un jeton valide sert à parler au nom d’un autre.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `RequireTransportSecurity` répond `false`, et pourquoi l’orchestrateur compare-t-il l’id de l’en-tête au `worker_id` du corps ?

- Les connexions de contrôle sont en clair (`insecure.NewCredentials()`) : gRPC refuse d’y envoyer des credentials par appel si on ne le déclare pas.
- Sans la comparaison, le jeton valide de B servirait à parler au nom de A.
- Le jeton voyage en clair : il protège de l’inscription anonyme, pas d’une écoute du réseau privé. Le transport chiffré n’est pas couvert ici.

</details>

## 3.7 Exiger le jeton côté orchestrateur

*2 h ; après 3.1, 3.6*

L’orchestrateur refuse `RegisterWorker`, `ReportWorkerHeartbeat` et `IngestSandboxEvent` sans le jeton du worker nommé ; les workers simulés du banc l’envoient ; les scénarios F1 à F3 (à écrire dans `scenarios_control_test.go`) sont verts et les autres scénarios du banc aussi.

`RegisterWorker` accepte n’importe quel appelant (`event_grpc.go:124`) et son `ON CONFLICT (id) DO UPDATE` remplace l’adresse du worker existant et monte son jeton de fencing (`repository.go:118`) : un hôte quelconque détourne les `exec` d’un worker, et le vrai processus est écarté comme périmé.

**Avant de commencer, parie.** Avant de lancer F1, F2 et F3 sur le code d’aujourd’hui : lesquels échouent, et un d’eux échoue-t-il pour une autre raison que l’absence de contrôle ?

### Le travail

1. Rouge d’abord : dans `test/divergence/scenarios_control_test.go`, écris `TestF1_RegisterWithoutATokenIsRefused`, `TestF2_AnotherWorkersTokenCannotRegisterUnderThatID` et `TestF3_ATokenForOneIDCannotSpeakForAnother` (jeton valide de B, en-tête B, corps au nom de A : `PermissionDenied`, et la ligne `worker` de A garde son adresse et son jeton de fencing). Ajoute `Cluster.OrchestratorAs(id)` à côté de `Orchestrator()` (`cluster.go:324`), qui porte le jeton d’un id. Lance-les : ils échouent, c’est le trou.
2. Dans `app.Config`, ajoute `ControlSeeds [][]byte`, lu par `ConfigFromEnv` dans `FIRE2_CONTROL_SEED` et `FIRE2_CONTROL_SEED_PREVIOUS`.
   - `FIRE2_CONTROL_SEED_PREVIOUS` : facultative.
   - `FIRE2_CONTROL_AUTH=off` : désactive seulement l’exigence ; un processus qui a un jeton l’envoie quand même.
   - Graine : fabrique-la une fois par `openssl rand -hex 32` (64 caractères hexadécimaux), puis mets `FIRE2_CONTROL_SEED=<graine>` dans le `.env` : `~/fire2-essai.sh` et le script de l’API d’essai le lisent tous les deux.
   - Sans graine et sans `off` : `cmd/api` sort en erreur en nommant les deux variables, juste après `ConfigFromEnv` et le `CheckBind` de 3.1.
   - Preuve de 3.1 : relancée plus tard, elle voit encore son message, parce que sa troisième commande pose `FIRE2_CONTROL_AUTH=off` pour atteindre la base.
3. Côté serveur : `cmd/api/main.go:78` passe `controlauth.OrchestratorServerOptions(cfg.ControlSeeds...)` à `ServeEventGRPC` (`event_grpc.go:327`, qui accepte déjà des `grpc.ServerOption`), et `cluster.go:149` fait de même avec une graine de test commune (`testutil.ControlSeed`).
4. Banc : `simworker.go:111` et `legacy.go:48` dialent avec `DialOption(id, WorkerToken(seed, id))` (le `LegacyWorker` de A3 doit envoyer le sien pour que son refus reste celui que A3 attend). `TestD2_DuplicatedAndMisorderedEvents` (`scenarios_lifecycle_test.go:192`) envoie ses `IngestSandboxEvent` avec `c.Orchestrator()`, sans jeton : remplace-le par `c.OrchestratorAs("w1")`, sinon il reçoit `Unauthenticated` au lieu du `FailedPrecondition` qu’il attend. `Orchestrator()` reste pour F1.
5. Pour l’état local, relance l’API d’essai par `FIRE2_CONTROL_AUTH=off bash ~/fire2-api-essai.sh` (le script de 1.7).
   - Raison : les vrais workers n’envoient pas encore de jeton (3.8). Sans graine l’API refuse de démarrer, et avec une graine elle refuserait le worker d’essai.
   - `sandbox-start` pose lui aussi `FIRE2_CONTROL_AUTH=off` pour l’API.
   - `docs/ARCHITECTURE.md` : note l’ordre, workers d’abord, orchestrateur ensuite.
   - Flotte qui tourne : l’état entre 3.7 et 3.8 ne se déploie pas tel quel ; fais 3.8 avant de poser une graine en ligne.
6. Lance les six scénarios de la preuve, puis la suite complète du banc : les 21 scénarios existants passent avec le contrôle actif.

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:124`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124) : `RegisterWorker`, sans aucune identité
- [`internal/packages/worker/repository.go:118`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L118) : le `ON CONFLICT` qui remplace l’adresse
- [`internal/packages/worker/heartbeat.go:109`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L109) : `refusedForGood` : `Unauthenticated` et `PermissionDenied` y sont déjà des refus définitifs
- [`test/divergence/cluster.go:149`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/cluster.go#L149) : le serveur gRPC de l’orchestrateur dans le banc
- [`test/divergence/legacy.go:48`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/legacy.go#L48) : le client du worker d’ancienne génération
- [`test/divergence/scenarios_lifecycle_test.go:192`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/scenarios_lifecycle_test.go#L192) : D2, qui appelle l’orchestrateur sans jeton

Notions : Jeton de fencing, Credentials par appel.

### La preuve

```bash
echo "== scénarios du plan de contrôle et trois anciens"
go test -tags integration -timeout 20m -count=1 -v -run 'TestF[123]_|TestA1_|TestB3_|TestD2_' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== démarrage sans graine"
bin=$(mktemp -d)
go build -o "$bin/api" ./cmd/api || echo "build=echec"
sortie=$(ORCHESTRATOR_GRPC_BIND_HOST=127.0.0.1 FIRE2_CONTROL_SEED= FIRE2_CONTROL_AUTH= timeout 20 "$bin/api" 2>&1); code=$?
echo "api_sans_graine_refuse=$(grep -q FIRE2_CONTROL_SEED <<<"$sortie" && [ $code -ne 0 ] && echo oui || echo non)"
rm -rf "$bin"
```

Les scénarios F1, F2 et F3 passent avec A1, B3 et D2 (un worker qui redémarre se réinscrit avec son jeton, un événement hors ordre garde son refus), et l’API refuse de démarrer sans graine.

Docker tourne (le banc démarre un Postgres par scénario).

- [ ] les six scénarios passent
- [ ] aucun scénario ni aucune compilation n’échoue
- [ ] l’API refuse de démarrer sans graine

<details><summary>Trois indices</summary>

1. Où regarder : `event_grpc.go` de la ligne 124 à 175, et `heartbeat.go` de la ligne 105 à 119 pour ce que le worker fait d’un refus.
2. Notion : le jeton de fencing sépare un processus de son remplaçant, le jeton d’authentification prouve qui parle ; ce sont deux questions et deux champs.
3. Pour chaque scénario rouge, relis la ligne de la table `worker` de A avant et après l’appel de l’intrus : c’est elle qui prouve le détournement.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Le heartbeat d’un worker légitime porte son id dans le corps et dans l’en-tête. Pourquoi l’intercepteur compare-t-il les deux, et pourquoi le jeton de fencing ne suffit-il pas à prouver qui appelle ?

- Sans comparaison, le jeton valide de B servirait à parler au nom de A : un worker compromis agirait pour tous les autres.
- Le jeton de fencing sépare les incarnations d’un même worker, il ne prouve pas l’identité : `RegisterWorker` prend `GREATEST(base, présenté) + 1`, donc n’importe quel appelant peut présenter un nombre plus haut.
- `Unauthenticated` (pas de jeton valide) et `PermissionDenied` (jeton valide, mauvais id) sont deux causes ; le worker traite les deux en refus définitif (`refusedForGood`) et sort en 78 après 10 minutes.

</details>

## 3.8 Envoyer le jeton depuis chaque worker

*1 h 30 ; après 3.1, 3.7*

Le worker envoie son jeton à l’orchestrateur et sort en erreur sans lui ; le déploiement Ansible donne à chaque hôte son propre jeton.

Tant que les vrais workers n’envoient rien, l’orchestrateur ne peut pas exiger le jeton sur une flotte. Le jeton est lié à l’id : `worker-vm-1` et `worker-vm-2` (`ansible/inventory/hosts.yml`) ont deux jetons, jamais un seul partagé.

**Avant de commencer, parie.** Si le worker envoie son jeton mais que l’orchestrateur n’exige rien (`FIRE2_CONTROL_AUTH=off`), que se passe-t-il, et pourquoi est-ce le bon état intermédiaire d’un déploiement ?

### Le travail

1. Écris d’abord `TestNewEventClientPassesItsDialOptions` dans `internal/packages/orchestrator/event_grpc_test.go` : un `grpc.NewServer` avec `OrchestratorServerOptions(seed)` qui sert `UnimplementedOrchestratorServiceServer` ; `NewEventClient` avec `DialOption(id, WorkerToken(seed, id))` reçoit `Unimplemented` (le contrôle a laissé passer), sans l’option `Unauthenticated`. Il ne compile pas : `NewEventClient` n’accepte pas d’options.
2. Fais accepter des `grpc.DialOption` à `NewEventClient` (`event_grpc.go:343`), et passe-lui `controlauth.DialOption(workerID, os.Getenv("WORKER_TOKEN"))` dans `cmd/worker/main.go:114`.
   - Sans `WORKER_TOKEN` et sans `FIRE2_CONTROL_AUTH=off` : le worker sort en erreur en nommant `WORKER_TOKEN`.
   - Place du contrôle : juste après le `CheckBind` de 3.1 (lignes 66 à 69), donc avant `sandboxmgr.ConfigFromEnv()` et `Validate()` (ligne 77), qui sortent sans jailer installé avec un message qui ne nomme pas `WORKER_TOKEN`. Il vient aussi avant le verrou du dossier (ligne 86).
   - `*reapAll` : saute le contrôle, car `-reap-all` se lance à la main, service arrêté, sans l’environnement du fichier `worker.env`.
3. Dans Ansible, fais calculer `worker_token` par `lookup('pipe', ...)` dans `ansible/roles/fire2_worker/defaults/main.yml`, puis donne-le à `worker.env.j2`.
   - Commande : `cd {{ playbook_dir }}/.. && go run ./cmd/workertoken -worker-id {{ worker_id }}`, lancée sur le poste qui exécute Ansible, avec `FIRE2_CONTROL_SEED` lue dans son environnement.
   - Le `cd` est nécessaire : `lookup('pipe')` s’exécute dans `ansible/`, non à la racine du dépôt (code du plugin `pipe`, `cwd=self._templar.basedir`, non essayé ici faute d’Ansible).
   - `worker.env.j2` reçoit `WORKER_TOKEN={{ worker_token }}` ; la graine n’est jamais copiée sur un worker.
   - Un `assert` dans `tasks/main.yml:3` exige un `worker_token` de 64 caractères.
   - Même fichier de défauts : fixe `worker_port` à `7002` au lieu de `0` (port tiré au hasard). L’étape 16 demande d’ouvrir le port `7002` de la machine du worker, et l’orchestrateur le lit de toute façon dans le heartbeat.
4. `ansible/roles/fire2_orchestrator/templates/api.env.j2` reçoit `FIRE2_CONTROL_SEED`, lue dans l’environnement du poste comme `tailscale_authkey` (`group_vars/all.yml:12`) ; `tasks/main.yml` de ce rôle gagne un `assert` : `lookup('env','FIRE2_CONTROL_SEED') | length == 64`, avec un `fail_msg` qui nomme la variable (sans lui, un `ansible-playbook` lancé sans la variable rend `FIRE2_CONTROL_SEED=` vide et l’API sort en erreur au redémarrage). `sandbox-start` pose `FIRE2_CONTROL_AUTH=off` pour chaque worker local.
5. Dans la section de `docs/ARCHITECTURE.md` écrite à la tâche 3.6, ajoute l’ordre de ce changement : workers d’abord (ils envoient un jeton que l’ancien orchestrateur ignore, ce que `grpc-go` 1.79.1, la version de `go.mod`, accepte : un serveur sans intercepteur ignore `authorization` et `x-fire2-worker-id`, essayé à blanc), orchestrateur ensuite.

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:343`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L343) : `NewEventClient`, sans options
- [`cmd/worker/main.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L114) : le client vers l’orchestrateur
- [`cmd/worker/main.go:86`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L86) : le verrou du dossier, avant lequel poser le contrôle
- [`cmd/worker/main.go:19`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L19) : `-reap-all`, à laisser sortir sans jeton
- [`ansible/roles/fire2_worker/defaults/main.yml:23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L23) : `worker_id`, d’où le jeton se calcule
- [`ansible/group_vars/all.yml:12`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/all.yml#L12) : `tailscale_authkey`, le modèle d’un secret lu dans l’environnement du poste
- [`ansible/roles/fire2_worker/defaults/main.yml:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L13) : `worker_port: 0`, le port tiré au hasard

Notions : Credentials par appel.

### La preuve

```bash
echo "== test"
go test -count=1 -v -run '^TestNewEventClientPassesItsDialOptions$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== worker sans jeton"
bin=$(mktemp -d)
go build -o "$bin/worker" ./cmd/worker || echo "build=echec"
sortie=$(WORKER_ID=essai-refus ORCHESTRATOR_GRPC_ADDR=127.0.0.1:1 WORKER_GRPC_BIND_HOST=127.0.0.1 WORKER_TOKEN= FIRE2_CONTROL_AUTH= FIRECRACKER_SANDBOX_DIR="$bin/sandboxes" timeout 20 "$bin/worker" 2>&1); code=$?
echo "worker_sans_jeton_refuse=$(grep -q WORKER_TOKEN <<<"$sortie" && [ $code -ne 0 ] && echo oui || echo non)"
echo "worker_sans_jeton_dossier=$([ -e "$bin/sandboxes" ] && echo cree || echo intact)"
rm -rf "$bin"
```

Le test passe, et un worker lancé sans `WORKER_TOKEN` sort en erreur en nommant la variable, même sans jailer installé, sans avoir pris le verrou ni créé son dossier.

- [ ] le client d’événements porte les options de connexion
- [ ] le worker refuse de démarrer sans jeton
- [ ] le refus vient avant le verrou du dossier
- [ ] rien n’a échoué

<details><summary>Trois indices</summary>

1. Où regarder : `cmd/worker/main.go` de la ligne 14 à 112 pour l’ordre de démarrage, et `ansible/roles/fire2_worker/templates/worker.env.j2`.
2. Notion : un `lookup('pipe', …)` Ansible s’exécute sur le poste qui lance Ansible, pas sur l’hôte cible.
3. Que doit afficher le worker, et à quel moment, pour qu’on comprenne la cause sans lire le code ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le jeton se calcule-t-il par hôte dans Ansible, sans copier la graine sur les workers ?

- Le jeton est `HMAC(graine, worker_id)` : chaque hôte a son id, donc son jeton ; une valeur unique partagée ne marcherait que pour un seul id.
- Un worker qui détient la graine pourrait produire le jeton de n’importe quel autre : la graine reste sur le poste et l’orchestrateur.
- `-reap-all` se lance à la main, hors du service : lui exiger le jeton bloquerait la commande de maintenance pour rien.

</details>

## 3.9 Présenter le jeton de l’orchestrateur à chaque worker

*1 h 30 ; après 3.8*

L’orchestrateur présente à chaque appel vers un worker le jeton de ce worker, lié à son id. Un ancien worker l’ignore : rien ne casse à ce stade.

Le worker, root sur sa machine, sert `CreateSandbox`, `RemoveSandbox` et `ExecInSandbox` à quiconque joint son port (`worker/grpc_client.go:204`). Avant que le worker exige un jeton (3.11), l’orchestrateur doit déjà l’envoyer, sinon le déploiement coupe les `exec` entre les deux. `WorkerClient` ne reçoit aujourd’hui que l’adresse : il ne sait pas pour quel worker il diale.

**Avant de commencer, parie.** Si l’orchestrateur envoie un jeton à un worker qui n’a pas encore l’intercepteur de 3.11, l’appel réussit-il ? Écris ta réponse avant de relire `grpc.NewServer` dans `ServeGRPC`.

### Le travail

1. Rouge d’abord : `TestWorkerClientPresentsTheWorkerToken` dans `worker_pool_test.go`. Un faux serveur de worker installe `controlauth.WorkerServerOptions("w1", WorkerToken(seed, "w1"))` (de 3.6). Un client ouvert pour `w1` appelle `GetWorkerInfo` et réussit ; un client ouvert pour `w2` sur la même adresse reçoit `Unauthenticated`. Le test ne compile pas : le pool ne prend pas d’id de worker.
2. Orchestrateur : `WorkerClient(ctx, address)` (`worker_pool.go:56`) devient `WorkerClient(ctx, workerID, address)`. Les cinq appelants ont la ligne `worker` sous la main : `remove_sandbox.go:32`, `http.go:386`, `http.go:562`, `create_sandbox_worker.go:266` et `:390`. `NewClient` (`orchestrator/grpc_client.go:32`) prend les credentials ; modifie ses appelants des lignes 91 et 114 de `grpc_client.go` et de `worker_pool_test.go:103`. `DestroySandboxOnWorker` (ligne 126, qui l’appelle ligne 127) n’a pas d’id de worker et personne ne l’appelle : après `grep -rn DestroySandboxOnWorker .`, supprime-la.
3. La clé du pool (`worker_pool.go:45`, `conns map[string]*pooledConn`) devient le couple (id du worker, adresse), et `clientPool.get(address)` (ligne 60) devient `get(workerID, address)` : la boucle d’éviction et les `delete` comptent par cette clé. Sans cela, la connexion en cache garde le jeton du premier worker venu pour cette adresse. Mets à jour les cinq appels `pool.get` de `worker_pool_test.go` (lignes 137, 138, 139, 165 et 180).
4. La connexion (`worker_pool.go:83`) ajoute `controlauth.DialOption(workerID, WorkerToken(seed, workerID))` ; la graine arrive par `orchestrator.SetWorkerAuth(seeds)`, appelé une fois par `cmd/api` quand `ControlSeeds` n’est pas vide. Sans graine (`FIRE2_CONTROL_AUTH=off`), aucun jeton n’est envoyé. Les appelants de `NewClient` dans le scheduler (lignes 91 et 114) ont `worker.ID` et `selected.Worker.ID` : ils présentent eux aussi `DialOption(id, WorkerToken(seed, id))` avec la graine de `SetWorkerAuth`.
5. Dans la section de `docs/ARCHITECTURE.md` écrite à la tâche 3.6, note l’ordre de ce changement : orchestrateur d’abord, workers ensuite (3.11).
   - Raison : l’orchestrateur envoie un jeton que l’ancien worker ignore.
   - Règle pour la suite, champ ajouté à ce que le worker envoie : l’orchestrateur d’abord.
   - Règle pour la suite, nouvel appel de l’orchestrateur vers le worker : les workers d’abord.
   - Règle pour la suite, version ou protocole minimum : à relever en dernier, quand tous les workers annoncent le nouveau niveau.

### Où regarder

- [`internal/packages/orchestrator/worker_pool.go:83`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L83) : la connexion vers un worker, où ajouter les credentials
- [`internal/packages/worker/grpc_client.go:216`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L216) : le serveur du worker et ses intercepteurs
- [`internal/packages/orchestrator/http.go:562`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L562) : l’appel d’`exec` vers le worker

Notions : Credentials par appel.

### La preuve

```bash
echo "== test du pool"
go test -count=1 -v -run '^TestWorkerClientPresentsTheWorkerToken$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== compilation et paquets"
go build ./... 2>&1 && echo "compilation=oui" || echo "compilation=non"
go test -count=1 ./internal/packages/orchestrator/ ./internal/packages/controlauth/ 2>&1 | grep -E '^(ok|FAIL|---)'
```

Le test du pool passe : un client au nom du bon worker réussit, un client au nom d’un autre reçoit `Unauthenticated`. Tout le dépôt compile avec la nouvelle signature de `WorkerClient`.

Docker tourne si tu veux relancer la suite du banc ensuite ; cette preuve n’en a pas besoin.

- [ ] le pool présente le jeton du worker nommé
- [ ] tout le dépôt compile
- [ ] les paquets de l’orchestrateur et de `controlauth` passent
- [ ] rien n’a échoué

<details><summary>Trois indices</summary>

1. Où regarder : `worker_pool.go` en entier (50 lignes utiles) et les cinq appelants de `WorkerClient` (`grep -n 'WorkerClient(' -r internal`).
2. Notion : la connexion du pool est partagée par adresse ; les credentials par appel sont fixés à la création de la connexion, donc avec l’id du worker qui l’a ouverte.
3. Si deux workers se retrouvent un jour sur la même adresse, quel jeton la connexion gardée en cache porte-t-elle ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `WorkerClient` prend-il l’id du worker en plus de l’adresse, et que se passe-t-il si l’orchestrateur est livré après les workers ?

- Le jeton est lié à l’id : sans lui, le pool ne sait pas quel jeton calculer pour cette connexion.
- Les credentials par appel sont fixés à l’ouverture de la connexion, donc avec l’id du worker qui l’a ouverte.
- Orchestrateur d’abord : l’ancien worker ignore le jeton, rien ne casse. Workers d’abord (3.11) : ils exigent un jeton que l’orchestrateur n’envoie pas encore, et `CreateSandbox` et `ExecInSandbox` reviennent `Unauthenticated`.

</details>

## 3.10 Lister les workers sans adresse

*1 h ; après 3.2*

`GET /api/workers` rend, derrière une session, l’id, le statut, la capacité et le dernier heartbeat de chaque worker, sans adresse ni port.

L’étape 11 y lit le `status` d’un worker et l’étape 16 y ajoute version et sandboxes. L’adresse d’un worker est une cible : la route ne doit pas la rendre (`repository.go:118` montre ce qu’un hôte peut en faire).

### Le travail

1. Rouge d’abord : `TestListWorkers_Minimal` (tag `integration`, dans `internal/app/app_integration_test.go`, avec ses assistants) : sans session, 401 ; avec une session, un tableau d’objets qui portent `id`, `status`, `capacity` et `last_heartbeat`, sans `address` ni `port`.
2. Ajoute `GET /api/workers` dans `app.go:56`, sous `RequireAuth`, par `workerRepo.List` (`repository.go:237`), avec une structure de réponse qui ne copie que ces quatre champs.
3. Ajoute une ligne `GET /api/workers` au `README.md` : session requise, champs rendus, pas d’adresse.

### Où regarder

- [`internal/packages/worker/repository.go:129`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L129) : la montée du jeton de fencing qu’un `RegisterWorker` accepté provoquerait
- [`internal/packages/worker/repository.go:237`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L237) : `List`, la lecture de tous les workers

### La preuve

```bash
echo "== route"
go test -tags integration -count=1 -v -run '^TestListWorkers_Minimal$' ./internal/app/ 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Le test passe : 401 sans session, quatre champs avec une session, aucun `address` ni `port`.

Docker tourne (le test d’intégration démarre un Postgres).

- [ ] la liste demande une session et cache les adresses
- [ ] rien n’a échoué

<details><summary>Trois indices</summary>

1. Où regarder : `app.go:56` pour les routes sous `RequireAuth`, `repository.go:237` pour `List`.
2. Notion : une structure de réponse explicite ne rend que ce qu’elle déclare, contrairement à la ligne de base copiée telle quelle.
3. Quel champ de la ligne `worker` ajouté à l’étape 16 voudrais-tu ne jamais rendre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la liste des workers ne rend-elle pas l’adresse, alors que l’orchestrateur la connaît ?

- Une session d’utilisateur n’a pas besoin de l’adresse pour savoir si un worker est vivant.
- L’adresse est la cible des `exec` : la rendre aide un hôte qui voudrait l’usurper ou la joindre.
- Une structure de réponse dédiée évite qu’un champ ajouté plus tard à la ligne `worker` fuite sans que personne le décide.

</details>

## 3.11 Exiger le jeton de l’orchestrateur côté worker

*1 h 45 ; après 3.9*

Le worker refuse tout appel de `WorkerService` qui ne porte pas son jeton, sauf avec `FIRE2_CONTROL_AUTH=off` ; les six serveurs de worker des bancs de test installent le même contrôle.

Le worker, root sur sa machine, sert `CreateSandbox`, `RemoveSandbox` et `ExecInSandbox` à quiconque joint son port (`worker/grpc_client.go:204`). Le code le dit en commentaire (`worker/grpc_client.go:33`) et ne s’appuie que sur l’adresse d’écoute : une fois le jeton exigé, joindre le port ne suffit plus. L’étape 6 posera un pare-feu sur ce port : le jeton reste exigé quand même, une règle mal écrite ne doit pas suffire à ouvrir `ExecInSandbox`.

### Le travail

1. Rouge d’abord : `TestF4_WorkerRefusesCallsWithoutTheOrchestratorToken` dans `scenarios_control_test.go`. Après `AddWorker`, appelle directement le port du worker (`SimWorker.Port()`, `simworker.go:188`) sans jeton puis avec le jeton d’un autre id : `Unauthenticated` les deux fois ; puis `c.Create()` par l’API réussit, parce que l’orchestrateur porte le bon jeton.
2. Worker : `cmd/worker/main.go:131` passe `controlauth.WorkerServerOptions(workerID, os.Getenv("WORKER_TOKEN"))` à `ServeGRPC` (qui accepte déjà des `grpc.ServerOption`, `grpc_client.go:204`) ; la chaîne qui contient `TimingInterceptor` (`grpc_client.go:216`) reste. Avec `FIRE2_CONTROL_AUTH=off`, `cmd/worker` ne passe aucune option : c’est l’état intermédiaire du déploiement, le worker envoie son jeton (3.8) sans exiger celui de l’orchestrateur.
3. Ajoute `controlauth.AnyWorkerServerOptions(seed)`, qui accepte le jeton valide de n’importe quel id, et installe-le dans les faux serveurs des bancs.
   - Pourquoi : les faux serveurs ne connaissent pas leur id.
   - Où l’installer : `testutil/fakeworker.go:161`, `app_integration_test.go:277`, `test/minimal_config_test.go:52` et `worker_pool_test.go:175`.
   - `simworker.go:127` et `legacy.go:54` : ils connaissent leur id et prennent `WorkerServerOptions`.
   - `simworker.go:127` construit aujourd’hui son serveur avec `grpc.UnaryInterceptor(w.intercept)` : passe `w.intercept` par `grpc.ChainUnaryInterceptor`, après le contrôle d’authentification. En `grpc.UnaryInterceptor` il s’exécuterait avant le contrôle et simulerait la partition, le délai ou la réponse perdue avant tout refus.
   - `TestMain` : chaque paquet de test qui passe par `WorkerClient` appelle `SetWorkerAuth(testutil.ControlSeed)`, et `newCluster` aussi. Le paquet `test/` passe par `CreateSandboxOnLeastUsedWorkerWithScheduler` (`minimal_config_test.go`), donc par `NewClient` (3.9) et n’a pas de `TestMain` : crée-en un qui appelle aussi `SetWorkerAuth`.
4. Dans la section de `docs/ARCHITECTURE.md` écrite à la tâche 3.6, ajoute que ce changement vient en dernier : workers ensuite, une fois l’orchestrateur de 3.9 déployé. Pour livrer 3.8 et 3.11 ensemble sur une flotte qui tourne, passe par l’état intermédiaire avec `FIRE2_CONTROL_AUTH=off` côté worker, puis retire-le.

### Où regarder

- [`internal/packages/worker/grpc_client.go:216`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L216) : le serveur du worker et ses intercepteurs
- [`internal/packages/worker/grpc_client.go:33`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L33) : le commentaire qui dit que l’API n’est pas authentifiée
- [`test/divergence/simworker.go:127`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/simworker.go#L127) : le serveur gRPC du worker simulé
- [`internal/testutil/fakeworker.go:161`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L161) : le faux worker partagé des tests

Notions : Credentials par appel, Intercepteur gRPC.

### La preuve

```bash
echo "== banc de divergence"
go test -tags integration -timeout 20m -count=1 -v -run 'TestF4_|TestA1_|TestB3_|TestC1_' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== paquets sans Docker"
go test -count=1 ./internal/packages/orchestrator/ ./internal/packages/worker/ ./internal/packages/controlauth/ ./test/ 2>&1 | grep -E '^(ok|FAIL|---)'
```

F4 passe avec A1, B3 et C1 (création, redémarrage, remplacement), et les paquets de l’orchestrateur, du worker et de `controlauth` passent avec les faux serveurs authentifiés.

Docker tourne (le banc démarre un Postgres par scénario).

- [ ] F4 et les trois scénarios anciens passent
- [ ] les paquets sans Docker passent
- [ ] rien n’a échoué

<details><summary>Trois indices</summary>

1. Où regarder : `ServeGRPC` (`worker/grpc_client.go:204`) et les six `grpc.NewServer` des bancs (`grep -rn 'RegisterWorkerServiceServer' .`).
2. Notion : `FIRE2_CONTROL_AUTH=off` retire l’exigence côté serveur seulement ; l’envoi du jeton de 3.8 reste.
3. Pourquoi un faux serveur de test qui ne connaît pas son id peut-il vérifier quand même le jeton ? Que garde-t-il de la vérification réelle ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Dans quel ordre déployer 3.8, 3.9 puis 3.11 sur une flotte qui tourne, et que voit-on si on inverse l’ordre pour 3.11 ?

- 3.8 : workers d’abord (ils envoient un jeton que l’ancien orchestrateur ignore), orchestrateur ensuite.
- 3.9 : orchestrateur d’abord (il envoie un jeton que l’ancien worker ignore), workers ensuite avec 3.11.
- À l’envers, le worker exige un jeton que l’orchestrateur n’envoie pas : les heartbeats passent encore, mais `CreateSandbox` et `ExecInSandbox` reviennent `Unauthenticated`.
- `FIRE2_CONTROL_AUTH=off` côté worker donne l’état intermédiaire : il envoie sans exiger.

</details>

## 3.12 Rejouer trois refus et le chemin qui marche

*1 h 45 ; démo de l’étape ; après 3.1, 3.2, 3.3, 3.11, 3.10*

Une commande montre trois refus (sans jeton, jeton d’un autre worker, inscription anonyme), une sandbox créée et utilisée avec les bons jetons, la liste des workers sans leur adresse, puis les 25 scénarios du banc de divergence au vert.

Chaque tâche de l’étape a sa preuve, mais aucune ne montre le plan de contrôle fermé de bout en bout sur la vraie machine. Sans cette démo, un jeton mal posé dans Ansible se découvre le jour où un worker ne s’inscrit plus.

**La démo.** Tu lances la commande : trois appels sont refusés (sans jeton, avec le jeton d’un autre worker, inscription anonyme), une sandbox se crée et répond avec les bons jetons, la liste des workers ne montre aucune adresse, les 25 scénarios du banc de divergence passent, et rien ne reste sur la machine du worker.

### Le travail

1. Écris `cmd/ctlprobe/main.go`, une sonde d’une cinquantaine de lignes, avec les options `-addr`, `-worker-id` et `-token` (vide permis).
   - Appel : un `RegisterWorker` d’un worker fictif, avec `controlauth.DialOption` quand un jeton est donné.
   - Sortie : une ligne `code=<nom du code gRPC>`, soit `code=OK` si l’appel passe.
   - Id : prends toujours un id fictif, jamais celui du worker d’essai ni son jeton. Un `RegisterWorker` accepté sous le vrai id écraserait son adresse (`repository.go:118`) et monterait son jeton de fencing (`repository.go:129`), donc écarterait le vrai processus.
2. Rassemble dans le tableau du `README.md` toutes les variables de l’étape : `FIRE2_ALLOW_PUBLIC_GRPC_BIND`, `FIRE2_CONTROL_SEED`, `FIRE2_CONTROL_SEED_PREVIOUS`, `FIRE2_CONTROL_AUTH`, `WORKER_TOKEN`, `SIGNUP_INVITE_CODES`, `SIGNUP_OPEN`, `FIRE2_DEV_PASSWORD`, `FIRE2_API_KEY`. Si tu as fait 3.4, ajoute `SANDBOX_MAX_PER_USER` et `SANDBOX_MAX_TTL`.
3. Redéploie la pile d’essai par `~/fire2-essai.sh` (1.8) : le worker d’abord, puis l’API, avec `FIRE2_CONTROL_SEED` dans le `.env` et sans `FIRE2_CONTROL_AUTH`.
   - Ordre : celui de `docs/ARCHITECTURE.md`, valable ici parce que la pile d’essai ne garde aucune sandbox pendant le redéploiement. Sur une flotte qui tourne, passe par l’état intermédiaire de 3.11.
   - Graine : exporte-la aussi dans le terminal de la démo, qui en tire le jeton de l’intrus : `export FIRE2_CONTROL_SEED=$(sed -n 's/^FIRE2_CONTROL_SEED=//p' .env)`.
   - Exporte `ORCH_GRPC` : `127.0.0.1:7001` pour cette pile.
4. Lance la commande, colle la sortie, puis relis la ligne `sans_jeton` : le code doit venir de l’intercepteur (`Unauthenticated`), pas d’une connexion refusée (`Unavailable`). `f2 clean` attend jusqu’à 60 s la fin du nettoyage, puis `f2 inv apres` compte ce qui reste sur la machine du worker.

### Où regarder

- [`internal/packages/worker/repository.go:129`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L129) : la montée du jeton de fencing qu’un `RegisterWorker` accepté provoquerait
- [`internal/packages/orchestrator/auth_http.go:48`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L48) : `signUp`, la porte HTTP
- [`test/divergence/CLAUDE.md:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L1) : comment lancer la suite et lire un scénario rouge
- [`docs/state-divergence.md:20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L20) : la commande de la suite complète
- [`internal/packages/worker/repository.go:237`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L237) : `List`, la lecture de tous les workers

### La preuve

```bash
source ../fire2-roadmap/outils/f2.sh
f2 inv avant >/dev/null
id=essai-sonde-$$
sonde() { go run ./cmd/ctlprobe -addr "$ORCH_GRPC" -worker-id "$id" "$@" 2>&1 | grep -m1 '^code='; }
echo "== trois refus"
echo "sans_jeton: $(sonde)"
intrus=$(go run ./cmd/workertoken -worker-id intrus 2>/dev/null)
echo "jeton_autre_worker: $([ -n "$intrus" ] && sonde -token "$intrus" || echo code=jeton_non_calcule)"
echo "inscription_anonyme: $(curl -s -o /dev/null -w '%{http_code}' -X POST "http://$API_HOST/api/auth/signup" -H 'Content-Type: application/json' -d '{"email":"anonyme@exemple.test","password":"motdepasse-essai"}')"
echo "== avec les bons jetons"
sb=$(f2 new) && f2 run "$sb" 'echo bonjour'
f2 clean
echo "workers_sans_session=$(curl -s -o /dev/null -w '%{http_code}' "http://$API_HOST/api/workers")"
echo "workers_liste=$(f2 api GET /api/workers | grep -v '^http=' | jq -r 'if type == "array" and length > 0 and all(.[]; has("id") and has("status") and has("capacity") and has("last_heartbeat") and (has("address") | not) and (has("port") | not)) then "oui" else "non" end' 2>/dev/null)"
f2 inv apres | tail -n 1
echo "== banc de divergence"
go test -tags integration -timeout 30m -count=1 -v ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Les trois refus portent un code d’authentification (ou 403), la sandbox répond `bonjour` avec `exit=0`, `GET /api/workers` demande une session et rend les workers sans adresse, le worker n’a aucun résidu, et le banc de divergence affiche 25 scénarios au vert.

Dans ce terminal, `ORCH_GRPC` (adresse gRPC de l’orchestrateur d’essai, avec son port) et `FIRE2_CONTROL_SEED` (sa graine) sont exportées, ainsi que `API_HOST` et `FIRE2_HOTE` de `f2.sh`. Docker tourne, la pile d’essai est redéployée comme au pas 3 (avec jetons), et la machine du worker est déclarée machine d’essai (`f2 essai`, fait en 1.7).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les trois refus sont là
- [ ] la sandbox répond avec les bons jetons
- [ ] la liste des workers demande une session et cache leurs adresses
- [ ] rien ne reste sur la machine du worker
- [ ] les 25 scénarios passent
- [ ] aucun scénario n’échoue

<details><summary>Trois indices</summary>

1. Où regarder : `cmd/devtoken/main.go` pour le modèle d’une petite commande Go, et `controlauth.DialOption` pour poser le jeton sur l’appel.
2. Notion : `Unavailable` veut dire qu’aucun intercepteur n’a répondu ; seul `Unauthenticated` ou `PermissionDenied` prouve que le contrôle a eu lieu.
3. Relance l’orchestrateur d’essai avec `FIRE2_CONTROL_AUTH=off`, sur lui seul : `sans_jeton` doit alors rendre `code=OK`, sinon la sonde ne teste rien. L’id fictif ne touche aucun vrai worker. Remets ensuite la configuration normale.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que prouve chacun des trois refus que les deux autres ne prouvent pas ?

- Sans jeton : l’intercepteur existe et l’anonyme ne passe pas.
- Jeton d’un autre worker : le jeton est lié à l’id, il ne suffit pas d’en avoir un valide.
- Inscription anonyme : la porte HTTP est fermée aussi, ce que le gRPC ne couvre pas.
- Le chemin qui marche prouve que les deux sens portent leurs jetons : sans cela les trois refus pourraient venir d’un système cassé.

</details>

## Les mots de cette étape

- **Adresse d’écoute (bind)** : L’adresse locale sur laquelle un serveur accepte des connexions. `0.0.0.0` ou une chaîne vide veut dire toutes les interfaces, publiques comprises ; `127.0.0.1` veut dire cette machine seulement. ([source](https://pkg.go.dev/net#Listen))
- **Comparaison à temps constant** : Comparer deux secrets en s’arrêtant au premier octet différent laisse deviner le secret par mesure de durée. `subtle.ConstantTimeCompare` et `hmac.Equal` prennent le même temps quelle que soit la différence. ([source](https://pkg.go.dev/crypto/subtle#ConstantTimeCompare))
- **Credentials par appel** : Objet que gRPC interroge avant chaque appel pour obtenir les métadonnées à envoyer, ici le jeton. Par défaut gRPC refuse de les envoyer sur une connexion en clair : `RequireTransportSecurity` doit répondre `false`. ([source](https://pkg.go.dev/google.golang.org/grpc/credentials#PerRPCCredentials))
- **Empreinte d’une clé** : Le SHA-256 de la clé. On stocke l’empreinte, pas la clé : une fuite de la base ne donne pas de clé utilisable. Une clé aléatoire de 128 bits ou plus n’a besoin ni de sel ni de bcrypt, qui servent aux mots de passe choisis par des humains.
- **HMAC** : Code d’authentification fait d’un hash et d’une clé secrète, la graine : sans elle, impossible de produire le code d’un id. Même graine et même id donnent toujours le même code, d’où un jeton qu’on recalcule au lieu de le stocker. Comparer deux codes se fait en temps constant, avec `hmac.Equal`. ([source](https://pkg.go.dev/crypto/hmac))
- **Intercepteur gRPC** : Fonction qui s’exécute autour de chaque appel gRPC, côté serveur ou côté client. C’est l’endroit unique où vérifier ou ajouter un jeton, sans toucher aux méthodes. ([source](https://pkg.go.dev/google.golang.org/grpc#UnaryServerInterceptor))
- **Jeton de fencing** : Entier que l’orchestrateur donne à chaque nouvelle incarnation d’un worker (à chaque inscription) et qui ne fait que monter : les appels qui portent un jeton plus ancien que celui de la base sont refusés, ce qui écarte un ancien processus resté vivant. Il ne prouve pas qui appelle : c’est le rôle du jeton d’authentification.
- **Plage 100.64.0.0/10** : Plage d’adresses réservée au partage d’adresses des opérateurs, que Tailscale utilise pour numéroter ses machines. Elle ne fait pas partie des plages privées de la RFC 1918 (10/8, 172.16/12, 192.168/16), donc un test d’adresse privée doit la nommer.
- **Verrou consultatif Postgres** : Verrou que l’application nomme elle-même, ici par un hash de l’id du compte, et que Postgres garantit exclusif. `pg_advisory_xact_lock` le tient jusqu’à la fin de la transaction : il sérialise « compter puis insérer » pour un même compte sans verrouiller de ligne. ([source](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS))
