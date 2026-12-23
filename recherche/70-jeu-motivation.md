# Jeu : ce qui motive vraiment sur la durée

Document de recherche pour `fire2-quest.html`. Public : un développeur seul, sur son temps libre, pendant des mois, sur un projet difficile (réseau Linux, Firecracker, snapshots).

## En bref

- Le jeu doit ajouter une **information** (« tu as avancé, voici la preuve ») et pas une **récompense contrôlante** (« fais ceci pour gagner ça »). La méta-analyse de référence trouve que des récompenses tangibles attendues et liées à la tâche réduisent la motivation intrinsèque ensuite (d entre -0,28 et -0,40 sur le choix libre), alors qu'un retour positif sur la compétence l'augmente (d = 0,33). [Deci, Koestner, Ryan 1999]
- Les gains de la gamification existent mais sont **petits, hétérogènes, et fragiles dès qu'on ne garde que les études rigoureuses** (motivation : g = 0,36 sur l'ensemble, non significatif sur le sous-ensemble rigoureux). Elle peut aussi nuire : un cours gamifié avec classement et badges obligatoires a donné moins de motivation et de satisfaction. [Sailer & Homner 2020 ; Hanus & Fox 2015]
- Ce qui a la meilleure preuve pour **tenir dans le temps** : les petites victoires visibles (Amabile), le plan si-alors (d = 0,65), les nouveaux départs, l'autocompassion après un raté. Ce qui a la preuve la plus faible ou la plus risquée : séries, classements, récompenses variables.
- Pour fire2 : un jeu **sans série, sans classement, sans décroissance, sans pénalité de pause**. L'XP sort d'une **preuve vérifiable** (commande + sortie attendue), et l'XP ne sert qu'à **montrer** l'avancement (jauge de progrès, carte), jamais à débloquer ou à forcer.
- Le risque principal n'est pas la triche : c'est que le joueur **joue le score au lieu du projet**. Les principes (section 5) sont écrits pour être testés sur le fichier HTML.
- Limite honnête : la plupart des études portent sur des étudiants, des clients ou des salariés, pas sur un développeur solo qui travaille sur un projet personnel. Aucune étude ne teste ce cas. Voir « Incertitudes ».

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

Qualité de la preuve : bonne taille (128 études), mais **contestée**. Cameron et Pierce (1994), qui ont fait une méta-analyse concurrente, concluent à l'absence d'effet global sur le choix libre, tout en trouvant quand même un effet négatif des récompenses tangibles attendues (d = -0,25) et aucun effet des récompenses inattendues. Les auteurs de 1999 détaillent les différences de méthode dans le même article. Ce que les deux camps acceptent : **une récompense tangible annoncée à l'avance, pour une tâche déjà intéressante, fait plutôt baisser l'intérêt après coup**. Ce qui est discuté : la taille et la généralité. **[lu]** pour ce passage.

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
- La durée (de 1 jour à six mois) ne modifie pas l'effet cognitif et comportemental ; pour la motivation, les interventions de plus d'un mois à six mois montrent un effet moyen, le un jour non significatif. Mais un seul article avait un post-test différé, donc **on ne sait pas si les effets durent après l'arrêt**.

Qualité : bonne méthode (biais de publication testé, sous-ensembles de rigueur), mais forte hétérogénéité, et peu de petites études rigoureuses. **[déduction]** : la gamification « marche un peu en moyenne » ; ce qui compte, c'est la conception.

### 3.2 Quand la gamification nuit

