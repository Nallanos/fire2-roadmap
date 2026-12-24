# 81. Faut-il faire « réseau, puis snapshots » ?

## En bref

- Réponse courte : **oui pour l'essentiel, mais pas tel quel.** Le réseau doit bien passer avant le premier snapshot que l'on garde. Mais « rien d'important entre les deux » est faux : cinq choses doivent venir avant le réseau ou entre les deux (exec fiable, authentification du plan de contrôle, montée de Firecracker, image outillée, secrets hors de la VM).
- Une seule dépendance est vraiment dure : un snapshot enregistre le nom du TAP, la MAC et la MTU, et Firecracker rouvre le TAP par ce nom à la restauration. Avec le transport MMIO de fire2, on ne peut pas ajouter une carte réseau après coup. Un snapshot pris sans carte n'aura jamais de réseau. Force de la preuve : **[code] et [doc]**, jamais testée ici (pas de `/dev/kvm`).
- Les snapshots ne dépendent **pas** du réseau pour fonctionner (pause, reprise, restauration sans carte marchent). Seul le snapshot « d'or » que l'on garde dépend du schéma réseau. Donc un premier essai à la main avec la carte réseau (S1) peut venir tôt, avant d'écrire le réseau dans le worker.
- Cinq ordres ont été plaidés, attaqués, puis notés par quatre juges. Moyennes sur 10 : tranches fines alternées 7,75 ; réseau puis snapshots 6,4 ; agent utile d'abord 6,1 ; snapshots d'abord 4,4 ; socle d'abord 4,1. Aucun ordre n'est retenu tel quel : l'ordre retenu prend le squelette des tranches fines et corrige leurs défauts avec les attaques des autres.
- Ce qui change par rapport au plan de l'auteur : on insère avant le réseau l'exec fiable, l'authentification par worker et la montée de Firecracker ; on pose les règles de refus dans le même lot que l'interface ; on place l'image outillée, l'exec en flux, les fichiers et un jalon installable entre le réseau et les snapshots ; on fait le snapshot disque seul avant la mémoire.
- Coût : le total de référence est celui de `ROADMAP.md` (21 étapes, 207 tâches essentielles de 1 à 2 h, 323 h prévues, dont 264 h jusqu'à la v1.0). Les 217 h de ce document comptent **sa propre liste de 15 étapes**, numérotée autrement : ne pas les additionner avec celles de `ROADMAP.md`. Calibré sur l'historique réel de fire2 ([12](12-fire2-exploitation.md) §5.1), le prévu de `ROADMAP.md` devient **439 à 646 h pour les 21 étapes, 292 à 429 h jusqu'à la fin des snapshots (étape 14), 355 à 522 h jusqu'à la v1.0 (étape 17)**. À 10 h par mois, la v1.0 prend 36 à 52 mois ; à 20 h, 18 à 26 mois. Règle d'arrêt : si les étapes 1 à 3 de `ROADMAP.md` prennent plus de 1,5 fois le prévu (plus de 61 h pour 41 h), on s'arrête avant l'étape 4, on recalcule le reste avec le rapport réel/prévu et on retire d'abord les étapes d'après la v1.0, 18 à 21 de `ROADMAP.md`, 19 et 20 en premier (méthode : [12](12-fire2-exploitation.md) §5.1). Le plan est donc coupé par des **points d'arrêt** après les étapes 3, 9, 10 et 12 **de la liste de 15 étapes de ce document** (pas de `ROADMAP.md`, où les cumuls de 12 §5.1 sont donnés aux étapes 3, 9, 11, 14 et 17), chacun laissant un dépôt cohérent et montrable.
- Toutes les durées sont des **[déduction]** : aucune VM n'a tourné pour la recherche.

## Le débat en deux paragraphes

Cinq ordres ont été défendus : (1) réseau puis snapshots sans rien intercaler, (2) socle d'abord (licence, CI, version, exec, authentification, installation), (3) sandbox utile à un agent d'abord, snapshots très loin, (4) snapshots d'abord, réseau après, (5) tranches fines qui alternent. Chacun a été attaqué par un contradicteur qui a relu le code, puis noté par quatre juges.

| Ordre | Juge A | Juge B | Juge C | Juge D | Moyenne | Ce qui en reste |
|---|---|---|---|---|---|---|
| 1. Réseau puis snapshots | 7,5 | 6 | 5,5 | 6,5 | 6,4 | La dépendance dure et le schéma à IP constante |
| 2. Socle d'abord | 4 | 3 | 4 | 5,5 | 4,1 | Licence, CI, exec, jeton ; le reste est refait plus tard |
| 3. Agent utile d'abord | 5,5 | 4,5 | 8 | 6,5 | 6,1 | Image outillée, flux, fichiers avant les snapshots |
| 4. Snapshots d'abord | 4,5 | 5,5 | 3,5 | 4 | 4,4 | Un essai à la main tôt (S1), rien d'autre |
| 5. Tranches alternées | 8 | 8 | 7,5 | 7,5 | 7,75 | Le squelette de l'ordre retenu |

Les quatre juges ont rendu des ordres recommandés différents dans le détail, mais d'accord sur la structure : sécurité et exec avant le réseau, montée de Firecracker avant le premier TAP, réseau avec règles de refus dans le même lot, image outillée et agent avant les snapshots, disque avant mémoire, orchestrateur en dernier, installation complète et tunnel après.

## L'ordre retenu

Les heures sont des **[déduction]**. Elles intègrent les corrections des attaques (CLI absent, rootfs à reconstruire, noyau à vérifier, nettoyage avec `KillMode=process`). Les démos se font par `curl` et par les outils MCP : il n'y a pas de CLI `fire2` (`cmd/` contient seulement agent, api, devtoken, fire2-shim, firecracker-smoke, keepalive, mcp, worker, vérifié). Un petit client est prévu à l'étape 7.

| # | Étape | Contenu | Démo | Heures |
|---|---|---|---|---|
| 1 | Vitrine et filet | Licence Apache-2.0 ou MIT, README honnête (état, prérequis réels, critère de fin), adresses de production sorties du dépôt vers un inventaire privé, CI `go build/vet/test` plus un job `-tags integration` (banc de divergence sous Docker, sans KVM), sonde KVM informative non bloquante | Une PR cassée passe rouge puis vert ; les 21 scénarios apparaissent dans le journal | 8 |
| 2 | Exec fiable et TTL prolongeable | Plafond de sortie côté worker avec troncature annoncée (déjà calé pour l'outil MCP sur 30 000 caractères : Claude Code écrit dans un fichier au-delà de 50 000, [60](60-besoins-agents-dev.md) limites du client), `WaitDelay` et arrêt du groupe de processus côté agent, erreur propre au lieu du HTTP 500, `expires_at` et `POST /{id}/timeout`. Le correctif d'agent vit dans le rootfs : reconstruire l'image de base pour le déployer | Sortie de 6 Mio rendue tronquée et annoncée ; `sh -c 'sleep 60 & echo hi'` rend la main ; la prolongation empêche le réapeur de tuer | 10 |
| 3 | Plan de contrôle fermé | Jeton **par worker** (il reste nécessaire même avec le pare-feu de l'étape 6, qui n'est qu'une seconde barrière) lié à son `worker_id` (refus d'un `RegisterWorker` sous un id existant), intercepteurs gRPC dans les deux sens (y compris les serveurs des bancs de test), refus d'écouter hors adresse privée sans option explicite, inscription fermée ou à quota, plus de mot de passe par défaut pour `devtoken` (D8 de [11](11-fire2-orchestrateur.md) §11), étiquettes Tailscale par rôle et port du worker fixé (G5b de [32](32-firecracker-securite-prod.md) §9), plafond de TTL, contrat de version orchestrateur/worker (workers d'abord) | `grpcurl` sans jeton ou avec le jeton d'un autre : refusé ; signup anonyme : 403 ; `devtoken` refuse sans `-password` | 16 |
| 4 | Firecracker 1.19, noyau, image minimale | Passer à 1.19.0 d'un coup (repli 1.18.0 ; critère, règle de montée et contrôles de l'auteur : D7 de [83](83-architecture-cible.md)), `jailer_e2e` sur un hôte KVM (vérifier le contournement XSAVE : le script `ptrace` hors dépôt de l'auteur permet seulement de **démarrer** sans XSAVE ; noter dès cette étape la machine pour les étapes de snapshot, avec le drapeau `xsave` : [31](31-firecracker-snapshots.md) §14.4, exigences en [32](32-firecracker-securite-prod.md) §8.1), vérifier `CONFIG_VIRTIO_NET` et `IP_PNP` du noyau (tous deux `y` dans la config de CI 6.18.65, [22](22-e2b-templates-rootfs.md) §5.2 ; reste à booter le noyau sur un hôte KVM), trancher et écrire MMIO avec `pci=off` ou mode PCI (un snapshot pris en MMIO reste MMIO : le choix précède le premier snapshot gardé, [22](22-e2b-templates-rootfs.md) §5.2), `RLIMIT_FSIZE` calé sur la RAM invitée (option A de [31](31-firecracker-snapshots.md) §13.1, un choix de l'auteur ; il ne sert qu'à la création d'un snapshot et peut glisser à l'étape 12), image avec iproute2, curl, ca-certificates, git. Reste de la porte de [32](32-firecracker-securite-prod.md) §9, exigée avant le premier TAP : sha256 du noyau et du rootfs obligatoires dans Ansible (G2), contrôles d'hôte (G3 : swap, KSM, `nested`, vulnérabilités CPU) et politique de noyau hôte (G7). Mesure de base du démarrage à froid (15 essais, p50/p95) | `firecracker --version` lu **sur l'hôte** ; `jailer_e2e` vert daté ; un `ansible-playbook` sans somme de contrôle échoue ; un processus Firecracker qui écrit un fichier de la taille de la RAM invitée ne reçoit plus SIGXFSZ | 16 |
| 5 | Essai à la main : TAP et snapshot avec carte | Hors du worker, en shell : netns nommé, TAP persistant du bon uid, Firecracker sans `--config-file`, premiers essais de pause, de snapshot et de reprise (modèle S1 de [72](72-jeu-apprendre.md) §4), **sur une machine avec XSAVE** : sur la machine de l'auteur (sans XSAVE) le snapshot se prend mais la reprise échoue (`KVM_SET_XCRS` rend `-EINVAL`, [31](31-firecracker-snapshots.md) §14.4) ; vérifier d'abord `grep -c -w xsave /proc/cpuinfo` et dire la prédiction avant l'essai. Vérifier aussi que `--netns` marche avec le `CLONE_NEWNET` du shim gardé : verdict tranché sur le code, quatre observations à relever (voir plus bas, et [10](10-fire2-worker.md) §5). Ajouter, sans KVM, la version « netns jetable, veth, écouteur sur l'adresse Tailscale » de [32](32-firecracker-securite-prod.md) §6.5 : elle vérifie par une vraie connexion que la VM atteint l'hôte sans la table de refus, et plus avec. Prédictions écrites avant les mesures. Une page d'invariants réseau (IP, MAC et nom de TAP constants, un netns par VM). **L'auteur l'écrit lui-même** | Un compteur continue après restauration ; le ping de la passerelle marche encore ; changer la MAC fait perdre des paquets | 5 |
| 6 | Réseau sûr dès le premier paquet | Netns nommé créé avant le jailer et passé par `--netns` (le `CLONE_NEWNET` du shim reste comme garde-fou), TAP persistant, veth /31, mêmes IP/MAC/nom de TAP partout, configuration invitée par l'agent. **Règles nft de refus posées avant la montée de l'interface** (hôte, 100.64.0.0/10, RFC 1918, 169.254/16, entre VM, SMTP, IPv6 coupé), puis NAT, DNS, MTU 1280, plafond conntrack, champ `network: off\|internet` (défaut `off`). `fire2 doctor` (refus de démarrer si `ip_forward` vaut 0, si la route par défaut passe par `tailscale0`, ou si l'auto-test de `forward` échoue sous Docker ou ufw). La règle de refus vit dans une table nft de fire2 (`input` et `forward`, priorité -10, `policy accept`, `drop` limités aux veth) : [32](32-firecracker-securite-prod.md) §6.5. Ne pas retirer `CLONE_NEWNET` du shim ; ajouter `--netns` à `jailerArgs` et le nom du netns à `jail.json`. Nettoyage et adoption après crash | Depuis la VM : la table de onze sondes de 32 §6.5 (dont la sonde 11, contrôle négatif, rejouée après un restart de `tailscaled`) ; HTTPS public réussit ; IP Tailscale de l'hôte, 169.254.169.254, autre VM, port 25 échouent. Deux VM même IP invitée ; l'hôte voit deux IP source (conntrack). `kill -9` du worker : VM vivantes intactes, restes des mortes retirés ; 100 cycles sans fuite | 26 |
| 7 | Agent v2 : flux, processus de fond, fichiers | Étendre l'agent maison : flux de bout en bout, processus avec pid, signaux sur le groupe, journal borné sur disque lu par curseur (lecture unaire à attente longue de 25 s au plus, `gap` signalé, MCP qui rend la main avant 55 s : [83, D15](83-architecture-cible.md)), reconnexion avec rejeu, utilisateur non-root ; fichiers en flux de 32 Kio, écriture atomique, tar, plafond. Banc de dérive étendu à `PAUSED` avec scénarios rouges écrits d'abord | `npm run dev` en fond relu par curseur après coupure ; commande de 10 min non coupée à 4 ; binaire de 50 Mio avec le même sha256 | 26 |
| 8 | Image outillée, taille variable, recette | Image Ubuntu 24.04 complète (python, node, build-essential, ripgrep, jq, gh), disque agrandi, modèle de capacité et levée de `CheckSandboxSize` ([monitoring.go:68](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L68)), recette versionnée noyau + rootfs avec sha256 (recette publiée, pas image redistribuée) | Sandbox 2 vCPU / 1 Gio : `git clone express && npm ci && npm test` passe ; refus clair sur un petit worker | 20 |
| 9 | Secrets hors VM (minimum) et jalon agent utilisable | Jeton injecté à l'exec, jamais écrit sur disque ni dans l'environnement persistant ; push par outil côté hôte ; règle testée « aucun secret dans un snapshot » (balayage avant promotion). Scénario d'acceptation Express complet | `git push` réussit sans jeton dans `/proc/*/environ` après l'exec | 14 |
| 10 | Jalon installable | Release v0.1.0 avec binaires et sha256, `install-worker.sh` vérifié, compose du premier nœud, `fire2 doctor` complet, chemin « une machine » | Sur une VM vierge avec KVM : deux commandes puis `echo hi` répond ; un octet changé fait refuser l'installation | 16 |
| 11 | Snapshot disque seul | Volume dm-thin figé **VM arrêtée ou gelée** (fsfreeze invité et fsync hôte), nouvelle sandbox depuis ce checkpoint, états distincts (pas le `PAUSED` de Firecracker), table `snapshots` minimale, ID de volume hors plage purgée au boot, garde-fou d'espace du pool. **L'auteur écrit** | `npm ci` (45 s), checkpoint, création depuis le checkpoint : `node_modules` déjà là ; 100 cycles avec `e2fsck -fn` propre | 10 |
| 12 | Pause, reprise, disque et mémoire en paire (S2, S3) | Second mode de lancement (sans `--config-file`), client d'API Firecracker, verbes pause/reprise, mémoire par fichier mmap privé (pas userfaultfd), disque pris après la mémoire, `Recover` qui ne détruit pas un état persistant, fichiers 0600. **L'auteur écrit** | Pause, redémarrage du worker, reprise : le serveur répond, le journal reprend sans trou, motif identique | 20 |
| 13 | Clones et identité (S4), premier benchmark | Restauration dans un jail neuf avec un autre uid, TAP au bon propriétaire, volume thin par clone, horloge, entropie, identité, vsock rouverte. Deux clones même IP invitée. Mesure sur 10 essais contre le démarrage à froid. **Avant d'écrire le chargement d'un clone, l'auteur répond par écrit aux huit questions de [31](31-firecracker-snapshots.md) §13.3** (droits d'un fichier mémoire lu par N uid, lien dur ou copie ou reflink, système de fichiers de `/srv/jailer`, page cache partagé ou non) : la page de réponses est un livrable de l'étape, sans code fourni. **L'auteur écrit** | Heures justes, aléa et `boot_id` différents, deux IP source vues **côté hôte** ; tableau publié | 16 |
| 14 | Orchestrateur et MCP (S5) | Table `snapshots` complète, états `pausing`/`resuming`/`paused`, affinité de worker, inventaire par heartbeat avec fencing, filtre de compatibilité (version, format, CPU), jobs idempotents, quotas et expiration des snapshots, outils MCP | Depuis Claude Code : pause, fermer, reprendre 10 min après ; `kill -9` pendant la pause converge sans orphelin | 14 |
| 15 | Enrôlement et tunnel sortant (optionnel) | Jeton d'enrôlement à usage unique, mTLS, worker qui ouvre lui-même la connexion ; ensuite seulement liste de domaines, ports entrants | Un worker derrière un NAT, sans Tailscale, crée une sandbox | 16 |

Total des étapes 1 à 14 de **cette liste** : 217 h nominales ; avec l'étape 15 : 233 h (somme recalculée ; les étapes 3 et 4 ont reçu 6 h pour la porte de sécurité de 32 §9). Ces heures sont des jugements, non calibrés ; le chiffre qui fait foi est dans `ROADMAP.md`, corrigé par la fourchette de [12](12-fire2-exploitation.md) §5.1 (étapes 1 à 3 : 34 à 49 h pour 30 h prévues). Points d'arrêt cohérents : après l'étape 3 (dépôt propre et sûr), 9 (agent utilisable), 10 (installable par un inconnu), 12 (pause et reprise).

### Correspondance avec `ROADMAP.md`

Ce document raisonne sur 15 étapes. La feuille de route en a 21 : les plus grosses ont été coupées pour que chacune finisse par une démo, et quatre étapes à la carte ont été ajoutées après la v1.0. **Pour les numéros, les tâches et les heures, `ROADMAP.md` fait foi.**

| Ici | Dans `ROADMAP.md` | Ce qui a changé |
|---|---|---|
| 1 Vitrine et filet | 1 | une pile d'essai et la lecture de la machine (XSAVE) en plus |
| 2 Exec fiable et TTL | 2 | |
| 3 Plan de contrôle fermé | 3 | |
| 4 Firecracker 1.19, noyau, image minimale | 4 | |
| 5 Essai à la main | 5 | |
| 6 Réseau sûr | 6 et 7 | d'abord la carte avec tout refusé, puis la sortie |
| 7 Agent v2 | 8 et 10 | les flux et les processus d'abord, les fichiers après l'image de dev |
| 8 Image outillée et tailles | 9 | |
| 9 Secrets minimaux, agent utilisable | 10 | réuni avec les fichiers |
| 10 Jalon installable | 11 | |
| 11 Snapshot disque seul | 12 | |
| 12 Pause et reprise | 13 | |
| 13 Clones et premier benchmark | 14 | le banc publié est à l'étape 17 |
| 14 Orchestrateur et MCP | 15 | |
| 15 Enrôlement et tunnel | 16 | n'est plus une option : la v1.0 se veut multi-machines |
| (absent) | 17 | la v1.0 : mesures publiées, montée de version chronométrée, documentation |
| (absent) | 18 à 21 | à la carte : ports entrants, domaines et coffre à secrets, snapshots qui voyagent, SDK E2B |

## Ce qui force vraiment l'ordre

La force de chaque preuve est notée : **forte** (code lu ou documentation de Firecracker, concordante), **moyenne** (déduction raisonnable), **faible** (préférence ou motivation).

| Contrainte | Preuve | Force |
|---|---|---|
| Réseau avant le premier snapshot gardé | Le TAP est rouvert par le nom enregistré dans l'état ; transport MMIO, pas d'ajout de carte après restauration (hotplug PCI en developer preview) : [30-firecracker-reseau.md](30-firecracker-reseau.md) §9, [31-firecracker-snapshots.md](31-firecracker-snapshots.md) §8 et §14, [43-vmm-et-plateformes.md](43-vmm-et-plateformes.md) §3.6. Non testé ici | Forte (lecture), non mesurée |
| Netns nommé avant le jailer | Le shim crée un netns anonyme : [server.go:198](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) ; personne ne peut poser le TAP avant que Firecracker lise `vm.json` **[déduction]** | Moyenne à forte |
| `--config-file` incompatible avec la restauration | Codé en dur : [jail.go:72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72). Mais la voie réseau retenue le **garde** : le réseau et les snapshots ne partagent donc que le netns nommé et le TAP persistant, pas la sortie de `--config-file` (correction de l'attaque contre l'ordre 1) | Forte |
| Authentification avant le premier TAP | gRPC du worker en clair et sans identité ([worker_pool.go:84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L84)) ; une VM avec une IP atteint l'IP Tailscale de l'hôte par livraison locale **[déduction, non testée]** : [11](11-fire2-orchestrateur.md) §11 D4 et §13 point 2, [32](32-firecracker-securite-prod.md) §6, [61](61-securite-egress-secrets.md) En bref | Forte |
| Jeton par worker, pas partagé | Un secret commun laisse un worker s'inscrire sous l'id d'un autre (32 §9, G5) | Moyenne |
| Montée de Firecracker avant le netns et avant tout snapshot | Le format d'état change (10, 11, 12, 13, et 14 sur `main`) ; 1.16.1 hors support depuis le 03/12/2026 et défaut vsock après pause/reprise ; défaut vsock après pause/reprise : [31](31-firecracker-snapshots.md) §7 et §14.3 ; 1.16.1 hors support : [63](63-projet-maintenu-portfolio.md) §6.1. Aucune source ne montre que `--netns` change selon la version : [31](31-firecracker-snapshots.md) §14.3 dit que l'option existe toujours en 1.19 ; la « moyenne » vient de la revalidation du jailer à chaque version | Forte pour les snapshots, faible pour `--netns` |
| TTL prolongeable avant la pause | Le TTL est absolu et la VM est supprimée à l'échéance : [11](11-fire2-orchestrateur.md) §14 | Forte |
| Secrets hors VM avant le premier snapshot | Un snapshot copie toute la mémoire : [61](61-securite-egress-secrets.md) §6 | Forte |
| Image outillée avant les démos réseau | L'image du README n'a ni git, ni node, ni compilateur : [60](60-besoins-agents-dev.md) §2.1 | Forte |
| Exec en flux avant la pause | Les connexions vsock ouvertes meurent à la reprise : [23-e2b-envd.md](23-e2b-envd.md) §12. Mais un `Exec` **neuf** après reprise marche sur une version corrigée (72, S4b) : ce n'est donc **pas** un prérequis dur de S2 | Faible comme contrainte, forte comme valeur pour l'agent |
| Banc de dérive étendu à `PAUSED` avant le code de pause | `PAUSED` y est déjà classé « vivant » : [11](11-fire2-orchestrateur.md) §14 D et H | Moyenne |
| Disque avant mémoire | Palier honnête, donne un cache d'installation : [42](42-lignee-firecracker.md), [60](60-besoins-agents-dev.md) §8 ; disque et mémoire forment une paire (43 §3.9) | Moyenne |

Ce qui **ne force pas** l'ordre : la performance. Le démarrage à froid est à environ 0,45 s (mesure de l'auteur, avant le jailer, [10](10-fire2-worker.md)) et une reprise chez E2B vaut 0,21 à 0,66 s (mesure tierce, [33](33-performance-mesures.md) En bref et §2). Les snapshots ne gagnent presque rien sur le create : leur valeur est la pause, la reprise et le fork. Rien ne presse. La motivation (faire d'abord ce qu'on veut apprendre) n'est pas non plus une contrainte technique ; elle pèse seulement sur le placement de l'essai à la main (étape 5) et sur les points d'arrêt.

