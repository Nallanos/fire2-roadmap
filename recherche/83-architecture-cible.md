# 83. Architecture cible de fire2 et décisions qui la fondent

Ce document décrit fire2 tel qu'il serait à la fin de la roadmap, puis justifie chaque choix par une fiche de décision courte. Il ne donne pas de code de snapshot : pour la partie snapshots, il pose des questions, l'auteur écrit les réponses.

Étiquettes : **[code]** lu dans un dépôt cloné, **[doc]** affirmé par une doc, **[mesure tierce]**, **[déduction]**, **[incertain]**. Les renvois « 20 §2 » désignent les documents numérotés de ce dossier. Les liens fire2 pointent sur le commit `3ab2f45`, ceux d'E2B sur `1753014`, ceux de Firecracker sur `4c43556`.

## En bref

- Le schéma cible tient en une phrase : **un netns nommé par VM, et dans chaque VM les mêmes constantes (IP invitée, MAC, nom du tap)**. C'est ce qui rend le réseau simple aujourd'hui et les clones de snapshots possibles demain. E2B fait pareil [20 §1], Firecracker le recommande [doc].
- L'ordre des briques vient des dépendances, pas des préférences : contrat de version et auth du plan de contrôle, puis montée de Firecracker, puis réseau (règles de refus et interface dans le même lot), puis agent v2 (exec en flux, fichiers), image outillée et recette, secrets minimaux, jalon installable, et seulement ensuite disque seul, pause, snapshots, clones. L'ordre détaillé est celui de [81](81-ordre-des-etapes.md) ; ce document en justifie les briques.
- Le plan de contrôle se ferme **avant** le premier tap : une VM NATée atteint l'IP Tailscale de l'hôte par livraison locale, donc le gRPC root du worker. Jeton **par worker**, lié à son identité, pas un secret commun. Le tunnel sortant et l'enrôlement à usage unique viennent en fin de roadmap (étape 15 de 81) et réutilisent ce jeton.
- Firecracker passe de 1.16.1 (hors support depuis le 03/12/2026, défaut vsock) à **1.19.0 (ou son premier correctif) en une seule fois**, avant le premier tap et avant tout snapshot : le format d'état change à presque chaque version (10, 11, 12, 13, et déjà 14 sur `main`), et il n'y a encore rien à migrer. Critère de repli (1.18.0) et règle de montée : D7.
- Agent : **on étend l'agent maison** (676 lignes aujourd'hui) en gardant les noms du contrat E2B, on ne porte pas `envd` (17 264 lignes, HTTP sur TCP, défauts connus).
- Entrée par port et multi-machines **sans Redis** : l'état de routage vit dans Postgres, le worker joint l'orchestrateur par une connexion qu'il ouvre lui-même. Les ports entrants sont reportés après les snapshots ; l'architecture les prévoit sans les construire.
- Snapshots : la fiche décrit les questions (où vit le fichier, quelle affinité, quelle compatibilité) sans y répondre. Postgres est gardé, SQLite n'est pas une option aujourd'hui.
- Plus d'une roadmap plausible existe (cinq ordres ont été plaidés et notés, 81) : les décisions D1 à D15 ci-dessous sont celles sur lesquelles les juges convergent. Les points où ils divergent sont listés dans « Incertitudes ».

## 1. Schémas avant et après

### 1.1 Avant (commit `3ab2f45`)

```
 client / MCP                    tailnet (Tailscale, seule sécurité)
     |                                     |
     v                                     v
 +-----------+  gRPC clair, sans auth  +----------------------------+
 | API Chi   |------------------------>| worker (root, un par hôte) |
 | + River   |  RegisterWorker ouvert  |  Manager: 1 acteur / VM    |
 | (Postgres)|<------------------------|  écoute Tailscale, sinon   |
 +-----------+   heartbeat 5 s         |  TOUTES les interfaces     |
                                       +-------------+--------------+
                                                     | runtime.Client
                                          +----------v-----------+
                                          | fire2-shim           |
                                          |  CLONE_NEWNET anonyme|  <- netns que personne
                                          |  jailer --config-file|     ne peut préparer
                                          +----------+-----------+
                                                     v
                                  +------------------------------------+
                                  | Firecracker 1.16.1 (jail, uid propre)|
                                  |  vm.json: pas de network-interfaces |
                                  |  netns: seulement `lo`              |
                                  |  disque: volume dm-thin             |
                                  |  agent PID 1, vsock 1024, Exec seul |
                                  +------------------------------------+
```

Sources : le netns anonyme [shim/server.go:198](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198), le lancement par `--config-file` [shim/jail.go:72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72), l'inscription sans secret [orchestrator/event_grpc.go:124](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124), le port vsock de l'agent [runtime/client.go:80](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L80), la taille fixe [worker/monitoring.go:69](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L69). Le reste vient de 10 §1 et 11 §1.

### 1.2 Après (fin de roadmap)

```
 client / MCP / (adaptateur E2B optionnel)
     |  HTTPS, clé d'API, TTL plafonné
     v
 +----------------------+                    +------------------------------+
 | API + River          |   session ouverte  | worker (root)                |
 | Postgres:            |<===================| (initiée par le worker, jeton|
 |  sandboxes, workers, |  jeton d'enrôle-   |  d'enrôlement puis jeton par |
 |  snapshots, routes   |  ment à usage      |  worker lié à son id)        |
 | filtre de            |  unique            |                              |
 | compatibilité        |------------------->| Manager (acteur / VM)        |
 +----------------------+  appels RPC        |  états: running, pausing,    |
                           sur cette session |  paused, resuming            |
                                             +--+---------------------------+
          host nft: refus par défaut posé       | interface vm (verbes pause/resume)
          AVANT de monter les interfaces        v
                                  +--------------------------------+
   netns "fc-<slot>" nommé,       | fire2-shim -> jailer --netns   |
   créé AVANT le jailer           |  -> Firecracker 1.19.0         |
   +------------------------+     +----------------+---------------+
   | tap0 (même nom partout)|<--- virtio-net MMIO  |
   | veth /31 vers l'hôte   |     VM: IP 169.254.0.21, passerelle .22,
   | NAT dans le netns      |         MAC fixes, MTU 1280, IPv6 coupé
   +------------------------+     disque dm-thin, agent v2 sur vsock
                                  (processus propriétaires, journal, curseur)
```

L'IP invitée `169.254.0.21` et la passerelle `.22` sont celles d'E2B ([slot.go:42](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L42), [slot.go:281](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L281)) ; E2B nomme ses netns `ns-<idx>` [20 §2.1]. Le nom `fc-<slot>` du schéma est une illustration inventée ici. Le choix des valeurs reste à l'auteur.

## 2. L'ordre qui en découle