**Hanus & Fox 2015** (Computers & Education, 80, 152-161) [résumé + synthèse UCLA] : deux sections d'un même cours (16 semaines), l'une avec classement et badges. La section gamifiée a rapporté **moins de motivation, de satisfaction et d'« empowerment »** au fil du semestre, et de **moins bonnes notes à l'examen final**, via la baisse de motivation intrinsèque. Sources : [notice](https://www.doi.org/10.1016/j.compedu.2014.08.019) et la synthèse du centre de l'UCLA que j'ai lue : [gamil.pdf](https://www.smhp.psych.ucla.edu/pdfdocs/gamil.pdf). **[résumé]** Deux réserves : un erratum a été publié en 2018 (je n'ai pas lu ce qu'il change) ; les badges étaient **obligatoires**, donc l'autonomie était supprimée. **[incertain]** sur les valeurs exactes.

**Mekler et al. 2017** (Computers in Human Behavior, 71, 525-534), cité dans la même synthèse UCLA [résumé] : dans une tâche d'annotation d'images, points, niveaux et classement n'ont **pas augmenté** la motivation intrinsèque ni la compétence perçue, mais ont augmenté la **quantité** produite. Les éléments ont fonctionné comme des incitations extrinsèques. Les auteurs expliquent le manque de compétence perçue par un retour qui ne disait pas ce qui était « bien ».

Ce que ça implique : points, niveaux et classements augmentent le **volume**, pas l'intérêt. Pour un projet où la qualité compte (un snapshot qui restaure vraiment), le volume est le mauvais objectif. L'XP doit donc être attaché à des **preuves de qualité** (le test passe, la mesure est faite), pas à une quantité.

Ce que ça interdit : classement, points par quantité, badges obligatoires.

### 3.3 Effet de nouveauté [résumé]

**Rodrigues et al. 2022** (International Journal of Educational Technology in Higher Education, 19) : 14 semaines, N = 756, cours d'informatique de première année, comparaison gamifié / non gamifié à sept moments. L'impact suit une courbe **en U** : il baisse (après environ quatre semaines selon une synthèse) puis **remonte entre la 6e et la 10e semaine** (« familiarization effect »). Source : [article ouvert](https://link.springer.com/article/10.1186/s41239-021-00314-6) ; je n'ai pu lire que le résumé et des fiches d'indexation. **[résumé]** Une seule étude, un seul contexte : **[incertain]**.

Hamari 2014 le dit aussi : plusieurs études suggèrent que les gains ne sont pas durables et peuvent venir d'une nouveauté. **[lu]**

Implication : prévoir que l'attrait du jeu **baissera au bout de quelques semaines** et que ce n'est pas un échec. Le jeu ne doit pas dépendre de la nouveauté ; c'est le projet qui doit porter l'intérêt. Ajouter des petites choses nouvelles tous les mois est une rustine ; la bonne réponse est que le jeu **se fasse oublier** quand il ne sert pas.

Ce que ça interdit : mécaniques dont le plaisir vient surtout du jouet (animations, collections) et qui ne servent à rien dans le projet.

### 3.4 Principe du progrès (Amabile) [secondaire]

**Amabile & Kramer** (2011, *The Progress Principle* ; article HBR 2011) : 238 professionnels, environ 12 000 entrées de journal (11 637 selon une notice de jeu de données). Les jours où les gens ont senti qu'ils avançaient dans un travail qui a du sens, y compris par une petite victoire, leurs émotions, leur envie de bien faire et leur perception de l'environnement sont meilleures. Les revers ont un effet négatif 2 à 3 fois plus fort que le progrès n'a d'effet positif, d'après une synthèse. Sources : [Harvard Business School, Working Knowledge](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity), [notice du jeu de données](https://dx.doi.org/10.7910/DVN/25463). **[secondaire]** : je n'ai pas lu l'article lui-même. Étude **d'observation** sur des équipes d'entreprise, pas expérimentale.

Implication, la plus forte du document : **chaque session, même de 1 h, doit pouvoir se terminer sur un progrès visible**. D'où les tâches de 1 à 2 h avec une preuve, et une carte qui montre ce qui a été fait. Le revers pèse plus que le progrès : **ne jamais afficher un échec comme un manque** (pas de barre qui recule, pas de « 0 aujourd'hui »).

Ce que ça interdit : tâches de plus de 2 h sans jalon intermédiaire ; affichages négatifs des jours sans activité.

### 3.5 Gradient vers le but et progrès offert

**Kivetz, Urminsky & Zheng 2006** (Journal of Marketing Research, 43, 39-58) [lu en partie]. Terrain : programme de fidélité d'un café (« achète dix cafés, le onzième est offert »). Les membres achètent plus vite à mesure qu'ils approchent de la récompense (intervalles entre achats réduits de 20 %, soit 0,7 jour en moyenne) ; une carte à 12 cases dont 2 « bonus » déjà tamponnés est finie plus vite qu'une carte ordinaire à 10 cases (résumé de l'article). Surtout : après avoir touché la récompense, les clients **ralentissent** (« postreward resetting »). [PDF lu](https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf). **[mesure tierce]**

