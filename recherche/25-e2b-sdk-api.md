# E2B : l'API publique et les SDK, vus par un agent de dev

Document 25. Sources épinglées : SDK E2B `3740c66` (2026-12-22, js-sdk 2.68.0), runtime E2B `1753014` (2026-12-23, dépôt `e2b-dev/infra`, renommé `e2b-dev/runtime`), fire2 `3ab2f45` (2026-12-11). Les références `[x][k]` renvoient aux liens permanents de la section Sources.

## En bref

- Le SDK E2B ne parle pas à un seul serveur, mais à deux : une **API REST** (création, kill, pause, liste, snapshots) et, pour tout le reste (commandes, fichiers, PTY), un **démon dans la VM, `envd`**, par Connect RPC (protobuf sur HTTP) et trois routes HTTP. Le SDK js embarque 45 chemins REST de contrôle, mais `Sandbox.create()` + `commands.run()` + `files.write()` n'en utilisent que **2 côté API** (`POST /v2/sandboxes`, `DELETE /sandboxes/{id}`) et **3 côté envd** (`Process/Start`, `POST /files`, `GET /health` en cas d'erreur).
- `envd` est écrit en Go, sous Apache-2.0, dans le dépôt de l'infra E2B. Il sait écouter sur **vsock, port 49983**, mais **seulement hors du mode `-isnotfc`** ([main.go:504-525][i-main]). L'écouteur date du 2026-12-09 : c'est la version **0.14.0**, publiée en binaire statique (11,96 Mo en amd64, 11,08 Mo en arm64, somme SHA-256 publiée à côté). Pas de correctif ni de compilation : il faut épingler la version et la somme (§6.2). Avec `-isnotfc`, `envd` n'écoute qu'en TCP, ce que le réseau d'une VM de fire2 (`lo` seulement) n'expose pas à l'hôte.
- fire2 parle déjà à sa VM par vsock avec `CONNECT <port>` ([client.go:321][f-client]) : l'hôte sait donc joindre un second port. Le mode Firecracker d'`envd` s'accommode d'une VM sans MMDS ni interface (lecture du code, §6.1), avec deux conditions. Le lancer avec `-verbose`, sinon ses journaux sont perdus. Le lancer sous systemd si l'on veut des limites mémoire et CPU : sans lui, les cgroups existent sans limites. Ce n'est pas un protocole à réécrire, mais ce n'est pas « un port de plus » non plus (~21 000 lignes Go hors tests et code généré, comptées par `wc`). Le binaire n'a pas été lancé comme serveur ici (§7, étape zéro).
- Le SDK sait viser une adresse fixe sans DNS joker : `E2B_API_URL` + `E2B_SANDBOX_URL`, avec les en-têtes `E2b-Sandbox-Id` / `E2b-Sandbox-Port` ([sandbox/index.ts:162-165][s-index]). **Mais ces deux variables sont dépréciées** depuis js-sdk 2.59.0 et « seront retirées à la prochaine version majeure » ([CHANGELOG:170][s-changelog]). Sans elles, le SDK impose HTTPS et un domaine joker (`<port>-<id>.<domaine>`). C'est le risque n°1 de la compatibilité.
- D'autres projets ont déjà fait ce choix. Avec le vrai `envd` : CubeSandbox (API Rust + en-têtes), AgentENV (Firecracker, `E2B_SANDBOX_URL` = `E2B_API_URL`), edvabe (conteneurs Docker), OpenSandbox (refus dans le cœur, adaptateur en brouillon). Avec une réécriture : vibemon (microVM KVM, MIT) réimplémente `envd` dans son agent invité et a fait passer les suites de tests **non modifiées** du SDK E2B contre lui [mesure tierce : 1007 réussis sur 1008 en js, 1444 réussis et 8 échecs en Python, 2026-10-12] ; CubeSandbox garde un clone Rust optionnel. Réécrire `envd` est donc possible, mais c'est un projet à part entière.
- **Essai réel** : les SDK js et Python 2.68.0, publiés et non modifiés, ont fait `create` + `commands.run` + `files.write` + `kill` contre un faux serveur d'une soixantaine de lignes. Le cas heureux n'utilise que **4 routes** (§7) ; le faux serveur en sert trois de plus pour les essais de `connect`, de santé et de `streamInput`. C'est la preuve que le palier 0 se limite à ces routes ; elle ne dit rien d'un vrai `envd`.
- **Recommandation** : API native de fire2 conservée ; ajouter, en option, un petit **adaptateur E2B** (6 à 9 routes **[déduction]**), un **vrai `envd` dans l'image** joint par vsock, et un **SDK épinglé testé en CI**. Palier 0 en 3 à 5 jours de travail estimés [déduction]. **Alternative** : pas de compatibilité, un client Go/TS maison au-dessus du `Exec` gRPC existant. Elle est plus simple mais ne profite ni de l'écosystème ni de la suite de tests de E2B (que vibemon a su exécuter telle quelle, voir section 7).
- Ce qu'il ne faut pas copier : le plan de contrôle multi-équipes (teams, projets, clusters, admin, `unstable/*`), les trois générations de routes (`v1/v2/v3`), `clientID`, le démarrage par `/init` + MMDS, l'API de templates v3 (upload par hash de fichier), le DNS joker comme seule voie, et la télémétrie quotidienne de l'offre « Embed ».

## 1. Méthode et périmètre

Lu en entier : `connectionConfig.ts`, `sandbox/index.ts`, `sandbox/commands/index.ts`, `commandHandle.ts`, `envd/api.ts`, `envd/rpc.ts`, `errors.ts`, `version.ts`, les parties HTTP de `sandboxApi.ts` (2566 lignes dont une majorité de docs) et de `filesystem/index.ts`. Lus en ciblé : `pty.ts`, `volume/`, `template/buildApi.ts`, `secret.ts`, `code-interpreter-js/src/sandbox.ts`. Côté serveur : `envd` (`main.go`, `auth.go`, `init.go`, protos, `envd.yaml`), le routage d'hôte partagé (`shared/pkg/proxy/host.go`) et les handlers `sandbox_create/kill/timeout` de l'API. Côté autres projets : CubeSandbox (README, `CubeProxy`, `CubeAPI/routes.rs`, `cube-envd`), OpenSandbox (OSEP-0027, `e2b-shim`, issue 800), agent-sandbox (exemple `envd-sandbox`), AgentENV (docs et tests e2e lus par `gh api`, sans clone).

Passe 2 (comblement des trous) : lus en plus `envd` en entier côté démarrage (`main.go`, `init.go`, `mmds.go`, `exporter.go`, `cgroup2.go`, `spawn_unix.go`, `start.go`), l'unité systemd et le script de provisionnement que E2B met dans chaque image (`envd.service.tpl`, `provision-runner.sh.tpl`, `distro/init.go`), le client vsock et la boucle `/init` de l'orchestrateur (`envd_vsock.go`, `envd.go`), le proxy partagé (`proxy.go`, `pool/client.go`, `stream_abort.go`), le gabarit du Code Interpreter, la CLI et les paquets `acp-js` et `desktop-js` du SDK ; et **clonés puis lus dans le code** : vibemon (`agent/src/envd`, `driver/src/ingress`), edvabe, Dormice et Open-Sandbox. Les essais de la section 7 ont tourné sur le SDK publié (`npm` et `pip`, version 2.68.0).

Le SDK Python n'est pas relu ligne à ligne. J'ai vérifié, en code et par un essai exécuté (section 7), qu'il appelle les mêmes routes (`post_v2_sandboxes`, en-têtes `E2b-Sandbox-*`, `sandbox_url`) et qu'il a la même liste de domaines ([connection_config.py:343-361][s-pycc]). Ses différences fines restent **[incertain]**.

## 2. Les deux plans

```
 SDK (js / python)
   │
   ├─ plan de CONTRÔLE ── HTTPS, JSON, en-tête X-API-KEY ─────────────► API E2B   (45 chemins dans le SDK js)
   │     create, kill, pause, connect, list, snapshots, templates…         │ choisit un nœud, gRPC vers l'orchestrateur
   │                                                                        ▼
   │                                                          orchestrateur ► Firecracker ► VM
   │                                                                        ▲   POST /init (jeton, user, env)
   └─ plan de DONNÉES ── HTTP + Connect RPC ──► proxy d'entrée ──► nœud ──► envd :49983  (dans la VM)
         commandes, PTY, fichiers, watch            │
         en-têtes : E2b-Sandbox-Id, -Port,          └─ route par l'hôte  <port>-<id>.<domaine>
                    X-Access-Token, Authorization:        ou par les en-têtes sur  sandbox.<domaine>,
                    Basic <user>:                         localhost et les IP
```

Le SDK ne passe **jamais** par l'API pour exécuter une commande. L'API ne fait que créer la VM et rendre trois choses : l'identifiant, la version d'`envd` et un jeton d'accès. Le reste du trafic va au proxy d'entrée, qui retrouve le nœud ([README infra, « Control plane and data plane never mix », l.41][i-readme]). Pour fire2 cela veut dire : la compatibilité se coupe en deux chantiers presque indépendants, une petite API REST et un tuyau vers `envd`.

## 3. Carte des fonctions (SDK js 2.68.0)

Convention : « API » = REST de contrôle ; « envd » = démon dans la VM. Toutes les requêtes API portent `X-API-KEY` et les en-têtes SDK (`lang`, `package_version`…) ([api/index.ts:121-131][s-api], [metadata.ts][s-meta]) ; le SDK n'impose aucun format de clé côté client (`validateApiKey` est sans effet, [connectionConfig.ts:59-65][s-cc]). Un en-tête `Authorization` peut remplacer la clé ([api/index.ts:108-113][s-api]). Une clé est pourtant **exigée côté client** : sans `E2B_API_KEY` ni `Authorization`, le constructeur lève `AuthenticationError` avant tout appel ([api/index.ts:108-118][s-api]). N'importe quelle chaîne non vide convient.

### 3.1 Cycle de vie (API)

| Fonction | Appel | Comportement réel et erreurs | Dépend côté infra |
|---|---|---|---|
| `Sandbox.create(tpl?, opts)` | `POST /v2/sandboxes`, option `Idempotency-Key` | Gabarit par défaut `base` ; 201 + `Sandbox` ; refuse `envdVersion < 0.1.0` (tue le sandbox, `TemplateError`) ([sandboxApi.ts:2235-2253][s-sapi]). Le corps `NewSandboxV2` a 15 champs (réseau, iam, volumes, autoPause…) ([openapi.yml:1461-1532][s-oapi]). 401 `AuthenticationError`, 429 `RateLimitError`, 503 `ServiceBusyError`, sinon `SandboxError` avec `statusCode` ([api/index.ts:23-48][s-api]) | planificateur, résolution de template, envoi de `/init`, jeton |
| `Sandbox.connect(id)` | `POST /v2/sandboxes/{id}/connect` | 200 déjà actif, 201 repris ; 404 → `SandboxNotFoundError` ([sandboxApi.ts:2337-2358][s-sapi], [openapi.yml:6160-6167][s-oapi]). Prolonge le timeout. | reprise depuis un snapshot |
| `sandbox.kill()` | `DELETE /sandboxes/{id}` | 204 ; **404 rend `false`, pas une erreur** ([sandboxApi.ts:1635-1649][s-sapi]) | arrêt de la VM, nettoyage |
| `sandbox.setTimeout(ms)` | `POST /sandboxes/{id}/timeout` | 204 ; chaque appel repart de « maintenant » ([openapi.yml:6192-6211][s-oapi]) | minuteur côté API |
| `sandbox.pause()` | `POST /sandboxes/{id}/pause` `{memory, requireHealthyGuest}` | 404 → `SandboxNotFoundError` ; **409 = déjà en pause, rend `false`** ([sandboxApi.ts:1994-2020][s-sapi]) | snapshot mémoire + disque |
| `sandbox.createSnapshot()` | `POST /sandboxes/{id}/snapshots` `{name, memory}` | rend `{snapshotID, names}` ; `snapshotId` se passe à `Sandbox.create()` comme un template ([sandboxApi.ts:2062-2105][s-sapi], [index.ts:736-780][s-index]) | snapshot, registre de templates |
| `Sandbox.fork(id)` | `POST /sandboxes/{id}/fork` `{timeout, count}` | tableau de `{sandbox}` ou `{error}` par copie ([sandboxApi.ts:2271-2318][s-sapi]) | snapshot en place + N reprises |
| `getInfo()` | `GET /sandboxes/{id}` | `SandboxDetail`, 12 champs obligatoires dont `clientID` (déprécié), `endAt`, `diskSizeMB`, `pausedRetentionSeconds` ([openapi.yml:1170-1184][s-oapi]) | base de données |
| `Sandbox.list()` | `GET /v2/sandboxes?metadata&state&startedAfter&template&order&limit&nextToken` | pagination par l'en-tête de réponse `x-next-token` ([paginator.ts:7][s-pag], [sandboxApi.ts:2410-2428][s-sapi]) | base de données |
| `getMetrics()` | `GET /sandboxes/{id}/metrics?start&end` | tableau de 9 champs (cpu, mémoire, disque) ; refuse un `envd < 0.1.5` ([index.ts:913-937][s-index]) | collecte des stats |
| `updateNetwork()`, `setPausedRetention()` | `PUT …/network`, `PUT …/paused-retention` | ne passent pas par `envd` | nftables / proxy de sortie ; réglage de TTL |
| `isRunning()` | envd `GET /health` | **502 = faux** ; 204 = vrai ([index.ts:575-597][s-index]) | proxy d'entrée |
| `getHost(port)`, `uploadUrl()`, `downloadUrl()` | aucun (calcul local) | `getHost` = `<port>-<id>.<domaine>` ; l'URL est signée seulement si un `envdAccessToken` existe. La signature est un SHA-256 de `chemin:opération:utilisateur:jeton[:expiration]` calculé **dans le SDK** avec le jeton, et `envd` la recalcule avec le même jeton ([index.ts:821-865][s-index], [signature.ts:30-58][s-sig], [auth.go:92-100][i-auth]) | DNS joker ; rien d'autre côté infra |

### 3.2 Commandes, PTY, fichiers (envd)