Les cinq ordres proposés (réseau puis snapshots pur, socle d'abord, usage d'abord, snapshots d'abord, tranches fines alternées) ont été plaidés puis notés par quatre juges ; le détail et le tableau des notes sont dans [81](81-ordre-des-etapes.md). L'ordre en tranches est le meilleur compromis (7,75 sur 10), à condition de corriger : version et auth avant le premier tap, règles de refus dans le même lot que l'interface, image outillée avant les démos réseau, secrets minimaux avant le premier snapshot gardé. Le tableau ci-dessous résume l'ordre de 81 ; en cas d'écart, 81 fait foi.

| Étape (81) | Brique | Pourquoi là |
|---|---|---|
| 1 | Licence, CI avec le banc de divergence sous Docker, README honnête | Aucune dépendance ; chaque lot suivant touche la machine à états |
| 2 | Exec fiable (plafond de sortie, groupe de processus), TTL prolongeable | Défauts visibles dès le premier usage ; TTL prérequis dur de la pause |
| 3 | Plan de contrôle fermé (jeton par worker, refus d'écouter hors privé) | Avant le premier tap |
| 4 | Firecracker 1.19.0 (repli 1.18.0, critère en D7), noyau invité vérifié, image minimale | Avant le premier tap et le premier snapshot |
| 5 | Essai à la main : un snapshot avec carte réseau, hors du worker | Valide l'hypothèse la plus risquée en quelques heures |
| 6 | Réseau : netns nommé, constantes, refus par défaut, puis sortie | Avant tout snapshot gardé |
| 7 | Agent v2 : exec en flux, processus de fond, fichiers | Une connexion vsock ouverte meurt à la reprise ; transport : D15 |
| 8 | Image outillée complète, taille variable, recette | L'agent est dans le rootfs ; le snapshot d'or doit porter l'image finale |
| 9 | Secrets hors VM, minimal | Un snapshot copie toute la mémoire |
| 10 | Jalon installable (v0.1.0) | Écrit quand image, agent et réseau ont leur forme |
| 11 à 14 | Disque seul, pause/reprise, clones, orchestrateur et MCP | L'auteur code ; voir D11 |
| 15 | Enrôlement à usage unique, tunnel sortant | Consomme tout le reste sans le rouvrir |

Les heures varient selon les juges et aucune n'est mesurée : pas de KVM ici **[incertain]**. Le total de référence est celui de `ROADMAP.md` (environ 250 h prévues pour 21 étapes). Calibré sur l'historique réel de fire2 (12 §5.1), il devient **340 à 501 h pour les 21 étapes, 273 à 400 h jusqu'à la v1.0**. Les 217 h et les 270 à 330 h de 81 portent sur sa liste de 15 étapes, numérotée autrement : elles ne s'additionnent pas avec celles de `ROADMAP.md`. À 10 h par mois, la v1.0 prend 27 à 40 mois. Règle d'arrêt : si les étapes 1 à 3 de `ROADMAP.md` prennent plus de 1,5 fois le prévu (plus de 46 h pour 30 h), on s'arrête avant l'étape 4, on recalcule le reste avec le rapport réel/prévu et on retire d'abord les étapes d'après la v1.0, 18 à 21 de `ROADMAP.md`, 19 et 20 en premier (méthode : [12](12-fire2-exploitation.md) §5.1). Les points d'arrêt cohérents sont après les étapes 3, 9, 10 et 12 de la liste de 15 étapes de [81](81-ordre-des-etapes.md), numérotée autrement que `ROADMAP.md` (cumuls de 12 §5.1 : étapes 3, 9, 11, 14 et 17 de `ROADMAP.md`).

## 3. Fiches de décision

Chaque fiche : contexte, options, choix, conséquences, réversibilité, preuve.

### D1. Netns nommé par VM, constantes invitées fixes (IP, MAC, tap)

**Contexte.** Aujourd'hui le shim crée un netns anonyme et lance Firecracker avec `--config-file`. Firecracker ouvre le tap en lisant ce fichier, donc avant que personne ait pu le créer dans un netns anonyme [30 §en bref, déduction]. Un snapshot enregistre le nom du tap et la carte réseau ; la restauration rouvre le tap par ce nom [code, 31 §8]. Avec le transport MMIO de fire2, on ne peut pas ajouter de carte après la restauration [43 §3.6].

**Options.**
1. Bridge partagé : une IP par VM. Simple, mais deux clones d'un même snapshot ont la même IP : conflit.
2. Un tap routé par VM dans le netns de l'hôte : le nom du tap doit être unique, donc le clone ne retrouve pas son tap.
3. Un netns par VM avec la même IP, MAC et nom de tap partout, et du NAT dans le netns (recette de Firecracker pour les clones, [docs/snapshotting/network-for-clones.md:13-26](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L26)).

**Choix.** Option 3. Le netns est créé et nommé **avant** le jailer, passé par `--netns` ; `CLONE_NEWNET` du shim reste (le jailer quitte ce netns anonyme par `setns`, il disparaît ; garder fait échouer fermé un `--netns` oublié ; critère d'essai : [10 §5](10-fire2-worker.md)). Un `--netns /proc/self/fd/N` est exclu : le jailer ferme les fd supérieurs ou égaux à 3 avant de lire l'option [30 §en bref, code]. Le tap est persistant et appartient à l'uid **et** au gid de la VM (Firecracker sous jailer ne le crée pas). La config invitée (IP, route) est posée par l'agent ou par la ligne de commande du noyau (`ip=`, comme E2B [22 §2]) ; la MAC vient de la config Firecracker. Le MAC de la passerelle est identique dans tous les slots, sinon une VM reprise reste muette jusqu'à l'expiration de son cache ARP [20 §en bref].

**Conséquences.**
- Pour : même schéma pour VM neuve, VM reprise et clone ; l'hôte voit une IP source distincte par VM après NAT.
- Contre : un netns et un veth par VM à nettoyer après un crash. Le netns nommé sert d'ancre : le shim survit au worker (`KillMode=process`), donc au redémarrage on adopte les VM vivantes et on purge les restes des mortes [12 §7, 10 §2.5, 30 §5].
- Un serveur public ne voit que l'IP de l'hôte : la démonstration de deux clones « distincts » se fait côté hôte (conntrack, tcpdump du veth), pas depuis Internet.
- À tester sur un hôte KVM : le netns copie `ip_forward` de l'hôte à sa création ; refuser `169.254.0.0/16` jette aussi le ping de la passerelle [20].

**Réversible ?** Non une fois qu'un snapshot gardé existe : le schéma est dans l'état figé. Réversible tant qu'aucun snapshot n'a été pris.

**Preuve.** [20 §1, §8], [30 §5], [31 §8], [E2B slot.go:33-45](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L33-L45) **[code]**. Le code de `--netns` est identique en 1.16.1 et en 1.19.0 **[code]** ; son comportement avec `CLONE_NEWNET` gardé n'a pas été exercé ici **[incertain]** : d'où le placement après la montée de version (D7) et un test à la main (S1).

### D2. Pare-feu de sortie

**Contexte.** Dès qu'une VM a une carte, un paquet vers l'IP Tailscale de l'hôte est une livraison locale : la VM atteint le gRPC root du worker [61 §2.2, 32 §6]. L'inscription HTTP est publique, sans quota [61 §2.1, 63 §3.3].

**Options.**
1. Règles posées après l'ouverture d'Internet (deux livraisons). Laisse une fenêtre où la VM atteint l'hôte.
2. Autorisation par défaut avec des listes de blocage (E2B).
3. Refus par défaut vers l'hôte et le privé, posé **avant** de monter l'interface, puis ouverture vers Internet.

**Choix.** Option 3, en un seul lot avec la tuyauterie. Refus vers : l'hôte, RFC 1918, `100.64.0.0/10` (tailnet), `169.254.0.0/16` sauf la passerelle, entre VM, SMTP. IPv6 coupé dans le netns. Plafond conntrack et débit SYN **par netns** : le compte est par netns mais le plafond est global, un seul sandbox peut remplir la table de l'hôte [30 §en bref]. Le champ `network: off|internet` est à la création, défaut `off`. L'instance publique reste sans sortie. **Où vit la règle** : une table nft propre à fire2, avec deux chaînes, `input` (couvre l'hôte par toutes ses adresses, dont l'IP Tailscale : un paquet de VM vers une adresse de l'hôte est livré en local, il ne passe pas par `forward`) et `forward` (couvre le tailnet et les autres VM), crochets à la priorité -10, `policy accept`, des `drop` qui ne visent que les veth de fire2 [32 §6.5 points 1 à 4, code et mesure locale de la route, paquet réel non essayé]. Docker et ufw peuvent jeter ce que fire2 accepte ; fire2 ne peut pas lever leur `drop`.

**Conséquences.**
- Un `FORWARD DROP` de Docker ou d'ufw annule les règles `accept` de fire2 : `doctor` doit le détecter au démarrage [30 §10]. Le worker refuse aussi de démarrer si `ip_forward` vaut 0, si la route par défaut passe par `tailscale0` (exit node), ou si l'auto-test de `forward` échoue [32 §6.5 point 4, déduction].
- Les ports entrants (champs `port` et `preview_url`, à venir) devront être acceptés avant la règle `oifname veth drop` de la chaîne `forward` de [32 §6.5](32-firecracker-securite-prod.md) : la règle « vers la VM seulement si la connexion est établie » les bloquerait sinon.
- Le MMDS (`169.254.169.254`) est servi par Firecracker avant le tap : aucun pare-feu ne le voit. fire2 n'en a pas besoin (vsock) ; ne pas l'activer [20].
- Liste de domaines (niveau N2) et proxy de secrets complet (N3) : reportés. Ils ne bloquent ni l'agent ni les snapshots.

**Réversible ?** Oui, les règles sont des fichiers de configuration. Assouplir est facile ; resserrer après publication l'est moins.

**Preuve.** [61 §5 (N0 à N4)], [32 §6, §9], [E2B : tout le TCP vers un proxy, autorisation par défaut, 20 §4 et §10] à ne pas copier. **[déduction]** pour la fusion règles + interface dans un seul lot.

### D3. MTU

**Contexte.** Firecracker n'envoie à l'invité que la valeur du champ `mtu` et ne touche jamais la MTU du tap. Le tun de Tailscale vaut 1280 par défaut. Un invité à 1500 derrière un chemin à 1280 donne des connexions qui se bloquent sur les gros paquets [30 §6].

**Options.** 1500 partout ; 1280 partout ; valeur dérivée de l'hôte.

**Choix.** 1280 sur le tap et dans l'invité (via l'agent), puisque le chemin d'une partie des hôtes passe par Tailscale. C'est un choix prudent, pas optimal en débit.

**Conséquences.** Légèrement moins de débit sur un hôte hors tailnet. La MTU entre dans l'état figé du snapshot : la changer plus tard exige de refaire les snapshots d'or.

**Réversible ?** Oui avant le premier snapshot, coûteux après.

**Preuve.** [30 §6] **[code + doc]**. Pas de mesure de débit ici (pas de KVM).

### D4. DNS

**Contexte.** E2B met `8.8.8.8` dans `resolv.conf` [22 §2] ; son filtrage passe par son pare-feu et son proxy [20 §4.5]. E2B écrit `nameserver 8.8.8.8` dans l'image au provisioning [22 §2] ; une image OCI brute n'a pas ce fichier prêt [22 §12.2, déduction].

**Options.** Résolveur public ; résolveur de l'hôte ; forwarder local par netns (nécessaire pour filtrer par domaine).

**Choix.** L'agent écrit `resolv.conf` au boot et à la reprise, vers un résolveur joignable dans la passerelle du netns. Au début, un simple relais vers le résolveur de l'hôte ; le forwarder filtrant n'arrive qu'avec N2. Eviter d'écrire le DNS deux fois (d'abord public, puis forwarder) en prévoyant dès le départ l'adresse de la passerelle comme résolveur.

