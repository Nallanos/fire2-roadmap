# Jeu : les mécaniques qui tiennent des mois, et celles qui lassent

## En bref

- Le jeu doit servir un projet **solo, sur temps libre, de plusieurs mois**, avec des pauses. Les mécaniques à garder marchent sans autre joueur, sans serveur et sans rappel quotidien.
- Ce qui tient le mieux : **une progression qui est le travail lui-même** (Factorio, Outer Wilds, Codecrafters, Exercism) et **des instruments qui montrent sans juger** (histogrammes Zachtronics, graphe de contributions GitHub sans compteur).
- Ce qui lasse ou nuit : les **séries** (streaks) et tout ce qui punit l'absence. Étude sur 433 138 développeurs : après le retrait des compteurs de séries par GitHub, les séries longues ont diminué, la part de l'activité faite le week-end a un peu baissé et les « jours à une seule contribution » ont reculé, ce que les auteurs lisent comme le signe qu'on contribuait pour le compteur ([arXiv 2006.02371](https://ar5iv.labs.arxiv.org/html/2006.02371)). Habitica : les 45 participants d'une étude de terrain ont tous vécu des effets contre-productifs, à des degrés divers ([Diefenbach et Müssig 2019](https://epub.ub.uni-muenchen.de/77668)).
- Principe retenu **[déduction]** : l'XP ne se gagne que sur **une preuve produite par une commande** que le joueur peut relancer ; aucun compteur de jours ; la pause est invisible dans le jeu.
- Le point technique central, le **reçu de preuve**, est spécifié en 3.1 et a été essayé dans un vrai navigateur : une ligne de texte `FQ1.<corps>.<somme>` de 0,7 à 2,1 Ko, produite par la commande de preuve et collée dans le HTML (ou lue depuis un fichier). Elle protège contre la copie tronquée, la modification accidentelle et le mélange de deux sauvegardes. Elle ne protège pas contre l'auteur : un fichier HTML hors ligne ne peut garder aucun secret, et c'est sans importance dans un jeu solo.
- La **sauvegarde ne contient que les reçus, les notes et les préférences** (3.4). XP, niveaux et carte se recalculent à l'ouverture : perdre le `localStorage` ou changer de format ne coûte rien tant que les reçus sont dans git.
- Après une pause, les études disponibles (2.18) disent que la durée de l'arrêt compte plus que l'arrêt (retour après une pause de développeurs de cœur : 35 à 55 % ; après un an : 21 à 26 %) et que, pour les programmeurs, la première modification n'arrive en moins d'une minute que dans 10 % des sessions. La reprise doit montrer **la dernière sortie qui a échoué et la prochaine tâche**, pas seulement la dernière entrée.
- Le classement des mécaniques est en section 4, la liste de 20 briques en section 5 (avec des exemples de portes de connaissance en 5.1), la liste noire en section 6, le lien avec la roadmap réelle en section 7.
- Pour fire2 : la roadmap a déjà la bonne forme (étapes qui finissent par une démo, tâches avec preuve). Le jeu doit seulement **rendre visible** ce qui est prouvé : une machine qui s'allume, une carte qui se révèle, un journal. Il ne doit rien ajouter qui demande de la saisie.

## 1. Méthode et limites

Lu en entier (texte extrait de la page) : l'étude arXiv sur les séries GitHub, l'annonce GitHub de mai 2016, l'article de freeCodeCamp sur la disparition des séries, la transcription (107 000 caractères) de l'entretien avec le fondateur de Zachtronics, les articles Game Developer sur Hades, Outer Wilds et Slay the Spire, l'article GamesRadar sur Outer Wilds, la page « About » d'Exercism, la page « how challenges work » de Codecrafters, le billet Boot.dev de janvier 2025, les pages FFF-275 et FFF-257 de Factorio, la page Metroidvania de Wikipedia, les règles de quête du SRD Starforged, la page « About » d'Advent of Code, la page « overview » de Beeminder, le billet Duolingo sur les séries, le texte de mobbin sur 859 séries.

Lu dans une deuxième passe (23/12/2026), en réponse à la relecture :

- les conférences GDC elles-mêmes, par leurs sous-titres automatiques YouTube (pas de diapositives, noms propres parfois déformés ; les repères horaires sont ceux de la vidéo et valent à une minute près, car les sous-titres automatiques sont décalés) : [Slay the Spire, métriques](https://www.youtube.com/watch?v=7rqfbvnO_H0) (35 min, 2019), [Outer Wilds, curiosité et narration](https://www.youtube.com/watch?v=QaGu9tGCNbI) (55 min), [Hades, dialogues](https://www.youtube.com/watch?v=m5KJSAj4afg) (59 min, 2021) et l'[entretien GDC avec le directeur créatif de Hades](https://www.youtube.com/watch?v=Rnlax6eATVY) (1 h 08, 2021) ;
- le code de la page de Nandgame, telle que servie le 23/12/2026 (c'est un fichier JavaScript de 912 Ko, donc lisible sans l'exécuter) ;
- les études sur les pauses et l'abandon : Parnin et Rugaber (PDF), Miller et al. (PDF), Coelho et Valente (version ar5iv), le résumé arXiv de « Will You Come Back to Contribute? » et le résumé de Lally et al. par la British Psychological Society ;
- pour le HTML en un fichier : les pages MDN sur les quotas de stockage et sur `localStorage`, le texte de WCAG 2.2 (en partie, puis 2.5.7 à la relecture), un bug Mozilla sur les origines des fichiers `file:`, et **des essais dans Chromium 161** (étiquette **[mesure locale]**, voir 3.4).

Reste non lu ou sans source primaire, donc marqué [secondaire] ou [incertain] :

- Stardew Valley : l'entretien de l'auteur du jeu lu (Game Developer, « Road to the IGF ») ne dit rien du rythme ni des échéances ; le trou est accepté, aucune brique n'en dépend ;
- Strava : le dossier d'introduction en bourse n'est pas public (dépôt confidentiel annoncé le 02/02/2026 d'après des sites de suivi d'introductions) ; aucune source de conception. Même décision : aucune brique n'en dépend ;
- les cartes de quête : aucune source de conception trouvée ; la brique 16 n'est qu'un format de fiche ;
- Animal Crossing : propos de développeurs rapportés par la presse ;
- Turing Complete : seulement la fiche Steam (pas d'entretien de concepteur trouvé).

Étiquettes : **[code]** lu dans le code, **[doc]** affirmé par une page officielle lue, **[étude]** résultat publié, **[mesure locale]** mesuré ici, le 23/12/2026, sur cette machine, **[secondaire]** rapporté par un tiers ou lu seulement dans un résumé de recherche, **[déduction]** mon raisonnement, **[incertain]** non vérifié. Les chiffres de Duolingo (billet du 31/01/2022) viennent de son propre billet, sans taille d'échantillon ni méthode ; « 3,6 fois plus de chances de finir » est une corrélation **[doc, non vérifiable]**. Une relecture adverse du 23/12/2026 a rouvert les sources et corrigé les points ci-dessus.

Les citations de pages web renvoient à l'URL ; je n'ai pas de numéros de ligne à donner pour elles (ce ne sont pas des fichiers de code). Pour l'entretien Zachtronics, je cite les repères horaires de la transcription.

## 2. Fiche par jeu ou outil

Pour chaque entrée : la mécanique, pourquoi ça tient ou lasse, la transposition à une roadmap d'ingénierie de sandboxes (Firecracker, réseau, snapshots).

### 2.1 Zachtronics : des histogrammes au lieu de classements

**Mécanique.** Un puzzle est résolu dès que la sortie demandée est produite ; le joueur compare ensuite sa solution (vitesse, taille, coût) à une distribution. Wikipedia le résume : tant que le joueur produit la sortie, le puzzle est considéré comme résolu, puis il peut améliorer ses résultats ([Wikipedia, Zachtronics](https://en.wikipedia.org/wiki/Zachtronics)) **[secondaire]**.

**Source primaire** : le fondateur, dans l'épisode SED 1884 ([transcription](https://softwareengineeringdaily.com/wp-content/uploads/2025/12/SED1884-Zachtronics.txt), repères 0:43:25 à 0:46:54) :

- le fondateur avait d'abord branché des classements sur un jeu Flash seul, avant SpaceChem ; il dit ensuite que l'équipe « savait que les classements étaient mauvais » et a fait des **histogrammes** pour SpaceChem, qui ont « très, très bien marché » (0:43:25) ;
- raison : on n'a pas besoin d'attribuer le « top 100 de gens qui ont tous copié la meilleure solution », on montre la distribution ;
- on peut ajouter des métriques arbitraires (vitesse, taille, instructions, surface) ; les joueurs optimisent chaque métrique de façon dégénérée, ce qui devient du gameplay ;
- avec Steam, ils ont ajouté des classements d'amis : les classements globaux sont « nuls », ceux d'amis sont « super », car si un ami triche, c'est un problème d'ami ;
- les classements globaux ont fini par être tenus par les fans, plus rigoureux sur les exploits.

**Pourquoi ça tient.** Il y a toujours un « assez bien » (la sortie est correcte) et un « mieux » optionnel qui ne bloque rien. Le joueur se compare à une forme (sa place dans la distribution), pas à des noms. La saisie est nulle : la mesure est automatique.

**Pourquoi ça peut lasser.** Les métriques multiples poussent à optimiser chacune de façon dégénérée ; le fondateur y voit du gameplay, pas un défaut. Il dit aussi que l'histogramme « ne semble plus aussi efficace qu'avant » : les nouveaux joueurs y réagissent moins, ou les réseaux sociaux n'en parlent plus, il ne sait pas lequel (même transcription, juste après le repère 0:46:36). **[déduction]** Après un certain nombre de puzzles, on ne joue plus que le score.

Attention : l'histogramme de Zachtronics compare à **d'autres joueurs**, amis compris (Wikipedia). L'histogramme de ses propres mesures ci-dessous est une **adaptation** **[déduction]**, pas ce que le studio fait.

**Transposition.** Une démo réussie est un **passage** ; les mesures qui suivent (temps de boot de la VM, latence d'un `exec`, création d'un volume dm-thin, débit réseau) alimentent un **instrument** : un histogramme de **ses propres mesures successives**, avec un repère pour les chiffres de référence publiés (E2B, Firecracker) cités dans les autres documents. Pas de classement entre personnes. La mesure vient d'un fichier produit par un script, pas d'une saisie.

### 2.2 Factorio : production visible et graphe de technologies

**Mécanique.** Les technologies se débloquent en consommant des paquets de science dans des laboratoires. Certaines sont des **technologies déclencheur** : elles se débloquent en faisant une action (fabriquer 50 plaques de fer pour la vapeur, miner du pétrole brut) ([wiki Factorio, Technologies](https://wiki.factorio.com/Technologies)) **[doc]**. L'équipe écrit que science et technologies sont « les principaux mécanismes de progression » et que toutes les entités s'y débloquent (FFF-275, section « 0.17 Science changes ») ([FFF-275](https://factorio.com/blog/post/fff-275)) **[doc]**. Depuis la 0.15, le joueur choisit entre plusieurs voies, et la refonte de la 0.17 vise une difficulté plus progressive et des endroits de choix plus lisibles (même page).

**Pourquoi ça tient.** La progression et le travail sont la même chose : la science se fabrique avec la production. On voit l'usine grandir. Le graphe est un plan qui dit « voici ce qui est possible ensuite ».

**Pourquoi ça lasse.** Je n'ai pas de source sur la lassitude. Ce que dit FFF-257 (lu) : la victoire ne se fait plus en lançant un satellite mais en lançant une « Rocket escape pod » ; raisons données : le joueur doit savoir assez tôt **vers quoi il progresse**, et l'auteur n'aime pas qu'il faille construire d'un coup toutes les chaînes de production des pièces de fusée dès la recherche du silo ([FFF-257](https://cf-www.factorio.com/blog/post/fff-257)) **[doc]**. Une affirmation précédente sur FFF-187 (la fusée n'aurait plus de sens avec la science infinie) n'est pas vérifiée **[incertain]**. Leçon **[déduction]** : montrer le but final tôt, comme un **événement visible**.

**Transposition.** Le graphe de technologies est exactement une roadmap : on débloque une capacité en ayant fait l'étape de dépendance. Une technologie déclencheur = une tâche débloquée par un **fait mesurable** (une commande donne telle sortie), pas par du temps passé. La production visible = un schéma de fire2 (API, worker, shim, jailer, VM) où chaque boîte s'allume quand sa preuve existe (section 3).

### 2.3 Outer Wilds : la connaissance comme seule progression

**Mécanique.** Après la mort (22 minutes par boucle), le joueur garde ce qu'il sait et rien d'autre ([Game Developer](https://www.gamedeveloper.com/design/live-die-repeat-how-i-outer-wilds-i-piques-curiosity-in-an-ambivalent-solar-system)) **[doc]**. Le concepteur Alex Beachum dit que la boucle fait de la connaissance « la seule chose qui ait de la valeur » dans ce monde (même source). Le journal de bord du jeu (Ship Log) n'est pas décrit dans les deux articles lus, mais il l'est dans la conférence GDC (voir plus bas). L'équipe voulait que le joueur ne « collecte que de la connaissance » sur le monde ; les « Curiosités » sont de grands lieux cachés accessibles seulement quand on a la connaissance voulue, et tout le reste du jeu est un indice vers eux ([GamesRadar](https://www.gamesradar.com/the-making-of-outer-wilds)) **[doc]**. Le sous-genre « Metroidbrainia » (2015) désigne des jeux dont les zones sont ouvertes dès le départ mais verrouillées par ce que le joueur ne sait pas ([Wikipedia, Metroidvania](https://en.wikipedia.org/wiki/Metroidvania)) **[secondaire]**.

**Ce que dit la conférence GDC** ([vidéo](https://www.youtube.com/watch?v=QaGu9tGCNbI), sous-titres automatiques ; l'oratrice, narrative designer sur le jeu, se présente sous le prénom Kelsey, l'article Game Developer cite « Alex Beachum » : je suppose une seule personne **[incertain]**) **[doc, lu]** :

- la curiosité est « la seule force motrice » du jeu : aucune mission, aucun objectif imposé ; la connaissance est aussi la seule récompense et la façon de progresser (repères 0:04:33 et 0:04:53) ;
- l'équipe ne mâche pas l'histoire (« on ne croit pas qu'il faille tout expliquer ») mais veut que **garder trace de ce qu'on a appris ne soit pas la partie difficile** : c'est pour cela que l'ordinateur du vaisseau fonctionne comme il le fait. L'inférence reste au joueur, la comptabilité est automatique (0:32:30) ;
- une entrée du journal ne contient que **ce dont l'équipe est certaine à 100 % que le joueur le sait** après avoir lu le texte, sans inférence (0:33:08) ;
- le jeu n'a **aucun point de passage obligé** (« zero gating ») : il faut supposer que le joueur connaît n'importe quelle combinaison d'informations, car tout est accessible dès le départ (0:34:11 à 0:34:24) ;
- si le joueur poursuit une piste et que le jeu répond à une autre question, « la boucle se casse » : les petites intrigues récompensent le progrès au fil de l'eau (0:44:05 à 0:44:34) ;
- l'échec est une progression : le joueur qui meurt en cherchant a appris quelque chose (0:45:44).

**Pourquoi ça tient.** Rien n'est perdu en s'arrêtant : le savoir est dans la tête et dans le journal. La question « que sais-je ? » ne s'efface pas après des semaines. Coût : les concepteurs parlent de « milliers d'heures » de tests pour calibrer les petits moments de découverte (Game Developer, même article).

**Pourquoi ça peut lasser.** Le blocage par ignorance sans indice frustre. Un outil de travail n'a pas le droit de bloquer sur une devinette : le journal doit toujours dire **quelle question est ouverte** **[déduction]**.

**Transposition.** La **porte de connaissance** : pour passer à une étape, répondre à une question vérifiable sur le système (« quelle interface voit la VM ? », « quelle règle fait sortir le paquet ? »), la réponse étant la **sortie d'une commande**, pas du texte libre. Pour les snapshots, que l'auteur code lui-même : la porte porte sur des **notions** (état mémoire, état disque, cohérence), jamais sur du code fourni. Deux règles tirées de la conférence **[déduction]** : (a) une entrée de journal ne dit que ce que les reçus prouvent, rien qu'on suppose, et elle est écrite par le jeu, pas par l'auteur ; (b) un indice ou une porte ne suppose **aucun ordre** entre les tâches faites, puisque la carte laisse ouvertes les deux branches (réseau, snapshots). Exemples concrets en 5.1.

### 2.4 Hades : l'échec fait avancer l'histoire

**Mécanique.** « Enlever la douleur de mourir et de recommencer » était un objectif explicite : le moment de la mort ne doit pas pousser à quitter, il faut « se sentir poussé à explorer plus loin » et ne pas avoir perdu son temps (Greg Kasavin, cité par [Game Developer, 13/02/2020](https://www.gamedeveloper.com/design/how-supergiant-weaves-narrative-rewards-into-i-hades-i-cycle-of-perpetual-death)) **[secondaire, citation d'un entretien]**. Des événements écrits à l'avance sont choisis selon la situation du joueur ; la « réactivité » (sentir que le jeu fait attention à soi) est un but de la conception narrative (même article). Le mode « God Mode » rend le héros plus fort après chaque échec pour que tout joueur voie l'histoire ([Wikipedia, Hades](https://en.wikipedia.org/wiki/Hades_(video_game))) **[secondaire]**.

**Ce que disent les deux conférences GDC** ([dialogues](https://www.youtube.com/watch?v=m5KJSAj4afg), [entretien avec le directeur créatif](https://www.youtube.com/watch?v=Rnlax6eATVY), sous-titres automatiques) **[doc, lu]** :

- le but était que « chaque fois que vous mourez, l'histoire avance » (dialogues, 0:00:48) ;
- chaque personnage a une liste d'événements, et chaque événement a des **conditions d'éligibilité sur l'état du jeu** : « déjà parlé au moins une fois à ce personnage », « cet événement a déjà eu lieu », puis, au fil du développement, des conditions de plus en plus précises (le poisson pêché pendant la course) ; les événements « plus génériques, plus répétables » sont en bas de la liste, et une part de hasard départage ceux qui sont éligibles (dialogues, 0:42:51 à 0:44:23) ;
- les courtes répliques de contexte sont jouées au hasard « jusqu'à ce que la table soit vide », puis la table est rechargée, pour éviter deux fois la même ligne de suite (0:45:09) ;
- le studio a choisi l'accès anticipé avant d'avoir une idée de jeu, notamment parce que cela force à garder le jeu **jouable de bout en bout presque tout le temps**, alors que sur le jeu précédent il était « cassé » pendant de longues périodes (entretien, 0:46:20 à 0:47:54) ;
- ils construisent des systèmes pour amortir les murs de difficulté, afin qu'un joueur venu pour l'histoire puisse finir le jeu (entretien, 0:28:11).

**Pourquoi ça tient.** Un échec rapporte quelque chose de visible (dialogue, ressource). Échouer ne ressemble pas à une défaite. La sélection par conditions fait que le texte affiché dépend de ce qui s'est réellement passé.

**Pourquoi ça lasse.** Je n'ai pas de source fiable sur la lassitude ; seul le titre d'une critique Game Informer (« The Highs And Lows Of Repetition ») est signalé par Wikipedia **[incertain]**. Le studio traite lui-même la répétition comme un risque à gérer (« on ne voulait pas que ces répliques soient répétitives », dialogues 0:33:40, et les tables ci-dessus), ce qui laisse penser qu'elle compte sur des centaines d'heures ; sur quelques dizaines de reçus, le risque est moindre **[déduction]**.

**Transposition.** « Échouer » = **une commande de preuve qui échoue**. Le jeu copie la sortie d'erreur exacte dans le **journal de bord**, marque l'entrée « tentative » et propose l'indice suivant. Aucune perte. Un boss qui échoue ne retire rien ; il ajoute des pistes (le log, la page de doc à relire) **[déduction]**. Deux emprunts à Supergiant **[déduction]** : (a) le texte du journal est choisi par **conditions d'éligibilité sur l'ensemble des reçus** (« premier reçu d'échec sur cette tâche », « tâche réussie après trois tentatives », « première mesure du cadran »), une liste de conditions simples évaluées dans l'ordre, la plus spécifique d'abord, pas du texte libre ; (b) **le jeu reste jouable de bout en bout** : chaque étape se termine par un boss qui rejoue sa démo par une commande (brique 8), de sorte que le projet lui-même soit démontrable à tout moment, ce qui est aussi le critère de « projet maintenu » du document 63.

### 2.5 Animal Crossing et Stardew : rythme libre

**Animal Crossing.** Le jeu suit l'horloge réelle. Selon un article tiers, il compare l'heure de la dernière partie à l'heure actuelle et applique la différence d'un coup (fossiles, mauvaises herbes, courrier) ([CheatCC](https://www.cheatcc.com/articles/the-wall-clock-is-the-game-how-animal-crossing-tells-time/)) **[secondaire, non relu]**. Pour New Horizons, la directrice du jeu Aya Kyogoku dit, à propos de l'artisanat, que la série est liée à l'horloge réelle et que certains joueurs veulent jouer tard le soir ou tôt le matin, quand les boutiques sont fermées ([GamesRadar](https://www.gamesradar.com/animal-crossing-new-horizons-developers-think-playing-without-time-travels-best-in-the-long-run)) **[doc, lu]**. Critique : boutiques fermées quand on peut jouer ([CBR](https://www.cbr.com/animal-crossing-stuck-in-the-past/)) **[secondaire]**.

**Stardew Valley.** NPR relève un rythme détendu pour atteindre les objectifs et obtenir les récompenses, et des joueurs « revigorés » plutôt qu'épuisés ([NPR, 24/01/2025](https://www.npr.org/2025/01/24/g-s1-44510/the-legacy-and-future-of-the-farming-game-stardew-valley)) **[secondaire, résumé de recherche]**. Aucune source de conception trouvée sur les « bundles » ni sur l'absence d'échéances **[incertain]**.

**Pourquoi ça tient.** Rien de perdu quand on s'absente ; le monde a avancé pendant l'absence. **Pourquoi ça lasse.** L'horloge réelle impose un horaire.

**Transposition.** On garde la **reprise sans reproche** et on laisse l'horloge : à la réouverture, le jeu ne dit pas combien de temps a passé ; il dit « voilà où tu en étais » (dernière entrée de journal, dernière tâche ouverte, dernière mesure).

### 2.6 Slay the Spire : la mesure au service des décisions

**Mécanique côté concepteurs.** Un serveur de métriques enregistre chaque décision. Les deux mesures principales : combien de fois une carte est choisie quand elle est proposée, et combien de fois elle apparaît dans un deck gagnant. Il y avait 3 graphes au début, au moins 90 ensuite. Il faut avoir « une question précise en tête qu'on ne pourrait pas résoudre en jouant » ; le même article précise que l'équipe n'applique pas les chiffres de façon « mathématique » mais cherche des motifs et décide à l'intuition ([Game Developer](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)) **[doc, lu]**. **Ce que dit la conférence GDC 2019** ([vidéo](https://www.youtube.com/watch?v=7rqfbvnO_H0), par l'un des deux cofondateurs, sous-titres automatiques) **[doc, lu]** :

- le but était de rendre la barrière pour donner un retour « aussi basse que possible » : un robot ramasse tout au même endroit, au lieu de questionnaires que lui-même détestait remplir (0:07:40). C'est le seul principe sourcé sur le **coût de saisie** de ce document ;
- le serveur de métriques reçoit des données anonymes à chaque fin de partie (mort ou victoire), sur « à peu près tout ce qu'on a pu imaginer » : ennemis, cartes, reliques, événements, choix, durée de la partie. Il est présenté comme un test **passif**, qui complète les tests **actifs** (observer des joueurs), lents et qui passent mal à l'échelle (0:09:12 et 0:09:59) ;
- deux avertissements : une carte (« Madness ») semblait gagner trop souvent parce qu'un événement de fin d'acte la donnait presque toujours avant le boss, donc **la donnée mentait** ; et au début, deux joueurs très assidus dominaient les moyennes (0:10:47 à 0:12:17) ;
- les niveaux de difficulté (« Ascension ») sont optionnels, se débloquent un par un et servent aussi à trier les données par niveau de joueur (0:16:04).

**Transposition.** Pour l'auteur, le **journal de mesures** de fire2 joue le rôle du serveur de métriques. Une question précise avant chaque graphe ; 3 instruments au départ, pas 90. Les deux avertissements s'appliquent tels quels **[déduction]** : (a) chaque mesure porte son **contexte** (présence de KVM, nombre de cœurs, charge moyenne à 1 minute, version de Firecracker) et l'histogramme sépare les contextes, sinon un bruit de machine chargée passe pour une régression ; la documentation du dépôt dit déjà que, sur la machine de développement partagée, l'écart d'une série à l'autre est aussi grand que l'effet mesuré (le coût du jailer : [sandboxmgr/CLAUDE.md:66](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L66)) **[code]** ; (b) avec un seul joueur, c'est lui qui domine les moyennes : l'instrument montre le minimum, la médiane et le nombre de mesures, pas une moyenne.

### 2.7 Metroidvania : des capacités qui ouvrent des portes

**Mécanique.** Une carte interconnectée dont certaines zones sont inaccessibles tant qu'on n'a pas l'objet, l'arme, la capacité ou **la connaissance** ; les capacités ouvrent des raccourcis ; le créateur Igarashi insiste sur une carte qui encourage l'exploration tout en guidant, et sur la possibilité de savoir où l'on est à tout moment ([Wikipedia, Metroidvania](https://en.wikipedia.org/wiki/Metroidvania)) **[secondaire]**.

**Pourquoi ça tient** **[déduction]**. La carte est le plan ; chaque capacité ouvre des portes **déjà vues**, donc on se souvient pourquoi on la cherche. **Pourquoi ça lasse** **[déduction]**. Le retour en arrière ; Wikipedia le range parmi les traits du genre (« retracing one's steps ») et cite chez Igarashi des « moyens de se déplacer vite sur la carte », sans dire que la lassitude en est la raison.

**Transposition.** La roadmap est une carte avec des **portes visibles dès le début** (« Réseau : verrouillé »). Chaque capacité acquise (« la VM sort sur Internet ») ouvre des portes dans d'autres branches. Raccourci : une commande `make demo-<étape>` rejoue la démo en une ligne.

### 2.8 Turing Complete et Nandgame : construire la machine depuis le bas

La fiche Steam de Turing Complete : tout dans un ordinateur se construit à partir d'une porte NAND ; une série de puzzles va des portes NAND à l'arithmétique, à la mémoire, jusqu'à des architectures de CPU complètes ; le simulateur laisse « une liberté totale » ([Steam](https://store.steampowered.com/app/1444480/Turing_Complete/)) **[doc]**. Nandgame : la page HTML est vide sans JavaScript, mais le fichier [index-DtGTIeG0.js](https://nandgame.com/assets/index-DtGTIeG0.js) (912 Ko, lu le 23/12/2026) montre comment le jeu garde la progression **[code d'un tiers, lu]** : un état par mission (verrouillée, déverrouillée…) écrit dans le `localStorage` sous des clés préfixées `NandGame:`, un identifiant d'utilisateur tiré au hasard (`crypto.randomUUID()`) gardé sous `Nandgame:UserId`, une fonction qui assemble toutes les clés préfixées en un seul objet, une autre qui le remet en place, et un envoi de cet objet à `/api/account/progress` (sauvegarde sur serveur). Le jeu a donc le stockage local **et** une copie sur serveur : ses auteurs n'ont pas jugé `localStorage` suffisant **[déduction]** (l'ordre dans lequel ils les ont ajoutés est inconnu). fire2-quest obtient la même sécurité avec un **fichier d'export** et avec ses reçus dans git, sans serveur (3.4).

**Pourquoi ça tient.** On possède la machine finale parce qu'on a bâti chaque brique **[déduction]**. **Pourquoi ça peut lasser.** Aucun objectif intermédiaire visible pour qui n'a pas la curiosité de base **[déduction, non sourcé]**.

**Transposition.** « La machine » est fire2 : chaque étape ajoute un composant écrit par l'auteur. Pièces **posées** (preuve réussie) en couleur, pièces **prévues** en trait fin.

### 2.9 Advent of Code : un calendrier, pas de classement

**Mécanique.** Petits puzzles quotidiens en décembre, « n'importe quel langage », « pas besoin de formation en informatique », chaque problème a une solution qui tourne en au plus 15 secondes sur un matériel de dix ans ; l'auteur a **supprimé le classement mondial** après dix ans (« l'une des plus grandes sources de stress », attaques DDoS, gens qui se jugeaient mauvais programmeurs faute d'égaler les temps) ; les classements **privés** restent ; les puzzles se débloquent à minuit EST parce que c'est l'heure où l'auteur est disponible ([About](https://adventofcode.com/2024/about)) **[doc, lu]**. La page servie aujourd'hui est la version courante (elle mentionne un nombre de jours réduit, fin à mi-décembre) ; le texte exact de l'édition 2024 peut différer. Je ne l'ai pas lu dire que la difficulté monte ailleurs que : « en général, les puzzles deviennent plus difficiles avec le temps ».

**Pourquoi ça tient.** Une réponse vérifiable (le site l'accepte ou non), un cadre court.

**Pourquoi ça lasse.** Je n'ai pas de source sur l'abandon en cours de décembre **[incertain]**. L'auteur justifie le retrait du classement par le stress et les abus, pas par l'ambiance.

**Transposition.** On garde la **réponse vérifiable** et la **donnée personnelle** (chaque joueur a ses propres mesures). On rejette le calendrier.

### 2.10 Codecrafters, Exercism, Boot.dev, Execute Program

**Codecrafters** ([How do challenges work?](https://docs.codecrafters.io/challenges/how-challenges-work.md)) **[doc, lu]** : un dépôt git créé pour vous ; chaque étape est vérifiée par des tests lancés à `git push` ; les tests échouent d'abord puis passent (« TDD-like ») ; les indications arrivent « au bon moment » ; tous les défis sont validés par des centaines d'utilisateurs en accès anticipé avant publication ; on change de langage quand on veut. Le site dit : « si c'est facile, tu n'apprends pas ; si les outils sont faux, les répétitions aussi » ([About](https://codecrafters.io/about)). C'est le modèle exact de l'XP sur preuve : la preuve est exécutable, hors du jeu.

**Exercism** ([About](https://exercism.org/about)) **[doc, lu]** : apprendre « doit être stimulant et amusant, pas compétitif, frustrant ou stressant » ; il se concentre « sur le parcours, pas sur la destination » ; il n'utilise pas « des techniques que nous ne voudrions pas voir utilisées sur nous ». Position explicite contre la pression.

**Boot.dev** ([billet de janvier 2025](https://boot.dev/blog/news/bootdev-beat-2025-01)) **[doc, lu]** : la série compte les jours avec une leçon ou un commit ; des « flammes gelées » (décrites comme « relativement chères ») sauvent la série pour 4 jours ; depuis janvier 2025 les « braises » se chargent quand on fait plus qu'un jour normal et sont consommées avant une flamme quand on manque un jour ; l'auteur écrit qu'« une bonne habitude de code n'a pas besoin d'être 7 jours sur 7, 5 sur 7 est raisonnable ». Boss collectifs mensuels : un billet de septembre 2024 (lien depuis la même page) donne 88 297 514 XP gagnés pour 90 000 000 requis, boss non vaincu. Lecture **[déduction]** : Boot.dev a ajouté des protections pour réparer un défaut de la série. Un résultat de recherche non vérifié sur sa page indique qu'afficher une solution coûte l'XP de la leçon **[incertain]**. Mobbin, sur 859 designs de séries : le gel de série existe parce que rater un jour a été conçu pour sembler catastrophique ([Mobbin](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs)) **[secondaire]**.

**Execute Program** ([notes d'Andy Matuschak, d'après un entretien dont je n'ai pas pu lire la date](https://notes.andymatuschak.org/zX7RdiHGbHYnkFznUr9VZx7)) **[secondaire, lu]** : une leçon ne se débloque que si ses prérequis ont été **revus** avec succès ; début 2020, une mauvaise réponse a cessé de compter comme échec tant que l'élève finit par donner la bonne (faux négatifs sur les frappes) ; l'élève peut « abandonner » après plusieurs essais (seul cas pénalisé d'après la page). Une **porte par savoir démontré**, tolérante aux faux négatifs.

**Pourquoi ça tient (les quatre).** La preuve est externe et automatique, la tâche petite, l'étape suivante claire. **Pourquoi ça lasse.** Boot.dev et Duolingo ajoutent compteurs, monnaies et séries, donc de la pression.

**Transposition.** Chaque tâche est une étape Codecrafters : **énoncé court, commande, sortie attendue**. Les indices arrivent par paliers (notion, page de doc, forme de la solution sans code). Sur les snapshots, jamais le dernier palier.

### 2.11 Duolingo : les séries et leurs critiques

**Ce que dit Duolingo** ([billet de janvier 2022](https://blog.duolingo.com/how-duolingo-streak-builds-habit/)) **[doc, non vérifiable]** : une nouvelle animation de série a augmenté de 1,7 % la probabilité qu'un nouvel élève soit encore actif 7 jours plus tard ; autoriser 2 gels équipés au lieu d'un a augmenté de 0,38 % le nombre relatif d'actifs quotidiens ; ceux qui atteignent 7 jours ont 3,6 fois plus de chances de finir leur cours ; l'entreprise invoque l'aversion à la perte.

**Critiques.** Mobbin : ces séries « tournent à l'aversion à la perte » et « on cesse de viser un chiffre pour défendre un record » **[secondaire]**. The Decision Lab cite une étude du *Journal of Consumer Research* selon laquelle prolonger la série passe parfois avant l'activité elle-même ; je n'ai pas pu identifier l'étude **[incertain]**. L'effet sur la **rétention** est réel (Duolingo l'a mesuré) ; la question est ce qu'il fait à l'apprentissage et à la pause.

**Risque de rupture.** freeCodeCamp décrit le « what-the-hell effect » (« je l'ai déjà cassée hier, un jour de plus ») comme un risque de la série ([freeCodeCamp](https://www.freecodecamp.org/news/dont-break-the-chain-why-github-s-streaks-will-be-sorely-missed-by-many-4fff90bc2a38/)) **[doc]**.

**Transposition.** Aucune série. On garde le **petit pas** : tâches de 1 à 2 h, une sortie de commande suffit.

### 2.12 Habitica : études d'abandon

Diefenbach et Müssig (*Int. J. Human-Computer Studies* 127, 2019, p. 190-210) : une étude qualitative sur un seul utilisateur (sept thèmes d'effets contre-productifs), puis une étude de terrain avec **45 utilisateurs sur 2 semaines**. **Tous** ont vécu des effets contre-productifs, à des degrés divers. Parmi les effets les plus répandus : être puni par l'application aux moments les plus productifs parce qu'on n'a pas coché à temps ; parmi les moins répandus : renommer ses tâches en « habitudes sans échéance » pour éviter la punition. La fréquence de ces effets est corrélée à l'idée que le système de récompense est inapproprié, et c'est un prédicteur important de la baisse de motivation ([notice LMU](https://epub.ub.uni-muenchen.de/77668)) **[étude, résumé lu ; article complet non lu]**.

Une étude générale d'attrition (essai sur une appli d'activité physique) a trouvé 32 % et 39 % d'abandon sans différence de durée entre groupe gamifié et groupe de base ([JMIR 2019](https://jmir.org/2019/11/e14645/PDF)) **[secondaire, résumé de recherche]**. Le tableau d'ensemble est mélangé.

**Transposition.** La **punition** est le premier suspect. Le jeu n'en a aucune. Et le jeu doit éviter que la règle soit contournable : si l'on peut gagner de l'XP sans preuve, on le fera pour avancer **[déduction]**.

### 2.13 Beeminder : l'engagement qui punit

**Mécanique** ([overview](https://www.beeminder.com/overview)) **[doc, lu]** : une « ligne rouge » montre où aller ; si on déraille, elle repart de la valeur actuelle ; on fixe un plafond d'argent mis en jeu, qui monte après un déraillement ; on choisit un temps de « répit » ; la page lue ne parle pas d'un horizon d'une semaine ; je le sais de mémoire (« akrasia horizon ») et le marque **[incertain]**, comme tout ce qui suit.

**Pour qui ça marche.** Pour quelqu'un qui veut qu'on le **force**. **Ici non** : il faut un serveur, de l'argent, une punition. On aurait pu retenir un délai avant de changer un engagement (pas d'impulsion), mais il n'est pas repris dans les briques : trop de réglages **[déduction]**.

### 2.14 Strava : mesure, social, obsession

Sources faibles : mémoires d'étudiants, petits échantillons. La barre de progression est perçue comme l'élément le plus utile dans une appli de fitness (mémoire de l'université du Cap, [lien](https://open.uct.ac.za/server/api/core/bitstreams/ce29be35-b681-405e-a768-49f6b5cea235/content)) ; certains utilisateurs trouvent les fonctions compétitives stressantes ; une étude publiée dans *Information Technology & People* signale un risque de comportements obsessifs **[secondaire, résumés de recherche non relus]**. Le chiffre des « kudos » vient d'un blog de vendeur **[incertain]**.

**Transposition.** Une barre de progression honnête (X tâches prouvées sur Y) suffit. Le social n'a pas de sens en solo, sauf pour **exporter** une carte à montrer (brique 17).

### 2.15 GitHub : le graphe de contributions et la suppression des séries (2016)

**Fait.** Le 19 mai 2016, GitHub a ajouté les contributions privées anonymisées et écrit : « les séries de code ne figurent plus sur votre graphique de contributions. L'interface simplifiée met l'accent sur le travail que vous faites plutôt que sur la durée de votre activité » ([GitHub Blog](https://blog.github.com/news-insights/product-news/more-contributions-on-your-profile/)) **[doc, lu]**. Le graphe de carrés verts est resté.

**Étude** ([arXiv 2006.02371](https://ar5iv.labs.arxiv.org/html/2006.02371)) **[étude, lue en grande partie]** : 433 138 développeurs, plus de 290 millions de contributions. Après le retrait, les séries longues en cours ont été abandonnées et il y a eu durablement moins de séries longues. Parmi les séries d'au moins 14 jours, celles démarrées début 2016 dépassaient 100 jours dans 4,4 % des cas, contre 2,0 % début 2017 ; la durée moyenne d'une série de plus de 14 jours passe de près de 26 à 22 jours. La **part** des contributions faites le week-end baisse (de 21,88 % à 21,79 %, soit 0,09 point, pour tous ; de 0,28 à 0,34 point pour les développeurs avec une série d'au moins 20 ou 30 jours) ; le nombre absolu de contributions du week-end, lui, monte de 45,3 à 48,6 millions pour l'ensemble, et le texte parle d'un recul « petit mais significatif ». Pour les séries d'au moins 60 jours, les jours à une seule contribution baissent (36 % des jours contre 32 %, et plus de 40 % en fin de longue série avant le changement, environ 36 % après). Les auteurs écrivent qu'ils **spéculent** que les contributions faites pour la série ne sont pas très productives, et que la gamification peut orienter les développeurs « dans des directions inattendues et non voulues ». Les développeurs chinois ont gardé leurs séries au même niveau ; les auteurs avancent des horaires de travail plus lourds.

**Contrepoint.** freeCodeCamp regrettait la disparition : un contributeur avait une série de plus de 1 000 jours liée à des moments de sa vie, et freeCodeCamp avait lui-même des séries (« Brownie Points ») et dit qu'elles motivent ([freeCodeCamp](https://www.freecodecamp.org/news/dont-break-the-chain-why-github-s-streaks-will-be-sorely-missed-by-many-4fff90bc2a38/)) **[doc]**. Une série offre un **récit** d'identité.

**Pourquoi ça compte.** Preuve directe que (a) compter l'activité produit de l'activité de remplissage ; (b) la **carte de chaleur sans compteur** garde le « regarde ce que j'ai fait » sans l'obligation de continuer.

**Transposition.** Frise de **jours actifs sans chiffre de série** et **sans couleur pour les trous** (brique 12). Pour le récit d'identité, le **journal** le fournirait sans compteur **[déduction]**. Le même article cite un contributeur dont la série de plus de 1 000 jours était liée à des moments de sa vie.

### 2.16 Jeux de rôle solo papier : Ironsworn

**Mécanique** ([Starforged SRD, Quest Moves](https://rsek.github.io/starforged-srd/moves/quest)) **[doc, lu ; l'Ironsworn d'origine non relu, mêmes principes]** :

- on **jure un vœu**, on écrit sa promesse et on lui donne un **rang** ; un jet initial dit comment on commence ;
- on **marque une progression** « selon le rang du vœu » quand on franchit un obstacle critique, gagne une information utile, finit une expédition périlleuse, obtient une ressource, gagne un soutien ou bat un adversaire notable : une **liste de jalons**, pas du temps passé ;
- à la fin, on lance les dés **contre sa progression** : réussite = récompense sur une piste de legs ; réussite partielle = récompense réduite ; échec = le vœu se défait par une complication, et on choisit d'abandonner ou de **se réengager** (on lance les dés, on efface autant de cases de progression que le plus petit résultat, et le rang du vœu monte) ;
- les coûts d'un abandon sont surtout **narratifs** (un lien perd la foi, quelqu'un paie le prix, on est découragé), mais une option est de **défausser un atout** ; le vœu abandonné est effacé, et le réengagement efface des cases de progression. Le jeu ne remet pas à zéro les autres acquis du personnage.

**Pourquoi ça tient.** On peut poser le jeu pendant un mois : le vœu reste écrit. Le **journal** est le centre du jeu. Le vœu est une promesse personnelle : aucune autorité, donc aucune pression sociale **[déduction]**.

**Pourquoi ça peut lasser.** Le jeu repose sur la volonté de remplir le journal ; sans l'envie, rien ne se passe. Donc le journal de bord doit se remplir **presque seul** (sortie de commande).

**Transposition.**

1. **Le vœu a un rang** : chaque étape se jure avec une taille ; la progression se marque aux **jalons** (preuves), pas aux heures.
2. **Le réengagement** : une étape trop dure ne se « rate » pas, elle se **redécoupe** ou change de taille. Ironsworn efface une partie de la progression au réengagement ; ici je choisis que les preuves déjà acquises restent, ce qui est une **adaptation** **[déduction]**.

### 2.17 Cartes de quête et kits de maquette : le tangible

Aucune source de conception sur les cartes de quête **[incertain]**. Pour les kits, la source utile est l'**effet IKEA** : en quatre études (meubles IKEA, origami, Lego), les gens valorisent plus ce qu'ils ont assemblé, jugent leurs créations d'amateur proches de celles d'experts, et l'effet **disparaît si l'on ne termine pas** l'assemblage ou si on le démonte (Norton, Mochon, Ariely, *J. Consumer Psychology* 22(3), 2012, [SSRN](https://papers.ssrn.com/abstract=1777100)) **[étude, page SSRN illisible par extraction : contenu non vérifié, repris d'un résumé]**.

Sur la « petite victoire » : Amabile et Kramer, à partir d'environ 12 000 journaux quotidiens tenus par 238 employés de sept entreprises (la page lue ne donne pas de nombre d'équipes), concluent que le progrès dans un travail qui a du sens est le premier moteur positif, et que l'effet des revers est de deux à trois fois plus fort que celui du progrès ([HBS Working Knowledge](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity)) **[secondaire, page lue]**.

**Transposition.** (a) Une **carte de tâche** : énoncé, commande, preuve attendue, trois paliers d'indices, imprimable. (b) Le **kit** : fire2 assemblé pièce par pièce ; une pièce non terminée ne compte pas (cohérent avec « XP sur preuve »). (c) Éviter tout revers visible.

### 2.18 Un développeur seul, des mois, des pauses : ce que disent les données

Les études des sections précédentes portent sur des applications (Duolingo, Habitica), sur GitHub en général ou sur des élèves. Voici ce qu'on trouve sur le cas le plus proche, des développeurs qui s'arrêtent et reprennent. **Aucune étude ne porte sur un développeur solo, sur un projet personnel de plusieurs mois, avec un jeu autour** ; les chiffres ci-dessous bornent le risque, ils ne le mesurent pas pour fire2.

| Étude | Échantillon | Résultat | Limite pour fire2 |
|---|---|---|---|
| Lally et al. 2010 ([résumé BPS](https://bps.org.uk/research-digest/how-form-habit)) **[étude, résumé lu]** | 96 étudiants (82 ont fini), un comportement quotidien choisi, 84 jours | Stabilité (« automaticité ») atteinte en 66 jours en moyenne, de 18 à 254 jours selon les personnes ; un jour manqué a peu d'effet, de nombreux manques réduisent le niveau atteint | Gestes simples et quotidiens (boire, marcher), pas deux heures de réseau Linux ; fire2 ne cherche pas une habitude, mais des **redémarrages peu coûteux** |
| Parnin et Rugaber ([PDF](https://sites.cc.gatech.edu/reverse/repository/resumptionstrategies.pdf)) **[étude, lu en partie]** | 10 000 sessions de 85 programmeurs Java (Eclipse, 2008) ; une session = activité après au moins 15 min de silence | Moins d'une minute avant la première modification : 10 % des sessions ; dans environ 30 % des sessions, plus de 30 minutes ; 7 % éditent sans naviguer ailleurs d'abord. Reprendre à la dernière édition marche (35 % des sessions concernées reprennent en moins d'une minute) mais ne s'applique qu'à 17 % des sessions | Pauses de minutes à heures, pas de semaines ; outils de 2008 |
| Coelho et Valente 2017 ([ar5iv](https://ar5iv.labs.arxiv.org/html/1707.02327)) **[étude, lu]** | 104 projets GitHub populaires déclarés abandonnés ; 414 mails, 118 réponses (29 %) | Raisons (table 2) : concurrent 27, obsolète 20, manque de temps 18, manque d'intérêt 18, technologies dépassées 14, maintenabilité 7, conflits 3, juridique 2, rachat 1 (six projets ont plusieurs raisons). Les auteurs réservent « manque de temps » aux cas où l'intérêt demeure | Projets populaires, raisons déclarées par un responsable ; ne dit pas combien avaient un seul mainteneur |
| Miller et al. 2019 ([PDF](https://cmustrudel.github.io/papers/miller19dropout.pdf)) **[étude, lu en partie]** | 702 contributeurs invités, 151 réponses valides (21,5 %), 239 raisons | La raison la plus citée relève d'une **transition** (changement d'emploi, fin d'études) ; une transition multiplie le risque de départ par 2,48 dans leur modèle | Contributeurs établis de projets ouverts, pas un projet d'apprentissage |
| « Will You Come Back to Contribute? » ([résumé arXiv](https://arxiv.org/abs/2103.04656)) **[étude, résumé lu seulement]** | développeurs de cœur de 18 organisations ouvertes sur GitHub | Tous prennent des pauses ; environ 45 % quittent un projet au moins un an ; après une pause, 35 à 55 % reviennent ; si la pause dure un an ou plus, 21 à 26 % reviennent et 54 % s'en vont pour de bon | Résumé seul lu ; projets d'organisations |

**Ce que j'en déduis pour le jeu** **[déduction]** :

1. **Le danger est la durée de l'arrêt, pas l'arrêt.** Les pauses sont universelles dans ces études ; c'est après de longues pauses que le retour devient rare. Le jeu ne peut pas empêcher la pause (règle : aucune punition), mais il peut rendre **le premier retour bon marché** : la reprise propose une tâche de 20 à 30 minutes et affiche ce qui fait gagner du temps de contexte (point 2).
2. **La dernière édition ne suffit pas comme repère.** Chez Parnin et Rugaber, elle n'aide que dans 17 % des sessions ; les auteurs citent aussi des résultats sur les **repères présents pendant l'interruption et à la reprise** (par exemple le message d'erreur lié au bogue en cours) et sur le fait que finir une sous-tâche réduit ce qu'il faut se rappeler. Pour fire2 : la brique 13 montre **la dernière sortie en échec, mot pour mot**, et la **prochaine tâche ouverte**, pas seulement la dernière entrée de journal ; et chaque tâche se découpe de sorte qu'on puisse **la finir avant de s'arrêter** (1 à 2 heures).
3. **La principale porte de sortie est un changement de vie.** Chez Miller et al., c'est une transition (emploi, études). Le jeu peut proposer, sans rien imposer, un geste « mettre le projet en pause » qui exporte la sauvegarde et propose une ligne d'état pour le README (le document 63 recommande d'écrire que le projet peut être mis en pause). Cela coûte une minute et évite l'ambiguïté d'un dépôt qui semble abandonné.
4. **Après un an d'arrêt, la plupart ne reviennent pas** (54 % de départ complet). Pour ceux qui reviennent, la brique 14 (réengagement) doit permettre de **réduire le périmètre** (laisser une branche de la carte fermée) plutôt que de tout reprendre.
5. **Ne pas promettre une habitude.** Lally et al. : de nombreux manques réduisent l'automaticité atteinte. Le jeu vise des redémarrages rapides, pas la régularité.

Limites : Lally porte sur des étudiants et des gestes simples, Parnin sur des sessions de 2008, les trois autres études sur des contributeurs de projets ouverts. Les chiffres de reprise (35 à 55 %, 21 à 26 %) viennent d'un **résumé** non confronté au texte intégral **[incertain]**.

## 3. Schéma : le flux d'une preuve

```
   tâche T (1 à 2 h)                     machine du joueur (hors jeu)
  +------------------+   lance      +------------------------------+
  | énoncé court     |------------->| commande de preuve (make ..) |
  | commande         |              +--------------+---------------+
  | sortie attendue  |                             | écrit
  | indices 1-2-3    |                             v
  +------------------+              +------------------------------+
        ^                           | reçu : une ligne FQ1.…       |
        |                           | (texte, dans preuves/*.fq)   |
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

### 3.1 Le reçu de preuve : format et production

Le reçu compte 15 clés JSON (le tableau ci-dessous réunit `cmd` et `exit`, `head` et `dirty`, `out_sha` et `tail`). Trois pièces **[déduction]** : un **script de preuve** par tâche (`tools/prove/<tâche>.sh`, dans le dépôt de la roadmap, versionné) ; un petit outil `qreceipt` qui lance le script et fabrique le reçu (en Go, comme fire2, sans dépendance : le prototype fait environ 80 lignes) ; le **HTML**, qui lit le reçu.

**Contrat entre le script et l'outil.** Le script écrit ce qu'il veut sur la sortie, plus des lignes que l'outil reconnaît : `FQ-CHECK <id> pass|fail` (un critère de la tâche, par exemple `R2-c`) et `FQ-M <nom>=<nombre>` (une mesure, en unité fixe : microsecondes, octets). Tout le reste de la sortie alimente le journal. Une règle de piège vérifiée : les durées de Go s'impriment avec le signe micro **U+00B5** (`820µs`, octets `c2 b5`, relevés sur une sortie réelle de `t.Logf` ; ce n'est pas la lettre grecque mu U+03BC), donc un script qui lit les lignes `BENCH` de fire2 convertit en nombres avant d'émettre `FQ-M`, et ne laisse pas le HTML interpréter des unités **[mesure locale]**.

**Champs du reçu.**

| Champ | Contenu | Pourquoi |
|---|---|---|
| `v` | `1` | version du format ; le jeu refuse proprement un format plus récent que lui |
| `task` | `R2-b` | identifiant de la tâche, celui de `ROADMAP.md` |
| `sid` | 16 chiffres hexadécimaux | identifiant de la sauvegarde, créé par la première `make prove` et écrit dans `preuves/SID` (commité) |
| `seq` | entier | numéro d'ordre par `sid` : sert à l'ordre et à dire « il manque le reçu 14 », information et non défaut |
| `at` | date UTC | informatif : **jamais utilisée pour l'XP** (aucun calendrier) ; sert à mesurer le délai d'import (4.1) |
| `cmd`, `exit` | la commande, son code de sortie | |
| `checks` | `{"R2-a": true, "R2-c": false}` | un booléen par critère ; l'XP se donne par critère |
| `m` | `{"create_p50_us": 1210}` | mesures pour les cadrans (brique 9) |
| `env` | `kvm`, `cpus`, `load1` | contexte de la mesure (2.6) ; calculé par l'outil (présence de `/dev/kvm`, nombre de cœurs, `/proc/loadavg`), jamais par le script |
| `script` | empreinte SHA-256 abrégée du script | lie le reçu à une version du script |
| `head`, `dirty` | commit du dépôt prouvé (fire2) et arbre modifié ou non | lie le reçu à un état du code |
| `out_sha`, `tail` | empreinte de toute la sortie ; les 20 dernières lignes, au plus 1 024 caractères | `tail` est le texte du journal d'échec |

**Ligne transportée** : `FQ1.<JSON en UTF-8, base64url sans remplissage>.<12 hexadécimaux>`. Les 12 hexadécimaux sont le début du SHA-256 de (octets du JSON suivis des octets du `sid`). La somme est calculée sur les **octets transportés**, jamais sur un JSON re-sérialisé, pour ne pas dépendre de l'ordre des clés ni des espaces entre Go et JavaScript.

**Vérification dans le HTML**, dans l'ordre : retirer tous les blancs (un terminal coupe les longues lignes) ; contrôler la forme ; décoder le base64 ; lire le JSON **dans un `try`** pour en sortir le `sid` (la somme en dépend, donc on ne peut pas la calculer avant) ; recalculer la somme sur les octets décodés suivis du `sid` ; ne rien croire du JSON tant qu'elle n'est pas bonne ; comparer `v` ; comparer `sid` (une sauvegarde vide adopte celui du premier reçu valide) ; chercher la tâche et les critères connus ; écarter ce qui a déjà été vu (`sid`, `seq`). Une erreur de décodage ou de JSON est un refus de motif « somme », jamais une exception. Relecture du 23/12/2026 : le vérificateur du prototype lisait le JSON sans `try` et levait une exception sur un caractère modifié du corps ; le tableau ci-dessous ne portait que sur des cas qui laissent le JSON lisible.

**Mesures** **[mesure locale]**, prototype Go de ce document (non livré), vérificateur JavaScript dans Chromium 161 ouvrant un fichier `file://` :

| Cas | Résultat |
|---|---|
| reçu intact | accepté |
| ligne recoupée tous les 80 caractères avec retour et deux espaces | accepté |
| fin de ligne coupée (30 caractères en moins) | refusé, motif « format » |
| un caractère de la somme changé | refusé, motif « somme » |
| un caractère du corps changé | refusé (« somme »), à condition d'attraper l'erreur de JSON (voir ci-dessus) |
| même reçu présenté à une sauvegarde d'un autre `sid` | refusé, motif « sid » |

Taille d'une ligne : **731 octets** avec une sortie de 2 lignes, **2 061 octets** avec 30 lignes (JSON de 1 533 octets, `tail` plafonné à 1 024). Temps de fabrication du reçu : 5 ms pour une commande instantanée, 84 ms avec une boucle de 30 lignes, soit le coût de la commande de preuve elle-même. Temps de vérification : **182 ms pour 1 000 reçus** (0,18 ms l'un) à la première mesure ; trois essais de relecture sur des reçus de 2 061 octets, machine chargée (charge 24), ont donné 249, 315 et 390 ms. L'ordre de grandeur est donc le dixième de milliseconde par reçu, y compris le SHA-256 de `crypto.subtle`, qui est disponible sur `file://` (`isSecureContext` vaut `true` dans Chromium 161). Firefox et Safari : non essayés **[incertain]**. Les valeurs de `env` du prototype étaient des constantes ; l'outil réel doit les lire.

### 3.2 Ce que le reçu protège, et ce qu'il ne protège pas

Un fichier HTML hors ligne contient toute sa logique, donc tout « secret » qu'il y met est lisible. **Aucune signature ne protège l'auteur de lui-même** **[déduction]**. Le but est de se tromper soi-même le moins possible et de rejeter ce qui est accidentel.

| Cas | Défense | Reste |
|---|---|---|
| copie coupée, collée avec des retours, tronquée | suppression des blancs, forme, somme | message neutre, aucune perte |
| reçu modifié à la main (par exemple `exit` ou un critère) | somme sur les octets | recalculable par qui lit le JavaScript : sans importance en solo, « tricher ne trompe que soi-même » |
| reçu venant d'une autre sauvegarde ou d'un autre clone (autre `sid`) | comparaison du `sid`, adopté au premier reçu | un autre clone qui partage `preuves/SID` passe : c'est voulu, c'est le même projet |
| même reçu collé deux fois | clé (`sid`, `seq`) | aucun XP en plus |
| reçu d'une tâche dont le script a changé depuis | `script` inconnu : accepté, avec la mention « autre version du script » | c'est de l'information, pas un refus |
| reçu sans `/dev/kvm` pour une tâche qui en exige | le script refuse de produire `pass` ; le HTML vérifie aussi `env.kvm` | une mesure sans KVM va au cadran « mesure hors cible », pas à l'XP |
| script de preuve lancé contre la production | la valeur par défaut de `API_HOST` du dépôt fire2 **est la production** ([make/sandbox.mk:17-18](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L17-L18)) **[code]** : `qreceipt` refuse de tourner si `API_HOST` est vide ou égal à cette valeur | aucun |

Une signature à clé privée (Ed25519 vérifiée par `crypto.subtle`) a été envisagée et **écartée** : la clé resterait chez l'auteur, qui la possède, donc elle n'ajoute aucune garantie ; sa perte bloquerait l'import ; la prise en charge d'Ed25519 par les navigateurs n'a pas été vérifiée **[incertain]**. À reconsidérer seulement si le jeu devenait partagé entre plusieurs personnes, ce qui n'est pas le cas (document 63). Une chaîne de hachage entre reçus (chaque reçu contient la somme du précédent) a aussi été écartée : elle empêcherait l'import dans le désordre et n'apporte que la détection d'un trou, que `seq` donne déjà.

### 3.3 De la devbox au fichier HTML ouvert ailleurs

Le reçu naît sur la machine où tourne la preuve (la devbox ou un poste avec KVM ; pour les quêtes qui **restaurent** un snapshot, le poste doit aussi avoir XSAVE, [31](31-firecracker-snapshots.md) §14.4) ; le HTML peut être ouvert sur un autre poste. Trois chemins, qui appellent la **même** fonction d'import, donc idempotents :

1. **Coller.** Une zone de texte accepte n'importe quel texte et en extrait les lignes `FQ1.…`, ignorant le reste : on peut coller la fin du terminal, ou `cat preuves/*.fq` pour tout rejouer. Import dès le collage, avec un résumé neutre (« 3 reçus lus, 2 nouveaux, 1 déjà connu, 0 refusé »).
2. **Fichier ou glisser-déposer.** Un `<input type="file" multiple>` et une zone de dépôt lisent des fichiers `.fq` avec `FileReader`. Le bouton est obligatoire à côté de la zone : un glissement exige un geste de pointeur, et WCAG 2.2 (critère 2.5.7, niveau AA) demande une alternative sans glissement.
3. **Intégrés à la construction.** `make quest-build` copie `fire2-quest.html` en injectant `preuves/*.fq` dans un bloc `<script type="application/json" id="fq-receipts">`. Ouvrir le fichier suffit. Utile quand le HTML est sur le même poste ou copié par partage réseau.

Chemins **écartés** : `fetch` ou `XMLHttpRequest` sur un fichier voisin (refusés par Chromium 161 depuis une page `file://` : « Failed to fetch » et `error`, **[mesure locale]**) ; un serveur local (contraire à « un seul fichier hors ligne ») ; `showOpenFilePicker` (présent dans Chromium 161 mais pas utilisable partout **[incertain]**). Les reçus vivent dans git (`preuves/`), donc **le dépôt est la sauvegarde** : un nouvel appareil rejoue `cat preuves/*.fq` et retrouve tout.

### 3.4 Un seul fichier HTML : sauvegarde, stockage, migration

La brique 19 (sauvegarde et export) dépend de ces points, dont aucun n'était traité.

**Que stocker.** Seulement ce qui ne se recalcule pas : la liste des lignes de reçus, les notes facultatives de l'auteur, les préférences d'affichage, le `sid`. L'XP, les niveaux, les pièces allumées, la carte et le journal sont **dérivés** par une fonction pure `derive(sauvegarde, QUESTS)` à chaque ouverture, où `QUESTS` est la table des tâches, critères et XP **générée depuis `ROADMAP.md`** à la construction (une seule source de vérité, empreinte de la roadmap dans le HTML). Conséquence : modifier un XP ou ajouter un critère ne demande aucune migration de données.

```json
{ "schema": 1, "sid": "a1b2c3d4e5f60718", "receipts": ["FQ1.…"], "notes": {"R2-b": "…"}, "ui": {} }
```

**Taille.** Valeurs mesurées dans Chromium 161 sur `file://` **[mesure locale]** : une clé peut contenir au plus **5 242 879 unités UTF-16** (5 Mio moins la clé de un caractère), qu'on y mette des caractères ASCII ou accentués ; avec des clés de 1 000 caractères, la 5 208e échoue avec `QuotaExceededError`. Le quota compte donc des **caractères**, pas des octets. MDN indique 5 Mio de `localStorage` par origine et demande d'attraper `QuotaExceededError` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)) **[doc]**. Budget : à 2,06 Ko par reçu au maximum, 200 tâches avec un reçu réussi chacune font 0,41 Mo (8 % du quota) ; avec trois échecs gardés en plus par tâche, 1,65 Mo (31 %). Règle : on garde **tous** les reçus réussis, et pour les échecs les **trois derniers par tâche**, dont les plus anciens sont réduits à leur ligne d'état sans `tail`. Si l'écriture échoue, le jeu affiche, sans couleur d'alerte, « ouvre Exporter », et continue en mémoire.

**Où est stockée la sauvegarde, selon le navigateur.**

- Chromium 161 : toutes les pages `file://` partagent **la même origine** (`location.origin` vaut `file://`) : une page `a.html` a écrit une clé, une page `b.html` d'un autre dossier l'a lue **[mesure locale]**. Les clés du jeu doivent être préfixées et versionnées (`fire2-quest:v1:save`) ; Nandgame fait de même avec `NandGame:`. Déplacer le fichier ne perd rien, mais d'autres pages locales peuvent écraser ou lire la clé.
- Firefox : la politique de Mozilla est que les URL `file:` sont des origines uniques, et le bug 1730535 écrit que « tous les navigateurs majeurs » les traitent ainsi (l'écart avec la mesure ci-dessus sur Chromium reste inexpliqué ici) ([bug 1730535](https://bugzilla.mozilla.org/show_bug.cgi?id=1730535)) **[doc]**. Conséquence plausible : renommer ou déplacer le fichier ouvre une sauvegarde vide **[incertain, non testé : pas de Firefox sur cette machine]**. Parade : `derive()` refait tout à partir des reçus, donc l'import de `preuves/*.fq` (3.3) répare.
- Safari : MDN écrit que, si le suivi intersite est bloqué, les données créées par script d'une origine sans interaction depuis 7 jours d'utilisation du navigateur sont effacées ; le texte ne dit pas si cela vaut pour `file:` **[incertain]**.
- Navigation privée : MDN signale des navigateurs qui donnent un `localStorage` de quota nul. Le jeu doit fonctionner **sans** stockage (mémoire seule, export), pas planter.
- Dans tous les cas, `localStorage` est « au mieux » ; effacer les données du site, un manque de place ou l'éviction supprime **toutes** les données d'une origine d'un coup (MDN) **[doc]**.

**Export et import JSON versionné.** Le bouton Exporter produit le JSON ci-dessus, nommé `fire2-quest-<date>.json` (lien `download` sur un Blob, sans serveur). Importer : lire, vérifier `schema`, **migrer par étapes** (`migrations[1→2]`, `[2→3]`…, chacune pure et testée sur un fichier d'exemple du schéma précédent), puis fusionner par union de reçus (idempotent). Un fichier dont le `schema` est **plus récent** que le jeu est refusé avec un message qui dit quelle version ouvrir, sans rien écraser. Avant toute migration, l'ancien JSON est gardé dans une clé `fire2-quest:v1:avant-migration` (un seul emplacement). Aucun rappel d'exporter (liste noire n° 12) : l'écran affiche passivement « dernier export : <date> », sans couleur.

**Tests à garder dans le dépôt** : un fichier d'exemple par `schema`, un import de chacun, un import d'un schéma plus récent, un `localStorage` plein (réglé en le remplissant avant l'import), un `localStorage` désactivé, et la même suite sous Chromium et Firefox.

### 3.5 Accessibilité du jeu en un seul fichier

Critères de WCAG 2.2 lus dans le texte officiel ([WCAG 2.2](https://www.w3.org/TR/WCAG22/)) **[doc]** : 1.4.1 (niveau A, la couleur ne doit pas être le seul moyen de transmettre une information) ; 1.4.11 (AA, contraste d'au moins 3:1 pour les composants d'interface et les parties de graphique nécessaires) ; 2.1.1 (A, tout fonctionne au clavier) ; 2.2.2 (A, un contenu qui bouge automatiquement plus de cinq secondes doit pouvoir être mis en pause, arrêté ou masqué) ; 2.3.3 (AAA, une animation déclenchée par une interaction peut être désactivée). Le critère 2.5.7 (AA, glisser-déposer) a été lu à la relecture : toute fonction qui demande un glissement doit pouvoir se faire d'un seul pointeur sans glisser, sauf si le glissement est essentiel.

Ce que cela impose au jeu **[déduction]** :

- la machine et la carte sont **aussi** une liste (`<ol>` de tâches avec leur état écrit en toutes lettres : « posée », « prévue », « ouverte ») ; une pièce posée se distingue d'une pièce prévue par le **trait** (plein ou pointillé) et par un texte, pas par la couleur seule (1.4.1) ; les contours ont un contraste d'au moins 3:1 (1.4.11) ;
- aucune interaction ne demande la souris ou le glissement : l'import a un bouton, la carte se parcourt avec Tab et Entrée (2.1.1) ;
- les animations sont courtes, déclenchées par un événement (un reçu importé), jamais en boucle, et désactivées si le système demande moins de mouvement (`@media (prefers-reduced-motion: reduce)`, [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)) ;
- le texte est de la langue de la page (`lang="fr"`), le SVG porte un `<title>` et une description, et aucun message ne dépend d'un délai.

## 4. Classement des mécaniques

Critères : **S** utile seul ; **H** hors ligne ; **P** sur preuve ; **N** sans punition ; **M** coût de saisie minime. Cases : oui, partiel, non. C'est mon jugement **[déduction]**, appuyé sur les sections 2.

| Mécanique | S | H | P | N | M | Remarque |
|---|---|---|---|---|---|---|
| Histogramme de ses propres mesures (Zachtronics) | oui | oui | oui | oui | oui | sans classement entre personnes |
| Classement global | non | non | partiel | non | oui | écarté par le fondateur de Zachtronics et par Advent of Code |
| Classement d'amis | non | non | partiel | partiel | oui | inutile en solo |
| Graphe de technologies, carte à portes (Factorio, Metroidvania) | oui | oui | oui | oui | oui | portes visibles dès le début |
| Porte de connaissance par observation (Outer Wilds) : la porte exige un reçu | oui | oui | oui | oui | oui | un `FQ-CHECK` produit par une commande (5.1) |
| Porte de connaissance par choix (Outer Wilds) : un clic parmi 3 réponses | oui | oui | partiel | oui | oui | pas de texte libre ; la réponse n'est pas une preuve exécutable, donc aucun XP, elle ouvre seulement une porte |
| Journal à conditions d'éligibilité (Outer Wilds, Hades) | oui | oui | oui | oui | oui | texte choisi sur les reçus, écrit par le jeu |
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

### 4.1 Coût de saisie : ce qui est mesuré, ce qui ne l'est pas

Tous les S, H, P, N, M ci-dessus sont des jugements, et il n'existe ni prototype jouable ni test avec une personne : **il n'y a pas de participant**, et le seul utilisateur visé est l'auteur de fire2. Ce qui a pu être fait est de remplacer le jugement par un **compte de gestes** pour la colonne M, qui est celle dont tout dépend, et de mesurer la partie mécanique.

| Mécanique | Gestes par tâche | Nature du chiffre |
|---|---|---|
| Case à cocher | 1 clic | décompte du design ; contraire à P |
| Série (compteur automatique) | 0 | décompte du design ; contraire à N |
| Reçu, import par collage | environ 5 : sélectionner la dernière ligne et copier (2), passer au navigateur, cliquer la zone, coller (3) ; la commande de preuve, elle, est lancée de toute façon pour savoir si la tâche marche | décompte du design, non observé |
| Reçus d'une séance, collés ensemble | environ 5 **par séance** (`cat preuves/*.fq`, copier, coller) | décompte du design |
| Reçus intégrés à la construction (3.3) | 0 par tâche, environ 2 par séance (construire, ouvrir) | décompte du design |
| Porte de connaissance par choix | 1 clic | décompte du design |
| Porte par observation | 0 de plus : c'est un reçu | décompte du design |
| Texte libre | exclu (liste noire n° 13) | |

Mesuré ou vérifié **[mesure locale]** : taille d'un reçu (0,7 à 2,1 Ko, donc sans problème pour un presse-papiers), temps de vérification dans le navigateur (0,18 ms), refus propres des cas de copie ratée (3.1). Non mesuré : le temps réel d'un humain, le taux d'erreurs de copie sur sa machine, et surtout l'envie de le faire au bout de vingt tâches. Le seul principe sourcé est celui du concepteur de Slay the Spire : abaisser la barrière du retour jusqu'à ce que donner un avis ne ressemble pas à une corvée (2.6).

**Mesure intégrée au jeu, sans saisie** **[hypothèse à confirmer par l'auteur]** : chaque reçu porte son heure de fabrication (`at`) ; à l'import, le jeu calcule `délai = heure d'import − at` et le garde dans la sauvegarde. Un panneau « mesures du jeu » montre l'histogramme de ces délais (même principe que les cadrans, sans jugement). Règle de décision écrite d'avance : après les **10 premiers reçus**, si la médiane des délais dépasse **24 heures**, ou si l'auteur dit que le collage le gêne, le chemin par défaut devient celui de la construction (3.3, zéro geste par tâche) ; sinon le collage reste. Cela traite le trou 2 sans test d'utilisateur : le prototype lui-même fournit la mesure, sur la seule personne qui compte.

Effet sur le classement : la ligne « Porte de connaissance » est devenue **oui sur P** une fois que la porte exige un reçu (et partiel si c'est un clic) ; la brique 1 n'est pas remise en cause si M s'avère mauvais, puisque le mode construit supprime le geste.

## 5. Vingt briques réutilisables

Chaque brique : ce qu'elle fait, d'où vient l'idée, critères respectés (S H P N M comme en section 4 ; « sans P » = la brique n'a pas de rapport à la preuve).

1. **Reçu de preuve.** Une commande écrit une ligne de texte `FQ1.<corps>.<somme>` (tâche, `sid`, critères réussis, mesures, contexte, extrait de sortie ; 0,7 à 2,1 Ko) ; le jeu la lit par collage, par fichier ou intégrée à la construction (3.1 à 3.3). *Codecrafters.* S H P N M.
2. **XP à l'unité de preuve.** Une preuve donne l'XP fixé par la tâche, une seule fois ; jamais d'XP au nombre de commits, d'heures ou de lignes. *Étude GitHub, jours à une seule contribution.* S H P N M.
3. **Machine visible.** Le schéma de fire2 (API, base, worker, shim, jailer, VM, agent) ; chaque boîte passe de contour à pleine couleur quand sa preuve existe. *Factorio, kit de maquette.* S H P N M.
4. **Carte qui se révèle.** Les étapes futures sont visibles en filigrane (nom et question) ; le détail apparaît à l'approche. *Metroidvania, Outer Wilds.* S H P N M.
5. **Porte de connaissance.** Deux sortes, sans texte libre (5.1) : par **observation** (un reçu dont un critère prouve qu'on a regardé le système) ou par **choix** (un clic parmi trois réponses, la mauvaise renvoie à la ligne de doc à lire et ne coûte rien). Une porte ouvre une étape, elle ne donne jamais d'XP. *Metroidbrainia, Execute Program.* S H N M, P oui (observation) ou partiel (choix).
6. **Journal de bord automatique.** Chaque reçu, réussi **ou raté**, ajoute une entrée datée ; une ligne libre reste facultative. *Outer Wilds, Ironsworn.* S H P N M.
7. **Échec utile.** Une preuve ratée enregistre le message exact et propose l'indice suivant ; rien n'est retiré. *Hades.* S H P N M.
8. **Boss = démo.** Fin d'étape : une démo enchaînée (par exemple un `curl` depuis la VM), preuve = la sortie complète. *Boss de Boot.dev, étapes de Codecrafters.* S H P N M.
9. **Instrument qui s'allume sur mesure.** Un cadran (boot, exec, volume, réseau) reste éteint jusqu'à la première mesure réelle, puis affiche un histogramme de **ses propres** mesures. *Zachtronics.* S H P N M.
10. **Repère de référence.** Sur l'histogramme, un trait pour un chiffre publié avec sa source, jamais pour une personne. *Zachtronics, adapté.* S H P N M.
11. **Vœu à rang.** Chaque étape se « jure » avec une taille ; la progression se marque aux jalons. *Ironsworn.* S H N, partiel sur P et M.
12. **Frise des jours actifs sans compteur.** Les jours avec une preuve sont marqués ; aucun total de jours d'affilée, aucune couleur pour les jours vides. *Graphe GitHub sans séries.* S H P N M.
13. **Reprise douce.** À la réouverture : **la dernière sortie en échec, mot pour mot**, la prochaine tâche ouverte, la dernière mesure, et une tâche de 20 à 30 minutes proposée ; aucun message sur l'absence, aucune durée affichée (2.18). *Animal Crossing sans horloge, Outer Wilds, Parnin et Rugaber.* S H N M, sans P.
14. **Réengagement.** Une étape trop lourde se découpe ou change de taille ; les preuves acquises restent. *Ironsworn.* S H P N M.
15. **Paliers d'indices.** Trois paliers : notion, page de doc, forme de la solution **sans code** ; consulter un indice ne coûte rien. Pour les snapshots, un contrôle mécanique des textes (5.1). *Codecrafters, Boot.dev inversé.* S H N M, sans P.
16. **Carte de tâche.** Fiche d'une page : énoncé, commande, sortie attendue, indices ; imprimable. *Cartes de quête, kit de maquette.* S H P N M.
17. **Export portfolio.** Le jeu exporte la machine et le journal en un fichier statique à montrer. *Effet IKEA.* S H P N M.
18. **Raccourci débloqué.** Une fois l'étape passée, `make demo-<étape>` rejoue la démo en une ligne et rallume un cadran. *Metroidvania.* S H P N M.
19. **Sauvegarde et export.** Seuls les reçus et les notes sont stockés, le reste est recalculé ; JSON versionné avec migrations par étapes, clé préfixée, quota et `localStorage` indisponible gérés ; aucun compte (3.4). *Nandgame (stockage local + copie).* S H N M, sans P.
20. **Niveaux sans perte.** Les niveaux ne font que monter ; l'XP ne baisse jamais ; aucun déclin avec l'inactivité. *Habitica inversé.* S H N M, sans P.

### 5.1 Portes de connaissance et paliers d'indices : exemples pour le réseau puis les snapshots

Le document 72 donne l'échelle générale des indices (niveaux 0 à 4, le niveau 3 étant le plafond pour les snapshots) et trois tâches remplies (R2, S1, S2). Ce qui suit ajoute ce qui manquait pour que le **jeu** l'applique : le format d'une porte, des portes concrètes dont chaque réponse est vérifiée dans la doc ou le code, un exemple d'échelle sur une tâche qui n'est pas dans 72 (créer un snapshot depuis le worker), et un contrôle mécanique des textes.

**Format d'une porte** **[déduction]** (dans `QUESTS`, généré depuis `ROADMAP.md`) : un identifiant, un type, ce qu'elle ouvre, et :

- type **observation** : un critère `FQ-CHECK` produit par un script qui regarde le système réel (3.1). Aucune saisie. Exemple : lire la limite de taille de fichier du processus ;
- type **choix** : trois réponses, un clic. La bonne réponse n'est stockée que sous forme d'empreinte (SHA-256 de l'identifiant de réponse, pas du texte), pour qu'on ne la lise pas par erreur dans le fichier ; ce n'est pas une protection. Une mauvaise réponse n'enlève rien et affiche **où lire** (fichier et lignes de la doc), jamais la réponse. Essais illimités ;
- aucune porte ne donne d'XP : l'XP vient des reçus (brique 2). Une porte **ouvre** une tâche de la carte ;
- une porte ne présuppose **aucun ordre** entre les tâches déjà faites (Outer Wilds, 2.3).

**Portes proposées.** Sauf mention, les réponses sont dans la doc de Firecracker au commit [4c43556](https://github.com/firecracker-microvm/firecracker/tree/4c4355622379786165d92128ee3c452cc8362fd1) ou dans fire2 au commit 3ab2f45.

| Id | Type | Question posée au joueur | Vérification et lieu de lecture | Ouvre |
|---|---|---|---|---|
| G-R0 | observation | « Combien d'interfaces voit un sandbox aujourd'hui ? » | le script démarre un sandbox et lit `ip -o link` dans son namespace : une seule ligne, `lo` ; [ARCHITECTURE.md:39](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) **[code]**. Demande KVM | les tâches réseau |
| G-R1 | choix | « Le jailer reçoit `--netns <chemin>`. Que fait-il de ce chemin ? » (a) il crée un namespace à cet endroit (b) il rejoint le namespace désigné, qui doit donc exister avant (c) il y déplace les interfaces de l'hôte | (b). [jailer.md:77-78](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L77-L78) et [network-for-clones.md:38-39](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L38-L39) **[doc]** | R2 |
| G-S0 | observation | « Quelle taille de fichier le processus Firecracker peut-il écrire ? » | le script lit la ligne `Max file size` de `/proc/<pid>/limits` ; valeur attendue 67 108 864 octets (`RLIMIT_FSIZE` 64 Mio, [ARCHITECTURE.md:41](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L41), et la note sur l'effet futur sur les snapshots en [ligne 47](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47)) **[code]** ; le reçu garde la valeur (`FQ-M fsize_bytes`). L'auteur découvre la contrainte **avant** de la rencontrer. Demande KVM | S3 (créer) |
| G-S1 | choix | « Un snapshot est restauré. Que devient une connexion vsock ouverte au moment du snapshot, et un socket qui écoute dans l'invité ? » (a) les deux continuent (b) la connexion est fermée, le socket qui écoute reste actif (c) les deux sont fermés | (b). [snapshot-support.md:62-67](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L62-L67) et [756-766](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756-L766) **[doc]**. L'agent de fire2 écoute sur le port vsock 1024 ([cmd/agent/main.go:13](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L13)) **[code]** | S2 (restaurer) |
| G-S2 | choix | « Pourquoi deux clones d'un même snapshot ne peuvent-ils pas partager un namespace réseau ? » (a) l'hôte n'accepte qu'une interface TAP par namespace (b) Firecracker enregistre les noms de TAP choisis à la configuration et tente de les reprendre, or deux TAP du même nom ne cohabitent pas dans un namespace (c) la mémoire est partagée | (b) [network-for-clones.md:13-16](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L13-L16) **[doc]**. Le réseau n'est donc **pas** indispensable à S1 et S2 mais l'est à la démonstration des clones | clones |
| G-S3 | choix | « La config de boot d'un sandbox (`vm.json`) désigne un disque et un socket vsock. Quels éléments de l'hôte le nouveau processus devra-t-il retrouver pour restaurer ? » (a) le disque racine, le socket vsock et les TAP éventuels (b) le noyau seul (c) rien, tout est dans le snapshot | (a) [snapshot-support.md:510-516](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L510-L516) **[doc]** ; les champs du disque et du socket sont dans [client.go:205-232](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L205-L232) **[code]** | S3 (restaurer) |
| G-S4 | observation | « Le snapshot pris sur le worker A peut-il être restauré sur le worker B ? » | le script lit `uname -r`, le modèle de processeur et le drapeau `xsave` de `/proc/cpuinfo` des deux machines et écrit `FQ-M same_kernel`, `same_cpu_model` et `same_xsave` (0 ou 1) ; sans XSAVE d'un côté, `KVM_SET_XCRS` échoue et la reprise est impossible de ce côté ([31](31-firecracker-snapshots.md) §14.4). Le jeu **ne juge pas** la valeur : l'observation suffit. La doc dit que les snapshots doivent être restaurés sur une configuration logicielle et matérielle identique ([snapshot-support.md:782-786](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L782-L786)) **[doc]** et déclare instable le passage entre noyaux hôtes différents ([versioning.md:86-93](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/versioning.md#L86-L93)) **[doc]** | snapshots multi-machines |

Pourquoi ces portes ne livrent pas la solution **[déduction]** : aucune ne dit quoi écrire ni dans quel ordre appeler quoi ; G-S3 dit seulement que des ressources de l'hôte comptent à la restauration, pas comment les rendre disponibles dans le jail de fire2 ; G-S4 pose la question multi-machines que le projet visera plus tard sans y répondre.

**Exemple d'échelle sur une tâche absente de 72 : « S3, créer un snapshot depuis le worker ».** Les niveaux suivent 72 (3.3). Chaque palier est une **question ou un lieu**, jamais une suite d'étapes. Les chiffres cités sont ceux du code et de la doc.

| Niveau | Texte affiché | Ce qu'il ne dit pas |
|---|---|---|
| 0 | « Un sandbox qui tourne peut produire des fichiers qui permettent de le recréer ailleurs, sans que son état visible change une fois l'opération finie. » | comment |
| 1 | « Que dit `docs/ARCHITECTURE.md`, ligne 47, d'un fichier de la taille de la mémoire de l'invité écrit depuis le jail ? Quelle commande te montre la limite réelle du processus ? » (rejoint G-S0) | quelle valeur mettre |
| 2 | « Dans `snapshot-support.md`, lis le début de la section « Snapshot API » (ligne 195) : dans quel état doit être la VM quand le snapshot est pris ? Et la section « Provisioning host disk space » (ligne 615) : de quoi parle-t-elle ? » | les requêtes, leur ordre, les champs |
| 3 | « Pendant l'écriture, l'API de Firecracker répond-elle au sondage de 2 secondes du worker ([sandboxmgr/CLAUDE.md:24](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L24)) ? Quel état le worker rapporte-t-il si elle se tait (`UNKNOWN`, [ligne 18](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L18)) ? La doc de divergence dit que l'orchestrateur échoue un sandbox que son worker ne liste plus après 15 s par défaut ([docs/state-divergence.md:29](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L29)) ; que se passe-t-il si l'écriture dure plus longtemps ? Mesure-le avec un invité de 256 Mio, le maximum que fire2 accepte aujourd'hui ([worker/monitoring.go:69-77](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L69-L77)), en remplissant ou non sa mémoire. » | si l'API répond ou non (je ne l'ai pas vérifié **[incertain]**), ni la correction |
| 4 | **interdit pour les snapshots** (72) | |

Le niveau 3 est une question « où est la panne » ancrée dans le dépôt : elle ne se règle pas en recopiant du code, et son résultat est une **mesure** (le reçu garde la durée et le nombre de secondes sans réponse).

**Contrôle mécanique des textes d'indice** **[déduction]** : une règle `make lint-hints` refuse un indice des tâches de snapshot qui contient un bloc de code, un chemin `/snapshot/…` ou un nom de champ des paramètres de création et de chargement de snapshot (la liste exacte vit dans le fichier du contrôle, pas dans ce document que l'auteur lit ; sources : [firecracker.yaml:989-1015 et 2071-2206](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/swagger/firecracker.yaml#L989)) **[doc]**, ou un verbe à l'impératif suivi de plus de trois étapes numérotées. Les noms d'états (`Paused`) restent permis, comme dans l'échelle de 72. Ce contrôle ne remplace pas la relecture : il n'attrape que les fuites grossières.

## 6. Liste noire

1. **Séries (streaks) de jours.** Étude GitHub : séries longues abandonnées au retrait, travail du week-end, jours à une seule contribution ([arXiv](https://ar5iv.labs.arxiv.org/html/2006.02371)). Le projet est un loisir, la règle est « une pause ne coûte rien ». Même avec gel ou braises, le principe reste de défendre un record (Mobbin).
2. **XP au nombre de commits, de lignes ou d'heures.** L'étude GitHub montre des contributions minimales pour tenir la série (plus de 40 % des jours en fin de longue série). Le jeu récompenserait le bruit.
3. **Perte d'XP, de vies, de niveau ou de « santé ».** Habitica : tous les participants subissent des effets contre-productifs, dont la punition aux moments productifs ([Diefenbach et Müssig](https://epub.ub.uni-muenchen.de/77668)). Amabile : les revers pèsent 2 à 3 fois plus que le progrès **[secondaire]**.
4. **Calendrier ou minuteur imposé** (défi du jour, saison, événement limité). Animal Crossing est critiqué pour son horloge (source secondaire) ; Advent of Code explique son minuit par la disponibilité de son auteur, pas par un bénéfice pour le joueur.
5. **Classements globaux, comparaison avec des inconnus.** Le fondateur de Zachtronics les juge mauvais ; Advent of Code a supprimé le sien pour cause de stress et d'abus ; en solo, il n'y a personne.
6. **Monnaie de pénurie pour « acheter » une protection** (gels de série payants, potions). Boot.dev fait acheter des « flammes gelées » (objet « relativement cher ») pour protéger la série ; Mobbin résume que le gel existe parce que rater un jour a été conçu pour sembler catastrophique. Dans un projet gratuit et personnel, aucun sens.
7. **Pénalité pour avoir regardé un indice.** Cela pousse à ne pas demander d'aide (le cas Boot.dev reste à vérifier). Ici : indice gratuit, preuve exigée dans tous les cas.
8. **Verrous par durée** (attendre 24 h, énergie). Aucun lien avec la connaissance ; contraire au rythme libre.
9. **Preuve par déclaration seule** (case cochée sans sortie). Casse l'ancrage sur la preuve ; les utilisateurs d'Habitica contournent les règles qu'ils jugent injustes (renommer les tâches).
10. **Récompense aléatoire (coffre, tirage).** Aucun lien avec la preuve ; rien dans les sources lues ne la justifie **[déduction]**.
11. **Écran de fin sans événement.** Factorio a remplacé le satellite par un lancement de capsule d'évasion en voulant que le joueur voie tôt vers quoi il progresse (FFF-257). Mieux vaut un boss-démo final réel **[déduction]**.
12. **Notifications et rappels.** Contraires à « une pause ne coûte rien » ; inutiles hors ligne.
13. **Texte libre obligatoire pour progresser.** L'effort doit aller dans le code, pas dans le jeu.
14. **Cinq mesures affichées en classement.** Le fondateur de Zachtronics note que chaque mesure ajoutée est optimisée de façon dégénérée ; il en fait du gameplay. Ici **[déduction]** : on risque de ne travailler que la mesure facile. Trois instruments au départ.
15. **Anti-triche dans un jeu hors ligne** (secret dans le HTML, signature, chaîne de hachage entre reçus). Tout ce que le fichier contient est lisible par celui qui le lance : la protection ne protège de rien, et elle coûterait une clé à perdre et un import plus fragile (3.2). La somme de contrôle du reçu sert à détecter une copie ratée, pas un tricheur.

## 7. Ce que ça change pour fire2

**À copier.**

- **Étapes vérifiées par tests** (Codecrafters) pour toutes les tâches : un script de preuve par tâche, versionné dans le dépôt de la roadmap.
- **Instruments de mesure** à la Zachtronics : l'auteur a des chiffres à produire (boot, exec, dm-thin) ; un histogramme de ses propres mesures donne un retour sans jugement.
- **Journal de bord** à la Outer Wilds : l'auteur apprend, ses sorties d'erreur sont de la connaissance. Pour les snapshots, cela permet de donner des **questions et des notions** sans donner la solution.
- **Vœu à rang** et **réengagement** d'Ironsworn : une étape peut se redécouper sans honte.

**À simplifier.** Pas de monnaie, pas de boutique, pas de classes de personnage : XP, niveaux et pièces de machine suffisent. Trois instruments au départ.

**À ne pas copier.** Séries et protections de séries (Duolingo, Boot.dev), classement et social, punition de l'absence (Habitica, Beeminder).

**Sur l'ordre réseau puis snapshots.** Ce document ne tranche pas la technique. Côté jeu, une carte avec **deux portes visibles** (« réseau », « snapshots ») fonctionne quel que soit l'ordre ; le jeu ne doit pas figer l'ordre **[déduction]**. Une information utile au débat vient de la doc de Firecracker : restaurer un snapshot sur la même machine ne demande pas de réseau (la tâche S1 de 72 l'exclut explicitement), mais **restaurer deux clones d'un même snapshot en demande un par VM** (G-S2, 5.1). La carte doit donc exprimer des **dépendances réelles** et non une file : S1 et S2 n'ont pas besoin de R2 ; « deux clones avec la même IP invité » a besoin des deux **[déduction]**.

### 7.1 Les étapes qui sont des boss, et les dépendances

Principe : un boss est **la démo qui termine une étape**, prouvée par **une seule commande** qui enchaîne les critères de l'étape et vérifie que « rien ne reste » après nettoyage (le critère B1 que le dépôt de fire2 applique déjà à ses tests de jailer : [`assertB1`, jailer_e2e_test.go:109-115](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L109-L115) ; [ARCHITECTURE.md:90](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : « chaque test vérifie B1 après lui-même ») **[code]**. Esquisse **[hypothèse, à aligner avec `ROADMAP.md`, qui n'existe pas encore au moment où ceci est écrit]** :

| Étape (hypothèse) | Boss = démo | Critères enchaînés (extraits de 72) | Dépend de | KVM |
|---|---|---|---|---|
| Réseau | « la VM sort sur Internet » : un `exec` lance une requête HTTPS depuis le sandbox et lit le code de réponse | R2-a (interface `up`), R2-b (ping), R2-c (liens de l'hôte inchangés), R2-d (rien ne reste après `Remove`), plus le code de réponse attendu | G-R0, G-R1 | oui |
| Snapshot à la main | « un compteur continue après un kill et une restauration dans un autre processus » | S1-a à S1-d | G-S1 | oui |
| Pause/reprise dans le worker | « `State` dit PAUSED, `Exec` refusé, puis accepté » | S2-a à S2-e | S1 | oui |
| Snapshot dans le worker | « créer puis restaurer par l'API du worker, le processus du guest a gardé son PID » | à définir | S2, G-S0, G-S3 | oui |
| Clones | « deux sandboxes restaurés d'un même snapshot, même IP invité, chacun répond » | R2-e et les critères de restauration | Réseau, Snapshot dans le worker, G-S2 | oui |
| Multi-machines | « un snapshot créé sur A est restauré sur B » ou refus documenté si les noyaux diffèrent | à définir | Snapshot dans le worker, G-S4 | oui, deux hôtes |

Points de contrôle sur la route de l'API d'`exec` pour la démo réseau **[code]** : `POST /api/sandboxes/{id}/exec` avec un JSON `{"command": [...], "env": {...}, "cwd": "..."}` ([http.go:58](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L58), [72-76](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L72-L76)), réponse `{"exit_code", "stdout", "stderr"}` ([http.go:82-86](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L82-L86)). Le sandbox doit être `RUNNING`, sinon `400` « sandbox not running » ([http.go:550-552](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L550-L552)). Un piège pour les scripts de preuve : **la cible par défaut des commandes `make sandbox-*` est la production** (make/sandbox.mk:17-18) ; tout script de preuve exige un `API_HOST` explicite (3.2).

### 7.2 Quels cadrans correspondent à quelles mesures, avec ou sans `/dev/kvm`

Sur la machine où cette recherche a été faite, il n'y a pas de `/dev/kvm` **[mesure locale]** ; les espaces de noms utilisateur sont aussi refusés (`unshare -Urn` répond « write failed /proc/self/uid_map: Operation not permitted »), donc même un essai de création de TAP dans un namespace jetable y est impossible sans root **[mesure locale]**. L'auteur, lui, a une machine avec KVM ; le tableau dit ce qui exige quoi.

| Cadran (brique 9) | Mesure | Commande déjà dans le dépôt | KVM | Root | Docker | Source |
|---|---|---|---|---|---|---|
| Orchestrateur | `BENCH create` (40 appels), `exec`, `get`, `list` (100 appels chacun) : min, p50, p95, max, moyenne | `FIRE2_BENCH=1 go test -tags integration ./test/divergence -run TestBenchLatency -v -count=1` | non (faux VMs) | non | **oui** (Postgres en conteneur) | [bench_test.go:19-21 et 84](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/bench_test.go#L19-L21), [testutil/postgres.go:110-115](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/postgres.go#L110-L115) **[code]** |
| Chemin d'une requête | lignes `STEP <route> <étape> p50=` (parse, db_sandbox, db_worker, client_new…) tirées de l'en-tête `Server-Timing` | la même commande | non | non | oui | [bench_test.go:103](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/bench_test.go#L103), [http.go:534-563](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L534-L563) **[code]** |
| Tests | durée et réussite de `make test` (`go test ./...`, sans étiquette) | `make test` | non | non | non vérifié | [Makefile:9-10](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L9-L10) **[code]** ; je n'ai pas pu l'exécuter ici (file d'attente pleine), donc **aucune durée citée** **[incertain]** |
| Démarrage | `LATENCY create→exec: p50=… min=… max=…` sur 10 essais (environ 4,4 s avec un invité systemd d'après le dépôt) | `sudo -E go test -tags jailer_e2e -run TestJailerLatency -v ./internal/packages/sandboxmgr` | oui | oui | non | [jailer_e2e_test.go:731-753](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L731-L753), [sandboxmgr/CLAUDE.md:66](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L66) **[code]** |
| Limites | pics de `memory.current` et `pids.current` (idle 180 Mio, pic 290 Mio, limite 320 Mio pour un invité de 256 Mio) | `TestJailerMeasureLimits` | oui | oui | non | [ARCHITECTURE.md:65-76](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L65-L76) **[code]** |
| Snapshot (à créer) | taille des deux fichiers, durée pause→fichiers, durée chargement→premier `exec` | à écrire dans S1 | oui | selon l'outil | non | tâche S1 de 72 |
| Réseau (à créer) | durée de création du TAP, delta create→Running, ping | à écrire dans R2 | oui pour le ping | oui | non | tâche R2 de 72 |

Lecture : **sans `/dev/kvm`, deux cadrans de mesure peuvent s'allumer** (orchestrateur et chemin d'une requête, avec Docker). Le cadran Tests le peut aussi si `make test` passe sans Docker, ce qui n'est pas vérifié. Les quatre autres (démarrage, limites, snapshot, réseau) demandent l'hôte de l'auteur. Le jeu doit donc afficher ces quatre cadrans « éteints, en attente d'une mesure sur une machine avec KVM » sans le présenter comme un manque : le champ `env.kvm` du reçu (3.1) sépare les mesures par contexte, et un cadran n'accepte une mesure de démarrage que si `kvm` vaut vrai. Deux pièges de lecture : les durées de Go s'impriment avec U+00B5 (3.1), et les lignes de `t.Logf` sont précédées de `fichier_test.go:ligne:` : les expressions de lecture ne doivent pas être ancrées en début de ligne **[mesure locale, sur une sortie de test de même format]**.

### 7.3 Exemple chiffré : une tâche de 1 h 30 avec sa preuve

Tâche **I1 : allumer le cadran Orchestrateur** (hypothèse de tâche ; elle ne dépend d'aucun KVM). Convention proposée pour l'XP **[hypothèse]** : le nombre de minutes estimées, fixé avant de commencer, comme le rang d'un vœu d'Ironsworn ; donc **90 XP**.

| Étape | Durée estimée | Livre |
|---|---|---|
| lire `bench_test.go` (106 lignes) et `internal/timing/timing.go` | 20 min | une prédiction écrite : p50 de `create` entre quelle et quelle valeur ? |
| lancer la commande ci-dessous une première fois (Docker nécessaire) | 20 min | la sortie brute |
| écrire `tools/prove/I1.sh` (conversion des durées en microsecondes, émission des lignes `FQ-…`) | 35 min | le script |
| lancer `make prove TASK=I1`, importer le reçu | 15 min | le reçu |

Commande de preuve (`make prove TASK=I1` appelle `qreceipt` avec le script) :

```
FIRE2_BENCH=1 go test -tags integration ./test/divergence -run TestBenchLatency -v -count=1
```

Critères que le script émet, dérivés de ce que le code garantit **[code]** (`const n = 40` pour les créations, 100 tours pour `exec`, `get` et `list`, [bench_test.go:32 et 61](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/bench_test.go#L32)) :

| Critère | Condition | Part d'XP |
|---|---|---|
| I1-a | le test sort avec le code 0 et la ligne `--- PASS: TestBenchLatency` est présente (et pas `SKIP`, qui arrive si `FIRE2_BENCH` est vide) | 30 |
| I1-b | quatre lignes `BENCH` (`create`, `exec`, `get`, `list`), avec `n=40` pour la première et `n=100` pour les autres | 30 |
| I1-c | au moins une ligne `STEP` par route | 15 |
| I1-d | le fichier `prediction.md` a été commité avant `mesure.md` (voir 72, 3.5) | 15 |

Mesures émises (`FQ-M`) : `create_p50_us`, `exec_p50_us`, `get_p50_us`, `list_p50_us`, plus les `STEP`. Lecture du format, vérifiée sur une sortie réelle de `go test -v` qui utilise la **même** chaîne de format que le dépôt : `    b_test.go:9: BENCH create  n=5   min=820µs     p50=1.21ms    p95=30ms      max=30ms      mean=7.28ms`. Une expression qui fonctionne : `BENCH\s+(\w+)\s+n=(\d+)\s+min=(\S+)\s+p50=(\S+)` ; les espaces de remplissage de `%-7s` et `%-9s` obligent à `\s+`, pas à un espace. Les unités possibles sont `µs`, `ms` et `s`.

Ce que le jeu fait de ce reçu : les critères vrais donnent l'XP correspondant une seule fois ; un critère faux écrit dans le journal la ligne `FQ-CHECK I1-b fail` et le `tail` exact de la sortie, avec l'indice suivant ; les quatre `p50` alimentent l'histogramme du cadran Orchestrateur, séparé par `env` (la charge de la machine compte : 2.6) ; si le reçu a `env.kvm=false`, rien ne change pour I1, ce qui en fait la tâche idéale pour **tester la chaîne reçu, import, cadran** avant d'avoir une machine avec KVM.

## Incertitudes

- Les conférences GDC sont lues **par sous-titres automatiques** : pas de diapositives, des noms mal reconnus, des chiffres possiblement faux ; je n'en cite que des idées. Les chiffres de Duolingo ne sont pas vérifiables.
- Aucune source primaire de conception sur Stardew (l'entretien lu n'en parle pas), Strava (dossier boursier non public), les cartes de quête ni Turing Complete ; les études Strava sont des mémoires d'étudiants. Aucune brique n'en dépend. Le code de Nandgame est une source primaire sur son stockage, pas sur sa conception.
- L'étude Habitica compte 45 utilisateurs sur 2 semaines ; je n'ai lu que le résumé, et je n'ai pas trouvé d'étude d'abandon à grande échelle propre à Habitica.
- L'étude GitHub est observationnelle, sur un événement unique ; les auteurs parlent d'hypothèses pour la qualité du travail.
- « Les séries sont mauvaises » n'est pas démontré pour tout le monde : freeCodeCamp et Duolingo rapportent des bénéfices (identité, achèvement). Mon choix de les écarter vient du contexte (solo, loisir, pauses attendues), pas d'une preuve universelle.
- Les classements de la section 4 sont mon jugement. Le coût de saisie est maintenant un **compte de gestes** (4.1), pas une mesure sur une personne : il n'y a eu aucun test avec un utilisateur, et le seul visé est l'auteur. La mesure du délai d'import (4.1) est un protocole, pas un résultat.
- Le format du reçu (3.1) et son vérificateur ont été essayés avec un prototype Go et un vérificateur JavaScript dans **Chromium 161 seulement**. Firefox et Safari ne sont pas testés ; le comportement de `localStorage` sur `file://` y diffère probablement (3.4). Le prototype n'est pas livré dans le dépôt.
- Aucune étude ne porte sur un développeur solo avec un jeu autour d'un projet personnel (2.18). Les chiffres de reprise après une pause (35 à 55 %, 21 à 26 %) viennent d'un résumé, et portent sur des développeurs de cœur d'organisations.
- Les portes et indices de 5.1 ont leurs réponses vérifiées dans la doc ou le code, mais **leur effet sur un apprenant n'est pas testé**. Le niveau 3 de l'exemple S3 pose une question dont je n'ai pas vérifié la réponse (l'API de Firecracker répond-elle pendant l'écriture ?), exprès : c'est une mesure à faire.
- La table des étapes et des boss (7.1) et la convention d'XP (7.3) sont des hypothèses : `ROADMAP.md` n'existait pas quand ce passage a été écrit, et il doit prévaloir.
- `make test` n'a pas pu être exécuté ici (file d'attente pleine) : aucune durée citée.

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
- [Factorio FFF-275](https://factorio.com/blog/post/fff-275), [FFF-257](https://cf-www.factorio.com/blog/post/fff-257) et [wiki Technologies](https://wiki.factorio.com/Technologies)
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

Ajoutées dans la deuxième passe (23/12/2026) :

- GDC, sous-titres automatiques : [Slay the Spire : Metrics Driven Design and Balance](https://www.youtube.com/watch?v=7rqfbvnO_H0) ; [Sparking Curiosity-Driven Exploration Through Narrative in Outer Wilds](https://www.youtube.com/watch?v=QaGu9tGCNbI) ; [Breathing Life into Greek Myth: The Dialogue of Hades](https://www.youtube.com/watch?v=m5KJSAj4afg) ; [Roguelikes and Narrative Design with Hades Creative Director (GDC Podcast)](https://www.youtube.com/watch?v=Rnlax6eATVY)
- [Nandgame, index-DtGTIeG0.js](https://nandgame.com/assets/index-DtGTIeG0.js) (code lu) ; [Game Developer, Road to the IGF : Stardew Valley](https://gamedeveloper.com/design/road-to-the-igf-concernedape-s-i-stardew-valley-i-) (rien sur le rythme)
- [Parnin et Rugaber, Resumption Strategies for Interrupted Programming Tasks (PDF)](https://sites.cc.gatech.edu/reverse/repository/resumptionstrategies.pdf) ; [Miller et al., Why Do People Give Up FLOSSing? (PDF)](https://cmustrudel.github.io/papers/miller19dropout.pdf) ; [Coelho et Valente, Why Modern Open Source Projects Fail](https://ar5iv.labs.arxiv.org/html/1707.02327) ; [Will You Come Back to Contribute? (résumé)](https://arxiv.org/abs/2103.04656) ; [BPS Research Digest sur Lally et al. 2010](https://bps.org.uk/research-digest/how-form-habit)
- [MDN, Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) ; [MDN, Using the Web Storage API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API) ; [MDN, prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) ; [WCAG 2.2](https://www.w3.org/TR/WCAG22/) ; [Bugzilla 1730535](https://bugzilla.mozilla.org/show_bug.cgi?id=1730535)
- Firecracker au commit 4c43556 : `docs/snapshotting/snapshot-support.md`, `network-for-clones.md`, `versioning.md`, `docs/jailer.md`, `src/firecracker/swagger/firecracker.yaml`
- fire2 au commit 3ab2f45 : `Makefile`, `make/sandbox.mk`, `docs/ARCHITECTURE.md`, `docs/state-divergence.md`, `test/divergence/bench_test.go`, `internal/testutil/postgres.go`, `internal/packages/orchestrator/http.go`, `internal/packages/runtime/client.go`, `internal/packages/sandboxmgr/jailer_e2e_test.go`, `internal/packages/sandboxmgr/CLAUDE.md`, `cmd/agent/main.go`
- Essais locaux (Chromium 161, prototype Go du reçu, `go test` d'un test factice) : décrits en 3.1, 3.3, 3.4 et 7.2 ; non livrés.

Connues par résumés de recherche seulement : [Norton, Mochon, Ariely 2012](https://papers.ssrn.com/abstract=1777100), [Amabile et Kramer, HBS](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity), [NPR sur Stardew Valley](https://www.npr.org/2025/01/24/g-s1-44510/the-legacy-and-future-of-the-farming-game-stardew-valley), [CheatCC](https://www.cheatcc.com/articles/the-wall-clock-is-the-game-how-animal-crossing-tells-time/), [CBR](https://www.cbr.com/animal-crossing-stuck-in-the-past/), [JMIR 2019](https://jmir.org/2019/11/e14645/PDF), [mémoire UCT sur Strava](https://open.uct.ac.za/server/api/core/bitstreams/ce29be35-b681-405e-a768-49f6b5cea235/content).