## Ce qui change par rapport au plan de l'auteur

| Plan de l'auteur | Ordre retenu | Pourquoi |
|---|---|---|
| Réseau, puis snapshots | Réseau, puis snapshots, **avec** étapes 2 à 5 avant et 7 à 10 entre les deux | « Rien d'important entre » est contredit par les propres sources du plan (60 et 11 §15) : sans image, flux et fichiers, le réseau seul ne rend pas fire2 utile à un agent |
| Pas de sécurité explicite | Jeton par worker avant le premier TAP, règles de refus dans le même lot que l'interface | Évite la fenêtre où une VM atteint le tailnet |
| Version de Firecracker : non planifiée | 1.19.0 (repli 1.18.0) à l'étape 4, avant le netns et avant tout snapshot | Gratuit tant qu'aucun snapshot n'existe |
| Premier snapshot après le réseau | Essai à la main avec carte à l'étape 5, avant le code réseau | 5 h pour valider la voie `--netns` et les invariants, au lieu de le découvrir après 26 h |
| Snapshot mémoire direct | Disque seul d'abord (étape 11) | Cache d'installation utile à l'agent, palier honnête |
| Installation : non planifiée | Jalon installable à l'étape 10, enrôlement en étape 15 | Écrite quand l'image, l'agent et le réseau ont leur forme ; sinon réécrite |

