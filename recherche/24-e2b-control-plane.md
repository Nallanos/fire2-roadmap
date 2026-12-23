# E2B : API, placement, état distribué, multi-nœuds

Version du code lu : e2b-infra au commit `17530141eaf0`, fire2 au commit `3ab2f4563f62`.

## En bref

- Le plan de contrôle d'E2B est l'API. Elle garde l'état des sandbox qui tournent dans Redis, celui des sandbox en pause dans Postgres (table `snapshots`), et chaque orchestrateur (le démon d'un nœud) garde les VM vivantes en mémoire. **[code]**
- « Paused » n'est pas un état Redis. Les seuls états stockés sont `running`, `pausing`, `killing`, `snapshotting` ([packages/shared/pkg/sandboxstore/sandboxtypes/states.go:135](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/sandboxtypes/states.go#L135)). Une pause retire l'enregistrement de Redis et écrit une ligne Postgres. **[code]**
- Le placement est un « best-of-K » : on tire K=3 nœuds, on calcule un score CPU/hugepages, le plus bas gagne. Les placements en cours sont comptés. Aucune notion de cache de template dans le score. **[code]**
- Chaque nœud se protège seul : 200 sandbox au plus, 3 démarrages en parallèle, refus typés. L'API, elle, réserve des places par équipe dans Redis (Lua). **[code]**
- Les timeouts appartiennent à l'API (un évicteur qui lit un index trié toutes les 50 ms), pas au nœud. **[code]**
- Un orchestrateur qui redémarre tue toutes ses VM au démarrage. Le contraire du `fire2-shim`. La réconciliation d'E2B va du nœud vers le store seulement (plus la liste « ended » de 2 min). **[code]**
- Verdict pour fire2 : sur la cohérence (jeton de fencing, inventaire bidirectionnel, liveness sur l'horloge du worker, suite de divergence) fire2 est plus solide. Sur le placement, les limites par nœud, l'état de drain et l'idempotence client, E2B est en avance, et ces points sont peu coûteux. Redis, le sharding et LaunchDarkly n'ont de sens qu'à son échelle.
- L'ordre « réseau puis snapshots » tient, mais l'état `draining`, un plafond par worker et une clé d'idempotence coûtent moins qu'un snapshot et ne le bloquent pas (détail en fin de document).

Étiquettes : **[code]** lu dans le dépôt, **[doc]** document du dépôt, **[déduction]** conclusion tirée du code, **[incertain]** non prouvé.

## 1. Où vit l'état

| Donnée | Où | Preuve |
|---|---|---|
| Sandbox qui tourne (enregistrement JSON, état, EndTime, nœud, execution ID) | Redis, clé `sandbox:storage:{id}:record` | **[code]** [packages/shared/pkg/sandboxstore/storage/redis/utils.go:14](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/storage/redis/utils.go#L14) |
| Index par équipe, index global d'expiration (ZSET, score = EndTime en ms) | Redis | **[code]** [layout.go:48](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/internal/teamindex/layout.go#L48) |
| Sandbox en pause (config, build, `origin_node_id`, `expires_at`) | Postgres, table `snapshots` | **[code]** [packages/api/internal/orchestrator/pause_instance.go:198](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/pause_instance.go#L198) |
| VM vivantes, sandboxes terminées depuis moins de 2 min | mémoire de l'orchestrateur du nœud | **[code]** [packages/orchestrator/pkg/sandbox/ended.go:14](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/ended.go#L14) |
| Jobs de fond de l'API (nettoyage d'équipe, purge des pauses expirées) | Postgres via River | **[code]** [packages/api/internal/outbox/river.go:31](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/outbox/river.go#L31) |
| Route d'une sandbox pour le proxy | Redis, écrite par l'orchestrateur | **[doc]** `docs/ARCHITECTURE.md` (partie routage) |

Points de détail sur Redis. Toutes les clés d'une sandbox portent le même hash tag `{id}` : elles tombent dans le même slot d'un cluster Redis, donc les scripts Lua les touchent ensemble. **[code]** Autour de l'enregistrement : un marqueur de transition, un verrou, un ensemble « gone », un marqueur de disposition (`slot_mode`). Les index peuvent être « legacy » (un seul) ou répartis en 32 buckets d'équipe et 64 buckets d'expiration. Un canal Pub/Sub `sandbox:storage:notify` réveille ceux qui attendent. **[code]**

Un « healer » repasse toutes les 5 min (grâce d'1 min) pour réindexer les enregistrements absents de l'index d'expiration et retirer les entrées pendantes ([packages/shared/pkg/sandboxstore/storage/redis/heal.go:24](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/storage/redis/heal.go#L24)). Cela montre que l'index et l'enregistrement peuvent diverger : Redis n'a pas de transaction entre clés de slots différents. **[déduction]**

Écriture idempotente par exécution : le script `add_sandbox` refuse l'écriture d'une exécution déjà dans l'ensemble « gone » (retenu 10 min), donc une exécution morte ne ressuscite pas un enregistrement. **[code]**

### Les états

```
running --> pausing --> (retiré de Redis ; ligne snapshots en Postgres)
   |           |
   |           +--> running   (seulement : le nœud a refusé la pause)
   +--> snapshotting --> running | killing | pausing
   +--> killing --> (retiré)
```

La table des transitions permises est [packages/shared/pkg/sandboxstore/sandboxtypes/states.go:117](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/sandboxtypes/states.go#L117). Une transition de pause ou de kill a une durée de vie bornée (clé de transition 95 s, [packages/shared/pkg/sandboxstore/storage/redis/main.go:27](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/storage/redis/main.go#L27)). `StartRemoving` ([packages/api/internal/sandbox/store.go:352](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/sandbox/store.go#L352)) fait deux choses : si une transition vers la même cible tourne déjà, l'appelant la rejoint ; si la cible diffère, il attend sa fin puis recommence. **[code]**

Un « LifecycleHold » est un verrou posé sur une exécution (il sert à la migration live). Une écriture ordinaire est refusée avec `ErrLifecycleHeld` ; elle attend jusqu'à 30 s, en sondant toutes les 250 ms ([packages/api/internal/sandbox/store.go:275](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/sandbox/store.go#L275)). **[code]**

## 2. Découverte des nœuds

- Une abstraction `servicediscovery` : Nomad (services ou pool de nœuds), Kubernetes (pods), local, statique, distant, fusionné, avec un wrapper de cache. **[code]** `packages/shared/pkg/servicediscovery/servicediscovery.go`
- Une boucle `keepInSync` resynchronise la liste toutes les 20 s ([packages/api/internal/orchestrator/cache.go:24](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/cache.go#L24)). Une connexion à la demande passe par un singleflight (un seul appel pour N demandeurs). **[code]**
- Un nœud qui disparaît de la liste, ou dont l'identifiant d'instance a changé, est fermé et retiré ([packages/api/internal/orchestrator/cache.go:233](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/cache.go#L233)). **[code]**
- `Node.Sync` essaie jusqu'à 4 fois `ServiceInfo` puis `List` des sandbox, puis appelle `store.Reconcile` ([packages/api/internal/orchestrator/nodemanager/sync.go:17](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/nodemanager/sync.go#L17)). Un cycle raté marque le nœud `Unhealthy` en local. **[code]**
- Les clusters distants (régions, bords) passent par un registre : synchro des instances toutes les 5 s ([packages/api/internal/clusters/cluster.go:38](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/clusters/cluster.go#L38)). **[code]**

Statuts d'un nœud : Healthy, Draining, Unhealthy, Standby, ShuttingDown, NotReady. Seul `Healthy` accepte du travail neuf ([packages/shared/pkg/grpc/orchestrator-info/status.go:17](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/grpc/orchestrator-info/status.go#L17), [packages/api/internal/orchestrator/nodemanager/status.go:54](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/nodemanager/status.go#L54)). Pendant qu'un canal gRPC se reconnecte, le nœud est « Connecting », aussi non routable. Le statut `Standby` porte un propriétaire écrit sur disque et restauré après redémarrage ; `Draining` vers `Standby` est refusé ([packages/orchestrator/pkg/servicestatus/machine.go:93](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/servicestatus/machine.go#L93)). **[code]**

Là où fire2 est plus simple : les workers s'enregistrent eux-mêmes (heartbeat avec adresse) dans Postgres ; pas de découverte externe. Pour un petit parc c'est le bon choix. **[déduction]**

## 3. Placement

Entrée : `PlaceSandbox` ([packages/api/internal/orchestrator/placement/placement.go:158](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/placement.go#L158)), boucle de tentatives en [packages/api/internal/orchestrator/placement/placement.go:288](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/placement.go#L288).

**Filtres** (fonction `sample`, [placement_best_of_K.go:239](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/placement_best_of_K.go#L239)) : nœud exclu, `CanAcceptNewRequests`, compatibilité CPU (modèle machine épinglé), fonctionnalités de version, labels, mémoire (limite hugepages et surengagement maximal). **[code]**

**Score** ([placement_best_of_K.go:39](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/placement_best_of_K.go#L39)) :

```
cpuScore = (requis + alloué + en cours de placement + Alpha * CPU occupés) / (R * nb_CPU)
score    = max(cpuScore, scoreMémoireHugepages)   (+1 si un refus hugepages récent)
```

Valeurs par défaut : K=3, R=4 (surengagement CPU), Alpha=0,5 ([placement_best_of_K.go:27](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/placement_best_of_K.go#L27)). Les valeurs sont pilotées par flag et relues toutes les 30 s ([packages/api/internal/orchestrator/orchestrator.go:455](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/orchestrator.go#L455)). **[code]**

**Algorithme** : on tire K nœuds parmi les candidats, on garde le score le plus bas. C'est le « power of K choices » : presque aussi bon que de tout trier, sans verrou global. **[déduction]**

**Comptabilité des placements en vol.** Deux requêtes simultanées ne voient pas la même charge : `StartPlacingIf` vérifie et inscrit sous un seul mutex ([placement_metrics.go:58](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/nodemanager/placement_metrics.go#L58)). Après succès, `OptimisticAdd` corrige les métriques du nœud jusqu'à la prochaine synchro ([packages/api/internal/orchestrator/nodemanager/node.go:217](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/nodemanager/node.go#L217)). **[code]**

**Tentatives** : au plus 3 ([packages/api/internal/orchestrator/placement/config.go:6](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement/config.go#L6)). Un refus `ResourceExhausted` ne consomme pas de tentative, avec un backoff « full jitter » (1 ms doublé, plafond 1 s). Une autre erreur exclut le nœud. Un refus d'admission hugepages exclut le nœud sans tentative. Une erreur « refusée pour de bon » met fin au placement. **[code]**

**Affinité de reprise.** Un resume est d'abord tenté sur `snapshot.origin_node_id` si ce nœud est Healthy ([packages/api/internal/orchestrator/create_instance.go:612](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/create_instance.go#L612)) ; sinon placement normal. Un flag permet de réaffecter l'origine au nœud « chaud » ([packages/api/internal/orchestrator/create_instance.go:648](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/create_instance.go#L648)). Les snapshots sont dans un stockage objet, donc un resume peut avoir lieu ailleurs. **[code]**

**Pas de placement par cache de template.** Le répertoire `placement/` ne mentionne le cache que pour ce nœud « chaud ». Pas de score « ce template est déjà sur ce nœud ». **[déduction]** (recherche par grep, pas une preuve exhaustive : **[incertain]**).

## 4. Limites, réservations, concurrence

Deux étages.

**Étage API : réservation par équipe.** Avant tout placement, l'API réserve une place via un script Lua ([scripts.go:68](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/reservations/redis/scripts.go#L68)) : `SCARD(index d'équipe) + ZCOUNT(réservations en attente vivantes)` doit rester sous `team.Limits.SandboxConcurrency`. L'entrée « en attente » expire à 90 s ([reservation.go:34](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/reservations/redis/reservation.go#L34)) : c'est ce qui libère la place d'un réplica d'API mort. Une requête concurrente sur le même sandbox attend le résultat de la première (`WaitForStart`) ; `finishStart` vérifie l'identifiant d'exécution. `ClaimKill` (30 s) permet à un delete de gagner contre des resume ([reservation.go:38](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/reservations/redis/reservation.go#L38)). **[code]**

**Étage nœud : garde-fous locaux.**

| Limite | Valeur | Source |
|---|---|---|
| Sandboxes par nœud | 200 (flag) ; compte vivantes + en cours + holds | [packages/shared/pkg/featureflags/flags.go:839](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L839), [packages/orchestrator/pkg/server/sandboxes.go:313](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/server/sandboxes.go#L313) |
| Démarrages simultanés | 3 (flag) ; un create tente le sémaphore et échoue en `ResourceExhausted`, un resume attend | [packages/shared/pkg/featureflags/flags.go:1129](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L1129) |
| Statut | refus si ≠ Healthy, avec un détail typé `NODE_NOT_ACCEPTING_SANDBOXES` | [packages/orchestrator/pkg/server/sandboxes.go:4242](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/server/sandboxes.go#L4242) |
| Hugepages | admission mémoire avant le démarrage | **[code]** `placement/memory_compatibility.go` |

Les limites sont relues toutes les 30 s. La vérité est donc double : l'API estime, le nœud tranche. Si le nœud refuse, l'API retente ailleurs. **[code]** C'est exactement le schéma de fire2 (planificateur qui estime, `AssignWorker` qui tranche), appliqué avec davantage de limites.

## 5. Timeouts et prolongation

- L'API possède les timeouts. L'évicteur lit `ExpiredItems` toutes les 50 ms ([packages/api/internal/orchestrator/evictor/evict.go:24](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/evictor/evict.go#L24), appel en [packages/api/internal/orchestrator/evictor/evict.go:157](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/evictor/evict.go#L157)), avec une concurrence bornée par flag. Expirée et `AutoPause` : pause ; sinon kill. L'évincement est épinglé par l'identifiant d'exécution attendu. **[code]**
- Le nœud ne tue pas par son propre minuteur. `GetEndAt` ne sert qu'à la réutilisation après checkpoint ou reboot. **[code]** (lu dans `pkg/server/sandboxes.go`, `Update` L735)
- Prolongation (`KeepAliveFor`, [packages/api/internal/orchestrator/keep_alive.go:24](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/keep_alive.go#L24)) : met à jour `EndTime` sous le verrou de l'enregistrement, borné par `MaxInstanceLength` ([packages/api/internal/orchestrator/keep_alive.go:34](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/keep_alive.go#L34)), refusée si le nœud n'est plus dans le pool ([packages/api/internal/orchestrator/keep_alive.go:49](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/keep_alive.go#L49)), puis `node.Update` avec la nouvelle fin. **[code]**
- Plusieurs réplicas d'API se partagent la lecture d'expiration (`SplitExpirationReaders`, [packages/api/internal/orchestrator/expiration_readers.go:19](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/expiration_readers.go#L19)). **[code]**
- Une pause refusée par le nœud remet l'enregistrement à `running`, nouvelle tentative après 10 s ([packages/api/internal/orchestrator/delete_instance.go:340](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/delete_instance.go#L340)). `pauseTimeout` = 80 s ([packages/api/internal/orchestrator/delete_instance.go:31](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/delete_instance.go#L31)). **[code]**

## 6. Création, pause, reprise

```
client --POST /sandboxes--> API
  1. Idempotency-Key (si route activée)        Redis
  2. Réserve (équipe, sandboxID, execID)       Redis Lua
  3. Résout template/vcpu/mémoire              Postgres
  4. PlaceSandbox (best-of-K, <=3 tentatives)  mémoire API
  5. gRPC Create sur le nœud                   orchestrateur
  6. sandboxStore.Add  (APRES la VM)           Redis
  7. finishStart (vérifie execID)              Redis
  si Add échoue : kill asynchrone de la VM
```

L'ordre « VM d'abord, enregistrement ensuite » est visible en [packages/api/internal/orchestrator/create_instance.go:859](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/create_instance.go#L859). Le nœud peut donc lister une VM que Redis ne connaît pas encore : d'où la grâce d'1 min avant de la tuer comme orpheline (§8). **[code]**

**Pause** (`RemoveSandbox` avec action pause, [packages/api/internal/orchestrator/delete_instance.go:87](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/delete_instance.go#L87)) : le travail est compté (`TrackWork`, [packages/api/internal/orchestrator/orchestrator.go:349](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/orchestrator.go#L349)) pour que le drain l'attende ; `StartRemoving`, puis `pauseSandbox` ([packages/api/internal/orchestrator/pause_instance.go:91](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/pause_instance.go#L91)) : `UpsertSnapshot` (avec `OriginNodeID`), gRPC `Pause`, fin du build ; enfin tampon d'expiration et `Remove` de Redis ([packages/api/internal/orchestrator/delete_instance.go:220](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/delete_instance.go#L220)). Si le nœud est introuvable ou l'appel échoue, l'enregistrement est retiré quand même : l'état mémoire est perdu. **[code]**

**Auto-resume.** Le proxy appelle l'API en gRPC `ResumeSandbox` ([packages/api/internal/handlers/proxy_grpc.go:128](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/proxy_grpc.go#L128)). Elle cherche le snapshot, exige la politique `autoResume.Policy == any` ([packages/api/internal/handlers/proxy_grpc.go:179](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/proxy_grpc.go#L179)), gère un enregistrement existant (attend une transition `pausing` ou `snapshotting` dans un budget d'une minute, [packages/api/internal/handlers/proxy_grpc.go:120](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/proxy_grpc.go#L120) ; `killing` donne NotFound ; `running` redonne la route), refuse les snapshots « filesystem seul » ([packages/api/internal/handlers/proxy_grpc.go:231](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/proxy_grpc.go#L231)). Les requêtes concurrentes partagent un « vol » de reprise par processus. **[code]** + **[doc]** `docs/ARCHITECTURE.md` (autour de la ligne 984).

## 7. Drain d'un nœud

À l'arrêt du processus ([packages/orchestrator/pkg/factories/run.go:1385](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/run.go#L1385)) : statut `ShuttingDown`, attente de 15 s pour que les clients arrêtent d'assigner ([packages/orchestrator/pkg/factories/run.go:1389](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/run.go#L1389)), puis `DrainSandboxes` attend que les sandbox vivantes et le travail en vol tombent à zéro, ou une échéance ([packages/orchestrator/pkg/factories/run.go:1405](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/run.go#L1405)). Les sandbox ne sont pas migrées : elles finissent d'elles-mêmes (leur timeout, ou un kill de l'utilisateur). **[code]**

Le statut `Draining` existe séparément : un opérateur peut le poser, le nœud n'accepte plus de travail neuf mais garde l'existant. Une migration live (post-copy) existe à part, source acceptée en Ready, Standby, Draining ou ShuttingDown, cible au CPU identique, avec un LifecycleHold ([packages/api/internal/orchestrator/placement_grpc.go:39](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/placement_grpc.go#L39)). **[code]** Côté API, `Drain` attend le travail suivi ([packages/api/internal/orchestrator/orchestrator.go:40](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/orchestrator.go#L40)).

## 8. Quand un nœud ou l'API meurt

**Redémarrage de l'orchestrateur.** `startupreclaim.Run` tue tous les groupes de processus Firecracker restants (SIGKILL) et récupère NBD, slots réseau, cgroups, fichiers ([packages/orchestrator/pkg/startupreclaim/reclaim.go:109](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/startupreclaim/reclaim.go#L109)). Les VM ne survivent pas. **[code]** C'est le choix inverse de fire2 : le `fire2-shim` est le parent de la VM, hors de la session du worker, et la VM survit au redémarrage du worker **[doc]** [docs/ARCHITECTURE.md:11](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L11).

**L'API retrouve les sandboxes : `Store.Reconcile`** ([packages/api/internal/sandbox/store.go:407](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/sandbox/store.go#L407)). À chaque synchro, elle compare la liste du nœud au store. Une sandbox présente sur le nœud mais absente de Redis, plus vieille que `orphanGracePeriod` = 1 min, est tuée comme orpheline ([packages/shared/pkg/sandboxstore/storage/redis/main.go:41](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/storage/redis/main.go#L41)). Une erreur de lecture saute tout le nœud (« éviter les tueries de masse »). Les pipelines de contrôle sont plafonnés à 64 ([packages/shared/pkg/sandboxstore/storage/redis/main.go:47](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/storage/redis/main.go#L47)). **[code]**

**Sens inverse (enregistrement sans VM).** Je n'ai trouvé aucune réconciliation store vers nœud, hors la liste « ended » (2 min) que le nœud expose pour dire à l'API quelles sandbox se sont terminées sans demande (`EndEndedSandbox`, `EndPoweredOffSandbox`). **[déduction]** (grep ; **[incertain]**). Conséquence probable : l'enregistrement d'une VM perdue (nœud mort pour de bon) reste `running` jusqu'à son EndTime ; l'évicteur tente alors pause ou kill, échoue sur le nœud, et retire l'enregistrement ([packages/api/internal/orchestrator/delete_instance.go:381](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/delete_instance.go#L381)). Il n'y a pas de re-placement automatique d'une sandbox perdue. **[déduction]**

**Réplica d'API mort.** Les réservations « en attente » expirent à 90 s ; les clés de transition à 95 s ; le healer d'index passe toutes les 5 min. Le service est sans état en mémoire, à part les caches de nœuds reconstruits en ≤20 s. **[code]**

## 9. Idempotence

- Côté client : en-tête `Idempotency-Key` ([packages/api/internal/middleware/idempotency/middleware.go:13](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/middleware/idempotency/middleware.go#L13)), activé route par route par un flag (`api-idempotency-routes`, [packages/shared/pkg/featureflags/flags.go:840](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L840)), conservation 86 400 s par défaut ([packages/shared/pkg/featureflags/flags.go:841](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L841)). Stockage Redis avec scripts Lua réserve/complète/relâche. États : propriétaire, en attente, terminé, désaccord (409 `idempotency_request_mismatch`, empreinte de requête différente), résultat inconnu (422), à réessayer. Utilisé sur create (via `idempotency.Execute`, [packages/api/internal/handlers/sandbox_create.go:131](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/sandbox_create.go#L131)), fork, builds et tags de templates, secrets ; pas sur pause ni kill. **[code]**
- Côté serveur : la réservation par sandboxID et les écritures liées à l'exécution rendent un create rejoué sûr même sans clé. **[code]**
- River n'est pas utilisé pour le cycle de vie des sandbox, seulement pour l'outbox (teardown d'équipe, balayage des pauses expirées avec curseur, budget 4 min, [packages/api/internal/outbox/paused_expiry.go:28](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/outbox/paused_expiry.go#L28)). **[code]**

## 10. Comparaison point par point avec fire2

| Sujet | E2B | fire2 | Plus solide |
|---|---|---|---|
| Source de vérité | Redis + Postgres + mémoire des nœuds : trois | Postgres seul, workers réconciliés dessus | fire2 (plus simple, une seule vérité) |
| Création | Réserve, place, VM, puis enregistrement ; pas de job durable | Job River durable, une étape par tentative gardée par `UpdateStatus(from)` ([internal/packages/orchestrator/create_sandbox_worker.go:35](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L35)) | fire2 sur la reprise après crash de l'API |
| Placement | Best-of-K, CPU+hugepages, compteur de placements en vol, optimiste | Tirage pondéré 0,7·CPU libre + 0,3·mémoire libre ([internal/packages/orchestrator/scheduler.go:49](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L49)) ; `AssignWorker` tranche sous verrou de ligne ([internal/packages/sandbox/repository_postgres.go:177](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L177)) | E2B |
| Capacité | Réservation d'équipe + 200/nœud + 3 démarrages | Capacité par worker, vérifiée en transaction ; rien par équipe, rien sur les démarrages | E2B |
| Drain | Statuts Draining/Standby/ShuttingDown, attente des sandbox | Worker actif ou inactif seulement | E2B |
| Fencing | Pas de jeton ; identifiants d'exécution, verrous, ensemble « gone » | Jeton de fencing par process : `GREATEST(base, présenté)+1` ([internal/packages/worker/repository.go:114](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L114)), mise à jour refusée si le jeton est en retard ([internal/packages/worker/repository.go:169](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/repository.go#L169)), sortie 78 ([internal/packages/worker/heartbeat.go:30](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L30)) | fire2 |
| Inventaire | Nœud vers store (orphelins >1 min, liste « ended ») | Bidirectionnel : Lost, Dead, Orphans ([internal/packages/sandbox/repository_reconcile.go:16](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L16)) | fire2 |
| Liveness | Statut local du nœud (synchro 20 s) | Mesurée sur les heartbeats du worker (pas sur l'horloge de l'API) : une panne de l'API ne fait rien vieillir ; worker perdu après 2 min ([internal/packages/orchestrator/reap_sandbox.go:31](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox.go#L31)) | fire2 |
| Survie aux redémarrages | Les VM sont tuées au démarrage de l'orchestrateur | `fire2-shim` : la VM survit au worker | fire2 |
| Expiration | Index trié Redis, lecture 50 ms, partagée entre réplicas | Réapeur Postgres `FOR UPDATE SKIP LOCKED`, claim et enqueue dans une transaction | E2B en débit, fire2 en simplicité |
| Pause/snapshot | États, transitions, affinité d'origine, auto-pause/resume | Absent | E2B |
| Idempotence client | `Idempotency-Key` avec empreinte | Absente | E2B |
| Tests de divergence | Pas de suite équivalente trouvée **[incertain]** | 21 scénarios, invariant explicite, contre-preuve par `go test -overlay` ([docs/state-divergence.md:20](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L20)) | fire2 |

Trous encore ouverts chez fire2 d'après son propre document : 15 s codées en dur dans `buildCandidates` (constat 1, [docs/state-divergence.md:108](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L108)), qui note aussi que `ChooseLeastUsedWorker` peut retomber sur un worker `inactive` qui répond ; A4/C4 finissent `failed` au lieu de `stopped` ; un identifiant d'événement dupliqué donne `Internal`. **[doc]**

## 11. Ce qui n'a de sens qu'à l'échelle d'E2B

- Hash tags Redis, index en 32 et 64 buckets, partage des lecteurs d'expiration entre réplicas d'API : répondent à des millions d'enregistrements et à plusieurs réplicas d'API. fire2 tient avec un `SELECT ... SKIP LOCKED` pendant longtemps. **[déduction]**
- `scheduling-api` (service gRPC optionnel qui expose le store, flag `sandbox-state-scheduling-api` éteint par défaut) : une extraction de service pour une grande équipe. **[doc]** `packages/scheduling-api/README.md`
- Registre multi-cluster et nœuds de bord, découverte Nomad/Kubernetes.
- Comptabilité des pages hugepages, compatibilité CPU entre modèles de machine, migration live post-copy.
- Flags LaunchDarkly sur presque chaque seuil.
- Plafonds par équipe avec réservations (utile dès qu'il y a des tiers payants).

## 12. Ce que cela change pour fire2

| Décision | Élément | Pourquoi |
|---|---|---|
| Copier | Un état de worker `draining` (n'accepte plus de travail, garde l'existant) | Maintenance d'un parc multi-machines sans tuer de sandbox. Quelques lignes : un statut, un filtre dans `buildCandidates`. |
| Copier | Plafond de démarrages simultanés par worker (3 chez E2B) | Un boot de VM écrase les I/O ; le worker refuse en `ResourceExhausted`, le planificateur retente ailleurs. fire2 a déjà ce chemin de retry. |
| Copier | Comptabilité des placements en vol | Deux créations simultanées voient aujourd'hui la même charge ; `AssignWorker` rattrape, mais coûte un aller-retour. Faible urgence. |
| Copier | Clé `Idempotency-Key` sur `POST /sandboxes` | Les agents réessaient. L'empreinte de requête pour détecter un mauvais usage de la clé est la partie utile. |
| Copier | Refus typés par le nœud (statut refusé, plein, hugepages) | Permet de retenter sans compter une tentative. |
| Adapter | Affinité d'origine pour une reprise | Quand les snapshots existeront : le snapshot est lié au worker qui l'a produit tant que le stockage n'est pas partagé. À décider par l'auteur, voir ci-dessous. |
| Ne pas copier | Redis comme second magasin d'état | Il oblige à un healer, des marqueurs de schéma et des chemins de rattrapage. Le Postgres seul de fire2 évite toute cette classe de bugs. |
| Ne pas copier | Tuer toutes les VM au redémarrage | Le shim est un avantage réel pour un projet maintenu par une personne : on redéploie le worker sans casser les sessions. |
| Ne pas copier | LaunchDarkly, sharding, scheduling-api, migration live | Coût de maintenance sans besoin. |
| Ne pas copier | La création « VM d'abord, enregistrement après » | fire2 écrit d'abord l'intention (job + état), c'est plus sûr. |

**Sur l'ordre réseau puis snapshots.** Les preuves de ce document ne le contredisent pas, mais elles montrent que les snapshots ajoutent un coût de plan de contrôle qui n'existe pas encore : états transitoires (`pausing`, `snapshotting`), course entre un resume et un delete, ligne de snapshot séparée de la sandbox, lien avec un nœud d'origine. Les trois éléments peu coûteux ci-dessus (drain, plafond de démarrages, idempotence) peuvent venir avant ou entre les deux sans bloquer personne. **[déduction]**

**Indices pour les snapshots (sans solution).** Notions à lire avant de coder : (1) une pause est une transition, pas un état final : se demander quelles écritures sont visibles si l'API meurt au milieu ; (2) l'objet « snapshot » vit plus longtemps que la sandbox, donc a sa propre ligne et sa propre expiration ; (3) la course pause/resume/delete se résout avec une transition gardée par l'état de départ, ce que fire2 pratique déjà pour `UpdateStatus(from)` ; (4) où vit l'état mémoire, et que se passe-t-il si ce worker disparaît ; (5) comment étendre la suite de divergence avec des scénarios de pause. Étapes proposées : modèle d'état sur papier, table et transitions, pause sans reprise, reprise sur le même worker, reprise ailleurs, scénarios de divergence.

## Incertitudes

- Le commentaire de `storage/redis/main.go` (vers les lignes 38 à 41) laisse entendre que l'écriture du store précède le démarrage de la VM ; le code de `create_instance.go` fait `Add` après la création sur le nœud. J'ai suivi le code. **[incertain]**
- L'absence de réconciliation store vers nœud, et l'absence de placement par cache de template, sont des conclusions de lecture et de grep, pas des preuves exhaustives.
- Je n'ai pas exécuté E2B ; tout vient de la lecture. Aucune mesure de débit ou de latence.
- La suite de tests de divergence de fire2 n'a pas été relancée ici.
- Les valeurs par défaut sont celles du code ; en production, les flags LaunchDarkly peuvent les changer. **[incertain]**
- La pièce `scheduling-api` n'a été lue que par son README.

## Sources

- e2b-infra, commit `17530141eaf09b873dd3fe0707398891fb44c063` : liens permanents ci-dessus ; `packages/api/internal/{orchestrator,sandbox,handlers,middleware/idempotency,outbox,clusters}`, `packages/shared/pkg/{sandboxstore,servicediscovery,featureflags,grpc/orchestrator-info}`, `packages/orchestrator/pkg/{server,sandbox,servicestatus,startupreclaim,factories}`, `packages/scheduling-api/README.md`, `docs/ARCHITECTURE.md`.
- fire2, commit `3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7`, [dépôt](https://github.com/Nallanos/fire2) : `docs/ARCHITECTURE.md`, `docs/state-divergence.md`, `internal/packages/{orchestrator,worker,sandbox}`.
