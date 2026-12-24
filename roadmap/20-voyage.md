<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 20. Des snapshots qui voyagent

[Feuille de route](../ROADMAP.md#étape-20-des-snapshots-qui-voyagent) · [avant : 19. Une liste de domaines](19-domaines.md) · [après : 21. Parler le SDK d’E2B](21-sdk.md)

Un snapshot de fire2 (étapes 13 à 15) est un fichier mémoire complet de la taille de la RAM de l’invité, 256 Mio au plus (`worker/monitoring.go:47`), rangé sur le disque du worker qui l’a produit, avec un volume dm-thin d’un pool local (`thin/pool.go:111`). Une sandbox en pause ne survit donc pas à la perte de sa machine. Hypothèse non mesurée ici : les snapshots gagnent peu sur la création d’une sandbox de 256 Mio (les chiffres de l’étape 14 le diront) ; leur valeur est la pause, le fork et le déplacement, et cette étape ne se justifie que si les mesures de l’étape 14 et celles de 20.1 le montrent. Les pages à la demande, les différentiels et la mémoire partagée (20.2 à 20.5) sont en option : elles servent seulement si 20.1 montre que la taille ou le temps de copie gêne.

**À la fin** : fire2 reprend une sandbox en pause sur une autre machine depuis un stockage S3 chiffré, y compris quand la machine d’origine est perdue, si 20.1 conclut à continuer (sinon l’étape se ferme sur ses mesures) ; les pages à la demande, les snapshots différentiels et la mémoire partagée entre clones restent en option.

**Si tu t’arrêtes ici** : Si 20.1 conclut à arrêter : le dépôt garde `lieux.sh`, trois chiffres et une page de décision, et 20.6 à 20.13 ne se font pas. Après 20.10 : un snapshot avec mémoire se reprend sur une autre machine depuis un stockage S3, sans chiffrement ; le worker refuse alors tout stockage hors du réseau privé (20.8). Après 20.12 : le stockage est chiffré et ce refus tombe. Les tâches 20.2 à 20.5 ne sont pas nécessaires pour y arriver.

| Tâche | Durée |
|---|---|
| [20.1 Mesurer la mémoire touchée, puis décider](#201-mesurer-la-mémoire-touchée-puis-décider) | 1 h 15 |
| [20.2 Servir des pages à la main avec userfaultfd](#202-servir-des-pages-à-la-main-avec-userfaultfd) | 2 h |
| [20.3 Un checkpoint différentiel, creux sur disque](#203-un-checkpoint-différentiel-creux-sur-disque) | 1 h 15 |
| [20.4 Reprendre un snapshot fils depuis son parent](#204-reprendre-un-snapshot-fils-depuis-son-parent) | 1 h 30 |
| [20.5 Un seul fichier mémoire pour plusieurs clones](#205-un-seul-fichier-mémoire-pour-plusieurs-clones) | 1 h 30 |
| [20.6 Envoyer la mémoire et l’état vers un stockage](#206-envoyer-la-mémoire-et-létat-vers-un-stockage) | 1 h 45 |
| [20.7 Envoyer le volume disque du snapshot](#207-envoyer-le-volume-disque-du-snapshot) | 1 h 45 |
| [20.8 Brancher un stockage S3](#208-brancher-un-stockage-s3) | 1 h 30 |
| [20.9 Refuser ou choisir une machine pour une reprise](#209-refuser-ou-choisir-une-machine-pour-une-reprise) | 1 h 45 |
| [20.10 Reprendre un snapshot sur l’autre machine](#2010-reprendre-un-snapshot-sur-lautre-machine) | 2 h |
| [20.11 Supprimer un snapshot sans casser ses dépendants](#2011-supprimer-un-snapshot-sans-casser-ses-dépendants) | 1 h 15 |
| [20.12 Chiffrer les snapshots dans le stockage](#2012-chiffrer-les-snapshots-dans-le-stockage) | 2 h |
| [20.13 Pause sur une machine, reprise sur l’autre](#2013-pause-sur-une-machine-reprise-sur-lautre) | 2 h |

## 20.1 Mesurer la mémoire touchée, puis décider

*1 h 15 ; après 15.17, 16.15*

Un script `test/snapshots/lieux.sh` donne les chemins des fichiers d’un snapshot sur un worker, trois chiffres sont mesurés (taille réelle de la mémoire, part touchée après reprise, blocs du volume disque d’un clone) et `docs/decisions/snapshots-legers.md` dit en une ligne si tu continues l’étape ou si tu t’arrêtes là.

Un invité de fire2 a 256 Mio au plus (`SandboxMemMiB`, `worker/monitoring.go:47`) : un snapshot complet copie 256 Mio, et le chargement à la demande (les pages ne sont lues qu’au moment où l’invité les touche) ne fait gagner que ce que la VM ne touche pas après la reprise. Un article sur des fonctions serverless donne 9 % de mémoire touchée en moyenne (lien en Sources) : cela ne dit rien de tes sandboxes. Sans ces chiffres, les tâches suivantes s’écrivent sur une hypothèse.

**Avant de commencer, parie.** Après la reprise d’un clone et une commande `ls`, quelle part des 256 Mio est présente en mémoire de l’hôte, et quelle part est devenue privée parce que l’invité l’a écrite ?

### Le travail

1. Relis le tableau de mesures commité à l’étape 14 (clone contre démarrage à froid) pour savoir ce que la reprise coûte déjà. Ouvre `docs/decisions/snapshots-legers.md` et écris, avant de mesurer, la ligne `Prédiction : N %` : la part des 256 Mio qu’un clone touche entre sa reprise et sa première commande. Ajoute `Décision : à écrire` et `Raison : à écrire`. La décision s’écrira en ASCII : `continuer` ou `arreter`.
2. Écris `test/snapshots/lieux.sh`, après avoir repéré où 14.2 range la mémoire et l’état d’un snapshot gardé (`docs/clones.md`, section `Dossier des snapshots gardés`) et où 12.4 range son volume.
   - Recherche : `grep -rn 'snapshot' internal/packages/sandboxmgr internal/packages/thin` montre où 12.4 range le volume.
   - Entrée et sortie : le script lit la variable `SNAP` (un `snapshot_id`) et imprime `memoire=<chemin>`, `etat=<chemin>` et `thin=<identifiant thin du checkpoint>`.
   - Disque : le disque d’un snapshot n’est pas un périphérique actif, il n’a pas de nom sous `/dev/mapper` tant que personne ne l’ouvre.
   - Pause : le script retrouve aussi ses fichiers. Ils sont dans le dossier de la sandbox (13.5), pas sous `snapshots/<id>/`. Le `snapshot_id` de la pause n’est que dans sa marque (13.3, 15.5).
   - Pause, `thin=` : il désigne le volume `fire2-sb-<id>` de la sandbox suspendue, un volume vivant et non un checkpoint.
   - Chemins absents : le script imprime les chemins même si les fichiers n’existent pas ; la présence se contrôle à part.
3. Lis comment le noyau compte la mémoire d’un processus : dans `/proc/<pid>/smaps`, la plage de 256 Mio d’un Firecracker restauré porte `Rss` (pages présentes) et `Anonymous` (pages devenues privées parce que l’invité les a écrites). Écris sur papier ce que `Rss` compte quand le fichier mémoire est mappé en privé, et ce que la lecture anticipée change à ce chiffre.
4. Lance la preuve : elle prend un snapshot d’une sandbox qui a rempli 60 Mo de mémoire, restaure un clone et lui fait lancer une commande ordinaire.
   - Fichiers : la preuve mesure ceux du snapshot avant de restaurer le clone.
   - Blocs du disque : compte ceux du volume `fire2-sb-<clone>` et ceux du volume d’origine.
   - Comparaison : le volume d’un clone est un snapshot thin de celui du snapshot, donc `dmsetup status` compte aussi les blocs partagés avec lui. Compare les deux chiffres.
   - Mémoire : lis celle du clone côté hôte.
5. Relis les chiffres, décide si tu construis le stockage distant (20.6 à 20.13), puis relance la preuve pour la faire accepter.
   - Objet de la décision : la copie d’un snapshot vers un autre stockage. Regarde la taille réelle de la mémoire et du disque mesurées, estime le temps de transfert à ton débit, et dis si cela vaut ce que ça coûte.
   - À écrire : remplace `à écrire` par `continuer` ou `arreter`, et par une raison d’au moins une phrase.
   - `arreter` : retire aussi 20.6 à 20.13. L’étape se ferme ici et le dépôt reste cohérent.
   - Options 20.2 à 20.5 : la part touchée (`touchee_pct`) suffit à les décider ; une ligne libre `Options : …` suffit.

### Où regarder

- [`internal/packages/worker/monitoring.go:47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L47) : `SandboxMemMiB` : 256 Mio, la taille d’un invité
- [`docs/ARCHITECTURE.md:47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47) : la limite de taille de fichier et ce qu’elle impose aux snapshots
- [`internal/packages/thin/pool.go:111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L111) : `CreateVolume` : le volume `fire2-sb-<id>` d’une sandbox
- [`firecracker docs/snapshotting/snapshot-support.md:115`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L115) : ce que la doc dit de la performance d’une restauration

Notions : Faute de page (page fault), mmap privé d’un fichier, Fichier creux (sparse).

### La preuve

```bash
D=docs/decisions/snapshots-legers.md
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
echo "== snapshot d'une sandbox qui a travaille"
ID=$(f2 new)
f2 run "$ID" 'head -c 60000000 /dev/zero | tr "\0" x > /dev/shm/plein' >/dev/null
SNAP=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
echo "snapshot_pret=$([ -n "$SNAP" ] && rdy "$SNAP" && [ -n "$(lieu "$SNAP" thin)" ] && echo oui || echo non)"
echo "== fichiers du snapshot"
M=$(lieu "$SNAP" memoire)
echo "memoire_apparente_mio=$(f2h "stat -c %s '$M'" | awk '{print int($1/1048576)}')"
echo "memoire_reelle_mio=$(f2h "du -m '$M' | cut -f1")"
echo "== part touchee apres reprise d'un clone"
C=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$SNAP\"}")
f2 run "$C" 'ls /usr/bin | wc -l; git --version' >/dev/null
echo "disque_origine_mio=$(f2h "dmsetup status fire2-sb-$ID | awk '{print int(\$4*512/1048576)}'")"
echo "disque_mappe_mio=$(f2h "dmsetup status fire2-sb-$C | awk '{print int(\$4*512/1048576)}'")"
f2h "$(cat <<'EOF'
p=$(pgrep -n -x firecracker)
awk '/^Size:/{s=$2} /^Rss:/{if(s>=200000){r+=$2;g=s}} /^Anonymous:/{if(s>=200000)a+=$2} END{if(g>0)printf "touchee_pct=%d\necrite_pct=%d\n", r*100/g, a*100/g}' /proc/$p/smaps
EOF
)"
f2 clean >/dev/null
sup "$SNAP"
echo "== decision ecrite"
p=$(sed -n 's/^Prédiction *: *\([0-9]*\).*/\1/p' "$D" | head -n 1)
d=$(sed -n 's/^Décision *: *//p' "$D" | head -n 1)
r=$(sed -n 's/^Raison *: *//p' "$D" | head -n 1)
if printf '%s' "$d" | grep -qiE '^(continuer|arreter)' && [ "${#r}" -ge 20 ]; then dec=$(printf '%s' "$d" | grep -oiE '^(continuer|arreter)'); else dec=incomplete; fi
echo "decision=$dec prediction=${p:-vide}"
```

Un snapshot est prêt avec un identifiant thin, le fichier mémoire a une taille réelle non nulle, le volume du clone a des blocs écrits, un clone restauré montre une part de mémoire touchée entre 1 et 100 %, et ta décision écrite est `continuer` ou `arreter` avec une raison, à côté de ta prédiction.

- Une machine KVM de test avec le worker de l’étape 15 et un orchestrateur d’essai ; `source ../fire2-roadmap/outils/f2.sh` et `FIRE2_HOTE` réglé. Si cette machine n’a pas encore été déclarée, lance `f2 essai` une fois (il demande le mot « essai »).
- Les étapes de snapshot demandent `xsave` : `grep -c -w xsave /proc/cpuinfo` doit rendre 1 ou plus sur cette machine.
- Pendant 20.1 à 20.8, une seule machine est enrôlée : si tu en as deux, arrête le service `fire2-worker` de l’autre (le champ `worker` de 16.14 est l’autre moyen, mais cette preuve ne le passe pas).
- La sandbox du test lance git : l’image de l’étape 4 suffit.
- Dans toutes les preuves de l’étape, le checkpoint avec mémoire est `POST /api/sandboxes/<id>/checkpoints` avec le corps `{"memory":true}` (15.13 ; sans ce corps le checkpoint reste disque seul).
- Les preuves suppriment leurs snapshots ; ceux d’un essai raté sont retirés par l’expiration de 15.15.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Un snapshot est prêt et `lieux.sh` donne son identifiant thin
- [ ] Le fichier mémoire a une taille réelle lue par `du`
- [ ] Le volume du clone a des blocs mappés (une partie est partagée avec l’origine)
- [ ] Une part de mémoire touchée par le clone est lue
- [ ] La décision est écrite avec une raison, à côté de la prédiction

<details><summary>Trois indices</summary>

1. Lis `man 5 proc`, rubrique `/proc/<pid>/smaps` : les champs `Size`, `Rss`, `Anonymous` et `Private_Dirty` d’une plage.
2. Un mappage privé d’un fichier lit dans le cache de pages et copie à l’écriture : deux sortes de pages, deux compteurs.
3. Si tu avais 20 clones du même snapshot, laquelle des deux parts serait multipliée par 20 sur l’hôte, et laquelle serait comptée une seule fois ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que mesure `Rss` pour un fichier mémoire mappé en privé, et pourquoi ce chiffre peut dépasser ce que l’invité a vraiment touché ?

- `Rss` compte les pages présentes dans la table des pages du processus, qu’elles aient été lues ou écrites.
- Une faute de page sur un fichier mappe aussi quelques pages voisines (lecture anticipée), donc `Rss` surestime la part touchée.
- `Anonymous` compte les copies privées créées par les écritures de l’invité : c’est la part qu’aucun partage de fichier ne peut éviter.

</details>

## 20.2 Servir des pages à la main avec userfaultfd

*2 h ; en option ; à coder seul ; après 20.1*

Un petit programme hors de fire2, dans `/var/tmp/uffd-essai` sur la machine KVM, fournit lui-même le contenu des pages d’une plage de mémoire à mesure qu’on les touche, compte les fautes qu’il sert, et montre ce qui arrive au lecteur quand le handler s’arrête (option : utile si 20.1 montre que la copie du fichier mémoire coûte cher devant la part touchée).

La recherche décrit userfaultfd (uffd, un mécanisme du noyau qui prévient un processus quand une page vide est touchée) comme le moyen de charger une mémoire de snapshot page par page, mais fire2 n’en a aucun code. Le handler d’exemple de Firecracker fait environ 600 lignes de Rust (`on_demand_handler.rs` et `uffd_utils.rs`) ; le lire sans avoir écrit le plus petit cas laisse le comportement de la panne (une VM figée) au rang d’affirmation.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Le handler s’arrête après 100 fautes : le thread qui lit la 101e page rend-il une erreur, des zéros, ou attend-il sans fin ?

### Le travail

1. Écris `/var/tmp/uffd-essai/prediction.md` avant tout lancement : combien de fautes le noyau envoie-t-il si tu lis une page sur huit d’une plage de 64 Mio, que devient le thread qui lit pendant qu’aucune réponse n’est donnée, et quelle durée par faute attends-tu face à un `mmap` privé de fichier.
2. Choisis Go (recommandé : tu y es déjà) et fais tourner le handler dans un processus fils de `essai` (`essai --handler`), comme dans l’exemple de Firecracker.
   - Appel système : `golang.org/x/sys/unix` ne contient que `SYS_USERFAULTFD`. Tu écris toi-même les numéros d’ioctl et les structures à partir de `linux/userfaultfd.h`.
   - Rust : prends-le si tu veux lire l’exemple de Firecracker en parallèle ; la caisse `userfaultfd` contient ces définitions (non vérifié ici : sa version actuelle).
   - Processus fils : un thread Go bloqué par une faute et un arrêt du ramasse-miettes peuvent se figer l’un l’autre (non vérifié ici).
   - Thread à la place : si tu le préfères, désactive le ramasse-miettes (`debug.SetGCPercent(-1)`) et n’alloue rien dans le handler.
3. Programme `essai` : il prend une plage de 64 Mio et lit une page sur huit. Il imprime `pages_touchees=`, `fautes_servies=`, `contenu_correct=oui|non` (le contenu relu vient de ton handler, pas du noyau) et `us_par_faute=` (microsecondes en moyenne). Le programme tient en un seul fichier.
4. Option `--handler-mort` : le handler s’arrête après 100 fautes, mais le processus principal garde le descripteur uffd ouvert, comme Firecracker. Le programme continue de lire et imprime `handler_arrete_apres=100` : la preuve regarde ensuite le processus de l’extérieur.
5. Compile `essai` sur ton poste pour Linux 64 bits (`GOOS=linux GOARCH=amd64 go build`), copie le binaire sur la machine KVM, puis lance la preuve.
   - Copie : `ssh "$FIRE2_HOTE" mkdir -p /var/tmp/uffd-essai`, puis `scp essai "$FIRE2_HOTE":/var/tmp/uffd-essai/`. Avec `FIRE2_HOTE=local`, compile sur place.
   - Droits : si `vm.unprivileged_userfaultfd` vaut 0, le noyau refuse l’uffd à un processus sans droits et la preuve tourne en root. Lis `userfaultfd(2)` pour l’alternative.
   - État du lecteur bloqué : `ps` montre `S` ou `D`, la preuve accepte les deux.

### Où regarder

- [`firecracker docs/snapshotting/handling-page-faults-on-snapshot-resume.md:18`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/handling-page-faults-on-snapshot-resume.md#L18) : la section userfaultfd : création, enregistrement, protocole avec Firecracker
- [`firecracker docs/snapshotting/handling-page-faults-on-snapshot-resume.md:153`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/handling-page-faults-on-snapshot-resume.md#L153) : les pièges : handler mort, événements de retrait
- [`firecracker src/firecracker/examples/uffd/on_demand_handler.rs:15`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/examples/uffd/on_demand_handler.rs#L15) : le handler d’exemple : une page par faute
- [`firecracker src/firecracker/examples/uffd/uffd_utils.rs:161`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/examples/uffd/uffd_utils.rs#L161) : `serve_pf` : à lire après ton propre essai
- [`man 2 userfaultfd`](https://man7.org/linux/man-pages/man2/userfaultfd.2.html) : l’appel système et les ioctl `UFFDIO_*`

Notions : userfaultfd (uffd), Faute de page (page fault), mmap privé d’un fichier.

### La preuve

```bash
f2h "$(cat <<'EOF'
cd /var/tmp/uffd-essai 2>/dev/null || cd /
echo "== lecture servie par le handler"
a=$(timeout -k 5 60 ./essai 2>&1)
printf '%s\n' "$a" | grep -E '^(pages_touchees|fautes_servies|contenu_correct|us_par_faute)='
t=$(printf '%s\n' "$a" | sed -n 's/^pages_touchees=//p' | head -n 1)
f=$(printf '%s\n' "$a" | sed -n 's/^fautes_servies=//p' | head -n 1)
echo "une_faute_par_page=$([ -n "$t" ] && [ "$t" = "$f" ] && echo oui || echo non)"
echo "== handler arrete en cours de route"
./essai --handler-mort >/var/tmp/uffd-essai/mort.log 2>&1 &
p=$!
sleep 5
st=$(ps -o stat= -p $p | cut -c1)
vivant=$(kill -0 $p 2>/dev/null && echo oui || echo non)
kill -9 $p 2>/dev/null
wait $p 2>/dev/null
echo "handler_arrete=$([ "$(grep -c '^handler_arrete_apres=100$' /var/tmp/uffd-essai/mort.log)" = 1 ] && echo oui || echo non)"
echo "bloque_vu_de_l_exterieur=$([ "$vivant" = oui ] && { [ "$st" = S ] || [ "$st" = D ]; } && echo oui || echo non)"
EOF
)"
```

Chaque page touchée a coûté exactement une faute servie, le contenu lu est celui que le handler a fourni, et avec le handler arrêté le processus est encore là cinq secondes plus tard, endormi, sans erreur : c’est `ps` qui le dit, pas le programme.

Le binaire `essai` est copié dans `/var/tmp/uffd-essai` sur la machine KVM. `FIRE2_HOTE` est réglé et `f2.sh` chargé.

- [ ] Le contenu lu est celui que le handler a fourni
- [ ] Chaque page touchée a donné une seule faute servie
- [ ] Le coût moyen d’une faute est mesuré
- [ ] Le handler s’est arrêté après 100 fautes
- [ ] Sans handler, le lecteur reste endormi, vivant, sans erreur

<details><summary>Trois indices</summary>

1. Lis la section « Userfaultfd » de `handling-page-faults-on-snapshot-resume.md` et la page `userfaultfd(2)` : de quoi a-t-on besoin avant d’enregistrer une plage, et quels événements le noyau envoie-t-il ?
2. Une faute est un message lu sur un descripteur. Que doit faire le handler pour que le thread bloqué reprenne ?
3. Quel appel du noyau te dit quelle adresse a fauté, et quelle opération réveille le thread bloqué ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un handler mort fige-t-il la VM au lieu de la faire échouer, et que doit faire un orchestrateur qui en utilise un ?

- Le noyau a prévenu le handler et attend sa réponse : tant qu’elle ne vient pas, le thread qui a touché la page ne peut pas avancer, et aucune erreur n’est produite.
- Firecracker ne surveille pas le handler : il ne sait pas qu’il est mort.
- L’orchestrateur doit surveiller le handler de chaque VM et tuer la VM si le handler tombe, sinon la sandbox reste figée jusqu’à son TTL.

</details>

## 20.3 Un checkpoint différentiel, creux sur disque

*1 h 15 ; en option ; à coder seul ; après 20.1*

Un checkpoint peut déclarer un snapshot parent (`base`) : il écrit alors un fichier mémoire creux qui ne contient que les pages modifiées depuis ce parent, et la suite de `lieux.sh` le mesure. Un `base` périmé est refusé (409) avec un message qui le dit (option : utile si 20.1 montre que la taille d’un checkpoint gêne).

Un snapshot complet écrit toute la mémoire de l’invité : 256 Mio à chaque checkpoint, alors qu’une sandbox qui a écrit 20 Mio entre deux checkpoints n’a changé que ces pages. La doc de Firecracker classe ce mode en developer preview (`snapshot-support.md:123`), ce qui justifie de mesurer avant d’en dépendre.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Après 20 Mo écrits dans l’invité, la taille réelle du différentiel est-elle proche de 20 Mo, nettement plus, ou nettement moins ? Et que montre `ls -l` ?

### Le travail

1. Écris `docs/decisions/snapshots-diff.md` avant de coder, avec `Prédiction : N Mio` : la taille réelle (celle de `du`) d’un différentiel après 20 Mo écrits dans l’invité, et ce que `ls -l` dira du même fichier.
2. Lis la section « Creating diff snapshots » de `snapshot-support.md`, décide pour quelles VM tu demandes le suivi des pages sales, et écris ta décision dans `docs/decisions/snapshots-diff.md`.
   - À chercher : ce que le suivi des pages sales demande, et si Firecracker le garde dans un snapshot.
   - Recommandé : le demander à toutes les VM du worker d’essai, puis mesurer le surcoût de création avec `make bench BENCH_N=15 API_HOST=<orchestrateur d'essai> FIRE2_HOTE=<hôte>` (17.1) avant et après.
   - Surcoût : si le p50 de `tti_ms` (17.2) bouge de plus de 10 %, ne le demande qu’aux VM qui vont probablement être checkpointées.
   - Si `diff_sous_128_mio` échoue : regarde ce que Firecracker a mis dans le fichier et ce que la doc dit de la sélection des pages.
3. Donne à l’appel de checkpoint (avec `memory`) un champ de corps `base` (un `snapshot_id` en état `ready`) : sans lui, rien ne change. Refuse (409) un `base` qui n’est pas le dernier snapshot pris sur cette sandbox, car les pages sales se comptent depuis le snapshot précédent. Le message du refus contient le mot `base` : ce 409 ne se confond jamais avec le 503 « occupé » de 15.13.
4. Le checkpoint avec `base` garde le fichier mémoire tel que Firecracker l’écrit : creux, `memoire=` de `lieux.sh` le désigne. La fusion avec le parent vient en 20.4 : en attendant, refuse (400) une création `from` d’un snapshot qui a un `base`, avec un message qui le dit. Lance la preuve.

### Où regarder

- [`firecracker docs/snapshotting/snapshot-support.md:323`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L323) : créer un différentiel : ce qu’il contient, ce qu’il demande avant le boot
- [`firecracker docs/snapshotting/snapshot-support.md:123`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L123) : le statut developer preview
- [`firecracker docs/snapshotting/snapshot-support.md:542`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L542) : le suivi des pages sales à redemander au chargement
- [`firecracker docs/snapshotting/snapshot-editor.md:1`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-editor.md#L1) : l’outil officiel qui sait fusionner des fichiers mémoire
- [`internal/packages/orchestrator/http.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62) : `createSandboxRequest` : le corps de création, où vit `from`

Notions : Snapshot différentiel, Pages sales (dirty pages), Fichier creux (sparse).

### La preuve

```bash
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
echo "== snapshot complet puis differentiel"
ID=$(f2 new)
f2 run "$ID" 'echo base > /tmp/base; sync' >/dev/null
S1=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$S1"
f2 run "$ID" 'head -c 20000000 /dev/urandom > /dev/shm/motif' >/dev/null
S2=$(f2 api POST "/api/sandboxes/$ID/checkpoints" "{\"memory\":true,\"base\":\"$S1\"}" | sed -n 1p | jq -r '.snapshot_id // empty')
echo "snapshots_prets=$([ -n "$S1" ] && [ -n "$S2" ] && [ "$S1" != "$S2" ] && rdy "$S2" && echo oui || echo non)"
echo "== tailles sur disque"
M1=$(lieu "$S1" memoire)
M2=$(lieu "$S2" memoire)
c=$(f2h "du -m '$M1' | cut -f1")
d=$(f2h "du -m '$M2' | cut -f1")
echo "complet_reel_mio=$c"
echo "diff_reel_mio=$d"
echo "diff_sous_128_mio=$([ -n "$d" ] && [ "$d" -lt 128 ] && echo oui || echo non)"
echo "== un parent perime est refuse"
rep=$(f2 api POST "/api/sandboxes/$ID/checkpoints" "{\"memory\":true,\"base\":\"$S1\"}")
echo "base_perime=$(printf '%s\n' "$rep" | tail -n 1 | sed 's/^http=//')"
echo "refus_nomme_base=$(printf '%s\n' "$rep" | sed '$d' | grep -qi 'base' && echo oui || echo non)"
f2 clean >/dev/null
sup "$S2"; sup "$S1"
```

Les deux snapshots sont prêts, la taille réelle du différentiel est inférieure à la moitié de la RAM de l’invité, et un second checkpoint sur le parent périmé est refusé en 409 avec un message qui cite `base`.

Les VM du worker d’essai sont lancées comme ta page de décision le prévoit ; `lieux.sh` de 20.1 existe. `make bench` vient de 17.1.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Deux snapshots distincts sont prêts
- [ ] La taille réelle du différentiel est lue
- [ ] Le différentiel pèse moins de la moitié de la RAM
- [ ] Un `base` périmé est refusé en 409
- [ ] Le refus dit que c’est le `base` qui est en cause

<details><summary>Trois indices</summary>

1. Lis « Creating diff snapshots » dans `snapshot-support.md` : que contient un différentiel, et que demande-t-il ?
2. Notion : fichier creux. `ls -l` et `du` mesurent deux choses différentes.
3. Si ta sandbox écrit 20 Mo puis les efface avant le second checkpoint, ces pages sont-elles dans le différentiel ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un différentiel ne se reprend-il pas seul, et pourquoi `ls -l` et `du` donnent-ils deux tailles pour le même fichier ?

- Un différentiel ne contient que les pages écrites depuis le parent : les autres sont des trous, et un trou veut dire « comme dans le parent », pas « zéro ».
- `ls -l` donne la taille apparente (256 Mio) et `du` la place prise sur le disque : un fichier creux a deux tailles.
- Un `base` périmé est refusé parce que les pages sales se comptent depuis le dernier snapshot, pas depuis un plus ancien.

</details>

## 20.4 Reprendre un snapshot fils depuis son parent

*1 h 30 ; en option ; à coder seul ; après 20.3*

Une sandbox créée depuis un snapshot fils démarre avec la mémoire exacte d’avant : le worker construit un fichier mémoire complet (`fusion=` dans `lieux.sh`) à partir du fils et de son parent, et le fichier du parent reste identique octet pour octet. Cette tâche en option devient utile dès que tu gardes des checkpoints différentiels (20.3).

La doc de Firecracker dit qu’un différentiel ne se reprend pas seul et qu’il se fusionne avec son parent dans l’ordre de création (`snapshot-support.md:236`). Une fusion qui prend des zéros écrits pour un trou, ou l’inverse, garde la bonne taille et un contenu plausible, sans aucune erreur (non vérifié dans la doc : c’est ce que le test cherche). Seul un test de contenu le voit, et il doit exister avant que quelqu’un dépende des différentiels.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un clone repris depuis un fils relit un fichier de 20 Mo écrit après le parent, et un autre fichier de 20 Mo que l’invité a remis à zéro après le parent : que relit-il pour chacun, et que contient `fusion=` par rapport à `memoire=` ?

### Le travail

1. Écris `TestFusionDistingueTrouEtZeros` d’abord : un parent aux pages remplies d’une valeur connue, un fils où une page est modifiée, une page remise à zéro (des zéros écrits) et une page jamais touchée (un trou). Le test relit chacune des trois pages dans le résultat et exige la même empreinte que l’origine. Rouge d’abord.
2. Écris la fusion dans le worker : elle produit un fichier mémoire complet, écrit une fois, en lecture seule (mode 0444, propriétaire root), gardé avec le snapshot.
   - Parent : il n’est jamais modifié, alors que la doc fusionne sur place.
   - Recommandé : écris la fusion toi-même en Go, c’est ce que le test vérifie.
   - Contre-épreuve : `snapshot-editor` fait la même chose, sur le même couple. Il est dans l’archive de release de Firecracker, mais `ansible/roles/fire2_worker/tasks/firecracker.yml:9` n’installe que `firecracker` et `jailer` : prends-le dans l’archive extraite, sous `/tmp/release-v…`.
   - `lieux.sh` : fais-lui imprimer une ligne `fusion=<chemin>`. Pour un snapshot complet elle vaut `memoire=`, pour un fils elle désigne ce fichier.
3. Retire le refus de 20.3 : `from` d’un fils fusionne (si `fusion=` n’existe pas encore) puis restaure. L’appelant ne sait pas que le snapshot a un parent.
4. Lance la preuve : un parent, un fils après 20 Mo écrits et 20 Mo remis à zéro, un clone du fils, et une comparaison du parent avant et après.

### Où regarder

- [`firecracker docs/snapshotting/snapshot-support.md:236`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L236) : ce qu’est un différentiel et dans quel ordre on le fusionne
- [`firecracker docs/snapshotting/snapshot-support.md:123`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L123) : le statut developer preview
- [`firecracker docs/snapshotting/snapshot-support.md:542`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L542) : le suivi des pages sales à redemander au chargement
- [`firecracker docs/snapshotting/snapshot-editor.md:1`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-editor.md#L1) : l’outil officiel qui sait fusionner des fichiers mémoire
- [`internal/packages/orchestrator/http.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62) : `createSandboxRequest` : le corps de création, où vit `from`

Notions : Snapshot différentiel, Fichier creux (sparse).

### La preuve

```bash
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
echo "== test de la fusion"
go test -count=1 -v -run TestFusionDistingueTrouEtZeros ./internal/... 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): TestFusion|FAIL|panic:)'
echo "== parent, puis fils apres 20 Mo ecrits et 20 Mo remis a zero"
ID=$(f2 new)
f2 run "$ID" 'head -c 20000000 /dev/zero | tr "\0" x > /dev/shm/avant; sync' >/dev/null
S1=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$S1"
M1=$(lieu "$S1" memoire)
A=$(f2h "sha256sum '$M1'" | cut -c1-64)
f2 run "$ID" 'head -c 20000000 /dev/zero > /dev/shm/avant; head -c 20000000 /dev/urandom > /dev/shm/motif' >/dev/null
H=$(f2 run "$ID" 'sha256sum /dev/shm/motif /dev/shm/avant | cut -c1-64' | sed -n 1,2p | tr '\n' ' ')
S2=$(f2 api POST "/api/sandboxes/$ID/checkpoints" "{\"memory\":true,\"base\":\"$S1\"}" | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$S2"
echo "== reprise du fils"
C=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$S2\"}")
H2=$(f2 run "$C" 'sha256sum /dev/shm/motif /dev/shm/avant | cut -c1-64' | sed -n 1,2p | tr '\n' ' ')
echo "motif_et_zeros_identiques=$([ -n "$H" ] && [ "$H" = "$H2" ] && echo oui || echo non)"
F=$(lieu "$S2" fusion)
echo "fusion_complete=$([ -n "$F" ] && [ "$F" != "$(lieu "$S2" memoire)" ] && [ "$(f2h "stat -c %s '$F'")" = 268435456 ] && echo oui || echo non)"
B=$(f2h "sha256sum '$M1'" | cut -c1-64)
echo "parent_intact=$([ -n "$A" ] && [ "$A" = "$B" ] && echo oui || echo non)"
f2 clean >/dev/null
sup "$S2"; sup "$S1"
```

Le test de fusion passe, le clone du fils relit la même empreinte pour le fichier écrit et pour celui remis à zéro, `fusion=` désigne un fichier complet distinct du différentiel, et le fichier du parent a la même empreinte avant et après.

Le checkpoint avec `base` de 20.3 marche ; `lieux.sh` rend `fusion=` pour un fils et un complet. Le invité a 256 Mio.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test de fusion passe (et n’est pas sauté)
- [ ] Le clone relit le fichier écrit et celui remis à zéro
- [ ] Un fichier mémoire complet est construit à part
- [ ] Le fichier du parent n’a pas bougé

<details><summary>Trois indices</summary>

1. Lis le paragraphe sur les différentiels (`snapshot-support.md:236`) et `snapshot-editor.md` : que dit la doc d’un différentiel qui n’est pas celui d’une VM démarrée ?
2. Notion : fichier creux. Lis ce que `snapshot-support.md` en dit (autour de la ligne 240) et `man 2 lseek`.
3. Si ta sandbox écrit 20 Mo puis les efface avant le second checkpoint, ces pages sont-elles dans le différentiel, et que ferait le parent à cet endroit ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un fichier creux ne se copie-t-il pas avec un `cp` ordinaire quand on fusionne un différentiel avec son parent ?

- Un trou veut dire « comme dans le parent », des zéros écrits veulent dire « zéro » : les deux se lisent pareil, mais ne se fusionnent pas pareil.
- Une page remise à zéro depuis le parent est écrite comme zéros dans le différentiel ; une copie qui la prend pour un trou laisse l’ancienne valeur du parent.
- Aucune erreur n’est produite parce que le fichier a la bonne taille et un contenu plausible : seul un test de contenu, comme ton motif de 20 Mo, le voit.

</details>

## 20.5 Un seul fichier mémoire pour plusieurs clones

*1 h 30 ; en option ; à coder seul ; après 20.4*

Quatre clones d’un même snapshot lisent le même inode, en lecture seule, chacun avec sa copie privée des pages qu’il écrit. Aucun clone ne peut écrire dans ce fichier, même en prenant lui-même un snapshot (option : utile dès que plusieurs clones d’un même snapshot tournent ensemble).

L’étape 14 te fait choisir le lien et les droits du fichier partagé (14.2, `docs/clones.md`). Cette tâche prouve ce qui reste : un seul inode pour quatre clones, un refus de permission quand un clone essaie d’écrire, et un checkpoint de clone qui n’écrase rien (`test_snapshot_overwrite_self` de Firecracker). Sans la preuve, quatre clones peuvent copier quatre fois 256 Mio sans que personne le voie.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Quatre clones tournent depuis le même snapshot : combien d’inodes distincts les Firecracker ont-ils mappés pour leur mémoire, et combien de Mio privés (copiés à l’écriture) au total ?

### Le travail

1. Écris `docs/decisions/memoire-partagee.md` avec `Prédiction : N fichiers, M Mio privés` pour quatre clones qui lancent une commande : combien de fichiers mémoire distincts sur l’hôte, combien de mémoire anonyme au total, et dans le cgroup de quel clone le cache de pages du fichier est compté.
2. Vérifie ce que voit un clone : le fichier est celui de `fusion=` (le complet, pas le différentiel), lisible par l’uid de chaque clone et en écriture par aucun.
   - Ton choix de 14.2 : le mode, le propriétaire et le lien (dur, copie, reflink) viennent de ta page `Fichier mémoire partagé` de `docs/clones.md`. La preuve contrôle le résultat.
   - Même système de fichiers : jails et snapshots doivent y être tous les deux. Sinon le repli par copie donne un inode par clone, et la preuve le refuse.
   - Copie choisie en 14.2 : cette tâche passe au lien dur.
3. Rends le fichier immuable dès que sa création est finie : propriétaire root, aucun droit d’écriture pour le groupe ni pour les autres. Un clone qui tente d’écrire dedans reçoit EACCES, pas une corruption. Corrige ce que la preuve montre si ce n’est pas le cas.
4. Fais en sorte qu’un clone qui prend un checkpoint ne change rien au fichier que d’autres clones mappent.
   - À regarder : où `KeepSnapshot` (15.11) écrit le fichier mémoire d’un snapshot gardé (le dossier de 14.2), et ce qui arriverait si ce chemin était celui du fichier partagé.
   - Symptôme à éviter : les autres clones lisent une mémoire changée ou un fichier tronqué.
   - `test_snapshot_overwrite_self` : relis-le pour voir pourquoi même un fichier de la bonne taille n’est pas sûr.
5. Lance la preuve : un snapshot, quatre clones, les inodes, les uid et une tentative d’écriture vus depuis l’hôte, puis un checkpoint pris par un clone et l’empreinte du fichier partagé avant et après.

### Où regarder

- [`firecracker docs/snapshotting/snapshot-support.md:780`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L780) : où reprendre un snapshot : ce qui doit être pareil
- [`firecracker tests/integration_tests/functional/test_snapshot_basic.py:580`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/tests/integration_tests/functional/test_snapshot_basic.py#L580) : `test_snapshot_overwrite_self` : écraser son propre fichier
- [`internal/packages/sandboxmgr/jailer.go:56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L56) : les limites du jail : `defaultFSizeMiB` vaut 64
- [`docs/ARCHITECTURE.md:40`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L40) : les limites cgroup d’une VM : `memory.max` = invité + 64 Mio
- [`ansible/roles/fire2_worker/defaults/main.yml:80`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L80) : le dossier des jails et la règle du même système de fichiers

Notions : mmap privé d’un fichier, Cache de pages (page cache), Inode.

### La preuve

```bash
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
echo "== un snapshot, quatre clones"
ID=$(f2 new)
f2 run "$ID" 'head -c 30000000 /dev/zero | tr "\0" x > /dev/shm/plein' >/dev/null
SNAP=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$SNAP"
f2 rm "$ID" >/dev/null
M=$(lieu "$SNAP" fusion)
ok=0; CL=""
for i in 1 2 3 4; do c=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$SNAP\"}"); CL="$CL $c"; [ "$(f2 run "$c" 'echo ok' | sed -n 1p)" = ok ] && ok=$((ok+1)); done
echo "clones_repondent=$ok"
echo "== ce que voit l'hote"
f2h "M=$M
$(cat <<'EOF'
n=0; ino=""; uid=""; anon=0
for p in $(pgrep -x firecracker | sort -n | tail -n 4); do
  i=$(awk '/^[0-9a-f]+-[0-9a-f]+ /{ino=$5} /^Size:/{if($2>=200000 && ino!=0){print ino; exit}}' /proc/$p/smaps)
  [ -n "$i" ] && n=$((n+1)) && ino="$ino $i"
  uid="$uid $(ps -o uid= -p $p | tr -d ' ')"
  a=$(awk '/^Size:/{s=$2} /^Anonymous:/{if(s>=200000)print $2}' /proc/$p/smaps | head -n 1)
  anon=$((anon + ${a:-0}))
done
ref=$(stat -c %i "$M")
echo "partage_un_inode=$([ "$n" = 4 ] && [ "$(printf '%s\n' $ino | sort -u)" = "$ref" ] && echo oui || echo non)"
echo "uid_distincts=$(printf '%s\n' $uid | sort -u | grep -c .)"
echo "anonyme_total_mio=$((anon / 1024))"
u=$(ps -o uid= -p $(pgrep -n -x firecracker) | tr -d ' ')
echo "droits=$(stat -c '%a %U' "$M")"
echo "ecriture_clone=$(setpriv --reuid=$u --regid=$u --clear-groups sh -c ": >> '$M'" 2>/dev/null && echo possible || echo refusee)"
EOF
)"
echo "== un clone prend un checkpoint"
A=$(f2h "sha256sum '$M'" | cut -c1-64)
S3=$(f2 api POST "/api/sandboxes/$(echo $CL | cut -d' ' -f1)/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
M3=$(lieu "$S3" memoire)
B=$(f2h "sha256sum '$M'" | cut -c1-64)
d=$(f2h "stat -c '%a %U' '$M'")
echo "checkpoint_clone_pris=$([ -n "$S3" ] && rdy "$S3" && [ -n "$M3" ] && [ "$M3" != "$M" ] && f2h "[ -s '$M3' ]" && echo oui || echo non)"
echo "fichier_immuable=$([ "${d#* }" = root ] && [ $(( 0${d%% *} & 022 )) = 0 ] && [ -n "$A" ] && [ "$A" = "$B" ] && f2h "[ -s '$M3' ]" && echo oui || echo non)"
f2 clean >/dev/null
sup "$S3"; sup "$SNAP"
```

Quatre clones répondent, ils mappent un seul inode, celui du snapshot, sous quatre uid différents, avec une mémoire privée totale bien inférieure à 4 fois 256 Mio. Le fichier appartient à root sans droit d’écriture pour le groupe ni les autres, une écriture sous l’uid d’un clone est refusée, et un checkpoint de clone, écrit ailleurs, laisse l’empreinte intacte.

- Le worker d’essai n’héberge pas d’autres Firecracker que ceux de la preuve : elle lit les quatre plus récents.
- `lieux.sh` rend `fusion=` (20.4) et `setpriv` (util-linux, présent sur la machine où la feuille de route a été écrite ; à vérifier sur la machine KVM) est installé.
- Un refus d’écriture sous l’uid du clone peut aussi venir d’un dossier non traversable, pas du mode 0444 : si `ecriture_clone=refusee` t’étonne, lis `namei -l` sur le chemin.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les quatre clones répondent à un exec
- [ ] Ils mappent tous l’inode du snapshot
- [ ] Chaque clone tourne sous son propre uid
- [ ] La mémoire privée totale reste petite
- [ ] Le fichier est en lecture seule, intact, et un checkpoint de clone écrit ailleurs

<details><summary>Trois indices</summary>

1. Lis `snapshot-support.md` à partir de « Where can I resume my snapshots? », puis `test_snapshot_overwrite_self` : qu’arrive-t-il à un fichier dont la taille est déjà bonne ?
2. Notion : lien dur (même inode, deux noms). Un lien dur partage le contenu ET les droits ; qui peut lire, et qui peut écrire, un fichier root en 0444 ?
3. Si un clone arrive à écrire dans le fichier alors que d’autres le mappent en privé, la doc de Firecracker dit-elle ce que les autres voient ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Dans quel cgroup le cache de pages du fichier partagé est-il compté, et pourquoi `memory.max` d’un clone peut-il être touché alors que ses pages privées sont petites ?

- Le cache de pages d’un fichier est imputé au cgroup du premier processus qui charge les pages, pas à tous ceux qui les lisent.
- `memory.max` d’un clone vaut sa RAM plus 64 Mio. Le cache de pages chargé par le premier clone compte dans son cgroup, même si ses pages privées sont petites.
- Les pages privées (écrites par l’invité) sont anonymes et comptent entièrement dans le cgroup du clone qui les a écrites.

</details>

## 20.6 Envoyer la mémoire et l’état vers un stockage

*1 h 45 ; à coder seul ; après 20.1*

Après un checkpoint ou une pause, le worker envoie la mémoire et l’état vers un stockage (une version dossier d’abord) ; l’API dit `partiel` quand ces deux objets sont arrivés, et l’empreinte sha256 de chacun, relue depuis le stockage, est celle du fichier local.

Un snapshot de fire2 vit sur le disque du worker qui l’a produit : si la machine meurt ou se vide, la sandbox en pause meurt avec elle. Le worker n’a aucun client de stockage et `docker-compose.yml` ne lance que Postgres.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Le worker envoie deux objets. Si l’envoi est coupé à la moitié du fichier mémoire, un autre worker voit-il un snapshot, aucun, ou un snapshot incomplet ?

### Le travail

1. Choisis le stockage, puis crée `internal/packages/snapshotstore/` avec une interface `Store` (écrire, lire, lister, supprimer des objets par nom) et sa version dossier.
   - Recommandé : un bucket compatible S3 (le protocole d’Amazon, parlé par MinIO, R2 de Cloudflare ou Backblaze), qui arrive en 20.8. Cette tâche écrit d’abord la version dossier, qui sert aux tests.
   - SFTP (transfert de fichiers par SSH) ou rsync : un dossier partagé est plus simple, mais la machine 1 doit être vivante pour que la machine 2 reprenne. Prends-le seulement si survivre à la perte d’une machine n’est pas ton but.
   - Sans compression : la mémoire et l’état sont envoyés tels quels (seul le disque est compressé, en 20.7). Le chiffrement de 20.12 se teste sur des octets connus et le fichier se relit par blocs.
   - Variable : `FIRE2_SNAPSHOT_STORE=dir:<chemin>` dans `worker.env.j2`, rendue seulement si la variable Ansible `fire2_snapshot_store` est définie. Mets `-e fire2_snapshot_store=dir:<chemin>` dans `~/fire2-essai.sh` : une ligne ajoutée à la main dans `worker.env` disparaît au déploiement suivant.
   - L’installateur n’a pas cette clé (11.11) : ajoute-la à la liste des clés facultatives que `TestWorkerEnvKeysMatchAnsible` (11.6) ignore côté Ansible.
2. Écris `TestEnvoiInterrompuNeRendPasLeSnapshotVisible` avant le code d’envoi : un `Store` factice qui échoue au milieu du fichier mémoire, et ce qu’un autre worker voit à cet instant. Le test dit à quel moment exact un snapshot devient visible.
3. Envoie la mémoire et l’état après un checkpoint ET après une pause ; la sandbox est `paused` sans attendre la fin de l’envoi.
   - Empreintes : calcule le sha256 de chaque objet pendant l’envoi et garde-le dans la ligne `snapshots` (colonnes `sha256_memory` et `sha256_state`, nullables). Migration : `storage_state` en `TEXT NOT NULL DEFAULT 'local'` et ces deux colonnes, puis `make sandbox-migrate`.
   - Champ `stockage` : `GET /api/snapshots/{id}` le rend (colonne `storage_state`). Il vaut `local`, puis `partiel` quand les deux objets sont arrivés ; `partage` viendra en 20.7, avec le disque.
   - Test : écris `TestEnvoiRejoueApresPause` : un job d’envoi rejoué après la pause ne laisse ni doublon ni second calcul.
4. Vérifie que la réponse de l’appel de pause (15.10) rend `snapshot_id`, alors que 15.10 ne promet qu’un 202 : ajoute-le si besoin, la preuve s’en sert pour relire la ligne de la pause.
5. Écris `docs/decisions/snapshots-copie-locale.md` : le worker garde sa copie locale tant que le snapshot n’est pas `partage`.
   - Question 1 : que se passe-t-il si l’envoi a échoué mais que la copie locale a disparu ?
   - Question 2 : que lit l’envoi si la sandbox est reprise pendant qu’il court ? La reprise de 13.9 retire les fichiers de la pause, et la sandbox écrit dans le volume que 20.7 envoie.
   - Choix à écrire dans la page : refuser la reprise, la retarder tant que l’envoi court, ou figer ce que l’envoi lit.
6. Écris `test/snapshots/stockage.sh` avec trois verbes, qui lisent le dossier du stockage et jamais la copie locale, puis lance la preuve.
   - `lister [SNAP]` : imprime une ligne `objet=<nom> <octets>` par objet.
   - `sha SNAP memoire|etat` : imprime le sha256 de l’objet restitué.
   - `brut SNAP memoire|etat` : imprime les octets tels que stockés.
   - Objets : ils restent dans le stockage jusqu’à 20.11.
   - Sous-processus : la preuve lance `bash test/snapshots/stockage.sh`, qui ne connaît pas `f2h`. Commence le script par `. ../fire2-roadmap/outils/f2.sh` (il lit `FIRE2_HOTE` de ton terminal ; la machine est déjà déclarée) et lis le dossier du stockage par `f2h`.

### Où regarder

- [`firecracker docs/snapshotting/snapshot-support.md:404`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L404) : synchroniser les fichiers d’un snapshot avant de les copier
- [`firecracker docs/snapshotting/snapshot-support.md:615`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L615) : la place sur le disque que prennent les snapshots
- [`internal/packages/orchestrator/cleanup_sandbox_worker.go:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L1) : un job River de nettoyage à imiter
- [`docs/ARCHITECTURE.md:47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47) : la limite de taille de fichier et ce qu’elle impose aux snapshots

Notions : Stockage objet (compatible S3), Somme sha256.

### La preuve

```bash
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
att() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.stockage // empty')" = "${2:-partage}" ] && return 0; sleep 2; done; return 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
echo "== tests de l'envoi"
go test -count=1 -v -run 'TestEnvoiInterrompuNeRendPasLeSnapshotVisible|TestEnvoiRejoueApresPause' ./internal/... 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): TestEnvoi|FAIL|panic:)'
echo "== envoi d'un checkpoint"
ID=$(f2 new)
f2 run "$ID" 'echo avant > /tmp/etat; sync' >/dev/null
SNAP=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$SNAP"
att "$SNAP" partiel
echo "stockage=$(f2 api GET "/api/snapshots/$SNAP" | sed -n 1p | jq -r '.stockage // "absent"')"
echo "== objets dans le stockage"
bash test/snapshots/stockage.sh lister "$SNAP"
echo "== empreintes relues dans le stockage, fichier local ecarte"
for k in memoire etat; do
  p=$(lieu "$SNAP" $k)
  a=$(f2h "sha256sum '$p'" | cut -c1-64)
  f2h "mv '$p' '$p.ecarte'"
  b=$(bash test/snapshots/stockage.sh sha "$SNAP" "$k" | cut -c1-64)
  e=$(f2h "[ ! -e '$p' ] && echo oui || echo non")
  f2h "mv '$p.ecarte' '$p'"
  echo "sha_$k=$([ -n "$a" ] && [ "$a" = "$b" ] && [ "$e" = oui ] && echo oui || echo non)"
done
echo "== une pause envoie aussi"
SP=$(f2 api POST "/api/sandboxes/$ID/pause" | sed -n 1p | jq -r '.snapshot_id // empty')
att "$SP" partiel
echo "stockage_pause=$(f2 api GET "/api/snapshots/$SP" | sed -n 1p | jq -r '.stockage // "absent"') copie_locale_pause=$(f2h "[ -e '$(lieu "$SP" memoire)' ] && echo oui || echo non")"
f2 clean >/dev/null
sup "$SP"; sup "$SNAP"
```

Les deux tests passent, l’API dit `stockage=partiel` pour un checkpoint et pour une pause, deux objets sont listés, et les empreintes relues dans le stockage, fichier local écarté, valent celles des fichiers locaux. Après la pause, la copie locale est encore là.

Une machine KVM de test avec le worker de l’étape 15, `FIRE2_SNAPSHOT_STORE=dir:<dossier>` posé par `~/fire2-essai.sh` (pas 1), `lieux.sh` de 20.1. Les tests d’envoi n’ont pas besoin de KVM.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les deux tests d’envoi passent (et ne sont pas sautés)
- [ ] L’API dit que mémoire et état sont dans le stockage
- [ ] Au moins deux objets sont dans le stockage
- [ ] Les deux empreintes relues sont celles des fichiers locaux
- [ ] Une pause envoie aussi, et le worker garde sa copie locale

<details><summary>Trois indices</summary>

1. Relis `snapshot-support.md` sur la synchronisation des fichiers avant copie : qu’est-ce qui garantit que les octets sur le disque sont ceux du snapshot ?
2. Notion : stockage objet. Un objet s’écrit en entier ou pas du tout, mais l’envoi de plusieurs objets n’est pas atomique.
3. Si deux workers envoient le même snapshot en même temps (réessai d’un job), que se passe-t-il, et qu’est-ce qui rend l’envoi sûr à relancer ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

À quel moment exact un autre worker peut-il croire qu’un snapshot est complet, et que doit-il vérifier avant de s’en servir ?

- Quand tous les objets sont écrits ET que leurs empreintes sont connues : jamais avant la fin du dernier objet, sinon un lecteur voit un fichier mémoire tronqué.
- Le marqueur de fin (ici le champ `stockage` en base) est la dernière chose écrite, pas la première.
- Avant de s’en servir, le lecteur recalcule le sha256 de ce qu’il a téléchargé et le compare à celui de la base.

</details>

## 20.7 Envoyer le volume disque du snapshot

*1 h 45 ; à coder seul ; après 20.6*

Le worker envoie aussi le volume disque du checkpoint (ou de la sandbox en pause), en le lisant sans le laisser activé ; l’API dit `partage` seulement quand mémoire, état et disque sont arrivés, et chaque empreinte relue dans le stockage est celle de la ligne `snapshots`.

Le disque d’un snapshot est un volume dm-thin d’un pool local, qui n’est pas un périphérique actif : le volume capturé « doit rester inactif et servir de modèle » (recherche 31). Sans son disque, le snapshot envoyé ne démarre pas ailleurs.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un volume de 1 Gio dont 200 Mio sont écrits : l’objet `disque` envoyé pèse-t-il plus de 200 Mio, environ 200 Mio, ou moins ? Qu’est-ce qui change selon la compression et la lecture des zéros ?

### Le travail

1. Écris `TestEnvoiDisqueRetireSonActivation` avant le code : une lecture qui échoue au milieu du volume ne laisse aucun périphérique actif. Le checkpoint thin n’a pas de nom sous `/dev/mapper` : active-le en lecture seule sous un nom temporaire `fire2-sb-tmp-<snapshot_id>` (le préfixe `fire2-sb-` pour que `f2 inv` le voie s’il reste) et retire-le dans tous les cas, erreur comprise.
2. Lis le volume comme un flux. Recommandé : tout le volume, compressé (zstd ; non vérifié ici : choisis une bibliothèque Go ou l’outil en ligne de commande), avec le sha256 calculé sur le flux avant compression, pour que `stockage.sh sha` le retrouve en décompressant. Envoie seulement les blocs écrits si 20.1 a montré que le volume mappé est trop gros.
3. Ajoute à `snapshots` la colonne `sha256_disk` (nullable, même migration que 20.6 : refais `make sandbox-migrate`), garde les trois sha256 dans la ligne et rends-les dans `GET /api/snapshots/{id}` sous un champ `sha256` à trois clés (`memoire`, `etat`, `disque`). Le champ `stockage` passe à `partage` seulement quand les trois objets sont arrivés.
4. Étends `stockage.sh` à `disque` pour `lister`, `sha` (le contenu décompressé) et `brut`, envoie aussi le disque des pauses dans le même envoi que celui des checkpoints, puis lance la preuve.
   - Pause : le disque à envoyer est le volume `fire2-sb-<id>` de la sandbox suspendue, que `thin=` de `lieux.sh` désigne (20.1).
   - Lecture stable : la VM n’existe plus, mais ce volume vit tant que la pause vit.
   - Même envoi : le même flux et les mêmes trois empreintes s’appliquent, et la pause passe à `partage` comme un checkpoint.

### Où regarder

- [`internal/packages/thin/pool.go:111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L111) : `CreateVolume` : le nom `fire2-sb-<id>` d’un volume, à lire comme un fichier pour l’envoi
- [`firecracker docs/snapshotting/snapshot-support.md:404`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L404) : synchroniser les fichiers d’un snapshot avant de les copier

Notions : Stockage objet (compatible S3), Somme sha256, Fichier creux (sparse).

### La preuve

```bash
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
att() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.stockage // empty')" = "${2:-partage}" ] && return 0; sleep 2; done; return 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
echo "== test de l'activation temporaire"
go test -count=1 -v -run TestEnvoiDisqueRetireSonActivation ./internal/... 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): TestEnvoiDisque|FAIL|panic:)'
f2 inv avant >/dev/null
echo "== envoi d'un checkpoint avec son disque"
ID=$(f2 new)
f2 run "$ID" 'head -c 30000000 /dev/urandom > /home/user/disque; sync' >/dev/null
SNAP=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$SNAP"
att "$SNAP"
echo "stockage=$(f2 api GET "/api/snapshots/$SNAP" | sed -n 1p | jq -r '.stockage // "absent"')"
echo "== objets dans le stockage"
bash test/snapshots/stockage.sh lister "$SNAP"
echo "== empreintes relues dans le stockage = celles de la ligne"
for k in memoire etat disque; do
  a=$(f2 api GET "/api/snapshots/$SNAP" | sed -n 1p | jq -r ".sha256.$k // empty")
  b=$(bash test/snapshots/stockage.sh sha "$SNAP" "$k" | cut -c1-64)
  echo "sha_$k=$([ -n "$a" ] && [ "$a" = "$b" ] && echo oui || echo non)"
done
f2 clean >/dev/null
sup "$SNAP"
f2 inv apres | grep -E '^(pas rentré|residu=)'
```

Le test d’activation passe, l’API dit `stockage=partage`, trois objets sont listés, les trois empreintes relues valent celles de la base, et `f2 inv` ne voit aucun volume `fire2-sb-` de plus.

Le stockage dossier et l’envoi de 20.6 marchent ; `stockage.sh` de 20.6 existe. L’image de l’étape 4 suffit.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test de l’activation temporaire passe (et n’est pas sauté)
- [ ] L’API dit que le snapshot est partagé
- [ ] Au moins trois objets sont dans le stockage
- [ ] Les trois empreintes relues sont celles de la ligne
- [ ] Aucun périphérique temporaire ne reste

<details><summary>Trois indices</summary>

1. Relis la recherche 31, section sur les volumes thin, et `thin/pool.go` : quelles opérations connaît déjà le package ?
2. Notion : fichier creux. Un volume thin à moitié vide se lit comme des zéros dans ses blocs non écrits.
3. Si le worker meurt pendant la lecture, que voit-on sur la machine au redémarrage, et qui retire le périphérique ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le volume capturé reste-t-il inactif, et que doit faire le code d’envoi s’il échoue au milieu de la lecture ?

- Le volume capturé sert de modèle : l’activer en écriture ou le laisser monté le ferait changer sous les clones qui s’en servent.
- Une activation oubliée garde le volume ouvert et empêche sa suppression plus tard ; le retrait doit passer par tous les chemins, erreur comprise.
- Le sha256 se calcule sur le contenu du volume avant compression : une autre compression ne change alors pas l’empreinte.

</details>

## 20.8 Brancher un stockage S3

*1 h 30 ; à coder seul ; après 20.7*

Le `Store` a une version S3 qui parle à MinIO ; le worker l’utilise quand `FIRE2_SNAPSHOT_STORE` vaut `s3:<bucket>`, il refuse de démarrer si l’adresse du stockage sort du réseau privé (tant que rien n’est chiffré), et l’envoi de 20.7 marche à l’identique contre ce stockage.

Un dossier local ne se partage pas entre deux machines sans dépendre de la première. Un bucket S3 reste lisible quand une machine disparaît ; c’est ce que la reprise ailleurs de 20.10 suppose.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un envoi de 256 Mio vers MinIO sur le même réseau privé : plus lent, du même ordre, ou plus rapide qu’un envoi vers un dossier local, et pourquoi ?

### Le travail

1. Lance MinIO pour l’essai sur une machine que les deux workers atteignent par le réseau privé, avec la commande de `avant`, et donne son adresse au worker.
   - Le `docker-compose.yml` de fire2 ne lance que Postgres : n’y ajoute rien.
   - L’adresse et les identifiants du stockage passent par des variables Ansible lues par `worker.env.j2`. Mets-les dans un fichier 0600 hors du dépôt, que `~/fire2-essai.sh` passe en `-e @<fichier>`.
2. Écris `TestStoreS3AllerRetour` d’abord : écrire, relire, lister et supprimer un objet contre MinIO.
   - Variables : l’adresse est dans `FIRE2_TEST_S3`, les identifiants de MinIO dans `FIRE2_TEST_S3_USER` et `FIRE2_TEST_S3_PASSWORD`.
   - Saut : le test se saute quand `FIRE2_TEST_S3` est vide, et la preuve refuse un test sauté.
3. Écris la version S3 de `Store`, choisie par `FIRE2_SNAPSHOT_STORE=s3:<bucket>`.
4. Écris `TestStoreS3RefuseEndpointPublic` dans `internal/packages/snapshotstore/`, puis le garde-fou : le worker refuse de démarrer avec `s3:` si l’adresse du stockage sort du réseau privé.
   - Adresse acceptée : loopback ou `100.64.0.0/10` (le réseau Tailscale). Refusée : toute autre adresse, et toute adresse en `http://` hors de ces réseaux. L’adresse vient d’une variable de ton choix dans `worker.env.j2`, facultative comme `FIRE2_SNAPSHOT_STORE` (20.6) et ajoutée à la même liste d’exceptions ; l’erreur nomme cette variable.
   - Emplacement : une fonction de `snapshotstore` valide l’adresse, et le démarrage du worker l’appelle. Le test vit dans ce paquet, pas dans celui du worker, parce que la preuve ne lance que ce dossier.
   - Durée : le refus vaut tant que 20.12 n’a pas chiffré les objets, puis 20.12 le retire. Sans lui, un bucket externe recevrait la mémoire des sandboxes, secrets compris, en clair.
5. Donne à `stockage.sh` un verbe `type` qui imprime `type=dir` ou `type=s3`, puis lance la preuve.
   - Source : `FIRE2_SNAPSHOT_STORE` dans le fichier `worker.env` du service `fire2-worker` sur la machine KVM, lu par `f2h`.
   - Début du script : `. ../fire2-roadmap/outils/f2.sh`. La preuve lance `bash test/snapshots/stockage.sh` dans un sous-processus qui ne connaît pas `f2h`. Le script lit `FIRE2_HOTE` de ton terminal, et la machine est déjà déclarée.
   - Type S3 : les verbes `lister` et `sha` de la preuve lisent le bucket avec `mc` ou `aws`, et le verbe `brut` rend les octets stockés.

### Où regarder

- [`docker-compose.yml:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docker-compose.yml#L1) : le compose actuel : Postgres seul
- [`ansible/roles/fire2_worker/templates/worker.env.j2:9`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/worker.env.j2#L9) : les variables du worker : où ajouter l’adresse du stockage

Notions : Stockage objet (compatible S3).

### La preuve

```bash
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
att() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.stockage // empty')" = "${2:-partage}" ] && return 0; sleep 2; done; return 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
echo "== test du client S3"
go test -count=1 -v -run 'TestStoreS3AllerRetour|TestStoreS3RefuseEndpointPublic' ./internal/packages/snapshotstore/ 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): TestStoreS3|FAIL|panic:)'
echo "== stockage du worker"
bash test/snapshots/stockage.sh type
ID=$(f2 new)
f2 run "$ID" 'head -c 30000000 /dev/urandom > /home/user/disque; sync' >/dev/null
SNAP=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$SNAP"
att "$SNAP"
echo "stockage=$(f2 api GET "/api/snapshots/$SNAP" | sed -n 1p | jq -r '.stockage // "absent"')"
echo "== objets dans le stockage"
bash test/snapshots/stockage.sh lister "$SNAP"
echo "== empreintes relues dans le stockage"
for k in memoire etat disque; do
  a=$(f2 api GET "/api/snapshots/$SNAP" | sed -n 1p | jq -r ".sha256.$k // empty")
  b=$(bash test/snapshots/stockage.sh sha "$SNAP" "$k" | cut -c1-64)
  echo "sha_$k=$([ -n "$a" ] && [ "$a" = "$b" ] && echo oui || echo non)"
done
f2 clean >/dev/null
sup "$SNAP"
```

Le test S3 passe sans être sauté, le worker dit `type=s3`, l’API dit `stockage=partage`, au moins trois objets sont listés et les trois empreintes relues dans le bucket valent celles de la base.

MinIO tourne et le worker est réglé dessus. Exemple pour l’essai, sans clé réelle : `docker run -d -p 9000:9000 -e MINIO_ROOT_USER=essai -e MINIO_ROOT_PASSWORD=essai-essai-essai minio/minio server /data`, puis un bucket `fire2-snapshots`. `export FIRE2_TEST_S3=<adresse> FIRE2_TEST_S3_USER=essai FIRE2_TEST_S3_PASSWORD=essai-essai-essai` pour le test Go. `mc` ou `aws` est installé là où tu lances la preuve (non vérifié ici : lequel tu préfères).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test du client S3 passe (et n’est pas sauté)
- [ ] Un stockage hors réseau privé est refusé au démarrage
- [ ] Le worker utilise le stockage S3
- [ ] L’API dit que le snapshot est partagé
- [ ] Au moins trois objets sont dans le bucket
- [ ] Les trois empreintes relues sont celles de la ligne

<details><summary>Trois indices</summary>

1. Lis la doc de MinIO sur les buckets et les clés d’accès : quels droits la clé du worker doit-elle avoir (lire, écrire, lister, supprimer) pour les étapes 20.6 à 20.11 ?
2. Notion : stockage objet. Un nom est une clé, pas un chemin de dossier.
3. Si deux workers envoient le même snapshot en même temps, quel objet l’emporte, et le résultat est-il le même ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Qu’est-ce qui rend l’envoi vers S3 sûr à relancer quand un job est rejoué, et pourquoi un bucket est-il préférable à un dossier partagé ?

- Un objet S3 s’écrit en entier ou pas du tout ; rejouer le job réécrit les mêmes noms avec le même contenu, et le marqueur `partage` n’est posé qu’à la fin.
- L’identifiant du snapshot est choisi avant l’envoi, donc deux essais visent les mêmes objets et ne se multiplient pas.
- Un bucket reste lisible quand une machine disparaît ; un dossier partagé par la machine 1 disparaît avec elle.

</details>

## 20.9 Refuser ou choisir une machine pour une reprise

*1 h 45 ; à coder seul ; après 20.1*

L’empreinte de compatibilité d’un snapshot et celle d’un worker comptent cinq champs, avec les noms de 15.3 (`cpu_model`, `fc_version`, `state_format`, `host_kernel`, `xsave`) ; un refus nomme le champ qui diffère avec les deux valeurs, un noyau d’hôte différent refuse la reprise, et `PlaceResume` accepte un `worker` explicite parmi les machines compatibles.

Le filtre de compatibilité de l’étape 15 n’a jamais refusé une vraie reprise : le snapshot ne quittait pas sa machine. Firecracker n’avertit que si le fabricant du CPU diffère (`persist.rs`, 31 §5). La doc demande une configuration identique et ne cite qu’un cas de noyau plus récent (5.10 vers 6.1), sans garantie : un noyau différent refuse. Sans `xsave`, aucun snapshot ne se restaure (31 §14.4, non vérifié ici). `PlaceResume` (15.3) ne cherche que le détenteur : la machine 2 n’est pas choisissable en 20.10.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un snapshot pris sur un CPU Intel est repris sur un AMD : Firecracker refuse-t-il, avertit-il, ou démarre-t-il sans rien dire ?

### Le travail

1. Écris `TestCompatibiliteNommeLeChamp` d’abord : un tableau d’un snapshot et d’un worker qui ne diffèrent que d’un champ à la fois, avec `t.Logf("refus_champ=%s", champ)` pour chaque refus, et un cas accepté (`t.Logf("accepte=%s", cas)`) : une mineure de `state_format` plus récente côté worker. Rouge d’abord, puis verte.
2. Étends l’empreinte que le worker publie et que le snapshot garde à sa création, avec les noms de 15.3.
   - Les cinq champs existent depuis 15.1, 15.3 et 15.5 : cette tâche n’en ajoute aucun, elle ne change que le texte du refus (pas 2).
   - `state_format` : règle de 15.3, même majeure et mineure du worker au moins égale.
   - Les quatre autres champs, noyau compris : égaux. Cette règle unique vaut pour les étapes 15 et 20.
3. Fais écrire au refus (`ErrSnapshotIncompatible` de 15.3) le nom du champ et les deux valeurs : `cpu_model : A contre B`.
4. Écris `TestPlaceResumeAvecWorkerExplicite` dans `scheduler_test.go` avant le code : `PlaceResume` accepte un `worker` explicite (actif, avec une place, compatible) ; `ErrSnapshotIncompatible` vient du filtre de compatibilité ci-dessus ; sans `worker`, le détenteur reste le seul candidat. Rouge d’abord.
5. Le champ optionnel `worker` du corps de création (le `worker_id` d’une sandbox) existe depuis 16.14. Fais-le arriver jusqu’à `PlaceResume` quand `from` est présent ; l’API refuse un worker inconnu ou incompatible. Crée l’origine de tes preuves avec ce champ, pour que deux machines enrôlées ne la placent pas au hasard. Lance la preuve.

### Où regarder

- [`internal/packages/orchestrator/scheduler.go:167`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L167) : `WorkerWeight` : le poids 0,7 CPU + 0,3 mémoire, sans filtre de compatibilité à l’origine
- [`proto/orchestrator/v1/orchestrator.proto:16`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L16) : `WorkerHeartbeat` : ce que le worker annonce
- [`firecracker docs/snapshotting/versioning.md:128`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/versioning.md#L128) : la règle : mêmes caractéristiques CPU, pas d’Intel vers AMD
- [`firecracker docs/snapshotting/snapshot-support.md:780`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L780) : « Where can I resume my snapshots? » : configuration identique, un seul cas de noyau hôte plus récent, sans garantie

Notions : Empreinte du CPU (CPUID).

### La preuve

```bash
echo "== test de compatibilite"
go test -count=1 -v -run 'TestCompatibiliteNommeLeChamp|TestPlaceResumeAvecWorkerExplicite' ./internal/... 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): Test(Compat|PlaceResume)|FAIL)|refus_champ=|accepte='
```

Le test passe et nomme les cinq champs, chacun dans son propre refus, et accepte le cas d’une mineure de format plus récente.

Aucune machine KVM n’est nécessaire : le test est du Go pur, comme celui de 15.3.

- [ ] Le test de compatibilité passe (et n’est pas sauté)
- [ ] `PlaceResume` accepte un `worker` explicite (et le test n’est pas sauté)
- [ ] Cinq refus nomment cinq champs différents
- [ ] Une mineure de format plus récente côté worker est acceptée

<details><summary>Trois indices</summary>

1. Lis `versioning.md` à partir de la ligne sur les CPU et « Where can I resume my snapshots? » : quelles différences la doc déclare-t-elle sans prise en charge ?
2. Notion : l’invité choisit ses instructions d’après CPUID au démarrage ; son état figé garde ce choix.
3. Qui connaît le CPU de chaque machine, et à quel moment le saurait-il le mieux : à l’enrôlement du worker ou à chaque heartbeat ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une reprise sur un autre modèle de CPU peut-elle démarrer sans erreur et planter plus tard, et pourquoi le nom du champ dans le refus compte-t-il ?

- Firecracker n’avertit que si le fabricant diffère ; l’invité a déjà choisi ses instructions d’après les capacités annoncées par l’ancien CPU.
- Une instruction absente sur le nouveau CPU ne plante que quand un programme l’utilise : l’échec est tardif et aléatoire.
- Un message qui dit `cpu_model : A contre B` permet de choisir un autre worker, de refaire le snapshot ou d’ajouter un CPU template ; « incompatible » seul n’aide pas.

</details>

## 20.10 Reprendre un snapshot sur l’autre machine

*2 h ; à coder seul ; après 20.8, 20.9*

Une sandbox créée avec `from` et `worker` sur la machine 2 récupère son snapshot avec mémoire dans le stockage, vérifie les empreintes, recrée son volume, démarre, et son compteur continue ; la machine 1 reste le détenteur du snapshot, et une copie de cache n’est jamais retirée comme orpheline.

Le retrait des orphelins de 15.7 effacerait la copie téléchargée sur la machine 2, qu’aucune ligne `snapshots` ne désigne ; et sans téléchargement vérifié, la machine 2 démarrerait sur un fichier tronqué.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Le snapshot est repris sur la machine 2 : le fichier mémoire y est-il téléchargé en entier avant le démarrage, et que devient cette copie quand le clone est supprimé ?

### Le travail

1. Écris `TestCopieDeCacheNEstPasOrpheline` : une copie sur la machine 2 d’un snapshot détenu par la machine 1 ne doit pas être traitée comme orpheline.
   - Le retrait de 15.7 ne la retire pas, et le `worker_id` du snapshot ne change pas.
   - Le heartbeat de 15.6 la liste dans un champ à part.
2. Sur la machine cible : télécharge ce qui manque, vérifie le sha256 de chaque fichier, recrée un volume de la taille d’origine, range les fichiers comme ceux d’un snapshot local (même `lieux.sh`), puis démarre comme un clone.
   - Écris ce trajet comme une fonction que 20.13 rappellera pour reprendre une pause.
   - `network` et `allow_domains` : l’orchestrateur les lit sur la ligne `snapshots` (15.13, 19.2) et les passe dans l’appel, avec de quoi écrire la marque de la machine 2 (13.3, lue en 14.4). L’origine peut avoir été supprimée. Un clone d’une sandbox fermée reste fermé.
3. Mets les deux machines à la version de cette tâche, puis lance la preuve : un snapshot avec mémoire, repris sur la machine 2.
   - Machine 1 : `~/fire2-essai.sh`, qui ne touche pas la machine 2.
   - Machine 2 : copie-y `dist/worker` et `dist/fire2-shim` par `scp` dans `/tmp`, puis `FIRE2_HOTE=$FIRE2_HOTE_2 f2h 'install -m 0755 /tmp/worker /tmp/fire2-shim /opt/fire2/ && systemctl restart fire2-worker'`. Refais-le à chaque tâche jusqu’à 20.13.
   - Stockage : ajoute à la main, dans le `worker.env` de la machine 2, les lignes que 20.8 a données à la machine 1. Rien n’y réécrit ce fichier.

### Où regarder

- [`internal/packages/orchestrator/scheduler.go:167`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L167) : `WorkerWeight` : le poids 0,7 CPU + 0,3 mémoire, sans filtre de compatibilité à l’origine
- [`internal/packages/orchestrator/http.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62) : `createSandboxRequest` : où arrive le champ `worker` (16.14)
- [`ansible/roles/fire2_worker/defaults/main.yml:23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L23) : `worker_id` vaut le nom d’hôte par défaut

Notions : Empreinte du CPU (CPUID), Somme sha256, Stockage objet (compatible S3).

### La preuve

```bash
att() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.stockage // empty')" = "${2:-partage}" ] && return 0; sleep 2; done; return 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
W1=${FIRE2_ID_1:-$(f2h 'hostname')}
W2=${FIRE2_ID_2:-$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h 'hostname')}
echo "== tests de placement"
go test -count=1 -v -run 'TestCopieDeCacheNEstPasOrpheline' ./internal/... 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): TestCopie|FAIL)'
echo "== origine sur la machine 1 (worker=$W1), reprise sur la machine 2 (worker=$W2)"
ID=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"worker\":\"$W1\"}")
echo "origine_sur_1=$([ "$(f2 api GET "/api/sandboxes/$ID" | sed -n 1p | jq -r '.worker_id // empty')" = "$W1" ] && echo oui || echo non)"
f2 run "$ID" 'nohup sh -c "i=0; while :; do i=\$((i+1)); echo \$i > /dev/shm/compteur; sleep 0.2; done" >/dev/null 2>&1 &' >/dev/null
n0=$(f2 run "$ID" 'sleep 5; cat /dev/shm/compteur' | sed -n 1p)
S=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
att "$S"
echo "== reprise sur la machine 2"
p1=$(lieu "$S" memoire)
p2=$(FIRE2_HOTE="$FIRE2_HOTE_2" lieu "$S" memoire)
avant=$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h "[ -s '$p2' ] && echo oui || echo non")
rep=$(f2 api POST /api/sandboxes "{\"runtime\":\"node\",\"ttl\":60,\"from\":\"$S\",\"worker\":\"inconnu-x\"}")
x=$(printf '%s\n' "$rep" | sed -n 1p | jq -r '.id // empty'); [ -n "$x" ] && f2 api DELETE "/api/sandboxes/$x" >/dev/null
inconnu=$(printf '%s\n' "$rep" | tail -n 1)
C=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$S\",\"worker\":\"$W2\"}")
apres=$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h "[ -s '$p2' ] && echo oui || echo non")
echo "present_avant=$avant present_apres=$apres refus_inconnu=$(case "${inconnu#http=}" in 4??) echo oui;; *) echo non;; esac)"
n1=$(f2 run "$C" 'cat /dev/shm/compteur' | sed -n 1p)
sleep 2
n2=$(f2 run "$C" 'cat /dev/shm/compteur' | sed -n 1p)
w=$(f2 api GET "/api/sandboxes/$C" | sed -n 1p | jq -r '.worker_id // empty')
echo "reprise_ailleurs=$([ "$w" = "$W2" ] && [ "${n0:-0}" -ge 10 ] && [ "${n1:-0}" -ge "${n0:-0}" ] && [ "${n2:-0}" -gt "${n1:-0}" ] && echo oui || echo non)"
a=$(f2h "sha256sum '$p1'" | cut -c1-64)
b=$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h "sha256sum '$p2'" | cut -c1-64)
echo "sha_identique=$([ -n "$a" ] && [ "$a" = "$b" ] && echo oui || echo non)"
O=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"network\":\"off\",\"worker\":\"$W1\"}")
SO=$(f2 api POST "/api/sandboxes/$O/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
att "$SO"
f2 rm "$O" >/dev/null; sleep 5
CO=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$SO\",\"worker\":\"$W2\"}")
vit=$(f2 run "$CO" 'echo vivant' | sed -n 1p)
r=$(f2 run "$CO" 'curl -s -m 5 -o /dev/null "http://${FIRE2_E2E_SORTIE:-1.1.1.1:80}"' | tail -n 1)
echo "origine_supprimee_clone_sur_2=$([ "$vit" = vivant ] && echo oui || echo non)"
echo "clone_off_ferme_sur_2=$([ "$vit" = vivant ] && [ "$r" != exit=0 ] && echo oui || echo non)"
f2 clean >/dev/null
sup "$S"; sup "$SO"
```

Le test de la copie de cache passe. Le fichier mémoire est absent de la machine 2 avant la création, présent après, avec le même sha256. Le clone tourne sur le worker 2 et son compteur continue. Un clone d’une origine `off`, supprimée entre-temps, démarre sur la machine 2 et reste fermé.

- Deux machines KVM avec leur worker enrôlé (étape 16), le stockage S3 de 20.8 configuré sur les deux, la compatibilité et `PlaceResume` avec `worker` de 20.9 posés, `mc` ou `aws` là où tu lances la preuve.
- L’appel qui garde un snapshot avec mémoire, comme dans l’`avant` de 20.1.
- `export FIRE2_HOTE_2=<nom ssh de la machine 2>`, puis `FIRE2_HOTE=$FIRE2_HOTE_2 f2 essai` une fois : `f2h` refuse une machine non déclarée, et `W2` ne vaudrait que le message d’erreur.
- Si le `worker_id` d’une machine n’est pas son nom d’hôte : `export FIRE2_ID_1=<…>` ou `export FIRE2_ID_2=<…>`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test de la copie de cache passe (et n’est pas sauté)
- [ ] Les fichiers arrivent par le stockage, et un worker inconnu est refusé
- [ ] Le clone tourne sur la machine 2 et son compteur continue
- [ ] Un clone d’une origine `off` repris sur la machine 2 reste fermé
- [ ] L’origine supprimée n’empêche pas la reprise ailleurs
- [ ] Le fichier est identique sur les deux machines

<details><summary>Trois indices</summary>

1. Relis `PlaceResume` dans `scheduler.go` et `docs/pause-orchestrateur.md` : qu’est-ce qui a justifié « pas de repli sur un autre worker » en 15.3, et qu’est-ce qui change ?
2. Notion : copie de cache contre exemplaire de référence. Qui décide qu’un fichier est une copie, et qui la supprime ?
3. Si la machine 2 télécharge un fichier à moitié puis plante, que voit le heartbeat suivant, et quelle empreinte l’écarte ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le snapshot reste-t-il détenu par la machine 1 alors que la machine 2 en a une copie, et que voit le heartbeat si la machine 2 plante au milieu du téléchargement ?

- La ligne `snapshots` dit où est l’exemplaire de référence : un cache sur la machine 2 peut disparaître sans rien perdre, alors que l’exemplaire de la machine 1 compte.
- Une copie de cache déclarée orpheline serait effacée par le retrait de 15.7, puis re-téléchargée à chaque reprise.
- Un fichier à moitié téléchargé ne passe pas la vérification du sha256 : il est jeté et retéléchargé, la reprise ne démarre jamais sur une mémoire tronquée.

</details>

## 20.11 Supprimer un snapshot sans casser ses dépendants

*1 h 15 ; à coder seul ; après 20.10*

`DELETE /api/snapshots/{id}` refuse (409) tant qu’un clone vivant s’appuie sur ce snapshot, puis, quand plus rien ne s’en sert, retire les objets du stockage, les fichiers locaux, les copies de cache des autres machines et le volume disque, et peut être rejoué après un crash.

Depuis 20.6, un snapshot existe en plusieurs endroits, et un clone vivant en lit les fichiers. Une suppression naïve efface la mémoire sous un clone qui la lit, ou laisse 256 Mio dans le bucket. E2B n’a pas de compteur entre builds : la règle vit dans l’API et en base (`packages/api/internal/handlers/template_delete.go:120-160` d’e2b-infra).

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Un job de suppression meurt après avoir effacé les objets du stockage mais avant d’avoir effacé la ligne en base. Que voit le prochain appel de lecture du snapshot, et un clone repris depuis lui ?

### Le travail

1. Écris `docs/decisions/snapshots-references.md` avec `Prédiction :` la liste de ce qui peut référencer un snapshot (clones vivants, envoi en cours, copies sur une autre machine) et, pour chacun, ce que la suppression casserait.
2. Choisis la politique de suppression et écris-la dans la page : refuser avec un 409 qui liste ce qui bloque.
   - Recommandé : le 409 donne dans son corps la liste de ce qui bloque, car un agent peut réessayer et voir pourquoi.
   - À écarter ici : une suppression logique (202 tout de suite). Elle cache les fuites et ne passe pas la preuve, qui attend un 409 tant qu’un clone vit.
   - Références : les sandboxes vivantes dont `source_snapshot_id` (12.8) vaut ce snapshot, et l’envoi en cours.
   - Course à éviter : un clone créé en parallèle de la suppression référence un snapshot dont les objets partent. Décide comment la base l’empêche (verrou de ligne, clé étrangère, autre) et écris le choix dans la page.
3. Écris `TestSuppressionParReferences` avant le code : clone vivant, envoi en cours, snapshot libre, une création de clone concurrente de la suppression, et un job de suppression rejoué après interruption à chaque étape. Rouge d’abord.
4. Écris la suppression comme un job River idempotent, comme ceux de l’étape 15 : il retire ce qui existe encore (objets, fichiers locaux du détenteur, volume) et demande aux workers qui listent le snapshot dans leur inventaire (15.6) de retirer leur copie de cache, sans s’arrêter sur ce qui a déjà disparu. Lance la preuve.

### Où regarder

- [`internal/packages/orchestrator/http.go:507`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L507) : `deleteSandbox` : l’API répond 202 et laisse un job nettoyer
- [`internal/packages/orchestrator/cleanup_sandbox_worker.go:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L1) : un job River de nettoyage à imiter
- [`internal/packages/thin/pool.go:173`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L173) : `RemoveVolume` : idempotent, ne touche jamais une base
- [`test/divergence/CLAUDE.md:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L1) : la méthode du banc : créer un écart, voir le système converger
- [`docs/state-divergence.md:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L1) : les écarts connus entre la base et les machines

Notions : Comptage de références, Stockage objet (compatible S3).

### La preuve

```bash
att() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.stockage // empty')" = "${2:-partage}" ] && return 0; sleep 2; done; return 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
W1=${FIRE2_ID_1:-$(f2h 'hostname')}
W2=${FIRE2_ID_2:-$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h 'hostname')}
chem() { local h s k p; for h in "$FIRE2_HOTE" "$FIRE2_HOTE_2"; do for s in "$S"; do for k in memoire etat; do p=$(FIRE2_HOTE="$h" f2h "$(printf 'SNAP=%s\n%s' "$s" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$k=//p" | head -n 1); echo "$h|$p"; done; done; done; }
nfich() { local l; for l in $1; do FIRE2_HOTE="${l%%|*}" f2h "[ -e '${l#*|}' ]" && echo 1; done | wc -l; }
nobj() { bash test/snapshots/stockage.sh lister "$S" | grep -c '^objet='; }
echo "== test des references"
go test -count=1 -v -run TestSuppressionParReferences ./internal/... 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): TestSuppression|FAIL)'
f2 inv avant >/dev/null
ID=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"worker\":\"$W1\"}")
f2 run "$ID" 'echo a > /tmp/a' >/dev/null
S=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
att "$S"
C=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$S\",\"worker\":\"$W2\"}")
L0=$(chem)
echo "== ce qui existe avant"
echo "objets_avant=$(nobj)"
echo "fichiers_avant=$(nfich "$L0")"
echo "== refus tant qu'une reference existe"
cc=$(f2 api DELETE "/api/snapshots/$S" | tail -n 1)
echo "refus=clone:${cc#http=}"
echo "== suppression quand plus rien ne s'en sert"
f2 rm "$C" >/dev/null
for i in $(seq 1 20); do ca=$(f2 api DELETE "/api/snapshots/$S" | tail -n 1); [ "$ca" != http=409 ] && break; sleep 2; done
echo "code_apres=${ca#http=}"
sleep 15
echo "restes=stockage:$(nobj) locaux:$(nfich "$L0")"
f2 clean >/dev/null
f2 inv apres | grep -E '^(pas rentré|residu=)'
```

Le test des références passe, les objets et les fichiers existent avant, la suppression est refusée en 409 tant qu’un clone vit, puis acceptées, et il ne reste ni objet dans le stockage, ni fichier sur les deux machines, ni ressource sur la machine 1.

- Le stockage S3, l’envoi et la reprise ailleurs de 20.10 marchent. `FIRE2_HOTE_2` est réglé et la machine 2 déclarée par `f2 essai`, comme en 20.10.
- Les deux machines sont à la version de cette tâche : la machine 2 se met à jour comme au dernier pas de 20.10.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test des références passe (et n’est pas sauté)
- [ ] Les objets existent avant la suppression
- [ ] Des fichiers existent avant la suppression
- [ ] La suppression est refusée tant qu’un clone vit, puis acceptée
- [ ] Ni objet ni fichier ni ressource ne reste

<details><summary>Trois indices</summary>

1. Relis `docs/state-divergence.md` pour la manière dont fire2 raisonne sur un écart entre la base et les machines, puis `cleanup_sandbox_worker.go`.
2. Notion : comptage de références. Le garbage collector de E2B se fait hors du dépôt ; le tien tient dans une requête et un job.
3. Si deux jobs de suppression du même snapshot tournent en même temps, lequel doit gagner, et qu’est-ce qui le rend sûr ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Comment une création concurrente est-elle empêchée de viser un snapshot en cours de suppression, et que voit-on si le job est interrompu entre l’effacement des objets et celui de la ligne ?

- Si les références sont comptées à part (un compteur), il doit être modifié à chaque création de fils et de clone, y compris quand le processus meurt entre l’effet et la mise à jour : il dérive sans erreur.
- La requête relit l’état réel dans la même transaction que la suppression, et un verrou (ou une contrainte) fait attendre ou échouer une création concurrente.
- Entre les deux étapes, la ligne dit qu’un snapshot existe alors que ses objets n’existent plus : une reprise échoue tard, d’où l’idempotence du job, qui doit finir le travail à sa relance.

</details>

## 20.12 Chiffrer les snapshots dans le stockage

*2 h ; à coder seul ; après 20.10*

Ce que le worker envoie au stockage est chiffré avec une clé qui n’y est jamais, la clé de données voyage de façon sûre d’un worker à l’autre, un octet modifié dans un objet fait refuser la reprise, et la reprise depuis le stockage chiffré marche toujours.

Un snapshot copie toute la mémoire de l’invité : un jeton ou une clé en mémoire se retrouve dans le fichier mémoire (`61` §6 de la recherche), et depuis 20.6 ce fichier est sur une machine ou chez un fournisseur que le worker ne contrôle pas. Le jail protège le fichier local (0600) mais ne protège rien du stockage.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Une chaîne connue est dans la mémoire d’un processus de l’invité : combien de fois se trouve-t-elle dans le fichier mémoire local, et combien de fois dans l’objet du stockage ?

### Le travail

1. Écris `docs/decisions/snapshots-chiffrement.md` avec `Menace :` qui lit le stockage (le fournisseur, un autre locataire du bucket, une sauvegarde), et `Hors menace :` ce que tu laisses en clair (les fichiers locaux du worker, protégés par les droits et le jail).
2. Choisis un chiffrement authentifié de la bibliothèque standard de Go (AES-256-GCM est recommandé), puis écris `TestChiffrementRefuseOctetModifie` d’abord.
   - Dans la page : la taille de tes blocs, ce que chaque bloc doit lier, et comment tu génères les nonces.
   - Cas du test : un octet changé au début, au milieu et à la fin d’un objet ; un bloc permuté ; un bloc recopié d’un autre objet.
   - Résultat attendu : la lecture échoue avec une erreur d’intégrité, elle ne rend jamais un contenu faux.
3. Donne une clé de données à chaque snapshot, enveloppée par une clé maître, et écris `TestEnvoiRejoueGardeLaMemeCle`.
   - Clé maître : posée par Ansible, fichier 0600 sur le worker, avec sa valeur dans le fichier de variables de 20.8 ; à la main sur la machine 2. Le worker qui envoie génère la clé de données.
   - Transport : décide par quel chemin la clé de données arrive au worker qui reprend, sans jamais être lisible dans le stockage.
   - Test : un job rejoué ne génère pas une seconde clé.
   - Dans la page : où vit la clé de données, qui la lit, et ce qui arrive si la clé maître est perdue.
   - Choix à écrire : une clé maître commune à tous les workers fait d’un worker compromis un lecteur de tous les snapshots.
4. Branche le chiffrement dans l’envoi et la lecture de `snapshotstore` (la mémoire et l’état restent non compressés) et retire le refus d’adresse de 20.8 : tout est chiffré maintenant ; `stockage.sh brut` rend les octets chiffrés. Lance la preuve.

### Où regarder

- [`ansible/roles/fire2_worker/templates/worker.env.j2:9`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/worker.env.j2#L9) : les variables d’environnement du worker : où nommer le fichier de la clé maître
- [`internal/packages/sandboxmgr/jailer.go:56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L56) : les limites du jail : ce qui protège les fichiers locaux
- [`crypto/cipher (GCM)`](https://pkg.go.dev/crypto/cipher#NewGCM) : l’API de la bibliothèque standard : taille de nonce, `Seal`, `Open`

Notions : Chiffrement authentifié (AEAD), Clé enveloppée, Stockage objet (compatible S3).

### La preuve

```bash
rdy() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.status // .state // empty')" = ready ] && return 0; sleep 2; done; return 1; }
att() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.stockage // empty')" = "${2:-partage}" ] && return 0; sleep 2; done; return 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
W1=${FIRE2_ID_1:-$(f2h 'hostname')}
W2=${FIRE2_ID_2:-$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h 'hostname')}
echo "== tests d'integrite et de cle"
go test -count=1 -v -run 'TestChiffrementRefuseOctetModifie|TestEnvoiRejoueGardeLaMemeCle' ./internal/... 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): Test(Chiffrement|Envoi)|FAIL)'
echo "== marqueur en memoire"
M=fire2-$(head -c 8 /dev/urandom | od -An -tx1 | tr -d ' \n')
ID=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"worker\":\"$W1\"}")
f2 run "$ID" "MARQ=$M nohup sleep 900 >/dev/null 2>&1 &" >/dev/null
SNAP=$(f2 api POST "/api/sandboxes/$ID/checkpoints" '{"memory":true}' | sed -n 1p | jq -r '.snapshot_id // empty')
rdy "$SNAP"
att "$SNAP"
loc=$(lieu "$SNAP" memoire)
echo "marqueur_dans_fichier_local=$(f2h "grep -a -o -F '$M' '$loc' | wc -l")"
echo "brut_octets=$(bash test/snapshots/stockage.sh brut "$SNAP" memoire | wc -c)"
echo "marqueur_dans_le_stockage=$(bash test/snapshots/stockage.sh brut "$SNAP" memoire | grep -a -o -F "$M" | wc -l)"
echo "== reprise sur la machine 2 depuis le stockage chiffre"
C=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$SNAP\",\"worker\":\"$W2\"}")
w=$(f2 api GET "/api/sandboxes/$C" | sed -n 1p | jq -r '.worker_id // empty')
echo "reprise_chiffree=$([ -n "$W2" ] && [ "$w" = "$W2" ] && [ "$(f2 run "$C" 'pgrep -x sleep >/dev/null && echo oui || echo non' | sed -n 1p)" = oui ] && echo oui || echo non)"
f2 clean >/dev/null
sup "$SNAP"
```

Les deux tests passent, la chaîne tirée au hasard est trouvée dans le fichier mémoire local mais pas dans l’objet du stockage, qui pèse bien la mémoire entière, et un clone repris sur la machine 2 depuis le stockage a encore le processus qui la portait.

- Deux machines et le stockage de 20.10 ; la clé maître est posée sur les deux workers. `FIRE2_HOTE_2` est réglé et la machine 2 déclarée par `f2 essai`, comme en 20.10.
- Les deux machines sont à la version de cette tâche : la machine 2 se met à jour comme au dernier pas de 20.10.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les tests d’intégrité et de clé passent (et ne sont pas sautés)
- [ ] La chaîne est bien dans la mémoire locale
- [ ] L’objet du stockage a bien été lu en entier
- [ ] La chaîne n’est pas dans le stockage
- [ ] La reprise sur la machine 2 depuis le stockage chiffré marche

<details><summary>Trois indices</summary>

1. Lis la doc de `crypto/cipher` pour `NewGCM` : que sont le nonce et les données associées, et qu’arrive-t-il à `Open` quand un octet change ?
2. Notion : clé enveloppée. Chiffrer la clé de données par une clé maître évite de rechiffrer 256 Mio quand la clé maître change.
3. Où la clé enveloppée doit-elle vivre pour que la machine 2 puisse déchiffrer, sans que celui qui lit le stockage la voie ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un chiffrement qui n’authentifie pas ne suffit-il pas pour un fichier mémoire, et pourquoi lier le numéro de bloc et l’objet à chaque bloc ?

- Sans authentification, on peut modifier le texte chiffré : la mémoire déchiffrée change de façon prévisible et la VM démarre avec un contenu choisi par celui qui a écrit dans le stockage.
- Sans lien avec le numéro de bloc, un attaquant peut permuter des blocs ; sans lien avec l’objet, il peut recopier un bloc d’un autre snapshot.
- Un nonce réutilisé avec la même clé annule la confidentialité de GCM : les nonces doivent être uniques par bloc.

</details>

## 20.13 Pause sur une machine, reprise sur l’autre

*2 h ; démo de l’étape ; à coder seul ; après 20.11, 20.12*

Quand le worker qui détient une pause est perdu, l’orchestrateur reprend la sandbox sur un autre worker compatible depuis le stockage chiffré (scénario du banc), et la démo reprend sur la machine 2 une sandbox mise en pause sur la machine 1, compteur intact.

L’affinité de l’étape 15 renvoie une sandbox en pause sur la machine qui a sa mémoire : si cette machine est éteinte, la sandbox attend sans fin, alors que le stockage a déjà tout ce dont la reprise a besoin. À la perte d’un worker, 15.7 déclare `lost` les snapshots qu’il détenait et nettoie la sandbox `paused` : il faut distinguer ceux qui sont `partage`. Le banc de divergence sait créer ce cas (`SimWorker.KillMachine`) sans KVM.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**La démo.** Une sandbox avec un compteur et un secret en mémoire est mise en pause sur la machine 1. Le stockage ne contient pas le secret en clair. La reprise se fait sur la machine 2, le compteur repart de sa valeur et il ne reste rien sur aucune des deux machines, et le stockage est vide, une fois la sandbox supprimée.

**Avant de commencer, parie.** La machine 1 est coupée juste après la pause et l’envoi. Un appel de reprise sans champ `worker` arrive ensuite : où atterrit la sandbox, dans quel état est-elle pendant le transfert, et que change le fait que la machine 1 soit perdue depuis quelques secondes seulement, avant le délai de perte d’un worker ?

### Le travail

1. Écris d’abord le scénario `TestH1_ReprendAilleursSiLeWorkerEstPerdu` dans `test/divergence/` (la lettre H est libre : `grep -rn 'func Test' test/divergence/` et les JSON des étapes 3, 12, 15, 16 prennent les autres) : une sandbox en pause sur le worker A avec un envoi fini, A tué par `KillMachine`, la reprise doit atterrir sur le worker B. Rouge d’abord, avec `gap(...)` comme les autres. Étends `FakeVMs` d’un faux stockage.
2. Écris dans le même scénario, rouge d’abord, le cas de la perte : un snapshot `partage` ne devient jamais `lost` à la perte de son détenteur, et la sandbox `paused` n’est ni `failed` ni nettoyée ; un snapshot encore `local` ou `partiel` suit la règle de 15.7. Note la règle dans `docs/decisions/snapshots-copie-locale.md`.
3. Change le choix du worker de reprise : d’abord celui qui a la mémoire (affinité de 15.3), sinon tout worker actif, compatible (20.9), avec une place et qui atteint le stockage.
   - Transfert : l’état `resuming` le couvre. Quand le worker choisi n’est pas le détenteur, il reprend par le chemin de 20.10 : il télécharge mémoire et état et vérifie leur sha256.
   - Disque et fichiers : le volume est recréé depuis l’objet `disque` (celui de la pause, envoyé en 20.7). Les fichiers vont dans le dossier de sa sandbox (piège 1), la marque de pause (13.3) en dernier. Si la machine 2 a déjà donné l’UID de la marque, décide son sort.
   - Reprise : `ResumeSandbox` (15.5, 13.9) crée jail et uid, puis netns, règles nft, domaines et résolveur selon `network` et `allow_domains`. L’orchestrateur lit ces valeurs sur la ligne de la sandbox (19.2) et les passe dans l’appel, avec de quoi écrire la marque de la machine 2 et recalculer `egress.json` (19.7).
   - Machine 1 : après le passage de `worker_id` à W2, elle doit retirer dossier de pause, volume `fire2-sb-<id>` et netns (13.9 les laisse vivre). `RemoveCheckpoint` (15.12) ne touche ni volume ni netns : décide si l’appel de reprise ou le job de 15.7 le fait, teste-le, et vérifie `sleep 15`.
   - Base et appel : `worker_id` passe de W1 à W2 dans la même transaction que `resuming` vers `running`, et seulement alors. L’appel de reprise doit accepter le champ `worker` pour la démo : 16.14 le pose sur la création, ajoute-le à `resume`.
   - Piège 1 : le dossier de la sandbox est nommé par son UUID, et le ménage du worker (`sandboxmgr/audit.go`, toutes les 30 s) supprime tout dossier UUID inconnu. Ne télécharge pas là avant que le worker connaisse la sandbox ; le chemin des clones (20.10) passe par `snapshots/`.
   - Piège 2 : tant que la base dit W1, le heartbeat de W2 qui liste la sandbox restaurée la montre orpheline (`repository_reconcile.go` exige `worker_id` = l’émetteur), et `RemoveOrphanWorker` la supprime sans relire la base. Ajoute ce heartbeat au scénario du pas 1 ; écris dans `docs/decisions/snapshots-copie-locale.md` ce qui l’empêche.
   - Suppression des objets : la ligne `pause` disparaît à la reprise (15.9) avec le seul lien vers les objets du stockage, et la démo attend le stockage vide après la suppression, où `sup` rend 404 aussitôt. Décide qui supprime ces objets à la reprise (le job de 20.11) et teste-le.
4. Lance la démo avec deux machines. Elle crée l’origine sur la machine 1 avec le champ `worker`, prend des mesures de bout en bout et vérifie ce qu’on voit côté hôte sur les deux machines.

### Où regarder

- [`test/divergence/CLAUDE.md:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L1) : la méthode du banc de divergence et la règle « un scénario rouge reste rouge »
- [`test/divergence/simworker.go:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/simworker.go#L1) : `SimWorker` : crash, partition et perte de machine
- [`internal/packages/orchestrator/scheduler.go:167`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L167) : `WorkerWeight` : le tirage du worker, où ajouter l’exclusion et l’affinité
- [`internal/packages/orchestrator/http.go:507`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L507) : le contrat de `deleteSandbox` : 202 puis un job nettoie
- [`docs/state-divergence.md:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L1) : les écarts connus entre la base et les machines