## Dépendances

| Étape | Dépend de | Raison |
|---|---|---|
| 1 | rien | |
| 2 | 1 | CI pour vérifier les correctifs |
| 3 | 1, 2 | Le banc de test des serveurs gRPC ; contrat de version avant tout changement de protocole |
| 4 | 2, 3 | Mesures sur l'exec corrigé ; protocole stable avant de changer Firecracker |
| 5 | 4 | Version choisie ; image avec iproute2 |
| 6 | 3, 4, 5 | Auth avant TAP, version avant `--netns`, invariants validés |
| 7 | 6 | Le scénario réel a besoin de réseau |
| 8 | 2, 6, 7 | L'agent est dans le rootfs ; la capacité suppose les flux |
| 9 | 7, 8 | Fichiers pour le push ; image finale |
| 10 | 3, 4, 6, 8, 9 | Consomme les sorties stables |
| 11 | 2, 9, 7 | TTL, secrets, banc de dérive |
| 12 | 4, 5, 7, 11 | Version, schéma réseau validé, rattachement, disque |
| 13 | 6, 12 | Réseau constant, restauration |
| 14 | 12, 13 | Il porte à l'API ce que le worker sait faire |
| 15 | 3, 10 | Remplace le jeton statique par l'enrôlement |

```
1 vitrine/CI
 └─2 exec + TTL
    └─3 auth par worker
       └─4 Firecracker 1.19 + noyau + image min.
          └─5 essai à la main (TAP + snapshot)
             └─6 RÉSEAU sûr ──────────────────────┐
                └─7 agent v2 (flux, fichiers)      │
                   └─8 image, taille, recette      │
                      └─9 secrets + jalon agent    │
                         └─10 installable v0.1.0   │
                            └─11 snapshot disque   │
                               └─12 pause/reprise ─┤
                                  └─13 clones <────┘ (réseau constant)
                                     └─14 orchestrateur/MCP
                                        └─15 enrôlement, tunnel (option)
Arrêts cohérents : après 3, 9, 10, 12
```

