<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 7. Sortir sur Internet

[Feuille de route](../ROADMAP.md#étape-7-sortir-sur-internet) · [avant : 6. Une carte réseau, tout refusé](06-carte.md) · [après : 8. Processus de fond et sortie par curseur](08-fond.md)

Aujourd’hui une sandbox n’a que `lo` (`docs/ARCHITECTURE.md:39`) : sans réseau, ni `git clone` ni `npm ci` n’ont de sens pour un agent. À l’étape 6 la VM reçoit une carte et une liste de refus, mais tout reste fermé. Cette étape ouvre la sortie sur demande seulement, sans perdre un seul des refus.

**À la fin** : fire2 laisse une sandbox créée avec `network: internet` joindre Internet (DNS, HTTPS, git), garde les autres fermées, freine ses rafales de connexions, et `fire2 doctor` dit par une ligne `FIX:` ce qui manque sur la machine (KVM, xsave, noyau, nft, ip, transfert).

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 7.8, un agent clone un dépôt public depuis une sandbox ouverte, une sandbox bruyante ne remplit plus la table de suivi des connexions de l’hôte et `fire2 doctor` explique les pannes d’hôte ; sans l’option 7.7, le débit n’est pas plafonné et un chemin à MTU réduite peut encore figer un gros téléchargement.

| Tâche | Durée |
|---|---|
| [7.1 Un fire2 doctor qui dit quoi faire](#71-un-fire2-doctor-qui-dit-quoi-faire) | 1 h 30 |
| [7.2 Le champ network, de l’API au worker](#72-le-champ-network-de-lapi-au-worker) | 1 h 45 |
| [7.3 Table NAT et transfert de l’hôte](#73-table-nat-et-transfert-de-lhôte) | 1 h 30 |
| [7.4 Ouvrir la sortie d’une sandbox internet](#74-ouvrir-la-sortie-dune-sandbox-internet) | 1 h 45 |
| [7.5 Cohabiter avec Docker et ufw](#75-cohabiter-avec-docker-et-ufw) | 1 h 30 |
| [7.6 Un DNS écrit par l’agent](#76-un-dns-écrit-par-lagent) | 1 h 45 |
| [7.7 MTU 1280 et plafond de débit](#77-mtu-1280-et-plafond-de-débit) | 2 h |
| [7.8 Plafonner les connexions d’une sandbox](#78-plafonner-les-connexions-dune-sandbox) | 1 h 15 |
| [7.9 Démo : git clone en sortie, rien ne sort en off](#79-démo--git-clone-en-sortie-rien-ne-sort-en-off) | 1 h 45 |

## 7.1 Un fire2 doctor qui dit quoi faire

*1 h 30 ; après 6.11*

`go run ./cmd/fire2 doctor` contrôle KVM, cgroup v2, le module `dm_thin_pool`, le noyau hôte, `xsave`, la présence de `nft` et `ip` et la création d’une table nft d’essai. Chaque échec est suivi d’une ligne `FIX:` qui dit quoi faire, et toutes les erreurs sortent d’un coup.

Aujourd’hui `cmd/` ne contient aucun binaire `fire2` (agent, api, devtoken, fire2-shim, firecracker-smoke, keepalive, mcp, worker), et les prérequis sont vérifiés à trois endroits qui ne se parlent pas : le rôle Ansible (`/dev/kvm`), `Validate` (jailer et plage d’UID) et le script du pool. Cette tâche crée le tableau de contrôles ; la tâche 7.5 y ajoute les siens.

**Avant de commencer, parie.** Sur ta machine de développement, lesquels des huit contrôles échoueront ou avertiront ? Écris ta réponse avant de lancer.

### Le travail

1. Écris d’abord les tests, qui sont rouges parce que le paquet n’existe pas : `TestDoctorAllGood`, `TestDoctorNoKVM`, `TestDoctorOneFixPerFailure`, `TestDoctorNoXsaveWarns`, `TestDoctorNftProbeFails` et `TestDoctorKernelTapPatch`, dans `internal/packages/doctor/doctor_test.go`. Ils donnent au contrôle un faux système de fichiers (`testing/fstest.MapFS`), un faux lanceur de commandes (pour `modinfo`), un faux `NetProbe` (tâche 6.10) et une fausse ouverture de `/dev/kvm`.
2. Crée `internal/packages/doctor` : un contrôle est un nom et une fonction qui lit un `fs.FS` (racine `/`), un lanceur de commandes et une fonction qui ouvre `/dev/kvm`, tous injectés, et rend `ok`, `FAIL` ou `WARN` avec un texte de correction.
3. Écris cinq contrôles de lecture, `kvm`, `cgroup2`, `dm_thin_pool`, `kernel` et `xsave`, chacun avec sa règle.
   - `kvm` : `/dev/kvm` doit s’ouvrir en lecture et écriture. La fonction injectée appelle `os.OpenFile` en `O_RDWR`, comme Firecracker, car un `fstest.MapFS` ne sait pas représenter un périphérique.
   - `cgroup2` : `/sys/fs/cgroup/cgroup.controllers` doit exister (cgroup v2, que le jailer demande). `dm_thin_pool` : le module est chargé (`/sys/module/dm_thin_pool`) ou disponible (`modinfo dm_thin_pool`).
   - `kernel`, table : le noyau hôte devrait être 5.10, 6.1 ou 6.18, la table de Firecracker. Un autre noyau donne un `WARN`, jamais un refus, et la table ne pose aucun seuil sur 6.7.
   - `kernel`, faille : un noyau amont sans suffixe de distribution (`X.Y.Z` dans `proc/sys/kernel/osrelease`) plus ancien que le premier noyau corrigé de sa branche est un `FAIL`. La faille touche le chemin virtio-net/TAP (CVE-2026-99999).
   - Premiers noyaux corrigés : 5.10.272, 5.15.223, 6.1.190, 6.6.159, 6.12.113, 6.18.57 et 7.2.11, d’après l’enregistrement CVE du noyau lu dans `recherche/32-firecracker-securite-prod.md` §5.
   - Pourquoi un `FAIL` : le jailer et seccomp ne protègent pas de cette faille, et le doctor ne sait pas quelles sandboxes auront `internet` : l’hôte est exposé dès le premier TAP (étape 6). Avec `--pre-install` (tâche 11.4), le `FAIL` reste : l’installation marcherait, mais l’hôte serait exposé.
   - Noyau de distribution (suffixe après un tiret) : `WARN` qui renvoie à la table de ta distribution, car sa numérotation diffère de l’amont. La ligne « noyau à jour » de 17.13 se vérifie alors à la main. `TestDoctorKernelTapPatch` couvre 6.1.189 (échec), 6.1.190 (passe) et un noyau de distribution (`WARN`).
   - `xsave` : cherche le drapeau `xsave` dans la ligne `flags` de `proc/cpuinfo`. S’il manque, c’est un `WARN`.
4. Écris les contrôles `nft`, `ip` et `nft_table` en appelant le `NetProbe` de la tâche 6.10, sans réécrire de sonde.
   - Le `NetProbe` vérifie que les outils sont présents et tente de créer sa seule table d’essai. Traduis chaque réponse en `ok` ou `FAIL`.
   - Le doctor n’ajoute que les textes `FIX:`. `nft` ou `ip` absent : le texte nomme le paquet à installer.
   - `nft_table` refusée : le texte dit de lancer le doctor en root ou de charger le module `nf_tables`.
   - `nft` manquant : `nft_table` échoue aussi, sans second message d’erreur.
5. Crée `cmd/fire2/main.go` avec une seule sous-commande, `doctor`. Une ligne par contrôle (`ok`, `FAIL` ou `WARN`, des espaces, puis le nom : jamais de tabulation, le test `go test` imprime déjà des lignes `FAIL` suivies d’une tabulation), puis sous chaque `FAIL` ou `WARN` une ligne qui commence par `FIX:`. Tous les contrôles tournent, pas seulement jusqu’au premier échec. Code de sortie 1 s’il y a un `FAIL`.
6. Écris les textes de `FIX:` de chaque contrôle, en particulier ceux de KVM et de `xsave`.
   - KVM absent, deux cas : une machine virtuelle sans virtualisation imbriquée, et un serveur dont VT-x ou AMD-V est coupé dans le firmware.
   - Ne nomme aucun fournisseur : non vérifié ici que chacun écrit ses réglages comme tu les décrirais.
   - `xsave` absent : Firecracker 1.19 refuse de démarrer toute VM sans `xsave`, sauf derrière le script de lancement hors dépôt (créé en 1.8) que décrit `docs/ARCHITECTURE.md:90`. `fire2 install` ne pose pas ce script.
   - Sans `xsave`, restaurer un snapshot échouerait d’après le code du noyau (`KVM_SET_XCRS`). C’est une lecture du code, pas un essai. Les tâches sans snapshot marchent.

### Où regarder

- [`internal/packages/sandboxmgr/jailer.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114) : `Validate` : ce que le worker vérifie déjà (jailer, cgroup v2, plage d’UID)
- [`cmd/worker/main.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L77) : le worker refuse de démarrer quand `Validate` échoue
- [`ansible/roles/fire2_worker/tasks/main.yml:8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/main.yml#L8) : le contrôle de `/dev/kvm` fait par l’installation
- [`internal/packages/shim/jail.go:60`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L60) : `--cgroup-version 2` passé au jailer
- [`docs/kernel-policy.md:24`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L24) : la table des noyaux hôtes que Firecracker valide
- [`docs/ARCHITECTURE.md:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : où la documentation parle du script de lancement qui contourne l’absence de `xsave`

Notions : fire2 doctor, Dépendance injectée.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run 'TestDoctorAllGood$|TestDoctorNoKVM$|TestDoctorOneFixPerFailure$|TestDoctorNoXsaveWarns$|TestDoctorNftProbeFails$|TestDoctorKernelTapPatch$' ./internal/packages/doctor/ 2>&1 | grep -E '^(--- |FAIL|ok)'
echo "== cette machine"
sortie=$(go run ./cmd/fire2 doctor 2>&1); echo "$sortie"
echo "controles=$(grep -cE '^(ok|FAIL|WARN)[ \t]' <<<"$sortie")"
n=$(grep -cE '^(FAIL|WARN)' <<<"$sortie"); f=$(grep -c '^FIX:' <<<"$sortie")
r=non; [ "$n" = "$f" ] && r=oui
echo "une_fix_par_echec=$r avertissements_ou_echecs=$n"
```

Les six tests passent. Le doctor imprime une ligne par contrôle, dont `kvm`, `xsave` et `nft_table`, et exactement une ligne `FIX:` sous chaque `FAIL` ou `WARN`. Un `FAIL` sur `nft_table` est normal si tu ne lances pas le doctor en root.

- [ ] les six tests du doctor passent (aucun n’est sauté)
- [ ] aucun test en échec ni sauté
- [ ] le doctor dit ce qu’il pense de KVM, de xsave et de la table nft d’essai
- [ ] le doctor imprime au moins huit contrôles
- [ ] une ligne FIX: par échec ou avertissement

<details><summary>Trois indices</summary>

1. Où regarder : `Validate` dans `internal/packages/sandboxmgr/jailer.go` lit déjà `cgroup.controllers`, et `testing/fstest` fournit un faux `/sys` sans root.
2. La notion : un contrôle qui reçoit son système de fichiers et son lanceur de commandes se teste partout, sans KVM.
3. Une question qui débloque : que doit afficher le programme quand deux contrôles échouent en même temps, et que fait `nft_table` quand `nft` n’existe pas ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `xsave` et la table des noyaux sont-ils des `WARN`, alors que cgroup v2 et un noyau amont sans le correctif TAP sont des `FAIL` ?

- Firecracker écrit que les autres noyaux « might work » sans les valider : hors de la table, c’est un risque, pas une panne.
- Le jailer est lancé avec `--cgroup-version 2` : sans cgroup v2, aucune VM ne démarre.
- Sans `xsave`, la machine de l’auteur marche avec le script de lancement de 1.8, et les snapshots ne sont pas encore là : c’est une limite à connaître, pas un refus.
- Un doctor qui refuse trop fait écarter des machines qui marchent très bien.

</details>

## 7.2 Le champ network, de l’API au worker

*1 h 45 ; après 6.11*

`POST /api/sandboxes` accepte `"network":"off"` ou `"internet"`, met `off` quand le champ manque, répond 400 pour toute autre valeur, et la valeur arrive jusqu’au worker. La valeur `internet` n’ouvre encore rien.

`createSandboxRequest` n’a aucun champ de réseau, ni la table `sandboxes`, ni `CreateSandboxRequest` du proto, ni `CreateSandboxInput` du worker. Sans ce champ, le worker ne peut pas savoir quelle sandbox ouvrir, et l’ouverture est une demande de l’utilisateur, pas un réglage de la machine.

### Le travail

1. Écris les tests d’abord, rouges. Dans `internal/app/create_sandbox_integration_test.go` (tag `integration`), sur le modèle de `TestCreateSandbox_LargerThanASlot_400` : `TestCreateSandbox_NetworkDefaultsToOff` et `TestCreateSandbox_NetworkInvalid_400` (aucune ligne ni job créé). Dans `internal/packages/worker/grpc_client_test.go` : `TestGRPCRefusesAnUnknownNetwork` et `TestGRPCPassesTheNetworkToTheService`.
2. Suis le chemin de `mem_size_mib` d’un bout à l’autre (`grep -rn MemSizeMib internal cmd`) : une migration `<prochain numéro>_sandbox_network.sql` (colonne `network TEXT NOT NULL DEFAULT 'off'` avec un `CHECK` sur les deux valeurs), `sandbox.Sandbox` avec son étiquette JSON `network`, et les requêtes de `repository_postgres.go`.
3. Dans `http.go` : le champ `Network` de `createSandboxRequest`, la valeur vide devient `off`, toute autre valeur que les deux est un 400 avant tout accès à la base.
4. Dans `worker.proto`, un champ `network` au prochain numéro libre, puis `make proto`. Relis-le dans `create_sandbox_worker.go` (le job relit la ligne en base, ses arguments ne portent que l’id), puis `worker/grpc_client.go`, `CreateSandboxInput`, `WorkerService.CreateSandbox` et `sandboxmgr.CreateInput`.
5. Le worker refuse aussi une valeur inconnue, avec `InvalidArgument`, comme il le fait pour `CheckSandboxSize` : une valeur vide devient `off` et une valeur inconnue est refusée : aucune des deux n’ouvre. Ajoute le champ à l’outil MCP `create_sandbox` (`createInput` dans `cmd/mcp/tools.go`, `createRequest` dans `cmd/mcp/client.go`).

### Où regarder

- [`internal/packages/orchestrator/http.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62) : `createSandboxRequest`, la forme du corps de la requête
- [`internal/packages/orchestrator/http.go:117`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L117) : la vérification de taille qui répond 400 avant la base
- [`internal/db/migrations/007_sandbox_vm_resources.sql:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/007_sandbox_vm_resources.sql#L1) : la migration qui a ajouté `mem_size_mib`, à imiter
- [`internal/packages/worker/grpc_client.go:49`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L49) : le worker refuse une taille trop grosse avec `InvalidArgument`
- [`internal/packages/orchestrator/create_sandbox_worker.go:275`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L275) : l’appel gRPC `CreateSandbox` qui copie les champs de la ligne
- [`cmd/mcp/tools.go:16`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L16) : les paramètres de l’outil `create_sandbox`
- [`internal/app/create_sandbox_integration_test.go:157`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/create_sandbox_integration_test.go#L157) : le test de refus 400 à copier

Notions : network off ou internet.

### La preuve

```bash
A=$(f2 new)
B=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
echo "== lecture par l'API"
echo "defaut=$(f2 api GET /api/sandboxes/$A | grep -o '"network":"[a-z]*"')"
echo "internet=$(f2 api GET /api/sandboxes/$B | grep -o '"network":"[a-z]*"')"
echo "inconnue=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":60,"network":"lan"}' | tail -1)"
echo "== tests"
go test -tags integration -count=1 -v -run 'TestCreateSandbox_NetworkDefaultsToOff$|TestCreateSandbox_NetworkInvalid_400$|TestGRPCRefusesAnUnknownNetwork$|TestGRPCPassesTheNetworkToTheService$' ./internal/app/ ./internal/packages/worker/ 2>&1 | grep -E '^(--- |FAIL)'
f2 clean
```

Une sandbox créée sans champ rend `"network":"off"`, une autre rend `"network":"internet"`, une valeur inconnue rend `http=400`, et les quatre tests passent.

- Un orchestrateur et un worker d’essai tournent avec le code de la tâche, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait. Docker est lancé pour les tests d’intégration (ils démarrent un Postgres).
- Applique la migration à la base d’essai avec `make sandbox-migrate`, puis relance l’API d’essai avec `bash ~/fire2-api-essai.sh` (1.7) : sans la colonne, `f2 new` rend une création refusée.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] sans champ, l’API rend `off`
- [ ] avec `internet`, l’API rend `internet`
- [ ] une valeur inconnue est refusée en 400
- [ ] les quatre tests passent (aucun n’est sauté)
- [ ] aucun test en échec

<details><summary>Trois indices</summary>

1. Où regarder : `grep -rn MemSizeMib internal cmd` liste chaque fichier par où `network` doit passer.
2. La notion : le job de création relit la ligne en base (`CreateSandboxArgs` ne porte que l’id), donc la colonne et la requête gRPC suffisent.
3. Une question qui débloque : que doit faire le worker d’une valeur vide venue d’un orchestrateur plus ancien ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le worker refuse-t-il une valeur inconnue alors que l’API l’a déjà refusée ?

- L’orchestrateur et le worker peuvent tourner dans deux versions différentes pendant une mise à jour (l’étape 3 déploie les workers d’abord).
- Le worker lit un message gRPC qu’un autre client pourrait aussi envoyer : il est la dernière barrière.
- Une valeur vide ou inconnue doit retomber sur `off`, jamais sur `internet` : l’erreur par défaut est la fermeture.

</details>

## 7.3 Table NAT et transfert de l’hôte

*1 h 30 ; après 7.2*

Une seule table nft de l’hôte porte le NAT de toutes les VM, `ip_forward` vaut 1 et tient, la table reste en place quand le worker redémarre. Aucune sandbox ne sort encore : le netns reste fermé jusqu’à la tâche 7.4.

Sans table de NAT ni transfert, même une VM dont le netns serait ouvert ne joindrait rien : `docs/ARCHITECTURE.md:39` ne décrit aucune sortie. Charger la table au démarrage du worker, et non par VM, évite qu’un crash en laisse une règle par sandbox.

### Le travail

1. Écris d’abord deux tests rouges et purs : `TestHostRulesetHasOneMasquerade` dans `sandboxmgr`, `TestHostGuardAllowsReplies` dans le paquet `vmnet` de l’étape 6.
   - `TestHostRulesetHasOneMasquerade`, dans `internal/packages/sandboxmgr/hostnet_test.go` : le texte nft de la table `fire2_nat` contient une seule règle `masquerade`, ne cite aucun identifiant de VM, et `forward` est en `policy accept`.
   - `TestHostGuardAllowsReplies` appelle `HostRules("eth0")` : le nom de l’interface de sortie est un argument.
   - `fire2_guard` accepte `ct state established,related` vers un veth, accepte veth vers l’interface de sortie, et jette toujours veth vers veth.
2. Écris `internal/packages/sandboxmgr/hostnet.go` et sa fonction `EnsureHostNet()`, appelée au démarrage du worker, avant toute création.
   - Ordre de `EnsureHostNet()` : `ip_forward`, interface de sortie, table `fire2_nat`, puis `vmnet.EnsureHost(iface)`.
   - `ip_forward` : écris `1` dans `/proc/sys/net/ipv4/ip_forward` et relis-le. Le worker refuse de démarrer si la valeur ne tient pas, comme `Validate`.
   - Table `ip fire2_nat` : une chaîne `postrouting` de type `nat` avec un `masquerade` de la plage des veth de l’étape 6 vers l’interface de sortie, et une chaîne `forward` en `policy accept`. Parle à nft par la commande `nft`, comme l’ADR de l’étape 6 (6.2).
   - Interface de sortie : `defaultRouteIface()` la lit sur la route par défaut (`ip -j route show default`, champ `dev`). Le worker refuse de démarrer sans route par défaut (non vérifié ici : un hôte à plusieurs sorties).
   - Limite : l’interface n’est lue qu’une fois. Un changement de route par défaut en marche (bascule d’un bond, exit node Tailscale, DHCP) coupe la sortie des sandboxes `internet` jusqu’au redémarrage du worker. Écris cette limite dans l’ADR de l’étape 6.
   - `Create` : l’appel `vmnet.EnsureHost()` de la relecture de 6.7 (table `fire2_guard` absente) devient `sandboxmgr.EnsureHostNet()`, pour les deux tables. Si `nft list table ip fire2_nat` échoue, `Create` rappelle aussi `EnsureHostNet()`. Si la table manque encore, il refuse la création d’une VM `internet`.
   - Test : ajoute ce cas à `TestJailerNetGuard`, avec sa propre ligne `net table_nat_supprimee vm_suivante=<creee ou refusee>`. La ligne `net table_supprimee` de 6.7 ne change pas.
3. Charge la table en un seul fichier atomique (`nft -f`) : la table, sa suppression, puis sa recréation. Aucun paquet ne passe entre les deux et le chargement se rejoue sans erreur à chaque redémarrage du worker. Non vérifié ici : exécute `nft -c -f` sur le fichier avant de le charger.
4. Donne un argument à `HostRules(outIface string)` et à `EnsureHost(outIface string)`, puis branche `EnsureHostNet()` dans `cmd/worker/main.go`.
   - `main.go:77` : remplace l’appel `vmnet.EnsureHost()` posé en 6.7, juste après `Validate`, par `sandboxmgr.EnsureHostNet()`.
   - Tests de 6.4 et 6.5 à mettre à jour : `TestRulesRender`, `TestGuardApplied` et `TestProbesGap` (sa phase « hôte seule » appelle `EnsureHost(iface)` avec l’interface de sortie ou celle d’un faux hôte). Le helper `TestJailerHelperWorker` de 6.10 appelle aussi `vmnet.EnsureHost()` : remplace cet appel par `sandboxmgr.EnsureHostNet()`, avant `ValidateNet`.
   - Ordre dans `HostRules` : le refus veth vers veth (`vm-vm`) reste en tête. Viennent ensuite `iifname veth-f2-* ct status dnat drop` (`vm-dnat`), l’accept de `ct state established,related` vers un veth, l’accept de veth vers l’interface de sortie, puis deux `drop` finals.
   - `vm-dnat` : un paquet de VM que Docker a DNATé vers un port publié, par exemple 5432 sur l’adresse publique de l’hôte, traverse `forward` vers `docker0`. `vm-hote` ne le voit pas.
   - Les deux `drop` finals gardent les noms `vm-sortie` (tout ce qui vient d’un veth) et `vm-vers-vm` (tout ce qui va vers un veth). Sans eux, la `policy accept` laisse passer toute autre destination.
   - Tests : `TestRulesRender` attend toujours `vm-sortie`, `vm-vers-vm`, `vm-hote` et `vm-vm` ; ajoute-lui `vm-dnat` et les deux `accept`. Lance `go test` avec `sudo` (le `gt` de 6.3) : `TestRulesRender` et `TestGuardApplied` demandent root et sont sautés sans.
   - `TestHostGuardAllowsReplies` : ajoute deux cas, veth vers `docker0` jeté, et paquet DNATé venu d’un veth jeté.
   - Limite : un `accept` ne termine que `fire2_guard`. Une chaîne étrangère peut encore jeter (7.5).
   - ADR de l’étape 6 : la section `## Hors de cette étape` dit que l’étape 7 remplace `vm-sortie` et `vm-vers-vm`. Réécris-la en constat : elles restent, derrière les accepts.

### Où regarder

- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le netns de la VM avant l’étape 6 : l’ADR de l’étape 6 dit ce qu’il est devenu
- [`cmd/worker/main.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L77) : le démarrage du worker : l’endroit où refuser si `ip_forward` ne tient pas
- [`internal/packages/sandboxmgr/jailer.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114) : `Validate`, le modèle d’un refus de démarrer
- [`docs/ARCHITECTURE.md:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) : la ligne qui dit « network (only lo) » : elle n’est plus vraie

Notions : NAT (traduction d’adresses), nftables (`nft`), Transfert (forward), Espace réseau (netns).

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run '^(TestHostRulesetHasOneMasquerade|TestHostGuardAllowsReplies)$' ./internal/packages/sandboxmgr ./internal/packages/vmnet 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== hôte"
echo "masquerade_regles=$(f2h 'nft -j list table ip fire2_nat' | jq '[.nftables[].rule?.expr[]? | select(has("masquerade"))] | length')"
echo "ip_forward=$(f2h 'cat /proc/sys/net/ipv4/ip_forward')"
```

Les deux tests passent, l’hôte a une seule règle masquerade et `ip_forward` vaut 1. Les VM ne sortent pas encore : c’est la tâche 7.4.

Un orchestrateur et un worker d’essai tournent avec le code de la tâche, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait. Les tests de la preuve ne demandent pas root, ceux du pas 4 en demandent.

- [ ] les deux tests de l’hôte passent (aucun n’est sauté)
- [ ] aucun test en échec
- [ ] une seule règle masquerade sur l’hôte
- [ ] le transfert est actif

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/30-firecracker-reseau.md` section 5 (ordre de nettoyage, table statique à garder) et `man nft`.
2. La notion : le masquerade réécrit l’adresse source vers celle de l’interface de sortie et mémorise la connexion (conntrack) pour renvoyer la réponse.
3. Une question qui débloque : que voient les VM vivantes si le worker redémarre et recharge la table en deux temps, supprimer puis créer ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi charger la table de NAT au démarrage du worker, en un seul fichier atomique, plutôt qu’une règle par VM ?

- Une règle par VM doit être retirée au nettoyage : un crash du worker la laisse en place (E2B a dû écrire un nettoyage au démarrage pour cela).
- La plage des veth est connue d’avance : une règle la couvre, quel que soit le nombre de VM.
- Supprimer puis recréer la table en deux commandes coupe les VM vivantes entre les deux ; un fichier chargé par `nft -f` s’applique d’un bloc.

</details>

## 7.4 Ouvrir la sortie d’une sandbox internet

*1 h 45 ; après 7.3*

Une sandbox `internet` joint un site public en HTTPS (par adresse : le DNS vient en 7.6), une sandbox `off` n’y arrive pas. Les règles qui l’ouvrent vivent dans son netns et disparaissent avec lui.

Après 7.3, la table de l’hôte est prête mais le netns d’une VM `internet` jette encore tout vers `vpeer`, avec `vm-defaut`. Sans le masquerade du netns, la source reste `172.30.0.2`, la même pour toutes les VM, et l’hôte ne sait pas à quelle VM rendre la réponse.

**Avant de commencer, parie.** Avec deux sandboxes `internet` vivantes, combien de lignes `masquerade` verras-tu dans `nft list ruleset` sur l’hôte : 1, 2 ou 3 ?

### Le travail

1. Écris d’abord le test rouge `TestVMRulesInternetOpensOnlyVpeer` (dans le paquet `vmnet` de l’étape 6, avec la signature `Rules(plan, mode)` du pas suivant) : pour `internet`, `forward` de `fire2_vm` commence par l’accept des réponses (`vm-reponses`), garde les refus de l’étape 6 dans leur ordre, puis n’accepte que `tap0` vers `vpeer` (`vm-internet`) avant `vm-defaut` ; pour `off`, le texte est celui de l’étape 6.
2. Donne un mode à la chaîne de pose : le type `vmnet.Mode` (`ModeOff`, `ModeInternet`) devient un paramètre de plusieurs fonctions de l’étape 6.
   - Signatures : `Rules(plan, mode)`, `Guard(plan, mode)` et `Setup(plan, uid, mode)` (6.4, 6.5), ainsi que la variable `rulesText` et le champ `netSetup` de 6.7, de type `func(vmnet.Plan, int, vmnet.Mode) error`.
   - `Create` (`sandboxmgr/vm.go`) : l’appel `netSetup(plan, uid)` posé en 6.7 juste après `UIDs.Acquire` (`vm.go:318`) passe `ModeInternet` quand `CreateInput.Network` (7.2) vaut `internet`, sinon `ModeOff`.
   - Tests de l’étape 6 à mettre à jour avec `ModeOff` : `TestRulesRender`, `TestSetupGuardFails`, `TestGuardApplied` et `TestSetupLatency`.
3. Dans `Rules(plan, mode)`, pour `ModeInternet`, ajoute deux règles à `forward` et une chaîne `postrouting`.
   - En tête, avant tous les refus : `ct state established,related accept` (`vm-reponses`), sans `iifname` ni `oifname`. Le mode filtré de 19.4 pose la même règle.
   - Pourquoi en tête : une réponse a pour destination `172.30.0.2`, comprise dans `172.16.0.0/12` de `deny4` (6.4). Placée après `vm-interne`, elle serait jetée et rien ne marcherait.
   - Entre `vm-interne` et `vm-defaut` : `iifname tap0 oifname vpeer accept` (`vm-internet`). La liste des destinations interdites reste avant l’accept de sortie.
   - Chaîne `postrouting` de type `nat` avec `oifname vpeer masquerade`. Sans elle, la source reste `172.30.0.2`, la même pour toutes les VM (6.1), et l’hôte ne sait pas à quelle VM rendre la réponse.
   - `ip_forward` est déjà à 1 dans le netns de toute VM (6.3) : `off` et `internet` ne diffèrent que par ces règles. Valide le texte avec `nft -c -f`.
4. Ajoute la série N5 à la section réseau de `docs/state-divergence.md`, après avoir écrit son test rouge `TestJailerNetN5SlotReuse` (tag `jailer_e2e`).
   - Série N5 : une VM `internet` supprimée, puis une VM `off` créée au même slot, n’a ni accept ni NAT.
   - Même test, suivi des connexions : une VM `internet` qui garde 20 connexions ouvertes puis est supprimée ne laisse aucune entrée conntrack de l’hôte pour l’adresse de son `vpeer` (`conntrack -L -s <adresse>` rend 0).
   - Pourquoi : le slot est réutilisé tout de suite et une VM tuée n’envoie aucun FIN. Ses entrées `ESTABLISHED` restent jusqu’au délai de conntrack (5 jours par défaut, valeur des docs du noyau, non relue ici) et figent les connexions de la VM suivante.
   - Correction : supprime ces entrées (`conntrack -D -s <adresse>`, ou ctnetlink) dans `Delete(slot)` de 6.2 et dans le balayage des orphelins de 6.9.
   - Outil : le test appelle `conntrack -L`. Ajoute `conntrack` aux paquets d’`ansible/roles/fire2_worker/tasks` (comme `nftables` en 6.4) et au `NetProbe` du doctor, avec son `FIX:`.

### Où regarder

- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le netns de la VM avant l’étape 6 : l’ADR de l’étape 6 dit ce qu’il est devenu
- [`docs/ARCHITECTURE.md:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) : la ligne qui dit « network (only lo) » : elle n’est plus vraie

Notions : NAT (traduction d’adresses), Espace réseau (netns), nftables (`nft`).

### La preuve

```bash
O=$(f2 new)
I=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
essai() { f2 run "$1" 'curl -sk -m 6 -o /dev/null https://1.1.1.1 && echo ouvert || echo ferme' | head -1; }
echo "== sortie HTTPS par adresse"
echo "internet=$(essai $I)"
echo "off=$(essai $O)"
echo "== hôte"
echo "masquerade_regles=$(f2h 'nft -j list table ip fire2_nat' | jq '[.nftables[].rule?.expr[]? | select(has("masquerade"))] | length')"
f2 clean
echo "== réemploi d'un slot"
f2 e2e '^TestJailerNetN5SlotReuse$' | grep -E '^(---|ok|FAIL|panic|SKIP|f2)'
```

La sandbox `internet` ouvre une connexion HTTPS vers une adresse publique et reçoit une réponse, la sandbox `off` n’y arrive pas, et l’hôte a une seule règle masquerade pour les deux VM.

- Un orchestrateur et un worker d’essai tournent avec le code des tâches 7.3 et 7.4, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait. L’image de la sandbox a `curl` (étape 4). La preuve utilise une adresse, pas un nom : le DNS arrive en 7.6.
- Si Docker tourne sur cette machine (la pile de 1.7), applique d’abord le `FIX:` de 7.5 : `"ip-forward-no-drop": true` dans `daemon.json` (Engine 28 ou plus, non vérifié), puis `iptables -P FORWARD ACCEPT`. Avec un Docker plus ancien, saute `daemon.json` (il refuserait de démarrer) : refais `iptables -P FORWARD ACCEPT` après chaque redémarrage de Docker.
- Vérifie : `iptables -S FORWARD | head -1` répond `-P FORWARD ACCEPT`. Sinon `internet=ferme` et rien dans tes règles n’est en cause.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (6.7), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la sandbox internet atteint l’adresse en HTTPS
- [ ] le réemploi d’un slot ne laisse ni règle ni entrée conntrack
- [ ] la sandbox off n’atteint rien
- [ ] une seule règle masquerade sur l’hôte pour deux VM

<details><summary>Trois indices</summary>

1. Où regarder : `man nft` (verdicts : `accept` ne termine que sa chaîne) et `recherche/30-firecracker-reseau.md` section 5.
2. La notion : le masquerade du netns donne à chaque VM une source distincte vue de l’hôte, qui réécrit ensuite à son tour.
3. Une question qui débloque : que doit voir une VM `off` créée au slot d’une VM `internet` supprimée ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une seule règle de masquerade pour toutes les VM, plutôt qu’une ou deux règles par VM ?

- Une règle par VM doit être retirée au nettoyage : un crash du worker la laisse en place (E2B a dû écrire un nettoyage au démarrage pour cela).
- La plage des veth est connue d’avance : une règle la couvre, quel que soit le nombre de VM.
- Le choix `off` ou `internet` vit dans le netns de la VM, qui disparaît avec elle, donc l’hôte n’a rien à défaire.

</details>

## 7.5 Cohabiter avec Docker et ufw

*1 h 30 ; après 7.1, 7.4*

Quand une chaîne `forward` étrangère jette les paquets, `fire2 doctor` le dit avec le réglage exact de l’outil responsable (Docker, ufw), la sortie d’une sandbox `internet` est coupée tant que cette chaîne existe, et `ip_forward` à 0 est signalé. La preuve coupe le transfert de la machine entière : elle ne tourne que sur un worker d’essai dédié.

Dans nftables, `accept` ne termine que la chaîne où il est écrit, alors que `drop` est définitif : les règles de fire2 ne peuvent pas lever le `FORWARD DROP` de Docker ou d’ufw. Sur un hôte où l’un des deux tourne, `internet` échouerait sans aucune erreur visible.

**Avant de commencer, parie.** Tu ajoutes sur l’hôte une chaîne `forward` en `policy drop` dans une table à part. Une sandbox `internet` qui tourne déjà garde-t-elle sa sortie ?

### Le travail

1. Écris d’abord les tests rouges, avec un faux lanceur qui rend du JSON de `nft -j list ruleset` et un `fstest.MapFS` : `TestDoctorForwardDropChainFails` (une chaîne `forward` en `policy drop` hors des tables de fire2), `TestDoctorForwardOwnChainPasses` (les nôtres ne comptent pas), `TestDoctorForwardUfwFile` (`DEFAULT_FORWARD_POLICY="DROP"` dans `/etc/default/ufw`), `TestDoctorIPForwardZeroFails` et `TestDoctorInputDropChainWarns` (une chaîne `input` étrangère en `policy drop`, ou `DEFAULT_INPUT_POLICY="DROP"` dans `/etc/default/ufw`).
2. Écris le contrôle `forward`, puis un contrôle `input` du même genre.
   - `forward` : cherche les chaînes de base au crochet `forward` en `policy drop` dans le JSON de `nft -j list ruleset`. Lis ensuite la première ligne de `iptables -S FORWARD` et de `iptables-legacy -S FORWARD`, quand ces binaires existent.
   - Double contrôle : les règles d’`iptables-legacy` n’apparaissent pas dans `nft list ruleset`, d’où la lecture des deux commandes `iptables`.
   - Tables de fire2 : reconnais-les par leur nom exact (`fire2_nat`, `fire2_guard`), pas par le préfixe `fire2_`.
   - `input` : même recherche sur les chaînes de base au crochet `input` en `policy drop`, et `/etc/default/ufw` comme pour `forward`, pas `ufw status`. C’est un `WARN`, jamais un `FAIL` : il ne gêne que le résolveur filtré de l’étape 19, qui reçoit les requêtes des VM en `input`.
   - `FIX:` d’`input` pour ufw : `sudo ufw allow in on veth-f2+ to any port 53` (non vérifié ici : le joker `+` d’ufw pour une interface).
3. Nomme l’outil responsable d’après ce que tu trouves, et écris le `FIX:` qui lui correspond.
   - Docker : une table dont le nom contient `docker`, ou une chaîne `DOCKER-USER` dans `iptables -S FORWARD`. Le moteur iptables de Docker passe par `iptables-nft`, sans `docker` dans le nom de table.
   - `FIX:` Docker, première voie : `"ip-forward-no-drop": true` dans `daemon.json`, selon la doc Docker du filtrage de paquets.
   - Version de cette option : relis dans la doc depuis quelle version elle existe (non vérifié ici : le blog de Docker la rattache à l’Engine 28). Un `docker.io` plus ancien peut refuser l’option inconnue au démarrage : le `FIX:` doit le dire.
   - `FIX:` Docker, seconde voie : `iptables -P FORWARD ACCEPT`, ou le redémarrage de la machine, car redémarrer `dockerd` ne remet pas la politique à `ACCEPT`.
   - ufw : `DEFAULT_FORWARD_POLICY="DROP"` dans `/etc/default/ufw`, lu seulement si `ENABLED=yes` dans `/etc/ufw/ufw.conf` : ufw installé mais inactif porte `DROP` par défaut, sans effet. Ajoute ces deux fichiers au `fstest.MapFS` de `TestDoctorForwardUfwFile` et du test d’`input`.
   - Docker et ufw trouvés tous deux : le `FIX:` nomme Docker d’abord. Le `FIX:` d’ufw passe la politique à `ACCEPT`, ce qui ouvre le transfert pour toute la machine (non vérifié ici : s’il existe une règle `ufw route` plus étroite).
   - Autre outil : écris la table et la chaîne en clair.
4. Écris le contrôle `ip_forward` : lit `/proc/sys/net/ipv4/ip_forward`, `FAIL` s’il vaut 0, avec `sudo sysctl -w net.ipv4.ip_forward=1` en `FIX:`. Le worker le met à 1 au démarrage (7.3) : ce contrôle échoue donc avant le premier démarrage, ce que le `FIX:` dit. Avec `--pre-install` (tâche 11.4), `forward` et `ip_forward` passent en `WARN`, alors que le `FAIL` du noyau de 7.1 reste un `FAIL`.
5. Ajoute la série N6 à la section réseau de `docs/state-divergence.md` : une chaîne étrangère en `drop` apparaît après le démarrage du worker (Docker qui démarre), la sortie est coupée, `fire2 doctor` la nomme, puis elle part et la sortie revient. La preuve ci-dessous rejoue ce scénario avec une fausse chaîne, puis coupe `ip_forward` une seconde.
6. Avant de lancer la preuve, sache ce qu’elle fait à la machine : elle coupe le transfert de la machine entière, pas seulement celui de fire2.
   - Ce qu’elle fait : poser une chaîne `forward` en `drop` et mettre `ip_forward` à 0 une seconde.
   - Elle refuse de tourner si Docker a des conteneurs hors de la pile de 1.7, ou si la machine annonce un exit node (non vérifié ici : le champ `Self.ExitNodeOption` de `tailscale status --json`).
   - Retrait : la fausse table se retire seule après 90 secondes et `ip_forward` reprend la valeur qu’il avait.

### Où regarder

- [`cmd/worker/main.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L77) : le démarrage du worker, où le même contrôle peut refuser
- [`internal/packages/tailscale/tailscale.go:20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/tailscale/tailscale.go#L20) : un exemple d’appel d’un outil de la machine par `exec.Command`
- [`docs/ARCHITECTURE.md:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) : la description du réseau à mettre à jour

Notions : Transfert (forward), nftables (`nft`).

### La preuve

```bash
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -o /tmp/fire2 ./cmd/fire2 && { [ "$FIRE2_HOTE" = local ] || scp -q /tmp/fire2 "$FIRE2_HOTE:/tmp/fire2"; }
pile=$PWD
garde=$(f2h "echo docker=\$(docker ps --format '{{.Label \"com.docker.compose.project.working_dir\"}}' 2>/dev/null | grep -vxF '$pile' | wc -l) exitnode=\$(tailscale status --json 2>/dev/null | python3 -c 'import json,sys; print(str(json.load(sys.stdin)[\"Self\"].get(\"ExitNodeOption\", False)).lower())' 2>/dev/null || echo false)")
echo "== garde"
echo "$garde"
if [ "$garde" != "docker=0 exitnode=false" ]; then
  echo "preuve_refusee=la machine porte autre chose que le worker d'essai et la pile de 1.7"
else
  I=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
  essai() { f2 run "$I" 'curl -sk -m 5 -o /dev/null https://1.1.1.1 && echo ouvert || echo ferme' | head -1; }
  fw=$(f2h 'cat /proc/sys/net/ipv4/ip_forward')
  echo "== sans chaîne étrangère"
  a=$(essai); echo "avant=$a"
  f2h 'nft add table inet fausse_docker; nft add chain inet fausse_docker forward "{ type filter hook forward priority 0; policy drop; }"; setsid sh -c "sleep 90; nft delete table inet fausse_docker" >/dev/null 2>&1 </dev/null &'
  echo "== avec une chaîne forward en drop"
  p=$(essai); echo "pendant=$p"
  f2h '/tmp/fire2 doctor' | grep -A1 -E '^FAIL[ \t]+forward'
  f2h 'nft delete table inet fausse_docker 2>/dev/null'
  echo "== chaîne retirée"
  r=$(essai); echo "apres=$r"
  echo "sortie=$a,$p,$r"
  echo "== ip_forward à 0 une seconde"
  f2h 'old=$(sysctl -n net.ipv4.ip_forward); trap "sysctl -qw net.ipv4.ip_forward=$old" EXIT; sysctl -qw net.ipv4.ip_forward=0; /tmp/fire2 doctor | grep -A1 -E "^FAIL[ \t]+ip_forward"'
  ok=non; [ "$(f2h 'cat /proc/sys/net/ipv4/ip_forward')" = "$fw" ] && ok=oui
  echo "ip_forward_remis=$ok"
  f2 clean
fi
```

La garde passe, la sortie marche, puis elle est coupée pendant que la fausse chaîne existe, et `fire2 doctor` écrit une ligne `FAIL` sur `forward` suivie d’une ligne `FIX:` qui nomme Docker. Une fois la chaîne retirée, la sortie revient. Avec `ip_forward` à 0, le doctor écrit `FAIL ip_forward` et un `FIX:` avec `sysctl`, puis `ip_forward` reprend sa valeur d’origine.

- Un orchestrateur et un worker d’essai tournent avec le code de la tâche, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait.
- Si Docker tourne ici (la pile de 1.7), applique d’abord le `FIX:` Docker décrit plus haut dans cette tâche, puis vérifie que `iptables -S FORWARD | head -1` répond `-P FORWARD ACCEPT` : sans cela `avant=ouvert` ne peut pas se produire.
- La machine du worker d’essai ne porte rien d’autre. La preuve y pose une fausse chaîne `forward` en `drop` et passe `ip_forward` à 0 une seconde : le transfert de toute la machine est coupé (Docker, VPN, exit node).
- La preuve refuse de tourner si la garde voit un conteneur Docker absent du dossier de ce clone (la pile `docker-compose.yml` de 1.7 est tolérée, donc `FIRE2_HOTE=local` marche), ou si la machine annonce un exit node (`Self.ExitNodeOption` de `tailscale status --json` ; les autres postes du tailnet ne comptent pas).
- Tailscale n’est pas nécessaire : sans lui, la garde lit `exitnode=false`.
- Si Postgres tourne sur la même machine, la chaîne `drop` peut gêner quelques secondes l’accès de l’API à son port publié (non vérifié ici). La preuve la retire tout de suite après le doctor.
- Le cas ufw n’est testé que par `TestDoctorForwardUfwFile`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la sortie marche, est coupée par la chaîne drop, puis revient
- [ ] le doctor signale la chaîne forward
- [ ] la ligne FIX: nomme le réglage de Docker
- [ ] le doctor signale ip_forward à 0 et donne la commande sysctl
- [ ] ip_forward a repris sa valeur d’origine

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/30-firecracker-reseau.md` section 10, « L’hôte n’est pas vide », et la page de la doc Docker sur le filtrage de paquets.
2. La notion : plusieurs chaînes de base du même crochet sont évaluées l’une après l’autre, dans l’ordre des priorités.
3. Une question qui débloque : comment savoir qu’une règle d’`iptables-legacy` existe quand `nft list ruleset` n’en montre aucune ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi les règles `accept` de fire2 ne suffisent-elles pas quand Docker a une chaîne `forward` en `drop` ?

- `accept` ne termine l’évaluation que de sa propre chaîne ; le manuel de nft dit que le paquet peut encore être jeté par une autre chaîne de base du même crochet.
- `drop` est définitif : une seule chaîne étrangère qui jette suffit à couper toutes les sandboxes.
- fire2 peut donc détecter et dire quoi régler, mais pas défaire le `drop` d’un autre outil ; c’est aussi pourquoi sa propre chaîne `forward` reste en `policy accept`.

</details>

## 7.6 Un DNS écrit par l’agent

*1 h 45 ; après 7.4*

Une sandbox `internet` résout les noms avec les résolveurs réels de l’hôte, par un `/etc/resolv.conf` que l’agent écrit à chaque démarrage. Aucune adresse `127.x` ni du tailnet n’y figure, et une sandbox `off` ne résout rien.

Un noyau ne remplit pas `/etc/resolv.conf`, et recopier celui de l’hôte donne `127.0.0.53` sur un Ubuntu avec systemd-resolved, ou `100.100.100.100` avec Tailscale : adresses inaccessibles depuis la VM (`recherche/30-firecracker-reseau.md`, section 6, déduction). Par défaut l’agent est le PID 1 de la VM, sans systemd (`FIRECRACKER_INIT=agent`, `README.md:159`) : ce que l’image Ubuntu a comme `resolv.conf`, souvent un lien vers `/run/systemd/resolve/…` resté mort, n’est pas encore connu.

**Avant de commencer, parie.** Dans une sandbox `internet` sans aucun changement de ta part, que contient `/etc/resolv.conf` : un fichier, un lien vers le stub de systemd-resolved, ou rien ?

### Le travail

1. Mesure d’abord, sans rien changer, dans une sandbox `internet` de la tâche 7.4 (mode `agent`, le défaut ; le mode `systemd` n’est pas couvert par cette tâche) : `ls -l /etc/resolv.conf; readlink -f /etc/resolv.conf; cat /etc/resolv.conf; getent hosts example.com`. Ajoute les résultats dans un paragraphe « DNS » de l’ADR de l’étape 6.
2. Écris les tests rouges dans `cmd/agent` : `TestResolvConfRendersResolvers` (la fonction pure `renderResolvConf` rend une ligne `nameserver` par résolveur), `TestResolvConfRefusesLoopback` (les adresses `127.0.0.0/8` sont écartées) et `TestResolvConfRefusesTailnet` (`100.64.0.0/10` aussi : `100.100.100.100`, le MagicDNS de Tailscale, ne répond qu’à l’hôte).
3. Côté worker : lis les résolveurs réels de l’hôte dans `/etc/resolv.conf`, ou dans `/run/systemd/resolve/resolv.conf` quand le premier ne contient que des adresses écartées (`127.x`, `100.64.0.0/10`). Le réglage `FIRE2_DNS` (liste séparée par des virgules) les remplace, et `Config.Validate` le contrôle. Sans résolveur trouvé, le worker refuse de créer une sandbox `internet`, avec un message qui nomme `FIRE2_DNS`.
4. Passe la liste à l’agent par la ligne de commande du noyau, comme `fire2.ip` et `fire2.gw` en 6.8, puis fais écrire `/etc/resolv.conf` par l’agent.
   - Worker : `Config.bootArgs()` reçoit la liste en paramètre et ajoute `fire2.dns=` seulement si elle n’est pas vide. `Create` la passe pour une sandbox `internet`, une liste vide pour `off`. Les appels de `bootArgs()` de `vm.go:187`, `vm_test.go` et `jailer_e2e_test.go:591` passent `nil` ; seul celui de `Create` (`vm.go:304`) reçoit la liste.
   - Agent : il lit l’argument avec le code de `TestParseNetArgs`.
   - Écriture : dans `setupMachine` (`init_linux.go`, appelée par `runInit`), juste après `loopbackUp()` et seulement si `fire2.dns` est présent, l’agent écrit `/etc/resolv.conf` comme fichier ordinaire.
   - Lien mort : supprime-le d’abord, sinon `WriteFile` suit le lien et échoue.
   - Image : l’agent vit dans le rootfs. Lance `make agent`, puis `make rootfs ROOTFS_BASE=dist/base-tools.ext4` (comme 6.8), puis `~/fire2-essai.sh`, qui importe l’image et redéploie le worker : sans cela `resolv.conf` ne change pas.
5. Dans le netns, ouvre le port 53 vers chaque résolveur privé (`10.x`, `192.168.x`), que la liste de destinations interdites refuse.
   - Règle : une exception `/32` par résolveur, port 53 seulement, en UDP et en TCP, placée dans `forward` avant `vm-interne` (sinon elle ne s’exécute jamais).
   - Signature : `Rules` reçoit les résolveurs par un paramètre `resolvers []netip.Addr` ajouté après `mode` (vide pour `off`), relayé par `Guard`, `Setup` et `netSetup`. Les tests de 6.4 et 7.4 passent `nil`.

### Où regarder

- [`cmd/agent/init_linux.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L69) : `loopbackUp()` : l’agent configure déjà `lo`, la configuration du réseau s’ajoute ici
- [`README.md:159`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L159) : `FIRECRACKER_INIT` : `agent` par défaut, sans systemd dans la VM
- [`cmd/agent/init_linux.go:135`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L135) : `loopbackUp` écrit en ioctl : le modèle pour une interface
- [`rootfs/masked-units:10`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/masked-units#L10) : `fcnet.service` masqué : « a sandbox has no network interface »
- [`rootfs/install-agent.sh:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L1) : ce que l’image contient : une base Ubuntu 24.04 avec systemd, où l’agent s’installe
- [`internal/packages/sandboxmgr/jailer.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114) : `Validate` : où contrôler `FIRE2_DNS`

Notions : resolv.conf et résolveur, Espace réseau (netns).

### La preuve

```bash
I=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
O=$(f2 new)
echo "== resolv.conf d'une sandbox internet"
f2 run $I 'cat /etc/resolv.conf' | grep -v '^exit='
echo "== résolution"
echo "internet_resout=$(f2 run $I 'timeout 8 getent hosts example.com >/dev/null && echo oui || echo non' | head -1)"
echo "off_resout=$(f2 run $O 'timeout 8 getent hosts example.com >/dev/null && echo oui || echo non' | head -1)"
f2 clean
```

Le fichier de la sandbox `internet` liste des résolveurs qui ne sont ni en `127.x` ni dans le tailnet, `getent` trouve `example.com` depuis cette sandbox et ne le trouve pas depuis la sandbox `off`.

- Un orchestrateur et un worker d’essai tournent avec le code de la tâche, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait.
- L’agent et le rootfs sont reconstruits et le worker redéployé avec `~/fire2-essai.sh` (pas 4) : sans cela la VM garde l’ancien `resolv.conf`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] un résolveur réel est écrit
- [ ] aucun résolveur en 127.x ni dans le tailnet
- [ ] la sandbox internet résout un nom
- [ ] la sandbox off ne résout rien

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/30-firecracker-reseau.md` section 6, « Le DNS dans la VM » (quatre options, et le piège du stub `127.0.0.53`).
2. La notion : un stub résolveur local (`127.0.0.53`) n’écoute que sur l’hôte ; la VM a besoin des adresses des vrais serveurs.
3. Une question qui débloque : que donne `readlink -f /etc/resolv.conf` sur l’hôte d’essai, et sur la VM ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’agent écrit-il `resolv.conf` à chaque démarrage plutôt qu’une fois dans l’image ?

- La liste vient de l’hôte, qui change (fournisseur, box, Tailscale) : une adresse figée dans l’image devient fausse (E2B fige `8.8.8.8`).
- L’image est la même pour `off` et `internet` : un fichier dans l’image donnerait un résolveur à une sandbox fermée.
- Plus tard, une sandbox restaurée sur une autre machine aura besoin d’une liste à jour : l’agent est le bon endroit pour la poser.

</details>

## 7.7 MTU 1280 et plafond de débit

*2 h ; en option ; après 7.4, 7.6*

La MTU vaut la même valeur (1280 par défaut) dans la VM, sur le tap et sur les deux bouts du veth. Les connexions TCP sont écrêtées en conséquence, le débit sortant est plafonné par le limiteur de Firecracker, et un téléchargement de plus de 100 Ko arrive entier. Utile quand un `git clone` ou un `npm ci` se fige après la connexion (MTU réduite, comme un tunnel).

Une sortie par un tunnel (VPN, exit node Tailscale dont le TUN est créé à 1280 par défaut) réduit la MTU du chemin, et Firecracker ne fait qu’annoncer le champ `mtu` à l’invité sans jamais régler celle du tap (`recherche/30-firecracker-reseau.md`, section 6, relu dans le code). Un invité à 1500 derrière un chemin à 1280 se fige après le handshake : le `git clone` démarre et ne finit pas. Aucune ligne de `internal/` ni de `cmd/` ne mentionne la MTU aujourd’hui.

**Avant de commencer, parie.** Sur ton hôte d’essai, quelle est la MTU de l’interface de sortie, et `tailscale0` en a-t-elle une ? Un paquet de VM peut-il passer par `tailscale0` ? Quelle MTU fixe celle qu’une VM doit avoir ?

### Le travail

1. Mesure d’abord sur l’hôte d’essai : `ip -o link show | grep -o 'mtu [0-9]*'` pour chaque interface (la sortie, et `tailscale0` s’il existe). Note les valeurs dans l’ADR de l’étape 6.
2. Écris le test rouge `TestNetConfigUsesOneMTU`, puis le réglage `FIRE2_NET_MTU`.
   - Test : la fonction pure qui construit la configuration réseau d’une VM donne la même valeur au tap, au veth et au champ `mtu` de la carte.
   - Réglage : `FIRE2_NET_MTU` vaut 1280 par défaut, et `Config.Validate` le borne de 1280 à 1500.
   - Seule l’interface de sortie compte : les refus de l’étape 6 jettent tout trafic de VM vers le tailnet, donc aucun paquet de VM ne passe par `tailscale0`.
   - Valeur recommandée : la MTU de l’interface de sortie relevée au pas 1, moins le surcoût d’un tunnel éventuel en aval, avec 1280 comme plancher. Prends 1500 si elle vaut 1500 et que rien ne l’encapsule.
3. Règle la MTU du tap et du veth à la création du netns, puis écrête le MSS dans la chaîne de transfert du netns.
   - Contrôle : vérifie dans la VM que `eth0` a pris la valeur annoncée. Sinon, l’agent la règle : refais alors `make agent`, `make rootfs ROOTFS_BASE=dist/base-tools.ext4` et `~/fire2-essai.sh` (6.8), car l’agent vit dans l’image.
   - Règle d’écrêtage : `tcp flags syn tcp option maxseg size set rt mtu counter`.
   - Place : avant l’`accept` de sortie (`vm-internet`, et en 19.4 avant l’ensemble `allowed4`). Un `accept` termine la chaîne : une règle placée après ne passerait jamais.
   - Syntaxe prise du manuel de nft, non exécutée ici : valide avec `nft -c -f`.
   - Ne jette pas l’ICMP « fragmentation needed ».
4. Ajoute un `tx_rate_limiter` à la carte, avec un seau d’octets (`bandwidth`), pas un seau d’opérations : avec le TSO, une opération peut valoir 64 Kio. Réglage `FIRE2_NET_TX_MBIT`, valeur de départ 100 Mbit/s, une valeur proposée par la recherche et non mesurée : ajuste-la avec un vrai `git clone`. Le limiteur de Firecracker met les trames en file, il ne les jette pas, donc TCP s’y adapte.
5. Relis à chaud la configuration que Firecracker applique à la VM vivante (`GET /vm/config` sur sa socket, dans le jail de la sandbox : son id est celui de la sandbox, `runtime/jail.go:31`) pour voir le limiteur, puis lance le gros téléchargement de la preuve. Le code de Firecracker rend `tx_rate_limiter.bandwidth.size` dans cette réponse (`vmm_config/net.rs`) ; non essayé sur une VM ici.

### Où regarder

- [`internal/packages/shim/jail.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L45) : `Root()` : où se trouve la socket de Firecracker, vue de l’hôte
- [`internal/packages/sandboxmgr/jailer.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114) : `Validate`, pour borner `FIRE2_NET_MTU`
- [`cmd/agent/init_linux.go:135`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L135) : `loopbackUp`, le modèle d’un réglage d’interface par ioctl
- [`docs/api_requests/patch-network-interface.md:35`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/api_requests/patch-network-interface.md#L35) : les seaux du limiteur : `size`, `refill_time`, `one_time_burst`

Notions : MTU et MSS, Espace réseau (netns).

### La preuve

```bash
I=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
NS=$(f2h 'ip netns list | head -1 | cut -d" " -f1')
mtu() { grep -oE 'mtu [0-9]+' | cut -d' ' -f2; }
echo "== MTU"
vm=$(f2 run $I 'cat /sys/class/net/eth0/mtu' | head -1)
tap=$(f2h "ip -n $NS -o link show tap0" | mtu)
vp=$(f2h "ip -n $NS -o link show vpeer" | mtu)
vh=$(f2h "ip -o link show | grep -E ': veth-f2-'" | mtu)
c=non; [ -n "$vm" ] && [ "$vm" = "$tap" ] && [ "$vm" = "$vp" ] && [ "$vm" = "$vh" ] && c=oui
echo "mtu_coherente=$c valeur=$vm"
echo "== plafond de débit"
echo "limiteur_debit_octets=$(f2h "curl -s --unix-socket /srv/jailer/firecracker/$I/root/firecracker.sock http://localhost/vm/config" | jq -r '."network-interfaces"[0].tx_rate_limiter.bandwidth.size // 0')"
echo "== gros téléchargement"
echo "taille_telechargee=$(f2 run $I 'n=$(curl -s -m 40 -o /dev/null -w "%{size_download}" https://www.rfc-editor.org/rfc/rfc9293.txt 2>/dev/null) && echo $n || echo 0' | head -1)"
echo "mss_clamp=$(f2h "ip netns exec $NS nft list ruleset" | grep -cE 'maxseg.*counter packets [1-9]')"
f2 clean
```

Les MTU de la VM, du tap, du `vpeer` et du veth hôte sont égales à 1280, la règle d’écrêtage du MSS du netns a compté des paquets pendant le téléchargement, Firecracker rapporte un seau d’octets non nul (le débit réel n’est pas mesuré ici) et le téléchargement de plusieurs centaines de Ko se termine.

- Un orchestrateur et un worker d’essai tournent avec le code de la tâche, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait.
- Aucune autre sandbox ne tourne sur le worker d’essai. La preuve suppose `FIRE2_NET_MTU` au défaut, 1280.
- Valeurs supposées : le tap s’appelle `tap0`, le bout du veth dans le netns `vpeer`, le bout hôte commence par `veth-f2-`, et le worker utilise `/srv/jailer` (ADR de l’étape 6 et `FIRE2_JAILER_CHROOT_BASE` par défaut). Adapte la preuve si les tiens diffèrent.
- Le téléchargement utilise un nom : il demande le DNS de 7.6.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la MTU est la même dans la VM, sur le tap, sur `vpeer` et sur le veth hôte, et vaut 1280
- [ ] le MSS est écrêté dans le netns (la règle a compté des SYN)
- [ ] Firecracker applique un limiteur de débit en octets
- [ ] un téléchargement de plus de 100 Ko arrive entier

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/30-firecracker-reseau.md` section 6, « La MTU, et Tailscale à 1280 » (à relire avec les refus de l’étape 6 : le trafic de VM vers le tailnet est jeté), et section 7 sur les limiteurs.
2. La notion : la MTU est la taille maximale d’un paquet sur un lien ; le MSS est la taille maximale de données que TCP annonce, déduite de la MTU.
3. Une question qui débloque : que voit l’expéditeur quand un routeur jette un paquet trop gros et que personne ne lui renvoie d’ICMP ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi régler la MTU du tap et du veth, et pas seulement le champ `mtu` de la carte ?

- Firecracker n’envoie que la valeur à l’invité et ne règle jamais la MTU du tap : le tap et le veth restent à 1500 sans ton réglage.
- Un paquet de 1500 octets avec le drapeau « ne pas fragmenter » est jeté par un maillon à 1280 ; si l’ICMP « fragmentation needed » est filtré, la connexion se fige sans erreur.
- L’écrêtage du MSS protège les connexions TCP même quand un maillon ignore la MTU.

</details>

## 7.8 Plafonner les connexions d’une sandbox

*1 h 15 ; après 7.4*

Une sandbox `internet` qui lance des milliers de connexions vers une adresse muette est freinée avant conntrack : le compteur de la règle de `drop` monte et une autre sandbox garde sa sortie. Un plafond de connexions par sandbox existe aussi, prouvé par son test.

Le compte conntrack est par netns, mais le plafond du noyau est global : 262 144 sur la machine de recherche. À 100 000 SYN par seconde la table est pleine en 2,6 s environ et plus aucune sandbox, ni le worker, n’ouvre de nouvelle connexion (`recherche/30-firecracker-reseau.md`, section 7, calcul).

**Avant de commencer, parie.** Une rafale de 3 000 connexions en moins de 4 s : combien de SYN, à peu près, la règle jettera-t-elle avec 200 par seconde et une rafale de 400 ?

### Le travail

1. Écris les tests rouges dans `internal/packages/vmnet/netcap_test.go` : `TestNetNftRulesCapSYN` et `TestNetnsConnCapDrops`.
   - `TestNetNftRulesCapSYN`, chaîne `syn_cap` : le texte nft du netns d’une VM `internet` contient une chaîne nommée `syn_cap`, de type `filter`, au crochet `prerouting`, à la priorité `raw` -300, donc avant conntrack. Ce nom évite le conflit avec `dns_redirect` de 19.4 dans `fire2_vm`.
   - Règle de `syn_cap` : `iifname "tap0" tcp flags & (syn | ack) == syn limit rate over N/second burst M packets`, un `counter` et `drop`.
   - Plafond de connexions : dans la chaîne `forward` de `fire2_vm`, sur `ct state new`, un `ct count over K` dans un ensemble dynamique. Il passe avant l’`accept` de sortie (`vm-internet` de 7.4, et en 19.4 l’ensemble `allowed4`), car un `accept` termine la chaîne.
   - Pas dans `syn_cap` : à la priorité -300, conntrack n’a encore rien compté, donc le plafond ne peut pas y vivre.
   - `TestNetnsConnCapDrops` (root, sans VM, avec la garde `needRoot(t)` de 6.2) : dans un netns d’essai avec K=5, dix connexions vers un écouteur d’un second netns, relié par un veth (comme `fauxInvite` de 6.5), font monter le compteur du plafond.
   - Pourquoi deux netns : avec l’écouteur dans le même netns, la connexion locale passerait par `input` (`policy drop`), jamais par `forward`, et le compteur ne monterait pas.
   - Syntaxe prise du manuel, non exécutée ici : valide avec `nft -c -f`.
2. Ajoute deux réglages : `FIRE2_NET_SYN_RATE` et `FIRE2_NET_MAX_CONNS`.
   - `FIRE2_NET_SYN_RATE` : 200 par seconde, rafale 400. `FIRE2_NET_MAX_CONNS` : 4096, très en dessous de `nf_conntrack_max` divisé par la capacité du worker (`computeCapacity`).
   - Ces valeurs sont proposées par la recherche et non mesurées : si un agent qui ouvre beaucoup de connexions d’un coup se fait freiner, monte-les.
   - Ce plafond ne borne que les connexions vivantes. Les entrées laissées après la suppression d’une VM sont traitées en 7.4.
3. Pose ces règles dans le netns, à la création, pour les VM `internet` seulement. Elles disparaissent avec le netns, donc rien à nettoyer sur l’hôte.
4. Lance la preuve : le compteur de la règle de `drop` compte l’excès de SYN pendant la rafale, et une deuxième sandbox garde sa sortie.

### Où regarder

- [`internal/packages/worker/monitoring.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L82) : `computeCapacity` : la capacité du worker en slots, pour calculer K
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L111) : `assertB1` : la preuve de nettoyage

Notions : conntrack, nftables (`nft`).

### La preuve

```bash
gt() { sudo -E env "PATH=$PATH" "HOME=$HOME" "GOCACHE=$(go env GOCACHE)" "GOMODCACHE=$(go env GOMODCACHE)" go test "$@"; }
echo "== tests"
gt -count=1 -v -run '^(TestNetNftRulesCapSYN|TestNetnsConnCapDrops)$' ./internal/packages/vmnet 2>&1 | grep -E '^(--- |ok|FAIL)'
A=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
B=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
echo "== rafale de SYN depuis A, pendant que B travaille"
( f2 run $A 'curl -s -Z --parallel-max 250 -m 0.3 $(printf "http://192.0.2.1:81/%s " $(seq 3000)) >/dev/null 2>&1; echo fini' | head -1 ) & p=$!
sleep 1
echo "voisin=$(f2 run $B 'curl -sk -m 8 -o /dev/null https://1.1.1.1 && echo ouvert || echo ferme' | head -1)"
wait $p
echo "== hôte"
echo "syn_exces=$(f2h "for n in \$(ip netns list | cut -d' ' -f1); do ip netns exec \$n nft list ruleset; done | grep 'limit rate over' | grep -oE 'counter packets [0-9]+' | awk '{s+=\$3} END {print s+0}'")"
f2 clean
```

Les deux tests passent, la rafale finit, le voisin ouvre une connexion pendant ce temps et le compteur de la règle de `drop` compte au moins un SYN jeté. Le plafond de connexions simultanées `K` n’est exercé que par `TestNetnsConnCapDrops`.

- Un orchestrateur et un worker d’essai tournent avec le code de la tâche, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait.
- Aucune autre sandbox ne tourne sur le worker d’essai.
- Les tests de `vmnet` demandent root : lance la preuve dans le terminal de la machine KVM, avec `sudo` encore en cache, comme en 6.3.
- L’image a `curl` 7.66 ou plus (`--parallel`), ce qu’a Ubuntu 24.04. Non vérifié ici : `-m 0.3` et `--parallel-max 250` n’ont pas été lancés sur ton image.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les deux tests passent (aucun n’est sauté)
- [ ] la rafale se termine
- [ ] garde-fou : la sandbox voisine garde sa sortie pendant la rafale
- [ ] le compteur de la règle compte des SYN jetés

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/30-firecracker-reseau.md` section 7, « Protéger l’hôte d’un sandbox bruyant », et `man nft` (priorités des crochets).
2. La notion : conntrack suit chaque connexion dans une table de taille fixe ; une règle de priorité plus basse que -200 passe avant lui.
3. Une question qui débloque : à 262 144 entrées et 100 000 SYN par seconde, combien de secondes avant la saturation ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi poser la limite de SYN avant conntrack plutôt que de seulement plafonner le nombre de connexions ?

- Une règle placée avant conntrack ne crée aucune entrée : pas d’entrée SYN_SENT à garder 120 s.
- `ct count` ne compte que ce qui est déjà dans la table : il n’empêche pas la rafale d’y entrer.
- Le plafond conntrack est global : une seule sandbox peut priver toutes les autres de nouvelles connexions.
- `nft limit` jette (il n’attend pas), alors que le limiteur de Firecracker met en file : chacun a sa place.

</details>

## 7.9 Démo : git clone en sortie, rien ne sort en off

*1 h 45 ; démo de l’étape ; après 7.5, 7.6, 7.8*

Dans une sandbox `internet`, un `git clone` d’un petit dépôt public réussit. Dans une sandbox `off` il échoue. Les refus de l’étape 6 tiennent depuis la sandbox ouverte, y compris celui de l’adresse de l’hôte, les MTU de la VM et de l’hôte sont imprimées avec un avertissement si la VM dépasse l’hôte, la durée du premier `curl` est mesurée, et tout est supprimé avec `residu=0`.

Chaque tâche de l’étape a été prouvée seule. Rien ne montre encore qu’elles tiennent ensemble, ni que l’ouverture n’a pas rouvert un refus de l’étape 6. Le temps du premier `curl` d’une sandbox neuve est le premier chiffre de réseau du dépôt.

**La démo.** Crée une sandbox `internet` et une sandbox `off`. Le `git clone` d’un petit dépôt public réussit dans la première et échoue dans la seconde. Depuis la première, une adresse du tailnet, les métadonnées `169.254.169.254` et le port 25 d’un serveur de mail restent fermés. Tout est supprimé et `residu=0`.

**Avant de commencer, parie.** La médiane du premier `curl https://example.com` depuis une sandbox neuve, en millisecondes : 300, 800 ou 2 000 ?

### Le travail

1. Choisis un petit dépôt public (la preuve utilise `octocat/Hello-World`) et clone-le avec `--depth 1` dans la sandbox `internet`, puis dans la sandbox `off`, où une connexion vers une adresse littérale doit aussi échouer.
2. Rejoue quatre refus de l’étape 6 depuis la sandbox `internet`, comme en 6.11, et un cinquième quand Docker publie un port.
   - Hôte : lance un écouteur (`python3 -m http.server 9999` sur toutes les adresses) et joins-le par l’adresse de la route par défaut de l’hôte. Une adresse publique n’est dans aucune liste du netns : seule `vm-hote` de `fire2_guard` la retient.
   - Hôte, adresse privée : si l’adresse de ta machine est privée, le refus vient de `vm-interne` et ne prouve pas `vm-hote`. Note-le, ou teste depuis une machine à adresse publique.
   - Tailnet : `100.64.0.1`, sans Tailscale ni écouteur. La commande lit le compteur de `vm-interne` dans le netns, qui monte même si personne n’écoute.
   - Métadonnées : `169.254.169.254`. Courrier : le port 25 d’un serveur de mail public.
   - Port publié par Docker sur toutes les adresses (5432 dans la pile de 1.7) : essaie-le sur l’adresse de l’hôte. Docker le DNATe vers `docker0`, ce que l’écouteur Python, qui reçoit en `input`, ne montre pas. Seule `vm-dnat` de 7.3 le retient.
   - Contrôles préalables : la commande vérifie que l’écouteur répond depuis l’hôte et qu’une connexion vers `github.com:443` passe, pour que « fermé » ne vienne pas d’une sortie cassée.
   - Fin : la commande arrête l’écouteur.
3. Imprime la MTU de `eth0` dans la sandbox `internet` et celle de l’interface de sortie de l’hôte (la route vers `1.1.1.1`). Si la VM a la plus grande, la commande l’écrit en avertissement sans échouer : un `git clone` qui démarre puis se fige après la connexion est le signe d’un chemin à MTU réduite, et la tâche 7.7, en option, règle la MTU et écrête le MSS.
4. Mesure le premier `curl` HTTPS de cinq sandboxes `internet` neuves, en prenant le temps de l’appel `f2 run` (le chemin API, worker, agent et `curl` : c’est ce que voit un agent) et en ne gardant que les réponses 200. Écris la médiane, la date, le commit et la machine dans `docs/mesures/reseau.md`.
5. Supprime tout (`f2 clean`, qui attend la fin du nettoyage), puis `f2 inv apres` doit dire `residu=0` : plus de netns, de veth ni de tap. Étends `assertB1` (`jailer_e2e_test.go`) : la table `fire2_nat` survit à la suppression de la dernière VM et son nombre de règles est inchangé.
6. Ajoute à `docs/ARCHITECTURE.md` un paragraphe « Réseau » (ce que fait `off`, ce que fait `internet`, où vivent la table nft de l’hôte et les règles du netns) et mets à jour la ligne réseau que 6.7 a corrigée pour qu’elle décrive aussi `internet`.

### Où regarder

- [`docs/ARCHITECTURE.md:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) : la ligne « network (only `lo`) » à corriger
- [`cmd/worker/main.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L77) : le démarrage du worker : le réseau de l’hôte s’y prépare
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L111) : `assertB1` : ce que « rien ne reste » veut dire

Notions : network off ou internet.

### La preuve

```bash
f2 inv avant >/dev/null
I=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}')
NSI=$(f2h 'ls /run/netns | grep ^fire2-' | head -1)
O=$(f2 new)
compte() { f2h "ip netns exec $NSI nft list table inet fire2_vm" | grep 'vm-interne' | grep -oE 'counter packets [0-9]+' | grep -oE '[0-9]+$'; }
essai() { f2 run "$1" "timeout 5 bash -c 'exec 3<>/dev/tcp/$2/$3' 2>/dev/null && echo ouvert || echo ferme" | head -1; }
echo "== git clone depuis la sandbox internet"
f2 run $I 'cd /tmp && git clone --depth 1 -q https://github.com/octocat/Hello-World.git && echo "fichiers_clones=$(ls Hello-World | wc -l)"' | head -1
echo "== git clone depuis la sandbox off"
oc=$(f2 run $O 'cd /tmp && timeout 20 git clone --depth 1 -q https://github.com/octocat/Hello-World.git >/dev/null 2>&1 && echo ouvert || echo ferme' | head -1)
echo "off_clone=$oc off_ip=$(essai $O 1.1.1.1 443)"
echo "== les refus de l'étape 6 depuis la sandbox internet"
f2h 'cd "$(mktemp -d)" && (setsid python3 -m http.server 9999 --bind 0.0.0.0 >/dev/null 2>&1 </dev/null &)'
HOTE=$(f2h "ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p'")
sleep 1
r=oui
[ "$(f2h "curl -s -m3 -o /dev/null -w '%{http_code}' http://$HOTE:9999/")" = 200 ] || r=non
[ "$(essai $I $HOTE 9999)" = ferme ] || r=non
av=$(compte)
[ "$(essai $I 100.64.0.1 9999)" = ferme ] || r=non
[ $(( $(compte) - av )) -ge 1 ] || r=non
[ "$(essai $I 169.254.169.254 80)" = ferme ] || r=non
[ "$(essai $I aspmx.l.google.com 25)" = ferme ] || r=non
pub=$(f2h "docker ps --format '{{.Ports}}' 2>/dev/null | grep -oE '0\.0\.0\.0:[0-9]+' | head -1 | cut -d: -f2")
[ -z "$pub" ] || [ "$(essai $I $HOTE $pub)" = ferme ] || r=non
[ "$(essai $I github.com 443)" = ouvert ] || r=non
echo "refus_etape6=$r"
f2h "pkill -f '[h]ttp.server 9999'"
echo "== MTU"
vm=$(f2 run $I 'cat /sys/class/net/eth0/mtu' | head -1)
sortie=$(f2h "ip -o route get 1.1.1.1" | grep -oE 'dev [^ ]+' | cut -d' ' -f2)
hote=$(f2h "ip -o link show $sortie" | grep -oE 'mtu [0-9]+' | cut -d' ' -f2)
echo "mtu_vm=$vm mtu_hote=$hote"
[ -n "$vm" ] && [ -n "$hote" ] && [ "$vm" -gt "$hote" ] && echo "avertissement_mtu=la VM a une MTU plus grande que la sortie de l'hôte : un gros téléchargement peut se figer (tâche 7.7, en option)"
echo "== premier curl"
for i in 1 2 3 4 5; do S=$(f2 new '{"runtime":"node","ttl":600,"network":"internet"}'); o=$(f2 ms f2 run $S 'curl -sS -o /dev/null -w "%{http_code}" https://example.com'); grep -qx 200 <<<"$o" && grep '^ms=' <<<"$o"; done | sed 's/ms=//' | sort -n | awk '{a[NR]=$1} END {print "premier_curl_ms p50=" a[int((NR+1)/2)] " n=" NR}'
f2 clean
f2 inv apres | tail -1
```

Le dépôt est cloné dans la sandbox ouverte et pas dans la fermée, les refus voulus tiennent et `github.com:443` passe, les MTU sont imprimées, une médiane de premier `curl` est imprimée sur cinq essais, et le dernier mot est `residu=0`.

- Un orchestrateur et un worker d’essai tournent avec le code de la tâche, API_HOST et FIRE2_HOTE sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait.
- `python3` est installé sur la machine du worker d’essai : l’écouteur de l’hôte en a besoin. Tailscale n’est pas nécessaire.
- Si ton hébergeur bloque déjà le port 25, le refus du port 25 ne prouve rien : non vérifié ici.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le dépôt est cloné depuis la sandbox internet
- [ ] la sandbox off ne clone pas et n’ouvre aucune connexion
- [ ] les refus de l’étape 6 tiennent (hôte, tailnet, métadonnées, port 25) et la sortie légitime passe
- [ ] une médiane de premier curl est mesurée sur cinq réponses 200
- [ ] rien ne reste sur le worker

<details><summary>Trois indices</summary>

1. Où regarder : `f2.sh` (`f2 ms`, `f2 inv`) et la table de la section 10 de `recherche/30-firecracker-reseau.md`.
2. La notion : un refus ne se prouve que par contraste avec un cas ouvert qui marche au même endroit.
3. Une question qui débloque : que mesure exactement `f2 ms f2 run`, de quel moment à quel moment ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Ton `premier_curl_ms` est-il plus proche de 300, 800 ou 2 000 ? Quelle étape du chemin (API, worker, agent, `curl`) en pèse le plus ?

- `f2 ms f2 run` mesure l’appel entier : requête API, relais gRPC vers le worker, agent, puis `curl` lui-même.
- `curl` paie la résolution DNS, l’ouverture TCP et la poignée de main TLS, soit plusieurs allers-retours avant le premier octet.
- Le binaire `curl`, ses bibliothèques et les certificats sont lus pour la première fois depuis le disque de la VM.
- La part de chaque étape n’est pas mesurée ici : un `curl -w` avec les temps de phase la donnerait.

</details>

## Les mots de cette étape

- **conntrack** : La table où le noyau note chaque connexion qui le traverse, et l’adresse que le NAT a mise à la place de la source ; le NAT en a besoin. `/proc/net/nf_conntrack` la montre. Sa taille maximale est globale : trop d’entrées, et les nouvelles connexions sont jetées pour tout le monde.
- **Dépendance injectée** : Une fonction qui reçoit son système de fichiers et son lanceur de commandes en paramètres se teste avec de faux systèmes, sans root ni matériel.
- **Espace réseau (netns)** : Une pile réseau privée : ses propres interfaces, routes et règles. Un processus placé dedans ne voit rien de celles de l’hôte, et deux netns peuvent avoir chacun une interface du même nom et la même adresse. Nommé, il vit dans `/run/netns/<nom>` et reste là sans processus, jusqu’à ce qu’on le supprime. fire2 en donne un à chaque VM. ([source](https://man7.org/linux/man-pages/man7/network_namespaces.7.html))
- **fire2 doctor** : Une commande qui lit l’état de la machine (KVM, cgroup, modules, pare-feu) et dit tout ce qui manque d’un coup, chaque échec suivi d’une ligne `FIX:` qui dit quoi faire, avant que le worker démarre.
- **MTU et MSS** : La MTU est la taille maximale d’un paquet sur un lien (1500 d’ordinaire, 1280 pour le TUN de Tailscale). Le MSS est la taille de données que TCP annonce ; l’écrêter évite des paquets que le chemin ne passe pas. ([source](https://www.netfilter.org/projects/nftables/manpage.html))
- **NAT (traduction d’adresses)** : Le noyau ou le routeur remplace l’adresse source d’un paquet sortant par la sienne (masquerade) et se souvient de la connexion pour renvoyer la réponse à la bonne machine. Deux VM de même IP peuvent ainsi sortir par la même machine. Conséquence : une machine derrière un NAT ouvre des connexions vers l’extérieur, mais personne ne peut en ouvrir vers elle.
- **network off ou internet** : Le champ choisi à la création d’une sandbox : `off` ne laisse rien sortir, `internet` ouvre la sortie sauf vers l’hôte, le réseau privé et les métadonnées. `off` est la valeur par défaut.
- **nftables (`nft`)** : Le pare-feu du noyau Linux, piloté par la commande `nft`. Ses règles vivent dans des chaînes, rangées dans des tables, et chaque chaîne de base s’accroche à un point du chemin d’un paquet (`input` pour ce qui est livré à l’hôte lui-même). Une chaîne en `policy accept` laisse passer ce qu’aucune règle `drop` ne jette. ([source](https://wiki.nftables.org/wiki-nftables/index.php/Quick_reference-nftables_in_10_minutes))
- **resolv.conf et résolveur** : `/etc/resolv.conf` liste les serveurs DNS qu’un programme interroge pour traduire un nom en adresse. Le noyau ne le remplit pas : quelqu’un doit l’écrire.
- **Transfert (forward)** : Un paquet qui traverse l’hôte sans lui être destiné passe par le crochet `forward`. Il exige `ip_forward=1`, et une seule chaîne `forward` qui fait `drop` suffit à le jeter, même si les autres l’acceptent.
