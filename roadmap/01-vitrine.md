<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 1. Une licence, une CI et aucune adresse de production

[Feuille de route](../ROADMAP.md#étape-1-une-licence-une-ci-et-aucune-adresse-de-production) · [après : 2. Un exec qui rend la main](02-exec.md)

fire2 est public mais n’a pas de licence (`licenseInfo: null` le 23/12/2026), pas de dossier `.github` donc aucune CI (intégration continue : un service qui compile et teste chaque PR), et un README dont l’état est faux. `make sandbox-list` vise l’adresse de production tant qu’on ne passe pas `API_HOST` (`make/sandbox.mk:17-18`). Les 21 scénarios de `test/divergence` ne tournent que quand tu les lances, et rien ne dit comment monter la pile d’essai que les preuves suivantes utilisent. Les étapes suivantes touchent l’exec, le protocole et le réseau : mieux vaut qu’un test rouge te prévienne.

**À la fin** : fire2 a une licence reconnue, un README qui dit ce qui marche, aucune adresse de production dans le dépôt, une CI qui passe au rouge quand un build, un test ou un scénario de divergence casse, et une pile d’essai à toi (Postgres, API, worker) sur une machine KVM, avec la fiche de ce que cette machine sait faire.

**Si tu t’arrêtes ici** : un dépôt qu’on peut lire, cloner et réutiliser légalement (1.1, 1.2), sans adresse de production par défaut (1.3, 1.4), dont chaque PR est jugée par la CI (1.5, 1.9), et une pile d’essai à toi avec la fiche de ta machine (1.7, 1.8). Pas d’annonce publique avant l’étape 3.

| Tâche | Durée |
|---|---|
| [1.1 Poser une licence que GitHub reconnaît](#11-poser-une-licence-que-github-reconnaît) | 1 h |
| [1.2 Réécrire le README sur l’état réel](#12-réécrire-le-readme-sur-létat-réel) | 1 h |
| [1.3 Faire refuser `make` sans hôte explicite](#13-faire-refuser-make-sans-hôte-explicite) | 1 h 30 |
| [1.4 Retirer les adresses de production d’Ansible et du front](#14-retirer-les-adresses-de-production-dansible-et-du-front) | 1 h 30 |
| [1.5 Compiler, vérifier et tester chaque PR](#15-compiler-vérifier-et-tester-chaque-pr) | 1 h 30 |
| [1.6 Sonder KVM sur les runners gratuits](#16-sonder-kvm-sur-les-runners-gratuits) | 1 h 30 |
| [1.7 Monter Postgres, l’API d’essai et lire ta machine](#17-monter-postgres-lapi-dessai-et-lire-ta-machine) | 1 h 45 |
| [1.8 Installer le worker d’essai et créer une sandbox](#18-installer-le-worker-dessai-et-créer-une-sandbox) | 1 h 45 |
| [1.9 Lancer les 21 scénarios de divergence en CI](#19-lancer-les-21-scénarios-de-divergence-en-ci) | 1 h 30 |

## 1.1 Poser une licence que GitHub reconnaît

*1 h*

Un fichier `LICENSE` Apache-2.0 est sur `main`, GitHub l’affiche dans la page du dépôt et le README dit sous quelle licence le code est distribué.

Aujourd’hui GitHub répond `licenseInfo: null` pour fire2 (vérifié le 23/12/2026) et le clone n’a aucun fichier `LICENSE`. Sans licence, le code reste « tous droits réservés » : personne ne peut le copier, le déployer ni y contribuer, et un lecteur pressé le voit en trois secondes.

**Avant de commencer, parie.** Sur les modules compilés dans `cmd/`, combien sont sous GPL ou LGPL ? Écris ton chiffre avant de relever les licences.

### Le travail

1. Choisis Apache-2.0. Raisons : une clause de brevets explicite, et c’est la licence de `e2b-dev/infra` et de `e2b-dev/E2B` (lue dans leurs fichiers `LICENSE`). Prends MIT seulement si tu veux un texte de dix lignes et que les brevets ne te concernent pas ; évite GPL et AGPL, qui éloignent les lecteurs d’un portfolio (un avis, pas une mesure).
2. Télécharge le texte officiel à la racine du dépôt avec `gh api licenses/apache-2.0 --jq .body > LICENSE`. Laisse le texte tel quel, sans y mettre ton nom : c’est cette forme que GitHub sait reconnaître.
3. Relève les licences des modules compilés dans `cmd/` avec `go-licenses`, avant de pousser.
   - Commandes : `go install github.com/google/go-licenses/v2@latest`, puis `go-licenses csv ./cmd/... 2>/dev/null | cut -d, -f3 | sort | uniq -c`. Non lancé ici ; si l’outil échoue avec ton Go, saute ce pas.
   - Résultat de la recherche : 38 modules lus avec `go list -deps`, aucune GPL ni LGPL, cinq modules River sous MPL-2.0 (Mozilla Public License).
   - Autre licence : si ton relevé en trouve une, note-la avant de pousser.
4. Ajoute une section `## License` à la fin de `README.md` : une phrase qui nomme la licence avec un lien vers `LICENSE`, et une phrase qui dit que les dépendances gardent leur propre licence (River est sous MPL-2.0).
5. Commite sur `main` et pousse : GitHub lit la licence sur la branche par défaut.

### Où regarder

- [`README.md:196`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L196) : la section `Development`, dernière du README : la section licence se met après
- [`go.mod:3`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/go.mod#L3) : la version de Go demandée, utile pour lire les licences avec le bon toolchain

Notions : Licence Apache-2.0, Copyleft.

### La preuve

```bash
echo "== licence reconnue par GitHub"
gh api 'repos/{owner}/{repo}/license' --jq '"spdx=" + (.license.spdx_id // "aucune")' 2>&1
echo "== section licence du README"
echo "readme_licence=$(grep -ciE '^#{1,3} +licen[sc]e' README.md)"
```

GitHub rend l’identifiant `Apache-2.0` (ou `MIT` si tu as pris l’autre option) et le README a une section licence.

Lance la commande depuis ton clone de fire2, avec `gh auth status` valide, une fois la licence poussée sur `main`.

- [ ] GitHub reconnaît la licence du dépôt
- [ ] Le README a une section licence
- [ ] L’API GitHub ne répond pas par une erreur

<details><summary>Trois indices</summary>

1. Le tableau des licences de `recherche/63-projet-maintenu-portfolio.md` §4.3, et la FAQ de la MPL citée là (questions 1, 8 et 11)
2. Copyleft : une licence qui impose ses règles aux versions modifiées du code qu’elle couvre ; la MPL le limite au fichier
3. Si tu modifiais un fichier de River, que devrais-tu publier ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Tu distribues un binaire qui contient River (MPL-2.0) : que dois-tu faire, et ton code devient-il MPL ?

- Dire où trouver le code source des fichiers sous MPL : un lien vers le dépôt de River suffit tant que tu ne le modifies pas (à confirmer en relisant la licence)
- Le copyleft de la MPL s’arrête au fichier : le code de fire2 qui l’importe garde sa licence
- Garder les avis de droit d’auteur des dépendances sous MIT, BSD et ISC

</details>

## 1.2 Réécrire le README sur l’état réel

*1 h*

Le README dit ce qui marche et ce qui manque, liste les vrais prérequis d’un worker (dont `xsave`), prévient que restaurer un snapshot l’exige aussi et commence par une commande qu’un inconnu lance sans KVM.

Le paragraphe `Project status` annonce encore un rootfs Alpine minimal alors que la suite du README décrit Ubuntu 24.04, et `Requirements` demande Go 1.23 alors que `go.mod` demande 1.26.0. Le README ne dit pas non plus qu’un processeur sans `xsave` ne démarre pas Firecracker, et ne restaurerait pas de snapshot (lecture du code, non essayé).

### Le travail

1. Depuis un clone neuf, lance ce que le README demande aujourd’hui et note chaque échec : c’est la liste de ce que le texte doit expliquer. `make sandbox-up` utilise `postgres:${POSTGRESQL_VERSION}` et rien dans le dépôt ne définit cette variable (`docker-compose.yml:8` ; non lancé ici). Ne lance pas `make sandbox-start` : il démarre des workers, et un worker refuse de démarrer sans jailer (`internal/packages/sandboxmgr/jailer.go:114`).
2. Remplace `Project status` par l’état réel : rootfs Ubuntu 24.04 avec l’agent en PID 1 (le premier processus de la VM, décrit plus bas dans le README), champs `runtime` et `image` encore ignorés, taille limitée à 1 vCPU et 256 Mio (`internal/packages/worker/monitoring.go:68`).
3. Ajoute `## Prerequisites` avec ce qu’un worker exige, et écris le mot `xsave` tel quel : la preuve le cherche.
   - Système : Linux x86_64 avec `/dev/kvm` (KVM, la virtualisation du noyau ; `ansible/roles/fire2_worker/tasks/main.yml:13`), root, cgroup v2, une plage d’UID (numéros d’utilisateur) libre et un pool dm-thin.
   - Jailer : un `jailer` exécutable (`internal/packages/sandboxmgr/jailer.go:114`).
   - `xsave` : `grep -c -w xsave /proc/cpuinfo` doit rendre plus de 0. Firecracker vérifie `KVM_CAP_XCRS` au démarrage (`src/vmm/src/arch/x86_64/kvm.rs:43`) ; sans lui, il ne démarre que derrière un script de test que le dépôt ne contient pas (`docs/ARCHITECTURE.md:90`).
   - API seule : elle n’a besoin que de Go 1.26, Docker et dbmate. Dis-le aussi.
4. Ajoute `## Limits` et écris les mots `network`, `snapshot`, `streaming` et `xsave` tels quels : la preuve les cherche.
   - Limites actuelles : pas de réseau dans la VM (le netns du shim ne contient que `lo`, `internal/packages/shim/server.go:198`), pas de snapshots, pas de fichiers par API, pas d’exec en flux, taille fixe.
   - Restauration : restaurer un snapshot demande en plus `xsave`, car Firecracker appelle `set_xcrs` sans condition (`src/vmm/src/arch/x86_64/vcpu.rs:967`). Lecture du code, non essayé.
5. Remplace la ligne `Requirements: Go 1.23+, …` de `## Running it` (`README.md:137`, périmée : le module demande Go 1.26) et mets en tête de la section la commande `go test -tags integration -run TestA1_WorkerCrashesAndComesBack ./test/divergence/` (Go et Docker, rien d’autre), puis la pile API, avec une ligne qui dit de définir `POSTGRESQL_VERSION` dans `.env` avant `make sandbox-up` (un correctif viendra à l’étape 11), puis le chemin worker avec KVM.

### Où regarder

- [`README.md:127-133`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L127-L133) : le paragraphe `Project status` à remplacer
- [`docker-compose.yml:8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docker-compose.yml#L8) : l’image Postgres construite avec une variable sans valeur par défaut
- [`internal/packages/sandboxmgr/jailer.go:114-138`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114-L138) : `Validate` : ce qu’un worker exige avant de démarrer
- [`test/divergence/CLAUDE.md:5`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L5) : la suite ne demande que Docker, ni KVM ni root
- [`src/vmm/src/arch/x86_64/vcpu.rs:967`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/arch/x86_64/vcpu.rs#L967) : Firecracker 1.19 : `set_xcrs` appelé sans condition à la restauration d’un snapshot
- [`src/vmm/src/arch/x86_64/kvm.rs:43`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/arch/x86_64/kvm.rs#L43) : Firecracker 1.19 : `KVM_CAP_XCRS` fait partie des capacités vérifiées au démarrage

Notions : Build tag, Testcontainers, Jailer, cgroup v2, Volume mince (dm-thin), XSAVE.

### La preuve

```bash
echo "== README"
echo "lignes_perimees=$(grep -ciE 'minimal alpine|Go 1\.23' README.md)"
sec() { awk -v t="$1" '$0 ~ "^## " t {f=1; next} /^## / {f=0} f' README.md; }
n=0; for m in network snapshot streaming xsave; do sec Limits | grep -qi "$m" && n=$((n+1)); done; echo "limites_dites=$n"
n=0; for m in '/dev/kvm' jailer 'cgroup v2' x86_64 xsave; do sec Prerequisites | grep -qiF -- "$m" && n=$((n+1)); done; sec Prerequisites | grep -qiw root && n=$((n+1)); echo "prerequis_dits=$n"
echo "commande_en_tete=$(sec 'Running it' | grep -m1 -E '^[[:space:]]*(\$ )?(go|make|docker|export|cp|git) ' | grep -c 'TestA1_WorkerCrashesAndComesBack')"
echo "== première commande go test du README, lancée telle quelle (avec -count=1 -v)"
cmd=$(sec 'Running it' | grep -m1 -E '^[[:space:]]*(\$ )?go test ' | sed -E 's/^[[:space:]]*(\$ )?//'); bash -c "${cmd/go test/go test -count=1 -v}" 2>&1 | grep -E '^(--- (PASS|FAIL|SKIP)|ok|FAIL)'
```

Le README n’a plus les deux erreurs d’état, ses sections `Limits` et `Prerequisites` contiennent les mots attendus (dont `xsave`), et le scénario A1 passe.

Docker doit tourner.

- [ ] Le README n’annonce plus Alpine minimal ni Go 1.23
- [ ] La section Limits cite network, snapshot, streaming et xsave
- [ ] La section Prerequisites cite KVM, jailer, cgroup v2, root, x86_64 et xsave
- [ ] Le README commence `## Running it` par la commande du scénario A1
- [ ] La première commande du README passe

<details><summary>Trois indices</summary>

1. `test/divergence/CLAUDE.md` (section Method), `docker-compose.yml` (la variable sans valeur par défaut), `docs/ARCHITECTURE.md:90` (le processeur sans XSAVE)
2. Un build tag : un fichier `//go:build integration` n’est compilé que si tu passes `-tags integration`
3. Qu’est-ce qu’un lecteur doit avoir installé pour lancer chaque commande de ton README ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la première commande du README est-elle un scénario de `test/divergence` et pas `make sandbox-start` ?

- Un worker exige KVM, jailer, cgroup v2 et root : sur un portable, `make sandbox-start` échoue au démarrage du worker
- Le banc de divergence ne remplace que Firecracker : il exécute le vrai code de l’orchestrateur et du worker avec un Postgres sous Docker
- Un inconnu voit ainsi du code de fire2 fonctionner avant d’avoir une machine KVM

</details>

## 1.3 Faire refuser `make` sans hôte explicite

*1 h 30*

Un `make` sans `API_HOST` refuse au lieu de viser la production, `fire2-mcp` sans `FIRE2_API_URL` s’arrête en nommant la variable, et `f2` garde son refus de la production (par `PROD_API_HOST` dans ton `.env`).

`make sandbox-list`, `sandbox-wipe` et `ansible-smoke` visent `PROD_API_HOST` tant qu’on ne passe pas `API_HOST` (`make/sandbox.mk:17-18`), `cmd/mcp` retombe sur une URL réelle (`cmd/mcp/main.go:26`) et `firecracker-smoke` sur une IP réelle (`Makefile:140`). Une valeur oubliée doit échouer au lieu de retomber sur la production.

### Le travail

1. Dans `make/sandbox.mk:17-22`, supprime `PROD_API_HOST` et le `ifeq`, laisse `API_HOST` vide par défaut. Garde `$(SANDBOX_LOG_DIR)/token-local` pour `localhost:*` et `127.0.0.1:*` (`$(filter localhost:% 127.0.0.1:%,$(API_HOST))`), car `f2` lit ce nom ; les autres hôtes écrivent dans `token-remote`. Ajoute une cible `sandbox-check-host` (`test -n "$(API_HOST)"`, message qui nomme `API_HOST`) et fais-en une dépendance de `sandbox-token`, que toutes les cibles `curl` appellent déjà.
2. Dans `sandbox-token` (`make/sandbox.mk:62-77`), garde `PROD_TOKEN` pour les hôtes distants, puis retire la valeur par défaut de `FC_HOST` (`Makefile:140`).
   - Hôte local : `localhost:*` ou `127.0.0.1:*` garde `cmd/devtoken`, comme aujourd’hui.
   - Autre hôte : écris `PROD_TOKEN` (il est dans ton `.env`) dans le fichier de jeton, ou échoue en le nommant.
   - Commentaires : mets à jour celui de la ligne 62 (`.gitignore` ignore déjà `.sandbox/`), et ceux qui disent que la production est la valeur par défaut (`make/sandbox.mk:12-14` et `:115-116`, `Makefile:100`).
   - `FC_HOST` : mets `FC_HOST ?=` vide, sans adresse, et fais échouer `firecracker-smoke` en nommant `FC_HOST` quand elle est vide. Sans cela, la preuve de 1.4 compte encore cette adresse.
3. `outils/f2.sh` (dépôt de la feuille de route) lit `PROD_API_HOST` dans ton terminal, puis dans `.env`, puis dans `make/sandbox.mk`, pour refuser la production : une fois la variable supprimée du Makefile, seules les deux premières sources restent. Mets `PROD_API_HOST=<adresse>` dans ton `.env` (non suivi) : `f2.sh` n’a rien à changer.
4. Dans `cmd/mcp/main.go`, supprime `defaultAPIURL` (`:26`, utilisé `:37`) : sans `FIRE2_API_URL`, le serveur quitte avec un message qui nomme la variable, avant de chercher un jeton. Mets à jour le commentaire de tête et `README.md:123`.
5. Lance la preuve : le faux `curl` empêche toute requête réelle, même si ton correctif manque.

### Où regarder

- [`make/sandbox.mk:17-18`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L17-L18) : l’adresse de production par défaut
- [`Makefile:140`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L140) : l’hôte par défaut de `firecracker-smoke`
- [`cmd/mcp/main.go:37`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/main.go#L37) : le repli sur l’URL par défaut
- [`make/sandbox.mk:62-77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L62-L77) : `sandbox-token` : la branche prod lit `PROD_TOKEN`, la branche locale demande `DATABASE_URL`

### La preuve

```bash
d=$(mktemp -d); printf '#!/bin/sh\necho curl_appele\n' > "$d/curl"; chmod +x "$d/curl"; printf x > "$d/jeton"
echo "== make sans API_HOST, puis avec un hôte local (faux curl, aucune requête réelle)"
o1=$(env -u API_HOST PATH="$d:$PATH" DATABASE_URL=postgresql://x make sandbox-list SANDBOX_TOKEN_FILE="$d/jeton" 2>&1); c1=$?
echo "$o1" | tail -2
o2=$(PATH="$d:$PATH" DATABASE_URL=postgresql://x make sandbox-list API_HOST=localhost:8081 SANDBOX_TOKEN_FILE="$d/jeton" 2>&1)
if [ $c1 -ne 0 ] && ! echo "$o1" | grep -q '^curl_appele' && echo "$o2" | grep -q '^curl_appele'; then echo garde_make=oui; else echo garde_make=non; fi
echo "== refus de f2 sur l'hôte de production"
echo "f2_garde=$(API_HOST=prod.example:8081 PROD_API_HOST=prod.example:8081 bash -c 'source ../fire2-roadmap/outils/f2.sh; f2 api GET /health' 2>&1 | grep -c 'vise la production')"
echo "== fire2-mcp sans FIRE2_API_URL"
go build -o "$d/mcp" ./cmd/mcp && echo "mcp_sans_url=$(FIRE2_TOKEN=x env -u FIRE2_API_URL "$d/mcp" </dev/null 2>&1 | grep -c FIRE2_API_URL)"
rm -rf "$d"
```

Le `make` sans hôte refuse sans appeler `curl`, le `make` avec un hôte local va jusqu’à `curl`, `f2` refuse l’hôte de production et `fire2-mcp` nomme `FIRE2_API_URL`.

Le faux `curl` empêche toute requête réelle. `DATABASE_URL` factice : `sandbox-token` le teste avant de lire le fichier de jeton. `f2.sh` doit être à `../fire2-roadmap/outils/`.

- [ ] `make` refuse sans `API_HOST` et accepte un hôte local
- [ ] `f2` refuse toujours l’hôte de production
- [ ] `fire2-mcp` sans URL s’arrête en nommant `FIRE2_API_URL`

<details><summary>Trois indices</summary>

1. `make/sandbox.mk:12-24` et `:62-77`, la fonction `_f2_prod` de `outils/f2.sh`
2. `make` lit les variables de la ligne de commande avant celles du fichier ; `?=` n’affecte que si la variable est absente
3. Que devient le refus de `f2` si la variable qu’il lit disparaît du Makefile ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une valeur vide qui échoue est-elle plus sûre qu’une valeur par défaut qui vise la production, même si tu es seul à l’utiliser ?

- Une cible destructive comme `sandbox-wipe` n’est gardée que par `CONFIRM=yes` (`make/sandbox.mk:122`) : un `API_HOST` oublié suffit à viser la production
- Un clone neuf n’a pas de `.env` : il reçoit le comportement par défaut sans le savoir
- L’échec dit quelle variable définir ; la valeur par défaut cache l’erreur jusqu’au dégât

</details>

## 1.4 Retirer les adresses de production d’Ansible et du front

*1 h 30 ; après 1.3*

Aucun fichier suivi par git ne contient l’adresse ou l’identifiant d’une machine de production. Un déploiement sans inventaire, ou avec une valeur vide, s’arrête avec un message qui dit quoi définir.

L’inventaire Ansible, deux fichiers de variables et `web/.env.production` contiennent des adresses réelles, et l’inventaire un nom de connexion SSH et des noms de clés (`ansible/inventory/hosts.yml`). Le dépôt est public : ces valeurs n’ont rien à y faire.

**Avant de commencer, parie.** Combien de fichiers suivis contiennent une adresse réelle ? Écris ton nombre, puis lance la ligne `git grep` de `avant` avant de rien changer.

### Le travail

1. Ansible : copie `ansible/inventory/hosts.yml` vers `hosts.example.yml` avec des adresses de documentation (`192.0.2.x`), des noms d’hôtes génériques (`worker-vm-1`, `orchestrator-1`), `ansible_user: deploy` et des clés `~/.ssh/example.key`. Ajoute `ansible/inventory/hosts.yml` à `.gitignore` et retire-le de l’index (`git rm --cached`). Retire aussi le nom de la machine de production des commentaires des autres fichiers suivis (`git grep -il maindev` en liste cinq : `Makefile`, `make/sandbox.mk`, `fire2_orchestrator/tasks/journald.yml`, `fire2_victorialogs/defaults/main.yml` et l’inventaire).
2. Dans `ansible/group_vars/workers.yml:5` et `all.yml:27`, supprime l’adresse en dur et dérive-la d’une seule variable, `orchestrator_ts_ip`.
   - Définition : dans `all.yml`, `orchestrator_ts_ip: "{{ lookup('env', 'ORCHESTRATOR_TS_IP') }}"`, comme `firecracker_kernel_url` lit `FIRECRACKER_KERNEL_URL`. Mets `ORCHESTRATOR_TS_IP` dans ton `.env`, à côté de `TAILSCALE_AUTHKEY`.
   - Dérivées : construis `orchestrator_grpc_addr` (`workers.yml`, port 7001) et `victorialogs_addr` (`all.yml`, port `victorialogs_port`) à partir d’elle.
   - Gardes : ajoute `orchestrator_ts_ip | length > 0` aux deux `assert` (`fire2_worker/tasks/main.yml:5`, `fire2_vector/tasks/main.yml:5`) et nomme `ORCHESTRATOR_TS_IP` dans leur `fail_msg`.
   - Piège : `"{{ lookup('env', 'X') }}:9428"` vaut `:9428` si `X` est vide et passe `| length > 0` ; c’est pourquoi l’hôte seul est testé.
   - Appels : tout appel d’Ansible qui joue ces rôles doit définir `orchestrator_ts_ip`, par variable d’environnement ou par `-e orchestrator_ts_ip=…`.
3. Dans `ansible-deploy` et `orchestrator-deploy` (`Makefile:71-73`, `:88-90`), refuse un `ANSIBLE_INVENTORY` absent avec un message qui renvoie à `hosts.example.yml`.
4. Front : retire `web/.env.production` de l’index, remplace la valeur de `web/.env.example` par `http://localhost:8081`, et fais échouer `web/src/api/client.ts:6` si `VITE_API_URL` est vide. Mets la vraie valeur dans les variables de ton hébergeur du front (non vérifié ici : elle y est peut-être déjà).
5. L’historique git garde les anciennes valeurs. Ce sont des adresses, pas des secrets ; décide si ça te gêne, et passe un scanner de secrets sur l’historique (`gitleaks`, non lancé ici) avant d’annoncer le dépôt.

### Où regarder

- [`ansible/group_vars/workers.yml:5`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/workers.yml#L5) : l’adresse gRPC écrite en dur, au-dessus d’un commentaire qui dit « no default »
- [`ansible/roles/fire2_vector/tasks/main.yml:5`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_vector/tasks/main.yml#L5) : l’assertion qui ne teste que la longueur
- [`web/src/api/client.ts:6`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/web/src/api/client.ts#L6) : la lecture de `VITE_API_URL`
- [`Makefile:71-73`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L71-L73) : `ansible-deploy`, qui lit `ANSIBLE_INVENTORY`
- [`ansible/group_vars/all.yml:27`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/all.yml#L27) : `victorialogs_addr` (ligne 27) : la seconde adresse en dur

Notions : Fichier ignoré mais déjà suivi, lookup('env') d’Ansible, Adresses de documentation.

### La preuve

```bash
echo "== adresses dans les fichiers suivis"
echo "adresses_en_clair=$(git grep -hoIE '([0-9]{1,3}\.){3}[0-9]{1,3}|duckdns|vercel\.app' -- . ':!*_test.go' ':!*.svg' ':!go.sum' ':!web/package-lock.json' | grep -vxE '127\.0\.0\.1|0\.0\.0\.0|192\.0\.2\.[0-9]+|198\.51\.100\.[0-9]+|203\.0\.113\.[0-9]+' | wc -l)"
echo "identifiants_en_clair=$(( $(git grep -lIiE 'maindev|ssh-key-' | wc -l) + $(git grep -hI 'ansible_user:' -- ansible | grep -vc 'ansible_user: deploy') ))"
echo "== inventaire Ansible"
o3=$(make ansible-deploy ANSIBLE_INVENTORY=ansible/inventory/absent.yml ANSIBLE_CMD=true 2>&1); c3=$?
if [ $c3 -ne 0 ] && echo "$o3" | grep -q 'hosts.example.yml' && git check-ignore -q ansible/inventory/hosts.yml && test -f ansible/inventory/hosts.example.yml; then echo ansible_prive=oui; else echo ansible_prive=non; fi
echo "== valeurs vides refusées"
echo "asserts_ts_ip=$(grep -l 'orchestrator_ts_ip | length > 0' ansible/roles/fire2_worker/tasks/main.yml ansible/roles/fire2_vector/tasks/main.yml 2>/dev/null | wc -l)"
echo "ts_ip_depuis_env=$(grep -l "lookup('env', 'ORCHESTRATOR_TS_IP')" ansible/group_vars/*.yml 2>/dev/null | wc -l)"
```

Un `git grep` ne trouve plus d’adresse réelle ni d’identifiant de connexion dans les fichiers suivis, le déploiement refuse un inventaire absent, et les deux rôles refusent un hôte d’orchestrateur vide.

Commence par la même ligne `git grep`, sans le filtre final ni rien changer : `git grep -hoIE '([0-9]{1,3}\.){3}[0-9]{1,3}|duckdns|vercel\.app' -- . ':!*_test.go' ':!*.svg' ':!go.sum' ':!web/package-lock.json'`. Les adresses qu’elle montre (hors `127.0.0.1` et `0.0.0.0`) donnent le chiffre de ta prédiction.

- [ ] Plus aucune adresse réelle dans les fichiers suivis
- [ ] Plus de nom de connexion SSH ni de clé réelle suivis
- [ ] Le déploiement refuse un inventaire absent, et l’inventaire réel est ignoré par git
- [ ] Les deux rôles testent `orchestrator_ts_ip`, lue dans `ORCHESTRATOR_TS_IP`
- [ ] `orchestrator_ts_ip` vient de la variable d’environnement, dans un seul fichier de variables

<details><summary>Trois indices</summary>

1. `ansible/roles/fire2_worker/tasks/main.yml:1-6`, `Makefile:51-53`
2. `lookup('env', …)` d’Ansible rend une chaîne vide si la variable manque ; `git rm --cached` retire un fichier de l’index sans l’effacer du disque
3. Que reçoit un `assert` qui teste seulement la longueur si tu colles un port après un hôte vide ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `git rm --cached` et `.gitignore` ensemble, et pas l’un des deux ?

- `.gitignore` n’agit que sur les fichiers pas encore suivis : le fichier déjà commité reste dans chaque PR
- `git rm --cached` sort le fichier de l’index sans l’effacer de ton disque, mais sans `.gitignore` il revient au prochain `git add .`
- Les anciens commits gardent les valeurs : seul un scanner sur l’historique le dit

</details>

## 1.5 Compiler, vérifier et tester chaque PR

*1 h 30*

Chaque PR (pull request, proposition de changement) et chaque push sur `main` lance `go build`, `go vet` (avec les tags `integration` et `jailer_e2e`) et `go test ./...` sur un runner GitHub. Une PR avec un test qui échoue est rouge, et le README affiche l’état du workflow.

Il n’y a pas de dossier `.github` : une PR peut être fusionnée avec un build cassé. Un essai à blanc du 24/12/2026 sur ce commit (Go 1.27.4, sans root ni Docker) donne `go test -count=1 ./...` vert avec 13 paquets `ok`, et `go vet` vert avec les tags `integration` et `jailer_e2e`. Le runner de GitHub n’a pas été essayé : la première chose à apprendre est ce qui passe vraiment là-bas.

**Avant de commencer, parie.** Combien de paquets afficheront une ligne `ok` dans le journal du premier run vert ? Écris ton chiffre (entre 8 et 16) avant de regarder.

### Le travail

1. Avant d’écrire le workflow, lance en local `go build ./... && go vet ./... && go test -count=1 ./...` et note ce qui échoue. Les tests qui demandent root se sautent seuls (`internal/packages/thin/dm_test.go:104-111`) : ils ne doivent pas faire échouer la CI.
2. Crée `.github/workflows/ci.yml` : déclencheurs `pull_request` et `push` sur `main` seulement (un `push` sur toutes les branches doublerait les runs d’une PR), `permissions: contents: read`, runner `ubuntu-24.04`, un job `test`.
3. Étapes : `actions/checkout`, `actions/setup-go` avec `go-version-file: go.mod` (le fichier demande `go 1.26.0`, `go.mod:3`), puis `go build ./...`, `go vet ./...`, `go vet -tags integration ./...`, `go vet -tags jailer_e2e ./internal/packages/sandboxmgr/` et `go test -count=1 ./...`. Les deux `vet` avec tag font compiler des fichiers que `go test ./...` ignore (essai à blanc du 24/12/2026 : les deux `vet` passent sans variable d’environnement).
4. Pousse la branche `ci-essai`, ouvre une PR en brouillon (`gh pr create --draft`) et vérifie que le run est vert. S’il est rouge pour une raison d’environnement, corrige ou saute le test avec un commentaire qui dit pourquoi ; ne baisse pas la barre. Un paquet dont tous les tests sont sautés imprime quand même `ok` (`internal/packages/thin/dm_test.go:104-111`).
5. Ajoute `test/ci_essai_test.go` (`package tests`, comme `test/minimal_config_test.go`) avec un test `TestCIEssai` qui appelle `t.Fatal`. Pousse : le run doit passer au rouge. Retire le fichier, pousse : le run repasse au vert.
6. Ajoute en tête du README, sous le titre `# Fire`, le badge du workflow (une ligne : menu Actions, « Create status badge », ou `[![CI](https://github.com/<toi>/fire2/actions/workflows/ci.yml/badge.svg)](https://github.com/<toi>/fire2/actions/workflows/ci.yml)`). Garde la branche `ci-essai` (la preuve lit ses runs), repasse la PR en prête (`gh pr ready`), fusionne-la sur `main` et vérifie que `ci.yml` y est : sans cela, `main` n’a pas de CI et la tâche 1.9 n’a rien à compléter.

### Où regarder

- [`go.mod:3`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/go.mod#L3) : la version de Go que la CI doit installer
- [`Makefile:9-10`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L9-L10) : `make test` lance `go test ./...`
- [`test/minimal_config_test.go:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/minimal_config_test.go#L1) : le paquet `tests`, dans lequel ajouter le test rouge
- [`internal/packages/thin/dm_test.go:104-111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/dm_test.go#L104-L111) : un test qui se saute sans root
- [`docs/ARCHITECTURE.md:84`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L84) : pourquoi `jailer_e2e` n’est pas dans `go test ./...`

Notions : CI (intégration continue), Build tag.

### La preuve

```bash
echo "== runs de la branche d'essai"
c=$(gh run list --workflow ci.yml --branch ci-essai --limit 10 --json conclusion --jq '.[].conclusion')
echo "rouge=$(echo "$c" | grep -c '^failure$') vert=$(echo "$c" | grep -c '^success$')"
gh run list --workflow ci.yml --branch ci-essai --limit 10 --json conclusion --jq '[.[].conclusion] | reverse | index("failure") as $f | rindex("success") as $s | "rouge_puis_vert=" + (if $f != null and $s != null and $f < $s then "oui" else "non" end)'
r=$(gh run list --workflow ci.yml --branch ci-essai --status failure --limit 10 --json databaseId --jq '.[].databaseId' | while read i; do gh run view "$i" --log 2>&1 | grep -q -- '--- FAIL: TestCIEssai' && echo $i; done | head -1)
echo "rouge_cause_test_essai=$([ -n "$r" ] && echo oui || echo non)"
echo "== paquets testés dans le dernier run vert"
id=$(gh run list --workflow ci.yml --branch ci-essai --status success --limit 1 --json databaseId --jq '.[0].databaseId')
echo "paquets_ok=$(gh run view "$id" --log 2>&1 | grep -oE '[[:space:]]ok[[:space:]]+github/nallanos/fire2/[^[:space:]]+' | awk '{print $2}' | sort -u | wc -l)"
echo "== vet avec tags"
gh run view "$id" --log 2>&1 | grep -oE 'go vet -tags [a-z0-9_,]+' | grep -oE 'integration|jailer_e2e' | sort -u | sed 's/^/vet_tag=/'
echo "== ci.yml sur main"
echo "ci_sur_main=$(gh api 'repos/{owner}/{repo}/contents/.github/workflows/ci.yml?ref=main' --jq .path 2>/dev/null | grep -c '^\.github/workflows/ci\.yml$')"
```

La branche d’essai a un run rouge dû à `TestCIEssai` puis un run vert, le run vert a testé plusieurs paquets, et ses journaux montrent les deux `go vet` avec tag.

La branche `ci-essai` doit avoir eu un run rouge (test `TestCIEssai`) puis un run vert, et sa PR doit être fusionnée sur `main`.

- [ ] La branche d’essai a eu un run rouge et un run vert
- [ ] Le run rouge vient du test d’essai, avant le run vert
- [ ] Le run rouge a échoué sur `TestCIEssai`
- [ ] Le run vert a testé au moins huit paquets
- [ ] Les deux `go vet` avec tag apparaissent dans le journal
- [ ] `ci.yml` est sur `main`

<details><summary>Trois indices</summary>

1. `docs/ARCHITECTURE.md:82-90` pour les tags, `Makefile:9-10` pour `make test`
2. Un build tag est une condition de compilation `//go:build …` ; un fichier dont la condition est fausse n’existe pas pour `go build`
3. Comment sais-tu, dans le journal, qu’un test n’a pas été sauté en silence ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi lancer `go vet` aussi avec `-tags integration` et `-tags jailer_e2e`, alors que `go test ./...` ne lit pas ces fichiers ?

- Sans le tag, le compilateur ignore ces fichiers : une erreur de compilation n’apparaît qu’au moment où quelqu’un lance la suite lourde, ou jamais pour `jailer_e2e`
- `jailer_e2e` demande root, KVM et un pool dm-thin (`docs/ARCHITECTURE.md:84`) : aucune CI gratuite ne le lance, `vet` est la seule vérification qui le voit
- `go vet` ne lance aucun test : il n’a besoin ni de Docker ni de KVM

</details>

## 1.6 Sonder KVM sur les runners gratuits

*1 h 30 ; en option*

Un workflow `kvm-probe.yml`, lançable à la main et chaque semaine, imprime ce que le runner offre (noyau, hyperviseur, `/dev/kvm`, `xsave`, cgroup v2) et ne bloque jamais une PR ; il devient utile quand tu veux lancer des tests KVM dans la CI.

`jailer_e2e` exige root, KVM et un pool dm-thin (`docs/ARCHITECTURE.md:84`). GitHub n’officialise pas la virtualisation imbriquée sur ses runners (`recherche/63-projet-maintenu-portfolio.md` §5.1). Sans mesure sur ton dépôt, tu ne sais pas si l’étape 4 peut rejouer `jailer_e2e` en CI.

**Avant de commencer, parie.** Sur un runner `ubuntu-24.04` gratuit, `/dev/kvm` s’ouvre-t-il après la règle udev, et chez quel hyperviseur ? Écris oui ou non et ton hyperviseur avant de lancer.

### Le travail

1. Crée `.github/workflows/kvm-probe.yml` : `workflow_dispatch` avec une entrée `echec` (`oui` ou `non`, `non` par défaut), un `schedule` hebdomadaire, runner `ubuntu-24.04` (étiquette fixe, pas `latest`), `timeout-minutes: 15`, `continue-on-error: true` sur le job, et une seule étape `echo`. Fusionne sur `main` : un `workflow_dispatch` ne se lance que si le fichier est sur la branche par défaut. Les versions suivantes se testent sans fusionner avec `gh workflow run kvm-probe.yml --ref <branche>`.
2. Étape 1 du workflow, sans rien modifier : imprime une ligne `PROBE clé=valeur` par fait sur le runner.
   - `PROBE noyau=…` : le noyau du runner.
   - `PROBE hyperviseur=…` : champ `Hypervisor vendor` de `lscpu`, `aucun` s’il est vide.
   - `PROBE xsave=…` : `oui` si `grep -qw xsave /proc/cpuinfo` réussit, sinon `non`. Sans `xsave`, Firecracker ne démarrerait pas sur ce runner sans script de contournement, et ne restaurerait pas de snapshot (lecture du code, non essayé).
   - `PROBE vmx_svm=…` : nombre de lignes `vmx` ou `svm` dans `/proc/cpuinfo`.
   - `PROBE cgroup=…` : `stat -fc %T /sys/fs/cgroup`, `cgroup2fs` attendu (`internal/packages/sandboxmgr/jailer.go:132`).
   - Piège : calcule chaque valeur dans une variable (`v=…; echo "PROBE noyau=$v"`), jamais le littéral final dans le script, car le journal réimprime le texte du script.
3. Étape 2 : écris la règle udev publiée par GitHub pour ouvrir `/dev/kvm` à tous les utilisateurs (annonce du 02/04/2024, `recherche/63` §5.1) : `echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules`, puis `sudo udevadm control --reload-rules` et `sudo udevadm trigger --name-match=kvm`. Imprime `PROBE kvm_rw=oui` ou `non` d’après un vrai test de lecture et d’écriture.
4. Étape 3 : un shell ne fait pas d’ioctl, utilise `python3 -c "import fcntl,os; print(fcntl.ioctl(os.open('/dev/kvm', os.O_RDWR), 0xAE00))"` (`KVM_GET_API_VERSION`, 12 attendu ; non vérifié ici : le numéro vient de la doc du noyau). Imprime `PROBE kvm_api=…` (un nombre ou `non`), puis `PROBE verdict=` calculé (`ok` ou `ko`). Chaque commande qui peut rater finit par `|| true` : le journal doit rester complet quand KVM manque.
5. Étape 4 : imprime `PROBE echec_force=` suivi de la valeur de l’entrée `echec`, puis sors en erreur si elle vaut `oui` : c’est la contre-épreuve du caractère non bloquant. Ne démarre pas Firecracker ici : l’étape 4 de la feuille de route le fait avec `jailer_e2e` sur ton hôte KVM.
6. Fusionne la version finale sur `main`, lance la sonde avec l’échec forcé et lis les lignes `PROBE` du journal.

### Où regarder

- [`docs/ARCHITECTURE.md:84`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L84) : ce que `jailer_e2e` exige de la machine
- [`internal/packages/sandboxmgr/jailer.go:132`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L132) : le contrôle de cgroup v2 du worker
- [`ansible/roles/fire2_worker/tasks/main.yml:13-22`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/main.yml#L13-L22) : le contrôle de `/dev/kvm` et de x86_64 déjà fait par Ansible

Notions : KVM et /dev/kvm, Virtualisation imbriquée, continue-on-error, Règle udev, workflow_dispatch, cgroup v2, XSAVE.

### La preuve

```bash
avant=$(gh run list --workflow kvm-probe.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // 0')
gh workflow run kvm-probe.yml -f echec=oui >/dev/null 2>&1
id=$avant; for i in $(seq 12); do sleep 5; id=$(gh run list --workflow kvm-probe.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // 0'); [ "$id" != "$avant" ] && break; done
gh run watch "$id" --interval 10 >/dev/null 2>&1
echo "== lignes PROBE du journal"
gh run view "$id" --log 2>&1 | sed -E 's/^[^\t]*\t[^\t]*\t[0-9TZ:.-]+ //' | grep -E '^PROBE [a-z_]+=[A-Za-z0-9._-]+' | sort -u
echo "== conclusion du run et de l'étape qui échoue"
echo "conclusion_du_run=$(gh run view "$id" --json conclusion --jq .conclusion)"
echo "etapes_en_echec=$(gh run view "$id" --json jobs --jq '[.jobs[0].steps[] | select(.conclusion=="failure")] | length')"
```

Le journal contient un verdict, le nom de l’hyperviseur et l’échec forcé, une étape a échoué, et le run est pourtant `success` : une sonde en échec ne bloque rien.

Le fichier `kvm-probe.yml` doit être sur `main`. La commande attend la fin du run : compte une à deux minutes.

- [ ] La sonde imprime un verdict calculé
- [ ] La sonde nomme l’hyperviseur du runner et dit si `xsave` est présent
- [ ] L’échec forcé a bien eu lieu
- [ ] Une étape a vraiment échoué
- [ ] Le run est `success` malgré l’échec forcé

<details><summary>Trois indices</summary>

1. `recherche/63-projet-maintenu-portfolio.md` §5.1 (règle udev) et §5.4 (protocole de la sonde), `docs/ARCHITECTURE.md:84`
2. Le noyau expose KVM par `/dev/kvm` ; une VM dans une VM demande la virtualisation imbriquée, que le fournisseur du runner doit activer
3. Que lirais-tu dans la sonde pour décider si l’étape 4 peut rejouer `jailer_e2e` en CI ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le job porte-t-il `continue-on-error: true` alors que chaque commande qui peut échouer finit déjà par `|| true` ?

- `|| true` garde le journal complet quand KVM manque ; `continue-on-error` couvre un échec imprévu (checkout, runner indisponible)
- Un run rouge d’une sonde informative ne doit pas bloquer la fusion d’une PR
- Un seul run vert ne prouve rien : le résultat dépend du cloud où le runner est placé (tickets cités en `63` §5.1), d’où le lancement hebdomadaire

</details>

## 1.7 Monter Postgres, l’API d’essai et lire ta machine

*1 h 45*

Un Postgres et une API à toi, séparés de l’instance en ligne, tournent sur une machine KVM : `f2 api GET /api/sandboxes` répond 200. La page `docs/mesures/hote.md` dit ce que la machine sait faire (CPU, `xsave`, noyau, taille de page, cgroup v2, `dm_thin_pool`, mémoire, disque) et sur quelle machine tu feras les étapes de snapshot.

Les preuves des étapes suivantes lancent `f2` et `f2h` contre une pile d’essai, et rien dans le dépôt ne dit comment l’avoir : `make sandbox-up` lit `POSTGRESQL_VERSION`, que rien ne définit (`docker-compose.yml:8`), et dbmate refuse un Postgres sans TLS tant que l’URL n’a pas `sslmode=disable`. Sans `xsave` dans `/proc/cpuinfo`, Firecracker 1.16.1 refuse de démarrer sauf derrière un script de test que le dépôt ne contient pas (`docs/ARCHITECTURE.md:90`) et une restauration de snapshot échouerait d’après le code (lecture, non essayé) : mieux vaut le savoir avant les étapes de snapshot.

**Avant de commencer, parie.** Sur ta machine d’essai, `grep -c -w xsave /proc/cpuinfo` rend-il 0 ou plus ? Écris-le avant de lancer.

### Le travail

1. Choisis une machine Linux x86_64 qui n’est pas ton worker en ligne et qui a `/dev/kvm`, root, Docker, Go et `dbmate`, puis lance `grep -c -w xsave /proc/cpuinfo`.
   - `dbmate` : le binaire de github.com/amacneil/dbmate.
   - Résultat : `0` veut dire sans `xsave`.
   - Sans `xsave` : les étapes 1 à 4 et 6 à 12 ne restaurent aucun snapshot et n’ont besoin que du démarrage, derrière le script de lancement de test que tu as écrit hors du dépôt (`docs/ARCHITECTURE.md:90`).
   - Avec `xsave` : les étapes 5, 13, 14, 15 (reprise) et 20 restaurent un snapshot et exigent un processeur qui l’a.
   - Exception 6.1 : la tâche 6.1 relira `docs/reseau-invariants.md`, la page écrite en 5.7 sur la « machine des snapshots » de `docs/mesures/hote.md`. Commite cette page et tire-la sur la machine de ton worker, ou fais 6.1 là-bas.
2. Écris `.env` à la racine de ton clone, sans guillemets, puis lance `POSTGRESQL_VERSION=17 make sandbox-up` et `make sandbox-migrate`.
   - Contenu : `DATABASE_URL=postgresql://temporal:temporal@localhost/temporal?sslmode=disable` et `DBMATE_NO_DUMP_SCHEMA=true`. `.gitignore:17` ignore ce fichier.
   - `.env` existant : si une ligne `DATABASE_URL` s’y trouve déjà, remplace-la ; elle ne doit pas viser la production.
   - Lecture par `make` : le Makefile inclut `.env` puis exporte tout (`make/sandbox.mk:3-4`), donc `make sandbox-token` et `make sandbox-migrate` le voient dans n’importe quel terminal.
   - `sslmode=disable` : la valeur par défaut de `internal/app/config.go:75` n’a pas `sslmode`, et dbmate exige TLS alors que le Postgres de `docker-compose.yml` n’en a pas (doc de dbmate ; non essayé ici).
   - `DBMATE_NO_DUMP_SCHEMA` : sans elle, dbmate écrit `db/schema.sql` dans ton clone et a besoin de `pg_dump`.
   - Version : `17` est un exemple ; prends la version majeure de ton Postgres en ligne si tu la connais.
3. Écris `~/fire2-api-essai.sh` hors du dépôt, lance-le depuis ton clone avec `bash ~/fire2-api-essai.sh`, puis vérifie `curl -s localhost:8081/health`.
   - Contenu : `set -a; . ./.env; set +a; pkill -x fire2-api; sleep 1; go build -o /tmp/fire2-api ./cmd/api || exit 1; PORT=8081 ORCHESTRATOR_GRPC_BIND_HOST=127.0.0.1 nohup /tmp/fire2-api > /tmp/api.log 2>&1 &`, puis 30 essais d’une seconde de `curl -sf localhost:8081/health` ; sinon `tail /tmp/api.log` et `exit 1`.
   - Rôle : il lit `.env`, arrête l’API d’essai en cours, reconstruit et relance. Les tâches suivantes relancent l’API avec lui.
   - Variables : ce que tu exportes ou mets devant dans ton terminal (`FIRE2_CONTROL_AUTH=off bash ~/fire2-api-essai.sh`) passe à l’API, sauf ce que `.env` fixe.
   - `ORCHESTRATOR_GRPC_BIND_HOST` : sans elle, l’API cherche l’adresse Tailscale (`internal/app/config.go:87-95`).
4. Prends un jeton : `export API_HOST=localhost:8081 FIRE2_HOTE=local`, `make sandbox-token API_HOST=localhost:8081` (il lit le `.env` du pas 2), `source ../fire2-roadmap/outils/f2.sh`, puis `f2 api GET /api/sandboxes`. Si `FIRE2_HOTE` doit nommer une autre machine, c’est son nom ssh. Déclare ensuite la machine, une fois : `f2 essai` (il montre son nom et attend le mot `essai` ; sans ça `f2h` refuse, et la preuve l’appelle).
5. Écris `docs/mesures/hote.md` : la sortie de la partie « ta machine » de la preuve (la fonction `faits` lancée par `f2h`), une ligne `clé=valeur` par fait, puis une ligne `Machine des snapshots : <nom de la machine>` (ou `reportés`) avec ta décision et la raison en une phrase. Commite-la : elle sert aux étapes de snapshot.

### Où regarder

- [`docs/ARCHITECTURE.md:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : l’environnement d’un worker et le cas du processeur sans `xsave`
- [`docker-compose.yml:8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docker-compose.yml#L8) : l’image Postgres, qui lit `POSTGRESQL_VERSION`
- [`make/sandbox.mk:3-4`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L3-L4) : `.env` est inclus, puis toutes les variables sont exportées vers les recettes
- [`make/sandbox.mk:31-32`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/make/sandbox.mk#L31-L32) : `sandbox-migrate` lance dbmate sans option
- [`internal/app/config.go:75`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/config.go#L75) : l’URL de base de données par défaut, sans `sslmode`
- [`src/vmm/src/arch/x86_64/kvm.rs:43`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/arch/x86_64/kvm.rs#L43) : Firecracker 1.19 : `KVM_CAP_XCRS` fait partie des capacités vérifiées au démarrage

Notions : KVM et /dev/kvm, cgroup v2, Volume mince (dm-thin), XSAVE.

### La preuve

```bash
echo "== API d'essai"
f2 api GET /api/sandboxes | tail -n 1
echo "== ta machine"
faits() {
  echo "cpu=$(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2 | sed 's/^ *//')"
  echo "xsave=$(grep -qw xsave /proc/cpuinfo && echo oui || echo non)"
  echo "noyau=$(uname -r)"
  echo "page=$(getconf PAGESIZE)"
  echo "cgroup2=$([ "$(stat -fc %T /sys/fs/cgroup)" = cgroup2fs ] && echo oui || echo non)"
  echo "dm_thin=$( { modinfo dm_thin_pool >/dev/null 2>&1 || grep -qw dm_thin_pool /proc/modules || grep -q 'dm-thin-pool' /lib/modules/$(uname -r)/modules.builtin 2>/dev/null; } && echo oui || echo non )"
  echo "memoire=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
  echo "disque=$(df -BG --output=avail /var | tail -n 1 | tr -dc 0-9)"
}
f2h "$(declare -f faits); faits"
echo "== ta page de machine"
echo "hote_md faits=$(grep -cE '^(cpu|xsave|noyau|page|cgroup2|dm_thin|memoire|disque)=' docs/mesures/hote.md 2>/dev/null) decision=$(grep -ciE '^machine des snapshots *: *[^ ]' docs/mesures/hote.md 2>/dev/null)"
```

L’API répond 200, la machine imprime ses huit faits (`xsave=non` est un constat, il est accepté), cgroup v2 et `dm_thin_pool` sont disponibles et `hote.md` contient les huit faits et la décision.

Postgres tourne, `.env` est écrit et `bash ~/fire2-api-essai.sh` a lancé l’API ; `export API_HOST=localhost:8081 FIRE2_HOTE=local`, `source ../fire2-roadmap/outils/f2.sh` dans ce terminal, la machine déclarée par `f2 essai` (une fois), et `docs/mesures/hote.md` écrit. Si le worker sera sur une autre machine, `FIRE2_HOTE` est son nom ssh.

- [ ] L’API d’essai répond 200
- [ ] La machine imprime ses faits, `xsave` oui ou non
- [ ] cgroup v2 et `dm_thin_pool` sont disponibles
- [ ] `docs/mesures/hote.md` a les huit faits et la décision

<details><summary>Trois indices</summary>

1. `docs/ARCHITECTURE.md:82-90` (ce qu’exigent les tests `jailer_e2e`, donc un worker), `make/sandbox.mk:25-40` (les cibles de la pile locale), `internal/app/config.go:70-95` (l’URL et l’adresse de bind par défaut)
2. XSAVE : une extension du processeur que KVM annonce par `KVM_CAP_XCRS` ; voir `recherche/31-firecracker-snapshots.md` §14.4
3. Que lis-tu dans `/tmp/api.log` si `go run ./cmd/api` ne répond pas, et que dit dbmate si l’URL n’a pas `sslmode=disable` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `xsave=non` n’empêche-t-il pas de finir cette tâche, et que change-t-il pour la suite de la feuille de route ?

- C’est un constat sur la machine, pas une erreur de fire2 : la fiche existe pour que tu le saches avant de coder
- Sans `xsave`, Firecracker refuse de démarrer faute de `KVM_CAP_XCRS` : il ne démarre que derrière un script de lancement de test, hors du dépôt
- Un snapshot se prendrait mais ne se restaurerait pas (`KVM_SET_XCRS` rend `-EINVAL`, lecture du code, non essayé) : les étapes 5, 13, 14, 15 et 20 demandent une autre machine, ou un report

</details>

## 1.8 Installer le worker d’essai et créer une sandbox

*1 h 45 ; après 1.7*

Un worker à toi, installé par le rôle Ansible `fire2_worker` sur la machine KVM de 1.7 et enregistré auprès de ton API d’essai, tourne : une sandbox créée répond à un calcul fait dans la VM.

Les preuves des étapes suivantes créent des sandboxes sur un worker d’essai, et rien dans le dépôt ne dit comment l’installer sans toucher à la production : `ansible/group_vars/workers.yml:5` pointe vers l’orchestrateur en ligne (avant 1.4), et sans `-e` ton worker s’y enregistrerait.

### Le travail

1. Prérequis de cette partie : `python3-virtualenv` (`make ansible-install` lance `python3 -m virtualenv`, `Makefile:57`), `sudo` sans mot de passe et une machine Debian ou Ubuntu (le rôle installe ses paquets avec `apt`, `tasks/thinpool.yml:15`). Le rôle installe aussi Tailscale sur la machine s’il manque, par `curl | sh` (`tasks/tailscale.yml`), et ne la fait rejoindre ton réseau que si `TAILSCALE_AUTHKEY` est défini : décide avant de continuer si tu l’acceptes sur cette machine.
2. Prépare : `make ansible-install`, puis mets le noyau `vmlinux` et l’image `rootfs.ext4` dans `dist/`, à la racine du clone (git ignore ce dossier).
   - Images : télécharge-les avec `curl --create-dirs -fo dist/<nom>` (en lecture seule), depuis `FIRECRACKER_KERNEL_URL` et `FIRECRACKER_ROOTFS_URL`, à mettre dans `.env` (`ansible/group_vars/workers.yml:22-23`). Le propriétaire du stockage te les donne ; sans elles, tu n’as aucun moyen d’obtenir `vmlinux`.
   - Rootfs : `make rootfs ROOTFS_BASE=<rootfs de base>` (`Makefile:122-128`) le refait et l’écrit au même endroit, `dist/rootfs.ext4`.
   - `make ansible-build` écrit aussi dans `dist/` : le rôle copie de là `worker` et `fire2-shim` (`ansible/roles/fire2_worker/tasks/binary.yml`).
3. Écris `~/fire2-essai.sh` (`#!/bin/bash` en tête, puis `chmod +x`), hors du dépôt : une commande qui met toute la pile d’essai à la version de ton clone. Le worker s’installe avec le rôle `fire2_worker` seul, par un playbook et un inventaire à toi.
   - Playbook et inventaire : `ansible/essai.yml` (`hosts: workers`, `become: true`, `roles: [fire2_worker]`) et `ansible/inventaire-essai.ini` (`[workers]` puis `localhost ansible_connection=local`). Ajoute les deux chemins à `.git/info/exclude` : git ne les suit pas.
   - Ordre : `set -e`, `cd` dans ton clone, `set -a; . ./.env; set +a`, `make sandbox-migrate`, pose des images, `make ansible-build`, le playbook, puis `bash ~/fire2-api-essai.sh` (1.7). Le worker passe avant l’API : l’étape 3 l’exigera.
   - Playbook : `.venv/bin/ansible-playbook ansible/essai.yml -i ansible/inventaire-essai.ini -e …` avec tous tes `-e`, et `"$@"` à la fin pour en ajouter à l’appel.
   - Adresses : `-e orchestrator_grpc_addr=127.0.0.1:7001 -e orchestrator_ts_ip=127.0.0.1 -e worker_advertised_host=127.0.0.1`. `orchestrator_ts_ip` est exigée depuis 1.4 et sans effet avant. Sans les autres `-e`, ton worker s’enregistrerait auprès de l’orchestrateur en ligne.
   - Fichiers : `sudo mkdir -p /opt/fire2/firecracker/images` (au premier déploiement, le rôle ne le crée que plus tard), puis `NOYAU=${NOYAU:-dist/vmlinux}` et `ROOTFS=${ROOTFS:-dist/rootfs.ext4}`. Si `cmp -s` les trouve différents de ceux du dossier, `sudo cp --sparse=always` sous un nom temporaire, puis `sudo mv`.
   - Variables : `-e firecracker_kernel_url=http://127.0.0.1:9/vmlinux -e firecracker_rootfs_url=http://127.0.0.1:9/rootfs.ext4`, et leurs sommes `-e firecracker_kernel_sha256=$(sha256sum "$NOYAU" | cut -d' ' -f1)`, de même `firecracker_rootfs_sha256` avec `$ROOTFS`.
   - Adresses mortes exprès : `get_url` ne télécharge rien quand le fichier posé a la bonne somme (essayé avec ansible-core 2.21 ; le dépôt installe 2.19, non vérifié sur cette version, mais `defaults/main.yml:48-52` annonce le même comportement). Une adresse vide, elle, ferait sauter l’import dans le pool (`tasks/thinpool.yml:70`).
   - Règle pour toute la suite : une image ou un noyau neuf se met dans `dist/`, puis tu lances `~/fire2-essai.sh`. Il le pose, le rôle l’importe dans le pool, et la base, le worker et l’API passent à la version de ton clone.
   - Variables de l’API : celle qu’elle doit garder va dans `.env`. Celle d’une seule preuve se met devant `bash ~/fire2-api-essai.sh`, lancé après.
4. Sur une machine `xsave=non` (fiche de 1.7), ajoute à `~/fire2-essai.sh` `-e firecracker_jailer_bin=<ton script de lancement>`.
   - Variable : `firecracker_jailer_bin` est une variable du rôle (`defaults/main.yml:77`), lue par `worker.env.j2:14`.
   - Script : il doit finir par `exec` sur le vrai jailer installé par le rôle (`docs/ARCHITECTURE.md:90`).
   - Second script : prévois-en un du même genre pour Firecracker lancé sans jailer (4.4 et 5.1).
   - Emplacement : ne pose aucun des deux dans `/usr/local/bin` sous le nom d’un vrai binaire, car le rôle l’écraserait au prochain déploiement.
   - Statut : rien de cela n’a été essayé ici.
5. Crée une sandbox : `f2 new`, puis `f2 run <id> 'echo ok'`. Si la création rend 502, lis `journalctl -u fire2-worker` et `/tmp/api.log` : le message d’origine du worker n’est que dans le journal de l’API (`recherche/12-fire2-exploitation.md` §2.1.2). Si la machine n’est pas encore déclarée (1.7), lance `f2 essai` : il affiche aussi l’état de `fire2-worker`.

### Où regarder

- [`ansible/roles/fire2_worker/tasks/main.yml:23-29`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/main.yml#L23-L29) : ce que le rôle installe, dans l’ordre
- [`ansible/group_vars/workers.yml:5`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/group_vars/workers.yml#L5) : l’adresse gRPC écrite en dur, que `-e` doit remplacer
- [`cmd/worker/main.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L77) : `Validate` : le worker refuse de démarrer sur une configuration de jailer inutilisable
- [`ansible/roles/fire2_worker/templates/worker.env.j2:14`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/worker.env.j2#L14) : `FIRE2_JAILER_BIN`, qu’on remplace par ton script de lancement
- [`docs/ARCHITECTURE.md:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : le script de lancement exigé sans `xsave`

Notions : Jailer, KVM et /dev/kvm.

### La preuve

```bash
echo "== une sandbox répond"
id=$(f2 new)
f2 run "$id" 'echo reponse-$((6*7))'
f2 clean
```

Une sandbox est créée, répond à un calcul fait dans la VM, puis est supprimée.

Postgres et l’API de 1.7 tournent, le worker est installé ; `export API_HOST=localhost:8081 FIRE2_HOTE=local` et `source ../fire2-roadmap/outils/f2.sh` dans ce terminal.

- [ ] Une sandbox créée répond à un calcul fait dans la VM
- [ ] La commande se termine bien

<details><summary>Trois indices</summary>

1. `ansible/roles/fire2_worker/tasks/main.yml:23-29` (l’ordre d’installation) et `cmd/worker/CLAUDE.md` (variables et refus au démarrage)
2. Priorité des variables d’Ansible : `-e` est la plus forte, `group_vars` une des plus faibles
3. Que lis-tu dans `journalctl -u fire2-worker` si le worker refuse de démarrer, et dans `/tmp/api.log` si la création rend 502 ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi passer `-e orchestrator_grpc_addr=…` plutôt que d’écrire ton adresse dans `group_vars/workers.yml` ?

- Sans `-e`, le worker lit la valeur du dépôt et s’enregistre auprès de l’orchestrateur en ligne
- `-e` n’existe que dans ta commande : rien n’entre dans un commit, alors que 1.4 vient de sortir ces valeurs du dépôt
- Une variable passée avec `-e` l’emporte sur toutes les autres sources d’Ansible, `group_vars` compris

</details>

## 1.9 Lancer les 21 scénarios de divergence en CI

*1 h 30 ; démo de l’étape ; après 1.5, 1.4, 1.8*

Un job `integration` lance les tests sous Docker à chaque PR. Une PR cassée exprès fait passer un scénario de divergence au rouge, la correction le ramène au vert, et les 21 scénarios apparaissent dans le journal.

Le banc `test/divergence` (21 scénarios) est le meilleur test du dépôt, et il ne tourne que si tu le lances. Il n’a besoin ni de KVM ni de root, seulement de Docker (`test/divergence/CLAUDE.md:5`). Les 32 s de `docs/state-divergence.md` ne viennent pas d’un runner GitHub (machine non nommée) : la durée sur ton runner est à mesurer.

**La démo.** Une PR cassée exprès passe au rouge sur un scénario de divergence, puis au vert quand tu annules la casse, et le journal du run vert liste les 21 scénarios en `--- PASS`.

**Avant de commencer, parie.** Quel scénario passe au rouge quand tu neutralises la requête des orphelins, et quel message affiche-t-il ? Écris ta réponse avant de pousser.

### Le travail

1. Crée la branche `ci-integration` depuis `main` (qui porte `ci.yml` depuis 1.5) et ajoute à `ci.yml` un job `integration` (`name: integration`), avec le même runner et le même `setup-go` que `test`. Ne le fais pas dépendre de `test` : les deux tournent en parallèle.
2. Deux étapes : `go test -tags integration -count=1 -v -timeout 10m ./test/divergence/`, puis `go test -tags integration -count=1 -timeout 10m ./internal/...` pour les autres tests qui utilisent Postgres (`internal/testutil/postgres.go`). Docker est présent sur les runners hébergés (non vérifié ici). Ouvre une PR, attends le run vert de `integration` et fusionne-la sur `main`.
3. Si un scénario est rouge au premier run, corrige la cause au lieu de supprimer le test.
   - Cause : un trou connu ou un vrai défaut. La doc dit qu’aucun trou n’est ouvert aujourd’hui (`docs/state-divergence.md:20`).
   - Règle du banc : `t.Skip` est interdit pour un trou ; un scénario qui en révèle un reste rouge et échoue par `gap(...)` avec un renvoi vers `docs/state-divergence.md` (`test/divergence/CLAUDE.md`, section Conventions).
   - Fusion : ne fusionne qu’avec la suite verte. Un scénario sauté n’imprimerait pas `--- PASS`, donc la démo échouerait.
   - `continue-on-error` : ne le mets pas sur ce job, car le run resterait vert et la démo ne pourrait pas passer au rouge.
   - Charge : si un scénario n’est instable que sous charge (délais courts du banc : heartbeat 2 s, réapeurs 200 ms), ajoute `-parallel 4` à la commande et note la durée mesurée du job.
4. Démo : après cette fusion, crée la branche `demo-rouge-puis-vert` depuis `main` et neutralise la requête des orphelins de `ReconcileInventory` (`internal/packages/sandbox/repository_reconcile.go:186-193` : fais rendre `nil, nil` à l’appel `queryIDs` qui la suit), la première ligne du tableau « Contre-épreuve » de `docs/state-divergence.md:118`. Ouvre une PR en brouillon : le job `integration` doit passer au rouge, avec le scénario `B2` en échec d’après la doc (non lancé ici).
5. Annule la modification et pousse : le job repasse au vert et les 21 scénarios apparaissent en `--- PASS` dans le journal. Ferme la PR sans la fusionner.

### Où regarder

- [`test/divergence/CLAUDE.md:5`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/CLAUDE.md#L5) : le tag `integration`, Docker, et la règle sur la porte « verte »
- [`docs/state-divergence.md:118-124`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L118-L124) : le tableau de contre-épreuve : quel mécanisme neutraliser, quel scénario passe au rouge
- [`internal/packages/sandbox/repository_reconcile.go:186-193`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/repository_reconcile.go#L186-L193) : la requête des orphelins à neutraliser
- [`internal/testutil/postgres.go:111-115`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/postgres.go#L111-L115) : le conteneur Postgres que chaque scénario démarre

Notions : Testcontainers, Build tag, CI (intégration continue).

### La preuve

```bash
b=demo-rouge-puis-vert
echo "== ordre des runs de la branche"
gh run list --workflow ci.yml --branch "$b" --limit 10 --json conclusion --jq '[.[].conclusion] | reverse | index("failure") as $f | rindex("success") as $s | "rouge_puis_vert=" + (if $f != null and $s != null and $f < $s then "oui" else "non" end)'
r=$(gh run list --workflow ci.yml --branch "$b" --status failure --limit 10 --json databaseId --jq '.[].databaseId' | while read i; do gh run view "$i" --log 2>&1 | grep -qE -- '--- FAIL: Test[A-E][0-9]_' && echo $i; done | head -1)
v=$(gh run list --workflow ci.yml --branch "$b" --limit 10 --json conclusion,databaseId --jq '[.[]|select(.conclusion=="success")]|first|.databaseId')
echo "== scénarios en échec dans le run rouge"
gh run view "$r" --log 2>&1 | grep -E -- '--- FAIL: Test[A-E][0-9]_' | sed -E 's/.*--- FAIL: /rouge=/; s/ .*//' | sort -u | head -3
echo "== scénarios réussis dans le run vert"
gh run view "$v" --log 2>&1 | grep -E -- '--- PASS: Test[A-E][0-9]_' | sed -E 's/.*(--- PASS)/\1/; s/ \(.*//' | sort -u
```

Le run rouge nomme au moins un scénario en échec, le run vert en liste 21 réussis, et le rouge est plus ancien que le vert.

La branche `demo-rouge-puis-vert` doit avoir un run rouge puis un run vert (une PR en brouillon suffit), et `main` doit contenir le job `integration`.

- [ ] Les runs de la branche vont du rouge au vert
- [ ] Un scénario de divergence est en échec dans le run rouge
- [ ] Les 21 scénarios passent dans le run vert

<details><summary>Trois indices</summary>

1. `test/divergence/CLAUDE.md` (sections Method et Conventions), `docs/state-divergence.md:118-124`
2. `t.Parallel()` : les scénarios tournent en même temps, chacun avec son propre Postgres dans un conteneur
3. Que fait le banc quand un scénario révèle un trou connu : un `t.Skip`, ou un échec par `gap(...)` qui pointe vers `docs/state-divergence.md` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la contre-épreuve doit-elle montrer un scénario rouge nommé, et pas seulement un job rouge ?

- Un job peut être rouge pour une autre cause (build, Docker, délai) : cela ne prouve pas que le scénario protège le mécanisme cassé
- `docs/state-divergence.md` relie chaque mécanisme neutralisé à un scénario précis : ici B2
- Un scénario vert pour la mauvaise raison est le risque que le banc élimine en mettant hors d’atteinte le mécanisme concurrent

</details>

## Les mots de cette étape

- **Adresses de documentation** : Les blocs `192.0.2.0/24`, `198.51.100.0/24` et `203.0.113.0/24` sont réservés aux exemples : ils n’appartiennent à personne. ([source](https://www.rfc-editor.org/rfc/rfc5737))
- **Build tag** : Condition écrite en tête d’un fichier Go (`//go:build integration`). Si le tag n’est pas passé avec `-tags`, le fichier est ignoré par `go build`, `go vet` et `go test`. ([source](https://pkg.go.dev/cmd/go#hdr-Build_constraints))
- **cgroup v2** : Mécanisme du noyau qui limite le processeur et la mémoire d’un groupe de processus. Le jailer en a besoin pour borner chaque VM.
- **CI (intégration continue)** : Machine qui compile et teste le code à chaque PR (ou à chaque tag), sans que tu aies à y penser. Ici c’est GitHub Actions, décrit par des fichiers de `.github/workflows/`. ([source](https://docs.github.com/en/actions))
- **continue-on-error** : Option d’un job GitHub Actions : si le job échoue, le run n’est pas marqué en échec pour autant. Elle sert aux contrôles informatifs. ([source](https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions#jobsjob_idcontinue-on-error))
- **Copyleft** : Licence qui impose ses règles aux versions modifiées du code qu’elle couvre. La GPL l’applique à tout le programme, la MPL-2.0 seulement aux fichiers modifiés.
- **Fichier ignoré mais déjà suivi** : Une ligne de `.gitignore` ne concerne que les fichiers pas encore suivis. Un fichier déjà commité reste suivi : `git rm --cached` le retire de l’index sans l’effacer du disque.
- **Jailer** : Programme de Firecracker qui enferme chaque VM avant de lancer Firecracker : il rejoint un netns si on lui en donne un (`--netns <chemin>`), construit un chroot, change d’uid, crée de nouveaux espaces de noms et un cgroup. Il doit donc démarrer en root. Un worker de fire2 refuse de démarrer sans lui. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md))
- **KVM et /dev/kvm** : KVM est la fonction du noyau Linux qui fait tourner des machines virtuelles à vitesse matérielle, exposée par le fichier `/dev/kvm`. Firecracker en a besoin : sans elle, aucune microVM ne démarre. ([source](https://docs.kernel.org/virt/kvm/api.html))
- **Licence Apache-2.0** : Licence permissive : on peut copier, modifier et redistribuer le code, y compris dans un produit payant, en gardant l’avis de licence. Elle donne aussi aux utilisateurs une licence de brevet explicite. ([source](https://www.apache.org/licenses/LICENSE-2.0))
- **lookup('env') d’Ansible** : `lookup('env', 'NOM')` donne la valeur de la variable d’environnement `NOM` de la machine qui lance Ansible, ou une chaîne vide si elle n’existe pas.
- **Règle udev** : udev crée les fichiers de `/dev` et fixe leurs droits. Une règle udev peut rendre `/dev/kvm` lisible et modifiable par l’utilisateur du runner.
- **Testcontainers** : Bibliothèque de test qui démarre un conteneur Docker (ici un Postgres) pour la durée d’un test. fire2 s’en sert dans `internal/testutil/postgres.go`. ([source](https://golang.testcontainers.org/))
- **Virtualisation imbriquée** : Faire tourner une VM dans une VM. Un runner GitHub est déjà une VM : son fournisseur doit exposer KVM à l’intérieur, et GitHub ne le garantit pas.
- **Volume mince (dm-thin)** : Module du noyau (device-mapper) qui découpe un pool de blocs en volumes. Un volume n’occupe de la place que là où on a écrit, et il peut être un instantané d’un autre : les deux partagent leurs blocs jusqu’à la première écriture. fire2 sert un volume par sandbox. ([source](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html))
- **workflow_dispatch** : Déclencheur de GitHub Actions qui lance un workflow à la main, par exemple avec `gh workflow run`. Le fichier doit être sur la branche par défaut.
- **XSAVE** : Extension des processeurs x86 qui sauvegarde l’état des registres étendus (vectoriels). Firecracker exige que KVM l’expose (`KVM_CAP_XSAVE` et `KVM_CAP_XCRS`) et refuse de démarrer sinon, sauf contournement de test (`docs/ARCHITECTURE.md:90`). Un snapshot ne se restaure pas non plus sur une machine qui ne l’a pas (lecture du code, non essayé ici). On la voit par `grep -c -w xsave /proc/cpuinfo`.