Notions : Stockage objet (compatible S3), Chiffrement authentifié (AEAD).

### La preuve

```bash
lieu() { f2h "$(printf 'SNAP=%s\n%s' "$1" "$(cat test/snapshots/lieux.sh)")" | sed -n "s/^$2=//p" | head -n 1; }
att() { local i; for i in $(seq 1 60); do [ "$(f2 api GET "/api/snapshots/$1" | sed -n 1p | jq -r '.stockage // empty')" = "${2:-partage}" ] && return 0; sleep 2; done; return 1; }
sup() { local i; for i in $(seq 1 30); do f2 api DELETE "/api/snapshots/$1" >/dev/null; [ "$(f2 api GET "/api/snapshots/$1" | tail -n 1)" = http=404 ] && return 0; sleep 2; done; return 1; }
W1=${FIRE2_ID_1:-$(f2h 'hostname')}
W2=${FIRE2_ID_2:-$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h 'hostname')}
echo "== scenario du banc (faux VM, sans KVM)"
go test -tags integration -count=1 -v -run 'TestH1_ReprendAilleursSiLeWorkerEstPerdu$' ./test/divergence/ 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP): TestH1_ReprendAilleursSiLeWorkerEstPerdu|FAIL)'
echo "== demo sur deux machines"
f2 inv avant >/dev/null
i2a=$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h "$_F2_INVENTAIRE")
M=fire2-$(head -c 8 /dev/urandom | od -An -tx1 | tr -d ' \n')
ID=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"worker\":\"$W1\"}")
f2 run "$ID" "MARQ=$M nohup sleep 900 >/dev/null 2>&1 &" >/dev/null
f2 run "$ID" 'nohup sh -c "i=0; while :; do i=\$((i+1)); echo \$i > /dev/shm/compteur; sleep 0.2; done" >/dev/null 2>&1 &' >/dev/null
w1=$(f2 api GET "/api/sandboxes/$ID" | sed -n 1p | jq -r '.worker_id // empty')
n0=$(f2 run "$ID" 'sleep 5; cat /dev/shm/compteur' | sed -n 1p)
SNAP=$(f2 api POST "/api/sandboxes/$ID/pause" | sed -n 1p | jq -r '.snapshot_id // empty')
for i in $(seq 1 60); do st=$(f2 api GET "/api/sandboxes/$ID" | sed -n 1p | jq -r '.status // empty'); [ "$st" = paused ] && break; sleep 2; done
echo "statut_apres_pause=$st"
v1b=$(f2h 'pgrep -c -x firecracker')
loc=$(lieu "$SNAP" memoire)
echo "marqueur_dans_fichier_local=$(f2h "grep -a -o -F '$M' '$loc' | wc -l")"
att "$SNAP"
echo "brut_octets=$(bash test/snapshots/stockage.sh brut "$SNAP" memoire | wc -c)"
echo "marqueur_dans_le_stockage=$(bash test/snapshots/stockage.sh brut "$SNAP" memoire | grep -a -o -F "$M" | wc -l)"
t0=$(date +%s%N)
f2 api POST "/api/sandboxes/$ID/resume" "{\"worker\":\"$W2\"}" >/dev/null
for i in $(seq 1 60); do st=$(f2 api GET "/api/sandboxes/$ID" | sed -n 1p | jq -r '.status // empty'); [ "$st" = running ] && break; sleep 1; done
echo "reprise_ailleurs_ms=$(( ($(date +%s%N) - t0) / 1000000 ))"
w2=$(f2 api GET "/api/sandboxes/$ID" | sed -n 1p | jq -r '.worker_id // empty')
v2b=$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h 'pgrep -c -x firecracker')
v2a=$(printf '%s\n' "$i2a" | sed -n 's/^vm=//p')
echo "placement=$([ -n "$w1" ] && [ "$w1" = "$W1" ] && [ "$w2" = "$W2" ] && [ "$v1b" = 0 ] && [ "$v2b" -gt "${v2a:-0}" ] && echo 1_vers_2 || echo inchange)"
n1=$(f2 run "$ID" 'cat /dev/shm/compteur' | sed -n 1p)
sleep 2
n2=$(f2 run "$ID" 'cat /dev/shm/compteur' | sed -n 1p)
echo "compteur_continue=$([ "${n0:-0}" -ge 10 ] && [ "${n1:-0}" -ge "${n0:-0}" ] && [ "${n2:-0}" -gt "${n1:-0}" ] && echo oui || echo non)"
f2 clean >/dev/null
sup "$SNAP"
sleep 15
echo "stockage_apres=$(bash test/snapshots/stockage.sh lister "$SNAP" | grep -c '^objet=')"
inv=$(f2 inv apres); printf '%s\n' "$inv" | grep '^pas rentré'; r1=$(printf '%s\n' "$inv" | tail -n 1 | sed 's/^residu=//')
i2b=$(FIRE2_HOTE="$FIRE2_HOTE_2" f2h "$_F2_INVENTAIRE")
r2=$(paste -d' ' <(echo "$i2a") <(echo "$i2b") | awk '{split($1,a,"="); split($2,b,"="); d=b[2]-a[2]; if (d>0) n+=d} END {print n+0}')
echo "residu=$(( ${r1:-1} + r2 ))"
```