**Conséquences.** Un résolveur public joignable depuis l'extérieur d'un filtre par domaine annule le filtre : à interdire quand N2 existera [61 §1.2, §5 N2].

**Réversible ?** Oui (c'est un fichier écrit par l'agent).

**Preuve.** [20 §4.5], [22 §2], [61 §1.2, §5 N2] ; le choix « relais d'abord » est une **[déduction]**.

### D5. Entrée par port et routage multi-machines sans Redis

**Contexte.** E2B route `https://<port>-<id>.<domaine>` par un `client-proxy` sans état qui lit une route dans Redis, puis le proxy du nœud, puis un DNAT dans le netns [20 §en bref]. fire2 n'a aucun plan de données : tout passe par gRPC [11 §en bref]. Les agents de dev n'ont pas besoin de ports entrants pour être utiles (`curl localhost` dans la VM suffit) [60 §5].

**Options.**
1. Rien (hors roadmap).
2. Proxy d'entrée unique devant les workers, route lue dans Postgres (la table `sandboxes` donne déjà le worker).
3. Ouvrir des ports sur chaque worker.

**Choix.** Reporter. Quand il viendra : option 2, un seul écouteur, jeton obligatoire, route dans Postgres (pas de Redis), le worker joignant la VM par son IP de slot. Limite de 1023 connexions vsock de Firecracker à connaître si le trafic passe par vsock [41 §7].

**Conséquences.** Pas de SDK E2B sans domaine joker : ses variables `E2B_API_URL`/`E2B_SANDBOX_URL` sont dépréciées [25 §en bref, §5]. Un adaptateur de compatibilité reste optionnel et tardif (voir D8).

**Réversible ?** Oui : rien n'est construit.

**Preuve.** [20 §5], [24 §2], [60 §5]. Aucun worker multi-nœud d'E2B n'est « simple à installer » : le Terraform/Nomad a été retiré le 10/09/2026 [26 §1].

### D6. Authentification worker et orchestrateur, sens de la connexion

**Contexte.** Aucun jeton, aucun TLS. Le gRPC du worker crée et exécute des VM en root. Si Tailscale n'est pas trouvé, les deux gRPC écoutent sur toutes les interfaces. `RegisterWorker` n'exige aucun secret et remplace l'adresse d'un worker existant [62 §1, 11 §11 D4, 61 §2.2]. Un faux worker recevrait les commandes et les variables d'environnement des utilisateurs [11 §8, 61 §2.2].

**Options.**
1. Secret partagé unique : simple, mais n'empêche pas de prendre l'identité d'un worker existant.
2. Jeton **par worker**, lié à son `worker_id`, refus d'un `RegisterWorker` sous un id déjà inscrit avec un autre jeton ; intercepteurs gRPC dans les deux sens.
3. mTLS avec PKI dès le départ : trop lourd avant l'enrôlement.

