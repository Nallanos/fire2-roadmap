<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Feuille de route de fire2

Le but : qu’un agent de dev puisse, avec l’API et le serveur MCP de fire2, cloner un vrai dépôt, l’installer, le tester, le servir, le mettre en pause et le reprendre, sur plusieurs machines faciles à installer. « Au niveau technique d’E2B » veut dire ici [15 critères mesurables](recherche/80-ecarts-fire2-e2b.md#4--au-niveau-technique-de2b---15-critères-mesurables). fire2 n’en remplit aucun en entier aujourd’hui, mais il est déjà devant E2B sur l’isolation par jailer, la survie des VM au redémarrage du worker et les tests de cohérence d’état.

Chaque étape finit par une démo. Chaque tâche dure de 1 à 2 h et finit par une commande dont la sortie prouve qu’elle est faite.

La même liste existe en jeu : ouvre [`fire2-quest.html`](fire2-quest.html) dans un navigateur, sans serveur ni connexion.

## Vue d’ensemble

21 étapes, 207 tâches, environ 323 heures prévues. Les durées sont des estimations, pas des mesures.

S’y ajoutent 49 tâches en option (77 h) : utiles, mais ni la démo de leur étape ni la suite n’en ont besoin. La colonne « Tâches » les compte après le signe +, la durée ne les compte pas.

**Réparer et fermer**

| Étape | Ce que fire2 sait faire à la fin | Tâches | Prévu |
|---|---|---|---|
| [1. Une licence, une CI et aucune adresse de production](#étape-1-une-licence-une-ci-et-aucune-adresse-de-production) | fire2 a une licence reconnue, un README qui dit ce qui marche, aucune adresse de production dans le dépôt, une CI qui passe au rouge quand un build, un test ou un scénario de divergence casse, et une pile d’essai à toi (Postgres, API, worker) sur une machine KVM, avec la fiche de ce que cette machine sait faire. | 8 + 1 | 11 h 30 |
| [2. Un exec qui rend la main](#étape-2-un-exec-qui-rend-la-main) | fire2 rend la main quand une commande laisse un processus derrière elle, annonce une sortie tronquée au lieu de répondre `500`, et laisse prolonger la vie d’une sandbox, et ne dit `running` que quand un exec marche tout de suite. | 8 | 12 h 30 |
| [3. Fermer le plan de contrôle](#étape-3-fermer-le-plan-de-contrôle) | fire2 refuse tout appel gRPC sans le jeton du worker concerné, n’écoute plus hors réseau privé sans option explicite, ferme son inscription et accepte des clés d’API révocables pour les agents. | 11 + 1 | 16 h 30 |

**Donner une carte réseau**

| Étape | Ce que fire2 sait faire à la fin | Tâches | Prévu |
|---|---|---|---|
| [4. Un moteur à jour](#étape-4-un-moteur-à-jour) | fire2 tourne sur Firecracker 1.19 (repli 1.18) dont version et sommes sont vérifiées au démarrage, avec une suite de jail verte et datée, un noyau contrôlé dont le transport virtio est choisi par écrit, une limite de fichier qui suit la mémoire de la VM et une image où `git` répond. | 8 | 12 h 45 |
| [5. Un snapshot à la main](#étape-5-un-snapshot-à-la-main) | fire2 ne change pas, mais tu as vu sur une vraie VM qu’un état figé repart avec son compteur et son réseau, que le jailer rejoint un netns nommé avec un tap de l’uid de la VM sans rien laisser derrière lui, et qu’une VM atteint l’hôte par toutes ses adresses tant qu’aucune règle ne le jette ; tu as écrit les invariants réseau que l’étape 6 doit tenir. | 9 | 12 h 15 |
| [6. Une carte réseau, tout refusé](#étape-6-une-carte-réseau-tout-refusé) | fire2 donne à chaque VM une carte réseau dans son propre netns, avec la même IP, la même MAC et le même nom de tap partout, refuse tout ce qui en sort sauf la réponse de sa passerelle, et ne laisse rien sur l’hôte après la suppression de la VM. | 11 | 16 h 45 |
| [7. Sortir sur Internet](#étape-7-sortir-sur-internet) | fire2 laisse une sandbox créée avec `network: internet` joindre Internet (DNS, HTTPS, git), garde les autres fermées, freine ses rafales de connexions, et `fire2 doctor` dit par une ligne `FIX:` ce qui manque sur la machine (KVM, xsave, noyau, nft, ip, transfert). | 8 + 1 | 12 h 45 |

**Travailler dedans**

| Étape | Ce que fire2 sait faire à la fin | Tâches | Prévu |
|---|---|---|---|
| [8. Processus de fond et sortie par curseur](#étape-8-processus-de-fond-et-sortie-par-curseur) | fire2 lance un processus de fond dans une sandbox et rend son identifiant, laisse relire sa sortie par curseur après une coupure du client, la suit en direct par lectures longues et tue tout le groupe du processus, sans le plafond de 4 minutes. | 9 + 5 | 14 h 45 |
| [9. Une image de dev et des tailles](#étape-9-une-image-de-dev-et-des-tailles) | fire2 démarre une sandbox de 2 vCPU et 1 Gio sur une image de dev nommée, et son worker refuse vite une sandbox trop grosse pour lui. | 12 + 2 | 16 h 30 |
| [10. Des fichiers, et aucun secret dans la VM](#étape-10-des-fichiers-et-aucun-secret-dans-la-vm) | fire2 laisse un agent lire, écrire et lister des fichiers, passer un secret à une seule commande et pousser une branche par MCP et rendre l’adresse qui ouvre la pull request, avec un jeton de poussée qui reste sur l’hôte. | 13 + 3 | 20 h 15 |
| [11. Installable par un inconnu](#étape-11-installable-par-un-inconnu) | fire2 s’installe sur une machine vierge avec KVM (la virtualisation du noyau Linux) en deux commandes, refuse tout fichier dont le sha256 ne correspond pas et fait répondre une sandbox. | 11 + 2 | 18 h 15 |

**Figer, reprendre, cloner**

| Étape | Ce que fire2 sait faire à la fin | Tâches | Prévu |
|---|---|---|---|
| [12. Figer un disque](#étape-12-figer-un-disque) | fire2 fige le disque d’une sandbox en marche, garde ce checkpoint sur son worker et lance de nouvelles sandboxes qui repartent de ce disque, avec un pool surveillé et un nettoyage sans reste. | 10 | 16 h 30 |
| [13. Pause et reprise](#étape-13-pause-et-reprise) | fire2 met une sandbox en pause en gardant sa mémoire et son disque, survit à un redémarrage du worker pendant la pause, et la reprend dans un jail neuf avec son compteur, son heure et un agent joignable : les connexions ouvertes avant la pause sont coupées. | 13 | 20 h 45 |
| [14. Des clones qui ne se ressemblent pas](#étape-14-des-clones-qui-ne-se-ressemblent-pas) | fire2 sait lancer plusieurs sandboxes depuis le même snapshot, chacune avec son uid, son volume, son nom, la bonne heure et son propre aléa dans le noyau, et dire en chiffres ce que le clone gagne sur un démarrage à froid. | 9 + 3 | 13 h 30 |

**Plusieurs machines**

| Étape | Ce que fire2 sait faire à la fin | Tâches | Prévu |
|---|---|---|---|
| [15. La flotte sait où sont les sandboxes en pause](#étape-15-la-flotte-sait-où-sont-les-sandboxes-en-pause) | fire2 met une sandbox en pause et la reprend par l’API et par le serveur MCP (les outils que les agents appellent), en tire des clones avec leur mémoire, sur le worker qui détient les fichiers, et converge sans orphelin quand le worker meurt pendant la pause. | 16 + 1 | 24 h 45 |
| [16. Un deuxième worker en une commande](#étape-16-un-deuxième-worker-en-une-commande) | fire2 ajoute une machine de ton réseau privé avec un jeton à usage unique et une commande, refuse un worker dont le protocole est trop ancien, et place une sandbox sur la machine qu’on nomme. | 4 + 11 | 6 h 30 |
| [17. La v1.0, mesurée et montrée](#étape-17-la-v10-mesurée-et-montrée) | fire2 publie un banc de mesure que n’importe qui relance (création, pause, reprise, clone, exec à chaud, rafale, cycles, une heure à pleine capacité, débit sortant), lance chaque semaine ses tests KVM et la recette d’un agent de dev, répond à ses erreurs en JSON qui disent si on peut réessayer (routes d’origine), accepte qu’on rejoue une demande de création sans créer deux sandboxes, dit ce qu’il ne fait pas, et sa v1.0 est une release avec un article. | 10 + 4 | 17 h 30 |

**À la carte**

| Étape | Ce que fire2 sait faire à la fin | Tâches | Prévu |
|---|---|---|---|
| [18. Voir le port 3000](#étape-18-voir-le-port-3000) | fire2 sert le port d’un serveur lancé dans une sandbox à une adresse `<port>-<id>.<domaine>`, derrière un jeton, même avec `network: off`, avec un plafond de tunnels par sandbox, et la console l’affiche. | 10 + 1 | 14 h 30 |
| [19. Une liste de domaines](#étape-19-une-liste-de-domaines) | fire2 laisse une sandbox joindre seulement les domaines d’une liste (`allow_domains`, avec des préréglages npm, PyPI et GitHub) et garde cette liste quand le worker redémarre ; le journal des refus, les contournements mesurés et le coffre qui pose un secret sur les appels de la VM sont en option. | 7 + 7 | 10 h 45 |
| [20. Des snapshots qui voyagent](#étape-20-des-snapshots-qui-voyagent) | fire2 reprend une sandbox en pause sur une autre machine depuis un stockage S3 chiffré, y compris quand la machine d’origine est perdue, si 20.1 conclut à continuer (sinon l’étape se ferme sur ses mesures) ; les pages à la demande, les snapshots différentiels et la mémoire partagée entre clones restent en option. | 9 + 4 | 15 h 15 |
| [21. Parler le SDK d’E2B](#étape-21-parler-le-sdk-de2b) | fire2 fait tourner, avec deux adresses et une clé pour seul changement, un programme écrit pour le SDK E2B 2.68.0 en js (créer, lister, prolonger et tuer une sandbox, lancer des commandes, lire et écrire des fichiers) ; le SDK Python tient l’exemple de démarrage seulement, avec la liste publique de ce qui n’est pas couvert. | 11 + 3 | 18 h |

## Pourquoi cet ordre

Le plan de départ était « réseau, puis snapshots ». Une dépendance lui donne raison : un snapshot enregistre le nom du TAP et l’adresse MAC, et Firecracker rouvre ce TAP par son nom à la restauration. Avec le transport MMIO de fire2, on n’ajoute pas de carte réseau après coup. Un snapshot pris sans carte n’en aura jamais ([doc 81](recherche/81-ordre-des-etapes.md)).

Le reste du plan change, sur cinq points :

| Ce qui bouge | Pourquoi |
|---|---|
| L’authentification entre machines passe avant la première carte réseau | Le gRPC du worker, qui tourne en root, n’a aucune authentification. Une VM qui a une adresse IP peut joindre celle de l’hôte ([doc 61](recherche/61-securite-egress-secrets.md)) |
| La montée de Firecracker passe avant le réseau | La 1.16.1 n’est plus maintenue depuis le 03/12/2026, bloque la vsock après une pause suivie d’une reprise, et le format de snapshot change à presque chaque version. Tant qu’aucun snapshot n’existe, la montée ne casse rien ([doc 31](recherche/31-firecracker-snapshots.md)) |
| Un snapshot pris à la main arrive dès l’étape 5 | Quelques heures d’essai en shell valident le schéma réseau avant de le coder dans le worker |
| Flux, fichiers, image de dev et installation passent entre le réseau et les snapshots | Dans les traces d’un laboratoire (433 000 appels d’outils d’agents de code), 76 % sont des commandes shell. Un agent travaille sans snapshot, jamais sans `git clone` ([doc 60](recherche/60-besoins-agents-dev.md)) |
| Le disque seul passe avant la mémoire | Il donne tout de suite un cache d’installation, et il oblige à régler la vie des volumes avant d’y ajouter la mémoire |

Cinq ordres ont été plaidés, attaqués, puis notés par quatre juges : tranches fines alternées 7,75 sur 10, réseau puis snapshots 6,4, agent utile d’abord 6,1, snapshots d’abord 4,4, socle d’abord 4,1. Cette feuille de route part du premier et reprend les corrections des autres. Le doc 81 donne aussi les conditions qui feraient changer d’avis.

Un point contre une idée courante : les snapshots n’accélèrent presque pas `create`. fire2 répond à sa première commande en 0,45 s environ (mesure de l’auteur, sans jailer), et une reprise chez E2B prend de 0,21 à 0,66 s (mesures tierces, [doc 33](recherche/33-performance-mesures.md)). Leur valeur est la pause, la reprise et le clone.

## Avant de commencer : ta machine

Les premières tâches de l’étape 1 se font sur n’importe quel ordinateur. Dès la tâche 1.7, il te faut une machine Linux avec KVM, root, cgroup v2 et le module `dm_thin_pool` : c’est là que tourne ta pile d’essai, et presque toutes les preuves suivantes lui parlent. Fais ce contrôle avant de choisir :

```bash
grep -qw xsave /proc/cpuinfo && echo 'xsave : oui' || echo 'xsave : non'
ls -l /dev/kvm; uname -r
stat -fc %T /sys/fs/cgroup          # cgroup2fs attendu
sudo modprobe dm_thin_pool && echo 'dm-thin : oui'
free -m | awk '/Mem/{print $2 " Mio de mémoire"}'
```

**Le processeur doit avoir XSAVE pour les snapshots.** Sans lui, Firecracker ne démarre pas tel quel. Avec un script de lancement qui contourne ce contrôle, prendre un snapshot réussirait et le restaurer échouerait : KVM accepte de lire les registres XCR (il en rend zéro) mais refuse de les écrire, et Firecracker les écrit toujours à la restauration. C’est une lecture du code du noyau et de Firecracker, à confirmer par un essai ([doc 31](recherche/31-firecracker-snapshots.md)). La machine d’essai actuelle de fire2 est un Atom sans XSAVE. Prévois donc une autre machine pour les étapes 5, 13, 14, 15 et 20, ou tu découvriras le problème après des dizaines d’heures.

| Machine | À partir de | Pour quoi |
|---|---|---|
| Une machine KVM à toi | tâche 1.7 | la pile d’essai : Postgres, un orchestrateur, un worker |
| La même, avec XSAVE | étape 5 | restaurer un snapshot |
| Une machine vierge, pour quelques heures | étape 11 | prouver qu’un inconnu peut installer fire2 |
| Une seconde machine KVM | étape 16 | le deuxième worker, puis les snapshots qui voyagent (étape 20) |

Garde cette pile séparée de l’instance en ligne. Aucune tâche ne demande de toucher à la production.

## Comment une preuve fonctionne

Chaque tâche donne une commande, ce que sa sortie doit montrer, et une liste de points à contrôler. Les commandes utilisent parfois `f2` et `f2h`, définis dans [`outils/f2.sh`](outils/f2.sh). Les tâches 1.1 à 1.6 s’en passent. À partir de la 1.7, qui monte ta pile d’essai, prépare ton terminal depuis ton clone de fire2 :

```bash
export API_HOST=localhost:8081      # ton orchestrateur d'essai, jamais la production
export FIRE2_HOTE=local             # ou le nom ssh de ta machine KVM d'essai
source ../fire2-roadmap/outils/f2.sh
make sandbox-token API_HOST=$API_HOST
f2 api GET /api/sandboxes          # doit finir par http=200
f2 essai                           # une seule fois par machine d'essai : tape « essai »
```

`f2 new` crée une sandbox, `f2 run ID 'commande'` y lance une commande, `f2 clean` supprime celles que ce terminal a créées et attend la fin du nettoyage. `f2` refuse l’adresse que tu donnes dans `PROD_API_HOST` (terminal, `.env` ou `make/sandbox.mk`). `f2h` lance une commande en root sur ta machine d’essai, et refuse une machine que tu n’as pas déclarée une fois avec `f2 essai`.

Avec le jeu, copie la commande depuis le jeu, pas depuis ce document : elle commence par une ligne `echo` avec un jeton propre à ta partie, et la sortie collée est vérifiée motif par motif. Rien n’empêche de tricher : le jeu tourne chez toi et n’a pas de secret. Il attrape les oublis, les copies tronquées et les preuves d’une autre tâche. Une preuve juste mais refusée se valide à la main, avec une phrase d’explication.

## Combien de temps

Les durées affichées sont celles d’une tâche qui se passe bien. L’historique de fire2 (94 commits, 26 jours actifs) permet une fourchette plus honnête : un coefficient de 1,0 à 1,4 quand tu as déjà fait un chantier comparable, de 1,3 à 1,9 quand la couche est nouvelle, de 1,6 à 2,4 quand rien n’est comparable ou que tu codes seul pour apprendre. Le [doc 12](recherche/12-fire2-exploitation.md) détaille le calcul.

Ces durées ne comptent que les 207 tâches essentielles. Les 49 tâches marquées « en option » ajoutent 77 h si tu les fais toutes. Aucune démo n’en dépend : tu peux les sauter sans rien perdre du chemin.

| Jusqu’à | Prévu | Fourchette calibrée | À 10 h par mois | À 20 h par mois |
|---|---|---|---|---|
| Étape 3 : dépôt propre et sûr | 41 h | 45 à 65 h | 5 à 6 mois | 2 à 3 mois |
| Étape 7 : une sandbox avec Internet | 95 h | 125 à 183 h | 13 à 18 mois | 6 à 9 mois |
| Étape 9 : un vrai dépôt cloné et testé | 126 h | 166 à 242 h | 17 à 24 mois | 8 à 12 mois |
| Étape 11 : installable par un inconnu | 165 h | 216 à 316 h | 22 à 32 mois | 11 à 16 mois |
| Étape 14 : pause, reprise, clones | 216 h | 292 à 429 h | 29 à 43 mois | 15 à 21 mois |
| Étape 17 : v1.0 | 264 h | 355 à 522 h | 36 à 52 mois | 18 à 26 mois |
| Étape 21 : tout | 323 h | 439 à 646 h | 44 à 65 mois | 22 à 32 mois |

**Règle d’arrêt.** Si les étapes 1 à 3 te prennent plus de 1,5 fois le prévu (plus de 61 h), n’attaque pas l’étape 4 tout de suite. Calcule ton propre rapport entre réel et prévu, applique-le au reste, et retire d’abord les étapes 18 à 21.

## Où t’arrêter

La roadmap est faite pour être quittée à cinq endroits, avec un projet qui tient debout :

- après l’étape 3 : un dépôt propre, testé en CI, dont le plan de contrôle est fermé ;
- après l’étape 9 : une sandbox avec Internet, git, node et python, où tu clones et testes un vrai dépôt par l’API (l’agent qui lit, écrit et pousse vient à l’étape 10) ;
- après l’étape 11 : une version qu’un inconnu installe en suivant le README ;
- après l’étape 14 : pause, reprise et clones sur une machine ;
- après l’étape 17 : la v1.0, sur plusieurs machines, mesurée.

Les étapes 18 à 21 sont à la carte : dans l’ordre que tu veux, ou jamais ; seule la 21 demande la 18. Le « pourquoi » de chacune dit le signe qui la rend utile. Sans ce signe, ne la prends pas.

## Le chemin court

Si tu veux voir tôt ce qui t’attire, voici le minimum de tâches avant deux démos, en suivant les dépendances une à une.

**Une sandbox qui sort sur Internet (étape 7)** : 58 tâches, 89 h prévues. 1.3, 1.4, 1.5, 1.7, 1.8, 1.9 ; tout l’essentiel de l’étape 2 ; tout l’essentiel de l’étape 3 ; tout l’essentiel de l’étape 4 ; 5.1, 5.2, 5.3, 5.4, 5.5, 5.7 ; tout l’essentiel de l’étape 6 ; tout l’essentiel de l’étape 7.

**Une pause reprise au même endroit (étape 13)** : 129 tâches, 200 h prévues. 1.3, 1.4, 1.5, 1.7, 1.8, 1.9 ; tout l’essentiel de l’étape 2 ; tout l’essentiel de l’étape 3 ; tout l’essentiel de l’étape 4 ; tout l’essentiel de l’étape 5 ; tout l’essentiel de l’étape 6 ; tout l’essentiel de l’étape 7 ; tout l’essentiel de l’étape 8 ; tout l’essentiel de l’étape 9 ; tout l’essentiel de l’étape 10 ; tout l’essentiel de l’étape 11 ; tout l’essentiel de l’étape 12 ; tout l’essentiel de l’étape 13.

## Les snapshots, tu les codes toi-même

Les tâches marquées « à coder seul » (étapes 5, 12, 13, 14 et 20) donnent les notions, les étapes, les questions à se poser et trois indices gradués. Elles ne donnent ni les appels d’API dans l’ordre, ni le code. C’est voulu : dans un essai contrôlé de 2026, les développeurs qui apprenaient une bibliothèque avec un assistant ont eu 15,4 % de moins au test de compréhension, sans aller nettement plus vite ([doc 72](recherche/72-jeu-apprendre.md)).

Sur ces tâches, demande à l’IA d’expliquer, de questionner et de relire après coup. Écris ta prédiction avant de mesurer.

## Ce qu’il ne faut pas copier d’E2B

E2B répond à des besoins de cloud : une équipe, des clients payants, une flotte. Le [doc 82](recherche/82-ne-pas-copier.md) donne pour chaque refus le signal qui ferait changer d’avis. L’essentiel :

- ses snapshots : Firecracker modifié, mémoire servie par userfaultfd, diffs et en-têtes. Un fichier mémoire chargé par `mmap` suffit ;
- `envd` en entier : 17 264 lignes contre 676 pour ton agent. Prends son modèle de processus, pas son code ;
- le pool de réseaux préparés et le proxy qui intercepte tout le TCP ;
- Redis et le DNS joker comme seule voie d’entrée ;
- les quelque 200 drapeaux de configuration à distance ;
- l’orchestrateur qui tue toutes ses VM quand il redémarre : ton shim fait mieux ;
- le lancement de Firecracker sans jailer : le tien est obligatoire, garde-le ;
- la sortie réseau ouverte par défaut.

À copier sans hésiter : les constantes réseau identiques dans chaque VM, un contrôle d’hôte dont chaque erreur finit par `FIX:`, les versions épinglées par sha256, les erreurs JSON qui disent si on peut réessayer, la clé d’idempotence à la création.

## Ce qui reste incertain

- **Aucune VM n’a tourné pendant cette recherche.** La machine utilisée n’a pas `/dev/kvm`. Tout ce qui touche au comportement de Firecracker, du réseau et des snapshots vient de la lecture du code et des documentations. Les contrôles des preuves ont été écrits sur des sorties construites, pas enregistrées : si une preuve juste est refusée, c’est peut-être le contrôle qui a tort. Valide-la à la main et corrige `outils/etapes/`.
- **Les durées sont des estimations.** Tes premières étapes valent mieux que toute fourchette.
- **Les chiffres d’E2B viennent de tiers** qui ne mesurent pas tous le même intervalle. L’étape 2 crée ton propre banc, l’étape 17 le publie.
- **Firecracker bouge vite** : la branche principale est déjà au format de snapshot 14. Relis l’étape 4 si tu la commences dans plusieurs mois.

Le [résumé de la recherche](recherche/00-resume.md) liste les autres points ouverts.

## Étape 1. Une licence, une CI et aucune adresse de production

fire2 est public mais n’a pas de licence (`licenseInfo: null` le 23/12/2026), pas de dossier `.github` donc aucune CI (intégration continue : un service qui compile et teste chaque PR), et un README dont l’état est faux. `make sandbox-list` vise l’adresse de production tant qu’on ne passe pas `API_HOST` (`make/sandbox.mk:17-18`). Les 21 scénarios de `test/divergence` ne tournent que quand tu les lances, et rien ne dit comment monter la pile d’essai que les preuves suivantes utilisent. Les étapes suivantes touchent l’exec, le protocole et le réseau : mieux vaut qu’un test rouge te prévienne.

**À la fin** : fire2 a une licence reconnue, un README qui dit ce qui marche, aucune adresse de production dans le dépôt, une CI qui passe au rouge quand un build, un test ou un scénario de divergence casse, et une pile d’essai à toi (Postgres, API, worker) sur une machine KVM, avec la fiche de ce que cette machine sait faire.

**La démo** : Une PR cassée exprès passe au rouge sur un scénario de divergence, puis au vert quand tu annules la casse, et le journal du run vert liste les 21 scénarios en `--- PASS`.

**Si tu t’arrêtes ici** : un dépôt qu’on peut lire, cloner et réutiliser légalement (1.1, 1.2), sans adresse de production par défaut (1.3, 1.4), dont chaque PR est jugée par la CI (1.5, 1.9), et une pile d’essai à toi avec la fiche de ta machine (1.7, 1.8). Pas d’annonce publique avant l’étape 3.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/01-vitrine.md](roadmap/01-vitrine.md).

### 1.1 Poser une licence que GitHub reconnaît

*1 h*

Un fichier `LICENSE` Apache-2.0 est sur `main`, GitHub l’affiche dans la page du dépôt et le README dit sous quelle licence le code est distribué.

**Preuve** : GitHub rend l’identifiant `Apache-2.0` (ou `MIT` si tu as pris l’autre option) et le README a une section licence. [La commande et ses 3 contrôles](roadmap/01-vitrine.md#11-poser-une-licence-que-github-reconnaît).

### 1.2 Réécrire le README sur l’état réel

*1 h*

Le README dit ce qui marche et ce qui manque, liste les vrais prérequis d’un worker (dont `xsave`), prévient que restaurer un snapshot l’exige aussi et commence par une commande qu’un inconnu lance sans KVM.

**Preuve** : Le README n’a plus les deux erreurs d’état, ses sections `Limits` et `Prerequisites` contiennent les mots attendus (dont `xsave`), et le scénario A1 passe. [La commande et ses 5 contrôles](roadmap/01-vitrine.md#12-réécrire-le-readme-sur-létat-réel).

### 1.3 Faire refuser `make` sans hôte explicite

*1 h 30*

Un `make` sans `API_HOST` refuse au lieu de viser la production, `fire2-mcp` sans `FIRE2_API_URL` s’arrête en nommant la variable, et `f2` garde son refus de la production (par `PROD_API_HOST` dans ton `.env`).

**Preuve** : Le `make` sans hôte refuse sans appeler `curl`, le `make` avec un hôte local va jusqu’à `curl`, `f2` refuse l’hôte de production et `fire2-mcp` nomme `FIRE2_API_URL`. [La commande et ses 3 contrôles](roadmap/01-vitrine.md#13-faire-refuser-make-sans-hôte-explicite).

### 1.4 Retirer les adresses de production d’Ansible et du front

*1 h 30 ; après 1.3*

Aucun fichier suivi par git ne contient l’adresse ou l’identifiant d’une machine de production. Un déploiement sans inventaire, ou avec une valeur vide, s’arrête avec un message qui dit quoi définir.

**Preuve** : Un `git grep` ne trouve plus d’adresse réelle ni d’identifiant de connexion dans les fichiers suivis, le déploiement refuse un inventaire absent, et les deux rôles refusent un hôte d’orchestrateur vide. [La commande et ses 5 contrôles](roadmap/01-vitrine.md#14-retirer-les-adresses-de-production-dansible-et-du-front).

### 1.5 Compiler, vérifier et tester chaque PR

*1 h 30*

Chaque PR (pull request, proposition de changement) et chaque push sur `main` lance `go build`, `go vet` (avec les tags `integration` et `jailer_e2e`) et `go test ./...` sur un runner GitHub. Une PR avec un test qui échoue est rouge, et le README affiche l’état du workflow.

**Preuve** : La branche d’essai a un run rouge dû à `TestCIEssai` puis un run vert, le run vert a testé plusieurs paquets, et ses journaux montrent les deux `go vet` avec tag. [La commande et ses 6 contrôles](roadmap/01-vitrine.md#15-compiler-vérifier-et-tester-chaque-pr).

### 1.6 Sonder KVM sur les runners gratuits

*1 h 30 ; en option*

Un workflow `kvm-probe.yml`, lançable à la main et chaque semaine, imprime ce que le runner offre (noyau, hyperviseur, `/dev/kvm`, `xsave`, cgroup v2) et ne bloque jamais une PR ; il devient utile quand tu veux lancer des tests KVM dans la CI.

**Preuve** : Le journal contient un verdict, le nom de l’hyperviseur et l’échec forcé, une étape a échoué, et le run est pourtant `success` : une sonde en échec ne bloque rien. [La commande et ses 5 contrôles](roadmap/01-vitrine.md#16-sonder-kvm-sur-les-runners-gratuits).

### 1.7 Monter Postgres, l’API d’essai et lire ta machine

*1 h 45*

Un Postgres et une API à toi, séparés de l’instance en ligne, tournent sur une machine KVM : `f2 api GET /api/sandboxes` répond 200. La page `docs/mesures/hote.md` dit ce que la machine sait faire (CPU, `xsave`, noyau, taille de page, cgroup v2, `dm_thin_pool`, mémoire, disque) et sur quelle machine tu feras les étapes de snapshot.

**Preuve** : L’API répond 200, la machine imprime ses huit faits (`xsave=non` est un constat, il est accepté), cgroup v2 et `dm_thin_pool` sont disponibles et `hote.md` contient les huit faits et la décision. [La commande et ses 4 contrôles](roadmap/01-vitrine.md#17-monter-postgres-lapi-dessai-et-lire-ta-machine).

### 1.8 Installer le worker d’essai et créer une sandbox

*1 h 45 ; après 1.7*

Un worker à toi, installé par le rôle Ansible `fire2_worker` sur la machine KVM de 1.7 et enregistré auprès de ton API d’essai, tourne : une sandbox créée répond à un calcul fait dans la VM.

**Preuve** : Une sandbox est créée, répond à un calcul fait dans la VM, puis est supprimée. [La commande et ses 2 contrôles](roadmap/01-vitrine.md#18-installer-le-worker-dessai-et-créer-une-sandbox).

### 1.9 Lancer les 21 scénarios de divergence en CI

*1 h 30 ; démo de l’étape ; après 1.5, 1.4, 1.8*

Un job `integration` lance les tests sous Docker à chaque PR. Une PR cassée exprès fait passer un scénario de divergence au rouge, la correction le ramène au vert, et les 21 scénarios apparaissent dans le journal.

**Preuve** : Le run rouge nomme au moins un scénario en échec, le run vert en liste 21 réussis, et le rouge est plus ancien que le vert. [La commande et ses 3 contrôles](roadmap/01-vitrine.md#19-lancer-les-21-scénarios-de-divergence-en-ci).

## Étape 2. Un exec qui rend la main

Aujourd’hui une sortie d’exec de plus de 4 Mio donne un `500` alors que la commande a tourné, et `sh -c 'sleep 6 & echo hi'` ne rend la main qu’après 6 s parce que un processus descendant (le petit-fils du shell) garde le tube ouvert. L’échéance d’une sandbox est `created_at + ttl` (`ttl` : durée de vie en secondes) et aucune route ne la change. Ces trois défauts, et le 503 du premier exec (tâche 2.7), se voient dès le premier usage par un agent, et chaque étape suivante se mesure et se prouve avec des exec : ils passent avant le reste. Le correctif de l’agent vit dans le rootfs, l’image doit donc aussi être reconstruite et importée.

**À la fin** : fire2 rend la main quand une commande laisse un processus derrière elle, annonce une sortie tronquée au lieu de répondre `500`, et laisse prolonger la vie d’une sandbox, et ne dit `running` que quand un exec marche tout de suite.

**La démo** : Une sandbox rend 64 Mio de sortie tronqués et annoncés, `sh -c 'sleep 60 & echo hi'` rend la main, et une sandbox prolongée vit encore après le passage du reaper pendant que sa jumelle, non prolongée, est arrêtée.

**Si tu t’arrêtes ici** : Un exec qui ne casse plus sur une sortie volumineuse ni sur un processus de fond, un banc daté pour comparer les étapes suivantes, et une route pour garder une sandbox en vie.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/02-exec.md](roadmap/02-exec.md).

### 2.1 Mesurer le démarrage et l’exec

*1 h 30 ; après 1.9*

`go run ./cmd/fire2-bench -n 15` imprime trois lignes (`create_ms`, `exec_ms` avec p50, p95 et n, puis `premier_exec_503`) et écrit un JSON daté dans `docs/mesures/`, que tu commites.

**Preuve** : Deux lignes de mesure avec n=15 et la ligne `premier_exec_503`, puis la ligne lue dans le JSON qui vient d’être écrit : une date, 7 caractères de commit, 15 essais, 0 échec, arbre propre. [La commande et ses 4 contrôles](roadmap/02-exec.md#21-mesurer-le-démarrage-et-lexec).

### 2.2 Plafonner la sortie dans le client du worker

*1 h 30 ; après 1.9*

`Client.Exec` garde au plus 1 Mio par flux et dit qu’il a coupé : `runtime.ExecResponse` porte `StdoutTruncated` et `StderrTruncated`. `TestExecCapsTheOutput`, écrit avant le correctif et vu rouge, passe au vert.

**Preuve** : Le test du plafond passe, puis les paquets runtime, sandboxmgr et worker restent verts. [La commande et ses 3 contrôles](roadmap/02-exec.md#22-plafonner-la-sortie-dans-le-client-du-worker).

### 2.3 Annoncer la troncature dans l’API

*1 h 45 ; après 2.2*

Une commande qui écrit 6 Mio rend `200` avec au plus 1 Mio par flux, et la réponse de l’API dit `stdout_truncated: true`. L’outil MCP `exec_command` rend au plus 30000 caractères par flux, début et fin gardés, et le dit.

**Preuve** : Le test de route et le test de l’outil MCP passent, et les paquets voisins restent verts. [La commande et ses 3 contrôles](roadmap/02-exec.md#23-annoncer-la-troncature-dans-lapi).

### 2.4 Rendre la main malgré un processus de fond

*1 h 45 ; après 1.9*

`ExecStart` rend la main environ une seconde après la fin de la commande même si un processus descendant (le petit-fils du shell) tient le tube, ne tue pas ce processus de fond, et tue tout le groupe quand le délai tombe. Les tests de ces trois comportements, écrits avant le correctif, passent du rouge au vert.

**Preuve** : Les trois tests passent, puis les paquets agent et runtime passent en entier (le test d’annulation du runtime aussi). [La commande et ses 3 contrôles](roadmap/02-exec.md#24-rendre-la-main-malgré-un-processus-de-fond).

### 2.5 Reconstruire et déployer le rootfs

*1 h 15 ; après 2.3, 2.4*

Ton worker d’essai démarre ses VM avec le nouvel agent, et l’API et le worker d’essai tournent avec le plafond de sortie. Une sandbox neuve rend la main sur `sleep 60 & echo hi`.

**Preuve** : `hi` revient en quelques secondes au plus (l’ancien agent attendrait la fin du `sleep 60`), le `sleep` tourne encore, et l’import de l’image ne trouve plus rien à faire. [La commande et ses 3 contrôles](roadmap/02-exec.md#25-reconstruire-et-déployer-le-rootfs).

### 2.6 Une date d’expiration en base

*1 h 30 ; après 1.9*

La table `sandboxes` a une colonne `expires_at`, l’API la renvoie, et le reaper lit cette colonne au lieu de `created_at + ttl`.

**Preuve** : Les paquets orchestrator et sandbox passent en entier, les deux tests du reaper passent, et une sandbox de 600 s a une `expires_at` située 600 s après sa `created_at`. [La commande et ses 4 contrôles](roadmap/02-exec.md#26-une-date-dexpiration-en-base).

### 2.7 Ne dire running que si l’agent répond

*1 h 30 ; après 2.1*

Une sandbox n’est annoncée `running` que quand un exec marche tout de suite : le banc de 2.1 imprime `premier_exec_503=0` sur 50 créations, et deux tests de la fonction d’attente sont passés du rouge au vert.

**Preuve** : 50 créations réussies, aucun premier exec en 503, et les deux tests de la fonction d’attente passent. [La commande et ses 4 contrôles](roadmap/02-exec.md#27-ne-dire-running-que-si-lagent-répond).

### 2.8 Prolonger le TTL, puis la démo

*1 h 45 ; démo de l’étape ; après 2.5, 2.6, 2.7*

`POST /api/sandboxes/{id}/timeout` repousse l’échéance à maintenant plus `ttl`, refuse proprement ce qui ne va pas, et le reaper laisse la sandbox prolongée tranquille.

**Preuve** : Le test de route passe, la sortie de 64 Mio revient en `200` sous 4 Mio et annoncée tronquée, `hi` revient vite, 400 puis 404 puis 409 pour les trois erreurs, l’échéance prolongée tombe environ 90 s après l’appel, la jumelle est arrêtée et la sandbox prolongée tourne encore et répond. [La commande et ses 9 contrôles](roadmap/02-exec.md#28-prolonger-le-ttl-puis-la-démo).

## Étape 3. Fermer le plan de contrôle

Aujourd’hui tout hôte qui joint le port gRPC (appels entre processus, sur HTTP/2) de l’orchestrateur peut s’inscrire comme worker : `RegisterWorker` ne vérifie aucune identité (`event_grpc.go:124`), et un second appel sous le même id remplace l’adresse du vrai worker (`repository.go:118`). L’orchestrateur envoie ensuite à cette adresse les `exec` des utilisateurs. L’inscription HTTP est ouverte à tous (`auth_http.go:48`). Le réseau de l’étape 6 donnera une IP aux VM : fermer le plan de contrôle avant, pas après. Le jeton de chaque worker reste exigé quand l’étape 6 posera son pare-feu, qui jette ce qui arrive des VM vers l’hôte : deux barrières. Les plafonds par compte (3.4) restent en option, utiles dès qu’une deuxième personne a un compte.

**À la fin** : fire2 refuse tout appel gRPC sans le jeton du worker concerné, n’écoute plus hors réseau privé sans option explicite, ferme son inscription et accepte des clés d’API révocables pour les agents.

**La démo** : Tu lances la commande : trois appels sont refusés (sans jeton, avec le jeton d’un autre worker, inscription anonyme), une sandbox se crée et répond avec les bons jetons, la liste des workers ne montre aucune adresse, les 25 scénarios du banc de divergence passent, et rien ne reste sur la machine du worker.

**Si tu t’arrêtes ici** : Après 3.1, 3.2, 3.3, 3.11 et 3.10, le plan de contrôle est fermé dans les deux sens ; 3.12 le prouve de bout en bout : le dépôt peut être annoncé sans qu’un hôte du réseau puisse prendre la place d’un worker. 3.4 (plafonds par compte) peut attendre.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/03-porte.md](roadmap/03-porte.md).

### 3.1 Refuser l’écoute hors adresse privée

*1 h ; après 2.8*

Le worker et l’API refusent de démarrer leur serveur gRPC sur une adresse qui n’est ni locale, ni privée, ni Tailscale, sauf si `FIRE2_ALLOW_PUBLIC_GRPC_BIND=1` est posé.

**Preuve** : Le test de la règle passe, puis le worker et l’API, lancés avec `0.0.0.0`, sortent en erreur avec un message qui nomme `FIRE2_ALLOW_PUBLIC_GRPC_BIND`, sans avoir ouvert de port ; avec l’option posée, l’API ne refuse plus pour cette raison et échoue plus loin, sur la base inaccessible. [La commande et ses 5 contrôles](roadmap/03-porte.md#31-refuser-lécoute-hors-adresse-privée).

### 3.2 Fermer l’inscription et le mot de passe public

*1 h 30*

`POST /api/auth/signup` répond 403 sans code d’invitation valide, `cmd/devtoken` exige un mot de passe, et `EnsureUser` refuse un compte existant dont le mot de passe diffère.

**Preuve** : Une inscription sans code et une avec un faux code répondent 403, une avec le bon code répond 201, les deux tests passent, et `devtoken` sans mot de passe sort en erreur en nommant `-password`. Le compte créé par l’essai reste dans la base d’essai. [La commande et ses 5 contrôles](roadmap/03-porte.md#32-fermer-linscription-et-le-mot-de-passe-public).

### 3.3 Créer des clés d’API révocables

*1 h 45 ; après 2.8*

Un agent appelle l’API avec l’en-tête `X-API-Key` ; la clé se crée par `POST /api/keys`, se révoque par `DELETE /api/keys/{id}`, et la base n’en garde que l’empreinte SHA-256.

**Preuve** : La clé créée ouvre la liste des sandboxes, ne peut pas créer d’autre clé, n’apparaît pas dans la liste des clés, cesse de marcher dès qu’elle est révoquée, et le test d’intégration confirme que la base ne contient pas la clé en clair. [La commande et ses 5 contrôles](roadmap/03-porte.md#33-créer-des-clés-dapi-révocables).

### 3.4 Plafonner les sandboxes et le TTL

*1 h 30 ; en option*

Un compte ne peut pas avoir plus de `SANDBOX_MAX_PER_USER` sandboxes actives (429 au-delà) ni demander un `ttl` au-dessus de `SANDBOX_MAX_TTL` (400), à la création comme à la prolongation. Tâche facultative : elle devient utile dès qu’une deuxième personne a un compte.

**Preuve** : Un `ttl` de 2 heures donne 400 à la création et un `ttl` démesuré à la prolongation, au plus 2 sandboxes sont créées avant un 429, et le test des 20 créations simultanées passe. [La commande et ses 5 contrôles](roadmap/03-porte.md#34-plafonner-les-sandboxes-et-le-ttl).

### 3.5 Calculer le jeton de chaque worker

*1 h 15*

Un paquet `internal/packages/controlauth` calcule le jeton d’un worker à partir d’une graine et de son id ; `cmd/workertoken` imprime le jeton d’un id. Rien n’est encore branché.

**Preuve** : Le test passe ; deux appels sur le même id donnent le même jeton de 64 caractères, un autre id en donne un autre, et la commande refuse de produire un jeton sans graine. [La commande et ses 5 contrôles](roadmap/03-porte.md#35-calculer-le-jeton-de-chaque-worker).

### 3.6 Poser les intercepteurs gRPC des deux sens

*1 h 30 ; après 3.5*

`controlauth` fournit les intercepteurs gRPC unaire et de flux des deux services et l’option de connexion qui porte le jeton, testés sur un vrai serveur gRPC. Rien n’est encore branché.

**Preuve** : Les deux tests passent : chaque intercepteur refuse sans jeton, avec le jeton d’un autre id et avec un `worker_id` qui ne correspond pas, et laisse passer le bon. [La commande et ses 3 contrôles](roadmap/03-porte.md#36-poser-les-intercepteurs-grpc-des-deux-sens).

### 3.7 Exiger le jeton côté orchestrateur

*2 h ; après 3.1, 3.6*

L’orchestrateur refuse `RegisterWorker`, `ReportWorkerHeartbeat` et `IngestSandboxEvent` sans le jeton du worker nommé ; les workers simulés du banc l’envoient ; les scénarios F1 à F3 (à écrire dans `scenarios_control_test.go`) sont verts et les autres scénarios du banc aussi.

**Preuve** : Les scénarios F1, F2 et F3 passent avec A1, B3 et D2 (un worker qui redémarre se réinscrit avec son jeton, un événement hors ordre garde son refus), et l’API refuse de démarrer sans graine. [La commande et ses 3 contrôles](roadmap/03-porte.md#37-exiger-le-jeton-côté-orchestrateur).

### 3.8 Envoyer le jeton depuis chaque worker

*1 h 30 ; après 3.1, 3.7*

Le worker envoie son jeton à l’orchestrateur et sort en erreur sans lui ; le déploiement Ansible donne à chaque hôte son propre jeton.

**Preuve** : Le test passe, et un worker lancé sans `WORKER_TOKEN` sort en erreur en nommant la variable, même sans jailer installé, sans avoir pris le verrou ni créé son dossier. [La commande et ses 4 contrôles](roadmap/03-porte.md#38-envoyer-le-jeton-depuis-chaque-worker).

### 3.9 Présenter le jeton de l’orchestrateur à chaque worker

*1 h 30 ; après 3.8*

L’orchestrateur présente à chaque appel vers un worker le jeton de ce worker, lié à son id. Un ancien worker l’ignore : rien ne casse à ce stade.

**Preuve** : Le test du pool passe : un client au nom du bon worker réussit, un client au nom d’un autre reçoit `Unauthenticated`. Tout le dépôt compile avec la nouvelle signature de `WorkerClient`. [La commande et ses 4 contrôles](roadmap/03-porte.md#39-présenter-le-jeton-de-lorchestrateur-à-chaque-worker).

### 3.10 Lister les workers sans adresse

*1 h ; après 3.2*

`GET /api/workers` rend, derrière une session, l’id, le statut, la capacité et le dernier heartbeat de chaque worker, sans adresse ni port.

**Preuve** : Le test passe : 401 sans session, quatre champs avec une session, aucun `address` ni `port`. [La commande et ses 2 contrôles](roadmap/03-porte.md#310-lister-les-workers-sans-adresse).

### 3.11 Exiger le jeton de l’orchestrateur côté worker

*1 h 45 ; après 3.9*

Le worker refuse tout appel de `WorkerService` qui ne porte pas son jeton, sauf avec `FIRE2_CONTROL_AUTH=off` ; les six serveurs de worker des bancs de test installent le même contrôle.

**Preuve** : F4 passe avec A1, B3 et C1 (création, redémarrage, remplacement), et les paquets de l’orchestrateur, du worker et de `controlauth` passent avec les faux serveurs authentifiés. [La commande et ses 3 contrôles](roadmap/03-porte.md#311-exiger-le-jeton-de-lorchestrateur-côté-worker).

### 3.12 Rejouer trois refus et le chemin qui marche

*1 h 45 ; démo de l’étape ; après 3.1, 3.2, 3.3, 3.11, 3.10*

Une commande montre trois refus (sans jeton, jeton d’un autre worker, inscription anonyme), une sandbox créée et utilisée avec les bons jetons, la liste des workers sans leur adresse, puis les 25 scénarios du banc de divergence au vert.

**Preuve** : Les trois refus portent un code d’authentification (ou 403), la sandbox répond `bonjour` avec `exit=0`, `GET /api/workers` demande une session et rend les workers sans adresse, le worker n’a aucun résidu, et le banc de divergence affiche 25 scénarios au vert. [La commande et ses 6 contrôles](roadmap/03-porte.md#312-rejouer-trois-refus-et-le-chemin-qui-marche).

## Étape 4. Un moteur à jour

fire2 utilise Firecracker 1.16.1 (version fixée dans Ansible), que Firecracker ne maintient plus depuis le 03/12/2026 : l’Ansible, une ligne de `docs/ARCHITECTURE.md` et les mesures n’ont jamais connu d’autre version, et personne ne contrôle qu’un binaire installé est celui qu’on croit. Le noyau invité n’a ni recette ni liste d’options, `RLIMIT_FSIZE` vaut 64 Mio pour toutes les VM, et l’image n’a pas git. Aucun snapshot n’existe : changer de version, de noyau et d’image ne casse rien aujourd’hui, ce sera plus cher ensuite.

**À la fin** : fire2 tourne sur Firecracker 1.19 (repli 1.18) dont version et sommes sont vérifiées au démarrage, avec une suite de jail verte et datée, un noyau contrôlé dont le transport virtio est choisi par écrit, une limite de fichier qui suit la mémoire de la VM et une image où `git` répond.

**La démo** : Sur l’hôte d’essai, `firecracker --version` annonce 1.19.x (ou 1.18.x en repli) ; la trace datée de la suite `jailer_e2e` est verte ; une sandbox neuve répond à `git --version` ; et le tableau de `docs/mesures/versions.md` montre le démarrage à froid mesuré en 1.16.1 et en 1.19 (ou 1.18).

**Si tu t’arrêtes ici** : Après 4.4 : un hôte en Firecracker 1.19 avec une suite de jail verte et datée. Après 4.8 : en plus mesuré, noyau et image contrôlés, prêt pour l’étape 5 (essai à la main), mais pas encore de réseau.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/04-moteur.md](roadmap/04-moteur.md).

### 4.1 Verrouiller la version de Firecracker

*1 h ; après 3.12*

Une page `docs/firecracker-upgrade.md` dit quelle version viser, laquelle prendre en repli, à quelles conditions en choisir une autre et à quel rythme monter. Un test échoue dès que `firecracker_version` bouge sans que les mentions marquées de la doc suivent.

**Preuve** : Les deux tests passent, la page nomme une version visée en 1.19 ou plus et un repli en 1.17 ou 1.18 et porte au moins trois règles, et `docs/ARCHITECTURE.md` porte au moins un marqueur. [La commande et ses 7 contrôles](roadmap/04-moteur.md#41-verrouiller-la-version-de-firecracker).

### 4.2 Refuser au démarrage un binaire Firecracker inattendu

*1 h 15 ; après 3.12*

Le worker refuse de démarrer quand `firecracker` ou `jailer` n’a pas la version ou la somme sha256 attendue, avec un message qui dit laquelle des deux a échoué, ce que le binaire annonce et ce qui était attendu.

**Preuve** : Le test unitaire passe. Le vrai worker sort avec le code 1 dans les deux cas, et la ligne de refus nomme la variable qui n’a pas été satisfaite avec sa valeur attendue. [La commande et ses 5 contrôles](roadmap/04-moteur.md#42-refuser-au-démarrage-un-binaire-firecracker-inattendu).

### 4.3 Installer la version visée de Firecracker sur l’hôte d’essai

*1 h 45 ; après 4.1, 4.2*

L’hôte KVM d’essai fait tourner `firecracker` et `jailer` en 1.19.x, épinglés par version et sommes, et une sandbox neuve y répond avec ce binaire ; le test de la tâche 4.1 est repassé au vert après avoir été rouge.

**Preuve** : Le nombre de `xsave` est lu (zéro permis avec le script de lancement), le test de cohérence passe, les binaires annoncent 1.19.x (ou 1.18.x), le format d’état est v13 en 1.19 et v12 en 1.18, et la sandbox répond. Le processus Firecracker a la somme de `FIRECRACKER_BIN` attendue par `defaults/main.yml`, et un worker qui attend 1.16.1 refuse de démarrer. [La commande et ses 7 contrôles](roadmap/04-moteur.md#43-installer-la-version-visée-de-firecracker-sur-lhôte-dessai).

### 4.4 Faire passer jailer_e2e sur l’hôte KVM

*1 h 45 ; après 4.3*

`make jailer-e2e` compile la suite, la lance en root sur l’hôte d’essai avec l’environnement du worker, et rend une sortie verte, gardée dans `docs/mesures/jailer-e2e-<date>-<commit>.txt` avec trois lignes d’en-tête (version de Firecracker, commit de fire2, date).

**Preuve** : Treize tests `TestJailer…` passent, rien ne tombe ni n’est sauté, la trace porte la date du jour et la version de Firecracker (1.19, ou 1.18 en repli) en en-tête. La commande de la trace est celle de la cible, pas écrite à la main. [La commande et ses 6 contrôles](roadmap/04-moteur.md#44-faire-passer-jailer_e2e-sur-lhôte-kvm).

### 4.5 Caler RLIMIT_FSIZE sur la mémoire de la VM

*1 h 30 ; après 4.4*

Le jailer de chaque VM reçoit une limite de taille de fichier égale à sa mémoire invitée plus une marge, au lieu de 64 Mio pour toutes. Un test unitaire le dit, et `/proc/<pid>/limits` du Firecracker en cours le confirme sur l’hôte.

**Preuve** : Le test passe. Pour 128 Mio de mémoire, la limite lue vaut au moins 134217728 octets, pour 256 Mio au moins 268435456, et les deux valeurs diffèrent. [La commande et ses 6 contrôles](roadmap/04-moteur.md#45-caler-rlimit_fsize-sur-la-mémoire-de-la-vm).

### 4.6 Vérifier la configuration du noyau invité

*2 h ; après 4.3*

Un script `kernel/check-config.sh` lit un fichier `.config` et refuse s’il manque une option de `kernel/required-options`. Une page `docs/kernel.md` donne la recette du noyau. La `.config` du noyau de l’hôte d’essai passe le contrôle.

**Preuve** : La config de référence passe, les deux variantes cassées sont refusées avec le nom de l’option, la `.config` de l’hôte passe, la doc dit si fire2 reste en MMIO ou passe en PCI, et le noyau qui tourne dans la sandbox porte bien le pilote de la carte réseau. [La commande et ses 8 contrôles](roadmap/04-moteur.md#46-vérifier-la-configuration-du-noyau-invité).

### 4.7 Ajouter git, curl, iproute2 et ca-certificates à l’image

*1 h 45 ; après 4.3*

Un script `rootfs/add-packages.sh` ajoute à l’ext4 de base les paquets de `rootfs/packages` ; l’image qui en sort, passée par `make rootfs`, donne dans une sandbox un `git --version`, un `ip -V` et un `curl` qui répondent, sans clé SSH d’hôte ni secret du constructeur.

**Preuve** : git, ip et curl répondent avec leur version, l’image a ses certificats et aucune clé d’hôte, et `git` hors d’un dépôt échoue avec le code 128 de git (une commande absente donnerait 127). [La commande et ses 5 contrôles](roadmap/04-moteur.md#47-ajouter-git-curl-iproute2-et-ca-certificates-à-limage).

### 4.8 Refaire la mesure de l’étape 2 et comparer

*1 h 45 ; démo de l’étape ; après 4.4, 4.5, 4.6, 4.7*

Le banc de l’étape 2 tourne sur la pile à jour (Firecracker 1.19 ou son repli, nouveau noyau, image avec git) et une page `docs/mesures/versions.md` met côte à côte, pour la même machine, la mesure d’avant et celle d’après.

**Preuve** : La version est 1.19 (ou 1.18 en repli), la suite de jail est verte et sa trace porte une date, git répond, le banc imprime ses lignes pour 15 essais, et le tableau garde les deux versions côte à côte. [La commande et ses 6 contrôles](roadmap/04-moteur.md#48-refaire-la-mesure-de-létape-2-et-comparer).

## Étape 5. Un snapshot à la main

fire2 lance chaque VM dans un netns qui ne contient que `lo`, avec `--config-file`, sous un uid sans capacité (`shim/server.go:198`, `shim/jail.go:72`, `docs/ARCHITECTURE.md:33`). La recherche lit dans Firecracker que le tap est rouvert par son nom à la restauration, qu’un état ne se charge pas sur une VM démarrée par fichier de configuration et que le jailer rejoint un netns par `--netns`, mais rien de cela n’a tourné : la machine de recherche n’a pas `/dev/kvm`. Quelques heures de shell sur ta machine KVM, avant d’écrire du Go à l’étape 6, te disent si le schéma réseau tient. Prérequis : une machine dont `grep -c -w xsave /proc/cpuinfo` rend au moins 1 ; sans `xsave`, d’après le code du noyau et de Firecracker (lu, non essayé), un snapshot se prend mais ne se restaure pas, et 5.4, 5.7 et 5.9 ne peuvent pas passer ; or l’étape 6 demande `docs/reseau-invariants.md`, écrit par 5.7, qui reprend l’état restauré de 5.4 : il faut donc 5.1 à 5.4 et 5.7 faites sur une machine avec `xsave` avant de l’aborder.

**À la fin** : fire2 ne change pas, mais tu as vu sur une vraie VM qu’un état figé repart avec son compteur et son réseau, que le jailer rejoint un netns nommé avec un tap de l’uid de la VM sans rien laisser derrière lui, et qu’une VM atteint l’hôte par toutes ses adresses tant qu’aucune règle ne le jette ; tu as écrit les invariants réseau que l’étape 6 doit tenir.

**La démo** : Sur la machine KVM, une seule commande boote une VM, fige son état, tue le processus et le restaure : le compteur de l’invité reprend où il s’était arrêté et l’hôte pingue l’invité. La page des invariants donne les valeurs que la console montre, et il ne reste ni VM, ni tap, ni netns.

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 5.9, tu as un dossier de notes, un script de démo, une page d’invariants et une sonde de l’hôte : aucun code de fire2 n’a changé, et le schéma de l’étape 6 repose sur des essais (netns nommé, tap, jailer avec `--netns`, accès à l’hôte), sauf `un netns par VM`, que seuls les clones de l’étape 14 testent. Sans `xsave`, fais 5.1 à 5.3, 5.5, 5.6 et 5.8 et écris « snapshots reportés » dans `/var/tmp/f2-essai/notes.md`, mais ne passe pas à l’étape 6 : elle demande `docs/reseau-invariants.md` (5.7), donc 5.1 à 5.4 et 5.7 sont à faire sur une machine qui a `xsave`. Seule 5.9, la démo rejouée, peut attendre.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/05-essai.md](roadmap/05-essai.md).

### 5.1 Un tap dans un netns nommé, une VM qui répond

*1 h 15 ; à coder seul ; après 4.8*

Sur la machine KVM de ton worker d’essai, une VM Firecracker lancée à la main tourne dans un netns nommé `f2essai-a`, avec un tap que seul ce netns voit, et l’hôte la joint par ping depuis ce netns.

**Preuve** : Le fichier de prédiction est plus ancien que la console, un Firecracker tourne dans un netns `f2essai*` avec un tap, l’hôte n’en voit aucun, et trois pings sur trois reçoivent une réponse ; la ligne `xsave=` dit si 5.4, 5.7 et 5.9 pourront passer ici ; `non` veut dire qu’il faudra 5.1 à 5.4 et 5.7 ailleurs avant l’étape 6. [La commande et ses 5 contrôles](roadmap/05-essai.md#51-un-tap-dans-un-netns-nommé-une-vm-qui-répond).

### 5.2 Un compteur et un test de passerelle dans l’invité

*1 h ; à coder seul ; après 5.1*

L’invité écrit sur sa console, chaque seconde, une ligne `compteur=N passerelle=ok t=SECONDES` où `ok` vient d’un vrai test vers l’adresse du tap, et `ko` quand le tap est coupé ; ces lignes arrivent dans `console-avant.log`.

**Preuve** : La prédiction précède la console, la console grossit pendant la mesure, le compteur ne fait que croître, au moins trois lignes disent `passerelle=ok` puis au moins une dit `ko` (la coupure du tap) et des lignes `ok` reviennent après elle. [La commande et ses 5 contrôles](roadmap/05-essai.md#52-un-compteur-et-un-test-de-passerelle-dans-linvité).

### 5.3 Piloter la VM par sa socket, sans fichier de configuration

*1 h 15 ; à coder seul ; après 5.2*

La VM démarre sans `--config-file`, configurée puis lancée par des requêtes sur la socket d’API, avec le même compteur sur la console ; tu as aussi gardé la réponse de Firecracker à une demande de chargement d’état sur une VM démarrée par fichier.

**Preuve** : La réponse gardée contient le refus de Firecracker (HTTP 400, message « not supported after starting the microVM »), le processus en cours n’a pas `--config-file` dans sa ligne de commande, et son compteur avance en direct. [La commande et ses 5 contrôles](roadmap/05-essai.md#53-piloter-la-vm-par-sa-socket-sans-fichier-de-configuration).

### 5.4 Geler, tuer, restaurer et voir le compteur continuer

*2 h ; à coder seul ; après 5.3*

La VM de la tâche précédente est figée dans deux fichiers sous `/var/tmp/f2-essai/gel`, son processus est tué, un processus neuf la restaure, et sa console continue le compteur et la passerelle ; tes prédictions étaient écrites avant.

**Preuve** : La prédiction précède les fichiers, l’état figé tient en deux fichiers, l’ancien processus est mort, le nouveau vit, et le compteur reprend près de là où l’ancien s’est arrêté. [La commande et ses 5 contrôles](roadmap/05-essai.md#54-geler-tuer-restaurer-et-voir-le-compteur-continuer).

### 5.5 Lancer la VM par le jailer, dans un netns nommé

*1 h 30 ; à coder seul ; après 5.2*

Une VM se lance par le jailer, sous un uid sans droits, depuis un netns neuf, dans le netns nommé `f2essai-j` que le jailer rejoint par `--netns` ; son tap appartient à cet uid, le netns de la VM est bien celui du nom, et une VM lancée sans `--netns` n’a que `lo`.

**Preuve** : La prédiction précède la console, un Firecracker tourne dans le netns `f2essai-j` avec un uid sans droits et une racine sous `/var/tmp/f2-essai/jail`, le tap appartient à cet uid, le netns de la VM a le numéro de celui du nom, trois pings sur trois reçoivent une réponse, et la VM sans `--netns` ne voit que `lo`. [La commande et ses 5 contrôles](roadmap/05-essai.md#55-lancer-la-vm-par-le-jailer-dans-un-netns-nommé).

### 5.6 Dix lancements par le jailer sans fuite

*1 h 15 ; à coder seul ; après 5.5*

Dix lancements par le jailer, chacun dans un netns neuf qui rejoint un netns nommé avec son tap, ne laissent derrière eux ni netns, ni montage, ni tap, ni chroot ; tu avais prédit ce qui reste.

**Preuve** : La prédiction précède `cycles.sh`, les dix cycles reçoivent leur réponse au ping et se terminent en 0, et ils ne laissent ni montage de netns, ni netns avec processus, ni netns nommé en plus. [La commande et ses 3 contrôles](roadmap/05-essai.md#56-dix-lancements-par-le-jailer-sans-fuite).

### 5.7 Casser deux invariants, sonder l’hôte, écrire la page

*1 h 30 ; à coder seul ; après 5.4, 5.5*

Une restauration témoin passe, deux ruptures volontaires sont observées et notées, et `docs/reseau-invariants.md` énonce les invariants avec ce qui casse quand on en change un, et ce que 5.5 a montré du jailer.

**Preuve** : La restauration témoin a au moins trois lignes `passerelle=ok`, la page donne les valeurs que la console montre, et au moins deux ruptures sont documentées dont une coupe la passerelle ou la restauration. [La commande et ses 4 contrôles](roadmap/05-essai.md#57-casser-deux-invariants-sonder-lhôte-écrire-la-page).

### 5.8 Sonder l’hôte depuis un netns jetable

*1 h 15 ; après 5.1*

Une sonde sans VM montre qu’un paquet d’un netns jetable atteint l’hôte tant qu’aucune règle ne le jette, et que ce que la table `input` jette est compté ; la ligne `hote_sans_regle:` est dans `docs/reseau-invariants.md`.

**Preuve** : La sonde réussit sans règle, échoue avec la table en comptant le paquet, ne change pas les autres tables de l’hôte et ne laisse rien. [La commande et ses 3 contrôles](roadmap/05-essai.md#58-sonder-lhôte-depuis-un-netns-jetable).

### 5.9 Rejouer le gel et la restauration en une commande

*1 h 15 ; démo de l’étape ; à coder seul ; après 5.7, 5.8, 5.6*

`demo.sh` rejoue le gel, le kill et la restauration de bout en bout dans un netns `f2essai-demo`, puis nettoie, et les valeurs de la page des invariants sont celles que sa console montre.

**Preuve** : `demo.sh` se termine sans erreur, le compteur reprend après la restauration et trois pings répondent, la page donne les valeurs que la console de la démo montre, et rien ne reste. [La commande et ses 3 contrôles](roadmap/05-essai.md#59-rejouer-le-gel-et-la-restauration-en-une-commande).

## Étape 6. Une carte réseau, tout refusé

Aujourd’hui une VM n’a pas de carte réseau : le shim lui donne un netns anonyme qui ne contient que `lo` (`internal/packages/shim/server.go:198`) et `vm.json` ne décrit aucune interface (`internal/packages/runtime/client.go:205`). La carte doit exister avant le premier snapshot gardé, parce qu’un snapshot fige le nom du tap et l’adresse de l’invité et que les périphériques de fire2 sont tous en virtio-mmio (`internal/packages/sandboxmgr/vm.go:49`), sans ajout de carte après le démarrage (recherche 81, non essayé ici). Une carte qui laisserait la VM joindre l’hôte, l’IP Tailscale ou les métadonnées du cloud serait pire que pas de carte : les règles de refus sont donc posées avant que l’interface monte, et rien ne sort vers Internet avant l’étape 7.

**À la fin** : fire2 donne à chaque VM une carte réseau dans son propre netns, avec la même IP, la même MAC et le même nom de tap partout, refuse tout ce qui en sort sauf la réponse de sa passerelle, et ne laisse rien sur l’hôte après la suppression de la VM.

**La démo** : Deux sandboxes naissent avec la même IP invitée `172.30.0.2/30`. Depuis la première, la passerelle répond à l’ARP avec sa MAC fixe, puis vingt-cinq destinations sont refusées : l’hôte, son IP Tailscale, les métadonnées `169.254.169.254`, l’autre VM, les adresses privées, lien-local et CGNAT et le port 25 sont jetés en silence (code 28), chacun par sa règle dont le compteur monte, et le multicast, la diffusion et cinq adresses IPv6 sont refusés d’emblée (code 7). Cent créations et suppressions plus tard, `f2 inv apres` rend `residu=0`.

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 6.11, le réseau de chaque VM se crée et se défait tout seul, prouvé par des sondes que des règles jettent, et le schéma est prêt pour l’accès Internet de l’étape 7 : le NAT (traduction d’adresse, avec un SNAT dans le netns) y ajoute des `accept` devant deux règles `drop` de l’hôte.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/06-carte.md](roadmap/06-carte.md).

### 6.1 Écrire l’ADR et le plan d’adresses

*1 h 15 ; après 5.5, 5.7*

La page `docs/adr/0001-schema-reseau.md` écrit le schéma, et le paquet `internal/packages/vmnet` en tire une fonction pure, `Ranges.Plan(slot)`, qui rend pour un slot tous les noms et adresses ; un test prouve les invariants sur les 4096 slots.

**Preuve** : Les deux tests passent, le test d’invariants affiche une seule identité invitée pour les 4096 slots et un nom de lien d’au plus 15 caractères, et l’ADR a ses six sections. [La commande et ses 5 contrôles](roadmap/06-carte.md#61-écrire-ladr-et-le-plan-dadresses).

### 6.2 Créer le netns nommé et le tap

*1 h 30 ; après 6.1*

`vmnet.Create` fait naître `/run/netns/fire2-<slot>` et, dedans, un tap `tap0` persistant qui appartient à l’uid et au gid de la VM, avec la MAC de la passerelle ; `vmnet.Delete` défait tout, et rejouer l’un ou l’autre ne casse rien.

**Preuve** : Le test passe : le netns a son ancre, le tap est persistant, son uid et son gid sont ceux de la VM, un second `Create` et deux `Delete` ne cassent rien, et aucune ancre `fire2-*` ne reste. [La commande et ses 5 contrôles](roadmap/06-carte.md#62-créer-le-netns-nommé-et-le-tap).

### 6.3 Relier le netns à l’hôte par un veth

*1 h 15 ; après 6.2*

`Create` ajoute au netns une paire veth /31 vers l’hôte, l’adresse de la passerelle sur `tap0` et `ip_forward=1` dans le netns seulement ; tous les liens restent DOWN, donc rien ne circule encore ; `Delete` retire d’abord le veth par son nom.

**Preuve** : Le test passe : le bout hôte et le bout netns du veth ont chacun une adresse d’un même /31, tout est DOWN, `ip_forward` vaut 1 dans le netns et n’a pas bougé sur l’hôte, et `Delete` ne laisse ni veth ni netns. [La commande et ses 5 contrôles](roadmap/06-carte.md#63-relier-le-netns-à-lhôte-par-un-veth).

### 6.4 Écrire et poser les règles de refus

*1 h 30 ; après 6.3*

Deux tables nftables, `fire2_vm` dans chaque netns et `fire2_guard` sur l’hôte, se génèrent en texte, passent `nft -c` et se posent de façon atomique et rejouable, sans monter aucun lien.

**Preuve** : Les deux tests passent : `nft -c` accepte les deux tables, le netns a une table et l’hôte une table, rejouer `Guard` n’en crée pas une deuxième, les compteurs sont à 0 et aucun lien autre que `lo` n’est UP. [La commande et ses 5 contrôles](roadmap/06-carte.md#64-écrire-et-poser-les-règles-de-refus).

### 6.5 Monter les liens et voir passer un paquet

*1 h 45 ; après 6.4*

`Up` monte les liens et ajoute la route par défaut, `Setup` enchaîne `Create`, `Guard`, `Up`, et un test sonde depuis un faux invité : sans règles un paquet sort du netns, avec la table de l’hôte seule la sonde de l’hôte est jetée et comptée. Une mesure donne le coût de `Setup`.

**Preuve** : Sans règles, un paquet sort du netns pour chaque sonde. Avec la table de l’hôte seule, la sonde de l’hôte est jetée par `vm-hote`. Un `Setup` dont les règles échouent ne laisse aucun lien monté, et la médiane de `Setup` s’affiche. [La commande et ses 6 contrôles](roadmap/06-carte.md#65-monter-les-liens-et-voir-passer-un-paquet).

### 6.6 Passer le netns au jailer et déclarer la carte

*1 h 15 ; après 6.1*

`jail.json` porte le chemin du netns, le jailer reçoit `--netns` avant le `--`, `vm.json` déclare l’interface `eth0` reliée à `tap0` avec la MAC invitée, et un `jail.json` écrit avant cette étape se lit toujours.

**Preuve** : Les trois tests passent. Le jailer reçoit `--netns /run/netns/fire2-7` avant le `--`, un ancien `jail.json` se lit encore, et `vm.json` déclare `eth0` sur `tap0` avec la MAC invitée, et ne contient aucune interface quand la requête n’en a pas. [La commande et ses 5 contrôles](roadmap/06-carte.md#66-passer-le-netns-au-jailer-et-déclarer-la-carte).

### 6.7 Câbler le réseau dans la création d’une VM

*2 h ; après 6.5, 6.6*

Une sandbox créée par le worker reçoit son netns, son tap et ses règles avant le jailer, démarre dans son netns avec `tap0` ouvert, répond à `exec` et ne laisse rien après sa suppression ; un `jail.json` sans netns refuse de démarrer au lieu d’ouvrir un tap sur l’hôte.

**Preuve** : Les deux tests passent. Firecracker tourne dans le netns `fire2-<slot>`, `tap0` est UP avec une porteuse (Firecracker l’a ouvert), `exec` répond, une VM sans netns refuse de démarrer sans toucher à l’hôte, et `assertB1` ne trouve plus ni netns ni veth. [La commande et ses 5 contrôles](roadmap/06-carte.md#67-câbler-le-réseau-dans-la-création-dune-vm).

### 6.8 Configurer l’interface de l’invité par l’agent

*1 h 30 ; après 6.7*

L’agent, init de la VM, lit `fire2.ip` et `fire2.gw` sur la ligne de commande du noyau, donne à `eth0` son adresse et sa route par défaut, coupe l’IPv6 de cette interface et la monte ; une VM sans ces arguments démarre comme avant.

**Preuve** : La VM voit `eth0` avec `172.30.0.2/30`, une route par défaut vers `172.30.0.1`, la MAC `06:00:ac:1e:00:02` et l’IPv6 coupé sur `eth0`. [La commande et ses 5 contrôles](roadmap/06-carte.md#68-configurer-linterface-de-linvité-par-lagent).

### 6.9 Défaire le réseau à la suppression et au crash

*1 h 45 ; après 6.7*

Le réseau d’une VM disparaît à sa suppression, à l’échec de sa création, quand son `jail.json` est perdu et quand elle est tuée sans le worker.

**Preuve** : Les trois scénarios passent : l’orphelin sans VM est retiré, le rejeu laisse un seul netns, un seul tap et une seule VM, et la VM tuée ne laisse ni veth ni ancre. [La commande et ses 5 contrôles](roadmap/06-carte.md#69-défaire-le-réseau-à-la-suppression-et-au-crash).

### 6.10 Survivre au redémarrage et refuser un hôte mal réglé

*1 h 30 ; après 6.9*

Un redémarrage du worker ne touche pas au réseau des VM vivantes ; le worker refuse de démarrer si `nft` ou `ip` manque, si une table d’essai ne se crée pas ou si la plage des veth chevauche l’hôte ou le tailnet.

**Preuve** : Après la mort du worker, les trois VM gardent leur netns, la table de l’hôte et leur `exec`. Le worker refuse de démarrer sur une plage qui chevauche une route, le tailnet, un nombre d’UID trop grand ou une commande absente, et accepte une configuration saine. [La commande et ses 4 contrôles](roadmap/06-carte.md#610-survivre-au-redémarrage-et-refuser-un-hôte-mal-réglé).

### 6.11 Deux VM, même IP, tout refusé

*1 h 30 ; démo de l’étape ; après 6.8, 6.10*

Deux sandboxes vivantes ont la même adresse invitée ; chacune voit sa passerelle et rien d’autre ; vingt-cinq destinations interdites (l’hôte, le tailnet, les métadonnées de cloud, l’autre VM, les plages privées et lien-local, le multicast, le SMTP, l’IPv6) sont refusées, la plupart par une règle ; cent créations et suppressions ne laissent rien.

**Preuve** : Les deux VM ont la même adresse, la passerelle répond avec sa MAC fixe et l’écouteur de l’hôte répond. Les dix-huit sondes IPv4 rendent 28 et les sept autres rendent 7. Les compteurs `vm-interne`, `vm-smtp` et `vm-defaut` du premier netns ont monté, la table de l’hôte n’a rien compté (la première ligne a tout jeté), et `residu=0` après cent cycles. [La commande et ses 6 contrôles](roadmap/06-carte.md#611-deux-vm-même-ip-tout-refusé).

## Étape 7. Sortir sur Internet

Aujourd’hui une sandbox n’a que `lo` (`docs/ARCHITECTURE.md:39`) : sans réseau, ni `git clone` ni `npm ci` n’ont de sens pour un agent. À l’étape 6 la VM reçoit une carte et une liste de refus, mais tout reste fermé. Cette étape ouvre la sortie sur demande seulement, sans perdre un seul des refus.

**À la fin** : fire2 laisse une sandbox créée avec `network: internet` joindre Internet (DNS, HTTPS, git), garde les autres fermées, freine ses rafales de connexions, et `fire2 doctor` dit par une ligne `FIX:` ce qui manque sur la machine (KVM, xsave, noyau, nft, ip, transfert).

**La démo** : Crée une sandbox `internet` et une sandbox `off`. Le `git clone` d’un petit dépôt public réussit dans la première et échoue dans la seconde. Depuis la première, une adresse du tailnet, les métadonnées `169.254.169.254` et le port 25 d’un serveur de mail restent fermés. Tout est supprimé et `residu=0`.

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 7.8, un agent clone un dépôt public depuis une sandbox ouverte, une sandbox bruyante ne remplit plus la table de suivi des connexions de l’hôte et `fire2 doctor` explique les pannes d’hôte ; sans l’option 7.7, le débit n’est pas plafonné et un chemin à MTU réduite peut encore figer un gros téléchargement.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/07-sortie.md](roadmap/07-sortie.md).

### 7.1 Un fire2 doctor qui dit quoi faire

*1 h 30 ; après 6.11*

`go run ./cmd/fire2 doctor` contrôle KVM, cgroup v2, le module `dm_thin_pool`, le noyau hôte, `xsave`, la présence de `nft` et `ip` et la création d’une table nft d’essai. Chaque échec est suivi d’une ligne `FIX:` qui dit quoi faire, et toutes les erreurs sortent d’un coup.

**Preuve** : Les six tests passent. Le doctor imprime une ligne par contrôle, dont `kvm`, `xsave` et `nft_table`, et exactement une ligne `FIX:` sous chaque `FAIL` ou `WARN`. Un `FAIL` sur `nft_table` est normal si tu ne lances pas le doctor en root. [La commande et ses 5 contrôles](roadmap/07-sortie.md#71-un-fire2-doctor-qui-dit-quoi-faire).

### 7.2 Le champ network, de l’API au worker

*1 h 45 ; après 6.11*

`POST /api/sandboxes` accepte `"network":"off"` ou `"internet"`, met `off` quand le champ manque, répond 400 pour toute autre valeur, et la valeur arrive jusqu’au worker. La valeur `internet` n’ouvre encore rien.

**Preuve** : Une sandbox créée sans champ rend `"network":"off"`, une autre rend `"network":"internet"`, une valeur inconnue rend `http=400`, et les quatre tests passent. [La commande et ses 5 contrôles](roadmap/07-sortie.md#72-le-champ-network-de-lapi-au-worker).

### 7.3 Table NAT et transfert de l’hôte

*1 h 30 ; après 7.2*

Une seule table nft de l’hôte porte le NAT de toutes les VM, `ip_forward` vaut 1 et tient, la table reste en place quand le worker redémarre. Aucune sandbox ne sort encore : le netns reste fermé jusqu’à la tâche 7.4.

**Preuve** : Les deux tests passent, l’hôte a une seule règle masquerade et `ip_forward` vaut 1. Les VM ne sortent pas encore : c’est la tâche 7.4. [La commande et ses 4 contrôles](roadmap/07-sortie.md#73-table-nat-et-transfert-de-lhôte).

### 7.4 Ouvrir la sortie d’une sandbox internet

*1 h 45 ; après 7.3*

Une sandbox `internet` joint un site public en HTTPS (par adresse : le DNS vient en 7.6), une sandbox `off` n’y arrive pas. Les règles qui l’ouvrent vivent dans son netns et disparaissent avec lui.

**Preuve** : La sandbox `internet` ouvre une connexion HTTPS vers une adresse publique et reçoit une réponse, la sandbox `off` n’y arrive pas, et l’hôte a une seule règle masquerade pour les deux VM. [La commande et ses 4 contrôles](roadmap/07-sortie.md#74-ouvrir-la-sortie-dune-sandbox-internet).

### 7.5 Cohabiter avec Docker et ufw

*1 h 30 ; après 7.1, 7.4*

Quand une chaîne `forward` étrangère jette les paquets, `fire2 doctor` le dit avec le réglage exact de l’outil responsable (Docker, ufw), la sortie d’une sandbox `internet` est coupée tant que cette chaîne existe, et `ip_forward` à 0 est signalé. La preuve coupe le transfert de la machine entière : elle ne tourne que sur un worker d’essai dédié.

**Preuve** : La garde passe, la sortie marche, puis elle est coupée pendant que la fausse chaîne existe, et `fire2 doctor` écrit une ligne `FAIL` sur `forward` suivie d’une ligne `FIX:` qui nomme Docker. Une fois la chaîne retirée, la sortie revient. Avec `ip_forward` à 0, le doctor écrit `FAIL ip_forward` et un `FIX:` avec `sysctl`, puis `ip_forward` reprend sa valeur d’origine. [La commande et ses 5 contrôles](roadmap/07-sortie.md#75-cohabiter-avec-docker-et-ufw).

### 7.6 Un DNS écrit par l’agent

*1 h 45 ; après 7.4*

Une sandbox `internet` résout les noms avec les résolveurs réels de l’hôte, par un `/etc/resolv.conf` que l’agent écrit à chaque démarrage. Aucune adresse `127.x` ni du tailnet n’y figure, et une sandbox `off` ne résout rien.

**Preuve** : Le fichier de la sandbox `internet` liste des résolveurs qui ne sont ni en `127.x` ni dans le tailnet, `getent` trouve `example.com` depuis cette sandbox et ne le trouve pas depuis la sandbox `off`. [La commande et ses 4 contrôles](roadmap/07-sortie.md#76-un-dns-écrit-par-lagent).

### 7.7 MTU 1280 et plafond de débit

*2 h ; en option ; après 7.4, 7.6*

La MTU vaut la même valeur (1280 par défaut) dans la VM, sur le tap et sur les deux bouts du veth. Les connexions TCP sont écrêtées en conséquence, le débit sortant est plafonné par le limiteur de Firecracker, et un téléchargement de plus de 100 Ko arrive entier. Utile quand un `git clone` ou un `npm ci` se fige après la connexion (MTU réduite, comme un tunnel).

**Preuve** : Les MTU de la VM, du tap, du `vpeer` et du veth hôte sont égales à 1280, la règle d’écrêtage du MSS du netns a compté des paquets pendant le téléchargement, Firecracker rapporte un seau d’octets non nul (le débit réel n’est pas mesuré ici) et le téléchargement de plusieurs centaines de Ko se termine. [La commande et ses 4 contrôles](roadmap/07-sortie.md#77-mtu-1280-et-plafond-de-débit).

### 7.8 Plafonner les connexions d’une sandbox

*1 h 15 ; après 7.4*

Une sandbox `internet` qui lance des milliers de connexions vers une adresse muette est freinée avant conntrack : le compteur de la règle de `drop` monte et une autre sandbox garde sa sortie. Un plafond de connexions par sandbox existe aussi, prouvé par son test.

**Preuve** : Les deux tests passent, la rafale finit, le voisin ouvre une connexion pendant ce temps et le compteur de la règle de `drop` compte au moins un SYN jeté. Le plafond de connexions simultanées `K` n’est exercé que par `TestNetnsConnCapDrops`. [La commande et ses 4 contrôles](roadmap/07-sortie.md#78-plafonner-les-connexions-dune-sandbox).

### 7.9 Démo : git clone en sortie, rien ne sort en off

*1 h 45 ; démo de l’étape ; après 7.5, 7.6, 7.8*

Dans une sandbox `internet`, un `git clone` d’un petit dépôt public réussit. Dans une sandbox `off` il échoue. Les refus de l’étape 6 tiennent depuis la sandbox ouverte, y compris celui de l’adresse de l’hôte, les MTU de la VM et de l’hôte sont imprimées avec un avertissement si la VM dépasse l’hôte, la durée du premier `curl` est mesurée, et tout est supprimé avec `residu=0`.

**Preuve** : Le dépôt est cloné dans la sandbox ouverte et pas dans la fermée, les refus voulus tiennent et `github.com:443` passe, les MTU sont imprimées, une médiane de premier `curl` est imprimée sur cinq essais, et le dernier mot est `residu=0`. [La commande et ses 5 contrôles](roadmap/07-sortie.md#79-démo--git-clone-en-sortie-rien-ne-sort-en-off).

## Étape 8. Processus de fond et sortie par curseur

Aujourd’hui un `exec` attend la fin de la commande, plafonnée à 4 minutes (`execTimeout`, `client.go:82`), garde toute sa sortie en mémoire et tue la commande quand le client part (`grpc_server.go:53`). Un serveur de dev ne peut donc pas vivre pendant que l’agent de dev travaille, et les fichiers (étape 10) comme la pause (étape 13) supposent un processus qui survit au client.

**À la fin** : fire2 lance un processus de fond dans une sandbox et rend son identifiant, laisse relire sa sortie par curseur après une coupure du client, la suit en direct par lectures longues et tue tout le groupe du processus, sans le plafond de 4 minutes.

**La démo** : Lance deux boucles `sh` en fond sous un `sh` chef dans une sandbox, coupe le client, relis seulement la suite depuis le curseur, tue le chef seul (les deux boucles écrivent encore), puis tue le groupe : plus aucun processus ne reste et le journal ne grandit plus. Montrable en une minute.

**Si tu t’arrêtes ici** : Après 8.8, l’API lance, relit par curseur et tue un processus de fond avec curl ; les outils MCP viennent avec 8.13 et le client en ligne de commande avec 8.14.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/08-fond.md](roadmap/08-fond.md).

### 8.1 Écrire le contrat de l’agent en proto

*1 h ; après 7.9*

`proto/agent/v1/agent.proto` décrit les appels de processus de fond et `GetInfo`, le code généré compile, et l’agent annonce son niveau d’API et ses capacités. Les autres appels répondent `Unimplemented` pour l’instant.

**Preuve** : Le test de `GetInfo` passe, le client généré a les cinq appels du contrat, et tout le dépôt compile. [La commande et ses 5 contrôles](roadmap/08-fond.md#81-écrire-le-contrat-de-lagent-en-proto).

### 8.2 Lancer un processus de fond qui garde son code

*1 h 30 ; après 8.1*

`StartProcess` lance la commande dans son propre groupe de processus, sans attendre ses sorties, rend un `id` et un pid ; `ListProcesses` la montre ; un id encore vivant est refusé ; quand elle finit, son code de sortie est gardé.

**Preuve** : Les quatre nouveaux tests passent et l’exec d’avant (`TestGRPCExecEcho`) passe encore : le chemin court n’a pas bougé. [La commande et ses 6 contrôles](roadmap/08-fond.md#82-lancer-un-processus-de-fond-qui-garde-son-code).

### 8.3 Tuer le groupe entier, sans survivant

*1 h 45 ; après 8.2*

`SignalProcess` envoie TERM, KILL, INT ou HUP au groupe du processus, et `timeout_s` tue le groupe à l’échéance. Après un kill, plus aucun membre du groupe ne vit.

**Preuve** : Les six tests passent : le groupe entier meurt, `only_leader` épargne les enfants, le groupe d’un chef déjà fini reste atteignable, le délai tue le groupe, un groupe dont le dernier membre meurt passe `exited` seul, et la minuterie ne tire plus après la fin. [La commande et ses 7 contrôles](roadmap/08-fond.md#83-tuer-le-groupe-entier-sans-survivant).

### 8.4 Journal borné, relu par curseur

*1 h 45 ; après 8.3*

`ReadLog` rend la suite du journal à partir d’un curseur, attend jusqu’à `wait_ms` quand il n’y a rien, et dit quand le journal est plein. Relire depuis un ancien curseur redonne les mêmes octets.

**Preuve** : Les quatre tests passent : la reprise par curseur donne chaque octet une fois, la lecture attend la donnée sans boucle, le plafond est annoncé, et un gros fichier hors du journal n’est pas plafonné. [La commande et ses 7 contrôles](roadmap/08-fond.md#84-journal-borné-relu-par-curseur).

### 8.5 Retrouver les processus après un redémarrage de l’agent

*1 h 45 ; en option ; après 8.4*

Quand l’agent redémarre, il relit ses fichiers d’état : un processus encore vivant reste `running` et lisible, un processus mort pendant l’absence passe `lost` avec un code inconnu. Utile dès que l’agent peut redémarrer en cours de travail (l’init le relance une seconde après sa mort) : sans cette tâche, ses processus vivent encore mais il ne les connaît plus.

**Preuve** : Les trois tests passent : le processus est retrouvé, un pid réutilisé est refusé, une mort pendant l’absence se dit `lost` et pas avec un faux code. [La commande et ses 5 contrôles](roadmap/08-fond.md#85-retrouver-les-processus-après-un-redémarrage-de-lagent).

### 8.6 Écrire dans l’entrée d’un processus de fond

*1 h 30 ; en option ; après 8.4*

Avec `open_stdin`, un processus de fond reçoit dans l’agent ce que `WriteStdin` lui envoie, et voit la fin de fichier quand l’entrée est fermée. Sans `open_stdin`, son entrée est `/dev/null`. Utile quand une commande pose une question (un installeur) ou qu’un REPL doit être piloté, avec l’option 8.9 pour y arriver par l’API ; l’entrée ne survit pas à un redémarrage de l’agent.

**Preuve** : Les trois tests passent : l’entrée écrite arrive, la fin d’entrée termine `cat`, sans `open_stdin` rien ne bloque, un processus fini refuse l’écriture. [La commande et ses 5 contrôles](roadmap/08-fond.md#86-écrire-dans-lentrée-dun-processus-de-fond).

### 8.7 Faire passer les processus par le worker

*2 h ; après 8.4*

Le worker expose `StartProcess`, `ListProcesses`, `SignalProcess` et `ReadProcessLog` en gRPC, les relaie à l’agent sans les interpréter, et refuse un agent trop ancien avec un message d’action.

**Preuve** : Les quatre tests passent dans deux paquets et le banc de divergence compile avec les nouveaux verbes. [La commande et ses 6 contrôles](roadmap/08-fond.md#87-faire-passer-les-processus-par-le-worker).

### 8.8 Ouvrir les routes HTTP des processus

*1 h 45 ; après 8.7*

L’API lance, liste, signale et lit un processus : `POST` et `GET /api/sandboxes/{id}/processes`, `GET .../{pid}/logs?cursor=N`, `POST .../{pid}/signal`. Une lecture par curseur rend la suite, sans doublon, même après une coupure du client.

**Preuve** : Agent de la VM à jour. Création : 201. Première lecture : `un`, `next` 3. Suite : `deux`, `next` 8, état `exited`, code 0 ; relire depuis 0 redonne tout et la liste montre l’étiquette. `sleep 300` tué par `KILL` est `exited`. Id inconnu : 404 ; id chemin : 400 ; id vivant : 409. L’ancien exec répond. [La commande et ses 7 contrôles](roadmap/08-fond.md#88-ouvrir-les-routes-http-des-processus).

### 8.9 Relayer l’entrée par le worker et l’API

*1 h 30 ; en option ; après 8.6, 8.8*

`POST .../stdin` (corps `{"data":"...","close":true}`, réponse `204`) écrit dans l’entrée d’un processus lancé avec `open_stdin`, et `POST .../processes` accepte `open_stdin`. Utile quand un client HTTP ou un outil MCP doit répondre à une question posée par une commande.

**Preuve** : Les trois tests passent : l’entrée écrite atteint le faux worker, `close` aussi, un agent sans `process.stdin` est refusé, l’id de sandbox est contrôlé ; le banc de divergence compile avec le nouvel appel. [La commande et ses 6 contrôles](roadmap/08-fond.md#89-relayer-lentrée-par-le-worker-et-lapi).

### 8.10 Relayer le flux de l’agent jusqu’au worker

*1 h 30 ; en option ; après 8.7*

L’agent expose `FollowLog` (flux du serveur) et le worker le relaie par `FollowProcessLog`, sans le plafond de 4 minutes. Le serveur gRPC du worker chronomètre aussi les appels en flux. Utile quand un client veut chaque octet dès qu’il est écrit, sans relancer une lecture longue ; 8.11 en dépend.

**Preuve** : Les cinq tests passent dans trois paquets (dont le refus d’un appel en flux sans jeton) et le banc de divergence compile avec le nouvel appel. [La commande et ses 6 contrôles](roadmap/08-fond.md#810-relayer-le-flux-de-lagent-jusquau-worker).

### 8.11 Servir le flux en SSE avec reprise

*1 h 30 ; en option ; après 8.8, 8.10*

`GET .../logs?cursor=N&follow=1` rend un flux SSE : un événement par morceau (`id:` est le curseur suivant), un commentaire de signe de vie toutes les 15 secondes, un événement `exit` à la fin. Se reconnecter avec le dernier `id` redonne la suite exacte, même après 4 minutes. Utile pour une console web, ou pour suivre sans scruter un processus qui dure plusieurs minutes.

**Preuve** : Le test de reprise passe. Premier flux : des morceaux avant la coupure, reprise au milieu du journal (octet 1 à 41 sur 42). 6 lignes reçues, 6 distinctes, aucune rejouée. L’événement `exit` termine le second flux. La commande de 260 secondes finit avec `fini` et au moins 8 signes de vie, sans coupure à 4 minutes. [La commande et ses 5 contrôles](roadmap/08-fond.md#811-servir-le-flux-en-sse-avec-reprise).

### 8.12 Lancer en utilisateur normal, avec des bornes

*1 h 45 ; après 8.8*

Un processus de fond tourne par défaut sous l’utilisateur `user` (uid 1001, `HOME=/home/user`) et `"user":"root"` reste possible. L’agent refuse le 33e processus vivant et ne garde que les 64 derniers terminés.

**Preuve** : Les quatre tests locaux passent, ainsi que tous les tests des paquets agent et runtime ; sur la VM, le défaut est l’uid 1001, `root` donne 0, l’utilisateur écrit dans son dossier et pas dans `/etc`, il ne peut pas écrire dans un dossier créé par `exec` (root) avant un `chown`, et le peut après, un utilisateur inconnu donne 400. [La commande et ses 9 contrôles](roadmap/08-fond.md#812-lancer-en-utilisateur-normal-avec-des-bornes).

### 8.13 Ajouter les outils MCP de processus

*1 h 30 ; après 8.8*

Le serveur MCP ajoute `start_process`, `read_process_output` et `kill_process` : un agent lance un serveur de dev en fond, relit sa sortie par curseur et le tue. Chaque appel rend la main en moins de 55 secondes, avec au plus 30 000 caractères de sortie.

**Preuve** : `TestProcessTools` passe (démarrer, lire par curseur, tuer) et `TestTools` passe avec huit outils. [La commande et ses 4 contrôles](roadmap/08-fond.md#813-ajouter-les-outils-mcp-de-processus).

### 8.14 Un client en ligne de commande et la démo

*1 h 45 ; démo de l’étape ; après 8.8, 8.12*

`fire2 exec`, `fire2 logs` et `fire2 kill` pilotent les processus de fond. Deux boucles `sh` écrivent en fond sous un `sh` chef, leur sortie se relit par curseur après avoir coupé le client, tuer le chef seul les laisse écrire et tuer le groupe n’en laisse aucune.

**Preuve** : Boucles lancées. Journal lu en deux fois, coupure au milieu : `a1`, `a2`, `a3`... sans trou ni doublon, avec de nouvelles lignes ensuite. Après `--leader-only`, les deux boucles vivent et le journal grandit. Après le kill du groupe : zéro processus repère, journal figé, état `exited`. Après l’attente du nettoyage, aucun résidu sur l’hôte. [La commande et ses 6 contrôles](roadmap/08-fond.md#814-un-client-en-ligne-de-commande-et-la-démo).

## Étape 9. Une image de dev et des tailles

Le champ `image` est lu par l’API puis jeté : `worker/sandbox.go:27` ne le passe pas au gestionnaire, et le pool ne garde qu’un volume de base. Une sandbox refuse aussi tout ce qui dépasse 1 vCPU (cœur de processeur virtuel) et 256 Mio (`monitoring.go:69`), et l’image n’a ni git ni node d’après la recherche (non vérifié sur l’image réellement déployée). Avec le réseau de l’étape 7, c’est ce qui sépare « la VM répond » de « on y clone et teste un vrai dépôt ». Le placement selon la taille (9.12) et le refus `422` (9.13) sont en option : ils servent quand les workers du parc n’ont pas la même taille.

**À la fin** : fire2 démarre une sandbox de 2 vCPU et 1 Gio sur une image de dev nommée, et son worker refuse vite une sandbox trop grosse pour lui.

**La démo** : Une sandbox de 2 vCPU et 1 Gio, sur l’image dev et avec Internet, clone Express v5.3.0, installe ses dépendances et passe `npm test` ; la VM voit 2 cœurs et 1 Gio, le cgroup ne tue rien, et l’hôte ne garde aucun reste.

**Si tu t’arrêtes ici** : Après 9.8, des sandboxes démarrent sur une image outillée choisie par son nom, encore limitées à 1 vCPU et 256 Mio ; après 9.11, le worker compte ses tailles en cœurs et en mémoire et refuse vite ce qui ne tient pas.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/09-image.md](roadmap/09-image.md).

### 9.1 Lister les outils qui manquent dans l’image

*1 h ; après 7.9*

`rootfs/check-image.sh IMAGE [LISTE]` lit une image ext4 sans la monter, dit pour chaque outil de `rootfs/images/dev/tools.txt` s’il est présent, et sort en erreur s’il en manque un.

**Preuve** : La première partie liste les 12 outils, présents ou absents, puis `manquants=N`. La seconde montre l’agent présent, l’outil inventé absent, `manquants=1` et le code de sortie non nul. [La commande et ses 5 contrôles](roadmap/09-image.md#91-lister-les-outils-qui-manquent-dans-limage).

### 9.2 Écrire la recette de l’image dev et la construire

*1 h 30 ; après 9.1*

`rootfs/build-image.sh dev` construit une image de base de 8 Gio, `dist/images/dev.base.ext4`, depuis une recette du dépôt : Ubuntu 24.04 avec git, python3, node, build-essential, ripgrep, jq et gh, et `check-image.sh` n’y trouve aucun outil manquant. Il faut Docker, `sudo` (ou `fakeroot`) et 10 Gio libres sur la machine de build.

**Preuve** : Aucun outil ne manque, `/etc/hosts` nomme `localhost`, et le fichier occupe bien moins que ses 8 Gio annoncés. [La commande et ses 3 contrôles](roadmap/09-image.md#92-écrire-la-recette-de-limage-dev-et-la-construire).

### 9.3 Poser l’agent, le sha256 et la cible make image

*1 h 15 ; après 9.2*

`make image NAME=dev` construit `dist/images/dev.ext4` : la base de 9.2 avec l’agent de fire2, sans clé SSH d’hôte, un sha256 et un manifeste à côté.

**Preuve** : Le sha256 est confirmé, le système de fichiers est propre, la clé d’hôte SSH est absente, `/etc/hosts` nomme `localhost`, l’agent de `dist/agent` est dans l’image et aucun outil de la liste ne manque. Le fichier occupe bien moins que ses 8 Gio annoncés. [La commande et ses 6 contrôles](roadmap/09-image.md#93-poser-lagent-le-sha256-et-la-cible-make-image).

### 9.4 Démarrer une sandbox sur l’image dev

*1 h 30 ; après 9.3*

Le worker d’essai importe `dev.ext4` comme volume de base : une sandbox y trouve ses outils, voit un disque de plus de 7 Gio, et le pool ne consomme que ce que l’image contient vraiment.

**Preuve** : Les 11 outils répondent dans la VM, `df` voit au moins 7 Gio, `fallocate` accepte ce qui tient et refuse ce qui dépasse, le pool a consommé bien moins que 8 Gio, et un second import répond `unchanged`. [La commande et ses 5 contrôles](roadmap/09-image.md#94-démarrer-une-sandbox-sur-limage-dev).

### 9.5 Nommer les images dans le pool (Go)

*1 h 15 ; après 9.4*

Le pool lit un volume de base par image nommée (`base-NOM.env`), `thin.Pool.CreateVolume(sandboxID, image)` snapshote la bonne base, et une image inconnue rend `ErrUnknownImage`.

**Preuve** : Trois tests réussis, le paquet `thin` passe, et le paquet `sandboxmgr` compile avec ses tests e2e. [La commande et ses 4 contrôles](roadmap/09-image.md#95-nommer-les-images-dans-le-pool-go).

### 9.6 Importer chaque image sous son nom

*1 h 30 ; après 9.5*

`fire2-thinpool-import-base NOM FICHIER` importe une image dans `base-NOM.env` avec son propre ID de base, Ansible importe la liste `firecracker_images`, et le worker d’essai garde `minimal` et `dev`.

**Preuve** : Les deux imports répondent `unchanged` : le rôle les a déjà faits au pas précédent, et la preuve vérifie qu’un second import ne change rien. Le pool garde ensuite deux fichiers `base-*.env` avec deux IDs de base différents. [La commande et ses 4 contrôles](roadmap/09-image.md#96-importer-chaque-image-sous-son-nom).

### 9.7 Valider le nom de l’image dans l’API

*1 h 15 ; après 9.6*

`POST /api/sandboxes` met `dev` quand `image` est vide, refuse un nom inconnu en `400` avant tout travail, et la base ne garde plus de nom Docker.

**Preuve** : Le test `TestResolveImage` et les tests d’intégration passent, la base enregistre `dev`, `minimal`, puis `dev` pour le défaut, et le nom inconnu rend un `400` qui liste les noms connus. [La commande et ses 5 contrôles](roadmap/09-image.md#97-valider-le-nom-de-limage-dans-lapi).

### 9.8 Faire démarrer la VM sur l’image demandée

*1 h 15 ; après 9.7*

Le worker démarre la VM sur l’image demandée : `minimal` donne l’image minimale, `dev` ou sans champ l’image dev, et une image absente du pool est refusée en `InvalidArgument`.

**Preuve** : Les trois tests réussissent, puis l’image dev et le défaut répondent `dev` depuis la VM, l’image minimale répond `absent`. [La commande et ses 4 contrôles](roadmap/09-image.md#98-faire-démarrer-la-vm-sur-limage-demandée).

### 9.9 Démarrer des invités de 2 vCPU et 2 Gio

*1 h 45*

Un test `jailer_e2e` démarre des VM de 1x256, 2x1024 et 2x2048 (vCPU x Mio), vérifie que le noyau invité voit les bons cœurs et la bonne mémoire, et mesure de combien le cgroup dépasse la mémoire de l’invité sous charge.

**Preuve** : Pour chaque taille une ligne `invite` (le noyau voit les cœurs et presque toute la mémoire) et une ligne `marge` sans `oom_kill`, puis la réussite du test. [La commande et ses 4 contrôles](roadmap/09-image.md#99-démarrer-des-invités-de-2-vcpu-et-2-gio).

### 9.10 Écrire le paquet capacity, lever la borne

*1 h 15 ; après 9.9*

Un paquet `internal/packages/capacity` donne l’empreinte d’une sandbox et dit s’il tient dans un budget, et la borne de 1 vCPU et 256 Mio est remplacée par une borne haute prise sur les mesures de 9.9.

**Preuve** : Cinq tests réussissent dans les trois paquets, sans échec ni test sauté. [La commande et ses 3 contrôles](roadmap/09-image.md#910-écrire-le-paquet-capacity-lever-la-borne).

### 9.11 Compter le budget dans le Manager

*1 h 45 ; après 9.10*

Le `Manager` du worker connaît son budget en cœurs et en mémoire, refuse en `ErrAtCapacity` une sandbox qui ne tient pas, et garde la taille des VM adoptées après un redémarrage. Un refus `ResourceExhausted` du worker finit la création tout de suite par un `503` avec `Retry-After`, sans les cinq reprises.

**Preuve** : Les deux tests de budget réussissent, les deux paquets compilent (celui du worker n’a aucun test à lancer ici, ses doublures doivent seulement compiler), et le refus du worker arrive en `503`. [La commande et ses 5 contrôles](roadmap/09-image.md#911-compter-le-budget-dans-le-manager).

### 9.12 Placer une sandbox selon sa taille

*1 h 45 ; en option ; après 9.11*

`AssignWorker` additionne les empreintes des sandboxes déjà sur le worker et refuse celui où la demande ne tient pas (option : utile quand le parc a des workers de tailles différentes) ; le planificateur retombe alors sur un autre worker, et une sandbox de 2 Gio finit sur le gros worker, jamais sur le petit.

**Preuve** : Les deux scénarios réussissent et leurs lignes de journal disent où chaque sandbox a atterri. [La commande et ses 5 contrôles](roadmap/09-image.md#912-placer-une-sandbox-selon-sa-taille).

### 9.13 Refuser clairement ce qu’aucun worker ne tient

*1 h 30 ; en option ; après 9.12*

Une demande qui ne tiendra sur aucun worker, même vide, reçoit un `422` qui dit ce que le plus grand worker offre (option : utile quand des clients demandent des tailles que le parc ne tient pas et réessaient pour rien) ; un worker assez grand mais plein reste un `503` avec `Retry-After`.

**Preuve** : Les trois tests réussissent, et le journal du test de refus montre le message avec la taille demandée et celle que le plus grand worker offre. [La commande et ses 4 contrôles](roadmap/09-image.md#913-refuser-clairement-ce-quaucun-worker-ne-tient).

### 9.14 Démo : cloner et tester Express en 2 vCPU

*1 h 15 ; démo de l’étape ; après 9.8, 9.11*

Dans une sandbox neuve de 2 vCPU et 1 Gio sur l’image dev, `git clone` d’Express v5.3.0, `npm install` et `npm test` passent, aucun processus n’est tué par le cgroup, et après `f2 clean` rien ne reste sur l’hôte.

**Preuve** : La VM voit 2 cœurs et 1 Gio, le clone vaut le commit attendu, `npm install` et `npm test` sortent à 0 avec plusieurs centaines de tests passés, `oom_kill` reste à 0, et l’hôte ne garde aucun reste (`residu=0`). [La commande et ses 5 contrôles](roadmap/09-image.md#914-démo--cloner-et-tester-express-en-2-vcpu).

## Étape 10. Des fichiers, et aucun secret dans la VM

Un agent de dev ne peut pas travailler sur un dépôt avec ce que fire2 offre : l’exec rend du texte (U+FFFD pour les octets qui ne sont pas de l’UTF-8), l’hôte ne peut rien lui envoyer sur stdin, et donner un jeton passe par le champ `env`, donc par le client, et pour un agent MCP (Model Context Protocol, le protocole par lequel un agent appelle des outils) par le contexte du modèle. Cette étape vient avant le premier snapshot gardé : un snapshot copie toute la mémoire, donc un secret qui entre dans la VM y reste.

**À la fin** : fire2 laisse un agent lire, écrire et lister des fichiers, passer un secret à une seule commande et pousser une branche par MCP et rendre l’adresse qui ouvre la pull request, avec un jeton de poussée qui reste sur l’hôte.

**La démo** : L’agent clone Express v5.3.0, installe, lance les tests, démarre le serveur d’exemple et l’appelle, modifie le `Readme.md` et pousse une branche sur un fork d’essai, en n’appelant que des outils MCP. On montre la sortie des tests, le `Hello World` du serveur, la branche sur la page du fork, l’adresse qui ouvre la pull request, et la ligne `balayage=propre` : le canari est introuvable dans la VM.

**Si tu t’arrêtes ici** : Un agent de dev fait un travail complet sur un dépôt par MCP, et un balayage dit si un secret traîne dans les fichiers et les processus de la VM : c’est le point d’arrêt avant les snapshots, avec la liste de ce que le balayage ne voit pas.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/10-fichiers.md](roadmap/10-fichiers.md).

### 10.1 Lire un fichier en morceaux de 32 Kio

*1 h ; après 8.14, 9.14*

L’agent de la VM lit un fichier et le rend sur un flux gRPC en morceaux d’au plus 32 Kio, sans le charger en entier, y compris un fichier de `/proc` dont la taille déclarée est 0.

**Preuve** : Les trois tests passent, et le test de découpage a vu 4 messages dont le dernier fait 1 696 octets. [La commande et ses 4 contrôles](roadmap/10-fichiers.md#101-lire-un-fichier-en-morceaux-de-32-kio).

### 10.2 Écrire un fichier sans jamais le laisser à moitié

*1 h 45 ; après 10.1*

L’agent reçoit un fichier en morceaux et ne le pose sous son nom qu’une fois complet et vérifié. Un flux coupé laisse l’ancien fichier intact et aucun fichier temporaire, et un fichier au-dessus du plafond est refusé.

**Preuve** : Les six tests passent. Pendant l’envoi la cible garde son ancien contenu, après une coupure ou un dépassement il ne reste aucun fichier temporaire, et un mode absent garde le mode du fichier existant. [La commande et ses 6 contrôles](roadmap/10-fichiers.md#102-écrire-un-fichier-sans-jamais-le-laisser-à-moitié).

### 10.3 Faire passer la lecture jusqu’au worker

*2 h ; après 10.1*

Le worker sait lire un fichier de la VM en flux : `runtime.Client.ReadFile`, `Manager.ReadFile` et un handler gRPC `ReadFile` répondent, sans que le worker ni l’orchestrateur ne gardent le fichier en mémoire. Les doublures de test compilent et `fileError` laisse passer les codes de fichiers.

**Preuve** : Les deux tests passent et `go vet` compile tout le dépôt, tests et doublures compris. [La commande et ses 3 contrôles](roadmap/10-fichiers.md#103-faire-passer-la-lecture-jusquau-worker).

### 10.4 Lire un fichier par l’API (GET)

*1 h 30 ; après 10.3*

`GET /api/sandboxes/{id}/files?path=…` rend un fichier de la VM en flux, sans que l’orchestrateur ni le worker ne le gardent en mémoire. Un fichier absent donne 404 avant le premier octet, un fichier vide un 200 vide.

**Preuve** : Le fichier relu a le même sha256 que l’original, un fichier vide donne 200, un fichier absent 404, un chemin relatif 400, et les trois tests passent. [La commande et ses 4 contrôles](roadmap/10-fichiers.md#104-lire-un-fichier-par-lapi-get).

### 10.5 Écrire un fichier par l’API (PUT)

*1 h 30 ; après 10.2, 10.4*

`PUT /api/sandboxes/{id}/files?path=…` écrit un fichier dans la VM en flux, sans que l’orchestrateur ni le worker ne le gardent en mémoire. Un corps au-dessus du plafond est refusé en 413 avant d’atteindre le worker.

**Preuve** : Le fichier écrit dans la VM a le même sha256 que l’original, y compris relu par un processus de fond (l’utilisateur 1001, pas root), le fichier vide donne 200, le chemin relatif 400, et les morceaux reçus par le faux worker ne dépassent pas 32 768 octets. [La commande et ses 6 contrôles](roadmap/10-fichiers.md#105-écrire-un-fichier-par-lapi-put).

### 10.6 Lister un dossier par l’API

*1 h 15 ; après 10.4*

`GET …/files/list?path=` rend les entrées d’un dossier en JSON (nom, type, taille), plafonnées à 1000 avec `truncated` à vrai si elles sont plus nombreuses. Un dossier de 100 000 fichiers ne remplit pas la mémoire de l’agent.

**Preuve** : La liste rend a,b,c, un dossier absent donne 404, et une liste de 1200 entrées est coupée à 1000 avec `truncated` à vrai. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#106-lister-un-dossier-par-lapi).

### 10.7 Supprimer un fichier ou un dossier par l’API

*1 h 15 ; en option ; après 10.6*

`DELETE …/files?path=` supprime un fichier ou, avec `recursive=true`, un dossier. Il refuse la racine et un dossier plein sans `recursive`. (En option : `exec` avec `rm` suffit pour un agent ; fais cette tâche quand tu veux une suppression qui refuse `/` d’office.)

**Preuve** : Le fichier `b` disparaît de la liste, la racine et le dossier plein sont refusés, la suppression récursive passe en 204 puis le dossier est absent en 404, et les trois tests passent. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#107-supprimer-un-fichier-ou-un-dossier-par-lapi).

### 10.8 Extraire et empaqueter un dossier dans l’agent

*1 h 45 ; en option ; après 10.2*

L’agent extrait un flux tar dans un dossier, tout ou rien, et rend un dossier en flux tar. Une entrée qui sort de la destination est refusée, et rien n’est créé hors du dossier visé. (En option : utile pour un dépôt qui ne se clone pas, un projet de centaines de fichiers à envoyer d’un coup.)

**Preuve** : Les quatre tests passent : les six entrées piégées sont refusées, l’arbre fait l’aller-retour à l’identique et le plafond d’octets coupe l’extraction. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#108-extraire-et-empaqueter-un-dossier-dans-lagent).

### 10.9 Faire passer l’archive jusqu’à l’API

*1 h 30 ; en option ; après 10.5, 10.8*

`PUT …/archive?path=DIR` extrait une archive tar dans un dossier de la VM et `GET …/archive?path=DIR` rend le dossier en tar. Une archive dont une entrée sort de la destination est refusée en 400, et une destination non vide en 409. (En option, comme 10.8 dont elle dépend : utile quand `git clone` n’est pas possible.)

**Preuve** : Le dossier envoyé revient identique, le renvoyer sur la même destination donne 409, l’archive piégée donne 400 et rien n’existe hors de la destination, et les deux tests passent. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#109-faire-passer-larchive-jusquà-lapi).

### 10.10 Donner les fichiers à l’agent par MCP

*1 h 30 ; après 10.5, 10.6, 8.13*

Le serveur MCP offre `read_file`, `write_file` et `list_files`. Un fichier qui n’est pas de l’UTF-8 revient en base64, un fichier trop gros revient coupé avec `truncated`, un `write_file` de plus de 1 Mio est refusé, et la reconnexion automatique sur 401 marche aussi pour les fichiers.

**Preuve** : Les six tests passent : au moins 11 outils sont déclarés, un fichier binaire revient en base64, une lecture coupée le dit, une écriture de plus de 1 Mio est refusée et un 401 est rejoué après reconnexion. [La commande et ses 7 contrôles](roadmap/10-fichiers.md#1010-donner-les-fichiers-à-lagent-par-mcp).

### 10.11 Un secret qui n’entre que dans l’enfant

*1 h 30 ; après 10.4*

L’agent accepte un champ `secrets` dans `ExecStart` et le met dans l’environnement de la seule commande lancée. L’environnement de l’agent et la commande suivante ne le contiennent pas.

**Preuve** : Les deux tests passent : la commande a vu la variable, l’agent et la commande suivante ne l’ont pas, et le secret arrive aussi par le flux gRPC `Exec`. [La commande et ses 4 contrôles](roadmap/10-fichiers.md#1011-un-secret-qui-nentre-que-dans-lenfant).

### 10.12 Un coffre, des noms et un masque

*1 h 30 ; après 10.11*

Un client écrit `"secrets":["CANARY"]` dans un exec. L’orchestrateur met la valeur dans l’environnement de cette seule commande et la masque dans la sortie. Le client ne connaît que le nom, et un secret réservé à l’hôte ne peut pas être demandé.

**Preuve** : La sortie montre `***` à la place de la valeur, `longueur_ok` (la commande avait bien la valeur), `code=1` pour la commande sans secret, un 400 pour un nom inconnu, aucun processus qui garde la valeur, et les deux tests passent. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#1012-un-coffre-des-noms-et-un-masque).

### 10.13 Pousser un patch vers un dépôt nu depuis l’hôte

*1 h 45 ; après 10.4*

Une fonction de l’orchestrateur prend un patch, une URL, une branche de base et une branche de travail, et pousse le patch depuis un clone neuf fait par l’hôte. Elle refuse une URL hors liste, une branche hors préfixe ou égale à la base, et un patch qui touche `.git/` ou `.github/workflows/`. Elle ne laisse aucun dossier temporaire.

**Preuve** : Les cinq tests passent : la branche arrive dans le dépôt nu, les six cas interdits sont refusés et l’hôte ne laisse aucun dossier temporaire. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#1013-pousser-un-patch-vers-un-dépôt-nu-depuis-lhôte).

### 10.14 Brancher la poussée sur l’API et le jeton

*1 h 45 ; après 10.3, 10.10, 10.12, 10.13, 10.4*

`POST …/git/push` lit le patch dans la VM, le pousse avec le jeton de l’hôte par la fonction de 10.13 et rend `{"branch","commit","pr_url"}`. `pr_url` ouvre la pull request : `https://github.com/PROPRIÉTAIRE/DÉPÔT/compare/BRANCHE?expand=1` sur GitHub, vide ailleurs. L’hôte n’ouvre rien. Le jeton n’arrive à `git` que par `GIT_ASKPASS` : jamais dans la VM, un argument ou `.git/config`, et aucun exec ne peut le demander.

**Preuve** : La branche existe dans le dépôt nu avec le commit de la VM, et `pr_url` est vide (dépôt hors GitHub). Une destination hors liste donne 403, la branche `main` 400, un exec qui demande le jeton 400. Le jeton est absent des fichiers et des environnements de la VM, et l’hôte ne laisse aucun dossier temporaire. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#1014-brancher-la-poussée-sur-lapi-et-le-jeton).

### 10.15 Chercher un canari dans toute la VM

*1 h 30 ; après 10.12*

Un script `test/secrets/sweep.sh` cherche un canari et les formes de jetons connues dans l’environnement et la ligne de commande de tous les processus, et dans les fichiers de tous les systèmes de fichiers montés en écriture, tmpfs compris. Il voit un canari planté, dit `propre` après nettoyage, et dit `INCOMPLET` s’il n’a pas fini à temps.

**Preuve** : Avant le nettoyage le balayage dit TROUVE avec au moins un processus et deux fichiers ; après, il dit propre ; la dernière ligne donne un nombre, la trace que laisse le volume brut. [La commande et ses 5 contrôles](roadmap/10-fichiers.md#1015-chercher-un-canari-dans-toute-la-vm).

### 10.16 Un agent de dev travaille de bout en bout

*1 h 45 ; démo de l’étape ; après 10.10, 10.14, 10.15*

Un test `recette` pilote fire2 uniquement par les outils MCP : il clone un fork d’Express v5.3.0, installe, lance les tests, démarre un serveur et l’appelle, modifie un fichier, pousse une branche, puis balaie la VM sans y trouver le canari.

**Preuve** : Neuf étapes `ok` dont le push (avec le nom de la branche et l’adresse de la pull request) et le balayage propre, le test passe, la branche est visible sur le fork, et rien ne reste sur la machine du worker (`residu=0`). [La commande et ses 6 contrôles](roadmap/10-fichiers.md#1016-un-agent-de-dev-travaille-de-bout-en-bout).

## Étape 11. Installable par un inconnu

Aujourd’hui un inconnu ne peut pas installer fire2. Le noyau et le rootfs n’ont ni recette ni adresse dans le dépôt, `docker-compose.yml` lance `postgres:${POSTGRESQL_VERSION}` sans que rien ne définisse la variable (ligne 8), et il n’existe ni release ni numéro de version : on compile chez l’opérateur et Ansible copie `dist/`. Les deux rôles Ansible posent `/opt/fire2` avec deux propriétaires, donc une seule machine ne marche pas. C’est le moment : l’image, l’agent et le réseau ont leur forme, et la partie la plus dure, les snapshots, vient après.

**À la fin** : fire2 s’installe sur une machine vierge avec KVM (la virtualisation du noyau Linux) en deux commandes, refuse tout fichier dont le sha256 ne correspond pas et fait répondre une sandbox.

**La démo** : Sur une machine vierge avec KVM où Docker est posé : `curl -fsSLO …/install.sh`, puis `sudo sh install.sh`, et une sandbox répond `hi`. Le README donne la somme de `install.sh` à comparer avant de le lancer, et une archive dont un octet a changé est refusée avant toute écriture.

**Si tu t’arrêtes ici** : Une release `v0.1.0` que n’importe qui peut installer et essayer (tâches 11.10 et 11.13), avec un README qui donne la somme de `install.sh` et un `SECURITY.md`. Sans `fire2 uninstall` (11.11), on enlève fire2 à la main d’après le manifeste ; le passage complet avec désinstallation (11.12) est en option.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/11-install.md](roadmap/11-install.md).

### 11.1 Une version dans chaque binaire

*1 h 30 ; après 10.16*

`fire2 version`, `api -version` et `worker -version` affichent la même version, le même commit et le même numéro de protocole. Version et commit viennent de la compilation (`-ldflags`), le protocole d’une constante du paquet `internal/version`. Sans valeur donnée, ils disent `dev` et `unknown`.

**Preuve** : Le test passe, les trois binaires impriment la même version et le même commit après leur nom, `versions_identiques=oui`, et le binaire compilé sans `-ldflags` dit `dev`. [La commande et ses 5 contrôles](roadmap/11-install.md#111-une-version-dans-chaque-binaire).

### 11.2 La CI construit une release vérifiable

*1 h 45 ; après 11.1*

Un tag `v*` fait construire par la CI une archive `fire2-<version>-linux-amd64.tar.gz` et un fichier `SHA256SUMS`, publiés dans une release GitHub. La même cible `make release-dist` tourne chez toi, et deux constructions du même commit donnent la même somme.

**Preuve** : Les deux archives ont la même somme, `sha256sum -c` dit `OK`, l’archive contient les cinq binaires et les migrations, et la copie modifiée d’un octet est refusée. [La commande et ses 6 contrôles](roadmap/11-install.md#112-la-ci-construit-une-release-vérifiable).

### 11.3 Épingler le noyau et appeler la recette de l’image

*1 h 15 ; après 11.2*

`images/pins.env` épingle le noyau (dossier daté du bucket S3 public de la CI de Firecracker, avec sa somme sha256) et `images/build.sh OUT` vérifie cette somme avant tout usage, puis appelle `rootfs/build-image.sh dev` (étape 9) : `OUT` reçoit `vmlinux`, `dev.ext4` et `SHA256SUMS`. Une somme fausse est refusée sans rien écrire. Aucun noyau ni rootfs n’est joint aux releases.

**Preuve** : La construction se termine, `SHA256SUMS` valide les fichiers de `OUT`, le rootfs passe `e2fsck`, l’agent est dans l’image, et une recette dont la somme du noyau est fausse est refusée sans rien écrire. [La commande et ses 6 contrôles](roadmap/11-install.md#113-épingler-le-noyau-et-appeler-la-recette-de-limage).

### 11.4 `fire2 doctor` couvre toute une installation

*1 h 45 ; après 11.1*

`fire2 doctor` contrôle aussi l’architecture, les outils, le disque, les ports, Docker, la plage des veth et trois réglages de sécurité de l’hôte (SMT, KSM, swap), en plus des contrôles de l’étape 7 (dont `xsave`, `nft` et `ip`). Il lit une racine factice avec `--root` et rapporte tout d’un coup. `--pre-install` est le mode de l’installateur.

**Preuve** : Au moins quatre lignes `FAIL`, chacune suivie d’un `FIX:`, `docker` signalé absent, la plage des veth refusée, SMT, KSM et swap signalés en `WARN`, le code de sortie 1, et les quatre tests au vert. [La commande et ses 5 contrôles](roadmap/11-install.md#114-fire2-doctor-couvre-toute-une-installation).

### 11.5 Un script d’installation qui refuse un octet changé

*1 h 30 ; après 11.2*

`install.sh` télécharge l’archive d’une release, la compare à la somme gravée dans le script lui-même, et refuse avant d’écrire quoi que ce soit si un octet diffère. Aucun tag n’est poussé ici.

**Preuve** : L’archive intacte est vérifiée (`exit=0`), les deux archives altérées sont refusées avec un `FIX:` (`exit=1` deux fois), et rien n’est écrit dans la racine d’installation. [La commande et ses 5 contrôles](roadmap/11-install.md#115-un-script-dinstallation-qui-refuse-un-octet-changé).

### 11.6 `fire2 install` pose les fichiers du worker

*1 h 45 ; après 11.2, 11.4*

`fire2 install --role worker --orchestrator <adresse> --worker-token <jeton>` lance `doctor --pre-install`, puis pose les binaires, `worker.env`, l’unité du worker et un lien `/usr/local/bin/fire2`, et écrit un manifeste. Relancé, il ne change rien. Il ne démarre rien : Firecracker, le pool et les images viennent à la tâche 11.7.

**Preuve** : Sans `--ignore-doctor`, l’installation refuse et n’écrit rien. Le plan liste des actions, le premier passage en change beaucoup, le second n’en change aucune, `worker.env` est privé et porte le jeton, et le manifeste a plusieurs entrées. [La commande et ses 5 contrôles](roadmap/11-install.md#116-fire2-install-pose-les-fichiers-du-worker).

### 11.7 `fire2 install` pose Firecracker, le pool et les images

*1 h 45 ; après 11.3, 11.6*

`fire2 install --role worker` pose aussi Firecracker et le jailer épinglés, le pool dm-thin, le noyau et l’image `dev` de la recette, puis démarre le service du worker. Il refuse un binaire dont la somme ne correspond pas. Relancé, il ne change rien.

**Preuve** : Un jailer dont la somme est fausse est refusé sans rien poser, le premier passage change beaucoup, le second rien, le pool est lancé avant le worker, et les sommes de `pins.env` sont celles d’Ansible. [La commande et ses 7 contrôles](roadmap/11-install.md#117-fire2-install-pose-firecracker-le-pool-et-les-images).

### 11.8 Postgres et l’API par `docker compose`

*1 h 45 ; après 11.2*

`docker compose up -d --wait` démarre Postgres (joignable sur 127.0.0.1 seulement, mot de passe obligatoire) et l’API (graine de contrôle obligatoire, gRPC sur 127.0.0.1) ; les migrations sont appliquées avant l’API ; `/health` répond. Les deux rôles Ansible ne se disputent plus `/opt/fire2`.

**Preuve** : Compose refuse de démarrer sans mot de passe, Postgres est publié sur 127.0.0.1, au moins 14 migrations s’appliquent, `/health` répond 200 sur la seule boucle locale, et Ansible ne pose plus rien en `fire2`. [La commande et ses 7 contrôles](roadmap/11-install.md#118-postgres-et-lapi-par-docker-compose).

### 11.9 `fire2 install` sans option : Postgres, API et worker

*1 h 45 ; après 11.7, 11.8*

`fire2 install` sans option installe Postgres, l’API et le worker sur la même machine, avec des adresses de boucle locale, une graine de contrôle et un jeton de worker générés. L’ordre est Postgres, migrations, API, puis worker.

**Preuve** : `fire2.env` est privé avec une graine de 64 caractères hexadécimaux, les adresses sont en 127.0.0.1, le jeton du worker est celui que `cmd/workertoken` calcule, l’ordre est Postgres, migrations, API, worker, et un second passage garde les secrets. [La commande et ses 5 contrôles](roadmap/11-install.md#119-fire2-install-sans-option--postgres-api-et-worker).

### 11.10 Accès initial et premier tag sur une vraie machine

*2 h ; après 11.9, 11.5*

`fire2 install` crée l’accès initial sans passer par l’inscription ouverte, ne dit « terminé » que quand le worker est `active` dans `GET /api/workers`, et la release candidate `v0.1.0-rc.1` s’installe sur une machine vierge avec KVM : une sandbox répond. Ce que cette machine révèle est corrigé dans `doctor` ou `install`.

**Preuve** : Les deux services sont `active`, le doctor ne signale aucun `FAIL` hors `forward`, au moins un worker est `active` pour l’API et la sandbox répond `hi`. [La commande et ses 7 contrôles](roadmap/11-install.md#1110-accès-initial-et-premier-tag-sur-une-vraie-machine).

### 11.11 `fire2 uninstall` qui ne laisse rien

*1 h 45 ; en option ; après 11.10*

`fire2 uninstall` retire, dans l’ordre inverse, ce que le manifeste dit avoir été posé (services, VM, volumes, pool, fichiers, cgroup, images Docker), ne touche pas à ce qu’il n’a pas posé, garde la base Postgres et son mot de passe sans `--purge-db`, et relancé il ne fait rien. Il sert à remettre une machine d’essai à zéro ; sans lui, tu enlèves fire2 à la main.

**Preuve** : Après `uninstall`, il ne reste que le fichier d’un autre, le fichier modifié, `fire2.env` et le manifeste réduit ; un second passage sort avec 0 ; `--purge-db` retire ensuite le volume et `fire2.env`. Une machine sans manifeste est refusée, même avec `--force`. [La commande et ses 6 contrôles](roadmap/11-install.md#1111-fire2-uninstall-qui-ne-laisse-rien).

### 11.12 Premier passage complet sur une machine vierge

*2 h ; en option ; après 11.11*

Sur une machine vierge avec KVM, le parcours passe de bout en bout : archive modifiée refusée, installation depuis la release en deux commandes, une sandbox qui répond, désinstallation sans reste, d’après trois scripts de `test/install/` qui comptent ce qui reste. Elle devient utile quand tu veux savoir si l’installation et la désinstallation ne laissent rien, et avoir un temps d’installation mesuré.

**Preuve** : L’archive modifiée est refusée, l’installation se termine, la sandbox répond `hi`, aucune ressource de sandbox ne reste (`residu=0`), et après `uninstall --purge-db` aucun fichier ni périphérique de fire2 ne reste. [La commande et ses 5 contrôles](roadmap/11-install.md#1112-premier-passage-complet-sur-une-machine-vierge).

### 11.13 La release v0.1.0 et le README

*1 h 30 ; démo de l’étape ; après 11.10*

La release `v0.1.0` est publiée avec `install.sh`, l’archive et `SHA256SUMS`. Le README donne les deux commandes, les prérequis réels et la somme de `install.sh`, et `SECURITY.md` dit en un paragraphe comment signaler une faille.

**Preuve** : La release a exactement trois fichiers, le README contient la somme de `install.sh` publié et plus l’ancien « Running it », `SECURITY.md` tient en un paragraphe, une archive de la release modifiée d’un octet est refusée avant toute écriture, la release s’installe en deux commandes sur la machine vierge, une sandbox répond `hi`, rien ne reste. [La commande et ses 6 contrôles](roadmap/11-install.md#1113-la-release-v010-et-le-readme).

## Étape 12. Figer un disque

Aujourd’hui chaque sandbox repart de l’image de base : `CreateVolume` fait un instantané de la base et rien ne garde le disque d’une sandbox. Un agent qui installe ses dépendances (`npm ci`, de l’ordre de 45 s selon le plan, non mesuré ici) les réinstalle à chaque fois. Le pool de 20 Gio est démarré en `error_if_no_space` et personne ne lit son remplissage. Le disque seul est le palier avant la mémoire : il ne touche pas à l’API de snapshot de Firecracker.

**À la fin** : fire2 fige le disque d’une sandbox en marche, garde ce checkpoint sur son worker et lance de nouvelles sandboxes qui repartent de ce disque, avec un pool surveillé et un nettoyage sans reste.

**La démo** : Dans une sandbox avec réseau, `npm ci`, puis un checkpoint, puis la sandbox d’origine est supprimée. Une nouvelle sandbox créée depuis le checkpoint a déjà `node_modules`, le contrôle `e2fsck` du checkpoint est propre, et après suppression de tout, `residu=0`.

**Si tu t’arrêtes ici** : Après 12.5, un checkpoint de disque fiable existe au niveau du worker, prouvé sur une vraie VM, mais aucun agent ne peut encore s’en servir par l’API.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/12-disque.md](roadmap/12-disque.md).

### 12.1 Lire le pool dm-thin sur une sandbox

*1 h ; après 2.8, 10.16, 11.13*

Tu as vu, avec `dmsetup` seul, ce qu’une écriture coûte en blocs du pool, quand ils arrivent, et ce que rend une suppression. Rien n’est écrit dans fire2.

**Preuve** : 32 Mio écrits font monter le compteur d’environ 512 blocs de 64 Kio, un peu plus avec le journal, mais pas tout de suite après le `sync`. La suppression en rend à peu près autant. Non vérifié ici : les nombres exacts et le délai d’arrivée des blocs (le noyau de l’hôte le décide). [La commande et ses 3 contrôles](roadmap/12-disque.md#121-lire-le-pool-dm-thin-sur-une-sandbox).

### 12.2 Refuser un volume quand le pool est presque plein

*1 h 30 ; après 12.1*

Le worker lit l’occupation du pool et refuse de créer un volume quand il reste moins de blocs libres que le seuil bas, ou quand le pool n’est plus en mode lecture-écriture.

**Preuve** : Les quatre tests passent : le découpage d’une ligne fabriquée, le découpage de la vraie ligne de ton pool (avec son nombre de blocs lu), le refus sous le seuil ou hors du mode lecture-écriture, et le refus de `CreateVolume` lui-même. Non vérifié ici : la ligne exacte que ton noyau imprime, d’où le test sur la vraie. [La commande et ses 5 contrôles](roadmap/12-disque.md#122-refuser-un-volume-quand-le-pool-est-presque-plein).

### 12.3 Plages d’identifiants et purge du démarrage

*1 h 30 ; à coder seul ; après 12.1*

Les identifiants thin des sandboxes et ceux des checkpoints viennent de deux plages séparées, un checkpoint a un petit fichier de lien sur le worker, et la purge du démarrage ne vise que la plage des sandboxes.

**Preuve** : Les deux tests passent : les plages ne se chevauchent pas, et le filtre de purge laisse passer les sandboxes et épargne les bases et les checkpoints. Non vérifié ici : le comportement après un vrai redémarrage de la machine. [La commande et ses 4 contrôles](roadmap/12-disque.md#123-plages-didentifiants-et-purge-du-démarrage).

### 12.4 Figer un volume et le rouvrir

*2 h ; à coder seul ; après 12.3*

Le package `thin` fige le volume d’une sandbox sous un identifiant de checkpoint, rouvre ce checkpoint dans un nouveau volume de sandbox, et le supprime.

**Preuve** : Le test passe : le volume rouvert contient le motif écrit avant le gel, pas celui écrit après, et le checkpoint reste ouvrable quand l’origine est supprimée. Non vérifié ici : le comportement après un redémarrage de la machine. [La commande et ses 4 contrôles](roadmap/12-disque.md#124-figer-un-volume-et-le-rouvrir).

### 12.5 Figer le disque d’une sandbox en marche

*2 h ; à coder seul ; après 12.4, 12.2*

Le gestionnaire du worker prend le checkpoint du disque d’une sandbox qui tourne, sans la laisser gelée ni à moitié figée. Un test sur une vraie VM montre que le système de fichiers du checkpoint est propre et qu’un fichier écrit avant y est.

**Preuve** : Le test passe. Le système de fichiers du checkpoint est propre (`e2fsck -fn` rend 0), le fichier écrit avant le checkpoint y est, et la sandbox répond encore ensuite. Non vérifié ici : le résultat du cas « sandbox arrêtée », qui dépend de ton noyau. [La commande et ses 4 contrôles](roadmap/12-disque.md#125-figer-le-disque-dune-sandbox-en-marche).

### 12.6 Une table snapshots et sa lecture

*1 h 30*

Une table `snapshots` existe et un `GET /api/snapshots/{id}` relit une ligne : 200 pour son propriétaire, 404 pour un inconnu ou un étranger.

**Preuve** : Les deux tests passent, chacun dans son package. La migration passe sur une base neuve, la ligne se relit pour son propriétaire seulement. [La commande et ses 4 contrôles](roadmap/12-disque.md#126-une-table-snapshots-et-sa-lecture).

### 12.7 L’appel checkpoint de bout en bout

*1 h 45 ; après 12.5, 12.6*

Un appel `POST /api/sandboxes/{id}/checkpoints` fige le disque d’une sandbox en marche sur son worker, écrit la ligne `snapshots` et rend un `snapshot_id`. La sandbox répond encore ensuite.

**Preuve** : Le checkpoint rend un `snapshot_id`, la relecture montre la ligne à l’état `ready`, les deux appels sur des identifiants inconnus répondent 404, la sandbox d’origine répond encore, et le banc de divergence reste vert. Non vérifié ici : le code exact (200 ou 201) de ton choix. [La commande et ses 5 contrôles](roadmap/12-disque.md#127-lappel-checkpoint-de-bout-en-bout).

### 12.8 Créer une sandbox depuis un checkpoint

*2 h ; après 12.7*

`POST /api/sandboxes` accepte `"from":"<snapshot_id>"` : la sandbox est créée sur le worker qui détient le checkpoint, son disque est celui du checkpoint, et elle est indépendante de l’original.

**Preuve** : La nouvelle sandbox relit le fichier écrit dans l’original avant le checkpoint. Un fichier créé dans la copie existe dans la copie et n’existe pas dans l’original. Un checkpoint inconnu donne 404, `from` avec `image` donne 400. Les deux tests de l’orchestrateur passent. Non vérifié ici : le 400 est la recommandation de la tâche, pas une contrainte de l’API. [La commande et ses 5 contrôles](roadmap/12-disque.md#128-créer-une-sandbox-depuis-un-checkpoint).

### 12.9 Supprimer un checkpoint et balayer les restes

*2 h ; à coder seul ; après 12.8*

`DELETE /api/snapshots/{id}` supprime le checkpoint sur son worker. Une ligne `creating` ou `deleting` restée en route est balayée. Supprimer la sandbox d’origine ne casse aucun checkpoint.

**Preuve** : Les deux scénarios `TestS1_` et `TestS2_` passent : les lignes bloquées disparaissent avec leur checkpoint, sans qu’on touche à la base. Le handler `DELETE` répond 202 et appelle le worker. Non vérifié ici : le comportement sur un vrai pool, joué à la tâche suivante. [La commande et ses 4 contrôles](roadmap/12-disque.md#129-supprimer-un-checkpoint-et-balayer-les-restes).

### 12.10 Contrôler un checkpoint et jouer la démo

*1 h 15 ; démo de l’étape ; à coder seul ; après 12.9*

Un script du worker rouvre un checkpoint dans un volume jetable et dit s’il est propre. La démo de l’étape passe : checkpoint après `npm ci`, copie avec `node_modules`, suppression sans reste, pool compris.

**Preuve** : La copie a `node_modules` sans avoir relancé `npm ci`. `e2fsck` du checkpoint est propre. Après `DELETE`, le script ne retrouve plus le checkpoint, le pool a rendu ses blocs à quelques blocs près, et `f2 inv apres` conclut `residu=0`. Non vérifié ici : la durée de création et le seuil de 64 blocs, à ajuster sur ta mesure. [La commande et ses 5 contrôles](roadmap/12-disque.md#1210-contrôler-un-checkpoint-et-jouer-la-démo).

## Étape 13. Pause et reprise

Aujourd’hui, `PAUSED` existe dans le proto mais aucune commande n’y mène, et le shim lance toujours Firecracker avec `--config-file` (donc aucun chargement possible). Au redémarrage du worker, `Recover` supprime tout dossier de sandbox sans shim vivant : une pause serait effacée au premier redémarrage. Les snapshots de l’étape 12 ne servent qu’à créer, pas à reprendre.

**À la fin** : fire2 met une sandbox en pause en gardant sa mémoire et son disque, survit à un redémarrage du worker pendant la pause, et la reprend dans un jail neuf avec son compteur, son heure et un agent joignable : les connexions ouvertes avant la pause sont coupées.

**La démo** : Une sandbox tient un serveur HTTP et un compteur, et garde en mémoire un motif aléatoire de 64 Mio. Tu la mets en pause, tu redémarres le worker, tu la reprends : le compteur continue à partir de sa valeur d’avant et le condensat du motif est identique.

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 13.9 : une sandbox se met en pause et se reprend à la main sur l’hôte, avec sa mémoire ; la cohérence du disque, les connexions et l’horloge restent à vérifier.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/13-pause.md](roadmap/13-pause.md).

### 13.1 Nommer les états de pause et ajouter les verbes

*1 h 15 ; à coder seul ; après 5.9, 8.14, 12.10*

Le manager de sandboxes connaît un état « suspendu » et deux états de passage, a un verbe `Pause` et un verbe `Resume` passés par l’acteur de chaque sandbox, et refuse un exec sur une sandbox suspendue. Les tests tournent sur une fausse VM, sans Firecracker.

**Preuve** : Les trois tests de pause passent, sans `SKIP`, et le reste du paquet `sandboxmgr` reste vert. [La commande et ses 3 contrôles](roadmap/13-pause.md#131-nommer-les-états-de-pause-et-ajouter-les-verbes).

### 13.2 Protéger une pause du surveillant et de la capacité

*1 h 45 ; à coder seul ; après 13.1*

Une pause qui échoue laisse la sandbox en marche, une reprise qui échoue la laisse suspendue. Une sandbox suspendue survit à la sortie de Firecracker, n’est pas écrasée par `poll`, compte dans la capacité, apparaît `PAUSED` dans l’inventaire, et `Remove` la nettoie. Les tests tournent sur une fausse VM.

**Preuve** : Les sept tests passent, sans `SKIP`, et le reste du paquet `sandboxmgr` reste vert. [La commande et ses 3 contrôles](roadmap/13-pause.md#132-protéger-une-pause-du-surveillant-et-de-la-capacité).

### 13.3 Survivre au redémarrage du worker sans détruire la pause

*1 h 45 ; à coder seul ; après 13.1*

Un worker qui redémarre trouve une sandbox suspendue, la reprend en charge sans la supprimer, et garde son UID : `reconcileDisk` ne la prend pas pour un reste. Le cas du crash au milieu d’une pause est tranché pour la moitié qui se règle ici.

**Preuve** : Les six tests de pause passent, et les deux tests de survie d’une VM vivante au redémarrage du worker restent verts. [La commande et ses 4 contrôles](roadmap/13-pause.md#133-survivre-au-redémarrage-du-worker-sans-détruire-la-pause).

### 13.4 Brancher la commande locale et le reaper

*1 h 45 ; à coder seul ; après 13.3, 13.2*

Le worker a une socket de contrôle et deux options, `-pause ID` et `-resume ID`, qui lancent les verbes de 13.1. `-reap-all` et le reaper suppriment encore une pause, volontairement. Une contre-épreuve montre que l’orchestrateur lit `PAUSED` comme vivant : sans cela, une pause vieillirait et la liveness la ferait échouer.

**Preuve** : Les trois tests passent et le worker compile. Le test d’inventaire de l’orchestrateur passe tel quel, puis échoue quand `PAUSED` est retiré du `case` : la commande calcule `contre_epreuve_rouge=oui` à partir du code de sortie de `go test`. [La commande et ses 6 contrôles](roadmap/13-pause.md#134-brancher-la-commande-locale-et-le-reaper).

### 13.5 Borner la taille, l’espace et les droits des fichiers de pause

*1 h 45 ; à coder seul ; après 13.1*

Firecracker peut écrire un fichier de mémoire aussi gros que la RAM de la VM (limite posée à l’étape 4, vérifiée sur l’hôte). Le worker refuse une pause quand le disque n’a pas la place, avant de toucher à la VM. Les fichiers de pause appartiennent à l’UID de la VM, en mode 0600, et se placent dans un jail neuf par lien dur, ou par copie sinon.

**Preuve** : Sur l’hôte, `dd` s’arrête au signal de dépassement (code 153 sous bash) et laisse un fichier de 64 Mio pile. La limite du Firecracker d’une VM de 256 Mio couvre au moins sa RAM. Les cinq tests passent. [La commande et ses 5 contrôles](roadmap/13-pause.md#135-borner-la-taille-lespace-et-les-droits-des-fichiers-de-pause).

### 13.6 Ajouter un second mode de lancement piloté par l’API

*1 h 30 ; à coder seul*

Un jail sait se lancer en deux modes : celui d’aujourd’hui, avec un fichier de configuration, et un second où Firecracker démarre sans configuration et attend ses ordres sur sa socket. Un ancien `jail.json` garde l’ancien mode.

**Preuve** : Les quatre nouveaux tests passent, et `TestJailPathsAndArgs` reste vert sans modification. [La commande et ses 3 contrôles](roadmap/13-pause.md#136-ajouter-un-second-mode-de-lancement-piloté-par-lapi).

### 13.7 Écrire un client de l’API Firecracker avec délais

*1 h 30 ; à coder seul ; après 13.6*

Le worker a un client de l’API de Firecracker : un délai sur chaque appel, le message de faute de Firecracker rendu tel quel, aucune relance sur le même processus, la socket prise dans le jail. Les tests tournent contre une fausse socket.

**Preuve** : Les quatre tests passent, et celui du serveur muet dure moins de cinq secondes : le délai est bien celui du test. [La commande et ses 4 contrôles](roadmap/13-pause.md#137-écrire-un-client-de-lapi-firecracker-avec-délais).

### 13.8 Mettre une vraie VM en pause

*2 h ; à coder seul ; après 13.3, 13.5, 13.7, 13.2, 13.4*

Une commande sur l’hôte met une sandbox en pause : le processus Firecracker et le shim disparaissent, le volume reste, les fichiers de pause existent en 0600 chez l’UID de la VM, un exec est refusé, et la suppression de la sandbox nettoie tout. Le script `test/pause/hote.sh` regarde l’hôte à ta place.

**Preuve** : Avant la pause, le cgroup a au moins un processus ; pendant, il est vide. Le volume reste, un fichier d’au moins 256 Mio existe en 0600 chez l’UID de la VM, l’API dit `running` vingt secondes après (liveness : 15 s), l’exec rend 400. La pause d’une sandbox inconnue échoue. Après la suppression : ni fichier ni volume, `residu=0`. [La commande et ses 6 contrôles](roadmap/13-pause.md#138-mettre-une-vraie-vm-en-pause).

### 13.9 Reprendre dans un jail neuf

*2 h ; à coder seul ; après 13.8*

La commande de reprise lance un nouveau Firecracker dans un jail neuf, avec l’UID, le volume et le réseau d’avant, et charge la mémoire et l’état. Un compteur lancé avant la pause continue après, et les fichiers de pause disparaissent une fois la reprise réussie.

**Preuve** : Le compteur n’est pas reparti de zéro (n2 est au moins n1) et il avance encore (n3 plus grand que n2). Le PID de Firecracker a changé. Pendant la pause il n’y a plus de processus et un gros fichier ; après la reprise, un processus, plus de gros fichier et le volume. La reprise d’une sandbox inconnue échoue. [La commande et ses 6 contrôles](roadmap/13-pause.md#139-reprendre-dans-un-jail-neuf).

### 13.10 Garder le disque et la mémoire cohérents

*1 h 30 ; à coder seul ; après 13.9*

Une VM qui écrit sans arrêt un journal sur son disque passe cinq cycles de pause et de reprise, et après chacun le journal est entier : aucune ligne invalide, aucun trou, aucune erreur du système de fichiers dans `dmesg`. Tu sais montrer un défaut d’ordre quand tu en introduis un.

**Preuve** : Dix codes de pause et de reprise à zéro. Le journal compte plusieurs centaines de lignes, sans ligne invalide ni trou. `dmesg` est lisible et ne contient aucune erreur `ext4`. [La commande et ses 4 contrôles](roadmap/13-pause.md#1310-garder-le-disque-et-la-mémoire-cohérents).

### 13.11 Gérer les connexions mortes à la reprise

*1 h 15 ; à coder seul ; après 13.9*

Après une reprise, un nouvel exec marche tout de suite, un exec qui était en vol au moment de la pause rend une erreur franche, et un suiveur de journal se reconnecte avec son curseur sans trou ni doublon. Le worker n’annonce `Running` qu’une fois l’agent joignable.

**Preuve** : La reprise rend 0. Un exec lancé aussitôt après répond `vivant` avec `exit=0`. L’exec qui était en vol a rendu une erreur et pas `fini`. Le journal relu depuis l’ancien curseur continue sans trou et apporte des lignes nouvelles. `survivant_dans_linvite` vaut `oui` si la commande en vol a fini dans l’invité, vide sinon : à noter, sans contrôle. [La commande et ses 6 contrôles](roadmap/13-pause.md#1311-gérer-les-connexions-mortes-à-la-reprise).

### 13.12 Remettre l’horloge de l’invité à l’heure

*1 h 15 ; à coder seul ; après 13.9, 13.11*

Après une reprise, l’heure murale de la VM est celle de l’hôte, à une ou deux secondes près, quelle qu’ait été la durée de la pause. L’agent sait recevoir l’heure de l’hôte, le worker la lui donne après la reprise, et une sandbox d’une image plus ancienne reprend quand même, avec un avertissement.

**Preuve** : Le test de la reprise sans appel d’heure passe, la reprise rend 0, la pause a duré au moins 15 secondes, et le retard de l’horloge de la VM sur celle de l’hôte, pendant ce cycle, est de zéro à deux secondes. [La commande et ses 4 contrôles](roadmap/13-pause.md#1312-remettre-lhorloge-de-linvité-à-lheure).

### 13.13 Jouer la démo : pause, redémarrage du worker, reprise

*1 h 30 ; démo de l’étape ; après 13.10, 13.11, 13.12*

Un serveur et un compteur tournent dans une sandbox, tu la mets en pause, tu redémarres le worker, tu la reprends : le compteur continue et le motif écrit en mémoire avant la pause est identique. Après suppression, `residu=0`.

**Preuve** : Le motif lu après la reprise est identique à celui d’avant la pause, le compteur ne repart pas de zéro et continue, le worker a redémarré avec un nouveau PID, la sandbox était toujours là (fichier de pause et volume) après le redémarrage, l’exec pendant la pause est refusé, et `residu=0` à la fin. [La commande et ses 5 contrôles](roadmap/13-pause.md#1313-jouer-la-démo--pause-redémarrage-du-worker-reprise).

## Étape 14. Des clones qui ne se ressemblent pas

Après l’étape 13, fire2 reprend une sandbox en pause une seule fois, sous le même uid, avec le même volume et le même netns, et lui remet l’heure (13.12). Un clone est une seconde sandbox née du même snapshot, et rien n’y est encore juste : l’agent de la VM ne fait rien pour que les clones tirent des nombres au hasard différents, `cmd/agent/init_linux.go` lit le nom une seule fois, et un uid est attribué à la création. L’étape 15 porte le clone à l’orchestrateur : un défaut d’unicité se paierait alors sur chaque machine.

**À la fin** : fire2 sait lancer plusieurs sandboxes depuis le même snapshot, chacune avec son uid, son volume, son nom, la bonne heure et son propre aléa dans le noyau, et dire en chiffres ce que le clone gagne sur un démarrage à froid.

**La démo** : Depuis un snapshot gardé, deux clones démarrent : tous deux ont l’heure de l’hôte à 3 secondes près, tirent des octets différents, ont chacun leur uid et leur nom, et sortent avec deux adresses sources différentes vues côté hôte. Le tableau clone contre démarrage à froid sur 10 essais est commité, et `f2 inv apres` rend `residu=0`.

**Si tu t’arrêtes ici** : Après 14.7, deux clones se distinguent par l’heure, l’aléa et le nom ; il reste les secrets (14.9) et les mesures (14.11). Les connexions ouvertes (14.8), l’aléa d’un processus déjà lancé (14.6) et vingt clones à la fois (14.10) sont en option.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/14-clones.md](roadmap/14-clones.md).

### 14.1 Écrire la sonde d’identité et la lire à froid

*1 h ; après 6.11, 13.13*

Un script `tools/clones/sonde.sh` imprime six valeurs qui disent si deux VM se ressemblent : `boot_id`, `machine_id`, `hostname`, `heure`, `alea`, `ip`. Tu l’as lancé sur deux sandboxes démarrées à froid, et la sortie est dans `docs/clones.md`.

**Preuve** : Deux blocs de six lignes, un `boot_id` et un `alea` différents d’un bloc à l’autre, puis `boot_id_distincts=oui`, `alea_distincts=oui` et l’écart d’heure avec l’hôte, en secondes. Un écart proche de zéro veut dire que le noyau a pris l’heure de l’hôte au démarrage ; un grand écart serait une horloge fausse même à froid. Garde le chiffre pour 14.3. [La commande et ses 5 contrôles](roadmap/14-clones.md#141-écrire-la-sonde-didentité-et-la-lire-à-froid).

### 14.2 Garder un snapshot hors d’atteinte des VM

*2 h ; à coder seul ; après 14.1*

Les fichiers d’un snapshot de l’étape 13 (mémoire, état, volume figé, marque de pause) survivent à la suppression de la sandbox d’origine. Pour chacun, le propriétaire et le mode sont décidés dans `docs/clones.md`, avec la raison, et un test les relit.

**Preuve** : L’uid de l’origine, `snapshot_survit_a_origine=oui`, `proprietaires_alignes=oui`, `ecriture_uid_reutilise=refusee`, `premier_snapshot_intact=oui` et `--- PASS: TestCloneDroits`. [La commande et ses 6 contrôles](roadmap/14-clones.md#142-garder-un-snapshot-hors-datteinte-des-vm).

### 14.3 Restaurer un clone sous son propre uid

*1 h 45 ; à coder seul ; après 14.2*

À la fin, un snapshot gardé donne une sandbox neuve : son jail, son uid (le numéro d’utilisateur Linux de la VM), son netns et son tap sont les siens, et son volume est rouvert depuis le volume figé du snapshot (12.4). Le clone répond à un `exec` et son heure diffère de celle de l’hôte de moins de 3 secondes, même si le snapshot a plus de 15 secondes.

**Preuve** : Les uid de l’origine et du clone, puis `uids_differents=oui`, `proprietaires_alignes=oui`, `exec_clone=ok`, l’écart d’heure du clone avec l’hôte (3 secondes au plus) pour un snapshot d’au moins 15 secondes, et `--- PASS: TestCloneUid`. [La commande et ses 5 contrôles](roadmap/14-clones.md#143-restaurer-un-clone-sous-son-propre-uid).

### 14.4 Faire sortir deux clones de même IP

*2 h ; à coder seul ; après 14.3*

Deux clones du même snapshot tournent en même temps, avec la même adresse IP, la même MAC (l’adresse de la carte réseau virtuelle) et le même nom de tap, chacun dans son netns et sur son propre volume. Une connexion sortante de chacun arrive à l’hôte avec une adresse source différente, et un fichier écrit dans un clone n’apparaît pas dans l’autre.

**Preuve** : `meme_ip_deux_netns=oui`, `marqueurs_isoles=oui`, `sources_vues_hote=2` (deux adresses sources d’origine distinctes dans conntrack pour deux clones de même IP), `metadata_refusee=oui`, `clone_off_ferme=oui` et `--- PASS: TestCloneDeux`. [La commande et ses 7 contrôles](roadmap/14-clones.md#144-faire-sortir-deux-clones-de-même-ip).

### 14.5 Vérifier que le noyau réamorce son aléa

*1 h ; à coder seul ; après 14.3*

Deux clones lisent des octets différents dans `/dev/urandom` dès leur première commande, et le `dmesg` de chacun montre que le noyau a réamorcé son générateur d’aléa à la restauration.

**Preuve** : `urandom_distincts=oui` et, pour chaque clone, le nombre de lignes de réamorçage du CRNG apparues depuis le snapshot (au moins 1), puis `--- PASS: TestCloneAlea`. [La commande et ses 4 contrôles](roadmap/14-clones.md#145-vérifier-que-le-noyau-réamorce-son-aléa).

### 14.6 Mesurer l’aléa d’un processus déjà lancé

*1 h ; en option ; à coder seul ; après 14.5*

Utile dès qu’un agent lance un serveur avant le snapshot. Tu as mesuré ce qui reste identique entre deux clones : un processus lancé avant le snapshot tire la même suite dans les deux. `docs/clones.md` écrit ce que fire2 promet sur l’aléa d’un clone.

**Preuve** : Pour le processus lancé avant le snapshot, `prng_processus=identique` ou `distinct`, et `urandom_processus=distinct` pour celui qui lit `/dev/urandom` à chaque tirage. [La commande et ses 4 contrôles](roadmap/14-clones.md#146-mesurer-laléa-dun-processus-déjà-lancé).

### 14.7 Donner à chaque clone son nom et son machine-id

*1 h 45 ; à coder seul ; après 14.1, 14.3*

Deux clones ont chacun un `hostname` et un `machine_id` à eux, et la sonde de 14.1 le montre. Ce que fire2 fait du `boot_id`, que le noyau ne change pas, est écrit et choisi.

**Preuve** : Un nom par clone, `hostnames_distincts=oui`, `machine_ids_distincts=oui` et l’observation `boot_id_clones=identique` ou `distinct`. [La commande et ses 5 contrôles](roadmap/14-clones.md#147-donner-à-chaque-clone-son-nom-et-son-machine-id).

### 14.8 Savoir ce que devient une connexion ouverte

*1 h 30 ; en option ; à coder seul ; après 14.4*

Tu as observé, dans un clone, ce que deviennent quatre choses ouvertes au moment du snapshot (utile dès qu’un agent laisse un serveur ou une requête ouverte avant de cloner) : une connexion TCP locale entre deux processus de l’invité, une connexion vers Internet, un `exec` en cours, un processus de fond. Le résultat est écrit dans `docs/clones.md` et le clone reste utilisable dans tous les cas.

**Preuve** : Quatre observations (connexion locale, processus de fond, `exec` en cours, connexion externe) et la preuve qu’une connexion neuve passe. [La commande et ses 5 contrôles](roadmap/14-clones.md#148-savoir-ce-que-devient-une-connexion-ouverte).

### 14.9 Refuser un snapshot qui contient un secret

*1 h 15 ; à coder seul ; après 14.3*

Un snapshot gardé pour en faire des clones passe par un balayage avant d’être gardé. Si sa mémoire ou son disque contient un canari (un faux secret posé pour l’essai), il est refusé et aucun clone n’en part.

**Preuve** : Un refus pour le snapshot sale avec au moins une occurrence comptée en mémoire et sur le disque, une acceptation pour le snapshot propre, et aucune valeur de canari dans la sortie. [La commande et ses 5 contrôles](roadmap/14-clones.md#149-refuser-un-snapshot-qui-contient-un-secret).

### 14.10 Lancer vingt clones et ne rien laisser

*1 h 15 ; en option ; à coder seul ; après 14.4*

Utile avant de laisser un agent lancer des clones en boucle (étape 15). Vingt clones d’un même snapshot démarrent en parallèle, répondent chacun à un `exec` avec un uid et un volume à eux, puis disparaissent : `f2 inv apres` rend `residu=0`, après trois rafales de suite.

**Preuve** : Au moins dix clones vivants (vingt par défaut) avec autant d’uid distincts, aucune fuite après chaque rafale, puis `residu=0` : l’hôte est revenu à son état d’avant. [La commande et ses 5 contrôles](roadmap/14-clones.md#1410-lancer-vingt-clones-et-ne-rien-laisser).

### 14.11 Mesurer le clone contre le démarrage à froid

*1 h 30 ; après 14.4, 14.7*

`go run ./cmd/fire2-bench -clone -n 10`, lancé sur la machine du worker, imprime `create_ms` (démarrage à froid) et `clone_ms` (médiane, p95, n) et écrit les deux séries brutes dans `docs/mesures/`. Le tableau est commité avec la date, le commit, le CPU et la version de Firecracker.

**Preuve** : Les deux lignes du banc (`create_ms` et `clone_ms`, n de 10 ou plus), le nombre de mesures brutes des deux séries du fichier JSON, puis `residu=0`. [La commande et ses 4 contrôles](roadmap/14-clones.md#1411-mesurer-le-clone-contre-le-démarrage-à-froid).

### 14.12 Montrer deux clones côte à côte

*1 h 15 ; démo de l’étape ; après 14.5, 14.11*

Depuis un snapshot gardé, deux clones démarrent. Un test imprime pour eux l’heure, l’aléa, l’uid, le nom et la source vue de l’hôte, et le tableau de mesures de 14.11 est relu depuis le dépôt.

**Preuve** : Les cinq lignes de la démo, `--- PASS: TestCloneDemo`, la médiane commitée du clone, puis `residu=0`. [La commande et ses 4 contrôles](roadmap/14-clones.md#1412-montrer-deux-clones-côte-à-côte).

## Étape 15. La flotte sait où sont les sandboxes en pause

Aujourd’hui l’orchestrateur ne connaît qu’une sorte de sandbox vivante, `assigned|starting|running`, écrite en dur dans la suppression, le comptage des places, la liveness (l’orchestrateur vérifie toutes les 15 s que le worker voit encore la sandbox) et la suppression par TTL (le reaper, la boucle qui supprime les sandboxes dont la durée de vie, donnée à la création à l’étape 2, est dépassée). Il n’a pas de statut pour une sandbox en pause, ni moyen de savoir quel worker détient quels fichiers, et le choix du worker se fait au hasard. Tant que ce n’est pas écrit, la pause de l’étape 13 et le clone de l’étape 14 restent des commandes de l’hôte : un redémarrage du worker, un `DELETE` ou le TTL prennent la pause pour une VM perdue, et aucun appel d’API ne rend un clone avec sa mémoire.

**À la fin** : fire2 met une sandbox en pause et la reprend par l’API et par le serveur MCP (les outils que les agents appellent), en tire des clones avec leur mémoire, sur le worker qui détient les fichiers, et converge sans orphelin quand le worker meurt pendant la pause.

**La démo** : Scène de 60 secondes depuis une session MCP : créer une sandbox, y écrire un fichier, la mettre en pause, fermer la session, en ouvrir une neuve qui reprend et relit le fichier, garde un snapshot avec mémoire et en lance un clone qui relit le fichier. La preuve ajoute ce qui est plus long que la scène : un SIGKILL du worker pendant la pause, puis la suppression de tout et le contrôle qu’il ne reste rien sur le worker.

**Si tu t’arrêtes ici** : Après la tâche 15.10, pause et reprise marchent par l’API avec `curl`, sans clone avec mémoire, sans expiration des snapshots et sans MCP : c’est déjà utilisable, mais une pause oubliée garde ses fichiers jusqu’à un `DELETE`.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/15-flotte.md](roadmap/15-flotte.md).

### 15.1 Poser les états de pause et la table

*1 h 15 ; après 14.12*

Les statuts `pausing`, `paused` et `resuming` existent dans `sandbox.Status`, la base refuse tout autre statut, `snapshots` a les colonnes qui lui manquaient, `sandboxes.status_changed_at` existe, et `docs/pause-orchestrateur.md` fixe les règles que les tâches suivantes appliquent.

**Preuve** : Le test passe. Le statut `paused` est accepté, un statut inventé est refusé, et une deuxième pause vivante pour la même sandbox est refusée par la base. [La commande et ses 5 contrôles](roadmap/15-flotte.md#151-poser-les-états-de-pause-et-la-table).

### 15.2 Apprendre au reaper et au DELETE ce qu’est une pause

*1 h 30 ; après 15.1*

Un `paused` n’est tué ni par le TTL ni par la liveness, un `DELETE` le supprime pour de bon avec sa ligne `pause`, `pausing`, `paused` et `resuming` comptent dans les places, et les transitions de la pause sont écrites avec leur propriétaire.

**Preuve** : Les deux tests passent. Une `paused` survit aux reapers, et un `DELETE` sur une `paused` fait retirer la sandbox une fois par le worker et supprime sa ligne `pause`. [La commande et ses 5 contrôles](roadmap/15-flotte.md#152-apprendre-au-reaper-et-au-delete-ce-quest-une-pause).

### 15.3 Choisir le détenteur d’une reprise

*1 h 15 ; après 15.2*

La reprise vise toujours le worker qui détient le snapshot. Elle est refusée avant tout appel au worker, avec une erreur typée, dans ces cas : le worker est inactif, absent ou plein ; la version de Firecracker, le format de snapshot, le processeur ou le noyau de l’hôte ne sont plus ceux de la pause ; la machine n’a pas `xsave`.

**Preuve** : Le test passe. Le détenteur est choisi même s’il est plus chargé, et huit cas de refus portent trois erreurs distinctes. [La commande et ses 5 contrôles](roadmap/15-flotte.md#153-choisir-le-détenteur-dune-reprise).

### 15.4 Réserver la reprise d’une pause

*1 h 15 ; après 15.2*

`BeginResume(ctx, id, ttl)` passe une `paused` en `resuming` sous une garde `WHERE status = 'paused'` et écrit la nouvelle échéance. Deux reprises de la même pause : une seule réussit. Elle ne compte pas les places : la pause occupe déjà la sienne (15.2). Une sandbox reprise après son échéance, ou après des heures sans heartbeat, n’est réclamée ni par le reaper de TTL ni par la liveness.

**Preuve** : Les deux tests passent : sur deux reprises de la même pause une seule réussit, et une pause échue, sans heartbeat depuis une heure, reprise avec `ttl` 600 n’est réclamée ni par le TTL ni par la liveness. [La commande et ses 5 contrôles](roadmap/15-flotte.md#154-réserver-la-reprise-dune-pause).

### 15.5 Faire pause et reprise par gRPC sur le worker

*1 h 30 ; après 15.3*

Le worker répond aux appels `PauseSandbox` et `ResumeSandbox` en appelant les verbes de l’étape 13. Les deux sont rejouables : un second appel de pause avec le même `snapshot_id` rend les mêmes métadonnées sans refaire la capture. Le `snapshot_id` est écrit dans la marque de pause.

**Preuve** : Le test passe : une pause rejouée n’a qu’un effet, une reprise sans pause est refusée en `FailedPrecondition`, et tout le dépôt compile avec le tag `integration`. [La commande et ses 5 contrôles](roadmap/15-flotte.md#155-faire-pause-et-reprise-par-grpc-sur-le-worker).

### 15.6 Faire dire au heartbeat qui détient quels fichiers

*1 h 45 ; après 15.5*

Chaque heartbeat complet liste aussi les snapshots que le worker détient : les fichiers de pause (dans le dossier de chaque sandbox, 13.5) et les checkpoints disque (étape 12). Le banc de divergence sait détenir des snapshots, et un redémarrage du worker ne perd aucune pause.

**Preuve** : Les trois tests passent : le heartbeat porte les snapshots, la pause survit au redémarrage du worker, et `reconcileDisk` ne retire pas un dossier de pause. [La commande et ses 4 contrôles](roadmap/15-flotte.md#156-faire-dire-au-heartbeat-qui-détient-quels-fichiers).

### 15.7 Déclarer perdus et retirer les snapshots orphelins

*1 h 45 ; après 15.6, 15.2*

Dans la transaction fencée du heartbeat, l’orchestrateur rafraîchit les snapshots qu’il connaît, déclare perdus ceux que le worker ne liste plus après un redémarrage et fait retirer ceux qu’il ne connaît pas. Une sandbox `paused` dont les fichiers sont perdus finit `failed`.

**Preuve** : Les trois scénarios passent : les fichiers perdus font échouer la pause, les fichiers inconnus sont retirés une fois, et un vieux processus n’enregistre rien. [La commande et ses 5 contrôles](roadmap/15-flotte.md#157-déclarer-perdus-et-retirer-les-snapshots-orphelins).

### 15.8 Écrire le job de pause rejouable

*1 h 45 ; après 15.5, 15.2*

`pause_sandbox` est un job River : une étape par tentative, rejouable, avec l’identifiant du snapshot choisi avant l’appel au worker. Une réponse perdue ne donne ni deuxième snapshot ni sandbox bloquée. Une pause qui échoue, ou qui n’atteint pas le worker, laisse la sandbox `running`. Le job est enregistré dans `NewRiverClient`.

**Preuve** : Les quatre tests passent : la pause rejouée agit une seule fois côté worker, un échec ou un worker injoignable laisse la sandbox `running`, et le balayage de 12.9 ne touche pas une pause en cours. [La commande et ses 6 contrôles](roadmap/15-flotte.md#158-écrire-le-job-de-pause-rejouable).

### 15.9 Écrire le job de reprise et reprendre les oubliés

*1 h 45 ; après 15.8, 15.4, 15.3*

`resume_sandbox` est un job River rejouable. Une reprise réussie passe la sandbox `running` et supprime la ligne `pause` dans la même transaction : la pause suivante est acceptée. Une reprise refusée laisse la sandbox `paused` et le snapshot intact. Une sandbox restée `pausing` ou `resuming` depuis plus de 5 minutes voit son job rejoué.

**Preuve** : Les trois tests passent : une reprise refusée laisse la sandbox `paused`, une nouvelle pause est acceptée après une reprise, et une sandbox `pausing` de 6 minutes est rejouée alors qu’une de 1 minute ne l’est pas. [La commande et ses 5 contrôles](roadmap/15-flotte.md#159-écrire-le-job-de-reprise-et-reprendre-les-oubliés).

### 15.10 Ouvrir pause et reprise par l’API

*1 h 45 ; après 15.9, 15.7*

`POST /api/sandboxes/{id}/pause` et `/resume` existent, lancent le job et rendent 202 ; la liste des sandboxes montre aussi les `paused` sans doublon ; `exec` sur une pause dit de la reprendre ; les refus sont typés avec un délai conseillé ; une deuxième pause après une reprise marche.

**Preuve** : Le test des routes passe, dont le refus 503 quand le détenteur est inactif. Sur le vrai worker, la sandbox passe `paused`, apparaît dans la liste, revient `running` et relit son fichier, puis se remet en pause. [La commande et ses 7 contrôles](roadmap/15-flotte.md#1510-ouvrir-pause-et-reprise-par-lapi).

### 15.11 Garder un snapshot avec mémoire par gRPC

*1 h 30 ; après 15.10, 14.9*

Le worker répond à `KeepSnapshot` : il garde un snapshot avec mémoire d’une sandbox en marche ou suspendue, qui repart dans l’état où elle était. Un second appel avec le même `snapshot_id` ne refait rien.

**Preuve** : Le test passe : une garde rejouée n’a qu’un effet, la sandbox repart dans l’état d’avant, et tout le dépôt compile avec le tag `integration`. [La commande et ses 5 contrôles](roadmap/15-flotte.md#1511-garder-un-snapshot-avec-mémoire-par-grpc).

### 15.12 Retirer et lister les snapshots gardés

*1 h 15 ; après 15.11*

`RemoveCheckpoint` retire aussi les fichiers d’un snapshot gardé, et le heartbeat liste ces snapshots avec `kind = memory` et leur taille.

**Preuve** : Les deux tests passent : le retrait ne laisse aucun fichier, le heartbeat liste le snapshot gardé, et tout le dépôt compile avec le tag `integration`. [La commande et ses 6 contrôles](roadmap/15-flotte.md#1512-retirer-et-lister-les-snapshots-gardés).

### 15.13 Garder l’état d’une sandbox avec sa mémoire par l’API

*1 h 45 ; après 15.11, 15.12*

`POST /api/sandboxes/{id}/checkpoints` avec `{"memory":true}` garde l’état d’une sandbox `running` ou `paused`, mémoire comprise, sur son worker. Une seule capture à la fois par sandbox, pause comprise.

**Preuve** : Le test des routes passe. Sur le vrai worker, la capture rend un snapshot `ready` de genre `memory` et de taille non nulle. Un checkpoint demandé pour une sandbox inconnue rend 404. [La commande et ses 5 contrôles](roadmap/15-flotte.md#1513-garder-létat-dune-sandbox-avec-sa-mémoire-par-lapi).

### 15.14 Lancer un clone depuis un snapshot avec mémoire

*1 h 45 ; après 15.13*

`POST /api/sandboxes` avec `from` vers un snapshot `memory` lance un clone, par le chemin de l’étape 14, sur le worker qui détient le snapshot, avec sa place comptée. Un refus est un 404, un 409 ou un 503 typé, jamais un 502.

**Preuve** : Le test des routes passe. Sur le vrai worker, le clone relit le même `motif` que l’origine (la mémoire est restaurée, pas relue d’un disque) et son compteur continue sans repartir de zéro, pendant que l’origine continue. Un clone depuis un snapshot inconnu rend 404. [La commande et ses 5 contrôles](roadmap/15-flotte.md#1514-lancer-un-clone-depuis-un-snapshot-avec-mémoire).

### 15.15 Faire expirer les snapshots

*1 h 15 ; après 15.13*

Chaque snapshot a une échéance (7 jours par défaut) et un job périodique `expire_snapshots` fait expirer les échus : une pause échue arrête sa sandbox, un checkpoint ou un snapshot avec mémoire échu est retiré du worker puis sa ligne est supprimée. Le même job efface les lignes `deleting` laissées par 15.8. Une reprise et une expiration simultanées n’ont qu’un gagnant.

**Preuve** : Les trois tests passent : l’expiration retire une pause échue avec un seul appel, une passe efface checkpoint, snapshot avec mémoire et lignes `deleting` échus, et reprise et expiration ne gagnent jamais ensemble. [La commande et ses 5 contrôles](roadmap/15-flotte.md#1515-faire-expirer-les-snapshots).

### 15.16 Mettre en pause à l’échéance du TTL

*1 h 45 ; en option ; après 15.15*

Un champ `on_expire` (`stop` par défaut, ou `pause`) décide ce que devient une sandbox `running` dont l’échéance passe : arrêtée comme aujourd’hui, ou mise en pause par la même fonction que `POST /pause`. Utile quand un agent ferme sa session sans reprendre à l’heure et que tu veux garder son travail. Si la pause est impossible (détenteur inactif), la sandbox s’arrête au lieu de rester vivante.

**Preuve** : La sandbox `on_expire: pause` est `paused` après son échéance, relit son fichier après la reprise et reste `running` après une passe du reaper ; la sandbox sans option est `stopped`. [La commande et ses 4 contrôles](roadmap/15-flotte.md#1516-mettre-en-pause-à-léchéance-du-ttl).

### 15.17 Exposer pause, reprise et clone dans le serveur MCP

*1 h 45 ; démo de l’étape ; après 15.15, 15.14*

Le serveur MCP expose `pause_sandbox`, `resume_sandbox` et `checkpoint_sandbox` (avec `memory` pour garder la mémoire) ; `create_sandbox` accepte `from` ; `list_sandboxes` montre les pauses. Un agent met en pause, ferme sa session, reprend plus tard, et lance un clone de l’état gardé.

**Preuve** : La sandbox est `paused` après l’appel MCP, le worker a redémarré (nouveau PID) et elle est toujours `paused`. Une session neuve la reprend : elle est `running` avec son fichier. Un clone du snapshot gardé relit le même fichier. Après la suppression, le worker n’a gardé ni fichier ni autre reste (`residu=0`). [La commande et ses 5 contrôles](roadmap/15-flotte.md#1517-exposer-pause-reprise-et-clone-dans-le-serveur-mcp).

## Étape 16. Un deuxième worker en une commande

Aujourd’hui, ajouter un worker veut dire Ansible, une clé SSH, un compte Tailscale et l’adresse de l’orchestrateur écrite en dur dans deux fichiers de `group_vars`. Un worker n’annonce ni sa version ni son protocole, et `RegisterWorker` ne contrôle que `worker_id` (`event_grpc.go:124-137`) : une machine ajoutée avec un vieux binaire rejoint le parc sans que rien ne la signale. Le placement est tiré au hasard (`ChooseLeastUsedWorker`, `scheduler.go:49`), donc rien ne permet de viser la machine qu’on vient d’ajouter. Après les étapes 3, 11 et 15, le plan de contrôle est fermé et installable ; celle-ci lui apprend à refuser un worker trop ancien et à accueillir une machine de ton réseau privé avec un jeton et une commande.

**À la fin** : fire2 ajoute une machine de ton réseau privé avec un jeton à usage unique et une commande, refuse un worker dont le protocole est trop ancien, et place une sandbox sur la machine qu’on nomme.

**La démo** : Une machine de ton réseau privé rejoint l’orchestrateur avec une seule commande et un jeton à usage unique, apparaît `active`, refuse qu’on rejoue le même jeton, héberge la sandbox créée avec son nom dans `worker` (tâche 16.14), et ne laisse aucun résidu une fois la sandbox supprimée.

**Si tu t’arrêtes ici** : Après la tâche 16.6, l’orchestrateur refuse un worker sous `MIN_WORKER_PROTOCOL` et rend un jeton d’enrôlement à usage unique pour un nom ; la machine se configure encore à la main, la tâche 16.15 enchaîne le tout en une commande.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/16-renfort.md](roadmap/16-renfort.md).

### 16.1 Refuser un worker trop ancien

*2 h ; après 3.12, 11.13, 15.17*

Chaque worker annonce sa version, son commit et son numéro de protocole en s’inscrivant ; l’orchestrateur refuse l’inscription d’un worker dont le protocole est sous `MIN_WORKER_PROTOCOL`, avec un message qui dit quoi faire, sans toucher aux workers déjà inscrits ; `GET /api/workers` montre les trois champs.

**Preuve** : Les trois tests passent (refus sous le minimum, worker déjà inscrit conservé quand le minimum monte, liste avec version, commit et protocole) et chaque worker de la liste porte ses trois champs. [La commande et ses 3 contrôles](roadmap/16-renfort.md#161-refuser-un-worker-trop-ancien).

### 16.2 Lister les workers, leurs sandboxes et leur heartbeat

*1 h ; en option ; après 3.12, 11.13, 15.17*

`GET /api/workers` rend, en plus des champs de l’étape 3, le nombre de sandboxes que porte le worker, l’âge de son dernier heartbeat et la date de sa dernière inscription (utile dès que le parc compte plus d’une machine et que tu veux savoir laquelle bat encore).

**Preuve** : Une ligne JSON par worker avec ses quatre champs principaux, `champs_ok=oui` avec au moins un worker, `sans_jeton_http=401` et le test qui passe. [La commande et ses 4 contrôles](roadmap/16-renfort.md#162-lister-les-workers-leurs-sandboxes-et-leur-heartbeat).

### 16.3 Vidanger un worker sans perdre de sandbox

*2 h ; en option ; après 16.2*

Un worker en vidange (`draining`) ne reçoit plus de sandbox, neuve ou reprise d’une pause, garde et sert celles qu’il porte, et l’annulation de la vidange le remet en service (utile quand tu retires une machine : sans vidange, ses sandboxes sont échouées après 2 minutes).

**Preuve** : Le scénario passe, le worker passe à `draining`, y reste après deux battements de cœur (12 secondes), puis revient à `active` après l’annulation. [La commande et ses 6 contrôles](roadmap/16-renfort.md#163-vidanger-un-worker-sans-perdre-de-sandbox).

### 16.4 Vidanger en ligne de commande, retirer un worker

*1 h 30 ; en option ; après 16.3*

`fire2 worker drain <id> --wait` rend la main quand le worker ne porte plus rien, et `DELETE /api/workers/{id}` retire la ligne seulement si aucune sandbox ni aucun snapshot ne la référence et si le worker est muet (utile quand tu retires une machine pour de bon).

**Preuve** : Le retrait d’un worker actif est refusé (409), l’attente de vidange échoue avec le code 1 tant qu’une sandbox vit puis rend 0 après sa suppression, et le scénario passe. [La commande et ses 5 contrôles](roadmap/16-renfort.md#164-vidanger-en-ligne-de-commande-retirer-un-worker).

### 16.5 Mettre à jour un worker sans tuer ses VM

*1 h 15 ; en option ; après 16.2*

Redémarrer un worker qui porte trois sandboxes ne coupe aucune VM, le temps de retour est mesuré, et une page écrit l’ordre de mise à jour de l’API et des workers (utile à la première mise à jour d’un worker chargé).

**Preuve** : Les PID de `firecracker` sont les mêmes avant et après, les trois sandboxes répondent `vivant` avec `exit=0`, et le temps de retour s’affiche. [La commande et ses 6 contrôles](roadmap/16-renfort.md#165-mettre-à-jour-un-worker-sans-tuer-ses-vm).

### 16.6 Un jeton à usage unique pour rejoindre

*1 h 30 ; après 16.1*

Un opérateur crée un jeton d’enrôlement lié à un nom de worker ; la machine l’échange une seule fois contre le jeton durable de son worker (celui de l’étape 3) ; un jeton expiré, déjà utilisé ou présenté sous un autre nom est refusé.

**Preuve** : Le premier échange rend 200 avec le nom et le jeton durable du worker, le second 401, un autre nom 401, un jeton expiré 401, et les tests `TestEnroll_` passent. [La commande et ses 6 contrôles](roadmap/16-renfort.md#166-un-jeton-à-usage-unique-pour-rejoindre).

### 16.7 Une CA interne et un certificat client par worker

*1 h 45 ; en option ; après 16.6*

Le jeton embarque l’empreinte d’une CA interne ; l’échange d’une CSR rend un certificat client de 30 jours au nom que porte le jeton, jamais à celui que la CSR demande ; une table porte l’identité du worker (utile si tes machines ne partagent pas un réseau privé : sans certificat, le jeton durable passe en clair).

**Preuve** : Le certificat porte le nom du jeton et non celui de la CSR, se vérifie avec la CA reçue, vaut 30 jours, la CA a l’empreinte du jeton, le jeton ne sert pas deux fois, et les deux tests passent. [La commande et ses 6 contrôles](roadmap/16-renfort.md#167-une-ca-interne-et-un-certificat-client-par-worker).

### 16.8 Enrôler par HTTPS avec une CA épinglée

*1 h 45 ; en option ; après 16.7*

Le client n’envoie son secret qu’à un serveur qui prouve, par la CA dont l’empreinte est dans le jeton, qu’il est le bon ; l’orchestrateur a un certificat serveur signé par cette CA, et l’échange rend l’adresse du tunnel (utile pour joindre l’orchestrateur par un réseau public).

**Preuve** : L’écoute d’enrôlement répond 401 à un jeton faux en HTTPS, rend 404 pour toute autre route, et les deux tests passent. [La commande et ses 4 contrôles](roadmap/16-renfort.md#168-enrôler-par-https-avec-une-ca-épinglée).

### 16.9 Un seul point d’appel vers un worker

*1 h 45 ; en option ; après 16.2*

Les endroits qui calculent l’adresse d’un worker passent par une seule fonction qui choisit entre l’adresse directe et une session ouverte par le worker ; un test fait travailler l’orchestrateur et un worker à travers une session yamux, sans réseau (utile pour un worker derrière un NAT, sans tailnet).

**Preuve** : Les deux tests `TestWorkerClient_` passent, aucun appel direct à `normalizeWorkerAddress` ne reste hors de la nouvelle fonction, les deux paquets et le banc de divergence restent verts. [La commande et ses 7 contrôles](roadmap/16-renfort.md#169-un-seul-point-dappel-vers-un-worker).

### 16.10 L’orchestrateur appelle un worker par sa session

*2 h ; en option ; après 16.8, 16.9*

L’orchestrateur écoute une connexion TLS mutuelle sur un second listener réservé au tunnel, y monte une session yamux par worker, identifie le worker par le CN de son certificat et l’appelle par cette session ; le listener gRPC en clair ne change pas (utile pour un worker derrière un NAT, sans tailnet).

**Preuve** : Les deux tests passent, le worker simulé n’a aucun port ouvert, l’`exec` répond par le tunnel, et un certificat ne peut parler que sous son nom. [La commande et ses 7 contrôles](roadmap/16-renfort.md#1610-lorchestrateur-appelle-un-worker-par-sa-session).

### 16.11 Le worker ouvre la connexion et la rétablit

*1 h 45 ; en option ; après 16.10*

Le vrai worker ouvre sa connexion TLS mutuelle vers l’orchestrateur, y sert son gRPC, y envoie heartbeats et événements, et la rétablit seul après une coupure (utile pour un worker derrière un NAT, sans tailnet).

**Preuve** : Le scénario passe, la sandbox reste `running` pendant la coupure et la reconnexion se mesure en millisecondes. [La commande et ses 4 contrôles](roadmap/16-renfort.md#1611-le-worker-ouvre-la-connexion-et-la-rétablit).

### 16.12 Renouveler un certificat à mi-vie

*1 h 30 ; en option ; après 16.11*

Le worker renouvelle son certificat à mi-vie sur la connexion déjà authentifiée, sans nouveau jeton, et recharge ses fichiers sans couper le tunnel (utile si tu utilises des certificats : sans renouvellement, tous les workers enrôlés le même jour sont coupés ensemble).

**Preuve** : Les deux tests passent, le numéro de série change et le tunnel reste ouvert. [La commande et ses 3 contrôles](roadmap/16-renfort.md#1612-renouveler-un-certificat-à-mi-vie).

### 16.13 Révoquer une identité

*1 h 30 ; en option ; après 16.11*

Une révocation coupe le tunnel du worker dans la minute et refuse son prochain heartbeat pour de bon, sur le tunnel comme sur le listener gRPC normal (utile quand une machine disparaît ou est volée).

**Preuve** : La révocation rend 204 deux fois, un nom inconnu 404, le tunnel du worker révoqué se coupe en moins d’une minute avec un `PermissionDenied`, y compris par le jeton durable, et les deux tests passent. [La commande et ses 5 contrôles](roadmap/16-renfort.md#1613-révoquer-une-identité).

### 16.14 Placer une sandbox sur le worker nommé

*1 h 15 ; après 16.1*

`POST /api/sandboxes` accepte un champ `worker` : la sandbox est placée sur cette machine, sans repli ailleurs ; un nom inconnu rend 404, un worker `inactive` ou `draining` rend 409 (utile pour tester sur la machine qu’on vient d’ajouter).

**Preuve** : Le test passe, la sandbox créée avec `worker` est sur ce worker, et un nom inconnu rend 404. [La commande et ses 3 contrôles](roadmap/16-renfort.md#1614-placer-une-sandbox-sur-le-worker-nommé).

### 16.15 Rejoindre en une commande, viser la machine

*1 h 45 ; démo de l’étape ; après 16.1, 16.6, 16.14*

`fire2 worker join <url> <jeton>` échange le jeton à usage unique contre l’identité du worker, écrit sa configuration et démarre le service ; la machine apparaît `active`, et une sandbox créée avec le champ `worker` (tâche 16.14) y tourne et répond.

**Preuve** : Le `http://` public est refusé, le test d’URL passe, la machine devient `active` en une commande, le même jeton rejoué est refusé sans la toucher, la sandbox créée avec `worker` tourne sur elle et répond, un nom inconnu rend 404, et l’hôte ne garde aucun résidu une fois le nettoyage fini. [La commande et ses 5 contrôles](roadmap/16-renfort.md#1615-rejoindre-en-une-commande-viser-la-machine).

## Étape 17. La v1.0, mesurée et montrée

Au commit lu, fire2 ne publie aucun chiffre avec sa machine : le seul chiffre de démarrage du README est `~0.45 s` (`README.md:184`), pris sur une machine sans XSAVE. Ses erreurs sont du texte brut (54 appels à `http.Error` dans `internal/packages/orchestrator`) et une demande de création dont la réponse s’est perdue ne se rejoue pas sans risque d’en faire deux : changer cela après la v1.0 casserait les clients. Le dépôt n’a pas non plus de test KVM (la virtualisation du noyau Linux) lancé sans toi. Cette étape ferme ce qui reste avant de dire v1.0 : des chiffres qu’un inconnu rejoue, des erreurs et une création sur lesquelles un client peut compter, un état honnête de ce que fire2 ne fait pas, et un article.

**À la fin** : fire2 publie un banc de mesure que n’importe qui relance (création, pause, reprise, clone, exec à chaud, rafale, cycles, une heure à pleine capacité, débit sortant), lance chaque semaine ses tests KVM et la recette d’un agent de dev, répond à ses erreurs en JSON qui disent si on peut réessayer (routes d’origine), accepte qu’on rejoue une demande de création sans créer deux sandboxes, dit ce qu’il ne fait pas, et sa v1.0 est une release avec un article.

**La démo** : Une personne qui n’a jamais vu fire2 ouvre le README, relance le banc avec `make bench` et obtient un JSON complet et une sandbox qui répond, puis tout est supprimé sans résidu sur l’hôte. Tu la regardes sans parler et tu notes où elle hésite.

**Si tu t’arrêtes ici** : Après la tâche 17.12, tu as un banc publié et rejouable, des chiffres de charge et d’une heure pleine, des erreurs JSON, une création rejouable et des tests KVM chaque semaine, sans la page de ce que fire2 n’est pas (17.13) ni la release v1.0 (17.14). Les tâches 17.5 à 17.7 et 17.9 (montée de Firecracker chronométrée, semaine d’usage, erreurs JSON de toutes les routes) sont en option.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/17-v1-0.md](roadmap/17-v1-0.md).

### 17.1 Compléter le JSON du banc et la cible bench

*1 h ; après 15.17, 16.15*

Le JSON de `fire2-bench` dit en plus si le processeur du worker a `xsave`, le noyau de l’hôte, la version de Firecracker, quel noyau tourne dans la sandbox et quel aller-retour réseau sépare le client de l’API, et `make bench` le lance d’une commande qui refuse l’absence d’API_HOST et l’adresse de production.

**Preuve** : Les deux tests passent, `make` refuse sans API_HOST et avec l’adresse de production, et le JSON du run dit le processeur et `xsave`, le commit, la date, le noyau invité, un RTT, le noyau de l’hôte et la version de Firecracker, sans aucun champ vide. [La commande et ses 5 contrôles](roadmap/17-v1-0.md#171-compléter-le-json-du-banc-et-la-cible-bench).

### 17.2 Mesurer création, pause, reprise et clone par l’API

*2 h ; après 17.1, 15.17*

Le banc mesure à chaud puis à froid `tti_ms` (création jusqu’à la première commande réussie), `pause_ms`, `resume_ms` et `clone_api_ms` (clone avec mémoire par l’API), ces deux derniers jusqu’au premier `exec` réussi ; à chaud, il mesure aussi `exec_chaud_ms` sur 1000 `true`. Les échecs sont comptés ; la taille des sandboxes est dans le JSON.

**Preuve** : Les trois tests passent sans VM, le banc imprime les quatre durées avec 5 essais chacune, la latence d’exec sur 50 `true` et une ligne d’échecs, le JSON chaud dit le régime, la taille des sandboxes et le nombre de `503` rencontrés, et le JSON froid dit que le cache de pages a été vidé. [La commande et ses 10 contrôles](roadmap/17-v1-0.md#172-mesurer-création-pause-reprise-et-clone-par-lapi).

### 17.3 Publier la méthode et un premier run

*1 h 30 ; après 17.2*

`docs/BENCH.md` décrit la méthode, le README montre un tableau daté qui renvoie à un JSON commité, et `tools/bench-check.sh` refuse un JSON incomplet ou un README qui ne cite pas le dernier run.

**Preuve** : Le contrôle accepte les JSON publiés et dit que le README les cite tous, il refuse un JSON sans processeur, et un run neuf de 3 essais passe aussi. [La commande et ses 4 contrôles](roadmap/17-v1-0.md#173-publier-la-méthode-et-un-premier-run).

### 17.4 Lancer chaque semaine les tests et la recette sur KVM

*1 h 45 ; après 4.8, 10.16, 17.1*

Un minuteur lance chaque semaine `make jailer-e2e` (tâche 4.4) puis la recette de 10.16 sur la machine KVM, écrit `docs/last-e2e.txt` (commit, date, Firecracker épinglée et dernière publiée, retard, résultats), et un contrôle échoue quand ce fichier a plus de 10 jours ou dit autre chose que `PASS`.

**Preuve** : Un résultat vieux de 30 jours et un résultat en échec sont refusés, le lancement réel écrit `resultat=PASS` avec au moins 13 tests réussis et la recette réussie, imprime le retard de version de Firecracker, son fichier a 0 jour et porte les quatre clés de version et de recette, et l’expression du minuteur est valide pour systemd. [La commande et ses 7 contrôles](roadmap/17-v1-0.md#174-lancer-chaque-semaine-les-tests-et-la-recette-sur-kvm).

### 17.5 Écrire le script de montée de Firecracker

*1 h 45 ; en option ; après 17.4*

(Option : utile à la première version de Firecracker publiée après celle que l’étape 4 a épinglée ; au 24/12/2026 la dernière est la 1.19.0.) `tools/firecracker-bump.sh` change la version et les sha256, lance les tests dans l’ordre et écrit la durée de chaque étape. `docs/firecracker-upgrade.md` (tâche 4.1) décrit la procédure.

**Preuve** : Le script refuse une version mal formée et une version plus ancienne avec leur message, le dry-run annonce le changement (sha256 avec son préfixe) sans toucher au fichier. [La commande et ses 6 contrôles](roadmap/17-v1-0.md#175-écrire-le-script-de-montée-de-firecracker).

### 17.6 Faire et chronométrer une vraie montée

*2 h ; en option ; après 17.5*

(Option : utile quand une version de Firecracker plus récente que celle de l’étape 4 est publiée ; sans elle, `--rejouer` ne prouve que la procédure.) Un passage réel de `tools/firecracker-bump.sh` est fait sur la machine KVM, son journal est commité dans `docs/upgrades/` et `docs/firecracker-upgrade.md` annonce la durée relevée, moins de 3 h.

**Preuve** : Le journal contient les étapes obligatoires, aucune étape en échec, et un total de 180 minutes au plus. [La commande et ses 3 contrôles](roadmap/17-v1-0.md#176-faire-et-chronométrer-une-vraie-montée).

### 17.7 Faire travailler un agent une semaine

*2 h ; en option ; après 17.3, 17.4*

(Option : utile avant d’annoncer la v1.0 à d’autres, quand la liste de ce qui casse risque d’être écrite de mémoire.) Un agent de dev travaille une semaine sur un vrai dépôt avec fire2 par le serveur MCP, et `docs/usage-week.md` liste jour par jour ce qui a marché et ce qui a cassé, avec le commit qui répare chaque casse et le test qui l’accompagne.

**Preuve** : Le journal compte au moins 7 jours, au moins une casse notée et une corrigée, aucune référence n’est introuvable, chaque correction vient avec un test, et un journal de 2 jours sans autre défaut est refusé. [La commande et ses 6 contrôles](roadmap/17-v1-0.md#177-faire-travailler-un-agent-une-semaine).

### 17.8 Des erreurs JSON qui disent si on peut réessayer

*1 h 45 ; après 16.15*

Les erreurs de `http.go` et `auth_http.go` sont un JSON `{"error_code","message","retryable"}`, avec `Retry-After` quand le délai est connu, l’outil MCP lit ce JSON pour dire à l’agent s’il doit réessayer, et le client web affiche le `message`. Les routes ajoutées aux étapes 3 à 16 dans d’autres fichiers restent à la tâche en option 17.9.

**Preuve** : Les trois tests passent, et les trois erreurs réelles (corps invalide, sandbox inconnue, appel sans jeton) rendent un JSON avec leur code et `retryable=false`. [La commande et ses 5 contrôles](roadmap/17-v1-0.md#178-des-erreurs-json-qui-disent-si-on-peut-réessayer).

### 17.9 Passer les routes ajoutées au JSON d’erreur

*1 h ; en option ; après 17.8*

(Option : utile quand les routes ajoutées aux étapes 3 à 16 répondent encore en texte brut ; sans elle, ces erreurs restent hors du contrat de 17.8.) Plus aucun fichier du paquet `orchestrator` n’est dans `fichiersExclus`, et les 404 et 405 de chi rendent le même JSON.

**Preuve** : Les deux tests passent, `TestNoPlainHTTPError` journalise `exclus=0`, et une route inconnue rend 404 avec `not_found` et `retryable=false`. [La commande et ses 4 contrôles](roadmap/17-v1-0.md#179-passer-les-routes-ajoutées-au-json-derreur).

### 17.10 Rejouer une création sans en faire deux

*1 h 30 ; après 17.8*

`POST /api/sandboxes` accepte un en-tête `Idempotency-Key` : rejouer le même corps avec la même clé rend la sandbox déjà créée (200, en-tête `Idempotent-Replayed: true`) au lieu d’en créer une seconde, et la même clé avec un autre corps est refusée en 422.

**Preuve** : Les cas du contrat donnent leurs codes ; sur la pile d’essai, le premier appel crée (201), le rejeu rend la même sandbox (200), le même rejeu avec un autre corps est refusé en 422, et une seule sandbox existe. [La commande et ses 3 contrôles](roadmap/17-v1-0.md#1710-rejouer-une-création-sans-en-faire-deux).

### 17.11 Rafale, cycles et scénario dix fois

*2 h ; après 17.2, 17.4*

`make charge` lance sur ta pile d’essai 20 rafales de créations égales à la capacité du parc, chacune suivie d’une création de plus qui doit être refusée vite, 1000 cycles create / exec / delete et dix passages du scénario de l’étape 10. Il écrit un JSON daté dans `docs/mesures/charge/`, avec l’état de l’hôte avant et après.

**Preuve** : Le résumé passe sans VM ; 20 rafales ont chacune autant de créations que de places et toutes ont réussi ; la création de trop est refusée en 503 sans attendre ; 1000 cycles au moins ne laissent rien sur l’hôte, sans premier exec en 503 ; le scénario passe dix fois sur dix ; la machine est écrite. [La commande et ses 6 contrôles](roadmap/17-v1-0.md#1711-rafale-cycles-et-scénario-dix-fois).

### 17.12 Une heure pleine et le débit réseau

*2 h ; après 17.11*

`make charge-heure` garde pendant une heure autant de sandboxes qu’il y a de places, relève chaque minute celles qui répondent encore et les compteurs `oom_kill` de l’hôte et des invités, puis mesure le débit `iperf3` et l’aller-retour ajouté d’une sandbox `internet` vers une machine à toi. Le résultat va dans `docs/mesures/charge/heure/AAAA-MM-JJ-<commit>.json`.

**Preuve** : Les deux fonctions passent sans VM ; l’heure a gardé autant de sandboxes que de places pendant au moins 3600 s sans en perdre une et sans aucun `oom_kill` sur l’hôte ni dans les invités ; le débit `iperf3` et le temps d’aller-retour ajouté sont des nombres ; la machine est décrite. [La commande et ses 6 contrôles](roadmap/17-v1-0.md#1712-une-heure-pleine-et-le-débit-réseau).

### 17.13 Écrire la page de ce que fire2 n’est pas

*2 h ; après 17.3, 17.4, 17.11, 17.12, 17.8, 17.10*

`docs/NOT.md` dit ce que fire2 ne fait pas, puis passe en revue les 15 critères du niveau d’E2B : tenu (`met`), pas tenu (`not met`) ou hors périmètre (`out of scope`), chacun avec son chiffre ou son test. `tools/criteria-check.sh` refuse une page qui contredit le dernier JSON chaud ou froid de mesures, le dernier JSON de charge ou le dernier JSON de l’heure.

**Preuve** : La page couvre les 15 critères sans contradiction avec les quatre derniers JSON ni preuve introuvable, une page qui inverse le critère 1 est refusée, une page dont une preuve est un test qui n’existe pas aussi, et le README renvoie vers la page. [La commande et ses 5 contrôles](roadmap/17-v1-0.md#1713-écrire-la-page-de-ce-que-fire2-nest-pas).

### 17.14 Publier l’article et la release v1.0

*2 h ; démo de l’étape ; après 17.13, 17.8, 17.10*

Le tag `v1.0.0` et sa release GitHub existent avec leurs fichiers et leurs sha256, `CHANGELOG.md` et l’article `docs/article.md` sont écrits, et chaque durée de l’article est rendue depuis un JSON de `docs/mesures`.

**Preuve** : La release v1.0.0 est publiée avec des fichiers et un sha256, l’article se rend sans placeholder restant, le banc imprime les quatre durées, une sandbox répond puis disparaît, et l’hôte ne garde aucun résidu. [La commande et ses 9 contrôles](roadmap/17-v1-0.md#1714-publier-larticle-et-la-release-v10).

## Étape 18. Voir le port 3000

Aujourd’hui rien ne sert un port : `port` est tiré au hasard entre 10000 et 59999 (`defaultSandboxPort`, `http.go:635`), `preview_url` est recopié tel que le client l’envoie (`http.go:193`) et aucun code ne route du trafic vers la VM. Un agent qui lance `npm run dev` dans la sandbox ne peut donc pas montrer le résultat à un humain. L’étape vient après la sortie sur Internet (étape 7) et les processus de fond (étape 8), car un aperçu suppose un serveur qui tourne en fond. Elle est à la carte : l’agent de dev s’en passe avec `curl localhost:3000` dans la VM.

**À la fin** : fire2 sert le port d’un serveur lancé dans une sandbox à une adresse `<port>-<id>.<domaine>`, derrière un jeton, même avec `network: off`, avec un plafond de tunnels par sandbox, et la console l’affiche.

**La démo** : Dans une sandbox sans réseau, `npm run dev` (`node --watch server.js`) écoute sur 127.0.0.1:3000. Dans la console, « Open » ouvre `3000-<id>.<domaine>` avec son jeton : la page répond. La même adresse sans jeton répond `401`. Modifie `server.js` dans la VM : `--watch` relance le serveur, et un rechargement montre le changement.

**Si tu t’arrêtes ici** : Après la tâche 18.8 (qui suit 18.7, le plafond de tunnels), un aperçu marche par `curl` avec un jeton, pour une page ou une API, et le worker borne les tunnels par sandbox ; la tâche 18.9 durcit le jeton, 18.11 affiche l’aperçu dans la console ; 18.10 (en option) ajoute le WebSocket et rend le plafond réglable.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/18-ports.md](roadmap/18-ports.md).

### 18.1 Écrire le nom d’hôte et le jeton

*1 h 15 ; après 7.9, 8.14, 9.14*

Un paquet `internal/packages/preview` sait lire `<port>-<id>.<domaine>` et le fabriquer, signer un jeton (sandbox, port, expiration) et le vérifier, et le prouve par des tests.

**Preuve** : Les trois tests passent, sans `SKIP`, et le paquet se termine par `ok`. [La commande et ses 5 contrôles](roadmap/18-ports.md#181-écrire-le-nom-dhôte-et-le-jeton).

### 18.2 Un tunnel TCP dans l’agent

*1 h 30 ; après 9.14*

L’agent de la VM écoute sur un second port vsock, ouvre `127.0.0.1:<port>` dans la VM quand l’hôte le demande et copie les octets dans les deux sens. Un serveur lié à `127.0.0.1` est joignable depuis l’hôte, sans réseau.

**Preuve** : Les quatre tests de l’agent passent, la page de la VM arrive par le tunnel, un port fermé et une cible hors de la boucle locale reçoivent `ERR`. [La commande et ses 5 contrôles](roadmap/18-ports.md#182-un-tunnel-tcp-dans-lagent).

### 18.3 Ouvrir un port de la VM depuis le worker

*1 h 15 ; après 18.2*

`DialPort` existe dans `runtime`, dans le manager et dans `WorkerService` : il rend un `net.Conn` vers un port de la boucle locale de la VM, avec les mêmes refus que l’`exec`.

**Preuve** : Les deux tests passent et le dépôt, ses tests et le banc de divergence compilent. [La commande et ses 4 contrôles](roadmap/18-ports.md#183-ouvrir-un-port-de-la-vm-depuis-le-worker).

### 18.4 Relayer un port par un appel gRPC en flux

*1 h 30 ; après 18.3*

Le worker offre un appel gRPC en flux, `TunnelPort` : on lui donne une sandbox et un port, il relaie les octets dans les deux sens, derrière le jeton du worker.

**Preuve** : Les deux tests passent et tout le dépôt et le banc de divergence compilent avec le code généré. [La commande et ses 4 contrôles](roadmap/18-ports.md#184-relayer-un-port-par-un-appel-grpc-en-flux).

### 18.5 Rendre vrais port, preview_url et jeton

*1 h 30 ; après 18.1*

Créer une sandbox donne un `port` choisi (3000 par défaut, borné) et une `preview_url` calculée par l’API. `GET /api/sandboxes/{id}/preview?port=N` rend, au propriétaire seul, l’adresse de l’aperçu avec son jeton.

**Preuve** : `port` vaut 3000 sans demande, `preview_url` suit la forme `<port>-<id>.<domaine>`, la valeur du client est ignorée, deux ports hors borne reçoivent `400` et le lien du propriétaire porte le jeton. [La commande et ses 5 contrôles](roadmap/18-ports.md#185-rendre-vrais-port-preview_url-et-jeton).

### 18.6 Écrire le proxy d’aperçu

*1 h 45 ; après 18.1*

`preview.NewHandler` relaie une requête d’aperçu vers un `Dialer` : codes d’erreur, `Host` réécrit, jeton vérifié avant le `Resolver`, plus un adaptateur `net.Conn` autour d’un flux. Tout est prouvé par des tests, sans base ni VM.

**Preuve** : Les cinq tests passent, sans `SKIP`, et le paquet se termine par `ok`. [La commande et ses 6 contrôles](roadmap/18-ports.md#186-écrire-le-proxy-daperçu).

### 18.7 Plafonner les tunnels par sandbox

*1 h ; après 18.4, 18.6*

Le worker refuse au-delà de 64 tunnels ouverts par sandbox (plafond fixe écrit en dur) et rend sa place à la fermeture ; le proxy traduit `preview.ErrTooManyTunnels` en `429`. Tout est prouvé par des tests, sans VM.

**Preuve** : Les deux tests passent, sans `SKIP`. [La commande et ses 3 contrôles](roadmap/18-ports.md#187-plafonner-les-tunnels-par-sandbox).

### 18.8 Brancher le proxy sur le worker

*1 h 30 ; après 18.4, 18.5, 18.6, 18.7*

Une requête dont l’hôte est `<port>-<id>.<domaine>` arrive à l’API, est reconnue par son jeton, suit `sandboxes.worker_id` jusqu’au worker, traverse le tunnel et rend la réponse du serveur de la VM.

**Preuve** : La page de la VM arrive avec `200` quand le jeton est là, la même adresse sans jeton reçoit `401`, un port fermé reçoit `502` avec une phrase claire, et la sandbox n’a pas Internet. [La commande et ses 4 contrôles](roadmap/18-ports.md#188-brancher-le-proxy-sur-le-worker).

### 18.9 Exiger le jeton sur chaque aperçu

*1 h 30 ; après 18.8*

Aucune requête d’aperçu n’atteint la VM sans un jeton valide, le jeton ne voyage pas jusqu’au serveur de la VM, et un navigateur le garde dans un cookie pendant que l’adresse le perd.

**Preuve** : Les trois tests passent, les cinq refus donnent la même réponse, le jeton de l’adresse devient un cookie `HttpOnly`, et le serveur de la VM ne voit jamais le jeton mais voit son propre cookie. [La commande et ses 5 contrôles](roadmap/18-ports.md#189-exiger-le-jeton-sur-chaque-aperçu).

### 18.10 WebSocket et plafond réglable

*1 h 30 ; en option ; après 18.8, 18.7*

L’aperçu laisse passer un WebSocket et un flux d’événements sans les retarder, et le plafond de tunnels de 18.7 se règle par `FIRE2_TUNNEL_MAX` (utile quand un serveur de développement recharge sa page à chaud, ou quand 64 tunnels par sandbox ne suffisent pas).

**Preuve** : Les trois tests passent. Cette tâche se prouve par des tests ; le WebSocket de bout en bout (VM, vsock, worker, API) n’est pas vérifié ici sur une VM. [La commande et ses 5 contrôles](roadmap/18-ports.md#1810-websocket-et-plafond-réglable).

### 18.11 Afficher l’aperçu dans la console

*1 h 45 ; démo de l’étape ; après 18.9*

La console ouvre l’aperçu d’une sandbox en un clic, dans un onglet ou dans un cadre de la page, et la démo de l’étape passe de bout en bout.

**Preuve** : La page de `npm run dev` répond, change après modification de `server.js`, et la même adresse sans jeton reçoit `401`. La console se construit sans erreur de type, porte `previewLink` et `window.open`, et rien ne reste sur l’hôte. Colonne et cadre : à cliquer toi-même (non vérifié ici). `node --watch` demande Node 18.11 ou plus (non vérifié sur une VM). [La commande et ses 5 contrôles](roadmap/18-ports.md#1811-afficher-laperçu-dans-la-console).

## Étape 19. Une liste de domaines

Signal pour la prendre : une demande réelle de liste de domaines autorisés, et alors seulement pour les sandbox qui la demandent (un agent qui travaille sur son propre code s’en passe avec `network: off`). Une sandbox `internet` (étape 7) atteint tout ce que les refus de l’étape 6 n’interdisent pas : `npm ci` marche, mais un code hostile envoie aussi ce qu’il lit vers n’importe quel domaine. Cette étape borne la sortie par une liste de noms, que la sandbox garde si le worker redémarre. Le journal des refus, les contournements mesurés et le coffre de secrets sont en option.

**À la fin** : fire2 laisse une sandbox joindre seulement les domaines d’une liste (`allow_domains`, avec des préréglages npm, PyPI et GitHub) et garde cette liste quand le worker redémarre ; le journal des refus, les contournements mesurés et le coffre qui pose un secret sur les appels de la VM sont en option.

**La démo** : Dans une sandbox créée avec `allow_domains` à `@npm` et `@github`, `npm ci` et `git clone` réussissent, `example.org` ne se résout pas, `169.254.169.254` reste fermée, et `f2 clean` ne laisse ni netns, ni écouteur, ni règle.

**Si tu t’arrêtes ici** : Après la tâche 19.7, la liste de domaines marche et survit à un redémarrage du worker, et la démo 19.14 le montre avec `npm ci` ; le journal des refus (19.6), les contournements (19.8) et le coffre (19.9 à 19.13) s’ajoutent à la demande.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/19-domaines.md](roadmap/19-domaines.md).

### 19.1 Valider une liste de noms de domaines

*1 h 15 ; après 7.9, 10.16*

Le paquet `internal/packages/egress` valide une liste de noms et de préréglages (`@npm`, `@pypi`, `@github`), la rend normalisée et étendue, et dit si un nom y figure. Un nom mal formé ou un joker trop large est refusé.

**Preuve** : Les trois tests passent et le paquet se termine par `ok`. [La commande et ses 3 contrôles](roadmap/19-domaines.md#191-valider-une-liste-de-noms-de-domaines).

### 19.2 Le champ allow_domains, de l’API à la base

*1 h 30 ; après 19.1*

`POST /api/sandboxes` accepte `allow_domains`, l’écrit normalisé et étendu en base et le rend dans `GET`. Une liste mal formée ou sans `network: internet` reçoit `400`. `docs/egress.md` compare deux voies de filtrage et en recommande une.

**Preuve** : La liste relue est étendue, normalisée et triée, les trois demandes mal formées reçoivent `400`, et `docs/egress.md` porte les deux voies. [La commande et ses 3 contrôles](roadmap/19-domaines.md#192-le-champ-allow_domains-de-lapi-à-la-base).

### 19.3 Un résolveur qui ne répond qu’aux noms permis

*1 h 45 ; après 19.1*

Un paquet `internal/packages/egress/resolver` répond aux requêtes DNS d’une sandbox : un nom de la liste est résolu en amont et rendu, tout autre nom reçoit `NXDOMAIN`, une réponse qui contient une adresse privée est refusée, et chaque refus est noté. Il ne touche pas encore au pare-feu.

**Preuve** : Les cinq tests passent, sans `SKIP`, et le paquet se termine par `ok`. [La commande et ses 3 contrôles](roadmap/19-domaines.md#193-un-résolveur-qui-ne-répond-quaux-noms-permis).

### 19.4 Rendre les règles nft et passer la liste au worker

*1 h 45 ; après 19.2*

Le worker reçoit `allow_domains` à la création, et `vmnet` rend pour une sandbox filtrée les règles du netns (ensemble d’adresses à bail, port 53 accepté vers le résolveur, redirection de `172.30.0.1:53`) et celles de l’hôte (une exception par slot pour ce port). Rien n’est encore posé : 19.5 le fait.

**Preuve** : Les cinq tests passent, sans `SKIP`. [La commande et ses 2 contrôles](roadmap/19-domaines.md#194-rendre-les-règles-nft-et-passer-la-liste-au-worker).

### 19.5 Démarrer le résolveur et filtrer une vraie sandbox

*1 h 45 ; après 19.3, 19.4*

Une sandbox créée avec `allow_domains` n’atteint que les noms de la liste : le résolveur écoute sur l’adresse hôte de son veth, chaque réponse ajoute ses adresses à l’ensemble du netns avec un bail, son `/etc/resolv.conf` ne contient que `172.30.0.1`, et tout le reste reste refusé. `npm` atteint son registre avec `@npm`, `example.org` échoue.

**Preuve** : Les trois tests passent. Le `resolv.conf` ne contient que `172.30.0.1`, le registre npm répond `200`, `example.org` ne se résout pas (code `6` de curl) et l’ensemble du netns porte au moins un élément avec un bail. [La commande et ses 7 contrôles](roadmap/19-domaines.md#195-démarrer-le-résolveur-et-filtrer-une-vraie-sandbox).

### 19.6 Un journal des refus lu par l’API et par MCP

*1 h 45 ; en option ; après 19.5*

Chaque refus du résolveur est noté, agrégé par nom et borné en mémoire. `GET /api/sandboxes/{id}/egress` rend `allow_domains` et les noms refusés, et l’outil MCP `sandbox_egress` les rend à l’agent. Option, utile quand un agent doit comprendre pourquoi un téléchargement échoue : sans elle, il ne voit que « could not resolve host » et les lignes `slog` du worker.

**Preuve** : Les quatre tests passent. L’API rend la liste et les deux noms refusés, avec un compte d’au moins 1 pour `example.org`. [La commande et ses 5 contrôles](roadmap/19-domaines.md#196-un-journal-des-refus-lu-par-lapi-et-par-mcp).

### 19.7 Garder la liste après un redémarrage

*1 h 15 ; après 19.5*

Le worker écrit la liste de chaque sandbox filtrée dans son dossier. Après un `kill -9` du worker, la sandbox filtrée garde son filtre et son DNS.

**Preuve** : Les trois tests passent, le worker revient `active`, et le filtre tient avant comme après son redémarrage : le nom de la liste passe, un autre nom ne se résout pas. [La commande et ses 5 contrôles](roadmap/19-domaines.md#197-garder-la-liste-après-un-redémarrage).

### 19.8 Rejouer les contournements connus

*1 h 30 ; en option ; après 19.7*

`test/egress/bypass.sh` tente, depuis une sandbox filtrée, un nom hors liste et six contournements, et imprime une ligne `contournement=<nom> resultat=bloque|passe` pour chacun. Le nom hors liste et cinq contournements sont bloqués ; le sixième, le SNI menteur sur une adresse autorisée, passe, et `docs/egress.md` le dit. Option, à faire avant d’ouvrir une sandbox `internet` à du code qu’on ne connaît pas.

**Preuve** : Une ligne `reference` qui passe, puis six lignes `bloque` (le nom hors liste, le DNS direct, le port 853, le DoH, l’adresse littérale, l’IPv6) et une ligne `sni_menteur` qui passe. [La commande et ses 5 contrôles](roadmap/19-domaines.md#198-rejouer-les-contournements-connus).

### 19.9 Un coffre qui ne rend jamais la valeur

*1 h 30 ; en option ; après 10.16*

L’orchestrateur garde des secrets nommés par utilisateur, chiffrés dans Postgres : `PUT /api/vault/{name}` les écrit, `GET /api/vault` liste les noms, `DELETE /api/vault/{name}` les retire, et aucune route ne rend la valeur. Option, utile quand un agent doit appeler une API sans voir la clé.

**Preuve** : Les huit tests passent. L’écriture répond `204`, le nom se liste sans la valeur, aucune route ne relit le secret, un nom mal formé répond `400` et le retrait le fait disparaître. [La commande et ses 6 contrôles](roadmap/19-domaines.md#199-un-coffre-qui-ne-rend-jamais-la-valeur).

### 19.10 Valider les règles de coffre d’une sandbox

*1 h 30 ; en option ; après 19.2, 19.9*

`POST /api/sandboxes` accepte `vault`, une liste de règles `{secret, domain, header, prefix, ttl}`. L’API refuse ce qui n’est pas borné, garde les règles sans valeur et les rend dans `GET`. Option, utile quand un agent doit appeler une API sans voir la clé.

**Preuve** : Le test passe. Trois règles mal bornées reçoivent `400`, une règle valide est relue sans valeur dans `GET`. [La commande et ses 5 contrôles](roadmap/19-domaines.md#1910-valider-les-règles-de-coffre-dune-sandbox).

### 19.11 Résoudre une règle de coffre par gRPC

*1 h 30 ; en option ; après 19.6, 19.7, 19.10*

Le worker reçoit les règles sans valeur et les écrit dans `egress.json` ; l’orchestrateur remet la valeur d’une règle valide au seul worker qui héberge la sandbox, par `ResolveVaultRule`. `GET /egress` montre les règles que le worker connaît. Option, utile quand un agent doit appeler une API sans voir la clé.

**Preuve** : Les deux tests passent. Le worker connaît le domaine de la règle, et la valeur n’est pas dans sa réponse. [La commande et ses 4 contrôles](roadmap/19-domaines.md#1911-résoudre-une-règle-de-coffre-par-grpc).

### 19.12 Un proxy qui pose l’en-tête, testé sans VM

*1 h 30 ; en option ; après 19.11*

Le paquet `internal/packages/vault` contient un proxy HTTP : il lit le domaine dans le premier segment du chemin, vérifie la règle, obtient la valeur d’un `Resolver`, pose l’en-tête (en écrasant celui du client), appelle le domaine en HTTPS et rend la réponse en y remplaçant la valeur par `[fire2-redacted]`. Option, utile quand un agent doit appeler une API sans voir la clé.

**Preuve** : Les sept tests passent, sans `SKIP`, et le paquet se termine par `ok`. [La commande et ses 3 contrôles](roadmap/19-domaines.md#1912-un-proxy-qui-pose-len-tête-testé-sans-vm).

### 19.13 Poser le proxy dans le netns de la VM

*1 h 30 ; en option ; après 19.5, 19.6, 19.7, 19.12*

La VM appelle `http://198.51.100.1:7110/<domaine>/<chemin>`. Un écouteur du worker, lié à l’adresse hôte du veth de cette VM, sert le proxy de 19.12 avec les règles de la sandbox. La valeur n’est jamais écrite sur disque ni dans la VM, et chaque appel entre dans le journal. Option, utile quand un agent doit appeler une API sans voir la clé.

**Preuve** : Les deux tests passent. L’appel authentifié réussit, le service ne voit que la valeur du coffre (la VM lit `[fire2-redacted]`, jamais la valeur), aucun fichier de la VM ne la contient, un autre domaine reçoit `403` et un autre port de la même adresse est fermé. [La commande et ses 6 contrôles](roadmap/19-domaines.md#1913-poser-le-proxy-dans-le-netns-de-la-vm).

### 19.14 Démo : npm ci passe, example.org échoue

*1 h 30 ; démo de l’étape ; après 19.7*

Une sandbox créée avec `["@npm", "@github"]` fait un `npm ci` et un `git clone` qui réussissent, échoue sur `example.org`, garde les refus de l’étape 6 en place, puis tout est supprimé avec `residu=0` et sans écouteur de plus.

**Preuve** : `liste_ok` et `hors_liste_bloque` valent `oui`, la médiane de `npm ci` avec la liste est imprimée, `residu=0` et aucun écouteur de plus sur l’hôte après la suppression. [La commande et ses 4 contrôles](roadmap/19-domaines.md#1914-démo--npm-ci-passe-exampleorg-échoue).

## Étape 20. Des snapshots qui voyagent

Un snapshot de fire2 (étapes 13 à 15) est un fichier mémoire complet de la taille de la RAM de l’invité, 256 Mio au plus (`worker/monitoring.go:47`), rangé sur le disque du worker qui l’a produit, avec un volume dm-thin d’un pool local (`thin/pool.go:111`). Une sandbox en pause ne survit donc pas à la perte de sa machine. Hypothèse non mesurée ici : les snapshots gagnent peu sur la création d’une sandbox de 256 Mio (les chiffres de l’étape 14 le diront) ; leur valeur est la pause, le fork et le déplacement, et cette étape ne se justifie que si les mesures de l’étape 14 et celles de 20.1 le montrent. Les pages à la demande, les différentiels et la mémoire partagée (20.2 à 20.5) sont en option : elles servent seulement si 20.1 montre que la taille ou le temps de copie gêne.

**À la fin** : fire2 reprend une sandbox en pause sur une autre machine depuis un stockage S3 chiffré, y compris quand la machine d’origine est perdue, si 20.1 conclut à continuer (sinon l’étape se ferme sur ses mesures) ; les pages à la demande, les snapshots différentiels et la mémoire partagée entre clones restent en option.

**La démo** : Une sandbox avec un compteur et un secret en mémoire est mise en pause sur la machine 1. Le stockage ne contient pas le secret en clair. La reprise se fait sur la machine 2, le compteur repart de sa valeur et il ne reste rien sur aucune des deux machines, et le stockage est vide, une fois la sandbox supprimée.

**Si tu t’arrêtes ici** : Si 20.1 conclut à arrêter : le dépôt garde `lieux.sh`, trois chiffres et une page de décision, et 20.6 à 20.13 ne se font pas. Après 20.10 : un snapshot avec mémoire se reprend sur une autre machine depuis un stockage S3, sans chiffrement ; le worker refuse alors tout stockage hors du réseau privé (20.8). Après 20.12 : le stockage est chiffré et ce refus tombe. Les tâches 20.2 à 20.5 ne sont pas nécessaires pour y arriver.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/20-voyage.md](roadmap/20-voyage.md).

### 20.1 Mesurer la mémoire touchée, puis décider

*1 h 15 ; après 15.17, 16.15*

Un script `test/snapshots/lieux.sh` donne les chemins des fichiers d’un snapshot sur un worker, trois chiffres sont mesurés (taille réelle de la mémoire, part touchée après reprise, blocs du volume disque d’un clone) et `docs/decisions/snapshots-legers.md` dit en une ligne si tu continues l’étape ou si tu t’arrêtes là.

**Preuve** : Un snapshot est prêt avec un identifiant thin, le fichier mémoire a une taille réelle non nulle, le volume du clone a des blocs écrits, un clone restauré montre une part de mémoire touchée entre 1 et 100 %, et ta décision écrite est `continuer` ou `arreter` avec une raison, à côté de ta prédiction. [La commande et ses 5 contrôles](roadmap/20-voyage.md#201-mesurer-la-mémoire-touchée-puis-décider).

### 20.2 Servir des pages à la main avec userfaultfd

*2 h ; en option ; à coder seul ; après 20.1*

Un petit programme hors de fire2, dans `/var/tmp/uffd-essai` sur la machine KVM, fournit lui-même le contenu des pages d’une plage de mémoire à mesure qu’on les touche, compte les fautes qu’il sert, et montre ce qui arrive au lecteur quand le handler s’arrête (option : utile si 20.1 montre que la copie du fichier mémoire coûte cher devant la part touchée).

**Preuve** : Chaque page touchée a coûté exactement une faute servie, le contenu lu est celui que le handler a fourni, et avec le handler arrêté le processus est encore là cinq secondes plus tard, endormi, sans erreur : c’est `ps` qui le dit, pas le programme. [La commande et ses 5 contrôles](roadmap/20-voyage.md#202-servir-des-pages-à-la-main-avec-userfaultfd).

### 20.3 Un checkpoint différentiel, creux sur disque

*1 h 15 ; en option ; à coder seul ; après 20.1*

Un checkpoint peut déclarer un snapshot parent (`base`) : il écrit alors un fichier mémoire creux qui ne contient que les pages modifiées depuis ce parent, et la suite de `lieux.sh` le mesure. Un `base` périmé est refusé (409) avec un message qui le dit (option : utile si 20.1 montre que la taille d’un checkpoint gêne).

**Preuve** : Les deux snapshots sont prêts, la taille réelle du différentiel est inférieure à la moitié de la RAM de l’invité, et un second checkpoint sur le parent périmé est refusé en 409 avec un message qui cite `base`. [La commande et ses 5 contrôles](roadmap/20-voyage.md#203-un-checkpoint-différentiel-creux-sur-disque).

### 20.4 Reprendre un snapshot fils depuis son parent

*1 h 30 ; en option ; à coder seul ; après 20.3*

Une sandbox créée depuis un snapshot fils démarre avec la mémoire exacte d’avant : le worker construit un fichier mémoire complet (`fusion=` dans `lieux.sh`) à partir du fils et de son parent, et le fichier du parent reste identique octet pour octet. Cette tâche en option devient utile dès que tu gardes des checkpoints différentiels (20.3).

**Preuve** : Le test de fusion passe, le clone du fils relit la même empreinte pour le fichier écrit et pour celui remis à zéro, `fusion=` désigne un fichier complet distinct du différentiel, et le fichier du parent a la même empreinte avant et après. [La commande et ses 4 contrôles](roadmap/20-voyage.md#204-reprendre-un-snapshot-fils-depuis-son-parent).

### 20.5 Un seul fichier mémoire pour plusieurs clones

*1 h 30 ; en option ; à coder seul ; après 20.4*

Quatre clones d’un même snapshot lisent le même inode, en lecture seule, chacun avec sa copie privée des pages qu’il écrit. Aucun clone ne peut écrire dans ce fichier, même en prenant lui-même un snapshot (option : utile dès que plusieurs clones d’un même snapshot tournent ensemble).

**Preuve** : Quatre clones répondent, ils mappent un seul inode, celui du snapshot, sous quatre uid différents, avec une mémoire privée totale bien inférieure à 4 fois 256 Mio. Le fichier appartient à root sans droit d’écriture pour le groupe ni les autres, une écriture sous l’uid d’un clone est refusée, et un checkpoint de clone, écrit ailleurs, laisse l’empreinte intacte. [La commande et ses 5 contrôles](roadmap/20-voyage.md#205-un-seul-fichier-mémoire-pour-plusieurs-clones).

### 20.6 Envoyer la mémoire et l’état vers un stockage

*1 h 45 ; à coder seul ; après 20.1*

Après un checkpoint ou une pause, le worker envoie la mémoire et l’état vers un stockage (une version dossier d’abord) ; l’API dit `partiel` quand ces deux objets sont arrivés, et l’empreinte sha256 de chacun, relue depuis le stockage, est celle du fichier local.

**Preuve** : Les deux tests passent, l’API dit `stockage=partiel` pour un checkpoint et pour une pause, deux objets sont listés, et les empreintes relues dans le stockage, fichier local écarté, valent celles des fichiers locaux. Après la pause, la copie locale est encore là. [La commande et ses 5 contrôles](roadmap/20-voyage.md#206-envoyer-la-mémoire-et-létat-vers-un-stockage).

### 20.7 Envoyer le volume disque du snapshot

*1 h 45 ; à coder seul ; après 20.6*

Le worker envoie aussi le volume disque du checkpoint (ou de la sandbox en pause), en le lisant sans le laisser activé ; l’API dit `partage` seulement quand mémoire, état et disque sont arrivés, et chaque empreinte relue dans le stockage est celle de la ligne `snapshots`.

**Preuve** : Le test d’activation passe, l’API dit `stockage=partage`, trois objets sont listés, les trois empreintes relues valent celles de la base, et `f2 inv` ne voit aucun volume `fire2-sb-` de plus. [La commande et ses 5 contrôles](roadmap/20-voyage.md#207-envoyer-le-volume-disque-du-snapshot).

### 20.8 Brancher un stockage S3

*1 h 30 ; à coder seul ; après 20.7*

Le `Store` a une version S3 qui parle à MinIO ; le worker l’utilise quand `FIRE2_SNAPSHOT_STORE` vaut `s3:<bucket>`, il refuse de démarrer si l’adresse du stockage sort du réseau privé (tant que rien n’est chiffré), et l’envoi de 20.7 marche à l’identique contre ce stockage.

**Preuve** : Le test S3 passe sans être sauté, le worker dit `type=s3`, l’API dit `stockage=partage`, au moins trois objets sont listés et les trois empreintes relues dans le bucket valent celles de la base. [La commande et ses 6 contrôles](roadmap/20-voyage.md#208-brancher-un-stockage-s3).

### 20.9 Refuser ou choisir une machine pour une reprise

*1 h 45 ; à coder seul ; après 20.1*

L’empreinte de compatibilité d’un snapshot et celle d’un worker comptent cinq champs, avec les noms de 15.3 (`cpu_model`, `fc_version`, `state_format`, `host_kernel`, `xsave`) ; un refus nomme le champ qui diffère avec les deux valeurs, un noyau d’hôte différent refuse la reprise, et `PlaceResume` accepte un `worker` explicite parmi les machines compatibles.

**Preuve** : Le test passe et nomme les cinq champs, chacun dans son propre refus, et accepte le cas d’une mineure de format plus récente. [La commande et ses 4 contrôles](roadmap/20-voyage.md#209-refuser-ou-choisir-une-machine-pour-une-reprise).

### 20.10 Reprendre un snapshot sur l’autre machine

*2 h ; à coder seul ; après 20.8, 20.9*

Une sandbox créée avec `from` et `worker` sur la machine 2 récupère son snapshot avec mémoire dans le stockage, vérifie les empreintes, recrée son volume, démarre, et son compteur continue ; la machine 1 reste le détenteur du snapshot, et une copie de cache n’est jamais retirée comme orpheline.

**Preuve** : Le test de la copie de cache passe. Le fichier mémoire est absent de la machine 2 avant la création, présent après, avec le même sha256. Le clone tourne sur le worker 2 et son compteur continue. Un clone d’une origine `off`, supprimée entre-temps, démarre sur la machine 2 et reste fermé. [La commande et ses 6 contrôles](roadmap/20-voyage.md#2010-reprendre-un-snapshot-sur-lautre-machine).

### 20.11 Supprimer un snapshot sans casser ses dépendants

*1 h 15 ; à coder seul ; après 20.10*

`DELETE /api/snapshots/{id}` refuse (409) tant qu’un clone vivant s’appuie sur ce snapshot, puis, quand plus rien ne s’en sert, retire les objets du stockage, les fichiers locaux, les copies de cache des autres machines et le volume disque, et peut être rejoué après un crash.

**Preuve** : Le test des références passe, les objets et les fichiers existent avant, la suppression est refusée en 409 tant qu’un clone vit, puis acceptées, et il ne reste ni objet dans le stockage, ni fichier sur les deux machines, ni ressource sur la machine 1. [La commande et ses 5 contrôles](roadmap/20-voyage.md#2011-supprimer-un-snapshot-sans-casser-ses-dépendants).

### 20.12 Chiffrer les snapshots dans le stockage

*2 h ; à coder seul ; après 20.10*

Ce que le worker envoie au stockage est chiffré avec une clé qui n’y est jamais, la clé de données voyage de façon sûre d’un worker à l’autre, un octet modifié dans un objet fait refuser la reprise, et la reprise depuis le stockage chiffré marche toujours.

**Preuve** : Les deux tests passent, la chaîne tirée au hasard est trouvée dans le fichier mémoire local mais pas dans l’objet du stockage, qui pèse bien la mémoire entière, et un clone repris sur la machine 2 depuis le stockage a encore le processus qui la portait. [La commande et ses 5 contrôles](roadmap/20-voyage.md#2012-chiffrer-les-snapshots-dans-le-stockage).

### 20.13 Pause sur une machine, reprise sur l’autre

*2 h ; démo de l’étape ; à coder seul ; après 20.11, 20.12*

Quand le worker qui détient une pause est perdu, l’orchestrateur reprend la sandbox sur un autre worker compatible depuis le stockage chiffré (scénario du banc), et la démo reprend sur la machine 2 une sandbox mise en pause sur la machine 1, compteur intact.

**Preuve** : Le scénario du banc passe, la sandbox est en pause avec sa VM arrêtée sur la machine 1, le stockage a une mémoire entière sans le secret en clair, la reprise la place sur la machine 2 sur ordre, son compteur avance depuis sa valeur d’avant la pause, et rien ne reste sur les deux machines ni dans le stockage. [La commande et ses 6 contrôles](roadmap/20-voyage.md#2013-pause-sur-une-machine-reprise-sur-lautre).

## Étape 21. Parler le SDK d’E2B

Aujourd’hui un programme écrit pour le SDK d’E2B (la bibliothèque que ses clients importent en js ou en Python) ne peut pas parler à fire2. L’API de fire2 s’appelle `POST /api/sandboxes` avec un jeton Bearer (`http.go:52`, `auth_http.go:129`), alors que le SDK appelle `POST /v2/sandboxes` avec `X-API-Key`, puis parle à un second serveur, `envd`, pour les commandes et les fichiers. L’étape vient après les clés d’API (étape 3), les fichiers (étape 10) et les aperçus (étape 18), dont elle réutilise le tunnel pour atteindre `envd`. Elle est à la carte, mais elle suppose l’étape 18. Claude Code et Codex n’utilisent pas ce SDK : elle ne sert que si au moins une personne veut vraiment le SDK E2B tel quel, par exemple un harnais pour agents qu’elle ne veut pas réécrire (recherche 82, section 2 : sans cette demande, ne la prends pas). Cette demande est la première décision, au pas 1 de 21.1.

**À la fin** : fire2 fait tourner, avec deux adresses et une clé pour seul changement, un programme écrit pour le SDK E2B 2.68.0 en js (créer, lister, prolonger et tuer une sandbox, lancer des commandes, lire et écrire des fichiers) ; le SDK Python tient l’exemple de démarrage seulement, avec la liste publique de ce qui n’est pas couvert.

**La démo** : Avec `E2B_API_URL`, `E2B_SANDBOX_URL` et `E2B_API_KEY` posés, l’exemple de démarrage du SDK js (copié du README, sans changement) puis le même en Python affichent `Hello from E2B!` depuis une sandbox fire2, une mauvaise clé est refusée, et tout est supprimé (`residu=0`).

**Si tu t’arrêtes ici** : Après la tâche 21.9, le vrai SDK js crée une sandbox fire2 et y lance une commande ; la tâche 21.10 ajoute le code de sortie, l’utilisateur et la commande longue, puis 21.14 publie ce qui n’est pas couvert et joue l’exemple de démarrage ; les tâches 21.11, 21.12 et 21.13 (en option) rejouent douze cas du SDK, d’abord à la main puis en CI sans VM. Si 21.3 décide `translate`, fais 21.4 à 21.6 puis arrête-toi : la capacité de cette étape n’est alors pas livrée (pas de commandes ni de fichiers), et une étape de traduction, à écrire à ce moment-là, remplace 21.7 à 21.14.

Pas à pas, commandes de preuve, liens dans le code, notions et indices : [roadmap/21-sdk.md](roadmap/21-sdk.md).

### 21.1 Voir le SDK appeler l’API

*1 h ; après 10.16, 18.11*

Un dossier `test/e2bsdk/` épingle le SDK js 2.68.0, un faux serveur note la requête de `Sandbox.create()`, et le SDK refuse d’en envoyer une sans clé.

**Preuve** : La ligne `dependencies` est épinglée, le SDK installé est le 2.68.0, la création passe par `POST /v2/sandboxes` avec la clé, et sans clé le SDK lève une erreur sans rien envoyer. [La commande et ses 4 contrôles](roadmap/21-sdk.md#211-voir-le-sdk-appeler-lapi).

### 21.2 Relever les neuf appels et leurs routes

*1 h 15 ; après 21.1*

`releve.mjs` rejoue neuf appels du SDK contre un faux serveur qui parle Connect, et les routes réellement appelées sont écrites dans `test/e2bsdk/routes.txt`.

**Preuve** : La ligne `dependencies` est épinglée, le SDK installé est le 2.68.0, au moins neuf routes sont relevées (cinq sur l’API, quatre sur `envd`), la clé est sur chaque appel API, l’identifiant et le port sur chaque appel `envd`, un SDK sans clé n’envoie rien, et `routes.txt` est à jour. [La commande et ses 5 contrôles](roadmap/21-sdk.md#212-relever-les-neuf-appels-et-leurs-routes).

### 21.3 Essayer le vrai envd et trancher

*2 h ; après 21.2*

Le binaire `envd` 0.14.0, vérifié par sa somme, tourne dans une sandbox, répond par le tunnel d’aperçu, écrit un fichier, et ses mesures au repos sont écrites dans `docs/decisions/e2b-envd.md` avec une décision : embarquer ou traduire.

**Preuve** : Le binaire a la somme du lock et affiche sa version, `/health` répond `204` par l’aperçu et `401` sans jeton, le fichier envoyé est relu, la mémoire et le CPU au repos sont imprimés, et la page de décision contient une décision et ses trois lignes de mesure. [La commande et ses 5 contrôles](roadmap/21-sdk.md#213-essayer-le-vrai-envd-et-trancher).

### 21.4 Écrire les identifiants, le jeton et les erreurs

*1 h 15 ; après 21.3*

Le paquet `internal/packages/e2bcompat/` convertit un UUID en identifiant de 32 hexadécimaux, calcule le jeton d’accès par HMAC et écrit les erreurs au format du SDK : quatre tests le prouvent, sans serveur.

**Preuve** : Les quatre tests passent, le paquet se termine par `ok` et la constante `EnvdVersion` égale la version du lock. [La commande et ses 4 contrôles](roadmap/21-sdk.md#214-écrire-les-identifiants-le-jeton-et-les-erreurs).

### 21.5 Créer et tuer avec une clé d’API

*1 h 45 ; après 21.4*

Le SDK fait `Sandbox.create()` et `kill()` contre un nouveau binaire `cmd/fire2-e2b` : il reçoit la clé dans `X-API-KEY`, la transmet à l’API native, et rend un identifiant de 32 hexadécimaux et un jeton d’accès ; les champs de création que fire2 ne sait pas tenir sont refusés.

**Preuve** : Les quatre tests passent, le paquet se termine par `ok`. Sans clé ou avec une fausse clé : `401` ; avec un volume : `501`. La création rend un identifiant de 32 hexadécimaux et un jeton de 64 caractères, la sandbox est `running` côté natif sous son UUID, `kill` rend `204`, et tuer une sandbox tuée ou inconnue rend `404`. [La commande et ses 7 contrôles](roadmap/21-sdk.md#215-créer-et-tuer-avec-une-clé-dapi).

### 21.6 Lister, relire et prolonger une sandbox

*2 h ; après 21.5*

Le SDK liste ses sandboxes par pages, relit l’une d’elles, repousse sa fin et se reconnecte ; les appels que l’adaptateur ne couvre pas rendent `501` avec le nom de la fonction.

**Preuve** : Les sept tests passent et le paquet se termine par `ok`. Trois sandboxes sont créées et retrouvées en parcourant au moins deux pages de deux éléments au plus, la fin de l’une est repoussée d’au moins dix minutes, l’état relu est `running`, tuer un inconnu rend `false`, `pause()` rend `501` et un filtre `metadata` aussi. [La commande et ses 9 contrôles](roadmap/21-sdk.md#216-lister-relire-et-prolonger-une-sandbox).

### 21.7 Relayer le plan de données jusqu’à envd

*1 h 45 ; après 21.3, 21.6*

Une requête qui porte `E2b-Sandbox-Id`, `E2b-Sandbox-Port: 49983` et un `X-Access-Token` valide traverse l’adaptateur, l’aperçu de l’étape 18, le worker et le tunnel jusqu’au port 49983 de la VM ; sans jeton, vers une route interne ou vers un autre port, elle est refusée avant.

**Preuve** : Les six tests passent, sans jeton ou avec le jeton d’une autre sandbox c’est `401`, une route interne `404`, un autre port `403`, et vers une sandbox qui tourne sans `envd` le message est « port is not open » avec le statut `502` (« was not found » pour un identifiant inconnu). [La commande et ses 4 contrôles](roadmap/21-sdk.md#217-relayer-le-plan-de-données-jusquà-envd).

### 21.8 Mettre envd dans l’image

*1 h 45 ; après 21.3*

`rootfs/fetch-envd.sh` rend le binaire `envd` vérifié par sa somme, et l’image des sandboxes contient `envd` et un compte `user`.

**Preuve** : Le script rend un binaire à la somme du lock, refuse, sans y toucher, un fichier présent dont la somme diffère du lock (la preuve l’altère elle-même), et l’image a `envd` à la même somme, en mode 755 root, avec sa version et un compte `user` dont le home est `/home/user`. [La commande et ses 4 contrôles](roadmap/21-sdk.md#218-mettre-envd-dans-limage).

### 21.9 Lancer envd à la création, poser le jeton

*2 h ; après 21.6, 21.7, 21.8*

Le vrai SDK crée une sandbox, y lance une commande `echo` et la tue : l’adaptateur lance `envd` dans la sandbox et lui envoie `/init`.

**Preuve** : Les cinq tests passent et le SDK rend la sortie `hello` et le code 0 d’une commande lancée dans la sandbox. [La commande et ses 2 contrôles](roadmap/21-sdk.md#219-lancer-envd-à-la-création-poser-le-jeton).

### 21.10 Tester les commandes du SDK, dont celle de 70 s

*1 h 15 ; après 21.9*

Le vrai SDK lance des commandes dans une sandbox fire2 : sortie, code de sortie, utilisateur `user`, commande de plus de 60 s et délai court ; le temps de la première commande est mesuré.

**Preuve** : Une commande rend sa sortie et le code 0, une commande qui échoue lève une erreur avec le code 3 et son message d’erreur, les commandes s’exécutent en `user` dans `/home/user`, la commande de 70 s se termine, celle qui dépasse son délai de 5 s lève une erreur, et le temps de la première commande est mesuré. [La commande et ses 4 contrôles](roadmap/21-sdk.md#2110-tester-les-commandes-du-sdk-dont-celle-de-70-s).

### 21.11 Écrire la suite du SDK en douze cas

*1 h 30 ; en option ; après 21.9, 21.10*

`test/e2bsdk/suite.mjs` joue douze cas du SDK js 2.68.0 contre l’adaptateur et une vraie sandbox fire2, à la main, et chaque cas imprime `ok` ; utile dès qu’une montée de version du SDK ou d’`envd` doit être vérifiée d’un seul lancement.

**Preuve** : Douze lignes `ok <nom>`, aucune ligne `pas ok`, et la dernière ligne est `residu=0`. [La commande et ses 3 contrôles](roadmap/21-sdk.md#2111-écrire-la-suite-du-sdk-en-douze-cas).

### 21.12 Rejouer la suite sans VM, avec envd local

*1 h 45 ; en option ; après 21.11*

Un test `TestSDKConformance` rejoue les douze cas de 21.11 contre l’adaptateur, le vrai relais d’aperçu et le vrai `envd` lancé en local, sans VM ; utile dès que d’autres personnes envoient des PR ou que la CI doit le lancer (21.13).

**Preuve** : `envd` affiche sa version, les deux tests passent, les douze sous-tests de `TestSDKConformance` sont en `PASS` sans `FAIL` ni `SKIP`, et le paquet se termine par `ok`. [La commande et ses 5 contrôles](roadmap/21-sdk.md#2112-rejouer-la-suite-sans-vm-avec-envd-local).

### 21.13 Lancer la suite en CI, avec contre-épreuve

*1 h 15 ; en option ; après 21.12*

Un job `e2b-sdk` de la CI lance `TestSDKConformance` à chaque PR, le README dit comment monter la version du SDK, et la suite devient rouge quand on casse la réponse de création.

**Preuve** : Le job `e2b-sdk` existe dans la CI, au moins deux cas passent au rouge quand la réponse de création perd son jeton, et le fichier est restauré. [La commande et ses 3 contrôles](roadmap/21-sdk.md#2113-lancer-la-suite-en-ci-avec-contre-épreuve).

### 21.14 Démo : l’exemple du SDK tourne sur fire2

*2 h ; démo de l’étape ; après 21.9*

`docs/E2B.md` dit comment pointer le SDK vers fire2, quelles versions sont testées et ce qui n’est pas couvert (liste générée et testée) ; l’exemple de démarrage du SDK, en js et en Python, tourne sans changement sur fire2.

**Preuve** : Les trois tests de la liste passent, l’exemple js est identique à celui du README, js et Python affichent `Hello from E2B!` depuis une sandbox fire2, une mauvaise clé est refusée par un message du SDK, et la dernière ligne est `residu=0`. [La commande et ses 5 contrôles](roadmap/21-sdk.md#2114-démo--lexemple-du-sdk-tourne-sur-fire2).