Le scénario du banc passe, la sandbox est en pause avec sa VM arrêtée sur la machine 1, le stockage a une mémoire entière sans le secret en clair, la reprise la place sur la machine 2 sur ordre, son compteur avance depuis sa valeur d’avant la pause, et rien ne reste sur les deux machines ni dans le stockage.

- Deux machines KVM avec leurs workers, et le stockage chiffré de 20.12.
- `FIRE2_HOTE` sur la machine 1, `FIRE2_HOTE_2` sur la machine 2 déclarée par `FIRE2_HOTE=$FIRE2_HOTE_2 f2 essai`, et `FIRE2_ID_1` ou `FIRE2_ID_2` si un `worker_id` n’est pas le nom d’hôte.
- Aucun autre Firecracker sur les deux machines pendant la preuve : elle les compte.
- Banc de divergence : lance la base d’essai comme le dit `test/divergence/CLAUDE.md`.
- Les deux machines sont à la version de cette tâche : la machine 2 se met à jour comme au dernier pas de 20.10.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le scénario de perte de worker passe (et n’est pas sauté)
- [ ] La sandbox est passée de la machine 1 à la machine 2
- [ ] Le compteur continue depuis sa valeur d’avant la pause
- [ ] La chaîne est bien dans la mémoire locale (contre-épreuve)
- [ ] Le stockage est lu en entier et le secret n’y est pas lisible
- [ ] Aucun reste sur les deux machines, stockage vide

