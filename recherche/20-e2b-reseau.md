# 20. E2B : le réseau d'une sandbox, de la VM à internet et retour

Date de la recherche : 23/12/2026. Étiquettes : **[code]** lu dans le code, **[doc]** affirmé par une doc, **[déduction]** ma conclusion, **[incertain]** non vérifié. Tous les liens pointent vers le commit épinglé de `e2b-dev/infra` (`17530141`), sauf mention contraire. Les chemins `net/…` et `v2/…` sont ceux de `packages/orchestrator/pkg/sandbox/network/` et de son sous-dossier `v2/`.

## En bref

- **Un slot par sandbox.** Un slot est un network namespace (netns) nommé `ns-<idx>`, une paire de veth (un /31) vers l'hôte, et un tap dedans. La VM est toujours configurée pareil : IP `169.254.0.21`, passerelle `169.254.0.22`, MAC fixes. Seul l'index change [net/slot.go:33-45](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L33-L45).
- **La même IP dans chaque VM est le choix clé.** C'est la recette de Firecracker pour cloner des snapshots : un netns par clone, et du NAT dans le netns pour que l'hôte voie une IP unique (`10.11.0.<idx>`) [docs/snapshotting/network-for-clones.md:13-26](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L26). Une VM restaurée croit toujours être `169.254.0.21`.
- **Les slots sont pré-créés** : 32 neufs d'avance, jusqu'à 100 recyclés, 3 s d'attente avant réutilisation [net/pool.go:27-33](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L27-L33). Un slot recyclé garde netns, veth, tap et NAT ; seules les règles de pare-feu sont remises à zéro.
- **Sortie** : nftables dans le netns (plages privées et métadonnées bloquées) ; les listes utilisateur ne s'y appliquent qu'hors TCP. **Tout** le TCP de chaque sandbox est redirigé, sans condition, vers un proxy en espace utilisateur dans l'orchestrateur, qui lit le SNI ou l'en-tête Host pour les listes de domaines (autorisés seulement : pas de domaines refusés). Le DNS n'est pas filtré : `resolv.conf` pointe sur `8.8.8.8`.
- **Entrée** : `https://<port>-<id>.<domaine>` arrive sur un `client-proxy` sans état, qui lit une route dans Redis, puis sur le proxy de l'orchestrateur du bon nœud, qui joint `10.11.0.<idx>:<port>` ; un DNAT dans le netns finit le travail. Une sandbox en pause est reprise automatiquement par le `client-proxy` via l'API.
- **v2** garde la même topologie mais met les règles de l'hôte dans des sets nftables (nombre de règles constant). Il est optionnel, désactivé par défaut. Les raisons du passage ne sont écrites nulle part dans le dépôt public **[incertain]**.
- **E2B joint son agent par TCP via le slot** (vsock seulement derrière deux flags, coupés par défaut) ; fire2 le joint déjà par vsock : le réseau n'est pas sur son chemin de contrôle (section 2.6).
- **Pour fire2** : copier la topologie et surtout les constantes fixes (IP, MAC, nom du tap) ; ne pas copier le pool, le proxy TCP total, Redis, ni iptables. Le netns anonyme de fire2 (`CLONE_NEWNET` sur le jailer) ne permet pas de poser un tap avant le démarrage de Firecracker : c'est le vrai point de conception (section 8).
- **Ordre réseau puis snapshots** : il tient sur ces preuves, à condition de ne faire d'abord que le réseau minimal avec les constantes fixes (section 9). **[déduction]**

## 1. Vue d'ensemble

Trois acteurs, deux flux. Tout le réseau d'une sandbox vit sur le nœud (l'« orchestrateur ») qui la porte ; seul le routage d'entrée est partagé entre nœuds.

```
              INTERNET
                 ^   |
   sortie        |   |  entrée  https://8080-<id>.<domaine>
   (NAT)         |   v
          +------+---------+      +-------------+      +---------+
          | interface par  |      | client-proxy|<---->|  Redis  |  sandbox:routing:<id>
          | défaut de l'hôte|     | (sans état) |      +---------+
          +------+---------+      +------+------+
                 |                       | http, IP du nœud :5007
  +--------------+-----------------------v----------------------------------+
  | NŒUD (orchestrateur, root)                                              |
  |  proxy orchestrateur :5007   proxy TCP de sortie :5016/17/18            |
  |  hyperloop :5010   NFS :5011   portmap :5012                            |
  |                                                                         |
  |  e2b-1 (veth) 10.12.0.2/31 <-----> eth0 10.12.0.3/31   (dans ns-1)      |
  |  e2b-2 (veth) 10.12.0.4/31 <-----> eth0 10.12.0.5/31   (dans ns-2)  ... |
  +-------------------------------------------------------------------------+
```

