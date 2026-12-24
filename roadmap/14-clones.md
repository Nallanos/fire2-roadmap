<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 14. Des clones qui ne se ressemblent pas

[Feuille de route](../ROADMAP.md#étape-14-des-clones-qui-ne-se-ressemblent-pas) · [avant : 13. Pause et reprise](13-pause.md) · [après : 15. La flotte sait où sont les sandboxes en pause](15-flotte.md)

Après l’étape 13, fire2 reprend une sandbox en pause une seule fois, sous le même uid, avec le même volume et le même netns, et lui remet l’heure (13.12). Un clone est une seconde sandbox née du même snapshot, et rien n’y est encore juste : l’agent de la VM ne fait rien pour que les clones tirent des nombres au hasard différents, `cmd/agent/init_linux.go` lit le nom une seule fois, et un uid est attribué à la création. L’étape 15 porte le clone à l’orchestrateur : un défaut d’unicité se paierait alors sur chaque machine.

**À la fin** : fire2 sait lancer plusieurs sandboxes depuis le même snapshot, chacune avec son uid, son volume, son nom, la bonne heure et son propre aléa dans le noyau, et dire en chiffres ce que le clone gagne sur un démarrage à froid.

**Si tu t’arrêtes ici** : Après 14.7, deux clones se distinguent par l’heure, l’aléa et le nom ; il reste les secrets (14.9) et les mesures (14.11). Les connexions ouvertes (14.8), l’aléa d’un processus déjà lancé (14.6) et vingt clones à la fois (14.10) sont en option.

| Tâche | Durée |
|---|---|
| [14.1 Écrire la sonde d’identité et la lire à froid](#141-écrire-la-sonde-didentité-et-la-lire-à-froid) | 1 h |
| [14.2 Garder un snapshot hors d’atteinte des VM](#142-garder-un-snapshot-hors-datteinte-des-vm) | 2 h |
| [14.3 Restaurer un clone sous son propre uid](#143-restaurer-un-clone-sous-son-propre-uid) | 1 h 45 |
| [14.4 Faire sortir deux clones de même IP](#144-faire-sortir-deux-clones-de-même-ip) | 2 h |
| [14.5 Vérifier que le noyau réamorce son aléa](#145-vérifier-que-le-noyau-réamorce-son-aléa) | 1 h |
| [14.6 Mesurer l’aléa d’un processus déjà lancé](#146-mesurer-laléa-dun-processus-déjà-lancé) | 1 h |
| [14.7 Donner à chaque clone son nom et son machine-id](#147-donner-à-chaque-clone-son-nom-et-son-machine-id) | 1 h 45 |
| [14.8 Savoir ce que devient une connexion ouverte](#148-savoir-ce-que-devient-une-connexion-ouverte) | 1 h 30 |
| [14.9 Refuser un snapshot qui contient un secret](#149-refuser-un-snapshot-qui-contient-un-secret) | 1 h 15 |
| [14.10 Lancer vingt clones et ne rien laisser](#1410-lancer-vingt-clones-et-ne-rien-laisser) | 1 h 15 |
| [14.11 Mesurer le clone contre le démarrage à froid](#1411-mesurer-le-clone-contre-le-démarrage-à-froid) | 1 h 30 |
| [14.12 Montrer deux clones côte à côte](#1412-montrer-deux-clones-côte-à-côte) | 1 h 15 |

## 14.1 Écrire la sonde d’identité et la lire à froid

*1 h ; après 6.11, 13.13*

Un script `tools/clones/sonde.sh` imprime six valeurs qui disent si deux VM se ressemblent : `boot_id`, `machine_id`, `hostname`, `heure`, `alea`, `ip`. Tu l’as lancé sur deux sandboxes démarrées à froid, et la sortie est dans `docs/clones.md`.

Un clone repart de la mémoire d’une VM déjà démarrée : tout ce qu’elle a tiré ou lu au démarrage, il l’a déjà. Sans témoin, tu ne sauras pas quelles valeurs un clone doit changer. Au commit épinglé, `cmd/agent/init_linux.go` lit `/etc/hostname` une seule fois, au démarrage, et aucun code du dépôt ne règle l’horloge ou l’aléa (recherche de `settimeofday`, `clock_settime`, `hwclock` et `ntp` : rien).

**Avant de commencer, parie.** Après deux démarrages à froid, quelles lignes de la sonde seront égales : `hostname`, `machine_id`, `ip`, `alea` ? Et l’`heure` d’une sandbox neuve est-elle celle de l’hôte ?

### Le travail

1. Crée `tools/clones/sonde.sh` en `sh` (pas de bash) : une ligne `nom=valeur` par mesure, dans l’ordre des points.
   - `boot_id` : le contenu de `/proc/sys/kernel/random/boot_id`.
   - `machine_id` : le contenu de `/etc/machine-id`, ou `absent` si le fichier manque ou est vide.
   - `hostname` : le nom de la machine.
   - `heure` : `date +%s`.
   - `alea` : 8 octets de `/dev/urandom` en hexadécimal, avec `od`. `od` vient de coreutils, que l’image de base (une Ubuntu, d’après `rootfs/install-agent.sh`) contient ; non vérifié ici, cette image n’est pas dans le dépôt.
   - `ip` : première adresse IPv4 de `eth0`, ou `aucune`. La commande `ip` est dans l’image depuis 4.7 ; sinon lis `/proc/net/fib_trie`.
2. Avant de lancer quoi que ce soit, écris ta prédiction dans `docs/clones.md`, section `Témoin à froid` : parmi les six lignes, lesquelles seront égales entre deux sandboxes créées l’une après l’autre.
3. Crée deux sandboxes, lance la sonde dans chacune avec `f2 run`, et copie les deux sorties sous ta prédiction. Souligne les écarts avec ce que tu avais écrit.
4. Compare `heure` à l’heure de l’hôte et note l’écart d’une sandbox neuve dans le même fichier. Cette valeur te sert de point de comparaison pour l’heure d’un clone en 14.3.
5. Lance la preuve, puis commite le script et `docs/clones.md`.

### Où regarder

- [`cmd/agent/init_linux.go:72`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L72) : le nom de la machine est lu une fois, au démarrage de l’init
- [`cmd/agent/init.go:31`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L31) : `defaultHostname` vaut `sandbox` pour toutes les VM
- [`rootfs/install-agent.sh:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L1) : ce que l’image de base contient

Notions : boot_id, Générateur d’aléa du noyau (CRNG).

### La preuve

```bash
a=$(f2 new); b=$(f2 new)
sonde=$(cat tools/clones/sonde.sh)
v() { printf '%s\n' "$1" | sed -n "s/^$2=//p" | head -1; }
echo "== premier démarrage"
pa=$(f2 run "$a" "$sonde"); echo "$pa"
echo "== second démarrage"
pb=$(f2 run "$b" "$sonde"); echo "$pb"
echo "== comparaison"
[ -n "$(v "$pa" boot_id)" ] && [ "$(v "$pa" boot_id)" != "$(v "$pb" boot_id)" ] && echo boot_id_distincts=oui
[ -n "$(v "$pa" alea)" ] && [ "$(v "$pa" alea)" != "$(v "$pb" alea)" ] && echo alea_distincts=oui
echo ecart_hote_s=$(( $(v "$pa" heure) - $(f2h 'date +%s') ))
f2 clean
```

Deux blocs de six lignes, un `boot_id` et un `alea` différents d’un bloc à l’autre, puis `boot_id_distincts=oui`, `alea_distincts=oui` et l’écart d’heure avec l’hôte, en secondes. Un écart proche de zéro veut dire que le noyau a pris l’heure de l’hôte au démarrage ; un grand écart serait une horloge fausse même à froid. Garde le chiffre pour 14.3.

Ce terminal a besoin de `API_HOST` et `FIRE2_HOTE` réglés et de `source ../fire2-roadmap/outils/f2.sh` (voir la remise à zéro du jeu).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les deux démarrages ont des boot_id différents
- [ ] Les deux tirages de /dev/urandom diffèrent
- [ ] Chaque sonde imprime ses six lignes
- [ ] L’écart d’heure avec l’hôte est mesuré
- [ ] Aucune commande n’a échoué

<details><summary>Trois indices</summary>

1. Où regarder : `cmd/agent/init_linux.go` (ce que l’init règle au démarrage) et `rootfs/install-agent.sh` (ce que l’image contient). Pour `ip`, `/proc/net/fib_trie` existe même sans la commande `ip`.
2. La notion : `/proc/sys/kernel/random/boot_id` est tiré une fois par démarrage du noyau.
3. Une question qui débloque : quelle commande de l’image te donne 8 octets d’aléa sans rien installer ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Dans la sortie, quelles valeurs sont égales d’une sandbox à l’autre sans que ce soit un défaut, et pourquoi un clone ne peut-il pas compter sur un démarrage neuf pour `boot_id` et `alea` ?

- `hostname` et souvent `ip` sont égaux par construction : même image, même schéma réseau.
- `boot_id` et `alea` différent parce que chaque démarrage à froid refait le noyau depuis zéro.
- Un clone repart de la mémoire du snapshot : le noyau n’a pas redémarré, donc rien ne le force à tirer autre chose.

</details>

## 14.2 Garder un snapshot hors d’atteinte des VM

*2 h ; à coder seul ; après 14.1*

Les fichiers d’un snapshot de l’étape 13 (mémoire, état, volume figé, marque de pause) survivent à la suppression de la sandbox d’origine. Pour chacun, le propriétaire et le mode sont décidés dans `docs/clones.md`, avec la raison, et un test les relit.

13.5 donne les fichiers de pause à l’uid de la VM, et la suppression de la sandbox les efface (13.8). `UIDPool.Acquire` rend le plus petit uid libre (`internal/packages/runtime/jail.go:192`) : un uid libéré va à la VM suivante. Un snapshot gardé pour des clones qui resterait au nom de l’origine serait donc à la portée d’une VM sans rapport (déduction, non essayée ici).

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Après la suppression de la sandbox d’origine, quels fichiers du snapshot existent encore, et qui peut les ouvrir en écriture ?

### Le travail

1. Relis `Resume` écrit en 13.9 et l’assistant de 13.5 qui place les fichiers de pause. Note où ils vivent, qui les possède, et ce qui les supprime.
2. Écris `TestCloneDroits` d’abord, dans `internal/packages/sandboxmgr/clone_e2e_test.go` (nouveau fichier, première ligne `//go:build jailer_e2e`) : il met une VM en pause, en fait un snapshot gardé par une opération que tu écris (nom libre), supprime la sandbox d’origine, puis relit le snapshot. Il est rouge tant que la suppression emporte les fichiers (`removeJail` fait un `RemoveAll`).
3. Avant d’écrire le chargement d’un clone, réponds par écrit dans `docs/clones.md`, section `Fichier mémoire partagé`, aux huit questions de `recherche/31-firecracker-snapshots.md`.
   - Lecture : ne lis que la section `13.3 Question pour l'auteur`, de ce titre jusqu’au titre `## 14`. Le reste du fichier contient des réponses que tu dois trouver toi-même.
   - Sujets : droits sur un fichier lu par plusieurs uid, lien dur, copie ou reflink, système de fichiers de la base des jails, pages en cache partagées, qui supprime l’origine, backend Uffd.
   - Système de fichiers : la base des jails est `firecracker_jailer_chroot_base` dans Ansible ; lis son type avec `findmnt -T <ce dossier> -o FSTYPE,OPTIONS`.
   - Trace : cette page est la trace de la tâche, et le choix est le tien.
   - Dossier : écris aussi, section `Dossier des snapshots gardés`, le chemin exact où ils vivent. Recommandation : `<FIRECRACKER_SANDBOX_DIR>/snapshots/<id du snapshot>/`, car `ListSandboxDirs` (`runtime/reconcile.go:44`) ne retient que les dossiers dont le nom est un UUID : ni `Recover` ni `reconcileDisk` ne prennent `snapshots` pour une sandbox à supprimer.
   - Autre dossier : choisis-en un seulement si tu peux dire pourquoi, et écris-le alors en entier. La preuve de 15.17 compte les fichiers de `FIRECRACKER_SANDBOX_DIR` et de `FIRE2_JAILER_CHROOT_BASE` : s’il est ailleurs, ajoute ton dossier à sa variable `DIR`.
4. Pour chaque fichier du snapshot, écris dans `docs/clones.md`, section `Droits d'un snapshot`, qui le possède aujourd’hui, et qui devrait le posséder si l’origine est supprimée puis son uid réutilisé par une autre VM.
   - Fichiers : état, mémoire, volume figé de 12.4, et marque de pause de 13.3. Sans la marque, le clone n’a plus les faits de 14.3 à comparer à ceux de l’hôte.
   - Volume : l’opération qui garde le snapshot garde aussi le volume figé de 12.4 (`Manager.Checkpoint`, 12.5). Écris dans la section `Volume du snapshot` à quel moment il doit être figé par rapport à la mémoire.
   - Disque qui a bougé : écris aussi ce que lirait un clone si le disque avait changé depuis la garde du snapshot.
   - Test : il relit que le volume figé et la marque existent encore après la suppression de l’origine.
5. Fais lire au test les propriétaires et les modes avec `stat`, puis fais-lui tenter une écriture dans la mémoire du snapshot depuis un processus lancé sous l’uid de l’origine. Il imprime par `t.Logf` les lignes de la preuve, chacune calculée, `uid_origine=N` en premier ; `snapshot_survit_a_origine=oui` n’est imprimée que si les fichiers existent encore, sous le dossier écrit dans `docs/clones.md`, après la suppression de l’origine.
6. Ajoute au test le cas du lien dur de 13.5 : pause, `Resume`, nouvelle pause, puis clone du premier snapshot gardé.
   - Noms : chaque capture s’écrit sous un nom neuf, jamais sur un fichier lié par un lien dur, car Firecracker tronque un fichier de capture qui existe déjà.
   - Relecture : relis le fichier mémoire du premier snapshot, avec sa taille et sa somme de contrôle comparées à celles prises à sa garde.
   - Sortie : imprime `premier_snapshot_intact=oui` une seule fois, après le clone.

### Où regarder

- [`internal/packages/runtime/jail.go:192`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L192) : `UIDPool.Acquire` : le plus petit uid libre, gardé jusqu’à la suppression
- [`internal/packages/runtime/jail.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L64) : `removeJail` : `RemoveAll` du jail, qui emporte tout fichier rangé dedans
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:179`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L179) : `TestJailerConfinement` : comment le banc lit propriétaires et espaces de noms de deux VM

Notions : UID de la VM.

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneDroits
```

L’uid de l’origine, `snapshot_survit_a_origine=oui`, `proprietaires_alignes=oui`, `ecriture_uid_reutilise=refusee`, `premier_snapshot_intact=oui` et `--- PASS: TestCloneDroits`.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf`, une ligne par appel, depuis `clone_e2e_test.go` même (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] Les fichiers du snapshot existent encore après la suppression de l’origine
- [ ] Les propriétaires et les modes lus par le test sont ceux que tu as décidés dans `docs/clones.md`
- [ ] Un processus sous l’uid de l’origine ne peut pas réécrire la mémoire du snapshot
- [ ] Après pause, reprise, nouvelle pause et clone, le premier snapshot est resté identique
- [ ] Aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/runtime/jail.go` (qui crée quoi dans le jail, sous quel uid) et `TestJailerConfinement` pour lire les propriétaires.
2. La notion : un processus ouvre un fichier selon son uid, le mode et le propriétaire ; le jailer lâche les droits de root avant de lancer Firecracker.
3. Une question : si tu supprimes l’origine puis relances `stat`, à quel uid appartient chaque fichier, et que devient cet uid ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le snapshot d’une VM supprimée est-il dangereux s’il garde le propriétaire de l’origine ?

- `UIDPool` réutilise le plus petit uid libre : un numéro libéré revient à une autre VM.
- Une VM propriétaire d’un fichier peut le lire et le réécrire : le snapshot d’un autre ne doit pas dépendre de son uid.
- Qui doit pouvoir écrire le fichier mémoire, et qui doit pouvoir le lire ?

</details>

## 14.3 Restaurer un clone sous son propre uid

*1 h 45 ; à coder seul ; après 14.2*

À la fin, un snapshot gardé donne une sandbox neuve : son jail, son uid (le numéro d’utilisateur Linux de la VM), son netns et son tap sont les siens, et son volume est rouvert depuis le volume figé du snapshot (12.4). Le clone répond à un `exec` et son heure diffère de celle de l’hôte de moins de 3 secondes, même si le snapshot a plus de 15 secondes.

`UIDPool.Acquire` donne à chaque sandbox le plus petit uid libre, et un clone est une sandbox : son uid n’est pas celui de l’origine. La reprise de 13.9 garde l’uid, le volume et le réseau d’avant, et 13.12 remet l’heure après elle ; un clone change les trois premiers et doit passer par la même remise à l’heure. Le nœud `rootfs`, le tap et la racine du jail appartiennent à l’uid de la VM tant que tu ne les traites pas.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Dans quel ordre les refus vont-ils apparaître, et lequel te surprendra : le nœud `rootfs`, le tap, ou le fichier mémoire du snapshot ? Et quelle heure lit un clone restauré 20 secondes après son snapshot, si rien ne la remet ?

### Le travail

1. Relis `Resume` de 13.9 et l’appel de 13.12 qui remet l’heure. Liste dans `docs/clones.md` ce que `Resume` suppose gardé de l’origine (uid, volume, réseau) et ce qu’il appelle pour l’heure.
2. Écris `TestCloneUid` d’abord, dans `clone_e2e_test.go` (créé en 14.2) : il garde un snapshot par l’opération de 14.2, attend 20 secondes (un snapshot trop frais ne prouve rien sur l’heure), demande un clone sous un nouvel identifiant de sandbox, affiche l’uid de l’origine et celui du clone, lance un `exec` dans le clone et compare son `date +%s` à l’heure de l’hôte. Il est rouge.
3. Lance-le tel quel et relève chaque refus dans l’ordre où il apparaît, avec l’objet en cause, son propriétaire et son mode. Colle la liste dans `docs/clones.md`, section `Refus d'un clone`, avec pour chacun la raison du refus.
4. Corrige un refus à la fois et relance. Le réseau du clone vient du chemin d’une création normale (étape 6) ; lis le propriétaire du tap dans le netns, avec `ip netns exec fire2-<slot> cat /sys/class/net/tap0/owner` (un `/sys` lu depuis l’hôte montre le netns de l’hôte).
5. Fais passer le clone par ce que `Resume` fait déjà, sans le copier.
   - Client : celui de 13.7, avec ses délais. Un Firecracker qui ne répond pas se tue et se recrée, il ne se réessaie pas.
   - Comparaison : celle de 13.9 entre les faits de la marque de 13.3 (dont la version de Firecracker) et ceux de l’hôte. Un écart refuse le clone avant tout démarrage.
   - Heure : l’appel de remise à l’heure de 13.12.
   - Métriques : pas de fichier de métriques dans le jail du clone. Le défaut 6416 de Firecracker, encore ouvert, bloque le processus quand ce fichier atteint `RLIMIT_FSIZE`.
6. Fais répondre un `exec` au clone, note dans `docs/clones.md`, dans l’ordre, ce qui lui manquait, et fais imprimer au test les lignes de la preuve : `uid_origine=` et `uid_clone=`, `uids_differents=oui`, `proprietaires_alignes=oui` (lus avec `stat` et dans le netns), `exec_clone=ok`, et l’écart d’heure en une seule ligne, dans cet ordre : `horloge_clone_ecart_s=N age_snapshot_s=M` (N en secondes, signé : heure du clone moins heure de l’hôte ; M : âge du snapshot).

### Où regarder

- [`internal/packages/runtime/jail.go:192`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L192) : `UIDPool.Acquire` : le plus petit uid libre, gardé jusqu’à la suppression
- [`internal/packages/runtime/jail.go:95`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L95) : `buildJail` : le jail est reconstruit de zéro, rootfs en nœud de périphérique
- [`internal/packages/runtime/client.go:321`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L321) : le client de l’hôte refait un handshake vers l’agent à chaque connexion
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:179`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L179) : `TestJailerConfinement` : comment le banc lit propriétaires et espaces de noms de deux VM
- [`firecracker docs/snapshotting/network-for-clones.md:32`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L32) : le tap du clone, dans son netns
- [`proto/agent/v1/agent.proto:8`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/agent/v1/agent.proto#L8) : le contrat de l’agent, où 13.12 ajoute l’appel qui fixe l’heure

Notions : UID de la VM, Interface tap, Horloge murale.

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneUid
```

Les uid de l’origine et du clone, puis `uids_differents=oui`, `proprietaires_alignes=oui`, `exec_clone=ok`, l’écart d’heure du clone avec l’hôte (3 secondes au plus) pour un snapshot d’au moins 15 secondes, et `--- PASS: TestCloneUid`.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf`, une ligne par appel, depuis `clone_e2e_test.go` même (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] L’origine et le clone ont des uid différents
- [ ] Nœud rootfs, racine du jail et tap appartiennent à l’uid du clone
- [ ] Le clone répond à une commande
- [ ] Un clone issu d’un snapshot de plus de 15 secondes a l’heure de l’hôte à 3 secondes près (avant ou après)

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/runtime/jail.go` (qui crée quoi dans le jail, sous quel uid) et `TestJailerConfinement` pour lire les propriétaires.
2. La notion : un processus ouvre un fichier selon son uid, le mode et le propriétaire ; le jailer lâche les droits de root avant de lancer Firecracker.
3. Une question : si tu relances le test, quel est le premier fichier que le processus du clone n’arrive pas à ouvrir, et à quel uid appartient-il ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un clone ne peut-il pas garder l’uid de l’origine, même si l’origine est en pause ?

- Le confinement entre VM repose sur un uid par VM : deux VM sous le même uid pourraient lire les fichiers l’une de l’autre (déduction).
- `UIDPool` garde un uid par sandbox jusqu’à sa suppression ; l’origine peut reprendre pendant que le clone vit.
- Le tap appartient à l’uid de la VM : seul ce processus peut l’ouvrir.

</details>

## 14.4 Faire sortir deux clones de même IP

*2 h ; à coder seul ; après 14.3*

Deux clones du même snapshot tournent en même temps, avec la même adresse IP, la même MAC (l’adresse de la carte réseau virtuelle) et le même nom de tap, chacun dans son netns et sur son propre volume. Une connexion sortante de chacun arrive à l’hôte avec une adresse source différente, et un fichier écrit dans un clone n’apparaît pas dans l’autre.

Un snapshot garde le nom du tap, la MAC et, dans la mémoire du noyau, l’adresse IP. Le schéma de l’étape 6 (même IP, même MAC, même nom de tap partout, un netns par VM) vise ce cas, et 7.4 pose dans chaque netns `internet` une traduction d’adresse vers `vpeer`. Si le chemin du clone (14.3) saute ces règles, l’hôte ne voit aucune source, ou la même pour les deux. Le shim crée le netns (`internal/packages/shim/server.go:198`). 12.4 rouvre un checkpoint, jamais en deux copies à la fois.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Les deux clones ont la même IP. Quelle adresse source l’hôte verra-t-il pour chacun : la même, ou une autre ? Et où se fait le changement : dans le netns du clone, ou sur l’hôte ?

### Le travail

1. Écris `TestCloneDeux` d’abord : deux clones du même snapshot, l’un derrière l’autre sans attendre. Il lit dans chacun l’adresse de `eth0`, sa MAC et le nom de l’interface, écrit un fichier marqueur au nom du clone (avec un `sync`) et cherche celui de l’autre, qui doit être absent. Il ouvre aussi depuis chacun une connexion TCP vers `FIRE2_E2E_SORTIE` (`1.1.1.1:80` par défaut) : une seule, que le serveur réponde ou non.
2. Provoque d’abord un cas qui doit échouer : donne volontairement le même netns à deux clones (par exemple en réutilisant l’identifiant du premier). Note le premier message d’erreur et le composant qui le produit.
3. Donne ensuite à chaque clone son netns par le chemin de l’étape 6, et vérifie que `readlink /proc/<pid>/ns/net` diffère pour deux processus de ces VM.
4. Sur l’hôte, lis `/proc/net/nf_conntrack` (ou `conntrack -L` si le procfs manque) et compte les adresses sources d’origine distinctes des deux connexions vers `FIRE2_E2E_SORTIE`. Si le chemin du clone de 14.3 ne passe pas par la même mise en place réseau qu’une création `internet` (6.7, 7.4), tu lis 0 ou 1 : garde ce résultat rouge d’abord.
5. Fais passer chaque clone par la même mise en place réseau qu’une création normale, avec le mode `network` de la sandbox d’origine lu dans la marque de pause (13.3), jamais `internet` par défaut : ici l’origine est en `internet`. Relance : `sources_vues_hote` doit valoir 2. Écris dans `docs/clones.md` ce que le chemin du clone n’appelait pas.
6. Ajoute le contre-cas : depuis chaque clone, une connexion vers `169.254.169.254` est refusée (règles de l’étape 6). Chacune des lignes `meme_ip_deux_netns=oui` et `marqueurs_isoles=oui` est imprimée une seule fois, après avoir vérifié les deux clones.
7. Ajoute la contre-épreuve du mode : garde un snapshot d’une sandbox en mode `off`, clone-le, et lance depuis le clone un `curl` vers `FIRE2_E2E_SORTIE` avec un délai court. Il doit échouer : un clone d’une sandbox `off` reste fermé. Imprime `clone_off_ferme=oui` une seule fois, après ce `curl`.

### Où regarder

- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le netns du jailer : `CLONE_NEWNET`, gardé comme garde-fou à l’étape 6
- [`firecracker docs/snapshotting/network-for-clones.md:32`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L32) : un netns par clone, un tap de même nom dans chacun
- [`firecracker docs/snapshotting/network-for-clones.md:110`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L110) : la section réseau de la page de Firecracker sur les clones
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:179`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L179) : le banc de confinement de deux VM, modèle pour comparer deux netns
- [`internal/packages/thin/pool.go:156`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L156) : `createSnapshot` : un volume thin partage les blocs de sa source et les copie à l’écriture

Notions : Espace réseau (netns), NAT (traduction d’adresses), conntrack, Volume mince (dm-thin).

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneDeux
```

`meme_ip_deux_netns=oui`, `marqueurs_isoles=oui`, `sources_vues_hote=2` (deux adresses sources d’origine distinctes dans conntrack pour deux clones de même IP), `metadata_refusee=oui`, `clone_off_ferme=oui` et `--- PASS: TestCloneDeux`.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf`, une ligne par appel, depuis `clone_e2e_test.go` même (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.
- Les clones sortent sur Internet (étape 7) vers `FIRE2_E2E_SORTIE`, une adresse et un port publics lus par le test (`1.1.1.1:80` par défaut) ; si la machine d’essai n’y arrive pas, lance `cl TestCloneDeux FIRE2_E2E_SORTIE=<adresse:port>`.
- Les deux clones de la preuve principale viennent d’une sandbox en mode `internet`, le cas `off` d’une sandbox `off` ; l’image contient curl (étape 4).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] Les deux clones ont la même IP, MAC et tap, dans deux netns distincts
- [ ] Un fichier écrit dans un clone est invisible dans l’autre
- [ ] L’hôte voit deux adresses sources différentes
- [ ] Les deux clones se voient refuser l’adresse de métadonnées
- [ ] Le clone d’une sandbox en mode `off` n’a aucune sortie
- [ ] Aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `docs/snapshotting/network-for-clones.md` de Firecracker (où il traduit l’adresse), et le schéma de l’étape 6 que tu as écrit.
2. La notion : un netns a ses interfaces, ses routes, ses règles et sa table de suivi de connexions.
3. Une question : à quel endroit du trajet l’adresse source cesse-t-elle d’être celle de l’invité, et qui écrit cette adresse dans la table ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Les deux clones ont la même adresse IP. Quelle table distingue leurs connexions, et pourquoi la MAC doit-elle rester identique, et pourquoi un fichier écrit dans l’un n’apparaît-il pas dans l’autre ?

- Chaque netns a sa propre pile : la collision d’adresses n’existe pas à l’intérieur d’un netns.
- La règle de traduction du netns donne à chaque clone la source de son veth ; la table de suivi de l’hôte (conntrack) montre ces sources distinctes.
- Le cache ARP de l’invité (la table qui associe une adresse IP à une MAC) garde la MAC de la passerelle : si elle change, les paquets se perdent jusqu’à son expiration.
- Chaque clone écrit sur son propre volume thin : un bloc n’est copié qu’à la première écriture, donc le fichier d’un clone reste dans son volume.

</details>

## 14.5 Vérifier que le noyau réamorce son aléa

*1 h ; à coder seul ; après 14.3*

Deux clones lisent des octets différents dans `/dev/urandom` dès leur première commande, et le `dmesg` de chacun montre que le noyau a réamorcé son générateur d’aléa à la restauration.

Firecracker active toujours VMGenID, un identifiant qui change à chaque restauration : le noyau invité le lit et réamorce son générateur d’aléa (CRNG). Sans le pilote dans le noyau invité, le périphérique ne sert à rien. Le dépôt ne dit pas quel noyau fire2 utilise : `firecracker_kernel_url` est vide (`ansible/roles/fire2_worker/defaults/main.yml:47`).

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Dans quel cas ton noyau invité réamorce-t-il son aléa à la restauration : quelle version, quelles options de `.config` ?

### Le travail

1. Lis la `.config` de ton noyau invité (celle gardée à côté du `vmlinux` en 4.6) et la page `random-for-clones.md` de la doc de Firecracker : elles disent quelle version de Linux et quelles options le réamorçage demande. Non vérifié ici : le noyau que tu utilises vraiment. Note le résultat dans `docs/clones.md` et ajoute ces options à `kernel/required-options`.
2. Si une option manque, la tâche s’arrête là : refais le noyau avec la recette de `docs/kernel.md` (étape 4), importe-le sur la machine d’essai, puis reprends ici.
3. Écris `TestCloneAlea` : il clone deux fois, lit seize octets de `/dev/urandom` dans chaque clone et compte dans `dmesg` les lignes où le noyau dit avoir réamorcé son CRNG (la ligne exacte est dans l’indice 1), et ne compte que celles apparues depuis le snapshot : relève leur nombre dans l’origine juste avant, puis dans chaque clone. Fais imprimer `urandom_distincts=oui`, `crng_reamorce_clone_a=N` et `crng_reamorce_clone_b=N`.
4. Si tu gardes un noyau sans le pilote, écris dans `docs/clones.md` ce que fire2 ne peut pas garantir ; le contrôle sur `dmesg` reste rouge.

### Où regarder

- [`firecracker docs/snapshotting/random-for-clones.md:144`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L144) : ce que l’espace utilisateur doit savoir
- [`firecracker docs/snapshotting/snapshot-support.md:689`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L689) : VMGenID : ce que fait Firecracker à la restauration
- [`firecracker docs/kernel-policy.md:126`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/kernel-policy.md#L126) : la politique de noyau invité de Firecracker
- [`ansible/roles/fire2_worker/defaults/main.yml:47`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/defaults/main.yml#L47) : `firecracker_kernel_url` est vide : le noyau invité n’est pas identifié dans le dépôt
- [`firecracker resources/guest_configs/microvm-kernel-ci-x86_64-6.18.config:2512`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/guest_configs/microvm-kernel-ci-x86_64-6.18.config#L2512) : la config de noyau invité 6.18 de la CI de Firecracker

Notions : VMGenID, Générateur d’aléa du noyau (CRNG).

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneAlea
```

`urandom_distincts=oui` et, pour chaque clone, le nombre de lignes de réamorçage du CRNG apparues depuis le snapshot (au moins 1), puis `--- PASS: TestCloneAlea`.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf`, une ligne par appel, depuis `clone_e2e_test.go` même (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] Les deux clones lisent des octets différents
- [ ] Le noyau de chaque clone dit avoir réamorcé son CRNG
- [ ] Aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `random-for-clones.md` dans la doc de Firecracker, et la ligne cherchée par le test de Firecracker lui-même (`DMESG_VMGENID_RESUME`, dans `tests/integration_tests/functional/test_snapshot_basic.py`). Cette ligne est : « random: crng reseeded due to virtual machine fork ».
2. La notion : VMGenID prévient le noyau, le noyau réamorce son CRNG ; rien ne prévient les programmes.
3. Une question : que fait `kernel/check-config.sh` d’une option compilée en module (`=m`), et pourquoi cela compte-t-il ici ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un noyau invité sans le pilote VMGenID donne-t-il deux clones qui tirent les mêmes octets, alors que Firecracker a changé l’identifiant ?

- Firecracker change la valeur du périphérique, mais seul le pilote du noyau invité la lit.
- Sans réamorçage, le CRNG des deux clones repart du même état mémoire et tire la même suite.
- Même avec le pilote, il reste sans doute une courte fenêtre entre la reprise des vCPU et le réamorçage (déduction, non mesurée ici).

</details>

## 14.6 Mesurer l’aléa d’un processus déjà lancé

*1 h ; en option ; à coder seul ; après 14.5*

Utile dès qu’un agent lance un serveur avant le snapshot. Tu as mesuré ce qui reste identique entre deux clones : un processus lancé avant le snapshot tire la même suite dans les deux. `docs/clones.md` écrit ce que fire2 promet sur l’aléa d’un clone.

Le noyau réamorce son générateur, mais un programme qui a déjà tiré sa graine la garde en mémoire, identique dans les deux clones. Un agent de dev qui lance un serveur avant le snapshot obtient alors les mêmes jetons de session dans deux VM. PRNG désigne le générateur d’aléa d’un programme, à ne pas confondre avec celui du noyau. Firecracker le dit dans sa doc (`random-for-clones.md`, section « User space considerations »).

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Quel processus d’un clone tire le même nombre que son jumeau : celui qui a initialisé son PRNG avant le snapshot, celui qui lit `/dev/urandom` à chaque tirage, ou les deux ?

### Le travail

1. Écris `TestCloneProcessusAlea` d’abord. Dans l’origine, avant le snapshot, lance un petit processus python3 (image `dev`, étape 9) qui initialise son PRNG à son démarrage et tire un nombre à chaque ligne reçue sur un tube nommé.
2. Clone deux fois, envoie la même ligne aux deux clones et imprime `prng_processus=identique` ou `prng_processus=distinct` selon que les deux nombres sont égaux ou non.
3. Refais la mesure avec un second processus python3 qui lit `/dev/urandom` à chaque tirage au lieu d’initialiser un PRNG, et imprime `urandom_processus=distinct` ou `identique` de la même façon.
4. Écris dans `docs/clones.md` ce que fire2 promet sur l’aléa d’un clone, d’après tes mesures : ce qui est neuf, ce qui ne l’est pas, et ce qu’un agent de dev doit faire après un clone.

### Où regarder

- [`firecracker docs/snapshotting/random-for-clones.md:144`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md#L144) : ce que l’espace utilisateur doit savoir : les graines déjà tirées

Notions : Générateur d’aléa du noyau (CRNG).

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneProcessusAlea
```

Pour le processus lancé avant le snapshot, `prng_processus=identique` ou `distinct`, et `urandom_processus=distinct` pour celui qui lit `/dev/urandom` à chaque tirage.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf`, une ligne par appel, depuis `clone_e2e_test.go` même (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] Le tirage d’un processus déjà lancé est comparé entre les deux clones
- [ ] Un processus qui lit /dev/urandom à chaque tirage reçoit des octets différents
- [ ] Aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `random-for-clones.md` de Firecracker, section sur l’espace utilisateur.
2. La notion : VMGenID prévient le noyau, le noyau réamorce son CRNG, rien ne prévient les programmes.
3. Une question : quel processus de ton test garde sa graine en mémoire, et lequel la relit à chaque tirage ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un noyau réamorcé ne suffit-il pas à garantir que deux clones tirent des jetons différents ?

- Le noyau ne réamorce que son propre générateur.
- Un processus qui a initialisé son PRNG avant le snapshot garde cette graine en mémoire, identique dans les deux clones.
- Quel code de l’agent ou de l’hôte saurait dire « tu es un clone » à un processus déjà lancé ?

</details>

## 14.7 Donner à chaque clone son nom et son machine-id

*1 h 45 ; à coder seul ; après 14.1, 14.3*

Deux clones ont chacun un `hostname` et un `machine_id` à eux, et la sonde de 14.1 le montre. Ce que fire2 fait du `boot_id`, que le noyau ne change pas, est écrit et choisi.

`cmd/agent/init_linux.go:72` lit `/etc/hostname` une seule fois, au démarrage de l’init : un clone, qui ne redémarre pas, garde le nom de l’origine. `defaultHostname` vaut `sandbox` pour toutes les VM (`cmd/agent/init.go:31`). Deux clones qui se déclarent le même nom et le même `machine_id` se confondent dans un journal ou dans un cache indexé par machine. Aucun fichier du dépôt ne parle de `machine-id` (recherche dans `rootfs`, `cmd`, `ansible` et `docs`) ; l’image de base est une Ubuntu extérieure au dépôt, donc non vérifié ici.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Dans un clone, le `hostname` est-il celui de l’origine ou un nom neuf ? Et que vaut `machine_id` si l’image n’a pas de `/etc/machine-id` ?

### Le travail

1. Écris `TestCloneIdentite` d’abord : il lance `tools/clones/sonde.sh` dans l’origine (avant le snapshot) et dans deux clones, et compare les lignes une à une.
2. Ajoute dans l’agent un appel qui change le nom du clone (et son `machine_id`, voir pas 3), et fais-le appeler par le worker juste après la restauration d’un clone.
   - Raison : un clone ne repasse pas par `setupMachine` (`cmd/agent/init_linux.go`). Sa mémoire est restaurée, donc le nom reste celui de l’origine.
   - Modèle : l’heure en 13.12. Déclare l’appel dans `proto/agent/v1/agent.proto`, puis lance `make proto`. Prévois un repli quand l’agent répond `Unimplemented` (image ancienne).
   - Déploiement : reconstruis l’image `dev` (`make image NAME=dev`, 9.3), puis lance `~/fire2-essai.sh` (1.8), comme en 13.12.
   - Origine du nom : décide-la pour qu’un journal de l’hôte retrouve le nom. L’agent ne le tire jamais au hasard.
3. Lance la sonde sur l’image : si `machine_id` vaut `absent` (fichier absent ou vide), décide si le clone doit le créer ou si l’image doit l’avoir (recette de l’étape 9), et écris ce choix dans `docs/clones.md`. Le clone a son nom et son `machine_id` à lui dès sa première commande.
4. Note ce qui reste identique sans réglage de ta part (`boot_id`), puis choisis : le documenter, ou masquer le fichier. Écris la raison dans `docs/clones.md`.
5. Vérifie que le nom et le `machine_id` sont toujours là dans un second `exec`, puis après l’arrêt du processus de l’agent (l’init le relance).

### Où regarder

- [`cmd/agent/init_linux.go:72`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L72) : lecture de `/etc/hostname`, une seule fois
- [`cmd/agent/init.go:103`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init.go#L103) : `hostnameFrom` : vide ou illisible donne `sandbox`
- [`cmd/agent/init_linux.go:153`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L153) : `startAgent` : l’init relance l’agent s’il meurt

Notions : boot_id.

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneIdentite
```

Un nom par clone, `hostnames_distincts=oui`, `machine_ids_distincts=oui` et l’observation `boot_id_clones=identique` ou `distinct`.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf` depuis `clone_e2e_test.go` même, une ligne par appel (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] Les deux clones ont des noms différents
- [ ] Les deux clones ont des machine-id différents et présents
- [ ] Le boot_id des clones est comparé
- [ ] Aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `cmd/agent/init_linux.go` (`setupMachine`) pour ce que l’init pose au démarrage.
2. La notion : `hostname`, `machine-id` et `boot_id` sont trois identités différentes, qui vivent à trois endroits.
3. Une question : qui connaît l’identifiant de sandbox du clone au moment où l’agent reprend la main ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `boot_id` reste-t-il identique entre deux clones, et dans quels cas un outil de l’invité s’en sert-il ?

- Le noyau le tire une fois au démarrage et le garde dans sa mémoire, que le snapshot copie.
- Il identifie un démarrage : des outils s’en servent pour savoir si une machine a redémarré.
- Deux clones en production avec le même boot_id se prennent pour la même incarnation d’une machine.

</details>

## 14.8 Savoir ce que devient une connexion ouverte

*1 h 30 ; en option ; à coder seul ; après 14.4*

Tu as observé, dans un clone, ce que deviennent quatre choses ouvertes au moment du snapshot (utile dès qu’un agent laisse un serveur ou une requête ouverte avant de cloner) : une connexion TCP locale entre deux processus de l’invité, une connexion vers Internet, un `exec` en cours, un processus de fond. Le résultat est écrit dans `docs/clones.md` et le clone reste utilisable dans tous les cas.

Le client de l’hôte rouvre une connexion vers l’agent à chaque appel (`internal/packages/runtime/client.go:321`), mais la commande d’un `exec` vit sous le contexte de son flux : quand le flux est coupé, `exec.CommandContext` la tue (`internal/packages/agent/service.go:45`). Une connexion vers Internet est suivie par la table de l’hôte, qui est neuve dans le netns du clone (déduction, à vérifier ici). D’après l’étape 8 (8.2), les processus de fond partent sans `CommandContext` et `exec` ne change pas ; non vérifié ici, relis ton code.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Pour chacune des quatre choses ouvertes : vivante, coupée ou bloquée dans le clone ? Le processus de fond sera-t-il touché par la coupure de la connexion de l’hôte ?

### Le travail

1. Écris `TestCloneConnexions` : dans l’origine, avant le snapshot, mets en place quatre choses. Une connexion locale entre deux processus de l’invité (`127.0.0.1`) qui échangent un compteur ; un processus de fond (étape 8) qui écrit un compteur dans un fichier ; un `exec` long laissé ouvert ; une connexion TCP vers `FIRE2_E2E_SORTIE` où tu n’as envoyé que la moitié d’une requête HTTP.
2. Écris ta prédiction pour chacune des quatre avant de lancer : vivante, coupée ou bloquée.
3. Clone, observe pendant 30 secondes, et fais imprimer au test une ligne par chose ouverte.
   - Compteurs : le test les lit avant et après. Ils avancent par construction, donc il imprime `locale_apres_clone=vivante` et `fond_apres_clone=vivant` (sinon le contrôle reste rouge).
   - `exec` en cours : le test dit si l’`exec` est mort, vivant ou bloqué, et ce que reçoit son appelant. Il imprime `exec_en_cours_apres=mort|vivant|bloque`.
   - Connexion externe : le clone envoie le reste de la requête (réponse, coupure ou blocage). Le test imprime `externe_apres_clone=vivante|coupee|bloquee`, une seule de ces valeurs.
4. Ouvre une connexion neuve vers Internet depuis le clone, imprime `nouvelle_connexion_externe=ok` si elle passe, pour prouver qu’une connexion coupée n’a pas abîmé le réseau du clone.
5. Écris dans `docs/clones.md` ce que fire2 promet à un agent de dev : ce qui survit à un clone et ce qu’il doit rouvrir.

### Où regarder

- [`internal/packages/runtime/client.go:321`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L321) : le handshake vers l’agent, refait à chaque connexion
- [`internal/packages/agent/service.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45) : la commande vit sous le contexte du flux
- [`internal/packages/agent/grpc_server.go:53`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/grpc_server.go#L53) : début du flux d’`exec` côté agent
- [`firecracker docs/snapshotting/snapshot-support.md:756`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L756) : les connexions vsock (le canal entre l’hôte et la VM) sont fermées, les sockets en écoute restent

Notions : conntrack.

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneConnexions
```

Quatre observations (connexion locale, processus de fond, `exec` en cours, connexion externe) et la preuve qu’une connexion neuve passe.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf` depuis `clone_e2e_test.go` même, une ligne par appel (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.
- Les clones sortent sur Internet (étape 7) vers `FIRE2_E2E_SORTIE`, une adresse et un port publics lus par le test (`1.1.1.1:80` par défaut). Si la machine d’essai n’y arrive pas, lance `cl TestCloneConnexions FIRE2_E2E_SORTIE=<adresse:port>`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] La connexion locale et le processus de fond ont survécu
- [ ] Le sort de l’`exec` en cours est observé
- [ ] Le sort de la connexion externe est observé
- [ ] Une connexion neuve passe depuis le clone

<details><summary>Trois indices</summary>

1. Où regarder : `internal/packages/agent/service.go` (de quoi dépend la vie d’une commande) et `/proc/net/nf_conntrack` côté hôte.
2. La notion : une connexion TCP a un état dans chacun de ses deux bouts et dans chaque boîtier de traduction d’adresses du trajet.
3. Une question : à quel moment le premier paquet du clone arrive-t-il dans une table de suivi qui ne connaît pas sa connexion ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la connexion locale de l’invité survit à un clone alors que la connexion TCP vers Internet ne survit pas forcément ?

- Une connexion locale n’existe que dans la mémoire du noyau invité, que le snapshot copie.
- Une connexion vers Internet est aussi suivie par l’hôte et par le serveur distant : leur état ne fait pas partie du snapshot.
- Le serveur distant a répondu à l’ancienne adresse source : le clone en a une autre.

</details>

## 14.9 Refuser un snapshot qui contient un secret

*1 h 15 ; à coder seul ; après 14.3*

Un snapshot gardé pour en faire des clones passe par un balayage avant d’être gardé. Si sa mémoire ou son disque contient un canari (un faux secret posé pour l’essai), il est refusé et aucun clone n’en part.

Un snapshot copie toute la mémoire de la VM, y compris le jeton de l’étape 10 s’il est dans l’environnement d’un processus vivant à la pause. Un snapshot gardé en produit autant de clones qu’on veut : chacun en reçoit une copie.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Une fois l’`exec` qui portait le secret terminé, le canari est-il encore dans la mémoire de la VM ? Combien d’occurrences dans le fichier mémoire du snapshot ?

### Le travail

1. Écris `TestCloneSecrets` d’abord, avec deux cas. Sale : un processus de l’origine garde dans son environnement un canari `F2CANARY_` suivi de 16 caractères hexadécimaux tirés au hasard par le test (le format et le motif `F2CANAR[Y]_[0-9a-f]{16}` de 10.15, `docs/secrets.md`), un fichier de l’invité le contient aussi (avec un `sync`), et la VM est mise en pause. Propre : aucun secret n’est injecté.
2. Écris le balayage, qui applique ce même motif aux fichiers du snapshot (il lit des fichiers de l’hôte, pas une VM : ce n’est pas `sweep.sh`) : il lit le fichier mémoire et le volume du snapshot par blocs, cherche le canari sans charger le fichier entier en mémoire, et rend le nombre d’occurrences dans chacun.
3. Branche-le dans l’opération de 14.2 qui garde un snapshot : un snapshot refusé n’est jamais gardé, donc aucun clone n’en part. L’erreur nomme le fichier et le nombre d’occurrences, sans jamais afficher la valeur trouvée. Le test imprime `occurrences_memoire_sale=N`, `occurrences_disque_sale=N`, `snapshot_sale=refuse`, puis, pour le cas propre, `snapshot_propre=accepte`.
4. Ajoute un troisième cas, observé seulement : le secret est passé à un `exec` qui se termine avant la pause. Note si le canari reste dans la mémoire du snapshot et ce que cela change à la promesse de l’étape 10.
5. Écris dans `docs/clones.md` la limite du balayage : il trouve un canari connu, pas un secret que tu ne connais pas.

### Où regarder

- [`internal/packages/runtime/jail.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L64) : `removeJail` : où les fichiers du snapshot disparaissent avec le jail
- [`internal/packages/agent/service.go:45`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/agent/service.go#L45) : l’environnement d’une commande est celui de l’agent plus ce que l’appel ajoute
- [`internal/packages/thin/pool.go:111`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L111) : le volume du snapshot est un périphérique bloc lisible par blocs

Notions : Canari.

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
cl TestCloneSecrets
```

Un refus pour le snapshot sale avec au moins une occurrence comptée en mémoire et sur le disque, une acceptation pour le snapshot propre, et aucune valeur de canari dans la sortie.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf` depuis `clone_e2e_test.go` même, une ligne par appel (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] Le snapshot sale est refusé et le propre accepté
- [ ] Le balayage trouve le canari dans la mémoire du snapshot sale
- [ ] Le balayage trouve le canari sur le disque du snapshot sale
- [ ] Aucun échec, et la valeur du canari n’est jamais imprimée

<details><summary>Trois indices</summary>

1. Où regarder : l’étape 10 pour la façon dont le jeton entre dans un `exec`.
2. La notion : la mémoire d’une VM est un fichier dans le snapshot, qu’on peut lire en flux comme n’importe quel fichier.
3. Une question : que fait ta recherche quand le canari est coupé en deux par la frontière de deux blocs lus ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que prouve un balayage qui ne trouve rien, et que ne prouve-t-il pas ?

- Il prouve l’absence des valeurs cherchées, pas celle de tous les secrets.
- Un secret chiffré, découpé ou encodé échappe à une recherche de chaîne.
- La vraie protection est qu’un secret n’entre pas dans la VM, ou n’y reste pas : le balayage est un contrôle de plus, pas la protection.

</details>

## 14.10 Lancer vingt clones et ne rien laisser

*1 h 15 ; en option ; à coder seul ; après 14.4*

Utile avant de laisser un agent lancer des clones en boucle (étape 15). Vingt clones d’un même snapshot démarrent en parallèle, répondent chacun à un `exec` avec un uid et un volume à eux, puis disparaissent : `f2 inv apres` rend `residu=0`, après trois rafales de suite.

Un clone coûte cinq ressources : un uid, un volume thin, un netns, un cgroup et un tap. Chacune a son chemin de nettoyage (`removeJail` à `internal/packages/runtime/jail.go:64`, `RemoveVolume` à `internal/packages/thin/pool.go:173`). Une fuite d’un par clone ne se voit pas avec deux clones. La plage d’uid par défaut compte 4096 numéros (`internal/packages/sandboxmgr/jailer.go:70`).

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Combien de clones tiennent avant la première ressource qui manque sur ta machine, et laquelle manque en premier : mémoire, descripteurs de fichiers, ou temps de création du jail ?

### Le travail

1. Écris `TestCloneRafale` : il lit `FIRE2_E2E_CLONES` (20 par défaut), demande tous les clones sans attendre les précédents, attend que chacun réponde à `true`, puis compte les uid, les volumes et les netns distincts. Il imprime `clones_demandes=N`, `clones_vivants=N`, `uids_distincts=N`, `volumes_distincts=N` ; `fuites_apres_rafales=N` vient du dernier pas.
2. Avant de lancer, calcule la mémoire du pire cas (`memory.max` de chaque cgroup, `internal/packages/sandboxmgr/jailer.go:98`) et compare-la à la mémoire de la machine. Écris le résultat dans `docs/clones.md`.
3. Lance, puis note la première ressource qui manque (descripteurs de fichiers du worker, verrou, pool thin, attente du jail) dans `docs/clones.md`. Si la corriger prend plus de 30 minutes, écris-le et baisse `FIRE2_E2E_CLONES` : la preuve porte alors sur ce que ta machine tient, avec au moins 10 clones.
4. Supprime les vingt clones en parallèle, puis fais enchaîner les trois rafales par le test lui-même (une seule exécution de `cl`) et compter les restes après chacune : rien ne doit s’accumuler d’une rafale à l’autre.
5. Fais compter à la fin du test ce qui reste (processus, volumes, netns, cgroups) avec les mêmes commandes que `f2 inv`.

### Où regarder

- [`internal/packages/runtime/jail.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L64) : `removeJail` : nettoyage du jail et du cgroup
- [`internal/packages/thin/pool.go:173`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/thin/pool.go#L173) : `RemoveVolume` : libère les blocs, sans erreur si déjà parti
- [`internal/packages/sandboxmgr/jailer.go:98`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L98) : limites du cgroup d’une VM : `memory.max`, swap à 0
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:355`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L355) : `TestJailerCreateExecDeleteLoop` : le modèle du « rien ne reste » après chaque tour

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
f2 inv avant
cl TestCloneRafale
f2 inv apres
```

Au moins dix clones vivants (vingt par défaut) avec autant d’uid distincts, aucune fuite après chaque rafale, puis `residu=0` : l’hôte est revenu à son état d’avant.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.
- Les lignes de la preuve sortent par `t.Logf` depuis `clone_e2e_test.go` même, une ligne par appel (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.
- Vingt VM de 256 Mio demandent au moins 5 Gio, plus la marge de chaque cgroup. Si ta machine n’a pas cette marge, baisse `mem_size_mib` de l’origine du snapshot (les clones gardent sa taille), ou lance `cl TestCloneRafale FIRE2_E2E_CLONES=10`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Au moins dix clones ont répondu
- [ ] Chacun a son uid
- [ ] Aucune fuite après les trois rafales
- [ ] L’hôte est revenu à son état d’avant
- [ ] Aucun échec

<details><summary>Trois indices</summary>

1. Où regarder : `TestJailerCreateExecDeleteLoop` pour la façon de compter ce qui reste, et `f2 inv` pour les six compteurs.
2. La notion : chaque ressource d’un clone a son propre cycle de vie, et un nettoyage qui échoue en silence laisse un reste.
3. Une question : quelle erreur de nettoyage ton code ignore-t-il aujourd’hui, et que se passerait-il si elle arrivait vingt fois ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une fuite ne se voit-elle qu’avec beaucoup de clones, et comment ton test la rend-il visible ?

- Un reste par clone est invisible avec deux clones et saturé avec des centaines.
- Le test compte les ressources de l’hôte avant et après, pas seulement la réponse de l’API.
- Plusieurs rafales de suite font apparaître les restes qui s’accumulent.

</details>

## 14.11 Mesurer le clone contre le démarrage à froid

*1 h 30 ; après 14.4, 14.7*

`go run ./cmd/fire2-bench -clone -n 10`, lancé sur la machine du worker, imprime `create_ms` (démarrage à froid) et `clone_ms` (médiane, p95, n) et écrit les deux séries brutes dans `docs/mesures/`. Le tableau est commité avec la date, le commit, le CPU et la version de Firecracker.

Le dépôt ne donne qu’un ordre de grandeur : environ 0,45 s entre le démarrage de Firecracker et la première commande, agent en init (`README.md:184`), sans créer le volume, le jail ni le netns. Un snapshot ne gagne pas forcément : une étude de 2021 sur des fonctions serverless (REAP, autre charge que la tienne) mesure 95 % de temps en plus pour une fonction restaurée que pour une fonction en mémoire, à cause des défauts de page. Sans mesure, tu ne sais pas ce que le clone apporte.

**Avant de commencer, parie.** Le clone jusqu’au premier `exec` sera-t-il plus rapide que le démarrage à froid sur ta machine, et de combien : moitié moins, pareil, plus lent ?

### Le travail

1. Prédis d’abord le p50 du clone et le p50 du démarrage à froid, mesurés de la demande jusqu’au premier `exec` réussi, sur ta machine. Écris les deux nombres dans `docs/mesures/clones.md` avant de lancer.
2. Dans `cmd/fire2-bench`, ajoute `-clone`. Ce mode n’utilise pas l’API (le clone n’y arrive qu’à l’étape 15) et ne lit pas `API_HOST` (le refus d’un `API_HOST` vide ou égal à la production, posé en 2.1, ne s’applique que hors `-clone`, et son test doit rester vert) : il construit le gestionnaire de sandboxes comme `cmd/firecracker-smoke/main.go` et appelle les mêmes fonctions que les tests de cette étape. Écris dans `docs/mesures/clones.md` lesquelles.
3. Pour chaque essai : un démarrage à froid, puis un clone d’un snapshot gardé, chacun mesuré de la demande jusqu’au premier `exec` de `true` qui réussit ; supprime tout. Imprime `create_ms p50=… p95=… n=…` (la série à froid, même nom qu’à l’étape 2) puis `clone_ms p50=… p95=… n=…`.
4. Écris `docs/mesures/AAAA-MM-JJ-<commit>-clone.json` au format de l’étape 2 : `create_ms` et `clone_ms` sont des objets `{p50, p95, n, brut}`, avec `date`, `commit`, `dirty`, `echecs`, `machine`, `go`, le CPU (`/proc/cpuinfo`), le noyau de l’hôte et la version de Firecracker.
5. Lance trois séries à la suite, puis une de plus le lendemain, et note-les dans `docs/mesures/clones.md`. Si l’écart entre deux séries dépasse l’écart entre clone et démarrage à froid, n’en conclus rien : `internal/packages/sandboxmgr/CLAUDE.md` rapporte, sur une machine partagée, un écart mesuré (jailer contre sans jailer) qui variait de +24 à +160 ms d’une série à l’autre.
6. Complète `docs/mesures/clones.md` : le tableau (p50, p95, n, machine, date, commit), la comparaison avec ta prédiction et une phrase sur ce que le clone apporte au-delà de la vitesse. Commite.

### Où regarder

- [`README.md:184`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/README.md#L184) : ordre de grandeur du démarrage, agent en init : ne compte pas la création du volume, du jail ni du netns
- [`internal/packages/sandboxmgr/CLAUDE.md:66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/CLAUDE.md#L66) : pourquoi une médiane de 10 essais ne dit rien sans la dispersion entre séries
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:734`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L734) : `TestJailerLatency` : un chronométrage existant du create jusqu’au premier exec
- [`cmd/firecracker-smoke/main.go:56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/firecracker-smoke/main.go#L56) : un programme qui crée un gestionnaire de sandboxes sans passer par l’API

Notions : Percentile (p50, p95, p99).

### La preuve

```bash
f2 inv avant
echo "== banc, 10 essais"
f2h "systemctl is-active --quiet fire2-worker && { trap 'systemctl start fire2-worker' EXIT; systemctl stop fire2-worker; }; set -a; . /opt/fire2/worker.env; set +a; export PATH=\$PATH:/usr/local/go/bin; cd ${FIRE2_SRC:-$PWD} && go run ./cmd/fire2-bench -clone -n 10" 2>&1 | grep -E '^(create|clone)_ms |^fire2-bench:|^panic:|^goroutine [0-9]+ \[|flag provided but not defined' | tail -6
echo "== fichier de mesures"
f2h "cd ${FIRE2_SRC:-$PWD} && ls -t docs/mesures/*-clone.json | head -1 | xargs jq -r '\"n_serie_cold=\\(.create_ms.brut | length)\", \"n_serie_clone=\\(.clone_ms.brut | length)\"'"
f2 inv apres
```

Les deux lignes du banc (`create_ms` et `clone_ms`, n de 10 ou plus), le nombre de mesures brutes des deux séries du fichier JSON, puis `residu=0`.

- Le banc tourne sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. Il charge `/opt/fire2/worker.env` et écrit dans `docs/mesures/`.
- La commande arrête le worker (ses VM survivent) le temps du banc, puis le relance : son audit de 30 s détruirait les VM du banc.
- `go` est là-bas dans `/usr/local/go/bin`, et `jq` est installé.

- [ ] Le banc imprime les deux séries sur au moins 10 essais
- [ ] Le fichier de mesures garde au moins 10 essais de chaque série
- [ ] L’hôte est revenu à son état d’avant
- [ ] Le banc ne plante pas

<details><summary>Trois indices</summary>

1. Où regarder : `TestJailerLatency` pour la façon de chronométrer un create jusqu’au premier exec, `cmd/firecracker-smoke` pour un gestionnaire hors API, et le format JSON du banc de l’étape 2.
2. La notion : p50 et p95 d’une série de 10 mesures, et pourquoi p95 y est presque le maximum.
3. Une question : si les séries à la suite donnent des p50 qui s’écartent plus que clone et froid, que peux-tu dire ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi mesure-t-on le clone jusqu’au premier `exec` réussi et pas seulement jusqu’à la fin de la restauration ?

- La restauration rend la main avant que la mémoire soit lue : les pages se chargent à l’usage.
- Ce qui compte pour un agent est le temps avant sa première réponse.
- Le premier `exec` fait aussi la reconnexion à l’agent et le réglage de l’horloge et de l’identité.

</details>

## 14.12 Montrer deux clones côte à côte

*1 h 15 ; démo de l’étape ; après 14.5, 14.11*

Depuis un snapshot gardé, deux clones démarrent. Un test imprime pour eux l’heure, l’aléa, l’uid, le nom et la source vue de l’hôte, et le tableau de mesures de 14.11 est relu depuis le dépôt.

Chaque propriété de l’étape a été prouvée seule, dans son test. Rien ne montre qu’elles tiennent ensemble sur deux clones vivants en même temps : un clone qui a l’heure juste mais le nom de l’origine serait passé inaperçu.

**La démo.** Depuis un snapshot gardé, deux clones démarrent : tous deux ont l’heure de l’hôte à 3 secondes près, tirent des octets différents, ont chacun leur uid et leur nom, et sortent avec deux adresses sources différentes vues côté hôte. Le tableau clone contre démarrage à froid sur 10 essais est commité, et `f2 inv apres` rend `residu=0`.

### Le travail

1. Écris `TestCloneDemo` : un snapshot gardé depuis au moins 20 secondes (le test attend avant de cloner, sinon l’heure ne prouve rien), deux clones, et dans chacun la sonde de 14.1 plus une connexion vers `FIRE2_E2E_SORTIE`. Réutilise les aides des tests précédents.
2. Fais-lui imprimer `heures_justes`, `aleas_differents`, `uids_differents`, `noms_differents` et `sources_vues_hote`, chacune calculée en comparant les deux clones (`heures_justes` ne vaut `oui` que si le snapshot a au moins 20 secondes) : écart d’heure à l’hôte sous 3 secondes, `alea` et `hostname` différents, uid différents, adresses sources d’origine distinctes dans conntrack.
3. Ajoute à `docs/mesures/clones.md` un renvoi vers ce test, puis lance la démo, supprime les clones et vérifie `residu=0`.
4. Commite le tout : le test, le JSON de 14.11 et la page.

### Où regarder

- [`internal/packages/sandboxmgr/jailer_e2e_test.go:179`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L179) : `TestJailerConfinement` : le banc de deux VM vivantes, modèle de la démo
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:355`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L355) : `TestJailerCreateExecDeleteLoop` : le modèle du « rien ne reste » après chaque tour

### La preuve

```bash
cl() { f2 e2e "^$1\$" "${@:2}" | grep -E '^(--- |ok |FAIL|panic|f2)|clone_e2e_test.go' | sed -E 's/^[ \t]*clone_e2e_test\.go:[0-9]+: //' | tail -40; }
f2 inv avant
cl TestCloneDemo
echo "== mesures commitées"
f2h "cd ${FIRE2_SRC:-$PWD} && git ls-files 'docs/mesures/*-clone.json' | tail -1 | xargs jq -r '\"clone_p50_commite=\\(.clone_ms.p50)\"'"
f2 clean
f2 inv apres
```

Les cinq lignes de la démo, `--- PASS: TestCloneDemo`, la médiane commitée du clone, puis `residu=0`.

- Les tests de cette étape sont dans `internal/packages/sandboxmgr/clone_e2e_test.go` (tag `jailer_e2e`). Ils tournent sur la machine KVM du worker d’essai, avec l’environnement de `/opt/fire2/worker.env`.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance. `jq` y est installé.
- Les lignes de la preuve sortent par `t.Logf` depuis `clone_e2e_test.go` même, une ligne par appel (ni `fmt.Println`, ni une aide d’un autre fichier) : la commande ne garde que ces lignes.
- Le JSON de 14.11 doit être commité sur la machine KVM (`git ls-files` ne voit que les fichiers suivis).
- Si la machine d’essai n’atteint pas `1.1.1.1:80`, lance `cl TestCloneDemo FIRE2_E2E_SORTIE=<adresse:port>` (14.4).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le test passe
- [ ] Heures justes, aléas et noms différents, uid différents, deux sources vues de l’hôte
- [ ] Le tableau de mesures du clone est dans le dépôt
- [ ] L’hôte est revenu à son état d’avant

<details><summary>Trois indices</summary>

1. Où regarder : `docs/clones.md`, section par section : chaque tâche y a laissé une limite.
2. La notion : une preuve par un test ne couvre que les cas que le test fabrique.
3. Une question : quelle ligne de la démo resterait verte si tu cassais une des tâches précédentes ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Quelle propriété de la démo est la moins bien prouvée par ses tests, et que ferais-tu pour la prouver mieux ?

- L’aléa d’un processus déjà lancé n’est pas rendu différent : seul 14.6, en option, le mesure.
- Le balayage de secrets ne trouve que le canari qu’on lui donne.
- Les durées dépendent de la machine : un chiffre de 14.11 ne vaut que pour elle.

</details>

## Les mots de cette étape

- **boot_id** : Identifiant tiré au hasard par le noyau Linux à chaque démarrage, lisible dans `/proc/sys/kernel/random/boot_id`. Un snapshot le garde : deux clones ont le même.
- **Canari** : Fausse valeur de secret, facile à reconnaître (`F2CANARY_` suivi de 16 caractères hexadécimaux), qu’on injecte pour chercher ensuite où elle a fui, dans des fichiers par exemple. Un endroit où le canari passe est un endroit où un vrai secret passerait.
- **conntrack** : La table où le noyau note chaque connexion qui le traverse, et l’adresse que le NAT a mise à la place de la source ; le NAT en a besoin. `/proc/net/nf_conntrack` la montre. Sa taille maximale est globale : trop d’entrées, et les nouvelles connexions sont jetées pour tout le monde.
- **Espace réseau (netns)** : Une pile réseau privée : ses propres interfaces, routes et règles. Un processus placé dedans ne voit rien de celles de l’hôte, et deux netns peuvent avoir chacun une interface du même nom et la même adresse. Nommé, il vit dans `/run/netns/<nom>` et reste là sans processus, jusqu’à ce qu’on le supprime. fire2 en donne un à chaque VM. ([source](https://man7.org/linux/man-pages/man7/network_namespaces.7.html))
- **Générateur d’aléa du noyau (CRNG)** : Le générateur qui alimente `/dev/urandom`. Deux VM nées du même état mémoire tirent les mêmes octets tant qu’il n’est pas réamorcé.
- **Horloge murale** : L’heure que donne `date`. Un snapshot la garde telle qu’elle était : le temps passé en pause n’y est pas compté.
- **Interface tap** : Une interface réseau virtuelle de l’hôte dont l’autre bout est un fichier ouvert par un programme : ici Firecracker, qui y lit et y écrit les trames de la carte de la VM. Créée persistante, elle survit à la fermeture du fichier jusqu’à ce qu’on la supprime, et seul son propriétaire (uid et gid) peut l’ouvrir sans être root. ([source](https://docs.kernel.org/networking/tuntap.html))
- **NAT (traduction d’adresses)** : Le noyau ou le routeur remplace l’adresse source d’un paquet sortant par la sienne (masquerade) et se souvient de la connexion pour renvoyer la réponse à la bonne machine. Deux VM de même IP peuvent ainsi sortir par la même machine. Conséquence : une machine derrière un NAT ouvre des connexions vers l’extérieur, mais personne ne peut en ouvrir vers elle.
- **Percentile (p50, p95, p99)** : p50 est la médiane : la moitié des mesures est en dessous. p95 est la valeur sous laquelle tombent 95 % des mesures. Avec 10 mesures, p95 est presque le maximum, et avec moins de 100 mesures un p99 ne veut rien dire.
- **UID de la VM** : Numéro d’utilisateur Linux. Chaque VM de fire2 tourne sous le sien : c’est lui qui possède ses fichiers et décide lesquels elle peut ouvrir. fire2 en réserve un par sandbox pour toute sa vie, pause comprise.
- **VMGenID** : Un petit périphérique dont la valeur change quand une VM est restaurée. Un noyau Linux 5.18 ou plus, avec ACPI (6.9 avec DeviceTree), la lit et réamorce son générateur d’aléa. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/random-for-clones.md))
- **Volume mince (dm-thin)** : Module du noyau (device-mapper) qui découpe un pool de blocs en volumes. Un volume n’occupe de la place que là où on a écrit, et il peut être un instantané d’un autre : les deux partagent leurs blocs jusqu’à la première écriture. fire2 sert un volume par sandbox. ([source](https://docs.kernel.org/admin-guide/device-mapper/thin-provisioning.html))