<details><summary>Trois indices</summary>

1. Relis le scénario A de `test/divergence/` (worker perdu ou coupé) et le fencing du heartbeat dans `orchestrator.proto` : qu’est-ce qui empêche un worker qui revient d’écrire dans la base ?
2. Notion : affinité contre disponibilité. Reprendre là où est la mémoire est plus rapide ; reprendre ailleurs est possible grâce au stockage. Qu’essaie l’orchestrateur d’abord, et au bout de combien de temps renonce-t-il ?
3. Si le worker A est seulement lent, que voit l’orchestrateur à partir du moment où il décide de reprendre sur B, et que fait A de sa VM déjà démarrée ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Quand la machine d’origine est perdue juste après une pause, qu’est-ce qui garantit que la sandbox n’est pas reprise deux fois, et que se passe-t-il si la machine 1 revient avec sa copie locale ?

- Les transitions d’état sont conditionnelles en base (`paused` vers `resuming` une seule fois) et le job de reprise est idempotent.
- Le jeton de fencing d’un worker qui revient est périmé : il ne peut plus déclarer des sandboxes que l’orchestrateur a replacées ailleurs.
- La copie locale revenue sert au mieux de copie de cache (20.10) : l’orchestrateur ne la reprend que si la ligne `snapshots` la désigne encore.

