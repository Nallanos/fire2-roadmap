# 43. Autres VMM et plateformes fermées : ce que leurs ingénieurs ont écrit

Date de la recherche : 23/12/2026. Étiquettes : **[code]** lu dans le code, **[doc]** affirmé par une doc ou un article, **[mesure tierce]** chiffre mesuré et publié par un tiers, **[déduction]** ma conclusion, **[incertain]** non vérifié.

## En bref

- **Garder Firecracker.** Pour fire2 (un développeur, des sandboxes d'agent, snapshots à venir), aucun autre VMM ne justifie une migration. Firecracker a maintenant aussi le hotplug, le passthrough VFIO et le chargement mémoire par userfaultfd, mais en « developer preview » pour les deux premiers [doc].
- **Cloud Hypervisor est le seul concurrent sérieux** : snapshot, restauration paresseuse (`ondemand`, `copyonwrite`), migration à chaud, hotplug, virtiofs, GPU. Il faut le connaître pour trois besoins précis : GPU, migration d'une VM entre machines, partage de répertoire. Aucun n'est dans la roadmap de fire2 aujourd'hui.
- **Le vrai levier est une interface** : fire2 a déjà une interface `vm` en Go (`sandboxmgr/vm.go:18-35`). Elle n'a aucune opération de snapshot. Concevoir ces verbes sans coller à Firecracker garde la porte ouverte.
- **Toutes les plateformes qui vont vite font la même chose** : mémoire restaurée à la demande (page par page), disque copy-on-write, cache local des bases. Les chiffres cités (0,6 s, 2 s, 250 ms) viennent de là, pas du VMM.
- **Rien dans ces lectures ne dit que le réseau doit passer avant les snapshots, ni l'inverse.** Un fait pèse : la doc Firecracker sur les clones dit que la restauration réutilise le même nom de TAP et la même IP. Un snapshot d'une VM sans carte réseau évite ce problème.
- **À ne pas copier** : le cache à trois niveaux et le chiffrement convergent de Lambda, la restauration depuis un objet S3, les forks AGPL de Firecracker, les chiffres de marketing (« 25 ms », « 10 ms ») pris tels quels.

## 1. Les VMM et runtimes, pour un sandbox d'agent

Critère de lecture : fire2 lance du code d'agent non fiable (compilateur, npm, git), une VM par sandbox, démarrage rapide, hôtes Linux ordinaires. Pas de Windows, pas de GPU aujourd'hui.

### 1.1 Tableau de comparaison

| | Firecracker | Cloud Hypervisor | QEMU `microvm` | libkrun | gVisor | Kata |
|---|---|---|---|---|---|---|
| Nature | VMM (Rust) | VMM (Rust) | machine type de QEMU | bibliothèque VMM | noyau en espace utilisateur (Go) | couche d'orchestration, branche un VMM |
| Isolation | VM (KVM) | VM (KVM ou MSHV) | VM | VM | pas de VM : noyau intermédiaire | VM + conteneur dedans |
| Snapshot | oui (full, diff en preview) | oui (+ `ondemand`, `copyonwrite`, delta) | oui (QEMU), pas entre versions | non mentionné | oui (utilisé par Modal) | dépend du VMM |
| Migration à chaud | non (fork Loophole) | oui, TCP/TLS ou socket Unix | non entre versions de QEMU | non mentionné | non | dépend du VMM |
| Hotplug | preview (PCI, virtio-mem) | CPU, mémoire, PCI | aucun | non mentionné | sans objet | dépend du VMM |
| GPU / passthrough | preview (VFIO) | VFIO, migration VFIO v2 | pas de PCI | virtio-gpu, macOS | non | dépend du VMM |
| Partage de fichiers | non (disque bloc) | virtiofs (virtiofsd externe) | non | virtio-fs | Gofer | virtio-fs |
| Sécurité du processus VMM | jailer + seccomp | seccomp, Landlock | non vu | non vu | Sentry confiné, seccomp | selon VMM |

Sources de chaque case : voir les sections suivantes.

### 1.2 Firecracker (la référence)

- Appareils minimaux : pas de BIOS, PCI, VGA, USB ; série plus virtio (net, bloc, vsock) **[doc]** ([Browserbase, « What is Firecracker »](https://browserbase.com/blog/what-is-firecracker), page lue). Chiffres du même article, repris du marketing d'AWS : environ 125 ms jusqu'à l'init, moins de 5 Mio de surcoût, environ 150 créations par seconde et par hôte **[doc, chiffres du fournisseur]**.
- Snapshot : charge la mémoire par un `MAP_PRIVATE` du fichier mémoire, donc chargement page par page à l'exécution, écritures dans une copie anonyme. Le fichier mémoire doit rester sur disque pendant toute la vie de la VM restaurée **[code]** [docs/snapshotting/snapshot-support.md:84-92](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L84-L92).
- Limites de restauration documentées : cgroups v1 rend la restauration lente, la connectivité réseau n'est pas garantie, pas de restauration entre versions de GIC sur arm64 **[code]** [snapshot-support.md:126-138](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L126-L138). Un snapshot pris sur Ice Lake ne se restaure pas sur Cascade Lake (tableau de compatibilité, même fichier, autour de la ligne 790) **[doc]**.
- Les snapshots diff sont « developer preview » **[code]** même fichier, ligne 123.
- Nouveautés qui rapprochent Firecracker de Cloud Hypervisor : hotplug de périphériques PCI (bloc, pmem, net, vfio) en preview [docs/device-hotplug.md:1-20](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/device-hotplug.md#L1-L20), passthrough VFIO en preview [docs/device-passthrough.md:1-20](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/device-passthrough.md#L1-L20), `virtio-mem` [docs/memory-hotplug.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/memory-hotplug.md), backend mémoire `SharedMemfd` (préparation de la migration à chaud, aussi en preview) [docs/snapshotting/shared-memfd.md:1-30](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/shared-memfd.md#L1-L30). Firecracker v1.18 sait aussi lancer des « Nitro Sandboxes » à la place de KVM (réservé aux instances EC2) [docs/nitro-sandboxes/README.md:1-25](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/nitro-sandboxes/README.md#L1-L25). Pas utile pour fire2.
- Pas de migration à chaud en amont. Loophole Labs maintient un fork pour cela (README de [drafter](https://github.com/loopholelabs/drafter/blob/c963a0e4938cd9409176b7b1c780e498dc0bbc61/README.md), lignes 24 et 47) **[doc]**, sous licence AGPL.

### 1.3 Cloud Hypervisor

Lu : `docs/snapshot_restore.md`, `docs/live_migration.md`, `docs/hotplug.md`, `docs/fs.md`, `docs/vfio.md`, `docs/threat-model.md`, `vmm/src/uffd.rs`, `vmm/src/lib.rs`, `vmm/src/migration/mod.rs`. Commit `cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6` (23/12/2026).

**Snapshot et restauration.** Un snapshot est un dossier : `config.json` (configuration, lisible et modifiable), `memory-ranges` (RAM brute), `state.json` (état des appareils). La VM est mise en pause avant, et restaurée en pause **[code]** [docs/snapshot_restore.md:11-100](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/snapshot_restore.md#L11-L100).

Quatre manières de peupler la RAM à la restauration (`memory_restore_mode`) :

| Mode | Ce qui se passe | Contrainte notable |
|---|---|---|
| `copy` (défaut) | copie tout le fichier avant de rendre la main | lent pour de grandes RAM |
| `ondemand` | userfaultfd : une page est lue à la première touche, le reste est rempli en fond | pas de VFIO ; les backends vhost-user doivent gérer le protocole `PAGEFAULT` |
| `ondemand_no_background_fetch_pages` | idem sans remplissage de fond | la VM reste « en restauration » sans fin |
| `copyonwrite` | `mmap` privé du fichier : rien n'est copié, les VM issues du même snapshot partagent le cache de pages | le fichier ne doit pas bouger tant que la VM vit, sinon `SIGBUS` ou corruption |

**[code]** [docs/snapshot_restore.md:123-205](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/snapshot_restore.md#L123-L205). Une restauration `ondemand` qui échoue à lire une page **empoisonne** la page (le invité ne peut pas l'utiliser) au lieu de lui donner du faux contenu : [ligne 154-155](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/snapshot_restore.md#L154-L155) et `uffd::poison` ([vmm/src/uffd.rs:596](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/vmm/src/uffd.rs#L596)).

Le snapshot d'une VM restaurée en `copyonwrite` peut être un **delta** : on n'écrit que les pages qui ont changé, la base est un lien dur vers le fichier d'origine **[code]** [snapshot_restore.md:230-258](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/snapshot_restore.md#L230-L258) et le format `CH_DELTA` dans [vmm/src/guest_memory_delta.rs:12-18](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/vmm/src/guest_memory_delta.rs#L12-L18). C'est la même idée que « diff snapshot » de Firecracker et que les blockdiff de Cognition (section 2.4).

**Deux détails qui comptent pour des clones.** (1) Cloud Hypervisor expose toujours un périphérique VM Generation ID : sa valeur change à chaque restauration et le noyau invité, s'il est compilé avec `CONFIG_VMGENID=y`, relance son générateur aléatoire ; un programme qui a tiré sa propre graine avant le snapshot la garde dans tous les clones et doit en retirer une après la restauration [docs/snapshot_restore.md:287-315](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/snapshot_restore.md#L287-L315) **[doc]**. Firecracker a le même mécanisme (section 3.5, point 5). (2) Un « offload daemon » peut recevoir le snapshot par le protocole de migration locale au lieu d'un dossier : il peut le chiffrer, le compresser ou l'envoyer vers un stockage objet sans toucher le disque local ; invariant : le démon doit finir de lire les descripteurs mémoire avant d'acquitter `CompletePaused`, car ensuite c'est sa copie qui fait foi [snapshot_restore.md:317-340 et 470-479](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/snapshot_restore.md#L317-L340) **[doc]**. **[déduction]** : la bonne séparation « le VMM produit des octets, un autre composant décide où ils vont » est à garder en tête pour un fire2 multi-machines.

**Idée de conception utile : la source des pages est une interface.** Dans `uffd.rs`, un trait `UffdMemorySource` a une méthode `resolve` ([ligne 399-408](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/vmm/src/uffd.rs#L399-L408)). Une implémentation lit un fichier local (`FileUffdMemorySource`, ligne 411-458). Une autre demande la page à un pair par socket (`SocketUffdMemorySource`, ligne 461-553, requête `PageFault` avec adresse et longueur). Le même code de gestion de faute de page sert donc à restaurer depuis un fichier **et** à finir une migration en « post-copy » **[code]**. **[déduction]** : qui écrit sa propre restauration paresseuse a intérêt à séparer « qui gère la faute » de « où sont les octets ».

**Migration à chaud.** Deux transports : TCP/TLS mutuel entre machines, socket Unix sur le même hôte ([docs/live_migration.md:1-24](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/live_migration.md#L1-L24)). Le principe est du pré-copie : copier la RAM pendant que la VM tourne, recopier les pages modifiées par itérations (`start_dirty_log` / `dirty_log`, [vm.rs:3172-3182](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/vmm/src/vm.rs#L3172-L3182)), puis pause finale. Trois critères d'arrêt : plus de pages sales, temps d'arrêt estimé sous `downtime_ms`, ou délai dépassé avec `timeout_strategy=cancel|ignore` ([vmm/src/lib.rs:1882-1912](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/vmm/src/lib.rs#L1882-L1912)). Les fichiers du disque doivent être aux mêmes chemins des deux côtés ([live_migration.md:88-91](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/live_migration.md#L88-L91)) : le VMM migre la RAM et l'état, pas le disque. **[déduction]** : sur plusieurs machines, la migration à chaud suppose un disque partagé ou une couche de migration du stockage (Loophole fait ça avec Silo et NBD, README de drafter ligne 71 **[doc]**).

Compatibilité de version : le VMM accepte un état issu d'au plus 2 versions majeures avant lui, rejette le plus récent ([vmm/src/migration/mod.rs:139-155](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/vmm/src/migration/mod.rs#L139-L155)). **[déduction]** : un snapshot a une durée de vie liée à la version du VMM. Fire2 devra noter la version de Firecracker dans les métadonnées de chaque snapshot.

**Hotplug.** CPU (x86 seulement) avec `max` > `boot` et une API `resize`, mémoire par `virtio-mem` (l'ACPI est obsolète), périphériques PCI (disque, net, fs, vsock, VFIO), le tout nécessite ACPI et un invité qui « met en ligne » les CPU ([docs/hotplug.md:1-3, 63-75 et 170-200](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/hotplug.md#L170-L200)) **[doc]**. **[déduction]** : pour un agent qui a besoin de 4 vCPU pendant un build puis 1 ensuite, c'est le seul moyen de ne pas redémarrer. Intéressant, pas urgent.

**virtiofs.** Le partage de répertoire hôte-invité passe par un démon externe `virtiofsd` (protocole vhost-user) et exige `--memory shared=on` ([docs/fs.md:7-20 et 67](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/fs.md#L67)). Le mode `cache=never` réduit l'empreinte mémoire de l'hôte et augmente la densité (ligne 39-42). Conséquence : `ondemand` exige que chaque backend vhost-user comprenne `PAGEFAULT`, et `copyonwrite` retombe en copie si `shared=on`. **[déduction]** : virtiofs et restauration paresseuse sont en tension. Le travail de fire2 sur un « système de fichiers par API » doit rester côté agent dans la VM (vsock) plutôt que virtiofs.

**GPU.** Passthrough VFIO ; snapshot et migration d'un périphérique VFIO seulement s'il est lié à un driver « variant » qui parle la migration v2 (exemple : `mlx5_vfio_pci`) ; le `vfio_pci` générique est « non migratable » ([docs/vfio.md:193-212](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/vfio.md#L193-L212)) **[doc]**. Un GPU ne se snapshote donc généralement pas. `ondemand` est incompatible avec VFIO (snapshot_restore.md:164) ; `copyonwrite` perd son partage de pages si un périphérique VFIO est branché après coup (lignes 224-228).

**Modèle de sécurité.** La doc dit explicitement que source et destination d'une migration se font entière confiance, et que les fichiers de snapshot sont une entrée de confiance ([docs/threat-model.md:53-70](https://github.com/cloud-hypervisor/cloud-hypervisor/blob/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6/docs/threat-model.md#L53-L70)). **[déduction]** : valable pour Firecracker aussi. Un worker qui reçoit un snapshot d'un autre worker doit authentifier son origine.

**Comparaison réaliste.** Un article de blog d'un hébergeur (Northflank, vendeur, à lire avec méfiance) résume : Firecracker n'a ni migration à chaud, ni GPU, ni hotplug ; Cloud Hypervisor a les trois, tourne sur KVM et MSHV, utilise seccomp et pas de jailer ; Kata utilise Cloud Hypervisor par défaut dans la plupart des déploiements de production ([article](https://northflank.com/blog/firecracker-vs-cloud-hypervisor), page lue) **[doc, vendeur]**. Le résumé sur Firecracker est partiellement périmé (hotplug et VFIO existent en preview, voir 1.2).

### 1.4 QEMU `microvm`

Machine minimale calquée sur Firecracker : pas de PCI, pas d'ACPI, jusqu'à huit appareils virtio-mmio, **aucun hotplug**, pas de migration à chaud entre versions de QEMU, qboot comme firmware ; le noyau doit être fourni par l'hôte ([doc QEMU](https://www.qemu.org/docs/master/system/i386/microvm.html), page lue) **[doc]**. Aucune raison de l'utiliser quand Firecracker est déjà là : même modèle, moins de durcissement documenté dans le projet (pas de jailer, binaire QEMU beaucoup plus gros **[incertain, non mesuré]**).

### 1.5 libkrun

Bibliothèque VMM embarquée dans une application Rust ou C. Appareils virtio (bloc, fs, net, vsock, gpu, balloon). Réseau par `passt`/`gvproxy` ou TSI (les sockets de l'invité sont relayées par vsock). Linux/KVM, macOS/Hypervisor.framework, SEV et TDX en option. **La page ne mentionne aucun snapshot** ([README libkrun](https://raw.githubusercontent.com/containers/libkrun/main/README.md), page lue). Le README avertit que « la frontière de la VM ne limite pas les ressources de l'hôte exposées par les appareils » **[doc]**. Intérêt pour fire2 : la prise en charge de macOS permettrait un fire2 « local sur Mac » (microsandbox, cloné, s'appuie dessus : README ligne 487) **[doc]**. Cela touche la promesse « simple à installer », pas le niveau E2B. Pas de snapshot donc pas de chemin vers le but.

### 1.6 gVisor

Pas de VM : un noyau en Go (le Sentry) réimplémente les appels système, et aucun appel système n'est transmis directement à l'hôte ; un « Gofer » fait les opérations de fichier ([page sécurité gVisor](https://gvisor.dev/docs/architecture_guide/security/), page lue) **[doc]**. Pas de protection contre les canaux auxiliaires matériels (même page). Surcoûts : CPU nul pour du calcul pur, surcoût fort pour les petites opérations et le réseau, les petits fichiers statiques passent mal via le VFS ([page performance](https://gvisor.dev/docs/architecture_guide/performance/), page lue, chiffres dans des graphiques non lus) **[doc]**. Browserbase donne 10 à 30 % de surcoût d'appels système sur les chemins chauds **[doc, non mesuré par eux]** (même page que 1.2). Un avantage réel : checkpoint/restore du **processus** sans KVM, ce que Modal utilise (2.5). Pour fire2, qui exécute des agents comme Claude Code et des compilateurs (beaucoup d'appels système), un vrai noyau Linux dans une VM est plus compatible **[déduction]**.

### 1.7 Kata Containers

Orchestration : un `containerd-shim-kata-v2` démarre un hyperviseur, un `kata-agent` en Rust dans la VM gère les conteneurs, communication ttRPC sur vsock ([architecture Kata](https://raw.githubusercontent.com/kata-containers/kata-containers/main/docs/design/architecture/README.md), page lue) **[doc]**. C'est exactement l'architecture de fire2 (shim, agent vsock), avec Kubernetes autour. Fire2 est déjà « Kata minimal sans Kubernetes ». Adopter Kata revient à adopter Kubernetes, ce qui contredit « simple à installer » **[déduction]**.

### 1.8 Verdict

| Besoin | Réponse |
|---|---|
| Snapshots, clones, économie de mémoire | Firecracker suffit (`MAP_PRIVATE` ou UFFD) |
| Un second VMM pour changer de modèle de snapshot | non |
| GPU dans un sandbox | Cloud Hypervisor (ou Firecracker preview). Rien dans la roadmap de fire2 l'exige |
| Migration entre machines | Cloud Hypervisor, ou plus simple : stopper, snapshoter, restaurer ailleurs |
| Hotplug CPU et RAM | Cloud Hypervisor |
| Tourner sur Mac | libkrun, hors périmètre |

**[déduction]** : ne pas brancher un second VMM avant d'avoir **un** snapshot qui marche. En revanche, ne pas jeter l'interface `vm` (fire2 `vm.go:18-35`) : elle est déjà le bon endroit.

## 2. Articles d'ingénierie des plateformes

Pour chaque plateforme : le problème, la solution, les chiffres et leur contexte, la leçon pour fire2.

### 2.1 CodeSandbox (clonage de VM)

**Pages lues** : « How we clone a running VM in 2 seconds » (copie lue sur [dev.to](https://dev.to/codesandboxio/how-we-clone-a-running-vm-in-2-seconds-39m3), le site d'origine répond 403 aux robots). **Non lues** : « Cloning microVMs using userfaultfd » et « How we scale our microVM infrastructure using low-latency memory decompression » (403 sur le site, aucune copie lisible). Ce que j'en sais vient du seul titre et de résumés de moteur de recherche, **donc je n'en tire aucun chiffre**. La « série complète » demandée n'est donc lue qu'en partie. **[incertain]**

- *Problème* : un projet web qui demande Docker ne tourne pas dans le navigateur. Cloner le dépôt, installer et lancer le serveur peut prendre plus d'une minute, parfois des dizaines **[doc]**.
- *Solution* : snapshot Firecracker (deux fichiers : état et mémoire), puis clone. Itérations racontées :
  1. copie brute de la mémoire : environ 1 s par Go pour sauver, autant pour copier ; estimation d'un fork : pause 16 ms, sauvegarde 4 s, copie 6 s, démarrage 300 ms, soit environ 10 s ;
  2. sauvegarde accélérée : `mmap` avec `MAP_SHARED` sur le fichier mémoire, le noyau écrit en fond, la sauvegarde finale ne synchronise que peu de choses ; de 8-12 s à 30-100 ms ;
  3. copy-on-write sur disque et mémoire : plus de 90 % des données d'un clone sont inchangées ; copie de plusieurs secondes à environ 50 ms.
- *Chiffres finaux* (même article) : pause 16 ms, sauvegarde 100 ms, copie des fichiers mémoire et disque 800 ms, démarrage 400 ms, total sous 2 s. Tableau de démarrage d'un projet Next.js : 132,2 s sans cache, 48,4 s avec `node_modules`, 22,2 s avec cache de build, **0,6 s avec snapshot mémoire**. Une reprise n'a besoin que de 300-400 Mo de RAM car la plupart des VM lisent moins de 1 Go après reprise **[doc, mesures du fournisseur]**.
- *Questions que l'article laisse ouvertes* : réseau et IP dupliqués entre clones, XFS qui se fragmente sous écritures aléatoires, appels d'API séquentiels.
- *Leçon pour fire2* : (a) le goulot d'un snapshot est d'abord l'**écriture de la RAM** ; (b) le coût d'un clone doit dépendre des pages modifiées, pas de la taille de la VM ; (c) l'IP dupliquée n'est pas résolue par l'article, il faut la traiter à part (doc Firecracker, section 3).

### 2.2 Fly.io (Machines, Sprites)

Page lue : [« The Design & Implementation of Sprites »](https://fly.io/blog/design-and-implementation/). La page `fly.io/blog/sprites/` répond 404.

- *Problème* : les Fly Machines sont des conteneurs OCI repackagés en micro-VM KVM ; démarrer est quasi instantané, mais `create` peut dépasser une minute (téléchargement et décompression de l'image) **[doc]**.
- *Solution Sprites* : (1) pas d'image utilisateur, un conteneur standard connu d'avance de chaque worker, et des Sprites « vides » préparés en réserve ; (2) l'état durable vit dans un stockage objet compatible S3, le NVMe local est un cache en lecture jetable, modèle JuiceFS avec métadonnées SQLite sauvegardées par Litestream ; checkpoint et restauration ne déplacent que des métadonnées ; (3) orchestration « à l'envers » : le code utilisateur tourne dans un conteneur interne, la VM garde ses services d'orchestration à la racine.
- *Chiffres* : création en 1 à 2 s, disque racine de 100 Go facturé aux blocs écrits **[doc]**.
- *Compromis avoués* : un disque sur stockage objet est trop lent pour un Postgres de production ; un volume NVMe attaché perd les données si l'hôte tombe et lie la charge à l'hôte (la migration a pris environ trois ans **[doc]**).
- *Leçon pour fire2* : **ne pas copier le stockage objet** (trop de pièces pour un seul mainteneur). Retenir : « rendre la création assez rapide pour ne rien préallouer », et checkpoint = opération de métadonnées. Fire2 est déjà sur dm-thin, dont les snapshots sont aussi des opérations de métadonnées **[déduction, voir section 3]**.

### 2.3 Replit (snapshots, bottomless storage)

Page lue : [« Inside Replit's Snapshot Engine »](https://frontier.replit.com/inside-replits-snapshot-engine/) (18/12/2025).

- *Problème* : un agent qui touche au code et aux bases peut faire des dégâts irréversibles.
- *Solution* : disque bloc virtuel via NBD, découpé en **blocs de 16 Mio** immuables stockés dans Google Cloud Storage, avec cache sur des serveurs proches des VM ; un **manifeste** liste les blocs d'une version ; **copier un disque = copier le manifeste** (temps constant). Checkpoint = copie du manifeste + commit Git. Une base Postgres tourne sur ce disque, donc le checkpoint inclut aussi la base **[doc]**.
- *Chiffre cité* : +8 points (72 % à 80 %) sur SWE-bench par échantillonnage parallèle, **rapporté d'ailleurs, pas mesuré par Replit** **[doc, de seconde main]**.
- *Leçon pour fire2* : réversibilité = primitive de sécurité pour un agent (ce que l'auteur appellera sans doute « annuler »). Le plus utile : un checkpoint doit couvrir **tout l'état** (fichiers, base, historique Git), et utiliser Git que le modèle connaît déjà. C'est une idée de produit : un snapshot de disque seul suffit pour une première version.

### 2.4 Cognition / Devin (otterlink, blockdiff)

Page lue : [« Blockdiff »](https://cognition.com/blog/blockdiff).

- *Problème* : démarrer et snapshoter des VM de Devin. Les snapshots de disque EC2 prenaient plus de 30 minutes ; leur hyperviseur `otterlink` démarre environ 10 fois plus vite qu'EC2 **[doc, mesure du fournisseur]**.
- *Solution* : snapshots incrémentaux de fichiers disque bruts, stockés sur XFS avec reflink. `blockdiff` lit les **cartes d'extents** (appel `FIEMAP`) de deux fichiers : deux blocs qui pointent vers le même bloc physique sont communs, **on compare des métadonnées, jamais le contenu**. Format `.bdiff` : en-tête avec magie, tailles, liste de plages, rempli à 4 Kio, puis les données différentes. Créer ou appliquer un snapshot écrit seulement l'en-tête et relie les blocs par copy-on-write.
- *Chiffres* : copie reflink d'une image de 128 Go : environ 8 ms, contre 24,5 s sans reflink ; un snapshot de 20 Go : environ 200 ms ; un diff par comparaison binaire de 128 Go : 30 à 60 s. Clients : environ 1 Go ajouté sur une base d'environ 15 Go ; snapshot de mise en veille d'environ 50 Mo **[doc, mesures du fournisseur]**.
- *Alternatives écartées* : OverlayFS (Docker bascule sur le pilote `vfs` : 17 fois plus de stockage, 6 fois plus lent), ZFS dans la VM ou sur l'hôte, qcow2 (leur hyperviseur ne lit que le raw).
- *Leçon pour fire2* : c'est la même famille que dm-thin : un snapshot de volume mince est une opération de métadonnées. **Vérifier** que le snapshot dm-thin d'un volume de VM en marche est cohérent (voir section 3 : pause + `sync` avant, ou arrêt d'écriture). La dernière phrase de l'article est une question ouverte honnête : « comment faire des snapshots mémoire incrémentaux efficaces ».

### 2.5 Modal (snapshots mémoire, gVisor)

Page lue : [« Memory Snapshots »](https://modal.com/blog/mem-snapshots) (28/01/2025).

- *Problème* : le démarrage à froid d'une fonction GPU sans serveur.
- *Solution* : checkpoint/restore de l'état complet d'un conteneur gVisor (mémoire, descripteurs de fichiers, processus), **sans état réseau ni état GPU**. Le système de fichiers est un OverlayFS dont la couche basse est servie par un serveur FUSE paresseux. Les pages mémoire sont dans un seul fichier de 100 Mio à 10 Gio, chargées en fond en donnant la priorité à celles qui bloquent un processus restauré.
- *Chiffres* : environ 2,5 fois plus rapide qu'un démarrage normal ; `import torch` fait 26 000 appels système et prend environ 5 s, contre 1,05 s en p50 avec restauration ; un exemple Stable Diffusion passe de 13 s à 3,5 s. **Goulots** : charger des centaines de milliers de pages de 4 Kio provoque des blocages CPU de jusqu'à 900 ms par seconde ; le débit de téléchargement attendu est d'environ 2 Gio/s mais la queue est plus lente **[doc, mesures du fournisseur]**.
- *Compromis* : les snapshots se **fragmentent par type d'hôte** : une instance AWS g6.12xlarge n'a pas l'instruction `pclmulqdq`, un snapshot pris ailleurs y déclenche une exception d'opcode invalide ; le programme invité doit tolérer des pauses, un changement d'IP et la réutilisation d'entropie ; repli sur un démarrage normal si la restauration échoue.
- *Leçon pour fire2* : (a) **noter le modèle de CPU** dans les métadonnées d'un snapshot et refuser de restaurer sur un hôte incompatible, avant d'essayer (Firecracker dit la même chose, 1.2) ; (b) prévoir le **repli** vers un démarrage à froid ; (c) précharger le fichier mémoire dans le cache de pages est une optimisation de faible coût.

### 2.6 Vercel Sandbox

Page lue : [« Optimizing Vercel Sandbox snapshots »](https://vercel.com/blog/optimizing-vercel-sandbox-snapshots). Les snapshots Vercel sont des snapshots **de système de fichiers**, pas de mémoire (changelog et docs, vus seulement dans des résultats de recherche **[incertain sur ce point précis]**).

- *Problème* : p75 de restauration supérieur à 40 s au départ (la performance n'avait pas été traitée).
- *Solution* : image disque brute compressée dans un format maison `.vhs` (un en-tête et un cadre par région allouée), stockée sur S3 ; téléchargement en plages parallèles (2 à 5 fois plus vite) ; décompression parallèle (2 à 4 fois) ; flux direct de S3 vers le décompresseur (encore 2 fois) ; cache LRU sur le NVMe local des machines, qui stocke l'image **déjà décompressée**.
- *Chiffres* : p75 de 40 s à moins de 1 s ; p95 de 50 s à environ 5 s (la légende du graphique dit « moins de 10 s », l'article est incohérent) ; environ 95 % de réussite du cache car les snapshots de base sont partagés **[doc, mesure du fournisseur]**.
- *Leçon* : (a) **un cache local de bases** vaut plus qu'un format malin ; (b) l'affinité cache-machine a été reportée par peur de la surcharge d'une machine ; (c) viser un chemin « à froid » assez rapide pour que le cache soit un bonus.

### 2.7 Cloudflare Sandbox et Containers

Page lue : [« Sandbox GA »](https://blog.cloudflare.com/sandbox-ga/).

- Idées de produit pertinentes pour un sandbox d'agent : **injection d'identifiants par un proxy de sortie** (l'agent ne détient jamais le secret), terminal PTY sur WebSocket avec tampon pour les reconnexions, contextes de code persistants, `waitForPort`/`waitForLog` à la place de `sleep`, surveillance de fichiers par SSE (inotify), snapshots de disque dans R2 avec auto-snapshot à la mise en veille et fork pour des agents parallèles. La mémoire vive est prévue pour plus tard **[doc]**.
- Chiffre : démarrer, cloner `axios` et lancer `npm install` prend environ 30 s ; la restauration d'une sauvegarde environ 2 s **[doc, mesure du fournisseur]**.
- *Leçon pour fire2* : le gain d'un snapshot de **disque** est déjà de l'ordre de 15 fois sur un cas d'agent typique. La mémoire vive vient après.

### 2.8 AWS Lambda (SnapStart, chargement de conteneurs à la demande)

Pages lues : [doc SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html) et l'article de l'USENIX ATC 2023 (Brooker et al., [PDF](https://www.usenix.org/system/files/atc23-brooker.pdf), lu après extraction texte).

- *SnapStart* : Lambda initialise la fonction **à la publication d'une version**, prend un snapshot Firecracker de la mémoire et du disque, le chiffre, le met en cache, et en garde plusieurs copies ; les nouvelles instances reprennent depuis ce snapshot **[doc]**. La doc exige que le code gère l'**unicité** (identifiants, secrets, entropie générés avant le snapshot) et les **connexions réseau** (non garanties après reprise). Des points de crochets (« runtime hooks ») avant et après snapshot existent ([page SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)) **[doc]**.
- *Article ATC 2023* : fonctions en conteneur jusqu'à 10 Gio. Ils ont choisi un chargement **au niveau bloc** (virtio-blk vers un FUSE local) plutôt qu'au niveau fichier, pour réduire la surface d'attaque ; chunks fixes de **512 Kio** ; seuls **6,4 % des données** d'un conteneur sont lues au démarrage en moyenne ; **80 %** des fonctions téléversées ne produisent aucun chunk nouveau (re-déploiements) ; chiffrement convergent pour dédupliquer sans partager de clé ; cache à trois niveaux (local au worker, partagé par zone, origine S3) ; hit rate médian du cache local 67 %, du cache de zone 99,9 % ; latence médiane côté client du cache de zone 500 µs, p99,9 4 ms. Leur implémentation FUSE a été remplacée par **userfaultfd + mmap** pour les pages **[doc, mesure de l'auteur]**.
- *Leçon pour fire2* : (a) les trois niveaux de cache et le chiffrement convergent sont conçus pour des millions de clients, **ne pas copier** ; (b) **retenir** : chunks de taille fixe pour dédupliquer, « seulement une petite partie des données sert au démarrage » (justifie la restauration paresseuse), et l'unicité comme problème de première classe.

### 2.9 Loophole Labs (drafter, Silo)

Pas d'article lu sur leur blog. Lu : le README de [drafter](https://github.com/loopholelabs/drafter/blob/c963a0e4938cd9409176b7b1c780e498dc0bbc61/README.md) (commit du 22/09/2025).

- *Problème* : migrer des VM entre machines hétérogènes, sans virtualisation matérielle côté cible.
- *Solution annoncée* : fork de Firecracker pour la migration à chaud, patches PVM pour tourner sans KVM, stratégie hybride pré-copie et post-copie, disque migré par NBD ; un agent vsock prévient les applications avant et après suspension.
- *Chiffres annoncés* : migrations sous 100 ms dans un même centre de données, environ 500 ms Europe vers Amérique du Nord **[doc, README du projet]**.
- *Leçon* : (a) l'**agent invité qui reçoit un signal avant/après suspend** est un motif commun avec SnapStart ; fire2 a déjà un agent en PID 1, c'est l'endroit naturel ; (b) AGPL : ne pas copier de code. Migration à chaud entre machines : coûteuse, hors périmètre.

### 2.10 Morph

Page lue : [annonce Infinibranch](https://cloud.morph.so/docs/blog/authors/morph-team) (19/11/2024) : **aucun chiffre, aucun détail technique**. Les « moins de 250 ms » viennent de résultats de recherche **[incertain, marketing]**. Aucune leçon technique ne s'en tire. Ce qui reste : le modèle **snapshot, branch (n copies) et restore** est devenu un vocabulaire de produit pour les agents. À l'échelle de fire2, un `fork` de sandbox est une conséquence naturelle des snapshots, pas une fonctionnalité à part.

### 2.11 Unikraft Cloud

Page lue : [unikraft.com/how-it-works](https://unikraft.com/how-it-works).

- *Revendications* : démarrage à froid de 10 ms jusqu'au premier octet ; plus de 100 000 microVM sur un serveur ; Firecracker modifié ; l'application s'initialise, un snapshot est pris, puis mise à zéro et reprise depuis le snapshot ; proxy réactif qui met la requête en attente, démarre l'instance, puis la transmet ; un registre OCI par hôte **[doc, marketing, aucune méthode donnée]**.
- *Leçon* : le **proxy qui garde la requête pendant la reprise** est un bon motif (la reprise automatique à la première requête) mais ne s'applique que si fire2 sert du HTTP. Un « 99 % moins cher » sans méthodologie ne se cite pas.

### 2.12 Blaxel (standby)

Page lue : [« How to keep sandboxes warm »](https://blaxel.ai/blog/how-to-keep-sandbox-warm). Attention : la page attribue le chiffre « reprise sous 25 ms, veille après 15 s sans trafic réseau » à un autre produit nommé dans le texte (Baseten Sandboxes), pas explicitement à Blaxel. Je ne retiens donc **aucun** chiffre de reprise de Blaxel. **[incertain]**

- *Ce que la page apporte, indépendamment du fournisseur* : un `mmap` du fichier mémoire accélère la restauration mais **impose de garder le fichier** pendant toute la vie de l'instance (même contrainte que Firecracker et Cloud Hypervisor) ; la **veille déclenchée par l'inactivité réseau** est un meilleur critère qu'un délai fixe ; mesurer p50, p90 et p99 de reprise **et** le temps jusqu'à la première réponse utile (les fautes de page après reprise peuvent coûter plus que la reprise) ; la veille n'est pas un stockage durable.
- *Leçon* : mesurer **le premier appel après reprise**, pas seulement la reprise.

### 2.13 Browserbase

Page lue : [« What is Firecracker »](https://browserbase.com/blog/what-is-firecracker). Contenu technique : voir 1.2. Autres points : les secrets doivent être injectés par un **proxy de sortie côté hôte**, l'invité ne voit que des marqueurs ; choisir l'isolation selon la confiance (conteneur pour du code de confiance, gVisor pour du code non fiable à démarrage rapide, Firecracker pour du code non fiable qui exige un vrai noyau) **[doc, avis de l'auteur]**.

### 2.14 Cursor (agents cloud)

Page lue : [« What we've learned building cloud agents »](https://cursor.com/blog/cloud-agent-lessons).

- Chaque agent a sa VM avec son environnement ; l'équipe liste parmi les besoins d'infrastructure : **hiberner et reprendre** les VM entre les messages, **checkpoint, restauration et fork** des images de VM ; plus de 40 % des PR internes de Cursor viennent d'agents cloud ; ils sont passés à Temporal pour l'exécution durable (premier « 9 » de fiabilité, puis deux 9) ; l'état de la machine, la boucle d'agent et l'état de conversation sont séparés **[doc]**.
- La page de sécurité de Cursor redirige vers un autre domaine (docs.grok.com) : je n'en retiens que ce qui se recoupe, c'est-à-dire des micro-VM Firecracker, une hibernation puis suppression des VM inactives, des snapshots stockés à part et expirant après 30 jours d'inactivité, et des secrets injectés par proxy de sortie **[incertain : source de provenance trouble]**.
- *Leçon pour fire2* : la **boucle de l'agent, la VM et la conversation doivent être découplées**. C'est le choix de fire2 (un acteur par sandbox, VM qui survit au worker via le shim). Un orchestrateur de workflow (Temporal) est de l'infrastructure en plus : **ne pas copier**.

### 2.15 OpenAI (Codex cloud) et Anthropic (Claude Code)

Pages lues : [Codex, accès Internet](https://learn.chatgpt.com/docs/cloud/internet-access) (version « Legacy »), [Anthropic, « Claude Code sandboxing »](https://www.anthropic.com/engineering/claude-code-sandboxing).

- *Codex* : deux phases ; le **script d'installation tourne avec Internet**, la phase agent **sans Internet par défaut** ; accès par environnement, liste blanche de domaines, méthodes HTTP limitables à GET/HEAD/OPTIONS ; les secrets sont disponibles seulement pendant l'installation (la page lue ne le dit pas, c'est un résumé de recherche **[incertain]**) **[doc]**.
- *Anthropic* : deux frontières nécessaires, système de fichiers **et** réseau ; en local, `bubblewrap` (Linux) et `seatbelt` (macOS) ; le trafic sort par un socket Unix vers un proxy hors du sandbox qui applique la liste de domaines ; dans le cloud, les identifiants git ne sont **jamais** dans le sandbox, un proxy git vérifie la branche cible et ajoute le vrai jeton. Les invites de permission ont baissé de 84 % en interne **[doc, mesure du fournisseur]**.
- *Leçon pour fire2* : la **politique réseau** est une fonctionnalité de sécurité de premier plan, pas seulement de la connectivité. Quand le réseau arrive, prévoir tout de suite : sortie refusée par défaut, liste blanche de domaines, et proxy de sortie qui porte les secrets. E2B fait déjà un pare-feu nftables par sandbox et des listes autorisées/interdites par SNI/Host ([README e2b-infra:45](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/README.md)) **[doc]**.

### 2.16 Pages non lues

Je n'ai pas lu d'article d'ingénierie de Blaxel autre que celui-ci, ni de Browserbase autre que celui-ci, ni de Fly.io sur les Machines, ni de Modal sur ses Sandboxes, ni de Vercel au-delà d'un article, ni le blog de Loophole. Les trois premières lectures de CodeSandbox sont partielles (2.1). Un travail ultérieur pourrait les reprendre avec un navigateur normal.

## 3. Ce que ça change pour fire2

Le sujet de snapshot est celui que l'auteur code lui-même : voici donc des **notions, questions et pièges**, pas une séquence d'appels.

### 3.1 Où fire2 en est (code)

- L'interface `vm` a Create, Stop, Wait, State, Exec, Cleanup, **aucun verbe de snapshot** [internal/packages/sandboxmgr/vm.go:18-35](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L18-L35).
- `VMConfig` reprend le format `--config-file` de Firecracker, avec amorçage, disques, machine, vsock [internal/packages/runtime/client.go:204-209](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L204-L209). Le couplage à Firecracker est confiné à `runtime` et `shim`.
- `docs/ARCHITECTURE.md:47` note déjà le piège : `RLIMIT_FSIZE` à 64 Mio ; un snapshot écrit un fichier mémoire de la taille de la RAM depuis l'intérieur du jail et **tuerait la VM par SIGXFSZ** : [docs/ARCHITECTURE.md:47](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47).
- Le jail met un répertoire par VM, `0700`, propriétaire différent par VM (même fichier, ligne 49). **Un clone aura besoin d'un fichier mémoire lisible par plusieurs UID** : question de conception à trancher, pas à copier.

### 3.2 À copier

| Idée | Source | Pourquoi |
|---|---|---|
| `MAP_PRIVATE` du fichier mémoire pour la restauration | Firecracker, CH `copyonwrite`, CodeSandbox | rien à copier au départ, partage du cache de pages entre clones |
| Noter VMM, version, modèle de CPU, noyau dans les métadonnées d'un snapshot | Modal (fragmentation par hôte), Firecracker (compatibilité), CH (n-2) | refuser tôt vaut mieux qu'un crash opaque |
| Repli sur démarrage à froid si la restauration échoue | Modal | disponibilité |
| Un agent invité qui reçoit « avant snapshot » et « après restauration » | SnapStart (hooks), Loophole (agent vsock), Modal (`snap=True/False`) | unicité, reconnexions |
| Cache local des bases | Vercel (95 % de réussite), Lambda | le plus gros gain mesuré pour un coût faible |
| Politique réseau stricte et proxy de sortie pour les secrets | Codex, Anthropic, Cloudflare, Browserbase | menace propre à l'agent |
| Mesurer le premier appel après reprise | Blaxel (page), Modal | la reprise seule ment |

### 3.3 À simplifier

- **Un seul niveau de stockage** : le disque local de la machine, pas d'objet distant (Fly, Replit, Vercel).
- **Snapshots d'abord sur la même machine**, restauration ailleurs plus tard (voir questions ouvertes).
- **Pas de compression** au début : Vercel l'a ajoutée parce que ses images font plusieurs Go sur S3 ; un hôte local n'a pas ce problème.

### 3.4 À ne pas copier

- Cache à trois niveaux, chiffrement convergent, erasure coding de Lambda : taille de problème sans rapport.
- Stockage objet comme racine du disque (Sprites, Replit) : une dépendance et une classe de pannes de plus.
- Temporal comme orchestrateur (Cursor) : fire2 a déjà River sur PostgreSQL.
- Le chargement paresseux de **tout le noyau** de gVisor : fire2 veut un vrai noyau Linux.
- Un fork de Firecracker (Loophole, AGPL) pour la migration à chaud.
- Les chiffres de marketing (« 10 ms », « 25 ms », « 99 % moins cher ») comme objectifs.

### 3.5 Pistes pour écrire les snapshots soi-même (notions, pas solution)

Questions à se poser, dans l'ordre :

1. **Que contient un snapshot ?** Lire dans la doc Firecracker ce qui est sauvé (état des appareils, vCPU, mémoire) et ce qui ne l'est pas (disque, TAP, socket vsock). Qui possède chacun de ces morceaux dans fire2 ?
2. **Quel disque correspond à quelle mémoire ?** Une mémoire restaurée sur un disque différent corrompt le système de fichiers. Notion à étudier : cohérence entre l'état invité et le périphérique bloc ; dm-thin sait faire un snapshot de volume ; Cognition (2.4) illustre l'idée « snapshot = métadonnées ».
3. **Restaurer sans copier la mémoire.** Comparer les deux modes de chargement de Firecracker : fichier mappé en privé ou gestionnaire userfaultfd. La doc `handling-page-faults-on-snapshot-resume.md` explique la différence. Quel est le coût de chacun pour 20 clones du même snapshot ?
4. **Clones : qu'est-ce qui doit changer ?** Identifiants, IP, adresse MAC, entropie. Lire `network-for-clones.md` et `random-for-clones.md` dans la doc Firecracker. Comment fire2 isole-t-il déjà ses VM (un netns chacune) ? Un clone peut-il garder la même IP dans son propre netns ?
5. **Unicité et temps.** Après restauration, l'horloge de l'invité a un trou. Firecracker présente un compteur de génération à VMClock/VMGenID (snapshot-support.md, autour de la ligne 726). Que fait votre agent à la reprise ?
6. **Que se passe-t-il pendant la pause ?** Les appels `exec` en cours, les connexions vsock (réinitialisées à la restauration, doc Firecracker, ligne 756), le shim qui survit au worker.
7. **Limites système.** `RLIMIT_FSIZE` du jail (déjà noté), et l'espace disque : un snapshot fait la taille de la RAM.
8. **Où vit un snapshot dans le modèle de données ?** Il faut un identifiant, une version du VMM, une taille, un état (en cours, prêt, invalide). À rapprocher de `docs/state-divergence.md` : un snapshot interrompu est un état divergent.
9. **Comment tester ?** Pas de KVM sur ce poste de recherche, mais l'auteur en a (devbox). Un test à deux VM qui comptent chacune un compteur en mémoire : le test de CodeSandbox (un compteur qui continue après clonage) est le plus simple à imiter.

### 3.6 Sur l'ordre « réseau puis snapshots »

Constats sourcés, sans verdict :

- Firecracker enregistre les périphériques réseau avec **le nom du TAP**, et les clones auraient la même IP : il faut un netns par clone et traiter l'IP ([docs/snapshotting/network-for-clones.md:13-26](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L26)) **[code]**.
- La sécurité du réseau (sortie refusée par défaut, proxy) est le sujet principal d'OpenAI, Anthropic, Cloudflare (2.15).
- CodeSandbox, Cloudflare, Replit, Vercel, Cursor listent le snapshot comme leur primitive centrale.
- **[déduction]** : fire2 n'a que `lo` dans le netns. Un premier snapshot de VM **sans carte réseau** est plus simple : pas de question TAP ni IP. En revanche, sans réseau, un agent ne peut pas `git clone` ni `npm install`, donc le gain d'un snapshot est surtout pour des VM prêtes à l'emploi, ce qui demande aussi des images par langage. Un ordre défendable : (1) réseau minimal avec sortie filtrée, (2) snapshot de disque, (3) snapshot mémoire. Un autre aussi défendable : snapshot mémoire d'une VM sans réseau, puis réseau conçu en connaissant la contrainte de clonage. **Je ne tranche pas sur ces seules lectures** : voir la note de synthèse qui pondère avec d'autres documents.

## Incertitudes

- Deux articles CodeSandbox (userfaultfd, décompression mémoire) **non lus** (403 du site, aucune copie lisible). Les performances de leur restauration paresseuse ne sont donc pas documentées ici.
- Chiffres de plateformes fermées (Vercel, Replit, Cloudflare, Modal, Cognition, Unikraft) : mesures de leur fournisseur, non reproduites. Les « 25 ms » de Blaxel ne sont pas retenus (attribution ambiguë dans la page lue).
- Page de sécurité de Cursor : redirection vers un domaine tiers inattendu ; contenu recoupé avec d'autres sources seulement.
- Les graphiques de gVisor (surcoûts exacts) et le tableau d'overhead de la doc Firecracker n'ont pas été lus en chiffres.
- Niveau de support réel de la restauration `ondemand` de Cloud Hypervisor en production : lu dans la doc et le code, **non essayé** (pas de KVM sur ce poste).
- Je n'ai pas lu le code de Firecracker de bout en bout pour ce document : les affirmations sur ses snapshots viennent de ses docs.
- Cloud Hypervisor : « Kata utilise CH par défaut dans la plupart des déploiements » vient d'un article de vendeur (Northflank), non confirmé par la doc de Kata lue.

## Sources

Dépôts épinglés (`/home/camil/dev/_fire2-sources/`) :
- [cloud-hypervisor @ cbbffa10](https://github.com/cloud-hypervisor/cloud-hypervisor/tree/cbbffa10c0f2d0dc05b9feeaa6e4cc96fbba2cb6) : `docs/snapshot_restore.md`, `live_migration.md`, `hotplug.md`, `fs.md`, `vfio.md`, `threat-model.md`, `vmm/src/uffd.rs`, `vmm/src/lib.rs`, `vmm/src/vm.rs`, `vmm/src/guest_memory_delta.rs`, `vmm/src/migration/mod.rs`.
- [firecracker @ 4c435562](https://github.com/firecracker-microvm/firecracker/tree/4c4355622379786165d92128ee3c452cc8362fd1) : `docs/snapshotting/*`, `device-hotplug.md`, `device-passthrough.md`, `memory-hotplug.md`, `nitro-sandboxes/README.md`.
- [drafter @ c963a0e4](https://github.com/loopholelabs/drafter/tree/c963a0e4938cd9409176b7b1c780e498dc0bbc61) : README.
- [fire2 @ 3ab2f456](https://github.com/Nallanos/fire2/tree/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7) (lecture seule) : `internal/packages/sandboxmgr/vm.go`, `internal/packages/runtime/client.go`, `docs/ARCHITECTURE.md`.
- [e2b-infra @ 17530141](https://github.com/e2b-dev/infra/tree/17530141eaf09b873dd3fe0707398891fb44c063) : README.
- microsandbox : README (mention de libkrun).

Pages web lues (23/12/2026) : [CodeSandbox sur dev.to](https://dev.to/codesandboxio/how-we-clone-a-running-vm-in-2-seconds-39m3), [Fly.io Sprites](https://fly.io/blog/design-and-implementation/), [Modal](https://modal.com/blog/mem-snapshots), [Cognition](https://cognition.com/blog/blockdiff), [Replit](https://frontier.replit.com/inside-replits-snapshot-engine/), [Lambda ATC'23](https://www.usenix.org/system/files/atc23-brooker.pdf), [SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html), [Cloudflare](https://blog.cloudflare.com/sandbox-ga/), [Vercel](https://vercel.com/blog/optimizing-vercel-sandbox-snapshots), [Unikraft](https://unikraft.com/how-it-works), [Blaxel](https://blaxel.ai/blog/how-to-keep-sandbox-warm), [Browserbase](https://browserbase.com/blog/what-is-firecracker), [Morph](https://cloud.morph.so/docs/blog/authors/morph-team), [Cursor](https://cursor.com/blog/cloud-agent-lessons), [OpenAI Codex](https://learn.chatgpt.com/docs/cloud/internet-access), [Anthropic](https://www.anthropic.com/engineering/claude-code-sandboxing), [libkrun](https://raw.githubusercontent.com/containers/libkrun/main/README.md), [QEMU microvm](https://www.qemu.org/docs/master/system/i386/microvm.html), [gVisor sécurité](https://gvisor.dev/docs/architecture_guide/security/), [gVisor performance](https://gvisor.dev/docs/architecture_guide/performance/), [Kata](https://raw.githubusercontent.com/kata-containers/kata-containers/main/docs/design/architecture/README.md), [Northflank](https://northflank.com/blog/firecracker-vs-cloud-hypervisor).