## Désaccords restants

- **Place de l'installation** : un juge la met à la fin (étape 13 de son plan), deux avant les snapshots. Retenu avant, pour le jalon montrable qui protège d'un trou de calendrier au milieu de la partie la plus dure. Contre-argument réel : l'étape 10 sera partiellement rouverte par l'enrôlement.
- **Exec en flux avant ou après S2** : non bloquant (un exec neuf suffit après reprise). Placé avant par valeur pour l'agent. Il peut glisser après l'étape 12 sans casser quoi que ce soit si la motivation l'exige.
- **Image outillée avant ou après le réseau** : une version minimale à l'étape 4 (démos réelles), la complète à l'étape 8 (après le réseau, car la recette dépend de la configuration de l'agent).
- **Valeur de l'essai à la main (étape 5)** : l'attaque dit que le schéma tient « par construction » et que le vrai test est le clone (étape 13). Je le garde surtout pour valider `--netns` et pour la motivation, pas comme preuve du clonage.
- **1.19 ou 1.16.2 pour le bump** : tranché le 23/12/2026 en D7 de [83](83-architecture-cible.md) : **1.19.0**, repli 1.18.0. 1.19 évite deux migrations de format, mais coûte plus (4 à 8 h selon 63 §6.1, avec le script `ptrace` XSAVE à revalider ; les capacités exigées et l'appel `set_xcrs` sont identiques en 1.16.1 et en 1.19, donc le choix de version ne change rien à l'impossibilité de restaurer sans XSAVE, [31](31-firecracker-snapshots.md) §14.4) ; 1.16.2 est dans une ligne déjà hors support. Surface de fire2 identique de 1.16.1 à 1.19.0 (clés de `vm.json`, options du jailer, `GET /`) : le surcoût est de la validation, pas du code.
- **Mise en vitrine** : rendre le dépôt visible à l'étape 1 expose l'inscription ouverte avant l'étape 3. Retenu : pas d'annonce avant l'étape 3 ; l'inscription anonyme est fermée à l'étape 3.
- **`CLONE_NEWNET` gardé ou retiré** : tranché le 23/12/2026, **gardé**. [10](10-fire2-worker.md) §5 et [30](30-firecracker-reseau.md) §5 disent maintenant la même chose. Raisons : le jailer fait `setns` avant le `chroot` ([env.rs:665-666](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L665-L666), code identique en 1.16.1 et en 1.19.0), le netns anonyme est libéré dès que le jailer le quitte, et le garder fait échouer fermé un `--netns` oublié. C'est encore une **[déduction]** de lecture : l'essai de l'étape 5 la confirme ou la casse avec les quatre observations de 10 §5 (inode du netns de Firecracker égal à celui de l'ancre, tap visible des deux côtés, aucun netns orphelin dans `lsns -t net`, `lo` seul sans `--netns`).
- **Installable avant le réseau** : [12](12-fire2-exploitation.md) §9 demande un jalon « installable par un inconnu » **avant** le réseau, avec noyau et rootfs publics, parce que le réseau ne se teste que sur un hôte KVM. L'ordre retenu n'en fait qu'une partie avant (étape 1 : licence, CI, README ; étape 4 : image minimale) et place l'installation complète à l'étape 10. [62](62-installation-multi-machines.md) veut aussi **publier** noyau et rootfs dans une release ; l'étape 8 ne publie qu'une recette. Je n'ai pas contrôlé la licence de redistribution de l'image : **[incertain]**, à trancher avant l'étape 10.
- **Empreinte de machine dans le heartbeat** : [62](62-installation-multi-machines.md) la veut « avant les snapshots » ; l'ordre retenu la place à l'étape 14. Tant que les snapshots restent sur un seul worker (étapes 11 à 13), cela ne coûte rien ; elle devient urgente dès qu'un snapshot doit repartir sur un autre worker.
- **Le positionnement face à E2B** (un nœud, pas de parité de fonctions) n'a pas été tranché par une preuve : retenu comme choix de l'auteur.

