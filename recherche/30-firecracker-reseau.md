# 30 - Firecracker : réseau d'une microVM, en théorie et en pratique

Public visé : un développeur Go qui n'a jamais configuré de TAP, de netns ni de NAT.
Tags utilisés : **[code]** lu dans le code, **[doc]** affirmé par une doc, **[mesure tierce]**, **[déduction]**, **[incertain]**.
Rien n'a été exécuté : pas de `/dev/kvm`, pas de root sur la machine de recherche. Toute commande donnée plus bas est donc **non testée ici**.

## En bref

- Firecracker ne fait que **relier une carte virtio-net de l'invité à un périphérique TAP de l'hôte**, via un fd. Il ne fait ni routage, ni NAT, ni DHCP, ni filtrage. Tout le reste (adresses, routes, pare-feu, DNS) est à nous. [code + doc]
- Firecracker **ne crée pas le TAP** quand il tourne sous le jailer : il l'ouvre par son nom. Le TAP doit exister, être **persistant**, dans le **netns où le jailer l'a mis**, avec **comme propriétaire l'uid ET le gid** de la VM. [code]
- Trois architectures : bridge partagé, un TAP routé par VM dans le netns de l'hôte, un netns par VM avec la même IP invitée partout. Pour fire2, la troisième est la bonne : elle existe déjà à moitié (un netns par VM) et c'est la seule qui rend les clones de snapshots simples. [déduction, étayée en section 4]
- **Piège propre à fire2** : le shim crée le netns avec `CLONE_NEWNET` et lance Firecracker avec `--config-file`. Firecracker ouvre le TAP au moment de lire ce fichier, donc avant que quiconque ait pu créer le TAP dans un netns anonyme. Il faut créer le netns **avant** et le passer au jailer par `--netns` (section 5), **sans** retirer `CLONE_NEWNET` du shim : le jailer quitte le netns anonyme par `setns`, qui disparaît, et le garder fait échouer fermé un `--netns` oublié. Le chemin `--netns /proc/self/fd/N` est **exclu par le code** : le jailer ferme tous les fd ≥ 3 avant de lire `--netns`.
- La MTU est un vrai sujet : Firecracker n'envoie que la valeur du champ `mtu` à l'invité et ne touche jamais à la MTU du TAP. Le TUN de Tailscale vaut 1280 par défaut. Un invité à 1500 derrière un chemin à 1280 produit des connexions qui « se bloquent sur les gros paquets » (section 6).
- L'ordre « réseau puis snapshots » tient, **à une condition** : concevoir le réseau dès maintenant pour que deux VM puissent avoir la même IP invitée et le même nom de TAP. Sinon les snapshots rouvrent le chantier réseau.
- Deux risques que le premier jet ne voyait pas. (1) Sur le noyau, **le compte** de conntrack est par netns mais **le plafond est global** : un sandbox qui émet des SYN à 100 000/s peut remplir la table de l'hôte en quelques secondes et couper les autres sandbox (section 7). (2) Un `accept` dans une chaîne ne lève pas le `drop` d'une autre : le `FORWARD DROP` de Docker ou d'ufw coupe les sandbox même si nos règles les acceptent. Il faut détecter cela au démarrage (section 10, « L'hôte n'est pas vide »).
- Aucune mesure n'a pu être faite ici : la roadmap doit commencer par une tâche de mesure (protocole en section 10, « Mesurer avant de décider »), avant tout pool de slots.
- Première version proposée : sortie `off` par défaut, puis un mode `internet` (tout ouvert sauf le privé, le tailnet et les métadonnées), IPv4 seulement, DNS écrit par l'agent, entrée par vsock (option A). Le filtrage par nom de domaine vient après (section 11).
- À ne pas copier d'E2B : les règles iptables par slot sur l'hôte, les redirections de proxies, l'absence de jailer, la plage 169.254/16 pour les VM, et le pool de slots tant que la mesure M1 ne l'exige pas (section 11).

## 1. Ce que Firecracker fait vraiment

Le chemin d'une trame sortante, dans le code :

1. L'invité écrit la trame dans la file TX virtio (mémoire partagée).
2. Le thread d'émulation de Firecracker la lit dans `process_tx`. Il consomme d'abord le rate limiter TX ([device.rs:747-754][fc-dev-tx]).
3. Si la trame vise l'IP MMDS, elle est détournée vers la pile MMDS et ne va jamais au TAP ([device.rs:548-565][fc-dev-mmds]).
4. Sinon, `writev_to(tap)` l'écrit sur le fd du TAP ([device.rs:579][fc-dev-write]). La MAC source n'est **pas** vérifiée : une MAC « usurpée » incrémente seulement la métrique `tx_spoofed_mac_count` ([device.rs:569-576][fc-dev-spoof]). L'isolation entre VM ne vient donc pas de Firecracker.
5. Dans l'autre sens, un fd TAP lisible déclenche `readv_from(tap)` vers les tampons de l'invité ([device.rs:633-651 et 868-880][fc-dev-rx]).

Ce que Firecracker n'offre pas : un seul backend TUN/TAP, **sans multi-queue** ([network-setup.md:9-10][fc-ns-note]). Un TAP multi-queue est refusé avec EINVAL (test [test_net.py:71-100][fc-t-mq]). Le nom du TAP fait **15 caractères au plus** ([tap.rs:57-70][fc-tap-name]).

Ouverture du TAP, [tap.rs:124-155][fc-tap-open] : `open("/dev/net/tun")`, puis `ioctl(TUNSETIFF)` avec `IFF_TAP | IFF_NO_PI | IFF_VNET_HDR`. Deux conséquences :

- Si le TAP **existe déjà**, le noyau vérifie le propriétaire (`tun_permitted`) : **chaque champ fixé** (uid, gid) doit correspondre. Le uid est comparé à l'**euid** du processus ; le gid est testé par `in_egroup_p`, donc l'egid **ou un groupe supplémentaire** convient. Si ni l'un ni l'autre n'est fixé, ou si un champ fixé ne correspond pas, il reste `CAP_NET_ADMIN` dans le user namespace du netns ([tun.c:530-541][linux-tun-permitted], appelé en [tun.c:2971][linux-tun-call]). Un TAP créé avec uid **et** gid de la VM (fire2 : uid = gid) satisfait donc les deux tests. [code]
- S'il **n'existe pas**, `TUNSETIFF` en crée un non persistant, ce qui demande `CAP_NET_ADMIN` (`ns_capable(..., CAP_NET_ADMIN)` sinon `-EPERM`, [tun.c:3002-3003][linux-tun-create]). Le jailer retire toutes les capacités (CapEff = 0, [ARCHITECTURE.md:34][fire2-arch-caps]) : sous le jailer, Firecracker ne peut donc pas créer son TAP.
- Le TAP ne s'ouvre qu'une fois : le test [tap.rs:258-263][fc-tap-excl] vérifie seulement qu'une deuxième ouverture échoue ; le code d'erreur `Resource busy (os error 16)` (EBUSY) vient du commentaire de l'aide de test [network.py:494-505][fc-t-isused], qui attend la fin de la porteuse avant de réutiliser un TAP.

Autres éléments de la carte réseau :

| Élément | Ce que fait le code | Source |
|---|---|---|
| Fonctions annoncées | CSUM, TSO4/6, UFO, MRG_RXBUF, EVENT_IDX, VERSION_1 ; MAC et MTU en option | [device.rs:250-275][fc-dev-feat] |
| MTU | champ `mtu` de l'API, accepté de 68 à 65535, **annoncé** à l'invité (VIRTIO_NET_F_MTU), ajouté dans la 1.16.0 | [device.rs:263-269][fc-dev-feat], [CHANGELOG.md:619-621][fc-changelog-mtu] |
| Taille max d'une trame | 65562 octets (offload TSO) | [net/mod.rs:9-13][fc-net-mod] |
| Offload du TAP | réglé à l'activation d'après les fonctions négociées avec l'invité | [device.rs:793-829 et 1032-1035][fc-dev-offload] |
| Rate limiters | un par sens (rx, tx), seaux « octets » et « opérations », modifiables à chaud par PATCH | [patch-network-interface.md][fc-doc-patch], [swagger:2254-2283][fc-swagger-bucket] |
| Config d'une interface | `iface_id`, `host_dev_name`, `guest_mac`, `mtu`, deux rate limiters | [vmm_config/net.rs:22-39][fc-cfg-net] |

Un TAP, c'est quoi ? Un périphérique réseau noyau dont l'autre bout est un **fichier** (le fd de `/dev/net/tun`). Ce que Firecracker écrit dans ce fd sort de l'interface `tapN` comme une trame Ethernet reçue ; ce que l'hôte envoie à `tapN` devient lisible dans le fd. `tap` = trames Ethernet (niveau 2). `tun` = paquets IP (niveau 3) : Firecracker a besoin du niveau 2 car virtio-net parle Ethernet.

## 2. Les notions, depuis zéro

| Notion | En une phrase | Pourquoi ici |
|---|---|---|
| **netns** (network namespace) | une pile réseau privée : ses interfaces, ses routes, ses règles nft, sa table conntrack | un netns par VM isole tout et permet que deux VM aient les mêmes noms et adresses |
| **veth** | deux interfaces reliées comme par un câble ; ce qui entre par l'une sort par l'autre ; on met un bout dans un netns et l'autre ailleurs | seul moyen simple de sortir d'un netns |
| **bridge** | un commutateur virtuel (niveau 2) : plusieurs interfaces sur le même segment | architecture A |
| **routage** | l'hôte regarde l'IP destination et choisit une interface | architectures B et C |
| **ip_forward** | `net.ipv4.ip_forward=1` : sans lui l'hôte jette les paquets qui ne lui sont pas destinés. Défaut 0. Écrire cette valeur **remet à leur défaut tous les autres paramètres IPv4 de l'interface** ([ip-sysctl.rst:10-22][linux-ipfwd], [doc]). Le réglage est propre à chaque netns. Par défaut, un netns neuf **copie** en IPv4 les réglages `conf/all` et `conf/default` du netns initial, et remet l'IPv6 à ses valeurs par défaut ([net.rst:403-417][linux-inherit], [doc]) | à activer dans chaque netns qui route : activer l'hôte **avant** de créer le netns, ou régler dans le netns explicitement, puis relire avec `ip netns exec` [doc + déduction] |
| **NAT / masquerade** | réécrire l'IP source (SNAT) ou destination (DNAT) en route ; `masquerade` = SNAT vers l'adresse courante de l'interface de sortie | l'Internet ne connaît pas l'IP de l'invité |
| **conntrack** | la table des connexions suivies ; c'est elle qui permet de réécrire **la réponse** sans règle explicite et de filtrer par état (`established`) | chaque niveau de NAT ajoute une entrée. **Le compte est par netns, le plafond est global** : le noyau compare le compte du netns courant à un `nf_conntrack_max` unique, et ce réglage est en lecture seule hors du netns initial ([nf_conntrack_core.c:1655-1670][linux-ct-alloc], [nf_conntrack_standalone.c:1036-1038][linux-ct-ro], [nf_conntrack-sysctl.rst:94-100][linux-conntrack-max]) [code + doc]. Conséquence en section 7 |
| **IP invitée** | Firecracker ne la donne pas : à fournir par `ip=` du noyau, DHCP, ou un agent | section 6 |
| **MTU** | taille max d'un paquet IP sur un lien | section 6 |
| **MMDS** | petit service de métadonnées émulé par Firecracker | section 8 |

## 3. Le trajet d'un paquet (architecture C, la cible)

```
 VM (invité)                     eth0 = 169.254.0.21/30, route par défaut via 169.254.0.22
   |
   |  virtio-net : anneaux en mémoire partagée
   v
 Processus Firecracker (uid VM, sans capacité)   thread d'émulation : writev / readv sur le fd du TAP
   |
 ==== netns "vm-<id>" (créé par le worker, rejoint par le jailer) =====================
   |
 tap0  169.254.0.22/30  (persistant, propriétaire uid:gid de la VM, MAC fixe)
   |   routage (ip_forward=1 dans ce netns) + nft : filtre, puis SNAT 169.254.0.21 -> 10.200.7.2
 vpeer 10.200.7.2/31
   ||  veth
 ==== netns de l'hôte ======================================================================
 veth  10.200.7.1/31
   |   nft : forward autorisé vers l'interface de sortie seulement ; masquerade 10.200.0.0/16
 eth0  (Internet)             conntrack : une entrée dans le netns VM, une dans l'hôte
```

Les adresses de ce schéma sont un **exemple** : `169.254.0.21/22` sont celles d'E2B ([slot.go:42 et 280-282][e2b-slot]) et `10.200.x.x` est inventé ici. Section 11 déconseille la plage 169.254/16 ; fire2 devra choisir des plages configurables.

