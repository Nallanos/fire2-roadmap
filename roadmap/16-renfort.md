<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 16. Un deuxième worker en une commande

[Feuille de route](../ROADMAP.md#étape-16-un-deuxième-worker-en-une-commande) · [avant : 15. La flotte sait où sont les sandboxes en pause](15-flotte.md) · [après : 17. La v1.0, mesurée et montrée](17-v1-0.md)

Aujourd’hui, ajouter un worker veut dire Ansible, une clé SSH, un compte Tailscale et l’adresse de l’orchestrateur écrite en dur dans deux fichiers de `group_vars`. Un worker n’annonce ni sa version ni son protocole, et `RegisterWorker` ne contrôle que `worker_id` (`event_grpc.go:124-137`) : une machine ajoutée avec un vieux binaire rejoint le parc sans que rien ne la signale. Le placement est tiré au hasard (`ChooseLeastUsedWorker`, `scheduler.go:49`), donc rien ne permet de viser la machine qu’on vient d’ajouter. Après les étapes 3, 11 et 15, le plan de contrôle est fermé et installable ; celle-ci lui apprend à refuser un worker trop ancien et à accueillir une machine de ton réseau privé avec un jeton et une commande.

**À la fin** : fire2 ajoute une machine de ton réseau privé avec un jeton à usage unique et une commande, refuse un worker dont le protocole est trop ancien, et place une sandbox sur la machine qu’on nomme.

**Si tu t’arrêtes ici** : Après la tâche 16.6, l’orchestrateur refuse un worker sous `MIN_WORKER_PROTOCOL` et rend un jeton d’enrôlement à usage unique pour un nom ; la machine se configure encore à la main, la tâche 16.15 enchaîne le tout en une commande.

| Tâche | Durée |
|---|---|
| [16.1 Refuser un worker trop ancien](#161-refuser-un-worker-trop-ancien) | 2 h |
| [16.2 Lister les workers, leurs sandboxes et leur heartbeat](#162-lister-les-workers-leurs-sandboxes-et-leur-heartbeat) | 1 h |
| [16.3 Vidanger un worker sans perdre de sandbox](#163-vidanger-un-worker-sans-perdre-de-sandbox) | 2 h |
| [16.4 Vidanger en ligne de commande, retirer un worker](#164-vidanger-en-ligne-de-commande-retirer-un-worker) | 1 h 30 |
| [16.5 Mettre à jour un worker sans tuer ses VM](#165-mettre-à-jour-un-worker-sans-tuer-ses-vm) | 1 h 15 |
| [16.6 Un jeton à usage unique pour rejoindre](#166-un-jeton-à-usage-unique-pour-rejoindre) | 1 h 30 |
| [16.7 Une CA interne et un certificat client par worker](#167-une-ca-interne-et-un-certificat-client-par-worker) | 1 h 45 |
| [16.8 Enrôler par HTTPS avec une CA épinglée](#168-enrôler-par-https-avec-une-ca-épinglée) | 1 h 45 |
| [16.9 Un seul point d’appel vers un worker](#169-un-seul-point-dappel-vers-un-worker) | 1 h 45 |
| [16.10 L’orchestrateur appelle un worker par sa session](#1610-lorchestrateur-appelle-un-worker-par-sa-session) | 2 h |
| [16.11 Le worker ouvre la connexion et la rétablit](#1611-le-worker-ouvre-la-connexion-et-la-rétablit) | 1 h 45 |
| [16.12 Renouveler un certificat à mi-vie](#1612-renouveler-un-certificat-à-mi-vie) | 1 h 30 |
| [16.13 Révoquer une identité](#1613-révoquer-une-identité) | 1 h 30 |
| [16.14 Placer une sandbox sur le worker nommé](#1614-placer-une-sandbox-sur-le-worker-nommé) | 1 h 15 |
| [16.15 Rejoindre en une commande, viser la machine](#1615-rejoindre-en-une-commande-viser-la-machine) | 1 h 45 |

## 16.1 Refuser un worker trop ancien

*2 h ; après 3.12, 11.13, 15.17*

Chaque worker annonce sa version, son commit et son numéro de protocole en s’inscrivant ; l’orchestrateur refuse l’inscription d’un worker dont le protocole est sous `MIN_WORKER_PROTOCOL`, avec un message qui dit quoi faire, sans toucher aux workers déjà inscrits ; `GET /api/workers` montre les trois champs.

Au commit lu, le heartbeat ne porte aucune version et `RegisterWorker` ne contrôle que `worker_id` : une machine ajoutée avec un vieux binaire rejoint le parc, et l’opérateur n’a aucun moyen de voir quelle version tourne où. Le jour où un échange entre l’API et le worker change, le worker ancien est refusé sans que personne sache pourquoi.

**Avant de commencer, parie.** Tu relèves `MIN_WORKER_PROTOCOL` au-dessus du protocole de tous tes workers, sans rien redémarrer. Que montre `GET /api/workers` une minute plus tard ? Et après `systemctl restart fire2-worker` sur l’un d’eux ? Écris les deux réponses avant de lancer.

### Le travail

1. Écris d’abord le scénario rouge `TestF5_WorkerBelowMinimumProtocolIsRefused` dans `test/divergence/scenarios_control_test.go` (F1 à F4 viennent de l’étape 3).
   - Options à ajouter : `WithMinWorkerProtocol(n)` aux `ClusterOption` (`cluster.go:88`) et `WithProtocol(n)` aux `WorkerOption` (`simworker.go:79`).
   - Minimum 2, worker au protocole 1 : `RegisterWorker` rend `InvalidArgument`, le message nomme les deux nombres et dit « redeploy the worker », et la table `worker` n’a pas de ligne à son nom.
   - Minimum 2, worker au protocole 2 : il s’inscrit.
   - Le scénario est rouge : rien de tout cela n’existe encore.
2. Écris deux tests d’inscription, rouges eux aussi.
   - `TestRegisterWorker_FloorRisingKeepsRegisteredWorker` dans `internal/packages/orchestrator/event_grpc_test.go` (tag `integration`) : un worker s’inscrit au protocole 1, puis un second serveur d’événements est monté sur la même base avec le minimum 2.
   - Résultat attendu de ce test : le `ReportWorkerHeartbeat` du worker est accepté et sa ligne reste `active`.
   - `TestListWorkers_BuildFields` dans `internal/app/app_integration_test.go`, à côté de `TestListWorkers_Minimal` (tâche 3.10) : la liste rend `version`, `commit` et `protocol` d’un worker inscrit.
   - `protocol` vaut 0 pour un worker qui n’en a pas annoncé.
3. Ajoute `version`, `commit` et `protocol` à `WorkerHeartbeat` (`proto/orchestrator/v1/orchestrator.proto:16`), puis lance `make proto`.
   - Numéros : 15 est pris par `snapshots` depuis la tâche 15.6, donc prends 16, 17 et 18, qui suivent le dernier champ ; 12 et 13 sont réservés. Relis le fichier avant de choisir.
   - Côté worker : `WorkerService` gagne `SetWorkerBuild(version, commit string, protocol int)` à côté de `SetWorkerIdentity` (`worker_service.go:23`).
   - Appelle-le dans `cmd/worker/main.go` avec les valeurs de `internal/version` (`Version`, `Commit` et la constante `Protocol`), créé à la tâche 11.1. Il n’existe pas au commit lu, non vérifié ici.
   - Un ancien worker n’envoie rien : `protocol` vaut 0.
4. Migration `NNN_worker_build.sql` (prends le numéro libre suivant) : colonnes `version` et `commit` (`TEXT NOT NULL DEFAULT ''`) et `protocol` (`INT NOT NULL DEFAULT 0`). `Register` les écrit, pas `Update` : elles ne changent pas tant que le processus vit. Ajoute-les à `workerColumns` (`repository.go:49`) et à `scanWorker`, puis au tableau que rend `GET /api/workers`.
5. Ajoute `MinWorkerProtocol` à `app.Config`, lu dans `MIN_WORKER_PROTOCOL` (`config.go`, à côté de `SandboxWorkerLostTimeout`), et refuse l’inscription sous ce minimum.
   - Vide ou 0 : rien n’est refusé.
   - Dans `RegisterWorker` seulement, refuse `req.GetProtocol()` sous le minimum par `InvalidArgument` : `worker protocol 1 is below the minimum 2: redeploy the worker`.
   - Pas dans `ReportWorkerHeartbeat` : un heartbeat refusé fait vieillir `last_heartbeat`, le worker devient `inactive` et ses sandboxes sont échouées après `SANDBOX_WORKER_LOST_TIMEOUT` (2 minutes par défaut).
   - Relever le minimum ne doit pas tuer un worker qui tourne.
6. Ne change pas le traitement d’un refus, et déploie dans l’ordre de `docs/ARCHITECTURE.md` (tâche 3.9) : champ livré partout, puis seulement `MIN_WORKER_PROTOCOL`.
   - `InvalidArgument` est déjà classé « pour de bon » par `refusedForGood` : le worker refusé journalise, attend de plus en plus et sort avec 78 après 10 minutes, sans que systemd le relance. Ses VM continuent de tourner.
   - Règle d’ordre : un champ ajouté au heartbeat, l’orchestrateur d’abord ; le minimum se relève en dernier, quand tous les workers annoncent le nouveau niveau.

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:124-137`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124-L137) : `RegisterWorker` : au commit lu, seul contrôle `worker_id` non vide
- [`proto/orchestrator/v1/orchestrator.proto:16-37`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L16-L37) : `WorkerHeartbeat` : champs 1 à 11 et 14 pris, 12 et 13 réservés
- [`internal/packages/worker/heartbeat.go:105-119`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L105-L119) : `refusedForGood` : les quatre codes classés pour de bon
- [`internal/packages/worker/heartbeat.go:23-30`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L23-L30) : refus pendant 10 minutes, puis sortie avec le code 78
- [`test/divergence/cluster.go:88-109`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/cluster.go#L88-L109) : `ClusterOption` : comment une option change `app.Config` pour un scénario
- [`internal/app/config.go:34-41`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L34-L41) : `SandboxWorkerLostTimeout` : combien de temps un worker muet garde ses sandboxes
- [`e2b-infra packages/api/internal/orchestrator/placement/feature_compatibility.go:196`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/feature_compatibility.go#L196) : `NodeSatisfiesFeatures` : E2B compare des versions semver par fonctionnalité ; fire2 compare un seul entier, plus simple à relever

Notions : Numéro de protocole.

### La preuve

```bash
echo "== le scénario F5 et les tests d'inscription"
go test -tags integration -count=1 -v -run '^(TestF5_WorkerBelowMinimumProtocolIsRefused|TestRegisterWorker_FloorRisingKeepsRegisteredWorker|TestListWorkers_BuildFields)$' ./test/divergence/ ./internal/packages/orchestrator/ ./internal/app/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== la liste montre version, commit et protocole"
f2 api GET /api/workers | sed '/^http=/d' | jq -r '(if type=="array" then . else .workers end) | "workers=\(length) build_ok=\(if all(.[]; has("version") and has("commit") and (.protocol | type) == "number") then "oui" else "non" end)"'
```

Les trois tests passent (refus sous le minimum, worker déjà inscrit conservé quand le minimum monte, liste avec version, commit et protocole) et chaque worker de la liste porte ses trois champs.

Docker doit tourner : les tests portent le tag `integration`. La liste `GET /api/workers` se lit sur l’orchestrateur d’essai : applique la migration (`make sandbox-migrate`), puis relance l’API d’essai par `bash ~/fire2-api-essai.sh`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le scénario F5 et les deux tests d’inscription passent
- [ ] aucun test en échec
- [ ] la liste porte version, commit et protocole numérique

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/worker/heartbeat.go` (`refusedForGood`) et `docs/state-divergence.md`, constat 7.
2. Notion : un contrôle de compatibilité placé sur un chemin répété peut faire plus de dégâts que la version qu’il refuse.
3. Question : quelle différence y a-t-il, pour les sandboxes d’un worker, entre un refus à l’inscription et un refus au dixième heartbeat ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le minimum se contrôle-t-il à l’inscription et non à chaque heartbeat, et pourquoi le relève-t-on en dernier ?

- un heartbeat refusé laisse `last_heartbeat` vieillir : le worker devient `inactive` et ses sandboxes sont échouées au bout de 2 minutes
- relever le minimum ne doit pas coûter les sandboxes des workers qui tournent déjà ; à l’inscription, seul un nouveau processus est refusé et ses VM ne dépendent pas de lui
- tant qu’un worker n’annonce pas le nouveau niveau, l’exiger refuserait un worker qui n’a rien de cassé : le champ part d’abord, l’exigence ensuite

</details>

## 16.2 Lister les workers, leurs sandboxes et leur heartbeat

*1 h ; en option ; après 3.12, 11.13, 15.17*

`GET /api/workers` rend, en plus des champs de l’étape 3, le nombre de sandboxes que porte le worker, l’âge de son dernier heartbeat et la date de sa dernière inscription (utile dès que le parc compte plus d’une machine et que tu veux savoir laquelle bat encore).

Après l’étape 3, la route donne l’état et la capacité, mais ni le nombre de sandboxes, ni l’âge du heartbeat, ni la date de dernière inscription : tu ne sais pas quelle machine porte quoi, ni si elle bat encore.

### Le travail

1. Relis `GET /api/workers` de la tâche 3.10 : `id`, `status`, `capacity`, `last_heartbeat` (la tâche 16.1 y ajoutera `version`, `commit` et `protocol`). Garde ces noms et ajoute `sandboxes`, `last_heartbeat_age_s` et `registered_at`. Si la route rend un objet, passe à un tableau JSON.
2. Écris d’abord `TestListWorkers_Fields` dans `internal/app/app_integration_test.go` (tag `integration`), à côté de `TestListWorkers_Minimal` : deux workers en base (un qui bat, un muet depuis une minute), un appel authentifié, les trois champs ajoutés vérifiés. Le test est rouge.
3. Dans le handler de la route, lis `workerRepo.List` et compte les sandboxes de chaque worker : toutes les lignes dont `worker_id` est ce worker, quel que soit le statut. `cleanup_pending` garde sa VM jusqu’au nettoyage, et une sandbox `paused` (étape 15) garde son `worker_id` et ses fichiers. C’est le compte que le retrait de la tâche 16.4 contrôle. `registered_at` est déjà une colonne (migration 013), mais pas dans `workerColumns`.
4. Calcule l’âge du heartbeat dans la requête SQL (`now() - last_heartbeat`), pas dans Go. N’expose ni l’adresse, ni le port, ni le jeton de fencing du worker (notion `fencing`).
5. La route est montée depuis la tâche 3.10, derrière `RequireAuth` : étends sa projection, ne la monte pas deux fois.

### Où regarder

- [`internal/app/app.go:56-63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L56-L63) : les routes montées au commit lu : auth et sandboxes ; 3.10 y ajoute celle des workers
- [`internal/packages/worker/repository.go:237-254`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L237-L254) : `List` : toutes les lignes `worker`, triées par id
- [`internal/packages/sandbox/repository_postgres.go:199-206`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L199-L206) : `AssignWorker` compte seulement `assigned`, `starting`, `running` et `cleanup_pending` : le compte de la liste en prend plus (`paused` aussi)
- [`docs/state-divergence.md:115`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L115) : constat 7 : pourquoi `last_heartbeat` se compare avec le `now()` de la base

Notions : Jeton de fencing.

### La preuve

```bash
echo "== liste des workers"
f2 api GET /api/workers | sed '/^http=/d' | jq -c '(if type=="array" then . else .workers end)[] | {id,status,capacity,sandboxes}'
echo "== les champs ajoutés"
f2 api GET /api/workers | sed '/^http=/d' | jq -r '(if type=="array" then . else .workers end) | (all(.[]; has("id") and has("status") and has("capacity") and has("sandboxes") and has("last_heartbeat_age_s") and has("registered_at"))) as $ok | "workers=\(length) champs_ok=\(if $ok then "oui" else "non" end)"'
echo "== sans identifiant"
curl -s -o /dev/null -w 'sans_jeton_http=%{http_code}\n' http://$API_HOST/api/workers
echo "== test"
go test -tags integration -count=1 -v -run '^TestListWorkers_Fields$' ./internal/app/ 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Une ligne JSON par worker avec ses quatre champs principaux, `champs_ok=oui` avec au moins un worker, `sans_jeton_http=401` et le test qui passe.

Docker doit tourner : le test porte le tag `integration`. L’API d’essai tourne avec la version de cette tâche (`bash ~/fire2-api-essai.sh`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] au moins un worker est listé, avec les champs ajoutés
- [ ] chaque ligne porte statut, capacité et nombre de sandboxes
- [ ] sans identifiant, la route refuse
- [ ] le test des champs passe

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/worker/repository.go` (`workerColumns`, `scanWorker`, `Update`) et `internal/app/app.go` pour monter une route à côté de `/sandboxes`.
2. Notion : une projection d’API n’est pas une ligne de table. Rendre ce qu’un opérateur doit voir ne veut pas dire tout rendre.
3. Question : quelle colonne de `worker` donnerait à celui qui la lit le moyen d’appeler un worker ou de prendre sa place ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’âge du dernier heartbeat se calcule-t-il dans la requête SQL plutôt que dans Go, et pourquoi la liste ne montre-t-elle ni l’adresse ni le jeton de fencing du worker ?

- `last_heartbeat` est écrit par le `now()` de la base ; le comparer à l’horloge de l’API mélange deux horloges, ce que le constat 7 a justement corrigé
- un écart de quelques secondes entre l’hôte de l’API et celui de la base ferait paraître un worker vivant comme muet
- l’adresse et le jeton de fencing servent à appeler un worker ou à prendre sa place : une liste lue par tout utilisateur authentifié n’a pas à les rendre

</details>

## 16.3 Vidanger un worker sans perdre de sandbox

*2 h ; en option ; après 16.2*

Un worker en vidange (`draining`) ne reçoit plus de sandbox, neuve ou reprise d’une pause, garde et sert celles qu’il porte, et l’annulation de la vidange le remet en service (utile quand tu retires une machine : sans vidange, ses sandboxes sont échouées après 2 minutes).

Aujourd’hui, le seul moyen de vider une machine est de l’arrêter : ses sandboxes sont alors échouées après `SANDBOX_WORKER_LOST_TIMEOUT` (2 minutes par défaut). Sans état de vidange, retirer une machine coûte les sandboxes qu’elle porte.

**Avant de commencer, parie.** Tu vides le seul worker d’un orchestrateur d’essai, puis tu crées une sandbox. Quel code HTTP reçois-tu, et au bout de combien de temps ? Écris ta réponse avant de lire ce que `createSandbox` fait de `ErrNoWorkerCandidates` et de `ErrClusterFull`.

### Le travail

1. Scénario rouge d’abord : `TestG1_DrainedWorkerGetsNoNewSandbox` dans `test/divergence/scenarios_drain_test.go` (les lettres A à F sont prises par l’étape 3, et S par les étapes 12 et 15). Deux workers, `w2` plein (`SetCapacity(1)` et une sandbox), `w1` en vidange : une création échoue et `w1` n’héberge rien de neuf. Puis annulation : la création réussit sur `w1`. Seule la vidange peut expliquer le refus, puisque `w2` est plein.
2. Migration `internal/db/migrations/NNN_worker_draining.sql` (prends le numéro libre suivant) : une colonne `draining_since TIMESTAMPTZ` nulle par défaut. Pas dans `status` : `Update` et `Register` le réécrivent à chaque heartbeat avec ce que dit le worker, toujours `active`, donc une vidange écrite là disparaît au battement suivant, 5 secondes plus tard.
3. Dans `workerColumns`, rends `draining` comme statut quand `draining_since` est posé et que `status` vaut `active`, et ajoute `SetDraining(ctx, id, bool)` à l’interface `Repository`.
   - `isActiveWorker` écarte ce statut tant qu’un autre worker est actif. Avec un seul worker en vidange, `ChooseLeastUsedWorker` retombe sur `pickWeightedRandom(candidates, false)`, qui prend n’importe quel candidat : écarte aussi les `draining` de ce repli.
   - Quand un `draining` a été écarté, rends `ErrClusterFull` (final : 503 avec `Retry-After`) et non `ErrNoWorkerCandidates` : River réessaierait 5 fois, environ 60 s, puis la requête finirait en 502.
   - Test `TestChooseLeastUsedWorker_OnlyDrainingWorkerIsNotChosen` dans `scheduler_test.go`, rouge d’abord ; il attend `ErrClusterFull`.
4. Dans `AssignWorker` et dans `BeginResume` (tâche 15.4), lis `draining_since` et traite une vidange comme `ErrWorkerFull`.
   - `AssignWorker` : il verrouille déjà la ligne `worker` (`FOR UPDATE`) et lit `capacity`. Ce contrôle fait foi : une sandbox choisie avant la vidange s’attribuerait sinon après.
   - `BeginResume` : cette tâche change la requête de 15.4, qui n’avait aucun verrou sur le worker. Ajoute le `FOR UPDATE` sur sa ligne et la lecture de `draining_since`.
   - Refus de reprise : la sandbox reste `paused` et `BeginResume` rend `ErrWorkerFull`. La route de 15.10 le traduit en 503 `worker_full` avec `Retry-After`, jamais en 409 : un agent lirait « déjà fait ».
   - `TestBeginResume_RefusedWhileDraining` dans `internal/packages/sandbox` (tag `integration`) : une `paused` dont le worker est en vidange reste `paused` et rend `ErrWorkerFull`. Ajoute au test de route de 15.10 un cas qui attend le code 503.
5. Ajoute `POST /api/workers/{id}/drain` et `DELETE /api/workers/{id}/drain` (annule) dans le fichier du handler de `GET /api/workers` (tâche 3.10) : 204, idempotents, 404 si l’id est inconnu, 403 si `authedByAPIKey(ctx)` est vrai (tâche 3.3 pas 5, même garde que `POST /api/workers/tokens` : une clé d’agent ne vide pas le parc ; ajoute ce cas à `TestG1_DrainedWorkerGetsNoNewSandbox`). La commande `fire2 worker drain` vient à la tâche suivante.
6. Lance le scénario : rouge d’abord (sans le filtre, la création tombe sur `w1`), vert ensuite.

### Où regarder

- [`internal/packages/worker/monitoring.go:215`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L215) : le worker écrit toujours `active` dans son statut
- [`internal/packages/worker/repository.go:49`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L49) : `workerColumns` : la liste de colonnes lue par `scanWorker`
- [`internal/packages/orchestrator/scheduler.go:213-231`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L213-L231) : `isActiveWorker` : seul le statut `active` est candidat
- [`internal/packages/sandbox/repository_postgres.go:190-206`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L190-L206) : `AssignWorker` : verrou de ligne et contrôle de capacité
- [`test/divergence/cluster.go:111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/cluster.go#L111) : `newCluster` : un orchestrateur complet et sa base par scénario
- [`internal/packages/orchestrator/scheduler.go:70-80`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L70-L80) : le repli qui prend n’importe quel candidat quand aucun worker n’est actif

Notions : Vidange (drain).

### La preuve

```bash
echo "== scénario de vidange"
go test -tags integration -count=1 -v -run '^TestG1_DrainedWorkerGetsNoNewSandbox$' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL)'
go test -count=1 -v -run '^TestChooseLeastUsedWorker_OnlyDrainingWorkerIsNotChosen$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL)'
go test -tags integration -count=1 -v -run '^TestBeginResume_RefusedWhileDraining$' ./internal/packages/sandbox/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== vidange sur l'orchestrateur d'essai"
W=$(f2 api GET /api/workers | sed '/^http=/d' | jq -r '(if type=="array" then . else .workers end)[] | select(.status=="active") | .id' | head -n1)
etat() { f2 api GET /api/workers | sed '/^http=/d' | jq -r --arg w "$W" '(if type=="array" then . else .workers end)[] | select(.id==$w) | .status'; }
f2 api POST /api/workers/$W/drain | sed -n 's/^http=/vidange_http=/p'
echo "etat_vidange=$(etat)"
sleep 12
echo "etat_apres_12s=$(etat)"
f2 api DELETE /api/workers/$W/drain | sed -n 's/^http=/annulation_http=/p'
echo "etat_annule=$(etat)"
```

Le scénario passe, le worker passe à `draining`, y reste après deux battements de cœur (12 secondes), puis revient à `active` après l’annulation.

Docker doit tourner : les scénarios portent le tag `integration`. L’orchestrateur d’essai a au moins un worker actif. Migration appliquée (`make sandbox-migrate`) et API d’essai relancée avec la version de cette tâche (`bash ~/fire2-api-essai.sh`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le scénario de vidange passe
- [ ] un worker en vidange seul est écarté, et une reprise refusée
- [ ] la vidange est acceptée et l’état passe à draining
- [ ] la vidange survit aux heartbeats
- [ ] l’annulation remet le worker en service
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/worker/repository.go` (`Update`, `Register`) et `internal/packages/sandbox/repository_postgres.go` (`AssignWorker`).
2. Notion : une valeur écrite par deux acteurs différents (le worker et l’opérateur) ne doit pas partager une colonne.
3. Question : à quel instant exact un worker qui vient d’être vidé peut-il encore recevoir une sandbox, et quel verrou ferme cette fenêtre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la vidange vit-elle dans une colonne à part et non dans `status`, et pourquoi `AssignWorker` doit-il la lire sous le verrou de ligne ?

- `status` est réécrit à chaque heartbeat avec la valeur du worker, donc une vidange posée là serait effacée en 5 secondes
- le scheduler choisit sur un instantané de charge, et avec un seul worker son repli prend n’importe quel candidat ; `AssignWorker` est le contrôle qui fait foi, comme pour la capacité
- sans lecture sous le verrou, une sandbox choisie juste avant la vidange s’attribue juste après

</details>

## 16.4 Vidanger en ligne de commande, retirer un worker

*1 h 30 ; en option ; après 16.3*

`fire2 worker drain <id> --wait` rend la main quand le worker ne porte plus rien, et `DELETE /api/workers/{id}` retire la ligne seulement si aucune sandbox ni aucun snapshot ne la référence et si le worker est muet (utile quand tu retires une machine pour de bon).

La ligne `worker` ne se supprime pas à la main sans dégât : `sandboxes.worker_id` la référence (migration 005), et un worker qui bat encore se réinscrit tout seul quand sa ligne disparaît (le `NotFound` du heartbeat remet `needsRegister` à vrai). Retirer une machine dans le mauvais ordre la fait revenir.

### Le travail

1. Scénario rouge : `TestG2_RemovedWorkerStaysGone` dans `test/divergence/scenarios_drain_test.go`. `DELETE` avec une sandbox sur le worker : 409. Un snapshot sur le worker (ligne `snapshots`, tâche 12.6) : 409. Une clé d’API : 403. Sandbox et snapshot supprimés mais worker qui bat : 409. `w.Crash()`, attente du statut `inactive` : 204, et le dépôt (`workerRepo.Get`) rend `ErrNotFound`. N’utilise pas `Cluster.Worker` pour constater l’absence : il fait échouer le test s’il ne trouve rien.
2. Dans le fichier du handler de `GET /api/workers`, ajoute `DELETE /api/workers/{id}` avec ses refus.
   - `has_sandboxes` : compte les lignes `sandboxes` qui référencent le worker, quel que soit leur statut, et répond `{"error":"has_sandboxes","count":N}` en 409.
   - `has_snapshots` : même compte sur les lignes `snapshots` (tâche 12.6), quel que soit leur état, et répond `{"error":"has_snapshots","count":N}` en 409.
   - Raison du compte des snapshots : le seul exemplaire d’un checkpoint est sur cette machine, et sans ce compte la ligne `worker` disparaît sous des snapshots `ready` dont un `from` échouerait. 12.6 ne met pas de clé étrangère sur `snapshots.worker_id` : ce compte est la seule garde.
   - `still_heartbeating` : refus d’un worker dont l’état n’est pas `inactive`.
   - 403 si `authedByAPIKey(ctx)` est vrai, même garde que `POST /api/workers/tokens`.
   - Un `DELETE` refusé tant que des nettoyages tournent est normal : le job de nettoyage efface `worker_id` même à sa dernière tentative (`cleanup_sandbox_worker.go:62`, `ClearWorker`), donc le refus tombe de lui-même. Un `failed` qui garde son `worker_id` n’a pas été trouvé dans le code, non essayé ici.
3. Dans `cmd/fire2` (créé à l’étape 7), ajoute `fire2 worker drain [--cancel] [--wait] [--timeout 10m] <id>`.
   - Options avant l’identifiant : le paquet `flag` s’arrête au premier argument qui n’est pas une option, comme à l’étape 8.
   - La commande lit `API_HOST` (hôte:port, sans schéma, comme le client de l’étape 8) et `FIRE2_TOKEN`.
   - Avec `--wait` : elle interroge `GET /api/workers` toutes les 2 secondes et imprime `<id>: draining, sandboxes=N` quand N change.
   - Fin de l’attente : elle imprime `<id>: drained` et rend 0 à zéro sandbox ; elle rend 1 si le délai passe.
4. Écris `docs/retirer-un-worker.md` : l’ordre de retrait, la raison de chaque étape et les pièges.
   - Ordre : vidange avec `--wait`, arrêt du service sur la machine, puis `DELETE`.
   - Piège de la réinscription : un worker qui bat encore se réinscrit si sa ligne disparaît.
   - Sandboxes en pause : elles gardent leurs fichiers sur la machine, `--wait` les attend et une reprise est refusée pendant la vidange. Supprime-les ou laisse-les expirer avant de retirer.
   - Snapshots : `drain --wait` ne les compte pas. Supprime-les (`DELETE /api/snapshots/{id}`, étape 12), sinon le retrait répond 409.

### Où regarder

- [`internal/db/migrations/005_sandbox_worker_link.sql:1-5`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/005_sandbox_worker_link.sql#L1-L5) : la clé étrangère de `sandboxes.worker_id` vers `worker(id)`
- [`internal/packages/worker/monitoring.go:254-262`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L254-L262) : sur `NotFound`, le worker se réinscrit au battement suivant
- [`internal/packages/sandbox/repository_postgres.go:232-236`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L232-L236) : seul le passage à `cleanup_pending` vide `worker_id`
- [`internal/packages/worker/heartbeat.go:14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L14) : délai de 15 s au-delà duquel un heartbeat est considéré expiré (`HeartbeatExpired`)
- [`internal/packages/orchestrator/cleanup_sandbox_worker.go:55-66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L55-L66) : `ClearWorker` est appelé même quand le retrait à distance échoue à la dernière tentative

Notions : Vidange (drain).

### La preuve

```bash
go build -o /tmp/fire2-q16 ./cmd/fire2 && echo "build=ok"
fire2() { FIRE2_TOKEN=${FIRE2_TOKEN:-$(cat .sandbox/token-local)} /tmp/fire2-q16 "$@"; }
ID=$(f2 new)
W=$(f2 api GET /api/sandboxes/$ID | sed '/^http=/d' | jq -r .worker_id)
echo "== retrait refusé tant que le worker bat"
f2 api DELETE /api/workers/$W | sed -n 's/^http=/retrait_worker_actif_http=/p'
echo "== vidange avec une sandbox vivante"
fire2 worker drain --wait --timeout 20s "$W"; echo "sandbox_vivante_exit=$?"
echo "== vidange après suppression"
f2 rm $ID >/dev/null
fire2 worker drain --wait --timeout 60s "$W"; echo "apres_rm_exit=$?"
fire2 worker drain --cancel "$W"
echo "== scénario"
go test -tags integration -count=1 -v -run '^TestG2_RemovedWorkerStaysGone$' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Le retrait d’un worker actif est refusé (409), l’attente de vidange échoue avec le code 1 tant qu’une sandbox vit puis rend 0 après sa suppression, et le scénario passe.

Docker doit tourner (scénario `integration`). Un seul worker `active` sur l’orchestrateur d’essai, ou le premier de la liste est celui qui porte ta sandbox. Migration de 16.3 appliquée et API d’essai relancée avec la version de cette tâche (`bash ~/fire2-api-essai.sh`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] retirer un worker qui bat est refusé
- [ ] la vidange attend tant qu’une sandbox vit
- [ ] la vidange se termine après la suppression
- [ ] le scénario de retrait passe
- [ ] la CLI annonce la fin de la vidange

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/worker/monitoring.go` autour du `codes.NotFound`, et la migration `005_sandbox_worker_link.sql`.
2. Notion : retirer un acteur qui boucle encore sur un état partagé le fait revenir ; on arrête d’abord l’acteur.
3. Question : que verrait l’opérateur si `DELETE` réussissait sur un worker actif, 10 secondes plus tard ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi retirer la ligne d’un worker qui bat encore ne le retire pas vraiment, et dans quel ordre retires-tu une machine ?

- sur `NotFound` à son heartbeat, le worker passe `needsRegister` à vrai et se réinscrit : la ligne revient en 5 secondes
- ordre : vidange avec `--wait`, arrêt du service, puis `DELETE` une fois le worker `inactive`
- le `409 has_sandboxes` protège la clé étrangère et évite d’orpheliner des VM

</details>

## 16.5 Mettre à jour un worker sans tuer ses VM

*1 h 15 ; en option ; après 16.2*

Redémarrer un worker qui porte trois sandboxes ne coupe aucune VM, le temps de retour est mesuré, et une page écrit l’ordre de mise à jour de l’API et des workers (utile à la première mise à jour d’un worker chargé).

`KillMode=process` fait déjà survivre les VM à un redémarrage du worker, mais aucune mesure ne le montre sur une vraie machine et aucune page ne dit dans quel ordre mettre à jour l’API et les workers. Sans cette trace, la première mise à jour d’un worker chargé reste un pari.

### Le travail

1. Écris `docs/mise-a-jour.md` avec l’ordre de mise à jour et deux règles de compatibilité.
   - Ordre : migrations de base, API, puis workers un par un.
   - Première règle : « l’API N accepte les workers N et N-1 ». Un worker plus récent que l’API peut envoyer un champ que l’API refuse, et finir en code 78.
   - Seconde règle : « un worker N reprend les shims N-1 tant qu’il en existe ». Appuie-toi sur le commentaire de `binary.yml`.
   - Écris ces deux règles avec les formules exactes « N et N-1 » et « shims N-1 » : la preuve les cherche.
2. Écris dans la même page quand la vidange est nécessaire et quand elle ne l’est pas : un simple redémarrage du worker n’en demande pas, un changement de noyau ou de Firecracker ou un redémarrage de la machine en demandent une.
3. Exécute la preuve sur ton worker d’essai : trois sandboxes, les PID de `firecracker` avant, `systemctl restart fire2-worker`, attente de la nouvelle inscription (`registered_at` change), PID après, trois `exec`.
4. Relève le temps de retour : de la commande de redémarrage à la nouvelle inscription, les deux dans la même fonction mesurée. Note-le dans la page avec la date, la machine et le commit.

### Où regarder

- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:29-34`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L29-L34) : `KillMode=process` : seul le worker est tué à l’arrêt, pas ses VM
- [`ansible/roles/fire2_worker/tasks/binary.yml:21-22`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/binary.yml#L21-L22) : le protocole worker vers shim reste rétrocompatible
- [`cmd/worker/main.go:102-112`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L102-L112) : `Recover` reprend les shims vivants avant le premier heartbeat
- [`test/divergence/scenarios_worker_test.go:18`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/scenarios_worker_test.go#L18) : `TestA1_WorkerCrashesAndComesBack` : le même cas, avec des VM simulées

Notions : Vidange (drain).

### La preuve

```bash
pids() { f2h 'pgrep -x firecracker | sort | tr "\n" " "'; }
reg() { f2 api GET /api/workers | sed '/^http=/d' | jq -r '(if type=="array" then . else .workers end) | map(.registered_at) | max'; }
S=$(for i in 1 2 3; do f2 new; done)
AV=$(pids)
R0=$(reg)
relancer() { f2h 'systemctl restart fire2-worker'; for i in $(seq 120); do [ "$(reg)" != "$R0" ] && return 0; sleep 1; done; return 1; }
echo "== redémarrage du worker avec trois sandboxes"
f2 ms relancer && echo "retour_worker=oui" || echo "retour_worker=non"
AP=$(pids)
r=non; [ -n "$AV" ] && [ "$AV" = "$AP" ] && r=oui
echo "vm_identiques=$r"
echo "== les trois sandboxes répondent encore"
for id in $S; do f2 run $id 'echo vivant'; done
f2 clean >/dev/null
echo "== la page"
l1=$(grep -c 'N et N-1' docs/mise-a-jour.md 2>/dev/null); l2=$(grep -c 'shims N-1' docs/mise-a-jour.md 2>/dev/null)
p=non; [ -s docs/mise-a-jour.md ] && [ "${l1:-0}" -ge 1 ] && [ "${l2:-0}" -ge 1 ] && p=oui
echo "page_mise_a_jour=$p"
```

Les PID de `firecracker` sont les mêmes avant et après, les trois sandboxes répondent `vivant` avec `exit=0`, et le temps de retour s’affiche.

FIRE2_HOTE désigne ton worker d’essai, joint par ssh, avec le service `fire2-worker` et au moins la version de la tâche 16.2 sur l’orchestrateur.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les VM sont les mêmes après le redémarrage
- [ ] les trois sandboxes répondent
- [ ] aucun exec en échec
- [ ] la page de mise à jour porte ses deux règles
- [ ] le worker se réinscrit
- [ ] le worker revient en moins de deux minutes

<details><summary>Trois indices</summary>

1. Où regarder : `fire2-worker.service.j2` (`KillMode`) et `cmd/worker/main.go` (`Recover` avant le client d’événements).
2. Notion : un processus qui supervise des enfants indépendants peut redémarrer sans eux, à condition de les retrouver au retour.
3. Question : que verrait l’orchestrateur si le worker s’inscrivait avant d’avoir repris ses shims ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un redémarrage du worker ne tue-t-il pas les VM, et pourquoi `Recover` passe-t-il avant le premier heartbeat ?

- `KillMode=process` : systemd ne tue que le processus principal, chaque VM tourne sous son propre `fire2-shim`
- `Recover` reprend les shims vivants avant le premier heartbeat : l’inventaire les contient, la liveness ne les échoue pas
- un worker qui s’inscrirait avant `Recover` annoncerait zéro VM, et l’orchestrateur échouerait leurs sandboxes

</details>

## 16.6 Un jeton à usage unique pour rejoindre

*1 h 30 ; après 16.1*

Un opérateur crée un jeton d’enrôlement lié à un nom de worker ; la machine l’échange une seule fois contre le jeton durable de son worker (celui de l’étape 3) ; un jeton expiré, déjà utilisé ou présenté sous un autre nom est refusé.

Aujourd’hui, `RegisterWorker` accepte tout `worker_id` non vide, et l’étape 3 ferme cette porte avec un jeton par worker que tu poses à la main dans `worker.env`. Ajouter une machine veut alors dire copier un secret durable. Un jeton à usage unique et à durée courte remplace cette copie.

### Le travail

1. Test rouge d’abord : `TestEnroll_TokenIsSingleUse`, `TestEnroll_TokenIsBoundToName` et `TestEnroll_APIKeyCannotCreateToken` (un appel authentifié par une clé d’API à `POST /api/workers/tokens` rend 403 et n’écrit aucun jeton) dans `internal/packages/orchestrator/enroll_http_test.go` (tag `integration`) : premier échange accepté, deuxième refusé, autre nom refusé, jeton expiré refusé.
2. Migration `NNN_worker_enrollment.sql` : table `worker_enrollment` (`id`, `name`, `secret_hash`, `expires_at`, `used_at`, `used_from`). Le secret fait 256 bits tirés de `crypto/rand` (comme les sessions, `auth/service.go`) et n’est stocké que haché : SHA-256 suffit à cette entropie.
3. Ajoute `POST /api/workers/tokens` `{"name":"w2","ttl":3600}`, qui rend `{"token":…,"expires_at":…}`.
   - Session seulement : la route rend 403 quand `authedByAPIKey(ctx)` est vrai (le drapeau que `RequireAuth` pose, tâche 3.3 pas 5), comme la création d’une clé. Une clé d’agent piégée ne doit pas enrôler une machine.
   - Nom : il suit `^[a-z0-9-]{1,40}$`.
   - Durée : une heure par défaut, une seconde au minimum (les tests en ont besoin).
   - Nom déjà porté par un worker inscrit : 409, sinon le jeton servirait à prendre sa place.
4. `POST /api/workers/enroll` `{"token":…,"name":…}`, sans identifiant utilisateur : consomme le jeton avec une seule instruction `UPDATE … SET used_at = now() WHERE secret_hash = $1 AND name = $2 AND used_at IS NULL AND expires_at > now() RETURNING …`. Pas de lecture suivie d’une écriture : deux machines qui présentent le même jeton en même temps ne doivent pas passer toutes les deux. Toute cause de refus rend le même 401.
5. Fais répondre `POST /api/workers/enroll` avec `{"worker_id":…,"worker_token":…}`, le jeton durable du worker, puis crée `docs/ajouter-un-worker.md`.
   - Calcul : `controlauth.WorkerToken(cfg.ControlSeeds[0], name)` (tâches 3.5 et 3.7). C’est le jeton de l’étape 3, qui devient son `WORKER_TOKEN`, celui que `cmd/workertoken` imprime et que l’orchestrateur présente à ce worker (3.9) : rien à stocker.
   - Sans graine (`FIRE2_CONTROL_AUTH=off`) : la route rend 503 avant de consommer le jeton, faute de jeton à donner.
   - Journalise le nom et l’adresse source de chaque échange, réussi ou non.
   - Rotation de la graine : change `FIRE2_CONTROL_SEED` de l’orchestrateur en gardant l’ancienne dans `FIRE2_CONTROL_SEED_PREVIOUS`, puis redéploie chaque worker avec son nouveau `WORKER_TOKEN` (celui de `cmd/workertoken`).
   - Pendant la rotation, l’orchestrateur ne présente qu’un seul jeton : les appels vers les workers pas encore redéployés sont refusés. C’est une coupure courte et annoncée, sans liste de jetons côté worker.
   - Retire `FIRE2_CONTROL_SEED_PREVIOUS` seulement quand tous les workers sont passés, sinon leurs heartbeats sont refusés et ils sortent en 78 après 10 minutes.
   - Le code n’a pas de rôle administrateur : toute session d’un utilisateur peut créer un jeton, vider ou retirer un worker, et 3.2 permet plusieurs comptes par code d’invitation. Seules les clés d’API sont écartées.
   - Dans `docs/ajouter-un-worker.md`, écris ces deux faits : ces routes exigent une session, pas une clé, et tout compte de l’instance les ouvre (la tâche 16.15 complète la page).

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:124-137`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124-L137) : `RegisterWorker` : accepte tout `worker_id` non vide au commit lu
- [`internal/packages/auth/service.go:146-152`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L146-L152) : un jeton de 256 bits tiré de `crypto/rand`
- [`internal/packages/orchestrator/auth_http.go:140-148`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L140-L148) : `RequireAuth` : où brancher la création du jeton
- [`internal/packages/worker/repository.go:114-138`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L114-L138) : `Register` : le `ON CONFLICT (id)` qui permet de prendre la place d’un worker

Notions : Jeton à usage unique.

### La preuve

```bash
N=essai-$RANDOM
jeton() { f2 api POST /api/workers/tokens "{\"name\":\"$1\",\"ttl\":$2}" | sed '/^http=/d' | jq -r .token; }
echange() { f2 api POST /api/workers/enroll "{\"token\":\"$1\",\"name\":\"$2\"}" | sed -n 's/^http=//p'; }
T=$(jeton $N 3600)
echo "== premier échange"
echo "premier_echange_http=$(echange $T $N)"
echo "== même jeton, deuxième fois"
echo "second_echange_http=$(echange $T $N)"
echo "== jeton d'un autre nom"
T2=$(jeton $N-a 3600)
echo "autre_nom_http=$(echange $T2 $N-b)"
echo "== jeton expiré"
T3=$(jeton $N-c 1); sleep 2
echo "expire_http=$(echange $T3 $N-c)"
echo "== identité rendue"
T4=$(jeton $N-d 3600)
f2 api POST /api/workers/enroll "{\"token\":\"$T4\",\"name\":\"$N-d\"}" | sed '/^http=/d' | jq -r --arg n "$N-d" '"identite_rendue=\(if .worker_id==$n and ((.worker_token // "")|length)>=32 then "oui" else "non" end)"'
echo "== tests"
go test -tags integration -count=1 -v -run '^(TestEnroll_TokenIsSingleUse|TestEnroll_TokenIsBoundToName|TestEnroll_APIKeyCannotCreateToken)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Le premier échange rend 200 avec le nom et le jeton durable du worker, le second 401, un autre nom 401, un jeton expiré 401, et les tests `TestEnroll_` passent.

Docker doit tourner : les tests portent le tag `integration`. L’API d’essai tourne avec `FIRE2_CONTROL_SEED` (posée en 3.12) et la version de cette tâche, migration appliquée (`make sandbox-migrate`) : sans graine, l’échange rend 503.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le premier échange réussit
- [ ] le même jeton ne sert pas deux fois
- [ ] un jeton lié à un nom refuse un autre nom
- [ ] un jeton expiré est refusé
- [ ] l’échange rend le nom et le jeton durable du worker
- [ ] les tests d’enrôlement passent

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/auth/service.go` (tirage et hachage des jetons de session) et `internal/packages/orchestrator/auth_http.go`.
2. Notion : un jeton à usage unique se consomme dans l’instruction qui le vérifie, pas après.
3. Question : que se passe-t-il si l’échange réussit côté base mais que la réponse se perd en route ? Comment l’opérateur repart-il ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi consommer le jeton avec un seul `UPDATE … WHERE used_at IS NULL` plutôt qu’un `SELECT` puis un `UPDATE` ?

- deux demandes simultanées lisent toutes deux « non utilisé » et passent : le jeton sert deux fois
- dans un `UPDATE` conditionnel, la base arbitre ; la ligne rendue dit qui a gagné
- toutes les causes de refus rendent le même 401, pour ne pas dire à un attaquant si un nom ou un jeton existe

</details>

## 16.7 Une CA interne et un certificat client par worker

*1 h 45 ; en option ; après 16.6*

Le jeton embarque l’empreinte d’une CA interne ; l’échange d’une CSR rend un certificat client de 30 jours au nom que porte le jeton, jamais à celui que la CSR demande ; une table porte l’identité du worker (utile si tes machines ne partagent pas un réseau privé : sans certificat, le jeton durable passe en clair).

Un jeton par worker passé en métadonnée gRPC voyage en clair tant que le canal n’est pas chiffré (`insecure.NewCredentials()` des deux côtés, `worker_pool.go:84` et `event_grpc.go:344`), et un worker compromis le garde jusqu’à une rotation à la main. Un certificat de 30 jours lie l’identité à une clé qui ne quitte jamais la machine.

### Le travail

1. Tests rouges dans `internal/packages/pki/pki_test.go` : `TestCA_IssuedCertIdentifiesWorker` (le nom commun, CN, du certificat est le nom du worker même quand la CSR en demande un autre, la durée est de 30 jours, la chaîne se vérifie avec la CA) et `TestCA_RejectsCSRWithBadSignature` (une CSR dont la signature ne se vérifie pas est refusée).
2. `internal/packages/pki/ca.go` avec `crypto/x509` seulement : au premier démarrage de l’API, crée une CA (courbe elliptique ECDSA P-256) valable 10 ans dans `FIRE2_PKI_DIR` (clé en 0600, jamais dans une sauvegarde de base). `Issue(csr, workerID, 30*24h)` : vérifie la signature de la CSR, CN égal au nom du worker, usage « authentification client », numéro de série aléatoire de 128 bits.
3. Le jeton devient `<sha256 de la CA>.<secret>` (le modèle de K3s) : l’empreinte est en hexadécimal minuscule, 64 caractères, calculée sur le certificat de la CA au format DER (le binaire, pas le texte PEM) : la route de création le compose, et `enroll` ne hache que la partie après le point.
4. `POST /api/workers/enroll` accepte `csr` et rend, en plus de `worker_id` et `worker_token` (tâche 16.6), `{certificate, ca, expires_at}`. Table `worker_identity` (`worker_id`, `cert_serial`, `cert_expires_at`, `revoked_at`) : c’est elle, pas la ligne `worker`, qui porte l’identité, puisque la ligne n’existe qu’après la première inscription. `enroll` l’écrit par `INSERT … ON CONFLICT (worker_id) DO UPDATE` : un nom retiré puis ré-enrôlé remplace le numéro de série et remet `revoked_at` à NULL (tâche 16.13).
5. La clé privée est générée sur la machine et n’en sort jamais. Que le client vérifie la CA contre l’empreinte du jeton avant d’envoyer son secret, c’est la tâche suivante : ici la route ne fait que signer.

### Où regarder

- [`internal/packages/orchestrator/worker_pool.go:83-85`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L83-L85) : le client de l’API vers un worker : `insecure.NewCredentials()`
- [`internal/packages/orchestrator/event_grpc.go:124-137`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124-L137) : `RegisterWorker` : accepte tout `worker_id` non vide au commit lu
- [`internal/packages/auth/service.go:146-152`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L146-L152) : un secret de 256 bits tiré de `crypto/rand`
- [`cmd/devtoken/main.go:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/devtoken/main.go#L1) : le petit outil existant de création de jeton, comme point de comparaison

Notions : Autorité de certification (CA), TLS mutuel (mTLS), Empreinte de certificat, Demande de certificat (CSR).

### La preuve

```bash
N=essai-$RANDOM
D=$(mktemp -d)
echo "== jeton et demande de certificat"
T=$(f2 api POST /api/workers/tokens "{\"name\":\"$N\",\"ttl\":600}" | sed '/^http=/d' | jq -r .token)
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout $D/w.key -subj "/CN=usurpe-$RANDOM" -out $D/w.csr 2>/dev/null
CORPS=$(jq -nc --arg t "$T" --arg n "$N" --rawfile c $D/w.csr '{token:$t,name:$n,csr:$c}')
echo "== échange"
f2 api POST /api/workers/enroll "$CORPS" | sed '/^http=/d' > $D/rep.json
jq -r .certificate $D/rep.json > $D/w.crt
jq -r .ca $D/rep.json > $D/ca.crt
openssl x509 -in $D/w.crt -noout -subject | sed 's/^subject=.*CN *= */sujet_cn=/'
openssl verify -CAfile $D/ca.crt $D/w.crt 2>&1 | sed 's/^.*: /verification_ca=/'
r=non
if openssl x509 -in $D/w.crt -noout -checkend $((29*86400)) >/dev/null && ! openssl x509 -in $D/w.crt -noout -checkend $((31*86400)) >/dev/null; then r=oui; fi
echo "validite_30j=$r"
F=$(openssl x509 -in $D/ca.crt -outform DER | sha256sum | cut -d' ' -f1)
r=non; [ "$F" = "${T%%.*}" ] && r=oui
echo "empreinte_dans_le_jeton=$r"
echo "== même jeton, deuxième fois"
echo "reutilisation_http=$(f2 api POST /api/workers/enroll "$CORPS" | sed -n 's/^http=//p')"
echo "== tests"
go test -count=1 -v -run '^(TestCA_IssuedCertIdentifiesWorker|TestCA_RejectsCSRWithBadSignature)$' ./internal/packages/pki/ 2>&1 | grep -E '^(--- |FAIL)'
rm -rf $D
```

Le certificat porte le nom du jeton et non celui de la CSR, se vérifie avec la CA reçue, vaut 30 jours, la CA a l’empreinte du jeton, le jeton ne sert pas deux fois, et les deux tests passent.

Le serveur d’essai tourne avec la version de cette tâche (c’est elle qui ajoute `csr` à `enroll`), migration appliquée (`make sandbox-migrate`), et `FIRE2_PKI_DIR` posé (la CA se crée au premier démarrage), et `openssl`, `jq` et `sha256sum` sont installés sur ton poste.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le certificat est au nom du jeton, pas à celui de la CSR
- [ ] la chaîne se vérifie avec la CA rendue
- [ ] la validité est de 30 jours
- [ ] le jeton porte l’empreinte de la CA
- [ ] le jeton ne sert pas deux fois
- [ ] les deux tests passent

<details><summary>Trois indices</summary>

1. Où regarder : la documentation de `crypto/x509` (`CreateCertificate`, `CertificateRequest`, `CheckSignature`) et `internal/packages/auth/service.go`.
2. Notion : une autorité de certification signe des identités ; le nom signé doit venir de ce que l’opérateur a autorisé, pas de ce que le demandeur écrit.
3. Question : que se passe-t-il si la clé de la CA est copiée avec une sauvegarde de la base ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le CN du certificat vient-il du jeton et non de la CSR, et pourquoi la clé privée est-elle générée sur la machine ?

- la CSR est écrite par la machine qui présente le jeton : si elle choisissait le nom, un jeton pour `w2` servirait à se faire passer pour `w1`
- le jeton lie un nom à l’opérateur qui l’a créé ; le nom du certificat doit venir de lui
- une clé qui ne quitte jamais la machine ne se vole pas en lisant la réponse de `enroll` ou la base

</details>

## 16.8 Enrôler par HTTPS avec une CA épinglée

*1 h 45 ; en option ; après 16.7*

Le client n’envoie son secret qu’à un serveur qui prouve, par la CA dont l’empreinte est dans le jeton, qu’il est le bon ; l’orchestrateur a un certificat serveur signé par cette CA, et l’échange rend l’adresse du tunnel (utile pour joindre l’orchestrateur par un réseau public).

Un échange en HTTP clair laisse lire le secret, la CSR et le jeton durable de la réponse, et les utiliser avant la machine : le jeton est à usage unique, donc celui qui passe le premier gagne. C’est la situation de la démo : une machine derrière une box, sur un réseau public.

### Le travail

1. Tests rouges dans `internal/packages/pki/pki_test.go` : `TestEnroll_FingerprintMismatchRefused` (le client refuse un serveur dont la CA n’a pas l’empreinte du jeton, avant d’envoyer quoi que ce soit) et `TestCA_IssueServerCertCoversHosts` (certificat d’usage « authentification serveur », noms alternatifs égaux aux hôtes donnés, chaîne vérifiable).
2. `ca.IssueServer(hosts []string, 90*24h)` : le certificat serveur du tunnel et de l’enrôlement, avec pour noms les hôtes de `FIRE2_TUNNEL_ADDR` et `FIRE2_ENROLL_ADDR` (IP ou DNS). L’API le renouvelle à chaque démarrage.
3. `FIRE2_ENROLL_ADDR` et `FIRE2_TUNNEL_ADDR` dans `internal/app/config.go` (vides : désactivés ; la seconde n’est écoutée qu’en 16.10) : avec la première, un second serveur HTTP, en TLS avec ce certificat et la CA dans la chaîne, qui ne monte que `POST /api/workers/enroll`. Les écoutes existantes ne changent pas.
4. Client `pki.Enroll(ctx, url, token, name)` : se connecte avec `InsecureSkipVerify` et sa propre `VerifyPeerCertificate`, qui exige que la chaîne présentée se vérifie jusqu’à une CA dont le SHA-256 est celui du jeton. Seulement alors il envoie le secret et la CSR. Il refuse une URL en `http://` hors boucle locale.
5. `enroll` rend aussi `tunnel_addr`, la valeur de `FIRE2_TUNNEL_ADDR` (la tâche 16.10 l’écoute). Écris la limite dans `docs/ajouter-un-worker.md` (créée à la tâche 16.6) : `fire2 worker join` accepte `http://` seulement pour la boucle locale et le tailnet, et `https://` passe par `pki.Enroll`.

### Où regarder

- [`internal/app/app.go:56-63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L56-L63) : les routes montées : l’enrôlement s’y ajoute sur un second serveur, pas sur celui-ci
- [`internal/app/config.go:34-41`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L34-L41) : la lecture des réglages d’environnement, à étendre
- [`internal/packages/orchestrator/worker_pool.go:83-85`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L83-L85) : le client de l’API vers un worker : `insecure.NewCredentials()`

Notions : Autorité de certification (CA), Empreinte de certificat.

### La preuve

```bash
echo "== l'écoute d'enrôlement répond en TLS"
curl -sk -o /dev/null -w 'enrolement_https_http=%{http_code}\n' -X POST -d '{"token":"x.y","name":"x"}' https://$FIRE2_ENROLL_HOST/api/workers/enroll
echo "== elle ne sert rien d'autre"
curl -sk -o /dev/null -w 'autre_route_http=%{http_code}\n' https://$FIRE2_ENROLL_HOST/api/sandboxes
echo "== tests"
go test -count=1 -v -run '^(TestEnroll_FingerprintMismatchRefused|TestCA_IssueServerCertCoversHosts)$' ./internal/packages/pki/ 2>&1 | grep -E '^(--- |FAIL)'
```

L’écoute d’enrôlement répond 401 à un jeton faux en HTTPS, rend 404 pour toute autre route, et les deux tests passent.

L’orchestrateur d’essai tourne avec `FIRE2_PKI_DIR`, `FIRE2_ENROLL_ADDR` et `FIRE2_TUNNEL_ADDR` posés (redéploie-le si besoin), et tu exportes `FIRE2_ENROLL_HOST=<hôte:port de l'écoute TLS>`, son adresse vue de ton poste. Cette variable désigne l’écoute TLS d’enrôlement, pas l’API.

- [ ] l’écoute d’enrôlement répond en HTTPS et refuse un faux jeton
- [ ] elle ne monte que la route d’enrôlement
- [ ] le refus de CA et le certificat serveur passent
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : la documentation de `crypto/tls` (`Config.VerifyPeerCertificate`, `InsecureSkipVerify`) et la recherche 62 sur l’enrôlement de K3s.
2. Notion : `InsecureSkipVerify` coupe la vérification standard ; `VerifyPeerCertificate` la remplace par la tienne, ici l’empreinte.
3. Question : que doit contenir la chaîne que le serveur présente, pour que le client retrouve la CA sans l’avoir téléchargée avant ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le client accepte-t-il un certificat qu’aucune autorité connue n’a signé, et qu’est-ce qui l’empêche d’envoyer son secret au premier venu ?

- il ne fait confiance qu’à la CA dont l’empreinte est dans le jeton, et il la vérifie pendant la poignée de main, avant d’envoyer
- le jeton arrive par un canal de l’opérateur (un terminal), pas par le réseau où se trouve l’attaquant
- sans cette vérification, un intermédiaire présenterait sa propre CA et lirait le secret et le jeton durable

</details>

## 16.9 Un seul point d’appel vers un worker

*1 h 45 ; en option ; après 16.2*

Les endroits qui calculent l’adresse d’un worker passent par une seule fonction qui choisit entre l’adresse directe et une session ouverte par le worker ; un test fait travailler l’orchestrateur et un worker à travers une session yamux, sans réseau (utile pour un worker derrière un NAT, sans tailnet).

Au commit lu, sept appels à `normalizeWorkerAddress(worker.Address, worker.Port)` construisent la cible, et un worker sans port déclaré est ignoré (adresse vide, `continue`). Un worker derrière un NAT n’a pas d’adresse : tant que le calcul est dispersé, ajouter le tunnel veut dire toucher tous ces fichiers en même temps, avec le banc de divergence comme seul filet.

### Le travail

1. Tests rouges dans `internal/packages/orchestrator/tunnel_registry_test.go` : `TestWorkerClient_ThroughSession` (le vrai `WorkerGRPCServer` sert sur une session yamux ouverte par le worker vers l’orchestrateur, sur une boucle locale ; `GetWorkerInfo` répond) et `TestWorkerClient_NoTunnelIsUnavailable` (pas de session : `codes.Unavailable` vite, sans attendre).
2. Ajoute la dépendance : `go get github.com/hashicorp/yamux`.
   - Une `*yamux.Session` est aussi un `net.Listener` (`Accept`, `Close`, `Addr`) : le worker y sert son gRPC tel quel.
   - Licence MPL-2.0 (Mozilla Public License, page du dépôt, lue le 24/12/2026) : elle ne vise que les fichiers de yamux, pas les tiens, tant que tu ne les modifies pas. L’étape 1 pose Apache-2.0 (lecture de la licence, pas un avis juridique).
   - Autre option : `rancher/remotedialer` (Apache-2.0), plus lourde (websocket).
3. `internal/packages/orchestrator/tunnel_registry.go` : une table `id de worker → session` protégée par un mutex. `Set` remplace la session précédente et la ferme. `Dialer(id)` rend une fonction pour `grpc.WithContextDialer` qui ouvre un flux de la session, ou `ErrNoTunnel`.
4. `WorkerClient` prend désormais le `worker` entier. Pour un worker en `tunnel` : cible `passthrough:///<id>` (`grpc.NewClient` résout par défaut avec `dns`) et le dialer du registre. Pour un worker direct : le comportement actuel. La clé du pool devient id, transport et adresse, pour qu’un worker qui revient avec un autre port soit toujours remplacé.
5. Remplace chaque appel à `normalizeWorkerAddress` par la nouvelle fonction.
   - Liste-les avec `grep -rn normalizeWorkerAddress internal`. Au commit lu il y en a sept : `grpc_client.go` lignes 86 et 113, `create_sandbox_worker.go` lignes 264 et 386, `remove_sandbox.go` ligne 32, `http.go` lignes 386 et 562.
   - Les étapes 3 à 15 ont déplacé ces lignes et ajouté des appels vers le worker (processus, fichiers, pause) : ne te fie pas à la liste du commit lu.
   - Fin : `normalizeWorkerAddress` n’est plus appelée qu’à l’intérieur de la nouvelle fonction. La preuve compte ce qui reste hors tests : 0 ou 1.
6. Migration `NNN_worker_transport.sql` : colonne `transport TEXT NOT NULL DEFAULT 'direct'` (`direct` ou `tunnel`) sur `worker` ; ajoute `connect` à `GET /api/workers`. Rien n’écrit encore `tunnel` : la tâche 16.10 le fait.

### Où regarder

- [`internal/packages/orchestrator/worker_pool.go:56-105`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L56-L105) : `WorkerClient` et le pool : la clé est l’adresse
- [`internal/packages/orchestrator/grpc_client.go:84-90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/grpc_client.go#L84-L90) : adresse vide : le worker est ignoré
- [`internal/packages/orchestrator/grpc_client.go:141-166`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/grpc_client.go#L141-L166) : `normalizeWorkerAddress` : un port à zéro donne une cible vide
- [`internal/packages/orchestrator/create_sandbox_worker.go:386-388`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L386-L388) : le calcul d’adresse dans `buildCandidates`
- [`internal/packages/orchestrator/http.go:386`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L386) : le même calcul dans la liste des sandboxes
- [`internal/packages/worker/grpc_client.go:204-215`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L204-L215) : `ServeGRPC` : écoute sur un `net.Listen` TCP, à rendre interchangeable

Notions : Tunnel sortant, Multiplexage (yamux).

### La preuve

```bash
echo "== worker joint par une session"
go test -timeout 60s -count=1 -v -run 'TestWorkerClient_' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic:)'
echo "== le reste des paquets"
go test -count=1 ./internal/packages/orchestrator/ ./internal/packages/worker/ 2>&1 | tail -n 4
echo "== appels directs restants"
echo "appels_normalize=$(grep -rn 'normalizeWorkerAddress(' internal --include='*.go' | grep -v '_test.go' | grep -vc 'func normalizeWorkerAddress')"
echo "== banc de divergence"
go test -tags integration -count=1 ./test/divergence/ 2>&1 | tail -n 3
```

Les deux tests `TestWorkerClient_` passent, aucun appel direct à `normalizeWorkerAddress` ne reste hors de la nouvelle fonction, les deux paquets et le banc de divergence restent verts.

Docker doit tourner : le banc de divergence porte le tag `integration` et lance un Postgres par scénario.

- [ ] le worker répond à travers une session
- [ ] sans session, l’erreur est immédiate
- [ ] le paquet orchestrateur reste vert, dans les deux appels
- [ ] le paquet worker reste vert
- [ ] le banc de divergence reste vert
- [ ] plus aucun appel direct à `normalizeWorkerAddress`
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `worker_pool.go` (la clé du pool) et `grpc_client.go` (`CreateSandboxOnLeastUsedWorkerWithScheduler`).
2. Notion : un `net.Listener` n’est qu’une source de connexions ; une session multiplexée en est une qui n’a pas de port.
3. Question : que doit rendre le dialer quand la session d’un worker a disparu entre deux appels, pour que gRPC retente sans attendre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi regrouper les calculs d’adresse avant d’écrire le tunnel, et pourquoi `passthrough:///<id>` pour la cible ?

- sans point unique, le tunnel exige de modifier tous ces fichiers à la fois ; avec lui, un seul endroit décide de la route
- `grpc.NewClient` utilise le résolveur `dns` par défaut, qui chercherait le nom du worker ; `passthrough` donne la cible au dialer sans résolution
- la clé du pool doit changer avec le transport et l’adresse, sinon un worker qui revient sur une autre route garde l’ancienne connexion

</details>

## 16.10 L’orchestrateur appelle un worker par sa session

*2 h ; en option ; après 16.8, 16.9*

L’orchestrateur écoute une connexion TLS mutuelle sur un second listener réservé au tunnel, y monte une session yamux par worker, identifie le worker par le CN de son certificat et l’appelle par cette session ; le listener gRPC en clair ne change pas (utile pour un worker derrière un NAT, sans tailnet).

L’API appelle le worker à l’adresse qu’il déclare (`worker_pool.go:83`) : une machine derrière un NAT, sans Tailscale, ne peut pas être appelée. K3s et Nomad font l’inverse, le client ouvre la connexion et le serveur la réutilise. La tâche 16.9 a rendu ce changement local.

**Avant de commencer, parie.** Un `exec` qui imprime 1 Mio passe par un flux yamux dont la fenêtre par défaut est de 256 Kio (`MaxStreamWindowSize`). Se bloque-t-il, ou ralentit-il seulement ? Écris ta réponse, puis vérifie avec l’`exec` de 1 Mio de `TestG3`.

### Le travail

1. Écris les scénarios rouges : `TestG3_WorkerBehindNATServesThroughTunnel`, puis `TestTunnel_CertNameMustMatchWorkerID`.
   - Ajoute `WithTunnel()` aux options de `SimWorker` (`test/divergence/simworker.go`) : le worker simulé n’ouvre aucun port TCP, il se connecte avec un certificat de test et sert dans la session.
   - G3 : création, `exec`, `exec` qui imprime 1 Mio, suppression par l’API ; le test journalise une seule ligne `G3: ports_ouverts_cote_worker=<N> sandbox=ok exec=ok exec_1mio_ms=<ms> delete=ok`.
   - Chiffres honnêtes : `N` compte les appels à `net.Listen` du worker simulé (jamais écrit en dur), et chaque `ok` n’est écrit que si l’étape a réussi.
   - `exec_1mio_ms` mesure l’`exec` qui imprime 1 Mio, dont la sortie est comptée octet pour octet.
   - `TestTunnel_CertNameMustMatchWorkerID` dans `internal/packages/orchestrator/tunnel_test.go` (tag `integration`) : un certificat au nom `a` qui appelle `RegisterWorker`, `ReportWorkerHeartbeat` et `IngestSandboxEvent` avec `worker_id=b` reçoit `PermissionDenied`.
2. Côté orchestrateur, ajoute un `tls.Listen` sur `FIRE2_TUNNEL_ADDR` (champ de `internal/app/config.go` créé en 16.8 ; vide : tunnel désactivé).
   - TLS : certificat serveur de la tâche 16.8, `ClientAuth: tls.RequireAndVerifyClientCert` contre la CA.
   - Chaque connexion : `yamux.Server`, identité = CN du certificat, puis `tunnels.Set(CN, session)`.
   - C’est un second listener : celui de gRPC reste en clair pour Tailscale et garde la garde de la tâche 3.1.
   - Le tunnel s’écoute sur une adresse publique, avec TLS mutuel obligatoire : écris cette exception à `FIRE2_ALLOW_PUBLIC_GRPC_BIND` dans `docs/ARCHITECTURE.md`.
3. Un `grpc.Server` par session, qui sert `OrchestratorService` (`app.NewEventServer`) avec un intercepteur fabriqué avec l’identité lue dans le certificat de la connexion : dans la session il n’y a plus de TLS par appel, donc l’identité vient de la connexion qui l’a ouverte. L’intercepteur compare le CN au `worker_id` des trois appels et rend `PermissionDenied` sinon.
4. À l’inscription par une session, écris `transport = tunnel` ; la liste montre `connect:"tunnel"`. Une nouvelle session du même worker remplace l’ancienne et la ferme : un worker redémarré se reconnecte avant que l’ancienne session ait expiré.
5. Garde `EnableKeepAlive` de yamux et règle l’intervalle à 10 secondes (défaut de yamux : 30 s, lu dans `mux.go` du dépôt) : une session d’un worker au repos doit se détecter morte. Valeur non mesurée contre un vrai NAT, non vérifiable ici.

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:327-357`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L327-L357) : `ServeEventGRPC` et `NewEventClient` : le service que le worker appelle, à servir aussi sur une session
- [`internal/app/orchestrator.go:79-87`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L79-L87) : `NewEventServer` : le service que le worker appelle
- [`test/divergence/simworker.go:128`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/simworker.go#L128) : le serveur gRPC d’un `SimWorker`, à servir sur une session
- [`internal/packages/orchestrator/worker_pool.go:56-105`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L56-L105) : `WorkerClient` et le pool : le point d’appel de la tâche 16.9

Notions : Tunnel sortant, Multiplexage (yamux), TLS mutuel (mTLS).

### La preuve

```bash
echo "== scénarios du tunnel"
go test -tags integration -count=1 -v -run '^(TestG3_WorkerBehindNATServesThroughTunnel|TestTunnel_CertNameMustMatchWorkerID)$' ./test/divergence/ ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL)|G3:'
```

Les deux tests passent, le worker simulé n’a aucun port ouvert, l’`exec` répond par le tunnel, et un certificat ne peut parler que sous son nom.

Docker doit tourner : les tests portent le tag `integration`.

- [ ] le worker n’ouvre aucun port
- [ ] l’exec répond par le tunnel
- [ ] la création passe par le tunnel
- [ ] l’exec de 1 Mio passe
- [ ] la suppression par l’API passe
- [ ] les deux tests passent
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : la page de `yamux` sur `Config` et `Session`, et la recherche 62 §2.1 et §2.2 (K3s `pkg/agent/tunnel/tunnel.go`, Nomad `nomad/client_rpc.go`).
2. Notion : un multiplexeur fait passer plusieurs flux sur une seule connexion ; chaque bout peut en ouvrir, c’est ce qui permet d’appeler le worker par la connexion qu’il a ouverte.
3. Question : quels appels partent du worker vers l’orchestrateur, lesquels font le chemin inverse, et sur quel bout faut-il appeler `Accept` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Dans une session où le worker a ouvert la connexion, comment l’orchestrateur sait-il quel worker parle, et que se passe-t-il quand le worker se reconnecte alors que l’ancienne session vit encore ?

- l’identité vient du certificat de la connexion TLS qui a ouvert la session, pas d’un champ du message
- la nouvelle session remplace l’ancienne dans le registre et la ferme, pour que les appels aillent au processus vivant
- sans cela, des appels partiraient vers une session morte jusqu’à l’expiration du keepalive

</details>

## 16.11 Le worker ouvre la connexion et la rétablit

*1 h 45 ; en option ; après 16.10*

Le vrai worker ouvre sa connexion TLS mutuelle vers l’orchestrateur, y sert son gRPC, y envoie heartbeats et événements, et la rétablit seul après une coupure (utile pour un worker derrière un NAT, sans tailnet).

Tant que le worker ouvre un `net.Listen` (`worker/grpc_client.go:204`), une machine derrière un NAT reste injoignable : le scheduler la voit, l’API ne peut pas l’appeler. Et une connexion sortante qui tombe sans reprise automatique laisserait le worker muet jusqu’à `SANDBOX_WORKER_LOST_TIMEOUT`.

### Le travail

1. Scénario rouge d’abord : `TestG4_TunnelReconnectsAfterCut` dans `test/divergence`. `Partition(true)` d’un `SimWorker` en tunnel ferme sa session et refuse les reconnexions ; `Partition(false)` 3 secondes plus tard les autorise. La sandbox reste `running` (même logique que A6), le worker revient, et le test imprime `G4: coupure_ms=… reconnexion_apres_ms=… sandbox_running=oui|non`.
2. Worker : si `FIRE2_ORCHESTRATOR_TUNNEL` est posé, pas de `net.Listen`, et `ORCHESTRATOR_GRPC_ADDR` n’est pas lu. Le certificat, la clé et la CA se lisent dans `FIRE2_IDENTITY_DIR` ; `WORKER_ID` doit égaler le CN du certificat, sinon la tâche 16.10 refuse tout en `PermissionDenied`. `WORKER_TOKEN` reste obligatoire (tâche 3.8).
3. `ServeGRPC` (`worker/grpc_client.go:204`) prend aujourd’hui une adresse et fait `net.Listen` lui-même, puis lit le port lié (`SetListenPort`, avec un cast vers `*net.TCPAddr` qui échouerait sur une session). Fais-lui prendre un `net.Listener`, sans `SetListenPort` en mode tunnel : une boucle de connexion avec attente croissante (1 s doublée jusqu’à 30 s) ouvre `yamux.Client` et sert dedans, sans port. Le heartbeat ne porte ni adresse ni port.
4. `NewEventClient` (`event_grpc.go:343`) reçoit une variante dont le dialer ouvre un flux dans la session courante : heartbeats et événements remontent par la même connexion. Une session perdue fait redialer à la prochaine tentative, sans attendre un délai de gRPC.
5. Vérifie dans `cmd/worker/main.go` que `Recover` passe toujours avant la première connexion : la reconnexion ne doit pas annoncer zéro VM.
6. Apprends à `fire2 worker join` (tâche 16.15) le mode tunnel.
   - Avec une URL en `https://`, `join` appelle `pki.Enroll` (tâche 16.8) au lieu de l’échange en clair.
   - Il écrit `FIRE2_ORCHESTRATOR_TUNNEL=<tunnel_addr rendu>` et `FIRE2_IDENTITY_DIR` dans `worker.env`, et laisse `ORCHESTRATOR_GRPC_ADDR` de côté.
   - Sans 16.15, écris à la main trois lignes de `worker.env` : `FIRE2_ORCHESTRATOR_TUNNEL`, `FIRE2_IDENTITY_DIR` et `WORKER_TOKEN`, avec `WORKER_ID` égal au CN du certificat. `join` les écrira plus tard.

### Où regarder

- [`internal/packages/worker/grpc_client.go:204-245`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L204-L245) : `ServeGRPC` : `net.Listen` puis heartbeat dans la même fonction
- [`internal/packages/orchestrator/event_grpc.go:327-357`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L327-L357) : `NewEventClient` : le client d’événements à rendre indépendant du TCP
- [`cmd/worker/main.go:114-131`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L114-L131) : le client d’événements puis `ServeGRPC` au démarrage
- [`test/divergence/scenarios_worker_test.go:185`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/scenarios_worker_test.go#L185) : A6 : l’orchestrateur injoignable ne tue rien, le modèle de la coupure

Notions : Tunnel sortant, NAT (traduction d’adresses).

### La preuve

```bash
echo "== reconnexion après coupure"
go test -tags integration -count=1 -v -run '^TestG4_TunnelReconnectsAfterCut$' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL)|G4:'
```

Le scénario passe, la sandbox reste `running` pendant la coupure et la reconnexion se mesure en millisecondes.

Docker doit tourner : le scénario porte le tag `integration`.

- [ ] le tunnel se rétablit après la coupure
- [ ] la sandbox reste vivante pendant la coupure
- [ ] le scénario passe
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/worker/grpc_client.go` (`ServeGRPC`) et `internal/packages/worker/heartbeat.go` (l’attente croissante existante).
2. Notion : un client qui redial sans attente croissante transforme une panne en avalanche.
3. Question : que voit l’orchestrateur pendant les 3 secondes de coupure, et à quel moment ses sandboxes risquent-elles d’être échouées ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la boucle de reconnexion attend-elle de plus en plus longtemps, et que doit faire le worker de ses VM pendant la coupure ?

- un orchestrateur qui redémarre reçoit tous ses workers au même instant : une attente fixe de 1 s ferait une avalanche
- les VM ne dépendent pas de la connexion : elles tournent sous leur shim, et la sandbox reste `running` côté orchestrateur tant que `SANDBOX_WORKER_LOST_TIMEOUT` n’est pas atteint
- à la reconnexion, le premier heartbeat porte l’inventaire complet, qui réconcilie ce que l’orchestrateur croit

</details>

## 16.12 Renouveler un certificat à mi-vie

*1 h 30 ; en option ; après 16.11*

Le worker renouvelle son certificat à mi-vie sur la connexion déjà authentifiée, sans nouveau jeton, et recharge ses fichiers sans couper le tunnel (utile si tu utilises des certificats : sans renouvellement, tous les workers enrôlés le même jour sont coupés ensemble).

Un certificat de 30 jours sans renouvellement coupe tous les workers enrôlés le même jour, et le seul remède serait un nouveau jeton par machine.

### Le travail

1. Tests rouges. `TestRenew_AtHalfLife` (`internal/packages/pki`) : `ShouldRenew(cert, now)` est faux avant la moitié de la vie du certificat et vrai après. `TestG5_WorkerRenewsItsCertificate` (divergence, certificats de test à vie courte) : le worker simulé en tunnel reçoit un certificat de numéro de série différent et la sandbox reste servie ; le test imprime `G5: serie_change=oui|non tunnel_ouvert=oui|non`.
2. Ajoute un appel `RenewIdentity` à `OrchestratorService` dans `proto/orchestrator/v1/orchestrator.proto` (une CSR dedans, un certificat dehors) et régénère avec `make proto`. L’identité vient de la session, pas du message : l’orchestrateur signe au nom du CN de la connexion, et met à jour `cert_serial` et `cert_expires_at` dans `worker_identity`.
3. Le worker appelle `RenewIdentity` à la moitié de la vie de son certificat, écrit les nouveaux fichiers dans `FIRE2_IDENTITY_DIR` (clé en 0600, écriture atomique par renommage) et les recharge pour sa prochaine connexion. La session ouverte n’est pas coupée.

### Où regarder

- [`proto/orchestrator/v1/orchestrator.proto:10-14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L10-L14) : le service gRPC auquel ajouter `RenewIdentity`
- [`Makefile:35-41`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L35-L41) : la cible `proto` qui régénère le code

Notions : TLS mutuel (mTLS).

### La preuve

```bash
echo "== renouvellement"
go test -count=1 -v -run '^TestRenew_AtHalfLife$' ./internal/packages/pki/ 2>&1 | grep -E '^(--- |ok|FAIL)'
go test -tags integration -count=1 -v -run '^TestG5_WorkerRenewsItsCertificate$' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL)|G5:'
```

Les deux tests passent, le numéro de série change et le tunnel reste ouvert.

Docker doit tourner : le scénario porte le tag `integration`.

- [ ] le certificat change et le tunnel reste ouvert
- [ ] les deux tests passent
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `proto/orchestrator/v1/orchestrator.proto` et la cible `proto` du `Makefile`.
2. Notion : renouveler avec l’ancienne identité évite de redistribuer un secret.
3. Question : que se passe-t-il si le worker est coupé au moment où il écrit ses nouveaux fichiers ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le renouvellement se fait-il sur la session déjà authentifiée, et pourquoi à mi-vie plutôt que la veille de l’expiration ?

- la session prouve déjà l’identité : le renouvellement n’a besoin ni de jeton ni de secret partagé
- à mi-vie, un échec laisse des semaines pour réessayer ; la veille, un échec coupe le worker
- l’orchestrateur signe au nom du CN de la connexion, jamais à celui que la CSR demande

</details>

## 16.13 Révoquer une identité

*1 h 30 ; en option ; après 16.11*

Une révocation coupe le tunnel du worker dans la minute et refuse son prochain heartbeat pour de bon, sur le tunnel comme sur le listener gRPC normal (utile quand une machine disparaît ou est volée).

Sans révocation, une machine volée garde l’accès. Et un rejet à la poignée de main TLS arrive côté worker comme `Unavailable`, que `refusedForGood` ne classe pas pour de bon : le worker reboucle au lieu de s’arrêter. Le jeton durable de la tâche 16.6 est dérivé d’une graine (tâche 3.5) : il ne se révoque pas seul : l’intercepteur doit consulter la table d’identité.

### Le travail

1. Tests rouges. `TestRevoke_UnknownWorkerIs404` (`orchestrator`, tag `integration`), avec un sous-test `api_key` : une clé d’API reçoit 403 sur la route. `TestG6_RevokedWorkerIsDisconnectedAndRefused` (divergence), qui journalise `G6: tunnel_coupe_en_ms=<ms> heartbeat=<code gRPC> jeton_durable=<code gRPC>` (les codes tels que `status.Code(err).String()` les rend) : après révocation, la session se ferme, le heartbeat suivant donne `PermissionDenied`, et le même `worker_id` qui se présente avec son jeton durable sur le listener gRPC normal est refusé aussi.
2. Ajoute `POST /api/workers/{id}/revoke` : il pose `revoked_at` sur la ligne `worker_identity` et ferme la session du registre.
   - Réponses : 204 et idempotent ; 404 pour un nom sans identité ; 403 si `authedByAPIKey(ctx)` est vrai (tâche 3.3 pas 5).
   - `worker_identity` est une liste d’autorisation : pas de liste de certificats révoqués, ou CRL, à cette échelle.
   - La ligne `worker` reste. Le même nom ne s’enrôle de nouveau qu’après son retrait (`DELETE`, tâche 16.4 en option, worker `inactive`, sans sandbox ni snapshot), sinon la création du jeton rend 409 (tâche 16.6). Sous un nom neuf, rien à retirer.
   - Au ré-enrôlement, la ligne `worker_identity` est remplacée et `revoked_at` repart à NULL (tâche 16.7).
   - Ajoute à `TestG6_RevokedWorkerIsDisconnectedAndRefused` le cas suivant : révoquer, retirer la ligne `worker` par le dépôt, ré-enrôler le même nom, se reconnecter.
3. À la connexion et à chaque heartbeat, compare le numéro de série du certificat à `cert_serial` et à `revoked_at`, et ferme la session d’un certificat expiré : une connexion ouverte pendant des semaines survit sinon à son certificat, puisque la vérification n’a lieu qu’à la poignée de main.
4. Les intercepteurs de la tâche 3.6 refusent aussi un `worker_id` révoqué, quel que soit le chemin : donne à `OrchestratorServerOptions` une fonction `isRevoked(workerID) bool` lue dans `worker_identity`.
5. Accepte la poignée de main d’un certificat révoqué mais valide, et refuse à l’application avec `PermissionDenied` : le worker applique alors le mécanisme existant (attente croissante, sortie 78 après 10 minutes, `RestartPreventExitStatus=78`) et reste arrêté. Un refus au niveau TLS ne lui donnerait pas ce code. Écris dans `docs/ARCHITECTURE.md` la limite : un worker sans ligne `worker_identity` (Tailscale, jeton de l’étape 3) ne se révoque qu’en changeant la graine.

### Où regarder

- [`internal/packages/worker/heartbeat.go:105-119`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L105-L119) : `refusedForGood` : `Unavailable` n’y figure pas, `PermissionDenied` oui
- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:27`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L27) : `RestartPreventExitStatus=78` : ce qui garde un worker révoqué arrêté

Notions : Révocation, TLS mutuel (mTLS).

### La preuve

```bash
N=essai-$RANDOM
D=$(mktemp -d)
T=$(f2 api POST /api/workers/tokens "{\"name\":\"$N\",\"ttl\":600}" | sed '/^http=/d' | jq -r .token)
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout $D/w.key -subj "/CN=$N" -out $D/w.csr 2>/dev/null
f2 api POST /api/workers/enroll "$(jq -nc --arg t "$T" --arg n "$N" --rawfile c $D/w.csr '{token:$t,name:$n,csr:$c}')" >/dev/null
echo "== révocation d'une identité enrôlée"
echo "revocation_http=$(f2 api POST /api/workers/$N/revoke | sed -n 's/^http=//p')"
echo "revocation_repetee_http=$(f2 api POST /api/workers/$N/revoke | sed -n 's/^http=//p')"
echo "inconnu_http=$(f2 api POST /api/workers/inconnu-$RANDOM/revoke | sed -n 's/^http=//p')"
rm -rf $D
echo "== scénarios"
go test -tags integration -count=1 -v -run '^(TestG6_RevokedWorkerIsDisconnectedAndRefused|TestRevoke_UnknownWorkerIs404)$' ./test/divergence/ ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL)|G6:'
```

La révocation rend 204 deux fois, un nom inconnu 404, le tunnel du worker révoqué se coupe en moins d’une minute avec un `PermissionDenied`, y compris par le jeton durable, et les deux tests passent.

Docker doit tourner : les tests portent le tag `integration`. `openssl` et `jq` sont installés sur ton poste. L’API d’essai tourne avec la version de cette tâche, migration appliquée, et `FIRE2_PKI_DIR` posé (comme en 16.7).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la révocation réussit
- [ ] répéter la révocation ne change rien
- [ ] un nom sans identité rend 404
- [ ] le tunnel se coupe vite, le heartbeat et le jeton durable sont refusés
- [ ] les deux tests passent

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/worker/heartbeat.go` (`refusedForGood`) et la section « Modèle de menace de l’enrôlement » de la recherche 62, tableau des menaces.
2. Notion : une révocation par liste d’autorisation se vérifie à chaque usage ; une liste de révocation de certificats (CRL) demande un fichier distribué.
3. Question : que devient une sandbox du worker révoqué pendant les 10 minutes avant la sortie 78 ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi accepter la poignée de main d’un certificat révoqué pour le refuser ensuite dans l’application, et pourquoi vérifier l’expiration à chaque heartbeat ?

- un rejet TLS revient au worker comme `Unavailable`, qui n’est pas « pour de bon » : il réessaierait sans fin au lieu de s’arrêter
- `PermissionDenied` déclenche le mécanisme existant : attente croissante, sortie 78, service qui reste arrêté
- la vérification d’un certificat a lieu à la poignée de main : une connexion ouverte plus longtemps que le certificat n’est plus contrôlée

</details>

## 16.14 Placer une sandbox sur le worker nommé

*1 h 15 ; après 16.1*

`POST /api/sandboxes` accepte un champ `worker` : la sandbox est placée sur cette machine, sans repli ailleurs ; un nom inconnu rend 404, un worker `inactive` ou `draining` rend 409 (utile pour tester sur la machine qu’on vient d’ajouter).

Le placement est tiré au hasard (`ChooseLeastUsedWorker`, `scheduler.go:49`) : rien ne garantit qu’une sandbox de test tombe sur la machine qu’on vient d’ajouter, donc qu’un test réussi prouve quelque chose sur elle.

### Le travail

1. Écris d’abord `TestCreateSandbox_WorkerField` dans `internal/app/app_integration_test.go` (tag `integration`, avec les assistants du fichier) : deux workers actifs, `w1` moins chargé ; une création avec `"worker":"w2"` finit sur `w2` ; un nom inconnu rend 404 ; un worker `inactive` rend 409, un `draining` aussi (statut de la tâche en option 16.3 : sans elle, rien à tester) ; sans le champ, rien ne change. Le test est rouge.
2. Ajoute le champ `worker` à la création : refus dans `createSandbox` (`http.go:101`), colonne en base, filtre dans `stepAssign`.
   - Ajoute `Worker string` (`json:"worker"`) à `createSandboxRequest` (`http.go:62`). Dans `createSandbox`, d’après la liste des workers déjà lue : 404 pour un nom inconnu, 409 pour un worker `inactive` ou `draining`.
   - Raison du 409 : sinon `stepAssign` ne garde que ce worker, `ChooseLeastUsedWorker` le refuse et la requête finit en 502 après les réessais.
   - Le job River ne lit que la ligne de la base : migration `NNN_sandbox_requested_worker.sql` (colonne `requested_worker TEXT NULL`, sans clé étrangère), écrite par l’`INSERT` (`repository_postgres.go:81`).
   - Dans `stepAssign` (`create_sandbox_worker.go:191`), quand la colonne est posée, ne garde que ce candidat avant `ChooseLeastUsedWorker`. S’il est plein, la sandbox échoue sans réessai, comme pour `ErrClusterFull`.
   - Pas de repli sur une autre machine : le champ demande une machine, pas une préférence.

### Où regarder

- [`internal/packages/orchestrator/http.go:62-70`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62-L70) : `createSandboxRequest` : où le champ `worker` s’ajoute
- [`internal/packages/orchestrator/create_sandbox_worker.go:191-231`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L191-L231) : `stepAssign` : où le worker est choisi, et ce qui arrive quand il est plein

### La preuve

```bash
echo "== test"
go test -tags integration -count=1 -v -run '^TestCreateSandbox_WorkerField$' ./internal/app/ 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== sur le worker de l'orchestrateur d'essai"
W=$(f2 api GET /api/workers | sed '/^http=/d' | jq -r '(if type=="array" then . else .workers end)[] | select(.status=="active") | .id' | head -n1)
ID=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"worker\":\"$W\"}")
SUR=$(f2 api GET /api/sandboxes/$ID | sed '/^http=/d' | jq -r .worker_id)
r=non; [ -n "$W" ] && [ "$SUR" = "$W" ] && r=oui
inconnu=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":600,"worker":"inconnu-sans-machine"}' | sed -n 's/^http=//p')
echo "worker_vise=$r inconnu_http=$inconnu"
f2 clean >/dev/null
```

Le test passe, la sandbox créée avec `worker` est sur ce worker, et un nom inconnu rend 404.

Docker doit tourner : le test porte le tag `integration`. L’orchestrateur d’essai a au moins un worker `active`. Migration appliquée (`make sandbox-migrate`) et API d’essai relancée avec la version de cette tâche (`bash ~/fire2-api-essai.sh`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le champ `worker` passe son test
- [ ] la sandbox demandée par son nom est sur ce worker, un nom inconnu rend 404
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `http.go:62` pour la requête de création et `create_sandbox_worker.go:191` pour l’endroit où le worker est choisi.
2. Question : où faut-il enregistrer le choix du worker pour que le job River, qui ne lit que la ligne de la base, le retrouve après un redémarrage ?
3. Notion : un refus net est une information ; un repli silencieux la cache.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le champ `worker` n’a-t-il pas de repli sur une autre machine quand elle est pleine ?

- un champ qui dit « cette machine » et retombe ailleurs ferait croire à un test réussi sur la mauvaise machine : un refus net vaut mieux
- le choix est écrit dans la base, parce que le job River ne lit que la ligne de la sandbox et doit le retrouver après un redémarrage

</details>

## 16.15 Rejoindre en une commande, viser la machine

*1 h 45 ; démo de l’étape ; après 16.1, 16.6, 16.14*

`fire2 worker join <url> <jeton>` échange le jeton à usage unique contre l’identité du worker, écrit sa configuration et démarre le service ; la machine apparaît `active`, et une sandbox créée avec le champ `worker` (tâche 16.14) y tourne et répond.

Chaque pièce marche seule, mais une machine neuve demande une dizaine de gestes à la main (`worker.env`, jeton, adresse de l’orchestrateur, service). La réponse de l’enrôlement contient aussi le jeton durable du worker, qu’un `http://` sur un réseau public laisse lire.

**La démo.** Une machine de ton réseau privé rejoint l’orchestrateur avec une seule commande et un jeton à usage unique, apparaît `active`, refuse qu’on rejoue le même jeton, héberge la sandbox créée avec son nom dans `worker` (tâche 16.14), et ne laisse aucun résidu une fois la sandbox supprimée.

### Le travail

1. Écris d’abord `TestCheckEnrollURL` dans `cmd/fire2/worker_join_test.go` (`cmd/fire2` vient de l’étape 7). Refusés : `http://203.0.113.7:8081`, `http://192.168.1.5:8081`, `http://100.128.0.1:8081`, `http://example.com`. Acceptés : `http://127.0.0.1:8081`, `http://[::1]:8081`, `http://100.64.0.1:8081`, `http://100.127.255.254:8081`, `https://example.com`. Un `http://` n’est accepté que pour une adresse IP littérale de la boucle locale ou de 100.64.0.0/10 (`netip.ParseAddr`, `Prefix.Contains`) : un nom d’hôte ne se juge pas sans le résoudre. Le refus imprime une ligne `FIX:` qui contient `https://` en minuscules.
2. Ajoute `orchestrator_grpc_addr` à la réponse de `POST /api/workers/enroll` (tâche 16.6).
   - Valeur : `<hôte>:<port>` tiré de `OrchestratorGRPCBindHost` et `OrchestratorGRPCPort` (`config.go`).
   - Hôte vide ou boucle locale (`127.0.0.1`, `::1`, `localhost`) : le champ reste absent et `join` s’arrête avec une ligne `FIX:` qui demande `--grpc`. Une boucle locale n’existe pas sur l’autre machine.
   - Cause : `fire2 install` sans option (tâche 11.9) lie le gRPC de l’orchestrateur à `127.0.0.1`.
   - Test : ajoute le champ à la vérification de `TestEnroll_TokenIsSingleUse`, avec un cas où l’hôte vaut `127.0.0.1`.
3. Dans `cmd/fire2`, ajoute `fire2 worker join [--name <nom>] [--grpc <hôte:port>] [--address <ip>] <url> <jeton>`, avec les options avant l’URL et le jeton, comme `drain` en 16.4.
   - D’abord, contrôle l’URL avant tout accès au réseau ou au disque.
   - Ensuite, lance les contrôles de `fire2 doctor` : arrêt au premier `FAIL` (le doctor rend 1) ; les `WARN` sont recopiés avec leur ligne `FIX:` sans arrêter, comme `install` (tâche 11.6).
   - Appelle `POST /api/workers/enroll`, puis remplace dans `/opt/fire2/worker.env` les lignes `WORKER_ID`, `WORKER_TOKEN`, `ORCHESTRATOR_GRPC_ADDR` et `WORKER_PORT=7002`, sans en doubler une.
   - Mode tunnel, si 16.11 est faite : une URL en `https://` passe par `pki.Enroll` (16.8), et `join` écrit les lignes du tunnel (16.11 pas 6) au lieu de `ORCHESTRATOR_GRPC_ADDR`.
   - Ajoute `WORKER_ADVERTISED_HOST` si `--address` est donné. Sans lui, le worker prend l’IP Tailscale au démarrage (`cmd/worker/main.go:51-58`) : l’unité posée par `fire2 install` (tâche 11.6) attend `tailscaled.service`, celle d’Ansible ne l’attend pas et reste inchangée ici.
   - Enfin, démarre `fire2-worker` (`systemctl enable --now`), posé arrêté par `fire2 install --role worker --no-start` (étape 11, voir `avant`).
   - Relance : avec le même jeton non consommé, ou un jeton pour un nom neuf, la commande remplace les mêmes lignes et les VM survivent au redémarrage du service. Un nom déjà inscrit n’a plus de jeton possible tant que sa ligne existe (16.6 ; la retirer est 16.4).
   - Non vérifié ici : `fire2 doctor` et `fire2 install` n’existent pas au commit lu.
4. Complète `docs/ajouter-un-worker.md` (créé à la tâche 16.6), puis lance la démonstration.
   - Les trois gestes de l’opérateur : jeton, `join`, création avec `"worker"`.
   - Ports à joindre : l’API pour `join`, `7001` de l’orchestrateur et `7002` de la machine pour gRPC.
   - Première machine : `fire2 install` sans option a lié le gRPC à `127.0.0.1`. Mets l’IP tailnet dans `ORCHESTRATOR_GRPC_BIND_HOST` de `/etc/fire2/fire2.env`, relance l’API, puis mets `ORCHESTRATOR_GRPC_ADDR=<IP tailnet>:7001` dans le `worker.env` du premier worker et redémarre-le.
   - Limite : gRPC reste sans TLS, donc réseau privé seulement, d’où le refus du `http://` public.
   - Retrait, en une phrase : retirer une machine veut dire arrêter son service. La vidange et le retrait propres sont les tâches en option 16.3 et 16.4, le tunnel et les certificats les tâches 16.7 à 16.13.
   - Démonstration : l’inventaire `avant` se prend une fois la machine jointe, pour que ce que le worker crée à son démarrage ne compte pas comme résidu.

### Où regarder

- [`ansible/group_vars/workers.yml:5`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/workers.yml#L5) : l’adresse de l’orchestrateur écrite en dur dans la configuration Ansible
- [`ansible/group_vars/all.yml:27`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/all.yml#L27) : une seconde adresse en dur
- [`cmd/worker/main.go:34-66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L34-L66) : `ORCHESTRATOR_GRPC_ADDR`, `WORKER_ID` et l’adresse annoncée (IP Tailscale par défaut) : ce que `join` fixe
- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:17-34`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L17-L34) : l’unité systemd que `join` redémarre : redémarrage, code 78, `KillMode`

Notions : Jeton à usage unique, NAT (traduction d’adresses).

### La preuve

```bash
go build -o /tmp/fire2-q16-src ./cmd/fire2 && GOOS=linux GOARCH=amd64 go build -o /tmp/fire2-q16-linux ./cmd/fire2 && echo "build=ok"
echo "== l'adresse en clair hors réseau privé est refusée"
out=$(/tmp/fire2-q16-src worker join --name essai http://203.0.113.7:8081 jeton-bidon 2>&1); code=$?
echo "$out" | head -n 2
echo "refus_http_public=$([ $code -ne 0 ] && grep -q 'https' <<<"$out" && echo oui || echo non)"
echo "== tests"
go test -count=1 -v -run '^TestCheckEnrollURL$' ./cmd/fire2 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== une commande pour rejoindre"
h2() { FIRE2_HOTE=$FIRE2_HOTE_2 f2h "$@"; }
h2 'cat > /tmp/fire2-q16 && chmod +x /tmp/fire2-q16' < /tmp/fire2-q16-linux
N=join-$RANDOM
lister() { f2 api GET /api/workers | sed '/^http=/d' | jq -r '(if type=="array" then . else .workers end)[]'; }
etat() { lister | jq -r --arg n "$N" 'select(.id==$n) | .status'; }
T=$(f2 api POST /api/workers/tokens "{\"name\":\"$N\",\"ttl\":600}" | sed '/^http=/d' | jq -r .token)
joindre() {
  h2 "/tmp/fire2-q16 worker join --name $N http://$FIRE2_API_VU_DU_WORKER $T" </dev/null >/dev/null
  for i in $(seq 40); do [ "$(etat)" = active ] && break; sleep 2; done
}
f2 ms joindre
e1=$(etat)
h2 "/tmp/fire2-q16 worker join --name $N http://$FIRE2_API_VU_DU_WORKER $T" </dev/null >/dev/null 2>&1; r=$?
e2=$(etat)
echo "worker_etat=$e1 second_join=$([ $r -ne 0 ] && echo refuse || echo accepte) worker_etat_apres=$e2"
echo "== une sandbox sur cette machine"
FIRE2_HOTE=$FIRE2_HOTE_2 f2 inv avant
ID=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"worker\":\"$N\"}")
SUR=$(f2 api GET /api/sandboxes/$ID | sed '/^http=/d' | jq -r .worker_id)
REP=$(f2 run $ID 'echo reponse-join')
r=non; [ "$SUR" = "$N" ] && case "$REP" in *reponse-join*exit=0*) r=oui;; esac
inconnu=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":600,"worker":"inconnu-sans-machine"}' | sed -n 's/^http=//p')
echo "worker_vise=$r inconnu_http=$inconnu"
f2 clean
echo "== inventaire"
FIRE2_HOTE=$FIRE2_HOTE_2 f2 inv apres
```

Le `http://` public est refusé, le test d’URL passe, la machine devient `active` en une commande, le même jeton rejoué est refusé sans la toucher, la sandbox créée avec `worker` tourne sur elle et répond, un nom inconnu rend 404, et l’hôte ne garde aucun résidu une fois le nettoyage fini.

- Les tâches 16.1, 16.6 et 16.14 sont déployées sur ton orchestrateur d’essai, qui tourne avec la version de cette tâche (elle ajoute `orchestrator_grpc_addr` à `enroll`).
- `FIRE2_HOTE_2` est une seconde machine KVM, jointe par ssh, sans aucune ligne dans `GET /api/workers`. `fire2 install --role worker --no-start` y a tout posé et laissé `fire2-worker` arrêté (avec `--no-start`, `--orchestrator` et `--worker-token` sont facultatives et ne sont pas écrites : omets-les, `join` pose ces lignes).
- `--no-start` est l’option de 11.6, et Firecracker, le pool et les images viennent de 11.7 ; si l’une manque encore, finis 11.6 et 11.7 d’abord. Déclare la machine une fois avec `FIRE2_HOTE=<cette machine> f2 essai`.
- Ne lance jamais `join` sur la machine de ton worker d’essai (`FIRE2_HOTE`) : il réécrit `WORKER_ID`, `WORKER_TOKEN` et `ORCHESTRATOR_GRPC_ADDR` dans `/opt/fire2/worker.env` de la machine où il tourne, et la tâche 16.6 refuse un jeton pour un nom déjà inscrit.
- Exporte `FIRE2_API_VU_DU_WORKER` : `IP-tailnet:port` de l’API (une IP littérale, pas un nom) tel que la machine du worker le voit (`localhost:8081` ne marche pas depuis une autre machine ; `f2.sh` ne le connaît pas).
- Dans `~/fire2-api-essai.sh` (étape 1.7), remplace la ligne `ORCHESTRATOR_GRPC_BIND_HOST=127.0.0.1` par l’adresse tailnet de l’orchestrateur d’essai, puis relance-le. Une exportation dans le terminal ne suffit pas : la valeur écrite devant la commande dans le script l’écrase, et l’enrôlement rendrait `orchestrator_grpc_addr=127.0.0.1:7001` (ou rien).
- L’API n’écoute plus alors la boucle locale. Dans `~/fire2-essai.sh` (1.8), remplace aussi `orchestrator_grpc_addr=127.0.0.1:7001` par `<IP tailnet>:7001`, puis lance-le : sinon ton worker d’essai perd l’orchestrateur, maintenant et à chaque déploiement suivant.
- Si l’adresse de l’API n’est ni la boucle locale ni une IP de ton tailnet, le `http://` est refusé : c’est le but.
- C’est la seule preuve de l’étape 16 qui exige un tailnet (les autres tournent sur une boucle locale ou sur le tunnel des tâches 16.7 à 16.13) : sans tailnet, ne la lance pas, et note que sa démo reste à faire.
- Le binaire pour la machine du worker est compilé pour Linux x86_64 : change `GOARCH` si elle est d’une autre architecture.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] un `http://` hors boucle locale et hors tailnet est refusé avant tout accès
- [ ] le contrôle de l’URL passe son test
- [ ] la machine est active, et le même jeton rejoué est refusé sans la toucher
- [ ] la sandbox demandée par son nom tourne sur cette machine, un nom inconnu rend 404
- [ ] rien ne reste sur la machine

<details><summary>Trois indices</summary>

1. Où regarder : `cmd/fire2` (étape 7) pour le squelette des sous-commandes, `cmd/worker/main.go:34-66` pour les variables que `join` écrit.
2. Notion : un jeton à usage unique protège l’échange, pas la réponse ; ce qui revient dans la réponse est lui aussi un secret.
3. Question : que se passe-t-il si `join` échoue après avoir consommé le jeton, et dans quel ordre faut-il faire les gestes pour que l’échec se relance ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `join` refuse-t-il une URL en `http://` hors boucle locale et hors 100.64.0.0/10, alors que le jeton à usage unique ne sert qu’une fois ?

- la réponse de l’échange contient le jeton durable du worker, qui ne s’use pas : qui lit l’échange en clair le garde, même si le jeton à usage unique est déjà consommé
- dans le tailnet le trafic est déjà chiffré par WireGuard, et sur la boucle locale il ne quitte pas la machine ; un nom d’hôte ne se juge pas sans le résoudre

</details>

## Les mots de cette étape

- **Autorité de certification (CA)** : Une clé qui signe des certificats. Ceux qui font confiance à sa clé publique acceptent tout certificat qu’elle a signé. Ici, l’orchestrateur est sa propre CA et ne signe que des workers.
- **Demande de certificat (CSR)** : Le worker fabrique sa propre clé et envoie à la CA seulement la partie publique, avec le nom qu’il réclame. La CA signe ce qu’elle décide, pas ce que la demande réclame.
- **Empreinte de certificat** : Le hachage SHA-256 d’un certificat. Placée dans le jeton, elle permet au client de vérifier la CA que le serveur lui présente avant de lui envoyer son secret.
- **Jeton à usage unique** : Un secret aléatoire qui ne sert qu'une fois, pour une durée courte, et se stocke haché. Il échange la preuve que l'opérateur l'a voulu contre une identité durable pour la machine.
- **Jeton de fencing** : Entier que l’orchestrateur donne à chaque nouvelle incarnation d’un worker (à chaque inscription) et qui ne fait que monter : les appels qui portent un jeton plus ancien que celui de la base sont refusés, ce qui écarte un ancien processus resté vivant. Il ne prouve pas qui appelle : c’est le rôle du jeton d’authentification.
- **Multiplexage (yamux)** : Faire passer plusieurs flux indépendants sur une seule connexion TCP. Chaque bout peut ouvrir un flux : c’est ce qui permet à l’orchestrateur d’appeler le worker par la connexion que le worker a ouverte. ([source](https://github.com/hashicorp/yamux))
- **NAT (traduction d’adresses)** : Le noyau ou le routeur remplace l’adresse source d’un paquet sortant par la sienne (masquerade) et se souvient de la connexion pour renvoyer la réponse à la bonne machine. Deux VM de même IP peuvent ainsi sortir par la même machine. Conséquence : une machine derrière un NAT ouvre des connexions vers l’extérieur, mais personne ne peut en ouvrir vers elle.
- **Numéro de protocole** : Un entier que chaque binaire annonce et que l’orchestrateur compare à un minimum : on le monte quand un échange entre l’API et le worker change de façon qu’un vieux binaire ne comprend plus. Plus simple qu’une version `majeur.mineur.correctif` : un seul nombre, pas de règle de comparaison.
- **Révocation** : Retirer à une identité son droit d’accès avant l’expiration de son certificat. Ici, une liste d’autorisation côté orchestrateur : le numéro de série du certificat est comparé à chaque connexion et à chaque heartbeat.
- **TLS mutuel (mTLS)** : Un TLS où le serveur et le client présentent chacun un certificat. Le serveur sait ainsi qui appelle, à partir du nom commun (CN) du certificat client, sans mot de passe.
- **Tunnel sortant** : Une connexion ouverte par le worker vers l’orchestrateur, que les deux côtés réutilisent : le worker y envoie ses heartbeats, et l’orchestrateur y fait ses appels dans l’autre sens. Le worker n’a besoin d’aucun port ouvert.
- **Vidange (drain)** : Marquer une machine pour qu’elle ne reçoive plus de travail neuf, tout en laissant finir celui qu’elle a. On la vide avant de l’arrêter ou de la retirer.
