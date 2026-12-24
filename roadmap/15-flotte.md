<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 15. La flotte sait où sont les sandboxes en pause

[Feuille de route](../ROADMAP.md#étape-15-la-flotte-sait-où-sont-les-sandboxes-en-pause) · [avant : 14. Des clones qui ne se ressemblent pas](14-clones.md) · [après : 16. Un deuxième worker en une commande](16-renfort.md)

Aujourd’hui l’orchestrateur ne connaît qu’une sorte de sandbox vivante, `assigned|starting|running`, écrite en dur dans la suppression, le comptage des places, la liveness (l’orchestrateur vérifie toutes les 15 s que le worker voit encore la sandbox) et la suppression par TTL (le reaper, la boucle qui supprime les sandboxes dont la durée de vie, donnée à la création à l’étape 2, est dépassée). Il n’a pas de statut pour une sandbox en pause, ni moyen de savoir quel worker détient quels fichiers, et le choix du worker se fait au hasard. Tant que ce n’est pas écrit, la pause de l’étape 13 et le clone de l’étape 14 restent des commandes de l’hôte : un redémarrage du worker, un `DELETE` ou le TTL prennent la pause pour une VM perdue, et aucun appel d’API ne rend un clone avec sa mémoire.

**À la fin** : fire2 met une sandbox en pause et la reprend par l’API et par le serveur MCP (les outils que les agents appellent), en tire des clones avec leur mémoire, sur le worker qui détient les fichiers, et converge sans orphelin quand le worker meurt pendant la pause.

**Si tu t’arrêtes ici** : Après la tâche 15.10, pause et reprise marchent par l’API avec `curl`, sans clone avec mémoire, sans expiration des snapshots et sans MCP : c’est déjà utilisable, mais une pause oubliée garde ses fichiers jusqu’à un `DELETE`.

| Tâche | Durée |
|---|---|
| [15.1 Poser les états de pause et la table](#151-poser-les-états-de-pause-et-la-table) | 1 h 15 |
| [15.2 Apprendre au reaper et au DELETE ce qu’est une pause](#152-apprendre-au-reaper-et-au-delete-ce-quest-une-pause) | 1 h 30 |
| [15.3 Choisir le détenteur d’une reprise](#153-choisir-le-détenteur-dune-reprise) | 1 h 15 |
| [15.4 Réserver la reprise d’une pause](#154-réserver-la-reprise-dune-pause) | 1 h 15 |
| [15.5 Faire pause et reprise par gRPC sur le worker](#155-faire-pause-et-reprise-par-grpc-sur-le-worker) | 1 h 30 |
| [15.6 Faire dire au heartbeat qui détient quels fichiers](#156-faire-dire-au-heartbeat-qui-détient-quels-fichiers) | 1 h 45 |
| [15.7 Déclarer perdus et retirer les snapshots orphelins](#157-déclarer-perdus-et-retirer-les-snapshots-orphelins) | 1 h 45 |
| [15.8 Écrire le job de pause rejouable](#158-écrire-le-job-de-pause-rejouable) | 1 h 45 |
| [15.9 Écrire le job de reprise et reprendre les oubliés](#159-écrire-le-job-de-reprise-et-reprendre-les-oubliés) | 1 h 45 |
| [15.10 Ouvrir pause et reprise par l’API](#1510-ouvrir-pause-et-reprise-par-lapi) | 1 h 45 |
| [15.11 Garder un snapshot avec mémoire par gRPC](#1511-garder-un-snapshot-avec-mémoire-par-grpc) | 1 h 30 |
| [15.12 Retirer et lister les snapshots gardés](#1512-retirer-et-lister-les-snapshots-gardés) | 1 h 15 |
| [15.13 Garder l’état d’une sandbox avec sa mémoire par l’API](#1513-garder-létat-dune-sandbox-avec-sa-mémoire-par-lapi) | 1 h 45 |
| [15.14 Lancer un clone depuis un snapshot avec mémoire](#1514-lancer-un-clone-depuis-un-snapshot-avec-mémoire) | 1 h 45 |
| [15.15 Faire expirer les snapshots](#1515-faire-expirer-les-snapshots) | 1 h 15 |
| [15.16 Mettre en pause à l’échéance du TTL](#1516-mettre-en-pause-à-léchéance-du-ttl) | 1 h 45 |
| [15.17 Exposer pause, reprise et clone dans le serveur MCP](#1517-exposer-pause-reprise-et-clone-dans-le-serveur-mcp) | 1 h 45 |

## 15.1 Poser les états de pause et la table

*1 h 15 ; après 14.12*

Les statuts `pausing`, `paused` et `resuming` existent dans `sandbox.Status`, la base refuse tout autre statut, `snapshots` a les colonnes qui lui manquaient, `sandboxes.status_changed_at` existe, et `docs/pause-orchestrateur.md` fixe les règles que les tâches suivantes appliquent.

`sandboxes.status` est un `TEXT NOT NULL` sans contrainte (migration 001) : un statut oublié dans une des listes écrites en dur ne cause aucune erreur, la ligne est simplement ignorée par un reaper. Un CHECK rend chaque oubli visible, et la page de règles évite de redécider les mêmes points dans chaque tâche.

**Avant de commencer, parie.** Combien d’endroits du code comparent `status` à une liste écrite en dur, constantes Go ou littéraux SQL ? Note ton chiffre, puis cherche avec `grep -rnE "StatusRunning|'running'" internal test --include=*.go` et compare.

### Le travail

1. Relis la migration de `snapshots` de l’étape 12 (12.6) et les statuts de `internal/packages/sandbox/model.go`. Les colonnes `state`, `worker_id`, `user_id` et `sandbox_id` viennent de là : si tu les as nommées autrement, adapte.
2. Écris `docs/pause-orchestrateur.md` : une ligne par question, avec ta réponse.
   - Pause vivante : une seule ligne `pause` par sandbox.
   - Arrêt de l’API entre la création de la ligne et la fin de la capture : décide ce qui reste visible (la ligne `creating` et la sandbox `pausing`).
   - Places : `paused`, `pausing` et `resuming` occupent chacun une place du worker (le manager garde le slot d’une sandbox suspendue, 13.2). Sinon l’orchestrateur assignerait des créations que le worker refuse en `ErrAtCapacity`. `paused` garde son `worker_id`.
   - Conservation : 7 jours par défaut, jamais infinie. Une ligne finie est supprimée, comme en 12.9.
   - Parc rempli de pauses oubliées : chaque pause garde sa place 7 jours (`computeCapacity`, `worker/monitoring.go:82`). Quelques sessions d’agent fermées sans reprise suffisent à faire rendre 503 `cluster_full` à toute création.
   - Remède recommandé : un plafond de pauses par compte, réglable selon la taille de ton parc. Sans plafond, écris que le parc peut se remplir et ce que tu fais alors.
3. Écris `TestSnapshotsSchema` dans `internal/packages/sandbox/pause_schema_test.go` (tag `integration`, `testutil.SetupPostgres`) avant la migration et vois-le échouer. Il journalise, avec un `t.Logf` par valeur (une valeur par ligne), `status_paused=accepte|refuse`, `status_inconnu=accepte|refuse` et `pause_double=accepte|refuse` (deux lignes `pause` vivantes pour la même sandbox).
4. Ajoute `StatusPausing`, `StatusPaused` et `StatusResuming` dans `model.go`, avec un commentaire qui les distingue de `SANDBOX_STATE_PAUSED` (l’état Firecracker d’une VM gelée mais vivante, déjà rangé parmi les vivantes par `inventoryFromEntries`).
5. Écris la migration de `snapshots` (numéro après ta dernière) : seulement les colonnes que 12.6 n’a pas, avec un `DEFAULT` quand c’est possible.
   - Colonnes : `kind` (`checkpoint` par défaut ; `pause` et `memory` viennent plus loin), `size_bytes`, `fc_version`, `state_format`, `cpu_model`, `host_kernel`, `xsave`, `expires_at`, `last_seen_at`.
   - Index unique partiel : il refuse deux lignes `pause` vivantes (`creating` ou `ready`) pour une même sandbox.
   - États `lost` et `failed` : 15.7 et 15.8 les écrivent. Si 12.6 a posé un `CHECK` sur `state` (`creating`, `ready`, `deleting`), élargis-le ici.
6. Écris la migration de `sandboxes` : `status_changed_at TIMESTAMPTZ` (la date d’entrée dans `pausing` ou `resuming`) et `CHECK (status IN ('pending','scheduling','assigned','starting','running','stopped','failed','cleanup_pending','cleaned_up','pausing','paused','resuming')) NOT VALID`. Le `VALIDATE CONSTRAINT` va dans une migration à part. Fais écrire `status_changed_at = now()` par `UpdateStatus`.

### Où regarder

- [`internal/packages/sandbox/model.go:7`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/model.go#L7) : les statuts actuels, sans CHECK en base
- [`internal/db/migrations/012_sandbox_liveness.sql:8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/012_sandbox_liveness.sql#L8) : style des migrations : ADD COLUMN avec DEFAULT et CHECK
- [`internal/packages/orchestrator/event_grpc.go:316`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L316) : PAUSED de Firecracker rangé parmi les vivants de l’inventaire
- [`make/sandbox.mk:32`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L32) : comment dbmate applique les migrations
- [`internal/packages/sandbox/repository_postgres.go:153`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L153) : UpdateStatus : le seul UPDATE de statut, où écrire status_changed_at

Notions : PAUSED de Firecracker et paused de la base, Transition gardée.

### La preuve

```bash
echo "== schéma des pauses"
go test -count=1 -v -tags integration -run '^TestSnapshotsSchema$' ./internal/packages/sandbox/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|=(accepte|refuse)$'
```

Le test passe. Le statut `paused` est accepté, un statut inventé est refusé, et une deuxième pause vivante pour la même sandbox est refusée par la base.

Docker doit tourner : le test démarre un Postgres jetable.

- [ ] TestSnapshotsSchema passe
- [ ] le statut paused est accepté
- [ ] un statut inconnu est refusé par la base
- [ ] une deuxième pause vivante est refusée
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `internal/db/migrations/012_sandbox_liveness.sql` montre le style du dépôt ; dans la doc de PostgreSQL, cherche `ALTER TABLE ... ADD CONSTRAINT ... NOT VALID`.
2. Un index unique partiel ne compte que les lignes qui satisfont son `WHERE` : il garde l’historique sans bloquer la pause suivante.
3. Si le test devait échouer sans la migration, quelle ligne doit-il insérer pour le montrer ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi poser le CHECK en `NOT VALID` puis le valider dans une migration à part, sur une table qui a déjà des lignes ?

- Un CHECK ordinaire prend un verrou `ACCESS EXCLUSIVE` pendant qu’il lit toute la table.
- `NOT VALID` ne contrôle que les nouvelles écritures ; `VALIDATE` relit la table en laissant passer lectures et écritures.
- Pendant le déploiement, l’ancien binaire tourne encore (dbmate passe avant) : la contrainte doit accepter tout ce qu’il écrit.

</details>

## 15.2 Apprendre au reaper et au DELETE ce qu’est une pause

*1 h 30 ; après 15.1*

Un `paused` n’est tué ni par le TTL ni par la liveness, un `DELETE` le supprime pour de bon avec sa ligne `pause`, `pausing`, `paused` et `resuming` comptent dans les places, et les transitions de la pause sont écrites avec leur propriétaire.

`deleteSandbox` ne part que de `pending|scheduling|assigned|starting|running` (http.go:477) : sur un `paused`, la garde ne change aucune ligne et le handler répond 204 sans rien faire (http.go:485-490). L’utilisateur croit avoir supprimé une sandbox qui garde ses fichiers pour toujours.

### Le travail

1. Écris d’abord, dans `internal/packages/orchestrator/pause_reap_test.go` (modèle : `reap_sandbox_test.go`, `newReapEnv`), `TestDeleteOfPausedSandboxTearsItDown` : une sandbox `paused` avec sa ligne `pause` `ready`, puis un `DELETE`. Elle doit finir `stopped`, avec un seul `RemoveSandbox` reçu par le worker et sans ligne `pause` vivante (journalise, une valeur par ligne (un `t.Logf` chacune), `retraits_worker=<n>` et `lignes_pause_apres_delete=<n>`). Il échoue : aujourd’hui la réponse est 204 et rien ne bouge.
2. Écris `TestPausedSurvivesReapers` : une `paused` plus vieille que son TTL, que le worker ne liste pas, reste `paused` après plusieurs passes du reaper (journalise `statut_apres_reapeur=<statut>`). Il passe déjà : c’est la contre-épreuve contre un futur élargissement des listes.
3. Corrige `deleteSandbox` (le `switch` des états terminaux et la liste de départ de `UpdateStatus`) et `CleanupSandboxWorker.Work` pour qu’ils acceptent `pausing`, `paused` et `resuming`.
   - Ordre du nettoyage : demande `RemoveSandbox` au worker dont le `worker_id` est encore posé, puis supprime la ligne `pause` de la sandbox dans la transaction qui écrit l’état final.
   - Fichiers de pause : 13.2 fait de `Remove` sur une sandbox suspendue un nettoyage complet (`TestRemoveOfASuspendedSandboxCleansUp`). S’il ne le fait pas chez toi, ajoute-le ici.
   - Ce qui survit : seule la ligne `pause` part avec la sandbox. Un checkpoint ou un snapshot avec mémoire survit à son origine.
4. Dans `AssignWorker`, ajoute `pausing`, `paused` et `resuming` à la requête qui compte les places (`repository_postgres.go:205`).
   - Raison : le worker les compte tous (`hosted >= capacity`, sandboxmgr/manager.go:149). Un décompte plus court ferait assigner des créations qu’il refuse.
   - Quota : vérifie que `CountActiveByUser` (3.4, si tu l’as faite) compte aussi ces trois statuts. Sans cela, un compte contourne son quota en mettant en pause puis en recréant.
   - Test : ajoute à `TestSandboxRepository_AssignWorker_RespectsCapacity` un cas de capacité 4 avec trois `paused` et une `running` ; la création suivante rend `ErrWorkerFull`.
5. N’élargis pas les listes de `ClaimTTLExpired` et `ClaimLivenessExpired`, puis écris dans `docs/pause-orchestrateur.md` le tableau des transitions et de leur propriétaire.
   - Commentaires : ajoute au-dessus de chacune des deux listes un commentaire qui dit que l’absence des nouveaux statuts est voulue.
   - Transitions, première moitié : `running -> pausing` (handler, dans la transaction qui insère le job), `pausing -> paused` (job de pause), `pausing -> running` (pause échouée, l’étape 13 laisse la VM en marche).
   - Transitions, seconde moitié : `paused -> resuming` (handler), `resuming -> running` (job de reprise), `resuming -> paused` (reprise refusée), `* -> cleanup_pending` (DELETE, expiration).
   - Échéance vue par l’agent : une `paused` garde l’`expires_at` d’avant la pause, peut-être passé. La vraie échéance est celle de la ligne `pause` ; la reprise réécrit `expires_at` (15.4).
   - Reprise refusée : l’API n’en donne pas le motif, donc le job écrit la raison dans le journal (`slog`).

### Où regarder

- [`internal/packages/orchestrator/http.go:477`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L477) : la liste de départ du DELETE : sans paused
- [`internal/packages/orchestrator/http.go:485`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L485) : n == 0 : réponse 204 silencieuse
- [`internal/packages/orchestrator/cleanup_sandbox_worker.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L69) : liste de départ du nettoyage
- [`internal/packages/sandbox/repository_postgres.go:205`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L205) : les statuts qui occupent une place
- [`internal/packages/sandbox/repository_reconcile.go:113`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L113) : la liste de la liveness

Notions : Transition gardée, PAUSED de Firecracker et paused de la base, Reaper, Liveness.

### La preuve

```bash
echo "== reapers et suppression d'une pause"
go test -count=1 -v -tags integration -run '^(TestDeleteOfPausedSandboxTearsItDown|TestPausedSurvivesReapers)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (retraits_worker|statut_apres_reapeur|lignes_pause_apres_delete)='
```

Les deux tests passent. Une `paused` survit aux reapers, et un `DELETE` sur une `paused` fait retirer la sandbox une fois par le worker et supprime sa ligne `pause`.

Docker doit tourner.

- [ ] les deux tests passent
- [ ] une paused survit aux reapers
- [ ] le DELETE retire la sandbox du worker une fois
- [ ] la ligne de pause disparaît avec la sandbox
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `reap_sandbox_test.go` : `newReapEnv` monte la base, un faux worker gRPC et les workers River ; regarde comment un test y insère une sandbox et lit son statut.
2. Une transition gardée : si zéro ligne change, le handler doit savoir pourquoi (déjà fini ? état inattendu ?) avant de répondre.
3. Quelle réponse donner à un `DELETE` sur une sandbox dont aucun des états de départ ne correspond ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi laisser `paused` hors de la liste de la liveness, alors que `ReconcileInventory` ne rafraîchit `last_seen_at` que pour assigned|starting|running et que `ClaimLivenessExpired` ne lit que ces trois statuts ?

- La liveness fait échouer une sandbox dont `last_seen_at` est trop vieux ; une `paused` ne rafraîchirait jamais cette date.
- Ce qui garde une pause est l’inventaire de ses fichiers (tâches 15.6 et 15.7), pas la liste des VM.
- Élargir la liste sans cet inventaire ferait échouer toutes les pauses au bout de `SANDBOX_LIVENESS_TIMEOUT`.

</details>

## 15.3 Choisir le détenteur d’une reprise

*1 h 15 ; après 15.2*

La reprise vise toujours le worker qui détient le snapshot. Elle est refusée avant tout appel au worker, avec une erreur typée, dans ces cas : le worker est inactif, absent ou plein ; la version de Firecracker, le format de snapshot, le processeur ou le noyau de l’hôte ne sont plus ceux de la pause ; la machine n’a pas `xsave`.

`stepAssign` tire un worker au hasard, pondéré par la charge (scheduler.go:49-82) : une reprise tirée au sort tomberait souvent sur une machine qui n’a pas les fichiers. Et un worker repassé sur une autre version de Firecracker (étape 4), un autre processeur ou un autre noyau garde son `worker_id` mais ne sait plus relire ses anciens snapshots ; sans `xsave` il n’en relit aucun (lecture du code du noyau et de Firecracker, non essayée ici sans KVM).

**Avant de commencer, parie.** Avec deux workers actifs et un snapshot sur l’un d’eux, sur dix reprises tirées au sort par `ChooseLeastUsedWorker`, combien tomberaient sur le mauvais worker ?

### Le travail

1. Écris d’abord `TestPlaceResumeOnHolderOnly` dans `scheduler_test.go`, sans base. Les candidats sont construits à la main ; chaque cas journalise `cas <nom> -> <résultat>`, avec ces neuf noms exacts : `holder_wins_over_lighter` (résultat `holder`), `holder_inactive` et `holder_missing` (résultat `worker_unreachable`), `holder_full` (résultat `worker_full`, avec un snapshot `memory`), `snapshot_other_fc_version`, `snapshot_other_format`, `snapshot_other_cpu`, `snapshot_other_kernel` et `worker_without_xsave` (résultat `snapshot_incompatible`).
2. Dans `scheduler.go`, écris `PlaceResume(candidates, snapshot)` : elle cherche le détenteur par `Worker.ID`, jamais par tirage.
   - Erreurs typées : `ErrWorkerUnreachable` et `ErrSnapshotIncompatible` (à créer), `ErrWorkerFull` (déjà dans `internal/packages/sandbox/errors.go`, rendue par `AssignWorker` : réutilise-la).
   - Plein : il ne se vérifie que pour un snapshot `memory`, car un clone (15.14) prend une place. Une pause occupe déjà la sienne (15.2) : sa reprise n’en demande pas.
   - Codes : écris `RefusalCode(err)`, qui rend `worker_unreachable`, `worker_full` ou `snapshot_incompatible` (la tâche 15.10 les met dans `error_code`).
   - Compatibilité : elle ne se vérifie que pour un snapshot qui a une mémoire (`kind` vaut `pause` ici, `memory` à la tâche 15.13). Un checkpoint ne garde que le disque.
   - Pas de repli sur un autre worker : écris dans `docs/pause-orchestrateur.md` pourquoi (les fichiers ne sont qu’ici) et quand ça changera (copie entre workers, étape 20).
3. Ajoute à `GetWorkerInfoResponse` (`worker.proto`) les champs `fc_version`, `state_format`, `cpu_model`, `host_kernel` et `xsave`, et fais-les remplir par le worker.
   - Sources : `fc_version` lue au démarrage (étape 4) ; `firecracker --snapshot-version` pour le format ; `uname -r` pour le noyau ; le mot `xsave` dans `flags` pour `xsave`.
   - CPU : la ligne `model name` de `/proc/cpuinfo` plus une empreinte de sa ligne `flags` (x86 ; non vérifié ici sur ARM).
   - Règle à coder : même `fc_version`, exacte ; même version majeure du format, mineure du worker au moins égale à celle du snapshot ; même `cpu_model` ; même `host_kernel` ; `xsave` vrai.
   - Lien avec 13.3 : ce sont cinq faits que 13.3 range dans la marque, avec le transport virtio et le mode `network`.
   - Lien avec 13.9 : il compare les faits de la marque à ceux de l’hôte au moment de reprendre. La règle de version du format ci-dessus, mineure comprise, se joue ici, avant tout appel au worker.
4. Écris dans `docs/pause-orchestrateur.md` ce que coûte la règle stricte sur le noyau de l’hôte.
   - Raison : Firecracker tient une restauration sur un autre noyau pour instable. La règle est stricte exprès : `uname -r` change à chaque noyau, même mineur.
   - Effet : après une mise à jour du noyau, les anciennes pauses de ce worker se refusent en `snapshot_incompatible` tant que le noyau d’origine n’est pas revenu. La sandbox reste `paused` jusqu’à son expiration ou un `DELETE`.
   - Même coût après une mise à jour de Firecracker : `fc_version` change et les anciennes pauses se refusent de la même façon.
5. Fais journaliser par `PlaceResume` le worker visé et la raison du refus (`slog`), pour que le job de reprise n’ait rien à deviner.

### Où regarder

- [`internal/packages/orchestrator/scheduler.go:49`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L49) : le tirage pondéré, à ne pas utiliser pour une reprise
- [`internal/packages/orchestrator/scheduler.go:213`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L213) : isActiveWorker
- [`proto/worker/v1/worker.proto:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L64) : GetWorkerInfoResponse, où ajouter les cinq champs
- [`firecracker docs/snapshotting/versioning.md:128`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/versioning.md#L128) : mêmes caractéristiques de CPU ; Intel vers AMD non pris en charge
- [`firecracker docs/snapshotting/versioning.md:88`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/versioning.md#L88) : noyau hôte : une restauration sur un autre noyau est instable, donc dans la règle
- [`firecracker src/firecracker/src/main.rs:297`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/src/main.rs#L297) : l’option --snapshot-version

Notions : Affinité, Compatibilité d’un snapshot.

### La preuve

```bash
echo "== placement sur le détenteur"
go test -count=1 -v -run '^TestPlaceResumeOnHolderOnly$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| cas '
```

Le test passe. Le détenteur est choisi même s’il est plus chargé, et huit cas de refus portent trois erreurs distinctes.

Pas de Docker : le test construit ses candidats à la main.

- [ ] TestPlaceResumeOnHolderOnly passe
- [ ] huit refus, trois erreurs typées
- [ ] le détenteur gagne contre un worker moins chargé
- [ ] un noyau d’hôte ou une version de Firecracker différents sont refusés
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `scheduler.go:49-82` montre le tirage pondéré : repère ce qu’il ignore (où sont les fichiers) et ce que `isActiveWorker` teste déjà.
2. Compatibilité : le format d’état de Firecracker a un numéro majeur.mineur ; la règle de chargement compare le majeur à l’égalité et le mineur à l’inégalité.
3. Si ce worker est plein, que doit voir l’agent : un échec définitif ou une raison de réessayer plus tard ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `PlaceResume` ne se rabat-il pas sur un autre worker quand le détenteur est plein ?

- Les fichiers de la pause ne sont que sur le détenteur : une reprise ailleurs partirait sans mémoire ni disque.
- Un refus typé dit à l’agent s’il vaut la peine de réessayer (worker plein) ou non (snapshot illisible).
- Copier les fichiers entre workers est un autre chantier (étape 20) : le faire ici cacherait une panne de worker derrière une lenteur.

</details>

## 15.4 Réserver la reprise d’une pause

*1 h 15 ; après 15.2*

`BeginResume(ctx, id, ttl)` passe une `paused` en `resuming` sous une garde `WHERE status = 'paused'` et écrit la nouvelle échéance. Deux reprises de la même pause : une seule réussit. Elle ne compte pas les places : la pause occupe déjà la sienne (15.2). Une sandbox reprise après son échéance, ou après des heures sans heartbeat, n’est réclamée ni par le reaper de TTL ni par la liveness.

Sans garde, deux reprises concurrentes (ou une reprise et une expiration, 15.15) passeraient toutes les deux et lanceraient deux jobs. Et `ClaimTTLExpired` lit `expires_at` (étape 2) : une pause reprise avec son ancienne échéance, passée depuis longtemps, serait réclamée dans la minute et la sandbox tuée à peine reprise. La liveness compare le dernier heartbeat du worker à `last_seen_at` plus 15 s (repository_reconcile.go:115) : une sandbox restée en pause des heures repasserait `running` avec un `last_seen_at` d’avant la pause et serait réclamée à la passe suivante.

### Le travail

1. Écris d’abord dans `internal/packages/sandbox` (tag `integration`) deux tests de `BeginResume`.
   - `TestBeginResumeAdmitsOnlyOne` : deux reprises concurrentes de la même `paused` ; il journalise, sur sa propre ligne, `reprises_concurrentes=<réussies>_sur_2`.
   - `TestBeginResumeRewritesTheExpiry` : une `paused` de `ttl` 20 dont `expires_at` et `last_seen_at` datent d’il y a une heure, reprise avec `ttl` 600, puis `UpdateStatus` vers `running`.
   - Journal du second test, un `t.Logf` par valeur : `ttl_apres_reprise=<n>`, `reclamees_apres_reprise=<n>` (ce que rend `ClaimTTLExpired`) et `reclamees_par_liveness=<n>` (ce que rend `ClaimLivenessExpired` quand le dernier heartbeat du worker est récent).
2. Écris `BeginResume(ctx, id, ttl)` dans `repository_postgres.go`, sur le modèle de l’`UPDATE` d’`AssignWorker` : un seul `UPDATE` gardé par `WHERE status = 'paused'`, sans verrou sur la ligne `worker` ni comptage (la pause compte déjà, 15.2). Zéro ligne changée : relis le statut comme `AssignWorker` le fait et rends-le, pour que la route de 15.10 réponde 200 (déjà `running`), 202 (déjà `resuming`) ou 409.
3. Fais écrire au même `UPDATE` `status = 'resuming'`, `status_changed_at = now()`, `last_seen_at = now()` et la nouvelle échéance `expires_at = now() + ttl`.
   - `ttl` : le paramètre, ou le `ttl` d’origine si le paramètre vaut 0, borné à 3153600000 comme `ExtendExpiry` (2.8).
   - Plafond : si tu as fait 3.4, la route `resume` de 15.10 appelle d’abord sa fonction de plafond. Sans elle, `resume` avec un `ttl` contourne `SANDBOX_MAX_TTL`.
   - Commentaire sur `expires_at` : écris pourquoi ici et pas à la fin de la reprise. `ClaimTTLExpired` ne lit pas `resuming`, mais réclame tout de suite un `running` avec une vieille échéance.
   - Même raison pour `last_seen_at` : seul un heartbeat qui liste la VM le rafraîchit, et la liveness le lit avant ce heartbeat.
4. Fais journaliser le refus par `BeginResume` (`slog` : sandbox, statut lu), pour que le job de la tâche 15.9 n’ait rien à deviner.

### Où regarder

- [`internal/packages/sandbox/repository_postgres.go:177`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L177) : AssignWorker : l’UPDATE gardé par un statut à reproduire, sans le comptage des places
- [`internal/packages/sandbox/repository_reconcile.go:78`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L78) : ClaimTTLExpired : la requête à scinder
- [`internal/packages/sandbox/repository_reconcile.go:115`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L115) : ClaimLivenessExpired : le dernier heartbeat comparé à last_seen_at plus 15 s

Notions : Transition gardée, Liveness.

### La preuve

```bash
echo "== une pause, deux reprises ; une échéance neuve"
go test -count=1 -v -tags integration -run '^(TestBeginResumeAdmitsOnlyOne|TestBeginResumeRewritesTheExpiry)$' ./internal/packages/sandbox/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (reprises_concurrentes|ttl_apres_reprise|reclamees_apres_reprise|reclamees_par_liveness)='
```

Les deux tests passent : sur deux reprises de la même pause une seule réussit, et une pause échue, sans heartbeat depuis une heure, reprise avec `ttl` 600 n’est réclamée ni par le TTL ni par la liveness.

Docker doit tourner.

- [ ] les deux tests passent
- [ ] une seule des deux reprises réussit
- [ ] le ttl de la reprise est écrit
- [ ] la sandbox reprise n’est réclamée ni par le TTL ni par la liveness
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. Lis `AssignWorker` (repository_postgres.go:177) : un `UPDATE` gardé par un statut, et ce qu’il fait quand aucune ligne ne change.
2. `ClaimTTLExpired` compare `expires_at` à `now()` (étape 2) : à quel moment faut-il réécrire l’échéance d’une pause pour qu’aucune passe du reaper ne voie l’ancienne ?
3. Si zéro ligne change parce qu’une reprise ou une expiration a gagné, que doit voir l’agent : un échec définitif ou un état à relire ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `BeginResume` écrit-il le statut, l’échéance et `last_seen_at` dans un seul `UPDATE` gardé par `WHERE status = 'paused'`, plutôt qu’en plusieurs requêtes ?

- Une seule requête garde la ligne : si zéro ligne change, le statut n’était plus `paused`, et une reprise ou une expiration concurrente a gagné.
- Statut, échéance et `last_seen_at` changent ensemble : aucune passe du reaper ne voit le nouveau statut avec l’ancienne date.
- Aucun comptage de places ici : la pause occupe déjà la sienne, donc une reprise ne peut pas échouer faute de place.

</details>

## 15.5 Faire pause et reprise par gRPC sur le worker

*1 h 30 ; après 15.3*

Le worker répond aux appels `PauseSandbox` et `ResumeSandbox` en appelant les verbes de l’étape 13. Les deux sont rejouables : un second appel de pause avec le même `snapshot_id` rend les mêmes métadonnées sans refaire la capture. Le `snapshot_id` est écrit dans la marque de pause.

Le worker réel répond `Unimplemented` à tout ce que `worker.proto` ne lui a pas appris : `WorkerGRPCServer` embarque `UnimplementedWorkerServiceServer` (grpc_client.go:25), donc le code compile sans les méthodes. Sans cette tâche, les jobs des tâches suivantes ne passent que contre le faux worker, et la démo ne peut pas marcher.

### Le travail

1. Écris d’abord `TestWorkerPauseResumeRPC` dans `internal/packages/worker/pause_grpc_test.go` (modèle : `grpc_client_test.go`, avec `sandboxManagerStub`). Il journalise `rpc <cas> -> <code>` : `pause_twice` `OK`, puis sur une ligne à part `pause_effets=1`, `resume_without_pause` `FailedPrecondition` (sandbox connue mais arrêtée, `DEAD`, ou dont la marque de pause ne porte pas cet `snapshot_id`), `resume_running` `OK` (sandbox `RUNNING` : rejouable), `pause_unknown` `NotFound`, `pause_bad_id` `InvalidArgument`.
2. Dans `worker.proto`, ajoute `PauseSandbox` (sandbox, snapshot) dont la réponse porte `snapshot_id`, `size_bytes`, `fc_version`, `state_format`, `cpu_model`, `host_kernel` et `xsave`, et `ResumeSandbox` (sandbox, snapshot). Régénère avec `make proto`.
3. Ajoute les deux méthodes à `SandboxManager` (`worker/sandbox.go`), `WorkerService` et `WorkerGRPCServer`, en appelant `Manager.Pause` et `Manager.Resume` de la tâche 13.1.
   - Identifiant : applique `checkSandboxID` ; un identifiant invalide donne `InvalidArgument`.
   - Marque de pause : écris le `snapshot_id` dans celle de 13.3. Un second `PauseSandbox` qui le retrouve rend les métadonnées sans rien refaire.
   - Codes : sandbox inconnue `NotFound`, reprise impossible `FailedPrecondition`.
   - Sans `xsave` (15.3) : `PauseSandbox` répond `FailedPrecondition` avant de geler la VM, comme le fera `KeepSnapshot` (15.11).
4. Mets à jour ce qui implémente ou simule le worker : `sandboxManagerStub` (`monitoring_test.go`), `FakeVMs` et `SimWorker` (`test/divergence` : apprends-leur à mettre une VM en pause et à la reprendre, rien ne le faisait avant). Vérifie que `go vet -tags integration ./...` compile.

### Où regarder

- [`internal/packages/worker/grpc_client.go:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L24) : WorkerGRPCServer : il embarque UnimplementedWorkerServiceServer
- [`internal/packages/worker/sandbox.go:14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L14) : SandboxManager : l’interface à étendre
- [`internal/packages/worker/monitoring_test.go:73`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring_test.go#L73) : sandboxManagerStub, à étendre
- [`test/divergence/fakevms.go:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/fakevms.go#L39) : FakeVMs
- [`test/divergence/simworker.go:49`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/simworker.go#L49) : SimWorker
- [`internal/testutil/fakeworker.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L75) : le faux worker à étendre

Notions : Idempotence.

### La preuve

```bash
echo "== pause et reprise côté worker"
go test -count=1 -v -run '^TestWorkerPauseResumeRPC$' ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (rpc|pause_effets)'
echo "== tout ce qui simule le worker compile"
go vet -tags integration ./test/... ./internal/... >/dev/null 2>&1 && echo vet_integration=ok || echo vet_integration=casse
```

Le test passe : une pause rejouée n’a qu’un effet, une reprise sans pause est refusée en `FailedPrecondition`, et tout le dépôt compile avec le tag `integration`.

Pas de Docker : le test utilise le faux gestionnaire du worker.

- [ ] TestWorkerPauseResumeRPC passe
- [ ] une pause rejouée rend OK
- [ ] la pause rejouée n’a qu’un effet
- [ ] une reprise sans pause est refusée
- [ ] tout compile avec le tag integration

<details><summary>Trois indices</summary>

1. `grpc_client.go` : lis `CreateSandbox` et `RemoveSandbox`, ils montrent la validation d’identifiant et la traduction des erreurs en codes gRPC.
2. Idempotence : une opération que le même appelant peut rejouer sans changer le résultat. Qu’est-ce qui, côté worker, dit « cette capture existe déjà » ?
3. Quels sont les trois types qui doivent connaître les nouvelles méthodes pour que le dépôt compile avec le tag integration ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `ResumeSandbox` sur une sandbox déjà en marche rend-il `OK` au lieu d’une erreur ?

- Le job de reprise peut rejouer après une réponse perdue : la VM est déjà revenue, et le rejeu doit conclure sans rien défaire.
- Une erreur ferait croire à l’orchestrateur que la reprise a échoué alors que la sandbox tourne.
- FailedPrecondition reste pour le vrai cas : aucune pause à reprendre.

</details>

## 15.6 Faire dire au heartbeat qui détient quels fichiers

*1 h 45 ; après 15.5*

Chaque heartbeat complet liste aussi les snapshots que le worker détient : les fichiers de pause (dans le dossier de chaque sandbox, 13.5) et les checkpoints disque (étape 12). Le banc de divergence sait détenir des snapshots, et un redémarrage du worker ne perd aucune pause.

L’inventaire d’aujourd’hui ne parle que de VM (orchestrator.proto:55) : après un redémarrage du worker, rien ne dit qu’un snapshot est toujours là. Les tâches suivantes en ont besoin pour déclarer une pause perdue ou un fichier orphelin. Côté worker, `reconcileDisk` (audit.go:64) retire tout dossier que personne ne possède : le dossier d’une pause survit grâce à la marque de 13.3, pas à un dossier à part.

### Le travail

1. Étends le banc d’abord. Dans `test/divergence/fakevms.go`, `FakeVMs` apprend à détenir des snapshots : `HeldSnapshots()` les liste, `Wipe()` les perd aussi. Dans `invariants.go`, `divergences()` vérifie en plus : la base dit `paused` sur le worker W si et seulement si W détient les fichiers.
2. Écris `TestS3_PausedSandboxSurvivesWorkerRestart` dans `scenarios_snapshots_test.go` (crash puis redémarrage, journalise `sandbox_apres_redemarrage=<statut>`) et `TestUpdateWorkerReportsHeldSnapshots` dans le paquet `worker` (journalise `snapshots_dans_heartbeat=<n>` ; le worker de test détient une pause et un checkpoint, donc `<n>` vaut 2). Ils ne compilent pas encore : c’est le rouge.
3. Dans `orchestrator.proto`, ajoute un message d’entrée de snapshot (identifiant, `kind`, taille) et le champ `snapshots` du heartbeat : le numéro 15 est libre (12 et 13 sont réservés, 14 est pris).
4. Dans le worker, ajoute `Snapshots()` à `SandboxManager` : il liste les pauses (l’identifiant écrit dans leur marque en 15.5) et les checkpoints. `UpdateWorker` le remplit à côté de `Snapshot()` (monitoring.go:250). Mets à jour `sandboxManagerStub`, `FakeVMs` et `SimWorker`. `Snapshots()` n’annonce une pause que si son volume `fire2-sb-<id>` existe encore : un redémarrage de l’hôte les supprime, et le fichier de mémoire seul ne sert à rien.
5. Relance `TestReconcileDiskLeavesASuspendedSandbox` (13.3) et la suite `go test -tags integration ./test/divergence/` : elles doivent rester vertes.

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:185`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L185) : reconcileHeartbeat : la transaction fencée où brancher les snapshots
- [`proto/orchestrator/v1/orchestrator.proto:55`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L55) : SandboxInventoryEntry, l’inventaire actuel
- [`internal/packages/worker/monitoring.go:250`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L250) : où l’inventaire des VM est mis dans le heartbeat
- [`internal/packages/sandboxmgr/audit.go:57`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/audit.go#L57) : reconcileDisk : retire tout dossier sans propriétaire
- [`test/divergence/invariants.go:52`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/invariants.go#L52) : divergences(), l’invariant à étendre

Notions : Inventaire du heartbeat.

### La preuve

```bash
echo "== heartbeat et snapshots"
go test -count=1 -v -run '^TestUpdateWorkerReportsHeldSnapshots$' ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| snapshots_dans_heartbeat='
echo "== redémarrage du worker avec une pause"
go test -count=1 -v -tags integration -run '^TestS3_PausedSandboxSurvivesWorkerRestart$' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| sandbox_apres_redemarrage='
echo "== le worker ne retire pas une pause"
go test -count=1 -v -run '^TestReconcileDiskLeavesASuspendedSandbox$' ./internal/packages/sandboxmgr/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les trois tests passent : le heartbeat porte les snapshots, la pause survit au redémarrage du worker, et `reconcileDisk` ne retire pas un dossier de pause.

Docker doit tourner pour le deuxième test.

- [ ] les trois tests passent
- [ ] le heartbeat liste une pause et un checkpoint
- [ ] la pause survit au redémarrage du worker
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `audit.go` : lis le commentaire de `reconcileDisk` sur l’ordre « disque listé, puis table comparée ».
2. `monitoring.go:250` remplit l’inventaire des VM à partir de `Snapshot()` : le nouveau champ suit le même chemin, sans sonder les VM.
3. Que doit vérifier `divergences()` pour qu’une pause sans ses fichiers, ou des fichiers sans pause, se voient comme un défaut ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le dossier d’une pause ne risque-t-il pas d’être retiré par `reconcileDisk`, qui retire tout dossier sans propriétaire ?

- Le dossier de la sandbox porte la marque de pause (13.3) : le worker le reprend en charge comme sandbox suspendue au lieu de le laisser sans propriétaire.
- Ranger les fichiers ailleurs les ferait prendre pour des restes dès la passe suivante, toutes les 30 secondes.
- Le test de 13.3 le garantit côté worker ; l’inventaire de cette tâche le garantit côté orchestrateur.

</details>

## 15.7 Déclarer perdus et retirer les snapshots orphelins

*1 h 45 ; après 15.6, 15.2*

Dans la transaction fencée du heartbeat, l’orchestrateur rafraîchit les snapshots qu’il connaît, déclare perdus ceux que le worker ne liste plus après un redémarrage et fait retirer ceux qu’il ne connaît pas. Une sandbox `paused` dont les fichiers sont perdus finit `failed`.

Sans cette règle, une machine réinstallée garde des sandboxes `paused` que personne ne peut reprendre, et des fichiers que la base ignore restent sur le disque pour toujours : le pool les compte sans que personne ne puisse les supprimer.

### Le travail

1. Écris d’abord, dans `scenarios_snapshots_test.go`, `TestS4_LostSnapshotFilesFailThePausedSandbox` (machine réinstallée, journalise `sandbox_fichiers_perdus=<statut>`) et `TestS5_UnknownSnapshotFilesAreRemoved` (des fichiers que la base ne connaît pas, journalise `fichiers_orphelins_retires=<n>`). Ils sont rouges.
2. Dans `reconcileHeartbeat` (event_grpc.go:185), ajoute l’étape des snapshots dans la même transaction, après `ReconcileInventory`.
   - Condition : seulement si `inventory_complete` est vrai. Sans lui, une liste vide veut dire « pas d’inventaire », pas « aucun snapshot ».
   - Listé et connu : mets à jour `last_seen_at`.
   - En base `ready` pour ce worker, non listé, vu avant `registered_at` : la ligne passe `lost`, et sa sandbox `paused` passe `cleanup_pending` avec son job de nettoyage inséré dans la transaction.
   - Volume disparu : une pause absente de l’inventaire pour cette raison suit ce chemin et ne reste pas `paused` jusqu’aux 7 jours. Le journal (`slog`) donne la raison `volume_lost`.
3. Pour un snapshot listé mais inconnu de la base, insère un job `RemoveOrphanSnapshotArgs`, unique par (worker, snapshot) comme `RemoveOrphanArgs` (remove_orphan_worker.go:24).
   - Retrait : son worker appelle `RemoveCheckpoint` (12.9) avec l’identifiant listé, quel que soit le `kind` (`pause`, `checkpoint`, `memory`), jamais `RemoveSandbox`.
   - Pourquoi pas `RemoveSandbox` : il tuerait une VM qui tourne, par exemple quand la reprise a réussi et que le worker est tombé avant d’effacer les fichiers de pause.
   - Vrai et faux worker : tant que 15.12 n’a pas appris à `RemoveCheckpoint` à retirer ces fichiers, un vrai worker les garde. Le faux worker du banc accepte tout, donc le test S5 ne le voit pas.
   - Ligne `creating` : jamais perdue ni orpheline, sa capture est en cours.
   - Limites de `RemoveOrphanSnapshot` : il ne retire que les marques dont le `snapshot_id` est inconnu de la base, même si la sandbox est `running`. Il ne touche jamais une marque sans `snapshot_id` (pause locale `-pause`, 13.4), ni les fichiers d’une ligne `pause` vivante (`creating` ou `ready`).
4. Enregistre le worker de ce job dans `NewRiverClient` (`internal/app/orchestrator.go`, avec les autres `river.AddWorker`) : le banc de divergence utilise ce même `NewRiverClient` et le verra.
5. Le fencing couvre déjà tout : un jeton périmé fait échouer `workerRepo.Update` et la transaction entière est annulée. Vérifie-le en ajoutant à `TestB3_StaleProcessCannotModifyAnything` un snapshot déclaré par le vieux processus, et journalise `snapshots_du_vieux_processus=<n>` : la base ne doit rien enregistrer.

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:185`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L185) : reconcileHeartbeat : la transaction fencée où brancher les snapshots
- [`internal/packages/orchestrator/remove_orphan_worker.go:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/remove_orphan_worker.go#L24) : l’unicité par arguments à reprendre
- [`internal/packages/sandbox/repository_reconcile.go:140`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L140) : la règle « perdues » des VM, à transposer
- [`internal/app/orchestrator.go:33`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L33) : les river.AddWorker : où enregistrer le nouveau job

Notions : Inventaire du heartbeat, Ressource orpheline, Jeton de fencing.

### La preuve

```bash
echo "== perdus, orphelins, fencing"
go test -count=1 -v -tags integration -run '^(TestS4_LostSnapshotFilesFailThePausedSandbox|TestS5_UnknownSnapshotFilesAreRemoved|TestB3_StaleProcessCannotModifyAnything)$' ./test/divergence/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (sandbox_fichiers_perdus|fichiers_orphelins_retires|snapshots_du_vieux_processus)='
```

Les trois scénarios passent : les fichiers perdus font échouer la pause, les fichiers inconnus sont retirés une fois, et un vieux processus n’enregistre rien.

Docker doit tourner. La suite complète (`go test -tags integration ./test/divergence/`) doit rester verte : lance-la aussi avant de continuer.

- [ ] les trois scénarios passent
- [ ] des fichiers perdus font échouer la pause
- [ ] un fichier inconnu est retiré une fois
- [ ] un vieux processus ne déclare rien
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. Relis les scénarios B1, B2 et B3 de `test/divergence/scenarios_restart_test.go` : ils couvrent déjà la perte et l’orphelin pour les VM, tu transposes.
2. La règle « perdues » compare à `registered_at` : un nouveau jeton prouve que le processus précédent est mort. Pourquoi cette comparaison évite-t-elle de perdre un snapshot créé pendant que le worker redémarre ?
3. Que se passe-t-il si le heartbeat est refusé en plein milieu de la transaction : quelles écritures restent ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une ligne `creating` ne peut-elle être ni « perdue » ni « orpheline » dans cette réconciliation ?

- Pendant la capture, le worker écrit déjà des fichiers que l’inventaire liste alors que la ligne n’est pas encore `ready` : sans règle, ils seraient retirés comme orphelins.
- À l’inverse, une ligne `creating` dont les fichiers ne sont pas listés n’est pas perdue : la capture n’a peut-être pas commencé.
- Une pause restée `creating` trop longtemps est le travail de la passe de la tâche 15.9, pas de l’inventaire.

</details>

## 15.8 Écrire le job de pause rejouable

*1 h 45 ; après 15.5, 15.2*

`pause_sandbox` est un job River : une étape par tentative, rejouable, avec l’identifiant du snapshot choisi avant l’appel au worker. Une réponse perdue ne donne ni deuxième snapshot ni sandbox bloquée. Une pause qui échoue, ou qui n’atteint pas le worker, laisse la sandbox `running`. Le job est enregistré dans `NewRiverClient`.

Le job de création reste cohérent parce qu’il n’écrit le statut qu’après qu’une étape a réussi (create_sandbox_worker.go:72-74) et que `CreateSandbox` du worker est idempotent (scénario C1). Sans identifiant de snapshot connu avant l’appel, une réponse perdue après une capture réussie oblige à deviner si le fichier existe. Et `internal/app/orchestrator.go` ne lance que les jobs qu’on y enregistre : un job non enregistré reste `available` pour toujours.

**Avant de commencer, parie.** Si la réponse de `PauseSandbox` est perdue et que le job rejoue avec un nouvel identifiant de snapshot au lieu du même, combien de fichiers de snapshot restent sur le worker après le succès ?

### Le travail

1. Écris d’abord, dans `internal/packages/orchestrator/pause_job_test.go` (modèle : `create_sandbox_worker_test.go`) : `TestPauseJobReplaysAfterLostResponse` (le premier `PauseSandbox` agit mais sa réponse est perdue : le job rejoue avec le même `snapshot_id`, journalise `pause_appels=2 pause_effets=1`), `TestPauseJobFinalFailureKeepsRunning` (le worker répond une erreur à toutes les tentatives : snapshot `failed`, journalise `statut_apres_echec=<statut>`) et `TestPauseJobUnreachableKeepsRunning` (worker injoignable, `Unavailable` : journalise `statut_worker_injoignable=<statut>`). Chaque test insère directement en base une sandbox `pausing` et une ligne `snapshots` `pause` `creating`.
2. Étends `testutil.FakeWorkerServer` avec `PauseSandbox` : des compteurs d’appels et d’effets par `snapshot_id`, une réponse perdue sur demande et une erreur injectée.
3. Écris `PauseSandboxArgs` et son worker sur le modèle de `CreateSandboxWorker.Work` : lire le statut, faire l’étape, écrire le statut après succès.
   - Point de départ : aucune route ne crée encore la ligne `pause` `creating` ni le statut `pausing`. Les tests les posent à la main, comme `startPause` le fera en 15.10.
   - Succès : après l’appel, une seule transaction passe le snapshot en `ready` (taille, version, format, CPU, noyau, `xsave`, `expires_at`) et fait `pausing -> paused`, sous garde.
   - Durée : `expires_at` vaut maintenant plus 7 jours, dans une constante nommée que 15.15 remplace par un réglage.
   - Garde sans effet : la sandbox a été supprimée entre-temps. Marque le snapshot `deleting` ; le job `expire_snapshots` de la tâche 15.15 l’efface.
4. Écris la dernière tentative du job : si le worker répond une erreur ou n’est pas atteint, remets la sandbox en marche ; sur un délai dépassé, ne change rien.
   - Erreur ou worker non atteint (`Unavailable`, connexion refusée) : snapshot `failed` et `pausing -> running`. 13.2 garantit qu’une pause échouée laisse la VM en marche.
   - `last_seen_at` : écris `last_seen_at = now()` dans la même écriture, avec une variante d’`UpdateStatus`. `ReconcileInventory` ne rafraîchit que `assigned|starting|running` ; sans cela, `ClaimLivenessExpired` réclamerait cette sandbox saine avant le heartbeat suivant.
   - Test : étends `TestPauseJobFinalFailureKeepsRunning`. Un passage de `ClaimLivenessExpired` juste après ne réclame pas la sandbox.
   - Délai dépassé : on ne sait pas si la VM a gelé. Ne change rien ; la passe de la tâche 15.9 rejouera le job.
   - Côté worker (13.8) : une capture en erreur Firecracker laisse la VM reprise sur place (`pausing -> running`). Un délai dépassé fait tenter une reprise sur place ; si elle échoue, le worker tue la VM et la sandbox passe `failed`.
   - Sandbox morte : le job rejoué par 15.9 reçoit `NotFound`, sa dernière tentative la remet `running`, puis la liveness la fait échouer.
   - Délais : deux variables à 45 s comme `createSandboxCallTimeout`, pour tenir sous `JobTimeout` (80 s).
   - Coupure : avec `MaxAttempts` 5 et 60 s de délais cumulés (retry_policy.go:11), une coupure de plus d’une minute doit laisser la sandbox saine.
5. Enregistre le job dans `NewRiverClient` (`river.AddWorker`, internal/app/orchestrator.go:33). Le banc de divergence utilise ce même client.
6. Le balayage de 12.9 supprime les lignes `creating` ou `deleting` vieilles de quelques minutes : exclus-en les lignes `kind = 'pause'`. Écris `TestStaleSweepIgnoresPauseLines` : une pause `creating` de dix minutes, dont la sandbox est `pausing`, survit à une passe (journalise `lignes_pause_apres_passe=<n>`).

### Où regarder

- [`internal/packages/orchestrator/create_sandbox_worker.go:96`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L96) : Work : lire le statut, une étape par tentative
- [`internal/packages/orchestrator/create_sandbox_worker.go:50`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L50) : JobTimeout : la borne que le job ne doit pas dépasser
- [`internal/packages/orchestrator/retry_policy.go:11`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/retry_policy.go#L11) : cinq essais, 60 s de délais cumulés
- [`internal/testutil/fakeworker.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L75) : le faux worker à étendre
- [`test/divergence/scenarios_lifecycle_test.go:21`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/scenarios_lifecycle_test.go#L21) : C1 : la réponse de création perdue, le modèle du premier test
- [`internal/app/orchestrator.go:33`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L33) : les river.AddWorker

Notions : Job River, Idempotence, Transition gardée.

### La preuve

```bash
echo "== job de pause"
go test -count=1 -v -tags integration -run '^(TestPauseJobReplaysAfterLostResponse|TestPauseJobFinalFailureKeepsRunning|TestPauseJobUnreachableKeepsRunning|TestStaleSweepIgnoresPauseLines)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (pause_appels|statut_apres_echec|statut_worker_injoignable|lignes_pause_apres_passe)='
```

Les quatre tests passent : la pause rejouée agit une seule fois côté worker, un échec ou un worker injoignable laisse la sandbox `running`, et le balayage de 12.9 ne touche pas une pause en cours.

Docker doit tourner.

- [ ] les quatre tests passent
- [ ] deux appels, un seul effet sur le worker
- [ ] un échec final laisse la sandbox en marche
- [ ] un worker injoignable ne coûte pas la sandbox
- [ ] le nettoyage ne touche pas une pause en cours
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `create_sandbox_worker.go` et le scénario C1 montrent le motif « réponse perdue, un seul boot » : transpose-le à la capture.
2. Idempotence : l’opération identifiée par une clé choisie à l’avance par l’appelant, et un serveur qui répond « déjà fait » à la même clé.
3. Si la garde `pausing -> paused` ne change rien, qu’est-il arrivé à la sandbox, et qui a maintenant la responsabilité des fichiers qui viennent d’être écrits ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’orchestrateur choisit-il l’identifiant du snapshot et l’écrit-il en base avant d’appeler le worker, plutôt que de laisser le worker le générer ?

- Si la réponse se perd, le job sait quel identifiant redemander : le worker répond « déjà fait » au lieu de refaire une capture.
- La ligne `creating` existe avant les fichiers : un crash à n’importe quel point laisse une trace que le reaper et l’inventaire savent lire.
- Un identifiant généré par le worker n’aurait de ligne en base qu’après la réponse : des fichiers qu’aucune ligne ne connaît seraient retirés comme orphelins.

</details>

## 15.9 Écrire le job de reprise et reprendre les oubliés

*1 h 45 ; après 15.8, 15.4, 15.3*

`resume_sandbox` est un job River rejouable. Une reprise réussie passe la sandbox `running` et supprime la ligne `pause` dans la même transaction : la pause suivante est acceptée. Une reprise refusée laisse la sandbox `paused` et le snapshot intact. Une sandbox restée `pausing` ou `resuming` depuis plus de 5 minutes voit son job rejoué.

Après une reprise, la ligne `pause` resterait `ready` et l’index unique de 15.1 refuserait la pause suivante : pause, reprise, pause échouerait. Et rien n’enregistre l’heure d’entrée dans `pausing` ou `resuming` : `last_seen_at` ne se met à jour que pour `assigned`, `starting` et `running` (repository_reconcile.go:159), d’où la colonne `status_changed_at` de 15.1.

### Le travail

1. Écris d’abord, dans `pause_job_test.go` : `TestResumeJobRefusedKeepsPaused` (le worker refuse avec `FailedPrecondition` : sandbox `paused`, snapshot intact, journalise `statut_apres_refus=<statut>`), `TestResumeJobConsumesThePause` (reprise réussie, puis une nouvelle ligne `pause` pour la même sandbox : journalise `deuxieme_pause=acceptee|refusee`) et `TestStalePausingIsRequeued` (une sandbox `pausing` depuis 6 minutes et une depuis 1 minute, une passe du reaper : journalise `jobs_reinseres_6min=<n> jobs_reinseres_1min=<n>`).
2. Étends `FakeWorkerServer` avec `ResumeSandbox` (compteurs, refus sur demande), puis écris `ResumeSandboxArgs` et son worker.
   - Départ : le statut est `resuming`, posé par `BeginResume` en 15.4. L’appel utilise `PlaceResume` pour trouver le détenteur.
   - Succès : une transaction fait `resuming -> running` avec `last_seen_at = now()`, car la reprise peut durer plus de 15 s et la liveness lit cette date avant le heartbeat suivant.
   - Ligne `pause` : supprime-la dans la même transaction. Le worker a retiré les fichiers (13.9) ; s’il les liste encore, le job d’orphelin de 15.7 les retire par `RemoveCheckpoint`, que 15.12 étend aux fichiers de pause.
3. Reprise en échec : `resuming -> paused` et le snapshot intact, ne détruis jamais le seul exemplaire d’un état. Le rejeu est sûr : `ResumeSandbox` sur une sandbox déjà en marche rend `OK` (15.5). Deux variables de délai à 45 s, comme `createSandboxCallTimeout`.
4. Ajoute au reaper (reap_sandbox.go) une passe qui ré-insère le job d’une sandbox en `pausing` ou `resuming` dont `status_changed_at` date de plus de 5 minutes.
   - Seuil et unicité : 5 minutes, comme `defaultSandboxCreateTimeout`, avec l’unicité par arguments de `RemoveOrphanArgs`. Les jobs étant rejouables, c’est sans danger.
   - Sortie anticipée : ajoute la nouvelle liste (`stalledPause`) à la condition de `Work`, à côté de `stalled` (créations bloquées) : `len(expired)+len(dead)+len(stalled)+len(stalledPause) == 0`, qui rend `nil` avant `InsertManyTx` et `Commit`. Sinon une passe qui ne trouve que des `pausing` ou `resuming` en retard est annulée avec sa transaction.
   - Test : `TestStalePausingIsRequeued` le voit, car aucune autre sandbox n’expire dans sa passe.
5. Enregistre `ResumeSandboxWorker` dans `NewRiverClient` (internal/app/orchestrator.go:33).

### Où regarder

- [`internal/packages/orchestrator/create_sandbox_worker.go:96`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L96) : Work : lire le statut, une étape par tentative
- [`internal/packages/sandbox/repository_reconcile.go:159`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L159) : last_seen_at ne se met à jour que pour assigned, starting et running
- [`internal/packages/orchestrator/remove_orphan_worker.go:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/remove_orphan_worker.go#L24) : unicité par arguments pour ne pas empiler les jobs
- [`internal/testutil/fakeworker.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L75) : le faux worker à étendre
- [`internal/app/orchestrator.go:33`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L33) : les river.AddWorker

Notions : Job River, Idempotence, Transition gardée.

### La preuve

```bash
echo "== job de reprise et passe du reaper"
go test -count=1 -v -tags integration -run '^(TestResumeJobRefusedKeepsPaused|TestResumeJobConsumesThePause|TestStalePausingIsRequeued)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (statut_apres_refus|deuxieme_pause|jobs_reinseres_6min)='
```

Les trois tests passent : une reprise refusée laisse la sandbox `paused`, une nouvelle pause est acceptée après une reprise, et une sandbox `pausing` de 6 minutes est rejouée alors qu’une de 1 minute ne l’est pas.

Docker doit tourner.

- [ ] les trois tests passent
- [ ] une reprise refusée laisse la pause intacte
- [ ] pause, reprise, pause est acceptée
- [ ] seul le pausing de 6 minutes est rejoué
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `create_sandbox_worker.go` : une étape par tentative, le statut n’est écrit qu’après le succès de l’étape.
2. Une opération rejouable : le même appel, deux fois, donne le même état final. Que doit répondre le worker à une reprise déjà faite ?
3. Que doit faire la passe du reaper d’une sandbox `pausing` dont le job a réussi entre-temps, mais dont la transaction de fin a été perdue ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la reprise supprime-t-elle la ligne `pause` dans la même transaction que `resuming -> running` ?

- Deux transactions séparées laisseraient une fenêtre où la sandbox tourne alors que sa ligne de pause est encore `ready` : un crash là bloque la pause suivante.
- L’index unique de 15.1 ne laisse qu’une pause vivante par sandbox : la ligne consommée doit sortir de l’index.
- Les fichiers sont déjà retirés par le worker (13.9) : une ligne qui les décrit encore mentirait.

</details>

## 15.10 Ouvrir pause et reprise par l’API

*1 h 45 ; après 15.9, 15.7*

`POST /api/sandboxes/{id}/pause` et `/resume` existent, lancent le job et rendent 202 ; la liste des sandboxes montre aussi les `paused` sans doublon ; `exec` sur une pause dit de la reprendre ; les refus sont typés avec un délai conseillé ; une deuxième pause après une reprise marche.

`listSandboxes` ne lit que ce que les workers listent (`ListRunningSandboxes`, http.go:393). Le worker liste déjà une `paused` (13.2 : `Snapshot()` la rend `PAUSED`), mais pas si son worker est injoignable : la base la fournit alors. Et `exec` répond 400 « sandbox not running » (http.go:551) sans dire à l’agent qu’il peut reprendre.

### Le travail

1. Écris d’abord `TestPauseResumeRoutes` dans `http_pause_test.go` (tag `integration`), avant tout code de route.
   - Montage : `testutil.SetupPostgres` et `SetupRiverClient` comme `newReapEnv`, et `NewHTTPHandlers` avec un vrai pool. Les routes ouvrent une transaction, et le modèle `http_exec_test.go` n’a ni pool ni River.
   - Journal : une ligne `route <cas> -> <code>` par cas, avec le code seul (`route resume_holder_inactive -> 503`).
   - Pause : `pause_running` 202, `pause_paused` 200, `pause_pending` 409, `pause_worker_inactive` 503.
   - Reprise : `resume_running` 200, `resume_holder_inactive` 503 avec `Retry-After`.
   - `exec_on_paused` : 409 avec un message qui nomme `resume`.
   - `list_pausing_once` : le nombre de fois qu’une sandbox `pausing` apparaît dans la liste, attendu 1.
   - L’en-tête `Retry-After` et le message de `exec` se vérifient avec `t.Errorf`, pas dans le journal.
2. Écris `startPause(ctx, tx, sandbox)` dans le paquet `orchestrator` ; la route de pause l’appelle.
   - Worker de la sandbox non actif : `ErrWorkerUnreachable`.
   - Worker qui annonce `xsave` faux : `ErrSnapshotIncompatible` (15.3). Une pause qu’aucun worker ne saurait reprendre ne doit pas geler la VM (non vérifié ici, sans KVM).
   - Sinon, dans la transaction : `UpdateStatus(pausing, running)`, la ligne `snapshots` `pause` `creating`, puis le job.
   - La tâche 15.16, facultative, y fait aussi appeler le reaper de TTL.
3. Dans `Routes()` (http.go:52), ajoute `POST /{id}/pause` et `POST /{id}/resume`, avec le même contrôle d’appartenance que `deleteSandbox` : 404 si la sandbox est à un autre.
   - Corps de `resume` : facultatif, `{"ttl":900}` donne la nouvelle échéance, sinon le TTL d’origine. Un `ttl` au-dessus de `SANDBOX_MAX_TTL` rend 400 par la fonction de plafond de 3.4, si tu l’as faite.
   - Ordre de `resume` : lis d’abord le statut. `running` rend 200 et `resuming` 202, sans `PlaceResume`.
   - Pour une `paused` seulement : `PlaceResume` (15.3), puis `BeginResume(ctx, id, ttl)` (15.4) et l’insertion du job, dans une transaction.
4. Fixe les codes de réponse des deux routes.
   - 202 : le job est lancé ou déjà en cours.
   - 200 : c’est déjà fait (`paused` pour une pause, `running` pour une reprise). Un agent peut ainsi appeler `resume` avant chaque session sans erreur.
   - 409 : l’état interdit l’opération (`pending`, `cleanup_pending`, états terminaux).
   - Occupé ou injoignable : 503, jamais 409. Un agent qui lit 409 comme « déjà fait » abandonnerait à tort.
5. Pour les trois refus de la tâche 15.3, le corps est du JSON `{"error_code":"worker_unreachable|worker_full|snapshot_incompatible","message":"..."}` avec `Retry-After: 30` pour `worker_unreachable` et `worker_full`, et sans `Retry-After` pour `snapshot_incompatible` (17.8 la rend non réessayable). Le reste de l’API garde ses erreurs en texte : une tâche de l’étape 17 les uniformise, ne l’étends pas ici.
6. Dans `listSandboxes` et dans `exec`, prends en compte les sandboxes `paused`.
   - Liste : ajoute les `paused` (et `pausing`, `resuming`) que rend `ListByUserID` (filtre sur ce statut : il rend tous les statuts, sans borne), puis dédoublonne par `id`.
   - `pausing`, `resuming` et `paused` : le worker les liste déjà (13.2) ; l’ajout par `ListByUserID` couvre le worker injoignable, d’où le dédoublonnage.
   - `exec` sur une `paused` : 409 avec `paused: resume it first`, au lieu du 400.
   - Pas de reprise automatique par `exec` : elle rendrait `running` une sandbox que l’agent n’a pas demandé de reprendre, et lui ferait perdre sa pause.
7. Prépare le banc d’essai avant la preuve sur un vrai worker.
   - `~/fire2-essai.sh` (1.8) applique la migration de 15.1 (colonnes `kind` et `status_changed_at`), redéploie le worker et relance l’API. Sans la migration, `POST /pause` rend 500.
   - Les tâches 15.13, 15.15 et 15.16 ajoutent leurs migrations : relance alors la même commande.
   - Ne lance jamais `make orchestrator-deploy` : il vise la production.

### Où regarder

- [`internal/packages/orchestrator/http.go:52`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L52) : Routes() : où brancher les deux routes
- [`internal/packages/orchestrator/http.go:393`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L393) : la liste ne lit que les workers ; une pause dont le worker est injoignable n’y est pas
- [`internal/packages/orchestrator/http.go:429`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L429) : deleteSandbox : le modèle d’une route à transition gardée et à job
- [`internal/packages/orchestrator/http.go:551`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L551) : exec sur un statut autre que running
- [`internal/packages/orchestrator/http.go:236`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L236) : le Retry-After de 30 s existant
- [`internal/packages/sandbox/repository_postgres.go:17`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L17) : Repository, dont ListByUserID

Notions : Transition gardée, Job River.

### La preuve

```bash
echo "== contrats HTTP"
go test -count=1 -v -tags integration -run '^TestPauseResumeRoutes$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| route '
echo "== pause et reprise sur un vrai worker"
statut() { f2 api GET /api/sandboxes/$1 | head -1 | jq -r .status; }
attendre() { for _ in $(seq 120); do [ "$(statut $1)" = "$2" ] && return 0; sleep 0.5; done; return 1; }
reprendre() { f2 api POST /api/sandboxes/$1/resume '{"ttl":600}' | tail -1; attendre $1 running; }
ID=$(f2 new)
f2 run "$ID" 'echo avant-pause > /home/user/note.txt; echo ecrit'
f2 api POST /api/sandboxes/$ID/pause | tail -1
attendre "$ID" paused
echo "statut_apres_pause=$(statut "$ID")"
echo "liste_contient_paused=$(f2 api GET /api/sandboxes | head -1 | jq --arg id "$ID" '[.. | objects | select(.id? == $id and .status? == "paused")] | length')"
echo "resume_ms=$(f2 ms reprendre "$ID" | sed -n 's/^ms=//p')"
[ "$(f2 run "$ID" 'cat /home/user/note.txt' | head -1)" = avant-pause ] && echo fichier_apres_reprise=intact || echo fichier_apres_reprise=perdu
f2 api POST /api/sandboxes/$ID/pause | tail -1
attendre "$ID" paused
echo "deuxieme_pause=$(statut "$ID")"
f2 clean
```

Le test des routes passe, dont le refus 503 quand le détenteur est inactif. Sur le vrai worker, la sandbox passe `paused`, apparaît dans la liste, revient `running` et relit son fichier, puis se remet en pause.

Docker doit tourner pour le test de routes. Le vrai worker n’est nécessaire que pour la suite de la commande : un orchestrateur d’essai et un worker KVM avec les étapes 13 et 14 (`export API_HOST=...`, `source ../fire2-roadmap/outils/f2.sh`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les contrats HTTP passent
- [ ] reprise refusée en 503 quand le détenteur est inactif
- [ ] la liste ne double pas une sandbox en cours de pause
- [ ] la sandbox passe paused après la demande
- [ ] la liste montre la pause
- [ ] le fichier est intact après la reprise
- [ ] une deuxième pause marche après la reprise

<details><summary>Trois indices</summary>

1. `deleteSandbox` (http.go:429) est le modèle : lecture, contrôle d’appartenance, transaction qui change le statut et insère le job, 202.
2. Une route idempotente répond selon l’état trouvé, pas selon l’action demandée : écris le tableau état -> code avant le handler.
3. La liste lit les workers en parallèle avec un délai chacun : que doit-elle faire d’un worker injoignable pour les pauses qu’il détient, qui sont déjà en base ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `resume` sur une sandbox déjà `running` rend 200 plutôt que 409 ?

- Un agent qui rouvre une session ne sait pas si la sandbox est en pause : appeler `resume` d’abord doit toujours être sûr.
- Une opération dont le résultat voulu est déjà vrai réussit, c’est ce qui la rend rejouable sans état à connaître.
- 409 reste pour les vrais conflits (reprendre une sandbox en cours de suppression), et un client qui lit 409 comme « déjà fait » s’y tromperait.

</details>

## 15.11 Garder un snapshot avec mémoire par gRPC

*1 h 30 ; après 15.10, 14.9*

Le worker répond à `KeepSnapshot` : il garde un snapshot avec mémoire d’une sandbox en marche ou suspendue, qui repart dans l’état où elle était. Un second appel avec le même `snapshot_id` ne refait rien.

L’étape 14 garde un snapshot par des fonctions que seul l’hôte appelle : `worker.proto` ne sait pas en garder un. Sans cet appel, la route de 15.13 n’a rien à demander au worker.

### Le travail

1. Écris d’abord `TestKeepSnapshotRPC` dans `internal/packages/worker/keep_grpc_test.go` (modèle : `pause_grpc_test.go` de 15.5, avec `sandboxManagerStub`). Il journalise `rpc <cas> -> <code>` : `keep_running` `OK`, `keep_paused` `OK`, `keep_twice` `OK` (et `keep_effets=1`), `keep_unknown` `NotFound`, `keep_bad_id` `InvalidArgument`, puis, chacun sur sa propre ligne de log, `origine_apres_keep_running=<état>` et `origine_apres_keep_paused=<état>`, où `<état>` s’écrit en minuscules sans le préfixe `SANDBOX_STATE_` (`running` ou `paused`) : l’état de la sandbox après l’appel doit être celui d’avant.
2. Dans `worker.proto`, ajoute `KeepSnapshot` (sandbox, snapshot), puis branche-le dans le worker.
   - Réponse : `snapshot_id`, `size_bytes`, `fc_version`, `state_format`, `cpu_model`, `host_kernel` et `xsave`, comme `PauseSandbox`.
   - Régénère avec `make proto`, puis ajoute la méthode à `SandboxManager`, `WorkerService` et `WorkerGRPCServer`, avec `checkSandboxID` et les mêmes codes qu’en 15.5.
   - Worker sans `xsave` : `FailedPrecondition` avant de geler la VM, comme en 15.5.
   - Disque sans place pour la mémoire plus la réserve de 13.5 : `ResourceExhausted`, lui aussi avant le gel.
3. Dans le gestionnaire, écris la méthode qui garde le snapshot.
   - Sandbox suspendue : l’opération de 14.2 qui garde un snapshot. Sandbox en marche : `Pause` (13.1), la même opération, puis `Resume`. Un échec ne laisse jamais la sandbox suspendue.
   - Chaque capture s’écrit sous un nom neuf, jamais sur un fichier lié par un lien dur (13.5).
   - Ajoute `TestKeepAfterPauseResumePauseKeepsTheFirstSnapshot` : pause, reprise, deuxième pause, puis le premier snapshot reste lisible et re-clonable. Il se vérifie par `t.Errorf`, sans nouvelle ligne de journal.
   - Le balayage de 14.9 s’applique : un snapshot qu’il refuse rend `FailedPrecondition` et laisse la sandbox dans son état d’avant (non couvert par la preuve).
   - Dans `docs/pause-orchestrateur.md`, écris ce que voit un `exec` pendant ce gel. Décide aussi si le snapshot gardé reste utilisable quand la reprise de l’origine échoue après la garde.
4. Mets à jour `sandboxManagerStub`, `FakeVMs`, `SimWorker` et `FakeWorkerServer` (des compteurs d’appels et d’effets par `snapshot_id`), puis vérifie que `go vet -tags integration ./...` compile.

### Où regarder

- [`internal/packages/worker/grpc_client.go:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L24) : WorkerGRPCServer : il embarque UnimplementedWorkerServiceServer
- [`internal/packages/worker/sandbox.go:14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L14) : SandboxManager : l’interface à étendre
- [`internal/testutil/fakeworker.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L75) : le faux worker à étendre
- [`test/divergence/fakevms.go:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/fakevms.go#L39) : FakeVMs, à étendre

Notions : Idempotence.

### La preuve

```bash
echo "== garder un snapshot avec mémoire"
go test -count=1 -v -run '^TestKeepSnapshotRPC$' ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (rpc|keep_effets|origine_apres_keep_running|origine_apres_keep_paused)'
echo "== tout ce qui simule le worker compile"
go vet -tags integration ./test/... ./internal/... >/dev/null 2>&1 && echo vet_integration=ok || echo vet_integration=casse
```

Le test passe : une garde rejouée n’a qu’un effet, la sandbox repart dans l’état d’avant, et tout le dépôt compile avec le tag `integration`.

Pas de Docker : les tests utilisent le faux gestionnaire du worker.

- [ ] le test passe
- [ ] une garde rejouée n’a qu’un effet
- [ ] une sandbox en marche le reste après la garde
- [ ] une sandbox suspendue le reste après la garde
- [ ] tout compile avec le tag integration

<details><summary>Trois indices</summary>

1. `grpc_client.go` et `pause_grpc_test.go` (15.5) : la validation d’identifiant, la traduction des erreurs en codes gRPC, le test de rejeu.
2. Idempotence par clé choisie à l’avance par l’appelant : qu’est-ce qui, sur le disque du worker, dit « cette garde existe déjà » ?
3. Pendant le gel d’une sandbox en marche, que voit un `exec`, et que vaut le snapshot gardé si la reprise de l’origine échoue ensuite ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `KeepSnapshot` ne doit-il jamais laisser la sandbox suspendue quand la garde échoue ?

- L’orchestrateur ne change pas le statut pendant une garde : une sandbox restée suspendue en secret serait `running` en base et refuserait tous les `exec`.
- Le worker ne sait pas si l’appelant réessaie : l’état de départ est la seule chose qu’il peut rendre sûrement.
- La pause de 15.8 suit la même règle : un échec laisse la VM en marche.

</details>

## 15.12 Retirer et lister les snapshots gardés

*1 h 15 ; après 15.11*

`RemoveCheckpoint` retire aussi les fichiers d’un snapshot gardé, et le heartbeat liste ces snapshots avec `kind = memory` et leur taille.

Sans l’inventaire de 15.6, la règle « perdus » de 15.7 déclarerait perdue chaque ligne `memory` que 15.13 écrit. Et sans retrait, un snapshot gardé garde sa mémoire sur le disque du worker pour toujours.

### Le travail

1. Écris d’abord `TestRemoveCheckpointRemovesKeptFiles` (`keep_remove_test.go`, journalise `fichiers_restants_apres_retrait=<n>`) et `TestHeartbeatListsKeptSnapshots` (`monitoring_snapshots_test.go`, journalise `snapshots_gardes_dans_heartbeat=<n>` ; avec un seul snapshot gardé, `<n>` vaut 1), dans le paquet `worker`. Ils sont rouges.
2. `RemoveCheckpoint` (12.9) retire aussi les fichiers d’un snapshot gardé, `NotFound` toujours compté comme retrait confirmé.
3. Fais que `RemoveCheckpoint` retire aussi les fichiers de pause, repérés par le `snapshot_id` écrit dans la marque (13.3, 15.5).
   - Il n’arrête pas la VM et ne touche pas à son volume.
   - C’est l’appel du job d’orphelin de 15.7 pour une sandbox qui tourne dont les fichiers de pause sont restés (reprise réussie, worker tombé avant l’effacement).
   - Étends `TestRemoveCheckpointRemovesKeptFiles` à ce cas : une sandbox `RUNNING` et des fichiers de pause orphelins.
   - Journal, une ligne chacun : `fichiers_pause_restants=<n>` et `vm_apres_retrait_pause=<état>`, où `<état>` s’écrit en minuscules sans le préfixe `SANDBOX_STATE_` (par exemple `running`).
4. `Snapshots()` (15.6) liste aussi les snapshots gardés, avec `kind = memory` et leur taille. Un snapshot gardé à la main à l’étape 14 n’a pas de ligne en base : une fois listé, 15.7 le retire comme orphelin. Retire tes essais avant, ou garde-les hors du worker d’essai (14.2 note leur dossier dans `docs/clones.md`, section `Dossier des snapshots gardés`).
5. Vérifie que `TestKeepSnapshotRPC` (15.11) reste vert et que `go vet -tags integration ./...` compile.

### Où regarder

- [`internal/packages/worker/monitoring.go:250`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L250) : où l’inventaire est mis dans le heartbeat
- [`test/divergence/fakevms.go:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/fakevms.go#L39) : FakeVMs, à étendre

Notions : Inventaire du heartbeat, Ressource orpheline.

### La preuve

```bash
echo "== retirer et lister"
go test -count=1 -v -run '^(TestRemoveCheckpointRemovesKeptFiles|TestHeartbeatListsKeptSnapshots)$' ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (fichiers_restants_apres_retrait|fichiers_pause_restants|vm_apres_retrait_pause|snapshots_gardes_dans_heartbeat)='
echo "== tout ce qui simule le worker compile"
go vet -tags integration ./test/... ./internal/... >/dev/null 2>&1 && echo vet_integration=ok || echo vet_integration=casse
```

Les deux tests passent : le retrait ne laisse aucun fichier, le heartbeat liste le snapshot gardé, et tout le dépôt compile avec le tag `integration`.

Pas de Docker : les tests utilisent le faux gestionnaire du worker.

- [ ] les deux tests passent
- [ ] le retrait vide le dossier
- [ ] il ne reste aucun fichier de pause
- [ ] la VM tourne encore après le retrait
- [ ] le heartbeat liste le snapshot gardé
- [ ] tout compile avec le tag integration

<details><summary>Trois indices</summary>

1. `monitoring.go:250` : où `Snapshots()` (15.6) se retrouve dans le heartbeat.
2. `RemoveCheckpoint` de 12.9 : `NotFound` compte déjà comme un retrait confirmé.
3. Comment le heartbeat distingue-t-il une pause, qui se consomme à la reprise, d’un snapshot gardé, qui sert plusieurs fois, pour que le job d’orphelin et `RemoveCheckpoint` ne se trompent pas ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le heartbeat doit-il distinguer une pause d’un snapshot gardé ?

- Une pause se consomme à la reprise (13.9) : ses fichiers disparaissent et sa ligne `pause` aussi.
- Un snapshot gardé sert à plusieurs clones : il ne doit partir que sur ordre ou à l’échéance.
- Le genre listé dans le heartbeat est ce qui permet à l’orchestrateur et au job d’orphelin d’appliquer la bonne règle.

</details>

## 15.13 Garder l’état d’une sandbox avec sa mémoire par l’API

*1 h 45 ; après 15.11, 15.12*

`POST /api/sandboxes/{id}/checkpoints` avec `{"memory":true}` garde l’état d’une sandbox `running` ou `paused`, mémoire comprise, sur son worker. Une seule capture à la fois par sandbox, pause comprise.

Aucun appel d’API ne garde une mémoire : l’étape 14 le fait sur l’hôte seulement, et le checkpoint de 12.7 ne garde que le disque. Et rien n’arrête deux captures simultanées sur le même volume.

### Le travail

1. Écris d’abord `TestMemoryCheckpointRoutes` dans `http_snapshot_test.go` (tag `integration`, même montage que `TestPauseResumeRoutes`). Il journalise `route <cas> -> <code>` : `memory_running` 200, `memory_paused` 200, `memory_busy` 503 (une capture déjà `creating` pour la sandbox) et `pause_during_capture` 503. Les 200 sont ceux de ton checkpoint disque de 12.7 : adapte-les s’il rend 201. Le test échoue avant la tâche : la route ignore `memory` et les captures se chevauchent.
2. Écris la migration : un index unique partiel sur `snapshots(sandbox_id) WHERE state = 'creating'`, et la colonne `network` (`TEXT NOT NULL DEFAULT 'off'`).
   - Index : une seule capture en cours par sandbox, tous `kind` confondus. Le conflit d’unicité devient 503 avec `Retry-After` dans la route de checkpoint et dans `startPause` (15.10) : « occupé », jamais 409.
   - `network` : copié de la sandbox à la capture, comme `image` en 12.6. Un clone en a besoin (15.14) quand l’origine n’existe plus.
   - Réponse : ajoute `kind` et `size_bytes` à `GET /api/snapshots/{id}`.
3. Dans la route de checkpoint (12.7), accepte `{"memory":true}`. Sans ce champ, le checkpoint reste disque seul.
   - Le nom `memory` est imposé par la preuve de cette tâche, par celle de 15.14 et par la démo de 15.17.
   - Refus : 400 si la sandbox n’est ni `running` ni `paused`, comme en 12.7 (adapte le cas de `TestCheckpointSandboxRoute`, qui n’acceptait que `running`) ; 503 `worker_unreachable` si son worker n’est pas actif.
   - Déroulé, synchrone comme en 12.7 : ligne `creating` (`kind = 'memory'`, `expires_at` à maintenant plus 7 jours), `KeepSnapshot` (15.11) avec un délai de 45 s, puis `ready` avec les métadonnées.
   - Comme `startPause`, refuse avant l’appel un worker dont `xsave` est faux : 503 `snapshot_incompatible`. `FailedPrecondition` du worker (secret trouvé par 14.9) : la ligne passe `failed` et la réponse est 422.
   - `ResourceExhausted` du worker (disque trop petit, 15.11) : la ligne passe `failed` et la réponse est 503 `worker_full` avec `Retry-After`.
   - Réponse perdue : la ligne reste `creating`, et le balayage de 12.9 la rejoue.
   - Écris dans `docs/pause-orchestrateur.md` le nombre maximal de snapshots `memory` gardés par compte, comme le plafond de pauses de 15.1.
   - Sans ce plafond, des snapshots oubliés remplissent le disque du worker avant l’échéance de 15.15.
4. Applique les migrations et redéploie comme au dernier pas de 15.10 (`~/fire2-essai.sh`, jamais `make orchestrator-deploy`), puis joue la preuve. `DELETE /api/snapshots/{id}` (12.9) retire un snapshot `memory` par `RemoveCheckpoint`, qui connaît ses fichiers depuis 15.12.

### Où regarder

- [`internal/packages/orchestrator/http.go:52`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L52) : Routes() : où se branche la route de checkpoint de 12.7
- [`internal/packages/orchestrator/http.go:233`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L233) : respondCancelled : 503 seulement pour cluster plein, sinon 502

Notions : Transition gardée.

### La preuve

```bash
echo "== contrats HTTP"
go test -count=1 -v -tags integration -run '^TestMemoryCheckpointRoutes$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| route '
echo "== garder la mémoire"
ID=$(f2 new '{"runtime":"node","ttl":900}')
R=$(f2 api POST /api/sandboxes/$ID/checkpoints '{"memory":true}')
echo "garde_http=$(tail -1 <<<"$R" | sed 's/^http=//')"
SNAP=$(head -1 <<<"$R" | jq -r '.snapshot_id // empty')
echo "snapshot=$(f2 api GET /api/snapshots/$SNAP | head -1 | jq -r '"\(.state // .status) \(.kind)"')"
echo "taille_ok=$(f2 api GET /api/snapshots/$SNAP | head -1 | jq -r 'if (.size_bytes // 0) > 0 then "oui" else "non" end')"
echo "== le cas qui doit échouer"
R=$(f2 api POST /api/sandboxes/00000000-0000-0000-0000-000000000000/checkpoints '{"memory":true}')
echo "checkpoint_inconnu=$(tail -1 <<<"$R" | sed 's/^http=//')"
f2 api DELETE /api/snapshots/$SNAP | tail -1
f2 clean
```

Le test des routes passe. Sur le vrai worker, la capture rend un snapshot `ready` de genre `memory` et de taille non nulle. Un checkpoint demandé pour une sandbox inconnue rend 404.

- Docker doit tourner pour le test de routes.
- Pour la suite, il faut un orchestrateur d’essai et un worker KVM avec les étapes 12 à 14 et les tâches 15.11 et 15.12, sur un processeur avec `xsave` (`grep -c -w xsave /proc/cpuinfo` rend au moins 1).
- Non vérifié ici : le code rendu par ton checkpoint de 12.7 pour une sandbox inconnue (404 attendu).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les contrats HTTP passent
- [ ] la capture rend 200 ou 201
- [ ] le snapshot gardé est prêt et porte une mémoire
- [ ] le snapshot a une taille
- [ ] un checkpoint sur une sandbox inconnue est refusé

<details><summary>Trois indices</summary>

1. `Routes()` (http.go:52) et la route de checkpoint de 12.7 : où lire `memory` et où poser la ligne `creating`.
2. Un index unique partiel peut servir de verrou logique : « au plus un `creating` par sandbox » sans aucun verrou applicatif.
3. Une capture déjà en cours : que doit voir l’agent, et dans quel code HTTP, pour ne pas abandonner ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une capture déjà en cours rend-elle 503 et non 409 ?

- Un agent qui lit 409 comme « déjà fait » abandonnerait à tort : « occupé » doit dire de réessayer.
- `Retry-After` donne le délai conseillé, comme pour le cluster plein.
- L’index unique partiel arbitre la course sans verrou applicatif : le second insert échoue, la route traduit l’échec en 503.

</details>

## 15.14 Lancer un clone depuis un snapshot avec mémoire

*1 h 45 ; après 15.13*

`POST /api/sandboxes` avec `from` vers un snapshot `memory` lance un clone, par le chemin de l’étape 14, sur le worker qui détient le snapshot, avec sa place comptée. Un refus est un 404, un 409 ou un 503 typé, jamais un 502.

`from` (12.8) ne rouvre que le disque. Et un refus qui n’est pas « cluster plein » sort en 502 (`respondCancelled`, http.go:233), alors qu’un détenteur inactif, plein ou incompatible mérite un 503 typé.

### Le travail

1. Écris d’abord `TestMemoryCloneRoutes` dans `http_snapshot_test.go` (même montage que `TestMemoryCheckpointRoutes`). Il journalise `route <cas> -> <code>` : `clone_unknown` 404, `clone_not_ready` 409, `clone_holder_inactive` 503, `clone_holder_full` 503 et `clone_incompatible` 503 avec `error_code`. Le test échoue avant la tâche : un clone refusé rend 502.
2. Dans `createSandbox` (http.go:101), traite un `from` qui vise un snapshot `memory`.
   - Lis le snapshot avant d’insérer la ligne : 404 s’il est inconnu ou étranger, 409 s’il n’est pas `ready`.
   - Appelle ensuite `PlaceResume` (15.3) sur les candidats (`buildCandidates`). Un détenteur inactif, plein ou incompatible rend 503 avec `error_code` (et `Retry-After`, sauf pour `snapshot_incompatible`), sans ligne à nettoyer.
   - `network` : le worker applique la marque du snapshot (14.4). L’orchestrateur écrit dans la ligne du clone le `network` de la ligne `snapshots` (15.13), sans 400 : le `GET` d’un clone de sandbox `off` rend `off`, même si l’origine a été supprimée.
   - Garde `source_snapshot_id` et le `worker_id` de 12.8 : `stepAssign` appelle `AssignWorker` sur ce seul worker, donc la place est comptée sous verrou.
3. Côté worker, le champ de `CreateSandboxRequest` qui porte l’identifiant du snapshot depuis 12.8 sert aussi ici ; ajoute-lui le `kind`. `Create` rouvre le disque pour un `checkpoint` (12.8) et passe par la restauration d’un clone de 14.3 pour un `memory` (uid neuf, netns de l’étape 6, remise à l’heure de 13.12). Le snapshot reste après le clone et peut servir plusieurs fois.
4. Applique les migrations et redéploie comme au dernier pas de 15.10 (`~/fire2-essai.sh`, jamais `make orchestrator-deploy`), puis joue la preuve : garde l’état d’une sandbox qui a un compteur en marche, lance le clone et compare.

### Où regarder

- [`internal/packages/orchestrator/http.go:101`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L101) : createSandbox : où lire `from`
- [`internal/packages/orchestrator/create_sandbox_worker.go:191`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L191) : stepAssign : le chemin d’un worker déjà posé
- [`internal/packages/orchestrator/http.go:233`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L233) : respondCancelled : 503 seulement pour cluster plein, sinon 502
- [`proto/worker/v1/worker.proto:29`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L29) : CreateSandboxRequest
- [`internal/packages/sandbox/repository_postgres.go:177`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L177) : AssignWorker : le contrôle des places, toujours appliqué

Notions : Affinité, Compatibilité d’un snapshot.

### La preuve

```bash
echo "== contrats HTTP"
go test -count=1 -v -tags integration -run '^TestMemoryCloneRoutes$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| route '
echo "== garder puis cloner, mémoire comprise"
vu() { f2 run "$1" 'curl -s --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:8080/' | head -1; }
m() { sed 's/.*motif=//' <<<"$1"; }
n() { sed -n 's/^compteur=\([0-9]*\) .*/\1/p' <<<"$1"; }
ID=$(f2 new '{"runtime":"node","image":"dev","ttl":900}')
f2 run "$ID" "echo $(base64 -w0 test/pause/motif.py) | base64 -d > /tmp/motif.py" >/dev/null
f2 api POST /api/sandboxes/$ID/processes '{"command":["python3","/tmp/motif.py"],"tag":"web"}' | tail -1
a=$(vu "$ID"); echo "avant $a"
R=$(f2 api POST /api/sandboxes/$ID/checkpoints '{"memory":true}')
echo "garde_http=$(tail -1 <<<"$R" | sed 's/^http=//')"
SNAP=$(head -1 <<<"$R" | jq -r '.snapshot_id // empty')
echo "snapshot=$(f2 api GET /api/snapshots/$SNAP | head -1 | jq -r '"\(.state // .status) \(.kind)"')"
CLONE=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$SNAP\"}")
c=$(vu "$CLONE"); echo "clone $c"
o=$(vu "$ID"); echo "origine $o"
echo "motif_clone_identique=$([ -n "$(m "$a")" ] && [ "$(m "$a")" = "$(m "$c")" ] && echo oui || echo non)"
echo "compteur_clone_continue=$([ -n "$(n "$a")" ] && [ "$(n "$c")" -ge "$(n "$a")" ] && [ "$(n "$o")" -gt "$(n "$c")" ] && echo oui || echo non)"
echo "== le cas qui doit échouer"
R=$(f2 api POST /api/sandboxes '{"runtime":"node","from":"00000000-0000-0000-0000-000000000000"}')
echo "clone_sans_snapshot=$(tail -1 <<<"$R" | sed 's/^http=//')"
X=$(head -1 <<<"$R" | jq -r '.id // empty' 2>/dev/null); [ -n "$X" ] && f2 rm "$X"
f2 api DELETE /api/snapshots/$SNAP | tail -1
f2 clean
```

Le test des routes passe. Sur le vrai worker, le clone relit le même `motif` que l’origine (la mémoire est restaurée, pas relue d’un disque) et son compteur continue sans repartir de zéro, pendant que l’origine continue. Un clone depuis un snapshot inconnu rend 404.

- Docker doit tourner pour le test de routes.
- Pour la suite, il faut un orchestrateur d’essai et un worker KVM avec les étapes 12 à 14 et les tâches 15.11, 15.13 et 15.12, sur un processeur avec `xsave` (`grep -c -w xsave /proc/cpuinfo` rend au moins 1), sinon la restauration échoue (lecture du code, non essayée ici sans KVM).
- Les étapes 8 et 9 fournissent les processus de fond et l’image `dev`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les contrats HTTP passent
- [ ] le snapshot gardé est prêt et porte une mémoire
- [ ] le clone relit le motif de la mémoire de l’origine
- [ ] le compteur du clone continue, celui de l’origine aussi
- [ ] un clone depuis un snapshot inconnu est refusé

<details><summary>Trois indices</summary>

1. `createSandbox` (http.go:101) et `stepAssign` (create_sandbox_worker.go:191) : où `from` de 12.8 passe déjà, et ce que `PlaceResume` ajoute avant l’insertion de la ligne.
2. Un index unique partiel peut servir de verrou logique : « au plus un `creating` par sandbox » sans aucun verrou applicatif.
3. Si le détenteur du snapshot est plein ou n’a plus le même noyau, que doit voir celui qui demande un clone, et dans quel code HTTP ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un snapshot `memory` peut-il servir à plusieurs clones, alors qu’une pause ne se reprend qu’une fois ?

- Une reprise consomme les fichiers de pause (13.9) : la mémoire est chargée dans un Firecracker neuf qui l’utilise telle quelle.
- Un snapshot gardé (14.2) est une copie à part : chaque clone en part sans la modifier, il reste jusqu’au `DELETE` ou à l’expiration.
- Il occupe donc le disque du worker tant qu’on ne l’efface pas : c’est le rôle de l’échéance de 15.15.

</details>

## 15.15 Faire expirer les snapshots

*1 h 15 ; après 15.13*

Chaque snapshot a une échéance (7 jours par défaut) et un job périodique `expire_snapshots` fait expirer les échus : une pause échue arrête sa sandbox, un checkpoint ou un snapshot avec mémoire échu est retiré du worker puis sa ligne est supprimée. Le même job efface les lignes `deleting` laissées par 15.8. Une reprise et une expiration simultanées n’ont qu’un gagnant.

Un snapshot occupe un volume thin et un fichier de mémoire sur le disque d’un worker, et `AssignWorker` ne compte que des sandboxes (repository_postgres.go:205). Sans échéance, des pauses oubliées remplissent le pool, et créer une sandbox échoue sans raison visible. L’échéance borne la durée, pas le nombre par compte : ce plafond n’est pas posé ici.

**Avant de commencer, parie.** Le job passe toutes les minutes et la rétention est de 7 jours : au plus combien de temps entre l’échéance d’une pause et son retrait du worker, quand le worker répond ?

### Le travail

1. Écris d’abord trois tests dans `internal/packages/orchestrator/snapshot_expiry_test.go` : `TestExpiredPauseIsRemovedOnce` (échéance passée : le worker reçoit un seul `RemoveSandbox`, journalise `expiration_retraits_worker=<n>`, la sandbox finit `stopped` sans ligne `pause`), `TestResumeRacesExpiry` (une reprise et le job d’expiration lancés ensemble, vingt fois : exactement un gagne à chaque fois, journalise `course_reprise_expiration=un_gagnant`) et `TestExpiredSnapshotsAreErased` (un checkpoint échu, un snapshot `memory` échu et une ligne `pause` `deleting` disparaissent en une passe, journalise `lignes_apres_passe=<n>`).
2. Deux réglages dans `internal/app/config.go`, à côté de `SandboxReaperInterval` : `SNAPSHOT_RETENTION` (7 jours, elle remplace la constante de 15.8 et de 15.13) et `SNAPSHOT_SWEEP_INTERVAL` (1 minute). Aucun n’a de valeur qui désactive ou rend infini : un job éteint par défaut garde tout pour toujours. Une ligne `checkpoint` de 12.7 n’a pas d’`expires_at` : pose-le dans la route de checkpoint, et remplis les lignes existantes dans une migration.
3. Écris le job périodique `expire_snapshots`, comme `ReapSandboxWorker` (reap_sandbox.go:58), sur sa propre file à `MaxWorkers` 1 comme `ReapSandboxQueue`.
   - Enregistrement : dans `NewRiverClient` (`river.AddWorker` et `PeriodicJobs`, internal/app/orchestrator.go:33 et :58), à `SNAPSHOT_SWEEP_INTERVAL`.
   - Pause échue, dans une transaction : `UPDATE sandboxes SET status = 'cleanup_pending' WHERE status = 'paused' AND id IN (...)`. Cette garde arbitre la course avec `BeginResume`.
   - Même transaction : insère le job de nettoyage avec la cible `stopped` (`cleanupParams(id, StatusStopped)`, comme le reaper). Le nettoyage de 15.2 retire alors la sandbox et sa ligne.
4. Pour un checkpoint ou un snapshot `memory` échu, passe `ready -> deleting`, puis supprime-le comme le fait `DELETE /api/snapshots/{id}`.
   - Ne passe pas en `deleting` si une sandbox en cours de création référence encore le snapshot.
   - Suppression : la fonction de `DELETE /api/snapshots/{id}` (12.9), c’est-à-dire `RemoveCheckpoint` sur le worker (`NotFound` compté comme confirmé), puis la ligne.
   - Worker injoignable : la ligne reste `deleting`, et le balayage de 12.9 la rejoue.
   - Le même job supprime les lignes `pause` `deleting` laissées par 15.8.
   - Il supprime aussi les lignes `pause` `ready`, `failed` ou `lost` dont la sandbox est terminale (`stopped`, `failed`, `cleaned_up`) : le nettoyage de 15.2 aurait dû les retirer avec leur sandbox.

### Où regarder

- [`internal/packages/orchestrator/reap_sandbox.go:58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox.go#L58) : le job périodique à imiter
- [`internal/packages/orchestrator/remove_sandbox.go:23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/remove_sandbox.go#L23) : NotFound compte comme retrait confirmé
- [`internal/app/config.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L62) : les réglages par défaut du reaper
- [`internal/app/orchestrator.go:58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L58) : PeriodicJobs : où brancher expire_snapshots

Notions : Durée de conservation, Transition gardée, Idempotence.

### La preuve

```bash
echo "== expiration et course"
go test -count=1 -v -tags integration -run '^(TestExpiredPauseIsRemovedOnce|TestResumeRacesExpiry|TestExpiredSnapshotsAreErased)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)| (expiration_retraits_worker|course_reprise_expiration|lignes_apres_passe)='
```

Les trois tests passent : l’expiration retire une pause échue avec un seul appel, une passe efface checkpoint, snapshot avec mémoire et lignes `deleting` échus, et reprise et expiration ne gagnent jamais ensemble.

Docker doit tourner. Pour la course, relance avec `-race -count=3` avant de continuer.

- [ ] les trois tests passent
- [ ] une pause échue provoque un seul retrait
- [ ] reprise et expiration ont un seul gagnant
- [ ] une passe efface tout ce qui est échu
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `reap_sandbox.go` : une transaction qui réclame des lignes (`FOR UPDATE SKIP LOCKED`) et insère les jobs dans le même `Commit`.
2. Une course entre deux acteurs se tranche par une seule ligne que les deux essaient de changer avec la même condition de départ.
3. Qui efface les fichiers si le worker est injoignable au moment du job, et combien de temps la ligne reste-t-elle `deleting` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le job d’expiration change-t-il d’abord le statut de la sandbox (gardé par `status = 'paused'`) avant de toucher au snapshot ?

- La reprise fait la même transition gardée au départ de `paused` : celui des deux qui la gagne exclut l’autre.
- Toucher d’abord le snapshot laisserait une fenêtre où une reprise démarre sur des fichiers que le job va effacer.
- Les deux écritures sont dans une transaction : un crash entre elles ne laisse ni sandbox sans fichiers ni fichiers sans propriétaire.

</details>

## 15.16 Mettre en pause à l’échéance du TTL

*1 h 45 ; en option ; après 15.15*

Un champ `on_expire` (`stop` par défaut, ou `pause`) décide ce que devient une sandbox `running` dont l’échéance passe : arrêtée comme aujourd’hui, ou mise en pause par la même fonction que `POST /pause`. Utile quand un agent ferme sa session sans reprendre à l’heure et que tu veux garder son travail. Si la pause est impossible (détenteur inactif), la sandbox s’arrête au lieu de rester vivante.

Aujourd’hui l’échéance tue la VM : `ClaimTTLExpired` passe la sandbox en `cleanup_pending` puis `stopped` (repository_reconcile.go:78-83). Un agent dont la session se ferme à l’heure perd son travail, alors que la pause existe.

**Avant de commencer, parie.** Une sandbox créée avec `ttl` 20 s et `on_expire` à `pause` : combien de temps en tout avant qu’elle soit `paused`, sachant que le reaper passe toutes les minutes par défaut ?

### Le travail

1. Écris d’abord, dans `reap_sandbox_test.go`, `TestTTLPausesWhenAskedTo`, `TestTTLStopsByDefault` et `TestTTLPauseFallsBackToStopWhenHolderIsInactive`.
2. Migration : `sandboxes.on_expire TEXT NOT NULL DEFAULT 'stop' CHECK (on_expire IN ('stop','pause'))` (ADD COLUMN avec DEFAULT : pas de réécriture, l’ancien binaire l’ignore). Accepte le champ dans `createSandbox` (http.go:101) : 400 pour une autre valeur, et expose-le dans la réponse.
3. Fais ignorer par `ClaimTTLExpired` les `running` dont `on_expire = 'pause'`, et écris `ClaimTTLExpiredForPause`.
   - `ClaimTTLExpiredForPause` rend les ids de ces sandboxes échues, sans les changer, avec `FOR UPDATE SKIP LOCKED`.
   - Dans la transaction du reaper (reap_sandbox.go:59-99), appelle `startPause` (15.10) pour chacune : c’est la même fonction que la route, donc les mêmes lignes.
   - Ajoute leurs ids à la condition de sortie anticipée de `Work` (déjà élargie par 15.9 : `len(expired)+len(dead)+len(stalled)+len(stalledPause) == 0`). Sinon la transaction est annulée quand seule une sandbox `on_expire = 'pause'` est échue ; `TestTTLPausesWhenAskedTo`, qui n’en a qu’une, le voit.
   - Les autres statuts et `on_expire = 'stop'` gardent le chemin actuel. Une sandbox pas encore `running` n’a rien à sauver : elle s’arrête.
4. Lance chaque `startPause` du reaper dans un savepoint (`tx.Begin(ctx)` sur une `pgx.Tx` en pose un).
   - Raison : une erreur SQL, comme le conflit d’unicité d’une ligne `creating` périmée (15.13), mettrait sinon toute la transaction en échec. Aucun TTL ni aucune liveness ne serait réclamé tant que la ligne dure.
   - Si `startPause` rend `ErrWorkerUnreachable` ou une autre erreur, annule le savepoint, suis le chemin `stop` (`running -> cleanup_pending`, nettoyage vers `stopped`) et écris la raison dans un `slog.Warn`.
   - Quand le job de pause échoue pour de bon (`pausing -> running`, 15.8) sur une sandbox échue, il passe son `on_expire` à `stop`. Sinon `ClaimTTLExpiredForPause` la reprendrait à chaque passe et gèlerait la VM toutes les minutes.
   - Écris `TestTTLPauseConflictDoesNotBlockTheSweep` : une ligne `creating` périmée n’empêche pas l’expiration d’une autre sandbox dans la même passe.
   - Autre solution : laisser la sandbox `running` jusqu’au retour du détenteur. Ne la choisis que si tu acceptes qu’une sandbox dépasse son TTL sans borne.
5. Vérifie la reprise d’une pause d’échéance : `POST /resume` avec `{"ttl":300}` repart de maintenant (`BeginResume`, 15.4) et le reaper ne la reprend pas.
6. Si tu as déjà fait 15.17, ajoute `on_expire` à `create_sandbox` du serveur MCP, à `pause` quand l’agent n’en dit rien, seulement si `docs/pause-orchestrateur.md` fixe un plafond de pauses (15.1) : c’est ce défaut qui sauve le travail d’une session fermée à l’heure, mais il laisse une pause occupant sa place 7 jours par session. Sans plafond, garde `stop`.
7. Avant la preuve, applique les migrations et redéploie comme au dernier pas de 15.10 (`~/fire2-essai.sh`, jamais `make orchestrator-deploy`).

### Où regarder

- [`internal/packages/sandbox/repository_reconcile.go:78`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L78) : ClaimTTLExpired : la requête à scinder
- [`internal/packages/orchestrator/reap_sandbox.go:58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox.go#L58) : la transaction du reaper où insérer le job de pause
- [`internal/packages/orchestrator/http.go:101`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L101) : createSandbox : où lire on_expire
- [`internal/app/config.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L62) : defaultSandboxReaperInterval : le reaper passe toutes les minutes

Notions : Job River, Transition gardée.

### La preuve

```bash
echo "== TTL : pause ou arrêt selon on_expire"
statut() { f2 api GET /api/sandboxes/$1 | head -1 | jq -r .status; }
A=$(f2 new '{"runtime":"node","ttl":20,"on_expire":"pause"}')
B=$(f2 new '{"runtime":"node","ttl":20}')
f2 run "$A" 'echo avant-ttl > /home/user/note.txt; echo ecrit'
for _ in $(seq 60); do SA=$(statut "$A"); SB=$(statut "$B"); [ "$SA" = paused ] && [ "$SB" = stopped ] && break; sleep 5; done
echo "pause_a_lecheance=$SA"
echo "stop_par_defaut=$SB"
f2 api POST /api/sandboxes/$A/resume '{"ttl":300}' | tail -1
for _ in $(seq 60); do [ "$(statut "$A")" = running ] && break; sleep 1; done
[ "$(f2 run "$A" 'cat /home/user/note.txt' | head -1)" = avant-ttl ] && echo fichier_apres_pause_auto=intact || echo fichier_apres_pause_auto=perdu
sleep 65
echo "reprise_non_reclamee=$(statut "$A")"
f2 clean
```

La sandbox `on_expire: pause` est `paused` après son échéance, relit son fichier après la reprise et reste `running` après une passe du reaper ; la sandbox sans option est `stopped`.

Un orchestrateur d’essai avec `SANDBOX_REAPER_INTERVAL` à sa valeur par défaut ou plus court. Compte jusqu’à six minutes d’attente.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] l’échéance met la sandbox en pause
- [ ] sans option, l’échéance arrête la sandbox
- [ ] le fichier survit à la pause automatique
- [ ] la sandbox reprise n’est pas reprise par le TTL

<details><summary>Trois indices</summary>

1. `reap_sandbox.go:58-108` : la transaction réclame, insère les jobs, puis valide ; la pause d’échéance s’y ajoute comme une troisième cause.
2. Le même `startPause` sert la route et le reaper : que doit-il rendre pour que chacun choisisse sa réponse, 503 ou arrêt ?
3. Que doit faire la requête de réclamation pour une sandbox `running` dont le détenteur est `inactive` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que se passe-t-il quand une sandbox `on_expire: pause` arrive à l’échéance et que la pause est impossible (détenteur inactif), et pourquoi ne la laisse-t-on pas `running` ?

- Elle garderait son CPU et sa RAM au-delà du TTL, sans limite.
- L’arrêt est le comportement d’avant : rien n’est perdu de ce qui marchait.
- Rester `running` demande un second plafond pour borner le dépassement.

</details>

## 15.17 Exposer pause, reprise et clone dans le serveur MCP

*1 h 45 ; démo de l’étape ; après 15.15, 15.14*

Le serveur MCP expose `pause_sandbox`, `resume_sandbox` et `checkpoint_sandbox` (avec `memory` pour garder la mémoire) ; `create_sandbox` accepte `from` ; `list_sandboxes` montre les pauses. Un agent met en pause, ferme sa session, reprend plus tard, et lance un clone de l’état gardé.

Le serveur MCP est un client mince de l’API (`cmd/mcp/client.go`) qui ne connaît que créer, lire, lister, supprimer et exécuter (tools.go:66-127) : sans outil de pause, un agent ne profite de rien de ce qui précède. Et la description de `list_sandboxes` dit « running on a worker » (tools.go:68).

**La démo.** Scène de 60 secondes depuis une session MCP : créer une sandbox, y écrire un fichier, la mettre en pause, fermer la session, en ouvrir une neuve qui reprend et relit le fichier, garde un snapshot avec mémoire et en lance un clone qui relit le fichier. La preuve ajoute ce qui est plus long que la scène : un SIGKILL du worker pendant la pause, puis la suppression de tout et le contrôle qu’il ne reste rien sur le worker.

**Avant de commencer, parie.** Le worker est tué par SIGKILL alors que la sandbox est `paused` : dans quel état la base la trouve-t-elle une minute après le redémarrage du worker, et pourquoi ?

### Le travail

1. Écris d’abord `TestPauseResumeTools` dans `cmd/mcp/main_test.go` (modèle : `TestTools`), avec un faux serveur HTTP.
   - `pause_sandbox` attend `paused` (60 s au plus) avant de répondre. Une 503 avec `Retry-After` devient une erreur d’outil qui dit de réessayer.
   - `resume_sandbox` sur une sandbox `running` répond sans erreur.
   - `checkpoint_sandbox` avec `memory` envoie `{"memory":true}` et rend le `snapshot_id`.
   - Ajoute les trois noms à la liste de `TestTools` (10.10) : il compare des noms et journalise `tools=N`, sans nombre en dur.
2. Dans `client.go`, ajoute `Pause`, `Resume` et `Checkpoint` ; dans `tools.go`, trois outils sur le modèle de `delete_sandbox`, avec `IdempotentHint` vrai pour la pause et la reprise, pas pour le checkpoint (chaque appel crée un snapshot). La pause et la reprise attendent l’état final comme `create_sandbox` attend `running`, avec une borne.
3. Dans `create_sandbox`, ajoute le champ `from` (l’identifiant d’un snapshot gardé), puis mets à jour `Instructions` et les descriptions.
   - `Instructions` : une sandbox en pause garde sa mémoire et ses fichiers ; `exec_command` sur une pause dit de la reprendre ; un snapshot gardé avec `memory` lance autant de clones qu’on veut.
   - `list_sandboxes` liste aussi les pauses et dit combien de sandboxes `paused` le compte garde, avec le plafond de pauses de `docs/pause-orchestrateur.md` (ou son absence). Corrige sa description (tools.go:68).
   - `get_sandbox` : ajoute `pausing`, `paused` et `resuming` à sa description (tools.go:83).
4. Lance la démo ci-dessous : une session MCP par appel d’outil, un `SIGKILL` du worker pendant la pause, puis une session neuve qui reprend, garde l’état et lance un clone.
   - Le processus `cmd/mcp` meurt après chaque appel : c’est la session fermée.
   - Les `exec` qui écrivent et relisent le fichier sont rejoués jusqu’à 5 fois : le premier peut recevoir 503 avant que l’agent réponde.
   - Relis `f2 inv apres` : `residu=0`.
5. Avant la démo, applique les migrations et redéploie comme au dernier pas de 15.10 (`~/fire2-essai.sh`, jamais `make orchestrator-deploy`).

### Où regarder

- [`cmd/mcp/tools.go:66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L66) : list_sandboxes : la description à corriger
- [`cmd/mcp/tools.go:110`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L110) : delete_sandbox : le modèle des nouveaux outils
- [`cmd/mcp/main_test.go:115`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main_test.go#L115) : TestTools : le modèle du faux serveur
- [`cmd/mcp/client.go:179`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L179) : List, Get, Create, Delete, Exec : où ajouter Pause, Resume, Checkpoint
- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:34`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L34) : KillMode=process : les VM survivent à un kill du worker, et Restart=on-failure le relance
- [`cmd/mcp/main_test.go:124`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main_test.go#L124) : TestTools : à l’origine, il exige exactement 5 outils (10.10 le remplace par une liste de noms)

Notions : Jeton de fencing, Ressource orpheline, Inventaire du heartbeat.

### La preuve

```bash
f2 inv avant
export FIRE2_API_URL="http://$API_HOST"
export FIRE2_TOKEN="${FIRE2_TOKEN:-$(cat .sandbox/token-local)}"
go build -o /tmp/fire2-mcp-demo ./cmd/mcp
INIT='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"demo","version":"0"}}}'
mcp() {
  local f; f=$(mktemp)
  { printf '%s\n' "$INIT" '{"jsonrpc":"2.0","method":"notifications/initialized"}' "$(jq -nc --arg n "$1" --argjson a "$2" '{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:$n,arguments:$a}}')"
    for _ in $(seq 240); do grep -q '"id":2' "$f" && break; sleep 0.5; done
  } | /tmp/fire2-mcp-demo 2>/dev/null >"$f"
  jq -c 'select(.id==2) | (.result.structuredContent // (.result.content[0].text | try fromjson catch {}))' "$f"
  rm -f "$f"
}
statut() { f2 api GET /api/sandboxes/$1 | head -1 | jq -r .status; }
attendre() { for _ in $(seq 60); do [ "$(statut $1)" = "$2" ] && return 0; sleep 2; done; return 1; }
lire() { local i R; for i in 1 2 3 4 5; do R=$(mcp exec_command "$1" | jq -r '.stdout // empty' | head -1); [ -n "$R" ] && { echo "$R"; return 0; }; sleep 2; done; return 1; }
DIR=$(f2h 'f=$(systemctl show -p EnvironmentFiles --value fire2-worker.service | cut -d" " -f1); for v in FIRECRACKER_SANDBOX_DIR FIRE2_JAILER_CHROOT_BASE; do grep -h "^$v=" "$f" | cut -d= -f2 | tail -1; done | paste -sd" "')
compter() { [ -n "$DIR" ] || { echo 0; return; }; f2h "find $DIR -mindepth 1 2>/dev/null | wc -l"; }
AVANT=$(compter)
echo "== session 1 : créer, écrire, mettre en pause"
ID=$(mcp create_sandbox '{"runtime":"node","ttl":900}' | jq -r .id)
echo "$ID" >> "$F2_LISTE"
lire "$(jq -nc --arg id "$ID" '{id:$id,command:["sh","-c","echo garde-par-la-pause > /home/user/session.txt; echo ecrit"]}')" >/dev/null
mcp pause_sandbox "$(jq -nc --arg id "$ID" '{id:$id}')" >/dev/null
attendre "$ID" paused
echo "pause_via_mcp=$(statut "$ID")"
echo "== le worker est tué pendant la pause"
PID1=$(f2h 'systemctl show -p MainPID --value fire2-worker.service')
f2h 'systemctl kill --signal=SIGKILL --kill-whom=main fire2-worker.service; sleep 1'
for _ in $(seq 30); do [ "$(f2h 'systemctl is-active fire2-worker.service')" = active ] && [ "$(f2h 'systemctl show -p MainPID --value fire2-worker.service')" != "$PID1" ] && break; sleep 2; done
sleep 20
echo "worker_redemarre=$([ "$(f2h 'systemctl show -p MainPID --value fire2-worker.service')" != "$PID1" ] && echo oui || echo non)"
echo "statut_apres_kill=$(statut "$ID") worker=$(f2h 'systemctl is-active fire2-worker.service')"
echo "== session 2 : reprendre et relire"
mcp resume_sandbox "$(jq -nc --arg id "$ID" '{id:$id}')" >/dev/null
attendre "$ID" running
R=$(lire "$(jq -nc --arg id "$ID" '{id:$id,command:["cat","/home/user/session.txt"]}')")
[ "$R" = garde-par-la-pause ] && echo "reprise_et_fichier=$(statut "$ID")_intact" || echo "reprise_et_fichier=perdu"
echo "== session 3 : garder l'état, cloner"
SNAP=$(mcp checkpoint_sandbox "$(jq -nc --arg id "$ID" '{id:$id,memory:true}')" | jq -r '.snapshot_id // empty')
CL=$(mcp create_sandbox "$(jq -nc --arg s "$SNAP" '{runtime:"node",ttl:900,from:$s}')" | jq -r '.id // empty')
[ -n "$CL" ] && echo "$CL" >> "$F2_LISTE"
attendre "$CL" running
R=$(lire "$(jq -nc --arg id "$CL" '{id:$id,command:["cat","/home/user/session.txt"]}')")
[ "$R" = garde-par-la-pause ] && echo "clone_et_fichier=$(statut "$CL")_intact" || echo "clone_et_fichier=perdu"
echo "== nettoyage"
f2 api DELETE /api/snapshots/$SNAP | tail -1
f2 clean
for _ in $(seq 45); do [ "$(compter)" -le "$AVANT" ] && break; sleep 2; done
if [ -n "$DIR" ]; then echo "snapshots_restants=$(( $(compter) - AVANT ))"; else echo "snapshots_restants=dossier_inconnu"; fi
f2 inv apres
```

La sandbox est `paused` après l’appel MCP, le worker a redémarré (nouveau PID) et elle est toujours `paused`. Une session neuve la reprend : elle est `running` avec son fichier. Un clone du snapshot gardé relit le même fichier. Après la suppression, le worker n’a gardé ni fichier ni autre reste (`residu=0`).

- Un orchestrateur d’essai et un worker KVM d’essai avec toutes les tâches précédentes, sur un processeur avec `xsave` (sinon la reprise et le clone échouent : lecture du code, non essayée ici sans KVM).
- `FIRE2_HOTE` pointe sur ce worker et nomme une machine déjà déclarée par `f2 essai`, sinon `f2h` refuse. L’utilisateur doit pouvoir lancer `systemctl` en root par `f2h`.
- Le jeton de `.sandbox/token-local` sert au serveur MCP ; il n’est pas affiché.
- Non vérifié ici : `FIRECRACKER_SANDBOX_DIR` et `FIRE2_JAILER_CHROOT_BASE` sont lus dans le fichier d’environnement du service. Si les deux manquent, la preuve écrit `snapshots_restants=dossier_inconnu` et échoue.
- Le contrôle compte tout ce qui est sous ces deux dossiers, fichiers de pause compris. Si ton snapshot gardé de 14.2 vit ailleurs (relis `docs/clones.md`), ajoute ce dossier à `DIR`. Compte une dizaine de minutes (non mesuré ici).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] l’outil MCP de pause met la sandbox en pause
- [ ] le worker redémarre et la pause survit au kill
- [ ] la reprise et le clone relisent le fichier
- [ ] aucun dossier de sandbox ni de pause ne reste sur le worker
- [ ] aucun reste sur le worker après suppression

<details><summary>Trois indices</summary>

1. Relis `docs/state-divergence.md` (section B) : un redémarrage de worker et ses inventaires ; les tâches 15.6 et 15.7 y ajoutent les snapshots.
2. Le processus `cmd/mcp` est un client stdio : une fois ses entrées fermées, il meurt et la session avec lui ; l’état est entièrement côté orchestrateur.
3. Si tu tues le worker pendant `pausing` au lieu de `paused`, quelle étape du job de pause décide de la suite, et qui le relance ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Dans la démo, qu’est-ce qui fait que le `kill -9` du worker pendant la pause ne laisse ni sandbox perdue ni fichier orphelin ?

- Le redémarrage donne un nouveau jeton de fencing et un premier inventaire : les snapshots listés par le worker sont reconnus, aucune pause n’est déclarée perdue.
- La sandbox `paused` est hors des listes de statuts de la liveness et du TTL : ni l’une ni l’autre ne la touche, et l’inventaire de fichiers la garde en vie.
- Si les fichiers avaient disparu, la ligne `lost` ferait échouer la sandbox ; s’ils étaient inconnus, le job d’orphelin les retirerait.

</details>

## Les mots de cette étape

- **Affinité** : Contrainte qui envoie une opération vers la machine qui détient déjà les données. Ici, les fichiers d’une pause sont sur un seul worker, donc la reprise ne peut aller que chez lui.
- **Compatibilité d’un snapshot** : Un snapshot ne se recharge que si la version de Firecracker est la même, si le format d’état a la même version majeure (la mineure du binaire au moins égale) et si le modèle de CPU, avec ses drapeaux, est le même. Sinon Firecracker refuse ou, pire, la VM plante plus tard. Le noyau de l’hôte compte aussi. L’orchestrateur compare cinq faits (version, format, CPU, noyau, `xsave`) ; la marque de 13.3 en garde un sixième, le transport virtio décidé en 4.6, que cette étape ne compare pas.
- **Durée de conservation** : Temps pendant lequel un snapshot reste avant que le job d’expiration l’efface. Sans valeur par défaut finie, les snapshots s’accumulent sans fin.
- **Idempotence** : Appliquer une opération deux fois donne le même état qu’une fois, sans effet en double. Une installation lit l’état à chaque étape, donc on la relance après une panne ; supprimer ce qui est déjà supprimé n’est pas une erreur. Pour un appel d’API, le client choisit une clé, le serveur la retient et rend le résultat de la première fois.
- **Inventaire du heartbeat** : Liste complète de ce que le worker détient, envoyée avec chaque heartbeat. L’orchestrateur la compare à la base : ce qui manque est perdu, ce qui est en trop est orphelin.
- **Jeton de fencing** : Entier que l’orchestrateur donne à chaque nouvelle incarnation d’un worker (à chaque inscription) et qui ne fait que monter : les appels qui portent un jeton plus ancien que celui de la base sont refusés, ce qui écarte un ancien processus resté vivant. Il ne prouve pas qui appelle : c’est le rôle du jeton d’authentification.
- **Job River** : Tâche stockée dans Postgres, insérée dans la même transaction que la ligne métier, puis rejouée avec un délai croissant tant qu’elle échoue. ([source](https://riverqueue.com/docs))
- **Liveness** : Vérification, toutes les 15 s (`SANDBOX_LIVENESS_TIMEOUT`), que le worker voit encore la sandbox : si le heartbeat du worker avance sans que la sandbox y soit listée, l’orchestrateur la passe en échec.
- **PAUSED de Firecracker et paused de la base** : `PAUSED` est l’état d’une VM gelée mais encore vivante, vu par l’API de Firecracker. `paused` dans la base est une sandbox sans VM, dont l’état est dans des fichiers. Deux choses différentes : les noms doivent le rester.
- **Reaper** : Le reaper est une tâche périodique de l’orchestrateur (une minute par défaut, `SANDBOX_REAPER_INTERVAL`) qui passe en `cleanup_pending` les sandboxes dont l’échéance est passée, puis lance leur nettoyage.
- **Ressource orpheline** : Ressource (VM, fichiers de snapshot) que le worker détient et que la base n’attribue à personne. Un job la retire.
- **Transition gardée** : Un `UPDATE ... WHERE status IN (...)` : la ligne ne change que si elle est encore dans un état de départ attendu. Zéro ligne modifiée veut dire qu’une autre transition a gagné la course.