Sens retour : la réponse arrive sur `eth0`, conntrack de l'hôte retrouve la connexion et remet `10.200.7.2` comme destination ; elle passe par `veth`, puis conntrack du netns VM remet `169.254.0.21` ; elle sort par `tap0` ; Firecracker la lit et l'injecte dans l'invité. C'est la même famille que le schéma d'E2B ([network.go:141-337][e2b-net-create]) et que le guide « clones » de Firecracker ([network-for-clones.md:76-134][fc-clones-veth]), avec deux différences. Le guide Firecracker fait un `MASQUERADE` dans le netns (source `192.168.241.1/29`, sortie `veth0`) puis un second sur l'hôte. E2B fait un `SNAT` vers une **troisième** adresse, l'« IP hôte » prise dans `10.11.0.0/16` (le veth/vpeer vient de `10.12.0.0/16` en /31), pour pouvoir aussi faire du `DNAT` en entrée ; l'hôte masquerade ensuite cette IP hôte ([network.go:280-285 et 322-337][e2b-net-host], [slot.go:33-38 et 56-68][e2b-slot]). Le schéma ci-dessus (SNAT vers l'IP du vpeer, un masquerade statique sur la plage des veth) est une **simplification proposée ici** [déduction], pas du code d'E2B.

## 4. Trois architectures comparées

**A. Bridge partagé.** Tous les TAP sont « esclaves » d'un `br0` ; chaque VM a une IP distincte dans le même sous-réseau ([network-setup.md:363-399][fc-ns-bridge]).
**B. TAP routé par VM, dans le netns de l'hôte.** Un TAP `tapN` par VM, un /30 par VM, règles nft sur l'hôte ([network-setup.md:52-116 et 278-300][fc-ns-main]). C'est le guide principal de Firecracker.
**C. Un netns par VM, IP invitée identique.** TAP dans le netns, veth vers l'hôte, NAT dans le netns ([network-for-clones.md][fc-clones-veth]). Choix d'E2B ([slot.go:33-44 et 281][e2b-slot]).

| Critère | A. Bridge | B. TAP routé (netns hôte) | C. Netns par VM |
|---|---|---|---|
| **Isolation entre VM** | faible : même segment L2, ARP et MAC usurpables, il faut filtrer le bridge ([device.rs:569-576][fc-dev-spoof] : rien n'est bloqué côté Firecracker) | moyenne : lien point à point, mais la politique `forward` du guide est `accept` ([network-setup.md:89][fc-ns-nft]) : deux VM peuvent se joindre par l'hôte tant qu'on n'ajoute pas de règle `tap* -> tap*` drop ; l'hôte est joignable par l'IP du TAP | forte : règles, routes, conntrack et noms propres à la VM ; une VM ne voit pas le TAP d'une autre |
| **Snapshots et clones** | mauvais : l'IP invitée est dans le snapshot, deux clones = conflit d'IP sur le même bridge | mauvais : le snapshot garde le **nom du TAP** ([net/persist.rs:36-45][fc-net-persist]) et l'IP invitée ; `network_overrides` règle le nom ([network-for-clones.md:150-194][fc-clones-ovr]) mais pas l'IP | bon : mêmes nom de TAP, IP, MAC de passerelle partout ; seul le veth diffère ; c'est le cas d'usage documenté ([network-for-clones.md:13-20][fc-clones-why]) |
| **Simplicité** | 1 bridge, peu de règles ; mais le filtrage sérieux est de l'ebtables/nft bridge | la plus simple : 1 TAP, 1 /30, 2 règles ([network-setup.md:96-105][fc-ns-nft]) | la moins simple : netns + veth + 2 niveaux de NAT + routes ; le guide « clones » a été jugé **non fonctionnel** par des utilisateurs en 2024 ([discussion #4720][fc-disc-4720]) puis réécrit (PR #4848, fusionnée le 14/10/2024, avant le commit épinglé) ; il garde l'avertissement « ni performant ni sûr » ([network-for-clones.md:6-9][fc-clones-caution]). Je n'ai pas pu l'exécuter : **[incertain]** qu'il fonctionne tel quel |
| **Coût de création** | très bas (un TAP) | bas (TAP + règles) ; les règles par VM s'accumulent sur l'hôte | plus élevé (netns, veth, TAP, règles) ; E2B le masque par un **pool de slots** déjà créés ([pool.go][e2b-pool]). Aucun chiffre trouvé (une recherche web n'a donné que des mesures de plugins CNI complets, sans rapport) : **[incertain]**, à mesurer ; repère côté fire2 : create → premier `exec` ≈ 4,4 s avec un invité systemd, et un budget de 150 ms déjà utilisé pour juger le jailer ([sandboxmgr/CLAUDE.md:66][fire2-lat]). Protocole en section 10 |
| **Débogage** | `tcpdump -i br0` voit tout ; facile | `tcpdump -i tapN` sur l'hôte ; facile | il faut entrer dans le netns (`ip netns exec`, `nsenter`) ; trois points d'écoute (tap0, veth, eth0) |
| **Nettoyage** | supprimer le TAP | supprimer TAP **et** règles de l'hôte (risque de fuites) | supprimer le netns emporte TAP, veth (l'autre bout disparaît avec le premier) et règles internes **[déduction]** ; reste la route éventuelle |

**Verdict pour fire2 [déduction]** : C. Raisons : (1) fire2 a déjà un netns par VM ([shim/server.go:190-206][fire2-shim]) ; (2) les snapshots viennent juste après et exigent des clones à IP identique ; (3) l'isolation vient du netns, pas de règles à ne jamais oublier. Réduire la complexité par trois choix : nft plutôt qu'iptables ; **une seule** règle statique de masquerade sur l'hôte pour toute la plage des veth (au lieu d'une règle par VM comme le v1 d'E2B, [network.go:323-337][e2b-net-host]) ; toutes les règles par VM **dans** le netns (elles disparaissent avec lui).

Variante à connaître : le plugin CNI `tc-redirect-tap` du SDK Go branche un TAP sur un veth par miroir de trafic (tc) au lieu de router ([README.md:58-143][sdk-readme-cni]). Pas de NAT, l'invité prend l'IP du veth. Intéressant, mais c'est une dépendance (CNI) pour peu de gain ici. [doc]

## 5. Jailer : qui crée quoi, dans quel ordre

Le jailer fait, dans cet ordre ([env.rs:660-709][fc-jailer-run]) : copie de l'exécutable, **`setns` vers le netns demandé par `--netns`** (lignes 664-667, [env.rs:556-565][fc-jailer-setns]), limites, cgroups, `chroot`, **`mknod /dev/net/tun`** avec chown vers uid:gid (ligne 707 ; [jailer.md:243-246][fc-jailer-tun]), puis changement d'uid/gid et `exec` de Firecracker. Le `--netns` est un **chemin de fichier** que le jailer ouvre ([jailer.md:77-78 et 220-223][fc-jailer-doc]). Toutes ses entrées sont jugées de confiance ([jailer.md:274-282][fc-jailer-trust]).

Qui a besoin de quels droits :

| Acteur | Droit | Pour quoi |
|---|---|---|
| worker/shim (root) | `CAP_SYS_ADMIN` (netns, mount), `CAP_NET_ADMIN` (TAP, veth, nft) | créer netns, TAP, veth, règles ; le SDK Go le dit pour son mode CNI ([README.md:145-147][sdk-readme-caps]) |
| jailer (root, avant la chute des droits) | `setns`, `chroot`, `mknod` | rejoindre le netns, créer `/dev/net/tun` dans la prison |
| Firecracker (uid VM, aucune capacité) | rien de plus | ouvrir un TAP qu'il possède |

Séquence correcte (déduite du code du jailer, du noyau et des tests de Firecracker, qui font exactement cela : [network.py:375-396][fc-t-tap], [microvm.py:254-259][fc-t-uid], [jailer.py:105-106][fc-t-jailer]) :

1. Une fois au démarrage du worker : `ip_forward=1`, table nft statique (masquerade de la plage des veth, règles de filtrage).
2. Par VM : créer le netns (nommé ou tenu par un fd, voir plus bas).
3. Dans ce netns : créer le TAP **persistant** avec `owner=uid` et `group=gid` de la VM, lui donner son IP /30, le monter, monter `lo`.
4. Créer le veth, mettre un bout dans le netns, adresses, route par défaut, règles nft du netns.
5. Construire la prison (déjà fait par fire2 : `buildJail`).
6. Lancer le jailer avec `--netns <chemin>`.
7. Firecracker démarre et ouvre `tap0` : trouvé dans le netns courant ([tun.c:2956][linux-tun-lookup]), autorisé car euid et egid correspondent.
8. Le noyau invité configure `eth0` via `ip=` (section 6).

Dans Go avec `vishvananda/netlink` (déjà utilisé par E2B, [network.go:219-230][e2b-net-tap]) : la structure `Tuntap` a les champs `Owner`, `Group`, `NonPersist` ([link.go:356-366][netlink-tuntap]) et la création fait `TUNSETOWNER`, `TUNSETGROUP`, `TUNSETPERSIST` ([link_linux.go:1449-1458 et 1514-1524][netlink-tuntap-ioctl], v1.3.1). E2B ne renseigne pas `Owner` car il n'utilise pas le jailer (section 11). Attention : `Owner` et `Group` valent 0 par défaut et la création appelle **toujours** `TUNSETOWNER`/`TUNSETGROUP` ([link_linux.go:1449-1458][netlink-tuntap-ioctl]) : un TAP créé sans les renseigner appartient à uid 0 / gid 0, et un Firecracker non root ne pourra pas l'ouvrir. Autre point : fire2 n'importe aujourd'hui ni `netlink` ni une bibliothèque nftables (`go.mod`) : c'est une dépendance à ajouter, ou des appels à `ip` et `nft`. [code]

### Le piège de fire2 : netns anonyme + `--config-file`

État du code : le shim lance le jailer avec `CLONE_NEWPID | CLONE_NEWNET` ([server.go:190-206][fire2-shim]) et les arguments se terminent par `--config-file /vm.json` ([jail.go:53-72][fire2-jailer-args]). Le `vm.json` ne contient pas de section `network-interfaces` ([client.go:205-256][fire2-vmconfig]). Firecracker construit les cartes réseau pendant la lecture de ce fichier ([resources.rs:248-250][fc-res-net]), donc il ouvre le TAP **dès son démarrage**, quelques millisecondes après l'`exec`.

Problème : le netns créé par `CLONE_NEWNET` n'a ni nom ni point de montage. Le worker peut y entrer par `/proc/<pid>/ns/net` après `cmd.Start()`, mais **en course** avec le jailer qui exécute Firecracker : si le TAP n'est pas là, la configuration échoue. [déduction] À éviter.

Deux sorties propres :

- **(recommandée) Créer le netns avant, le passer à `--netns`.** On **garde** `CLONE_NEWNET` **et** `CLONE_NEWPID` (verdict du 23/12/2026, qui remplace ma première recommandation de retirer `CLONE_NEWNET` ; raisons et critère d'essai dans [10 §5](10-fire2-worker.md)). Le jailer naît dans le netns anonyme, fait `setns` vers le netns nommé avant le `chroot` ([env.rs:665-667](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L665-L667), même code en 1.16.1 et 1.19.0), et le netns anonyme, devenu sans utilisateur, est libéré par le noyau **[déduction]**. Le garder ne coûte rien à nettoyer et fait échouer **fermé** le cas « `--netns` oublié » : Firecracker retombe sur un netns qui n'a que `lo`, jamais sur celui de l'hôte. Le retirer ne se justifie que si une mesure montre un coût de création de netns, ou si l'essai « (3) aucun netns orphelin » de 10 §5 échoue. Création du netns en Go : `LockOSThread`, `unshare(CLONE_NEWNET)`, puis soit bind-mount de `/proc/thread-self/ns/net` sur un fichier (méthode du SDK Go, [network.go:442-469][sdk-netns] ; d'E2B avec `netns.NewNamed`, [network.go:141][e2b-net-ns]), soit on garde le fd. Piège Go : le SDK verrouille la goroutine sur son thread et **ne le déverrouille jamais**, pour que le thread (resté dans le nouveau netns) soit jeté à la fin ([network.go:440-448][sdk-netns]) ; E2B, lui, déverrouille avec `defer` ; un autre `defer` remet le netns de l'hôte avec `netns.Set`, puis, en cas d'erreur, supprime le réseau à moitié créé, et si la remise échoue il le journalise seulement ([network.go:92-123][e2b-net-create]). Il commence aussi par réclamer un netns « périmé » de même index ([network.go:125-135][e2b-net-create]) : à imiter, car le worker de fire2 peut mourir en plein milieu. Avec un bind-mount il faut **gérer les restes** : E2B a dû écrire un `DeleteNamespace` qui supprime un point de montage devenu invalide après un redémarrage ([network.go:71-81][e2b-net-delete]). La réconciliation toutes les 30 s de fire2 ([ARCHITECTURE.md:59-61][fire2-arch-reap]) est le bon endroit pour nettoyer netns, veth, TAP. La variante « sans fichier » (passer le fd par `ExtraFiles` et écrire `--netns /proc/self/fd/3`) **ne marche pas** : voir le tableau ci-dessous.
- Abandonner `--config-file` pour l'API (`PUT /network-interfaces` après le démarrage) : on pourrait alors entrer dans `/proc/<pid>/ns/net`. Mais cela change tout le protocole de démarrage : à éviter pour une simple question d'ordre.

Autre piège connu : dans l'issue [#2668][fc-i-2668], un « Permission denied » sur le `ioctl` `TUNSETIFF` venait, selon un commentaire de 2021 (hors jailer + netns), d'une tâche périodique qui supprimait chaque minute les interfaces « lingering » (DOWN) : course entre la création de l'interface et le lancement de Firecracker. Le mécanisme exact n'est pas écrit ; une explication cohérente avec `tun.c` est que le TAP supprimé n'existe plus, donc `TUNSETIFF` tente d'en créer un et exige `CAP_NET_ADMIN` **[déduction]**. **Ne jamais nettoyer en se fiant à l'état DOWN**, mais à l'identité de la VM. Un autre commentaire de la même issue (2023) dit qu'un `chroot-base-dir` sous `tmpfs` donnait une erreur « similaire » et que changer de répertoire la réglait ; la cause n'est pas donnée **[incertain]**. Le rapporteur initial (erreur sur `open("/dev/net/tun")`, `OpenTun`) a constaté que tout marchait après avoir restauré son environnement : pas de leçon fiable.

### Qui tient le netns, et comment le nettoyer après un crash

Un netns vit tant qu'un processus, un point de montage ou un fd le référence ; quand il est libéré, ses veth sont détruits ([network_namespaces(7)][man-netns], [ip-netns(8)][man-ipnetns] : « the network namespace persists until it has no more users ») [doc]. Quatre façons de le tenir :

| Tenue | Comment | Ce qu'on passe au jailer | Après un crash du worker ou du shim | Verdict |
|---|---|---|---|---|
| **Bind-mount nommé** | `/run/netns/<nom>` (`ip netns add` ; `netns.NewNamed` en Go) | `--netns /run/netns/<nom>` | l'ancre **reste** : c'est son but, et son défaut ; il faut la retrouver et la supprimer | recommandé (E2B et le SDK Go font ainsi) |
| **Thread verrouillé** | dans la goroutine qui lance le jailer : `LockOSThread` + `unshare(CLONE_NEWNET)` ; on retire `CLONE_NEWNET` des `Cloneflags`, l'enfant hérite du netns du thread | rien (héritage) | le netns **disparaît** avec le dernier processus (Firecracker), TAP et veth avec lui | seule variante où l'on retire `CLONE_NEWNET` (l'enfant doit hériter du netns du thread) ; plus simple à nettoyer, mais le TAP doit être créé par le shim, dans ce thread, avant le jailer ; le worker ne peut rejoindre ce netns que par le **tid** du thread (`/proc/<pid>/task/<tid>/ns/net`), pas par le pid du shim **[déduction]** |
| **fd hérité** | fd passé par `ExtraFiles` | `--netns /proc/self/fd/3` | sans objet | **impossible** [code] |
| **Chemin d'un autre processus** | le shim garde le netns (fd ou thread) ; le jailer, root, ouvre le chemin d'un **autre** processus | `--netns /proc/<pid du shim>/fd/<N>` ou `/proc/<pid>/task/<tid>/ns/net` | le chemin disparaît avec son processus | **possible, non testé, et fragile** : `/proc/<pid>/ns/net` est un lien magique que seul un `open` **sans** `O_NOFOLLOW` suit ; la 1.16.0 l'avait ajouté pour ce chemin ([#5811](https://github.com/firecracker-microvm/firecracker/pull/5811)) avant de le retirer en 1.16.1 ([#5959](https://github.com/firecracker-microvm/firecracker/pull/5959)) : un jailer futur peut le remettre. Le jailer ne ferme que **ses** fd, et `File::open` suit le lien ; le pid et le tid sont ceux de l'hôte, à passer au jailer **[déduction]** |

Pourquoi le fd échoue : la première chose que fait `main_exec` du jailer est `sanitize_process`, qui appelle `close_range(3, UINT_MAX)` ([main.rs:259-288 et 327-329][fc-jailer-close]). `join_netns` fait ensuite `File::open(path)` puis `setns` ([env.rs:556-566 et 660-667][fc-jailer-setns]) : à ce moment le fd 3 est fermé et `/proc/self/fd/3` n'existe plus. Seuls 0, 1 et 2 survivent ; y mettre le netns au lieu de l'entrée standard marcherait peut-être, mais fire2 donne déjà un pipe fermé comme `stdin` ([server.go:181-188][fire2-stdin]) : bricolage, **[incertain, non testé]**. Les erreurs que vous verrez : un chemin absent donne `Failed to open file <chemin>: No such file or directory (os error 2)` ; un chemin qui n'est pas un netns (par exemple un fichier d'ancre dont le montage a disparu) donne `Failed to join network namespace: netns: Invalid argument (os error 22)` ([env.rs:1331-1345][fc-jailer-netns-test], test du jailer lui-même). Le SDK Go, hors jailer, lance le processus dans le netns avec `ns.WithNetNSPath` autour de `cmd.Start()` ([machine.go:563-569][sdk-startvmm]) : c'est la voie « thread » sans jailer.

**Ce qui est déjà vrai chez fire2 et qui décide du reste :**
- les VM survivent au worker (`KillMode=process`, [fire2-worker.service.j2:29-34][fire2-unit]) et même au shim (`Pdeathsig` est effacé quand le jailer change d'UID, [ARCHITECTURE.md:53][fire2-arch-nodie]) : le réseau d'une VM vivante ne doit **jamais** être retiré au démarrage du worker ;
- le worker tourne en root sans sandbox de montage (aucun `Protect*` ni `Private*` dans l'unité) : un bind-mount sous `/run/netns` est visible de tout le monde. Si un jour l'unité ajoute `PrivateMounts`, E2B montre le symptôme : l'ancre devient un fichier sans montage, et `netns.DeleteNamed` renvoie EINVAL, d'où son `DeleteNamespace` qui supprime alors le fichier ([network.go:71-81][e2b-net-delete]) ;
- le job de création est rejoué jusqu'à 5 fois ([orchestrator.go:53][fire2-river5], [ARCHITECTURE.md:61][fire2-arch-idem]) et `Spawn` reconstruit le jail de zéro : la création du réseau doit l'être aussi. E2B commence par réclamer un netns de même index qui traîne, avec un `RemoveNetwork` complet, et abandonne si cela échoue ([network.go:125-135][e2b-net-stale]) ;
- le test « B1, rien ne reste » est la bonne place pour la preuve : `assertB1` énumère processus, jail, cgroup, volume, dossier et UID ([jailer_e2e_test.go:109-136][fire2-b1]) ; il suffit d'y ajouter netns, liens `veth` et éléments des ensembles nft **[déduction]**.

**Ordre de nettoyage** (idempotent, rejouable ; c'est celui d'E2B [network.go:380-470][e2b-net-rm], adapté à des règles d'hôte statiques) :
1. tuer la VM (`cgroup.kill`) : tant que Firecracker tient le TAP, il est « occupé » ;
2. retirer de l'hôte ce qui est propre à la VM : éléments d'ensembles nft, route vers le /31 ; E2B supprime le veth **par son nom, depuis l'hôte**, parce qu'un veth du même nom recréé juste après la suppression du netns peut entrer en course avec la destruction asynchrone ([network.go:441-453][e2b-net-rm]) ;
3. le TAP et les règles du netns partent avec le netns ; si le netns est réutilisé, supprimer explicitement le TAP (`ip tuntap del`) : un TAP persistant n'est détruit par personne tant qu'on ne le supprime pas, c'est le sens de `persist` ;
4. supprimer l'ancre **en dernier**, et seulement si les étapes 1 à 3 ont réussi : l'ancre est la seule trace qui permette de retrouver un morceau qui n'a pas pu partir. E2B l'écrit en premier et la retire en dernier, et son démarrage rejoue le nettoyage de chaque ancre trouvée ([reclaim.go:10-43][e2b-reclaim], [network.go:455-471][e2b-net-rm]) ;
5. libérer le numéro de slot (l'UID) seulement après.

Deux faits propres à la reprise : la table nft statique de l'hôte ne doit **pas** être supprimée au démarrage ni à l'arrêt tant qu'une VM vit, sous peine de couper leur sortie (E2B ouvre la table existante sans la vider, [host_firewall.go:77-80 et 106-108][e2b-hf-open], et ne la supprime à la fermeture que si aucun slot ne reste, [host_firewall.go:449-452][e2b-hf-open]) ; et `ip netns delete` peut échouer si le point de montage est encore tenu dans un autre espace de montage ([ip-netns(8)][man-ipnetns]) : le jailer en crée un, **[incertain]** que la copie du montage disparaisse à son `pivot_root` : à tester (mesure M4, section 10).

## 6. Adresse invitée, DNS, MTU

### L'adresse de l'invité

Firecracker donne la **MAC** (`guest_mac`) et rien d'autre. Trois façons de donner l'IP :

| Méthode | Principe | Limite |
|---|---|---|
| `ip=` sur la ligne de commande du noyau | le noyau configure `eth0` avant `init` ; forme courte `G::T:GM::GI:off` ([network-setup.md:446-465][fc-ns-ipkarg]) ; forme complète à 10 champs `client:serveur:passerelle:masque:hostname:interface:autoconf:dns0:dns1:ntp` ([vmconf.go:135-146][sdk-ipboot]) | demande `CONFIG_IP_PNP` dans le noyau invité (présent dans les configs CI de Firecracker, [x86_64-6.1.config:1000][fc-kcfg] ; à vérifier dans le noyau de fire2) ; **ne règle ni la MAC ni la MTU** ([vmconf.go:89-97][sdk-ipboot-limits]) ; DNS uniquement dans `/proc/net/pnp` |
| agent dans l'invité | l'agent de fire2 (PID 1 en Go) a déjà du code de configuration d'interface pour `lo` ([init_linux.go:135-150][fire2-lo]) ; il peut lire la config sur la ligne de commande ou par vsock | un peu de code netlink côté invité ; mais c'est la seule façon de **changer l'IP après un snapshot** |
| DHCP | `CONFIG_IP_PNP_DHCP` ou un client dans l'invité | un serveur à lancer par VM dans le netns : à éviter |

Hypothèse retenue [déduction] : IPv4 seul côté réseau, `ip=` pour le premier démarrage, le même `/30` partout. Pour IPv6, la décision est plus nuancée que « tout couper » : voir le sous-titre IPv6 plus bas ; les tests de Firecracker, eux, passent `ipv6.disable=1` ([test_net_config_space.py:24][fc-t-ipv6]).

La **MAC** : le guide la fait dériver de l'IP (`06:00:AC:10:00:02` = 172.16.0.2, [network-setup.md:122-127][fc-ns-mac]). Avec une IP identique partout, la MAC invitée peut l'être aussi (un netns par VM). Firecracker refuse deux interfaces de même MAC **dans la même VM** seulement ([vmm_config/net.rs:116-130][fc-cfg-mac]). E2B fixe aussi la MAC du TAP côté hôte pour que le cache ARP de l'invité reste valable après reprise ([network.go:232-237][e2b-net-mac]) : détail utile pour les snapshots, car sans cela l'invité garde l'ancienne adresse de passerelle jusqu'à expiration ([network-for-clones.md:138-148][fc-clones-arp]).

### Le noyau de l'invité et celui de l'hôte

fire2 ne fournit pas de noyau invité : `vmlinux` vient de `FIRECRACKER_IMAGE_DIR` ([README.md:157][fire2-readme-env]) et l'URL du rôle Ansible est vide par défaut ([defaults/main.yml:47][fire2-ansible-kernel]). Ce que le réseau demande à **l'invité** : `CONFIG_VIRTIO_NET` (la carte), `CONFIG_IP_PNP` (et `_DHCP` seulement si l'on veut DHCP) pour `ip=`, `CONFIG_VIRTIO_VSOCKETS` (l'agent), et `CONFIG_IPV6` si l'on veut un `::1` (voir plus bas). La configuration CI de Firecracker les a toutes en `=y` (relevé refait le 2026-12-23 sur les configs 6.18.65 et 6.1.188 du bucket de CI, avec `VMGENID`, `HW_RANDOM_VIRTIO` et les autres options : tableau de [22](22-e2b-templates-rootfs.md) §5.2 ; `pci=off` ne gêne pas `VIRTIO_NET` en MMIO) ([IP_PNP et _DHCP, lignes 1000-1001][fc-kcfg], [IPV6 :1046][fc-kcfg-v6], [VIRTIO_NET :1813][fc-kcfg-vnet]) **[doc]**. TUN/TAP et l'offload ne sont **pas** des options de l'invité : TUN est dans le noyau de l'hôte (le jailer crée `/dev/net/tun` dans la prison, [ARCHITECTURE.md:36][fire2-arch-caps]) et l'offload se négocie par virtio ([device.rs:250-275][fc-dev-feat]). Pour savoir si un noyau donné convient : `zcat /proc/config.gz` dans l'invité s'il est compilé avec `IKCONFIG_PROC`, sinon la ligne `IP-Config: Complete` dans le journal de boot **[connaissance noyau, non vérifiée ici]** et le contenu de `/proc/net/pnp`.

Ce que le réseau demande à **l'hôte** : `TUN`, `VETH`, `NET_NS`, `NF_TABLES`, `NFT_MASQ`, `NFT_NAT`, `NFT_CT`, `NFT_LIMIT`, `NFT_CONNLIMIT`. Sur la machine de recherche (Ubuntu, noyau 6.8, pas celle de l'auteur), `/boot/config-6.8.0-149-generic` donne `TUN=y` et tous les autres `=m` **[mesure locale]** : ce sont des modules chargés à la demande. Le démarrage du worker peut donc tester en vrai (créer puis supprimer une table nft d'essai avec une règle `masquerade` et un `limit`) plutôt que lire une configuration qui peut manquer (`/proc/config.gz`, `/boot/config-*`).

### Le DNS dans la VM

Le noyau ne remplit pas `/etc/resolv.conf`. Options :

1. Écrire le fichier dans l'image (E2B : modèle avec `8.8.8.8` figé, [resolv.conf.tpl][e2b-resolv], protégé par `chattr +i`, [provision.sh:10][e2b-prov]).
2. `ip=` avec `dns0`, et faire de `/etc/resolv.conf` un lien vers `/proc/net/pnp` ([README.md:156-158][sdk-readme-dns]).
3. L'agent écrit le fichier au démarrage (donne le choix par VM, et fonctionne après restauration).
4. Un forwarder DNS sur l'IP du TAP : donne un point de contrôle (journal, liste d'autorisations) ; plus de travail.

Piège [déduction] : recopier le `resolv.conf` de l'hôte (c'est ce que fait l'aide de test de Firecracker, [microvm_helpers.py:200-208][fc-t-resolv]) donne `127.0.0.53` sur un hôte Ubuntu avec systemd-resolved : adresse inaccessible depuis la VM. Lire les serveurs réels dans `/run/systemd/resolve/resolv.conf`.

**Choix proposé [déduction]** : première version = option 3. L'agent écrit `/etc/resolv.conf` au démarrage, avec les résolveurs réels de l'hôte (ceux de `/run/systemd/resolve/resolv.conf` si l'hôte n'a que `127.0.0.53`), sans forwarder. Raisons : cela marche sans `CONFIG_IP_PNP`, par VM, et après une restauration où l'on voudrait changer de résolveur. Piège : si les résolveurs de l'hôte sont privés (box ou DNS du cloud en `10.x`/`192.168.x`), la liste de destinations interdites les bloque ; E2B ajoute de même les DNS en `/32` aux CIDR autorisés quand il filtre ([create_instance.go:185-188][e2b-dnsallow]). Le forwarder sur l'IP du TAP ne devient utile que pour journaliser ou filtrer par nom (doc 61, N2, voie A).

**Contournement par un invité root.** `/etc/resolv.conf` n'est pas un contrôle : E2B le protège par `chattr +i` ([provision.sh:10][e2b-prov]), mais un root peut lever l'attribut, et il peut de toute façon interroger n'importe quel serveur (UDP 53, DoT 853, DoH sur 443). Sous une politique « tout ouvert sauf le privé », il n'y a donc rien à contourner ; sous une liste blanche par CIDR, le résolveur autorisé reste un canal de sortie (tunnel DNS). Les limites et les parades sont dans le doc 61 (§1.2, N2).

**Test** : dans la VM, `cat /etc/resolv.conf`, `getent hosts example.com` (réussit), `dig @1.1.1.1 example.com +time=3 +tries=1` (réussit sous la politique ouverte, échoue sous une politique qui impose le résolveur).

### IPv6

E2B démarre ses invités avec `ipv6.disable=0 ipv6.autoconf=1` ([kernel_args.go:166-169][e2b-ipv6]), alors que son réseau est IPv4 : les règles de NAT sont écrites avec `NFPROTO_IPV4` ([ns_nat.go:72 et 121][e2b-nat4]), le commentaire de son pare-feu dit « This nftables table filters IPv4 » ([firewall.go:1006][e2b-fw4]) et ses tables `inet` protègent chaque règle IPv4 par un test de famille parce qu'une table `inet` voit aussi l'IPv6 ([firewall.go:714-716][e2b-fw-inet]). Je n'ai trouvé nulle part de route ni d'adresse IPv6 globale posée dans l'invité (lecture de `network/` et `fc/` seulement) : le réglage « activé » ne donne donc, **[déduction]**, qu'une adresse link-local et un `::1`, sans sortie. Les plages `::1`, `fc00::/7`, `fe80::/10` sont néanmoins dans la liste interdite ([firewall.go:33-36][e2b-denied]).

Ce que cela change pour fire2 **[déduction]** :
- **Fuite de filtrage** : elle exige deux choses, une route IPv6 dans le netns et `net.ipv6.conf.all.forwarding=1`. Un netns neuf **remet à zéro** les réglages IPv6 (par défaut, [net.rst:403-417][linux-inherit]) : le transfert IPv6 y est donc coupé tant qu'on ne l'active pas. Le risque réel est d'écrire une règle `ip daddr` dans une table `inet` : sur un paquet IPv6 elle lit les mauvais octets (le commentaire d'E2B). Écrire les règles dans une table `ip`, ou ajouter `meta nfproto ipv4`, et poser dans le netns une règle de défense en profondeur qui jette le `ip6` transféré.
- **apt, npm, pip** : les résolveurs renvoient des AAAA. Un invité sans route IPv6 échoue tout de suite en `ENETUNREACH` (ou `EAFNOSUPPORT` si IPv6 est désactivé dans le noyau) et les clients reprennent sur l'A ; ce comportement de repli est classique mais **non testé ici**. Mesurer avec `time getent ahosts registry.npmjs.org` et un `npm ci` réel dans l'image dorée.
- **`localhost`** : avec `ipv6.disable=1`, il n'y a plus de `::1`. Or Node ≥ 17 ne réordonne plus les résultats DNS et `localhost` y résout souvent d'abord en `::1` ([nodejs/node#40537][node-40537] ; la doc de Vite dit seulement que l'adresse choisie pour `localhost` dépend de `dns.setDefaultResultOrder`, [server options][vite-host]), ce qui peut faire échouer un serveur de développement ou un client qui vise `localhost`. **[incertain]** que cela casse dans une VM précise : à tester avec Vite et Next dans l'image dorée. Option qui évite le problème : garder IPv6 dans le noyau invité (`ipv6.disable=0`) et couper l'IPv6 de **l'interface** seulement (`net.ipv6.conf.eth0.disable_ipv6=1`, [ip-sysctl.rst:3074-3079][linux-disable-ipv6]), posé par l'agent : `::1` existe, `eth0` n'a pas d'IPv6. Les clients Node récents essaient aussi l'autre famille d'adresses après un échec, mais un serveur qui résout `localhost` en `::1` pour s'y lier échoue quand même ; **[connaissance non vérifiée ici]**. Trancher par le test.

### La MTU, et Tailscale à 1280

Faits :

- Le champ `mtu` de l'API ne fait qu'**annoncer** une valeur à l'invité (config space virtio). Firecracker n'appelle `SIOCSIFMTU` que dans ses tests ([test_utils.rs:256-257][fc-mtu-test]) et ne lit jamais la MTU du TAP : **[code]** (recherche de `SIOCSIFMTU` et `.mtu(` dans `src/vmm/src`). Le test `test_tap_mtu_advertised_to_guest` ne règle la MTU que par l'API ([test_net.py:140-181][fc-t-mtu]).
- Le TUN de Tailscale est créé à **1280** par défaut (`safeTUNMTU`, [mtu.go:77-79 et 133-149][ts-mtu]).
- `ip=` ne peut pas régler la MTU ([vmconf.go:91][sdk-ipboot-limits]).

Donc : si le trafic d'une VM peut sortir par `tailscale0` (nœud de sortie, routeur de sous-réseau, service joignable seulement par le tailnet) ou par un lien à MTU réduite (VPN, certains clouds), un invité à 1500 envoie des paquets que le chemin ne passe pas. TCP « marche » à l'établissement et aux petites requêtes, puis un `git clone` ou un handshake TLS se fige : la découverte de MTU de chemin (ICMP « fragmentation needed ») échoue si l'ICMP est filtré ou mal réécrit. [déduction, classique]

Que faire (à décider avec une mesure) :

1. Règle simple : fixer `mtu` à la plus petite MTU de chemin plausible (1280 si Tailscale est dans le chemin) **et** régler la MTU du TAP et du veth sur la même valeur, pour qu'hôte et invité ne divergent pas.
2. Ou écrêter le MSS TCP sur les paquets `forward` : la page de manuel de `nft` (version du 10/11/2023) donne `tcp flags syn tcp option maxseg size set rt mtu` ([nft(8), statement « extension header »][man-nft-mss]) **[doc]** ; je ne l'ai pas exécutée (`nft` absent), à vérifier avec `nft -c -f`. Tailscale fait la même chose dans les deux sens (SYN sortant par `tailscale0`, SYN-ACK qui revient) avec `TCPMSS --clamp-mss-to-pmtu` et l'équivalent nft : un seul sens laisse l'autre extrémité annoncer un MSS trop grand ([iptables_runner.go:335-346][ts-clamp]) **[code]**. Lire la MTU de l'interface de sortie **à la création** du netns (pas une fois au démarrage, comme le `defaultGateway` d'E2B) et en déduire celle du veth, du TAP et de l'invité **[déduction]**.
3. Ne pas filtrer l'ICMP « fragmentation needed » dans la chaîne `forward`.

Une précision utile : le trafic de contrôle de fire2 (gRPC entre API et workers sur Tailscale) est du trafic **de l'hôte**, pas des VM ; il n'est pas touché par la MTU invitée. Les VM ne sont concernées que si elles passent par le tailnet. [déduction]

Contrôles : `ip -o link show eth0 tailscale0 | grep -o 'mtu [0-9]*'` ; `ping -M do -s 1252 -c 3 <cible>` depuis la VM (1280 - 28 octets d'en-têtes) ; `ip -n <ns> link show tap0` pour la MTU du TAP.

## 7. Offload, performances, limitation de débit

- **Offload** : Firecracker annonce CSUM/TSO/UFO et règle le TAP en conséquence à l'activation ([device.rs:1032-1035][fc-dev-offload]). Un test existe pour le cas où cela manque : l'envoi échoue avec EIO ([test_net.py:103-137][fc-t-offload]). L'issue [#4659][fc-i-4659] explique le réglage d'après la négociation. Effet pratique : des trames jusqu'à ~64 Kio traversent le TAP et le noyau les segmente à la sortie. Ne pas désactiver l'offload « pour déboguer » sans comprendre.
- **Débit** : Firecracker publie jusqu'à 25 Gbit/s en TCP **entre l'hôte et l'invité** (le but est de saturer le thread d'émulation, pas de mesurer un NAT ni Internet) et ~0,06 ms de latence ajoutée, **sur une M5d.metal avec noyau invité 4.14** ([network-performance.md:8-14 et 36-59][fc-perf]) **[mesure tierce, matériel et chemin sans rapport avec un petit VPS derrière un NAT]**.
- **Rate limiters** : à utiliser pour plafonner un sandbox. `rx_rate_limiter` limite ce qui entre dans l'invité, `tx_rate_limiter` ce qui en sort. Chaque trame consomme 1 « opération » : avec le TSO une trame peut valoir 64 Kio, donc le seau « ops » **n'est pas un nombre de paquets par seconde** [déduction, [device.rs:405-416][fc-dev-rl]]. Préférer le seau « octets ». Les trames MMDS ne sont pas comptées ([mmds-design.md:174-180][fc-mmds-rl]). Modification à chaud : `PATCH /network-interfaces/{id}` ; un seau de taille 0 désactive la limite ([patch-network-interface.md:67-70][fc-doc-patch]).
- **Valeurs.** Firecracker ne recommande aucune valeur : son seul exemple (`size` 1024, `one_time_burst` 1 Mio, `refill_time` 1000 ms) illustre la syntaxe ([patch-network-interface.md:15-32][fc-doc-patch]). E2B livre ses limiteurs **désactivés** (`bucketSize: -1`), n'en pose qu'un sens, **TX** (`setNetworkInterface` ne reçoit qu'un `txRateLimiter`, [process.go:647][e2b-txrl]), et les règle par un feature flag ([flags.go:2081-2092][e2b-throttle]) dont le commentaire dit : `ops` compte des paquets, `bandwidth` des octets **[code]**. Formule **[doc]** : débit moyen = `size × 1000 / refill_time` par seconde ; `one_time_burst` est un crédit unique, consommé avant que la recharge ne démarre ([firecracker.yaml:2254-2264][fc-swagger-bucket]). Exemples **[calcul ; valeurs proposées, aucune n'est sourcée]** : 100 Mbit/s soutenus = `size` 12 500 000, `refill_time` 1000 ; un `git clone` de 500 Mo y prend ≈ 40 s (500 / 12,5) ; avec un `one_time_burst` de 268 435 456 (256 Mio), le début du clone part sans limite. Pour `ops`, 20 000 par seconde plafonne un flot de petites trames ; l'`ops` ne remplace pas `bandwidth`, car avec le TSO une trame vaut jusqu'à 64 Kio.
- **Effet sur `git clone` ou `apt`.** Quand le seau TX est vide, le code remet la trame dans la file de l'invité (`undo_pop`) et compte `tx_rate_limiter_throttled` ([device.rs:747-754][fc-dev-tx]) : rien n'est jeté, l'invité voit un périphérique lent et TCP s'y adapte. Au contraire `nft ... limit rate over ... drop` **jette** (un policer, sans file d'attente, [nft(8), limit statement][man-nft-limit]) et force des retransmissions ; `tc tbf` met en file. Pour plafonner un débit : le limiteur de Firecracker (ou `tc`) ; réserver nft `limit` aux paquets qu'on veut vraiment perdre, comme les SYN en excès. Les deux couvrent aussi une VM restaurée si le limiteur est reposé après `LoadSnapshot` (il fait partie de l'état sauvegardé, [net/persist.rs:36-45][fc-net-persist]) **[déduction]**.

### Protéger l'hôte d'un sandbox bruyant

Un sandbox qui envoie des SYN à 100 000/s vers des destinations muettes fait ceci. Dans l'architecture C, chaque connexion est suivie **deux fois** : dans le netns du sandbox, puis dans celui de l'hôte après le premier NAT. Un SYN sans réponse garde son entrée 120 s par défaut ([nf_conntrack_tcp_timeout_syn_sent][linux-ct-syn]). Le noyau compare le compte du netns courant à **un seul** plafond global ([nf_conntrack_core.c:1655-1670][linux-ct-alloc]) ; sur la machine de recherche, il vaut 262 144 **[mesure locale]**, ce qui est aussi le maximum du nombre de seaux par défaut ([nf_conntrack-sysctl.rst:17-22 et 94-96][linux-conntrack-buckets]). 262 144 / 100 000 ≈ 2,6 s **[calcul]**. Une fois la table pleine, le noyau écrit `nf_conntrack: table full, dropping packet` (dans un netns autre que l'initial : `table full in netns <n>`, [core.c:1667-1670][linux-ct-alloc]) et jette les **nouvelles** connexions, celles des autres sandbox et du worker compris, sauf quand `early_drop` trouve une entrée non confirmée à évincer ([core.c:1661-1670][linux-ct-alloc] ; je n'ai pas lu `early_drop` : **[incertain]**). Autrement dit, un seul sandbox peut priver les autres de nouvelles connexions sortantes **[déduction]**.

Parades, de la plus efficace à la moins chère, à poser dans le netns du sandbox (elles disparaissent avec lui) **[déduction]** :
1. **Avant conntrack.** Une chaîne `prerouting` de priorité `raw` (-300) passe avant conntrack (-200) ([nft(8), table 6 et note sur -200][man-nft-prio]) : `iifname "tap0" tcp flags syn limit rate over 200/second burst 400 packets drop`. Les SYN en excès ne créent aucune entrée. Syntaxe du manuel, **non exécutée** ; 200/s et 400 sont des valeurs proposées, à ajuster avec un `npm ci` réel (qui ouvre beaucoup de connexions d'un coup).
2. **Plafond de connexions simultanées** par sandbox : `ct count over N` dans un ensemble dynamique, avec l'exemple « restrict the number of parallel connections » du manuel ([nft(8), exemple `ssh_flood`][man-nft-ctcount]) ; `NFT_CONNLIMIT` est présent en module sur la machine de recherche. Le plafond doit rester **très en dessous** de `nf_conntrack_max / nombre de sandbox`.
3. **À la source** : le seau `ops` de Firecracker, ci-dessus. Seul, il ne suffit pas (20 000 trames/s remplissent 262 144 entrées en 13 s).
4. **Surveiller** : `/proc/sys/net/netfilter/nf_conntrack_count` de l'hôte contre `nf_conntrack_max`, avec une alerte à 80 % **[proposition]** ; le même fichier lu dans le netns du sandbox donne son compte **[déduction : le compte est par netns, à vérifier]**. Firecracker lui-même conseille `tc`, `connlimit` et `--pid-owner` contre l'inondation ([prod-host-setup.md:282-300][fc-prod-flood]).

Pour un **scan de ports** vers des tiers, c'est le même mécanisme : un plafond de nouvelles connexions par seconde dans le netns, plus un compteur nommé qui alimente un journal (E2B compte déjà l'UDP hors DNS avec un compteur nommé, [firewall.go:766-770 et 50-52][e2b-udpmode]). La responsabilité de l'hébergeur est traitée dans le doc 61 (§1.3).


## 8. MMDS et le risque de SSRF

**Ce que c'est.** Un petit serveur HTTP/TCP/IPv4 écrit par Firecracker (« Dumbo »), **dans le processus Firecracker**, qui répond aux requêtes de l'invité vers une IP choisie (169.254.169.254 par défaut, [mmds-user-guide.md:58-62][fc-mmds-ip]). Il n'est actif que si l'on associe une interface à `PUT /mmds/config` avant le démarrage ([mmds-user-guide.md:9-13 et 55-56][fc-mmds-on]). Les trames qui lui sont destinées sont **interceptées avant le TAP** : elles ne quittent jamais la VM ([device.rs:548-565][fc-dev-mmds], [mmds-design.md:69-91][fc-mmds-dumbo]). Le guide demande une route dans l'invité vers cette IP par l'interface MMDS ([mmds-user-guide.md:75-84][fc-mmds-route]).

**V1 ou V2.** V1 est le défaut et est **déprécié** ([mmds-user-guide.md:92-93][fc-mmds-v]) : un simple GET suffit. V2 demande d'abord un `PUT /latest/api/token` avec un en-tête de durée de vie (1 s à 6 h) et refuse tout `PUT` contenant `X-Forwarded-For` ([mmds-user-guide.md:260-268][fc-mmds-v2], [mod.rs:245-256][fc-mmds-xff]). C'est ce qui rend une SSRF « GET aveugle » ou via un relais HTTP bien moins utile. **Toujours configurer `version: V2`.**

**Où est le risque réel pour fire2.**

1. **SSRF dans l'invité contre MMDS** : le code de l'utilisateur tourne dans la VM. Un agent de dev exécute du code arbitraire, souvent en root : MMDS n'est pas une frontière de sécurité contre lui. N'y mettre **aucun secret** : E2B n'y met que des identifiants et un **hachage** du jeton d'accès ([fc/mmds.go:6-12][e2b-mmds]).
2. **L'adresse 169.254.169.254 de l'hôte lui-même** : sur un VPS cloud qui a un service de métadonnées, un invité peut le joindre via NAT. Firecracker le dit : ne pas compter sur MMDS pour filtrer, mettre une règle d'hôte ([mmds-design.md:159-172][fc-mmds-sec], [prod-host-setup.md:302-328][fc-prod-egress]). Il existe même une course connue : un invité malveillant peut réécrire l'IP de destination entre le test MMDS et l'écriture sur le TAP ; Firecracker choisit de **ne pas corriger** ([device.rs:509-531][fc-dev-toctou]). Donc : règle nft dans le netns, `ip daddr 169.254.169.254 drop`, **toujours**.
3. **Les voisins par le tailnet et les réseaux privés** : voir section 11, c'est le plus grave pour fire2.
4. Un invité root peut casser sa propre route vers MMDS : E2B contient une rustine côté invité pour « re-épingler » la règle ([mmds_route_linux.go:17-26][e2b-mmds-route]). Si fire2 utilise MMDS, prévoir un retour d'erreur clair.
5. Pour les snapshots : le contenu de MMDS **n'est pas sauvegardé** ; version, pile réseau et IP MMDS le sont ([mmds-user-guide.md:292-300][fc-mmds-snap]). E2B réinjecte donc les métadonnées après chaque reprise ([sandbox.go:2938][e2b-mmds-resume], [process.go:1134-1148][e2b-setmmds]).

**Alternative pour fire2** : pas de MMDS du tout. La configuration passe déjà par vsock (agent). Moins de surface, un composant en moins à tester. À reconsidérer si on veut des données lisibles avant que l'agent soit prêt. [déduction]

## 9. Réseau et snapshots : ce qu'il faut savoir (sans la solution)

L'auteur code les snapshots lui-même : voici les faits et les questions, pas la séquence.

Faits :
- Le snapshot garde l'état du périphérique réseau avec **le nom du TAP**, la MAC, la MTU, les rate limiters et l'état MMDS ([net/persist.rs:36-45 et 76-89][fc-net-persist]). À la restauration, Firecracker **rouvre le TAP par ce nom** ([persist.rs:91-105][fc-net-persist-restore]) : il doit donc exister, avec le bon propriétaire, dans le netns courant.
- L'IP invitée, la table ARP et les connexions TCP sont dans la mémoire de l'invité. Firecracker annonce que le réseau « n'est pas garanti » après reprise et que les connexions peuvent être perdues ([snapshot-support.md:62-67 et 132-134][fc-snap-net]).
- Le doc officiel propose deux leviers : un netns par clone pour garder le même nom de TAP, et du NAT pour garder la même IP invitée ([network-for-clones.md:13-20][fc-clones-why]) ; et un paramètre `network_overrides` à la restauration pour changer le TAP sans netns ([network-for-clones.md:150-194][fc-clones-ovr], [swagger:2104-2112][fc-swagger-ovr], [vmm/persist.rs:509-520][fc-persist-ovr]). Un test le couvre : [test_snapshot_basic.py:772-796][fc-t-rename].
- L'avertissement du doc : « ceci n'est qu'un exemple pour démarrer, nous ne prétendons ni performance ni sécurité » ([network-for-clones.md:6-9][fc-clones-caution]).

Questions à se poser avant d'écrire le code des snapshots :
1. Quand on restaure deux fois le même snapshot, qu'est-ce qui doit être **différent** pour chaque clone côté hôte, et qu'est-ce qui peut rester **identique** ?
2. Où doivent exister le netns, le TAP, la passerelle avant de reprendre les vCPU ?
3. Que voit l'invité qui est resté dans sa mémoire (ARP, routes, DNS, connexions) et comment le rendre cohérent sans reconfigurer ?
4. Que se passe-t-il pour un processus de l'invité qui avait une connexion TCP ouverte au moment du snapshot ?
5. Si l'on veut quand même changer l'IP invitée, quel canal utilise-t-on (vsock, agent) et à quel moment ?

### Quels états réseau de l'invité posent problème après une reprise

C'est le point de contact direct avec les snapshots. L'horloge et l'entropie sont traitées ailleurs (doc 21 §11, doc 31 §10). Pour le réseau, voici où vit chaque état et ce qui peut casser ; les tests qui suivent sont à écrire et à lancer, ils ne donnent pas la séquence de reprise.

| État | Où il vit | Après une reprise (même IP, même MAC, netns neuf) | À observer |
|---|---|---|---|
| Adresse, masque, route par défaut | mémoire du noyau invité | **identiques** : rien à reconfigurer dans l'architecture C | `ip -4 addr` et `ip route` avant et après |
| Cache ARP de l'invité (MAC de la passerelle) | mémoire invitée | valide **seulement si** la MAC du TAP côté hôte est la même ; sinon périmé jusqu'à son expiration ([network-for-clones.md:138-148][fc-clones-arp]) ; E2B fixe cette MAC ([network.go:232-237][e2b-net-mac]) | `ip neigh` dans l'invité ; durée d'une panne si la MAC change |
| Connexions TCP ouvertes | invité **et** conntrack de l'hôte | la table de l'hôte est neuve : le suivi de l'ancienne connexion n'existe plus. Firecracker dit que la perte est possible et que l'état des connexions n'est pas garanti ([snapshot-support.md:62-67][fc-snap-net]). Si un paquet en cours de connexion arrive, conntrack peut le reprendre au vol (`nf_conntrack_tcp_loose` vaut 1 par défaut, [nf_conntrack-sysctl.rst:115-120][linux-ct-loose]) et le NAT lui donne alors un **nouveau** couple adresse/port source : le serveur distant répond par un RST **[déduction]** | un téléchargement en cours coupé par la reprise : `tcpdump` aux trois sauts, `conntrack -E` |
| Connexions vsock | périphérique + invité | **fermées** ; les sockets en écoute de l'invité restent actives et acceptent de nouvelles connexions ([snapshot-support.md:62-67 et 399-401][fc-snap-vsock]) | l'hôte doit rouvrir lui-même ; ce canal sert à pousser une configuration après la reprise |
| `resolv.conf`, cache DNS | disque et mémoire invités | identiques ; à réécrire par l'agent seulement si le résolveur doit changer par clone | `cat /etc/resolv.conf`, résolution d'un nom déjà en cache |
| Règles nft, conntrack **dans** l'invité (Docker dans la VM, `nft` de l'agent) | mémoire invitée | identiques ; entrées conntrack d'avant la reprise périmées | seulement si l'image dorée en contient |
| Horloge | KVM | décalée de la durée de la pause (docs 21 et 31) | `date` juste après la reprise |

Si l'IP **doit** changer (il vaut mieux l'éviter, section 4), le code d'agent est petit mais le test est large : écrire adresse et route d'`eth0` depuis le PID 1. `golang.org/x/sys/unix` a `IoctlIfreq` et `Ifreq.SetInet4Addr` ([ifreq_linux.go:72-75][xsys-ifreq]) et la constante `SIOCADDRT` ([zerrors_linux.go:3529][xsys-addrt]), mais pas de type `Rtentry` (recherche dans la v0.49.0, celle de fire2) **[code]** : la route demande soit une structure à définir à la main, soit `netlink` dans l'invité. Le moment : après le retour de `LoadSnapshot`, avant d'ouvrir le trafic ; le canal : vsock, dont les sockets en écoute survivent.

Plan de test minimal, chaque ligne avec sa preuve **[proposition]** :
1. Reprendre deux fois le même snapshot dans deux netns (même IP invitée, même nom de TAP) : les deux sortent vers Internet en même temps, avec deux IP source distinctes vues du serveur de test (`curl https://<serveur de test>/ip` dans chacune).
2. Reprendre avec un téléchargement TCP en cours : noter ce que fait l'invité (blocage, RST, reprise), avec `tcpdump -ni tap0` dans le netns et `conntrack -E` ; la ligne de la table ci-dessus devient un fait.
3. Reprendre avec une MAC de TAP différente : mesurer le temps avant le premier paquet qui passe ; puis avec la MAC fixe : doit être nul.
4. Reprendre après avoir changé le résolveur de l'hôte : `getent hosts` dans l'invité donne ce que le plan prévoit (ancien résolveur sans réécriture, nouveau avec).

Conclusion pour l'ordre des étapes : **le réseau d'abord est correct, à condition de choisir C avec IP et nom de TAP identiques dès le début**. Sans cette condition, B ou A obligeraient à refaire le réseau pour les snapshots. Contre-preuve cherchée et non trouvée : rien dans le code ne suppose que les snapshots doivent précéder le réseau ; au contraire la restauration rouvre le TAP par son nom.

## 10. Commandes de vérification (preuves de réussite)

**Non exécutées ici.** À lancer en root sur un worker. `NS` = nom du netns, `FC` = pid de Firecracker.

| Ce qu'on prouve | Commande | Résultat attendu |
|---|---|---|
| Le netns existe | `ip netns list` (si nommé) ou `lsns -t net` | une ligne par VM |
| Firecracker est dans le **bon** netns | `readlink /proc/$FC/ns/net` et `ip netns exec $NS readlink /proc/self/ns/net` | même `net:[inode]`, différent de celui de `/proc/1/ns/net` |
| Le TAP existe et est persistant | `ip netns exec $NS ip tuntap list` | `tap0: tap persist` (format vu dans l'issue [#5123][fc-i-5123]) |
| Le propriétaire est le bon | `ip netns exec $NS sh -c 'cat /sys/class/net/tap0/owner /sys/class/net/tap0/group'` (`ip netns exec` remonte `/sys` pour le netns ; hors netns on lirait le sysfs de l'hôte) | uid et gid de la VM (attributs sysfs du pilote, [tun.c:2921-2923][linux-tun-sysfs]) |
| Le TAP a de la porteuse (VM l'a ouvert) | `ip -n $NS -br link show tap0` ; `cat /sys/class/net/tap0/carrier` | `UP` et `1` ; `0` = personne n'écoute ([network.py:494-505][fc-t-isused]). Lire `carrier` sur une interface **administrativement DOWN** renvoie une erreur (EINVAL) **[connaissance noyau, non vérifiée ici]** : d'abord `ip link set tap0 up` |
| Adresses et routes du netns | `ip -n $NS -br addr` ; `ip -n $NS route` | tap0 en /30, veth, route par défaut via le veth |
| `ip_forward` dans le netns | `ip netns exec $NS sysctl net.ipv4.ip_forward` | `1` |
| Règles nft du netns et de l'hôte | `ip netns exec $NS nft list ruleset` ; `nft list ruleset` | SNAT dans le netns ; masquerade de la plage sur l'hôte ; **aucun `policy drop` étranger** qui bloquerait le forward |
| Le paquet sort et revient | `ip netns exec $NS tcpdump -ni tap0 icmp` puis `... -i vpeer7` puis `tcpdump -ni eth0` sur l'hôte | l'IP source change à chaque saut : 169.254.0.21 puis 10.200.7.2 puis l'IP publique |
| La connexion est suivie | `ip netns exec $NS cat /proc/net/nf_conntrack` ou `conntrack -L` | une entrée avec les deux tuples |
| Sockets de l'hôte non exposées aux VM | `ss -ltnp` sur l'hôte, puis depuis la VM `nc -vz 169.254.0.22 <port>` | tout refus ; seule la passerelle répond à l'ARP et (si voulu) au DNS |
| Le DNS marche | depuis la VM : `getent hosts example.com` | une adresse |
| La MTU est cohérente | `cat /sys/class/net/eth0/mtu` (VM) ; `ip -n $NS -o link show tap0 \| grep -o 'mtu [0-9]*'` | même valeur |
| Pas de trou de MTU de chemin | depuis la VM : `ping -M do -s 1252 -c 3 <cible>` (1280 octets), puis `-s 1472` | le premier passe ; le second passe ou répond `Frag needed`, **jamais un silence** |
| Isolation entre VM | depuis la VM A : `ping -c1 <IP veth de B>` | échec (règle drop `veth* -> veth*`) |
| Protection des métadonnées et du tailnet | depuis la VM : `curl -m3 http://169.254.169.254/` ; `curl -m3 http://100.x.y.z:<port worker>` | délai dépassé (drop) |
| Qui tient le netns | `ls -l /proc/$FC/ns/net` ; `lsns -t net` ; `nsenter -t $FC -n ip -br addr` ; `ip netns identify $FC` (ne trouve que les netns nommés sous `/run/netns`, [ip-netns(8)][man-ipnetns]) | `nsenter -t PID -n` entre dans le netns du processus ([nsenter(1)][man-nsenter]) ; `stat -f -c %T /proc/self/ns/net` affiche `nsfs` **[mesure locale]**, et c'est aussi le type d'un chemin d'ancre valable |
| Aucune ancre orpheline | `ls /run/netns` comparé à la liste des VM vivantes | une ancre sans VM = fuite (étape 4 de l'ordre de nettoyage, section 5) |
| Crochets et chaînes de l'hôte | `nft list hooks` ; `nft list ruleset \| grep -n 'policy drop'` ; `iptables -S FORWARD \| head -1` ; `iptables-legacy -S FORWARD \| head -1` | `nft list hooks` montre tout le pipeline, modules compris ([nft(8)][man-nft-hooks]) ; aucune chaîne `forward` étrangère en `policy drop` (sinon section 10, « L'hôte n'est pas vide ») ; les règles d'`iptables-legacy` n'apparaissent **pas** dans `nft list ruleset` **[connaissance, non vérifiée ici]**, d'où le double test |
| Table conntrack saine | `cat /proc/sys/net/netfilter/nf_conntrack_count /proc/sys/net/netfilter/nf_conntrack_max` sur l'hôte, et le premier dans le netns | compte < 80 % du plafond ; pas de `nf_conntrack: table full` dans `dmesg` |
| `rp_filter` | `sysctl net.ipv4.conf.all.rp_filter net.ipv4.conf.<veth>.rp_filter` (le plus grand des deux compte, [ip-sysctl.rst:2124-2125][linux-rpf]) | 0 ou 2 ; avec 1, vérifier que la route de retour d'un paquet passe par la même interface **[déduction]** |
| Nettoyage | après suppression de la VM : `ip netns list`, `ip link`, `nft list ruleset` sur l'hôte | **rien** qui porte l'identifiant de la VM (c'est la preuve « B1 » déjà pratiquée par fire2) |

### Erreurs réseau courantes et leur cause

La variante `OpenTap` (« Cannot open/create the tap device », [net.rs:81-82][fc-cfg-err]) est déclarée, mais la recherche n'a trouvé aucun endroit où le code la construit : le message vu en pratique est celui de `CreateNetworkDevice` ci-dessous **[code, recherche par `grep`]**.

Les messages du jailer et de Firecracker arrivent dans `firecracker.log` du dossier du sandbox : le shim donne la même sortie standard et d'erreur au jailer puis à Firecracker, par un pipe qu'il copie dans ce fichier ([server.go:165-199][fire2-console], [ARCHITECTURE.md:45][fire2-arch-console]) **[code]**.

| Message (source) | Cause probable | Vérifier |
|---|---|---|
| `Failed to open file <chemin>: No such file or directory (os error 2)` ([env.rs:1334-1337][fc-jailer-netns-test]) | `--netns` vise une ancre absente (supprimée trop tôt, nom mal dérivé) | `ls -l <chemin>` ; `ls /run/netns` |
| `Failed to join network namespace: netns: Invalid argument (os error 22)` ([env.rs:1339-1345][fc-jailer-netns-test]) | le chemin existe mais n'est pas un netns : fichier d'ancre dont le montage a disparu | `stat -f -c %T <chemin>` doit dire `nsfs` |
| `Failed to join network namespace: netns: Operation not permitted` | le jailer n'a pas `CAP_SYS_ADMIN` dans le user namespace propriétaire du netns ([setns(2)][man-setns]) | le jailer tourne-t-il en root, dans l'espace d'utilisateur initial ? |
| `Failed to close netns fd` / `Failed to call close range syscall` ([main.rs:61-66][fc-jailer-close]) | noyau sans `close_range` (< 5.9, le code le dit) ou fd hérité | `uname -r` |
| `Could not create the network device: Open tap device failed: Couldn't open /dev/net/tun: ...` (chaîne `CreateNetworkDevice` → `TapOpen` → `OpenTun`, [net.rs:72-83][fc-cfg-err], [net/mod.rs:48-49][fc-net-tapopen], [tap.rs:25-38][fc-tap-err]) | `/dev/net/tun` absent de la prison (jail construite sans mknod) ou module `tun` manquant | `ls -l <prison>/root/dev/net/tun` ; `ls /dev/net/tun` |
| `Could not create the network device: Open tap device failed: Error while creating ifreq structure: <errno>. Invalid TUN/TAP Backend provided by <tap>...` (même chaîne, [tap.rs:31-32][fc-tap-err]) | `EPERM` : TAP absent (Firecracker a voulu le créer sans `CAP_NET_ADMIN`) ou propriétaire différent ; `EBUSY` : déjà ouvert ; `EINVAL` : TAP multi-queue ou type incorrect | `ip -n $NS tuntap list` ; `cat /sys/class/net/tap0/owner` dans le netns ; quel processus tient le fd (`ls -l /proc/*/fd 2>/dev/null \| grep tun`) |
| `Invalid interface name` ([tap.rs:29-30][fc-tap-err]), précédé du même préfixe `Could not create the network device: Open tap device failed: ` | nom de TAP de plus de 15 caractères ou contenant un octet nul | dériver le nom du numéro de slot, pas de l'identifiant du sandbox |
| `The MAC address is already in use: <mac>` ([net.rs:79-80][fc-cfg-err]) | deux cartes de la **même VM** avec la même MAC (pas deux VM) | une seule carte par VM |
| `MTU <n> is out of range [68, 65535]` ([net/mod.rs:66-67][fc-net-err]) | champ `mtu` hors limites | valeur du `vm.json` |
| `Failed to write to tap: I/O error` ([issue #5123][fc-i-5123]) | le TAP était rattaché à un bridge sans porteuse (`NO-CARRIER`) ; cause exacte non démontrée | `ip -d link show <tap>` ; ne pas rattacher le TAP à un bridge |
| `Permission denied` sur `TUNSETIFF` | propriétaire ou groupe du TAP ≠ uid/gid du processus, ou TAP supprimé en course ([issue #2668][fc-i-2668], section 5) | propriétaire par `sysfs` ; ne pas nettoyer d'après l'état DOWN |
| invité sans IP, pas de ligne `IP-Config` | noyau sans `CONFIG_IP_PNP`, ou `ip=` mal formé | `cat /proc/net/pnp` ; configuration du noyau (section 6) |
| ping de l'invité vers la passerelle marche, rien au-delà | `ip_forward=0` dans le netns, pas de masquerade, ou une chaîne `forward` étrangère en `drop` | recette ci-dessous |
| TCP « se fige » après le handshake, petites requêtes OK | MTU de chemin ou MSS (section 6) | `ping -M do -s <taille>` |

### L'hôte n'est pas vide : pare-feu existant et ordre des crochets

**La règle qui piège.** Dans `nft`, `accept` ne termine l'évaluation que **de cette chaîne** : le manuel dit que le paquet « peut encore être jeté plus tard par un autre crochet », y compris par « une autre chaîne de base `forward` de priorité plus haute » ; `drop`, lui, est définitif ([nft(8), verdicts][man-nft-verdict]) **[doc]**. Nos règles ne peuvent donc jamais **lever** le `drop` d'un autre outil. Les priorités standard sont `raw` -300, `mangle` -150, `dstnat` -100, `filter` 0, `security` 50, `srcnat` 100 ; les chaînes `nat` ne peuvent pas descendre sous -200, où se place conntrack ([nft(8), table 6][man-nft-prio]). Une chaîne `nat` de priorité `dstnat` agit **avant** le filtre à 0 : un `redirect` ou un `dnat` change l'adresse que verront les règles `filter`.

| Outil de l'hôte | Ce qu'il fait au transfert | Source |
|---|---|---|
| Docker | active `ip_forward` et configure le pare-feu pour **jeter** les paquets transférés non acceptés explicitement ; `ip-forward-no-drop: true` (daemon.json) ou `--ip-forward-no-drop` le désactive ; avec le moteur nftables expérimental, Docker n'active plus `ip_forward` lui-même | [doc Docker, filtrage de paquets][docker-pf], lue le 23/12/2026 **[doc]** |
| ufw | `DEFAULT_FORWARD_POLICY="DROP"` dans `/etc/default/ufw` (ligne 19 ici) ; la doc Docker dit que Docker et ufw « sont incompatibles » dans leur façon d'écrire les règles | `/etc/default/ufw` de la machine de recherche **[mesure locale]**, [doc Docker][docker-pf] |
| Tailscale | une chaîne `ts-forward` : marque les paquets venant de `tailscale0`, **accepte** ceux marqués, **jette** ceux sortant par `tailscale0` avec une source dans `100.64.0.0/10`, puis **accepte** tout autre paquet sortant par `tailscale0` | [iptables_runner.go:246-261][ts-fwd] **[code]** |
| `iptables-nft` / `iptables-legacy` | les deux binaires existent sur la machine de recherche ; leurs règles ne sont pas dans le même moteur | `ls /usr/sbin/iptables*` **[mesure locale]** |

Ce que cela impose à fire2 **[déduction]** :
- Notre table `inet` d'hôte doit avoir des chaînes `input` et `forward` en **`policy accept`** (E2B v2 le fait pour `forward` seulement, avec des `accept` en plus, [host_firewall.go:174-176][e2b-hf-fwd] ; il n'a aucune chaîne `input` dans ce fichier **[code]**, ce qui est un écart à ne pas copier pour fire2) : une chaîne en `policy drop` jetterait tout le trafic de la machine (Docker, Tailscale en routeur de sous-réseau, libvirt). Une règle `drop` y est en revanche sans danger **si elle ne correspond qu'aux interfaces de fire2** (`iifname`/`oifname` du préfixe des veth) : elle ne touche aucun trafic étranger. Correction du 23/12/2026 : la première version disait « n'ajouter que des `accept` » et « le refus se fait dans le netns » ; c'est insuffisant, car un paquet du VM vers **une adresse de l'hôte** est livré en local par `input` (route de type `local`, quelle que soit l'interface d'entrée) et une règle du netns ne connaît pas l'IP publique de l'hôte. Le refus structurel vit donc dans le crochet `input` de la table de l'hôte, celui des destinations internes dans `forward`, et le netns garde les mêmes interdits en seconde barrière. Tableau (a), (b), (c) : [32](32-firecracker-securite-prod.md) §6.5, point 4.
- La ligne de Tailscale qui accepte tout paquet sortant par `tailscale0` montre pourquoi le sandbox ne doit pas pouvoir sortir par là : la règle `iifname @veths oifname <passerelle> accept` de l'hôte ne suffit pas à elle seule, il faut que la liste de destinations interdites (tailnet compris) soit appliquée dans `forward` **avant** elle (table de fire2, priorité inférieure à 0, voir [32](32-firecracker-securite-prod.md) §6.5), et aussi dans le netns en seconde barrière. Le masquerade ne doit viser que `iifname veth oifname <interface de la route par défaut>`.
- Famille : `inet` voit IPv4 et IPv6 ; une règle `ip daddr` doit être gardée par `meta nfproto ipv4` (sinon elle lit les mauvais octets d'un paquet IPv6, [firewall.go:714-716][e2b-fw-inet]) ; une table `ip` évite le piège.
- `rp_filter` : valeur 2 sur la machine de recherche **[mesure locale]**, 0 par défaut dans le noyau ([ip-sysctl.rst:2109-2128][linux-rpf]). Un netns IPv4 neuf copie les réglages de l'hôte (section 2). E2B n'y touche pas : aucune occurrence de `rp_filter` dans `network/` (recherche faite) **[code]**.

**Détection au démarrage du worker.** Lister des règles est fragile (iptables-legacy et nft ne se voient pas, les noms de chaînes varient). Plus robuste, un **auto-test de comportement** **[proposition]** : créer un netns d'essai avec un veth /31 et une règle de masquerade dans la table de fire2, envoyer un paquet (ICMP vers la passerelle, puis un paquet UDP vers une adresse publique de test) et vérifier qu'il traverse `forward` ; en cas d'échec, lister les chaînes `forward` étrangères avec `policy drop` (par netlink, `google/nftables` donne `Hooknum` et `Policy` d'une chaîne ; E2B l'utilise déjà) et écrire le **réglage exact à faire**, par outil (Docker : `ip-forward-no-drop`, [doc Docker][docker-pf]). Refuser de démarrer si `ip_forward` vaut 0 (comme E2B, [pool.go:143-152][e2b-prereq]) ou si le test échoue, sur le modèle de `Config.Validate` ; seulement avertir, sans refuser, quand une chaîne étrangère en `drop` existe mais que l'auto-test passe.

### Quand un paquet disparaît : recette de diagnostic

Dans l'ordre, du moins cher au plus fin. Les étapes marquées **[doc]** viennent du manuel de `nft` ; aucune n'a été exécutée ici.
1. **Où s'arrête-t-il ?** `tcpdump` aux trois points du schéma de la section 3 (`tap0` dans le netns, le bout du veth dans le netns, `eth0` de l'hôte) : l'IP source change à chaque saut.
2. **Compteurs.** `ip -s link show <if>` (pertes, erreurs), et des règles `counter` en tête de chaque chaîne de fire2 pour voir laquelle compte encore.
3. **Trace.** Une règle `meta nftrace set 1` filtrée sur l'adresse du sandbox, dans une chaîne de priorité plus basse que toutes les autres (-301), puis `nft monitor trace` : il affiche chaque chaîne et règle traversée, et le verdict ([nft(8), `meta nftrace`, `monitor trace`][man-nft-trace]) **[doc]**.
4. **Conntrack.** `conntrack -E` suit les événements (`NEW`, `DESTROY`) ([nft(8) y renvoie][man-nft-conntrack-e]) ; `conntrack -L | grep <ip>` ; `dmesg | grep 'table full'` (le message du netns initial et celui d'un autre netns diffèrent) ([core.c:1667-1669][linux-ct-alloc]).
5. **Routage.** `ip route get <dest> from <src> iif <interface>` dit quelle route et quel `rp_filter` s'appliquent **[connaissance, non vérifiée ici]** ; `ip -n $NS route get ...` dans le netns.
6. **`rp_filter`.** Si les paquets arrivent sur l'interface et ne ressortent jamais, essayer `net.ipv4.conf.<if>.rp_filter=0` pour voir (ne pas le laisser) ; `log_martians=1` écrit les paquets refusés dans `dmesg` **[connaissance, non vérifiée ici]**.

### Mesurer avant de décider

Tout ce qui suit se fait **sans VM** (donc sans KVM), en root, sur une machine calme ; un TAP persistant (`ip tuntap add`) tient lieu de carte réseau. Le but : décider du pool de slots sur un chiffre, et mettre un chiffre sur ce qui reste **[incertain]**. Programme en Go (netlink), pas un script shell : le coût d'un `fork`+`exec` d'`ip` masquerait ce qu'on veut voir **[déduction]**.

| # | Mesure | Comment | Preuve de réussite | Décision qu'elle commande |
|---|---|---|---|---|
| M1 | coût de création et de suppression d'un réseau complet | N = 500 séquentiels, puis 16 en parallèle, puis avec 1 000 netns déjà vivants : netns, TAP persistant (owner uid/gid), veth /31, adresses, route, règles nft ; chaque étape chronométrée ; p50, p95, p99 | un tableau d'étapes ; la suppression ne laisse rien (`ip netns list`, `ip -br link`, `nft list ruleset`) | **pool de slots seulement si** p95 > 150 ms à la concurrence maximale d'un worker (1 à 4 slots d'après le doc 33) ; 16 en parallèle sert de marge de sécurité. Le seuil de 150 ms est **emprunté** au budget fixé pour le jailer ([fire2-lat]), pas mesuré : c'est une règle de départ, à réviser. À mesurer sur le matériel d'un vrai worker (le CLAUDE.md de `sandboxmgr` note que le sien est lent et chargé). À comparer au create → premier exec de ≈ 4,4 s |
| M2 | latence et débit derrière deux NAT | netns + veth + masquerade, `iperf3 -P 1` et `-P 8`, `ping` ; puis avec une vraie VM si KVM est disponible | Gbit/s et `% CPU` ; l'objectif de la ligne 13 du tableau du doc 33 est ≥ 1 Gbit/s et < 1 ms ajoutée | si en dessous : regarder offload et MTU avant de changer d'architecture |
| M3 | saturation de conntrack | un programme ouvre 100 000 connexions en 10 s vers un serveur de test qui les garde ; lire le compte de l'hôte et du netns ; avec puis sans la parade `raw` | le compte de l'hôte reste < 80 % du plafond avec la parade ; sans elle, `table full` dans `dmesg` | valeurs de `limit rate` et de `ct count` |
| M4 | ancre de netns et jailer | lancer `jailer --netns /run/netns/x` avec un faux Firecracker, supprimer l'ancre pendant qu'il tourne | `ip netns delete` réussit ou échoue : le noter | étape 4 de l'ordre de nettoyage (section 5) |
| M5 | propriété du TAP | TAP persistant `user U group U`, puis un petit programme lancé sous l'uid U ouvre le TAP par `TUNSETIFF` ; refaire avec l'uid U+1 | succès pour U, `EPERM` pour U+1 | confirme la section 1 sans KVM |


## 11. Ce que ça change pour fire2

**À copier**
- Le schéma C : un netns par VM, TAP `tap0` de même nom partout, même IP/MAC invitée, veth /31 vers l'hôte, NAT dans le netns ([network.go:141-337][e2b-net-create]). Il rend les clones triviaux.
- La création de netns en Go avec `LockOSThread` + `unshare` + bind-mount, comme le SDK Go ([network.go:442-469][sdk-netns]) : c'est testé en production.
- Une MAC fixe pour la passerelle côté hôte ([network.go:232-237][e2b-net-mac]).
- Une liste de destinations **interdites** pour les sandbox. E2B interdit RFC 1918, `100.64.0.0/10` (CGNAT, donc **la plage du tailnet**), loopback, `169.254.0.0/16`, un point d'accès Azure et les équivalents IPv6 ([firewall.go:22-37][e2b-denied]). La liste est appliquée comme règle 3 d'un filtre nft **dans le netns du sandbox** (hook prerouting), après les connexions établies et une liste d'adresses explicitement autorisées ([firewall.go:745-781][e2b-fw-rules]) [code]. Pour fire2 c'est vital : l'hôte a `tailscale0`, et sans cette règle un sandbox pourrait joindre les ports gRPC des workers via NAT. Autoriser le forward **uniquement** vers l'interface de sortie Internet, jamais vers `tailscale0`. [déduction]
- Vérifier au démarrage du worker les prérequis (`ip_forward`, [pool.go:143-152][e2b-prereq]) et **refuser de démarrer** s'ils manquent : même philosophie que `Config.Validate`.

**À simplifier**
- nft seulement. E2B met les deux versions en parallèle (v1 iptables, v2 nft « canari », [OPERATIONS.md][e2b-v2-ops]) : fire2 démarre directement à la bonne.
- Une règle de masquerade statique pour toute la plage des veth ; toutes les règles par VM dans le netns. L'hôte ne garde que le veth qui disparaît avec le netns.
- Pas de pool de slots au début. Mesurer d'abord le coût d'un netns + veth + TAP ; ne créer le pool que si le chiffre l'exige. (Pour l'échelle : E2B garde 32 slots neufs et 100 slots réutilisables, et attend 3 s avant de remettre un slot dans le pool de réutilisation, [pool.go:26-33][e2b-pool-const].)
- Pas de réseau pour **l'entrée** au début : accéder aux ports d'un sandbox par vsock (`CONNECT <port>` sur le socket UDS, [vsock.md:63-66 et 144][fc-vsock]) via l'agent, plutôt que DNAT et IP publiques. Plus sûr, plus simple. [déduction] Le détail du coût de chaque option est dans « Entrée (ingress) » plus bas.
- IPv4 seulement côté réseau (ni route ni NAT IPv6) ; le choix entre `ipv6.disable=1` et IPv6 gardé pour `::1` se tranche par test (section 6, « IPv6 »).
- Pas de MMDS ; la configuration passe par l'agent/vsock.

**À ne pas copier**
- Les règles iptables **par slot sur l'hôte** (2 règles `FORWARD` + 1 masquerade par VM, [network.go:323-337][e2b-net-host]) : fuites au nettoyage, croissance linéaire.
- `defaultGateway` calculé **une seule fois** au démarrage du processus ([host.go:21][e2b-defgw]) : si la route par défaut change, tout est faux. Lire l'interface de sortie à la création, ou ne pas la nommer.
- Les redirections vers des proxies maison (hyperloop, NFS, portmapper, [network.go:339-367][e2b-redirects]), le marquage DSCP, le proxy d'egress : fonctions de plateforme, hors du but de fire2.
- **L'absence de jailer** : E2B lance `ip netns exec <ns> firecracker` ([script_builder.go:62][e2b-script]) et la recherche `jailer` dans l'orchestrateur ne donne rien [code]. Son TAP n'a donc pas de propriétaire à gérer. fire2 est **mieux** protégé, mais doit résoudre propriétaire + persistance (section 5).
- La chaîne `ip=` d'E2B ([process.go:604-605][e2b-ipkarg]) : le commentaire annonce 8 champs mais le code met le nom du veth en champ « interface » et le nom du TAP en position `dns0`. Je n'ai pas pu établir comment cela marche (l'IP est peut-être refaite dans l'invité) : **[incertain]**, ne pas recopier.
- La plage link-local 169.254/16 pour les VM : E2B l'utilise pour l'IP de l'invité et du TAP ([slot.go:42 et 280-282][e2b-slot]) tout en interdisant `169.254.0.0/16` en sortie, commentaire « incluant les métadonnées cloud 169.254.169.254 » ([firewall.go:27][e2e-link]). Que le chevauchement avec les métadonnées cloud soit la raison du choix est une **[déduction]**. Choisir un /30 dans une plage privée **configurable**, hors des plages réelles de l'hôte et du tailnet.
- Le DNS Google figé (`8.8.8.8`, [firewall.go:19][e2b-dns]) : en faire un réglage.

### Politique de sortie par défaut

Les mécanismes d'E2B sont dans le doc 20 (§4) et les niveaux N1 à N3 dans le doc 61 ; ici, seulement ce qui décide de la **première version** du réseau **[proposition]**.

| Besoin d'un agent de dev | Ce qui le fait passer sous E2B | Ce que ça implique pour fire2 |
|---|---|---|
| `git clone` en HTTPS, `pip`, `npm` (443) | proxy qui lit le SNI ; domaine autorisé, puis réouverture **vers le nom**, pas vers l'IP donnée par l'invité ([handlers.go:79-91][e2b-dial-name]) | sans filtrage par nom : rien à faire ; avec : doc 61, N2 |
| `apt` (80) | le proxy lit l'en-tête `Host` sur le port 80 ([proxy.go:61-65 et 118-124][e2b-proxy-ports]) | idem |
| `git` par SSH (22) | route « autres ports » : **aucun nom lu**, décision par CIDR seulement ([handlers.go:94-97 et proxy.go:126-128][e2b-cidr-only]) : un nom autorisé ne peut donc jamais couvrir SSH | il faudrait autoriser des plages d'adresses de l'hébergeur git, qui changent **[déduction]** |
| DNS (UDP 53) | l'API ajoute les résolveurs en `/32` aux CIDR autorisés quand des domaines sont listés ([create_instance.go:148-188][e2b-dnsallow]) | prévoir le même `/32` |
| QUIC (UDP 443) | non filtré par nom ; l'UDP hors DNS est compté ou jeté selon un mode, `off` par défaut ([firewall.go:50-52 et 766-770][e2b-udpmode]) | avec une liste blanche, jeter l'UDP hors DNS, sinon QUIC la contourne |
| Domaines **sans** deny-all | refusés par l'API : « allow out contains domains but deny out is missing 0.0.0.0/0 » ([sandbox_create.go:1224-1233][e2b-needs-denyall]) | à ne pas copier : une liste blanche doit **être** un défaut de refus, sans exiger que l'appelant l'écrive |

Proposition : **mode `off` par défaut** (doc 61), **mode `internet`** = tout ouvert sauf RFC 1918, tailnet, loopback, link-local et métadonnées, dans le netns ; la liste blanche par nom vient **après** le réseau, avec la voie A du doc 61 (DNS + ensemble nft) plutôt que le proxy SNI d'E2B (≈ 860 lignes de Go hors tests dans `tcpfirewall/`, plus `inetaf/tcpproxy` ; comptées ici par `wc` sur le commit épinglé **[mesure locale]**). Un filtre par adresse sur des CDN partagés est contournable ; un filtre par SNI l'est par tout ce qui n'envoie pas de SNI : c'est dit dans le doc 61 (§1.2).

### Entrée (ingress) : ce que coûte chaque option

Aujourd'hui rien n'ouvre de port dans la VM : le netns n'a que `lo`, et les colonnes `port` et `preview_url` existent en base ([001_initial_schema.sql:8-9][fire2-schema], et `port` et `preview_url` dans `CreateSandboxRequest`, [worker.proto:33-35][fire2-proto]) sans qu'aucun code de réseau les utilise (recherche dans `internal/` et `cmd/`) **[code]**. E2B décrit son chemin d'entrée dans le doc 20 (§5).

| Option | Code à écrire | Sécurité | Multi-machine | Limites |
|---|---|---|---|---|
| **A. vsock + agent** : le worker se connecte au socket UDS de la VM, envoie `CONNECT <port>` ; l'agent, qui écoute sur ce port vsock, ouvre `127.0.0.1:<port>` dans l'invité et copie les octets ([vsock.md:63-66][fc-vsock]) | un écouteur dans l'agent (un port vsock par service, ou un en-tête « port demandé » sur un seul port) et un proxy dans le worker ; de l'ordre de la centaine de lignes **[déduction]** | pas d'IP hôte par sandbox, pas de DNAT, pas de règle d'entrée ; marche avec `network: off` ; atteint aussi les serveurs liés à `127.0.0.1`, que le DNAT d'E2B ne voit pas (d'où son `socat`, doc 20 §5.5) | le worker reste le seul point d'entrée ; l'API le joint par le tailnet comme pour le gRPC | débit vsock inconnu **[incertain, aucune mesure trouvée]** ; les connexions ouvertes sont coupées à une reprise, les sockets en écoute restent ([snapshot-support.md:62-67][fc-snap-net]) ; E2B utilise déjà vsock pour **son** plan de contrôle, avec repli sur l'IP du slot ([ARCHITECTURE.md:883-891][e2b-arch-vsock]) |
| **B. DNAT + IP hôte par slot** (E2B) | un `/32` par slot, une route, deux règles nft de NAT dans le netns ([ns_nat.go:14-130][e2b-ns-nat]), l'allocation de ces adresses, le proxy qui vise `HostIP:port` ([proxy/proxy.go:80][e2b-proxy-hostip]) | tout processus de l'hôte joint les ports de tous les sandbox ; les règles `input` et `forward` doivent le tenir à l'écart | idem, plus un routage entre nœuds (Redis, `client-proxy`) pour E2B | un serveur lié à `127.0.0.1` n'est pas joignable |
| **C. Socket ouvert dans le netns** | le worker ouvre le socket **dans** le netns du sandbox (`LockOSThread`, `setns`, `net.Dial` vers l'IP invitée sur `tap0`), puis le rend ; un socket reste dans le netns où il est né **[déduction]**, ce qui reste à vérifier | aucune adresse ni règle d'entrée ; l'hôte ne voit aucun port | idem A | un thread épinglé le temps du `connect` ; l'invité doit écouter sur son IP, pas sur `127.0.0.1` ; **[incertain, non testé]** |

Recommandation **[déduction]** : A pour commencer (c'est aussi ce que le doc 61 retient pour le plan de contrôle). Elle ne dépend d'aucun choix de réseau, donc elle peut précéder le réseau. En multi-machine, le chemin est : client → un écouteur public du **worker** (ou de l'API qui relaie), authentifié par un jeton par sandbox, distinct du gRPC (doc 61, « Entrée » ; le jeton d'E2B est retiré de la requête avant de la passer à l'invité, [ARCHITECTURE.md:838-841][e2b-arch-proxy]) → l'option A ou C. Le coût en code de l'option B n'a de sens que si l'on veut des IP hôte distinctes pour des raisons étrangères au réseau.

### Plan de migration : configuration, allocation, idempotence

**[proposition]**, bâti sur ce que fire2 a déjà :
- **Configuration.** Des variables d'environnement validées par `Config.Validate` au démarrage du worker, comme `FIRE2_JAILER_UID_BASE` et `_UID_COUNT` ([jailer.go:27 et 69][fire2-jailer-env]) : plage des veth (défaut dans une plage privée, jamais `100.64.0.0/10`), plage invitée, résolveurs, MTU (0 = déduite de l'interface de sortie). Refuser de démarrer si une plage chevauche une route, une adresse d'interface ou le tailnet de l'hôte (même démarche que le refus d'un chevauchement avec `/etc/subuid`, [ARCHITECTURE.md:43][fire2-arch-uid]).
- **Allocation.** Le numéro de slot = `UID − FIRE2_JAILER_UID_BASE` (doc 61 N1, étape 8) : unique par VM vivante, déjà écrit dans `jail.json`, relu à chaque démarrage par `UIDPool.Scan` ([jail.go:178-248][fire2-uidpool]). Avec 4096 slots et un /31 chacun, il faut 8192 adresses : un `/19` suffit. Noms dérivés du slot et ≤ 15 caractères : `fire2-<slot>` pour le netns, `f2h<slot>` pour le veth (`f2h4095` fait 7 caractères).
- **Où vit l'état.** Le réseau d'une VM se **recalcule** : ni table PostgreSQL ni état en mémoire pour la tuyauterie. `jail.json` ([shim/jail.go:25-36][fire2-jail-struct]) gagne le chemin du netns pour que le shim ajoute `--netns` aux arguments du jailer ([jail.go:53-72][fire2-jailer-args]). Le **choix de politique** (`off`, `internet`, liste) est autre chose : une demande de l'utilisateur, donc un champ de `CreateSandboxRequest` ([worker.proto:29-38][fire2-proto]) : le message porte déjà `port` et `preview_url`, mais aucun champ de réseau, et la table `sandboxes` n'a pas de colonne pour lui. Le worker en garde une copie dans le dossier du sandbox pour réappliquer sans la base après un redémarrage **[déduction]**.
- **Rejeu des jobs.** La création est rejouée jusqu'à 5 fois ([orchestrator.go:53][fire2-river5]) : « réclamer l'ancre du même slot, tout défaire, tout refaire » (E2B, [network.go:125-135][e2b-net-stale]) ; chaque étape teste l'existence (`LinkByName`, `nft add` et non `create`).
- **Réconciliation.** L'audit tourne toutes les 30 s ([audit.go:9-10][fire2-audit]) et `Manager.Recover` adopte ou tue au démarrage : y ajouter une passe qui compare netns sous `/run/netns`, liens `f2h*` et éléments d'ensembles nft aux VM adoptées, et supprime le reste (doc 61, « Reprise après crash »).
- **Tests dans `docs/state-divergence.md`**, au même format que ses sections A à E, une nouvelle section « F. Réseau » **[proposition]** :

| # | Histoire | Attendu |
|---|---|---|
| F1 | crash du worker entre la création du netns et celle du veth | au retour, l'ancre est retrouvée et défaite ; B1 vrai |
| F2 | réponse de `CreateSandbox` perdue, le job rejoue | un seul netns, un seul TAP, une seule VM |
| F3 | VM tuée par `cgroup.kill` | plus de lien `f2h*`, plus d'ancre, plus d'élément nft |
| F4 | redémarrage du worker avec trois VM | la table nft est intacte ; les trois VM sortent encore |
| F5 | slot réutilisé juste après une suppression | la nouvelle VM n'hérite d'aucune connexion de l'ancienne (`conntrack -L`) |
| F6 | Docker démarre pendant qu'une VM tourne | l'auto-test réseau de l'audit échoue ; l'événement est visible, la VM n'est pas tuée |
| F7 | un sandbox émet des SYN à 100 000/s | les autres sandbox gardent leur sortie ; `table full` absent de `dmesg` |

  La preuve « rien ne reste » étend `assertB1` ([jailer_e2e_test.go:109-136][fire2-b1]) : netns, liens, éléments nft.

**Ordre de travail proposé pour l'étape « réseau »** (chacune finit par une preuve de la section 10)
0. Mesures M1, M3 et M5 de la section 10 (sans KVM) et auto-test d'hôte : elles décident du pool de slots et des valeurs de limite.
1. Netns créé avant le jailer et passé à `--netns` ; TAP persistant avec propriétaire uid:gid ; Firecracker démarre sans erreur ; `ip tuntap list` + `sysfs owner` ; mesure M4.
2. Veth + routage + masquerade statique : un `ping` et un `curl` sortent.
3. Configuration de l'invité (`ip=` puis agent) et DNS.
4. Pare-feu : métadonnées, RFC 1918, tailnet, entre VM, hôte lui-même ; auto-test au démarrage ; `Config.Validate` étendu.
5. MTU (mesure sur le chemin réel, y compris Tailscale), rate limiters, parades SYN et `ct count`.
6. Réconciliation : plus aucun netns, veth, TAP ou règle sans VM après crash du worker (F1 à F7).

## Incertitudes

- **Aucune mesure.** Pas de KVM, pas de root, pas de `nft`, `conntrack` ni `sysctl` sur la machine de recherche, et `unshare -Urn` échoue (« write failed /proc/self/uid_map ») **[mesure locale]**. Tout exemple de commande est non testé ; le format de `ip tuntap list` et de `ip -d link` varie selon la version d'iproute2. Le coût de création d'un netns + veth + TAP n'a **aucun chiffre sourcé** (la recherche web n'a donné que des mesures de plugins CNI, pas de ce chemin) : la décision « pool de slots ou non » reste ouverte jusqu'aux mesures M1 à M5 de la section 10.
- **Suppression de l'ancre pendant que Firecracker tourne** (mesure M4) : le jailer travaille dans son propre espace de montage, qui peut garder une copie du point de montage. Si `ip netns delete` réussit mais que le fichier reste occupé, l'ordre de nettoyage de la section 5 change. Non testé.
- **Netns porté par un thread** : la preuve est un précédent (le SDK Go, [machine.go:563-569][sdk-startvmm]) et la lecture du jailer, pas un essai dans fire2. Le chemin `--netns /proc/self/fd/N` est, lui, **exclu par le code** (le jailer ferme les descripteurs ≥ 3 avant d'ouvrir le chemin, [main.rs:259-288 et 327-329][fc-jailer-close]) ; je n'ai pas lancé le jailer pour le confirmer. Le chemin d'un **autre** processus (`/proc/<pid>/fd/N`, `/proc/<pid>/task/<tid>/ns/net`) n'est pas touché par cette fermeture : **[déduction, non testé]**.
- **Suppression automatique du veth, du TAP et des règles internes à la mort du netns** : conséquence connue du noyau, non vérifiée ici ; elle n'a de sens que si plus aucun processus ni point de montage ne tient le netns.
- **Conntrack.** Le code lu donne un compteur **par netns** et un plafond **global** en lecture seule hors du netns initial ([core.c:1655-1670][linux-ct-alloc], [standalone.c:1036-1038][linux-ct-ro]) **[code]**. Non lu : la fonction `early_drop` (quelles entrées elle sacrifie quand la table est pleine), et si `/proc/sys/net/netfilter/nf_conntrack_count` lu depuis l'hôte reflète le netns initial seul.
- **Syntaxe nft.** L'écrêtage MSS (`rt mtu`), `limit`, `ct count` et `meta nftrace` viennent de la page `man nft` locale (version du 10/11/2023), pas d'une exécution ; une version plus ancienne peut ne pas les connaître. Les règles du guide de Firecracker ([network-setup.md:86-105][fc-ns-nft]) sont la seule syntaxe qui vienne d'un guide d'amont.
- **Pare-feu de l'hôte.** Le comportement de Docker, d'ufw et de Tailscale vient de leur documentation et de leur code ([docker-pf][docker-pf], [ts-fwd][ts-fwd]) ; je n'ai pas observé une machine où ils coexistent avec fire2. Le diagnostic de l'issue [#5123][fc-i-5123] (TAP rattaché à un bridge libvirt `virbr1`, close avec « utiliser un TAP, pas un bridge ») n'est pas démontré ; le lien avec Docker est une hypothèse. La visibilité mutuelle d'iptables-legacy et de nft, `ip route get` et `log_martians` sont de la **connaissance non vérifiée ici**.
- **IPv6.** Le comportement d'`apt` et de `npm` avec un enregistrement AAAA et sans route IPv6, et celui de `localhost` quand `::1` manque, ne sont pas testés ; seul le cas Node ≥ 17 est documenté ([nodejs/node#40537][node-40537]).
- **Entrée par un socket ouvert dans le netns** (option C de la section 11) : déduction, jamais essayée ; le débit de vsock est inconnu.
- **Noyau invité de fire2** : fourni par l'utilisateur ([README.md:157][fire2-readme-env]) ; la présence de `CONFIG_IP_PNP`, `IPV6` ou `VIRTIO_VSOCKETS` n'est pas vérifiée pour lui, seulement pour la configuration CI de Firecracker.
- **Reprise des états de l'invité** (table de la section 9) : ce que fait un noyau invité précis aux caches ARP, aux routes et aux connexions après `LoadSnapshot` n'est établi que pour ce que dit la doc de Firecracker ; le reste vient du plan de test à quatre lignes.
- Les liens Linux, Tailscale et x/sys pointent le dépôt à la date du 23/12/2026 (SHA dans les URL). `tun.c` a été relu au SHA épinglé (lignes 530, 2956, 2971, 3002 confirmées) ; `net.rst` et `nf_conntrack-sysctl.rst` ont été relus sur `master` quand le SHA épinglé n'était pas récupérable. Les pages de manuel sont celles de la machine de recherche, sans lien permanent : l'URL donnée est un renvoi générique.

## Sources

Dépôts épinglés : golang/sys `v0.49.0`, Firecracker `4c43556`, firecracker-go-sdk `ef25456`, E2B infra `1753014`, fire2 `3ab2f45`, Linux `be3ef4e`, Tailscale `71dd0c8`.

Les pages de manuel (`man-*`) ont été lues en local sur la machine de recherche (nft(8) du 10/11/2023) ; l'URL est un renvoi générique, sans lien permanent. `docker-pf` a été lue le 23/12/2026.

[fc-ns-note]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L7-L10
[fc-ns-main]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L52-L116
[fc-ns-nft]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L86-L105
[fc-ns-mac]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L122-L141
[fc-ns-bridge]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L363-L399
[fc-ns-ipkarg]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L446-L465
[fc-clones-caution]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L6-L9
[fc-clones-why]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L20
[fc-clones-veth]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L76-L134
[fc-clones-arp]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L138-L148
[fc-clones-ovr]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L150-L194
[fc-snap-net]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L62-L67
[fc-perf]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-performance.md#L8-L59
[fc-doc-patch]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/api_requests/patch-network-interface.md#L35-L70
[fc-jailer-doc]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L77-L78
[fc-jailer-tun]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L243-L246
[fc-jailer-trust]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L274-L282
[fc-prod-egress]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L302-L328
[fc-mmds-on]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-user-guide.md#L9-L56
[fc-mmds-ip]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-user-guide.md#L58-L62
[fc-mmds-route]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-user-guide.md#L75-L84
[fc-mmds-v]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-user-guide.md#L86-L93
[fc-mmds-v2]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-user-guide.md#L253-L290
[fc-mmds-snap]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-user-guide.md#L292-L300
[fc-mmds-dumbo]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-design.md#L69-L91
[fc-mmds-sec]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-design.md#L159-L172
[fc-mmds-rl]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/mmds/mmds-design.md#L174-L180
[fc-vsock]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md#L63-L66
[fc-tap-name]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/tap.rs#L57-L70
[fc-tap-open]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/tap.rs#L119-L155
[fc-tap-excl]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/tap.rs#L258-L263
[fc-dev-feat]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L250-L275
[fc-dev-toctou]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L509-L531
[fc-dev-mmds]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L548-L565
[fc-dev-spoof]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L569-L576
[fc-dev-write]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L578-L591
[fc-dev-rx]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L633-L651
[fc-dev-rl]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L404-L416
[fc-dev-tx]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L747-L754
[fc-dev-offload]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/device.rs#L793-L829
[fc-net-mod]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/mod.rs#L8-L14
[fc-net-persist]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/persist.rs#L33-L89
[fc-net-persist-restore]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/persist.rs#L91-L105
[fc-mtu-test]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/test_utils.rs#L254-L258
[fc-cfg-net]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vmm_config/net.rs#L22-L39
[fc-cfg-mac]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vmm_config/net.rs#L116-L130
[fc-res-net]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/resources.rs#L248-L250
[fc-persist-ovr]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L509-L520
[fc-swagger-ovr]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/swagger/firecracker.yaml#L2104-L2112
[fc-swagger-bucket]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/swagger/firecracker.yaml#L2254-L2283
[fc-mmds-xff]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/mmds/mod.rs#L245-L256
[fc-jailer-setns]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L556-L565
[fc-jailer-run]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L660-L709
[fc-changelog-mtu]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/CHANGELOG.md#L619-L621
[fc-kcfg]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs/microvm-kernel-ci-x86_64-6.1.config#L1000
[fc-t-tap]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/host_tools/network.py#L375-L396
[fc-t-isused]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/host_tools/network.py#L494-L505
[fc-t-uid]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/framework/microvm.py#L254-L259
[fc-t-jailer]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/framework/jailer.py#L105-L106
[fc-t-resolv]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/framework/microvm_helpers.py#L147-L225
[fc-t-mq]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_net.py#L71-L100
[fc-t-offload]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_net.py#L103-L137
[fc-t-mtu]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_net.py#L140-L181
[fc-t-ipv6]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_net_config_space.py#L24
[fc-t-rename]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_snapshot_basic.py#L772-L796
[fc-i-2668]: https://github.com/firecracker-microvm/firecracker/issues/2668
[fc-i-4659]: https://github.com/firecracker-microvm/firecracker/issues/4659
[fc-i-5123]: https://github.com/firecracker-microvm/firecracker/issues/5123
[fc-disc-4720]: https://github.com/firecracker-microvm/firecracker/discussions/4720
[sdk-readme-cni]: https://github.com/firecracker-microvm/firecracker-go-sdk/blob/ef254567cf5dfd40e096e6e8a7a32c25937463e0/README.md#L58-L143
[sdk-readme-caps]: https://github.com/firecracker-microvm/firecracker-go-sdk/blob/ef254567cf5dfd40e096e6e8a7a32c25937463e0/README.md#L145-L147
[sdk-readme-dns]: https://github.com/firecracker-microvm/firecracker-go-sdk/blob/ef254567cf5dfd40e096e6e8a7a32c25937463e0/README.md#L156-L158
[sdk-netns]: https://github.com/firecracker-microvm/firecracker-go-sdk/blob/ef254567cf5dfd40e096e6e8a7a32c25937463e0/network.go#L378-L473
[sdk-ipboot]: https://github.com/firecracker-microvm/firecracker-go-sdk/blob/ef254567cf5dfd40e096e6e8a7a32c25937463e0/cni/vmconf/vmconf.go#L98-L147
[sdk-ipboot-limits]: https://github.com/firecracker-microvm/firecracker-go-sdk/blob/ef254567cf5dfd40e096e6e8a7a32c25937463e0/cni/vmconf/vmconf.go#L89-L97
[e2b-net-create]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L91-L337
[e2b-net-delete]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L71-L81
[e2b-net-ns]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L139-L147
[e2b-net-tap]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L218-L230
[e2b-net-mac]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L232-L237
[e2b-net-host]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L322-L337
[e2b-redirects]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L339-L367
[e2b-slot]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L33-L44
[e2b-defgw]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/host.go#L21
[e2b-pool]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go
[e2b-prereq]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/pool.go#L143-L152
[e2b-v2-ops]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/OPERATIONS.md
[e2b-script]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/script_builder.go#L62
[e2b-ipkarg]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L604-L606
[e2b-mmds]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/mmds.go#L5-L12
[e2b-setmmds]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L1132-L1149
[e2b-mmds-resume]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go#L2938
[e2b-mmds-route]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/host/mmds_route_linux.go#L13-L30
[e2b-resolv]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/files/resolv.conf.tpl
[e2b-prov]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/phases/base/provision.sh#L10
[e2b-fw-rules]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L745-L781
[e2b-pool-const]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L26-L33
[e2b-denied]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L22-L37
[e2e-link]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L27
[e2b-dns]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L19
[fire2-shim]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L190-L206
[fire2-jailer-args]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L53-L72
[fire2-vmconfig]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L205-L256
[fire2-arch-caps]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L29-L41
[fire2-arch-reap]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L59-L61
[fire2-lo]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L135-L150
[linux-tun-permitted]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/drivers/net/tun.c#L530-L541
[linux-tun-lookup]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/drivers/net/tun.c#L2956
[linux-tun-create]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/drivers/net/tun.c#L3002-L3003
[linux-tun-call]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/drivers/net/tun.c#L2971
[linux-tun-sysfs]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/drivers/net/tun.c#L2921-L2923
[linux-ipfwd]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/networking/ip-sysctl.rst#L10-L22
[linux-inherit]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/admin-guide/sysctl/net.rst#L403-L417
[linux-conntrack-max]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/networking/nf_conntrack-sysctl.rst#L94-L100
[linux-conntrack-buckets]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/networking/nf_conntrack-sysctl.rst#L17-L22
[ts-mtu]: https://github.com/tailscale/tailscale/blob/71dd0c84df5ff1b85cbe07bf5bdcef1a51b48238/net/tstun/mtu.go#L77-L79
[netlink-tuntap]: https://github.com/vishvananda/netlink/blob/v1.3.1/link.go#L356-L366
[netlink-tuntap-ioctl]: https://github.com/vishvananda/netlink/blob/v1.3.1/link_linux.go#L1449-L1524
[fc-jailer-close]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/main.rs#L259-L288
[fc-jailer-netns-test]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L1331-L1346
[fc-tap-err]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/tap.rs#L25-L38
[fc-cfg-err]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/vmm_config/net.rs#L75-L82
[fc-net-err]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/mod.rs#L66-L67
[fc-net-tapopen]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/net/mod.rs#L48-L49
[fc-snap-vsock]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L62-L67
[fc-prod-flood]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L282-L300
[fc-kcfg-v6]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs/microvm-kernel-ci-x86_64-6.1.config#L1046
[fc-kcfg-vnet]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs/microvm-kernel-ci-x86_64-6.1.config#L1813
[sdk-startvmm]: https://github.com/firecracker-microvm/firecracker-go-sdk/blob/ef254567cf5dfd40e096e6e8a7a32c25937463e0/machine.go#L563-L569
[e2b-net-stale]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L125-L135
[e2b-net-rm]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L380-L471
[e2b-reclaim]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/reclaim.go#L10-L43
[e2b-hf-open]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/host_firewall.go#L77-L80
[e2b-hf-fwd]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/host_firewall.go#L174-L176
[e2b-dnsallow]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/create_instance.go#L148-L188
[e2b-needs-denyall]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/sandbox_create.go#L1224-L1233
[e2b-ipv6]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/kernel_args.go#L166-L169
[e2b-nat4]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/ns_nat.go#L72
[e2b-ns-nat]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/ns_nat.go#L14-L130
[e2b-fw4]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L1006
[e2b-fw-inet]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L714-L716
[e2b-txrl]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L647
[e2b-throttle]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L2081-L2092
[e2b-udpmode]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L50-L52
[e2b-dial-name]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L79-L91
[e2b-proxy-ports]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L61-L65
[e2b-cidr-only]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L94-L97
[e2b-proxy-hostip]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L80
[e2b-arch-vsock]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/docs/ARCHITECTURE.md#L883-L891
[e2b-arch-proxy]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/docs/ARCHITECTURE.md#L838-L841
[fire2-stdin]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L181-L188
[fire2-console]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L165-L199
[fire2-unit]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L29-L34
[fire2-arch-uid]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L43
[fire2-arch-console]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L45
[fire2-arch-nodie]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L53
[fire2-arch-idem]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L61
[fire2-river5]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L53
[fire2-b1]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L109-L136
[fire2-lat]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L66
[fire2-readme-env]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L157
[fire2-ansible-kernel]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L47
[fire2-jailer-env]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L27
[fire2-jail-struct]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L25-L36
[fire2-uidpool]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L178-L248
[fire2-audit]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/audit.go#L9-L10
[fire2-schema]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/001_initial_schema.sql#L8-L9
[fire2-proto]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L29-L38
[linux-ct-alloc]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/net/netfilter/nf_conntrack_core.c#L1655-L1670
[linux-ct-ro]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/net/netfilter/nf_conntrack_standalone.c#L1036-L1038
[linux-ct-syn]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/networking/nf_conntrack-sysctl.rst#L150-L151
[linux-ct-loose]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/networking/nf_conntrack-sysctl.rst#L115-L120
[linux-rpf]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/networking/ip-sysctl.rst#L2109-L2128
[linux-disable-ipv6]: https://github.com/torvalds/linux/blob/be3ef4e8a41c3cd987d83a4e04f1c26d1aeec347/Documentation/networking/ip-sysctl.rst#L3074-L3079
[ts-clamp]: https://github.com/tailscale/tailscale/blob/71dd0c84df5ff1b85cbe07bf5bdcef1a51b48238/util/linuxfw/iptables_runner.go#L335-L346
[ts-fwd]: https://github.com/tailscale/tailscale/blob/71dd0c84df5ff1b85cbe07bf5bdcef1a51b48238/util/linuxfw/iptables_runner.go#L246-L261
[xsys-ifreq]: https://github.com/golang/sys/blob/v0.49.0/unix/ifreq_linux.go#L72-L75
[xsys-addrt]: https://github.com/golang/sys/blob/v0.49.0/unix/zerrors_linux.go#L3529
[node-40537]: https://github.com/nodejs/node/issues/40537
[vite-host]: https://vite.dev/config/server-options
[docker-pf]: https://docs.docker.com/engine/network/packet-filtering-firewalls/
[man-netns]: https://man7.org/linux/man-pages/man7/network_namespaces.7.html
[man-ipnetns]: https://man7.org/linux/man-pages/man8/ip-netns.8.html
[man-nsenter]: https://man7.org/linux/man-pages/man1/nsenter.1.html
[man-setns]: https://man7.org/linux/man-pages/man2/setns.2.html
[man-nft-hooks]: https://www.netfilter.org/projects/nftables/manpage.html
[man-nft-mss]: https://www.netfilter.org/projects/nftables/manpage.html
[man-nft-limit]: https://www.netfilter.org/projects/nftables/manpage.html
[man-nft-prio]: https://www.netfilter.org/projects/nftables/manpage.html
[man-nft-verdict]: https://www.netfilter.org/projects/nftables/manpage.html
[man-nft-ctcount]: https://www.netfilter.org/projects/nftables/manpage.html
[man-nft-trace]: https://www.netfilter.org/projects/nftables/manpage.html
[man-nft-conntrack-e]: https://www.netfilter.org/projects/nftables/manpage.html