**Choix.** Option 2 d'abord, **avant le premier tap**. Plus : refus d'écouter hors adresse privée sans option explicite, inscription HTTP fermée ou à quota, plafond de TTL, contrat de version orchestrateur/worker (workers déployés en premier ; aujourd'hui un refus « pour de bon » (`InvalidArgument`, worker plus ancien que l'orchestrateur) arrête le worker après 10 min [11 §5]). Conçu comme futur jeton d'enrôlement : le jeton à usage unique (fin de roadmap) en émet un par worker sans changer le protocole.

Sens de la connexion : fire2 appelle aujourd'hui le worker depuis l'API. Le modèle K3s/Nomad/Daytona v2, où le worker ouvre la session et où celle-ci porte aussi les appels inverses, supprime l'obligation de Tailscale et de port ouvert sur le worker [62 §1, §2.1-2.2]. **Choix : tunnel sortant en dernière étape**, pas avant : Tailscale suffit tant que l'auteur est le seul opérateur.

**Conséquences.** Tout serveur gRPC de test (dont ceux de `test/divergence`, [11 §5]) doit porter les intercepteurs, sinon les bancs cassent. Un jeton par worker doit être stocké côté orchestrateur (hash).

**Réversible ?** Oui, mais un protocole d'authentification publié en release est plus dur à changer.

