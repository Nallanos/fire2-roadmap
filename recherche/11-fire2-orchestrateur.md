# fire2 : API, ordonnanceur, base, réconciliation, MCP, web

Périmètre lu en entier : `cmd/api`, `cmd/mcp`, `cmd/devtoken`, `cmd/keepalive`, `internal/app`, `internal/db/migrations`, `internal/httputil`, `internal/logging`, `internal/packages/{orchestrator,auth,sandbox,pgxdb}`, `proto/orchestrator`, `web/src`, `docs/state-divergence.md`, plus le côté worker qui touche l'orchestrateur (heartbeat, capacité, exec). Commit fire2 : `3ab2f45` (2026-12-11). Commit E2B comparé : `17530141eaf09b873dd3fe0707398891fb44c063` (`e2b-dev/infra`).

Étiquettes : **[code]** lu dans le code, **[doc]** affirmé par une doc, **[mesure locale]** reproduit par moi sans VM, **[déduction]**, **[incertain]**.

## En bref

- L'orchestrateur de fire2 est **plus rigoureux que son âge** sur la cohérence : machine à états dont chaque transition est gardée en SQL, jeton de fencing par incarnation de worker, inventaire complet à chaque heartbeat, 21 scénarios de dérive (`test/divergence`) qui rejouent le vrai code. Sur ce point précis il tient la comparaison avec E2B, dont l'API garde l'état des sandboxes dans Redis et réconcilie aussi les nœuds (`Store.Reconcile` tue les orphelins, [store.go:407-409](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/sandbox/store.go#L407)) ; « meilleur qu'E2B » n'est pas démontré **[incertain]**, car je n'ai pas lu les tests d'E2B.
- Il est **très en retrait sur la surface produit** : pas de clés d'API, pas de quotas, pas de prolongation de TTL, pas de template (le champ `image` est stocké puis ignoré), pas de fichiers, pas de streaming, pas de proxy de ports, pas de pause. Le MCP n'expose que 5 outils.
- **Réseau d'abord ou snapshots d'abord ?** Côté orchestrateur, aucun des deux n'est prêt. Le réseau demande un **plan de données** (proxy qui joint le worker) que l'architecture n'a pas : tout passe par gRPC non authentifié sur le tailnet. Les snapshots demandent de **toucher la machine à états** à une dizaine d'endroits où la liste `assigned|starting|running` est écrite en dur. Ma conclusion est dans la section « Ce qui bloquera » : l'ordre réseau puis snapshots tient, avec une condition (prolonger le TTL avant les snapshots), deux pré-requis à corriger avant le réseau (authentification orchestrateur/worker, limite de sortie d'exec) et, pour des agents de dev, fichiers et exec en flux avant les snapshots.
- **5 défauts principaux** : sortie d'exec supérieure à 4 Mio = HTTP 500 alors que la commande a tourné **[mesure locale]** ; timeout d'exec qui ne tue pas l'arbre de processus **[mesure locale]** ; inscription ouverte sans quota ni limite de débit ; gRPC worker et orchestrateur sans authentification avec repli sur « écouter partout » ; création qui n'a aucune borne côté HTTP malgré ce que disent le code et le MCP.
- **Ajouts de la seconde passe** : le banc de dérive (`test/divergence`) doit apprendre pause/reprise avant tout code de snapshot, car `PAUSED` y est déjà `Live` ; aucun contrat de version n'existe entre orchestrateur et worker (un décalage coupe la flotte après 10 min) ; la sortie d'exec s'accumule sans borne dans le tas du worker (60 Mio en 5 s **[mesure locale]**) ; D8 sur `devtoken` ; aucun contrat d'erreur ; un UUID avec tirets ne passe pas dans la grammaire d'hôte d'E2B.
- À ne pas copier d'E2B : sa pile de plan de contrôle (Redis, ClickHouse, Nomad, Consul, cluster multi-équipe), ses API « unstable/admin/management », sa tarification et ses quotas d'équipe.

## 1. Vue d'ensemble : un flux de création

```
 client (web / MCP / curl)
        | POST /api/sandboxes  (Bearer)                            http.go:101
        v
 API (Chi) ---- tx : INSERT sandboxes(pending) + INSERT job river   http.go:178-219
        |                                                         
        | attend : doneCh (signal local du job) OU événement River  http.go:243-288
        v
 River (queue default, 10 workers, 5 tentatives)                    orchestrator.go:40-45
   create_sandbox : pending -> scheduling -> assigned -> starting -> running
        |  stepAssign : List workers -> GetWorkerInfo (gRPC, 5 s)   create_sandbox_worker.go:191-246
        |               scheduler (poids CPU/mémoire) -> AssignWorker (verrou ligne worker + compte de places)
        |  stepStart  : gRPC CreateSandbox (45 s)                   create_sandbox_worker.go:248-302
        v
 Worker (gRPC, tailnet, sans auth) --> sandboxmgr --> shim --> jailer --> Firecracker
        |
        | toutes les 5 s : ReportWorkerHeartbeat (inventaire complet + jeton de fencing)
        v
 API gRPC :7001 : 1 transaction = fencing + MAJ worker + réconciliation d'inventaire + jobs orphelins/perdus
```

Trois services côté orchestrateur, dans **un seul processus** (`cmd/api`) : l'API HTTP (port 8080 par défaut, [config.go:68](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L68) lit `PORT`), le serveur gRPC de heartbeats (7001) et le client River qui travaille les jobs ([main.go:44-58](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L44)). Postgres est la **seule** source de vérité : pas de Redis, pas de cache d'état (seuls un petit pool de connexions gRPC vers les workers et la table `createWaiters`, locale au processus, existent en mémoire).

### Les quatre binaires de `cmd/`