## À quelles conditions changer d'avis

| Si | Alors |
|---|---|
| L'essai de l'étape 5 montre qu'une VM restaurée **ne** retrouve pas son TAP par nom, ou que `--netns` est inutilisable avec le shim | Revoir le schéma de l'étape 6 avant de coder ; envisager la voie sans `--config-file` pour tout |
| Le hotplug PCI devient stable en 1.19+ et se prouve sur un noyau adapté (il exige le mode PCI, donc de quitter `pci=off` et le MMIO avant le premier snapshot gardé : [22](22-e2b-templates-rootfs.md) §5.2) | Le réseau cesse d'être un prérequis dur du snapshot d'or ; on peut avancer les snapshots avant le réseau |
| L'auteur perd l'intérêt pendant les étapes 1 à 4 | Passer l'étape 5 avant les étapes 3 et 4 (au prix d'une version de Firecracker à migrer) |
| La CI KVM devient fiable sur des runners | Y rejouer `jailer_e2e` et les tests de fuite, et resserrer le contrôle des étapes 6 à 13 |
| La sortie réseau n'est jamais ouverte (démo publique sans réseau) | L'étape 6 se réduit à la tuyauterie, les règles et le nettoyage restent mais la politique de domaines disparaît |
| Un terminal dans le navigateur (PTY) est voulu, ou le front doit suivre plusieurs processus en direct, ou un client E2B natif sans adaptateur est voulu | Revoir le transport de l'étape 7 : WebSocket pour le PTY seul, SSE par-dessus le même journal, Connect sinon ([83, D15](83-architecture-cible.md)) |
| Un tiers veut utiliser fire2 avant l'étape 10 | Avancer l'étape 10 avant l'étape 7 |
| Les mesures réelles du réseau (étape 6) dépassent le double des heures prévues | Couper après l'étape 9 et publier |

