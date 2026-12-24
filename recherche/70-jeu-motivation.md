# Jeu : ce qui motive vraiment sur la durée

Document de recherche pour `fire2-quest.html`. Public : un développeur seul, sur son temps libre, pendant des mois, sur un projet difficile (réseau Linux, Firecracker, snapshots).

## En bref

- Le jeu doit ajouter une **information** (« tu as avancé, voici la preuve ») et pas une **récompense contrôlante** (« fais ceci pour gagner ça »). La méta-analyse de référence trouve que des récompenses tangibles attendues et liées à la tâche réduisent la motivation intrinsèque ensuite (d entre -0,28 et -0,40 sur le choix libre), alors qu'un retour positif sur la compétence l'augmente (d = 0,33). [Deci, Koestner, Ryan 1999]
- Les gains de la gamification existent mais sont **petits, hétérogènes, et fragiles dès qu'on ne garde que les études rigoureuses** (motivation : g = 0,36 sur l'ensemble, non significatif sur le sous-ensemble rigoureux). Elle peut aussi nuire : un cours gamifié avec classement et badges obligatoires a donné moins de motivation et de satisfaction. [Sailer & Homner 2020 ; Hanus & Fox 2015]
- Ce qui a la preuve la moins faible, **aucune n'ayant été testée sur des mois** : les petites victoires visibles (Amabile, observation sur journaux de salariés), le plan si-alors (d = 0,65 dans la méta-analyse de 2006 ; les travaux plus récents trouvent entre 0,1 et 0,3 une fois le biais corrigé, pour un comportement ponctuel, voir 3.6), les nouveaux départs (données d'archives), l'autocompassion après un raté (petites expériences d'étudiants). Ce qui a la preuve la plus faible ou la plus risquée : séries, classements, récompenses variables.
- Pour fire2 : un jeu **sans série, sans classement, sans décroissance, sans pénalité de pause**. L'XP sort d'une **preuve vérifiable** (commande + sortie attendue), et l'XP ne sert qu'à **montrer** l'avancement (jauge de progrès, carte), jamais à débloquer ou à forcer.
- Le risque principal n'est pas la triche : c'est que le joueur **joue le score au lieu du projet**. Les principes (section 5) sont écrits pour être testés sur le fichier HTML.
- Limite honnête : la plupart des études portent sur des étudiants, des clients ou des salariés, pas sur un développeur solo qui travaille sur un projet personnel. Aucune étude ne teste ce cas. Les travaux les plus proches (contributeurs de logiciel libre, 2.4) disent deux choses utiles : ils s'engagent d'abord pour le plaisir de créer et d'apprendre, et ils partent surtout à cause d'un **changement de vie** (nouvel emploi, fin d'études), pas d'un manque de points. Ce dernier constat vient de contributeurs établis qui ont cessé brusquement, pas d'apprenants. Le jeu doit donc survivre à une longue pause, et rester **jetable** (4.7).
- Quatre ajouts propres à ce projet : une **preuve** de travail système dépend de la machine (KVM, noyau, charge), donc elle porte l'empreinte de son environnement (4.5) ; face à une quête trop dure, **donner de l'aide plutôt que la retenir** quand on débute dans un domaine (3.15) ; **deux sorties séparées**, un journal privé et des démonstrations publiques, pour que le portfolio ne devienne pas le but de chaque quête (4.6) ; le jeu se **mesure sur son auteur** avec des critères d'arrêt écrits à l'avance (4.7). Côté technique, le jeu ne lit l'horloge qu'à un endroit et ses textes d'accueil sont testés (4.1).

## 1. Comment lire ce document

Chaque source porte un niveau de lecture, parce que tous les articles n'étaient pas accessibles en texte intégral.

| Étiquette | Sens |
|---|---|
| **[lu]** | texte intégral ouvert et lu (PDF téléchargé, extrait et relu) |
| **[lu en partie]** | texte intégral ouvert, mais seules les sections utiles lues (résumé, résultats, discussion) |
| **[résumé]** | seulement le résumé d'éditeur ou une page de synthèse ; les chiffres viennent de là |
| **[secondaire]** | je n'ai vu qu'un article qui parle de l'étude ; chiffre à vérifier avant de le citer |

Légende des preuves : **[mesure tierce]** un chiffre mesuré par les auteurs de l'étude ; **[déduction]** ma conclusion pour ce jeu ; **[incertain]** non vérifié.

Taille d'effet, pour se repérer : d ou g de Cohen, 0,2 = petit, 0,5 = moyen, 0,8 = grand ; r de 0,1 = petit, 0,3 = moyen, 0,5 = grand. L'hétérogénéité I² dit à quel point les études divergent entre elles (au-dessus de 50 %, la moyenne cache de grandes différences).

## 2. Le cadre : autodétermination et surjustification

### 2.1 Deci, Koestner & Ryan 1999 [lu en partie]

Méta-analyse de **128 expériences** sur l'effet des récompenses extrinsèques sur la motivation intrinsèque (Psychological Bulletin, 125 (6), 627-668).

| Type de récompense | Effet sur le choix libre (reprendre l'activité sans récompense) | Effet sur l'intérêt déclaré |
|---|---|---|
| Liée à l'engagement (« fais la tâche, tu auras X ») | d = -0,40 | d = -0,15 |
| Liée à l'achèvement | d = -0,36 | d = -0,17 |
| Liée à la performance | d = -0,28 | pas d'effet significatif annoncé |
| Retour verbal positif | d = +0,33 | d = +0,31 |

Source : résumé de l'article, [PubMed 10589297](https://pubmed.ncbi.nlm.nih.gov/10589297/), copie lue : [PDF de l'université du Colorado](https://leeds-faculty.colorado.edu/dahe7472/deci%201999.pdf). **[mesure tierce]**

Qualité de la preuve : bonne taille (128 études), mais **contestée**. Cameron et Pierce (1994), qui ont fait une méta-analyse concurrente, concluent à l'absence d'effet global sur le choix libre et appellent à « abandonner la théorie de l'évaluation cognitive » ; leurs propres chiffres montrent pourtant un effet négatif des récompenses tangibles (d = -0,21) et des récompenses tangibles attendues (d = -0,25) sur le choix libre, et aucun effet des récompenses inattendues. Les auteurs de 1999 détaillent les différences de méthode dans le même article. Les chiffres des camps sont donc proches pour la récompense tangible annoncée ; ils divergent sur l'interprétation (Cameron et Pierce y voient une raison de ne pas renoncer aux systèmes de récompense). Deux limites que le document de 1999 donne lui-même : l'effet des récompenses tangibles est **plus fort chez les enfants que chez les étudiants** (pour les récompenses liées à l'engagement : d = -0,46 sur 43 études d'enfants, contre un effet plus faible chez les étudiants), et la méta-analyse antérieure de Tang et Hall suggère **pas d'effet négatif, voire un effet positif, sur les tâches sans intérêt**. Les études portent donc surtout sur des tâches intéressantes, avec des enfants ou des étudiants, pas sur des adultes qui travaillent seuls. **[lu]** pour ce passage.

Ce que ça implique pour le jeu :
- L'XP, les niveaux et les titres sont des récompenses symboliques. Les récompenses symboliques comptent comme tangibles dans cette méta-analyse (« good-player certificates »). **[lu]** Il faut donc les rendre **informatives** : elles disent « cette preuve est validée, voici où tu en es », elles ne promettent pas un gain si on fait ceci.
- Le retour positif sur la compétence, lui, aide. Chaque preuve validée doit s'accompagner d'une phrase qui dit **ce que la personne a réussi** (« ton `ping` entre deux sandboxes passe, c'était la partie difficile »), pas d'un compliment générique.
- Il faut éviter « fais X pour obtenir Y ». Une récompense **non annoncée** (surprise après coup) ne pose pas le problème. **[lu]** : les méta-analyses antérieures décrites dans l'article (Tang & Hall 1995, d = 0,12 non significatif ; Cameron & Pierce 1994) la trouvent sans effet sur l'intérêt.

Ce que ça interdit : prime annoncée liée à une tâche ; XP doublé « si tu le fais cette semaine » ; objet à débloquer en échange d'un nombre de tâches.

### 2.2 Ryan & Deci 2020 [lu en partie]

Texte de synthèse sur la théorie de l'autodétermination (Contemporary Educational Psychology, 61, 101860). Les besoins de base sont l'**autonomie**, la **compétence**, la **relation**. Le texte dit que contrôler directement les résultats par des récompenses, des sanctions et des évaluations « backfires, leading to lower-quality motivation and performance ». Il distingue des formes d'extrinsèque : la régulation **introjectée** est motivée par l'estime de soi qu'on gagne en réussissant et par l'anxiété, la honte ou la culpabilité qu'on évite en cas d'échec, et reste « controlled ». Il note aussi que la compétence s'épanouit dans des environnements bien **structurés**, et que le soutien à l'autonomie combiné à la structure est la meilleure combinaison observée. Source : [PDF préprint](https://selfdeterminationtheory.org/wp-content/uploads/2020/04/2020_RyanDeci_CEP_PrePrint.pdf). **[mesure tierce]**

Qualité : cadre théorique très cité ; **les études citées sont surtout en classe** (enseignants, élèves), pas en projet personnel. **[déduction]** : le transfert est plausible, pas prouvé.

Implications :
- **Autonomie** : le joueur choisit l'ordre des quêtes parmi celles qui sont ouvertes, peut en sauter, peut déclarer qu'une quête ne l'intéresse pas. Pas de chemin unique obligatoire.
- **Compétence** : chaque quête a un critère de réussite clair, vérifiable, de la bonne difficulté (voir flow, 3.11).
- **Relation** : voir 4.3 (un seul joueur).
- **Culpabilité** : tout message qui déclenche de la honte (« tu as perdu ta série ») fabrique de l'introjection, donc de la motivation de moindre qualité.

Ce que ça interdit : langage de devoir (« tu dois », « il faut »), compteurs de retard, badges de honte.

### 2.3 Jeux vidéo et besoins [résumé]

Ryan, Rigby & Przybylski 2006 (Motivation and Emotion, 30, 347-363), quatre études : l'autonomie, la compétence et la relation perçues dans le jeu prédisent chacune, indépendamment, le plaisir et l'envie de rejouer. Source : [Springer](https://link.springer.com/content/pdf/10.1007%2Fs11031-006-9051-8.pdf) (je n'ai vu que le résumé et des synthèses). **[résumé]** Implication : si une mécanique ne sert ni l'autonomie, ni la compétence, ni la relation, elle ne mérite pas d'être dans le jeu.

### 2.4 Les travaux les plus proches : adulte, projet personnel, logiciel libre

Les études des sections 2.1 à 3 portent sur des classes, des clients ou des salariés. Les plus proches d'un développeur seul qui code pour apprendre sont les enquêtes sur les contributeurs de logiciel libre (open source). Elles décrivent des **corrélations déclarées** par des personnes qui sont restées ; aucune ne teste un jeu. **[déduction]** pour tout ce qui suit sur le transfert.

| Étude | Ce qu'elle trouve | Limites |
|---|---|---|
| Lakhani & Wolf (version MIT Sloan 2003, chapitre de livre 2005) : 684 développeurs de 287 projets, enquête en ligne | La motivation la plus forte et la plus répandue est le **plaisir de créer** (« se sentir créatif »), avec le besoin de l'utilisateur, la stimulation intellectuelle et l'envie d'améliorer ses compétences parmi les motifs principaux ; environ 40 % étaient payés. [notice SSRN et page de synthèse](https://stafforini.com/works/lakhani-2003-why-hackers-do/). **[résumé]** | Je n'ai pas lu le texte : pas de chiffres par motif. Échantillon de gens qui contribuent encore (aucun de ceux qui sont partis) ; 2003. |
| Gerosa et al. 2021 (ICSE) : 242 contributeurs, mêmes questions que les études des années 2000 | Apprendre, s'amuser et la stimulation intellectuelle restent des moteurs majeurs ; les motifs sociaux et la réputation montent. **Contribuer transforme souvent un motif extrinsèque en motif intrinsèque ou internalisé** : parmi ceux qui avaient **commencé** pour la carrière, 61 % continuent pour des motifs intrinsèques ou internalisés ; parmi ceux qui avaient commencé pour la paie, 43 % continuent pour des motifs internalisés. Comme raisons de **continuer**, les débutants ont plus de chances (rapports de cotes) que les expérimentés de citer la carrière (10 fois), l'apprentissage (5,5 fois) et le plaisir (2,5 fois). [arXiv 2101.10291, section sur la migration des motifs et Table V](https://arxiv.org/pdf/2101.10291) **[lu en partie]** | Enquête déclarative, 242 réponses ; « migration de motif » demandée de mémoire, pas mesurée dans le temps ; les pourcentages de migration portent sur de petits sous-groupes (je n'ai pas relevé leurs effectifs). |
| Miller, Widder, Kästner, Vasilescu 2019 (OSS 2019) : 702 contributeurs établis **qui venaient de cesser** de contribuer, tous invités, **151 réponses valides** (21,5 %), plus un modèle de survie sur 206 personnes (103 parties, 103 restées, tirées des répondants et d'un groupe témoin) | Les raisons de départ les plus citées sont **professionnelles** (nouvel emploi qui ne laisse pas de place au logiciel libre, changement de rôle, fin d'études : 106 citations selon le texte, sur 239 raisons données par 151 personnes) ; « perte d'intérêt » est citée 24 fois, « pas de temps, raison personnelle » 23 fois. Dans le modèle, un **changement d'emploi multiplie le risque de départ par 2,48**, travailler surtout aux heures de bureau par 2,20 (modèle complet), et plus d'activité trimestrielle le réduit (0,36 par unité d'activité, variable de contrôle). Le changement d'emploi vient des CV publics lus à la main, pas de la seule trace GitHub. [PDF, tableau 1 et §5.2](https://cmustrudel.github.io/papers/miller19dropout.pdf) **[lu en partie]** | Contributeurs **établis** (au moins 100 commits par semestre pendant trois semestres), pas un projet d'apprentissage ; biais de sélection reconnu par les auteurs ; départs soudains seulement ; le texte annonce 106 citations professionnelles, les lignes « professionnelles » du tableau 1 totalisent 138 (certains cités plusieurs fois), donc les chiffres ne se recoupent pas ; les auteurs disent de s'en tenir aux écarts qualitatifs. Le modèle de survie ne couvre que des départs soudains, sur 206 personnes. |
| Coelho et al., cité dans l'introduction de Miller 2019 | 41 % des projets libres abandonnés citent une raison liée à l'équipe, comme le **manque d'intérêt ou de temps** du mainteneur principal. | Je n'ai lu que la citation, pas l'étude. **[secondaire]** |
| Étude de 643 étudiants de MOOC sur la fixation de buts (IRRODL 2019) | Ceux qui terminent déclarent plus de fixation de buts (corrélation, questionnaire). [page de la revue](https://www.irrodl.org/index.php/irrodl/article/view/4270) **[résumé]** | Cours encadrés, pas projets libres. Je n'ai trouvé **aucune étude** sur la tenue d'un projet d'apprentissage long et autodidacte (hors cours) : **[incertain]**. |

Ce que ça implique pour le jeu :
- **Le plaisir de créer prime.** Garder, dans chaque étape, au moins une quête où l'auteur **choisit une conception** (où mettre la limite entre le worker et le shim, quel format pour l'état) au lieu de suivre une recette. Une feuille de route faite uniquement de cases à cocher supprime ce que les contributeurs disent aimer le plus. **[déduction]**
- **Les départs viennent de la vie, pas de l'ennui.** Les pauses longues sont le cas normal. Le jeu ne doit pas viser « zéro pause » mais « reprise facile » : à la fin de chaque quête, une ligne « là où j'en suis, prochaine action de 10 minutes » écrite par l'auteur dans le journal (c'est ce que la reprise de 4.1 affichera). **[déduction]**
- **La motivation de portfolio n'est pas un défaut en soi** : chez les contributeurs, un motif de carrière au départ devient souvent intrinsèque. Ce qui nuit, d'après Deci 1999, c'est une récompense **annoncée et liée à chaque tâche**. Le portfolio est un résultat lointain du projet entier, pas le prix d'une quête. Voir 4.6.
- **Usage direct (own-use)** : les contributeurs qui ont commencé parce qu'ils utilisaient le logiciel passent souvent à l'apprentissage ou au plaisir (Gerosa, flux de migration). Pour fire2, utiliser réellement le projet (lancer un vrai agent dedans) est une source de motivation interne qu'aucun point ne remplace : prévoir une quête « usage réel » par étape (par exemple lancer le travail d'un agent de développement dans une sandbox de l'étape). **[déduction]**

## 3. Les effets, un par un

### 3.1 Gamification : effets moyens [lu]

**Hamari, Koivisto & Sarsa 2014** (HICSS) : revue de 24 études empiriques. Conclusion : effets en majorité positifs mais « greatly dependent on the context » et sur l'utilisateur. Seules **deux études** sur les 24 trouvent tous les tests positifs. Les auteurs relèvent des durées d'expérience « very short (novelty might have skewed the test subjects' experiences) » et un manque de contrôles. Ils notent aussi que retirer la gamification peut nuire à ceux qui y adhéraient, par aversion à la perte de points et badges déjà gagnés. [PDF lu](https://www.lescahiersdelinnovation.com/wp-content/uploads/2019/06/2014-hamari_et_al-does_gamification_work.pdf). **[lu en partie]**

**Sailer & Homner 2020** (Educational Psychology Review, 32, 77-112) : méta-analyse, résultats tirés du texte intégral. [PDF lu](https://opus.bibliothek.uni-augsburg.de/opus4/files/109056/109056.pdf). **[lu en partie]**

| Résultat | Ensemble des études | Sous-ensemble à forte rigueur (expérimental ou quasi-expérimental avec pré/post) |
|---|---|---|
| Cognitif | g = 0,49 [0,30 ; 0,69], k = 19, I² = 72 % | g = 0,42 [0,14 ; 0,68], k = 9 : tient |
| Motivationnel | g = 0,36 [0,18 ; 0,54], k = 16, I² = 75 % | g = 0,22 [-0,11 ; 0,56], k = 7 : **non significatif** |
| Comportemental | g = 0,25 [0,04 ; 0,46], k = 9, I² = 64 % | g = 0,27 [-0,16 ; 0,70], k = 5 : **non significatif** |

Points à retenir, tous dans l'article :
- Les résultats « comportementaux » sont presque tous des **données de processus mesurées pendant l'intervention** (nombre de tâches faites, temps passé). Les auteurs avertissent qu'ils sont en partie **confondus avec l'intervention** : le jeu augmente peut-être surtout l'effort mesuré dans le jeu, pas l'apprentissage hors jeu.
- La **fiction de jeu** (récit) aide le comportemental (écart significatif, Q(1) = 5,45), mais pas le cognitif ni le motivationnel ; les études avec fiction utilisent moins souvent des plans expérimentaux (confusion possible).
- **Compétition combinée à de la collaboration** fait mieux que la compétition seule ; la compétition seule peut être « problematic » pour certains apprenants.
- La durée (de 1 jour à six mois) ne modifie pas l'effet cognitif et comportemental ; pour la motivation, les interventions de plus d'un mois à six mois ont un effet plus grand (g = 0,58, k = 3) que celles d'un jour au plus (g = 0,36, non significatif, k = 3) : trois études par groupe seulement. Un seul article avait un post-test différé, donc **on ne sait pas si les effets durent après l'arrêt**. Les études du méta-corpus sont des cours (écoles, universités), pas des projets personnels.

Qualité : bonne méthode (biais de publication testé, sous-ensembles de rigueur), mais forte hétérogénéité, et peu de petites études rigoureuses. **[déduction]** : la gamification « marche un peu en moyenne » ; ce qui compte, c'est la conception.

### 3.2 Quand la gamification nuit

**Hanus & Fox 2015** (Computers & Education, 80, 152-161) [résumé + synthèse UCLA] : deux sections d'un même cours (16 semaines, environ 71 étudiants d'après la notice de la revue), l'une avec classement et badges. La section gamifiée a rapporté **moins de motivation, de satisfaction et d'« empowerment »** au fil du semestre, et de **moins bonnes notes à l'examen final**, via la baisse de motivation intrinsèque. Sources : [notice](https://www.doi.org/10.1016/j.compedu.2014.08.019) et la synthèse du centre de l'UCLA que j'ai lue : [gamil.pdf](https://www.smhp.psych.ucla.edu/pdfdocs/gamil.pdf). **[résumé]** Deux réserves : un corrigendum a été publié en 2018 (Computers & Education 127, p. 298 ; je n'ai pas lu ce qu'il change) ; les badges étaient **obligatoires**, donc l'autonomie était supprimée. **[incertain]** sur les valeurs exactes.

**Mekler et al. 2017** (Computers in Human Behavior, 71, 525-534), cité dans la même synthèse UCLA [résumé] : dans une tâche d'annotation d'images, points, niveaux et classement n'ont **pas augmenté** la motivation intrinsèque ni la compétence perçue, mais ont augmenté la **quantité** produite. Les éléments ont fonctionné comme des incitations extrinsèques. Les auteurs expliquent le manque de compétence perçue par un retour qui ne disait pas ce qui était « bien ».

Ce que ça implique : points, niveaux et classements augmentent le **volume**, pas l'intérêt. Pour un projet où la qualité compte (un snapshot qui restaure vraiment), le volume est le mauvais objectif. L'XP doit donc être attaché à des **preuves de qualité** (le test passe, la mesure est faite), pas à une quantité.

Ce que ça interdit : classement, points par quantité, badges obligatoires.

### 3.3 Effet de nouveauté [résumé]

**Rodrigues et al. 2022** (International Journal of Educational Technology in Higher Education, 19) : 14 semaines, N = 756, cours d'informatique de première année (CS1), plan quasi-expérimental 2 x 7 (gamifié ou non, sept moments). L'impact suit une courbe **en U** : l'effet commence à baisser après quatre semaines, baisse pendant deux à six semaines, puis **remonte entre la 6e et la 10e semaine en récupérant en partie** (« familiarization effect »). Source : résumé de l'article via [Crossref](https://api.crossref.org/works/10.1186/s41239-021-00314-6), texte intégral non lu. **[résumé]** Les mesures sont des **données de comportement dans le système** (nombre d'essais, temps d'usage, accès), pas de la motivation déclarée. Une seule étude, un seul contexte, avec un dispositif (fiction, compétition-collaboration) différent du jeu visé : **[incertain]**.

Hamari 2014 le dit aussi : plusieurs études suggèrent que les gains ne sont pas durables et peuvent venir d'une nouveauté. **[lu]**

Implication : prévoir que l'attrait du jeu **baissera au bout de quelques semaines** et que ce n'est pas un échec. Le jeu ne doit pas dépendre de la nouveauté ; c'est le projet qui doit porter l'intérêt. Ajouter des petites choses nouvelles tous les mois est une rustine ; la bonne réponse est que le jeu **se fasse oublier** quand il ne sert pas.

Ce que ça interdit : mécaniques dont le plaisir vient surtout du jouet (animations, collections) et qui ne servent à rien dans le projet.

### 3.4 Principe du progrès (Amabile) [secondaire]

**Amabile & Kramer** (2011, *The Progress Principle* ; article HBR 2011) : 238 professionnels, environ 12 000 entrées de journal (11 637 selon une notice de jeu de données). Les jours où les gens ont senti qu'ils avançaient dans un travail qui a du sens, y compris par une petite victoire, leurs émotions, leur envie de bien faire et leur perception de l'environnement sont meilleures. Les revers ont un effet négatif « deux à trois fois plus fort » que le progrès n'a d'effet positif (page HBS, relue ; 238 employés de sept entreprises, environ 12 000 journaux, projets de jusqu'à neuf mois). Sources : [Harvard Business School, Working Knowledge](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity), [notice du jeu de données](https://dx.doi.org/10.7910/DVN/25463). **[secondaire]** : la page HBS résume le livre, je n'ai pas lu le livre ni l'article. Étude **d'observation** sur des équipes d'entreprise, pas expérimentale.

Implication, la plus forte du document : **chaque session, même de 1 h, doit pouvoir se terminer sur un progrès visible**. D'où les tâches de 1 à 2 h avec une preuve, et une carte qui montre ce qui a été fait. Le revers pèse plus que le progrès : **ne jamais afficher un échec comme un manque** (pas de barre qui recule, pas de « 0 aujourd'hui »).

Ce que ça interdit : tâches de plus de 2 h sans jalon intermédiaire ; affichages négatifs des jours sans activité.

### 3.5 Gradient vers le but et progrès offert

**Kivetz, Urminsky & Zheng 2006** (Journal of Marketing Research, 43, 39-58) [lu en partie]. Terrain : programme de fidélité d'un café (« achète dix cafés, le onzième est offert »). Les membres achètent plus vite à mesure qu'ils approchent de la récompense (intervalles entre achats réduits de 20 %, soit 0,7 jour en moyenne) ; une carte à 12 cases dont 2 « bonus » déjà tamponnés est finie plus vite qu'une carte ordinaire à 10 cases (résumé de l'article). Surtout : après avoir touché la récompense, les clients **ralentissent** (« postreward resetting »). [PDF lu](https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf). **[mesure tierce]**

**Nunes & Drèze 2006** (Journal of Consumer Research, 32, 504-512) [secondaire] : le « progrès offert » (cartes avec cases déjà remplies) augmente la persévérance. Plan de l'expérience, confirmé par une page de synthèse que j'ai ouverte ([Knowledge at Wharton](https://knowledge.wharton.upenn.edu/podcast/knowledge-at-wharton-podcast/the-lowdown-on-customer-loyalty-programs-which-are-the-most-effective-and-why/)) : 300 clients d'un lavage de voitures reçoivent une carte, soit 8 tampons à remplir, soit 10 tampons dont 2 déjà posés : le même travail (8 visites payées), présenté comme « 2 sur 10 déjà faits ». Les chiffres **34 % contre 19 %** de cartes terminées sortent de plusieurs pages de synthèse, mais ni cette page ni les autres que j'ai pu ouvrir ne les donnent, et le PDF de l'article (hébergé par USC) renvoie une erreur 404 depuis cette machine : **[incertain]**, ordre de grandeur plausible, à ne pas citer comme chiffre ferme. L'effet est celui d'une **fraction** du but déjà faite, pas de la valeur de l'avance (selon les mêmes synthèses).

Qualité : effets réels mais mesurés sur **des achats**, pas sur du travail créatif. La récompense y est annoncée et tangible (un café), ce qui est le cas que Deci 1999 déconseille pour la motivation intrinsèque. **[déduction]** : on peut utiliser le gradient comme **information de position** (« 4 quêtes sur 6 pour la démo réseau ») sans en faire un levier de pression.

Implications :
- Une jauge de progrès par étape (démo) est plausible : le gradient vers le but est observé chez des clients qui achètent vers une récompense annoncée, mais c'est une étude de terrain de programmes de fidélité ; rien ne dit qu'il vaut pour du travail créatif. **[incertain]**
- **Le ralentissement après la récompense** est un danger pour un projet long : après une grosse démo, on est tenté de s'arrêter. Chaque étape doit finir en **ouvrant la suivante** (une première quête « facile » visible).
- Le progrès offert : la carte peut montrer les prérequis déjà acquis (« tu as déjà lu l'architecture de fire2 : 1/5 fait »), à condition que ce soit **vrai**.

Ce que ça interdit : fausses cases pré-remplies, barre de progression truquée, récompense finale unique après des mois.

### 3.6 Plans si-alors (implementation intentions) [lu en partie]

Gollwitzer & Sheeran 2006 (Advances in Experimental Social Psychology, 38, 69-119) : **94 tests indépendants, plus de 8 000 participants, d = 0,65** sur l'atteinte du but, en plus de l'intention seule. Chiffre vérifié dans la reprise du chapitre de Parks-Stamm et Gollwitzer (2009), que j'ai lu ([PDF Konstanz](https://kops.uni-konstanz.de/server/api/core/bitstreams/eb48c8cf-7855-478e-90ec-1ea6d44f8252/content)), qui cite aussi un d = 0,54 pour l'oubli d'agir. **[mesure tierce]** Le même chapitre liste des **coûts** : les plans si-alors rendent plus difficile de repérer d'autres occasions utiles, et peuvent nuire à d'autres buts menés en parallèle.

**Réserve de taille** : d = 0,65 est le chiffre de 2006. Les travaux plus récents donnent moins :
- Bélanger-Gravel 2013 : g = 0,31 pour l'activité physique (cité par un article secondaire, non vérifié à la source).
- Melum & Martiny-Huenger 2026 ([Int. J. Behav. Nutr. Phys. Act. 23, art. 51](https://link.springer.com/article/10.1186/s12966-026-01915-y), ouvert) : plans si-alors « au sens strict » pour manger plus de fruits et légumes, 12 comparaisons, différence moyenne de **0,29 portion par jour** [IC 95 % 0,11 ; 0,48], soit 0,20 en taille d'effet standardisée. **[mesure tierce]**
- Le même article résume les travaux précédents par des effets de 0,51, 0,33 et 0,26, ce dernier ramené à **0,12 après correction du biais de publication**. Cette valeur vient d'une méta-analyse antérieure que l'article cite : **[secondaire]**.
- Je n'ai trouvé **aucune méta-analyse bayésienne** (type RoBMA) des plans si-alors.

Lecture : prendre « petit, entre 0,1 et 0,3 une fois le biais corrigé » plutôt que 0,65, et seulement pour un **comportement ponctuel** (passer un examen, aller à un rendez-vous), pas un projet de plusieurs mois. Attention aux unités : 0,29 est une différence en portions par jour, les autres valeurs sont des tailles d'effet standardisées. Les effets antérieurs incluaient des formes de planification qui ne sont pas des plans si-alors au sens strict.

Implication : à l'ouverture d'une quête, proposer (sans l'imposer) d'écrire **« Si [moment précis], alors [première action de 10 minutes] »**, par exemple « Si je me mets au bureau mardi soir, alors j'ouvre `docs/ARCHITECTURE.md` et je lance le test réseau ». C'est une aide, pas une obligation, et l'XP ne dépend pas de l'avoir rempli. Les personnes qui n'ont pas de créneau fixe ne sont pas pénalisées.

Ce que ça interdit : rendre le plan obligatoire, ou le noter ; rappels automatiques insistants.

### 3.7 Effet nouveau départ (fresh start) [lu en partie]

**Dai, Milkman & Riis 2014** (Management Science) : trois études d'archives ; les recherches « diet », les visites en salle de sport et les engagements d'objectifs augmentent après des repères temporels (début de semaine, de mois, d'année, de semestre, anniversaire). Exemples cités dans l'article : les recherches de « diet » augmentent de 14,4 % en début de semaine, 3,7 % en début de mois, 82,1 % en début d'année ; les visites en salle de sport montent de 33,4 % en début de semaine, 14,4 % en début de mois, 47,1 % en début de semestre. [PDF lu](https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf). **[mesure tierce]** Études **observationnelles**.

**Dai, Milkman & Riis 2015** (Psychological Science) : cinq **expériences** en laboratoire. Rappeler un repère qui marque un nouveau début augmente l'intention de lancer un objectif, en partie parce qu'il sépare du « moi passé imparfait ». [PDF lu en partie](https://anderson-review.ucla.edu/wp-content/uploads/2021/03/Dai-Milkman-Riis_2015_TemporalLandmarks_APS_0956797615605818.pdf). **[mesure tierce]** Ce sont des **intentions** déclarées, pas des actes.

Qualité : effet réel et assez bien établi pour l'**initiation**, plus faible pour la persistance. Implication directe pour la pause : **un retour après trois semaines est un nouveau départ**, à traiter comme tel (voir 4.1).

### 3.8 Autocompassion et reprise après un raté [lu en partie + résumé]

**Breines & Chen 2012** (PSPB, 38, 1133) : quatre expériences, trois sur des étudiants de licence (69 à 103 inscrits) et la dernière sur 78 adultes en ligne. Après un échec ou une faute, les personnes invitées à se traiter avec bienveillance ont montré **plus** de motivation à s'améliorer (et plus de temps passé à réviser pour un test suivant dans l'une des études : 33 % de plus d'après un article de presse que je n'ai pas vérifié) que celles à qui on a renforcé l'estime de soi ou qui ont reçu une distraction. [PDF lu en partie](https://static1.squarespace.com/static/50f6f441e4b08191027c661d/t/51663d46e4b060cd9194ed75/1365654854068/Breines+&+Chen+2012+PSPB.pdf). **[mesure tierce]** Échantillons petits, tâches courtes. **[incertain]** pour des mois de travail. Le « 33 % » de la presse est **vérifié et précisé** dans l'expérience 3 (103 étudiants de licence inscrits, 86 gardés, test d'antonymes difficile en laboratoire puis temps de révision pour un second test ; aucun participant n'a deviné l'hypothèse) : 306,5 s en autocompassion (n = 29), 229,9 s avec renforcement de l'estime (n = 27), 203,2 s sans intervention (n = 30) ; F(2, 83) = 3,12, p < 0,05. 306,5 / 229,9 donne bien +33 %, mais **ce contraste-là est seulement marginal** (p = 0,085) ; contre « sans intervention » (+51 %), il est significatif (p < 0,05). Le score au second test ne diffère pas entre les groupes (p > 0,6). Donc : un effet sur le **temps de travail**, pas sur le résultat. L'écart-type est grand (237 s pour 306,5 s dans le groupe d'autocompassion).

**Sirois, Kitner & Hirsch 2015** (Health Psychology) : méta-analyse de 15 échantillons (N = 3 252) ; corrélation moyenne r = 0,25 entre autocompassion et comportements de santé. [PubMed](https://pubmed.ncbi.nlm.nih.gov/25243717/) **[résumé]** ; corrélation, donc pas de causalité démontrée.

**Effet « what-the-hell » (Polivy & Herman) et effet de violation d'abstinence (Marlatt)** [secondaire] : après un écart, certaines personnes abandonnent complètement. Je n'ai pas trouvé de revue solide ; les synthèses disent que la preuve est moins solide que la renommée du terme. **[incertain]**

Implication : après une longue pause, le premier message du jeu doit **normaliser** (« les pauses sont normales ; voici où tu en étais ; voici une première quête de 20 minutes »), jamais punir ni culpabiliser. Le raté (un test qui échoue, une quête abandonnée) doit être un état **neutre**.

### 3.9 Séries (streaks) [résumé]

**Silverman & Barasch 2023** (Journal of Consumer Research, 49 (6), 1095-1117), sept études : quand une série d'au moins trois répétitions est affichée comme **intacte**, les gens répètent plus le comportement que quand la même série est affichée comme **cassée**. L'effet porte sur l'**affichage** dans le journal, non sur ce que la personne a fait. Il est plus fort quand on se blâme soi-même de la rupture, et plus faible quand on peut **réparer** la série. Sources : [résumé de l'éditeur](https://academic.oup.com/jcr/article/49/6/1095/6590889), dont j'ai relu le texte exact par [Crossref](https://api.crossref.org/works/10.1093/jcr/ucac029) ; je n'ai pas eu le corps de l'article. **[résumé]** Les chiffres « 66 % contre 58 % » que ce document citait avant cette relecture (étude d'appli de sport) **ne se retrouvent dans aucune des sources que j'ai ouvertes** (résumé de l'éditeur, page de l'université du Delaware, Psychology Today illisible depuis ici) : je les retire. Deux nuances importantes tirées du résumé lui-même : l'effet dépend de la **façon dont le journal représente** le comportement, indépendamment de ce que la personne a fait ; et les auteurs concluent qu'une entreprise peut mettre les séries en avant « sans subir de coût » (baisse d'engagement ou abandon) quand elles se rompent. Je n'ai donc **aucune preuve que la rupture d'une série fasse abandonner** : **[incertain]**, et le résumé ne le soutient pas. La décision « pas de série » repose alors sur la théorie (introjection, 2.2 ; but « maintenir la chaîne » à la place du but réel) et sur le coût d'une pause normale, pas sur un abandon mesuré.

Lecture : les séries **marchent à court terme** (tant qu'elles sont intactes) et fabriquent une **perte** à la rupture, qui est précisément le moment où le joueur est le plus fragile. Pour un projet de plusieurs mois avec des pauses normales (examens, travail, vacances), c'est mal adapté. **[déduction]**

Décision : **pas de série**. Si on veut montrer la régularité, afficher un **historique de jours actifs** sans chaîne, sans comptage consécutif, sans réinitialisation (voir principe P4).

### 3.10 Engagement social [lu en partie]

Sailer & Homner 2020 : la combinaison compétition + collaboration est meilleure que la compétition seule ; la compétition entre personnes de niveaux très différents peut être « unattainable » pour les moins forts. Hamari 2014 (via les études IBM Beehive) : certains utilisateurs veulent être en haut du classement, pour d'autres il suffit d'y apparaître, d'où des comportements distincts. Nicholson 2013 (cité dans la synthèse UCLA) : classement et points ont découragé les étudiants, surtout ceux du bas du tableau ; à six semaines, tous sauf celui qui était en tête ont voté pour remplacer le système par un autre, moins rigide et plus collaboratif. **[résumé]**

Implication : pas de classement. La dimension sociale reste **facultative et sans comparaison** : exporter son progrès pour le montrer à quelqu'un, une page « ce que j'ai démontré » partageable. Détail en 4.3.

### 3.11 Flow : équilibre défi-compétence [résumé]

**Fong, Zaleski & Leach 2015** : méta-analyse de 28 études ; le lien entre équilibre défi-compétence et flow est modéré, et plus faible avec la motivation intrinsèque. Source : [fiche de l'Institute of Coaching](https://instituteofcoaching.org/resources/challenge%E2%80%93skill-balance-and-antecedents-flow-meta-analytic-investigation) ; je n'ai pas lu l'article. **[secondaire]** Revue : *Journal of Positive Psychology* (mise en ligne en 2014, citée 2015 par les travaux suivants ; plusieurs notices concordent). Je n'ai trouvé **aucune valeur chiffrée** de la corrélation dans les pages ouvertes : ne pas en citer.

Implication : une quête doit être **un cran au-dessus** de ce que la personne sait déjà faire. Le jeu ne peut pas mesurer ça ; il peut proposer **trois tailles par étape** (échauffement, cœur, défi), avec une preuve claire pour chacune, et laisser choisir. Il ne faut pas garder une quête de 1 à 2 h « cachée » derrière quinze prérequis : trop de difficulté, pas de flow.

### 3.12 Estime de compétence [secondaire]

Stajkovic & Luthans 1998 (Psychological Bulletin, 124 (2), 240-261) : corrélation pondérée de 0,38 entre auto-efficacité et performance au travail (114 études, k = 157, N = 21 616 d'après une notice). Une méta-analyse de 2007 (PubMed 17227155) trouve que la part propre de l'auto-efficacité est petite une fois contrôlées la personnalité, l'intelligence et l'expérience. Sources : [notice 1](https://acnpsearch.tweb-dev.unibo.it/singlejournalindex/57689085), [PubMed 17227155](https://pubmed.ncbi.nlm.nih.gov/17227155/). **[secondaire]** Le r = 0,38 est confirmé par une seconde notice (celle d'un diaporama donne N = 21 626 au lieu de 21 616 : dix de différence, sans conséquence). Le « +28 % de performance » de ce diaporama est une conversion que je n'ai pas pu vérifier. Corrélation, causalité bidirectionnelle probable.

Implication : voir ses propres réussites passées (un « journal des preuves ») nourrit la croyance « je peux le faire ». C'est utile le jour où la quête « snapshots » fait peur. À faire : afficher à côté d'une quête difficile **une preuve déjà validée qui a demandé le même type d'effort**. Pas de promesse causale.

### 3.13 Effet IKEA [résumé]

Norton, Mochon & Ariely 2012 (Journal of Consumer Psychology, 22 (3), 453-460) : les gens valorisent plus ce qu'ils ont assemblé eux-mêmes, **à condition d'avoir réussi** ; démonter ou ne pas finir ne l'augmente pas. Quatre études, boîtes IKEA, origami, Lego. Source : manuscrit à [Harvard DASH](https://dash.harvard.edu/handle/1/12136084) (non lu en entier). **[résumé]**

Ce que l'étude mesure : la **valeur accordée** à l'objet (prix qu'on accepte de payer), pas l'envie de continuer ni l'apprentissage. **[déduction]** : le transfert à la motivation de coder est une hypothèse. Autre condition à retenir : l'effet disparaît quand la tâche **échoue ou n'est pas terminée**. Une quête sans solution et sans indices, qui finit en échec, ne produit donc pas l'effet.

Implication : ne pas fournir de « correction » prête à copier est cohérent avec la consigne du projet (l'auteur code les snapshots lui-même), mais l'effet IKEA n'en est pas la preuve. La quête donne **un critère de réussite** et des indices gradués, pour que la tâche aboutisse.

### 3.14 Récompenses variables [secondaire]

Le mécanisme (récompenses aléatoires, rythme variable) est celui des jeux de hasard. Zendle & Cairns 2018 (PLOS ONE) trouvent un lien entre dépenses en « loot boxes » et gravité du jeu problématique (η² = 0,054 en 2018, n = 7 422, lu dans l'article ; η² = 0,004 pour les autres achats dans le jeu ; réplication de 2019 : η² = 0,051) ; sens de la causalité incertain, selon les auteurs. Ces études portent sur des **achats d'argent réel** : le transfert à des récompenses aléatoires sans argent est une analogie, pas un résultat. [réplication](https://pure.york.ac.uk/portal/en/publications/loot-boxes-are-again-linked-to-problem-gambling-results-of-a-repl/). **[secondaire]** Je n'ai pas trouvé d'étude qui compare récompenses variables et fixes pour la motivation à long terme d'un travail.

Décision : **aucune récompense aléatoire**. Pour un public d'apprenti qui tient à son temps libre, une mécanique conçue pour faire revenir est un risque sans bénéfice démontré. **[déduction]**

### 3.15 Bloqué sur une quête trop dure : aide, exemples travaillés, inversion d'expertise

Question : combien d'aide, quand, et que faire pour que la personne n'abandonne pas ? L'échelle d'indices (niveaux 0 à 4, jamais la solution des snapshots) est déjà définie dans [72-jeu-apprendre.md, 3.3](72-jeu-apprendre.md), et les abus d'indices dans 1.2 du même fichier ; je ne les répète pas. Ici : ce que la recherche dit du **dosage**.

| Source | Résultat | Qualité |
|---|---|---|
| Tetzlaff, Simonsmeier, Peters & Brod 2025 (Learning and Instruction 98, 102142) : méta-analyse de l'**effet d'inversion d'expertise**, 60 études, 176 effets, 5 924 participants | Les apprenants **peu expérimentés** apprennent mieux avec **beaucoup d'aide** (d = 0,505, IC 95 % [0,260 ; 0,750], I² = 91 %). Les apprenants **expérimentés** apprennent mieux avec **peu d'aide** (d = −0,428). L'effet est **asymétrique** : donner de l'aide à un débutant rapporte plus que la retirer à un expert n'enlève ; les auteurs en tirent : « en cas de doute, **donner** l'aide plutôt que la retenir ». Pas de biais de publication détecté (Egger non significatif). L'effet est moins net pour les jeunes élèves, les lettres et langues. [PDF lu en partie](https://d-nb.info/1398457086/34) | **[mesure tierce]**, méta-analyse récente et ouverte. Hétérogénéité très forte ; apprentissage scolaire et universitaire de tâches courtes, pas un projet de plusieurs mois. |
| Sinha & Kapur 2021 (Review of Educational Research 91 (5), 761-798) : essayer d'abord, expliquer ensuite (« échec productif ») contre expliquer d'abord, 53 études, 166 comparaisons | g = 0,36 [0,20 ; 0,51] en faveur d'essayer d'abord ; plus fort quand le dispositif suit fidèlement les principes de l'échec productif (g de 0,37 à 0,58). Un chiffre corrigé du biais de publication (g = 0,87) circule : il dépend du modèle de correction. Dans le dispositif de Kapur (2012, Instructional Science, élèves de neuvième année américaine sur la variance), l'essai est toujours suivi d'une instruction : l'étude ne teste pas l'essai sans explication. Les méta-analyses comparent « essayer puis expliquer » à « expliquer puis essayer », jamais à « essayer sans expliquer ». Que l'explication soit nécessaire est donc une **déduction** (je n'ai pas pu relire le résumé de 2012, la page de l'éditeur est tronquée). [notice via recherche web](https://www.research-collection.ethz.ch/entities/publication/087241d3-ca0e-469e-a7f3-df9c122e2585) | **[résumé]**, je n'ai pas lu l'article. Mathématiques et sciences, élèves ; pour les élèves de la 2e à la 5e année (environ 7 à 11 ans) et les compétences générales, les effets vont dans l'autre sens (résumé lu via Crossref). Ces études comparent deux ordres, essai puis explication contre explication puis essai : elles ne disent pas qu'un débutant doit s'en sortir sans aide. |
| An, Mehrvarz, Stamper & McLaren 2026 (LAK 2026) : 999 élèves de mathématiques (décimaux, tuteur intelligent Decimal Point), trois semestres, sur 1 370 inscrits | Demander un indice **avant toute tentative** et lire les indices trop vite (vitesse de lecture estimée à quatre mots par seconde) sont associés à moins de progrès, après contrôle des connaissances préalables. Les auteurs proposent, comme **piste à étudier**, de **retarder l'indice qui donne la réponse** plutôt que de supprimer les indices ; ils ne l'ont pas testée. [PDF lu en partie](https://www.cs.cmu.edu/afs/cs.cmu.edu/Web/People/bmclaren/pubs/AnEtAl-RevisitingTheHintButton-LAK2026.pdf) | **[mesure tierce]**, corrélationnel, mathématiques scolaires (« K-12 », niveau exact non relevé). Les auteurs rappellent que réguler le **moment** de l'aide n'améliore pas forcément l'apprentissage hors du système (conformité, pas compréhension), et que certains bons élèves lisent la solution comme un exemple résolu. |

Lecture pour fire2 **[déduction]**, aucune de ces études ne portant sur un adulte qui construit un système :
- **L'aide n'est pas un défaut de conception.** Je suppose (hypothèse, à confirmer par l'auteur) qu'il est expérimenté en Go et débutant en snapshots, réseau de VM et Firecracker : sur ces sujets il est du côté « peu expérimenté », où l'aide fait gagner. Retenir les indices « pour qu'il se débrouille » n'a de preuve que pour des experts. La règle de 72 (niveau 3 comme plafond pour les snapshots) protège la consigne du projet (il code lui-même), pas l'apprentissage ; il faut donc que les niveaux 1 à 3 soient **riches** (notions, cartes, questions de structure), et qu'un exemple d'un **autre** système soit toujours disponible en lecture (le niveau 4 du réseau).
- **L'échec n'a de valeur que suivi d'une explication** (Kapur) et l'effet IKEA exige une tâche **aboutie** (3.13). Une quête mise de côté sans suite fabrique exactement le cas sans effet. Donc **toute quête abandonnée ou parquée affiche la fiche de notion associée**, en lecture, sans XP ni message d'échec : c'est la phase « explication » qui manquait.
- **Pas de verrou d'indice lié à l'XP ni au temps.** Les corrélations d'An et al. portent sur des indices demandés sans essai. Une règle douce suffit : avant l'indice 2 ou plus, une case facultative « ce que j'ai essayé » (une ligne, 30 secondes). Elle n'est ni obligatoire ni notée (autonomie). **[déduction]** **Écart à résoudre avec [72-jeu-apprendre.md](72-jeu-apprendre.md)** : ses règles 1 à 3 rendent obligatoires une hypothèse écrite avant tout indice, une tentative de 20 à 30 minutes et une attente de 10 minutes par niveau. Je n'ai trouvé de preuve ni pour ni contre ces verrous chez un adulte ; ils contredisent « pas de verrou lié au temps » ci-dessus. Il faut choisir une version avant d'écrire `ROADMAP.md` : ma recommandation est la version douce (facultative), pour l'autonomie, les verrous obligatoires étant réservés à ce que l'auteur décide lui-même.
- **Sorties sans perte quand ça bloque**, dans cet ordre : (1) l'indice suivant ; (2) une **version plus petite** de la même quête (échauffement) ; (3) **parquer** la quête (état neutre, rien ne se perd, 4.1) ; (4) lire l'explication de la notion ; (5) poser la question à quelqu'un (issue, forum) : le jeu n'y met pas d'XP, mais la quête propose le lien.
- **Combien de temps avant d'agir ?** Je n'ai trouvé **aucune étude** qui donne un délai pour un développeur bloqué sur un système. Le seul repère solide est qualitatif (essayer avant de demander, Kapur ; An et al.). Le seuil est donc un **réglage de l'auteur**, à fixer dans son journal et à réviser (4.7) ; un point de départ est le gabarit de 72 (une quête de 1 à 2 h : si 45 minutes passent sans qu'une observation nouvelle apparaisse, prendre l'indice suivant ; 72 donne 20 à 30 minutes avant le premier indice, à harmoniser). **[déduction]**, valeur d'essai.
- **Retrait progressif.** Quand deux quêtes d'une même famille sont validées, la troisième cache ses indices par défaut (un clic les ouvre). C'est l'application directe de l'inversion d'expertise : l'aide baisse quand la compétence monte. L'idée de « fading » (passer de l'exemple résolu à l'exercice) est décrite par Renkl et Atkinson ; je ne l'ai lue que dans des synthèses : **[secondaire]**.
- **Frustration** : Kapur lui-même note que la frustration fait partie des tâches difficiles et recommande de dire que c'est normal ; je n'ai trouvé **aucune mesure** d'un effet de l'échec productif sur la confiance. Un texte « c'est une quête difficile, buter est attendu » est donc gratuit, mais son effet est **[incertain]**.

Ce que ça interdit : un indice qui coûte de l'XP ; un compte d'indices utilisés affiché comme score ; une quête sans sortie (ni indice, ni petite version, ni mise de côté).

## 4. Les cas particuliers

### 4.1 La pause sans punition (retour après trois semaines)

Ce que disent les sources :
- Les pauses sont normales et le jeu ne doit pas les coder comme un échec (Deci 1999, Ryan & Deci 2020 : culpabilité = motivation de moindre qualité).
- Le retour est un **nouveau départ** (Dai 2014, 2015 : un repère « nouveau début » augmente les intentions de relancer).
- Une série **affichée comme cassée** réduit l'engagement suivant dans les expériences de Silverman & Barasch 2023 (l'abandon, lui, n'est pas démontré), et une pause normale casserait toute série : il n'y en a donc pas.
- L'autocompassion après un raté soutient la motivation (Breines & Chen 2012, petit échantillon).
- Les plans si-alors réduisent l'oubli d'agir (d = 0,54) : on y aide au retour.
- Le gradient vers le but ralentit **après** la récompense (Kivetz 2006) : une pause après une démo est normale.

Le flux de retour que je propose (à implémenter, à tester) :

```
ouverture du jeu
   |
   v
jours depuis la dernière preuve ?
   |-- < 14 jours ------------> écran normal (carte, prochaine quête)
   |
   '-- >= 14 jours ------------> écran « Bon retour »
          1. résumé de ce qui est acquis (liste des preuves, dates)
          2. « le projet a bougé » : rappel de la version et du point de départ
          3. choix : [reprendre là où j'en étais] [une quête de 20 min]
                     [changer d'étape] [ne rien faire]
          4. proposition d'un plan si-alors (facultatif)
          5. aucune perte : XP, niveaux, quêtes ouvertes intacts
```

Règles : les seuils de temps ne changent **ni l'XP, ni les quêtes, ni les titres**. Pas de message du type « tu nous as manqué ». Pas de notification : le jeu n'envoie rien, il est hors ligne. Le texte de bienvenue est le même après 15 jours ou après 6 mois.

Test de réussite : un joueur dont la dernière preuve date de 90 jours retrouve exactement le même état (XP, quêtes, cartes) qu'avant la pause et voit un message qui ne contient ni durée en rouge, ni mot de perte. Les deux sous-sections suivantes disent comment on le vérifie sans casser P3 et sans tomber dans les faux positifs.

#### Ce que le jeu a le droit de faire avec l'horloge

Un conflit apparent : P3 interdit toute échéance, et l'écran de retour (P11) a besoin de savoir depuis combien de temps on est parti, donc de `Date`. On les concilie par une règle sur **ce que la date peut changer** :

- `Date` ne sert qu'à **choisir quel texte afficher en premier** (écran normal ou écran de retour). Elle ne change jamais l'XP, les quêtes ouvertes, les titres, les couleurs ni rien de ce qui est écrit dans la sauvegarde.
- `Date` apparaît à **un seul endroit** du fichier : une fonction `maintenant()`. Tout le reste reçoit l'heure en paramètre (`afficher(etat, maintenant)`). Test : `grep -n "Date" fire2-quest.html` ne donne que cette fonction ; le reçu se date en appelant `maintenant()`.
- Le **reçu** porte sa date comme un **fait** (chaîne ISO, jamais comparée à l'heure courante). La « dernière preuve » se **déduit des reçus** : le jeu n'enregistre pas « dernière ouverture ». Ouvrir le jeu n'écrit donc rien : c'est ce qui rend « l'état après 90 jours est identique » vrai par construction. Test : empreinte du contenu de `localStorage` avant et après une ouverture à T+90 jours : identique.
- Aucun texte ne contient de **durée relative** (« il y a 52 jours ») : on écrit des **dates absolues** (« dernière preuve : 3 novembre »). Cela évite aussi un calcul de durée dans l'interface.
- Cas limites à tester : horloge **avant** la dernière preuve (sauvegarde importée d'une autre machine) : écran normal, jamais de durée négative ; passage d'heure d'été ; fuseau horaire (une preuve à 23 h 50 UTC : fixer `timezoneId` dans le contexte du navigateur de test) ; seuil à 13 et 14 jours. Installer l'horloge **avant** `page.goto` pour que la page lise l'heure simulée dès le chargement (la doc le recommande aussi avant `pauseAt`).

Variante **sans `Date` du tout**, à considérer : afficher « Où j'en étais » (acquis, dernière entrée du journal, quête parquée, prochaine action de 10 minutes) **à chaque ouverture**, identique après un jour ou six mois. P3 devient trivial, mais on perd le « nouveau départ » automatique : l'effet de Dai et coll. repose sur un repère temporel, que le jeu ne peut pas reconnaître sans horloge. Compromis : un bouton « Repartir à neuf », que **l'auteur** déclenche quand il décide que c'est un nouveau départ (repère choisi, pas imposé). Je recommande les deux : l'horloge pour le texte d'accueil, le bouton pour le repère choisi. **[déduction]** : aucune étude ne compare un repère automatique et un repère choisi.

#### Écrire les messages sans mot négatif, sans faux positifs

Le test naïf (« aucun texte ne contient *perte*, *retard*, *manqué* ») échoue de deux façons.

- **Faux positifs** : « Rien n'est perdu » contient *perdu* mais rassure ; « essai échoué » est un **fait** sur une commande qui a échoué, et doit rester lisible. Un filtre aveugle forcerait à cacher des faits utiles. Remède : une table unique `TEXTES`, chaque chaîne rangée par écran, et le filtre ne s'applique qu'aux écrans **d'accueil, de retour, de pause et de quête parquée** ; le résultat d'une commande dans le journal en est exclu. Sur ces écrans, **aucune exception** : on écrit « Tout est là », pas « Rien n'est perdu » (la négation ne retire pas le mot ; si elle retire ou non le cadre de perte, je n'ai pas de source : **[incertain]**).
- **Faux négatifs** : des phrases sans mot négatif portent un reproche : « toujours pas », « enfin », « déjà », « encore », « seulement », « il reste », « depuis », un compteur bas (« 2/12 ») mis en tête d'écran. Le filtre contient donc aussi ces radicaux. Liste de départ **[déduction]** : `perd|perte|retard|manqu|rat[ée]|échou|abandon|oubli|rattrap|déjà|encore|toujours|enfin|seulement|reste|depuis|il y a \d|dois|faut`. Elle est trop large (`reste` attrape « rester » et « restera », `faut` attrape « défaut ») : à écrire avec des limites de mot (`\b`) et à essayer sur les vrais textes avant de la figer.

Trois tests, du plus mécanique au plus humain :
1. **Lint** de `TEXTES` sur les écrans listés ; une chaîne qui ne passe pas fait échouer le test, sans liste d'exceptions.
2. **Propriétés positives** de l'écran de retour : il contient au moins un acquis daté en absolu, **une seule** action proposée de 20 minutes ou moins, et l'option « ne rien faire » ; il ne contient aucun nombre de jours.
3. **Relecture à l'aveugle** : un lecteur frais (une personne ou un agent sans le contexte) lit les quatre textes et répond à « Un reproche s'y cache-t-il ? ». Une seule réponse oui fait réécrire. C'est un jugement humain ; aucune étude ne mesure l'effet de ces textes (voir Incertitudes), donc ce test détecte seulement les erreurs grossières.

L'état « essai échoué » ou « quête parquée » suit la règle de P12 : un texte qui décrit le fait (« Quête parquée le 3 novembre. La notion associée est ici. »).

### 4.2 Le risque que l'XP remplace l'intérêt (surjustification)

Le danger est documenté (Deci 1999 ; Hanus & Fox 2015 ; Mekler 2017). Trois façons pour le jeu de le faire en pratique :
1. le joueur choisit la quête qui donne le plus d'XP plutôt que celle qui l'intéresse ;
2. il fait des quêtes qui ne l'intéressent pas parce qu'elles « font monter » ;
3. il s'arrête quand le jeu devient ennuyeux alors que le projet l'intéresse encore (ou l'inverse).

Garde-fous de conception :
- **L'XP est strictement dérivé** de la progression dans le projet : chaque quête vaut selon sa taille déclarée (1 h = 1 point d'effort), pas selon un barème bonus. Pas de multiplicateur, pas de double XP, pas de quête « rentable ». Réserve : Mekler 2017 trouve que des points augmentent la **quantité** produite ; un XP proportionnel à la taille peut pousser à choisir les grosses quêtes ou à gonfler la taille. La taille est donc fixée par la roadmap, jamais par le joueur. **[déduction]**
- **L'XP ne débloque rien** : toutes les quêtes ouvertes par des prérequis du projet (les vrais, techniques) sont accessibles quelle que soit la quantité d'XP.
- **Le titre d'une quête dit ce qu'elle fait**, pas ce qu'elle rapporte.
- Le jeu montre la **valeur pour le projet** de chaque quête (« débloque la démo réseau »), jamais le gain d'XP en premier.
- Un **bouton « jouer sans XP »** : l'affichage de l'XP se masque d'un clic, la progression continue de s'enregistrer. Si le jeu reste utile ainsi, c'est que l'XP n'est pas porteur.
- Une **question trimestrielle** facultative : « Qu'est-ce qui t'a intéressé ce mois-ci ? » dont la réponse est visible dans le journal. Elle ramène l'attention vers le contenu.

### 4.3 Un seul joueur, pas de classement

Ce que les sources disent : le classement peut démotiver ceux du bas (Nicholson 2013 via UCLA), la compétition seule est moins efficace que le mixte (Sailer & Homner 2020), et le besoin de relation (SDT) peut se satisfaire autrement que par la comparaison. Un joueur qui est seul **n'a de toute façon personne à battre** ; la comparaison serait avec un fantôme (son passé).

Choix :
- **Pas de classement, pas de score global comparé**, pas de « top 10 ».
- Comparaison **avec soi** seulement quand elle aide : « tu as maintenant démontré 3 choses que tu ne savais pas faire en septembre ». Pas de « tu es plus lent que le mois dernier ».
- Relation : (a) le **journal de preuves** exportable en un fichier lisible, que l'auteur peut montrer à quelqu'un ; (b) une page « démo » par étape avec la commande à exécuter et la sortie attendue, utile à un lecteur du dépôt ; (c) **des liens vers des vraies personnes** : les quêtes ouvertes à la contribution (issues, discussions sur le dépôt) restent des choix libres, sans XP associé.
- Pas de faux « amis » ni de pseudo-adversaires simulés : mentir sur la présence de quelqu'un est une manipulation.

### 4.4 L'auto-déclaration des preuves (tricher contre soi)

Il n'y a pas d'arbitre. **Mazar, Amir & Ariely 2008** (Journal of Marketing Research, 45 (6), 633-644) [lu en partie] : les gens trichent « assez pour profiter, pas assez pour perdre leur image d'honnêteté » ; un **rappel moral** juste avant (les dix commandements) avait supprimé la triche dans l'expérience 1 (nombre de matrices déclarées résolues, quand on pouvait tricher : 4,2 après un rappel de livres contre 2,8 après les dix commandements, le niveau réel étant de 3,1 ; F(1, 225) = 5,24, p = 0,023). [PDF lu](https://dlab.epfl.ch/teaching/spring2020/cs727/papers/mazar2008dishonesty.pdf). **Cet effet ne s'est pas répliqué** : un rapport de réplication préenregistré (25 laboratoires, Verschuere et al. 2018, Advances in Methods and Practices in Psychological Science 1 (3), 299-317) ne trouve aucun effet (écart de 0,11 matrice dans le sens inverse de l'original, IC 95 % [-0,09 ; 0,31], 19 réplications, n = 4 674 ; résumé des résultats lu via [UvA](https://www.uva.nl/en/content/news/press-releases/2018/05/do-moral-reminders-really-reduce-cheating.html) et une recherche web, article non ouvert). **[mesure tierce]** Le rappel d'engagement n'a donc **aucune preuve** d'efficacité contre la triche. Ces expériences portent sur des **gains d'argent** tirés d'un expérimentateur, pas sur un score qu'on se donne à soi-même.

Pour un jeu **sans gain réel** et sans spectateur, la tricherie n'a que deux coûts : elle ne sert à rien (le jeu ne donne rien de matériel), et elle ment à soi-même sur l'avancement du projet. Les garde-fous :
1. **La preuve est une commande reproductible, pas une case à cocher** : chaque quête indique la commande, la sortie attendue (ou la forme de la sortie), et ce qu'on doit coller dans le journal. Le jeu **ne peut pas** la vérifier (fichier hors ligne), mais le joueur peut la rejouer.
2. **Le coût d'une fausse déclaration est visible plus tard** : la quête suivante dépend de la précédente (si le réseau n'est pas réellement là, la quête snapshot ne marchera pas). Le projet est donc l'arbitre.
3. Un **rappel d'engagement** avant la validation : la phrase « J'ai exécuté la commande et obtenu cette sortie » à cocher, avec la sortie collée. Ce n'est qu'une aide à la précision : l'effet de rappel moral de Mazar ne s'est pas répliqué (voir plus haut), donc on ne compte pas dessus contre la triche. Le vrai garde-fou est le 1 et le 2.
4. **Aucune sanction** si le joueur retire une validation : un bouton « annuler cette preuve » retire l'XP de cette seule preuve (rien d'autre ne bouge), sans moquerie ni message d'alerte. Une honnêteté coûteuse produit de l'évitement.
5. Pas d'XP pour « j'ai lu » : seulement pour des **artefacts** (une sortie, un test, une mesure, un fichier).
6. Un **export horodaté** du journal (JSON) permet une revue plus tard, par soi ou par un tiers, mais n'est jamais exigé.

Limite : si le joueur veut tricher, il peut. **[déduction]** C'est acceptable : la seule personne trompée est lui, et le but du jeu est d'aider à avancer, pas de certifier.

### 4.5 Écrire une preuve qui tient pour du travail système (réseau, Firecracker, snapshots)

La section 4.4 traite de la **sincérité** de la preuve. Ici : sa **qualité**. Une preuve du genre « la commande affiche OK » est fragile pour du travail système : elle peut dépendre de la charge, du noyau, de la machine, de la présence de `/dev/kvm`. Une preuve fragile fait perdre la confiance dans le jeu, ce qui est pire que l'absence de preuve (compétence perçue, 2.2). Le format d'une tâche et les modèles de preuve (prédis puis mesure, écrire une valeur dans le guest puis la relire après restauration) sont dans [72-jeu-apprendre.md, 3 et 6](72-jeu-apprendre.md) ; je ne les répète pas. Ce qui suit vient du **code de fire2 et de Firecracker** et dit ce qu'une preuve doit contenir pour rester vérifiable.

**Ce que fire2 fait déjà** [code, commit `3ab2f45`] :

| Niveau | Ce qu'il faut | Comment c'est séparé dans le dépôt |
|---|---|---|
| T0 | Rien : une machine Go | `go test ./...` ([Makefile:7-10](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L7-L10)) |
| T1 | Docker (une base Postgres par scénario), pas de root ni de KVM : Firecracker est remplacé par de faux VM, le reste est le vrai code | balise `integration` : [test/divergence/CLAUDE.md:5 et :15](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L5), [cluster.go:15](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/cluster.go#L15) |
| T2 | root, **KVM**, un pool dm-thin, un noyau et un rootfs | balise `jailer_e2e` : [docs/ARCHITECTURE.md:82-84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L82-L84), [jailer_e2e_test.go:1-8](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L1-L8) |
| T2 sur demande | KVM (ou root) + variable d'environnement, sinon **`t.Skip`** | [profile_vm_test.go:91](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/profile_vm_test.go#L91) (`FIRE2_PROFILE_VM`), [thin/pool_test.go:112](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool_test.go#L112) (`FIRE2_TEST_THINPOOL_CONF`) |
| T1 sur demande | Docker + variable d'environnement, sinon `t.Skip` (faux VM, pas de KVM : ce n'est donc pas du T2) | [bench_test.go:24](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/bench_test.go#L24) (`FIRE2_BENCH=1`) |

Aussi dans le code : (a) le rôle worker de l'installation **refuse** un hôte sans `/dev/kvm` ou non x86_64 ([ansible/roles/fire2_worker/tasks/main.yml:8-20](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/main.yml#L8-L20)) ; (b) une scène qui révèle un trou **reste rouge** plutôt que d'être sautée (`gap`, [test/divergence/CLAUDE.md:35](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L35)), et un test qui vérifie un mécanisme coupe le mécanisme concurrent pour qu'un vert ne vienne pas du mauvais chemin (même fichier) ; (c) l'auteur a écrit qu'une différence de latence de « environ 25 à 60 ms » était **noyée dans la dispersion** sur une machine partagée et chargée (une machine de développement sans l'extension XSAVE), avec les chiffres bruts : ses propres séries donnaient −60 à +38 ms, une vérification indépendante +24 à +160 ms, sur un démarrage d'environ 4,4 s ([sandboxmgr/CLAUDE.md:66](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L66)) ; (d) **il n'y a aucun fichier d'intégration continue** dans le dépôt au commit épinglé (0 fichier sous `.github`, `.gitlab-ci`, `.circleci`, `Jenkinsfile`) : aucune preuve n'est rejouée automatiquement par un tiers. **[code]** (e) même avec la balise, des tests T2 se sautent d'eux-mêmes : « needs root » ([jailer_e2e_test.go:37](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L37)), variable absente (lignes 639 et 828 du même fichier). **[code]**

Ce que fait Firecracker pour ses propres tests **[doc]** : l'intégration tourne sur des instances **bare metal** AWS (`.metal`), plusieurs séries pouvant partager une machine (donc du bruit de voisinage possible) ; les tests de **performance** tournent seuls sur la machine, avec réglages de l'hôte ; un test intermittent se reproduit en le **bouclant** jusqu'à l'échec, avec le débogueur ([tests/README.md:601-613 et :768-776](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/README.md#L601-L613)). Sa doc de développement accepte une machine **virtuelle** avec virtualisation imbriquée pour développer ([docs/dev-machine-setup.md:5](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/dev-machine-setup.md#L5)).

**Règles pour écrire une preuve** (chacune est une **[déduction]** appuyée par ce qui précède) :

1. **Une preuve = une commande, un niveau (T0, T1, T2), une sortie attendue, et ce qui change si l'hôte diffère.** Écrire le niveau dans la quête : « T2 : demande `/dev/kvm` ».
2. **Le reçu enregistre l'environnement** : commit du dépôt, `uname -r`, modèle de processeur, version de Firecracker, présence de `/dev/kvm` (oui ou non), nom de la machine, date. Un vert sans empreinte ne dit pas où il a été vert. Dans le jeu : la saisie du reçu demande ces cinq lignes (champs courts, collables depuis une commande fournie par la quête).
3. **Un test sauté n'est pas une preuve.** Le dépôt saute volontairement les tests T2 sans variable d'environnement ou sans root ; un résultat « ok » peut alors signifier « rien n'a tourné ». Le reçu doit montrer que le test **s'est exécuté** : sortie détaillée avec la ligne de réussite du test nommé, **sans** la ligne de saut, et un nombre d'exécutions non nul. (`-count=1` empêche aussi le cache de résultats de Go de rejouer un vieux résultat.)
4. **Pas de seuil absolu de temps.** Un chiffre de latence dépend de la machine et de la charge (fait (c)). Une preuve de performance affirme un **rapport ou un ordre** (« la restauration est plus rapide que le démarrage complet »), sur **au moins 10 exécutions**, avec une marge supérieure à la dispersion observée, ou bien elle **enregistre** le chiffre sans juger (« mesure » plutôt que « test »). Le jeu donne alors de l'XP pour la **mesure faite et expliquée**, pas pour un chiffre.
5. **Pas de `sleep` fixe, une attente bornée.** « Attendre que l'interface réponde, au plus N secondes, puis échouer avec ce qui manque » : les bugs de démarrage ou de réseau du guest apparaissent par intermittence ; une pause fixe produit des verts de chance. Même logique que les délais bornés de `eventually` dans test/divergence ([`invariants.go:23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/invariants.go#L23)).
6. **Une preuve réseau pointe les deux côtés.** L'invariant dit ce qu'on observe **dans le guest** et **sur l'hôte** (l'un seul peut mentir : une règle présente sur l'hôte ne dit pas que le paquet passe). La doc de Firecracker précise qu'après une restauration, la connectivité réseau du guest **n'est pas garantie**, que la perte de paquets réseau et vsock est possible, et que les connexions vsock ouvertes au moment du snapshot sont **fermées** (les sockets en écoute restent actifs) ([snapshot-support.md:62-67 et :132](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L62-L67)) : une preuve de snapshot doit donc contrôler **séparément** l'état du guest et la connectivité. Sans donner la solution : c'est deux critères, pas un.
7. **Une preuve qui ne s'exécute pas ici doit dire comment la rejouer ailleurs.** Voir ci-dessous.

**Quand la preuve ne peut pas être rejouée sans `/dev/kvm`** (cas de la devbox et de cette recherche) :

| Cas | Ce que le jeu accepte | Ce qu'il écrit dans la fiche de la preuve |
|---|---|---|
| Logique pure (allocation d'adresses, génération de règles, machine à états, format de l'état) | une preuve **T0**, rejouable partout | « rejouable partout » |
| Réseau ou orchestration avec faux VM | une preuve **T1**, Docker seulement | « rejouable avec Docker » |
| VM réelle | une preuve **T2**, **reçu avec empreinte** (règle 2), faite sur une machine avec KVM ; la devbox sans KVM n'est pas un échec : la quête indique « T2, non rejouable ici » | « rejouée sur : <machine> ; non rejouable sans KVM » |
| Preuve T2 qu'un tiers doit pouvoir rejouer | **à décider par l'auteur** : la doc de GitHub dit que ses runners Linux à 2 vCPU peuvent utiliser l'accélération matérielle avec une règle `udev` donnant le groupe `kvm` ([annonce du 2 avril 2024](https://blog.github.com/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/)) **[doc]**, mais l'annonce vise les émulateurs Android. Je n'ai pas vérifié que le pool dm-thin, le jailer et le réseau de fire2 s'y exécutent : **[incertain]**. | une quête facultative « premier test T2 en intégration continue » |

Dans tous les cas, la première rejouabilité à viser est **deux machines de l'auteur**, parce que fire2 vise le multi-machines : une preuve T2 validée sur deux hôtes différents (noyaux ou processeurs différents) vaut plus qu'une validée dix fois sur le même. **[déduction]**

Ce que ça interdit : un reçu sans environnement ; un « ok » pour un test sauté ; un seuil de latence absolu ; une quête T2 présentée comme faisable sans KVM.

### 4.6 Risques propres au solo : perfectionnisme, productivité toxique, journal-portfolio

**Perfectionnisme.** Sirois, Molnar & Hirsch 2017 (European Journal of Personality 31 (2), 137-159), méta-analyse que j'ai ouverte : la **procrastination** va avec les **préoccupations perfectionnistes** (peur de l'erreur, du jugement : r = 0,23, k = 43, N = 10 000) et va **à l'inverse** des **exigences élevées** (r = −0,22, k = 38, N = 9 544). Les préoccupations perfectionnistes regroupent la peur de l'erreur, le doute et la crainte du jugement ; les « exigences élevées » sont l'effort pour bien faire. Ce qui accompagne la procrastination (« trait », mesurée par questionnaire), c'est donc la **crainte de mal faire ou d'être jugé**, pas le souci de bien faire. Lecture des auteurs, en corrélation : le sens de la cause n'est pas établi. [PDF lu en partie](https://eprints.whiterose.ac.uk/112533/1/Sirois%20et%20al%20in%20press%20EJP%20Procrastination%20%26%20Perfectionism%20meta-analysis.pdf) **[mesure tierce]**, corrélations, surtout des étudiants (34 échantillons sur 43). Pour le jeu **[déduction]** : une preuve est **binaire** par rapport à un critère écrit d'avance (« le test passe »), jamais une note de qualité ; pas de jauge à 100 % à compléter ni de collection de « bonus » visibles sur l'écran principal (elle fabrique de l'inachevé) ; chaque quête dit ce qu'est « assez » (sortie attendue) et ce qui n'est **pas** demandé (« pas besoin de gérer les erreurs de bout en bout ici »).

**Productivité toxique.** Mekler 2017 (3.2) : points et niveaux augmentent la **quantité**. Pour un projet de qualité qui avance le soir et le week-end, la quantité est le mauvais indicateur. Miller 2019 (2.4) : les contributeurs qui travaillent surtout aux heures de bureau partent plus (risque ×2,20) et ceux qui sont très actifs partent moins ; on n'a donc **pas de preuve que « faire plus » use**, mais on n'en a pas non plus qu'une métrique d'activité aide. Règles **[déduction]** : le jeu n'affiche **ni heures, ni XP par semaine, ni moyenne** ; une session se termine sur la **ligne de reprise** (4.1) plutôt que sur « une tâche de plus » ; l'écran de fin de quête propose « s'arrêter ici » comme **première** option, avec la prochaine quête en second. L'objectif d'une session n'est pas le débit mais « finir sur un progrès visible » (Amabile, 3.4).

**Journal exportable, portfolio et motivation intrinsèque.** Le portfolio est une motivation **extrinsèque** pour l'auteur (réputation, emploi). Faits : chez les contributeurs, un **démarrage** « pour la carrière » devient souvent intrinsèque (61 %, enquête déclarative ; Gerosa, 2.4) ; mais Deci 1999 (2.1) trouve que ce qui nuit est la récompense **attendue et liée à la tâche**. Le risque réel est ailleurs : l'**orientation vers la performance** (Baker et coll., cités dans [72-jeu-apprendre.md, 1.2](72-jeu-apprendre.md)) : choisir la quête qui « fait bien dans le dépôt » plutôt que celle qui apprend. Règles **[déduction]** :
- **Deux sorties distinctes** : un journal **privé** complet (essais, notes, parquages, mesures qui déçoivent) et une page **« démonstrations »** publique, générée **seulement** à partir des preuves que l'auteur choisit de publier. Rien de privé n'est exporté par défaut.
- **L'export ne rapporte pas d'XP**, et le jeu n'affiche pas de compteur « profil public ».
- **Pas de graphe d'activité imitant celui de GitHub** : il rejouerait la série (3.9) sous un autre nom.
- Le critère d'une quête ne mentionne jamais l'**effet pour un lecteur** (« impressionnant ») : seulement l'observation (« la sortie montre… »).
- Je n'ai trouvé **aucune étude** de l'effet d'un portfolio sur la motivation d'un autodidacte : **[incertain]**. La question mensuelle de 4.2 (« qu'est-ce qui t'a intéressé ? ») sert aussi de détecteur : si les réponses parlent du dépôt vu de l'extérieur plutôt que du problème, c'est le signal.

### 4.7 Mesurer et réviser le jeu sur son auteur

Toute la base empirique de ce document est un **transfert par hypothèse** (2.4 et Incertitudes). Le jeu doit donc se **tester sur la seule personne qui l'utilise**, et prévoir quand s'arrêter. Il n'y a pas de groupe témoin : un plan à cas unique (alternance de périodes avec et sans un élément) donne une indication, pas une preuve. Les plans à cas unique et les essais « N de 1 » reposent d'habitude sur des périodes alternées, un critère fixé d'avance et un effet qui ne persiste pas d'une période à l'autre ; c'est une connaissance générale que je n'ai pas vérifiée : le guide CENT ([BMJ 2015](https://www.bmj.com/content/350/bmj.h1793)) **[non lu : la page ne s'ouvre pas ici]** porte sur la façon de **rapporter** de tels essais, pas sur leur conception. Ici : ici l'auteur est aussi le concepteur, donc **écrire les critères avant de s'en servir** (les commiter dans ce dépôt).

**Journal d'usage minimal** (stocké localement, exportable, aucun envoi : P14). Pas de chronomètre ni de questionnaire par session, pour que **le suivi ne devienne pas une corvée** :
- déjà là gratuitement : la **date de chaque reçu** et l'identifiant de la quête ;
- ajouter seulement : (a) « XP affiché » ou « masqué » (changement daté) ; (b) une ligne libre par mois à la question « Qu'est-ce qui t'a intéressé ? » (4.2) et une note de 1 à 5 sur « envie de continuer le projet » ; (c) les dates de parquage et de reprise d'une quête.

**Ce qu'on regarde, et ce qu'on ne décide pas trop tôt.** Le seul repère de durée (Rodrigues 2022, 3.3) : un creux **après 4 semaines**, un rebond entre la 6e et la 10e semaine, sur 14 semaines, des étudiants, une seule étude, **[incertain]** pour un adulte. On **ne juge donc pas le jeu avant 6 semaines** et on fixe les revues à **6 semaines puis 12 semaines**. Le jour de la revue, trois questions : (1) le projet avance-t-il (nombre de preuves T0 à T2 validées, à comparer avec les semaines avant le jeu s'il y a un historique de commits) ? (2) l'intérêt déclaré baisse-t-il (notes de 1 à 5, mois contre mois) ? (3) l'auteur ouvre-t-il le jeu **pour travailler** ou pour **regarder** le jeu ? Un test A/B/A/B simple : masquer l'XP pendant 4 semaines, le réafficher 4 semaines (par exemple masqué aux semaines 7 à 10, affiché aux semaines 11 à 14 ; la revue de 12 semaines est alors intermédiaire et la conclusion tombe à 14) ; si l'intérêt et le nombre de preuves ne diffèrent pas, **l'XP est inutile**, le laisser masqué (principe de moindre mécanisme). Avec si peu de points, seul un écart **grand et net** compte : le but est d'éviter de se mentir, pas de publier un résultat. **[déduction]**

**Critères d'arrêt écrits à l'avance** (au moins un suffit à **simplifier ou arrêter** le jeu) **[déduction]**, valeurs d'essai à modifier par l'auteur :
1. **Friction** : tenir le journal ou saisir les reçus prend plus de 10 % d'une session (plus de 6 minutes pour 1 h).
2. **Orientation vers le score** : l'auteur choisit une quête **pour** son XP, ou fait une quête qui ne l'intéresse pas « pour que ça monte » (2 fois sur 4 semaines, déclaré dans la ligne du mois).
3. **Le jeu n'est plus ouvert** : aucune ouverture pendant une période de travail sur le projet (4 semaines) : le jeu ne sert plus, la feuille de route (`ROADMAP.md`) reste la source et suffit.
4. **Honte ou évitement** : un texte du jeu (retour, parquage, indice) est cité comme désagréable dans la ligne du mois : le réécrire d'abord ; si ça revient, retirer l'élément.
5. **Le projet continue sans le jeu** et l'intérêt est stable : bon signe, pas un échec : on archive le jeu en gardant le journal.

**Le jeu doit être jetable sans perte** : `ROADMAP.md` contient les quêtes et leurs preuves ; le journal du jeu s'exporte en JSON et en texte lisible (P14) ; fermer le jeu ne retire rien du dépôt. Tester l'arrêt fait partie du principe P14.

## 5. Principes de conception testables

Chaque principe a la forme « le jeu respecte X si... », et se vérifie sur le fichier `fire2-quest.html` (lecture du code ou essai dans un navigateur).

| # | Principe | Le jeu le respecte si... | Source |
|---|---|---|---|
| P1 | L'XP ne se gagne que sur preuve | aucune action du jeu (clic, ouverture, temps passé, nombre de commits) ne donne d'XP sans qu'une preuve ait été saisie (ou cochée avec la sortie collée) ; le reçu d'une quête de niveau T1 ou T2 demande l'**empreinte de l'environnement** (commit, noyau, KVM oui ou non, machine) et la quête dit si elle est rejouable sans KVM (4.5) | Sailer & Homner (données de processus biaisées) ; choix de conception (Mazar 2008 non répliqué) |
| P2 | Pas de pénalité pour une pause | l'état après 90 jours sans ouverture est identique à l'état avant (XP, quêtes, titres), et aucun texte ne contient perte, retard, manqué | Silverman & Barasch ; Ryan & Deci 2020 |
| P3 | Aucune échéance ni compte à rebours | le code ne contient ni `setTimeout` lié à une date limite, ni valeur de date future qui change un état ; `Date` n'apparaît que dans une fonction `maintenant()` et ne sert qu'à choisir un texte d'accueil, jamais à modifier la sauvegarde, l'XP, les quêtes ou les titres (4.1) | Ryan & Deci 2020 (contrôle externe) ; Deci 1999 ne fait que citer des études sur les échéances, sans les tester **[déduction]** |
| P4 | Pas de série | aucun compteur de jours ou de quêtes consécutifs n'existe ; l'historique montre des jours actifs sans chaîne et sans réinitialisation | Silverman & Barasch 2023 |
| P5 | Pas de récompense annoncée et liée à une tâche | aucune quête n'affiche d'objet, de titre ou de bonus à gagner avant de la faire (les récits peuvent apparaître après) | Deci, Koestner, Ryan 1999 |
| P6 | XP informatif, jamais verrou | toutes les quêtes dont les prérequis **techniques** sont validés sont ouvertes, quel que soit le niveau ; on peut masquer l'XP d'un clic sans rien perdre | Deci 1999 ; Mekler 2017 |
| P7 | Pas de classement ni de comparaison à autrui | l'écran ne contient aucune liste ordonnée de personnes, aucun nombre « mieux que X % » ; les comparaisons sont avec soi-même et factuelles | Hanus & Fox ; Sailer & Homner |
| P8 | Pas de hasard | `Math.random` n'intervient dans aucun gain, aucun tirage, aucune apparition de quête | Zendle & Cairns (prudence) |
| P9 | Chaque session peut finir sur un progrès visible | pour toute étape, il existe une quête de 1 à 2 h au plus avec preuve ; la carte montre ce qui est fait après chaque validation | Amabile & Kramer |
| P10 | Chaque étape finit en ouvrant la suivante | à la validation de la démo d'une étape, la première quête de la suivante est visible, de taille courte (≤ 1 h) | Kivetz 2006 (ralentissement après récompense) |
| P11 | Le retour après pause est un nouveau départ | après ≥ 14 jours (seuil d'essai, aucune étude n'en donne un), l'écran d'accueil affiche le résumé des acquis en dates absolues, **une** quête de 20 minutes, « ne rien faire », et un choix sans valeur par défaut contraignante ; ouvrir le jeu n'écrit rien dans la sauvegarde (4.1) | Dai, Milkman & Riis ; Breines & Chen |
| P12 | Un échec est neutre | « abandonner une quête » ou « essai échoué » ne retire aucun XP acquis ; « annuler une preuve » ne retire que l'XP de cette preuve ; aucun de ces gestes ne change de couleur d'alerte, et le texte décrit le fait | Amabile & Kramer (revers pèsent plus) ; Breines & Chen |
| P13 | On ne donne pas la solution | une quête décrit un résultat à obtenir, une preuve, des notions et des indices ; aucune quête ne contient de code recopiable complet | Norton, Mochon & Ariely ; consigne du projet |
| P14 | Les données restent au joueur, et le jeu est jetable | tout est stocké localement, exportable en JSON, importable, lisible sans le jeu ; aucun appel réseau n'est émis ; `ROADMAP.md` suffit seul à continuer le projet ; le journal d'usage ne contient que des faits datés (reçus, masquage de l'XP, parquages, ligne mensuelle) ; les critères d'arrêt sont écrits et commités avant usage (4.7) | autonomie (Ryan & Deci) ; contrainte du projet |
| P15 | Les textes d'accueil, de retour, de pause et de parquage décrivent des faits | une table `TEXTES` rangée par écran passe le filtre des radicaux de reproche (4.1) sans exception sur ces écrans ; aucune durée relative ; l'écran de retour a un acquis daté, une seule action et « ne rien faire » ; une relecture à l'aveugle ne trouve aucun reproche | Ryan & Deci 2020 (introjection) ; effet des textes eux-mêmes : **[incertain]** |

Comment tester (méthode, pour l'implémentation) :
- P1, P3, P4, P8, P14 : lecture du fichier avec `grep` (`Math.random`, `setTimeout`, `fetch`, `XMLHttpRequest`, `Date` : une seule fonction, `maintenant()`, que le reçu appelle pour se dater).
- P2, P11, P12 : test dans un navigateur avec une sauvegarde importée, et l'horloge du navigateur pilotée par le banc de test plutôt que par des dates reculées dans le fichier (Playwright : `page.clock.install({ time })`, `pauseAt`, `fastForward` ; `setFixedTime` fixe `Date.now()` et `new Date()` ; [doc Playwright](https://playwright.dev/docs/clock) **[doc]**). Cas : 13, 14 et 90 jours après le dernier reçu ; horloge **avant** le dernier reçu ; changement d'heure ; fuseau horaire. Comparer l'empreinte de `localStorage` avant et après ouverture (identique) et l'état affiché.
- P15 : lint de la table `TEXTES` (écrans d'accueil, de retour, de pause, de quête parquée), puis propriétés positives de l'écran de retour (4.1).
- P5, P7, P13 : relecture des textes de quêtes (une liste de contrôle par quête).
- P9, P10 : le script qui lit `ROADMAP.md` et vérifie qu'aucune tâche ne dépasse 2 h et que chaque étape finit par une démo.

## 6. Ce que ça change pour fire2

| Décision | Pourquoi | Source |
|---|---|---|
| Jeu **sans série, sans classement, sans hasard, sans échéance** | gain faible ou risque réel, coût élevé sur une pause | Silverman & Barasch ; Hanus & Fox ; Zendle & Cairns |
| XP **dérivé** de la taille de la tâche et validé sur preuve | éviter le surjustification, rendre la preuve centrale | Deci 1999 ; Mekler 2017 |
| **Tâches de 1 à 2 h avec preuve**, étapes finies par une démo | progrès visible à chaque session | Amabile ; Kivetz |
| Après chaque démo, la **première quête suivante** est déjà ouverte et courte | ralentissement après récompense | Kivetz 2006 |
| **Écran de retour** après 14 jours, normalisant | nouveau départ, autocompassion | Dai 2014/2015 ; Breines & Chen |
| **Plan si-alors** facultatif à l'ouverture d'une quête | d = 0,65 en 2006, 0,1 à 0,3 après correction du biais ; coût nul s'il est facultatif **[incertain]** | Gollwitzer & Sheeran ; Melum & Martiny-Huenger 2026 |
| **Pas de solution** des snapshots, seulement critères, notions, indices | apprentissage voulu par l'auteur ; l'effet IKEA (valeur accordée, seulement si la tâche aboutit) est un argument faible | Norton et al. |
| Un **bouton de masquage de l'XP** | mesurer en pratique si l'XP porte la motivation | Hanus & Fox ; Mekler |
| Journal de preuves exportable | relation sans comparaison ; mémoire d'avancement | Ryan & Deci |
| **Reçu avec empreinte d'environnement**, niveau T0/T1/T2, jamais de seuil de temps absolu, un test sauté ne compte pas | une preuve système dépend de la machine ; fire2 sépare déjà ses tests par niveau et a mesuré un effet noyé dans le bruit | code de fire2 ; Firecracker tests/README (4.5) |
| **Aide généreuse pour un domaine neuf**, retrait progressif, jamais d'indice payant, fiche de notion affichée quand une quête est parquée | l'aide aide les débutants plus qu'elle ne gêne les experts ; l'échec ne sert que suivi d'une explication | Tetzlaff 2025 ; Sinha & Kapur 2021 ; An 2026 (3.15) |
| **Journal privé / démonstrations publiques** séparés, export sans XP | le portfolio est un motif extrinsèque : le garder lointain et non lié aux quêtes | Gerosa 2021 ; Deci 1999 ; Baker (4.6) |
| **Ligne de reprise** à la fin de chaque quête ; « s'arrêter ici » en première option | les départs viennent des changements de vie ; reprise facile plutôt que zéro pause | Miller 2019 ; Amabile (2.4, 4.6) |
| **Critères d'arrêt écrits avant usage**, revues à 6 et 12 semaines, `ROADMAP.md` suffisant seul | tout est transfert par hypothèse ; l'auteur est aussi le concepteur | CENT (cas unique) ; Rodrigues 2022 (4.7) |
| `Date` dans une seule fonction, ouverture sans écriture, dates absolues, test par horloge pilotée | concilier P3 et P11 | Playwright (4.1) |

À simplifier : tout ce que les jeux commerciaux font pour **faire revenir** (rappels, événements limités, objets à collectionner). Dans ce projet, personne ne paie, personne ne doit rester : c'est un choix de conception, pas un manque.

À ne pas copier : les modèles de jeu de fidélisation (séries, niveaux de statut, quêtes quotidiennes), construits pour des métriques de rétention que l'auteur n'a pas.

## Incertitudes

- **Transfert** : presque toutes les études portent sur des étudiants, des clients ou des salariés. Aucune ne teste un développeur solo en projet personnel sur des mois. Les principes sont des **hypothèses de conception**, à tester sur l'auteur (voir le bouton de masquage de l'XP et la question mensuelle).
- **Niveau de lecture inégal** : Deci 1999, Sailer & Homner 2020, Hamari 2014, Kivetz 2006, Dai 2014/2015, Mazar 2008, Breines & Chen 2012 et le chapitre de Gollwitzer ont été ouverts en texte intégral (lus en partie). Depuis la relecture : Tetzlaff 2025, An 2026, Gerosa 2021, Miller 2019, Sirois 2017, Melum 2026 et le texte du résumé de Silverman ont été ouverts (lus en partie). Hanus & Fox 2015, Rodrigues 2022, Silverman & Barasch 2023, Sirois 2015, Amabile 2011, Nunes & Drèze 2006, Zendle & Cairns 2018, Fong 2015, Stajkovic & Luthans 1998 et Norton 2012 ne sont connus que par leurs résumés ou des synthèses. Les chiffres de ces sources sont à vérifier avant publication.
- **Hanus & Fox 2015** : un erratum de 2018 existe et je n'en connais pas le contenu. Les valeurs exactes de l'étude sont donc incertaines.
- **Surjustification** : débat réel entre Deci et coll. et Cameron et Pierce. La taille de l'effet dépend de la méthode.
- **Fresh start** : les effets sur les actes reposent sur des données d'archives ; les expériences portent sur des intentions.
- **Séries** : l'affirmation « une série cassée fait quitter le service » n'est pas confirmée ; le résumé de Silverman & Barasch conclut même qu'on peut mettre les séries en avant sans coût d'abandon. Les chiffres 66 % / 58 % ont été retirés faute de source. « Pas de série » est un choix fondé sur la théorie, pas sur un abandon mesuré.
- **Nouveauté** : un seul article longitudinal (Rodrigues 2022) donne la courbe en U, et je n'ai lu que son résumé.
- **Auto-déclaration** : l'effet des rappels moraux (Mazar 2008) n'a pas été retrouvé par la réplication préenregistrée de 2018 ; je n'ai lu que des résumés de ses résultats. Aucune preuve ne soutient donc le « rappel d'engagement ».
- **Plans si-alors** : d = 0,65 date de 2006 ; la méta-analyse de 2026 ouverte donne 0,29 portion par jour sur un seul comportement (fruits et légumes) et cite 0,12 après correction du biais de publication, valeur de seconde main. Aucune méta-analyse bayésienne trouvée.
- **Nunes & Drèze** : 34 % contre 19 % non vérifié à la source (PDF inaccessible d'ici), seul le plan de l'expérience (300 cartes, 8 contre 10 tampons dont 2 offerts) est confirmé. **Fong 2015** : aucune valeur chiffrée trouvée. **Stajkovic & Luthans** : r = 0,38 confirmé par deux notices, texte non lu. **Breines & Chen** : chiffres vérifiés, mais le contraste cité par la presse est marginal (p = 0,085) et l'effet porte sur le temps de travail, pas sur le résultat.
- **Projets personnels et autodidactes** : les enquêtes sur le logiciel libre (Lakhani & Wolf, Gerosa, Miller) portent sur des contributeurs actifs ou **établis**, par questionnaire ; Lakhani & Wolf n'a été lu que par son résumé. Je n'ai trouvé aucune étude sur la tenue d'un projet d'apprentissage long et autodidacte, ni sur l'effet d'un portfolio sur la motivation.
- **Dosage de l'aide** : les trois sources de 3.15 portent sur des élèves ou étudiants et des tâches courtes ; aucune sur un adulte qui construit un système. Le délai avant un indice (45 minutes) et les seuils de 4.7 (10 % de friction, 4 semaines, 6 et 12 semaines) sont **mes valeurs d'essai**, sans source.
- **Preuves système** : je n'ai pas pu lancer de VM ici (pas de `/dev/kvm`) ; les règles de 4.5 sont des déductions du code de fire2 et de la doc de Firecracker, pas des mesures. Que l'intégration continue de GitHub exécute le jailer et le pool dm-thin de fire2 n'est pas vérifié.
- **Résumé Rodrigues 2022** : mesures comportementales dans un système, dispositif différent du jeu visé.
- **Effet des textes de retour** (écran « Bon retour ») : aucune étude directe, c'est une déduction de plusieurs effets séparés.
- **Aucune mesure sur le jeu lui-même** : le jeu n'existe pas encore ; rien ici n'a été testé en conditions réelles.

## Sources

Légende de lecture : voir section 1.

- Deci, E. L., Koestner, R., Ryan, R. M. (1999). A meta-analytic review of experiments examining the effects of extrinsic rewards on intrinsic motivation. *Psychological Bulletin*, 125 (6), 627-668. [PubMed 10589297](https://pubmed.ncbi.nlm.nih.gov/10589297/) ; copie lue : [PDF](https://leeds-faculty.colorado.edu/dahe7472/deci%201999.pdf). [lu en partie]
- Ryan, R. M., Deci, E. L. (2020). Intrinsic and extrinsic motivation from a self-determination theory perspective. *Contemporary Educational Psychology*, 61, 101860. [préprint](https://selfdeterminationtheory.org/wp-content/uploads/2020/04/2020_RyanDeci_CEP_PrePrint.pdf). [lu en partie]
- Ryan, R. M., Rigby, C. S., Przybylski, A. (2006). The motivational pull of video games. *Motivation and Emotion*, 30, 347-363. [Springer](https://link.springer.com/content/pdf/10.1007%2Fs11031-006-9051-8.pdf). [résumé]
- Hamari, J., Koivisto, J., Sarsa, H. (2014). Does gamification work? *HICSS*. [PDF](https://www.lescahiersdelinnovation.com/wp-content/uploads/2019/06/2014-hamari_et_al-does_gamification_work.pdf). [lu en partie]
- Sailer, M., Homner, L. (2020). The gamification of learning: a meta-analysis. *Educational Psychology Review*, 32, 77-112. [PDF](https://opus.bibliothek.uni-augsburg.de/opus4/files/109056/109056.pdf), [DOI](https://link.springer.com/article/10.1007/s10648-019-09498-w). [lu en partie]
- Hanus, M. D., Fox, J. (2015). Assessing the effects of gamification in the classroom. *Computers & Education*, 80, 152-161. [DOI](https://www.doi.org/10.1016/j.compedu.2014.08.019) ; synthèse lue : [UCLA, gamil.pdf](https://www.smhp.psych.ucla.edu/pdfdocs/gamil.pdf). [résumé]
- Mekler, E. D. et al. (2017). Towards understanding the effects of individual gamification elements on intrinsic motivation and performance. *Computers in Human Behavior*, 71, 525-534. Lu via la synthèse UCLA ci-dessus. [résumé]
- Rodrigues, L. et al. (2022). Gamification suffers from the novelty effect but benefits from the familiarization effect. *Int. J. Educ. Technol. High. Educ.*, 19. [article](https://link.springer.com/article/10.1186/s41239-021-00314-6). [résumé]
- Amabile, T., Kramer, S. (2011). *The Progress Principle*. [HBS Working Knowledge](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity) ; [jeu de données](https://dx.doi.org/10.7910/DVN/25463). [secondaire]
- Kivetz, R., Urminsky, O., Zheng, Y. (2006). The goal-gradient hypothesis resurrected. *Journal of Marketing Research*, 43, 39-58. [PDF](https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf). [lu en partie]
- Nunes, J. C., Drèze, X. (2006). The endowed progress effect. *Journal of Consumer Research*, 32, 504-512. [IDEAS](https://ideas.repec.org/a/oup/jconrs/v32y2006i4p504-512.html). [secondaire]
- Gollwitzer, P. M., Sheeran, P. (2006). Implementation intentions and goal achievement. *Advances in Experimental Social Psychology*, 38, 69-119 ; chiffres lus dans Parks-Stamm, E. J., Gollwitzer, P. M. (2009), *Goal implementation: the benefits and costs of if-then planning* : [PDF](https://kops.uni-konstanz.de/server/api/core/bitstreams/eb48c8cf-7855-478e-90ec-1ea6d44f8252/content). [lu en partie]
- Dai, H., Milkman, K. L., Riis, J. (2014). The fresh start effect. *Management Science*. [PDF](https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf). [lu en partie]
- Dai, H., Milkman, K. L., Riis, J. (2015). Put your imperfections behind you. *Psychological Science*, 26 (12), 1927-1936. [PDF](https://anderson-review.ucla.edu/wp-content/uploads/2021/03/Dai-Milkman-Riis_2015_TemporalLandmarks_APS_0956797615605818.pdf). [lu en partie]
- Breines, J. G., Chen, S. (2012). Self-compassion increases self-improvement motivation. *PSPB*, 38, 1133. [PDF](https://static1.squarespace.com/static/50f6f441e4b08191027c661d/t/51663d46e4b060cd9194ed75/1365654854068/Breines+&+Chen+2012+PSPB.pdf). [lu en partie]
- Sirois, F. M., Kitner, R., Hirsch, J. K. (2015). Self-compassion, affect, and health-promoting behaviors. *Health Psychology*. [PubMed 25243717](https://pubmed.ncbi.nlm.nih.gov/25243717/). [résumé]
- Polivy, J., Herman, C. P. et Marlatt, G. A. (effet « what-the-hell », violation d'abstinence) : seulement des synthèses grand public lues. [secondaire]
- Silverman, J., Barasch, A. (2023). On or off track: how (broken) streaks affect consumer decisions. *Journal of Consumer Research*, 49 (6), 1095-1117. [OUP](https://academic.oup.com/jcr/article/49/6/1095/6590889) ; [Psychology Today](https://www.psychologytoday.com/us/blog/ulterior-motives/202306/how-broken-streaks-sap-motivation). [résumé]
- Fong, C. J., Zaleski, D. J., Leach, J. K. (2015). The challenge-skill balance and antecedents of flow. [fiche](https://instituteofcoaching.org/resources/challenge%E2%80%93skill-balance-and-antecedents-flow-meta-analytic-investigation). [secondaire]
- Stajkovic, A. D., Luthans, F. (1998). Self-efficacy and work-related performance. *Psychological Bulletin*, 124 (2), 240-261. [notice](https://acnpsearch.tweb-dev.unibo.it/singlejournalindex/57689085) ; [PubMed 17227155](https://pubmed.ncbi.nlm.nih.gov/17227155/) (méta-analyse de 2007). [secondaire]
- Norton, M. I., Mochon, D., Ariely, D. (2012). The IKEA effect. *Journal of Consumer Psychology*, 22 (3), 453-460. [Harvard DASH](https://dash.harvard.edu/handle/1/12136084). [résumé]
- Mazar, N., Amir, O., Ariely, D. (2008). The dishonesty of honest people. *Journal of Marketing Research*, 45 (6), 633-644. [PDF](https://dlab.epfl.ch/teaching/spring2020/cs727/papers/mazar2008dishonesty.pdf). [lu en partie]
- Zendle, D., Cairns, P. (2018, 2019). Loot boxes and problem gambling. *PLOS ONE*. [réplication](https://pure.york.ac.uk/portal/en/publications/loot-boxes-are-again-linked-to-problem-gambling-results-of-a-repl/). [secondaire]
- Lakhani, K. R., Wolf, R. G. (2005). Why hackers do what they do: understanding motivation and effort in free/open source software projects. In *Perspectives on Free and Open Source Software*, MIT Press (version de travail 2003). [notice](https://stafforini.com/works/lakhani-2003-why-hackers-do/). [résumé]
- Gerosa, M. et al. (2021). The shifting sands of motivation: revisiting what drives contributors in open source. *ICSE 2021*, 1046-1058. [arXiv 2101.10291](https://arxiv.org/pdf/2101.10291). [lu en partie]
- Miller, C., Widder, D. G., Kästner, C., Vasilescu, B. (2019). Why do people give up FLOSSing? A study of contributor disengagement in open source. *OSS 2019*, IFIP AICT 556, 116-129. [PDF](https://cmustrudel.github.io/papers/miller19dropout.pdf). [lu en partie]
- « Goal setting and MOOC completion », *International Review of Research in Open and Distributed Learning*, 20 (3), 2019. [page](https://www.irrodl.org/index.php/irrodl/article/view/4270). [résumé]
- Tetzlaff, L., Simonsmeier, B. A., Peters, T., Brod, G. (2025). A cornerstone of adaptivity: a meta-analysis of the expertise reversal effect. *Learning and Instruction*, 98, 102142. [PDF](https://d-nb.info/1398457086/34). [lu en partie]
- Sinha, T., Kapur, M. (2021). When problem solving followed by instruction works: evidence for productive failure. *Review of Educational Research*, 91 (5), 761-798. [notice ETH](https://www.research-collection.ethz.ch/entities/publication/087241d3-ca0e-469e-a7f3-df9c122e2585). [résumé]
- Kapur, M. (2012). Productive failure in learning the concept of variance. *Instructional Science*, 40. [résumé via recherche web]
- An, M., Mehrvarz, M., Stamper, J., McLaren, B. M. (2026). Revisiting the hint button: consistent negative associations between unproductive hint use and learning outcomes in intelligent tutoring systems. *LAK 2026*. [PDF](https://www.cs.cmu.edu/afs/cs.cmu.edu/Web/People/bmclaren/pubs/AnEtAl-RevisitingTheHintButton-LAK2026.pdf). [lu en partie]
- Melum, S. K., Martiny-Huenger, T. (2026). Systematic review and meta-analysis on the effectiveness of if-then plans in a strict sense to facilitate fruit and vegetable consumption in adults. *Int. J. Behav. Nutr. Phys. Act.*, 23, 51. [article](https://link.springer.com/article/10.1186/s12966-026-01915-y). [lu en partie]
- Sirois, F. M., Molnar, D. S., Hirsch, J. K. (2017). A meta-analytic and conceptual update on the associations between procrastination and multidimensional perfectionism. *European Journal of Personality*, 31 (2), 137-159. [PDF](https://eprints.whiterose.ac.uk/112533/1/Sirois%20et%20al%20in%20press%20EJP%20Procrastination%20%26%20Perfectionism%20meta-analysis.pdf). [lu en partie]
- CENT group (2015). CONSORT extension for reporting N-of-1 trials (CENT) 2015: explanation and elaboration. *BMJ*, 350, h1793. [page](https://www.bmj.com/content/350/bmj.h1793). [secondaire, non lu]
- GitHub (2 avril 2024). Hardware accelerated Android virtualization now available on Actions (runners Linux à 2 vCPU, règle `udev` pour le groupe KVM). [annonce](https://blog.github.com/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/). [doc]
- Playwright, API Clock (`install`, `pauseAt`, `fastForward`, `setFixedTime`). [doc](https://playwright.dev/docs/clock). [doc, via Context7]
- Firecracker, `tests/README.md` (environnement d'intégration continue, tests intermittents) et `docs/snapshotting/snapshot-support.md` (limites réseau et vsock après restauration), commit `4c43556`. [code et doc]
- État de fire2 : dépôt cloné en lecture seule, commit `3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7` (2026-12-11), 94 commits ; voir `recherche/CONTEXTE.md`.
