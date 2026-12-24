# 73. Jeu : les huit concepts, et ce que `fire2-quest.html` en a gardé

Date de rédaction : 24/12/2026. Ce document rend compte du choix du jeu. Ses sources sont les documents [70](70-jeu-motivation.md) (motivation), [71](71-jeu-mecaniques.md) (mécaniques) et [72](72-jeu-apprendre.md) (apprendre).

## En bref

- Huit concepts ont été écrits, chacun sur un parti pris imposé et différent. Chacun a reçu cinq critiques, a été réécrit pour y répondre, puis cinq juges ont noté les huit versions finales sur 100.
- « La Machine visible » arrive première (74), devant la grotte à explorer (68,2). Aucun concept ne passe 75 : tous étaient jugés proches d'un registre de preuves avec un habillage.
- Le jeu réalisé part de la machine et lui greffe cinq idées des autres : le pari avant le travail, l'inventaire avant et après, les mesures face à un repère publié, la question reposée plus tard, la validation à la main sans XP.
- **Limite à garder en tête : concepteurs, critiques et juges étaient des IA, pas des joueurs.** Deux juges sur cinq ont écrit n'avoir pas relu les documents de recherche. Ces notes ont aidé à trancher, elles ne prouvent pas que le jeu motivera l'auteur.

## 1. Le concours

Le joueur visé : une seule personne, sur son temps libre, pendant des mois, avec des pauses de plusieurs semaines. Les contraintes : XP sur preuve seulement, rien qui punisse une pause, une à trois minutes de jeu avant et après le travail, un seul fichier hors ligne.

Les cinq angles, pour les critiques puis pour les juges : la motivation, le joueur fatigué à 23 h, la conception de jeux, l'apprentissage, la réalisation en un fichier. Barème des juges : envie de revenir aux jours 60 et 200 (40), apprentissage réel (20), honnêteté des preuves (15), clarté immédiate (15), faisabilité et beauté (10).

| Rang | Concept | Le parti pris | Notes des cinq juges | Moyenne |
|---|---|---|---|---|
| 1 | La Machine visible | un schéma vivant de fire2, dont chaque pièce s'allume sur preuve | 78, 68, 78, 74, 72 | 74,0 |
| 2 | Topo fire2 | une grotte à cartographier : chaque preuve trace une galerie | 70, 64, 67, 66, 74 | 68,2 |
| 3 | Le Carnet de forge | le jeu de rôle solo papier : vœux, jalons, échecs rangés avec leur cause | 55, 60, 77, 72, 64 | 65,6 |
| 4 | La Paillasse | un laboratoire : histogrammes de ses propres mesures | 57, 74, 60, 64, 68 | 64,6 |
| 5 | Le Second Poste | un récit court, une page par démo | 52, 70, 64, 78, 52 | 63,2 |
| 6 | La Flotte | une simulation d'agents que les capacités prouvées débloquent | 65, 62, 71, 58, 57 | 62,6 |
| 7 | Le Registre | le moins de jeu possible : un carnet de preuves | 60, 57, 57, 68, 60 | 60,4 |
| 8 | L'Almanach | des pronostics sur la machine, tranchés par la sortie | 62, 61, 50, 70, 55 | 59,6 |

Les juges ne sont pas d'accord entre eux : deux mettent la machine en tête, les trois autres préfèrent chacun un concept différent (la Paillasse, le Second Poste, Topo). La machine gagne parce qu'aucun ne la note sous 68.

## 2. Ce qui a été gardé

| Dans le jeu | Vient de | Pourquoi |
|---|---|---|
| Le schéma de fire2 en coupe, une lampe par tâche, et la machine qui rejoue la capacité à la fin d'une étape | La Machine visible | Le progrès montré est celui du vrai logiciel, pas un avatar |
| Le pari avant de commencer, comparé ensuite à la sortie | L'Almanach | La surprise vient de la machine, sans hasard ajouté. Prédire avant d'essayer aide à apprendre ([72](72-jeu-apprendre.md)) |
| `f2 inv avant` et `f2 inv apres` dans les démos | Le Second Poste | « Rien ne reste sur l'hôte » est une vraie propriété de fire2, et un bon critère |
| Les instruments : ses propres mesures, et un repère publié en pointillé | La Paillasse | On se compare à soi-même, le repère donne l'échelle |
| La question de contrôle, reposée quelques séances plus tard | Topo fire2 | Se tester après un délai bat relire. Le délai se compte en séances de travail, jamais en jours |
| La sortie ratée gardée au carnet | Le Carnet de forge | Un échec avec son message exact sert plus tard |
| « Ma preuve est bonne, mais refusée » : lampe hachurée, 0 XP | Le Registre | Un motif trop strict ne doit jamais bloquer le joueur |

## 3. Ce qui a été refusé, même bien noté

- **Un outil de reçus dans fire2** (`make quest`, `q`, `fq`), demandé par la plupart des juges : le terminal jugerait, le HTML ne ferait que lire. C'est plus robuste. Mais il faudrait écrire et maintenir cet outil dans fire2 avant la première lampe. Le jeu garde le collage : la commande contient un jeton propre à la page, et les motifs sont dans le jeu. **À revoir** si coller la sortie devient pénible, ou si les refus à tort se multiplient.
- **La suppression de l'XP**, défendue par plusieurs juges au nom du document [70](70-jeu-motivation.md). La mission demandait de l'XP sur preuve. Le compromis : elle est petite, connue d'avance, ne débloque rien, et ne se perd qu'en retirant soi-même une preuve.
- **La simulation de flotte** : une seconde application à écrire, pour montrer une charge inventée.
- **Le récit** : la méta-analyse lue lui trouve un effet sur le comportement, pas sur la motivation ([70](70-jeu-motivation.md)), et douze pages se lisent une fois.
- **La feuille topographique** : belle, mais elle ajoute une métaphore entre l'auteur et son propre logiciel.
- **La contre-épreuve « casse-le »**, obligatoire sur les tâches centrales : bonne idée, trop lourde à chaque fois. Elle vit dans les tests écrits rouges d'abord.

## 4. Ce qui ferait changer d'avis

| Signal, après une dizaine de tâches | Ce qu'il faudrait faire |
|---|---|
| Ouvrir le jeu prend plus de trois minutes par séance | Se passer du jeu : `ROADMAP.md` et `roadmap/` contiennent tout le travail |
| Plus d'une preuve juste sur dix est refusée | Desserrer les motifs dans `outils/etapes/`, ou passer aux reçus produits par le terminal |
| Le pari n'est jamais rempli | L'enlever : une mécanique ignorée est du bruit |
| L'XP devient le but (tâches faciles choisies pour les points) | La masquer |