| Fonction | Appel envd | Comportement réel et erreurs |
|---|---|---|
| `commands.run(cmd, opts)` | `process.Process/Start`, flux serveur | **Par défaut, le SDK enveloppe la commande dans `/bin/bash -l -c <cmd>`** ; l'option `shell` permet d'en choisir un autre, qui doit commencer par l'exécutable ([commands/index.ts:34, 468-495][s-cmd]). 1er message `start{pid}`, puis `data{stdout\|stderr}`, puis `end{exit_code, error}`. Sortie ≠ 0 → `CommandExitError` ([commandHandle.ts:193-209][s-handle]). Le SDK envoie `Keepalive-Ping-Interval: 50` : le serveur doit répondre par des `keepalive` ([keepalive.go:10-31][i-keep]) |
| `commands.list/kill/connect` | `List`, `SendSignal(SIGKILL)`, `Connect` | `kill` rend `false` si le code Connect est `not_found` ([rpc.ts:251-275][s-rpc]) |
| `commands.sendStdin/closeStdin` | `SendInput`, `CloseStdin` | `closeStdin` exige `envd ≥ 0.5.2` |
| `commands.streamInput` | `StreamInput`, flux **client** | demande HTTP/2 en duplex ([streamingTransport.ts][s-stream]) ; **[incertain]** : sur `http://` sans TLS, undici ne négocie pas HTTP/2, donc ce chemin est probablement mort derrière un proxy HTTP/1.1 |
| `pty.create/connect/sendInput/resize/kill` | `Start` avec `pty{cols,rows}` (`/bin/bash -i -l`, `TERM=xterm-256color`), `SendInput`, `Update` | [pty.ts:104-172][s-pty] |
| `files.read(path, {format})` | `GET /files?path&username` | formats text, bytes, blob, stream ; 404 → `FileNotFoundError` ; `gzip` sur demande ([filesystem/index.ts:535-600][s-fs]) |
| `files.write/writeFiles` | `POST /files?path&username` | **multipart par défaut** ; `application/octet-stream` si flux, gzip ou `useOctetStream` (exige `envd ≥ 0.5.7`) ([filesystem/index.ts:688-700, 756-760][s-fs]). Réponse : **tableau** d'`EntryInfo {path, name, type:"file"}` ; vide → erreur `Expected to receive information about written file` ([filesystem/index.ts:791, 843][s-fs]). Les `X-Metadata-*` demandent `envd ≥ 0.6.2` |
| `files.list/makeDir/rename/remove/exists/getInfo` | `filesystem.Filesystem/ListDir, MakeDir, Move, Remove, Stat` | `exists` = `Stat` + code `not_found` ; `entry` à 12 champs ([filesystem.proto:53-71][i-fsproto]) |
| `files.watchDir` | `WatchDir`, flux serveur | `recursive` ≥ 0.1.4, `includeEntry` ≥ 0.6.3, réseaux montés ≥ 0.6.4 ([versions.ts][s-ver]) |
| `sandbox.git.*` | **aucun** : enchaîne `commands.run("git …")` | marqué *deprecated* ; zéro travail pour fire2 si `git` est dans l'image ([git/index.ts:998, 1016][s-git]) |
| `sandbox.mcp` | création lance `mcp-gateway --config …` par `commands.run` | exige une image `mcp-gateway` ; l'URL MCP est `https://50005-<id>.<domaine>/mcp` ([index.ts:343-362, 802-804][s-index]) |

### 3.3 Hors cycle de vie (API, sans lien avec `envd`)

- **Templates** : `Template.build()` appelle `POST /v3/templates`, des liens d'upload par hash de fichier, un déclenchement de build, puis du polling d'état ([buildApi.ts:76-303][s-build]) ; 18 chemins `templates*` dans le SDK. Les images de fire2 jouent déjà ce rôle.
- **Volumes** : `/volumes` (API) et `/volumecontent/{id}/*` (3 routes). La spec de contenu vient d'un dépôt privé de E2B (`belt-ref`) ([spec/README.md][s-spec]). Montage à la création par `volumeMounts`.
- **Secrets** : `/secrets`, métadonnées seulement ; les valeurs ne transitent pas ([secret.ts][s-secret]).
- **Webhooks et événements** : routes REST (`/events/webhooks`) **sans méthode dans le SDK** : `grep` dans `js-sdk/src` et `python-sdk` ne trouve que les fichiers de schéma générés [code].
- **Code Interpreter** : `runCode` parle à un serveur Jupyter dans la VM, port **49999**, en `POST /execute`, avec les mêmes en-têtes de routage et `X-Access-Token` ([code-interpreter-js/sandbox.ts:134-139, 210-222][s-ci], [consts.ts:2][s-ci-c]). Aucun appel API de plus ; seule l'image change (`template/start-up.sh` lance uvicorn sur 49999 [i-ci-up]).
- **Administration** : `teams`, `admin/*`, `unstable/*`, `management/*`, `clusters/*rigs`, `trust-bindings` n'ont aucun usage dans le SDK sandbox ; le SDK js filtre l'OpenAPI sur 7 étiquettes ([redocly.yaml:28-36][s-redoc]).

## 4. Le protocole `envd` en détail

**Transport.** Connect RPC en JSON (`useBinaryFormat: false`) pour les appels unaires et les flux serveur ([index.ts:201-206][s-index]) ; HTTP/2 sur TLS par défaut, HTTP/1.1 possible (`E2B_HTTP_VERSION=1.1`, [connectionConfig.ts:25-47][s-cc]). Deux services : `process.Process` (8 méthodes) et `filesystem.Filesystem` (9), plus `/health`, `/metrics`, `/envs`, `/files`, `/files/compose` pour le public et `/init`, `/freeze`, `/unfreeze`, `/collapse`, `/memory/reclaim`, `/fsfreeze`, `/fsthaw` marqués `x-internal` ([envd.yaml][i-envdyaml], [process.proto:5-21][i-procproto]). Le proxy d'entrée de E2B refuse ces routes internes aux clients ([envd_internal_routes.gen.go][i-int]).

**Authentification.** Deux niveaux indépendants.
- *Jeton d'accès* : en-tête `X-Access-Token`, envoyé par le SDK sur chaque requête dès que `envdAccessToken` est dans la réponse de création ([index.ts:188-190][s-index]). Si `envd` n'a pas de jeton, tout passe ; s'il en a un, seuls `GET /health`, `GET /files`, `POST /files` et `/init` passent sans lui, les fichiers étant alors soumis à une signature ([auth.go:27-63][i-auth], [auth.go:107-167][i-auth]). Le jeton est posé par `POST /init`. `/init` accepte la **première** requête sans preuve tant que `envd` n'a pas de jeton et qu'aucun hachage n'est publié dans le MMDS : c'est le cas hors Firecracker (`checkMMDSHash` rend « faux, absent » dès que `isNotFC` est vrai) comme dans une VM Firecracker sans MMDS configuré ([init.go:47-70, 79-83][i-init]). L'API E2B le dérive de l'identifiant par un HMAC-SHA256 dont la clé est une graine de l'API ([sandbox_envd_secret.go:29-31][i-secret]) : l'identifiant seul ne le donne pas, la clé de l'API si.
- *Utilisateur* : `Authorization: Basic base64("<user>:")`, sans mot de passe. Absent, `envd` utilise l'utilisateur donné par `/init`, sinon `root` ([context.go:17][i-ctx]). Le SDK met `user` seulement si `envd < 0.4.0` ou si l'appelant le demande ([rpc.ts:294-312][s-rpc]).

**Version.** Le SDK lit `envdVersion` dans la réponse de création, la parse avec une regex stricte (`^v?\d+(\.\d+){0,3}(-pre)?(+meta)?$`, [version.ts:1-2][s-vers]) et **branche son comportement dessus** : 8 seuils nommés entre 0.1.4 et 0.6.4 ([versions.ts:1-9][s-ver]). Le `envd` actuel est en 0.14.0 ([version.go:3][i-ver]). Donner une version trop basse fait perdre des fonctions (octet-stream, métadonnées) ; trop haute sans les avoir cause des 404 ou des corps inattendus. Ce que dit la version doit donc être vrai. À noter : le SDK n'impose jamais `/init` ; si l'API ne rend pas de `envdAccessToken`, il n'envoie pas `X-Access-Token` et un `envd` sans jeton laisse tout passer ([auth.go:57-60][i-auth]). `/init` sert aussi à régler l'horloge (champ `timestamp`), l'utilisateur et le dossier par défaut, les variables d'environnement et le nombre de CPU ([envd.yaml:38-100][i-envdyaml]) ; il est conçu pour être rejoué à chaque reprise d'un snapshot, car E2B crée un sandbox en **restaurant** un snapshot de gabarit, non en bootant un noyau ([README infra:39][i-readme]).

**Erreurs vues par le SDK sur le plan de données.** Le proxy d'entrée répond **502** avec un corps JSON `{sandboxId, message, code}` ; le SDK cherche deux **sous-chaînes** dans le message : `was not found` (sandbox disparu → `SandboxNotRunningError`) et `port is not open` (VM vivante, port fermé → `SandboxUnreachableError`) ; tout autre message de 502 devient un `SandboxUnreachableError` à état « inconnu », et un 502 en texte brut est accepté ([errors.ts:4-37][s-err], [rpc.ts:322-357][s-rpc]). E2B les écrit ainsi : « The sandbox was not found » et « The sandbox is running but port is not open » ([sandbox_not_found.go:28][i-nf], [port_closed.go:28][i-pc]). Après un échec de transport, le SDK fait un `GET /health` pour décider ([rpc.ts:141-160][s-rpc]).

## 5. Comment le SDK trouve le sandbox : le point dur

| Réglage | Effet | Source |
|---|---|---|
| `E2B_DOMAIN` seul (défaut `e2b.app`) | API = `https://api.<domaine>` ; sandbox = `https://<port>-<id>.<domaine>` **sauf** si le domaine est dans une liste codée en dur (7 domaines E2B), où c'est `https://sandbox.<domaine>` | [connectionConfig.ts:8-16, 503-509, 572-592][s-cc] |
| `E2B_API_URL` | remplace l'URL de l'API ; *déprécié* | [connectionConfig.ts:74-79, 503-507][s-cc] |
| `E2B_SANDBOX_URL` | une URL **unique** pour tout le plan de données, quel que soit le sandbox ; *déprécié* ; le routage passe alors par les en-têtes `E2b-Sandbox-Id` et `-Port` | [connectionConfig.ts:81-88, 572-577][s-cc], [index.ts:162-165][s-index] |
| `E2B_DEBUG=true` | API `http://localhost:3000`, envd `http://localhost:49983` ; **`Sandbox.create()` n'appelle même pas l'API** (id factice `debug_sandbox_id`) | [index.ts:327-333][s-index], [connectionConfig.ts:580-582, 609-612][s-cc] |

