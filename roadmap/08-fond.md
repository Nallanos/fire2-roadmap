<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 8. Processus de fond et sortie par curseur

[Feuille de route](../ROADMAP.md#étape-8-processus-de-fond-et-sortie-par-curseur) · [avant : 7. Sortir sur Internet](07-sortie.md) · [après : 9. Une image de dev et des tailles](09-image.md)

Aujourd’hui un `exec` attend la fin de la commande, plafonnée à 4 minutes (`execTimeout`, `client.go:82`), garde toute sa sortie en mémoire et tue la commande quand le client part (`grpc_server.go:53`). Un serveur de dev ne peut donc pas vivre pendant que l’agent de dev travaille, et les fichiers (étape 10) comme la pause (étape 13) supposent un processus qui survit au client.

**À la fin** : fire2 lance un processus de fond dans une sandbox et rend son identifiant, laisse relire sa sortie par curseur après une coupure du client, la suit en direct par lectures longues et tue tout le groupe du processus, sans le plafond de 4 minutes.

**Si tu t’arrêtes ici** : Après 8.8, l’API lance, relit par curseur et tue un processus de fond avec curl ; les outils MCP viennent avec 8.13 et le client en ligne de commande avec 8.14.

| Tâche | Durée |
|---|---|
| [8.1 Écrire le contrat de l’agent en proto](#81-écrire-le-contrat-de-lagent-en-proto) | 1 h |
| [8.2 Lancer un processus de fond qui garde son code](#82-lancer-un-processus-de-fond-qui-garde-son-code) | 1 h 30 |
| [8.3 Tuer le groupe entier, sans survivant](#83-tuer-le-groupe-entier-sans-survivant) | 1 h 45 |
| [8.4 Journal borné, relu par curseur](#84-journal-borné-relu-par-curseur) | 1 h 45 |
| [8.5 Retrouver les processus après un redémarrage de l’agent](#85-retrouver-les-processus-après-un-redémarrage-de-lagent) | 1 h 45 |
| [8.6 Écrire dans l’entrée d’un processus de fond](#86-écrire-dans-lentrée-dun-processus-de-fond) | 1 h 30 |
| [8.7 Faire passer les processus par le worker](#87-faire-passer-les-processus-par-le-worker) | 2 h |
| [8.8 Ouvrir les routes HTTP des processus](#88-ouvrir-les-routes-http-des-processus) | 1 h 45 |
| [8.9 Relayer l’entrée par le worker et l’API](#89-relayer-lentrée-par-le-worker-et-lapi) | 1 h 30 |
| [8.10 Relayer le flux de l’agent jusqu’au worker](#810-relayer-le-flux-de-lagent-jusquau-worker) | 1 h 30 |
| [8.11 Servir le flux en SSE avec reprise](#811-servir-le-flux-en-sse-avec-reprise) | 1 h 30 |
| [8.12 Lancer en utilisateur normal, avec des bornes](#812-lancer-en-utilisateur-normal-avec-des-bornes) | 1 h 45 |
| [8.13 Ajouter les outils MCP de processus](#813-ajouter-les-outils-mcp-de-processus) | 1 h 30 |
| [8.14 Un client en ligne de commande et la démo](#814-un-client-en-ligne-de-commande-et-la-démo) | 1 h 45 |

## 8.1 Écrire le contrat de l’agent en proto

*1 h ; après 7.9*

`proto/agent/v1/agent.proto` décrit les appels de processus de fond et `GetInfo`, le code généré compile, et l’agent annonce son niveau d’API et ses capacités. Les autres appels répondent `Unimplemented` pour l’instant.

L’agent vit dans l’image disque : un worker récent peut parler à une VM dont l’agent est ancien, et rien ne le dit avant l’appel (le proto n’a qu’un appel, `Exec`, à la ligne 8). Écrire le contrat d’abord fixe les noms que le worker, l’API et le client reprendront tels quels.

### Le travail

1. Dans `proto/agent/v1/agent.proto`, ajoute les messages et les appels : `GetInfo`, `StartProcess`, `ListProcesses`, `SignalProcess` et `ReadLog`. Un processus a un `id` (texte, choisi par le client sinon généré), une `tag`, un `state` (`running` ou `exited`), un `exit_code` et un `signal`. Ne déclare ni flux, ni entrée, ni état `lost` : les tâches en option 8.5, 8.6 et 8.10 les ajoutent avec leurs appels.
2. Fixe dans le contrat les choix de la suite : le curseur est un nombre d’octets (`uint64`) et chaque réponse de `ReadLog` rend `next` ; `StartProcess` porte `args`, `env`, `cwd`, `user`, `timeout_s` (négatif : sans échéance) et `log_max` (octets ; négatif : sans plafond) ; `SignalProcess` signale le groupe sauf si `only_leader` est vrai ; `GetInfo` rend `agent_version`, `api_level` et `capabilities`.
3. Règles du fichier : jamais de numéro de champ réutilisé, `reserved 1;` dans `ExecStart` (le champ 1 manque déjà), aucun champ obligatoire, et le défaut de chaque champ ajouté garde l’ancien comportement. Écris au-dessus de chaque appel un commentaire : qui l’appelle, et ce qui arrive si le client part.
4. Lance `make proto` (il installe protoc et les greffons sous `.tools/`, versions épinglées dans le `Makefile`), puis `go build ./...`. Seuls les fichiers de `gen/agent/v1` changent.
5. Écris d’abord `TestGetInfoAnnouncesTheAPILevel` dans `internal/packages/agent/grpc_server_test.go` avec `newTestClient` : `api_level` vaut au moins 1 et `capabilities` contient `exec`. Vois-le échouer, puis ajoute `GetInfo` dans `grpc_server.go`. Il ne liste que ce qui marche : chaque tâche suivante ajoute son nom (`process.detach`, `process.signal.group`, `process.log`, et plus tard `process.adopt`, `process.stdin`, `process.follow` si tu fais les options).

### Où regarder

- [`proto/agent/v1/agent.proto:8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L8) : le seul appel d’aujourd’hui, `Exec`
- [`proto/agent/v1/agent.proto:11`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L11) : le message `ExecStart` : le champ 1 a disparu
- [`Makefile:35`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L35) : la cible `proto` et les versions de protoc
- [`internal/packages/agent/grpc_server_test.go:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server_test.go#L24) : `newTestClient` : le vrai serveur gRPC sans réseau

Notions : Protobuf et fichier .proto.

### La preuve

```bash
echo "== GetInfo"
go test -count=1 -v -run '^(TestGetInfoAnnouncesTheAPILevel)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== appels générés"
n=$(grep -cE 'func \(c \*agentServiceClient\) (GetInfo|StartProcess|ListProcesses|SignalProcess|ReadLog)\(' gen/agent/v1/agent_grpc.pb.go); echo "appels_generes=$n"
echo "== compilation"
go build ./... 2>&1 | tail -5; echo "build_exit=${PIPESTATUS[0]}"
```

Le test de `GetInfo` passe, le client généré a les cinq appels du contrat, et tout le dépôt compile.

- [ ] le test de `GetInfo` passe
- [ ] le paquet agent est ok
- [ ] le client généré porte les cinq appels
- [ ] tout le dépôt compile
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `proto/agent/v1/agent.proto` et la cible `proto` du `Makefile` : lis les versions épinglées de protoc.
2. Dans un fichier proto, un numéro de champ retiré se déclare `reserved` pour que personne ne le réutilise.
3. Que répond l’agent d’une image ancienne à `GetInfo` ? Que doit faire le worker dans ce cas ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `GetInfo` rend-il une liste de capacités en plus d’un numéro de version ?

- Un numéro dit « plus récent que », pas « a cette fonction » : une version intermédiaire peut exister sans elle.
- Le worker peut refuser avec un message d’action (reconstruis l’image) avant de lancer quoi que ce soit.
- Une capacité s’ajoute au moment où la fonction marche, jamais avant.

</details>

## 8.2 Lancer un processus de fond qui garde son code

*1 h 30 ; après 8.1*

`StartProcess` lance la commande dans son propre groupe de processus, sans attendre ses sorties, rend un `id` et un pid ; `ListProcesses` la montre ; un id encore vivant est refusé ; quand elle finit, son code de sortie est gardé.

Aujourd’hui `cmd.Run()` attend la commande et la copie de ses tubes (`service.go:61`), et `exec.CommandContext` la tue avec le flux (`service.go:45`) : un serveur de dev ne peut pas vivre plus longtemps que l’appel qui l’a lancé.

**Avant de commencer, parie.** Une commande lancée par `sh -c 'sleep 5 & echo go'` garde-t-elle son appel ouvert 5 secondes avec ta table de processus ? Pourquoi `cmd.Run()` le faisait ?

### Le travail

1. Écris d’abord les quatre tests de processus dans le paquet agent, et vois-les échouer.
   - `cwd` : chaque `StartProcess` de test donne `cwd` `/`, car le défaut `/home/user` n’existe pas sur ta machine et `CheckCwd` refuserait la commande (`start()` de `grpc_server_test.go:98` fait pareil).
   - `TestStartProcessIsListedAndKeepsItsExitCode` : démarre `sh -c 'echo hi; exit 3'` avec l’id `job1`, attends l’état `exited` par `ListProcesses`, vérifie `exit_code` 3. Un nouveau `StartProcess` avec `job1`, maintenant fini, est accepté et remplace l’ancien, journal compris.
   - `TestStartRefusesAnIdThatIsStillAlive` : `sleep 30` avec l’id `job2` ; un second `StartProcess` avec `job2` rend `AlreadyExists` et ne lance rien (le pid de `ListProcesses` ne change pas).
   - `TestStartedProcessOutlivesTheCallerContext` : annule le contexte de l’appel ; `sleep 30` vit encore.
   - `TestStartRefusesAnIdThatIsAPath` : `../x`, `a/b`, `.`, `..`, `.x` et un id de 65 caractères sont refusés en `InvalidArgument` ; un id vide est remplacé par un id généré.
2. Crée `internal/packages/agent/process.go` : une table des processus (map et mutex) avec id, tag, pid, pgid, état, code, heures. Chaque processus part d’un `exec.Cmd` avec `SysProcAttr{Setpgid: true}` et sans `CommandContext` : le contexte de l’appel ne doit pas le tuer. `cmd.Stdin` reste nil, donc l’entrée est `/dev/null` (piloter l’entrée est l’option 8.6).
3. Envoie la sortie dans `<dossier d'état>/<id>/out.log`, ouvert en `O_APPEND`, et donne ce même `*os.File` à `cmd.Stdout` et `cmd.Stderr`.
   - Pas de tube : `os/exec` ne crée alors ni tube ni goroutine de copie, donc rien n’attend la fermeture d’un tube tenu par un petit-enfant.
   - Dossier d’état : il vient de `FIRE2_AGENT_STATE_DIR`, par défaut `/var/lib/fire2/proc`, et il est créé au premier `StartProcess`, pas dans `NewAgentService`, qui n’a pas d’argument (`newTestClient` l’appelle ainsi).
   - Tests : ils règlent le dossier avec `t.Setenv("FIRE2_AGENT_STATE_DIR", t.TempDir())`.
   - Disque : le dossier est sur le disque, pas dans `/tmp` ni `/run`, qui sont des tmpfs donc de la RAM.
   - Flux fusionné : stdout et stderr arrivent mélangés dans l’ordre d’écriture. C’est voulu, les outils d’agent veulent un flux fusionné.
4. Une goroutine par processus appelle `cmd.Wait()`, puis note l’état, le code (`ProcessState.ExitCode()`, et le signal si le processus est mort tué) et l’heure. Lis le code dans `ProcessState`, pas dans l’erreur de `Wait`. Le code est gardé dès le retour de `Wait`, mais l’état reste `running` tant qu’un membre du groupe vit : 8.3 pose `exited` à ce moment-là. Jusque-là, avec un seul processus sans enfant, ça revient au même.
5. Écris `StartProcess` : mêmes contrôles que l’exec, id validé, puis branche `ListProcesses` et ajoute `process.detach` à `GetInfo`.
   - Contrôles : reprends `CheckInputCommandContext` et le `cwd` par défaut `/home/user`.
   - Id absent : génère `p-` suivi de 8 caractères aléatoires.
   - Id donné : il doit suivre `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`, parce qu’il devient un nom de dossier sous le dossier d’état (`.` et `..` ne contiennent aucun `/` et passeraient un contrôle fait sur le séparateur).
   - Id encore vivant : refuse avec `AlreadyExists` ; le client qui a perdu la réponse retrouve son processus par `ListProcesses`.
   - Id fini : il est remplacé.
   - Fin : lance tout le paquet ; les tests `TestGRPCExec*` doivent rester verts.

### Où regarder

- [`internal/packages/agent/service.go:61`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L61) : `cmd.Run()` : attend la commande et la copie des sorties
- [`internal/packages/agent/service.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45) : `exec.CommandContext` : la commande meurt avec le contexte
- [`internal/packages/agent/state.go:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/state.go#L13) : le `cwd` par défaut
- [`cmd/agent/init.go:68`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L68) : les tmpfs de `/run` et `/tmp` : pas pour un journal

Notions : Groupe de processus.

### La preuve

```bash
echo "== processus de fond"
go test -count=1 -v -run '^(TestStartProcessIsListedAndKeepsItsExitCode|TestStartRefusesAnIdThatIsStillAlive|TestStartedProcessOutlivesTheCallerContext|TestStartRefusesAnIdThatIsAPath|TestGRPCExecEcho)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les quatre nouveaux tests passent et l’exec d’avant (`TestGRPCExecEcho`) passe encore : le chemin court n’a pas bougé.

- [ ] le processus est listé et le code 3 est gardé
- [ ] un id encore vivant est refusé sans lancer de second processus
- [ ] le processus survit à l’annulation de l’appel
- [ ] les quatre tests de processus et le test de régression passent
- [ ] le paquet agent est ok
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `internal/packages/agent/service.go` lignes 45 à 61, et le §11.1 de la recherche sur `Run` et les tubes d’un petit-enfant.
2. `Setpgid` fait de la commande le chef d’un nouveau groupe ; un `*os.File` donné à `cmd.Stdout` est transmis tel quel, sans goroutine.
3. Qui possède le processus quand l’appel gRPC se termine ? Où est écrit ce qui reste vrai après lui ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi donner à la commande un fichier ouvert plutôt qu’un tube lu par l’agent ?

- Avec un tube, quelqu’un doit lire en continu, et `Wait` attend que tous les écrivains (petits-enfants compris) ferment : un serveur lancé par un script bloque l’appel.
- Avec un fichier, la commande écrit seule : si l’agent meurt, elle ne reçoit pas `SIGPIPE`.
- Le coût : une seule sortie mélangée, et un plafond de taille à poser autrement (tâche 8.4).

</details>

## 8.3 Tuer le groupe entier, sans survivant

*1 h 45 ; après 8.2*

`SignalProcess` envoie TERM, KILL, INT ou HUP au groupe du processus, et `timeout_s` tue le groupe à l’échéance. Après un kill, plus aucun membre du groupe ne vit.

Depuis 2.4, `exec` tue le groupe à l’échéance, mais un processus de fond lancé par `exec` n’est ni suivi ni signalable après coup. `SignalProcess` et `timeout_s` doivent viser le groupe d’un processus que la table connaît. Un kill qui laisse `node` vivant garde le port 3000 occupé : le serveur relancé échoue.

### Le travail

1. Écris `TestSignalKillsTheWholeGroup`, avec un helper `groupMembers(pgid)` qui lit `/proc/*/stat`, et vois-le échouer sans le code.
   - Scénario : démarre `sh -c 'sleep 300 & sleep 300 & wait'`, vérifie 3 membres, envoie TERM au groupe, vérifie 0 membre en moins de 2 secondes.
   - Marqueur : journalise le résultat calculé par le test, `t.Logf("marqueur membres=%d survivants=%d", avant, apres)`.
   - Attente : chaque test borne son attente et échoue au lieu d’attendre, 2 s au plus, sauf `TestTimeoutDoesNotFireAfterExit`, qui attend 3 s exprès.
2. Écris avant le code les cinq autres tests de signaux.
   - `TestSignalLeaderOnlyLeavesTheChildren` : avec `only_leader`, les deux `sleep` restent ; nettoie-les en fin de test.
   - `TestSignalReachesTheGroupAfterTheLeaderEnded` : `sh -c 'sleep 300 & echo go'` ; le chef est fini, le groupe vit encore et un signal le tue. Un second signal, quand le groupe est vide, rend `FailedPrecondition`.
   - `TestProcessTimeoutKillsTheGroup` : `timeout_s` à 1.
   - `TestGroupBecomesExitedWhenLastChildDies` : `sh -c 'sleep 300 & echo go'` ; le chef finit, le `sleep` est tué de l’extérieur, et `ListProcesses` rend `exited` en moins de 2 s sans qu’aucun signal soit envoyé par l’agent.
   - `TestTimeoutDoesNotFireAfterExit` : `timeout_s` 2, le processus finit en 0,3 s ; trois secondes plus tard, la minuterie n’a envoyé aucun signal. Fais passer l’envoi par une variable du paquet que le test remplace pour compter.
3. Implémente `SignalProcess` et la pose de l’état `exited`, dans le même changement.
   - Signaux : seulement `TERM`, `KILL`, `INT`, `HUP` ; autre chose donne `InvalidArgument`.
   - Appel : un seul `unix.Kill(-pgid, sig)` ; `ESRCH` (le groupe n’existe plus) devient `FailedPrecondition`.
   - Course sur le pgid : une vérification par `/proc` juste avant l’appel ne l’évite pas, car le pgid d’un groupe vide peut être réutilisé entre les deux. Tant qu’un membre vit, il ne peut pas l’être : tu peux donc signaler un groupe dont le chef est fini.
   - Entrée `running` : un pgid n’est sûr que tant que l’entrée est `running`. Refuse tout signal (`FailedPrecondition`) dès qu’elle est `exited`, et pose `exited` dès que le groupe est vide.
   - Fenêtre acceptée : il reste 0,5 à 1 s avant le scan du guetteur. Elle ne devient dangereuse que si la table de pids fait un tour complet dans ce délai : risque accepté.
   - Chef ramassé (`Wait` a rendu) : scanne `/proc`. S’il reste des membres (`sh -c 'serveur & echo ok'`), un guetteur relance ce scan toutes les 500 ms à 1 s (même boucle que l’adoption de 8.5) tant que l’état est `running`.
   - Guetteur : il pose `exited` quand le dernier membre meurt. Sans lui, `ReadLog` ne dit jamais « fini » et le 33e processus de 8.12 est refusé à cause d’un mort.
4. Pose `timeout_s` avec un `time.AfterFunc` qui envoie TERM au groupe, puis KILL deux secondes plus tard s’il reste des membres.
   - Défaut : `0` veut dire le défaut de l’agent, 3600 s à poser en constante ; le maximum est 86400.
   - Sans échéance : une valeur négative ne pose aucune minuterie. C’est ce qu’il faut à un serveur de dev, car l’échéance de la sandbox reste la seule borne.
   - Annulation : annule la minuterie dès que le groupe est vide. Une minuterie laissée armée enverrait `kill(-pgid)` une heure plus tard à un numéro peut-être réattribué (la table de pids du noyau est petite, 32768 par défaut).
5. Les exits distinguent le code et le signal : un processus tué rend `signal: TERM` et pas un code inventé. Écris dans le commentaire du proto la limite connue : un enfant qui appelle `setsid` sort du groupe. Ajoute `process.signal.group` à `GetInfo`.

### Où regarder

- [`internal/packages/agent/service.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45) : la commande actuelle : un seul processus, pas de groupe
- [`internal/packages/agent/grpc_server.go:53`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L53) : le contexte de la commande, lié au flux gRPC
- [`cmd/agent/init_linux.go:174`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L174) : `reap` : l’init ramasse les orphelins après un kill

Notions : Groupe de processus, Zombie.

### La preuve

```bash
echo "== signaux sur le groupe"
go test -count=1 -timeout 120s -v -run '^(TestSignalKillsTheWholeGroup|TestSignalLeaderOnlyLeavesTheChildren|TestSignalReachesTheGroupAfterTheLeaderEnded|TestProcessTimeoutKillsTheGroup|TestGroupBecomesExitedWhenLastChildDies|TestTimeoutDoesNotFireAfterExit)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|: marqueur '
```

Les six tests passent : le groupe entier meurt, `only_leader` épargne les enfants, le groupe d’un chef déjà fini reste atteignable, le délai tue le groupe, un groupe dont le dernier membre meurt passe `exited` seul, et la minuterie ne tire plus après la fin.

- [ ] le test a compté 3 membres avant le kill et 0 après
- [ ] le kill du groupe ne laisse aucun membre
- [ ] le groupe d’un chef fini reste atteignable
- [ ] un groupe vide passe `exited` seul, sans minuterie qui reste armée
- [ ] les six tests de signaux passent
- [ ] le paquet agent est ok
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `createCommandContext` (2.4) pose déjà `Setpgid` pour `exec` : lis-le avant d’écrire le tien, qui n’utilise pas `CommandContext` ; `man 2 kill` dit ce que fait un pid négatif.
2. Un groupe de processus, un zombie qui répond encore à `kill(pid, 0)` : l’état `Z` de `/proc/<pid>/stat` est à ignorer dans ton helper.
3. Dans `/proc/<pid>/stat`, le nom du programme est entre parenthèses et peut contenir des espaces : où commence le champ 5 (le pgrp) ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi signaler `-pgid` plutôt que le pid, et quel cas échappe quand même à ce kill ?

- Le pid ne vise que le chef : `sh` meurt, `node` reste et garde le port.
- Un groupe tient tant qu’un membre vit, donc son pgid ne peut pas être réutilisé par un autre processus.
- Un enfant qui appelle `setsid` ou `setpgid` quitte le groupe : seul un cgroup par commande (`cgroup.kill`) attrape tout, hors de cette tâche.

</details>

## 8.4 Journal borné, relu par curseur

*1 h 45 ; après 8.3*

`ReadLog` rend la suite du journal à partir d’un curseur, attend jusqu’à `wait_ms` quand il n’y a rien, et dit quand le journal est plein. Relire depuis un ancien curseur redonne les mêmes octets.

Aujourd’hui le worker accumule toute la sortie en mémoire (`res.Stdout = append(...)`, `client.go:397`) : la recherche a mesuré 60 Mio en 5 s avec `yes`. Un journal borné sur le disque de la VM, avec un curseur, rend la lecture reprenable et sans doublon.

**Avant de commencer, parie.** Un `git clone` dont le fichier pack fait 100 Mio tourne dans une sandbox dont le journal est plafonné à 16 Mio. Un plafond posé avec `RLIMIT_FSIZE` sur la commande le laisse-t-il finir ? Parie, puis écris `TestBigFilesOutsideTheJournalAreNotCapped`.

### Le travail

1. Écris d’abord le scénario du contrat, `TestLogCursorReplaysWithoutDuplicates`, et vois-le échouer.
   - Scénario : démarre `sh -c 'echo one; sleep 1; echo two'`, lis avec `wait_ms` 5000 (tu reçois `one`), coupe (nouvel appel, nouveau contexte), relis depuis le dernier `next` : tu reçois `two`.
   - Fin : `ReadLog` rend la main dès que `two` est écrit, et le passage à `exited` vient d’un `cmd.Wait` séparé. Relis donc depuis le dernier `next` jusqu’à l’état `exited` (la lecture vide qui suit rend l’état et le code 0).
   - Contrôle : les morceaux mis bout à bout font `one\ntwo\n` exactement une fois, et relire depuis 0 après la fin redonne tout.
   - Marqueur : le test journalise ce qu’il a compté, `t.Logf("marqueur octets=%d doublons=%d trous=%d", ...)`.
2. Implémente `ReadLog` : il lit `out.log` depuis `cursor` et rend `next = cursor + len(data)`.
   - Taille : au plus `max_bytes`, défaut 64 Kio, maximum 1 Mio.
   - Attente : sans donnée et processus vivant, relis la taille du fichier toutes les 50 ms jusqu’à `wait_ms`. Pas de boucle sans pause ; le contexte de l’appel arrête l’attente.
   - `wait_ms` : maximum 25 s, car un proxy ou un client coupe souvent une requête muette vers 30 s (chiffre de la recherche, non mesuré).
   - Test : écris `TestReadLogWaitsForNewOutput` ; la lecture rend la main dès que la donnée arrive, bien avant `wait_ms`.
3. Processus fini et curseur au bout du fichier : réponse vide avec l’état, le code et le signal. Curseur au-delà de la taille : `OutOfRange`.
4. Plafonne le journal avec `log_max` et une surveillance de la taille de `out.log`, puis écris les deux tests de plafond.
   - Valeurs : `log_max` est en octets, par processus. 0 veut dire `FIRE2_AGENT_LOG_MAX` (défaut 16 Mio) ; une valeur négative veut dire sans plafond, et la surveillance n’est pas armée.
   - Pas de `RLIMIT_FSIZE` : il plafonnerait tous les fichiers de la commande et de ses enfants, et un `git clone`, un build ou une base SQLite de plus de 16 Mio échoueraient en `EFBIG`.
   - Surveillance : l’agent regarde la taille de `out.log` toutes les 100 ms. Au plafond, il envoie TERM au groupe puis KILL deux secondes plus tard (le chemin de `timeout_s`, tâche 8.3).
   - Lecteur : `ReadLog` met `truncated` à vrai dès que la taille du fichier a atteint le plafond. La tête du journal reste lisible.
   - Précision : le plafond est approximatif, la commande peut dépasser entre deux mesures.
   - `TestLogIsCappedAndTheReaderIsTold` : plafond 1 Mio, la commande est `yes`. Elle est tuée, `truncated` est vrai, le fichier cesse de grandir.
   - `TestBigFilesOutsideTheJournalAreNotCapped` : même plafond ; la commande écrit 8 Mio dans un autre fichier et finit avec le code 0.
5. Ajoute `process.log` à `GetInfo`, puis écris dans le commentaire du proto de `ReadLog` ce que l’agent perd quand l’init le relance.
   - Perdu : sa table des processus (`ListProcesses` rend une liste vide, `ReadLog` rend `NotFound`), le délai `timeout_s` et la surveillance du plafond.
   - Conservé : les processus vivent encore et leurs journaux restent sur le disque ; l’option 8.5 les retrouve.
   - Disque : non vérifié ici, la taille du disque de ta VM. Les 64 derniers journaux terminés (la borne vient en 8.12, `FIRE2_AGENT_MAX_FINISHED`) à 16 Mio font 1 Gio au pire : baisse `FIRE2_AGENT_LOG_MAX` si le disque est plus petit.

### Où regarder

- [`internal/packages/runtime/client.go:397`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L397) : l’accumulation sans borne dans le worker
- [`internal/packages/shim/jail.go:35`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L35) : le seul `RLIMIT_FSIZE` du dépôt : celui de Firecracker, pas d’une commande
- [`internal/packages/agent/grpc_server.go:37`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L37) : `Exec` : la sortie part en messages, aucune n’est gardée
- [`cmd/agent/init.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L69) : `/tmp` est un tmpfs : le journal va ailleurs

Notions : Curseur de lecture, Long-poll.

### La preuve

```bash
echo "== journal et curseur"
go test -count=1 -v -run '^(TestLogCursorReplaysWithoutDuplicates|TestReadLogWaitsForNewOutput|TestLogIsCappedAndTheReaderIsTold|TestBigFilesOutsideTheJournalAreNotCapped)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|: marqueur '
```

Les quatre tests passent : la reprise par curseur donne chaque octet une fois, la lecture attend la donnée sans boucle, le plafond est annoncé, et un gros fichier hors du journal n’est pas plafonné.

- [ ] le test a compté 8 octets, sans doublon ni trou
- [ ] la reprise par curseur ne duplique rien
- [ ] la lecture attend la donnée et rend la main dès son arrivée
- [ ] le journal plein est signalé et la commande arrêtée
- [ ] un gros fichier hors du journal n’est pas plafonné
- [ ] le paquet agent est ok
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `os.File.ReadAt` lit à une position sans déplacer de curseur de fichier ; `os.Stat` donne la taille du fichier.
2. Un long-poll : la requête reste ouverte jusqu’à une donnée ou un délai. Qui réveille la lecture quand le fichier grossit sans tube ?
3. Que doit rendre `ReadLog` si le processus est fini mais que le curseur n’est pas au bout ? Et s’il l’est ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un curseur en octets plutôt qu’un numéro de message, et pourquoi plafonner le journal par une surveillance plutôt que par `RLIMIT_FSIZE` ?

- Un décalage en octets se rejoue : même curseur, mêmes octets, aucun état gardé côté serveur pour chaque lecteur. Chaque relais (worker, API) rend le `next` tel quel.
- `RLIMIT_FSIZE` plafonne chaque fichier que la commande crée (clone, build, base SQLite), pas seulement le journal.
- La surveillance garde le journal comme un fichier donné tel quel à la commande, qui continue d’y écrire même si l’agent redémarre.
- Coût : le plafond est approximatif, et la commande qui le dépasse est tuée. La tête du journal reste lisible et `truncated` le dit.

</details>

## 8.5 Retrouver les processus après un redémarrage de l’agent

*1 h 45 ; en option ; après 8.4*

Quand l’agent redémarre, il relit ses fichiers d’état : un processus encore vivant reste `running` et lisible, un processus mort pendant l’absence passe `lost` avec un code inconnu. Utile dès que l’agent peut redémarrer en cours de travail (l’init le relance une seconde après sa mort) : sans cette tâche, ses processus vivent encore mais il ne les connaît plus.

L’init relance l’agent une seconde après sa mort (`restartDelay`, `init.go:24`) et ses commandes deviennent des orphelins adoptés par le PID 1, qui ramasse leur statut sans le garder (`reap`, `init_linux.go:174`). Sans mémoire sur disque, l’agent redémarré ne connaît plus aucun de ses processus.

### Le travail

1. Écris d’abord `TestProcessesSurviveAnAgentRestart` : un service A lance `sleep 300`, puis un service B, sur le même dossier d’état, le retrouve.
   - Service A : il travaille sur un dossier d’état temporaire.
   - Hook `abandon()` : il coupe les goroutines d’attente de A sans toucher au processus (la mort de l’agent).
   - Pas d’`exit.json` : le hook interdit à A de l’écrire, car dans la vraie vie l’init jette le statut de l’orphelin.
   - Service B : il liste le processus `running` avec le même pid, et `ReadLog` marche.
2. Ajoute au proto l’état `lost` et le champ `exit_known` (faux pour `lost`), puis `make proto`. À chaque démarrage de processus, écris `<id>/meta.json` de façon atomique (fichier temporaire puis `rename`) : id, tag, args, pid, pgid, `start_ticks` (champ 22 de `/proc/<pid>/stat`) et heure. À la fin, écris `exit.json` (code, signal) de la même façon.
3. Au démarrage, `NewAgentService` scanne le dossier. Avec `exit.json` : `exited`. Sans `exit.json` : si `/proc/<pid>` existe avec les mêmes `start_ticks` et n’est pas un zombie, `running`, surveillé toutes les 500 ms ; sinon `lost` et `exit_known` faux. `TestAdoptionRefusesAReusedPID` met dans `meta.json` le pid d’un processus vivant avec de faux `start_ticks` : l’état doit être `lost`.
4. `TestProcessIsLostWhenItDiesWhileTheAgentIsDown` : B adopte un processus qu’on tue ensuite : B ne peut pas faire `Wait` (ce n’est pas son enfant), il voit la mort par `/proc` et rend `lost`, jamais un code inventé.
5. Mode systemd : l’unité `rootfs/fire2-agent.service` a `Restart=always`, et le `KillMode` par défaut de systemd tue tout le cgroup à l’arrêt de l’unité, commandes comprises. Ajoute `KillMode=process`. Non vérifié ici, et couvert ni par un test ni par la preuve : une VM en mode systemd (le mode par défaut est l’agent en init). Ajoute `process.adopt` à `GetInfo`.

### Où regarder

- [`cmd/agent/init.go:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L24) : le délai de relance de l’agent par l’init : 1 seconde
- [`cmd/agent/init_linux.go:174`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L174) : `reap` : le statut des orphelins est ramassé puis jeté
- [`rootfs/fire2-agent.service:16`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/fire2-agent.service#L16) : `Restart=always` : le redémarrage en mode systemd

Notions : Processus orphelin, Zombie.

### La preuve

```bash
echo "== redémarrage de l'agent"
go test -count=1 -v -run '^(TestProcessesSurviveAnAgentRestart|TestAdoptionRefusesAReusedPID|TestProcessIsLostWhenItDiesWhileTheAgentIsDown)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les trois tests passent : le processus est retrouvé, un pid réutilisé est refusé, une mort pendant l’absence se dit `lost` et pas avec un faux code.

- [ ] le processus vivant est retrouvé après le redémarrage
- [ ] un pid réutilisé par un autre processus est refusé
- [ ] une mort pendant l’absence donne `lost`
- [ ] le paquet agent est ok
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `/proc/<pid>/stat` : le champ 22 est le temps de démarrage en ticks, stable pour la vie d’un processus.
2. Un processus orphelin, un pid réutilisé : que prouve un pid qui existe encore, et que ne prouve-t-il pas ?
3. Pourquoi écrire `meta.json` par fichier temporaire puis `rename` plutôt que directement ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi rendre `lost` avec un code inconnu plutôt qu’un code 0 ou -1 quand un processus meurt pendant que l’agent est tombé ?

- Le PID 1 ramasse le statut de l’orphelin et le jette : personne ne le connaît.
- Un code inventé ferait croire à un succès ou à un échec qui n’a pas été observé.
- Le client sait quoi faire d’un `lost` : relire le journal, qui reste, et décider.

</details>

## 8.6 Écrire dans l’entrée d’un processus de fond

*1 h 30 ; en option ; après 8.4*

Avec `open_stdin`, un processus de fond reçoit dans l’agent ce que `WriteStdin` lui envoie, et voit la fin de fichier quand l’entrée est fermée. Sans `open_stdin`, son entrée est `/dev/null`. Utile quand une commande pose une question (un installeur) ou qu’un REPL doit être piloté, avec l’option 8.9 pour y arriver par l’API ; l’entrée ne survit pas à un redémarrage de l’agent.

Aujourd’hui le worker ferme l’entrée de toute commande juste après `start` (`stream.CloseSend()`, `client.go:382`) : un installeur qui pose une question ou un REPL ne peut pas être piloté.

### Le travail

1. Écris d’abord les trois tests de l’agent. `TestWriteStdinFeedsABackgroundProcess` : `cat` démarré avec `open_stdin`, `WriteStdin` de `hello\n`, `ReadLog` rend `hello\n`, puis `WriteStdin` avec `close` : `cat` finit avec le code 0. `TestStdinIsDevNullUnlessAsked` : `cat` sans `open_stdin` finit tout seul avec 0. `TestWriteStdinToAnExitedProcessIsRefused` : `FailedPrecondition`. Chaque test borne son attente (5 s au plus) et échoue au lieu d’attendre : sinon un tube mal fermé bloque `go test` jusqu’à son délai.
2. Ajoute `WriteStdin` et le champ `open_stdin` de `StartProcess` au proto. Avec `open_stdin`, crée un tube (`os.Pipe`) : donne le côté lecture à `cmd.Stdin`, garde le côté écriture dans la table des processus, et ferme dans l’agent sa copie du côté lecture après `Start`. Un FIFO sur disque ne change rien ici : l’agent serait encore le seul écrivain.
3. `WriteStdin` écrit les octets reçus (64 Kio au plus par appel) avec `SetWriteDeadline` : un processus qui ne lit pas remplit le tube et bloquerait l’appel. `close` ferme le côté écriture : le lecteur voit la fin de fichier. Ferme-le aussi quand le processus finit.
4. Après un redémarrage de l’agent, l’entrée est perdue : le noyau a fermé le côté écriture avec l’agent, donc le lecteur a déjà vu la fin de fichier. Écris cette limite dans le commentaire du proto. Si tu as fait 8.5, un processus adopté n’a pas de côté écriture : `WriteStdin` rend `FailedPrecondition` avec un message qui dit que l’entrée est perdue.
5. Ajoute `process.stdin` à `GetInfo`, puis lance le paquet agent en entier : les tests des tâches précédentes restent verts.

### Où regarder

- [`internal/packages/runtime/client.go:382`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L382) : `CloseSend` : le worker ferme déjà l’entrée de toute commande
- [`internal/packages/agent/grpc_server.go:100`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L100) : `pumpStdin` : comment l’exec court nourrit son entrée

Notions : Tube (pipe).

### La preuve

```bash
echo "== entrée standard"
go test -count=1 -timeout 120s -v -run '^(TestWriteStdinFeedsABackgroundProcess|TestStdinIsDevNullUnlessAsked|TestWriteStdinToAnExitedProcessIsRefused)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les trois tests passent : l’entrée écrite arrive, la fin d’entrée termine `cat`, sans `open_stdin` rien ne bloque, un processus fini refuse l’écriture.

- [ ] l’entrée écrite arrive au processus et sa fermeture le termine
- [ ] sans `open_stdin`, l’entrée est vide
- [ ] écrire dans un processus fini est refusé
- [ ] le paquet agent est ok
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `man 7 pipe` : quand un lecteur voit la fin de fichier, et ce qui arrive à l’écrivain d’un processus qui meurt.
2. Un tube ou un FIFO donnent la fin de fichier quand le dernier écrivain disparaît : qui est l’écrivain ici ?
3. Quel descripteur donnes-tu à la commande, lequel gardes-tu dans l’agent, lequel fermes-tu dans l’agent après `Start` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’entrée d’un processus ne survit-elle pas à un redémarrage de l’agent, alors que son journal survit ?

- Le journal est un fichier donné à la commande : il existe sans l’agent. L’entrée est un tube dont l’agent tient le côté écriture.
- Quand l’agent meurt, le noyau ferme son côté écriture : le lecteur voit la fin de fichier tout de suite. Un FIFO ne change rien, le seul écrivain a disparu.
- Garder l’entrée demanderait un petit processus porteur par commande, qui tient l’écrivain hors de l’agent : hors de cette tâche. En attendant, l’API dit `FailedPrecondition` pour un processus adopté.

</details>

## 8.7 Faire passer les processus par le worker

*2 h ; après 8.4*

Le worker expose `StartProcess`, `ListProcesses`, `SignalProcess` et `ReadProcessLog` en gRPC, les relaie à l’agent sans les interpréter, et refuse un agent trop ancien avec un message d’action.

Le worker n’a qu’un appel unaire `ExecInSandbox` (`worker.proto:15`) qui accumule toute la sortie. Tant que le worker ne relaie pas ces appels, aucun client ne peut lancer un processus de fond.

### Le travail

1. Dans `proto/worker/v1/worker.proto`, ajoute les quatre appels. Chaque requête porte `sandbox_id` ; les champs reprennent ceux du proto de l’agent (même nom, même sens, sauf `user`, que 8.12 fait traverser, et `open_stdin`, que 8.9 ajoute ; `cursor` et `next` en octets ; `lost` et `exit_known` de 8.5 y compris). Lance `make proto`.
2. Dans `internal/packages/runtime/client.go`, sors l’ouverture de connexion de `Exec` dans une fonction commune (une connexion neuve par appel, comme aujourd’hui) et ajoute les quatre méthodes. `execTimeout` ne les concerne pas : la durée vient du contexte de l’appelant et, pour `ReadLog`, de `wait_ms`.
3. Avant chaque appel `process.*`, appelle `GetInfo` de l’agent (mets le résultat en cache par client) : sans la capacité, rends `FailedPrecondition` avec un texte du genre `sandbox agent api_level 1 has no process.detach: rebuild the rootfs`, sans lancer rien. Test d’acceptation : `TestProcessCallsRefuseAnAgentWithoutTheCapability` avec un faux agent qui ne l’annonce pas, réponse en moins de 100 ms.
4. Ajoute les quatre verbes à toute la pile d’une traite, de `vm` jusqu’à `FakeVMs`, puis à `grpc_client.go`.
   - Une traite : si tu t’arrêtes entre l’interface et `FakeVMs`, `go vet -tags integration ./test/divergence/` ne compile plus.
   - Couches : `vm` (`vm.go`), `Manager` (comme `Exec`, `manager.go:266`), `WorkerService` (`worker/sandbox.go:58`, la couche que le serveur gRPC du worker appelle par `s.service`), l’interface `SandboxManager` du worker et `FakeVMs` (`test/divergence/fakevms.go`).
   - Faux écrits à la main : `sandboxManagerStub` de `worker/monitoring_test.go`, ceux de `worker/grpc_client_test.go` et ceux de `sandboxmgr/manager_test.go` reçoivent aussi les verbes ; le compilateur les liste.
   - `worker/grpc_client.go` : chaque méthode commence par `checkSandboxID`.
   - `processError` : cette fonction garde les codes `InvalidArgument`, `NotFound`, `AlreadyExists`, `FailedPrecondition` et `ResourceExhausted` avec le message de l’agent. Tout le reste devient `Internal` sans détail.
5. Tests : `TestProcessCallsReachTheAgent` (runtime, avec le faux Firecracker et le vrai agent de `exec_test.go` : démarrer, lire par curseur, tuer ; ce vrai agent crée son dossier d’état au premier `StartProcess`, donc `t.Setenv("FIRE2_AGENT_STATE_DIR", t.TempDir())` en tête de chaque test de runtime qui lance un processus), `TestWorkerProcessCallsCheckTheSandboxID` (la liste `notSandboxIDs` du fichier de test du worker passe sur chaque appel) et `TestWorkerProcessErrorsKeepOnlyKnownCodes`. Vérifie que `go vet -tags integration ./test/divergence/` compile.

### Où regarder

- [`proto/worker/v1/worker.proto:15`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L15) : l’unique appel d’exec du worker, unaire
- [`internal/packages/runtime/client.go:341`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L341) : `Exec` : la connexion et le flux, à partager
- [`internal/packages/runtime/exec_test.go:71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/exec_test.go#L71) : `newFakeExecSocket` : le faux Firecracker avec le vrai agent
- [`internal/packages/sandboxmgr/manager.go:266`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L266) : `Manager.Exec` : le modèle des nouveaux verbes
- [`internal/packages/worker/grpc_client.go:37`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L37) : `checkSandboxID` : un id devient un dossier créé par root
- [`test/divergence/fakevms.go:126`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/fakevms.go#L126) : le faux `Exec` du banc de divergence
- [`internal/packages/worker/sandbox.go:58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L58) : `WorkerService.ExecInSandbox` : le modèle des quatre nouvelles méthodes

Notions : Protobuf et fichier .proto.

### La preuve

```bash
echo "== runtime et worker"
go test -count=1 -v -run '^(TestProcessCallsReachTheAgent|TestProcessCallsRefuseAnAgentWithoutTheCapability|TestWorkerProcessCallsCheckTheSandboxID|TestWorkerProcessErrorsKeepOnlyKnownCodes)$' ./internal/packages/runtime/ ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== le banc de divergence compile encore"
go vet -tags integration ./test/divergence/ 2>&1 | tail -3; echo "vet_exit=${PIPESTATUS[0]}"
```

Les quatre tests passent dans deux paquets et le banc de divergence compile avec les nouveaux verbes.

- [ ] les appels de processus traversent le runtime jusqu’à l’agent
- [ ] un agent sans la capacité est refusé avant tout lancement
- [ ] un id de sandbox qui est un chemin est refusé sur chaque appel
- [ ] les erreurs du worker gardent seulement les codes connus
- [ ] les deux paquets sont ok
- [ ] le banc de divergence compile

<details><summary>Trois indices</summary>

1. `internal/packages/runtime/exec_test.go` (`newFakeExecSocket`) : comment le test monte un agent réel derrière un faux Firecracker, sans KVM.
2. Un id de sandbox devient un nom de dossier que le worker (root) crée et supprime : lis le commentaire de `notSandboxIDs`.
3. Que doit voir un client qui parle à un agent d’avant `GetInfo` (appel `Unimplemented`) : une erreur d’action, ou un plantage ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le worker relaie sans interpréter et sans recalculer le curseur ?

- Le worker n’a pas d’état de processus : l’agent est la seule source de vérité, et elle survit au worker.
- Un relais qui recalcule un curseur peut dériver de l’agent : après une reconnexion, doublon ou trou.
- Le worker ajoute seulement `sandbox_id`, la vérification de l’id et la traduction des erreurs.

</details>

## 8.8 Ouvrir les routes HTTP des processus

*1 h 45 ; après 8.7*

L’API lance, liste, signale et lit un processus : `POST` et `GET /api/sandboxes/{id}/processes`, `GET .../{pid}/logs?cursor=N`, `POST .../{pid}/signal`. Une lecture par curseur rend la suite, sans doublon, même après une coupure du client.

L’unique route d’exec (`http.go:58`) rend une réponse JSON à la fin de la commande et tue la commande quand le client part (`http.go:580`). Sans routes de processus, aucun client HTTP ni outil MCP ne peut lancer un serveur de dev.

**Avant de commencer, parie.** Tu lis la sortie d’un processus qui écrit `é` (deux octets) avec `max_bytes` 1. Que doit rendre l’API ? Et quel `next` ?

### Le travail

1. Sors du handler `exec` (`http.go:510`) la partie commune : lire l’utilisateur, trouver la sandbox, vérifier qu’il est à lui et `running`, ouvrir le client du worker. Les routes de processus la réutilisent, et `exec` garde son comportement. Ajoute les quatre méthodes à `Client` de `internal/packages/orchestrator/grpc_client.go` (modèle : `Exec`, ligne 74) ; 8.10 y ajoute `FollowProcessLog`.
2. Ajoute les quatre routes ; `{pid}` dans l’URL est l’`id` du processus rendu à la création.
   - Pid : n’utilise jamais le pid Linux dans l’URL, il est réutilisé.
   - `POST .../processes` : le corps reprend `command`, `env` et `cwd` de `execRequest` (`http.go:72`) et ajoute `id`, `tag`, `timeout_s` et `log_max` (puis `user` en 8.12, `open_stdin` en 8.9). Réponse `201` avec `{id, pid, tag, state}` ; id invalide : `400` ; id encore vivant : `409`.
   - `GET .../processes` : rend `{"processes":[{id,pid,tag,state}]}`.
   - État `lost` : `state` peut valoir `lost` (8.5) ; `logs` et `processes` écrivent alors aussi `exit_known`, même à `false`.
   - `POST .../signal` : prend `{"signal":"TERM","only_leader":false}` et rend `204`.
   - `GET .../logs` : prend `cursor`, `wait_ms` (maximum 25000) et `max_bytes`, et rend `{data, next, state, exit_code, signal, truncated}`.
   - `exit_code` : toujours présent une fois le processus fini, même à 0. Pas d’`omitempty` sur un entier : utilise un pointeur ou un champ toujours écrit.
3. Coupe `data` sur une frontière de caractère UTF-8 pendant que `next` reste un nombre d’octets, puis écris `TestProcessLogsRouteCutsOnACharacterBoundary`.
   - Séquence incomplète : retiens pour la lecture suivante seulement une séquence incomplète de 1 à 3 octets en fin de lecture (`utf8.FullRune`), sauf si le processus est fini.
   - Octet invalide au milieu : ne le retiens pas, il passe (`encoding/json` en fait U+FFFD). `next` compte les octets du journal consommés, pas ceux écrits dans le JSON.
   - Progrès : rends toujours au moins un caractère entier, même si `max_bytes` est plus petit. Sinon `data` reste vide, `next` ne bouge pas et le client ne progresse plus.
   - Test : un `é` coupé en deux et un octet `0xFF` au milieu du journal ; le curseur doit le dépasser.
4. Traduis les codes du worker en statuts HTTP et ajoute au faux worker une fonction par appel.
   - Codes : inconnu `404` ; id déjà vivant `409` ; `FailedPrecondition` (capacité absente, puis processus fini ou adopté en 8.9) `409` avec le message du worker ; trop de processus `429`. Une sandbox arrêtée ne passe jamais par là : le contrôle commun la refuse en `400` avant l’appel.
   - Autre utilisateur : la sandbox d’un autre utilisateur donne `404`, comme `exec` ; écris `TestProcessRoutesRefuseAnotherUsersSandbox`.
   - Faux worker : dans `internal/testutil/fakeworker.go`, une fonction par appel (`StartProcessFunc`, etc., sur le modèle d’`ExecFunc`, `Unimplemented` si nil). Les deux tests de la tâche s’en servent.
   - Query string : rien de secret dedans, le journal de chi l’écrit en entier.
5. Reconstruis l’image avec `make rootfs ROOTFS_BASE=dist/base-tools.ext4` (4.7), lance `~/fire2-essai.sh` (1.8), relance l’API d’essai avec `bash ~/fire2-api-essai.sh` (1.7) et crée une nouvelle sandbox.
   - Pool : refaire le fichier ne change pas les VM. Elles démarrent sur le volume de base du pool dm-thin, que l’import du script remplace.
   - Nouvelle sandbox : crée-en une, car celles déjà créées gardent l’ancien agent.
   - Preuve : elle vérifie d’abord que l’agent de la VM est le nouveau, puis que l’ancien `exec` marche comme avant.

### Où regarder

- [`internal/packages/orchestrator/http.go:58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L58) : la route `/{id}/exec` : le routeur à compléter
- [`internal/packages/orchestrator/http.go:510`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510) : le handler `exec` : la partie commune à extraire
- [`internal/packages/orchestrator/http.go:580`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L580) : le handler rend la main sans rien écrire quand le client part
- [`internal/packages/orchestrator/http_exec_test.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L114) : les tests de route avec un faux worker
- [`internal/testutil/fakeworker.go:43`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L43) : `ExecFunc` : le modèle pour les fonctions des faux appels de processus
- [`Makefile:126`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L126) : la cible `rootfs` et son `ROOTFS_BASE`

Notions : Curseur de lecture, Long-poll.

### La preuve

```bash
id=$(f2 new)
s() { f2 api POST /api/sandboxes/$id/processes "$1" | sed '$d' | jq -r .id; }
n=$(f2 run $id 'grep -c process.detach /usr/local/bin/fire2-agent' | head -1)
echo "agent_a_jour=$([ "${n:-0}" -ge 1 ] 2>/dev/null && echo oui || echo non)"
echo "== lancer"
rep=$(f2 api POST /api/sandboxes/$id/processes '{"command":["sh","-c","echo un; sleep 3; echo deux"],"tag":"essai"}')
echo "$rep" | tail -1
p=$(echo "$rep" | sed '$d' | jq -r .id)
echo "== première lecture"
a=$(f2 api GET "/api/sandboxes/$id/processes/$p/logs?cursor=0&wait_ms=2000")
echo "$a" | sed '$d' | jq -c '{data,next,state}'
c=$(echo "$a" | sed '$d' | jq -r .next)
echo "== suite depuis le curseur, processus fini"
sleep 4
f2 api GET "/api/sandboxes/$id/processes/$p/logs?cursor=$c&wait_ms=3000" | sed '$d' | jq -c '{data,next,state,exit_code}'
echo "== relecture depuis le début, et liste"
tout=$(f2 api GET "/api/sandboxes/$id/processes/$p/logs?cursor=0" | sed '$d' | jq -j .data | tr '\n' ' ')
echo "rejeu_complet=$([ "$tout" = "un deux " ] && echo oui || echo non)"
echo "liste=$(f2 api GET /api/sandboxes/$id/processes | sed '$d' | jq -r '[.processes[].tag] | join(",")')"
echo "== signal"
q=$(s '{"command":["sleep","300"]}')
f2 api POST /api/sandboxes/$id/processes/$q/signal '{"signal":"KILL"}' | tail -1
sleep 1
echo "signal=$(f2 api GET "/api/sandboxes/$id/processes/$q/logs?cursor=0" | sed '$d' | jq -r '.state + ":" + (.signal // "")')"
echo "== refus"
echo "inconnu_$(f2 api GET "/api/sandboxes/$id/processes/inconnu/logs?cursor=0" | tail -1)"
echo "chemin_$(f2 api POST /api/sandboxes/$id/processes '{"id":"../x","command":["true"]}' | tail -1)"
s '{"id":"vivant","command":["sleep","60"]}' >/dev/null
echo "doublon_$(f2 api POST /api/sandboxes/$id/processes '{"id":"vivant","command":["true"]}' | tail -1)"
echo "== l'ancien exec"
echo "ancien=$(f2 run $id 'echo ancien' | head -1)"
f2 clean
```

Agent de la VM à jour. Création : 201. Première lecture : `un`, `next` 3. Suite : `deux`, `next` 8, état `exited`, code 0 ; relire depuis 0 redonne tout et la liste montre l’étiquette. `sleep 300` tué par `KILL` est `exited`. Id inconnu : 404 ; id chemin : 400 ; id vivant : 409. L’ancien exec répond.

Orchestrateur et worker d’essai à jour avec les tâches jusqu’à 8.7, image reconstruite et importée dans le pool comme au pas 5 ci-dessus, `API_HOST` (hôte:port, sans schéma) et `FIRE2_HOTE` posés, `FIRE2_TOKEN` exporté si tu n’as pas `.sandbox/token-local`, puis `source ../fire2-roadmap/outils/f2.sh`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] l’agent de la VM est le nouveau
- [ ] le processus est créé
- [ ] la première lecture rend `un` avec le curseur 3
- [ ] la suite rend `deux`, le curseur 8 et le code 0
- [ ] relire depuis 0 redonne tout et la liste montre le processus
- [ ] le signal tue le processus
- [ ] un id inconnu donne 404, un id-chemin 400, un id vivant 409, et l’ancien exec marche

<details><summary>Trois indices</summary>

1. `internal/packages/orchestrator/http.go` lignes 510 à 596 : tout ce qui précède l’appel du worker se partage.
2. Un long-poll avec `wait_ms` : la requête reste ouverte, et le contexte de la requête HTTP doit arrêter l’attente chez le worker.
3. Comment couper une chaîne d’octets UTF-8 sans casser un caractère, et quel `next` rendre ensuite ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’URL porte l’`id` du processus et pas son pid Linux, et pourquoi un second `POST` avec le même id vivant est-il refusé ?

- Un pid Linux est réutilisé : un client lent pourrait lire ou tuer le processus d’un autre.
- Un client qui n’a pas reçu la réponse d’un `POST` rejoue avec le même id : il reçoit `409` au lieu d’un second processus, puis retrouve le premier par `GET .../processes`.
- L’id choisi par le client sert de clé pour le retrouver ; l’id généré sert quand le client s’en moque.

</details>

## 8.9 Relayer l’entrée par le worker et l’API

*1 h 30 ; en option ; après 8.6, 8.8*

`POST .../stdin` (corps `{"data":"...","close":true}`, réponse `204`) écrit dans l’entrée d’un processus lancé avec `open_stdin`, et `POST .../processes` accepte `open_stdin`. Utile quand un client HTTP ou un outil MCP doit répondre à une question posée par une commande.

Après 8.6, `open_stdin` n’existe que dans l’agent : le worker ferme encore l’entrée de toute commande (`stream.CloseSend()`, `client.go:382`) et aucune route n’atteint `WriteStdin`.

### Le travail

1. Écris d’abord trois tests qui échouent, avec le faux worker (`ExecFunc` montre le modèle d’une fonction de faux appel).
   - `TestProcessStdinRouteForwardsToTheWorker` : il ne compile pas encore. Il vérifie aussi que le faux worker reçoit `open_stdin=true` quand le JSON de création le porte.
   - `TestWriteProcessStdinRefusesAnAgentWithoutTheCapability` (`runtime`) : un faux agent qui n’annonce pas `process.stdin` ; `FailedPrecondition`, sans rien envoyer.
   - `TestWorkerProcessStdinChecksTheSandboxID` (`worker`) : un id qui n’est pas un id de sandbox est refusé, comme en 8.7.
2. Fais suivre `WriteProcessStdin` dans toute la pile, comme en 8.7, d’une traite.
   - Proto : `WriteProcessStdin` dans `proto/worker/v1/worker.proto`, puis `make proto`.
   - Couches : `runtime.Client` (refus par `GetInfo` si la capacité `process.stdin` manque), `vm`, `Manager`, `WorkerService`, l’interface `SandboxManager`, `grpc_client.go` (avec `checkSandboxID`), `Client` de `internal/packages/orchestrator/grpc_client.go` et `FakeVMs`.
   - Champ `open_stdin` : il entre aussi dans `StartProcessRequest` du proto du worker et dans la signature de `runtime.Client.StartProcess` (8.7 a copié les champs avant que 8.6 le crée), comme 8.12 le fait pour `user`.
   - Ordre : fais l’interface et `FakeVMs` d’une traite ; entre les deux, le banc de divergence ne compile plus.
3. Ajoute le champ `open_stdin` au JSON de `POST .../processes` et la route `POST .../stdin`. Traduis les codes du worker comme en 8.8 : un processus fini ou adopté (`FailedPrecondition`) donne `409` avec le message.
4. Relance les paquets orchestrateur et worker, et vérifie que `go vet -tags integration ./test/divergence/` compile.

### Où regarder

- [`internal/packages/runtime/client.go:382`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L382) : `CloseSend` : le worker ferme déjà l’entrée de toute commande
- [`internal/testutil/fakeworker.go:43`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L43) : `ExecFunc` : le modèle pour la fonction du faux appel d’entrée
- [`internal/packages/worker/sandbox.go:58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L58) : `WorkerService.ExecInSandbox` : le modèle de la nouvelle méthode

Notions : Protobuf et fichier .proto.

### La preuve

```bash
echo "== la route d'entrée"
go test -count=1 -timeout 120s -v -run '^(TestProcessStdinRouteForwardsToTheWorker|TestWriteProcessStdinRefusesAnAgentWithoutTheCapability|TestWorkerProcessStdinChecksTheSandboxID)$' ./internal/packages/orchestrator/ ./internal/packages/runtime/ ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== le banc de divergence compile encore"
go vet -tags integration ./test/divergence/ 2>&1 | tail -3; echo "vet_exit=${PIPESTATUS[0]}"
```

Les trois tests passent : l’entrée écrite atteint le faux worker, `close` aussi, un agent sans `process.stdin` est refusé, l’id de sandbox est contrôlé ; le banc de divergence compile avec le nouvel appel.

- [ ] la route HTTP transmet l’entrée au worker
- [ ] un agent sans `process.stdin` est refusé par le runtime
- [ ] le worker contrôle l’id de sandbox de l’appel
- [ ] les trois paquets sont ok
- [ ] le banc de divergence compile
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `internal/packages/worker/sandbox.go:58` : la couche entre le serveur gRPC du worker et le `Manager`.
2. `FakeVMs` doit avoir le même jeu de méthodes que `SandboxManager` : le compilateur te le dit.
3. Que doit voir un client HTTP qui écrit dans un processus fini : un statut qu’il peut corriger, ou un `500` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un processus adopté après un redémarrage de l’agent rend-il `409` à l’écriture, et pas une erreur serveur ?

- L’entrée est perdue pour de bon : c’est un état du processus, pas une panne du worker.
- Le client peut agir : relancer le processus avec `open_stdin`.
- Le worker garde le code `FailedPrecondition` et son message : il ne les réinterprète pas.

</details>

## 8.10 Relayer le flux de l’agent jusqu’au worker

*1 h 30 ; en option ; après 8.7*

L’agent expose `FollowLog` (flux du serveur) et le worker le relaie par `FollowProcessLog`, sans le plafond de 4 minutes. Le serveur gRPC du worker chronomètre aussi les appels en flux. Utile quand un client veut chaque octet dès qu’il est écrit, sans relancer une lecture longue ; 8.11 en dépend.

L’appel d’exec du worker est unaire et plafonné à 4 minutes (`execTimeout`, `client.go:82`). Le serveur gRPC du worker n’a qu’un intercepteur unaire (`grpc_client.go:216`) : un appel en flux passerait à côté du chronométrage.

**Avant de commencer, parie.** Le client d’un flux part pendant que `FollowLog` attend du nouveau texte. Le processus de fond meurt-il aussi ? Qui annule quoi, dans quel ordre ?

### Le travail

1. Écris d’abord, avec `newTestClient`, les deux tests de flux de l’agent, et vois-les échouer.
   - `TestFollowLogStreamsUntilTheProcessEnds` : avec `sh -c 'echo un; sleep 1; echo deux'`, `FollowLog` depuis 0 rend des messages dont la concaténation est `un\ndeux\n`. Le dernier porte l’état `exited` et le code 0, puis le flux se ferme.
   - `TestFollowLogStopsWhenTheClientLeaves` : le client annule ; la boucle de l’agent s’arrête, le processus vit encore.
   - Attente : chaque test borne son attente (5 s au plus) et échoue au lieu d’attendre. Un flux qui ne se ferme pas bloquerait sinon `go test` jusqu’à son délai.
2. Agent : ajoute `FollowLog` (flux du serveur vers le client, mêmes champs que `ReadLog`) au proto, puis implémente-le en boucle sur la même lecture que `ReadLog`, jusqu’à la fin du processus (curseur au bout du fichier) ou jusqu’à l’annulation de `stream.Context()`. Ajoute `process.follow` à `GetInfo`.
3. Worker : ajoute `FollowProcessLog` (flux du serveur) dans `proto/worker/v1/worker.proto`, puis `make proto`. Relaie les messages sans les modifier. Ajoute l’appel à `runtime.Client` (connexion neuve, durée donnée par le contexte de l’appelant, pas par `execTimeout`), à `vm`, `Manager`, `WorkerService` (`sandbox.go`), à l’interface `SandboxManager`, à `grpc_client.go` (avec `checkSandboxID`), puis à `Client` de `internal/packages/orchestrator/grpc_client.go` (flux, sans `timedCall`) et à `FakeVMs`.
4. Ajoute `grpc.ChainStreamInterceptor` à côté de `ChainUnaryInterceptor(TimingInterceptor)` (`grpc_client.go:216`), avec le même chronométrage que `timing.go`. Les options d’authentification que l’étape 3 passe à `ServeGRPC` (`controlauth.WorkerServerOptions`, écrites en 3.6, passées à `ServeGRPC` en 3.11) contiennent déjà un intercepteur de flux, posé avec `grpc.ChainStreamInterceptor` : chaîne le tien après lui, jamais avec `grpc.StreamInterceptor`, qui paniquerait à la seconde pose.
5. Écris `TestFollowProcessLogRelaysTheAgentStream` (runtime, avec `newFakeExecSocket` : les curseurs et l’état arrivent tels que l’agent les rend), `TestStreamTimingInterceptorRecordsTheCall` (worker, modèle : `timing_test.go`) et `TestFollowProcessLogRefusesACallWithoutAToken` (worker : vrai serveur gRPC avec `controlauth.WorkerServerOptions`, un client sans jeton reçoit `Unauthenticated`). Vérifie que `go vet -tags integration ./test/divergence/` compile.

### Où regarder

- [`internal/packages/runtime/client.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L82) : `execTimeout` : 4 minutes pour tout exec
- [`internal/packages/worker/grpc_client.go:216`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L216) : le seul intercepteur du serveur gRPC est unaire
- [`internal/packages/worker/timing.go:29`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/timing.go#L29) : `TimingInterceptor` : le chronométrage à étendre aux flux
- [`internal/packages/runtime/exec_test.go:71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/exec_test.go#L71) : `newFakeExecSocket` : le faux Firecracker avec le vrai agent

Notions : Curseur de lecture.

### La preuve

```bash
echo "== flux : agent, runtime, worker"
go test -count=1 -timeout 120s -v -run '^(TestFollowLogStreamsUntilTheProcessEnds|TestFollowLogStopsWhenTheClientLeaves|TestFollowProcessLogRelaysTheAgentStream|TestStreamTimingInterceptorRecordsTheCall|TestFollowProcessLogRefusesACallWithoutAToken)$' ./internal/packages/agent/ ./internal/packages/runtime/ ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== le banc de divergence compile encore"
go vet -tags integration ./test/divergence/ 2>&1 | tail -3; echo "vet_exit=${PIPESTATUS[0]}"
```

Les cinq tests passent dans trois paquets (dont le refus d’un appel en flux sans jeton) et le banc de divergence compile avec le nouvel appel.

- [ ] le flux de l’agent rend tout puis se ferme sur l’état final
- [ ] le worker relaie le flux sans le modifier
- [ ] les cinq tests passent
- [ ] les trois paquets sont ok
- [ ] le banc de divergence compile
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `internal/packages/worker/timing.go` et `timing_test.go` : comment l’intercepteur unaire écrit son chronométrage, à refaire pour un flux.
2. gRPC : un flux du serveur vers le client, `stream.Context()` et `stream.Send`. Un `Send` bloqué se débloque quand le contexte est annulé.
3. Que se passe-t-il côté agent si le client part pendant que `FollowLog` attend ? Qui annule quoi, dans quel ordre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le flux de l’agent s’arrête-t-il quand le client part sans tuer le processus, et pourquoi le flux n’a-t-il pas le plafond de 4 minutes ?

- Le contexte du flux est annulé quand le client part : la boucle de l’agent s’arrête. Le processus appartient à l’agent, pas au flux.
- `execTimeout` borne un appel unaire qui garde toute la sortie en mémoire. Un flux ne garde rien : sa durée est celle du client.
- Le worker relaie les messages sans les modifier : le curseur reste celui de l’agent, et une reconnexion reprend sans doublon.

</details>

## 8.11 Servir le flux en SSE avec reprise

*1 h 30 ; en option ; après 8.8, 8.10*

`GET .../logs?cursor=N&follow=1` rend un flux SSE : un événement par morceau (`id:` est le curseur suivant), un commentaire de signe de vie toutes les 15 secondes, un événement `exit` à la fin. Se reconnecter avec le dernier `id` redonne la suite exacte, même après 4 minutes. Utile pour une console web, ou pour suivre sans scruter un processus qui dure plusieurs minutes.

Le flux du worker (tâche 8.10) n’arrive pas encore au client. Le serveur HTTP n’a pas de `WriteTimeout` (`cmd/api/main.go:62`), mais `timingWriter` n’expose que `Unwrap` (`timing_http.go:44`) : sans `Flush` qui traverse, rien ne part avant la fin.

### Le travail

1. Écris d’abord `TestFollowRouteResumesWithLastEventID` avec un faux worker (modèle : `ExecFunc`, `fakeworker.go:43` ; ajoute une fonction pour `FollowProcessLog`) : coupe après le 2e événement, reconnecte avec `Last-Event-ID`, les événements suivent sans doublon.
2. Avec `follow=1`, réponds en `text/event-stream`, appelle `FollowProcessLog` du worker et vide les tampons à chaque morceau.
   - Vidage : utilise `http.NewResponseController(w).Flush()`, qui traverse `timingWriter` par `Unwrap` (d’après la recherche, mesuré en local) ; `w.(http.Flusher)` échoue.
   - Reprise : lis `Last-Event-ID` si `cursor` est absent.
   - Autre domaine : ajoute `Last-Event-ID` à `AllowedHeaders` (`app.go:38`) pour qu’un navigateur d’un autre domaine puisse le renvoyer à la reconnexion. Non vérifié ici : le comportement d’un vrai navigateur. `Idempotency-Key` y entre avec l’étape 17.
   - Format : chaque morceau donne `id: <next>` et `data: {...}`.
3. Signe de vie : écris `: ka` toutes les 15 secondes sans donnée. Fin : événement `exit` avec l’état et le code, puis ferme. Une erreur après l’envoi de l’en-tête 200 devient un événement `error`, pas un statut. `Server-Timing` est écrit avec l’en-tête : il ne mesure plus la commande, note-le dans le commentaire de la route.
4. Reconstruis l’image comme au pas 5 de 8.8, import dans le pool compris (l’agent a changé en 8.10), relance worker et orchestrateur d’essai, puis lance la preuve (le second bloc dure environ 4 min 20 s).

### Où regarder

- [`internal/packages/orchestrator/timing_http.go:44`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/timing_http.go#L44) : `timingWriter` : pas de `Flush` ni de `Hijack`, seulement `Unwrap`
- [`cmd/api/main.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L62) : le serveur HTTP : pas de `WriteTimeout`
- [`internal/testutil/fakeworker.go:43`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L43) : `ExecFunc` : le modèle pour la fonction du faux flux
- [`internal/app/app.go:38`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L38) : `AllowedHeaders` du CORS : `Authorization` et `Content-Type` seulement

Notions : Server-Sent Events, Curseur de lecture.

### La preuve

```bash
echo "== test de reprise"
go test -count=1 -v -run '^(TestFollowRouteResumesWithLastEventID)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
id=$(f2 new)
s() { f2 api POST /api/sandboxes/$id/processes "$1" | sed '$d' | jq -r .id; }
p=$(s '{"command":["sh","-c","for i in 1 2 3 4 5 6; do echo ligne$i; sleep 1; done"]}')
echo "== flux coupé après 2 secondes"
F2_DELAI=2 f2 api GET "/api/sandboxes/$id/processes/$p/logs?cursor=0&follow=1" >/tmp/fire2-q8-a.txt
dernier=$(grep '^id: ' /tmp/fire2-q8-a.txt | tail -1 | cut -d' ' -f2)
echo "avant_coupure=$(grep -c '^id: ' /tmp/fire2-q8-a.txt)"
echo "reconnexion_au_curseur=$dernier"
echo "reprise_milieu=$([ -n "$dernier" ] && [ "$dernier" -gt 0 ] && [ "$dernier" -lt 42 ] && echo oui || echo non)"
F2_DELAI=20 f2 api GET "/api/sandboxes/$id/processes/$p/logs?cursor=$dernier&follow=1" >/tmp/fire2-q8-b.txt
tout=$(cat /tmp/fire2-q8-a.txt /tmp/fire2-q8-b.txt | grep -o 'ligne[0-9]' | sort)
echo "lignes=$(echo "$tout" | wc -l) distinctes=$(echo "$tout" | uniq | wc -l)"
echo "evenement_exit=$(grep -c '^event: exit' /tmp/fire2-q8-b.txt)"
echo "== commande de 4 min 20"
q=$(s '{"command":["sh","-c","sleep 260; echo fini"]}')
F2_DELAI=300 f2 api GET "/api/sandboxes/$id/processes/$q/logs?cursor=0&follow=1" >/tmp/fire2-q8-c.txt
echo "fini=$(grep -c fini /tmp/fire2-q8-c.txt) ka=$(grep -c '^: ka' /tmp/fire2-q8-c.txt)"
grep -E '^http=' /tmp/fire2-q8-c.txt
f2 clean
```

Le test de reprise passe. Premier flux : des morceaux avant la coupure, reprise au milieu du journal (octet 1 à 41 sur 42). 6 lignes reçues, 6 distinctes, aucune rejouée. L’événement `exit` termine le second flux. La commande de 260 secondes finit avec `fini` et au moins 8 signes de vie, sans coupure à 4 minutes.

Orchestrateur, worker d’essai et image à jour avec les tâches jusqu’à celle-ci (`make rootfs` refait quand l’agent change, voir le pas 5 de 8.8), `API_HOST` et `FIRE2_HOTE` posés, puis `source ../fire2-roadmap/outils/f2.sh`. Le second bloc de la preuve dure environ 4 min 20 s : lance-le sans toucher au terminal.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la reprise avec `Last-Event-ID` passe en test
- [ ] le premier flux livre des morceaux, la reprise part du milieu du journal
- [ ] aucune ligne perdue ni rejouée, et l’événement de fin arrive
- [ ] la commande de plus de 4 minutes se termine par `fini` en HTTP 200
- [ ] au moins 8 signes de vie pendant le silence

<details><summary>Trois indices</summary>

1. `http.NewResponseController` et la méthode `Flush` ; la section « Exec en flux » du doc 11 de la recherche sur `timingWriter`.
2. SSE : lignes `id:`, `event:`, `data:` séparées par une ligne vide ; une ligne qui commence par `:` est un commentaire.
3. Que se passe-t-il si le client HTTP part pendant que le flux du worker attend ? Qui annule quoi, dans quel ordre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un événement `id:` égal au curseur suivant, et pourquoi un commentaire toutes les 15 secondes ?

- `Last-Event-ID` est renvoyé par le client à la reconnexion : si l’id est le curseur, la reprise est exacte sans état côté serveur.
- Un proxy ou un équilibreur coupe un flux muet : un commentaire SSE ne change aucun événement mais garde la connexion vivante.
- Une erreur après l’en-tête 200 ne peut plus changer le statut : elle devient un événement `error` dans le flux.

</details>

## 8.12 Lancer en utilisateur normal, avec des bornes

*1 h 45 ; après 8.8*

Un processus de fond tourne par défaut sous l’utilisateur `user` (uid 1001, `HOME=/home/user`) et `"user":"root"` reste possible. L’agent refuse le 33e processus vivant et ne garde que les 64 derniers terminés.

Tout tourne en root aujourd’hui, et `/home/user` appartient à root (`install-agent.sh:106-108`). D’après la recherche, le mode « sans permission » de Claude Code refuse de tourner en root, et un processus de fond sans borne remplit le disque ou la table des processus d’une VM de 256 Mio.

### Le travail

1. Écris d’abord quatre tests, qui passent sans root.
   - Agent : `TestStartAsAnUnknownUserIsRefused` rend `InvalidArgument`, avec un message qui dit de reconstruire l’image.
   - Agent : `TestStartRefusesWhenTooManyProcessesRun` met `FIRE2_AGENT_MAX_PROCESSES` à 2 ; le 3e processus rend `ResourceExhausted`.
   - Agent : `TestFinishedProcessesAreTrimmed` met `FIRE2_AGENT_MAX_FINISHED` à 2 ; avec trois processus finis, le plus ancien est effacé, journal compris.
   - Orchestrateur, avec le faux worker : `TestProcessRouteMapsResourceExhaustedTo429`. Il verrouille un mapping déjà fait en 8.7 (`processError`) et 8.8 (pas 4), donc il est vert dès l’écriture ; seuls les tests de l’agent doivent d’abord échouer.
2. Applique le champ `user` dans l’agent : cherche l’utilisateur, pose les droits du processus et ses variables d’environnement.
   - Recherche : `os/user.Lookup`. L’agent est compilé avec `CGO_ENABLED=0` : le paquet lit `/etc/passwd` en Go pur.
   - Droits : pose `SysProcAttr.Credential` (uid, gid, groupes) et les variables `HOME`, `USER`, `LOGNAME`.
   - Défaut : `user`, réglable par `FIRE2_AGENT_DEFAULT_USER` (voir le pas 5) ; `root` explicite : rien ne change.
   - Journal : il reste ouvert par l’agent (root) et donné à la commande ; aucun `chown` du dossier d’état.
   - `exec` : il ne change pas, il reste root (8.8), et la différence se paie à deux endroits.
   - Git : il refuse un dépôt dont le propriétaire n’est pas l’utilisateur courant, même pour root (`detected dubious ownership`, code 128). Un dépôt cloné par un processus de fond se manipule par `exec` avec `runuser -l user -c 'git -C <dépôt> status'`.
   - Propriétaire : ce que `exec` crée appartient à root, et un serveur de dev lancé en fond ne peut pas y écrire (`.cache`, verrous). Fais `chown -R user:user <dossier>` après un clone ou un `npm install` par `exec`.
   - Proto : écris ces deux règles dans le commentaire du proto (non vérifié ici : `git` et `runuser` dans ton image).
3. Crée `user` à l’uid et au gid 1001 dans `rootfs/install-agent.sh`, et donne-lui `/home/user`.
   - Uid 1001 : le 1000 est sans doute pris par `ubuntu` dans une base Ubuntu 24.04. Non vérifié ici : `debugfs -R 'cat /etc/passwd' <base>`.
   - Récupération : `debugfs -R 'dump /etc/passwd <fichier>' <base>`, idem pour `/etc/group` ; ajoute sur l’hôte `user:x:1001:1001::/home/user:/bin/bash`.
   - Réécriture : dans le fichier de commandes de `debugfs -w`, `rm /etc/passwd`, `write <fichier> /etc/passwd`, puis `set_inode_field /etc/passwd mode 0100644`.
   - Dossier : passe `/home/user` à l’uid et au gid 1001 (lignes 106-108).
   - Contrôle : non vérifié ici, le résultat sur ta base ; relis-le avec `debugfs -R 'stat /etc/passwd'`.
4. Bornes : 32 processus vivants au plus par sandbox (`FIRE2_AGENT_MAX_PROCESSES`), les 64 derniers terminés gardés avec leur journal (`FIRE2_AGENT_MAX_FINISHED`), les plus anciens effacés. Traverse le champ `user` jusqu’à l’API (proto du worker, runtime, JSON de `POST .../processes`). `ResourceExhausted` arrive déjà au `429` depuis 8.7 et 8.8 : vérifie-le par le test.
5. Pose `FIRE2_AGENT_DEFAULT_USER=root` pour tous les tests existants, puis lance les paquets agent et runtime en entier.
   - Raison : les tests des tâches 8.2 à 8.7 ne donnent aucun `user`. Avec le défaut `user`, ils échouent sur ta machine (pas root, pas de `user` dans `/etc/passwd`).
   - Où : un `TestMain` dans le paquet agent (il n’en a pas) et une ligne dans celui de `runtime/client_test.go:26`.
   - Pourquoi ça marche : `root` ne pose aucun `Credential`, donc les tests tournent sans être root.
6. Reconstruis l’image comme au pas 5 de 8.8, relance worker et orchestrateur d’essai, puis lance la preuve.

### Où regarder

- [`rootfs/install-agent.sh:106`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L106) : `/home/user` appartient à root dans l’image
- [`cmd/agent/init.go:87`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L87) : `initEnv` : `HOME=/root`, `USER=root` pour toutes les commandes
- [`internal/packages/agent/state.go:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/state.go#L13) : le `cwd` par défaut `/home/user`

Notions : Processus orphelin.

### La preuve

```bash
echo "== bornes, utilisateur inconnu et 429, en local"
go test -count=1 -v -run '^(TestStartRefusesWhenTooManyProcessesRun|TestStartAsAnUnknownUserIsRefused|TestFinishedProcessesAreTrimmed|TestProcessRouteMapsResourceExhaustedTo429)$' ./internal/packages/agent/ ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== les paquets agent et runtime, en entier"
go test -count=1 ./internal/packages/agent/ ./internal/packages/runtime/ 2>&1 | grep -E '^(ok|FAIL|panic|---)'
echo "== sur une VM"
id=$(f2 new)
s() { f2 api POST /api/sandboxes/$id/processes "$1" | sed '$d' | jq -r .id; }
lire() { f2 api GET "/api/sandboxes/$id/processes/$1/logs?cursor=0&wait_ms=3000" | sed '$d' | jq -r .data | tr -d '\n'; }
echo "uid_defaut=$(lire $(s '{"command":["id","-u"]}'))"
echo "uid_root=$(lire $(s '{"command":["id","-u"],"user":"root"}'))"
echo "ecriture_home=$(lire $(s '{"command":["sh","-c","touch /home/user/q8 && echo ok || echo refuse"]}'))"
echo "ecriture_etc=$(lire $(s '{"command":["sh","-c","touch /etc/q8 2>/dev/null && echo ok || echo refuse"]}'))"
f2 run $id 'mkdir /home/user/d' >/dev/null
echo "dossier_de_root=$(lire $(s '{"command":["sh","-c","touch /home/user/d/q 2>/dev/null && echo ok || echo refuse"]}'))"
f2 run $id 'chown -R user:user /home/user/d' >/dev/null
echo "apres_chown=$(lire $(s '{"command":["sh","-c","touch /home/user/d/q 2>/dev/null && echo ok || echo refuse"]}'))"
f2 api POST /api/sandboxes/$id/processes '{"command":["true"],"user":"personne"}' | tail -1
f2 clean
```

Les quatre tests locaux passent, ainsi que tous les tests des paquets agent et runtime ; sur la VM, le défaut est l’uid 1001, `root` donne 0, l’utilisateur écrit dans son dossier et pas dans `/etc`, il ne peut pas écrire dans un dossier créé par `exec` (root) avant un `chown`, et le peut après, un utilisateur inconnu donne 400.

Orchestrateur, worker d’essai et image à jour avec les tâches jusqu’à celle-ci (`make rootfs` refait quand l’agent change, voir le pas 5 de 8.8), `API_HOST` et `FIRE2_HOTE` posés, puis `source ../fire2-roadmap/outils/f2.sh`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les quatre tests locaux passent
- [ ] les anciens tests de l’agent et du runtime passent encore avec le défaut `user`
- [ ] le paquet agent passe en entier, dans les deux blocs
- [ ] aucun échec ni panique dans les tests locaux
- [ ] le défaut est l’uid 1001
- [ ] `root` explicite donne 0
- [ ] un dossier créé par `exec` en root n’est inscriptible qu’après `chown`
- [ ] l’utilisateur écrit chez lui et pas dans `/etc`
- [ ] un utilisateur inconnu donne 400

<details><summary>Trois indices</summary>

1. `os/user.Lookup` et `syscall.Credential` ; `man 5 passwd` pour les champs de `/etc/passwd`.
2. `debugfs -R 'cat /etc/passwd' <image>` lit un fichier d’une image ext4 sans la monter ; `dump`, `rm` et `write` le remplacent.
3. Que doit faire l’agent si `user` n’existe pas dans l’image : échouer au lancement, ou lancer en root ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le journal est-il ouvert par l’agent puis donné à la commande, au lieu d’être créé par la commande sous son utilisateur ?

- Le dossier d’état reste à root : l’utilisateur ne peut ni lire ni effacer les journaux (et les `meta.json` si tu as fait l’option 8.5) des autres processus.
- Un descripteur ouvert garde son droit d’écriture après le changement d’utilisateur.
- Coût : la commande peut écrire dans son journal jusqu’à ce que l’agent voie le plafond dépassé (surveillance toutes les 100 ms, tâche 8.4).

</details>

## 8.13 Ajouter les outils MCP de processus

*1 h 30 ; après 8.8*

Le serveur MCP ajoute `start_process`, `read_process_output` et `kill_process` : un agent lance un serveur de dev en fond, relit sa sortie par curseur et le tue. Chaque appel rend la main en moins de 55 secondes, avec au plus 30 000 caractères de sortie.

L’outil MCP `exec_command` annonce « Times out after 4 minutes » (`tools.go:125`) et ne sait ni lancer en fond ni lire par morceaux : un agent ne peut donc pas garder un serveur de dev vivant.

### Le travail

1. Écris d’abord `TestProcessTools` dans `cmd/mcp/main_test.go` (modèle : `TestTools`, ligne 115, et son `fakeAPI`) : démarrer, lire à partir de `next`, tuer. Le faux serveur d’API vérifie que `max_bytes=30000` et un `wait_ms` d’au plus 25000 arrivent dans chaque lecture. Vois-le échouer.
2. Dans `cmd/mcp/client.go` (modèle : `Exec`, ligne 201), ajoute les appels HTTP des routes de la tâche 8.8 : créer, lire avec `cursor`, `wait_ms` et `max_bytes`, signaler.
3. Dans `cmd/mcp/tools.go`, ajoute `start_process`, `read_process_output` et `kill_process`, avec des lectures bornées à 30 000 caractères.
   - `start_process` : entrées `id` (la sandbox), `command`, `env`, `cwd` (défaut `/home/user`) et `timeout_s`, comme `exec_command` plus `timeout_s` ; il crée le processus, fait une seule lecture longue de 20 s par défaut et rend `process_id`, `output`, `next` et `state`.
   - `read_process_output` : entrées `id` (la sandbox), `process_id`, `cursor` et `wait_ms` (au plus 25 s) ; il rend `next` et l’état.
   - `kill_process` : entrées `id` et `process_id` ; il tue le processus.
   - Sortie : chaque lecture passe `max_bytes=30000`, donc la sortie rendue ne dépasse pas 30 000 caractères. `next` dit où reprendre, et la description dit que le reste se lit à l’appel suivant.
   - Plafond de 55 s : il vient de la recherche (Codex coupe un appel d’outil à 60 s d’après sa doc, non essayé avec un vrai client).
   - Description de `start_process` : « Défauts : 3600 s d’échéance et 16 Mio de journal ; au-delà, le processus est tué (TERM puis KILL). Passe `timeout_s` pour un serveur de dev qui doit vivre plus longtemps ».
   - Vérité des descriptions : le processus survit à l’appel, le curseur est un décalage en octets, et la sandbox meurt à son TTL avec tous ses processus (l’échéance tue la VM).
4. Garde `exec_command` pour les commandes courtes : sa description dit « pour les commandes de moins d’une minute ; au-delà, `start_process` » au lieu de « Times out after 4 minutes ». `TestTools` compte les outils (`main_test.go:124`, 5 aujourd’hui) : passe-le à 8.

### Où regarder

- [`cmd/mcp/tools.go:123`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L123) : l’outil `exec_command`, borné à 4 minutes (ligne 125)
- [`cmd/mcp/client.go:201`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L201) : le client HTTP de `exec` à étendre
- [`cmd/mcp/main_test.go:115`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main_test.go#L115) : `TestTools` : le modèle du test des outils, qui compte 5 outils

Notions : Curseur de lecture.

### La preuve

```bash
echo "== outils MCP"
go test -count=1 -v -run '^(TestProcessTools|TestTools)$' ./cmd/mcp/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

`TestProcessTools` passe (démarrer, lire par curseur, tuer) et `TestTools` passe avec huit outils.

- [ ] les outils MCP démarrent, lisent par curseur et tuent
- [ ] la liste des outils est à jour
- [ ] le paquet MCP est ok
- [ ] aucun test ne tombe, aucun panic

<details><summary>Trois indices</summary>

1. `cmd/mcp/tools.go` pour le style des descriptions d’outils ; `cmd/mcp/main_test.go` pour `fakeAPI` et `call`.
2. Le curseur est un décalage en octets : l’outil le rend tel que l’API l’a donné, sans le recalculer.
3. Comment un agent distingue-t-il « le processus tourne mais n’écrit rien » de « le processus est fini » dans la réponse ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `read_process_output` rend-il `next` et l’état, et pas seulement du texte ?

- `next` est le curseur à renvoyer à l’appel suivant : l’agent de dev ne perd ni ne rejoue rien entre deux lectures.
- Sans l’état, il ne distingue pas « le processus tourne mais n’écrit rien » de « le processus est fini ».
- La description de l’outil doit dire que la sandbox et ses processus meurent à l’échéance du TTL : l’agent planifie en conséquence.

</details>

## 8.14 Un client en ligne de commande et la démo

*1 h 45 ; démo de l’étape ; après 8.8, 8.12*

`fire2 exec`, `fire2 logs` et `fire2 kill` pilotent les processus de fond. Deux boucles `sh` écrivent en fond sous un `sh` chef, leur sortie se relit par curseur après avoir coupé le client, tuer le chef seul les laisse écrire et tuer le groupe n’en laisse aucune.

Sans client en ligne de commande, chaque essai de processus de fond passe par `curl` et `jq`. Et rien ne montre encore de bout en bout que le kill du groupe atteint les enfants d’un `sh`, ce que la tâche 8.3 ne teste qu’en local.

**La démo.** Lance deux boucles `sh` en fond sous un `sh` chef dans une sandbox, coupe le client, relis seulement la suite depuis le curseur, tue le chef seul (les deux boucles écrivent encore), puis tue le groupe : plus aucun processus ne reste et le journal ne grandit plus. Montrable en une minute.

### Le travail

1. Dans `cmd/fire2` (créé à l’étape 7 avec `doctor`), ajoute `fire2 exec [--detach] [--tag T] [--user U] [--timeout 3600s] <sandbox> -- cmd args...`.
   - Options : elles vont avant `<sandbox>`, car le paquet `flag` s’arrête au premier argument qui n’est pas une option.
   - Attaché : démarre un processus et suit la sortie par lectures longues répétées (`wait_ms`, tâche 8.8), chacune repartant du `next` de la précédente. Affiche la sortie et sort avec le code de la commande.
   - Coupure du client : elle ne tue pas le processus ; le client affiche `process=<id>` et la commande de reprise.
   - `--detach` : affiche seulement `process=<id>` sur stdout et rend la main.
2. Configuration : le client lit `API_HOST` (hôte:port, sans schéma, comme `f2.sh`) et le jeton dans `FIRE2_TOKEN` (il ne lit pas `.sandbox/token-local` : la preuve exporte la variable depuis ce fichier). `fire2 doctor` n’en lit aucun (il ne contrôle que la machine) : c’est la première configuration réseau de `cmd/fire2`.
3. Ajoute `fire2 logs [--cursor N] [--follow] [--wait 3s] <sandbox> <id>` (la sortie va sur stdout telle quelle : le curseur est le nombre d’octets déjà vus ; `--follow` relance la lecture longue jusqu’à l’état `exited`) et `fire2 kill [--signal TERM] [--leader-only] <sandbox> <id>`.
4. La démo n’a besoin que de `sh`, que l’image a sûrement : deux boucles qui écrivent un compteur par seconde, sans serveur ni python3. Elles tournent sous un `sh` chef, pour que le groupe ait deux enfants, et la commande porte un mot repère (`q8demo`) pour les retrouver dans `/proc`.
5. Lance la démo. Elle lit le journal par curseur sans trou ni doublon, tue le chef seul (les deux boucles écrivent encore), puis le groupe (plus rien ne s’écrit), et attend la fin du nettoyage avant de compter ce qui reste sur le worker.

### Où regarder

- [`cmd/mcp/client.go:201`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L201) : un client HTTP de l’API à imiter : jeton, erreurs, JSON

Notions : Curseur de lecture, Groupe de processus.

### La preuve

```bash
export FIRE2_TOKEN=${FIRE2_TOKEN:-$(cat .sandbox/token-local 2>/dev/null)}
echo "== démo"
rm -f /tmp/fire2-q8
go build -o /tmp/fire2-q8 ./cmd/fire2 && echo "build=ok"
f2 inv avant
id=$(f2 new)
p=$(/tmp/fire2-q8 exec --detach --tag boucles "$id" -- sh -c ': q8demo; i=0; while :; do i=$((i+1)); echo a$i; sleep 1; done & j=0; while :; do j=$((j+1)); echo b$j; sleep 1; done & wait' | sed -n 's/^process=//p')
echo "boucles_lancees=$([ -n "$p" ] && echo oui || echo non)"
timeout 3 /tmp/fire2-q8 logs --follow "$id" "$p" >/tmp/fire2-q8-vu.txt
nb=$(wc -c </tmp/fire2-q8-vu.txt)
sleep 3
/tmp/fire2-q8 logs --cursor "$nb" --wait 3s "$id" "$p" >/tmp/fire2-q8-suite.txt
cat /tmp/fire2-q8-vu.txt /tmp/fire2-q8-suite.txt | grep '^a' | awk '{ if (substr($0,2)+0 != NR) bad=1 } END { print "suite_continue=" ((bad || NR < 4) ? "non" : "oui") " lignes_a=" NR }'
echo "suite_apres_coupure=$(grep -c '^a' /tmp/fire2-q8-suite.txt)"
echo "== kill du chef seul, puis du groupe"
compte() { f2 run $id 'grep -l "[q]8demo" /proc/[0-9]*/cmdline 2>/dev/null | wc -l' | head -1; }
taille() { /tmp/fire2-q8 logs --cursor 0 "$id" "$p" | wc -c; }
/tmp/fire2-q8 kill --leader-only "$id" "$p"
sleep 1
echo "apres_chef=$(compte)"
t1=$(taille); sleep 3; t2=$(taille)
echo "ecrit_apres_chef=$([ "$t2" -gt "$t1" ] && echo oui || echo non)"
/tmp/fire2-q8 kill "$id" "$p"
sleep 1
echo "survivants=$(compte)"
t1=$(taille); sleep 3; t2=$(taille)
echo "journal_fige=$([ "$t2" = "$t1" ] && echo oui || echo non)"
echo "etat_final=$(f2 api GET "/api/sandboxes/$id/processes/$p/logs?cursor=0" | sed '$d' | jq -r .state)"
f2 clean
f2 inv apres
```

Boucles lancées. Journal lu en deux fois, coupure au milieu : `a1`, `a2`, `a3`... sans trou ni doublon, avec de nouvelles lignes ensuite. Après `--leader-only`, les deux boucles vivent et le journal grandit. Après le kill du groupe : zéro processus repère, journal figé, état `exited`. Après l’attente du nettoyage, aucun résidu sur l’hôte.

- Orchestrateur, worker d’essai et image à jour avec les tâches jusqu’à celle-ci (`make rootfs` refait quand l’agent change, voir le pas 5 de 8.8, import dans le pool compris).
- `API_HOST` (hôte:port, sans schéma) et `FIRE2_HOTE` posés, puis `source ../fire2-roadmap/outils/f2.sh`.
- Exporte `export FIRE2_TOKEN=${FIRE2_TOKEN:-$(cat .sandbox/token-local)}` : le binaire en ligne de commande ne lit pas `.sandbox/token-local`.
- Compile avec `go build` à l’étape 7, comme `fire2 doctor`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le client se compile
- [ ] les boucles de fond sont lancées
- [ ] la lecture en deux fois ne rejoue ni ne perd aucune ligne
- [ ] la suite après la coupure contient de nouvelles lignes
- [ ] le chef seul laisse les deux boucles écrire, le groupe entier les tue et fige le journal
- [ ] l’hôte ne garde aucun résidu

<details><summary>Trois indices</summary>

1. `cmd/fire2` de l’étape 7 : la structure des sous-commandes de `doctor` ; `cmd/mcp/client.go` pour l’adresse, le jeton et l’API.
2. Le curseur est le nombre d’octets déjà reçus : `wc -c` sur ce que le client a écrit suffit à reprendre exactement.
3. Qui est le chef du groupe quand le serveur est lancé sous `sh -c '... & ... & wait'`, et qui sont ses membres ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi couper `fire2 exec` ne tue-t-il pas le processus, alors que couper `POST /exec` le tue ?

- `POST /exec` lie la commande au flux : le contexte annulé traverse le worker jusqu’à l’agent. Les processus de fond appartiennent à l’agent, pas au client.
- Deux modes se distinguent : l’exec court (mort avec le client) et le processus (le client se reconnecte avec son curseur).
- À l’échéance du TTL, la VM est tuée : tous les processus et leur journal meurent avec elle, ce que l’outil MCP doit dire.
- Avec `--leader-only`, seul le `sh` chef meurt : les deux boucles restent dans le groupe et continuent d’écrire, et le kill du groupe les attrape ensuite même si le chef est parti.

</details>

## Les mots de cette étape

- **Curseur de lecture** : Le curseur est la position, en octets, dans le journal. Le client rend le dernier `next` reçu et ne reçoit que la suite : rejouer la même lecture donne les mêmes octets, sans doublon ni trou.
- **Groupe de processus** : Un processus lancé avec `Setpgid` est le chef d’un groupe que ses enfants rejoignent. `kill(-pgid, signal)` envoie le signal à tout le groupe. Un enfant qui appelle `setsid` en sort. ([source](https://man7.org/linux/man-pages/man2/setpgid.2.html))
- **Long-poll** : Une requête de long-poll reste ouverte jusqu’à ce qu’il y ait quelque chose à rendre ou que le délai (`wait_ms`) passe. C’est plus simple qu’un flux et ça passe partout : curl, proxys, outils MCP.
- **Processus orphelin** : Quand un processus meurt, ses enfants vivants sont adoptés par le processus numéro 1 de la machine, ici l’init de la VM. Il ramasse leur statut de fin sans le garder : leur code de sortie est perdu pour tout autre. ([source](https://man7.org/linux/man-pages/man7/credentials.7.html))
- **Protobuf et fichier .proto** : Le fichier `.proto` décrit les messages et les appels gRPC, et `make proto` en génère le code Go. Un numéro de champ ne se réutilise jamais : un vieux programme lirait mal un message récent. ([source](https://protobuf.dev/programming-guides/proto3/))
- **Server-Sent Events** : Une réponse HTTP qui ne se termine pas, faite d’événements texte (`id:`, `event:`, `data:`). À la reconnexion le client renvoie `Last-Event-ID`. Une ligne qui commence par `:` est un commentaire, utile comme signe de vie. ([source](https://html.spec.whatwg.org/multipage/server-sent-events.html))
- **Tube (pipe)** : Un tube est un canal : ce qu’on écrit d’un côté sort de l’autre. Le lecteur voit la fin de fichier quand plus aucun écrivain ne le tient ouvert, y compris quand le seul écrivain meurt. ([source](https://man7.org/linux/man-pages/man7/pipe.7.html))
- **Zombie** : Un zombie est un processus fini dont le parent n’a pas lu le statut. Il garde son pid et répond encore à `kill(pid, 0)` : son état est `Z` dans `/proc/<pid>/stat`.