| Binaire | Rôle | Remarque |
|---|---|---|
| `cmd/api` | API HTTP, gRPC de heartbeats, client River | seul binaire de l'orchestrateur |
| `cmd/mcp` | client de l'API pour les agents (section 9) | n'a aucun accès à la base |
| `cmd/devtoken` | crée un utilisateur de développement s'il manque, puis écrit sur la sortie standard un jeton de session **sans expiration** ([main.go:1](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/devtoken/main.go#L1), [service.go:89-118](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L89)) | [sandbox.mk:60-76](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L60) l'appelle pour le jeton **local**. Pour un hôte distant, il lit `PROD_TOKEN` (variable d'environnement) ; son commentaire dit que ce jeton est fabriqué une fois par `devtoken` lancé sur la machine de l'API, contre sa base. Le fichier de jeton est dans `.sandbox/`, ignoré par git. Voir D8 |
| `cmd/keepalive` | 17 lignes : initialise le logger puis `for { time.Sleep(1h) }` ([main.go:1](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/keepalive/main.go#L1)) | **code mort** **[code]** : rien ne le référence dans l'arbre ni dans l'historique récent. Il a été créé au commit `68bca2b` (2026-05-19, époque Docker), où le client Docker lançait un conteneur avec `sleep infinity`. Qu'il ait servi de processus de remplissage pour un conteneur est une hypothèse **[incertain]** ; seule la ligne 3 de `internal/logging/CLAUDE.md` le mentionne encore. À supprimer |

## 2. Machine à états d'une sandbox

États ([model.go:7-17](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/model.go#L7)) : `pending`, `scheduling`, `assigned`, `starting`, `running`, `cleanup_pending`, puis terminaux `stopped` ou `failed`. `cleaned_up` existe mais **aucun code ne l'écrit** (seulement lu, [cleanup_sandbox_worker.go:44](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L44)) **[code]** : c'est un état mort.

```
pending -> scheduling -> assigned -> starting -> running
   \           \            \          \          |
    \___________\____________\__________\_________|--> cleanup_pending --> stopped (TTL, DELETE)
                                                                     \--> failed  (liveness, échec, VM morte, abandon)
```

Règle de propriété ([CLAUDE.md orchestrateur](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/CLAUDE.md), vérifiée dans le code) :

| Transition | Propriétaire | Garde SQL |
|---|---|---|
| `pending -> scheduling -> assigned -> starting -> running` | job `create_sandbox` | `UpdateStatus(..., allowedFrom)` : `UPDATE ... WHERE status IN (...)` ([repository_postgres.go:140-166](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L140)) |
| `scheduling -> assigned` | job, via `AssignWorker` | verrou `FOR UPDATE` sur la ligne `worker`, puis compte des sandboxes qui occupent déjà une place ([repository_postgres.go:177-231](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L177)) |
| `starting -> running` | job **ou** événement/inventaire, le premier arrivé | `status = 'starting'` ([repository_reconcile.go:166-174](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L166)) |
| `* -> cleanup_pending` | réapeurs, inventaire (`DEAD`, `Lost`), `DELETE`, `maybeCleanup` | `FOR UPDATE SKIP LOCKED` pour les réapeurs ([repository_reconcile.go:71-76](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L71)) |
| `cleanup_pending -> stopped/failed`, `worker_id = NULL` | job `cleanup_sandbox` | après confirmation du retrait par le worker ; **sauf à la 5e tentative** : le lien au worker est coupé et la sandbox finit `failed` sans confirmation, la VM éventuelle étant retirée plus tard comme orpheline ([cleanup_sandbox_worker.go:14-21](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L14), [53-65](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L53)) |

Points qui méritent d'être compris :

1. **Chaque étape du job est idempotente et relit le statut** ([create_sandbox_worker.go:96-136](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L96)). River peut donc rejouer le job après n'importe quelle panne. `CreateSandbox` côté worker est idempotent aussi ([sandbox.go:24-33](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L24)).
2. **`settled` et `movedUnder`** : si la sandbox a fini ailleurs (TTL, DELETE, liveness) pendant le job, celui-ci est **annulé** (`river.JobCancel`) et non terminé, sinon l'API répondrait `201` pour une sandbox `failed` ([create_sandbox_worker.go:138-170](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L138)). C'est un bug réel que la suite de dérive avait trouvé (constat 5).
3. **Dernière tentative** : `maybeCleanup` passe la sandbox en `cleanup_pending` et insère le job de nettoyage dans **sa propre** transaction ([create_sandbox_worker.go:330-366](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L330)), puis annule le job.
4. **Le `DELETE` est asynchrone** : `202` après passage à `cleanup_pending` et insertion du job ([http.go:429-508](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L429)). Un second `DELETE` sur un état terminal ou déjà en nettoyage rend `204`.
5. **Le TTL est absolu, depuis la création** : `created_at + ttl` ([repository_reconcile.go:78-83](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L78)). Valeur par défaut 3600 s, aucun plafond côté API ([http.go:121-123](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L121)) ; le SQL borne seulement à 100 ans pour ne pas déborder. Le réapeur ne passe qu'**une fois par minute** : un TTL est appliqué avec jusqu'à ~60 s de retard ([config.go:57-62](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L57), `defaultSandboxReaperInterval`).

## 3. Jobs River, files et réapeurs

| Job | File (MaxWorkers) | Déclenchement | Rôle |
|---|---|---|---|
| `create_sandbox` | `default` (10) | insertion dans la tx du `POST` | machine à états ci-dessus ; 5 tentatives, `JobTimeout` 80 s ([create_sandbox_worker.go:46-51](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L46)) |
| `cleanup_sandbox` | `cleanup` (5) | `DELETE`, réapeurs, inventaire, dernière tentative de création | retrait sur le worker (15 s par essai), puis statut terminal |
| `remove_orphan_sandbox` | `cleanup` | inventaire d'un worker | retire une VM que la base n'attribue pas à ce worker ; **unique** par (worker, sandbox) tant qu'il est en attente ([remove_orphan_worker.go:22-38](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/remove_orphan_worker.go#L22)) |
| `reap_workers` | `default`, périodique 10 s, `RunOnStart` | | marque `inactive` les workers sans heartbeat depuis 15 s, pose `inactive_since` |
| `reap_sandbox` | `reap_sandbox` (1), périodique 1 min, `RunOnStart` | | réclame TTL, liveness, création bloquée > 5 min |

Retry : backoff exponentiel `2^n` s plafonné à 30 s ([retry_policy.go:13-19](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/retry_policy.go#L13)). `RetryPolicy` est posée sur le **client** River ([orchestrator.go:54](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L54)), donc, sauf dérogation par job, elle vaut pour toutes les files, y compris `cleanup` ; le commentaire de `NewRiverClient` parle de « the default queue's jobs » ([orchestrator.go:21-25](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L21)), ce qui est inexact. `RetryPolicy` est un champ de `river.Config` appliqué à tout le client (lu dans River `master`, 0.51.x, `client.go` : champ `RetryPolicy`, repli sur `DefaultClientRetryPolicy`) ; la version de fire2 est 0.37.1, non relue **[incertain]** sur le détail.

Pourquoi ce choix de River (jobs dans Postgres) est bon pour fire2 : une seule dépendance déjà nécessaire, insertion de job **dans la même transaction** que la ligne métier (outbox gratuit, [http.go:206](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L206)), exactement-une-fois pour les réapeurs, et un seul binaire à déployer. E2B n'a pas ce besoin parce que son API appelle directement le worker de façon synchrone.

## 4. Ordonnanceur : score, capacité

**Choix du worker** ([scheduler.go:49-82](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L49)) :

1. Les candidats sont les workers dont le heartbeat date de moins de 15 s **et** qui répondent à `GetWorkerInfo` en moins de 5 s au total ([create_sandbox_worker.go:372-415](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L372)). Le délai de 15 s est écrit en dur (`HeartbeatExpired(..., 0)`, ligne 383), il ignore `HEARTBEAT_TIMEOUT` (constat 1 de la doc, toujours ouvert).
2. Filtre : actif et `cpu_usage/100 < 1` et `mem_usage/mem_budget < 1` ([scheduler.go:178-183](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L178)).
3. **Tirage aléatoire pondéré** par `0,7 × (1 - charge CPU) + 0,3 × (1 - charge mémoire)` ([scheduler.go:167-176](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L167)). Pas le « moins chargé » malgré le nom `ChooseLeastUsedWorker` : le hasard évite que tous les créations simultanées visent le même worker, car la charge est un instantané.
4. Si tous les actifs sont pleins : `ErrClusterFull`, traité comme **final** (pas de retry), `503` + `Retry-After: 30` ([http.go:234-241](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L234)).

**Capacité = nombre de places** (slots), seule vérité faisant autorité. Un worker annonce `capacity = min(cœurs / 1, (RAM - 384 Mio) / (256 + 64 Mio))` ([monitoring.go:82-94](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L82)) ; `AssignWorker` refuse au-delà en comptant les sandboxes `assigned|starting|running|cleanup_pending` du worker sous verrou ([repository_postgres.go:199-206](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L199)). Si le choix était périmé, l'orchestrateur retire ce worker et retire au sort parmi les autres ([create_sandbox_worker.go:209-239](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L209)). Le worker refuse aussi lui-même (`ErrAtCapacity`, [manager.go:147-153](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L147)) : double garde.

**Ce que l'ordonnanceur ne sait pas faire** (chacun bloque une étape de la roadmap) :

| Manque | Preuve | Pourquoi E2B le fait |
|---|---|---|
| tailles variables | une place = 1 vCPU / 256 Mio, refus au-dessus ([monitoring.go:63-77](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L63)) | le score d'E2B prend les ressources demandées ([placement_best_of_K.go:36-80](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/placement_best_of_K.go#L36)) |
| affinité (template en cache, snapshot présent) | `CreateSandboxRequest` porte `runtime`, `image`, `port`, `ttl`, `preview_url` mais ni identifiant de template ni de snapshot ([worker.proto:29-38](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L29)) | filtres de compatibilité CPU, fonctionnalités, mémoire, labels ([dossier placement](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement)) |
| drainer un worker (maintenance) | le statut envoyé est toujours `active` ([monitoring.go:215](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L215)) | nœuds avec statut et API `/nodes` ([openapi.yml:7930](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L7930)) |
| ne pas viser un worker inactif | repli sur « n'importe quel candidat » si aucun actif ([scheduler.go:76](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L76)) ; connu, noté en constat 1 | refus/backoff dédiés ([backoff.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/backoff.go)) |

Charge CPU : `loadavg 1 min / nb cœurs`, plafonné à 100 ([monitoring.go:117-142](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L117)). La charge moyenne d'une minute réagit lentement : dix créations en rafale voient la même valeur. Le tirage aléatoire et `AssignWorker` compensent. **[déduction]** : acceptable pour une flotte de 2 à 5 workers.

## 5. Heartbeats, fencing, inventaire

**Heartbeat toutes les 5 s** (3 s de délai d'appel, [worker_service.go:9-10](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/worker_service.go#L9)), avec la liste complète des sandboxes et leur état (`STARTING|RUNNING|PAUSED|UNKNOWN|DEAD`, [orchestrator.proto:41-53](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L41)). Le worker est considéré `inactive` après 15 s, et ses sandboxes ne sont échouées qu'après **2 min** d'inactivité ([config.go:57-62](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L57)).

**Fencing** : `RegisterWorker` donne un jeton `GREATEST(base, présenté) + 1` ([repository.go:114-138](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L114)). Tout heartbeat, événement et mise à jour de statut porte ce jeton et est refusé s'il n'est plus courant (`UPDATE ... WHERE fencing_token = $n`, [repository.go:169-191](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L169) ; l'insertion d'événement est fencée dans le `INSERT` lui-même, [event_repository.go:50-69](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_repository.go#L50)). Deux refus distincts :

| Réponse gRPC | Cause | Réaction du worker |
|---|---|---|
| `FailedPrecondition` | jeton en base **plus grand** : un processus plus récent existe | **le worker ne s'arrête pas** : `refusedForGood` ne compte que `InvalidArgument`, `Unimplemented`, `PermissionDenied`, `Unauthenticated` ([heartbeat.go:109-119](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L109)). Un vieux processus fencé journalise l'erreur et réessaie toutes les 5 s, sans fin |
| `NotFound` | ligne absente ou jeton en base **plus petit** : la base est en retard (sauvegarde restaurée) | se réenregistre ([monitoring.go:255-262](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L255)) |

La sortie avec le code 78, que systemd ne relance pas, est réservée aux refus « pour de bon » (`InvalidArgument`, `Unimplemented`, `PermissionDenied`, `Unauthenticated`, typiquement un worker plus ancien que l'orchestrateur) qui durent 10 min ([heartbeat.go:16-30](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L16), [cmd/worker/CLAUDE.md:50](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/CLAUDE.md#L50)). Le même fichier note qu'une panne de l'orchestrateur répondant `InvalidArgument` pendant 10 min arrête ainsi **toute la flotte** sans redémarrage automatique.

**Réconciliation** : une seule transaction ([event_grpc.go:185-230](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L185)) : mise à jour fencée du worker, `ClaimInventory` (vrai une seule fois par jeton), puis `ReconcileInventory` ([repository_reconcile.go:133-195](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L133)) :

- listées vivantes : `last_seen_at = now()` ; `RUNNING` fait passer `starting -> running` ;
- `DEAD` : `cleanup_pending` immédiat (job de nettoyage inséré dans la même transaction) ;
- **premier inventaire d'un nouveau jeton** : toute sandbox active non listée et vue avant `registered_at` est « perdue » (la VM est morte avec l'ancien processus), passée en `cleanup_pending` tout de suite ;
- listées mais inconnues de la base : **orphelines**, job `remove_orphan_sandbox`.

**Liveness** : l'horloge de référence est le `now()` de la **base**, appliqué aux heartbeats et aux inventaires que le worker envoie ; ce n'est jamais l'horloge de l'orchestrateur ([repository_reconcile.go:85-121](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L85)). Une panne de l'API ne fait donc échouer aucune sandbox saine (scénario A6). C'est la décision de conception la plus intéressante du projet, et elle est démontrée par un test rouge puis vert, pas seulement affirmée.

**Évaluation** : fire2 a une démonstration de cohérence rare (21 scénarios, contre-épreuves par neutralisation du mécanisme, [state-divergence.md](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md)). E2B fait aussi une synchronisation périodique des nœuds (`keepInSync`, [cache.go:33](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/cache.go#L33)) avec réconciliation et suppression des orphelins ([store.go:407](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/sandbox/store.go#L407)), et de nombreux tests dans `packages/api/internal/orchestrator`. Dire que fire2 est « meilleur » serait aller trop loin : **[incertain]**, seul « de même ordre, mieux documenté » est soutenu.

Deux limites à connaître :

1. **Les événements sont du « best effort »** ([event_reporter.go:31-35](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/event_reporter.go#L31)), un `INSERT` en double renvoie `Internal` (constat 4). Sans conséquence aujourd'hui.
2. **`sandbox_events` n'est jamais purgée** : une ligne par changement d'état, aucun `DELETE` ni partition (`grep DELETE FROM` ne trouve que `sessions` et `Delete` de `sandboxes`, jamais appelé en production, [repository_postgres.go:239-243](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L239)). Idem `sandboxes` et `sessions` expirées. **[code]** À traiter avant que la base ne grossisse, pas urgent.

### Contrat de version orchestrateur / worker

**Il n'y a aucune version nulle part** **[code]** : pas de chaîne de version dans `cmd/worker`, `cmd/api` ni `internal/app`, pas de `-ldflags`, pas de champ de version dans `WorkerHeartbeat` ([orchestrator.proto:14-32](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L14)), pas de dossier `.github`, pas de release. La compatibilité repose sur trois mécanismes implicites :

- les champs protobuf `required` de fait : l'orchestrateur répond `InvalidArgument` si `sandbox_id`, `worker_id` ou `fencing_token` manque ([event_grpc.go:70-144](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L70)) ;
- les numéros retirés sont réservés (`reserved 12,13` et `"sandbox_ids"`, L31-32 ; `reserved 3,6,7,8`, L63-67), ce qui est la bonne pratique ;
- le serveur embarque `UnimplementedOrchestratorServiceServer` ([event_grpc.go:28](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L28)) : un RPC absent donne `Unimplemented`.

Ce qui se passe selon le sens du décalage **[déduction]** à partir du code, sans test réel :

| Cas | Effet |
|---|---|
| worker ancien, orchestrateur récent qui exige un nouveau champ | `InvalidArgument`, classé « pour de bon » par `refusedForGood` ([heartbeat.go:105-119](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L105)) ; après 10 min le worker sort avec 78 et systemd ne le relance pas (`RestartPreventExitStatus=78`). Entre-temps, ses sandboxes sont échouées après 2 min sans heartbeat accepté, puis les VM sont retirées comme orphelines à son retour ([CLAUDE.md:48-70](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/CLAUDE.md#L48)). **Le code 78 ne perd rien en soi : c'est le refus qui le fait.** Le scénario A3 (`LegacyWorker`, [legacy.go:1](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/legacy.go#L1)) couvre déjà un worker d'avant le fencing |
| worker récent, orchestrateur ancien sans le RPC | `Unimplemented`, même chaîne |
| orchestrateur récent appelle un RPC qu'un worker ancien n'a pas | erreur du job River seulement, retentée ; rien n'est coupé |
| champ ajouté que le receveur ignore | **abandonné sans bruit** : l'appelant ne voit aucune différence avec un succès. E2B le cite comme motif de ses garde-fous (« un orchestrateur qui précède un champ de requête l'ignore et démarre la sandbox sans la capacité », [feature_compatibility.go:35-103](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/feature_compatibility.go#L35)) |
| nouvelle valeur d'énumération envoyée par un worker récent (un état de snapshot, par exemple) | un orchestrateur ancien la range dans `Unknown` (`default` de [inventoryFromEntries](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L312)), donc la sandbox n'est plus rafraîchie et la liveness l'échoue |

Le déploiement Ansible n'ordonne rien : `playbook.yml` (workers) et `orchestrator-playbook.yml` sont séparés, sans `serial`. Seul l'ordre « migrations avant binaire » est codé et vérifié (`Pending: 0`, `roles/fire2_orchestrator/tasks/migrate.yml`). Le service worker a `Restart=on-failure`, `KillMode=process` (les VM survivent à un redémarrage du binaire, voulu) et `StartLimitBurst=5` par 60 s.

**Ce que fait E2B** **[code]** : chaque nœud publie `ServiceInfo` (nœud, version, commit, statut `Healthy|Draining|Unhealthy|Standby|ShuttingDown|NotReady`, capacités, `max_sandboxes`, travail en cours, [info.proto:9-60](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/info.proto#L9)). L'API tient une liste de `Feature{name, minVersion}` et refuse de placer sur un nœud qui ne la satisfait pas ([L12-23](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/feature_compatibility.go#L12), comparaison semver sans préversion, L196-209) ; si aucun nœud ne convient, la route répond `503` avec le code `feature_unsupported` ([update_network.go:170-190](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/update_network.go#L170)). Les versions api, client-proxy et orchestrateur sont publiées ensemble, l'image `db-migrator` avec l'API, les étiquettes sont immuables et les binaires ont un `sha256` ([RELEASING.md:1](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/docs/RELEASING.md#L1)).

**Pour fire2, à faire avant la première fonction qui touche les deux côtés** (snapshots, réseau) :

1. une chaîne de version et un commit injectés par `-ldflags`, envoyés au `RegisterWorker` et stockés dans la table `worker`, avec une liste de capacités (`snapshots`, `network`). Exposer l'ensemble dans `GET /api/workers` ;
2. l'ordonnanceur filtre sur la capacité et répond `503` avec un code d'erreur explicite plutôt que d'ignorer un champ ;
3. règle d'ordre écrite : pour une addition côté orchestrateur (RPC reçu ou valeur d'énumération reçue), orchestrateur d'abord ; pour un nouveau RPC orchestrateur vers worker, workers d'abord ;
4. déploiement par un worker d'essai (`serial: 1`), avec une vérification « le heartbeat est accepté » avant de passer au suivant ;
5. un test de dérive avec un worker figé en version N-1, sur le modèle de `LegacyWorker` ;
6. optionnel : `buf breaking --against '.git#branch=main'` en contrôle de compatibilité du `.proto` (documentation de Buf, lue le 2026-12-23 : compare le schéma courant à une branche ou un tag Git).

Question ouverte pour l'auteur : le worker devrait-il continuer d'essayer plutôt que de sortir avec 78 ? Le code 78 évite une boucle de redémarrage, mais il transforme une erreur de déploiement en arrêt silencieux de la flotte.

### La suite de dérive comme banc d'essai avant de toucher une VM

`test/divergence` est le meilleur outil pour tester le réseau et les snapshots **avant** une microVM réelle, parce qu'il rejoue le vrai code de l'orchestrateur et du worker et ne remplace que Firecracker. Tous ses fichiers portent `//go:build integration` et demandent Docker (conteneurs Postgres) ; je ne l'ai pas exécuté **[incertain]**. Pièces :

| Fichier | Rôle |
|---|---|
| `cluster.go` | monte une base, une API et N workers avec des délais courts (heartbeat 100 ms, délai 2 s, réapeur 200 ms, liveness 2 s, `workerLost` 5 s, création 30 s, stabilisation 20 s) ; `AddWorker`, `WaitSynced`, `TryCreate` |
| `simworker.go` | un worker réel dans le processus, avec des pannes injectables : `Crash`, `Restart`, `KillMachine`, `Partition`, `LoseCreateResponses`, `SlowCreates`, `StripInventory`, `SetCapacity` |
| `fakevms.go` | remplace le gestionnaire de VM : une assertion à la compilation (`var _ workerpkg.SandboxManager`, L23) force l'implémentation de chaque méthode ajoutée à l'interface ; crochets `Die`, `Adopt`, `Vanish`, `Wipe`, `SetFull`, `Hosted`, `Boots`, `Removed` |
| `invariants.go` | « la base dit `assigned|starting|running` sur W si et seulement si W héberge la VM vivante » ([invariants.go:52-122](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/invariants.go#L52)), avec `assertConverged` puis `assertStable` |
| `legacy.go` | un worker d'avant le fencing, précédent pour un test de décalage de version |

Limites actuelles **[code]**, à lever avant de s'en servir :

- `FakeVMs.Exec` est une **fonction vide** ([fakevms.go:125-128](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/fakevms.go#L125)), et l'intercepteur de pannes de `SimWorker` est un `UnaryServerInterceptor` seulement (`simworker.go:243`) : un RPC en flux ne serait pas coupé par `Partition`. À corriger avant l'exec en flux ;
- la liste de l'invariant ne connaît que les trois statuts actifs et aucun fichier de snapshot ;
- `testutil.ApplyMigrations` n'applique que les sections « up » sur une base vide ([postgres.go:50-76](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/postgres.go#L50)) : aucun test de mise à niveau avec des données existantes.

Ce qu'il faudra modéliser pour les snapshots (les noms de scénarios suivent la convention A1-E2 de `docs/state-divergence.md` ; ce sont des énoncés à prouver, pas des solutions) :

- `FakeVMs` doit apprendre à se mettre en pause et à reprendre, et signaler `PAUSED` dans l'inventaire ;
- **le cas critique** : l'inventaire traite `PAUSED` comme `Live` ([event_grpc.go:312-326](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L312)). C'est voulu et testé (`TestHeartbeatInventory_StatesDriveStatus`, [reap_sandbox_test.go:540-585](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox_test.go#L540)). Conséquence : une VM figée que plus personne ne reprendra reste « saine » jusqu'au TTL tant que son worker envoie ses heartbeats (ils rafraîchissent `last_seen_at`). Si le worker tombe, la règle des 2 min s'applique (section 5) : la ligne passe à `cleanup_pending`, sans égard pour un état « en pause » ;
- un snapshot sur disque n'est ni une VM ni une ligne `active` : il faut décider quel état d'inventaire il a et ce que le réapeur en fait ;
- scénarios à écrire : crash du worker pendant `pause` ; crash pendant `resume` ; redémarrage du worker avec un snapshot sur disque (survit-il à la première réconciliation « perdues » ?) ; reprise sur un autre worker que celui qui détient les fichiers ; `LoadSnapshot` qui échoue (le processus Firecracker se termine, donc `DEAD`, d'après `docs/snapshotting/snapshot-support.md` de Firecracker, L539-540) ;
- pour le réseau : un `SimWorker` qui perd ses règles nftables alors que la VM vit ; `Partition` appliquée aussi au proxy.

## 6. Modèle de données

Migrations dbmate 001-014 ([dossier](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations)), tables River créées au démarrage par `rivermigrate` ([main.go:34-42](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L34)).

| Table | Colonnes notables | Remarque |
|---|---|---|
| `sandboxes` | `id` TEXT (UUID), `status` TEXT **sans CHECK**, `ttl`, `created_at`, `worker_id` FK, `user_id` FK **nullable**, `vcpu_count`, `mem_size_mib`, `last_seen_at`, `image`, `runtime`, `port`, `preview_url` | `image`, `runtime`, `port`, `preview_url` : stockés, **jamais utilisés pour démarrer la VM** (voir 7). Pas d'index sur `status` (les réapeurs balaient la table toutes les minutes). |
| `worker` | `id`, `status`, `address`, `port` nullable, `capacity`, `cpu/mem_budget/usage`, `last_heartbeat`, `fencing_token`, `inventory_token`, `registered_at`, `inactive_since` | `address` est **envoyée par le worker** et l'orchestrateur s'y connecte (voir 11) |
| `sandbox_events` | `id`, `sandbox_id`, `worker_id`, `state`, `occurred_at` | journal sans fin |
| `users` | `email` UNIQUE, `password_hash` bcrypt | |
| `sessions` | `token` PK en **clair**, `user_id` CASCADE, `expires_at` nullable | [008](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L12), [010](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/010_nullable_session_expiry.sql#L5) |

Il n'y a ni table de snapshots, ni de templates, ni de clés d'API, ni de quotas, ni d'équipes.

### Migrations : plan pour les tables de snapshots et de templates

État **[code]** : 14 migrations dbmate (`001` à `014`, [CLAUDE.md:1](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/CLAUDE.md#L1) : v1.16.2, la couche sqlc est morte, les tables de River sont migrées par `rivermigrate` au démarrage). Dans `sandboxes`, `status` est un `TEXT` **sans CHECK** et **sans index** (seuls `sandboxes_worker_id_idx` et `sandboxes_user_id_idx` existent, créés par un `CREATE INDEX` simple dans la transaction de la migration). La `009` supprime des colonnes ; les `011` et `012` ajoutent des colonnes avec `DEFAULT` et `CHECK` dans le même `ADD COLUMN`. Le déploiement lance dbmate **avant** le nouveau binaire et vérifie `Pending: 0` (`roles/fire2_orchestrator/tasks/migrate.yml`), mais l'ancien binaire tourne pendant la migration : toute migration doit donc être compatible avec **l'ancien** code. La version de Postgres n'est pas fixée **[incertain]**.

Règles de la documentation de PostgreSQL (lue le 2026-12-23) qui comptent ici :

| Opération | Verrou ou effet |
|---|---|
| `ADD COLUMN` avec `DEFAULT` non volatil | changement de métadonnées seul, pas de réécriture |
| `ADD CONSTRAINT … CHECK` ordinaire | `ACCESS EXCLUSIVE` pendant l'analyse de toute la table |
| `ADD CONSTRAINT … NOT VALID`, puis `VALIDATE CONSTRAINT` | la validation prend `SHARE UPDATE EXCLUSIVE` : les lectures et écritures continuent |
| `SET NOT NULL` | saute l'analyse si un `CHECK` valide prouve déjà la contrainte |
| `CREATE INDEX` simple | bloque les écritures ; `CREATE INDEX CONCURRENTLY` ne bloque pas mais **ne peut pas** tourner dans une transaction |

dbmate exécute chaque migration dans une transaction par défaut ; `-- migrate:up transaction:false` la désactive (README de dbmate v1.16.2, L318-333). Il en résulte la procédure :

1. **Étendre, puis contracter.** Ajouter les colonnes et tables en migration seule, déployer le code qui les écrit, puis le code qui les lit ; ne supprimer qu'une version plus tard (la `009` n'a pas respecté cela, et elle était sûre seulement parce qu'aucun autre binaire ne tournait).
2. Une nouvelle table (`snapshots`, `templates`) est sans risque : pas de verrou sur l'existant. Les clés étrangères vers `sandboxes` prennent un verrou court `SHARE ROW EXCLUSIVE`.
3. Un nouveau statut (`paused`, `pausing`) ne coûte rien en SQL **parce qu'il n'y a pas de CHECK**, mais le prix est ailleurs : la liste `assigned|starting|running` écrite en dur à une dizaine d'endroits (section 14) ne le connaît pas. Poser un CHECK maintenant (`NOT VALID` puis `VALIDATE`) fait de chaque oubli une erreur franche.
4. Un index sur `status` se crée avec `CONCURRENTLY` dans une migration `transaction:false`.
5. `sandboxes.image` aujourd'hui « accepté puis ignoré » : décider sa sémantique **avant** d'ajouter `template_id`, sinon deux colonnes disent la même chose.
6. Tester la mise à niveau : `testutil.ApplyMigrations` ne joue que des bases vides (section 5, harnais) ; ajouter une base avec des lignes `running` avant la migration.

**Ce que fait E2B** **[code]** : `packages/api/internal/db/migrations` (goose) compte **186** migrations dont **41** avec `CONCURRENTLY` et **59** en `NO TRANSACTION`. **41** mentionnent « snapshot » (31 la table `snapshots`) : elle a beaucoup changé après sa création (`sandbox_started_at`, `env_secure`, `origin_node_id`, `team_id`, `config`, `expires_at`, plusieurs index). Autrement dit, **la table de snapshots évolue longtemps**. Exemple de référence, sur la table `env_builds` (builds de templates, pas `snapshots`) : [add_status_group_column.sql](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/db/migrations/20260210120002_add_status_group_column.sql#L1) (colonne, déclencheur, remplissage par lots avec `COMMIT` et `pg_sleep`, `CHECK … NOT VALID`, `VALIDATE`, `SET NOT NULL`, index `CONCURRENTLY`). Un test vérifie que les migrations embarquées sont celles du dossier, la CI refuse les migrations hors d'ordre (`CLAUDE.md` du dépôt, L204-208) et l'image `db-migrator` sort avec l'API ([RELEASING.md:1](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/docs/RELEASING.md#L1)). **À copier** : le patron `NOT VALID` puis `VALIDATE`, `CONCURRENTLY`, le contrôle d'ordre en CI. **À ne pas copier** : le remplissage par lots, inutile avec des tables de quelques milliers de lignes.

## 7. API publique

Routes ([http.go:52-60](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L52), [auth_http.go:25-31](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L25)) : `POST/GET /api/sandboxes`, `GET/DELETE /api/sandboxes/{id}`, `POST /api/sandboxes/{id}/exec`, `POST /api/auth/{signup,login,logout}`, `GET /health`. C'est tout. Pas de version dans l'URL, pas d'OpenAPI.

| Sujet | État dans fire2 | E2B |
|---|---|---|
| Authentification | email + mot de passe, jeton de session opaque 256 bits, 30 jours ([service.go:15-23](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L15), [service.go:146-154](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L146)) | clé d'API `X-API-Key`, ou jeton d'accès + `X-Team-ID`, plus des schémas admin ([openapi.yml:10-35](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L10)) |
| Clés d'API | **aucune** : un agent doit garder email et mot de passe (`FIRE2_EMAIL/PASSWORD`) ou un jeton qui n'expire jamais (`devtoken`) ([main.go MCP:6-11](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L6), [service.go:113-118](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L113)) | oui |
| Quotas, limites par utilisateur | **aucun** : ni nombre de sandboxes, ni TTL maximal, ni débit | limites par équipe (`/unstable/teams/{teamID}/limits`, route « unstable », [openapi.yml:5403](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L5403)) |
| Prolonger le TTL | **non**. Le TTL court depuis `created_at` et ne bouge pas | `POST /sandboxes/{id}/timeout` repart de « maintenant » à chaque appel ([openapi.yml:6355-6360](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6355)) |
| Pause / reprise / snapshot / fork | non | oui ([6027](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6027), [6071](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6071), [6498](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6498), [6123](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6123)) |
| Se reconnecter à une sandbox | non (mais `GET /{id}` suffit) | `connect` ([6238](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6238)) |
| Réseau / ports | `port` et `preview_url` acceptés, transmis au worker puis ignorés ; `defaultSandboxPort()` tire un nombre au hasard entre 10000 et 59999 ([http.go:635-637](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L635)) | `/network`, hôte `<port>-<id>.<domaine>` ([connectionConfig.ts:609-614](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/connectionConfig.ts#L609), appelé par [index.ts:553](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/index.ts#L553))) |
| Templates | `image` et `runtime` acceptés ; `defaultImageForRuntime` renvoie `node:20-alpine` & co. ([http.go:622-633](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L622)) mais **l'image est jetée côté worker** : l'orchestrateur l'envoie bien en gRPC ([create_sandbox_worker.go:274-283](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L274)), mais `WorkerService.CreateSandbox` ne passe au gestionnaire que l'id et la taille ([sandbox.go:26-33](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L26)). Le MCP l'avoue : « every sandbox boots the same root filesystem » ([tools.go:17](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L17)) | gabarits construits, versionnés, étiquetés ([6648](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6648)) |
| Métriques, logs | non | oui ([5771](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L5771), [5945](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L5945)) |
| Pagination, filtres | non : `GET /api/sandboxes` renvoie tout | oui (`/v2/sandboxes`) |

**Format des erreurs** : texte brut via `http.Error` ([http.go:104](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L104) et partout). Le paquet `httputil` (JSON `{"error": ...}`) existe mais **n'est utilisé par aucun handler** **[code]** : `grep` ne trouve aucun import de `httputil` dans `internal/packages/orchestrator`. Le client MCP le sait et fait avec du texte ([client.go:31](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L31)).

**Codes de retour utiles à connaître** : `201` création ; `503` + `Retry-After: 30` cluster plein ; `503` aucun worker enregistré ([http.go:141-144](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L141)) ; `502` création échouée ; `404` aussi pour la sandbox d'un autre utilisateur (ne confirme pas l'existence, bon réflexe, [http.go:343-348](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L343)) ; exec : 400 / 404 / 503 / 504 / 500 ([http.go:602-620](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L602)).

### Contrat d'erreur client

Il n'y en a pas **[code]**. 54 appels à `http.Error` dans `internal` (44 dans `http.go`, 10 dans `auth_http.go`) renvoient du texte brut ; le paquet `httputil` (`{"error": …}`, [error.go:1](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/httputil/error.go#L1)) n'est utilisé nulle part. Le client MCP lit le corps comme du texte (`cmd/mcp/client.go`, `apiError`) et le front fait `res.text()` ([client.ts:56](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/web/src/api/client.ts#L56)). Aucun code lisible par machine ; les statuts sont ambigus : `503` pour « aucun worker », « cluster plein » et « sandbox indisponible », `400` pour « pas en cours d'exécution » et pour « commande invalide », `404` pour « inconnue » et pour « le worker ne la connaît pas ». Le seul `Retry-After` est celui du cluster plein ([http.go:236](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L236)).

Format cible, celui d'E2B **[code]** : `Error{code: int32, error_code: string, message: string}`, avec `error_code` comme **ensemble ouvert** dont les valeurs initiales sont listées ([openapi.yml:4252-4275](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L4252)). Un client doit traiter un code inconnu comme le statut HTTP seul. Pour fire2, dériver les codes des branches qui existent déjà (`cluster_full`, `no_worker`, `sandbox_not_running`, `sandbox_not_found`, `invalid_command`, `output_too_large`, `feature_unsupported`) ; un seul commit suffit à tout changer car il n'y a que deux clients dans le dépôt, le front et le MCP.

Plan sans SDK, en trois temps **[déduction]** : (1) fichier OpenAPI écrit à la main, qui devient le contrat ; (2) préfixe `/api/v1` **avant** le premier utilisateur externe, parce qu'un chemin se change une fois ; (3) clients générés seulement si un utilisateur le demande (E2B génère son serveur avec oapi-codegen v2.9.0 depuis `spec/openapi.yml`, `api.gen.go`). Retours que les SDK d'E2B attendent : `401`, `429` et `503` avec `Retry-After`. La décision d'un SDK propre est traitée dans le doc 25.

### Fichiers et templates : où E2B met l'octet, et ce que fire2 doit décider

**Fichiers.** Le SDK JS ne passe **pas** par l'API : il parle directement à `envd` (port 49983, [envd.go:4](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/consts/envd.go#L4)) (`sandbox/index.ts:114` et `connectionConfig.ts:570-615` du SDK, commit `3740c66`). L'adresse dépend du domaine : sur les domaines E2B listés, le SDK (hors navigateur) vise `https://sandbox.<domaine>` et ajoute les en-têtes `E2b-Sandbox-Id` et `E2b-Sandbox-Port` (`index.ts:162-165`) ; ailleurs, et pour l'URL directe, il vise `<port>-<id>.<domaine>`. Dans les deux cas l'API d'E2B ne voit jamais un octet de fichier. fire2 n'a pas de plan de données (section 13), donc les octets traverseraient orchestrateur, puis worker, puis agent. Conséquences à décider **[déduction]** : un RPC par blocs dédié (jamais le `ExecInSandbox` unaire, plafonné à 4 Mio) ; une route HTTP en flux `application/octet-stream` plutôt que du JSON (le JSON corrompt les octets non UTF-8, voir D7) ; une écriture atomique (fichier temporaire puis renommage) ; une taille maximale ; aucun chemin ni secret dans la query string (elle est journalisée). Le détail du modèle de fichiers d'envd est au doc 23 §3 et ses limites au §8.

**Templates.** E2B stocke le template dans un cache **par nœud** : `TEMPLATE_CACHE_DIR` vaut par défaut `${ORCHESTRATOR_BASE_PATH}/template` ([sandbox.go:25](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/sandbox.go#L25)), clé `BuildID-CacheIdentifier` ([paths_cache.go:52](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/paths_cache.go#L52)), expiration `25h` « plus longue que la durée de vie maximale d'une sandbox » ([cache.go:36](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/template/cache.go#L36)). Le placement n'a pas d'affinité de cache de template (doc 24). Le pipeline de construction est au doc 22. Pour fire2 : une seule image de base par worker (`base.env`), donc il faut une table `templates`, une présence par worker (`worker_templates`) et un filtre de l'ordonnanceur ; commencer par l'image de dev unique (doc 22 §10a) et ne rien ajouter tant que `image` reste ignoré.

### Hôte des ports exposés et rôle de `client-proxy`

E2B a deux proxys **[code]** : `client-proxy` reçoit le trafic public, résout l'hôte (`routeHost`, [proxy.go:58-85](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/internal/proxy/proxy.go#L58)) vers le nœud via un catalogue ; si la sandbox est en pause, il la reprend par l'API (`catalogResolution`, L136-139 et L325-331), sauf pour un test de santé d'envd (`isEnvdHealthCheck`, `GET`/`HEAD` : il ne doit pas réveiller la sandbox). Le proxy du nœud ([resolveDestination](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L55)) cherche la sandbox puis vise l'IP de son créneau réseau. Délais d'inactivité : 610 s côté client-proxy (L35), 620 s côté nœud (L31-34, au-dessus des 600 s du répartiteur de charge amont), c'est-à-dire plus longs que la connexion la plus longue et décalés exprès. Le détail est au doc 20 §5.

Grammaire de l'hôte [host.go:214-238](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/host.go#L214) : l'étiquette de gauche est coupée au premier `-` (port), puis au suivant (identifiant). `ValidateSandboxID` n'accepte que des minuscules et chiffres ([id.go:32-38](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/id/id.go#L32)). **Les identifiants de fire2 sont des UUID avec tirets** ([http.go:175](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L175), `IsSandboxID` exige 36 caractères) : `<port>-<uuid>.<domaine>` ne s'analyse pas à la manière d'E2B : la coupe au deuxième tiret ne garde que les 8 premiers caractères de l'UUID **[déduction]**. Choisir avant d'écrire le proxy : encoder l'UUID sans tirets (32 caractères hexadécimaux), ou un identifiant court dédié. E2B accepte aussi les en-têtes `E2b-Sandbox-Id` et `E2b-Sandbox-Port` quand l'hôte est un domaine partagé (celui que le SDK utilise sur les domaines E2B), une IP ou `localhost` (host.go L105-120, L248-275). C'est le repli qui évite le problème des tirets, et il sert à tester sans DNS. `parsePort` refuse 0.

Pour fire2, aucun catalogue n'est nécessaire : la base sait où est la sandbox (`sandboxes.worker_id`, puis `worker.address`). Le proxy lit la base (ou un cache de quelques secondes) et relaie vers le worker. Un test de santé ne doit pas reprendre une sandbox en pause (leçon de `isEnvdHealthCheck`).

### Exec en flux : les deux sauts qui manquent

Aujourd'hui, un seul des trois sauts est en flux **[code]** :

| Saut | État | Source |
|---|---|---|
| agent (VM) vers worker | **flux bidirectionnel** `Exec(stream ExecInput) returns (stream ExecOutput)` ; `ExecInput` = `start` ou `stdin`, `ExecOutput` = `stdout`, `stderr` ou `exitCode` | [agent.proto](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L1), [grpc_server.go:33-37](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L33) |
| worker vers orchestrateur | **appel unaire** `ExecInSandbox`, la requête n'a **aucun champ stdin** ; le worker accumule tout puis répond | [worker.proto:15](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L15), [L76-81](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L76), [client.go:341-399](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L341) |
| orchestrateur vers HTTP | une réponse JSON en fin de commande | [http.go:554](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L554) |

Le worker ouvre une **connexion neuve par exec** (`grpc.NewClient`, `defer conn.Close`, L356-362) et appelle **`stream.CloseSend()` juste après `Start`** (L382) : le stdin de toute commande est donc un EOF immédiat. L'agent sait déjà lire un stdin ([pumpStdin](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L96) : tout message autre que `stdin` après `start` donne `InvalidArgument "only stdin messages may follow the start"` et annule le flux), c'est le worker qui le prive de ce canal. Je l'ai vérifié en rejouant les 11 tests `TestGRPCExec*` de l'agent, tous verts **[mesure locale]**. L'agent n'a ni terminal (PTY), ni signal, ni redimensionnement : un `^C` ou une session interactive demandent d'étendre le `.proto`.

Ce que le travail demande, par saut :

1. **Worker vers orchestrateur** : un RPC `ExecInSandboxStream` bidirectionnel (début, morceaux de stdin, fin d'entrée ; sorties, code de sortie). Le plafond de 4 Mio de D1 disparaît de lui-même parce que chaque message est petit. Le serveur gRPC du worker n'enregistre que `ChainUnaryInterceptor(TimingInterceptor)` ([grpc_client.go:216](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L216)) : **un RPC en flux contourne l'intercepteur de chronométrage et contournera aussi l'authentification unaire prévue par le document 61**. Il faut un `StreamInterceptor` équivalent.
2. **Orchestrateur vers HTTP** (choix retenu depuis : long-poll par curseur, SSE en option, [83, D15](83-architecture-cible.md)) : trois formes possibles, SSE (une direction, simple), WebSocket (stdin et sortie sur un seul canal) ou deux requêtes (une `POST` qui renvoie un flux, une `POST` de stdin). Un piège a été mesuré : `timingWriter` a `Unwrap` mais ni `Flush` ni `Hijack` ([timing_http.go:44-65](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/timing_http.go#L44)). Avec chi et ce `timingWriter`, `w.(http.Flusher)` et `w.(http.Hijacker)` sont faux, mais `http.NewResponseController(w).Flush()` et `.Hijack()` réussissent **[mesure locale]**, via `Unwrap`. Donc, soit utiliser `ResponseController`, soit ajouter `Flush`/`Hijack`. Bon point : `cmd/api` n'a pas de `WriteTimeout` ([main.go:62-66](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L62)). Le `Server-Timing` est écrit à `WriteHeader`, donc avant la fin : il ne mesurera plus la commande.
3. **Erreurs après le début du flux** : l'en-tête HTTP 200 est déjà parti. Le contrat d'erreur (voir section 7) doit alors prévoir des événements d'erreur dans le flux, pas un statut.

**Que devient la commande quand le client part ?** Aujourd'hui le handler rend la main sans rien écrire ([http.go:579-581](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L579)) ; le contexte annulé traverse le worker ([grpc_client.go:153-176](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L153) : `Canceled` = « le client est parti, commande tuée ») jusqu'à l'agent, dont le contexte est lié au flux (`grpc_server.go:53`). Donc **tout est tué avec le client**, sauf les petits-enfants (D2). C'est le bon défaut pour un `exec` court, et c'est incompatible avec un processus long (serveur de dev, build) : E2B sépare les deux avec `Connect`/`SendInput` sur un processus nommé ([process.proto:1](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/spec/process/process.proto#L1) ; voir doc 23 §2 pour le modèle de processus et le détachement). Pour fire2, deux modes suffisent : `exec` attaché (mort avec le client) et `start` détaché avec identifiant (le client se reconnecte).

**Autres points sûrs** **[code]** : l'`exec` exige `StateRunning`, donc refuse une VM en pause ([manager.go:266-285](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L266)) ; il n'y a pas de limite de commandes simultanées par sandbox ni par worker.

**Sortie accumulée sans borne côté worker** : `res.Stdout/Stderr = append(...)` ([client.go:397-399](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L397)). Mesure : l'agent réel (bufconn, même boucle, `yes`, délai de 5 s) a accumulé **60 Mio en 5 s** (environ 12 Mio/s, tas de 102 Mio) **[mesure locale]**. Sur les 4 min du délai d'exec, cela fait environ 2,9 Go dans le tas du worker **[déduction]** (le débit vsock réel n'est pas mesuré, **[incertain]**). Le worker tourne en root, sans `MemoryMax` dans son unité systemd. Tout utilisateur inscrit peut donc épuiser la mémoire de l'hôte, pas seulement celle de sa sandbox ; le tueur OOM choisira alors la victime **[déduction]**. Le correctif du plafond d'exec (priorité 1) doit viser l'accumulation côté worker, pas seulement la taille du message gRPC.

**Journaux** : `middleware.Logger` de chi écrit l'URL complète, **query string comprise** (`GET …/api/x?token=SECRET123` testé) **[mesure locale]** ; journald, Vector puis VictoriaLogs l'expédient. Ni secrets ni chemins de fichiers dans une query string pour les futures API de flux et de fichiers.

**Côté MCP**, le SDK Go permet l'envoi de notifications de progression depuis un outil (`req.Session.NotifyProgress`, seulement si le client donne un jeton de progression ; documentation lue via Context7 le 2026-12-23). Que Claude Code les affiche est **[incertain]**. Un outil MCP qui renvoie un texte final reste le plus sûr.

**Délais** :

| Appel | Borne | Source |
|---|---|---|
| lecture des en-têtes HTTP | 5 s | [main.go:65](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L65) ; **ni** `ReadTimeout`, **ni** `WriteTimeout`, **ni** `IdleTimeout` |
| `POST /sandboxes` | **aucune** : attend jusqu'à la fin du job (jusqu'à 5 tentatives de `JobTimeout` 80 s + backoff 2+4+8+16 s, soit ~7 min dans le pire cas **[déduction]** ; en pratique la sandbox bloquée en `pending|scheduling` est échouée au bout de 5 min par `SandboxCreateTimeout`, mais pas une sandbox `assigned`) ou le départ du client | [http.go:243-288](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L243) |
| `exec` | 4 min, fixées dans le runtime, non réglables par requête | [client.go:82](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L82), [client.go:362](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L362) |
| liste des sandboxes | 3 s par worker | [http.go:29](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L29) |

Incohérence à corriger : `Config.SandboxWaitTimeout` est documentée comme « le défaut de 45 secondes du handler de création » mais **aucun code ne la lit** ([config.go:21-23](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L21), `grep SandboxWaitTimeout` : une seule occurrence). Le commentaire de la politique de retry parle d'une « fenêtre HTTP de 45 s » ([retry_policy.go:10](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/retry_policy.go#L10)) et le MCP annonce « up to about 45 s » ([tools.go:96](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L96)). Cette fenêtre n'existe pas ; la 45 s est celle d'un seul appel gRPC `CreateSandbox`.

**`GET /api/sandboxes` ne lit pas la base** : il interroge **chaque worker actif** (3 s) et fait un `GetByID` par sandbox listée ([http.go:354-422](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L354)). Conséquences **[code]** : (1) les sandboxes d'un worker injoignable disparaissent de la liste ; (2) une sandbox `pending`/`scheduling` ou terminée n'apparaît pas ; (3) coût N+1 ; (4) la méthode `ListByUserID`, qui ferait cela en une requête, existe et **n'est appelée nulle part** ([repository_postgres.go:115](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L115)). Le MCP documente le contournement : « List ... that are running on a worker » ([tools.go:68](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L68)) et propose `get_sandbox` pour tout statut.

**Délai de bootstrap** : le MCP dit qu'une sandbox est `running` quelques secondes avant que l'agent réponde, d'où un `503` à retenter ([tools.go:60-63](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L60)). C'est un trou de **readiness** : « running » signifie « Firecracker tourne », pas « l'agent répond ». E2B attend envd avant de répondre.

## 8. Authentification et sessions

- Inscription ouverte à tous : une adresse contenant `@` et 8 caractères suffisent ([auth_http.go:53-58](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L53)). Aucune vérification d'email, limite de débit ni quota derrière.
- Jeton de session : 32 octets aléatoires, hex ([service.go:148-154](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L148)), bon. Stocké **en clair** comme clé primaire ([repository_postgres.go:71-79](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/repository_postgres.go#L71)) : une fuite de la base (sauvegarde, dump) donne tous les accès. Stocker `sha256(jeton)` suffit puisque le jeton est déjà aléatoire.
- `Authenticate` : `GetSession` puis `GetUserByID`, deux allers-retours par requête ([service.go:74-83](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L74)) ; une jointure suffirait. Pas de purge des sessions expirées.
- La connexion renvoie `ErrInvalidCreds` sans calcul bcrypt si l'email n'existe pas ([service.go:51-57](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L51)) : fuite par chronométrage, mais l'inscription répond déjà « email already registered » (409), donc rien de plus à protéger tant que l'inscription est ouverte.
- **Mot de passe de plus de 72 octets : `500 signup failed`** au lieu d'un `400`. `bcrypt.GenerateFromPassword` renvoie `ErrPasswordTooLong` (`bcrypt.go:96-97` de `x/crypto` v0.58.0, appelé en [service.go:27](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L27)) que le handler classe en erreur interne ([auth_http.go:68-70](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L68)). **[code]**, comportement lu dans `golang.org/x/crypto@v0.58.0/bcrypt/bcrypt.go:85-97` ; non exécuté.
- CORS : toutes origines, sans cookies ([app.go:35-42](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L35)) ; correct avec un Bearer. Le front garde le jeton dans `localStorage` ([AuthContext.tsx:8](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/web/src/auth/AuthContext.tsx#L8)) : exposé au XSS, acceptable pour un tableau de bord sans HTML tiers.
- Autorisation : chaque handler vérifie `sbx.UserID == user.ID` et répond 404 sinon ([http.go:345](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L345), [405](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L405), [451](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L451), [545](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L545)). Répété quatre fois à la main : un handler oublié serait un IDOR. À factoriser en middleware ou en méthode du dépôt (`GetOwned(id, user)`).

### Modèle de menace de l'exec et des secrets

Tout utilisateur inscrit (inscription ouverte, section 8) peut lancer une commande arbitraire dans une VM : c'est le produit. La question est ce qu'il peut atteindre d'autre. Les détails d'isolation de la VM sont aux docs 32 (§6.3-6.4) et 61 (N0-N3) ; voici ce que **l'orchestrateur** ajoute.

| Acteur | Peut | Frein actuel **[code]** | Manque |
|---|---|---|---|
| utilisateur inscrit | lancer des commandes, créer des sandboxes sans borne | ownership par `UserID` (404 sinon) | quotas (D3), plafond de sortie, limite de commandes simultanées |
| code dans la VM | épuiser CPU, mémoire, processus, disque | UID par VM, `memory.max` = invité + 64 Mio, `pids.max`, `RLIMIT_FSIZE` 64 Mio ([ARCHITECTURE.md:33-49](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L33)) ; netns avec `lo` seul | pas de quota sur le **pool dm-thin partagé** (doc 10) ; sortie d'exec vers la mémoire du worker (section 7) |
| autre utilisateur | viser la sandbox d'autrui | UUID non devinable + contrôle de propriétaire | aucune limite de débit ; `RealIP` falsifiable |
| hôte du tailnet | appeler le gRPC du worker, ou se faire passer pour un worker | aucun (D4) | secret ou mTLS ; un intercepteur **unaire** seul ne couvrira pas le flux (section 7) |
| fuite de la base | rejouer les sessions | bcrypt pour les mots de passe | jetons de session en **clair** (section 8) |
| mainteneur | lire des secrets | pas de journalisation du contenu | voir ci-dessous |

**Secrets passés à `exec`** : les variables d'environnement de la requête vont de l'API à l'agent en champ gRPC ; elles ne sont ni écrites en base ni journalisées par `slog`, et ne passent pas en argument de processus **[code]**, mais la ligne de commande (`command`, arguments) vit dans le corps de la requête, et la **query string** est journalisée (section 7). Un agent qui met une clé dans `FIRE2_PASSWORD` la fait donc transiter par le contexte du modèle (outil MCP) : c'est une limite du MCP, pas de fire2. Le détail des secrets et de la sortie réseau (jetons injectés par un proxy plutôt que posés dans la VM) est au doc 61.

**Coût pour l'hôte quand le réseau arrive** **[déduction]** : une règle nftables et une entrée de suivi de connexion par VM, un flux de bytes qui traverse le worker (proxy), de la bande passante sortante sans plafond, et un compteur à lire (ni les compteurs nftables ni les métriques réseau de Firecracker ne sont collectés ; voir section 12). Les plafonds par VM viennent avant l'ouverture, pas après.

## 9. Serveur MCP (`cmd/mcp`)

Transport stdio, SDK `modelcontextprotocol/go-sdk` 1.9.1 ([main.go:23](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L23)). C'est un **client de l'API HTTP**, jamais de la base : bon découpage. Config par variables d'environnement, reconnexion automatique sur 401 ([client.go:118-136](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L118)). Cinq outils ([tools.go:66-136](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L66)) :

| Outil | Remarque |
|---|---|
| `list_sandboxes` | ne montre que les sandboxes vues par un worker (voir 7) |
| `get_sandbox` | tout statut |
| `create_sandbox` | bloque jusqu'à `running` |
| `delete_sandbox` | asynchrone, idempotent |
| `exec_command` | argv sans shell, sortie complète en une fois, 4 min max |

Les annotations (`ReadOnlyHint`, `DestructiveHint`, `IdempotentHint`) sont posées avec soin, et les messages d'erreur disent quoi faire (« retry in a few seconds »). C'est mieux fait que bien des serveurs MCP.

**Ce qu'il manque à un agent de développement** (Claude Code, Codex) pour travailler dans la sandbox, ordre de valeur décroissante :

1. **Lire et écrire des fichiers** (`read_file`, `write_file`, `list_dir`) sans passer par `sh -c "cat <<EOF"`. Aujourd'hui l'écriture d'un fichier binaire ou de plus de quelques Mio passe par exec et son encodage. E2B a une API fichiers dédiée dans envd.
2. **Prolonger la durée de vie** (`set_timeout`) : un agent qui travaille 2 h sur 1 h de TTL perd tout son état.
3. **Processus longs en arrière-plan** : lancer un serveur de dev, lire ses logs, l'arrêter. Aujourd'hui `exec` bloque jusqu'à la fin ou 4 min.
4. **Sortie en flux** pour que l'agent voie une commande lente avancer, et pour dépasser la limite de 4 Mio (voir D1, et la section 7 « Exec en flux » pour les deux sauts à construire).
5. **URL de prévisualisation** d'un port (dépend du réseau).
6. **Pause / reprise** (dépend des snapshots).
7. **Cloner un dépôt Git, installer des paquets** : dépend d'un accès Internet sortant, donc du réseau.

Le coût d'un outil MCP en jetons compte pour les agents : 5 outils, c'est peu. Garder le serveur petit est un avantage à conserver.

## 10. Front (`web/`)

React + Vite, `react-router-dom`, 3 pages (`Login`, `Signup`, `Dashboard`) et une redirection par défaut vers `/dashboard` ([App.tsx:16-28](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/web/src/App.tsx#L16)). Le `Dashboard` ([Dashboard.tsx](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/web/src/pages/Dashboard.tsx)) liste, crée, supprime. Pas d'exec, de terminal, de logs, de rafraîchissement automatique. Le menu `runtime` (node/python/go, ligne 5) crée des sandboxes **identiques** (voir 7). La création est un appel bloquant sans barre de progression. Utile comme vitrine de portfolio ; pas un produit. À ne pas priorité tant que le MCP et l'API manquent de fonctions : une page de statut des workers (capacité, heartbeats) apporterait plus de crédibilité qu'un terminal.

## 11. Vrais défauts et risques, avec preuve

Classés par gravité pour un projet « pour des agents de dev ».

### D1. Une sortie d'exec de plus de 4 Mio donne `500` alors que la commande a tourné

- Entre l'agent et le worker, `exec` est **déjà un flux gRPC bidirectionnel** (`Exec(stream)`, morceaux de stdout/stderr envoyés au fil de l'eau, [grpc_server.go:37-98](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L37)). C'est le worker qui l'aplatit : il accumule stdout et stderr en mémoire sans limite ([client.go:396-399](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L396)) et les renvoie en **un seul message** gRPC ([grpc_client.go:133-139](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L133)).
- La connexion de l'orchestrateur vers le worker ne règle pas `MaxCallRecvMsgSize` ([worker_pool.go:83-94](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L83)) ; la valeur par défaut de gRPC est 4 Mio (`clientconn.go:139` de gRPC v1.79.1, la version de `go.mod` de fire2).
- **[mesure locale]** : un serveur gRPC qui renvoie 5 Mio à un client gRPC v1.79.1 par défaut échoue avec `ResourceExhausted: received message larger than max (5242885 vs. 4194304)`. Le `default` de `execHTTPError` ([http.go:617-618](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L617)) le transforme en `500 failed to execute command in sandbox`.
- Effet : `npm test` verbeux, `git log`, `cat` d'un gros fichier : l'agent voit une erreur sans sortie, et la commande a bien eu ses effets de bord. Correction immédiate : plafonner la sortie côté agent (tronquer avec une marque) ; correction réelle : le streaming (voir 12).

### D2. Le délai d'exec ne tue pas les processus enfants

- L'agent lance `exec.CommandContext` avec stdout/stderr en `io.Writer` ([service.go:45-49](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45)), sans `cmd.WaitDelay` ni groupe de processus (`grep WaitDelay|Setpgid` : aucun résultat dans `cmd` et `internal`, sauf `Setsid` du shim).
- **[mesure locale]** : `sh -c "sleep 5; echo done"` avec un contexte de 1 s : `Run()` ne rend la main qu'après **5 s**, parce que l'enfant `sleep` garde le tube ouvert (Go 1.27.4). Le processus tué est `sh` seulement.
- Effet : après le délai de 4 min ou le départ du client, la commande **continue de tourner dans la VM**, consomme sa place, et le gestionnaire de l'agent reste bloqué jusqu'à la fin de l'enfant. Un `sh -c "npm run dev"` mal arrêté survit à l'appel qui l'a lancé. Correction : `Setpgid`, tuer `-pgid`, `WaitDelay`.

### D3. Aucune borne sur l'usage par utilisateur

Le code n'a pas de quota de sandboxes par compte, et `ttl` accepte n'importe quel entier positif ([http.go:121-123](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L121)). Avant d'ouvrir une instance à d'autres, il faut au minimum : N sandboxes actives par compte, un TTL maximal, une limite de débit sur `/auth/*` et `POST /sandboxes`, et une inscription par invitation ou fermée par une variable d'environnement.

### D4. gRPC sans authentification, avec repli sur « écouter partout »

- Le worker tourne en root et son gRPC n'est pas authentifié ; le code le reconnaît ([grpc_client.go:33-36](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L33)).
- Si la découverte de l'adresse Tailscale échoue, le worker retombe sur `grpcBindHost == ""`, donc **toutes les interfaces** ([main.go worker:51-69](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L51)). Même repli côté orchestrateur ([config.go:87-96](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L87)). La protection repose entièrement sur le tailnet et sur un avertissement dans un journal.
- `RegisterWorker` et `ReportWorkerHeartbeat` ne vérifient aucune identité ([event_grpc.go:124-134](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124)) et l'orchestrateur **se connecte à l'adresse que le worker annonce** ([create_sandbox_worker.go:264](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L264)). Tout hôte joignable sur le port 7001 peut s'inscrire comme worker, recevoir les créations (donc l'`id` et la taille) et les `exec` des utilisateurs (donc leurs commandes et variables d'environnement). **[déduction]** de la lecture ; non exploité. Pire : `Register` fait `ON CONFLICT (id) DO UPDATE SET address = ..., fencing_token = GREATEST(...) + 1` ([repository.go:114-138](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L114)). Un appel `RegisterWorker` avec l'`id` d'un vrai worker et une autre adresse **redirige** vers cette adresse les créations et les `exec` de ce worker, et fence le vrai processus (voir le tableau de la section 5 : il réessaie sans fin) **[déduction]**.
- Ce risque est **faible aujourd'hui** (un tailnet privé, une personne) et **bloquant** dès qu'on ouvre le projet à d'autres hôtes ou qu'on ajoute un proxy public (étape réseau). Correction proportionnée : un secret partagé par worker en métadonnée gRPC vérifié par un intercepteur (quelques dizaines de lignes), puis mTLS si la flotte s'agrandit ; et **refuser de démarrer** au lieu de se replier sur `0.0.0.0`.

### D5. Les délais annoncés ne correspondent pas au code (création)

Voir section 7 : aucune fenêtre HTTP de 45 s, `SandboxWaitTimeout` morte. Le client qui coupe à 45 s laisse la sandbox se créer sans que l'API s'en aperçoive (`r.Context().Done()` renvoie sans rien nettoyer, [http.go:245-247](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L245)) : la sandbox sera créée au nom de l'utilisateur mais **inconnue de son client** (l'id n'a jamais été reçu ; elle n'apparaît que dans `GET /api/sandboxes` une fois vue par un worker) et ne sera retirée qu'à la fin de son TTL (1 h par défaut, appliquée avec jusqu'à 1 min de retard). **[déduction]** : l'agent doit donc relire `GET` avant de recréer ; sinon il double sa consommation de places.

### D6. Plusieurs instances d'API : la création peut ne jamais répondre

Le handler attend un signal **local au processus** (`createDone`, [create_outcome.go:24-46](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_outcome.go#L24)) ou l'abonnement River, qui n'émet que les événements « qui surviennent dans le client » ([doc de `Subscribe`, River v0.37.1](https://github.com/riverqueue/river/blob/v0.37.1/client.go#L1241)). Si une deuxième instance d'API exécute le job, la première ne reçoit **rien** et attend le départ du client. Le code le dit en commentaire (« one process is what the handler already needed »). Sans effet avec une seule API ; **à lever avant** toute haute disponibilité de l'API (interroger la ligne de la sandbox, ou `LISTEN/NOTIFY`).

### D8. Identifiants par défaut de `cmd/devtoken`

`cmd/devtoken` a des identifiants par défaut écrits dans le code ([main.go:1](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/devtoken/main.go#L1)), pratiques en local seulement. À corriger avant toute instance partagée : pas de valeur par défaut pour `-password`, et un `EnsureUser` ([service.go:89-111](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L89)) qui échoue si l'e-mail existe déjà avec un autre mot de passe.

### D7. Mineurs

- `exec` déréférence `*sandbox.WorkerID` sans test ([http.go:555](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L555)) : impossible via l'API (une sandbox `running` a un worker), mais un `UPDATE` manuel panique ; `Recoverer` de Chi l'attrape.
- Corps JSON non borné : `json.NewDecoder(r.Body)` sans `http.MaxBytesReader` ([http.go:109](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L109), [518](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L518), [auth_http.go:108](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L108)), et `argv`/`env` d'exec sans limite de taille ni de nombre.
- Double comptage d'authentification à chaque requête (deux requêtes SQL, section 8).
- `middleware.Logger` de Chi écrit du texte, à côté des journaux JSON de `slog` ([app.go:28](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L28), [logging.go:20-30](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/logging/logging.go#L20)).
- `FIRE2_API_URL` du MCP a une adresse d'API par défaut, qui n'est pas celle de l'installateur ([main.go MCP:26](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L26)) : un utilisateur qui oublie de la changer envoie son jeton ou son mot de passe à une adresse qui n'est pas la sienne. À remplacer par une erreur explicite (« FIRE2_API_URL requis »). **[code]** (je n'ai contacté aucune instance).
- `middleware.RealIP` fait confiance aux en-têtes `X-Forwarded-For` / `X-Real-IP` ([app.go:27](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L27)) : toute future limite de débit par IP sera contournable tant que l'API n'est pas derrière un proxy de confiance **[déduction]**.
- `HeartbeatExpired` compare `last_heartbeat` (horloge de la **base**) à `time.Now()` de l'API ([heartbeat.go:37-48](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L37)) : un écart d'horloge de plusieurs secondes entre l'hôte de l'API et celui de la base fausse le filtre de 15 s. Le doc de dérive le dit lui-même (constat 7).
- `stdout`/`stderr` passent par `string(...)` en JSON : un octet non UTF-8 devient U+FFFD ([http.go:77-85](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L77)). Un fichier binaire lu par `cat` arrive corrompu.
- Le client MCP coupe à 5 min ([client.go:84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L84)), alors qu'une création peut durer plus longtemps côté API (section 7).
- Paramètres `limit` : `GET /api/sandboxes` sans pagination ; avec les corrections de la section 7 il faudra en ajouter une.

## 12. Ce qui est au niveau d'E2B ou mieux, ce qui manque

| Domaine | Verdict | Détail |
|---|---|---|
| Cohérence base / machines | **meilleur ou égal** | fencing, inventaire, liveness sur horloge du worker, scénarios de dérive reproductibles |
| Création idempotente et reprise | **égal** | job rejouable, `Create` idempotent côté worker |
| Observabilité de latence | **bon** | `Server-Timing` sur chaque route, étapes du worker renvoyées en trailer gRPC ([timing_http.go:26-42](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/timing_http.go#L26), [grpc_client.go:172-194](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/grpc_client.go#L172)) : idée à garder |
| Installation multi-machines | **plus simple** | un binaire API + un binaire worker + Postgres, Ansible. E2B a retiré en septembre 2026 son Terraform Nomad/Consul : son auto-hébergement actuel (E2B Embed) tient en `docker compose up` ou Terraform, mais **sur un seul nœud, par conception** ([self-host.md:3](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/self-host.md#L3), [embed/README.md](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/README.md)). Sur un seul nœud E2B est donc aussi simple ; fire2 ne gagne que sur le multi-machines |
| Placement | inférieur | places fixes, pas d'affinité, pas de drain |
| Auth / clés / quotas / équipes | très inférieur | voir 7 et 11 |
| Templates | absent | `image` ignorée |
| Fichiers, streaming, processus longs | absent | `exec` tamponné côté worker ; le flux existe déjà entre l'agent et le worker, il manque les deux sauts suivants (worker vers orchestrateur, orchestrateur vers HTTP) |
| Ports / proxy / réseau | absent | netns avec `lo` seulement |
| Pause, snapshots, fork | absent | |
| Métriques, logs de sandbox | absent | |
| Contrat de version orchestrateur/worker | **absent** | aucune version ; E2B publie version, commit, capacités et refuse le placement (section 5) |
| Observabilité du service | partielle | voir ci-dessous |
| Contrat d'erreur client | **absent** | texte brut ; E2B : `{code, error_code, message}` (section 7) |
| Migrations sûres | à cadrer | plan en section 6 |

### Observabilité et audit

Présent **[code]** : `Server-Timing` par route et étapes du worker en trailer gRPC ; `slog` en JSON sur stderr ([logging.go:20-30](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/logging/logging.go#L20)) ; journald et `shim.log` expédiés par Vector vers VictoriaLogs (rôles Ansible `fire2_vector`, `fire2_victorialogs`). Absent : aucun endpoint de métriques (`go.mod` n'a que OpenTelemetry en dépendance indirecte, L79-83, pas de Prometheus), aucune trace ; `middleware.RequestID` est posé ([app.go:26](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L26)) mais **jamais lu**, donc aucun identifiant ne relie une requête HTTP à ses journaux d'orchestrateur et de worker ; `/health` répond « ok » sans toucher la base ([app.go:43-46](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L43)) ; pas de `GET /api/workers`.

Les métriques réseau de Firecracker (`rx_bytes_count`, `tx_bytes_count`, `rx_rate_limiter_throttled`, `tx_spoofed_mac_count`, `tap_read_fails`…, `src/vmm/src/devices/virtio/net/metrics.rs:122-168`) ne sortent que si un `metrics_path` est configuré ; la `VMConfig` de fire2 n'en a pas ([client.go:205-210](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L205)). Si on l'ajoute, attention à `RLIMIT_FSIZE` à 64 Mio, qui coupera un fichier de métriques grossissant.

E2B **[code]** : OpenTelemetry partout, métriques par sandbox lues dans `envd` (cpu, mémoire, disque, `oom_kills`, `pkg/sandbox/metrics.go:14-35`), routes `/sandboxes/{id}/metrics` et `/v2/sandboxes/{id}/logs`, webhooks, rétention `eventsTtlDays` (`openapi.yml`, L1897-1900, L4603-4630, L5819, L5945). **Je n'ai trouvé aucun journal d'audit dans l'API d'E2B** (un fichier de test seulement) **[incertain]** : ce n'est donc pas un retard sur E2B.

Pour fire2, par ordre de coût : (1) lire `GetReqID` et le mettre dans `slog` et dans les métadonnées gRPC ; (2) `/health` qui interroge la base ; (3) `GET /api/workers` (version, capacités, places, dernier heartbeat) ; (4) un endpoint de métriques minimal (sandboxes par statut, durées d'étapes déjà mesurées par `Server-Timing`) ; (5) colonne `reason` dans `sandbox_events` et purge ; (6) audit : une table `audit_log(user_id, action, sandbox_id, at, ip)` **sans** commande ni variables d'environnement, utile pour savoir qui a fait quoi sans stocker de secret.

## 13. Ce qui bloquera le réseau

Constats, pour contester ou confirmer l'ordre « réseau, puis snapshots » :

1. **Il n'y a pas de plan de données.** Tout le trafic entre orchestrateur et worker est gRPC unaire (`ExecInSandbox`, heartbeats, `CreateSandbox`). Exposer un port d'une VM (`https://<port>-<id>.domaine`) exige un proxy HTTP/WebSocket qui, pour un nom d'hôte donné, trouve le worker de la sandbox (`sandboxes.worker_id` + `worker.address`, ce que la base sait déjà) et relaie vers l'IP de la VM. Ce proxy est un **nouveau composant** (ou un nouveau chemin dans l'API) ; il ne s'ajoute pas par une RPC de plus. Le rôle de `client-proxy` d'E2B et le problème des tirets d'un UUID dans l'hôte sont en section 7 (« Hôte des ports exposés »). Question de conception : le proxy tourne-t-il sur l'API (un point d'entrée, tout transite par l'API) ou sur chaque worker (le DNS pointe vers le bon worker) ?
2. **L'authentification entre composants (D4) devient obligatoire** : un proxy public qui joint un gRPC sans identité est une porte ouverte.
3. **Le contrat `CreateSandboxRequest`** n'a aucun champ de politique réseau (il porte seulement `port` et `preview_url`, sans effet, [worker.proto:29-38](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L29)) ; ajouter des champs est compatible protobuf (numéros réservés déjà gérés dans `orchestrator.proto`). Il faut décider : qui alloue l'IP de la VM (le worker, localement) et que montre l'API (`GET` renvoie quoi pour un port ?).
4. **Les champs `port` et `preview_url` existent déjà** en base et dans l'API, avec une valeur aléatoire sans effet ([http.go:635-637](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L635)). Décider si on les garde (compatibilité) ou on les retire : un champ qui ment est pire qu'un champ absent.
5. **Capacité** : le modèle « une place = 1 vCPU / 256 Mio » ne dépend pas du réseau ; rien à changer, tant que les tailles restent fixes.
6. **Sortie Internet (NAT)** : purement du ressort du worker (netns, nftables). L'orchestrateur n'a qu'un paramètre à transporter (`allow_internet_access`, comme [openapi.yml:1443](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L1443)).
7. **Les URL de prévisualisation vont avec le TTL** : sans `set_timeout`, un serveur de dev exposé meurt à l'heure pile.

## 14. Ce qui bloquera les snapshots

Notions à maîtriser **avant** d'écrire du code (l'auteur code cette étape lui-même : voici les questions, pas les réponses).

**A. Où vit un snapshot ?** Un snapshot Firecracker, ce sont deux fichiers (état de la machine, mémoire) plus l'état du disque. Aujourd'hui le disque est un volume dm-thin **local au worker** (voir `docs/ARCHITECTURE.md`). Donc : (1) un snapshot est lié à un worker tant qu'on ne le déplace pas ; (2) il occupe de la place disque que `capacity` ne compte pas ; (3) la reprise sur un autre worker suppose un stockage partagé ou une copie. La base ne sait aujourd'hui rien d'un objet « snapshot » : seulement `sandboxes.worker_id`. Question : quelle table, quelles colonnes (identifiant, sandbox d'origine, worker, emplacement, taille, état, date), et qui possède la ligne (l'orchestrateur, jamais le worker) ?

**B. Affinité.** Si le snapshot est local, `AssignWorker` ne doit plus tirer au hasard : la reprise **doit** viser le worker qui détient les fichiers, donc l'ordonnanceur a besoin d'un paramètre « worker imposé » et d'une réponse claire quand ce worker est plein ou perdu (attendre ? échouer ? restaurer ailleurs si une copie existe ?). Dans le code actuel, `stepAssign` saute le choix si `worker_id` est déjà posé ([create_sandbox_worker.go:192-195](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L192)) : il existe un point d'accroche, mais il est pensé pour la reprise d'une création interrompue.

**C. États `paused`, `pausing`, `resuming`.** Chaque règle existante suppose une VM vivante pour tout statut actif. Regarder, une par une, les endroits qui écrivent la liste en dur `assigned|starting|running` :

| Où | Question à se poser |
|---|---|
| liveness ([repository_reconcile.go:113](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L113)) | une sandbox en pause n'est plus listée par le worker : que doit-il se passer ? |
| inventaire « perdues » ([repository_reconcile.go:143](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L143)) | idem au redémarrage du worker |
| comptage des places ([repository_postgres.go:205](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L205)) | une sandbox en pause occupe-t-elle une place ? (RAM non, disque oui) |
| TTL ([repository_reconcile.go:80](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L80)) | le temps passé en pause compte-t-il ? E2B a une durée de rétention de pause séparée ([openapi.yml:6388](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6388)) |
| `DELETE` ([http.go:477-479](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L477)) | supprimer une sandbox en pause : où est la VM à retirer ? |
| `settled` / `movedUnder` | un job de création est-il concerné par `paused` ? |

**D. Ne pas confondre deux « pause ».** `SANDBOX_STATE_PAUSED` existe déjà dans le protocole : c'est l'état « Paused » de **Firecracker** pour une VM vivante mais figée ([runtime/state.go:53-54](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L53)), traité comme `Live` par l'inventaire ([event_grpc.go:316](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L316)). Une pause **sur disque** n'est pas cet état. Choisir des noms distincts évite des bugs de confusion.

**E. Fencing et snapshots.** Un worker qui redémarre prend un nouveau jeton et la première réconciliation déclare « perdues » les sandboxes non listées. Un snapshot sur disque doit survivre à cela : il faut donc que l'inventaire (ou un second canal) liste aussi les snapshots que le worker détient, sinon on obtient l'équivalent des orphelins pour des fichiers.

**F. Idempotence de l'opération.** `pause` et `resume` sont des commandes longues qui peuvent être interrompues à tout moment. Le modèle actuel (un job River, une étape par tentative, statut écrit après succès) s'applique tel quel **si** chaque étape est rejouable. Réfléchir à ce qui se passe si le worker a fini d'écrire les fichiers mais que la réponse est perdue (cf. scénario C1 pour le cas de la création).

**G. Fork.** E2B a `fork` ([openapi.yml:6123](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml#L6123)). Plusieurs sandboxes issues d'un snapshot partagent des pages mémoire (copy-on-write) : cela relève de la mécanique du worker, pas de l'orchestrateur, mais le modèle de données doit permettre qu'un snapshot ait **plusieurs** sandboxes filles.

**H. Tester avant de toucher une VM.** Ordre de travail proposé : (1) étendre `FakeVMs` et l'invariant (section 5, « La suite de dérive »), (2) écrire les scénarios de pause et de reprise, rouges, (3) coder. Points de collision à connaître **[code]** :

- `Recover` au démarrage du worker ([manager.go:77-96](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L77)) et `reconcileDisk` toutes les 30 s ([audit.go:57-96](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/audit.go#L57)) retirent tout dossier **nommé comme un UUID** que personne ne possède ; `IsSandboxID` exige 36 caractères ([reconcile.go:23-25](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/reconcile.go#L23)) et « le dossier est le marqueur de propriété » (L61-75). Des fichiers de snapshot posés dans un tel dossier seraient détruits ; un dossier au nom différent échappe à ce balayage ;
- `fire2-thinpool-up` supprime au boot tout volume thin d'ID au moins 1000 (« aucune VM ne survit à un redémarrage ») : un volume de snapshot dans cette plage disparaît au redémarrage de la machine ;
- le job `remove_orphan_sandbox` détruit tout identifiant listé qui n'a pas de ligne non terminale : un snapshot listé par l'inventaire sans ligne en base serait traité en orphelin ;
- une VM en pause reste « Live » (D) tant que le worker répond : rien ne la reprend et rien ne l'échoue avant le TTL ; si le worker tombe, la VM est échouée comme les autres après 2 min, ce qui est faux pour un snapshot sur disque ;
- `exec` est refusé hors `StateRunning` : décider si une commande sur une sandbox en pause la reprend (c'est ce que fait `client-proxy` d'E2B pour le trafic, section 7) ;
- `LoadSnapshot` en échec termine le processus Firecracker (donc `DEAD`) ; une VM chargée reste `Paused` jusqu'à `resume_vm` (Firecracker, `snapshot-support.md`, L205-236 pour la pause, L523-541 pour le chargement) ;
- `RLIMIT_FSIZE` de 64 Mio devra monter (`ARCHITECTURE.md:47` le dit déjà) ;
- une connexion vsock vers l'agent n'est pas conservée par un snapshot : l'agent doit se rouvrir après la reprise (voir doc 31) **[incertain]**.

**Condition préalable côté API : le TTL.** Sans `set_timeout`, pause et reprise n'ont pas de sens (quand expire une sandbox reprise ?). Faire `POST /{id}/timeout` **avant** les snapshots, avec une colonne `expires_at` plutôt que `created_at + ttl`. C'est un petit changement (une migration, un handler, une requête de réapeur à adapter) qui sert immédiatement aux agents.

## 15. Conclusion pour la roadmap (à reprendre dans `ROADMAP.md`)

| Priorité | Action | Pourquoi | Preuve de réussite |
|---|---|---|---|
| 1 | plafonner la sortie d'exec et tuer l'arbre de processus (D1, D2) | défaut visible dès le premier usage par un agent | un test d'intégration : sortie de 6 Mio puis `sh -c "sleep 60; echo x"` avec délai de 2 s, aucun processus restant |
| 2 | clés d'API + quotas + inscription contrôlée (D3) | sans cela, impossible de l'ouvrir à d'autres | un compte ne dépasse pas N sandboxes, 429 au-delà |
| 3 | authentifier orchestrateur/worker, refuser de démarrer sans adresse privée (D4) | pré-requis du réseau | un worker sans secret est refusé ; test de dérive B3 reste vert |
| 4 | `POST /{id}/timeout` + `expires_at` | pré-requis des snapshots et utile aux agents | prolonger puis vérifier que le réapeur ne tue pas |
| 5 | `GET` liste depuis la base (`ListByUserID`), pagination, erreurs JSON | cohérence de l'API | la liste montre `pending` et `failed` |
| 6 | réseau : proxy + `allow_internet_access` | étape prévue par l'auteur | un serveur lancé dans la VM atteint depuis l'extérieur |
| 3b | version, commit et capacités des workers, `GET /api/workers`, refus explicite d'une fonction absente (section 5) | une mise à jour décalée ne coupe plus la flotte en silence | un worker N-1 dans la suite de dérive est refusé proprement, ou bien servi |
| 3c | contrat d'erreur `{code, error_code, message}` + OpenAPI à la main + `/api/v1` | les clients cessent de lire du texte | le front et le MCP lisent `error_code` |
| 3d | D8 : plus de mot de passe par défaut pour `devtoken` | jeton sans expiration | `devtoken` refuse sans `-password` |
| 6b | exec en flux (section 7), après l'extension du banc de dérive | agents interactifs, pas de plafond de 4 Mio | un `yes | head -c 100M` s'écoule sans que le worker dépasse 50 Mio de tas |
| 7 | snapshots (étapes en section 14) | étape prévue par l'auteur, codée par lui | pause, redémarrage du worker, reprise : état intact |

**Verdict sur l'ordre réseau puis snapshots** : il tient, avec deux nuances. (a) Le TTL prolongeable passe **avant** les snapshots, pas après. (b) Le réseau a un pré-requis d'authentification (D4) que l'auteur n'a pas listé, et la fonction « fichiers + exec en flux » apporte plus à un agent de dev qu'un snapshot : à placer entre les deux si l'objectif est l'usage par Claude Code. **[déduction]** ; la comparaison des besoins des agents est traitée dans les autres documents de la recherche.

**À copier d'E2B** : clé d'API par en-tête `X-API-Key`, `set_timeout` qui repart de « maintenant », hôte `<port>-<id>.domaine`, attendre l'agent avant de dire « running ».

**À simplifier** : une seule table de statuts et un job par opération (déjà fait), pas de cache en mémoire côté API, Postgres seul.

**À ne pas copier** : Redis et cache d'état en mémoire du plan de contrôle (fire2 a mieux avec Postgres seul et le fencing), ClickHouse et télémétrie d'équipe, routes `unstable/admin/management`, modèle d'équipes et de projets, tarification, autoscaling cloud.

## Incertitudes

- Du code d'E2B, seuls `Store.Reconcile` et `keepInSync` ont été ouverts : la comparaison de cohérence reste **[incertain]**, ni « meilleur » ni « égal » n'est établi.
- Le fait que `FailedPrecondition` ne tue jamais le worker vient de `refusedForGood` ; non rejoué avec un worker réel.
- Le détournement d'un worker par `RegisterWorker` est une lecture du SQL, non exécutée.
- River 0.37.1 n'est pas dans le cache local : le clone disponible est 0.51.3 (`master`) ; la portée de `RetryPolicy` et la doc de `Subscribe` y concordent, mais le numéro de ligne du lien v0.37.1 (`#L1241`) n'a pas pu être revérifié **[incertain]**.
- D1 et D2 sont reproduits **sans VM** (gRPC v1.79.1 et Go 1.27.4 en local) : la mécanique est la même, mais je n'ai pas lancé l'agent réel dans une microVM Firecracker (`/dev/kvm` absent).
- Je n'ai pas exécuté `test/divergence` (il demande Docker et plusieurs minutes) : j'ai lu ses résultats dans `docs/state-divergence.md`.
- Débit vsock réel, donc l'extrapolation de 2,9 Go en 4 min pour la sortie d'exec : non mesurée. Le comportement d'un décalage de version est lu dans le code, non rejoué avec un worker réel. D8 n'a pas été testé contre une instance.
- Que Claude Code affiche les notifications de progression MCP : non vérifié. Que `cmd/keepalive` ait servi de processus de remplissage Docker : hypothèse. Absence d'un journal d'audit chez E2B : seulement par recherche textuelle. Version de PostgreSQL de fire2 : non fixée.
- Les instances de production n'ont pas été contactées ; les adresses par défaut vues dans le code ne servent qu'à décrire un risque de configuration.
- Les noms de lignes pour `bcrypt.go` renvoient au module de `golang.org/x/crypto` v0.58.0 du cache local, pas à un lien permanent GitHub.

## Sources

fire2 (`3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7`) : fichiers cités ci-dessus, en particulier `internal/packages/orchestrator/{http,create_sandbox_worker,scheduler,event_grpc,reap_sandbox,cleanup_sandbox_worker,create_outcome}.go`, `internal/packages/sandbox/{repository_postgres,repository_reconcile}.go`, `internal/packages/worker/{repository,monitoring,heartbeat,grpc_client}.go`, `internal/packages/auth/*.go`, `internal/app/*.go`, `cmd/{api,mcp,worker}/*.go`, `docs/state-divergence.md`.

E2B : [spec/openapi.yml](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/spec/openapi.yml), [placement_best_of_K.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/placement_best_of_K.go) (`e2b-dev/infra`, `17530141eaf09b873dd3fe0707398891fb44c063`) ; [js-sdk `getHost`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/index.ts#L553) (`e2b-dev/E2B`, `3740c6686fa2710fba329972d697659077358537`).

River v0.37.1 : [client.go, `Subscribe`](https://github.com/riverqueue/river/blob/v0.37.1/client.go#L1241), lu le 2026-12-23. gRPC v1.79.1 : `clientconn.go:139` (`defaultClientMaxReceiveMessageSize = 1024 * 1024 * 4`). `golang.org/x/crypto` v0.58.0 : `bcrypt/bcrypt.go:85-97`.

Mesures locales (sans VM, Go 1.27.4, gRPC v1.79.1) : serveur gRPC répondant 5 Mio vers un client par défaut : `ResourceExhausted ... (5242885 vs. 4194304)` ; `exec.CommandContext` avec délai de 1 s sur `sh -c "sleep 5; echo done"` : retour après 5 s.

Ajouts de la seconde passe : fire2 `cmd/{keepalive,devtoken}`, `make/sandbox.mk`, `test/divergence/*`, `internal/testutil/postgres.go`, `internal/packages/{agent,runtime,sandboxmgr}`, `proto/{agent,worker}`, `ansible/roles/fire2_worker`. Commit fire2 `68bca2b49f6fad63f99f36c62ac4ca9f2714adda` (époque Docker, `cmd/keepalive`). E2B : `packages/orchestrator/info.proto`, `packages/api/internal/orchestrator/placement/feature_compatibility.go`, `packages/api/internal/db/migrations`, `packages/client-proxy/internal/proxy/proxy.go`, `packages/shared/pkg/proxy/host.go`, `docs/RELEASING.md` (commit `17530141eaf0`) ; SDK JS (commit `3740c6686fa2710fba329972d697659077358537`) ; Firecracker (commit `4c4355622379786165d92128ee3c452cc8362fd1`) `docs/snapshotting/snapshot-support.md` et `docs/metrics.md`. Pages lues le 2026-12-23 : documentation de PostgreSQL (`ALTER TABLE`, `CREATE INDEX`), README de dbmate v1.16.2, documentation de Buf (`buf breaking`), SDK Go du MCP (Context7). Mesures locales supplémentaires (sans VM) : `timingWriter` avec chi (Flusher et Hijacker via `ResponseController`), query string journalisée, 11 tests `TestGRPCExec*` verts, accumulation de 60 Mio en 5 s.
