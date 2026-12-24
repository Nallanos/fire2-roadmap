# Résumé : amener fire2 au niveau technique d'E2B

Recherche faite le 23/12/2026 sur fire2 (commit `3ab2f45`), le code public d'E2B, celui de projets voisins (microsandbox, CubeSandbox, OpenSandbox, flintlock et d'autres), Firecracker 1.16.1 à 1.19.0 et des articles de recherche. Trente et un documents détaillés suivent, chaque fait y porte sa source. **Aucune machine virtuelle n'a tourné** : pas de `/dev/kvm` ici. Ce qui concerne le comportement des VM vient de la lecture du code. fire2 a seulement été compilé et testé sans VM : `go build` et `go vet` passent, 189 tests réussissent, aucun n'échoue, et ceux qui demandent root, KVM ou Docker n'ont pas été lancés, sauf le scénario de dérive A1, réussi avec un vrai Postgres sous Docker ([12](12-fire2-exploitation.md)).

## La réponse

fire2 peut atteindre le niveau d'E2B sur ce qui compte pour un agent de dev, sans copier son architecture. Il lui manque la surface produit, pas la rigueur. Sur 68 points comparés, il est devant sur 6, à niveau sur 10, en retard sur 21, absent sur 31 ([80](80-ecarts-fire2-e2b.md)).

| Déjà devant E2B | Absent, dans l'ordre où un agent bute dessus |
|---|---|
| Jailer obligatoire, un UID et un chroot par VM. E2B lance Firecracker en root, sans jailer | Réseau sortant : `git clone` échoue |
| Les VM survivent au redémarrage du worker, grâce au shim. Chez E2B, l'orchestrateur les tue | Image avec git, node, python, et plus de 256 Mio de mémoire |
| Transitions gardées en SQL, jeton de fencing, 21 scénarios de dérive rejoués en test | Sortie en flux, processus de fond, fichiers |
| Une installation multi-machines existe. E2B a retiré la sienne en septembre 2026 | Prolongation du TTL, ports entrants, puis pause, reprise, clones |

« Au niveau technique d'E2B » est défini par **15 critères mesurables** ([80 §4](80-ecarts-fire2-e2b.md)) : par exemple, créer une sandbox et y lancer une commande en moins d'une seconde (médiane), ou cloner Express, l'installer, le tester et pousser une branche, dix fois sur dix. fire2 n'en remplit aucun en entier aujourd'hui.

## Faut-il faire le réseau, puis les snapshots ?

**Oui pour l'ordre des deux, non pour « rien d'autre »** ([81](81-ordre-des-etapes.md)).

Ce qui donne raison au plan : un snapshot enregistre le nom du TAP et la MAC, et le transport MMIO de fire2 n'accepte pas de carte ajoutée ensuite. Un snapshot pris avant le réseau serait à jeter.

Ce qui le corrige :

1. **Fermer le plan de contrôle avant la première carte réseau.** Le gRPC du worker tourne en root sans authentification. Une VM qui a une adresse IP peut l'atteindre par l'hôte.
2. **Passer de Firecracker 1.16.1 à 1.19 avant le réseau.** La 1.16 n'est plus maintenue depuis le 03/12/2026, bloque la vsock après une pause suivie d'une reprise, et le format de snapshot change à presque chaque version.
3. **Essayer un snapshot à la main tôt**, hors du worker, pour valider le schéma réseau en quelques heures.
4. **Mettre flux, fichiers, image de dev et installation entre les deux.** Dans les traces publiées par un laboratoire, 76 % des appels d'outils d'agents de code sont des commandes shell ([60](60-besoins-agents-dev.md)).
5. **Commencer par le disque seul**, puis disque et mémoire.

Les snapshots n'accélèrent presque pas la création : fire2 démarre en 0,45 s environ (mesure de l'auteur, avant le jailer et sur une machine sans XSAVE), une reprise chez E2B prend de 0,21 à 0,66 s (mesures de tiers). Les deux chiffres ne se comparent pas au centième, mais ils sont du même ordre. Les snapshots valent pour la pause, la reprise et le clone ([33](33-performance-mesures.md)).

**À savoir avant tout achat ou location** : la machine KVM de l'auteur est un Atom sans XSAVE. D'après le code du noyau et de Firecracker, prendre un snapshot y réussirait, le restaurer y échouerait. Les étapes de snapshot demandent une autre machine ([31](31-firecracker-snapshots.md)).

## L'architecture visée

Un netns nommé par VM, et dans chaque VM les mêmes constantes (IP, MAC, nom du TAP) : c'est ce qui rendra les clones possibles. Règles de refus posées avant la carte. Agent maison étendu, joint par vsock. Snapshots par fichiers avec Firecracker officiel. Postgres reste la seule source de vérité. Quinze décisions, avec leurs conditions de révision, sont dans [83](83-architecture-cible.md).

