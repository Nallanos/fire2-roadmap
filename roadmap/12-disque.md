<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 12. Figer un disque

[Feuille de route](../ROADMAP.md#étape-12-figer-un-disque) · [avant : 11. Installable par un inconnu](11-install.md) · [après : 13. Pause et reprise](13-pause.md)

Aujourd’hui chaque sandbox repart de l’image de base : `CreateVolume` fait un instantané de la base et rien ne garde le disque d’une sandbox. Un agent qui installe ses dépendances (`npm ci`, de l’ordre de 45 s selon le plan, non mesuré ici) les réinstalle à chaque fois. Le pool de 20 Gio est démarré en `error_if_no_space` et personne ne lit son remplissage. Le disque seul est le palier avant la mémoire : il ne touche pas à l’API de snapshot de Firecracker.

**À la fin** : fire2 fige le disque d’une sandbox en marche, garde ce checkpoint sur son worker et lance de nouvelles sandboxes qui repartent de ce disque, avec un pool surveillé et un nettoyage sans reste.

**Si tu t’arrêtes ici** : Après 12.5, un checkpoint de disque fiable existe au niveau du worker, prouvé sur une vraie VM, mais aucun agent ne peut encore s’en servir par l’API.

| Tâche | Durée |
|---|---|
| [12.1 Lire le pool dm-thin sur une sandbox](#121-lire-le-pool-dm-thin-sur-une-sandbox) | 1 h |
| [12.2 Refuser un volume quand le pool est presque plein](#122-refuser-un-volume-quand-le-pool-est-presque-plein) | 1 h 30 |
| [12.3 Plages d’identifiants et purge du démarrage](#123-plages-didentifiants-et-purge-du-démarrage) | 1 h 30 |
| [12.4 Figer un volume et le rouvrir](#124-figer-un-volume-et-le-rouvrir) | 2 h |
| [12.5 Figer le disque d’une sandbox en marche](#125-figer-le-disque-dune-sandbox-en-marche) | 2 h |
| [12.6 Une table snapshots et sa lecture](#126-une-table-snapshots-et-sa-lecture) | 1 h 30 |
| [12.7 L’appel checkpoint de bout en bout](#127-lappel-checkpoint-de-bout-en-bout) | 1 h 45 |
| [12.8 Créer une sandbox depuis un checkpoint](#128-créer-une-sandbox-depuis-un-checkpoint) | 2 h |
| [12.9 Supprimer un checkpoint et balayer les restes](#129-supprimer-un-checkpoint-et-balayer-les-restes) | 2 h |
| [12.10 Contrôler un checkpoint et jouer la démo](#1210-contrôler-un-checkpoint-et-jouer-la-démo) | 1 h 15 |

## 12.1 Lire le pool dm-thin sur une sandbox

*1 h ; après 2.8, 10.16, 11.13*

Tu as vu, avec `dmsetup` seul, ce qu’une écriture coûte en blocs du pool, quand ils arrivent, et ce que rend une suppression. Rien n’est écrit dans fire2.

Les tâches suivantes posent un seuil et un ordre d’opérations : sans avoir vu les chiffres, tu les poserais au hasard. Le pool est démarré en `error_if_no_space` et son seuil bas de 2 Gio ne fait que lever un événement, que rien dans le worker n’écoute.

**Avant de commencer, parie.** Tu écris 32 Mio dans la sandbox, puis `sync` dans l’invité. De combien de blocs de 64 Kio le nombre de blocs de données utilisés du pool monte-t-il tout de suite ? Et au bout de quelques dizaines de secondes ? Pourquoi les deux nombres peuvent-ils différer ?

### Le travail

1. Sur la machine du worker d’essai, lis `/etc/fire2/thinpool.conf`, puis lance `dmsetup ls --tree` et `dmsetup status` sur le pool. Repère dans la ligne du pool les blocs de métadonnées, les blocs de données (utilisés/total), le mode et les options.
2. Crée une sandbox et lis `dmsetup table fire2-sb-<id>` et `dmsetup status fire2-sb-<id>` : une table d’une ligne de type `thin`, avec l’identifiant thin du volume.
3. Note les blocs de données utilisés, écris 32 Mio dans la sandbox puis `sync`, note-les tout de suite, attends (boucle bornée) qu’ils montent, et note-les une dernière fois.
4. Supprime la sandbox (la suppression passe par un job : attends quelques secondes) et relève ce que le pool a rendu.

### Où regarder

- [`ansible/roles/fire2_worker/files/fire2-thinpool-up:62-63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L62-L63) : la table du pool : taille de bloc, seuil bas, `error_if_no_space` (le script est dans `deploy/host/` depuis la tâche 11.6 ; ce lien pointe le commit épinglé)
- [`ansible/roles/fire2_worker/defaults/main.yml:119-121`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L119-L121) : taille de bloc (128 secteurs) et seuil bas (32768 blocs)
- [`internal/packages/thin/pool.go:173`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L173) : `RemoveVolume` : le volume part, puis `delete` rend l’identifiant thin au pool

Notions : Volume mince (dm-thin), Copie à l’écriture, Cache de pages, Seuil bas du pool.

### La preuve

```bash
pool=$(f2h '. /etc/fire2/thinpool.conf; echo $POOL_NAME')
used() { f2h "dmsetup status $pool" | awk '{split($6,a,"/"); print a[1]}'; }
echo "== sandbox et écriture de 32 Mio"
id=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2h "dmsetup table fire2-sb-$id"
a=$(used)
f2 run $id 'dd if=/dev/urandom of=/home/user/blob bs=1M count=32 status=none && sync'
m=$(used)
echo "apres_sync_blocs=$((m-a))"
for i in $(seq 1 30); do b=$(used); [ $((b-a)) -ge 400 ] && break; sleep 3; done
echo "ecrits_blocs=$((b-a))"
echo "== suppression"
f2 rm $id; sleep 10
c=$(used)
echo "rendus_blocs=$((b-c))"
```

32 Mio écrits font monter le compteur d’environ 512 blocs de 64 Kio, un peu plus avec le journal, mais pas tout de suite après le `sync`. La suppression en rend à peu près autant. Non vérifié ici : les nombres exacts et le délai d’arrivée des blocs (le noyau de l’hôte le décide).

À faire une fois dans ce terminal : `export API_HOST=localhost:8081`, `export FIRE2_HOTE=<nom ssh du worker d'essai ou local>`, `source ../fire2-roadmap/outils/f2.sh`. Ta machine d’essai est déclarée une fois par `f2 essai` (tâche 1.8), sinon `f2h` refuse. Lance la preuve sur un worker au repos : d’autres sandboxes feraient bouger les compteurs.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] juste après `sync`, presque aucun bloc n’est arrivé dans le pool
- [ ] 32 Mio écrits finissent par consommer au moins 400 blocs du pool
- [ ] aucune erreur de la trousse

<details><summary>Trois indices</summary>

1. La doc du noyau `Documentation/admin-guide/device-mapper/thin-provisioning.rst`, section sur le statut du pool, donne l’ordre des champs de `dmsetup status`.
2. Notion : le cache de pages de l’hôte devant `/dev/mapper/fire2-sb-<id>`, et ce qu’il fait des écritures.
3. Question : à quel moment vois-tu le compteur bouger, et qu’est-ce qui l’a fait bouger ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le compteur du pool ne bouge-t-il pas tout de suite après le `sync` de l’invité, et qu’est-ce que cela change pour un checkpoint pris dans le pool ?

- L’écriture de l’invité arrive d’abord dans le cache de pages de l’hôte devant le volume, pas dans le pool
- Firecracker n’annonce pas la fonction flush au disque par défaut, donc le `sync` de l’invité n’oblige pas l’hôte à vider ce cache
- Un checkpoint créé dans le pool lit le pool : il ne voit pas ce qui est encore dans ce cache

</details>

## 12.2 Refuser un volume quand le pool est presque plein

*1 h 30 ; après 12.1*

Le worker lit l’occupation du pool et refuse de créer un volume quand il reste moins de blocs libres que le seuil bas, ou quand le pool n’est plus en mode lecture-écriture.

Sur un pool plein, `create_snap` réussit encore parce que les métadonnées ont leur propre espace, les sandboxes démarrent, puis leurs écritures échouent dans l’invité (déduction, non éprouvée ici). Rien ne s’y oppose : la capacité du worker ne regarde que le CPU et la mémoire.

### Le travail

1. Écris d’abord, rouges, trois tests dans `internal/packages/thin/pool_test.go`.
   - `TestParsePoolStatus` : lit une ligne de statut du pool (blocs de métadonnées, blocs de données, mode, options).
   - `TestPoolRoomRefuses` : assez de place, juste au seuil, sous le seuil, mode `out_of_data_space`, mode `ro`, `needs_check`.
   - `TestCreateVolumeRefusesUnderLowWater` : la lecture du statut est injectée. Donne à `CreateVolume(id, "dev")` une ligne fabriquée sous le seuil et attends `errors.Is(err, ErrPoolLow)`.
   - Sans pool réel : ce dernier test écrit un `base-dev.env` dans un dossier temporaire, comme `TestLoadPoolAndBase` (sans lui, `CreateVolume` rend `ErrUnknownImage`, 9.5), et appelle `CreateVolume(id, "dev")`.
2. Ajoute à `dm.go` la lecture du statut d’un périphérique (le même appel que `table`, sans le drapeau qui demande la table), et une fonction pure qui découpe la chaîne obtenue.
3. Lis `LOW_WATER_MARK` dans `LoadPool` : la clé est déjà écrite par `thinpool.conf.j2`. Un seul seuil, celui que device-mapper utilise.
4. Fais refuser `CreateVolume` avec `ErrPoolLow` quand le seuil est franchi, avant tout `create_snap` et avant `openControl`.
   - Avant `openControl` : `CreateVolume` charge la base puis ouvre `/dev/mapper/control`, et le test ne doit pas en avoir besoin, sinon il échoue sans root.
   - Injection : le contrôle du seuil reçoit son statut d’une fonction injectée, qui garde son propre accès au contrôleur.
   - Code gRPC recommandé : `ResourceExhausted`, comme `ErrAtCapacity`.
   - `sandboxError` : ajoute `case errors.Is(err, thin.ErrPoolLow)`. `ErrAtCapacity` vient de `sandboxmgr` et `ErrPoolLow` de `thin` : sans ce cas, l’erreur sort brute.
   - Enveloppe : vérifie que `firecrackerVM.Create` et `Manager.Create` renvoient l’erreur enveloppée avec `%w`.
5. Écris `TestParsePoolStatusReal`, qui lit la vraie ligne de statut de ton pool.
   - Entrée : la variable `FIRE2_TEST_POOL_STATUS`, c’est-à-dire la ligne que `dmsetup status` imprime sur ton worker d’essai. Le test journalise `usage: used=N total=M mode=rw`.
   - Sans la variable, il se saute (`t.Skip`), comme `TestPoolCreateRemove` : la CI de 1.5 n’a pas de worker et ne doit pas rougir.
   - La preuve exige le `PASS` et refuse tout `SKIP`.
6. Lis `stepStartSandbox` et écris en une ligne dans `internal/packages/thin/CLAUDE.md` si l’orchestrateur réessaie une création refusée par le worker. Ne change rien à l’orchestrateur ici.

### Où regarder

- [`internal/packages/thin/dm.go:259`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/dm.go#L259) : `table` : l’appel de statut, avec le drapeau qui demande la table
- [`internal/packages/thin/pool.go:55`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L55) : `LoadPool` : les clés lues dans `thinpool.conf`
- [`internal/packages/worker/grpc_client.go:92`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L92) : `sandboxError` : comment une erreur du manager devient un code gRPC
- [`internal/packages/worker/monitoring.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L82) : `computeCapacity` : CPU et mémoire seulement

Notions : Seuil bas du pool, Volume mince (dm-thin).

### La preuve

```bash
export FIRE2_TEST_POOL_STATUS="$(f2h 'dmsetup status "$(. /etc/fire2/thinpool.conf; echo $POOL_NAME)"')"
go test -count=1 -v -run 'TestParsePoolStatus|TestPoolRoomRefuses|TestCreateVolumeRefusesUnderLowWater' ./internal/packages/thin/
```

Les quatre tests passent : le découpage d’une ligne fabriquée, le découpage de la vraie ligne de ton pool (avec son nombre de blocs lu), le refus sous le seuil ou hors du mode lecture-écriture, et le refus de `CreateVolume` lui-même. Non vérifié ici : la ligne exacte que ton noyau imprime, d’où le test sur la vraie.

Depuis un clone de fire2 (n’importe quelle machine) avec la trousse f2 chargée : seule la ligne de statut vient du worker d’essai.

- [ ] le découpage d’une ligne de statut passe
- [ ] la vraie ligne du pool est lue et le total de blocs affiché
- [ ] la vraie ligne du pool passe le test
- [ ] les refus sous le seuil et hors mode lecture-écriture passent, `CreateVolume` compris
- [ ] aucun test en échec ni sauté

<details><summary>Trois indices</summary>

1. `dm.go` : la fonction `table` fait l’appel de statut ; sans le drapeau de table, le noyau renvoie le statut. La doc `thin-provisioning.rst`, section Status, donne les champs.
2. Notion : le seuil bas, et les modes `rw`, `ro` et `out_of_data_space` du pool (noms pris dans la doc du noyau, section Status ; jamais vus ici sur un vrai pool plein).
3. Question : que doit voir un appelant qui réessaie toutes les quelques secondes quand le pool est sous son seuil ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un seuil en blocs libres (celui de `LOW_WATER_MARK`) plutôt qu’un pourcentage, et que protège-t-il : les sandboxes qui tournent déjà ou les nouvelles ?

- Les sandboxes en cours continuent d’écrire et de rompre le partage de blocs : le seuil est leur marge
- Refuser une création ne libère rien : seules la suppression de sandboxes ou celle de checkpoints rendent des blocs
- Le seuil est en blocs, la même unité que celle que device-mapper surveille, donc une seule valeur à régler dans `thinpool.conf`

</details>

## 12.3 Plages d’identifiants et purge du démarrage

*1 h 30 ; à coder seul ; après 12.1*

Les identifiants thin des sandboxes et ceux des checkpoints viennent de deux plages séparées, un checkpoint a un petit fichier de lien sur le worker, et la purge du démarrage ne vise que la plage des sandboxes.

`fire2-thinpool-up` supprime au démarrage tout volume thin d’identifiant supérieur ou égal à 1000, et `createSnapshot` tire ses identifiants dans toute la plage jusqu’à 2^24 : un checkpoint rangé là disparaîtrait au prochain redémarrage de la machine.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

### Le travail

1. Écris d’abord, rouges, `TestCheckpointIDRange` (sans root : les identifiants tirés pour les sandboxes et ceux des checkpoints ne se chevauchent jamais, ni entre eux, ni avec les bases 1 à 999) et `TestPurgeFilter` (donne au filtre de purge les identifiants 5, 999, 1000, 5000 et un identifiant de checkpoint : seuls ceux de la plage des sandboxes sortent).
2. Ajoute la borne de plage à `thinpool.conf.j2` et à `LoadPool`, avec une variable dans `ansible/roles/fire2_worker/defaults/main.yml` (le modèle ne rend la clé que si elle existe) et une valeur par défaut dans `LoadPool` si la clé manque : le fichier déployé ne l’a pas encore. `createSnapshot` ne tire plus que dans la plage des sandboxes.
3. Sors le filtre de `fire2-thinpool-up` dans un petit script qui lit les identifiants sur l’entrée standard et applique la plage (le script du pool est dans `deploy/host/` depuis la tâche 11.6). `TestPurgeFilter` le lance avec `bash`. Fais appeler ce script par `fire2-thinpool-up` : il tourne en `set -euo pipefail`, donc un script absent sur l’hôte l’empêche d’activer le pool au redémarrage, et plus aucune sandbox ne démarre.
4. Garde le lien entre l’identifiant du checkpoint et son identifiant thin dans un petit fichier par checkpoint sous `POOL_DIR` (recommandé : le worker n’a pas de base de données, et `base-NOM.env` fait déjà ainsi depuis l’étape 9). Écris-le avant de toucher au pool : le fichier est le marqueur d’appartenance, comme le dossier d’une sandbox.
5. Ajoute d’abord le nouveau script à la liste `loop` de `ansible/roles/fire2_worker/tasks/thinpool.yml` et à celle de `fire2 install`. Redéploie le worker d’essai par `~/fire2-essai.sh` (1.8 ; l’étape 11 ne remplace pas ta pile d’essai, `fire2 install` n’y sert pas) pour que `/etc/fire2/thinpool.conf` ait la borne : la tâche suivante en a besoin. Non couvert par la preuve.

### Où regarder

- [`internal/packages/thin/pool.go:156`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L156) : `createSnapshot` : le tirage des identifiants thin
- [`ansible/roles/fire2_worker/files/fire2-thinpool-up:50-55`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L50-L55) : la purge du démarrage (lien vers le commit épinglé ; le script est dans `deploy/host/` depuis 11.6)
- [`ansible/roles/fire2_worker/templates/thinpool.conf.j2:13-14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/thinpool.conf.j2#L13-L14) : la plage des sandboxes dans la configuration
- [`internal/packages/runtime/reconcile.go:67-71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/reconcile.go#L67-L71) : le dossier d’une sandbox est le marqueur d’appartenance, créé avant le volume

Notions : Identifiant thin, Checkpoint.

### La preuve

```bash
go test -count=1 -v -run 'TestCheckpointIDRange|TestPurgeFilter' ./internal/packages/thin/
```

Les deux tests passent : les plages ne se chevauchent pas, et le filtre de purge laisse passer les sandboxes et épargne les bases et les checkpoints. Non vérifié ici : le comportement après un vrai redémarrage de la machine.

Dans un clone de fire2, sur n’importe quelle machine (`bash` et `awk` suffisent, pas de root).

- [ ] les plages d’identifiants ne se chevauchent pas
- [ ] la purge n’efface que la plage des sandboxes
- [ ] le package passe en entier
- [ ] aucun test en échec, sauté, ni panique

<details><summary>Trois indices</summary>

1. Où regarder : `createSnapshot` et `thinpool.conf.j2` pour les bornes, et la purge de `fire2-thinpool-up`.
2. Notion : l’identifiant thin est un numéro de 24 bits, et la purge ne regarde que lui.
3. Question : quelle borne protège un checkpoint si quelqu’un règle `FIRST_SANDBOX_ID` plus haut dans la configuration ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Un checkpoint vit dans le pool sous un identifiant thin, sans périphérique. Qu’est-ce qui garantit, après un redémarrage de la machine, que ni lui ni son fichier de lien ne sont perdus, et que fire2 n’en garde pas un qu’il ne connaît plus ?

- Le pool et ses métadonnées sont des fichiers qui survivent, mais la purge du démarrage supprime tout ce qui est dans sa plage : le checkpoint doit être hors de cette plage
- Le fichier de lien est écrit avant l’opération sur le pool : un fichier sans identifiant se supprime sans risque, un identifiant sans fichier serait introuvable
- Les deux plages sont disjointes : aucun tirage au hasard ne peut donner à un checkpoint l’identifiant d’une sandbox

</details>

## 12.4 Figer un volume et le rouvrir

*2 h ; à coder seul ; après 12.3*

Le package `thin` fige le volume d’une sandbox sous un identifiant de checkpoint, rouvre ce checkpoint dans un nouveau volume de sandbox, et le supprime.

`thin` ne sait aujourd’hui que créer un volume depuis une base (`CreateVolume`) et le supprimer (`RemoveVolume`) : rien ne fige un volume qui reçoit encore des écritures. Un checkpoint pris sans précaution ne contient pas ce que l’invité croit avoir écrit.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

### Le travail

1. Écris d’abord, rouge, `TestPoolCheckpointRoundTrip` dans `pool_test.go`, sous la même condition que `TestPoolCreateRemove` (root, pool réel).
   - Écriture : le test écrit un motif connu dans un volume jetable, par un descripteur ordinaire, sans `fsync`. Garde ce descripteur ouvert pendant tout le gel : le fermer avant peut faire vider le cache de pages par le noyau et rendre le test vert pour rien.
   - Déroulé : il fige ce volume, écrit un autre motif dans l’origine, rouvre le checkpoint dans un second volume et relit. Il doit lire le premier motif.
   - Suppression : il supprime ensuite l’origine. Le checkpoint doit rester ouvrable.
   - Journal : il journalise `checkpoint: relu=oui apres_origine_supprimee=oui`.
2. Écris l’opération qui fige, dans une plage de checkpoints de 12.3 et avec son fichier de lien. Les contraintes sont dans la doc du noyau (indices) : liste d’abord les appels que `dm.go` sait faire. Lance le test rouge avant d’écrire l’opération : il doit montrer ce qui manque quand le checkpoint est pris à la légère. Remets en état ce que ton opération a modifié, même en cas d’échec.
3. Écris l’opération qui rouvre : un volume de sandbox (`fire2-sb-<id>`) dont le contenu est celui du checkpoint, que `RemoveVolume` supprime tel quel (vérifie `sandboxThinID`).
4. Écris la suppression d’un checkpoint (identifiant thin, puis fichier de lien), rejouable sans erreur : un checkpoint déjà parti n’est pas une erreur.

### Où regarder

- [`internal/packages/thin/pool.go:156`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L156) : `createSnapshot` : le tirage des identifiants thin
- [`internal/packages/thin/pool.go:211`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L211) : `sandboxThinID` : ce que `RemoveVolume` accepte de supprimer
- [`internal/packages/thin/dm.go:259`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/dm.go#L259) : `table` : un appel au contrôleur device-mapper, à lire avec les autres de `dm.go`
- [`internal/packages/thin/pool_test.go:109`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool_test.go#L109) : `TestPoolCreateRemove` : le modèle d’un test en root sur le pool réel

Notions : Volume mince (dm-thin), Copie à l’écriture, Cache de pages, Checkpoint, Idempotence.

### La preuve

```bash
f2h "cd ${FIRE2_SRC:?exporte FIRE2_SRC, le chemin du clone sur la machine KVM} && export PATH=\$PATH:/usr/local/go/bin && FIRE2_TEST_THINPOOL_CONF=/etc/fire2/thinpool.conf go test -count=1 -v -run 'TestPoolCheckpointRoundTrip' ./internal/packages/thin/ 2>&1"
```

Le test passe : le volume rouvert contient le motif écrit avant le gel, pas celui écrit après, et le checkpoint reste ouvrable quand l’origine est supprimée. Non vérifié ici : le comportement après un redémarrage de la machine.

`FIRE2_HOTE` vise la machine KVM du worker d’essai et `FIRE2_SRC` son clone de fire2 (comme en 9.9). Ton code doit être dans ce clone : pousse puis tire avant chaque essai (sauf si `FIRE2_HOTE=local`). Pool redéployé après 12.3 (borne dans `/etc/fire2/thinpool.conf`). Le test crée et supprime des volumes `test-*` dans le pool réel : worker au repos.

- [ ] le checkpoint refait un volume au contenu d’avant le gel
- [ ] le motif est relu, même origine supprimée
- [ ] le package passe en entier
- [ ] aucun test en échec, sauté, ni panique

<details><summary>Trois indices</summary>

1. Où regarder : `thin-provisioning.rst` dans la doc du noyau, les paragraphes sur les instantanés et ce qu’elle dit d’une origine active.
2. Notion : un cache de pages de l’hôte vit devant chaque périphérique de volume. Un instantané du pool lit quoi ?
3. Question : à quel instant précis le contenu de l’origine est-il celui que tu veux figer, et qui peut encore écrire à cet instant ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Qu’est-ce qui garantit que le volume rouvert contient le motif d’avant le gel et pas celui d’après, et pourquoi supprimer l’origine ne casse-t-il pas le checkpoint ?

- Un instantané dm-thin lit le pool : ce qui est encore dans le cache de pages de l’hôte ou en cours d’écriture ne s’y trouve pas
- L’instant du gel est celui où l’origine ne doit plus changer : ce que l’origine reçoit après n’appartient pas au checkpoint
- Un instantané dm-thin ne dépend pas de son origine : le pool tient le compte des blocs partagés, supprimer l’origine ne casse rien

</details>

## 12.5 Figer le disque d’une sandbox en marche

*2 h ; à coder seul ; après 12.4, 12.2*

Le gestionnaire du worker prend le checkpoint du disque d’une sandbox qui tourne, sans la laisser gelée ni à moitié figée. Un test sur une vraie VM montre que le système de fichiers du checkpoint est propre et qu’un fichier écrit avant y est.

Firecracker n’écrit pas le disque avec `O_DIRECT` (non vérifié ici : ton test rouge le montrera) : ses écritures passent par le cache de pages de l’hôte, que le pool ne voit pas. Le cache de pages de l’invité n’est dans aucun fichier de disque : un checkpoint pris sans précaution manque des écritures que l’invité croit finies.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

### Le travail

1. Écris d’abord, rouge, `TestJailerCheckpointConsistent` (étiquette `jailer_e2e`), près de `TestJailerCreateExecDeleteLoop`.
   - Worker : `fire2-worker` doit être arrêté pendant le test, car son audit de 30 s détruit toute sandbox du dossier qu’il ne suit pas. `f2 e2e` l’arrête, puis le relance.
   - Déroulé : le test crée une sandbox, écrit dans l’invité un fichier de contenu connu, prend le checkpoint et le rouvre dans un volume temporaire.
   - Vérifications : il lance `e2fsck -fn` sur ce volume, relit le fichier avec `debugfs -R cat`, puis vérifie que la sandbox répond encore à un `exec`.
   - Journal : il journalise `checkpoint: fsck_gelee=0 fichier=ok sandbox_repond=oui`.
2. Regarde ce que l’invité sait faire pour empêcher ses propres écritures pendant que l’hôte copie, et vérifie que l’outil existe dans l’image que le test démarre (`FIRECRACKER_IMAGE_DIR`, non vérifié ici). S’il manque, rebâtis l’image (`make image NAME=dev`, tâche 9.3) et relance `~/fire2-essai.sh` (1.8). `Manager.Exec` lance les commandes en root (seuls les processus de fond passent sous `user`, tâche 8.12) : aucune option d’utilisateur à ajouter.
3. Ajoute `Manager.Checkpoint`. Décide qui l’exécute : l’acteur de la sandbox (une commande à la fois) ou l’appelant. `Manager.Exec` appelle la VM sans passer par l’acteur : regarde ce que cela implique pendant le gel.
4. Écris la prise du checkpoint dans l’ordre que ton test rouge justifie. Borne chaque attente, et remets en état ce que tu as modifié même en cas d’échec ou d’annulation du contexte.
5. Ajoute un second cas au test : une sandbox arrêtée par `Manager.Stop` (une coupure de courant), checkpoint, `e2fsck -fn`. Écris en commentaire ce que dit `e2fsck` et pourquoi un checkpoint de sandbox en marche vaut mieux.
6. Branche le refus de la tâche 12.2 : un checkpoint est refusé quand le pool est sous son seuil.

### Où regarder

- [`internal/packages/sandboxmgr/manager.go:266-279`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L266-L279) : `Exec` : l’appel à la VM ne passe pas par l’acteur de la sandbox
- [`internal/packages/sandboxmgr/service.go:125`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/service.go#L125) : `handle` : les commandes de l’acteur (create, stop, remove)
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:355`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L355) : `TestJailerCreateExecDeleteLoop` : le modèle d’un test sur vraie VM
- [`internal/packages/runtime/jail.go:120-121`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L120-L121) : le disque racine entre dans la jail par `mknod`
- [`docs/ARCHITECTURE.md:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : l’environnement que les tests `jailer_e2e` lisent
- [`ansible/roles/fire2_worker/templates/worker.env.j2:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/worker.env.j2#L1) : les variables d’un worker, déployées dans `worker.env`

Notions : Gel d’un système de fichiers, Cache de pages, Journal ext4, Contrôle e2fsck, Checkpoint.

### La preuve

```bash
f2 e2e TestJailerCheckpointConsistent
```

Le test passe. Le système de fichiers du checkpoint est propre (`e2fsck -fn` rend 0), le fichier écrit avant le checkpoint y est, et la sandbox répond encore ensuite. Non vérifié ici : le résultat du cas « sandbox arrêtée », qui dépend de ton noyau.

- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- L’hôte doit avoir `e2fsck` et `debugfs`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le test de cohérence passe sur une vraie VM
- [ ] le checkpoint est propre, le fichier y est, la sandbox répond
- [ ] le package passe en entier
- [ ] aucun test en échec, sauté, ni panique

<details><summary>Trois indices</summary>

1. Où regarder : les pages de manuel des outils util-linux sur les systèmes de fichiers, la doc du noyau sur dm-thin (instantanés, origine active), et le `mknod` du disque dans la jail.
2. Notion : une écriture que l’invité croit finie peut attendre à plusieurs endroits avant d’être dans le pool. Lesquels ?
3. Question : que sait-on d’une écriture quand `sync` a rendu la main dans l’invité ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Quand `sync` a rendu la main dans l’invité, qu’est-ce qui peut encore manquer dans le checkpoint, et où ?

- Ce que l’invité a écrit peut encore être dans son propre cache de pages, que seul l’invité sait vider
- Puis dans le cache de pages de l’hôte devant le volume, que le pool ne voit pas tant qu’il n’est pas vidé
- Une sandbox qui continue d’écrire pendant la copie donne un checkpoint à moitié figé : il faut décider qui peut encore écrire, et jusqu’à quand

</details>

## 12.6 Une table snapshots et sa lecture

*1 h 30*

Une table `snapshots` existe et un `GET /api/snapshots/{id}` relit une ligne : 200 pour son propriétaire, 404 pour un inconnu ou un étranger.

La base ne connaît aujourd’hui que `sandboxes.worker_id` : rien ne dit qu’un disque figé existe, ni sur quel worker, ni quelle image il porte. Sans cette table, l’API ne peut ni relire, ni refuser à un étranger, ni supprimer un checkpoint.

### Le travail

1. Écris d’abord, rouges, `TestSnapshotRepositoryRoundTrip` (étiquette `//go:build integration` en tête de fichier, comme `sandbox/repository_test.go` ; base de test de `internal/testutil/postgres.go` : insère, relit, relit avec un autre propriétaire : introuvable) et `TestGetSnapshotRoute` (sans étiquette, sur le modèle de `http_exec_test.go` : 200 pour le propriétaire, 404 pour un inconnu, 404 pour un étranger).
2. Ajoute la migration `NNN_snapshots.sql` dans `internal/db/migrations/`, avec NNN le plus grand numéro existant plus un.
   - Une table neuve ne prend aucun verrou sur l’existant.
   - Colonnes : identifiant, `id`, `user_id` (`users.id`), `sandbox_id`, `worker_id`, `state` (`creating`, `ready`, `deleting`), `image`, `vcpu_count` et `mem_size_mib` (copiés de la sandbox d’origine), `created_at`.
   - `worker_id` : sans clé étrangère, contrairement à `sandboxes.worker_id`. `DELETE /api/workers/{id}` compte les lignes `snapshots` et refuse en 409 tant qu’il en reste (tâche 16.4).
   - `sandbox_id` : sans clé étrangère non plus, car la ligne doit survivre à sa sandbox.
3. Écris le dépôt `snapshot` (`internal/packages/snapshot/`) sur le modèle de `internal/packages/sandbox/repository_postgres.go` (requêtes `pgx` à la main).
4. Écris `GET /api/snapshots/{id}` (même 404 pour un étranger) et monte-le à côté de `/sandboxes` dans `internal/app/app.go`, derrière le même `RequireAuth`. La réponse porte `id`, `status`, `image`, `vcpu_count` et `mem_size_mib` (`status` vient de la colonne `state` du pas 1).

### Où regarder

- [`internal/packages/sandbox/repository_postgres.go:79`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L79) : `Create` : une requête `pgx` écrite à la main
- [`internal/app/app.go:55-63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L55-L63) : où les routes de `/api` sont montées
- [`internal/db/migrations/008_users_and_sessions.sql:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/db/migrations/008_users_and_sessions.sql#L1) : la table `users` à laquelle `snapshots.user_id` se rattache
- [`internal/packages/orchestrator/http_exec_test.go:26`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L26) : `execSandboxRepo` : un faux dépôt pour tester un handler sans base

Notions : Checkpoint.

### La preuve

```bash
go test -tags integration -count=1 -v -run 'TestSnapshotRepositoryRoundTrip|TestGetSnapshotRoute' ./internal/packages/snapshot/ ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP)|ok|FAIL)'
```

Les deux tests passent, chacun dans son package. La migration passe sur une base neuve, la ligne se relit pour son propriétaire seulement.

Docker tourne (la base de test démarre un Postgres par `testcontainers`). Aucun worker n’est nécessaire.

- [ ] le dépôt écrit et relit une ligne, et refuse un autre propriétaire
- [ ] la route répond 200, 404 inconnu, 404 étranger
- [ ] les deux packages passent
- [ ] aucun test en échec ni sauté

<details><summary>Trois indices</summary>

1. `sandbox/repository_postgres.go` pour le style des requêtes, et `008_users_and_sessions.sql` pour une clé étrangère vers `users`.
2. Notion : un marqueur d’appartenance existe avant la ressource qu’il décrit, comme le dossier d’une sandbox créé avant son volume.
3. Question : que doit répondre `GET` pour une ligne d’un autre utilisateur, et que révèle un 403 qu’un 404 ne révèle pas ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la ligne n’a-t-elle pas de clé étrangère vers `sandboxes`, et pourquoi `state` a-t-il deux valeurs transitoires ?

- Le checkpoint doit survivre à sa sandbox : la démo supprime l’origine avant de créer la copie
- `creating` et `deleting` sont les états où une ligne peut rester coincée si l’orchestrateur tombe : un balayage les reprend (tâche 12.9)
- `image` et les tailles sont copiées pour que la copie décrive le disque rouvert, pas des valeurs par défaut

</details>

## 12.7 L’appel checkpoint de bout en bout

*1 h 45 ; après 12.5, 12.6*

Un appel `POST /api/sandboxes/{id}/checkpoints` fige le disque d’une sandbox en marche sur son worker, écrit la ligne `snapshots` et rend un `snapshot_id`. La sandbox répond encore ensuite.

Le checkpoint est un volume du pool de ce worker : la ligne `snapshots` est la seule trace côté orchestrateur, et l’ordre entre elle et le volume décide ce qu’un échec en route laisse derrière lui.

### Le travail

1. Écris d’abord, rouge, `TestCheckpointSandboxRoute` sur le modèle de `http_exec_test.go` avec un faux worker : 404 pour une sandbox inconnue ou d’un autre utilisateur, 400 si elle ne tourne pas, et pour une sandbox qui tourne une ligne `ready` avec `image`, `vcpu_count` et `mem_size_mib` copiés de la sandbox.
2. Ajoute `CheckpointSandbox` à `proto/worker/v1/worker.proto`, régénère avec `make proto`, puis ajoute la méthode à `WorkerService`, à `WorkerGRPCServer` et à l’interface `SandboxManager`. Étends `FakeVMs` (`test/divergence/fakevms.go`) pour que `go vet -tags integration ./...` compile. Ajoute aussi `CheckpointSandbox` à `Client` (`orchestrator/grpc_client.go`, sur le modèle de `Exec`) et un `CheckpointFunc` à `FakeWorkerServer` (`internal/testutil/fakeworker.go`, sur le modèle de `ExecFunc`) pour le test du handler.
3. Écris le handler : la réponse du `POST` porte `snapshot_id` et `status`. Il écrit en base et appelle le worker ; décide dans quel ordre, et ce que verra le balayage de la tâche 12.9 si l’orchestrateur tombe entre les deux. Donne à l’appel un délai et décide ce que l’API répond s’il est dépassé alors que le worker a fini.
4. Mets la pile d’essai à la version de ta branche par `~/fire2-essai.sh` (1.8 : migrations, worker, API ; le `.env` de 1.7 vise la base d’essai, jamais la production). Ne lance pas `make orchestrator-deploy` : il vise la production. Joue ensuite la preuve.

### Où regarder

- [`internal/packages/orchestrator/http.go:510-560`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L510-L560) : `exec` : le modèle d’un appel qui traverse l’orchestrateur jusqu’au worker
- [`internal/packages/sandbox/repository_postgres.go:79`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L79) : `Create` : une requête `pgx` écrite à la main
- [`internal/packages/worker/sandbox.go:14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L14) : l’interface `SandboxManager` que `FakeVMs` doit aussi tenir
- [`internal/packages/orchestrator/http_exec_test.go:26`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L26) : `execSandboxRepo` : le modèle d’un test de handler

Notions : Checkpoint, Idempotence.

### La preuve

```bash
id=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2 run $id 'echo valeur-12-7 > /home/user/marqueur && sync'
echo "== checkpoint"
rep=$(f2 api POST /api/sandboxes/$id/checkpoints '{}')
echo "$rep"
snap=$(echo "$rep" | grep -v '^http=' | jq -r '.snapshot_id // empty')
echo "== relecture"
rel=$(f2 api GET /api/snapshots/$snap)
echo "$rel"
st=$(echo "$rel" | grep -v '^http=' | jq -r '.status // empty')
echo "statut_relu=$st"
echo "== cas refusés"
f2 api GET /api/snapshots/00000000-0000-0000-0000-000000000000
f2 api POST /api/sandboxes/00000000-0000-0000-0000-000000000000/checkpoints '{}'
echo "== la sandbox répond encore"
f2 run $id 'cat /home/user/marqueur'
echo "== tests"
go test -count=1 -v -run 'TestCheckpointSandboxRoute' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP)|FAIL)'
go test -tags integration -count=1 -run 'TestC1_|TestC3_' ./test/divergence/ 2>&1 | grep -E '^(ok|FAIL|--- FAIL)'
f2 clean
```

Le checkpoint rend un `snapshot_id`, la relecture montre la ligne à l’état `ready`, les deux appels sur des identifiants inconnus répondent 404, la sandbox d’origine répond encore, et le banc de divergence reste vert. Non vérifié ici : le code exact (200 ou 201) de ton choix.

La trousse f2 est chargée, la pile d’essai est à la version de ta branche, migration `snapshots` comprise, Docker tourne pour le banc. Un checkpoint créé ici reste dans le pool jusqu’à la tâche 12.9.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la relecture montre l’état `ready`
- [ ] un identifiant inconnu donne 404, pour la relecture et pour le checkpoint
- [ ] la sandbox d’origine répond encore, non gelée
- [ ] le test du handler passe
- [ ] le banc de divergence reste vert

<details><summary>Trois indices</summary>

1. `sandbox/repository_postgres.go` pour le style des requêtes, et `orchestrator/http.go` autour de `exec` pour un appel qui traverse jusqu’au worker.
2. Notion : une opération du worker qu’on peut rejouer, et ce qu’un balayage sait faire d’une ligne restée en route.
3. Question : l’appel au worker est long et synchrone. Quel délai lui donnes-tu, et que répond l’API s’il est dépassé alors que le worker a fini ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Dans quel ordre le handler écrit-il en base et appelle-t-il le worker, et qu’est-ce qui nettoie si l’orchestrateur tombe entre les deux ?

- Un volume sans ligne en base est invisible pour l’orchestrateur : personne ne sait le supprimer
- Une ligne sans volume se supprime sans risque, si l’opération du worker est rejouable
- Un balayage des lignes `creating` trop vieilles les retire : c’est la tâche 12.9

</details>

## 12.8 Créer une sandbox depuis un checkpoint

*2 h ; après 12.7*

`POST /api/sandboxes` accepte `"from":"<snapshot_id>"` : la sandbox est créée sur le worker qui détient le checkpoint, son disque est celui du checkpoint, et elle est indépendante de l’original.

`stepAssign` saute le choix du worker quand `worker_id` est posé, mais ce saut ne fait pas la transition `scheduling` vers `assigned` : seul `AssignWorker` la fait, avec le contrôle de capacité. Une ligne créée avec `worker_id` resterait en `scheduling` et la sandbox n’arriverait jamais à `running`.

### Le travail

1. Écris d’abord, rouges, dans `create_sandbox_worker_test.go` : `TestCreateFromCheckpointKeepsItsWorker` (une ligne `scheduling` avec `worker_id` passe à `assigned` sur ce worker, sans en choisir un autre) et `TestCreateFromCheckpointWorkerFull` (worker plein : l’échec est `ErrClusterFull`, sans repli sur un autre worker). Le fichier porte déjà `//go:build integration` et demande Docker : la preuve passe `-tags integration`.
2. Passe l’identifiant du checkpoint au worker : champ de `CreateSandboxRequest` dans `worker.proto`, puis `CreateInput`, puis `firecrackerVM.Create`, qui rouvre le checkpoint (tâche 12.4) au lieu de faire un instantané de la base. Fais-le avant d’ouvrir `from` à l’API : ainsi aucun état intermédiaire n’accepte un `from` que le worker ignorerait.
3. Dans `stepAssign`, pour un `worker_id` déjà posé en `scheduling`, appelle `AssignWorker` avec ce worker : le checkpoint n’existe que dans son pool, donc sur `ErrWorkerFull` n’en choisis pas un autre mais finis par `ErrClusterFull`.
4. Ajoute la colonne `sandboxes.source_snapshot_id` (nullable, sans défaut, dans une migration seule, appliquée avec `make sandbox-migrate`) et le champ `from` de `createSandboxRequest`.
   - Dans `createSandbox`, valide `from` : 404 pour un checkpoint inconnu ou d’un autre utilisateur, 409 s’il n’est pas `ready`, 400 si `image` est aussi donnée (recommandé : un checkpoint porte déjà son image).
   - Teste `image` tel que reçu, avant `resolveImage` (9.7) : sinon le `dev` par défaut le remplit toujours et `from` seul répond 400.
   - Crée la ligne avec le `worker_id`, l’`image`, `vcpu_count` et `mem_size_mib` de la ligne `snapshots`.
5. Vérifie qu’une création sans `from` se comporte comme avant : `go test -tags integration ./test/divergence/` reste vert. Déploie sur l’essai (`~/fire2-essai.sh`, jamais `make orchestrator-deploy`) et joue la preuve.

### Où regarder

- [`internal/packages/orchestrator/create_sandbox_worker.go:192-195`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L192-L195) : `stepAssign` saute le choix, et la transition, quand `worker_id` est posé
- [`internal/packages/sandbox/repository_postgres.go:199-204`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L199-L204) : `AssignWorker` : la transition `scheduling` vers `assigned` et le compte de capacité
- [`internal/packages/orchestrator/http.go:62-70`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62-L70) : `createSandboxRequest` : où ajouter `from`
- [`proto/worker/v1/worker.proto:29-38`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L29-L38) : `CreateSandboxRequest` : où ajouter l’identifiant du checkpoint
- [`internal/packages/sandboxmgr/vm.go:309`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L309) : `CreateVolume` : l’endroit où le disque de la VM est choisi

Notions : Checkpoint, Volume mince (dm-thin).

### La preuve

```bash
id=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2 run $id 'echo valeur-12-8 > /home/user/marqueur && sync'
snap=$(f2 api POST /api/sandboxes/$id/checkpoints '{}' | grep -v '^http=' | jq -r '.snapshot_id // empty')
echo "== depuis le checkpoint"
new=$(f2 new "{\"runtime\":\"node\",\"ttl\":600,\"from\":\"$snap\"}")
f2 run $new 'cat /home/user/marqueur'
echo "== indépendance"
f2 run $new 'echo seulement-ici > /home/user/autre; test -e /home/user/autre; echo ecrit=$?'
f2 run $id 'test ! -e /home/user/autre; echo absent=$?'
echo "== cas refusés"
for b in "{\"runtime\":\"node\",\"from\":\"00000000-0000-0000-0000-000000000000\"}" "{\"runtime\":\"node\",\"image\":\"dev\",\"from\":\"$snap\"}"; do
r=$(f2 api POST /api/sandboxes "$b"); echo "$r"
echo "$r" | grep -v '^http=' | jq -r '.id // empty' 2>/dev/null | while read i; do f2 rm $i; done
done
echo "== tests"
go test -tags integration -count=1 -v -run 'TestCreateFromCheckpoint' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP)|FAIL)'
f2 clean
```

La nouvelle sandbox relit le fichier écrit dans l’original avant le checkpoint. Un fichier créé dans la copie existe dans la copie et n’existe pas dans l’original. Un checkpoint inconnu donne 404, `from` avec `image` donne 400. Les deux tests de l’orchestrateur passent. Non vérifié ici : le 400 est la recommandation de la tâche, pas une contrainte de l’API.

Docker tourne (les tests de l’orchestrateur démarrent un Postgres). Pile d’essai à la version de ta branche, migration de `source_snapshot_id` comprise ; trousse f2 chargée. Les checkpoints créés ici restent dans le pool jusqu’à la tâche 12.9.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la copie contient le fichier d’avant le checkpoint
- [ ] l’écriture dans la copie a réussi et n’apparaît pas dans l’original
- [ ] un checkpoint inconnu donne 404
- [ ] `from` avec `image` donne 400
- [ ] les tests de l’assignation passent, worker plein compris

<details><summary>Trois indices</summary>

1. `create_sandbox_worker.go` autour de la ligne 192 : ce que le saut laisse en `scheduling`, et `AssignWorker` dans `repository_postgres.go`.
2. Notion : un instantané dm-thin ne dépend pas de son origine (voir le commentaire de `fire2-thinpool-import-base`, ligne 57), donc l’original peut disparaître.
3. Question : que se passe-t-il si la ligne `snapshots` dit `ready` mais que le worker a perdu le fichier de lien du checkpoint ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la sandbox créée depuis un checkpoint doit-elle aller sur le worker qui l’a pris, et que répond l’API si ce worker est plein ou perdu ?

- Le checkpoint est un volume du pool local de ce worker : un autre worker n’a rien à rouvrir
- `stepAssign` passe par `AssignWorker` pour ce worker : la transition et le contrôle de capacité restent ceux de la base, et un worker plein finit en `ErrClusterFull`, pas sur un autre worker
- Copier un checkpoint vers un autre worker est un autre chantier (la flotte), pas celui-ci

</details>

## 12.9 Supprimer un checkpoint et balayer les restes

*2 h ; à coder seul ; après 12.8*

`DELETE /api/snapshots/{id}` supprime le checkpoint sur son worker. Une ligne `creating` ou `deleting` restée en route est balayée. Supprimer la sandbox d’origine ne casse aucun checkpoint.

Avec 12.7 et 12.8, un checkpoint ne se supprime qu’à la main, et un échec entre l’appel du worker et l’écriture de la ligne laisse une ligne `creating` pour toujours. Une sandbox a un balayage périodique (`reap_sandbox.go`) et un nettoyage (`CleanupSandboxWorker`) : un checkpoint doit avoir les mêmes.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

### Le travail

1. Écris d’abord, rouges, deux scénarios du banc de divergence (`test/divergence/scenarios_*_test.go`, noms en `TestS1_` et `TestS2_`) : `TestS1_CreatingRowWithLostResponseIsSwept` (l’orchestrateur écrit la ligne `creating`, le worker perd la réponse, la ligne doit disparaître avec le checkpoint du faux worker) et `TestS2_DeletingRowIsSwept` (le worker ne répond pas au `DELETE`). Ajoute à `FakeVMs` et à `SimWorker` de quoi perdre une réponse et lister leurs checkpoints.
2. Ajoute au worker `RemoveCheckpoint` (gRPC, rejouable : un checkpoint déjà parti n’est pas une erreur), appuyé sur la suppression de 12.4.
3. Écris `DELETE /api/snapshots/{id}` : ligne `deleting`, appel du worker, ligne supprimée, réponse 202. Teste-le avec `TestDeleteSnapshotRoute`, sur le modèle de `http_exec_test.go`.
4. Écris le balayage périodique des lignes `creating` ou `deleting` plus vieilles que quelques minutes, sur le modèle de `reap_sandbox.go` : il rejoue la suppression côté worker, puis supprime la ligne. Enregistre-le là où `ReapSandboxWorker` l’est (`internal/app/orchestrator.go`). Donne-lui son âge minimal dans `app.Config` (valeur par défaut de plusieurs minutes), réglé court dans `test/divergence/cluster.go` comme `sandboxReaperInterval`, sinon les scénarios attendent des minutes ; l’intervalle peut réutiliser `SandboxReaperInterval`.
5. Relance les deux scénarios : ils doivent passer au vert.

### Où regarder

- [`internal/packages/orchestrator/reap_sandbox.go:14-30`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/reap_sandbox.go#L14-L30) : le réapeur de sandboxes : le modèle du balayage
- [`internal/packages/orchestrator/cleanup_sandbox_worker.go:33`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/cleanup_sandbox_worker.go#L33) : `Work` : un nettoyage qui rejoue l’appel du worker
- [`test/divergence/CLAUDE.md:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L1) : la méthode du banc : un scénario rouge qui reste rouge tant que le trou existe
- [`internal/app/orchestrator.go:36`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L36) : où le worker du balayage des sandboxes est enregistré
- [`internal/packages/orchestrator/http_exec_test.go:26`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L26) : `execSandboxRepo` : le modèle d’un test de handler

Notions : Checkpoint, Idempotence, Volume mince (dm-thin).

### La preuve

```bash
go test -tags integration -count=1 -v -run 'TestS[12]_' ./test/divergence/ 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP)|ok|FAIL)'
go test -count=1 -v -run 'TestDeleteSnapshotRoute' ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP)|ok|FAIL)'
```

Les deux scénarios `TestS1_` et `TestS2_` passent : les lignes bloquées disparaissent avec leur checkpoint, sans qu’on touche à la base. Le handler `DELETE` répond 202 et appelle le worker. Non vérifié ici : le comportement sur un vrai pool, joué à la tâche suivante.

Docker tourne (un Postgres par scénario). Pas de worker réel : le banc de divergence remplace Firecracker.

- [ ] les deux lignes bloquées sont balayées
- [ ] le handler `DELETE` passe
- [ ] le banc et l’orchestrateur passent
- [ ] aucun test en échec ni sauté

<details><summary>Trois indices</summary>

1. Où regarder : `test/divergence/CLAUDE.md` (la méthode du scénario rouge et `gap`) et `reap_sandbox.go`, un balayage périodique à copier.
2. Notion : rendre la suppression rejouable. Supprimer un volume déjà parti ne doit pas être une erreur.
3. Question : combien de temps une ligne `creating` peut-elle légitimement durer, et que casse un balayage trop pressé ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Quelle ligne reste en base après un `kill -9` du worker en plein `DELETE`, et qui la reprend ?

- La ligne `deleting` : elle a été écrite avant l’appel du worker
- Le balayage la rejoue côté worker puis la supprime
- Sans suppression rejouable, un checkpoint déjà parti ferait boucler le balayage : l’opération doit réussir une deuxième fois

</details>

## 12.10 Contrôler un checkpoint et jouer la démo

*1 h 15 ; démo de l’étape ; à coder seul ; après 12.9*

Un script du worker rouvre un checkpoint dans un volume jetable et dit s’il est propre. La démo de l’étape passe : checkpoint après `npm ci`, copie avec `node_modules`, suppression sans reste, pool compris.

Sans ce script, rien ne montre que le checkpoint est sain ni que ses blocs sont rendus : l’inventaire de `f2 inv` ne lit pas le pool (`_F2_INVENTAIRE`), et un checkpoint supprimé de la base peut rester dans le pool.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**La démo.** Dans une sandbox avec réseau, `npm ci`, puis un checkpoint, puis la sandbox d’origine est supprimée. Une nouvelle sandbox créée depuis le checkpoint a déjà `node_modules`, le contrôle `e2fsck` du checkpoint est propre, et après suppression de tout, `residu=0`.

### Le travail

1. Écris `fire2-thinpool-fsck <snapshot_id>` dans le dossier des scripts du pool (`deploy/host/`, depuis la tâche 11.6) : il rouvre le checkpoint dans un volume jetable, lance `e2fsck -fn`, retire le volume, et imprime `fsck=propre` ou `fsck=erreurs`, et `checkpoint=absent` quand le fichier de lien ou l’identifiant thin n’existe plus.
2. Pose-le avec les autres scripts du pool : ajoute-le à la liste `loop` de `ansible/roles/fire2_worker/tasks/thinpool.yml`, que ton worker d’essai lit, et à celle de `fire2 install` (étape 11 ; non vérifié ici : où elle se trouve). Redéploie le worker d’essai par `~/fire2-essai.sh`.
3. Joue la démo ci-dessous, et note combien de blocs le pool a rendus.
4. Relance les scénarios `TestS1_` et `TestS2_` de la tâche 12.9 : ils doivent rester verts.

### Où regarder

- [`ansible/roles/fire2_worker/tasks/thinpool.yml:46-47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/thinpool.yml#L46-L47) : la liste des scripts du pool installés dans `/usr/local/sbin`
- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:57-59`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L57-L59) : un instantané dm-thin ne dépend pas de son origine
- [`test/divergence/CLAUDE.md:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L1) : la méthode du banc : un scénario rouge qui reste rouge tant que le trou existe

Notions : Checkpoint, Contrôle e2fsck, Volume mince (dm-thin).

### La preuve

```bash
export F2_DELAI=240
pool=$(f2h '. /etc/fire2/thinpool.conf; echo $POOL_NAME')
used() { f2h "dmsetup status $pool" | awk '{split($6,a,"/"); print a[1]}'; }
f2 inv avant >/dev/null
p0=$(used)
id=$(f2 new '{"runtime":"node","image":"dev","network":"internet","ttl":900}')
echo "== npm ci dans la sandbox d'origine"
f2 run $id 'mkdir -p /home/user/app && cd /home/user/app && npm init -y >/dev/null && npm install --silent is-number && rm -rf node_modules && npm ci --silent && ls node_modules'
snap=$(f2 api POST /api/sandboxes/$id/checkpoints '{}' | grep -v '^http=' | jq -r '.snapshot_id // empty')
f2 rm $id; sleep 10
echo "== sandbox créée depuis le checkpoint, origine supprimée"
out=$(f2 ms f2 new "{\"runtime\":\"node\",\"ttl\":900,\"from\":\"$snap\"}")
new=$(echo "$out" | sed -n 1p)
echo "creation_depuis_checkpoint_ms=$(echo "$out" | sed -n 's/^ms=//p')"
echo "node_modules_dans_la_copie=$(f2 run $new 'ls /home/user/app/node_modules' | grep -c '^is-number$')"
echo "== e2fsck du checkpoint"
f2h "fire2-thinpool-fsck $snap"
echo "== suppression"
f2 api DELETE /api/snapshots/$snap
for i in $(seq 1 15); do f2h "fire2-thinpool-fsck $snap" | grep -q '^checkpoint=absent$' && break; sleep 2; done
f2h "fire2-thinpool-fsck $snap"
f2 clean
p1=$(used)
echo "pool_blocs_en_trop=$((p1-p0))"
f2 inv apres
```

La copie a `node_modules` sans avoir relancé `npm ci`. `e2fsck` du checkpoint est propre. Après `DELETE`, le script ne retrouve plus le checkpoint, le pool a rendu ses blocs à quelques blocs près, et `f2 inv apres` conclut `residu=0`. Non vérifié ici : la durée de création et le seuil de 64 blocs, à ajuster sur ta mesure.

Orchestrateur et worker d’essai redéployés avec ta branche (script `fire2-thinpool-fsck` installé), trousse f2 chargée, réseau de sortie disponible (étape 7). Le pool du worker d’essai est au repos : d’autres sandboxes feraient bouger son compteur.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la copie a déjà `node_modules`, origine supprimée
- [ ] le système de fichiers du checkpoint est propre
- [ ] après la suppression le checkpoint n’existe plus sur le worker
- [ ] le pool a rendu les blocs du checkpoint
- [ ] rien n’est resté sur le worker

<details><summary>Trois indices</summary>

1. Où regarder : `fire2-thinpool-import-base` pour un script du pool qui crée et retire un volume, et `tasks/thinpool.yml` pour la liste des scripts installés.
2. Notion : rendre la suppression rejouable, et lire le pool lui-même plutôt que le fichier de lien pour savoir si un checkpoint existe.
3. Question : quelle ligne reste en base après un `kill -9` du worker en plein `DELETE`, et qui la reprend ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Supprimer la sandbox d’origine avant de créer la copie ne casse pas le checkpoint. Pourquoi, et quelle référence faut-il quand même tenir entre le checkpoint, la base et les sandboxes créées depuis lui ?

- Un instantané dm-thin ne dépend pas de son origine : le pool tient lui-même le compte des blocs partagés (non vérifié ici)
- Une sandbox créée depuis un checkpoint n’en a plus besoin une fois son volume créé : supprimer le checkpoint n’abîme pas la copie (déduction, non essayée ici)
- La seule référence à tenir est celle de l’orchestrateur : la ligne `snapshots` (propriétaire, worker) et le fichier de lien du worker, que le nettoyage balaie ensemble

</details>

## Les mots de cette étape

- **Cache de pages** : Mémoire où le noyau garde les écritures avant de les envoyer au disque. Il y en a un dans la VM, et un sur l’hôte devant le périphérique de chaque volume.
- **Checkpoint** : Dans fire2, copie du disque d’une sandbox à un instant donné, gardée dans le pool du worker. Sans mémoire : une sandbox créée depuis un checkpoint démarre à froid sur ce disque.
- **Contrôle e2fsck** : `e2fsck -fn` vérifie un système de fichiers ext4 sans rien écrire (`-n`), même s’il se dit propre (`-f`). Le code de sortie 0 veut dire aucune erreur.
- **Copie à l’écriture** : Deux volumes partagent un bloc tant que personne n’y écrit. À la première écriture dans un bloc partagé, le noyau en fait d’abord une copie (64 Kio dans le pool de fire2), puis applique l’écriture.
- **Gel d’un système de fichiers** : Un système de fichiers monté peut être mis en pause : un processus qui veut y écrire attend le dégel. Cherche l’outil dans les pages de manuel citées en indice.
- **Idempotence** : Appliquer une opération deux fois donne le même état qu’une fois, sans effet en double. Une installation lit l’état à chaque étape, donc on la relance après une panne ; supprimer ce qui est déjà supprimé n’est pas une erreur. Pour un appel d’API, le client choisit une clé, le serveur la retient et rend le résultat de la première fois.
- **Identifiant thin** : Numéro de 24 bits d’un volume dans le pool. fire2 réserve 1 à 999 aux volumes de base, tire ceux des sandboxes à partir de 1000, et `fire2-thinpool-up` supprime au démarrage tout identifiant supérieur ou égal à 1000.
- **Journal ext4** : Zone où ext4 note ses changements avant de les appliquer. Après une coupure de courant, le noyau le rejoue au montage ; un contrôle en lecture seule ne le rejoue pas et le signale (non vérifié ici : le texte exact du message).
- **Seuil bas du pool** : Nombre de blocs libres sous lequel device-mapper lève un événement (`LOW_WATER_MARK`, 32768 blocs soit 2 Gio dans la configuration Ansible). À la lecture du code, rien dans le worker n’écoute cet événement.
- **Volume mince (dm-thin)** : Module du noyau (device-mapper) qui découpe un pool de blocs en volumes. Un volume n’occupe de la place que là où on a écrit, et il peut être un instantané d’un autre : les deux partagent leurs blocs jusqu’à la première écriture. fire2 sert un volume par sandbox. ([source](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html))