**Nunes & Drèze 2006** (Journal of Consumer Research, 32, 504-512) [secondaire] : le « progrès offert » (cartes avec cases déjà remplies) augmente la persévérance. Les chiffres 34 % contre 19 % de cartes terminées circulent mais je n'ai pas pu les confirmer dans l'article. **[incertain]**

Qualité : effets réels mais mesurés sur **des achats**, pas sur du travail créatif. La récompense y est annoncée et tangible (un café), ce qui est le cas que Deci 1999 déconseille pour la motivation intrinsèque. **[déduction]** : on peut utiliser le gradient comme **information de position** (« 4 quêtes sur 6 pour la démo réseau ») sans en faire un levier de pression.

Implications :
- Une jauge de progrès par étape (démo) est justifiée : le gradient vers le but est le mieux documenté des effets de ce document.
- **Le ralentissement après la récompense** est un danger pour un projet long : après une grosse démo, on est tenté de s'arrêter. Chaque étape doit finir en **ouvrant la suivante** (une première quête « facile » visible).
- Le progrès offert : la carte peut montrer les prérequis déjà acquis (« tu as déjà lu l'architecture de fire2 : 1/5 fait »), à condition que ce soit **vrai**.

Ce que ça interdit : fausses cases pré-remplies, barre de progression truquée, récompense finale unique après des mois.

### 3.6 Plans si-alors (implementation intentions) [lu en partie]

Gollwitzer & Sheeran 2006 (Advances in Experimental Social Psychology, 38, 69-119) : **94 tests indépendants, plus de 8 000 participants, d = 0,65** sur l'atteinte du but, en plus de l'intention seule. Chiffre vérifié dans la reprise du chapitre de Parks-Stamm et Gollwitzer (2009), que j'ai lu ([PDF Konstanz](https://kops.uni-konstanz.de/server/api/core/bitstreams/eb48c8cf-7855-478e-90ec-1ea6d44f8252/content)), qui cite aussi un d = 0,54 pour l'oubli d'agir. **[mesure tierce]** Le même chapitre liste des **coûts** : les plans si-alors rendent plus difficile de repérer d'autres occasions utiles, et peuvent nuire à d'autres buts menés en parallèle.

Implication : à l'ouverture d'une quête, proposer (sans l'imposer) d'écrire **« Si [moment précis], alors [première action de 10 minutes] »**, par exemple « Si je me mets au bureau mardi soir, alors j'ouvre `docs/ARCHITECTURE.md` et je lance le test réseau ». C'est une aide, pas une obligation, et l'XP ne dépend pas de l'avoir rempli. Les personnes qui n'ont pas de créneau fixe ne sont pas pénalisées.

Ce que ça interdit : rendre le plan obligatoire, ou le noter ; rappels automatiques insistants.

### 3.7 Effet nouveau départ (fresh start) [lu en partie]

**Dai, Milkman & Riis 2014** (Management Science) : trois études d'archives ; les recherches « diet », les visites en salle de sport et les engagements d'objectifs augmentent après des repères temporels (début de semaine, de mois, d'année, de semestre, anniversaire). Exemples cités dans l'article : les recherches de « diet » augmentent de 14,4 % en début de semaine, 3,7 % en début de mois, 82,1 % en début d'année ; les visites en salle de sport montent de 33,4 % en début de semaine, 14,4 % en début de mois, 47,1 % en début de semestre. [PDF lu](https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf). **[mesure tierce]** Études **observationnelles**.

**Dai, Milkman & Riis 2015** (Psychological Science) : cinq **expériences** en laboratoire. Rappeler un repère qui marque un nouveau début augmente l'intention de lancer un objectif, en partie parce qu'il sépare du « moi passé imparfait ». [PDF lu en partie](https://anderson-review.ucla.edu/wp-content/uploads/2021/03/Dai-Milkman-Riis_2015_TemporalLandmarks_APS_0956797615605818.pdf). **[mesure tierce]** Ce sont des **intentions** déclarées, pas des actes.

Qualité : effet réel et assez bien établi pour l'**initiation**, plus faible pour la persistance. Implication directe pour la pause : **un retour après trois semaines est un nouveau départ**, à traiter comme tel (voir 4.1).

### 3.8 Autocompassion et reprise après un raté [lu en partie + résumé]

**Breines & Chen 2012** (PSPB, 38, 1133) : quatre expériences d'étudiants (n de 69 à 103 par étude). Après un échec ou une faute, les personnes invitées à se traiter avec bienveillance ont montré **plus** de motivation à s'améliorer (et plus de temps passé à réviser pour un test suivant dans l'une des études : 33 % de plus d'après un article de presse que je n'ai pas vérifié) que celles à qui on a renforcé l'estime de soi ou qui ont reçu une distraction. [PDF lu en partie](https://static1.squarespace.com/static/50f6f441e4b08191027c661d/t/51663d46e4b060cd9194ed75/1365654854068/Breines+&+Chen+2012+PSPB.pdf). **[mesure tierce]** Échantillons petits, tâches courtes. **[incertain]** pour des mois de travail.

**Sirois, Kitner & Hirsch 2015** (Health Psychology) : méta-analyse de 15 échantillons (N = 3 252) ; corrélation moyenne r = 0,25 entre autocompassion et comportements de santé. [PubMed](https://pubmed.ncbi.nlm.nih.gov/25243717/) **[résumé]** ; corrélation, donc pas de causalité démontrée.

**Effet « what-the-hell » (Polivy & Herman) et effet de violation d'abstinence (Marlatt)** [secondaire] : après un écart, certaines personnes abandonnent complètement. Je n'ai pas trouvé de revue solide ; les synthèses disent que la preuve est moins solide que la renommée du terme. **[incertain]**

Implication : après une longue pause, le premier message du jeu doit **normaliser** (« les pauses sont normales ; voici où tu en étais ; voici une première quête de 20 minutes »), jamais punir ni culpabiliser. Le raté (un test qui échoue, une quête abandonnée) doit être un état **neutre**.

### 3.9 Séries (streaks) [résumé]

**Silverman & Barasch 2023** (Journal of Consumer Research, 49 (6), 1095-1117), sept études : quand une série d'au moins trois répétitions est affichée comme **intacte**, les gens répètent plus le comportement que quand la même série est affichée comme **cassée**. L'effet porte sur l'**affichage** dans le journal, non sur ce que la personne a fait. Il est plus fort quand on se blâme soi-même de la rupture, et plus faible quand on peut **réparer** la série. Dans une étude de salle de sport sur une appli, environ 66 % ont refait un exercice avec une série intacte, environ 58 % avec une série cassée (chiffres d'une synthèse de presse, non vérifiés dans l'article). Sources : [page de l'éditeur](https://academic.oup.com/jcr/article/49/6/1095/6590889) (je n'ai pas eu le texte), [Psychology Today](https://www.psychologytoday.com/us/blog/ulterior-motives/202306/how-broken-streaks-sap-motivation). **[résumé]** Je n'ai pas vérifié l'affirmation selon laquelle les séries cassées font abandonner la plateforme : **[incertain]**.

Lecture : les séries **marchent à court terme** (tant qu'elles sont intactes) et fabriquent une **perte** à la rupture, qui est précisément le moment où le joueur est le plus fragile. Pour un projet de plusieurs mois avec des pauses normales (examens, travail, vacances), c'est mal adapté. **[déduction]**

Décision : **pas de série**. Si on veut montrer la régularité, afficher un **historique de jours actifs** sans chaîne, sans comptage consécutif, sans réinitialisation (voir principe P4).

### 3.10 Engagement social [lu en partie]

Sailer & Homner 2020 : la combinaison compétition + collaboration est meilleure que la compétition seule ; la compétition entre personnes de niveaux très différents peut être « unattainable » pour les moins forts. Hamari 2014 (via les études IBM Beehive) : certains utilisateurs veulent être en haut du classement, pour d'autres il suffit d'y apparaître, d'où des comportements distincts. Nicholson 2013 (cité dans la synthèse UCLA) : un classement a découragé les étudiants du bas du tableau, qui ont voté pour le supprimer. **[résumé]**

Implication : pas de classement. La dimension sociale reste **facultative et sans comparaison** : exporter son progrès pour le montrer à quelqu'un, une page « ce que j'ai démontré » partageable. Détail en 4.3.

### 3.11 Flow : équilibre défi-compétence [résumé]

**Fong, Zaleski & Leach 2015** : méta-analyse de 28 études ; le lien entre équilibre défi-compétence et flow est modéré, et plus faible avec la motivation intrinsèque. Source : [fiche de l'Institute of Coaching](https://instituteofcoaching.org/resources/challenge%E2%80%93skill-balance-and-antecedents-flow-meta-analytic-investigation) ; je n'ai pas lu l'article. **[secondaire]** La revue de journal n'a pas pu être confirmée.

Implication : une quête doit être **un cran au-dessus** de ce que la personne sait déjà faire. Le jeu ne peut pas mesurer ça ; il peut proposer **trois tailles par étape** (échauffement, cœur, défi), avec une preuve claire pour chacune, et laisser choisir. Il ne faut pas garder une quête de 1 à 2 h « cachée » derrière quinze prérequis : trop de difficulté, pas de flow.

### 3.12 Estime de compétence [secondaire]

Stajkovic & Luthans 1998 (Psychological Bulletin, 124 (2), 240-261) : corrélation pondérée de 0,38 entre auto-efficacité et performance au travail (114 études, k = 157, N = 21 616 d'après une notice). Une méta-analyse de 2007 (PubMed 17227155) trouve que la part propre de l'auto-efficacité est petite une fois contrôlées la personnalité, l'intelligence et l'expérience. Sources : [notice 1](https://acnpsearch.tweb-dev.unibo.it/singlejournalindex/57689085), [PubMed 17227155](https://pubmed.ncbi.nlm.nih.gov/17227155/). **[secondaire]** Corrélation, causalité bidirectionnelle probable.

Implication : voir ses propres réussites passées (un « journal des preuves ») nourrit la croyance « je peux le faire ». C'est utile le jour où la quête « snapshots » fait peur. À faire : afficher à côté d'une quête difficile **une preuve déjà validée qui a demandé le même type d'effort**. Pas de promesse causale.

### 3.13 Effet IKEA [résumé]

Norton, Mochon & Ariely 2012 (Journal of Consumer Psychology, 22 (3), 453-460) : les gens valorisent plus ce qu'ils ont assemblé eux-mêmes, **à condition d'avoir réussi** ; démonter ou ne pas finir ne l'augmente pas. Quatre études, boîtes IKEA, origami, Lego. Source : manuscrit à [Harvard DASH](https://dash.harvard.edu/handle/1/12136084) (non lu en entier). **[résumé]**

Implication : ne pas fournir de « correction » prête à copier, parce que ce qu'on a construit soi-même est plus attaché à l'envie de continuer. C'est cohérent avec la consigne du projet (l'auteur code les snapshots lui-même) et ça change le jeu : la quête donne **un critère de réussite**, pas la solution.

### 3.14 Récompenses variables [secondaire]

Le mécanisme (récompenses aléatoires, rythme variable) est celui des jeux de hasard. Zendle & Cairns 2018 (PLOS ONE) trouvent un lien entre dépenses en « loot boxes » et gravité du jeu problématique (η² = 0,004 pour d'autres achats ; la réplication de 2019 trouve η² = 0,051 pour les loot boxes) ; sens de la causalité incertain, selon les auteurs. [réplication](https://pure.york.ac.uk/portal/en/publications/loot-boxes-are-again-linked-to-problem-gambling-results-of-a-repl/). **[secondaire]** Je n'ai pas trouvé d'étude qui compare récompenses variables et fixes pour la motivation à long terme d'un travail.

Décision : **aucune récompense aléatoire**. Pour un public d'apprenti qui tient à son temps libre, une mécanique conçue pour faire revenir est un risque sans bénéfice démontré. **[déduction]**

## 4. Les quatre cas particuliers

### 4.1 La pause sans punition (retour après trois semaines)

Ce que disent les sources :
- Les pauses sont normales et le jeu ne doit pas les coder comme un échec (Deci 1999, Ryan & Deci 2020 : culpabilité = motivation de moindre qualité).
- Le retour est un **nouveau départ** (Dai 2014, 2015 : un repère « nouveau début » augmente les intentions de relancer).
- La rupture d'une série coûte (Silverman & Barasch 2023), donc il n'y a pas de série.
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
                     [changer d'étape] [rester sans rien faire]
          4. proposition d'un plan si-alors (facultatif)
          5. aucune perte : XP, niveaux, quêtes ouvertes intacts
```

Règles : les seuils de temps ne changent **ni l'XP, ni les quêtes, ni les titres**. Pas de message du type « tu nous as manqué ». Pas de notification : le jeu n'envoie rien, il est hors ligne. Le texte de bienvenue est le même après 15 jours ou après 6 mois.

Test de réussite : un joueur dont la dernière preuve date de 90 jours retrouve exactement le même état (XP, quêtes, cartes) qu'avant la pause et voit un message qui ne contient ni durée en rouge, ni mot de perte.

### 4.2 Le risque que l'XP remplace l'intérêt (surjustification)

Le danger est documenté (Deci 1999 ; Hanus & Fox 2015 ; Mekler 2017). Trois façons pour le jeu de le faire en pratique :
1. le joueur choisit la quête qui donne le plus d'XP plutôt que celle qui l'intéresse ;
2. il fait des quêtes qui ne l'intéressent pas parce qu'elles « font monter » ;
3. il s'arrête quand le jeu devient ennuyeux alors que le projet l'intéresse encore (ou l'inverse).

Garde-fous de conception :
- **L'XP est strictement dérivé** de la progression dans le projet : chaque quête vaut selon sa taille déclarée (1 h = 1 point d'effort), pas selon un barème bonus. Pas de multiplicateur, pas de double XP, pas de quête « rentable ».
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

Il n'y a pas d'arbitre. **Mazar, Amir & Ariely 2008** (Journal of Marketing Research, 45 (6), 633-644) [lu en partie] : les gens trichent « assez pour profiter, pas assez pour perdre leur image d'honnêteté » ; un **rappel moral** juste avant (les dix commandements) a supprimé la triche dans l'expérience 1 (4,2 contre 2,8 sur la mesure de triche ; test F(1, 225) = 5,24, p = 0,023). Un rappel de livres lus ne l'a pas fait. [PDF lu](https://dlab.epfl.ch/teaching/spring2020/cs727/papers/mazar2008dishonesty.pdf) ; une réplication préenregistrée de 2018 (Verschuere et al.) existe, je n'ai pas lu ses résultats : **[incertain]** pour l'effet de rappel. Ces expériences portent sur des **gains d'argent** tirés d'un expérimentateur, pas sur un score qu'on se donne à soi-même.

Pour un jeu **sans gain réel** et sans spectateur, la tricherie n'a que deux coûts : elle ne sert à rien (le jeu ne donne rien de matériel), et elle ment à soi-même sur l'avancement du projet. Les garde-fous :
1. **La preuve est une commande reproductible, pas une case à cocher** : chaque quête indique la commande, la sortie attendue (ou la forme de la sortie), et ce qu'on doit coller dans le journal. Le jeu **ne peut pas** la vérifier (fichier hors ligne), mais le joueur peut la rejouer.
2. **Le coût d'une fausse déclaration est visible plus tard** : la quête suivante dépend de la précédente (si le réseau n'est pas réellement là, la quête snapshot ne marchera pas). Le projet est donc l'arbitre.
3. Un **rappel d'engagement** avant la validation : la phrase « J'ai exécuté la commande et obtenu cette sortie » à cocher, avec la sortie collée. Cela suit le mécanisme de Mazar (attention portée au standard d'honnêteté) sans prétendre qu'il est prouvé dans ce cadre.
4. **Aucune sanction** si le joueur retire une validation : un bouton « annuler cette preuve » restitue l'XP, sans moquerie. Une honnêteté coûteuse produit de l'évitement.
5. Pas d'XP pour « j'ai lu » : seulement pour des **artefacts** (une sortie, un test, une mesure, un fichier).
6. Un **export horodaté** du journal (JSON) permet une revue plus tard, par soi ou par un tiers, mais n'est jamais exigé.

Limite : si le joueur veut tricher, il peut. **[déduction]** C'est acceptable : la seule personne trompée est lui, et le but du jeu est d'aider à avancer, pas de certifier.

## 5. Principes de conception testables

Chaque principe a la forme « le jeu respecte X si... », et se vérifie sur le fichier `fire2-quest.html` (lecture du code ou essai dans un navigateur).

| # | Principe | Le jeu le respecte si... | Source |
|---|---|---|---|
| P1 | L'XP ne se gagne que sur preuve | aucune action du jeu (clic, ouverture, temps passé, nombre de commits) ne donne d'XP sans qu'une preuve ait été saisie (ou cochée avec la sortie collée) | Mazar ; Sailer & Homner (données de processus biaisées) |
| P2 | Pas de pénalité pour une pause | l'état après 90 jours sans ouverture est identique à l'état avant (XP, quêtes, titres), et aucun texte ne contient perte, retard, manqué | Silverman & Barasch ; Ryan & Deci 2020 |
| P3 | Aucune échéance ni compte à rebours | le code ne contient ni `setTimeout` lié à une date limite, ni valeur de date future qui change un état | Deci 1999 (échéances contrôlantes) ; Ryan & Deci 2020 |
| P4 | Pas de série | aucun compteur de jours ou de quêtes consécutifs n'existe ; l'historique montre des jours actifs sans chaîne et sans réinitialisation | Silverman & Barasch 2023 |
| P5 | Pas de récompense annoncée et liée à une tâche | aucune quête n'affiche d'objet, de titre ou de bonus à gagner avant de la faire (les récits peuvent apparaître après) | Deci, Koestner, Ryan 1999 |
| P6 | XP informatif, jamais verrou | toutes les quêtes dont les prérequis **techniques** sont validés sont ouvertes, quel que soit le niveau ; on peut masquer l'XP d'un clic sans rien perdre | Deci 1999 ; Mekler 2017 |
| P7 | Pas de classement ni de comparaison à autrui | l'écran ne contient aucune liste ordonnée de personnes, aucun nombre « mieux que X % » ; les comparaisons sont avec soi-même et factuelles | Hanus & Fox ; Sailer & Homner |
| P8 | Pas de hasard | `Math.random` n'intervient dans aucun gain, aucun tirage, aucune apparition de quête | Zendle & Cairns (prudence) |
| P9 | Chaque session peut finir sur un progrès visible | pour toute étape, il existe une quête de 1 à 2 h au plus avec preuve ; la carte montre ce qui est fait après chaque validation | Amabile & Kramer |
| P10 | Chaque étape finit en ouvrant la suivante | à la validation de la démo d'une étape, la première quête de la suivante est visible, de taille courte (≤ 1 h) | Kivetz 2006 (ralentissement après récompense) |
| P11 | Le retour après pause est un nouveau départ | après ≥ 14 jours, l'écran d'accueil affiche le résumé des acquis, une quête de 20 minutes, et un choix sans valeur par défaut contraignante | Dai, Milkman & Riis ; Breines & Chen |
| P12 | Un échec est neutre | « annuler une preuve », « abandonner une quête » ou « essai échoué » ne retire pas d'XP acquis, ne change pas de couleur d'alerte, et le texte décrit le fait | Amabile & Kramer (revers pèsent plus) ; Breines & Chen |
| P13 | On ne donne pas la solution | une quête décrit un résultat à obtenir, une preuve, des notions et des indices ; aucune quête ne contient de code recopiable complet | Norton, Mochon & Ariely ; consigne du projet |
| P14 | Les données restent au joueur | tout est stocké localement, exportable en JSON, importable, lisible sans le jeu ; aucun appel réseau n'est émis | autonomie (Ryan & Deci) ; contrainte du projet |

Comment tester (méthode, pour l'implémentation) :
- P1, P3, P4, P8, P14 : lecture du fichier avec `grep` (`Math.random`, `setTimeout`, `fetch`, `XMLHttpRequest`, `Date`).
- P2, P11, P12 : test dans un navigateur avec une sauvegarde importée dont les dates sont reculées de 20 et de 90 jours, puis comparaison d'état.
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
| **Plan si-alors** facultatif à l'ouverture d'une quête | d = 0,65 en moyenne | Gollwitzer & Sheeran |
| **Pas de solution** des snapshots, seulement critères, notions, indices | effet IKEA, apprentissage voulu par l'auteur | Norton et al. |
| Un **bouton de masquage de l'XP** | mesurer en pratique si l'XP porte la motivation | Hanus & Fox ; Mekler |
| Journal de preuves exportable | relation sans comparaison ; mémoire d'avancement | Ryan & Deci |

À simplifier : tout ce que les jeux commerciaux font pour **faire revenir** (rappels, événements limités, objets à collectionner). Dans ce projet, personne ne paie, personne ne doit rester : c'est un choix de conception, pas un manque.

À ne pas copier : les modèles de jeu de fidélisation (séries, niveaux de statut, quêtes quotidiennes), construits pour des métriques de rétention que l'auteur n'a pas.

## Incertitudes

- **Transfert** : presque toutes les études portent sur des étudiants, des clients ou des salariés. Aucune ne teste un développeur solo en projet personnel sur des mois. Les principes sont des **hypothèses de conception**, à tester sur l'auteur (voir le bouton de masquage de l'XP et la question mensuelle).
- **Niveau de lecture inégal** : Deci 1999, Sailer & Homner 2020, Hamari 2014, Kivetz 2006, Dai 2014/2015, Mazar 2008, Breines & Chen 2012 et le chapitre de Gollwitzer ont été ouverts en texte intégral (lus en partie). Hanus & Fox 2015, Rodrigues 2022, Silverman & Barasch 2023, Sirois 2015, Amabile 2011, Nunes & Drèze 2006, Zendle & Cairns 2018, Fong 2015, Stajkovic & Luthans 1998 et Norton 2012 ne sont connus que par leurs résumés ou des synthèses. Les chiffres de ces sources sont à vérifier avant publication.
- **Hanus & Fox 2015** : un erratum de 2018 existe et je n'en connais pas le contenu. Les valeurs exactes de l'étude sont donc incertaines.
- **Surjustification** : débat réel entre Deci et coll. et Cameron et Pierce. La taille de l'effet dépend de la méthode.
- **Fresh start** : les effets sur les actes reposent sur des données d'archives ; les expériences portent sur des intentions.
- **Séries** : l'affirmation « une série cassée fait quitter le service » n'est pas confirmée par le texte que j'ai lu.
- **Nouveauté** : un seul article longitudinal (Rodrigues 2022) donne la courbe en U, et je n'ai lu que son résumé.
- **Auto-déclaration** : l'effet des rappels moraux (Mazar 2008) a fait l'objet d'une réplication préenregistrée dont je n'ai pas lu les résultats.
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
- Silverman, J., Barasch, A. et al. (2023). On or off track: how (broken) streaks affect consumer decisions. *Journal of Consumer Research*, 49 (6), 1095-1117. [OUP](https://academic.oup.com/jcr/article/49/6/1095/6590889) ; [Psychology Today](https://www.psychologytoday.com/us/blog/ulterior-motives/202306/how-broken-streaks-sap-motivation). [résumé]
- Fong, C. J., Zaleski, D. J., Leach, J. K. (2015). The challenge-skill balance and antecedents of flow. [fiche](https://instituteofcoaching.org/resources/challenge%E2%80%93skill-balance-and-antecedents-flow-meta-analytic-investigation). [secondaire]
- Stajkovic, A. D., Luthans, F. (1998). Self-efficacy and work-related performance. *Psychological Bulletin*, 124 (2), 240-261. [notice](https://acnpsearch.tweb-dev.unibo.it/singlejournalindex/57689085) ; [PubMed 17227155](https://pubmed.ncbi.nlm.nih.gov/17227155/) (méta-analyse de 2007). [secondaire]
- Norton, M. I., Mochon, D., Ariely, D. (2012). The IKEA effect. *Journal of Consumer Psychology*, 22 (3), 453-460. [Harvard DASH](https://dash.harvard.edu/handle/1/12136084). [résumé]
- Mazar, N., Amir, O., Ariely, D. (2008). The dishonesty of honest people. *Journal of Marketing Research*, 45 (6), 633-644. [PDF](https://dlab.epfl.ch/teaching/spring2020/cs727/papers/mazar2008dishonesty.pdf). [lu en partie]
- Zendle, D., Cairns, P. (2018, 2019). Loot boxes and problem gambling. *PLOS ONE*. [réplication](https://pure.york.ac.uk/portal/en/publications/loot-boxes-are-again-linked-to-problem-gambling-results-of-a-repl/). [secondaire]
- État de fire2 : dépôt cloné en lecture seule, commit `3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7` (2026-12-11), 94 commits ; voir `recherche/CONTEXTE.md`.
