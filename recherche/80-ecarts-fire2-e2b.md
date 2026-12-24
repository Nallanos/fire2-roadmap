# 80. Matrice des écarts entre fire2 et E2B

Date de la rédaction : 23/12/2026. Commits lus : fire2 `3ab2f45`, E2B infra `1753014`, SDK E2B `3740c66` (liens permanents en bas).

## En bref

- La matrice compte **68 lignes** dans 15 domaines. Lecture : fire2 est **devant** sur 6 lignes, **à niveau** sur 10, **en retard** sur 21 et **absent** sur 31. Les « 3 » ne sont pas des détails : les plus lourds sont sur le chemin d'un agent de dev (réseau sortant, exec en flux, fichiers, image outillée, ports entrants).
- Là où fire2 est devant, c'est sur le **fond** de la fiabilité : jailer obligatoire (E2B n'en a pas), machine à états gardée en SQL avec jeton de fencing, 21 scénarios de dérive, un shim qui fait survivre les VM à un redémarrage du worker (E2B tue tout au démarrage). À protéger quand on ajoute des fonctions.
- Là où fire2 est absent, c'est sur la **surface produit** : pas de réseau dans la VM, pas de fichiers, pas d'exec en flux, une seule image, 1 vCPU / 256 Mio de plafond, pas de SDK, pas de pause. Un agent de dev échoue à `git clone` aujourd'hui ([60](60-besoins-agents-dev.md)).
- Ce qui compte **vraiment** pour des agents de dev (colonne « Agents ») : réseau sortant avec politique de sortie, image outillée, ressources, exec en flux avec processus de fond, fichiers, TTL prolongeable, ports entrants. Pause, fork et snapshots viennent après, et leur raison d'être est l'état conservé, pas la vitesse (le boot de fire2 est déjà de l'ordre de 0,45 s, [33](33-performance-mesures.md)).
- Ce qui ne compte pas et ne doit **pas** être copié : Redis, ClickHouse, LaunchDarkly (environ 200 flags), équipes et quotas multi-clients, trois générations d'API, le montage loop + rsync, le Firecracker modifié, l'API de templates v3. E2B a lui-même retiré son installation multi-machines en septembre 2026 : sur ce point fire2 peut passer devant.
- Trois chantiers sont des **prérequis** et non des options, parce qu'ils conditionnent les autres : fermer le plan de contrôle (authentification worker/orchestrateur) avant le premier TAP, mettre en place une CI et une licence, et rendre l'installation faisable par un tiers. Ils sont petits ou moyens.
- Définition de « au niveau technique d'E2B » pour ce projet : **15 critères** mesurables en section 4, dont 9 viennent de [33](33-performance-mesures.md) (fusionnés ou repris), 6 sont ajoutés (scénario d'agent complet, isolation et plan de contrôle, installation, CI, version supportée, surface minimale de l'API). Aucun n'exige de copier l'architecture d'E2B : ils mesurent un résultat.
- L'ordre « réseau puis snapshots » de l'auteur n'est pas contredit par cette matrice, mais elle y insère trois blocs : fermeture du plan de contrôle, exec borné et TTL prolongeable, montée de Firecracker (tous avant le premier TAP), puis image, exec en flux et fichiers (entre le réseau et les snapshots). Même ordre que [81](81-ordre-des-etapes.md). Rappel : les snapshots sont codés par l'auteur ; ce document ne donne ni code ni séquence d'appels.

## 1. Comment lire la matrice

**Échelle de l'écart** (fire2 comparé à E2B, sur le même sujet) :

| Note | Sens |
|---|---|
| 0 | fire2 est **devant** : il fait mieux, ou E2B n'a pas l'équivalent et ce n'est pas un défaut |
| 1 | **à niveau** : même résultat pour l'utilisateur, même s'il est obtenu autrement |
| 2 | **en retard** : la fonction existe en partie, ou elle a un défaut prouvé |
| 3 | **absent** : fire2 n'a rien |

**Agents** : « Oui » = un agent de dev (Claude Code, Codex, OpenHands…) échoue ou perd du temps sans elle. « Après » = utile, mais pas avant les autres. « Peu » = confort ou besoin d'un service multi-clients. « Non » = ne pas copier.

**Effort** pour une personne seule sur temps libre **[jugement, non mesuré]** : **P** petit (jusqu'à environ 16 h, un week-end), **M** moyen (20 à 60 h, deux à quatre week-ends), **G** gros (plus de 60 h, ou plusieurs étapes avec mesures sur un hôte KVM). Le dernier recoupement chiffré existant est dans [26](26-e2b-exploitation.md) (100 à 135 h pour toutes les pratiques d'exploitation d'E2B) et [72](72-jeu-apprendre.md) (25 à 40 h pour le réseau minimal et les snapshots).

**Étiquettes de preuve** : **[code]** lu dans le code, **[doc]** affirmé par une doc, **[mesure tierce]**, **[mesure auteur]**, **[déduction]**, **[incertain]**. Une ligne sans étiquette est **[code]**. La colonne « Détail » renvoie au document qui prouve la ligne.

## 2. La matrice

### 2.1 Isolation

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| I1 | Confinement du VMM | Firecracker lancé en root par un script (`mount`, `unshare`, `ip netns exec`), sans jailer : le mot n'apparaît dans aucun fichier du dépôt ([script_builder.go:54-62][e-script]) | jailer **obligatoire** : le worker refuse de démarrer sans lui ([jailer.go:114-139][f-jailer]) ; UID propre, chroot, cgroup v2, `RLIMIT_FSIZE` ([ARCHITECTURE.md:47][f-fsize]) | **0** | Oui (le code d'un agent n'est pas de confiance) | aucun : à garder | [32](32-firecracker-securite-prod.md) |
| I2 | Durcissement de l'hôte (SMT, KSM, swap, mitigations CPU, mises à jour du noyau hôte) | non étudié en détail **[incertain]** | rien dans `ansible/` ne les règle ; la doc Firecracker dit qu'on ne peut pas s'en passer ([prod-host-setup.md:367-370][fc-prodhost]) | **2** | Oui, avant le premier TAP | M | [32](32-firecracker-securite-prod.md) |
| I3 | Noyau invité | noyau Amazon Linux 6.1 sans modules, avec overlayfs, netfilter, bridge, veth, cgroups (permet Docker dans la VM) **[code]** | noyau fourni par l'auteur, **aucune recette ni liste d'options** ; la prod est en 6.18 ([12](12-fire2-exploitation.md), [33](33-performance-mesures.md)) | **2** | Oui (Docker, outils, cgroups) | P : épingler un noyau publié par Firecracker, le vérifier avec son `check-config.sh` et publier la config ; le 6.18 invité est validé par l'amont depuis la **1.17.0** (la valeur « 1.16.1 » du tableau de politique est contredite par le tag v1.16.1, qui n'a ni cette ligne ni config 6.18) : il vient avec la montée en 1.19 ; options relevées sur les configs de CI 6.18.65 et 6.1.188, `pci=off` et noyau hôte : [22](22-e2b-templates-rootfs.md) §5.2 **[code]** | [22](22-e2b-templates-rootfs.md), [12](12-fire2-exploitation.md) |
| I4 | Version du VMM et support | fork Firecracker maintenu par E2B (mémoire, memfd, discard) ; lignes récentes privées **[mesure tierce]** | Firecracker **1.16.1 épinglé** ([defaults/main.yml:38][f-fcver]) ; toute la ligne 1.16 (même la 1.16.2) est hors support depuis le 2026-12-03 ; 1.19.0 taguée le 2026-12-16 et publiée le 17/12 ([RELEASE_POLICY.md:93-96][fc-policy]) ; la 1.16.1 porte un défaut vsock après reprise corrigé en 1.16.2 et en 1.17.0 ([31](31-firecracker-snapshots.md)) ; **décision : viser 1.19.0, repli 1.18.0** (D7 de [83](83-architecture-cible.md)) **[doc]** | **2** | Oui (correctifs vsock du canal de l'agent) | P pour le pin seul (aucune clé ni option ne change de 1.16.1 à 1.19.0) ; M pour la validation de 1.19.0 (`jailer_e2e` sur un hôte KVM à refaire) **[déduction]** | [63](63-projet-maintenu-portfolio.md), [31](31-firecracker-snapshots.md) |

### 2.2 Réseau sortant

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| N1 | Une carte réseau dans la VM | un slot par sandbox : netns `ns-<idx>`, veth /31, tap ; passerelle `169.254.0.22` et MAC fixes ([slot.go:33-45][e-slot]), IP invitée fixe `169.254.0.21` ([slot.go:281][e-slotip]) ; slots pré-créés ([pool.go:27-33][e-pool]) | netns anonyme créé par le shim (`CLONE_NEWNET`, [server.go:198][f-shimns]) ; l'agent ne monte que `lo` ([init_linux.go:135-150][f-lo]) ; `vm.json` sans `network-interfaces` ; démarrage en `pci=off` ([vm.go:54][f-bootargs]) | **3** | Oui, premier besoin | G | [20](20-e2b-reseau.md), [30](30-firecracker-reseau.md) |
| N2 | Politique de sortie | nftables dans le netns (plages privées et métadonnées refusées, [firewall.go:22-37][e-fw]) ; TCP redirigé vers un proxy qui lit le SNI ou l'en-tête Host ([proxy.go:171-180][e-proxy]) ; règles par sandbox via l'API (`allowOut`, `denyOut`, domaines compris, [sandboxApi.ts:262][s-allowout]) ; **sans configuration, tout est autorisé** ([handlers.go:176-190][e-egress]) | rien à filtrer, puisque rien ne sort | **3** | Oui (refus par défaut vers l'hôte et le privé = N1 de [61](61-securite-egress-secrets.md)) | M pour les plages ; G pour une liste de domaines | [61](61-securite-egress-secrets.md) |
| N3 | Secrets hors de la VM | marqueurs `${e2b.secrets.<nom>}` côté SDK et API ; le proxy qui substitue et le coffre ne sont **pas** dans le code ouvert lu **[incertain]** | aucun mécanisme : les variables d'environnement vont dans la VM | **3** | Oui (clés git et API de l'agent) | M | [61](61-securite-egress-secrets.md), [40](40-microsandbox-cubesandbox.md) |
| N4 | Anti-abus (conntrack, débit, DNS) | limiteur de débit du tap **désactivé par défaut** (-1) ; DNS non filtré, `resolv.conf` sur `8.8.8.8` **[code]** | rien. Le plafond conntrack est global, un SYN flood d'un sandbox peut couper les autres ([30](30-firecracker-reseau.md)) | **3** | Après (démo publique seulement) | P à M | [30](30-firecracker-reseau.md), [63](63-projet-maintenu-portfolio.md) |
| N5 | MTU, IPv6, pare-feu de l'hôte (`FORWARD DROP` de Docker ou ufw) | IPv6 ni filtré ni routé ; pièges listés dans [20](20-e2b-reseau.md) | non traité | **3** | Oui (connexions qui se bloquent sur les gros paquets) | P (tests sur hôte KVM) | [30](30-firecracker-reseau.md) |

### 2.3 Réseau entrant

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| E1 | Joindre un port de la sandbox | `https://<port>-<id>.<domaine>` : `client-proxy` sans état, route lue dans Redis, proxy de l'orchestrateur, DNAT dans le netns ([20](20-e2b-reseau.md)) ; côté SDK `getHost(port)` ([index.ts:553][s-gethost]) | aucun plan de données : tout passe par gRPC de l'orchestrateur vers le worker ; pas de proxy de ports ([11](11-fire2-orchestrateur.md)) | **3** | Oui (lancer un serveur de dev et le tester) | G | [20](20-e2b-reseau.md), [41](41-opensandbox-agent-sandbox-daytona-beta9.md) |
| E2 | Reprise automatique à l'accès | une sandbox en pause est reprise par le `client-proxy` via l'API **[doc]** | pas de pause | **3** | Après | P une fois la pause faite | [20](20-e2b-reseau.md) |
| E3 | Limite de connexions vsock | sans objet côté entrée | limite de 1023 connexions vsock de Firecracker à surveiller si un relais passe par vsock **[doc]** | **1** | Peu | P | [41](41-opensandbox-agent-sandbox-daytona-beta9.md) |

### 2.4 Exécution de commandes

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| X1 | Commande avec sortie en flux | `envd` : démarrage en flux (Connect RPC), de l'ordre de 18 000 lignes Go hors tests et code généré ([82](82-ne-pas-copier.md) §5 : 17 264 ou 18 232 selon les exclusions) ; 3 routes suffisent pour create + run + write | un seul appel gRPC `Exec`, une commande, une réponse, tout en mémoire (cible retenue : long-poll par curseur sur un journal disque, [83 D15](83-architecture-cible.md) ; limites des clients dans [60](60-besoins-agents-dev.md)) ([service.go:45][f-agentexec]) ; l'agent fait 676 lignes ([23](23-e2b-envd.md)) | **3** | Oui | M | [23](23-e2b-envd.md), [60](60-besoins-agents-dev.md) |
| X2 | Processus de fond, reconnexion | démarrage en arrière-plan, reconnexion par pid ou tag ([connect.go:19-60][e-connect]) | aucun : `exec` ne rend pas la main tant qu'un petit-enfant garde stdout (4,1 s pour `sleep 4 &`, **[mesure locale]**) | **3** | Oui | M | [23](23-e2b-envd.md), [10](10-fire2-worker.md) |
| X3 | stdin, PTY, signaux | `sendStdin` ([commands/index.ts:218][s-stdin]), PTY, signaux | aucun | **3** | Après (la plupart des agents n'ont besoin que d'un shell non interactif) | M | [23](23-e2b-envd.md) |
| X4 | Bornes de sortie, de durée, arbre de processus | sorties sans abonné **jetées**, mort d'un processus = pid seul **[code]** (défauts à ne pas copier) ; seul l'événement de fin est gardé 30 s ([service.go:30][e-retain]) | sortie accumulée **sans borne** dans le tas du worker ([client.go:397-399][f-clientout]) ; au-delà de 4 Mio : HTTP 500 alors que la commande a tourné ; le timeout ne tue pas l'arbre **[mesure locale]** | **2** | Oui | P (`cmd.WaitDelay`, plafond de sortie) | [10](10-fire2-worker.md), [11](11-fire2-orchestrateur.md) |
| X5 | Protection de l'agent (OOM, cgroup) | score OOM de l'agent réglé ([handler.go:29][e-oom]) | non traité | **2** | Oui (un `npm ci` ne doit pas tuer l'agent) | P | [23](23-e2b-envd.md) |
| X6 | Identité d'exécution (utilisateur, répertoire, environnement) | utilisateur, cwd et env par commande | root, un seul contexte | **2** | Oui | P | [23](23-e2b-envd.md) |

### 2.5 Fichiers

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| F1 | Écrire et lire des fichiers par API | service `Filesystem` en RPC ([filesystem.proto:7][e-fsproto]) + HTTP pour transférer ([download.go:89][e-download], `GetFiles`) | aucun (on passe par `exec` et `cat`) | **3** | Oui (11 % des appels d'outil sont des éditions de fichiers, **[mesure tierce]**, [60](60-besoins-agents-dev.md)) | M | [23](23-e2b-envd.md), [60](60-besoins-agents-dev.md) |
| F2 | Lister, déplacer, surveiller un dossier | `ListDir`, `Move`, surveillance ([dir.go:138][e-dir]) | aucun | **3** | Après | M | [23](23-e2b-envd.md) |
| F3 | Droits de l'API de fichiers | tourne en root sans contrôle de droits **[code]** (à ne pas copier) | sans objet | **1** | Oui (concevoir avec un utilisateur) | inclus dans F1 | [23](23-e2b-envd.md) |

### 2.6 Images et ressources

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| R1 | Images / templates | image OCI tirée, convertie en ext4, VM de provisioning, pile de couches avec un snapshot par étape ([builder.go:221-231][e-builder]) | **un seul rootfs** fabriqué sans root par `install-agent.sh` ; le champ `image` est stocké puis ignoré ([11](11-fire2-orchestrateur.md)) ; l'Ubuntu de base n'a ni git, ni node, ni pip, ni compilateur ([60](60-besoins-agents-dev.md)) | **3** | Oui (une image de dev outillée) | M pour une image outillée ; G pour des templates à la demande | [22](22-e2b-templates-rootfs.md), [60](60-besoins-agents-dev.md) |
| R2 | Taille d'une sandbox | jusqu'à 8 vCPU / 8 Gio, 32 / 32 sur demande **[doc]** ([33](33-performance-mesures.md)) | **1 vCPU / 256 Mio, plafond dur** ([monitoring.go:44-47][f-mon]) ; un invité de 1 Gio ne tient pas sur un worker de 1 Gio | **2** | Oui | M | [33](33-performance-mesures.md), [60](60-besoins-agents-dev.md) |
| R3 | Disque d'une sandbox | fichier creux au-dessus du rootfs en lecture seule, présenté en NBD | volume dm-thin par sandbox (clone rapide), taille de l'image importée, **pas de redimensionnement** ; aucun contrôle de l'espace du pool ([10](10-fire2-worker.md)) | **2** | Oui (`node_modules` remplit 256 Mio) | M | [22](22-e2b-templates-rootfs.md), [10](10-fire2-worker.md) |
| R4 | Vitesse de création | 0,45 s à 1,17 s (create → première commande) **[mesure tierce]** | boot jusqu'à l'agent 0,45 s sur une machine de développement sans l'extension XSAVE avec wrapper ptrace **[mesure auteur]**, pas comparable ; le chiffre vu de l'API n'est pas mesuré | **1** **[incertain]** | Oui | P (le banc) | [33](33-performance-mesures.md) |
| R5 | Agent prêt quand le create répond | `ResumeSandbox` bloque jusqu'à l'init d'`envd` ([sandbox.go:2476][e-ready]) | non : « Running » ne veut pas dire « prêt » (~300 ms d'écart) | **2** | Oui (zéro 503 au premier exec) | P | [10](10-fire2-worker.md), [33](33-performance-mesures.md) |

### 2.7 Pause, snapshots, fork

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| S1 | Pause et reprise (disque + mémoire) | build en diffs (snapfile, memfile, rootfs, en-têtes), reprise par userfaultfd, disque NBD en copy-on-write ; Firecracker **modifié** ([21](21-e2b-snapshots.md)) | rien. Verrous connus : `RLIMIT_FSIZE` 64 Mio, `--config-file` interdit `snapshot/load`, purge de `fire2-thinpool-up` au boot ([31](31-firecracker-snapshots.md)) | **3** | Après (état conservé, pas la vitesse) | G (l'auteur les code lui-même pour apprendre) | [21](21-e2b-snapshots.md), [31](31-firecracker-snapshots.md) |
| S2 | Snapshot du disque seul | option `filesystem` (**[doc]**, [33](33-performance-mesures.md)) ; Slicer, Fly Sprites font pareil ([42](42-lignee-firecracker.md)) | rien ; dm-thin sait cloner l'image de base seulement | **3** | Après | M | [42](42-lignee-firecracker.md), [31](31-firecracker-snapshots.md) |
| S3 | Fork d'une sandbox | route `fork` avec clé d'idempotence ([sandbox_fork.go:60][e-fork]) | rien | **3** | Après (explorer deux pistes) | G | [21](21-e2b-snapshots.md) |
| S4 | Banc de dérive qui connaît pause/reprise | réconciliation nœud → store seulement | 21 scénarios, mais `PAUSED` y est déjà `Live` : à apprendre avant tout code de snapshot ([11](11-fire2-orchestrateur.md)) | **0** pour le banc, à adapter | Oui (pour ne pas casser l'état) | P | [11](11-fire2-orchestrateur.md) |

### 2.8 API, SDK, MCP

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| A1 | SDK | SDK JS et Python générés, 45 chemins REST de contrôle ([index.ts:281][s-create]) | aucun SDK ; 5 routes HTTP ([http.go:52-58][f-routes]) | **3** | Oui (mais un client mince suffit) | M ; palier 0 d'un adaptateur E2B : 3 à 5 jours **[déduction]** | [25](25-e2b-sdk-api.md) |
| A2 | MCP | le SDK embarque un module MCP (`mcp.d.ts`), non approfondi **[incertain]** | serveur MCP stdio, **5 outils** ([tools.go:66-122][f-mcp]) ; son adresse d'API par défaut n'est pas celle de l'installateur ([main.go:26][f-mcpurl]) | **1** | Oui : c'est la voie d'entrée de Claude Code | P (outils fichiers/flux, URL par défaut) | [11](11-fire2-orchestrateur.md), [60](60-besoins-agents-dev.md) |
| A3 | Contrat d'erreur | JSON avec `error_code`, `Should-Retry`, `Retry-After`, suivis par les SDK ([24](24-e2b-control-plane.md)) | texte brut | **2** | Oui (un agent doit savoir s'il réessaie) | P | [24](24-e2b-control-plane.md) |
| A4 | Idempotence des créations | en-tête `Idempotency-Key` ([middleware.go:13][e-idem]) | aucune | **3** | Oui (un client qui réessaie ne doit pas doubler la sandbox) | P | [24](24-e2b-control-plane.md) |
| A5 | Durée de vie | délai réglable et prolongeable ; évicteur lisant un index trié toutes les 50 ms ([evict.go:24][e-evict]) | TTL **absolu**, 3600 s par défaut ([http.go:121-122][f-ttl]) ; un exec ne le renouvelle pas ; à l'échéance, VM et disque sont supprimés | **3** | Oui (un agent travaille plus d'une heure) | P | [60](60-besoins-agents-dev.md), [11](11-fire2-orchestrateur.md) |
| A6 | Compatibilité avec l'écosystème E2B | SDK, `envd`, spec OpenAPI publics | aucune ; le SDK actuel exige HTTPS + DNS joker, les variables `E2B_API_URL` / `E2B_SANDBOX_URL` sont **dépréciées** ([25](25-e2b-sdk-api.md)) | **3** | Peu : un choix, pas un besoin | M à G, et risque d'être cassé par le SDK | [25](25-e2b-sdk-api.md) |

### 2.9 Ordonnancement et état

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| O1 | Cohérence de l'état (machine à états, réconciliation) | état en Redis (running, pausing, killing, snapshotting) ; `Store.Reconcile` tue les orphelins ([store.go:407][e-reconcile]) ; réconciliation nœud vers store | transitions gardées en SQL, **jeton de fencing** par incarnation de worker, inventaire complet à chaque heartbeat, 21 scénarios de dérive ([state-divergence.md][f-diverg], [heartbeat.go:23][f-heartbeat]) | **0** | Oui (pas de sandbox fantôme) | aucun : à protéger | [11](11-fire2-orchestrateur.md), [24](24-e2b-control-plane.md) |
| O2 | Redémarrage du worker | l'orchestrateur tue toutes ses VM au démarrage, sauf `DISABLE_STARTUP_RECLAIM` ([model.go:142][e-reclaim]) | le `fire2-shim` survit au worker ; les VM continuent | **0** | Oui | aucun | [24](24-e2b-control-plane.md), [10](10-fire2-worker.md) |
| O3 | Placement | best-of-K : 3 nœuds tirés, score CPU / hugepages, placements en cours comptés ; aucun cache de template dans le score | `ChooseLeastUsedWorker` ([scheduler.go:49][f-sched]) ; **aucun filtre de compatibilité** (modèle de CPU, version de Firecracker) | **1** aujourd'hui ; **2** dès qu'il y aura des snapshots | Après | P (un filtre) | [24](24-e2b-control-plane.md), [42](42-lignee-firecracker.md) |
| O4 | Plafonds et refus | 200 sandboxes et 3 démarrages en parallèle par nœud ; places réservées par équipe dans Redis | capacité = slots de 1 vCPU / 256 Mio + 64 Mio ([monitoring.go:79-82][f-cap]) ; le N+1e create reçoit un 503 tout de suite, sans file | **1** | Oui | P (message de refus lisible) | [33](33-performance-mesures.md), [24](24-e2b-control-plane.md) |
| O5 | Drain et mise à jour sans perte | drainage d'un nœud, canari, seuils de version ([26](26-e2b-exploitation.md)) | pas d'état `draining` ; **aucun contrat de version** entre orchestrateur et worker : un décalage coupe la flotte après 10 min ([heartbeat.go:23][f-heartbeat]) | **3** | Après | P à M | [11](11-fire2-orchestrateur.md), [24](24-e2b-control-plane.md) |
| O6 | Perte d'un worker | sandbox `running` jusqu'à son `EndTime`, que le client peut repousser | `running` pendant 2 min 15 à 3 min 25, puis `failed` vers 5 min 10 | **1** | Oui | P | [24](24-e2b-control-plane.md) |

### 2.10 Multi-machines

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| M1 | Multi-machines en open source | **retiré** en septembre 2026 (Terraform, Nomad, Consul : 22 395 lignes supprimées) ; reste une machine, « par conception » ([self-host.md:3][e-selfhost]) | un orchestrateur et des workers, installés par Ansible (14 étapes manuelles, [12](12-fire2-exploitation.md)) | **0** (il existe) | Oui | P à M pour le simplifier | [26](26-e2b-exploitation.md), [62](62-installation-multi-machines.md) |
| M2 | Enrôlement d'un worker | pas de jeton d'enrôlement ; mTLS présent mais coupé par défaut ([doc.go:1][e-mtls]) | `RegisterWorker` sans secret : l'enregistrement d'un worker n'est pas authentifié ([event_grpc.go:124][f-register]) | **2** | Oui, avant le réseau | P à M (jeton à usage limité) | [62](62-installation-multi-machines.md), [61](61-securite-egress-secrets.md) |
| M3 | Joindre un worker derrière un NAT | cluster distant derrière un « edge » avec un jeton partagé ([24](24-e2b-control-plane.md)) | l'API appelle le worker en gRPC sur l'IP Tailscale ; le worker devrait ouvrir lui-même la connexion (modèle K3s, Nomad) | **2** | Peu (Tailscale suffit) | M à G | [62](62-installation-multi-machines.md) |
| M4 | Compatibilité entre hôtes pour restaurer | table des CPU écrite à la main, un seul sens ([42](42-lignee-firecracker.md)) | aucun filtre ; le format de snapshot change presque à chaque version de Firecracker (10 en 1.16.1, 13 en 1.19.0) | **3** | Après | P | [42](42-lignee-firecracker.md), [31](31-firecracker-snapshots.md) |

### 2.11 Installation

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| T1 | Une machine, une commande | `docker compose up` après un contrôle de l'hôte ; 9 services permanents ([embed/compose/README.md][e-compose]) | **aucun chemin documenté pour une seule machine** ; le README décrit une pile de dev où le worker ne démarre pas sans KVM, root, jailer et thin pool | **3** | Oui (sans cela personne ne l'essaie) | M | [12](12-fire2-exploitation.md), [62](62-installation-multi-machines.md) |
| T2 | Vérification de l'hôte (`preflight` ou `doctor`) | `preflight.sh` ; chaque erreur finit par `FIX:` ([preflight.sh:21][e-preflight]) | aucune | **3** | Oui | P | [26](26-e2b-exploitation.md), [62](62-installation-multi-machines.md) |
| T3 | Noyau et rootfs fournis, vérifiés | `fetch-artifacts.sh` avec somme sha256 ([fetch-artifacts.sh:22][e-fetch]) | trois pièces à fournir soi-même (noyau, rootfs, hébergement HTTP) ; le bucket public de Firecracker change chaque semaine | **3** | Oui | P à M | [12](12-fire2-exploitation.md), [22](22-e2b-templates-rootfs.md) |
| T4 | Valeurs par défaut sûres | — | une adresse de réseau privé d'orchestrateur est écrite en dur à plusieurs endroits ; `make sandbox-smoke` et le MCP ont une adresse par défaut qui n'est pas celle de l'installateur ([main.go:26][f-mcpurl]) | **2** | Oui | P | [12](12-fire2-exploitation.md) |
| T5 | Montée de version | seuils de version, drain | aucun numéro de protocole ; une migration comme la 009 casse l'ancienne version | **2** | Après | P à M | [12](12-fire2-exploitation.md), [62](62-installation-multi-machines.md) |

### 2.12 Observabilité

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| B1 | Métriques et traces | OpenTelemetry, 263 métriques déclarées, chaîne Vector puis ClickHouse ([26](26-e2b-exploitation.md)) | `Server-Timing` par étape sur chaque create, et logs structurés ([timing.go][f-timing]) ; OpenTelemetry n'est qu'une dépendance indirecte, pas de `/metrics` | **2** | Peu (l'auteur en a besoin, l'agent non) | P à M (compteurs de refus, JSON de bench) | [26](26-e2b-exploitation.md), [33](33-performance-mesures.md) |
| B2 | Raison d'un refus lisible | refus typés par nœud **[doc]** | 503 sans raison structurée | **2** | Oui | P | [24](24-e2b-control-plane.md) |
| B3 | Console de la VM | non étudiée **[incertain]** | console écrite par le shim, plafonnée ([ARCHITECTURE.md][f-arch]) | **1** | Oui (déboguer un boot) | aucun | [10](10-fire2-worker.md) |
| B4 | Banc de performance publié | un benchmark Go de lancement existe (`BenchmarkBaseImageLaunch`, selon [33](33-performance-mesures.md)) ; aucun chiffre officiel vérifiable | mesures de l'auteur dans le README (3, 10, 15 essais), pas de p95 | **2** | Peu | P | [33](33-performance-mesures.md) |

### 2.13 Tests et CI

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| C1 | CI sur chaque PR | workflows `pull-request`, `pr-tests`, `lint`, `validate-openapi` ([pull-request.yml][e-ci]) | **aucune** : pas de `.github/` ; les 301 fonctions `Test…` ne tournent nulle part automatiquement ([63](63-projet-maintenu-portfolio.md)) | **3** | Indirect (projet maintenu) | P | [63](63-projet-maintenu-portfolio.md), [12](12-fire2-exploitation.md) |
| C2 | Tests sur une vraie VM | job `integration_tests` sur un runner dédié `infra-tests` ([integration_tests.yml:29][e-integ]) | tests tagués `integration` et `jailer_e2e`, lancés à la main ; un runner KVM gratuit est possible mais non garanti ([63](63-projet-maintenu-portfolio.md)) | **2** | Indirect | M | [63](63-projet-maintenu-portfolio.md), [41](41-opensandbox-agent-sandbox-daytona-beta9.md) |
| C3 | Tests de cohérence sous faute | test de panne du store Redis ([fault_matrix_test.go][e-fault]) | 21 scénarios de dérive qui rejouent le vrai code | **0** | Oui | aucun | [11](11-fire2-orchestrateur.md) |
| C4 | Releases et migrations vérifiées | `RELEASING.md`, workflow `out-of-order-migrations` ([RELEASING.md][e-release]) | pas de release, pas de tag | **3** | Indirect | P | [63](63-projet-maintenu-portfolio.md) |

### 2.14 Sécurité du plan de contrôle

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| P1 | Authentification API vers worker | mTLS optionnel, coupé par défaut ; API de l'orchestrateur non authentifiée par défaut ([26](26-e2b-exploitation.md)) | gRPC **sans TLS ni authentification** ([worker_pool.go:84][f-grpcinsec], [event_grpc.go:344][f-evgrpc]) ; repli sur « toutes les interfaces » sans Tailscale ([config.go:87][f-bind]) ; le worker est root | **2** (E2B n'est pas exemplaire ici ; le seuil visé est plus haut, critère 12) | Oui, **avant le premier TAP** | P à M | [32](32-firecracker-securite-prod.md), [61](61-securite-egress-secrets.md) |
| P2 | Quotas et inscription | limite de concurrence par équipe ([create_instance.go:400][e-limit]) | `/signup` public ([auth_http.go:27][f-signup]) sans quota, sans limite de débit, TTL sans plafond | **2** | Oui (avant d'ouvrir le réseau sur une démo publique) | P | [61](61-securite-egress-secrets.md), [63](63-projet-maintenu-portfolio.md) |
| P3 | Authentification de l'agent dans la VM | jeton, routes exclues listées ([auth.go:27][e-auth]) | vsock : seul l'hôte joint l'agent (pas d'IP) ; le risque est un guest compromis qui répond mal à l'hôte | **1** | Oui | P (borner les réponses) | [23](23-e2b-envd.md), [41](41-opensandbox-agent-sandbox-daytona-beta9.md) |
| P4 | Données des comptes | — | e-mails stockés sans purge ni suppression ; clé étrangère sans `ON DELETE` ([63](63-projet-maintenu-portfolio.md)) | **2** | Peu | P | [63](63-projet-maintenu-portfolio.md) |
| P5 | Secrets dans un snapshot | — | à traiter avant les snapshots : un snapshot ne doit jamais contenir un vrai secret (donc N3 d'abord) | **3** | Après | inclus dans N3 | [61](61-securite-egress-secrets.md) |

### 2.15 Documentation et projet

| # | Sujet | E2B | fire2 | Écart | Agents | Effort | Détail |
|---|---|---|---|---|---|---|---|
| D1 | Licence | Apache-2.0 ([LICENSE][e-license]) | **aucune** : légalement, personne ne peut s'en servir ni contribuer ; les 38 modules compilés permettent Apache-2.0 ou MIT | **3** | Oui (sans licence, ni agent ni humain ne peut l'adopter) | P (une heure + décision) | [63](63-projet-maintenu-portfolio.md) |
| D2 | Docs d'architecture | `docs/ARCHITECTURE.md` (environ 1 700 lignes non vides) ; `embed/docs/REFERENCE.md` | `ARCHITECTURE.md` et `state-divergence.md`, très instructifs | **1** | Peu | aucun | [10](10-fire2-worker.md), [26](26-e2b-exploitation.md) |
| D3 | Documents de projet | `CONTRIBUTING.md`, `RELEASING.md`, `AGENTS.md`, `CODEOWNERS` | seul le README existe (profil communautaire GitHub à 14 %) | **3** | Indirect | P | [63](63-projet-maintenu-portfolio.md) |
| D4 | Documentation utilisateur | docs en ligne et SDK documentés **[doc]** | un README orienté auteur | **3** | Oui | M | [63](63-projet-maintenu-portfolio.md), [12](12-fire2-exploitation.md) |

## 3. Lecture de la matrice

**Où fire2 est devant (écart 0).** Isolation par jailer (I1), cohérence de l'état (O1), survie des VM au redémarrage du worker (O2), tests de dérive (C3), et le simple fait d'avoir une installation multi-machines là où E2B l'a retirée (M1). Ces points sont rares et chers à construire. La règle qui en découle : chaque nouvelle fonction (réseau, pause) passe par le banc de dérive et par le jailer, jamais à côté.

**Où fire2 est absent (écart 3) et où cela bloque un agent de dev.** Dans l'ordre où un agent le rencontre : réseau sortant (N1), image outillée (R1), exec en flux et processus de fond (X1, X2), fichiers (F1), TTL prolongeable (A5), ports entrants (E1), puis seulement pause et fork (S1 à S3). C'est l'ordre de [60](60-besoins-agents-dev.md), confirmé ici ligne par ligne.

**Ce qu'il ne faut pas combler à l'identique.**

| À ne pas copier d'E2B | Pourquoi | Ligne |
|---|---|---|
| Pool de slots réseau, proxy TCP total, règles iptables par slot | E2B a un service multi-clients ; fire2 a quelques workers | N1, N2 |
| Autoriser tout par défaut en sortie | l'instance de fire2 est ouverte à l'inscription | N2 |
| Firecracker modifié, UFFD, feature flags LaunchDarkly (environ 200) | un projet seul ne peut ni maintenir un fork ni reproduire des mesures pilotées par drapeaux | S1, I4 |
| Lancement sans jailer | recul de sécurité | I1 |
| Entrée par DNS joker comme seule voie, trois générations d'API, API de templates v3 | complexité sans bénéfice pour un seul public | E1, A6, R1 |
| Redis, ClickHouse, Vector, équipes et quotas multi-clients | échelle d'un cloud | O1, B1, P2 |
| Sorties d'`envd` jetées sans tampon, API de fichiers en root | défauts prouvés | X4, F3 |
| Un create qui est toujours une reprise de snapshot | rend dépendant d'un serveur de pages et d'un stockage de templates ; un boot à 0,3-0,45 s suffit | R4, S1 |

**Étapes que la matrice insère dans l'ordre « réseau puis snapshots ».** Même ordre que [81](81-ordre-des-etapes.md) (étapes 1 à 14) ; seules les lignes de la matrice sont ajoutées.
1. Avant le premier TAP : borne de sortie d'exec et TTL prolongeable (X4, A5), CI et licence (C1, D1), authentification API vers worker et enrôlement par jeton (P1, M2), fermeture ou quota de l'inscription (P2), puis montée de Firecracker (I4 : la 1.16.1 a un défaut vsock après reprise, et le format d'état change à chaque version, donc on monte avant d'écrire du réseau et avant tout snapshot). Argument de sécurité : un paquet de la VM vers l'IP Tailscale de l'hôte est une livraison locale que l'adresse d'écoute ne filtre pas **[déduction]** ([61](61-securite-egress-secrets.md)).
2. Le réseau passe avant le premier snapshot **gardé**, et c'est la seule dépendance dure : l'état d'un snapshot enregistre le nom du TAP et la MAC, et le transport MMIO de fire2 ne permet pas d'ajouter une carte après coup ([81](81-ordre-des-etapes.md), **[code]**, non testé ici). Un essai à la main, hors du worker, peut venir plus tôt.
3. Entre réseau et snapshots : image outillée et ressources (R1 à R3), exec en flux, processus de fond, fichiers (X1, X2, F1), banc de dérive qui connaît `PAUSED` (S4), secrets hors VM (N3, P5). Argument : un agent est utilisable sans snapshot, jamais sans exec avec réseau ([60](60-besoins-agents-dev.md)) ; Firecracker coupe les connexions vsock ouvertes à la reprise, donc une commande longue doit pouvoir se rattacher ([23](23-e2b-envd.md)).
4. Avant le premier snapshot de mémoire : le snapshot du disque seul (S2) d'abord, puis le filtre de compatibilité d'hôte (O3, M4). Pour la suite, l'auteur garde la main : [31](31-firecracker-snapshots.md) donne les verrous et [72](72-jeu-apprendre.md) les étapes d'apprentissage, sans solution.

## 4. « Au niveau technique d'E2B » : 15 critères mesurables

**Définition.** fire2 est « au niveau technique d'E2B » quand un agent de dev qui n'a rien d'autre que l'API et le MCP peut faire son travail sur un dépôt réel, aussi vite et aussi sûrement qu'avec E2B sur les 15 critères ci-dessous, **mesurés de façon reproductible** (méthode de [33](33-performance-mesures.md) section 6) sur un hôte réel avec KVM. Ce n'est pas : avoir les mêmes fonctions, ni la même architecture, ni l'échelle d'un cloud. Deux critères (11, 12) sont **au-dessus** d'E2B, parce que le créneau de fire2 est « simple à installer, multi-machines, open source ». Les cibles sont des **jugements** pour une personne seule, à discuter.

Les critères 1 à 8 et 10 reprennent ceux de [33](33-performance-mesures.md) (numéros d'origine entre parenthèses, certains fusionnés) ; les critères 9 et 11 à 15 sont ajoutés. Les mesures de suivi de [33](33-performance-mesures.md) non reprises ici (create vu de l'API, boot de l'invité, surcharge mémoire au repos, débit disque) restent à publier dans le même JSON, sans seuil de réussite.

| # | Critère | E2B | fire2 aujourd'hui | Cible | Comment on le prouve |
|---|---|---|---|---|---|
| 1 | **TTI séquentiel** : create jusqu'à la première commande réussie, vue du client (33 n°1) | 0,45 s médiane (AIMultiple), 0,72 s (LogRocket) **[mesure tierce]** | non mesuré de bout en bout ; ≈ 0,8-1,0 s prévu **[déduction]** ; boot jusqu'à l'agent 0,45 s sur une machine de développement sans l'extension XSAVE ([README.md:183-185][f-readme]) | p50 ≤ 1,0 s, p95 ≤ 2 s | scénario S1 de [33](33-performance-mesures.md) : 200 essais, JSON publié (matériel, commit, versions), froid et chaud séparés, échecs comptés ; Dans `docs/NOT.md` (17.13) : cite le fichier du JSON chaud de 17.2. |
| 2 | **Rafale et fiabilité** (33 n°2 et n°15) | 100 créations simultanées : 1,17 s médiane, 100 % de réussite (ComputeSDK) **[mesure tierce]** | non mesuré ; capacité bornée à 1 slot par vCPU ; refus 503 immédiat | rafale **égale à la capacité du parc** (2 workers de 8 Gio et 4 cœurs : 8, [monitoring.go:79-92][f-cap]) : 100 % de réussite, p95 ≤ 3 s, et la création N+1 refusée en moins d'1 s ; ≥ 99,5 % de réussite sur 1 000 créations dans la capacité ([33](33-performance-mesures.md) §4.2, critères 2 et 15) | scénario S2, 20 rafales par taille, `bench/` dans le dépôt ; version publiée de la mesure : tâches 17.2, 17.11 et 17.12 de la feuille de route ; Dans `docs/NOT.md` : cite le JSON de charge de 17.11 (`rafale`, `cycles`). |
| 3 | **Agent prêt quand le create répond** (33 n°4) | oui : la reprise attend l'init d'`envd` ([sandbox.go:2476][e-ready]) | non : 5 à 7 réponses 503 avant les PR 25 à 27, ~300 ms d'écart ensuite ([33](33-performance-mesures.md)) | 0 réponse 503 au premier exec sur 1 000 créations | boucle create puis exec immédiat, comptage des codes ; test d'intégration en CI ; Dans `docs/NOT.md` : cite le même JSON de charge (`cycles.premier_exec_503`). |
| 4 | **Exec : latence à chaud et bornes** (33 n°6, plus X4) | aucun chiffre public de latence ; défauts connus de sorties jetées | ~7 ms dans la VM ; 380 à 533 ms par l'API avant la PR 28 ; **sortie non bornée** ([client.go:397-399][f-clientout]) ; `sleep 4 &` bloque 4,1 s **[mesure locale]** | p50 ≤ RTT + 30 ms seulement si le plan de contrôle sort du chemin, sinon RTT orchestrateur-worker + 50 ms ([33](33-performance-mesures.md) critère 6) ; sortie de 64 Mio tronquée proprement sans HTTP 500 ; une commande avec un petit-enfant en fond rend la main à la fin de son processus principal ; un timeout tue l'arbre | scénario S3 (1 000 `true`) + trois tests de régression du bug reproduit, avec et sans connexion réutilisée ; Dans `docs/NOT.md` : cite un test de bornes de l'étape 2 (`TestExecReturnsWhenABackgroundProcessKeepsTheOutputOpen`, `TestExecTimeoutKillsTheWholeProcessGroup` ou `TestExecRouteReportsTruncatedOutput`) et dis que le chiffre est `exec_chaud_ms`. Pour la sortie de 64 Mio, cite la démo de 2.8 (`exec64_http=http=200`, `stdout_tronque=true`) et dis que le cas « connexion réutilisée » n'y est pas prouvé. |
| 5 | **Reprise depuis une pause** (33 n°7) | ≈ 1 s **[doc]** ; 0,21 s (AIMultiple), 0,66 s (LogRocket) **[mesure tierce]** | n'existe pas | p50 ≤ 1 s pour 256 Mio, **mesuré jusqu'au premier exec réussi**, pas jusqu'au retour de l'appel de chargement ([50](50-papiers.md)) | benchmark pause/reprise, page cache vidé avant chaque reprise, état du disque vérifié par somme de contrôle ; version publiée de la mesure : tâches 17.2, 17.11 et 17.12 de la feuille de route ; Dans `docs/NOT.md` : cite le JSON froid de 17.2, qui vide le cache de pages avant chaque reprise. |
| 6 | **Durée d'une pause** (33 n°8) | ≈ 4 s par Gio **[doc]** | n'existe pas | ≤ 2 s pour 256 Mio ; la taille d'une pause suit ce qui a changé, pas la taille de la VM | même banc, avec la taille des fichiers produits dans le JSON ; version publiée de la mesure : tâches 17.2, 17.11 et 17.12 de la feuille de route ; Dans `docs/NOT.md` : cite le JSON froid et dis que la taille d'une pause n'y est pas : la seconde moitié du critère n'est pas mesurée. |
| 7 | **Taille et densité** (33 n°11 et n°12) | jusqu'à 8 vCPU / 8 Gio, 32 / 32 sur demande ; 200 sandboxes par nœud par défaut | 1 vCPU / 256 Mio, plafond dur ([monitoring.go:44-47][f-mon]) ; un worker de 1 Gio en porte 2 ([monitoring.go:79-82][f-cap]) | taille paramétrable jusqu'à 2 vCPU / 1 Gio ; densité à fixer par taille une fois le modèle de capacité revu (aujourd'hui : 1 slot par cœur et 320 Mio par slot, soit 4 sandboxes sur un hôte de 8 Gio et 4 cœurs, [33](33-performance-mesures.md) §4.2) ; 0 OOM sur une heure à pleine capacité ; viser plus que 1 sandbox par cœur demande de décider d'une surcharge CPU **[déduction]** | test de charge d'une heure, `dmesg` et compteurs OOM dans le JSON ; refus lisible au-delà de la capacité (O4) ; version publiée de la mesure : tâches 17.2, 17.11 et 17.12 de la feuille de route ; Dans `docs/NOT.md` : cite le JSON de l'heure (17.12). La taille paramétrable jusqu'à 2 vCPU et 1 Gio vient de l'étape 9 : `not met` si tu ne la prouves pas. |
| 8 | **Réseau sortant** (33 n°13, plus N1, N2) | `iperf3` non publié ; Firecracker : +0,06 ms, 14,5 Gbit/s (non vérifié en CI) ; autorise tout par défaut | n'existe pas (`lo` seulement, [init_linux.go:135-150][f-lo]) | `iperf3` ≥ 1 Gbit/s, RTT ajouté < 1 ms ; **refus par défaut** vers l'hôte, le tailnet, les plages privées et les métadonnées ; IPv6 coupé ou filtré | `iperf3` sur un hôte KVM + une suite de tests « depuis la VM, joindre X doit échouer » (liste de 20 destinations interdites) ; version publiée de la mesure : tâches 17.2, 17.11 et 17.12 de la feuille de route ; Dans `docs/NOT.md` : cite `iperf3_mbit` et `rtt_ajoute_ms` du JSON de l'heure (17.12), comparés à 1 Gbit/s et 1 ms, et dis si `FIRE2_NET_TX_MBIT` (7.7, option) bornait le débit. Refus : cite `TestGuardApplied` (6.4) et la sonde de 6.11 (vingt-cinq destinations depuis la VM : dix-huit IPv4 jetées en silence, sept refusées d'emblée, dont multicast, diffusion et IPv6). `not met` si tu as réduit cette liste sous vingt, ou si le serveur `iperf3` n'est pas dans le réseau local de l'hôte (le chiffre mesure alors le lien de l'hôte, pas fire2). |
| 9 | **Scénario complet d'un agent de dev** | l'écosystème (SDK, `envd`, templates) le permet ; non mesuré ici | **échoue dès `git clone`** (pas de réseau), puis trois fois derrière ([60](60-besoins-agents-dev.md)) | le scénario d'acceptation de [60](60-besoins-agents-dev.md) §7.2 (cloner Express v5.3.0, `npm ci`, tests, lancer un serveur et l'appeler) réussit de bout en bout, 10 fois sur 10, et finit par pousser une branche et rendre l'adresse qui ouvre la pull request ; la personne garde la main sur l'ouverture | script versionné, lancé chaque semaine sur un hôte KVM (critère 13) ; sortie archivée, avec l'adresse rendue ; Dans `docs/NOT.md` : cite le JSON de charge de 17.11 (`scenario`) ; le test est `TestRecetteDevAgent` (10.16). |
| 10 | **Suppression et absence de fuite** (33 n°9, plus scénario S4) | — | arrêt 50-64 ms (PR 25) ; suppression complète non chiffrée | suppression ≤ 300 ms ; après 500 cycles create / exec / delete en 30 min : 0 volume dm, 0 netns, 0 cgroup, 0 dossier de jail restant, mémoire de l'hôte stable | scénario S4 + audit des restes écrit dans le JSON (liste de [ARCHITECTURE.md][f-arch]) ; Dans `docs/NOT.md` : cite le JSON de charge de 17.11 (`restes_avant`, `restes_apres`, `memoire`, `cycles.suppression_p50_ms`). |
| 11 | **Isolation et plan de contrôle** (nouveau) | pas de jailer ; mTLS coupé par défaut ; API non authentifiée par défaut **[code]** | jailer obligatoire (**mieux qu'E2B**, [jailer.go:114-139][f-jailer]) ; gRPC sans authentification ([worker_pool.go:84][f-grpcinsec]) ; hôte non durci | un appel gRPC sans jeton est refusé des deux côtés ; un worker s'enrôle par jeton à usage limité ; un paquet de la VM vers l'IP de l'hôte et vers le port gRPC est refusé ; noyau hôte à jour des correctifs du tap ; contrôle de l'hôte (SMT, KSM, swap) dans `doctor` | tests automatiques de refus ; scan de ports depuis une VM ; sortie de `doctor` archivée ; revue selon [32](32-firecracker-securite-prod.md) ; Dans `docs/NOT.md` : cite les tests de refus des étapes 3 et 6. La clause « noyau à jour des correctifs du tap » ne se prouve pas par `fire2 doctor`, dont le contrôle `kernel` ne fait que prévenir (`WARN`, 7.1) : vérifie à la main avec la table de ta distribution, écris dans la colonne ce que tu as vérifié et la date, sinon `not met`. |
| 12 | **Installation** (nouveau, au-dessus d'E2B) | une machine : `docker compose up` après `preflight` ; plusieurs machines : retiré **[doc]** | un `.env`, 6 commandes `make`, 2 fichiers édités à la main, 14 étapes ([12](12-fire2-exploitation.md)) ; noyau et rootfs fournis par l'auteur | **1 commande** pour un premier nœud tout-en-un ; **2 commandes** pour ajouter un worker (une pour créer le jeton, une sur le worker, [62](62-installation-multi-machines.md)) ; noyau et rootfs publics, versions épinglées, sha256 vérifié | une personne qui n'est pas l'auteur, sur une machine vierge, avec un chronomètre : de la machine nue à la première commande exécutée ; durée et étapes notées dans le dépôt ; Dans `docs/NOT.md` : cite le chiffre `ms=` de la section « mesure de l'installation » de `docs/install.md` (11.10), avec le nombre de commandes. `not met` tant qu'une autre personne n'a pas refait l'installation (11.12, option). |
| 13 | **Tests et CI** (nouveau) | CI sur chaque PR et tests d'intégration sur un runner dédié ([pull-request.yml][e-ci], [integration_tests.yml:29][e-integ]) | aucune CI ; 301 tests jamais lancés automatiquement ([63](63-projet-maintenu-portfolio.md)) | `go test` et `go vet` verts à chaque PR ; tests sans root dans la CI ; test `integration` à chaque PR ; `jailer_e2e` et le scénario du critère 9 chaque semaine (pas chaque nuit) sur un hôte KVM, sans bloquer les PR, avec la date du dernier passage lisible dans le dépôt | un badge vert sur le README ; historique d'exécutions ; fichier daté du dernier passage hebdomadaire ; sonde KVM de [63](63-projet-maintenu-portfolio.md) §5.4 ; Dans `docs/NOT.md` : cite `tools/kvm-weekly.sh`, le minuteur hebdomadaire de 17.4 (`jailer_e2e` et la recette de 10.16, critère 9). Vérifie aussi `go test` et `go vet` à chaque PR (étape 1), le badge du README (1.5) et `docs/e2e-historique.md` (17.4, commité) : cite-les, et `not met` si l'un manque. |
| 14 | **Maintenance et versions** (nouveau) | releases, `RELEASING.md`, Apache-2.0 | Firecracker 1.16.1 hors support depuis le 2026-12-03 ; pas de release, pas de licence ([63](63-projet-maintenu-portfolio.md)) | licence posée ; Firecracker dans la plage supportée (au plus une version mineure de retard) ; retard de version de Firecracker imprimé par le passage hebdomadaire du critère 13 ; une release étiquetée par jalon ; temps de maintenance : une estimation à relever soi-même (5-8 h par mois visées), pas une preuve | `LICENSE` et tags dans le dépôt ; ligne « version de Firecracker » imprimée par le passage hebdomadaire ; journal des heures tenu par la personne (estimation) ; Dans `docs/NOT.md` : cite la licence de 1.1 et `TestFirecrackerVersionMentionsAgree` (4.1) ; le retard de Firecracker est `retard_mineures=` de `docs/last-e2e.txt` (17.4), qui doit valoir 0 ou 1. Le journal des heures reste une estimation : `not met` pour ce qui n'est pas prouvé. |
| 15 | **Surface minimale de l'API pour un agent** (nouveau, de [60](60-besoins-agents-dev.md)) | exec en flux, processus de fond, fichiers, PTY, ports, pause, idempotence, erreurs JSON avec `Should-Retry` | 1 appel `exec` non interactif ; 5 routes ([http.go:52-58][f-routes]) ; TTL absolu ; erreurs en texte brut | 6 sur 6 : exec suivi en direct avec reprise après coupure (lecture par curseur ou flux), processus de fond, fichiers (écrire, lire, lister), TTL prolongeable, idempotence du create, erreurs JSON avec indication de nouvelle tentative ; outils MCP correspondants | un test de contrat par fonction (6 tests), sans exiger qu'il passe par le MCP ; liste tenue dans la doc de l'API ; Dans `docs/NOT.md` : la ligne cite la seule preuve `TestCreateIdempotent` (17.10) ; la colonne du critère liste les autres tests de contrat : `TestLogCursorReplaysWithoutDuplicates` (8.4, exec suivi avec reprise), `TestStartProcessIsListedAndKeepsItsExitCode` (8.2), `TestFilesPutStreamsTheBodyInChunks` (10.5), `TestFilesGetAnswers404BeforeAnyByte` (10.4), `TestFilesListReturnsTheAgentEntries` (10.6), `TestSetTimeoutRoute` (2.8) et `TestErrorShape` (17.8). |

**Cibles ajustées le 24/12/2026, en écrivant la feuille de route**, à ce qu'une personne seule peut prouver. Critère 9 : le scénario finit par pousser une branche et rendre l'adresse de la pull request, parce que l'ouverture reste un geste de la personne. Critère 13 : `integration` tourne à chaque PR, `jailer_e2e` et le scénario du critère 9 chaque semaine au lieu de chaque nuit, parce qu'un hôte KVM de nuit est une charge de plus à tenir seul ; la date du dernier passage est lisible dans le dépôt. Critère 14 : le retard de Firecracker est imprimé par le passage hebdomadaire, et le temps de maintenance reste une estimation de la personne, pas une preuve. Critère 15 : l'exec est suivi en direct avec reprise après coupure (curseur ou flux), et le test de contrat de chaque fonction n'a plus à passer par le MCP. Critères 2, 5, 6, 7 et 8 : les cibles ne changent pas, mais la version publiée de la mesure est celle des tâches 17.2, 17.11 et 17.12 de la feuille de route.

**Ce qui n'est volontairement pas un critère** : « démarrer en 150 ms » (aucune source indépendante, aucune définition, [33](33-performance-mesures.md)), le nombre de langages de SDK, le nombre de templates, la compatibilité avec le SDK d'E2B (un choix, ligne A6, pas un besoin), et tout critère d'échelle de cloud (milliers de nœuds, quotas par équipe).

**Où en est fire2 aujourd'hui.** Aujourd'hui, fire2 satisfait **0 critère sur 15** en entier : le 11 est partiellement tenu (jailer), le 10 partiellement (arrêt rapide, reste non mesuré). Cela ne veut pas dire que le code est faible ; le code lu est de bonne qualité ([10](10-fire2-worker.md)). Cela veut dire que la preuve et la surface produit manquent.

## 5. Pour fire2

- **À copier** : le protocole TTI de ComputeSDK et un JSON de bench par run ; le `preflight` avec lignes `FIX:` ; le téléchargement vérifié par sha256 ; la clé d'idempotence ; le contrat d'erreur JSON avec `Should-Retry` ; un hôte KVM pour des tests de nuit ; la licence Apache-2.0 ou MIT.
- **À simplifier** : le réseau (un schéma où chaque VM voit les mêmes noms et la même IP, NAT à l'extérieur : à décider avant tout snapshot) ; l'image (une seule image de dev bien faite avant d'écrire des templates) ; le multi-machines (jeton d'enrôlement, puis connexion initiée par le worker) ; l'observabilité (compteurs de refus + JSON de bench, pas de ClickHouse).
- **À ne pas copier** : voir le tableau de la section 3. Ajouter : ne pas lancer de campagne de compatibilité avec le SDK d'E2B avant d'avoir les critères 8, 9 et 15.
- **Ce que ça change pour l'ordre** : réseau minimal puis snapshots reste défendable, avec deux étapes insérées (section 3) et une porte de sécurité avant le premier TAP. Les snapshots sont à l'auteur : cette matrice ne livre que les critères 5 et 6 (cibles et preuve), les verrous de [31](31-firecracker-snapshots.md) et le piège de version.

## Incertitudes

- **Les efforts (P, M, G) et les cibles des critères sont des jugements**, pas des mesures. Les seuls chiffres d'effort venus des documents sont ceux de [26](26-e2b-exploitation.md), [63](63-projet-maintenu-portfolio.md) et [72](72-jeu-apprendre.md), eux-mêmes des déductions.
- **Aucune VM n'a tourné** pour ce document (pas de `/dev/kvm`) : toutes les valeurs « fire2 aujourd'hui » de temps viennent du README de l'auteur ou des documents de la série, et le TTI vu de l'API n'a jamais été mesuré. Les valeurs d'E2B sont des mesures de tiers, avec des gabarits différents (2 vCPU / 4 Gio chez AIMultiple, 8 vCPU / 16 Gio chez ComputeSDK) : elles ne se comparent pas à un gabarit de 1 vCPU / 256 Mio.
- **La matrice repose sur les 25 documents de `recherche/`.** Tous les liens de code de la section Sources ont été contrôlés par script (fichier présent, ligne dans le fichier) et les extraits relus à la relecture du 23/12 ; quelques numéros de ligne désignent le début d'un bloc et non la phrase exacte. Les autres faits sont repris des documents numérotés, sans relecture du code : ils portent leurs liens dans ces documents, vers lesquels renvoie la dernière colonne.
- **E2B**, secrets : le proxy de substitution et le coffre ne sont pas dans le code ouvert lu ; une partie du comportement d'E2B est pilotée par des feature flags dont les valeurs de production sont inconnues. L'écart sur I2 (durcissement de l'hôte) et B3 (console) est donc **[incertain]** côté E2B.
- **Effet de seuil de l'échelle** : un 0 (fire2 devant) ne veut pas dire « sans défaut » ; O1 et I1 ont eux-mêmes des points ouverts dans [10](10-fire2-worker.md) et [11](11-fire2-orchestrateur.md).
- **Compatibilité E2B (A6)** : le risque principal (variables dépréciées, DNS joker obligatoire) dépend de la prochaine version majeure du SDK, dont la date est inconnue.

## Sources

Code, liens permanents (les extraits ont été relus dans les clones épinglés) :

[f-lo]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L135-L150
[f-shimns]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198
[f-bootargs]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54
[f-jailer]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114-L139
[f-fsize]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47
[f-arch]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md
[f-diverg]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md
[f-agentexec]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45
[f-clientout]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L397-L399
[f-mon]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L44-L47
[f-cap]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L79-L82
[f-sched]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L49
[f-heartbeat]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/heartbeat.go#L23
[f-grpcinsec]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L84
[f-evgrpc]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L344
[f-register]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L124
[f-bind]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L87
[f-routes]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L52-L58
[f-ttl]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L121-L122
[f-signup]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L27
[f-mcp]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L66-L122
[f-mcpurl]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L26
[f-timing]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/timing/timing.go#L1-L5
[f-readme]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L183-L185
[e-script]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/script_builder.go#L54-L62
[e-slot]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L33-L45
[e-pool]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L27-L33
[e-fw]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L22-L37
[e-proxy]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/proxy.go#L171-L180
[e-connect]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/process/connect.go#L19
[e-oom]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/process/handler/handler.go#L29
[e-fsproto]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/spec/filesystem/filesystem.proto#L7
[e-download]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/download.go#L89
[e-dir]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/filesystem/dir.go#L138
[e-builder]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/template/build/builder.go#L221-L231
[e-ready]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go#L2476
[e-fork]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/handlers/sandbox_fork.go#L60
[e-idem]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/middleware/idempotency/middleware.go#L13
[e-evict]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/evictor/evict.go#L24
[e-reconcile]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/sandbox/store.go#L407
[e-reclaim]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/cfg/model.go#L142
[e-selfhost]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/self-host.md#L3
[e-mtls]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/mtls/doc.go#L1
[e-compose]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/compose/README.md
[e-preflight]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/compose/scripts/preflight.sh#L21
[e-fetch]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/embed/compose/scripts/fetch-artifacts.sh#L22
[e-ci]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/.github/workflows/pull-request.yml
[e-integ]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/.github/workflows/integration_tests.yml#L29
[e-fault]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandboxstore/storage/redis/fault_matrix_test.go#L18
[e-release]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/docs/RELEASING.md
[e-limit]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/api/internal/orchestrator/create_instance.go#L400
[e-auth]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/auth.go#L27
[e-license]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/LICENSE
[s-create]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/index.ts#L281
[s-gethost]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/index.ts#L553
[s-stdin]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/commands/index.ts#L218
[f-fcver]: https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38
[fc-policy]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/RELEASE_POLICY.md#L93-L96
[e-slotip]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/slot.go#L281
[e-egress]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L176-L190
[e-retain]: https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/process/service.go#L30
[s-allowout]: https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L262
[fc-prodhost]: https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L367-L370

Documents de la série qui portent les preuves détaillées : [10](10-fire2-worker.md), [11](11-fire2-orchestrateur.md), [12](12-fire2-exploitation.md), [20](20-e2b-reseau.md), [21](21-e2b-snapshots.md), [22](22-e2b-templates-rootfs.md), [23](23-e2b-envd.md), [24](24-e2b-control-plane.md), [25](25-e2b-sdk-api.md), [26](26-e2b-exploitation.md), [30](30-firecracker-reseau.md), [31](31-firecracker-snapshots.md), [32](32-firecracker-securite-prod.md), [33](33-performance-mesures.md), [40](40-microsandbox-cubesandbox.md), [41](41-opensandbox-agent-sandbox-daytona-beta9.md), [42](42-lignee-firecracker.md), [50](50-papiers.md), [60](60-besoins-agents-dev.md), [61](61-securite-egress-secrets.md), [62](62-installation-multi-machines.md), [63](63-projet-maintenu-portfolio.md), [72](72-jeu-apprendre.md).

Pages web : voir les listes de sources de [33](33-performance-mesures.md) (ComputeSDK, AIMultiple, LogRocket, E2B persistence) ; aucune page n'a été relue directement pour ce document.
