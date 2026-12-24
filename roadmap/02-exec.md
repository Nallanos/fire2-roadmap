<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 2. Un exec qui rend la main

[Feuille de route](../ROADMAP.md#étape-2-un-exec-qui-rend-la-main) · [avant : 1. Une licence, une CI et aucune adresse de production](01-vitrine.md) · [après : 3. Fermer le plan de contrôle](03-porte.md)

Aujourd’hui une sortie d’exec de plus de 4 Mio donne un `500` alors que la commande a tourné, et `sh -c 'sleep 6 & echo hi'` ne rend la main qu’après 6 s parce que un processus descendant (le petit-fils du shell) garde le tube ouvert. L’échéance d’une sandbox est `created_at + ttl` (`ttl` : durée de vie en secondes) et aucune route ne la change. Ces trois défauts, et le 503 du premier exec (tâche 2.7), se voient dès le premier usage par un agent, et chaque étape suivante se mesure et se prouve avec des exec : ils passent avant le reste. Le correctif de l’agent vit dans le rootfs, l’image doit donc aussi être reconstruite et importée.

**À la fin** : fire2 rend la main quand une commande laisse un processus derrière elle, annonce une sortie tronquée au lieu de répondre `500`, et laisse prolonger la vie d’une sandbox, et ne dit `running` que quand un exec marche tout de suite.

**Si tu t’arrêtes ici** : Un exec qui ne casse plus sur une sortie volumineuse ni sur un processus de fond, un banc daté pour comparer les étapes suivantes, et une route pour garder une sandbox en vie.

| Tâche | Durée |
|---|---|
| [2.1 Mesurer le démarrage et l’exec](#21-mesurer-le-démarrage-et-lexec) | 1 h 30 |
| [2.2 Plafonner la sortie dans le client du worker](#22-plafonner-la-sortie-dans-le-client-du-worker) | 1 h 30 |
| [2.3 Annoncer la troncature dans l’API](#23-annoncer-la-troncature-dans-lapi) | 1 h 45 |
| [2.4 Rendre la main malgré un processus de fond](#24-rendre-la-main-malgré-un-processus-de-fond) | 1 h 45 |
| [2.5 Reconstruire et déployer le rootfs](#25-reconstruire-et-déployer-le-rootfs) | 1 h 15 |
| [2.6 Une date d’expiration en base](#26-une-date-dexpiration-en-base) | 1 h 30 |
| [2.7 Ne dire running que si l’agent répond](#27-ne-dire-running-que-si-lagent-répond) | 1 h 30 |
| [2.8 Prolonger le TTL, puis la démo](#28-prolonger-le-ttl-puis-la-démo) | 1 h 45 |

## 2.1 Mesurer le démarrage et l’exec

*1 h 30 ; après 1.9*

`go run ./cmd/fire2-bench -n 15` imprime trois lignes (`create_ms`, `exec_ms` avec p50, p95 et n, puis `premier_exec_503`) et écrit un JSON daté dans `docs/mesures/`, que tu commites.

Sans chiffre de départ, tu ne sauras pas si un changement d’agent ou d’image ralentit quelque chose. Les mesures actuelles viennent de descriptions de PR (3 à 15 essais, une machine chargée) et aucun résultat n’est versionné dans le dépôt.

**Avant de commencer, parie.** Avant de lancer : écris deux nombres, `create_ms` p50 et `exec_ms` p50 sur ton worker d’essai. Le seul repère publié est la PR 27, 450 ms du lancement de Firecracker au premier exec, sans orchestrateur ni base.

### Le travail

1. Crée `cmd/fire2-bench/main.go` avec les options `-n` (15 par défaut) et `-machine` (une phrase libre sur ton worker d’essai, recopiée dans le JSON).
   - Configuration : il lit `API_HOST` et le jeton comme `f2.sh` (`FIRE2_TOKEN`, sinon `.sandbox/token-local`).
   - Refus : il refuse un `API_HOST` vide ou égal à `PROD_API_HOST`, lue dans l’environnement puis dans `.env` (même règle que `f2.sh` depuis la tâche 1.3, qui a retiré cette variable de `make/sandbox.mk`).
   - Test : ajoute un petit test qui vérifie ce refus.
2. Pour chaque essai : `POST /api/sandboxes`, puis `true` en exec jusqu’à la première réussite (réessaie sur 503, abandonne après 60 s). Ce temps, du début du POST à la première commande réussie, est `create_ms`. Un second `true` chronométré donne `exec_ms`. Compte les essais dont le premier `true` a rendu au moins un 503 : c’est `premier_exec_503`.
3. Supprime la sandbox et attends que `GET /api/sandboxes/{id}` rende un état terminal (`stopped`, `failed` ou `cleaned_up`) ou un 404, avec une borne de 60 s, avant l’essai suivant, pour que deux essais ne se chevauchent pas. Un essai raté (création refusée, 60 s sans exec) est compté dans `echecs`, jamais retiré des chiffres, et le programme sort avec un code non nul.
4. Calcule p50 et p95 au rang le plus proche (indice `ceil(p * n) - 1` dans la série triée) et imprime `create_ms p50=… p95=… n=…` puis `exec_ms p50=… p95=… n=…`, en millisecondes entières. `n` est le nombre d’essais réussis. Imprime ensuite `premier_exec_503=N`, avec N le nombre d’essais, pas le nombre de réponses.
5. Commite d’abord `cmd/fire2-bench`, puis lance-le sur ton worker d’essai ; le programme écrit lui-même `docs/mesures/AAAA-MM-JJ-<7 premiers caractères du commit>.json`, que tu commites ensuite.
   - `dirty` : calculé au démarrage, vrai si `git status --porcelain --untracked-files=no` n’est pas vide. Seuls les fichiers suivis comptent : `docs/mesures/` et tes fichiers locaux non suivis ne le rendent pas vrai. Il doit valoir `false`.
   - Clés : `date` (RFC 3339 en UTC, par exemple 2026-12-24T19:02:11Z), `commit` (`git rev-parse HEAD`), `dirty`, `echecs`, `premier_exec_503`, `machine`, `go`.
   - Séries : pour `create_ms` et `exec_ms`, un objet `{p50, p95, n, brut}`.
   - Suite : les étapes 14 et 17 étendront ce format.

### Où regarder

- [`test/divergence/bench_test.go:22`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/bench_test.go#L22) : un autre banc : l’orchestrateur seul, avec des faux workers, 40 essais
- [`internal/packages/orchestrator/http.go:510`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510) : le handler d’exec : ce que traverse chaque appel de `exec_ms`
- [`make/sandbox.mk:17`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L17) : où `PROD_API_HOST` était défini avant la tâche 1.3 : le banc la lit maintenant dans `.env`

Notions : p50 et p95.

### La preuve

```bash
echo "== mesure"
go run ./cmd/fire2-bench -n 15
echo "== fichier daté"
f=$(ls -t docs/mesures/*.json | head -n1)
jq -r '"date=\(.date) commit=\(.commit[0:7]) n=\(.create_ms.n) echecs=\(.echecs) dirty=\(.dirty)"' "$f"
```

Deux lignes de mesure avec n=15 et la ligne `premier_exec_503`, puis la ligne lue dans le JSON qui vient d’être écrit : une date, 7 caractères de commit, 15 essais, 0 échec, arbre propre.

Ton orchestrateur et ton worker d’essai tournent, `API_HOST` et `FIRE2_HOTE` sont posés, `f2.sh` est chargé.

- [ ] create_ms est mesuré sur 15 essais
- [ ] exec_ms est mesuré sur 15 essais
- [ ] un JSON daté, avec le commit, zéro échec et un arbre propre, a été écrit
- [ ] aucune erreur de programme

<details><summary>Trois indices</summary>

1. Regarde `test/divergence/bench_test.go` : il calcule déjà des p50 et p95 (sur 40 essais, avec des faux workers). Ouvre aussi le handler d’exec dans `internal/packages/orchestrator/http.go` pour voir ce qu’un exec traverse.
2. Rang le plus proche : trie la série, prends l’élément d’indice `ceil(p × n) - 1`. Un 503 juste après le create vient de l’agent qui n’écoute pas encore (non vérifié sur une vraie VM) : la tâche 2.7 s’en occupe, ici tu le comptes seulement.
3. Que vaut le p95 quand n = 15 ? Et qu’est-ce qui change dans tes chiffres si tu laisses un essai raté hors du calcul ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Avec 15 essais, que vaut ton p95, et que peut-il te dire ?

- Au rang le plus proche, `ceil(0,95 × 15)` = 15 : le p95 est le maximum de la série, donc un seul essai lent le fait bouger.
- La recherche ne publie pas de p99 sous 100 essais et lit le p95 à partir de 100 : ici le p50 et la série brute sont les chiffres utiles.
- Un essai raté retiré du calcul embellit le résultat : il se compte dans `echecs`.

</details>

## 2.2 Plafonner la sortie dans le client du worker

*1 h 30 ; après 1.9*

`Client.Exec` garde au plus 1 Mio par flux et dit qu’il a coupé : `runtime.ExecResponse` porte `StdoutTruncated` et `StderrTruncated`. `TestExecCapsTheOutput`, écrit avant le correctif et vu rouge, passe au vert.

Aujourd’hui le worker concatène toute la sortie en mémoire et la renvoie en un seul message gRPC. Au-delà de 4 Mio le client de l’orchestrateur refuse le message (limite par défaut de gRPC, `ResourceExhausted` reproduit à la main pendant la recherche avec 5 Mio), l’API répond `500 failed to execute command in sandbox`, et la commande a pourtant tourné. Aucun test du dépôt ne couvre ce cas.

### Le travail

1. Écris le test d’abord, dans `internal/packages/runtime/exec_test.go` : `TestExecCapsTheOutput` se sert de `newFakeExecSocket`, lance `sh -c 'head -c 6291456 /dev/zero; head -c 6291456 /dev/zero >&2'` et exige que `len(res.Stdout)` et `len(res.Stderr)` soient chacun sous 4 Mio (`4<<20`). Message d’échec : `t.Fatalf("defaut: 6 Mio recus")`. Lance-le : il doit échouer avec ce message, pas par une faute de compilation ni une panique. Ne commite pas le rouge.
2. Dans `Client.Exec` de `internal/packages/runtime/client.go`, garde au plus 1 Mio par flux (une constante nommée). Après le plafond, continue de lire le flux de l’agent sans rien garder et marque le flux comme tronqué : si le worker cessait de lire, l’agent finirait par bloquer sur son envoi, donc la commande aussi. Non vérifié ici : une coupe au milieu d’un caractère UTF-8 laisse un U+FFFD final dans le JSON, accepte-le.
3. Ajoute `StdoutTruncated` et `StderrTruncated` à `runtime.ExecResponse` et remplis-les dans cette boucle.
4. Ajoute à `TestExecCapsTheOutput` l’assertion que les deux drapeaux valent `true`, puis relance-le : il passe au vert.
5. Lance `go test ./internal/packages/runtime ./internal/packages/sandboxmgr ./internal/packages/worker` : les champs ajoutés ne cassent rien. L’API ne les expose pas encore, c’est la tâche suivante.

### Où regarder

- [`internal/packages/runtime/client.go:341`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L341) : `Exec` : la boucle `Recv` qui accumule
- [`internal/packages/runtime/exec_test.go:71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/exec_test.go#L71) : `newFakeExecSocket` : le vrai agent derrière un faux vsock

Notions : Limite de 4 Mio de gRPC.

### La preuve

```bash
echo "== plafond de sortie"
go test -count=1 -v -run 'TestExecCapsTheOutput' ./internal/packages/runtime 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== paquets voisins"
go test -count=1 ./internal/packages/runtime ./internal/packages/sandboxmgr ./internal/packages/worker 2>&1 | grep -E '^(ok|FAIL)'
```

Le test du plafond passe, puis les paquets runtime, sandboxmgr et worker restent verts.

- [ ] la sortie est plafonnée et les drapeaux sont posés
- [ ] les trois paquets passent
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Lis la boucle de `Client.Exec` dans `internal/packages/runtime/client.go` (autour de la ligne 390) et la structure `ExecResponse` juste au-dessus.
2. La limite de 4 Mio est celle de `MaxCallRecvMsgSize`, par message. Deux flux plafonnés à 1 Mio tiennent largement dedans.
3. Si le worker cesse de lire, que fait `Send` côté agent ? Et que devient la commande ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le worker continue-t-il de lire le flux de l’agent après le plafond, au lieu de s’arrêter ou de fermer le flux ?

- gRPC a un contrôle de flux : si le worker ne lit plus, `Send` finit par bloquer côté agent, et avec lui l’écriture de la commande.
- Fermer le flux annule son contexte, et l’agent tue alors la commande : le plafond servirait à punir au lieu d’annoncer.
- Le coût de lire sans garder est un peu de CPU et de bande passante vsock, pas de mémoire.
- Garder la tête est le choix simple ; la fin de la sortie (où `npm test` met ses erreurs) viendra avec le journal à curseur de l’étape 8.

</details>

## 2.3 Annoncer la troncature dans l’API

*1 h 45 ; après 2.2*

Une commande qui écrit 6 Mio rend `200` avec au plus 1 Mio par flux, et la réponse de l’API dit `stdout_truncated: true`. L’outil MCP `exec_command` rend au plus 30000 caractères par flux, début et fin gardés, et le dit.

Sans le champ, un client ne sait pas qu’il lit une sortie coupée. Le serveur MCP est le chemin d’un agent : un client MCP qui reçoit 1 Mio de texte dans un résultat d’outil le paie en contexte (non vérifié ici : Claude Code écrit dans un fichier les résultats d’outil de plus de 50000 caractères).

### Le travail

1. Ajoute `StdoutTruncated` et `StderrTruncated` à `sandboxmgr.ExecResponse` et recopie-les dans `firecrackerVM.Exec` (`internal/packages/sandboxmgr/vm.go`).
2. Dans `proto/worker/v1/worker.proto`, ajoute deux champs `bool` (numéros 4 et 5) à `ExecInSandboxResponse`, lance `make proto` (il télécharge `protoc` et `protoc-gen-go`), puis `git diff --stat gen/` : seuls les champs ajoutés doivent changer. Commite les fichiers de `gen/` (ils sont dans le dépôt). Remplis les champs dans `ExecInSandbox` de `internal/packages/worker/grpc_client.go`.
3. Dans `execResponse` de `internal/packages/orchestrator/http.go`, ajoute `stdout_truncated` et `stderr_truncated`, toujours présents (`false` quand rien n’est coupé). Écris `TestExecRouteReportsTruncatedOutput` dans `http_exec_test.go` : un faux worker répond tronqué, le JSON de l’API le dit.
4. Dans `execResult` de `cmd/mcp/client.go`, ajoute les deux mêmes champs. Dans le handler d’`exec_command` (`cmd/mcp/tools.go`), coupe chaque flux à 30000 caractères (des runes, pas des octets) en gardant le début et la fin, avec au milieu une ligne qui dit combien de caractères manquent, et pose le drapeau du flux. Une phrase dans la description de l’outil dit que la sortie peut être coupée et que le drapeau le signale.
5. Écris `TestExecCommandTrimsLongOutput` dans `cmd/mcp/main_test.go` : le faux serveur répond une sortie de 100000 caractères pour un identifiant à part (sur le modèle de `booting`), l’outil rend moins de 31000 caractères avec `stdout_truncated` à `true`, et une sortie courte (`echo hi`) reste intacte avec le drapeau à `false`.
6. Lance `go test ./...` : le reste reste vert.

### Où regarder

- [`internal/packages/sandboxmgr/state.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/state.go#L75) : `ExecResponse` du gestionnaire
- [`proto/worker/v1/worker.proto:83`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L83) : `ExecInSandboxResponse`
- [`internal/packages/orchestrator/http.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L82) : `execResponse`, la réponse de l’API
- [`internal/packages/orchestrator/http_exec_test.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L114) : un test de route avec faux worker, à imiter
- [`cmd/mcp/tools.go:123`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L123) : l’outil `exec_command` : où couper la sortie
- [`cmd/mcp/client.go:74`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L74) : `execResult` : la forme du résultat de l’outil

Notions : Limite de 4 Mio de gRPC.

### La preuve

```bash
echo "== la route annonce la troncature"
go test -count=1 -v -run 'TestExecRouteReportsTruncatedOutput' ./internal/packages/orchestrator 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== l'outil MCP coupe et le dit"
go test -count=1 -v -run 'TestExecCommandTrimsLongOutput' ./cmd/mcp 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== le reste du dépôt n'a pas bougé"
go test -count=1 ./internal/packages/runtime ./internal/packages/agent ./internal/packages/worker ./internal/packages/sandboxmgr 2>&1 | grep -E '^(ok|FAIL)'
```

Le test de route et le test de l’outil MCP passent, et les paquets voisins restent verts.

- [ ] la route annonce la troncature et l’outil MCP coupe la sortie
- [ ] orchestrator, cmd/mcp et les paquets voisins passent
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Lis `execResponse` dans `http.go` et le handler d’exec, à côté, pour voir comment il remplit la réponse.
2. Un champ proto `bool` absent d’un message vaut `false` : la valeur par défaut protège les anciens clients.
3. Quels fichiers de `gen/` `make proto` réécrit-il, et lesquels de ces changements ne sont pas tes deux champs ? Pour l’outil MCP : qu’est-ce qui compte pour un agent dans une longue sortie, le début, la fin, ou les deux ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `stdout_truncated` est-il toujours dans la réponse, `false` compris, au lieu d’être omis quand rien n’est coupé ?

- Un champ absent est ambigu : sortie complète, ou serveur qui ne connaît pas le champ.
- Un client qui lit `.stdout_truncated` obtient `false` ou `true`, jamais `null` à tester.
- Le plafond de 1 Mio est un contrat visible : un agent sait qu’il doit relire autrement une sortie plus grosse.
- Le plafond du worker (1 Mio) protège gRPC ; celui de l’outil MCP (30000 caractères) protège le contexte de l’agent, et les deux restent distincts.

</details>

## 2.4 Rendre la main malgré un processus de fond

*1 h 45 ; après 1.9*

`ExecStart` rend la main environ une seconde après la fin de la commande même si un processus descendant (le petit-fils du shell) tient le tube, ne tue pas ce processus de fond, et tue tout le groupe quand le délai tombe. Les tests de ces trois comportements, écrits avant le correctif, passent du rouge au vert.

Aujourd’hui `exec.CommandContext` ne tue que le premier processus et `Wait` attend la fermeture du tube : `sh -c 'sleep 6 & echo hi'` rend la main après 6,03 s (mesure de la recherche), et après le délai de 4 minutes ou le départ du client, la commande continue dans la VM et le handler de l’agent reste bloqué jusqu’à la fin du dernier enfant. Aucun test du dépôt ne couvre ces cas.

**Avant de commencer, parie.** Avant le correctif, `sh -c 'sleep 6 & echo hi'` rend la main après 6,03 s et `sleep 6 > /dev/null 2>&1 &` après 14 ms (mesures de la recherche). Avec `WaitDelay` à 1 s, en combien de temps le premier rend-il la main, et avec quel code de sortie ?

### Le travail

1. Écris d’abord deux tests dans `internal/packages/agent/service_test.go`, avec l’assistant `run`.
   - `TestExecReturnsWhenABackgroundProcessKeepsTheOutputOpen` : `sh -c 'sleep 6 & echo hi'` rend la main en moins de 3 s, avec `hi\n` et le code 0.
   - `TestExecTimeoutKillsTheWholeProcessGroup` : un contexte de 1 s (`context.WithTimeout`) et `sh -c 'sleep 37 & sleep 38'`, en appelant `NewAgentService().ExecStart` toi-même, car `run` n’accepte pas de contexte.
   - Délai de garde : `ExecStart` doit rendre la main en moins de 3 s ; lance-le dans une goroutine avec un délai de garde.
   - Processus vivants : aucun `sleep 37` ni `sleep 38` ne doit rester. Lis `/proc/*/cmdline` et l’état dans `/proc/*/stat` (un zombie, Z, compte comme mort) ; un nettoyage de test tue ce qui reste.
   - Messages : chaque échec dit `defaut:` suivi de la cause (attente trop longue, processus encore vivants).
2. Lance les deux : chacun doit échouer avec un message `defaut:`, pas par une faute de compilation ou une panique. Avant le correctif, le second échoue sur le délai de garde, car `sh` reste en place avec un processus de fond (essayé ici avec dash) : le délai ne tue que `sh`, les `sleep` gardent le tube. Ne commite pas le rouge.
3. Dans `createCommandContext` (`internal/packages/agent/service.go`), mets la commande dans son propre groupe de processus (`SysProcAttr.Setpgid`), règle `cmd.Cancel` pour envoyer `SIGKILL` au groupe entier (le pid négatif) et `cmd.WaitDelay` à 1 s, en constante nommée.
4. Dans `ExecStart`, traite `exec.ErrWaitDelay` comme une fin normale avec le code 0.
   - Cause : Go rend cette erreur quand le processus est sorti sans erreur mais qu’un processus descendant tient encore le tube. Sans ce cas, `hi` reviendrait avec une erreur interne.
   - Délai tombé : `Wait` rend l’erreur de sortie du processus tué (`signal: killed`) et non `ErrWaitDelay`, d’après la doc de `Cmd.Cancel`. Non essayé ici : vérifie-le avec le second test.
5. Une fin normale ne tue pas le groupe : `npm run dev &` doit survivre à l’appel qui l’a lancé, on ne tue le groupe qu’au délai ou à l’annulation. Écris `TestExecLeavesABackgroundProcessRunning` : après le retour de `sh -c 'sleep 5 & echo $! > <fichier>'`, le pid lu dans le fichier est vivant (un nettoyage le tue). Lance les trois tests puis la suite du paquet.
6. Écris le contrat dans le commentaire de `ExecStart` : délai ou annulation = `SIGKILL` du groupe, fin normale = rien de tué, sortie fermée après 1 s pour un processus de fond.
   - Non vérifié ici : un processus de fond qui écrit sur la sortie après la fermeture du tube reçoit `SIGPIPE` (signal d’une écriture sur un tube que personne ne lit) et meurt, sauf s’il l’ignore.
   - Journal : l’étape 8 donne un journal à ce processus.
   - Essais : redirige la sortie de ce processus vers `/dev/null` dans tes essais.

### Où regarder

- [`internal/packages/agent/service.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45) : la création de la commande, sans groupe ni `WaitDelay`
- [`internal/packages/agent/service_test.go:14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service_test.go#L14) : l’assistant `run` à réutiliser pour tes tests
- [`internal/packages/agent/service.go:54`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L54) : `ExecStart` : où `Run` rend son erreur
- [`internal/packages/agent/grpc_server.go:37`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L37) : le handler `Exec` qui appelle `ExecStart`
- [`internal/packages/runtime/exec_test.go:299`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/exec_test.go#L299) : le test d’annulation de bout en bout, à ne pas casser

Notions : Groupe de processus, WaitDelay (os/exec).

### La preuve

```bash
echo "== les trois comportements"
go test -count=1 -v -run 'TestExecReturnsWhenABackgroundProcessKeepsTheOutputOpen|TestExecTimeoutKillsTheWholeProcessGroup|TestExecLeavesABackgroundProcessRunning' ./internal/packages/agent 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== les deux paquets en entier, sans le tag"
go test -count=1 ./internal/packages/agent ./internal/packages/runtime 2>&1 | grep -E '^(ok|FAIL)'
```

Les trois tests passent, puis les paquets agent et runtime passent en entier (le test d’annulation du runtime aussi).

- [ ] les trois tests de comportement passent
- [ ] agent et runtime passent en entier
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Lis `ExecStart` dans `internal/packages/agent/service.go` et l’assistant `run` de `service_test.go` pour écrire tes tests ; dans la documentation de `os/exec`, les champs `Cancel` et `WaitDelay` de `exec.Cmd` ; dans `syscall`, `SysProcAttr.Setpgid`.
2. Quand `cmd.Stdout` n’est pas un `*os.File`, `os/exec` fabrique un tube et une goroutine de copie, et `Wait` attend la fin de cette copie. `Setpgid` fait de la commande le chef d’un groupe que ses enfants héritent ; `kill` avec un pid négatif signale tout ce groupe.
3. Quel descripteur le `sleep` lancé en arrière-plan hérite-t-il de `sh`, et pourquoi la redirection vers `/dev/null` change-t-elle tout ? Que renvoie `Wait` quand le processus est sorti mais qu’un processus descendant tient encore le tube, et comment le distingues-tu d’un vrai échec ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `cmd.Cancel` vise le groupe (`-pid`) et non le seul processus, et pourquoi la fin normale de la commande ne tue-t-elle pas le groupe ?

- `kill(pid)` ne touche que `sh` : ses enfants `sleep` continuent et gardent le tube ouvert, que `os/exec` copie dans une goroutine dont `Wait` attend la fin.
- `kill(-pgid)` atteint tout le groupe, que `Setpgid` a créé pour la commande.
- Un serveur de dev lancé en arrière-plan par un script doit survivre à l’appel : tuer le groupe à chaque fin le casserait.
- Le délai et l’annulation sont des demandes d’arrêt : là, on tue tout.

</details>

## 2.5 Reconstruire et déployer le rootfs

*1 h 15 ; après 2.3, 2.4*

Ton worker d’essai démarre ses VM avec le nouvel agent, et l’API et le worker d’essai tournent avec le plafond de sortie. Une sandbox neuve rend la main sur `sleep 60 & echo hi`.

L’agent vit dans le rootfs (`/usr/local/bin/fire2-agent`, PID 1, le premier processus de la VM), pas dans le worker : le correctif de la tâche 2.4 n’existe dans aucune VM tant que l’image n’est pas reconstruite. Le pool dm-thin importe l’image une seule fois et chaque sandbox en est un snapshot, donc copier le fichier ne suffit pas.

### Le travail

1. Copie le `rootfs.ext4` de `FIRECRACKER_IMAGE_DIR` (ton worker d’essai) en `~/base.ext4`, puis lance `make rootfs ROOTFS_BASE=~/base.ext4`.
   - Résultat : la cible compile l’agent statique (`make agent`) puis écrit `dist/rootfs.ext4`. Le script refuse un agent qui n’est pas statique.
   - Rejeu : `install-agent.sh` retire l’ancien agent et son unité avant d’écrire les nouveaux (`rootfs/install-agent.sh:84-95`), donc il se rejoue sur une image déjà installée. Lecture du code, non essayé.
   - Image perdue : repars de l’Ubuntu 24.04 de Firecracker avec systemd, non versionnée dans le dépôt.
2. Pose-la sur ton worker d’essai avec `~/fire2-essai.sh` (1.8) : il copie `dist/rootfs.ext4` dans le dossier d’images, puis le rôle l’importe dans le pool et redéploie le worker, qui porte le plafond de sortie des tâches précédentes.
3. Vérifie l’import : `f2h /usr/local/sbin/fire2-thinpool-import-base` répond `unchanged`, car le rôle vient d’importer cette image (`imported` veut dire qu’il ne l’avait pas fait). Les sandboxes déjà lancées gardent l’ancien agent : supprime tes sandboxes d’essai (`f2 clean`).
4. Relance l’API d’essai avec `bash ~/fire2-api-essai.sh` (1.7).
   - API : le script (écrit en 1.7) lit `.env`, remplace l’API en cours et la reconstruit depuis ton clone. Elle tourne avec le code des tâches 2.2 à 2.4, et `curl -s localhost:8081/health` répond.
   - Garde : tout se passe sur ta machine d’essai, ne lance ni `make ansible-deploy` ni une cible `*-prod`.
5. Crée une sandbox et lance la preuve. Si `ms` dépasse une minute, l’ancien agent tourne encore : revois les pas 1 à 3.

### Où regarder

- [`Makefile:126`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L126) : la cible `rootfs` : agent statique puis `install-agent.sh`
- [`rootfs/install-agent.sh:17`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L17) : ce que le script ajoute à l’image de base
- [`ansible/roles/fire2_worker/tasks/thinpool.yml:66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/thinpool.yml#L66) : l’import du rootfs comme volume de base du pool
- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L20) : la comparaison du sha256 : `unchanged` ou `imported`

Notions : Rootfs (image disque racine), Volume de base dm-thin.

### La preuve

```bash
id=$(f2 new)
echo "== exec avec un processus de fond"
f2 ms f2 run "$id" 'sleep 60 & echo hi'
echo "== le processus de fond vit encore"
f2 run "$id" 'grep -lx sleep /proc/[0-9]*/comm >/dev/null && echo fond=vivant || echo fond=mort'
echo "== image importée"
[ "$(f2h /usr/local/sbin/fire2-thinpool-import-base)" = unchanged ] && echo base_a_jour=oui || echo base_a_jour=non
f2 rm "$id"
```

`hi` revient en quelques secondes au plus (l’ancien agent attendrait la fin du `sleep 60`), le `sleep` tourne encore, et l’import de l’image ne trouve plus rien à faire.

Les pas 1 à 4 sont faits : image reconstruite, importée, API et worker d’essai relancés, anciennes sandboxes supprimées.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la commande rend sa sortie et son code, vite
- [ ] le processus de fond n’a pas été tué
- [ ] l’image du pool est celle que tu viens de construire

<details><summary>Trois indices</summary>

1. Lis `thinpool.yml` et le script `fire2-thinpool-import-base` : comparaison du sha256, identifiant du nouveau volume, suppression de l’ancien.
2. Un snapshot dm-thin est indépendant de son origine une fois pris.
3. Quel fichier lit le worker pour créer une sandbox, et quel fichier le pool a-t-il importé ? Sont-ils le même après ta copie ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une sandbox créée avant l’import garde-t-elle l’ancien agent, et que devient une création qui tombe pendant l’import ?

- Chaque sandbox est un snapshot dm-thin du volume de base : une fois pris, il ne dépend plus de son origine.
- Importer une image neuve crée un nouveau volume de base et supprime l’ancien : les snapshots existants continuent de marcher.
- Une création qui tombe pendant le changement peut échouer sur l’identifiant supprimé, et le retry de l’orchestrateur retombe sur la nouvelle base.

</details>

## 2.6 Une date d’expiration en base

*1 h 30 ; après 1.9*

La table `sandboxes` a une colonne `expires_at`, l’API la renvoie, et le reaper lit cette colonne au lieu de `created_at + ttl`.

L’échéance se recalcule à chaque passage du reaper avec `created_at + ttl` (`ttl` : la durée de vie en secondes) : on ne peut pas la repousser sans réécrire l’une de ces deux valeurs. Un agent qui travaille 2 h sur une sandbox de 1 h perd son état, et la pause des étapes suivantes aura besoin d’une échéance qui bouge.

### Le travail

1. Test rouge d’abord, dans `reap_sandbox_test.go` (tag `integration`, Docker requis) : `TestReapSandbox_ExpiresAtDecides` crée une sandbox dont `created_at + ttl` est passé mais dont `expires_at` est dans une heure (un `UPDATE` direct dans le test) et vérifie qu’un passage du reaper ne la réclame pas. Il compile mais échoue : la colonne `expires_at` n’existe pas, c’est le rouge.
2. Écris `internal/db/migrations/015_sandbox_expires_at.sql` au même format (`-- migrate:up`, `-- migrate:down`) que `012_sandbox_liveness.sql` : ajoute la colonne sans contrainte, remplis-la avec `created_at` plus le `ttl` borné comme le fait le reaper (3153600000 s au plus), puis pose `NOT NULL`.
3. Ajoute `ExpiresAt time.Time` (`json:"expires_at"`) à `Sandbox` dans `model.go`, et la colonne dans toutes les requêtes de `repository_postgres.go` (les `SELECT`, les `RETURNING`) et dans `scanSandbox`. `Create` calcule `expires_at` depuis `CreatedAt` et `TTL` quand `ExpiresAt` est vide, avec le même plafond : un `ttl` de 9e18 secondes ferait déborder `time.Duration`, borne donc le nombre de secondes d’abord.
4. Dans `ClaimTTLExpired` (`repository_reconcile.go`), remplace la condition par `expires_at <= now()` et mets à jour le commentaire de l’interface (`repository_postgres.go:30`). Dans `event_repository_test.go`, ajoute `expires_at` (`NOW() + interval '1 hour'`) à l’`INSERT INTO sandboxes` écrit en SQL brut : sans valeur, la colonne `NOT NULL` fait échouer `TestEventRepository_CreateSandboxEvent`. Les fausses implémentations de `Repository` embarquent l’interface : elles compilent encore.
5. Applique la migration avec `make sandbox-migrate`, puis relance l’API d’essai avec `bash ~/fire2-api-essai.sh` (écrit en 1.7, il lit le même `.env`).
   - `DATABASE_URL` : le `.env` de 1.7 la porte, avec `?sslmode=disable` (sans quoi dbmate refuse un Postgres sans TLS). Vérifie qu’elle vise la base de ton orchestrateur d’essai, jamais la production : la seule garde de la cible est `DATABASE_URL` non vide (`make/sandbox.mk:26`).
   - `DBMATE_NO_DUMP_SCHEMA=true` : sans cette variable, dbmate écrit `db/schema.sql` dans ton clone et l’arbre n’est plus propre.
   - Entre les deux commandes : une création faite par l’ancienne version échoue (colonne `NOT NULL` sans valeur). C’est acceptable avec un seul orchestrateur, à prévoir autrement avec plusieurs.
6. Lance `go test -tags integration` sur `./internal/packages/sandbox` et `./internal/packages/orchestrator` en entier : `TestReapSandbox_TTLIsInSeconds` reste vert, le nouveau test aussi.

### Où regarder

- [`internal/packages/sandbox/repository_reconcile.go:78`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L78) : `ClaimTTLExpired` : la condition à changer
- [`internal/packages/sandbox/repository_postgres.go:79`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L79) : `Create`, et les listes de colonnes autour
- [`internal/packages/sandbox/repository_postgres.go:250`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L250) : `scanSandbox`
- [`internal/packages/sandbox/model.go:20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/model.go#L20) : la structure `Sandbox`
- [`internal/db/migrations/012_sandbox_liveness.sql:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/012_sandbox_liveness.sql#L1) : une migration à imiter
- [`internal/packages/orchestrator/reap_sandbox_test.go:182`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox_test.go#L182) : le test de TTL existant, à garder vert
- [`internal/packages/orchestrator/event_repository_test.go:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_repository_test.go#L24) : un `INSERT` SQL brut dans `sandboxes`, à compléter

Notions : Reaper, TTL.

### La preuve

```bash
echo "== suites d'intégration en entier"
go test -tags integration -count=1 ./internal/packages/orchestrator ./internal/packages/sandbox 2>&1 | grep -E '^(ok|FAIL)'
echo "== reaper : expires_at décide"
go test -tags integration -count=1 -v -run 'TestReapSandbox_ExpiresAtDecides|TestReapSandbox_TTLIsInSeconds' ./internal/packages/orchestrator 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== API d'essai : expires_at = created_at + ttl"
id=$(f2 new '{"runtime":"node","ttl":600}')
b=$(f2 api GET /api/sandboxes/$id | head -n1)
c=$(date -d "$(jq -r .created_at <<<"$b")" +%s); e=$(date -d "$(jq -r .expires_at <<<"$b")" +%s)
echo "duree_s=$((e - c))"
f2 rm "$id"
```

Les paquets orchestrator et sandbox passent en entier, les deux tests du reaper passent, et une sandbox de 600 s a une `expires_at` située 600 s après sa `created_at`.

La migration 015 est appliquée à la base de ton orchestrateur d’essai et l’API relancée. Docker tourne (les tests d’intégration démarrent un Postgres).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les deux tests du reaper passent
- [ ] orchestrator et sandbox passent en entier, puis le sous-ensemble
- [ ] l’API renvoie une échéance 600 s après la création
- [ ] aucun échec

<details><summary>Trois indices</summary>

1. Ouvre `ClaimTTLExpired` dans `repository_reconcile.go` et la liste de colonnes de `Create` : tu changes les deux, plus `scanSandbox`.
2. Pour une colonne `NOT NULL` sur une table pleine : ajoute-la nullable, remplis-la, puis pose la contrainte. Dans quel ordre, et pourquoi pas en une seule instruction ?
3. Que fait `make_interval` d’un `ttl` énorme, et que ferait `time.Duration` en Go avec le même nombre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi stocker l’échéance au lieu de continuer à calculer `created_at + ttl`, et que devient le champ `ttl` ?

- Prolonger veut dire changer une valeur : avec `created_at + ttl`, il faudrait réécrire `created_at` (qui sert aussi à trier) ou falsifier `ttl`.
- Une seule colonne indexable dit quand la sandbox meurt, pour le reaper comme pour l’API et, plus tard, pour la pause.
- `ttl` reste la dernière durée demandée ; ce n’est plus lui qui décide.
- Le plafond de 3153600000 s protège l’`interval` SQL et, en Go, `time.Duration`.

</details>

## 2.7 Ne dire running que si l’agent répond

*1 h 30 ; après 2.1*

Une sandbox n’est annoncée `running` que quand un exec marche tout de suite : le banc de 2.1 imprime `premier_exec_503=0` sur 50 créations, et deux tests de la fonction d’attente sont passés du rouge au vert.

Aujourd’hui `running` vient de l’état de Firecracker (`waitRunning`), pas de l’agent : la recherche relève qu’un exec lancé trop tôt rend 503, avec encore environ 300 ms d’écart après les PR 25 à 27 (`recherche/33-performance-mesures.md`, non revu sur une vraie VM). Un agent qui crée puis exécute reçoit un 503 qu’il ne sait pas distinguer du 503 de capacité (`http.go:143` et `http.go:237`).

**Avant de commencer, parie.** Sur 50 créations suivies d’un exec immédiat, combien rendent 503 au premier exec avant ton correctif : aucune, quelques-unes, la plupart ? Écris ton chiffre avant de lancer le banc.

### Le travail

1. Lis `firecrackerVM.Create` : `running` vient de `waitRunning`, qui interroge Firecracker et rien d’autre. Lis `Client.Exec` pour voir ce qu’un exec fait quand l’agent n’écoute pas encore sur le vsock (le canal entre l’hôte et la VM), puis `execHTTPError` pour voir où `Unavailable` devient 503.
2. Mesure avant de changer : lance `go run ./cmd/fire2-bench -n 50` sur ton worker d’essai et note `premier_exec_503`. Si c’est déjà 0, le défaut ne se voit pas sur ta machine : fais quand même les pas suivants, le test garde la propriété.
3. Écris d’abord les tests, dans `internal/packages/sandboxmgr/vm_test.go`, à côté des `TestWaitRunning*`, puis lance-les sans commiter le rouge.
   - Coquille : ajoute `waitAgent(ctx, sonde, gone, timeout, poll)` qui ne fait rien et rend `nil` (`sonde` : `func(context.Context) error`), pour que les tests compilent et échouent.
   - `TestWaitAgentRetriesUntilTheAgentAnswers` : une sonde qui échoue trois fois puis réussit ; exige 4 appels, message `defaut: N appels, 4 attendus`.
   - `TestWaitAgentGivesUpAfterTheTimeout` : une sonde qui échoue toujours, délai de 20 ms ; exige une erreur qui contient celle de la sonde, message `defaut: pas d'erreur`.
   - Rouge : les tests échouent par `defaut:`, pas par une faute de compilation.
4. Écris `waitAgent` sur le modèle de `waitRunning` : un essai par `poll`, arrêt si la VM disparaît (`gone`), au délai ou à l’annulation, et la dernière erreur de la sonde dans l’erreur rendue. Pose le délai dans une constante nommée à côté de `bootTimeout`.
5. Dans `firecrackerVM.Create`, appelle `waitAgent` juste après `waitRunning`, avec une sonde qui lance par `f.client.Exec` une commande sans effet, `/bin/true` (chemin absolu, l’agent n’a peut-être pas de `PATH` : non vérifié sur l’image), sous un contexte de quelques secondes par essai. Marque l’étape avec `rec.Mark("wait_agent")`. Un agent qui ne répond jamais fait échouer la création, comme un boot raté.
6. Relance les deux tests (verts) et `go test ./internal/packages/sandboxmgr ./internal/packages/worker`. Redéploie le worker d’essai avec `~/fire2-essai.sh` (1.8), puis relance le banc : la preuve est ce nouveau `premier_exec_503`.

### Où regarder

- [`internal/packages/sandboxmgr/vm.go:337`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L337) : `Create` : `waitRunning` est le seul rendez-vous avant `running`
- [`internal/packages/sandboxmgr/vm.go:386`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L386) : `waitRunning` : la forme à reprendre pour `waitAgent`
- [`internal/packages/runtime/client.go:341`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L341) : `Client.Exec` : le dial vsock et l’ouverture du flux, où l’agent absent se voit
- [`internal/packages/orchestrator/http.go:614`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L614) : `Unavailable` devient 503 `sandbox unavailable`
- [`internal/packages/sandboxmgr/vm_test.go:17`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm_test.go#L17) : `TestWaitRunningReturnsOnceRunning` : un test de même forme

Notions : Prêt ou seulement démarré, vsock.

### La preuve

```bash
echo "== 50 créations, premier exec tout de suite"
go run ./cmd/fire2-bench -n 50 2>&1 | grep -E '^(create_ms|premier_exec_503)'
echo "== tests de la fonction d'attente"
go test -count=1 -v -run 'TestWaitAgentRetriesUntilTheAgentAnswers|TestWaitAgentGivesUpAfterTheTimeout' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL)'
```

50 créations réussies, aucun premier exec en 503, et les deux tests de la fonction d’attente passent.

Le worker d’essai tourne avec le code de cette tâche (pas 6). Le banc dure plusieurs minutes : chaque essai attend la fin du nettoyage de la précédente.

- [ ] 50 créations ont réussi
- [ ] aucun premier exec n’a rendu 503
- [ ] les deux tests de la fonction d’attente passent
- [ ] aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. `waitRunning` et ses tests dans `vm_test.go` : ta fonction a la même forme, avec une sonde à la place de l’état de Firecracker. Lis aussi `Client.Exec` pour voir ce que rend un exec quand personne n’écoute.
2. L’état `Running` de Firecracker dit que la VM a démarré, pas que PID 1 a lancé l’agent ni qu’il écoute sur le vsock.
3. Que doit faire la sonde si l’agent répond mais que la commande rend un code non nul ? Et combien de temps laisser à un seul essai, sachant que le dial peut attendre sa poignée de main ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi attendre l’agent dans `Create` du worker plutôt que laisser le client réessayer sur 503, et qu’est-ce que ça coûte ?

- Le 503 veut dire deux choses (pas de capacité, agent pas prêt) : un client ne peut pas savoir s’il doit réessayer.
- Après la sonde, `running` a une seule définition pour l’API, l’outil MCP et les bancs.
- Le create dure plus longtemps (la recherche estime environ 300 ms, déduction), mais le temps jusqu’au premier exec ne change pas.
- Un agent qui ne répond jamais fait échouer la création au lieu d’annoncer `running` à tort.

</details>

## 2.8 Prolonger le TTL, puis la démo

*1 h 45 ; démo de l’étape ; après 2.5, 2.6, 2.7*

`POST /api/sandboxes/{id}/timeout` repousse l’échéance à maintenant plus `ttl`, refuse proprement ce qui ne va pas, et le reaper laisse la sandbox prolongée tranquille.

Sans prolongation, une sandbox meurt à l’heure pile même quand l’agent travaille encore dedans : aucune route ne change l’échéance. E2B fait de `POST /sandboxes/{id}/timeout` une prolongation qui repart de maintenant, et les snapshots auront besoin de cette échéance modifiable.

**La démo.** Une sandbox rend 64 Mio de sortie tronqués et annoncés, `sh -c 'sleep 60 & echo hi'` rend la main, et une sandbox prolongée vit encore après le passage du reaper pendant que sa jumelle, non prolongée, est arrêtée.

### Le travail

1. Tests du dépôt d’abord (`repository_test.go`, tag `integration`) : prolonger une sandbox `running` donne `expires_at` proche de maintenant plus `ttl`, même si `created_at` est vieux ; une sandbox `cleanup_pending`, ou encore `running` mais déjà échue, n’est pas modifiée.
2. Ajoute au dépôt une méthode `ExtendExpiry` faite d’un seul `UPDATE` gardé par `WHERE id = $1 AND status = 'running' AND expires_at > now()`.
   - Effet : il pose `ttl` et `expires_at = now() + ttl`, et rend la ligne, ou aucune ligne.
   - Concurrence : si le reaper a déjà pris la ligne, il y a 0 ligne ; si l’`UPDATE` la verrouille en premier, le reaper la saute (`FOR UPDATE SKIP LOCKED`).
3. Dans `Routes()` de `http.go`, à côté de `exec`, ajoute `r.Post("/{id}/timeout", h.setTimeout)`. Corps `{"ttl":900}`. Le handler charge la sandbox et vérifie son propriétaire comme `exec` (404 sinon), appelle `ExtendExpiry` et répond `200` avec la sandbox complète, donc `expires_at`.
4. Fais rendre ces erreurs à la route : `400` pour un JSON invalide ou un `ttl` hors de 1 à 3153600000, `404` pour une sandbox inconnue ou d’un autre compte, `409` quand `ExtendExpiry` ne trouve pas de ligne.
   - `409` : la sandbox est arrêtée ou échue.
   - Jamais de `500` pour ces trois cas.
   - Test : écris `TestSetTimeoutRoute` dans un fichier de test de `internal/packages/orchestrator`, avec de fausses implémentations du dépôt, sur le modèle de `http_exec_test.go`.
   - Couverture : le `200` avec `expires_at`, le `400`, le `404` et le `409`.
5. Relance l’API d’essai avec `SANDBOX_REAPER_INTERVAL=10s bash ~/fire2-api-essai.sh` (écrit en 1.7), puis lance la démo.
   - Intervalle : la démo attend 70 s pour laisser passer le reaper (une minute par défaut, `SANDBOX_REAPER_INTERVAL`). Avec l’intervalle par défaut, la marge est de quelques secondes.
   - Volume : elle envoie 64 Mio au lieu des 6 Mio de 2.2, car le plafond de 1 Mio doit tenir sur la sortie que vise le critère 4 de la recherche 80 §4. Le cas « connexion réutilisée » de ce critère n’est pas prouvé ici.
   - Non vérifié ici : le passage jusqu’à `stopped`, que le contrôle accepte aussi sous la forme `cleanup_pending`.

### Où regarder

- [`internal/packages/orchestrator/http.go:58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L58) : les routes de sandbox : ajoute la tienne ici
- [`internal/packages/orchestrator/http.go:510`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510) : le handler d’exec : l’ordre des contrôles à reprendre
- [`internal/packages/sandbox/repository_postgres.go:140`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L140) : `UpdateStatus` : un `UPDATE` gardé qui rend la ligne ou rien
- [`internal/packages/sandbox/repository_reconcile.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L75) : `FOR UPDATE SKIP LOCKED` : ce que le reaper fait d’une ligne verrouillée
- [`internal/app/config.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L114) : `SANDBOX_REAPER_INTERVAL`

Notions : Reaper, TTL.

### La preuve

```bash
echo "== route de la prolongation (faux dépôt)"
go test -count=1 -v -run 'TestSetTimeoutRoute' ./internal/packages/orchestrator 2>&1 | grep -E '^(--- |ok|FAIL)'
st() { f2 api GET /api/sandboxes/$1 | head -n1 | jq -r .status; }
id=$(f2 new)
echo "== 64 Mio de sortie"
r=$(f2 api POST /api/sandboxes/$id/exec '{"command":["sh","-c","yes x | head -c 67108864"]}')
echo "exec64_http=$(printf %s "$r" | tail -n1)"
echo "${r%http=*}" | jq -r '"stdout_octets=\(.stdout|length) stdout_tronque=\(.stdout_truncated)"'
echo "== processus de fond"
f2 ms f2 run "$id" 'sleep 60 & echo hi'
echo "== erreurs"
echo "ttl0=$(f2 api POST /api/sandboxes/$id/timeout '{"ttl":0}' | tail -n1)"
echo "inconnue=$(f2 api POST /api/sandboxes/00000000-0000-0000-0000-000000000000/timeout '{"ttl":60}' | tail -n1)"
f2 rm "$id"
for _ in $(seq 60); do case "$(st $id)" in stopped|failed|cleaned_up|"") break;; esac; sleep 1; done
echo "== prolongation"
a=$(f2 new '{"runtime":"node","ttl":20}')
b=$(f2 new '{"runtime":"node","ttl":20}')
sleep 12
exp=$(f2 api POST /api/sandboxes/$b/timeout '{"ttl":90}' | head -n1 | jq -r .expires_at)
echo "expires_dans=$(( $(date -d "$exp" +%s) - $(date +%s) ))s"
sleep 70
echo "temoin=$(st $a) prolonge=$(st $b) exec=$(f2 run $b 'echo vivant' | head -n1)"
echo "arretee=$(f2 api POST /api/sandboxes/$a/timeout '{"ttl":60}' | tail -n1)"
f2 clean
```

Le test de route passe, la sortie de 64 Mio revient en `200` sous 4 Mio et annoncée tronquée, `hi` revient vite, 400 puis 404 puis 409 pour les trois erreurs, l’échéance prolongée tombe environ 90 s après l’appel, la jumelle est arrêtée et la sandbox prolongée tourne encore et répond.

- Migration 015 appliquée, API d’essai relancée avec la route.
- Worker d’essai de capacité d’au moins 3 : la suppression laisse la sandbox `cleanup_pending`, comptée par la capacité, d’où l’attente de `stopped` dans la démo.
- Worker d’essai avec le plafond de sortie et l’attente de l’agent de la tâche 2.7, rootfs de la tâche 2.5 importé.
- La démo garde deux sandboxes en parallèle et dure environ deux minutes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la route de prolongation passe ses tests (200, 400, 404, 409)
- [ ] 64 Mio produits, moins de 4 Mio rendus, troncature annoncée
- [ ] la sortie de 64 Mio rend 200, pas 500
- [ ] l’exec rend sa sortie, son code et vite malgré `sleep 60 &`
- [ ] la prolongation repart de maintenant : environ 90 s
- [ ] la jumelle est arrêtée, la prolongée tourne et répond
- [ ] ttl:0 donne 400
- [ ] une sandbox inconnue donne 404
- [ ] une sandbox arrêtée donne 409

<details><summary>Trois indices</summary>

1. Regarde `UpdateStatus` dans `repository_postgres.go` : un `UPDATE` gardé par un `WHERE` rend la ligne ou aucune ligne, et c’est ce que tu veux pour `ExtendExpiry`.
2. `FOR UPDATE SKIP LOCKED` dans `claimToCleanupSuffix` : le reaper saute une ligne qu’un autre verrouille. Ton `UPDATE` pose ce verrou.
3. Que se passe-t-il si tu lis `status`, puis écris `expires_at` dans deux requêtes, et que le reaper passe entre les deux ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la prolongation repart-elle de maintenant, et pourquoi un seul `UPDATE` conditionnel plutôt qu’un `SELECT` puis un `UPDATE` ?

- Repartir de maintenant donne un sens simple (« encore 15 minutes à partir de maintenant »), comme `setTimeout` chez E2B ; repartir de l’ancienne échéance ferait dépendre le résultat d’un état que l’appelant ne voit pas.
- Avec deux requêtes, le reaper peut réclamer la sandbox entre elles : on prolongerait une sandbox qui part déjà au nettoyage.
- Un `UPDATE` gardé par `status = 'running' AND expires_at > now()` tranche en une instruction, verrou de ligne compris : 0 ligne veut dire 409.

</details>

## Les mots de cette étape

- **Groupe de processus** : Un groupe de processus rassemble un processus et ses descendants. `kill(-pgid, SIGKILL)` envoie le signal à tout le groupe, pas seulement au chef. `Setpgid` fait de la commande le chef d’un groupe neuf.
- **Limite de 4 Mio de gRPC** : Un client gRPC refuse par défaut un message reçu de plus de 4 Mio (`MaxCallRecvMsgSize`) et répond `ResourceExhausted`. Le worker renvoie la sortie d’un exec en un seul message : au-delà, l’API répond 500.
- **p50 et p95** : Le p50 est la valeur du milieu d’une série triée, le p95 celle sous laquelle tombent 95 % des essais. Avec 15 essais, le rang du p95 est le 15e : c’est le maximum, un seul essai lent le déplace.
- **Prêt ou seulement démarré** : Firecracker passe à `Running` quand la VM a démarré. L’agent, lui, est un programme lancé par le système invité : il n’écoute sur le vsock qu’un peu plus tard, et un exec envoyé avant échoue.
- **Reaper** : Le reaper est une tâche périodique de l’orchestrateur (une minute par défaut, `SANDBOX_REAPER_INTERVAL`) qui passe en `cleanup_pending` les sandboxes dont l’échéance est passée, puis lance leur nettoyage.
- **Rootfs (image disque racine)** : Le rootfs est l’image disque (un fichier ext4, un système de fichiers Linux) que la VM monte comme racine `/`. fire2 l’importe dans le pool dm-thin et chaque sandbox démarre sur un instantané de ce volume. L’agent de fire2 y est installé : un changement de l’agent n’arrive dans les VM qu’avec une nouvelle image.
- **TTL** : Time to live : la durée de vie demandée à la création d’une sandbox, en secondes. Le reaper arrête la sandbox quand elle est écoulée.
- **Volume de base dm-thin** : Le worker importe `rootfs.ext4` une fois dans le pool dm-thin comme volume de base, et chaque sandbox reçoit un snapshot de ce volume. Une sandbox déjà créée ne voit pas une image importée après elle.
- **vsock** : Un vsock est un canal de socket entre l’hôte et une VM, sans réseau. Firecracker le montre côté hôte comme un socket Unix : l’hôte écrit `CONNECT <port>` et Firecracker relie la connexion à ce que la VM écoute sur ce port. fire2 s’en sert pour parler à l’agent. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md))
- **WaitDelay (os/exec)** : Par défaut `cmd.Wait` attend que les tubes de sortie soient fermés, donc qu’un processus descendant qui les a hérités soit sorti. `cmd.WaitDelay` borne cette attente et `Wait` rend alors `exec.ErrWaitDelay`. ([source](https://pkg.go.dev/os/exec#Cmd))
