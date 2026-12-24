<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 11. Installable par un inconnu

[Feuille de route](../ROADMAP.md#étape-11-installable-par-un-inconnu) · [avant : 10. Des fichiers, et aucun secret dans la VM](10-fichiers.md) · [après : 12. Figer un disque](12-disque.md)

Aujourd’hui un inconnu ne peut pas installer fire2. Le noyau et le rootfs n’ont ni recette ni adresse dans le dépôt, `docker-compose.yml` lance `postgres:${POSTGRESQL_VERSION}` sans que rien ne définisse la variable (ligne 8), et il n’existe ni release ni numéro de version : on compile chez l’opérateur et Ansible copie `dist/`. Les deux rôles Ansible posent `/opt/fire2` avec deux propriétaires, donc une seule machine ne marche pas. C’est le moment : l’image, l’agent et le réseau ont leur forme, et la partie la plus dure, les snapshots, vient après.

**À la fin** : fire2 s’installe sur une machine vierge avec KVM (la virtualisation du noyau Linux) en deux commandes, refuse tout fichier dont le sha256 ne correspond pas et fait répondre une sandbox.

**Si tu t’arrêtes ici** : Une release `v0.1.0` que n’importe qui peut installer et essayer (tâches 11.10 et 11.13), avec un README qui donne la somme de `install.sh` et un `SECURITY.md`. Sans `fire2 uninstall` (11.11), on enlève fire2 à la main d’après le manifeste ; le passage complet avec désinstallation (11.12) est en option.

| Tâche | Durée |
|---|---|
| [11.1 Une version dans chaque binaire](#111-une-version-dans-chaque-binaire) | 1 h 30 |
| [11.2 La CI construit une release vérifiable](#112-la-ci-construit-une-release-vérifiable) | 1 h 45 |
| [11.3 Épingler le noyau et appeler la recette de l’image](#113-épingler-le-noyau-et-appeler-la-recette-de-limage) | 1 h 15 |
| [11.4 `fire2 doctor` couvre toute une installation](#114-fire2-doctor-couvre-toute-une-installation) | 1 h 45 |
| [11.5 Un script d’installation qui refuse un octet changé](#115-un-script-dinstallation-qui-refuse-un-octet-changé) | 1 h 30 |
| [11.6 `fire2 install` pose les fichiers du worker](#116-fire2-install-pose-les-fichiers-du-worker) | 1 h 45 |
| [11.7 `fire2 install` pose Firecracker, le pool et les images](#117-fire2-install-pose-firecracker-le-pool-et-les-images) | 1 h 45 |
| [11.8 Postgres et l’API par `docker compose`](#118-postgres-et-lapi-par-docker-compose) | 1 h 45 |
| [11.9 `fire2 install` sans option : Postgres, API et worker](#119-fire2-install-sans-option--postgres-api-et-worker) | 1 h 45 |
| [11.10 Accès initial et premier tag sur une vraie machine](#1110-accès-initial-et-premier-tag-sur-une-vraie-machine) | 2 h |
| [11.11 `fire2 uninstall` qui ne laisse rien](#1111-fire2-uninstall-qui-ne-laisse-rien) | 1 h 45 |
| [11.12 Premier passage complet sur une machine vierge](#1112-premier-passage-complet-sur-une-machine-vierge) | 2 h |
| [11.13 La release v0.1.0 et le README](#1113-la-release-v010-et-le-readme) | 1 h 30 |

## 11.1 Une version dans chaque binaire

*1 h 30 ; après 10.16*

`fire2 version`, `api -version` et `worker -version` affichent la même version, le même commit et le même numéro de protocole. Version et commit viennent de la compilation (`-ldflags`), le protocole d’une constante du paquet `internal/version`. Sans valeur donnée, ils disent `dev` et `unknown`.

Aucun binaire ne dit sa version : `cmd/worker/main.go` n’a que `-reap-all`, `cmd/api/main.go` n’a aucun drapeau et `cmd/fire2` n’a pas de sous-commande `version`. Sans version, un rapport de bug du type « la sandbox ne démarre pas » ne dit pas quelle compilation tourne, l’installateur ne peut pas comparer ce qu’il pose à ce qui est déjà là, et l’étape 16 n’a pas de numéro de protocole à comparer pour refuser un worker trop ancien.

**Avant de commencer, parie.** Si tu donnes à `-X` un chemin de paquet qui n’existe pas, le compilateur proteste-t-il ?

### Le travail

1. Écris d’abord `TestLineDefault` dans `internal/version/version_test.go` : `Line("fire2")` doit rendre `fire2 dev unknown protocol 1` quand rien n’a été injecté. Lance-le : il est rouge, le paquet n’existe pas.
2. Crée `internal/version/version.go` : `Version = "dev"` et `Commit = "unknown"` (des `string`, que `-X` sait remplacer), la constante `Protocol = 1` (un entier, que `-X` ne touche pas) et `Line(name string) string`, qui rend `<name> <Version> <Commit> protocol <Protocol>`. Écris dans un commentaire que `Protocol` monte à la main quand le contrat gRPC entre l’orchestrateur et un worker devient incompatible : l’étape 16 le lit.
3. Ajoute `-version` à `cmd/worker/main.go`, à côté de `-reap-all` : juste après `flag.Parse()`, il imprime `Line("fire2-worker")` et sort avec 0, avant de lire l’environnement.
4. Ajoute `-version` à `cmd/api/main.go`, avant `app.ConfigFromEnv()` : il imprime `Line("fire2-api")` et sort avec 0, sans lire l’environnement ni ouvrir Postgres. Ajoute la sous-commande `fire2 version` à `cmd/fire2` (créé à l’étape 7) : `Line("fire2")`.
5. Compile à la main avec `-ldflags` : le module s’appelle `github/nallanos/fire2` (`go.mod:1`), sans `.com`, et `go list -m` te le donne. Un chemin faux ne produit aucune erreur, la version reste `dev`.

### Où regarder

- [`cmd/worker/main.go:21-24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L21-L24) : le drapeau `-reap-all` : `-version` s’ajoute à côté
- [`cmd/api/main.go:21`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L21) : début de `main` de l’API : aucun drapeau n’est lu, `ConfigFromEnv` est à la ligne 24
- [`go.mod:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/go.mod#L1) : le chemin du module, à reprendre dans `-X`

Notions : Version gravée à la compilation (`-ldflags -X`).

### La preuve

```bash
V=v0.0.0-quest
M=$(go list -m)
L="-X $M/internal/version.Version=$V -X $M/internal/version.Commit=$(git rev-parse --short HEAD)"
echo "== test"
go test -count=1 -v -run '^TestLineDefault$' ./internal/version/ 2>&1 | grep -E '^--- (PASS|FAIL)'
echo "== trois binaires, une version"
go build -trimpath -ldflags "$L" -o /tmp/f2q-worker ./cmd/worker
go build -trimpath -ldflags "$L" -o /tmp/f2q-api ./cmd/api
go build -trimpath -ldflags "$L" -o /tmp/f2q-fire2 ./cmd/fire2
w=$(/tmp/f2q-worker -version 2>&1 | head -n 1)
a=$(/tmp/f2q-api -version 2>&1 | head -n 1)
f=$(/tmp/f2q-fire2 version 2>&1 | head -n 1)
echo "worker: $w"
echo "api: $a"
echo "fire2: $f"
[ -n "$w" ] && [ "${w#* }" = "${a#* }" ] && [ "${a#* }" = "${f#* }" ] && echo "versions_identiques=oui" || echo "versions_identiques=non"
echo "== sans version donnee"
go build -o /tmp/f2q-dev ./cmd/fire2
echo "sans_ldflags: $(/tmp/f2q-dev version 2>&1 | head -n 1)"
rm -f /tmp/f2q-worker /tmp/f2q-api /tmp/f2q-fire2 /tmp/f2q-dev
```

Le test passe, les trois binaires impriment la même version et le même commit après leur nom, `versions_identiques=oui`, et le binaire compilé sans `-ldflags` dit `dev`.

Aucune sandbox ni machine KVM : tout se passe dans ton clone.

- [ ] le test de la valeur par défaut passe
- [ ] le worker porte la version donnée à la compilation
- [ ] l’API porte la même version
- [ ] les trois binaires disent la même chose après leur nom
- [ ] sans `-ldflags`, le binaire dit `dev`

<details><summary>Trois indices</summary>

1. `go doc cmd/link` décrit `-X importpath.name=value` : le chemin est celui du paquet tel que Go le connaît, pas un chemin de fichier
2. `-X` ne remplace qu’une variable de paquet de type `string`, pas une constante : `Protocol` n’est donc pas touchée
3. Quelle commande te donne le chemin exact du module sans le deviner ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la version se grave-t-elle à la compilation plutôt que dans un fichier lu au démarrage, et pourquoi `-version` doit-il sortir avant de lire l’environnement ?

- Le binaire porte sa version avec lui : un fichier posé à côté peut être remplacé ou oublié, alors que la somme du binaire couvre aussi la version qu’il contient
- `-version` doit marcher sur une machine sans Postgres ni variables : l’installateur l’appelle avant que rien ne soit configuré
- Un chemin faux pour `-X` ne produit aucune erreur : seul un test sur le binaire compilé le voit

</details>

## 11.2 La CI construit une release vérifiable

*1 h 45 ; après 11.1*

Un tag `v*` fait construire par la CI une archive `fire2-<version>-linux-amd64.tar.gz` et un fichier `SHA256SUMS`, publiés dans une release GitHub. La même cible `make release-dist` tourne chez toi, et deux constructions du même commit donnent la même somme.

Aujourd’hui `make ansible-build` compile sur le poste de l’opérateur (`Makefile:65-70`) et Ansible copie `dist/` : deux postes ne donnent pas forcément le même binaire, et rien ne dit lequel tourne. Sans archive dont la somme est connue, l’installateur n’a rien à vérifier.

**Avant de commencer, parie.** Si tu construis deux fois le même commit à une minute d’écart, les deux archives ont-elles la même somme ? Qu’est-ce qui pourrait les faire différer, y compris sur la machine d’un autre ?

### Le travail

1. Écris `make release-check` d’abord : il construit deux fois dans deux dossiers, compare les sommes et lance `sha256sum -c`. Lance-le avant d’avoir la cible `release-dist` : il échoue.
2. Ajoute `release-dist VERSION=… OUT=dist/release` au `Makefile` : `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -buildvcs=false` avec `-ldflags` (`-s -w`, `Version`, `Commit`) pour `fire2`, `worker`, `api`, `fire2-shim` et `agent` (statique, comme la cible `agent`).
3. Range le tout dans `fire2-<VERSION>-linux-amd64.tar.gz` avec ce dont la machine vierge a besoin, puis écris `SHA256SUMS` à côté.
   - `bin/` : les cinq binaires. `migrations/` : une copie de `internal/db/migrations`.
   - `images/` : `build.sh` et `pins.env` (tâche 11.3). `rootfs/` : `build-image.sh`, `install-agent.sh`, `fire2-agent.service`, `masked-units`, `images/dev/Dockerfile`, `tools.txt`.
   - `deploy/` : `compose.yaml`, `Dockerfile.api`, `.env.example` (tâches 11.8 et 11.9).
   - Fichiers des tâches 11.3 et 11.8 : `release-dist` copie ce qui existe déjà, et chacune de ces deux tâches y ajoute ses fichiers et le prouve sur l’archive. Sans eux, l’installation échoue sur la machine vierge (`images/build.sh: not found`).
   - Archive stable : `umask 022` dans la cible, puis `tar --sort=name --mtime='UTC 2020-01-01' --owner=0 --group=0 --numeric-owner --mode='u=rwX,go=rX'`, puis `gzip -n`.
4. Écris `.github/workflows/release.yml` : déclenché par un tag `v*`, il lance `make release-dist VERSION=$GITHUB_REF_NAME`, puis crée la release avec `gh release create`.
   - Go : installé d’après `go.mod`. Le dossier `.github/workflows` date de l’étape 1.
   - Candidate : ajoute `--prerelease` quand le tag contient un `-` (comme `v0.1.0-rc.1`), pour qu’elle ne devienne pas la « dernière » release.
   - Envoi : tout `dist/release`.
   - Sécurité : permission `contents: write` seulement, et chaque action épinglée par le sha complet de son commit.
   - Première exécution : rien ne l’exécute dans cette tâche. Il tourne pour la première fois au tag de la tâche 11.10 : relis-le alors.
5. Écris dans `docs/releases.md` la règle : une release est un tag qui ne bouge jamais, une correction est une nouvelle version.

### Où regarder

- [`Makefile:65-70`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L65-L70) : `ansible-build` : la compilation actuelle, sur le poste de l’opérateur
- [`Makefile:116-118`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L116-L118) : la cible `agent` : binaire statique, à reprendre
- [`go.mod:3`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/go.mod#L3) : `go 1.26.0` : la version de Go qui rend la construction stable
- [`ansible/roles/fire2_worker/tasks/binary.yml:13-30`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/binary.yml#L13-L30) : Ansible copie `dist/` : ce que la release remplace

Notions : CI (intégration continue), Somme sha256.

### La preuve

```bash
V=v0.0.0-quest
A=fire2-$V-linux-amd64.tar.gz
D=$(mktemp -d)
echo "== deux constructions du meme commit"
make -s release-dist VERSION=$V OUT=$D/un >/dev/null 2>&1
make -s release-dist VERSION=$V OUT=$D/deux >/dev/null 2>&1
a=$(sha256sum $D/un/$A 2>/dev/null | cut -d' ' -f1)
b=$(sha256sum $D/deux/$A 2>/dev/null | cut -d' ' -f1)
[ -n "$a" ] && [ "$a" = "$b" ] && echo "reproductible=oui" || echo "reproductible=non"
echo "== somme verifiee"
(cd $D/un && sha256sum -c SHA256SUMS 2>&1 | grep -F "$A")
echo "== contenu"
tar -tzf $D/un/$A | grep -E '/(bin|migrations)/[^/]+$|/rootfs/build-image\.sh$'
echo "== un octet change"
cp $D/un/$A $D/copie.tar.gz
printf 'X' | dd of=$D/copie.tar.gz bs=1 seek=100 conv=notrunc 2>/dev/null
grep -F "$A" $D/un/SHA256SUMS | sed "s/$A/copie.tar.gz/" > $D/SOMME
(cd $D && sha256sum -c SOMME >/dev/null 2>&1 && echo "octet_change_detecte=non" || echo "octet_change_detecte=oui")
rm -rf $D
```

Les deux archives ont la même somme, `sha256sum -c` dit `OK`, l’archive contient les cinq binaires et les migrations, et la copie modifiée d’un octet est refusée.

Prérequis : `tar`, `gzip` et `sha256sum` (présents sur Linux). Aucune machine KVM.

- [ ] deux constructions du même commit donnent la même archive
- [ ] `sha256sum -c` valide l’archive
- [ ] les cinq binaires sont dans `bin/`
- [ ] les migrations sont dans l’archive
- [ ] un octet changé est détecté
- [ ] la recette de l’image est dans l’archive

<details><summary>Trois indices</summary>

1. `go help build` décrit `-trimpath` et `-buildvcs` ; la doc de GNU tar décrit `--sort`, `--mtime` et `--owner`
2. Reproductible veut dire : les mêmes entrées donnent les mêmes octets, donc chaque entrée variable (date, chemin, ordre) est à fixer
3. Que changerait la somme si la CI compilait avec une autre commande que celle de ton poste ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Qu’est-ce qui rend deux constructions du même commit identiques, et pourquoi la CI ne doit-elle utiliser que la cible que tu lances chez toi ?

- `-trimpath` retire le chemin du poste, `-buildvcs=false` retire l’état du dépôt, la version de Go est fixée par `go.mod`, et `umask 022` avec `--mode` fixe les droits des fichiers
- L’archive est stable : fichiers triés, date fixe, propriétaire fixe, `gzip -n` sans nom ni horodatage
- Une seule cible, appelée à la main et par la CI : ce que tu testes est ce que la CI publie

</details>

## 11.3 Épingler le noyau et appeler la recette de l’image

*1 h 15 ; après 11.2*

`images/pins.env` épingle le noyau (dossier daté du bucket S3 public de la CI de Firecracker, avec sa somme sha256) et `images/build.sh OUT` vérifie cette somme avant tout usage, puis appelle `rootfs/build-image.sh dev` (étape 9) : `OUT` reçoit `vmlinux`, `dev.ext4` et `SHA256SUMS`. Une somme fausse est refusée sans rien écrire. Aucun noyau ni rootfs n’est joint aux releases.

Le dépôt ne dit pas où prendre le noyau (`vm.go:158` cherche un fichier `vmlinux` dans `FIRECRACKER_IMAGE_DIR`) et le playbook saute le téléchargement quand les deux URL sont vides : le worker démarre sans noyau. L’image `dev` a sa recette depuis l’étape 9 ; il manque le noyau épinglé et un point d’entrée unique. Le guide de Firecracker prend le dossier daté le plus récent du bucket, reconstruit chaque semaine d’après la recherche (liste du 23/12/2026) : « noyau 6.18 » n’est pas une version.

### Le travail

1. Lance d’abord les commandes de la preuve : `images/build.sh` n’existe pas, elles échouent. Les marqueurs sont calculés par les commandes elles-mêmes, il n’y a pas de script de test à écrire.
2. Fige le noyau dans `images/pins.env`.
   - Dossier daté : celui du bucket `spec.ccfc.min/firecracker-ci/`, de la forme `AAAAMMJJ-<suffixe>`, que le guide de Firecracker cherche.
   - Fichiers : les noms du `vmlinux` 6.18 et de sa `.config`, avec leurs sommes sha256 (`KERNEL_SHA256` pour le `vmlinux`), calculées une fois à la main.
   - `kernel/check-config.sh` (tâche 4.6) doit passer sur cette `.config`.
   - Image Ubuntu : inutile de l’épingler ici, car `rootfs/images/dev/Dockerfile` (tâche 9.2) épingle déjà le digest d’`ubuntu:24.04` et la somme de Node.
3. Écris `images/build.sh OUT` : il vérifie chaque somme, pose l’agent, puis appelle `rootfs/build-image.sh dev`.
   - Sommes : chacune est vérifiée avant d’utiliser le fichier. En cas d’écart, une ligne `FIX:` nomme le fichier fautif (par exemple `vmlinux`), le code est non nul et `OUT` reste vide.
   - Emplacement de l’agent : là où `rootfs/build-image.sh` le lit (`dist/agent`, comme `make agent`). Non vérifié ici : relis `rootfs/build-image.sh` tel que 9.3 l’a laissé, qui appelle `install-agent.sh` sur `dist/agent` et écrit `dist/images/dev.ext4`.
   - Source de l’agent : `AGENT_BIN`. Sans lui, `build.sh` extrait `bin/agent` de l’archive `dist/release/fire2-*-linux-amd64.tar.gz` de la tâche 11.2.
   - `fire2 install` donnera `AGENT_BIN` en 11.7. La preuve ci-dessous le pose elle-même, car elle construit la release ailleurs que dans `dist/release`.
   - `RECIPE=/chemin/pins.env` désigne d’autres entrées : c’est ce qui permet le test d’une somme fausse.
4. Écris dans `OUT` : `vmlinux`, `vmlinux.config`, `dev.ext4` et `SHA256SUMS`, puis ajoute quelques lignes à `docs/kernel.md` (tâche 4.6).
   - Releases sans noyau ni image : la politique de Canonical limite la redistribution d’Ubuntu modifié, et diffuser un `vmlinux` oblige à fournir ses sources GPL-2.0. Ce n’est pas un avis juridique.
   - Durée de la recette : note celle que tu viens de mesurer (aucune mesure n’existe encore).
   - Dossier daté disparu du bucket : garde une copie du `vmlinux` et de sa somme ailleurs que dans une release.
5. Fais copier `images/` (`build.sh`, `pins.env`) par `release-dist` dans l’archive de la tâche 11.2 : la machine vierge ne lit que l’archive, jamais ton dépôt.

### Où regarder

- [`internal/packages/sandboxmgr/vm.go:154-161`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L154-L161) : où le worker cherche `vmlinux` et l’erreur qu’il rend
- [`rootfs/install-agent.sh:33-41`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L33-L41) : les outils exigés (`debugfs`, `e2fsck`) et le contrôle « binaire statique »
- [`Makefile:120-127`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L120-L127) : `make rootfs` : la cible de base que la recette de 9.2 prolonge
- [`ansible/roles/fire2_worker/tasks/firecracker_images.yml:25-43`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/firecracker_images.yml#L25-L43) : les deux téléchargements sans somme obligatoire, sautés quand l’URL est vide
- [`docs/getting-started.md:134-146 (Firecracker)`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/getting-started.md#L134-L146) : le bucket `spec.ccfc.min` et le choix du dossier daté le plus récent

Notions : Recette (plutôt qu’image publiée), Somme sha256.

### La preuve

```bash
D=$(mktemp -d)
mkdir -p $D/faux $D/archive
make -s release-dist VERSION=v0.0.0-quest OUT=$D/rel >/dev/null 2>&1
tar -xzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz -C $D/archive --strip-components=1
echo "images_dans_archive=$(tar -tzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz 2>/dev/null | grep -cE '/images/(build\.sh|pins\.env)$')"
echo "== recette"
AGENT_BIN=$D/archive/bin/agent bash images/build.sh $D/out >$D/build.log 2>&1; code=$?
echo "build_exit=$code"
(cd $D/out && sha256sum -c SHA256SUMS >/dev/null 2>&1 && echo "sommes_sortie=ok" || echo "sommes_sortie=ecart")
e2fsck -fn $D/out/dev.ext4 >/dev/null 2>&1 && echo "rootfs_e2fsck=propre" || echo "rootfs_e2fsck=erreur"
debugfs -R 'stat /usr/local/bin/fire2-agent' $D/out/dev.ext4 2>/dev/null | grep -q '^Inode:' && echo "agent_dans_image=oui" || echo "agent_dans_image=non"
echo "== somme fausse"
sed 's/^KERNEL_SHA256=.*/KERNEL_SHA256=0000000000000000000000000000000000000000000000000000000000000000/' images/pins.env > $D/pins-faux.env
RECIPE=$D/pins-faux.env AGENT_BIN=$D/archive/bin/agent bash images/build.sh $D/faux >$D/faux.log 2>&1; c=$?
echo "somme_fausse_refusee_sans_ecriture=$([ $c -ne 0 ] && [ -z "$(ls -A $D/faux)" ] && grep -q '^FIX:.*vmlinux' $D/faux.log && echo oui || echo non)"
rm -rf $D
```

La construction se termine, `SHA256SUMS` valide les fichiers de `OUT`, le rootfs passe `e2fsck`, l’agent est dans l’image, et une recette dont la somme du noyau est fausse est refusée sans rien écrire.

Docker, `e2fsprogs` et un accès Internet sont nécessaires (l’image `dev` fait plusieurs Gio sur disque : non mesuré ici). La preuve construit elle-même la release dans un dossier temporaire, en extrait `bin/agent` et le donne à la recette par `AGENT_BIN`.

- [ ] la recette est dans l’archive de la release
- [ ] la construction se termine bien
- [ ] les fichiers de sortie correspondent à `SHA256SUMS`
- [ ] le rootfs est un ext4 sans erreur
- [ ] l’agent est dans l’image
- [ ] une somme fausse est refusée, sans rien écrire

<details><summary>Trois indices</summary>

1. `docs/getting-started.md` de Firecracker décrit où se télécharge le noyau de la CI
2. Un fichier lu ou utilisé avant d’avoir été vérifié est déjà une entrée non fiable : où place-t-on la comparaison ?
3. Que se passe-t-il si le bucket supprime son dossier daté demain, et qui s’en aperçoit en premier ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi publier une recette plutôt que l’image, et que dois-tu garder hors de la release pour que la recette marche encore dans un an ?

- Une image modifiée d’Ubuntu et un noyau GPL ont des conditions de redistribution ; une recette n’en a pas, chacun télécharge chez la source
- Le bucket de la CI de Firecracker n’est pas à toi : son dossier daté peut disparaître, donc une copie du noyau et de sa somme est à garder à part
- La somme est vérifiée avant usage : un fichier non vérifié est déjà une entrée non fiable

</details>

## 11.4 `fire2 doctor` couvre toute une installation

*1 h 45 ; après 11.1*

`fire2 doctor` contrôle aussi l’architecture, les outils, le disque, les ports, Docker, la plage des veth et trois réglages de sécurité de l’hôte (SMT, KSM, swap), en plus des contrôles de l’étape 7 (dont `xsave`, `nft` et `ip`). Il lit une racine factice avec `--root` et rapporte tout d’un coup. `--pre-install` est le mode de l’installateur.

Le doctor de l’étape 7 couvre KVM, cgroup v2, `dm_thin_pool` et le noyau hôte, mais pas ce dont l’installateur a besoin. Le worker s’arrête au premier échec de `Validate` (`jailer.go:114`), Ansible fait ses contrôles à part (`main.yml:7-21`), et `fire2-thinpool-up` plante sur un `thin_check` absent (`fire2-thinpool-up:47`). Un inconnu doit voir tous ses manques en une fois, avant d’installer quoi que ce soit.

### Le travail

1. Écris d’abord les quatre tests du doctor.
   - `TestDoctorEmptyRootReportsEveryFailure` : une racine vide donne au moins 4 `FAIL`, tous rapportés.
   - `TestDoctorToolsFromRoot` : une commande absente de la racine compte comme absente, même si la machine de test l’a.
   - `TestDoctorHostSecurityWarns` : SMT, KSM et swap actifs donnent chacun un `WARN`, jamais un `FAIL`.
   - `TestDoctorVethRangeOverlap` : une route de l’hôte qui recouvre la plage des veth donne un `FAIL`.
   - `TestDoctorOneFixPerFailure` de la tâche 7.1 doit rester vert : même format, `FIX:` en début de ligne.
2. Ajoute `--root DIR` au doctor de 7.1 : le `fs.FS` devient `os.DirFS(DIR)`, les commandes se cherchent sous `DIR/usr/bin`, `DIR/usr/sbin`, `DIR/bin` et `DIR/sbin` (pas par `exec.LookPath`), les ports se lisent dans `DIR/proc/net/tcp`. Les contrôles de 7.1 (`xsave`, `nft`, `ip`, `nft_table`) viennent du `NetProbe` de 6.10 (outils présents, essai de table) : remplis-le depuis `DIR` quand `--root` est donné, sans lancer l’`nft` de ta machine. Une racine sans `nft` donne `FAIL nft`.
3. Ajoute les contrôles qui manquent à ceux de l’étape 7 : architecture x86_64 ; page du noyau de 4 Kio ; commandes `dmsetup`, `losetup`, `thin_check`, `thin_dump`, `mke2fs`, `e2fsck`, `debugfs`, `file` et `docker`, avec `docker compose version` qui rend 0 ; famille Debian (`ID` ou `ID_LIKE` de `/etc/os-release` contient `debian` ou `ubuntu` : Debian lui-même n’a pas d’`ID_LIKE`). Une seule ligne `FAIL tools` liste les commandes absentes.
4. Ajoute les contrôles des UID du jailer, des disques, des ports et de la plage des veth.
   - UID : plage du jailer sans chevauchement avec `/etc/subuid`, `/etc/subgid`, `passwd` et `group`. Appelle `sandboxmgr.CheckUIDRange`, ne la recopie pas.
   - Disque : `/srv/jailer` et le dossier des images sur le même système de fichiers et sans `nodev` ; place libre pour le fichier creux du pool (20 Gio par défaut).
   - Ports : 8081, 7001, 5432 et 7002 (le port du worker, tâche 3.8) libres.
   - `FAIL veth` : la plage des veth (`FIRE2_NET_VETH_CIDR`, sinon le défaut de l’ADR de la tâche 6.1) recouvre une route de `DIR/proc/net/route` ou `100.64.0.0/10`, le réseau privé du tailnet.
   - Comparaison : la même que `ValidateNet` (tâche 6.10). Sors-la dans une fonction que les deux appellent.
5. Ajoute trois `WARN` de sécurité de l’hôte, ceux que Firecracker recommande pour séparer des locataires (`docs/prod-host-setup.md`).
   - `smt` : quand `sys/devices/system/cpu/smt/control` vaut `on`.
   - `ksm` : quand `sys/kernel/mm/ksm/run` vaut `1`.
   - `swap` : quand `proc/swaps` a une ligne de plus que son en-tête.
   - Un fichier absent n’avertit pas.
   - Chaque `FIX:` dit la commande qui règle le point et rappelle que le risque compte si tu fais tourner du code qui n’est pas le tien (déduction : tes propres agents ne sont pas des locataires).
6. Ajoute `--pre-install`, le mode de `fire2 install`, qui change la gravité de trois contrôles.
   - `forward` et `ip_forward` (tâche 7.5) : de `FAIL` à `WARN`, avec leur `FIX:`. `ip_forward` est posé par l’installateur, et `forward` (la chaîne de Docker) ne gêne que `network: "internet"`, dont le défaut est `off`.
   - `xsave` absent : de `WARN` à `FAIL` (`TestDoctorPreInstallXsaveFails`). Le `FIX:` dit que Firecracker ne démarre alors aucune VM sans le script de lancement hors dépôt, que `install` ne pose pas.
   - Noyau de 7.1 (noyau amont non corrigé de la faille TAP) : reste un `FAIL`. Il n’empêche pas l’installation de marcher, mais l’hôte serait exposé dès le premier TAP.
   - `FIX:` de `/dev/kvm` (7.1) : complète-le avec GCE (`--enable-nested-virtualization`) et EC2 (`modify-instance-cpu-options`, virtualisation imbriquée).
   - Hetzner Cloud : la recherche n’a qu’un document tiers qui dit que KVM y est absent. Écris-le comme « non confirmé ».

### Où regarder

- [`internal/packages/sandboxmgr/jailer.go:114-140`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114-L140) : `Validate` : ce que le worker vérifie déjà, et où il s’arrête au premier échec
- [`internal/packages/sandboxmgr/jailer.go:142`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L142) : `CheckUIDRange(base, count, etcDir)` : le dossier est un paramètre, donc réutilisable avec `--root`
- [`ansible/roles/fire2_worker/tasks/main.yml:7-21`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/main.yml#L7-L21) : le contrôle KVM et architecture d’Ansible
- [`ansible/roles/fire2_worker/files/fire2-thinpool-up:47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L47) : `thin_check` : le premier endroit où son absence se voit
- [`ansible/roles/fire2_worker/defaults/main.yml:78-83`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L78-L83) : `/srv/jailer` : sans `nodev`, même système de fichiers que les images
- [`docs/prod-host-setup.md:351-419 (Firecracker)`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/prod-host-setup.md#L351-L419) : swap, SMT et KSM : ce que Firecracker recommande de régler sur l’hôte

Notions : fire2 doctor.

### La preuve

```bash
R=$(mktemp -d)
mkdir -p $R/etc $R/proc/net $R/sys/kernel/mm/ksm $R/sys/devices/system/cpu/smt $R/dev
printf 'ID=fedora\nID_LIKE="rhel fedora"\n' > $R/etc/os-release
echo 1 > $R/sys/kernel/mm/ksm/run
echo on > $R/sys/devices/system/cpu/smt/control
printf 'Filename\tType\tSize\tUsed\tPriority\n/swapfile\tfile\t1024\t0\t-2\n' > $R/proc/swaps
printf 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT\neth0\t0000C80A\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0\n' > $R/proc/net/route
echo "== doctor sur une machine factice"
out=$(go run ./cmd/fire2 doctor --root $R 2>&1); code=$?
echo "$out" | grep -E '^(FAIL|WARN) |^FIX:'
f=$(echo "$out" | grep -c '^FAIL ')
x=$(echo "$out" | grep -c '^FIX:')
[ "$code" -eq 1 ] && [ "$f" -ge 4 ] && [ "$x" -ge "$f" ] && echo "tous_les_echecs_ont_un_fix=oui" || echo "tous_les_echecs_ont_un_fix=non"
echo "== tests"
go test -count=1 -v -run '^(TestDoctorEmptyRootReportsEveryFailure|TestDoctorOneFixPerFailure|TestDoctorHostSecurityWarns|TestDoctorVethRangeOverlap)$' ./internal/... 2>&1 | grep -E '^--- (PASS|FAIL)'
rm -rf $R
```

Au moins quatre lignes `FAIL`, chacune suivie d’un `FIX:`, `docker` signalé absent, la plage des veth refusée, SMT, KSM et swap signalés en `WARN`, le code de sortie 1, et les quatre tests au vert.

Aucune machine KVM : une racine factice joue la machine cassée, et les commandes se cherchent dans elle, pas sur ta machine. Elle a SMT et KSM actifs, un swap, et une route qui recouvre la plage des veth par défaut (10.200.0.0/19, tâche 6.1).

- [ ] plusieurs échecs sont rapportés d’un coup, chacun avec son `FIX:`, et le code de sortie est 1
- [ ] une commande absente de la racine est signalée
- [ ] une plage de veth qui recouvre une route de l’hôte est refusée
- [ ] SMT, KSM et swap sont des avertissements
- [ ] les quatre tests passent

<details><summary>Trois indices</summary>

1. `io/fs.FS` et `testing/fstest.MapFS` permettent de construire un faux `/sys` en mémoire ; `os.DirFS` lit un vrai dossier
2. Un tableau de contrôles indépendants où chacun rend un résultat, jamais une erreur qui sort de la boucle
3. Que doit afficher le `FIX:` pour qu’on puisse le corriger sans ouvrir le code ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le doctor lit-il un système de fichiers et des commandes injectés plutôt que `/proc` et `exec` directement, et pourquoi SMT, KSM et swap sont-ils des avertissements et non des échecs ?

- Sans injection, tester l’absence de KVM demande une machine sans KVM ; avec une racine factice, un test ou une preuve la fabrique en une ligne
- Un inconnu qui corrige un échec puis en découvre un autre recommence trois fois : tout dire d’un coup lui fait gagner ces allers-retours
- SMT, KSM et swap ne gênent pas le fonctionnement : ils comptent si des locataires qui ne se font pas confiance partagent la machine (Firecracker les recommande dans ce cas), donc un `WARN` suffit tant que seuls tes agents tournent

</details>

## 11.5 Un script d’installation qui refuse un octet changé

*1 h 30 ; après 11.2*

`install.sh` télécharge l’archive d’une release, la compare à la somme gravée dans le script lui-même, et refuse avant d’écrire quoi que ce soit si un octet diffère. Aucun tag n’est poussé ici.

Aujourd’hui Ansible vérifie Firecracker et `dbmate` par `checksum:`, mais les binaires de fire2 (`worker`, `api`) viennent du poste de l’opérateur, sans somme connue à l’avance. Si la somme est lue sur le même serveur que l’archive, un serveur modifié modifie les deux : seule une somme écrite dans `install.sh`, lu avant d’être lancé, couvre ce cas.

### Le travail

1. Écris `test/install/verify.sh` d’abord : il construit une release locale, la sert sur `127.0.0.1`, lance `install.sh` en `FIRE2_VERIFY_ONLY=1` sur l’archive intacte (succès), sur une archive dont un octet a changé (refus), puis sur une archive remplacée avec un `SHA256SUMS` réécrit pour elle (refus). Il est rouge tant que `install.sh` n’existe pas.
2. Écris `deploy/install.sh` en `sh` POSIX, une centaine de lignes : refus hors x86_64 et hors root (sauf `FIRE2_VERIFY_ONLY=1`) ; téléchargement de l’archive et de `SHA256SUMS` depuis `FIRE2_BASE_URL` (par défaut l’URL de la release GitHub de `FIRE2_VERSION`) dans un dossier temporaire ; calcul du sha256 de l’archive.
3. La somme attendue ne vient pas du serveur de fichiers : `release-dist` l’écrit dans la copie d’`install.sh` publiée avec la release.
   - `@ARCHIVE_SHA256@` : remplacé par la somme de l’archive. `@VERSION@` : remplacé de même, c’est la valeur par défaut de `FIRE2_VERSION` dans la copie publiée ; la variable d’environnement la remplace pour les tests.
   - Une archive modifiée, ou une archive et un `SHA256SUMS` réécrits ensemble, se heurtent à la somme que l’utilisateur a lue dans le script.
4. Vérifie avant d’extraire. En cas d’écart : une ligne `FIX:`, code de sortie 1, rien d’écrit hors du dossier temporaire, qui est supprimé. `FIRE2_ROOT` préfixe tous les chemins d’installation, pour les tests. Avec `FIRE2_VERIFY_ONLY=1`, le script affiche `verified <archive>` et s’arrête ; sinon il extrait et lance `bin/fire2 install --from <dossier extrait>` (tâches 11.6 à 11.10 ; `--from` vaut par défaut le dossier parent de `bin/`).
5. Dans le README, donne deux commandes : télécharger `install.sh`, puis `sudo sh install.sh`, avec « lis-le entre les deux ». Pas de `curl | sh` comme forme principale. Fais envoyer `install.sh` par le workflow avec l’archive et `SHA256SUMS`.
6. Ne pousse aucun tag ici : un tag ne bouge jamais (`docs/releases.md`), et l’archive ne contient pas encore l’installateur. Le premier tag, `v0.1.0-rc.1`, sort à la tâche 11.10.

### Où regarder

- [`ansible/roles/fire2_worker/tasks/firecracker.yml:7-12`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/firecracker.yml#L7-L12) : un téléchargement déjà vérifié par `checksum:` : le modèle à garder
- [`ansible/roles/fire2_orchestrator/defaults/main.yml:6-12`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_orchestrator/defaults/main.yml#L6-L12) : la somme de `dbmate` épinglée dans le dépôt, hors du serveur de fichiers
- [`Makefile:65-70`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L65-L70) : ce que `ansible-build` remplace : la compilation sur le poste de l’opérateur

Notions : Somme sha256.

### La preuve

```bash
V=v0.0.0-quest
D=$(mktemp -d)
mkdir -p $D/srv $D/racine
make -s release-dist VERSION=$V OUT=$D/srv >/dev/null 2>&1
python3 -m http.server 18099 --bind 127.0.0.1 --directory $D/srv >/dev/null 2>&1 &
S=$!
sleep 1
run() { FIRE2_ROOT=$D/racine FIRE2_VERIFY_ONLY=1 FIRE2_VERSION=$V FIRE2_BASE_URL=http://127.0.0.1:18099 sh $D/srv/install.sh 2>&1; echo "exit=$?"; }
echo "== archive intacte"
run | tail -n 2
echo "== un octet change dans l'archive"
printf 'X' | dd of=$D/srv/fire2-$V-linux-amd64.tar.gz bs=1 seek=100 conv=notrunc 2>/dev/null
run | tail -n 3
echo "== archive et SHA256SUMS remplaces ensemble"
echo "autre contenu" | gzip -n > $D/srv/fire2-$V-linux-amd64.tar.gz
(cd $D/srv && sha256sum fire2-$V-linux-amd64.tar.gz > SHA256SUMS)
run | tail -n 3
echo "ecrit_apres_refus=$(find $D/racine -mindepth 1 | wc -l)"
kill $S
rm -rf $D
```

L’archive intacte est vérifiée (`exit=0`), les deux archives altérées sont refusées avec un `FIX:` (`exit=1` deux fois), et rien n’est écrit dans la racine d’installation.

Prérequis : `python3` (serveur de fichiers local) et `make`. Rien n’est installé sur ta machine : `FIRE2_VERIFY_ONLY=1` s’arrête après la vérification.

- [ ] l’archive intacte est vérifiée
- [ ] l’archive intacte sort avec 0
- [ ] les deux archives altérées sortent avec 1
- [ ] chaque refus donne une ligne `FIX:`
- [ ] rien n’est écrit après un refus

<details><summary>Trois indices</summary>

1. `sha256sum -c` lit une liste `somme  nom` ; `sha256sum` seul calcule une somme à comparer à une chaîne
2. Le serveur de fichiers est un tiers : tout ce qui vient de lui, somme comprise, est une entrée non fiable
3. Que doit voir l’utilisateur sur son disque si la vérification échoue ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la somme attendue est-elle écrite dans `install.sh` et non lue dans `SHA256SUMS` à côté de l’archive ?

- Un attaquant qui change l’archive sur le serveur change aussi le fichier de sommes qui s’y trouve : la vérification passe
- Le script est lu par l’utilisateur au tag de la release, donc la somme qu’il porte est celle qu’on a relue, pas celle du serveur
- Cela protège d’un miroir ou d’un serveur de fichiers altéré, pas d’une release compromise sur GitHub, d’où vient aussi `install.sh` : pour ce cas, la somme de `install.sh` se publie ailleurs (README, billet) ou se signe

</details>

## 11.6 `fire2 install` pose les fichiers du worker

*1 h 45 ; après 11.2, 11.4*

`fire2 install --role worker --orchestrator <adresse> --worker-token <jeton>` lance `doctor --pre-install`, puis pose les binaires, `worker.env`, l’unité du worker et un lien `/usr/local/bin/fire2`, et écrit un manifeste. Relancé, il ne change rien. Il ne démarre rien : Firecracker, le pool et les images viennent à la tâche 11.7.

Poser un worker, c’est aujourd’hui sept fichiers de tâches Ansible (`fire2_worker/tasks/main.yml:23-29`), un poste avec Python et Ansible et une clé SSH. Il s’agit de le faire depuis l’archive de release, par un seul programme que tu peux tester dans une racine factice. Depuis l’étape 3 le worker refuse de démarrer sans `WORKER_TOKEN` : l’installateur doit donc le recevoir.

### Le travail

1. Écris les tests d’abord, sur une racine factice (`--root DIR`) : `TestInstallRefusesWhenDoctorFails` (rien n’est écrit), `TestInstallTwiceChangesNothing` (le second passage rapporte `changed=0`) et `TestInstallManifestListsEveryFile`.
   - `--root` implique un exécuteur factice : ni `systemctl` ni `chown` réels. Chaque commande est écrite dans `DIR/.commandes`, créé au premier appel.
2. Mets en un seul exemplaire ce qui peut l’être, dans `deploy/host/`.
   - `deploy/host/` : `fire2-thinpool-up`, `fire2-thinpool-import-base` et `fire2-thinpool.service` (ce ne sont pas des modèles). Ajoute `deploy/embed.go` (un paquet `deploy`, `//go:embed host`), car `go:embed` ne sort pas de son paquet. Ansible les lit là (`src:`).
   - Restent à Ansible : les trois modèles `.j2` (`thinpool.conf`, `fire2-worker.service`, `worker.env`), car `{{ thinpool_name }}` n’est pas une syntaxe de `text/template`.
   - `fire2 install` a ses propres modèles Go. `TestWorkerEnvKeysMatchAnsible` compare leurs noms de variables à ceux de `worker.env.j2`, et la valeur de `WORKER_PORT` à `worker_port` de `defaults/main.yml`. Le reste du rendu n’est pas comparé.
   - Exceptions : une courte liste de clés facultatives dans le test, celles qu’Ansible n’écrit que si elles sont définies et que l’installateur ne connaît pas. Une ligne de raison par clé.
3. Écris `fire2 install --role worker --from DIR --orchestrator HOST:PORT --worker-token JETON`.
   - `--from` : `DIR` est l’archive extraite (par défaut le dossier parent de `bin/`).
   - `--orchestrator` : pas de valeur par défaut, pour ne jamais pointer vers une machine qui n’est pas la tienne.
   - Jeton : il vient de l’opérateur de l’orchestrateur (`cmd/workertoken`, tâche 3.5) ; le rôle `all` le calcule lui-même (tâche 11.9). Une ligne de commande se lit dans `ps` : `FIRE2_WORKER_TOKEN` donne le même jeton par l’environnement, et il prime.
   - `WORKER_PORT=7002` dans `worker.env` : le port que 3.8 fixe dans Ansible et que 16.15 demande d’ouvrir. Sans lui, le worker écoute sur un port tiré au hasard (`cmd/worker/main.go` : `WORKER_PORT` vide donne `0`).
   - `WORKER_ID` dans `worker.env` : le nom d’hôte, ou la valeur déjà écrite, qui n’est jamais changée.
   - Ordre : `doctor --pre-install` (un échec arrête avant toute écriture), `/opt/fire2` en `root:root` 0755, `worker`, `fire2-shim` et `fire2` dans `/opt/fire2`, le lien `/usr/local/bin/fire2`, `worker.env` (0600), l’unité, `/etc/sysctl.d/99-fire2.conf` (`net.ipv4.ip_forward=1`, 0644, puis `sysctl --system` ; le worker ne le pose qu’au démarrage, tâche 7.3, ceci le rend persistant), `daemon-reload`.
   - `--no-start` : pose tous les fichiers (et, avec 11.7, Firecracker, le pool et les images) mais n’écrit ni `ORCHESTRATOR_GRPC_ADDR` ni `WORKER_TOKEN` et n’active pas `fire2-worker` ; `--orchestrator` et `--worker-token` y sont facultatifs. `fire2 worker join` (tâche 16.15) les écrit et démarre le service.
   - Unité : mêmes `After=` (déjà `nftables.service docker.service tailscaled.service`, tâche 6.4) et `Requires=` que celle d’Ansible, plus `tailscaled.service` dans `Wants=`. Sans `WORKER_ADVERTISED_HOST`, le worker lit l’IP Tailscale au démarrage (`cmd/worker/main.go:51-58`) et `CheckBind` refuse une adresse vide. Non mesuré ici : le temps de démarrage de `tailscaled`.
4. Fais comparer chaque action à l’existant (somme du fichier, contenu de l’unité) et rapporter `changed` ou `unchanged`.
   - `--dry-run` : imprime une ligne `would …` par action et n’écrit rien.
   - Fin de sortie : la ligne `fire2 install: done`, puis, seule, la dernière ligne `changed=N unchanged=M`.
   - Les autres `WARN` du doctor n’arrêtent rien : `install` les répète en fin de sortie, avant ces deux lignes.
   - `xsave` : sans lui, Firecracker refuse de démarrer une VM (4.3, 7.1, `docs/ARCHITECTURE.md:90`). `doctor --pre-install` en fait un `FAIL` (tâche 11.4), donc `install` s’arrête avant d’écrire.
   - `--ignore-doctor` n’existe que pour les tests en racine factice, jamais pour une vraie machine.
5. Écris le manifeste `/etc/fire2/manifest.json` en dernier, un objet JSON `{"entries":[…]}` avec une entrée par fichier, lien et unité posés.
   - Champs : `path`, `kind` (`file`, `link` ou `unit`), `sha256` (fichiers et unités) et `already-existed`.
   - `already-existed` : booléen, `true` pour ce qui préexistait ; la valeur est conservée au second passage.
   - Rôle worker : au moins 7 entrées, soit `worker`, `fire2-shim`, `fire2`, `worker.env`, le lien `/usr/local/bin/fire2`, l’unité et `99-fire2.conf`.
   - Usage : la désinstallation en option (tâche 11.11) ne retirera que ces entrées ; sans elle, c’est la liste de ce qu’il faut enlever à la main.

### Où regarder

- [`ansible/roles/fire2_worker/tasks/main.yml:23-29`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/main.yml#L23-L29) : l’ordre des sept fichiers de tâches à reproduire
- [`ansible/roles/fire2_worker/tasks/binary.yml:1-10`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/binary.yml#L1-L10) : `/opt/fire2` en `root:root`, et pourquoi
- [`ansible/roles/fire2_worker/templates/worker.env.j2:1-20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/worker.env.j2#L1-L20) : les variables du worker à écrire
- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:15-22`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L15-L22) : l’unité : `EnvironmentFile`, `ExecStart`, `Restart`

Notions : Idempotence, Manifeste d’installation, Unité systemd.

### La preuve

```bash
D=$(mktemp -d)
R=$D/racine
make -s release-dist VERSION=v0.0.0-quest OUT=$D/rel >/dev/null 2>&1
mkdir $D/archive
tar -xzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz -C $D/archive --strip-components=1
go build -o $D/fire2 ./cmd/fire2
F="$D/fire2 install --role worker --orchestrator 127.0.0.1:7001 --worker-token jeton-essai --root $R --from $D/archive"
echo "== sans --ignore-doctor"
$F >$D/refus.txt 2>&1; code=$?
n=$(find $R -type f 2>/dev/null | wc -l)
echo "refus_sans_ecriture=$([ $code -ne 0 ] && [ $n -eq 0 ] && grep -q '^FIX:' $D/refus.txt && echo oui || echo non)"
echo "== plan"
echo "actions_planifiees=$($F --ignore-doctor --dry-run | grep -c '^would ')"
echo "== premier passage"
$F --ignore-doctor | tail -n 1
echo "== second passage"
$F --ignore-doctor | tail -n 1
echo "== worker.env et manifeste"
w=$R/opt/fire2/worker.env
echo "worker_env_prive_et_jeton=$([ "$(stat -c %a $w)" = 600 ] && grep -q '^WORKER_TOKEN=jeton-essai$' $w && echo oui || echo non)"
echo "manifeste_entrees=$(jq '.entries | length' $R/etc/fire2/manifest.json)"
rm -rf $D
```

Sans `--ignore-doctor`, l’installation refuse et n’écrit rien. Le plan liste des actions, le premier passage en change beaucoup, le second n’en change aucune, `worker.env` est privé et porte le jeton, et le manifeste a plusieurs entrées.

Pas de root ni de KVM : l’installation se fait dans une racine factice. Les vraies commandes sont prouvées à la tâche 11.10.

- [ ] le doctor bloque l’installation avant toute écriture
- [ ] le premier passage change des choses
- [ ] le second passage ne change rien
- [ ] `worker.env` est privé et porte le jeton
- [ ] le manifeste liste ce qui a été posé

<details><summary>Trois indices</summary>

1. `embed` (`//go:embed`) place des fichiers du dépôt dans le binaire ; le dossier doit être dans le même paquet ou en dessous
2. Idempotent : appliquer deux fois donne le même état qu’une fois, donc chaque action commence par lire l’état
3. Quelle interface remplace `exec.Command` pour qu’un test enregistre les appels sans les lancer ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `fire2 install` est-il testé dans une racine factice, et qu’est-ce qui ferait échouer le test « second passage sans changement » ?

- Une racine factice permet de tester l’ordre et les fichiers sans root, sans KVM et sans toucher à la machine du développeur
- Une action qui compare mal (date, mode, contenu rendu autrement) réécrit un fichier identique et rapporte un changement
- L’idempotence rend l’installation relançable après une panne au milieu : c’est ce qui permet de la corriger en la relançant

</details>

## 11.7 `fire2 install` pose Firecracker, le pool et les images

*1 h 45 ; après 11.3, 11.6*

`fire2 install --role worker` pose aussi Firecracker et le jailer épinglés, le pool dm-thin, le noyau et l’image `dev` de la recette, puis démarre le service du worker. Il refuse un binaire dont la somme ne correspond pas. Relancé, il ne change rien.

Les versions et les sommes épinglées vivent aujourd’hui dans `ansible/roles/fire2_worker/defaults/main.yml` (étape 4) : rien n’existe pour que l’installateur les lise sans Ansible, et `deploy/pins.env` n’existe nulle part. Les scripts du pool et leur unité marchent déjà (`fire2-thinpool-up`) : il s’agit de les poser depuis l’archive et de les lancer dans le bon ordre.

### Le travail

1. Écris d’abord les cinq tests.
   - `TestInstallPinsMatchAnsible` : `deploy/pins.env` et `defaults/main.yml` du rôle worker donnent la même version de Firecracker et les mêmes sommes du tarball, de `firecracker` et de `jailer`. `dbmate` s’y ajoute en 11.9.
   - `TestInstallPoolBeforeWorker` : l’enregistreur voit le pool avant le worker.
   - `TestInstallBuildSetsAgentBin` : la fonction qui prépare la commande de construction porte `AGENT_BIN=<--from>/bin/agent`, que le test lit sans l’exécuter. Le mode `--offline` ne passe pas par elle.
   - `TestInstallRefusesAWrongSum` : une somme fausse est refusée, rien n’est posé.
   - `TestInstallNoStartLeavesServiceStopped` : avec `--no-start`, l’enregistreur ne voit ni `enable` ni `start` de `fire2-worker`.
2. Crée `deploy/pins.env` (embarqué comme `deploy/host/`) avec les valeurs de l’étape 4, et de fausses entrées pour les tests.
   - Variables : `FIRECRACKER_VERSION`, `FIRECRACKER_TARBALL_SHA256`, `FIRECRACKER_SHA256`, `JAILER_SHA256` ; 11.9 y ajoute `DBMATE_VERSION` et `DBMATE_SHA256`. Le script de montée (17.5) réécrit les quatre premières.
   - `test/install/fausses-entrees.sh DIR` crée dans `DIR` de petits fichiers `firecracker`, `jailer`, `vmlinux` et `dev.ext4`, et un `pins.env` avec leurs sommes.
   - `--offline DIR` (tests) remplace le téléchargement et la construction par ces fichiers, vérifiés par les mêmes sommes.
3. Pose Firecracker et jailer : tarball de la release officielle vérifié par sa somme, puis somme de chacun des deux binaires comparée à `pins.env` (celles que le worker revérifie au démarrage, tâche 4.2), puis copie dans `/opt/fire2/firecracker/`. `worker.env` reçoit `FIRE2_FIRECRACKER_VERSION`, `FIRE2_FIRECRACKER_SHA256` et `FIRE2_JAILER_SHA256`. Les deux sommes se vérifient avant de poser l’un ou l’autre. En cas d’écart : `FIX:`, code non nul, rien posé.
4. Pose le pool : `/etc/fire2/thinpool.conf`, les scripts dans `/usr/local/sbin`, l’unité `fire2-thinpool.service`, puis `systemctl enable --now fire2-thinpool`. N’arrête jamais cette unité : elle refuse l’arrêt manuel (`RefuseManualStop=yes`) pour qu’un redémarrage du pool ne tue pas les VM.
5. Construis le noyau et l’image par `AGENT_BIN=<--from>/bin/agent images/build.sh <tmp>` (tâche 11.3), puis installe-les.
   - `AGENT_BIN` : le dossier `--from` contient `bin/agent` (tâche 11.2), et la machine vierge n’a pas de `dist/release/`.
   - Copie dans `/opt/fire2/firecracker/images/`, puis `fire2-thinpool-import-base dev <dev.ext4>` (tâche 9.6), qui imprime `imported` ou `unchanged`.
   - Seule `dev` est posée : l’image `minimal` de l’étape 9, acceptée par l’API, n’existe pas sur une machine installée (non vérifié ici : ce que répond alors la création). `docs/install.md` (tâche 11.10) le dit.
   - Ne reconstruis rien si les entrées n’ont pas changé.
6. Démarre avec `systemctl enable --now fire2-worker` et attends 20 s sans redémarrage (`NRestarts=0`), comme `systemd.yml`. Avec `--no-start` (tâche 11.6), saute `systemctl enable --now fire2-worker` et cette attente : le service reste arrêté jusqu’à `fire2 worker join` (tâche 16.15). Le vrai téléchargement et la vraie construction sont prouvés à la tâche 11.10, pas ici.

### Où regarder

- [`ansible/roles/fire2_worker/tasks/thinpool.yml:25-70`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/thinpool.yml#L25-L70) : scripts, unité, import de la base dans le pool
- [`ansible/roles/fire2_worker/tasks/firecracker.yml:7-12`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/firecracker.yml#L7-L12) : un téléchargement déjà vérifié par `checksum:` : le modèle à garder
- [`ansible/roles/fire2_worker/files/fire2-thinpool.service:7`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool.service#L7) : `RefuseManualStop=yes` : on ne l’arrête pas par `systemctl stop`
- [`ansible/roles/fire2_worker/tasks/systemd.yml:66-82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/systemd.yml#L66-L82) : l’attente de 20 s et le contrôle `NRestarts=0`

Notions : Idempotence, Manifeste d’installation, Unité systemd, Somme sha256.

### La preuve

```bash
D=$(mktemp -d)
R=$D/racine
make -s release-dist VERSION=v0.0.0-quest OUT=$D/rel >/dev/null 2>&1
mkdir $D/archive $D/hors-ligne
tar -xzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz -C $D/archive --strip-components=1
go build -o $D/fire2 ./cmd/fire2
bash test/install/fausses-entrees.sh $D/hors-ligne
G="$D/fire2 install --role worker --orchestrator 127.0.0.1:7001 --worker-token jeton-essai --from $D/archive --ignore-doctor"
echo "== jailer dont la somme est fausse"
cp -r $D/hors-ligne $D/hors-ligne-faux
echo X >> $D/hors-ligne-faux/jailer
$G --root $D/racine-faux --offline $D/hors-ligne-faux >$D/faux.txt 2>&1; code=$?
echo "somme_fausse_refusee=$([ $code -ne 0 ] && [ ! -e $D/racine-faux/opt/fire2/firecracker/firecracker ] && [ ! -e $D/racine-faux/opt/fire2/firecracker/jailer ] && grep -q '^FIX:' $D/faux.txt && echo oui || echo non)"
echo "== premier passage"
$G --root $R --offline $D/hors-ligne | tail -n 1
echo "== second passage"
$G --root $R --offline $D/hors-ligne | tail -n 1
echo "== ordre des commandes"
echo "pool_avant_worker=$(awk '/enable --now fire2-thinpool/ && !p {p=NR} /enable --now fire2-worker/ && !w {w=NR} END {print (p && w && p<w) ? "oui" : "non"}' $R/.commandes)"
echo "== versions et sommes de deploy/pins.env contre Ansible"
go test -count=1 -v -run '^(TestInstallPinsMatchAnsible|TestInstallBuildSetsAgentBin|TestInstallPoolBeforeWorker|TestInstallRefusesAWrongSum|TestInstallNoStartLeavesServiceStopped)$' ./internal/... 2>&1 | grep -E '^--- (PASS|FAIL)'
rm -rf $D
```

Un jailer dont la somme est fausse est refusé sans rien poser, le premier passage change beaucoup, le second rien, le pool est lancé avant le worker, et les sommes de `pins.env` sont celles d’Ansible.

Pas de root ni de KVM : racine factice, avec de petits fichiers à la place de Firecracker, du noyau et de l’image.

- [ ] une somme fausse est refusée sans rien poser
- [ ] le premier passage change des choses
- [ ] le second passage ne change rien
- [ ] le pool est lancé avant le worker
- [ ] les sommes de `pins.env` sont celles d’Ansible
- [ ] la construction de l’image reçoit l’agent de `--from`
- [ ] les cinq tests d’installation passent

<details><summary>Trois indices</summary>

1. `ansible/roles/fire2_worker/defaults/main.yml` contient les valeurs de l’étape 4 à reprendre dans `pins.env` (celles de `dbmate` sont dans `fire2_orchestrator/defaults/main.yml`)
2. `sha256sum -c` lit une liste `somme  nom`, alors que `sha256sum` seul calcule une somme à comparer à une chaîne
3. Dans quel ordre le worker a-t-il besoin du pool, de Firecracker et du noyau ? Les dépendances de `fire2-worker.service` le disent

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi comparer la somme de `firecracker` et de `jailer` à l’installation alors que le worker les revérifie au démarrage, et pourquoi ne jamais arrêter `fire2-thinpool` ?

- L’installation refuse avant d’avoir posé quoi que ce soit ; le worker, lui, refuse après coup, avec un service déjà installé qui échoue en boucle
- Le tarball est vérifié par sa somme, mais c’est celle des binaires qui compte : un binaire remplacé dans le tarball publié aurait la somme du tarball
- Un redémarrage du pool redémarre le worker, qui supprime toutes ses VM au démarrage : l’unité refuse l’arrêt manuel exprès

</details>

## 11.8 Postgres et l’API par `docker compose`

*1 h 45 ; après 11.2*

`docker compose up -d --wait` démarre Postgres (joignable sur 127.0.0.1 seulement, mot de passe obligatoire) et l’API (graine de contrôle obligatoire, gRPC sur 127.0.0.1) ; les migrations sont appliquées avant l’API ; `/health` répond. Les deux rôles Ansible ne se disputent plus `/opt/fire2`.

`docker-compose.yml` s’appelle encore `temporal-*`, avec le mot de passe `temporal` (lignes 4-8), et son image vaut `postgres:` tant que `POSTGRESQL_VERSION` n’est définie nulle part (ligne 8). L’API n’applique que les migrations de River (`cmd/api/main.go:39`) : celles du schéma de fire2 passent par `dbmate`, hors de l’API. Elle écoute sur toutes les interfaces (`cmd/api/main.go:63`) et, depuis l’étape 3, refuse de démarrer sans `FIRE2_CONTROL_SEED` ni adresse gRPC explicite. Enfin les deux rôles Ansible posent `/opt/fire2` avec deux propriétaires, `root` et `fire2`.

### Le travail

1. Écris `test/install/compose.sh` d’abord : il lance la pile sous un projet `fire2-quest`, attend `/health`, vérifie les migrations, puis supprime tout. Il est rouge.
2. Ajoute `API_BIND_HOST` à `internal/app/config.go` (vide : toutes les interfaces, comme aujourd’hui) et fais-le servir pour `Addr` à `cmd/api/main.go:63`. Un proxy TLS pour sortir de la machine est un choix à toi, hors de cette étape.
3. Crée `deploy/compose.yaml` avec les services `postgres` et `api`, et fais copier `deploy/` (`compose.yaml`, `Dockerfile.api`, `.env.example`) par `release-dist` dans l’archive (tâche 11.2).
   - `postgres` : image `postgres:${POSTGRESQL_VERSION:?…}`, `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?…}`, utilisateur et base `fire2`, volume nommé `fire2-pgdata`, `healthcheck` avec `pg_isready`, port publié sur `127.0.0.1` seulement.
   - `api` : construit par `deploy/Dockerfile.api` à partir de `bin/api` de l’archive, `network_mode: host` pour joindre le worker sur 127.0.0.1, utilisateur non root, `depends_on` postgres sain.
   - Contexte : `${FIRE2_BIN_DIR:?…}` contient `api` et `Dockerfile.api` ; c’est le `context`, et `dockerfile: Dockerfile.api` se lit depuis lui.
   - Dockerfile hors du contexte : Compose sait le lire (`internal/build/classic.go` de `docker/compose`, lu ici et non essayé, car `docker compose` n’est pas installé sur cette machine), mais cette forme n’en a pas besoin.
   - Variables de l’API : `DATABASE_URL` (vers `127.0.0.1:${FIRE2_PG_PORT}`), `PORT`, `API_BIND_HOST: ${API_BIND_HOST:-127.0.0.1}`, `ORCHESTRATOR_GRPC_PORT`, `ORCHESTRATOR_GRPC_BIND_HOST: ${ORCHESTRATOR_GRPC_BIND_HOST:-127.0.0.1}` (la tâche 3.1 refuse une valeur vide) et `FIRE2_CONTROL_SEED: ${FIRE2_CONTROL_SEED:?…}`. Ces deux adresses se lisent dans `fire2.env` : la tâche 16.15 y change la seconde pour qu’un autre worker joigne l’API.
   - Variable d’API ajoutée plus tard (étapes 16, 18, 19, `SIGNUP_INVITE_CODES` de 3.2) : ajoute-la aussi à l’`environment` de ce compose, sinon elle n’atteint pas l’API d’une machine installée par `fire2 install`.
4. Crée `deploy/.env.example`, puis déplace le `docker-compose.yml` de la racine en `deploy/compose.dev.yaml` sans le supprimer.
   - `.env.example` : `POSTGRESQL_VERSION` (la version majeure que tu testes), `POSTGRES_PASSWORD` et `FIRE2_CONTROL_SEED` vides, `FIRE2_API_PORT=8081`, `FIRE2_GRPC_PORT=7001`, `FIRE2_PG_PORT=5432` (les ports que le doctor de 11.4 et les preuves de 11.9 à 11.13 attendent).
   - Ancien fichier : il sert la base `temporal:temporal@localhost/temporal` (`internal/app/config.go:75`) que `make sandbox-up` et tout le banc des étapes 8 à 10 utilisent.
   - Développement : garde `POSTGRESQL_VERSION` défini dans ton `.env` et fais pointer `make sandbox-up` (`make/sandbox.mk:28-29`) vers `deploy/compose.dev.yaml`.
   - Production : `deploy/compose.yaml` vit à côté, avec un autre nom de projet et son propre volume.
5. Migrations avant l’API : `dbmate` 1.16.2 à sha256 épinglé (celui de `fire2_orchestrator/defaults/main.yml:10-11`), lancé sur l’hôte contre `127.0.0.1` avant `compose up api`. Alternative : un service compose `migrate` à usage unique ; choisis-la seulement si tu ne veux aucun binaire de plus sur l’hôte (non vérifié ici : le nom d’une image `dbmate` officielle à cette version).
6. Corrige Ansible : `fire2_orchestrator/tasks/binary.yml` et `migrate.yml` (le dossier `migrations/`) posent `/opt/fire2`, `api` et les migrations en `root:root`, comme `fire2_worker/tasks/binary.yml:1-10` ; `api.env` reste lisible, systemd le lit en root. Sinon un hôte dans les deux groupes voit le propriétaire changer à chaque passage, et le worker, qui tourne en root, exécute des fichiers dont `fire2` est propriétaire. Non vérifié ici : le résultat d’`ansible-playbook --check --diff` sur un hôte réel.

### Où regarder

- [`docker-compose.yml:1-20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docker-compose.yml#L1-L20) : noms `temporal-*`, mot de passe `temporal`, image sans version
- [`cmd/api/main.go:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L39) : seules les migrations de River sont appliquées au démarrage
- [`cmd/api/main.go:63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/api/main.go#L63) : `Addr: ":" + cfg.Port` : l’API écoute partout
- [`ansible/roles/fire2_worker/tasks/binary.yml:1-10`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/binary.yml#L1-L10) : `/opt/fire2` en `root:root`, et pourquoi
- [`ansible/roles/fire2_orchestrator/tasks/binary.yml:1-8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_orchestrator/tasks/binary.yml#L1-L8) : le même dossier en `fire2:fire2` : le conflit
- [`ansible/roles/fire2_orchestrator/tasks/migrate.yml:15-36`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_orchestrator/tasks/migrate.yml#L15-L36) : `dbmate up` avant le nouveau binaire, les migrations en `fire2:fire2`

Notions : Docker Compose, dbmate.

### La preuve

```bash
D=$(mktemp -d)
make -s release-dist VERSION=v0.0.0-quest OUT=$D/rel >/dev/null 2>&1
tar -xzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz -C $D --strip-components=1
echo "deploy_dans_archive=$(tar -tzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz | grep -cE '/deploy/(compose\.yaml|Dockerfile\.api|\.env\.example)$')"
cp $D/deploy/Dockerfile.api $D/bin/
set -a; . deploy/.env.example; set +a
export COMPOSE_PROJECT_NAME=fire2-quest FIRE2_API_PORT=18081 FIRE2_GRPC_PORT=17001 FIRE2_PG_PORT=15432 FIRE2_BIN_DIR=$D/bin
export FIRE2_CONTROL_SEED=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
C="docker compose -f deploy/compose.yaml"
echo "== sans mot de passe"
POSTGRES_PASSWORD= $C config -q 2>&1 | grep -q 'POSTGRES_PASSWORD' && echo "sans_mot_de_passe_refuse=oui" || echo "sans_mot_de_passe_refuse=non"
export POSTGRES_PASSWORD=$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')
echo "== postgres"
$C up -d --wait postgres >/dev/null 2>&1
echo "postgres_sur=$($C port postgres 5432)"
echo "== migrations puis api"
echo "migrations_appliquees=$(DATABASE_URL="postgres://fire2:$POSTGRES_PASSWORD@127.0.0.1:$FIRE2_PG_PORT/fire2?sslmode=disable" dbmate --migrations-dir internal/db/migrations --no-dump-schema up 2>&1 | grep -c '^Applying')"
$C up -d --wait api >/dev/null 2>&1
echo "api=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$FIRE2_API_PORT/health):$(ss -ltn | awk -v p=":$FIRE2_API_PORT\$" '$4 ~ p {sub(/:[0-9]+$/, "", $4); print $4}' | sort -u | paste -sd,)"
$C down -v >/dev/null 2>&1
echo "sandbox_up_vise=$(make -n sandbox-up 2>/dev/null | grep -o 'deploy/compose[.a-z]*yaml' | head -n 1)"
echo "== propriétaire de /opt/fire2 dans Ansible"
echo "orchestrateur_root=$(grep -hE '^[ ]+(owner|group):' ansible/roles/fire2_orchestrator/tasks/binary.yml ansible/roles/fire2_orchestrator/tasks/migrate.yml | grep -cE 'fire2_(user|group)')"
rm -rf $D
```

Compose refuse de démarrer sans mot de passe, Postgres est publié sur 127.0.0.1, au moins 14 migrations s’appliquent, `/health` répond 200 sur la seule boucle locale, et Ansible ne pose plus rien en `fire2`.

Prérequis : Docker avec `docker compose`, `dbmate` et `curl`. Rien n’écoute hors de 127.0.0.1 ; les ports d’essai (18081, 17001, 15432) évitent ta pile de développement.

- [ ] `compose.yaml`, `Dockerfile.api` et `.env.example` sont dans l’archive
- [ ] sans mot de passe, compose refuse
- [ ] Postgres n’est publié que sur 127.0.0.1
- [ ] les migrations du schéma sont appliquées
- [ ] l’API répond 200 sur `/health` et n’écoute que sur la boucle locale
- [ ] les rôles Ansible de l’orchestrateur ne posent plus rien en `fire2`
- [ ] `make sandbox-up` vise le compose de développement, qui existe

<details><summary>Trois indices</summary>

1. La doc de Compose décrit `${VAR:?erreur}` (échoue si absent ou vide) contre `${VAR:-défaut}`
2. `network_mode: host` met le conteneur sur le réseau de l’hôte : il n’y a plus de port à publier, donc la limitation à 127.0.0.1 se règle dans l’API
3. Qui peut écrire dans un dossier peut remplacer ce qu’un autre processus, plus privilégié, y exécute : de quel côté est ce risque ici ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi les migrations du schéma sont-elles lancées avant l’API et hors d’elle, et pourquoi `/opt/fire2` doit-il appartenir à root alors que l’API tourne sous un autre utilisateur ?

- L’API ne doit jamais démarrer sur un schéma plus ancien que son code : la migration 009 a renommé et supprimé des colonnes, ancien et nouveau binaires ne partagent pas un schéma
- Le worker tourne en root et exécute ce dossier : qui en est propriétaire peut remplacer n’importe quel fichier et devenir root
- L’utilisateur de l’API n’a besoin que de lire et d’exécuter : la propriété n’apporte rien et ouvre une porte

</details>

## 11.9 `fire2 install` sans option : Postgres, API et worker

*1 h 45 ; après 11.7, 11.8*

`fire2 install` sans option installe Postgres, l’API et le worker sur la même machine, avec des adresses de boucle locale, une graine de contrôle et un jeton de worker générés. L’ordre est Postgres, migrations, API, puis worker.

Le chemin « une machine » n’existe pas : `make sandbox-start` lance deux workers avec `go run` (`make/sandbox.mk:40-57`), et sans Tailscale le worker et l’API se rabattent sur toutes les interfaces (`cmd/worker/main.go:46-69`, `internal/app/config.go:87-97`). Depuis l’étape 3 ils refusent aussi de démarrer sans graine (`FIRE2_CONTROL_SEED`), sans `WORKER_TOKEN` et sans adresse gRPC privée explicite : l’installateur doit les fournir, sinon `/health` ne répond jamais.

### Le travail

1. Écris les tests d’abord : `TestInstallAllUsesLoopback` (le `worker.env` de `--role all` contient `ORCHESTRATOR_GRPC_ADDR=127.0.0.1:7001`, `WORKER_ADVERTISED_HOST=127.0.0.1` et `WORKER_GRPC_BIND_HOST=127.0.0.1` ; `fire2.env` contient `ORCHESTRATOR_GRPC_BIND_HOST=127.0.0.1`), `TestInstallAllSecretsPresent` (`FIRE2_CONTROL_SEED` et `POSTGRES_PASSWORD` dans `fire2.env`, `WORKER_TOKEN` dans `worker.env`) et `TestInstallAllOrder` (Postgres, migrations, API, puis worker ; la ligne enregistrée pour `dbmate` contient `--no-dump-schema`).
2. Ajoute `--role all` (le défaut), avant la partie worker des tâches 11.6 et 11.7 : il génère les secrets et les écrit dans `fire2.env` et `worker.env`.
   - `/etc/fire2/fire2.env` : mode 0600, propriétaire root, avec un mot de passe Postgres et une graine de 32 octets tirés de `crypto/rand`, en hexadécimal.
   - `WORKER_TOKEN` : calculé par `controlauth.WorkerToken(graine, WORKER_ID)`, la graine hexadécimale passant par `ParseSeed` (logique de `cmd/workertoken`, tâche 3.5), et écrit dans `worker.env`.
   - Second passage : il garde les valeurs existantes. Une nouvelle graine invaliderait le jeton, un nouveau mot de passe contredirait celui que le volume Postgres a gardé.
3. Installe `dbmate` à somme épinglée (`DBMATE_VERSION` et `DBMATE_SHA256` de `deploy/pins.env`), copie `deploy/compose.yaml`, `Dockerfile.api` et `bin/api` dans `/opt/fire2/deploy`, puis lance la pile dans l’ordre.
   - Ordre : `docker compose up -d --wait postgres`, `dbmate --migrations-dir … --no-dump-schema up`, `docker compose up -d --wait api`, et seulement ensuite la partie worker.
   - Étends `TestInstallPinsMatchAnsible` (11.7) : `DBMATE_VERSION` et `DBMATE_SHA256` sont ceux de `fire2_orchestrator/defaults/main.yml`.
   - `--no-dump-schema` : sans cette option, `dbmate` appelle `pg_dump`, absent d’une machine vierge.
   - En racine factice, `docker` et `dbmate` sont remplacés par l’enregistreur.
   - `--offline DIR` doit aussi fournir `dbmate` : complète `test/install/fausses-entrees.sh` pour qu’il crée un `dbmate` factice et sa somme dans le `pins.env` de `DIR`, vérifiés comme le reste.
4. Complète `fire2.env` avec les variables de `deploy/.env.example` et lance chaque `docker compose` avec `--env-file /etc/fire2/fire2.env`.
   - Variables : `POSTGRESQL_VERSION`, les ports et `FIRE2_BIN_DIR=/opt/fire2/deploy`.
   - Options : `--orchestrator` et `--worker-token` ne servent qu’au rôle `worker`.
   - `--role orchestrator` : fait la partie Postgres et API, sans worker.
   - `--role worker` : exige `--worker-token` (tâche 11.6), sauf avec `--no-start`, et ne connaît pas la graine.
   - Docker : fire2 ne l’installe jamais ; le doctor le vérifie (tâche 11.4).
   - gRPC : sans option, celui de l’API est lié à `127.0.0.1`. Un second worker demande d’abord de changer `ORCHESTRATOR_GRPC_BIND_HOST` dans `/etc/fire2/fire2.env` (procédure : `docs/ajouter-un-worker.md`, tâche 16.15).

### Où regarder

- [`cmd/worker/main.go:46-69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L46-L69) : la découverte Tailscale, puis le repli sur toutes les interfaces
- [`internal/app/config.go:87-97`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L87-L97) : même repli côté API : `ORCHESTRATOR_GRPC_BIND_HOST` vide
- [`make/sandbox.mk:40-57`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L40-L57) : `sandbox-start` : deux workers en `go run`, pas une installation
- [`ansible/roles/fire2_worker/templates/worker.env.j2:1-20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/worker.env.j2#L1-L20) : les variables du worker, `WORKER_ID` comprise

Notions : Graine de contrôle, Idempotence.

### La preuve

```bash
D=$(mktemp -d)
R=$D/racine
make -s release-dist VERSION=v0.0.0-quest OUT=$D/rel >/dev/null 2>&1
mkdir $D/archive $D/hors-ligne
tar -xzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz -C $D/archive --strip-components=1
go build -o $D/fire2 ./cmd/fire2
bash test/install/fausses-entrees.sh $D/hors-ligne
F="$D/fire2 install --root $R --from $D/archive --offline $D/hors-ligne --ignore-doctor"
$F >/dev/null 2>&1
E=$R/etc/fire2/fire2.env
W=$R/opt/fire2/worker.env
echo "== secrets"
echo "fire2_env_prive=$([ "$(stat -c %a $E)" = 600 ] && [ "$(stat -c %a $W)" = 600 ] && grep -Eq '^FIRE2_CONTROL_SEED=[0-9a-f]{64}$' $E && grep -Eq '^POSTGRES_PASSWORD=.+' $E && echo oui || echo non)"
echo "== adresses et jeton"
echo "worker_env_boucle_locale=$([ "$(grep -cxF -e 'ORCHESTRATOR_GRPC_ADDR=127.0.0.1:7001' -e 'WORKER_ADVERTISED_HOST=127.0.0.1' -e 'WORKER_GRPC_BIND_HOST=127.0.0.1' $W)" = 3 ] && grep -qxF 'ORCHESTRATOR_GRPC_BIND_HOST=127.0.0.1' $E && echo oui || echo non)"
id=$(sed -n 's/^WORKER_ID=//p' $W)
attendu=$(FIRE2_CONTROL_SEED=$(sed -n 's/^FIRE2_CONTROL_SEED=//p' $E) go run ./cmd/workertoken -worker-id "$id")
echo "jeton_derive_de_la_graine=$([ -n "$attendu" ] && grep -qxF "WORKER_TOKEN=$attendu" $W && echo oui || echo non)"
echo "== ordre des commandes"
echo "ordre=$(awk '/up -d --wait postgres/ {print "postgres"} /dbmate .*--no-dump-schema/ {print "migrations"} /up -d --wait api/ {print "api"} /enable --now fire2-worker/ {print "worker"}' $R/.commandes | paste -sd,)"
echo "== second passage"
a=$(sha256sum $E | cut -d' ' -f1)
$F >/dev/null 2>&1
echo "secrets_stables=$([ "$a" = "$(sha256sum $E | cut -d' ' -f1)" ] && echo oui || echo non)"
rm -rf $D
```

`fire2.env` est privé avec une graine de 64 caractères hexadécimaux, les adresses sont en 127.0.0.1, le jeton du worker est celui que `cmd/workertoken` calcule, l’ordre est Postgres, migrations, API, worker, et un second passage garde les secrets.

Racine factice, sans root ni Docker : `docker`, `dbmate` et `systemctl` sont remplacés par un enregistreur. Le vrai parcours est prouvé à la tâche 11.10.

- [ ] `fire2.env` et `worker.env` sont privés, avec une graine et un mot de passe
- [ ] toutes les adresses sont en boucle locale
- [ ] le jeton du worker est dérivé de la graine
- [ ] Postgres, migrations, API, puis worker
- [ ] un second passage garde les secrets

<details><summary>Trois indices</summary>

1. `cmd/workertoken/main.go` (tâche 3.5) montre comment calculer le jeton depuis une graine et un id
2. Dans `cmd/worker/main.go`, quel ordre de priorité entre `WORKER_ADVERTISED_HOST` explicite, Tailscale et le repli ?
3. Que fait `crypto/rand.Read` sur 32 octets, et comment l’écrire en hexadécimal ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le jeton du worker se calcule-t-il depuis la graine plutôt que d’être tiré au hasard, et pourquoi un second passage ne régénère-t-il rien ?

- Le jeton est lié à l’id du worker : l’orchestrateur le recalcule et n’a rien à stocker, ni à synchroniser entre machines
- Le volume Postgres garde le mot de passe de sa première initialisation : un nouveau mot de passe dans `fire2.env` ferait refuser la connexion de l’API
- Changer la graine invalide tous les jetons : sur une machine, graine et jeton changeraient ensemble, mais pas avec un worker enrôlé ailleurs

</details>

## 11.10 Accès initial et premier tag sur une vraie machine

*2 h ; après 11.9, 11.5*

`fire2 install` crée l’accès initial sans passer par l’inscription ouverte, ne dit « terminé » que quand le worker est `active` dans `GET /api/workers`, et la release candidate `v0.1.0-rc.1` s’installe sur une machine vierge avec KVM : une sandbox répond. Ce que cette machine révèle est corrigé dans `doctor` ou `install`.

Rien n’a encore tourné hors d’une racine factice. `cmd/devtoken` n’a plus de mot de passe par défaut (tâche 3.2) et l’inscription est fermée : sans accès initial, un inconnu ne peut rien appeler. Et un service démarré n’est pas un worker qui travaille : sans attente, l’installation réussit alors que l’orchestrateur le refuse.

### Le travail

1. Écris d’abord `TestInstallWaitsForActiveWorker` (un faux `GET /api/workers` rend `inactive` puis `active`, le délai de 120 s se règle) et `TestInstallAdminAccessFile` (`admin.token` en 0600 et inscrit au manifeste avec sa somme, mot de passe de l’utilisateur initial tiré de `crypto/rand`, jamais d’un défaut).
2. Crée l’accès initial avec la logique de `cmd/devtoken` (`EnsureUser`, `CreateNonExpiringSession`) et un mot de passe aléatoire écrit dans `fire2.env`.
   - Jeton : écrit dans `/etc/fire2/admin.token` (0600) ; seul ce chemin est affiché.
   - Manifeste : le fichier y est ajouté avec sa somme, et `uninstall --purge-db` le retire (tâche 11.11), car le jeton est une session de la base.
   - Session de `devtoken` : garde-la même si l’étape 3 a créé des clés `X-API-Key`. `f2` envoie le jeton en `Authorization: Bearer`, qu’une clé ne remplace pas (3.3 lit `X-API-Key` d’abord, puis `Bearer`).
3. Fais attendre `GET /health`, puis un worker dont le champ `status` vaut `active` dans `GET /api/workers`, pendant 120 s au plus.
   - Comparaison : compare le champ entier, jamais une sous-chaîne, car `inactive` contient `active`.
   - Échec : affiche la fin du journal du service et un `FIX:`, sans dire « terminé ».
   - `--root` : l’accès initial et l’attente sont sautés, pour que les preuves de 11.6 à 11.9 restent vertes.
   - `--no-start` : l’attente est sautée aussi, car la machine n’a pas encore de ligne dans `GET /api/workers`.
   - Valeurs : `active` et `inactive` viennent de `internal/packages/worker/model.go:13-14`. Le nom du champ vient de la tâche 3.10, car la route n’existe pas dans le code d’aujourd’hui.
4. Fais passer le doctor sans `FAIL` hors `forward` après l’installation (écris d’abord `TestDoctorPortsOwnedByFire2`), puis écris `docs/install.md`.
   - Règle du doctor : quand `/etc/fire2/manifest.json` existe, le contrôle `ports` de la tâche 11.4 ne compte plus 8081, 7001, 5432 et 7002 comme occupés, puisque l’API, le gRPC et Postgres de fire2 y écoutent. Tout autre port pris reste un `FAIL`.
   - Avant l’installation : la règle de 11.4 ne change pas.
   - `forward` : la chaîne de Docker (tâche 7.5) reste un `FAIL` tant que `daemon.json` n’a pas `"ip-forward-no-drop": true`. L’installateur ne touche ni à la configuration de Docker ni à ses chaînes `iptables`, `DOCKER-USER` comprise : le doctor et son `FIX:` suffisent.
   - `docs/install.md`, réglage de Docker : l’option demande un Docker récent (7.5 relève l’Engine 28, non vérifié). Relève `docker --version` sur la machine vierge et note-la.
   - `docs/install.md`, le reste : le gRPC lié à `127.0.0.1` par défaut (11.9), ce que dit le doctor tant que le réglage manque, et la réponse de la création d’une sandbox `minimal` sur une machine installée (non vérifié ici).
   - `docs/install.md`, section « mesure de l’installation » : le `ms=` imprimé, le nombre de commandes tapées sur la machine vierge, la date, et que c’est toi, l’auteur, qui l’as faite.
   - Critère « une personne qui n’est pas l’auteur » (recherche 80 §4, n° 12) : il reste `not met` tant qu’une autre personne n’a pas refait le parcours (en option, 11.12).
5. Pousse `v0.1.0-rc.1` : l’archive contient maintenant l’installateur, et le workflow de 11.2 tourne pour la première fois. Vérifie `gh release view v0.1.0-rc.1 --json assets` (`install.sh`, l’archive, `SHA256SUMS`) et compare la somme de l’archive publiée à celle de `make release-dist` sur le même commit (non vérifié ici : même version de Go et même `umask` sur ton poste).
6. Corrige ce que la machine vierge révèle, dans `doctor` ou dans `install`, et pousse une nouvelle candidate (`rc.2`, `rc.3`, …) à chaque correction.
   - Exemples : paquet manquant, module non chargé, `FIX:` incompréhensible. La correction entre dans `doctor` ou dans `install`, pas seulement dans le README.
   - Tag : il ne bouge jamais. Relance la preuve avec la dernière candidate dans `FIRE2_RELEASE`.
   - Durée : fixe-toi une soirée. Au premier échec que tu ne corriges pas dans l’heure, arrête-toi proprement, note la cause et la suite dans `docs/install.md` (section « état de la première installation »), et reprends à la candidate suivante un autre soir.
   - État d’arrêt valable : le tag `rc.1` poussé et le workflow vérifié.

### Où regarder

- [`cmd/devtoken/main.go:1-47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/devtoken/main.go#L1-L47) : la création d’un utilisateur et d’une session sans passer par HTTP
- [`internal/app/app.go:43`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L43) : la route `/health`
- [`make/sandbox.mk:17-18`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L17-L18) : `PROD_API_HOST` : le défaut que la nouvelle voie ne touche jamais

Notions : Manifeste d’installation.

### La preuve

```bash
if [ -n "$FIRE2_HOTE_VIERGE" ] && [ "$FIRE2_HOTE_VIERGE" = "$FIRE2_HOTE" ] && f2h true >/dev/null 2>&1 && ! f2h 'test -e /etc/fire2/manifest.json || test -e /opt/fire2/worker.env'; then
V=${FIRE2_RELEASE:-v0.1.0-rc.1}
U=https://github.com/Nallanos/fire2/releases/download/$V
echo "== installation depuis la release"
f2h "cd /root && curl -fsSLO $U/install.sh" && f2 ms f2h "cd /root && sh install.sh >/root/install.log 2>&1"
echo "install_exit=$?"
f2h 'tail -n 3 /root/install.log'
echo "== services"
f2h 'systemctl is-active fire2-thinpool fire2-worker | tr "\n" " "; echo'
d=$(f2h '/usr/local/bin/fire2 doctor 2>&1'); c=$?; echo "doctor_code=$c"
echo "echecs_doctor_hors_forward=$(printf '%s\n' "$d" | grep '^FAIL ' | grep -vc ' forward ')"
A=$API_HOST; J=${FIRE2_TOKEN:-}; S=
if [ "$FIRE2_HOTE" = local ]; then API_HOST=localhost:8081; else S=$(mktemp -u); ssh -fN -M -S $S -o BatchMode=yes -o ExitOnForwardFailure=yes -L 18081:127.0.0.1:8081 $FIRE2_HOTE || echo tunnel=refuse; API_HOST=localhost:18081; fi
export FIRE2_TOKEN=$(f2h 'cat /etc/fire2/admin.token')
echo "workers_actifs=$(f2 api GET /api/workers | sed '$d' | jq '[.. | objects | select(.status? == "active")] | length')"
echo "== une sandbox repond"
id=$(f2 new)
f2 run $id 'echo hi'
f2 clean
if [ -n "$S" ]; then ssh -S $S -O exit $FIRE2_HOTE >/dev/null 2>&1; fi; API_HOST=$A; FIRE2_TOKEN=$J
else
echo "REFUS: FIRE2_HOTE_VIERGE doit etre egal a FIRE2_HOTE, la machine doit repondre, et elle ne doit avoir ni /etc/fire2/manifest.json ni /opt/fire2/worker.env (jamais la machine de la pile d'essai, jamais un worker qui sert ; si la machine répond mais n'est pas déclarée, lance d'abord `f2 essai` avec FIRE2_HOTE sur la machine vierge)"
fi
```

Les deux services sont `active`, le doctor ne signale aucun `FAIL` hors `forward`, au moins un worker est `active` pour l’API et la sandbox répond `hi`.

- Une machine avec KVM (Ubuntu 24.04, image du fournisseur remise à zéro), où tu as posé `docker.io docker-compose-v2 dmsetup thin-provisioning-tools` (fire2 n’installe aucun paquet apt ; non vérifié ici : les noms de paquets).
- Le processeur a `xsave` (`grep -c xsave /proc/cpuinfo` non nul) : sans lui, Firecracker ne démarre aucune VM et `doctor --pre-install` refuse.
- `FIRE2_HOTE` et `FIRE2_HOTE_VIERGE` valent le nom ssh de la machine : la preuve refuse de partir s’ils diffèrent, si la machine ne répond pas, ou si elle a déjà un manifeste ou un `worker.env`. `FIRE2_RELEASE` vaut `v0.1.0-rc.1` par défaut.
- La machine a été déclarée une fois par `f2 essai` (`f2h` refuse sinon ; à refaire après chaque remise à zéro). Celle de la pile d’essai des tâches 1.7 et 1.8 ne convient jamais : `install` y entrerait en collision avec l’API d’essai (8081), le gRPC (7001), Postgres (5432), `/opt/fire2` et l’unité `fire2-worker`.
- API : les commandes ouvrent elles-mêmes un tunnel ssh vers l’API de la machine vierge (`127.0.0.1:8081` de la machine, port local 18081) et visent `localhost:18081`, car ton `API_HOST` habituel désigne l’orchestrateur d’essai de l’étape 1.7. Avec `FIRE2_HOTE=local`, le clone tourne sur la machine vierge et vise `localhost:8081`.
- Non vérifié ici : la forme exacte de la réponse de `GET /api/workers` (route de la tâche 3.10, dont le test attend un tableau d’objets avec `id`, `status`, `capacity` et `last_heartbeat`). Le contrôle cherche le champ `status` n’importe où dans le JSON.

- [ ] le pool et le worker tournent
- [ ] le doctor ne signale rien hors `forward`
- [ ] le doctor s’exécute (code 0 ou 1)
- [ ] le worker est actif pour l’API
- [ ] la sandbox répond
- [ ] l’installation sort avec 0
- [ ] l’installation tient en moins de 30 minutes

<details><summary>Trois indices</summary>

1. `cmd/devtoken/main.go` montre le chemin le plus court pour créer un accès sans HTTP
2. `internal/packages/worker/model.go:13-14` donne les deux valeurs possibles du statut
3. Que voit l’opérateur si l’API ne répond pas au bout de deux minutes, et que doit-il lire en premier ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `fire2 install` attend-il que le worker soit actif avant de dire « terminé », et pourquoi compare-t-il le champ `status` plutôt que de chercher le mot `active` ?

- Un service démarré n’est pas un service qui travaille : sans l’attente, l’installation réussit alors que le worker est refusé en boucle
- `inactive` contient `active` : une recherche de sous-chaîne compte un worker mort comme vivant
- L’accès initial est créé par l’installateur, pas par une inscription ouverte : l’API reste fermée à un inconnu dès le premier jour

</details>

## 11.11 `fire2 uninstall` qui ne laisse rien

*1 h 45 ; en option ; après 11.10*

`fire2 uninstall` retire, dans l’ordre inverse, ce que le manifeste dit avoir été posé (services, VM, volumes, pool, fichiers, cgroup, images Docker), ne touche pas à ce qu’il n’a pas posé, garde la base Postgres et son mot de passe sans `--purge-db`, et relancé il ne fait rien. Il sert à remettre une machine d’essai à zéro ; sans lui, tu enlèves fire2 à la main.

Aujourd’hui rien ne défait une installation : le pool dm-thin (deux fichiers attachés en loop, 20 Gio creux), le cgroup `fire2` et `/srv/jailer` restent. Et l’ordre compte : `fire2-thinpool.service` refuse l’arrêt manuel (`RefuseManualStop=yes`), donc un `systemctl stop` échoue, et un pool dont des volumes sont ouverts ne se retire pas.

### Le travail

1. Écris les tests d’abord : `TestUninstallRemovesWhatInstallPlaced`, `TestUninstallKeepsForeignFiles` (un fichier d’un autre dans `/opt/fire2` reste, avec son dossier), `TestUninstallKeepsModifiedFiles` (un fichier dont la somme a changé est signalé et gardé), `TestUninstallTwiceIsNoop`, `TestUninstallRefusesWithoutManifest`, `TestUninstallRefusesWhileSandboxesRun` et `TestUninstallKeepsEnvWhileDatabaseKept` (qui vérifie aussi `/etc/fire2/admin.token`, ajouté au manifeste par le test : gardé sans `--purge-db`, retiré avec).
2. Refuse de désinstaller tant que le manifeste manque ou que des sandboxes tournent, sans rien modifier avant le refus.
   - Sans `/etc/fire2/manifest.json` : refuse même avec `--force`, car rien ne dit alors ce qui est à fire2.
   - Sandboxes en cours : `uninstall` les voit par la liste du dossier des sandboxes, la même source que `ReapAll` (`vm.go:274`).
   - `--force` : arrête le service du worker, charge `worker.env` (`set -a; . /opt/fire2/worker.env; set +a`), puis lance `worker -reap-all`.
   - Chargement de `worker.env` : `Validate` précède `-reap-all` et lit le jailer dans l’environnement (`cmd/worker/main.go:75-93`).
3. Fixe l’ordre de la désinstallation, depuis `docker compose down` jusqu’aux images Docker.
   - Début : `docker compose down` sans `-v`, service du worker, `-reap-all` (seulement avec `--force` : sans lui, des sandboxes en cours ont déjà fait refuser), puis volumes `fire2-sb-*` et volumes de base.
   - Pool : pool `fire2-pool`, périphériques loop (`losetup -d`), puis tout `/var/lib/fire2/thinpool`. Une fois le pool détruit, les `base-*.env` et les liens de checkpoint n’ont plus de sens.
   - Réseau : tables nft `inet fire2_guard` et `ip fire2_nat` (`nft delete table`), puis ancres `/run/netns/fire2-*`.
   - Unités : `disable`, suppression du fichier, `daemon-reload`, jamais `stop` pour le pool.
   - Fichiers : `/opt/fire2`, `/usr/local/bin/fire2`, `/srv/jailer` (le jail ne garde les fichiers de pause que le temps de la capture, tâche 13.5 ; ceux qu’on garde sont dans le dossier des sandboxes, sous `/opt/fire2`), cgroup `fire2`, Firecracker et jailer, `dbmate`.
   - Images Docker que l’installateur a tirées ou construites : `docker image rm`.
4. Ne retire que les entrées du manifeste, en vérifiant à chaque fois que le fichier est encore celui qu’on a posé (somme).
   - Exception : l’état que le worker crée lui-même (tables nft, ancres `/run/netns/fire2-*`, dossier du pool), que `--force` retire après `-reap-all`.
   - Dossier : il ne part que s’il est vide. Après le retrait des entrées, remonte les parents devenus vides (`/var/lib/fire2`, `/opt/fire2/firecracker/…`) ; le dossier des sandboxes garde `.fire2-worker.lock` (posé par le worker, `sandboxmgr/lock.go`, absent du manifeste) : retire-le après l’arrêt du service, puis le dossier, avec ou sans `--force`.
   - `ip_forward` : `/etc/sysctl.d/99-fire2.conf` part avec le manifeste, mais `uninstall` ne remet pas `ip_forward` à sa valeur d’avant (aucun pas ne la note) ; il retombe au redémarrage.
   - `FIRE2_SNAPSHOT_STORE=dir:<chemin>` (étape 20) : ce dossier est choisi par l’opérateur et absent du manifeste, il reste.
   - Manifeste : l’objet `{"entries":[…]}` de la tâche 11.6 ; il est réécrit avec les seules entrées gardées et ne disparaît que quand il est vide.
5. Écris les sorties de `uninstall`, ce que `--purge-db` retire en plus, et le code de sortie.
   - Formats : `removed <chemin>`, `modified, kept: <chemin>`, `kept: fire2-pgdata (remove it with: docker volume rm fire2-pgdata)`.
   - Sans `--purge-db` : garde le volume, `/etc/fire2/admin.token` (une session de la base) et `/etc/fire2/fire2.env`, qui porte le mot de passe du volume : sans lui, une réinstallation ne pourrait plus se connecter.
   - Avec `--purge-db` : supprime le volume, puis `fire2.env` et `admin.token` (inscrit au manifeste par la tâche 11.10), puis `/etc/fire2` s’il est vide.
   - Chemins affichés : ceux du manifeste, tels qu’écrits à l’installation (`/opt/fire2/fire2-shim`), jamais préfixés par la valeur de `--root`.
   - Jamais touchés : Tailscale et les paquets `apt`.
   - Code de sortie : 0 même quand il garde des fichiers (modifiés, `fire2.env`, `admin.token`), car garder est un résultat normal ; 1 seulement pour un refus (pas de manifeste, sandboxes en cours).

### Où regarder

- [`ansible/roles/fire2_worker/files/fire2-thinpool.service:7-15`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool.service#L7-L15) : `RefuseManualStop=yes` et l’absence d’`ExecStop`, exprès
- [`ansible/roles/fire2_worker/files/fire2-thinpool-up:49-62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L49-L62) : comment retrouver les volumes d’un pool
- [`internal/packages/sandboxmgr/vm.go:274-296`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L274-L296) : `ReapAll` : ce que `-reap-all` retire déjà
- [`cmd/worker/main.go:75-97`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L75-L97) : `Validate` et le verrou avant `-reap-all` : le worker lit son environnement avant tout

Notions : Manifeste d’installation, Idempotence.

### La preuve

```bash
D=$(mktemp -d)
R=$D/racine
make -s release-dist VERSION=v0.0.0-quest OUT=$D/rel >/dev/null 2>&1
mkdir $D/archive $D/hors-ligne
tar -xzf $D/rel/fire2-v0.0.0-quest-linux-amd64.tar.gz -C $D/archive --strip-components=1
go build -o $D/fire2 ./cmd/fire2
bash test/install/fausses-entrees.sh $D/hors-ligne
$D/fire2 install --root $R --from $D/archive --offline $D/hors-ligne --ignore-doctor >/dev/null 2>&1
echo "== un fichier d'un autre, un fichier modifie"
echo "fichier d'un autre" > $R/opt/fire2/notes.txt
printf 'X' >> $R/opt/fire2/fire2-shim
echo "== uninstall"
$D/fire2 uninstall --root $R > $D/sortie.txt 2>&1; code=$?
grep -E '^(kept|modified)' $D/sortie.txt
echo "retires=$(grep -c '^removed ' $D/sortie.txt)"
restes=$(cd $R && find . -type f ! -name .commandes | sort | tr '\n' ' ')
echo "restes_attendus=$([ $code -eq 0 ] && [ "$restes" = "./etc/fire2/fire2.env ./etc/fire2/manifest.json ./opt/fire2/fire2-shim ./opt/fire2/notes.txt " ] && echo oui || echo non)"
echo "== second passage, puis --purge-db"
$D/fire2 uninstall --root $R >/dev/null 2>&1; a=$?
$D/fire2 uninstall --purge-db --root $R >/dev/null 2>&1; b=$?
echo "second_et_purge_ok=$([ $a -eq 0 ] && [ $b -eq 0 ] && [ ! -e $R/etc/fire2/fire2.env ] && grep -q 'volume rm fire2-pgdata' $R/.commandes && echo oui || echo non)"
echo "== machine sans manifeste"
mkdir $D/vide
$D/fire2 uninstall --force --root $D/vide >/dev/null 2>&1; v=$?
echo "sans_manifeste_refuse=$([ $v -ne 0 ] && [ -z "$(ls -A $D/vide)" ] && echo oui || echo non)"
rm -rf $D
```

Après `uninstall`, il ne reste que le fichier d’un autre, le fichier modifié, `fire2.env` et le manifeste réduit ; un second passage sort avec 0 ; `--purge-db` retire ensuite le volume et `fire2.env`. Une machine sans manifeste est refusée, même avec `--force`.

Racine factice, sans root : les commandes privilégiées sont remplacées par un enregistreur. Le même parcours sur une vraie machine est prouvé à la tâche 11.12.

- [ ] l’installation est défaite
- [ ] la base de données est gardée
- [ ] un fichier modifié est signalé et gardé
- [ ] il ne reste que ce qui n’est pas à fire2, ce qui a été modifié et ce que la base garde
- [ ] un second passage ne fait rien, `--purge-db` retire la base
- [ ] une machine sans manifeste est refusée, même avec `--force`, et rien n’y est écrit

<details><summary>Trois indices</summary>

1. `systemctl disable` puis suppression du fichier d’unité et `daemon-reload` : `stop` n’est pas permis pour le pool
2. `dmsetup ls`, `losetup -l` et `ls /sys/fs/cgroup/fire2` montrent ce qui reste côté noyau après un retrait
3. Dans quel ordre retire-t-on un volume, le pool qui le porte et le fichier qui porte le pool ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’installateur écrit-il un manifeste plutôt que de laisser `uninstall` supprimer des chemins connus, et pourquoi `fire2.env` reste-t-il tant que le volume Postgres existe ?

- Le manifeste dit ce que l’installateur a posé et ce qui existait déjà : on ne retire que le premier, jamais un fichier d’un autre
- La somme dans le manifeste permet de reconnaître un fichier modifié par l’opérateur, qu’on signale au lieu de le détruire
- Le mot de passe de Postgres ne s’applique qu’à la première initialisation du volume : le volume gardé a besoin de l’ancien mot de passe pour la réinstallation

</details>

## 11.12 Premier passage complet sur une machine vierge

*2 h ; en option ; après 11.11*

Sur une machine vierge avec KVM, le parcours passe de bout en bout : archive modifiée refusée, installation depuis la release en deux commandes, une sandbox qui répond, désinstallation sans reste, d’après trois scripts de `test/install/` qui comptent ce qui reste. Elle devient utile quand tu veux savoir si l’installation et la désinstallation ne laissent rien, et avoir un temps d’installation mesuré.

Chaque morceau a été prouvé à part, chez toi ou dans une racine factice. Rien n’a été prouvé sur une machine qui n’a jamais vu fire2, et c’est là qu’apparaît ce qu’on avait sous la main sans le savoir : un paquet `apt`, un module, une variable. C’est ce que rencontrera la première personne qui essaie.

### Le travail

1. Écris d’abord la garde qui refuse de lancer la preuve ailleurs que sur la machine vierge.
   - Risque : `fire2 uninstall --purge-db` détruit le pool et la base de la machine où il tourne. `f2h` refuse une machine que `f2 essai` n’a pas déclarée, mais ta machine d’essai habituelle l’est aussi.
   - Refus : la preuve ne part pas si `FIRE2_HOTE_VIERGE` (à exporter avec le nom de la machine vierge) est vide ou différent de `FIRE2_HOTE` (la machine que `f2h` vise), si la machine ne répond pas, ou si elle a déjà `/etc/fire2/manifest.json` (elle n’est pas vierge).
   - Jamais sur un worker qui sert.
2. Écris d’abord trois scripts dans `test/install/` : `photo.sh`, `refus-octet.sh` et `residu.sh`. Ils sont rouges au premier essai.
   - `photo.sh avant|apres` : liste les fichiers par `find / -xdev -printf '%p %y %m %u\n'`, sans `/var/log`, `/var/lib/apt`, `/var/cache`, `/var/lib/docker`, `/tmp`, `/root/install.sh` ni `/root/install.log`. `apres` imprime `residu_fichiers=N` d’après la différence.
   - `photo.sh`, fichiers temporaires : `avant` garde sa liste dans `/tmp` ; `apres` écrit son total dans `/tmp/f2-residu-fichiers`.
   - `refus-octet.sh` : télécharge l’archive, change un octet, la sert sur 127.0.0.1 et lance `install.sh` en `FIRE2_VERIFY_ONLY=1`. Il imprime `refus_octet_change=oui` si le code est non nul, qu’une ligne `FIX:` est apparue et que `/opt/fire2` n’existe toujours pas.
   - `residu.sh`, ce qu’il compte : les volumes device-mapper (`dmsetup ls`), les volumes et images Docker nommés `fire2*`, les tables nft `fire2` (`nft list tables | grep -c fire2`), le cgroup `fire2`, les unités `fire2*`, l’utilisateur `fire2` (l’installateur n’en crée aucun) et le dossier `/opt/fire2/firecracker/sandboxes`, qui ne doit plus exister.
   - `residu.sh`, périphériques loop : ceux dont le fichier de support est sous `/var/lib/fire2` (`losetup -a | grep -c /var/lib/fire2`), pas les loops des paquets snap que les images Debian et Ubuntu ont déjà.
   - `residu.sh`, sortie : il imprime `residu_desinstallation=N`, ce total plus le `residu_fichiers` écrit par `photo.sh apres`.
   - Lancement : la preuve colle chaque script dans `bash -c`, elle ne le lance pas comme un fichier. `photo.sh` lit `$1` (`avant` ou `apres`), `refus-octet.sh` lit les variables `V` (la version) et `U` (l’URL de la release) déjà posées ; aucun ne lit `$0`, un argument ni un chemin relatif.
3. Chronomètre les phases (`doctor`, téléchargement, vérification, construction de l’image, pool, premier `echo hi`) en séparant réseau, disque et pauses fixes. Rien n’a été mesuré avant : la fourchette de la recherche, 5 à 10 minutes pour un premier nœud, est une estimation.
4. Pousse la candidate suivante (`rc.N+1` : elle contient `fire2 uninstall`) et lance la preuve avec elle. Corrige ce que ce passage révèle encore, comme à la tâche 11.10 : chaque correction entre dans `doctor` ou dans `install` et demande une nouvelle candidate.

### Où regarder

- [`README.md:135-150`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L135-L150) : « Running it » : la pile de développement que l’installation remplace
- [`ansible/roles/fire2_worker/files/fire2-thinpool-up:49-62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-up#L49-L62) : ce que `uninstall` doit laisser vide côté device-mapper
- [`make/sandbox.mk:17-18`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L17-L18) : `PROD_API_HOST` : le défaut que la nouvelle voie ne touche jamais

Notions : Manifeste d’installation, Somme sha256.

### La preuve

```bash
if [ -n "$FIRE2_HOTE_VIERGE" ] && [ "$FIRE2_HOTE_VIERGE" = "$FIRE2_HOTE" ] && f2h true >/dev/null 2>&1 && ! f2h 'test -e /etc/fire2/manifest.json'; then
V=${FIRE2_RELEASE:-v0.1.0-rc.2}
U=https://github.com/Nallanos/fire2/releases/download/$V
f2 inv avant >/dev/null
f2h "set -- avant; $(cat test/install/photo.sh)" >/dev/null
echo "== un octet change : refus"
f2h "V=$V; U=$U; $(cat test/install/refus-octet.sh)" 2>&1 | tail -n 3
echo "== deux commandes"
f2h "cd /root && curl -fsSLO $U/install.sh" && f2 ms f2h "cd /root && sh install.sh >/root/install.log 2>&1"
f2h 'tail -n 1 /root/install.log'
echo "== une sandbox repond"
A=$API_HOST; J=${FIRE2_TOKEN:-}; S=
if [ "$FIRE2_HOTE" = local ]; then API_HOST=localhost:8081; else S=$(mktemp -u); ssh -fN -M -S $S -o BatchMode=yes -o ExitOnForwardFailure=yes -L 18081:127.0.0.1:8081 $FIRE2_HOTE || echo tunnel=refuse; API_HOST=localhost:18081; fi
export FIRE2_TOKEN=$(f2h 'cat /etc/fire2/admin.token')
id=$(f2 new)
f2 run $id 'echo hi'
f2 clean
if [ -n "$S" ]; then ssh -S $S -O exit $FIRE2_HOTE >/dev/null 2>&1; fi; API_HOST=$A; FIRE2_TOKEN=$J
f2 inv apres | tail -n 1
echo "== desinstallation"
f2h '/usr/local/bin/fire2 uninstall --purge-db' 2>&1 | tail -n 2
f2h "set -- apres; $(cat test/install/photo.sh)" | grep '^residu_fichiers='
f2h "$(cat test/install/residu.sh)"
else
echo "REFUS: FIRE2_HOTE_VIERGE doit etre egal a FIRE2_HOTE, la machine doit repondre, et elle ne doit pas deja avoir /etc/fire2/manifest.json (jamais un worker qui sert)"
fi
```

L’archive modifiée est refusée, l’installation se termine, la sandbox répond `hi`, aucune ressource de sandbox ne reste (`residu=0`), et après `uninstall --purge-db` aucun fichier ni périphérique de fire2 ne reste.

- Une machine vierge avec KVM, remise à zéro juste avant (image du fournisseur), avec `docker.io docker-compose-v2 dmsetup thin-provisioning-tools` posés (fire2 n’installe aucun paquet apt).
- `FIRE2_HOTE` et `FIRE2_HOTE_VIERGE` valent le nom ssh de la machine, déclarée par `f2 essai` (à refaire après chaque remise à zéro). `FIRE2_RELEASE` vaut `v0.1.0-rc.2` par défaut : remplace-la par la candidate qui contient `fire2 uninstall`.
- API : les commandes ouvrent elles-mêmes un tunnel ssh vers l’API de la machine vierge (`127.0.0.1:8081` de la machine, port local 18081) et visent `localhost:18081`, car ton `API_HOST` habituel désigne l’orchestrateur d’essai de l’étape 1.7. Avec `FIRE2_HOTE=local`, le clone tourne sur la machine vierge et vise `localhost:8081`.
- Ne lance rien de ceci sur ta machine d’essai habituelle : l’installation réelle l’écraserait.

- [ ] une archive modifiée d’un octet est refusée avant toute écriture
- [ ] l’installation sur machine vierge se termine
- [ ] une sandbox répond `hi`
- [ ] aucune ressource de sandbox ne reste après le nettoyage
- [ ] la désinstallation ne laisse rien, fichiers compris

<details><summary>Trois indices</summary>

1. `find / -xdev -printf '%p %y %m %u\n'` photographie les fichiers, leur type, leur mode et leur propriétaire d’un seul disque
2. `dmsetup ls`, `losetup -l`, `ls /sys/fs/cgroup/fire2`, `systemctl list-unit-files 'fire2*'`, `docker volume ls` : tout ce qui ne se voit pas avec `find`
3. Que prouve un parcours qui passe une fois, sur une machine déjà préparée à la main ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Qu’est-ce que la machine vierge prouve que la racine factice ne prouvait pas, et que montre l’octet changé que la somme du fichier ne montrait pas ?

- La racine factice remplace les commandes privilégiées : seule une machine vierge montre le paquet manquant, le module absent, l’ordre réel des services
- L’octet changé montre que le refus a lieu avant toute écriture, sur la vraie machine, et que rien n’a été posé
- La différence de fichiers avant et après la désinstallation est la seule mesure qui ne dépend pas du manifeste lui-même

</details>

## 11.13 La release v0.1.0 et le README

*1 h 30 ; démo de l’étape ; après 11.10*

La release `v0.1.0` est publiée avec `install.sh`, l’archive et `SHA256SUMS`. Le README donne les deux commandes, les prérequis réels et la somme de `install.sh`, et `SECURITY.md` dit en un paragraphe comment signaler une faille.

`install.sh` et l’archive viennent du même endroit : la somme de `install.sh` écrite dans le README, ailleurs que dans la release, est ce qui permet de détecter une release compromise (tâche 11.5). Le README décrit encore la pile de développement (« Running it », `README.md:135-150`), et le dépôt n’a aucun `SECURITY.md` : quelqu’un qui trouve une faille ne sait pas où l’écrire.

**La démo.** Sur une machine vierge avec KVM où Docker est posé : `curl -fsSLO …/install.sh`, puis `sudo sh install.sh`, et une sandbox répond `hi`. Le README donne la somme de `install.sh` à comparer avant de le lancer, et une archive dont un octet a changé est refusée avant toute écriture.

### Le travail

1. Relance la preuve de la tâche 11.10 avec `FIRE2_RELEASE=v0.1.0-rc.N` sur une machine remise à zéro (par `fire2 uninstall --purge-db` si tu as fait 11.11, sinon en reconstruisant la machine chez le fournisseur), N étant la dernière candidate : si elle passe, pousse `v0.1.0` depuis le même commit, puis relance-la avec `FIRE2_RELEASE=v0.1.0`.
2. Réécris la section d’installation du README : deux commandes, les prérequis réels, la somme de `install.sh` et `fire2 doctor`. Retire l’ancien « Running it ».
   - Commandes : `curl -fsSLO …/install.sh`, puis `sudo sh install.sh`, avec « lis-le entre les deux ».
   - Prérequis : x86_64, KVM, Debian ou Ubuntu, Docker et `docker.io docker-compose-v2 dmsetup thin-provisioning-tools`.
   - Version de Docker : relève celle du paquet `docker.io` de la machine vierge, et écris celle que demande `ip-forward-no-drop` (non vérifié : Engine 28 d’après 7.5).
   - Somme : écris le sha256 du `install.sh` de la release, à comparer avant de le lancer.
3. Écris `SECURITY.md`, un paragraphe : comment signaler une faille en privé (les rapports privés de vulnérabilité de GitHub, à activer dans les réglages du dépôt ; non vérifié ici : le réglage) et que seule la dernière release est suivie.

### Où regarder

- [`README.md:135-150`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L135-L150) : « Running it » : la pile de développement que l’installation remplace
- [`README.md:170-175`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L170-L175) : la phrase sur l’image de Firecracker, sans lien : l’image `dev` a remplacé ce chemin

Notions : Somme sha256.

### La preuve

```bash
echo "== assets de la release"
gh release view v0.1.0 --json assets -q '.assets[].name' | sort
echo "== README et SECURITY.md"
s=$(curl -fsSL https://github.com/Nallanos/fire2/releases/download/v0.1.0/install.sh | sha256sum | cut -d' ' -f1)
echo "readme_a_jour=$([ -n "$s" ] && grep -q "$s" README.md && ! grep -q 'Running it' README.md && echo oui || echo non)"
echo "securite_mots=$(wc -w < SECURITY.md 2>/dev/null || echo 0)"
echo "== un octet change"
W=$(mktemp -d); mkdir $W/srv $W/racine
U=https://github.com/Nallanos/fire2/releases/download/v0.1.0
for f in install.sh SHA256SUMS fire2-v0.1.0-linux-amd64.tar.gz; do curl -fsSL -o $W/srv/$f $U/$f; done
printf 'X' | dd of=$W/srv/fire2-v0.1.0-linux-amd64.tar.gz bs=1 seek=100 conv=notrunc 2>/dev/null
python3 -m http.server 18098 --bind 127.0.0.1 --directory $W/srv >/dev/null 2>&1 &
P=$!
sleep 1
FIRE2_ROOT=$W/racine FIRE2_VERIFY_ONLY=1 FIRE2_VERSION=v0.1.0 FIRE2_BASE_URL=http://127.0.0.1:18098 sh $W/srv/install.sh >$W/refus.log 2>&1; c=$?
kill $P
echo "refus_octet_change=$([ $c -ne 0 ] && grep -q '^FIX:' $W/refus.log && [ -z "$(find $W/racine -type f)" ] && echo oui || echo non)"
rm -rf $W
if [ -n "$FIRE2_HOTE_VIERGE" ] && [ "$FIRE2_HOTE_VIERGE" = "$FIRE2_HOTE" ] && f2h true >/dev/null 2>&1 && ! f2h 'test -e /etc/fire2/manifest.json'; then
echo "== deux commandes sur la machine vierge"
U=https://github.com/Nallanos/fire2/releases/download/v0.1.0
f2 inv avant >/dev/null
f2h "cd /root && curl -fsSLO $U/install.sh" && f2h "cd /root && sh install.sh >/root/install.log 2>&1"
inst=$?
A=$API_HOST; J=${FIRE2_TOKEN:-}; S=
if [ "$FIRE2_HOTE" = local ]; then API_HOST=localhost:8081; else S=$(mktemp -u); ssh -fN -M -S $S -o BatchMode=yes -o ExitOnForwardFailure=yes -L 18081:127.0.0.1:8081 $FIRE2_HOTE || echo tunnel=refuse; API_HOST=localhost:18081; fi
export FIRE2_TOKEN=$(f2h 'cat /etc/fire2/admin.token')
id=$(f2 new)
rep=$(f2 run $id 'echo hi')
echo "$rep"
echo "sandbox_repond=$([ $inst -eq 0 ] && echo "$rep" | grep -qx hi && echo oui || echo non)"
f2 clean
if [ -n "$S" ]; then ssh -S $S -O exit $FIRE2_HOTE >/dev/null 2>&1; fi; API_HOST=$A; FIRE2_TOKEN=$J
f2 inv apres | tail -n 1
else
echo "REFUS: FIRE2_HOTE_VIERGE doit etre egal a FIRE2_HOTE, la machine doit repondre et ne pas avoir /etc/fire2/manifest.json"
fi
```

La release a exactement trois fichiers, le README contient la somme de `install.sh` publié et plus l’ancien « Running it », `SECURITY.md` tient en un paragraphe, une archive de la release modifiée d’un octet est refusée avant toute écriture, la release s’installe en deux commandes sur la machine vierge, une sandbox répond `hi`, rien ne reste.

- `gh` authentifié, `curl`, `python3` (pour la contre-épreuve) et la release `v0.1.0` déjà poussée.
- La machine vierge de la tâche 11.10 : remise à zéro, Docker et paquets posés, déclarée de nouveau par `f2 essai`, `FIRE2_HOTE` et `FIRE2_HOTE_VIERGE` à son nom ssh, `f2.sh` chargé. La preuve refuse de partir si elle a déjà un manifeste.
- API : les commandes ouvrent elles-mêmes un tunnel ssh vers l’API de la machine vierge (`127.0.0.1:8081` de la machine, port local 18081) et visent `localhost:18081`, car ton `API_HOST` habituel désigne l’orchestrateur d’essai de l’étape 1.7. Avec `FIRE2_HOTE=local`, le clone tourne sur la machine vierge et vise `localhost:8081`.

- [ ] la release a `install.sh`, l’archive et `SHA256SUMS`
- [ ] le README donne la somme de `install.sh` et l’ancien « Running it » est retiré
- [ ] `SECURITY.md` tient en un paragraphe
- [ ] une archive dont un octet a changé est refusée avant toute écriture
- [ ] l’installation de la release `v0.1.0` se termine et une sandbox répond `hi`
- [ ] aucune ressource de sandbox ne reste

<details><summary>Trois indices</summary>

1. `gh release view --help` : `--json assets` et `-q` filtrent la liste des fichiers
2. `sha256sum` lit un fichier ou l’entrée standard ; `grep -q` cherche la chaîne dans le README
3. Qu’est-ce qu’un lecteur doit faire pour que la somme du README serve vraiment ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un tag de release ne se déplace-t-il jamais, et pourquoi la somme de `install.sh` va-t-elle dans le README plutôt que dans la release ?

- Qui a téléchargé `v0.1.0` doit retrouver les mêmes octets : une correction est une nouvelle version, d’où les candidates `rc.N` avant le tag final
- `install.sh` vient de la même release que l’archive : s’il est remplacé avec elle, la somme gravée dedans suit le remplacement
- Le README vit dans le dépôt, ailleurs que la release : les deux devraient être compromis ensemble pour tromper l’utilisateur

</details>

## Les mots de cette étape

- **CI (intégration continue)** : Machine qui compile et teste le code à chaque PR (ou à chaque tag), sans que tu aies à y penser. Ici c’est GitHub Actions, décrit par des fichiers de `.github/workflows/`. ([source](https://docs.github.com/en/actions))
- **dbmate** : Un outil qui applique des fichiers de migration SQL dans l’ordre et note ce qui est appliqué. fire2 s’en sert pour son schéma ; River gère ses propres tables. ([source](https://github.com/amacneil/dbmate))
- **Docker Compose** : Un fichier `compose.yaml` qui décrit plusieurs conteneurs et leurs réglages, lancés ensemble par `docker compose up`. Ici : Postgres et l’API. ([source](https://docs.docker.com/compose/))
- **fire2 doctor** : Une commande qui lit l’état de la machine (KVM, cgroup, modules, pare-feu) et dit tout ce qui manque d’un coup, chaque échec suivi d’une ligne `FIX:` qui dit quoi faire, avant que le worker démarre.
- **Graine de contrôle** : Un secret de 32 octets de l’orchestrateur. Le jeton de chaque worker est calculé depuis lui et l’id du worker (étape 3) : l’installation d’une machine génère la graine et le jeton ensemble.
- **Idempotence** : Appliquer une opération deux fois donne le même état qu’une fois, sans effet en double. Une installation lit l’état à chaque étape, donc on la relance après une panne ; supprimer ce qui est déjà supprimé n’est pas une erreur. Pour un appel d’API, le client choisit une clé, le serveur la retient et rend le résultat de la première fois.
- **Manifeste d’installation** : Un fichier qui liste tout ce que l’installateur a posé (fichiers avec leur somme, unités, utilisateurs, volumes) et ce qui existait déjà. La désinstallation ne retire que cela.
- **Recette (plutôt qu’image publiée)** : Un script et des entrées épinglées avec leur somme, qui fabriquent le noyau et le rootfs chez celui qui installe. On évite ainsi de redistribuer une image Ubuntu modifiée ou un noyau sous GPL.
- **Somme sha256** : Empreinte de 64 caractères hexadécimaux calculée sur le contenu d’un fichier. Un octet changé donne une tout autre empreinte : comparer à une somme publiée prouve que le fichier est bien celui qu’on attend. Celle d’une archive n’est pas celle des fichiers qu’elle contient.
- **Unité systemd** : Un fichier qui décrit un service : sa commande, ses dépendances, sa politique de redémarrage. `systemctl enable --now` l’active au démarrage et le lance tout de suite. ([source](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html))
- **Version gravée à la compilation (`-ldflags -X`)** : L’option `-ldflags "-X chemin/du/paquet.Variable=valeur"` de `go build` remplace une variable de type `string` dans le binaire. C’est ainsi qu’on grave une version sans fichier à côté. Un chemin de paquet faux n’est signalé nulle part. ([source](https://pkg.go.dev/cmd/link))
