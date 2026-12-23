# Les papiers de recherche utiles

Document de recherche du 23/12/2026. Périmètre : les articles qui expliquent pourquoi et comment les snapshots de microVM marchent, ce qu'ils coûtent, et ce que 2025-2026 a ajouté pour les sandboxes d'agents. Tous les papiers cités ont été téléchargés et lus (texte intégral) sauf ceux marqués « résumé seul ».

## En bref

- Pour coder les snapshots, cinq papiers suffisent : REAP (pourquoi la restauration paresseuse est lente), FaaSnap (comment on la rend rapide avec des outils standards), « Restoring Uniqueness » (le piège de sécurité du clonage), Lambda ATC 2023 (le disque, côté rootfs) et DeltaBox (le cas des agents : disque et mémoire cohérents, reprise en millisecondes). Le reste est à lire après, ou culture.
- Le chiffre qui structure tout : une fonction restaurée depuis un snapshot met en moyenne **95 % de temps en plus** à traiter sa requête qu'une fonction déjà en mémoire, à cause des page faults servis un par un [REAP, résumé ; mesure de 2021 sur SSD SATA, page cache vidé avant chaque appel froid]. Un snapshot « naïf » n'est donc pas un gain gratuit : il faut mesurer le temps jusqu'à la première réponse de l'agent, pas le temps de `LoadSnapshot`.
- Le meilleur chiffre sur E2B vient de DeltaBox (SJTU/Huawei, ATC 2026), mesuré sur un E2B auto-hébergé dont la version n'est pas donnée : checkpoint 1072,0 ms, restauration 424,7 ms, dont 61 % à attendre que l'agent dans la VM réponde de nouveau. Pour fire2, l'agent PID 1 sur vsock doit donc être prêt tout de suite après la reprise.
- Aucun papier n'invalide l'ordre « réseau puis snapshots » de l'auteur, et la doc de Firecracker le renforce : le snapshot enregistre le périphérique réseau (nom du TAP, adresse invitée), donc le schéma réseau fait partie de ce que le snapshot fige. Voir « Ce que ça change pour fire2 ».
- À ne pas copier d'E2B : le prefetch à drapeaux de fonctionnalité (LaunchDarkly), la couche d'histogrammes par équipe, tout ce qui sert un service multi-tenant payant. Les papiers confirment qu'il faut d'abord mesurer, puis optimiser.
- Les travaux 2025-2026 sur les agents (DeltaBox, Crab, AgentFS, Planarian, TideSand, Yucca) sont des préprints récents, pour la plupart non relus par des pairs. Un seul (DeltaBox) annonce une acceptation (ATC 2026). Leurs chiffres sont des mesures des auteurs.

## Comment lire ce document

- Format de chaque fiche : question, méthode, résultat chiffré avec son contexte, limite, ce que ça change pour fire2, difficulté pour l'auteur (1 = lisible en une soirée, 5 = demande de la théorie système avancée).
- Étiquettes : **[doc]** affirmé par le papier, **[mesure tierce]** mesuré par les auteurs du papier, **[déduction]** ma conclusion, **[incertain]** non vérifié, **[code]** lu dans le code cloné.
- Les numéros de page ne sont pas donnés : les sections sont nommées, car la numérotation des PDF varie selon la version.

## Classement