## Incertitudes

- Machine : les étapes de snapshot (5, 12, 13, 14 de cette liste ; 5, 13, 14, 15 de la feuille de route finale, numérotée autrement) demandent une machine avec XSAVE ; que la machine de l'auteur n'en ait pas et que la restauration y échoue est lu dans le code, jamais exécuté ([31](31-firecracker-snapshots.md) §14.4, [32](32-firecracker-securite-prod.md) §8.1).

- Aucune VM n'a tourné : aucune des démos n'a été exécutée, aucune durée n'est mesurée. Le coefficient 1,6 vient de [72](72-jeu-apprendre.md) §4.7 et n'a pas de source.
- Les compléments des attaques (noyau invité sans `CONFIG_VIRTIO_NET`, nettoyage après `kill -9` avec `KillMode=process`, démos à corriger) reposent sur la lecture ; je n'ai revérifié moi-même que quelques lignes de code (voir Sources), pas les 25 documents en entier.
- « Le correctif d'agent vit dans le rootfs » est vérifié dans l'architecture (agent PID 1 dans l'image), pas par un déploiement.
- Le jeton « par worker » est jugé nécessaire par 32 §9 ; le coût de 14 h est une estimation de la plaidoirie, contestée à la hausse (20 à 25 h) par une attaque.
- Relecture hostile du 23/12/2026 : les liens du document, les sept lignes de code de fire2 et les lignes de Firecracker citées (`rpc_interface.rs`, `persist.rs`, `network-for-clones.md`, `device-hotplug.md`, `env.rs`) ont été rouverts et concordent. Non repris : D3 (quotas par utilisateur), 3c (contrat d'erreur JSON), G8 (ligne d'audit par exec) de 11 et 32 ne sont dans aucune étape ; à placer à l'étape 3 ou 9 si l'instance reste publique.
- Le coût du retrofit réseau des snapshots d'abord (14 à 20 h) vient d'une attaque, pas d'un essai.
- Le total au-delà d'un an de calendrier suppose le rythme passé de l'auteur (12 §5) ; il peut changer.

## Sources

Recherche interne : [10-fire2-worker.md](10-fire2-worker.md), [11-fire2-orchestrateur.md](11-fire2-orchestrateur.md), [12-fire2-exploitation.md](12-fire2-exploitation.md) §5 et §9, [62-installation-multi-machines.md](62-installation-multi-machines.md) « Ce que ça change pour fire2 », [23-e2b-envd.md](23-e2b-envd.md) §12 et §13, [30-firecracker-reseau.md](30-firecracker-reseau.md) §5, §9, §11, [31-firecracker-snapshots.md](31-firecracker-snapshots.md), [32-firecracker-securite-prod.md](32-firecracker-securite-prod.md) §9, [33-performance-mesures.md](33-performance-mesures.md), [42-lignee-firecracker.md](42-lignee-firecracker.md), [43-vmm-et-plateformes.md](43-vmm-et-plateformes.md) §3.6 et §3.9, [60-besoins-agents-dev.md](60-besoins-agents-dev.md), [61-securite-egress-secrets.md](61-securite-egress-secrets.md), [62-installation-multi-machines.md](62-installation-multi-machines.md), [63-projet-maintenu-portfolio.md](63-projet-maintenu-portfolio.md), [72-jeu-apprendre.md](72-jeu-apprendre.md) §4.7.

Code de fire2 relu pour ce document (commit `3ab2f45`) :
- [internal/packages/shim/server.go:198](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198), `CLONE_NEWPID | CLONE_NEWNET`.
- [internal/packages/shim/jail.go:72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72), `--config-file` codé en dur.
- [internal/packages/orchestrator/worker_pool.go:84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L84), `insecure.NewCredentials()`.
- [internal/packages/worker/monitoring.go:68](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L68), « Lift this check together with the capacity model, not before ».
- [ansible/roles/fire2_worker/templates/fire2-worker.service.j2:34](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L34), `KillMode=process` (les VM survivent au worker).
- `cmd/` : agent, api, devtoken, fire2-shim, firecracker-smoke, keepalive, mcp, worker (pas de CLI `fire2`).

Code de Firecracker relu à la relecture (commit `4c43556`) : [src/jailer/src/env.rs:665-666](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L665-L666) (`join_netns`), [src/vmm/src/rpc_interface.rs:969-979](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/rpc_interface.rs#L969-L979) (`SetVsockDevice` refusé après le boot), [docs/device-hotplug.md:24-47](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/device-hotplug.md#L24-L47) (PCI exigé), [docs/snapshotting/network-for-clones.md:13-20](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L20) (nom du TAP).