**Preuve.** [code : event_grpc.go:124], [11 §11 D4], [61 §2.2], [62 §2], [32 §6.6], [24 §2 (authentification du plan de contrôle d'E2B)].

### D7. Version de Firecracker : viser 1.19.0, une seule montée, avant le réseau

**Contexte.** Épinglé en 1.16.1, hors support depuis le 03/12/2026. Comparaison faite le 23/12/2026 sur les tags `v1.16.1`, `v1.16.2`, `v1.17.0`, `v1.18.0`, `v1.19.0` et sur `main` (il n'existe ni 1.17.1, ni 1.17.2, ni 1.18.1) :

| Version | Publiée | Format d'état | Soutien (RELEASE_POLICY) | Défaut vsock #6100 |
|---|---|---|---|---|
| 1.16.1 (pin) | 02/07/2026 | 10 | fini le 03/12/2026 | présent |
| 1.16.2 | 10/09/2026 | 11 | idem (ligne 1.16) | corrigé |
| 1.17.0 | 10/09/2026 | 12 | au moins jusqu'au 10/03/2027 | corrigé |
| 1.18.0 | 09/11/2026 | 12 | au moins jusqu'au 09/05/2027 | corrigé |
| 1.19.0 | tag du 16/12, page de release du 17/12/2026 | 13 | au moins jusqu'au 16/06/2027 | corrigé |
| `main` (1.20.0-dev) | non publiée | 14 depuis le 23/12 | | corrigé |

**[code]** Le format se lit dans `SNAPSHOT_VERSION` de `persist.rs` à chaque tag ([persist.rs:145 sur main](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/persist.rs#L145)). Le défaut #6100 est corrigé **à la fois** dans la 1.16.2 et dans la 1.17.0 : les deux notes de release le listent, et le correctif range l'état de la porte RX dans l'état sauvé du vsock, d'où le passage de 10 à 11 dans un simple correctif. Les documents qui disent « corrigé en 1.17.0 » seulement sont incomplets. Date de la 1.19.0 : le tag est du 16/12 (17 h 16 UTC), la page de release GitHub du 17/12 (16 h 41 UTC), et le tableau de [RELEASE_POLICY.md:93](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/RELEASE_POLICY.md#L93) dit 16/12. Les deux dates sont justes : tag le 16, publication le 17.

**Surface de fire2 : aucune rupture de 1.16.1 à 1.19.0 [code].** Clés de `vm.json` ([runtime/client.go:206-231](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L206)) : `boot_args`, `kernel_image_path`, `drive_id`, `path_on_host`, `is_root_device`, `is_read_only`, `vcpu_count`, `mem_size_mib`, `uds_path`, `guest_cid` sont dans le swagger de chaque tag, avec le même type ; les versions ne font qu'ajouter des champs (1.17 : `discard`, `sync_snapshot_files`, `huge_pages` au chargement ; 1.19 : `drive_overrides`, `pmem_overrides`, `num_queues`, `mem_backend`). La seule requête d'API de fire2, `GET /` ([runtime/state.go:28-50](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L28)), rend le même champ `state` (« Not started », « Running », « Paused »). Options du jailer ([shim/jail.go:53-72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L53)) : `jailer/src/main.rs` ne change que d'une variante d'erreur entre 1.16.1 et 1.19.0 ; `docs/jailer.md`, d'une note sur `fsize` et d'une ligne sur un périphérique Nitro. Les CHANGELOG 1.17 à 1.19 n'ont aucune entrée « Deprecated » ; l'unique « Removed » retire des fichiers de modèles de CPU des archives. Les capacités KVM exigées au démarrage (dont `KVM_CAP_XSAVE`, `KVM_CAP_XCRS`) sont identiques ; le transport virtio reste MMIO sauf avec `--enable-pci`, donc `pci=off` ([sandboxmgr/vm.go:54](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54)) reste valable. Pour les étapes suivantes (`mtu` et `network_overrides`, présents dès la 1.16 ; `PATCH /vm`, `PUT /snapshot/create`, `PUT /snapshot/load`) il n'y a que des ajouts. Coût du bump : une version et une somme de contrôle dans Ansible, pas de code Go **[déduction]**.

**Défauts ouverts contre 1.19.0** (`gh issue`, 23/12/2026) : #6546 et #6551 (balloon), #6461 (code de sortie 0 après une erreur de vCPU). Aucun de ces trois ne touche le démarrage, l'exec par vsock, le jailer ni le tap. Il y a en revanche des défauts anciens, ouverts, qui touchent la surface des étapes suivantes, et ils sont **dans la 1.16.1 aussi** (le code incriminé est le même aux deux tags **[code]**) : donc ils ne départagent pas les versions, ils se traitent par du code côté fire2. #6265 : si un vCPU met plus de 30 s à répondre à `PATCH /vm` (pause), les réponses se décalent et plus aucune pause, reprise ni création de snapshot ne passe sur ce processus (`RECV_TIMEOUT_SEC` présent en 1.16.1 et 1.19.0) ; #6435 : un `snapshot/create` peut se bloquer (constaté en 1.13.1, SIGSYS dans le gestionnaire de signal) ; #6416 : un SIGXFSZ levé pendant l'écriture du fichier de métriques bloque le VMM dans le gestionnaire de signal (fire2 ne configure pas de fichier de métriques : atteignable seulement si l'auteur en ajoute un **[déduction]**). Conclusion : une échéance sur chaque appel d'API et un `cgroup.kill` suivi d'une recréation, jamais un nouvel essai sur le même processus ([31 §14.2]). #6464 (connexion vsock initiée par l'invité, prise en pleine poignée de main au moment d'un snapshot) est ouvert et touche aussi la 1.16.1 ; fire2 n'initie que depuis l'hôte, donc non concerné tant que l'agent ne se connecte pas à l'hôte. Depuis la 1.19.0, `main` a déjà bumpé le format à 14 (virtualisation imbriquée cachée aux invités par défaut) : la 1.20 cassera encore les snapshots.

**Options.** Rester en 1.16.1 ; 1.16.2 (corrige vsock, format 11, mais hors support) ; 1.17.0 ou 1.18.0 (supportées, format 12) ; 1.19.0.

**Choix.** **Cible : 1.19.0** (ou son premier correctif 1.19.1 s'il sort avant la montée), en un seul bump, avant le premier tap. Raisons : la ligne 1.16 n'a plus de correctifs de sécurité et le réseau expose virtio-net à du code non fiable ; le défaut vsock bloque la pause puis reprise ; il n'y a aucun snapshot à migrer, donc un seul changement de format au lieu de deux ; la 1.19 contient les correctifs de restauration dont l'étape snapshots dépend (#6254, #6562, #6563, #6256, #6477, #6501, #6302, #6200/#6598 : détail dans [31 §14.3]). 1.16.2 est exclue (hors support, format sans suite). 1.17.0 et 1.18.0 suffiraient pour le réseau mais obligeraient à remonter avant les snapshots. Somme de contrôle obligatoire, `jailer_e2e` rejoué sur un hôte KVM (contournement XSAVE à vérifier : le script `ptrace` hors dépôt de l'auteur ne sert qu'à **démarrer** sur un processeur sans XSAVE ; les étapes de snapshot demandent une machine avec XSAVE, [31 §14.4], [32 §8.1]), version enregistrée dans les métadonnées de chaque snapshot. Le noyau invité 6.18 vient avec : `VIRTIO_NET`, `IP_PNP`, `VIRTIO_VSOCKETS`, `VMGENID` sont à `y` dans sa config de CI, mais il n'est validé par l'amont qu'à partir de la 1.17.0 [22 §5.2] ; la politique de Firecracker donne 6.18 jusqu'en 2028-06-01, 6.1 est déjà hors fenêtre [22]. `RLIMIT_FSIZE` (64 Mio aujourd'hui, [shim/jail.go:35](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L35)) se règle par VM sur la RAM invitée : sinon le `ftruncate` de la mémoire donne SIGXFSZ et la VM est perdue (code 151) [31 §13.1].

**Critère pour en choisir une autre.** Le jour de la montée, prendre la dernière 1.x.0 qui remplit trois conditions : (1) elle a au moins 7 jours, ou un 1.x.1 est sorti ; (2) aucune issue ouverte **propre à cette version** (une régression absente de la version précédente ; `gh issue list -R firecracker-microvm/firecracker --state open --search "<version>"`, puis lire le code incriminé aux deux tags : les défauts anciens comme #6265 ou #6435 ne comptent pas, ils sont dans toutes les versions) ne touche le démarrage, `GET /`, `PATCH /vm`, l'exec par vsock hôte vers invité, le jailer ni le tap ; (3) le contrôle de l'auteur ci-dessous passe. Sinon, descendre d'un cran : **1.18.0** (même surface pour fire2, format 12, aucun correctif sorti en six semaines) ; les snapshots attendront alors un 1.19.x. Sur l'âge : parmi les mineures 1.3 à 1.16, dix ont reçu un correctif, trois dans la semaine (1.3, 1.10, 1.13) et sept entre 20 et 54 jours ; 1.17.0 et 1.18.0 n'en ont reçu aucun **[mesure tierce, `gh release list`]**. Une 1.x.0 d'une semaine a donc passé la première fenêtre ; ce qui la juge, ce sont les issues ouvertes, pas l'âge.

**Règle de montée.**
- **Mineure (1.x)** : regarder `gh release list -R firecracker-microvm/firecracker` une fois par mois ; monter au plus une fois par trimestre, vers la dernière mineure qui remplit le critère. Échéance dure : un mois avant la date « Min. end of support » de la mineure épinglée (1.19 : 16/06/2027, donc avant le 16/05/2027). Ne pas rester à plus de deux mineures de retard.
- **Correctif (1.x.z)** : lire les notes de release le jour de la sortie ; monter dans les deux semaines si le correctif touche la sécurité ou la surface de fire2. Un correctif **peut** changer le format (la 1.16.2 l'a fait) : traiter chaque montée, même z, comme une rupture de snapshots.
- **Noyau hôte** : en changer peut aussi invalider des snapshots (la doc ne cite qu'un cas qui marche, 5.10 vers 6.1 sur un matériel identique, sans garantie) : même traitement qu'une montée.
- **Snapshots gardés** : **périssables, pas migrables** (le format est en bitcode, il change à chaque modification d'état, et `snapshot-editor` ne convertit pas). Enregistrer avec chacun la version exacte du binaire, le majeur du format, le noyau hôte, le modèle de CPU et le drapeau `xsave` du worker (un worker sans XSAVE ne restaure rien : [31 §14.4]), et refuser tout chargement qui ne correspond pas. À la montée, deux politiques : garder l'ancien binaire à côté du nouveau tant qu'un snapshot en dépend (le jail de chaque VM enregistre déjà son `exec_file`, [shim/jail.go:26-28](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L26) **[déduction]**), ou les déclarer périmés avec une date d'expiration annoncée. Question pour l'auteur : laquelle, selon la durée de vie qu'il promet à une sandbox en pause.

**Ce que l'auteur vérifie en premier sur sa machine** (observation seulement) :
1. `grep -c -w xsave /proc/cpuinfo` et `uname -r` : l'hôte a-t-il XSAVE ? Le noyau est-il 5.10, 6.1 ou 6.18 (les noyaux hôtes de la politique) ? Sans XSAVE, le contournement de test de `docs/ARCHITECTURE.md` reste nécessaire en 1.19 (capacités exigées identiques à la 1.16.1) et la restauration d'un snapshot échoue quelle que soit la version ([31 §14.4]) : c'est le premier point à régler sur la machine, avant tout choix de version.
2. Reproduire le défaut sur le pin actuel : démarrer une VM, `PATCH /vm` avec `Paused` puis `Resumed`, puis un `exec`. S'il se bloque en 1.16.1 et passe en 1.19.0, le correctif est confirmé sur sa machine ; si rien ne se bloque en 1.16.1, le défaut n'est pas reproduit et la raison de monter reste le support.
3. Rejouer `jailer_e2e` avec le nouveau binaire, puis relever les marges mémoire du cgroup (34 Mio mesurés en 1.16.1).
4. Avant le premier snapshot : `firecracker --snapshot-version` doit afficher le format du binaire installé (13.0.0 pour la 1.19.0) et `firecracker --describe-snapshot <fichier d'état>` celui d'un fichier ([main.rs:262-264 en 1.19.0](https://github.com/firecracker-microvm/firecracker/blob/v1.19.0/src/firecracker/src/main.rs#L262)) : c'est de quoi refuser un chargement avant que Firecracker ne le refuse.

**Conséquences.** 4 à 8 h la première fois [63 §6.1]. Le format de snapshot est dit périssable dans la doc (voir D11).

**Réversible ?** Oui tant qu'aucun snapshot n'est gardé : revenir à 1.18.0 ne coûte que le pin.

**Preuve.** [22 §6.1], [31 §14.3], [63 §6.1] ; swagger, `persist.rs`, `jailer/src/main.rs`, `RELEASE_POLICY.md` et `kernel-policy.md` lus à chaque tag (`raw.githubusercontent.com/firecracker-microvm/firecracker/<tag>/…`), notes `gh release view` de v1.16.2 et v1.17.0, issues par `gh issue`, le 23/12/2026 **[code][doc]**. La 1.19 n'a pas été exercée ici : aucune VM **[incertain]**.

### D8. Agent maison étendu ou envd

**Contexte.** L'agent fire2 fait 676 lignes, un seul appel (`Exec`) en gRPC sur vsock. `envd` fait 17 264 lignes, HTTP/Connect sur TCP, avec trois défauts : sortie jetée sans abonné (pas de rejeu), mort d'un processus qui ne tue pas le groupe, API de fichiers en root sans droits [23 §en bref]. Le défaut de blocage sur un petit-enfant qui garde le tuyau ouvert existe aussi chez fire2 (4,1 s pour `sleep 4 & echo started`, **[mesure locale]** [23]).

**Options.**
1. Porter ou embarquer `envd` (compatibilité SDK, mais une charge de maintenance énorme et un protocole TCP).
2. Étendre l'agent maison : processus propriétaires (pid, étiquette, groupe), journal borné sur disque, lecture par curseur, reconnexion avec rejeu, code de sortie retenu, stdin, utilisateur non-root ; fichiers en flux de 32 Kio, écriture atomique, tar.
3. Rien.

**Choix.** Option 2, en gardant les noms du contrat E2B (Connect, pid, tag) là où c'est gratuit. Un adaptateur SDK d'E2B (6 à 9 routes) est une option **après** la v0.1, pas sur le chemin. Transport du flux : D15. L'agent vit dans le rootfs : toute correction se déploie en reconstruisant et réimportant l'image de base.

**Conséquences.** L'exec en flux n'est pas un prérequis dur de la pause (un `Exec` neuf après reprise marche sur une version corrigée), mais une connexion vsock ouverte meurt à la reprise : une commande longue doit pouvoir se rattacher [31, 23]. Il vaut mieux l'avoir avant. Les juges divergent sur ce point (voir Incertitudes).

**Réversible ?** Oui : l'adaptateur peut s'ajouter plus tard sans réécrire l'agent.

**Preuve.** [23 §11 à 13], [25 §10], [60 §5 (exec en flux)]. vibemon a passé les suites SDK d'E2B sur une réécriture [mesure tierce 25], donc la route adaptateur existe ; elle coûte un projet à part.

### D9. Image de dev et OCI

**Contexte.** Le rootfs de base proposé par le README (Ubuntu 24.04 de la CI de Firecracker) n'a ni git, ni node, ni pip, ni compilateur [60 §2.1]. E2B fabrique un ext4 depuis une image OCI par loop mount et rsync en root, puis boote une VM de provisioning [22]. Le disque d'un sandbox a la taille de l'image importée, sans redimensionnement [60].

**Options.**
1. Chaîne OCI vers ext4 complète comme E2B (templates en couches).
2. Une seule image Ubuntu 24.04 outillée (git, curl, ca-certificates, iproute2, python3, node, build-essential, ripgrep, jq, gh), disque agrandi à la construction.
3. OCI sans root (`crane export`, `tar`, `mke2fs -d`, correction des propriétaires avec `debugfs`) : mesuré ici en 6,6 s au total pour ubuntu:24.04 (3,8 + 0,5 + 0,7 + 1,6 s, [22 §12.2]), mais une image OCI n'a ni init ni outils de dev.

**Choix.** Option 2 d'abord. On publie une **recette** versionnée (noyau + rootfs, sha256), pas l'image elle-même (licences, [63]). OCI reste une option ultérieure, pas un prérequis. Le noyau est le 6.18 de Firecracker, sans compilation [22 §5]. Choix liés, à écrire avant le premier snapshot gardé : transport MMIO avec `pci=off` (resté MMIO à vie pour tout snapshot pris ainsi) ou mode PCI, et `uname -r` de l'hôte noté dans les métadonnées de chaque snapshot [22 §5.2].

**Conséquences.** Le champ `runtime` ne change rien au disque aujourd'hui ; il devra choisir l'image. L'image outillée est nécessaire pour que les démos réseau soient réelles et que le gain d'un snapshot existe (cache d'installation). Elle est placée **avant** les snapshots, car le snapshot d'or doit porter l'image finale.

**Réversible ?** Oui, mais une image change l'état disque figé dans un snapshot : un snapshot d'une ancienne image n'est pas migrable.

**Preuve.** [22 §12.2], [60 §2.1], [12 §2.1.1]. L'agent rangé dans le rootfs lie cette décision à D8.

### D10. Modèle de capacité en ressources

**Contexte.** La capacité compte des sandboxes (1 vCPU, 256 Mio maximum), pas des ressources. Le commentaire du code le dit : lever `CheckSandboxSize` « avec le modèle de capacité, pas avant » ([worker/monitoring.go:63-68](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L63-L68)). Un worker de 1 Gio sans swap hébergerait 1 ou 2 sandboxes [33 §en bref].

**Options.** Garder le slot unique ; classes de taille fixes ; vCPU et mémoire par création.

**Choix.** vCPU et RAM par création, avec une formule de capacité par ressource (CPU libre divisé par les vCPU demandés, mémoire libre moins la réserve divisée par la RAM invitée plus le surcoût de VMM) et un refus clair avec message quand le worker est trop petit. La marge du cgroup au-delà de 256 Mio doit être mesurée sur KVM avant de fixer les constantes **[incertain]**. Pas de surengagement mémoire.

**Conséquences.** Le placement garde le choix du worker (le scheduler actuel n'a aucun filtre) ; il lui faudra aussi le filtre de compatibilité de D11. Un refus rapide vaut mieux qu'une file (quand tous les workers sont pleins, le create est déjà refusé en 503 avec `Retry-After`, [11 §4]).

**Réversible ?** Oui, c'est du code de placement, hors format d'état.

**Preuve.** [code : monitoring.go:63-90], [33 §en bref], [24 §3 (placement E2B, à ne pas copier)].

### D11. Où vivent les snapshots, affinité (questions, pas solution)

L'auteur code cette partie. Cette fiche ne donne que le cadre et les questions ; les réponses sont à trouver en lisant la doc de Firecracker sur les snapshots, les documents 31 et 21, et par des essais à la main (S1).

**Contexte.** Un snapshot Firecracker, c'est un fichier d'état plus un fichier mémoire ; le disque n'en fait pas partie [31]. E2B le décline en builds avec en-têtes, stockage objet et pair-à-pair : c'est de l'échelle de cloud, à ne pas copier [21]. fire2 n'a que dm-thin et des hôtes à lui.

**Questions à trancher, avec la façon d'y répondre.**
1. **Où se trouve le fichier mémoire** pendant et après la pause ? Quelles propriétés (uid, droits `0600`, système de fichiers, liens durs) la restauration exige-t-elle, vu que le jail est reconstruit à chaque spawn ? À lire : 31 §13.2.
2. **Qui possède l'espace ?** Un fichier mémoire plein fait la taille de la RAM invitée. Quel contrôle d'espace avant d'accepter une pause, pour que le pool thin et le disque ne se remplissent pas en pleine opération (le cas du disque plein pendant une pause corrompt chez E2B [26 §en bref]) ?
3. **Affinité** : une VM en pause peut-elle reprendre sur un autre worker ? De quoi dépend la réponse : version de Firecracker, modèle de CPU, présence du drapeau `xsave` (sans lui, `KVM_SET_XCRS` échoue et aucune reprise n'est possible sur ce worker : [31 §14.4], [32 §8.3]), noyau hôte, présence du volume thin ? Quel champ en base représente « ce snapshot est sur ce worker » et que devient-il si le worker disparaît ? À lire : 31 §portabilité, 42 §5.1, [ce que font flintlock et E2B : filtre par champ, table de CPU].
4. **Cycle de vie** : TTL du snapshot, quota par compte, expiration, et ce que fait `Recover` d'une sandbox `paused` (il ne doit pas la détruire). Quelle différence entre l'état `pausing` côté fire2 et l'état PAUSED de Firecracker ?
5. **Cohérence disque/mémoire** : dans quel ordre figer les deux, et qu'est-ce qui garantit que le disque est cohérent ? Quel est le rôle du `fsync` côté hôte, de `fsfreeze` dans l'invité, du mode de cache du disque virtio-blk (fire2 ne le règle pas : aucun `cache_type` dans le code Go ; la valeur par défaut de Firecracker est à lire dans sa doc **[incertain]**) ? Quels IDs de volume sont purgés au boot (`fire2-thinpool-up` supprime les volumes d'ID supérieur ou égal à une borne) ? À lire : 43 §3.9, 31 §9.1.
6. **Secrets** : comment vérifier qu'aucun snapshot gardé ne contient un secret ? (D12)
7. **Clones** : quelle identité (horloge, entropie, boot_id, hostname) faut-il réinitialiser, et avec quel signal ? À lire : « Restoring Uniqueness » [50].

Décisions déjà prises autour de cette fiche : backend mémoire par **fichier privé (mmap), snapshots complets**, pas d'UFFD (0,6 à 4,6 µs par page touchée contre 25 à 36 µs avec un handler, mesure locale hors KVM, [43 §3.8]) ; disque seul (VM arrêtée ou gelée) comme palier avant la paire disque et mémoire ; un snapshot réussi sur une même machine avant toute idée de multi-machines.

**Réversible ?** Le format et l'emplacement : oui tant que rien n'est publié. La compatibilité Firecracker : non, elle dépend de la version (voir D7).

**Preuve.** [31], [21 §en bref], [42 §5.1], [43 §3.9], [50].

### D12. Secrets hors VM

**Contexte.** Un snapshot copie toute la mémoire : un secret dans l'environnement d'un processus s'y retrouve. microsandbox met un placeholder dans le guest et ne substitue la vraie valeur que pour une destination autorisée [40 §2.4].

**Options.** Rien ; injection à l'exec ; outil MCP `push` côté hôte ; proxy qui substitue (N3 complet).

**Choix.** Version minimale **avant le premier snapshot gardé** : jeton injecté à l'exec, jamais écrit sur disque ni dans l'environnement persistant ; push par un outil côté hôte qui lit un patch ou un bundle ; règle testable « aucun secret dans `/proc/*/environ`, aucun secret dans les fichiers d'état d'un snapshot d'or » (balayage avant promotion). Proxy et filtre par domaine : plus tard, en option.

**Conséquences.** Un balayage ne garantit pas l'absence d'un secret recopié ailleurs (cache, historique shell). Le balayage est un filet, pas une preuve.

**Réversible ?** Oui.

**Preuve.** [61 §5 N3], [40 §2.4, §5.3]. **[déduction]** pour le placement avant les snapshots.

### D13. Installation

**Contexte.** Un inconnu ne peut pas installer fire2 : noyau et rootfs sans recette, hébergés par l'auteur ; IP de production codées en dur à trois endroits ; aucun mode une machine ; 14 étapes manuelles pour plusieurs machines ; aucune licence ni CI [12 §en bref].

**Options.** Tout avant le réseau (le socle d'abord) ; rien ; en deux temps.

**Choix.** En trois temps, comme 81. Étape 1 : licence (Apache-2.0 ou MIT, les 38 modules sont compatibles [63 §4.3]), CI sans KVM (le banc de divergence sous Docker), adresses de production sorties vers un inventaire privé. Étapes 6 et 10 : `fire2 doctor` avec une ligne `FIX:` par échec (KVM, cgroup v2, dm_thin, `ip_forward`, `FORWARD DROP`), puis `install-worker.sh` avec sha256, `compose.yaml` pour le premier nœud et release v0.1.0 **avant** les snapshots, une fois l'image, l'agent et le réseau stabilisés (l'agent, la ligne de commande du noyau, le rootfs et les prérequis hôte changent avec le réseau : un installateur écrit avant serait réécrit). Étape 15 : jeton d'enrôlement à usage unique, tunnel sortant. Un juge préférait tout mettre à la fin ; 81 a retenu « avant les snapshots » pour avoir un jalon montrable, au prix de rouvrir l'étape 10 à l'étape 15.

**Conséquences.** Ne pas copier le déploiement multi-nœuds d'E2B (retiré en 09/2026). Copier son `preflight` et le téléchargement vérifié [26 §6.1, §6.3].

**Réversible ?** Oui.

**Preuve.** [12 §8], [62 §5], [26 §6], [81 §Désaccords restants].

### D14. Postgres gardé

**Contexte.** River sait travailler sur SQLite depuis la v0.23.0 mais son propre fichier le dit en test précoce. Passer à SQLite coûterait la réécriture d'environ 960 lignes de dépôts en SQL Postgres plus le type de transaction de River [62 §en bref].

**Options.** Postgres ; SQLite ; Postgres fourni par compose pour le premier nœud.

**Choix.** Postgres gardé, fourni par un `compose.yaml` pour le premier nœud. Redis est évité : l'état de routage et les snapshots tiennent dans Postgres (E2B garde l'état des sandbox en cours dans Redis, ceux en pause dans Postgres [24 §1]).

**Conséquences.** Une dépendance de plus à installer. À réévaluer seulement si l'installation sur une machine se révèle bloquante pour des tiers.

**Réversible ?** Oui, au prix d'environ 960 lignes (non refaites ici).

**Preuve.** [62 §3, §5], [24 §1] **[code, déduction]**.

### D15. Transport du flux d'exec : long-poll par curseur, SSE en option

**Contexte.** L'étape « exec en flux » (7 de [81](81-ordre-des-etapes.md)) prévoit `POST …/processes` puis `GET …/processes/{id}/logs?cursor=N`. Les clients d'agents imposent des plafonds : Claude Code passe en tâche de fond un appel MCP de plus de 2 min et enregistre dans un fichier un résultat de plus de 50 000 caractères ; Codex coupe un appel d'outil à 60 s d'après sa doc et à 300 s d'après son code ; un serveur HTTP est limité à 60 s par requête chez Claude Code [60, tableau « limites du client »]. Côté fire2, aucun délai d'écriture n'est posé (seul `ReadHeaderTimeout` de 5 s), mais `timingWriter` n'expose pas `Flush` et le CORS n'autorise que `Authorization` et `Content-Type`.

**Options.** (1) Long-poll par curseur. (2) SSE. (3) WebSocket. (4) Connect en flux serveur. (5) Garder l'exec bloquant.

**Choix.** Option 1 de bout en bout, **y compris entre l'API et le worker** (lecture unaire `(id, curseur, attente)` : pas de flux gRPC à reprendre après un redémarrage). Événements `stdout`, `stderr`, `gap`, `exit`, enveloppe `{events, cursor, state, expires_at}` ; curseur = décalage d'octets du journal tenu **sur le disque de la VM** ; plafonds `wait_ms` 25 s, `max_bytes` 1 Mio, résultat d'outil MCP 30 000 caractères, `yield_ms` 55 s au plus, journal 64 Mio par processus (formats et valeurs dans [60]). SSE : seulement si le front le demande, couche mince sur la même lecture. WebSocket : seulement pour un PTY.

**Conséquences.** Le MCP rend la main avant 55 s et se lit en deux appels (démarrer, lire) : aucun client ne coupe, quel que soit son réglage. Un client curl suffit pour le test de contrat (démarrer `sleep 2; echo ok`, couper, relire au dernier curseur, obtenir `ok` et le code 0 une fois). Le flux ne dépend ni du réseau ni des snapshots. À traiter dans la même étape : `Flush` par `http.NewResponseController`, en-têtes CORS, `Shutdown` de plus de 10 s si un flux est ouvert.

**Ce que ça garde ouvert pour E2B (étape 21, à la carte).** Un adaptateur traduit le journal en `Start` et `Connect` d'E2B (pid ↔ identifiant du client dans une table, cadre Connect écrit seulement dans l'adaptateur) : il ne demande aucun changement de l'API publique. **Ce que ça ferme** : un fire2 qui parlerait Connect nativement sans adaptateur ; le `pid` d'E2B comme identifiant public. Si l'étape 21 devient prioritaire, c'est le signal pour reprendre cette fiche.

**Réversible ?** Oui pour SSE et WebSocket (ajoutés sur le même journal). Le format du curseur et des événements est le seul point à figer tôt.

**Signal pour changer d'avis.** Un terminal PTY dans le navigateur (WebSocket pour lui seul) ; plus de ~5 lectures par seconde et par processus dans le journal « request timing » (ajouter SSE) ; un client E2B natif demandé sans adaptateur (étudier Connect).

**Preuve.** [60, limites du client et transport], [23 §2.5 et §11.5], [25 §12]. Non essayé : aucun proxy réel, aucun client réel (voir Incertitudes).

## 4. Ce que l'architecture ne fait pas

- Pas de Redis, ClickHouse, Nomad, Consul, LaunchDarkly, ni de multi-équipes [24, 26].
- Pas d'UFFD, de diffs, de déduplication, de compression : à rouvrir seulement si le benchmark montre un coût de page faults gênant [33, 43].
- Pas d'`envd`, pas de proxy TCP total, pas de pool de slots avant d'avoir mesuré [30, 20].
- Pas de ports entrants ni de liste de domaines avant la fin de la roadmap.
- Positionnement : face à E2B Embed (une machine), l'axe est multi-machines simple, agents de dev, sécurité par défaut (jailer, refus par défaut), pas la parité de fonctions [41, 26].

## Incertitudes

- Aucune mesure : pas de `/dev/kvm`. Toutes les heures sont des déductions ; le total de référence est `ROADMAP.md`, calibré par la fourchette de 12 §5.1 (l'historique ne contient pas d'heures : 51 à 156 h sur 8,5 mois selon deux hypothèses) ; les 217 h de 81 sont d'une autre numérotation.
- Les numéros de ligne cités par les plaidoiries (`server.go:198`, `monitoring.go:68`, `jail.go:72`) ont été relus ici sur le commit épinglé ; le reste vient des documents de recherche, relus partiellement (surtout leurs sections « En bref »).
- Date de Firecracker 1.19.0 : tranchée en D7 (tag du 16/12, page de release du 17/12/2026). Reste incertain : la 1.19.0 n'a pas été exercée (aucune VM), et un 1.19.1 peut sortir avant la montée.
- Le comportement de `--netns` selon la version de Firecracker et de la bibliothèque jailer n'est pas validé ; il doit l'être par S1.
- Machine de référence : « la machine de l'auteur n'a pas XSAVE, donc ne restaure pas de snapshot » est lu dans le code du noyau (5.10, 6.1, 6.12, 6.18, branche de développement) et de Firecracker (1.16.1 et `4c43556`), jamais exécuté ; le processeur sans XSAVE est affirmé par l'auteur, le script `ptrace` n'est pas lisible, le noyau hôte de sa machine est inconnu ([31 §14.4], [32 §8]).
- Désaccords des juges, à trancher par l'auteur : l'exec en flux avant ou après la pause (81 : avant, par valeur, mais il peut glisser après l'étape 12) ; un adaptateur E2B (jugé optionnel) ; le moment du S1 (avant ou après le réseau complet) ; la place de l'installation (81 : jalon avant les snapshots, enrôlement à la fin ; un juge la mettait à la fin). L'ordre retenu ici est celui qui rassemble le plus de voix, pas une vérité.
- La marge mémoire du cgroup au-dessus de 256 Mio, le coût de la MTU 1280 et le coût de l'abandon d'UFFD sur de grosses RAM sont à mesurer sur un hôte KVM.
- D15 : les limites des clients viennent de leurs docs du 23/12/2026 (Codex : doc et code divergent, le code est retenu) ; aucun client réel n'a appelé un MCP lent et aucun proxy n'a été essayé ; les plafonds (25 s, 1 Mio, 64 Mio, 30 000 caractères) sont des propositions.

## Sources

- Documents de ce dossier : 10, 11, 12 (fire2), 20 à 26 (E2B), 30 à 33 (Firecracker, performance), 40 à 43 (comparables, VMM), 50 (papiers), 60 à 63 (besoins, sécurité, installation, projet maintenu).
- fire2 `3ab2f45` : [shim/server.go:198](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198), [shim/jail.go:35](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L35), [shim/jail.go:72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72), [worker/monitoring.go:69](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L69), [orchestrator/event_grpc.go:124](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124), [runtime/client.go:80](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L80), [sandboxmgr/vm.go:18](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L18).
- E2B infra `1753014` : [network/slot.go:33-45](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L33-L45).
- Firecracker `4c43556` : [docs/snapshotting/network-for-clones.md:13-26](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L26).
- [81-ordre-des-etapes.md](81-ordre-des-etapes.md) : ordre retenu et notes des quatre juges. Les verdicts bruts fournis avec la consigne n'ont pas été revérifiés indépendamment.