Conséquences pour fire2 :
1. HTTPS est codé en dur hors mode debug et hors `sandboxUrl`. Sans `E2B_SANDBOX_URL`, il faut un certificat joker et un DNS joker ; avec elle, un simple `http://hôte:port` suffit.
2. `sandbox.getHost(3000)` (URL de prévisualisation d'une appli dans le sandbox) a toujours besoin du DNS joker : `E2B_SANDBOX_URL` ne le couvre pas ([index.ts:553-559][s-index]).
3. Le Code Interpreter passe par la même fonction `getSandboxUrl`, donc par le même mécanisme d'URL fixe plus en-têtes ([code-interpreter-js/sandbox.ts:134-139][s-ci]).
4. Le champ `domain` de la réponse de création, s'il est présent, remplace `E2B_DOMAIN` pour construire l'hôte de chaque sandbox ([sandboxApi.ts:816][s-sapi], [sandbox/index.ts:146][s-index]) ; fire2 peut donc choisir le domaine côté serveur.
5. Un identifiant doit être `[a-z0-9]+` **pour le routage par hôte de E2B**, pas pour le SDK, qui ne le valide pas. Le proxy E2B coupe l'hôte au premier `-` ([host.go:214-238][i-host]) et valide `^[a-z0-9]+$` ([id.go:19, 33-39][i-id]) ; E2B génère `i` + une chaîne `uniuri` de `UUIDLen` caractères, soit 20 d'après ma connaissance de la bibliothèque **[incertain : bibliothèque non relue]** ([sandbox_create.go:55, 239][i-create], [id.go:29][i-id]). **fire2 génère un UUID avec tirets** ([http.go:175][f-http]) : il casserait le routage par hôte (l'identifiant serait coupé au premier tiret), pas celui par en-têtes si fire2 écrit son propre proxy (celui de Cube accepte les tirets : `^[%w_%-]+$`, [rewrite_phase.lua:35][c-rewrite]).
6. Les routes de repli par en-têtes de E2B ne s'appliquent qu'aux hôtes `sandbox.<domaine>`, `localhost` et aux adresses IP ([host.go:105-120][i-host]) : c'est précisément le cas d'un `E2B_SANDBOX_URL=http://adresse-ip:port`.

## 6. Le sous-ensemble minimal (palier 0)

But : `Sandbox.create()`, `commands.run()`, `files.write()`, puis `kill()` du SDK officiel contre fire2, avec `E2B_API_URL` et `E2B_SANDBOX_URL`.

**Plan de contrôle** (2 routes obligatoires, 1 utile) :

| Route | Contenu |
|---|---|
| `POST /v2/sandboxes` | accepte le corps `NewSandboxV2` (ne lire que `templateID`, `timeout`, `metadata`, `envVars` ; ignorer ou refuser le reste *avant* tout effet de bord, comme le fait l'OSEP-0027 ([e2b-shim README][o-shim])). Rend **201** `{templateID, sandboxID, clientID, envdVersion, envdAccessToken, domain?}` ; les 4 premiers sont requis par le schéma ([openapi.yml:1115-1149][s-oapi]) |
| `DELETE /sandboxes/{id}` | 204 ; 404 si inconnu |
| `GET /health` | pas appelé par le SDK, utile aux tests |

Erreurs : corps `{code, message}` ([openapi.yml:4224-4233][s-oapi]). Les codes 401, 429 et 503 ont chacun une classe d'erreur propre ([api/index.ts:23-48][s-api]). Le SDK ré-essaie (3 fois par défaut) les réponses marquées `Should-Retry: true`, et sans cet en-tête les 429, 502, 503 et 504 ; `Should-Retry: false` n'est jamais ré-essayé et le 401 ne l'est pas non plus ([retry.ts:4-11][s-retry], [connectionConfig.ts:100-116][s-cc]).

**Plan de données** (pour `commands.run` et `files.write`) :

| Route | Contenu |
|---|---|
| `POST /process.Process/Start` | Connect, flux serveur, JSON enveloppé (`application/connect+json`) ; messages `start`, `data`, `end` ; `keepalive` toutes les 50 s ([process.proto:69-97][i-procproto]) |
| `POST /files?path=&username=` | multipart, un ou plusieurs fichiers ; crée les dossiers parents ; rend un tableau d'`EntryInfo` ([envd.yaml:355-425][i-envdyaml]) |
| `GET /health` | 204 |

Par un `envd` réel, ces trois routes viennent gratuitement. Les écrire à la main en Go avec `connectrpc.com/connect` demande le service `Process` (Start, et pour la suite Connect, List, SendSignal, SendInput) et un `POST /files` : c'est faisable (l'agent actuel de fire2 fait 377 lignes avec un `Exec` en flux bidirectionnel, [agent.proto:8-29][f-proto]) mais chaque méthode de plus se paie en comportements à copier (PTY, exit code, signaux, utilisateurs, `cwd`).

**Ce que fire2 doit décider pour ce palier** :
- *Identifiant* : `[a-z0-9]+`, sans tiret (par ex. `i` + 20 caractères). C'est aussi plus court dans l'hôte.
- *Version d'`envd`* : annoncer exactement celle de l'`envd` embarqué (`envd -version`, [main.go:167-170][i-main]), pas une valeur choisie « pour que ça passe ». Cube annonce `0.2.0` seulement en **repli**, pour les gabarits dont aucune version n'a été relevée, la vraie version étant collectée à la création du gabarit ([constants.rs:5-14][c-const]) ; OpenSandbox prévoit `0.8.0` comme « candidat non validé » ([OSEP:41][o-osep]). Choix de la version, somme et correctif éventuel : §6.2.
- *Jeton* : générer un jeton aléatoire par sandbox, le stocker, l'envoyer à `envd` par `POST /init` depuis l'hôte, le rendre dans `envdAccessToken`. Il n'y a **aucune obligation** de le dériver par hachage comme E2B. Ordre et contenu exacts de `/init` : §6.3.
- *Authentification de l'API* : fire2 utilise `Authorization: Bearer <session>` ([auth_http.go:129-160][f-auth]). Le SDK sait envoyer un en-tête `Authorization` à la place de la clé (`apiHeaders`), mais la voie normale est `X-API-KEY` : il faut des clés d'API distinctes des sessions (révocables, sans expiration à 30 jours, [service.go:15][f-svc]).
- *Routage* : un seul point d'entrée qui lit `E2b-Sandbox-Id` et `E2b-Sandbox-Port`, retrouve le worker dans PostgreSQL, et transmet à ce worker par le réseau privé (Tailscale) ; le worker ouvre `exec.sock` et fait `CONNECT 49983\n` ([firecracker vsock.md:63-83][fc-vsock]). Le plus simple est que l'API fasse office de proxy d'entrée : c'est une **entorse** au principe de la section 2 (E2B a un `client-proxy` séparé de l'API, [README infra:41,95][i-readme]), acceptable tant qu'il y a une seule API, à revoir en multi-machines. Attention : Firecracker limite à 1023 le total des connexions vsock et des sockets hôte en attente de `CONNECT` ([vsock.md:68-71][fc-vsock]), et chaque flux de commande en occupe une. Flux longs et délais : §6.4 ; clés et routage multi-machines : §6.6.
- *Image* : `bash` et `git` présents (le SDK suppose `/bin/bash -l -c`, [commands/index.ts:34][s-cmd]), un utilisateur non-root `user` si l'on veut les chemins des exemples du SDK (`/home/user/…`) : le SDK ne le nomme que pour un `envd` < 0.4.0, au-delà `envd` utilise le `defaultUser` reçu par `/init`, sinon `root` ([rpc.ts:294-312][s-rpc], [context.go:17][i-ctx]), `envd` lancé au démarrage (aujourd'hui l'agent de fire2 est PID 1 et `FIRECRACKER_INIT=systemd` existe pour les images avec init, [ARCHITECTURE.md:90][f-arch]). Contenu minimal et lancement d'`envd` : §6.1 et §6.5.

```
 SDK ──POST /v2/sandboxes──► API fire2 ──job River──► worker ──► VM
  │       (X-API-KEY)           │ 201 {sandboxID:"i4k…", envdVersion:"0.14.0", envdAccessToken}
  │                             └─ worker : POST /init à envd (vsock 49983) : jeton, user, env
  └─POST /process.Process/Start─► API fire2 (proxy d'entrée, lit E2b-Sandbox-Id)
       E2b-Sandbox-Id: i4k…        └─► worker (réseau privé) ─► exec.sock "CONNECT 49983" ─► envd
       X-Access-Token: <jeton>                                    flux Connect renvoyé tel quel
```

### 6.1 Lancer `envd` dans une VM de fire2

**Qui le lance.** Chez E2B, `envd` est un service systemd, `Restart=always`, sans limite de redémarrage, avec `Delegate=yes`, `OOMScoreAdjust=-1000` et `Nice=-20`, installé dans chaque image au moment du build avec l'unité qui l'active ([envd.service.tpl:10-60][i-unit], [rootfs.go:47-52][i-rootfs]). Chez fire2, l'agent est le PID 1 par défaut (la VM passe à l'état `Running` environ 75 ms après le lancement de Firecracker, [vm.go:84][f-vm] ; ce n'est pas le temps d'arrivée de l'agent) et `FIRECRACKER_INIT=systemd` existe pour une image avec init ([vm.go:72-76][f-vm]). Trois façons de placer `envd`, par ordre de moindre changement :

| Option | Ce qu'il faut écrire | Ce que ça donne | Ce que ça coûte |
|---|---|---|---|
| A. Sous systemd | une unité calquée sur celle d'E2B (sans `ExecStartPre` de certificats), ajoutée à `install-agent.sh` avec le binaire | `envd` complet : cgroups avec limites, redémarrage automatique | on quitte le boot sans systemd, qui est la raison d'être de l'agent PID 1 : le boot s'allonge (non mesuré **[incertain]**) |
| B. L'agent reste PID 1 et lance `envd` en second enfant | environ 40 lignes dans `cmd/agent/init_linux.go` : activer les contrôleurs, démarrer `envd -verbose`, le relancer s'il meurt (le code qui relance l'agent existe déjà, [init_linux.go:25-52][f-init]) | boot inchangé ; `envd` tourne, avec des cgroups utilisables **si** on active `+cpu +memory +io` dans `cgroup.subtree_control` de la racine (l'init de fire2 monte `cgroup2` mais ne l'écrit pas, [init.go:70][f-initgo]) | on réécrit à la main ce que systemd donnait ; premier terrain d'erreurs |
| C. `envd` lancé par l'agent à la demande | rien dans l'init ; l'agent démarre `envd` à la première requête | rien au boot | la première requête paie le démarrage ; la boucle `/init` ne peut plus servir de sonde |

Recommandation **[déduction]** : B, avec A en repli (déjà prévu par `FIRECRACKER_INIT=systemd`). B garde la propriété qui distingue fire2 (boot rapide) ; A est ce qui est testé chez E2B.

**Ce que `envd` fait en mode Firecracker (sans `-isnotfc`) dans une VM sans MMDS et sans interface** (lu dans le code, **[incertain]** tant qu'il n'a pas tourné) :

| Composant | Ce qu'il fait | Dans une VM de fire2 |
|---|---|---|
| Boucle MMDS | toutes les 50 ms : `PUT http://169.254.169.254/latest/api/token`, client à 10 s de délai ; ne s'arrête qu'au premier succès ([main.go:205-206][i-main-fc], [mmds.go:132-170][i-mmds]). **Relancée à chaque `/init`**, 60 s ([init.go:385-389][i-initp]) | sans route, l'échec est immédiat (« réseau injoignable » **[déduction]**) : une vingtaine d'essais par seconde, sans bruit. **Piège pour l'étape réseau** : dès qu'une route par défaut existe, chaque essai part vers la passerelle, que rien ne fait répondre, et dure jusqu'à 10 s. Le contrôle du jeton d'un `/init` lit aussi le MMDS avec ce délai de 10 s, deux fois si `iptables` est présent **[déduction]** : un `/init` peut alors durer plus que le délai par essai de l'orchestrateur |
| Garde du premier `/init` | si l'`envd` n'a pas de jeton **et** que le MMDS n'existe pas, la première requête est acceptée sans preuve ([init.go:49-66][i-init]) ; avant cela, il essaie de lire le MMDS et, en cas d'échec, lance `iptables -t nat` pour « réparer » la route ([init.go:84-100][i-init], [mmds_route_linux.go][i-pin]) | sans `iptables` dans l'image, l'erreur est journalisée (au plus toutes les 10 s) et `/init` passe quand même. Le MMDS de Firecracker exige une interface réseau déclarée dans `network_interfaces` ([mmds-user-guide.md:21, 51][fc-mmds]) : **sans interface, pas de MMDS, donc pas de jeton vérifié par hachage** |
| Exportateur de journaux HTTP | tous les journaux de `envd` passent par lui ; il ne démarre qu'après avoir reçu une adresse du MMDS, et garde en attendant jusqu'à 8 Mio en mémoire, en jetant les plus vieux ([main.go:211-213][i-main-fc], [exporter.go:16-24][i-exp]) | **les journaux d'`envd` n'apparaissent nulle part sans `-verbose`**, qui ajoute la sortie standard ([logger.go:11-27][i-log]). À mettre dans la commande de lancement |
| Surveillant OOM | lit `/dev/kmsg`, 5 essais d'ouverture ([oom.go:20-30][i-oom]) | marche si `/dev` est un devtmpfs (l'init de fire2 le monte, [init.go:65][f-initgo]) et si le noyau journalise |
| Gestionnaire de CPU | met des vCPU en ligne par sysfs quand `/init` porte `cpuCount` ; un refus ne fait pas échouer `/init` ([init.go:352-359][i-init]) | omettre `cpuCount` tant que fire2 n'a pas de hotplug |
| cgroups v2 | crée `user`, `ptys`, `socats` **à la racine** de `/sys/fs/cgroup` ; une propriété dont le contrôleur n'est pas activé est sautée avec un message sur stderr ; si le système de fichiers n'est pas du cgroup2 ou si la création échoue, retombe sur un gestionnaire sans effet. Le drapeau `-no-cgroups` force ce repli ([main.go:605-660][i-main-cg], [cgroup2.go:130-148][i-cg]) | sous systemd, la racine a ses contrôleurs : limites complètes. Sous l'agent PID 1 sans écrire `subtree_control`, **`envd` marche sans aucune limite**, sans erreur visible |
| Lancement des commandes | chaque commande passe par `/bin/sh -c 'echo N > /proc/$$/oom_score_adj && exec [ionice nice] "$@"'`, dans le cgroup demandé par `clone3` avec `CLONE_INTO_CGROUP` ([spawn_unix.go:25-56][i-spawn]) | l'image doit avoir `/bin/sh` et `/proc` ; `ionice` et `nice` sont facultatifs ; `CLONE_INTO_CGROUP` demande un noyau ≥ 5.7 (connaissance du noyau, non relue ici) ; les noyaux invités de Firecracker sont en 5.10 et 6.1 ([guest_configs][fc-kcfg]), celui de fire2 n'a pas été relevé **[incertain]** |
| Redirection des ports | un scrutateur de ports et des `socat` (`exposeLocalhostPorts`) | rien à rediriger sans interface ; envoyer `exposeLocalhostPorts: false` dans `/init` évite le scrutateur **[déduction]** |
| Écouteur vsock | ouvert **avant** le TCP, seulement hors `-isnotfc` ; port pris → `envd` s'arrête ; autre erreur (noyau sans vsock) → TCP seul, message sur stderr ([main.go:504-526][i-main]) | le noyau de Firecracker a `VIRTIO_VSOCKETS` ([config CI][fc-kcfg]). Un échec silencieux est possible : le test d'acceptation doit **vérifier la vsock**, pas seulement lire les journaux |

**Test d'acceptation (à passer avant d'écrire une seule route d'adaptateur).** Chaque ligne est vérifiable seule :

1. `envd -version` affiche `0.14.0`, et `sha256sum` du binaire donne la somme épinglée (§6.2).
2. VM démarrée, l'hôte ouvre `exec.sock`, envoie `CONNECT 49983` et lit `OK <n>` ; sans `envd`, Firecracker ferme la connexion ([vsock.md:63-71][fc-vsock]).
3. Sur ce flux, `GET /health` rend 204.
4. `POST /init` avec `timestamp`, `accessToken` et `defaultUser` rend 204 et l'en-tête `X-Envd-Version: 0.14.0` ; le même `/init` avec un autre jeton rend 401 ; sans jeton, 401 aussi ([init.go:751-768][i-initerr], [init.go:49-70][i-init]).
5. `POST /process.Process/Start` (`echo`) avec `X-Access-Token` rend le flux `start`, `data`, `end` ; sans jeton, 401 ([auth.go:47-63][i-auth]).
6. `POST /files` multipart écrit un fichier que `cat`, passé par l'agent, retrouve.
7. `kill -9` d'`envd` : il revient, mais **sans jeton** (il vit en mémoire) : toute requête passe jusqu'au prochain `/init`. Mesurer le délai de retour et décider qui re-joue `/init` (l'hôte doit voir la coupure de la vsock).
8. Journaux visibles sur la console série avec `-verbose`.
9. Mesures à noter, pas à deviner : temps de boot jusqu'au premier `/init` 204, mémoire résidente d'`envd` au repos, CPU au repos pendant 5 minutes (la boucle MMDS à 50 ms).

### 6.2 Quelle version d'`envd`, et comment l'avoir

- **La version qui sert la vsock existe, publiée.** Le journal de changements d'`envd` donne `0.14.0 (2026-12-09)` avec « serve the API on vsock as well as TCP » ([CHANGELOG.md:1-8][i-chg]). L'orchestrateur de E2B tente la vsock pour un `envd` ≥ 0.14.0 ou ≥ `0.13.202612091420-11a22937480` (la version datée par commit, parue avant la 0.14.0), et aussi quand aucune version n'est connue. Il retombe en TCP quand la vsock est refusée ([version.go:50-55][i-minv], [envd_vsock.go:140-170][i-vs]).
- **D'où on la prend.** Binaire public `https://storage.googleapis.com/e2b-artifact-binaries/envd/v<version>/envd`, avec un `.sha256` à côté, en amd64 et en `arm64/` ([RELEASING.md:10-40][i-rel], [fetch-artifacts.sh:10-80][i-fetch], cible `pull-released` de [Makefile][i-mk]). Il n'y a pas de Release GitHub. Les étiquettes de version existent dans le monorepo interne de E2B, pas dans le dépôt public, qui n'est qu'un miroir : on ne peut donc pas retrouver une version par `git tag` ([RELEASING.md:1-8][i-rel]).
- **Ce qui a été mesuré** (HEAD et GET sur le bucket public, le 2026-12-23 **[mesure]**).

  | Fichier | Taille | Publié |
  |---|---|---|
  | `v0.14.0/envd` (amd64) | 11 964 540 octets | 2026-12-09 |
  | `v0.14.0/arm64/envd` | 11 075 708 octets | 2026-12-09 |
  | `v0.13.1/envd` (amd64) | 11 915 388 octets | |

  L'exécutable amd64 est statique, sans symboles. Sa somme SHA-256 est `a4dc1c3d337efceb8e56f50bf6a4b7c7501e479132f2b346b574ca50ee631493`, **identique** à celle du `.sha256` publié (somme arm64 : `cec30213…7dbb11`, même format). Le poids d'`envd` dans l'image est donc d'environ 12 Mo.
- **Le code lu est celui du binaire.** Entre la version 0.14.0 et le commit épinglé, seuls `go.mod` et `go.sum` d'`envd` changent (`git diff --stat 5ae95ad HEAD -- packages/envd`). Des chaînes du binaire publié (`strings`) reprennent des messages lus dans le code : le drapeau `isnotfc`, `vsock port %d is taken`, l'exportateur MMDS. Le binaire n'a pas été lancé comme serveur ici (voir §7).
- **Stratégie.** (1) Épingler la version et la somme dans le dépôt de fire2 (un fichier `envd.lock` : version, URL, SHA-256 amd64 et arm64) ; la montée de version est un commit explicite. (2) Télécharger à la construction de l'image, vérifier la somme, ne rien installer d'autre. (3) Ne patcher qu'en cas de besoin : le seul patch envisageable est de rendre l'écouteur vsock inconditionnel (la condition `!isNotFC`, [main.go:510][i-main]), ce qui permettrait `-isnotfc` (plus de MMDS, plus d'exportateur, plus d'OOM, plus de CPU) tout en gardant la vsock ; il faudrait alors compiler `envd` soi-même (`CGO_ENABLED=0 go build`, [Makefile][i-mk]) et rebaser à chaque version. Inutile tant que la 0.14.0 sans `-isnotfc` passe le test 6.1. (4) Un miroir dans les artefacts de fire2 : le bucket est public mais rien ne promet son maintien **[déduction]**. edvabe, en avril 2026, compilait `envd` à un commit épinglé parce que les binaires n'étaient pas publics ([07-open-questions.md:20-40][e-q2]) : la situation a changé depuis.
- **Annoncer la version réelle.** Le champ `envdVersion` de la réponse de création doit valoir la version de l'`envd` de l'image. Les projets qui **réécrivent** `envd` annoncent volontairement une version **plus basse** que la vraie pour que le SDK se prive des fonctions qu'ils n'ont pas : Dormice annonce `0.6.1` ([protocol.ts:1-11][d-proto]), Open-Sandbox `0.5.7` ([e2b-compatibility.md:1-8][os-doc]). Mentir vers le bas est sûr, mentir vers le haut ne l'est pas. Avec un vrai `envd`, annoncer la vraie version.

### 6.3 `POST /init` pas à pas

**Qui, quand.** L'orchestrateur de E2B appelle `/init` en boucle : pause de 5 ms entre les essais, délai propre à chaque requête, **un horodatage neuf à chaque essai**. La boucle ne s'arrête pas sur un 204 mais sur la **première réponse HTTP** : seule une erreur de transport (connexion refusée, délai dépassé) relance un essai. Un statut autre que 204 est ensuite une erreur du démarrage ([envd.go:403-445][i-envdinit], `loopDelay` [envd.go:42][i-envdinit], test du statut [envd.go:1087][i-envdinit]). C'est aussi la sonde de disponibilité d'`envd`, et rien n'est publié avant. Une variante « held », pilotée par un drapeau de fonctionnalité et réservée aux `envd` ≥ 0.10.0, garde un seul essai ouvert pendant tout le budget et n'en relance un qu'après une erreur de transport ([envd.go:131-137, 1040-1060][i-envdinit], [envd_held_init.go:50-61][i-held]) ; sa valeur par défaut n'est pas lue ici **[incertain]**. Il envoie `X-Access-Token` quand il connaît déjà le jeton, pour qu'un `/init` rejoué sur un `envd` déjà initialisé ne soit pas refusé ([envd.go:390-395][i-envdinit]). Côté fire2, le worker fait de même après le `Running` de Firecracker, avant de rendre le sandbox visible à l'API : le SDK ne reçoit l'identifiant qu'ensuite (§6.6 pour le jeton).

**Quoi envoyer.**

| Champ | Pour fire2 | Pourquoi |
|---|---|---|
| `timestamp` | heure de l'hôte, UTC, **recalculée à chaque essai** | `envd` règle l'horloge seulement si le guest retarde de plus de 50 ms ou avance de plus de 5 s, en ajoutant son propre délai de traitement ([init.go:1107-1112][i-init], [init.go:300-312][i-init]). Un `/init` plus ancien que le dernier appliqué ne change **rien** (ni jeton, ni variables, ni horloge) mais est répondu 204, **après** le contrôle du jeton : ne jamais rejouer un corps figé ([init.go:346][i-init]) |
| `accessToken` | jeton aléatoire du sandbox | pose le jeton. Sur un `envd` qui en a déjà un, un `/init` sans jeton ou avec un autre donne 401 ([init.go:49-70][i-init]) |
| `defaultUser` | `root` tant que l'image n'a pas d'utilisateur `user` | le SDK n'envoie plus d'utilisateur depuis `envd` 0.4.0 ; sans `defaultUser`, c'est `root` ([context.go:17][i-ctx]). L'image de fire2 a un `/home/user` mais on n'y a pas vérifié l'utilisateur **[incertain]** |
| `defaultWorkdir` | `/home/user` | répertoire des commandes quand le SDK n'en donne pas (le même que celui de l'agent de fire2) |
| `envVars` | les variables du `create` (`envVars` du corps) | **remplace** les variables « utilisateur » ([init.go:459-463][i-initset]) |
| `exposeLocalhostPorts` | `false` tant qu'il n'y a pas de réseau | un guest neuf ne redirige rien avant son premier `/init`, puis redirige sauf consigne contraire ([api.gen.go:412][i-gen]) |
| `cpuCount`, `hyperloopIP`, `volumeMounts`, `caBundle`, `lifecycleID`, `thaw` | omettre | rien de tout cela n'existe dans fire2 |

**Ordre face au code utilisateur.** (1) La VM démarre ; `envd` et les services de l'image démarrent en parallèle. (2) Le worker réessaie `CONNECT 49983` (E2B réessaie la vsock toutes les 5 ms tant qu'elle est refusée, [envd_vsock.go:248][i-vs]). (3) Il envoie `/init` en boucle jusqu'à la première réponse, qui doit être un 204. (4) Alors seulement, l'état passe à `running` dans PostgreSQL et l'API rend le 201.

Le jeton ne protège pas contre le code de l'utilisateur **[déduction]**. Ce code est root dans la même VM et peut lire la mémoire d'`envd`. Le jeton protège le chemin hôte → VM : quiconque atteindrait le proxy avec un identifiant. La fenêtre « `envd` démarré, `/init` pas encore reçu » n'est donc exploitable que depuis la VM, ce qui est déjà le cas d'usage ; l'identifiant n'est pas publié avant la fin de `/init`. Le vrai trou est le **redémarrage d'`envd`** (test 7 de §6.1). Le jeton n'est gardé qu'en mémoire : il disparaît. Sans jeton posé, `envd` laisse tout passer ([auth.go:52-63][i-auth]) et, dans une VM sans MMDS, accepte un premier `/init` sans preuve, jusqu'au `/init` suivant.

**Pourquoi `/init` est « conçu pour les reprises » et pourquoi cela compte ici.** Chaque champ ci-dessus existe parce que E2B crée un sandbox en **restaurant** un snapshot : la mémoire contient un `envd` déjà lancé, mais avec le jeton, les variables et l'horloge du *gabarit*, pas du nouveau sandbox. Pour fire2 à froid, `/init` n'est qu'un réglage ; il devient obligatoire quand les snapshots arrivent, et alors la boucle de 5 ms redevient une sonde de reprise (voir §12, « conséquences pour l'ordre »).

### 6.4 Le proxy de données et les flux longs

Ce que fait le proxy de E2B, et ce qu'un proxy fire2 doit au minimum reproduire :

| Réglage | Valeur chez E2B | Source |
|---|---|---|
| Délais de lecture, d'écriture, d'en-tête de réponse | **0 (aucun)** : un flux dure aussi longtemps que la commande | [proxy.go:68-79][i-proxy], [pool/client.go:56-64][i-pool] |
| Inactivité | connexions du proxy vers `envd` : 620 s ; côté client du proxy : 620 s + 10 s ; `envd` lui-même : 640 s. Le proxy ferme donc avant `envd`, jamais l'inverse, sinon une requête partirait sur une connexion déjà fermée par le serveur | [orchestrator/proxy.go:34][i-orchproxy], [proxy.go:76-79][i-proxy], [main.go:44][i-main] |
| HTTP vers `envd` | HTTP/1.1 (`ForceAttemptHTTP2: false`) ; `envd` ne sert **ni TLS ni h2c** (aucun `h2c` dans le paquet) ; côté client, le proxy accepte HTTP/1.1 **et h2c** | [pool/client.go:64][i-pool], [proxy.go:85][i-proxy] |
| Flux coupé en route | le proxy remplace la coupure par une dernière enveloppe Connect (drapeau « fin de flux ») portant `{"error":{"code":"unavailable","message":…}}`, **seulement si la coupure tombe entre deux enveloppes** et si la réponse est un flux Connect ; sinon il relance la coupure telle quelle et le client voit une connexion rompue | [stream_abort.go:24-60, 240-262][i-abort] |
| Connexions au sandbox | 5 essais de connexion avec attente de 100 ms, 200 ms… | [pool/client.go:66-110][i-pool] |

Ce que le SDK 2.68.0 fait de chaque fin de flux (essai sur le faux serveur de la section 7, js) :

| Le serveur… | Le SDK lève |
|---|---|
| ferme la connexion sans rien dire | `SandboxError` « [unknown] fetch failed » |
| envoie l'événement `end` mais pas l'enveloppe finale | `SandboxError` « missing EndStreamResponse » |
| envoie l'enveloppe finale avec `code: unavailable` (comme le proxy de E2B) | `SandboxUnreachableError` « sandbox injoignable, état inconnu » |
| envoie l'enveloppe finale sans événement `end` | `SandboxError` « Process exited without a result » |
| envoie `end` avec `exitCode: 3` | `CommandExitError` (code 3) |

**Valeurs réelles qui piègent.**
- `commands.run` envoie `Connect-Timeout-Ms: 60000` **par défaut** ([commands/index.ts:155, 380][s-cmd2], vu sur le fil à la section 7). Dans l'`envd` réel, ce délai devient l'échéance du contexte de la commande, lancée par `exec.CommandContext` : **la commande est tuée au bout de 60 s**, alors que la fermeture du client ne la tue pas ([start.go:36-45][i-start], [spawn_unix.go:29][i-spawn]). Le paquet `acp-js` du SDK, qui lance un agent de dev dans le sandbox, passe `timeoutMs: 0` (`background: true, stdin: true, timeoutMs: 0`, [transport.ts:173-184][s-acp]). Je n'ai pas relevé d'autre agent : l'adaptateur doit donc laisser `0` signifier « sans limite ». Dormice décrit l'inverse (le délai ne ferait que couper le flux) ; c'est une **divergence** de Dormice avec `envd`, pas le comportement de E2B ([shared.ts:17-27][d-shared]).
- Keepalive : le SDK demande `Keepalive-Ping-Interval: 50` ; `envd` envoie un événement `keepalive` à cette cadence, 90 s sans l'en-tête ([keepalive.go:10-31][i-keep]). Dormice borne à 30 s, vibemon lit le même en-tête avec 90 s par défaut ([shared.ts:25-26][d-shared], [connect.rs:351][v-conn]). Un proxy qui coupe un flux muet avant 50 s casse les commandes longues.
- Annulation : si le client ferme, `envd` ne tue pas la commande (elle vit sur un contexte d'arrière-plan). Le SDK rattrape par `commands.connect(pid)`.
- `streamInput` (entrée en flux client) passe par `fetch` avec `duplex: 'half'`. **Essai** : sur HTTP simple (`http://`, HTTP/1.1), avec un serveur Node qui lit tout le corps puis répond, le SDK js envoie bien les deux enveloppes (`start`, puis `data`) et se termine : le chemin n'est pas mort, comme le supposait la version précédente de ce document. Le vrai duplex (réponse avant la fin de l'envoi) n'a pas été essayé **[incertain]**. Le SDK Python utilise HTTP/1 sur `http://` et h2 par ALPN sur `https://` ([client_async/__init__.py:126-137][s-pyhttp]), valeur par défaut `"2"` ([connection_config.py:52][s-pyhttp2]).
- Les SDK n'ont pas besoin de `streamInput` pour le palier 0 : les agents ACP envoient leur entrée par `sendStdin` (appel unaire `SendInput`) ([transport.ts:217][s-acp]).
- Limite vsock de Firecracker : **1023** connexions et sockets en attente de `CONNECT` au total ; à la limite, le plus vieux socket d'hôte qui attend son `CONNECT` est fermé ; si toutes les places sont des connexions établies, la nouvelle est rejetée ([vsock.md:63-71][fc-vsock]). Un flux de commande, un flux de fichier et une veille de répertoire occupent chacun une place, pendant toute leur durée. Pour un agent de dev, quelques dizaines suffisent ; une limite par sandbox dans le proxy (E2B a `connlimit`, [proxy.go][i-proxy]) évite qu'un client affame les autres.
- **Pendant une pause**, les flux ouverts cassent. Le SDK réagit à une rupture par un `GET /health` ; si ce contrôle traverse l'entrée du proxy et que le sandbox se réveille sur trafic, la pause est défaite. vibemon garde la réponse **ouverte et muette** jusqu'à la reprise, à la mort du sandbox ou 620 s (valeur égale à l'inactivité du proxy de E2B) ([hold.rs:1-27][v-hold]). E2B règle le même problème côté proxy : son `GET /health` sur le port d'`envd` est « route seulement », il ne relance jamais un sandbox en pause et répond `not found` ([proxy.go:123-134, 323-331][i-traffic2], [paused_resumer.go:26-37][i-pr]). Le trafic réel vers un sandbox en pause peut, lui, le relancer, selon son réglage d'auto-reprise (non lu en détail ici). À lire avant d'écrire la pause.

**Ce qui échoue en HTTP simple (vibemon).** Le mode `plain` de vibemon (`E2B_API_URL` + `E2B_SANDBOX_URL`, HTTP/1.1) échouait sur « 70 tests et 26 erreurs » de la suite Python au départ, **avant correctifs**, ce qui montre le chiffre d'une compatibilité naïve ; ces échecs ne sont pas détaillés par catégorie dans le dépôt. Le mode final de ses résultats est TLS avec domaine joker ([e2e/README.md:49-79][v-e2e]). Côté agent, vibemon sert HTTP/1.1 **et h2c** avec `hyper_util::...::auto::Builder` ([server.rs:248][v-agent]) ; côté entrée, il parle HTTP/1.1 vers le guest avec des noms d'en-têtes capitalisés « comme le proxy Go de E2B » ([proxy.rs:352-358][v-ing]). Seul le routage par hôte (`getHost`, URL signées) est hors de portée du mode simple, le reste du protocole passe en HTTP/1.1.

### 6.5 Gabarits : de `templateID` à une image fire2

- **Ce que le SDK impose.** `templateID` vaut `'base'` par défaut ([sandbox/index.ts:77][s-index]) et `'code-interpreter-v1'` pour `runCode` ([consts.ts, sandbox.ts:132][s-ci]). Le serveur répond avec l'identifiant et la version d'`envd` ; rien d'autre n'en dépend.
- **Ce que fire2 a aujourd'hui.** Un seul gabarit : `Image` est enregistré et transmis, mais la création d'une VM ne prend ni image ni gabarit ([state.go:57-64][f-state]) ; chaque volume est un instantané dm-thin de **l'unique volume de base** du pool ([pool.go:104-134][f-thin]). La correspondance est donc : `templateID` → un volume de base nommé, importé dans le pool de chaque worker (aujourd'hui par Ansible, `fire2-thinpool-import-base`). Pour deux gabarits, il faut deux volumes de base et un choix par nom au moment de `CreateVolume` ; un identifiant de gabarit dans la table `sandboxes` ; et, en multi-machines, que **tous** les workers aient importé le même volume (sinon l'ordonnanceur doit le savoir). C'est le cœur du travail « gabarits », et il se fait sans API de build : un « template » peut rester un nom d'image importée à la main (§11).
- **Ce que E2B met dans une image** (pour savoir quoi copier) : `envd` à `/usr/bin/envd` et son unité activée, la synchronisation d'horloge (chrony, dont un sélecteur de source au boot), SSH, des unités masquées (`systemd-firstboot`, attente réseau, `serial-getty@ttyS0`…), le tout par un script de provisionnement qui s'exécute **dans la VM** puis fige le système de fichiers ([distro/init.go:20-70][i-distro], [provision-runner.sh.tpl][i-prov2]). fire2 a déjà la moitié (`install-agent.sh` masque des unités et installe l'agent, [install-agent.sh][f-install]) ; il manque `envd`, son unité (si option A) et le dossier d'exécution.
- **Contenu minimal pour que `create` + `run` + `write` marchent** : `/bin/bash` (le SDK enveloppe chaque commande dans `bash -l -c`, §3.2), `/bin/sh` (enveloppe d'`envd`), `git` (le SDK `git.*` lance `git`), `/proc` monté, un `/home/user`. Le test de 6.1 n'en exige pas davantage.
- **`code-interpreter-v1` (Jupyter, port 49999).** Le gabarit officiel part de l'image Docker `python:3.13`, ajoute Node 20, des paquets système, `requirements.txt` (jupyter-server 2.21.1, ipykernel, pandas, matplotlib, numba, librosa, opencv…), les noyaux Python, JavaScript, R, bash et Java (le build de production prend la liste complète par défaut ; les builds de test et Docker se limitent à Python et JavaScript, [build_prod.py:15][ci-bp], et `build_test.py:8` dans le même dossier), puis un serveur FastAPI/uvicorn sur **49999** qui parle à Jupyter par un socket Unix `/run/e2b-jupyter/server.sock` ([template.py:7-135][ci-tpl], [start-up.sh][i-ci-up]). Il crée **au démarrage** un contexte Python et un contexte JavaScript ([main.py:34-52][ci-main]) : Node n'est donc pas facultatif. `GET /health` rend `OK`. Ce n'est pas une image légère (poids non mesuré **[incertain]**), et ce n'est pas utile à un agent de dev qui a déjà un shell ; palier 4, comme au §7.

### 6.6 Clés d'API, jetons et multi-machines

- **Clé d'API de E2B.** `e2b_` + 40 caractères hexadécimaux (20 octets aléatoires) ; en base : le hachage SHA-256 de ces 20 octets (préfixe `$sha256$`) et un masque (deux premiers et quatre derniers caractères) ; la clé en clair n'est montrée qu'une fois ([key.go:15, 66-85][i-keys], [sha256.go:20][i-keys2], [constants.go:3][i-keys3]). La vérification refuse un mauvais préfixe, décode l'hexadécimal, hache, compare ([key.go:100-112][i-keys]). **Le SDK n'exige que « non vide »** : l'essai de la section 7 passe avec la clé `x`.
- **Pour fire2.** Aujourd'hui, l'authentification est une table `sessions(token PK, user_id, expires_at nullable)` avec des jetons **en clair** ([008_users_and_sessions.sql:10-17][f-mig], [010:1-5][f-mig2]) ; l'outil `devtoken` émet des sessions sans expiration pour les outils (MCP, CLI). Proposition **[déduction]** : une table `api_keys(id, user_id, hash, masque, nom, créée, dernière utilisation, révoquée)`, une clé de 160 bits aléatoires hachée en SHA-256 (un hachage rapide suffit pour une valeur aussi aléatoire), un en-tête `X-API-KEY` accepté **en plus** du `Bearer` du middleware actuel ([auth_http.go:129-160][f-auth]). Rotation = créer la nouvelle, révoquer l'ancienne ; mettre à jour « dernière utilisation » au plus une fois par minute pour ne pas écrire à chaque requête.
- **Le plan de données n'a pas de clé d'API.** Les requêtes vers `envd` portent `X-Access-Token` et `E2b-Sandbox-Id`, jamais `X-API-KEY` (vu sur le fil, section 7). Le proxy ne peut donc pas rattacher la requête à un utilisateur par la clé : il lit l'identifiant, retrouve le worker et laisse `envd` vérifier le jeton, comme E2B. Un contrôle de plus au proxy est possible si le hachage du jeton est dans la ligne du sandbox **[déduction]**.
- **Jeton par sandbox : deux voies.** E2B le dérive à la demande : HMAC-SHA256 de l'identifiant avec une graine de l'API ([sandbox_envd_secret.go:29-31][i-secret]), aucun stockage, mais une graine à protéger et à ne jamais changer. Un jeton aléatoire stocké dans la ligne du sandbox est plus simple à raisonner, **à condition de ne pas le mettre dans les arguments du job River**, que River enregistre dans PostgreSQL **[déduction sur le stockage par River]**. Le job de création de fire2 ne porte que l'identifiant du sandbox, le reste est lu dans la ligne ([create_sandbox_worker.go:21-29][f-job]) : le jeton peut rester dans la ligne.
- **Routage multi-machines.** `sandboxes` porte déjà le lien vers le worker (migration 005). Le proxy retrouve le worker par une requête PostgreSQL (avec un cache de quelques secondes). Autre approche : agent-sandbox/agent-sandbox met le worker dans l'identifiant (`<clé>-<worker>-<aléa>`) et route sans table (sandbox-id.md, README du projet, non cloné **[doc tierce]**, page de la branche principale, non épinglée) ; cela évite une requête mais lie le sandbox à son worker pour toujours, ce qui contredit une migration ou une reprise ailleurs. Garder la table.
- **En-têtes de trafic.** L'en-tête de requête est `e2b-traffic-access-token` ([metadata.go:5][i-traffic], lu par le proxy client à [proxy.go:323][i-traffic2]). Sa valeur n'existe que si `network.allowPublicTraffic` vaut `false` ; elle est rendue dans `trafficAccessToken` à la création ([sandbox_envd_secret.go:39-56][i-secret]). **Le SDK js ne l'ajoute pas tout seul** : il garde la valeur dans l'objet ; la CLI l'ajoute pour `port-forward` ([port_forward.ts:87][s-pf]) et le SDK Python du Code Interpreter l'envoie sous la forme `E2B-Traffic-Access-Token` ([code_interpreter_async.py:209, 293][s-cipy]). Pour fire2 : ne pas rendre `trafficAccessToken` au palier 0 ; le champ est facultatif ([openapi.yml:1140-1144][s-oapi]). Il devient utile au palier 2 (ports publics).

## 7. Paliers suivants

| Palier | Ajoute | Routes API | Exige de l'infra fire2 |
|---|---|---|---|
| 1 : usage courant | `connect`, `getInfo`, `list`, `setTimeout`, `isRunning`, `files.*`, `commands.*`, PTY, `watchDir` | +4 (`GET/POST …`) | rien de nouveau si `envd` réel ; **une limite de durée par sandbox** (aujourd'hui `ttl`, [http.go:121-123][f-http]) ; liste filtrée par `metadata` |
| 2 : réseau | URL de port (`getHost`), `allow_internet_access`, `network.allowOut/denyOut`, `trafficAccessToken` | +1 (`PUT …/network`) | réseau sortant, proxy d'entrée par port, DNS joker pour `getHost` |
| 3 : états | `pause`, `connect` sur un sandbox en pause, `createSnapshot`, `create(snapshotId)`, `fork`, `autoPause` | +5 | snapshots (fin de la section 12) |
| 4 : écosystème | Code Interpreter (image avec Jupyter, port 49999), `mcp`, métriques | +1 | images supplémentaires, collecte |
| Hors périmètre | templates v3, volumes, secrets, iam, webhooks, `teams`, `admin` | ~30 | voir section 11 |

Chaque palier a un test de réussite objectif : **la suite de tests du SDK**. Le dépôt E2B livre 126 fichiers de test pour js-sdk, dont `tests/sandbox/commands/` (10 fichiers) et `tests/sandbox/files/` (14 fichiers), qui créent de vrais sandboxes ([tests/][s-tests]). Elle suppose des templates construits par l'API (`buildTemplate`, [setup.ts:32-70][s-setup]). vibemon la lance pourtant **sans modification** (Python et js, en mode TLS et DNS joker), après avoir implémenté l'API de templates v3 pour que le SDK construise `base` et `httpbin` ; son mode HTTP simple échoue sur `getHost` et les URL signées « par construction » ([e2e/README.md][v-e2e]) **[mesure tierce]**. Pour fire2, une suite réduite aux dossiers `commands/` et `files/` avec un gabarit prêt est plus réaliste **[déduction, non essayé]**.

**Essais exécutés ici [mesure].** Le SDK js et le SDK Python 2.68.0 (installés depuis `npm` et `pip`) ont tourné contre un faux serveur d'une soixantaine de lignes. Pour `create`, `run`, `write` et `kill`, il ne reçoit que `POST /v2/sandboxes`, `DELETE /sandboxes/{id}`, `POST /process.Process/Start` et `POST /files` (il sert aussi `…/connect`, `/health` et `StreamInput` pour d'autres essais) (scripts dans [outils/bancs/sdk-test](../outils/bancs/sdk-test/fake.mjs), avec leur [README](../outils/bancs/README.md)). Résultats :
- `create`, `commands.run`, `files.write` et `kill` passent avec seulement `E2B_API_URL` et `E2B_SANDBOX_URL`, dans les deux SDK ; aucun appel à `/init` ni à `/health` dans le cas heureux. L'en-tête `X-API-KEY` est exigé non vide, sans contrôle de préfixe.
- Corps de création js : `{"templateID":"base"}` seul ; Python ajoute `"metadata":{}` et `"envVars":{}`. Requête `Start` : `E2b-Sandbox-Id`, `E2b-Sandbox-Port: 49983`, `Connect-Timeout-Ms: 60000`, `Keepalive-Ping-Interval: 50`, `X-Access-Token` seulement si la création a rendu `envdAccessToken` ; `/files` rend un tableau d'`EntryInfo`.
- `Sandbox.connect(id)` (js et Python) fait `POST /v2/sandboxes/{id}/connect`, puis envoie bien `E2b-Sandbox-Id` et le jeton (le défaut vu par edvabe sur Python 2.20 n'existe plus).
- `streamInput` sur HTTP/1.1 simple, contre un serveur qui lit tout le corps avant de répondre : les deux enveloppes (`start`, `data`) arrivent. Un vrai duplex n'est pas testé.
- Fautes de flux côté js : connexion coupée → `SandboxError` ; fin sans trame `end-stream` → « missing EndStreamResponse » ; trame d'erreur `unavailable` → `SandboxUnreachableError` ; code de sortie 3 → `CommandExitError`.
- **Non fait : le vrai `envd` n'a pas été lancé.** J'ai récupéré le binaire publié 0.14.0 (somme vérifiée, `-version` lu) ; son lancement comme serveur n'a pas été autorisé dans cet environnement, je l'ai supprimé. Un essai local reste à faire par l'auteur (ci-dessous).

**Étape zéro sans VM, sans fire2 :** lancer le vrai `envd` sur la machine de dev (`envd -isnotfc -no-cgroups -port 49983`) et pointer le SDK dessus avec `E2B_DEBUG=true`. Le mode debug utilise `http://localhost:49983` et ne contacte pas l'API ([index.ts:327-333][s-index]) ; les tests de E2B tolèrent ce cas (« expected if the test runs with local envd », [setup.ts:97-100][s-setup]). Cela prouve le contrat SDK ↔ `envd` avant d'écrire une ligne de fire2. Le flux est le même qu'utilise l'exemple `envd-sandbox` de agent-sandbox (`--isnotfc --no-cgroups --port 49983`, [Dockerfile:90-95][a-df]).

## 8. Ce que les autres projets ont fait

| Projet | Approche | Routage des données | `envd` | Licence |
|---|---|---|---|---|
| **CubeSandbox** (Tencent, 13,7 k étoiles) | API Rust « compatible E2B » ; plus de 50 déclarations de route dont `fork`, `rollback`, `snapshots`, `volumes` ([routes.rs][c-routes]) | hôte `<port>-<id>.<domaine>` d'abord, **repli par en-têtes** pour `E2B_SANDBOX_URL` ([rewrite_phase.lua:26-47][c-rewrite], [multi-node-deploy.md:239-249][c-multi]) ; un « sidecar » Python qui réécrit l'hôte pour les SDK sans `E2B_SANDBOX_URL` ([README][c-sidecar]) | le `envd` Go **par défaut** ; un clone Rust (`cube-envd`, ~14 700 lignes) optionnel ([cube-envd/README.md:12][c-envd]) | Apache-2.0 (en-têtes) ; GitHub dit `NOASSERTION` **[incertain]** |
| **AgentENV** (kvcache-ai, Firecracker, 3,9 k étoiles) | API E2B maison en Rust ; en mode mono-nœud `E2B_SANDBOX_URL` = `E2B_API_URL` (**même serveur** pour les deux plans), et une variable de proxy séparée dans les tests e2e ; tests e2e avec les SDK Python et TS et la CLI | un seul point d'entrée ([e2b.md][a-doc], [09_e2b_compat.sh][a-e2e]) | `envd` réel : le dépôt n'en embarque qu'un **client** Rust ([envd/README][a-envd]) ; que le serveur `envd` tourne dans ses microVM Firecracker vient du README d'agent-sandbox, une source tierce ([agent-sandbox README:16][as-readme]) **[doc tierce, non vérifié dans le code d'AgentENV]** ; l'API de contenu de volume n'est pas gérée | MIT |
| **OpenSandbox** (Alibaba, 18,6 k étoiles) | **refus** dans le cœur (issue 800 ouverte en avril 2026, décision d'un mainteneur le 2026-05-07, en chinois : l'API e2b est celle d'un produit SaaS, pas un standard ouvert ; abstractions différentes ; engagement de maintenance à long terme) ; en novembre, OSEP-0027 écrite par un contributeur : adaptateur optionnel, `envd` d'origine non modifié, statut **brouillon**, « aucun engagement d'implémentation, de publication ni de maintenance ». Le binaire `e2b-shim` n'enregistre aucune route E2B ; le paquet `pkg/adapter` code `POST /v2/sandboxes` et `DELETE` mais aucune sous-commande ne le monte ([issue][o-issue], [OSEP:41, 47, 63, 280][o-osep], [shim:5-20][o-shim]) | la dépréciation de `E2B_SANDBOX_URL` est notée comme risque : son retrait bloquerait les montées de version du SDK ([OSEP:325][o-osep]) | `envd` d'origine, jamais un pont `execd` → `envd` | Apache-2.0 |
| **vibemon** (stencil-hq, 169 étoiles, MIT, Rust, KVM/HVF) | API E2B complète (toutes les opérations de l'OpenAPI routées, dont `fork`, `snapshots`, templates v3) ; `E2B_SANDBOX_URL` pointe vers l'API, qui route par `E2b-Sandbox-*` ; en production, TLS joker et `E2B_DOMAIN` seul ([README][v-readme], [e2b-compat.md][v-compat]) | mêmes deux modes que E2B | **réécrit** dans l'agent invité `vmon-agent` (Process, Filesystem, `/init`, `/files`, signatures, `/freeze`) ; transport Connect, HTTP/1.1 et h2c | MIT |
| **edvabe** (contember, 11 étoiles, MIT, Go) | binaire unique pour portable : API E2B locale, sandboxes en conteneurs Docker, `envd` d'origine injecté dans chaque gabarit ; son README parle de ~6 000 lignes de protocole `envd` qu'il évite de réécrire ([README][e-readme]) | `E2B_SANDBOX_URL`/en-têtes **[incertain : non relu]** | `envd` réel | MIT |
| **agent-sandbox** (K8s SIG) | exemple, pas de compatibilité API : `envd` comme point d'entrée d'un conteneur | `kubectl port-forward` ([README][as-readme]) | `envd` réel `--isnotfc` | Apache-2.0 |
| **Dormice** (BitMiracle-AI, ~1,9 k étoiles, Apache-2.0, TS) | démon qui réimplémente `envd` lui-même (`/e2b/envd`), sandboxes Docker + gVisor ; annonce volontairement `0.6.1` ; pas de `StreamInput`, et `Connect-Timeout-Ms` ferme seulement le flux (l'`envd` réel tue la commande) ([protocol.ts:1-11][d-proto], [shared.ts:17-27][d-shared]) **[code lu]** | en-têtes | **réécrit** | Apache-2.0 |
| **agent-sandbox/agent-sandbox** (Go, 248 étoiles ; **non cloné**, lu par `gh api` sur `main` au commit `7f7c762`, 2026-12-23) | `envd` réel, 0.2.10 construit depuis l'étiquette `2025.33` d'`e2b-dev/infra` (`templates/envd/README.md`) ; identifiant `<clé>-<worker>-<aléa>` : le segment worker route sans consultation de base, et il sert d'identité à Workerlet (`docs/sandbox-id.md`) | par l'identifiant | `envd` réel | **[incertain : GitHub ne détecte pas de licence]** |
| **Open-Sandbox** (dépôt personnel, K3s + gVisor) | compagnon Go qui n'est pas l'`envd` réel, annonce `0.5.7` ; ni pause, ni snapshot, ni `watch` ([e2b-compatibility.md][os-doc]) ; **à ne pas confondre** avec OpenSandbox d'Alibaba | en-têtes | réécrit | Apache-2.0 |
| Autres, lus par README seulement | kuasar-sandbox/orchestrator ; cocoonstack/sandbox-operator (proxy `envd`, **AGPL-3.0**) ; superduck-ai/e2b-local (Docker) ; traumventures/e2b-minimal (l'orchestrateur officiel dans un conteneur) | | | |
| **E2B « Embed »** | l'offre de E2B elle-même : tout le runtime sur une machine (Docker Compose, Terraform, K8s), « même SDK, même API » ; **un rapport d'usage par jour** vers E2B, désactivable ([embed/README.md][i-embed]) | DNS joker | `envd` réel | Apache-2.0 |

Trois leçons, de projets indépendants (dépôts relevés par une recherche GitHub « e2b compatible » le 2026-12-23 ; la liste n'est pas exhaustive).
1. **La plupart embarquent l'`envd` d'origine** (Cube, AgentENV selon le README d'agent-sandbox, edvabe, OpenSandbox, agent-sandbox). Quatre l'ont réécrit : Cube (clone Rust optionnel), vibemon (seul chemin, avec un banc de 1 000 à 1 450 tests du SDK), Dormice et Open-Sandbox (sans banc, avec des écarts : pas de `StreamInput`, pas de kill sur délai). Un clone n'est viable qu'avec cette suite. **Les réimplémentations annoncent une version basse** (0.5.7, 0.6.1) pour que le SDK n'appelle pas ce qu'elles n'ont pas ; un `envd` réel déjà utilisé tourne en 0.2.10.
2. **La partie coûteuse n'est pas l'API de création**, c'est le routage des données et le DNS joker ; Cube a écrit un sidecar de plus pour cela.
3. **Les mainteneurs craignent la dette** : Alibaba a refusé dans le cœur et ne l'accepte qu'en périphérie, en citant le risque d'une « misleading equivalence » ([OSEP:47][o-osep]).

## 9. Avantages, coût, risques, licence

**Avantages.**
- Deux SDK officiels (js, Python) et une CLI sans écrire un client. Les harnais d'agents qui ont déjà une intégration E2B passent à fire2 en changeant deux variables **[incertain : je n'ai pas relevé de liste d'intégrations]**. Les agents de dev eux-mêmes (Claude Code, Codex) n'utilisent pas le SDK E2B ; ils passent par un shell ou par MCP. La valeur est pour ceux qui construisent le harnais **[déduction]**.
- Une suite de tests gratuite (section 7) et un test de réussite non ambigu pour un portfolio : « le SDK d'une société établie fonctionne tel quel contre mon orchestrateur ».
- Côté données, un `envd` éprouvé : PTY, watch, signaux, flux de fichiers, `X-Metadata`, mise à jour à chaud, limites de mémoire et de CPU.

**Coût** [déduction, sauf mention].
- Palier 0 : 2 routes + proxy d'entrée + `POST /init` + clés d'API + image avec `envd`. Estimation 3 à 5 jours de travail pour une personne.
- Maintenance : l'API évolue vite (trois générations de routes de création, SDK 2.68.0, `envd` 0.14.0, dépréciations en série dans le CHANGELOG). Il faut épingler une version du SDK et d'`envd`, les tester en CI, et suivre le CHANGELOG à chaque montée.
- Poids de l'image : un binaire Go de plusieurs Mo dans chaque rootfs **[incertain : non mesuré]**.

**Risques.**
1. *Retrait de `E2B_SANDBOX_URL` à la prochaine version majeure* ([CHANGELOG:170][s-changelog]). Repli : hôte `<port>-<id>.<domaine>` (certificat joker, DNS joker), ou un sidecar local comme celui de Cube (un patch de `get_sandbox_url`). Ce repli casse l'objectif « simple à installer ».
2. *Mensonge de version* : annoncer une version d'`envd` sans les fonctions correspondantes.
2bis. *Mode de lancement d'`envd`* (la lecture du code, §6.1, montre que le mode Firecracker tolère l'absence de MMDS et de carte réseau ; limites cgroups : systemd ou `subtree_control` ; logs : `-verbose`) : `-isnotfc` retire l'écouteur vsock ; le mode Firecracker le garde mais attend un MMDS (interrogé toutes les 50 ms sans fin si absent), un exportateur de logs HTTP, des cgroups v2 et une surveillance mémoire ([main.go:197-215, 302-317, 510-525][i-main], [mmds.go:132-170][i-mmds]). Ce que ce mode fait dans une VM sans interface réseau n'a pas été essayé **[incertain]**. Repli : patcher la condition `!isNotFC` de l'écouteur vsock, au prix d'un fork à rebaser.
3. *Exposition d'`envd` dans la VM* : il écoute aussi en TCP `0.0.0.0` ([main.go:357][i-main]) et tourne en root. Sans jeton posé par `/init`, un processus de la VM l'atteint sans preuve ([auth.go:52-63][i-auth]). L'OSEP-0027 insiste sur ce point (« Public route closure alone is insufficient ») ([OSEP:288][o-osep]). À traiter : `/init` avant tout code utilisateur, et fermer le port TCP ou le lier à `lo`.
4. *Routes internes* : le proxy d'entrée de fire2 doit refuser `/init`, `/freeze`, `/upgrade`… aux clients, comme E2B ([envd_internal_routes.go:8-20][i-int2]).
5. *Fidélité* : `getHost` et les signatures de fichiers ne passent pas par un proxy HTTP/1.1 simple (selon vibemon) ; `streamInput` passe en HTTP/1.1 dans mon essai, le duplex réel reste à tester (§6.4).
6. *Jeton perdu au redémarrage d'`envd`* : le jeton posé par `/init` n'est pas persistant ; un `envd` relancé sans nouveau `/init` accepte à nouveau un premier `/init` sans preuve (§6.3).

**Licence.** `envd` et l'infra : Apache-2.0 ([LICENSE][i-lic]). SDK et code interpreter : fichier racine Apache-2.0, mais `js-sdk/LICENSE` et `pyproject.toml` disent **MIT** ([LICENSE][s-lic], [pyproject.toml][s-py]) ; les deux permettent de redistribuer le binaire `envd` (avec son texte de licence et ses mentions) et d'utiliser le SDK. Apache-2.0 ne donne aucun droit sur la marque (§6 du texte standard) : appeler fire2 « compatible avec le SDK E2B » est un fait décrit, pas « E2B » dans le nom. **[incertain]** : avis juridique non pris.

## 10. Recommandation et alternative

**Recommandation : compatibilité par adaptateur, `envd` d'origine, périmètre borné.**

1. *Garder l'API native* de fire2 (`/api/sandboxes`) comme source de vérité. Poser l'adaptateur E2B **à côté** : un préfixe de routes ou un second écouteur, désactivable, comme le propose l'OSEP-0027 pour des raisons de maintenance ([OSEP:86-126][o-osep]). Un portfolio y gagne : l'API native garde son sens, l'adaptateur montre l'interopérabilité.
2. *Mettre le vrai `envd` dans l'image* (binaire épinglé par somme de contrôle), l'atteindre par **vsock 49983** (même mécanisme que l'agent actuel ; cela suppose `envd` en mode Firecracker ou patché, voir risque 2bis, et un `envd` postérieur au 2026-12-09), et lancer `POST /init` depuis le worker pour poser jeton, utilisateur et variables.
3. *Rester sur les paliers 0 et 1* tant que ni réseau ni snapshots ne sont là. Refuser explicitement le reste (`501` avec un message), jamais d'approximation silencieuse, comme l'OSEP-0027 d'Alibaba (une option non gérée est refusée, jamais approximée en silence, [OSEP:70][o-osep]).
4. *Épingler* : une version du SDK js, une version du SDK Python, une version d'`envd`, un test de bout en bout par palier en CI.
5. *Documenter la limite* : l'URL fixe repose sur deux variables dépréciées ; écrire dans le README le plan de repli.

Pourquoi pas l'alternative la plus simple ? Parce que l'effort principal (le plan de données) est le même dans les deux cas : fire2 devra de toute façon exposer des commandes, des fichiers et un PTY en flux. Le faire avec `envd` revient à l'obtenir sans le concevoir, et ce que l'on gagne en route (tests, SDK) est de la valeur nette.

**Alternative : API et SDK maison.** À choisir si la maintenance de la compat devient trop lourde (nouveau SDK majeur sans `E2B_SANDBOX_URL`, ou changement d'API non suivi pendant plus d'un trimestre). On garde alors l'agent gRPC (`Exec` sur vsock 1024), on ajoute `ReadFile`/`WriteFile`/PTY par gRPC, et on publie un client Go et un client TypeScript fins. Avantage : on choisit tout ; inconvénient : zéro écosystème, et ~3 000 à 5 000 lignes à écrire et tester **[déduction]**. Cette alternative n'interdit pas de revenir plus tard à la compat, puisque la forme des fonctions (create, run, write, kill) est la même.

**Alternative intermédiaire** : ne livrer que le palier 0 comme preuve de concept (« le SDK E2B marche contre fire2 »), sans promesse de maintenance, étiqueté expérimental, sur le modèle de l'`e2b-shim` d'OpenSandbox.

## 11. Ce qu'il ne faut PAS copier

| Élément de E2B | Pourquoi l'éviter pour fire2 |
|---|---|
| Équipes, projets, clusters, `admin/*`, `unstable/*`, `management/*`, `trust-bindings` (une soixantaine d'opérations sur 122 dans l'OpenAPI du SDK, comptage par mots-clés, approximatif) | fire2 n'a pas de multi-tenant commercial ni de clusters à fédérer ; chaque route est une dette |
| Routes en trois générations (`/sandboxes`, `/v2/sandboxes`, `/v3/templates`) et champs hérités (`clientID`, `secure`) | ne livrer que la génération actuelle ; `clientID` est dans les champs requis du schéma mais « déprécié » : le remplir par une constante |
| `/init` couplé à MMDS (`checkMMDSHash`) | propre à Firecracker chez E2B ; `-isnotfc` la désactive ([init.go:79-83][i-init]) **mais retire aussi l'écouteur vsock** ([main.go:510][i-main]) : le choix n'est pas gratuit, voir risque 2bis |
| DNS joker + TLS joker comme voie unique | contraire à « simple à installer » ; en faire un mode avancé |
| Jeton d'accès dérivé du seul identifiant | un jeton aléatoire stocké est plus simple à raisonner |
| API de templates v3 (hash de fichiers, builds en couches, `tags`, `aliases`) | les images de fire2 suffisent ; un « template » peut rester un nom d'image |
| Rapport d'usage quotidien d'« Embed » | une télémétrie vers un tiers n'a pas sa place dans un projet gratuit et sans compte |
| Routes internes d'`envd` (`/init`, `/freeze`, `/collapse`…) exposées au même port que l'API publique | E2B les filtre dans son proxy d'entrée ; fire2 doit faire pareil, ou les réserver à la vsock de l'hôte et ne jamais les router |
| Reproduire les fonctions sans équivalent fire2 : `iam`, `secrets` à placeholders, `network.rules` à transformation de requêtes, `volumeMounts`, webhooks | aucune ne sert un agent de dev local ; refuser par un 501 clair |
| Un clone Rust (ou Go) d'`envd` « par apprentissage » en premier | Cube l'a fait **en gardant l'original par défaut** ; en faire le premier chantier retarderait les paliers 0 et 1 |

## 12. Ce que ça change pour fire2

**À copier.**
- L'architecture à deux plans et le principe « l'API ne voit jamais le trafic de données ».
- Le routage par en-têtes `E2b-Sandbox-Id` / `E2b-Sandbox-Port` sur un point d'entrée unique (Cube et AgentENV le font tous deux).
- Le vrai `envd` dans l'image, joint par vsock 49983 ; le `CONNECT` existe déjà dans le code de fire2. À valider d'abord par un essai : l'écouteur vsock d'`envd` est récent et absent du mode `-isnotfc`.
- Le flux d'exec de fire2 reste un **long-poll par curseur** ([83, D15](83-architecture-cible.md)) ; l'adaptateur le traduit en `Start`/`Connect` (table pid ↔ identifiant du client, cadre Connect écrit seulement ici). Ça ne ferme pas le palier 0 et ne demande aucun changement de l'API publique ; seul un fire2 qui parlerait Connect sans adaptateur serait fermé.
- Les messages 502 « was not found » et « port is not open » (le SDK les cherche comme sous-chaînes ; tout autre 502 est lu comme « injoignable, état inconnu ») pour que le SDK distingue un sandbox disparu d'un port fermé.
- Les codes particuliers : `DELETE` 404 → `false`, pause 409 → `false`, connect 200/201, pagination par `x-next-token`.

**À simplifier.** Un seul écouteur HTTP côté API pour la compatibilité ; version d'`envd` figée ; jetons aléatoires ; templates = noms d'images ; refus 501 pour tout hors périmètre.

**À ne pas copier.** Voir section 11.

**Ce qu'il faut corriger dans fire2 avant tout.**
1. **Identifiant** : remplacer `uuid.NewString()` par un identifiant `[a-z0-9]+` ([http.go:175][f-http]). Obligatoire seulement pour le routage par hôte `<port>-<id>.<domaine>` (palier 2) ; pour le palier 0 en mode en-têtes, un UUID passe si le proxy de fire2 lit l'identifiant dans l'en-tête, mais le faire tôt évite une migration d'identifiants.
2. **Clés d'API** : distinctes des sessions Bearer 30 jours ([service.go:15][f-svc]).
3. **Port d'`envd`** : un second port vsock côté worker (`exec.sock`, `CONNECT 49983`).
4. **Proxy d'entrée** (le flux d'exec de fire2 lui-même est un long-poll par curseur, [83, D15](83-architecture-cible.md) ; Connect n'est parlé que par l'adaptateur) : un flux HTTP bidirectionnel transmis tel quel (Connect en JSON, requêtes longues avec `Keepalive-Ping-Interval`), sans `ResponseTimeout` de 4 minutes ([client.go:82][f-client]).

**Sur l'ordre « réseau puis snapshots ».** Ce document ne tranche pas ; il apporte trois faits.
- *La compatibilité de palier 0 et 1 n'a pas besoin du réseau* : le plan de données passe par vsock, pas par une interface. Elle peut donc précéder le réseau.
- *Mais un agent de dev a besoin de sortir* (git clone, npm install). Le SDK le traite en palier 2 (`allow_internet_access`, `network.allowOut/denyOut`) et E2B l'implémente par nftables et un proxy de sortie. Le réseau reste donc utile avant un usage réel.
- *Le SDK connaît deux sortes de snapshot* : `full` (mémoire et disque) et `filesystem` (disque seul, redémarrage à froid) ([SnapshotMode, sandboxApi.ts:536-544][s-sapi], [openapi.yml:1495-1505][s-oapi]). Un snapshot de type `filesystem` n'exige aucune capture de mémoire de Firecracker, et fire2 stocke déjà chaque sandbox sur un volume dm-thin. À confronter avec les documents sur les snapshots et le stockage (non repris ici).

**Conséquences pour l'ordre réseau → snapshots** **[déduction]**. Chez E2B, `create` est une restauration du snapshot du gabarit ([README infra:39][i-readme] ; docs 20 §2.3, 21 §11, 23 §5-6 et §10). Pour fire2, si `create` devient une restauration, il en découle cinq points.

1. Le réseau de l'invité est figé dans le snapshot. Il faut une adresse invité et une MAC fixes, avec un espace de noms réseau par VM (NAT sur l'hôte), *avant* le premier snapshot.
2. `/init` est rejoué à chaque restauration, et la boucle de 5 ms de l'orchestrateur sert aussi de sonde de reprise.
3. Une pause coupe les flux ouverts. Le SDK sonde ensuite `/health` (vibemon garde les flux cassés ouverts jusqu'à 620 s, [hold.rs:1-27][v-hold]).
4. Le MMDS exige une carte réseau déclarée, et son délai de 10 s devient un piège dès qu'une route par défaut apparaît.
5. `pause` et `connect` gardent le même identifiant.

Aucun code de snapshot ici.

**Identifiant.** Le SDK n'impose pas `[a-z0-9]+` : agent-sandbox utilise des tirets avec son propre analyseur ; l'obligation vient du routage par hôte (palier 2).

**Pour apprendre les snapshots soi-même : ce que l'API attend (sans solution).** Notions à étudier : `PUT/PATCH /snapshot/create` de Firecracker et son fichier d'état de VM, la différence « mémoire + état de VM » contre « disque seul », ce qu'un snapshot de disque thin garantit après un arrêt brutal, la reprise et le décalage d'horloge, les connexions vsock ouvertes qui ne survivent pas. Contrat visible par le SDK : `pause` rend `false` si déjà en pause ; `connect` sur un identifiant en pause le reprend **sous le même identifiant** (201) ; `createSnapshot` rend un identifiant utilisable comme `templateID` ; une copie peut démarrer depuis ce même identifiant ; un snapshot survit à la suppression du sandbox source ([openapi.yml:6331][s-oapi]). Test de preuve par étapes : (1) écrire un fichier, snapshot disque seul, créer depuis le snapshot, relire le fichier ; (2) idem avec un processus qui compte ; (3) vérifier ce qui se passe à `envd` après la reprise (jeton, horloge, connexions). Les indices de conception restent dans le document dédié aux snapshots.

## Incertitudes

- **Le vrai `envd` n'a pas été lancé.** Tout ce qui est dit de son mode Firecracker (§6.1) vient de la lecture du code, pas d'une exécution ; le test d'acceptation en neuf points du §6.1 reste à passer par l'auteur.
- La suite de tests du SDK n'a **pas été exécutée** ici ; seuls les essais courts de la section 7 l'ont été (faux serveur, SDK js et Python 2.68.0). « Utilisable comme test de conformité » repose sur `tests/setup.ts` et sur les résultats publiés par vibemon [mesure tierce].
- Aucune VM n'a été lancée (pas de `/dev/kvm`) : pas de mesure de temps de démarrage avec systemd, ni de mémoire. Les 11,96 Mo du binaire sont mesurés (publié, statique).
- Le duplex réel de `streamInput` n'est pas testé ; seul le cas « le serveur lit tout puis répond » l'est.
- CLI (`cli`), `desktop-js` et `acp-js` du SDK : lus, **non exécutés** ; que la CLI respecte `E2B_API_URL` est déduit de `cli/src/api.ts`.
- Le noyau invité de fire2 est inconnu (`CLONE_INTO_CGROUP` demande Linux 5.7, de mémoire). Le stockage des arguments de job par River est supposé, non relu.
- La valeur par défaut du drapeau « held init » de l'orchestrateur E2B (§6.3) n'est pas lue.
- La licence de CubeSandbox : `NOASSERTION` côté API, Apache-2.0 dans les en-têtes ; celle d'agent-sandbox/agent-sandbox n'est pas relevée.
- Le seuil de version d'`envd` pour chaque fonction du SDK : constantes lues, aucune testée une par une.
- L'estimation de 3 à 5 jours pour le palier 0 est une **déduction**, sans `envd` lancé dans une VM de fire2 (risque 2bis).
- vibemon, edvabe, Dormice et Open-Sandbox : code lu ; leurs résultats de tests sont ceux qu'ils publient. Les autres projets du §8 : README seulement. AgentENV : seul le README d'agent-sandbox dit que son `envd` tourne dans Firecracker.
- Le commit `331212e` affiché par le binaire 0.14.0 n'est pas dans mon clone de l'infra (300 commits) : je n'ai pas pu le rattacher à un SHA épinglé. Ce hash vient du monorepo interne de E2B, que le dépôt public ne contient pas (RELEASING.md) ; il n'a pas à y figurer. Le code d'`envd` du dépôt est identique à celui de la 0.14.0 hors `go.mod` et `go.sum`.
- L'écouteur vsock d'`envd` a moins de trois semaines (0.14.0, 2026-12-09). La date du prochain majeur du SDK (retrait de `E2B_SANDBOX_URL`) n'est pas annoncée.

## Sources

Chemins relatifs aux dépôts épinglés. SDK = [e2b-dev/E2B@3740c66](https://github.com/e2b-dev/E2B/tree/3740c6686fa2710fba329972d697659077358537), infra = [e2b-dev/infra@1753014](https://github.com/e2b-dev/infra/tree/17530141eaf09b873dd3fe0707398891fb44c063).

[s-cc]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/connectionConfig.ts#L8-L16 "connectionConfig.ts (domaines, déprécations, getSandboxUrl, getHost)"
[s-index]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/index.ts#L162-L165 "sandbox/index.ts (en-têtes E2b-Sandbox-*, create, debug, MCP, URL de fichiers)"
[s-api]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/api/index.ts#L108-L131 "api/index.ts (X-API-KEY, erreurs, retry)"
[s-meta]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/api/metadata.ts#L8-L16 "api/metadata.ts"
[s-sapi]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L2124-L2257 "sandboxApi.ts (createSandbox, kill, pause, snapshots, fork, connect, SnapshotMode)"
[s-cmd]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/commands/index.ts#L34 "commands/index.ts (DEFAULT_SHELL, start)"
[s-handle]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/commands/commandHandle.ts#L193-L209 "commandHandle.ts (wait, CommandExitError)"
[s-pty]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/commands/pty.ts#L104-L172 "pty.ts"
[s-fs]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/filesystem/index.ts#L688-L782 "filesystem/index.ts (read, write, octet-stream, réponse EntryInfo)"
[s-git]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/git/index.ts#L998 "git/index.ts (commands.run)"
[s-sig]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/signature.ts#L30-L58 "signature.ts (SHA-256 de chemin:opération:utilisateur:jeton)"
[s-retry]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/retry.ts#L4-L11 "retry.ts (Should-Retry, 429/502/503/504)"
[s-rpc]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/envd/rpc.ts#L294-L312 "envd/rpc.ts (authenticationHeader, killProcess, transport)"
[s-ver]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/envd/versions.ts#L1-L9 "envd/versions.ts"
[s-vers]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/version.ts#L1-L2 "version.ts"
[s-err]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/errors.ts#L4-L37 "errors.ts (messages 502)"
[s-stream]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/envd/streamingTransport.ts#L1-L40 "streamingTransport.ts"
[s-pag]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/paginator.ts#L6-L7 "paginator.ts (x-next-token)"
[s-build]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/template/buildApi.ts#L76-L303 "template/buildApi.ts"
[s-secret]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/secret.ts#L160-L381 "secret.ts"
[s-changelog]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/CHANGELOG.md#L162-L170 "CHANGELOG js-sdk 2.59.0 : dépréciation de E2B_API_URL et E2B_SANDBOX_URL"
[s-ci]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/code-interpreter-js/src/sandbox.ts#L134-L139 "code-interpreter-js/sandbox.ts"
[s-ci-c]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/code-interpreter-js/src/consts.ts#L2 "consts.ts (JUPYTER_PORT)"
[s-pycc]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/connection_config.py#L343-L361 "connection_config.py"
[s-oapi]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/spec/openapi.yml#L1461 "spec/openapi.yml (NewSandboxV2 l.1461, Sandbox l.1115, SandboxDetail l.1170, Error l.4224, connect l.6135)"
[s-spec]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/spec/README.md "spec/README.md (specs synchronisées depuis des dépôts privés)"
[s-redoc]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/redocly.yaml#L28-L36 "redocly.yaml"
[s-tests]: https://github.com/e2b-dev/E2B/tree/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/tests/sandbox "tests/sandbox"
[s-setup]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/tests/setup.ts#L32-L100 "tests/setup.ts"
[s-lic]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/LICENSE "js-sdk/LICENSE (MIT)"
[s-py]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/pyproject.toml#L6 "pyproject.toml (MIT)"
[i-main]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/main.go#L504-L525 "envd/main.go (vsock, isnotfc l.82, TCP l.357, version l.167)"
[i-auth]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/auth.go#L27-L63 "envd/internal/api/auth.go"
[i-init]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go#L47-L83 "envd/internal/api/init.go"
[i-mmds]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/host/mmds.go#L132-L170 "envd/internal/host/mmds.go (PollForMMDSOpts)"
[v-e2e]: https://github.com/stencil-hq/vibemon/blob/main/e2e/README.md "vibemon e2e/README.md (suites du SDK non modifiées, résultats du 2026-10-12 ; page lue par gh api le 2026-12-23, branche main non épinglée)"
[v-compat]: https://github.com/stencil-hq/vibemon/blob/main/docs/src/reference/e2b-compat.md "vibemon, matrice de compatibilité E2B (lue le 2026-12-23, branche main non épinglée)"
[v-readme]: https://github.com/stencil-hq/vibemon/blob/main/README.md "vibemon README (lu le 2026-12-23)"
[e-readme]: https://github.com/contember/edvabe/blob/main/README.md "edvabe README (lu le 2026-12-23, branche main non épinglée)"
[i-keep]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/permissions/keepalive.go#L10-L31 "keepalive.go"
[i-ctx]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/execcontext/context.go#L17 "context.go (BuiltinDefaultUser = root)"
[i-ver]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/pkg/version.go#L3 "version.go (0.14.0)"
[i-envdyaml]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/spec/envd.yaml#L355-L425 "envd.yaml (/files)"
[i-procproto]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/spec/process/process.proto#L5-L97 "process.proto"
[i-fsproto]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/spec/filesystem/filesystem.proto#L53-L71 "filesystem.proto"
[i-int]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/envd_internal_routes.gen.go#L7-L15 "routes internes générées"
[i-int2]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/envd_internal_routes.go#L8-L20 "envd_internal_routes.go"
[i-host]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/host.go#L46-L120 "proxy/host.go (routage par hôte et en-têtes)"
[i-id]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/id/id.go#L19-L39 "id.go"
[i-create]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/sandbox_create.go#L55 "sandbox_create.go (préfixe i l.55, id l.239)"
[i-secret]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/sandbox/sandbox_envd_secret.go#L29-L31 "sandbox_envd_secret.go"
[i-nf]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/template/sandbox_not_found.go#L28 "sandbox_not_found.go"
[i-pc]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/template/port_closed.go#L28 "port_closed.go"
[i-ci-up]: https://github.com/e2b-dev/code-interpreter/blob/c1a7abf342a3051c959cb86a4bf4d2ec15a50a69/template/start-up.sh "e2b-code-interpreter/template/start-up.sh (uvicorn :49999)"
[i-readme]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/README.md#L41 "README infra"
[i-embed]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/README.md "E2B Embed"
[i-lic]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/LICENSE "LICENSE Apache-2.0"
[f-http]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L54-L58 "fire2 http.go (routes l.54-58, TTL l.121, uuid l.175)"
[f-client]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L321 "fire2 runtime/client.go (CONNECT, execTimeout l.82)"
[f-proto]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L8-L29 "fire2 agent.proto"
[f-auth]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L129-L160 "fire2 auth_http.go"
[f-svc]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L15 "fire2 auth service (sessionTTL)"
[f-arch]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90 "fire2 ARCHITECTURE.md"
[fc-vsock]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md#L63-L83 "Firecracker vsock.md"
[c-routes]: https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/CubeAPI/src/routes.rs "CubeAPI/routes.rs"
[c-const]: https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/CubeAPI/src/constants.rs#L10 "CubeAPI constants.rs (ENVD_VERSION_FALLBACK)"
[c-rewrite]: https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/CubeProxy/lua/rewrite_phase.lua#L26-L47 "CubeProxy rewrite_phase.lua"
[c-multi]: https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/docs/guide/multi-node-deploy.md#L239-L271 "multi-node-deploy.md (header mode, sidecar)"
[c-sidecar]: https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/examples/e2b-dev-sidecar/README.md "e2b-dev-sidecar"
[c-envd]: https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/cube-envd/README.md#L12 "cube-envd/README.md"
[o-issue]: https://github.com/alibaba/OpenSandbox/issues/800 "OpenSandbox issue 800"
[o-osep]: https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/oseps/0027-optional-e2b-compatibility.md#L41 "OSEP-0027 (l.41, 63, 86-126, 280, 321-335)"
[o-shim]: https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/e2b-shim/README.md#L5 "e2b-shim README"
[as-readme]: https://github.com/kubernetes-sigs/agent-sandbox/blob/8aa38cbe4561a1358fa2e085eb572d3f937077af/examples/envd-sandbox/README.md#L14 "agent-sandbox envd-sandbox"
[a-df]: https://github.com/kubernetes-sigs/agent-sandbox/blob/8aa38cbe4561a1358fa2e085eb572d3f937077af/examples/envd-sandbox/Dockerfile#L90-L95 "agent-sandbox envd Dockerfile"
[a-doc]: https://github.com/kvcache-ai/AgentENV/blob/d328e26121ccd86995f0f5d87f4b0c2713ab8296/docs/src/integration/e2b.md "AgentENV, doc d'intégration E2B (lue par gh api, 2026-12-23)"
[a-e2e]: https://github.com/kvcache-ai/AgentENV/blob/d328e26121ccd86995f0f5d87f4b0c2713ab8296/scripts/tests/e2e/suites/09_e2b_compat.sh "AgentENV, test e2e E2B"
[a-envd]: https://github.com/kvcache-ai/AgentENV/blob/d328e26121ccd86995f0f5d87f4b0c2713ab8296/thirdparty/envd/README.md "AgentENV, client envd"
[i-unit]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/files/envd.service.tpl#L10-L60 "envd.service.tpl:10-60"
[i-rootfs]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/rootfs.go#L47-L52 "rootfs.go:47-52"
[f-vm]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L72-L85 "vm.go:72-85"
[f-init]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L25-L52 "init_linux.go:25-52"
[f-initgo]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L70 "init.go:70"
[i-main-fc]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/main.go#L205-L206 "main.go:205-206"
[i-initp]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go#L385-L389 "init.go:385-389"
[i-pin]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/host/mmds_route_linux.go "mmds_route_linux.go"
[fc-mmds]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-user-guide.md#L21 "mmds-user-guide.md:21"
[i-exp]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/logs/exporter/exporter.go#L16-L24 "exporter.go:16-24"
[i-log]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/logs/logger.go#L11-L27 "logger.go:11-27"
[i-oom]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/host/oom.go#L20-L30 "oom.go:20-30"
[i-main-cg]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/main.go#L605-L660 "main.go:605-660"
[i-cg]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/cgroups/cgroup2.go#L130-L148 "cgroup2.go:130-148"
[i-spawn]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/process/handler/spawn_unix.go#L25-L56 "spawn_unix.go:25-56"
[fc-kcfg]: https://github.com/firecracker-microvm/firecracker/tree/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs "guest_configs"
[i-initerr]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go#L751-L768 "init.go:751-768"
[i-chg]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/CHANGELOG.md#L1-L8 "CHANGELOG.md:1-8"
[i-minv]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/utils/version.go#L50-L55 "version.go:50-55"
[i-vs]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/envd_vsock.go#L150-L170 "envd_vsock.go:150-170"
[i-rel]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/docs/RELEASING.md#L10-L40 "RELEASING.md:10-40"
[i-fetch]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/compose/scripts/fetch-artifacts.sh#L10-L80 "fetch-artifacts.sh:10-80"
[i-mk]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/Makefile "Makefile"
[e-q2]: https://github.com/contember/edvabe/blob/c7114198a57f9cffaa158e014cd412f40c62d6f7/docs/07-open-questions.md#L20-L40 "07-open-questions.md:20-40"
[d-proto]: https://github.com/BitMiracle-AI/Dormice/blob/771dc1cddc1a067d2e068e06dfef48528a4a0467/packages/server/src/e2b/protocol.ts#L1-L11 "protocol.ts:1-11"
[os-doc]: https://github.com/colinlikescode/Open-Sandbox/blob/e56c1031288e70b88114f369237d5e767e7ccca0/docs/e2b-compatibility.md#L1-L8 "e2b-compatibility.md:1-8"
[i-envdinit]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/envd.go#L403-L445 "envd.go:403-445"
[i-held]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/envd_held_init.go#L50-L61 "envd_held_init.go:50-61"
[i-initset]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go#L459-L463 "init.go:459-463"
[i-gen]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/api.gen.go#L412 "api.gen.go:412"
[i-proxy]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/proxy.go#L68-L79 "proxy.go:68-79"
[i-pool]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/pool/client.go#L56-L64 "pool/client.go:56-64"
[i-orchproxy]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L34 "orchestrator/proxy.go:34"
[i-abort]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/stream_abort.go#L24-L60 "stream_abort.go:24-60"
[s-cmd2]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/commands/index.ts#L155 "commands/index.ts:155"
[i-start]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/process/start.go#L36-L45 "start.go:36-45"
[s-acp]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/acp-js/src/transport.ts#L173-L184 "transport.ts:173-184"
[d-shared]: https://github.com/BitMiracle-AI/Dormice/blob/771dc1cddc1a067d2e068e06dfef48528a4a0467/packages/server/src/e2b/envd/shared.ts#L17-L27 "shared.ts:17-27"
[v-conn]: https://github.com/stencil-hq/vibemon/blob/55e1009376f63e6cee2e96580982459313cbfab5/agent/src/envd/connect.rs#L351 "connect.rs:351"
[s-pyhttp]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/api/client_async/__init__.py#L126-L137 "api/client_async/__init__.py:126-137"
[s-pyhttp2]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/connection_config.py#L52 "connection_config.py:52"
[v-hold]: https://github.com/stencil-hq/vibemon/blob/55e1009376f63e6cee2e96580982459313cbfab5/driver/src/ingress/hold.rs#L1-L27 "hold.rs:1-27"
[v-agent]: https://github.com/stencil-hq/vibemon/blob/55e1009376f63e6cee2e96580982459313cbfab5/agent/src/envd/server.rs#L248 "server.rs:248"
[v-ing]: https://github.com/stencil-hq/vibemon/blob/55e1009376f63e6cee2e96580982459313cbfab5/driver/src/ingress/proxy.rs#L352-L358 "proxy.rs:352-358"
[f-job]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L21-L29 "create_sandbox_worker.go:21-29"
[f-state]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/state.go#L57-L64 "state.go:57-64"
[f-thin]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L104-L134 "pool.go:104-134"
[i-distro]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/base/distro/init.go#L20-L70 "distro/init.go:20-70"
[i-prov2]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/files/provision-runner.sh.tpl "provision-runner.sh.tpl"
[f-install]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh "install-agent.sh"
[ci-tpl]: https://github.com/e2b-dev/code-interpreter/blob/c1a7abf342a3051c959cb86a4bf4d2ec15a50a69/template/template.py#L7-L135 "template.py:7-135"
[ci-bp]: https://github.com/e2b-dev/code-interpreter/blob/c1a7abf342a3051c959cb86a4bf4d2ec15a50a69/template/build_prod.py#L15 "build_prod.py:15 (liste de noyaux par défaut)"
[ci-main]: https://github.com/e2b-dev/code-interpreter/blob/c1a7abf342a3051c959cb86a4bf4d2ec15a50a69/template/server/main.py#L34-L52 "main.py:34-52"
[i-keys]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/keys/key.go#L66-L85 "key.go:66-85"
[i-keys2]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/keys/sha256.go#L20 "sha256.go:20"
[i-keys3]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/keys/constants.go#L3 "constants.go:3"
[f-mig]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L12-L17 "008_users_and_sessions.sql:12-17"
[f-mig2]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/010_nullable_session_expiry.sql#L1-L5 "010:1-5"
[i-traffic]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/grpc/proxy/metadata.go#L5 "metadata.go:5"
[i-traffic2]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/internal/proxy/proxy.go#L123-L134 "client-proxy proxy.go (isEnvdHealthCheck l.123, en-tête de trafic l.323)"
[i-pr]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/internal/proxy/paused_resumer.go#L26-L37 "paused_resumer.go:26-37"
[s-pf]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/cli/src/commands/sandbox/port_forward.ts#L87 "port_forward.ts:87"
[s-cipy]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/code-interpreter-python/e2b_code_interpreter/code_interpreter_async.py#L209 "code_interpreter_async.py:209"
