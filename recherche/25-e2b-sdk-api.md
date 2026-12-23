# E2B : l'API publique et les SDK, vus par un agent de dev

Document 25. Sources épinglées : SDK E2B `3740c66` (2026-12-22, js-sdk 2.68.0), runtime E2B `1753014` (2026-12-23, dépôt `e2b-dev/infra`, renommé `e2b-dev/runtime`), fire2 `3ab2f45` (2026-12-11). Les références `[x][k]` renvoient aux liens permanents de la section Sources.

## En bref

- Le SDK E2B ne parle pas à un seul serveur, mais à deux : une **API REST** (création, kill, pause, liste, snapshots) et, pour tout le reste (commandes, fichiers, PTY), un **démon dans la VM, `envd`**, par Connect RPC (protobuf sur HTTP) et trois routes HTTP. Le SDK js embarque 45 chemins REST de contrôle, mais `Sandbox.create()` + `commands.run()` + `files.write()` n'en utilisent que **2 côté API** (`POST /v2/sandboxes`, `DELETE /sandboxes/{id}`) et **3 côté envd** (`Process/Start`, `POST /files`, `GET /health` en cas d'erreur).
- `envd` est écrit en Go, sous Apache-2.0, dans le dépôt de l'infra E2B. Il sait écouter sur **vsock, port 49983**, mais **seulement hors du mode `-isnotfc`** : l'écouteur vsock n'est ouvert que si le drapeau est absent ([main.go:504-525][i-main]), et il date du 2026-12-09 (commit `7a68644`), donc il n'existe pas dans le `envd` 0.13.1 que vise la spec épinglée du SDK. Avec `-isnotfc`, `envd` n'écoute qu'en TCP, ce qu'une VM de fire2 (netns avec `lo` seulement) n'expose pas à l'hôte. fire2 parle déjà à sa VM par vsock avec `CONNECT <port>` ([client.go:321][f-client]) : l'hôte sait donc atteindre un second port, mais il faut lancer `envd` en mode Firecracker (avec sa boucle d'interrogation du MMDS, ses cgroups, ses vérifications mémoire) ou le patcher **[incertain : non essayé]**. Ce n'est pas un protocole à réécrire, mais ce n'est pas « un port de plus » non plus (~21 000 lignes Go hors tests et hors code généré, comptées par `wc`).
- Le SDK sait viser une adresse fixe sans DNS joker : `E2B_API_URL` + `E2B_SANDBOX_URL`, avec les en-têtes `E2b-Sandbox-Id` / `E2b-Sandbox-Port` ([sandbox/index.ts:162-165][s-index]). **Mais ces deux variables sont dépréciées** depuis js-sdk 2.59.0 et « seront retirées à la prochaine version majeure » ([CHANGELOG:170][s-changelog]). Sans elles, le SDK impose HTTPS et un domaine joker (`<port>-<id>.<domaine>`). C'est le risque n°1 de la compatibilité.
- D'autres projets ont déjà fait ce choix. Avec le vrai `envd` : CubeSandbox (API Rust + en-têtes), AgentENV (Firecracker, `E2B_SANDBOX_URL` = `E2B_API_URL`), edvabe (conteneurs Docker), OpenSandbox (refus dans le cœur, adaptateur en brouillon). Avec une réécriture : vibemon (microVM KVM, MIT) réimplémente `envd` dans son agent invité et a fait passer les suites de tests **non modifiées** du SDK E2B contre lui [mesure tierce : 1007 réussis sur 1008 en js, 1444 réussis et 8 échecs en Python, 2026-10-12] ; CubeSandbox garde un clone Rust optionnel. Réécrire `envd` est donc possible, mais c'est un projet à part entière.
- **Recommandation** : API native de fire2 conservée ; ajouter, en option, un petit **adaptateur E2B** (6 à 9 routes), un **vrai `envd` dans l'image** joint par vsock, et un **SDK épinglé testé en CI**. Palier 0 en 3 à 5 jours de travail estimés [déduction]. **Alternative** : pas de compatibilité, un client Go/TS maison au-dessus du `Exec` gRPC existant. Elle est plus simple mais ne profite ni de l'écosystème ni de la suite de tests de E2B (que vibemon a su exécuter telle quelle, voir section 7).
- Ce qu'il ne faut pas copier : le plan de contrôle multi-équipes (teams, projets, clusters, admin, `unstable/*`), les trois générations de routes (`v1/v2/v3`), `clientID`, le démarrage par `/init` + MMDS, l'API de templates v3 (upload par hash de fichier), le DNS joker comme seule voie, et la télémétrie quotidienne de l'offre « Embed ».

## 1. Méthode et périmètre

Lu en entier : `connectionConfig.ts`, `sandbox/index.ts`, `sandbox/commands/index.ts`, `commandHandle.ts`, `envd/api.ts`, `envd/rpc.ts`, `errors.ts`, `version.ts`, les parties HTTP de `sandboxApi.ts` (2566 lignes dont une majorité de docs) et de `filesystem/index.ts`. Lus en ciblé : `pty.ts`, `volume/`, `template/buildApi.ts`, `secret.ts`, `code-interpreter-js/src/sandbox.ts`. Côté serveur : `envd` (`main.go`, `auth.go`, `init.go`, protos, `envd.yaml`), le routage d'hôte partagé (`shared/pkg/proxy/host.go`) et les handlers `sandbox_create/kill/timeout` de l'API. Côté autres projets : CubeSandbox (README, `CubeProxy`, `CubeAPI/routes.rs`, `cube-envd`), OpenSandbox (OSEP-0027, `e2b-shim`, issue 800), agent-sandbox (exemple `envd-sandbox`), AgentENV (docs et tests e2e lus par `gh api`, sans clone).

Le SDK Python n'est pas relu ligne à ligne. J'ai vérifié qu'il appelle les mêmes routes (`post_v2_sandboxes`, en-têtes `E2b-Sandbox-*`, `sandbox_url`) et qu'il a la même liste de domaines ([connection_config.py:343-361][s-pycc]). Ses différences fines restent **[incertain]**.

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
| `commands.run(cmd, opts)` | `process.Process/Start`, flux serveur | **Par défaut, le SDK enveloppe la commande dans `/bin/bash -l -c <cmd>`** ; l'option `shell` permet d'en choisir un autre, qui doit commencer par l'exécutable ([commands/index.ts:34, 468-495][s-cmd]). 1er message `start{pid}`, puis `data{stdout\|stderr}`, puis `end{exit_code, error}`. Sortie ≠ 0 → `CommandExitError` ([commandHandle.ts:193-209][s-handle]). Le SDK envoie `Keepalive-Ping-Interval: 50` : le serveur doit répondre par des `keepalive` ([keepalive.go:15-38][i-keep]) |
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
- *Version d'`envd`* : annoncer exactement celle de l'`envd` embarqué (`envd -version`, [main.go:167-170][i-main]), pas une valeur choisie « pour que ça passe ». Cube annonce `0.2.0` seulement en **repli**, pour les gabarits dont aucune version n'a été relevée, la vraie version étant collectée à la création du gabarit ([constants.rs:5-14][c-const]) ; OpenSandbox prévoit `0.8.0` comme « candidat non validé » ([OSEP:41][o-osep]).
- *Jeton* : générer un jeton aléatoire par sandbox, le stocker, l'envoyer à `envd` par `POST /init` depuis l'hôte, le rendre dans `envdAccessToken`. Il n'y a **aucune obligation** de le dériver par hachage comme E2B.
- *Authentification de l'API* : fire2 utilise `Authorization: Bearer <session>` ([auth_http.go:129-160][f-auth]). Le SDK sait envoyer un en-tête `Authorization` à la place de la clé (`apiHeaders`), mais la voie normale est `X-API-KEY` : il faut des clés d'API distinctes des sessions (révocables, sans expiration à 30 jours, [service.go:15][f-svc]).
- *Routage* : un seul point d'entrée qui lit `E2b-Sandbox-Id` et `E2b-Sandbox-Port`, retrouve le worker dans PostgreSQL, et transmet à ce worker par le réseau privé (Tailscale) ; le worker ouvre `exec.sock` et fait `CONNECT 49983\n` ([firecracker vsock.md:63-83][fc-vsock]). Le plus simple est que l'API fasse office de proxy d'entrée : c'est une **entorse** au principe de la section 2 (E2B a un `client-proxy` séparé de l'API, [README infra:41,95][i-readme]), acceptable tant qu'il y a une seule API, à revoir en multi-machines. Attention : Firecracker limite à 1023 le total des connexions vsock et des sockets hôte en attente de `CONNECT` ([vsock.md:68-71][fc-vsock]), et chaque flux de commande en occupe une.
- *Image* : `bash` et `git` présents (le SDK suppose `/bin/bash -l -c`, [commands/index.ts:34][s-cmd]), un utilisateur non-root `user` si l'on veut les chemins des exemples du SDK (`/home/user/…`) : le SDK ne le nomme que pour un `envd` < 0.4.0, au-delà `envd` utilise le `defaultUser` reçu par `/init`, sinon `root` ([rpc.ts:294-312][s-rpc], [context.go:17][i-ctx]), `envd` lancé au démarrage (aujourd'hui l'agent de fire2 est PID 1 et `FIRECRACKER_INIT=systemd` existe pour les images avec init, [ARCHITECTURE.md:90][f-arch]).

```
 SDK ──POST /v2/sandboxes──► API fire2 ──job River──► worker ──► VM
  │       (X-API-KEY)           │ 201 {sandboxID:"i4k…", envdVersion:"0.14.0", envdAccessToken}
  │                             └─ worker : POST /init à envd (vsock 49983) : jeton, user, env
  └─POST /process.Process/Start─► API fire2 (proxy d'entrée, lit E2b-Sandbox-Id)
       E2b-Sandbox-Id: i4k…        └─► worker (réseau privé) ─► exec.sock "CONNECT 49983" ─► envd
       X-Access-Token: <jeton>                                    flux Connect renvoyé tel quel
```

## 7. Paliers suivants

| Palier | Ajoute | Routes API | Exige de l'infra fire2 |
|---|---|---|---|
| 1 : usage courant | `connect`, `getInfo`, `list`, `setTimeout`, `isRunning`, `files.*`, `commands.*`, PTY, `watchDir` | +4 (`GET/POST …`) | rien de nouveau si `envd` réel ; **une limite de durée par sandbox** (aujourd'hui `ttl`, [http.go:121-123][f-http]) ; liste filtrée par `metadata` |
| 2 : réseau | URL de port (`getHost`), `allow_internet_access`, `network.allowOut/denyOut`, `trafficAccessToken` | +1 (`PUT …/network`) | réseau sortant, proxy d'entrée par port, DNS joker pour `getHost` |
| 3 : états | `pause`, `connect` sur un sandbox en pause, `createSnapshot`, `create(snapshotId)`, `fork`, `autoPause` | +5 | snapshots (fin de la section 12) |
| 4 : écosystème | Code Interpreter (image avec Jupyter, port 49999), `mcp`, métriques | +1 | images supplémentaires, collecte |
| Hors périmètre | templates v3, volumes, secrets, iam, webhooks, `teams`, `admin` | ~30 | voir section 11 |

Chaque palier a un test de réussite objectif : **la suite de tests du SDK**. Le dépôt E2B livre 126 fichiers de test pour js-sdk, dont `tests/sandbox/commands/` (10 fichiers) et `tests/sandbox/files/` (14 fichiers), qui créent de vrais sandboxes ([tests/][s-tests]). Elle suppose des templates construits par l'API (`buildTemplate`, [setup.ts:32-70][s-setup]). vibemon la lance pourtant **sans modification** (Python et js, en mode TLS et DNS joker), après avoir implémenté l'API de templates v3 pour que le SDK construise `base` et `httpbin` ; son mode HTTP simple échoue sur `getHost` et les URL signées « par construction » ([e2e/README.md][v-e2e]) **[mesure tierce]**. Pour fire2, une suite réduite aux dossiers `commands/` et `files/` avec un gabarit prêt est plus réaliste **[déduction, non essayé]**.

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
| **E2B « Embed »** | l'offre de E2B elle-même : tout le runtime sur une machine (Docker Compose, Terraform, K8s), « même SDK, même API » ; **un rapport d'usage par jour** vers E2B, désactivable ([embed/README.md][i-embed]) | DNS joker | `envd` réel | Apache-2.0 |

Trois leçons, de projets indépendants (dépôts relevés par une recherche GitHub « e2b compatible » le 2026-12-23 ; la liste n'est pas exhaustive).
1. **La plupart embarquent l'`envd` d'origine** (Cube, AgentENV selon le README d'agent-sandbox, edvabe, OpenSandbox, agent-sandbox). Deux l'ont réécrit : Cube (clone Rust optionnel, l'original reste le défaut) et vibemon (seul chemin du projet, avec un banc de 1 000 à 1 450 tests du SDK pour le tenir). Un clone n'est viable qu'avec cette suite.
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
2bis. *Mode de lancement d'`envd`* : `-isnotfc` retire l'écouteur vsock ; le mode Firecracker le garde mais attend un MMDS (interrogé toutes les 50 ms sans fin si absent), un exportateur de logs HTTP, des cgroups v2 et une surveillance mémoire ([main.go:197-215, 302-317, 510-525][i-main], [mmds.go:132-170][i-mmds]). Ce que ce mode fait dans une VM sans interface réseau n'a pas été essayé **[incertain]**. Repli : patcher la condition `!isNotFC` de l'écouteur vsock, au prix d'un fork à rebaser.
3. *Exposition d'`envd` dans la VM* : il écoute aussi en TCP `0.0.0.0` ([main.go:357][i-main]) et tourne en root. Sans jeton posé par `/init`, un processus de la VM l'atteint sans preuve ([auth.go:52-63][i-auth]). L'OSEP-0027 insiste sur ce point (« Public route closure alone is insufficient ») ([OSEP:288][o-osep]). À traiter : `/init` avant tout code utilisateur, et fermer le port TCP ou le lier à `lo`.
4. *Routes internes* : le proxy d'entrée de fire2 doit refuser `/init`, `/freeze`, `/upgrade`… aux clients, comme E2B ([envd_internal_routes.go:8-20][i-int2]).
5. *Fidélité* : `streamInput` (HTTP/2 duplex), signatures de fichiers, `getHost` ne passent pas par un proxy HTTP/1.1 simple.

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
- Les messages 502 « was not found » et « port is not open » (le SDK les cherche comme sous-chaînes ; tout autre 502 est lu comme « injoignable, état inconnu ») pour que le SDK distingue un sandbox disparu d'un port fermé.
- Les codes particuliers : `DELETE` 404 → `false`, pause 409 → `false`, connect 200/201, pagination par `x-next-token`.

**À simplifier.** Un seul écouteur HTTP côté API pour la compatibilité ; version d'`envd` figée ; jetons aléatoires ; templates = noms d'images ; refus 501 pour tout hors périmètre.

**À ne pas copier.** Voir section 11.

**Ce qu'il faut corriger dans fire2 avant tout.**
1. **Identifiant** : remplacer `uuid.NewString()` par un identifiant `[a-z0-9]+` ([http.go:175][f-http]). Obligatoire seulement pour le routage par hôte `<port>-<id>.<domaine>` (palier 2) ; pour le palier 0 en mode en-têtes, un UUID passe si le proxy de fire2 lit l'identifiant dans l'en-tête, mais le faire tôt évite une migration d'identifiants.
2. **Clés d'API** : distinctes des sessions Bearer 30 jours ([service.go:15][f-svc]).
3. **Port d'`envd`** : un second port vsock côté worker (`exec.sock`, `CONNECT 49983`).
4. **Proxy d'entrée** : un flux HTTP bidirectionnel transmis tel quel (Connect en JSON, requêtes longues avec `Keepalive-Ping-Interval`), sans `ResponseTimeout` de 4 minutes ([client.go:82][f-client]).

**Sur l'ordre « réseau puis snapshots ».** Ce document ne tranche pas ; il apporte trois faits.
- *La compatibilité de palier 0 et 1 n'a pas besoin du réseau* : le plan de données passe par vsock, pas par une interface. Elle peut donc précéder le réseau.
- *Mais un agent de dev a besoin de sortir* (git clone, npm install). Le SDK le traite en palier 2 (`allow_internet_access`, `network.allowOut/denyOut`) et E2B l'implémente par nftables et un proxy de sortie. Le réseau reste donc utile avant un usage réel.
- *Le SDK connaît deux sortes de snapshot* : `full` (mémoire et disque) et `filesystem` (disque seul, redémarrage à froid) ([SnapshotMode, sandboxApi.ts:536-544][s-sapi], [openapi.yml:1495-1505][s-oapi]). Un snapshot de type `filesystem` n'exige aucune capture de mémoire de Firecracker, et fire2 stocke déjà chaque sandbox sur un volume dm-thin. À confronter avec les documents sur les snapshots et le stockage (non repris ici).

**Pour apprendre les snapshots soi-même : ce que l'API attend (sans solution).** Notions à étudier : `PUT/PATCH /snapshot/create` de Firecracker et son fichier d'état de VM, la différence « mémoire + état de VM » contre « disque seul », ce qu'un snapshot de disque thin garantit après un arrêt brutal, la reprise et le décalage d'horloge, les connexions vsock ouvertes qui ne survivent pas. Contrat visible par le SDK : `pause` rend `false` si déjà en pause ; `connect` sur un identifiant en pause le reprend **sous le même identifiant** (201) ; `createSnapshot` rend un identifiant utilisable comme `templateID` ; une copie peut démarrer depuis ce même identifiant ; un snapshot survit à la suppression du sandbox source ([openapi.yml:6331][s-oapi]). Test de preuve par étapes : (1) écrire un fichier, snapshot disque seul, créer depuis le snapshot, relire le fichier ; (2) idem avec un processus qui compte ; (3) vérifier ce qui se passe à `envd` après la reprise (jeton, horloge, connexions). Les indices de conception restent dans le document dédié aux snapshots.

## Incertitudes

- Le SDK Python n'a pas été relu ligne à ligne (section 1) ; la parité de comportement est **déduite** de l'identité des routes et des en-têtes.
- La suite de tests du SDK n'a **pas été exécutée** ici ; « utilisable comme test de conformité » repose sur la lecture de `tests/setup.ts` et sur les résultats publiés par vibemon [mesure tierce].
- Aucune VM ni `envd` n'a été lancé ici (pas de `/dev/kvm`) : aucune mesure de taille de binaire, de temps ou de mémoire.
- La compatibilité de `streamInput` et des URL signées derrière un proxy HTTP/1.1 simple n'est pas vérifiée.
- La liste des harnais d'agents qui ont une intégration E2B n'a pas été relevée. Les paquets `cli`, `desktop-*`, `acp-*` et `code-interpreter-python` du dépôt SDK n'ont pas été lus.
- La licence de CubeSandbox : l'API GitHub rend `NOASSERTION`, les en-têtes disent Apache-2.0.
- Le seuil de version d'`envd` effectivement requis pour chaque fonction du SDK : les constantes sont lues, mais aucune n'a été testée une par une.
- L'estimation de 3 à 5 jours pour le palier 0 est une **déduction** sur la base de lignes de code comparables, pas une mesure. Elle suppose que `envd` démarre et sert la vsock dans une VM de fire2 sans réseau, ce qui n'est pas vérifié (risque 2bis) ; vibemon, qui a réécrit `envd`, est un projet d'un autre ordre de grandeur.
- vibemon et edvabe ont été lus par leur README et leur matrice de compatibilité (`gh api`), pas par leur code. Les résultats de tests de vibemon sont ceux qu'il publie.
- AgentENV : seul le README d'agent-sandbox dit que son `envd` tourne dans des microVM Firecracker ; le code d'AgentENV n'a pas été cloné.
- L'écouteur vsock d'`envd` a moins de deux semaines (commit du 2026-12-09) ; sa stabilité et sa présence dans une version publiée d'`envd` ne sont pas vérifiées.
- La date du prochain majeur du SDK (retrait de `E2B_SANDBOX_URL`) n'est pas annoncée dans les sources lues.

## Sources

Chemins relatifs aux dépôts épinglés dans `_fire2-sources/`. SDK = `e2b-dev/E2B@3740c66`, infra = `e2b-dev/infra@1753014`.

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
[i-keep]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/permissions/keepalive.go#L15-L38 "keepalive.go"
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
