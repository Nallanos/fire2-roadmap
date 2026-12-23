# Un projet d'une personne, maintenu et montrable

Document 63. État des sources : 23/12/2026. fire2 lu au commit [`3ab2f45`](https://github.com/Nallanos/fire2/commit/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7) (2026-12-11), lecture seule. Aucune requête n'a été envoyée à l'instance publique : tout ce qui la concerne vient du code et de l'API GitHub.

## En bref

- Le dépôt est solide dans le code et faible sur la vitrine. GitHub lui donne un « community profile » de **14 %** : seul le README existe. Pas de licence, pas de CI, pas de release, pas de description, pas de topics, pas de CONTRIBUTING, pas de SECURITY. Les 301 tests ne tournent nulle part automatiquement.
- Le défaut le plus grave pour un portfolio : **sans licence, personne n'a le droit de copier, modifier ou réutiliser le code** (choosealicense). Un recruteur peut le lire, mais un autre projet ne peut pas s'en servir. Ajouter une licence prend dix minutes.
- Le risque le plus concret côté exploitation : l'API publique accepte des inscriptions sans vérification d'e-mail, sans limite de débit, sans quota par utilisateur, avec un TTL de sandbox sans plafond. Un seul compte peut remplir la capacité des workers (code lu, pas testé en production). Le serveur MCP du dépôt pointe par défaut vers cette instance.
- Ce qui fait durer un projet solo, d'après les sources lues : un périmètre écrit et refusé avec méthode (Litestream), un rythme tenable, des tests automatiques qui font le travail de relecture, et une communication régulière (Uncloud, SlicerVM). Ce qui tue : l'entreprise qui finançait disparaît (Ignite), ou l'auteur n'a plus le temps (raison dominante dans l'étude sur 104 projets abandonnés, à vérifier : voir Incertitudes).
- Tester du KVM en CI gratuitement est **possible mais non garanti** : GitHub ne le documente pas pour les runners standard. Un projet Firecracker (drafter) le fait sur `ubuntu-latest`, un auteur de référence en infra (Alex Ellis) écrit le contraire. La première tâche est donc un job « sonde » de 10 lignes qui tranche pour ce dépôt.
- Dette de maintenance déjà due : fire2 épingle Firecracker **1.16.1**, dont le support officiel s'est terminé le 2026-12-03. La dernière version est la 1.19.0.
- Minimum réaliste : **4 à 6 h par mois** en moyenne (déduction, détail plus bas), plus un trimestre sur deux une demi-journée pour la mise à jour de Firecracker.
- Pour fire2 : mettre la vitrine à niveau avant d'ajouter la fonctionnalité suivante, fermer l'inscription avant d'ouvrir le réseau, et écrire un article sur ce qui est déjà fait (`state-divergence`, jailer) plutôt que d'attendre les snapshots.

## 1. Ce qui fait durer un projet d'infrastructure tenu par une personne

### 1.1 Ce que disent les études

| Source | Ce qu'elle établit | Type |
|---|---|---|
| [Avelino et al., ICPC 2016, arXiv 1604.06766](https://arxiv.org/abs/1604.06766) | Sur 133 projets GitHub populaires, environ 65 % ont un « truck factor » de 2 ou moins (nombre de développeurs dont la perte paralyse le projet). Un projet d'une personne n'est pas une exception, c'est la norme. | étude publiée |
| [Coelho et Valente, FSE 2017, arXiv 1707.02327](https://arxiv.org/abs/1707.02327) | Enquête auprès des mainteneurs de 104 projets populaires devenus obsolètes ; neuf raisons d'échec. Le résumé ne les liste pas : le détail est dans le PDF, que je n'ai pas pu lire (binaire). Le résumé dit que l'usage de guides de contribution et d'intégration continue est associé au succès ou à l'échec. | étude publiée, détail [incertain] |
| [opensource.guide, « Best practices for maintainers »](https://opensource.guide/best-practices/) | « Burnout is a real and pervasive issue in open source work » ; écrire un VISION ou un README de périmètre pour éviter le « scope creep » ; lancer des tests automatiques sur chaque contribution ; dire non sans culpabilité. | guide (GitHub), avis |
| [OpenSSF Scorecard, check « Maintained »](https://github.com/ossf/scorecard/blob/main/docs/checks.md) | Score maximal pour au moins un commit par semaine sur 90 jours ; un dépôt archivé reçoit le score minimal. | outil de mesure, [doc] |

Ce que je retiens, et ce que je ne retiens pas : l'étude de 2016 mesure des projets populaires, pas des projets d'apprentissage. Elle dit que la dépendance à une personne est banale. Elle ne dit pas combien d'heures par mois il faut. Je n'ai trouvé aucune étude sérieuse qui donne ce chiffre ; mon estimation plus bas est une déduction.

### 1.2 Exemples qui durent

| Projet | Ce qui a été lu | Leçon applicable à fire2 |
|---|---|---|
| **Litestream** (un auteur, Apache-2.0) | [CONTRIBUTING.md](https://raw.githubusercontent.com/benbjohnson/litestream/main/CONTRIBUTING.md) : trois listes « acceptées / à discuter / généralement refusées ». Dans les refus : « Large external feature contributions : Features carry a long-term maintenance burden. To reduce burnout and maintain code quality, we typically implement major features internally. » Le README remercie fly.io pour des crédits de test. Dernier push : 2026-12-23 (API GitHub). | Écrire ce qu'on refuse **avant** que quelqu'un le demande. Pour fire2 c'est encore plus justifié : les snapshots sont écrits par l'auteur pour apprendre, donc les PR de fonctionnalité sur ce sujet sont à décliner par principe. |
| **Uncloud** (un auteur principal, Apache-2.0) | [Bilan d'un an](https://psviderski.substack.com/p/a-year-of-building-uncloud) (24/01/2026) : l'auteur y travaille à plein temps, 14 contributeurs à l'époque (28 aujourd'hui, API GitHub), 13 sponsors, « bug fixes over new features » tant que le projet n'est pas stable, aveu public que ce n'est « pas prêt pour la production » (pas de rollback automatique). L'adoption est venue d'un sous-outil (Unregistry) en première place de Hacker News. Workflows de dépôt : `go-tests`, `lint`, `nightly-build` (API GitHub). | Montrer ses limites est un point fort. Mais **ce n'est pas un modèle de rythme** : c'est un travail à plein temps. Ce qui se transpose : un sous-outil séparable et démontrable (chez fire2 : l'agent PID 1, le shim qui survit au worker, le banc de divergence) peut porter le projet plus qu'une fonctionnalité de plus. |
| **SlicerVM** (société, licence commerciale) | [EULA.txt](https://github.com/slicervm/slicervm.com/blob/4494856dd35d63a2ca73e245be12f7063b61c1f5/EULA.txt) : logiciel commercial, clé de licence. Le dossier [`posts/`](https://github.com/slicervm/slicervm.com/tree/4494856dd35d63a2ca73e245be12f7063b61c1f5/posts) contient 15 articles techniques entre 2025-12-23 et 2026-10-21, soit un tous les 3 semaines environ. | Contre-modèle de licence (fire2 est gratuit et ouvert), modèle de cadence : un article technique court par billet, centré sur un mécanisme (« microVMs in 300 ms », « isolated network mode »). |
| **Kamal** (37signals, MIT) | 14 825 étoiles, push du 2026-12-23 (API GitHub). | Non comparable : projet d'entreprise. Cité seulement pour ne pas le prendre pour un exemple solo. |

### 1.3 Exemple abandonné

**Weave Ignite**, un gestionnaire de microVM Firecracker, très proche du sujet. Son [README](https://github.com/weaveworks/ignite/blob/f60dc65ed25380ea696f817fc44b949dceafd9bb/README.md) commence par « Deprecated. This repository is no longer maintained » et renvoie vers Flintlock. Le dépôt est archivé, 3 525 étoiles, 171 issues ouvertes, dernier push 2023-12-07 (API GitHub, `archived: true`). La société Weaveworks a annoncé sa fermeture le [5 février 2024](https://techcrunch.com/2024/02/05/cloud-native-container-management-platform-weaveworks-shuts-its-doors) (TechCrunch) : [The Register](https://www.theregister.com/2024/02/06/weaveworks_folds/) décrit un accord de rachat tombé à la dernière minute : la cause est financière, pas technique (lu dans un résumé de recherche, article non relu en entier : [incertain]). [déduction] Le lien entre la fermeture de la société et l'abandon d'Ignite n'est pas écrit dans les articles lus ; je le déduis de la date (le dernier push précède la fermeture de deux mois) et du README.

Ce que fire2 en tire : un projet qui dépend d'un tiers (employeur, sponsor) meurt avec lui. fire2 ne dépend que de son auteur, ce qui est plus fragile en temps mais pas en finances. D'où l'importance d'écrire, dès maintenant, une phrase d'état dans le README (voir 4).

### 1.4 Le rythme actuel de fire2 est déjà celui d'un projet qui peut s'arrêter

Commits par mois (git log, 94 commits) : mars 4, avril 1, mai 9, juin 14, août 7, septembre 1, octobre 22, novembre 2, décembre 34. Septembre et novembre sont des creux ; décembre est une rafale de 34 commits répartis sur cinq jours (4 le 3, 8 le 8, 8 le 9, 11 le 10, 3 le 11). C'est normal pour un projet sur du temps libre. Mais le score « Maintained » d'OpenSSF (un commit par semaine sur 90 jours) serait bas, et un visiteur qui arrive en novembre voit un dépôt mort. Ce que la vitrine peut faire : dire l'état en clair plutôt que de laisser le rythme parler.

Autre fait [code] : 65 des 79 commits hors fusions portent un `Co-Authored-By: Claude …`, et le dépôt contient 15 fichiers `CLAUDE.md`. Ce n'est pas un défaut en soi. Mais pour un portfolio dont le but affiché est d'apprendre, un lecteur se demandera ce que l'auteur a écrit lui-même. Une phrase dans le README (« les snapshots sont écrits à la main, le reste est assisté ») répond à la question avant qu'elle soit posée. C'est un avis de ma part, pas un fait mesuré.

## 2. Ce que regarde un recruteur ou un ingénieur plateforme

Je n'ai trouvé **aucune enquête quantitative sérieuse** sur la lecture des portfolios GitHub. Tout ce qui suit est de l'avis. Je le signale ligne par ligne.

| Signal | Ce qu'en disent les sources | Fiabilité |
|---|---|---|
| README comme premier écran | [Underdog.io, 19/06/2026](https://underdog.io/blog/what-hiring-managers-look-for-on-github) : un README faible oblige à « faire un travail de détective » ; un bon README contient le problème, l'installation, l'architecture et une preuve (capture, démo). Le profil est « souvent parcouru pendant quelques secondes ». | blog d'une société de recrutement, avis, aucune donnée propre |
| Démo en direct | Même source : « A live demo is one of the highest-value additions you can make. » | avis |
| Tests | Même source : une petite suite de tests « says you think about regression risk ». [Built In Boston, 2017](https://www.builtinboston.com/articles/heres-what-5-boston-tech-employers-really-look-your-github-profile) : le CTO d'EverQuote écrit que l'absence de suite de tests est « a big red flag » pour un projet perso. | avis, la source de 2017 est ancienne |
| CI | Underdog : un workflow simple signale « professional habits ». | avis |
| Historique de commits | Underdog : un message qui explique le pourquoi vaut mieux que « update code ». | avis |
| Licence | **Non mentionnée par Underdog.** [choosealicense.com](https://choosealicense.com/no-permission/) : sans licence, le travail est sous copyright exclusif et personne ne peut copier, distribuer ni modifier sans risque. Le check « License » de [OpenSSF Scorecard](https://github.com/ossf/scorecard/blob/main/docs/checks.md) cherche un fichier `LICENSE`, `COPYING`… à la racine. | [doc], fait juridique |
| Projets multiples vs un projet profond | Le résumé de la recherche web (blogs) penche pour peu de projets bien documentés. Built In Boston : un CTO regarde si le candidat a contribué à des projets existants. | avis |

Pour un poste d'ingénieur plateforme ou infra, mon jugement [déduction] est que trois choses pèsent plus que la liste ci-dessus, car elles prouvent le métier et non l'hygiène du dépôt :

1. **Un compte rendu de panne ou de divergence réel.** fire2 l'a déjà : [`docs/state-divergence.md`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md) (131 lignes) décrit un incident (deux workers vivants exclus pendant une heure), un invariant, des scénarios, des trous trouvés. C'est le genre de texte qu'un lecteur plateforme retient.
2. **Des limites mesurées.** [`docs/ARCHITECTURE.md`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md) contient un tableau « Measured limits » (pic mémoire 290 Mio contre 320 Mio de limite, etc.) avec la méthode et le test qui le reproduit.
3. **Une décision de sécurité justifiée.** Le jailer rendu obligatoire, la plage d'UID hors `/etc/subuid`, la console plafonnée : tout est motivé dans ARCHITECTURE.md (lignes 27 à 47).

Problème : **le README ne renvoie à aucun de ces deux documents** (recherche de « ARCHITECTURE » dans le README : aucune occurrence). Le meilleur de la vitrine est invisible depuis la page d'accueil.

## 3. Audit de fire2 vu de l'extérieur

Méthode : API GitHub publique (dépôt, releases, workflows, profil communautaire, langages, branches) et lecture du clone au commit épinglé. Rien n'a été envoyé à `fire-orchestrator.duckdns.org` ni à `web-eosin-two-84.vercel.app`.

### 3.1 La page GitHub

| Élément | Constat | Source |
|---|---|---|
| Description du dépôt | **vide** (`description: null`) | API GitHub `repos/Nallanos/fire2` |
| Topics | aucun | idem |
| Site web du dépôt | `https://web-eosin-two-84.vercel.app` : un nom généré par Vercel, pas un domaine. | idem |
| Licence | **aucune** (`/license` répond 404, pas de fichier `LICENSE`) | API GitHub, clone |
| Releases et tags | **aucun** (`releases` renvoie `[]`, `git tag` vide) | API GitHub, clone |
| CI | **aucune** : pas de dossier `.github` (404). Les trois « workflows » listés par l'API sont ceux de Copilot, créés par GitHub, pas par le dépôt. | API GitHub `contents/.github`, `actions/workflows` |
| Community profile | santé **14 %** ; seul `readme` est présent (pas de `contributing`, `code_of_conduct`, `issue_template`, `pull_request_template`, `license`) | API GitHub `community/profile` |
| Issues | 0 ; 30 PR toutes fusionnées ou fermées, ouvertes en solo (`Nallanos` a 93 contributions sur 94 commits) | API GitHub |
| Étoiles / forks | 1 / 0 | API GitHub |
| Branches | 6, dont 5 branches `feat/*` déjà fusionnées, non supprimées ; aucune protection de branche | API GitHub `branches` |
| Langues du dépôt | Go 772 Ko, TypeScript 14 Ko, Makefile 12 Ko, Shell 12 Ko, Jinja 11 Ko | API GitHub `languages` |

Les 94 commits ont deux noms d'auteur git différents (49 et 44) pour le même compte GitHub ; un fichier `.mailmap` unifie l'affichage. C'est cosmétique.

### 3.2 Le README

Lu en entier (`README.md`, 205 lignes).

- **Titre `# Fire`** (ligne 1) alors que le dépôt s'appelle fire2 et que les modules Go s'appellent `fire2`. Une personne qui cherche « fire2 » ne retrouve pas le nom.
- **« Project status » est périmé** ([README.md:127-133](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L127-L133)) : il dit que le rootfs est « a minimal Alpine smoke-test image » et que les images par runtime sont « the next step ». Quelques lignes plus bas le même README décrit un rootfs Ubuntu 24.04 avec l'agent comme PID 1 (ligne 168 et suivantes) et un boot à 0,45 s (ligne 184). Un visiteur lit d'abord le paragraphe d'état et comprend que fire2 est moins avancé qu'il ne l'est.
- **Pas de schéma sur le résultat attendu, pas de démo.** Le README décrit l'API mais ne montre aucune exécution complète (création, `exec`, sortie). Le README ne dit pas non plus ce que fire2 ne fait pas encore (réseau, snapshots, fichiers par API, streaming), alors que c'est le sujet des prochaines étapes.
- **Aucun lien vers `docs/`** (voir plus haut).
- **Démarrage local probablement cassé** [déduction, non exécuté] : `make sandbox-up` lance `docker compose up -d postgresql`, et `docker-compose.yml` (ligne 8) utilise `postgres:${POSTGRESQL_VERSION}` ; la variable n'est définie ni dans le Makefile, ni dans `make/sandbox.mk`, ni dans le README (recherche dans tout le dépôt : une seule occurrence). Sans export, l'image vaut `postgres:`, ce qui est une référence invalide. Le service s'appelle aussi `temporal-postgresql` avec l'utilisateur `temporal` : reste d'un autre projet.
- **Le front** `web/README.md` est le gabarit Vite (« This template provides a minimal setup to get React working in Vite… ») : à remplacer par trois lignes.
- **Mélange de langues** : README, `docs/ARCHITECTURE.md`, les `CLAUDE.md` et les commentaires en anglais ; `docs/state-divergence.md` et la majorité des messages de commit en français (36 sujets sur 94 contiennent des mots ou accents français ; les autres sont des fusions de PR et des titres courts). Le mélange n'est pas grave en soi. Il pose problème sur la page d'accueil : un lecteur francophone voit un README anglais puis un commit « le jailer est obligatoire », un lecteur anglophone ne peut pas lire `state-divergence.md`, le meilleur document. **Décision proposée** [hypothèse] : README et docs en anglais (public d'ingénieurs plateforme), messages de commit libres, et un `docs/fr/` si l'auteur le veut. À l'auteur de trancher.

### 3.3 L'instance publique ouverte aux inscriptions

Constats du code (aucun test contre la production) :

| Ce que fait le code | Source |
|---|---|
| L'inscription est ouverte : `POST /api/auth/signup`, e-mail contenant `@` et mot de passe d'au moins 8 caractères, rien d'autre. Pas de vérification d'adresse, pas de CAPTCHA, pas d'invitation. | [auth_http.go:53-60](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L53-L60) |
| Aucune limite de débit : la chaîne de middlewares est `RequestID`, `RealIP`, `Logger`, `Recoverer`, puis CORS. | [app.go:26-29](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L26-L29) |
| CORS `AllowedOrigins: "*"`. Documenté et sans cookie, donc sans risque de session volée. | [app.go:36](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L36) |
| Le TTL d'une sandbox est fixé par le client : seule une valeur ≤ 0 est remplacée par 3600 s, **aucun plafond**. | [http.go:121-122](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L121-L122) |
| Aucun quota par utilisateur : le seul refus de capacité vient du worker, qui compte des « places » de 1 vCPU et 256 Mio. Je n'ai trouvé aucun compteur par `user_id` dans `createSandbox` (le seul usage de l'identité est de l'écrire sur la ligne). | [http.go:101-200](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L101-L200) |
| Le mot de passe est haché avec bcrypt (coût par défaut) et les jetons de session font 256 bits aléatoires, avec expiration. C'est correct. | [service.go:27](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/auth/service.go#L27) |
| La sandbox n'a que `lo` comme interface : pas de sortie réseau. | [ARCHITECTURE.md:39](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) |
| Le serveur MCP et la doc pointent par défaut vers l'instance de production. | [cmd/mcp/main.go:26](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L26), [README.md:123](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L123) |

Lecture [déduction] :

- Aujourd'hui le pire cas est un **déni de service involontaire ou volontaire** : un compte crée autant de sandboxes qu'il y a de places, avec un TTL énorme, et plus personne ne peut en créer (le worker refuse « at capacity »). Il n'y a pas de sortie réseau à abuser, et le jailer, le cgroup et les limites de ressources enferment le processus de la VM. Les risques de type minage, relais d'attaque ou envoi de spam sont donc **fermés par l'absence de réseau**.
- **Cela change dès que le réseau arrive.** Une sandbox avec sortie réseau, derrière une inscription libre et sans quota, devient un point de départ d'abus. E2B, Daytona et les autres ont une équipe, un contrat d'utilisation et une facturation pour ça ; fire2 n'a rien de tout cela. Conséquence pour l'ordre des étapes : **fermer l'inscription (invitations ou liste blanche d'e-mails) avant d'ouvrir le réseau**, pas après. C'est un argument pour la contestation « réseau puis snapshots » : le réseau n'est pas bloqué, mais il a un prérequis de gouvernance qui n'est pas dans la liste.
- **Les adresses e-mail des inscrits sont des données personnelles** stockées en base. Une instance publique sans mention (qui est responsable, pour quoi, combien de temps, comment demander la suppression) est un risque pour un projet en France ou en Europe. [déduction juridique, pas un avis d'avocat]
- Le README invite à `claude mcp add fire2 … FIRE2_PASSWORD=…` : tout lecteur qui suit la doc envoie son mot de passe à une machine qu'il ne contrôle pas, par défaut. Rendre `FIRE2_API_URL` obligatoire (sans valeur par défaut) coûte une ligne et supprime le problème.

Ce qu'il faut décider, par ordre de coût :

1. **Mettre l'instance en mode « sur invitation »** : un indicateur `SIGNUP_ENABLED` ou une liste d'e-mails permis dans l'environnement de l'API. Quelques lignes dans `signUp`.
2. **Plafonner le TTL** (par exemple 4 h) et **le nombre de sandboxes actives par utilisateur** (par exemple 3).
3. **Limiter le débit** de `/api/auth/*` (Chi a un middleware `httprate` du même écosystème go-chi).
4. Écrire dans le README : instance de démonstration, sans garantie, données supprimées à telle date, contact.
5. Ou ne **plus exposer** d'instance publique et fournir une démo enregistrée (voir 4.1). C'est l'option qui demande le moins d'entretien.

## 4. Les pièces de vitrine : ce qu'elles valent et ce qu'elles coûtent

| Pièce | Valeur pour un lecteur plateforme | Coût | Ce que ça demande à fire2 |
|---|---|---|---|
| **Licence** | Obligatoire pour que le code soit réutilisable (choosealicense). Scorecard la teste. | 10 min | Choisir Apache-2.0 ou MIT. Apache-2.0 est celle d'E2B ([LICENSE](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/LICENSE)), de Litestream et d'Uncloud ; elle donne en plus une clause de brevets. Choix de l'auteur. |
| **Description + topics** | Les trois premières secondes : le moteur de recherche GitHub s'en sert. | 5 min | Une phrase sur ce que fait fire2 (« Firecracker sandboxes for coding agents, multi-host »), topics `firecracker`, `microvm`, `sandbox`, `golang`, `ai-agents`. |
| **Démo de 60 s** | Selon l'avis d'Underdog, l'ajout le plus rentable. Dans le monde réel : l'essor d'Uncloud est venu d'un sous-outil démontrable (voir 1.2). | 2 h | Un enregistrement de terminal (asciinema ou GIF) : `create`, `exec`, `delete`, temps affichés. Possible avec ce qui existe déjà : le README annonce 0,45 s jusqu'à la première commande. Le fichier va dans le dépôt, pas sur un service externe. |
| **Benchmark reproductible** | Prouve le sérieux : ARCHITECTURE.md le fait déjà pour les limites. | 4 h | Un `make bench` qui lance N créations et sort p50/p95. Les chiffres doivent porter la machine, la version de Firecracker et la commande. Voir `12-fire2-exploitation.md` pour l'exploitation. |
| **Article technique** | Cadence de SlicerVM : un article tous les ~3 semaines. Uncloud : l'adoption est venue d'un lancement sur Hacker News. | 6 à 10 h par article | Deux articles sont **déjà écrits** : `state-divergence.md` (un incident, un invariant, une suite de scénarios) et la section jailer de ARCHITECTURE.md. Les traduire et les rendre lisibles seuls coûte moins cher que d'en écrire un neuf. |
| **CI verte** | Underdog : habitude professionnelle. OpenSSF : check `CI-Tests`. L'étude de 2017 associe l'usage de CI au succès ou à l'échec d'un projet (direction non précisée dans le résumé). | 2 h pour la partie sans KVM | Voir 5. Un badge vert sur le README est le signal le plus rapide. |
| **Schéma d'architecture** | Fait gagner trois minutes de lecture. | 1 à 2 h | Le README a déjà un schéma ASCII ; ARCHITECTURE.md a un arbre de processus. Les mettre en haut du README. |
| **Changelog** | Donne la preuve du rythme sans que le visiteur lise 94 commits. | 30 min au premier jet, 5 min par release | Un `CHANGELOG.md` par version, écrit à la main, qui reprend les titres de PR (30 PR déjà fusionnées). Les commits sont déjà au format `feat(...)`, donc un outil peut générer la liste. |
| **Releases et tags** | Un tag `v0.1.0` dit « ceci est une photo stable ». Uncloud en publie régulièrement (3 dernières : 2026-10-02, 2026-11-06, 2026-12-01). | 1 h la première fois | Un tag par jalon, avec les binaires `fire2-worker`, `fire2-shim`, `fire2-agent`. |
| **SECURITY.md** | Le check `Security-Policy` de Scorecard le cherche ; un lecteur plateforme le cherche aussi. | 15 min | Une adresse de contact, le délai de réponse annoncé, la liste de ce qui est hors périmètre. |

Mon classement par rapport valeur/coût pour fire2 [avis] : licence, description, état du projet dans le README, lien vers `docs/`, CI sans KVM, démo de 60 s, release `v0.1.0`, puis articles.

## 5. Tester du KVM en CI gratuite

### 5.1 Ce qui est établi

| Fait | Source |
|---|---|
| Les runners standard GitHub-hosted sont **gratuits et illimités pour les dépôts publics**. `ubuntu-latest` : 4 vCPU, 16 Go de RAM, 14 Go de disque ; il existe aussi des runners ARM Linux de même taille. Pour un dépôt privé, `ubuntu-latest` n'a que 2 vCPU et 8 Go. | [GitHub Docs, Supported runners, lu le 23/12/2026](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) |
| Limites : 6 h par job, 20 jobs simultanés sur le plan gratuit, 35 jours par run. | [GitHub Docs, Actions limits](https://docs.github.com/en/actions/reference/limits) |
| La page des runners ne mentionne **ni KVM ni `/dev/kvm`** ; elle dit seulement que les runners Linux « support hardware acceleration for Android SDK tools ». | même page |
| Annonce du 2 avril 2024 : l'accélération matérielle (utilisée pour l'émulateur Android) est étendue aux runners Linux de **2 vCPU** ; il faut ajouter l'utilisateur du runner au groupe `kvm`, avec une règle udev `KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"` écrite dans `/etc/udev/rules.d/99-kvm4all.rules`, puis un rechargement. | [GitHub Changelog, 2024-04-02](https://blog.github.com/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/) |
| Le README de `nix-installer-action` annonce « Accelerated KVM » pour « open source projects and larger runners » et pose `DETERMINATE_NIX_KVM=1` quand l'hôte le permet. | [README de l'action](https://github.com/DeterminateSystems/nix-installer-action/blob/main/README.md) |
| Un auteur de référence sur Firecracker écrit en 2025 que les runners GitHub-hosted n'ont « no nested virtualisation » ; il ne dit pas explicitement si `/dev/kvm` existe. | [Alex Ellis, 12/02/2025](https://blog.alexellis.io/how-to-run-firecracker-without-kvm-on-regular-cloud-vms/) |
| GitHub écrit que la virtualisation imbriquée est « technically possible » sans être officiellement prise en charge (formulation obtenue par un résumé de recherche, **la page elle-même ne le dit pas** : je ne l'ai pas retrouvée). | [incertain] |

### 5.2 Ce que font des projets réels

| Projet | Où tournent les tests qui ont besoin de KVM | Source |
|---|---|---|
| **drafter** (Firecracker, Go) | Sur **`ubuntu-latest`** : le job `fc-tests` installe Go, active KVM via `DeterminateSystems/nix-installer-action` (étape nommée « Setup kvm »), installe Firecracker et le jailer, télécharge des blueprints, puis `go test -exec sudo … --tags integration`. | [tests.yaml:21-68](https://github.com/loopholelabs/drafter/blob/c963a0e4938cd9409176b7b1c780e498dc0bbc61/.github/workflows/tests.yaml#L21-L68) |
| **E2B (infra)** | Le shard orchestrateur « needs modprobe nbd and /dev/kvm » : il reste sur un runner à part, `infra-tests`, pendant que les autres vont sur Blacksmith. | [pr-tests.yml:24-25 et 122](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/.github/workflows/pr-tests.yml#L24-L25) |
| **microsandbox** | Une variable de dépôt `CI_LINUX_KVM_RUNNER` choisit le runner KVM ; à défaut, un runner auto-hébergé `self-hosted-ubuntu-2404-x64`. Les suites KVM complètes ne tournent que si le runner n'est pas auto-hébergé ; sinon elles se limitent à `standard` et `fixtures`. | [check.yml:158-186 et 1969](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/.github/workflows/check.yml#L158-L186) |
| **CubeSandbox** | Un workflow à la demande sur un runner auto-hébergé avec accès au cluster et à `/dev/kvm`. | [memory-reclaim-e2e.yml:1-4](https://github.com/TencentCloud/CubeSandbox/blob/2fc1ba0cd76119bf031f03da72a76dc3ea2436a3/.github/workflows/memory-reclaim-e2e.yml#L1-L4) |

Je n'ai **pas** pu vérifier qu'un run récent de drafter est passé : l'API Actions de ce dépôt ne renvoie aucun run (`total_count: 0`), et le dernier changement du workflow date de septembre 2025. Le fait solide est donc : un projet Firecracker déclare le faire ; il n'est pas prouvé que ça passe aujourd'hui.

### 5.3 Ce qu'exige fire2 en plus de KVM

Les tests d'intégration du jailer ont besoin de « root, KVM and a thin pool » ([ARCHITECTURE.md:84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L84), [jailer_e2e_test.go:6](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L6)), derrière le tag de build `jailer_e2e`. Il faut donc aussi : cgroup v2, `dmsetup` et un pool dm-thin (un fichier de boucle suffit en principe, [hypothèse non testée]), un noyau `vmlinux` et un rootfs (que `make rootfs` construit sans root à partir d'une base Ubuntu), Firecracker et son jailer. Une note de ARCHITECTURE.md ligne 90 prévient qu'un processeur sans XSAVE refuse Firecracker 1.16.1 : les processeurs des runners hébergés devraient l'avoir, mais je ne l'ai pas vérifié.

La suite `test/divergence` **n'a pas besoin de KVM ni de root** : seul Firecracker y est simulé ([test/divergence/CLAUDE.md:15](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L15)). Elle demande Docker (un Postgres par scénario). C'est la meilleure candidate pour une première CI.

### 5.4 Plan en trois niveaux

1. **Niveau 0, sans KVM (à faire en premier)** : `go build ./...`, `go vet ./...`, `make test` (Makefile:9-10 : `go test ./...`), puis `go test -tags integration ./...` avec Docker (présent sur `ubuntu-latest`). Couvre la logique d'orchestration et le banc de divergence.
2. **Niveau 1, job sonde KVM** : un job de dix lignes qui exécute `ls -l /dev/kvm`, applique la règle udev de l'annonce de 2024, puis `test -w /dev/kvm && echo ok`. Résultat attendu : `ok` ou non. Il est **informatif** (`continue-on-error: true`) tant qu'il n'a pas passé dix fois de suite. Sa réponse tranche le désaccord entre le blog de 2025 et l'annonce de 2024 *pour ce dépôt*.
3. **Niveau 2, si la sonde est verte** : un job `kvm-smoke` qui construit `fire2-shim`, le rootfs et le pool, puis lance un seul scénario (`TestJailer…` le plus court). Sur déclenchement manuel (`workflow_dispatch`) et en planification hebdomadaire, **pas à chaque PR**, pour limiter la fragilité.
4. **Repli** : un runner auto-hébergé est **déconseillé pour un dépôt public** : « Self-hosted runners should almost never be used for public repositories… any user can open pull requests against the repository and compromise the environment » ([GitHub Docs, Secure use](https://docs.github.com/en/actions/reference/security/secure-use)). Si le niveau 2 échoue, garder les tests KVM en local avec `make` et publier la dernière sortie dans le dépôt (par exemple `docs/last-e2e.txt` avec le commit et la date). Si l'auteur y tient, un worker privé relié par un dépôt privé miroir reste possible, mais coûte du soin.

Limites à connaître : 6 h par job ; un runner gratuit se paie en variabilité (disque de 14 Go, hôtes partagés) : les mesures de latence prises en CI **ne sont pas comparables** aux mesures de ARCHITECTURE.md. Ne jamais publier un chiffre de performance venu de la CI hébergée sans l'étiqueter.

## 6. Le minimum d'entretien réaliste

Estimation [déduction] à partir de ce qui est mesuré plus haut. Aucune source ne donne ce chiffre pour un projet tel que fire2.

| Tâche | Fréquence | Durée | Justification |
|---|---|---|---|
| Mettre à jour Firecracker, jailer et leur somme de contrôle | tous les 4 à 6 mois | 3 à 4 h | Le support minimal est de 6 mois par version ([RELEASE_POLICY.md:96](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/RELEASE_POLICY.md#L96)). 5 versions mineures sont sorties en 2026 (1.15 en mars, 1.16 en juin, 1.17 en septembre, 1.18 en novembre, 1.19 en décembre). fire2 est sur 1.16.1 ([defaults/main.yml:38](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38)), version dont le support s'est terminé le 2026-12-03 : c'est **la première dette à payer**. Prévoir aussi la somme de contrôle `aarch64` si un jour un worker ARM est voulu (seule la somme x86_64 est présente). |
| Mise à jour des dépendances (Go, npm, actions) | mensuelle, automatisée | 1 h par mois, moins avec un bot | Activer Dependabot ou Renovate (E2B : 48 commits de `renovate[bot]`, premier contributeur en nombre dans le clone). Les alertes de sécurité sont aujourd'hui **désactivées** (API : « Dependabot alerts are disabled »). |
| Relire une alerte CI rouge | à chaque rouge | 30 min | Seulement s'il y a une CI. |
| Répondre aux issues et PR | 1 passage par semaine | 1 h par semaine → 4 h par mois | Le guide propose d'annoncer un délai de réponse (« within 7 days » dans l'exemple d'opensource.guide). Annoncer plus long : 14 jours. |
| Vérifier que l'instance et les secrets sont sains | mensuelle | 30 min | Jeton Tailscale, certificat, base. |
| Une release avec changelog | à chaque jalon (environ 1 par mois) | 30 min | Voir 4. |

Total : **environ 5 à 7 h par mois** en moyenne en comptant les 4 h de Firecracker étalées. Avec Dependabot et un délai de réponse de 14 jours, **4 h par mois** est un plancher honnête. Sous ce plancher, il vaut mieux déclarer le projet en pause que le laisser se dégrader en silence.

Phrase à mettre dans le README [hypothèse] : « État : développement actif, une personne, sur du temps libre. Réponse aux issues sous 14 jours. Le projet peut être mis en pause : dans ce cas ce README le dit ». Elle coûte une minute et supprime l'ambiguïté qui fait paraître un dépôt abandonné.

### Ce qu'il faut refuser

D'après les modèles de Litestream et de opensource.guide, et d'après la situation de fire2 :

1. **Les PR de fonctionnalité sur les snapshots** : c'est le terrain d'apprentissage de l'auteur. Corrections de bugs oui, fonctionnalité non.
2. **Les demandes de SaaS** : facturation, comptes multi-organisation, quotas payants. fire2 est gratuit et ne sera jamais monétisé ; une instance publique avec quotas est un métier à part (c'est ce que fait E2B, voir les autres documents).
3. **La compatibilité d'API E2B**, tant que fire2 n'a pas ses propres fondations : chaque endpoint à imiter est un contrat à maintenir seul. Une couche d'adaptation peut venir plus tard, séparée.
4. **Les runtimes en grand nombre** : trois images (Node, Python, Go) ou moins, avant d'accepter une quatrième. Chaque image est une surface de mise à jour.
5. **Les distributions et architectures hors cible** : un seul système d'exploitation hôte (Ubuntu LTS), une architecture (x86_64) tant que personne ne maintient l'autre.
6. **Le support d'installation à distance** : les demandes d'aide par message privé. Une question publique, une issue, une réponse écrite qui sert à tous.
7. **Les feuilles de route de tiers** : « ajoute Kubernetes », « ajoute Windows ». Une réponse standard, un lien vers le périmètre.
8. **Une instance publique ouverte** sans quotas ni mention légale (voir 3.3).

## 7. Ce que ça change pour fire2

**À copier**

- Le `CONTRIBUTING` à trois listes de Litestream (accepté, à discuter, refusé), avec le motif « burnout » écrit.
- La cadence d'un billet technique court par mécanisme (SlicerVM), en réutilisant ce qui est déjà écrit (`state-divergence.md`, le jailer).
- La franchise sur les limites d'Uncloud : une section « Ce que fire2 ne fait pas encore » (réseau, snapshots, fichiers par API, streaming, plus d'un vCPU).
- Le choix d'E2B de séparer les tests qui ont besoin de KVM sur un runner dédié : un job `kvm` isolé qui ne bloque pas les PR.

**À simplifier**

- La CI : niveau 0 (sans KVM) d'abord. Pas de matrice d'architectures, pas de runner auto-hébergé.
- Le périmètre public : trois commandes, une image, une machine. Le multi-machines se démontre avec deux workers, pas avec dix.
- L'instance publique : remplacer par une démo enregistrée, ou la passer sur invitation.

**À ne pas copier**

- **Le modèle commercial de SlicerVM** (licence à clé, EULA) : incompatible avec « gratuit, jamais monétisé ».
- **Le plein-temps d'Uncloud** : son rythme, son Discord de plus de 300 membres et ses sponsors ne sont pas transposables à quelques heures par mois.
- **La dépendance à un tiers** (Ignite chez Weaveworks) : ne pas faire reposer le projet sur un hébergeur ou un sponsor précis ; garder `make`/`ansible` suffisants pour tout réinstaller.
- **Le volume d'E2B** (11 workflows CI, CODEOWNERS, `renovate[bot]`, équipe) : ça demande une équipe, pas une personne.

**Contestation de l'ordre « réseau puis snapshots »** : sur ce document seul, rien ne prouve que les snapshots doivent venir avant. Mais le réseau a un **prérequis de gouvernance** (inscription fermée, quota, TTL plafonné, mention des données) que la liste actuelle n'a pas. Je recommande d'insérer, avant le réseau, une étape « instance verrouillée + vitrine à niveau », d'environ deux week-ends.

**Ordre conseillé pour la vitrine** [hypothèse] :

1. Licence, description, topics, corriger le paragraphe d'état du README et renvoyer vers `docs/`.
2. Fermer l'inscription, plafonner le TTL, rendre `FIRE2_API_URL` obligatoire.
3. Passer Firecracker de 1.16.1 à 1.19.x ou 1.18.x avec la suite jailer sur la machine de test.
4. CI niveau 0, puis job sonde KVM.
5. Démo de 60 s + `v0.1.0` + premier article.

Les points 1 à 3 sont faisables en un week-end. Ils changent plus la perception du dépôt que n'importe quelle fonctionnalité.

## Incertitudes

- **Les neuf raisons d'échec** de Coelho et Valente : le résumé ne les donne pas, le PDF n'a pas pu être lu par l'outil. Je n'ai donc pas écrit la part de « manque de temps » dans les abandons. À lire dans l'article avant de citer un chiffre.
- **KVM sur runners hébergés** : le blog de 2025 et l'annonce de 2024 ne se contredisent peut-être pas (accélération pour Android sur certains runners, pas d'imbrication pour tout) ; seule une exécution sur le dépôt de l'auteur tranche. Je n'ai pas lancé de workflow. La phrase « technically possible » attribuée à la documentation GitHub n'a pas été retrouvée dans la page.
- **Drafter** : aucun run visible via l'API ; le workflow est écrit, son état de passage actuel est inconnu.
- **Instance publique** : tous les constats viennent du code au commit `3ab2f45`. La configuration en production (variables d'environnement, proxy devant l'API, règles du pare-feu, limites ajoutées par Vercel ou un reverse proxy) n'a pas été observée et pourrait réduire les risques décrits.
- **Démarrage local** : l'échec de `docker compose` sans `POSTGRESQL_VERSION` est une déduction de lecture, pas une exécution.
- **Les avis de recruteurs** sont des blogs ou des articles de 2017 : pas d'enquête quantitative. J'ai écarté tout pourcentage de ces sources.
- **Heures d'entretien** : estimation personnelle, non validée par une source externe.
- **Licence** : le choix entre Apache-2.0 et MIT relève de l'auteur ; je n'ai pas de contrainte connue (dépendances du `go.mod` non auditées pour leurs licences).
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