| Rang | Papier | Difficulté | Pourquoi ce rang |
|---|---|---|---|
| Avant | REAP / vHive (ASPLOS 2021) | 2 | Mesure le problème de base des snapshots Firecracker |
| Avant | FaaSnap (EuroSys 2022) | 3 | Solution avec mmap et page cache, sans userfaultfd |
| Avant | Restoring Uniqueness in MicroVM Snapshots (2021) | 2 | Sécurité : sans lui, le premier snapshot cloné est incorrect |
| Avant | On-demand Container Loading in AWS Lambda (ATC 2023) | 3 | Le disque : rootfs en blocs, copy-on-write, cache |
| Avant | DeltaBox (ATC 2026) | 4 | Mesure le checkpoint et la restauration d'E2B sur une charge d'agent (TrEnv-X et Yucca comparent aussi à E2B, sur d'autres métriques) |
| Avant | Firecracker (NSDI 2020) | 1 | Cadre : pas de snapshot, mais le modèle de pool et de jailer |
| Après | Catalyzer (ASPLOS 2020) | 4 | Origine du schéma « image + mmap + copy-on-write » ; PDF non obtenu |
| Après | SEUSS (EuroSys 2020) | 4 | Snapshots empilés (base + différences) et partage de pages |
| Après | TrEnv / TrEnv-X (SOSP 2024, arXiv 2025) | 4 | Compare à E2B sur des agents réels (démarrage, mémoire) ; page cache dupliqué |
| Après | Spice / SHELF (arXiv 2509.14292, OSDI 2026) | 5 | Montre que, pour des processus, le noyau et non le disque limite la restauration |
| Après | AgentFS (arXiv 2612.33321) | 4 | Disque d'agent : versions en DAG, rollback |
| Après | Crab (arXiv 2604.28138) | 3 | 75 % des tours d'agent ne changent rien : checkpoint sélectif |
| Après | Safe to Resume? (arXiv 2608.29381) | 3 | Failles de sécurité du rollback d'agent |
| Après | Microarchitectural Security of Firecracker (2023) | 3 | Réglages de l'hôte : SMT, KSM, mitigations |
| Culture | Sabre (OSDI 2024), SnapShare, Aquifer, SnapBPF, FaaSMem, Pronghorn, RainbowCake, How does it function, Planarian, TideSand, AgentCgroup, Yucca | 3 à 5 | Utile pour le vocabulaire et pour savoir ce qui existe |

---

## Les cinq essentiels, avec guide de lecture

### 1. REAP / vHive : « Benchmarking, Analysis, and Optimization of Serverless Function Snapshots »

[arXiv 2101.09355](https://arxiv.org/pdf/2101.09355), Ustiugov, Petrov, Kogias, Bugnion, Grot, ASPLOS 2021. Difficulté 2.

**Question.** Pourquoi une microVM Firecracker restaurée depuis un snapshot est-elle lente alors que le snapshot évite le boot ?

**Méthode.** Les auteurs construisent vHive (Knative + containerd + Firecracker), vident le page cache de l'hôte avant chaque invocation « froide », tracent chaque page invitée touchée avec userfaultfd, et comparent trois états : VM en mémoire (warm), snapshot standard, snapshot avec prefetch (REAP).

**Résultats chiffrés [mesure tierce].** Contexte : invité 1 vCPU / 256 Mio, noyau invité 4.14, hôte Ubuntu 18.04 noyau 4.15, SSD SATA3 (pic mesuré 850 Mo/s), 48 cœurs logiques, Firecracker avec snapshots, neuf fonctions Python de FunctionBench plus un `helloworld` (le Go est l'orchestrateur vHive, pas les fonctions).
- Temps d'exécution depuis snapshot supérieur de 95 % en moyenne à celui d'une VM en mémoire. Cause : des milliers de page faults servis un par un, sur le chemin critique (section « Cold-start latency »).
- Ensemble de travail (working set) : 8 à 99 Mo, 24 Mo en moyenne, soit 3 à 39 % (9 % en moyenne) de l'empreinte mémoire de l'invité. Boot à froid : 148 à 256 Mo touchés. Un snapshot ne charge donc que les pages utiles.
- Stabilité : pour 7 fonctions sur 10, plus de 97 % des pages sont identiques d'une invocation à l'autre ; pour les trois fonctions à grosse entrée (1 à 10 Mo), plus de 76 %.
- Helloworld, snapshot standard : 50 ms de restauration de la VMM, puis 182 ms d'exécution (1 ms en warm). Bande passante du SSD utilisée : 43 Mo/s, moins de 5 % du pic.
- Lecture 4 Ko seule : 32 Mo/s ; 16 lectures de 4 Ko en parallèle : 360 Mo/s ; une grosse lecture de plusieurs Mo : 533 à 850 Mo/s.
- Étapes de REAP (`helloworld`, §6.2) : page faults traités en parallèle, invocation ×1,9 plus rapide (118 ms) ; puis le fichier compact « WS file » lu d'un coup : le chargement des pages du working set prend 29 ms (3,1 fois moins que par lectures de pages en parallèle) ; puis lecture en `O_DIRECT`, hors page cache : 15 ms. Ces 29 et 15 ms mesurent le chargement des pages, pas l'invocation entière. REAP complet : 1,04 à 9,7 fois plus rapide, **3,7 fois en moyenne**. Même test sur HDD : ×5,4 en moyenne.
- Coût d'enregistrement de la première invocation : +15 à +87 % (28 % en moyenne). **[incertain]** : dans le PDF la fourchette sort du texte comme « 1587 % » (tiret perdu) ; le texte donne 12 à 34 % pour la plupart des fonctions et 87 % pour `image_rotate`.
- Concurrence (helloworld) : REAP passe de 70 ms à 185 ms de 1 à 8 arrivées simultanées ; le snapshot standard croît presque linéairement. Débit SSD obtenu : 32 Mo/s (une instance) à 81 Mo/s (64) pour le standard, 118 à 493 Mo/s pour REAP.

**Limites.** Le fichier de working set est enregistré à la première invocation : si l'entrée change beaucoup (cas `video_processing`), les pages manquantes se paient une par une. Un seul SSD local, des fonctions courtes et sans état. La section 7.3 (« Security Concerns ») note que des clones d'un même snapshot partagent l'état du générateur aléatoire et la disposition mémoire (ASLR), et propose de régénérer périodiquement le snapshot. REAP lit le WS file en `O_DIRECT` : il se prive du page cache, ce que FaaSnap lui reproche.

**Pour fire2.** Une charge d'agent n'est pas une fonction de 50 ms, mais le mécanisme est le même : après `LoadSnapshot`, chaque page touchée en premier fait un aller-retour disque. [déduction] Avec 256 Mio par VM (la taille actuelle de fire2), le working set est de l'ordre de dizaines de Mo : on peut le mesurer.

**Guide de lecture.** Lire : résumé, §1, §3 (vHive, rapidement), §4 (toute la caractérisation), §5.1 à 5.2 (REAP), §6.1 à 6.3, §7 (discussion). Sauter : détails de Knative, §8.
Savoir répondre après :
1. Que se passe-t-il exactement, côté noyau, quand l'invité touche une page non chargée ? Qui sert le fault ?
2. Pourquoi 16 petites lectures en parallèle vont-elles bien plus vite qu'une seule ?
3. Qu'est-ce qui rend un working set « stable », et qu'est-ce qui le casse ?
4. Quelle est la différence entre mesurer le temps de restauration de la VMM et le temps jusqu'à la première réponse utile ?
5. Quel problème de sécurité REAP cite-t-il, et pourquoi change-t-il le fonctionnement d'un snapshot cloné ?

### 2. FaaSnap : « FaaS Made Fast Using Snapshot-based VMs »

[PDF des auteurs](https://www.sysnet.ucsd.edu/~voelker/pubs/faasnap-eurosys22.pdf), Ao, Porter, Voelker, EuroSys 2022. Difficulté 3. Code : [github.com/switch-container/faasnap](https://github.com/switch-container/faasnap).

**Question.** Peut-on faire mieux que REAP sans bloquer l'invité pendant le chargement et sans perdre quand l'entrée change ?

**Méthode.** Un démon Go (environ 2 500 lignes) autour d'un Firecracker modifié. Quatre idées : (1) *concurrent paging* : l'invité démarre tout de suite, un chargeur lit le working set en arrière-plan ; (2) *mincore* au lieu d'userfaultfd pour enregistrer les pages (pages présentes dans le page cache de l'hôte) ; (3) *loading set* : working set sans les pages à zéro, dans un fichier compact trié ; (4) *per-region mapping* : zones de mémoire mappées différemment selon leur contenu (zéros, non-zéros, loading set).

**Résultats chiffrés [mesure tierce].** Contexte : hôte AWS c5d.metal 96 vCPU, NVMe (1589 Mo/s), invité 2 Go / 2 vCPU, noyau hôte 5.4, page cache vidé avant chaque test.
- Jusqu'à **3,5 fois** plus rapide que REAP (résumé). En moyenne 2,0 fois mieux que le snapshot Firecracker standard et 1,4 fois mieux que REAP.
- En moyenne seulement **3,5 % plus lent** que des snapshots entièrement en cache mémoire.
- Entrée différente entre enregistrement et test : avantage sur REAP de 1,55 (entrée plus grosse au test) contre 1,16 (plus petite).
- Disque distant (EBS) : le snapshot standard est 33 % plus lent que sur NVMe local ; FaaSnap 28 % plus lent que lui-même en local, mais 2,06 fois plus rapide que le standard et 1,20 fois plus rapide que REAP.
- Piège invité/hôte (« semantic gap ») : une page anonyme de l'invité qui a besoin d'une page de zéros déclenche, sur l'hôte, une lecture disque inutile si la mémoire est mappée sur le fichier. Solution : mapper les régions de zéros en anonyme. L'autre solution (faire nettoyer les pages libérées par le noyau invité) coûte environ 10 % du temps d'exécution invité.

**Limites.** Firecracker modifié (environ 200 lignes de Rust ; je n'ai pas vérifié ce qui est entré dans la version amont **[incertain]**), noyau invité modifié dans une des variantes pour nettoyer les pages libérées, pas de multi-locataire, snapshot de 2 Go non compressé.

**Pour fire2.** Idée directement transposable [déduction] : mesurer d'abord (quel est le taux de pages à zéro dans un snapshot de VM d'agent ?), puis choisir. L'option `Uffd` de Firecracker est documentée [code : [snapshot-support.md:465](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L465)] ; le papier montre qu'on peut aussi s'en passer.

**Guide de lecture.** Lire : résumé, §1, §2, §3 (observations sur les page faults), §4 (conception, en détail : 4.2 à 4.7), §6.2, 6.5 à 6.7. Sauter : §5 sur l'implémentation. Lire quand même §7.4 (sécurité des snapshots, courte).
Savoir répondre après :
1. Différence entre faute majeure et mineure d'une page, et pourquoi le page cache de l'hôte compte.
2. Pourquoi le zéro-page pose-t-il un problème entre invité et hôte, et comment le per-region mapping le résout ?
3. Que perd-on en passant d'userfaultfd à mincore pour enregistrer ? Que gagne-t-on ?
4. Pourquoi charger en arrière-plan sans bloquer ? Quel risque pour la cohérence ?
5. Quel est le coût du premier enregistrement et quand l'amortit-on ?

### 3. « Restoring Uniqueness in MicroVM Snapshots »

[arXiv 2102.12892](https://arxiv.org/pdf/2102.12892), Brooker, Catangiu, Danilov, Graf, MacCarthaigh, Sandu (AWS), 2021. Difficulté 2. Court (7 pages dans la version arXiv, qui contient encore un « TODO% » à la place d'un chiffre).

**Question.** Quand on clone N VM depuis un snapshot, tout est identique : nombres aléatoires, UUID, jetons. Comment restaurer l'unicité ?

**Méthode.** Analyse des cas (PRNG noyau, PRNG en espace utilisateur comme OpenSSL ou Java `SecureRandom`, identifiants uniques) et comparaison de trois solutions : `MADV_WIPEONSUSPEND` (le noyau efface des pages marquées à la suspension), `VmGenId` (identifiant de génération défini par Microsoft) et `SysGenId` (version générale sous Linux, avec notification).

**Résultats chiffrés [mesure tierce].** Contexte : x86 EC2 m5.12xlarge, micro-benchmarks.
- Boot microVM environ 200 ms, caché par un pool de microVM pré-bootées ; restauration de snapshot Firecracker « aussi bas que 4 ms » (leur expérience, sans détail de charge).
- Réensemencer 32 octets depuis `/dev/urandom` : 11 µs en moyenne ; depuis RDRAND/RDSEED : 0,6 µs. Tester la page de garde à chaque appel divise par 13 le débit dans le cas extrême d'un simple compteur de nonce (incrément de 128 bits) ; dès que l'appel fait un vrai travail (générateur `md_rand` d'OpenSSL), la différence n'est pas significative (section d'évaluation).

**Limites.** Les solutions demandent que les bibliothèques de chiffrement coopèrent ; l'entropie du noyau invité est le cas facile, les PRNG utilisateur le cas difficile.

**Pour fire2 [code].** Firecracker active toujours VMGenID ; à la reprise, il écrit un nouvel identifiant et injecte une interruption avant de relancer les vCPU ([snapshot-support.md:700-703](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L700)). Avec Linux ≥ 5.18 le PRNG noyau est réensemencé, mais « identifiants uniques, nombres aléatoires en cache, jetons cryptographiques » restent **répliqués** ([snapshot-support.md:706-710](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L706)). Il y a une fenêtre de course entre la reprise des vCPU et le réensemencement ([random-for-clones.md:127-130](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L127)). Pour des agents qui génèrent des clés SSH, des jetons de session ou des UUID : à traiter dès le premier snapshot cloné.

**Guide de lecture.** Lire : tout, dans l'ordre. Le tableau 1 (comparaison) et la section sur la performance sont le cœur.
Savoir répondre après :
1. Quelles données d'une VM sont identiques dans deux clones et lesquelles doivent absolument être différentes ?
2. Pourquoi `getrandom()` suffit-il pour certains programmes et pas pour OpenSSL ?
3. Qu'est-ce qu'une « fenêtre de course » ici ? Que peut faire un agent dans cette fenêtre ?
4. Quel mécanisme dans fire2 pourrait servir à signaler « tu es un clone » à l'agent dans la VM ?

### 4. « On-demand Container Loading in AWS Lambda »

[PDF USENIX](https://www.usenix.org/system/files/atc23-brooker.pdf), Brooker, Danilov, Greenwood, Piwonka (AWS), ATC 2023. Difficulté 3. Il parle surtout du disque : c'est la moitié du snapshot que fire2 doit aussi traiter. La conclusion (§7.1) dit que le même système charge les snapshots mémoire de Lambda SnapStart, un cas très sensible à la latence.

**Question.** Comment charger à la demande des images de conteneur de 10 Gio pour des microVM, avec 50 ms de démarrage ?

**Méthode.** Image aplatie en un seul périphérique bloc ext4 (au lieu de couches de fichiers), découpée en blocs de **512 Kio** adressés par leur contenu, chiffrés par chiffrement convergent, stockés dans un cache à trois niveaux (worker, zone de disponibilité, S3). Côté VM : un agent par fonction présente un périphérique bloc via FUSE ; les écritures vont dans un overlay avec un bitmap **au niveau de la page** (copy-on-write), le cache restant immuable.

**Résultats chiffrés [mesure tierce, production AWS].**
- En moyenne 6,4 % seulement des données d'un conteneur sont lues au démarrage (citation d'un travail antérieur de Harter et al.).
- Environ 80 % des nouvelles fonctions ne créent aucun bloc nouveau ; pour les autres, la moyenne est 4,3 % de blocs uniques (médiane 2,5 %). La déduplication réduit le stockage jusqu'à 23 fois.
- Taux de succès : médiane de 67 % sur le cache du worker, 32 % dans celui de la zone, 0,06 % vers S3. Latence : accès cache de zone 550 µs (médiane), S3 36 ms.
- FUSE est en cours d'abandon (§5.2 ; §7.1 : « completing the migration from FUSE to userfaultfd ») : quatre threads à ordonnancer par lecture, donc gigue. Le remplaçant utilise userfaultfd et mmap, ce qui retire deux couches.

**Limites.** Dimensionné pour des millions de charges ; le chiffrement convergent et la collecte de déchets par « racines » sont inutiles à fire2.

**Pour fire2.** Retenir trois idées [déduction] : le périphérique bloc par VM avec bitmap de pages (fire2 a déjà l'équivalent avec les volumes dm-thin, un snapshot dm-thin par sandbox [code : [pool.go:5-8](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L5)]) ; le fait que la plupart des blocs ne sont jamais lus ; et le choix de laisser le système de fichiers dans l'invité pour garder la surface d'attaque de l'hôte petite.

**Guide de lecture.** Lire : §1 et §1.1 (architecture), le début du §2 (aplatissement en ext4, blocs, overlay), §4 (cache, rapidement), §5.2 (retour d'expérience sur FUSE), §7.1 (leçons). Sauter §3 (déduplication chiffrée) sauf curiosité.
Savoir répondre après :
1. Pourquoi le chargement au niveau du bloc plutôt que du fichier ? Quel risque évite-t-on ?
2. Comment le copy-on-write au niveau page garde-t-il les blocs partagés immuables ?
3. Pourquoi FUSE cause-t-il de la gigue et quelles couches le remplaçant retire-t-il ?
4. Qu'est-ce qui reste immuable et partagé dans ce système, et qu'est-ce qui est privé à chaque VM ? (La cohérence disque et mémoire à un même instant n'est pas traitée ici : voir DeltaBox.)

### 5. DeltaBox : « Millisecond-Scale Sandbox Checkpoint and Rollback for Stateful AI Agents »

[arXiv 2605.22781](https://arxiv.org/pdf/2605.22781) (v3 du 13/11/2026), Dong et al., Shanghai Jiao Tong University et Huawei, SIGOPS ATC 2026 (selon le papier). Difficulté 4. Le papier qui chiffre le checkpoint et la restauration d'E2B sur une charge d'agent (recherche arborescente sur SWE-bench).

**Question.** Pour un agent qui fait des centaines de tours (recherche MCTS, rollouts de RL), comment faire checkpoint et rollback en millisecondes ?

**Méthode.** Une sandbox sur Firecracker. DeltaFS : empilement de couches overlayfs commutées à chaud (module noyau). DeltaCR : fork de processus en millisecondes pour le chemin rapide, plus un dump CRIU incrémental asynchrone pour la durabilité, avec repli sur CRIU lazy-pages si le « modèle » chaud est évincé.

**Résultats chiffrés [mesure tierce].**
- **E2B auto-hébergé** (snapshots incrémentaux) : checkpoint 1072,0 ms (pause de la VM, snapshot, reprise), restauration 424,7 ms (moyenne par événement ; les restaurations d'E2B vont de 0,39 à 0,45 s selon la charge). CubeSandbox v0.3.0 : 839,8 ms et 643,9 ms. Le tableau de comparaison du papier donne pour un snapshot de VM Firecracker en général : checkpoint de 200 ms à 2 s, restauration de 120 à 700 ms.
- Dans la restauration E2B, **61 %** du temps (85 % en comptant la ré-initialisation d'envd) sert à attendre la première réponse de l'agent dans la VM. Le système de fichiers pèse au plus 11 % de n'importe quelle opération.
- Par pas de MCTS, la mémoire du processus ne change en moyenne que de 12,2 % de son état et le système de fichiers d'environ 0,005 % (figure 2).
- DeltaBox : checkpoint de 10,83 ms masqué sous l'inférence de l'LLM, rollback moyen de 1,86 ms (chemin rapide) ou 9,29 ms (repli CRIU). Surcoût de gestion d'état : de 39-51 % du temps total chez les baselines à 1-2 %. Fan-out de 64 enfants à 0,55-5,1 ms par enfant ; 10,4 à 24,7 fois plus rapide que CubeSandbox et E2B de bout en bout.

**Limites.** Le fork de processus et CRIU supposent que l'agent tourne comme un processus Linux ordinaire dans la VM : ça ne remplace pas un snapshot de VM entière, et DeltaFS est un module noyau. E2B est mesuré en auto-hébergé, sur la charge des auteurs, et la version d'`e2b-dev/infra` n'est pas donnée dans ce que j'ai lu **[incertain]** : ce n'est pas forcément E2B dans ses meilleures conditions. CubeSandbox, lui, est daté (v0.3.0). Récent, une seule équipe.

**Pour fire2.** Trois enseignements [déduction] : (1) la reprise rapide d'une VM ne vaut rien si l'agent PID 1 ne répond pas immédiatement ; (2) la cohérence disque + mémoire est le vrai sujet (la section « Coupled C/R matters ») ; (3) le gros gain pour un agent vient de la sélection de ce qu'on sauvegarde, pas d'un snapshot plus rapide. Un snapshot « simple » à quelques centaines de ms est déjà au niveau d'E2B.

**Guide de lecture.** Lire : résumé, §1, §2 (motivation, figures 1 et 2), tableau 1, §3 (vue d'ensemble), §6 (comparaison à E2B). Survoler : détails d'overlayfs et de CRIU.
Savoir répondre après :
1. Pourquoi un checkpoint de VM « coupé » (mémoire sans disque, ou l'inverse) rend-il la reprise incorrecte ?
2. Où va le temps dans une restauration de 424,7 ms ? Quelle part est dans le noyau, quelle part dans l'agent ?
3. Pourquoi masquer le checkpoint sous le temps d'inférence du LLM change-t-il la métrique à suivre ?
4. Quelle proportion de l'état change entre deux tours, et qu'est-ce que cela implique pour la taille des snapshots différentiels ?

---

## À lire avant de coder les snapshots (hors les cinq)

### Firecracker : « Lightweight Virtualization for Serverless Applications »

[PDF USENIX](https://www.usenix.org/system/files/nsdi20-paper-agache.pdf), Agache et al., NSDI 2020. Difficulté 1. Lire en une soirée.
- **Question.** Comment isoler de façon sûre des fonctions de clients différents sans le coût d'un QEMU ?
- **Résultats [mesure tierce].** Mémoire résiduelle de moins de 5 Mo par microVM ; boot jusqu'au code applicatif en moins de 125 ms ; jusqu'à 150 microVM par seconde et par hôte (résumé). Benchmark : v0.20.0, 1 vCPU / 256 Mo, 500 démarrages en série sur un m5d.metal (48 cœurs, hyperthreading désactivé). Le jailer a une liste blanche de 24 appels système (30 ioctl dont 22 pour KVM). Surallocation CPU et mémoire testée à plus de 20 fois, 10 fois en production (§5, bilan de l'évaluation).
- **Détail utile.** Lambda garde un petit pool de microVM prébootées : taille du pool = débit de création × latence (loi de Little) ; à 125 ms, une VM de pool pour 8 créations par seconde (§4).
- **Limite.** Pas de snapshot dans ce papier (les snapshots viennent après ; le papier dit que Firecracker n'offre pas la migration de VM).
- **Pour fire2.** Valide le jailer déjà en place. Le pool prébooté est une alternative aux snapshots à mesurer **avant** de les coder : [déduction] si le boot d'une VM fire2 prend peu de centaines de ms, un pool petit couvre déjà la latence de création.

### Lambda snapshots et le disque vs la mémoire

Voir fiche 4. Complément : le même papier note que l'équipe AWS passe de FUSE à userfaultfd + mmap pour son agent de chargement (section « Production experience with FUSE »).

---

## À lire après avoir un snapshot qui marche

### Catalyzer (ASPLOS 2020)

Du, Yu, Xia, Zang, Yan, Qin, Wu, Chen. [Page de résumé ACM](https://asplos.hosting2.acm.org/wp/wp-content/uploads/2020/abstracts/paper_5_0.html), DOI 10.1145/3373376.3378512. Difficulté 4. **Le PDF n'a pas pu être téléchargé** (l'hébergeur ne répond pas depuis cette machine) : fiche établie sur le résumé officiel, sur les notes de lecture de [Ziqi Wang](https://wangziqi2013.github.io/paper/2021/09/09/catalyzer.html) (seconde main) et sur le texte de REAP et du papier d'unicité qui le citent. [incertain] sur les chiffres exacts.
- **Question.** Comment démarrer un bac à sable virtualisé en moins d'une milliseconde ? Catalyzer est construit sur gVisor, pas sur Firecracker (REAP, §2.3 et §8).
- **Méthode [doc].** Restauration depuis une image « bien formée » avec récupération à la demande de la mémoire utilisateur et de l'état système ; primitive `sfork` pour cloner une sandbox en cours d'exécution.
- **Résultat.** « moins d'1 ms dans le meilleur cas » d'après le résumé officiel (la version `sfork`, qui partage la mémoire entre instances, que REAP écarte car le partage mémoire est jugé non sûr en production) ; REAP écrit que Catalyzer restaure en « 10s-100s de ms » en mode « cold-boot » sans partage mémoire ; le papier d'unicité cite « sous 10 ms de façon fiable ». Ces trois chiffres décrivent trois modes différents.
- **Idées retenues par les notes de lecture [seconde main].** Un snapshot ne doit jamais être écrit : toute écriture doit passer par du copy-on-write (table de pages d'ombre) ; les connexions d'E/S sont rétablies paresseusement, à la première utilisation ; il faut relocaliser les pointeurs.
- **Pour fire2.** Origine de l'idée « mmap du fichier mémoire + copy-on-write ». Le troisième point (E/S rétablies paresseusement) se retrouve pour vsock : Firecracker réinitialise le périphérique vsock à chaque snapshot, et à la reprise le pilote invité ferme toutes les connexions existantes, alors que les sockets en écoute restent actifs ([snapshot-support.md:756-768](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756)) **[code Firecracker]**. L'agent de fire2 écoute sur le port 1024 ([cmd/agent/main.go:13-23](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L13)) et le client gRPC de l'hôte se connecte au premier appel ([runtime/client.go:348](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L348)) : **[déduction]** après une reprise, l'hôte devra rouvrir sa connexion, et c'est un point à tester.

### SEUSS (EuroSys 2020)

Cadden, Unger, Awad, Dong, Krieger, Appavoo. [PDF](https://www.cs.bu.edu/~jappavoo/Resources/Papers/seuss.pdf). Difficulté 4.
- **Question.** Comment déployer très vite et cacher énormément d'instances de fonctions ?
- **Méthode.** Unikernels (Rumprun + Node.js ou Python) sur un OS maison ; snapshots empilés (un snapshot de base partagé + un snapshot par fonction qui ne contient que les différences, copy-on-write) ; « optimisations anticipatives » : exécuter du code factice avant le snapshot pour que toutes les copies partent d'un état déjà chaud.
- **Résultats [doc, mesure tierce].** Temps de déploiement de « centaines de ms » à moins de 10 ms ; débit ×51 sur une charge composée de fonctions nouvelles ; plus de 50 000 instances en cache contre 3 000 avec les techniques standard (résumé). Coût d'un échec de cache de 500 ms à 7 ms (introduction). Tableau 2 : optimisations anticipatives, de 42 ms à 7,5 ms (démarrage à froid) et de 7,6 ms à 3,5 ms (démarrage chaud) selon le niveau d'optimisation.
- **Limite.** Unikernels : pas du Linux ordinaire. Les auteurs notent eux-mêmes que le copy-on-write par page est grossier : peu d'état modifié mais réparti sur beaucoup de pages.
- **Pour fire2.** L'idée de **base + différence** est le modèle de templates et de snapshots empilés [déduction]. À connaître avant de choisir comment représenter « le snapshot d'un sandbox qui descend d'un template ».

### TrEnv (SOSP 2024) et TrEnv-X (arXiv 2509.09525, mars 2026)

[SOSP 2024](https://madsys.cs.tsinghua.edu.cn/publication/trenv-transparently-share-serverless-execution-environments-across-different-functions-and-nodes/SOSP24-huang.pdf), [TrEnv-X](https://arxiv.org/pdf/2509.09525), Tsinghua, Alibaba, Intel. Difficulté 4.
- **Question.** Comment réduire le coût de la création de sandbox (réseau, cgroups) en plus de la restauration mémoire ?
- **Résultats [mesure tierce].** Démarrer 15 instances en parallèle donne **400 ms de configuration réseau** (§2, citant d'autres travaux). Copier une image mémoire de 60 Mo coûte plus de 60 ms, une de 360 Mo plus de 220 ms, même depuis un tmpfs. Version agents (TrEnv-X, sur Cloud Hypervisor) : jusqu'à 58 % de latence P99 en moins et 61 % de mémoire en moins par rapport à E2B (les auteurs ajoutent un E2B+ qui utilise le mappage de rootfs de RunD). Ces maxima viennent de deux optimisations précises : le partage de navigateur pour le P99 (2 à 58 %, §9.6.2) et le partage du page cache pour la mémoire (§9.6.3). Le démarrage seul baisse de 35 à 49 % (§9.6.1). Test avec 200 agents sur 20 cœurs, réponses LLM rejouées.
- Détail chiffré sur E2B (§9.6.1, tel que les auteurs l'ont déployé) : environ 15 ms pour la configuration réseau et 10 ms pour la migration de cgroup à chaque démarrage. Page cache dupliqué entre microVM : −10 à −61 % de mémoire de pointe vs E2B (§9.6.3) avec virtio-pmem et un système de fichiers union.
- Table 2 : des agents réels (Blackjack, Bug fixer, Map reduce, Shop assistant, Blog summary, Game design) ont 74 Mo à 1,4 Go de mémoire, 3,2 s à 193 s de latence totale, mais seulement 0,4 s à 57 s de temps CPU. [déduction] Une sandbox d'agent est surtout en attente du LLM : la densité mémoire compte plus que la vitesse du CPU.
- **Limite.** Noyau modifié, CXL/RDMA, Cloud Hypervisor (pas Firecracker) pour TrEnv-X. Version SOSP et version journal diffèrent : la première porte sur les conteneurs.
- **Pour fire2.** Fiche « Après ». Elle ne tranche pas l'ordre réseau/snapshots : elle donne seulement un ordre de grandeur du coût de création d'un réseau par VM (15 ms chez E2B, 400 ms pour 15 créations simultanées dans le cas des conteneurs). À remesurer sur fire2 avant d'en tirer quoi que ce soit **[incertain]**.

### Spice / SHELF : « Taming Serverless Cold Starts Through OS Co-Design » et « Rethinking Process Snapshots for Near-Warm Serverless Cold Starts »

[arXiv 2509.14292](https://arxiv.org/pdf/2509.14292) ; version publiée [OSDI 2026, Holmes et al., MIT CSAIL](https://www.usenix.org/system/files/osdi26-holmes.pdf). Difficulté 5. Les deux textes décrivent le même système (Spice).
- **Résultat [mesure tierce].** Restauration depuis le disque en 0,6 à 18 ms au-dessus de l'invocation chaude (3,6 à 1197 ms chez les systèmes existants) ; latence de bout en bout divisée en moyenne par 7,5 face aux systèmes à base de processus et par 9,5 face à ceux à base de VM (version OSDI). La version arXiv annonce jusqu'à 14,9 et 10,6 fois.
- **Idée.** Ce n'est pas le débit du disque qui limite, mais les primitives mémoire du noyau (mapper une image dans un espace d'adressage coûte cher en appels système). Spice ajoute une primitive noyau (`spliceVMA`, dans un module du noyau hôte) et un format d'image (SHELF) qui découple la disposition sur le disque de la disposition virtuelle. Côté VM, le papier note seulement qu'une restauration réveille tout le noyau invité, dont les tâches de fond gênent la fonction pendant plusieurs millisecondes.
- **Limite.** Cible des processus, pas des microVM ; le prototype tourne sur Junction (noyau Linux en espace utilisateur) avec un module noyau hôte.
- **Pour fire2.** Culture avancée, rien à coder côté fire2. Je n'ai pas trouvé dans le papier de chiffre qui explique un plancher de restauration de VM vers 100 ms **[incertain]** : ne pas le retenir.

### AgentFS (arXiv 2612.33321, 14/12/2026)

[PDF](https://arxiv.org/pdf/2612.33321), Zhang et al., Zhejiang et Huawei. Difficulté 4. Préprint.
- **Question.** Le disque sous une microVM d'agent doit supporter admission, checkpoint, branches et rollback ; les piles classiques (OCI + OverlayFS + virtiofs) sont mal adaptées.
- **Résultats [mesure tierce].** Admission de 100 000 sandboxes ×1,59 à ×1 380 ; snapshots durables ×1,3 à ×73 ; rollback durable ×14,8 à ×300 ; surcoût de gestion d'état divisé par 20 (moins de 3 % du temps) sur une recherche MCTS (résumé). Testé sur des microVM KVM non modifiées (Cloud Hypervisor, QEMU), avec Kuasar comme base de comparaison ; pas sur Firecracker.
- **Pour fire2.** Argument pour garder dm-thin (copy-on-write natif, métadonnées en quelques ms) tout en sachant que la profondeur d'historique devient un problème : le papier reproche aux piles à couches un coût de lecture qui croît avec la profondeur de version. [déduction] fire2 doit décider tôt si un snapshot de sandbox est un arbre ou une liste.

### Crab (arXiv 2604.28138, 30/04/2026)

[PDF](https://arxiv.org/pdf/2604.28138), HKUST. Difficulté 3. Préprint.
- **Résultats [mesure tierce].** Plus de 75 % des tours d'agent ne produisent aucun état utile à la reprise ; Crab (inspection eBPF des effets de chaque tour) réduit le trafic de checkpoint jusqu'à 87 % et reste à 1,9 % du temps sans panne ; la reprise correcte monte de 8 % (historique de chat seul) à 100 %. Checkpoint complet à chaque tour : jusqu'à ×3,78 de temps à 96 sandboxes par hôte (Terminal-Bench).
- **Limite.** Conteneurs runc + CRIU + ZFS, pas des microVM.
- **Pour fire2.** Pour des snapshots automatiques « à chaque tour », la sélectivité est le sujet, pas la vitesse.

### Safe to Resume? (arXiv 2608.29381, 29/08/2026)

[PDF](https://arxiv.org/pdf/2608.29381), SUSTech et City University of Hong Kong. Difficulté 3. Préprint.
- Première étude de sécurité du checkpoint/rollback d'agents : cinq modes de défaillance, en quatre familles (état interne incomplet ou incohérent, dépendances externes périmées, rejeu non déterministe, effets externes non enregistrés), trois attaques de bout en bout sur Hermes, Cline et LangGraph (contournement de vérification de logiciel malveillant, redirection de courrier, double paiement).
- Les attaques visent les mécanismes de checkpoint des frameworks d'agents, pas les snapshots de VM.
- **Pour fire2 [déduction].** Une restauration réussie n'est pas une restauration sûre : les secrets, tokens réseau et effets externes d'une session déjà vécue reviennent avec le snapshot. Complète le papier d'unicité côté agent.

### Microarchitectural Security of AWS Firecracker VMM (arXiv 2311.15999, 2023)

[PDF](https://arxiv.org/pdf/2311.15999), Weissman, Tiemann, Eisenbarth, Sunar. Difficulté 3.
- Firecracker offre peu de protection contre Spectre et MDS sans réglages d'hôte. Deux cas : une variante de Medusa qui menace les VM mais pas les processus hors VM, non couverte par les recommandations AWS (la mitigation noyau absente des recommandations), et une variante Spectre-PHT exploitable même avec SMT désactivé si attaquant et victime partagent un cœur.
- Recommandations Firecracker listées par le papier (2023) : désactiver SMT, activer KPTI, désactiver la fusion de pages (KSM), mitigations Spectre-BTB, PHT, L1TF, STL, mémoire anti-Rowhammer, pas de swap (ou swap sécurisé).
- **Pour fire2.** Utile pour la doc d'installation « multi-machines, simple » : ce qu'on dit à l'opérateur de régler sur l'hôte. Le point KSM compte aussi pour la déduplication de snapshots : voir SnapShare. La liste à jour est dans [prod-host-setup.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md) (SMT l.404, KSM l.412, swap l.351). Menace réelle pour fire2 seulement s'il héberge des sandboxes de personnes qui ne se font pas confiance [déduction].

---

## Culture

| Papier | Résultat chiffré | Ce que ça change pour fire2 | Difficulté |
|---|---|---|---|
| [Sabre](https://usenix.org/system/files/osdi24-lazarev_1.pdf), OSDI 2024 | Compression des snapshots de microVM jusqu'à ×4,5 ; restauration mémoire jusqu'à 55 % plus rapide ; matériel Intel IAA (Xeon 4e génération) [mesure tierce] | Aucun : exige un accélérateur matériel. À retenir : compresser un snapshot ne se fait pas sur le chemin critique avec du logiciel | 4 |
| [SnapShare](https://arxiv.org/pdf/2610.13318), arXiv 2610.13318 | Environ 70 % du contenu non nul d'un snapshot et 50 % de son working set sont de l'infrastructure partageable (image de base, rootfs) ; −39 % de stockage distant et −38 % de cache local face à Sabre, tail −10 à −29 % face aux plateformes à working set ou à blocs [mesure tierce, extension de Knative] ; Lambda interdit le partage entre locataires à cause des canaux temporels | Dédupliquer entre sandboxes : seulement entre sandboxes d'un même utilisateur, jamais entre utilisateurs | 4 |
| [Aquifer](https://arxiv.org/pdf/2606.24079), arXiv 2606.24079 | La plupart des pages d'un snapshot sont à zéro ou froides ; ×2,2 de vitesse sur Firecracker avec CXL + RDMA émulés | Confirme l'intérêt de ne pas stocker les pages à zéro. Le reste (CXL) ne concerne pas fire2 | 5 |
| SnapBPF, HotStorage 2025 (DOI 10.1145/3736548.3737823) | **Résumé seul** : prefetch du working set par eBPF, sans sérialisation disque séparée | Idée d'avenir. PDF non obtenu (accès refusé) | 5 |
| FaaSMem, ASPLOS 2024 (DOI 10.1145/3620666.3651355) | **Résumé seul** (via recherche web) : −9,9 à −79,8 % de mémoire locale, densité ×1,08 à ×2,18 | Gestion de mémoire de conteneurs inactifs. À relire si fire2 gère des sandboxes en attente | 3 |
| [Pronghorn](https://www.cs.purdue.edu/homes/pfonseca/papers/eurosys24-pronghorn.pdf), EuroSys 2024 | Latence médiane −37,2 % sur 9 benchmarks de 13 (−20 à −58 %) ; un checkpoint peut coûter jusqu'à 100 ms ; CRIU : arrêt de 60 à 105 ms [mesure tierce] | Sans objet : cible les compilateurs JIT (PyPy, JVM) | 3 |
| [RainbowCake](https://par.nsf.gov/servlets/purl/10585504), ASPLOS 2024 | −68 % de latence de démarrage, −60 à −77 % de mémoire gaspillée selon la base de comparaison [mesure tierce] | Cache de couches de conteneurs : pas applicable à une VM | 3 |
| [How Does It Function?](https://arxiv.org/pdf/2312.10127), SoCC 2023 | Deux traces Huawei, plus de 1,4 mille milliards d'invocations (1,4 trillion en anglais) ; démarrage à froid sur 2 à 4 ordres de grandeur | Ne parle ni de Firecracker ni de snapshots. Ne sert pas à fire2 ; charge FaaS, pas charge d'agents | 2 |
| [Planarian](https://arxiv.org/pdf/2609.35366), arXiv 2609.35366 | Snapshot de sandbox 10 fois plus rapide qu'un snapshot complet ; surcoût de 1 à 3 % du temps de tâche ; état distant (MCP) restauré par des hooks | Rappelle que les services externes (MCP) ont un état que le snapshot ne couvre pas | 3 |
| [TideSand](https://arxiv.org/pdf/2611.31118), arXiv 2611.31118 | 3,8 à 10 fois plus de débit que la réservation stricte à fidélité égale | Surallocation : à lire quand fire2 gérera plusieurs sandboxes par hôte | 4 |
| [AgentCgroup](https://arxiv.org/pdf/2602.09345), arXiv 2602.09345 | 144 tâches SWE-rebench, en conteneurs : 55-60 % de la latence de bout en bout est de l'OS (initialisation 31-48 %, outils 13-24 %), LLM 40-45 % ; pointe mémoire ×15,4 la moyenne ; mémoire, pas CPU, limite la concurrence | Justifie les limites cgroup mémoire par VM et la prudence sur la taille. Les 31-48 % d'initialisation sont la cible des snapshots | 3 |
| [Yucca / Life in the Fast Lane](https://arxiv.org/pdf/2612.14394), arXiv 2612.14394 | Fork distant de microVM en 40-90 ms sur CXL ; 12,1 à 243,9 fois plus rapide qu'E2B avec système de fichiers distribué (leur mesure) ; 84,6 % des arbres de recherche d'agents de la trace AgentRM (92,3 % pour TraceML) ont une largeur d'au moins 4 | Le fork en largeur est le cas d'usage fort des agents. Multi-nœuds avec CXL : hors de portée de fire2 | 5 |

---

## Ce que ça change pour fire2

**À copier (idées, pas du code).**
1. Mesurer avant d'optimiser : temps jusqu'à la première réponse de l'agent après reprise, pas temps de l'appel Firecracker. Chiffre de repère : 424,7 ms de restauration E2B dont 61 % d'attente de l'agent [DeltaBox].
2. Fichier mémoire + page cache de l'hôte comme base, userfaultfd seulement si la mesure l'exige [FaaSnap, REAP].
3. Disque et mémoire pris ensemble. Attention : le code de fire2 ne sait aujourd'hui que cloner le volume **de base** vers un volume de sandbox (`CreateVolume`, [pool.go:109](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L109)), en quelques ms parce que la base n'est pas active. Prendre un snapshot du volume d'une sandbox **en marche** est une autre opération : la doc du noyau demande de suspendre le périphérique d'origine s'il est actif, sans quoi le snapshot peut être corrompu (non vérifié par le noyau) ([thin-provisioning.rst, « Internal snapshots »](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html), lue le 23/12/2026). **[déduction]** Il faudra donc caler cette suspension sur la pause de la VM.
4. Traiter l'unicité comme une partie du snapshot, pas comme un ajout [Restoring Uniqueness].
5. Le modèle « base + différence » pour les templates [SEUSS, E2B].

**À simplifier.** E2B a des modes de prefetch commandés par drapeaux (« off », « init », « last-cycle », « both » : [resume_prefetch.go:22-44](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/resume_prefetch.go#L22)) et des histogrammes de défauts de page après le démarrage, par équipe ([post_start_fault_in.go:20-24](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/post_start_fault_in.go#L20)). C'est de l'optimisation pilotée par la mesure en production : fire2 n'a ni production ni équipes. Un seul mode (rien, ou prefetch du working set enregistré) suffit pour un projet maintenu par une personne.

**À ne pas copier.** Le déploiement de snapshots partagés entre clients (SnapShare : jamais entre utilisateurs). La dépendance au matériel exotique (Sabre, CXL, RDMA). Tout noyau modifié (Spice, DeltaFS) : contraire à « simple à installer ». Les snapshots de la mémoire d'un agent qui contient des secrets sans les protéger (Safe to Resume).

**Sur l'ordre « réseau puis snapshots ».** Aucun papier ne le contredit, et la doc de Firecracker le soutient :
- Firecracker enregistre les périphériques réseau avec le nom du TAP, et chaque clone reprend la même configuration, donc la même adresse invitée ([network-for-clones.md:12-17](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L12), [snapshot-support.md:624](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L624)). La requête de chargement peut remplacer le TAP, le socket vsock et les fichiers de disque ([snapshot-support.md:571-580](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L571)) : c'est ce qui permet un jail par clone.
- [déduction] Un snapshot pris sur une VM qui n'a que `lo` (c'est le cas du netns actuel : [ARCHITECTURE.md:39](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39)) ne contient pas de carte réseau virtuelle. Je n'ai pas trouvé dans la doc de moyen d'en ajouter une après la restauration **[incertain]**. Si c'est exact, tous les snapshots et templates pris avant le réseau sont à refaire. Apprendre sur une VM sans réseau reste une bonne première étape, mais le schéma réseau (carte présente dès le boot, adresse invitée, TAP par netns, NAT) doit être décidé avant de figer un template.

**Pièges documentés par Firecracker, à connaître avant le premier snapshot** (lus dans [snapshot-support.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md) à l'épinglage `4c43556`) :
- **Multi-machines.** « Snapshots must be resumed on an software and hardware configuration which is identical to what they were generated on » (l.780-783) ; pas de compatibilité entre modèles de CPU, même de même architecture ([versioning.md:126-130](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/versioning.md#L126)). Pour un projet « multi-machines », un snapshot n'est pas portable d'un worker à l'autre sans machines identiques. Le papier DeltaBox ou E2B ne règlent pas ça ; il faudra décider si un template est construit par worker ou seulement sur des machines identiques [déduction].
- **Horloge.** L'invité reprend avec l'horloge murale du moment du snapshot ; la doc demande de la remettre à l'heure côté invité (l.547-553, option `clock_realtime` décrite juste après). Un agent qui fait du TLS ou du git avec une horloge en retard échouera de façon étrange **[déduction]**.
- **Fichiers de snapshot.** Firecracker leur fait autant confiance qu'à l'hôte et ne vérifie qu'un CRC du fichier d'état ; la mémoire d'une VM d'agent contient ses secrets (l.95-112, [prod-host-setup.md:89](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L89)). Droits de fichier, quota de disque et chiffrement au repos sont à prévoir.
- **Coût disque et durée.** Un snapshot complet écrit toute la RAM invitée et la force à être en mémoire (l.152-156) ; `fsync` par défaut avant la réponse (`sync_snapshot_files`, l.404-414), donc le temps du checkpoint dépend du disque. Les snapshots demandent des cgroups v2 (l.127-131) : à vérifier sur les hôtes d'Ansible.

**Pièges déjà visibles dans le code de fire2.** Le jailer limite la taille des fichiers à 64 Mio (`RLIMIT_FSIZE`) ; Firecracker écrit le fichier mémoire dans le jail, de la taille de la RAM de l'invité : la limite devra être relevée sinon un snapshot tuera la VM par SIGXFSZ ([ARCHITECTURE.md:47](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47), déjà noté par l'auteur). Les diff snapshots de Firecracker sont encore en « developer preview » ([snapshot-support.md:123](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L123)) : démarrer par des snapshots complets.

**Étapes, notions et questions (sans solution) pour apprendre en codant.**
1. Notion : l'état d'une microVM = mémoire + état des périphériques émulés + disque. Question : lequel de ces trois pose problème pour un snapshot « à chaud » d'une VM qui écrit sur son disque ? Lire fiches 1, 4 et 5.
2. Notion : restauration paresseuse et page fault. Question : combien de pages touche une VM fire2 de 256 Mio entre la reprise et sa première réponse `exec` ? Comment le compter sans modifier Firecracker ? Lire fiche 1 (méthode de mesure).
3. Notion : propriété de lecture seule du fichier mémoire et copy-on-write. Question : que se passe-t-il si deux VM reprennent depuis le même fichier mémoire ? Lire fiches 2 et Catalyzer.
4. Notion : unicité. Question : que doit refaire l'agent dans la VM après chaque reprise ? Lire fiche 3.
5. Notion : cohérence disque/mémoire. Question : à quel instant précis relève-t-on le snapshot dm-thin par rapport à la pause de la VM ? Lire fiches 4 et 5.
6. Mesure finale : temps jusqu'au premier `exec` réussi, sur 10 reprises, page cache vidé, comparé au boot normal. Sans ce chiffre, aucun gain n'est établi.

**Difficulté globale pour l'auteur.** Les cinq papiers essentiels se lisent en environ 12 à 15 heures. La mise en pratique (mesure de page faults, unicité) est faisable avec Firecracker 1.16 seul ; Spice, Aquifer et CXL ne sont pas nécessaires.

## Incertitudes

- Catalyzer, SnapBPF et FaaSMem : PDF non obtenus. Catalyzer repose sur le résumé ACM, des notes de lecture tierces et des citations. SnapBPF et FaaSMem sur des résumés. Les chiffres de ces trois papiers ne sont pas vérifiés dans le texte.
- Les chiffres d'E2B dans DeltaBox (1072,0 ms, 424,7 ms) et dans TrEnv-X (15 ms, 10 ms) viennent d'installations auto-hébergées des auteurs, sur leurs charges ; la version d'E2B n'est pas précisée dans DeltaBox, et TrEnv-X a modifié E2B (E2B+). L'E2B de production, sa version actuelle et sa configuration peuvent faire mieux.
- Les travaux 2026 sur les agents (DeltaBox, Crab, AgentFS, Planarian, TideSand, Yucca, Safe to Resume) sont des préprints arXiv ; seul DeltaBox annonce une acceptation (ATC 2026, d'après le papier lui-même). Aucun n'est reproduit indépendamment.
- Les identifiants arXiv de 2026 ont été ouverts et lus, mais je n'ai pas vérifié leur statut de publication final.
- REAP : les mesures datent de 2021 (noyau 4.x/5.x, Firecracker de l'époque, Python/Go). Les ordres de grandeur sont probablement encore bons, pas les valeurs absolues [incertain].
- Les papiers sur Lambda (ATC 2023) décrivent le service AWS : ce qui y est dit sur la production ne se vérifie pas dans du code ouvert.
- Je n'ai pas pu exécuter de VM (pas de `/dev/kvm` ici) : aucun chiffre de ce document n'est une mesure de ma part.
- Le lien « Catalyzer a inspiré les snapshots Firecracker » repose sur une phrase de REAP (le mécanisme de Firecracker « suit les mêmes principes ») : ressemblance de conception, pas preuve de filiation.

## Sources

Papiers (tous lus en texte intégral le 23/12/2026 sauf mention) :
- [Firecracker, NSDI 2020](https://www.usenix.org/system/files/nsdi20-paper-agache.pdf)
- [Restoring Uniqueness in MicroVM Snapshots, arXiv 2102.12892](https://arxiv.org/pdf/2102.12892)
- [REAP / vHive, arXiv 2101.09355](https://arxiv.org/pdf/2101.09355)
- [FaaSnap, EuroSys 2022](https://www.sysnet.ucsd.edu/~voelker/pubs/faasnap-eurosys22.pdf)
- [On-demand Container Loading in AWS Lambda, ATC 2023](https://www.usenix.org/system/files/atc23-brooker.pdf)
- [SEUSS, EuroSys 2020](https://www.cs.bu.edu/~jappavoo/Resources/Papers/seuss.pdf)
- Catalyzer, ASPLOS 2020 : [résumé](https://asplos.hosting2.acm.org/wp/wp-content/uploads/2020/abstracts/paper_5_0.html), [notes de lecture](https://wangziqi2013.github.io/paper/2021/09/09/catalyzer.html) (PDF non lu)
- [How Does It Function?, arXiv 2312.10127](https://arxiv.org/pdf/2312.10127)
- [Pronghorn, EuroSys 2024](https://www.cs.purdue.edu/homes/pfonseca/papers/eurosys24-pronghorn.pdf)
- [RainbowCake, ASPLOS 2024](https://par.nsf.gov/servlets/purl/10585504)
- [TrEnv, SOSP 2024](https://madsys.cs.tsinghua.edu.cn/publication/trenv-transparently-share-serverless-execution-environments-across-different-functions-and-nodes/SOSP24-huang.pdf) et [TrEnv-X, arXiv 2509.09525](https://arxiv.org/pdf/2509.09525)
- [Sabre, OSDI 2024](https://usenix.org/system/files/osdi24-lazarev_1.pdf)
- [Taming Serverless Cold Starts Through OS Co-Design, arXiv 2509.14292](https://arxiv.org/pdf/2509.14292) et [Rethinking Process Snapshots, OSDI 2026](https://www.usenix.org/system/files/osdi26-holmes.pdf)
- [SnapShare, arXiv 2610.13318](https://arxiv.org/pdf/2610.13318), [Aquifer, arXiv 2606.24079](https://arxiv.org/pdf/2606.24079)
- Résumés seuls : [SnapBPF](https://zenodo.org/records/15830849) (Zenodo, 10/07/2025), FaaSMem ([page ACM via DOI](https://doi.org/10.1145/3620666.3651355), chiffres relevés dans les résultats de recherche web)
- [Microarchitectural Security of AWS Firecracker VMM, arXiv 2311.15999](https://arxiv.org/pdf/2311.15999)
- Agents : [DeltaBox, arXiv 2605.22781](https://arxiv.org/pdf/2605.22781), [Crab, 2604.28138](https://arxiv.org/pdf/2604.28138), [AgentFS, 2612.33321](https://arxiv.org/pdf/2612.33321), [Planarian, 2609.35366](https://arxiv.org/pdf/2609.35366), [TideSand, 2611.31118](https://arxiv.org/pdf/2611.31118), [Safe to Resume?, 2608.29381](https://arxiv.org/pdf/2608.29381), [AgentCgroup, 2602.09345](https://arxiv.org/pdf/2602.09345), [Yucca, 2612.14394](https://arxiv.org/pdf/2612.14394)

Code lu (liens permanents) :
- fire2 `3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7` : [docs/ARCHITECTURE.md](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md), [internal/packages/thin/pool.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go)
- Firecracker `4c4355622379786165d92128ee3c452cc8362fd1` : [docs/snapshotting/snapshot-support.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md), [random-for-clones.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md), [network-for-clones.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md), [versioning.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/versioning.md), [prod-host-setup.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md)
- E2B infra `17530141eaf09b873dd3fe0707398891fb44c063` : [resume_prefetch.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/resume_prefetch.go), [post_start_fault_in.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/post_start_fault_in.go)
- Noyau Linux : [thin-provisioning.rst](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html), section « Internal snapshots » (page lue le 23/12/2026, branche principale).
- fire2 : [cmd/agent/main.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go), [internal/packages/runtime/client.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go).
