# Firecracker : les snapshots, ce que garantit et ne garantit pas la VMM

Base : Firecracker au commit `4c43556` (tag v1.19.0 présent, branche main, format d'état 14.0.0 non publié). fire2 épingle la version 1.16.1 ([ansible/roles/fire2_worker/defaults/main.yml:38](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38)). Les écarts entre les deux sont signalés à chaque fois. Tags : [code], [doc], [mesure tierce], [déduction], [incertain]. La machine de recherche n'a pas /dev/kvm : aucune mesure de VM n'a été faite, tout vient de la lecture du code, des docs et des issues.

## En bref

- Un snapshot Firecracker = deux fichiers (état de la VMM + mémoire du guest) pris sur une VM en pause. Le disque n'en fait pas partie : il reste à la charge de l'appelant. [code]
- La VMM garantit : la cohérence interne état/mémoire (périphériques sauvés avant KVM, I/O disque vidangées), la détection de corruption du fichier d'état (CRC64), le refus d'un format de version majeure différente. [code]
- Elle ne garantit pas : un hôte compatible (le CPU n'est pas vérifié, seulement un avertissement si le fabricant change), la cohérence du disque, l'unicité de l'entropie hors du guest Linux récent, l'horloge murale, ni la survie du guest si le fichier mémoire ou le handler UFFD disparaît. [code][doc]
- Deux modes de chargement mémoire : mmap privé du fichier (simple, le fichier doit rester immuable et vivant) ou UFFD (un processus handler sert les pages ; s'il meurt, le vCPU qui fautera ensuite reste bloqué pour toujours). [code][doc]
- Les connexions vsock sont coupées à la restauration, les listeners du guest restent. Le socket Unix côté hôte n'est pas supprimé avant le bind : un fichier résiduel donne EADDRINUSE. [code]
- Le tap est rouvert par son nom enregistré. Un clone doit donc retrouver un tap de même nom (dans un netns à part) ou utiliser `network_overrides` (1.12+). [code][doc]
- Le format d'état change de version majeure sans compatibilité ascendante : v1.16.0 = 10, v1.16.2 = 11 (bump dans une release de correctif), v1.19.0 = 13. fire2 en 1.16.1 produit du format 10 ou 11 selon le correctif exact : à vérifier. [code][incertain]
- Pour fire2 : les snapshots sont réalisables avec le pin 1.16.1, mais `drive_overrides` et SharedMemfd (1.19) n'y sont pas ; il faut décider du chemin de disque figé et de l'unicité des clones avant d'écrire le code. Voir la dernière section.

## 1. Les états d'une VM et ce que « pause » veut dire

`VmState` a trois valeurs : NotStarted, Paused, Running ([vmm_config/instance_info.rs:9](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vmm_config/instance_info.rs#L9)). [code]

| Action API | Quand | Effet |
|---|---|---|
| LoadSnapshot | avant le boot seulement | construit la VM depuis les fichiers ; refusé si des ressources de boot sont déjà configurées |
| Pause / Resume | VM démarrée | arrête / relance les vCPU |
| CreateSnapshot | VM en pause seulement | écrit les deux fichiers |

Pause ne fait que parquer les vCPU ([lib.rs:544](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/lib.rs#L544)). Pendant la pause, l'émulation des périphériques n'est plus pompée : la boucle d'événements de l'adaptateur API ne tourne plus tant que l'état est Paused. [code] Conséquence : une E/S disque lancée juste avant la pause n'est « terminée » qu'après vidange, d'où l'étape `prepare_save` plus bas.

Conditions de `can_snapshot` ([lib.rs:473](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/lib.rs#L473)) : KVM présent, VM en pause, pas de vhost-user-block ni de passthrough VFIO ; un snapshot Diff est refusé après le hotplug de tels périphériques. [code]

Si une restauration échoue, Firecracker marque `fatal_error` (« process too dirty ») et sort ([rpc_interface.rs:741-784](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/rpc_interface.rs#L741)). Il faut donc compter un processus neuf par tentative de restauration, ce qui colle avec un jailer par VM. [code][déduction]

## 2. Flux de création et de restauration

```
CREATE (VM en pause)                         LOAD (processus neuf, avant boot)
  can_snapshot ───────────────┐                lire fichier d'état
  save_state                  │                  magic + version + bitcode + CRC64
    1. état des périphériques │ (avant KVM,      refus si MAJEUR différent
       prepare_save: drain+   │  voir 3)         ou MINEUR > binaire
       fsync disque,          │                vérifs: vendor CPU (avertit seulement)
       TRANSPORT_RESET vsock  │                backend mémoire:
    2. état KVM, vCPU         │                  File : mmap MAP_PRIVATE du fichier
  snapshot_state_to_file ─────┤                  Uffd : mmap anonyme + socket + handler
    (CRC64, fsync optionnel)  │                recréer périphériques
  commit_dirty                │                  net : rouvre le tap par son nom
  snapshot_memory_to_path ────┘                  block : rouvre disk_path, relit capacité
    Full: toute la mémoire                       vsock : bind du socket UDS
    Diff: pages sales seulement                  VMGenID : NOUVEL identifiant aléatoire
  can_create_diff_snapshots = true             restaurer horloges (tsc, kvmclock)
                                               resume (option) ou rester en pause
```

L'ordre de création (`can_snapshot`, `save_state`, écriture de l'état, `commit_dirty`, écriture de la mémoire, puis activation des Diff) est dans [persist.rs:148-184](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L148). [code] Le commentaire de [lib.rs:594](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/lib.rs#L594) explique pourquoi les périphériques passent avant KVM : le moteur block asynchrone peut modifier le transport virtio et envoyer une interruption ; si l'état KVM était pris avant, cette interruption serait perdue à la reprise. [code]

## 3. Snapshots complets et différentiels

Le fichier mémoire n'est pas tronqué si sa taille est déjà la bonne (cas d'un fichier qui sert de backing à la VM elle-même) ; les emplacements débranchés (hotplug virtio-mem) deviennent des trous ([vstate/vm.rs:722](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/vm.rs#L722)). [code]

| | Full | Diff |
|---|---|---|
| Contenu | toute la mémoire | pages sales depuis le dernier snapshot ou le boot |
| Sans `track_dirty_pages` | tout est écrit | repli sur `mincore` : pages résidentes, sur-approximation |
| Avec suivi | bitmap KVM + bitmap Firecracker, mais tout est écrit si Full | seules les pages sales |
| Reprenable seul | oui | non : à fusionner sur une base avec `snapshot-editor` |
| Statut | GA depuis 1.13 | toujours developer preview ([snapshot-support.md:123](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L123)) |

- `take_dirty_bitmap` lit `KVM_GET_DIRTY_LOG` et la bitmap interne ([vm.rs:619](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/vm.rs#L619)). Sans suivi, `resident_pages` interroge `mincore` page par page ([vm.rs:646](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/vm.rs#L646), [vm.rs:868-873](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/vm.rs#L868)) : cela suppose le swap désactivé, sinon une page évincée est vue absente. [code]
- En cas d'erreur d'écriture, les pages sales sont remises dans la bitmap. [code]
- `track_dirty_pages` n'est pas sauvé dans l'état : il faut le redemander au chargement. [doc]
- Piège connu de fusion (issue #2802) : fusionner un Diff avec une copie qui saute les blocs de zéros (`dd conv=sparse`) corrompt la mémoire, car une page remise à zéro depuis la base est omise et la page de la base « gagne ». Il faut les API de fichiers creux (SEEK_DATA / SEEK_HOLE) ou `snapshot-editor`. [mesure tierce]
- Deux snapshots consécutifs après une même pause peuvent donner des fichiers d'état différents ; seul le premier est valide (commentaire dans #2802). [incertain]
- Correctifs notables : 1.8 #4536 (le premier Diff après un Full ne contenait pas tout le nécessaire), 1.15 #5705 (corruption d'un Diff avec plusieurs slots mémoire : plus de 3 Gio ou hotplug). [doc]

## 4. Fichier d'état : contenu et versions

Disposition : magic u64 (x86 `0x0710_1984_8664_0000`, ARM `0x0710_1984_AAAA_0000`, [snapshot/mod.rs:41-44](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/snapshot/mod.rs#L41)), version `MAJEUR.MINEUR.PATCH`, état sérialisé en bitcode, CRC64 sur les 8 derniers octets. Limite de lecture 10 Mo ([mod.rs:49](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/snapshot/mod.rs#L49)). [code]

Règle de chargement : le majeur doit être égal à celui du binaire et le mineur inférieur ou égal. Bitcode n'admet aucun changement compatible, donc toute modification de structure incrémente le majeur. [code] Le CRC détecte la corruption, pas la malveillance : le modèle de menace considère les fichiers de snapshot comme de confiance. [doc]

`MicrovmState` contient : `vm_info`, `kvm_state`, `vm_state`, `vcpu_states`, `device_states`. `VmInfo` : taille mémoire, SMT, template CPU, source de boot, hugepages, ports PCIe. [code]

Version du format selon le tag (lue dans `persist.rs` de chaque tag via l'API GitHub) :

| Tag | 1.7 | 1.8 | 1.9 | 1.10 | 1.11 | 1.12 | 1.13 | 1.14 | 1.15 | 1.16.0 | 1.16.2 | 1.17 | 1.18 | 1.19 | main |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Majeur | 1 | 2 | 3 | 3 | 5 | 6 | 8 | 8 | 9 | 10 | 11 | 12 | 12 | 13 | 14 |

Le tag 1.16.1 (celui de fire2) porte `Version::new(10, 0, 0)` : vérifié à l'instant sur GitHub. Un snapshot pris en 1.16.1 est donc illisible par un binaire 1.16.2 ou plus récent (majeur différent), et ainsi de suite. [code] La version 1.7 a introduit un versionnement indépendant et cassé tous les snapshots antérieurs (issue #4676) ; la demande de compatibilité ascendante a été refusée : on régénère les snapshots à chaque montée de version. [mesure tierce]

## 5. Compatibilité hôte, CPU, noyau

- `snapshot_state_sanity_check` ([persist.rs:311](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L311)) appelle `validate_cpu_vendor` ([persist.rs:220](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L220)) qui n'émet qu'un avertissement si le fabricant diffère : rien n'empêche de restaurer sur un autre CPU. [code]
- Doc : mêmes caractéristiques CPU et même config hôte ; Intel vers AMD et l'inverse ne sont pas pris en charge ([versioning.md:132](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/versioning.md#L132)). Sur ARM, GICv2 et GICv3 ne sont pas interchangeables. Le MSR TSX_CTRL n'est pas préservé sans template CPU. [doc]
- Changer de noyau hôte est « instable » ; seul cas documenté : 5.10 vers 6.1 sur matériel identique, pas l'inverse. [doc]
- Restauration sur une flotte hétérogène : sans template CPU commun, le guest peut utiliser une instruction que l'hôte cible n'a pas, avec un plantage au hasard du code exécuté. [déduction]
- Sur x86, l'hôte du snapshot doit utiliser une horloge TSC pour que `KVM_CLOCK_REALTIME` soit présent (voir section 11). [code]

## 6. Chargement de la mémoire

### 6.1 Backend File (mmap privé)

`snapshot_file` mappe le fichier en `MAP_PRIVATE` à partir de l'offset 0 ([vstate/memory.rs:1104](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/memory.rs#L1104)), avec `MAP_NORESERVE` pour les régions anonymes ([memory.rs:178](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/memory.rs#L178)). Les lectures viennent du page cache, les écritures du guest créent des copies privées : le fichier lui-même n'est jamais modifié. Il doit rester immuable et présent pendant toute la vie de la VM, sinon les pages non encore touchées changent sous le guest. [code][déduction]

Un fichier mémoire peut être partagé par plusieurs clones : chacun a sa copie privée-à-l'écriture et le page cache sert tout le monde. [déduction]

### 6.2 Backend Uffd (userfaultfd)

`guest_memory_from_uffd` ([persist.rs:632](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L632)) crée une mémoire anonyme, l'enregistre auprès d'un objet uffd en exigeant `EVENT_REMOVE`, en mode non bloquant, `user_mode_only(false)` ([persist.rs:675-681](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L675)). [code] Puis Firecracker se connecte au socket Unix du handler et envoie un message JSON (régions, avec adresse virtuelle de base, taille, offset, `page_size`, et le champ obsolète `page_size_kib` qui contient en réalité des octets ; à supprimer en 2.0) avec l'uffd en SCM_RIGHTS ([mem_backend.rs:41](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/mem_backend.rs#L41), [mem_backend.rs:54](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/mem_backend.rs#L54)). [code]

Points sans équivoque :
- Après ce message, Firecracker ne lit ni n'écrit plus sur le socket, et il ne le ferme pas (`forget`, [mem_backend.rs:132](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/mem_backend.rs#L132)) : le handler peut détecter la fin de Firecracker via `SO_PEERCRED` ou la fermeture. [code][doc]
- Si le handler meurt, le prochain défaut de page d'un vCPU bloque ce vCPU pour toujours ; il faut surveiller le handler et prévoir un recyclage ([handling-page-faults…md:156-166](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/handling-page-faults-on-snapshot-resume.md#L156)). [doc]
- Sur noyau 6.1, l'accès passe par `/dev/userfaultfd` (le jailer le crée dans le chroot s'il existe, voir section 14). [doc][code]
- Les événements remove (balloon, hotplug) bloquent les ioctl de l'uffd avec EAGAIN tant qu'ils ne sont pas lus, et peuvent arriver dans un ordre non causal : le handler d'exemple l'explique en commentaire ([examples/uffd/on_demand_handler.rs:31-70](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/examples/uffd/on_demand_handler.rs#L31)). [code]
- Un panic du handler d'exemple tue Firecracker par SIGKILL, il réessaie la réception du fd jusqu'à 5 fois, mappe le fichier avec MAP_POPULATE et ignore EEXIST sur UFFDIO_COPY. [code]
- L'issue #5566 (kernel panic avec balloon à la reprise) a été attribuée par son auteur à une course dans son propre handler. [mesure tierce]

| | File | Uffd |
|---|---|---|
| Complexité | aucune | un processus à écrire et à superviser |
| Latence première page | faute de page cache, lecture disque | choix du handler (préchargement, réseau, compression) |
| Hugepages 2M hugetlbfs | refusé (`HugetlbfsSnapshot`, [persist.rs:465](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L465)) | possible |
| Balloon | coûteux : jusqu'à 2 VMA par discard, limite `vm.max_map_count` 65530 | recommandé |
| Mort du composant | fichier supprimé : comportement indéfini | handler mort : vCPU bloqué |

SharedMemfd (dev preview, 1.19) : le message de handshake porte deux descripteurs, uffd puis memfd ; hors périmètre du pin 1.16.1. [doc]

### 6.3 Hugepages et balloon

- THP transparente ne s'intègre pas avec UFFD ; la 2M explicite exige Uffd ou SharedMemfd. Le suivi des pages sales opère à 4 Ko, ce qui annule le bénéfice des grandes pages. SharedMemfd avec THP n'est pas sûr avant Linux 6.4. `MADV_DONTNEED` sur hugetlbfs exige un hôte 5.18 ou plus. [doc]
- Balloon sous backend File : `discard_range` ([memory.rs:733](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/memory.rs#L733)) passe par `remap_anonymous_range` ([memory.rs:796](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/memory.rs#L796)) car `MADV_DONTNEED` sur un mapping privé de fichier relirait l'ancien contenu. [code]
- Avec hugetlbfs le balloon classique ne libère rien : utiliser free page hinting ou reporting. À la restauration le hinting repart toujours avec `cmd_id` en arrêt. [doc]

## 7. Vsock

À la création, `prepare_save` envoie TRANSPORT_RESET **sur la VM d'origine** ([vsock/device.rs:488](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/vsock/device.rs#L488)) : les connexions établies sont donc coupées côté guest. [code] À la restauration, les connexions sont fermées, les listeners du guest sont conservés et le CID est mis à jour. [doc]

Côté hôte, le backend fait `UnixListener::bind(uds_path)` sans supprimer le chemin avant ([unix/muxer.rs:348](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/vsock/unix/muxer.rs#L348)) : un fichier résiduel d'un autre processus donne `EADDRINUSE`. [code] `vsock_override` (1.16.0) permet de changer le `uds_path` au chargement ; sans lui le chemin est celui du processus d'origine. [doc] Le port local dernier est sauvé depuis 1.15 ; le port hôte-initié est dans [2^30, 2^31) ; limite de 1023 connexions. [doc]

Correctifs : 1.16.0 #5882 (RX avant l'acquittement de TRANSPORT_RESET), 1.16.1 #5958 (descripteur TX en vol). Le pin 1.16.1 les a. [doc]

Conséquence côté agent : un agent qui ouvre ses connexions vers l'hôte doit rouvrir après une restauration. Un agent qui écoute (cas de fire2, port 1024, [cmd/agent/main.go:13](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L13)) survit, mais l'hôte doit se reconnecter. [déduction]

## 8. Réseau

`Net::new` rouvre le tap par le nom enregistré ([net/persist.rs:98](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/persist.rs#L98), le nom est dans l'état, [persist.rs:38](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/persist.rs#L38)). L'état contient id, nom du tap, MAC, MTU, limiteurs de débit et état MMDS (la config, pas les données). [code][doc]

La configuration IP vit dans la mémoire du guest : après la restauration, le guest croit toujours avoir la même adresse. Le schéma recommandé ([network-for-clones.md:26-50](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L26)) : un netns par clone, un tap de même nom dans chaque netns, et de la NAT entre l'adresse invariante du guest et une adresse unique à l'hôte. [doc] `network_overrides` (1.12) permet de changer le nom du tap sans netns. [doc]

## 9. Disque

- Le contenu du disque n'est pas dans le snapshot ; seul `disk_path` y est ([block/virtio/persist.rs:106](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/block/virtio/persist.rs#L106)). Le chemin est rouvert tel quel ; la capacité est relue du fichier ([persist.rs:176](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/block/virtio/persist.rs#L176)) sans prévenir le guest. [code]
- `prepare_save` vide les E/S en vol et fait un fsync ; les erreurs sont seulement loguées ([worker.rs:285-287](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/block/virtio/worker.rs#L285)). [code] Avec le cache `Unsafe` (défaut), le flush du guest est ignoré par la VMM. [doc]
- Le cache de pages du guest vit dans la mémoire du snapshot : si le disque restauré diffère de celui du snapshot, le guest voit des données incohérentes avec son cache (issues #4036, #4014). [mesure tierce]
- `drive_overrides` (1.19) remplace le chemin au chargement ; le nouveau disque doit avoir un contenu identique. Une erreur de droits remonte comme « Virtio backend error: Error manipulating the backing file: Permission denied » ([test_snapshot_basic.py:488](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_snapshot_basic.py#L488)). [doc][code]

Règle à retenir : disque et mémoire forment une paire. Prendre le snapshot disque au même instant que la pause, sinon la restauration montre un disque en avance ou en retard sur la RAM. [déduction]

## 10. Horloges

| Sujet | Comportement | Version |
|---|---|---|
| kvmclock par défaut | reprend à l'instant du snapshot (le temps de pause n'est pas rattrapé) | fix #5809, 1.16 |
| `clock_realtime` | x86 seulement, exige `KVM_CLOCK_REALTIME` dans l'état et un hôte 5.16+ ; sinon `ClockRealtimeNotInState` | 1.16 |
| ARM | `UnsupportedClockRealtime` ([builder.rs:506](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/builder.rs#L506), [builder.rs:638](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/builder.rs#L638)) | |
| Chargement en pause | l'horloge est restaurée à la première reprise (`defer_clock_restore`, [arch/x86_64/vm.rs:95](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/arch/x86_64/vm.rs#L95)) | fix #6562, 1.19 |
| `KVM_KVMCLOCK_CTRL` | appelé avant la reprise pour éviter des soft lockups | 1.14, #5494 |
| TSC deadline | restauré après le TSC ; si 0, remplacé par le TSC | 1.8, #4666 |
| Offsets TSC entre vCPU | synchronisés (hôte 5.16+) | |

La date murale du guest reste celle du snapshot, sauf `clock_realtime` ; il faut aussi la resynchroniser côté guest (NTP, ou écriture depuis l'hôte par l'agent). [doc][déduction] L'issue #4099 (processus bloqués après reprise) venait du MSR TSC_DEADLINE restauré avant le TSC ; l'issue #5322 (soft lockups du watchdog) est corrigée par `KVM_KVMCLOCK_CTRL`. Le pin 1.16.1 a #4666 et #5494 mais pas #6562. [mesure tierce][doc]

VMClock (1.15) : `do_post_restore` incrémente `seq_count`, `disruption_marker` et `vm_generation_counter`, puis déclenche une interruption ([vmclock.rs:122](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/acpi/vmclock.rs#L122)). Il faut un noyau guest avec les patches (fusionnés dans Linux 7.0, rétroportés dans les noyaux microvm Amazon 5.10 et 6.1). [code][doc]

## 11. VMGenID, entropie et unicité des clones

- VMGenID : l'identifiant n'est **pas** sauvé. `from_parts` en génère un aléatoire de 128 bits ([vmgenid.rs:57-73](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/acpi/vmgenid.rs#L57)), et `restore` ([vmgenid.rs:147](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/acpi/vmgenid.rs#L147)) passe par ce même chemin : chaque restauration reçoit un nouvel identifiant, écrit en mémoire guest, avec une notification GSI. [code]
- Linux 5.18 et plus (ACPI) ou 6.10 (DeviceTree) réamorce son CRNG sur ce changement. Entre la reprise des vCPU et le réamorçage, il y a une fenêtre où deux clones peuvent tirer les mêmes octets. Un snapshot pris trop tôt au boot peut faire planter le guest. [doc]
- Au niveau applicatif ([random-for-clones.md:148-160](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L148)) : supprimer `/var/lib/systemd/random-seed`, noter que `boot_id` est identique entre clones, et sur noyaux < 5.18 réinjecter de l'entropie (RNDADDENTROPY, RNDRESEEDCRNG). Les graines de PRNG en mémoire des processus (Python, Go, openssl, jetons de session déjà tirés) ne sont pas réamorcées par le noyau. [doc][déduction]
- virtio-rng (entropy) est une source d'appoint, pas un remplaçant de VMGenID. [doc]
- Règle de « secure usage » : un snapshot, une seule reprise. Plusieurs reprises du même snapshot demandent de traiter tout le point ci-dessus. [doc]

## 12. Balloon et hotplug mémoire

Voir 6.3 pour la mécanique. À retenir pour les snapshots : la mémoire déballonnée est un trou dans le fichier mémoire ; le handler UFFD doit couvrir toute la plage hotpluggable et traiter les événements remove ; vhost-user et passthrough rendent la VM non snapshotable. [doc]

## 13. Jailer

Le jailer copie le binaire dans le chroot, fait `pivot_root` puis `chroot`, crée par `mknod` `/dev/net/tun` (10,200), `/dev/kvm` (10,232), `/dev/urandom` (1,9) et, si présents, `/dev/userfaultfd` (mineur lu dans `/proc/misc`) et `/dev/nitro_enclaves` ; tout est chowné à uid:gid et `/`, `/dev`, `/dev/net`, `/run` sont en 0o700 ([jailer/src/env.rs:39-71](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L39), [env.rs:283](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L283), [env.rs:700](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L700)). [code]

Conséquences pour les snapshots :
- Chemins : tout chemin de snapshot, de socket UDS ou de disque est vu depuis la racine du chroot. Il faut faire apparaître les fichiers dans le chroot (lien dur ou copie) ; les tests copient le snapshot dans le chroot (`copy_to_chroot`) ([framework/microvm.py:1177-1189](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/framework/microvm.py#L1177)). Un lien dur échoue entre systèmes de fichiers différents. [code][déduction]
- Droits : les fichiers doivent appartenir à l'uid du jailer (sinon « Permission denied » à l'ouverture du disque). [code]
- Handler UFFD : processus, socket et fichier mémoire dans le jail ; le socket accessible seulement à Firecracker et au handler. [doc]
- Limites : `fsize` borne la taille du fichier mémoire écrit (et du memfd en SharedMemfd/vhost-user, qui doit être >= mémoire + hotplug) ; le défaut de `no-file` est 2048 ([resource_limits.rs:12-16](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/resource_limits.rs#L12)). [code][doc]
- `--netns` rejoint un netns par `setns` ; `--new-pid-ns` écrit un fichier `<exec>.pid` ([env.rs:75](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L75)). [code]

## 14. Statut des fonctions, version par version

GA = en production et sans réserve ; DP = developer preview ; retiré = supprimé. Les versions viennent du CHANGELOG ([CHANGELOG.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/CHANGELOG.md)), sans ligne unique car il s'agit d'entrées dispersées ; elles sont à relire avant de s'y fier. [doc]

| Fonction | Apparition | Statut actuel |
|---|---|---|
| Snapshots Full | 0.24 (aarch64 : 0.24, GICv2 0.25) | GA depuis 1.13 (#5165) |
| Snapshots Diff | 1.x | DP |
| Diff via `mincore` sans suivi | 1.13 (#5274) | DP avec Diff |
| `enable_diff_snapshots` | | déprécié 1.13 → `track_dirty_pages` |
| Backend UFFD (`mem_backend`) | 1.1 | GA |
| `mem_file_path` | | déprécié depuis 1.1 |
| `/dev/userfaultfd` | 1.5 | GA |
| `snapshot-editor` | 1.5 | GA |
| `rebase-snap` | | déprécié 1.6 |
| Création à `target-version` | | retiré 1.6 (#4194) |
| Versionnement indépendant du format | 1.7 | actif |
| `page_size` (et `page_size_kib` déprécié) | 1.7 / 1.12 | `page_size_kib` retiré en 2.0 |
| VMGenID | 1.8 x86, 1.9 ARM | GA |
| `network_overrides` | 1.12 | GA |
| Mémoire hotplug, pmem | 1.14 | voir docs |
| VMClock | 1.15 | GA (noyau guest patché) |
| `vsock_override` | 1.16.0 | GA |
| `clock_realtime` | 1.16 | GA, x86 seulement |
| `huge_pages` au chargement, `sync_snapshot_files` | 1.17 | GA |
| `drive_overrides`, `pmem_overrides` | 1.19 | GA |
| SharedMemfd | 1.19 | DP |
| Free page hinting | | DP |

Cases « GA » prises depuis les docs et le CHANGELOG ; pas de colonne « annoncé GA » distincte dans la doc, donc c'est une lecture, pas une citation. [incertain]

## 15. Questions de contrôle

1. Pourquoi la VMM écrit-elle l'état des périphériques avant l'état KVM ? Quelle interruption se perd sinon ?
2. Le disque est-il dans le snapshot ? Que se passe-t-il si, à la restauration, le fichier disque a une autre capacité ?
3. Un Diff est-il restaurable seul ? Pourquoi `dd conv=sparse` casse-t-il la fusion ?
4. Que fait Firecracker quand le CPU du snapshot et celui de l'hôte diffèrent ? Est-ce sûr ?
5. En backend File, que peut-il arriver si on réécrit le fichier mémoire pendant que la VM tourne ? En Uffd, que se passe-t-il si le handler est tué ?
6. Pourquoi un fichier socket vsock résiduel casse-t-il la restauration ? Qui doit le supprimer ?
7. Le guest garde-t-il son adresse IP après restauration ? Qu'est-ce qui rend alors le tap « le même » ?
8. Deux restaurations du même snapshot reçoivent-elles le même VMGenID ? Quelle fenêtre de risque reste-t-il ?
9. Pourquoi un snapshot de la 1.16.1 n'est-il pas lisible en 1.17 ?
10. Que doit contenir le chroot du jailer pour qu'une restauration fonctionne ?

## 16. Exercices progressifs (notions et indices, pas de solution)

Chaque exercice a une preuve vérifiable. Aucun ne donne la séquence d'appels : c'est à l'auteur de la construire à partir de la doc API.

1. Lecture. Ouvrir `snapshot/mod.rs` et retrouver dans un fichier d'état réel le magic, la version et le CRC (outil : `xxd`). Preuve : tu sais prédire les 8 premiers octets et la version attendue pour un binaire donné.
2. État. Lister les états de la VM et vérifier à la main qu'un `CreateSnapshot` sur une VM en marche est refusé. Indice : lire `can_snapshot`.
3. Mémoire. Observer la taille réelle (blocs alloués) d'un fichier mémoire Full puis d'un Diff avec `du` et `ls -l`. Notion : fichier creux. Preuve : un tableau taille apparente / taille réelle.
4. Version. Construire une matrice (version de Firecracker qui a pris le snapshot) x (version qui le charge) et prédire les cas refusés avec la règle majeur/mineur. Preuve : la matrice, vérifiée sur deux binaires.
5. Disque. Provoquer volontairement un décalage (disque modifié entre snapshot et reprise) et noter ce que le guest voit. Notion : cache de pages du guest. Preuve : un journal de l'incohérence observée.
6. Vsock. Reproduire `EADDRINUSE` en laissant un socket résiduel, puis écrire la règle de nettoyage qui l'évite. Notion : bind sur socket Unix.
7. Réseau. Décrire par un schéma, sans l'implémenter, comment deux clones du même snapshot partagent l'adresse du guest sans conflit. Notions : netns, NAT 1:1.
8. Unicité. Restaurer le même snapshot deux fois et comparer `boot_id`, VMGenID visible dans le guest, et le premier tirage aléatoire d'un processus déjà lancé. Preuve : un tableau de ce qui diffère et de ce qui ne diffère pas.
9. UFFD. Lire le handler d'exemple, puis prédire et vérifier ce que voit l'hôte quand on le tue en cours d'exécution. Notion : bloquage du vCPU.
10. Jailer. Faire fonctionner une restauration dans un chroot du jailer en identifiant seul chaque fichier manquant à partir des messages d'erreur.

## Ce que ça change pour fire2

Copier :
- Le modèle un processus Firecracker par VM, le jailer et le netns par VM : c'est déjà ce que recommande la doc pour les clones, et une restauration échouée tue le processus. [doc][déduction]
- Le tap de même nom dans un netns séparé avec NAT : c'est le schéma de `network-for-clones.md`. Il évite d'avoir besoin de `network_overrides`.
- L'agent vsock en écoute sur le port 1024 ([cmd/agent/main.go:13](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L13)) : un listener du guest survit à la restauration.

Simplifier :
- Commencer par le backend File et des snapshots Full : pas de handler à superviser, pas de fusion de Diff. Reporter UFFD tant que la latence de première page n'est pas mesurée comme un problème.
- Ne pas viser les hugepages ni le balloon dans la première version.

Ne pas copier ou décider avant de coder :
- Le disque. fire2 utilise un volume dm-thin par sandbox (docs/ARCHITECTURE.md) ; le chemin est figé dans l'état. Question à trancher : le snapshot du volume est-il pris pendant la pause, et le chemin reste-t-il valide pour le clone ? Avec 1.16.1, il n'y a pas de `drive_overrides` (1.19).
- La version. Le pin 1.16.1 produit du format 10 ; toute montée de version régénère les snapshots. Choisir la version de Firecracker avant d'en stocker.
- Le socket vsock de chaque VM : chemin unique, nettoyé avant chaque restauration.
- L'unicité : un snapshot pris tôt dans le boot, ou un guest sans VMGenID, expose les clones à l'entropie identique. Vérifier le noyau guest utilisé par fire2 (5.18 ou plus pour ACPI) avant toute promesse d'isolation entre clones. [incertain]

Sur l'ordre réseau puis snapshots : la config réseau du guest est dans la mémoire, donc un snapshot pris après l'installation du réseau l'emporte avec lui ; l'ordre « réseau d'abord » est cohérent, mais il n'est pas nécessaire techniquement (un snapshot de VM sans réseau marche). La vraie contrainte est l'inverse : le schéma réseau choisi (netns + tap nommé) doit être compatible avec la restauration avant de figer le code réseau. [déduction]

## Incertitudes

- Format exact de 1.16.1 vs 1.16.2 : le tag 1.16.1 porte 10.0.0 et 1.16.2 porte 11.0.0, vérifié par l'API GitHub, mais la liste complète des changements de 1.16.2 n'a pas été lue.
- Le CHANGELOG dit que 1.19.0 est en format 13.0.0 alors que main dit 14.0.0 (changement non publié sur l'état de virtualisation imbriquée) : cohérent, mais la date de la prochaine release est inconnue.
- Les dates GA et DP viennent d'une lecture du CHANGELOG et des docs, sans tableau officiel unique.
- Aucune mesure de latence de restauration n'a été faite (pas de /dev/kvm). Tous les chiffres de coût (VMA, limites) sont des lectures de code ou de docs.
- Le noyau guest utilisé par fire2 n'a pas été vérifié ici.
- Comportement du handler UFFD pour les hugepages 2M non lu dans le détail.

## Sources

- Firecracker, commit `4c43556` : [src/vmm/src/persist.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs), [snapshot/mod.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/snapshot/mod.rs), [vstate/vm.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/vm.rs), [vstate/memory.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vstate/memory.rs), [mem_backend.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/mem_backend.rs), [lib.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/lib.rs), [rpc_interface.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/rpc_interface.rs), [builder.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/builder.rs), [devices/acpi/vmgenid.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/acpi/vmgenid.rs), [devices/acpi/vmclock.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/acpi/vmclock.rs), devices virtio (block, net, vsock), [jailer/src/env.rs](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs), exemples UFFD.
- Docs : `docs/snapshotting/` (snapshot-support, handling-page-faults, versioning, network-for-clones, random-for-clones, snapshot-editor, shared-memfd), `docs/hugepages.md`, `docs/ballooning.md`, `docs/vsock.md`, `docs/block.md`, `docs/jailer.md`, `CHANGELOG.md`.
- Issues firecracker-microvm/firecracker : #2802, #4099, #4676, #5322, #5566, #4036, #4014, #2888.
- fire2 : [ansible/roles/fire2_worker/defaults/main.yml](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38), docs/ARCHITECTURE.md, cmd/agent/main.go.
