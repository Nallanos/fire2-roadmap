# Un projet d'une personne, maintenu et montrable

Document 63. État des sources : 23/12/2026. fire2 lu au commit [`3ab2f45`](https://github.com/Nallanos/fire2/commit/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7) (2026-12-11), lecture seule. Aucune requête n'a été envoyée à une instance de fire2 : tout vient du code et de l'API GitHub.

## En bref

- Le dépôt est solide dans le code et faible sur la vitrine. GitHub lui donne un « community profile » de **14 %** : seul le README existe. Pas de licence, pas de CI, pas de release, pas de description, pas de topics, pas de CONTRIBUTING, pas de SECURITY. Les 301 fonctions `Test…` (comptage `grep`, y compris celles derrière les tags `integration` et `jailer_e2e`) ne tournent nulle part automatiquement.
- Le défaut le plus grave pour un portfolio : **sans licence, personne n'a le droit de copier, modifier ou réutiliser le code** (choosealicense). Les 38 modules Go compilés dans les binaires sont tous sous MIT, BSD, ISC, Apache-2.0 ou MPL-2.0 (aucun GPL) : **Apache-2.0 ou MIT est possible sans contrainte** (4.3). L'image de base Ubuntu et le noyau sont un autre sujet : ne pas les publier dans les releases, publier la recette.
- À régler dans le code avant d'ouvrir une instance à des inconnus : inscription sur invitation, limite de débit, quota par compte, TTL plafonné (code lu, aucune instance testée ; le dépôt livre l'inscription ouverte, sans quota). Quand le réseau arrivera, il faudra un plan d'abus (3.4) : réseau coupé par défaut, plages privées refusées, débit limité (E2B laisse le sien désactivé par défaut), journal par VM, commande de coupure. Le plus simple pour un projet d'une personne : **pas de sortie réseau sur une démo publique**.
- Le code stocke des e-mails sans chemin de suppression ni purge (3.5) : une clé étrangère sans `ON DELETE` et aucun appelant de `Delete` rendent l'effacement d'un compte manuel. Avant d'ouvrir une démo, écrire la commande de purge et sa date de fin. Les services gratuits qu'on utilise d'ordinaire pour héberger une démo (nom dynamique, front statique, réseau privé) ont des conditions qui peuvent couper le service (3.6).
- Ce qui fait durer un projet solo : un périmètre écrit et refusé avec méthode (Litestream), un rythme tenable, des tests automatiques, une communication régulière (Uncloud, SlicerVM). Ce qui tue, d'après le PDF de Coelho et Valente (lu en entier) : 110 raisons pour 104 projets, dont **27 concurrent plus fort, 20 obsolète, 18 manque de temps, 18 manque d'intérêt** (1.4). Définir ce que « fini » veut dire pour fire2 compte autant que le temps libre.
- Tester du KVM en CI gratuitement est **possible mais non garanti, et GitHub le dit** : « technically possible… not officially supported » (docs). Deux tickets de décembre 2026 montrent des pannes réelles sur les runners standard (entrée de VM refusée sur ceux placés chez AWS, bug CR8 sur AMD). Le protocole de la sonde, avec les commandes exactes, est en 5.4 ; elle ne bloque jamais une PR. Aucun run n'a été lancé pour ce document.
- Dette de maintenance déjà due : fire2 épingle Firecracker **1.16.1**, dont le support officiel s'est terminé le 2026-12-03 ; la 1.16.2 et la 1.17.0 corrigent un défaut vsock (le canal de l'agent). Cible : **1.19.0**, repli 1.18.0, critère et règle de montée dans D7 de [83](83-architecture-cible.md). La mise à jour vers 1.19.0 est petite pour fire2 (une seule requête sur l'API, quatre clés de configuration, neuf options du jailer) : **4 à 8 h** la première fois (6.1). Piège pour les snapshots : la 1.16.2 et la 1.19.0 ont chacune changé le format.
- Minimum réaliste : **5 à 8 h par mois** en moyenne, en comptant la mise à jour de Firecracker étalée sur 4 à 6 mois ; **4 h** est un plancher, en dessous duquel il vaut mieux déclarer une pause (déduction, détail en 6).
- Pour publier : écrire en anglais, une fois le dépôt présentable ; un article de blog ne peut pas être un « Show HN » (4.4). `CONTRIBUTING.md`, `SECURITY.md`, état du projet et politique sur les PR écrites par IA sont prêts à adapter en 4.2.
- Pour fire2 : mettre la vitrine à niveau avant d'ajouter la fonctionnalité suivante, fermer l'inscription avant d'ouvrir le réseau, et écrire un article sur ce qui est déjà fait (`state-divergence`, jailer) plutôt que d'attendre les snapshots.

## 1. Ce qui fait durer un projet d'infrastructure tenu par une personne

### 1.1 Ce que disent les études

| Source | Ce qu'elle établit | Type |
|---|---|---|
| [Avelino et al., ICPC 2016, arXiv 1604.06766](https://arxiv.org/abs/1604.06766) | Sur 133 projets GitHub populaires, environ 65 % ont un « truck factor » de 2 ou moins (nombre de développeurs dont la perte paralyse le projet). Un projet d'une personne n'est pas une exception, c'est la norme. | étude publiée |
| [Coelho et Valente, FSE 2017, arXiv 1707.02327](https://arxiv.org/abs/1707.02327) (PDF lu en entier, [arxiv.org/pdf/1707.02327](https://arxiv.org/pdf/1707.02327)) | Enquête auprès des mainteneurs de 104 projets GitHub populaires devenus obsolètes ; neuf raisons d'échec (détail en 1.4). La section 4 compare les pratiques de dépôt : les projets échoués ressemblent aux 104 projets les moins étoilés, pas aux plus étoilés (intégration continue : 27 % contre 68 % ; guide de contribution : 16 % contre 72 % ; licence : 61 % contre 88 %). Les auteurs mesurent une **association** : rien ne prouve qu'ajouter une CI sauve un projet. | étude publiée |
| [opensource.guide, « Best practices for maintainers »](https://opensource.guide/best-practices/) | « Burnout is a real and pervasive issue in open source work » ; écrire un VISION ou un README de périmètre pour éviter le « scope creep » ; lancer des tests automatiques sur chaque contribution ; dire non sans culpabilité. | guide (GitHub), avis |
| [OpenSSF Scorecard, check « Maintained »](https://github.com/ossf/scorecard/blob/main/docs/checks.md) | Score maximal pour au moins un commit par semaine sur 90 jours ; un dépôt archivé reçoit le score minimal. | outil de mesure, [doc] |

Ce que je retiens, et ce que je ne retiens pas : l'étude de 2016 mesure des projets populaires, pas des projets d'apprentissage. Elle dit que la dépendance à une personne est banale. Elle ne dit pas combien d'heures par mois il faut. Je n'ai trouvé aucune étude sérieuse qui donne ce chiffre ; mon estimation plus bas est une déduction.

### 1.2 Exemples qui durent

| Projet | Ce qui a été lu | Leçon applicable à fire2 |
|---|---|---|
| **Litestream** (un auteur, Apache-2.0) | [CONTRIBUTING.md](https://raw.githubusercontent.com/benbjohnson/litestream/main/CONTRIBUTING.md) : trois listes « acceptées / à discuter / généralement refusées ». Dans les refus : « Large external feature contributions : Features carry a long-term maintenance burden. To reduce burnout and maintain code quality, we typically implement major features internally. » Le README remercie fly.io pour des crédits de test. Dernier push : 2026-12-23 (API GitHub). | Écrire ce qu'on refuse **avant** que quelqu'un le demande. Pour fire2 c'est encore plus justifié : les snapshots sont écrits par l'auteur pour apprendre, donc les PR de fonctionnalité sur ce sujet sont à décliner par principe. |
| **Uncloud** (un auteur principal et un associé présent « depuis le jour zéro », Apache-2.0) | [Bilan d'un an](https://psviderski.substack.com/p/a-year-of-building-uncloud) (24/01/2026) : l'auteur y travaille à plein temps, 14 contributeurs à l'époque (28 aujourd'hui, API GitHub), 13 sponsors, 300+ membres Discord, « prioritising bug fixes over new features » tant que le projet n'est pas stable. Il écrit « I still can't confidently say it's production-ready for everyone » (pas de rollback automatique), mais aussi que le flux build, push, deploy est stable et que quelques personnes, lui compris, l'utilisent en production à petite échelle : une limite annoncée, pas un « pas prêt ». Son plugin `pussh` a été n°1 de Hacker News en moins d'une heure ; que l'adoption en vienne est mon inférence [déduction]. Workflows de dépôt : `go-tests`, `lint`, `nightly-build` (API GitHub). | Montrer ses limites est un point fort. Mais **ce n'est pas un modèle de rythme** : c'est un travail à plein temps. Ce qui se transpose : un sous-outil séparable et démontrable (chez fire2 : l'agent PID 1, le shim qui survit au worker, le banc de divergence) peut porter le projet plus qu'une fonctionnalité de plus. |
| **SlicerVM** (société, licence commerciale) | [EULA.txt](https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/EULA.txt) : logiciel commercial, clé de licence, éditeur OpenFaaS Ltd. Le dossier [`posts/`](https://github.com/slicervm/slicervm.com/tree/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts) contient 17 articles entre 2025-12-15 et 2026-10-21, soit environ un toutes les trois semaines, avec des trous (rien entre le 19/02 et le 16/04). | Contre-modèle de licence (fire2 est gratuit et ouvert), modèle de cadence : un article technique court par billet, centré sur un mécanisme (« microVMs in 300 ms », « isolated network mode »). |
| **Kamal** (37signals, MIT) | 14 825 étoiles, push du 2026-12-23 (API GitHub). | Non comparable : projet d'entreprise. Cité seulement pour ne pas le prendre pour un exemple solo. |

### 1.3 Exemple abandonné

**Weave Ignite**, un gestionnaire de microVM Firecracker, très proche du sujet. Son [README](https://github.com/weaveworks/ignite/blob/f60dc65ed25380ea696f817fc44b949dceafd9bb/README.md) commence par « Deprecated. This repository is no longer maintained » et renvoie vers Flintlock. Le dépôt est archivé, 3 525 étoiles, 171 issues ouvertes, dernier push 2023-12-07 (API GitHub, `archived: true`) ; sa dernière release date de 2021-07-19 : le projet stagnait depuis plus de deux ans avant la fermeture de la société. La société Weaveworks a annoncé sa fermeture le [5 février 2024](https://techcrunch.com/2024/02/05/cloud-native-container-management-platform-weaveworks-shuts-its-doors) (date lue dans l'URL ; la page renvoie HTTP 403, son contenu n'a pas été relu). [The Register](https://www.theregister.com/2024/02/06/weaveworks_folds/) serait la source d'un rachat tombé à la dernière minute, donc d'une cause financière ; la page est derrière un contrôle anti-robot : **[incertain]**. [déduction] Aucun article lu ne lie la fermeture de la société à l'abandon d'Ignite. Je le déduis du README et des dates : dernier push le 2023-12-07, deux mois avant l'annonce.

Ce que fire2 en tire : un projet qui dépend d'un tiers (employeur, sponsor) meurt avec lui. fire2 ne dépend que de son auteur, ce qui est plus fragile en temps mais pas en finances. D'où l'importance d'écrire, dès maintenant, une phrase d'état dans le README (voir 4).

### 1.4 Combien de temps tiennent vraiment ces projets, et pourquoi ils s'arrêtent

**Les neuf raisons de Coelho et Valente** (PDF, section 3.3, tableau 2 ; les 104 projets ont 110 raisons, car 6 en ont deux) :

| Raison | Projets | Groupe | Ce que disent les mainteneurs (extraits du PDF) |
|---|---|---|---|
| Un concurrent plus fort est apparu | 27 | environnement | « Google released ActionBarCompat whose goal was the same » ; 12 projets l'écrivent dans leur README |
| Projet obsolète | 20 | projet | « I do not have an app myself anymore using that code » |
| Manque de temps du mainteneur principal | 18 | équipe | « I was the only maintainer and there was a lot of feature requests and I didn't have enough time » |
| Manque d'intérêt | 18 | équipe | « I moved to other projects » ; « I was fired by the company that owns the project » |
| Technologie dépassée | 14 | projet | un projet lié à une API retirée par son éditeur |
| Maintenabilité faible | 7 | projet | « architectural decisions made early in the project's life » |
| Conflits entre développeurs | 3 | équipe | |
| Problèmes juridiques | 2 | environnement | |
| Rachat par une société | 1 | environnement | |

Le questionnaire initial (avant vérification par les commits et les tickets) classait 27 réponses « manque de temps » et 30 « manque d'intérêt » ; le tableau 2 garde ce que les auteurs ont pu recouper : 18 et 18. Le PDF réserve « manque de temps » aux cas où le développeur **garde** son intérêt. Il compte à part 17 projets « terminés » (« there are just no more features to add ») : un projet fini n'est pas un projet abandonné.

Ce que cela change pour fire2 [déduction] :

- **La part « manque de temps » est de 18 sur 110 raisons, soit 16 %.** L'intérêt qui s'éteint pèse autant (18), et le premier motif est un concurrent plus fort (27). Pour un projet dont le but est d'apprendre, le risque principal n'est pas le calendrier : c'est l'intérêt, une fois les snapshots écrits. Écrire dans le README ce que « terminé » veut dire (par exemple : réseau, snapshots, installation sur deux machines, plus un article par étape) transforme un abandon futur en projet fini.
- Le concurrent existe déjà : E2B publie son infrastructure sous Apache-2.0. fire2 ne doit donc pas se présenter comme une alternative, mais comme un projet qui montre comment c'est fait, en simple.
- Limite de l'étude : elle ne compte que des projets **échoués**, sans dénominateur. On ne peut pas en tirer un taux de survie, ni une durée médiane.

**Un échantillon de cinq projets Firecracker ou microVM, tenus par une personne** (API GitHub, 23/12/2026 ; recherche `firecracker microvm sandbox` dans nom, description et topics, dépôts créés de 2020 à 2024, au moins 20 étoiles, hors forks : 19 dépôts, dont ces cinq à un seul contributeur ou presque) :

| Projet | Créé | Dernier push | Contributeurs | Étoiles | État |
|---|---|---|---|---|---|
| [combust-labs/firebuild](https://github.com/combust-labs/firebuild) | 2021-03-03 | 2021-09-12 | 1 | 110 | arrêté après environ 6 mois |
| [nanmu42/tart](https://github.com/nanmu42/tart) | 2022-10-24 | 2023-02-14 | 1 | 111 | arrêté après environ 4 mois |
| [cloud-hypervisor/hypervisor-framework](https://github.com/cloud-hypervisor/hypervisor-framework) | 2022-01-26 | 2024-10-04 | 1 | 61 | arrêté après environ 32 mois |
| [pocketenv-io/pocketenv](https://github.com/pocketenv-io/pocketenv) | 2024-02-02 | 2026-04-15 | 3 (l'un a 888 des 893 commits) | 74 | rien depuis 8 mois, après environ 26 mois |
| [vaccovecrana/frag-falcon](https://github.com/vaccovecrana/frag-falcon) | 2024-07-13 | 2026-12-23 | 1 | 102 | actif, environ 29 mois |

Aucun n'est archivé et aucun ne dit pourquoi il s'est arrêté : « arrêté » veut dire sans push depuis au moins 8 mois (`pushed_at`, qui compte tout push, pas seulement du vrai travail). Lecture [déduction] : quatre sur cinq se sont arrêtés entre 4 et 32 mois, ce qui place l'horizon de fire2 (créé le 2026-03-26, donc 9 mois) dans la zone où ces projets s'éteignent. **Avertissement** : l'échantillon est petit et sorti d'une recherche par mots-clés, pas tiré au hasard ; c'est une illustration, pas une statistique. Les projets durables du reste du tableau (microsandbox, flintlock, e2b runtime) ont 30 à 100 contributeurs ou plus, ce qui ne dit rien de l'avenir d'un projet solo.

### 1.5 Le rythme actuel de fire2 est déjà celui d'un projet qui peut s'arrêter

Commits par mois (git log, 94 commits) : mars 4, avril 1, mai 9, juin 14, août 7, septembre 1, octobre 22, novembre 2, décembre 34. Septembre et novembre sont des creux ; décembre est une rafale de 34 commits répartis sur cinq jours (4 le 3, 8 le 8, 8 le 9, 11 le 10, 3 le 11). C'est normal pour un projet sur du temps libre. Mais le score « Maintained » d'OpenSSF (un commit par semaine sur 90 jours) serait bas, et un visiteur qui arrive en novembre voit un dépôt mort. Ce que la vitrine peut faire : dire l'état en clair plutôt que de laisser le rythme parler.

Autre fait [code] : 64 des 79 commits hors fusions portent un trailer `Co-Authored-By: Claude …` (60 avec cette casse exacte, 4 en minuscules : `git log`, recherche insensible à la casse), avec cinq versions de modèle différentes, et le dépôt contient 15 fichiers `CLAUDE.md`. Ce n'est pas un défaut en soi. Mais pour un portfolio dont le but affiché est d'apprendre, un lecteur se demandera ce que l'auteur a écrit lui-même. Une phrase dans le README (« les snapshots sont écrits à la main, le reste est assisté ») répond à la question avant qu'elle soit posée. C'est un avis de ma part, pas un fait mesuré.

## 2. Ce que regarde un recruteur ou un ingénieur plateforme

Je n'ai trouvé **aucune enquête quantitative sérieuse** sur la lecture des portfolios GitHub. Tout ce qui suit est de l'avis. Je le signale ligne par ligne.

| Signal | Ce qu'en disent les sources | Fiabilité |
|---|---|---|
| README comme premier écran | [Underdog.io, 19/06/2026](https://underdog.io/blog/what-hiring-managers-look-for-on-github) : un README faible oblige à « faire un travail de détective » ; un bon README contient le problème, l'installation, l'architecture et une preuve (capture, démo). Le profil est « souvent parcouru pendant quelques secondes » : Underdog le rapporte d'un conseil de recrutement non sourcé, donc de seconde main. | blog d'une société de recrutement, avis, aucune donnée propre |
| Démo en direct | Même source : « A live demo is one of the highest-value additions you can make. » | avis |
| Tests | Même source : une petite suite de tests « says you think about regression risk ». [Built In Boston, 2017](https://www.builtinboston.com/articles/heres-what-5-boston-tech-employers-really-look-your-github-profile) : le responsable technique d'EverQuote (« Technical Lead for Consumer Applications ») écrit que l'absence de suite de tests est « a big red flag » pour un projet perso. | avis, la source de 2017 est ancienne |
| CI | Underdog : un workflow simple signale « professional habits ». | avis |
| Historique de commits | Underdog : un message qui explique le pourquoi vaut mieux que « update code ». | avis |
| Licence | **Non mentionnée par Underdog.** [choosealicense.com](https://choosealicense.com/no-permission/) : sans licence, le travail est sous copyright exclusif et personne ne peut copier, distribuer ni modifier sans risque. Le check « License » de [OpenSSF Scorecard](https://github.com/ossf/scorecard/blob/main/docs/checks.md) cherche un fichier `LICENSE`, `COPYING`… à la racine. | [doc], fait juridique |
| Projets multiples vs un projet profond | Le résumé de la recherche web (blogs) penche pour peu de projets bien documentés. Built In Boston : un responsable technique regarde si le candidat a contribué à des projets existants **[incertain : non revérifié]**. | avis |

Pour un poste d'ingénieur plateforme ou infra, mon jugement [déduction] est que trois choses pèsent plus que la liste ci-dessus, car elles prouvent le métier et non l'hygiène du dépôt :

1. **Un compte rendu de panne ou de divergence réel.** fire2 l'a déjà : [`docs/state-divergence.md`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md) (131 lignes) décrit un incident (deux workers vivants exclus pendant une heure), un invariant, des scénarios ; la suite est aujourd'hui verte (« aucun trou ouvert », `test/divergence/CLAUDE.md`). C'est le genre de texte qu'un lecteur plateforme retient.
2. **Des limites mesurées.** [`docs/ARCHITECTURE.md`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md) contient un tableau « Measured limits » (pic mémoire 290 Mio contre 320 Mio de limite, etc.) avec la méthode et le test qui le reproduit.
3. **Une décision de sécurité justifiée.** Le jailer rendu obligatoire, la plage d'UID hors `/etc/subuid`, la console plafonnée : tout est motivé dans ARCHITECTURE.md (lignes 27 à 47).

Problème : **le README ne renvoie à aucun de ces deux documents** (recherche de « ARCHITECTURE » dans le README : aucune occurrence). Le meilleur de la vitrine est invisible depuis la page d'accueil.

## 3. Audit de fire2 vu de l'extérieur

Méthode : API GitHub publique (dépôt, releases, workflows, profil communautaire, langages, branches) et lecture du clone au commit épinglé. Rien n'a été envoyé à une instance de fire2.

### 3.1 La page GitHub

| Élément | Constat | Source |
|---|---|---|
| Description du dépôt | **vide** (`description: null`) | API GitHub `repos/Nallanos/fire2` |
| Topics | aucun | idem |
| Site web du dépôt | une adresse générée par un hébergeur de front, pas un domaine. | idem |
| Licence | **aucune** (`/license` répond 404, pas de fichier `LICENSE`) | API GitHub, clone |
| Releases et tags | **aucun** (`releases` renvoie `[]`, `git tag` vide) | API GitHub, clone |
| CI | **aucune** : pas de dossier `.github` (404). Les trois « workflows » listés par l'API sont ceux de Copilot, créés par GitHub, pas par le dépôt. | API GitHub `contents/.github`, `actions/workflows` |
| Community profile | santé **14 %** ; seul `readme` est présent (pas de `contributing`, `code_of_conduct`, `issue_template`, `pull_request_template`, `license`) | API GitHub `community/profile` |
| Issues | 0 ; 30 PR (27 fusionnées), ouvertes en solo (`Nallanos` a 93 contributions sur 94 commits) | API GitHub |
| Étoiles / forks | 1 / 0 | API GitHub |
| Branches | 6, dont 5 branches `feat/*` dont les PR sont fusionnées, non supprimées ; aucune protection de branche | API GitHub `branches` |
| Langues du dépôt | Go 772 Ko, TypeScript 14 Ko, Makefile 12 Ko, Shell 12 Ko, Jinja 11 Ko | API GitHub `languages` |

Les 94 commits portent deux identités git différentes pour le même compte GitHub (49 et 44 commits) et un commit sous l'identité « Claude » (`git shortlog -sne`) ; il n'y a **pas** de fichier `.mailmap` (absent du clone), donc `git shortlog` affiche trois lignes. C'est cosmétique, et corrigeable avec un `.mailmap`.

### 3.2 Le README

Lu en entier (`README.md`, 205 lignes).

- **Titre `# Fire`** (ligne 1) alors que le dépôt s'appelle fire2 et que les modules Go s'appellent `fire2`. Une personne qui cherche « fire2 » ne retrouve pas le nom.
- **« Project status » est périmé** ([README.md:127-133](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L127-L133)) : il dit que le rootfs est « a minimal Alpine smoke-test image » et que les images par runtime sont « the next step ». Quelques lignes plus bas le même README décrit un rootfs Ubuntu 24.04 avec l'agent comme PID 1 (ligne 168 et suivantes) et un boot à 0,45 s (ligne 184). Un visiteur lit d'abord le paragraphe d'état et comprend que fire2 est moins avancé qu'il ne l'est.
- **Pas de démo visuelle.** Le README a un schéma ASCII d'architecture (lignes 7 à 18) et des exemples JSON de création et d'`exec` (réponse `200 { exit_code … }`), mais aucune session de terminal enregistrée ni capture de bout en bout. Le README ne dit pas non plus ce que fire2 ne fait pas encore (réseau, snapshots, fichiers par API, streaming) : « network » et « snapshot » n'y apparaissent pas.
- **Prérequis périmé** : « Requirements: Go 1.23+ » (README, section « Running it ») alors que `go.mod` demande `go 1.26.0`.
- **Aucun lien vers `docs/`** (voir plus haut).
- **Démarrage local non documenté** [déduction, non exécuté] : `make sandbox-up` lance `docker compose up -d postgresql`, et `docker-compose.yml` (ligne 8) utilise `postgres:${POSTGRESQL_VERSION}`. La variable n'est définie nulle part dans le dépôt (une seule occurrence). Mais `make/sandbox.mk:3` fait `-include .env` et Docker Compose lit lui-même un `.env` voisin : le démarrage marche si l'auteur a un `.env` local (ignoré par `.gitignore`). Il n'y a ni `.env.example` ni mention dans le README : un nouveau venu ne peut pas deviner la variable, et sans elle l'image vaut `postgres:`, référence invalide. Le service s'appelle aussi `temporal-postgresql` avec l'utilisateur `temporal` : reste d'un autre projet (même valeur par défaut de `DATABASE_URL`, [`internal/app/config.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L75)).
- **Le front** `web/README.md` est le gabarit Vite (« This template provides a minimal setup to get React working in Vite… ») : à remplacer par trois lignes.
- **Mélange de langues** : README, `docs/ARCHITECTURE.md`, les `CLAUDE.md` et les commentaires en anglais ; `docs/state-divergence.md` et la majorité des messages de commit en français (environ un quart à un tiers des sujets sont en français : 23 sujets accentués sur 80 hors fusions, comptage heuristique ; les autres sont en anglais ou des titres courts). Le mélange n'est pas grave en soi. Il pose problème sur la page d'accueil : un lecteur francophone voit un README anglais puis un commit « le jailer est obligatoire », un lecteur anglophone ne peut pas lire `state-divergence.md`, le meilleur document. **Décision proposée** [hypothèse] : README et docs en anglais (public d'ingénieurs plateforme), messages de commit libres, et un `docs/fr/` si l'auteur le veut. À l'auteur de trancher.

### 3.3 Avant d'ouvrir une instance à des inconnus

Constats du code (aucun test contre une instance réelle ; une protection ajoutée devant l'API ne se verrait pas ici) :

| Ce que fait le code | Source |
|---|---|
| L'inscription est ouverte : `POST /api/auth/signup`, e-mail contenant `@` et mot de passe d'au moins 8 caractères, rien d'autre. Pas de vérification d'adresse, pas de CAPTCHA, pas d'invitation. | [auth_http.go:53-60](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L53-L60) |
| Aucune limite de débit : la chaîne de middlewares est `RequestID`, `RealIP`, `Logger`, `Recoverer`, puis CORS. | [app.go:26-29](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L26-L29) |
| CORS `AllowedOrigins: "*"`. Documenté et sans cookie, donc sans risque de session volée. | [app.go:36](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L36) |
| Le TTL d'une sandbox est fixé par le client : seule une valeur ≤ 0 est remplacée par 3600 s, **aucun plafond**. | [http.go:121-122](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L121-L122) |
| Aucun quota par utilisateur : le seul refus de capacité vient du worker, qui compte des « places » de 1 vCPU et 256 Mio. Je n'ai trouvé aucun compteur par `user_id` dans `createSandbox` (le seul usage de l'identité est de l'écrire sur la ligne). | [http.go:101-289](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L101-L289) |
| Le mot de passe est haché avec bcrypt (coût par défaut) et les jetons de session font 256 bits aléatoires, avec expiration. C'est correct. | [service.go:27](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L27) |
| La sandbox n'a que `lo` comme interface : pas de sortie réseau. | [ARCHITECTURE.md:39](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) |
| Le serveur MCP et la doc ont une adresse d'API par défaut, qui n'est pas celle de l'installateur. | [cmd/mcp/main.go:26](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L26), [README.md:123](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L123) |

Lecture [déduction] :

- Tant qu'aucun quota n'existe, un seul utilisateur, même de bonne foi, peut occuper toute la capacité : le quota et le plafond de TTL sont donc des prérequis d'ouverture. Il n'y a pas de sortie réseau à abuser, et le jailer, le cgroup et les limites de ressources enferment le processus de la VM. Les abus qui demandent une sortie réseau sont donc **fermés par l'absence de réseau**.
- **Cela change dès que le réseau arrive.** Une sandbox avec sortie réseau, derrière une inscription libre et sans quota, devient un point de départ d'abus. E2B, Daytona et les autres ont une équipe, un contrat d'utilisation et une facturation pour ça ; fire2 n'a rien de tout cela. Conséquence pour l'ordre des étapes : **fermer l'inscription (invitations ou liste blanche d'e-mails) avant d'ouvrir le réseau**, pas après. C'est un argument pour la contestation « réseau puis snapshots » : le réseau n'est pas bloqué, mais il a un prérequis de gouvernance qui n'est pas dans la liste.
- **Les adresses e-mail des inscrits sont des données personnelles** stockées en base, avec leur adresse IP dans les journaux : base légale, durée, suppression et fin de vie d'une démo sont traitées en 3.5.
- Le README invite à `claude mcp add fire2 … FIRE2_PASSWORD=…` : tout lecteur qui suit la doc sans changer l'adresse par défaut envoie son mot de passe à une machine qu'il ne contrôle pas. Rendre `FIRE2_API_URL` obligatoire (sans valeur par défaut) coûte une ligne et supprime le problème.

Ce qu'il faut décider, par ordre de coût :

1. **Mettre l'API en mode « sur invitation »** : un indicateur `SIGNUP_ENABLED` ou une liste d'e-mails permis dans l'environnement de l'API. Quelques lignes dans `signUp`.
2. **Plafonner le TTL** (par exemple 4 h) et **le nombre de sandboxes actives par utilisateur** (par exemple 3).
3. **Limiter le débit** de `/api/auth/*` (`go-chi/httprate`, « net/http rate limiter middleware », du même écosystème que Chi).
4. Si tu gardes une démo, écrire dans le README : instance de démonstration, sans garantie, données supprimées à telle date, contact.
5. Ou ne **pas exposer** d'instance publique et fournir une démo enregistrée (voir 4.1). C'est l'option qui demande le moins d'entretien.

### 3.4 Plan d'abus quand le réseau sera ouvert

Le mécanisme du filtre (nftables, liste de domaines, secrets) est dans [`61-securite-egress-secrets.md`](61-securite-egress-secrets.md) (niveaux N0 à N3) et dans [`20-e2b-reseau.md`](20-e2b-reseau.md). Ce qui manquait ici, c'est de dire **ce que font les autres comme politique** et ce que fire2 doit décider avant d'ouvrir.

| Question | E2B (code) | SlicerVM (billets) | Décision proposée pour fire2 |
|---|---|---|---|
| Sortie par défaut | Tout est autorisé : « If `allowOut` is not specified, all outbound traffic is allowed » ([sandboxApi.ts:262](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L262)) | Le billet juge le mode `bridge` adapté même aux charges non fiables et aux agents ([L26](<https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts/2025-12-23-isolated-network-mode.md#L26>)) ; le mode `isolated` (CIDR autorisés ou refusés) est présenté comme plus récent et moins testé ([billet du 23/12/2025](<https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts/2025-12-23-isolated-network-mode.md#L44>)), et `drop: ["0.0.0.0/0"]` coupe tout ([L133](<https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts/2025-12-23-isolated-network-mode.md#L133>)). Le proxy, lui, refuse tout sans règle : « no rules means default deny » ([billet du 01/05/2026](<https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts/2026-05-01-programmable-microvm-egress.md#L164>)) | **Réseau coupé par défaut** (`network: "off"`), sortie à la demande. Ne pas copier le défaut d'E2B |
| Plages privées et métadonnées | Refusées pour tous : `10/8`, `100.64/10`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, l'adresse Azure `168.63.129.16/32`, et en IPv6 `::1`, `fc00::/7`, `fe80::/10` ([firewall.go:22-37](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L22-L37)) ; une exemption par nœud existe (`ALLOW_SANDBOX_INTERNAL_CIDRS`, [pool.go:80-86](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/pool.go#L80-L86)) | `drop` de CIDR à la main : l'exemple du billet bloque le LAN `192.168.1.0/24` seulement | Même liste qu'E2B en dur, sans exemption par variable d'environnement : sur un projet d'une personne, une variable qui ouvre les métadonnées est un piège |
| DNS | Résolveur par défaut `8.8.8.8` ([firewall.go:19](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/sandbox-network/firewall.go#L19)) ; le filtre par nom lit le SNI ou l'en-tête Host, pas les requêtes DNS (voir 20-e2b-reseau.md) | `--dns 127.0.0.1` deux fois : le DNS direct échoue et chaque nom passe par le proxy, qui journalise ; l'auteur du billet y voit un moyen de fermer le DNS comme canal d'exfiltration ([billet du 24/04/2026](<https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts/2026-04-24-intercepting-filtering-agent-traffic.md#L102>)) | Imposer **un seul résolveur**, celui de l'hôte, qui journalise les requêtes ; refuser le port 53 vers tout autre. Pas de filtrage DNS par liste de blocage à ce stade : ce serait un deuxième moteur à entretenir [hypothèse] |
| UDP hors DNS | Mode `off`, `count` ou `drop` ([firewall.go:45-60](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/network/firewall.go#L45-L60)) | Non traité | Refuser (ni QUIC ni jeux de relais) ; ouvrir à la demande |
| Débit sortant | Limiteur de jetons de Firecracker sur l'interface (`tx_rate_limiter`), appliqué à chaque VM ([process.go:647](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/fc/process.go#L647)) mais **désactivé par défaut dans le code ouvert** : les deux seaux valent `bucketSize: -1` dans la valeur par défaut de l'indicateur de fonctionnalité ([flags.go:2081-2091](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/featureflags/flags.go#L2081-L2091)) | Aucune mention dans les trois billets | **Activé par défaut**, car aucune facturation ne dissuade l'abus. Les valeurs se mesurent sur la machine de test (test : un envoi de 1 Gio doit durer plus longtemps que la limite prévue), elles ne se devinent pas. Firecracker recommande le limiteur ou `tc` contre l'inondation réseau ([prod-host-setup.md:282-300](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L282-L300)) |
| Connexions simultanées | Non lu | Non traité | `ct count over N` par VM (voir N1 de 61) |
| Journal et coupure | Non étudié ici | Squid écrit un `access_log` par connexion ; le même billet prévient que le filtre est « defence-in-depth, not a silver bullet » ([L263](<https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts/2026-04-24-intercepting-filtering-agent-traffic.md#L263>)) | Un journal de nouvelles connexions sortantes avec l'identifiant de VM (30 jours, comme VictoriaLogs : 3.5), et une commande qui détruit les VM d'un compte et le désactive. **La table `users` n'a pas de colonne pour désactiver un compte** ([008_users_and_sessions.sql](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L2-L7)) : à ajouter avant le réseau |

Ce que cela donne en règle de décision pour fire2 [déduction] :

1. **Démo publique : réseau fermé, toujours.** Les agents de dev ont besoin d'internet, mais la démonstration publique n'en a pas besoin : `exec` et les fichiers suffisent pour montrer le produit. L'abus de sortie n'existe plus, et le plan d'abus ci-dessus ne concerne que les instances que chacun héberge pour soi (ses propres workers, son propre risque).
2. **Si une démo publique doit avoir du réseau** : inscription sur invitation (liste d'e-mails), quota de sandboxes actives et TTL plafonné par utilisateur, les six lignes du tableau, et la colonne de désactivation. Sans une seule de ces pièces, ne pas ouvrir.
3. **Le contact d'abus, c'est l'auteur.** Une plainte d'hébergeur arrive sur son adresse. Il lui faut la réponse à « quelle VM, quel compte, à quelle heure » en moins d'une heure : c'est le seul but du journal par VM.

Preuves de réussite à demander au code (en plus de celles de N1 dans le document 61) : un compte désactivé voit ses VM détruites et ne peut plus en créer ; le limiteur coupe un envoi massif ; une ligne de journal par connexion sortante porte l'identifiant de la VM.

### 3.5 Données personnelles d'une instance, suppression et fin de vie

Je ne suis pas juriste : ce qui suit relie le code à des textes, pas à un avis.

**Ce que stocke le code** [code] :

| Donnée | Où | Source |
|---|---|---|
| E-mail, hachage du mot de passe, date de création | table `users` | [008_users_and_sessions.sql:2-7](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L2-L7) |
| Jetons de session, avec date d'expiration | table `sessions` | [008:12-17](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L12-L17) |
| Propriétaire de chaque sandbox | `sandboxes.user_id`, **sans `ON DELETE`** | [008:23-24](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L23-L24) |
| Adresse IP de chaque requête, dans les journaux de l'API | `middleware.RealIP` puis `middleware.Logger`, qui écrit `from <RemoteAddr>` | [app.go:26-28](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L26-L28), `logger.go:120-121` de chi v5.2.4 |
| Journaux des unités systemd listées dans `vector_journald_units` : le fichier du dépôt pour l'orchestrateur ([orchestrator.yml:10-13](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/orchestrator.yml#L10-L13)) y met `fire2-api.service`, donc les lignes `from <IP>` y arrivent (la valeur réellement déployée n'est pas vérifiable : **[incertain]**), 30 jours et 500 Mio au plus ; `firecracker.log`, la console de l'invité, n'est jamais expédié (« may contain end-user content ») | VictoriaLogs | [defaults/main.yml:16 et 21](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_victorialogs/defaults/main.yml#L16) |

**Ce que le code ne fait pas** [code, recherche d'absence] : aucune requête `DELETE FROM users`, aucun point d'entrée de suppression de compte ; `Repository.Delete` de `sandboxes` ([repository_postgres.go:239-240](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L239-L240)) n'a aucun appelant hors tests ; les sessions expirées ne sont jamais purgées (seul `DELETE FROM sessions WHERE token = $1`, à la déconnexion, [repository_postgres.go:95](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/repository_postgres.go#L95)) ; aucune sauvegarde dans les rôles Ansible. Conséquence [déduction du schéma, non exécutée] : supprimer un utilisateur qui a eu des sandboxes échoue sur la clé étrangère tant que ses lignes `sandboxes` existent, et elles ne sont jamais supprimées.

**Cadre juridique à connaître** (textes lus, pas d'avis) :

- Le RGPD ne s'applique pas à un traitement « by a natural person in the course of a purely personal or household activity » (art. 2(2)(c)). Le considérant 18 précise « with no connection to a professional or commercial activity » et que le règlement s'applique à qui « provide the means for processing personal data » pour de telles activités ([considérant 18](https://gdpr-info.eu/recitals/no-18/)). Un service ouvert à des inconnus, tenu pour un portfolio, sort probablement de l'exception [déduction].
- Une adresse IP est un identifiant en ligne (considérant 30 : « such as internet protocol addresses, cookie identifiers »).
- Bases légales possibles : l'exécution d'un contrat (art. 6(1)(b), fournir le compte demandé) pour l'e-mail et la session, l'intérêt légitime (art. 6(1)(f)) pour les journaux de sécurité ; à écrire, pas à deviner.
- Suppression : le responsable doit effacer « without undue delay » quand un motif de l'art. 17 s'applique et répondre à une demande « within one month » (art. 12(3)). Violation de données : notification à l'autorité « within 72 hours » si elle risque d'affecter les personnes (art. 33(1)).
- Durée : la CNIL juge proportionnée la suppression d'un compte sans action depuis deux ans, avec un avertissement préalable, pour les « activités commerciales qui impliquent la création d'un compte en ligne » ([CNIL, 18/09/2025](https://cnil.fr/fr/achat-de-contenus-numeriques-quelle-duree-de-conservation-des-comptes-inactifs)). fire2 n'est pas commercial, et ces deux ans sont un plafond de référence : une démonstration peut être bien plus courte [hypothèse : 90 jours d'inactivité].

**Politique minimale proposée** [hypothèse, à valider par l'auteur] :

1. Une page `PRIVACY.md` : qui est responsable (l'auteur, un contact), quelles données (le tableau ci-dessus), pourquoi (fournir le compte ; sécurité), combien de temps (comptes : 90 jours sans connexion ; journaux : 30 jours, déjà réglés), comment demander la suppression (e-mail, réponse sous un mois), où sont les données (l'hébergeur).
2. Une commande d'administration `delete-user` : détruit les VM du compte, met `sandboxes.user_id` à `NULL` ou supprime ses lignes, supprime ses sessions et l'utilisateur, dans une transaction. Preuve : après exécution, aucune table ne contient l'e-mail (`pg_dump | grep`), et `exec` sur ses anciennes sandboxes échoue.
3. Une tâche périodique (une tâche River existe déjà dans le projet) qui supprime les sessions expirées et les comptes inactifs.
4. Pas de collecte de plus que l'e-mail.

**Éteindre ou purger l'instance de démonstration** : à écrire une fois, dans `docs/` ; l'ordre compte.

1. Annoncer la date dans le README 30 jours avant, et fermer l'inscription (invitation seule).
2. Prévenir les inscrits par e-mail (c'est la seule fois où l'on écrit à tous).
3. Détruire toutes les VM par l'API, vérifier qu'aucun jail ni cgroup ne reste (le test « B1, rien ne reste » de fire2 sert de modèle).
4. Exporter ce que l'auteur veut garder **sans e-mail** (nombres de sandboxes, durées : pour un article) ; supprimer les tables `users`, `sessions`, `sandboxes` et les événements.
5. Supprimer les volumes dm-thin et les images des workers ; supprimer les nœuds du tailnet et révoquer la clé d'authentification Tailscale.
6. Laisser VictoriaLogs vieillir 30 jours ou le vider à la main (le plafond de 30 jours fixe la dernière date de présence d'une IP).
7. Remplacer l'enregistrement DNS par une page statique qui renvoie à la démo enregistrée ; publier une version du serveur MCP dont `defaultAPIURL` n'est plus l'instance ([cmd/mcp/main.go:26](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L26)).
8. Archiver le dépôt **seulement** si le projet s'arrête : GitHub affiche alors « archived », que Scorecard sanctionne et que les visiteurs lisent comme un abandon ; une instance éteinte n'est pas un projet arrêté.

### 3.6 Dépendre d'un seul hébergeur : continuité et fin de vie de la démo

Une démo de fire2 montée sur des services gratuits utilise d'ordinaire trois pièces : un nom dynamique (par exemple duckdns), un front statique (par exemple Vercel Hobby), un réseau privé (par exemple Tailscale Personal, que le code attend entre les nœuds). Chacun a une condition qui peut couper sans préavis. Ce tableau est un inventaire de ces conditions, pas un constat sur une installation précise :

| Service | Ce que dit le service | Ce que cela fait à fire2 | Remplacement [déduction] |
|---|---|---|---|
| **duckdns** (nom de l'API) | La page des questions fréquentes ne nomme pas d'exploitant, dit être « hosted on AWS », finance les coûts par dons (Patreon, Bitcoin) et ne mentionne aucune garantie de service ni règle d'expiration ([duckdns.org/faqs.jsp](https://www.duckdns.org/faqs.jsp), lu le 23/12/2026) | Le dépôt livre une adresse d'API par défaut dans le serveur MCP et le README ([cmd/mcp/main.go:26](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L26), README.md:123) : chaque client installé la garde. Si le nom d'une démo tombe, tous les clients qui n'ont pas posé `FIRE2_API_URL` cassent | Un domaine à soi (environ une dizaine d'euros par an [incertain, non vérifié]), ou mieux : ne pas avoir de valeur par défaut |
| **Vercel** (front) | Vercel « can pause a Hobby team that exceeds its included usage limits » ; un compte Hobby en pause ne reprend pas tout seul ([fair use](https://vercel.com/docs/limits/fair-use-guidelines), mise à jour du 15/12/2026) | Le front est une application Vite statique (`web/package.json`) : sans état, **portable** sur n'importe quel hébergement de fichiers statiques [déduction] | Un second déploiement statique de secours ; le front n'est pas ce qui compte |
| **Tailscale** (gRPC entre nœuds) | Le plan Personal est « only suitable for non-commercial use » ([tarifs](https://tailscale.com/pricing), 6 utilisateurs) | Le lien orchestrateur → workers passe par l'IP Tailscale, trouvée par `tailscale ip -4` ([tailscale.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/tailscale/tailscale.go#L18-L28)). Le projet est non commercial : la condition est remplie. Mais l'écoute peut être fixée à la main par `ORCHESTRATOR_GRPC_BIND_HOST` ([config.go:87](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L87)), donc un autre réseau (WireGuard) ne demande pas de modifier le code | Documenter une installation sans Tailscale (WireGuard ou un réseau privé du fournisseur). Voir 62 |

Ce qu'il faut décider [hypothèse] : **la démo est un artefact, pas un service.** Un enregistrement de terminal, un benchmark reproductible et un `docker compose` (ou l'équivalent) fournissent la preuve sans qu'un hébergeur la maintienne. Une instance en ligne est un bonus, avec une date de fin écrite (3.5). C'est aussi la leçon d'Ignite : le projet est mort quand son sponsor a disparu, pas à cause de son code (1.3).

## 4. Les pièces de vitrine : ce qu'elles valent et ce qu'elles coûtent

### 4.1 Pièce par pièce

| Pièce | Valeur pour un lecteur plateforme | Coût | Ce que ça demande à fire2 |
|---|---|---|---|
| **Licence** | Obligatoire pour que le code soit réutilisable (choosealicense). Scorecard la teste. | 10 min | Choisir Apache-2.0 ou MIT (les dépendances ne s'y opposent pas : 4.3). Apache-2.0 est celle d'E2B ([LICENSE](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/LICENSE)), de Litestream et d'Uncloud ; elle donne en plus une clause de brevets. Choix de l'auteur. |
| **Description + topics** | Les trois premières secondes : le moteur de recherche GitHub s'en sert. | 5 min | Une phrase sur ce que fait fire2 (« Firecracker sandboxes for coding agents, multi-host »), topics `firecracker`, `microvm`, `sandbox`, `golang`, `ai-agents`. |
| **Démo de 60 s** | Selon l'avis d'Underdog, l'ajout le plus rentable. Dans le monde réel : l'essor d'Uncloud est venu d'un sous-outil démontrable (voir 1.2). | 2 h | Un enregistrement de terminal (asciinema ou GIF) : `create`, `exec`, `delete`, temps affichés. Possible avec ce qui existe déjà : le README annonce 0,45 s jusqu'à la première commande. Le fichier va dans le dépôt, pas sur un service externe. |
| **Benchmark reproductible** | Prouve le sérieux : ARCHITECTURE.md le fait déjà pour les limites. | 4 h | Un `make bench` qui lance N créations et sort p50/p95. Les chiffres doivent porter la machine, la version de Firecracker et la commande. Voir `12-fire2-exploitation.md` pour l'exploitation. |
| **Article technique** | Cadence de SlicerVM : environ un article toutes les trois semaines, avec des pauses. Uncloud : l'adoption est venue d'un lancement sur Hacker News. | 6 à 10 h par article | Deux articles sont **déjà écrits** : `state-divergence.md` (un incident, un invariant, une suite de scénarios) et la section jailer de ARCHITECTURE.md. Les traduire et les rendre lisibles seuls coûte moins cher que d'en écrire un neuf. |
| **CI verte** | Underdog : habitude professionnelle. OpenSSF : check `CI-Tests`. L'étude de 2017 associe l'usage de CI au succès ou à l'échec d'un projet (direction non précisée dans le résumé). | 2 h pour la partie sans KVM | Voir 5. Un badge vert sur le README est le signal le plus rapide. |
| **Schéma d'architecture** | Fait gagner trois minutes de lecture. | 1 à 2 h | Le README a déjà un schéma ASCII ; ARCHITECTURE.md a un arbre de processus. Les mettre en haut du README. |
| **Changelog** | Donne la preuve du rythme sans que le visiteur lise 94 commits. | 30 min au premier jet, 5 min par release | Un `CHANGELOG.md` par version, écrit à la main, qui reprend les titres de PR (27 PR déjà fusionnées). Les commits sont déjà au format `feat(...)`, donc un outil peut générer la liste. |
| **Releases et tags** | Un tag `v0.1.0` dit « ceci est une photo stable ». Uncloud en publie régulièrement (dernières versions : v0.20.0 le 2026-06-26, v0.21.0 le 2026-10-02, v0.22.0 le 2026-11-06 ; le « 2026-12-01 » de l'API est le tag glissant `nightly`, pas une release). | 1 h la première fois | Un tag par jalon, avec les binaires `fire2-worker`, `fire2-shim`, `fire2-agent`. |
| **SECURITY.md** | Le check `Security-Policy` de Scorecard le cherche ; un lecteur plateforme le cherche aussi. | 15 min | Une adresse de contact, le délai de réponse annoncé, la liste de ce qui est hors périmètre. |

Mon classement par rapport valeur/coût pour fire2 [avis] : licence, description, état du projet dans le README, lien vers `docs/`, CI sans KVM, démo de 60 s, release `v0.1.0`, puis articles.

### 4.2 Contribution et gouvernance : des modèles à adapter

Pourquoi maintenant : l'étude de 2017 trouve un guide de contribution dans 16 % des projets échoués et 72 % des plus étoilés (1.1). Et fire2 a une particularité qu'aucun des projets lus n'a à ce point : **64 des 79 commits hors fusions sont co-signés par Claude** et le dépôt contient 15 fichiers `CLAUDE.md` (1.5), alors que l'auteur veut écrire les snapshots lui-même. Une politique sur les PR écrites par IA est donc une pièce centrale, pas un détail.

Ce que disent trois projets, dans leurs fichiers :

| Projet | Règle sur l'IA | Source |
|---|---|---|
| Litestream | Accueille les contributions assistées pour les corrections et les petites améliorations, à quatre conditions : montrer l'enquête (journaux, fichiers, sortie de debug), définir le périmètre, donner des commandes `go test` exécutables, relire soi-même (« You're responsible for the code you submit ») | [CONTRIBUTING.md, section « AI-Assisted Contributions »](https://raw.githubusercontent.com/benbjohnson/litestream/main/CONTRIBUTING.md), lu le 23/12/2026 |
| E2B (infra) | Ne fusionne pas « AI-generated code where the author can't explain what it does » ; demande d'ouvrir un ticket avant toute fonctionnalité ; liste ce qui n'est « unlikely to be merged » | [CONTRIBUTING.md:35](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/CONTRIBUTING.md#L35) |
| Ghostty (projet personnel d'un mainteneur, hors infrastructure) | Divulguer tout usage de l'IA (outil et étendue) ; comprendre tout le code sans l'outil ; système de « vouch » pour les premiers contributeurs ; pas de médias générés | [AI_POLICY.md](https://raw.githubusercontent.com/ghostty-org/ghostty/main/AI_POLICY.md) et [CONTRIBUTING.md](https://raw.githubusercontent.com/ghostty-org/ghostty/main/CONTRIBUTING.md), lus le 23/12/2026 |

Le « vouch » de Ghostty est trop lourd pour fire2 [avis] : fire2 n'a pas de flot de PR à filtrer (0 ticket, 1 étoile). La combinaison Litestream + E2B (preuve exécutable, auteur capable d'expliquer) suffit et se vérifie par la CI, qui joue le rôle du relecteur.

**`CONTRIBUTING.md` à adapter** (anglais, car c'est la langue du README ; voir 4.4) :

```markdown
# Contributing to fire2

fire2 is a one-person project built in spare time, to learn how a sandbox
orchestrator works and to be shown as a portfolio piece. It is free and will not
be monetised. I answer issues within 14 days; the project may be paused, and the
README says so when it is.

## Welcome
- Bug reports: the command, the output, and the versions (fire2 commit,
  Firecracker, guest kernel, host kernel).
- Bug fixes, with a test that fails first. `make test` must pass.
- Docs: install notes for another Ubuntu LTS host, typos, unclear sentences.
- Test scenarios, especially in `test/divergence`.

## Open an issue first
New runtime images, API changes, anything that touches the jailer, the shim or
the network.

## Not accepted (please do not spend time on these)
- Snapshots. I am writing this part myself to learn it. Bug reports and
  reproductions are welcome; code is not, for now.
- SaaS features: billing, organisations, paid quotas.
- An E2B-compatible API in this repository.
- Other host distributions or architectures (Ubuntu LTS, x86_64 only).
- Large changes without tests; style-only changes.

## AI-assisted contributions
Using AI to write code is fine; I do it too (see the `Co-Authored-By` trailers).
- Say which tool you used, and for what, in the PR description.
- You must be able to explain every line without the tool. A PR whose author
  cannot is closed.
- Show the evidence: the failing test or the log, and the exact `go test`
  command that proves the fix.
- State what the PR does and does not do.
- Write issues and comments yourself, or edit them before posting.
```

**Modèle de PR** (`.github/pull_request_template.md`) : quatre cases : « Problème et preuve (test ou journal) », « Commande exécutée », « Outil d'IA utilisé et pour quoi (ou *aucun*) », « Ce que ce PR ne fait pas ». Aucune case n'est une barrière technique ; elles guident la relecture.

**`SECURITY.md` à adapter** :

```markdown
# Security policy

fire2 runs untrusted code in Firecracker microVMs. Please report vulnerabilities
privately: use "Report a vulnerability" in the Security tab of this repository
(GitHub private vulnerability reporting) or write to <contact address>.

- I acknowledge within 14 days. This is a spare-time project: no bounty, no SLA.
- Supported: the latest release and `main`.
- In scope: escape from a sandbox (jailer, cgroup, vsock, agent), access from a
  sandbox to the host or to the control plane, authentication bypass in the API.
- Out of scope: denial of service against the public demo instance, findings that
  need root on the worker, anything on a Firecracker version that is no longer
  supported upstream.
- Please do not test against the public demo instance beyond a single proof.
```

Le signalement privé de GitHub s'active dans *Settings, Security and quality, Advanced Security, Private vulnerability reporting, Enable* (réservé aux propriétaires et administrateurs d'un dépôt public : [docs GitHub](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository), lu le 23/12/2026). Cela évite de publier une adresse e-mail.

**Bloc « état du projet » du README** (à mettre sous le titre, remplace le paragraphe « Project status » périmé du README) :

```markdown
## Status
Active, one person, spare time. Last release: vX.Y.Z (date). I answer issues
within 14 days. The project can go quiet for weeks; when it does, this section
says so.

Works today: create, exec, delete a sandbox; several workers; jailer-confined
VMs; boot to first command in about 0.45 s (README; re-measure before publishing).
Not yet: network inside the sandbox, snapshots, files API, streaming, more than
one vCPU. Snapshots are written by hand, as a learning project; the rest is
written with AI assistance and reviewed by the author.
```

Preuves de réussite : `gh api repos/Nallanos/fire2/community/profile --jq .health_percentage` passe de 14 à 85 ou plus ; `CONTRIBUTING.md`, `SECURITY.md`, la licence et un modèle de PR sont à la racine ou sous `.github/`.

### 4.3 Dépendances, licences et choix de la licence

**Méthode** : copie du clone au commit `3ab2f45`, puis `go list -deps -f '{{if .Module}}{{.Module.Path}} {{.Module.Version}} {{.Module.Dir}}{{end}}' ./cmd/...` : les modules réellement compilés dans les huit binaires (`cmd/agent`, `api`, `devtoken`, `fire2-shim`, `firecracker-smoke`, `keepalive`, `mcp`, `worker`), sans les dépendances de test. Le type de licence est lu dans le fichier `LICENSE` de chaque module du cache (heuristique sur le texte ; 38 modules, tous avec un fichier).

| Licence | Modules | Exemples |
|---|---|---|
| MIT | 17 | chi, cors, pgx, uuid, vsock |
| BSD-3 | 11 | `golang.org/x/*`, protobuf |
| Apache-2.0 | 4 | grpc, genproto, `modelcontextprotocol/go-sdk`, `gopkg.in/yaml.v3` |
| MPL-2.0 | 5 | les cinq modules `riverqueue/river*` |
| ISC | 1 | go-spew |
| GPL ou LGPL | **0** | |

Lecture [déduction] :

- **Rien n'oblige une licence copyleft forte.** Apache-2.0 et MIT sont compatibles avec tout ce qui est compilé. Les trois obligations pratiques : conserver les avis de droit d'auteur (MIT, BSD, ISC), fournir la licence et le fichier `NOTICE` s'il existe (Apache-2.0), et pour MPL-2.0 **indiquer où trouver le code source des fichiers sous MPL** quand on distribue un binaire (« You must inform the recipients where they can get the source for the MPLed code », [FAQ MPL, Q8](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)). Le copyleft de la MPL s'arrête au fichier : le code de fire2 qui importe River n'est pas contaminé (même FAQ, Q1 et Q11). River n'est pas modifié ici : un lien vers son dépôt suffit [déduction, à confirmer en relisant le texte de la licence].
- **Le go-sdk MCP est en transition** : son `LICENSE` dit que le projet passe de MIT à Apache-2.0, que le nouveau code est sous Apache-2.0 et que certaines contributions restent sous MIT (`LICENSE`, premier paragraphe, version v1.9.1 lue dans le cache de modules). Les deux sont permissives : sans conséquence pour fire2.
- **À fournir dans les releases** : un fichier `THIRD_PARTY_LICENSES` généré (l'outil `go-licenses` de Google sert à cela : sa commande `report` liste les licences d'un paquet, voir son [README](https://github.com/google/go-licenses)) : 15 minutes une fois, en CI ensuite.
- **Front** : `web/package-lock.json` liste 74 paquets : 58 MIT, 12 MPL-2.0 (tous des binaires de `lightningcss`, un outil de construction), 2 Apache-2.0, 1 ISC, 1 BSD-3-Clause. Le code publié est celui de React, qui est sous MIT ; je n'ai pas vérifié lequel de ces paquets finit dans le paquet de production [incertain].
- **Dépendances de test** (testcontainers, testify…) : non auditées, non distribuées.
- **Un défaut de `go.mod`** : le chemin du module est `github/nallanos/fire2`, sans point dans le premier élément. Le guide des modules Go exige que cet élément « must contain at least one dot » et dit que `go` ne résout pas par le réseau les chemins sans point ([go.dev/ref/mod](https://go.dev/ref/mod)). Conséquence [déduction, non exécutée] : `go install github.com/Nallanos/fire2/cmd/mcp@latest` ne peut pas fonctionner, alors que c'est la façon naturelle d'installer le serveur MCP. Passer à `github.com/Nallanos/fire2` est un renommage mécanique des imports, à faire avant le premier tag. Garder la casse du compte GitHub : Go distingue les majuscules, et un chemin déclaré en minuscules ne correspondrait pas à une demande `github.com/Nallanos/…` (erreur « module declares its path as… ») [déduction, non exécutée].

**Choix** [avis] : **Apache-2.0**, pour la clause de brevets et parce que c'est la licence d'E2B et de Litestream ; MIT si l'auteur préfère un texte plus court. Les deux ne posent aucun problème avec les dépendances. Ne pas choisir GPL ou AGPL : elles feraient fuir exactement les lecteurs qu'un portfolio cherche (cela relève d'un jugement, aucune source lue ne mesure l'effet).

**Les images : le vrai risque de licence n'est pas dans `go.mod`.** [code, doc]

- Le rootfs vient de l'image Ubuntu 24.04 du CI de Firecracker, qu'on modifie (agent ajouté, unités masquées, clés SSH retirées : [README.md, « The sandbox root filesystem »](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L162-L186), [rootfs/install-agent.sh:1-14](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L1-L14)). La procédure de Firecracker la télécharge depuis un bucket S3 de leur CI ([getting-started.md:134-170](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/getting-started.md#L134-L170)).
- La politique de propriété intellectuelle de Canonical dit : « You can redistribute Ubuntu, but only where there has been no modification to it », et : « Any redistribution of modified versions of Ubuntu must be approved, certified or provided by Canonical » ; sinon il faut « remove and replace the Trademarks » ([canonical.com/legal/intellectual-property-policy](https://canonical.com/legal/intellectual-property-policy), lu le 23/12/2026). Elle réserve l'usage libre à l'usage « personal, or in the case of organisations, internal », mais une autre phrase du même texte parle de modifier Ubuntu pour un usage « personal or internal commercial » : la lecture n'est pas nette [incertain]. **Publier un `rootfs.ext4` modifié dans une release est donc le cas à éviter** [déduction, pas un avis juridique].
- Le noyau est sous GPL-2.0. Distribuer un binaire `vmlinux` oblige à fournir le code source correspondant ou une offre écrite valable trois ans (GPLv2 § 3, [gnu.org](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html)). Firecracker dit que ses noyaux sont construits depuis des étiquettes `microvm-kernel-*` du dépôt Amazon Linux, avec ses configurations de `resources/guest_configs/` ([kernel-policy.md:44-50](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L44-L50)).
- **Recette plutôt que binaire** : le dépôt contient déjà `make rootfs ROOTFS_BASE=…`. Il suffit d'y ajouter un script qui télécharge la base chez Firecracker (comme leur guide), et de ne **jamais** attacher `vmlinux` ni `rootfs.ext4` aux releases. Si le projet doit un jour publier un noyau, joindre le numéro de version, la configuration et le lien vers les sources exactes. Les binaires de Firecracker sont sous Apache-2.0 ([LICENSE](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/LICENSE)) et peuvent être redistribués, mais le plus simple est de les télécharger depuis leur release (`sha256` publié à côté : la tâche Ansible le fait déjà).
- Le dépôt ne publie pas d'adresse de téléchargement des images (`firecracker_rootfs_url` est vide par défaut, [defaults/main.yml:48](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L48)) : qui publie une image modifiée doit en respecter les licences **[incertain, non observé]**.

### 4.4 Où publier, quand, dans quelle langue

**Constats**

- Les projets lus publient en anglais : Litestream, E2B, SlicerVM, Uncloud (tous les billets cités ici) [constat sur les pages lues].
- **Un article de blog n'est pas un « Show HN ».** Les règles de Hacker News listent comme hors sujet « blog posts, sign-up pages, newsletters » ; un Show HN doit être « things people can run on their computers », « ideally without barriers such as signups », et l'auteur doit être là pour répondre ; demander des votes est interdit ([news.ycombinator.com/showhn.html](https://news.ycombinator.com/showhn.html), lu le 23/12/2026). fire2 a deux obstacles : il demande un hôte avec KVM et une machine Linux, et une démo ouverte demande une inscription. Un article va en soumission ordinaire, pas en Show HN.
- Lobsters demande une invitation et recommande que les contenus de l'auteur soient « less than a quarter of one's stories and comments in the last year » ; les comptes de moins de 70 jours ne peuvent pas soumettre leur propre travail ([lobste.rs/about](https://lobste.rs/about), lu le 23/12/2026). Utile seulement si l'auteur y est déjà membre.
- Le seul exemple chiffré de lancement lu est celui d'Uncloud (`pussh`, premier de Hacker News en moins d'une heure) : il vient d'un sous-outil démontrable, dit l'auteur du bilan (1.2).

**Où** [hypothèse] : le dépôt est la source de référence (un `docs/` lisible, déjà prêt pour deux textes) ; un blog ou GitHub Pages sert de copie lisible, avec le dépôt en lien ; Hacker News en soumission ordinaire, une seule fois, quand le dépôt est présentable (licence, README, release : 3.2, 4.1) ; LinkedIn ou un réseau de recrutement si le but est l'embauche, avec le lien du dépôt. Je n'ai trouvé aucune source sérieuse sur le meilleur jour ou la meilleure heure : le seul critère retenu est que l'auteur soit disponible les deux heures qui suivent la publication pour répondre.

**Quand** : pas de calendrier fixe. Un article par jalon fini, pas par date : SlicerVM tient un article environ toutes les trois semaines parce que c'est une société avec un produit ; pour une personne, 17 articles en dix mois (1.2) est un plafond, pas un exemple. Premier article : `state-divergence` (déjà écrit) ; deuxième : le jailer obligatoire ; troisième : réseau, une fois fait.

**Langue : critères de décision.** Le document laissait le choix « à l'auteur » sans règle. En voici une, par type de fichier :

| Fichier | Langue | Raison |
|---|---|---|
| `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `PRIVACY.md` | anglais | c'est ce que lit un contributeur ou un mainteneur d'ailleurs ; le README est déjà en anglais ; GitHub n'a pas de mécanisme de langue |
| `docs/ARCHITECTURE.md` | anglais (déjà) | idem |
| `docs/state-divergence.md` (3 595 mots, en français) | traduire, garder le français à côté | c'est le meilleur document, et un lecteur non francophone ne peut pas le lire ; la traduction est un travail de 3 à 4 h avec relecture [estimation] ; mettre la version française dans `docs/fr/` |
| Articles de blog | anglais d'abord | audience : ingénieurs plateforme et auteurs d'agents ; les termes cherchés (« firecracker », « microvm », « jailer ») sont des termes anglais [hypothèse] |
| Sujets de commit, tickets, discussions | libres | ils servent à l'auteur ; ne pas figer |

Un seul cas où le français l'emporte : si l'objectif est d'être embauché par des entreprises francophones et que l'auteur le sait. Alors publier d'abord en français est défendable, mais cela réduit l'audience mondiale que montrent les projets lus. C'est un compromis de l'auteur ; le critère décisif est **qui doit lire le texte**, pas la langue dans laquelle il est plus facile d'écrire. Inscrire la règle dans `CONTRIBUTING.md` (« docs in English; issues in English or French ») : une règle écrite évite de la rediscuter.

## 5. Tester du KVM en CI gratuite

### 5.1 Ce qui est établi

| Fait | Source |
|---|---|
| Les runners standard GitHub-hosted sont **gratuits et illimités pour les dépôts publics**. `ubuntu-latest` : 4 vCPU, 16 Go de RAM, 14 Go de disque ; il existe aussi des runners ARM Linux de même taille. Pour un dépôt privé, `ubuntu-latest` n'a que 2 vCPU et 8 Go. | [GitHub Docs, Supported runners, lu le 23/12/2026](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) |
| Limites : 6 h par job, 20 jobs simultanés sur le plan GitHub Free (40 en Pro, 60 en Team), 35 jours par run. | [GitHub Docs, Actions limits](https://docs.github.com/en/actions/reference/limits) |
| La page des runners ne mentionne **ni KVM ni `/dev/kvm`** ; elle dit seulement que les runners Linux « support hardware acceleration for Android SDK tools ». | même page |
| Annonce du 2 avril 2024 : l'accélération matérielle (utilisée pour l'émulateur Android) est étendue aux runners Linux de **2 vCPU** (« Previously this feature was only available on runners with 4 or more vCPUs » : donc déjà présente sur les 4 vCPU, ce qu'est `ubuntu-latest` en dépôt public) ; il faut ajouter l'utilisateur du runner au groupe `kvm`, avec une règle udev `KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"` écrite dans `/etc/udev/rules.d/99-kvm4all.rules`, puis un rechargement. | [GitHub Changelog, 2024-04-02](https://blog.github.com/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/) |
| Le README de `nix-installer-action` annonce « Accelerated KVM » pour « open source projects and larger runners » et pose `DETERMINATE_NIX_KVM=1` quand l'hôte le permet. | [README de l'action](https://github.com/DeterminateSystems/nix-installer-action/blob/main/README.md) |
| Alex Ellis, auteur de référence sur Firecracker, écrit que les runners GitHub-hosted manquaient de plusieurs choses, dont « no nested virtualisation », mais **à propos de 2022** (« Our first product … was created in 2022 to address short-comings with GitHub's hosted runners »), et il vend un concurrent (actuated, « managed self-hosted GitHub Actions runners »). L'article est daté 12/02/2025 mais mentionne février 2026 : il a été mis à jour. Il ne parle pas de `/dev/kvm` sur les runners d'aujourd'hui. Avis intéressé, daté, qui ne contredit pas l'annonce de 2024. | [Alex Ellis, 12/02/2025, mis à jour depuis](https://blog.alexellis.io/how-to-run-firecracker-without-kvm-on-regular-cloud-vms/) |
| GitHub écrit, dans la page des runners hébergés : « While nested virtualization is technically possible while using runners, it is not officially supported » et « Any use of nested VMs is experimental and done at your own risk, we offer no guarantees regarding stability, performance, or compatibility ». La page ne parle ni de KVM ni d'accélération matérielle. | [GitHub Docs, runners hébergés, lu le 23/12/2026](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners) |
| Depuis le 2026-10-28, GitHub répartit les jobs Linux « eligible » (runners standard de 2 et 4 cœurs, et larger runners de 2 et 4 cœurs sans configuration spéciale) entre Azure et **AWS**, sous la même étiquette ; l'utilisateur ne choisit pas le cloud (plans Free, Pro et Team : automatique). | [GitHub Changelog, 2026-10-28](https://blog.github.com/changelog/2026-10-28-github-actions-adds-multi-cloud-compute-to-improve-reliability/) |
| Ticket ouvert le 2026-12-01 : sur un `ubuntu-24.04` placé chez AWS (`m8id.xlarge`, Xeon 6975P-C, noyau `7.0.0-1018-aws`, `kvm_intel nested=Y`), des invités KVM échouent à l'entrée de VM (`KVM: entry failed, hardware error 0x7`) quand beaucoup vivent ensemble : 4 invités de 4 vCPU, 0 échec sur 36 ; 64 invités d'1 vCPU, 106 échecs sur 576 ; **0 échec sur les runners placés chez Azure** (AMD EPYC sous Hyper-V, noyau `7.0.0-1020-azure`). Reproduit avec libkrun dans un autre projet. Un commentateur sort le problème des runners : sur des instances EC2, épingler chaque processus VMM à un seul CPU a supprimé les pertes (0 perte sur 1 100 démarrages ; sans épinglage, 8 essais sur 12 perdaient des invités), et il le trouve aussi avec **Firecracker 1.17**. Ticket ouvert à la date de lecture (dernière activité le 2026-12-16). | [runner-images#15441](https://github.com/actions/runner-images/issues/15441) |
| Ticket du 2026-12-09, fermé le lendemain : sur des runners AMD sous Hyper-V, un invité en KVM imbriqué perd une écriture de CR8 quand une interruption est en attente. La réponse (compte à préfixe `v-`, comme ci-dessus) : la solution « involves deep testing of virtualization and changes in our backend - not the Runner Images themselves », et pour des résultats stables « we recommend you to use self-hosted GitHub runners ». | [runner-images#15497](https://github.com/actions/runner-images/issues/15497) |
| Runners ARM : `/dev/kvm` existait sur `ubuntu-24.04-arm` et a disparu sur `ubuntu-26.04-arm` (image 20260707.563, ticket #14549, ouvert et fermé le 2026-08-12 ; deux commentaires du 2026-12-07 disent qu'il manque aussi sur les images ARM actuelles, sans preuve lue). Réponse sur #14062 (fermé le 2026-08-20) d'un compte à préfixe `v-` de l'équipe des images (statut « contributor » sur GitHub, appartenance à GitHub non confirmée) : « the ARM64 hosted fleet doesn't surface a nested KVM device », « This is a host/hypervisor limitation, not something the runner image can add, and nested virtualization isn't officially supported on GitHub-hosted runners in general » ; le seul chemin est un runner ARM64 auto-hébergé sur machine physique. **Pas de KVM ARM gratuit pour fire2.** | [runner-images#14062](https://github.com/actions/runner-images/issues/14062), [#14549](https://github.com/actions/runner-images/issues/14549) |
| Larger runners : 4 cœurs Linux x64 à 0,012 USD la minute, 8 cœurs à 0,022 ; « Larger runners are not free for public repositories » ; et ils s'ajoutent à une **organisation** (« Organization owners can add a larger runner to an organization »). Leur page ne parle pas de KVM. fire2 appartient à un compte personnel (`Nallanos`, type `User`, API GitHub) : il n'a pas accès aux larger runners sans créer une organisation [déduction]. | [tarifs](https://docs.github.com/en/billing/reference/actions-runner-pricing), [gestion](https://docs.github.com/en/actions/how-tos/manage-runners/larger-runners/manage-larger-runners), [concept](https://docs.github.com/en/actions/concepts/runners/larger-runners) |
| Runners tiers qui annoncent KVM : RunsOn exige des instances EC2 x64 à virtualisation imbriquée et l'étiquette `nested-virt` ; arm64 non pris en charge ; vérification par `test -c /dev/kvm` puis `kvm-ok`. | [RunsOn, nested virtualization](https://runs-on.com/docs/runners/capabilities/nested-virtualization/) |

### 5.2 Ce que font des projets réels

| Projet | Où tournent les tests qui ont besoin de KVM | Source |
|---|---|---|
| **drafter** (Firecracker, Go ; **dépôt archivé**, dernier push 2025-10-13, API GitHub) | Sur **`ubuntu-latest`** : le job `fc-tests` installe Go, active KVM via `DeterminateSystems/nix-installer-action` (étape nommée « Setup kvm »), copie un Firecracker et un jailer fournis dans le dépôt (`fc/firecracker_jun10`), télécharge des blueprints, puis `go test -exec sudo … --tags integration`. | [tests.yaml:21-68](https://github.com/loopholelabs/drafter/blob/c963a0e4938cd9409176b7b1c780e498dc0bbc61/.github/workflows/tests.yaml#L21-L68) |
| **E2B (infra)** | Le shard orchestrateur « needs modprobe nbd and /dev/kvm » : il reste sur un runner à part, `infra-tests`, pendant que les autres vont sur Blacksmith. | [pr-tests.yml:24-25 et 122](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/.github/workflows/pr-tests.yml#L24-L25) |
| **microsandbox** | Une variable de dépôt `CI_LINUX_KVM_RUNNER` choisit le runner KVM ; à défaut, un runner auto-hébergé `self-hosted-ubuntu-2404-x64`. Les suites KVM complètes ne tournent que si le runner n'est pas auto-hébergé ; sinon elles se limitent à `standard` et `fixtures`. Les jobs KVM contiennent une étape « Ensure /dev/kvm access (hosted Linux) » (`sudo chmod 0666 /dev/kvm` si `runner.environment == 'github-hosted'`) : le projet prévoit donc un runner hébergé GitHub avec `/dev/kvm`, mais la valeur de la variable n'est pas visible (**[incertain]** : standard ou larger runner payant). | [check.yml:158-186 et 1969](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/.github/workflows/check.yml#L158-L186) |
| **CubeSandbox** | Un workflow à la demande sur un runner auto-hébergé avec accès au cluster et à `/dev/kvm`. | [memory-reclaim-e2e.yml:1-4](https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/.github/workflows/memory-reclaim-e2e.yml#L1-L4) |

Je n'ai **pas** pu vérifier qu'un run récent de drafter est passé : l'API Actions de ce dépôt ne renvoie aucun run (`total_count: 0`), et le dernier changement du workflow date de septembre 2025. Le fait solide est donc : un projet Firecracker déclare le faire ; il n'est pas prouvé que ça passe aujourd'hui.

### 5.3 Ce qu'exige fire2 en plus de KVM

Les tests d'intégration du jailer ont besoin de « root, KVM and a thin pool » ([ARCHITECTURE.md:84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L84), [jailer_e2e_test.go:6](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L6)), derrière le tag de build `jailer_e2e`. Il faut donc aussi : cgroup v2, `dmsetup` et un pool dm-thin (un fichier de boucle suffit en principe, [hypothèse non testée]), un noyau `vmlinux` et un rootfs (que `make rootfs` construit sans root à partir d'une base Ubuntu), Firecracker et son jailer. Une note de ARCHITECTURE.md ligne 90 prévient qu'un processeur sans XSAVE refuse Firecracker 1.16.1 (c'est le cas de la machine KVM de l'auteur, un Atom C2750, qui ne démarre Firecracker que grâce à un script `ptrace` hors dépôt) : les processeurs des runners hébergés devraient avoir XSAVE, mais je ne l'ai pas vérifié ; le premier pas du job de CI est donc `grep -c -w xsave /proc/cpuinfo` (non nul), avant même `ls /dev/kvm`. Le cas est plus grave pour les snapshots : sans XSAVE, `KVM_SET_XCRS` rend `-EINVAL` et Firecracker l'appelle sans condition à la restauration, donc un snapshot se prendrait mais ne se restaurerait pas ([31](31-firecracker-snapshots.md) §14.4, code lu, non exécuté) ; un runner de CI sans XSAVE ne pourrait pas tester les étapes de snapshot. Liste des exigences d'une machine et commandes d'observation : [32](32-firecracker-securite-prod.md) §8.1.

La suite `test/divergence` **n'a pas besoin de KVM ni de root** : seul Firecracker y est simulé ([test/divergence/CLAUDE.md:15](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L15)). Elle demande Docker (un Postgres par scénario). C'est la meilleure candidate pour une première CI.

### 5.4 Plan en trois niveaux

1. **Niveau 0, sans KVM (à faire en premier)** : `go build ./...`, `go vet ./...`, `make test` (Makefile:9-10 : `go test ./...`), puis `go test -tags integration ./...` avec Docker (présent sur `ubuntu-latest`). Couvre la logique d'orchestration et le banc de divergence.
2. **Niveau 1, job sonde KVM** (protocole ci-dessous). Il est **informatif** (`continue-on-error: true`, jamais requis pour fusionner) et se lance en `workflow_dispatch` puis chaque semaine. Il tranche la question *pour ce dépôt*, sans dépendre d'un blog ni d'une annonce centrée sur Android.
3. **Niveau 2, si la sonde est verte sur dix copies et deux semaines** : un job `kvm-smoke` qui construit `fire2-shim`, le rootfs et le pool, puis lance un seul scénario (`TestJailer…` le plus court). Sur déclenchement manuel (`workflow_dispatch`) et en planification hebdomadaire, **pas à chaque PR**, pour limiter la fragilité.
4. **Repli** : un runner auto-hébergé est **déconseillé pour un dépôt public** : « Self-hosted runners should almost never be used for public repositories… any user can open pull requests against the repository and compromise the environment » ([GitHub Docs, Secure use](https://docs.github.com/en/actions/reference/security/secure-use)). Si le niveau 2 échoue, garder les tests KVM en local avec `make` et publier la dernière sortie dans le dépôt (par exemple `docs/last-e2e.txt` avec le commit et la date). Si l'auteur y tient, un worker privé relié par un dépôt privé miroir reste possible, mais coûte du soin.

**Protocole de la sonde** [déduction, rien n'a été lancé : cette machine n'a pas `/dev/kvm`, et le dépôt fire2 est en lecture seule pour ce travail]. Étiquette fixe `ubuntu-24.04` (pas `ubuntu-latest`, qui bouge), `timeout-minutes: 15`.

Étape A, **où suis-je** (sans rien changer) :

```bash
uname -r
lscpu | grep -E 'Model name|Hypervisor vendor|Virtualization'
grep -cE '(vmx|svm)' /proc/cpuinfo || true      # 0 = pas de virtualisation matérielle exposée
cat /sys/class/dmi/id/product_name              # ex. m8id.xlarge chez AWS
cat /sys/module/kvm_intel/parameters/nested /sys/module/kvm_amd/parameters/nested 2>/dev/null || true
stat -fc %T /sys/fs/cgroup                      # cgroup2fs attendu (le jailer de fire2 impose cgroup v2)
ls -l /dev/kvm || true
```

`Hypervisor vendor` vaut `KVM` sur les hôtes AWS et `Microsoft` sur les hôtes Azure dans le ticket #15441 : la sonde note donc **le cloud**, sans lire le journal de démarrage du job.

Étape B, **droits** : la règle de l'annonce de 2024, telle que publiée.

```bash
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm
ls -l /dev/kvm && test -r /dev/kvm && test -w /dev/kvm && echo KVM_RW_OK
```

Étape C, **ouverture réelle** : `KVM_GET_API_VERSION` doit rendre 12 (« the constant KVM_API_VERSION (=12) », [docs.kernel.org](https://docs.kernel.org/virt/kvm/api.html)).

```bash
python3 -c "import fcntl,os; print(fcntl.ioctl(os.open('/dev/kvm', os.O_RDWR), 0xAE00))"
```

Étape D, **un vrai démarrage Firecracker minimal**, sans API, avec le fichier de configuration (c'est aussi ce que fait fire2 : `--config-file`, [shim/server.go:200](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L200)) :

1. Télécharger l'archive de la release et son `.sha256.txt` (la release v1.19.0 publie `firecracker-v1.19.0-x86_64.tgz` et `firecracker-v1.19.0-x86_64.tgz.sha256.txt`), puis `sha256sum -c`.
2. Récupérer un noyau et une image Ubuntu du CI de Firecracker avec les commandes de leur guide ([getting-started.md:134-170](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/getting-started.md#L134-L170)), convertir la squashfs en ext4 (`unsquashfs`, `mkfs.ext4 -d`).
3. Écrire `vm.json` avec `boot-source` (`kernel_image_path`, `boot_args` = `console=ttyS0 reboot=k panic=1 pci=off init=/bin/echo hello-from-guest`), `drives` (une seule, `is_root_device`, lecture seule) et `machine-config` (1 vCPU, 256 Mio).
4. `timeout 60 ./firecracker --no-api --config-file vm.json > serial.log` (`--no-api` est documenté : [getting-started.md:434-438](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/getting-started.md#L434-L438)).
5. **Réussite** : une ligne qui est exactement `hello-from-guest` : `tr -d '\r' < serial.log | grep -qx hello-from-guest`. Un simple `grep` ne prouve rien : le noyau recopie la ligne de commande (`init=/bin/echo hello-from-guest`) dans le journal série avant de lancer quoi que ce soit. Le noyau lance `echo` comme init, puis panique et redémarre (`panic=1`, `reboot=k`) : Firecracker sort seul, sans attendre le délai.

Étape E, **publier les preuves** : `serial.log`, les sorties de A à C et le temps de chaque étape, en artefact du job.

**Critère de décision** : un seul run vert ne prouve rien (le ticket #15441 montre des jobs identiques réussissant ou échouant selon le cloud). Lancer la sonde en matrice de 10 copies, plusieurs fois sur deux semaines. Vert partout = niveau 2 possible. Vert seulement chez Azure ou rouge de temps en temps = garder les tests KVM en local, et publier la dernière sortie dans le dépôt.

**Pièges déjà documentés** :

- Le placement chez AWS ou Azure n'est pas au choix de l'utilisateur (changelog du 2026-10-28). Les échecs du ticket #15441 apparaissent quand beaucoup d'invités vivent ensemble ; la sonde (1 invité) ne les verrait pas. Les tests jailer de fire2 qui lancent plusieurs VM en parallèle sont donc à écrire avec peu d'invités à la fois, ou à épingler un CPU par processus Firecracker (piste du ticket, non testée ici) [hypothèse].
- Le noyau des runners (`7.0.0-1018-aws`, `7.0.0-1020-azure` dans les tickets) ne figure pas dans les noyaux hôtes que Firecracker valide (5.10, 6.1 et 6.18, [kernel-policy.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L24-L30)) : un échec ne dit pas forcément que fire2 est en cause.
- GitHub n'a rien promis : « no guarantees regarding stability, performance, or compatibility ». Une sonde qui passe aujourd'hui peut casser après une mise à jour d'image.
- Les larger runners ne sont pas gratuits sur un dépôt public, demandent une organisation, et rien de ce qui a été lu ne dit qu'ils exposent KVM : ne pas les compter dans le plan.

Limites à connaître : 6 h par job ; un runner gratuit se paie en variabilité (disque de 14 Go, hôtes partagés) : les mesures de latence prises en CI **ne sont pas comparables** aux mesures de ARCHITECTURE.md. Ne jamais publier un chiffre de performance venu de la CI hébergée sans l'étiqueter.

## 6. Le minimum d'entretien réaliste

Estimation [déduction] à partir de ce qui est mesuré plus haut. Aucune source ne donne ce chiffre pour un projet tel que fire2.

| Tâche | Fréquence | Durée | Justification |
|---|---|---|---|
| Mettre à jour Firecracker, jailer et leur somme de contrôle | regarder les releases chaque mois, monter au plus une fois par trimestre, au plus tard un mois avant la fin du soutien minimal de la mineure épinglée (règle D7 de [83](83-architecture-cible.md)) | 4 à 8 h la première fois, 2 à 3 h ensuite (6.1) | Le support minimal est de 6 mois par version ([RELEASE_POLICY.md:96](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/RELEASE_POLICY.md#L96)). 5 versions mineures sont sorties en 2026 (1.15 en mars, 1.16 en juin, 1.17 en septembre, 1.18 en novembre, 1.19 en décembre). fire2 est sur 1.16.1 ([defaults/main.yml:38](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38)), version dont le support s'est terminé le 2026-12-03 : c'est **la première dette à payer**. Prévoir aussi la somme de contrôle `aarch64` si un jour un worker ARM est voulu (seule la somme x86_64 est présente). |
| Mise à jour des dépendances (Go, npm, actions) | mensuelle, automatisée | 1 h par mois, moins avec un bot | Activer Dependabot ou Renovate (E2B : 48 commits de `renovate[bot]` parmi les 300 derniers du clone, premier contributeur en nombre). Les alertes de sécurité sont aujourd'hui **désactivées** (API : « Dependabot alerts are disabled »). |
| Relire une alerte CI rouge | à chaque rouge | 30 min | Seulement s'il y a une CI. |
| Répondre aux issues et PR | 1 passage par semaine | 1 h par semaine → 4 h par mois | Le guide propose d'annoncer un délai de réponse (« within 7 days » dans l'exemple d'opensource.guide). Annoncer plus long : 14 jours. |
| Vérifier que les instances que tu héberges et leurs secrets sont sains | mensuelle | 30 min | Jeton Tailscale, certificat, base. |
| Une release avec changelog | à chaque jalon (environ 1 par mois) | 30 min | Voir 4. |

Total : **environ 5 à 8 h par mois** en moyenne, en comptant les 4 à 8 h de Firecracker étalées sur 4 à 6 mois (6.1). Avec Dependabot et un délai de réponse de 14 jours, **4 h par mois** est un plancher honnête. Sous ce plancher, il vaut mieux déclarer le projet en pause que le laisser se dégrader en silence.

Phrase à mettre dans le README [hypothèse] : « État : développement actif, une personne, sur du temps libre. Réponse aux issues sous 14 jours. Le projet peut être mis en pause : dans ce cas ce README le dit ». Elle coûte une minute et supprime l'ambiguïté qui fait paraître un dépôt abandonné.

### 6.1 Effort de la mise à jour Firecracker 1.16.1 vers 1.19.0

**Décision (23/12/2026, tranchée dans D7 de [83](83-architecture-cible.md)).** Cible 1.19.0 en une seule montée, avant le premier tap ; repli 1.18.0 si une issue ouverte propre à la 1.19.0 (absente de la 1.18.0) touche la surface de fire2 ou si le contrôle de l'auteur échoue. Les comparaisons ci-dessous (surface, changelogs) ont été recoupées sur le swagger, `main.rs` du jailer et `persist.rs` de chaque tag : aucune clé de `vm.json` ni option du jailer n'a changé de 1.16.1 à 1.19.0.

**Ce que fire2 touche de Firecracker** [code] : une seule requête sur l'API (`GET /`, [state.go:31](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L31)), quatre clés de configuration (`boot-source`, `drives`, `machine-config`, `vsock`, [client.go:204-230](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L204-L230)), et neuf options du jailer : `--id`, `--exec-file`, `--uid`, `--gid`, `--chroot-base-dir`, `--cgroup-version 2`, `--parent-cgroup`, `--cgroup`, `--resource-limit` (pour `no-file` et `fsize`), puis, après `--`, deux arguments de Firecracker lui-même, `--api-sock` et `--config-file` ([shim/jail.go:55-72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L55-L72)). Cette surface est petite : c'est la raison pour laquelle la mise à jour est peu risquée.

**Ce que disent les changelogs** (`CHANGELOG.md` de Firecracker au commit `4c43556`, et notes de la release 1.16.2) :

| Version | Changement | Effet sur fire2 |
|---|---|---|
| 1.16.2 (2026-09-10) ; le même correctif #6100 est aussi dans la 1.17.0 | Corrige une file vsock bloquée après pause puis reprise (#6100), une boucle d'attente de la file vsock (#6031, #6041, #6077 : jusqu'à environ 50 % de CPU hôte en moins par Gbit/s, mais environ 15 % de débit hôte vers invité en moins sur les petites VM d'un vCPU des Intel les plus récents), un blocage du journal sur `SIGPIPE` (#6086, #6143), un bug de CPUID avec les hôtes 6.18 (#6120). **Change le format des snapshots** : un snapshot de la 1.16.2 ne se charge pas en 1.16.0 ou 1.16.1, et inversement | L'agent de fire2 parle par vsock : c'est le canal le plus touché, en bien. Aucun snapshot n'existe encore, donc pas de dégât |
| 1.17.0 (2026-09-10) | Change le modèle de processeur T2S, ne retient la valeur `CLIRD_EL1` que sur les hôtes 6.10 ou plus | Sans effet : fire2 n'utilise ni modèle de CPU ni ARM |
| 1.18.0 (2026-11-09) | Ajoute les « Nitro Sandboxes » (`/dev/nitro_enclaves`) | Sans effet |
| 1.19.0 (tag du 2026-12-16, page de release du 17/12) | `machine-config` refuse une `mem_size_mib` hors des limites d'adressage (#6357) ; le jailer crée mieux `/dev/userfaultfd` pour les minors inférieurs à 100 (#6490) ; `InstanceStart` quitte Firecracker au lieu de rester en pré-démarrage si les vCPU ne reprennent pas (#6362) ; les invités sur hôte AMD n'ont plus de PMU (#6548) ; **snapshot version 13.0.0** (#2046) ; la limite `fsize` du jailer doit couvrir la mémoire plus la région hot-plug **seulement** avec un périphérique vhost-user (#6233) | 256 Mio est loin des limites. `InstanceStart` : fire2 démarre par `--config-file`, le démarrage est à l'intérieur de Firecracker ; un échec de reprise y fait sortir le processus, que le shim voit déjà comme une VM morte [déduction à tester]. `fsize` : sans vhost-user, sans effet |
| Non publié (`main`) | Sur x86_64, les invités ne voient plus VMX ou SVM par défaut (#6589) | Un changement bienvenu pour fire2 (pas d'imbrication) ; à surveiller dans 1.20 |

Aucun des changelogs 1.17 à 1.19 ne renomme une option du jailer ni une clé de configuration utilisée par fire2 (recherche des mots `jailer`, `config-file`, `machine-config`, `drive`, `vsock`, `boot`, `deprecat` et `removed` dans les sections Changed, Removed, Deprecated et Fixed). La section Deprecated de 1.19 est vide ; la section Removed ne retire que les fichiers de modèles de CPU des archives de release.

**Noyau invité** : le guide de Firecracker valide des noyaux invités 5.10, 6.1 et 6.18 ; la prise en charge minimale du 6.1 invité court jusqu'au 2026-09-02, celle du 6.18 jusqu'au 2028-06-01 (mais la CI ne valide le 6.18 invité que depuis la 1.17.0 : [22](22-e2b-templates-rootfs.md) §5.2) ([kernel-policy.md:34-38](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L34-L38)). La version du noyau qu'utilise fire2 n'est pas dans le dépôt (`firecracker_kernel_url` est vide par défaut) : **[incertain]**. Si c'est un 6.1, passer au 6.18 du CI de Firecracker fait partie du chantier.

**Images** : le rootfs de fire2 vient d'un Ubuntu 24.04 du CI de Firecracker, construit avec l'agent dedans (`make rootfs`) ; il ne contient aucun module de noyau (« the kernel has what it needs built in », `rootfs/masked-units`), donc il n'est lié qu'au noyau et pas à Firecracker lui-même.

**Étapes et temps** [estimation, non mesurée] :

| Étape | Temps |
|---|---|
| Lire les changelogs 1.17 à 1.19 : fait ci-dessus, 30 min à refaire pour la suivante | 0,5 h |
| Changer `firecracker_version` et la somme de contrôle ([defaults/main.yml:38-39](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38-L39)) : la release publie un `.sha256.txt` par architecture | 0,25 h |
| Mettre à jour les chaînes `1.16.1` dans le test factice, la doc ARCHITECTURE (lignes 27, 67 et 90) et les commandes de la doc | 0,5 h |
| Lancer les tests unitaires et le banc de divergence (sans KVM) | 0,25 h |
| Lancer la suite `jailer_e2e` sur une machine avec KVM, cgroup v2 et dm-thin ; corriger. Le contournement XSAVE de ARCHITECTURE.md:90 (un script `ptrace` hors dépôt qui force `KVM_CAP_XCRS` sur la machine de test) est à refaire passer : la liste des capacités exigées et l'appel `set_xcrs` sont **identiques** en 1.16.1 et sur le commit `4c43556` (1.19.0 + 20 commits : [31](31-firecracker-snapshots.md) §14.4), donc le script devrait encore servir pour **démarrer**, mais ce que la 1.19 change autour reste à vérifier sur la machine [déduction, non essayé] ; il ne couvre pas la restauration | 1 à 3 h |
| Refaire la mesure « Measured limits » (la 1.16.1 y est citée ligne 67) et le temps de démarrage | 1 à 2 h |
| Déployer sur un worker avec Ansible, vérifier avec `make ansible-smoke` | 0,5 à 1 h |
| Total | **4 à 8 h** (2 à 3 h pour une mise à jour de routine, quand la machine de test est prête et que la doc est à jour) |

**Piège à retenir pour les snapshots** : le format a changé dans un correctif (1.16.2) et dans une version mineure (1.19.0 : 13.0.0), et la doc de Firecracker dit que les snapshots doivent être repris « on an software and hardware configuration which is identical to what they were generated on » ([snapshot-support.md:780-787](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L780-L787) ; le versionnement des snapshots est décrit aux lignes 185-193). Notion à approfondir par l'auteur : un snapshot est lié à une version de Firecracker, à un modèle de CPU et à un noyau hôte ; **où** le stocker et **combien de temps** le garder en dépend. Ne mettre aucun snapshot dans une release.

### Ce qu'il faut refuser

D'après les modèles de Litestream et de opensource.guide, et d'après la situation de fire2 :

1. **Les PR de fonctionnalité sur les snapshots** : c'est le terrain d'apprentissage de l'auteur. Corrections de bugs oui, fonctionnalité non.
2. **Les demandes de SaaS** : facturation, comptes multi-organisation, quotas payants. fire2 est gratuit et ne sera jamais monétisé ; une instance publique avec quotas est un métier à part (c'est ce que fait E2B, voir les autres documents).
3. **La compatibilité d'API E2B**, tant que fire2 n'a pas ses propres fondations : chaque endpoint à imiter est un contrat à maintenir seul. Une couche d'adaptation peut venir plus tard, séparée.
4. **Les runtimes en grand nombre** : trois images (Node, Python, Go) ou moins, avant d'accepter une quatrième. Chaque image est une surface de mise à jour.
5. **Les distributions et architectures hors cible** : un seul système d'exploitation hôte (Ubuntu LTS), une architecture (x86_64) tant que personne ne maintient l'autre.
6. **Le support d'installation à distance** : les demandes d'aide par message privé. Une question publique, une issue, une réponse écrite qui sert à tous.
7. **Les feuilles de route de tiers** : « ajoute Kubernetes », « ajoute Windows ». Une réponse standard, un lien vers le périmètre.
8. **Une instance publique ouverte** sans quotas ni mention légale (voir 3.3 à 3.5).

## 7. Ce que ça change pour fire2

**À copier**

- Le `CONTRIBUTING` à trois listes de Litestream (accepté, à discuter, refusé), avec le motif « burnout » écrit.
- La cadence d'un billet technique court par mécanisme (SlicerVM), en réutilisant ce qui est déjà écrit (`state-divergence.md`, le jailer).
- La franchise sur les limites d'Uncloud : une section « Ce que fire2 ne fait pas encore » (réseau, snapshots, fichiers par API, streaming, plus d'un vCPU).
- Le choix d'E2B de séparer les tests qui ont besoin de KVM sur un runner dédié : un job `kvm` isolé qui ne bloque pas les PR.
- La liste de plages refusées d'E2B (privé, CGNAT, boucle locale, métadonnées, Azure, IPv6 local), **sans** son exemption par variable d'environnement (3.4).
- La règle de contribution d'E2B (« can't explain what it does ») et la preuve exécutable de Litestream, plus la divulgation de Ghostty, pour la politique sur les PR écrites par IA (4.2).
- Le limiteur de débit sortant de Firecracker, mais **activé par défaut** (3.4).

**À simplifier**

- La CI : niveau 0 (sans KVM) d'abord. Pas de matrice d'architectures, pas de runner auto-hébergé.
- Le périmètre public : trois commandes, une image, une machine. Le multi-machines se démontre avec deux workers, pas avec dix.
- Une démo publique : la remplacer par une démo enregistrée, ou la passer sur invitation.

**À ne pas copier**

- **Le modèle commercial de SlicerVM** (licence à clé, EULA) : incompatible avec « gratuit, jamais monétisé ».
- **Le plein-temps d'Uncloud** : son rythme, son Discord de plus de 300 membres et ses sponsors ne sont pas transposables à quelques heures par mois.
- **La dépendance à un tiers** (Ignite chez Weaveworks) : ne pas faire reposer le projet sur un hébergeur ou un sponsor précis ; garder `make`/`ansible` suffisants pour tout réinstaller.
- **Le défaut d'E2B, sortie réseau autorisée, et son limiteur de débit éteint** : ils supposent une équipe, une facturation et un contrat d'usage (3.4).
- **La redistribution d'un rootfs Ubuntu modifié ou d'un noyau** dans les releases : publier la recette, jamais l'image (4.3).
- **Le volume d'E2B** (11 workflows CI, CODEOWNERS, `renovate[bot]`, équipe) : ça demande une équipe, pas une personne.

**Contestation de l'ordre « réseau puis snapshots »** : sur ce document seul, rien ne prouve que les snapshots doivent venir avant. Mais le réseau a un **prérequis de gouvernance** (inscription fermée, quota, TTL plafonné, mention des données) que la liste actuelle n'a pas. Il vaut pour toute instance qui aura du réseau ; une démo publique, elle, le garde fermé (3.4). Je recommande d'insérer, avant le réseau, une étape « instance verrouillable + vitrine à niveau », d'environ deux week-ends.

**Ordre conseillé pour la vitrine** [hypothèse] :

1. Licence (Apache-2.0 ou MIT), chemin de module `github.com/…`, description, topics, `CONTRIBUTING.md`, `SECURITY.md`, bloc d'état et politique IA (4.2), lien vers `docs/`.
2. Fermer l'inscription, plafonner le TTL, rendre `FIRE2_API_URL` obligatoire, écrire `PRIVACY.md` et la commande de suppression de compte (3.5), décider de la date de fin de la démo.
3. Passer Firecracker de 1.16.1 à 1.19.0 (repli 1.18.0 : critère en D7 de [83](83-architecture-cible.md)) avec la suite jailer sur la machine de test.
4. CI niveau 0, puis job sonde KVM.
5. Démo de 60 s + `v0.1.0` + premier article.

Les points 1 à 3 demandent deux week-ends (le point 3 seul, 4 à 8 h : 6.1). Ils changent plus la perception du dépôt que n'importe quelle fonctionnalité.

## Incertitudes

- **Coelho et Valente** : le PDF a été lu en entier ; les nombres viennent de son tableau 2. L'étude ne mesure que des projets échoués : aucun taux de survie, aucune durée médiane, aucune donnée propre aux projets d'infrastructure. La part « manque de temps » est de 18 sur 110 raisons ; le questionnaire brut en comptait 27 (1.4).
- **Échantillon de cinq projets solo** : petit, issu d'une recherche par mots-clés, `pushed_at` compte tout push. Une illustration, pas une statistique. Les raisons de l'arrêt ne sont pas connues.
- **KVM sur runners hébergés** : la phrase « technically possible… not officially supported » est maintenant vérifiée dans la page de GitHub. Mais **aucun run n'a été lancé** pour fire2 : le protocole de 5.4 n'a pas été exécuté (pas de `/dev/kvm` ici, dépôt en lecture seule). Les deux tickets de décembre 2026 sont des rapports d'utilisateurs, non confirmés par GitHub sur la cause ; le #15497 est écrit par un agent d'IA au nom d'un utilisateur, et GitHub y répond que la correction demande des changements de son backend, pas de l'image.
- **Commandes de la sonde** : la règle udev vient de l'annonce de 2024 ; l'ioctl `0xAE00` est `KVM_GET_API_VERSION` d'après les docs du noyau (le numéro exact de l'ioctl n'est pas dans l'extrait lu : à vérifier en l'exécutant) ; l'étape D (init = `/bin/echo` suivi d'une panique voulue) est une conception de ma part, non testée.
- **Larger runners** : la page des tarifs et celle de la gestion ne disent pas si un compte personnel peut en avoir ; je déduis qu'il faut une organisation. Rien ne dit qu'ils exposent KVM.
- **Drafter** : dépôt archivé (2025-10-13) ; aucun run visible via l'API ; le workflow est écrit, son état de passage est inconnu, et c'est un témoin faible.
- **Page de The Register et TechCrunch** : non lisibles à la relecture (anti-robot, 403) ; les affirmations sur Weaveworks reposent sur une lecture antérieure non vérifiée.
- **Lien « adoption d'Uncloud venue de `pussh` »** : inférence, pas une affirmation de l'auteur.
- **Ouverture au public** : tous les constats viennent du code au commit `3ab2f45`. Ce qu'un installateur ajoute devant l'API (variables d'environnement, proxy, pare-feu, limites d'un reverse proxy, sauvegardes) n'est pas dans le dépôt et peut réduire les risques décrits.
- **Suppression d'un compte** : l'échec de `DELETE FROM users` sur la clé étrangère est déduit du schéma, non exécuté.
- **Démarrage local** : l'échec de `docker compose` sans `POSTGRESQL_VERSION` est une déduction de lecture, pas une exécution.
- **RGPD** : lecture de textes (articles 2, 6, 12, 17, 33, considérants 18 et 30, page de la CNIL du 18/09/2025), pas un avis juridique. Le critère « sans lien avec une activité professionnelle » appliqué à un portfolio est ma lecture. La durée de 90 jours est une proposition, pas une règle.
- **Licences** : type de licence lu par heuristique sur le texte du fichier `LICENSE` de chaque module, sans outil dédié ; modules de test et paquets npm de production non audités ; les obligations MPL sont lues dans la FAQ de Mozilla, pas dans le texte de la licence. Canonical : deux phrases de la politique ne concordent pas (usage interne ou commercial interne).
- **Images** : la version du noyau invité de fire2 et l'adresse publique éventuelle de ses images ne sont pas dans le dépôt.
- **Effort Firecracker** : les durées de 6.1 sont des estimations ; aucune mise à jour n'a été essayée. La compatibilité de la machine de test sans XSAVE avec la 1.19 est inconnue au-delà de ce que le code dit : démarrage encore possible avec le même script, restauration impossible ([31](31-firecracker-snapshots.md) §14.4).
- **Hébergeurs** : pages lues le 23/12/2026 ; aucune requête n'a été envoyée à une instance de fire2. Le prix d'un nom de domaine n'a pas été vérifié.
- **Communication** : aucune source sérieuse sur les meilleurs jours ou heures, ni sur la part d'un article qui devient une visite du dépôt ; la préférence pour l'anglais est un raisonnement sur l'audience, pas une mesure.
- **Les avis de recruteurs** sont des blogs ou des articles de 2017 : pas d'enquête quantitative. J'ai écarté tout pourcentage de ces sources.
- **Heures d'entretien** : estimation personnelle, non validée par une source externe.
- **Lien Ignite / Weaveworks** : la date de fermeture de la société est sourcée, le lien causal avec l'abandon du dépôt est une déduction.

## Sources

Dépôts lus (commits épinglés, voir `_travail/CONTEXTE.md`) :

- fire2 [`3ab2f45`](https://github.com/Nallanos/fire2/commit/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7) : `README.md`, `docker-compose.yml`, `Makefile`, `docs/ARCHITECTURE.md`, `docs/state-divergence.md`, `test/divergence/CLAUDE.md`, `internal/app/app.go`, `internal/packages/orchestrator/{auth_http,http}.go`, `internal/packages/auth/service.go`, `cmd/mcp/main.go`, `ansible/roles/fire2_worker/defaults/main.yml`
- Firecracker [`4c43556`](https://github.com/firecracker-microvm/firecracker/commit/4c4355622379786165d92128ee3c452cc8362fd1) : `docs/RELEASE_POLICY.md`
- drafter [`c963a0e`](https://github.com/loopholelabs/drafter/commit/c963a0e4938cd9409176b7b1c780e498dc0bbc61) : `.github/workflows/tests.yaml`
- e2b-infra [`1753014`](https://github.com/e2b-dev/infra/commit/17530141eaf09b873dd3fe0707398891fb44c063) : `.github/workflows/pr-tests.yml`, `LICENSE`
- microsandbox [`59c360a`](https://github.com/superradcompany/microsandbox/commit/59c360a48837fa7614e934633006a8298a5c5a33) : `.github/workflows/check.yml`
- CubeSandbox [`2fc1ba0`](https://github.com/TencentCloud/CubeSandbox/commit/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3) : `.github/workflows/memory-reclaim-e2e.yml`
- Ignite [`f60dc65`](https://github.com/weaveworks/ignite/commit/f60dc65ed25380ea696f817fc44b949dceafd9bb) : `README.md`
- SlicerVM [`4494856`](https://github.com/slicervm/slicervm.com/commit/4494856dd35d63a2ca73e245be12f7063b61c1f5) : `EULA.txt`, `posts/`

API GitHub (lue le 23/12/2026) : `repos/Nallanos/fire2` et sous-ressources (`releases`, `contents/.github`, `license`, `languages`, `actions/workflows`, `contributors`, `branches`, `community/profile`, `dependabot/alerts`) ; `repos/weaveworks/ignite`, `repos/psviderski/uncloud` (+ `contributors`, `releases`, `contents/.github/workflows`), `repos/benbjohnson/litestream`, `repos/basecamp/kamal`, `repos/firecracker-microvm/firecracker/releases`, `repos/loopholelabs/drafter/actions/runs`.

Pages web :

- [Avelino et al. 2016, arXiv 1604.06766](https://arxiv.org/abs/1604.06766)
- [Coelho et Valente 2017, arXiv 1707.02327](https://arxiv.org/abs/1707.02327)
- [opensource.guide, Best practices for maintainers](https://opensource.guide/best-practices/)
- [OpenSSF Scorecard, checks](https://github.com/ossf/scorecard/blob/main/docs/checks.md)
- [Litestream CONTRIBUTING.md](https://raw.githubusercontent.com/benbjohnson/litestream/main/CONTRIBUTING.md) ; [Litestream README](https://github.com/benbjohnson/litestream)
- [Uncloud, « A year of building Uncloud »](https://psviderski.substack.com/p/a-year-of-building-uncloud), 24/01/2026
- [Underdog.io, 19/06/2026](https://underdog.io/blog/what-hiring-managers-look-for-on-github) ; [Built In Boston, 13/01/2017](https://www.builtinboston.com/articles/heres-what-5-boston-tech-employers-really-look-your-github-profile)
- [choosealicense.com, No License](https://choosealicense.com/no-permission/)
- [GitHub Docs, runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) ; [limites](https://docs.github.com/en/actions/reference/limits) ; [secure use](https://docs.github.com/en/actions/reference/security/secure-use)
- [GitHub Changelog, 2024-04-02](https://blog.github.com/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/)
- [DeterminateSystems/nix-installer-action](https://github.com/DeterminateSystems/nix-installer-action/blob/main/README.md)
- [Alex Ellis, Firecracker sans KVM](https://blog.alexellis.io/how-to-run-firecracker-without-kvm-on-regular-cloud-vms/), 12/02/2025
- [TechCrunch, 05/02/2024](https://techcrunch.com/2024/02/05/cloud-native-container-management-platform-weaveworks-shuts-its-doors) ; [The Register, 06/02/2024](https://www.theregister.com/2024/02/06/weaveworks_folds/)

Ajouts de la relecture du 23/12/2026 :

- E2B infra [`1753014`](https://github.com/e2b-dev/infra/commit/17530141eaf09b873dd3fe0707398891fb44c063) : `packages/shared/pkg/sandbox-network/firewall.go`, `packages/shared/pkg/featureflags/flags.go`, `packages/orchestrator/pkg/sandbox/{network/firewall.go,network/pool.go,fc/process.go}`, `CONTRIBUTING.md` ; E2B SDK [`3740c66`](https://github.com/e2b-dev/E2B/commit/3740c6686fa2710fba329972d697659077358537) : `packages/js-sdk/src/sandbox/sandboxApi.ts`
- SlicerVM [`4494856`](https://github.com/slicervm/slicervm.com/commit/4494856dd35d63a2ca73e245be12f7063b61c1f5) : `posts/2025-12-23-isolated-network-mode.md`, `posts/2026-04-24-intercepting-filtering-agent-traffic.md`, `posts/2026-05-01-programmable-microvm-egress.md`
- Firecracker `4c43556` : `CHANGELOG.md`, `docs/RELEASE_POLICY.md`, `docs/kernel-policy.md`, `docs/getting-started.md`, `docs/snapshotting/snapshot-support.md`, `docs/prod-host-setup.md`, `docs/api_requests/patch-network-interface.md` ; [notes de la release v1.16.2](https://github.com/firecracker-microvm/firecracker/releases/tag/v1.16.2) et assets de v1.19.0 (API GitHub)
- fire2 `3ab2f45` : `internal/db/migrations/008_users_and_sessions.sql`, `internal/packages/{auth,sandbox,runtime,shim,tailscale}/*.go`, `internal/app/{app,config}.go`, `ansible/roles/{fire2_worker,fire2_victorialogs,fire2_vector}`, `rootfs/install-agent.sh`, `web/package-lock.json`, `go.mod` ; chi v5.2.4 `middleware/logger.go` (cache de modules)
- Coelho et Valente, [PDF](https://arxiv.org/pdf/1707.02327), sections 3.2, 3.3 et 4 ; API GitHub (recherche de dépôts et contributeurs, 23/12/2026)
- GitHub : [runners hébergés](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners) ; [tarifs](https://docs.github.com/en/billing/reference/actions-runner-pricing) ; [larger runners](https://docs.github.com/en/actions/concepts/runners/larger-runners) ; [gestion](https://docs.github.com/en/actions/how-tos/manage-runners/larger-runners/manage-larger-runners) ; [changelog 2026-10-28](https://blog.github.com/changelog/2026-10-28-github-actions-adds-multi-cloud-compute-to-improve-reliability/) ; tickets [#15441](https://github.com/actions/runner-images/issues/15441), [#15497](https://github.com/actions/runner-images/issues/15497), [#14062](https://github.com/actions/runner-images/issues/14062), [#14549](https://github.com/actions/runner-images/issues/14549), [#12933](https://github.com/actions/runner-images/issues/12933) ; [signalement privé de vulnérabilité](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository)
- [RunsOn, nested virtualization](https://runs-on.com/docs/runners/capabilities/nested-virtualization/) ; [docs du noyau, KVM API](https://docs.kernel.org/virt/kvm/api.html)
- RGPD : [art. 2](https://gdpr-info.eu/art-2-gdpr/), [art. 6](https://gdpr-info.eu/art-6-gdpr/), [art. 12](https://gdpr-info.eu/art-12-gdpr/), [art. 17](https://gdpr-info.eu/art-17-gdpr/), [art. 33](https://gdpr-info.eu/art-33-gdpr/), [considérant 18](https://gdpr-info.eu/recitals/no-18/), [considérant 30](https://gdpr-info.eu/recitals/no-30/) ; [CNIL, comptes inactifs, 18/09/2025](https://cnil.fr/fr/achat-de-contenus-numeriques-quelle-duree-de-conservation-des-comptes-inactifs)
- Licences : [FAQ MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/FAQ/) ; [GPLv2](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html) ; [politique de propriété intellectuelle de Canonical](https://canonical.com/legal/intellectual-property-policy) ; [Go modules](https://go.dev/ref/mod) ; [go-licenses](https://github.com/google/go-licenses)
- Hébergeurs : [DuckDNS FAQ](https://www.duckdns.org/faqs.jsp) ; [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines) ; [Tailscale tarifs](https://tailscale.com/pricing)
- Communication : [Show HN](https://news.ycombinator.com/showhn.html) ; [Lobsters, about](https://lobste.rs/about) ; [Ghostty AI_POLICY](https://raw.githubusercontent.com/ghostty-org/ghostty/main/AI_POLICY.md) et [CONTRIBUTING](https://raw.githubusercontent.com/ghostty-org/ghostty/main/CONTRIBUTING.md)
