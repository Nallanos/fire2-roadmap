# Jeu : les mécaniques qui tiennent des mois, et celles qui lassent

## En bref

- Le jeu doit servir un projet **solo, sur temps libre, de plusieurs mois**, avec des pauses. Les mécaniques à garder marchent sans autre joueur, sans serveur et sans rappel quotidien.
- Ce qui tient le mieux : **une progression qui est le travail lui-même** (Factorio, Outer Wilds, Codecrafters, Exercism) et **des instruments qui montrent sans juger** (histogrammes Zachtronics, graphe de contributions GitHub sans compteur).
- Ce qui lasse ou nuit : les **séries** (streaks) et tout ce qui punit l'absence. Étude sur 433 138 développeurs : après le retrait des compteurs de séries par GitHub, les séries longues ont diminué, l'activité du week-end a baissé et les « jours à une seule contribution » ont reculé, signe qu'on contribuait pour le compteur ([arXiv 2006.02371](https://ar5iv.labs.arxiv.org/html/2006.02371)). Habitica : les 45 participants d'une étude de terrain ont tous vécu des effets contre-productifs ([Diefenbach et Müssig 2019](https://epub.ub.uni-muenchen.de/77668)).
- Principe retenu **[déduction]** : l'XP ne se gagne que sur **une preuve produite par une commande** que le joueur peut relancer ; aucun compteur de jours ; la pause est invisible dans le jeu.
- Le classement des mécaniques est en section 4, la liste de 20 briques en section 5, la liste noire en section 6.
- Pour fire2 : la roadmap a déjà la bonne forme (étapes qui finissent par une démo, tâches avec preuve). Le jeu doit seulement **rendre visible** ce qui est prouvé : une machine qui s'allume, une carte qui se révèle, un journal. Il ne doit rien ajouter qui demande de la saisie.

## 1. Méthode et limites

Lu en entier (texte extrait de la page) : l'étude arXiv sur les séries GitHub, l'annonce GitHub de mai 2016, l'article de freeCodeCamp sur la disparition des séries, la transcription (107 000 caractères) de l'entretien avec le fondateur de Zachtronics, les articles Game Developer sur Hades, Outer Wilds et Slay the Spire, l'article GamesRadar sur Outer Wilds, la page « About » d'Exercism, la page « how challenges work » de Codecrafters, le billet Boot.dev de janvier 2025, la page FFF-275 de Factorio, la page Metroidvania de Wikipedia, les règles de quête du SRD Starforged, la page « About » d'Advent of Code, la page « overview » de Beeminder, le billet Duolingo sur les séries, le texte de mobbin sur 859 séries.

Non lu, donc marqué [secondaire] ou [incertain] :

- les conférences GDC elles-mêmes (Slay the Spire 2019, Hades 2021, Outer Wilds 2021) : je m'appuie sur la presse spécialisée qui les résume ;
- aucune source primaire sur Stardew Valley, Strava, Nandgame, les cartes de quête ;
- Animal Crossing : propos de développeurs rapportés par la presse ;
- Turing Complete : seulement la fiche Steam.

Étiquettes : **[code]** lu dans le code, **[doc]** affirmé par une page officielle lue, **[étude]** résultat publié, **[secondaire]** rapporté par un tiers ou lu seulement dans un résumé de recherche, **[déduction]** mon raisonnement, **[incertain]** non vérifié. Les chiffres de Duolingo viennent de son propre billet, sans taille d'échantillon ni méthode **[doc, non vérifiable]**.

Les citations de pages web renvoient à l'URL ; je n'ai pas de numéros de ligne à donner pour elles (ce ne sont pas des fichiers de code). Pour l'entretien Zachtronics, je cite les repères horaires de la transcription.

## 2. Fiche par jeu ou outil

Pour chaque entrée : la mécanique, pourquoi ça tient ou lasse, la transposition à une roadmap d'ingénierie de sandboxes (Firecracker, réseau, snapshots).

### 2.1 Zachtronics : des histogrammes au lieu de classements

**Mécanique.** Un puzzle est résolu dès que la sortie demandée est produite ; le joueur compare ensuite sa solution (vitesse, taille, coût) à une distribution. Wikipedia le résume : tant que le joueur produit la sortie, le puzzle est considéré comme résolu, puis il peut améliorer ses résultats ([Wikipedia, Zachtronics](https://en.wikipedia.org/wiki/Zachtronics)) **[secondaire]**.

**Source primaire** : le fondateur, dans l'épisode SED 1884 ([transcription](https://softwareengineeringdaily.com/wp-content/uploads/2025/12/SED1884-Zachtronics.txt), repères 0:43:25 à 0:46:54) :

- ils ont d'abord branché des classements, puis « su que les classements étaient mauvais » et fait des **histogrammes** pour SpaceChem, qui ont « très, très bien marché » ;
- raison : on n'a pas besoin d'attribuer le « top 100 de gens qui ont tous copié la meilleure solution », on montre la distribution ;
- on peut ajouter des métriques arbitraires (vitesse, taille, instructions, surface) ; les joueurs optimisent chaque métrique de façon dégénérée, ce qui devient du gameplay ;
- avec Steam, ils ont ajouté des classements d'amis : les classements globaux sont « nuls », ceux d'amis sont « super », car si un ami triche, c'est un problème d'ami ;
- les classements globaux ont fini par être tenus par les fans, plus rigoureux sur les exploits.

**Pourquoi ça tient.** Il y a toujours un « assez bien » (la sortie est correcte) et un « mieux » optionnel qui ne bloque rien. Le joueur se compare à une forme (sa place dans la distribution), pas à des noms. La saisie est nulle : la mesure est automatique.

**Pourquoi ça peut lasser.** Les métriques multiples poussent à l'optimisation dégénérée (propos du fondateur, même repère). **[déduction]** Après un certain nombre de puzzles, on ne joue plus que le score.

**Transposition.** Une démo réussie est un **passage** ; les mesures qui suivent (temps de boot de la VM, latence d'un `exec`, création d'un volume dm-thin, débit réseau) alimentent un **instrument** : un histogramme de **ses propres mesures successives**, avec un repère pour les chiffres de référence publiés (E2B, Firecracker) cités dans les autres documents. Pas de classement entre personnes. La mesure vient d'un fichier produit par un script, pas d'une saisie.

### 2.2 Factorio : production visible et graphe de technologies

**Mécanique.** Les technologies se débloquent en consommant des paquets de science dans des laboratoires. Certaines sont des **technologies déclencheur** : elles se débloquent en faisant une action (fabriquer 50 plaques de fer pour la vapeur, miner du pétrole brut) ([wiki Factorio, Technologies](https://wiki.factorio.com/Technologies)) **[doc]**. L'équipe écrit que science et technologies sont « les principaux mécanismes de progression » et que toutes les entités s'y débloquent ([FFF-275](https://factorio.com/blog/post/fff-275)) **[doc]**. Depuis la 0.15, le joueur choisit entre plusieurs voies, et la refonte de la 0.17 vise une difficulté plus progressive et des endroits de choix plus lisibles (même page).

**Pourquoi ça tient.** La progression et le travail sont la même chose : la science se fabrique avec la production. On voit l'usine grandir. Le graphe est un plan qui dit « voici ce qui est possible ensuite ».

**Pourquoi ça lasse.** Le but final. Selon les résultats de recherche, un commentaire sur FFF-187 dit que lancer la fusée n'a plus de sens avec la science infinie, et FFF-257 remplace la victoire par satellite par une capsule d'évasion ([FFF-257](https://cf-www.factorio.com/blog/post/fff-257)) **[secondaire, non relu]**. Leçon : un but final doit être un **événement visible**, pas un compteur qui continue.

**Transposition.** Le graphe de technologies est exactement une roadmap : on débloque une capacité en ayant fait l'étape de dépendance. Une technologie déclencheur = une tâche débloquée par un **fait mesurable** (une commande donne telle sortie), pas par du temps passé. La production visible = un schéma de fire2 (API, worker, shim, jailer, VM) où chaque boîte s'allume quand sa preuve existe (section 3).

### 2.3 Outer Wilds : la connaissance comme seule progression

**Mécanique.** Après la mort (22 minutes par boucle), le joueur garde ce qu'il sait et rien d'autre ; le journal de bord garde les indices trouvés ([Game Developer](https://www.gamedeveloper.com/design/live-die-repeat-how-i-outer-wilds-i-piques-curiosity-in-an-ambivalent-solar-system)) **[doc]**. Le concepteur dit que la boucle fait de la connaissance « la seule chose qui ait de la valeur » et que le but était un jeu où « la seule raison d'explorer est la curiosité » (même source). Les « Curiosités » sont des lieux cachés accessibles seulement quand on a la connaissance voulue ; tout le reste est un indice vers eux ([GamesRadar](https://www.gamesradar.com/the-making-of-outer-wilds)) **[doc]**. Le sous-genre « Metroidbrainia » (2015) désigne des jeux dont les zones sont ouvertes dès le départ mais verrouillées par ce que le joueur ne sait pas ([Wikipedia, Metroidvania](https://en.wikipedia.org/wiki/Metroidvania)) **[secondaire]**.

**Pourquoi ça tient.** Rien n'est perdu en s'arrêtant : le savoir est dans la tête et dans le journal. La question « que sais-je ? » ne s'efface pas après des semaines. Coût : les concepteurs parlent de « milliers d'heures » de tests pour calibrer les petits moments de découverte (Game Developer, même article).

**Pourquoi ça peut lasser.** Le blocage par ignorance sans indice frustre. Un outil de travail n'a pas le droit de bloquer sur une devinette : le journal doit toujours dire **quelle question est ouverte** **[déduction]**.

**Transposition.** La **porte de connaissance** : pour passer à une étape, répondre à une question vérifiable sur le système (« quelle interface voit la VM ? », « quelle règle fait sortir le paquet ? »), la réponse étant la **sortie d'une commande**, pas du texte libre. Pour les snapshots, que l'auteur code lui-même : la porte porte sur des **notions** (état mémoire, état disque, cohérence), jamais sur du code fourni.

### 2.4 Hades : l'échec fait avancer l'histoire

**Mécanique.** « Enlever la douleur de mourir et de recommencer » était un objectif explicite : le moment de la mort ne doit pas pousser à quitter, il faut « se sentir poussé à explorer plus loin » et ne pas avoir perdu son temps (Greg Kasavin, cité par [Game Developer, 13/02/2020](https://www.gamedeveloper.com/design/how-supergiant-weaves-narrative-rewards-into-i-hades-i-cycle-of-perpetual-death)) **[secondaire, citation d'un entretien]**. Des événements écrits à l'avance sont choisis selon la situation du joueur ; la « réactivité » (sentir que le jeu fait attention à soi) est un but de la conception narrative (même article). Le mode « God Mode » rend le héros plus fort après chaque échec pour que tout joueur voie l'histoire ([Wikipedia, Hades](https://en.wikipedia.org/wiki/Hades_(video_game))) **[secondaire]**.

**Pourquoi ça tient.** Un échec rapporte quelque chose de visible (dialogue, ressource). Échouer ne ressemble pas à une défaite.

**Pourquoi ça lasse.** Je n'ai pas de source fiable sur la lassitude ; seul le titre d'une critique Game Informer (« The Highs And Lows Of Repetition ») est signalé par Wikipedia **[incertain]**.

**Transposition.** « Échouer » = **une commande de preuve qui échoue**. Le jeu copie la sortie d'erreur exacte dans le **journal de bord**, marque l'entrée « tentative » et propose l'indice suivant. Aucune perte. Un boss qui échoue ne retire rien ; il ajoute des pistes (le log, la page de doc à relire) **[déduction]**.

### 2.5 Animal Crossing et Stardew : rythme libre

**Animal Crossing.** Le jeu suit l'horloge réelle. Selon un article tiers, il compare l'heure de la dernière partie à l'heure actuelle et applique la différence d'un coup (fossiles, mauvaises herbes, courrier) ([CheatCC](https://www.cheatcc.com/articles/the-wall-clock-is-the-game-how-animal-crossing-tells-time/)) **[secondaire, non relu]**. Pour New Horizons, le producteur dit que les joueurs ont des horaires différents (tard le soir, tôt le matin) et que la série est liée à l'horloge ([GamesRadar](https://www.gamesradar.com/animal-crossing-new-horizons-developers-think-playing-without-time-travels-best-in-the-long-run)) **[doc, lu]**. Critique : boutiques fermées quand on peut jouer ([CBR](https://www.cbr.com/animal-crossing-stuck-in-the-past/)) **[secondaire]**.

**Stardew Valley.** NPR relève un rythme détendu pour atteindre les objectifs et obtenir les récompenses, et des joueurs « revigorés » plutôt qu'épuisés ([NPR, 24/01/2025](https://www.npr.org/2025/01/24/g-s1-44510/the-legacy-and-future-of-the-farming-game-stardew-valley)) **[secondaire, résumé de recherche]**. Aucune source de conception trouvée sur les « bundles » ni sur l'absence d'échéances **[incertain]**.

**Pourquoi ça tient.** Rien de perdu quand on s'absente ; le monde a avancé pendant l'absence. **Pourquoi ça lasse.** L'horloge réelle impose un horaire.

**Transposition.** On garde la **reprise sans reproche** et on laisse l'horloge : à la réouverture, le jeu ne dit pas combien de temps a passé ; il dit « voilà où tu en étais » (dernière entrée de journal, dernière tâche ouverte, dernière mesure).

### 2.6 Slay the Spire : la mesure au service des décisions

**Mécanique côté concepteurs.** Un serveur de métriques enregistre chaque décision. Les deux mesures principales : combien de fois une carte est choisie quand elle est proposée, et combien de fois elle apparaît dans un deck gagnant. Il y avait 3 graphes au début, au moins 90 ensuite. Il faut « une question précise en tête qu'on ne pourrait pas résoudre en jouant », et « les chiffres ne disent pas comment les choses se sentent » ([Game Developer](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)) **[doc, lu]**. Conférence GDC 2019 non lue.

**Transposition.** Pour l'auteur, le **journal de mesures** de fire2 joue le rôle du serveur de métriques. Une question précise avant chaque graphe ; 3 instruments au départ, pas 90.

### 2.7 Metroidvania : des capacités qui ouvrent des portes

**Mécanique.** Une carte interconnectée dont certaines zones sont inaccessibles tant qu'on n'a pas l'objet, l'arme, la capacité ou **la connaissance** ; les capacités ouvrent des raccourcis ; le créateur Igarashi insiste sur une carte qui encourage l'exploration tout en guidant, et sur la possibilité de savoir où l'on est à tout moment ([Wikipedia, Metroidvania](https://en.wikipedia.org/wiki/Metroidvania)) **[secondaire]**.

**Pourquoi ça tient.** La carte est le plan ; chaque capacité ouvre des portes **déjà vues**, donc on se souvient pourquoi on la cherche. **Pourquoi ça lasse.** Le retour en arrière sans raccourci ; d'où les points de téléportation (même page).

**Transposition.** La roadmap est une carte avec des **portes visibles dès le début** (« Réseau : verrouillé »). Chaque capacité acquise (« la VM sort sur Internet ») ouvre des portes dans d'autres branches. Raccourci : une commande `make demo-<étape>` rejoue la démo en une ligne.

### 2.8 Turing Complete et Nandgame : construire la machine depuis le bas

La fiche Steam de Turing Complete : tout dans un ordinateur se construit à partir d'une porte NAND ; une série de puzzles va des portes NAND à l'arithmétique, à la mémoire, jusqu'à des architectures de CPU complètes ; le simulateur laisse « une liberté totale » ([Steam](https://store.steampowered.com/app/1444480/Turing_Complete/)) **[doc]**. Nandgame : page non lisible sans JavaScript **[incertain]**.

**Pourquoi ça tient.** On possède la machine finale parce qu'on a bâti chaque brique **[déduction]**. **Pourquoi ça peut lasser.** Aucun objectif intermédiaire visible pour qui n'a pas la curiosité de base **[déduction, non sourcé]**.

**Transposition.** « La machine » est fire2 : chaque étape ajoute un composant écrit par l'auteur. Pièces **posées** (preuve réussie) en couleur, pièces **prévues** en trait fin.

### 2.9 Advent of Code : un calendrier, pas de classement

**Mécanique.** Petits puzzles quotidiens en décembre, « n'importe quel langage », « pas besoin de formation en informatique », chaque problème a une solution qui tourne en au plus 15 secondes sur un matériel de dix ans ; l'auteur a **supprimé le classement mondial** ; les puzzles se débloquent à minuit EST parce que c'est l'heure où l'auteur est disponible ([About, 2024](https://adventofcode.com/2024/about)) **[doc, lu]**. Je ne l'ai pas lu dire que la difficulté monte ailleurs que : « en général, les puzzles deviennent plus difficiles avec le temps ».

**Pourquoi ça tient.** Une réponse vérifiable (le site l'accepte ou non), un cadre court.

**Pourquoi ça lasse.** Je n'ai pas de source sur l'abandon en cours de décembre **[incertain]**. Le retrait du classement montre que même l'auteur le juge nuisible à l'ambiance.

**Transposition.** On garde la **réponse vérifiable** et la **donnée personnelle** (chaque joueur a ses propres mesures). On rejette le calendrier.

### 2.10 Codecrafters, Exercism, Boot.dev, Execute Program

**Codecrafters** ([How do challenges work?](https://docs.codecrafters.io/challenges/how-challenges-work.md)) **[doc, lu]** : un dépôt git créé pour vous ; chaque étape est vérifiée par des tests lancés à `git push` ; les tests échouent d'abord puis passent (« TDD-like ») ; les indications arrivent « au bon moment » ; tous les défis sont validés par des centaines de testeurs avant publication ; on change de langage quand on veut. Le site dit : « si c'est facile, tu n'apprends pas ; si les outils sont faux, les répétitions aussi » ([About](https://codecrafters.io/about)). C'est le modèle exact de l'XP sur preuve : la preuve est exécutable, hors du jeu.

**Exercism** ([About](https://exercism.org/about)) **[doc, lu]** : apprendre « doit être stimulant et amusant, pas compétitif, frustrant ou stressant » ; il se concentre « sur le parcours, pas sur la destination » ; il n'utilise pas « des techniques que nous ne voudrions pas voir utilisées sur nous ». Position explicite contre la pression.

**Boot.dev** ([billet de janvier 2025](https://boot.dev/blog/news/bootdev-beat-2025-01)) **[doc, lu]** : la série compte les jours avec une leçon ou un commit ; des « flammes gelées », chères, la sauvent 4 jours ; depuis janvier 2025 les « braises » se chargent quand on fait plus qu'un jour normal et sont consommées avant une flamme quand on manque un jour ; l'auteur écrit qu'« une bonne habitude de code n'a pas besoin d'être 7 jours sur 7, 5 sur 7 est raisonnable ». Boss collectifs mensuels : un billet de septembre 2024 (lien depuis la même page) donne 88 297 514 XP gagnés pour 90 000 000 requis, boss non vaincu. Lecture **[déduction]** : Boot.dev a ajouté des protections pour réparer un défaut de la série. Un résultat de recherche non vérifié sur sa page indique qu'afficher une solution coûte l'XP de la leçon **[incertain]**. Mobbin, sur 859 designs de séries : le gel de série existe parce que rater un jour a été conçu pour sembler catastrophique ([Mobbin](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs)) **[secondaire]**.

**Execute Program** ([notes d'Andy Matuschak d'après un entretien du 24/03/2020](https://notes.andymatuschak.org/zX7RdiHGbHYnkFznUr9VZx7)) **[secondaire, lu]** : une leçon ne se débloque que si ses prérequis ont été **revus** avec succès ; en 2020, une mauvaise réponse a cessé de compter comme échec tant que l'élève finit par donner la bonne (faux négatifs sur les frappes) ; l'intervalle ne baisse que si l'élève « abandonne ». Une **porte par savoir démontré**, tolérante aux faux négatifs.

**Pourquoi ça tient (les quatre).** La preuve est externe et automatique, la tâche petite, l'étape suivante claire. **Pourquoi ça lasse.** Boot.dev et Duolingo ajoutent compteurs, monnaies et séries, donc de la pression.

**Transposition.** Chaque tâche est une étape Codecrafters : **énoncé court, commande, sortie attendue**. Les indices arrivent par paliers (notion, page de doc, forme de la solution sans code). Sur les snapshots, jamais le dernier palier.

### 2.11 Duolingo : les séries et leurs critiques

**Ce que dit Duolingo** ([billet de janvier 2022](https://blog.duolingo.com/how-duolingo-streak-builds-habit/)) **[doc, non vérifiable]** : une nouvelle animation de série a augmenté de 1,7 % la probabilité qu'un nouvel élève soit encore actif 7 jours plus tard ; autoriser 2 gels équipés au lieu d'un a augmenté de 0,38 % le nombre relatif d'actifs quotidiens ; ceux qui atteignent 7 jours ont 3,6 fois plus de chances de finir leur cours ; l'entreprise invoque l'aversion à la perte.

**Critiques.** Mobbin : ces séries « tournent à l'aversion à la perte » et « on cesse de viser un chiffre pour défendre un record » **[secondaire]**. The Decision Lab cite une étude du *Journal of Consumer Research* selon laquelle prolonger la série passe parfois avant l'activité elle-même ; je n'ai pas pu identifier l'étude **[incertain]**. L'effet sur la **rétention** est réel (Duolingo l'a mesuré) ; la question est ce qu'il fait à l'apprentissage et à la pause.

**Risque de rupture.** freeCodeCamp décrit l'« effet au diable » (« je l'ai déjà cassée hier, un jour de plus ») comme danger de la série ([freeCodeCamp](https://www.freecodecamp.org/news/dont-break-the-chain-why-github-s-streaks-will-be-sorely-missed-by-many-4fff90bc2a38/)) **[doc]**.

**Transposition.** Aucune série. On garde le **petit pas** : tâches de 1 à 2 h, une sortie de commande suffit.

### 2.12 Habitica : études d'abandon

Diefenbach et Müssig (*Int. J. Human-Computer Studies* 127, 2019, p. 190-210) : une étude qualitative sur un seul utilisateur (sept thèmes d'effets contre-productifs), puis une étude de terrain avec **45 utilisateurs sur 2 semaines**. **Tous** ont vécu des effets contre-productifs. Le plus fréquent cité : être puni par l'application aux moments les plus productifs parce qu'on n'a pas coché à temps ; un autre : renommer ses tâches en « habitudes sans échéance » pour éviter la punition. La fréquence de ces effets est corrélée à l'idée que le système de récompense est inapproprié, et c'est un prédicteur important de la baisse de motivation ([notice LMU](https://epub.ub.uni-muenchen.de/77668)) **[étude, résumé lu ; article complet non lu]**.

Une étude générale d'attrition (essai sur une appli d'activité physique) a trouvé 32 % et 39 % d'abandon sans différence de durée entre groupe gamifié et groupe de base ([JMIR 2019](https://jmir.org/2019/11/e14645/PDF)) **[secondaire, résumé de recherche]**. Le tableau d'ensemble est mélangé.

**Transposition.** La **punition** est le premier suspect. Le jeu n'en a aucune. Et le jeu doit éviter que la règle soit contournable : si l'on peut gagner de l'XP sans preuve, on le fera pour avancer **[déduction]**.

### 2.13 Beeminder : l'engagement qui punit

**Mécanique** ([overview](https://www.beeminder.com/overview)) **[doc, lu]** : une « ligne rouge » montre où aller ; si on déraille, elle repart de la valeur actuelle ; on fixe un plafond d'argent mis en jeu, qui monte après un déraillement ; on choisit un temps de « répit » ; l'engagement ne s'applique que sur un horizon d'une semaine, donc un changement prend effet une semaine plus tard.

**Pour qui ça marche.** Pour quelqu'un qui veut qu'on le **force**. **Ici non** : il faut un serveur, de l'argent, une punition. On retient seulement l'idée du **délai d'une semaine pour changer un engagement** (pas d'impulsion), non retenue dans les briques : trop de réglages **[déduction]**.

### 2.14 Strava : mesure, social, obsession

Sources faibles : mémoires d'étudiants, petits échantillons. La barre de progression est perçue comme l'élément le plus utile dans une appli de fitness (mémoire de l'université du Cap, [lien](https://open.uct.ac.za/server/api/core/bitstreams/ce29be35-b681-405e-a768-49f6b5cea235/content)) ; certains utilisateurs trouvent les fonctions compétitives stressantes ; une étude publiée dans *Information Technology & People* signale un risque de comportements obsessifs **[secondaire, résumés de recherche non relus]**. Le chiffre des « kudos » vient d'un blog de vendeur **[incertain]**.

**Transposition.** Une barre de progression honnête (X tâches prouvées sur Y) suffit. Le social n'a pas de sens en solo, sauf pour **exporter** une carte à montrer (brique 17).

### 2.15 GitHub : le graphe de contributions et la suppression des séries (2016)

**Fait.** Le 19 mai 2016, GitHub a ajouté les contributions privées anonymisées et écrit : « les séries de code ne figurent plus sur votre graphique de contributions. L'interface simplifiée met l'accent sur le travail que vous faites plutôt que sur la durée de votre activité » ([GitHub Blog](https://blog.github.com/news-insights/product-news/more-contributions-on-your-profile/)) **[doc, lu]**. Le graphe de carrés verts est resté.

**Étude** ([arXiv 2006.02371](https://ar5iv.labs.arxiv.org/html/2006.02371)) **[étude, lue en grande partie]** : 433 138 développeurs, plus de 290 millions de contributions. Après le retrait, les séries longues en cours ont été abandonnées et il y a eu durablement moins de séries longues. Parmi les séries d'au moins 14 jours, celles démarrées début 2016 dépassaient 100 jours dans 4,4 % des cas, contre 2,0 % début 2017 ; la durée moyenne d'une série de plus de 14 jours passe de près de 26 à 22 jours. L'activité du week-end baisse (de 0,09 point pour tous, de 0,28 à 0,34 point pour ceux qui font de longues séries). Les jours à une seule contribution baissent (36 % des jours contre 32 %, et plus de 40 % en fin de longue série avant le changement, environ 36 % après). Les auteurs écrivent qu'ils **spéculent** que les contributions faites pour la série ne sont pas très productives, et que la gamification peut orienter les développeurs « dans des directions inattendues et non voulues ». Les développeurs chinois ont gardé leurs séries au même niveau ; les auteurs avancent des horaires de travail plus lourds.

**Contrepoint.** freeCodeCamp regrettait la disparition : un contributeur avait une série de plus de 1 000 jours liée à des moments de sa vie, et l'auteur a gardé des séries dans sa propre plateforme ([freeCodeCamp](https://www.freecodecamp.org/news/dont-break-the-chain-why-github-s-streaks-will-be-sorely-missed-by-many-4fff90bc2a38/)) **[doc]**. Une série offre un **récit** d'identité.

**Pourquoi ça compte.** Preuve directe que (a) compter l'activité produit de l'activité de remplissage ; (b) la **carte de chaleur sans compteur** garde le « regarde ce que j'ai fait » sans l'obligation de continuer.

**Transposition.** Frise de **jours actifs sans chiffre de série** et **sans couleur pour les trous** (briques 12 et 13). Pour le récit d'identité, le **journal** le fournit sans compteur.

### 2.16 Jeux de rôle solo papier : Ironsworn

**Mécanique** ([Starforged SRD, Quest Moves](https://rsek.github.io/starforged-srd/moves/quest)) **[doc, lu ; l'Ironsworn d'origine non relu, mêmes principes]** :

- on **jure un vœu**, on écrit sa promesse et on lui donne un **rang** ; un jet initial dit comment on commence ;
- on **marque une progression** « selon le rang du vœu » quand on franchit un obstacle critique, gagne une information utile, finit une expédition périlleuse, obtient une ressource, gagne un soutien ou bat un adversaire notable : une **liste de jalons**, pas du temps passé ;
- à la fin, on lance les dés **contre sa progression** : réussite = récompense sur une piste de legs ; réussite partielle = récompense réduite ; échec = le vœu se défait par une complication, et on choisit d'abandonner ou de **se réengager** (on lance les dés, on efface autant de cases de progression que le plus petit résultat, et le rang du vœu monte) ;
- les coûts d'un abandon sont **narratifs** (un lien perd la foi, quelqu'un paie le prix), jamais une remise à zéro des acquis.

**Pourquoi ça tient.** On peut poser le jeu pendant un mois : le vœu reste écrit. Le **journal** est le centre du jeu. Le vœu est une promesse personnelle : aucune autorité, donc aucune pression sociale **[déduction]**.

**Pourquoi ça peut lasser.** Le jeu repose sur la volonté de remplir le journal ; sans l'envie, rien ne se passe. Donc le journal de bord doit se remplir **presque seul** (sortie de commande).

**Transposition.**

1. **Le vœu a un rang** : chaque étape se jure avec une taille ; la progression se marque aux **jalons** (preuves), pas aux heures.
2. **Le réengagement** : une étape trop dure ne se « rate » pas, elle se **redécoupe** ou change de taille ; les preuves déjà acquises restent.

### 2.17 Cartes de quête et kits de maquette : le tangible

Aucune source de conception sur les cartes de quête **[incertain]**. Pour les kits, la source utile est l'**effet IKEA** : en quatre études (meubles IKEA, origami, Lego), les gens valorisent plus ce qu'ils ont assemblé, jugent leurs créations d'amateur proches de celles d'experts, et l'effet **disparaît si l'on ne termine pas** l'assemblage ou si on le démonte (Norton, Mochon, Ariely, *J. Consumer Psychology* 22(3), 2012, [SSRN](https://papers.ssrn.com/abstract=1777100)) **[étude, résumé lu]**.

Sur la « petite victoire » : Amabile et Kramer, à partir de près de 12 000 entrées de journal de 238 personnes dans 26 équipes, concluent que le progrès dans un travail qui a du sens est le premier moteur positif, et que les revers pèsent 2 à 3 fois plus que le progrès ([HBS Working Knowledge](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity)) **[secondaire, résumé de recherche]**.

**Transposition.** (a) Une **carte de tâche** : énoncé, commande, preuve attendue, trois paliers d'indices, imprimable. (b) Le **kit** : fire2 assemblé pièce par pièce ; une pièce non terminée ne compte pas (cohérent avec « XP sur preuve »). (c) Éviter tout revers visible.

## 3. Schéma : le flux d'une preuve

```
   tâche T (1 à 2 h)                     machine du joueur (hors jeu)
  +------------------+   lance      +------------------------------+
  | énoncé court     |------------->| commande de preuve (make ..) |
  | commande         |              +--------------+---------------+
  | sortie attendue  |                             | écrit
  | indices 1-2-3    |                             v
  +------------------+              +------------------------------+
        ^                           | reçu : date, commande, sortie|
        |                           | (fichier texte, lisible)     |
        |                           +--------------+---------------+
        |                                          | collé / importé
        | l'échec = entrée de                      v
        | journal, aucune perte     +------------------------------+
        +---------------------------|   fire2-quest.html (hors     |
                                    |   ligne, localStorage)       |
                                    +--+-------+--------+------+---+
                                       |       |        |      |
                                       v       v        v      v
                                      XP    pièce    carte   journal   instrument
                                    (1 fois  de la   se      de bord   (histogramme
                                    par      machine révèle            de mesures)
                                    preuve)  s'allume
```

Règles du flux **[déduction]** :

- le reçu est la seule source d'XP ; un reçu rejoué ne rapporte rien de plus ;
- le jeu ne vérifie pas la vérité du reçu (solo, hors ligne) mais sa **forme** (la ligne attendue est présente) ; tricher ne trompe que soi-même ;
- tout échec produit une entrée de journal, jamais une perte.

## 4. Classement des mécaniques

Critères : **S** utile seul ; **H** hors ligne ; **P** sur preuve ; **N** sans punition ; **M** coût de saisie minime. Cases : oui, partiel, non. C'est mon jugement **[déduction]**, appuyé sur les sections 2.

| Mécanique | S | H | P | N | M | Remarque |
|---|---|---|---|---|---|---|
| Histogramme de ses propres mesures (Zachtronics) | oui | oui | oui | oui | oui | sans classement entre personnes |
| Classement global | non | non | partiel | non | oui | écarté par le fondateur de Zachtronics et par Advent of Code |
| Classement d'amis | non | non | partiel | partiel | oui | inutile en solo |
| Graphe de technologies, carte à portes (Factorio, Metroidvania) | oui | oui | oui | oui | oui | portes visibles dès le début |
| Porte de connaissance et journal (Outer Wilds) | oui | oui | partiel | oui | oui | avec une sortie de commande |
| Échec = entrée de journal (Hades) | oui | oui | oui | oui | oui | l'échec rapporte du texte |
| Reprise sans reproche (Animal Crossing sans horloge) | oui | oui | non | oui | oui | pas de lien avec la date |
| Étapes vérifiées par tests (Codecrafters) | oui | oui | oui | oui | partiel | il faut un script de preuve |
| Vœu à rang, jalons, réengagement (Ironsworn) | oui | oui | partiel | oui | partiel | jalons = preuves |
| Leçons courtes et revue espacée (Execute Program) | oui | partiel | oui | partiel | oui | revue : hors périmètre |
| XP et niveaux qui ne baissent jamais | oui | oui | oui | oui | oui | l'XP vient de preuves seulement |
| Boss collectif (Boot.dev) | non | non | oui | oui | oui | collectif : écarté |
| Série de jours | oui | oui | non | non | oui | contraire à « une pause ne coûte rien » |
| Série avec gel, braises ou réparation | oui | oui | non | partiel | partiel | rustine de la série |
| Points d'habitude avec perte de vie (Habitica) | oui | partiel | non | non | non | 45 utilisateurs, tous touchés |
| Mise d'argent (Beeminder) | non | non | partiel | non | partiel | serveur et paiement |
| Boutique et monnaie de pénurie | oui | oui | non | partiel | partiel | achète du confort, pas du savoir |
| Compteur de commits | oui | oui | non | oui | oui | produit de l'activité de remplissage |
| Carte de chaleur sans compteur (GitHub) | oui | oui | oui | oui | oui | sans colorer les trous |
| Kudos, fil social (Strava) | non | non | non | oui | partiel | pas de public en solo |

## 5. Vingt briques réutilisables

Chaque brique : ce qu'elle fait, d'où vient l'idée, critères respectés (S H P N M comme en section 4 ; « sans P » = la brique n'a pas de rapport à la preuve).

1. **Reçu de preuve.** Une commande écrit un petit fichier texte (date, commande, extrait de sortie) ; le jeu lit ce fichier. *Codecrafters.* S H P N M.
2. **XP à l'unité de preuve.** Une preuve donne l'XP fixé par la tâche, une seule fois ; jamais d'XP au nombre de commits, d'heures ou de lignes. *Étude GitHub, jours à une seule contribution.* S H P N M.
3. **Machine visible.** Le schéma de fire2 (API, base, worker, shim, jailer, VM, agent) ; chaque boîte passe de contour à pleine couleur quand sa preuve existe. *Factorio, kit de maquette.* S H P N M.
4. **Carte qui se révèle.** Les étapes futures sont visibles en filigrane (nom et question) ; le détail apparaît à l'approche. *Metroidvania, Outer Wilds.* S H P N M.
5. **Porte de connaissance.** Pour ouvrir une étape, coller la sortie d'une commande qui prouve qu'on a compris. *Metroidbrainia, Execute Program.* S H P N, saisie partielle.
6. **Journal de bord automatique.** Chaque reçu, réussi **ou raté**, ajoute une entrée datée ; une ligne libre reste facultative. *Outer Wilds, Ironsworn.* S H P N M.
7. **Échec utile.** Une preuve ratée enregistre le message exact et propose l'indice suivant ; rien n'est retiré. *Hades.* S H P N M.
8. **Boss = démo.** Fin d'étape : une démo enchaînée (par exemple un `curl` depuis la VM), preuve = la sortie complète. *Boss de Boot.dev, étapes de Codecrafters.* S H P N M.
9. **Instrument qui s'allume sur mesure.** Un cadran (boot, exec, volume, réseau) reste éteint jusqu'à la première mesure réelle, puis affiche un histogramme de **ses propres** mesures. *Zachtronics.* S H P N M.
10. **Repère de référence.** Sur l'histogramme, un trait pour un chiffre publié avec sa source, jamais pour une personne. *Zachtronics, adapté.* S H P N M.
11. **Vœu à rang.** Chaque étape se « jure » avec une taille ; la progression se marque aux jalons. *Ironsworn.* S H N, partiel sur P et M.
12. **Frise des jours actifs sans compteur.** Les jours avec une preuve sont marqués ; aucun total de jours d'affilée, aucune couleur pour les jours vides. *Graphe GitHub sans séries.* S H P N M.
13. **Reprise douce.** À la réouverture : dernière entrée, dernière tâche ouverte, dernière mesure ; aucun message sur l'absence. *Animal Crossing sans horloge, Outer Wilds.* S H N M, sans P.
14. **Réengagement.** Une étape trop lourde se découpe ou change de taille ; les preuves acquises restent. *Ironsworn.* S H P N M.
15. **Paliers d'indices.** Trois paliers : notion, page de doc, forme de la solution **sans code** ; consulter un indice ne coûte rien. *Codecrafters, Boot.dev inversé.* S H N M, sans P.
16. **Carte de tâche.** Fiche d'une page : énoncé, commande, sortie attendue, indices ; imprimable. *Cartes de quête, kit de maquette.* S H P N M.
17. **Export portfolio.** Le jeu exporte la machine et le journal en un fichier statique à montrer. *Effet IKEA.* S H P N M.
18. **Raccourci débloqué.** Une fois l'étape passée, `make demo-<étape>` rejoue la démo en une ligne et rallume un cadran. *Metroidvania.* S H P N M.
19. **Sauvegarde et export.** Progression dans le navigateur, exportable et importable en JSON ; aucun compte. S H N M, sans P.
20. **Niveaux sans perte.** Les niveaux ne font que monter ; l'XP ne baisse jamais ; aucun déclin avec l'inactivité. *Habitica inversé.* S H N M, sans P.

## 6. Liste noire

1. **Séries (streaks) de jours.** Étude GitHub : séries longues abandonnées au retrait, travail du week-end, jours à une seule contribution ([arXiv](https://ar5iv.labs.arxiv.org/html/2006.02371)). Le projet est un loisir, la règle est « une pause ne coûte rien ». Même avec gel ou braises, le principe reste de défendre un record (Mobbin).
2. **XP au nombre de commits, de lignes ou d'heures.** L'étude GitHub montre des contributions minimales pour tenir la série (plus de 40 % des jours en fin de longue série). Le jeu récompenserait le bruit.
3. **Perte d'XP, de vies, de niveau ou de « santé ».** Habitica : tous les participants subissent des effets contre-productifs, dont la punition aux moments productifs ([Diefenbach et Müssig](https://epub.ub.uni-muenchen.de/77668)). Amabile : les revers pèsent 2 à 3 fois plus que le progrès **[secondaire]**.
4. **Calendrier ou minuteur imposé** (défi du jour, saison, événement limité). Animal Crossing est critiqué pour son horloge ; Advent of Code l'explique par la disponibilité de son auteur, pas par un bénéfice pour le joueur.
5. **Classements globaux, comparaison avec des inconnus.** Le fondateur de Zachtronics les juge mauvais ; Advent of Code a supprimé le sien ; en solo, il n'y a personne.
6. **Monnaie de pénurie pour « acheter » une protection** (gels de série payants, potions). Boot.dev vend la protection d'un défaut qu'elle a créé. Dans un projet gratuit et personnel, aucun sens.
7. **Pénalité pour avoir regardé un indice.** Cela pousse à ne pas demander d'aide (le cas Boot.dev reste à vérifier). Ici : indice gratuit, preuve exigée dans tous les cas.
8. **Verrous par durée** (attendre 24 h, énergie). Aucun lien avec la connaissance ; contraire au rythme libre.
9. **Preuve par déclaration seule** (case cochée sans sortie). Casse l'ancrage sur la preuve ; les utilisateurs d'Habitica contournent les règles qu'ils jugent injustes (renommer les tâches).
10. **Récompense aléatoire (coffre, tirage).** Aucun lien avec la preuve ; rien dans les sources lues ne la justifie **[déduction]**.
11. **Écran de fin sans événement.** Factorio : un but qui ne mène nulle part a dû être refait **[secondaire]**. Mieux vaut un boss-démo final réel.
12. **Notifications et rappels.** Contraires à « une pause ne coûte rien » ; inutiles hors ligne.
13. **Texte libre obligatoire pour progresser.** L'effort doit aller dans le code, pas dans le jeu.
14. **Cinq mesures affichées en classement.** Optimisation dégénérée (fondateur de Zachtronics) : on ne travaille plus que la mesure facile. Trois instruments au départ.

## 7. Ce que ça change pour fire2

**À copier.**

- **Étapes vérifiées par tests** (Codecrafters) pour toutes les tâches : un script de preuve par tâche, versionné dans le dépôt de la roadmap.
- **Instruments de mesure** à la Zachtronics : l'auteur a des chiffres à produire (boot, exec, dm-thin) ; un histogramme de ses propres mesures donne un retour sans jugement.
- **Journal de bord** à la Outer Wilds : l'auteur apprend, ses sorties d'erreur sont de la connaissance. Pour les snapshots, cela permet de donner des **questions et des notions** sans donner la solution.
- **Vœu à rang** et **réengagement** d'Ironsworn : une étape peut se redécouper sans honte.

**À simplifier.** Pas de monnaie, pas de boutique, pas de classes de personnage : XP, niveaux et pièces de machine suffisent. Trois instruments au départ.

**À ne pas copier.** Séries et protections de séries (Duolingo, Boot.dev), classement et social, punition de l'absence (Habitica, Beeminder).

**Sur l'ordre réseau puis snapshots.** Ce document ne tranche pas la technique. Côté jeu, une carte avec **deux portes visibles** (« réseau », « snapshots ») fonctionne quel que soit l'ordre ; le jeu ne doit pas figer l'ordre **[déduction]**.

**Lien avec le code.** Le réseau de la VM n'a que `lo` : `docs/ARCHITECTURE.md` ligne 39, « network (only `lo`) » ([lien](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39)) **[code]**. La première porte « le réseau » est donc réellement fermée et donne une première démo claire (la VM sort sur Internet). La section « Running the integration tests » du même fichier commence ligne 82 **[code]** : un script de preuve peut réutiliser ces tests (non relu en détail).

## Incertitudes

- Les conférences GDC (Slay the Spire, Hades, Outer Wilds) ne sont pas lues ; je cite la presse qui les résume. Les chiffres de Duolingo ne sont pas vérifiables.
- Aucune source primaire sur Stardew, Strava, Nandgame, les cartes de quête ; les études Strava sont des mémoires d'étudiants.
- L'étude Habitica compte 45 utilisateurs sur 2 semaines ; je n'ai lu que le résumé, et je n'ai pas trouvé d'étude d'abandon à grande échelle propre à Habitica.
- L'étude GitHub est observationnelle, sur un événement unique ; les auteurs parlent d'hypothèses pour la qualité du travail.
- « Les séries sont mauvaises » n'est pas démontré pour tout le monde : freeCodeCamp et Duolingo rapportent des bénéfices (identité, achèvement). Mon choix de les écarter vient du contexte (solo, loisir, pauses attendues), pas d'une preuve universelle.
- Les classements de la section 4 sont mon jugement. Aucune de ces mécaniques n'a été testée avec le public cible.
- Le coût de saisie d'un reçu de preuve n'est pas mesuré ; à tester dans le jeu.

## Sources

Lues (texte extrait) :

- [Entretien Zachtronics, SED 1884, transcription](https://softwareengineeringdaily.com/wp-content/uploads/2025/12/SED1884-Zachtronics.txt)
- [GitHub Blog, More contributions on your profile, 19/05/2016](https://blog.github.com/news-insights/product-news/more-contributions-on-your-profile/)
- [Étude arXiv 2006.02371, How Gamification Affects Software Developers (ar5iv)](https://ar5iv.labs.arxiv.org/html/2006.02371)
- [freeCodeCamp, Don't break the chain](https://www.freecodecamp.org/news/dont-break-the-chain-why-github-s-streaks-will-be-sorely-missed-by-many-4fff90bc2a38/)
- [Game Developer, Hades, 13/02/2020](https://www.gamedeveloper.com/design/how-supergiant-weaves-narrative-rewards-into-i-hades-i-cycle-of-perpetual-death)
- [Game Developer, Outer Wilds et la curiosité](https://www.gamedeveloper.com/design/live-die-repeat-how-i-outer-wilds-i-piques-curiosity-in-an-ambivalent-solar-system)
- [GamesRadar, The making of Outer Wilds](https://www.gamesradar.com/the-making-of-outer-wilds)
- [Game Developer, Slay the Spire et les données](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)
- [GamesRadar, Animal Crossing New Horizons](https://www.gamesradar.com/animal-crossing-new-horizons-developers-think-playing-without-time-travels-best-in-the-long-run)
- [Factorio FFF-275](https://factorio.com/blog/post/fff-275) et [wiki Technologies](https://wiki.factorio.com/Technologies)
- [Codecrafters, How do challenges work?](https://docs.codecrafters.io/challenges/how-challenges-work.md) et [About](https://codecrafters.io/about)
- [Exercism, About](https://exercism.org/about)
- [Boot.dev Beat, janvier 2025](https://boot.dev/blog/news/bootdev-beat-2025-01)
- [Duolingo, How Duolingo streak builds habit](https://blog.duolingo.com/how-duolingo-streak-builds-habit/)
- [Mobbin, 859 designs de séries](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs)
- [Starforged SRD, Quest Moves](https://rsek.github.io/starforged-srd/moves/quest)
- [Advent of Code, About 2024](https://adventofcode.com/2024/about)
- [Beeminder, overview](https://www.beeminder.com/overview)
- [Wikipedia, Metroidvania](https://en.wikipedia.org/wiki/Metroidvania), [Zachtronics](https://en.wikipedia.org/wiki/Zachtronics), [Hades](https://en.wikipedia.org/wiki/Hades_(video_game))
- [Steam, Turing Complete](https://store.steampowered.com/app/1444480/Turing_Complete/)
- [Notice LMU, Diefenbach et Müssig 2019](https://epub.ub.uni-muenchen.de/77668)
- [Notes d'Andy Matuschak sur Execute Program](https://notes.andymatuschak.org/zX7RdiHGbHYnkFznUr9VZx7)
- [fire2, docs/ARCHITECTURE.md à 3ab2f45](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md)

Connues par résumés de recherche seulement : [Norton, Mochon, Ariely 2012](https://papers.ssrn.com/abstract=1777100), [Amabile et Kramer, HBS](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity), [NPR sur Stardew Valley](https://www.npr.org/2025/01/24/g-s1-44510/the-legacy-and-future-of-the-farming-game-stardew-valley), [CheatCC](https://www.cheatcc.com/articles/the-wall-clock-is-the-game-how-animal-crossing-tells-time/), [CBR](https://www.cbr.com/animal-crossing-stuck-in-the-past/), [JMIR 2019](https://jmir.org/2019/11/e14645/PDF), [mémoire UCT sur Strava](https://open.uct.ac.za/server/api/core/bitstreams/ce29be35-b681-405e-a768-49f6b5cea235/content), [FFF-257](https://cf-www.factorio.com/blog/post/fff-257).
