<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 13. Pause et reprise

[Feuille de route](../ROADMAP.md#étape-13-pause-et-reprise) · [avant : 12. Figer un disque](12-disque.md) · [après : 14. Des clones qui ne se ressemblent pas](14-clones.md)

Aujourd’hui, `PAUSED` existe dans le proto mais aucune commande n’y mène, et le shim lance toujours Firecracker avec `--config-file` (donc aucun chargement possible). Au redémarrage du worker, `Recover` supprime tout dossier de sandbox sans shim vivant : une pause serait effacée au premier redémarrage. Les snapshots de l’étape 12 ne servent qu’à créer, pas à reprendre.

**À la fin** : fire2 met une sandbox en pause en gardant sa mémoire et son disque, survit à un redémarrage du worker pendant la pause, et la reprend dans un jail neuf avec son compteur, son heure et un agent joignable : les connexions ouvertes avant la pause sont coupées.

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 13.9 : une sandbox se met en pause et se reprend à la main sur l’hôte, avec sa mémoire ; la cohérence du disque, les connexions et l’horloge restent à vérifier.

| Tâche | Durée |
|---|---|
| [13.1 Nommer les états de pause et ajouter les verbes](#131-nommer-les-états-de-pause-et-ajouter-les-verbes) | 1 h 15 |
| [13.2 Protéger une pause du surveillant et de la capacité](#132-protéger-une-pause-du-surveillant-et-de-la-capacité) | 1 h 45 |
| [13.3 Survivre au redémarrage du worker sans détruire la pause](#133-survivre-au-redémarrage-du-worker-sans-détruire-la-pause) | 1 h 45 |
| [13.4 Brancher la commande locale et le reaper](#134-brancher-la-commande-locale-et-le-reaper) | 1 h 45 |
| [13.5 Borner la taille, l’espace et les droits des fichiers de pause](#135-borner-la-taille-lespace-et-les-droits-des-fichiers-de-pause) | 1 h 45 |
| [13.6 Ajouter un second mode de lancement piloté par l’API](#136-ajouter-un-second-mode-de-lancement-piloté-par-lapi) | 1 h 30 |
| [13.7 Écrire un client de l’API Firecracker avec délais](#137-écrire-un-client-de-lapi-firecracker-avec-délais) | 1 h 30 |
| [13.8 Mettre une vraie VM en pause](#138-mettre-une-vraie-vm-en-pause) | 2 h |
| [13.9 Reprendre dans un jail neuf](#139-reprendre-dans-un-jail-neuf) | 2 h |
| [13.10 Garder le disque et la mémoire cohérents](#1310-garder-le-disque-et-la-mémoire-cohérents) | 1 h 30 |
| [13.11 Gérer les connexions mortes à la reprise](#1311-gérer-les-connexions-mortes-à-la-reprise) | 1 h 15 |
| [13.12 Remettre l’horloge de l’invité à l’heure](#1312-remettre-lhorloge-de-linvité-à-lheure) | 1 h 15 |
| [13.13 Jouer la démo : pause, redémarrage du worker, reprise](#1313-jouer-la-démo--pause-redémarrage-du-worker-reprise) | 1 h 30 |

## 13.1 Nommer les états de pause et ajouter les verbes

*1 h 15 ; à coder seul ; après 5.9, 8.14, 12.10*

Le manager de sandboxes connaît un état « suspendu » et deux états de passage, a un verbe `Pause` et un verbe `Resume` passés par l’acteur de chaque sandbox, et refuse un exec sur une sandbox suspendue. Les tests tournent sur une fausse VM, sans Firecracker.

« En pause » n’est pas l’état `Paused` de Firecracker : celui-ci est une VM encore vivante mais arrêtée, alors qu’une sandbox en pause de fire2 n’a plus de processus. Le code ne les distingue pas : `runtime/state.go:53` lit `Paused` dans `GET /` et ne sait rien d’autre. Sans nom pour chaque cas, un exec sur une VM suspendue reçoit une erreur de connexion, pas `ErrSandboxNotRunning`.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un exec arrive pendant qu’une pause est en cours sur la même sandbox. L’exec passe-t-il par l’acteur ? Quel état voit-il, et que se passe-t-il s’il atteint la VM pendant qu’elle s’arrête ?

### Le travail

1. Écris dans `docs/ARCHITECTURE.md`, sur une page, la table des états d’une sandbox : démarrage, en marche, en pause en cours, suspendue, reprise en cours, arrêtée.
   - Colonnes : pour chaque état, ce qui existe sur l’hôte (processus, volume, fichiers) et qui peut l’appeler.
   - Contrainte : `State` est un alias du type du proto (`state.go:16`), donc aucune valeur interne n’existe sans le redéfinir.
   - Recommandation : garde `StatePaused` pour l’état suspendu, le seul mot que l’orchestrateur lit déjà comme vivant.
   - Pause en cours et reprise en cours : note-les dans un champ de `Service`, jamais envoyé.
   - Option : un type `State` propre avec une fonction vers le proto, si tu veux ces états visibles ailleurs.
   - Proto : un changement attend l’étape 15.
2. Ajoute `Pause` et `Resume` à l’interface `vm` (`vm.go`) et deux genres de commande à l’acteur (`service.go`), puis expose-les sur le `Manager` à côté de `Stop` et `Remove`.
   - Tests : écris `TestPauseSuspendsTheSandbox`, `TestResumeReturnsTheSandboxToRunning` et `TestExecRefusesASuspendedSandbox` sur une fausse VM.
   - Exec refusé : un exec sur une sandbox suspendue rend `ErrSandboxNotRunning`.
   - Acteur : il traite une commande à la fois, donc un `Remove` demandé pendant une pause attend la fin de celle-ci.
   - Exec hors acteur : seuls stop, remove, pause et resume passent par l’acteur ; `Manager.Exec` lit l’état sous le verrou du manager, puis appelle la VM.
   - Exec pendant la pause : 13.11 traite le cas d’un exec qui atteint la VM.

### Où regarder

- [`internal/packages/sandboxmgr/vm.go:18-34`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L18-L34) : l’interface `vm` : ce que l’acteur demande à une VM
- [`internal/packages/sandboxmgr/service.go:19-23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/service.go#L19-L23) : `commandKind` : les trois verbes d’aujourd’hui, create, stop, remove
- [`internal/packages/sandboxmgr/service.go:125`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/service.go#L125) : `handle` : où l’acteur exécute une commande
- [`internal/packages/sandboxmgr/manager.go:263-275`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L263-L275) : `Exec` refuse si l’état n’est pas `Running`
- [`internal/packages/runtime/state.go:53-54`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L53-L54) : le seul endroit où `PAUSED` est lu aujourd’hui, depuis `GET /`
- [`internal/packages/sandboxmgr/state.go:16-24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/state.go#L16-L24) : `State` est un alias du type du proto : cinq valeurs, pas une de plus

Notions : États d’une sandbox en pause, Acteur par sandbox, XSAVE.

### La preuve

```bash
echo "== états et verbes de pause"
go test -count=1 -v -run '^(TestPauseSuspendsTheSandbox|TestResumeReturnsTheSandboxToRunning|TestExecRefusesASuspendedSandbox)$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== le reste du paquet"
go test -count=1 ./internal/packages/sandboxmgr 2>&1 | grep -E '^(ok|FAIL|---)'
```

Les trois tests de pause passent, sans `SKIP`, et le reste du paquet `sandboxmgr` reste vert.

- Choisis la machine des étapes de snapshot (décision écrite en 1.7, `docs/mesures/hote.md`) et vérifie-la avant de coder.
- `grep -c -w xsave /proc/cpuinfo` ne rend pas 0 ; `uname -r` donne un noyau 5.10, 6.1 ou 6.18 ; le dossier des sandboxes a 256 Mio libres par pause d’une VM de 256 Mio.
- Les tests de cette tâche tournent sur n’importe quelle machine. Mais sans `xsave`, une pause se prend et sa reprise échoue (lecture du code de Firecracker et du noyau, non essayé ici) : la machine compte dès 13.8.

- [ ] les trois tests de pause passent
- [ ] aucun test échoue ni n’est sauté
- [ ] le paquet `sandboxmgr` entier passe

<details><summary>Trois indices</summary>

1. Regarde `Exec` dans `manager.go` : il compare l’état à `Running` avant d’appeler la VM. Ton nouvel état passe par le même test.
2. La notion en jeu est l’acteur : chaque sandbox a une goroutine qui traite ses commandes une par une, donc deux verbes sur la même sandbox ne se mélangent pas.
3. Que doit répondre l’acteur à un `Resume` demandé sur une sandbox qui tourne déjà, et quel test l’écrit ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’état de pause de fire2 n’est-il pas l’état `Paused` de Firecracker, et que changerait la confusion pour un exec ou pour la capacité ?

- `Paused` de Firecracker est une VM vivante dont les vCPU sont arrêtés ; une sandbox en pause de fire2 n’a plus de processus Firecracker.
- Un exec sur une VM suspendue doit rendre `ErrSandboxNotRunning`, pas une erreur de connexion.

</details>

## 13.2 Protéger une pause du surveillant et de la capacité

*1 h 45 ; à coder seul ; après 13.1*

Une pause qui échoue laisse la sandbox en marche, une reprise qui échoue la laisse suspendue. Une sandbox suspendue survit à la sortie de Firecracker, n’est pas écrasée par `poll`, compte dans la capacité, apparaît `PAUSED` dans l’inventaire, et `Remove` la nettoie. Les tests tournent sur une fausse VM.

Quand Firecracker sort, `watch` envoie la sortie dans `s.exited` et `run` passe la sandbox en `DEAD` (`service.go:112-115`), et `poll` écrase l’état avec `Unknown` quand la VM ne répond plus (`service.go:217-229`). Une sandbox suspendue n’a plus de processus : sans ces garde-fous, elle est déclarée morte ou inconnue aussitôt, et l’orchestrateur la classe en `Unknown`, puis la liveness (15 s par défaut) l’échoue.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Firecracker sort tout seul pendant qu’une sandbox est suspendue (le processus n’existe plus de toute façon). Qu’est-ce qui, dans l’acteur, doit distinguer cette sortie voulue d’une vraie panne ?

### Le travail

1. Écris les cas d’échec, un test chacun (`TestFailedPauseKeepsTheSandboxRunning`, `TestFailedResumeKeepsItSuspended`) : une pause qui échoue laisse la sandbox en marche ; une reprise qui échoue laisse la sandbox suspendue, ses fichiers intacts ; une pause demandée sur une sandbox déjà suspendue ne fait rien et ne rend pas d’erreur.
2. Protège la sandbox suspendue contre `watch` et `poll`, que la pause piège : elle ne doit être ni déclarée `DEAD` ni écrasée par `Unknown`.
   - Sortie de Firecracker : `watch` l’envoie dans `s.exited` et `run` passe la sandbox en `DEAD` (`service.go:112-115`).
   - `poll` : il écrase l’état avec `Unknown` quand la VM ne répond plus (`service.go:217-229`).
   - Armement : `Pause` désarme `watch` et `poll`, `Resume` réarme `watch` sur le nouveau processus, et `adopt` d’une pause (13.3) n’en lance aucun.
   - Tests : écris `TestSuspendedSandboxSurvivesFirecrackerExit` et `TestSuspendedSandboxIsNotOverwrittenByPoll`.
3. Garde le slot d’une sandbox suspendue dans le calcul de capacité, fais de `Remove` sur une sandbox suspendue un nettoyage complet (volume, fichiers de pause, UID), et fais que `Snapshot` (l’inventaire envoyé à l’orchestrateur, `manager.go:230`) rende `StatePaused` pour elle. Sans cela l’orchestrateur la classe en `Unknown` et la liveness (15 s par défaut) l’échoue. Écris `TestSuspendedSandboxReportsAsPaused`, `TestSuspendedSandboxCountsAgainstCapacity` et `TestRemoveOfASuspendedSandboxCleansUp`.

### Où regarder

- [`internal/packages/sandboxmgr/service.go:187-193`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/service.go#L187-L193) : `watch` : la sortie du processus part dans `s.exited`, que `run` transforme en `DEAD`
- [`internal/packages/sandboxmgr/manager.go:230`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L230) : `Snapshot` : l’inventaire que le worker envoie à l’orchestrateur

Notions : États d’une sandbox en pause, Acteur par sandbox.

### La preuve

```bash
echo "== échecs, surveillant, capacité"
go test -count=1 -v -run '^(TestFailedPauseKeepsTheSandboxRunning|TestFailedResumeKeepsItSuspended|TestSuspendedSandboxSurvivesFirecrackerExit|TestSuspendedSandboxIsNotOverwrittenByPoll|TestSuspendedSandboxReportsAsPaused|TestSuspendedSandboxCountsAgainstCapacity|TestRemoveOfASuspendedSandboxCleansUp)$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== le reste du paquet"
go test -count=1 ./internal/packages/sandboxmgr 2>&1 | grep -E '^(ok|FAIL|---)'
```

Les sept tests passent, sans `SKIP`, et le reste du paquet `sandboxmgr` reste vert.

- [ ] les sept tests passent
- [ ] aucun test échoue ni n’est sauté
- [ ] le paquet `sandboxmgr` entier passe

<details><summary>Trois indices</summary>

1. Regarde `watch` et `poll` dans `service.go` : qui écrit l’état de la sandbox, et sur quel événement ?
2. La notion en jeu est l’acteur : une seule goroutine écrit l’état d’une sandbox, donc c’est elle qui doit savoir qu’un processus absent est voulu.
3. Qu’est-ce qui, dans l’acteur, rend une pause impossible à interrompre à mi-chemin, et que doivent faire `watch` et `poll` d’une sandbox dont le processus n’existe plus exprès ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `watch` et `poll` doivent-ils laisser une sandbox suspendue tranquille, et que change cela pour la capacité et l’inventaire ?

- Une sandbox suspendue garde son volume et ses fichiers, donc elle compte dans la capacité du worker.
- Un Firecracker qui sort pendant la pause ne doit pas faire passer la sandbox en `DEAD`, et l’inventaire doit continuer à la dire `PAUSED`.

</details>

## 13.3 Survivre au redémarrage du worker sans détruire la pause

*1 h 45 ; à coder seul ; après 13.1*

Un worker qui redémarre trouve une sandbox suspendue, la reprend en charge sans la supprimer, et garde son UID : `reconcileDisk` ne la prend pas pour un reste. Le cas du crash au milieu d’une pause est tranché pour la moitié qui se règle ici.

Aujourd’hui, `Recover` cherche un shim vivant pour chaque dossier de sandbox (`manager.go:77-103`) et, s’il n’en trouve pas, supprime le dossier. Une sandbox suspendue n’a pas de shim : sans changement, le premier redémarrage du worker efface toutes les pauses. La boucle `reconcileDisk` (toutes les 30 s) ferait pareil.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Le worker plante au milieu d’une pause : la marque manque. Selon l’instant, Firecracker est encore là (arrêté) ou déjà tué. Que doit faire `Recover` dans chaque cas, et que perd-on dans le second ?

### Le travail

1. Choisis la marque qui dit « ce dossier contient une pause complète », et décide quand et comment elle s’écrit.
   - Crash : un crash en cours d’écriture ne doit jamais laisser un dossier que `Recover` prendrait à tort pour complet. Question : que doit voir `Recover` si le worker s’arrête au milieu de l’écriture de la marque ?
   - Aide : lis comment `WriteJail` écrit `jail.json` (mode 0600) et ce qu’il laisse si le processus s’arrête en route.
   - Contenu : les faits qui décideront plus tard si la reprise est permise, soit tout ce qui doit être identique entre la capture et le rechargement.
   - Où chercher ces faits : `docs/snapshotting/versioning.md` et « Where can I resume my snapshots? » de la doc Firecracker ; `firecracker --snapshot-version` donne le format.
   - Transport virtio : la marque contient celui décidé en 4.6. Avec virtio-mmio, les disques et le réseau se présentent à la VM comme des zones de mémoire, pas comme des périphériques PCI ; un snapshot pris ainsi se recharge ainsi.
   - Réseau : la marque contient le mode `network` de la sandbox (étape 7) et sa liste `allow_domains` (étape 19, vide si absente), pour qu’aucune reprise ne les change.
2. Apprends à `Recover` (`manager.go`) à distinguer trois cas par dossier : un shim vivant (comme avant), une pause complète (adopte la sandbox comme suspendue, sans shim), et le reste (supprimé).
   - Adoption : écris `TestRecoverAdoptsASuspendedSandbox` avec les faux `attach`, `reap` et `listDisk` de `harness`.
   - Redémarrage de l’hôte : le pool dm-thin purge les volumes des sandboxes au démarrage, mais laisse le dossier de pause.
   - Volume perdu : `Recover` supprime la pause et le dit dans le journal, il ne l’adopte pas. Écris `TestRecoverDropsASuspendedSandboxWhoseVolumeIsGone` avec un faux « le volume existe » injecté.
   - `egress.json` illisible (étape 19) : la pause est supprimée de même (19.7).
3. Écris `TestReconcileDiskLeavesASuspendedSandbox` : `reconcileDisk` (`audit.go`) ne supprime pas un dossier qui porte la marque. Écris `TestAttachFindsASuspendedSandbox` dans `runtime` : `Attach` d’un dossier sans shim mais avec la marque ne rend pas l’erreur d’une sandbox disparue. Écris `TestUIDScanKeepsTheUIDOfASuspendedSandbox` : `Scan` lit déjà `jail.json` de chaque dossier, un UID de pause reste réservé et deux sandboxes ne le partagent jamais.
4. Deux crashs au milieu d’une pause laissent un dossier sans marque : Firecracker encore là et arrêté, ou déjà tué. Décide ce que `Recover` doit faire dans chaque cas et ce que cela coûte. Écris `TestRecoverResumesAVMLeftPausedByACrash` pour le premier cas. Le second se referme à la tâche 13.8.

### Où regarder

- [`internal/packages/sandboxmgr/manager.go:77-103`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L77-L103) : `Recover` : un shim vivant ou un dossier supprimé, rien d’autre
- [`internal/packages/sandboxmgr/audit.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/audit.go#L64) : `reconcileDisk` : le reaper périodique, toutes les 30 s
- [`internal/packages/runtime/jail.go:246-255`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L246-L255) : `Scan` : l’UID repris depuis `jail.json` de chaque dossier
- [`internal/packages/shim/jail.go:76-89`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L76-L89) : `WriteJail` : écriture de `jail.json`, mode 0600
- [`internal/packages/sandboxmgr/manager_test.go:498`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager_test.go#L498) : `TestRecoverAdoptsLiveShimsAndReapsTheRest` : le modèle des tests de `Recover`
- [`internal/packages/runtime/client_test.go:88`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client_test.go#L88) : `TestVMSurvivesTheWorker` : le même cas côté runtime

Notions : Marque de pause, Acteur par sandbox, UID de la VM, Transport virtio : MMIO ou PCI.

### La preuve

```bash
echo "== sandboxes suspendues et redémarrage"
go test -count=1 -v -run '^(TestAttachFindsASuspendedSandbox|TestRecoverAdoptsASuspendedSandbox|TestReconcileDiskLeavesASuspendedSandbox|TestUIDScanKeepsTheUIDOfASuspendedSandbox|TestRecoverResumesAVMLeftPausedByACrash|TestRecoverDropsASuspendedSandboxWhoseVolumeIsGone|TestRecoverAdoptsLiveShimsAndReapsTheRest|TestVMSurvivesTheWorker)$' ./internal/packages/sandboxmgr ./internal/packages/runtime 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les six tests de pause passent, et les deux tests de survie d’une VM vivante au redémarrage du worker restent verts.

- [ ] les six tests de pause passent
- [ ] la survie d’une VM vivante est intacte
- [ ] aucun test échoue ni n’est sauté
- [ ] les deux paquets passent

<details><summary>Trois indices</summary>

1. Lis `Recover` dans `manager.go` : il appelle `attach` puis `reap` sur erreur. Ta branche s’insère entre les deux.
2. La notion en jeu est la marque de pause : après un crash, elle doit exister en entier ou pas du tout. Comment `WriteJail` dans `shim/jail.go` obtient-il ce résultat pour `jail.json` ?
3. Quel est le seul état de dossier qui ne doit jamais être supprimé par `reconcileDisk`, et comment le reconnaît-il sans lancer Firecracker ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Qu’est-ce qui distingue une pause complète d’un dossier de pause à moitié écrit pour `Recover`, et que veux-tu retrouver après un crash à chaque instant de la pause ?

- Un dossier avec un fichier de mémoire à moitié écrit ressemble à une pause mais ne se reprend pas.
- La marque doit être vraie ou absente, jamais à moitié vraie : cela décide comment et quand elle s’écrit.
- Sans marque, `Recover` ne peut pas choisir entre reprendre, adopter et supprimer.

</details>

## 13.4 Brancher la commande locale et le reaper

*1 h 45 ; à coder seul ; après 13.3, 13.2*

Le worker a une socket de contrôle et deux options, `-pause ID` et `-resume ID`, qui lancent les verbes de 13.1. `-reap-all` et le reaper suppriment encore une pause, volontairement. Une contre-épreuve montre que l’orchestrateur lit `PAUSED` comme vivant : sans cela, une pause vieillirait et la liveness la ferait échouer.

Sans commande locale, 13.8 n’a aucun moyen de mettre une vraie VM en pause avant l’étape 15 (l’API n’a pas encore de verbe). Côté orchestrateur, `PAUSED` est rangé avec `STARTING` dans `Live` (`event_grpc.go:316`) : une seule ligne retirée la classerait en `Unknown`, elle ne serait plus rafraîchie et la liveness la passerait en échec.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

### Le travail

1. Ajoute au worker une socket de contrôle et deux options, `-pause ID` et `-resume ID`, qui s’y connectent sans prendre le verrou du dossier.
   - Socket : `.fire2-control.sock` dans le dossier de base, mode 0600, un nom que le reaper ne prend pas pour une sandbox.
   - Code : la logique vit dans `internal/packages/sandboxmgr/control.go` ; `cmd/worker/main.go` ne fait que la brancher.
   - Tests : `TestControlSocketPausesAndResumes` fait un aller-retour par la socket, `TestControlSocketIs0600` vérifie son mode.
   - Orphelins : une pause lancée par `-pause` n’a pas d’identifiant côté orchestrateur ; note dans `docs/ARCHITECTURE.md` qu’un balayage d’orphelins (15.7) ne doit pas la supprimer.
2. Écris `TestReapRemovesASuspendedSandbox` : `-reap-all` et le reaper de `reconcile.go` suppriment le dossier et les fichiers d’une pause comme n’importe quelle sandbox.
3. Joue la contre-épreuve de l’inventaire : lance `TestHeartbeatInventory_StatesDriveStatus` tel quel, puis une seconde fois sans `PAUSED` dans le `case` de `event_grpc.go`.
   - Test existant : `TestHeartbeatInventory_StatesDriveStatus` (`reap_sandbox_test.go:541`) vérifie déjà qu’une sandbox `PAUSED` est rafraîchie par l’inventaire ; tel quel, il passe.
   - Retrait : retire `PAUSED` du `case` de `event_grpc.go` sans toucher au fichier, avec `go test -overlay` (la commande est dans la preuve).
   - Résultat attendu : le test passe au rouge ; sinon il est vert pour une autre raison.
   - Docker : le test démarre un Postgres jetable (`testutil.SetupPostgres`, testcontainers), donc Docker doit tourner sur ta machine.
   - Suite : les scénarios complets d’une pause, redémarrage compris, viennent avec 15.2 et 15.6.

### Où regarder

- [`internal/packages/sandboxmgr/lock.go:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/lock.go#L13) : `.fire2-worker.lock` : un fichier du dossier de base qui n’est pas un UUID
- [`cmd/worker/main.go:86`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L86) : `LockBaseDir` : le verrou que les options de contrôle ne prennent pas
- [`internal/packages/runtime/reconcile.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/reconcile.go#L82) : `ReapSandbox` : le dossier est la marque de propriété
- [`internal/packages/orchestrator/event_grpc.go:316`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L316) : `PAUSED` rangé avec `STARTING` dans `Live` : la ligne que la contre-épreuve neutralise
- [`internal/packages/orchestrator/reap_sandbox_test.go:541`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox_test.go#L541) : `TestHeartbeatInventory_StatesDriveStatus` : une sandbox `PAUSED` est rafraîchie, une `UNKNOWN` non

Notions : Contre-épreuve, Acteur par sandbox.

### La preuve

```bash
echo "== socket de contrôle et reaper"
go test -count=1 -v -run '^(TestControlSocketPausesAndResumes|TestControlSocketIs0600|TestReapRemovesASuspendedSandbox)$' ./internal/packages/sandboxmgr ./internal/packages/runtime 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
go build -o /dev/null ./cmd/worker && echo build_worker=ok
echo "== l'orchestrateur lit PAUSED comme vivante"
go test -tags integration -count=1 -v -run '^TestHeartbeatInventory_StatesDriveStatus$' ./internal/packages/orchestrator 2>&1 | grep -E '^(--- (PASS|FAIL)|ok|FAIL|panic)'
echo "== contre-épreuve : PAUSED n'est plus lu comme vivant"
D=$(mktemp -d)
sed 's/, orchestratorv1.SandboxState_SANDBOX_STATE_PAUSED//' internal/packages/orchestrator/event_grpc.go > "$D/event_grpc.go"
printf '{"Replace":{"%s":"%s"}}' "$PWD/internal/packages/orchestrator/event_grpc.go" "$D/event_grpc.go" > "$D/overlay.json"
S=$(go test -tags integration -count=1 -overlay "$D/overlay.json" -run '^TestHeartbeatInventory_StatesDriveStatus$' ./internal/packages/orchestrator 2>&1); R=$?
echo "$S" | grep -E '^--- FAIL' | sed 's/^/contre-épreuve /'
[ "$R" -ne 0 ] && echo contre_epreuve_rouge=oui || echo contre_epreuve_rouge=non
```

Les trois tests passent et le worker compile. Le test d’inventaire de l’orchestrateur passe tel quel, puis échoue quand `PAUSED` est retiré du `case` : la commande calcule `contre_epreuve_rouge=oui` à partir du code de sortie de `go test`.

- [ ] la socket et le reaper passent leurs tests
- [ ] aucun test échoue ni n’est sauté
- [ ] le worker compile
- [ ] l’orchestrateur rafraîchit une sandbox en pause
- [ ] sans `PAUSED` dans `Live`, ce test échoue
- [ ] la contre-épreuve est rouge

<details><summary>Trois indices</summary>

1. Regarde `LockBaseDir` dans `cmd/worker/main.go` et le nom de `.fire2-worker.lock` dans `lock.go` : ta socket suit le même motif de nom.
2. La notion en jeu est la contre-épreuve : un test se prouve en neutralisant le mécanisme qu’il vérifie.
3. Qu’est-ce qui, dans `ReapSandbox` (`reconcile.go`), supprime déjà les fichiers de pause, et pourquoi la socket `.fire2-control.sock` n’est-elle jamais prise pour un dossier de sandbox (`IsSandboxID`, `entry.IsDir()` dans `ListSandboxDirs`) ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le test d’inventaire de l’orchestrateur doit-il échouer quand `PAUSED` disparaît de `Live`, et pourquoi la socket de contrôle ne prend-elle pas le verrou du dossier ?

- Retirer `PAUSED` de `Live` ne casse rien à la compilation : seul un test qui regarde le rafraîchissement de la sandbox le voit, et c’est la contre-épreuve qui le prouve.
- Un worker déjà lancé tient le verrou du dossier : une option de contrôle qui le prendrait serait refusée, donc elle passe par la socket du worker en marche.
- Le reaper ne doit pas prendre la socket pour une sandbox : son nom n’est pas un UUID.

</details>

## 13.5 Borner la taille, l’espace et les droits des fichiers de pause

*1 h 45 ; à coder seul ; après 13.1*

Firecracker peut écrire un fichier de mémoire aussi gros que la RAM de la VM (limite posée à l’étape 4, vérifiée sur l’hôte). Le worker refuse une pause quand le disque n’a pas la place, avant de toucher à la VM. Les fichiers de pause appartiennent à l’UID de la VM, en mode 0600, et se placent dans un jail neuf par lien dur, ou par copie sinon.

Un fichier de mémoire fait la taille de la RAM (256 Mio pour la VM par défaut) : si la limite du jailer ne le couvre pas, Firecracker reçoit un signal et meurt, et la VM est perdue sans fichier utilisable. Depuis la tâche 4.5 la limite vaut la RAM plus une marge. Un disque plein au milieu d’une écriture donne le même résultat, et des droits trop larges laissent un autre UID lire la mémoire de la VM.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un processus a une limite de taille de fichier de 64 Mio et écrit 100 Mio d’un trait. Quel est son code de sortie, quelle est la taille du fichier qui reste, et pourquoi le disque n’a-t-il pas besoin d’être plein pour que ça arrive ?

### Le travail

1. Joue d’abord la première partie de la preuve, sur l’hôte, sans code (`FIRE2_HOTE` doit nommer la machine déclarée par `f2 essai` en 1.7, sinon `f2h` refuse) : un processus avec une limite de 64 Mio écrit 100 Mio. Note le code de sortie et la taille du fichier avant de lire la suite. C’est le mécanisme qui tuerait Firecracker.
2. Vérifie que 4.5 est faite : le processus Firecracker d’une VM de 256 Mio a une ligne `Max file size` d’au moins RAM plus marge dans `/proc/<pid>/limits` (la deuxième partie de la preuve ; `TestJailerFSizeFollowsGuestMemory`, écrit en 4.5, passe aussi). Si elle vaut encore 64 Mio, termine 4.5 avant de continuer : ne refais pas la limite ici.
3. Refuse une pause avant de toucher à la VM quand le disque du dossier des sandboxes manque de place.
   - Place requise : le fichier de mémoire et la copie de repli du lien dur (si le lien est impossible), plus une réserve. Les snapshots déjà gardés n’y entrent pas : `statfs` rend l’espace libre, ils en sont déjà retirés.
   - Réserve : elle vient d’une variable d’environnement, pas d’un nombre écrit dans le code.
   - Test : `TestPauseRefusedWhenTheDiskIsTooSmall` avec un `statfs` injecté, dont un cas où la place suffit au fichier de mémoire seul, mais pas à la copie de repli ou à la réserve.
   - Commentaire : dis dans le test pourquoi cette vérification passe avant tout autre geste.
4. Place les fichiers de pause dans le dossier de la sandbox, qui est la marque de propriété et que `ReapSandbox` supprime : pas dans le jail jetable. Ils appartiennent à l’UID de la VM, en mode 0600. Écris `TestPauseFilesAreOwnedByTheVMUIDWith0600` (sans être root, utilise ton propre UID comme UID de la VM).
5. Écris l’assistant qui amène un fichier de pause dans un jail neuf : lien dur si les deux dossiers sont sur le même système de fichiers, copie sinon, sur le modèle de `linkKernel`.
   - Cas probable : sur l’installation Ansible standard, la racine des jails (`/srv/jailer`), le dossier des images et le dossier des sandboxes sont normalement sur le même système de fichiers, donc le lien dur ; la copie sert si tu as séparé les disques.
   - Ton cas : la tâche 13.8 relève lequel est le tien.
   - Tests : `TestPauseFilesLinkIntoANewJail` et `TestPauseFilesFallBackToACopy`.
   - Lien dur : il partage l’inode, donc la VM ne doit jamais ouvrir ce fichier en écriture.
   - Troncature : Firecracker tronque un fichier de capture qui existe déjà. Une pause suivante écrit donc sous un nom neuf, jamais sur un nom qui est un lien dur vers un fichier à garder (snapshot, pause d’un autre clone).
   - Test : `TestPauseNeverWritesThroughALink`.

### Où regarder

- [`internal/packages/sandboxmgr/jailer.go:56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L56) : `defaultFSizeMiB = 64` : la limite fixe d’avant l’étape 4, que 4.5 transforme en marge
- [`internal/packages/sandboxmgr/jailer.go:91-98`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L91-L98) : `jail()` : où la limite et le cgroup d’une VM se décident
- [`internal/packages/shim/jail.go:69-71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L69-L71) : la limite de taille de fichier passée au jailer
- [`internal/packages/runtime/jail.go:139`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L139) : `linkKernel` : lien dur d’abord, copie sinon
- [`internal/packages/runtime/jail.go:120-125`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L120-L125) : le nœud du rootfs, créé en 0600 : le modèle des droits
- [`doc Firecracker, « Provisioning host disk space for snapshots »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L615) : taille des fichiers et place à prévoir
- [`doc Firecracker, « Snapshot files management »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L94) : qui possède les fichiers, ce que Firecracker exige d’eux

Notions : Limite de taille de fichier (RLIMIT_FSIZE), Lien dur, mmap privé d’un fichier, Les deux fichiers d’un snapshot Firecracker.

### La preuve

```bash
echo "== un processus dépasse sa limite de taille de fichier"
f2h '(ulimit -f 65536; dd if=/dev/zero of=/var/tmp/fire2-fsize.bin bs=1M count=100 2>/dev/null; echo code_dd=$?); echo taille_ecrite=$(stat -c %s /var/tmp/fire2-fsize.bin); rm -f /var/tmp/fire2-fsize.bin'
echo "== la limite d'une VM de 256 Mio suit sa mémoire"
id=$(f2 new '{"runtime":"node","ttl":300,"mem_size_mib":256}')
lim=$(f2h "for p in \$(cat /sys/fs/cgroup/fire2/$id/cgroup.procs); do grep -qx firecracker /proc/\$p/comm && awk '/Max file size/ {print \$4}' /proc/\$p/limits; done | grep -E '^[0-9]+\$' | sort -n | tail -1")
echo "limite_fsize_octets=$lim"
echo "limite_couvre_la_ram=$([ "${lim:-0}" -ge 268435456 ] && echo oui || echo non)"
f2 clean
echo "== espace, droits, liens"
go test -count=1 -v -run '^(TestJailerFSizeFollowsGuestMemory|TestPauseRefusedWhenTheDiskIsTooSmall|TestPauseFilesAreOwnedByTheVMUIDWith0600|TestPauseFilesLinkIntoANewJail|TestPauseFilesFallBackToACopy|TestPauseNeverWritesThroughALink)$' ./internal/packages/sandboxmgr ./internal/packages/runtime 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Sur l’hôte, `dd` s’arrête au signal de dépassement (code 153 sous bash) et laisse un fichier de 64 Mio pile. La limite du Firecracker d’une VM de 256 Mio couvre au moins sa RAM. Les cinq tests passent.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le dépassement tue le processus et le fichier s’arrête à la limite
- [ ] la limite de la VM couvre sa mémoire
- [ ] les cinq tests passent
- [ ] aucun test échoue ni n’est sauté
- [ ] les deux paquets passent

<details><summary>Trois indices</summary>

1. Regarde `jail()` dans `jailer.go` : c’est là que `FSize` est rempli, et `linkKernel` dans `runtime/jail.go` montre le motif lien dur puis copie.
2. La notion en jeu est `RLIMIT_FSIZE` : une limite par processus, vérifiée à chaque écriture, qui s’applique au fichier de mémoire mais pas à un nœud de périphérique bloc.
3. À quel moment sais-tu combien de place il reste, et qu’est-ce qui peut encore la prendre entre ta vérification et l’écriture ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une limite de taille de fichier de 64 Mio tue-t-elle la VM au moment de la pause, et pourquoi la vérification de l’espace libre doit-elle passer avant tout geste sur la VM ?

- Le fichier de mémoire fait la taille de la RAM de l’invité (256 Mio ici) : l’écriture dépasse la limite et le processus reçoit un signal.
- Avant toute action, un refus laisse la VM en marche ; après, il l’a déjà arrêtée ou tuée et la sandbox est perdue.
- La limite de l’étape 4 se calcule pour chaque VM (RAM plus marge), sinon elle gêne les grosses VM ou laisse les petites écrire trop.

</details>

## 13.6 Ajouter un second mode de lancement piloté par l’API

*1 h 30 ; à coder seul*

Un jail sait se lancer en deux modes : celui d’aujourd’hui, avec un fichier de configuration, et un second où Firecracker démarre sans configuration et attend ses ordres sur sa socket. Un ancien `jail.json` garde l’ancien mode.

`jailerArgs` finit toujours par `--config-file /vm.json` (`jail.go:72`). Avec ce fichier, Firecracker construit et démarre la VM avant de lire la moindre requête : lis la doc « Loading snapshots » pour voir ce que cela change pour la reprise. Sans second mode, elle ne peut pas commencer, quel que soit le reste.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

### Le travail

1. Lis `jailerArgs` et `TestJailPathsAndArgs` (`shim/jail_test.go:28`) : tu étends un test qui doit rester vert tel quel.
2. Ajoute à `Jail` (`shim/jail.go`) le choix du mode, et fais que sa valeur zéro soit le mode d’aujourd’hui : un `jail.json` écrit par un worker plus ancien, qui n’a pas le champ, doit se lire comme l’ancien mode. Écris `TestOldJailFileMeansConfigFileMode` et `TestJailFileRoundTripKeepsTheLaunchMode`.
3. Fais que `jailerArgs` n’ajoute pas le fichier de configuration dans le second mode, et qu’il n’ajoute aucune option de métriques : le ticket Firecracker #6416 est ouvert (une écriture du fichier de métriques qui atteint la limite de taille de fichier du jailer, que fire2 pose, bloque Firecracker lui-même) et fire2 n’a pas de fichier de métriques aujourd’hui. Écris `TestJailerArgsWithoutConfigFile` : il vérifie les deux absences.
4. Apprends à `buildJail` (`runtime/jail.go:95`) le second mode : même jail (nœud du noyau, nœud du rootfs, socket d’exec), mais pas de `vm.json`. Écris `TestBuildJailWithoutConfig`.
5. Fais que `Spawn` (`runtime/client.go:158`) n’ait rien d’autre à attendre que la socket d’API dans le second mode. Dans ce mode, `State` rend `STARTING` tant que la VM n’est pas chargée (`Not started`, `state.go`) : vérifie que l’orchestrateur le traite comme vivant. Le lancement réel de bout en bout se joue à la tâche 13.8.

### Où regarder

- [`internal/packages/shim/jail.go:72`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72) : la fin de `jailerArgs` : `--config-file /vm.json`, toujours
- [`internal/packages/shim/jail.go:35`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L35) : `FSize` : un champ ajouté après coup, dont la valeur zéro veut dire « aucune limite »
- [`internal/packages/shim/jail_test.go:28`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail_test.go#L28) : `TestJailPathsAndArgs` : le test qui doit rester vert
- [`internal/packages/runtime/jail.go:95`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L95) : `buildJail` : construit le jail et écrit `vm.json`
- [`internal/packages/runtime/client.go:158`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L158) : `Spawn` : écrit la config et lance le shim
- [`internal/packages/runtime/state.go:55-56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L55-L56) : `Not started` donne `STARTING` : l’état d’une VM sans configuration
- [`doc Firecracker, « Loading snapshots »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L438) : ce que le chargement exige de la VM avant de commencer

Notions : Lancement piloté par l’API, Les deux fichiers d’un snapshot Firecracker.

### La preuve

```bash
echo "== second mode de lancement"
go test -count=1 -v -run '^(TestJailPathsAndArgs|TestJailerArgsWithoutConfigFile|TestJailFileRoundTripKeepsTheLaunchMode|TestOldJailFileMeansConfigFileMode|TestBuildJailWithoutConfig)$' ./internal/packages/shim ./internal/packages/runtime 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les quatre nouveaux tests passent, et `TestJailPathsAndArgs` reste vert sans modification.

- [ ] les cinq tests passent, dont l’ancien
- [ ] aucun test échoue ni n’est sauté
- [ ] les deux paquets passent

<details><summary>Trois indices</summary>

1. `jail.go` : regarde comment `FSize` a été ajouté, ce champ a une valeur zéro qui veut dire « aucun ».
2. La notion en jeu est le mode API de Firecracker : sans fichier de configuration, il attend ses requêtes sur la socket. Tu l’as déjà lancé ainsi à la main : relis les commandes gardées en 5.3 et le `demo.sh` de 5.9 (`docs/essai-snapshot/demo.sh`) pour voir ce que Firecracker attend, sans en recopier l’ordre dans le shim.
3. Quel est le plus petit changement de `jailerArgs` qui ne touche pas à ce que fait le mode actuel ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la valeur zéro du nouveau champ doit-elle être l’ancien mode, et que se passerait-il sur un hôte où un worker mis à jour retrouve les `jail.json` de sandboxes lancées avant ?

- Un `jail.json` écrit avant la mise à jour n’a pas le champ : Go lit la valeur zéro.
- Si la valeur zéro était le nouveau mode, `Recover` lirait une sandbox vivante comme sans configuration.
- Les anciens fichiers restent lisibles tant que la valeur zéro garde l’ancien sens.

</details>

## 13.7 Écrire un client de l’API Firecracker avec délais

*1 h 30 ; à coder seul ; après 13.6*

Le worker a un client de l’API de Firecracker : un délai sur chaque appel, le message de faute de Firecracker rendu tel quel, aucune relance sur le même processus, la socket prise dans le jail. Les tests tournent contre une fausse socket.

L’unique client d’aujourd’hui (`apiClient`, `state.go:13`) ne fait que `GET /` et n’a aucun délai propre. La recherche signale des tickets Firecracker (#6435, #6265) où un appel de pause ou de capture ne revient pas : sans délai, l’acteur de la sandbox reste bloqué, et avec lui tout `Remove` demandé ensuite.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

### Le travail

1. Place le client dans `internal/packages/runtime`, à côté de `apiClient` : le shim ne dépend que de la bibliothèque standard, et c’est le worker qui parle à la VM. Réutilise `apiClient` pour la connexion à la socket du jail.
2. Fais du délai un paramètre obligatoire de chaque appel, jamais une valeur infinie par défaut. Il vient de l’appelant, pour que le test d’un serveur muet dure quelques millisecondes.
3. Quand Firecracker répond autre chose qu’un succès, rends son message de faute dans l’erreur, avec le chemin et la méthode demandés. Un corps vide ou illisible donne quand même une erreur utile.
4. Ne relance jamais un appel sur le même processus après un délai : l’erreur dit que le processus n’est plus fiable, et c’est à l’appelant de tuer le cgroup. Écris-le dans un commentaire du client et dans `TestAPIClientDoesNotRetryAfterATimeout`.
5. Écris les quatre tests contre la fausse socket de `client_test.go:38` : `TestAPIClientTimesOutOnASilentServer`, `TestAPIClientReturnsTheFaultMessage`, `TestAPIClientDoesNotRetryAfterATimeout`, `TestAPIClientUsesTheSocketOfTheJail`. Aucun appel réel à Firecracker ici : le premier usage réel est à la tâche 13.8.

### Où regarder

- [`internal/packages/runtime/state.go:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L13) : `apiClient` : un client HTTP sur la socket Unix du jail, sans délai
- [`internal/packages/runtime/state.go:31-36`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L31-L36) : `State` : le seul appel d’aujourd’hui, avec un délai fixé par le contexte
- [`internal/packages/runtime/client_test.go:38`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client_test.go#L38) : `fakeFirecracker` : un faux binaire avec un serveur sur une socket Unix
- [`internal/packages/sandboxmgr/vm.go:386`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L386) : `waitRunning` : la boucle qui attend un état, avec ses délais

Notions : Jail jetable.

### La preuve

```bash
echo "== client de l'API Firecracker"
go test -count=1 -v -run '^(TestAPIClientTimesOutOnASilentServer|TestAPIClientReturnsTheFaultMessage|TestAPIClientDoesNotRetryAfterATimeout|TestAPIClientUsesTheSocketOfTheJail)$' ./internal/packages/runtime 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les quatre tests passent, et celui du serveur muet dure moins de cinq secondes : le délai est bien celui du test.

- [ ] les quatre tests passent
- [ ] le serveur muet est coupé par le délai du test
- [ ] aucun test échoue ni n’est sauté
- [ ] le paquet passe

<details><summary>Trois indices</summary>

1. `state.go` montre `apiClient` : le client utilise un `DialContext` vers la socket Unix, pas une adresse réseau.
2. La notion en jeu est le jail jetable : un processus Firecracker douteux se tue et se remplace, il ne se répare pas.
3. Qui possède la décision de tuer : le client, ou celui qui l’appelle ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le client ne relance-t-il jamais un appel après un délai, et qu’est-ce que l’appelant fait à la place ?

- Un appel qui ne revient pas laisse le processus Firecracker dans un état inconnu : un second appel peut s’empiler ou donner un état à moitié changé.
- Firecracker est tué avec son cgroup, et on repart d’un jail neuf.
- Sans délai, l’acteur de la sandbox reste bloqué sur l’appel, et un `Remove` ensuite attend derrière lui.

</details>

## 13.8 Mettre une vraie VM en pause

*2 h ; à coder seul ; après 13.3, 13.5, 13.7, 13.2, 13.4*

Une commande sur l’hôte met une sandbox en pause : le processus Firecracker et le shim disparaissent, le volume reste, les fichiers de pause existent en 0600 chez l’UID de la VM, un exec est refusé, et la suppression de la sandbox nettoie tout. Le script `test/pause/hote.sh` regarde l’hôte à ta place.

Jusqu’ici, tout est testé sur des fausses VM. Le premier vrai arrêt est là où tout se joue : une pause qui laisse la VM écrire sur son disque après la capture de la mémoire donne un système de fichiers incohérent à la reprise, et une pause à moitié finie est indiscernable d’une pause complète pour `Recover`.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Le worker plante au milieu d’une pause. Selon l’instant du crash, que voit `Recover` au redémarrage, et que reste-t-il de la sandbox ?

### Le travail

1. Crée `test/pause/hote.sh`, un script bash qui tourne en root sur l’hôte du worker d’essai ; son premier argument est un verbe : `observe ID`, `pause ID`, `resume ID` ou `restart`.
   - Environnement : il charge `/opt/fire2/worker.env` (fichier de l’unité `fire2-worker`, d’après le rôle Ansible ; ta machine peut différer si tu as installé le worker à la main).
   - Variables lues : `FIRECRACKER_SANDBOX_DIR` (dossier des sandboxes), `FIRE2_JAILER_CHROOT_BASE` (racine des jails) et `FIRE2_JAILER_CGROUP` (cgroup parent), noms vérifiés dans `worker.env.j2`.
   - `pause` et `resume` : ils appellent `/opt/fire2/worker -pause ID` et `-resume ID` (13.4) avec ce même environnement, et impriment `pause_code=N` ou `reprise_code=N`.
   - `restart` : il relance `fire2-worker` et n’imprime `redemarrage_worker=ok` que si le PID principal a changé, que l’unité est active et que la socket de contrôle existe (`.fire2-control.sock` dans le dossier des sandboxes, 13.4). Attente de 20 s au plus.
2. `observe ID` imprime, dans cet ordre : `procs_cgroup=N`, `pid_firecracker=N`, `volume=oui|non`, `gros_fichiers=N`, `memoire_octets=N`, `memoire_mode=NNN`, `memoire_proprietaire=oui|non`, `meme_systeme_de_fichiers=oui|non`.
   - Sens : `procs_cgroup` = processus du cgroup de la VM ; `volume` = volume `fire2-sb-<id>` du pool ; `gros_fichiers` = fichiers de plus de 1 Mio dans le dossier de la sandbox.
   - Le plus gros de ces fichiers donne `memoire_*` ; le propriétaire attendu est l’`uid` de `jail.json`. `meme_systeme_de_fichiers` compare `stat -c %d` de la racine des jails et du dossier des sandboxes.
   - Sandbox supprimée (dossier, volume ou cgroup absents, `Cleanup` retire le dossier) : `observe` répond quand même `procs_cgroup=0`, `volume=non`, `gros_fichiers=0`, sans s’arrêter sur l’erreur (pas de `set -e`, pas de lecture de `jail.json` sans test).
3. Avant de coder, écris dans `docs/ARCHITECTURE.md` trois réponses, en reprenant le cas de crash laissé ouvert à la tâche 13.3.
   - Écriture disque : à quel moment la VM ne doit plus pouvoir écrire sur son disque, et qu’est-ce qui l’en empêche.
   - Dernier geste : lequel rend la pause complète, et que voit `Recover` si le worker s’arrête juste avant.
   - Échec au milieu : que fait la pause si un geste échoue, sandbox en marche ou perdue.
4. Écris `Pause` de `firecrackerVM` (`vm.go`) à partir du client de 13.7, du mode API de 13.6 et des fichiers de 13.5.
   - Refus avant contact : un refus qui arrive avant que la VM ait été touchée (disque trop petit) la laisse en marche.
   - Capture qui échoue avec un message de Firecracker : la VM reste en pause sans effet de bord (`snapshot-support.md`, « on failure: no side-effects »). Remets-la en marche sur place et retire les fichiers à moitié écrits, sans la tuer.
   - Appel qui dépasse son délai : ne le rejoue pas, car on ne sait pas dans quel état est le processus. Tente une reprise sur place avec un délai court.
   - Reprise muette : si elle ne répond pas, tue le cgroup ; la sandbox passe en échec.
5. Écris le trajet qui sort les fichiers de pause du jail de Firecracker vers le dossier de la sandbox, en mode 0600 et à l’UID de la VM.
   - Origine : Firecracker n’écrit que sous la racine de son jail (`/srv/jailer/firecracker/<id>/root`), avec le propriétaire et le mode de son processus.
   - Destination : les fichiers de pause doivent vivre dans le dossier de la sandbox, qui est ailleurs et que `removeJail` ne touche pas.
   - Ordre : décide où ce déplacement tombe par rapport à la marque et à la suppression du jail ; c’est la question de 13.3.
   - Système de fichiers : la preuve te dit si les deux dossiers sont sur le même (`meme_systeme_de_fichiers`).
6. Après la pause, le cgroup est vide, mais le réseau, le volume et l’UID restent : `Cleanup` ne doit les retirer que pour une sandbox supprimée (non vérifié ici : l’organisation du réseau de l’étape 6). Déploie ton worker sur l’hôte d’essai, puis joue la preuve.

### Où regarder

- [`internal/packages/shim/server.go:160`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L160) : `runFirecracker` : quand Firecracker sort, le shim finit
- [`internal/packages/sandboxmgr/vm.go:365`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L365) : `Cleanup` : ce qui est retiré à la suppression, et ce qui doit rester pendant une pause
- [`internal/packages/shim/jail.go:115`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L115) : `KillCgroup` : la sortie de secours d’un appel qui ne revient pas
- [`internal/packages/runtime/jail.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L64) : `removeJail` : retire le jail jetable
- [`doc Firecracker, « Pausing the microVM »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L201) : ce que fait cette étape de la doc, à lire avant de décider ton ordre
- [`doc Firecracker, « Creating snapshots »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L229) : les fichiers produits et ce qu’ils ne contiennent pas
- [`internal/packages/orchestrator/http.go:549-552`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L549-L552) : l’exec exige un statut `running` en base : une VM en pause l’a encore
- [`ansible/roles/fire2_worker/defaults/main.yml:83`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L83) : `firecracker_jailer_chroot_base: /srv/jailer` : la racine des jails
- [`ansible/roles/fire2_worker/defaults/main.yml:102`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L102) : `firecracker_sandbox_dir` : le dossier des sandboxes, ailleurs que les jails

Notions : Les deux fichiers d’un snapshot Firecracker, Paire disque et mémoire, Marque de pause, États d’une sandbox en pause, UID de la VM, cgroup (groupe de contrôle).

### La preuve

```bash
f2 inv avant >/dev/null
id=$(f2 new '{"runtime":"node","ttl":600,"mem_size_mib":256}')
f2 run "$id" 'echo prêt' >/dev/null
echo "== avant la pause"
f2h "set -- observe $id; $(cat test/pause/hote.sh)" | grep procs_cgroup | sed 's/^/avant /'
echo "== pause"
f2h "set -- pause $id; $(cat test/pause/hote.sh)"
f2h "set -- observe $id; $(cat test/pause/hote.sh)" | sed 's/^/pause /'
sleep 20
st=$(f2 api GET "/api/sandboxes/$id" | sed -n 's/.*"status":"\([a-z_]*\)".*/\1/p')
echo "statut_apres_pause=$st"
echo "== un exec pendant la pause"
S=$(f2 api POST "/api/sandboxes/$id/exec" '{"command":["echo","vivant"]}' | sed -n 's/^http=//p')
[ "$S" = 400 ] && echo exec_refuse=oui || echo exec_refuse=non
echo "== pause d'une sandbox inconnue"
f2h "set -- pause 00000000-0000-4000-8000-000000000000; $(cat test/pause/hote.sh)" | sed 's/^/inconnue /'
echo "== suppression"
f2 clean
f2h "set -- observe $id; $(cat test/pause/hote.sh)" | grep -E 'gros_fichiers|volume' | sed 's/^/fin /'
f2 inv apres | grep residu
```

Avant la pause, le cgroup a au moins un processus ; pendant, il est vide. Le volume reste, un fichier d’au moins 256 Mio existe en 0600 chez l’UID de la VM, l’API dit `running` vingt secondes après (liveness : 15 s), l’exec rend 400. La pause d’une sandbox inconnue échoue. Après la suppression : ni fichier ni volume, `residu=0`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la VM tournait avant la pause
- [ ] plus aucun processus pendant la pause
- [ ] le fichier de mémoire a la taille de la RAM de l’invité
- [ ] pause complète : code, volume, droits, propriétaire, statut gardé, exec refusé
- [ ] après la suppression : plus de fichier, plus de volume, plus de reste
- [ ] une pause sur une sandbox inconnue échoue

<details><summary>Trois indices</summary>

1. Relis dans `docs/snapshotting/snapshot-support.md` de la version de Firecracker que ton hôte exécute les sections « Pausing the microVM » et « Creating snapshots » : elles disent ce qui est arrêté, et ce qui ne l’est pas.
2. La notion en jeu est la paire disque et mémoire : la mémoire n’a de sens que pour un seul état du disque.
3. Au moment où ton code écrit la marque, qu’est-ce qui garantit que la VM ne peut plus écrire sur son volume ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Quel geste rend une pause complète, et à quels instants de ta pause la VM peut-elle encore écrire sur son volume ?

- La mémoire contient le cache de pages du noyau invité : elle décrit le disque tel qu’il était à la capture.
- Une écriture disque après la capture donne, à la reprise, une mémoire et un disque qui ne se correspondent plus : à chaque instant de la pause, ton code doit savoir ce qui peut encore écrire.
- Le dernier geste qui fait passer le dossier de « partiel » à « complet » pour `Recover` est celui que tu as choisi en 13.3.

</details>

## 13.9 Reprendre dans un jail neuf

*2 h ; à coder seul ; après 13.8*

La commande de reprise lance un nouveau Firecracker dans un jail neuf, avec l’UID, le volume et le réseau d’avant, et charge la mémoire et l’état. Un compteur lancé avant la pause continue après, et les fichiers de pause disparaissent une fois la reprise réussie.

Un chargement raté termine le processus Firecracker : une seconde tentative sur le même processus n’existe pas. Chaque tentative a donc son processus et son jail neufs, comme à la création, sans quoi un échec de reprise laisse une sandbox ni suspendue ni vivante.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Le worker plante après la fin d’une reprise réussie, juste avant de supprimer la marque de pause. Que voit `Recover` au redémarrage : une sandbox vivante, une sandbox suspendue, ou les deux ?

### Le travail

1. Écris `Resume` de `firecrackerVM` : elle repart de la paire mémoire et état dans un processus et un jail neufs, avec l’UID, le volume et le réseau d’avant.
   - Réseau : le netns a survécu à la pause ; la reprise le réutilise avec le mode `network` de la marque, elle ne le recrée pas.
   - Sandbox avec `egress.json` (étape 19) : le netns, ses règles, l’élément et le résolveur survivent à la pause et sont reposés par `Recover` après un redémarrage (19.7). La reprise ne les recrée pas : elle vérifie qu’ils sont là (ordre de démarrage : 19.5).
   - Avant de coder : note dans `docs/ARCHITECTURE.md` ce que `Create` acquiert (`vm.go:298`), ce que `Resume` doit refaire ou garder, puis l’ordre que tu choisis et pourquoi.
   - Client : réutilise celui de 13.7 avec ses délais ; un appel qui dépasse son délai tue le cgroup, comme à 13.8.
2. Place les fichiers de pause dans le jail par l’assistant de 13.5. Écris dans `docs/ARCHITECTURE.md` ce que la notion `mmap_prive` interdit de faire à ce fichier pendant que la VM tourne.
3. Tranche par écrit dans `docs/ARCHITECTURE.md` l’ordre dans lequel, après une reprise réussie, tu retires la marque et les fichiers.
   - Crash entre les deux : que doit voir `Recover` si le worker s’arrête entre les deux retraits ?
   - Usage unique : une pause ne se reprend qu’une fois ; une seconde reprise des mêmes fichiers n’existe pas.
   - Envoi vers le stockage : si un envoi (20.6) lit encore ces fichiers, la reprise ne doit pas les retirer sous lui ; la règle (refuser ou retarder la reprise) se tranche en 20.6.
4. Refuse la reprise quand la marque de 13.3 ne correspond plus à la machine : avant de lancer quoi que ce soit, compare ses faits à ceux de l’hôte maintenant.
   - Écart : l’erreur nomme le fait, la sandbox reste suspendue et aucun fichier n’est touché.
   - Test : `TestResumeRefusedWhenAHostFactDiffers` avec les faits de l’hôte injectés, un fait changé à la fois.
   - À la main : joue ensuite un fichier de pause volontairement illisible ; la sandbox reste suspendue et rien ne disparaît.
5. Vérifie d’abord l’hôte, déploie le worker, puis joue la preuve : le compteur tourne, tu mets en pause, tu attends huit secondes, tu reprends.
   - Processeur : `xsave=` dans la preuve. XSAVE est l’extension du processeur qui sauve l’état des registres vectoriels ; `grep -c -w xsave /proc/cpuinfo` rend 0 si elle manque.
   - Sans XSAVE : la capture passe mais le chargement échoue, et ce n’est pas un bug de ton code. Ce refus s’écrit en 15.5 (`PauseSandbox` répond `FailedPrecondition` avant de geler la VM) : ici, vérifie `xsave` à la main.
   - Firecracker : `firecracker --version` du binaire du worker doit annoncer 1.16.2 ou plus (l’étape 4 monte à 1.18 ou 1.19).
   - Version 1.16.1 : une connexion ouverte par l’hôte après la reprise peut se bloquer (ticket #6100, non reproduit ici). La reprise « réussit » et le premier exec pend.
   - Blocage : la preuve s’arrête au bout de deux minutes environ (chaque appel après la reprise est borné à 15 s) ; vérifie alors d’abord la version de Firecracker.
   - Jeton : le client de la preuve lit `FIRE2_TOKEN` ; la première commande le prend dans `.sandbox/token-local` si besoin.
   - Résultat attendu : le compteur continue sans repartir de zéro et le processus Firecracker n’est plus le même.

### Où regarder

- [`internal/packages/runtime/client.go:158`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L158) : `Spawn` : écrit la config et lance un shim, le modèle d’un lancement
- [`internal/packages/runtime/client.go:189`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L189) : `buildJail` : les chemins vus depuis l’intérieur du jail
- [`internal/packages/sandboxmgr/vm.go:298`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L298) : `firecrackerVM.Create` : l’ordre des acquisitions (UID, volume, jail, shim)
- [`internal/packages/runtime/jail.go:178`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L178) : `UIDPool` : l’UID d’une VM est réservé pour la vie de la sandbox
- [`doc Firecracker, « Resuming the microVM »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L418) : ce que fait la reprise des vCPU
- [`doc Firecracker, « Loading snapshots »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L438) : ce que le chargement lit, et ce qu’il refuse

Notions : Jail jetable, mmap privé d’un fichier, Lien dur, Lancement piloté par l’API, XSAVE.

### La preuve

```bash
echo "== reprise refusée si la machine a changé"
go test -count=1 -v -run '^TestResumeRefusedWhenAHostFactDiffers$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== processeur de l'hôte"
echo xsave=$(f2h 'grep -c -w xsave /proc/cpuinfo')
export FIRE2_TOKEN=${FIRE2_TOKEN:-$(cat .sandbox/token-local 2>/dev/null)}
go build -o /tmp/fire2-q13 ./cmd/fire2 && echo build=ok
id=$(f2 new)
/tmp/fire2-q13 exec --detach --tag compteur "$id" -- sh -c 'i=0; while true; do i=$((i+1)); echo $i > /tmp/n.tmp; mv /tmp/n.tmp /tmp/n; sleep 0.2; done' >/dev/null
sleep 2
n1=$(f2 run "$id" 'cat /tmp/n' | head -1)
p1=$(f2h "set -- observe $id; $(cat test/pause/hote.sh)" | sed -n 's/^pid_firecracker=//p')
echo "== pause huit secondes, puis reprise"
f2h "set -- pause $id; $(cat test/pause/hote.sh)"
f2h "set -- observe $id; $(cat test/pause/hote.sh)" | grep -E 'procs_cgroup|gros_fichiers' | sed 's/^/pause /'
sleep 8
f2h "set -- resume $id; $(cat test/pause/hote.sh)"
for k in 1 2 3 4 5; do n2=$(F2_DELAI=15 f2 run "$id" 'cat /tmp/n' | head -1); case "$n2" in ''|*[!0-9]*) sleep 1;; *) break;; esac; done
p2=$(f2h "set -- observe $id; $(cat test/pause/hote.sh)" | sed -n 's/^pid_firecracker=//p')
f2h "set -- observe $id; $(cat test/pause/hote.sh)" | grep -E 'procs_cgroup|gros_fichiers|volume' | sed 's/^/apres /'
sleep 2
n3=$(F2_DELAI=15 f2 run "$id" 'cat /tmp/n' | head -1)
echo "compteur n1=$n1 n2=$n2 n3=$n3"
echo "pid_change=$([ -n "$p1" ] && [ "$p1" != "$p2" ] && echo oui || echo non)"
echo "compteur_continue=$([ "$n2" -ge "$n1" ] 2>/dev/null && [ "$n3" -gt "$n2" ] && echo oui || echo non)"
echo "== reprise d'une sandbox inconnue"
f2h "set -- resume 00000000-0000-4000-8000-000000000000; $(cat test/pause/hote.sh)" | sed 's/^/inconnue /'
f2 clean
```

Le compteur n’est pas reparti de zéro (n2 est au moins n1) et il avance encore (n3 plus grand que n2). Le PID de Firecracker a changé. Pendant la pause il n’y a plus de processus et un gros fichier ; après la reprise, un processus, plus de gros fichier et le volume. La reprise d’une sandbox inconnue échoue.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la reprise est refusée quand un fait de l’hôte a changé
- [ ] processeur avec XSAVE, pause et reprise réussies
- [ ] nouveau processus Firecracker et compteur qui continue
- [ ] pendant la pause : plus de processus, un gros fichier
- [ ] après la reprise : processus revenu, fichiers de pause partis, volume gardé
- [ ] une reprise sur une sandbox inconnue échoue

<details><summary>Trois indices</summary>

1. Dans `docs/snapshotting/snapshot-support.md` de ta version de Firecracker, lis « Loading snapshots » et « Where can I resume my snapshots? », puis `docs/vsock.md` pour la socket. `firecrackerVM.Create` (`vm.go`) montre l’ordre dans lequel une VM acquiert UID, volume, jail et shim : la reprise refait la même chaîne, sans en créer de nouveau.
2. La notion en jeu est le jail jetable : on ne répare pas un processus Firecracker, on le remplace.
3. Quels chemins (disque, socket vsock) l’état figé a-t-il retenus, et sont-ils les mêmes vus depuis le jail neuf ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la reprise utilise-t-elle un processus et un jail neufs à chaque tentative, et pourquoi les fichiers de pause ne servent-ils qu’une fois ?

- Un chargement raté termine Firecracker : il n’y a rien à réessayer sur le même processus.
- Les fichiers restent intacts tant que la reprise échoue, donc un nouveau jail peut retenter.
- Une fois la VM relancée, le disque et la mémoire changent : les anciens fichiers ne décrivent plus un état à reprendre.

</details>

## 13.10 Garder le disque et la mémoire cohérents

*1 h 30 ; à coder seul ; après 13.9*

Une VM qui écrit sans arrêt un journal sur son disque passe cinq cycles de pause et de reprise, et après chacun le journal est entier : aucune ligne invalide, aucun trou, aucune erreur du système de fichiers dans `dmesg`. Tu sais montrer un défaut d’ordre quand tu en introduis un.

La mémoire d’une sandbox contient le cache de pages du noyau invité : des écritures encore à venir et des structures du système de fichiers à jour. Elle n’a de sens que pour le disque tel qu’il était à la capture. Un seul octet écrit sur le volume ensuite donne, à la reprise, un `ext4` en désaccord avec sa propre mémoire, et rien ne l’annonce avant que le noyau le dise.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Une VM qui écrit sans arrêt est mise en pause, et un octet de son volume change après que sa mémoire a été sauvegardée. Que voit-on après la reprise, dans le journal et dans `dmesg`, et quand ?

### Le travail

1. Écris `test/pause/ecrivain.py`, lancé avec `ecrire` ou `verifier`.
   - `ecrire` : il écrit d’abord son PID dans `/tmp/ecrivain.pid`, puis ajoute sans arrêt, toutes les 10 ms, une ligne à `/var/tmp/journal.log` : le numéro, puis un condensat SHA-256 du numéro avec un sel écrit dans le script.
   - Écriture : un seul `os.write` en `O_APPEND` par ligne, sans `fsync`, pour que le noyau ait des pages sales à l’instant de la pause.
   - Emplacement : le journal est sur le disque ext4, pas dans `/tmp`, qui est un tmpfs de l’agent (`cmd/agent/init.go:69`).
   - `verifier` : il ignore une dernière ligne sans retour à la ligne final, puis relit le fichier.
   - Sortie de `verifier` : d’abord `fstype_journal=<df --output=fstype /var/tmp | tail -n 1>` (la valeur seule, sans l’en-tête `Type`), puis `lignes=N invalides=M trous=K ignorees=J` (condensat faux, numéro absent ou répété).
2. N’utilise pas `e2fsck` sur le volume d’une sandbox suspendue pour juger de sa cohérence : le cache de pages est dans le fichier de mémoire, pas sur le disque, donc le volume paraît incohérent même quand la paire est bonne. La vérification se fait dans la VM, après la reprise : le journal, et `dmesg`.
3. Écris la preuve : image `dev`, script poussé dans la VM et lancé en fond avec `fire2 exec --detach` (étape 8), puis cinq cycles pause et reprise.
   - Relecture : fige l’écrivain avec `kill -STOP $(cat /tmp/ecrivain.pid)` (`pkill` n’est pas dans l’image de 9.2), puis lance `sync`.
   - Cache : vide le cache de pages du noyau invité avec `echo 3 > /proc/sys/vm/drop_caches`, en root ; sans cela, `verifier` relirait la mémoire restaurée, pas le disque.
   - `dmesg` : il doit être lisible dans l’exec (un marqueur le dit), sinon `erreurs_ext4=0` ne prouve rien.
4. Si `invalides`, `trous` ou `erreurs_ext4` ne sont pas à zéro, le symptôme te dit que la paire est cassée. Reprends les questions de 13.8 : à chaque instant de ta pause, qu’est-ce qui peut encore écrire sur le volume ? Corrige ta pause, pas la preuve.
5. Pour vérifier que ta preuve sait voir un défaut, introduis volontairement un délai entre deux de tes gestes de pause, un à la fois, et regarde lequel fait passer un des trois compteurs au rouge. Retire le délai ensuite, et note dans `docs/ARCHITECTURE.md` lequel avait un effet.

### Où regarder

- [`internal/packages/sandboxmgr/vm.go:365`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L365) : `Cleanup` : retire le volume d’une sandbox supprimée, mais pas celui d’une sandbox suspendue
- [`internal/packages/thin/pool.go:111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L111) : `CreateVolume` : le volume vient du pool dm-thin, et ses blocs ne bougent que par la VM
- [`doc Firecracker, « Snapshot security and uniqueness »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L630) : ce qui ne vaut que pour une capture à un instant donné
- [`doc Firecracker, « Snapshot files management »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L94) : le disque n’est pas dans le snapshot : c’est à l’appelant de le garder cohérent
- [`cmd/agent/init.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L69) : `/tmp` est un tmpfs de l’invité : un journal écrit là ne touche jamais le disque

Notions : Paire disque et mémoire, Les deux fichiers d’un snapshot Firecracker.

### La preuve

```bash
export FIRE2_TOKEN=${FIRE2_TOKEN:-$(cat .sandbox/token-local 2>/dev/null)}
go build -o /tmp/fire2-q13 ./cmd/fire2 && echo build=ok
id=$(f2 new '{"runtime":"node","image":"dev","ttl":900}')
b=$(base64 -w0 test/pause/ecrivain.py)
f2 run "$id" "echo $b | base64 -d > /tmp/ecrivain.py" >/dev/null
/tmp/fire2-q13 exec --detach --tag ecrivain "$id" -- python3 /tmp/ecrivain.py ecrire >/dev/null
sleep 3
for i in 1 2 3 4 5; do
  f2h "set -- pause $id; $(cat test/pause/hote.sh)"
  f2h "set -- resume $id; $(cat test/pause/hote.sh)"
  sleep 1
done
echo "== relecture dans la VM"
f2 run "$id" 'kill -STOP $(cat /tmp/ecrivain.pid); sync; echo 3 > /proc/sys/vm/drop_caches; python3 /tmp/ecrivain.py verifier; dmesg >/dev/null 2>&1 && echo dmesg_lisible=oui; echo erreurs_ext4=$(dmesg 2>/dev/null | grep -ciE "ext4.*(error|corrupt)")'
f2 clean
```

Dix codes de pause et de reprise à zéro. Le journal compte plusieurs centaines de lignes, sans ligne invalide ni trou. `dmesg` est lisible et ne contient aucune erreur `ext4`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] cinq cycles complets
- [ ] aucun code d’échec
- [ ] le journal est entier
- [ ] journal sur ext4, `dmesg` lisible et sans erreur `ext4`

<details><summary>Trois indices</summary>

1. Relis « Snapshot files management » dans la doc Firecracker : le disque n’est pas dans le snapshot.
2. La notion en jeu est la paire disque et mémoire : un état mémoire n’est valable que pour un seul état du disque.
3. À chaque instant de ta pause, qu’est-ce qui peut encore écrire sur le volume, et qu’est-ce qui fixe la mémoire ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la vérification de cohérence d’une sandbox en pause se fait-elle dans la VM après la reprise, et pas en lisant son volume avec `e2fsck` pendant la pause ?

- Le cache de pages du noyau invité est dans le fichier de mémoire : le volume seul a l’air incohérent même quand la paire est bonne.
- C’est la combinaison mémoire plus disque qui doit se correspondre, et seul l’invité reprise voit les deux.
- Un journal avec condensat par ligne montre un trou ou une ligne fausse là où `e2fsck` ne verrait rien.

</details>

## 13.11 Gérer les connexions mortes à la reprise

*1 h 15 ; à coder seul ; après 13.9*

Après une reprise, un nouvel exec marche tout de suite, un exec qui était en vol au moment de la pause rend une erreur franche, et un suiveur de journal se reconnecte avec son curseur sans trou ni doublon. Le worker n’annonce `Running` qu’une fois l’agent joignable.

À la reprise, Firecracker envoie un événement de réinitialisation sur le vsock : les connexions établies sont coupées, les sockets qui écoutent dans l’invité restent. L’agent tue la commande d’un exec dont le flux est coupé (`agent/service.go:45`, `exec.CommandContext`). Sans attente de l’agent, le premier exec qui suit la reprise tombe sur un agent pas encore prêt.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un exec de huit secondes est en vol quand la sandbox est mise en pause, puis reprise trois secondes plus tard. Quand l’appelant reçoit-il son erreur, et la commande est-elle encore vivante dans l’invité ?

### Le travail

1. Lis `Exec` (`runtime/client.go:339`) : chaque appel ouvre une connexion neuve vers l’invité (`dialer`, ligne 302). Après la reprise, il n’y a donc rien à rouvrir pour un nouvel exec. Note pourquoi cela dépend de la direction : l’hôte ouvre, l’invité écoute.
2. Dans `Resume`, après le chargement, attends que l’agent réponde (un appel court, avec délai, sur une connexion neuve) avant de passer l’état à `Running`. Si l’agent ne répond pas dans le délai, la reprise échoue et tu retombes sur le cas de 13.9.
3. Décide ce que devient un exec en vol quand la sandbox est suspendue : l’appelant reçoit une erreur dès la coupure, sans attendre la reprise. Observe, avec `survivant_dans_linvite` dans la preuve (la commande en vol écrit un marqueur dans l’invité), ce qui reste de la commande après la reprise et écris-le dans `docs/ARCHITECTURE.md`, sans le déduire.
4. Vérifie qu’un suiveur de journal de l’étape 8 qui se reconnecte avec son dernier curseur après la reprise reçoit la suite exacte du journal. Si ce n’est pas le cas, regarde si le processus de fond a survécu, et ne touche pas au journal.
5. Rappel de 13.9, non vérifié ici : si ton binaire Firecracker est resté en 1.16.1, une connexion de l’hôte vers l’invité peut se bloquer après la reprise (corrigé dans les versions suivantes) ; l’étape 4 monte à 1.18 ou 1.19. Vérifie la version de ton hôte avant de chercher ailleurs.

### Où regarder

- [`internal/packages/runtime/client.go:302`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L302) : `dialer` : la connexion vers l’invité, ouverte à chaque appel
- [`internal/packages/runtime/client.go:339`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L339) : `Exec` : un appel gRPC par exec, avec un délai de 4 minutes
- [`internal/packages/agent/service.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45) : `exec.CommandContext` : le lien entre une commande et le contexte de son flux
- [`internal/packages/sandboxmgr/vm.go:386`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L386) : `waitRunning` : la boucle qui attend qu’une VM réponde
- [`doc Firecracker, « Vsock device reset »`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756) : ce que devient le vsock au chargement d’un snapshot

Notions : Réinitialisation du vsock, Jail jetable.

### La preuve

```bash
export FIRE2_TOKEN=${FIRE2_TOKEN:-$(cat .sandbox/token-local 2>/dev/null)}
go build -o /tmp/fire2-q13 ./cmd/fire2 && echo build=ok
id=$(f2 new)
p=$(/tmp/fire2-q13 exec --detach --tag tic "$id" -- sh -c 'i=0; while true; do i=$((i+1)); echo tic $i; sleep 0.2; done' | sed -n 's/^process=//p')
sleep 2
/tmp/fire2-q13 logs --cursor 0 --wait 1s "$id" "$p" > /tmp/fire2-q13-a.txt
nb=$(wc -c < /tmp/fire2-q13-a.txt)
(f2 run "$id" 'sleep 8; echo fini; echo oui > /tmp/vol' > /tmp/fire2-q13-vol.txt 2>&1 &)
sleep 1
f2h "set -- pause $id; $(cat test/pause/hote.sh)"
sleep 3
f2h "set -- resume $id; $(cat test/pause/hote.sh)"
f2 run "$id" 'echo vivant' | sed 's/^/immediat /'
sleep 8
/tmp/fire2-q13 logs --cursor "$nb" --wait 3s "$id" "$p" > /tmp/fire2-q13-b.txt
echo "lignes_apres_reprise=$(grep -c '^tic [0-9]*$' /tmp/fire2-q13-b.txt)"
cat /tmp/fire2-q13-a.txt /tmp/fire2-q13-b.txt | awk '/^tic [0-9]+$/ {l++; if ($2 != n+1) bad++; n=$2} END {print "lignes_journal=" l+0; print "journal_sans_trou=" (l>0 && bad==0 ? "oui" : "non")}'
echo "survivant_dans_linvite=$(f2 run "$id" 'cat /tmp/vol 2>/dev/null' | grep -x oui)"
echo "exec_en_vol_coupe=$([ -s /tmp/fire2-q13-vol.txt ] && ! grep -q '^fini$' /tmp/fire2-q13-vol.txt && echo oui || echo non)"
f2 clean
```

La reprise rend 0. Un exec lancé aussitôt après répond `vivant` avec `exit=0`. L’exec qui était en vol a rendu une erreur et pas `fini`. Le journal relu depuis l’ancien curseur continue sans trou et apporte des lignes nouvelles. `survivant_dans_linvite` vaut `oui` si la commande en vol a fini dans l’invité, vide sinon : à noter, sans contrôle.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la reprise réussit
- [ ] un exec juste après la reprise répond
- [ ] l’exec en vol a été coupé
- [ ] le journal continue sans trou
- [ ] le journal est assez long pour compter
- [ ] le suiveur reçoit la suite du journal après la reprise

<details><summary>Trois indices</summary>

1. `runtime/client.go` : cherche où la connexion vers l’invité est ouverte, et si quelqu’un la garde entre deux appels.
2. La notion en jeu est la réinitialisation du vsock : qu’est-ce qu’elle ferme et qu’est-ce qu’elle laisse, selon qui ouvre la connexion ?
3. Que doit renvoyer le worker pour un appelant qui a un exec en vol quand la sandbox est suspendue, et à quel moment ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un nouvel exec marche-t-il après la reprise alors que les connexions établies sont mortes, et pourquoi le worker attend-il l’agent avant de dire `Running` ?

- fire2 ouvre une connexion de l’hôte vers l’invité à chaque exec : il n’y a pas de connexion à rouvrir.
- Les connexions établies sont coupées par la réinitialisation du vsock, mais l’agent écoute toujours dans l’invité.
- Sans attente, un exec juste après la reprise peut tomber avant que l’agent réponde, et l’appelant croit à une panne.

</details>

## 13.12 Remettre l’horloge de l’invité à l’heure

*1 h 15 ; à coder seul ; après 13.9, 13.11*

Après une reprise, l’heure murale de la VM est celle de l’hôte, à une ou deux secondes près, quelle qu’ait été la durée de la pause. L’agent sait recevoir l’heure de l’hôte, le worker la lui donne après la reprise, et une sandbox d’une image plus ancienne reprend quand même, avec un avertissement.

L’horloge murale de l’invité reprend à l’instant de la capture, sans rattraper la durée de la pause : une pause de dix minutes laisse la VM dix minutes en retard. L’agent n’a aucun code d’horloge aujourd’hui. Un certificat, un jeton signé ou un `make` qui regarde les dates lit alors une heure fausse.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Une sandbox est en pause pendant 15 secondes, puis reprise. Que lit `date +%s` dans la VM tout de suite après, par rapport à l’hôte, et que lit une commande `sleep 5` qui s’exécute juste après ?

### Le travail

1. Lance d’abord la preuve avant d’avoir écrit une ligne et lis `retard_secondes` : c’est ta mesure de départ (rien n’a été observé ici). Tu as le défaut sous les yeux avant de le corriger.
2. Fais que l’agent puisse recevoir l’heure murale de l’hôte et la fixer, avec un seuil nommé en constante.
   - Seuil : l’agent n’applique l’heure que si l’écart le dépasse, parce qu’un petit saut inutile gêne les programmes qui lisent l’heure souvent.
   - Horloge monotone : la correction ne la modifie pas.
   - Recommandation : un appel gRPC de plus dans `proto/agent/v1/agent.proto`, puis `make proto`, comme les autres appels de l’agent.
   - Autre voie : ne la choisis que si tu peux dire pourquoi elle serait plus simple.
3. Dans `Resume`, après l’attente de l’agent (13.11), donne-lui l’heure de l’hôte. Si le canal que tu as choisi n’existe pas dans l’agent de la sandbox (image plus ancienne : avec un appel gRPC, l’agent répond `Unimplemented`), la reprise réussit quand même, avec un avertissement dans le journal du worker : ne refuse pas la sandbox. Écris `TestResumeSucceedsWhenTheAgentLacksTheClockCall` sur une fausse VM dont l’agent répond `Unimplemented`.
4. L’agent vit dans le rootfs : reconstruis l’image `dev` avec `make agent` puis `make image NAME=dev` (9.3), puis lance `~/fire2-essai.sh` (1.8) : il l’importe dans le pool et redéploie le worker. Une sandbox créée avant garde l’ancien agent.
5. Rejoue la preuve : un cycle d’échauffement, qui absorbe un éventuel décalage de départ, puis le cycle mesuré. Écris dans `docs/ARCHITECTURE.md` le seuil que tu as choisi et pourquoi.

### Où regarder

- [`cmd/agent/init_linux.go:57`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L57) : `setupMachine` : ce que l’agent configure au démarrage, sans horloge
- [`proto/agent/v1/agent.proto:8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L8) : le contrat de l’agent : les appels qu’il comprend
- [`rootfs/install-agent.sh:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L1) : la recette qui installe l’agent dans le rootfs
- [`doc Firecracker, passage sur l'horloge murale`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L548) : ce que le snapshot garde de l’horloge murale

Notions : Horloge de l’invité.

### La preuve

```bash
echo "== image plus ancienne : agent sans l'appel d'heure"
go test -count=1 -v -run '^TestResumeSucceedsWhenTheAgentLacksTheClockCall$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
id=$(f2 new)
cycle() {
  g0=$(f2 run "$id" 'date +%s' | head -1); t0=$(date +%s)
  f2h "set -- pause $id; $(cat test/pause/hote.sh)" >/dev/null
  sleep 15
  f2h "set -- resume $id; $(cat test/pause/hote.sh)" | grep reprise_code
  g1=$(f2 run "$id" 'date +%s' | head -1); t1=$(date +%s)
  echo "pause_assez_longue=$([ $((t1 - t0)) -ge 15 ] && echo oui || echo non)"
  echo "retard_secondes=$(( (t1 - t0) - (g1 - g0) ))"
}
echo "== cycle d'échauffement"
cycle >/dev/null
echo "== cycle mesuré"
cycle
f2 clean
```

Le test de la reprise sans appel d’heure passe, la reprise rend 0, la pause a duré au moins 15 secondes, et le retard de l’horloge de la VM sur celle de l’hôte, pendant ce cycle, est de zéro à deux secondes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] une image sans l’appel d’heure reprend quand même
- [ ] la reprise réussit
- [ ] la pause a duré assez longtemps pour mesurer quelque chose
- [ ] l’horloge de la VM n’a pas pris de retard

<details><summary>Trois indices</summary>

1. `init_linux.go` : cherche ce que `setupMachine` fait de l’heure. Il n’y a pas de code d’horloge dans l’agent.
2. La notion en jeu est l’horloge murale de l’invité, distincte de la monotone : que lit-elle quand la VM repart ?
3. Qui connaît l’heure juste au moment de la reprise, l’hôte ou l’invité, et par quel canal la lui passer ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’horloge murale d’une VM reprise est-elle en retard de la durée de la pause, et pourquoi fixer l’heure seulement si l’écart dépasse un seuil ?

- Le snapshot garde l’état de l’horloge à l’instant de la capture : rien ne dit à l’invité que du temps s’est écoulé.
- Un grand saut d’heure se corrige ; de petits sauts fréquents gênent les programmes qui lisent l’heure en continu.
- L’horloge monotone ne saute pas : seule l’horloge murale se remet à l’heure.

</details>

## 13.13 Jouer la démo : pause, redémarrage du worker, reprise

*1 h 30 ; démo de l’étape ; après 13.10, 13.11, 13.12*

Un serveur et un compteur tournent dans une sandbox, tu la mets en pause, tu redémarres le worker, tu la reprends : le compteur continue et le motif écrit en mémoire avant la pause est identique. Après suppression, `residu=0`.

Chaque morceau a été prouvé seul : les états, le redémarrage, les droits, la reprise, la cohérence, les connexions, l’horloge. Il reste à les voir ensemble, avec le cas qui les faisait casser : le redémarrage du worker pendant que la sandbox est en pause, où `Recover` supprimait tout.

**La démo.** Une sandbox tient un serveur HTTP et un compteur, et garde en mémoire un motif aléatoire de 64 Mio. Tu la mets en pause, tu redémarres le worker, tu la reprends : le compteur continue à partir de sa valeur d’avant et le condensat du motif est identique.

### Le travail

1. Écris `test/pause/motif.py`, un programme Python qui garde en mémoire un motif de 64 Mio, incrémente un compteur et sert une ligne sur `127.0.0.1:8080`.
   - Motif : construit avec `os.urandom` au lancement, avec une graine différente à chaque exécution, jamais écrite sur le disque.
   - Compteur : un fil l’incrémente toutes les 50 ms.
   - Réponse : une seule ligne, `compteur=N motif=<SHA-256 des octets gardés en mémoire>`.
   - Condensat : recalculé à chaque requête ; il ne se retrouve que si la mémoire est restaurée.
2. Joue la démo ci-dessous sur l’hôte d’essai, avec le worker déployé et l’image reconstruite de 13.12. Elle pousse le script dans la sandbox, le lance en fond, lit une ligne, met en pause, tente un exec (refusé), redémarre le worker, vérifie ce qui reste sur le disque, reprend, relit deux lignes.
3. Compare à la main la ligne d’avant et celle d’après : le motif doit être le même, le compteur au moins égal puis plus grand. Si le motif change, la mémoire restaurée n’est pas celle qui a été capturée, ou le disque a bougé entre-temps : reprends 13.10.
4. Supprime la sandbox et lance `f2 inv apres` : `residu=0`, avec les fichiers de pause déjà partis à la reprise.
5. Écris dans `docs/ARCHITECTURE.md` ce qui reste hors de cette étape : un redémarrage de l’hôte (le pool dm-thin purge les volumes au démarrage : `Recover` détecte la pause sans volume, 13.3, et la supprime), les clones d’une même pause (étape 14), et les états `pausing` et `resuming` dans l’API (étape 15). L’API dit encore `running` pour une sandbox en pause.

### Où regarder

- [`cmd/worker/main.go:108`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L108) : `Recover` au démarrage du worker : le chemin que la démo exerce
- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:11`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L11) : les sandboxes survivent au worker (`KillMode=process`)
- [`internal/packages/orchestrator/event_grpc.go:316`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L316) : `PAUSED` rangé avec `STARTING` dans `Live` : une VM suspendue n’est pas déclarée perdue
- [`internal/packages/sandboxmgr/audit.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/audit.go#L64) : `reconcileDisk` : la boucle qui ne doit pas supprimer la pause

Notions : États d’une sandbox en pause, Paire disque et mémoire, Marque de pause.

### La preuve

```bash
export FIRE2_TOKEN=${FIRE2_TOKEN:-$(cat .sandbox/token-local 2>/dev/null)}
go build -o /tmp/fire2-q13 ./cmd/fire2 && echo build=ok
f2 inv avant >/dev/null
id=$(f2 new '{"runtime":"node","image":"dev","ttl":900}')
b=$(base64 -w0 test/pause/motif.py)
f2 run "$id" "echo $b | base64 -d > /tmp/motif.py" >/dev/null
/tmp/fire2-q13 exec --detach --tag web "$id" -- python3 /tmp/motif.py >/dev/null
vu() { f2 run "$id" 'curl -s --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:8080/' | head -1; }
a=$(vu); echo "avant $a"
echo "== pause, redémarrage du worker, reprise"
f2h "set -- pause $id; $(cat test/pause/hote.sh)"
S=$(f2 api POST "/api/sandboxes/$id/exec" '{"command":["echo","vivant"]}' | sed -n 's/^http=//p')
[ "$S" = 400 ] && echo exec_refuse=oui || echo exec_refuse=non
f2h "set -- restart; $(cat test/pause/hote.sh)"
f2h "set -- observe $id; $(cat test/pause/hote.sh)" | grep -E 'gros_fichiers|volume' | sed 's/^/apres_redemarrage /'
f2h "set -- resume $id; $(cat test/pause/hote.sh)"
b2=$(vu); echo "apres $b2"
sleep 2
c=$(vu); echo "plus_tard $c"
m() { sed -n 's/.* motif=\([0-9a-f]\{64\}\)$/\1/p' <<<"$1"; }
n() { sed -n 's/^compteur=\([0-9]*\) .*/\1/p' <<<"$1"; }
echo "motif_identique=$([ -n "$(m "$a")" ] && [ "$(m "$a")" = "$(m "$c")" ] && echo oui || echo non)"
echo "compteur_continue=$([ -n "$(n "$a")" ] && [ "$(n "$b2")" -ge "$(n "$a")" ] && [ "$(n "$c")" -gt "$(n "$b2")" ] && echo oui || echo non)"
f2 clean
f2 inv apres | grep residu
```

Le motif lu après la reprise est identique à celui d’avant la pause, le compteur ne repart pas de zéro et continue, le worker a redémarré avec un nouveau PID, la sandbox était toujours là (fichier de pause et volume) après le redémarrage, l’exec pendant la pause est refusé, et `residu=0` à la fin.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le motif en mémoire est identique
- [ ] le compteur continue
- [ ] le worker a redémarré
- [ ] la pause a survécu au redémarrage et l’exec était refusé
- [ ] rien ne reste sur l’hôte

<details><summary>Trois indices</summary>

1. `cmd/worker/main.go:108` appelle `Recover` : suis ce qu’il fait d’un dossier sans shim avant et après ton changement.
2. La notion en jeu est la marque de pause : c’est elle qui sépare « pause complète » de « dossier à nettoyer ».
3. Si la démo échoue juste après le redémarrage, regarde d’abord `apres_redemarrage gros_fichiers` : 0 veut dire que la pause a été supprimée.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Quelle est la suite d’événements qui perdrait la sandbox au redémarrage du worker avant cette étape, et quel mécanisme précis de cette étape l’en empêche maintenant ?

- `Recover` cherchait un shim vivant par dossier et supprimait celui qui n’en avait pas : une pause n’a pas de shim.
- La marque écrite en dernier dit « complète » : `Recover` adopte le dossier au lieu de le supprimer, et `reconcileDisk` le laisse.
- Le slot, l’UID et le volume sont gardés, donc la reprise peut se faire dans un jail neuf après le redémarrage.

</details>

## Les mots de cette étape

- **Acteur par sandbox** : Chaque sandbox a une goroutine qui traite ses commandes une par une. Deux verbes (stop, remove, pause, resume) sur la même sandbox ne se mélangent donc pas (`Exec` n’est pas sérialisé par l’acteur), et un travail en cours n’est pas interrompu à mi-chemin : une suppression demandée pendant une pause attend la fin de la pause.
- **cgroup (groupe de contrôle)** : Mécanisme du noyau qui regroupe des processus pour les mesurer, les limiter et les tuer en bloc. fire2 pose `memory.max` à la mémoire de l’invité plus une marge : au-delà, le noyau tue des processus de la VM. Chaque VM a le sien : s’il est vide, plus rien de la VM ne tourne. ([source](https://docs.kernel.org/admin-guide/cgroup-v2.html))
- **Contre-épreuve** : Un test vert ne prouve rien tant que tu ne sais pas le faire échouer. La contre-épreuve neutralise le mécanisme que le test vérifie (ici avec `go test -overlay`, sans modifier le dépôt) et le test doit passer au rouge. S’il reste vert, il est vert pour une autre raison.
- **États d’une sandbox en pause** : Firecracker a un état `Paused` : le processus vit, les vCPU sont arrêtés. Une sandbox suspendue de fire2 est autre chose : plus de processus Firecracker ni de shim, seulement des fichiers et un volume sur l’hôte. L’API de fire2 dit encore `running` pour elle jusqu’à l’étape 15.
- **Horloge de l’invité** : L’invité a deux horloges : la murale, qui donne l’heure civile (`date +%s`), et la monotone, qui mesure une durée écoulée. Un snapshot garde l’état de l’invité à l’instant de la capture.
- **Jail jetable** : Chaque lancement de Firecracker se fait dans un jail construit à neuf. Un chargement raté termine le processus : on ne répare pas ce Firecracker, on le tue avec son cgroup et on repart d’un jail neuf, sans réessayer sur le même processus.
- **Lancement piloté par l’API** : Avec un fichier de configuration, Firecracker construit et démarre la VM avant de lire la moindre requête. Sans fichier, il attend ses ordres sur sa socket.
- **Les deux fichiers d’un snapshot Firecracker** : Un snapshot est un fichier d’état (vCPU, périphériques, petit) et un fichier de mémoire (la taille de la RAM de l’invité). Le disque n’en fait pas partie : c’est à fire2 de le garder cohérent avec la mémoire. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md))
- **Lien dur** : Un second nom pour le même fichier sur le disque, sans copie. Il ne marche qu’à l’intérieur d’un même système de fichiers : sinon, on copie. `linkKernel` fait déjà cela pour le noyau. Les deux noms partagent le même contenu : modifier l’un modifie l’autre.
- **Limite de taille de fichier (RLIMIT_FSIZE)** : Une limite par processus (`ulimit -f` dans bash, en blocs de 1024 octets). Depuis l’étape 4, fire2 la cale sur la RAM de chaque VM plus une marge (`FIRE2_JAILER_FSIZE_MIB`), car un fichier de mémoire fait la taille de la RAM de l’invité. ([source](https://man7.org/linux/man-pages/man2/getrlimit.2.html))
- **Marque de pause** : Un petit fichier qui dit « cette pause est complète ». Après un crash, il doit exister en entier ou pas du tout. Sans lui, un dossier avec un fichier de mémoire à moitié écrit est impossible à distinguer d’une pause entière.
- **mmap privé d’un fichier** : Le noyau présente un fichier comme de la mémoire : les lectures viennent du cache de pages, et une écriture crée une copie privée de la page pour le processus qui écrit. Le fichier ne change jamais. Au chargement, Firecracker projette ainsi le fichier de mémoire dans la RAM de l’invité : il doit rester identique tant que la VM tourne, le supprimer est permis, le réécrire ou le tronquer ne l’est pas. ([source](https://man7.org/linux/man-pages/man2/mmap.2.html))
- **Paire disque et mémoire** : La mémoire de l’invité contient le cache de pages du noyau : des écritures pas encore faites et des structures du système de fichiers à jour. `e2fsck` sur le volume d’une sandbox suspendue ne prouve rien, car il ne voit pas ce cache.
- **Réinitialisation du vsock** : Le vsock est le canal entre l’hôte et l’invité. Quand une VM est chargée depuis un snapshot, Firecracker envoie un événement de réinitialisation sur ce canal. La doc liée dit ce qu’il fait aux connexions déjà ouvertes et à celles qui écoutent dans l’invité. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756))
- **Transport virtio : MMIO ou PCI** : Façon dont les périphériques virtio (disque, vsock, carte réseau) se présentent à l’invité : en MMIO, comme des plages d’adresses que le noyau reçoit en argument ; en PCI, sur un bus comme sur un PC. Firecracker prend MMIO sauf lancé avec `--enable-pci`.
- **UID de la VM** : Numéro d’utilisateur Linux. Chaque VM de fire2 tourne sous le sien : c’est lui qui possède ses fichiers et décide lesquels elle peut ouvrir. fire2 en réserve un par sandbox pour toute sa vie, pause comprise.
- **XSAVE** : Extension des processeurs x86 qui sauvegarde l’état des registres étendus (vectoriels). Firecracker exige que KVM l’expose (`KVM_CAP_XSAVE` et `KVM_CAP_XCRS`) et refuse de démarrer sinon, sauf contournement de test (`docs/ARCHITECTURE.md:90`). Un snapshot ne se restaure pas non plus sur une machine qui ne l’a pas (lecture du code, non essayé ici). On la voit par `grep -c -w xsave /proc/cpuinfo`.
