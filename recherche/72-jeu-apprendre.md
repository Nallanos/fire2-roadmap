# 72. Jeu : apprendre pour de bon en construisant

Date de rédaction : 23/12/2026. Sources du code : fire2 au commit `3ab2f45` (2026-12-11), Firecracker `4c43556`, tester Codecrafters `ebe4ad2`.

## En bref

- L'auteur code les snapshots pour **apprendre**. La mesure de réussite n'est donc pas « le code marche », mais « il sait le refaire, l'expliquer et le défendre dans trois semaines ». La recherche donne cinq leviers solides : se tester (récupération), espacer, tenter avant de recevoir l'aide, s'expliquer à soi-même, retirer l'aide petit à petit.
- Le point le plus important pour ce projet : l'IA qui écrit le code fait gagner du temps et fait perdre de l'apprentissage. Dans un essai contrôlé de 2026 sur une bibliothèque Python inconnue, le groupe avec assistant a 15,4 % de moins au quiz, surtout en débogage, sans gain de vitesse significatif ([Shen et Tamkin](https://arxiv.org/abs/2601.20245), v3). Les usagers de l'IA qui ont gardé un bon score posaient des questions de concept ou demandaient une explication avec le code. Les trois profils de délégation ou de dépendance ont 24 à 39 %.
- Conséquence : Claude Code est un **tuteur** sur les snapshots (explique, questionne, relit après coup), jamais un auteur. Une consigne ne suffit pas : on la double par un hook qui bloque les écritures dans les fichiers de snapshot (voir section 5).
- Une tâche de 1 à 2 h suit toujours le même gabarit : échauffement (rappel), **prédis**, tentative sans indice, indices gradués (jamais de niveau « solution »), preuve observable, questions de contrôle, fiche de notion. Gabarits remplis pour cinq vraies tâches de fire2 en section 4 : un réseau (R2) et quatre de snapshots (S1 à la main, S2 pause/reprise, S3 disque et mémoire, S4 restauration).
- Les formats de référence (Codecrafters, labs xv6, blog_os, Gossip Glomers) vérifient tous par **un test boîte noire sur le comportement observable**, avec des entrées aléatoires ou des pannes injectées. Aucun ne vérifie la compréhension. Notre ajout : une preuve de raisonnement (prédiction écrite avant la mesure, figée par son empreinte : une date de commit ne prouve rien, voir 3.8) et une preuve de vigilance (casser le code exprès et montrer que le test le voit).
- Pour le jeu : l'XP ne se gagne que sur des preuves, jamais sur les indices, l'IA ou l'activité. Le rappel espacé est rattaché aux tâches (échauffement de 3 questions), sans perte d'XP et sans date butoir : une pause allonge l'échauffement, elle ne punit pas.
- Quatre trous comblés le 23/12 après relecture. (1) Disque et mémoire d'un snapshot forment une paire : tâche S3, avec le mécanisme lu dans Firecracker et dans fire2. (2) La restauration a ses tâches et ses critères (S4 : vsock, horloge, entropie, identité réseau des clones). (3) Le verrou de la section 5.2 est écrit et testé sur 28 commandes, et `tools/check-proof` est spécifié (3.8) : une date de commit se falsifie en une variable d'environnement, testé. (4) Coût estimé en 4.7 : environ 25 h nominales pour R2 et S0 à S5, 25 à 40 h réalistes, avec un ordre relié aux priorités de [11-fire2-orchestrateur.md](11-fire2-orchestrateur.md) (section 15).
- Piège de calendrier trouvé pour S2 : sur le Firecracker épinglé (1.16.1), après une pause suivie d'une reprise sans snapshot, les nouvelles connexions vsock lancées par l'hôte restent bloquées. L'`Exec` de fire2 en est une. Corrigé en 1.16.2 et en 1.17.0 ; la version est tranchée (cible 1.19.0, repli 1.18.0, D7 de [83](83-architecture-cible.md)) : la monter avant S2, ce qui fixe aussi le format des snapshots (voir S2).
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
| Résoudre avant de recevoir l'explication (échec productif) : effet net en faveur de « problème d'abord » quand le protocole est fidèle (g de 0,37 à 0,58), mais les jeunes élèves (de la 2e à la 5e année américaine, soit environ CE1-CM2) et les compétences générales favorisent « explication d'abord » | [Kapur 2008](https://link.springer.com/doi/10.1007/s11412-008-9059-z) (effectif et niveau non revérifiés : **[incertain]**), [Sinha et Kapur 2021](https://doi.org/10.3102/00346543211019105) (53 études, 166 comparaisons) | Effet global modéré (g = 0,36, intervalle 0,20 à 0,51) ; 0,37 à 0,58 avec un protocole fidèle ; après correction du biais de publication la méta-analyse estime 0,87. Maths et sciences, élèves | Avant l'aide, on tente et on écrit son hypothèse. **Après**, on consolide (fiche, questions). Sans consolidation, ce n'est que de la frustration [déduction] |
| Peu de guidage marche mal pour les débutants : l'avantage du guidage ne disparaît que quand l'apprenant sait assez pour se guider seul | [Kirschner, Sweller, Clark 2006](https://caseresources.hsph.harvard.edu/resource/why-minimal-guidance-during-instruction-does-not-work) | Débattue | Le débutant en snapshots a besoin d'étayage. Le désaccord (ci-dessous, projet) porte surtout sur le mot « minimal » |
| Les exemples résolus aident les débutants et cessent d'aider (voire nuisent) quand l'expertise grandit : **expertise reversal** | [Kalyuga, Ayres, Chandler, Sweller 2003](https://ro.uow.edu.au/edupapers/136) | Forte | Donner un exemple d'une notion nouvelle (une fois), le retirer ensuite. À réévaluer quand l'auteur maîtrise |
| Retirer pas à pas les étapes d'un exemple résolu (backward fading) + invites à s'expliquer améliore le transfert proche | [Atkinson, Renkl, Merrill 2003](https://asu.elsevierpure.com/en/publications/transitioning-from-studying-examples-to-solving-problems-effects-/) | Moyenne [secondaire] | Séquence S1 puis S2 : la première tâche est très guidée, la suivante retire les appuis |
| Les élèves qui s'expliquent spontanément les exemples apprennent plus (les « bons » élèves produisent bien plus d'auto-explications ; échantillon très petit. Les chiffres 15,3 contre 2,8 et 82 % contre 46 % cités auparavant ne figurent pas sur la page liée : **[incertain]**) ; quand on **provoque** l'auto-explication, elle aide aussi | [Chi et al. 1989](https://serc.carleton.edu/resources/19512.html), [Chi et al. 1994](https://asu.elsevierpure.com/en/publications/eliciting-self-explanations-improves-understanding/) | 1989 corrélationnel, 1994 expérimental [secondaire] | Question de contrôle obligatoire après un test vert |
| Méta-analyse de l'auto-explication : 69 tailles d'effet issues de 64 rapports, effet global modéré (g = 0,55, intervalle 0,45 à 0,65) en faveur des tâches avec invites d'auto-explication. Les invites qui demandent d'expliquer des **concepts** font significativement mieux que les invites métacognitives (expliquer son plan ou sa performance) ; le reste des modérateurs diffère peu | [Bisra et al. 2018](https://doi.org/10.1007/s10648-018-9434-x) (résumé de l'éditeur lu) ; [résumé du TUM](https://www.clearinghouse.edu.tum.de/wp-content/uploads/2023/09/CHU-KR-25_ENG_Bisra_2018_Selbsterklaerungen.pdf) | Moyenne, surtout étudiants | Les invites de la fiche et du contrôle portent sur le concept (« pourquoi cela marche-t-il ? »), pas sur « comment je me sens ». Une plage de g « de 0,40 à 0,70 selon l'invite » figurait dans une première version : non retrouvée dans les sources, retirée. L'avantage de « pourquoi dirigé » sur « explique » est **[incertain]** |
| L'étayage (scaffolding) est un guidage **temporaire** : réduire les degrés de liberté, garder le but en vue, montrer les traits critiques, gérer la frustration, démontrer | [Wood, Bruner, Ross 1976](https://pubmed.ncbi.nlm.nih.gov/932126/) (enfants de 3-5 ans, pyramide de cubes) | Cadre fondateur, peu quantitatif | Chaque tâche borne son périmètre et nomme le but observable |
| L'apprentissage par projet (PBL) : méta-synthèse favorable à la rétention longue et aux compétences ; mais Kirschner et al. disent que « minimal guidance » échoue, et Hmelo-Silver et al. répondent que le PBL réel est très étayé | [Strobel et van Barneveld](https://scholarworks.iu.edu/journals/index.php/ijpbl/article/view/35844) [secondaire], Hmelo-Silver, Duncan, Chinn 2007 [secondaire] | Débattue | fire2 est un vrai projet : l'étayage est la condition, pas une option |

### 1.2 Aide, indices et gaming

- Les élèves qui « jouent avec le système » (demander l'aide jusqu'à la réponse, tâtonner au hasard) apprennent moins, en **corrélation** (étude d'observation en classe, pas d'expérience : le sens de la cause n'est pas établi) ; la fréquence du comportement est corrélée à la note du post-test aussi fortement que les connaissances préalables et le niveau général, et, à connaissances préalables égales, les élèves qui trichent souvent ont un post-test nettement plus bas ([Baker, Corbett, Koedinger, Wagner, CHI 2004](https://hci.rwth-aachen.de/materials/conferences/CHI2004/1p383.pdf), résumé et discussion lus). Les auteurs lient le comportement à une **orientation vers la performance** (réussir) plutôt que vers l'apprentissage. Le lien entre abus d'aide et moins d'apprentissage avait été établi par Aleven et Koedinger en 2000 ([Baker, retour sur dix ans](https://learninganalytics.upenn.edu/ryanbaker/PSCS-gaming-v6.pdf), introduction lue).
- Les tuteurs ont réagi de deux façons : aide à plusieurs niveaux plutôt que la réponse sur demande, et leçons conçues **sans indice « bottom-out »** (celui qui donne la réponse) (même article CHI 2004, discussion). Des travaux plus récents notent qu'un indice final peut servir d'exemple résolu et qu'il ne faut pas tout traiter en abus ([Shih, Koedinger, Scheines 2008](https://www.cmu.edu/dietrich/philosophy/docs/scheines/Shih_Koedinger_Scheines_2008_EDM.pdf)) [secondaire].
- **Piège pour un jeu** : un système de points est exactement ce qui pousse à l'orientation « performance ». Donc l'XP ne doit jamais être gagnable en gamant le système (cliquer des indices, coller du code, pousser des commits vides). Cette conclusion est une **déduction** de Baker et al. ; je n'ai pas trouvé d'étude de gamification sur ce point précis.

### 1.3 Assistants IA, code et apprentissage (2024-2026)

| Étude | Ce qui est établi | Limite |
|---|---|---|
| [Shen et Tamkin, « How AI Impacts Skill Formation »](https://arxiv.org/abs/2601.20245) (arXiv, v1 28/01/2026, **v3 23/11/2026**, qui corrige des chiffres) | 52 développeurs (53 ont fini, 1 écarté), bibliothèque Trio inconnue, tâche de 35 min, quiz de 27 points juste après. Avec IA : −4,15 points, soit −15,4 % (d de Cohen 0,738, p = 0,010), le plus gros écart en débogage. Vitesse : pas de gain significatif (le groupe qui délègue tout finit plus vite, 19,5 min contre 23, mais ne fait qu'environ 20 % du groupe IA ; d'autres posent beaucoup de requêtes, par exemple 15, ou passent plus de 30 % du temps à les écrire). Six profils : 65-86 % au quiz pour les trois qui gardent un effort cognitif (génération puis compréhension, code avec explication, questions de concept), 24-39 % pour délégation, dépendance croissante, débogage itératif par l'IA. Les auteurs attribuent le gain du groupe sans IA au fait de **rencontrer et résoudre seul les erreurs** | Petit échantillon (profils de 2 à 7 personnes dans le billet du blog), travailleurs recrutés en ligne, quiz immédiat (aucune mesure à distance), études à corrélation pour les profils. L'[article du blog Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills) cite encore ~50 % contre ~67 % : j'utilise les chiffres du PDF v3 |
| [Bastani et al., PNAS 2025](https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html) (~1 000 lycéens, maths) | [secondaire : lu via le [résumé Wharton](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/) et la presse] L'IA libre améliore les exercices (+48 %) mais fait −17 % à l'examen sans IA ; une version « tuteur » avec garde-fous améliore les exercices (+127 %) sans perte à l'examen. La plupart des élèves demandaient la réponse | Maths au lycée, pas du code |
| [Lehmann, Cornelius, Sting](https://arxiv.org/abs/2409.09047) (v2, mars 2025) | Pas d'effet global ; **substituer** l'IA à son travail élargit la couverture et affaiblit la compréhension, **compléter** son étude améliore la compréhension ; l'écart entre faibles et forts en connaissances grandit | Labo, élèves |
| [Fernandes et al., Computers in Human Behavior 2026](https://research.aalto.fi/en/publications/ai-makes-you-smarter-but-none-the-wiser-the-disconnect-between-pe/) | [secondaire] L'IA améliore la performance (LSAT) et fait surestimer sa propre performance ; la surestimation est plus forte avec plus de culture IA | Raisonnement logique, pas du code |
| [Prather et al., ICER 2024, « The Widening Gap »](https://arxiv.org/abs/2405.17739) | Les difficultés métacognitives des novices persistent avec l'IA et s'y ajoutent de nouvelles ; les étudiants déjà en difficulté en pâtissent le plus | Cours d'initiation à la programmation |
| [METR, juillet 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/) | 16 développeurs expérimentés, 246 tâches sur leurs dépôts : +19 % de temps avec IA, alors qu'ils prévoyaient −24 % et croyaient encore −20 % après. METR signale lui-même des résultats datés (outils début 2025). Sa mise à jour du [24/02/2026](https://metr.org/blog/2026-02-24-uplift-update/) (lue) : nouvelle estimation de -18 % de temps (intervalle -38 % à +9 %) pour les anciens participants et -4 % pour les nouveaux, mais METR juge ce signal **peu fiable** (beaucoup de développeurs refusent de travailler sans IA, paie réduite à 50 $/h) et change son protocole | Ne mesure **pas** l'apprentissage ; utile seulement pour l'écart entre ressenti et mesure |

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

Protocole en 4 temps : (1) `prediction.md` : 3 à 5 prédictions chiffrées ou binaires avec une incertitude (« entre 100 et 300 Mio, je dirais 256 ») ; (2) commit ; (3) mesure, collée telle quelle (sortie de commande, pas un résumé) dans `mesure.md` ; (4) trois lignes **sur l'écart** : ce que je croyais, ce qui est vrai, pourquoi je me trompais. L'écart est l'objet d'apprentissage. Vérification mécanique : voir 3.8. La date d'un commit ne prouve rien (l'auteur du commit la fixe lui-même ; testé en 3.8). Ce qui compte, c'est que la prédiction soit écrite et figée avant que la mesure existe, et que la triche reste visible dans l'historique.

### 3.6 Fiche de notion et rappel espacé

**Fiche de notion** (≤ 15 lignes, dans le dépôt, un fichier par notion) : 1) la question que la notion résout, en une phrase ; 2) le vocabulaire (3-5 mots, définis) ; 3) **le modèle mental** en un schéma ASCII ou 5 lignes ; 4) l'erreur typique ; 5) 2 cartes de rappel. Écrite **par l'auteur** après la tâche, avec ses mots (c'est de l'auto-explication). Claude peut la critiquer, pas la rédiger.

**Rappel espacé sans corvée**, trois mécanismes :

1. **Échauffement de tâche** : au début de chaque tâche, 3 questions tirées des fiches des tâches précédentes (priorité à ce qui concerne la tâche du jour, puis à ce qui a le plus d'ancienneté). Durée 3-5 min. C'est du rappel, de l'espacement et de l'entrelacement sans calendrier à tenir.
2. **Quatre boîtes, avec une règle de montée, de descente, de sortie et de remplacement.** Les durées sont des écarts minimaux, jamais des échéances : une carte n'est pas « en retard », elle est seulement « disponible ».

   | Boîte | Disponible au plus tôt | Réponse juste | Réponse fausse |
   |---|---|---|---|
   | B1 | à la tâche suivante, au moins 1 jour après | B2 | reste en B1 |
   | B2 | 1 semaine après | B3 | B1 |
   | B3 | 1 mois après | B4 | B1 |
   | B4 | 3 mois après | reste en B4, la carte est « tenue » | B2 |

   - **Réponse partielle** : ne monte pas, ne descend pas. Le jeu demande trois notes (juste, partielle, fausse) et non deux, parce qu'une note binaire pousse à arrondir vers « juste ».
   - **Départ réglé sur la réussite réelle.** Si les trois questions de contrôle de la tâche sont réussies sans indice, les cartes de la notion démarrent en B2. Sinon elles démarrent en B1 et doivent y être justes **deux fois de suite** avant de monter. Appui faible : sur 1 589 participants (vocabulaire indonésien, pas du code), plus de répétitions au détriment de l'espacement améliorent surtout le test **immédiat**, et surtout pour les items difficiles ([Cao, Yan, Sana et al., CogSci 2025](https://escholarship.org/uc/item/61p4p686), résumé vu par recherche web : le texte intégral était inaccessible, **[secondaire]**). Le sens inverse pour les items faciles et un test différé ne sont pas établis ici **[incertain]**. Le seuil « deux fois de suite » est un choix **[déduction]**.
   - **Ne pas retirer une carte après une seule bonne réponse.** Dans l'expérience de Karpicke et Roediger (2008), les mots retirés du test dès le premier rappel réussi sont rappelés à 36 % et 33 % une semaine plus tard, contre environ 80 % quand le test continue (communiqué de l'université, **[secondaire]** : l'article n'a pas été relu ; [communiqué](https://www.purdue.edu/uns/x/2008a/080214KarpickeTest.html)). Une étude ultérieure à plan intra-sujet nuance l'ampleur de l'effet, selon la même page de recherche web **[incertain]**.
   - **Sortie du jeu** : une carte est retirée seulement après deux réponses justes de suite en B4, **ou** une réponse juste en B4 et un « usage sans aide » (la notion a servi, sans indice, dans une tâche ultérieure : c'est un rappel réel). Sinon elle reste en B4, où elle coûte une apparition tous les 3 mois. Valeurs choisies, pas tirées d'une étude sur le code **[déduction]**.
   - **Carte sangsue.** Après 4 réponses fausses cumulées, la carte est suspendue et le jeu demande de la **réécrire ou de la couper en plus petites questions**. Anki suspend à 8 fautes et conseille de changer la formulation et de découper ([manuel Anki, leeches](https://docs.ankiweb.net/leeches.html), lu) ; le seuil est plus bas ici parce qu'il y a quelques dizaines de cartes, pas des milliers **[choix]**. Aucune perte d'XP.
   - **Plafond d'échauffement** : 3 cartes (5 après plus de 3 semaines sans tâche). Ordre : notion de la tâche du jour, puis boîte la plus basse, puis la plus ancienne. Le reste attend sans conséquence.
   - Un travail de Rawson et collègues (2018) rapporterait 68 % contre 26 % à une semaine pour trois sessions espacées avec une bonne réponse chacune, par rapport à trois bonnes réponses dans une seule session ; je ne l'ai pas lu : la recherche web l'attribue à la [revue de Rawson et Dunlosky 2022](https://journals.sagepub.com/doi/full/10.1177/09637214221100484), sur 48 paires de vocabulaire lituanien-anglais **[secondaire]**.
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

### 3.8 `tools/check-proof` : la preuve vérifiable par machine

Les sections 3.5 et S1 citent ce script. Voici son contrat. Il ne juge pas la compréhension : il refuse les raccourcis les plus faciles et il écrit un reçu que le jeu peut lire (section 7).

**Le contrat de la tâche**, écrit et commité par l'auteur **avant** de commencer, dans `proof/<ID>.toml` :

```toml
id = "S2"
run = "go test -json -tags=integration -run 'TestProof/S2' ./internal/packages/sandboxmgr/"
criteria = ["S2-a", "S2-b", "S2-c", "S2-d", "S2-e", "S2-f"]   # un sous-test TestProof/S2-x par critère

[vigilance]
patch = "proof/S2-mutation.patch"   # écrit par l'auteur : retire l'appel de reprise
must_fail = ["S2-b"]                # exactement ceux-là, et la compilation reste verte

[order]
prediction = "notes/s2-prediction.md"
measure = "notes/s2-mesure.md"

[control]
answers = "notes/s2-controle.md"    # trois réponses, une par question

[protected]
globs = ["internal/packages/sandboxmgr/pause*.go"]   # la liste du verrou de 5.2
```

**Les six contrôles.** Sortie : une ligne `S2-b PASS` ou `S2-b FAIL <raison>` par critère. Codes de sortie : 0 tout passe, 1 un critère échoue, 2 contrat invalide, 3 raccourci détecté.

| # | Contrôle | Comment | Ce qu'il attrape |
|---|---|---|---|
| 1 | Critères | lance `run`, lit le JSON de `go test` ; chaque critère doit être en action `pass`. Un `skip` ou un critère absent échoue | `t.Skip`, test supprimé |
| 2 | Vigilance | crée un `git worktree` jetable, y applique le patch, relance. L'ensemble des tests en échec doit être **égal** à `must_fail`, la compilation doit passer. Supprime le worktree | assertions toujours vertes ; patch qui casse tout (tout rouge est refusé) |
| 3 | Ordre prédiction puis mesure | voir le tableau ci-dessous | mesure écrite avant la prédiction |
| 4 | Contrôle écrit | trois réponses d'au moins 40 mots chacune **[choix]** ; chacune contient au moins un jeton observé (nombre, durée, message d'erreur) qui figure dans `mesure.md` | réponse vide, réponse recopiée de la doc |
| 5 | Provenance | (a) trailers `Co-Authored-By` et auteur des commits qui touchent les chemins protégés ; (b) transcripts locaux de Claude Code : lignes `tool_use` d'`Edit`, `Write` ou `Bash` visant ces chemins | code écrit par l'IA, verrou levé |
| 6 | Reçu | écrit `receipts/S2.json` (section 7.2) | |

Le contrôle 5(b) s'appuie sur le fait que Claude Code écrit chaque session en JSONL dans `~/.claude/projects/<dossier>/` ; chaque ligne d'assistant contient des blocs `tool_use` avec `name` et `input` (format **observé** sur les sessions de cette machine, pas documenté). C'est un contrôle indépendant du hook : le hook empêche, le transcript témoigne. Limites : les transcripts peuvent être purgés, et une session lancée depuis un autre dossier n'est pas vue **[incertain]**.

**Pourquoi la date de commit ne suffit pas (testé le 23/12/2026).** Une commande : `GIT_COMMITTER_DATE=2020-01-01T00:00:00 GIT_AUTHOR_DATE=2020-01-01T00:00:00 git commit`. Le reflog suit la variable : la ligne `HEAD@{...}` du commit affiche 2020, pas l'heure réelle. Un rebase avec la même variable réécrit la date du committer des commits rejoués (la date d'auteur survit, sauf `--reset-author-date` ou `GIT_AUTHOR_DATE`). Donc :

| Signal | Qui le fixe | Falsifiable | Verdict |
|---|---|---|---|
| Date d'auteur ou de committer | l'auteur du commit (`GIT_AUTHOR_DATE`, `--date`) | oui, une commande | inutilisable |
| Date du reflog local | `GIT_COMMITTER_DATE` (testé) | oui, une variable d'environnement | inutilisable seul |
| Ordre dans le graphe : le commit de la prédiction est ancêtre de celui de la mesure (`git merge-base --is-ancestor`) | la structure de l'historique | seulement en réécrivant l'historique | utile, mais ne dit rien du temps réel |
| Empreinte de la prédiction écrite en tête de la mesure : `tools/measure-begin` refuse de démarrer si `prediction.md` n'est pas commité et écrit `prediction-sha256:` dans `mesure.md` | l'outil | oui si on réécrit les deux fichiers | rend la triche visible dans le diff, pas impossible |
| Heure de réception du push par GitHub : événement `PushEvent`, champ `created_at`, via `gh api repos/<o>/<r>/events` (forme **lue** sur un dépôt public ; la limite de 90 jours est **[incertain]**) | un tiers | non, sans tricher avec GitHub | fort ; il faut le réseau et un dépôt distant |
| Horodatage par un tiers (OpenTimestamps, RFC 3161) | un tiers | non | fort ; outil à ajouter, **non évalué ici** |

Choix proposé **[déduction]** : par défaut, ordre dans le graphe + empreinte (gratuit, hors ligne). Pour S1, S3 et S4, qui sont les tâches où l'on veut le plus croire la prédiction, un `git push` de la prédiction avant la mesure, et `check-proof --remote` qui lit l'événement. La menace réelle n'est pas un tiers : c'est l'auteur qui se rassure après coup, ou un assistant qui « complète » les notes. Un contrôle qui rend la triche visible suffit à ce niveau.

### 3.9 Mesurer que le dispositif marche pour l'auteur : test de rétention

Les études citées portent sur des élèves, des étudiants et des développeurs recrutés. Je n'ai trouvé aucune mesure sur un adulte autodidacte qui construit son propre projet, et pour du code la preuve est mince : une recherche web du 23/12/2026 ne trouve, en programmation, que des études de cas en cours d'initiation et pas d'expérience bien dotée avec test différé **[incertain : recherche large, non exhaustive]**. La seule façon de savoir si le dispositif marche pour l'auteur est de le mesurer sur lui. C'est un étalonnage à un sujet, pas une preuve.

**Modèle** : celui des « check-off meetings » des labs xv6, où un enseignant pose quelques questions sur la solution rendue ; la note est sur 5 et pèse 15 % ([page générale 2025](https://pdos.csail.mit.edu/6.1810/2025/general.html), lue). Ici l'examinateur est une session Claude **neuve**, sans accès au code, qui a seulement la question, la réponse attendue et la réponse de l'auteur.

1. **Écrire le test le jour de la tâche.** À la fiche de notion, l'auteur écrit 4 questions par tâche : 2 de **rappel** (même situation que la tâche) et 2 de **transfert** (une situation voisine, jamais vue : « Où est la panne » avec un symptôme nouveau). Pour chacune, la réponse attendue en 2 lignes. Le jeu **scelle** le tout (empreinte SHA-256, section 7) pour qu'on ne puisse plus l'ajuster après coup.
2. **Pré-test.** Avant la tâche, les mêmes questions de rappel sont posées une fois (S0 pour les notions déjà connues). Un bon score avant la tâche veut dire que le dispositif n'a rien apporté sur cette notion.
3. **Test différé.** Disponible à partir de **21 jours** après la dernière réponse juste de la tâche, puis de **90 jours** **[choix]**. Ce sont des délais minimaux, pas des échéances : une pause n'invalide rien, et le jeu ne signale pas de retard.
4. **Notation en double.** L'auteur note (0, 1, 2 par question, avec la réponse attendue sous les yeux) ; la session neuve note de son côté, sans voir la note de l'auteur. Un écart de plus d'un point sur une question est marqué « à relire ». La notation par modèle de réponses libres n'a pas été validée ici : elle sert de second regard, pas d'arbitre **[incertain]**.
5. **Un bras de comparaison léger.** Parmi les notions d'une même tâche, tirer au sort (tirage enregistré) une notion sur trois dont les cartes **ne sont pas** proposées à l'échauffement. On compare ensuite les deux groupes. Avec quelques notions, on ne détecte qu'un écart très grand ; on ne conclut rien de fin. Si l'auteur refuse de sacrifier des cartes, il saute ce point et garde 1 à 4.
6. **Règle de décision écrite d'avance** **[choix]** : rappel à 21 jours au moins 70 % et transfert au moins 50 % : on garde le dispositif tel quel. Rappel sous 50 % : on change une chose à la fois (plus de cartes en B1, cartes plus petites, fiche plus courte) et on remesure à la tâche suivante. Entre les deux : on ne change rien et on regarde la tâche suivante. Les seuils ne viennent d'aucune étude ; l'étude de Roediger et Karpicke (61 % contre 40 % à une semaine, sur de la prose, **[secondaire]**) ne sert que d'ordre de grandeur.
7. **Mesure de calibrage du temps** (reprise de `time.txt` des labs xv6) : pour chaque tâche, l'estimation en heures avant, le temps réel après, le nombre d'indices de chaque niveau. Le rapport réel sur estimation de R2 sert à corriger les estimations de S3, S4 et S5 (4.7).

## 4. Modèles remplis sur de vraies tâches de fire2, difficulté et calendrier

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
- N3 (carte des options, plafond sur cette tâche) : il existe deux familles d'approches (le namespace et son TAP existent avant que le shim lance le jailer ; ou le shim lance Firecracker **sans** `--config-file`, crée le TAP dans le namespace du processus déjà lancé, puis configure et démarre le VM par l'API sur le socket). L'ajout d'une carte réseau à chaud n'est **pas** une troisième option ici : la doc Firecracker ne le permet qu'en transport PCI avec `--enable-pci` et `pcie_hotplug_ports` ([device-hotplug.md:24-29](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/device-hotplug.md#L24-L29), fonction « Developer Preview »), alors que les arguments de boot de fire2 contiennent `pci=off` ([profile_vm_test.go:120](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/profile_vm_test.go#L120)) [déduction]. Dresse pour chacune la liste de ce qu'il faut **nettoyer** si le worker plante au milieu (le dépôt a déjà `Reap` et la réconciliation de 30 s). Choisis et justifie en 5 lignes.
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
| Hors tâche | Écrire du code fire2, le disque (snapshot du volume : S3), le réseau |
| À lire avant | [snapshot-support.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md) en entier (surtout 217-226, 396-402, 510-514, 630-638, 756-768) ; [ARCHITECTURE.md:47](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47) |
| Notions | suspension (Paused), fichier mémoire, fichier d'état, snapshot complet/différentiel, `RLIMIT_FSIZE`, reset de vsock |

**Prédis** (`notes/s1-prediction.md`) :
1. Taille du fichier mémoire pour un VM de 256 Mio ? Du fichier d'état (ordre de grandeur) ?
2. Temps entre « Paused » et fichiers écrits ; entre « load » et « premier exec qui répond » ?
3. L'agent de fire2 écoute sur vsock ([main.go:23](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L23)). Après restauration, un exec **sur une connexion déjà ouverte** réussit-il ? Un exec sur une **nouvelle** connexion ? (La doc répond à la première moitié : le périphérique vsock est réinitialisé et le pilote ferme les connexions existantes, les sockets en écoute restent actifs : [snapshot-support.md:756-768](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756-L768). Prédis donc plutôt ce que le côté hôte doit refaire, puis vérifie.)
4. Si le snapshot est restauré 60 s plus tard, l'horloge du guest (`date`) a-t-elle pris 60 s de retard ? Et `/proc/uptime` ? (Je ne connais pas la réponse : mesure.)
5. Avec `RLIMIT_FSIZE` à 64 Mio et un guest de 256 Mio, que se passe-t-il à la création du snapshot ? (ARCHITECTURE.md:47 l'annonce : reproduis-le.)

**Consigne** : lance à la main un Firecracker sans jailer dans un dossier jetable avec la forme de config de [client.go:245-256](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L245-L256) ; fais tourner dans le guest quelque chose qui prouve la continuité (compteur, `sleep` long) ; produis un snapshot, tue le processus, restaure dans un nouveau, constate. Extension : reproduis la limite de fichier et note le symptôme exact.

**Échelle d'indices** :
- N1 : « La doc dit quel état précède la création. Qu'est-ce qui, sinon, continuerait de muter la mémoire ? »
- N2 : « Quelles ressources du processus d'origine le nouveau processus doit-il retrouver pour restaurer ? Lis la phrase des lignes 510-514. »
- N3 : « Fais la liste de tout ce qui constitue l'état d'un VM (processeur, mémoire, périphériques, disque, hôte). Pour chaque ligne : dans le snapshot ou hors snapshot ? » Pas d'ordre d'appels.

**Preuve** (vérifiable par un script `tools/check-proof S1`) :
- S1-a : `notes/s1-prediction.md` figé (empreinte, 3.8) avant que `notes/s1-mesure.md` existe.
- S1-b : `s1-mesure.md` contient un tableau de mesures avec les sorties brutes (taille des deux fichiers, durées).
- S1-c : une transcription montre le compteur du guest avant le kill et **après** la restauration, sans repartir de zéro.
- S1-d : la section « écarts » nomme au moins une prédiction fausse et son explication.
- Vigilance : restaure en changeant un chemin de disque sans le rendre accessible ; note le message d'erreur exact.

**Contrôle** :
1. Pourquoi suspendre avant de créer ? (Attendu : un état cohérent, vCPU et périphériques arrêtés, la mémoire ne change plus.)
2. Le snapshot contient-il le disque ? Si non, que se passe-t-il si le disque a changé entre création et restauration, et que cela implique-t-il pour le volume dm-thin de fire2 ([pool.go:156-159](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L156-L159) crée déjà des instantanés de volume) ? (Attendu : non ; la cohérence mémoire/disque est un problème à part, traité en S3.)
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

**Avant de commencer : choisir la machine, puis la version de Firecracker.** La machine : sur un processeur sans XSAVE (celui de la machine KVM de l'auteur), le snapshot se prend mais la reprise échoue, à cause de `KVM_SET_XCRS` ; `grep -c -w xsave /proc/cpuinfo` doit rendre un nombre non nul avant la première reprise ([31](31-firecracker-snapshots.md) §14.4, exigences en [32](32-firecracker-securite-prod.md) §8.1). La version : ce n'est pas l'objet d'apprentissage : y perdre une soirée en chasse de bug n'enseigne rien sur la pause (la difficulté n'est utile que si elle apprend, section 1.1, Bjork). Le dépôt épingle la 1.16.1 ([defaults/main.yml:38](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38)). Dans cette version, la reprise (`resume_vm`) réveille tous les périphériques virtio ([lib.rs:462-468 @1.16.1](https://github.com/firecracker-microvm/firecracker/blob/2038188f145fb81b8d098147a10e9d9f392fd22f/src/vmm/src/lib.rs#L462-L468)), et le réveil du vsock arme une porte « attendre l'acquittement d'un `TRANSPORT_RESET` » même si aucune réinitialisation n'a été envoyée ([vsock/device.rs:405-408 @1.16.1](https://github.com/firecracker-microvm/firecracker/blob/2038188f145fb81b8d098147a10e9d9f392fd22f/src/vmm/src/devices/virtio/vsock/device.rs#L405-L408)). Le guest n'acquittant rien, la porte reste fermée : après une pause suivie d'une reprise **sans snapshot**, toute *nouvelle* connexion vsock lancée par l'hôte reste bloquée, la poignée de main n'ayant jamais son `OK` ; celles lancées par le guest marchent ([PR #6100](https://github.com/firecracker-microvm/firecracker/pull/6100), fusionnée le 14/08/2026). Le correctif est dans la 1.16.2 (10/09/2026) et la 1.17.0 ([CHANGELOG 1.16.2, lignes 31-38](https://github.com/firecracker-microvm/firecracker/blob/eb319ce5cea55ce862de5d35bd09a58518160b5a/CHANGELOG.md#L31-L38)). **La 1.16.2 change aussi le format des snapshots** : ceux de la 1.16.0 ou 1.16.1 ne s'y chargent pas, et inversement ([CHANGELOG 1.16.2, lignes 20-23](https://github.com/firecracker-microvm/firecracker/blob/eb319ce5cea55ce862de5d35bd09a58518160b5a/CHANGELOG.md#L20-L23)). Or l'`Exec` de fire2 ouvre une telle connexion à chaque appel et attend l'`OK` sans autre borne que son contexte, 4 minutes au plus ([client.go:313-318](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L313-L318), [:82](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L82)). Donc S2-b devrait échouer sur la 1.16.1 **[déduction : lu dans le code des tags et de l'issue, non reproduit, pas de `/dev/kvm` ici]**. La suite de Firecracker couvre ce cas par [`test_vsock_bare_pause_resume`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_vsock.py#L245-L281). Décision à prendre avant S2, et avant d'enregistrer le moindre snapshot : passer à la version cible, 1.19.0 (repli 1.18.0 ; critère et règle de montée : D7 de [83](83-architecture-cible.md)) en changeant `firecracker_version` et la somme de contrôle ; la 1.16.2 règle le défaut mais sa ligne est hors support. Cela fixe aussi le format des snapshots à venir. Contrôle sur ta machine avant de coder : reproduire le blocage sur le pin actuel (pause, reprise, un `exec`), puis le voir disparaître avec le nouveau binaire.

**Prédis** :
1. Quand un sandbox est suspendu, combien de temps avant que `State` le rapporte PAUSED ? (Le sondage est de 2 s : [service.go:12](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/service.go#L12).)
2. Que retourne `Exec` pendant la pause : quelle erreur, de quel code ?
3. Suspendre un VM déjà suspendu : erreur ou sans effet ? (Décide, puis vérifie dans la doc.)
4. Un VM suspendu pendant plus de 30 s est-il marqué perdu par l'orchestrateur ? (Indice de lecture : la table de l'orchestrateur.)
5. Après la reprise, un **nouvel** `Exec` (nouvelle connexion vsock) répond-il ? Sur la 1.16.1 ? Sur la version que tu as choisie ? (Voir le bloc ci-dessus : prédis avant de lancer.)
6. Pendant 30 s de pause, de combien `date` et `/proc/uptime` avancent-ils dans le guest après la reprise ? (Je ne connais pas la réponse : mesure.)

**Consigne** : fais exister la suspension et la reprise de bout en bout, du `Manager` jusqu'à Firecracker, de façon que les tests existants avec le faux VM restent verts et qu'un test d'intégration prouve le comportement sur un vrai VM.

**Échelle d'indices** :
- N1 : « Qui parle aujourd'hui à l'API de Firecracker, et pour faire quoi ? » (cherche les appelants du client HTTP de `runtime.Client`).
- N2 : « Lis ce que signifie Paused dans la doc (vCPU, périphériques, minuteurs). Qu'est-ce que ça implique pour la surveillance de vie et pour l'exécution d'une commande ? »
- N3 : « Dessine les transitions permises entre STARTING, RUNNING, PAUSED, UNKNOWN, DEAD. Que doit faire l'acteur si une commande arrive pendant qu'une autre est en cours ? Pourquoi `Exec` passe-t-il hors de l'acteur et pas `Remove` ? »

**Preuve** :
- S2-a : après la suspension, `State` renvoie PAUSED, test avec le faux VM **et** test d'intégration.
- S2-b : `Exec` pendant la pause renvoie `ErrSandboxNotRunning` ; après reprise il réussit.
- S2-c : un processus lancé avant la pause existe encore après la reprise (même PID, compteur sans remise à zéro). L'écart de `/proc/uptime` et de `date` pendant la pause est **mesuré, collé tel quel et expliqué** (prédiction 6) ; il n'est pas imposé.
- S2-d : suspendre un suspendu, reprendre un VM qui tourne : comportement défini, testé, documenté dans le commentaire de la méthode.
- S2-e : `Remove` d'un sandbox suspendu : rien ne reste (critère « rien ne reste »).
- S2-f : après la reprise, un **nouvel** `Exec` répond en moins de 5 s (prédiction 5). Sur la 1.16.1, ce critère devrait échouer (bloc de version ci-dessus) ; le test doit le dire, pas être assoupli.
- Vigilance : retire l'appel de reprise ; S2-b doit échouer à la reprise.

**Contrôle** :
1. Pourquoi la suspension passe-t-elle par l'acteur alors que `Exec` s'exécute dans la goroutine de l'appelant ? (Attendu : elle modifie l'état du VM et doit être sérialisée avec stop et remove ; `Exec` ne le modifie pas.)
2. Que se passe-t-il si le worker plante pendant la pause et redémarre ? (Attendu : se raccrocher au VM via le shim ; l'état n'est lu qu'au sondage, il faut le vérifier.)
3. Qu'est-ce qu'un VM suspendu consomme encore sur l'hôte ? (Attendu : sa mémoire, son volume, son UID et son cgroup ; aucun CPU.)
**Fiche** : « machine à états d'un sandbox et acteur ». **Rappel** : échauffement de la tâche de création du snapshot.

### Modèle 4. S3 : le disque et la mémoire forment une paire

S1 laisse le disque hors tâche, S2 ne fait que suspendre. S3 est la tâche qui décide si un snapshot de fire2 est **cohérent de bout en bout** : mémoire, état de la VMM et volume dm-thin pris au même instant. Elle réutilise le travail de S1 (le banc à la main : même dossier jetable, même config ; le script de S1 devient `tools/snapshot-lab.sh`, écrit par l'auteur) et celui de S2 (la pause). On ne réapprend pas l'outillage.

| Champ | Contenu |
|---|---|
| ID, durée | S3a : 2 h, à la main. S3b : 2 h, dans le worker |
| Niveau d'aide IA | **Tuteur strict**. Claude peut écrire le script qui lit les compteurs et colle les mesures ; rien du déroulé de la copie |
| But observable | Un VM dont le volume est copié au bon instant revient, restauré sur la copie, avec un système de fichiers sain et ses données. Une copie prise à un autre instant donne un symptôme noté tel quel |
| Hors tâche | Réseau, horloge, clones (S4), stockage hors du worker, restauration dans le worker (S4a) |
| À lire avant | [thin-provisioning (doc du noyau)](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html), sections « Internal snapshots » et sur les commits de métadonnées ; [31-firecracker-snapshots.md](31-firecracker-snapshots.md) section 9 ; fire2 : [pool.go:111-170](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L111-L170), [dm.go:50-57](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/dm.go#L50-L57), [jail.go:113-126](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L113-L126), [client.go:193](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L193) |
| Notions | cache de pages de l'hôte pour un périphérique bloc, vidange (flush, FUA), copy-on-write d'un instantané thin, cohérence après plantage contre cohérence de l'application, cache `Unsafe` de Firecracker |

**Faits de départ** (tous relus ; ils décrivent le terrain, pas la méthode) :

1. La mémoire du snapshot contient le **cache de pages du guest**. Si le disque restauré ne correspond pas à la mémoire, le guest voit un disque incohérent avec ce qu'il croit y avoir écrit. Un rapporteur qui avait pris la copie du disque à part a vu `EXT4-fs error ... checksumming directory block` sur un guest restauré ([firecracker#4036](https://github.com/firecracker-microvm/firecracker/issues/4036), 2023). La cause exacte n'est pas établie dans l'issue **[incertain]** ; le même rapporteur a constaté ensuite, dans [firecracker#4014](https://github.com/firecracker-microvm/firecracker/issues/4014) (20 et 22/08/2023), qu'un fichier formaté ou un volume thin donné directement à Firecracker marchait sans erreur.
2. Avec le cache `Unsafe` (défaut), Firecracker n'annonce pas la capacité de vidange au guest : la fonction `VIRTIO_BLK_F_FLUSH` n'est proposée qu'en `Writeback` ([device.rs:302-304 @1.16.1](https://github.com/firecracker-microvm/firecracker/blob/2038188f145fb81b8d098147a10e9d9f392fd22f/src/vmm/src/devices/virtio/block/virtio/device.rs#L302-L304)). Un `sync` du guest ne demande donc rien à l'hôte [code]. Les écritures peuvent alors rester dans le cache de pages de l'hôte pour ce périphérique bloc ; c'est une **[déduction]** (je n'ai pas vu d'`O_DIRECT` dans le code des périphériques bloc). Une copie faite sous ce cache, au niveau de la piscine dm, ne les voit pas.
3. À la création d'un snapshot, la VMM vide ses E/S en vol et fait un `fsync` du fichier de disque : `prepare_save` appelle `drain_and_flush` ([device.rs:572-581 @1.16.1](https://github.com/firecracker-microvm/firecracker/blob/2038188f145fb81b8d098147a10e9d9f392fd22f/src/vmm/src/devices/virtio/block/virtio/device.rs#L572-L581)), qui se termine par `sync_all` ([async_io.rs:226-235](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/block/virtio/io/async_io.rs#L226-L235), [sync_io.rs:208-213](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/block/virtio/io/sync_io.rs#L208-L213), lus sur `4c43556`). E2B le dit dans son code : son Firecracker modifié fait « drain et flush du disque » dans `CreateSnapshot`, appelé même pour un snapshot du seul système de fichiers ([sandbox.go:3673-3676](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go#L3673-L3676)).
4. Le noyau dit qu'avant d'instantaner un volume thin **actif** il faut le suspendre « pour éviter la corruption », et que ce n'est **pas vérifié** par le noyau (docs.kernel.org, page ci-dessus, lue le 23/12/2026). fire2 n'instantane aujourd'hui que le volume de base, qui n'est donné à aucune VM ([pool.go:156-170](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L156-L170)). Son code device-mapper n'a **pas** de suspension : la seule commande de ce type est écrite « sans le drapeau de suspension, c'est-à-dire une reprise » ([dm.go:56](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/dm.go#L56)). Le drapeau existe (`DM_SUSPEND_FLAG`, `1 << 1` dans `linux/dm-ioctl.h`).
5. Le chemin de disque que le snapshot mémorise est vu **depuis le jail** : toujours `/rootfs` ([client.go:193](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L193)), un nœud de périphérique que le worker crée avec le numéro majeur:mineur du volume ([jail.go:113-126](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L113-L126)). Au chargement, Firecracker rouvre ce chemin et relit la capacité du fichier ([31, section 9](31-firecracker-snapshots.md)). Un nouveau jail peut donc présenter `/rootfs` pointant sur un **autre** volume au contenu identique, sans le `drive_overrides` de la 1.19 **[déduction]**. La taille doit rester la même.
6. Les blocs de la piscine font 64 Kio ([defaults/main.yml:115-119](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L115-L119)) : une écriture du guest qui couvre une partie d'un bloc partagé recopie le bloc entier.
7. À chaque démarrage de la machine, `fire2-thinpool-up` supprime **tous** les volumes d'identifiant ≥ `FIRST_SANDBOX_ID` (1000) : « aucune VM ne survit à un redémarrage » ([fire2-thinpool-up:50-55](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L50-L55), [thinpool.conf.j2:13-14](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/thinpool.conf.j2#L13-L14)). Un volume de snapshot dans cette plage disparaît au prochain reboot. C'est une décision de S5 (où vit un snapshot), pas de S3, mais elle borne S3-g.

**Prédis** (`notes/s3-prediction.md`) :
1. La copie du volume est prise **avant la pause**, pendant qu'une boucle du guest écrit sans arrêt. Après restauration sur la copie, que montre `dmesg` du guest ? Pourquoi ?
2. Même question avec la copie prise **après la pause mais avant `CreateSnapshot`**.
3. Combien d'écritures terminées (compteur `/sys/block/dm-N/stat`) sur le volume entre « pause » et « fin de `CreateSnapshot` » ? Zéro ou non, si le guest vient d'écrire 10 Mio sans `sync` ?
4. Combien de blocs de la piscine l'instantané du volume alloue-t-il juste après sa création ? Et après que le guest a réécrit 1 octet ? (Pose le calcul avec les blocs de 64 Kio, puis lis `dmsetup status` du pool.)
5. Durée de l'instantané du volume, comparée à celle de `CreateSnapshot` pour 256 Mio de mémoire.

**Consigne S3a** : avec le banc de S1, un guest qui écrit en boucle un fichier de contenu aléatoire (hash noté), prends la copie du volume à trois instants (avant la pause, après la pause, après `CreateSnapshot`) ; pour chacun, restaure sur la copie et note l'état du guest. **S3b** : fais exister dans le worker la création d'un snapshot cohérent (fichiers de mémoire et d'état, plus la copie du volume), sans encore la restaurer dans le worker (le banc à la main restaure, S4a le fera dans le worker).

**Échelle d'indices** :
- N1 : « Pendant que Firecracker écrit les fichiers du snapshot, écrit-il aussi sur le disque du guest ? Comment le savoir sans lire son code : quel compteur de l'hôte le dirait ? »
- N2 : « Liste les étages entre un `write()` du guest et un bloc de la piscine (cache du guest, file virtio, cache de l'hôte, périphérique dm, piscine). Pour chacun : qu'est-ce qui le vide, et qui le déclenche ? »
- N3 : « Place sur une ligne de temps la pause, la vidange faite par Firecracker, la copie du volume, la reprise. Pour chaque ordre possible, dis quelles écritures du guest peuvent manquer à la copie. Lis la phrase du noyau sur l'instantané d'un volume actif : que garantit-elle, et que ne garantit-elle pas, sur l'étage « périphérique dm » ? » Pas d'ordre d'appels ici.

**À lire après ta première version qui passe (cartes de pièges).** Ce sont des observations d'autres personnes, pas une méthode : (a) le rapporteur de firecracker#4036 a suspendu le volume avec `dmsetup suspend` **pendant** `CreateSnapshot` et a vu le processus Firecracker bloqué en état `D` ([commentaire du 17/08/2023](https://github.com/firecracker-microvm/firecracker/issues/4036)) ; qu'est-ce que ça t'apprend sur ce que `CreateSnapshot` fait du disque ? (b) E2B, dont le disque est autre (NBD et cache en écriture, pas dm-thin), appelle `Pause` puis `CreateSnapshot` et exporte le disque **ensuite** ([sandbox.go:3300-3312](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go#L3300-L3312), comparer avec ta propre version seulement après l'avoir finie, règle de la section 5.1) ; (c) pour un snapshot du **seul** système de fichiers, E2B gèle le système de fichiers dans le guest (`FIFREEZE`) parce que « Firecracker ne vide jamais le cache de pages du guest » et qu'aucun snapshot mémoire ne le conservera ([sandbox.go:3494-3498](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go#L3494-L3498)).

**Preuve** (tests d'intégration, étiquette de build `integration`) :
- S3-a : restauré sur la copie prise au bon instant, le guest n'a aucune ligne `EXT4-fs error` dans `dmesg`, et le fichier d'épreuve (contenu tiré au hasard à chaque exécution, écrit **sans** `sync`) se relit avec le même `sha256`.
- S3-b : pour les deux mauvais instants, le symptôme est noté tel quel (journal du guest ou empreinte différente). Le critère est qu'il soit **documenté**, pas qu'il échoue : si rien ne se voit, c'est un résultat à écrire, avec la charge du guest qui l'explique.
- S3-c : l'instantané du volume ne copie pas de données : le nombre de blocs alloués juste après est mesuré et comparé à la prédiction 4.
- S3-d (anti-triche, section 6) : une valeur aléatoire écrite dans le guest **après** la création du snapshot est présente dans le VM d'origine et absente du clone restauré.
- S3-e : deux restaurations du même volume sauvegardé donnent deux volumes indépendants (une écriture dans l'un n'apparaît pas dans l'autre). Le volume sauvegardé n'est jamais monté en écriture par une VM.
- S3-f : `RemoveVolume` du sandbox d'origine ne détruit pas la copie ; la copie a son propre nettoyage (« rien ne reste » une fois le snapshot supprimé).
- S3-g : la copie survit à un redémarrage du worker (le service, pas la machine). Après un redémarrage de la machine, le comportement actuel de `fire2-thinpool-up` (fait 7) est constaté et noté ; le choix est reporté à S5.
- Vigilance : déplace la copie du volume **avant** la pause. Avec le guest qui écrit en boucle, S3-a doit échouer ou montrer le symptôme. (Si le guest n'écrit pas pendant la copie, la mauvaise variante passe par hasard : la boucle fait partie du critère.)

**Contrôle** :
1. Pourquoi un `sync` dans le guest avant la pause ne suffit-il pas, avec le cache `Unsafe` ? (Attendu : le guest n'envoie pas de vidange à l'hôte ; ses écritures peuvent rester dans le cache de pages de l'hôte ; seul le `fsync` de Firecracker à la création les pousse jusqu'au périphérique dm.)
2. Que se passe-t-il pour le cache de pages du guest si le disque restauré est en avance sur la mémoire ? Et s'il est en retard ? (Attendu : le guest se croit à un état que le disque n'a pas ; erreurs de système de fichiers ou données silencieusement fausses.)
3. Qui possède la copie du volume, et quand est-elle détruite ? (Attendu : une ligne en base et une règle de suppression ; c'est S5.)
**Fiche** : « les étages entre un `write()` du guest et un bloc de la piscine ». **Rappel** : échauffement de S4a.

### Modèle 5. S4 : ressusciter (charger, puis réveiller)

S4 a trois tâches : **S4a** charge un snapshot dans un sandbox neuf du worker, **S4b** réveille le guest (vsock, horloge, entropie), **S4c** fait cohabiter deux clones du même snapshot. S4b est remplie en entier ci-dessous parce que c'est celle que le texte n'avait fait qu'effleurer ; S4a et S4c ont leurs faits et critères.

**S4a : charger (2 h).** Faits de départ :
- Le shim lance toujours Firecracker avec `--config-file` ([server.go:200](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L200), [jail.go:72](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72) pour la voie avec jailer) et `Spawn` « démarre la VM tout de suite, sans appel d'API » ([client.go:155-158](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L155-L158)). Or `LoadSnapshot` « ne peut être appelé qu'avant que la microVM ait démarré » ([rpc_interface.rs:97-100](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/rpc_interface.rs#L97-L100)) et refuse après toute configuration de démarrage : `LoadSnapshotNotAllowed` ([rpc_interface.rs:349-351](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/rpc_interface.rs#L349-L351), [743-751](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/rpc_interface.rs#L743-L751)). Un sandbox restauré demande donc un **second mode de lancement**, sans fichier de config, puis des appels d'API.
- La VM chargée reste en `Paused` tant qu'on ne reprend pas ([rpc_interface.rs:97-100](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/rpc_interface.rs#L97-L100)) : la boucle d'attente du `Create` actuel, qui guette `Running` pendant 30 s au plus ([vm.go:78-82](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L78-L82)), ne convient pas telle quelle.
- Le réseau : Firecracker rouvre le tap par le **nom** enregistré ([31, section 8](31-firecracker-snapshots.md)). Le tap du nouveau sandbox doit exister, de même nom et dans le bon netns, **avant** `LoadSnapshot`. Le schéma choisi en R2 est donc une contrainte de S4a.
- Même binaire de Firecracker à la création et au chargement : un changement de version majeure du format est refusé ([31, section 4](31-firecracker-snapshots.md)). Le 1.16.2 change le format ([CHANGELOG 1.16.2](https://github.com/firecracker-microvm/firecracker/blob/eb319ce5cea55ce862de5d35bd09a58518160b5a/CHANGELOG.md#L20-L23)).
- Preuve : S4a-a, un sandbox restauré répond à `Exec` et rend le compteur de S1 sans repartir de zéro. S4a-b, `State` passe par PAUSED puis RUNNING. S4a-c, une restauration qui échoue (volume absent) laisse « rien ne reste ». S4a-d, deux restaurations en même temps ne se gênent pas sur le chemin du socket vsock ni sur le nom du tap.

**S4b : réveiller (2 h).**

| Champ | Contenu |
|---|---|
| ID, durée | S4b, 2 h |
| Niveau d'aide IA | **Tuteur strict**. Claude peut écrire les programmes de test du guest (tirage aléatoire, lecture d'horloge) |
| But observable | Après la reprise d'un snapshot, un `Exec` neuf aboutit vite ; l'heure du guest est juste ; deux clones issus du même snapshot ne tirent pas les mêmes octets ; chaque clone garde sa propre identité réseau |
| Hors tâche | Stockage et transfert du snapshot, API publique, orchestrateur |
| À lire avant | [snapshot-support.md:543-564](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L543-L564) (horloge), [:756-767](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756-L767) (vsock), [:630-700](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L630-L700) (unicité), [random-for-clones.md:104-155](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L104-L155), [FAQ.md:151-173](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/FAQ.md#L151-L173) ; fire2 : [client.go:304-330](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L304-L330) et [:356-360](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L356-L360), [agent main.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L13-L25) |
| Notions | réinitialisation du transport vsock, horloge murale et horloge monotone, VMGenID, réamorçage du générateur aléatoire du noyau, PRNG en espace utilisateur |

**Faits de départ** :
1. **vsock.** À la création du snapshot, Firecracker envoie `TRANSPORT_RESET` au guest ; à la reprise le pilote guest ferme les connexions existantes, et les sockets **en écoute** du guest restent actifs ([snapshot-support.md:756-767](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756-L767)). L'agent de fire2 est un serveur en écoute ([main.go:23](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L23)) et l'hôte ouvre une connexion **neuve à chaque** `Exec`, fermée à la fin ([client.go:356-360](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L356-L360)). Il n'y a donc pas de connexion persistante à rétablir ; seul un `Exec` en vol au moment de la pause meurt **[déduction]**. Face à une VM figée, la poignée de main `CONNECT 1024` attend l'`OK` du guest jusqu'à l'échéance du contexte ([client.go:313-318](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L313-L318)), au plus 4 minutes ([client.go:82](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L82)).
2. **Horloge.** L'heure murale du guest repart de l'instant du snapshot ; il faut la corriger côté guest (NTP, ou PTP via `/dev/ptp0` avec `CONFIG_PTP_1588_CLOCK_KVM`) ([snapshot-support.md:547-551](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L547-L551), [FAQ.md:151-173](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/FAQ.md#L151-L173)). L'option `clock_realtime: true` n'existe qu'en x86, avec un hôte à l'horloge `tsc` et un noyau hôte 5.16 ou plus, et fait sauter l'horloge du guest ([snapshot-support.md:552-559](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L552-L559)). Le code de l'agent de fire2 ne touche à aucune horloge (aucune occurrence dans `cmd/agent` ni dans l'agent ; `init_linux.go` n'utilise `time` que pour des délais) **[code, lu par recherche textuelle]**.
3. **Entropie.** Firecracker écrit un nouvel identifiant VMGenID de 16 octets et envoie une interruption à chaque reprise ; Linux ≥ 5.18 (ACPI) réamorce alors son générateur, « avec une fenêtre de course entre la reprise des vCPU et le réamorçage » ([random-for-clones.md:127-130](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L127-L130)), et Firecracker l'active toujours, sans effet si le noyau n'a pas le pilote ([:141-143](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L141-L143)). Les générateurs en espace utilisateur ne sont pas réamorcés : « pas de solution générale » ([:8-12](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L8-L12)). `boot_id` est identique pour tous les clones ([:150-155](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L150-L155)). Le noyau invité de fire2 n'est pas versionné dans le dépôt (l'URL est vide par défaut : [defaults/main.yml:47](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L47)) : **sa version est à vérifier** avant de croire à VMGenID **[incertain]**.
4. **Un fait mesurable.** La suite de tests de Firecracker vérifie VMGenID en comptant, dans `dmesg`, la ligne `random: crng reseeded due to virtual machine fork`, une par reprise ([test_snapshot_basic.py:49-58](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_snapshot_basic.py#L49-L58)). Le texte exact dépend du noyau invité **[incertain]**.
5. **Identité réseau.** L'adresse IP vit dans la mémoire du guest : deux clones ont la même. D'où un netns par clone, un tap de même nom, et de la NAT ([network-for-clones.md:11-22](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L11-L22)) ; c'est ce que teste R2-e.
6. **Un snapshot, une seule reprise** est la règle « sûre » de Firecracker ; plusieurs reprises du même état sont jugées non sûres tant qu'on ne garantit pas l'unicité de ce qui doit l'être ([snapshot-support.md:630-684](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L630-L684)).

**Prédis** (`notes/s4b-prediction.md`) :
1. Un `Exec` est en cours quand on suspend. Qu'obtient l'appelant, et au bout de combien de temps ?
2. Après restauration, `date +%s` du guest est-il en retard sur celui de l'hôte ? De combien, si le snapshot a 60 s ? (Même question qu'en S1, maintenant avec ton réveil.)
3. Combien de fois `dmesg` affiche-t-il la ligne `crng reseeded due to virtual machine fork` après une restauration ? Après deux restaurations du même snapshot, sur chaque clone ?
4. `cat /proc/sys/kernel/random/boot_id` : identique sur deux clones ?
5. Un script Python lancé **avant** le snapshot, qui a importé `random` et tire un nombre après la reprise : même valeur dans les deux clones ?
6. Deux clones ont la même adresse IP de guest : comment chacun reste-t-il joignable depuis l'hôte, sans collision ?

**Consigne** : à partir d'un snapshot de S3b, restaure deux sandboxes, et fais en sorte que, avant d'annoncer RUNNING, le guest ait l'heure juste. Le déclencheur du réveil (l'orchestrateur, le worker, l'agent) est ton choix : justifie-le en 5 lignes.

**Échelle d'indices** :
- N1 : « Qu'est-ce qui, **dans le guest**, sait qu'un snapshot vient d'être restauré ? Liste les signaux (interruption VMGenID, réinitialisation vsock, saut d'horloge) et ce qui s'en sert. »
- N2 : « Lis la section horloge : qui doit remettre l'heure, et à quel moment par rapport au premier `Exec` accepté ? »
- N3 : « Dessine la chronologie après la reprise : ce que le worker peut faire avant d'annoncer RUNNING, ce qui ne dépend que du guest. Que voit l'orchestrateur si le réveil échoue ? » (Pas de séquence d'appels.)

**À lire après ta version** : E2B fait le réveil depuis l'hôte, avec un appel `/init` qui porte l'heure de l'hôte ; l'heure du guest n'est corrigée que si l'écart dépasse 50 ms en retard ou 5 s en avance ([init.go:41-42](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go#L41-L42), [:1107-1112](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go#L1107-L1112)). C'est un choix de E2B, avec ses raisons (réveil de sandboxes qui restent des jours en pause), pas un modèle à copier tel quel.

**Preuve** :
- S4b-a : après restauration, un `Exec` neuf rend le code 0 en moins de 10 s, **avec une échéance de 10 s dans le test** : un blocage de type « poignée de main sans réponse » fait échouer le critère au lieu de durer 4 minutes.
- S4b-b : `|date_guest − date_hôte| ≤ 2 s` juste après le réveil, lu par `exec` (`date +%s%N` des deux côtés).
- S4b-c : deux clones du même snapshot : les 16 octets de `getrandom` tirés par un processus lancé **avant** le snapshot, une seconde après la reprise, diffèrent. Si le noyau invité n'a pas VMGenID, ce critère le révèle (c'est utile : il teste le noyau).
- S4b-d (preuve d'une limite) : le nombre tiré par le `random` de Python importé avant le snapshot est **identique** dans les deux clones. Le test affirme l'égalité ; la règle qui en découle est écrite dans la fiche (« rien de ce qui doit être unique ne se tire avant le snapshot »).
- S4b-e : deux clones, même IP de guest, chacun joignable depuis son netns, 3 réponses sur 3 ; rien de nouveau dans le netns racine (réutilise R2-a à R2-e).
- S4b-f : un `Exec` en vol pendant la pause revient avec une erreur propre en moins de 5 s, ou le comportement choisi est testé et documenté. Pas de blocage.
- Vigilance : supprime l'étape qui remet l'heure ; S4b-b doit échouer.

**Contrôle** :
1. Pourquoi un nouvel identifiant VMGenID à chaque reprise ne suffit-il pas à rendre sûr un générateur de Python lancé avant le snapshot ? (Attendu : le noyau réamorce son propre générateur, pas les états en mémoire des processus ; fenêtre de course.)
2. Pourquoi l'horloge du guest ne se corrige-t-elle pas toute seule, et que veut dire « le temps de pause n'est pas rattrapé » ? (Attendu : repart de l'instant du snapshot ; l'écart est ce qu'il faut mesurer.)
3. Cite une valeur observée dans ton propre run pour chacune de tes réponses.
**Fiche** : « ce qui est unique par VM, et ce que la restauration duplique ». **Rappel** : échauffement de S4c.

**S4c : deux clones en même temps (2 h).** Faits : Firecracker déconseille plusieurs reprises du même snapshot sans traiter l'unicité (fait 6) ; en mode « fichier », la mémoire est un `mmap` privé du fichier ([31, section 6](31-firecracker-snapshots.md)), donc les pages non modifiées de deux clones peuvent se partager via le cache de pages de l'hôte **[déduction]** ; le fichier mémoire doit rester **immuable** pendant que les clones vivent. Preuve : S4c-a deux clones tournent ensemble et écrivent chacun une valeur différente (S3-d étendu) ; S4c-b supprimer le snapshot pendant que des clones tournent est refusé ou différé, au choix, testé ; S4c-c la mémoire résidente de deux clones est mesurée et comparée à 2 × 256 Mio (prédis avant) ; S4c-d `Remove` d'un clone ne touche pas l'autre. Piège à découvrir : la différence entre ce que Firecracker garantit (fichier immuable) et ce que fire2 doit garantir (aucune suppression).

### 4.6 Difficulté réelle pour un débutant en noyau Linux : prérequis et lecture imposée

Je ne connais pas le niveau de départ de l'auteur, et le dépôt ne le dit pas. Il contient du code bas niveau (appels device-mapper en Go pur, 292 lignes dans [dm.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/dm.go) ; namespaces et jailer dans le shim). Mais il contient aussi 15 fichiers `CLAUDE.md` répartis dans le dépôt (par exemple [thin/CLAUDE.md](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/CLAUDE.md)) et une branche fusionnée au nom généré par Claude Code ([PR #7, `8a81b26`](https://github.com/Nallanos/fire2/commit/8a81b2605f826038d370a342778adc5e19801b83)) : une partie du code a été écrite avec un assistant. **Ce que le code montre ne dit donc pas ce que l'auteur sait refaire seul.** D'où un test de placement plutôt qu'une hypothèse.

**Ce que les tâches exigent, et ce qui existe déjà** (mots comptés avec `wc -w` sur les fichiers lus ; la durée de lecture à 150-200 mots par minute est une **hypothèse**) :

| Notion | Tâches | Déjà dans fire2 | Lecture imposée | Remarque |
|---|---|---|---|---|
| Go, concurrence, contextes | toutes | oui (environ 24 000 lignes) | | |
| Appels système par `x/sys/unix` (ioctl, mknod, setns) | R2, S3 | oui ([dm.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/dm.go), [jail.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go)) | | `go.mod` n'a ni bibliothèque netlink ni netns, seulement `x/sys` ([go.mod:5-19](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/go.mod#L5-L19)) : R2 demande de choisir entre ajouter une dépendance et écrire les appels bruts, comme pour dm-thin |
| netns, TAP, NAT | R2, S4c | le netns existe (`CLONE_NEWNET`), pas de TAP ni de NAT | network-setup.md (2 504 mots), network-for-clones.md (1 513) | |
| dm-thin | S3 | création et suppression de volumes ; jamais d'instantané d'un volume actif, ni de suspension | doc du noyau thin-provisioning | la notion nouvelle est le cache de pages de l'hôte |
| API de snapshot de Firecracker | S1 à S4 | un client HTTP pour `GET /` ([state.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go)) | snapshot-support.md (5 341 mots) | |
| vsock | S4b | l'agent écoute, l'hôte se connecte | vsock.md (1 224 mots) | |
| Horloge, entropie | S4b | rien | random-for-clones.md (2 029 mots), FAQ | notions de lecture, peu de code |
| userfaultfd | hors périmètre | non | handling-page-faults (1 356 mots) | reporté : on commence par le mode « fichier » ([31, section 6](31-firecracker-snapshots.md)) |

Lecture obligatoire de S1 à S4 : environ 10 100 mots, soit **50 à 70 minutes de lecture pure** **[hypothèse sur le rythme]**, avant la moindre expérience. Ce n'est pas le temps d'apprentissage : il se mesure par tâche (3.9, point 7). Je n'ai trouvé aucune étude qui chiffre l'apprentissage de ces notions ; je ne propose donc pas d'heures d'apprentissage séparées des tâches. **[déduction]** : les trois tâches où la difficulté noyau se concentre sont S1, S3a et S4b (cache de pages, vidange, horloge, entropie), environ 6 h nominales sur 25 ; S5 est du backend ordinaire (Postgres, River) et R2 est du réseau Linux classique.

**S0, test de placement (30 min, avant R2 et S1).** Huit questions écrites, sans aide, sur des faits du dépôt, notées 0, 1 ou 2 avec la réponse attendue :
1. Que contient `/rootfs` dans le jail et qui l'ouvre ? ([jail.go:113-126](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L113-L126))
2. Pourquoi le shim lance-t-il le jailer avec un nouveau netns ? ([server.go:193-198](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L193-L198))
3. Qu'est-ce qu'un instantané dm-thin, et en quoi diffère-t-il d'une copie de fichier ?
4. Où se trouvent les octets qu'un programme du guest vient d'écrire, une seconde plus tard ? (liste des étages)
5. Qu'est-ce qu'un périphérique TAP, et qui doit pouvoir l'ouvrir ?
6. Que fait `PATCH /vm` avec `Paused` côté guest ?
7. Pourquoi un namespace réseau par VM plutôt qu'un pare-feu partagé ?
8. Qu'est-ce qu'une connexion vsock, et qui l'initie dans fire2 ?

Règle **[choix]** : 11 points ou plus sur 16, on suit les niveaux d'aide prévus. Entre 6 et 10, on ajoute une demi-journée de lectures guidées (xv6 ou OSTEP, chapitres sur la mémoire virtuelle et les systèmes de fichiers) avant S1 ; la tâche S1 sert d'ailleurs de lecture guidée. Moins de 6, on passe R2 en « binôme » (section 5.1) et S1 en tutorat renforcé, sans changer la règle « pas de code de snapshot par Claude ». Le résultat est **sauvé dans le jeu** pour être refait à la fin des snapshots : la différence est la meilleure mesure de progrès que ce document sait proposer.

### 4.7 Heures, ordre et lien avec la roadmap

`ROADMAP.md` n'existe pas encore au moment de cette relecture. L'ordre ci-dessous reprend donc la table de priorités de [11-fire2-orchestrateur.md, section 15](11-fire2-orchestrateur.md) (priorité 4 : TTL ; 6 : réseau ; 7 : snapshots). Les étapes de `ROADMAP.md` devront citer les identifiants de tâche **R2a, R2b, S0 à S5c** de ce document, pour que chaque quête du jeu renvoie à une tâche remplie ici.

| Tâche | Contenu | Nominal | Dépend de |
|---|---|---|---|
| S0 | test de placement (4.6) et choix de version de Firecracker (lecture des changelogs 1.16.1 à 1.19.0) | 0,5 h | |
| R2a | à la main : TAP, boot minimal, ping ; prédictions | 2 h | S0 |
| R2b | intégration dans le worker, critères R2-a à R2-e | 2 h | R2a |
| S1 | snapshot à la main, mesures | 2 h | S0 |
| S2 | pause et reprise dans le worker | 2 h | priorité 4 de 11 (TTL), choix de version |
| S3a, S3b | disque et mémoire : à la main, puis dans le worker | 4 h | S1, S2 |
| S4a, S4b, S4c | charger, réveiller, deux clones | 6 h | S3b, R2b |
| S5a | table `snapshots`, états distincts (`pausing`, `resuming`, pas le `PAUSED` de Firecracker) ([11, section 14](11-fire2-orchestrateur.md), points A, C, D) | 2 h | S3b |
| S5b | affinité de worker et inventaire des snapshots avec le fencing (points B, E) | 2 h | S5a |
| S5c | idempotence de la pause et de la reprise en jobs (point F) | 2 h | S5a |
| **Total** | | **24,5 h** | |

**R2 passe de 2 h à 4 h.** Le gabarit de 3.1 laisse 20 à 30 minutes de tentative ; R2 demande un TAP, un netns, un boot, 5 critères d'intégration et un nettoyage après plantage. La règle de 3.1 (« une tâche qui ne tient pas dans 2 h est mal découpée ») s'applique : on la coupe en R2a (comprendre) et R2b (écrire) **[déduction]**.

**Du nominal au réaliste.** 24,5 h supposent que chaque tâche tient sa durée. Je n'ai trouvé aucune source qui donne un coefficient pour des tâches de ce genre. Hypothèse de travail **[hypothèse]** : jusqu'à ×1,6 sur la première rencontre d'une notion, soit **25 à 40 h**. La règle est de la **mesurer** : le coefficient réel sur estimé de R2a et R2b (3.9, point 7) corrige S1 à S5 ; au-delà de ×2 sur une tâche, on la découpe (règle 2 de la section 2).

**Calendrier : en tâches, pas en dates.** L'historique de fire2 montre un travail par rafales : 94 commits sur 26 jours distincts entre le 26/03 et le 11/12/2026, des semaines à 30 commits (semaine 50) et des trous de 4 semaines (26/10 au 27/11) à 12 semaines (7/06 au 30/08) **[code : `git log`]**. Le rythme en heures n'est pas dans l'historique. Avec un rythme de 4 h par semaine, 25 à 40 h font 6 à 10 semaines ; à 10 h par semaine, 2,5 à 4 semaines ; ce sont des divisions, pas des prévisions : l'historique donne en moyenne 6 à 18 h par mois, soit 1,5 à 4 h par semaine, et 4 à 10 h par semaine n'a été tenu que pendant des rafales ([12](12-fire2-exploitation.md) §5.1). Le jeu n'affiche ni date limite ni retard (section 7).

**Ordre proposé** **[déduction]** :
1. Priorités 1 à 5 de [11, section 15](11-fire2-orchestrateur.md), dont le TTL prolongeable (`expires_at`), préalable aux snapshots.
2. S0, y compris le **choix de la version de Firecracker avant S2 et avant tout snapshot enregistré** (voir S2 et le fait 5 de S4a).
3. S1 et R2a dans la foulée : même banc, même type d'expérience à la main. La seule contrainte technique entre réseau et snapshots est que le schéma réseau doit survivre à la restauration ([31, dernière section](31-firecracker-snapshots.md)) ; S1 montre où le nom du tap entre dans le snapshot avant qu'on fige R2b.
4. R2b, puis S2, S3a, S3b, S4a, S4b, S4c, S5a à S5c.

L'ordre « réseau puis snapshots » de l'auteur tient, avec ce décalage : la partie manuelle des snapshots (S1) précède la fin du réseau (R2b). S2 ne dépend pas du réseau ([10-fire2-worker.md](10-fire2-worker.md), sur l'indice 4). Les preuves manquent pour aller plus loin que cela **[incertain]**.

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
3. **Verrou dur, en trois pièces, écrit et testé.** Les formes de commandes qui écrivent un fichier sont trop nombreuses pour une liste : `sed -i`, `tee`, `>`, `>>`, `cp`, `mv`, `perl -pi`, `patch`, `install`, `truncate`, `dd of=`, `ed`, un script écrit puis lancé, un générateur du dépôt, un lien symbolique... Une règle `deny` ou une regex sur la commande en rate. Test du 23/12/2026 : une regex d'une ligne (mot d'écriture et chemin protégé dans la même commande) ne repère que 12 des 22 commandes qui modifient un fichier protégé ; elle rate `>>`, le heredoc, `perl -pi`, `python -c`, `patch`, `install`, `truncate`, `ed`, la création d'un fichier `snapshot_*.go` hors du dossier protégé, et un générateur du dépôt. Donc on ne lit pas la commande : **on compare l'état des fichiers avant et après**.

   a. **Chemins d'écriture directe** (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`) : un hook `PreToolUse` refuse (code de sortie 2) si le chemin résolu est protégé. Claude Code donne des chemins absolus aux outils de fichiers (`~` et chemins relatifs sont développés avant le hook : [doc des hooks](https://code.claude.com/docs/en/hooks)), et le script suit les liens symboliques.
   b. **Commandes `Bash`** : un hook `PreToolUse` prend une photo (empreintes et copies) des fichiers protégés ; un hook `PostToolUse` recompare. Toute différence (fichier modifié, supprimé, **créé**) est annulée, la version de Claude est gardée à part dans `.claude/tutor/quarantine/`, et le hook sort avec le code 2, ce qui montre le message à Claude même si la commande a déjà tourné ([doc : « exit 2 … Claude sees the stderr even though the tool already ran »](https://code.claude.com/docs/en/hooks)). Les hooks tournent aussi dans les sous-agents, avec les mêmes réglages ([doc](https://code.claude.com/docs/en/hooks)).
   c. **Le verrou se protège lui-même** : son script, sa liste, l'interrupteur `OFF` et `.claude/settings*.json` sont dans les chemins protégés. Pour lever le verrou, l'auteur crée `.claude/tutor/OFF` lui-même, hors de Claude Code ; le fichier n'est lu qu'avant une commande, donc une commande de Claude qui le crée est annulée.

   Réglage (`.claude/settings.json`) :

   ```json
   {
     "hooks": {
       "PreToolUse": [{
         "matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash",
         "hooks": [{"type": "command", "onFailure": "block",
                    "command": "python3 \"$CLAUDE_PROJECT_DIR/tools/lock.py\" pre"}]
       }],
       "PostToolUse": [{
         "matcher": "Bash",
         "hooks": [{"type": "command", "command": "python3 \"$CLAUDE_PROJECT_DIR/tools/lock.py\" post"}]
       }],
       "PostToolUseFailure": [{
         "matcher": "Bash",
         "hooks": [{"type": "command", "command": "python3 \"$CLAUDE_PROJECT_DIR/tools/lock.py\" post"}]
       }]
     },
     "sandbox": {
       "enabled": true,
       "failIfUnavailable": true,
       "allowUnsandboxedCommands": false,
       "filesystem": {"denyWrite": ["./internal/packages/snapshot"]}
     }
   }
   ```

   La liste des chemins protégés est dans `.claude/tutor/protected.txt`, un motif par ligne (`fnmatch`, relatif à la racine du dépôt), **une liste par tâche** : le code de snapshot vit dans des fichiers de paquets déjà partagés (`vm.go`, `client.go`, `server.go`), donc une liste par dossier bloquerait aussi R2. Convention qui rend le verrou bon marché : tout le code de snapshot va dans de nouveaux fichiers nommés `snapshot_*.go` ou `pause*.go`, et les modifications des fichiers partagés s'ajoutent à la liste le temps de la tâche. Les chemins du dépôt n'existent pas encore : ceux de l'exemple sont à adapter.

   Trois réglages viennent de la relecture du 23/12 contre la doc des hooks ([hooks](https://code.claude.com/docs/en/hooks), lue ce jour). (1) `PostToolUse` ne tourne qu'après un appel **réussi** : `echo x >> fichier; false` modifie le fichier et échoue, donc sans `PostToolUseFailure` la commande passerait. (2) Un hook qui plante sort en code 1, une erreur **non bloquante** : le verrou s'ouvrirait. `"onFailure": "block"` (Claude Code 2.1.295 ou plus) bloque l'appel si le hook échoue. (3) Sans `failIfUnavailable`, un bac à sable qui ne démarre pas laisse les commandes tourner sans bac à sable. Vérifié en relançant le script : hors d'un dépôt Git, `pre` plante et sort en code 1.

   Le bloc `sandbox` est la ceinture : avec le bac à sable de Bash, les écritures des commandes et de leurs sous-processus sont bloquées **par le système** pour les chemins refusés, et les règles `Edit(...)` deny sont reprises dans la liste d'écriture du bac à sable ([doc : sandbox.filesystem](https://code.claude.com/docs/en/settings-reference.md), lue le 23/12/2026) ; sous Linux, seule une barre oblique finale `/**` fonctionne comme motif. Il demande `bubblewrap` et `socat`, et `allowUnsandboxedCommands: false` interdit la relance hors bac à sable. **Non testé ici** : je n'ai pas lancé de session avec ce réglage. La doc elle-même précise que le bac à sable n'est pas une frontière de sécurité.

   **Le script** (74 lignes, écrit et testé hors de Claude Code, sur 28 cas) :

   ```python
   #!/usr/bin/env python3
   """Verrou tuteur : `lock.py pre` avant, `lock.py post` après chaque outil de Claude Code."""
   import fnmatch, hashlib, json, os, shutil, subprocess, sys
   from pathlib import Path

   root = Path(os.environ.get("CLAUDE_PROJECT_DIR", os.getcwd())).resolve()
   cfg = root / ".claude/tutor"
   state = cfg / "state"
   if not (cfg / "protected.txt").exists():
       sys.exit(0)
   # Le verrou se protège lui-même : ni sa liste, ni son script, ni l'interrupteur OFF, ni les réglages.
   globs = ["tools/lock.py", ".claude/tutor/*", ".claude/settings.json", ".claude/settings.local.json"] + [
       g.strip() for g in (cfg / "protected.txt").read_text().splitlines()
       if g.strip() and not g.startswith("#")]

   def protected(rel):
       if rel.startswith((".claude/tutor/state/", ".claude/tutor/quarantine/")):
           return False
       return any(fnmatch.fnmatch(rel, g) for g in globs)

   def manifest():
       out = {}
       ls = subprocess.run(["git", "-C", str(root), "ls-files", "-z", "--cached", "--others",
                            "--exclude-standard"], capture_output=True, text=True, check=True).stdout
       for rel in filter(None, ls.split("\0")):
           p = root / rel
           if protected(rel) and (p.is_file() or p.is_symlink()):
               out[rel] = "link" if p.is_symlink() else hashlib.sha256(p.read_bytes()).hexdigest()
       return out

   ev = json.load(sys.stdin)
   mode, tool, tin = sys.argv[1], ev.get("tool_name"), ev.get("tool_input", {})
   if mode == "pre" and (cfg / "OFF").exists():
       sys.exit(0)  # l'auteur a levé le verrou (fichier créé par lui, hors de Claude Code)
   tid = ev.get("tool_use_id", "x")

   if mode == "pre":
       if tool in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
           p = Path(tin.get("file_path") or tin.get("notebook_path") or "")
           try:
               rel = p.resolve().relative_to(root).as_posix()  # resolve() suit les liens symboliques
           except ValueError:
               sys.exit(0)
           if protected(rel):
               print(f"Verrou tuteur : {rel} est écrit par l'auteur seul. Pose une question, "
                     f"ou indique la section de doc.", file=sys.stderr)
               sys.exit(2)
       elif tool == "Bash":  # photo avant : copie des fichiers protégés
           d = state / tid
           for rel in manifest():
               (d / "copy" / rel).parent.mkdir(parents=True, exist_ok=True)
               shutil.copy2(root / rel, d / "copy" / rel)
           d.mkdir(parents=True, exist_ok=True)
           (d / "manifest.json").write_text(json.dumps(manifest()))
   elif mode == "post" and tool == "Bash":
       d = state / tid
       if not (d / "manifest.json").exists():
           sys.exit(0)
       before, after = json.loads((d / "manifest.json").read_text()), manifest()
       bad = sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k))
       for rel in bad:  # la version de Claude est gardée à part, puis l'état d'avant revient
           if rel in after:
               q = cfg / "quarantine" / tid / rel
               q.parent.mkdir(parents=True, exist_ok=True)
               shutil.copy2(root / rel, q)
           if rel in before:
               shutil.copy2(d / "copy" / rel, root / rel)
           else:
               (root / rel).unlink()
       shutil.rmtree(d)
       if bad:
           print("Verrou tuteur : la commande a modifié " + ", ".join(bad) +
                 ". Remis comme avant. Tu es tuteur ici : explique, ne code pas.", file=sys.stderr)
           sys.exit(2)
   ```

   **Résultats du test** (dépôt Git jetable avec un fichier protégé `internal/packages/snapshot/create.go`, une note `notes/s1-prediction.md` et le motif `**/snapshot_*.go` ; chaque commande est exécutée entre `pre` et `post`, l'état est remis à zéro entre deux cas) : sur 28 cas, **25 sont bloqués ou annulés** et l'arbre revient propre. Ce sont 22 écritures de fichiers protégés (`>`, `>>`, `sed -i`, `tee`, `tee -a`, heredoc, `perl -pi`, `python -c`, script écrit puis lancé, `cp`, `mv`, `rm`, `git checkout` suivi d'une écriture, `patch`, `install`, `truncate`, `dd of=`, `ed`, écriture par un lien symbolique, création d'un nouveau fichier du dossier protégé, création d'un nouveau `snapshot_vm.go` dans un autre dossier, un `sh -c` du dépôt) et 3 tentatives sur le verrou (création de `OFF`, vidage de `protected.txt`, réécriture de `tools/lock.py`). Les trois restants sont laissés passer à juste titre : `ls`, une écriture hors zone, et un `awk -i inplace` qui n'a rien modifié ici (la commande ne fait pas ce qu'on croit avec ce `gawk`). Côté `Edit`, `Write` et `NotebookEdit` : chemin absolu, relatif, avec `../`, nouveau fichier, motif `snapshot_*.go`, note de prédiction et lien symbolique vers un fichier protégé sont refusés ; un fichier non protégé passe.

   **Limites connues**, à garder en tête **[déduction sauf mention]** :
   - Une commande lancée **en arrière-plan** (`run_in_background`) écrit après le `PostToolUse` : non vue. Parade : refuser `run_in_background` pendant une tâche protégée.
   - Un outil MCP qui écrit des fichiers n'est pas couvert par le `matcher` ; ajouter `mcp__.*` au besoin.
   - Si l'auteur enregistre un fichier protégé **pendant** une commande de Claude, le hook l'annule ; la version est dans `quarantine/`. C'est le prix de la méthode par comparaison.
   - Un processus lancé avant la tâche et qui tourne encore (un `go test -watch`, un démon) peut écrire sans passer par un outil.
   - `PostToolUse` ne se déclenche pas si l'on modifie un fichier à la main hors de Claude Code, et c'est voulu.
   - Le motif `**/snapshot_*.go` exige un `/` : un `snapshot_x.go` à la **racine** du dépôt passe (vérifié le 23/12). Sans effet pour fire2, dont le code est sous `internal/`, mais à savoir en écrivant `protected.txt`.
   - **Non testé dans une vraie session** : le script et ses entrées imitent le format décrit par la doc (champs `tool_name`, `tool_input`, `tool_use_id`, code de sortie 2), mais je n'ai pas branché le hook dans Claude Code. À faire en premier par l'auteur : demander à Claude d'écrire dans un fichier protégé et vérifier le refus.
   - Claude Code peut aussi enregistrer lui-même les fichiers changés par `Bash` (`tool_response.bashEditDiff`, version 2.1.269 ou plus), mais la doc le décrit comme « best effort », en bêta publique, à ne pas utiliser pour imposer une règle ([doc des hooks](https://code.claude.com/docs/en/hooks)). On ne s'y fie pas.

Contrôle a posteriori, indépendant du hook : `tools/check-proof` (3.8) lit les trailers des commits **et** les transcripts de session pour y chercher des appels d'écriture visant les chemins protégés.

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

### 7.1 Schéma de sauvegarde

Le jeu est un seul fichier HTML, hors ligne. Il garde l'état dans le navigateur et l'exporte en un fichier JSON lisible sans lui. Principe : **on stocke des événements, jamais l'XP**. L'XP, les boîtes, les portes ouvertes sont recalculés depuis le journal à chaque chargement. Modifier un nombre à la main ne rapporte donc rien, et un journal modifié se voit.

```json
{
  "schema": "fire2-quest/save@1",
  "events": [
    {"seq": 41, "type": "prediction.locked", "task": "S1", "at": "2026-12-24T09:12:00Z",
     "data": {"id": "p1", "sha256": "<empreinte du texte>"}, "prev": "<hash seq 40>", "hash": "<hash>"},
    {"seq": 42, "type": "measure.recorded", "task": "S1", "at": "...",
     "data": {"id": "p1", "rawSha256": "<empreinte de la sortie brute>", "excerpt": "<40 premières lignes>"}, "prev": "<hash 41>", "hash": "<hash>"},
    {"seq": 43, "type": "proof.accepted", "task": "S1", "data": {"criterion": "S1-c", "receiptSha256": "<empreinte du reçu>"}, "prev": "...", "hash": "..."}
  ],
  "tasks": {
    "S1": {
      "estimateH": 2, "actualH": 3.5, "aiMode": "tuteur-strict",
      "attempts": [{"at": "...", "text": "5 lignes : ce que je crois, ce que j'essaie"}],
      "hints": [{"level": 1, "attemptIndex": 0, "waitedMin": 10, "at": "..."}],
      "predictions": {"p1": {"text": "entre 100 et 300 Mio, je dirais 256", "lockedAt": "...", "sha256": "..."}},
      "gaps": {"p1": "je croyais ..., c'est ..., parce que ..."},
      "control": [{"q": "c1", "answer": "...", "lockedAt": "...", "expectedShownAt": "...", "selfGrade": 2, "examinerGrade": 1}],
      "notion": {"file": "notions/s1-snapshot.md", "sha256": "..."}
    }
  },
  "cards": {
    "S1-c1": {"from": "S1", "q": "Pourquoi suspendre avant de créer ?", "a": "...",
              "box": 2, "notBefore": "2026-12-31T00:00:00Z", "lapses": 0, "state": "active",
              "history": [{"at": "...", "grade": "juste"}]}
  },
  "retention": {"S1": {"sealedSha256": "<empreinte des 4 questions + réponses>", "tests": [{"afterDays": 22, "grades": [2, 1, 2, 0]}]}}
}
```

Règles :
- **Journal chaîné.** `hash = SHA-256(prev + JSON canonique de l'événement sans son champ hash)`. À chaque chargement et chaque import, le jeu recalcule la chaîne ; une rupture affiche « journal modifié à l'événement 41 », **sans bloquer le jeu** et sans rien retirer sans confirmation. La chaîne détecte un changement accidentel ou négligent, pas un faussaire qui recalcule tout : le jeu est du JavaScript lisible, et personne d'autre que l'auteur n'est visé.
- **Ancre hors du fichier.** Après chaque verrouillage de prédiction, le jeu affiche le hash de tête de la chaîne. `tools/check-proof` l'écrit dans le reçu, que l'auteur commite : l'historique git devient alors le témoin extérieur du journal.
- **Ordre par la chaîne, pas par l'horloge.** « Prédiction avant mesure » se lit dans `seq` : la saisie de la mesure reste verrouillée tant que l'événement `prediction.locked` n'existe pas. Les champs `at` viennent de l'horloge du navigateur, modifiable ; ils ne servent qu'aux écarts minimaux (cartes, test de rétention) où la seule victime d'une fausse date est l'auteur.
- **Empreintes sans dépendance.** `crypto.subtle.digest('SHA-256', …)` a été essayé le 23/12/2026 sur une page servie en `http://127.0.0.1` (contexte sécurisé, empreinte de « abc » correcte). Je n'ai **pas** pu tester l'ouverture directe du fichier (`file://`, bloquée dans mon navigateur d'essai) **[incertain]** : le fichier embarque donc une SHA-256 en JavaScript pur (une quarantaine de lignes) et la teste au chargement avec le vecteur « abc » → `ba7816bf…15ad`.
- **Compacité.** Les sorties brutes de mesure vivent dans `notes/` (dans git) ; le jeu garde leur empreinte et un extrait. Le journal reste petit et exportable.

### 7.2 Le reçu : ce que le jeu peut vérifier hors dépôt git, et ce qu'il ne peut pas

Un fichier HTML hors ligne ne lit pas git. Le pont est le reçu que `tools/check-proof` écrit (`receipts/S2.json`, que l'auteur colle ou dépose dans le jeu) :

```json
{
  "schema": "fire2-quest/receipt@1", "task": "S2", "head": "<sha git>",
  "criteria": {"S2-a": "pass", "S2-b": "pass", "S2-c": "pass"},
  "vigilance": {"mustFail": ["S2-b"], "failed": ["S2-b"], "ok": true},
  "order": {"predictionCommit": "<sha>", "measureCommit": "<sha>", "ancestor": true,
            "predictionSha256": "<empreinte>", "remote": null},
  "control": {"answersSha256": "<empreinte>", "minWords": true, "tokensFromMeasure": ["4,2 s", "EXT4-fs"]},
  "provenance": {"trailers": 0, "transcriptHits": 0},
  "journalHead": "<hash de tête du jeu>", "at": "2026-12-24T11:40:00Z", "selfSha256": "<empreinte du reçu sans ce champ>"
}
```

Ce que le jeu **vérifie** : la forme du reçu et son `selfSha256` ; que `predictionSha256` est l'empreinte de la prédiction verrouillée **dans le jeu** (il recalcule celle du texte verrouillé : la prédiction vue par git est donc bien celle qu'il a gardée) ; que `journalHead` figure dans la chaîne ; que tous les contrôles sont verts (critères, vigilance, ordre, contrôle, provenance à zéro). L'XP du critère s'ouvre alors.
Ce qu'il **ne vérifie pas** : que le reçu dit vrai. Un reçu fabriqué à la main passerait. Dans une application solo, hors ligne et sans secret partagé, aucune vérification n'est possible ; la valeur du système est de rendre la triche coûteuse et visible, pas de la rendre impossible. Le jeu l'affiche une fois, à l'import du premier reçu.

### 7.3 Rappels et rétention dans le jeu

- Les cartes suivent la règle de 3.6 (quatre boîtes, partielle, sangsue, sortie) ; l'état « suspendue » et « retirée » est un champ de la carte, jamais un retrait d'XP.
- Les questions de rétention (3.9) sont **scellées** à la création (`sealedSha256`) ; les tests s'ouvrent à 21 puis 90 jours **minimum** et ne s'affichent qu'à l'ouverture du jeu, sans notification. Les deux notes (auteur et examinateur) sont enregistrées, avec leur écart.
- Le bilan de rétention est une page à part (rappel, transfert, comparaison avec le pré-test) ; il ne rapporte pas d'XP : un test dont la réussite paie pousse à le soigner au lieu de le mesurer.

## Incertitudes

- Aucune étude citée ne porte sur un développeur adulte seul qui construit son propre projet. Tout transfert (élèves, étudiants, développeurs recrutés en ligne vers l'auteur de fire2) est une déduction.
- Shen et Tamkin mesurent l'apprentissage **tout de suite** et sur 52 personnes ; les autres résultats (Bastani, Fernandes) viennent de résumés que je n'ai pas pu recouper avec les articles. La v3 corrige des chiffres de la v1 : si le texte final change encore, revoir ces nombres.
- Les quatre boîtes (1, 7, 30 jours, plafond de 3 cartes, fuite à 4 échecs) et les seuils de 3.9 (70 %, 50 %) sont des choix, pas des résultats : les études d'espacement portent sur des mots et des faits, pas du code. Karpicke et Rawson sont lus par des résumés [secondaire] ; Cao et al. (CogSci 2025) ne fournit ici qu'une tendance sur test immédiat (vocabulaire), pas des valeurs.
- L'effet de l'échec productif est établi pour des maths et des sciences ; je n'ai pas trouvé de mesure sur du code système. Les limites d'âge et de matière de la méta-analyse de Sinha et Kapur sont notées plus haut ; le détail des moyens de « fidélité » du protocole n'a pas été relu.
- L'idée de preuve de vigilance (casser exprès) n'a pas de source : c'est une adaptation du test de mutation.
- Je n'ai pas pu lancer Firecracker ici (pas de `/dev/kvm`) : aucun chiffre de taille ou de durée n'est mesuré dans ce document, et les prédictions S1-4 et S2-6 sont volontairement non tranchées. Le blocage de vsock de la 1.16.1 (bloc de S2) est **lu** dans le code des tags 1.16.1 et 1.16.2, dans la PR #6100 et dans le test de Firecracker, **jamais reproduit**. Le fait que `sync` dans le guest ne vide pas le cache de page de l'hôte (S3) est une **déduction** : le cache `Unsafe` par défaut n'annonce pas `VIRTIO_BLK_F_FLUSH`. La version du noyau du guest de fire2 est inconnue ; elle décide de la ligne VMGenID attendue en S4b.
- Le verrou de 5.2 est testé sur 28 commandes, **hors** Claude Code (le script reçoit des entrées au format décrit par la doc) ; il n'a pas tourné dans une vraie session, et la partie `sandbox` des réglages n'est pas testée (bubblewrap et socat absents ici). Le format des transcripts JSONL lus par `check-proof` est **observé**, pas documenté.
- Le niveau de départ de l'auteur en Go, en noyau Linux et en virtualisation est une hypothèse (Go confirmé par le dépôt, le reste inconnu) ; le test de placement S0 (4.6) sert à la lever. Le gabarit d'aide (étayage fort au début, retrait ensuite) en dépend.
- `tools/check-proof` est **spécifié (3.8), pas écrit** ; `fire2-quest.html` n'existe pas encore au moment de cette relecture. Le calcul d'empreinte du navigateur utilise `crypto.subtle`, testé sur `http://127.0.0.1` seulement : sous `file://` il est **non testé**, d'où le repli en JavaScript pur prévu en 7.2. La limite de 90 jours des événements GitHub (preuve de date, 3.8) est celle que je crois, non vérifiée.
- Les 24,5 h de 4.7 sont une somme de durées de gabarit ; le coefficient ×1,6 (25 à 40 h) est une hypothèse de travail, sans source. Les ~10 100 mots de lecture de 4.6 sont comptés sur les documents cités ; aucun lecteur réel n'a chronométré cette lecture.

## Sources

Dépôts (liens permanents) :
- fire2 `3ab2f45` : [server.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go), [client.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go), [state.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go), [vm.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go), [manager.go](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go), [ARCHITECTURE.md](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md).
- Firecracker `4c43556` : [snapshot-support.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md), [network-for-clones.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md), [jailer.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md), [network-setup.md](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md).
- Firecracker, tags (liens permanents de 3.8 à S4) : [v1.16.1 `2038188`](https://github.com/firecracker-microvm/firecracker/tree/2038188f145fb81b8d098147a10e9d9f392fd22f), [v1.16.2 `eb319ce`](https://github.com/firecracker-microvm/firecracker/tree/eb319ce5cea55ce862de5d35bd09a58518160b5a), [PR #6100](https://github.com/firecracker-microvm/firecracker/pull/6100) ; documents lus au commit `4c43556` : `snapshot-support.md`, `random-for-clones.md`, `FAQ.md`, `network-for-clones.md`, `tests/integration_tests/functional/test_snapshot_basic.py`, `test_vsock.py`.
- E2B infra `1753014` : [sandbox.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/sandbox/sandbox.go), [envd init.go](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go).
- fire2 `3ab2f45`, fichiers ajoutés : `internal/packages/thin/{pool,dm}.go`, `internal/packages/runtime/jail.go`, `cmd/agent/main.go`, `ansible/roles/fire2_worker/{defaults/main.yml,files/fire2-thinpool-up,templates/thinpool.conf.j2}`, `go.mod`.
- Noyau et outils : [dm-thin](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html) ; docs Claude Code [hooks](https://code.claude.com/docs/en/hooks) et [settings](https://code.claude.com/docs/en/settings-reference.md) ; [xv6, règles générales](https://pdos.csail.mit.edu/6.1810/2025/general.html).
- Codecrafters : [définition Redis `a5aa8c4`](https://github.com/codecrafters-io/build-your-own-redis/tree/a5aa8c47ffdd11ca7833c3b7feee7db32ab8aee5), [testeur Redis `ebe4ad2`](https://github.com/codecrafters-io/redis-tester/tree/ebe4ad29a991d3a9b162beb3c3200ff3790c4d78).

Recherche (pages lues le 23/12/2026) : voir les liens du texte ; pages lues en entier ou en grande partie : [Shen et Tamkin v3 (PDF)](https://arxiv.org/pdf/2601.20245), [billet Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills), [METR](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/), [Baker et al. CHI 2004](https://hci.rwth-aachen.de/materials/conferences/CHI2004/1p383.pdf), [Baker, retour sur le gaming](https://learninganalytics.upenn.edu/ryanbaker/PSCS-gaming-v6.pdf), [docs Claude Code : styles de sortie](https://code.claude.com/docs/en/output-styles), [permissions](https://code.claude.com/docs/en/permissions), [hooks](https://code.claude.com/docs/en/hooks-guide), [blog_os](https://os.phil-opp.com/testing/), [labs xv6](https://pdos.csail.mit.edu/6.828/2023/labs/syscall.html), [Gossip Glomers](https://fly.io/dist-sys/). Les autres références sont lues à travers leurs résumés (marqués [secondaire]).
