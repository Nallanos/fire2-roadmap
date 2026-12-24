<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 10. Des fichiers, et aucun secret dans la VM

[Feuille de route](../ROADMAP.md#étape-10-des-fichiers-et-aucun-secret-dans-la-vm) · [avant : 9. Une image de dev et des tailles](09-image.md) · [après : 11. Installable par un inconnu](11-install.md)

Un agent de dev ne peut pas travailler sur un dépôt avec ce que fire2 offre : l’exec rend du texte (U+FFFD pour les octets qui ne sont pas de l’UTF-8), l’hôte ne peut rien lui envoyer sur stdin, et donner un jeton passe par le champ `env`, donc par le client, et pour un agent MCP (Model Context Protocol, le protocole par lequel un agent appelle des outils) par le contexte du modèle. Cette étape vient avant le premier snapshot gardé : un snapshot copie toute la mémoire, donc un secret qui entre dans la VM y reste.

**À la fin** : fire2 laisse un agent lire, écrire et lister des fichiers, passer un secret à une seule commande et pousser une branche par MCP et rendre l’adresse qui ouvre la pull request, avec un jeton de poussée qui reste sur l’hôte.

**Si tu t’arrêtes ici** : Un agent de dev fait un travail complet sur un dépôt par MCP, et un balayage dit si un secret traîne dans les fichiers et les processus de la VM : c’est le point d’arrêt avant les snapshots, avec la liste de ce que le balayage ne voit pas.

| Tâche | Durée |
|---|---|
| [10.1 Lire un fichier en morceaux de 32 Kio](#101-lire-un-fichier-en-morceaux-de-32-kio) | 1 h |
| [10.2 Écrire un fichier sans jamais le laisser à moitié](#102-écrire-un-fichier-sans-jamais-le-laisser-à-moitié) | 1 h 45 |
| [10.3 Faire passer la lecture jusqu’au worker](#103-faire-passer-la-lecture-jusquau-worker) | 2 h |
| [10.4 Lire un fichier par l’API (GET)](#104-lire-un-fichier-par-lapi-get) | 1 h 30 |
| [10.5 Écrire un fichier par l’API (PUT)](#105-écrire-un-fichier-par-lapi-put) | 1 h 30 |
| [10.6 Lister un dossier par l’API](#106-lister-un-dossier-par-lapi) | 1 h 15 |
| [10.7 Supprimer un fichier ou un dossier par l’API](#107-supprimer-un-fichier-ou-un-dossier-par-lapi) | 1 h 15 |
| [10.8 Extraire et empaqueter un dossier dans l’agent](#108-extraire-et-empaqueter-un-dossier-dans-lagent) | 1 h 45 |
| [10.9 Faire passer l’archive jusqu’à l’API](#109-faire-passer-larchive-jusquà-lapi) | 1 h 30 |
| [10.10 Donner les fichiers à l’agent par MCP](#1010-donner-les-fichiers-à-lagent-par-mcp) | 1 h 30 |
| [10.11 Un secret qui n’entre que dans l’enfant](#1011-un-secret-qui-nentre-que-dans-lenfant) | 1 h 30 |
| [10.12 Un coffre, des noms et un masque](#1012-un-coffre-des-noms-et-un-masque) | 1 h 30 |
| [10.13 Pousser un patch vers un dépôt nu depuis l’hôte](#1013-pousser-un-patch-vers-un-dépôt-nu-depuis-lhôte) | 1 h 45 |
| [10.14 Brancher la poussée sur l’API et le jeton](#1014-brancher-la-poussée-sur-lapi-et-le-jeton) | 1 h 45 |
| [10.15 Chercher un canari dans toute la VM](#1015-chercher-un-canari-dans-toute-la-vm) | 1 h 30 |
| [10.16 Un agent de dev travaille de bout en bout](#1016-un-agent-de-dev-travaille-de-bout-en-bout) | 1 h 45 |

## 10.1 Lire un fichier en morceaux de 32 Kio

*1 h ; après 8.14, 9.14*

L’agent de la VM lit un fichier et le rend sur un flux gRPC en morceaux d’au plus 32 Kio, sans le charger en entier, y compris un fichier de `/proc` dont la taille déclarée est 0.

Aujourd’hui un agent ne lit un fichier que par `exec`, dont la sortie est du texte : les octets qui ne sont pas de l’UTF-8 reviennent en U+FFFD. Un binaire n’arrive donc jamais intact. Cette tâche pose la brique la plus basse, dans la VM, sans toucher à l’hôte.

**Avant de commencer, parie.** Un fichier de `/proc` comme `/proc/self/status` a une taille de 0 pour `stat`. Ton `ReadFile` en rend combien d’octets : 0, ou plusieurs centaines ?

### Le travail

1. Dans `proto/agent/v1/agent.proto`, ajoute à `AgentService` une méthode `ReadFile`. La requête porte le chemin en `bytes` (un nom de fichier Linux n’est pas forcément de l’UTF-8, et un champ `string` le refuserait) et un `offset` ; la réponse est un flux de messages `bytes data`. Lance `make proto`.
2. Écris trois tests d’abord, dans `internal/packages/agent/grpc_server_test.go`, avec `newTestClient`.
   - `TestGRPCReadFileStreamsIn32KiBChunks` : un fichier de 100 000 octets donne 4 messages (trois de 32 768 octets, un de 1 696) et le même sha256 que l’original. Une seconde lecture avec `offset` 32 768 rend le reste. Le test journalise `t.Logf("chunks=%d last=%d", n, dernier)`.
   - `TestGRPCReadFileReportsMissingFileAndDirectory` : attend `NotFound` pour un chemin absent et `InvalidArgument` pour un dossier.
   - `TestGRPCReadFileReadsAProcFileWhoseSizeIsZero` : lit `/proc/self/status` et attend du contenu.
3. Lance les trois : ils échouent. Ajoute ensuite `ReadFile` dans `grpc_server.go`, avec l’ouverture et la lecture dans `service.go`, sur le modèle de `Exec`.
4. Lis jusqu’à `io.EOF`, jamais jusqu’à la taille donnée par `Stat`. Envoie un message par lecture non vide, dans une copie du tampon : un message ne doit pas être modifié après `Send`, et c’est pour cela que `streamWriter.Write` clone déjà ses octets.
5. Refuse un chemin vide ou relatif avec `InvalidArgument`. `toStatus` range aujourd’hui `fs.ErrNotExist` sous `InvalidArgument` (juste pour un `cwd`) : pour un fichier absent, rends `NotFound`, que l’hôte saura traduire en 404. Ajoute `file.read` à `GetInfo` (8.1) : un agent plus ancien ne l’annonce pas, et la couche du dessus s’en sert pour le refuser (10.3).

### Où regarder

- [`proto/agent/v1/agent.proto:7`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L7) : le service : un seul appel, `Exec`
- [`internal/packages/agent/grpc_server.go:141-151`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L141-L151) : `streamWriter.Write` : un morceau, une copie, un `Send`
- [`internal/packages/agent/grpc_server.go:175-185`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L175-L185) : `toStatus` : les codes gRPC que l’agent connaît
- [`internal/packages/agent/grpc_server_test.go:21`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server_test.go#L21) : `newTestClient` : l’agent réel sur une connexion mémoire
- [`internal/packages/orchestrator/http.go:78-81`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L78-L81) : `execResponse` : stdout et stderr sont du texte, U+FFFD pour le reste

Notions : Flux gRPC, Fichiers de /proc.

### La preuve

```bash
go test -count=1 -v -run '^(TestGRPCReadFileStreamsIn32KiBChunks|TestGRPCReadFileReportsMissingFileAndDirectory|TestGRPCReadFileReadsAProcFileWhoseSizeIsZero)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|chunks='
```

Les trois tests passent, et le test de découpage a vu 4 messages dont le dernier fait 1 696 octets.

- [ ] Un fichier de 100 000 octets arrive en 4 messages, le dernier de 1 696 octets
- [ ] Les trois tests de lecture passent
- [ ] Aucun test n’échoue, n’est sauté ou ne plante
- [ ] Le paquet de l’agent est déclaré ok

<details><summary>Trois indices</summary>

1. Lis `streamWriter.Write` dans `grpc_server.go` : il fait déjà un morceau, une copie et un `Send`. `ReadFile` est son contraire, côté source.
2. Notion : `Stat` d’un fichier de `/proc` rend 0, mais `read(2)` rend du contenu. La boucle s’arrête sur `io.EOF`.
3. Question : que se passe-t-il si tu envoies un fichier de 1 Gio en un seul message ? Quelle limite de gRPC le refuserait ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi lire jusqu’à `io.EOF` plutôt que d’utiliser la taille de `Stat`, et pourquoi copier le tampon avant `Send` ?

- Les fichiers de `/proc` et `/sys` annoncent une taille de 0 ou fausse : seule la fin de fichier dit quand s’arrêter
- gRPC peut relire le message après le retour de `Send` : réutiliser le tampon changerait des octets déjà partis
- Un morceau borné à 32 Kio borne la mémoire de l’agent, quelle que soit la taille du fichier

</details>

## 10.2 Écrire un fichier sans jamais le laisser à moitié

*1 h 45 ; après 10.1*

L’agent reçoit un fichier en morceaux et ne le pose sous son nom qu’une fois complet et vérifié. Un flux coupé laisse l’ancien fichier intact et aucun fichier temporaire, et un fichier au-dessus du plafond est refusé.

L’envoi de fichiers d’E2B ouvre le chemin final en `O_TRUNC` et le remplit sur place : une coupure laisse un fichier tronqué. Sans écriture atomique, un envoi interrompu par une connexion qui tombe remplace un `package.json` par sa moitié.

**Avant de commencer, parie.** Un client coupe le flux après 40 000 octets sur 100 000. Que contient le chemin cible, et que reste-t-il dans le dossier ?

### Le travail

1. Dans `agent.proto`, ajoute `WriteFile`, un appel dont la requête est un flux : un premier message avec le chemin (`bytes`) et le mode, puis des morceaux de données, puis un message de fin qui porte la taille totale annoncée. La réponse donne la taille écrite et son sha256. Lance `make proto`.
2. Écris six tests d’abord, dans `grpc_server_test.go`.
   - `TestGRPCWriteFileCommitsOnlyWhenComplete` : envoie la moitié d’un fichier de 100 000 octets sur un chemin qui existe déjà, relit le chemin pendant l’envoi (il garde l’ancien contenu : journalise `pendant_envoi=ancien`), puis termine et relit le nouveau.
   - `TestGRPCWriteFileCutStreamLeavesTheTargetAndNoTempFile` : annule le contexte du client après 40 000 octets. Le nettoyage du temporaire est asynchrone : attends avec une boucle (1 s au plus, pas de 10 ms) que le dossier ne contienne plus que la cible, puis journalise `apres_coupure=ancien temp=0`.
   - `TestGRPCWriteFileRefusesWhatExceedsTheCap` : abaisse le plafond à 50 000 octets, attend `ResourceExhausted` et journalise `apres_plafond=absent temp=0`.
   - `TestGRPCWriteFileRefusesACommitWithTheWrongSize` : attend `InvalidArgument` et la cible intacte.
   - `TestGRPCWriteFileKeepsTheModeOfAnExistingFile` : écrit avec le mode 0 sur un fichier existant en 0755 et journalise `mode_garde=0755`.
   - `TestGRPCWriteFileDefaultsTo0644` : écrit un fichier neuf avec le mode 0 et journalise `mode_defaut=0644`.
3. Implémente `WriteFile` dans `service.go` : écris dans un fichier temporaire du dossier de la cible, puis renomme-le sur la cible une fois tout vérifié.
   - Dossier parent : crée-le s’il manque.
   - Temporaire : dans le même dossier que la cible, nom `.<nom>.fire2-part-<aléa>`, ouvert avec `O_EXCL` et le mode 0600. Écris les morceaux en comptant les octets.
   - Message de fin : compare la taille (différente : `InvalidArgument`, cible intacte), fais `Sync`, applique le mode demandé, puis `Rename`.
   - Mode : s’il est absent ou 0, garde celui du fichier existant, sinon 0644, jamais 000 (l’API HTTP et l’outil MCP ne portent pas de mode).
   - Toute autre sortie (erreur, contexte annulé, flux fermé sans message de fin) : ferme et supprime le temporaire.
4. Pose le plafond dans une variable de paquet `maxFileBytes` (256 Mio par défaut) pour que le test puisse l’abaisser. Dépasse-le : `ResourceExhausted`, temporaire supprimé, cible intacte. Ajoute `file.write` à `GetInfo`.
5. Donne au fichier l’uid et le gid du fichier qu’il remplace, sinon ceux du dossier parent existant.
   - Comment : `os.Stat`, puis `Chown` avant le `Rename`. Dans les tests qui ne tournent pas en root, ignore `EPERM`.
   - Pourquoi : les commandes de `exec` tournent en root et celles de fond sous un autre utilisateur depuis l’étape 8. Un fichier à l’uid du parent reste écrivable par les deux.
   - Piège : un dépôt cloné par l’un n’est pas utilisable par `git` de l’autre sans `-c safe.directory=<dépôt>` ou `runuser -l user -c`.
   - Dossier créé par `exec` : il demande `chown -R user:user` avant qu’un processus de fond y écrive (8.12).

### Où regarder

- [`internal/packages/agent/grpc_server.go:96-119`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L96-L119) : `pumpStdin` : lire un flux jusqu’à `io.EOF`, et ce qu’on fait d’un message inattendu
- [`cmd/agent/init.go:61-71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L61-L71) : `/tmp`, `/run` et `/dev/shm` sont des tmpfs montés par l’agent init
- [`internal/packages/agent/state.go:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/state.go#L13) : `defaultDir` : le dossier de travail par défaut
- [`e2b-dev/infra envd upload.go:95`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/upload.go#L95) : `O_TRUNC` sur le chemin final : pas d’écriture atomique chez E2B

Notions : Écriture atomique, Flux gRPC.

### La preuve

```bash
go test -count=1 -v -run '^(TestGRPCWriteFileCommitsOnlyWhenComplete|TestGRPCWriteFileCutStreamLeavesTheTargetAndNoTempFile|TestGRPCWriteFileRefusesWhatExceedsTheCap|TestGRPCWriteFileRefusesACommitWithTheWrongSize|TestGRPCWriteFileKeepsTheModeOfAnExistingFile|TestGRPCWriteFileDefaultsTo0644)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|(pendant_envoi|apres_coupure|apres_plafond|mode_garde|mode_defaut)='
```

Les six tests passent. Pendant l’envoi la cible garde son ancien contenu, après une coupure ou un dépassement il ne reste aucun fichier temporaire, et un mode absent garde le mode du fichier existant.

- [ ] Pendant l’envoi, le chemin cible garde l’ancien contenu
- [ ] Après une coupure, l’ancien fichier est intact et aucun temporaire ne reste
- [ ] Après un dépassement du plafond, la cible n’existe pas et aucun temporaire ne reste
- [ ] Un mode absent garde le mode existant, sinon 0644
- [ ] Les six tests d’écriture passent
- [ ] Aucun test n’échoue, n’est sauté ou ne plante

<details><summary>Trois indices</summary>

1. Regarde `pumpStdin` dans `grpc_server.go` : la boucle de lecture d’un flux client et sa sortie sur `io.EOF`. Ici, une fin de flux sans message de fin ne doit rien publier.
2. Notion : `rename(2)` dans un même système de fichiers est atomique ; un `fsync` avant le `rename` évite de retrouver un fichier vide après un crash.
3. Question : le client ferme proprement son côté envoi après 40 000 octets sur les 100 000 prévus, sans envoyer le message de fin. Comment l’agent le sait-il, sans que le contexte soit annulé ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le fichier temporaire est-il créé dans le dossier de la cible et pas dans `/tmp` ?

- `rename` n’est atomique que dans un même système de fichiers
- Dans la VM, `/tmp` est un tmpfs (un système de fichiers en RAM) : `rename` vers le disque échouerait (`EXDEV`), et une copie ouvrirait la fenêtre où le fichier est à moitié écrit
- Un temporaire au même endroit garde aussi les mêmes droits et le même quota que la cible

</details>

## 10.3 Faire passer la lecture jusqu’au worker

*2 h ; après 10.1*

Le worker sait lire un fichier de la VM en flux : `runtime.Client.ReadFile`, `Manager.ReadFile` et un handler gRPC `ReadFile` répondent, sans que le worker ni l’orchestrateur ne gardent le fichier en mémoire. Les doublures de test compilent et `fileError` laisse passer les codes de fichiers.

Les octets d’un fichier ne passent aujourd’hui que par `exec`, qui les rend en texte, et le protocole du worker est unaire : le flux de l’agent s’arrête à la frontière de l’hôte. Cette tâche ouvre le trajet agent, worker pour la lecture (proto, runtime, gestionnaire, trois doublures de test, codes d’erreur) ; la route HTTP vient en 10.4, l’écriture et la liste reprennent ce trajet ensuite.

### Le travail

1. Dans `proto/worker/v1/worker.proto`, ajoute `ReadFile` (réponse en flux). Réutilise pour les morceaux le même type de message que l’agent, pour n’écrire la conversion qu’une fois. `make proto`.
2. Dans `internal/packages/runtime/client.go`, ajoute `ReadFile` à côté de `Exec` et sors de `Exec` l’ouverture du client gRPC sur `exec.sock`.
   - `execTimeout` : garde les 4 minutes pour `Exec`. Pour `ReadFile`, pose un délai d’inactivité de 30 s remis à zéro à chaque morceau.
   - Connexion : elle doit vivre jusqu’à la fin du flux. Le `defer conn.Close()` de `Exec` ne convient pas : rends un lecteur qui ferme la connexion à sa fermeture.
   - Capacité : avant d’ouvrir le flux, fais le contrôle de 8.7 (`GetInfo`, même cache). Sans `file.read`, rends `FailedPrecondition` avec un texte du genre `sandbox agent api_level 1 has no file.read: rebuild the rootfs`.
   - `TestFileCallsRefuseAnAgentWithoutTheCapability` : écris-le avec un faux agent qui ne l’annonce pas. 10.5, 10.6 et 10.12 refont le même contrôle pour `file.write`, `file.list` et `exec.secrets`.
   - `TestReadFileThroughTheFakeSocket` : écris-le dans `exec_test.go` avec `newFakeExecSocket`, qui sert le vrai agent sans VM.
3. Dans `sandboxmgr`, ajoute `Manager.ReadFile` avec les contrôles de `Manager.Exec` (sandbox connue et `RUNNING`), puis la méthode sur l’interface `vm`, sur `firecrackerVM` et sur `SandboxManager`. Trois doublures de test ne compilent plus : `fakeVM` (interface `vm`), `FakeVMs` et `sandboxManagerStub` (`SandboxManager`) ; `execManager` hérite de `sandboxManagerStub`. Donne-leur une version qui rend `errors.ErrUnsupported` : le banc de divergence n’a pas besoin de simuler des fichiers.
4. Dans `worker/grpc_client.go`, ajoute le handler à côté de `ExecInSandbox`, avec `checkSandboxID`, puis l’appel correspondant dans `orchestrator/grpc_client.go`, comme `Exec`.
5. Écris `fileError` sur le modèle de `execError`, pour les erreurs de fichiers. Ne reprends pas `sandboxError` seul.
   - `execError` : ne laisse passer de l’agent que `InvalidArgument`, `Unavailable`, `DeadlineExceeded` et `Canceled`, et range tout le reste, `NotFound` compris, en `Internal`.
   - `fileError` : laisse passer aussi `NotFound`, `AlreadyExists` et `ResourceExhausted` avec le message de l’agent, et garde le message d’un `FailedPrecondition` (un agent sans la capacité).
   - Sandbox inconnue ou arrêtée : renvoie à `sandboxError`.
   - `TestFileErrorKeepsTheFileCodes` dans `grpc_client_test.go` : une table, un code par ligne. Les tâches suivantes réutilisent `fileError`.

### Où regarder

- [`internal/packages/runtime/client.go:341-367`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L341-L367) : `Exec` : ouverture du client gRPC sur `exec.sock`
- [`internal/packages/runtime/exec_test.go:71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/exec_test.go#L71) : `newFakeExecSocket` pour tester le trajet complet sans VM
- [`internal/packages/worker/grpc_client.go:116-140`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L116-L140) : `ExecInSandbox` : le modèle des handlers et de la traduction d’erreurs
- [`internal/packages/worker/grpc_client.go:90-107`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L90-L107) : `sandboxError` : les codes gRPC du worker, dont `FailedPrecondition` pour `not running`
- [`internal/packages/worker/grpc_client.go:142-182`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L142-L182) : `execError` : seuls quatre codes de l’agent passent, le reste devient `Internal`

Notions : Flux gRPC.

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^TestReadFileThroughTheFakeSocket$' ./internal/packages/runtime/ 2>&1 | grep -E '^(--- |FAIL|panic)'
go test -count=1 -v -run '^TestFileErrorKeepsTheFileCodes$' ./internal/packages/worker/ 2>&1 | grep -E '^(--- |FAIL|panic)'
echo "== tout le dépôt compile, doublures de test comprises"
go vet ./... > /tmp/f2-vet 2>&1 && echo compile=oui
```

Les deux tests passent et `go vet` compile tout le dépôt, tests et doublures compris.

- [ ] Les deux tests passent
- [ ] Tout le dépôt compile, doublures de test comprises
- [ ] Aucun test n’échoue ou ne plante

<details><summary>Trois indices</summary>

1. Lis `Exec` dans `runtime/client.go` (lignes 341 à 367) et `newFakeExecSocket` (`exec_test.go`, ligne 71).
2. Notion : un flux gRPC se lit message par message ; la connexion doit vivre autant que le flux, et un délai d’inactivité se remet à zéro à chaque message.
3. Question : que doit faire le lecteur que tu rends si on le ferme avant la fin du flux ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `runtime.ReadFile` rend-il un lecteur qui ferme la connexion, au lieu d’un `defer conn.Close()` comme `Exec`, et pourquoi un délai d’inactivité plutôt qu’un délai total ?

- Un `defer` fermerait la connexion au retour de la fonction, avant que le flux soit lu : le lecteur doit la fermer, même si le client part au milieu
- Un gros fichier sur un lien lent peut mettre plus de 4 minutes sans qu’il y ait un problème, alors qu’un flux immobile depuis 30 s en est un
- `fileError` laisse passer `NotFound` parce qu’ici l’agent le dit sur un fichier ; pour `exec` il serait faux (le binaire manque), d’où `Internal`

</details>

## 10.4 Lire un fichier par l’API (GET)

*1 h 30 ; après 10.3*

`GET /api/sandboxes/{id}/files?path=…` rend un fichier de la VM en flux, sans que l’orchestrateur ni le worker ne le gardent en mémoire. Un fichier absent donne 404 avant le premier octet, un fichier vide un 200 vide.

Le worker sait lire un fichier depuis 10.3, mais l’API HTTP n’a aucune route qui le rende, et `execHTTPError` ne sait pas dire 404 ni 413. Cette tâche ouvre la route et sa table de codes HTTP ; l’écriture et la liste les reprennent ensuite (la suppression et l’archive aussi, si tu fais les tâches en option 10.7 à 10.9).

### Le travail

1. Écris les tests d’abord avec `FakeWorkerServer` : ajoute `ReadFileFunc` comme `ExecFunc` (`internal/testutil/fakeworker.go`). `TestFilesGetAnswers404BeforeAnyByte`, `TestFilesGetOfAnEmptyFileAnswers200` et `TestFilesMapsGRPCCodesToHTTP` (une table : chaque code gRPC de `filesHTTPError` donne son code HTTP). Ils ne compilent pas encore.
2. Dans `http.go`, écris une fonction `filesHTTPError` séparée de `execHTTPError`, sans toucher à celle-ci.
   - Pourquoi séparée : `execHTTPError` rend 400 pour `FailedPrecondition`, qui veut dire `sandbox not running` depuis `sandboxError`.
   - Table : `InvalidArgument` 400 avec le message du worker, `NotFound` 404, `AlreadyExists` 409, `ResourceExhausted` 413.
   - `FailedPrecondition` : 400 avec le message du worker (sandbox arrêtée, ou agent sans la capacité : le texte dit de reconstruire le rootfs).
   - `Unavailable` 503, `DeadlineExceeded` 504, le reste 500. Les tâches suivantes réutilisent cette fonction.
3. Sors les contrôles de `exec` (auth, propriétaire sinon 404, sandbox `running`) dans une fonction commune, que `exec` appelle aussi ; ses tests existants doivent rester verts. `path` doit être absolu, sinon 400.
4. Ajoute `GET /{id}/files` à `Routes`. Lis le premier message du flux avant d’écrire l’en-tête : une erreur donne alors un vrai code, et un `io.EOF` au premier `Recv` (fichier vide : l’agent n’envoie aucun message) donne un 200 vide. Rends `application/octet-stream`, copié par `io.CopyBuffer` avec un tampon de 32 Kio.
5. Lance les trois tests, puis la preuve contre le worker d’essai.

### Où regarder

- [`internal/packages/orchestrator/http.go:510-596`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510-L596) : `exec` : la chaîne de contrôles à partager et l’appel au worker
- [`internal/packages/orchestrator/http.go:598-620`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L598-L620) : `execHTTPError` : la table de codes, à ne pas étendre (voir `filesHTTPError`)
- [`internal/packages/worker/grpc_client.go:90-107`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L90-L107) : `sandboxError` : les codes gRPC du worker, dont `FailedPrecondition` pour `not running`
- [`internal/testutil/fakeworker.go:41-44`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L41-L44) : `ExecFunc` : le crochet à imiter pour les fichiers

Notions : Flux gRPC.

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^(TestFilesGetAnswers404BeforeAnyByte|TestFilesGetOfAnEmptyFileAnswers200|TestFilesMapsGRPCCodesToHTTP)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)'
ID=$(f2 new)
echo "== lecture d'un fichier d'environ 200 Ko qui n'est pas de l'UTF-8"
SHA=$(f2 run $ID "head -c 200000 /dev/urandom | tr -d '\000\n\r' > /home/user/bin.dat; sha256sum < /home/user/bin.dat" | head -n 1 | cut -d' ' -f1)
f2 api GET "/api/sandboxes/$ID/files?path=/home/user/bin.dat" > /tmp/f2-sortie
tail -n 1 /tmp/f2-sortie | sed 's/^/get /'
[ "$(head -n -1 /tmp/f2-sortie | head -c -1 | sha256sum | cut -d' ' -f1)" = "$SHA" ] && echo lecture_identique=oui
echo "== cas limites"
f2 run $ID ': > /home/user/vide' > /dev/null
f2 api GET "/api/sandboxes/$ID/files?path=/home/user/vide" | tail -n 1 | sed 's/^/vide /'
f2 api GET "/api/sandboxes/$ID/files?path=/home/user/absent" | tail -n 1 | sed 's/^/absent /'
f2 api GET "/api/sandboxes/$ID/files?path=relatif" | tail -n 1 | sed 's/^/relatif /'
f2 clean
```

Le fichier relu a le même sha256 que l’original, un fichier vide donne 200, un fichier absent 404, un chemin relatif 400, et les trois tests passent.

- Reconstruis l’image `dev` avec l’agent de ton arbre : `make image NAME=dev` (tâche 9.3).
- Lance `~/fire2-essai.sh` (1.8, 9.6) : il pose et importe l’image, puis redéploie le worker avec le code de cette tâche. Sans cela, la VM garde l’ancien agent sans le dire.
- Relance l’API d’essai avec `bash ~/fire2-api-essai.sh` (1.7).
- Non vérifié ici : que `make image` embarque bien l’agent de ton arbre, et que le script remplace une base de même nom (il doit répondre `imported`, pas `unchanged`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le fichier rendu par `GET` a le sha256 de l’original
- [ ] Un fichier vide donne 200, un fichier absent 404, un chemin relatif 400
- [ ] Les trois tests passent
- [ ] Aucun test n’échoue ou ne plante

<details><summary>Trois indices</summary>

1. Lis `exec` dans `http.go` (de la ligne 510 à 596) : c’est la chaîne de contrôles à partager, et `execHTTPError` le modèle de la table de codes.
2. Notion : un flux gRPC se lit message par message ; `io.CopyBuffer` avec un tampon de 32 Kio pose la même borne côté HTTP.
3. Question : que voit le client si le worker meurt au milieu d’un `GET` de 200 Mio, une fois l’en-tête 200 parti ? Quel outil de HTTP permet de le lui dire ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `GET` lit-il le premier message du flux avant d’écrire l’en-tête HTTP, et pourquoi une table de codes propre aux fichiers ?

- Après `WriteHeader(200)` le code ne change plus : lire d’abord permet un 404 ou un 400 propre
- Un fichier vide n’envoie aucun message : la fin de flux au premier `Recv` est un 200 vide, pas une erreur
- `FailedPrecondition` veut déjà dire `sandbox not running` dans `execHTTPError` : y mêler les erreurs de fichiers rendrait les deux indiscernables

</details>

## 10.5 Écrire un fichier par l’API (PUT)

*1 h 30 ; après 10.2, 10.4*

`PUT /api/sandboxes/{id}/files?path=…` écrit un fichier dans la VM en flux, sans que l’orchestrateur ni le worker ne le gardent en mémoire. Un corps au-dessus du plafond est refusé en 413 avant d’atteindre le worker.

Le client MCP lit au plus 32 Mio d’une réponse, et rien ne permet d’écrire un octet binaire dans la VM : un heredoc dans `sh -c` ne le porte pas. Cette tâche reprend pour l’écriture le trajet ouvert en 10.3, et s’appuie sur l’écriture atomique de l’agent (10.2).

### Le travail

1. Écris les trois tests d’abord avec `FakeWorkerServer` (ajoute `WriteFileFunc` comme `ExecFunc`). `TestFilesPutStreamsTheBodyInChunks` : corps de 200 000 octets, le faux worker reçoit des morceaux d’au plus 32 768 octets ; il journalise `morceau_max=N`. `TestFilesPutRefusesABodyOverTheCap` : 413, le faux worker ne reçoit rien. `TestFilesPutOfAnEmptyFile` : 200 et taille 0. Ils ne compilent pas encore.
2. Dans `worker.proto`, ajoute `WriteFile` (requête en flux : début avec chemin et mode, morceaux, fin avec la taille). `make proto`.
3. Ajoute `WriteFile` à `runtime.Client` (même délai d’inactivité de 30 s qu’en 10.3 ; `TestWriteFileThroughTheFakeSocket` dans `exec_test.go`), à `Manager`, à l’interface `vm`, à `firecrackerVM` et à `SandboxManager`, avec la même version `errors.ErrUnsupported` pour les trois faux.
4. Ajoute le handler du worker, avec `fileError` de 10.3 (taille fausse en `InvalidArgument`, trop gros en `ResourceExhausted`) et le contrôle de la capacité `file.write` de 10.3 et l’appel de `orchestrator/grpc_client.go`.
5. Dans `http.go`, ajoute `PUT /{id}/files` par la fonction de contrôles de 10.4, avec `filesHTTPError`. `path` doit être absolu, sinon 400.
   - 413 : refuse si `Content-Length` dépasse le plafond, la constante `maxPutBytes` de l’orchestrateur, égale à 256 Mio comme `maxFileBytes` de l’agent.
   - Deux constantes : les deux paquets ne s’importent pas. Écris la valeur des deux côtés, avec un commentaire qui renvoie à l’autre.
   - Test du 413 : envoie un `Content-Length` supérieur, sans corps réel.
   - Corps sans longueur : pose `http.MaxBytesReader`. Ne regarde pas `Content-Type`.
   - Copie : le corps par morceaux de 32 Kio, puis rends `{"path","size","sha256"}`.

### Où regarder

- [`internal/packages/orchestrator/http.go:510-596`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510-L596) : `exec` : la chaîne de contrôles à partager et l’appel au worker
- [`internal/packages/agent/grpc_server.go:96-119`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L96-L119) : `pumpStdin` : comment lire un flux client et réagir à un message inattendu
- [`internal/packages/runtime/client.go:341-367`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L341-L367) : `Exec` : ouverture du client gRPC sur `exec.sock`
- [`internal/packages/worker/grpc_client.go:116-140`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L116-L140) : `ExecInSandbox` : le modèle des handlers et de la traduction d’erreurs
- [`internal/testutil/fakeworker.go:41-44`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L41-L44) : `ExecFunc` : le crochet à imiter pour les fichiers

Notions : Flux gRPC, Écriture atomique.

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^(TestFilesPutStreamsTheBodyInChunks|TestFilesPutRefusesABodyOverTheCap|TestFilesPutOfAnEmptyFile)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)|morceau_max='
ID=$(f2 new)
head -c 200000 /dev/urandom | tr -d '\000\n\r' > /tmp/f2-bin
SHA=$(sha256sum < /tmp/f2-bin | cut -d' ' -f1)
: > /tmp/f2-vide
echo "== envoi d'un fichier d'environ 200 Ko qui n'est pas de l'UTF-8"
echo "put $(f2 put "/api/sandboxes/$ID/files?path=/home/user/bin.dat" /tmp/f2-bin)"
[ "$(f2 run $ID 'sha256sum < /home/user/bin.dat' | head -n 1 | cut -d' ' -f1)" = "$SHA" ] && echo envoi_identique=oui
P=$(f2 api POST "/api/sandboxes/$ID/processes" '{"command":["sh","-c","sha256sum < /home/user/bin.dat"]}' | sed '$d' | jq -r .id)
[ "$(f2 api GET "/api/sandboxes/$ID/processes/$P/logs?cursor=0&wait_ms=3000" | sed '$d' | jq -r .data | cut -d' ' -f1)" = "$SHA" ] && echo relu_en_fond=oui
echo "== fichier vide et chemin relatif"
echo "vide $(f2 put "/api/sandboxes/$ID/files?path=/home/user/vide" /tmp/f2-vide)"
echo "relatif $(f2 put "/api/sandboxes/$ID/files?path=relatif" /tmp/f2-bin)"
f2 clean
```

Le fichier écrit dans la VM a le même sha256 que l’original, y compris relu par un processus de fond (l’utilisateur 1001, pas root), le fichier vide donne 200, le chemin relatif 400, et les morceaux reçus par le faux worker ne dépassent pas 32 768 octets.

Même préparation qu’en 10.4, avec le code de cette tâche.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le fichier relu dans la VM a le sha256 de l’original
- [ ] Un processus de fond (utilisateur par défaut) relit le même fichier
- [ ] Un fichier vide donne 200 et un chemin relatif 400
- [ ] Le faux worker reçoit des morceaux d’au plus 32 768 octets
- [ ] Les trois tests passent
- [ ] Aucun test n’échoue ou ne plante

<details><summary>Trois indices</summary>

1. Lis `exec` dans `http.go` (lignes 510 à 596) : la chaîne de contrôles que 10.4 a sortie dans une fonction commune.
2. Notion : `http.MaxBytesReader` rend une erreur dès que le corps dépasse la limite, même sans `Content-Length`.
3. Question : le client coupe sa connexion au milieu d’un `PUT`. Que voit le worker, et que devient le fichier temporaire de l’agent ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `PUT` vérifie-t-il `Content-Length` en plus de poser un `MaxBytesReader`, et pourquoi copier par morceaux de 32 Kio ?

- `Content-Length` permet de refuser avant de lire un octet, mais il peut manquer (corps en morceaux) ou être faux
- `MaxBytesReader` coupe un corps sans longueur ou menteur dès qu’il dépasse, et protège le worker et le disque de la VM
- Un morceau borné borne la mémoire de l’orchestrateur et du worker, quelle que soit la taille du fichier

</details>

## 10.6 Lister un dossier par l’API

*1 h 15 ; après 10.4*

`GET …/files/list?path=` rend les entrées d’un dossier en JSON (nom, type, taille), plafonnées à 1000 avec `truncated` à vrai si elles sont plus nombreuses. Un dossier de 100 000 fichiers ne remplit pas la mémoire de l’agent.

Sans liste, l’agent passe par `ls` dans `exec` et relit du texte. Le `ListDir` d’E2B ne plafonne pas ses entrées (un `WalkDir` qui remplit un slice) : un dossier de `node_modules` donne une réponse énorme.

### Le travail

1. Écris d’abord les tests de l’agent dans `grpc_server_test.go`. `TestGRPCListDirCapsEntriesAndSaysSo` : 1200 entrées, 1000 rendues et `truncated` à vrai. `TestGRPCListDirSkipsNamesThatAreNotUTF8` : un nom invalide n’est pas rendu mais compté dans `skipped_invalid_names` (un JSON ne porte pas d’octets invalides).
2. Dans `agent.proto` et `worker.proto`, ajoute `ListDir` (un message, une réponse) : le chemin en entrée, des entrées `name`, `type`, `size` en sortie (pas de `mode` ni de `mtime` : un agent qui en a besoin passe par `exec`). `make proto`.
3. Implémente `ListDir` dans l’agent : ouvre le dossier avec `os.Open` et appelle `f.ReadDir(1001)` une seule fois.
   - Pourquoi pas `os.ReadDir` : il lit et trie tout le dossier avant de rendre, et un dossier de 100 000 fichiers remplirait la mémoire d’une VM de 256 Mio.
   - Plafond : si tu reçois 1001 entrées, rends les 1000 premières et mets `truncated`. Trie seulement les entrées rendues, par nom.
   - Chemin : refuse un chemin vide ou relatif ; un dossier absent donne `NotFound`.
   - Capacité : ajoute `file.list` à `GetInfo`.
4. Fais suivre l’appel comme en 10.3, contrôle de `file.list` compris : `runtime.Client`, `sandboxmgr`, les interfaces et leurs faux (même `ErrUnsupported`), le handler du worker, `orchestrator/grpc_client.go`.
5. Dans `http.go`, ajoute `GET /{id}/files/list`, avec `filesHTTPError`. Réponse : `{"path","entries":[{"name","type","size"}],"truncated","skipped_invalid_names"}`. Écris `TestFilesListReturnsTheAgentEntries` avec le faux worker.

### Où regarder

- [`e2b-dev/infra envd dir.go:138`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/filesystem/dir.go#L138) : `walkDir` : accumule toutes les entrées, sans plafond
- [`internal/packages/orchestrator/http.go:598-620`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L598-L620) : `execHTTPError` : la table de codes, à ne pas étendre (voir `filesHTTPError`)
- [`internal/packages/agent/grpc_server.go:175-185`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L175-L185) : `toStatus` : les codes gRPC que l’agent connaît

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^(TestGRPCListDirCapsEntriesAndSaysSo|TestGRPCListDirSkipsNamesThatAreNotUTF8)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |FAIL|panic)'
go test -count=1 -v -run '^TestFilesListReturnsTheAgentEntries$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)'
ID=$(f2 new)
f2 run $ID 'mkdir -p /home/user/d && cd /home/user/d && touch c b a' > /dev/null
echo "== liste"
echo "noms=$(f2 api GET "/api/sandboxes/$ID/files/list?path=/home/user/d" | sed '$d' | jq -r '[.entries[].name] | sort | join(",")')"
f2 api GET "/api/sandboxes/$ID/files/list?path=/home/user/absent" | tail -n 1 | sed 's/^/absent /'
echo "== plafond de la liste"
f2 run $ID 'mkdir -p /home/user/many && cd /home/user/many && seq 1200 | xargs touch' > /dev/null
echo "plafond=$(f2 api GET "/api/sandboxes/$ID/files/list?path=/home/user/many" | sed '$d' | jq -r '"\(.entries | length) \(.truncated)"')"
f2 clean
```

La liste rend a,b,c, un dossier absent donne 404, et une liste de 1200 entrées est coupée à 1000 avec `truncated` à vrai.

Même préparation qu’en 10.4, avec le code de cette tâche.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La liste rend les trois noms
- [ ] Un dossier absent donne 404
- [ ] La liste de 1200 entrées est coupée à 1000 et le dit
- [ ] Les trois tests passent
- [ ] Aucun test n’échoue ou ne plante

<details><summary>Trois indices</summary>

1. Regarde `walkDir` d’E2B (`dir.go:138`) : il accumule sans limite. Un seul appel à `f.ReadDir(n)` et un compteur donnent la borne.
2. Notion : un client n’a pas à deviner une limite : une réponse partielle doit s’annoncer partielle.
3. Question : un nom de fichier qui n’est pas de l’UTF-8 entre dans un JSON. Que fais-tu de lui, et qui s’en aperçoit ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi plafonner la liste à 1000 entrées avec un indicateur `truncated`, plutôt que de tout rendre ou de paginer ?

- Un dossier de `node_modules` a des dizaines de milliers d’entrées : tout rendre met la réponse et la mémoire de l’agent au niveau du pire dossier d’un guest
- L’hôte traite la VM comme un adversaire : une borne posée côté hôte ne dépend pas de ce que le guest veut bien envoyer
- `truncated` dit à l’agent que la liste est incomplète ; la pagination n’est pas nécessaire tant qu’un agent peut filtrer par `exec` (`find`, `ls | head`)

</details>

## 10.7 Supprimer un fichier ou un dossier par l’API

*1 h 15 ; en option ; après 10.6*

`DELETE …/files?path=` supprime un fichier ou, avec `recursive=true`, un dossier. Il refuse la racine et un dossier plein sans `recursive`. (En option : `exec` avec `rm` suffit pour un agent ; fais cette tâche quand tu veux une suppression qui refuse `/` d’office.)

Le `Remove` d’E2B est un `RemoveAll` sans autre garde que la résolution du chemin : `/` s’efface sans objection. Sans suppression par l’API, l’agent passe par `rm` dans `exec`, qui n’a pas plus de garde.

### Le travail

1. Écris d’abord les tests de l’agent dans `grpc_server_test.go`. `TestGRPCRemoveRefusesTheRootAndANonEmptyDirectory` : `/` donne `InvalidArgument`, un dossier plein sans `recursive` donne `AlreadyExists` (pas `FailedPrecondition` : ce code veut déjà dire `sandbox not running` côté worker). `TestGRPCRemoveRecursiveRemovesATree`.
2. Dans `agent.proto` et `worker.proto`, ajoute `RemoveFile` (chemin, `recursive`). `make proto`.
3. Implémente-le dans l’agent. Refuse un chemin vide, relatif ou égal à `/`. Sans `recursive`, appelle `os.Remove` et range `ENOTEMPTY` sous `AlreadyExists` dans `toStatus` ; un chemin absent donne `NotFound`. Avec `recursive`, `os.RemoveAll`.
4. Fais suivre l’appel comme en 10.3 : `runtime.Client`, `sandboxmgr`, les interfaces et leurs faux, le handler du worker, `orchestrator/grpc_client.go`.
5. Dans `http.go`, ajoute `DELETE /{id}/files` (`recursive` en paramètre) avec `filesHTTPError` : 204, 404 pour un chemin absent, 400 pour la racine, 409 pour un dossier plein sans `recursive=true`. Écris `TestFilesDeleteMapsTheAgentErrors` avec le faux worker.

### Où regarder

- [`e2b-dev/infra envd remove.go:25`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/filesystem/remove.go#L25) : `os.RemoveAll(path)` sans garde
- [`internal/packages/agent/grpc_server.go:175-185`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L175-L185) : `toStatus` : où ranger `ENOTEMPTY` sous `AlreadyExists`
- [`internal/packages/orchestrator/http.go:598-620`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L598-L620) : `execHTTPError` : la table de codes, à ne pas étendre (voir `filesHTTPError`)

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^(TestGRPCRemoveRefusesTheRootAndANonEmptyDirectory|TestGRPCRemoveRecursiveRemovesATree)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |FAIL|panic)'
go test -count=1 -v -run '^TestFilesDeleteMapsTheAgentErrors$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)'
ID=$(f2 new)
f2 run $ID 'mkdir -p /home/user/d && cd /home/user/d && touch c b a' > /dev/null
echo "== suppression d'un fichier"
f2 api DELETE "/api/sandboxes/$ID/files?path=/home/user/d/b" | tail -n 1 | sed 's/^/supprime /'
echo "noms_apres=$(f2 api GET "/api/sandboxes/$ID/files/list?path=/home/user/d" | sed '$d' | jq -r '[.entries[].name] | sort | join(",")')"
echo "== refus"
f2 api DELETE "/api/sandboxes/$ID/files?path=/" | tail -n 1 | sed 's/^/racine /'
f2 api DELETE "/api/sandboxes/$ID/files?path=/home/user/d" | tail -n 1 | sed 's/^/dossier_plein /'
echo "== suppression d'un dossier"
f2 api DELETE "/api/sandboxes/$ID/files?path=/home/user/d&recursive=true" | tail -n 1 | sed 's/^/recursif /'
f2 api DELETE "/api/sandboxes/$ID/files?path=/home/user/d" | tail -n 1 | sed 's/^/deja_parti /'
f2 clean
```

Le fichier `b` disparaît de la liste, la racine et le dossier plein sont refusés, la suppression récursive passe en 204 puis le dossier est absent en 404, et les trois tests passent.

Même préparation qu’en 10.4, avec le code de cette tâche.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le fichier est supprimé en 204 et la liste ne rend plus que a et c
- [ ] La racine est refusée en 400 et le dossier plein en 409
- [ ] La suppression récursive donne 204, puis le dossier est absent (404)
- [ ] Les trois tests passent
- [ ] Aucun test n’échoue ou ne plante

<details><summary>Trois indices</summary>

1. Regarde `Remove` d’E2B (`remove.go:25`) : `os.RemoveAll` sans garde. `os.Remove` seul refuse un dossier plein.
2. Notion : `os.Remove` rend `ENOTEMPTY` pour un dossier plein ; `errors.Is(err, syscall.ENOTEMPTY)` le reconnaît.
3. Question : `rm -rf /home/user/d` dans `exec` fait la même chose que `recursive=true`. Qu’apporte alors l’appel dédié à un agent ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi refuser `/` et un dossier plein sans `recursive` dans l’agent, et pas seulement dans l’orchestrateur ?

- L’agent est la dernière couche : un client direct de l’agent (le worker, un test) ne doit pas pouvoir effacer la racine non plus
- Sans `recursive`, un appel qui vise un dossier par erreur échoue au lieu d’effacer un arbre entier
- Le code gRPC choisi doit rester distinct de `FailedPrecondition`, sinon l’orchestrateur ne distingue plus un dossier plein d’une sandbox arrêtée

</details>

## 10.8 Extraire et empaqueter un dossier dans l’agent

*1 h 45 ; en option ; après 10.2*

L’agent extrait un flux tar dans un dossier, tout ou rien, et rend un dossier en flux tar. Une entrée qui sort de la destination est refusée, et rien n’est créé hors du dossier visé. (En option : utile pour un dépôt qui ne se clone pas, un projet de centaines de fichiers à envoyer d’un coup.)

Envoyer un projet de 800 fichiers par fichier demande 800 appels. Un tar le passe en un flux, mais une archive est une entrée qu’un client écrit : `../x`, un chemin absolu, ou un lien symbolique vers `/etc` suivi d’un fichier qui le traverse. Sans contrôle, l’extraction écrit où l’archive veut.

**Avant de commencer, parie.** Une archive contient d’abord un fichier valide, puis une entrée `../x`. Après le refus, le fichier valide existe-t-il dans la VM ?

### Le travail

1. Dans `agent.proto`, ajoute `PackDir` (réponse en flux d’octets tar) et `UnpackDir` (requête en flux : chemin de destination, puis octets tar). Réutilise le même type de morceau que pour les fichiers. `make proto`.
2. Écris les tests d’abord, dans `internal/packages/agent/archive_test.go` (nouveau).
   - `TestUnpackDirRefusesEntriesThatLeaveTheDestination` : une table de six cas : `../x`, `/abs`, `a/../../x`, un lien symbolique absolu puis un fichier qui le traverse, un lien dur vers l’extérieur, un fichier de périphérique.
   - Attendu de cette table : chaque cas donne `InvalidArgument`, aucun fichier créé à côté de la destination, ni destination, ni temporaire. Le test journalise `refuses=6/6`.
   - `TestUnpackThenPackDirRoundTrip` : fait l’aller-retour d’un arbre (fichier vide, dossier vide, lien relatif, bit exécutable, contenu qui n’est pas de l’UTF-8) et journalise `aller_retour=oui` s’il est identique.
   - `TestUnpackDirStopsAtTheByteCap` : journalise `plafond=ResourceExhausted`.
   - `TestUnpackDirAcceptsTheRootEntry` : l’entrée `./` en tête, que `tar -cf - .` écrit, est ignorée sans erreur.
3. Implémente `UnpackDir` avec `archive/tar` et `os.OpenRoot` : extrais dans un dossier temporaire frère de la destination, puis renomme-le.
   - Temporaire : `<dest>.fire2-part-<aléa>`. Toutes les écritures passent par le `Root`, pour que la bibliothèque refuse `..` et les liens qui sortent.
   - Erreurs : toute erreur de `Root`, de `archive/tar` ou d’un type d’entrée refusé se range en `InvalidArgument`, par une erreur à toi (par exemple `ErrBadArchive`) que `toStatus` reconnaît. Le paquet `os` n’exporte pas l’erreur d’évasion : ne la compare pas.
   - Succès : `Rename` vers la destination. Si elle existe et n’est pas un dossier vide, refuse avec `AlreadyExists` (409 côté HTTP).
   - Droits : retire les bits setuid, setgid et sticky. Ignore uid et gid de l’archive et donne ceux du dossier parent de la destination, comme en 10.2.
   - Entrées : ignore l’entrée `.` ou `./`, et refuse tout type d’entrée hors fichier, dossier et lien.
4. Pose deux plafonds dans des variables de paquet : octets totaux (1 Gio) et nombre d’entrées (100 000). Au dépassement : `ResourceExhausted`, temporaire supprimé.
5. Implémente `PackDir` : le contenu du dossier, chemins relatifs sans dossier racine, en morceaux de 32 Kio ; un dossier absent donne `NotFound` ; un lien symbolique est archivé comme lien, jamais suivi.

### Où regarder

- [`internal/packages/agent/grpc_server.go:96-119`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L96-L119) : `pumpStdin` : comment lire un flux client et réagir à un message inattendu
- [`cmd/agent/init.go:61-71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L61-L71) : les montages de l’agent init : `/tmp`, `/run`, `/dev/shm` en tmpfs

Notions : Archive tar, Traversée de chemin, os.Root (Go), Écriture atomique.

### La preuve

```bash
go test -count=1 -v -run '^(TestUnpackDirRefusesEntriesThatLeaveTheDestination|TestUnpackThenPackDirRoundTrip|TestUnpackDirStopsAtTheByteCap|TestUnpackDirAcceptsTheRootEntry)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|(refuses|aller_retour|plafond)='
```

Les quatre tests passent : les six entrées piégées sont refusées, l’arbre fait l’aller-retour à l’identique et le plafond d’octets coupe l’extraction.

- [ ] Les six entrées qui sortent de la destination sont refusées
- [ ] L’arbre fait l’aller-retour à l’identique
- [ ] Le plafond d’octets rend ResourceExhausted
- [ ] Les quatre tests passent
- [ ] Aucun test n’échoue, n’est sauté ou ne plante

<details><summary>Trois indices</summary>

1. Lis la doc de `os.Root` (Go) : ses méthodes refusent `..` et les liens symboliques qui pointent hors du dossier, ce qui remplace un contrôle de chemin écrit à la main.
2. Notion : un lien symbolique absolu dans une archive n’est dangereux que si une entrée suivante passe par lui ; un contrôle entrée par entrée ne le voit pas, un `Root` le voit.
3. Question : quels types d’entrée tar un agent de dev a-t-il vraiment besoin de recevoir ? Que perds-tu à refuser tout le reste ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi extraire dans un dossier temporaire puis faire un `rename`, plutôt que d’extraire en place en refusant l’entrée fautive quand on la rencontre ?

- Un tar se lit dans l’ordre : l’entrée piégée peut venir après des fichiers déjà écrits, et un refus tardif laisserait une destination à moitié remplie
- Le `rename` rend l’extraction tout ou rien, comme l’écriture atomique d’un fichier
- Le temporaire reste dans le dossier frère pour que le `rename` se fasse dans un seul système de fichiers

</details>

## 10.9 Faire passer l’archive jusqu’à l’API

*1 h 30 ; en option ; après 10.5, 10.8*

`PUT …/archive?path=DIR` extrait une archive tar dans un dossier de la VM et `GET …/archive?path=DIR` rend le dossier en tar. Une archive dont une entrée sort de la destination est refusée en 400, et une destination non vide en 409. (En option, comme 10.8 dont elle dépend : utile quand `git clone` n’est pas possible.)

Les deux appels de l’agent (10.8) ne servent à rien tant que l’API ne les expose pas. Le trajet est celui de 10.3 et 10.5, avec deux plafonds de plus à traduire : le 413 au-dessus d’un gibioctet et le 409 d’une destination qui existe.

### Le travail

1. Écris les tests d’abord, avec le faux worker. `TestArchivePutMapsTheAgentErrors` : `InvalidArgument` donne 400, `AlreadyExists` 409, `ResourceExhausted` 413. `TestArchiveGetStreamsTheTar` : le corps rendu est celui du worker, octet pour octet, en `application/x-tar`.
2. Dans `worker.proto`, ajoute `PackDir` (réponse en flux) et `UnpackDir` (requête en flux). `make proto`. Fais suivre les deux appels comme en 10.3 et 10.5 : `runtime.Client`, `sandboxmgr`, les interfaces et leurs faux (`ErrUnsupported`), le handler du worker, `orchestrator/grpc_client.go`.
3. Dans `http.go`, ajoute `GET` et `PUT /{id}/archive`, par la fonction de contrôles de 10.4 et `filesHTTPError`. `PUT` ne regarde pas `Content-Type` (la trousse de preuve en envoie un autre) ; il applique le plafond de 1 Gio par `Content-Length` et `MaxBytesReader`, comme en 10.5. `GET` lit le premier message avant l’en-tête, comme en 10.4.

### Où regarder

- [`internal/packages/worker/grpc_client.go:116-140`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L116-L140) : `ExecInSandbox` : le modèle des handlers et de la traduction d’erreurs
- [`internal/packages/runtime/exec_test.go:71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/exec_test.go#L71) : `newFakeExecSocket` pour tester le trajet complet sans VM
- [`internal/packages/orchestrator/http.go:598-620`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L598-L620) : `execHTTPError` : la table de codes, à ne pas étendre (voir `filesHTTPError`)

Notions : Archive tar.

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^(TestArchivePutMapsTheAgentErrors|TestArchiveGetStreamsTheTar)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)'
ID=$(f2 new)
rm -rf /tmp/f2-arbre /tmp/f2-retour; mkdir -p /tmp/f2-arbre/sous /tmp/f2-retour
printf bonjour > /tmp/f2-arbre/sous/a.txt
head -c 30000 /dev/urandom | tr -d '\000\n\r' > /tmp/f2-arbre/b.bin
tar --format=ustar --numeric-owner -C /tmp/f2-arbre -cf /tmp/f2-arbre.tar .
echo "== envoi et récupération d'un dossier"
echo "put $(f2 put "/api/sandboxes/$ID/archive?path=/home/user/projet" /tmp/f2-arbre.tar)"
echo "get $(f2 get "/api/sandboxes/$ID/archive?path=/home/user/projet" /tmp/f2-retour.tar)"
tar -xf /tmp/f2-retour.tar -C /tmp/f2-retour && diff -r /tmp/f2-arbre /tmp/f2-retour > /dev/null && echo aller_retour=oui
echo "rejoue $(f2 put "/api/sandboxes/$ID/archive?path=/home/user/projet" /tmp/f2-arbre.tar)"
echo "== archive dont une entrée sort de sa destination"
printf x > /tmp/f2-x
tar --format=ustar -C /tmp -cf /tmp/f2-piege.tar --transform 's,^f2-x$,../evil-a,' f2-x 2> /dev/null
echo "piege $(f2 put "/api/sandboxes/$ID/archive?path=/home/user/piege" /tmp/f2-piege.tar)"
[ "$(f2 run $ID 'test -e /home/user/evil-a || test -e /home/user/piege; echo $?' | head -n 1)" = 1 ] && echo rien_hors_destination=oui
f2 clean
```

Le dossier envoyé revient identique, le renvoyer sur la même destination donne 409, l’archive piégée donne 400 et rien n’existe hors de la destination, et les deux tests passent.

Même préparation qu’en 10.4, avec le code de cette tâche.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] L’envoi et la récupération répondent 200
- [ ] Le dossier récupéré est identique et rien n’existe hors de la destination
- [ ] Une destination pleine donne 409 et l’archive qui sort de sa destination 400
- [ ] Les deux tests passent
- [ ] Aucun test n’échoue ou ne plante

<details><summary>Trois indices</summary>

1. Regarde `ExecInSandbox` (`worker/grpc_client.go:116`) : le modèle des handlers et de la traduction des erreurs.
2. Notion : un corps `PUT` en flux ne passe jamais en entier par la mémoire de l’orchestrateur ; `io.CopyBuffer` avec 32 Kio borne chaque aller.
3. Question : le client coupe la connexion au milieu d’un `PUT` d’archive. Qu’est devenu le dossier temporaire de l’agent ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le test de l’API ne refait-il pas la table des chemins piégés de 10.8 ?

- Le contrôle des chemins est dans l’agent, au plus près de l’écriture : l’orchestrateur ne lit pas le tar
- La couche HTTP ne fait que traduire des codes gRPC en codes HTTP, ce que le faux worker suffit à tester
- Un contrôle de plus dans l’orchestrateur donnerait une seconde règle à tenir d’accord avec la première

</details>

## 10.10 Donner les fichiers à l’agent par MCP

*1 h 30 ; après 10.5, 10.6, 8.13*

Le serveur MCP offre `read_file`, `write_file` et `list_files`. Un fichier qui n’est pas de l’UTF-8 revient en base64, un fichier trop gros revient coupé avec `truncated`, un `write_file` de plus de 1 Mio est refusé, et la reconnexion automatique sur 401 marche aussi pour les fichiers.

Aujourd’hui un agent écrit un fichier par un heredoc dans `sh -c`, qui ne porte pas les octets binaires, et ne lit que du texte. Le serveur MCP n’a que cinq outils, dont un seul touche la VM. Les outils de fichiers sont ce qu’un agent de dev appelle après `exec` : 11 % des appels d’outils des traces citées par la recherche sont des éditions de fichiers (`recherche/60-besoins-agents-dev.md`, « En bref » ; traces d’un seul laboratoire, en local).

### Le travail

1. Dans `cmd/mcp/main_test.go`, apprends au faux serveur `fakeAPI` les routes `files` et `files/list`, avec une table de fichiers en mémoire. Écris les tests d’abord : `TestFileToolsRoundTrip` (écrire, lister, lire), `TestReadFileToolSendsNonUTF8AsBase64` (journalise `encoding=base64`), `TestReadFileToolTruncatesAndSaysSo` (fichier de 5000 octets, `max_bytes` 1024, journalise `truncated=true bytes=1024`), `TestFileToolsReloginOn401` (le faux serveur répond 401 au premier `PUT` ; journalise `relogin=1`) et `TestWriteFileToolRefusesMoreThan1MiB` (journalise `ecriture_refusee=oui`).
2. Dans `client.go`, sépare « envoyer avec le jeton et rejouer sur 401 » de « décoder le JSON ».
   - `do` ne sait que le JSON. Les routes de fichiers ont un corps brut et doivent garder la reconnexion.
   - Lecture : n’utilise pas `io.ReadAll` limité à 32 Mio, qui coupe sans le dire. Lis au plus `max_bytes` + 1 octets, puis ferme le corps, ce qui annule le flux.
3. Dans `tools.go`, ajoute les trois outils avec leurs annotations (`ReadOnlyHint`, `DestructiveHint`, `IdempotentHint`) et des descriptions en anglais comme les cinq existants. `read_file` rend `content`, `encoding` (`utf-8` ou `base64`) et `truncated` ; `max_bytes` vaut 256 Kio par défaut, 1 Mio au plus.
4. `write_file` prend `content` et `encoding`, et refuse plus de 1 Mio avec une erreur qui dit quoi faire (`git clone`, ou un `exec` qui télécharge) : un fichier plus gros ne doit pas passer par le contexte du modèle.
5. Dans `TestTools` (`main_test.go`, ligne 124), remplace l’égalité sur le nombre d’outils par la présence de chaque outil, cherché par son nom.
   - Depuis 8.13 le test attend 8 outils : les cinq d’origine et trois de processus. Liste ces huit plus `read_file`, `write_file` et `list_files`, et journalise `tools=N` (11 ici).
   - 10.14 ajoutera `git_push_branch` à cette liste ; toute tâche suivante qui ajoute un outil n’a qu’à y ajouter son nom.
   - Mets à jour `Instructions` du serveur : recommande `read_file` et `write_file` à la place de `cat` et des heredocs, et `rm` par `exec` pour supprimer.

### Où regarder

- [`cmd/mcp/tools.go:66-136`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L66-L136) : les cinq outils actuels et leurs annotations
- [`cmd/mcp/client.go:116-136`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L116-L136) : `do` : la reconnexion sur 401
- [`cmd/mcp/client.go:162`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/client.go#L162) : `LimitReader` à 32 Mio : coupe sans erreur
- [`cmd/mcp/main_test.go:18-30`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main_test.go#L18-L30) : `fakeAPI` : le faux serveur à étendre

Notions : MCP (Model Context Protocol).

### La preuve

```bash
go test -count=1 -v -run '^(TestTools|TestFileToolsRoundTrip|TestFileToolsReloginOn401|TestReadFileToolSendsNonUTF8AsBase64|TestReadFileToolTruncatesAndSaysSo|TestWriteFileToolRefusesMoreThan1MiB)$' ./cmd/mcp/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|(tools|encoding|truncated|relogin|ecriture_refusee)='
```

Les six tests passent : au moins 11 outils sont déclarés, un fichier binaire revient en base64, une lecture coupée le dit, une écriture de plus de 1 Mio est refusée et un 401 est rejoué après reconnexion.

- [ ] Le serveur déclare au moins 11 outils (5 d’origine, 3 de processus de 8.13, 3 de fichiers)
- [ ] Le binaire revient en base64
- [ ] Une lecture coupée le dit
- [ ] Un 401 est rejoué après reconnexion
- [ ] Une écriture de plus de 1 Mio est refusée
- [ ] Les six tests passent
- [ ] Aucun test n’échoue, n’est sauté ou ne plante

<details><summary>Trois indices</summary>

1. Regarde `do` dans `client.go` (lignes 116 à 136) : c’est lui qui reconnecte sur 401. Les routes de fichiers doivent passer par la même porte.
2. Notion : un résultat d’outil MCP est du texte lu par un modèle ; ce qui n’est pas du texte doit être encodé, ce qui est trop gros doit être borné.
3. Question : le serveur lit `max_bytes` + 1 octets puis ferme le corps. Que devient le `GET` côté orchestrateur, et à quelle couche le dit-on au worker ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `read_file` rend-il `encoding` et `truncated` au lieu d’un simple texte, et pourquoi `write_file` refuse-t-il un contenu de plus de 1 Mio ?

- Un octet qui n’est pas de l’UTF-8 ne survit pas à un JSON de texte : le base64 le garde, et l’agent sait comment décoder
- Un résultat d’outil entre dans le contexte du modèle : un fichier de 50 Mio le remplirait, donc une lecture bornée qui dit qu’elle est incomplète est plus utile qu’un échec
- Pour un gros fichier, `git clone` ou un `exec` qui télécharge sont les bons outils : ils ne passent pas par le contexte

</details>

## 10.11 Un secret qui n’entre que dans l’enfant

*1 h 30 ; après 10.4*

L’agent accepte un champ `secrets` dans `ExecStart` et le met dans l’environnement de la seule commande lancée. L’environnement de l’agent et la commande suivante ne le contiennent pas.

Aujourd’hui le seul moyen de donner un jeton à une commande est le champ `env`, qui se mélange aux variables ordinaires. Un champ distinct laisse les couches du dessus le traiter à part (nom au lieu de valeur, masque). Et l’agent ne doit jamais poser la valeur dans son propre environnement, qui dure aussi longtemps que la VM.

### Le travail

1. Écris les deux tests d’abord : `TestExecSecretsReachOnlyTheChild` dans `internal/packages/agent/service_test.go`, `TestGRPCExecSecretsReachOnlyTheChild` dans `grpc_server_test.go`.
   - `TestExecSecretsReachOnlyTheChild` : la commande voit la variable, `os.Environ()` de l’agent ne la contient pas, une seconde commande sans secret ne la voit pas. Il journalise `enfant=voit agent=propre suivante=propre`.
   - `TestGRPCExecSecretsReachOnlyTheChild` : avec `newTestClient` et `execOver`, un `start` dont `Secrets` vaut `{"FIRE_TEST_SECRET":"s3cr3t"}` lance `sh -c 'echo $FIRE_TEST_SECRET'`. Le test attend `s3cr3t`, puis une seconde commande sans secret qui n’affiche rien. Il journalise `grpc_enfant=voit grpc_suivante=propre`.
2. Dans `agent.proto`, ajoute `map<string,string> secrets` à `ExecStart`, avec un numéro neuf (le 5 au commit épinglé ; l’étape 8 en a peut-être pris). `make proto`.
3. Dans `agent/service.go`, ajoute les secrets au `cmd.Env` de l’enfant seulement, après `os.Environ()`.
   - N’appelle jamais `os.Setenv` : n’imite pas la fonction du démarrage de l’agent qui l’utilise (`setupMachine`).
   - Refuse avec `InvalidArgument` un nom qui n’est pas de la forme `[A-Z_][A-Z0-9_]*`, dans le service et aussi dans `grpc_server.go`.
   - Ajoute un champ `Secrets` à `commandContext`. Dans `grpc_server.go` (`Exec`), lis `start.GetSecrets()` à côté de `toEnv(start.GetEnv())` et passe-le au `commandContext` construit pour `ExecStart`. Sans ce maillon, le test du service passe et la valeur n’arrive jamais.
   - Ajoute `exec.secrets` à `GetInfo` : proto3 jette en silence un champ qu’un agent ancien ne connaît pas, et la commande partirait sans le secret (10.12 refuse alors la demande).
4. Écris en commentaire de `createCommandContext` ce qui reste. La valeur a traversé la mémoire de l’agent (le message `ExecStart`, `cmdCtx.Env`, les tampons gRPC) et reste dans la RAM libérée tant qu’elle n’est pas réécrite : aucun balayage de fichiers ne la voit. Un snapshot d’une VM qui a reçu un secret peut donc la contenir. Non vérifié ici : si redémarrer l’agent suffit à l’effacer.

### Où regarder

- [`internal/packages/agent/service.go:36-52`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L36-L52) : `createCommandContext` : `os.Environ()` plus l’`env` de la requête
- [`cmd/agent/init.go:87-99`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L87-L99) : `initEnv` : ce que le balayage doit trouver dans `/proc/1/environ`, et rien d’autre

Notions : Coffre de secrets nommés, /proc/PID/environ.

### La preuve

```bash
go test -count=1 -v -run '^(TestExecSecretsReachOnlyTheChild|TestGRPCExecSecretsReachOnlyTheChild)$' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|enfant='
```

Les deux tests passent : la commande a vu la variable, l’agent et la commande suivante ne l’ont pas, et le secret arrive aussi par le flux gRPC `Exec`.

- [ ] La commande voit le secret, l’agent et la commande suivante non
- [ ] Le secret arrive aussi par le flux gRPC `Exec`
- [ ] Les deux tests passent
- [ ] Aucun test n’échoue, n’est sauté ou ne plante

<details><summary>Trois indices</summary>

1. Lis `createCommandContext` (`agent/service.go`, lignes 36 à 52) : `os.Environ()` est l’environnement durable de l’agent, `cmd.Env` celui de l’enfant. La différence est tout le sujet.
2. Notion : `/proc/<pid>/environ` montre l’environnement que le processus a reçu à son lancement, jusqu’à sa fin.
3. Question : si la commande lance un processus de fond qui hérite de l’environnement, qui le tue, et quand la valeur disparaît-elle ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un champ `secrets` à côté de `env`, et pourquoi jamais `os.Setenv` dans l’agent ?

- `os.Environ()` de l’agent est l’environnement durable : toute commande ultérieure l’hérite, et il dure autant que la VM, snapshots compris
- `cmd.Env` ne vit que dans le processus enfant, et finit avec lui
- Un champ distinct permet à l’orchestrateur de ne faire passer que des noms par le client

</details>

## 10.12 Un coffre, des noms et un masque

*1 h 30 ; après 10.11*

Un client écrit `"secrets":["CANARY"]` dans un exec. L’orchestrateur met la valeur dans l’environnement de cette seule commande et la masque dans la sortie. Le client ne connaît que le nom, et un secret réservé à l’hôte ne peut pas être demandé.

Le champ `env` du corps d’exec fait passer la valeur par le client, et pour un agent MCP par le contexte du modèle. Le coffre est un espace de noms que tout client peut interroger : un secret que seul l’hôte doit utiliser (le jeton de poussée, 10.14) doit vivre ailleurs, sinon un exec peut le demander et le renvoyer en base64.

### Le travail

1. Écris les deux tests d’abord, dans `internal/packages/orchestrator/http_exec_test.go`, avec `newExecEnv`.
   - `TestExecResolvesSecretNamesAndMasksValues` : un nom connu donne la valeur au faux worker dans `secrets`. Un nom inconnu donne 400 `unknown secret` sans appel au worker. La valeur est remplacée par `***` dans `stdout` et `stderr`.
   - `TestExecRefusesAHostOnlySecret` : avec `FIRE2_PUSH_TOKEN` posé dans l’environnement du test, `"secrets":["PUSH_TOKEN"]` et `["GIT_PUSH"]` donnent 400 `unknown secret`.
   - Ce second test passe dès que la table du coffre est écrite, car la garde est le préfixe `FIRE2_SECRET_`. Il sert à la verrouiller contre un changement futur, pas à guider du code.
2. Ajoute un champ `map<string,string> secrets` à `ExecInSandboxRequest` (`worker.proto`), puis `make proto`.
   - Numéro : un neuf (le 5 au commit épinglé ; l’étape 8 en a peut-être pris).
   - Refus : dans `runtime`, une demande qui porte `secrets` échoue si l’agent n’annonce pas `exec.secrets` (`FailedPrecondition`, même texte qu’en 10.3).
   - Message : fais passer ce `FailedPrecondition` par le texte du worker, comme `filesHTTPError` (10.4). `execHTTPError` répondrait « sandbox not running ».
   - Suite du champ : corps HTTP, `ExecInSandboxRequest`, `sandboxmgr.Command`, `runtime.ExecRequest`, `ExecStart` (10.11).
3. Écris le coffre : au démarrage, l’orchestrateur lit ses variables `FIRE2_SECRET_<NOM>` dans une table en mémoire.
   - `NOM` : majuscules, chiffres et `_`, 32 caractères au plus. Aucune valeur n’est jamais journalisée.
   - Seules ces variables peuvent aller dans un exec. Le jeton de poussée (`FIRE2_PUSH_TOKEN`, 10.14) n’entre jamais dans cette table.
   - Le handler `exec` accepte `"secrets":[noms]` ; un nom inconnu rend 400 `unknown secret`.
   - Le test construit `HTTPHandlers` en littéral : ajoute un champ, pas un paramètre de constructeur.
4. Masque chaque valeur injectée dans `stdout` et `stderr` avant de répondre, et écris en commentaire ce que le masque ne couvre pas.
   - Valeur transformée : une valeur encodée en base64, coupée en deux ou écrite dans un fichier n’est pas masquée.
   - Processus de fond : ceux laissés derrière la commande (`cmd &`) gardent le secret dans leur environnement tant qu’ils vivent. Reprends-le dans la description de l’outil `exec_command` (`cmd/mcp/tools.go`).
   - Transport : la valeur voyage en clair entre l’orchestrateur et le worker (gRPC sans chiffrement). La protection est la règle de 3.1 : une adresse privée ou Tailscale.
5. Ajoute `secrets` (liste de noms) à `execInput` de l’outil `exec_command` de `cmd/mcp/tools.go`. Si l’étape 8 a ajouté `POST …/processes`, n’y accepte pas `secrets` : un processus de fond garderait la valeur dans `/proc/<pid>/environ` aussi longtemps qu’il vit.

### Où regarder

- [`internal/packages/orchestrator/http.go:72-76`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L72-L76) : `execRequest` : le corps à étendre
- [`internal/packages/orchestrator/http_exec_test.go:77-98`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L77-L98) : `newExecEnv` : le modèle pour tester une route devant un faux worker
- [`proto/worker/v1/worker.proto:76-81`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L76-L81) : `ExecInSandboxRequest` : les champs 1 à 4 sont pris
- [`internal/packages/orchestrator/http.go:38-50`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L38-L50) : `NewHTTPHandlers` : où brancher la configuration du push

Notions : Coffre de secrets nommés, /proc/PID/environ.

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^(TestExecResolvesSecretNamesAndMasksValues|TestExecRefusesAHostOnlySecret)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)'
ID=$(f2 new)
echo "== la commande qui demande le secret l'utilise, le client ne le voit pas"
R=$(f2 api POST "/api/sandboxes/$ID/exec" '{"command":["sh","-c","printenv CANARY; test ${#CANARY} -eq 25 && echo longueur_ok"],"secrets":["CANARY"]}' | sed '$d')
echo "$R" | jq -r '.stdout'
echo "== la commande suivante, sans le demander, ne le voit pas"
f2 api POST "/api/sandboxes/$ID/exec" '{"command":["sh","-c","printenv CANARY; echo code=$?"]}' | sed '$d' | jq -r '.stdout'
echo "== nom inconnu, et environnement des processus"
f2 api POST "/api/sandboxes/$ID/exec" '{"command":["true"],"secrets":["NOPE"]}' | tail -n 1 | sed 's/^/inconnu /'
echo "environ=$(f2 run $ID 'grep -l F2CANAR[Y] /proc/[0-9]*/environ 2>/dev/null | wc -l' | head -n 1)"
f2 clean
```

La sortie montre `***` à la place de la valeur, `longueur_ok` (la commande avait bien la valeur), `code=1` pour la commande sans secret, un 400 pour un nom inconnu, aucun processus qui garde la valeur, et les deux tests passent.

Même préparation qu’en 10.4, avec le code de cette tâche. Relance l’API d’essai en mettant la variable devant : `FIRE2_SECRET_CANARY=F2CANARY_7c1e5a9b3d2f4081 bash ~/fire2-api-essai.sh` (1.7). Pas de `make sandbox-start` : il démarre ses propres workers.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La valeur du secret n’apparaît jamais dans ce que le client reçoit
- [ ] La commande a vu la valeur (longueur 25) et le client ne reçoit que `***`
- [ ] La commande suivante, sans secret, n’a pas la variable
- [ ] Un nom inconnu donne 400 et aucun processus ne garde la valeur
- [ ] Les deux tests du coffre passent

<details><summary>Trois indices</summary>

1. Lis `execRequest` (`http.go:72`) et `newExecEnv` (`http_exec_test.go:77`) : le corps à étendre et le faux worker qui note ce qu’il reçoit.
2. Notion : tout nom de la table du coffre est demandable par n’importe quel client. Un secret que seul l’hôte doit utiliser ne peut donc pas y être.
3. Question : le masque remplace la valeur par `***`. Une commande hostile lit la variable et l’affiche en base64. Qu’est-ce qui l’arrête, et que perds-tu à autoriser Internet dans cette VM ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le client ne donne-t-il que le nom du secret, et que ne couvre pas le masquage de la sortie ?

- Une valeur donnée par le client passe par son contexte (le contexte du modèle pour un agent MCP) et par ses journaux ; un nom ne révèle rien
- Le masque ne voit que la valeur telle quelle : une valeur encodée, coupée en deux ou écrite dans un fichier lui échappe
- Pendant la commande, la valeur est dans `/proc/<pid>/environ` et la commande peut l’envoyer où elle veut : le masque protège des fuites par accident, pas d’un code hostile

</details>

## 10.13 Pousser un patch vers un dépôt nu depuis l’hôte

*1 h 45 ; après 10.4*

Une fonction de l’orchestrateur prend un patch, une URL, une branche de base et une branche de travail, et pousse le patch depuis un clone neuf fait par l’hôte. Elle refuse une URL hors liste, une branche hors préfixe ou égale à la base, et un patch qui touche `.git/` ou `.github/workflows/`. Elle ne laisse aucun dossier temporaire.

Un `git push` depuis la VM demande un jeton dans la VM, donc dans un snapshot et dans le contexte de l’agent. Si l’hôte pousse, il traite un patch venu d’un code qui peut être hostile. Cette tâche écrit cette partie sans HTTP ni jeton, contre un dépôt nu local, pour la tester à fond avant d’y brancher un secret.

### Le travail

1. Écris les tests d’abord, dans `internal/packages/orchestrator/git_push_test.go`, avec le vrai `git` et un dépôt nu dans `t.TempDir()`.
   - `TestGitPushPushesAWorkingBranchToABareRepo` : journalise `branche_poussee=oui`.
   - `TestGitPushRefusesWhatIsNotAllowed` : une table de six cas qui journalise `refus=6/6`. Les cas : URL hors liste, branche égale à la base, branche hors préfixe, patch vers `.github/workflows/`, patch vers `.git/`, et patch vers `.github/workflows/` écrit en diff simple, sans ligne `diff --git`.
   - `TestGitPushRefusesAnExistingBranchOfAnotherHistory`.
   - `TestGitPushIgnoresHostGitConfig` : un faux `git` dans le `PATH` note son environnement, où l’on lit `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1` et un `HOME` dans le dossier temporaire.
   - `TestGitPushCleansItsTempDir` : journalise `temp_restants=0` après un succès et après un `git am` qui échoue.
2. Écris `git_push.go` : `GitPush(ctx, cfg, req) (commit string, err error)`, avec `cfg` (URL permises, préfixe de branche) et des erreurs distinctes (`ErrRemoteNotAllowed`, `ErrBadBranch`, `ErrBadPatch`, `ErrBranchExists`). Compare les URL sans `/` ni `.git` final. Valide la branche avec `git check-ref-format --branch`.
3. Vérifie le patch comme une donnée non fiable, en deux temps : avant `git am`, puis avant le push.
   - Avant `git am` : lis ses lignes `diff --git a/X b/Y` et refuse un chemin sous `.git/` ou `.github/workflows/`, ou qui contient `..`. Un jeton qui pousse un workflow fait tourner du code sur les secrets du dépôt.
   - Cette lecture ne suffit pas : `git am` accepte aussi un diff simple, sans ligne `diff --git`.
   - Après `git am` et avant le push : compare l’arbre à son état d’avant avec `git diff --name-only -z <commit d'avant>..HEAD` et refuse les mêmes chemins (`ErrBadPatch`, rien n’est poussé).
4. Sur l’hôte, dans `os.MkdirTemp("", "fire2-push-")` (0700) supprimé par `defer` : `git clone --depth 1 --branch <base>` avec `-c core.hooksPath=/dev/null`, `git am` avec une identité fixée, `git push origin HEAD:refs/heads/<branche>`, jamais `--force` (un refus de poussée donne `ErrBranchExists`). Chaque `git` reçoit `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, `HOME=<dossier temporaire>` et `GIT_TERMINAL_PROMPT=0` : la configuration de l’hôte (`credential.helper`, `url.insteadOf`, `core.hooksPath`) ne s’applique pas. Délai global de 2 minutes par le contexte.

Notions : Patch git (format-patch, am).

### La preuve

```bash
go test -count=1 -v -run '^(TestGitPushPushesAWorkingBranchToABareRepo|TestGitPushRefusesWhatIsNotAllowed|TestGitPushRefusesAnExistingBranchOfAnotherHistory|TestGitPushIgnoresHostGitConfig|TestGitPushCleansItsTempDir)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)|(branche_poussee|refus|temp_restants)='
```

Les cinq tests passent : la branche arrive dans le dépôt nu, les six cas interdits sont refusés et l’hôte ne laisse aucun dossier temporaire.

- [ ] La branche est poussée dans le dépôt nu
- [ ] Les six cas interdits sont refusés
- [ ] Aucun dossier temporaire ne reste, succès ou échec
- [ ] Les cinq tests passent
- [ ] Aucun test n’échoue, n’est sauté ou ne plante

<details><summary>Trois indices</summary>

1. Lis `git help am` et `git help format-patch` : les lignes `diff --git a/X b/Y` sont le seul endroit où un patch nomme ses fichiers.
2. Notion : `GIT_CONFIG_GLOBAL=/dev/null` et `GIT_CONFIG_NOSYSTEM=1` coupent la configuration de l’utilisateur et du système pour un processus `git`.
3. Question : l’URL de destination est comparée à une liste. Pourquoi sans `/` ni `.git` final, et que se passerait-il avec une comparaison de préfixe ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi vérifier le patch ligne par ligne, alors que la VM est celle de l’utilisateur ?

- Le patch vient d’un code qui tourne dans la VM, donc d’un code que l’hôte ne contrôle pas
- Un jeton qui pousse un fichier de `.github/workflows/` fait tourner du code avec les secrets du dépôt
- `git am` applique ce que le patch dit : un diff simple passe la lecture des lignes `diff --git`, donc le contrôle final porte sur la liste des fichiers modifiés après `git am`, avant le push

</details>

## 10.14 Brancher la poussée sur l’API et le jeton

*1 h 45 ; après 10.3, 10.10, 10.12, 10.13, 10.4*

`POST …/git/push` lit le patch dans la VM, le pousse avec le jeton de l’hôte par la fonction de 10.13 et rend `{"branch","commit","pr_url"}`. `pr_url` ouvre la pull request : `https://github.com/PROPRIÉTAIRE/DÉPÔT/compare/BRANCHE?expand=1` sur GitHub, vide ailleurs. L’hôte n’ouvre rien. Le jeton n’arrive à `git` que par `GIT_ASKPASS` : jamais dans la VM, un argument ou `.git/config`, et aucun exec ne peut le demander.

Si l’hôte pousse mais laisse le client choisir l’URL, il envoie le jeton où le client veut : le jeton doit être lié à ses destinations, comme un secret par hôte dans les proxys de secrets que la recherche a lus. Et il vit hors du coffre des exec (10.12), sinon un client écrit `"secrets":[…]` et le reçoit dans la VM.

### Le travail

1. Écris les trois tests d’abord, dans `git_push_test.go`.
   - `TestGitPushPassesTheTokenOnlyThroughAskpass` : un faux `git` dans le `PATH` note ses arguments, son environnement et le `.git/config` du clone. Le jeton n’est ni dans les arguments, ni dans le config, ni dans le script askpass, seulement dans l’environnement du processus.
   - `TestGitPushPullRequestURL` : `https://github.com/p/d` ou `https://github.com/p/d.git` donne `https://github.com/p/d/compare/BRANCHE?expand=1` ; une URL `file://` ou d’un autre hébergeur donne une chaîne vide.
   - `TestGitPushRouteMapsErrors` : 403 pour une URL hors liste, 400 `invalid branch`, 422 pour un patch refusé, 409 pour une branche existante, 502 `remote authentication failed` pour `ErrRemoteAuth`.
2. Ajoute la configuration de l’orchestrateur : `FIRE2_PUSH_REMOTES` (URL exactes séparées par des virgules), `FIRE2_PUSH_BRANCH_PREFIX` (`fire2/` par défaut) et `FIRE2_PUSH_TOKEN`. Ce dernier n’est jamais dans la table du coffre de 10.12, ni journalisé. Ajoute un champ à `HTTPHandlers`.
3. Étends `GitPush` pour que le jeton n’arrive à `git` que par `FIRE2_GIT_TOKEN` et un script `GIT_ASKPASS`.
   - L’orchestrateur recopie `FIRE2_PUSH_TOKEN` dans `FIRE2_GIT_TOKEN`, posé dans l’environnement des seuls processus `git` qui parlent au réseau : le clone de 10.13 (un dépôt de base privé ne se clone pas sans jeton) et la poussée.
   - Écris dans le dossier temporaire un script `GIT_ASKPASS` sans le jeton : il répond `x-access-token` à `Username` et le contenu de `FIRE2_GIT_TOKEN` au reste.
   - Ajoute `ErrRemoteAuth` : quand la sortie d’erreur de `git` dit `Authentication failed`, `terminal prompts disabled` ou `Repository not found`, rends-la avant `ErrBranchExists`. Non vérifié ici : le texte exact dépend de la version de git.
4. Ajoute `POST /{id}/git/push`, corps `{"path","remote","base_branch","branch"}`.
   - Contrôles : d’abord ceux de `exec` (la fonction commune de 10.4), puis les refus de 10.13 traduits : 403 `remote not allowed`, 400 `invalid branch`, 422, 409, 502 `remote authentication failed`.
   - Réponse : ajoute `pr_url`, calculé depuis `remote` par une petite fonction que teste `TestGitPushPullRequestURL`.
   - Patch dans la VM : un `exec` l’écrit dans `/tmp/fire2-push.patch` avec `git -c safe.directory=<path> format-patch --binary --stdout <merge-base de HEAD et origin/base_branch>..HEAD`.
   - `safe.directory` : `exec` tourne en root et le dépôt appartient peut-être à `user` (8.12), alors Git refuse avec `detected dubious ownership` (code 128). Git 2.43, celui d’Ubuntu 24.04, accepte `-c safe.directory` en ligne de commande (non vérifié ici).
   - Ajoute la même option à tout autre `git` lancé par `exec` dans cette tâche, comme le calcul du merge-base.
   - Passe `path` et `base_branch` en arguments du `sh -c`, jamais collés dans la chaîne.
   - Lis ensuite le fichier par `Manager.ReadFile` (10.3), plafond de 8 Mio, et supprime-le dans la VM.
5. Ajoute l’outil MCP `git_push_branch` (id, path, remote, base_branch, branch), traduis 403, 409 et 422 en messages qui disent quoi changer, et ajoute son nom à la liste de `TestTools` (10.10).

### Où regarder

- [`internal/packages/orchestrator/http.go:510-570`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510-L570) : les contrôles de `exec` à réutiliser avant de toucher à la VM
- [`internal/packages/orchestrator/http_exec_test.go:77-98`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L77-L98) : `newExecEnv` : le modèle pour tester une route devant un faux worker
- [`cmd/mcp/tools.go:122-136`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L122-L136) : l’outil `exec_command` : annotations et traduction d’erreurs à imiter
- [`internal/packages/orchestrator/http.go:38-50`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L38-L50) : `NewHTTPHandlers` : où brancher la configuration du push

Notions : GIT_ASKPASS, Coffre de secrets nommés.

### La preuve

```bash
echo "== tests Go"
go test -count=1 -v -run '^(TestGitPushPassesTheTokenOnlyThroughAskpass|TestGitPushPullRequestURL|TestGitPushRouteMapsErrors)$' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)'
rm -rf /tmp/f2-depot.git /tmp/f2-semis
git init -q --bare -b main /tmp/f2-depot.git
git clone -q /tmp/f2-depot.git /tmp/f2-semis 2> /dev/null
printf 'a\n' > /tmp/f2-semis/a
git -C /tmp/f2-semis add a
git -C /tmp/f2-semis -c user.name=t -c user.email=t@t.invalid commit -q -m base
git -C /tmp/f2-semis push -q origin HEAD:main
ID=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2 run $ID 'set -e; git init -q -b main /home/user/d; cd /home/user/d; printf "a\n" > a; git add a; git -c user.name=t -c user.email=t@t.invalid commit -q -m base; git update-ref refs/remotes/origin/main HEAD; git switch -q -c travail; printf "b\n" >> a; git -c user.name=agent -c user.email=agent@sandbox.invalid commit -q -am change' > /dev/null
AVANT=$(ls -d /tmp/fire2-push-* 2>/dev/null | wc -l)
echo "== poussée d'une branche par l'hôte"
R=$(f2 api POST "/api/sandboxes/$ID/git/push" '{"path":"/home/user/d","remote":"file:///tmp/f2-depot.git","base_branch":"main","branch":"fire2/essai"}')
echo "$R" | tail -n 1 | sed 's/^/push /'
echo "$R" | head -n 1 | jq -e 'has("pr_url") and .pr_url == ""' > /dev/null && echo pr_url_vide_hors_github=oui
[ "$(git -C /tmp/f2-depot.git show fire2/essai:a | tail -n 1)" = b ] && echo branche_poussee=oui
echo "== ce qui doit être refusé"
f2 api POST "/api/sandboxes/$ID/git/push" '{"path":"/home/user/d","remote":"file:///tmp/f2-autre.git","base_branch":"main","branch":"fire2/x"}' | tail -n 1 | sed 's/^/remote_inconnu /'
f2 api POST "/api/sandboxes/$ID/git/push" '{"path":"/home/user/d","remote":"file:///tmp/f2-depot.git","base_branch":"main","branch":"main"}' | tail -n 1 | sed 's/^/branche_main /'
f2 api POST "/api/sandboxes/$ID/exec" '{"command":["true"],"secrets":["PUSH_TOKEN"]}' | tail -n 1 | sed 's/^/exec_secret_hote /'
echo "== le jeton n'est pas dans la VM, et l'hôte a nettoyé"
R=$(f2 run $ID 'grep -rIl F2CANAR[Y] /home /tmp /etc 2>/dev/null | wc -l; grep -l F2CANAR[Y] /proc/[0-9]*/environ 2>/dev/null | wc -l; echo balaye=oui' | head -n 3)
[ "$(echo "$R" | grep -c '^balaye=oui$')" = 1 ] && [ "$(echo "$R" | head -n 2 | awk '{s+=$1} END {print s}')" = 0 ] && echo jeton_dans_vm=non
[ "$(ls -d /tmp/fire2-push-* 2>/dev/null | wc -l)" = "$AVANT" ] && echo temp_nettoye=oui
f2 clean
```

La branche existe dans le dépôt nu avec le commit de la VM, et `pr_url` est vide (dépôt hors GitHub). Une destination hors liste donne 403, la branche `main` 400, un exec qui demande le jeton 400. Le jeton est absent des fichiers et des environnements de la VM, et l’hôte ne laisse aucun dossier temporaire.

- Même préparation qu’en 10.4, avec le code de cette tâche. L’image `dev` de l’étape 9 fournit git dans la VM.
- L’orchestrateur d’essai tourne sur cette machine, avec TMPDIR vide ou `/tmp`, relancé par `FIRE2_PUSH_TOKEN=F2CANARY_9f8e7d6c5b4a3921 FIRE2_PUSH_REMOTES=file:///tmp/f2-depot.git bash ~/fire2-api-essai.sh` (1.7).
- Mets-y le faux jeton `F2CANARY_…` tel quel, jamais un jeton réel : seule la recette de 10.16 en prend un.
- Non vérifié par cette preuve : une poussée vers un dépôt `file://` n’appelle jamais `GIT_ASKPASS` (essayé à blanc). Seul `TestGitPushPassesTheTokenOnlyThroughAskpass` couvre le jeton ici ; la recette de 10.16 le fait passer par un vrai dépôt https.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La poussée répond 200, la branche contient la modification de la VM, et `pr_url` est vide hors GitHub
- [ ] Une destination hors liste donne 403, la branche `main` 400, et un exec qui demande le jeton 400
- [ ] Le jeton est introuvable dans la VM, balayage bien exécuté
- [ ] L’hôte n’a laissé aucun dossier temporaire de poussée
- [ ] Les trois tests passent

<details><summary>Trois indices</summary>

1. Lis les contrôles de `exec` (`http.go`, lignes 510 à 570) : la nouvelle route les répète avant toute action sur la VM.
2. Notion : `GIT_ASKPASS` pointe un programme que git lance pour obtenir un nom ou un mot de passe ; le jeton y arrive par l’environnement du seul processus, pas par l’URL ni par les arguments.
3. Question : le patch vient de la VM, donc d’un code qui peut être hostile. Qu’a-t-il le droit de modifier dans le dépôt cible, et que lui interdis-tu ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’orchestrateur refuse-t-il une URL absente de `FIRE2_PUSH_REMOTES`, et pourquoi le jeton n’est-il pas dans le coffre des exec ?

- Le jeton part vers l’URL qu’on lui donne : un client qui choisit l’URL peut se faire envoyer le jeton, qui n’est pas le sien
- Tout nom du coffre des exec est demandable par un client : un jeton qui y serait finirait dans l’environnement d’une commande de la VM, où `base64` ou un envoi réseau le sort
- Le préfixe de branche et l’interdiction de `--force` bornent ce qu’un jeton trop large pourrait faire, mais la vraie borne reste un jeton limité à ce dépôt chez le fournisseur

</details>

## 10.15 Chercher un canari dans toute la VM

*1 h 30 ; après 10.12*

Un script `test/secrets/sweep.sh` cherche un canari et les formes de jetons connues dans l’environnement et la ligne de commande de tous les processus, et dans les fichiers de tous les systèmes de fichiers montés en écriture, tmpfs compris. Il voit un canari planté, dit `propre` après nettoyage, et dit `INCOMPLET` s’il n’a pas fini à temps.

Dire qu’un secret n’est pas dans la VM ne vaut rien sans un moyen de le chercher, et un balayage qui n’a jamais rien trouvé ne prouve pas qu’il sait trouver. Dans la VM, `/tmp`, `/run` et `/dev/shm` sont des tmpfs en RAM : un secret écrit là finirait dans un snapshot mémoire sans toucher le disque.

**Avant de commencer, parie.** Après suppression d’un fichier qui contenait le canari et un `sync`, le volume brut vu depuis l’hôte contient-il encore le canari ? Ton script de balayage, lui, dira `propre`.

### Le travail

1. Écris le script `test/secrets/sweep.sh` en `sh`, sans extension bash.
   - Entrée : un motif facultatif en `$1`, une expression régulière étendue au sens de `grep -E`. Motifs par défaut : `F2CANAR[Y]_[0-9a-f]{16}`, `gh[pousr]_[A-Za-z0-9]{20,}` et `github_pat_[A-Za-z0-9_]{20,}`.
   - Écris `F2CANAR[Y]` et non le mot entier : le motif ne se reconnaît pas lui-même, sinon le balayage trouve sa propre ligne de commande.
   - Pose en tête du script une liste d’exclusions de préfixes, vide au départ.
   - Un canari passé en argument d’un processus de fond (étape 8) est écrit dans le `meta.json` de l’agent (8.5, en option) : le balayage le trouve, c’est voulu. Non vérifié ici : le canari de cette preuve passe par `exec` et l’environnement.
2. Dans le script, balaie les processus, puis les fichiers des montages `ext4` et `tmpfs`, avec un délai global de 100 s.
   - Processus : `/proc/[0-9]*/environ` et `/proc/[0-9]*/cmdline` de tous les processus sauf le sien.
   - Fichiers : ceux de chaque montage `ext4` ou `tmpfs` lu dans `/proc/mounts`, par `find <montage> -xdev -type f -size -64M`.
   - Test d’un fichier : `tr '\0' '\n' < fichier | grep -q -E`, pas `grep -a -l`. Un fichier de zéros n’a pas de fin de ligne : `grep -a` le garde entier en mémoire (deux fois sa taille mesurée), et la VM a 256 Mio.
   - Délai : 100 s, car la trousse coupe `curl` à 120 s. Au-delà, la dernière ligne dit `balayage=INCOMPLET`. Tue le minuteur à la fin.
   - Minuteur en tâche de fond : redirige sa sortie, `( sleep 100; kill $B 2>/dev/null ) > /dev/null 2>&1 &`. L’agent attend la fermeture de la sortie de tous les processus nés de la commande : un `sleep` resté en vie ferait attendre 100 s et fausserait la durée mesurée.
   - Mesure la durée sur une sandbox vierge de l’image `dev` : elle a des dizaines de milliers de fichiers sous `/usr` et le script lance deux processus par fichier. Non vérifié ici : qu’il tienne en 100 s.
   - Si la durée dépasse 60 s, ajoute `/usr/share` et `/usr/lib` aux exclusions (un client n’y écrit pas par défaut) et note-le dans `docs/secrets.md`.
3. Sortie : `proc_environ=N`, `proc_cmdline=N`, `fichiers=N`, les chemins touchés (jamais leur contenu, pour ne pas recopier le secret), puis une dernière ligne `balayage=propre`, `balayage=TROUVE` ou `balayage=INCOMPLET`. Le code de sortie vaut 0 dans les trois cas : trouver est un résultat, pas une erreur.
4. Lance le script sur une sandbox vierge : il doit dire `propre`. Fais ensuite la contre-épreuve avec un canari planté.
   - Si un fichier de l’image elle-même (sous `/usr`) correspond à un motif, ajoute son préfixe aux exclusions avec un commentaire qui dit pourquoi.
   - Contre-épreuve : plante un canari dans un fichier de `/tmp` (tmpfs), un fichier de `/home/user` (disque) et l’environnement d’un processus de fond.
   - Le balayage doit alors dire `TROUVE`, puis `propre` une fois le tout retiré.
5. Regarde le volume depuis l’hôte : écris le canari dans `/home/user/c2`, supprime le fichier, puis compte les occurrences sur le volume brut.
   - Séquence : `printf` du canari dans `/home/user/c2`, `sync`, suppression du fichier, `sync`.
   - Comptage avec `f2h` : `dd if=/dev/mapper/fire2-sb-<id> bs=1M status=none | tr '\0' '\n' | grep -a -c`. Jamais `grep -a` direct sur le volume : ses blocs vides sont des zéros sans fin de ligne, et l’image fait 8 Gio.
   - Écris le résultat dans `docs/secrets.md` (la preuve ne vérifie pas ce fichier), avec ce que le balayage ne voit pas : la RAM libre, les blocs libérés, la mémoire des processus et de l’agent.
   - Écris-y aussi que la seule protection contre un snapshot est de ne pas snapshotter une VM qui a reçu un secret. Même sans processus de fond déclaré, ce qu’un `exec` laisse derrière lui (`cmd &`) garde le secret dans son environnement.
   - Écris-y enfin que la valeur voyage en clair entre l’orchestrateur et le worker : la protection est l’adresse privée ou Tailscale de 3.1.

### Où regarder

- [`cmd/agent/init.go:61-71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L61-L71) : les montages de l’agent init : `/tmp`, `/run`, `/dev/shm` en tmpfs
- [`docs/ARCHITECTURE.md:37`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L37) : le disque d’une VM : le nœud de bloc `/dev/mapper/fire2-sb-<id>`
- [`internal/packages/thin/pool.go:1-12`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L1-L12) : le nom des volumes, `fire2-sb-<id>`
- [`cmd/agent/init.go:87-99`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L87-L99) : `initEnv` : l’environnement de départ des commandes, quatre variables sans secret

Notions : Canari, Balayage, /proc/PID/environ.

### La preuve

```bash
ID=$(f2 new)
C="F2CANARY_$(head -c 8 /dev/urandom | od -An -tx1 | tr -d ' \n')"
S=$(cat test/secrets/sweep.sh)
f2 run $ID "printf %s $C > /tmp/c1; printf %s $C > /home/user/c2; sync; env CANARY_VAL=$C setsid sleep 300 > /dev/null 2>&1 < /dev/null &" > /dev/null
sleep 1
echo "== canari planté : le balayage doit le voir"
F2_DELAI=200 f2 run $ID "$S" > /tmp/f2-balayage
grep -E '^balayage=' /tmp/f2-balayage | sed 's/^/avant /'
grep -E '^(proc_environ|fichiers)=' /tmp/f2-balayage | sed 's/^/avant /'
echo "== nettoyage, puis nouveau balayage"
f2 run $ID 'for p in /proc/[0-9]*; do grep -qa CANARY_VAL $p/environ 2>/dev/null && kill ${p#/proc/}; done; rm -f /tmp/c1 /home/user/c2; sync; sleep 1' > /dev/null
F2_DELAI=200 f2 run $ID "$S" | grep -E '^balayage=' | sed 's/^/apres /'
echo "== trace sur le volume brut"
echo "volume_trace=$(f2h "test -b /dev/mapper/fire2-sb-$ID && timeout 120 dd if=/dev/mapper/fire2-sb-$ID bs=1M status=none | tr '\0' '\n' | LC_ALL=C grep -a -c 'F2CANAR[Y]_'" | tail -n 1)"
f2 clean
```

Avant le nettoyage le balayage dit TROUVE avec au moins un processus et deux fichiers ; après, il dit propre ; la dernière ligne donne un nombre, la trace que laisse le volume brut.

Même préparation qu’en 10.4, avec le code de cette tâche. Le script `test/secrets/sweep.sh` de cette tâche est dans ton clone.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Canari planté : le balayage dit TROUVE
- [ ] Au moins un processus porte le canari dans son environnement
- [ ] Les deux fichiers plantés (tmpfs et disque) sont trouvés
- [ ] Après nettoyage le balayage dit propre
- [ ] Le volume brut a été lu depuis l’hôte et donne un nombre

<details><summary>Trois indices</summary>

1. Lis les montages de l’agent init (`cmd/agent/init.go`, lignes 61 à 71) : trois répertoires en tmpfs. Un `find -xdev` sur `/` ne les voit pas.
2. Notion : le motif `F2CANAR[Y]` trouve le texte `F2CANARY`, mais pas la ligne qui contient le motif lui-même, car le motif écrit `[Y]` avec ses crochets là où le texte cherché écrit `Y`.
3. Question : que verrait un balayage de `/proc/*/environ` si le canari était dans l’environnement du processus qui lance le balayage lui-même ? Comment l’exclure sans exclure un vrai fautif ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Le balayage rend `propre`. Pourquoi cela ne prouve-t-il pas qu’un snapshot de la VM ne contient pas le secret ?

- Un balayage ne lit que ce que le système lui montre : les pages de RAM libérées par un processus mort ne sont pas remises à zéro et ne sont dans aucun fichier de `/proc`
- Les blocs de disque d’un fichier supprimé restent sur le volume tant qu’ils ne sont pas réutilisés, comme la mesure de l’hôte le montre
- Le balayage est un filet, pas une preuve : la garantie vient de ne jamais poser le secret ailleurs que dans l’environnement d’une commande, et de masquer sa sortie

</details>

## 10.16 Un agent de dev travaille de bout en bout

*1 h 45 ; démo de l’étape ; après 10.10, 10.14, 10.15*

Un test `recette` pilote fire2 uniquement par les outils MCP : il clone un fork d’Express v5.3.0, installe, lance les tests, démarre un serveur et l’appelle, modifie un fichier, pousse une branche, puis balaie la VM sans y trouver le canari.

Chaque brique de l’étape marche seule. Ce qui compte pour un agent, c’est qu’elles s’enchaînent sans qu’il touche un secret. Sans cette recette, la première régression (un jeton dans `env`, un `rename` qui échoue sur un tmpfs) se découvre en production. Le scénario est celui de la recherche (`recherche/60-besoins-agents-dev.md` §7.2, étapes 1 à 10 et 12), sans l’ouverture de la pull request : l’hôte rend l’adresse qui l’ouvre, et la personne garde la main.

**La démo.** L’agent clone Express v5.3.0, installe, lance les tests, démarre le serveur d’exemple et l’appelle, modifie le `Readme.md` et pousse une branche sur un fork d’essai, en n’appelant que des outils MCP. On montre la sortie des tests, le `Hello World` du serveur, la branche sur la page du fork, l’adresse qui ouvre la pull request, et la ligne `balayage=propre` : le canari est introuvable dans la VM.

### Le travail

1. Crée chez toi un fork public d’`expressjs/express`, renomme-le `f2-essai-express`, puis ajoute-y une branche et un jeton limité à ce fork.
   - Branche : crée `essai-v5.3.0` au commit `cf6722bf89a86905281d9160b6482e08166b5ef0` (le tag `v5.3.0`, lu par la recherche le 23/12/2026).
   - Jeton : fine-grained, limité à ce seul fork, avec le droit d’écrire le contenu, qui expire sous 90 jours. 24 h suffisent pour un seul essai, mais la recette hebdomadaire de 17.4 le réutilise.
   - Jamais un jeton personnel. Le jeton vit dans l’environnement de l’orchestrateur d’essai sur ta machine, et nulle part ailleurs.
2. `createInput` (`tools.go`) n’avait pas `network` : l’étape 7 (tâche 7.2) l’a ajouté, vérifie qu’il y est. Il a déjà `image`, `vcpu_count` et `mem_size_mib`. La recette crée la sandbox avec la plus petite taille qui a passé en 9.14 (`docs/mesures/etape9-express.md`).
3. Dans `cmd/mcp`, écris `recette_test.go` avec `//go:build recette` : `TestRecetteDevAgent` monte le serveur en mémoire comme `connect` dans `main_test.go`, mais avec un vrai `apiClient` vers `FIRE2_API_URL`. Il n’appelle que des outils MCP.
4. Écris les neuf étapes du test, chacune journalisée `etape=<nom> ok` seulement après avoir vérifié son résultat.
   - `clone` : lit `F2_DEPOT_URL` (clone et `remote` du push), crée la sandbox (image `dev`, `network` `internet`), puis `git clone --depth 1 --branch essai-v5.3.0`. `git rev-parse HEAD` vaut `cf6722bf…`.
   - `installation` : `npm install` sort avec 0. Puis `chown -R user:user <dépôt>` : un processus de fond (`user`, 8.12) ne peut pas écrire dans ce que `exec` (root) a créé. `ecriture_fond` : `start_process` lance `sh -c 'touch .cache-q10 && echo ok'` dans le dépôt, et la sortie lue vaut `ok`.
   - `git_apres_fond` : un `start_process` fait `git init` dans un dossier neuf de `/home/user`. Puis `git -C <dossier> status` par `exec_command` réussit, grâce à `-c safe.directory=<dossier>` ou à `runuser -l user -c '…'`, et non `fatal: detected dubious ownership`.
   - `tests_verts` : `npm test`, sortie qui finit par `passing`, avec `secrets` à `CANARY`. `serveur_appele` : `start_process` lance `node examples/hello-world/index.js`, `curl -fsS localhost:3000` rend `Hello World`, `kill_process`, puis le même `curl` échoue.
   - `commit` : `read_file` puis `write_file` de `Readme.md` avec une ligne de plus, `git -c safe.directory=<dépôt> switch -c fire2/recette-<horodatage>` (préfixe de 10.14, nom neuf, sinon 409), puis `git -c safe.directory=<dépôt> -c user.name=agent -c user.email=agent@sandbox.invalid commit -am …`. Tout `git` du dépôt porte `-c safe.directory`. Pas d’identité git globale dans l’image `dev`.
   - `push` : outil `git_push_branch` avec `base_branch` `essai-v5.3.0`, puis `git ls-remote` sur l’hôte doit lister la branche. Journal : `etape=push ok branche=<nom> pr=<adresse>`, où l’adresse est le `pr_url` de la réponse et finit par `/compare/<nom>?expand=1`.
   - `balayage` : exec de `../../test/secrets/sweep.sh`, lu sur l’hôte (le test s’exécute dans `cmd/mcp`). Il doit finir par `balayage=propre` ; journal `etape=balayage ok propre`.
   - Durée du balayage : mesure-la après `npm install`. Si elle dépasse 80 s, ajoute aux exclusions du script le `node_modules` du clone et le cache npm (`npm config get cache`, un `.npm` du dossier personnel), et note dans `docs/secrets.md` que ces dossiers ne sont plus balayés.
5. Termine par `delete_sandbox` dans un `t.Cleanup`, même si une étape a échoué, pour que `f2 inv apres` compte juste.
   - Attente : `delete_sandbox` est asynchrone et `f2 clean` ne connaît pas cette sandbox. Le `t.Cleanup` interroge `get_sandbox` chaque seconde, 60 s au plus, jusqu’à `stopped`, `failed` ou 404.
   - Branche : elle reste sur le fork d’essai ; supprime-la à la main de temps en temps, le jeton ne sert qu’à en créer.
   - Pull request : hors de cette recette ; tu l’ouvres toi-même avec l’adresse rendue.

### Où regarder

- [`cmd/mcp/main_test.go:80-94`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main_test.go#L80-L94) : `connect` : serveur et client MCP reliés en mémoire
- [`cmd/mcp/tools.go:16-23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L16-L23) : `createInput` : les champs de création exposés à l’agent
- [`cmd/mcp/main.go:31-50`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L31-L50) : les variables lues au démarrage : `FIRE2_API_URL`, `FIRE2_TOKEN`

Notions : MCP (Model Context Protocol), Canari.

### La preuve

```bash
f2 inv avant > /dev/null
case "$F2_DEPOT_URL" in
  https://github.com/*/f2-essai-*)
    echo depot_essai=oui
    FIRE2_API_URL="http://$API_HOST" FIRE2_TOKEN="${FIRE2_TOKEN:-$(cat .sandbox/token-local)}" F2_DEPOT_URL="$F2_DEPOT_URL" \
      go test -tags recette -timeout 20m -count=1 -v -run '^TestRecetteDevAgent$' ./cmd/mcp/ 2>&1 | grep -E 'recette_test.go|^(--- |ok|FAIL|panic)'
    echo "== branche vue depuis l'hôte"
    git ls-remote --heads "$F2_DEPOT_URL" 'refs/heads/fire2/*' | wc -l | sed 's/^/branches_fire2=/' ;;
  *) echo depot_essai=non ;;
esac
f2 clean
f2 inv apres | grep -E '^residu='
```

Neuf étapes `ok` dont le push (avec le nom de la branche et l’adresse de la pull request) et le balayage propre, le test passe, la branche est visible sur le fork, et rien ne reste sur la machine du worker (`residu=0`).

- Exporte F2_DEPOT_URL, l’URL https du fork d’essai sur GitHub (`https://github.com/…/f2-essai-express`), sans `.git` final : la commande refuse toute autre URL.
- L’orchestrateur d’essai tourne avec FIRE2_PUSH_TOKEN (le jeton fine-grained du pas 1, jamais un jeton personnel), FIRE2_PUSH_REMOTES (la même URL) et FIRE2_SECRET_CANARY=F2CANARY_0123456789abcdef, mis devant `bash ~/fire2-api-essai.sh` (1.7).
- La VM atteint Internet (étape 7), son image est celle de l’étape 9 et son agent celui de cette étape.

- [ ] Le dépôt visé est un dépôt d’essai `f2-essai-…`
- [ ] Le test de recette passe
- [ ] Les neuf étapes sont validées (clone, installation, écriture de fond, git après un processus de fond, tests, serveur, commit, push, balayage)
- [ ] La branche poussée est dans le préfixe autorisé, et l’adresse de la pull request la nomme
- [ ] Le balayage de la VM ne trouve ni le canari ni une forme de jeton
- [ ] Rien ne reste sur le worker après la suppression

<details><summary>Trois indices</summary>

1. Lis `connect` dans `main_test.go` (lignes 80 à 94) : le serveur et un client MCP sont reliés en mémoire. Ta recette fait pareil avec un vrai `apiClient`.
2. Notion : une recette est un test d’enchaînement ; chaque `etape=… ok` n’est écrit qu’après avoir vérifié un fait (code de sortie, sha, branche listée), pas après un appel qui n’a pas échoué.
3. Question : si le test échoue à l’étape 3, que reste-t-il dans la VM, sur l’hôte et sur le dépôt distant ? Que nettoie `t.Cleanup` et que ne nettoie-t-il pas ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Le balayage ne trouve pas le canari. Qu’est-ce qui l’a tenu hors de la VM, et que pouvait en faire la VM pendant la commande qui l’avait ?

- Le client MCP n’a donné qu’un nom : la valeur est allée du coffre de l’orchestrateur à l’environnement d’une seule commande, sans écriture sur disque, et sa sortie a été masquée
- Pendant cette commande, un code hostile pouvait lire la variable et l’envoyer sur Internet : la protection est le périmètre du jeton chez le fournisseur, pas la VM
- Le jeton de poussée n’est jamais entré : l’hôte a poussé depuis un patch, vers une URL de la liste, dans une branche du préfixe

</details>

## Les mots de cette étape

- **/proc/PID/environ** : Fichier qui montre l’environnement qu’un processus a reçu à son lancement. Root peut le lire tant que le processus vit : un secret passé par variable d’environnement y reste jusqu’à la fin du processus.
- **Archive tar** : Format qui met bout à bout des entrées (fichier, dossier, lien), chacune précédée d’un en-tête avec son nom et son mode. Il n’a pas d’index : on le lit dans l’ordre, et une entrée piégée peut venir après des entrées valides.
- **Balayage** : Parcours de toute une zone (processus, fichiers) pour chercher une valeur connue. Il ne voit ni la RAM libre, ni la mémoire des processus, ni les blocs de disque libérés : il trouve des fuites, il ne prouve pas leur absence.
- **Canari** : Fausse valeur de secret, facile à reconnaître (`F2CANARY_` suivi de 16 caractères hexadécimaux), qu’on injecte pour chercher ensuite où elle a fui, dans des fichiers par exemple. Un endroit où le canari passe est un endroit où un vrai secret passerait.
- **Coffre de secrets nommés** : Le client dit un nom (`CANARY`), jamais une valeur. L’orchestrateur garde les valeurs dans son environnement et les pose dans l’environnement d’une seule commande. Le jeton de poussée vit à part : l’hôte le donne à `git`, aucune commande ne peut le demander.
- **Écriture atomique** : On écrit dans un fichier temporaire du même dossier, on vérifie, puis `rename` le pose sous son vrai nom. `rename` dans un même système de fichiers est une seule opération : un lecteur voit l’ancien fichier ou le nouveau, jamais un fichier à moitié écrit.
- **Fichiers de /proc** : Les fichiers de `/proc` annoncent une taille de 0 à `stat`, mais leur lecture rend du contenu. Lire jusqu’à la fin de fichier marche, lire un nombre d’octets égal à la taille annoncée ne rend rien.
- **Flux gRPC** : Un appel gRPC peut envoyer ou recevoir plusieurs messages à la suite sur une même connexion. Pour un fichier, on l’envoie en morceaux : la mémoire utilisée reste celle d’un morceau, pas celle du fichier. ([source](https://grpc.io/docs/what-is-grpc/core-concepts/))
- **GIT_ASKPASS** : Variable que git lit pour savoir quel programme lancer quand il a besoin d’un nom ou d’un mot de passe. Le programme les écrit sur sa sortie standard : le jeton n’est ni dans l’URL ni dans les arguments de git. ([source](https://git-scm.com/docs/gitcredentials))
- **MCP (Model Context Protocol)** : Protocole par lequel un agent comme Claude Code ou Codex découvre des outils et les appelle. Ici `cmd/mcp` parle sur stdin et stdout, et chaque résultat d’outil entre dans le contexte du modèle. ([source](https://modelcontextprotocol.io/))
- **os.Root (Go)** : `os.OpenRoot(dir)` rend un objet dont les méthodes refusent tout chemin qui sort de `dir`, par `..` comme par un lien symbolique qui pointe dehors. Il remplace un contrôle de chemin écrit à la main. ([source](https://pkg.go.dev/os#Root))
- **Patch git (format-patch, am)** : `git format-patch` écrit des commits sous forme de texte et `git am` les rejoue sur un autre dépôt. Un patch venu d’une VM est une donnée non fiable : on le vérifie avant de l’appliquer.
- **Traversée de chemin** : Un chemin ou une archive donnés par un client peuvent contenir `..`, un chemin absolu ou un lien symbolique qui pointe hors du dossier visé. Si l’extraction les suit, elle écrit où le client veut.