Les ports viennent des valeurs par défaut de la config [net/pool.go:76-95](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L76-L95) et [orch/cfg/model.go:158](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/cfg/model.go#L158). Les adresses sont calculées section 2.

## 2. Le slot : netns, veth, tap, adresses

### 2.1 Plan d'adressage **[code]**

| Quoi | Valeur | Où |
|---|---|---|
| IP « hôte » de la sandbox (vue de l'hôte, unique) | `10.11.0.<idx>/32`, plage `10.11.0.0/16` | [net/slot.go:33](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L33) et [net/slot.go:172-181](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L172-L181) |
| Paire veth | un /31 par slot dans `10.12.0.0/16` : côté hôte `idx*2`, côté netns `idx*2+1` | [net/slot.go:156-164](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L156-L164) |
| IP de la VM (fixe) | `169.254.0.21` | [net/slot.go:280-282](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L280-L282) |
| IP du tap = passerelle de la VM (fixe) | `169.254.0.22/30` | [net/slot.go:40-42](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L40-L42) |
| MAC de la VM / du tap (fixes) | `02:FC:00:00:00:05` / `02:FC:00:00:00:06` | [net/slot.go:43-44](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L43-L44) |
| Noms | netns `ns-<idx>`, tap `tap0`, côté VM `eth0`, veth hôte `e2b-<idx>` | [net/slot.go:284-286](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L284-L286), [net/slot.go:41](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L41), [net/slot.go:213-215](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L213-L215), [net/slot.go:233-235](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L233-L235) |
| Nombre de slots possibles | `(65536/2) - 2 = 32766` | [net/slot.go:791-804](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L791-L804) |
| IP « de l'orchestrateur » vue par la VM | `192.0.2.1` (plage de documentation, jamais routée) | [net/pool.go:72-74](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L72-L74) |

Piège de lecture : le commentaire de la structure dit que le vpeer reçoit la première IP du bloc [net/slot.go:66](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L66), mais le code donne l'adresse paire (`idx*2`) au veth côté hôte et l'impaire au vpeer côté netns [net/slot.go:156-164](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L156-L164). Le code fait foi. L'index 0 n'est jamais alloué [net/storage_local.go:78](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/storage_local.go#L78).

### 2.2 Le schéma d'un slot

```
 VM (Firecracker)                  ns-<idx>                              hôte
 +--------------+   tap0        +---------------------------------+
 | eth0         |<=============>| tap0 169.254.0.22/30            |
 | 169.254.0.21 |  (virtio-net) |   lo                            |
 | gw .22       |               |   nft table inet slot-firewall: |
 +--------------+               |     PREROUTE_FILTER (prio -150) |
                                |     SNAT 169.254.0.21 -> 10.11.0.<idx>  (sortie)
                                |     DNAT 10.11.0.<idx> -> 169.254.0.21  (entrée)
                                | eth0 10.12.x.(2i+1)/31 <------veth------> e2b-<idx> 10.12.x.(2i)/31
                                |  route par défaut via 10.12.x.(2i)             |
                                +---------------------------------+      route 10.11.0.<idx>/32
                                                                         via 10.12.x.(2i+1)
```

### 2.3 Pourquoi la même IP dans chaque VM

Une VM restaurée depuis un snapshot garde en mémoire son IP, sa passerelle et son cache ARP. Si chaque clone avait une IP différente, il faudrait la changer de l'intérieur après chaque restauration. E2B fait l'inverse : la VM ne change jamais, et c'est le netns qui traduit. Firecracker décrit ce schéma dans sa doc des clones : même nom de TAP dans des netns distincts, et NAT pour le problème du « same guest IP » [docs/snapshotting/network-for-clones.md:13-20](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L20). E2B l'applique tel quel, avec deux ajouts :

- le MAC du tap est fixe pour tous les slots, « pour garder valides les entrées ARP de passerelle en cache dans les VM reprises » [net/network.go:232-237](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L232-L237) ;
- l'IP hôte `10.11.0.<idx>` sert aussi à **identifier** la sandbox : le proxy TCP retrouve la sandbox par l'adresse source de la connexion [sbx/map.go:179-191](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/map.go#L179-L191), [sbx/map.go:194-203](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/map.go#L194-L203).

### 2.4 Création d'un slot, pas à pas (`CreateNetwork`, v1)

Tout se passe dans un seul appel, sur un thread OS verrouillé (`runtime.LockOSThread`), qui change de netns puis revient [net/network.go:91-123](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L91-L123).

1. Si `/var/run/netns/ns-<idx>` existe déjà, c'est une trace d'un nettoyage raté : on fait d'abord un `RemoveNetwork` complet, pas seulement la suppression du netns [net/network.go:125-138](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L125-L138).
2. Crée le netns nommé (`ip netns add` en Go) [net/network.go:141](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L141).
3. Crée la paire veth **dans** le netns, met le bout `eth0` en route avec son IP, puis envoie le bout `e2b-<idx>` dans le netns de l'hôte et lui donne son IP [net/network.go:150-216](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L150-L216).
4. Dans le netns : crée le tap (`tap0`), fixe son MAC, lui donne `169.254.0.22/30`, monte `lo`, ajoute la route par défaut via l'IP du veth hôte [net/network.go:219-272](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L219-L272).
5. Dans le netns : deux règles iptables NAT, `SNAT 169.254.0.21 -> 10.11.0.<idx>` en sortie de `eth0` et `DNAT 10.11.0.<idx> -> 169.254.0.21` en entrée [net/network.go:280-287](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L280-L287).
6. Dans le netns : la table nftables `slot-firewall` avec sa chaîne de filtre [net/network.go:302-305](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L302-L305) (section 4.3).
7. Sur l'hôte : route `10.11.0.<idx>/32 via` l'IP du vpeer [net/network.go:314-320](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L314-L320), deux règles `FORWARD ACCEPT` entre `e2b-<idx>` et l'interface par défaut [net/network.go:323-331](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L323-L331), un `MASQUERADE` pour `10.11.0.<idx>` vers cette interface [net/network.go:334-337](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L334-L337).
8. Sur l'hôte : trois `REDIRECT` pour les services de l'orchestrateur (`192.0.2.1:80` vers hyperloop, `:111` vers portmap, `:2049` vers NFS) [net/network.go:340-367](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L340-L367), puis trois autres pour le proxy TCP de sortie (section 4.4) [tcpfw/proxy.go:171-180](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L171-L180).

Compte : **11 appels au binaire `iptables`** par slot (plus un 12e si un marquage DSCP est configuré, ce qui est désactivé par défaut : `SANDBOX_EGRESS_DSCP=0` [net/pool.go:97-98](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L97-L98)), chacun pris dans le verrou xtables de l'hôte. La création et la suppression v1 ouvrent leur handle avec `iptables.New()`, sans délai [net/network.go:274](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L274) et [net/network.go:388](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L388). Le commentaire sur le blocage éternel du verrou concerne le handle partagé, avec un délai de 5 s, utilisé par v2 et le DSCP [net/slot.go:503-523](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L503-L523) : il ne dit donc rien du coût des 11 appels de v1. **[déduction]** Ces 11 appels sont le coût que v2 cherche à réduire (section 7).

La suppression fait l'inverse, dans l'ordre, et **ne supprime le netns qu'en dernier, et seulement si tout le reste a réussi** : `/var/run/netns/ns-<idx>` sert d'ancre pour retrouver un slot qui fuit [net/network.go:455-468](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L455-L468).

### 2.5 Comment la VM reçoit son IP, et comment Firecracker démarre

- L'IP est donnée **par la ligne de commande du noyau** (`ip=`), sans DHCP ni agent : `169.254.0.21::169.254.0.22:255.255.255.252:instance:eth0:off:…` [sbx/fc/process.go:604-606](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L604-L606). Le noyau configure `eth0` seul au démarrage. Dernier champ de cette chaîne : le code y met `tap0` à l'endroit où le noyau attend un serveur DNS ; effet non vérifié **[incertain]**.
- La carte réseau est ajoutée par l'API de Firecracker : `iface_id=eth0`, `host_dev_name=tap0`, MAC invité `02:FC:00:00:00:05`, limiteur de débit en émission (le nom `eth0` de `iface_id` est celui du bout veth dans le netns, `VpeerName()`, pas une garantie sur le nom vu par l'invité) [sbx/fc/process.go:647](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L647) et [sbx/fc/client.go:416-446](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/client.go#L416-L446). Le même appel active aussi le MMDS (service de métadonnées de Firecracker, version V2) sur cette interface [sbx/fc/client.go:433-441](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/client.go#L433-L441). Le document ne creuse pas le MMDS **[incertain]**.
- Firecracker est lancé **dans** le netns par un script shell : `unshare -m -- bash -c "… ip netns exec ns-<idx> firecracker --api-sock …"`. Le `unshare -m` n'est que pour les montages (le répertoire de la sandbox), pas pour le réseau [sbx/fc/process.go:343-350](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L343-L350) et [sbx/fc/script_builder.go:62](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/script_builder.go#L62).
- **Aucun jailer** : je n'ai trouvé aucune occurrence de `jailer` dans le code Go de l'orchestrateur (recherche dans `packages/orchestrator`). Firecracker tourne avec l'identité de l'orchestrateur. Conséquence : le tap est créé sans propriétaire [net/network.go:219-230](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L219-L230), ce qui ne marcherait pas pour un Firecracker sans privilèges (section 8). **[code + déduction]**

### 2.6 Comment l'orchestrateur parle à la VM : par le slot, ou par vsock

Les appels de l'orchestrateur vers l'agent `envd` de la VM (`/init`, métriques, gel et dégel) visent `http://<IP hôte du slot>:49983` [sbx/envd.go:930](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/envd.go#L930) [sbx/metrics.go:42](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/metrics.go#L42). Une option, derrière deux feature flags (`envd-vsock-device` pour attacher le périphérique, `envd-vsock-transport` pour l'utiliser), fait passer ces appels par le vsock de la VM « pour qu'ils ne dépendent pas du réseau de la sandbox » ; l'URL reste la même, seul le dial change, et un échec de dial retombe sur TCP [sbx/envd_vsock.go:30-33](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/envd_vsock.go#L30-L33). Les deux flags valent `false` par défaut (surchargeables par les variables `ENVD_VSOCK_DEVICE` et `ENVD_VSOCK_TRANSPORT`) [sh/featureflags/flags.go:370](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L370) [sh/featureflags/flags.go:376](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L376) : par défaut, E2B joint envd par TCP via le slot. Pour fire2, c'est un avantage : son agent est déjà joint par vsock (port 1024), donc le réseau n'est pas sur le chemin critique du contrôle. Un tap cassé ne coupe pas `exec`. **[déduction]**

## 3. Le pool de slots

Créer un slot coûte cher (netns, veth, tap, 11 iptables, une table nft). Le pool le fait **avant** la demande, et recycle les slots rendus.

| Constante | Valeur | Rôle |
|---|---|---|
| `NewSlotsPoolSize` | 32 | slots neufs prêts à l'avance [net/pool.go:28](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L28) |
| `ReusedSlotsPoolSize` | 100 | slots rendus gardés pour réemploi [net/pool.go:29](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L29) |
| `ReturnDelay` | 3 s | attente avant de recycler un slot rendu [net/pool.go:33](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L33) |

Les tailles se règlent par variable d'environnement et par feature flag, plafonnées à 1024, relues toutes les 30 s [net/pool_size.go:17](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool_size.go#L17) [net/pool_size.go:77](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool_size.go#L77).

```
 Populate (tâche de fond)            Get                       ReturnAsync
 +----------------+      +-----------------------+       +----------------------+
 | CreateNetwork  | ---> | 1. un slot recyclé ?  |       | attendre 3 s         |
 | x32 d'avance   |      |    sinon              |       | prévenir les proxies |
 +----------------+      | 2. un slot neuf       |       | recycle :            |
        newSlots         | puis configureSlot    |       |  - DSCP remis à zéro |
                         | (DSCP + règles        |       |  - ResetInternet     |
        reusedSlots <----+  d'Internet)          |       | tryReuse : place ?   |
        (max 100)        +-----------------------+       |  oui -> reusedSlots  |
              ^                                          |  non -> RemoveNetwork|
              +------------------------------------------+   + libère l'index   |
                                                         +----------------------+
```

- **`Get`** préfère un slot recyclé, sinon prend un neuf [net/pool.go:388-420](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L388-L420). Il applique ensuite la config d'Internet propre à la sandbox (section 4).
- **Le délai de 3 s** : le code dit qu'il laisse les requêtes en cours de l'ancienne sandbox se terminer avant que le slot soit réutilisable, et qu'il limite le va-et-vient des réutilisations [net/pool.go:30-33](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L30-L33) [net/pool.go:472-475](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L472-L475). Après le délai, les proxies sont prévenus par un `ReleaseNotify` et retirent leurs connexions par `LifecycleID` ; si une notification échoue, le slot est **gardé et jamais réutilisé** (`ErrSlotRetained`) [net/pool.go:492-515](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L492-L515) [oproxy/proxy.go:245-250](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L245-L250). Le lien avec « l'IP `10.11.0.<idx>` sert à une autre sandbox » est ma lecture **[déduction]**.
- **Recyclage** : `recycle` remet le DSCP à zéro, vide les règles utilisateur (`ResetInternet`, qui ne reconstruit la chaîne que si un locataire l'a modifiée : une chaîne « par défaut » est laissée telle quelle [net/slot.go:693-699](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L693-L699)), puis tente de ranger le slot [net/pool.go:631-652](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L631-L652). Si le pool est plein, le slot est détruit (`RemoveNetwork`) et son index libéré [net/pool.go:654-690](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L654-L690). Le netns, le veth, le tap et le NAT sont donc **gardés** d'une sandbox à l'autre.
- **Allocation d'index** : `StorageLocal.Acquire` parcourt les index à partir de 1, avec une échéance de 500 ms, saute ceux dont le netns appartient à un autre processus, puis se rabat sur les index « fuyants » [net/storage_local.go:68-132](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/storage_local.go#L68-L132).
- **Reprise après crash** : au démarrage, `ReclaimLeakedSlots` liste les `ns-<N>` de `/var/run/netns` et les supprime un par un avant de lancer le pool [net/reclaim.go:16](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/reclaim.go#L16). D'où la règle « le netns est supprimé en dernier » (2.4).

## 4. La sortie : de la VM à internet

### 4.1 Le chemin d'un paquet (v1)

```
 VM 169.254.0.21 --> tap0 --> [ns-<idx>]
   1. prerouting prio -150 : nft PREROUTE_FILTER (accepte / jette, sauf TCP -> étape 1b)
   2. postrouting          : SNAT 169.254.0.21 -> 10.11.0.<idx>   (iptables dans le ns)
   3. eth0 (veth) --> e2b-<idx> (hôte)
 [hôte]
   4. FORWARD ACCEPT e2b-<idx> -> interface par défaut
   5. POSTROUTING MASQUERADE 10.11.0.<idx> -> IP publique de l'hôte
   --> internet.  La réponse revient par conntrack, DNAT inverse dans le ns.

   1b. TCP (80, 443, autres) : PREROUTING hôte REDIRECT vers :5016 / :5017 / :5018
       -> proxy en espace utilisateur (dans l'orchestrateur) -> nouvelle connexion sortante
```

Le NAT en deux étages (dans le netns puis sur l'hôte) est volontaire : le netns rend la VM identique d'un slot à l'autre, l'hôte garde un seul MASQUERADE par slot. Les réglages d'hôte nécessaires : MSS clampé dans `mangle/FORWARD` (la NIC cloud a une MTU de 1460) et `gc_thresh1/2/3 = 8192/32768/65536` pour la table de voisins, car la valeur par défaut (1024) déborde vers 350 sandboxes [embed/compose/scripts/host-setup.sh:31-35](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/compose/scripts/host-setup.sh#L31-L35) [embed/compose/scripts/host-setup.sh:66-78](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/compose/scripts/host-setup.sh#L66-L78). La cause exacte du débordement est mon interprétation du commentaire du script **[déduction]**.

### 4.2 La table nftables d'un slot

Une table `inet slot-firewall` par netns [net/firewall.go:29](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L29), chaîne `PREROUTE_FILTER` accrochée à prerouting avec la priorité -150 [net/firewall.go:190-197](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L190-L197), quatre sets d'adresses : `filtered_always_denylist`, `filtered_always_allowlist`, `filtered_denylist`, `filtered_allowlist` [net/firewall.go:201-214](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L201-L214).

Ordre des règles (lu dans `installRules`, [net/firewall.go:750-795](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L750-L795)) :

| # | Règle | Remarque |
|---|---|---|
| 0 | règles de tête du proxy de sortie ; comptage ou rejet de l'UDP hors DNS | réglé par feature flag (off / count / drop), **`off` par défaut** [sh/featureflags/flags.go:651](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L651) |
| 1 | accepter les paquets établis ou liés | pour la réponse ; sauf l'UDP que l'invité émet sur un flux qu'il a ouvert, jugé paquet par paquet par les règles suivantes [net/firewall.go:754-755](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L754-L755) |
| 2 | accepter l'ensemble « toujours autorisé » (IP de l'orchestrateur en /32, CIDR internes exemptés) | |
| 3 | **jeter** l'ensemble « toujours refusé » (plages privées, métadonnées) | tous protocoles |
| 4-5 | listes utilisateur autoriser / refuser | **uniquement hors TCP** : le TCP passe par le proxy |
| fin | politique par défaut : accepter | |

### 4.3 Ce qui est bloqué par défaut

`DeniedSandboxCIDRs` : `10/8`, `100.64/10`, `127/8`, **`169.254/16`** (métadonnées cloud), `172.16/12`, `192.168/16`, `168.63.129.16/32` (Azure), `::1`, `fc00::/7`, `fe80::/10` [sh/sandbox-network/firewall.go:22-37](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L22-L37). Cela protège le réseau privé de l'hôte, mais aussi les autres slots (`10.11/16`, `10.12/16`). `ALLOW_SANDBOX_INTERNAL_CIDRS` lève ce blocage pour **tout** le nœud [net/pool.go:80-85](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L80-L85) ; un feature flag peut en plus ajouter des CIDR internes autorisés pour un locataire précis, au moment où le slot lui est donné [net/slot.go:330-334](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L330-L334).

### 4.4 Le proxy TCP : domaines, SNI, Host

nftables ne lit pas les noms de domaine dans une connexion TLS. E2B redirige donc tout le TCP vers un proxy Go (`inetaf/tcpproxy`) dans l'orchestrateur, avec trois ports :

| Port destination | Port du proxy | Lecture |
|---|---|---|
| 80 | 5016 | en-tête `Host` HTTP |
| 443 | 5017 | SNI de TLS |
| autres | 5018 | CIDR seulement, sans lire la connexion |

Le port « autres » existe pour ne pas bloquer les protocoles où le serveur parle d'abord (SSH) [net/pool.go:87-95](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L87-L95). Les règles de redirection sont posées par slot [tcpfw/proxy.go:155-180](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L155-L180).

Les trois `REDIRECT` sont posés à chaque création de slot, sans condition, avec `-i <veth>` : **tout** le TCP de **chaque** sandbox passe par ce proxy, même sans aucune règle utilisateur [tcpfw/proxy.go:155-180](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L155-L180). Une fabrique de sortie peut être remplacée (`defaultEgressFactory`) [orch/main.go:54-68](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/main.go#L54-L68). Chaque sandbox a aussi un plafond de connexions simultanées (feature flag `TCPFirewallMaxConnectionsPerSandbox`) [tcpfw/proxy.go:300-304](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L300-L304).

Déroulé d'une connexion [tcpfw/proxy.go:271-337](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L271-L337) :
1. le proxy retrouve la sandbox par l'IP **source** de la connexion (l'IP hôte du slot) [sbx/map.go:179-191](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/map.go#L179-L191) ;
2. il lit la destination d'origine avec `SO_ORIGINAL_DST` [tcpfw/utils.go:12-29](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/utils.go#L12-L29) ;
3. pour 80 et 443, il lit le nom (`Host` ou SNI) et décide dans cet ordre : domaine autorisé, CIDR autorisé, CIDR refusé, sinon autoriser [tcpfw/handlers.go:182-224](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L182-L224). Il n'y a **pas de liste de domaines refusés** dans ce code, malgré le commentaire de la fonction qui parle de « Deny domain » ; l'API n'accepte d'ailleurs que des IP ou CIDR dans `denyOut` [packages/api/internal/handlers/sandbox_create.go:1194-1197](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/sandbox_create.go#L1194-L1197) ;
4. si la décision vient d'un domaine autorisé (et seulement dans ce cas), il **rouvre la connexion vers le nom**, pas vers l'IP demandée par la VM (contre le DNS spoofing), et un hook de dial vérifie que l'IP obtenue n'est pas dans les CIDR toujours refusés [tcpfw/handlers.go:53-92](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L53-L92) [tcpfw/handlers.go:129-160](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L129-L160).

Limites **[déduction]** : sans SNI (ou avec ECH), un filtre par domaine ne peut pas décider ; le proxy ne voit pas le QUIC (UDP). Le flag de la règle 0 existe pour compter ou jeter l'UDP hors DNS, mais il vaut `off` par défaut : par défaut, l'UDP hors DNS sort librement (hors plages refusées). Le lien avec QUIC est ma supposition.

### 4.5 DNS

Il n'y a **aucune interception** : `/etc/resolv.conf` est écrit au build du template avec `nameserver 8.8.8.8` [orch/template/build/core/rootfs/files/resolv.conf.tpl:3](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/files/resolv.conf.tpl#L3) [orch/template/build/core/rootfs/templates.go:61](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/core/rootfs/templates.go#L61) [sh/sandbox-network/firewall.go:19](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L19), et la requête DNS sort comme n'importe quel paquet UDP. Quand l'utilisateur donne une liste de domaines autorisés, l'API exige un `denyOut` contenant `0.0.0.0/0` et ajoute les DNS en /32 aux autorisés (8.8.8.8 par défaut, ou la liste `dnsServers` donnée à la création, 10 au plus) [packages/api/internal/handlers/sandbox_create.go:63](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/sandbox_create.go#L63) [packages/api/internal/orchestrator/create_instance.go:185-187](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/create_instance.go#L185-L187). Rien de ce que j'ai lu ne réécrit le `resolv.conf` de l'invité à partir de `dnsServers` : le champ semble n'ouvrir que le pare-feu **[incertain]**. Je n'ai pas relu tout le chemin de cette validation, seulement ses points d'entrée **[incertain]**.

### 4.6 Mise à jour à chaud, pause, services de l'orchestrateur

- `UpdateInternet` remplace les règles en un seul `flush` nft atomique [net/slot.go:637](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L637). `DenyEgress` coupe tout sauf les paquets établis : utilisé pour la reprise « jetable » qui préchauffe une sandbox sans qu'elle puisse sortir [net/slot.go:671](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L671).
- Les trois `REDIRECT` vers `192.0.2.1` (hyperloop :5010, portmap :5012, NFS :5011) donnent à la VM un accès à des services de l'hôte sans route vers un réseau privé [net/network.go:340-367](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L340-L367). Le portmap (111) ne sert que de portmapper NFS pour les volumes ; fire2 n'en a pas besoin **[déduction]**.

### 4.7 Ce que ce document ne couvre pas de la sortie

Le dépôt contient au moins trois mécanismes de sortie que je n'ai pas lus en détail **[incertain]** : un proxy de sortie « BYOP » (le client donne l'adresse de son proxy ; en mode BYOP, la règle 3 ne jette plus que le non-TCP) [net/firewall.go:746-780](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L746-L780), des règles de sortie par domaine avec transformation (`rules`, limitées en nombre et en longueur) [api/handlers/sandbox_create.go:62-72](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/sandbox_create.go#L62-L72), et des modes de placement « Router » (egress-router, full-router) où le trafic d'une sandbox ne passe plus par le proxy du nœud [oproxy/proxy.go:66-72](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L66-L72). Rien de cela n'est nécessaire à une première version de fire2.

## 5. L'entrée : d'internet vers un port de la VM

### 5.1 Forme de l'URL et en-têtes

`https://<port>-<sandboxId>.<domaine>` : le port est dans le nom d'hôte, donc un seul wildcard DNS et un seul certificat. Hors de ce format, l'appelant peut passer `E2b-Sandbox-Id` et `E2b-Sandbox-Port` en en-têtes (hôtes `sandbox.<domaine>`, `localhost` ou une IP) [sh/proxy/host.go:119](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/host.go#L119) [sh/proxy/host.go:249-250](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/host.go#L249-L250). Le SDK JS fabrique l'hôte lui-même (`getHost`) [packages/js-sdk/src/connectionConfig.ts:609-615](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/connectionConfig.ts#L609-L615).

### 5.2 Le chemin

```
 client --> LB --> client-proxy :3002        (sans état, plusieurs instances)
                     | 1. lit l'hôte, extrait (id, port)
                     | 2. Redis  sandbox:routing:<id>  -> IP du nœud, ExecutionID, LifecycleID
                     |    absent ? -> gRPC ResumeSandbox sur l'API (section 5.4)
                     v   http, port 5007
              orchestrateur :5007 (proxy)
                     | 3. sandboxes.Get(id) ; refuse d'abord les routes internes d'envd (`/init`, gel et dégel de la pause, mise à jour d'envd) ; vérifie le jeton d'accès au trafic
                     |    (e2b-traffic-access-token, comparaison à temps constant,
                     |     envd 49983 exempté)
                     | 4. dial 10.11.0.<idx>:<port>
                     v
              route hôte --> veth --> ns-<idx> : DNAT 10.11.0.<idx> -> 169.254.0.21
                     v
                  VM : écoute sur 169.254.0.21:<port>
```

- L'entrée Redis est écrite par l'orchestrateur à la création, avec un TTL égal à la durée maximale d'une sandbox [orch/routing/publisher.go:149](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/routing/publisher.go#L149). Elle a la forme `sandbox:routing:<id>` [orch/routing/publisher.go:2](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/routing/publisher.go#L2), existe tant que la sandbox est dans le registre vivant (écrite au passage en « running », effacée à l'arrêt ou à la pause), et le catalogue du `client-proxy` est un client Redis [orch/routing/publisher.go:1-9](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/routing/publisher.go#L1-L9) [client-proxy/pkg/proxyserver/server.go:183](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/pkg/proxyserver/server.go#L183). C'est cette absence d'entrée qui déclenche la reprise automatique (5.4).
- **Retries** : 1 côté `client-proxy`, jusqu'à 5 côté orchestrateur avec un recul linéaire de 100, 200, 300, 400 ms [sh/proxy/pool/client.go:104-105](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/pool/client.go#L104-L105). Raison donnée par le code : laisser au forwarder de ports de la VM le temps d'ouvrir le port (5.5). **[code + déduction]**
- **Routes internes d'envd** : l'agent de la VM sert sur le même port son plan de contrôle (`/init`, gel et dégel pour la pause, mise à jour en place). L'orchestrateur les appelle directement ; le proxy d'entrée les **refuse** venant de l'extérieur, avant même de chercher la sandbox, pour qu'un client ne puisse ni bloquer ni ré-initialiser la VM [sh/proxy/ingress.go:28-55](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/ingress.go#L28-L55) [sh/proxy/envd_internal_routes.go:9-16](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/envd_internal_routes.go#L9-L16). Pour fire2, retenir : ne jamais exposer par l'URL de port ce qui sert au contrôle de l'agent. **[déduction]** pour la leçon, **[code]** pour le refus.
- **Keep-alive** coupé côté orchestrateur et pool de connexions indexé par `LifecycleID`, car les couples IP:port sont réutilisés d'une sandbox à l'autre [sh/proxy/pool/client.go:63](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/pool/client.go#L63) [oproxy/proxy.go:70-90](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L70-L90).
- **Délais d'inactivité** : 610 s côté `client-proxy`, 620 s côté orchestrateur, au-dessus des 600 s du répartiteur GCP [cp/internal/proxy/proxy.go:35](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/internal/proxy/proxy.go#L35) [oproxy/proxy.go:34](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L34).
- **WebSocket** : pas de règle par protocole, mais du code qui compte avec les connexions « upgradées » : le serveur du proxy attend à l'arrêt que les connexions détournées (`Hijack`) se terminent, car `net/http` ne le fait pas, et un `hijackedConn` cache le `CloseWrite` pour qu'une connexion upgradée se ferme des deux côtés [sh/proxy/proxy.go:126-141](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/proxy.go#L126-L141) [sh/proxy/stream_abort.go:66-90](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/stream_abort.go#L66-L90). Que le passage d'un Upgrade soit celui de `httputil.ReverseProxy` reste ma déduction **[incertain]** : je n'ai pas lu le transport en entier.

### 5.3 Pourquoi deux proxies

Le `client-proxy` ne connaît pas les slots : il ne voit que « cette sandbox est sur le nœud X ». Seul l'orchestrateur sait quel `HostIP` correspond à quelle sandbox. C'est la séparation entre routage entre nœuds (partagé, Redis) et routage local (le nœud). **[déduction]**

### 5.4 Reprise automatique d'une sandbox en pause

Si l'id n'est pas dans le catalogue et qu'un client gRPC vers l'API est configuré (sinon pas de reprise), le `client-proxy` demande à l'API de reprendre la sandbox (`ResumeSandbox`, gRPC) puis réessaie [cp/internal/proxy/proxy.go:139-157](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/internal/proxy/proxy.go#L139-L157) [client-proxy/pkg/proxyserver/server.go:188-212](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/pkg/proxyserver/server.go#L188-L212). Garde-fous : un seul appel en vol par (sandbox, port, jetons), les autres requêtes attendent derrière ; plafond de 90 s ; recul 250 ms x 1,5 plafonné à 2 s ; au plus 64 appels « détachés » [cp/internal/proxy/resume_flight.go:33-52](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/internal/proxy/resume_flight.go#L33-L52). Les `GET`/`HEAD` sur `/health` d'envd ne doivent pas réveiller une sandbox (sinon une sonde de santé la reprendrait sans cesse) [cp/internal/proxy/proxy.go:118-135](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/client-proxy/internal/proxy/proxy.go#L118-L135). Un « parking » (attendre pendant les nouvelles tentatives de reprise, budget de 15 s par défaut) existe mais est derrière un feature flag, `false` par défaut [sh/featureflags/flags.go:235-238](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L235-L238) [sh/featureflags/flags.go:1102-1107](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L1102-L1107). 

### 5.5 `localhost` dans la VM

Un serveur lancé dans la VM sur `127.0.0.1:3000` n'est pas joignable par le DNAT, qui vise `169.254.0.21`. L'agent de la VM (`envd`) scanne les sockets TCP en écoute toutes les secondes ; pour chaque port sur `127.0.0.1`, `localhost` ou `::1`, il lance `socat TCP4-LISTEN:<port>,bind=169.254.0.21,reuseaddr,fork TCP<famille>:localhost:<port>` [packages/envd/internal/port/forward.go:524-528](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/port/forward.go#L524-L528) [packages/envd/main.go:49](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/main.go#L49). Délai de détection : jusqu'à 1 s, d'où les retries de 5.2. Le réglage `exposeLocalhostPorts` vaut vrai par défaut (« `true` unless the project changed it ») et `false` exige un template construit avec envd 0.12.0 ou plus [packages/js-sdk/src/sandbox/sandboxApi.ts:385-399](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L385-L399). Côté serveur, le pouvoir de le couper à la création est derrière un feature flag, `false` par défaut : tant qu'il est coupé, une telle création est refusée [sh/featureflags/flags.go:635-646](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L635-L646). Le forwarder garde son état dans `/run/e2b/localhost-forwarding` pour survivre à un redémarrage d'envd [envd/internal/port/forward.go:100](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/port/forward.go#L100).

## 6. Réseau et snapshots : pourquoi l'IP fixe est la clé

Ce qu'on sait. **[doc]** Firecracker sauvegarde les cartes réseau avec le **nom du tap d'origine**, et les clones restaurés partagent donc la même IP invitée ; la doc propose un netns par clone, un tap de même nom dans chacun, et du NAT pour que l'hôte distingue les clones [docs/snapshotting/network-for-clones.md:13-26](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L26). Elle prévoit aussi des pertes de paquets réseau et vsock à la reprise [docs/snapshotting/snapshot-support.md:62-65](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L62-L65). **[code]** E2B suit cette recette sans écart : mêmes noms, IP et MAC dans chaque netns ; un snapshot se reprend dans n'importe quel slot. Le contournement `network_overrides` (autre nom de tap) ne sert que lorsque le template porte un nom d'interface différent du défaut `eth0` dans ses métadonnées (`NetIfaceID`, hérité d'un template parent) ; sinon la reprise adresse `eth0` sans override [sbx/fc/process.go:1826-1838](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L1829).

Ce que cela implique, sans recette (c'est la partie que l'auteur code lui-même). Questions à se poser, dans l'ordre :

1. Quel état réseau est dans le fichier d'état de la VM ? Qu'est-ce qui n'y est **pas** (règles hôte, netns, conntrack) ?
2. Que doit-il exister sur l'hôte **avant** `snapshot/load` pour que la restauration réussisse ? (un netns, un périphérique de ce nom, une propriété de ce périphérique.)
3. Si l'IP vue par l'hôte change entre deux reprises, qu'est-ce qui doit rester identique dans la VM, et qu'est-ce qui peut changer ?
4. Que contient le cache ARP de la VM, et que se passe-t-il si l'adresse MAC de la passerelle change ?
5. Que deviennent les connexions TCP ouvertes à l'instant du snapshot ? Qui, côté hôte, se souvient d'elles ? **[code]** le crochet `NetworkAssignHook` distingue la création, la reprise mémoire, le redémarrage depuis un snapshot disque seul et la reprise « jetable » ; il est **sans effet par défaut** (`NoopNetworkAssignHook`) : il est là pour une édition qui voudrait protéger le trafic d'un invité repris, le code ouvert ne s'en sert pas pour réparer des connexions [sbx/network_assign_hook.go:10-67](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network_assign_hook.go#L67). Firecracker, lui, prévient que l'état des connexions réseau n'est pas garanti après reprise (et que les connexions vsock sont fermées) [docs/snapshotting/snapshot-support.md:62-65](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L62-L65).
6. Où est stockée la config de sortie et d'entrée d'une sandbox en pause, pour la ré-appliquer à la reprise ?

Pour fire2 : le test à écrire est « snapshot dans un slot A, reprise dans un slot B, la même requête sortante réussit ».

## 7. v1 et v2

| | v1 (défaut) | v2 (optionnel) |
|---|---|---|
| Règles hôte par slot | 9 règles iptables (2 FORWARD, 1 MASQUERADE, 3 + 3 REDIRECT) et une route | 2 FORWARD iptables ; le reste = ajout d'éléments dans des sets nft [v2/network.go:287-294](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/network.go#L287-L294) |
| Nombre de règles hôte | croît avec les slots | constant [v2/host_firewall.go:25-55](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/host_firewall.go#L25-L55) |
| NAT dans le netns | iptables | nftables [v2/ns_nat.go:21](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/ns_nat.go#L21) |
| Après redémarrage de l'orchestrateur | règles recréées slot par slot | table singleton `v2-host-firewall`, qui survit ; `ReconcileSlots` [v2/host_firewall.go:326](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/host_firewall.go#L326) |
| Passage d'une version à l'autre | | `PurgeHostFirewallTable` au démarrage en v1 [orch/factories/run.go:1095](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/run.go#L1095) ; canary et retour arrière documentés [v2/OPERATIONS.md:1-83](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/OPERATIONS.md#L1-L83) |
| Activation | `NETWORK_VERSION=1` dans `compose.yaml` [embed/compose/compose.yaml:358](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/compose/compose.yaml#L358) | `NETWORK_VERSION=2` |

Pourquoi les 2 FORWARD restent en iptables : une politique `-P FORWARD DROP` d'iptables (celle de Docker) l'emporte sur un `accept` nft [v2/network.go:280](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/network.go#L280). `ValidateV2Prerequisites` vérifie donc `ip_forward=1` et la présence d'iptables [v2/pool.go:151](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/pool.go#L151) [v2/pool.go:168](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/pool.go#L168).

**Raisons de v2 : non publiées.** Le CHANGELOG de l'orchestrateur range « nftables sandbox network datapath behind NETWORK_VERSION=2 » dans la version 0.1.0 du 18/08/2026, avec le commit `9aafb50` et le numéro #1718 [packages/orchestrator/CHANGELOG.md:346-355](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/CHANGELOG.md#L346-L355). Ce commit n'est pas dans mon clone (historique limité à 300 commits), et l'API GitHub répond « No commit found » pour son hash complet : son message n'est donc pas lisible **[incertain]**. Le numéro #1718, lui, ne mène pas à la discussion de v2 : l'API GitHub le donne pour une pull request fusionnée le 13/01/2026 sur un tout autre sujet (un flag LaunchDarkly pour des métriques de templates), publiée sous le nom `e2b-dev/runtime` ; les numéros du CHANGELOG ne correspondent donc pas aux PR publiques. Seule indication : le commentaire d'en-tête du pare-feu v2 (« le nombre de règles reste constant, recherches en O(1) ») [v2/host_firewall.go:25-27](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/host_firewall.go#L25-L27). **[déduction]** Le coût de v1 est la création de slots (appels `iptables` sous un verrou global) et l'allongement des chaînes. **[incertain]** Aucune mesure n'est publiée ; je n'ai pas pu en faire (pas de /dev/kvm).

## 8. Le netns de E2B contre celui de fire2

| | E2B | fire2 |
|---|---|---|
| Création | nommé (`/var/run/netns/ns-<idx>`), créé **avant** la VM par l'orchestrateur [net/network.go:141](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/network.go#L141) | `CLONE_NEWNET` sur le fils du shim qui devient le jailer [internal/packages/shim/server.go:198](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) |
| Contenu au départ | tap, veth, NAT, pare-feu : tout est prêt | seulement `lo` ; anonyme, il meurt avec le jailer |
| Entrée de Firecracker | `ip netns exec ns-N firecracker` [sbx/fc/script_builder.go:62](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/script_builder.go#L62) | jailer sans `--netns` [internal/packages/shim/jail.go:53-72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L53-L72) |
| Isolement de Firecracker | aucun jailer, root, tap sans propriétaire | jailer obligatoire, UID par VM, sans capacités |
| Config de la VM | par l'API de Firecracker [sbx/fc/process.go:647](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L647) | par fichier `--config-file`, sans interface réseau [internal/packages/runtime/client.go:205-210](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L205-L210) |
| Adresse invitée | `ip=` dans la ligne noyau [sbx/fc/process.go:604-606](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L604-L606) | aucune : `defaultBootArgs` n'a pas de `ip=` [internal/packages/sandboxmgr/vm.go:54](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54) |
| Nettoyage | `ReclaimLeakedSlots` au démarrage | `Recover` et réconciliation toutes les 30 s (à relire pour le réseau) **[incertain]** |

Le problème de fire2 : le tap doit exister, **dans le bon netns**, **avec pour propriétaire l'UID du jailer**, avant que Firecracker le demande ; la doc de Firecracker décrit la création du tap côté hôte [docs/network-setup.md:52](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L52) ; la doc de Firecracker dit de créer le tap « owned by the user that runs Firecracker » [docs/network-setup.md:62](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L62), et le jailer change le propriétaire de `/dev/net/tun` vers l'UID donné [docs/jailer.md:150-152](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L150-L152). Que l'ouverture d'un tap exige que son propriétaire soit l'UID de Firecracker, sauf capacité réseau, est ma lecture **[déduction]** : à tester sur un hôte avec KVM. E2B n'a jamais ce problème (root, aucun propriétaire). Deux options **[déduction]** :

- **A. Netns nommé créé par le worker**, passé au jailer par `--netns` [docs/jailer.md:77](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L77) [docs/jailer.md:153](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L153). Le worker crée netns, tap (propriétaire = UID du VM), veth et NAT, comme E2B. Le shim abandonne `CLONE_NEWNET` (le jailer garde `CLONE_NEWPID`) ; `--netns` fait rejoindre le netns par le jailer avant qu'il lance Firecracker [docs/jailer.md:151-153](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L151-L153). C'est le plus proche du modèle éprouvé.
- **B. Garder `CLONE_NEWNET`** et faire entrer le worker dans `/proc/<pid>/ns/net` (`setns`) pour créer le tap. Contrainte : il faut le faire après le démarrage du jailer et avant que Firecracker ouvre le tap, donc passer de `--config-file` à une configuration par l'API (les snapshots l'exigent de toute façon : `snapshot/load` est un appel d'API). Plus de pièces mobiles, aucun nom de netns à gérer.

Recommandation : **A**. Un netns nommé se voit avec `ip netns`, se déboguer à la main, se retrouver après un crash (c'est l'ancre de `reclaim`), et il garde le même nom entre deux reprises. **[déduction]**

## 9. La version minimale pour fire2

### 9.1 Un seul hôte

À faire dans cet ordre, une preuve par étape :

1. **Constantes figées** : IP invitée `169.254.0.21/30`, passerelle `.22`, MAC fixes, tap `tap0`, nom d'interface `eth0`. Ajouter `network-interfaces` dans `VMConfig` et `ip=` dans les boot args. Preuve : une VM fait `ip addr` et voit `169.254.0.21`.
2. **Netns nommé + tap + veth /31 + routes** (option A). Preuve : `ping 169.254.0.22` depuis la VM.
3. **NAT** : SNAT/DNAT dans le netns, MASQUERADE sur l'hôte, un `FORWARD` accept dans chaque sens. Preuve : `curl https://example.com` depuis la VM.
4. **Pare-feu nftables par netns, dès le début** (une table, deux sets : refusés et autorisés), avec les plages privées et `169.254.0.0/16` refusées. Preuve : `curl http://169.254.169.254` échoue, ainsi que l'IP d'un autre slot. Ne pas passer par iptables. Attention : le crochet prerouting voit aussi les paquets destinés au tap lui-même ; avec `169.254.0.0/16` refusé, le `ping 169.254.0.22` de l'étape 2 sera jeté, et E2B n'autorise que l'IP de l'orchestrateur en /32 **[déduction, non testée]**. Garder la preuve de l'étape 2 avant cette étape, ou autoriser explicitement `169.254.0.22/32`.
5. **DNS** : un `resolv.conf` écrit au build (choisir un résolveur, ne pas copier `8.8.8.8` sans raison). Preuve : `getent hosts example.com`.
6. **Entrée sur un hôte** : un reverse proxy qui lit `<port>-<id>.<domaine>`, retrouve l'id dans la base, et joint l'IP hôte du slot. Preuve : un serveur HTTP dans la VM est joignable par l'URL, y compris en WebSocket.
7. **Forwarder de ports** : faire écouter l'agent de la VM sur `169.254.0.21` pour les ports ouverts sur `127.0.0.1`, **en Go dans l'agent**, pas avec `socat`.

Pas de pool au début : créer le slot dans le chemin de création et mesurer. Un pool ne se justifie que par une mesure du coût de création.

### 9.2 Plusieurs hôtes

L'API de fire2 connaît déjà le worker de chaque sandbox (PostgreSQL). Elle peut servir de routeur d'entrée : `<port>-<id>.<domaine>` arrive à l'API (ou à un petit proxy qui lit la même base), qui relaie vers le proxy du bon worker. **Pas de Redis ni de `client-proxy` séparé** au début. Un jeton de trafic simple (en-tête) suffit en première version ; la reprise automatique d'une sandbox en pause vient après les snapshots.

### 9.3 Ordre des pièces

1. Sortie sur un hôte (étapes 1 à 5).
2. Entrée sur un hôte (6 et 7).
3. **Snapshots** (section 6 : les constantes de l'étape 1 sont ce qui les rend possibles).
4. Routage d'entrée multi-hôtes via l'API.
5. Règles utilisateur par CIDR (les sets de l'étape 4 existent déjà).
6. Filtrage par domaine (proxy TCP) : seulement si le besoin est réel.
7. Pool, sur mesure.

**Sur l'ordre « réseau puis snapshots » de l'auteur** : il tient. Un snapshot pris sans carte réseau n'a pas de carte réseau à la reprise ; il faudrait refaire tous les snapshots. Mais seul le **réseau minimal avec constantes figées** est un prérequis ; le filtrage par domaine, le multi-hôte et le pool peuvent attendre. **[déduction]**

## 10. À ne pas copier

| E2B | Pourquoi pas pour fire2 |
|---|---|
| 11 appels `iptables` par slot (v1) | lent, verrou global ; nftables avec sets dès le départ |
| Pool 32 + 100, délai 3 s, tailles par feature flag | optimisation de grande échelle ; mesurer d'abord |
| Redis, `client-proxy`, mode Router/full | utile pour un SaaS multi-région ; l'API de fire2 sait déjà où est le sandbox |
| `socat` par port, scan toutes les secondes | un processus par port et 1 s de retard ; le faire dans l'agent Go |
| Proxy TCP sur tout le trafic sortant | coûteux ; seulement pour le filtrage par domaine |
| `8.8.8.8` codé en dur | à rendre configurable |
| Firecracker sans jailer, en root | fire2 est meilleur ici ; garder le jailer |
| Champ `tap0` dans `ip=` à la place du DNS | probable accident **[incertain]** |

## Incertitudes

- **Raisons de v2** : non publiées ; ma lecture vient d'un commentaire de code, sans mesure.
- **Champ `tap0` dans `ip=`** : je n'ai pas testé l'effet sur le noyau (pas de /dev/kvm).
- **IPv6** : la table nft ne filtre que l'IPv4 ; la ligne noyau garde `ipv6.disable=0` **[incertain]** : je n'ai pas vérifié si l'IPv6 sort réellement.
- **`ip_forward` dans un nouveau netns** : aucun code Go de l'orchestrateur ne l'active dans le netns (je n'ai trouvé que la vérification de l'hôte en v2 [v2/pool.go:151](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/v2/pool.go#L151)). Je suppose que le netns hérite de la valeur de l'hôte, ce que je crois être le comportement IPv4 par défaut du noyau (sysctl `devconf_inherit_init_net`), de mémoire et non relu : **à tester**, car sans transfert dans le netns la sortie ne marche pas.
- **Suppression des veth quand un netns anonyme meurt** (cas de fire2) : comportement connu du noyau, non vérifié ici.
- **Flag UDP hors DNS** : je ne connais pas la raison exacte de ce choix (QUIC ?) ; il vaut `off` par défaut.
- **WebSocket** : pas de règle par protocole ; du code existe pour les connexions upgradées (arrêt propre, fermeture), mais le passage de l'Upgrade lui-même est déduit du `ReverseProxy` standard.
- **BYOP, règles par domaine, modes Router** : non lus (section 4.7).
- **Contenu du commit de v2** : absent du clone et de l'API GitHub publique.
- **fire2** : je n'ai pas relu `Recover` et la réconciliation sous l'angle réseau.
- **Aucune mesure** : ni débit, ni latence de création de slot, ni coût de v1 contre v2.

## Sources

Commits épinglés : `e2b-dev/infra` `17530141`, `e2b-dev/E2B` `3740c668`, `firecracker-microvm/firecracker` `4c435562`, `Nallanos/fire2` `3ab2f456`. Les liens sont dans le texte. Fichiers principaux :

- `packages/orchestrator/pkg/sandbox/network/` : `slot.go`, `network.go`, `pool.go`, `pool_size.go`, `storage_local.go`, `reclaim.go`, `firewall.go`, `v2/`.
- `packages/orchestrator/pkg/tcpfirewall/`, `pkg/proxy/`, `pkg/routing/`, `pkg/sandbox/fc/`.
- `packages/shared/pkg/sandbox-network/`, `shared/pkg/proxy/`.
- `packages/client-proxy/internal/proxy/`.
- `packages/envd/internal/port/`.
- `embed/compose/scripts/host-setup.sh`, `embed/compose/compose.yaml`.
- Firecracker : `docs/jailer.md`, `docs/network-setup.md`, `docs/snapshotting/network-for-clones.md`, `docs/snapshotting/snapshot-support.md`.
- fire2 : `internal/packages/shim/`, `internal/packages/runtime/client.go`, `internal/packages/sandboxmgr/vm.go`.

## Ce que cela change pour fire2

- **Copier** : la topologie netns + veth /31 + tap, et surtout les **constantes invitées fixes** (IP, MAC, nom du tap), qui rendent les snapshots portables d'un slot à l'autre ; la table nft par slot avec sets ; le MASQUERADE hôte ; la règle « le netns est supprimé en dernier » pour le nettoyage.
- **Simplifier** : pas de pool au début, pas de Redis, une seule version de datapath (nftables), forwarder de ports dans l'agent Go.
- **Ne pas copier** : iptables par slot, proxy TCP total, Firecracker sans jailer, DNS codé en dur.
- **Point de conception propre à fire2** : le tap et son propriétaire (jailer UID) ; recommandation, netns nommé créé par le worker et `--netns` (option A).
- **Ordre** : réseau minimal, snapshots, puis le reste du réseau.