</details>

## Les mots de cette étape

- **Cache de pages (page cache)** : La mémoire que le noyau utilise pour garder le contenu des fichiers lus. Plusieurs processus qui lisent le même fichier partagent les mêmes pages, mais le cgroup (le groupe de ressources) du premier qui les a chargées en paie le coût.
- **Chiffrement authentifié (AEAD)** : Un chiffrement qui protège aussi contre la modification : un octet changé dans le texte chiffré fait échouer le déchiffrement au lieu de donner un contenu faux. AES-GCM en est un. ([source](https://pkg.go.dev/crypto/cipher#NewGCM))
- **Clé enveloppée** : Chaque snapshot est chiffré avec sa propre clé de données, elle-même chiffrée par une clé maître gardée hors du stockage. Changer la clé maître ne demande de réécrire que les petites clés enveloppées.
- **Comptage de références** : Une ressource partagée garde la trace de ceux qui s’en servent et ne se supprime que quand plus personne ne s’en sert.
- **Empreinte du CPU (CPUID)** : Le processeur dit à l’invité, au démarrage, quelles instructions il sait faire. Un snapshot repris sur un autre modèle garde cette croyance et peut planter à la première instruction que le nouveau CPU n’a pas.
- **Faute de page (page fault)** : Événement que le processeur déclenche quand un programme touche une page de mémoire qui n’est pas encore présente. Le noyau la remplit (depuis un fichier ou avec des zéros), puis le programme reprend là où il s’était arrêté.
- **Fichier creux (sparse)** : Un fichier dont les plages jamais écrites n’occupent pas de place sur le disque. `ls -l` donne la taille apparente et `du` la place réellement prise. Un trou se lit comme des zéros. ([source](https://man7.org/linux/man-pages/man2/lseek.2.html))
- **Inode** : L’identité d’un fichier sur un disque Linux. Un lien dur est un second nom pour le même inode : deux noms, un seul contenu, une seule copie sur le disque.
- **mmap privé d’un fichier** : Le noyau présente un fichier comme de la mémoire : les lectures viennent du cache de pages, et une écriture crée une copie privée de la page pour le processus qui écrit. Le fichier ne change jamais. Au chargement, Firecracker projette ainsi le fichier de mémoire dans la RAM de l’invité : il doit rester identique tant que la VM tourne, le supprimer est permis, le réécrire ou le tronquer ne l’est pas. ([source](https://man7.org/linux/man-pages/man2/mmap.2.html))
- **Pages sales (dirty pages)** : Pages de mémoire écrites depuis un repère. KVM, le module de virtualisation de Linux, sait les suivre si on le lui demande. Sans ce suivi, Firecracker se rabat sur une estimation par excès.
- **Snapshot différentiel** : Un snapshot qui ne contient que les pages de mémoire modifiées depuis le précédent. Il ne se reprend pas seul : il se fusionne d’abord avec son parent.
- **Somme sha256** : Empreinte de 64 caractères hexadécimaux calculée sur le contenu d’un fichier. Un octet changé donne une tout autre empreinte : comparer à une somme publiée prouve que le fichier est bien celui qu’on attend. Celle d’une archive n’est pas celle des fichiers qu’elle contient.
- **Stockage objet (compatible S3)** : Un service qui range des fichiers sous un nom dans un bucket (un conteneur de noms) et se pilote par HTTP. S3 est celui d’Amazon ; MinIO, R2 et d’autres parlent le même protocole. ([source](https://min.io/docs/minio/linux/index.html))
- **userfaultfd (uffd)** : Un mécanisme du noyau Linux : un processus enregistre une plage de mémoire, et quand une page de cette plage est touchée pour la première fois, le noyau le prévient au lieu de la remplir lui-même. Le processus répond en donnant le contenu de la page. Tant qu’il ne répond pas, le thread qui a touché la page attend. ([source](https://man7.org/linux/man-pages/man2/userfaultfd.2.html))