## Ce qu'il ne faut pas copier

Le détail et les signaux qui feraient changer d'avis sont dans [82](82-ne-pas-copier.md). Dans l'ordre de la tentation : ses snapshots (Firecracker modifié, userfaultfd, diffs), `envd` en entier (17 264 lignes contre 676), son pool de réseaux et son proxy TCP, Redis, sa fabrique de templates, ses quelque 200 drapeaux, son multi-tenant, son décor de cloud. Et ses défauts : pas de jailer, sortie réseau ouverte par défaut, sorties de commandes perdues sans abonné.

À copier : constantes réseau fixes, contrôle d'hôte dont chaque erreur finit par `FIX:`, versions épinglées par sha256, modèle de processus, erreurs qui disent si l'on peut réessayer, clé d'idempotence.

## Le plan

[ROADMAP.md](../ROADMAP.md) : 21 étapes, qui finissent chacune par une démo. Jusqu'à la v1.0 (étape 17) : 170 tâches de 1 à 2 h, 264 h prévues. Rapporté au rythme passé du dépôt, compter plutôt **355 à 522 h**, soit 36 à 52 mois à 10 h par mois ; un inconnu peut installer fire2 dès l'étape 11 (216 à 316 h). Les étapes 18 à 21 sont à la carte, et 49 tâches sont en option : aucune démo n'en dépend. Cinq points d'arrêt laissent un projet cohérent (étapes 3, 9, 11, 14, 17). Si les étapes 1 à 3 dépassent 61 h, recalculer avant de continuer.

## Le jeu

`fire2-quest.html` montre fire2 en coupe, éteint. Chaque preuve allume une lampe et, à la fin d'une étape, la machine fait tourner la nouvelle capacité. Huit concepts ont été écrits, critiqués, puis notés par cinq juges, tous des IA ([73](73-jeu-concepts.md)). Les choix viennent des études ([70](70-jeu-motivation.md), [71](71-jeu-mecaniques.md), [72](72-jeu-apprendre.md)) : un retour sur la compétence motive, une récompense attendue use l'envie, un compteur de jours fait travailler pour le compteur. Donc XP sur preuve seulement, aucune série, aucune pénalité, et une reprise qui rappelle où l'on en était.

## Ce qui reste incertain

- Tout comportement de VM : `--netns` avec le shim actuel, TAP rouvert après restauration, coût réel du réseau, durée d'une reprise. L'étape 5 est faite pour trancher.
- L'effet de l'absence de XSAVE sur la restauration : établi par lecture, pas par essai.
- Les durées : l'historique donne des dates de commit, pas des heures.
- Les mesures d'E2B : elles viennent de tiers et ne couvrent pas le même intervalle.
- Le droit de redistribuer l'image Ubuntu et le noyau : la roadmap publie la recette, pas les fichiers.
- KVM sur les runners gratuits de GitHub : possible, non garanti par GitHub.
- L'effet du jeu sur un développeur seul : aucune étude ne porte sur ce cas.

## Où lire quoi

| Question | Documents |
|---|---|
| Où en est fire2 | [10](10-fire2-worker.md) worker, [11](11-fire2-orchestrateur.md) orchestrateur, [12](12-fire2-exploitation.md) installation et rythme |
| Comment fait E2B | [20](20-e2b-reseau.md) réseau, [21](21-e2b-snapshots.md) snapshots, [22](22-e2b-templates-rootfs.md) images, [23](23-e2b-envd.md) agent, [24](24-e2b-control-plane.md) plan de contrôle, [25](25-e2b-sdk-api.md) SDK, [26](26-e2b-exploitation.md) exploitation |
| Ce que permet Firecracker | [30](30-firecracker-reseau.md) réseau, [31](31-firecracker-snapshots.md) snapshots, [32](32-firecracker-securite-prod.md) sécurité, [33](33-performance-mesures.md) mesures |
| Ce que font les autres | [40](40-microsandbox-cubesandbox.md), [41](41-opensandbox-agent-sandbox-daytona-beta9.md), [42](42-lignee-firecracker.md), [43](43-vmm-et-plateformes.md), [50](50-papiers.md) papiers |
| Ce qu'il faut à un agent, à l'hôte, au projet | [60](60-besoins-agents-dev.md) besoins, [61](61-securite-egress-secrets.md) sortie et secrets, [62](62-installation-multi-machines.md) installation, [63](63-projet-maintenu-portfolio.md) maintenance |
| Le jeu | [70](70-jeu-motivation.md) motivation, [71](71-jeu-mecaniques.md) mécaniques, [72](72-jeu-apprendre.md) apprendre, [73](73-jeu-concepts.md) concepts |
| Les décisions | [80](80-ecarts-fire2-e2b.md) écarts, [81](81-ordre-des-etapes.md) ordre, [82](82-ne-pas-copier.md) refus, [83](83-architecture-cible.md) architecture |
