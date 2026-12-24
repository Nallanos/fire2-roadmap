<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 9. Une image de dev et des tailles

[Feuille de route](../ROADMAP.md#étape-9-une-image-de-dev-et-des-tailles) · [avant : 8. Processus de fond et sortie par curseur](08-fond.md) · [après : 10. Des fichiers, et aucun secret dans la VM](10-fichiers.md)

Le champ `image` est lu par l’API puis jeté : `worker/sandbox.go:27` ne le passe pas au gestionnaire, et le pool ne garde qu’un volume de base. Une sandbox refuse aussi tout ce qui dépasse 1 vCPU (cœur de processeur virtuel) et 256 Mio (`monitoring.go:69`), et l’image n’a ni git ni node d’après la recherche (non vérifié sur l’image réellement déployée). Avec le réseau de l’étape 7, c’est ce qui sépare « la VM répond » de « on y clone et teste un vrai dépôt ». Le placement selon la taille (9.12) et le refus `422` (9.13) sont en option : ils servent quand les workers du parc n’ont pas la même taille.

**À la fin** : fire2 démarre une sandbox de 2 vCPU et 1 Gio sur une image de dev nommée, et son worker refuse vite une sandbox trop grosse pour lui.

**Si tu t’arrêtes ici** : Après 9.8, des sandboxes démarrent sur une image outillée choisie par son nom, encore limitées à 1 vCPU et 256 Mio ; après 9.11, le worker compte ses tailles en cœurs et en mémoire et refuse vite ce qui ne tient pas.

| Tâche | Durée |
|---|---|
| [9.1 Lister les outils qui manquent dans l’image](#91-lister-les-outils-qui-manquent-dans-limage) | 1 h |
| [9.2 Écrire la recette de l’image dev et la construire](#92-écrire-la-recette-de-limage-dev-et-la-construire) | 1 h 30 |
| [9.3 Poser l’agent, le sha256 et la cible make image](#93-poser-lagent-le-sha256-et-la-cible-make-image) | 1 h 15 |
| [9.4 Démarrer une sandbox sur l’image dev](#94-démarrer-une-sandbox-sur-limage-dev) | 1 h 30 |
| [9.5 Nommer les images dans le pool (Go)](#95-nommer-les-images-dans-le-pool-go) | 1 h 15 |
| [9.6 Importer chaque image sous son nom](#96-importer-chaque-image-sous-son-nom) | 1 h 30 |
| [9.7 Valider le nom de l’image dans l’API](#97-valider-le-nom-de-limage-dans-lapi) | 1 h 15 |
| [9.8 Faire démarrer la VM sur l’image demandée](#98-faire-démarrer-la-vm-sur-limage-demandée) | 1 h 15 |
| [9.9 Démarrer des invités de 2 vCPU et 2 Gio](#99-démarrer-des-invités-de-2-vcpu-et-2-gio) | 1 h 45 |
| [9.10 Écrire le paquet capacity, lever la borne](#910-écrire-le-paquet-capacity-lever-la-borne) | 1 h 15 |
| [9.11 Compter le budget dans le Manager](#911-compter-le-budget-dans-le-manager) | 1 h 45 |
| [9.12 Placer une sandbox selon sa taille](#912-placer-une-sandbox-selon-sa-taille) | 1 h 45 |
| [9.13 Refuser clairement ce qu’aucun worker ne tient](#913-refuser-clairement-ce-quaucun-worker-ne-tient) | 1 h 30 |
| [9.14 Démo : cloner et tester Express en 2 vCPU](#914-démo--cloner-et-tester-express-en-2-vcpu) | 1 h 15 |

## 9.1 Lister les outils qui manquent dans l’image

*1 h ; après 7.9*

`rootfs/check-image.sh IMAGE [LISTE]` lit une image ext4 sans la monter, dit pour chaque outil de `rootfs/images/dev/tools.txt` s’il est présent, et sort en erreur s’il en manque un.

Rien ne dit aujourd’hui ce que contient l’image : elle vient de `FIRECRACKER_ROOTFS_URL`, une variable d’environnement hors du dépôt, et la recherche déduit seulement qu’elle n’a ni git, ni node. Une liste vérifiable donne le test rouge de la tâche suivante et reste ensuite comme garde.

**Avant de commencer, parie.** Parie avant de lancer : sur ton image actuelle, combien des 12 outils de la liste manquent, et lesquels de curl, python3 et ca-certificates sont déjà là ?

### Le travail

1. Crée `rootfs/images/dev/tools.txt` : une ligne par outil, `nom chemin [chemin…]`, pour git, curl, python3, pip3, node, npm, gcc, make, rg, jq, gh et le bundle de certificats (`ca-certificates /etc/ssl/certs/ca-certificates.crt`).
2. Donne plusieurs chemins aux outils qui changent d’endroit selon l’installation (`node /usr/local/bin/node /usr/bin/node`) : l’outil compte comme présent si l’un des chemins existe.
3. Écris `rootfs/check-image.sh` sur le modèle des contrôles de `install-agent.sh` : `debugfs -R "stat CHEMIN"` puis un `grep` sur `Type:`, sans root ni montage ; une ligne `present NOM CHEMIN` ou `absent NOM` par outil.
4. Termine par `manquants=N` et sors avec le code 1 si N n’est pas zéro ; une liste introuvable ou une image illisible sort avec le code 2.
5. Lance-le sur `dist/rootfs.ext4` : la liste des absents est le cahier des charges de la tâche suivante.

### Où regarder

- [`rootfs/install-agent.sh:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L75) : la façon d’interroger l’image avec `debugfs -R stat` puis `grep Type:`
- [`rootfs/install-agent.sh:119`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L119) : lire la destination d’un lien symbolique avec debugfs
- [`ansible/group_vars/workers.yml:23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/workers.yml#L23) : l’image de production vient d’une variable d’environnement, pas du dépôt

Notions : Rootfs (image disque racine), debugfs.

### La preuve

```bash
echo "== image actuelle"
rootfs/check-image.sh dist/rootfs.ext4 rootfs/images/dev/tools.txt
echo "== contre-épreuve : un outil inventé"
t=$(mktemp)
printf 'agent /usr/local/bin/fire2-agent\nfantome /usr/bin/fire2-fantome\n' >"$t"
rootfs/check-image.sh dist/rootfs.ext4 "$t"; code=$?
[ "$code" -eq 1 ] && echo "sortie_en_erreur_si_manque=oui"
rm -f "$t"
```

La première partie liste les 12 outils, présents ou absents, puis `manquants=N`. La seconde montre l’agent présent, l’outil inventé absent, `manquants=1` et le code de sortie non nul.

`dist/rootfs.ext4` existe (`make rootfs ROOTFS_BASE=<ta base>`, voir le README) et e2fsprogs est installé.

- [ ] L’agent de fire2 est vu dans l’image
- [ ] L’outil inventé est signalé absent
- [ ] Un manque donne un code de sortie non nul
- [ ] Les 12 outils et les 2 de la contre-épreuve sont examinés
- [ ] Aucune erreur de debugfs ou de shell n’est affichée

<details><summary>Trois indices</summary>

1. Lis les lignes 75 et 119 de `rootfs/install-agent.sh` : elles montrent comment interroger l’image sans la monter.
2. debugfs lit un système de fichiers ext4 comme un fichier ordinaire ; sa commande `stat` imprime une ligne `Type:` (regular, symlink, directory).
3. Que doit répondre le script pour un outil dont un seul des deux chemins existe, et pour un chemin qui est un lien cassé ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi contrôler l’image avec debugfs plutôt qu’en démarrant une VM pour lancer `git --version` ?

- Sans root ni KVM : le contrôle tourne sur n’importe quelle machine, et plus tard en CI.
- Il prend quelques secondes et échoue avant tout déploiement.
- Il ne voit pas ce qui casse à l’exécution (bibliothèque manquante, PATH) : la tâche 9.4 le vérifie dans une VM.
- Un lien symbolique cassé a un `Type: symlink` : dis ce que ton script en fait.

</details>

## 9.2 Écrire la recette de l’image dev et la construire

*1 h 30 ; après 9.1*

`rootfs/build-image.sh dev` construit une image de base de 8 Gio, `dist/images/dev.base.ext4`, depuis une recette du dépôt : Ubuntu 24.04 avec git, python3, node, build-essential, ripgrep, jq et gh, et `check-image.sh` n’y trouve aucun outil manquant. Il faut Docker, `sudo` (ou `fakeroot`) et 10 Gio libres sur la machine de build.

Sans recette dans le dépôt, l’image n’existe que chez celui qui l’a construite, et la base de Firecracker que le README suggère est reconstruite chaque semaine (recherche 62 §4.3) : deux constructions donnent deux images. La recette et ses versions épinglées rendent l’image refaisable ; l’agent, le sha256 et la cible `make image` viennent en 9.3.

**Avant de commencer, parie.** Avant de construire : combien de Mio le fichier `dev.base.ext4`, annoncé à 8192 Mio, occupe-t-il vraiment sur ton disque (`du -m`) ?

### Le travail

1. Écris `rootfs/images/dev/Dockerfile` : `FROM ubuntu:24.04` épinglé par digest (relève-le avec `docker buildx imagetools inspect ubuntu:24.04`), puis `apt-get install --no-install-recommends` des paquets de `tools.txt`, plus `systemd` (`install-agent.sh` écrit sous `/etc/systemd/system`, non essayé sans) et `iproute2`, et `rm -rf /var/lib/apt/lists/*` à la fin.
2. Installe Node par le tarball officiel : `ARG NODE_VERSION` et `ARG NODE_SHA256` (lus sur nodejs.org, version LTS en cours), `sha256sum -c`, extraction sous `/usr/local`, que le `PATH` fixe de l’agent contient.
3. Écris `/etc/hosts` dans `rootfs/build-image.sh`, juste après l’extraction de l’export, et non dans le Dockerfile.
   - Pourquoi pas le Dockerfile : Docker monte son propre `/etc/hosts` pendant un `RUN`, et `docker export` le rend vide [non vérifié ici].
   - Ligne à ajouter après `docker export "$cid" | sudo tar -x -C "$dir"` (pas suivant) : `echo "127.0.0.1 localhost" | sudo tee "$dir/etc/hosts" >/dev/null`.
   - `/etc/resolv.conf` : ne mets rien, l’agent l’écrit à chaque démarrage et remplace un lien mort (tâche 7.6).
   - `/etc/fire2-image` : garde `echo dev > /etc/fire2-image` dans le Dockerfile. C’est un fichier ordinaire, il est conservé, et 9.8 s’en sert pour voir, depuis la VM, sur quelle image elle a démarré.
4. Écris `rootfs/build-image.sh NOM [TAILLE_MIB]` (8192 par défaut) : `docker build`, `docker create`, puis `docker export "$cid" | sudo tar -x -C "$dir"`, `truncate -s` du fichier `dist/images/NOM.base.ext4` et `sudo mke2fs -t ext4 -d "$dir" -L rootfs "$fichier"` (les fichiers restent à root), `sudo chown` du fichier final. `fakeroot` à la place de `sudo` seulement si tu n’as pas sudo (non essayé ici). L’agent n’est pas encore dedans : c’est 9.3.

### Où regarder

- [`cmd/agent/init.go:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L90) : le PATH fixe de l’agent : `/usr/local/bin` y est
- [`cmd/agent/init.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L69) : `/tmp` est un tmpfs, donc de la RAM de l’invité : clone et cache npm vont dans `/home/user`

Notions : Image OCI (conteneur), Rootfs (image disque racine), Fichier creux (sparse).

### La preuve

```bash
rootfs/build-image.sh dev 2>&1 | tail -n 2
echo "== contenu"
rootfs/check-image.sh dist/images/dev.base.ext4 rootfs/images/dev/tools.txt | tail -n 4
echo "== /etc/hosts"
h=$(debugfs -R "cat /etc/hosts" dist/images/dev.base.ext4 2>/dev/null | grep -Ec '^127\.0\.0\.1[[:space:]]+localhost')
[ "$h" -ge 1 ] && echo "hosts_ok=oui"
echo "occupe_mib=$(du -m dist/images/dev.base.ext4 | cut -f1)"
```

Aucun outil ne manque, `/etc/hosts` nomme `localhost`, et le fichier occupe bien moins que ses 8 Gio annoncés.

Docker (ou podman) tourne sur ta machine, `sudo` marche sans mot de passe, 10 Gio sont libres, et `rootfs/images/dev/tools.txt` existe (tâche 9.1).

- [ ] Aucun outil ne manque dans l’image construite
- [ ] `/etc/hosts` connaît localhost
- [ ] Le fichier est creux (il occupe moins de 6 Gio)

<details><summary>Trois indices</summary>

1. Lis l’en-tête de `rootfs/install-agent.sh` : il dit ce qu’il attend de la base ; ta recette fournit le reste.
2. `docker export` rend l’arbre de fichiers d’un conteneur sans noyau, sans init et avec `/etc/hosts` vide ; `mke2fs -d` copie un dossier dans un fichier ext4 sans le monter.
3. Qui possède les fichiers du dossier exporté, toi ou root, et que devient `sudo` si c’est toi ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

`docker export` rend un arbre de fichiers : que lui manque-t-il pour démarrer dans Firecracker, et dans quel script réécrit-on `/etc/hosts` ?

- Pas de noyau ni d’init : le noyau vient de Firecracker, `systemd` est installé par la recette pour `install-agent.sh`.
- `/etc/hosts` et `/etc/resolv.conf` sont des fichiers que Docker monte à l’exécution : l’export les laisse vides, `build-image.sh` réécrit `/etc/hosts` après l’extraction (un `RUN` du Dockerfile n’y survit pas).
- `mke2fs -d` copie le dossier sans le monter : les propriétaires viennent du `tar` extrait avec `sudo`.

</details>

## 9.3 Poser l’agent, le sha256 et la cible make image

*1 h 15 ; après 9.2*

`make image NAME=dev` construit `dist/images/dev.ext4` : la base de 9.2 avec l’agent de fire2, sans clé SSH d’hôte, un sha256 et un manifeste à côté.

Une image sans somme ni manifeste ne se vérifie pas : le sha256 et le manifeste (digest d’Ubuntu, version de Node, commit) disent quelle recette a produit quel fichier. `install-agent.sh` retire aussi les clés d’hôte SSH que toutes les VM partageraient.

**Avant de commencer, parie.** Avant de lancer `install-agent.sh` : la copie `dev.ext4` occupera-t-elle autant que `dev.base.ext4`, ou davantage ?

### Le travail

1. Dans `rootfs/build-image.sh`, après la base, lance `rootfs/install-agent.sh dist/images/NOM.base.ext4 dist/agent dist/images/NOM.ext4` (`make agent` produit `dist/agent`) : il copie la base avec `cp --sparse=always` et écrit l’agent par debugfs, sans root.
2. Écris `dist/images/NOM.ext4.sha256` depuis le dossier `dist/images` (nom de fichier relatif, pour que `sha256sum -c` marche sur place) et `dist/images/NOM.manifest` : digest d’Ubuntu, version de Node, commit de fire2, taille.
3. Ajoute la cible `image: agent` au `Makefile`, à côté de `rootfs`, et vérifie avec `rootfs/check-image.sh` que `manquants=0`.

### Où regarder

- [`rootfs/install-agent.sh:67`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L67) : copie de la base avec `cp --sparse=always`, puis écritures par debugfs
- [`rootfs/install-agent.sh:136`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L136) : le `e2fsck -fn` final que l’image doit passer
- [`Makefile:126`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L126) : la cible `rootfs` à côté de laquelle poser `image`

Notions : debugfs, Fichier creux (sparse).

### La preuve

```bash
make image NAME=dev 2>&1 | tail -n 2
echo "== somme"
( cd dist/images && sha256sum -c dev.ext4.sha256 )
echo "== système de fichiers"
e2fsck -fn dist/images/dev.ext4 >/dev/null 2>&1 && echo "fsck_propre=oui"
echo "== ce qui ne doit pas être là, ce qui doit y être"
a=$(debugfs -R "stat /etc/ssh/ssh_host_ed25519_key" dist/images/dev.ext4 2>/dev/null | grep -c 'Type:')
h=$(debugfs -R "cat /etc/hosts" dist/images/dev.ext4 2>/dev/null | grep -Ec '^127\.0\.0\.1[[:space:]]+localhost')
[ "$a" = 0 ] && [ "$h" -ge 1 ] && echo "image_saine=oui"
debugfs -R "cat /usr/local/bin/fire2-agent" dist/images/dev.ext4 2>/dev/null | cmp -s - dist/agent && echo "agent_present=oui"
rootfs/check-image.sh dist/images/dev.ext4 rootfs/images/dev/tools.txt | tail -n 1
echo "occupe_mib=$(du -m dist/images/dev.ext4 | cut -f1)"
```

Le sha256 est confirmé, le système de fichiers est propre, la clé d’hôte SSH est absente, `/etc/hosts` nomme `localhost`, l’agent de `dist/agent` est dans l’image et aucun outil de la liste ne manque. Le fichier occupe bien moins que ses 8 Gio annoncés.

`rootfs/build-image.sh dev` a produit `dist/images/dev.base.ext4` (tâche 9.2) et `make agent` marche.

- [ ] Le sha256 écrit correspond au fichier
- [ ] Le système de fichiers est propre
- [ ] Pas de clé d’hôte SSH, `/etc/hosts` connaît localhost
- [ ] L’agent de fire2 est dans l’image
- [ ] Aucun outil ne manque
- [ ] Le fichier est creux (il occupe moins de 6 Gio)

<details><summary>Trois indices</summary>

1. Lis l’en-tête de `rootfs/install-agent.sh` : trois arguments, la base, l’agent, la sortie.
2. `sha256sum` écrit le chemin qu’on lui donne : lance-le depuis `dist/images` pour que `-c` marche sur place.
3. `cp --sparse=always` garde le fichier creux : compare `du -m` de la base et de l’image.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

L’image est notée avec un sha256, mais deux constructions ne donneront pas le même fichier à l’octet. À quoi sert alors le sha256, et que compare-t-on pour dire que deux images sont les mêmes ?

- Le sha256 identifie le fichier déployé : Ansible le vérifie, `fire2-thinpool-import-base` s’en sert pour répondre `unchanged`.
- La recette (digest d’Ubuntu, version et somme de Node) permet de refaire une image et d’en comparer le contenu fichier par fichier.
- L’identité à l’octet n’est pas visée : `install-agent.sh` écrit avec debugfs, donc les dates des inodes changent (déduction de la recherche 62 §4.3, non essayée).

</details>

## 9.4 Démarrer une sandbox sur l’image dev

*1 h 30 ; après 9.3*

Le worker d’essai importe `dev.ext4` comme volume de base : une sandbox y trouve ses outils, voit un disque de plus de 7 Gio, et le pool ne consomme que ce que l’image contient vraiment.

`BASE_SECTORS` vient de la taille du fichier importé (`fire2-thinpool-import-base:32`) et rien ne redimensionne ensuite : le disque de la VM a la taille de l’image. Reste à voir que la VM le voit, que l’import ne remplit pas le pool de 20 Gio avec des zéros, et que les outils tournent dans la VM, pas seulement dans le fichier.

**Avant de commencer, parie.** Le fichier d’image fait 8 Gio. Combien de Gio du pool l’import consomme-t-il : environ 8, environ ce que contiennent les fichiers de l’image, ou presque rien ?

### Le travail

1. Note `f2h 'dmsetup status fire2-pool'`, puis change dans `~/fire2-essai.sh` (1.8) la valeur par défaut de `ROOTFS` en `dist/images/dev.ext4` et lance-le : il pose l’image dev comme `rootfs.ext4` du worker d’essai et l’importe dans le pool.
2. Vérifie l’import : `f2h /usr/local/sbin/fire2-thinpool-import-base` répond `unchanged`, car le rôle vient de le faire.
3. Lis `dmsetup status fire2-pool` avant et après l’import : le champ des blocs de données utilisés (`utilisés/total`, blocs de 64 Kio) dit ce que l’import a consommé.
4. Crée une sandbox, lance la boucle d’outils et `df` dedans ; si un outil manque alors que `check-image.sh` le voyait (PATH, lien cassé, bibliothèque), corrige la recette de 9.2.
5. Teste la limite du disque avec `fallocate` : sur ext4 il réserve des blocs sans les écrire, donc le pool ne bouge pas (non vérifié ici : `fallocate` dans l’image, il vient de `util-linux`).
6. Décide si 8 Gio par image reste raisonnable pour un pool de 20 Gio, et écris ta décision dans le commentaire de `thinpool_data_size` (`ansible/roles/fire2_worker/defaults/main.yml`).

### Où regarder

- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:32`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L32) : les secteurs de la base viennent de la taille du fichier
- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:48`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L48) : `dd conv=sparse` saute les blocs de zéros
- [`ansible/roles/fire2_worker/templates/thinpool.conf.j2:10`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/thinpool.conf.j2#L10) : `BASE_IMAGE` : le seul fichier importé aujourd’hui
- [`ansible/roles/fire2_worker/files/fire2-thinpool-up:63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L63) : `error_if_no_space` : un pool plein fait échouer les écritures de la VM

Notions : Volume mince (dm-thin), Fichier creux (sparse), Rootfs (image disque racine).

### La preuve

```bash
id=$(f2 new)
echo "== outils dans la VM"
f2 run "$id" 'for t in git curl node npm python3 pip3 cc make rg jq gh; do command -v $t >/dev/null && echo "outil_ok=$t" || echo "outil_absent=$t"; done'
echo "== disque vu par la VM"
f2 run "$id" 'df -BM --output=size,avail / | tail -n 1 | tr -d M | { read s a; echo "disque_mib=$s libre_mib=$a"; }'
echo "== limite du disque"
f2 run "$id" 'l=$(df -BM --output=avail / | tail -n 1 | tr -dc 0-9); fallocate -l $((l-512))M /home/user/dans_la_limite && echo "alloue_dans_la_limite=oui"; fallocate -l $((l+1024))M /home/user/hors_limite 2>&1 | grep -qi "no space" && echo "hors_limite_refuse=oui"; rm -f /home/user/dans_la_limite /home/user/hors_limite'
echo "== pool"
f2h 'dmsetup status fire2-pool'
echo "== import répété"
f2h '/usr/local/sbin/fire2-thinpool-import-base'
f2 clean
```

Les 11 outils répondent dans la VM, `df` voit au moins 7 Gio, `fallocate` accepte ce qui tient et refuse ce qui dépasse, le pool a consommé bien moins que 8 Gio, et un second import répond `unchanged`.

Le worker d’essai tourne, `f2h` marche, et `~/fire2-essai.sh` a posé et importé `dist/images/dev.ext4` (pas 1) : les sandboxes de ce worker démarrent sur cette image. Le pool est neuf, sans autre sandbox : lis `dmsetup status fire2-pool` juste avant l’import, les bornes du contrôle du pool valent pour cet état.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les 11 outils répondent dans la VM
- [ ] La VM voit un disque d’au moins 7 Gio
- [ ] `fallocate` accepte ce qui tient et refuse ce qui dépasse
- [ ] Le pool a consommé entre 0,6 et 7 Gio de blocs
- [ ] Un second import ne change rien

<details><summary>Trois indices</summary>

1. Lis `fire2-thinpool-import-base` du début : la taille de la base vient de `stat -c %s` du fichier, et `dd` y écrit avec `conv=sparse`.
2. Un volume dm-thin alloue ses blocs à la première écriture ; `dmsetup status` d’un pool donne `blocs utilisés/total` pour les métadonnées puis pour les données.
3. Si `df` dans la VM montre l’ancienne taille, quel fichier le worker a-t-il vraiment importé, et dans quel ordre as-tu copié, importé, créé la sandbox ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Le fichier d’image fait 8 Gio et le pool 20 Gio. Que se passe-t-il quand dix sandboxes écrivent chacun 3 Gio, et où le vois-tu ?

- Le disque de chaque VM est une promesse de 8 Gio : le pool est sur-alloué, il ne réserve rien à l’avance.
- À 30 Gio écrits pour 20 Gio de pool, `error_if_no_space` fait échouer les écritures de la VM tout de suite, sans mise en attente.
- Le signe est dans `dmsetup status` (blocs utilisés sur total) ; le garde-fou d’espace du pool est le travail de l’étape 12.
- La taille choisie pour l’image décide du pire cas, pas de la consommation moyenne.

</details>

## 9.5 Nommer les images dans le pool (Go)

*1 h 15 ; après 9.4*

Le pool lit un volume de base par image nommée (`base-NOM.env`), `thin.Pool.CreateVolume(sandboxID, image)` snapshote la bonne base, et une image inconnue rend `ErrUnknownImage`.

Le pool ne connaît qu’une base : `loadBase` lit un seul `base.env` (`internal/packages/thin/pool.go:80`) et `CreateVolume` n’a pas de paramètre d’image. Le champ `image` de l’API ne peut rien choisir tant que le pool ne sait pas en garder deux.

### Le travail

1. Écris d’abord trois tests rouges dans `internal/packages/thin/pool_test.go`, sur le modèle de `TestLoadPoolAndBase` : `TestLoadBaseByName` (lit `base-dev.env` et `base-minimal.env`, refuse `../x`, le vide et les majuscules), `TestImagesListsTheImported` (la liste triée des noms importés) et `TestCreateVolumeUnknownImage` (`errors.Is(err, ErrUnknownImage)` ; `loadBase` passe avant l’ouverture du contrôleur device-mapper, donc pas besoin de root).
2. Change le code : `loadBase(image)`, `Images()`, `ErrUnknownImage`, `CreateVolume(sandboxID, image)` avec une regex de nom comme `validSandboxID`, mais en minuscules seulement (`^[a-z0-9][a-z0-9_-]{0,31}$`).
3. Suis les appelants : `vm.go:309` passe une nouvelle constante `DefaultImage = "dev"` de `sandboxmgr` (la tâche 9.8 la garde comme repli quand le champ est vide), `pool_test.go:121` et `:140` et `jailer_e2e_test.go:603` passent `"dev"`. `TestLoadPoolAndBase` (`pool_test.go:36-50`) appelle `loadBase()` : passe-lui `dev` et écris `base-dev.env`.
4. Si `TestPoolCreateRemove` (`pool_test.go:109`, qui lit un vrai pool par `FIRE2_TEST_THINPOOL_CONF`) a un `base.env` dans son modèle de configuration, écris `base-dev.env` à la place. Sans cette variable le test est sauté, et la preuve ne l’exige pas.

### Où regarder

- [`internal/packages/thin/pool.go:80`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L80) : `loadBase` : lit `base.env`, un seul volume de base
- [`internal/packages/thin/pool.go:116`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L116) : `CreateVolume` charge la base avant d’ouvrir le contrôleur : le test d’image inconnue n’a pas besoin de root
- [`internal/packages/thin/pool.go:43`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L43) : `validSandboxID` : le modèle d’une regex de nom sûre
- [`internal/packages/thin/pool_test.go:121`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool_test.go#L121) : appel à `CreateVolume(id)` à mettre à jour (aussi :140)
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:603`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L603) : autre appel à `CreateVolume(id)`
- [`internal/packages/sandboxmgr/vm.go:309`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L309) : l’appel à `CreateVolume` du chemin de création

Notions : Volume mince (dm-thin), Rootfs (image disque racine).

### La preuve

```bash
go test -count=1 -v -run 'TestLoadBaseByName|TestImagesListsTheImported|TestCreateVolumeUnknownImage' ./internal/packages/thin 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== les appelants compilent, tests e2e compris"
go vet -tags jailer_e2e ./internal/packages/thin ./internal/packages/sandboxmgr >/dev/null 2>&1 && echo "compile_e2e=oui"
```

Trois tests réussis, le paquet `thin` passe, et le paquet `sandboxmgr` compile avec ses tests e2e.

- [ ] Les trois tests de nommage et d’image inconnue réussissent
- [ ] Le paquet thin compile et passe
- [ ] Les tests e2e de sandboxmgr compilent encore
- [ ] Aucun test échoué ni sauté

<details><summary>Trois indices</summary>

1. Lis `pool.go` de la ligne 80 à la ligne 140 : où le nom d’une image entre, et qui lit `BASE_SECTORS`.
2. `validSandboxID` (ligne 43) montre comment refuser un nom qui sortirait du dossier du pool.
3. Que doit répondre `CreateVolume` quand `base-NOM.env` n’existe pas, et comment un test peut-il le vérifier sans root ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `CreateVolume` valide-t-il le nom de l’image avant d’ouvrir le contrôleur device-mapper ?

- Le nom finit dans un chemin (`base-NOM.env`) : sans regex, `../x` sortirait du dossier du pool.
- Le refus ne demande ni root ni pool : un test ordinaire le couvre.
- Une erreur typée (`ErrUnknownImage`) laisse l’appelant la distinguer d’un pool en panne : 9.8 en fait un `InvalidArgument`.

</details>

## 9.6 Importer chaque image sous son nom

*1 h 30 ; après 9.5*

`fire2-thinpool-import-base NOM FICHIER` importe une image dans `base-NOM.env` avec son propre ID de base, Ansible importe la liste `firecracker_images`, et le worker d’essai garde `minimal` et `dev`.

Le script d’import écrit un seul `base.env` et tire l’ID de base du précédent (ligne 36) : une seconde image prendrait les mêmes IDs. Un worker déployé avec le code de 9.5 avant cet import répondrait `ErrUnknownImage` à toute création.

### Le travail

1. Donne un nom à l’import : `fire2-thinpool-import-base NOM FICHIER` écrit `base-NOM.env`. L’ID de la base se tire parmi ceux qu’aucun autre `base-*.env` n’utilise, et le périphérique temporaire d’import (ligne 14) ne doit pas être partagé entre deux imports.
2. Au premier import nommé, renomme l’ancien `base.env` en `base-dev.env` si celui-ci n’existe pas encore : la tâche 9.4 y a mis l’image dev, et les volumes déjà créés gardent leur base.
3. Côté Ansible, remplace `firecracker_rootfs_url` par une liste `firecracker_images` (`name`, `url`, `sha256`, le sha256 est obligatoire) qui télécharge `NOM.ext4` et appelle le script pour chaque image.
4. Reconstruis `minimal` avec le même agent que `dev`.
   - Commandes : `make agent`, puis `make rootfs ROOTFS_BASE=<ta base>` et `make image NAME=dev` dans la foulée, sur le même `dist/agent`.
   - Pourquoi le même agent : sinon `minimal` garde l’agent de la dernière reconstruction de `make rootfs` et n’annonce pas les capacités ajoutées depuis (`process.*` de l’étape 8). Les étapes 10 et 18 en ajouteront d’autres : reconstruis alors `minimal` et `dev`.
5. Mets à jour `~/fire2-essai.sh` (1.8) pour qu’il pose les deux images et écrive leur liste.
   - Fichiers : à la place de `ROOTFS`, il pose `dist/rootfs.ext4` en `minimal.ext4` et `dist/images/dev.ext4` en `dev.ext4`, par la même copie que le noyau.
   - `images-essai.json` : il l’écrit à chaque lancement, avec `sha256sum`. C’est un objet `{"firecracker_images": [ {name, url, sha256}, ... ]}` (Ansible refuse une liste nue), écrit à la racine du clone avec une `url` toujours morte ; ajoute-le à `.git/info/exclude`.
   - Variables : `-e @images-essai.json` remplace `-e firecracker_rootfs_url` et `-e firecracker_rootfs_sha256`. Garde les deux `-e firecracker_kernel_*`.
   - La règle de 1.8 tient toujours : une image reconstruite, dans la suite, se pose en relançant ce script.
6. Lance `~/fire2-essai.sh` : le rôle installe le script d’import, importe les deux images, puis seulement après redémarre le worker de 9.5, qui refuse toute création sans `base-dev.env`.

### Où regarder

- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:36`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L36) : le calcul de l’ID de base, valable pour une seule image
- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L13) : le fichier d’état `base.env`, unique
- [`ansible/roles/fire2_worker/tasks/thinpool.yml:66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/thinpool.yml#L66) : la tâche Ansible d’import, à mettre en boucle
- [`ansible/roles/fire2_worker/templates/thinpool.conf.j2:10`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/thinpool.conf.j2#L10) : `BASE_IMAGE` : le seul fichier importé aujourd’hui

Notions : Volume mince (dm-thin), Rootfs (image disque racine).

### La preuve

```bash
f2h 'd=/var/lib/fire2/thinpool; for n in minimal dev; do /usr/local/sbin/fire2-thinpool-import-base $n /opt/fire2/firecracker/images/$n.ext4; done; n=$(ls $d | grep -c "^base-.*\.env$"); u=$(cat $d/base-*.env | grep -h BASE_THIN_ID | sort -u | wc -l); echo "images_dans_le_pool=$n"; [ "$n" = "$u" ] && echo "ids_distincts=oui"'
```

Les deux imports répondent `unchanged` : le rôle les a déjà faits au pas précédent, et la preuve vérifie qu’un second import ne change rien. Le pool garde ensuite deux fichiers `base-*.env` avec deux IDs de base différents.

`~/fire2-essai.sh` a posé `minimal.ext4` et `dev.ext4` dans `/opt/fire2/firecracker/images/` et installé le script d’import à jour dans `/usr/local/sbin`.

- [ ] Les deux imports répondent
- [ ] Le pool garde au moins deux images
- [ ] Chaque image a son propre ID de base
- [ ] Aucune erreur du script d’import

<details><summary>Trois indices</summary>

1. Lis `fire2-thinpool-import-base` en entier : ce qui ne vaut que pour une image (`STATE`, l’ID de base, le périphérique d’import).
2. Un volume dm-thin est identifié par un ID de 24 bits dans le pool ; une base et ses snapshots partagent des blocs tant que personne n’écrit.
3. Que se passe-t-il si l’ancien `base.env` reste à côté de `base-dev.env`, et si deux imports tournent en même temps ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’ID de la base d’une image ne peut-il pas être choisi comme avant, à partir du seul ID précédent ?

- La formule actuelle cycle sur `BASE_THIN_ID` de l’unique base : deux images partageraient les mêmes IDs.
- Le script d’import fait `delete` sur l’ID choisi avant de le créer (restes d’un import interrompu) : sur un ID déjà tenu par l’autre image, il détruirait cette base.
- Les IDs de base vivent sous `FIRST_SANDBOX_ID` (1000) et `RemoveVolume` refuse tout ID en dessous : une base ne se supprime jamais par erreur côté worker.

</details>

## 9.7 Valider le nom de l’image dans l’API

*1 h 15 ; après 9.6*

`POST /api/sandboxes` met `dev` quand `image` est vide, refuse un nom inconnu en `400` avant tout travail, et la base ne garde plus de nom Docker.

L’API remplit le champ avec `node:20-alpine` ou `python:3.10-alpine` (`http.go:622`), des noms Docker qu’aucun worker ne comprend, et accepte n’importe quel texte. Un nom inconnu partirait dans la file et le client recevrait un 502 sans cause.

### Le travail

1. Écris le test rouge `TestResolveImage` dans `orchestrator`, pour une fonction `resolveImage(name string) (string, error)` que `createSandbox` appellera : vide donne `dev`, `minimal` passe, `node:20-alpine` est refusé.
2. Ajoute `KnownImages` (`dev`, `minimal`) dans `internal/packages/sandbox/model.go`. `createSandbox` (`http.go:147`) met `dev` quand le champ est vide et répond `400 unknown image "x" (known: dev, minimal)` sinon. Supprime `defaultImageForRuntime` (`http.go:622`) : `runtime` ne choisit plus l’image.
3. Corrige les deux tests d’intégration qui envoient `node:20-alpine` : `internal/app/app_integration_test.go:352` (le helper `createSandbox`, appelé par plusieurs tests) et `create_sandbox_integration_test.go:138` : mets `dev`. Mets aussi `dev` à la place des trois noms Docker des `curl` de `make/sandbox.mk:91-99` (cible `sandbox-seed`), sinon ils recevraient des 400.
4. Écris la migration `<prochain numéro>_image_names.sql` : `UPDATE sandboxes SET image = 'dev' WHERE image NOT IN ('dev', 'minimal')`.
   - Numéro : le plus grand numéro de `internal/db/migrations/` plus un.
   - Contrôle : `ls internal/db/migrations | cut -d_ -f1 | sort | uniq -d` ne doit rien rendre, car deux fichiers au même numéro cassent le `dbmate up`.
   - Pourquoi : un job de création rejoué relit `image` dans la ligne (`create_sandbox_worker.go:277`) et échouerait sur un ancien nom Docker.
5. Mets à jour les descriptions de l’outil MCP (`cmd/mcp/tools.go:17` et `:21` disent que `runtime` ne change pas d’image), déploie l’API d’essai et joue la preuve. Le worker ignore encore le champ : la tâche 9.8 le branche.

### Où regarder

- [`internal/packages/orchestrator/http.go:622`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L622) : `defaultImageForRuntime` : des noms Docker que personne ne lit
- [`internal/packages/orchestrator/http.go:147`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L147) : le défaut du champ `image`
- [`internal/packages/orchestrator/create_sandbox_worker.go:277`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L277) : le job de création relit `image` dans la ligne en base
- [`internal/app/app_integration_test.go:352`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app_integration_test.go#L352) : le helper `createSandbox` envoie `node:20-alpine`
- [`internal/app/create_sandbox_integration_test.go:138`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/create_sandbox_integration_test.go#L138) : un autre payload avec `node:20-alpine`
- [`cmd/mcp/tools.go:17`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L17) : la description MCP de `runtime` et `image`

Notions : Rootfs (image disque racine).

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run 'TestResolveImage' ./internal/packages/orchestrator 2>&1 | grep -E '^(--- |ok|FAIL)'
go test -tags integration -count=1 -run 'TestCreateSandbox|TestSandboxAPIFlow|TestEndToEnd' ./internal/app 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== nom enregistré"
for x in dev minimal defaut; do
  body='{"runtime":"node","ttl":600,"image":"'$x'"}'
  [ "$x" = defaut ] && body='{"runtime":"node","ttl":600}'
  id=$(f2 new "$body")
  e=$(f2 api GET "/api/sandboxes/$id" | sed -n 's/.*"image":"\([^"]*\)".*/\1/p')
  echo "image=$x enregistree=$e"
  f2 rm "$id" >/dev/null
done
echo "== image inconnue"
f2 api POST /api/sandboxes '{"runtime":"node","ttl":600,"image":"nexiste-pas"}' | tail -n 3
```

Le test `TestResolveImage` et les tests d’intégration passent, la base enregistre `dev`, `minimal`, puis `dev` pour le défaut, et le nom inconnu rend un `400` qui liste les noms connus.

Docker tourne (les tests d’intégration lancent un Postgres), l’API d’essai tourne avec le code de cette tâche et la migration `image_names`, et le worker d’essai a importé `dev` et `minimal` (tâche 9.6).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test de résolution du nom réussit
- [ ] Les tests existants passent avec les noms `dev`/`minimal`
- [ ] La base enregistre le nom demandé, `dev` par défaut
- [ ] Une image inconnue est refusée en 400
- [ ] Le message liste les noms connus

<details><summary>Trois indices</summary>

1. Où l’API fixe-t-elle `image` aujourd’hui, et où le job de création la relit-il ? Suis le champ du corps de la requête jusqu’à la ligne en base.
2. Le job de création relit la ligne en base à chaque tentative : un ancien nom Docker y reste tant que personne ne l’a migré.
3. Que doit répondre l’API pour un nom inconnu, avant d’écrire une ligne ou d’enfiler un job ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi valider le nom de l’image dans l’API plutôt que laisser le worker répondre « image inconnue » ?

- La création est asynchrone : l’erreur du worker arrive après l’insertion, dans un job River, et le client reçoit un 502 sans cause.
- L’API refuse avant d’écrire une ligne ou d’enfiler un job : rien à nettoyer.
- La liste vit dans le code de l’orchestrateur : un worker qui n’a pas importé l’image est un problème d’installation, que le worker signale à part (`InvalidArgument`).
- Savoir quelle image chaque worker a vraiment est à ajouter à `GET /api/workers` de l’étape 16 : non fait ici.

</details>

## 9.8 Faire démarrer la VM sur l’image demandée

*1 h 15 ; après 9.7*

Le worker démarre la VM sur l’image demandée : `minimal` donne l’image minimale, `dev` ou sans champ l’image dev, et une image absente du pool est refusée en `InvalidArgument`.

Le champ `image` traverse l’API, la base et le gRPC, puis s’arrête : `worker/sandbox.go:27` ne le passe pas à `sandboxmgr`, et toutes les sandboxes démarrent sur la même base.

### Le travail

1. Écris les tests rouges : `TestCreatePassesTheImageToTheVM` dans `sandboxmgr` (fais retenir à `newHarness` le `CreateInput` reçu par `newVM`, `manager_test.go:105` : un champ `inputs map[string]CreateInput` du `harness`, rempli sous `h.mu`), `TestCreateSandboxForwardsTheImage` dans `worker` (fais retenir le dernier `CreateInput` à `countingManager`, `grpc_client_test.go:38`) et `TestCreateSandboxUnknownImageIsInvalidArgument` (le gestionnaire rend `ErrUnknownImage`, le client gRPC voit `codes.InvalidArgument`).
2. Ajoute `Image` à `sandboxmgr.CreateInput` (`state.go:57`), copié depuis `CreateSandboxInput.Image` en `worker/sandbox.go:27`. `vm.go:309` passe `in.Image` à `CreateVolume`, et `DefaultImage` quand il est vide : les tests e2e et les appelants sans image gardent leur comportement.
3. Fais de `ErrUnknownImage` un `codes.InvalidArgument` dans `sandboxError` (`grpc_client.go:92`).
4. Déploie le worker d’essai (9.6 a déjà importé `minimal` et `dev`) et joue la preuve : les trois sandboxes se créent l’un après l’autre.

### Où regarder

- [`internal/packages/worker/sandbox.go:27`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L27) : le champ `Image` est lu par gRPC puis jeté ici
- [`internal/packages/sandboxmgr/state.go:57`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/state.go#L57) : `CreateInput`, sans champ `Image`
- [`internal/packages/sandboxmgr/vm.go:309`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L309) : l’appel à `CreateVolume`, qui reçoit `DefaultImage`
- [`internal/packages/worker/grpc_client.go:92`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L92) : `sandboxError` : les erreurs du gestionnaire deviennent des codes gRPC

Notions : Rootfs (image disque racine).

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run 'TestCreatePassesTheImageToTheVM|TestCreateSandboxForwardsTheImage|TestCreateSandboxUnknownImageIsInvalidArgument' ./internal/packages/sandboxmgr ./internal/packages/worker 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== image vue depuis la VM"
for x in dev minimal defaut; do
  body='{"runtime":"node","ttl":600,"image":"'$x'"}'
  [ "$x" = defaut ] && body='{"runtime":"node","ttl":600}'
  id=$(f2 new "$body")
  v=$(f2 run "$id" 'cat /etc/fire2-image 2>/dev/null || echo absent' | head -n 1)
  echo "image=$x vue=$v"
  f2 rm "$id" >/dev/null
done
```

Les trois tests réussissent, puis l’image dev et le défaut répondent `dev` depuis la VM, l’image minimale répond `absent`.

Le worker d’essai a importé `minimal` et `dev` (9.6), tourne avec le code de cette tâche et peut héberger une sandbox. L’image `dev` vient de la recette de 9.2 (qui écrit `/etc/fire2-image`) ; l’ancienne image `minimal` n’a pas ce fichier.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les trois tests réussissent
- [ ] Les deux paquets passent
- [ ] Chaque image démarre sur son disque
- [ ] Aucun échec ni test sauté

<details><summary>Trois indices</summary>

1. Suis `Image` de `CreateSandboxInput` jusqu’à `CreateVolume` : quels sont les endroits où le champ est copié ou perdu ?
2. Un `CreateInput` sans image doit garder le comportement actuel : d’où vient le repli ?
3. Que doit faire le worker d’une image absente de son pool, et quel code gRPC dit au client que sa demande est invalide plutôt que le worker en panne ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

L’API valide déjà le nom de l’image. Pourquoi le worker répond-il encore `InvalidArgument` pour une image absente de son pool ?

- L’API connaît la liste du code ; elle ignore ce que chaque worker a importé. Un worker mal installé est un problème d’installation, pas une panne.
- `InvalidArgument` dit au client que la demande ne passera pas sur ce worker ; une panne se dirait `Unavailable` ou `Internal`.
- Savoir quelle image chaque worker a vraiment est à ajouter à `GET /api/workers` de l’étape 16 : non fait ici.

</details>

## 9.9 Démarrer des invités de 2 vCPU et 2 Gio

*1 h 45*

Un test `jailer_e2e` démarre des VM de 1x256, 2x1024 et 2x2048 (vCPU x Mio), vérifie que le noyau invité voit les bons cœurs et la bonne mémoire, et mesure de combien le cgroup dépasse la mémoire de l’invité sous charge.

Aucune mesure ne couvre un invité de plus de 256 Mio : `docs/ARCHITECTURE.md` écrit « Not verified: guests larger than 256 MiB (the margin may need to grow with the guest’s size) ». La limite `memory.max` est un mur dur, invité plus 64 Mio (`jailer.go:98`) : trop courte, elle tue la VM pendant un `npm install` ; trop large, elle gâche la RAM du worker.

**Avant de commencer, parie.** Pour un invité de 1 Gio, de combien le pic de `memory.current` dépasse-t-il la mémoire de l’invité : moins de 34 Mio (la mesure à 256 Mio), à peu près autant, ou beaucoup plus ? Écris ton pari avant de mesurer.

### Le travail

1. Dans `jailer_e2e_test.go`, ajoute `TestJailerBootAndMeasureSizes` : il lit `FIRE2_E2E_SIZES` (liste `VCPUxMIO`, par exemple `1x256 2x1024 2x2048`) et crée chaque VM avec `Manager.Create`, qui ne passe pas par `CheckSandboxSize` (appelé seulement par l’API en `http.go:117` et par le gRPC du worker en `grpc_client.go:49`) : la borne reste en place.
2. Pour chaque taille, attends l’agent (`e2eExec`), lance `nproc` et lis `MemTotal` dans la VM, et logue `invite vcpu=2 mem=1024 voit_cpu=2 voit_mem_mib=NNN`.
3. Charge l’invité sur le modèle de `TestJailerMeasureLimits` (`jailer_e2e_test.go:762`), mais proportionnellement à sa taille.
   - Mémoire : un seul tmpfs (`/dev/shm`), rempli à 45 % de la mémoire invitée.
   - Pourquoi un seul : les trois tmpfs de `cmd/agent/init.go:67-69` (`/dev/shm`, `/run`, `/tmp`) valent chacun 50 % de la RAM, et remplis ensemble ils tueraient l’invité.
   - Disque : 200 Mio écrits avec `fsync`.
   - Mesure : `memory.current` échantillonné toutes les 10 ms.
4. Logue `marge vcpu=2 mem=1024 pic_mib=N depasse_mib=N limite_mib=N oom_kill=N` (`depasse_mib` est le pic moins la mémoire de l’invité, `oom_kill` se lit dans `memory.events`), puis vérifie que l’agent répond encore.
5. Mesure avec `f2 e2e` : il arrête le worker d’essai (ses VM survivent, `KillMode=process`), puis le relance. Sinon l’audit de 30 s du worker détruirait les VM du test, qui partagent son dossier de sandboxes.
6. Reporte les chiffres dans le tableau « Measured limits » de `docs/ARCHITECTURE.md` et écris sous le tableau la règle de marge retenue : 64 Mio fixes si chaque `depasse_mib` reste au moins 16 Mio sous la marge, sinon une marge qui croît avec l’invité.

### Où regarder

- [`docs/ARCHITECTURE.md:76`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L76) : la phrase « Not verified: guests larger than 256 MiB »
- [`internal/packages/sandboxmgr/jailer.go:98`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L98) : `memory.max` = invité + marge, `memory.swap.max=0`
- [`internal/packages/sandboxmgr/jailer.go:50`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L50) : `defaultMemMarginMiB = 64`
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:762`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L762) : `TestJailerMeasureLimits`, le modèle de la charge et de l’échantillonnage
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L56) : `e2eCreate` : 256 Mio en dur, les vCPU lus dans `FIRE2_E2E_VCPU`
- [`cmd/agent/init.go:67`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L67) : `/dev/shm` est un tmpfs sans `size=` : la moitié de la RAM

Notions : cgroup (groupe de contrôle), vCPU.

### La preuve

```bash
echo "== mesure"
f2 e2e TestJailerBootAndMeasureSizes FIRE2_E2E_SIZES='1x256 2x1024 2x2048' | grep -E 'invite vcpu=|marge vcpu=|^(--- |ok|FAIL)|^go: |panic:|build failed|^f2'
```

Pour chaque taille une ligne `invite` (le noyau voit les cœurs et presque toute la mémoire) et une ligne `marge` sans `oom_kill`, puis la réussite du test.

- Le worker d’essai n’héberge aucune sandbox à garder : l’orchestrateur le déclare perdu après deux minutes de silence par défaut.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et fais `export FIRE2_SRC=/chemin/du/clone`, sauf si `FIRE2_HOTE=local`. `f2 e2e` charge `/opt/fire2/worker.env`, arrête le worker le temps du test, puis le relance.
- Go est installé là-bas dans `/usr/local/go/bin` (non vérifié ici).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] À 1 Gio, le noyau voit 2 cœurs et presque 1 Gio
- [ ] Les trois tailles ont une mesure de marge sans OOM
- [ ] Le test réussit
- [ ] Ni échec, ni test sauté, ni OOM

<details><summary>Trois indices</summary>

1. Lis `TestJailerMeasureLimits` (`jailer_e2e_test.go:762`) et la table « Measured limits » de `docs/ARCHITECTURE.md` : le protocole est déjà écrit pour 256 Mio.
2. `memory.current`, `memory.max` et `memory.events` sont des fichiers du cgroup v2 de la VM ; `oom_kill` y compte les processus tués par la limite.
3. Si le pic dépasse la limite à 2 Gio mais pas à 1 Gio, la marge est-elle une constante, ou une fonction de la taille de l’invité ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi remplir la RAM de l’invité avant de mesurer la marge, et pourquoi un invité au repos ne la mesure pas ?

- Sans balloon, la mémoire que l’invité a touchée reste résidente côté hôte : le pic compte ce que l’invité a touché, pas ce qu’il utilise.
- Au repos, un invité de 256 Mio occupe 180 Mio côté hôte : bien sous la limite de 320, rien n’est mesuré.
- Le cache de pages du disque racine est facturé au cgroup ; récupérable, mais `memory.max` reste un mur dur pour le reste.
- Le pire cas décide de la marge, pas la moyenne.

</details>

## 9.10 Écrire le paquet capacity, lever la borne

*1 h 15 ; après 9.9*

Un paquet `internal/packages/capacity` donne l’empreinte d’une sandbox et dit s’il tient dans un budget, et la borne de 1 vCPU et 256 Mio est remplacée par une borne haute prise sur les mesures de 9.9.

`CheckSandboxSize` interdit toute sandbox plus grande qu’un slot, avec ce commentaire : « Lift this check together with the capacity model, not before » (`monitoring.go:68`). La formule d’empreinte naît ici, testée seule ; le `Manager` ne l’applique qu’en 9.11, donc ne déploie pas le worker entre les deux : il accepterait des invités trop gros pour lui.

### Le travail

1. Écris les tests rouges dans le nouveau `internal/packages/capacity/capacity_test.go` : `TestFootprint` (vCPU, mémoire invitée plus la marge de 9.9) et `TestFits` (table : empreintes déjà là plus la demande contre le budget moins `memReserveMiB`, avec un worker de 1 Gio qui refuse un invité de 1 Gio et un worker de 8 Gio qui accepte 2 Gio plus 1 Gio).
2. Écris le paquet : `Size{Vcpu, MemMiB}`, `Footprint`, `Fits(cpuBudget, memBudgetMiB int, hosted []Size, want Size) bool`, avec la réserve de 384 Mio déplacée depuis `monitoring.go:57`. Une seule copie de la formule, que le worker et l’orchestrateur appellent.
3. Remplace la borne : `CheckSandboxSize` (`monitoring.go:69`) refuse seulement au-dessus de `MaxSandboxVcpu` et `MaxSandboxMemMiB`, égaux à la plus grande taille mesurée en 9.9. Mets à jour `TestCheckSandboxSize` (`capacity_test.go:49`) et `TestGRPCRefusesASandboxLargerThanASlot` (renommé `TestGRPCRefusesASandboxOutOfBounds`, `grpc_client_test.go:128`).
4. Dans `create_sandbox_integration_test.go:157`, renomme `TestCreateSandbox_LargerThanASlot_400` en `TestCreateSandbox_OutOfBounds_400` et garde des demandes au-dessus des nouvelles bornes.
   - Cas à garder : `MaxSandboxMemMiB + 1`, `MaxSandboxVcpu + 1`, et 64 vCPU avec 65536 Mio.
   - Cas à retirer : `SandboxVcpu + 1` (2 vCPU) passe sous la borne et cesse d’être un 400.
   - Cas qui restent des 400 : `4096` Mio, et 8 vCPU / 8192 Mio, tant qu’ils dépassent la borne mesurée en 9.9 (2 vCPU, 2048 Mio).
5. Corrige les textes qui disent « maximum 1 vCPU / 256 » : `README.md:91`, `cmd/mcp/tools.go:19` et `:20`, et `docs/ARCHITECTURE.md` s’il y parle de la borne d’un slot.

### Où regarder

- [`internal/packages/worker/monitoring.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L69) : `CheckSandboxSize`, avec le commentaire « Lift this check together with the capacity model »
- [`internal/packages/worker/monitoring.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L82) : `computeCapacity` : la capacité compte des slots de 256 Mio plus 64
- [`internal/packages/worker/capacity_test.go:49`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/capacity_test.go#L49) : `TestCheckSandboxSize`, à réécrire
- [`internal/app/create_sandbox_integration_test.go:157`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/create_sandbox_integration_test.go#L157) : le test de refus de taille à renommer et à rebâtir sur les nouvelles bornes

Notions : Empreinte d’une sandbox, cgroup (groupe de contrôle).

### La preuve

```bash
go test -count=1 -v -run 'TestFootprint|TestFits|TestCheckSandboxSize|TestGRPCRefusesASandboxOutOfBounds' ./internal/packages/capacity ./internal/packages/worker 2>&1 | grep -E '^(--- |ok|FAIL)'
go test -tags integration -count=1 -v -run 'TestCreateSandbox_OutOfBounds_400' ./internal/app 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Cinq tests réussissent dans les trois paquets, sans échec ni test sauté.

Docker tourne (les tests de `internal/app` lancent un Postgres).

- [ ] Les cinq tests nommés réussissent
- [ ] Les trois paquets compilent et passent
- [ ] Aucun échec, aucun test sauté

<details><summary>Trois indices</summary>

1. Lis le commentaire de `CheckSandboxSize` et `computeCapacity` : la formule `(mémoire moins réserve) / (invité plus 64)` est déjà là, pour une seule taille.
2. Une empreinte est une paire (cœurs, Mio) : la demande tient si la somme des deux dimensions tient, pas seulement l’une.
3. Quelle valeur de `MaxSandboxVcpu` et `MaxSandboxMemMiB` ta mesure de 9.9 autorise-t-elle ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une seule copie de la formule d’empreinte, dans un paquet que le worker et l’orchestrateur appellent ?

- Deux copies finissent par diverger : le worker accepterait ce que l’API refuse, ou l’inverse.
- Si tu ajoutes le refus de 9.13 (option), lui et le refus du worker doivent dire la même chose.
- La marge vient de la mesure de 9.9 : la changer se fait à un endroit.

</details>

## 9.11 Compter le budget dans le Manager

*1 h 45 ; après 9.10*

Le `Manager` du worker connaît son budget en cœurs et en mémoire, refuse en `ErrAtCapacity` une sandbox qui ne tient pas, et garde la taille des VM adoptées après un redémarrage. Un refus `ResourceExhausted` du worker finit la création tout de suite par un `503` avec `Retry-After`, sans les cinq reprises.

Le worker compte des sandboxes (`hosted >= m.capacity`, `manager.go:149`), pas des Mio : un invité de 1 Gio compterait pour un slot de 320 Mio, et un worker de 1 Gio sans swap finirait sous le tueur OOM (Out Of Memory) du noyau. Une VM adoptée par `attach` (`vm.go:211`) n’a aucune taille : un worker redémarré la compterait pour zéro. Un `ErrAtCapacity` du worker (`grpc_client.go:100`) est réessayé comme une panne (`create_sandbox_worker.go:285`, `retry_policy.go:10`), jusqu’à une minute, puis rendu en `502`.

### Le travail

1. Écris d’abord `TestCreateRefusesASandboxThatDoesNotFit` avec le `harness` de `manager_test.go:105` : budget de 1 Gio, un invité de 1 Gio refusé en `ErrAtCapacity`, un invité de 256 Mio accepté.
2. Donne son budget au `Manager` : `SetBudget(cpu, memMiB)` appelé avec `SetCapacity` (`monitoring.go:219`). `Create` (`manager.go:134`) appelle `capacity.Fits` avec les tailles des VM hébergées et répond `ErrAtCapacity` si non. Sans `SetBudget`, `Create` garde le compte de sandboxes actuel : les tests existants ne changent pas.
3. Garde la taille des VM adoptées : `attach` (`vm.go:211`) crée un `CreateInput{ID}` sans taille. Relis la taille dans `vm.json` (`ReadVMConfig`, `runtime/client.go:258`). Test : `TestRecoveredSandboxesKeepTheirSize`, sur le modèle de `TestRecoveredSandboxesAreTracked`.
4. Vérifie que les doublures de `SandboxManager` des tests du worker compilent avec la nouvelle méthode.
5. Durcis d’abord `TestC3_WorkerRefusesTheCreate` (`scenarios_lifecycle_test.go:77`) : lis le code de `TryCreate`, vérifie qu’il vaut `503` et logue `t.Logf("C3: worker refuse, http=%d", code)`. Vois-le rouge : il rend `502` aujourd’hui.
6. Dans `stepStartSandbox` (`create_sandbox_worker.go:284`), traite `codes.ResourceExhausted` (lu par `status.Code(grpcErr)`) comme un refus définitif, pas comme une panne à réessayer.
   - Sandbox déjà finie : relis-la et rends ce que `settled` (ligne 145) rend dans ce cas ; `TestC5_` attend alors un `502`.
   - Sinon : termine la création comme `stepAssign` le fait pour un parc plein, avec `maybeCleanup` et `isFinal` vrai, et une erreur qui enveloppe `ErrClusterFull`.
   - Rejoue `TestC3_` et `TestC5_`.
   - Non vérifié ici : `TestC5_` repose sur des refus répétés du worker. Si elle devient rouge, donne-lui un autre moyen de garder le job en reprise (une erreur `Unavailable`, par exemple).

### Où regarder

- [`internal/packages/sandboxmgr/manager.go:149`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L149) : `hosted >= m.capacity` : un compte de sandboxes
- [`internal/packages/sandboxmgr/vm.go:211`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L211) : `attach` crée un `CreateInput` sans taille
- [`internal/packages/runtime/client.go:258`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L258) : `ReadVMConfig` relit `vcpu_count` et `mem_size_mib` de `vm.json`
- [`internal/packages/worker/monitoring.go:219`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L219) : où le worker pose sa capacité
- [`internal/packages/orchestrator/create_sandbox_worker.go:285`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L285) : l’erreur du worker part en `maybeCleanup` : réessayée, pas finale
- [`internal/packages/worker/grpc_client.go:100`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L100) : `ErrAtCapacity` devient `ResourceExhausted`
- [`test/divergence/scenarios_lifecycle_test.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/scenarios_lifecycle_test.go#L77) : C3 : le worker refuse la création

Notions : Empreinte d’une sandbox, cgroup (groupe de contrôle).

### La preuve

```bash
go test -count=1 -v -run 'TestCreateRefusesASandboxThatDoesNotFit|TestRecoveredSandboxesKeepTheirSize' ./internal/packages/sandboxmgr ./internal/packages/worker 2>&1 | grep -E '^(--- |ok|FAIL)'
go test -tags integration -count=1 -v -run 'TestC3_WorkerRefusesTheCreate|TestC5_' ./test/divergence/ 2>&1 | grep -E 'C3:|^(--- |ok|FAIL)'
```

Les deux tests de budget réussissent, les deux paquets compilent (celui du worker n’a aucun test à lancer ici, ses doublures doivent seulement compiler), et le refus du worker arrive en `503`.

Docker tourne (la suite de dérive lance un Postgres par scénario).

- [ ] Les deux tests nommés réussissent
- [ ] Les deux paquets compilent et passent
- [ ] Le refus du worker arrive en 503, pas en 502
- [ ] Les deux scénarios de dérive réussissent
- [ ] Aucun échec, aucun test sauté

<details><summary>Trois indices</summary>

1. Une empreinte est une paire (cœurs, Mio) : la demande tient si la somme des deux dimensions tient, pas seulement l’une.
2. Que compte le worker pour une VM qu’il vient d’adopter après un redémarrage, et d’où peut-il lire sa taille ?
3. Qui appelle `SetCapacity` aujourd’hui, et que doit-il appeler en plus ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi garder `capacity` (un nombre de sandboxes) à côté du budget en cœurs et en mémoire, et que ferait-on si on le retirait ?

- Le nombre de slots de la taille par défaut est un plafond simple pour le heartbeat, la base et le tableau de bord : tout l’existant le lit (`AssignWorker`, `WORKER_MAX_SANDBOXES`).
- Les sommes d’empreintes décident ce qui tient vraiment : elles seules voient une sandbox de 2 Gio.
- Des sandboxes plus petits que le slot de référence rendent le compte plus strict que la somme : accepté, et écrit.
- Retirer `capacity` obligerait à réécrire la suite de dérive (`SimWorker.SetCapacity`) et les réapeurs d’un coup.

</details>

## 9.12 Placer une sandbox selon sa taille

*1 h 45 ; en option ; après 9.11*

`AssignWorker` additionne les empreintes des sandboxes déjà sur le worker et refuse celui où la demande ne tient pas (option : utile quand le parc a des workers de tailles différentes) ; le planificateur retombe alors sur un autre worker, et une sandbox de 2 Gio finit sur le gros worker, jamais sur le petit.

`AssignWorker` lit seulement `capacity` (`repository_postgres.go:191`) et compte des sandboxes (`count(*) … < $3`, ligne 203) : avec des tailles variables, un worker à 3 sandboxes de 2 Gio passerait pour moins plein qu’un worker à 4 sandboxes de 256 Mio.

### Le travail

1. Écris d’abord deux scénarios rouges dans `test/divergence/scenarios_capacity_test.go` : `TestE3_BigSandboxGoesToTheWorkerThatFitsIt` et `TestE4_SizesAreSummedNotCounted`.
   - `E3` : un worker `small` de 2 vCPU et `memBudgetFor(1)`, un `big` de 8 vCPU et 8192 Mio ; trois sandboxes de 2 vCPU et 2048 Mio sont placées, la quatrième est refusée en 503.
   - `E4` : un worker de 4096 Mio ; deux sandboxes de 1024 Mio passent, une de 2048 Mio est refusée en 503, une troisième de 1024 Mio passe.
   - Journal : calcule les nombres au lieu de les écrire. Compte les sandboxes par worker avec `SELECT worker_id, count(*) FROM sandboxes WHERE worker_id IS NOT NULL GROUP BY worker_id`, et lis le code HTTP de chaque réponse.
   - Lignes : `t.Logf("E3: placed big=%d small=%d refused=%d", big, small, code4)` et `t.Logf("E4: 1024,1024 ok; 2048 refused=%d; 1024 ok=%d", c3, c4)`.
   - Garde-fou : `t.Fatalf` si `E3` ne donne pas 3, 0 et 503, ou si les deux premiers codes de `E4` ne valent pas 201 et 201.
2. Ajoute les deux aides que ces scénarios demandent : l’option `WithBudget(cpu, memMiB)` à côté de `WithCapacity` (`simworker.go:82`, budgets posés en `:124`) et `TryCreateSized(vcpu, memMiB)` à côté de `TryCreate` (`cluster.go:217`, qui n’envoie que `runtime` et `ttl`).
3. Dans `AssignWorker` (`repository_postgres.go:177`), lis `cpu_budget` et `mem_budget` avec `capacity` sous le verrou de la ligne du worker (ligne 191), lis la taille des sandboxes déjà là (mêmes statuts que le `count(*)`) et celle de la sandbox à placer, appelle `capacity.Fits` ; si non, rends `ErrWorkerFull`. La formule reste en Go : pas de copie en SQL.
4. Laisse le tirage pondéré du planificateur tel quel, et écris dans `docs/ARCHITECTURE.md` la politique de placement retenue.
   - Pourquoi le laisser : `stepAssign` (`create_sandbox_worker.go:191`) retire déjà un worker qui répond `ErrWorkerFull` et en tire un autre.
   - Répartir : le moins chargé d’abord, comportement actuel, recommandé tant qu’il y a peu de workers.
   - Remplir le plus petit worker qui convient : garde les gros workers libres ; à choisir si des demandes de 2 Gio sont refusées alors qu’un gros worker est vide.
5. Ajoute un cas de taille au test de `AssignWorker` (`internal/packages/sandbox/repository_test.go:170` utilise déjà `ErrWorkerFull`) et rejoue toute la suite de dérive une fois.

### Où regarder

- [`internal/packages/sandbox/repository_postgres.go:191`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L191) : `SELECT capacity … FOR UPDATE` : le verrou de la ligne du worker
- [`internal/packages/sandbox/repository_postgres.go:203`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_postgres.go#L203) : le `count(*)` des sandboxes déjà placées
- [`internal/packages/orchestrator/create_sandbox_worker.go:191`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L191) : `stepAssign` : la boucle qui retire un worker plein
- [`internal/packages/orchestrator/scheduler.go:180`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/scheduler.go#L180) : `hasCapacity` ne regarde que la charge, pas la taille demandée
- [`test/divergence/simworker.go:33`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/simworker.go#L33) : `memBudgetFor` : le budget mémoire d’un SimWorker pour n sandboxes
- [`test/divergence/cluster.go:217`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/cluster.go#L217) : `TryCreate` : ne demande aucune taille

Notions : Empreinte d’une sandbox.

### La preuve

```bash
go test -tags integration -count=1 -v -run 'TestE3_|TestE4_' ./test/divergence/ 2>&1 | grep -E 'E3:|E4:|^(--- |ok|FAIL)'
```

Les deux scénarios réussissent et leurs lignes de journal disent où chaque sandbox a atterri.

Docker tourne (la suite de dérive lance un Postgres par scénario).

- [ ] Les trois sandboxes de 2 Gio vont sur le gros worker, le quatrième est refusé
- [ ] Les tailles s’additionnent, elles ne se comptent pas
- [ ] Les deux scénarios réussissent
- [ ] Le paquet de dérive passe
- [ ] Aucun échec

<details><summary>Trois indices</summary>

1. Relis le commentaire d’`AssignWorker` : il explique pourquoi la ligne du worker est verrouillée avant de compter.
2. Une transaction qui lit des tailles sous un verrou voit toutes les assignations validées avant lui ; le `count(*)` ne sait compter que des lignes.
3. Dans `stepAssign`, que devient le worker qui répond `ErrWorkerFull`, et que rend `ChooseLeastUsedWorker` quand il n’en reste aucun ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Le planificateur tire un worker au hasard, pondéré par sa charge, puis la base peut le refuser. Pourquoi ne pas filtrer les workers trop petits avant le tirage ?

- Le planificateur ne voit que la charge instantanée du worker (`GetWorkerInfo`), pas la somme des tailles des sandboxes déjà assignées mais pas encore démarrées.
- La base est la seule à voir toutes les assignations concurrentes, sous le verrou de la ligne du worker : elle tranche, le planificateur propose.
- Le coût d’un refus est un tour de boucle dans `stepAssign`, pas une erreur visible.
- Un filtre sur les budgets bruts (cœurs, Mio) éviterait des tours inutiles : à ajouter si des mesures les montrent.

</details>

## 9.13 Refuser clairement ce qu’aucun worker ne tient

*1 h 30 ; en option ; après 9.12*

Une demande qui ne tiendra sur aucun worker, même vide, reçoit un `422` qui dit ce que le plus grand worker offre (option : utile quand des clients demandent des tailles que le parc ne tient pas et réessaient pour rien) ; un worker assez grand mais plein reste un `503` avec `Retry-After`.

Depuis 9.10, on peut demander une sandbox de 2 Gio à un parc de workers de 1 Gio : la demande entre dans la file, `stepAssign` écarte chaque worker, et le client reçoit « no worker capacity available » avec `Retry-After: 30` (`http.go:236`). Le client réessaiera pour rien : sa demande ne tiendra jamais. Les deux cas appellent deux réponses.

### Le travail

1. Écris les tests rouges dans `internal/app/create_sandbox_integration_test.go` : `TestCreateSandbox_TooLargeForEveryWorker_422` et `TestCreateSandbox_FullWorkerIsNotTooSmall_503`.
   - 422 : le worker de 2 vCPU et 952 Mio est déjà dans `TestCreateSandbox_OutOfBounds_400` ; la demande est de 2 vCPU et 2048 Mio, dans la borne de 9.10. Attends un 422 et aucune ligne en base.
   - Journal du 422 : `t.Logf("refus: %s", strings.TrimSpace(string(body)))`, puis `strings.Contains` sur `largest worker offers 2 vCPU / 504 MiB`.
   - 503 : un worker de 4 Gio dont les sandboxes déjà là remplissent le budget ; le 503 garde son `Retry-After`.
   - Le test 400 de 9.10 reste.
2. Ajoute `capacity.Largest(cpuBudget, memBudgetMiB) Size` (la plus grande taille qu’un worker vide héberge : sa mémoire moins la réserve et la marge), avec `TestLargest` dans le paquet `capacity`.
3. Dans `createSandbox` (`http.go:141`, juste après la liste des workers), garde les workers qui ne sont pas `inactive` : si `capacity.Fits(w.Budget.Cpu_budget, w.Budget.Mem_budget, nil, demande)` est faux pour tous, réponds `422` avec `no worker is large enough: asked 2 vCPU / 2048 MiB, largest worker offers 2 vCPU / 504 MiB` (504 = 952 moins 384 moins 64, si 9.9 garde 64 Mio de marge).
4. Décide du cas où seul un worker `inactive` serait assez grand : recommandé, un 503, parce qu’il peut revenir ; écris-le dans le test.
5. Documente les deux codes à côté de `README.md:91` : 422 ne sert à rien de réessayer, 503 invite à réessayer après `Retry-After`.

### Où regarder

- [`internal/packages/orchestrator/http.go:141`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L141) : le refus rapide quand aucun worker n’est enregistré, modèle du refus de taille
- [`internal/packages/orchestrator/http.go:236`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L236) : le 503 « no worker capacity available » avec `Retry-After`
- [`internal/packages/worker/monitoring.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L69) : `CheckSandboxSize` : la borne absolue, qui reste un `400`
- [`internal/app/create_sandbox_integration_test.go:157`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/create_sandbox_integration_test.go#L157) : le test de bornes de 9.10, à garder, avec le même montage de worker

Notions : Empreinte d’une sandbox.

### La preuve

```bash
go test -tags integration -count=1 -v -run 'TestCreateSandbox_TooLargeForEveryWorker_422|TestCreateSandbox_FullWorkerIsNotTooSmall_503|TestLargest' ./internal/app ./internal/packages/capacity 2>&1 | grep -E 'largest worker|^(--- |ok|FAIL)'
```

Les trois tests réussissent, et le journal du test de refus montre le message avec la taille demandée et celle que le plus grand worker offre.

Docker tourne (les tests de `internal/app` lancent un Postgres).

- [ ] Le refus de taille nomme la demande et le plus grand worker
- [ ] Les trois tests réussissent
- [ ] Les deux paquets passent
- [ ] Aucun échec, aucun test sauté

<details><summary>Trois indices</summary>

1. Regarde comment `createSandbox` refuse déjà quand aucun worker n’est enregistré (`http.go:141`) : le refus de taille est de la même famille, avec une cause de plus à dire.
2. Une taille tient dans un worker vide si ses sommes sont sous le budget moins la réserve : c’est `Fits` avec une liste vide de sandboxes déjà là.
3. Quel statut HTTP dit « ne réessaie pas tel quel » et lequel dit « réessaie plus tard » ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un `422` et pas un `400`, et pourquoi le plafond se calcule-t-il sur le budget d’un worker vide et pas sur ce qu’il lui reste ?

- Le `400` de `CheckSandboxSize` dit que la demande est hors de la borne absolue de l’API ; le `422` dit qu’elle est valable mais qu’aucun worker de ce parc ne peut la tenir.
- Sur ce qu’il reste, un parc seulement occupé répondrait 422 à une demande qui passera dans une minute : le client abandonnerait pour rien.
- Un worker `inactive` peut revenir : l’écarter du plafond transforme une panne en refus définitif.
- Le message donne la taille qui aurait passé : le client peut corriger sans lire le code.

</details>

## 9.14 Démo : cloner et tester Express en 2 vCPU

*1 h 15 ; démo de l’étape ; après 9.8, 9.11*

Dans une sandbox neuve de 2 vCPU et 1 Gio sur l’image dev, `git clone` d’Express v5.3.0, `npm install` et `npm test` passent, aucun processus n’est tué par le cgroup, et après `f2 clean` rien ne reste sur l’hôte.

C’est le scénario d’acceptation de la recherche (60 §7.2), sans le push : il ne passe que si l’image, la taille, le budget du worker et le réseau tiennent ensemble. L’énoncé de l’étape parle de `npm ci` ; Express v5.3.0 n’a pas de `package-lock.json` (son `.npmrc` pose `package-lock=false`), donc `npm ci` y échoue et la démo utilise `npm install`.

**La démo.** Une sandbox de 2 vCPU et 1 Gio, sur l’image dev et avec Internet, clone Express v5.3.0, installe ses dépendances et passe `npm test` ; la VM voit 2 cœurs et 1 Gio, le cgroup ne tue rien, et l’hôte ne garde aucun reste.

**Avant de commencer, parie.** Combien de secondes pour `npm install` d’Express (28 dépendances et 16 de dev) sur 2 vCPU : moins de 20, entre 20 et 60, ou plus ?

### Le travail

1. Prépare le worker d’essai : réseau de l’étape 7, image dev importée, budget d’au moins 2 vCPU et 1472 Mio de mémoire.
   - 1472 Mio = 1024 plus 64 de marge plus 384 de réserve.
   - Budget : celui de la machine (`MemTotal` et nombre de cœurs), ou `-e worker_cpu_budget=2 -e worker_mem_budget=1472` dans `~/fire2-essai.sh` (Ansible réécrit `worker.env` à chaque déploiement).
   - `WORKER_MAX_SANDBOXES` : il plafonne le nombre de sandboxes et n’est pas dans le modèle `worker.env.j2` ; ne l’ajoute pas.
   - Redéploie le worker par `~/fire2-essai.sh` (1.8) et relance l’API d’essai : ils doivent porter le code de 9.10 et 9.11 (et de 9.12 et 9.13 si tu les as faites), sinon la création de 2 vCPU et 1 Gio rend un 400.
   - Fais `export F2_DELAI=230` pour que `f2 run` attende une commande longue (plafond d’exec de 4 minutes, `client.go:82`).
2. Lance les commandes de la preuve ; si `npm install` finit par `Killed`, lis `memory.events` et `memory.peak` du cgroup côté hôte avant de toucher aux tailles.
3. Écris `docs/mesures/etape9-express.md` : durée du clone, de `npm install` (la mesure ci-dessous) et de `npm test`, `memory.peak` du cgroup, version de npm (le `.npmrc` d’Express pose `min-release-age=7`, un réglage de npm récent ; non vérifié ici : un npm plus ancien le signale sans échouer).
4. Rejoue deux fois et compare les durées : une seule exécution ne donne aucune variance.
5. Note dans le fichier de mesure la plus petite taille qui a passé, pas seulement celle que tu as choisie.

### Où regarder

- [`internal/packages/runtime/client.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L82) : le plafond d’exec de 4 minutes côté worker
- [`internal/packages/sandboxmgr/jailer.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L75) : `FIRE2_JAILER_CGROUP` : le cgroup parent des VM, `fire2` par défaut
- [`cmd/agent/init.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L69) : `/tmp` est de la RAM : le clone va dans `/home/user`, sur le disque
- [`internal/packages/shim/jail.go:49`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L49) : `CgroupDir` : `<racine>/<FIRE2_JAILER_CGROUP>/<id de la sandbox>`, d’où le chemin de `memory.events`

Notions : cgroup (groupe de contrôle), Empreinte d’une sandbox.

### La preuve

```bash
export F2_DELAI=230
f2 inv avant >/dev/null
id=$(f2 new '{"runtime":"node","image":"dev","network":"internet","vcpu_count":2,"mem_size_mib":1024,"ttl":900}')
echo "== la VM"
f2 run "$id" 'm=$(( $(grep MemTotal /proc/meminfo | tr -dc 0-9) / 1024 )); [ "$(nproc)" = 2 ] && [ "$m" -ge 900 ] && [ "$m" -le 1024 ] && echo "invite_2cpu_1gio=oui"; node --version'
echo "== clone"
f2 run "$id" 'cd /home/user && git clone --quiet --depth 1 --branch v5.3.0 https://github.com/expressjs/express express && [ "$(git -C express rev-parse HEAD)" = cf6722bf89a86905281d9160b6482e08166b5ef0 ] && echo "clone_ok=oui"'
echo "== npm install"
f2 ms f2 run "$id" 'cd /home/user/express && npm install --no-audit --no-fund >/home/user/install.log 2>&1; c=$?; echo "install_exit=$c"; tail -n 1 /home/user/install.log'
echo "== npm test"
f2 run "$id" 'cd /home/user/express && npm test >/home/user/test.log 2>&1; c=$?; echo "tests_exit=$c"; grep -E "^ +[0-9]+ passing" /home/user/test.log'
echo "== côté hôte"
f2h "grep oom_kill /sys/fs/cgroup/fire2/$id/memory.events"
f2 clean
f2 inv apres | tail -n 1
```

La VM voit 2 cœurs et 1 Gio, le clone vaut le commit attendu, `npm install` et `npm test` sortent à 0 avec plusieurs centaines de tests passés, `oom_kill` reste à 0, et l’hôte ne garde aucun reste (`residu=0`).

Le worker d’essai a le réseau (étape 7), les images de 9.8, un budget d’au moins 2 vCPU et 1472 Mio, et le cgroup parent par défaut `fire2` (sinon adapte le chemin de `memory.events` : il vaut `<racine cgroup>/<cgroup parent>/<id>`, lu dans `shim/jail.go:49`, et l’id est celui de l’API).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La VM a 2 cœurs et à peu près 1 Gio
- [ ] Clone, installation et tests sortent à zéro
- [ ] Les tests d’Express passent en nombre
- [ ] Le cgroup n’a tué aucun processus
- [ ] L’hôte ne garde aucun reste

<details><summary>Trois indices</summary>

1. Si `npm install` finit par `Killed`, lis `memory.events` du cgroup de la VM côté hôte : `oom_kill` y compte les processus tués par la limite.
2. `npm ci` exige un `package-lock.json` ; le `.npmrc` d’Express pose `package-lock=false`.
3. Si la VM ne voit qu’un cœur ou 256 Mio, à quel endroit la taille demandée se perd-elle : API, ligne en base, gRPC, `CreateInput` ou configuration de la VM ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Express passe en 2 vCPU et 1 Gio. Qu’est-ce qui te dit que 1 Gio est la bonne taille, et pas seulement une taille qui a suffi une fois ?

- Le pic `memory.peak` du cgroup comparé à `memory.max` donne la marge réelle de ce scénario.
- `oom_kill` à zéro ne dit rien d’un dépôt plus gros : note la plus petite taille qui passe, pas celle que tu as choisie.
- Une exécution ne donne aucune variance : rejoue et compare les durées.
- Le cache de pages de l’invité grossit jusqu’à la mémoire libre : le pic côté hôte monte même si les processus de l’agent n’en demandent pas autant.

</details>

## Les mots de cette étape

- **cgroup (groupe de contrôle)** : Mécanisme du noyau qui regroupe des processus pour les mesurer, les limiter et les tuer en bloc. fire2 pose `memory.max` à la mémoire de l’invité plus une marge : au-delà, le noyau tue des processus de la VM. Chaque VM a le sien : s’il est vide, plus rien de la VM ne tourne. ([source](https://docs.kernel.org/admin-guide/cgroup-v2.html))
- **debugfs** : Outil de e2fsprogs qui lit et écrit un fichier ext4 sans le monter et sans être root. `debugfs -R "stat /usr/bin/git" image.ext4` dit si le chemin existe et de quel type il est. ([source](https://man7.org/linux/man-pages/man8/debugfs.8.html))
- **Empreinte d’une sandbox** : Ce qu’une sandbox coûte à la machine : ses vCPU, et sa mémoire invitée plus la marge du cgroup. La capacité d’un worker se compte en empreintes, pas en nombre de sandboxes.
- **Fichier creux (sparse)** : Un fichier dont les plages jamais écrites n’occupent pas de place sur le disque. `ls -l` donne la taille apparente et `du` la place réellement prise. Un trou se lit comme des zéros. ([source](https://man7.org/linux/man-pages/man2/lseek.2.html))
- **Image OCI (conteneur)** : Le format des images Docker. `docker export` en tire l’arbre de fichiers seul, sans noyau et sans init, avec un `/etc/hosts` et un `/etc/resolv.conf` vides.
- **Rootfs (image disque racine)** : Le rootfs est l’image disque (un fichier ext4, un système de fichiers Linux) que la VM monte comme racine `/`. fire2 l’importe dans le pool dm-thin et chaque sandbox démarre sur un instantané de ce volume. L’agent de fire2 y est installé : un changement de l’agent n’arrive dans les VM qu’avec une nouvelle image.
- **vCPU** : Un cœur de processeur virtuel : un thread de l’hôte qui exécute le code de l’invité. Firecracker en démarre autant que `vcpu_count`.
- **Volume mince (dm-thin)** : Module du noyau (device-mapper) qui découpe un pool de blocs en volumes. Un volume n’occupe de la place que là où on a écrit, et il peut être un instantané d’un autre : les deux partagent leurs blocs jusqu’à la première écriture. fire2 sert un volume par sandbox. ([source](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html))
