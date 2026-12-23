# 72. Jeu : apprendre pour de bon en construisant

Date de rédaction : 23/12/2026. Sources du code : fire2 au commit `3ab2f45` (2026-12-11), Firecracker `4c43556`, tester Codecrafters `ebe4ad2`.

## En bref

- L'auteur code les snapshots pour **apprendre**. La mesure de réussite n'est donc pas « le code marche », mais « il sait le refaire, l'expliquer et le défendre dans trois semaines ». La recherche donne cinq leviers solides : se tester (récupération), espacer, tenter avant de recevoir l'aide, s'expliquer à soi-même, retirer l'aide petit à petit.
- Le point le plus important pour ce projet : l'IA qui écrit le code fait gagner du temps et fait perdre de l'apprentissage. Dans un essai contrôlé de 2026 sur une bibliothèque Python inconnue, le groupe avec assistant a 15,4 % de moins au quiz, surtout en débogage, sans gain de vitesse significatif ([Shen et Tamkin](https://arxiv.org/abs/2601.20245), v3). Les usagers de l'IA qui ont gardé un bon score posaient des questions de concept ou demandaient une explication avec le code. Les trois profils de délégation ou de dépendance ont 24 à 39 %.
- Conséquence : Claude Code est un **tuteur** sur les snapshots (explique, questionne, relit après coup), jamais un auteur. Une consigne ne suffit pas : on la double par un hook qui bloque les écritures dans les fichiers de snapshot (voir section 5).
- Une tâche de 1 à 2 h suit toujours le même gabarit : échauffement (rappel), **prédis**, tentative sans indice, indices gradués (jamais de niveau « solution »), preuve observable, questions de contrôle, fiche de notion. Gabarits remplis pour trois vraies tâches de fire2 en section 4 : un réseau (R2), deux snapshots (S1 à la main, S2 pause/reprise).
- Les formats de référence (Codecrafters, labs xv6, blog_os, Gossip Glomers) vérifient tous par **un test boîte noire sur le comportement observable**, avec des entrées aléatoires ou des pannes injectées. Aucun ne vérifie la compréhension. Notre ajout : une preuve de raisonnement (prédiction écrite avant la mesure, vérifiable dans l'historique git) et une preuve de vigilance (casser le code exprès et montrer que le test le voit).
- Pour le jeu : l'XP ne se gagne que sur des preuves, jamais sur les indices, l'IA ou l'activité. Le rappel espacé est rattaché aux tâches (échauffement de 3 questions), sans perte d'XP et sans date butoir : une pause allonge l'échauffement, elle ne punit pas.
- Limite honnête : aucune de ces études ne porte sur un développeur seul qui construit son projet de portfolio. Tout ce qui suit est une **déduction** à partir d'élèves, d'étudiants et de développeurs payés (section « Incertitudes »).

## 1. Ce que dit la recherche, et ce que ça change

Légende : **[doc]** lu dans la source citée, **[secondaire]** rapporté par un résumé ou un communiqué que je n'ai pas pu recouper dans l'article, **[déduction]** ma conclusion.

### 1.1 Apprentissage de base

| Résultat | Source | Force | Conséquence de conception |
|---|---|---|---|
| Se tester bat relire. À 5 minutes, relire gagne ; à 2 jours et 1 semaine, se tester gagne, alors que les relecteurs se croient plus sûrs d'eux. Le communiqué de l'université cite 61 % contre 40 % à une semaine [secondaire] | [Roediger et Karpicke 2006](https://pubmed.ncbi.nlm.nih.gov/16507066/), [communiqué](https://source.washu.edu/2006/03/repeated-testtaking-better-for-retention-than-repeated-studying/) | Forte (replications nombreuses) mais matériel : textes en prose | Les « fiches de notion » ne se relisent pas : elles servent à produire des questions auxquelles on répond de mémoire |
| Sur dix techniques, deux ont une utilité jugée haute : tests pratiques et pratique distribuée. Surlignage, relecture, résumé : faible | [Dunlosky et al. 2013](https://scholars.duke.edu/publication/954654) (résumés : [UNB](https://www.unb.ca/fredericton/cetl/services/teaching-tips/instructional-methods/effective-learning-techniques.html)) | Revue de synthèse, [secondaire] pour les détails | Aucune mécanique de jeu « relire le cours » |
| L'écart optimal entre deux révisions croît avec le délai avant le test final : de 20-40 % d'un délai d'une semaine à 5-10 % d'un délai d'un an | [Cepeda et al. 2008](https://digitalcommons.usf.edu/psy_facpub/1766/) ; méta-analyse : [Cepeda et al. 2006](https://pubmed.ncbi.nlm.nih.gov/16719566/) (839 mesures, 317 expériences) | Forte, mais mots et faits isolés, pas du code | Écarts croissants (1 jour, puis quelques jours, puis semaines). Chiffres exacts à ne pas prendre au pied de la lettre pour du code [déduction] |
| Certaines difficultés aident (espacer, se tester, varier), beaucoup d'autres nuisent. Une difficulté n'est « désirable » que si l'apprenant peut la surmonter | [Bjork et Bjork 2011](https://bjorklab.psych.ucla.edu/wp-content/uploads/sites/13/2016/04/EBjork_RBjork_2011.pdf) | Cadre théorique, reconnu circulaire par certains critiques [secondaire] | On règle la difficulté : budget d'échec borné, aide disponible. Pas de « difficulté pour la difficulté » |
| Résoudre avant de recevoir l'explication (échec productif) : effet net en faveur de « problème d'abord » quand le protocole est fidèle (g de 0,37 à 0,58), mais les jeunes élèves (CE2-CM2) et les compétences générales favorisent « explication d'abord » | [Kapur 2008](https://link.springer.com/doi/10.1007/s11412-008-9059-z) (177 élèves de 11e), [Sinha et Kapur 2021](https://doi.org/10.3102/00346543211019105) (53 études, 166 comparaisons) | Moyenne à forte, mais maths et sciences, élèves | Avant l'aide, on tente et on écrit son hypothèse. **Après**, on consolide (fiche, questions). Sans consolidation, ce n'est que de la frustration [déduction] |
| Peu de guidage marche mal pour les débutants : l'avantage du guidage ne disparaît que quand l'apprenant sait assez pour se guider seul | [Kirschner, Sweller, Clark 2006](https://caseresources.hsph.harvard.edu/resource/why-minimal-guidance-during-instruction-does-not-work) | Débattue | Le débutant en snapshots a besoin d'étayage. Le désaccord (ci-dessous, projet) porte surtout sur le mot « minimal » |
| Les exemples résolus aident les débutants et cessent d'aider (voire nuisent) quand l'expertise grandit : **expertise reversal** | [Kalyuga, Ayres, Chandler, Sweller 2003](https://ro.uow.edu.au/edupapers/136) | Forte | Donner un exemple d'une notion nouvelle (une fois), le retirer ensuite. À réévaluer quand l'auteur maîtrise |
| Retirer pas à pas les étapes d'un exemple résolu (backward fading) + invites à s'expliquer améliore le transfert proche | [Atkinson, Renkl, Merrill 2003](https://asu.elsevierpure.com/en/publications/transitioning-from-studying-examples-to-solving-problems-effects-/) | Moyenne [secondaire] | Séquence S1 puis S2 : la première tâche est très guidée, la suivante retire les appuis |
| Les élèves qui s'expliquent spontanément les exemples apprennent plus (15,3 explications par exemple contre 2,8 ; 82 % contre 46 % de réussite pour les 4 moins performants ; très petit échantillon) ; quand on **provoque** l'auto-explication, elle aide aussi | [Chi et al. 1989](https://serc.carleton.edu/resources/19512.html), [Chi et al. 1994](https://asu.elsevierpure.com/en/publications/eliciting-self-explanations-improves-understanding/) | 1989 corrélationnel, 1994 expérimental [secondaire] | Question de contrôle obligatoire après un test vert |
| Méta-analyse de l'auto-explication : 64 études, effet petit à modéré (g de 0,40 à 0,70 selon le type d'invite) | [Bisra et al. 2018](https://doi.org/10.1007/s10648-018-9434-x) ; valeurs par type d'invite : [résumé du TUM](https://www.clearinghouse.edu.tum.de/wp-content/uploads/2023/09/CHU-KR-25_ENG_Bisra_2018_Selbsterklaerungen.pdf) | Moyenne, surtout étudiants | Les invites « pourquoi ? » dirigées sur un point précis font mieux que « explique » en général [secondaire] |
| L'étayage (scaffolding) est un guidage **temporaire** : réduire les degrés de liberté, garder le but en vue, montrer les traits critiques, gérer la frustration, démontrer | [Wood, Bruner, Ross 1976](https://pubmed.ncbi.nlm.nih.gov/932126/) (enfants de 3-5 ans, pyramide de cubes) | Cadre fondateur, peu quantitatif | Chaque tâche borne son périmètre et nomme le but observable |
| L'apprentissage par projet (PBL) : méta-synthèse favorable à la rétention longue et aux compétences ; mais Kirschner et al. disent que « minimal guidance » échoue, et Hmelo-Silver et al. répondent que le PBL réel est très étayé | [Strobel et van Barneveld](https://scholarworks.iu.edu/journals/index.php/ijpbl/article/view/35844) [secondaire], Hmelo-Silver, Duncan, Chinn 2007 [secondaire] | Débattue | fire2 est un vrai projet : l'étayage est la condition, pas une option |

### 1.2 Aide, indices et gaming

- Les élèves qui « jouent avec le système » (demander l'aide jusqu'à la réponse, tâtonner au hasard) apprennent nettement moins ; la fréquence de ce comportement prédit la note à un post-test aussi bien que les connaissances préalables ([Baker, Corbett, Koedinger, Wagner, CHI 2004](https://hci.rwth-aachen.de/materials/conferences/CHI2004/1p383.pdf), résumé et discussion lus). Les auteurs lient le comportement à une **orientation vers la performance** (réussir) plutôt que vers l'apprentissage. Le lien entre abus d'aide et moins d'apprentissage avait été établi par Aleven et Koedinger en 2000 ([Baker, retour sur dix ans](https://learninganalytics.upenn.edu/ryanbaker/PSCS-gaming-v6.pdf), introduction lue).
- Les tuteurs ont réagi de deux façons : aide à plusieurs niveaux plutôt que la réponse sur demande, et leçons conçues **sans indice « bottom-out »** (celui qui donne la réponse) (même article CHI 2004, discussion). Des travaux plus récents notent qu'un indice final peut servir d'exemple résolu et qu'il ne faut pas tout traiter en abus ([Shih, Koedinger, Scheines 2008](https://www.cmu.edu/dietrich/philosophy/docs/scheines/Shih_Koedinger_Scheines_2008_EDM.pdf)) [secondaire].
- **Piège pour un jeu** : un système de points est exactement ce qui pousse à l'orientation « performance ». Donc l'XP ne doit jamais être gagnable en gamant le système (cliquer des indices, coller du code, pousser des commits vides). Cette conclusion est une **déduction** de Baker et al. ; je n'ai pas trouvé d'étude de gamification sur ce point précis.

### 1.3 Assistants IA, code et apprentissage (2024-2026)

| Étude | Ce qui est établi | Limite |
|---|---|---|
| [Shen et Tamkin, « How AI Impacts Skill Formation »](https://arxiv.org/abs/2601.20245) (arXiv, v1 28/01/2026, **v3 23/11/2026**, qui corrige des chiffres) | 52 développeurs (53 ont fini, 1 écarté), bibliothèque Trio inconnue, tâche de 35 min, quiz de 27 points juste après. Avec IA : −4,15 points, soit −15,4 % (d de Cohen 0,738, p = 0,010), le plus gros écart en débogage. Vitesse : pas de gain significatif (certains ont passé jusqu'à 15 requêtes ou plus de 30 % du temps à écrire des requêtes). Six profils : 65-86 % au quiz pour les trois qui gardent un effort cognitif (génération puis compréhension, code avec explication, questions de concept), 24-39 % pour délégation, dépendance croissante, débogage itératif par l'IA. Les auteurs attribuent le gain du groupe sans IA au fait de **rencontrer et résoudre seul les erreurs** | Petit échantillon (profils de 2 à 7 personnes dans le billet du blog), travailleurs recrutés en ligne, quiz immédiat (aucune mesure à distance), études à corrélation pour les profils. L'[article du blog Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills) cite encore ~50 % contre ~67 % : j'utilise les chiffres du PDF v3 |
| [Bastani et al., PNAS 2025](https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html) (~1 000 lycéens, maths) | [secondaire : lu via le [résumé Wharton](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/) et la presse] L'IA libre améliore les exercices (+48 %) mais fait −17 % à l'examen sans IA ; une version « tuteur » avec garde-fous améliore les exercices (+127 %) sans perte à l'examen. La plupart des élèves demandaient la réponse | Maths au lycée, pas du code |
| [Lehmann, Cornelius, Sting](https://arxiv.org/abs/2409.09047) (v2, mars 2025) | Pas d'effet global ; **substituer** l'IA à son travail élargit la couverture et affaiblit la compréhension, **compléter** son étude améliore la compréhension ; l'écart entre faibles et forts en connaissances grandit | Labo, élèves |
| [Fernandes et al., Computers in Human Behavior 2026](https://research.aalto.fi/en/publications/ai-makes-you-smarter-but-none-the-wiser-the-disconnect-between-pe/) | [secondaire] L'IA améliore la performance (LSAT) et fait surestimer sa propre performance ; la surestimation est plus forte avec plus de culture IA | Raisonnement logique, pas du code |
| [Prather et al., ICER 2024, « The Widening Gap »](https://arxiv.org/abs/2405.17739) | Les difficultés métacognitives des novices persistent avec l'IA et s'y ajoutent de nouvelles ; les étudiants déjà en difficulté en pâtissent le plus | Cours d'initiation à la programmation |
| [METR, juillet 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/) | 16 développeurs expérimentés, 246 tâches sur leurs dépôts : +19 % de temps avec IA, alors qu'ils prévoyaient −24 % et croyaient encore −20 % après. METR signale lui-même des résultats datés (outils début 2025) et une mise à jour de février 2026 que je n'ai pas pu relire | Ne mesure **pas** l'apprentissage ; utile seulement pour l'écart entre ressenti et mesure |

**Ce que j'en tire** [déduction] : (1) l'illusion de compétence est documentée à plusieurs endroits (Fernandes, METR, Bastani) : le **ressenti** de l'auteur ne sert pas de preuve ; (2) le profil du bon usage est connu (questions de concept, explication avec le code) et s'oppose point par point à la délégation ; (3) les erreurs rencontrées seul sont une partie du mécanisme, donc on n'automatise pas le débogage des snapshots ; (4) ce sont les garde-fous qui comptent, pas l'outil (Bastani : même modèle, deux règles du jeu, deux résultats).

## 2. Dix règles de conception

1. **Tentative avant aide.** Aucun indice avant une hypothèse écrite en 5 lignes (ce que je crois, ce que je vais essayer). Appui : Kapur, Baker (aide demandée avant la tentative).
2. **Budget d'échec borné.** 20 à 30 min de tentative seul, puis niveau 1 de l'échelle. Si le temps passé dépasse deux fois l'estimation, on **réduit le périmètre** ou on monte un niveau, on ne s'obstine pas. Appui : Bjork (difficulté surmontable), Kirschner (le débutant a besoin de guidage).
3. **Les indices coûtent de l'effort, pas des points.** Pour chaque niveau : écrire ce qu'on a essayé, attendre 10 min. L'XP ne baisse pas (une pénalité décourage de demander ; hypothèse non vérifiée). Appui : Baker.
4. **Pas de niveau « solution » sur les snapshots.** L'échelle s'arrête à des questions de structure. Sur le réseau (apprentissage secondaire), un exemple résolu **après** la tentative est permis, comme dans les tuteurs qui assument l'indice final en exemple (Shih et al.).
5. **Un test vert n'est pas une compréhension.** Questions de contrôle obligatoires, réponses écrites avant de voir la réponse attendue. Appui : Chi, Bisra, Shen (le débogage est l'écart).
6. **Prédis, puis mesure** pour tout chiffre (taille, durée, état). La prédiction est commitée avant la mesure. Appui : se tester avant de voir (Roediger), surprise utile à la mémoire [déduction].
7. **Rappel intégré aux tâches**, pas un onglet de cartes à part (section 3.6). Appui : Dunlosky, Cepeda.
8. **Retrait de l'aide d'une tâche à l'autre.** S1 est guidée par un protocole, S2 n'a que des critères. Appui : Atkinson et Renkl, Kalyuga.
9. **Preuve de vigilance.** Après le test vert, casser le code d'une manière précise (retirer l'appel de reprise, par exemple) et montrer que le test échoue. C'est vérifiable par machine et ça force à relire sa propre logique. Non sourcé : inspiré du test de mutation [déduction].
10. **L'IA suit la règle de la section 5, vérifiée par hook et par historique git**, pas par bonne volonté.

## 3. Les briques d'une tâche de 1 à 2 h

### 3.1 Découpage d'une tâche (gabarit de temps)

```
 0:00  échauffement : 3 questions de rappel (sections 3.6)            5-10 min
 0:10  prédis : hypothèses écrites, commitées                          5-10 min
 0:20  tentative sans aide (budget d'échec 20-30 min, un minuteur)
       |-- bloqué ? -> indice niveau 1 (après avoir écrit l'essai)
       |-- encore ? -> niveau 2 puis 3 (10 min d'attente chacun)
 1:15  preuve : test vert + mesures collées                           10-15 min
 1:30  vigilance : casser exprès, voir le test échouer                5 min
 1:35  contrôle : 3 questions écrites, puis réponse attendue          10 min
 1:45  fiche de notion (5 lignes) + 2 cartes de rappel                10 min
```

Une tâche qui ne tient pas dans 2 h est mal découpée : on la coupe, on ne gonfle pas le temps. Si la tâche contient une inconnue forte (comme R2 ci-dessous), on garde 2 h et on sépare la partie « comprendre » (expérience à la main) de la partie « écrire le code ».

### 3.2 Écrire la tâche

Une tâche valide a : un **but observable** (« depuis l'hôte, le ping vers le guest répond »), un périmètre explicite (ce qui est hors tâche), les **fichiers de fire2 à lire** (avec lignes), des **prérequis de notion**, des critères de preuve numérotés comme les critères de la suite de tests du dépôt (A1..A12, B1 « rien ne reste » : [jailer_e2e_test.go:178](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L178), [ARCHITECTURE.md:90](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90)). Interdit dans une tâche : « implémente X » sans critère, et toute séquence d'appels recopiable.

### 3.3 Un indice gradué qui n'est pas la solution

Cinq niveaux, du moins au plus d'aide. Le **niveau 3 est le plafond pour les snapshots**.

| Niveau | Forme | Exemple générique | Interdit |
|---|---|---|---|
| 0 | Le but seul | « Un snapshot restauré continue le même processus » | |
| 1 | Où regarder | « Qui parle aujourd'hui au socket API de Firecracker ? Trouve les appelants » | Dire quoi faire |
| 2 | Quelle notion lire | « Lis la section sur l'état Paused dans la doc Firecracker. Qu'arrête-t-elle exactement ? » | Citer la commande |
| 3 | Question de structure | « Dessine les transitions d'état permises. Que se passe-t-il si Remove arrive pendant la pause ? » | L'ordre des appels, les noms de champs |
| 4 | Exemple résolu **d'un autre problème** ou relecture après coup de la solution de l'auteur | Réseau seulement, après tentative | Snapshots : jamais avant que l'auteur ait sa version qui passe |

Règles : un indice **pose une question ou nomme un endroit**, il ne contient pas l'enchaînement des étapes ; il ne contient pas de code de la fonction visée ; il est écrit pour que le suivant soit encore utile (progression, pas répétition). Test d'un bon indice : si on le colle dans la fonction, rien ne compile ou rien ne marche.

### 3.4 Une question de contrôle qui vérifie la compréhension

Types qui exigent plus que de la reconnaissance :

- **Pourquoi** (cause) : « Pourquoi faut-il suspendre la machine avant de copier sa mémoire ? »
- **Et si** (contrefactuel) : « Que se passe-t-il si le volume disque change entre la création et la restauration ? »
- **Où est la panne** (débogage, le point où Shen et Tamkin voient le plus gros écart) : on donne un symptôme, l'auteur propose trois causes classées.
- **Frontière** : « Qu'est-ce qui n'est PAS dans le snapshot ? »

Mauvaises questions : définitions (« Qu'est-ce que PATCH /vm ? »), questions dont la réponse est un nom propre, questions qu'un copier-coller de la doc règle. Chaque question a une **réponse attendue en 2-3 lignes**, cachée jusqu'à ce que l'auteur ait écrit la sienne (retour d'information après tentative). Critère : l'auteur doit citer un fait observé dans son propre run (une taille, une durée, une erreur), pas seulement un principe.

### 3.5 « Prédis puis mesure »

Protocole en 4 temps : (1) `prediction.md` : 3 à 5 prédictions chiffrées ou binaires avec une incertitude (« entre 100 et 300 Mio, je dirais 256 ») ; (2) commit ; (3) mesure, collée telle quelle (sortie de commande, pas un résumé) dans `mesure.md` ; (4) trois lignes **sur l'écart** : ce que je croyais, ce qui est vrai, pourquoi je me trompais. L'écart est l'objet d'apprentissage. Vérification mécanique : le commit de `prediction.md` est antérieur à celui de `mesure.md` (`git log --diff-filter=A --format=%ct -- <fichier>`). Ça ne prouve pas l'honnêteté, mais ça rend la triche coûteuse et le contrat visible.

### 3.6 Fiche de notion et rappel espacé

**Fiche de notion** (≤ 15 lignes, dans le dépôt, un fichier par notion) : 1) la question que la notion résout, en une phrase ; 2) le vocabulaire (3-5 mots, définis) ; 3) **le modèle mental** en un schéma ASCII ou 5 lignes ; 4) l'erreur typique ; 5) 2 cartes de rappel. Écrite **par l'auteur** après la tâche, avec ses mots (c'est de l'auto-explication). Claude peut la critiquer, pas la rédiger.

**Rappel espacé sans corvée**, trois mécanismes :

1. **Échauffement de tâche** : au début de chaque tâche, 3 questions tirées des fiches des tâches précédentes (priorité à ce qui concerne la tâche du jour, puis à ce qui a le plus d'ancienneté). Durée 3-5 min. C'est du rappel, de l'espacement et de l'entrelacement sans calendrier à tenir.
2. **Intervalles par boîtes** (3 boîtes) : bonne réponse, la carte passe à la boîte suivante (réapparition plus tard) ; mauvaise réponse, retour boîte 1 sans autre effet. Pas de décompte quotidien. Calendrier indicatif : ~1 jour, ~1 semaine, ~1 mois, conforme à « l'écart croît avec le délai de test » (Cepeda) [déduction : valeurs choisies, pas tirées d'une étude sur le code].
3. **Pause sans pénalité** : après une longue absence, l'échauffement passe de 3 à 5 cartes les plus anciennes, rien d'autre. Une carte ratée ne retire jamais d'XP ; elle en donne un peu (réponse correcte à retardement), pour inciter à y revenir.

Ce que le jeu ne doit **pas** faire : séries (streaks), notifications de rappel, files de cartes en retard, classement. Aucune étude citée ici ne les soutient, et la série est l'exemple type de mécanique qui punit la pause.

### 3.7 Schéma du flux d'une tâche

```
          +----------------------------- fiche + 2 cartes -------------------+
          v                                                                  |
 [échauffement] -> [prédis] -> [tentative seule] -> [indices 1..3] -> [preuve]
   (cartes des        |  (commit)   (budget 20-30 min)  (essai écrit   (test vert
    tâches passées)   |                                 d'abord)        + mesures)
                      |                                     |              |
                      +--- l'écart prédit/mesuré -----------+--> [vigilance] -> [contrôle] -+
                          alimente le contrôle                  (casser exprès)   (écrit)   |
                                                                                            v
                                                                                  [fiche de notion]
```

## 4. Trois modèles remplis sur de vraies tâches de fire2

Faits de départ (tous relus) : le shim lance le jailer avec `CLONE_NEWPID|CLONE_NEWNET` et le réseau du VM ne contient que `lo` ([server.go:193-198](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L193-L198)) ; la config Firecracker n'a ni interface réseau ni quoi que ce soit hors boot, disque, machine, vsock ([client.go:204-210](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L204-L210)) ; l'agent monte `lo` ([init_linux.go:69-71](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L69-L71), [:135](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L135)) ; l'état `Paused` est lu mais rien ne le produit ([state.go:53-54](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L53-L54)) ; l'interface `vm` n'a ni pause ni reprise ([vm.go:18-34](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L18-L34)).

### Modèle 1. R2 : une interface dans le guest, un ping depuis l'hôte

| Champ | Contenu |
|---|---|
| ID, durée | R2, 2 h (dont 30 min d'expérience à la main) |
| Niveau d'aide IA | **Binôme** : Claude peut écrire du code réseau répétitif (netlink, struts) à la demande, après la tentative de l'auteur. Hypothèse : le réseau n'est pas l'objet d'apprentissage prioritaire |
| But observable | Un VM a une interface `eth0` UP avec une IP fixe ; l'hôte, **entré dans le netns du VM**, la joint par ping ; rien n'apparaît dans le netns racine |
| Hors tâche | Sortie vers Internet (NAT), DNS, IP par VM, pare-feu, pool d'adresses |
| À lire avant | server.go:193-198 ; client.go:204-256 ; init_linux.go:57-80 ; [ARCHITECTURE.md:34-39](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L34-L39) (le jail a `dev/net/tun`, le VM n'a aucune capacité) ; doc Firecracker [network-setup.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md) |
| Notions | namespace réseau, périphérique TAP, qui possède le TAP (UID), `virtio-net` côté guest, `/sys/class/net` |

**Échauffement** : 3 cartes tirées des tâches précédentes (au pire, sur le jailer : « qui est PID 1 du namespace et pourquoi le shim ne passe pas `--new-pid-ns` ? »).

**Prédis** (à commiter dans `notes/r2-prediction.md`) :
1. Après l'ajout du TAP, `ip -o link` sur l'hôte (netns racine) montrera-t-il un nouveau lien ? Pourquoi ?
2. À quel moment exact le netns du VM existe-t-il, et à quel moment Firecracker lit-il sa config ? Écris la chronologie des événements entre `cmd.Start()` et le premier état Running.
3. Qui doit être propriétaire du TAP pour que Firecracker (UID du VM, sans capacité) puisse l'ouvrir ?
4. Combien de millisecondes ajoute la création de l'interface au « create → Running » ? (Aujourd'hui le VM est Running environ 75 ms après le spawn, d'après le commentaire de [vm.go:83-86](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L83-L86).)

**Consigne** : (a) à la main, dans un netns jetable, crée un TAP, boot un Firecracker minimal, fais apparaître `eth0` dans le guest et ping-le ; note ce qui t'a surpris. (b) Seulement ensuite, intègre-le dans le worker.

**Échelle d'indices** :
- N1 : « Dans quel processus et dans quel namespace le TAP doit-il exister *avant* que Firecracker ne lise sa config ? Qui sait quel est ce namespace, et quand ? »
- N2 : lis dans [jailer.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md) ce que fait l'option `--netns` (ligne 77) et ce que cela change à l'origine du namespace.
- N3 (carte des options, plafond sur cette tâche) : il existe deux familles d'approches (le namespace existe avant le shim, ou la carte réseau est ajoutée après le démarrage). Dresse pour chacune la liste de ce qu'il faut **nettoyer** si le worker plante au milieu (le dépôt a déjà `Reap` et la réconciliation de 30 s). Choisis et justifie en 5 lignes.
- N4 : après ta solution, relecture par Claude.

**Preuve** (comme les critères A/B du dépôt, test d'intégration derrière une étiquette de build) :
- R2-a : dans le guest, `/sys/class/net/eth0/operstate` vaut `up` et l'adresse est celle prévue (via `exec`).
- R2-b : ping de l'hôte, dans le netns du VM, vers l'IP du guest : 3 réponses sur 3.
- R2-c : `ip -o link` du netns racine identique avant et après.
- R2-d : après `Remove`, ni TAP ni netns ne restent (« rien ne reste », critère B1 du dépôt).
- R2-e : deux VM simultanés avec **la même IP guest** ne se gênent pas. C'est ce qui rend le netns par VM utile, et ce que demanderont les clones de snapshot (voir [network-for-clones.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md), lignes 11-18) [déduction].
- Vigilance : retire l'ouverture de l'interface dans l'agent ; R2-a et R2-b doivent échouer.

**Contrôle** :
1. Pourquoi la création du TAP dans le netns racine puis son déplacement est-elle plus fragile que sa création directe dans le bon namespace ? (Attendu : fenêtre pendant laquelle le lien existe au mauvais endroit, nom en collision, nettoyage après plantage.)
2. Que voit un VM compromis si son TAP est dans le netns racine ? (Attendu : le réseau de l'hôte ; c'est la raison d'être de la séparation.)
3. Qu'as-tu mesuré pour la prédiction 4, et d'où vient l'écart ?
**Fiche** : « namespace réseau et TAP ». **Rappel** : à l'échauffement de S2 (état et nettoyage), 3 jours plus tard.

### Modèle 2. S1 : un snapshot à la main, sans une ligne de Go

| Champ | Contenu |
|---|---|
| ID, durée | S1, 2 h |
| Niveau d'aide IA | **Tuteur** (section 5) : questions de concept et relecture de notes uniquement |
| But observable | Un Firecracker lancé à la main est suspendu, snapshoté, tué, puis restauré dans un **autre** processus ; un processus du guest continue là où il en était. Les tailles et durées sont mesurées |
| Hors tâche | Écrire du code fire2, le disque (snapshot du volume), le réseau |
| À lire avant | [snapshot-support.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md) en entier (surtout 217-226, 396-402, 510-514, 630-638, 756-768) ; [ARCHITECTURE.md:47](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47) |
| Notions | suspension (Paused), fichier mémoire, fichier d'état, snapshot complet/différentiel, `RLIMIT_FSIZE`, reset de vsock |

**Prédis** (`notes/s1-prediction.md`) :
1. Taille du fichier mémoire pour un VM de 256 Mio ? Du fichier d'état (ordre de grandeur) ?
2. Temps entre « Paused » et fichiers écrits ; entre « load » et « premier exec qui répond » ?
3. L'agent de fire2 écoute sur vsock ([main.go:23](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L23)). Après restauration, un exec **sur une connexion déjà ouverte** réussit-il ? Un exec sur une **nouvelle** connexion ?
4. Si le snapshot est restauré 60 s plus tard, l'horloge du guest (`date`) a-t-elle pris 60 s de retard ? Et `/proc/uptime` ? (Je ne connais pas la réponse : mesure.)
5. Avec `RLIMIT_FSIZE` à 64 Mio et un guest de 256 Mio, que se passe-t-il à la création du snapshot ? (ARCHITECTURE.md:47 l'annonce : reproduis-le.)

**Consigne** : lance à la main un Firecracker sans jailer dans un dossier jetable avec la forme de config de [client.go:245-256](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L245-L256) ; fais tourner dans le guest quelque chose qui prouve la continuité (compteur, `sleep` long) ; produis un snapshot, tue le processus, restaure dans un nouveau, constate. Extension : reproduis la limite de fichier et note le symptôme exact.

**Échelle d'indices** :
- N1 : « La doc dit quel état précède la création. Qu'est-ce qui, sinon, continuerait de muter la mémoire ? »
- N2 : « Quelles ressources du processus d'origine le nouveau processus doit-il retrouver pour restaurer ? Lis la phrase des lignes 510-514. »
- N3 : « Fais la liste de tout ce qui constitue l'état d'un VM (processeur, mémoire, périphériques, disque, hôte). Pour chaque ligne : dans le snapshot ou hors snapshot ? » Pas d'ordre d'appels.

**Preuve** (vérifiable par un script `tools/check-proof S1`) :
- S1-a : `notes/s1-prediction.md` commité avant `notes/s1-mesure.md`.
- S1-b : `s1-mesure.md` contient un tableau de mesures avec les sorties brutes (taille des deux fichiers, durées).
- S1-c : une transcription montre le compteur du guest avant le kill et **après** la restauration, sans repartir de zéro.
- S1-d : la section « écarts » nomme au moins une prédiction fausse et son explication.
- Vigilance : restaure en changeant un chemin de disque sans le rendre accessible ; note le message d'erreur exact.

**Contrôle** :
1. Pourquoi suspendre avant de créer ? (Attendu : un état cohérent, vCPU et périphériques arrêtés, la mémoire ne change plus.)
2. Le snapshot contient-il le disque ? Si non, que se passe-t-il si le disque a changé entre création et restauration, et que cela implique-t-il pour le volume dm-thin de fire2 ([pool.go:156-159](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L156-L159) crée déjà des instantanés de volume) ? (Attendu : non ; la cohérence mémoire/disque est un problème à part.)
3. Deux VM restaurés du **même** snapshot : qu'ont-ils en commun qui devrait être unique ? (Attendu : [doc Firecracker 632-638](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L632-L638) : identifiants, graines aléatoires, entropie, jetons.)
**Fiche** : « snapshot de microVM : ce qu'il contient et ce qu'il ne contient pas ». **Rappel** : échauffement de S2 (jour suivant), puis de la tâche de réseau suivante.

### Modèle 3. S2 : pause et reprise dans le worker (PAUSED devient vrai)

| Champ | Contenu |
|---|---|
| ID, durée | S2, 1 h 30 à 2 h |
| Niveau d'aide IA | **Tuteur strict** : aucune ligne de code de pause/reprise ni de test sur ce comportement écrite par Claude |
| But observable | Un sandbox RUNNING peut être suspendu puis repris ; `State` rapporte PAUSED ; `Exec` est refusé pendant la pause et marche après |
| Hors tâche | Fichiers de snapshot, restauration, API gRPC publique, stockage |
| À lire avant | vm.go:18-34, 298-340 ; state.go (tout) ; [manager.go:263-284](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L263-L284) ; [service.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/service.go) (la boucle `run`, vers les lignes 60-150) ; [orchestrator/CLAUDE.md:65](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/CLAUDE.md#L65) (PAUSED rafraîchit `last_seen_at`) |
| Notions | acteur (un goroutine propriétaire de l'état), machine à états, idempotence, interroger l'API Firecracker par socket Unix |

**Prédis** :
1. Quand un sandbox est suspendu, combien de temps avant que `State` le rapporte PAUSED ? (Le sondage est de 2 s : [service.go:12](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/service.go#L12).)
2. Que retourne `Exec` pendant la pause : quelle erreur, de quel code ?
3. Suspendre un VM déjà suspendu : erreur ou sans effet ? (Décide, puis vérifie dans la doc.)
4. Un VM suspendu pendant plus de 30 s est-il marqué perdu par l'orchestrateur ? (Indice de lecture : la table de l'orchestrateur.)

**Consigne** : fais exister la suspension et la reprise de bout en bout, du `Manager` jusqu'à Firecracker, de façon que les tests existants avec le faux VM restent verts et qu'un test d'intégration prouve le comportement sur un vrai VM.

**Échelle d'indices** :
- N1 : « Qui parle aujourd'hui à l'API de Firecracker, et pour faire quoi ? » (cherche les appelants du client HTTP de `runtime.Client`).
- N2 : « Lis ce que signifie Paused dans la doc (vCPU, périphériques, minuteurs). Qu'est-ce que ça implique pour la surveillance de vie et pour l'exécution d'une commande ? »
- N3 : « Dessine les transitions permises entre STARTING, RUNNING, PAUSED, UNKNOWN, DEAD. Que doit faire l'acteur si une commande arrive pendant qu'une autre est en cours ? Pourquoi `Exec` passe-t-il hors de l'acteur et pas `Remove` ? »

**Preuve** :
- S2-a : après la suspension, `State` renvoie PAUSED, test avec le faux VM **et** test d'intégration.
- S2-b : `Exec` pendant la pause renvoie `ErrSandboxNotRunning` ; après reprise il réussit.
- S2-c : un processus lancé avant la pause existe encore après la reprise (même PID, `/proc/uptime` continu).
- S2-d : suspendre un suspendu, reprendre un VM qui tourne : comportement défini, testé, documenté dans le commentaire de la méthode.
- S2-e : `Remove` d'un sandbox suspendu : rien ne reste (critère « rien ne reste »).
- Vigilance : retire l'appel de reprise ; S2-b doit échouer à la reprise.

**Contrôle** :
1. Pourquoi la suspension passe-t-elle par l'acteur alors que `Exec` s'exécute dans la goroutine de l'appelant ? (Attendu : elle modifie l'état du VM et doit être sérialisée avec stop et remove ; `Exec` ne le modifie pas.)
2. Que se passe-t-il si le worker plante pendant la pause et redémarre ? (Attendu : se raccrocher au VM via le shim ; l'état n'est lu qu'au sondage, il faut le vérifier.)
3. Qu'est-ce qu'un VM suspendu consomme encore sur l'hôte ? (Attendu : sa mémoire, son volume, son UID et son cgroup ; aucun CPU.)
**Fiche** : « machine à états d'un sandbox et acteur ». **Rappel** : échauffement de la tâche de création du snapshot.

## 5. Règles d'usage de l'IA

### 5.1 Principe

Le critère de partage est celui de Shen et Tamkin : **qui fait l'effort cognitif**. Claude peut augmenter la compréhension (questions de concept, explication du code que l'auteur a écrit), jamais la remplacer (génération puis copier-coller, débogage délégué).

| Zone | Claude Code **peut** | Claude Code **doit refuser** |
|---|---|---|
| Snapshots (créer, charger, états, fichiers, restauration) | Expliquer une notion (page fault, copy-on-write, userfaultfd) ; indiquer la section de doc ; poser les questions de contrôle ; relire **après** que l'auteur ait un test vert ; critiquer ses tests (cas manquants) ; décrire un symptôme observé sans le corriger | Écrire une ligne de la pause, de la création, de la restauration, de la machine à états associée ; donner la séquence d'appels ; écrire ou corriger les assertions du test de snapshot ; « réparer » un test rouge en modifiant le code ; résumer ligne à ligne le code d'E2B avant que l'auteur ait sa version |
| Réseau | Selon R2 : binôme après tentative | Choisir à la place de l'auteur l'architecture (netns avant ou après) |
| Tâches annexes (proto, flags, docs, formatage, scripts de lancement, fixtures) | Tout | |
| Notes et fiches | Critiquer, signaler une erreur factuelle, proposer des questions | Les rédiger |
| Mesures | Écrire le script qui les collecte | Fournir des chiffres inventés ou « typiques » à la place d'une mesure |

### 5.2 Mise en œuvre : une consigne ne suffit pas

La doc de Claude Code est elle-même claire : un style de sortie est une instruction que Claude suit, « it doesn't guarantee » ; ce qui doit arriver à chaque fois s'obtient avec un **hook** ([output styles](https://code.claude.com/docs/en/output-styles), encadré en tête de page). Et une règle `deny` sur Bash « isn't a security boundary » ([permissions](https://code.claude.com/docs/en/permissions)). Donc trois couches, du plus mou au plus dur :

1. **`CLAUDE.md` du dépôt** : la règle en clair (« sur les chemins de snapshot, tu es tuteur : pas d'écriture, pas de séquence d'appels, indices niveau 0-3 »), plus l'échelle d'indices de la section 3.3.
2. **Style de sortie « Tuteur »**, fichier `.claude/output-styles/tuteur.md`, `keep-coding-instructions: true`, qui impose : lire la tentative écrite d'abord, répondre par une question ou un pointeur de doc, jamais de code de la fonction visée. Le style intégré **Learning** laisse des `TODO(human)` mais écrit le reste : il convient au réseau, pas au snapshot ([docs](https://code.claude.com/docs/en/output-styles), section Learning).
3. **Verrou dur** : `permissions.deny` sur `Edit(/internal/packages/snapshot/**)` (adapter au vrai chemin ; `Write` se couvre par la règle `Edit`) **et** un hook `PreToolUse` sur `Edit|Write|Bash` qui sort avec le code 2 si la commande touche ces chemins (`sed -i`, `tee`, redirections). Les redirections `>` sont contrôlées par les règles `Edit` ; les autres formes ne le sont pas toujours. Ce verrou est un garde-fou, pas un mur : c'est l'auteur qui l'a posé, il peut le lever, et c'est le but (il sait quand il triche).

Contrôle a posteriori, vérifiable : `git log` ne doit montrer aucun commit signé par l'outil sur les fichiers de snapshot ; le script de preuve compare aussi les dates de `prediction.md`, du test, du code.

### 5.3 Quatre phrases d'amorce à garder

- « Voici ma tentative en 5 lignes, qu'est-ce qui manque dans mon modèle mental ? » (profil gagnant : question de concept)
- « Explique-moi pourquoi, sans me donner le code. »
- « Le test est vert. Pose-moi trois questions de contrôle. »
- « Relis mon code **après coup** : quelles hypothèses non testées vois-tu ? »

### 5.4 Quand l'IA est-elle utile quand même ?

Quand le but n'est plus d'apprendre : tâches annexes (voir tableau) et, une fois les snapshots maîtrisés, la revue critique et la recherche de cas limites. L'**expertise reversal** s'applique aussi ici : à mesure que l'auteur progresse, la règle peut se desserrer. On propose une réévaluation après la tâche S-création : si l'auteur répond bien à ses questions de contrôle sans aide, on passe de « tuteur strict » à « binôme ».

## 6. Comment les autres vérifient la réussite

| Format | Vérification | Ce qu'il faut en retenir |
|---|---|---|
| **Codecrafters** | À chaque `git push`, un testeur lance **votre programme** comme boîte noire ; les étapes se débloquent dans l'ordre ([doc](https://docs.codecrafters.io/challenges/how-challenges-work)). Les testeurs sont des dépôts publics. Chaque stage décrit le concept, la tâche, **ce que fait le testeur** (section « Tests ») et des notes ([aof-07-fi1.md:37-67](https://github.com/codecrafters-io/build-your-own-redis/blob/a5aa8c47ffdd11ca7833c3b7feee7db32ab8aee5/stage_descriptions/aof-07-fi1.md#L37-L67)). Les clés, valeurs et noms de fichiers sont **tirés au hasard** à chaque exécution ([test_aof_replay_single_command.go:22-28](https://github.com/codecrafters-io/redis-tester/blob/ebe4ad29a991d3a9b162beb3c3200ff3790c4d78/internal/test_aof_replay_single_command.go#L22-L28)) ; un test « anti-triche » envoie une commande que personne ne demande d'implémenter (`MEMORY DOCTOR`) et **échoue si la réponse est celle d'un vrai Redis** (elle contient « Sam »), pour détecter un simple relais vers le vrai serveur ([anti_cheat.go:34-52](https://github.com/codecrafters-io/redis-tester/blob/ebe4ad29a991d3a9b162beb3c3200ff3790c4d78/internal/anti_cheat.go#L34-L52)) | Écrire pour chaque tâche la section « Ce que vérifie le test » ; des entrées aléatoires empêchent de coder en dur la réponse. Aucune vérification de compréhension |
| **Labs xv6 (MIT 6.S081)** | `make grade` exécute des tests sur l'OS construit ; certains labs demandent aussi des **réponses écrites** (`answers-*.txt`, p. ex. questions sur gdb) et `time.txt` (heures passées) ; les indices (« Some hints ») nomment fichiers et fonctions, jamais le code ; « challenge exercises » facultatifs ([lab syscall](https://pdos.csail.mit.edu/6.828/2023/labs/syscall.html)) | Le modèle le plus proche : test automatique **plus** réponses écrites plus temps déclaré. On reprend `time.txt` (comparer estimation et réel). Les réponses écrites ne sont notées que par des humains |
| **OSTEP projects** | Un script `test-xxx.sh` par projet, une ligne par test (« test 1: passed »), un dossier `tester` commun ; certains projets n'ont pas de tests encore ([README](https://github.com/remzi-arpacidusseau/ostep-projects)) | Même idée, plus simple : un script local lisible |
| **Writing an OS in Rust** | Le noyau lance ses propres tests puis quitte QEMU avec un code via le périphérique `isa-debug-exit` (0x10 succès, 0x11 échec, mappé sur 0 pour `cargo test`) ; les tests d'« attendu : panique » inversent la logique ; délai de 5 min ([blog_os, testing](https://os.phil-opp.com/testing/)) | Le test s'exécute **dans** la machine et sort par un code de sortie ; pour fire2 : `exec` dans le guest qui sort avec un code, lu par l'hôte |
| **Build Your Own X** | Liste de tutoriels externes classés par thème ; la page ne décrit **aucune** vérification ([dépôt](https://github.com/danistefanovic/build-your-own-x)) | À ne pas copier : rien ne prouve ni la réussite ni l'apprentissage |
| **Fly Gossip Glomers** | Le simulateur **Maelstrom** envoie des opérations à vos nœuds, **injecte des pannes** et vérifie un invariant : valeurs de broadcast toutes lues, identifiants uniques, lecture finale d'un compteur égale à la somme des ajouts, anomalies de Kafka (écritures perdues, décalages non monotones) avec l'historique des opérations en cause ([défis](https://fly.io/dist-sys/), [broadcast 3a](https://fly.io/dist-sys/3a/), [workloads](https://github.com/jepsen-io/maelstrom/blob/main/doc/workloads.md)) | Le meilleur format pour les erreurs : le rapport d'échec montre **l'historique** qui viole la règle, ce qui est une aide au diagnostic sans donner le correctif |

Synthèse pour fire2 [déduction] :

- Tous vérifient un **comportement observable** depuis l'extérieur. C'est la bonne base : un critère par observation, un test par critère.
- Aucun ne vérifie la compréhension de façon automatique. Notre complément est faible mais honnête : prédiction commitée avant la mesure (S1-a), vigilance (casser exprès) et questions de contrôle auto-évaluées. Sans les deux premières, un test vert ne prouve rien d'appris ; sans la troisième, rien ne prouve que le test teste bien.
- Maelstrom donne un modèle pour plus tard : un test qui injecte des pannes (tuer le worker pendant la pause, couper le shim) est précisément la suite de tests de robustesse que le dépôt a déjà (cas B2-B8 de [jailer_e2e_test.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L449)) : la réutiliser pour la pause et le snapshot.
- Pour l'anti-triche des tests de snapshot, l'équivalent du test `MEMORY DOCTOR` est de **changer une valeur du guest après la création et vérifier qu'elle est celle d'avant à la restauration**, avec une valeur aléatoire par exécution.

## 7. Ce que ça impose au jeu

À reprendre dans le game design (documents de jeu) :

1. **XP = preuve** : une ligne de preuve (R2-a, S1-b…) rapporte de l'XP quand son critère passe ; l'XP d'une tâche s'ouvre seulement si prédiction, test, vigilance et contrôle sont tous présents. Rien pour les commits, lignes, indices ou sorties d'IA.
2. **Aucune pénalité pour une pause**. Pas de série, pas de date limite, pas de décroissance. Une carte oubliée ne coûte rien ; une carte retrouvée rapporte.
3. **Les indices sont gratuits en XP, payants en effort** (essai écrit + 10 min d'attente), et plafonnés au niveau 3 sur les snapshots.
4. **Les « boss » sont des tests de robustesse** (tuer le worker, couper le shim), pas des points de vie.
5. **L'écran de tâche suit le gabarit 3.1** : minuteur de budget d'échec, champs d'essai, prédiction à commiter, fiche à rédiger.
6. **Le mode IA est visible** (Tuteur strict, Tuteur, Binôme) et change ce qui se débloque. Un « mode IA » sans effet sur l'XP : seule la preuve compte.

## Incertitudes

- Aucune étude citée ne porte sur un développeur adulte seul qui construit son propre projet. Tout transfert (élèves, étudiants, développeurs recrutés en ligne vers l'auteur de fire2) est une déduction.
- Shen et Tamkin mesurent l'apprentissage **tout de suite** et sur 52 personnes ; les autres résultats (Bastani, Fernandes) viennent de résumés que je n'ai pas pu recouper avec les articles. La v3 corrige des chiffres de la v1 : si le texte final change encore, revoir ces nombres.
- Les écarts de révision (1 jour, 1 semaine, 1 mois) sont des choix, pas des résultats : les études d'espacement portent sur des mots et des faits, pas du code.
- L'effet de l'échec productif est établi pour des maths et des sciences ; je n'ai pas trouvé de mesure sur du code système. Les limites d'âge et de matière de la méta-analyse de Sinha et Kapur sont notées plus haut ; le détail des moyens de « fidélité » du protocole n'a pas été relu.
- L'idée de preuve de vigilance (casser exprès) n'a pas de source : c'est une adaptation du test de mutation.
- Je ne sais pas si la restauration d'un snapshot laisse l'horloge du guest en retard ni dans quelles conditions (prédiction S1-4, volontairement non tranchée). Je n'ai pas pu lancer Firecracker ici (pas de `/dev/kvm`) : aucun chiffre de taille ou de durée n'est mesuré dans ce document.
- Les affirmations sur les mécanismes de verrouillage de Claude Code (`deny`, hook, styles) viennent de la documentation du 23/12/2026 ; leur comportement exact (formes de commandes non couvertes) n'a pas été testé ici.
- Le niveau de départ de l'auteur en Go, en noyau Linux et en virtualisation est une hypothèse (Go confirmé par le dépôt, le reste inconnu). Le gabarit d'aide (étayage fort au début, retrait ensuite) en dépend.

## Sources

Dépôts (liens permanents) :
- fire2 `3ab2f45` : [server.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go), [client.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go), [state.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go), [vm.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go), [manager.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go), [ARCHITECTURE.md](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md).
- Firecracker `4c43556` : [snapshot-support.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md), [network-for-clones.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md), [jailer.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md), [network-setup.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md).
- Codecrafters : [définition Redis `a5aa8c4`](https://github.com/codecrafters-io/build-your-own-redis/tree/a5aa8c47ffdd11ca7833c3b7feee7db32ab8aee5), [testeur Redis `ebe4ad2`](https://github.com/codecrafters-io/redis-tester/tree/ebe4ad29a991d3a9b162beb3c3200ff3790c4d78).

Recherche (pages lues le 23/12/2026) : voir les liens du texte ; pages lues en entier ou en grande partie : [Shen et Tamkin v3 (PDF)](https://arxiv.org/pdf/2601.20245), [billet Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills), [METR](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/), [Baker et al. CHI 2004](https://hci.rwth-aachen.de/materials/conferences/CHI2004/1p383.pdf), [Baker, retour sur le gaming](https://learninganalytics.upenn.edu/ryanbaker/PSCS-gaming-v6.pdf), [docs Claude Code : styles de sortie](https://code.claude.com/docs/en/output-styles), [permissions](https://code.claude.com/docs/en/permissions), [hooks](https://code.claude.com/docs/en/hooks-guide), [blog_os](https://os.phil-opp.com/testing/), [labs xv6](https://pdos.csail.mit.edu/6.828/2023/labs/syscall.html), [Gossip Glomers](https://fly.io/dist-sys/). Les autres références sont lues à travers leurs résumés (marqués [secondaire]).
