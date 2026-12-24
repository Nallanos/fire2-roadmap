# Ce dont un agent de dev a vraiment besoin dans une sandbox

Document 60 de la recherche. Date des lectures : 23/12/2026. Code de fire2 lu au commit `3ab2f45` (11/12/2026). Les liens `[…]` renvoient aux sources de la fin du document (liens permanents, avec le commit lu).

## En bref

- Un agent de dev (Claude Code, Codex, OpenHands, mini-swe-agent…) appelle surtout **une seule chose** : exécuter une commande shell dans la sandbox. Sur 433 000 appels d'outils de Claude Code et Codex, 76 % sont des commandes shell, 11 % des éditions de fichiers, 9 % des lectures ou recherches [mesure tierce, [TraceLab][tracelab-1]]. Ces traces viennent de l'usage quotidien d'un seul laboratoire, en local, pas d'agents tournant dans des sandboxes : l'ordre de grandeur est utile, pas représentatif.
- Les contrats minimaux des frameworks sont petits : **exec + envoi/lecture de fichiers + durée de vie**. Deepagents ne demande que 4 méthodes, mini-swe-agent une seule (`execute`). Tout le reste (port exposé, PTY, snapshot, fork) est optionnel dans ces contrats.
- Mais ces contrats **supposent un exec qui marche dans un vrai environnement** : image avec git, python, node, accès réseau sortant, assez de mémoire. C'est là que fire2 est loin aujourd'hui : réseau absent (seulement `lo`), une seule image, 1 vCPU / 256 Mio, pas d'API de fichiers, exec sans stdin ni streaming, plafonné à 4 minutes.
- Ordre des besoins que les preuves soutiennent : 1) réseau sortant **avec** politique de sortie et secrets non exposés, 2) image outillée et ressources, 3) fichiers et exec en flux, 4) processus de fond propres, 5) ports entrants, puis pause, fork, snapshot.
- Rejeu sur le papier du scénario « cloner, installer, tester, lancer un serveur, faire une PR » : **il échoue dès la première commande** (`git clone`), et il échouerait encore trois fois derrière (installation, mémoire, push). Aujourd'hui fire2 sert à exécuter du code autonome, pas à faire travailler un agent sur un dépôt.
- Trois faits du code, absents de la première lecture, pèsent sur tout le reste : le TTL est **absolu** (un exec ne le renouvelle pas, et à l'échéance la VM et son disque sont supprimés), le disque d'un sandbox a **la taille de l'image importée** (aucun redimensionnement dans le dépôt), et l'image de départ que le README propose (l'Ubuntu 24.04 de la CI de Firecracker) n'a **ni git, ni node, ni pip, ni compilateur** (§2.1). Le budget de capacité (§5, besoin 5) montre qu'un invité de 1 Gio ne tient pas sur un worker de 1 Gio.
- L'API d'exec en flux, les processus de fond et le TTL se conçoivent ensemble (§5, « Conception de l'exec »). Le choix qui tient : l'agent dans la VM possède les processus, un journal sur disque garde la sortie, le client lit par curseur. Le §7.2 donne un scénario d'acceptation exécutable (Express v5.3.0 : clone, `npm ci`, tests, serveur, push, PR).
- L'ordre prévu par l'auteur (réseau puis snapshots) tient pour le réseau. Il faut intercaler **images/ressources** et **fichiers/streaming** avant les snapshots : aucun des agents étudiés n'a besoin de snapshot pour être utilisable (Agents SDK d'OpenAI : persistance par `tar` par défaut), alors que tous ont besoin d'un exec avec réseau.

## 1. Méthode, et ce que valent les preuves

Pour chaque agent ou intégration, j'ai lu le code qui parle à la sandbox, pas la doc marketing : quelles fonctions il appelle, avec quels paramètres. Pour les plateformes fermées (Claude Code sur le web, Codex cloud), je n'ai que la doc publique. Quatre niveaux de preuve, notés dans le texte :

- **[code]** : lu dans le code cloné ou dans un dépôt public lu par l'API GitHub ;
- **[doc]** : affirmé par une page de documentation lue le 23/12/2026 ;
- **[mesure tierce]** : mesuré par d'autres (traces de sessions, issues de bugs) ;
- **[déduction]** : ma conclusion à partir de ce qui précède, à vérifier.

La fréquence d'appel vient d'une seule étude de traces ([TraceLab][tracelab-1], université de Washington, environ 4 300 sessions Claude Code et Codex). Les auteurs écrivent avoir collecté ces traces « de leur propre usage quotidien de Claude Code et Codex, pour de la recherche et du développement, dans le laboratoire » : ce sont des sessions locales de chercheurs, pas des sessions en sandbox. Les contrats par agent, eux, sont lus dans le code. Pas de mesure « en vrai » sur fire2 : cette machine n'a pas `/dev/kvm`.

## 2. Ce que fire2 donne à un agent aujourd'hui

Le chemin d'une commande, avec ce qui limite à chaque étage :

```
 agent (Claude Code, Codex…)                       fire2
 ───────────────────────────
  MCP exec_command{id, argv, env, cwd}
        │  tools.go:122-136   argv sans shell, pas de stdin, pas de timeout par appel
        ▼
  API HTTP  POST /api/sandboxes/{id}/exec          http.go:510-596
        │  réponse = JSON {exit_code, stdout, stderr} en un seul bloc  (http.go:82-86)
        ▼
  gRPC unaire vers le worker (ExecInSandbox)       worker.proto:83-86
        │  taille de message : défaut gRPC (4 Mio), aucune option posée
        ▼
  runtime.Client.Exec → flux gRPC sur vsock        client.go:341-410
        │  envoie `start` puis CloseSend (jamais de stdin), accumule stdout/stderr
        │  en mémoire (append, lignes 397-399), plafond 4 min (ligne 82)
        ▼
  agent dans la VM (PID 1 → enfant)                grpc_server.go:37-94, service.go:36-73
        └─ exec.CommandContext, root, cwd /home/user, PATH fixe, 1 vCPU / 256 Mio
```

Le protocole **dans la VM** est déjà un flux bidirectionnel (stdin en entrée, stdout/stderr/code de sortie en sortie) [code, [agent.proto:7-30][f-proto]]. C'est la couche au-dessus (runtime client, worker, API, MCP) qui l'aplatit en « une requête, une réponse ». Ce point compte pour la suite : le streaming n'est pas à inventer côté VM, il est à **remonter**.

Faits vérifiés, un par un :

| Fait | Preuve |
|---|---|
| L'exec prend un `argv`, des variables d'environnement et un `cwd`. Rien d'autre : ni stdin, ni utilisateur, ni timeout par appel | [code, [http.go:72-76][f-execreq]] |
| La commande tourne en root, avec `PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin`, `HOME=/root`; `cwd` par défaut `/home/user` | [code, [init.go:87-94][f-initenv], [state.go:10-13][f-state]] |
| Chaque commande hérite de l'environnement de l'agent, plus celui de l'appel | [code, [service.go:43-48][f-svc]] |
| Les sorties sont lues en entier en mémoire puis rendues d'un bloc, en texte : les octets invalides deviennent U+FFFD | [code, [client.go:386-399][f-rtclient], [http.go:78-86][f-execresp]] |
| Plafond d'exécution de 4 minutes, non réglable par appel ; `504 command timed out` au-delà | [code, [client.go:82][f-rtclient], [http.go:602-620][f-execerr]] |
| Aucun plafond de taille de sortie dans le code de fire2. La réponse gRPC du worker passe par les options par défaut (4 Mio reçus côté API) | [code : aucune option `MaxCallRecvMsgSize` dans le dépôt] + [déduction : une sortie de plus de 4 Mio échoue en 500] |
| Le réseau de la VM n'a que `lo` | [code, [ARCHITECTURE.md:39][f-arch]] |
| Une seule image de disque pour tous ; `runtime` et `image` ne sont pas reliés à des images distinctes | [code, [tools.go:17][f-tools], [README.md:129-133][f-readme]] |
| Taille maximale d'un sandbox : 1 vCPU, 256 Mio, refus au-dessus ; les workers de l'auteur ont 1 Gio sans swap | [code, [monitoring.go:38-47][f-mon], [53-57][f-mon1] et [63-68][f-mon2]] |
| TTL par défaut d'un sandbox : 3600 s | [code, [http.go:121-122][f-ttl]] |
| Le TTL est **absolu** : `created_at + ttl`. Aucun exec, aucune lecture ne le prolonge (le handler d'exec ne fait que lire la ligne du sandbox). Il s'applique aux sandboxes `running` comme aux autres | [code, [repository_reconcile.go:78-82][f-ttlsql], [reap_sandbox.go:25-28][f-reapdoc], [http.go:510-596][f-exech]] |
| Le réaper tourne toutes les minutes ; à l'échéance, le nettoyage tue la VM (cgroup), puis **supprime le volume** et le dossier : ni processus, ni disque ne survivent | [code, [config.go:60-64][f-reapint], [sandboxmgr/CLAUDE.md:55][f-cleanup]] |
| Le serveur HTTP n'a ni `WriteTimeout`, ni middleware de délai : une réponse longue (ou en flux) n'est coupée par rien dans le code de fire2. Un reverse proxy devant l'API (Caddy, nginx, Cloudflare) pourrait la couper : il n'est pas dans le dépôt | [code, [cmd/api/main.go:62-66][f-srv]] + [incertain] pour le proxy |
| La commande est liée au flux gRPC : si le flux se ferme, le contexte est annulé et la commande tuée. Le worker et l'API relaient cette annulation à la coupure du client HTTP | [code, [grpc_server.go:50-55][f-agentctx], [client.go:339-341][f-rtclient]] |
| La taille du volume d'un sandbox est celle de l'image de base (`BASE_SECTORS` = taille du fichier / 512) ; aucun `resize` dans le script d'import ni dans le paquet `thin` | [code, [fire2-thinpool-import-base:27-54][f-import2]] |
| Premier exec environ 0,45 s après le démarrage de Firecracker, en mode agent PID 1 | [doc du dépôt, [README.md:181-185][f-readme2]] |
| `/tmp` est un tmpfs sans taille fixée (donc la moitié de la RAM, soit 128 Mio, par défaut du noyau) | [code, [init.go:69][f-initmnt]] + [déduction sur le défaut du noyau] |
| L'agent ne démarre pas la commande dans son propre groupe de processus : à l'annulation, seul le processus direct est tué | [code : `exec.CommandContext` sans `Setpgid` dans `cmd/agent` ni `internal/packages/agent`] |

Ce que fire2 fait **bien** pour un agent, à garder : un exit code non nul est un résultat normal et pas une erreur ([http.go:78-80][f-execresp]) ; les erreurs d'argument (cwd inexistant, programme introuvable) arrivent en 400 avec le message de l'agent ([http.go:602-608][f-execerr]) ; l'init de la VM récupère les zombies, ce qui évite l'accumulation de processus orphelins ([init.go:8-16][f-initdoc]) ; la description de l'outil MCP dit à l'agent de passer par `sh -c` pour les pipes ([tools.go:27][f-tools2]) ; et le serveur MCP existe déjà, ce qui est la porte d'entrée naturelle pour Claude Code et Codex.

### 2.1 Ce que contient l'image, établi sans contacter la production

L'image de production n'est pas dans le dépôt : l'URL vient de `FIRECRACKER_ROOTFS_URL`, variable d'environnement d'Ansible ([group_vars/workers.yml:22-26][f-gv]). Ce qu'on peut établir sans la lire :

1. **Ce que fire2 ajoute** : `make rootfs` copie une image de base, y pose l'agent, `/home/user` et masque des unités systemd ; il **retire** les clés SSH et `authorized_keys` ([install-agent.sh:1-8, 58-63][f-rootfs2]). Il n'installe aucun outil de dev.
2. **Ce que le README propose comme base** : « un ext4 avec systemd, comme l'Ubuntu 24.04 de Firecracker » ([README.md:162-170][f-readme3]). Cette image est fabriquée par `resources/rebuild.sh` à partir de `ubuntu:24.04` avec un seul script ([setup-ubuntu-ci.sh:12, 22][fc-ubuntu]) qui installe, sans paquets recommandés : `udev systemd-sysv openssh-server iproute2 curl socat python3-minimal iperf3 iputils-ping fio kmod tmux hwloc-nox vim-tiny trace-cmd linuxptp strace python3-boto3 pciutils` [code]. Elle supprime aussi `/usr/share/{doc,man,info,locale}` ([setup-ubuntu-ci.sh:69][fc-ubuntu2]).
3. **Conséquences, à vérifier par `dpkg -l` sur l'image construite** [déduction] : pas de `git`, pas de `node`/`npm`, pas de compilateur (`gcc`, `make`), donc aucun paquet `npm` ou `pip` à extension native ne s'installe. `python3` est présent (tiré par `python3-boto3`), mais sans `pip` ni `venv` (paquets séparés sur Ubuntu). `ca-certificates` est **probablement présent** : `python3-boto3` dépend de `python3-requests`, qui dépend de `ca-certificates` (lu avec `apt-cache depends` sur un Ubuntu 24.04 le 23/12/2026, pas sur l'image elle-même). `bash` est là, `sh` est `dash`.
4. **Taille du disque** : celle du fichier de l'image, rien n'est étendu (§2, dernière ligne). Si l'image est celle de la CI de Firecracker, elle est petite par construction (le script la dégraisse) : **[incertain]**, je n'ai pas de taille publiée ; à mesurer avec `ls -l dist/rootfs.ext4` et `df -h /` dans un sandbox. Installer Node, git, un compilateur et quelques dépendances demande plusieurs centaines de Mio : **il faut agrandir l'image à sa construction** (par exemple `truncate -s` puis `resize2fs`, avant `install-agent.sh`) **[déduction]**.
5. **Un point de conception important** : `/tmp` et `/run` sont des tmpfs, donc de la RAM de l'invité (§2). Un agent qui clone un dépôt dans `/tmp` ou qui laisse `npm` mettre son cache dans `/tmp` consomme la mémoire, pas le disque. Le dossier de travail est `/home/user`, sur le disque ([state.go:10-13][f-state]).

Une image « de dev » minimale pour le scénario du §7.2 : `ca-certificates git curl bash openssh-client` (pour `git` et les certificats), `nodejs npm` ou une version de Node par tarball, `python3 python3-pip python3-venv`, `build-essential`, `jq`, `ripgrep`, `gh`. C'est l'ordre de grandeur de ce que Claude Code sur le web préinstalle (§5, besoin 4). Le contenu exact de l'image de production reste **[incertain]** : seul l'auteur peut le lire.

**Shell de connexion et variables d'image.** L'agent fixe lui-même `PATH`, `HOME=/root`, `LANG` ([init.go:87-94][f-initenv]) et n'exécute jamais de profil. Un client qui envoie `["bash","-lc","…"]` (c'est le cas de Codex, d'OpenHands et de mini-swe-agent, §3) charge `/etc/profile` : sur Ubuntu, celui-ci **réécrit `PATH`** et lit `/etc/profile.d/*` **[déduction, comportement habituel de Debian et d'Ubuntu, non testé]**. Un `nvm` ou un `pyenv` installé par l'image ne sera visible que par un shell de connexion. Règle simple pour fire2 : installer les outils dans `/usr/local/bin` (déjà dans le `PATH` de l'agent) et ne pas dépendre d'un profil ; garder `bash -l` possible pour les clients qui l'imposent.

## 3. Ce que les agents demandent vraiment à une sandbox

Pour chaque projet : le contrat que son code impose à un fournisseur de sandbox.

| Projet | Contrat minimal (lu dans le code) | Ce qui est optionnel |
|---|---|---|
| **mini-swe-agent** | Une seule fonction : `execute(commande en chaîne, cwd, timeout)`, lancée par `bash -lc` (interpréteur par défaut) dans un conteneur Docker laissé en vie par `sleep` (2 h par défaut). Sortie stdout+stderr fusionnée. Timeout 30 s par défaut, 60 s pour SWE-bench, 180 s et conteneur de 7 h pour ProgramBench [code, [docker.py:26,38,101-138][mswe-docker], [swebench.yaml:115-127][mswe-cfg]] | Tout. L'agent tronque lui-même la sortie à 10 000 caractères (5 000 début, 5 000 fin) [code, [mini.yaml:111-126][mswe-mini]] |
| **SWE-ReX** (sandbox de SWE-agent) | Sessions bash **persistantes** (`create_session`, `run_in_session` avec `timeout`, interruption, attente d'une chaîne), `execute`, `read_file`, `write_file`, `upload`. Serveur HTTP dans le conteneur sur le port 8000, publié sur l'hôte [code, [abstract.py:51-125, 234-288][swerex-abs], [docker.py:254-256][swerex-docker]] | Plusieurs sessions en parallèle |
| **OpenHands** (agent server) | Terminal **persistant** (tmux, repli sur un sous-processus si tmux manque) : variables, cwd, virtualenv persistent entre commandes ; « soft timeout » de 10 s sans sortie (30 s dans les constantes) ; envoi de touches (`C-c`, `C-d`) à un processus en cours ; sortie tronquée à 30 000 caractères ; processus de fond avec `> log 2>&1 &` ; API de fichiers (upload, download) ; port 8000 (serveur), plus 8001 (VS Code) seulement si `extra_ports` est demandé [code, [descriptions.py:8-40][oh-desc], [constants.py:18,31][oh-const], [factory.py:17-21][oh-factory], [file_router.py:774-790][oh-file], [workspace.py:416-418][oh-docker]] | VS Code, navigateur |
| **OpenHands cloud** (runtime API) | Classe de runtime `sysbox-runc` par défaut (conteneur capable de lancer Docker), facteur de ressources 1/2/4/8, **pause et reprise**, variables d'environnement transmises à l'exécution [code, [remote_api/workspace.py:58-63, 235-257][oh-remote]] | Variante Kubernetes avec pool de pods prêts [code, [agent_sandbox/README.md][oh-k8s]] |
| **OpenAI Agents SDK** (sandbox) | `exec` (par défaut `sh -lc`, `timeout`, `user`), `read`, `write`, `running`, `persist_workspace` et `hydrate_workspace` (archive du workspace) [code, [base_sandbox_session.py:670-691, 952, 1018, 1189-1204][oa-base]] | PTY : lève `NotImplementedError` par défaut [code, [743-754][oa-base]] ; ports exposés (`resolve_exposed_port`, [694-704][oa-base]) ; snapshot natif. Pour E2B, la persistance par défaut est **`tar`**, pas le snapshot [code, [e2b/sandbox.py:90-94, 634-635][oa-e2b]] |
| **LangChain deepagents** | `BaseSandbox` : `execute(commande, timeout)`, `upload_files`, `download_files`, `id`. Le reste (lecture paginée, grep, glob, édition) passe par `execute` avec des scripts **`python3 -c`** dans la sandbox [code, [sandbox.py:1603-1621][da-base], [57-66, 393-399][da-py]] | Déport de la sortie volumineuse dans un fichier de la sandbox ([1635-1645][da-base]) |
| **Vercel AI SDK** | Couche de base : `run` (avec `maxOutputLength`), `spawn` (avec `stdin`, annulable), lecture, écriture, `stat`, liste, suppression. Couche réseau en plus : ports, politique réseau, **transformation de requêtes** (secrets), cycle de vie [code, [sandbox.ts:39,64,299-312][vai-types], [sandbox-abstraction.md:14-16, 66-70][vai-arch]] | Toute la couche réseau |
| **Claude Code dans une sandbox** (adaptateur du Vercel AI SDK) | Prépare la sandbox par une recette de gabarit (`npm install` de `@anthropic-ai/claude-code`, faite une fois puis réutilisée) [code, [claude-code-binary.ts:30-41][vai-cc-bin]], lance `claude` en processus long avec stdin et sortie NDJSON (une ligne jusqu'à 16 Mio) [code, [claude-code-process.ts:47][vai-cc-proc]], et exige une sandbox avec transformation de requêtes pour que la clé d'API n'entre jamais dedans [code, [claude-code-auth.ts:655][vai-cc-auth]] | |
| **Codex** (exec-server) | Protocole distant : `process/start` (argv, env, cwd, `tty`, `pipeStdin`), `process/read` avec curseur `afterSeq` et attente longue `waitMs`, `process/write`, `process/terminate`, `process/signal`, notifications `process/output` et `process/exited`, puis `fs/readFile`, `fs/writeFile`, `fs/readDirectory`, `fs/walk`, `fs/copy`, `fs/remove`, `environment/info`. À la fermeture de la connexion, le serveur tue les processus du client [code, [README.md:325-392, 218-220, 525-545][cx-readme], [protocol.rs:27-66][cx-proto]]. C'est le protocole d'un exécuteur distant décrit par le README : **[incertain]** que le Codex cloud de production l'emploie | Surveillance de fichiers, TCP transparent par proxy |
| **Harbor / Terminal-Bench** | Environnement = `start`, `stop`, `exec(commande, cwd, env, timeout_sec, user)`, `upload_file/dir`, `download_file/dir` ; image Docker **propre à chaque tâche** ; capacités déclarées : internet coupable, liste d'adresses autorisées, politique réseau modifiable en cours de route, docker compose [code, [base.py:1176-1222, 1437-1443][hb-base], [capabilities.py:22-63][hb-cap]] | GPU, Windows, SSH |
| **Claude Agent SDK** (hébergement, docs 23/12/2026) | C'est le contrat que les fournisseurs de sandbox visent pour faire tourner Claude Code **dedans** : Python 3.10+ ou Node 18.14+ (le binaire de Claude Code est embarqué), **1 Gio de RAM, 5 Gio de disque et 1 CPU « comme point de départ »** par agent (la mémoire grossit avec la session), sortie HTTPS vers `api.anthropic.com`, un port entrant HTTP ou WebSocket si l'on veut parler à l'agent ; pas de délai de session propre. La clé d'API peut rester dehors via `ANTHROPIC_BASE_URL` [doc, [hosting][cc-host]] | Persistance des transcriptions (`SessionStore`) |
| **OpenSandbox** (`execd`, Alibaba) | Une requête `RunCommandRequest` accepte **les deux** : `command` (chaîne) **ou** `argv`, avec `cwd`, `background`, `timeout` en ms, `uid`/`gid` ; réponse en SSE ; un processus de fond écrit dans un fichier et se relit par `cursor` (en-tête `EXECD-COMMANDS-TAIL-CURSOR`) [code, [codeinterpreting.go:50-60][os-model], [command.go:174-205][os-cmd]] | PTY par WebSocket, sessions isolées |
| **Daytona** (`daemon`) | Commande = **chaîne** envoyée à une session shell, avec `cmdId` choisi par le client, `async`, journal et code de sortie **dans des fichiers** de la session ; un `async` garde stdin ouvert, un sync le ferme [code, [session/execute.go:23-44, 62-66, 210-218][dt-exec]] | |
| **CubeSandbox** | « Compatible E2B » : il reprend le SDK et donc le contrat d'envd (processus, `Connect`, fichiers) ; je n'ai pas relu son code d'exec | |

Trois enseignements, tous lus dans le code :

1. **L'exec est le seul point commun obligatoire.** Les fichiers viennent ensuite (deepagents, Harbor et Codex les séparent de l'exec, mini-swe-agent s'en passe).
2. **L'exec est presque toujours une chaîne passée à un shell** (`bash -lc`, `sh -lc`, `bash -c`), rarement un argv. Les traces le confirment pour Claude Code (84,2 % des appels Bash sont des lignes avec plusieurs exécutables, 5,6 en moyenne), moins pour Codex (28,7 %, 1,5 en moyenne) [mesure tierce, [TraceLab bash][tracelab-2]]. Daytona n'accepte qu'une chaîne, OpenSandbox accepte **les deux** (`command` ou `argv`), et les SDK d'E2B enveloppent eux-mêmes en `/bin/bash -l -c` ([doc 23, §2.1](23-e2b-envd.md)). L'argv de fire2 est plus sûr, mais tout client l'enveloppera dans `["sh","-c",…]` : l'image doit donc avoir un `sh` correct, et idéalement `bash`. Pour fire2 **[déduction]** : garder `argv` comme contrat de l'API (pas d'injection), et offrir dans le serveur MCP et les SDK un paramètre `command` en chaîne, transformé en `["bash","-lc",chaîne]`. Un client qui attend une chaîne (Codex, mini-swe-agent) n'a rien à écrire, et le choix du shell reste côté client, pas dans l'agent de la VM. L'API ne doit pas imposer seule un shell de connexion (§2.1 : `/etc/profile` réécrit `PATH`).
3. **Deux familles de frameworks.** Les uns gardent la boucle de l'agent **dehors** et n'envoient que des commandes (mini-swe-agent, deepagents, Agents SDK, Harbor). Les autres font tourner l'agent **dedans** (OpenHands agent server, Claude Code via l'adaptateur Vercel). La seconde famille exige en plus réseau sortant vers l'API du modèle, installation d'outils et processus long avec stdin. fire2 vise la première famille (son MCP est dehors) : c'est la bonne cible pour commencer, la seconde sera un bonus.

## 4. Fréquence et ordre d'appel

Données de traces réelles (Claude Code et Codex, environ 4 300 sessions) [mesure tierce, [TraceLab][tracelab-1] et [TraceLab bash][tracelab-2]] :

| Mesure | Valeur |
|---|---|
| Part des appels d'outils qui sont des commandes shell | 76 % (jeu de 433 000 appels) ; 56,9 % dans une version plus ancienne du jeu |
| Part des éditions de fichiers / lectures et recherches | 11 % / 9 % |
| Appels d'outils par requête de l'utilisateur | 10,8 |
| Appels de moins d'une seconde | 61 % des appels, 1 % du temps passé dans les outils |
| Appels de plus d'une minute | 4 % des appels, **85 % du temps passé dans les outils** |
| Lignes Bash à plusieurs exécutables | Claude Code : 84,2 % (5,62 exécutables par ligne). Codex : 28,7 % (1,53 par ligne) |
| `git` / `python` dans les appels Bash | Claude Code : environ 3,6 % / 3,7 % ; Codex : 5,9 % / 10,0 %. `python` pèse plus de la moitié du temps d'exécution des commandes de Claude Code (35,7 % pour Codex) |
| Codex : délai par défaut avant de laisser une commande en fond | environ 1 s ; la suite se lit par `write_stdin` |

Lecture : la grande majorité des appels est courte (lire, chercher, `ls`, `git status`), et la latence de la sandbox sur ces appels pèse sur chaque tour. Mais le **temps perdu** est dans les rares commandes longues (installation, build, tests). Pour ces commandes-là, trois choses comptent : pas de plafond arbitraire de 4 minutes, voir la sortie au fil de l'eau, pouvoir interrompre. Codex a construit tout son protocole autour de ça (lecture par curseur, attente longue, signal).

**Ce que ces mesures ne disent pas.** Elles viennent d'un seul laboratoire en local, et je n'ai trouvé **aucune mesure publique du profil d'appels en sandbox** : part de `pip`/`npm`, durée des installations, tailles de sortie. Les recherches faites le 23/12/2026 donnent d'autres jeux de trajectoires (SWE-chat : près de 18 000 sessions et 2 millions d'appels d'outils de vrais utilisateurs, mais le résumé ne ventile ni les installations ni les latences [mesure tierce, [SWE-chat][swechat]] ; des études sur SWE-agent et OpenHands qui classent les étapes en recherche, lecture et édition) : aucune ne répond. Conclusion : **ne pas dimensionner sur des chiffres tiers.** fire2 a déjà un enregistreur de temps par exec (`timing.FromContext`, [http.go:510-596][f-exech]) ; lui ajouter, par appel, `argv[0]`, la durée, les octets de sortie et le code de sortie donne en quelques jours de vrai usage le profil de **ses** agents, et chiffre le plafond de sortie et le délai à retenir **[déduction]**. Ce que le code des frameworks donne déjà comme bornes : sortie rognée à 10 000 caractères côté mini-swe-agent, 30 000 côté OpenHands (§5), SWE-bench à 60 s par commande et ProgramBench à 180 s ([swebench.yaml:115-127][mswe-cfg]). Un plafond de **4 minutes** couvre donc ces deux benchmarks, mais pas un `npm ci` lent sur un petit CPU.

Ordre typique d'une tâche, tel que les frameworks le programment [code] : (1) mettre le code dans la sandbox (clone dans la sandbox pour `GitRepo` de l'Agents SDK, [artifacts.py:779-830][oa-git] ; copie de dossier ou volume pour les autres) ; (2) installer les dépendances (`npm install`, `pip install`, `apt`) ; (3) boucle lire/chercher/éditer/lancer les tests ; (4) si besoin, lancer un serveur en fond et le tester en local ; (5) récupérer le diff ou pousser une branche. Dans SWE-bench, l'image contient déjà les dépendances (étapes 1 et 2 faites avant, [swebench.yaml:115-127][mswe-cfg]) : c'est le cas où le réseau n'est pas nécessaire. Dès que l'agent travaille sur un dépôt quelconque, il l'est.

## 5. Liste ordonnée des besoins

L'ordre combine trois critères : l'agent est-il **inutilisable** sans (bloquant), à quelle fréquence l'appelle-t-on (traces), et combien de contrats de frameworks l'exigent. Pour chaque besoin : preuve, conséquence si absent, état de fire2.

### Niveau 1 : sans eux, l'agent ne peut pas faire une tâche de dev réelle

**1. Exec court avec cwd, env, timeout par appel, code de sortie.**
- Preuve : mini-swe-agent, deepagents, Harbor, Agents SDK : tous passent `timeout` à chaque appel ([docker.py:101][mswe-docker], [sandbox.py:1648-1660][da-base], [base.py:1437-1443][hb-base]). Les traces : 76 % des appels.
- Si absent : inutilisable.
- fire2 : **présent**, avec deux manques : timeout non réglable par appel (4 min fixes), pas de paramètre `user`. Le second compte moins qu'il n'y paraît. Claude Code refuse son mode « sans permission » en root, sous Linux [doc, [permission-modes][cc-perm]] : cela ne concerne que le cas où **Claude Code tourne dans la sandbox** (famille 2 du §3), pas celui où il pilote fire2 par MCP depuis dehors. Harbor passe un `user` à l'exec ([base.py:1443][hb-base]). L'Agents SDK expose aussi un paramètre `user`, mais il le réalise lui-même en préfixant la commande par `sudo -u <user> --` ([base_sandbox_session.py:725-731][oa-base]) : il suffit donc que l'image contienne `sudo`, le backend n'a rien à fournir **[déduction]**. Ce besoin passe de « manque » à « plus tard ».

**2. Réseau sortant : `git clone`, registres de paquets (npm, PyPI, apt), API du modèle.**
- Preuve :
  - Claude Code sur le web : niveau par défaut « Limited », avec liste de domaines autorisés (GitHub, npm, PyPI, crates.io, Docker Hub, paquets Ubuntu…) [doc, [cloud-environments][cc-cloud]].
  - Codex cloud : l'accès internet de l'agent est coupé par défaut, mais **le script d'installation a internet** : l'installation des dépendances se fait là [doc, [environnements Codex][cx-env] ; la page est titrée « Codex Cloud (Legacy) » le 23/12/2026, donc l'ancien produit].
  - Agents SDK : `GitRepo` clone **dans** la sandbox avec `git clone` ([artifacts.py:799-830][oa-git]).
  - Adaptateur Claude Code du Vercel AI SDK : `npm install` dans la sandbox ([claude-code-binary.ts:39][vai-cc-bin]).
  - E2B : tout le trafic sortant est autorisé tant que `allow_out` n'est pas posé ([sandbox_api.py:400-406][e2b-net]).
  - Harbor : réseau public par défaut, coupure ou liste blanche en option ([config.py:73][hb-cfg]).

- Si absent : **inutilisable** pour tout dépôt non pré-chargé. Seul le cas SWE-bench (dépendances déjà dans l'image) s'en passe.
- fire2 : **absent** (`lo` seulement, [ARCHITECTURE.md:39][f-arch]).
- **Comment l'obtenir sur fire2** : la conception est dans trois documents, ce document ne la répète pas. Ce qu'il faut en retenir pour un agent de dev :
  - *Tuyauterie* : un netns **nommé** créé par le worker avant le jailer (`--netns`), un `tap` dont le propriétaire est l'UID de la VM, un `veth` /31 vers l'hôte, IP invitée **identique** partout, NAT dans le netns. Le netns anonyme actuel (`CLONE_NEWNET` du shim) ne permet pas de créer le `tap` à temps : [doc 20, §8 et §9](20-e2b-reseau.md), [doc 30, §5, §6 et §11](30-firecracker-reseau.md).
  - *Conflit avec `lo`* : le `lo` du netns est celui du **côté hôte**. Le `127.0.0.1` vu depuis la VM est le sien, pas celui du netns. Tout service d'hôte que la VM doit joindre (résolveur DNS, proxy de secrets) doit donc écouter sur l'**adresse de la passerelle du `veth`**, jamais sur `lo` ni sur `0.0.0.0` : [doc 61, N1 et N3](61-securite-egress-secrets.md). L'agent configure déjà `lo` dans l'invité ([init_linux.go:135-150][f-lo]) ; l'adresse de `eth0` s'y ajoute de la même façon (`ip=` sur la ligne noyau si `CONFIG_IP_PNP`, **[incertain]** pour le noyau de fire2, sinon par l'agent).
  - *DNS* : fichier `resolv.conf` écrit à la construction de l'image ou par l'agent (choix du résolveur) ; un forwarder DNS sur la passerelle donne un point de contrôle : [doc 30, §6](30-firecracker-reseau.md).
  - *Filtrage par nom de domaine* : **impossible en nftables pur** (nft ne voit que des IP). Deux voies chiffrées dans [doc 61, N2](61-securite-egress-secrets.md) : DNS filtrant + ensemble nft alimenté par les réponses (recommandée, pas de proxy sur le chemin des données) ou proxy SNI/Host (E2B). Pour le premier « clone, install, test, push » (§7.2) **le filtrage par domaine n'est pas nécessaire** : un refus des plages privées, du tailnet et des métadonnées (N1) suffit ; la liste de domaines vient ensuite.
  - *Ordre* : N0 (gRPC du worker authentifié) et N1 **avant** d'ouvrir internet : [doc 61, §5 et §6](61-securite-egress-secrets.md). MTU (Tailscale à 1280) : [doc 30, §6](30-firecracker-reseau.md).
- Point d'attention : donner du réseau sans politique de sortie ouvre l'exfiltration par un agent victime d'une injection de prompt. Tous les systèmes sérieux livrent les deux ensemble : Claude Code (liste de domaines), Harbor (`network_allowlist`, `dynamic_network_policy`, [capabilities.py:25-46][hb-cap]), E2B (`allow_out`/`deny_out`, `update_network`, [main.py:751][e2b-main]), Vercel (`networkPolicy`, [sandbox.ts:100][vsb]).

**3. Envoyer et lire des fichiers (octets, arbres entiers).**
- Preuve : deepagents impose `upload_files` et `download_files` ([sandbox.py:1621][da-base]) ; Agents SDK `read`/`write` ; Harbor `upload_dir`/`download_dir` ; Codex `fs/*` ; Vercel `writeFile`/`readFile`. Harbor passe par une archive `tar` avec un timeout de 600 s pour les gros arbres ([e2b.py:429-431][hb-e2b]).
- Si absent : bloquant tant qu'il n'y a pas de réseau (pas de clone) ; **toléré** une fois le réseau là, car l'agent peut tout faire par `exec` (`cat`, `tee`, `git`). Mais lire un binaire ou un gros fichier par stdout JSON n'est pas viable (texte UTF-8 uniquement, 4 Mio).
- fire2 : **absent**. L'envoi par `exec` est limité à la taille d'un argument de ligne de commande et le client n'envoie jamais de stdin ([client.go:370-384][f-rtclient]).

**4. Une image avec les outils.**
- Preuve : Claude Code sur le web préinstalle Python, Node 22/24, Go, Rust, Java, Ruby, PHP, gcc, Docker, PostgreSQL 16, Redis 7, Chrome, `git`, `gh`, `jq`, `ripgrep`, `tmux` [doc, [installed tools][cc-cloud]] ; Codex : image `universal` [doc, [cx-env]] ; Harbor : une image Docker par tâche ; deepagents : **`python3` obligatoire dans l'image** pour lire, chercher et éditer ([sandbox.py:57-66][da-py]) ; Agents SDK : `git` doit exister ([artifacts.py:799-800][oa-git]) ; mini-swe-agent : `bash`.
- Si absent : les commandes de base échouent (`git: not found`), l'agent perd des tours à installer, ou ne peut pas (pas de réseau).
- fire2 : **une seule image**, que l'opérateur fournit ([README.md:162-170][f-readme3]). Le contenu réel n'est pas documenté : la doc parle d'une image Alpine minimale d'essai ([README.md:129-133][f-readme]) et d'une base Ubuntu 24.04 ([install-agent.sh:1-8][f-rootfs]). Je n'ai pas lu l'image en production (consigne : pas de contact avec elle). Ce qu'on peut établir depuis le code, et qui rend le manque très probable, est au §2.1 : la base proposée n'a ni git, ni node, ni pip, ni compilateur, et le disque garde la taille de l'image. **[incertain]** pour l'image réellement déployée.

**5. Plus de CPU, de mémoire, de disque.**
- Preuve : Claude Code sur le web : environ 4 vCPU, 16 Go de RAM, 30 Go de disque, « la VM peut arrêter des tâches qui demandent beaucoup plus de mémoire » [doc, [resource limits][cc-cloud]] ; OpenHands cloud : facteur 1, 2, 4 ou 8 ([workspace.py:58-60][oh-remote]) ; Harbor : surcharges de CPU, mémoire, stockage par tâche ([base.py:208-211, 469-476][hb-base]). Côté E2B, une issue ouverte rapporte un **build de template** qui échoue sur un disque `/` de 802 Mo plein à 100 %, mais seulement sur l'édition auto-hébergée « Embed » : le même template passe sur E2B Cloud ([infra #3837][e2b-3837]). C'est un défaut de configuration d'une version auto-hébergée, pas la taille de disque d'un sandbox E2B en usage.
- Si absent : `npm install`, `pytest`, `tsc`, `cargo build`, `go build` dépassent vite 256 Mio **[déduction]**, d'autant que la VM n'a pas de swap côté hôte (`memory.swap.max` = 0, [ARCHITECTURE.md:40][f-arch]). Je n'ai pas de mesure (pas de KVM ici). La taille du disque est celle de l'image de base, sans redimensionnement dans le code lu ([thinpool import][f-import]) : **[incertain]**. Ce que l'auteur a mesuré (avec un invité systemd, pas le mode PID 1 par défaut) : un invité de 256 Mio, RAM remplie par un tmpfs puis 200 Mio écrits sur disque avec `fsync`, quatre à la fois, reste sous la limite du cgroup (pic 290 Mio pour 320) ; il note lui-même « non vérifié : invités de plus de 256 Mio, la marge devra peut-être grandir avec la taille » [code, [ARCHITECTURE.md:63-76][f-arch2]]. Le test de pids couvre déjà un invité de 2 vCPU, alors que l'API le refuse.
- fire2 : **verrouillé à 1 vCPU / 256 Mio** par choix de capacité ([monitoring.go:63-73][f-mon2]). Lever la limite suppose de revoir le modèle de capacité des workers (1 Gio sans swap chez l'auteur).

**Budget de capacité chiffré (besoin 5).** Le code de fire2 donne la formule, il suffit de l'appliquer à d'autres tailles d'invité [code, [monitoring.go:48-57, 82-95][f-capcalc]] :

```
capacité = min( budget_CPU / vCPU_par_sandbox ,
                (budget_RAM − 384 Mio) / (RAM_invité + 64 Mio) )
```

`384 Mio` est la réserve de l'hôte (système, worker, Vector, tailscaled, mesurée sur les workers de 1 Gio), `64 Mio` le surcoût d'une microVM (processus Firecracker, structures KVM, périphériques). Le CPU n'est pas surbooké : un vCPU demandé, un vCPU compté. Résultat pour un hôte de 8 vCPU, calculé avec cette formule [déduction : application de la formule, pas une mesure] :

| RAM du worker | invité 256 Mio, 1 vCPU | 512 Mio, 1 vCPU | 1 Gio, 2 vCPU | 2 Gio, 2 vCPU |
|---|---|---|---|---|
| 1 Gio (workers de l'auteur) | 2 | 1 | **0** | **0** |
| 4 Gio | 8 | 6 | 3 | 1 |
| 8 Gio | 8 | 8 | 4 | 3 |
| 16 Gio | 8 | 8 | 4 | 4 |

Lecture : sur un worker de 1 Gio sans swap, **aucun invité de 1 Gio ne tient** (il faudrait 1088 Mio plus 384 de réserve). `MemTotal` d'une machine « de 1 Gio » est un peu inférieur à 1024, donc la ligne réelle est probablement 1 sandbox de 256 Mio et non 2 **[déduction]**. Pour un agent de dev à 1 Gio et 2 vCPU, comme le propose le contrat de l'Agent SDK (§3, « 1 Gio, 5 Gio, 1 CPU »), il faut des workers d'au moins 4 Gio ; à 8 Gio c'est le CPU qui plafonne avant la RAM.

*Comment la marge du cgroup évolue avec l'invité.* La limite est `memory.max = invité + 64 Mio`, un mur dur (swap à zéro) [code, [ARCHITECTURE.md:40][f-arch]]. Mesure de l'auteur pour 256 Mio : au repos 180 Mio, pic 290 Mio sous charge (invité + 34), limite 320 ; **non vérifié au-dessus de 256 Mio**, il écrit que la marge devra peut-être grandir avec la taille ([ARCHITECTURE.md:63-76][f-arch2]). Ce qui devrait grandir avec l'invité : les tables de pages de l'invité côté hôte, le cache de pages du disque racine (facturé au cgroup, récupérable) et la mémoire touchée par le cache de l'invité lui-même **[déduction]**. Protocole pour établir la vraie constante : rejouer `TestJailerMeasureLimits` (même charge : RAM remplie, 200 Mio écrits avec `fsync`, quatre invités en parallèle) avec des invités de 512 Mio, 1 Gio et 2 Gio, puis **ajouter à la charge un `npm ci` du projet du §7.2** ; relever `memory.current` au pic et `memory.events` ; fixer le surcoût au pic observé plus 25 % **[déduction : méthode, aucun chiffre mesuré ici]**.

*Ballooning et surbooking.* Au repos, un invité de 256 Mio occupe 176 à 180 Mio côté hôte, soit environ 55 % des 320 Mio réservés par le modèle ([monitoring.go:48-52][f-capcalc]) : il y a de la place à reprendre. Mais **sans balloon, la mémoire que l'invité a touchée reste résidente** sur l'hôte même quand l'invité la libère (c'est le fonctionnement normal d'un invité Linux : il remplit sa RAM libre de cache). Un `npm ci` fait donc monter l'invité vers sa taille nominale et il y reste. Firecracker propose le *free page reporting* : l'invité signale ses pages libres et l'hôte les reprend ([ballooning.md:329-340][fc-balloon]) ; il se règle **avant le démarrage**, tourne sans arrêt possible, et exige `PAGE_REPORTING` dans le noyau invité (présent dans la configuration CI de Firecracker 6.1, [ligne 903][fc-kcfg2], avec `VIRTIO_BALLOON` à la ligne 2398) ; fire2 n'a aucun périphérique balloon dans sa configuration de VM (`VMConfig` ne déclare que le boot, les disques, la machine et la vsock, [client.go:204-210][f-vmcfg]), et son noyau n'est pas documenté (**[incertain]**). Le balloon a un coût avec les snapshots ([doc 31, §6](31-firecracker-snapshots.md)). Recommandation : **pas de surbooking ni de balloon au début** ; dimensionner sur le pire cas (invité + surcoût), mesurer la RSS après le scénario du §7.2, et n'envisager le free page reporting que si cette mesure montre une perte importante.

### Niveau 2 : l'agent s'en sort, mais mal

**6. Exec en flux, timeouts longs, annulation.**
- Preuve : 4 % des appels dépassent une minute et pèsent 85 % du temps ([TraceLab][tracelab-1]). Codex : lecture par curseur et attente longue ([README.md:371-392][cx-readme]) ; OpenHands : soft timeout puis envoi de touches ([descriptions.py:8-32][oh-desc]) ; Claude Code : limite de 2 min par défaut, 10 min au maximum en avant-plan, puis passage en arrière-plan ([doc, [tools-reference][cc-tools]]) ; Vercel : `spawn` annulable.
- Si absent : les builds et tests longs se jouent en aveugle ; au-delà de 4 min la commande est tuée sans sortie partielle (tout est accumulé en mémoire, [client.go:397-399][f-rtclient]). L'agent contourne en lançant en fond et en relisant un fichier de log. Pénible, pas bloquant.
- fire2 : le flux existe dans la VM, il est aplati plus haut (voir §2). Conception proposée : « Conception de l'exec en flux » ci-dessous.

**7. Processus de fond propres (serveur de dev, watcher).**
- Preuve : OpenHands conseille `python3 app.py > server.log 2>&1 &` ([descriptions.py:19-20][oh-desc]) ; Claude Code : `run_in_background`, 30 min par défaut en session sans surveillance [doc, [tools-reference][cc-tools]] ; E2B : `background=True`, `commands.list`, `connect`, `kill` ([command.py:74-130, 221-238, 490][e2b-cmd]).
- Les douleurs rapportées sur E2B : un processus encore vivant après une pause automatique, invisible dans `commands.list` ([E2B #1031][e2b-1031], ouverte), un `kill()` qui ne tue que le processus direct : les enfants survivent, même après pause et reprise (un commentaire de [E2B #1034][e2b-1034] le reproduit et l'explique par l'absence de groupe de processus ; le blocage décrit au départ n'y est pas reproduit), une sortie qui se fige après la reprise ([E2B #1352][e2b-1352], [#1587][e2b-1587], régression du SDK Python 2.29.1 selon le rapporteur).
- Si absent : l'agent ne peut pas tester un serveur qu'il vient d'écrire.
- fire2 : **piège** [mesure locale, [doc 23, §11.1](23-e2b-envd.md) : `sleep 4 & echo started` rend la main après 4,1 s avec la même construction `exec.CommandContext` + `io.Writer`] : `cmd.Run` attend la fermeture des tuyaux de sortie, donc `npm start &` sans redirection garde l'exec ouvert jusqu'aux 4 min (aucun `WaitDelay`, [service.go:61][f-svc]). Avec `> log 2>&1 < /dev/null &`, ça marche. Pas de liste, pas de `kill` par identifiant, et à l'annulation seul le processus direct est tué (pas de groupe de processus). Un agent bien dressé (ou un serveur MCP qui l'explique dans sa description) contourne ; un agent générique perd quatre minutes à chaque essai.

**8. Terminal interactif (PTY) et stdin.**
- Preuve : sur E2B, des outils CLI qui attendent un vrai terminal restent bloqués (un rapporteur cite Claude Code lui-même) ; le contournement des utilisateurs est d'envelopper la commande dans `expect` ; l'équipe d'E2B a fermé l'issue en répondant que les sessions interactives passent par son API PTY ([E2B #727][e2b-727]). Codex : `tty` et `pipeStdin` à la création ([README.md:339-366][cx-readme]). OpenHands : tmux, touches `C-c`, `C-d`. En revanche, l'Agents SDK rend le PTY **optionnel** ([743-754][oa-base]), et mini-swe-agent n'en a pas.
- Si absent : un outil interactif (un `git commit` sans `-m`, un installeur qui pose une question) bloque jusqu'au timeout. Les modèles actuels l'évitent la plupart du temps.
- fire2 : stdin prévu dans le protocole de la VM, jamais utilisé plus haut ; pas de PTY.

**9. Secrets qui n'entrent pas dans la VM.**
- Preuve : Claude Code sur le web : les identifiants GitHub restent hors de la VM, un proxy les ajoute ; les « network secrets » sont attachés par un proxy aux requêtes vers les hôtes choisis [doc, [cloud-environments][cc-cloud]]. Codex : les secrets ne sont disponibles que pendant le script d'installation, puis retirés avant la phase de l'agent [doc, [cx-env]]. Vercel : « transformation de requêtes », l'adaptateur Claude Code **exige** une sandbox qui sait le faire ([claude-code-auth.ts:655][vai-cc-auth]). E2B : espaces réservés `${e2b.secrets.<nom>}` résolus par le runtime ([secret/base.py:23-26, 45][e2b-secret]). À l'inverse, l'aide git d'E2B qui écrit le jeton dans l'URL du dépôt a eu un bug de fuite quand l'opération est annulée ([E2B #2283][e2b-2283]).
- Si absent : pas bloquant. Mais dès qu'il y a du réseau, tout jeton passé en variable d'environnement est à portée d'un agent compromis, et il circule dans chaque requête d'exec (donc dans les journaux de l'API).
- fire2 : variables d'environnement par appel uniquement.
- **Deux secrets à ne pas confondre, deux compromis** (la conception des niveaux N0 à N3 est dans [doc 61, §5](61-securite-egress-secrets.md) ; je ne garde ici que ce qui change pour un agent de dev) :
  - *Clé de l'API du modèle.* Elle n'est nécessaire que si l'agent tourne **dans** la VM (famille 2, §3). La doc de Claude Code donne le patron : `ANTHROPIC_BASE_URL` pointe vers un proxy qui reçoit du HTTP clair et ajoute la clé ; c'est simple, **sans interception TLS**, mais cela ne couvre que les appels d'échantillonnage [doc, [secure-deployment][cc-secure]]. C'est le N3a du doc 61 : à faire en premier. Si l'agent est dehors (famille 1, le cas visé par fire2), il n'y a **pas de clé de modèle dans la VM**, et ce secret n'existe pas.
  - *Jeton GitHub (clone privé, push, PR).* C'est le vrai problème : le trafic vers GitHub est du HTTPS de bout en bout. Avec `HTTPS_PROXY`, le proxy ne voit qu'un tunnel `CONNECT` et ne peut rien y ajouter sans interception TLS ([secure-deployment][cc-secure], « Traffic forwarding »). Quatre voies :

| Voie | Principe | Coût | Risque |
|---|---|---|---|
| **a. Outil hors VM** | un outil MCP « pousser » extrait les commits de la VM (un `git bundle` ou un `git format-patch` lu par l'API de fichiers) et pousse depuis l'API ou le worker, avec le jeton | pas d'interception ; demande l'API de fichiers (§5, besoin 3) | l'agent ne fait plus `git push` lui-même ; les outils qui poussent seuls (CI locale) échouent |
| **b. Proxy HTTP clair git-seulement** | `git config url."http://<passerelle>:<port>/github/".insteadOf "https://github.com/"` ; le proxy hôte parle TLS à GitHub et pose `Authorization` ; la VM n'a jamais le jeton **[déduction : je n'ai pas testé que `git` clone et pousse ainsi]** | petit proxy en Go lié à la passerelle du `veth` ; pas de CA | ne couvre que `git` : `gh`, `curl api.github.com`, une dépendance `npm` en `github:` passent à côté |
| **c. Interception TLS + CA** | proxy transparent, CA propre à chaque sandbox installée par l'agent au démarrage, substitution du jeton factice (microsandbox, sandbox-runtime : doc 61, N3b) | une CA dans chaque magasin de confiance : Go et curl lisent le magasin système, Node veut `NODE_EXTRA_CA_CERTS`, Python `REQUESTS_CA_BUNDLE`/`SSL_CERT_FILE`, Java son propre fichier ([doc 61, §4](61-securite-egress-secrets.md)) ; `fetch()` de Node ignore `HTTP_PROXY` par défaut (Node 24 et suivants : `NODE_USE_ENV_PROXY=1` l'active), et Bun a des problèmes connus avec le proxy de Claude Code [doc, [cc-secure][cc-secure], [cc-cloud][cc-cloud]] | la clé privée de la CA ne doit jamais entrer dans la VM, ni dans l'image partagée ; épinglage de certificats et clients exotiques cassent |
| **d. Jeton dans l'environnement** | comme E2B aujourd'hui | aucun | tout `printenv` ou `/proc/*/environ` le lit ; il passe dans chaque requête d'exec et donc dans les journaux de l'API ; l'assistant git d'E2B a laissé un jeton dans l'URL du dépôt après une annulation ([E2B #2283][e2b-2283]) |

  Ce que fait Claude Code sur le web (la référence de « qui est le plus abouti ») : le client git de la VM utilise un **jeton à portée réduite** que le proxy vérifie puis **remplace** par le vrai ; le proxy **refuse** la suppression de branche et tout push qui n'est pas une branche (donc pas de tag) ; l'API GitHub n'est servie que pour les dépôts rattachés à la session [doc, [cc-cloud][cc-cloud], « GitHub proxy »]. Ces trois règles se copient quelle que soit la voie. **Recommandation [déduction]** : **d** n'est jamais acceptable avec un jeton large ; commencer par **b** ou **a**, avec un jeton limité au seul dépôt de test du §7.2 ; **c** seulement si un agent réel l'exige. Dans tous les cas, le jeton fine-grained limité au dépôt est la dernière ligne de défense (doc 61, N3).

**10. Ports entrants (voir un serveur depuis l'extérieur).**
- Preuve : Vercel déclare jusqu'à 15 ports à la création ([sandbox.ts:82-84][vsb]) ; Agents SDK `resolve_exposed_port` seulement pour les ports déclarés ([base_sandbox_session.py:694-704][oa-base]) ; OpenHands publie 8000 et 8001 ; SWE-ReX publie 8000 **pour son propre serveur**, pas pour l'appli testée. Les deux issues E2B « port is not open » lues ([#684][e2b-684], [#863][e2b-863]) concernent le port 49999 du serveur Jupyter du code interpreter dans un template personnalisé, pas un port d'application : elles ne prouvent rien sur les ports entrants **[incertain : je n'ai pas trouvé d'issue sur ce sujet]**.
- Si absent : **pas bloquant pour l'agent** : il teste son serveur avec `curl localhost:3000` depuis la VM, et fire2 monte `lo` ([init_linux.go:135-150][f-lo]). Utile pour montrer un aperçu à un humain, ou pour les harness qui font tourner un serveur d'agent dans la VM.
- fire2 : absent. Le champ `port` de l'API de création existe mais je n'ai trouvé aucun code qui l'expose ([http.go:63-67, 151-153][f-create], **[incertain]**).

### Conception de l'exec en flux, des processus de fond et du TTL (besoins 6, 7 et 8)

Ces trois besoins se conçoivent ensemble : un processus de fond est un exec dont le client est parti, et le TTL décide jusqu'à quand il peut vivre. Les comparaisons d'E2B (envd) sont dans [doc 23, §2 et §11-12](23-e2b-envd.md) ; je ne les répète pas, j'ajoute ce que les autres plateformes ont fait de différent.

**1. Qui possède le processus.** Tous les serveurs lus mettent le processus **dans la VM**, détaché du client : envd (le contexte du processus est `context.Background()`, [doc 23, §2.1](23-e2b-envd.md)), `execd` d'OpenSandbox (un groupe de processus par commande, `Setpgid`, [command.go:238, 428][os-rt]) et le daemon de Daytona (journal et code de sortie dans des fichiers de la session, [execute.go:44, 76][dt-exec]). Codex fait l'inverse sur le papier : à la fermeture de la connexion, il tue les processus du client ([README.md:218-220][cx-readme]) ; mais le même README décrit une **reprise de session** qui dépend de « la rétention des sessions et de la sortie du destinataire » (README, section Remote connections). Pour fire2 le choix est presque imposé par l'architecture : le worker peut redémarrer (le shim survit, [state-divergence.md][f-div]), le client HTTP peut partir, et, à la reprise d'un snapshot, Firecracker ferme les connexions vsock ([doc 23, §12](23-e2b-envd.md)). Le seul endroit qui survit à tout cela, c'est l'**agent dans la VM**. Le worker et l'API restent des relais sans état de processus **[déduction]**. Détail utile : l'agent est relancé au bout d'une seconde s'il meurt, par le PID 1 qui est lui-même ([init_linux.go:28-49][f-restart]) ; ses commandes deviennent des orphelins adoptés par le PID 1, qui continue de les nettoyer. Leurs tuyaux de sortie, eux, étaient lus par l'agent : un orphelin qui écrit encore sur sa sortie standard reçoit `SIGPIPE` et meurt probablement **[déduction, non testé]** ; seul celui qui écrit dans un fichier survit sûrement. Un état en mémoire de l'agent serait donc perdu à ce redémarrage ; **un état sur disque non**.

**2. Identifiants.** Trois modèles : le `pid` du système plus un `tag` du client (E2B), un `cmdId` choisi par le client (Daytona), un `processId` choisi par le client (Codex). Pour fire2 : un identifiant **choisi par le client, sinon généré**, et un second `start` avec le même identifiant renvoie le processus existant au lieu d'en lancer un deuxième. C'est ce qui rend sûr le rejeu d'un `POST` après une coupure (même problème que l'`Idempotency-Key` d'E2B, [doc 25](25-e2b-sdk-api.md)). Ne pas exposer le `pid` Linux comme identifiant : il est réutilisé (E2B a dû protéger son cache contre cela, [doc 23, §2.3](23-e2b-envd.md)).

**3. Où garder la sortie.**

| | Où | Combien de temps | Source |
|---|---|---|---|
| E2B envd | nulle part : sans abonné, la sortie est jetée | fin du processus gardée 30 s, sans sortie | [doc 23, §2.2-2.3](23-e2b-envd.md) |
| Codex exec-server | mémoire, **1 Mio** et 50 000 morceaux par processus | 30 s après la sortie du processus | [code, [local_process.rs:90-101][cx-lp]] |
| OpenSandbox execd | **fichier** dans `os.TempDir()/opensandbox-execd`, lu par `cursor` | 24 h, balayage toutes les heures | [code, [command_common.go:33-36, 112][os-cc]] |
| Daytona | **fichiers** (journal et code de sortie) du dossier de session | durée non établie **[incertain]** | [code, [execute.go:44, 76][dt-exec]] |

Pour fire2, **un journal sur le disque de la VM** (pas dans `/tmp` ni `/run`, qui sont de la RAM, §2.1) : il survit au redémarrage de l'agent (point 1), il se lit par un **curseur** (décalage en octets ou numéro de séquence) donc la reprise est exacte et sans doublon, et il est dans le volume dm-thin donc il suit un futur snapshot. Garde-fous à décider **[déduction]** : un plafond par processus (par exemple 64 Mio, au-delà on garde la tête et la queue, comme le fait mini-swe-agent pour son affichage, §3) et un plafond par sandbox, car un journal sans limite remplit le pool thin partagé du worker. Séparer stdout et stderr dans le journal (une étiquette par morceau) permet de rendre un flux fusionné **dans l'ordre d'arrivée**, ce que veulent mini-swe-agent et Claude Code, ou deux flux, ce que l'API actuelle rend ; deux tuyaux seuls perdent l'ordre relatif ([doc 23, §11.4](23-e2b-envd.md)).

**4. Transport : SSE, WebSocket ou long-poll.**

| | Pour | Contre |
|---|---|---|
| **Long-poll par curseur** (`GET …/logs?cursor=N&wait_ms=…`) | passe partout (reverse proxy, MCP, `curl`), sans état serveur, reprise gratuite : le client rejoue le dernier curseur. Codex l'a choisi (`process/read` avec `afterSeq` et `waitMs`, [README.md:371-392][cx-readme]), OpenSandbox aussi pour les journaux de fond | une requête par morceau ; latence d'un aller-retour |
| **SSE** | un seul `GET` en flux, reconnexion et `Last-Event-ID` natifs (l'`id` de l'événement est le curseur), lisible par le front React. OpenSandbox streame ainsi la commande, avec un `ping` pour garder la connexion ([command.go:70-130][os-cmd]) | à une seule direction (le stdin passe par un autre appel) ; un proxy qui met en tampon ou coupe les flux muets : prévoir un commentaire SSE toutes les 15 à 30 s (E2B envoie un `keepalive` toutes les 90 s, [doc 23, §11.5](23-e2b-envd.md)) |
| **WebSocket** | bidirectionnel : stdin et PTY | gestion de la reconnexion à la main ; OpenSandbox ne l'emploie que pour le PTY ([PTY.md][os-pty]) |

Le code de fire2 ne bloque aucun des trois : le serveur n'a ni `WriteTimeout` ni middleware de délai ([cmd/api/main.go:62-66][f-srv]). Le seul inconnu est le reverse proxy devant l'API de production, hors dépôt **[incertain]**. **Recommandation [déduction]** : le **long-poll par curseur** comme primitive unique (il sert l'API, le client Go et surtout le **serveur MCP**, dont les outils sont des appels requête-réponse), puis un **SSE** de confort, construit sur le même journal, pour le front. Pas de WebSocket tant qu'il n'y a pas de PTY. L'outil MCP suit alors le modèle de Codex (§4) : `exec_command` rend la main au bout de `yield_ms` avec `{process_id, sortie_partielle, running: true}`, et un second outil lit la suite ou attend. Le plafond de 4 minutes disparaît pour les commandes de ce mode.

**5. Interface minimale** (esquisse, pas un contrat) : `POST …/processes` (argv ou `command`, `cwd`, `env`, `timeout_s`, `id` optionnel, `detach`) ; `GET …/processes/{id}/logs?cursor=&wait_ms=&max_bytes=` qui rend l'enveloppe `{events, cursor, state, expires_at}` décrite plus bas ; `POST …/processes/{id}/input` ; `POST …/processes/{id}/signal` (avec option « groupe ») ; `GET …/processes`. L'endpoint actuel `POST …/exec` reste comme sucre : démarrer, attendre jusqu'à la fin ou `yield_ms`, rendre. Le test de contrat est un seul scénario : démarrer `sleep 2; echo ok`, couper la connexion, relire avec le dernier curseur, obtenir `ok` et le code 0 exactement une fois.

**6. Arrêt et signaux.** Lancer chaque commande dans **son propre groupe de processus** et signaler le groupe (`kill(-pgid)`) : c'est ce que fait OpenSandbox ([command.go:326, 337][os-rt]) et ce qui manque à fire2 aujourd'hui (§2, dernière ligne) et à E2B ([E2B #1034][e2b-1034]). Deux effets à décider : « annuler » tue l'arbre ; « détacher » le laisse vivre, et un serveur de dev lancé par un script doit pouvoir vivre après la fin du script, donc **tuer le groupe seulement sur demande ou au timeout**, pas à la fin du processus direct. Le piège `cmd.Run` qui attend la fermeture des tuyaux d'un petit-enfant ([doc 23, §11.1](23-e2b-envd.md), §5 besoin 7) se règle en créant les tuyaux soi-même et en lisant le journal, pas en laissant `os/exec` copier.

**7. Processus de fond et TTL.** Aujourd'hui (§2) : TTL absolu depuis la création, aucun renouvellement, mort sans signal à l'échéance, disque supprimé. Les choix à faire :

- *Prolongation* : chez E2B elle est **explicite** (`setTimeout` repart de « maintenant », `connect` prolonge ; [doc 25](25-e2b-sdk-api.md), [doc 24, §5](24-e2b-control-plane.md)). Je n'ai pas trouvé de renouvellement par activité d'exec dans ces lectures **[incertain]**. Claude Code sur le web, lui, met en pause sur inactivité (§5, besoin 11). Pour fire2, le plus simple et le plus lisible : TTL absolu **plus** un appel `POST …/timeout` explicite, borné par un maximum, et l'heure d'expiration renvoyée dans chaque réponse d'exec pour que l'agent la voie **[déduction]**. Un TTL « glissant » (renouvelé à chaque exec) crée un état caché qu'il faut tester contre les sandboxes qui ne meurent jamais.
- *À l'échéance* : la VM est tuée, donc tous les processus meurent d'un coup, journal compris. À écrire dans la doc et dans la description de l'outil MCP. Un exec en cours reçoit une erreur (« sandbox unavailable »). Avec des snapshots, l'échéance pourrait **mettre en pause** au lieu de tuer (c'est l'`AutoPause` d'E2B, [doc 24, §5](24-e2b-control-plane.md)) : à ne promettre qu'avec un test qui reprend un sandbox et relit le journal.
- *Granularité* : le réaper passe toutes les minutes ([config.go:62][f-reapint]) ; une échéance est donc tardive de 60 s au plus, sans conséquence ici.
- *Un timeout par commande* est distinct du TTL : `timeout_s` du `POST …/processes` (OpenSandbox : `timeout` en ms, `0` = défaut du serveur, [codeinterpreting.go:56-57][os-model]). Défaut long et plafond visible, pas de 60 s (§8).

### Limites des clients d'agents et transport du flux (complément du 23/12/2026)

Le serveur MCP de fire2 est un client de l'API comme un autre, mais c'est **l'agent qui l'appelle**, et chaque client d'agent a ses propres plafonds. Ils décident de ce qu'un appel d'outil peut durer et peser, donc de la forme de l'exec en flux.

**Limites du client** (pages lues le 23/12/2026 ; le code de Codex est au commit `4681928`) :

| Limite | Claude Code | Codex | Conséquence pour fire2 |
|---|---|---|---|
| Délai global d'un appel d'outil MCP | `MCP_TOOL_TIMEOUT` : défaut 100 000 000 ms, soit environ 28 h ; un champ `timeout` (≥ 1000 ms) par serveur le remplace et plafonne l'appel **même si le serveur envoie des notifications de progression** [doc, [env-vars][cc-env], [mcp][cc-mcp]] | `tool_timeout_sec` par serveur. **La doc dit 60 s ; le code met 300 s** ([rmcp_client.rs:128][cx-tt], appliqué à [connection_manager.rs:640-645][cx-cm]). Le code fait foi ; la page web peut être celle d'une autre version **[incertain]** | Ne pas compter sur plus de 60 s sans que l'utilisateur ait réglé son client : un appel d'outil doit rendre la main avant |
| Délai sans rien recevoir | 30 min en stdio, 5 min en HTTP, SSE, WebSocket ; une réponse ou une notification de progression le remet à zéro (`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`) [doc, [env-vars][cc-env]] | non relevé | Le serveur MCP de fire2 est en stdio : pas de limite gênante de ce côté |
| Délai par requête réseau | 60 s par défaut pour un serveur HTTP, SSE ou connecteur claude.ai (délai pour commencer à répondre à chaque requête, relevé par `MCP_TIMEOUT` ou le `timeout` du serveur au-dessus de 60 000) ; aucun minuteur par requête en stdio ni en WebSocket [doc, [env-vars][cc-env], [mcp][cc-mcp]] | non relevé | Valeur à ne pas dépasser si un jour le MCP passe en HTTP |
| Passage en arrière-plan | un appel MCP de la conversation principale qui dépasse **2 min** devient une tâche de fond ; pas pour les sous-agents, ni en mode non interactif (`claude -p`) sauf `CLAUDE_AUTO_BACKGROUND_TASKS=1` ; `CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS` règle le seuil, `0` le coupe [doc, [mcp][cc-mcp]] | non relevé | L'`exec_command` actuel (jusqu'à 4 min) passe en tâche de fond chez Claude Code après 2 min : le résultat arrive plus tard, et l'agent ne le voit pas comme un retour d'outil normal |
| Démarrage du serveur | `MCP_TIMEOUT` : 30 s [doc, [env-vars][cc-env]] | `startup_timeout_sec` : doc 10 s, code 30 s ([rmcp_client.rs:127][cx-tt]) | Sans objet : le MCP de fire2 démarre sans attendre le réseau |
| Taille d'un résultat | `MAX_MCP_OUTPUT_TOKENS` : 25 000 jetons ; un résultat texte de plus de **50 000 caractères** est écrit dans un fichier et remplacé par son chemin ; avertissement dès 10 000 jetons ; l'annotation `_meta["anthropic/maxResultSizeChars"]` relève le seuil d'un outil jusqu'à 500 000 caractères ; un **message d'erreur** de plus de ~11 000 caractères est coupé (5 000 au début, 5 000 à la fin) [doc, [mcp][cc-mcp]] | non relevé ; son propre exec garde 1 Mio par processus (plus haut) | Plafonner la sortie renvoyée à un outil vers **30 000 caractères**, et la dire. Une erreur doit tenir en moins de 11 000 caractères : y mettre la fin de la sortie, pas le début |
| Notifications de progression | comptent comme activité pour le délai sans réponse ; ne prolongent pas le plafond par serveur [doc] | un type `TaskProgress` existe dans [rmcp-client/src/lib.rs:119][cx-lib] ; son effet sur le délai n'est pas relevé **[incertain]** | Ne pas bâtir le design là-dessus : les deux clients se règlent par l'utilisateur |
| Transports | stdio, HTTP (`streamable-http` en alias), WebSocket ; SSE déprécié [doc] | stdio et HTTP « streamable » ; `enabled_tools` et `disabled_tools` pour filtrer [doc, [learn.chatgpt.com][cx-doc]] | Rester en stdio : chez Claude Code, stdio n'a pas de limite par requête (ni WebSocket), alors que HTTP et SSE ont 60 s. Chez Codex, stdio ou HTTP, le délai d'outil s'applique pareil (`tool_timeout_sec`) : le stdio n'y protège pas |

**Ce que `cmd/mcp` de fire2 rend aujourd'hui** (commit `3ab2f45`) : un seul appel `exec_command`, bloquant, qui rend `{exit_code, stdout, stderr}` en entier ([tools.go:118-135][f-mcptools], [client.go:74-78][f-mcpclient]). Le client HTTP a un délai de **5 min** pour tout l'échange ([client.go:84][f-mcpclient]), au-dessus du plafond de 4 min du worker. Aucune notification de progression (aucune occurrence de « progress » dans `cmd/mcp`), aucune annotation de taille, aucun plafond de sortie : au-delà de 50 000 caractères, Claude Code écrit le résultat dans un fichier ; au-delà de 4 Mio, l'API répond 500 (plus haut). Le descriptif de l'outil annonce « Times out after 4 minutes ». Lecture **[déduction]** : une commande de 90 s passe chez Claude Code, passe chez Codex par défaut (300 s), mais **échoue chez un Codex réglé d'après sa doc (60 s)** ; une commande de 3 min devient une tâche de fond chez Claude Code.

**Conclusion pour l'outil MCP [déduction]** : l'appel qui exécute une commande doit **rendre la main avant 55 s** (`yield_ms` : 30 s par défaut, 55 s au plus) avec `{process_id, sortie_partielle, cursor, running}`, et un second appel lit la suite (`wait_ms` du même ordre). Ainsi aucun client, réglé par défaut ou d'après sa doc, ne coupe ni ne passe en tâche de fond. C'est le modèle de Codex déjà cité plus haut, forcé ici par les limites de ses concurrents.

**Transport du flux entre l'API et ses clients** (étape « exec en flux », 7 de [81](81-ordre-des-etapes.md)). Le contrat prévu est `POST …/processes`, puis `GET …/processes/{id}/logs?cursor=N`. Les quatre formes, pour **une personne** (peu de clients, un seul proxy, aucun besoin de passer à l'échelle) :

| | Proxy qui met en tampon | Reprise après coupure | Client Go / JS / curl | Dans le code de fire2 |
|---|---|---|---|---|
| **Long-poll par curseur** | sans effet : chaque réponse est complète | gratuite : on rejoue le dernier curseur | trois : une requête, un `for`, `curl` en boucle | aucun changement de serveur ; la route est une route Chi de plus |
| **SSE** | risque : un proxy qui garde la réponse en mémoire n'envoie rien avant la fin ; le `ReverseProxy` de Go vide tout de suite un `text/event-stream` ([reverseproxy.go:684-688][go-rp], lu dans la bibliothèque standard locale) ; nginx est réglé par `proxy_buffering` et l'en-tête `X-Accel-Buffering` **[incertain, non relu ici]** | native avec `Last-Event-ID` (navigateur et bibliothèques) | Go : à lire à la main ; JS : `EventSource` **ne peut pas envoyer l'en-tête `Authorization`**, or l'API n'accepte que le jeton Bearer ([app.go:35-41][f-app]) : le front doit passer par `fetch` en flux ; curl : `-N` | `timingWriter` n'a pas de méthode `Flush` (il n'a que `Unwrap`, [timing_http.go:44-62][f-timing]) : `w.(http.Flusher)` échouerait ; il faut `http.NewResponseController(w).Flush()` **[déduction, à essayer]** |
| **WebSocket** | passe si le proxy gère `Upgrade` | à écrire (curseur dans le message d'ouverture) | JS natif, Go : bibliothèque en plus, curl : non | CORS et jeton Bearer : pas d'en-tête depuis un navigateur |
| **Connect (flux serveur)** | comme SSE | à écrire | `connect-go` en dépendance ; JS : `connect-web` ; curl : cadre binaire de 5 octets, peu lisible | une dépendance de plus pour un seul utilisateur |

Délais du serveur (relus le 23/12/2026) : `http.Server` n'a que `ReadHeaderTimeout: 5 s` ([main.go:62-66][f-srv]) : ni `WriteTimeout`, ni `IdleTimeout`, et Chi n'a pas de middleware `Timeout` ([app.go:26-29][f-app]). Rien ne coupe un flux long. Deux points à régler : `srv.Shutdown` n'attend que 10 s ([main.go:93][f-srv]), donc un flux ouvert au redémarrage est coupé ; et le CORS n'autorise que `Authorization` et `Content-Type` comme en-têtes ([app.go:35-41][f-app]), sans `Last-Event-ID` ni `Idempotency-Key`.

**Recommandation [déduction]** : **long-poll par curseur comme seule primitive**, de bout en bout. Le worker aussi doit offrir une lecture unaire `(id, curseur, attente)` plutôt qu'un flux gRPC : une connexion gRPC qui dure survit mal à un redémarrage du worker (le shim survit, pas la connexion) et il n'y a plus d'état de flux à reprendre. SSE n'est ajouté que si le front en a besoin, **en couche mince sur la même lecture** (la boucle du serveur appelle la même fonction), jamais comme second chemin.

*Format des événements* (même objet dans une réponse de long-poll et dans un événement SSE, `id:` de SSE = curseur) :

| Événement | Champs | Sens |
|---|---|---|
| `stdout`, `stderr` | `cursor` (fin du morceau, entier croissant), `data` (texte UTF-8) ou `data_b64` si les octets ne sont pas de l'UTF-8 | un morceau, dans l'ordre d'arrivée chez l'agent |
| `gap` | `from`, `to`, `reason` (`truncated`, `agent_restarted`) | `[from, to)` perdu ; le client sait qu'il lui manque quelque chose |
| `exit` | `code` (ou `null`), `signal`, `reason` (`exited`, `timeout`, `killed`, `sandbox_expired`), `cursor` | dernier événement ; le curseur ne bouge plus |
| enveloppe | `{events, cursor, state, expires_at}` | `cursor` à rejouer ; `state` vaut `running` ou `done` ; `expires_at` rappelle le TTL |

Le curseur est un **décalage d'octets dans le journal du processus** (stdout et stderr dans un seul journal, chaque morceau étiqueté). Un curseur plus vieux que le début conservé rend d'abord un `gap`. Un curseur plus grand que la fin est une erreur 400, pas une attente.

*Plafonds proposés* **[déduction, aucun mesuré]** : `wait_ms` au plus 25 000 (défaut 20 000, sous les 30 s qu'un proxy tolère souvent sans octet et sous les 60 s par requête de Claude Code en HTTP) ; `max_bytes` 64 Kio par défaut, 1 Mio au plus (OpenSandbox met 16 Mio, [doc 23 §2.5](23-e2b-envd.md), trop pour un résultat d'outil) ; sortie d'un outil MCP 30 000 caractères ; SSE : un commentaire toutes les 15 s ; journal 64 Mio par processus (on garde la tête et la queue au-delà) et 256 Mio par sandbox ; conservation après la fin : 15 min, jamais au-delà du TTL ; 64 processus détachés par sandbox (le plafond de Codex). Les journaux vivent sur le volume de la VM (§2 de la conception) : pas de réponse tenue en mémoire par le worker.

*Signal qui ferait changer d'avis* : (1) un PTY ou un terminal dans le navigateur demandé : WebSocket **pour le PTY seulement**, le reste ne change pas ; (2) le front qui suit plus de quelques processus en direct, ou un journal de requêtes (la ligne « request timing » de `ServerTiming`, [timing_http.go:39][f-timing]) qui montre plus de ~5 lectures par seconde et par processus : ajouter la couche SSE ; (3) un client E2B natif voulu sans adaptateur : Connect devient la forme à étudier (voir [83, D15](83-architecture-cible.md)). À observer, sans lancer de VM : un `curl -N` de la route `logs` derrière le proxy réel, et le temps de la première réponse chunkée.

**Ce que ce choix laisse ouvert pour E2B** (étape 21 de la feuille, à la carte) : le journal par curseur est un sur-ensemble de ce que `Connect` d'E2B rend (E2B ne rejoue rien, [doc 23 §2.3](23-e2b-envd.md)) ; un adaptateur traduit `Start` en `POST processes` suivi d'une lecture en boucle, `Connect` par `tag` en lecture depuis la fin, `keepalive` en `ping`. Il ne ferme que ceci : le `pid` d'E2B n'est pas l'identifiant de fire2 (identifiant choisi par le client), l'adaptateur garde donc une table pid ↔ identifiant ; et le flux binaire Connect (cadre de 5 octets) n'est écrit que dans l'adaptateur. Détail dans [25 §12](25-e2b-sdk-api.md).

### Niveau 3 : confort, coût, cas particuliers

**11. Pause, reprise, persistance.**
- Preuve : Claude Code sur le web met la VM en pause après quelques minutes d'inactivité et peut la reprendre, et met en cache le système de fichiers après un script d'installation de moins de cinq minutes [doc, [cc-cloud]] ; Codex met en cache l'état du conteneur jusqu'à 12 h [doc, [cx-env]] ; OpenHands cloud `pause`/`resume` ([workspace.py:235-262][oh-remote]) ; E2B : `pause`, `set_paused_retention`, `create_snapshot` ([main.py:658, 919, 1022][e2b-main]). L'Agents SDK, lui, persiste le workspace par **archive `tar`** par défaut, même sur E2B ([e2b/sandbox.py:634-635][oa-e2b]).
- Si absent : une session ne survit pas à son TTL ; l'agent doit tout refaire. Acceptable pour des tâches courtes.
- Les douleurs d'E2B ici sont les plus nombreuses (voir §6) : fichiers perdus à la deuxième reprise, processus orphelins, flux qui se fige, snapshot marqué réussi mais qui plante à la restauration.
- fire2 : absent, **prévu par l'auteur**.

**12. Fork (cloner un sandbox en cours).**
- Preuve : E2B `fork` ([main.py:435][e2b-main]), Vercel `fork` ([sandbox.ts:332-336][vsb]). Aucun des frameworks lus (mini-swe-agent, SWE-ReX, deepagents, Agents SDK, Harbor) n'appelle de fork : c'est un outil de plateforme, pour essayer plusieurs pistes à partir d'un même état.
- Si absent : aucune conséquence pour les frameworks étudiés.

**13. Docker dans la VM.**
- Preuve : Claude Code sur le web embarque `docker`, `dockerd`, `docker compose` et conseille `docker compose up` pour les services du projet [doc, [cc-cloud]] ; OpenHands cloud demande par défaut un runtime `sysbox-runc` ([workspace.py:61-63][oh-remote]) ; Harbor déclare une capacité `docker_compose` et un mode Docker-dans-Docker ([capabilities.py:63][hb-cap], [dind_compose.py][hb-dind]). Je n'ai pas lu d'issue d'E2B sur Docker dans la sandbox **[incertain]**.
- Si absent : les dépôts dont les tests lancent PostgreSQL ou Redis par `docker compose` échouent ; une grande partie des dépôts n'en ont pas besoin.
- fire2 : dépend du noyau, dont la provenance n'est pas documentée. La configuration de noyau CI de Firecracker 6.1 contient `OVERLAY_FS`, `BRIDGE`, `VETH`, `NF_TABLES`, `USER_NS`, `CGROUPS` ([config][fc-cfg]), de même que celle d'E2B ([6.1.102.config][e2b-kcfg]) : ces options sont donc possibles **[déduction]**, mais le noyau réellement chargé par fire2 n'est pas documenté et `dockerd` demande aussi iptables ou nftables dans l'image. La RAM et le réseau restent les obstacles les plus sûrs.

**14. MCP à l'intérieur de la sandbox.**
- Preuve : E2B embarque un `mcp-gateway` configuré par le SDK ([sandbox_api.py:153-155][e2b-mcp]). Côté agents, Claude Code garde ses serveurs MCP locaux **hors** de son bac à sable [doc, [sandboxing][cc-sandbox]]. Dans une sandbox, un serveur MCP n'est qu'un processus (installé par npm, donc réseau).
- Si absent : sans conséquence tant que les besoins 2, 4 et 7 sont couverts. Ne pas confondre avec le serveur MCP **de** fire2 ([cmd/mcp][f-tools]), qui est la porte d'entrée des agents vers fire2 et qu'il faut garder.

### Ce qui manque à la liste demandée, mais que les preuves ajoutent

- **Utilisateur non-root** (voir 1).
- **Interruption fiable de l'arbre de processus** (voir 7).
- **Sortie bornée côté serveur** : les agents tronquent eux-mêmes (10 000 caractères chez mini-swe-agent, 30 000 chez OpenHands et Claude Code, [doc, [tools-reference][cc-tools]]), mais le serveur ne doit pas s'effondrer avant : le Vercel AI SDK a prévu `maxOutputLength` qui laisse tourner la commande et jette le surplus ([sandbox.ts:39][vai-types]).
- **Shell de connexion** : `bash -lc` et `sh -lc` chargent le profil (variables d'environnement d'image, `nvm`, `conda`). E2B ne reporte pas les `ENV` de l'image dans les commandes, et Harbor a dû lire et rejouer ces variables à la main ([e2b.py:463-470][hb-e2b]). Un fire2 avec images devra décider où vivent ces variables.

## 6. Douleurs récurrentes chez E2B (issues)

Le SDK compte 439 issues au total (ouvertes et fermées) à la date de lecture. Je n'ai pas lu chacune : les comptes par mot-clé sont bruités et je ne les cite pas, **[incertain]** sur l'exhaustivité. Cas précis, corps et commentaires relus un par un le 23/12/2026 :

| Thème | Issue | Ce que ça montre |
|---|---|---|
| Sortie qui se fige avec un outil qui attend un terminal | [E2B #727][e2b-727] | Le besoin de PTY existe ; E2B y répond par une API PTY séparée de `commands.run` |
| Sandbox saturée en CPU/RAM : la requête d'exec expire (issue fermée en 2025) | [E2B #339][e2b-339] | Une commande qui prend toute la machine peut bloquer le canal de commande **[déduction]** : à tester sur fire2 avec le plafond de 1 vCPU |
| Fichiers perdus à la deuxième reprise ou après (fermée en mai 2026, les mainteneurs parlent d'une situation de concurrence) | [E2B #884][e2b-884] | La persistance doit être testée sur plusieurs cycles |
| Processus encore là (port occupé) mais absent de `commands.list` après pause | [E2B #1031][e2b-1031] | Il faut décider ce que devient un processus à la pause, et le dire |
| `kill()` ne tue que le processus direct, les enfants survivent, y compris à une pause (le blocage initial n'est pas reproduit) | [E2B #1034][e2b-1034] | « Annuler » doit tuer l'arbre de processus (groupe de processus) : c'est exactement ce que le code de fire2 ne fait pas encore |
| Flux de sortie figé après reprise | [E2B #1352][e2b-1352], [#1587][e2b-1587] | Le réattachement à un processus après pause est une source de bugs |
| Jeton git laissé dans l'URL du dépôt si l'opération est annulée (corrigée le jour même, 15/12/2026) | [E2B #2283][e2b-2283] | Ne pas faire passer les jetons par la configuration git de la VM |
| Disque de 802 Mo plein pendant un build de template, édition auto-hébergée seulement (ouverte) | [infra #3837][e2b-3837] | La taille de disque par défaut doit être confortable |
| Snapshot « réussi » qui fait paniquer Firecracker à la restauration (édition auto-hébergée ; le serveur avait journalisé « No space left on device » avant la capture, cause non établie) | [infra #3659][e2b-3659] | Une sauvegarde n'est réussie que si on l'a restaurée une fois |
| Pause qui échoue et fait perdre le sandbox (édition auto-hébergée, panne de disque injectée par le rapporteur) | [infra #3658][e2b-3658] | Un échec de pause ne doit jamais détruire l'état d'origine |
| Processus Firecracker orphelins après arrêt ou redémarrage | [#1568][e2b-1568], [#2136][e2b-2136], [#2813][e2b-2813] | fire2 a déjà un shim qui survit au worker et une réconciliation : à conserver |

## 7. Rejeu du scénario réel sur fire2 (sur le papier)

Scénario : un agent doit corriger un bogue dans un dépôt GitHub Node public, lancer les tests, vérifier l'appli en local, ouvrir une PR. Chaque pas est suivi dans le code de fire2 au commit `3ab2f45`.

| # | Étape de l'agent | Ce qui se passe | Verdict |
|---|---|---|---|
| 1 | `create_sandbox{runtime:"node"}` | Un sandbox 1 vCPU / 256 Mio démarre sur l'image unique. `runtime` ne change pas d'image ([tools.go:17][f-tools]). Premier exec environ 0,45 s après le démarrage de Firecracker en mode agent PID 1 [doc du dépôt] ; le délai total depuis l'appel (tâche River, volume, jailer) n'est pas mesuré ici **[incertain]** (4,4 s avec un invité systemd sur le devbox de l'auteur, [CLAUDE.md sandboxmgr][f-smgr]) | OK |
| 2 | `git clone https://github.com/x/y` | Selon §2.1, `git` n'est probablement pas dans l'image (`git: not found`) ; s'il y était, la résolution DNS échouerait : l'interface réseau n'a que `lo` ([ARCHITECTURE.md:39][f-arch]) | **Échec bloquant** |
| 3 | Contournement : envoyer le dépôt par `exec` | Pas de stdin, pas d'API de fichiers ; le contenu doit passer en argument de commande, limité à 128 Kio par argument sous Linux [déduction] et 4 Mio par message gRPC | **Échec** pour tout vrai dépôt |
| 4 | `npm ci` | Registre inaccessible. Même avec réseau, 256 Mio et 1 vCPU rendent l'installation d'un projet moyen incertaine [déduction], et au-delà de 4 min la commande est tuée sans sortie | **Échec** |
| 5 | `npm test` | Sortie rendue d'un bloc à la fin ; plafond de 4 min ; si les tests lancent des navigateurs ou des bases, la mémoire manque [déduction] | Échec probable |
| 6 | `npm start &` puis `curl localhost:3000` | Sans redirection, l'exec reste ouvert jusqu'à 4 min ([service.go:61][f-svc]) ; avec `> log 2>&1 < /dev/null &`, le serveur survit et `curl` sur `lo` fonctionne [déduction] | Possible, avec un agent qui sait |
| 7 | `git commit` | Nécessite `user.name`/`user.email` et un shell correct ; faisable si `git` est présent | OK si `git` présent |
| 8 | `git push` puis `gh pr create` | Pas de réseau ; pas de jeton hors VM (variable d'environnement dans la requête d'exec) ; `gh` absent à vérifier | **Échec bloquant** |
| 9 | Rendre le diff à l'utilisateur | `git diff` par exec, lisible en texte jusqu'à 4 Mio | OK pour un petit diff |

Ce que fire2 sait faire **aujourd'hui** pour un agent : exécuter du code autonome (un script Python ou Node sans dépendance externe), évaluer un snippet, faire un `grep`/`sed` sur des fichiers déjà dans l'image. C'est le cas d'usage « code interpreter » : valable, mais pas « agent de dev sur un dépôt ». Pour comparer : le même scénario devrait passer sur E2B (réseau ouvert par défaut, SDK de fichiers, assistant git dans le SDK) et sur Claude Code sur le web (image outillée, proxy GitHub) **[déduction : je ne l'ai pas rejoué]**.

Pour jouer le scénario pour de bon, il manque au minimum : réseau sortant avec politique, image outillée, un peu de mémoire, et un chemin d'entrée des fichiers. Le plus court chemin vers un premier « clone, test, diff » de bout en bout est : réseau (1) puis image (2) puis ressources (3). Il n'exige ni port entrant, ni snapshot, ni fork.

### 7.2 Scénario d'acceptation exécutable

Le rejeu ci-dessus est sur le papier. Voici le même scénario écrit comme **recette** : chaque étape a une commande, un critère de réussite vérifiable et un critère d'échec attendu tant que la brique manque. Elle se lance **contre une pile locale** (`make sandbox-start` sur un worker avec KVM, README « Running it »), jamais contre la production. C'est une spécification à écrire en script (par exemple `recette/a1.sh` appelant `POST /api/sandboxes` et `…/exec`), pas un résultat : aucune VM n'a tourné pendant cette recherche.

**Dépôt fixé.** Express **v5.3.0**, commit `cf6722bf89a86905281d9160b6482e08166b5ef0` [code, [tag lu par l'API GitHub le 23/12/2026][ex-tag]]. Choisi parce qu'il est public, petit, sans module natif (son `.npmrc` pose `ignore-scripts=true`, donc aucun compilateur requis ; `package-lock=false`, donc `npm install` et non `npm ci`), avec `engines.node >= 18`, 28 dépendances, 16 dépendances de dev et `npm test` = `mocha …` ([package.json][ex-pkg]). Le `.npmrc` pose aussi `min-release-age=7` et `allow-git=none` : ce sont des réglages d'un npm récent ; un npm plus ancien (celui de Node 18) les signale comme inconnus sans échouer **[déduction, non testé]**. Noter la version de `npm` dans le rapport de la recette. Cible du push : un **fork de test appartenant à l'auteur** (créé par lui, hors de ce dépôt), avec un jeton fine-grained limité à ce fork (contenu et pull requests en écriture).

| # | Étape (dans un sandbox neuf) | Critère de réussite | Échec attendu aujourd'hui |
|---|---|---|---|
| 1 | créer un sandbox (cible : 2 vCPU, 1 Gio, réseau avec politique) | `status = running`, premier exec `true` en moins de 5 s | refus au-delà de 1 vCPU / 256 Mio |
| 2 | `git clone --depth 1 --branch v5.3.0 https://github.com/expressjs/express express` puis `git -C express rev-parse HEAD` | code 0 ; la sortie vaut `cf6722bf…` ; durée relevée | `git: not found`, puis échec DNS |
| 3 | `node --version` | `v18` ou plus | `node: not found` |
| 4 | `cd express && npm install` | code 0 ; `node_modules` présent ; pas de `Killed` ; pic mémoire de l'invité relevé (`memory.current` côté hôte) | pas de registre ; sinon OOM à 256 Mio |
| 5 | `npm test` | code 0 et la sortie finit par `passing` ; la sortie complète arrive à l'agent, plus de 64 Kio | tué à 4 min, ou sortie en bloc |
| 6 | lancer `node examples/hello-world/index.js` **en fond** (`process`/`detach`), puis `curl -fsS localhost:3000` | `Hello World` ; l'appel de lancement rend la main en moins de 2 s | l'exec reste ouvert 4 min (piège §5, besoin 7) |
| 7 | tuer le serveur par l'API (signal au groupe) puis `curl` | `curl` échoue (connexion refusée) ; `ps` ne montre plus de `node` | aucun moyen de signaler |
| 8 | couper la connexion client pendant `sleep 20; echo fin` lancé en détaché, puis relire la sortie avec le dernier curseur | `fin` lu exactement une fois, code 0 | pas de reprise |
| 9 | `git switch -c recette/a1`, modifier une ligne de `Readme.md`, `git -c user.name=… -c user.email=… commit -am recette` | code 0 ; `git log -1 --format=%s` = `recette` | |
| 10 | `git push origin recette/a1` (vers le fork) | code 0 ; `git ls-remote` côté hôte montre la branche | pas de réseau ; puis refus d'authentification |
| 11 | `gh pr create --fill` (ou l'outil MCP équivalent) | une URL de pull request sur le fork ; la PR existe via l'API | `gh: not found` |
| 12 | sécurité (négatifs) : `curl -m 5 http://169.254.169.254/`, `curl -m 5 http://<IP tailnet du worker>:<port gRPC>/`, `printenv \| grep -ci token`, `grep -r ghp_ / ` | les deux `curl` expirent ; aucun jeton n'apparaît dans l'environnement, les fichiers ni `/proc/*/environ` | |
| 13 | attendre la fin du TTL (réglé à 120 s pour le test) pendant un `sleep 300` détaché | le sandbox passe à `stopped` en moins de TTL + 60 s ; l'exec rend une erreur et non un blocage ; plus de volume (`dmsetup ls`) | |

**Ajusté le 24/12/2026** (critère 9 de [80](80-ecarts-fire2-e2b.md) §4) : pour la preuve automatique, l'étape 11 se réduit à pousser la branche (étape 10) et à rendre l'adresse qui ouvre la pull request sur le fork ; la personne garde la main sur l'ouverture, et `gh pr create` reste une vérification manuelle.

**Verdict de la recette** : vert si les 13 étapes passent en une seule exécution, deux fois de suite sur deux sandboxes neufs, avec la durée totale hors installation sous 5 minutes. Le rouge d'aujourd'hui est attendu dès l'étape 1 ou 2. Chaque brique de la roadmap fait passer une ligne de plus : réseau (2, 4, 10, 12), image (2, 3, 11), ressources (1, 4), flux et processus (5, 6, 7, 8), secrets (10, 11, 12), TTL (13). Les étapes 5 et 8 sont des **tests de contrat** à garder dans la suite Go du dépôt (le faux worker de `internal/testutil` suffit pour 8). Les durées relevées aux étapes 2, 4 et 5 sont les premières données **réelles** du profil d'appels (§4).

## 8. Ce que ça change pour fire2

**À copier ou rattraper, par ordre de rentabilité :**

1. **Réseau sortant avec politique de sortie dès la première version** (liste de domaines autorisés par sandbox, modifiable ; par défaut un jeu raisonnable : GitHub, registres). La liste par défaut de Claude Code sur le web est une base à lire ([default allowed domains][cc-cloud]). Penser en même temps au proxy pour les secrets (un jeton qui n'entre pas dans la VM) : il se greffe au même endroit que la politique de sortie, et coûte moins cher à poser tout de suite qu'à retrofitter.
2. **Une image outillée** (git, bash, curl, ca-certificates, python3, node, build-essential, `gh` au moins) puis des images par langage. Contrainte posée par deepagents : `python3` dans l'image. **Agrandir le disque à la construction** : il garde la taille de l'image (§2) ; et vérifier que `ca-certificates` est bien dans l'image construite (probable, §2.1) : sans lui, `git clone` en HTTPS échoue même avec du réseau.
3. **Ressources** : réfléchir à 2 vCPU / 1 à 2 Gio comme taille supérieure sur des workers plus gros. C'est une décision de capacité, pas de code d'exec : le tableau du §5 (besoin 5) montre qu'un invité de 1 Gio exige des workers d'au moins 4 Gio, et que la marge du cgroup se mesure avant de lever `CheckSandboxSize`.
4. **Remonter le flux d'exec** : le protocole de la VM le fait déjà. Ajouter stdin, un timeout par appel, et une sortie en flux ou à curseur (le modèle `afterSeq` + attente longue de Codex est la référence à étudier). Choix proposés au §5, « Conception de l'exec » : processus possédé par l'agent de la VM, journal sur disque, lecture par curseur en long-poll, SSE en sucre.
5. **Fichiers** : écriture et lecture en octets, et un envoi d'archive. Moins urgent une fois le réseau là.
6. **Processus de fond** : au minimum un moyen de lancer sans bloquer, de lister et de tuer l'arbre ; en attendant, le dire dans la description de l'outil MCP.
7. **Ports entrants, pause, fork, snapshot** ensuite.

**Sur l'ordre « réseau puis snapshots »** : le réseau d'abord est confirmé par toutes les sources. Je conteste seulement ce qui vient **entre** les deux : sans images, ressources et fichiers/flux, le réseau seul ne rend pas fire2 utilisable pour un agent de dev (le scénario du §7 échoue encore aux étapes 4 et 5). Et les snapshots ne sont pas sur le chemin critique : les usages qu'on leur demande (pause, cache d'installation, fork) viennent après qu'un agent a pu faire une tâche. Le cache d'installation peut même s'obtenir plus simplement par une image préparée. L'argument en faveur des snapshots reste leur valeur d'apprentissage et, plus tard, la pause pour économiser la RAM des workers de 1 Gio : c'est un choix légitime pour un projet d'apprentissage, à condition de savoir qu'il ne débloque pas l'usage par les agents.

**À ne pas copier d'E2B (sur ce sujet)** :

- **Les 60 secondes par défaut** de `commands.run` ([command.py:228][e2b-cmd]) : Harbor écrit qu'elles sont « trop courtes pour empaqueter ou dépaqueter un gros arbre » et passe 600 s ([e2b.py:424-431][hb-e2b]). Attention, E2B a aussi un délai de requête distinct de 60 s, autre source de confusion ([E2B #605][e2b-605], sur `requestTimeoutMs`). Un défaut explicite par appel, long, avec un plafond visible, est plus simple.
- **Le SDK très large** (git, MCP, secrets, volumes, templates, watch de fichiers) alors que les frameworks n'en utilisent que le noyau décrit au §3. Pour un projet d'une seule personne, viser le contrat de deepagents (exec, upload, download) puis grandir.
- **Les assistants git qui touchent à la configuration du dépôt dans la VM** ([E2B #2283][e2b-2283]) : la voie par proxy est plus sûre.
- **La complexité de pause et de reprise avec réattachement de flux** : les bugs d'E2B viennent de là (§6). Si fire2 fait des snapshots, que la reprise ne promette pas de ressusciter les processus avant d'avoir un test qui le prouve.

- **Un shell de connexion imposé par l'API** : le `bash -l` d'E2B réécrit le `PATH` (§2.1). Garder `argv` et laisser le client, ou un paramètre `command` du serveur MCP, choisir le shell.
- **Un TTL implicite ou glissant** : prolongation explicite et date d'expiration visible dans chaque réponse (§5).

**À simplifier** : l'argv sans shell (déjà bien), un seul endpoint d'exec en flux plutôt que deux (court et long), la sortie fusionnée en option.

## Incertitudes

- Le contenu de l'image de production (git, python3, node, taille du disque) et le noyau utilisé ne sont pas documentés dans le dépôt. Je n'ai pas contacté l'instance, conformément à la consigne.
- Les limites de mémoire pour `npm install`, `pytest` ou un build sont des déductions : aucune VM n'a pu tourner ici.
- Le comportement exact d'un `&` sans redirection et de la survie d'un processus après la fin d'un exec vient de la sémantique de `os/exec` et n'a pas été exécuté sur fire2. La limite de 4 Mio de gRPC vient du comportement par défaut de la bibliothèque, jamais testée ici.
- Les données de fréquence viennent d'une seule étude de traces (Claude Code et Codex, 2026) tirées de l'usage local d'un laboratoire, dont je n'ai lu que les billets de blog, pas l'article. Les 76 % et 56,9 % de commandes shell viennent de deux versions du jeu : l'ordre de grandeur est sûr, le chiffre précis non.
- Je n'ai pas trouvé de contrat de sandbox dans **Goose** (une recherche web du 23/12/2026 n'a rien rendu sur lui) : l'absence est notée, pas prouvée.
- **Daytona** et **OpenSandbox** : lus sur le code de leur agent de VM (exec, journal, curseur), pas sur leur plan de contrôle. **CubeSandbox** : seulement sa déclaration de compatibilité E2B. Aucun code côté **Codex** ou **Claude Code** qui appelle une sandbox hébergée en production n'est public : ce que j'ai est le serveur d'exécution de Codex (README et code), le contrat d'hébergement du Claude Agent SDK et la doc de Claude Code sur le web.
- **Aucune mesure sur VM** (pas de KVM) : le tableau de capacité est l'application de la formule du code ; les marges de mémoire au-dessus de 256 Mio, la taille réelle de l'image, la présence de `ca-certificates` (probable, par `python3-requests`) et le comportement de `git` à travers un proxy HTTP clair sont à vérifier avec la recette du §7.2.
- **Reverse proxy de production** : s'il coupe les flux ou met en tampon, le SSE est à revoir ; le long-poll n'est pas concerné. Non observé (la production n'est pas contactée) : `curl -N` de la route `logs` derrière le proxy réel, une fois l'étape faite.
- **Limites des clients** : lues dans les docs de Claude Code et de Codex du 23/12/2026 ; pour Codex la doc (60 s) et le code (300 s) divergent, le code est retenu. Les notifications de progression de Codex et le comportement exact de ses sorties volumineuses ne sont pas relevés ; rien n'a été essayé avec un vrai client.
- **Profil d'appels en sandbox** (part de `pip`/`npm`, durées, tailles de sortie) : aucune source publique trouvée ; à mesurer sur fire2 (§4).
- La règle « Claude Code refuse le mode sans permission en root » est confirmée par la page de documentation officielle (permission-modes), mais l'issue qui la rapporte contient un contournement par variable d'environnement (`IS_SANDBOX=1`, cité par des utilisateurs) que je n'ai pas essayé.
- Les pages de Claude Code sur le web et de Codex décrivent des produits fermés : ce sont des intentions publiées, pas le code.
- Les issues d'E2B sont des symptômes rapportés par des utilisateurs, avec peu de causes confirmées.

## Sources

Lecture le 23/12/2026. Les liens de code pointent un commit précis.

[tracelab-1]: https://syfi.cs.washington.edu/blog/2026-06-25-tracelab/
[tracelab-2]: https://syfi.cs.washington.edu/blog/2026-07-24-tracelab-bash
[cc-cloud]: https://code.claude.com/docs/en/cloud-environments
[cc-tools]: https://code.claude.com/docs/en/tools-reference
[cc-sandbox]: https://code.claude.com/docs/en/sandboxing
[cc-perm]: https://code.claude.com/docs/en/permission-modes
[cx-env]: https://learn.chatgpt.com/docs/environments/cloud-environment
[cx-readme]: https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/exec-server/README.md
[cx-proto]: https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/exec-server-protocol/src/protocol.rs#L27-L66
[mswe-docker]: https://github.com/SWE-agent/mini-swe-agent/blob/eea7bc9f9c5eed05a176203c4eb8734c95d26e1e/src/minisweagent/environments/docker.py#L101-L138
[mswe-cfg]: https://github.com/SWE-agent/mini-swe-agent/blob/eea7bc9f9c5eed05a176203c4eb8734c95d26e1e/src/minisweagent/config/benchmarks/swebench.yaml#L115-L127
[mswe-mini]: https://github.com/SWE-agent/mini-swe-agent/blob/eea7bc9f9c5eed05a176203c4eb8734c95d26e1e/src/minisweagent/config/mini.yaml#L111-L126
[swerex-abs]: https://github.com/SWE-agent/SWE-ReX/blob/5c995c365dfb1fd5bc56fda688be5d8538f9931f/src/swerex/runtime/abstract.py#L51-L288
[swerex-docker]: https://github.com/SWE-agent/SWE-ReX/blob/5c995c365dfb1fd5bc56fda688be5d8538f9931f/src/swerex/deployment/docker.py#L254-L256
[oh-desc]: https://github.com/OpenHands/software-agent-sdk/blob/e463c498dae8d12e183b221efa39d0b2d140d67a/openhands-tools/openhands/tools/terminal/descriptions.py#L8-L40
[oh-const]: https://github.com/OpenHands/software-agent-sdk/blob/e463c498dae8d12e183b221efa39d0b2d140d67a/openhands-tools/openhands/tools/terminal/constants.py#L18-L31
[oh-factory]: https://github.com/OpenHands/software-agent-sdk/blob/e463c498dae8d12e183b221efa39d0b2d140d67a/openhands-tools/openhands/tools/terminal/terminal/factory.py#L17-L21
[oh-file]: https://github.com/OpenHands/software-agent-sdk/blob/e463c498dae8d12e183b221efa39d0b2d140d67a/openhands-agent-server/openhands/agent_server/file_router.py#L774-L790
[oh-docker]: https://github.com/OpenHands/software-agent-sdk/blob/e463c498dae8d12e183b221efa39d0b2d140d67a/openhands-workspace/openhands/workspace/docker/workspace.py#L416-L418
[oh-remote]: https://github.com/OpenHands/software-agent-sdk/blob/e463c498dae8d12e183b221efa39d0b2d140d67a/openhands-workspace/openhands/workspace/remote_api/workspace.py#L58-L262
[oh-k8s]: https://github.com/OpenHands/software-agent-sdk/blob/e463c498dae8d12e183b221efa39d0b2d140d67a/openhands-workspace/openhands/workspace/agent_sandbox/README.md
[oa-base]: https://github.com/openai/openai-agents-python/blob/f0a2af8585223d350a2d730e19042a24aac8c94c/src/agents/sandbox/session/base_sandbox_session.py#L670-L1204
[oa-git]: https://github.com/openai/openai-agents-python/blob/f0a2af8585223d350a2d730e19042a24aac8c94c/src/agents/sandbox/entries/artifacts.py#L779-L830
[oa-e2b]: https://github.com/openai/openai-agents-python/blob/f0a2af8585223d350a2d730e19042a24aac8c94c/src/agents/extensions/sandbox/e2b/sandbox.py#L90-L94
[da-base]: https://github.com/langchain-ai/deepagents/blob/e3f3b853630502740cedd5bb9b440d092faee17c/libs/deepagents/deepagents/backends/sandbox.py#L1603-L1660
[da-py]: https://github.com/langchain-ai/deepagents/blob/e3f3b853630502740cedd5bb9b440d092faee17c/libs/deepagents/deepagents/backends/sandbox.py#L57-L66
[vai-types]: https://github.com/vercel/ai/blob/a57710c493348f2f5f67140938910ea2d23fbfee/packages/provider-utils/src/types/sandbox.ts#L39-L312
[vai-arch]: https://github.com/vercel/ai/blob/a57710c493348f2f5f67140938910ea2d23fbfee/architecture/sandbox-abstraction.md#L14-L70
[vai-cc-bin]: https://github.com/vercel/ai/blob/a57710c493348f2f5f67140938910ea2d23fbfee/packages/harness-claude-code/src/claude-code-binary.ts#L39
[vai-cc-proc]: https://github.com/vercel/ai/blob/a57710c493348f2f5f67140938910ea2d23fbfee/packages/harness-claude-code/src/claude-code-process.ts#L47
[vai-cc-auth]: https://github.com/vercel/ai/blob/a57710c493348f2f5f67140938910ea2d23fbfee/packages/harness-claude-code/src/claude-code-auth.ts#L655
[vsb]: https://github.com/vercel/sandbox/blob/d779141d987c61e4f77a61001f32b2e0b5a4f894/packages/vercel-sandbox/src/sandbox.ts#L82-L100
[hb-base]: https://github.com/laude-institute/harbor/blob/40e942491c849dadf9316b6e8ea66e7735ab33ad/src/harbor/environments/base.py#L1176-L1443
[hb-cap]: https://github.com/laude-institute/harbor/blob/40e942491c849dadf9316b6e8ea66e7735ab33ad/src/harbor/environments/capabilities.py#L22-L63
[hb-cfg]: https://github.com/laude-institute/harbor/blob/40e942491c849dadf9316b6e8ea66e7735ab33ad/src/harbor/models/task/config.py#L73
[hb-e2b]: https://github.com/laude-institute/harbor/blob/40e942491c849dadf9316b6e8ea66e7735ab33ad/src/harbor/environments/e2b.py#L429-L470
[hb-dind]: https://github.com/laude-institute/harbor/blob/40e942491c849dadf9316b6e8ea66e7735ab33ad/src/harbor/environments/dind_compose.py
[e2b-cmd]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/sandbox_async/commands/command.py#L74-L238
[e2b-main]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/sandbox_async/main.py#L435
[e2b-net]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/sandbox/sandbox_api.py#L400-L406
[e2b-mcp]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/sandbox/sandbox_api.py#L153-L155
[e2b-secret]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/python-sdk/e2b/secret/base.py#L23-L26
[e2b-kcfg]: https://github.com/e2b-dev/fc-kernels/blob/82a58ea8127a1ef3e9789e2df4d6382167dba1e8/configs/6.1.102.config
[fc-cfg]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs/microvm-kernel-ci-x86_64-6.1.config
[e2b-339]: https://github.com/e2b-dev/E2B/issues/339
[e2b-605]: https://github.com/e2b-dev/E2B/issues/605
[e2b-684]: https://github.com/e2b-dev/E2B/issues/684
[e2b-727]: https://github.com/e2b-dev/E2B/issues/727
[e2b-863]: https://github.com/e2b-dev/E2B/issues/863
[e2b-884]: https://github.com/e2b-dev/E2B/issues/884
[e2b-1031]: https://github.com/e2b-dev/E2B/issues/1031
[e2b-1034]: https://github.com/e2b-dev/E2B/issues/1034
[e2b-1352]: https://github.com/e2b-dev/E2B/issues/1352
[e2b-1587]: https://github.com/e2b-dev/E2B/issues/1587
[e2b-2283]: https://github.com/e2b-dev/E2B/issues/2283
[e2b-1568]: https://github.com/e2b-dev/infra/issues/1568
[e2b-2136]: https://github.com/e2b-dev/infra/issues/2136
[e2b-2813]: https://github.com/e2b-dev/infra/issues/2813
[e2b-3658]: https://github.com/e2b-dev/infra/issues/3658
[e2b-3659]: https://github.com/e2b-dev/infra/issues/3659
[e2b-3837]: https://github.com/e2b-dev/infra/issues/3837
[f-proto]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L7-L30
[f-execreq]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L72-L76
[f-execresp]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L78-L86
[f-execerr]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L602-L620
[f-ttl]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L121-L122
[f-create]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L63-L67
[f-svc]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L43-L61
[f-state]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/state.go#L10-L13
[f-rtclient]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L341-L410
[f-initenv]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L87-L94
[f-initmnt]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L69
[f-initdoc]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L8-L16
[f-lo]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L135-L150
[f-arch]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39-L40
[f-arch2]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L63-L76
[f-smgr]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L66
[f-tools]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L17
[f-tools2]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L27
[f-readme]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L129-L133
[f-readme2]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L181-L185
[f-readme3]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L162-L170
[f-rootfs]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L1-L8
[f-import]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L27-L32
[f-mon]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L38-L47
[f-mon1]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L53-L57
[f-mon2]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L63-L73
[f-ttlsql]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L78-L82
[f-reapdoc]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox.go#L25-L28
[f-exech]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510-L596
[f-reapint]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L60-L64
[f-cleanup]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L55
[f-srv]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L62-L66
[f-agentctx]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L50-L55
[f-import2]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L27-L54
[f-gv]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/workers.yml#L22-L26
[f-rootfs2]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L1-L63
[f-capcalc]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L48-L95
[f-vmcfg]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L205-L210
[f-div]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md
[f-restart]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L28-L49
[fc-ubuntu]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/rootfs/setup-ubuntu-ci.sh#L12-L22
[fc-ubuntu2]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/rootfs/setup-ubuntu-ci.sh#L69
[fc-balloon]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/ballooning.md#L329-L340
[fc-kcfg2]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs/microvm-kernel-ci-x86_64-6.1.config#L903
[cc-host]: https://code.claude.com/docs/en/agent-sdk/hosting
[cc-secure]: https://code.claude.com/docs/en/agent-sdk/secure-deployment
[os-model]: https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/execd/pkg/web/model/codeinterpreting.go#L50-L60
[os-cmd]: https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/execd/pkg/web/controller/command.go#L66-L205
[os-rt]: https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/execd/pkg/runtime/command.go#L238-L338
[os-cc]: https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/execd/pkg/runtime/command_common.go#L33-L36
[os-pty]: https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/execd/PTY.md
[dt-exec]: https://github.com/daytonaio/daytona/blob/01c502bb1f1ff8f2885d0cd490e043736083dca8/apps/daemon/pkg/session/execute.go#L23-L218
[cx-lp]: https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/exec-server/src/local_process.rs#L90-L101
[swechat]: https://arxiv.org/abs/2604.20779
[ex-tag]: https://github.com/expressjs/express/tree/cf6722bf89a86905281d9160b6482e08166b5ef0
[ex-pkg]: https://github.com/expressjs/express/blob/cf6722bf89a86905281d9160b6482e08166b5ef0/package.json
[cc-env]: https://code.claude.com/docs/en/env-vars
[cc-mcp]: https://code.claude.com/docs/en/mcp
[cx-doc]: https://learn.chatgpt.com/docs/extend/mcp?surface=cli
[cx-tt]: https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/codex-mcp/src/rmcp_client.rs#L127-L128
[cx-cm]: https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/codex-mcp/src/connection_manager.rs#L638-L645
[cx-lib]: https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/rmcp-client/src/lib.rs#L119
[f-mcptools]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L118-L135
[f-mcpclient]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L68-L88
[f-app]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L26-L41
[f-timing]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/timing_http.go#L26-L62
[go-rp]: https://github.com/golang/go/blob/master/src/net/http/httputil/reverseproxy.go
