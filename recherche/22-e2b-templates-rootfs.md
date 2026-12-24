# E2B : templates, construction du rootfs, noyaux, versions

Date : 2026-12-23. Sources épinglées : e2b-infra `1753014`, e2b-sdk `3740c66`, fire2 `3ab2f45`, firecracker `4c43556`.
Étiquettes : [code] lu dans le code, [doc] documentation, [déduction] conclusion de ma lecture, [incertain] non confirmé.
Base des permalinks e2b-infra : `https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/`

## En bref

- E2B ne construit pas son rootfs avec Docker. Il tire l'image OCI avec go-containerregistry, la décompresse sur l'hôte dans un fichier ext4 (loop mount, rsync, root obligatoire), puis démarre une première microVM "de provisioning" qui installe systemd, ssh et l'agent `envd` avec le gestionnaire de paquets de la distribution. [code]
- Un template est une pile de couches. Chaque étape (`RUN`, `COPY`, `ENV`...) donne un snapshot (mémoire + disque), indexé par un hash. Les snapshots sont la base du cache et du démarrage rapide. La dernière couche lance la commande de démarrage, attend la commande « ready », puis fige la VM. [code]
- Le noyau est un noyau Amazon Linux microvm 6.1.x, sans modules, sans PCI, avec overlayfs, netfilter, bridge, veth, namespaces et cgroups intégrés : c'est ce qui permet Docker dans la VM. [code]
- Les versions de noyau et de Firecracker sont des chaînes dans des feature flags (LaunchDarkly, mais sans clé LaunchDarkly les flags retombent sur leur valeur par défaut, elle-même surchargeable par variable d'environnement) ; chaque template enregistre les versions avec lesquelles il a été construit. [code]
- Firecracker amont sait faire du discard virtio-blk depuis la 1.17 (opt-in, moteur `Sync`) : fire2 est en 1.16.1, donc sans. [code] La 1.16 n'est plus supportée depuis le 2026-12-03 et la 1.19.0 est sortie le 16/12/2026 (tag) et le 17/12 (page de release). Décision : viser 1.19.0, repli 1.18.0 (D7 de [83](83-architecture-cible.md)). Le format de snapshot change presque à chaque version (10 en 1.16.1, 11 en 1.16.2, 12 en 1.17, 13 en 1.19.0, 14 sur `main`) : un snapshot ne se reprend qu'avec un binaire compatible. Monter de version avant d'écrire le premier snapshot ne coûte presque rien (§6.1). [code]
- La politique de noyau de Firecracker donne 6.1 comme fin de support minimale au 2026-09-02 (déjà passée) et 6.18 jusqu'en 2028-06-01 : un noyau 6.18 est le choix prudent pour fire2, pas le 6.1 d'E2B, à condition de monter en Firecracker 1.19 (validé par la CI depuis la 1.17.0, §5.2). [doc] On l'obtient sans compiler : Firecracker publie dans un bucket public un `vmlinux-6.18.65` et sa config. Le script moby `check-config.sh`, lancé sur cette config, ne trouve de manque que pour IPVS et la table netfilter `raw` (§5.1). [code] / [mesure ici]
- Disque d'un sandbox chez E2B : un fichier creux par sandbox, posé au-dessus du rootfs du template en lecture seule, présenté à Firecracker comme `/dev/nbdN`. À la pause, seuls les blocs modifiés partent dans un diff de 4 Kio, et un « header » dit quelle plage vient de quel build (§9). C'est le modèle que fire2 doit comparer à son dm-thin avant de coder les snapshots disque. [code]
- Chaîne OCI vers ext4 sans root, exécutée ici : `crane export` (3,8 s pour ubuntu:24.04) puis `tar` (0,5 s) puis `mke2fs -d` (0,7 s). Elle donne de mauvais propriétaires, qu'on corrige avec `debugfs` (1,6 s pour 3 442 entrées). Une image OCI n'a ni systemd, ni init, ni outils de dev, ni `resolv.conf` rempli (§12.2). [mesure ici]
- fire2 : un seul rootfs, fabriqué sans root par `install-agent.sh`. Le champ `runtime` ne change rien au disque. C'est une bonne base : la route la moins chère est une seule image Ubuntu de dev bien faite.
- Le fork Firecracker d'E2B ajoute des API mémoire pour les snapshots incrémentaux, memfd et le discard ; ses lignes récentes sont privées (§6). [mesure tierce] / [incertain]
- À ne pas copier : le montage loop + rsync sur l'hôte, le provisioning multi-distribution, les feature flags, le cache objet distant.

## 1. Du Dockerfile ou de l'image à un rootfs ext4

Le constructeur de template est côté client (SDK). Le serveur ne voit que `fromImage` ou `fromTemplate`, des étapes et une commande de démarrage. [code]

- Image de base par défaut : `e2bdev/base` [sdk `packages/js-sdk/src/template/index.ts:73`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/template/index.ts#L73).
- `fromDockerfile` est analysé dans le SDK : les Dockerfile multi-stage sont refusés, `EXPOSE` et `VOLUME` sont ignorés, `CMD`/`ENTRYPOINT` deviennent la commande de démarrage [sdk `dockerfileParser.ts:244`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/template/dockerfileParser.ts#L244). [code]
- Le serveur n'a pas de démon Docker dans le chemin de build ; la doc de référence le dit ("no Docker daemon is involved") `embed/docs/REFERENCE.md:343-360`. [doc]

Flux de la couche de base (phase `base`) :

```
image OCI (registre)
   |  Pull go-containerregistry, plateforme linux/<arch>      oci.go:255
   v
+ 2 couches synthétiques ajoutées à l'image                   rootfs.go:226
  (envd, busybox x2, provision.sh, rcS, inittab, unités systemd, preset)
   |
   v
mkfs.ext4 à la taille MAX (25000 Mo par défaut)               ext4.go:57
   |  loop mount sur l'HÔTE (root)
   v
chaque couche OCI décompressée en parallèle (chrootarchive,
format whiteout overlayfs) -> overlayfs -> rsync -aH           oci.go:547-551, 532
   |
   v
e2fsck, resize2fs -M (réduire au minimum), e2fsck             oci.go:360-375 (Shrink : ext4.go:199)
   |  (un premier agrandissement a déjà lieu ici : rootfs.go:202)
   v
VM de provisioning (init = busybox) installe systemd, ssh, envd
   |  résultat : ligne "E2B_PROVISIONING_EXIT:<code>"          rootfs.go:91
   v
agrandir pour avoir DiskSizeMB d'espace LIBRE, e2fsck           provision.go:213
   v
cold boot de la couche -> snapshot -> couches suivantes
```

Points précis :

- `createExport` (appelé par `ToExt4` via `ExtractToExt4`, [oci.go:547](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/oci/oci.go#L547)) décompresse les couches en parallèle, dans l'ordre inverse, pour le montage overlayfs. [code]
- `mkfs.ext4` : fonctionnalités `^64bit,^dir_nlink,ext_attr,extent,extra_isize,filetype,flex_bg,huge_file,large_file,sparse_super2` en plus des défauts de mkfs (journal, `metadata_csum`, `resize_inode`...), plus `inline_data` si le flag `build-ext4-inline-data` est actif (vrai par défaut, `flags.go:984`) ; options `-m 0 -i 4096` [ext4.go:57](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/filesystem/ext4.go#L57). Les blocs réservés à root sont réglés ensuite (`tune2fs -r`, flag à 256 Mo, `ext4.go:401`) [flags.go:1120](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L1120). [code]
- La taille maximale du rootfs de base est un flag, 25000 Mo [flags.go:1096](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L1096). [code]
- Le montage overlayfs sur l'hôte utilise `fsopen/fsconfig` et demande un noyau hôte 6.8 ou plus (commentaire d'`ext4.go:345`, fonction `MountOverlayFS` ligne 347). Le besoin de root vient de `mount -o loop` (`ext4.go:105`) et de ce montage overlayfs. [code] / [déduction]
- Seule la variable d'environnement de l'image est lue (`oci.ParseEnvs`, `oci.go:419`) ; `CMD`, `USER`, `WORKDIR` de l'image ne servent pas. [code]
- Registres : auth générique, ECR, GCP, et un miroir Docker Hub optionnel pour les images publiques (`oci.go:266`). [code] Le choix du fournisseur d'authentification est dans [`auth/auth.go:21`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/oci/auth/auth.go#L21) (fichiers `general.go`, `aws.go`, `gcp.go`). Le téléchargement des couches reprend là où il s'est arrêté après une coupure (`NewResumingTransport`, flag `base-image-layer-download-resume`, vrai par défaut, [flags.go:1100](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L1100)). Le « proxy mTLS du registre » existe : le téléchargeur peut passer par un proxy HTTP dont le premier saut est en TLS mutuel (`NewProxyTransport` et `WithProxy`, [oci.go:165](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/oci/oci.go#L165) et [:218](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/oci/oci.go#L218)). Une panne du proxy a sa propre erreur (`ErrRegistryProxyUnavailable`, [oci.go:45-48](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/oci/oci.go#L45)). Le but n'est écrit nulle part ; je suppose qu'il sert à contrôler la sortie réseau des builds d'images d'inconnus. Sans objet pour fire2, qui ne tire que des images choisies par son auteur. [code] / [incertain : but]
- Images « managed » (`managedImage`) : la source est une fabrique de `BaseSource` fournie par l'édition qui lance l'orchestrateur (`Options.BaseSources`, [factories/run.go:312](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/run.go#L312)). Aucune n'est enregistrée dans ce dépôt, et une telle construction refuse toute étape, commande de démarrage ou taille ([server/create_template.go:54-70](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/server/create_template.go#L54)). Rien à reprendre pour fire2. [code]
- `/etc/resolv.conf`, `/etc/hostname` et `/etc/hosts` ne viennent pas de l'image : les deux couches synthétiques ajoutées après les couches de l'image les écrivent (`files/resolv.conf.tpl` : `nameserver 8.8.8.8` ; nom d'hôte `e2b.local`, `templates.go:57`). Une image exportée contient des placeholders : mesuré ici sur `ubuntu:24.04`, `etc/resolv.conf` et `etc/hosts` font 0 octet, `etc/hostname` vaut `localhost.localdomain`, `etc/fstab` n'a qu'un commentaire. Docker les remplit à l'exécution, un export ne le fait pas. [code] / [mesure ici]

## 2. Boot de provisioning : installer envd et le système

La première VM démarre avec `init=/usr/bin/init`, une copie de busybox (`BusyBoxInitPath`, [rootfs.go:84](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/rootfs.go#L84)). Chaîne : `/etc/inittab` -> `rcS` (monte proc, sys, dev, tmp, run) -> `e2b-provision-runner` -> `provision.sh`. [code]

- `provision.sh` est écrit pour le shell POSIX et choisit un profil selon `ID` de `/etc/os-release`. Il installe systemd, openssh, sudo, chrony, socat, curl, ca-certificates, fuse3, iptables, git, nfs-common, nftables, jq, iproute2. Il masque des unités (`serial-getty@ttyS0`, `systemd-networkd-wait-online`, `systemd-firstboot`, `chrony-wait`...), active `envd`, supprime `/etc/machine-id`, et relie `/usr/sbin/init` au vrai init ; le bloc de masquage et d'activation vient de `distro/init.go:26-71`, injecté dans le script. fire2 masque une liste voisine (`rootfs/masked-units`). [code]
- Le gestionnaire de paquets tourne donc dans la VM, avec accès internet, pas sur l'hôte. Délai maximal : 5 minutes [provision.go:40](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/base/provision.go#L40). [code]
- Profils de distribution (`distro/distro.go`) : debian/ubuntu, famille rhel (fedora, centos, rocky, almalinux), tencentos, arch, alpine (OpenRC), nixos (image pré-faite). Les IDs `rhel`, `ol`, `amzn` sont rejetés (noyau E2B sans modules, ni kABI ni SELinux). [code]
- Le journal de la VM porte le résultat : `E2B_PROVISIONING_EXIT:<code>` ([rootfs.go:91](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/rootfs.go#L91)). En cas d'échec, les 30 dernières lignes sont renvoyées (`provision.go:111`). [code]
- Le rollout d'un nouveau `provision.sh` : changer le flag `build-provision-version` et la version d'envd (`provision.md`). [doc]

Installation d'`envd` : binaire à `/usr/bin/envd` [paths.go:9](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/paths.go#L9), unité `envd.service` (priorité `Nice -20`, `OOMScoreAdjust -1000`, `GOMEMLIMIT` = min(RAM/2, 512 Mio), `MemoryMin`/`MemoryLow`), activée par un preset `00-e2b.preset`, un lien symbolique et `systemctl enable` (triple sécurité, car `preset-all` de RHEL la désactiverait). Sur une couche déjà en cache, envd est remplacé sur place : copie dans `/tmp`, `mv`, `systemctl restart envd` (`layer_executor.go:186`). Le build attend envd au plus 60 s. [code]

Nom d'hôte du guest : `e2b.local` [templates.go:57](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/templates.go#L57). [code]

### Réseau du guest : ce qui est fixé au build, ce qui l'est au boot

- Au boot, le noyau reçoit `ip=<ip invité>::<passerelle>:<masque>:instance:<interface>:off:<champ final>` ([fc/process.go:605](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L605)). Le dernier champ est le DNS selon la syntaxe du noyau, mais le code y met le nom du TAP, pas une adresse : le DNS ne vient donc pas de là. [code] / [incertain : intention]
- Le DNS du guest vient du fichier `/etc/resolv.conf` écrit dans l'image (`nameserver 8.8.8.8`). Le champ `dnsServers` de l'API ne change que ce que le pare-feu laisse passer, pas ce fichier (commentaire de [api.gen.go:2464](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/api/api.gen.go#L2464)). [code]
- `chattr +i /etc/resolv.conf` n'est pas un réglage durable : le script de provisioning le pose en tête (`provision.sh:10`) pour que les gestionnaires de paquets ne le réécrivent pas, et le retire à la fin (`provision.sh:166`). Le guest final a un fichier normal. [code]
- Tous les sandboxes ont la même adresse invité, `169.254.0.21` ([network/slot.go:280](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L280)), interface `eth0` côté invité, et le TAP porte un nom constant. L'hôte traduit par SNAT/DNAT (`network.go:280-285`). C'est ce qui permet de reprendre un snapshot dans n'importe quel emplacement réseau. Firecracker le dit pour les clones : il sauve les noms de TAP et rend la même IP à l'invité, donc un netns par VM avec le même nom de TAP suffit ([network-for-clones.md:14-20](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L14)). [code] / [doc]
- Les appels de l'orchestrateur vers envd passent par le vsock quand le flag `envd-vsock-transport` est actif, avec repli sur `http://<ip>:49983` ([envd_vsock.go:26-29](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/envd_vsock.go#L26)). Le réseau n'est donc pas nécessaire pour parler à l'agent, seulement pour le trafic de l'utilisateur. fire2 fait déjà pareil (vsock 1024). [code]

Pour l'ordre « réseau puis snapshots » : le lien avec les templates est l'adresse invité. Si fire2 choisit au moment du réseau une IP et un nom de TAP identiques pour toutes les VM (un netns par VM existe déjà), un snapshot se reprend sur n'importe quel worker sans retoucher le réseau du guest. Si chaque VM a sa propre IP, il faudra la changer à la reprise. À trancher pendant l'étape réseau, pas après. [déduction]

## 3. Phases, commande de démarrage et "ready check"

La liste des phases est construite dans `runBuild` [builder.go:452](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/builder.go#L452) :

| Ordre | Phase | Rôle |
|---|---|---|
| 1 | base | rootfs depuis l'image, provisioning, premier snapshot |
| 2 | user | utilisateur (templates V2 et plus) |
| 3 | steps | une couche par `RUN`/`COPY`/`ENV`/`USER`/`WORKDIR` |
| 4 | ensurefreedisk | espace libre cible, si le flag est actif (faux par défaut) |
| 5 | finalize | `configure.sh`, commande de démarrage, ready, snapshot final |
| 6 | optimize | collecte de la liste de pages à précharger |

Finalize [code] :

1. Redémarrage à froid de la VM (nouveau fichier mémoire propre).
2. `configure.sh` en root : crée `/.e2b`, l'utilisateur `user` avec sudo sans mot de passe (`NOPASSWD`), `chmod -R 777` sur `/usr/local` et `/code` (`phases/finalize/configure.sh`).
3. La commande de démarrage part en asynchrone ; la commande ready est relancée toutes les 2 s, délai total 10 minutes.
4. Commande ready par défaut : `sleep 20` s'il y a une commande de démarrage sans ready, `sleep 0` s'il n'y a ni l'un ni l'autre (`finalize/builder.go:419-425` ; constantes [ready.go:19](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/finalize/ready.go#L19), `GetDefaultReadyCommand` ligne 77). Si la commande de démarrage se termine avant que ready réussisse, le template est considéré prêt (`ready.go:66-70`).
5. Le bundle de certificats CA est empaqueté, sync, pause, snapshot, envoi vers le stockage.

Helpers ready côté SDK : `waitForPort` (via `ss`), `waitForURL` (`curl`), `waitForProcess` (`pgrep`), `waitForFile`, `waitForTimeout` (`sleep`). [code] (`readycmd.ts`)

Optimize : reprend deux fois le snapshot final, relève les blocs mémoire touchés dans les deux exécutions, garde l'intersection comme "prefetch mapping" dans les métadonnées. Un échec est toléré : le build continue sans préchargement ([builder.go:140](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/optimize/builder.go#L140), [:160](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/optimize/builder.go#L160)). Le nombre d'itérations (2) est à la ligne 34. [code]

Le commentaire d'en-tête de `builder.go` (lignes 112-125) parle d'un "swap" dans le script de configuration ; `configure.sh` n'en a pas (grep négatif). Le commentaire est en retard sur le code. [code]

Les phases sautent des étapes selon un « profil d'invité », une interface Go ([guest/profile.go:24-48](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/guest/profile.go#L24)). Lu en entier :

- Le profil par défaut renvoie la valeur zéro partout ([guest/linux.go:15-23](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/guest/linux.go#L15)) : tout ce que décrit ce document est le comportement du profil par défaut. [code]
- Aucun autre profil n'est dans le dépôt public. Ils sont injectés au démarrage par l'édition qui lance l'orchestrateur (`Options.GuestProfiles`, [run.go:309-311](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/run.go#L309)). « Android » n'existe dans le dépôt que sous forme de noyaux (§5). « NixOS » n'est pas un profil mais une distribution du provisioning (image prête, `distro.go:170`). Un profil non défini est refusé, et même un profil enregistré reste coupé tant que le flag `guest-profiles-enabled` est faux ([flags.go:345](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L345)). Mon survol précédent, qui laissait entendre que ces profils étaient lisibles ici, était donc faux. [code]
- Ce que le profil règle est utile comme liste de questions à se poser : `TemplateBuild` ([profile.go:205](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/guest/profile.go#L205)) peut sauter les phases `user`, `ensure-free-disk`, `optimize`, `configure`, `cert-bundle` ; `AlwaysResume` (chaque étape reprend la couche précédente, sans jamais créer de VM ; le build adopte noyau, Firecracker, mémoire et vCPU du parent) ; `KeepGuestEnvd` (ne jamais remplacer l'agent de l'image) ; commande de synchronisation du disque après chaque étape ; utilisateur et dossier par défaut. `BootConfig` règle PCI, taille de secteur du disque (`BlockSectorSize`), entropie, balloon, modèle de CPU ; `RestoreConfig` règle l'horloge (`ClockRealtime`, avance l'horloge de l'invité du temps passé en pause), memfd et protection en écriture synchrone. [code]
- Effet sur la définition d'un template : un template est donc (image ou parent) + étapes + commande de démarrage + ready + une **machine** (noyau, binaire Firecracker, vCPU, mémoire, noms de périphériques) + un profil. La machine est enregistrée dans les métadonnées de chaque couche (§4, §6). [déduction]

## 4. Cache par couche

- Clé : `HashKeys(base, clés...)` = sha256 des clés séparées par `;` ([cache.go:112](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/storage/cache/cache.go#L112)). Version d'index `"v2"` (ligne 18). [code]
- Hash de base ([hash.go:119](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/base/hash.go#L119)) : version d'index, version du provisioning (hash de `provision.sh` + fichiers + empreinte de la distribution, ou, en production, le numéro du flag `build-provision-version`), taille de disque, source (nom d'image ou build parent), plus des clés conditionnelles (arguments noyau, CPU template, protection mémoire envd, `ext4:^inline_data`). La clé de source est le nom d'image tel qu'écrit : avec le tag `default`, le cache peut devenir ambigu, et il faut forcer la reconstruction (commentaire `hash.go:28-33`). Le cache est propre à l'équipe, pas partagé. [code]
- Hash d'étape : hash de la couche source + type + arguments + hash des fichiers (`steps/hash.go`). Pour `COPY`, le SDK compresse les fichiers en tar gzip, calcule le hash et envoie par URL pré-signée. [code]
- Un index objet associe hash -> identifiant de build. `SaveLayerMeta` n'est écrit qu'après l'envoi complet de la couche ([layer/layer_executor.go:397](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/layer/layer_executor.go#L397), commentaire lignes 394-396), donc pas de couche à moitié publiée. [code]
- `skipCache()` du SDK force la reconstruction. [code]
- Les versions du noyau et de Firecracker ne sont pas dans les clés de hash (relu : `baseLayerKey` et `steps/hash.go` n'y touchent pas ; elles sont écrites dans les métadonnées de chaque couche, `steps/builder.go:150-153`). [code] Changer de noyau n'invalide donc pas les couches existantes : une couche en cache garde son noyau. [déduction] Quand un build part d'un template parent dont le profil reprend la machine, il adopte les versions, la taille et les périphériques du parent (`parent_machine.go:173-174`). [code]
- Une couche source venue du cache est redémarrée à froid depuis son rootfs ; une couche construite dans ce build est reprise depuis son snapshot mémoire (`resumesSource`, [steps/builder.go:282](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/steps/builder.go#L282)). Les étapes qui redémarrent ou éteignent le guest sont refusées (`guestEnded`, ligne 303). [code]

Le cache par couche suppose de pouvoir sauver et reprendre l'état d'une VM (disque au minimum) : sans snapshot, pas de cache par couche. [déduction]

## 5. Noyau

Origine : dépôt `amazonlinux/linux`, tags `microvm-kernel*<version>-*.amzn2*` (même source que les noyaux de CI de Firecracker). Le script `firecracker/fc-kernels/build.sh` prend le tag le plus récent (`sort -V`), applique la config de `configs/<arch>/<version>.config` et les patchs de `patches/<version>/` avec `git apply --check` puis `git apply`. Sortie : `vmlinux.bin` (ELF) sur x86_64, `Image` sur arm64. Les dépôts `fc-kernels` et `fc-versions` sont archivés ; le code vit dans `e2b-dev/infra/firecracker/`. [code]

Versions construites : 6.1.102, 6.1.158, 6.1.177, 6.1.182, 6.1.189, 6.1.190, 6.1.192, 6.1.193 et des variantes "android" (`kernel_versions.txt`). Défaut : `vmlinux-6.1.158` ([flags.go:1491](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L1491)). [code]

Options de la config 6.1.158 x86_64 qui comptent [code] :

| Domaine | Options (toutes `=y`, donc intégrées) |
|---|---|
| Docker / conteneurs | NAMESPACES, USER_NS, PID_NS, NET_NS, UTS_NS, IPC_NS ; CGROUPS avec PIDS, DEVICE, FREEZER, MEMCG, CPUSETS, BLK_CGROUP, BPF, CFS_BANDWIDTH ; OVERLAY_FS ; SECCOMP_FILTER ; KEYS |
| Réseau | BRIDGE, VETH, VXLAN, TUN, NETFILTER, NF_TABLES, NF_NAT, IP_NF_IPTABLES/NAT/FILTER, MASQUERADE, XT_MATCH_ADDRTYPE, CONNTRACK, BRIDGE_NETFILTER |
| Stockage | EXT4 (+ACL, +SECURITY), XFS, SQUASHFS, FUSE_FS, BLK_DEV_LOOP, NFS_V4 |
| Virtio | VIRTIO_BLK, VIRTIO_NET, VIRTIO_BALLOON, VIRTIO_MEM, VSOCKETS + VIRTIO_VSOCKETS |
| Snapshot / horloge | KVM_GUEST, PTP_1588_CLOCK_KVM |

Absent ou désactivé sur la 6.1.158 : `CONFIG_MODULES`, `CONFIG_PCI` (tout passe par virtio-mmio, d'où `pci=off`), BTRFS, `IP_VS`, `XT_MATCH_MARK`, `XT_MATCH_STATE`, `NF_CONNTRACK_FTP`, CGROUP_MISC, CHECKPOINT_RESTORE, ZRAM, BLK_DEV_NBD. `IP_VS=y` apparaît dès la 6.1.189 (absent sur 6.1.102, 177, 182). [code]

Patchs (`patches/<version>/`) : `virtio_balloon: Support wait on ACK for hinting` sur chaque 6.1.x sauf 6.1.102 (patch RFC d'un auteur Amazon : le device peut modifier une plage de pages signalées libres avant qu'elle soit reprise par le noyau ; sert au free page hinting), trois patchs `ipvs` en plus sur 6.1.189 et 6.1.190 seulement, et un patch memfd/ashmem sur les variantes android. Binder (6.1.158-android) et DRM (6.1.193-android17) viennent de la config, pas de patchs. [code]

Comparaison : la config CI de Firecracker 6.1 (`resources/guest_configs/microvm-kernel-ci-x86_64-6.1.config`) a déjà OVERLAY_FS, BRIDGE, VETH, NETFILTER, NF_NAT, IP_NF_IPTABLES, NF_TABLES, CGROUPS, MEMCG, NAMESPACES, USER_NS, SECCOMP_FILTER, FUSE, LOOP, MASQUERADE, ADDRTYPE, CONNTRACK, CGROUP_PIDS ; `MODULES` y est désactivé aussi, mais `PCI=y` (différence avec E2B). [code]
[déduction] : un noyau CI officiel de Firecracker 6.1 suffit très probablement pour Docker dans la VM. À vérifier avec `contrib/check-config.sh` de moby sur la config réellement utilisée.

Politique de noyau de Firecracker : invités 5.10, 6.1 et 6.18 ; fin de support minimale 2026-09-02 pour 6.1 (déjà passée à la date de ce document) et 2028-06-01 pour 6.18, version minimale « 1.16.1 » affichée pour 6.18 dans le tableau "Guest Kernel" de `docs/kernel-policy.md`, valeur qui ne tient pas (voir §5.2). [doc] La config CI 6.18 x86_64 a elle aussi overlayfs, bridge, veth, nf_tables, masquerade, memcg, cpusets, mais avec `CONFIG_MODULES=y` et `CONFIG_PCI=y` (`resources/guest_configs/microvm-kernel-ci-x86_64-6.18.config`). [code] [déduction] : le 6.18 est validé par la CI de Firecracker à partir de la 1.17.0 (§5.2) : fire2 doit monter en 1.19 avant d'adopter ce noyau.

Disposition sur le worker : `{HOST_KERNELS_DIR}/{version}/{amd64|arm64}/vmlinux.bin` (`fc/config.go:98-111`), binaires Firecracker dans `{FIRECRACKER_VERSIONS_DIR}/{version}/{arch}/firecracker`. [code]

Arguments de démarrage (`fc/kernel_args.go:157-196`, paramètres réservés lignes 32-48) : `init=/sbin/init` (`constants.SystemdInitPath`, sauf le boot de provisioning en busybox), `rootflags=discard`, `pci=off`, `quiet loglevel=1`, `reboot=k panic=1`, `selinux=0`, `random.trust_cpu=on`, `ip=` fixé par l'hôte, et sur amd64 `i8042.nokbd i8042.noaux` (plus `clocksource=kvm-clock` quand l'option `KvmClock` est vraie). Un flag opérateur (`BuildKernelCmdlineArgs`, `create_template.go:181` côté orchestrateur) peut ajouter d'autres arguments ; ils entrent dans la clé de cache de la couche de base. `discard` fait émettre des TRIM par ext4 pour que les blocs libérés sortent du diff du snapshot ; le commentaire précise qu'il ne faut jamais y mettre `noload`, car la reprise d'un snapshot disque seul redémarre à froid et compte sur le rejeu du journal ext4 ([process.go:94](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L94)). [code] [déduction] Pour que ces TRIM arrivent jusqu'au fichier, Firecracker doit exposer `VIRTIO_BLK_F_DISCARD` : c'est le fork 1.14 d'E2B qui l'ajoute (branche `firecracker-v1.14-direct-mem`), l'amont l'offre depuis la 1.17 (champ `discard` du drive, moteur `Sync` seulement, `docs/api_requests/block-discard.md`). [mesure tierce] / [code]

### 5.1 Obtenir un noyau 6.18 et le vérifier

Deux routes, sans le fork d'E2B (qui ne construit aucun 6.18 : `kernel_versions.txt` n'en liste pas). [code]

**Route 1, télécharger (une heure de travail).** Firecracker publie ses noyaux de CI dans un bucket S3 public, sans authentification, listable (méthode du [getting-started.md:134-153](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/getting-started.md#L134)). Au 2026-12-23, le préfixe le plus récent `firecracker-ci/20261223-b7cee793f541-0/x86_64/` contient `vmlinux-6.18.65` (27 947 464 octets), sa config `vmlinux-6.18.65.config` (103 000 octets, sha256 `014085af24ebb9b284e54acc76ce1750c46b72c3987b67765487bb9c940acc07`) et un `bzImage-6.18.65`. Ce sont des noyaux de test, pas une version publiée : le préfixe change chaque semaine, et la config inclut des options de CI (`DEVMEM`, `IKCONFIG`, voir `ci.config`). Il faut donc copier le fichier dans le stockage de fire2 et épingler son sha256, comme `firecracker_kernel_sha256` le permet déjà dans Ansible. [mesure ici : listing S3 du 2026-12-23] / [déduction]

**Route 2, compiler (une demi-journée, non faite ici).** Le script amont [`resources/rebuild.sh`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/rebuild.sh) : `clone_amazon_linux_repo` (clone sans arbre de `amazonlinux/linux`), `get_tag` (ligne 117) prend pour 6.18 le tag général le plus récent `kernel.*6.18.*.amzn2023` (aujourd'hui `kernel6.18-6.18.65-133.195.amzn2023`), pas un tag `microvm-kernel`. Il existe pourtant des tags `microvm-kernel6.18-*` (le dernier est `6.18.36-71.136`), mais plus anciens : ma phrase précédente sur « le tag microvm-kernel 6.18 » était donc la mauvaise route. Il concatène `microvm-kernel-ci-x86_64-6.18.config` avec `ci.config`, `nvme.config` et `efi.config` (`awk 1 "$@" >.config`, ligne 174), lance `make olddefconfig`, puis `make vmlinux bzImage`. Il installe docker.io, flex, bison, libelf, etc. par `apt` et construit aussi des rootfs de CI : pour fire2 on ne reprend que la fonction `build_al_kernel`. Aucun patch Firecracker n'existe pour 6.18 (seul `patches/dmb/{5.10,6.1}` existe). Le temps de compilation et la taille du clone n'ont pas été mesurés (disque libre ici : 16 Go). [code] / [incertain : durée]

**Check-list réellement vérifiée.** `contrib/check-config.sh` de moby (commit `01573380`, 2026-11-04) lancé ici sur trois configs : la config construite `vmlinux-6.18.65.config` du bucket, la config construite `6.1.188` du même bucket, et la config `6.1.158` d'E2B. Résultat identique pour la rubrique « Generally Necessary » : tout est `enabled` (donc `=y`, aucun `=m` dans les options testées) sauf `NETFILTER_XT_MATCH_IPVS` (seulement pour Swarm), `IP_NF_RAW` et `IP6_NF_RAW`. E2B a `IP_NF_RAW=y` mais pas `IP6_NF_RAW` ([6.1.158.config:1255](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/firecracker/fc-kernels/configs/x86_64/6.1.158.config#L1255) et `:1284`). Les options « Optional » absentes sont les mêmes partout : IPVS, MACVLAN, IPVLAN, BTRFS, `NFT_MASQ`, `NFT_REJECT`, `NFT_FIB`, `NF_CONNTRACK_FTP`, AppArmor. `NFT_COMPAT=y` est présent, donc `iptables-nft` (le défaut d'Ubuntu 24.04) fonctionne. [mesure ici]

Ce que ça change : la table `raw`. Docker 28 y installe des règles de protection d'accès direct ; sur un noyau sans `IP_NF_RAW`, des utilisateurs rapportent que `dockerd` ou la publication de ports échouent avec « can't initialize iptables table `raw' », et la parade est la variable `DOCKER_INSECURE_NO_IPTABLES_RAW=1`, qui existe dans le code de moby (`daemon/info_unix.go`, `libnetwork/drivers/bridge/internal/iptabler/port.go`, trouvée par la recherche de code GitHub le 2026-12-23) ([bug Gentoo 950389](https://bugs.gentoo.org/950389), fils du forum NVIDIA Jetson lus le 2026-12-23 ; pas de note de version Docker confirmée). [mesure tierce] Donc : si fire2 promet Docker dans le sandbox, soit compiler avec `IP_NF_RAW=y` (route 2, un fragment de config en plus de `ci.config`), soit documenter la variable. Je n'ai pas pu lancer Docker dans une VM (pas de `/dev/kvm`). [incertain]

`CONFIG_MODULES=y` sur la config 6.18 (et pas sur celle d'E2B) ne change rien tant que tout ce qui compte est `=y` : le guest n'a pas besoin de `/lib/modules`, mais un `modprobe` d'un module manquant échouera. fire2 peut aussi garder `pci=off` avec `PCI=y` : Firecracker CI les utilise ensemble (config avec `PCI=y`, `VIRTIO_MMIO=y`). [déduction]

### 5.2 Options du noyau relevées, `pci=off` et noyau hôte (tableau de référence)

Les autres documents (30, 33, 80, 81, 83) renvoient ici pour le noyau.

**Options relevées.** Fichiers : `vmlinux-6.18.65.config` (sha256 `014085af…cc07`, 103 000 octets) et `vmlinux-6.1.188.config` (sha256 `054c204a…7323`, 96 309 octets), préfixe de CI `firecracker-ci/20261223-b7cee793f541-0/x86_64/` du bucket public, téléchargés le 2026-12-23 (configs seules, pas les noyaux). Le chemin vient de [getting-started.md:134-153](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/getting-started.md#L134), qui choisit le `vmlinux-X.Y.Z` le plus haut : c'est donc le 6.18.65. [mesure ici]

| Option | 6.18.65 | 6.1.188 | Ce que ça change pour fire2 |
|---|---|---|---|
| `VIRTIO_NET` | `y` | `y` | la carte réseau de l'étape réseau est là |
| `VIRTIO_MMIO` | `y` | `y` | transport actuel de fire2 |
| `VIRTIO_MMIO_CMDLINE_DEVICES` | non défini | non défini | les périphériques MMIO sont décrits par ACPI, pas par la ligne de commande ; ne pas y compter (le 5.10 de CI l'a à `y`) |
| `PCI` | `y` | `y` | obligatoire même en MMIO sur x86_64 (avec `ACPI=y`, [kernel-policy.md:113-121](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L113)) ; `pci=off` n'enlève pas l'option |
| `IP_PNP` | `y` | `y` | `ip=` sur la ligne de commande marche (étape réseau) |
| `VIRTIO_VSOCKETS` | `y` | `y` | l'agent (vsock 1024) |
| `VMGENID` | `y` | `y` | utile aux snapshots : le noyau est prévenu qu'il a été restauré |
| `PTP_1588_CLOCK_VMCLOCK` | `y` | `y` | horloge corrigeable après restauration (à tester) |
| `PTP_1588_CLOCK_KVM` | `y` | `y` | idem, voie plus ancienne |
| `HW_RANDOM_VIRTIO` | `y` | `y` | entropie après restauration (voir 31 §11) |
| `OVERLAY_FS` | `y` | `y` | Docker dans le sandbox |
| `NF_TABLES` | `y` | `y` | idem (`NFT_COMPAT=y`, vu plus haut) |
| `BRIDGE` | `y` | `y` | idem |
| `FUSE_FS` | `y` | `y` | montages FUSE dans l'invité |
| `USERFAULTFD` | `y` | `y` | utile à l'invité seulement pour ses propres programmes ; le `userfaultfd` du restore est côté hôte |
| `SERIAL_8250` | `y` | `y` | console série |
| `MODULES` | `y` | non défini | à savoir : le 6.18 a des modules, le 6.1 non |
| `IP_NF_RAW` | non défini | non défini | table `raw` absente des deux (voir §5.1, Docker) |
| `VIRTIO_PCI`, `PCI_MSI`, `PCIEPORTBUS`, `HOTPLUG_PCI`, `HOTPLUG_PCI_PCIE` | `y` | `y` | le noyau de CI est prêt pour le mode PCI et le hotplug |
| `HOTPLUG_PCI_ACPI` | non défini | non défini | non requis par la doc de hotplug (qui demande `pciehp`) |

Conclusion : pour les seize options demandées, sauf `VIRTIO_MMIO_CMDLINE_DEVICES`, le noyau de CI a tout à `y`, en 6.18 comme en 6.1. Aucune option de ce tableau ne justifie de compiler soi-même. [mesure ici] Ce que le tableau ne dit pas : si le noyau boote vraiment dans fire2 (aucune VM ici). À essayer sur un hôte KVM : `make firecracker-smoke` avec ce noyau, puis dans l'invité `zcat /proc/config.gz | grep -E 'PCI|VIRTIO'` (`IKCONFIG` est actif dans les configs de CI).

**Version minimale de Firecracker pour un invité 6.18 : tranché.** Deux phrases se contredisaient.
- Au tag `v1.16.1`, `docs/kernel-policy.md` n'a **pas** de ligne 6.18 invité (seulement 5.10 et 6.1) et `resources/guest_configs/` n'a **aucune** config 6.18. La ligne 6.18 hôte existe (« Min. version v1.16.0 », [CHANGELOG 1.16.0](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/CHANGELOG.md#L626), « Added support for Linux 6.18 host kernels »). [code, relu au [tag v1.16.1](https://github.com/firecracker-microvm/firecracker/tree/2038188f145fb81b8d098147a10e9d9f392fd22f)]
- Au tag `v1.19.0`, la ligne invité 6.18 dit « Min. version v1.16.1 » ([kernel-policy.md:38](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L38)) et les deux configs 6.18 existent. Le CHANGELOG de **1.17.0** dit « official support for 6.18 microVM guest kernels » ([CHANGELOG.md:446-448](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/CHANGELOG.md#L446), section 1.17.0 qui commence ligne 429) ; celui de 1.16.1 ne contient que deux corrections ([lignes 575-586](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/CHANGELOG.md#L575)). Le clone est trop court pour dater l'ajout de la ligne (le seul commit visible qui la touche est un gros commit sur VFIO, `2123c57`, 2026-07-20) : la valeur « v1.16.1 » ressemble à une erreur de la table, que rien dans les tags ne confirme. [code] [déduction]
- Contre-épreuve sur les versions publiées (API GitHub, 2026-12-23) : `docs/kernel-policy.md` au tag `v1.16.2` (2026-09-10, dernier correctif de la 1.16, [RELEASE_POLICY.md:96](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/RELEASE_POLICY.md#L96)) n'a pas non plus de ligne 6.18 invité (seulement 5.10 et 6.1). Donc aucune version 1.16.x ne l'affiche : la valeur « 1.16.1 » est bien une erreur de la table. Le 1.16.2 change aussi le format de snapshot (illisible par 1.16.0 et 1.16.1). [mesure tierce]
- Verdict : **le 6.18 invité est validé par la CI de Firecracker à partir de la 1.17.0**, pas de la 1.16.1. Que la 1.16.1 puisse booter un 6.18 n'est ni garanti ni testé par l'amont ; personne n'a mesuré. [incertain] Avec la montée en 1.19 (étape 4) la question tombe : la 1.19.0 est la première version qui a le 6.18 dans sa CI et dans sa table. À ne plus écrire : « le 6.18 exige la 1.16.1 au moins ».

**`pci=off` : ce que ça fait dans fire2.** fire2 passe `pci=off` dans la ligne de commande ([sandboxmgr/vm.go:54](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54), commentaire lignes 44-53 : « all virtio-mmio, a PCI scan is useless »). Firecracker, lui, est lancé sans `--enable-pci` : tous les périphériques sont en MMIO. [code]
- *Ce que ça interdit.* Le hotplug de disque, de carte ou de pmem à chaud. La doc de hotplug demande trois choses ([device-hotplug.md:22-32](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/device-hotplug.md#L22)) : le drapeau `--enable-pci` ; `pcie_hotplug_ports` non nul dans `machine-config` (défaut 0, **fixé au boot**, maximum 31) ; un noyau avec `HOTPLUG_PCI`, `HOTPLUG_PCI_PCIE`, `PCIEPORTBUS` (présents, voir tableau). « Device hotplugging is not supported with MMIO transport. » [doc] Ni `pci=off` ni le mode MMIO ne le permettent. Ce n'est pas bloquant tant que fire2 branche tout avant le boot : disque racine, vsock, et la carte réseau de l'étape réseau (un TAP avant boot). Le hotplug ne sert que si l'on veut ajouter un disque ou une carte à une VM déjà en marche (volume monté après coup, second réseau).
- *Ce que le mode PCI coûterait.* (1) Passer `--enable-pci` à Firecracker et retirer `pci=off` : sinon le noyau ne cherche pas le bus et l'invité ne voit ni son disque racine ni rien d'autre [déduction : effet d'un paramètre du noyau, non essayé ici]. (2) Un noyau avec `VIRTIO_PCI`, `PCI_MSI`, `PCIEPORTBUS` : le noyau de CI les a. (3) Un peu de boot en plus par port réservé (« slight boot time overhead », la doc dit que cela n'affecte pas la restauration d'un snapshot) ; en échange la doc annonce plus de débit et moins de latence pour virtio. Ordres de grandeur : aucun chiffre ici, il faut mesurer sur un hôte KVM. [doc] [incertain] (4) Le hotplug est en « Developer Preview » dans la doc 1.19 ([device-hotplug.md:1-8](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/device-hotplug.md#L1)) ; en 1.16 il fallait en plus `echo 1 > /sys/bus/pci/rescan` dans l'invité (voir 41, section sur `test_hotplug_net`).
- *Pourquoi il faut choisir avant le premier snapshot gardé.* À la restauration, le transport est lu **dans le snapshot** : le code compare le drapeau du processus avec l'état sauvegardé, avertit s'ils diffèrent et suit le snapshot ([persist.rs:420-434](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L420), le commentaire parle de « questionable past API design decisions »). L'état des périphériques MMIO et celui du noyau invité (qui n'a jamais énuméré le bus, avec `pci=off`) sont dans le snapshot. Donc un snapshot pris sur une VM MMIO reste MMIO à vie : on ne le « convertit » pas en PCI, et il ne pourra jamais recevoir de hotplug. Garder ses snapshots d'or en MMIO puis passer en PCI = les refaire tous. À côté de la version de Firecracker (le format change à chaque version, §6.1), c'est le deuxième choix qui invalide tout l'existant. [code] [déduction]
- *Mon avis, à contester.* Rester en MMIO avec `pci=off` tant qu'aucun besoin de hotplug n'est prouvé (le sandbox d'agent de dev n'en a pas besoin : tout est branché avant le boot). Mais écrire le choix et sa raison dans `docs/ARCHITECTURE.md`, et le mettre dans les métadonnées de chaque snapshot (avec la version de Firecracker) pour qu'un restore refuse l'incohérence. À mesurer plus tard : l'écart de débit réseau PCI contre MMIO sur un hôte KVM (`iperf3` entre deux VM). [déduction]

**Noyau de l'hôte : table de support et rôle dans les snapshots.**

| Noyau hôte | Version minimale de Firecracker | Fin de support minimale | Source |
|---|---|---|---|
| 5.10 | 1.0.0 | 2024-01-31 (passée) | [kernel-policy.md:28-30](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L28) |
| 6.1 | 1.5.0 | 2025-10-12 (passée) | idem |
| 6.18 | 1.16.0 | 2028-05-28 | idem |

La CI de Firecracker teste 5.10, 6.1 et 6.18 en hôte sur AWS (`al2 5.10`, `al2023 6.1` et `6.18`, tableau « Tested platforms », [README.md:147-149](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/README.md#L147)), avec Ubuntu 24.04 en rootfs. [doc] Un Ubuntu 24.04 stock a un noyau 6.8 : hors table, donc « d'autres versions peuvent marcher mais ne sont pas validées » ([kernel-policy.md:20-25](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L20)). Un Ubuntu 26.04 ou un noyau HWE 6.17+ s'en rapproche ; je n'ai pas vérifié lequel. [incertain]
Rôle pour les snapshots : la doc exige un **logiciel et un matériel identiques**, et ne tolère, sans garantie ni recommandation de production, que le passage d'un hôte 5.10 à un hôte 6.1 sur le même matériel, jamais l'inverse ([snapshot-support.md:780-796](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L780)). Un snapshot restauré garde le jeu de registres de l'hôte qui l'a pris ([lignes 798-805](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L798)) : un noyau d'hôte plus récent n'ajoute pas de registres à un snapshot ancien. [doc] Conséquences pour fire2 : (a) noter `uname -r` de l'hôte dans les métadonnées de chaque snapshot, comme la version de Firecracker et le modèle de CPU ; (b) ne pas mettre à jour le noyau d'un worker (mise à jour de sécurité de 32 §G7 incluse) sans re-tester la restauration des snapshots d'or sur ce worker, ou les refaire ; (c) pour un parc de plusieurs machines, grouper les workers par (CPU, noyau hôte, version de Firecracker) et ne restaurer qu'à l'intérieur d'un groupe. Une montée de noyau hôte demandée par une faille (voir 32) entre donc en conflit avec les snapshots : à décider d'avance, pas le jour de la faille. [déduction] Test à faire sur deux hôtes KVM : prendre un snapshot sur le noyau A, mettre à jour, restaurer, et observer le code de retour de `PUT /snapshot/load` puis un `exec`.

## 6. Versions du noyau et de Firecracker, fork E2B

Formats de version (`shared/pkg/fcversion/version.go`) : ancien `vX.Y.Z_<sha7>`, nu, et E2B `vX.Y-<semver e2b>` où le majeur est un contrat de compatibilité snapshot/API. Table `FirecrackerVersionMap` : v1.10 -> `v1.10.1_30cbb07`, v1.12 -> `v1.12.1_210cbac`, v1.14 -> `v1.14.1_431f1fc`, v1.14-0 -> `v1.14-0.2.0`, v1.17-0 -> `v1.17-0.5.0`. Défaut : `v1.17-0.5.0`. [code]

Fonctions conditionnées par la version E2B (`sandbox_features.go`) : snapshots disque seul dès 0.1.0, checkpoint en place dès 0.2.0, `tsc_khz` du template dès 0.3.0, hotplug mémoire et vsock non bloquant dès 0.4.0 ; free page reporting/hinting pour FC 1.14 et plus. [code]

Chaque template enregistre `kernel_version` et `firecracker_version` dans ses métadonnées (`packages/orchestrator/pkg/template/metadata/template_metadata.go:118-123`). [code] Ce n'est pas une règle absolue "même version pour reprendre un snapshot" : le commentaire de `DefaultFirecrackerV1_17_0Version` dit que la ligne `v1.17-0` "restaure les snapshots pris par toutes les lignes plus anciennes", et les montées entre lignes sont une décision d'opérateur via le flag `firecracker-versions` (`flags.go:1716`, table `FirecrackerVersionMap` lignes 1495-1530). [code] La prudence reste de garder la version d'origine par défaut. [déduction]
Au niveau API, `KernelVersion` et `FirecrackerVersion` sont marqués "deprecated" ([packages/api/internal/template-manager/create_template.go:136](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/template-manager/create_template.go#L136), TODO ENG-3852) : l'orchestrateur les résout lui-même par les flags `BuildKernelVersion` et `BuildFirecrackerVersion` (`packages/orchestrator/pkg/template/server/create_template.go:163-164`), les anciens template-managers honorant encore la valeur envoyée. [code]

Cycle de publication (`firecracker/fc-versions/README.md`) : lancer le workflow GitHub Actions `release.yml`, créer une variation du flag `firecracker-versions` pour un sous-ensemble d'utilisateurs, tester, promouvoir, puis changer la constante `DefaultFirecracker...` dans `flags.go`. `fc-versions/build.sh` clone le dépôt privé `e2b-dev/e2b-firecracker` avec un jeton (`FIRECRACKER_REPO_TOKEN`), compile en musl statique (`tools/devtool build --release`) et produit aussi un `firecracker-debug` (gdb). Défauts du noyau et de Firecracker surchargeables par `DEFAULT_KERNEL_VERSION` et `DEFAULT_FIRECRACKER_VERSION` (`flags.go:1585-1586`). [code]

Diff du fork `e2b-dev/firecracker` face à Firecracker amont, mesuré par l'API compare de GitHub :

- Les tags E2B v1.12.1 et v1.14.1 sont identiques à l'amont. [mesure tierce]
- Branche `firecracker-v1.12-direct-mem` contre l'amont v1.12.1 : 31 commits, 35 fichiers. Contenu : `GET /memory/mappings`, `GET /memory` (pages résidentes et vides), `GET /memory/dirty` (bitmap des pages sales après protection en écriture, VM en pause, via `pagemap.rs`), `mem_file_path` rendu optionnel dans `SnapshotCreateParams`, modifications seccomp. [mesure tierce]
- Branche `firecracker-v1.14` : 42 commits au-dessus de v1.14.1, surtout des rétroportages de l'amont (v1.14.2 à v1.14.4), avec des correctifs de `memory.rs` (`dump_dirty`) et de snapshots différentiels. [mesure tierce]
- Branche `firecracker-v1.14-direct-mem` : 96 commits, 108 fichiers au-dessus de v1.14.1. En plus des API mémoire, des commits pour memfd comme support de la mémoire invité, "allow loading older snapshots" et la compatibilité arrière des snapshots de périphériques réseau, et les requêtes virtio-blk `DISCARD` et `WRITE_ZEROES` (via `fallocate`). [mesure tierce]
- La ligne `v1.17-0` est, d'après le commentaire de `flags.go`, "Firecracker amont v1.17 avec les patchs de v1.14-0". [code]
- Les lignes `v1.14-0` et `v1.17-0` sont construites depuis `e2b-dev/e2b-firecracker` (source par défaut de `fc-versions/build.sh`), qui répond 404 : leurs patchs ne sont pas lisibles. Les branches publiques `-direct-mem` en sont probablement les ancêtres. [incertain]
- La branche `main` du fork n'est qu'un avis d'archive (1 commit d'avance, 1170 de retard) ; son diff est sans sens. [mesure tierce]

[déduction] Pourquoi ces patchs : lire la mémoire du guest et ses pages sales sans passer par un fichier mémoire complet, pour faire des snapshots incrémentaux et du chargement paresseux ; `DISCARD` rend utile l'option `discard` du rootfs. C'est de l'optimisation d'échelle, utile après des snapshots complets qui marchent. Le patch `discard` est lui déjà dans l'amont (1.17).

### 6.1 Passer fire2 de Firecracker 1.16.1 à 1.19

État : `firecracker_version: "1.16.1"` et son sha256 sont dans [`defaults/main.yml:38-39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38) ; la tâche Ansible télécharge l'archive publiée et vérifie la somme. Le nom de version apparaît aussi dans `docs/ARCHITECTURE.md` (lignes 27, 67, 90) et dans un faux serveur de test (`runtime/client_test.go:63`). [code]

Pourquoi bouger :

- La 1.16 n'est plus supportée depuis le 2026-12-03 (fin des six mois minimum) ; 1.17 (2026-09-10), 1.18 (2026-11-09) et 1.19 (2026-12-16 selon la table et le tag ; la page de release GitHub et l'archive sont du 2026-12-17, deux dates justes) le sont ([RELEASE_POLICY.md:93-96](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/RELEASE_POLICY.md#L93)). La 1.19.0 x86_64 a pour sha256 `400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a` (champ `digest` de l'API de la release). [doc]
- Le discard virtio-blk (1.17, opt-in, moteur `Sync`) : pour un fichier de support Firecracker perce des trous, pour un **périphérique bloc** il émet `BLKDISCARD` ([block-discard.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/api_requests/block-discard.md)). Le disque de fire2 est un volume dm-thin, donc un périphérique bloc : un `fstrim` ou `rootflags=discard` dans l'invité libérerait des blocs du pool. Le tableau du pool n'a que l'argument `error_if_no_space` ([fire2-thinpool-up:63](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L63)), donc la propagation des discards vers le disque de données reste celle du défaut de dm-thin, et le mot « discard » n'apparaît nulle part ailleurs dans le code de fire2 (grep). [code] / [déduction : le défaut de dm-thin]
- `sync_snapshot_files` (1.17), `huge_pages` au chargement (1.17), et `drive_overrides` pour `PUT /snapshot/load` (1.19, [CHANGELOG](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/CHANGELOG.md) #6402) : ce dernier permet de reprendre un snapshot sur un autre fichier ou périphérique de disque. À lire avant de décider comment relier un snapshot mémoire à un disque (`docs/snapshotting/snapshot-support.md`, section « Overriding host resources »). [doc]
- Le format de snapshot est lié au binaire. `SNAPSHOT_VERSION` ([persist.rs:145](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L145)) vaut 10.0.0 en v1.16.1, 11.0.0 en v1.16.2, 12.0.0 en v1.17.0 et v1.18.0, 13.0.0 en v1.19.0 (lu dans chaque tag), et 14.0.0 sur `main` depuis le 2026-12-23 (commit `31059aa`, pas encore publié ; vérifié le 23/12/2026 par `git log` du clone). Le chargement refuse une version majeure différente ou une mineure plus récente ([snapshot/mod.rs:175-176](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/snapshot/mod.rs#L175)). La note de la **1.16.2** le dit : « les snapshots créés par cette version ne se chargent pas en 1.16.0 ou 1.16.1, et inversement » ([release v1.16.2](https://github.com/firecracker-microvm/firecracker/releases/tag/v1.16.2)). Un simple correctif a donc cassé la compatibilité, et la prochaine version mineure la cassera encore. La doc dit aussi que les snapshots se reprennent sur une configuration logicielle et matérielle identique. [code] / [doc]

Ce que le changement casse, en lisant le CHANGELOG de 1.17 à 1.19 (entrées « Changed » et « Removed ») face à ce que fire2 envoie. fire2 n'appelle pas l'API : il écrit un fichier `--config-file` avec `boot-source`, `drives` (identifiant, chemin, `is_root_device`, `is_read_only`), `machine-config` (vCPU, mémoire) et `vsock` ([runtime/client.go:206-262](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L206)). Aucun de ces champs n'est renommé ni retiré ; les ajouts sont optionnels. Changements de comportement qui peuvent compter : [code]

| Version | Changement | Effet sur fire2 |
|---|---|---|
| 1.17 | vsock : correction d'une réception hôte vers invité bloquée après pause/reprise (#6100) ; boucle active évitée (#6031, #6041, #6077) | utile, l'agent parle en vsock |
| 1.17 | virtio-blk annonce toujours `BLK_SIZE` et `TOPOLOGY` (#6098) ; sur un disque bloc, la taille logique vient du support (`docs/block.md`) | à contrôler au test de fumée : dm-thin est un disque bloc, et l'invité voit une topologie de disque différente de la 1.16 |
| 1.19 | vsock : les connexions de l'invité vers un port de `[2^30, 2^31)` sont refusées (#6315) ; une socket hôte qui n'envoie jamais `CONNECT` compte dans la limite | sans effet si le port reste 1024 |
| 1.19 | `mem_size_mib` trop grand refusé au lieu d'être tronqué (#6357) ; vCPU max 32 vers 64 (#6456) | sans effet à 1 vCPU / 256 Mio |
| 1.19 | pas de PMU pour les invités sur AMD (#6548) | `perf` bascule en événements logiciels |
| 1.19 (non publié) | virtualisation imbriquée désactivée par défaut côté invité x86 (#6589) | à connaître si un agent veut lancer KVM dans le sandbox |
| 1.19 | MMDS plus strict (CRLF, en-têtes) (#6445) | sans objet si fire2 n'utilise pas MMDS ([incertain] : non cherché) |

Le contournement XSAVE de la devbox : `KVM_CAP_XCRS` et `KVM_CAP_XSAVE` sont toujours dans les capacités exigées au démarrage en 1.19 ([kvm.rs:30-46](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/arch/x86_64/kvm.rs#L30)), et aucune entrée du CHANGELOG ne les retire. Le wrapper de test de la devbox (`ARCHITECTURE.md:90`) reste donc probablement nécessaire. Un worker sur un vrai CPU n'est pas concerné. [code] / [déduction]

Effort estimé, sans rien exécuter ici : deux variables Ansible (version et somme), trois mentions dans la doc, puis `make firecracker-smoke` et la suite de tests jailer sur la devbox avec le wrapper. Une à deux heures de travail et le temps des tests. Le risque réel n'est pas l'API mais le wrapper XSAVE : il doit exécuter (`exec`) le nouveau binaire sans le lancer en processus fils, sinon Firecracker n'est plus le PID 1 de son espace de noms. [déduction] Moment idéal : avant le premier snapshot, tant qu'aucun fichier de snapshot n'existe à migrer.

Le noyau 6.18 : le tableau de la politique de noyau dit « Firecracker 1.16.1 minimum » ([kernel-policy.md:38](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L38)) alors que le CHANGELOG de la 1.17 annonce « le support officiel des noyaux invités 6.18 » (#6013, #6017, #6021). Tranché en §5.2 : au tag v1.16.1 il n'y a ni ligne 6.18 invité dans la table ni config 6.18 ; le support officiel date de la 1.17.0 et la valeur « 1.16.1 » de la table est fausse ou sans preuve. [incertain]

## 7. Taille de disque

- Le rootfs est créé grand (25000 Mo), rempli, réduit au minimum (`resize2fs -M`), puis agrandi (`rootfs.go:187-205`), puis agrandi à nouveau après le provisioning (`provision.go:213-240`). Le calcul est `ajout = DiskSizeMB - espace libre actuel` : `DiskSizeMB` est l'espace LIBRE de travail avant les étapes du client (`config.go:51`), pas la taille totale ; la taille finale est donc l'espace utilisé plus `DiskSizeMB`. Sa valeur vient de `team.Limits.DiskMb` ([packages/api/internal/handlers/template_start_build_v2.go:353](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/template_start_build_v2.go#L353)). [code]
- Phase `ensurefreedisk` (optionnelle, flag `build-ensure-free-disk-space`, faux par défaut) : agrandit le rootfs hors VM jusqu'à un espace libre cible après les étapes (`FreeDiskSizeMB`, `config.go:54-56`) ; snapshot disque seul. [code]
- Un rootfs ext4 qui grandit ne coûte rien tant que le fichier est creux ; le coût vient du diff de chaque snapshot. D'où `discard` (voir §6.1 pour ce qu'il demande à Firecracker). [déduction]
- Une image trop grande lève `ImageTooLargeError` (`oci.go:51`). [code]

## 8. Docker dans le sandbox

- La doc E2B montre : `Template().fromUbuntuImage('24.04').runCmd('curl -fsSL https://get.docker.com | sudo sh')`, build avec `cpuCount: 2, memoryMB: 2048`. Elle recommande 2 vCPU et 2 Go au moins ; usage en `sudo docker ...` ; `usermod -aG docker user` pour compose. [doc] (https://docs.e2b.dev/template/examples/docker, lu le 2026-12-23)
- Ni l'orchestrateur ni le provisioning ne traitent Docker à part (grep) : tout repose sur le noyau générique du §5 et une image systemd. Un seul point touche les conteneurs : avant une pause, `envd` gèle les cgroups du guest ; en mode `hierarchy` il couvre tout cgroup créé par le client, et un `docker pause` fait par le guest survit au snapshot (`packages/envd/internal/services/cgroups/freeze.go:19-31, 480-483`). [code]
- [déduction] Docker marche parce que : noyau avec overlayfs + netfilter + bridge + veth + cgroups + namespaces, systemd comme init, et une VM entière (donc root dans la VM sans risque pour l'hôte).
- Les limites de Docker dans la VM (performances de overlayfs sur ext4, pas de BTRFS ni ZRAM, `XT_MATCH_MARK` absent) : [incertain], je n'ai pas pu mesurer (pas de `/dev/kvm` ici).

## 9. Le disque d'un sandbox chez E2B : base en lecture seule, cache inscriptible, diff

Cette partie décide de la forme que fire2 donnera à son équivalent pour les snapshots disque. Elle décrit E2B, puis pose les questions que fire2 doit trancher ; elle ne propose pas de conception de snapshot.

**Les trois couches d'un disque.** Un sandbox lit et écrit à travers un `Overlay` ([block/overlay.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/overlay.go)) : une lecture cherche le bloc dans (1) le cache inscriptible du sandbox, (2) un cache « en cours de scellage » s'il y en a un, (3) le disque de base du template, en lecture seule ([overlay.go:78](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/overlay.go#L78), [:87](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/overlay.go#L87), [:111](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/overlay.go#L111)). Une écriture ne va que dans le cache. Le disque de base n'est pas un fichier local complet : il est lu à la demande depuis le stockage du template (§10). Le cache est un fichier creux local `rootfs-*.cow`, créé par `Truncate` à la taille du disque ([cache.go:110](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/cache.go#L110)) et projeté en mémoire (`mmap`) ; un suivi `Tracker` note quels blocs sont sales ([block/cache.go:65](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/cache.go#L65)), et le bloc du disque fait 4 Kio ([header/diff.go:12](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/header/diff.go#L12), `RootfsBlockSize`). [code]

**Comment Firecracker le voit.** L'orchestrateur sert l'overlay comme périphérique bloc réseau du noyau hôte : `NBDProvider` ([rootfs/nbd.go:114](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/rootfs/nbd.go#L114)), dont `Path()` renvoie `/dev/nbdN` ; ce chemin est le `path_on_host` du disque de Firecracker. Cela suppose sur l'hôte `modprobe nbd nbds_max=4096` et une règle udev qui coupe la surveillance inotify des `nbd*` ([orchestrator/README.md:5-14](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/README.md#L5)), plus un pool de périphériques pré-réservés (`nbd/pool.go`, 64 par défaut en CI, [init-client.sh:53-78](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/.github/actions/host-init/init-client.sh#L53)). [code] La raison d'être de NBD : le disque de base vit dans un stockage distant et doit arriver paresseusement, ce qu'un fichier ou un volume local ne sait pas faire. [déduction]

**Le fournisseur « direct ».** `DirectProvider` ([rootfs/direct.go:39](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/rootfs/direct.go#L39)) projette en mémoire un fichier déjà préparé, sans NBD. Il sert à la construction des templates (`WithRootfsCachePath(rootfsPath)`, [phases/base/builder.go:251](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/base/builder.go#L251), choix dans [sandbox.go:1804-1822](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go#L1804)) : le rootfs vient d'être fabriqué sur l'hôte, il est déjà complet. Son diff est calculé en relisant **tout** le disque bloc par bloc ([direct.go:149-175](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/rootfs/direct.go#L149)) : coût proportionnel à la taille, acceptable pour une construction, pas pour une pause. Il ne sait ni exporter en place ni sceller en arrière-plan (`ErrDeferredExportNotSupported`, [rootfs.go:27](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/rootfs/rootfs.go#L27)). [code]

**À la pause : le diff.** `ExportDiff` arrête le sandbox, vide et détache le périphérique NBD, puis écrit un fichier de diff qui ne contient que les blocs sales, mis bout à bout ([rootfs/provider.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/rootfs/provider.go)). Un bloc entièrement nul est écrit dans une liste « vides » au lieu du fichier ([metadata.go:261-270](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/header/metadata.go#L261)). La copie des plages sales utilise `copy_file_range`, donc un reflink instantané sur XFS, avec repli sur une copie ordinaire si le système de fichiers ne sait pas ([cache.go:264-290](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/cache.go#L264)). Le résultat est décrit par un **header** : une liste de `BuildMap{Offset, Length, BuildId, BuildStorageOffset}` qui dit, pour chaque plage du disque virtuel, quel build et quel décalage la contiennent ([header/mapping.go:12-41](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/header/mapping.go#L12)), avec une génération et un `BaseBuildId` ([metadata.go:32-61](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/header/metadata.go#L32)). Le header d'un build qui repose sur un autre pointe vers l'ancien pour tout ce qu'il n'a pas modifié : un snapshot de snapshot ne recopie rien. [code]

**Variantes pour ne pas bloquer la VM.** « En place » : le sandbox continue de tourner sur le même cache. « Scellage en arrière-plan » : on échange le cache contre un neuf (`SwapCache`, un seul à la fois), l'ancien devient gelé et reste une couche de lecture jusqu'à ce qu'il soit scellé en diff, puis `FoldSealing` le fusionne ([overlay.go:121-180](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/block/overlay.go#L121)). Cela vient clairement de problèmes de latence à l'échelle ; fire2 n'en a pas besoin pour commencer. [code] / [déduction]

**Les pièges visibles dans le code.**

- Le périphérique doit être entièrement joint avant d'exporter : le fichier `provider.go` porte un automate de propriété du disque (disponible, export demandé, en retrait, transféré) et des délais de 90 s (ouverture NBD, `provider.go:160`) à 150 s (attente d'un processus bloqué sur une lecture NBD, [fstab_linux.go:48](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/rootfs/fstab_linux.go#L48)) ; une gauge compte les attachements « en quarantaine ». Le paquet `rootfs` entier compte 4 689 lignes de Go, tests compris (`wc -l`) : `envd_swap_linux.go` 842, `fs_recover_linux.go` 462, `provider.go` 385, `fstab_linux.go` 296, le reste en tests. Ce n'est pas le seul démontage, mais ça donne l'échelle de ce que le disque en espace utilisateur coûte à maintenir. [code]
- Un snapshot disque pris sans geler le système de fichiers laisse un journal ext4 non rejoué. Avant un démarrage à froid, E2B lance sur l'hôte `e2fsck -p -E journal_only` dans un confinement ([fs_recover_linux.go:23-30](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/rootfs/fs_recover_linux.go#L23)), avec un délai de 15 s : le temps dépend du journal, pas de la taille du disque, et l'auteur du commentaire mesure environ 0,01 s en local. Si le disque était gelé à la pause, la récupération est sautée (`skipped_quiesced`). Un échec est toujours « réessayable », jamais « snapshot condamné ». [code]
- `rootflags=discard` (`ext4RootFlags`, [process.go:99](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L99)) est dans la ligne de commande du noyau ; sans `discard` côté Firecracker (§6.1), les TRIM de l'invité n'ont pas d'effet. [code] / [déduction]
- Une édition peut remplacer ce montage : `Options.DataPlane` de `factories/run.go` (« nil garde le gestionnaire userfaultfd en processus et NBD », [run.go:314-319](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/run.go#L314)). NBD est donc le défaut du dépôt public ; ce que fait l'offre hébergée d'E2B n'est pas lisible. [code] / [incertain]
- Le choix `NBD` ou `direct` se fait à la création du sandbox, pas par template : `rootfsCachePath == ""` donne NBD ([sandbox.go:1804](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go#L1804)). [code]

**Face à dm-thin.**

| Besoin | E2B (NBD + cache + diff) | fire2 aujourd'hui (dm-thin) |
|---|---|---|
| Disque de base | lu à la demande depuis le stockage, mis en cache local | un volume thin importé une fois par worker (`base.env`) |
| Écriture par sandbox | fichier creux local, blocs de 4 Kio | snapshot thin du volume de base, blocs de 64 Kio (`thinpool_block_size_sectors: 128`, [defaults/main.yml:119](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L119)) |
| Copie sur écriture | en espace utilisateur (Go) | dans le noyau |
| Disque transportable entre machines | oui : diff + header, ensuite stockés | non : un volume thin n'existe que dans le pool de son worker |
| Reprise sur une autre machine | lire header + diffs, recréer le cache | à concevoir |
| Récupération d'espace | blocs nuls détectés à l'export, trous percés dans le cache | discard vers le pool (§6.1) |

Questions que l'auteur doit trancher avant de coder (indices, pas la réponse) :

1. Un sandbox mis en pause doit-il pouvoir reprendre **sur un autre worker** ? Si non, une photographie du volume thin dans le même pool suffit peut-être pour le disque, et tout le travail « diff + header » d'E2B est inutile. Si oui, il faut sortir de dm-thin la liste des blocs changés. Le noyau sait fournir un instantané des métadonnées du pool (message `reserve_metadata_snap`) que des outils lisent (`thin_delta`, du paquet thin-provisioning-tools) : à lire dans `Documentation/admin-guide/device-mapper/thin-provisioning.rst` ; non essayé ici. [doc] / [incertain]
2. Quel est l'objet qu'on stocke et référence ? E2B répond « un build = un identifiant ; un header par fichier de disque ; un diff par build ». Comment fire2 désignerait-il un snapshot dans PostgreSQL ?
3. Disque et mémoire forment-ils un seul objet ? E2B a deux headers (`memfile.header`, `rootfs.ext4.header`) et un `snapfile` (§10), liés par l'identifiant de build. Un snapshot disque seul est un cas à part : E2B l'appelle « filesystem-only checkpoint » (flag vrai par défaut) et la VM redémarre à froid ([flags.go:355](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L355)). C'est la version la moins chère à apprendre en premier. [code]
4. Que fait-on du journal ext4 ? Geler le système de fichiers avant (l'agent peut le faire) ou rejouer le journal avant le démarrage.
5. Quelle granularité ? 4 Kio chez E2B, 64 Kio dans le pool actuel de fire2 : un diff plus fin coûte plus de métadonnées. [déduction]

## 10. Stockage et distribution des templates entre machines

Pour un projet multi-machines, la question centrale est : comment un worker obtient-il l'image ? Réponse d'E2B, lue dans le code :

- Chaque build a un dossier `{buildID}/` avec `rootfs.ext4`, `rootfs.ext4.header`, `memfile`, `memfile.header`, `snapfile` et `metadata.json` ; des variantes compressées portent un suffixe `.zstd` ou `.lz4` ([storage/paths.go:11-52](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/paths.go#L11)). Le « rootfs.ext4 » d'un build est donc le diff de ce build, pas forcément un disque complet : c'est le header qui assemble. [code]
- Le fournisseur de stockage est une interface (`StorageProvider`, [storage.go:75](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/storage.go#L75)) avec quatre implémentations : système de fichiers local (`LocalStorageProvider`, URL d'envoi signées par HMAC), S3, GCS, Azure ([storage_factory.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/storage_factory.go)). E2B tourne donc sans cloud avec le fournisseur local. [code]
- Les envois utilisent des URL pré-signées pour les fichiers de `COPY` envoyés par le SDK (`UploadSignedURL`) et un envoi multipart par morceaux de 50 Mo vers GCS ([gcp_multipart.go:32](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/storage/gcp_multipart.go#L32)). [code]
- Un worker n'a pas besoin de tout télécharger : les lectures arrivent par morceaux alignés sur la taille de bloc, avec un cache local sur disque (`storage_cache_*.go`) ; un cache partagé NFS est un réglage optionnel (`SHARED_CHUNK_CACHE_PATH`). [code]
- **Pair à pair.** Un build qui vient d'être fait sur le nœud A est servi aux autres nœuds par A, en gRPC (`peerserver` : headers, snapfile, métadonnées, morceaux du rootfs et du memfile), tant que l'envoi vers le stockage n'est pas fini. Un registre dans Redis dit quel nœud tient quel build (`Register`, `Lookup`, `Unregister`, avec expiration) ([peerclient/registry.go:15-27](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/template/peerclient/registry.go#L15)). Ce mécanisme est exactement le cas multi-machines de fire2 sans bucket. [code]

Ce que ça change pour fire2 :

- Si les images sont rares et choisies par l'auteur (un catalogue), **un téléchargement complet au déploiement suffit** : une URL, une somme sha256 (la tâche Ansible `firecracker_rootfs_url` + `firecracker_rootfs_sha256` le fait déjà pour une image) et un import dans le pool thin. Pas de header, pas de morceaux. [déduction]
- Si les images deviennent nombreuses, une table PostgreSQL « image → worker qui la tient + empreinte » et une route gRPC « donne-moi ce fichier » (le worker parle déjà gRPC sur Tailscale) reprennent l'idée du pair à pair sans Redis ni bucket. À garder pour plus tard. [déduction]
- Les couches de diff ne servent que si l'on a des snapshots incrémentaux : ne pas les construire pour les images de base.

## 11. Comparaison avec fire2

| Sujet | E2B | fire2 [code] |
|---|---|---|
| Source du rootfs | image OCI de l'utilisateur | un ext4 de base (ex. image Ubuntu 24.04 de Firecracker) |
| Construction | loop mount + rsync sur l'hôte (root), VM de provisioning | `rootfs/install-agent.sh BASE AGENT OUT` avec `debugfs`, sans root ni montage |
| Agent | `envd` sous systemd | `fire2-agent`, PID 1 par défaut (`init=/usr/local/bin/fire2-agent`), systemd en option (`FIRECRACKER_INIT=systemd`) |
| Noyau | AL microvm 6.1.x, plusieurs, par template | un seul, URL Ansible `firecracker_kernel_url` |
| Disque par sandbox | rootfs du template servi en NBD avec un cache inscriptible ; un diff est exporté à la pause ; un second fournisseur "direct" existe (`pkg/sandbox/rootfs/{nbd,direct,provider}.go`) | dm-thin : un snapshot d'un unique volume de base (`thin/pool.go`, `base.env`) ; sa taille est celle de l'image de base |
| Choix d'image | catalogue de templates | aucun : `runtime` obligatoire mais ne change pas le disque (`http.go:622`) |
| Taille | disque d'équipe, RAM configurable | 1 vCPU, 256 Mio (`monitoring.go:45-47`) |
| Réseau, snapshots | oui | non (seulement `lo`) |
| Firecracker | fork, versions par flag | 1.16.1 amont (`ansible/.../defaults/main.yml:38`) |

- `install-agent.sh` installe l'agent, active l'unité `fire2-agent.service` pour sysinit, masque les unités de `rootfs/masked-units`, efface les clés SSH d'hôte, puis `e2fsck`. [code]
- `defaultImageForRuntime` (`internal/packages/orchestrator/http.go:622`) remplit `Image` (`node:20-alpine`...) ; la description de l'outil MCP dit que "chaque sandbox démarre le même système de fichiers". [code]
- Arguments de boot de fire2 : `console=ttyS0 reboot=k panic=1 pci=off i8042.dumbkbd` + `quiet` ([vm.go:54](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54)). Même base que celle d'E2B. [code]
- Le README de fire2 annonce environ 0,45 s de boot avec l'agent en PID 1 contre environ 1,85 s avec systemd. [doc] ; je n'ai pas pu le mesurer. Avantage réel de fire2 à garder.

## 12. Options pour fire2, de la moins chère à la plus chère

Ordre des travaux : le réseau d'abord est cohérent avec ce qui suit. Un `apt-get`, un `docker pull` ou le provisioning d'E2B demandent tous le réseau dans la VM. Mais une image de dev peut se construire **sans** réseau dans la VM : on la fabrique sur une machine qui a Docker et root (un runner de CI), puis on ne livre que le fichier `.ext4`. Les snapshots ne sont nécessaires que pour le cache par couche et le démarrage rapide, pas pour une première image. Le seul lien fort avec le réseau est l'adresse invité (§2) et le contenu de `/etc/resolv.conf`. [déduction]

### 12.1 (a) Une seule image Ubuntu de dev bien faite (effort : faible, quelques jours)

Étendre le script existant (ou en ajouter un) pour que l'image contienne : git, curl, compilateurs et make, python3 + pip, node, go, `sudo`, un utilisateur non root, et en option Docker. Garder l'approche sans root (debugfs) pour installer l'agent, mais fabriquer la **base** sur un runner de CI avec Docker (`docker build` puis `docker export`, ou `crane export`), puis la chaîne du §12.2. Agrandir le fichier (`resize2fs`) avant l'import : `fire2-thinpool-import-base` crée le volume thin de la taille de l'image et écrit `base.env` (`BASE_THIN_ID`, `BASE_SECTORS`, `BASE_SHA256`) ; on ne le modifie pas à la main, et une image plus grande demande un nouvel import. Tous les sandboxes ont alors cette taille de disque. Vérifier le noyau avec `check-config.sh` (§5.1) avant de promettre Docker. Pour Docker : prévoir plus de 256 Mio de RAM (E2B recommande 2 Go). [déduction]
Ce que ça change : réponse directe à « des agents de dev » ; `runtime` peut devenir un simple label.

### 12.2 (b) Images OCI converties en ext4 (effort : moyen)

Chaîne **exécutée ici** (devbox, e2fsprogs 1.47.0, `crane` installé par `go install` dans un dossier jetable, sans root ; images tirées de Docker Hub) :

| Étape | Commande | Résultat mesuré |
|---|---|---|
| Export | `crane export ubuntu:24.04 u.tar` | 3,8 s, tar de 80 718 848 octets ; `node:20-bookworm-slim` : 8,0 s, 201,6 Mo ; `alpine:3.20` : 2,2 s, 8,1 Mo (surtout du réseau) |
| Extraction | `tar -xpf u.tar -C root --no-same-owner` | 0,5 s, 3 442 entrées (2 586 fichiers, 659 dossiers, 195 liens symboliques, 2 liens physiques), 84 Mo |
| Image | `truncate -s 1G a.ext4 ; mke2fs -q -t ext4 -d root -F a.ext4` | 0,7 s ; 1 Gio apparent, 117 Mo réellement alloués (fichier creux) |
| Propriétaires | commandes `sif <chemin> uid/gid` générées depuis les en-têtes du tar, puis `debugfs -w -f` | 6 884 commandes, 1,6 s ; `e2fsck -fn` propre ; `/etc/shadow` passe de 1001:1001 à 0:42 |

Ce qui a été constaté, et les pièges : [mesure ici]

- **Propriétaires.** `mke2fs -d` prend uid et gid du fichier sur disque. Une extraction sans root donne tout à l'utilisateur courant (`/etc/shadow` en 1001:1001). `unshare --map-root-user` est refusé sur cette machine (« write failed /proc/self/uid_map: Operation not permitted » ; `/etc/subuid` existe mais `newuidmap` est absent) ; `fakeroot`, `umoci` et `buildah` ne sont pas installés. La correction par `debugfs` (comme `install-agent.sh`) marche sans aucun privilège. Elle ne demande qu'un script (Python, Go) qui lit les en-têtes du tar.
- **Bits setuid.** Sans `-p`, `tar` les perd (`/usr/bin/passwd` en 0755) ; avec `-p`, `-rwsr-xr-x` est conservé. Les images `a.ext4` et `d.ext4` mesurées ci-dessus viennent d'une extraction sans `-p` (passwd en 0755) : le bit setuid et la correction des propriétaires ont été vérifiés dans deux arbres séparés, pas dans la même image. Le script B1/B2 devra enchaîner les deux.
- **Xattrs et capacités de fichier** (`security.capability`, utilisé par `ping` sur certaines images) : `ubuntu:24.04` n'a aucun en-tête PAX, donc rien n'a été testé. `debugfs` sait poser un attribut étendu (`ea_set`) ; à vérifier avant d'accepter des images qui en ont. [incertain]
- **Fichiers spéciaux.** Aucun nœud de périphérique dans les trois images ; `mknod` demande root, `debugfs` a une commande `mknod`. [incertain]
- **`mke2fs -d` sur un tar** demande e2fsprogs 1.47.1 ; la version ici est 1.47.0, je ne l'ai pas essayé. Passer par un dossier marche partout. [doc]
- **Sécurité de l'extraction.** `tar` retire `..` et le `/` initial par défaut. E2B utilise `chrootarchive` par prudence (images d'inconnus). Pour des images choisies par l'auteur, ce n'est pas un sujet ; pour des images d'utilisateurs, ce serait à refaire. [déduction]
- **Pas d'init, pas d'outils.** `ubuntu:24.04` en OCI n'a ni `/sbin/init`, ni binaire `systemd`, ni `systemctl`, ni `multi-user.target`. `/usr/lib/systemd/system` ne contient que 15 fichiers d'unités de paquets (apt, dpkg, e2scrub). Il y a 297 programmes dans `/usr/bin`, mais pas de `git`, `curl`, `python3`, `sudo`, ni `ip` (seul `apt` est là). Une image OCI est une base, pas une image de dev.
- **Fichiers de configuration vides.** `etc/resolv.conf` et `etc/hosts` : 0 octet ; `etc/hostname` : `localhost.localdomain` ; `etc/fstab` : un commentaire. fire2 doit les écrire, comme les couches synthétiques d'E2B (§1). Le nom d'hôte est lu par l'agent de fire2 (`cmd/agent/init.go`, `hostnameFrom`) : écrire `/etc/hostname` suffit. Pour `resolv.conf`, deux cas : fichier ordinaire (Alpine, `-slim`) ; lien symbolique vers `/run/systemd/resolve/` (images Ubuntu avec systemd-resolved), où il faut supprimer le lien avant d'écrire. [déduction]
- **Choix de l'init.** L'agent de fire2 est un exécutable statique qui monte lui-même `/proc`, `/sys` et `/dev` quand il est PID 1 (`initMounts`, [init.go:61](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L61)). Les dossiers de montage `proc`, `sys`, `dev`, `run`, `tmp` existent dans `ubuntu:24.04` (`tar -t`) ; l'agent monte aussi `/dev/pts`, `/dev/shm` et, si possible, `cgroup2`. Une image OCI **sans systemd** démarre donc si on y copie l'agent dans `/usr/local/bin/fire2-agent`, qu'on crée `/home/user` et qu'on passe `init=/usr/local/bin/fire2-agent`. Les étapes systemd de `install-agent.sh` (unité, masquage, cible par défaut) ne servent plus : il faut une variante « agent seul » du script. C'est l'avantage de fire2 sur le provisioning d'E2B, qui installe systemd dans chaque image. Non exécuté (pas de `/dev/kvm`). [déduction]
- **`umoci`** : l'option `--rootless` de `umoci unpack` existe (man, lu le 2026-12-23) ; non essayée. [doc]
- **Un volume thin de base par image** : généraliser `base.env` (un `BASE_THIN_ID` par image) et brancher `image`/`runtime` sur ce catalogue. Liste blanche d'images au début : les images arbitraires n'ont ni init, ni `resolv.conf`, ni outils. [déduction]

Ce que ces mesures ne disent pas : le coût dans la VM (boot de l'image, provisioning) et la taille d'un diff de snapshot. Aucune VM n'a pu tourner ici. Les décisions « fichier creux / discard » restent des déductions. [incertain]

### 12.3 (c) Dockerfile (effort : élevé, après les snapshots)

Analyser le Dockerfile côté client comme le SDK (étapes `RUN`/`COPY`/`ENV`/`USER`/`WORKDIR`, multi-stage refusé), exécuter chaque étape dans une VM de build, un snapshot par étape avec un hash pour le cache (§4). Dépend des snapshots et du réseau ; à garder pour la fin. Piste à explorer plus tard : si chaque couche est un volume thin pris à partir de la couche précédente, le cache par couche local ne demande pas de diff exporté, seulement un nom de volume lié au hash. [déduction, non testé]

### 12.4 Découpage en tâches de 1 à 2 h, avec preuve

Chaque étape finit par une démonstration. Les tâches sont indépendantes dans l'ordre indiqué. « Preuve » = ce qu'un relecteur peut vérifier sans croire l'auteur.

**Étape T0 : socle à jour. Démo : le test de fumée réel passe sur Firecracker 1.19.0 et un noyau 6.18.** (avant tout snapshot)

| # | Tâche | Preuve |
|---|---|---|
| T0.1 | Passer `firecracker_version` à `1.19.0` et le sha256 à `400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a` | le playbook Ansible finit sans erreur ; `firecracker --version` affiche `v1.19.0` sur le worker de test |
| T0.2 | Faire exécuter le nouveau binaire par le wrapper XSAVE de la devbox, puis lancer les tests jailer | sortie des tests jointe à la PR ; `ps` montre Firecracker en PID 1 de son espace de noms |
| T0.3 | Corriger les mentions de 1.16 (`ARCHITECTURE.md` lignes 27, 67, 90 et `client_test.go:63`) | `grep -rn "1\.16" docs internal` ne renvoie plus de version périmée |
| T0.4 | Télécharger `vmlinux-6.18.65` et sa config depuis le bucket CI, les copier dans le stockage de fire2, noter les sha256 | `sha256sum` égale la valeur écrite dans `firecracker_kernel_sha256` |
| T0.5 | Lancer `check-config.sh` de moby sur la config et committer la sortie ; écrire la décision pour `IP_NF_RAW` | le fichier de sortie est dans le dépôt ; aucune ligne « missing » dans « Generally Necessary » hors IPVS et raw |
| T0.6 | `make firecracker-smoke` avec le nouveau noyau | `PASS` et `uname -r` renvoie `6.18.65` par `exec` |
| T0.7 | Lire au démarrage du worker un petit fichier `versions` (noyau, Firecracker, sha) et les journaliser | les deux versions apparaissent dans le journal de démarrage |

**Étape A : une image de dev unique. Démo : dans un sandbox, un agent compile et lance un programme C, Python, Node et Go, sans réseau.**

| # | Tâche | Preuve |
|---|---|---|
| A1 | Écrire la liste versionnée des paquets de l'image de dev | fichier relu ; chaque paquet a une ligne de justification |
| A2 | Construire l'image sur un runner de CI (Dockerfile Ubuntu 24.04 + liste) et l'exporter en ext4 avec la chaîne §12.2 | `e2fsck -fn` propre ; taille notée dans la PR |
| A3 | Ajouter à `install-agent.sh` un mode « agent seul » (sans systemd) | l'image démarre avec `init=/usr/local/bin/fire2-agent` ; le script échoue si l'agent n'est pas statique, comme avant |
| A4 | Importer l'image dans le pool avec `fire2-thinpool-import-base` | `base.env` mis à jour ; `df -h /` dans un sandbox montre la taille attendue |
| A5 | Test de bout en bout : `exec` de `python3 --version`, `node -v`, `go version`, `gcc --version` | test vert dans la CI |
| A6 | Mesurer le temps de boot jusqu'à l'agent prêt (10 essais) avec et sans systemd, et la taille de l'image | tableau dans la documentation, avec médiane et écart |
| A7 | Faire de `runtime` un label documenté (message d'erreur clair pour une valeur inconnue) | un test d'API renvoie 400 pour une valeur inconnue ; la description MCP ne dit plus « même système de fichiers » à tort |

**Étape B : images OCI du catalogue. Démo : un sandbox créé à partir de `node:20-bookworm-slim` répond à `node -v`.**

| # | Tâche | Preuve |
|---|---|---|
| B1 | Script `oci-to-ext4` : export, extraction `-p`, `mke2fs -d`, `e2fsck` | `alpine:3.20` produit une image saine ; temps affiché par le script |
| B2 | Correction des propriétaires par `debugfs sif` depuis les en-têtes du tar | `debugfs stat /etc/shadow` donne uid 0, gid 42 sur `ubuntu:24.04` ; `/usr/bin/passwd` garde le bit setuid |
| B3 | Injection de l'agent (mode agent seul), de `/home/user` et de `/etc/hostname` dans l'image convertie | boot réel et `exec id` répond |
| B4 | Cas d'erreur : image trop grande, tag inexistant, architecture non amd64, entrée de tar avec `..` | quatre tests, chacun avec un message d'erreur lisible |
| B5 | Un volume thin de base par image (`base.env` multiple) | deux images importées, deux sandboxes d'images différentes en même temps |
| B6 | Le champ `image` de l'API pointe sur le catalogue (liste blanche) | test de bout en bout `alpine` et `node` |
| B7 | (après l'étape réseau) écrire `/etc/resolv.conf` dans l'image ou au boot | `getent hosts <nom>` résout dans le sandbox |

**Étape C : Dockerfile (après les snapshots disque). Démo : un second build identique n'exécute aucune étape.**

| # | Tâche | Preuve |
|---|---|---|
| C1 | Parseur des étapes `FROM`, `RUN`, `COPY`, `ENV`, `WORKDIR`, `USER` (multi-stage refusé) | tests à table, dont les refus |
| C2 | Exécuter un `RUN` dans une VM de build et conserver le disque obtenu | le disque contient l'effet du `RUN` (fichier créé) |
| C3 | Hash de couche = hash(parent, instruction, hash des fichiers) | modifier une ligne invalide cette couche et les suivantes, pas les précédentes |
| C4 | Reprendre une couche en cache | un second build identique affiche zéro étape exécutée |

Total estimé : T0 environ 10 h, A environ 10 h, B environ 12 h, C à réévaluer après les snapshots. [déduction : somme des tâches]

## 13. À ne pas copier

| Élément E2B | Raison |
|---|---|
| Loop mount + rsync + overlayfs sur l'hôte | exige root et noyau hôte 6.8 ou plus ; l'approche sans root de fire2 est plus simple à installer |
| Provisioning multi-distribution (rhel, alpine, nixos, arch) | matrice de tests énorme ; une seule distribution suffit pour un projet d'une personne |
| Installer systemd et les paquets à chaque build de base | lent et fragile ; fire2 démarre en 0,45 s avec l'agent en PID 1 |
| Feature flags LaunchDarkly pour noyau, Firecracker, envd, disque | E2B marche sans clé (valeurs par défaut, variables `DEFAULT_*`), mais le modèle de versions par flag n'a de sens qu'avec une flotte ; une variable d'environnement ou un fichier de config suffit |
| Index de cache et stockage objet distant, URL pré-signées | utile à l'échelle d'un cloud ; fire2 a un disque local par worker |
| Fork Firecracker (API mémoire/pages sales) | coûteux à maintenir (lignes récentes privées) ; Firecracker amont sait déjà faire des snapshots complets et différentiels |
| Noyaux "android", versions multiples de noyau/Firecracker par template | inutile pour des agents de dev |
| Tuning envd (realtime IO, OOM -1000, GOMEMLIMIT) | réponse à un problème de charge que fire2 n'a pas encore |
| Phase optimize (préchargement mémoire) | optimisation tardive, après des snapshots stables |
| Disque par NBD en espace utilisateur, avec ses automates de fermeture (paquet `rootfs` : 4 689 lignes de Go, tests compris) | né du besoin de lire un disque de base distant à la demande ; dm-thin donne déjà la copie sur écriture dans le noyau, avec un disque de base local |
| Scellage en arrière-plan, cache échangé à chaud | résout une latence de pause à l'échelle ; inutile avant des snapshots qui marchent |
| Profils d'invité (`GuestProfiles`), `AlwaysResume`, images « managed » | points d'extension d'une plateforme à plusieurs éditions ; absents du dépôt public |
| Registre Redis des builds en cours d'envoi, proxy de registre en TLS mutuel | multi-tenant et multi-nœuds à grande échelle ; un téléchargement complet et une somme sha256 suffisent au début |
| Changer la version de Firecracker d'un sandbox existant | un snapshot ne se reprend qu'avec le binaire qui l'a pris (1.16.2 contre 1.16.1) : ne pas monter pendant qu'un snapshot est en vie |

À copier ou adapter : le principe "un champ de métadonnées par template avec noyau + version de Firecracker" (copier, dès les snapshots, car un snapshot ne se reprend qu'avec la même version) ; `rootflags=discard` dans les arguments noyau (à copier avec les snapshots ou dm-thin, mais seulement après être passé à Firecracker 1.17 ou plus (1.19 conseillée, §6.1) et avoir activé `discard` sur le drive, moteur `Sync` ; sinon sans effet [déduction]) ; la liste d'options noyau du §5 (copier comme check-list) ; la vérification `e2fsck` après chaque construction (copier, fire2 le fait déjà) ; `fsfreeze` + `sync` avant un snapshot (copier).

## Incertitudes

- Lignes `v1.14-0` et `v1.17-0` du fork Firecracker : source privée, patchs inconnus. [incertain]
- Les versions de noyau et de Firecracker sont absentes des hash de couche : relu dans `baseLayerKey` et `steps/hash.go`. L'effet pratique (une couche garde son noyau) reste une déduction. [déduction]
- Docker dans la VM : seule la doc E2B l'affirme ; aucune mesure ici, pas de `/dev/kvm`. Le comportement de Docker 28 sans table `raw` vient de forums et d'un bug Gentoo, sans note de version Docker lue. [incertain]
- Aucune VM n'a tourné : temps de boot d'une image, provisioning, taille d'un diff de snapshot, durée de compilation d'un noyau 6.18 et effet réel de `discard` sur le pool dm-thin restent non mesurés. Les seules mesures sont celles de la chaîne OCI vers ext4 côté hôte (§12.2), sur une devbox partagée de 8 vCPU : à prendre comme ordre de grandeur. [incertain]
- Chaîne OCI vers ext4 : exécutée avec `crane`, `tar`, `mke2fs -d`, `debugfs` sur trois images (`ubuntu:24.04`, `node:20-bookworm-slim`, `alpine:3.20` pour l'export seul) ; non testés : xattrs et capacités de fichier, nœuds de périphérique, `mke2fs -d` sur un tar (e2fsprogs 1.47.1 absent), `umoci`, `buildah`, `fakeroot` (absents), espace de noms utilisateur (refusé ici).
- Que `rootflags=discard` soit inopérant sans `VIRTIO_BLK_F_DISCARD` côté Firecracker : déduction, non testée. Que dm-thin fasse suivre les discards au disque de données : défaut du noyau supposé, tableau lu mais effet non testé. [déduction]
- Le 6.18 invité : officiel depuis la 1.17.0 (tranché en §5.2). Reste incertain : que la 1.16.1 puisse booter un 6.18 (jamais testé par l'amont) ; que le noyau de CI boote dans fire2 (aucune VM ici) ; le gain réel du mode PCI contre MMIO (aucune mesure).
- Le but du proxy de registre en TLS mutuel d'E2B et le sens du dernier champ de l'argument `ip=` (nom du TAP au lieu d'une IP DNS) : lus, intention non confirmée. [incertain]
- `thin_delta` / `reserve_metadata_snap` pour lister les blocs changés d'un volume thin : cité depuis la documentation du noyau de mémoire, non relu ni essayé ici. [incertain]
- Les profils d'invité d'E2B autres que le profil par défaut ne sont pas dans le dépôt public : leur contenu (Android, etc.) est inconnu. [incertain]
- Les numéros de ligne ont été rouverts le 2026-12-23 ; les chemins sans lien sont relatifs à `packages/orchestrator/pkg/template/build/` sauf indication contraire.

## Sources

- e2b-infra (`1753014`) : `packages/orchestrator/pkg/template/build/` (`builder.go`, `phases/base/{builder,provision,hash,files}.go`, `provision.sh`, `distro/`, `core/rootfs/` dont `files/resolv.conf.tpl`, `core/oci/oci.go` et `auth/`, `core/filesystem/ext4.go`, `layer/`, `phases/{steps,finalize,optimize,ensurefreedisk}/`, `storage/cache/cache.go`), `packages/orchestrator/pkg/template/server/create_template.go`, `packages/orchestrator/pkg/sandbox/{rootfs,block,nbd,guest,fc,network,template}/`, `sandbox.go`, `envd_vsock.go`, `packages/orchestrator/pkg/factories/run.go`, `packages/orchestrator/README.md`, `.github/actions/host-init/init-client.sh`, `packages/shared/pkg/{featureflags/flags.go,fcversion,storage/*,storage/header/*}`, `firecracker/fc-kernels/` (configs, `README.md`, `kernel_versions.txt`), `firecracker/fc-versions/`, `embed/docs/REFERENCE.md`.
- E2B SDK (`3740c66`) : `packages/js-sdk/src/template/{index,readycmd,dockerfileParser,consts}.ts`.
- Firecracker (`4c43556` = v1.19.0 + 20 commits sur `main`, d'où l'entrée « Unreleased » du CHANGELOG et le snapshot 14 ; `git show v1.19.0:` pour le tag) : `CHANGELOG.md`, `docs/{RELEASE_POLICY,kernel-policy,getting-started,block}.md`, `docs/api_requests/block-discard.md`, `docs/snapshotting/{snapshot-support,network-for-clones}.md`, `resources/guest_configs/`, `resources/rebuild.sh`, `src/vmm/src/arch/x86_64/kvm.rs`, `src/vmm/src/persist.rs`, `src/vmm/src/snapshot/mod.rs`, `tools/functions`.
- Releases GitHub de Firecracker : v1.16.2 (note sur le format de snapshot) et v1.19.0 (somme sha256 de l'archive x86_64), lues par l'API le 2026-12-23.
- Bucket public de CI de Firecracker, préfixe `firecracker-ci/20261223-b7cee793f541-0/x86_64/` : listing et téléchargement des configs `vmlinux-6.18.65.config` et `vmlinux-6.1.188.config` (2026-12-23). Tags de `amazonlinux/linux` listés par l'API GitHub.
- moby `contrib/check-config.sh` (commit `01573380`, 2026-11-04), lancé sur trois configs. Bug Gentoo https://bugs.gentoo.org/950389 et fils du forum NVIDIA Jetson sur Docker 28 (2026-12-23).
- API GitHub compare entre `e2b-dev/firecracker` et `firecracker-microvm/firecracker` (tags v1.12.1, v1.14.1).
- fire2 (`3ab2f45`) : `rootfs/install-agent.sh`, `internal/packages/{sandboxmgr/vm.go,thin/pool.go,runtime/client.go,orchestrator/http.go,worker/monitoring.go}`, `cmd/agent/init.go`, `cmd/firecracker-smoke/main.go`, `README.md`, `docs/ARCHITECTURE.md`, `ansible/roles/fire2_worker/` (`defaults/main.yml`, `files/fire2-thinpool-up`).
- Docs : https://docs.e2b.dev/template/examples/docker ; https://e2fsprogs.sourceforge.net/e2fsprogs-release.html ; https://raw.githubusercontent.com/moby/moby/master/contrib/check-config.sh.
- Mesures de la chaîne OCI vers ext4 : exécutées le 2026-12-23 avec `crane` (go-containerregistry, installé par `go install` dans un dossier jetable), `tar`, `mke2fs` 1.47.0 et `debugfs` ; rien d'installé sur le système.
