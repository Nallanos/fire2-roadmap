<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 4. Un moteur à jour

[Feuille de route](../ROADMAP.md#étape-4-un-moteur-à-jour) · [avant : 3. Fermer le plan de contrôle](03-porte.md) · [après : 5. Un snapshot à la main](05-essai.md)

fire2 utilise Firecracker 1.16.1 (version fixée dans Ansible), que Firecracker ne maintient plus depuis le 03/12/2026 : l’Ansible, une ligne de `docs/ARCHITECTURE.md` et les mesures n’ont jamais connu d’autre version, et personne ne contrôle qu’un binaire installé est celui qu’on croit. Le noyau invité n’a ni recette ni liste d’options, `RLIMIT_FSIZE` vaut 64 Mio pour toutes les VM, et l’image n’a pas git. Aucun snapshot n’existe : changer de version, de noyau et d’image ne casse rien aujourd’hui, ce sera plus cher ensuite.

**À la fin** : fire2 tourne sur Firecracker 1.19 (repli 1.18) dont version et sommes sont vérifiées au démarrage, avec une suite de jail verte et datée, un noyau contrôlé dont le transport virtio est choisi par écrit, une limite de fichier qui suit la mémoire de la VM et une image où `git` répond.

**Si tu t’arrêtes ici** : Après 4.4 : un hôte en Firecracker 1.19 avec une suite de jail verte et datée. Après 4.8 : en plus mesuré, noyau et image contrôlés, prêt pour l’étape 5 (essai à la main), mais pas encore de réseau.

| Tâche | Durée |
|---|---|
| [4.1 Verrouiller la version de Firecracker](#41-verrouiller-la-version-de-firecracker) | 1 h |
| [4.2 Refuser au démarrage un binaire Firecracker inattendu](#42-refuser-au-démarrage-un-binaire-firecracker-inattendu) | 1 h 15 |
| [4.3 Installer la version visée de Firecracker sur l’hôte d’essai](#43-installer-la-version-visée-de-firecracker-sur-lhôte-dessai) | 1 h 45 |
| [4.4 Faire passer jailer_e2e sur l’hôte KVM](#44-faire-passer-jailer_e2e-sur-lhôte-kvm) | 1 h 45 |
| [4.5 Caler RLIMIT_FSIZE sur la mémoire de la VM](#45-caler-rlimit_fsize-sur-la-mémoire-de-la-vm) | 1 h 30 |
| [4.6 Vérifier la configuration du noyau invité](#46-vérifier-la-configuration-du-noyau-invité) | 2 h |
| [4.7 Ajouter git, curl, iproute2 et ca-certificates à l’image](#47-ajouter-git-curl-iproute2-et-ca-certificates-à-limage) | 1 h 45 |
| [4.8 Refaire la mesure de l’étape 2 et comparer](#48-refaire-la-mesure-de-létape-2-et-comparer) | 1 h 45 |

## 4.1 Verrouiller la version de Firecracker

*1 h ; après 3.12*

Une page `docs/firecracker-upgrade.md` dit quelle version viser, laquelle prendre en repli, à quelles conditions en choisir une autre et à quel rythme monter. Un test échoue dès que `firecracker_version` bouge sans que les mentions marquées de la doc suivent.

La 1.16.1 n’est plus maintenue par Firecracker depuis le 03/12/2026 (ligne v1.16 du tableau de `docs/RELEASE_POLICY.md`). Sa version est écrite dans `firecracker_version` (Ansible) et dans `docs/ARCHITECTURE.md` (« v1.16 » ligne 27, « 1.16.1 » lignes 67 et 90), et rien ne relie ces endroits : le jour du changement, une phrase garde l’ancien numéro. Elle porte aussi le défaut vsock après pause puis reprise (#6100), corrigé en 1.16.2 et en 1.17.0 : les snapshots de l’étape 12 le subiraient.

**Avant de commencer, parie.** Combien de lignes de `docs/ARCHITECTURE.md` portent un numéro de version de Firecracker aujourd’hui, et lesquelles décrivent ce qui tourne plutôt qu’une mesure ? Écris ta réponse, puis compte avec `grep -n '1\.16' docs/ARCHITECTURE.md`.

### Le travail

1. Relis `recherche/31-firecracker-snapshots.md` §14.3 et la décision D7 de `recherche/83-architecture-cible.md` : la lecture des changelogs de la 1.16.2 à la 1.19.0 y est faite, ne la refais pas. Rouvre seulement la page de release de la version que tu vises le jour où tu travailles (la 1.19.0 date du 17/12/2026, et aucune 1.19.1 n’était sortie le 24/12/2026 : à revérifier avec `gh release list -R firecracker-microvm/firecracker`).
2. Écris `docs/firecracker-upgrade.md`, en anglais comme `docs/ARCHITECTURE.md`, avec une ligne `target: 1.19.0` (ou la 1.19.1 si elle est sortie), une ligne `fallback: 1.18.0` et trois lignes qui commencent par `rule:`.
   - Règle de choix : prendre la dernière 1.x.0 qui a au moins 7 jours ou dont une 1.x.1 est sortie, sans issue ouverte propre à cette version qui touche le démarrage, `GET /`, `PATCH /vm`, l’exec par vsock, le jailer ou le tap. Sinon, descendre au repli.
   - Règle de rythme : regarder les releases une fois par mois et ne monter qu’une mineure par trimestre.
   - Règle de rupture : traiter chaque montée, même d’un correctif, comme une rupture, parce qu’elle peut changer le format d’état et périme les snapshots déjà pris.
3. Dans `docs/ARCHITECTURE.md`, fais précéder d’un marqueur `<!-- fc-version -->` le numéro des mentions qui décrivent la version en service (ligne 27). Ne marque pas les mesures (ligne 67) : une mesure garde la version sur laquelle elle a été faite.
4. Écris le test `TestFirecrackerVersionMentionsAgree` dans `internal/packages/sandboxmgr/firecracker_version_test.go` : il lit `firecracker_version` dans `ansible/roles/fire2_worker/defaults/main.yml` et vérifie que chaque numéro marqué est un préfixe de la version épinglée. Il échoue aussi s’il ne trouve aucun marqueur dans `docs/ARCHITECTURE.md`. Vérifie qu’il devient rouge quand tu mets `1.17.0` dans le YAML (avec `1.16.2`, le marqueur « 1.16 » resterait un préfixe valide et le test passerait), puis remets `1.16.1`.
5. Ajoute `TestFirecrackerVersionMentionsDisagree` : même contrôle, appelé par une fonction pure, sur des fichiers écrits dans `t.TempDir()` avec une version qui ne concorde pas. Le test exige un message qui donne le fichier et la ligne.

### Où regarder

- [`ansible/roles/fire2_worker/defaults/main.yml:38`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38) : la version épinglée et, à la ligne suivante, la somme du tarball
- [`docs/ARCHITECTURE.md:27`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L27) : la mention de version qui décrit ce qui tourne
- [`docs/ARCHITECTURE.md:67`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L67) : une mesure : elle garde sa version
- [`internal/packages/shim/jail.go:53`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L53) : `jailerArgs`, les options du jailer que fire2 emploie
- [`docs/RELEASE_POLICY.md:96`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/RELEASE_POLICY.md#L96) : la ligne v1.16 : fin de support le 03/12/2026

Notions : Jailer.

### La preuve

```bash
echo "== les deux tests"
go test -count=1 -v -run '^TestFirecrackerVersionMentions(Agree|Disagree)$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== page de montée"
echo cible=$(sed -n 's/^target: //p' docs/firecracker-upgrade.md | head -1)
echo repli=$(sed -n 's/^fallback: //p' docs/firecracker-upgrade.md | head -1)
echo regles=$(grep -c '^rule:' docs/firecracker-upgrade.md)
echo "== mentions marquées"
echo marqueurs=$(grep -c 'fc-version' docs/ARCHITECTURE.md)
```

Les deux tests passent, la page nomme une version visée en 1.19 ou plus et un repli en 1.17 ou 1.18 et porte au moins trois règles, et `docs/ARCHITECTURE.md` porte au moins un marqueur.

- [ ] le test de cohérence passe sur les vrais fichiers
- [ ] le test de désaccord passe : une version qui ne concorde pas est signalée
- [ ] aucun test en échec ni sauté
- [ ] la page nomme la version visée (1.19 ou plus)
- [ ] la page nomme un repli (1.17 ou 1.18)
- [ ] au moins trois règles écrites
- [ ] au moins une mention marquée dans la doc

<details><summary>Trois indices</summary>

1. `docs/ARCHITECTURE.md` lignes 27, 67 et 90, `ansible/roles/fire2_worker/defaults/main.yml` ligne 38 du commit épinglé (cherche `firecracker_version`), et la décision D7 de `recherche/83-architecture-cible.md` pour le critère et la règle de montée.
2. Une fonction pure qui prend la version épinglée et le contenu des fichiers, et rend une liste de fautes : les deux tests l’appellent, l’un sur les vrais fichiers, l’autre sur ceux de `t.TempDir()`.
3. Une expression régulière avec un groupe capturant qui lit ce qui suit le marqueur, et `strings.HasPrefix(pinned, numéro)` pour accepter « 1.16 » devant « 1.16.1 ».

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi marquer seulement les mentions qui décrivent la version en service, et laisser les mesures de `docs/ARCHITECTURE.md` avec leur ancien numéro ?

- une mesure est un fait daté : elle reste vraie pour la version sur laquelle elle a été prise
- un numéro de version changé sans nouvelle mesure ferait dire à la doc quelque chose qu’on n’a pas observé
- le marqueur rend le test précis : il ne bloque pas sur du texte historique

</details>

## 4.2 Refuser au démarrage un binaire Firecracker inattendu

*1 h 15 ; après 3.12*

Le worker refuse de démarrer quand `firecracker` ou `jailer` n’a pas la version ou la somme sha256 attendue, avec un message qui dit laquelle des deux a échoué, ce que le binaire annonce et ce qui était attendu.

Ansible vérifie la somme du tarball (`checksum:` de `get_url`), puis copie les binaires sans autre contrôle. `Config.Validate` vérifie seulement que le jailer est un fichier exécutable : un hôte où quelqu’un a remplacé `/usr/local/bin/firecracker`, ou un worker oublié sur l’ancienne version après une montée, démarre quand même et prend des sandboxes.

### Le travail

1. Écris d’abord `TestCheckFirecrackerBinary` dans un nouveau fichier de `internal/packages/sandboxmgr/`. Le faux binaire est un script `#!/bin/sh` posé dans `t.TempDir()` qui répond à `--version` par `Firecracker v1.16.1` (le jailer répond `Jailer v1.16.1`). Cas : bonne version et bonne somme, mauvaise version, mauvaise somme, rien d’attendu.
2. Ajoute à `Config` trois champs lus par `ConfigFromEnv` dans `FIRE2_FIRECRACKER_VERSION`, `FIRE2_FIRECRACKER_SHA256` et `FIRE2_JAILER_SHA256`, puis écris `checkFirecrackerBinary`.
   - Contrôle : la fonction lance `<bin> --version` avec un délai de 5 s et calcule le sha256 du fichier.
   - Jailer : sa version attendue est celle de Firecracker, parce que les deux binaires sortent de la même release.
   - Variable non posée (recommandation) : le contrôle est sauté avec un avertissement, car le développement local et le test existant `TestValidateRequiresTheJailer` n’ont pas de vrai binaire. Ansible, lui, pose toujours les trois.
3. Appelle `checkFirecrackerBinary` depuis `Config.Validate`, juste après le contrôle que le jailer est un fichier exécutable (`jailer.go` ligne 123) et avant ceux de la base de chroot, de cgroup v2 et de la plage d’UID.
   - Pourquoi cet endroit : plus bas, le refus ne sortirait que sur une machine où cgroup v2 est monté et où `/etc/subuid` et `/etc/subgid` ne chevauchent pas la plage d’UID par défaut. Ailleurs, `Validate` sort plus tôt avec un autre message, et la preuve échouerait sur ta machine.
   - Message sur la version : `firecracker version: binary reports 1.16.1, FIRE2_FIRECRACKER_VERSION expects 1.99.0`.
   - Message sur la somme : `firecracker sha256 <somme>, FIRE2_FIRECRACKER_SHA256 expects <somme>`. Le jailer a les mêmes formes : un message par cause.
4. Lance le vrai worker deux fois, d’abord avec une version attendue fausse, puis avec une somme attendue fausse, en posant `FIRE2_CONTROL_AUTH=off` et `WORKER_GRPC_BIND_HOST=127.0.0.1`.
   - Pourquoi ces deux variables : depuis l’étape 3, le worker exige un jeton (ou `off`) et une adresse d’écoute privée. Sans elles, il sort plus tôt avec un autre message.
   - Résultat voulu : sortie avec le code 1 depuis `Validate`, avant le verrou du répertoire des sandboxes, donc sans toucher à ce qui tourne.
   - Les variables Ansible viennent à la tâche 4.3.

### Où regarder

- [`internal/packages/sandboxmgr/jailer.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114) : `Config.Validate`, là où le contrôle s’ajoute
- [`internal/packages/sandboxmgr/vm.go:105`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L105) : `ConfigFromEnv` : où lire les variables
- [`cmd/worker/main.go:76`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L76) : le worker sort avec le code 1 si `Validate` échoue, avant le verrou du répertoire

Notions : Somme sha256.

### La preuve

```bash
d=$(mktemp -d)
printf '#!/bin/sh\necho "Firecracker v1.16.1"\n' > $d/firecracker
printf '#!/bin/sh\necho "Jailer v1.16.1"\n' > $d/jailer
chmod +x $d/firecracker $d/jailer
echo "== test unitaire"
go test -count=1 -v -run '^TestCheckFirecrackerBinary$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== vrai worker, mauvaise version attendue"
out=$(FIRECRACKER_BIN=$d/firecracker FIRE2_JAILER_BIN=$d/jailer FIRECRACKER_SANDBOX_DIR=$d/sb FIRE2_CONTROL_AUTH=off WORKER_GRPC_BIND_HOST=127.0.0.1 FIRE2_FIRECRACKER_VERSION=1.99.0 timeout 180 go run ./cmd/worker 2>&1); code=$?
echo "$out" | grep -E 'startup refus' | cut -c1-700
echo worker_sortie=$code
echo "== vrai worker, mauvaise somme attendue"
out=$(FIRECRACKER_BIN=$d/firecracker FIRE2_JAILER_BIN=$d/jailer FIRECRACKER_SANDBOX_DIR=$d/sb FIRE2_CONTROL_AUTH=off WORKER_GRPC_BIND_HOST=127.0.0.1 FIRE2_FIRECRACKER_SHA256=$(printf '0%.0s' $(seq 64)) timeout 180 go run ./cmd/worker 2>&1); code=$?
echo "$out" | grep -E 'startup refus' | cut -c1-700
echo worker_sortie=$code
rm -rf $d
```

Le test unitaire passe. Le vrai worker sort avec le code 1 dans les deux cas, et la ligne de refus nomme la variable qui n’a pas été satisfaite avec sa valeur attendue.

- [ ] le test unitaire passe
- [ ] aucun échec ni test sauté
- [ ] refus sur la version : le message donne la valeur attendue
- [ ] refus sur la somme : le message donne la somme attendue
- [ ] le worker sort avec le code 1 dans les deux cas

<details><summary>Trois indices</summary>

1. Depuis l’étape 3, `main` contrôle le jeton et l’adresse d’écoute avant `Validate`. `Validate` est dans `internal/packages/sandboxmgr/jailer.go`, `ConfigFromEnv` dans `vm.go`, et `cmd/worker/main.go` sort avec le code 1 si `Validate` répond une erreur. Les contrôles de `Validate` se suivent : place le tien juste après celui du fichier du jailer.
2. `os/exec` avec `CommandContext` et un délai de 5 s pour `--version` ; `crypto/sha256` et `io.Copy` pour le fichier.
3. Quelle fonction pure prend (chemin, version attendue, somme attendue) et rend une erreur, pour que le test n’ait besoin d’aucune variable d’environnement ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que prouve ce contrôle au démarrage, et que laisse-t-il passer ?

- il prouve que le fichier visé par `FIRECRACKER_BIN` au démarrage a la bonne version et la bonne somme
- il ne voit pas un remplacement du fichier après le démarrage : le jailer copie `--exec-file` dans le jail à chaque VM
- il ne contrôle pas le noyau ni l’image, qui ont leur propre somme
- variable absente : le contrôle est sauté, d’où l’`assert` Ansible de la tâche 4.3

</details>

## 4.3 Installer la version visée de Firecracker sur l’hôte d’essai

*1 h 45 ; après 4.1, 4.2*

L’hôte KVM d’essai fait tourner `firecracker` et `jailer` en 1.19.x, épinglés par version et sommes, et une sandbox neuve y répond avec ce binaire ; le test de la tâche 4.1 est repassé au vert après avoir été rouge.

Aucun snapshot n’existe encore, donc changer de format d’état ne coûte rien aujourd’hui (`recherche/31-firecracker-snapshots.md` §14.3) : chaque snapshot gardé rendra la montée plus chère. La 1.19.0 écrit des états en version 13.0.0 (section 1.19.0 du `CHANGELOG.md` de Firecracker). La recherche estime la montée à 2 à 3 heures quand la machine de test est prête, 4 à 8 sinon (`recherche/63-projet-maintenu-portfolio.md` §6.1) ; elle n’a rien exécuté.

### Le travail

1. Vérifie le processeur de l’hôte d’essai avec `f2h 'grep -c -w xsave /proc/cpuinfo'`, puis note l’hôte, ce nombre et ta décision « machine des snapshots » dans `docs/mesures/hote.md`.
   - Nombre non nul : chemin direct, rien à ajouter. Firecracker 1.19 exige encore `KVM_CAP_XSAVE` et `KVM_CAP_XCRS` (`kvm.rs`, commit épinglé de la recherche).
   - Zéro, script : garde ton script de lancement de 1.8, passé par `-e firecracker_jailer_bin`. Il reste un fichier à part et finit par `exec` sur le vrai jailer du rôle. Ne le pose pas sous `{{ firecracker_install_dir }}/firecracker` ni `/jailer` : le rôle réécrit ces fichiers à chaque déploiement.
   - Zéro, somme : le contrôle de la tâche 4.2 lit ce script comme jailer. Ajoute à `~/fire2-essai.sh` `-e firecracker_jailer_sha256=$(sha256sum <ton script> | cut -d' ' -f1)`, sinon le worker refuse de démarrer au redémarrage qui suit le déploiement. Le script annonce bien `Jailer v…`, seule la somme diffère.
   - Zéro, binaire : `FIRECRACKER_BIN` reste le vrai binaire du rôle, et ses sommes sont celles du rôle.
   - Sans `xsave`, rien ne permet de restaurer un snapshot (étapes 5, 13 et suivantes).
2. Choisis la version selon `docs/firecracker-upgrade.md` (tâche 4.1) : la 1.19.0, ou le repli 1.18.0 si le critère de la page n’est pas rempli. Relève le numéro et le fichier `.sha256.txt` du tarball x86_64.
   - Date : la 1.19.0 date du 17/12/2026 d’après la page de release, et aucune 1.19.1 n’était sortie le 24/12/2026 (à revérifier).
   - Critère de la page : au moins 7 jours ou une 1.x.1, et aucune issue ouverte propre à cette version qui touche ce que fire2 utilise. Cherche avec `gh issue list -R firecracker-microvm/firecracker --state open --search "1.19"`, puis lis le code incriminé aux deux tags.
   - Repli : les motifs de cette tâche et des tâches 4.4 et 4.8 acceptent les deux versions.
3. Côté Ansible, ajoute `firecracker_binary_sha256` et `firecracker_jailer_sha256` à `defaults/main.yml`, une tâche `assert` qui échoue si l’une est vide, et trois lignes `FIRE2_FIRECRACKER_VERSION`, `FIRE2_FIRECRACKER_SHA256`, `FIRE2_JAILER_SHA256` dans `worker.env.j2`.
   - Extraction des sommes : `curl -sL <url du tarball> | tar -xzO <chemin du binaire> | sha256sum`. La somme `checksum:` de `firecracker.yml` est celle du tarball, pas celle d’un binaire.
   - Avant de changer les versions, note les valeurs de la 1.16.1 : version, somme du tarball et ses deux sommes de binaire, calculées par la même commande. La tâche 4.8 en a besoin.
4. Change `firecracker_version` et `firecracker_checksum_x86_64` dans `defaults/main.yml`, puis remplace les deux sommes de binaire par celles de la nouvelle version. Lance `TestFirecrackerVersionMentionsAgree` : il est rouge et montre la ligne 27 de `docs/ARCHITECTURE.md`. Corrige le numéro marqué, vérifie le vert. Ne touche pas aux lignes 67 et 90 : la 4.4 les refait avec ses mesures.
5. Remplace `1.16.1` par la nouvelle version dans la fausse réponse de `internal/packages/runtime/client_test.go` ligne 63 et dans les faux binaires de tes tests de la 4.2. `go test ./...` reste vert.
6. Redéploie par `~/fire2-essai.sh` (1.8). C’est « le déploiement d’essai » : les tâches 4.5 et 4.6 le rejouent.
   - `FIRE2_CONTROL_SEED` : le script la lit dans le `.env` (3.7), et l’`assert` de la tâche 3.8 en calcule `worker_token`.
   - `~/fire2-essai.sh` est hors suivi git : il lance `ansible/essai.yml`, rôle `fire2_worker` seul, sur l’inventaire d’essai, avec les `-e` de 1.8 dont `orchestrator_ts_ip=127.0.0.1`. `ORCHESTRATOR_TS_IP` n’est donc pas nécessaire, et l’`assert` de 1.4 passe.
   - Ne lance jamais `make ansible-deploy` ici : il suit `ansible/playbook.yml` et `group_vars/workers.yml`, dont `orchestrator_grpc_addr` vise la production.
   - VM lancées avant le déploiement : elles gardent l’ancien binaire (KillMode=process, `fire2-worker.service.j2`). Crée une sandbox neuve avant de mesurer, et lis `firecracker --snapshot-version` sur l’hôte.

### Où regarder

- [`ansible/roles/fire2_worker/defaults/main.yml:38`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L38) : `firecracker_version` et la somme du tarball
- [`ansible/roles/fire2_worker/tasks/firecracker.yml:7`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/firecracker.yml#L7) : téléchargement vérifié, extraction, installation
- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:29`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L29) : `KillMode=process` : un redémarrage laisse les VM tourner
- [`internal/packages/runtime/client_test.go:63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client_test.go#L63) : la fausse réponse `vmm_version` de Firecracker
- [`CHANGELOG.md:37`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/CHANGELOG.md#L37) : début de la section 1.19.0
- [`ansible/roles/fire2_worker/templates/worker.env.j2:20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/worker.env.j2#L20) : où ajouter les variables `FIRE2_*`

Notions : Jailer, Somme sha256, XSAVE.

### La preuve

```bash
echo "== processeur de l'hôte"
echo xsave=$(f2h 'grep -c -w xsave /proc/cpuinfo')
echo "== test de cohérence de la doc"
go test -count=1 -v -run '^TestFirecrackerVersionMentionsAgree$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL)'
echo "== binaires sur l'hôte"
f2h '/usr/local/bin/firecracker --version | head -1; /usr/local/bin/jailer --version | head -1; /usr/local/bin/firecracker --snapshot-version'
echo "== une sandbox neuve utilise ce binaire"
id=$(f2 new)
f2 run $id 'echo vivant'
att=$(sed -n 's/^firecracker_binary_sha256: *"\{0,1\}\([0-9a-f]\{64\}\).*/\1/p' ansible/roles/fire2_worker/defaults/main.yml)
f2h 'set -a; . /opt/fire2/worker.env; set +a; vmm=$(sha256sum /proc/$(head -1 /sys/fs/cgroup/fire2/'$id'/cgroup.procs)/exe | cut -d" " -f1); fich=$(sha256sum $FIRECRACKER_BIN | cut -d" " -f1); printf "sha_ok=%s\n" $([ "$vmm" = "$fich" ] && [ "$fich" = '$att' ] && echo oui || echo non)'
echo "== le worker refuse l'ancienne version"
f2h 'set -a; . /opt/fire2/worker.env; set +a; systemctl is-active --quiet fire2-worker || { echo "service arrêté, essai sauté"; exit 0; }; FIRE2_FIRECRACKER_VERSION=1.16.1 WORKER_GRPC_BIND_HOST=127.0.0.1 timeout 20 /opt/fire2/worker 2>&1 | grep -c "FIRE2_FIRECRACKER_VERSION expects 1.16.1" | sed s/^/refus_ancienne_version=/'
f2 clean
```

Le nombre de `xsave` est lu (zéro permis avec le script de lancement), le test de cohérence passe, les binaires annoncent 1.19.x (ou 1.18.x), le format d’état est v13 en 1.19 et v12 en 1.18, et la sandbox répond. Le processus Firecracker a la somme de `FIRECRACKER_BIN` attendue par `defaults/main.yml`, et un worker qui attend 1.16.1 refuse de démarrer.

Les variables `API_HOST` et `FIRE2_HOTE` sont posées et `f2.sh` est chargé (voir la remise à zéro du jeu). L’hôte d’essai tourne avec le worker de la tâche 4.3 (chemin direct, ou script de lancement sans `xsave`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le processeur de l’hôte est lu
- [ ] le test de cohérence de la doc repasse au vert
- [ ] Firecracker 1.19 (ou le repli 1.18) sur l’hôte
- [ ] jailer 1.19 (ou le repli 1.18) sur l’hôte
- [ ] la sandbox neuve répond
- [ ] le processus en cours, le fichier installé et l’attente du worker ont la même somme
- [ ] un worker qui attend 1.16.1 refuse de démarrer

<details><summary>Trois indices</summary>

1. `ansible/roles/fire2_worker/tasks/firecracker.yml` et `defaults/main.yml` lignes 38 et 39 du commit épinglé (cherche `firecracker_version`) ; la page de release de Firecracker donne la somme du tarball.
2. Un hôte a deux niveaux de binaire : le fichier installé et la copie qu’en fait le jailer dans le jail ; `/proc/<pid>/exe` montre ce que le processus exécute vraiment.
3. Quelle commande lit la version du processus en cours, sans dépendre du nom du fichier sur le disque ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `firecracker_checksum_x86_64` ne suffit-il pas à garantir le binaire que le worker lance, et qu’ajoutent `firecracker_binary_sha256` et le contrôle au démarrage ?

- le `checksum:` d’Ansible est celui du tarball, vérifié au téléchargement seulement
- les binaires sont ensuite copiés sans contrôle : un remplacement ultérieur passe
- la somme du binaire, relue par le worker à chaque démarrage, ferme cet écart pour le fichier de départ
- le jailer recopie le binaire dans chaque jail : le contrôle ne couvre pas une substitution entre le démarrage du worker et un spawn

</details>

## 4.4 Faire passer jailer_e2e sur l’hôte KVM

*1 h 45 ; après 4.3*

`make jailer-e2e` compile la suite, la lance en root sur l’hôte d’essai avec l’environnement du worker, et rend une sortie verte, gardée dans `docs/mesures/jailer-e2e-<date>-<commit>.txt` avec trois lignes d’en-tête (version de Firecracker, commit de fire2, date).

La suite `jailer_e2e` est le seul contrôle du jail sur de vraies VM : elle est derrière un build tag, hors de `go test ./...`, et n’a été lancée que sur la 1.16.1, sur un hôte sans XSAVE avec un script de lancement que le dépôt ne contient pas (`docs/ARCHITECTURE.md` ligne 90). Sans commande reproductible ni trace datée, personne ne sait si la 1.19 passe.

### Le travail

1. Écris la cible `jailer-e2e` du Makefile sur le modèle de la cible `firecracker-smoke` (les tâches 1.3 et 1.4 en ont déplacé les lignes) : elle compile `go test -c -tags jailer_e2e` et copie le binaire de test sur l’hôte.
   - Hôte : aucune adresse en dur. La cible lit `FIRE2_HOTE` et s’arrête avec un message qui commence par `jailer-e2e: ` s’il est vide.
   - Messages : la preuve ne montre que les lignes qui commencent ainsi, avec les erreurs de `make`. N’écris pas de parenthèse dans ces messages, car le `sed` de la preuve coupe la ligne à la première.
   - Nom d’hôte : la cible passe par `ssh $FIRE2_HOTE sudo …`. Pour `local`, elle lance les mêmes commandes avec `sudo bash -c` (comme `f2h`), avec la même copie du binaire et le même `trap`.
2. Dans la même cible, refuse de continuer s’il reste une VM (`pgrep -x firecracker`), arrête `fire2-worker`, lance la suite, puis relance le worker même si la suite échoue (`trap`).
   - Refus : le message commence aussi par `jailer-e2e: `, parce que `TestJailerB6ReapAll` détruit tout ce que le répertoire de base contient.
   - Environnement : celui de `/opt/fire2/worker.env`, avec un `FIRECRACKER_SANDBOX_DIR` propre à la cible.
   - Hôte avec `xsave` : `FIRE2_E2E_LEGACY_FIRECRACKER` vise le même binaire que `FIRECRACKER_BIN`.
   - Hôte sans `xsave` : `FIRE2_E2E_LEGACY_FIRECRACKER` vise un script de contournement qui lance le vrai Firecracker par `exec`, comme le script du jailer (`docs/ARCHITECTURE.md:90` exige deux scripts). Le test lance ce Firecracker directement, sans jailer, et il refuse de démarrer sans `KVM_CAP_XCRS`.
3. Limite l’exécution aux treize tests qui tournent seuls : `Confinement`, `CreateExecDeleteLoop`, `B2` à `B8`, `Latency`, `MeasureLimits`, `A15ConsoleFlood`, `BrokenConsolePipe`. `HelperWorker` et `Hold` se sautent d’eux-mêmes sans leurs variables : ils ne comptent pas.
4. Lance le binaire de test avec `-test.v`, puis corrige ce que la 1.19 change, jusqu’au vert.
   - `-test.v` : sans lui, la trace n’a pas les lignes `--- PASS` que 4.8 compte.
   - VM qui ne démarre pas : lis `firecracker.log`. Sans `xsave`, vois le pas 1 de la 4.3 et le pas 2 de cette tâche.
   - Trace : la cible l’écrit elle-même par `{ echo "firecracker: $(<--version de l'hôte>)"; echo "fire2: $(git rev-parse --short HEAD)"; echo "date: $(date -u +%F)"; <suite>; } 2>&1 | tee docs/mesures/jailer-e2e-$(date -u +%F)-$(git rev-parse --short HEAD).txt`.
   - Code de sortie : la cible rend celui de la suite, pas celui de `tee` (`set -o pipefail`). `make` lance `sh` (dash), qui n’a pas `pipefail` : mets `SHELL := bash` en tête du Makefile, ou écris la recette dans un `bash -c`.
5. Compare le tableau « Measured limits » de `docs/ARCHITECTURE.md` (de la ligne 65) avec ce que `TestJailerMeasureLimits` journalise, puis mets à jour pour la 1.19 les chiffres, la ligne de méthode (67) et la phrase de la ligne 90.
   - Ligne 90, hôte avec XSAVE : plus de script de lancement.
   - Ligne 90, hôte sans XSAVE : garde le script de lancement, nécessaire pour démarrer. Rien ne permet d’y restaurer un snapshot.
   - Facultatif, non essayé ici : un gabarit CPU dont `kvm_capabilities` vaut `["!56"]` (il retire `KVM_CAP_XCRS` des capacités exigées) pourrait remplacer ce script. Il se donne par la clé `cpu-config` du fichier de configuration de Firecracker, que fire2 écrit dans `internal/packages/runtime/client.go`. Note le résultat dans `docs/ARCHITECTURE.md`.

### Où regarder

- [`Makefile:147`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L147) : la cible `firecracker-smoke`, modèle de ssh + scp + nettoyage
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:34`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L34) : `e2eConfig` : root obligatoire, configuration lue dans l’environnement
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:562`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L562) : `TestJailerB6ReapAll` : détruit toutes les VM du répertoire de base
- [`docs/ARCHITECTURE.md:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : les variables de la suite et le contournement XSAVE
- [`src/vmm/src/arch/x86_64/kvm.rs:30`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/arch/x86_64/kvm.rs#L30) : capacités KVM exigées par Firecracker, dont XCRS et XSAVE
- [`docs/cpu_templates/cpu-templates.md:167`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/cpu_templates/cpu-templates.md#L167) : un exemple de `kvm_capabilities` avec `"!56"`, donné à l’API

Notions : XSAVE.

### La preuve

```bash
make jailer-e2e 2>&1 | grep -E '^(--- |ok|FAIL|PASS|jailer-e2e:|make:|make\[)' | sed 's/ (.*//'
f=$(ls -t docs/mesures/jailer-e2e-*.txt | head -1)
echo "== trace : $f"
head -3 "$f"
echo trace_du_jour=$([ "$(basename "$f" | cut -d- -f3-5)" = "$(date -u +%F)" ] && echo oui || echo non)
```

Treize tests `TestJailer…` passent, rien ne tombe ni n’est sauté, la trace porte la date du jour et la version de Firecracker (1.19, ou 1.18 en repli) en en-tête. La commande de la trace est celle de la cible, pas écrite à la main.

Les variables `API_HOST` et `FIRE2_HOTE` sont posées et `f2.sh` est chargé (voir la remise à zéro du jeu). L’hôte d’essai tourne avec le worker de la tâche 4.3. L’hôte n’héberge aucune sandbox pendant la suite.

- [ ] treize tests TestJailer passent
- [ ] aucun échec ni test sauté
- [ ] le binaire de test finit par PASS
- [ ] la trace est datée d’aujourd’hui
- [ ] l’en-tête de la trace nomme Firecracker 1.19 (ou le repli 1.18)
- [ ] l’en-tête donne le commit de fire2

<details><summary>Trois indices</summary>

1. `Makefile`, cible `firecracker-smoke` (ligne 147 au commit épinglé, déplacée depuis par 1.3 et 1.4) et `docs/ARCHITECTURE.md` ligne 90 pour les variables d’environnement (sans script de lancement sur un hôte avec XSAVE).
2. Un binaire de test se lance avec `-test.v`, `-test.run` et `-test.timeout` ; `trap` dans le script distant remet le worker en route même si la suite échoue.
3. Quelle expression régulière de `-test.run` nomme exactement les treize tests et exclut `HelperWorker` et `Hold` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la cible refuse-t-elle de tourner quand une VM existe déjà sur l’hôte, et pourquoi arrête-t-elle le worker pendant la suite ?

- `TestJailerB6ReapAll` appelle `ReapAll`, qui tue les VM par cgroup et retire jails et cgroups sans répertoire de sandbox : les VM du worker n’en ont pas dans le répertoire de la suite
- deux gestionnaires sur le même pool dm-thin et les mêmes jails se gênent
- relancer le worker même en cas d’échec laisse l’hôte dans l’état où il était

</details>

## 4.5 Caler RLIMIT_FSIZE sur la mémoire de la VM

*1 h 30 ; après 4.4*

Le jailer de chaque VM reçoit une limite de taille de fichier égale à sa mémoire invitée plus une marge, au lieu de 64 Mio pour toutes. Un test unitaire le dit, et `/proc/<pid>/limits` du Firecracker en cours le confirme sur l’hôte.

Un snapshot mémoire est un fichier de la taille de la RAM invitée, que Firecracker écrit dans son jail. Avec `fsize` à 64 Mio et 256 Mio de RAM, le noyau lui envoie SIGXFSZ dès qu’il agrandit ce fichier, et il sort avec le code 151 : la VM est perdue, avec un fichier d’état orphelin (`recherche/31-firecracker-snapshots.md` §13.1, lu dans le code, non exécuté). Aujourd’hui rien n’écrit un tel fichier ; la tâche est le premier mur de l’étape 12, et elle se teste sans snapshot.

**Avant de commencer, parie.** Avec la marge par défaut, combien d’octets lis-tu dans `Max file size` pour une VM de 256 Mio ? Pour une de 128 Mio ? Écris les deux nombres avant de lancer la preuve.

### Le travail

1. Écris d’abord `TestJailerFSizeFollowsGuestMemory` dans `internal/packages/sandboxmgr/vm_test.go`, à côté de `TestJailerLimits` (ligne 149) : `jail(…)` pour 128 puis 256 Mio doit rendre un `FSize` au moins égal à la mémoire et différent d’un cas à l’autre. Il est rouge : aujourd’hui `FSize` vaut 64 Mio dans les deux.
2. Change `jail()` (`jailer.go` ligne 91) pour que `FSize` vaille la mémoire de la VM plus une marge, et que `FIRE2_JAILER_FSIZE_MIB` devienne cette marge (recommandation : 64 par défaut).
   - Pourquoi 64 suffit : le fichier d’état est écrit avant la mémoire et reste petit (non mesuré ici), et le journal de la console est plafonné à 8 Mio par le shim, pas par cette limite.
   - Variable séparée : choisis-en une seulement si tu veux garder l’ancien sens de `FIRE2_JAILER_FSIZE_MIB` pour un autre usage.
3. Mets à jour `TestJailerLimits` (`vm_test.go` ligne 149) : son `FSizeBytes` devient la marge, et `j.FSize` doit valoir `(512+64)<<20` pour la VM de 512 Mio (elle attend aujourd’hui `64<<20`). Lance `go test ./internal/packages/sandboxmgr` en entier : il reste vert.
4. Mets à jour les textes qui disent « 64 Mio, à relever avant les snapshots » : le commentaire de `FSizeBytes` (`jailer.go` ligne 41), `defaults/main.yml` lignes 93 à 97 (lignes du commit épinglé, déplacées par 3.8 et 4.3 : cherche `64 Mio` et `FIRE2_JAILER_FSIZE_MIB`), `docs/ARCHITECTURE.md` lignes 41 et 47, `cmd/worker/CLAUDE.md` ligne 39 et `internal/packages/sandboxmgr/CLAUDE.md` lignes 54 et 68.
5. Relance `make jailer-e2e` : `TestJailerA15ConsoleFlood` doit rester vert, puisque c’est le plafond de la console dans le shim qui retient une inondation.
6. Rejoue le déploiement d’essai de la tâche 4.3 (pas `make ansible-deploy`), crée une sandbox de 128 Mio et une de 256 Mio, et lis la ligne `Max file size` de `/proc/<pid>/limits` de chaque Firecracker.

### Où regarder

- [`internal/packages/sandboxmgr/jailer.go:91`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L91) : `jail()` : la mémoire de la VM est déjà un paramètre
- [`internal/packages/sandboxmgr/vm_test.go:149`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm_test.go#L149) : `TestJailerLimits`, le modèle du nouveau test
- [`internal/packages/shim/jail.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L69) : où `fsize` devient `--resource-limit`
- [`docs/ARCHITECTURE.md:47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L47) : le texte qui annonce le problème pour les snapshots
- [`internal/packages/shim/server.go:236`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L236) : `consoleCap` : 8 Mio de console, indépendant de cette limite

Notions : SIGXFSZ, Jailer.

### La preuve

```bash
echo "== test unitaire"
go test -count=1 -v -run '^(TestJailerFSizeFollowsGuestMemory|TestJailerLimits)$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(--- |ok|FAIL)'
a=$(f2 new '{"runtime":"node","ttl":600,"mem_size_mib":128}')
b=$(f2 new '{"runtime":"node","ttl":600,"mem_size_mib":256}')
f2 run $a 'true' >/dev/null; f2 run $b 'true' >/dev/null
echo "== limite de taille de fichier des Firecracker en cours"
out=$(f2h "for pair in 128:$a 256:$b; do m=\${pair%%:*}; i=\${pair##*:}; p=\$(head -1 /sys/fs/cgroup/fire2/\$i/cgroup.procs); echo fsize_mem\$m=\$(awk '/^Max file size/ {print \$4}' /proc/\$p/limits); done")
echo "$out"
echo fsize_differents=$([ "$(echo "$out" | sed -n 1p | cut -d= -f2)" != "$(echo "$out" | sed -n 2p | cut -d= -f2)" ] && echo oui || echo non)
f2 clean
```

Le test passe. Pour 128 Mio de mémoire, la limite lue vaut au moins 134217728 octets, pour 256 Mio au moins 268435456, et les deux valeurs diffèrent.

Les variables `API_HOST` et `FIRE2_HOTE` sont posées et `f2.sh` est chargé (voir la remise à zéro du jeu). L’hôte d’essai tourne avec le worker de la tâche 4.3.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] le test unitaire passe
- [ ] l’ancien test de limites reste vert
- [ ] limite de la VM de 128 Mio : au moins la mémoire, bornée
- [ ] limite de la VM de 256 Mio : au moins la mémoire, bornée
- [ ] la limite suit la VM : les deux valeurs diffèrent
- [ ] aucun échec, aucune limite absente

<details><summary>Trois indices</summary>

1. `jailer.go` lignes 41, 56 et 91 ; `recherche/31-firecracker-snapshots.md` §13.1 donne les quatre options et leur coût.
2. `/proc/<pid>/limits` donne la limite du processus en cours ; le PID de Firecracker est la seule entrée de `cgroup.procs` du cgroup de la VM.
3. Quelle valeur de `memMiB` la fonction `jail` reçoit-elle déjà, et que faut-il en faire avant le décalage de 20 bits ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi relever `RLIMIT_FSIZE` à la taille de la mémoire invitée plutôt que la supprimer ou la relever seulement pendant un snapshot, et pourquoi la console reste-t-elle bornée ?

- supprimer la limite enlève une défense : un fichier ordinaire que Firecracker pourrait écrire ne serait plus borné
- relever depuis l’hôte pendant l’opération demande le PID, `CAP_SYS_RESOURCE`, et de remettre la limite sur tous les chemins d’erreur
- Firecracker n’écrit plus la console dans un fichier : elle passe par un tube que le shim copie dans `firecracker.log` jusqu’à 8 Mio puis jette, donc `fsize` n’a plus à la borner
- la limite dure du jailer est égale à la limite souple : Firecracker ne peut pas la relever lui-même

</details>

## 4.6 Vérifier la configuration du noyau invité

*2 h ; après 4.3*

Un script `kernel/check-config.sh` lit un fichier `.config` et refuse s’il manque une option de `kernel/required-options`. Une page `docs/kernel.md` donne la recette du noyau. La `.config` du noyau de l’hôte d’essai passe le contrôle.

Le dépôt ne dit ni quel noyau ni quelles options : `firecracker_kernel_url` est vide par défaut et la liste n’existe que déduite du code (`pci=off`, vsock sur le port 1024, disque virtio-blk ; `recherche/12-fire2-exploitation.md` §2.1.1). Le réseau de l’étape 6 demande en plus `VIRTIO_NET` : sans lui, le noyau démarre, mais une VM munie d’une carte n’a pas d’`eth0` (déduction, non vérifiée ici). Le transport virtio (MMIO ou PCI) se choisit avant le premier snapshot : un snapshot pris en MMIO se restaure en MMIO (recherche, non essayé ici).

### Le travail

1. Écris `kernel/required-options` sur le modèle de `rootfs/masked-units` : `CONFIG_X justification` par ligne, justification obligatoire. Les options, avec le préfixe : `CONFIG_VIRTIO_MMIO`, `CONFIG_VIRTIO_BLK`, `CONFIG_EXT4_FS`, `CONFIG_VSOCKETS`, `CONFIG_VIRTIO_VSOCKETS`, `CONFIG_SERIAL_8250_CONSOLE`, `CONFIG_PRINTK`, `CONFIG_DEVTMPFS`, `CONFIG_PROC_FS`, `CONFIG_SYSFS`, `CONFIG_TMPFS`, `CONFIG_BINFMT_ELF` (table de `recherche/12-fire2-exploitation.md` §2.1.1, chaque ligne rattachée à un fichier de fire2), puis `CONFIG_VIRTIO_NET` et `CONFIG_IP_PNP`.
2. Écris le script `kernel/check-config.sh CONFIG [LISTE]` et rends-le exécutable : une option est présente seulement si la ligne est `CONFIG_X=y`.
   - Exécutable : `chmod +x`, puis `git update-index --chmod=+x` avant le commit.
   - Options absentes : `=m` (module) et `# CONFIG_X is not set` comptent comme absentes, parce que l’image n’a pas de `/lib/modules` (`rootfs/masked-units`, ligne `modprobe@.service`).
   - Sortie : pour chaque option manquante, `missing CONFIG_<NOM>` suivi de sa justification. Code de sortie 1 s’il en manque une, 0 sinon.
3. Teste-le sur trois fichiers : la config 6.18 de la CI de Firecracker (verte), la même sans `VIRTIO_NET` (rouge), la même avec `IP_PNP=m` (rouge).
4. Écris `docs/kernel.md` : où prendre le noyau, quelle version, la somme sha256 du fichier utilisé et l’obligation de garder la `.config` à côté du `vmlinux`.
   - Source : la CI de Firecracker publie `vmlinux-<version>` avec son `.config` dans le même préfixe. Le schéma d’adresse est dans `docs/getting-started.md` ligne 134 du dépôt Firecracker.
   - Version recommandée : 6.18, dont le support officiel a été ajouté en 1.17.0 d’après le `CHANGELOG.md` de Firecracker ligne 448. Pose-le après le Firecracker de 4.3, jamais avant.
   - Raison : Firecracker valide le 6.18, et son support minimal du 6.1 invité est arrêté le 02/09/2026 selon `recherche/31-firecracker-snapshots.md` §14.3.
   - Somme : une ligne qui commence par `Somme sha256 : ` suivi des 64 caractères hexadécimaux, sans puce, sans gras et sans accents graves autour de la somme.
   - `.config` : garde-la à côté du `vmlinux`, car le noyau est sous GPL-2.0.
5. Dans `docs/ARCHITECTURE.md`, écris la décision de transport sur une ligne qui commence par `Virtio transport: mmio` ou `Virtio transport: pci`, suivie de la raison.
   - Recommandation `mmio`, avec `pci=off` dans les arguments du noyau (`vm.go` ligne 54) : c’est ce que fire2 fait aujourd’hui, et Firecracker ne crée de périphériques PCI qu’avec `--enable-pci`.
   - Choix `pci` : seulement pour brancher des périphériques à chaud. Le noyau doit alors avoir `CONFIG_PCI`, et la ligne de commande perd `pci=off`.
   - Ce choix précède le premier snapshot de mémoire gardé (la pause de l’étape 13 ; l’essai à la main de l’étape 5 n’est pas gardé).
6. Installe ce noyau sur l’hôte d’essai : pose le 6.18 en `dist/vmlinux`, rejoue le déploiement d’essai de la tâche 4.3 (`~/fire2-essai.sh`), puis copie sa `.config` en `/opt/fire2/firecracker/images/vmlinux.config`.
   - Ancien noyau : avant de poser le 6.18 en `dist/vmlinux`, copie le `vmlinux` de `/opt/fire2/firecracker/images/` en `dist/vmlinux.avant` (la tâche 4.8 en a besoin). Il y reste tant que tu n’as pas lancé le script.
   - Sandboxes existantes : elles gardent l’ancien noyau, crée-en une neuve.
   - Contrôle : passe le script sur `vmlinux.config`.

### Où regarder

- [`rootfs/masked-units:15`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/masked-units#L15) : la ligne qui dit que l’image n’a pas de modules de noyau
- [`internal/packages/sandboxmgr/vm.go:54`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54) : les arguments du noyau : `pci=off`, console série, `reboot=k`
- [`cmd/agent/init.go:62`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L62) : ce que l’agent monte quand il est PID 1 (`/proc`, `/sys`, `/dev`)
- [`ansible/roles/fire2_worker/tasks/firecracker_images.yml:24`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/firecracker_images.yml#L24) : où le noyau est téléchargé et vérifié
- [`resources/guest_configs/microvm-kernel-ci-x86_64-6.18.config:2009`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs/microvm-kernel-ci-x86_64-6.18.config#L2009) : `CONFIG_VIRTIO_NET=y` dans la config de la CI de Firecracker
- [`ansible/roles/fire2_worker/defaults/main.yml:47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L47) : `firecracker_kernel_url`, vide par défaut
- [`docs/getting-started.md:249`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/getting-started.md#L249) : `--enable-pci` : tous les périphériques virtio en PCI

Notions : Fichier .config du noyau, VIRTIO_NET, IP_PNP, Transport virtio : MMIO ou PCI.

### La preuve

```bash
d=$(mktemp -d)
base=https://raw.githubusercontent.com/firecracker-microvm/firecracker/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs
curl -fsSL $base/microvm-kernel-ci-x86_64-6.18.config -o $d/ok.config
echo "== config 6.18 de la CI de Firecracker"
if kernel/check-config.sh $d/ok.config; then echo reel_6_18=ok; else echo reel_6_18=echec; fi
echo "== sans VIRTIO_NET"
sed 's/^CONFIG_VIRTIO_NET=y$/# CONFIG_VIRTIO_NET is not set/' $d/ok.config > $d/net.config
out=$(kernel/check-config.sh $d/net.config 2>&1); code=$?; echo "$out" | head -3
if [ $code -ne 0 ] && echo "$out" | grep -q CONFIG_VIRTIO_NET; then echo sans_virtio_net=refuse; else echo sans_virtio_net=accepte; fi
echo "== IP_PNP en module"
sed 's/^CONFIG_IP_PNP=y$/CONFIG_IP_PNP=m/' $d/ok.config > $d/pnp.config
if kernel/check-config.sh $d/pnp.config >/dev/null 2>&1; then echo module_ip_pnp=accepte; else echo module_ip_pnp=refuse; fi
echo "== noyau de l'hôte d'essai"
attendu=$(sed -n 's/^[Ss]omme sha256 : *\([0-9a-f]\{64\}\).*/\1/p' docs/kernel.md | head -1)
echo kernel_sha_ok=$([ -n "$attendu" ] && [ "$(f2h 'sha256sum /opt/fire2/firecracker/images/vmlinux | cut -d" " -f1')" = "$attendu" ] && echo oui || echo non)
f2h 'cat /opt/fire2/firecracker/images/vmlinux.config' > $d/hote.config
if kernel/check-config.sh $d/hote.config; then echo hote=ok; else echo hote=echec; fi
echo "== transport virtio décidé"
echo transport=$(sed -n -E 's/^Virtio transport: (mmio|pci).*/\1/p' docs/ARCHITECTURE.md | head -1)
id=$(f2 new)
f2 run $id 'uname -r'
f2 run $id 'test -d /sys/bus/virtio/drivers/virtio_net && echo pilote_virtio_net=oui || echo pilote_virtio_net=non'
f2 clean
rm -rf $d
```

La config de référence passe, les deux variantes cassées sont refusées avec le nom de l’option, la `.config` de l’hôte passe, la doc dit si fire2 reste en MMIO ou passe en PCI, et le noyau qui tourne dans la sandbox porte bien le pilote de la carte réseau.

Les variables `API_HOST` et `FIRE2_HOTE` sont posées et `f2.sh` est chargé (voir la remise à zéro du jeu). L’hôte d’essai tourne avec le worker de la tâche 4.3. Le noyau 6.18 est installé, avec sa `.config` dans `/opt/fire2/firecracker/images/vmlinux.config`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] la config 6.18 de la CI passe
- [ ] sans VIRTIO_NET, refus qui nomme l’option
- [ ] IP_PNP en module est refusé
- [ ] la `.config` du noyau de l’hôte passe
- [ ] le transport virtio est décidé dans la doc
- [ ] le noyau qui tourne a le pilote virtio_net
- [ ] le noyau installé est celui de `docs/kernel.md`
- [ ] la sandbox neuve tourne sous un noyau 6.18

<details><summary>Trois indices</summary>

1. `rootfs/masked-units` donne le format « nom, puis justification » à reprendre, et `recherche/12-fire2-exploitation.md` §2.1.1 la table des options avec leurs sources.
2. Une ligne `# CONFIG_X is not set` est un commentaire pour `grep -x`, pas une absence de ligne : cherche la ligne exacte `CONFIG_X=y`.
3. Que doit rendre le script quand la liste contient une option que la config ne mentionne nulle part ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `CONFIG_VIRTIO_NET=m` est-il refusé, alors qu’un module suffit sur un Ubuntu ordinaire ?

- l’image n’a pas de `/lib/modules` et `systemd-modules-load` est masqué : rien ne chargera le module
- avec l’agent comme PID 1, personne n’appelle `modprobe` au boot
- le noyau doit contenir en dur tout ce que le boot et les périphériques de Firecracker demandent
- la liste est un contrat avec l’image : changer l’image change la liste

</details>

## 4.7 Ajouter git, curl, iproute2 et ca-certificates à l’image

*1 h 45 ; après 4.3*

Un script `rootfs/add-packages.sh` ajoute à l’ext4 de base les paquets de `rootfs/packages` ; l’image qui en sort, passée par `make rootfs`, donne dans une sandbox un `git --version`, un `ip -V` et un `curl` qui répondent, sans clé SSH d’hôte ni secret du constructeur.

La liste de paquets de l’image de la CI de Firecracker (`setup-ubuntu-ci.sh`) a `curl` et `iproute2` mais pas `git` (le seul rouge de la preuve), et `ca-certificates` n’y arrive que probablement, par une dépendance (`recherche/60-besoins-agents-dev.md` §2.1, non vérifié sur l’image). `rootfs/install-agent.sh` remplace des fichiers avec `debugfs` : il n’installe aucun paquet. Le rejeu sur le papier du scénario « cloner, installer, tester » échoue dès `git clone` (`recherche/60-besoins-agents-dev.md`). L’image complète vient à l’étape 9 ; celle-ci n’ajoute que ce que le réseau de l’étape 6 et un premier clone demandent.

### Le travail

1. Prends comme BASE le `rootfs.ext4` de ton hôte d’essai, copié par exemple en `~/base.ext4`.
   - Pourquoi cette image : elle contient déjà l’agent, et `install-agent.sh` se rejoue sans dommage (il fait un `rm` avant chaque `write` et chaque `symlink`, et ne crée un dossier que s’il manque).
   - Repli : si tu n’as plus cette image, prends l’ext4 Ubuntu 24.04 non modifié que `make rootfs` attend (`Makefile:123`, par exemple le rootfs de la CI de Firecracker).
   - Où lancer le script : en root, avec `apt` et un réseau sortant, sur l’hôte d’essai ou sur une machine x86_64 de même architecture.
2. Constate d’abord le rouge : `f2 run <id> 'git --version'` rend `exit=127` avec l’image actuelle de l’hôte d’essai.
3. Écris `rootfs/packages`, un paquet par ligne avec sa justification (même format que `rootfs/masked-units`) : `git`, `curl`, `iproute2`, `ca-certificates`.
4. Écris `rootfs/add-packages.sh BASE OUT`, à lancer en root et rendu exécutable (`chmod +x`, `git update-index --chmod=+x`) : il copie BASE, installe les paquets dans un chroot de la copie, puis vérifie l’image.
   - Préparer la copie : le script agrandit le fichier avec `truncate`, puis `e2fsck -fy` et `resize2fs`, car la taille du fichier fixe celle du disque de chaque sandbox. Choisis la marge d’espace en mesurant `df` avant et après (non mesuré ici).
   - Monter : le script monte la copie en loop, sauvegarde son `/etc/resolv.conf` puis y copie celui de l’hôte, monte `/proc` et lie `/dev` dans le chroot (non essayé ici : `apt` et les scripts des paquets peuvent en avoir besoin).
   - Installer : le script fait `chroot`, `apt-get update`, puis `apt-get install -y --no-install-recommends` des paquets de la liste.
   - Nettoyer : le script vide les listes et le cache apt, rétablit le `resolv.conf` d’origine, démonte `/dev`, `/proc` puis l’image, et finit par `e2fsck -fn`.
5. Ajoute la cible `make rootfs-tools ROOTFS_BASE=<base>` qui rend `dist/base-tools.ext4` (`dist/` n’est pas suivi par git : garde ce fichier, 6.8 s’en sert ; s’il disparaît, refais-le par la même cible). Le reste de la chaîne ne change pas : `make rootfs ROOTFS_BASE=dist/base-tools.ext4` ajoute l’agent et retire les clés SSH d’hôte.
6. Garde l’image en place, reconstruis `dist/rootfs.ext4` par les deux cibles du pas 5, puis rejoue le déploiement d’essai de la tâche 4.3 (`~/fire2-essai.sh`), qui la pose et l’importe dans le pool.
   - Image en place : copie d’abord le `rootfs.ext4` de l’hôte (`/opt/fire2/firecracker/images/`) en `dist/rootfs.ext4.avant`, par `cp --sparse=always` : la tâche 4.8 en a besoin.
   - Contrôle : `f2h /usr/local/sbin/fire2-thinpool-import-base` répond `unchanged` après le script.
   - Les sandboxes déjà créées gardent l’ancien disque : crée-en une neuve.

### Où regarder

- [`rootfs/install-agent.sh:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L1) : l’en-tête dit ce que le script fait et que root n’est pas nécessaire
- [`rootfs/masked-units:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/masked-units#L1) : le format « nom, puis justification » à reprendre pour `rootfs/packages`
- [`Makefile:126`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L126) : la cible `rootfs` à laquelle `rootfs-tools` se raccorde
- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:32`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L32) : la taille du disque d’une sandbox est celle du fichier de l’image
- [`ansible/roles/fire2_worker/files/fire2-thinpool-import-base:12`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/files/fire2-thinpool-import-base#L12) : l’import est sauté quand la somme est inchangée

Notions : Montage loop.

### La preuve

```bash
id=$(f2 new)
echo "== git"
f2 run $id 'git --version'
echo "== iproute2 et curl"
f2 run $id 'ip -V; curl --version | head -1'
echo "== image propre"
f2 run $id 'n=$(ls /etc/ssh/ssh_host_* /root/.ssh/authorized_keys 2>/dev/null | wc -l); [ -s /etc/ssl/certs/ca-certificates.crt ] && [ "$n" = 0 ] && echo image_propre=oui || echo image_propre=non'
echo "== un outil qui échoue n'est pas un outil absent"
f2 run $id 'git rev-parse --git-dir 2>&1'
f2 clean
```

git, ip et curl répondent avec leur version, l’image a ses certificats et aucune clé d’hôte, et `git` hors d’un dépôt échoue avec le code 128 de git (une commande absente donnerait 127).

Les variables `API_HOST` et `FIRE2_HOTE` sont posées et `f2.sh` est chargé (voir la remise à zéro du jeu). L’hôte d’essai tourne avec le worker de la tâche 4.3. L’image de la tâche est importée sur l’hôte (`imported`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] git répond
- [ ] iproute2 répond
- [ ] curl répond
- [ ] certificats présents et aucune clé d’hôte
- [ ] git hors d’un dépôt échoue avec le code 128

<details><summary>Trois indices</summary>

1. `rootfs/install-agent.sh` (en-tête) et `ansible/roles/fire2_worker/files/fire2-thinpool-import-base` ligne 32.
2. Un montage loop, `chroot` et `apt-get` avec `DEBIAN_FRONTEND=noninteractive` ; `resolv.conf` doit exister dans le chroot pour que `apt` résolve.
3. Quelle commande vérifie, sans démarrer de VM, que le fichier d’image contient git ? (`debugfs -R "stat /usr/bin/git"`)

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi ajouter les paquets avant `install-agent.sh` et non après, et pourquoi la taille du fichier de l’image compte-t-elle ?

- `install-agent.sh` retire clés d’hôte et `authorized_keys` : un paquet installé après pourrait en recréer
- `fire2-thinpool-import-base` prend la taille du fichier comme taille du disque de chaque sandbox
- un fichier trop petit donne un disque plein dès l’installation de git ; trop grand coûte du pool
- `install-agent.sh` ne monte rien et n’a pas besoin de root, `add-packages.sh` oui : le séparer garde la partie sans root

</details>

## 4.8 Refaire la mesure de l’étape 2 et comparer

*1 h 45 ; démo de l’étape ; après 4.4, 4.5, 4.6, 4.7*

Le banc de l’étape 2 tourne sur la pile à jour (Firecracker 1.19 ou son repli, nouveau noyau, image avec git) et une page `docs/mesures/versions.md` met côte à côte, pour la même machine, la mesure d’avant et celle d’après.

Le seul chiffre de démarrage connu vient de descriptions de PR (3 à 15 essais, machine chargée) : aucun fichier du dépôt ne dit si 1.19, un noyau 6.18 et une image plus grosse ralentissent la création (étape 2). Une régression passerait pour du bruit. Le banc n’a de sens que sur la même machine (`recherche/33-performance-mesures.md`).

**La démo.** Sur l’hôte d’essai, `firecracker --version` annonce 1.19.x (ou 1.18.x en repli) ; la trace datée de la suite `jailer_e2e` est verte ; une sandbox neuve répond à `git --version` ; et le tableau de `docs/mesures/versions.md` montre le démarrage à froid mesuré en 1.16.1 et en 1.19 (ou 1.18).

**Avant de commencer, parie.** Avec Firecracker 1.19, un noyau plus récent et une image plus grosse, le p50 de `create_ms` change de combien : moins de 10 %, entre 10 et 30 %, plus de 30 % ? Écris ton pari avant de lancer.

### Le travail

1. Ouvre le fichier `docs/mesures/AAAA-MM-JJ-<commit>.json` de l’étape 2 et lis ses clés `machine`, `commit` et `create_ms`.
   - Si `machine` est l’hôte d’essai en 1.16.1, c’est ta ligne d’avant : copie le fichier sous `docs/mesures/avant-1.16.1.json` avant de relancer le banc, car le nom du jour pourrait l’écraser.
   - Si `machine` est autre : refais la ligne d’avant, avec Firecracker 1.16.1, l’ancien noyau et l’ancienne image. `NOYAU=dist/vmlinux.avant ROOTFS=dist/rootfs.ext4.avant ~/fire2-essai.sh -e …` y suffit (1.8).
   - Les `-e` de ce second cas : `firecracker_version`, `firecracker_checksum_x86_64`, `firecracker_binary_sha256` et `firecracker_jailer_sha256` de la 1.16.1, notés en 4.3. Sur un hôte sans `xsave`, ne passe pas `firecracker_jailer_sha256` : garde celui de ton script, déjà dans `~/fire2-essai.sh`. Mesure avec `-machine`, puis relance `~/fire2-essai.sh` sans rien : la pile revient à jour.
2. Écris ton pari sur la variation du p50 de `create_ms` avant de lancer.
3. Lance `go run ./cmd/fire2-bench -n 15 -machine "<hôte, version de Firecracker, noyau, image>"` contre l’orchestrateur d’essai, comme à l’étape 2. Le fichier JSON du jour s’écrit tout seul.
4. Écris `docs/mesures/versions.md` : un tableau `| version de Firecracker | noyau | image (somme courte) | create p50 | create p95 | exec p50 | exec p95 | n | date | commit |`, une ligne par run, chaque ligne commençant par `| 1.16.1 |` ou `| 1.19.0 |` (ou `| 1.18.0 |` en repli).
5. Si le p50 de `create_ms` a bougé de plus de 20 %, note sous le tableau la cause que tu soupçonnes (noyau, image, binaire), sans la corriger ici.
6. Lance la démo ci-dessous.

### Où regarder

- [`internal/packages/sandboxmgr/jailer_e2e_test.go:734`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L734) : `TestJailerLatency` : une autre mesure du même démarrage, sans orchestrateur
- [`docs/ARCHITECTURE.md:65`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L65) : le tableau des limites mesurées, à rapprocher de la mesure du jour
- [`internal/packages/worker/monitoring.go:43`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L43) : `SandboxMemMiB` et le surcoût d’une VM, à relire si les chiffres bougent

Notions : p50 et p95.

### La preuve

```bash
echo "== version sur l'hôte"
f2h '/usr/local/bin/firecracker --version | head -1'
echo "== suite jailer_e2e, trace la plus récente"
f=$(ls -t docs/mesures/jailer-e2e-*.txt | head -1)
echo "trace=$f"
p=$(grep -c '^--- PASS: TestJailer' "$f"); x=$(grep -cE '^(--- FAIL|FAIL)' "$f")
echo e2e_vert=$([ "$p" -ge 13 ] && [ "$x" -eq 0 ] && grep -qE '^firecracker: Firecracker v1\.(18|19)\.' "$f" && echo oui || echo non)
echo "== git dans une sandbox neuve"
id=$(f2 new)
f2 run $id 'git --version'
echo "== démarrage à froid, 15 essais"
go run ./cmd/fire2-bench -n 15 -machine "hote-essai $(f2h '/usr/local/bin/firecracker --version | head -1')" 2>&1 | grep -E '^(create_ms|exec_ms)'
f2 clean
echo "== comparaison"
echo ligne_1_16=$(grep -cE '^\| 1\.16\.1 ' docs/mesures/versions.md)
echo ligne_cible=$(grep -cE '^\| 1\.(18|19)\.[0-9]+ ' docs/mesures/versions.md)
grep -E '^\| 1\.(16\.1|(18|19)\.[0-9]+) ' docs/mesures/versions.md | cut -c1-110
```

La version est 1.19 (ou 1.18 en repli), la suite de jail est verte et sa trace porte une date, git répond, le banc imprime ses lignes pour 15 essais, et le tableau garde les deux versions côte à côte.

Les variables `API_HOST` et `FIRE2_HOTE` sont posées et `f2.sh` est chargé (voir la remise à zéro du jeu). L’hôte d’essai tourne avec le worker de la tâche 4.3. Le banc `cmd/fire2-bench` de l’étape 2 lit `API_HOST` et le jeton comme `f2` et refuse la production.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Firecracker 1.19 (ou le repli 1.18) sur l’hôte
- [ ] la trace jailer_e2e est verte (13 réussis, aucun échec) et vient de la version visée
- [ ] git répond dans une sandbox neuve
- [ ] le banc a mesuré 15 créations
- [ ] le tableau a une ligne en 1.16.1
- [ ] le tableau a une ligne en 1.19 (ou 1.18)

<details><summary>Trois indices</summary>

1. `docs/mesures/` contient le JSON de l’étape 2 et la trace de la tâche 4.4 ; `docs/ARCHITECTURE.md` ligne 65 pour le tableau voisin.
2. Les lignes `create_ms` et `exec_ms` portent p50, p95 et n : recopie-les telles quelles, ne les arrondis pas.
3. Quelle mesure de plus, avec un seul changement défait, dirait lequel des trois pèse ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le tableau garde-t-il le noyau et l’image à côté de la version de Firecracker, et que conclus-tu si le p50 a baissé ?

- trois choses ont changé en même temps (binaire, noyau, image) : une baisse ne dit pas laquelle y est pour quelque chose
- seule une mesure par changement isole la cause : sinon la page doit dire « non isolé »
- la comparaison ne vaut que sur la même machine et avec les mêmes paramètres du banc

</details>

## Les mots de cette étape

- **Fichier .config du noyau** : Liste des options avec lesquelles un noyau Linux a été compilé : `=y` veut dire en dur, `=m` en module, `is not set` absent. Un noyau lancé sans `/lib/modules` ne peut utiliser que le `=y`.
- **IP_PNP** : Option du noyau qui configure une interface réseau au boot, d’après l’argument `ip=` de sa ligne de commande, avant que le premier programme ne démarre.
- **Jailer** : Programme de Firecracker qui enferme chaque VM avant de lancer Firecracker : il rejoint un netns si on lui en donne un (`--netns <chemin>`), construit un chroot, change d’uid, crée de nouveaux espaces de noms et un cgroup. Il doit donc démarrer en root. Un worker de fire2 refuse de démarrer sans lui. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md))
- **Montage loop** : Présente un fichier comme un disque, pour monter l’ext4 d’une image avec `mount -o loop` sans périphérique réel. Demande root.
- **p50 et p95** : Le p50 est la médiane : la moitié des essais est plus rapide. Le p95 est la valeur sous laquelle 95 % des essais se trouvent ; il montre les mauvais cas.
- **SIGXFSZ** : Signal que le noyau envoie à un processus qui veut écrire un fichier plus grand que sa limite `RLIMIT_FSIZE`. Firecracker l’intercepte et sort avec le code 151.
- **Somme sha256** : Empreinte de 64 caractères hexadécimaux calculée sur le contenu d’un fichier. Un octet changé donne une tout autre empreinte : comparer à une somme publiée prouve que le fichier est bien celui qu’on attend. Celle d’une archive n’est pas celle des fichiers qu’elle contient.
- **Transport virtio : MMIO ou PCI** : Façon dont les périphériques virtio (disque, vsock, carte réseau) se présentent à l’invité : en MMIO, comme des plages d’adresses que le noyau reçoit en argument ; en PCI, sur un bus comme sur un PC. Firecracker prend MMIO sauf lancé avec `--enable-pci`.
- **VIRTIO_NET** : Pilote de la carte réseau virtuelle de Firecracker. Sans lui dans le noyau, une VM munie d’une carte n’a pas d’interface `eth0`.
- **XSAVE** : Extension des processeurs x86 qui sauvegarde l’état des registres étendus (vectoriels). Firecracker exige que KVM l’expose (`KVM_CAP_XSAVE` et `KVM_CAP_XCRS`) et refuse de démarrer sinon, sauf contournement de test (`docs/ARCHITECTURE.md:90`). Un snapshot ne se restaure pas non plus sur une machine qui ne l’a pas (lecture du code, non essayé ici). On la voit par `grep -c -w xsave /proc/cpuinfo`.
