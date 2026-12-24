<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 5. Un snapshot à la main

[Feuille de route](../ROADMAP.md#étape-5-un-snapshot-à-la-main) · [avant : 4. Un moteur à jour](04-moteur.md) · [après : 6. Une carte réseau, tout refusé](06-carte.md)

fire2 lance chaque VM dans un netns qui ne contient que `lo`, avec `--config-file`, sous un uid sans capacité (`shim/server.go:198`, `shim/jail.go:72`, `docs/ARCHITECTURE.md:33`). La recherche lit dans Firecracker que le tap est rouvert par son nom à la restauration, qu’un état ne se charge pas sur une VM démarrée par fichier de configuration et que le jailer rejoint un netns par `--netns`, mais rien de cela n’a tourné : la machine de recherche n’a pas `/dev/kvm`. Quelques heures de shell sur ta machine KVM, avant d’écrire du Go à l’étape 6, te disent si le schéma réseau tient. Prérequis : une machine dont `grep -c -w xsave /proc/cpuinfo` rend au moins 1 ; sans `xsave`, d’après le code du noyau et de Firecracker (lu, non essayé), un snapshot se prend mais ne se restaure pas, et 5.4, 5.7 et 5.9 ne peuvent pas passer ; or l’étape 6 demande `docs/reseau-invariants.md`, écrit par 5.7, qui reprend l’état restauré de 5.4 : il faut donc 5.1 à 5.4 et 5.7 faites sur une machine avec `xsave` avant de l’aborder.

**À la fin** : fire2 ne change pas, mais tu as vu sur une vraie VM qu’un état figé repart avec son compteur et son réseau, que le jailer rejoint un netns nommé avec un tap de l’uid de la VM sans rien laisser derrière lui, et qu’une VM atteint l’hôte par toutes ses adresses tant qu’aucune règle ne le jette ; tu as écrit les invariants réseau que l’étape 6 doit tenir.

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 5.9, tu as un dossier de notes, un script de démo, une page d’invariants et une sonde de l’hôte : aucun code de fire2 n’a changé, et le schéma de l’étape 6 repose sur des essais (netns nommé, tap, jailer avec `--netns`, accès à l’hôte), sauf `un netns par VM`, que seuls les clones de l’étape 14 testent. Sans `xsave`, fais 5.1 à 5.3, 5.5, 5.6 et 5.8 et écris « snapshots reportés » dans `/var/tmp/f2-essai/notes.md`, mais ne passe pas à l’étape 6 : elle demande `docs/reseau-invariants.md` (5.7), donc 5.1 à 5.4 et 5.7 sont à faire sur une machine qui a `xsave`. Seule 5.9, la démo rejouée, peut attendre.

| Tâche | Durée |
|---|---|
| [5.1 Un tap dans un netns nommé, une VM qui répond](#51-un-tap-dans-un-netns-nommé-une-vm-qui-répond) | 1 h 15 |
| [5.2 Un compteur et un test de passerelle dans l’invité](#52-un-compteur-et-un-test-de-passerelle-dans-linvité) | 1 h |
| [5.3 Piloter la VM par sa socket, sans fichier de configuration](#53-piloter-la-vm-par-sa-socket-sans-fichier-de-configuration) | 1 h 15 |
| [5.4 Geler, tuer, restaurer et voir le compteur continuer](#54-geler-tuer-restaurer-et-voir-le-compteur-continuer) | 2 h |
| [5.5 Lancer la VM par le jailer, dans un netns nommé](#55-lancer-la-vm-par-le-jailer-dans-un-netns-nommé) | 1 h 30 |
| [5.6 Dix lancements par le jailer sans fuite](#56-dix-lancements-par-le-jailer-sans-fuite) | 1 h 15 |
| [5.7 Casser deux invariants, sonder l’hôte, écrire la page](#57-casser-deux-invariants-sonder-lhôte-écrire-la-page) | 1 h 30 |
| [5.8 Sonder l’hôte depuis un netns jetable](#58-sonder-lhôte-depuis-un-netns-jetable) | 1 h 15 |
| [5.9 Rejouer le gel et la restauration en une commande](#59-rejouer-le-gel-et-la-restauration-en-une-commande) | 1 h 15 |

## 5.1 Un tap dans un netns nommé, une VM qui répond

*1 h 15 ; à coder seul ; après 4.8*

Sur la machine KVM de ton worker d’essai, une VM Firecracker lancée à la main tourne dans un netns nommé `f2essai-a`, avec un tap que seul ce netns voit, et l’hôte la joint par ping depuis ce netns.

Le netns de fire2 n’a pas de nom et ne contient que `lo` (`server.go:198`), et d’après la recherche Firecracker ouvre le tap dès qu’il lit sa configuration (non essayé). Sans l’avoir monté une fois à la main, l’étape 6 construit son schéma sur des hypothèses.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Quand tu crées le tap dans le netns, apparaît-il dans `ip link` de l’hôte ? Qui doit le posséder pour que Firecracker puisse l’ouvrir quand il ne tourne pas sous root (essayé en 5.5) ?

### Le travail

1. Sur la machine KVM, lance `grep -c -w xsave /proc/cpuinfo` (`docs/mesures/hote.md` de la tâche 1.7 donne déjà la réponse).
   - Résultat 0 : 5.1 à 5.3, 5.5, 5.6 et 5.8 restent faisables, mais pas 5.4, 5.7 ni 5.9.
   - L’étape 6 demande `docs/reseau-invariants.md` (5.7) : refais 5.1 à 5.4 puis 5.7 sur une machine qui a `xsave` avant de commencer l’étape 6. 5.4 restaure la VM de 5.3, et la preuve de 5.7 relit `console-avant.log` (5.2) et le netns `f2essai-a` (5.1).
   - Seule 5.9 peut attendre.
2. Sur la machine KVM, crée `/var/tmp/f2-essai` et écris-y `prediction-reseau.md` avant tout lancement : où doit exister le tap quand Firecracker lit sa configuration, qui doit le posséder s’il ne tourne pas sous root, et ce que `ip link` montrera côté hôte après sa création.
3. Copie `vmlinux` et `rootfs.ext4` du dossier `FIRECRACKER_IMAGE_DIR` de ton worker d’essai (relis l’environnement de son unité systemd) dans `/var/tmp/f2-essai` et ne touche jamais aux originaux : de vraies sandboxes les utilisent.
4. Crée le netns nommé `f2essai-a`, un tap persistant dedans avec une adresse /30 côté hôte, puis relis `ip -n f2essai-a link` et `ip link` pour constater que le tap n’est que dans le netns.
5. Écris le fichier de configuration d’une VM de 1 vCPU et 256 Mio, avec une carte réseau sur ce tap, d’après `vmConfigJSON` et la page réseau de Firecracker.
   - `guest_mac` : fixe-la (la page réseau en donne un exemple), pour que la MAC de l’invité ne change pas d’un démarrage à l’autre.
   - Arguments du noyau : ajoute `ip=` et ne mets pas `quiet`, pour que la console garde la ligne `IP-Config`.
   - Forme de cette ligne : `device=eth0, hwaddr=…, ipaddr=…, mask=…, gw=…` dans les noyaux 5.10, 6.1 et 6.18 (lu dans leurs sources).
6. Lance dans le netns le binaire `FIRECRACKER_BIN` du worker, avec ce fichier et une socket d’API sous `/var/tmp/f2-essai`, sa sortie dans `console-avant.log`.
   - Binaire par défaut : `/usr/local/bin/firecracker`.
   - Sans `xsave` : lance le second script de 1.8 (celui pour Firecracker sans jailer), qui fait `exec` sur ce vrai binaire, placé hors du dépôt et hors du dossier du rôle (`docs/ARCHITECTURE.md:90`). Le rôle réécrit `/usr/local/bin/firecracker` à chaque déploiement : ne le pose pas là.
   - Note `firecracker --version` dans `version.txt`.
   - Laisse la VM tourner, puis lance la preuve.

### Où regarder

- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le netns de la VM : `CLONE_NEWNET`, sans nom, avec seulement `lo`
- [`internal/packages/runtime/client.go:245`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L245) : `vmConfigJSON` : la configuration d’une VM, sans carte réseau aujourd’hui
- [`internal/packages/sandboxmgr/vm.go:54`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54) : les arguments du noyau d’une sandbox, dont `console=ttyS0`
- [`internal/packages/sandboxmgr/vm.go:135`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L135) : `quiet` est ajouté par défaut : la console reste muette
- [`firecracker docs/network-setup.md:446`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L446) : l’argument `ip=` pour configurer l’invité sans outil
- [`firecracker docs/network-setup.md:50`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/network-setup.md#L50) : la préparation de l’hôte : tap, adresse, routage
- [`docs/ARCHITECTURE.md:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : le script de lancement d’un hôte sans `xsave` : il doit faire `exec` vers Firecracker

Notions : Espace réseau (netns), Interface tap, Argument `ip=` du noyau.

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
echo "== hote"
echo "xsave=$([ "$(grep -c -w xsave /proc/cpuinfo)" -gt 0 ] && echo oui || echo non)"
echo "== prediction"
v=non
[ -s "$D/prediction-reseau.md" ] && [ -s "$D/console-avant.log" ] && [ "$(stat -c %W "$D/prediction-reseau.md")" -lt "$(stat -c %W "$D/console-avant.log")" ] && v=oui
echo "prediction_avant_console=$v"
echo "== netns et tap"
ns=$(ip netns list | awk '{print $1}' | grep '^f2essai' | head -n 1)
echo "vm_dans_netns=$([ -n "$ns" ] && ip netns pids "$ns" | xargs -r ps -o comm= -p | grep -c firecracker)"
echo "tap_dans_netns=$([ -n "$ns" ] && ip -n "$ns" -d -o link show | grep -c 'tun type tap')"
echo "tap_dans_hote=$(ip -d -o link show | grep -c 'tun type tap')"
echo "== ping depuis le netns vers l'invite"
gi=$(grep -o 'ipaddr=[0-9.]*' "$D/console-avant.log" | tail -n 1 | cut -d= -f2)
echo "invite=${gi:-inconnue}"
r=$(ip netns exec "$ns" ping -c 3 -W 2 "$gi" 2>/dev/null | sed -n 's/.* \([0-9]*\) received.*/\1/p')
echo "ping_recus=${r:-0}"
EOF
)"
```

Le fichier de prédiction est plus ancien que la console, un Firecracker tourne dans un netns `f2essai*` avec un tap, l’hôte n’en voit aucun, et trois pings sur trois reçoivent une réponse ; la ligne `xsave=` dit si 5.4, 5.7 et 5.9 pourront passer ici ; `non` veut dire qu’il faudra 5.1 à 5.4 et 5.7 ailleurs avant l’étape 6.

La VM de la tâche tourne encore. Lance la preuve depuis ton clone de fire2, après `source ../fire2-roadmap/outils/f2.sh` avec `FIRE2_HOTE` réglé sur ta machine KVM.

- [ ] La prédiction est écrite avant le lancement de la VM
- [ ] Firecracker tourne dans un netns nommé f2essai
- [ ] Un tap existe dans ce netns
- [ ] Le netns de l’hôte ne voit aucun tap
- [ ] Trois pings sur trois reçoivent une réponse

<details><summary>Trois indices</summary>

1. Lis la section de la documentation Firecracker sur la préparation de l’hôte (`network-setup.md`) et le manuel d’`ip-netns` : où vit un netns nommé, et que fait `ip netns exec` ?
2. Un tap est une carte réseau dont l’autre bout est un fichier ; Firecracker l’ouvre par son nom, dans le netns du processus qui l’ouvre.
3. Si Firecracker démarre avant que le tap existe, que se passe-t-il, et dans quel ordre dois-tu créer le netns, le tap et le processus ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que verrait une VM compromise si son tap était dans le netns de l’hôte, et pourquoi deux VM peuvent-elles avoir un tap du même nom si chacune a son netns ?

- Dans le netns de l’hôte, la VM aurait un pied dans les interfaces, les routes et les règles de l’hôte.
- Un netns est une pile réseau privée : les noms d’interface n’y existent que localement.
- Un nom de tap identique pour toutes les VM n’est donc possible qu’avec un netns par VM, ce que l’étape 6 doit garantir.

</details>

## 5.2 Un compteur et un test de passerelle dans l’invité

*1 h ; à coder seul ; après 5.1*

L’invité écrit sur sa console, chaque seconde, une ligne `compteur=N passerelle=ok t=SECONDES` où `ok` vient d’un vrai test vers l’adresse du tap, et `ko` quand le tap est coupé ; ces lignes arrivent dans `console-avant.log`.

Sans compteur dans la mémoire de l’invité, rien ne distingue une VM restaurée d’une VM redémarrée. Et sans test depuis l’invité, le réseau restauré n’est vérifié que de l’hôte. L’agent de l’image, PID 1 avec `FIRECRACKER_INIT=agent` (`vm.go:69`), n’écrit rien de tel.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Si ton script d’init se termine, que fait le noyau, et que voit l’hôte du processus Firecracker ?

### Le travail

1. Arrête la VM de la tâche précédente : garde le netns, le tap et `prediction-reseau.md`, et supprime l’ancien `console-avant.log`.
2. Écris dans `prediction-boucle.md`, avant de lancer, ce qui arrive si ton script se termine alors qu’il est PID 1.
3. Copie ton image en `rootfs-essai.ext4` et écris dedans, sans la monter, un script exécutable qui servira d’init (`rootfs/install-agent.sh` montre comment faire avec `debugfs`).
   - Début du script : monte devtmpfs sur `/dev`, sans quoi `/dev/console` n’existe pas, et envoie la sortie vers `/dev/console`.
   - Boucle d’une seconde : incrémente un compteur, teste l’adresse du tap et écris `compteur=N passerelle=ok t=SECONDES`, avec `ko` si le test échoue et `t` valant `date +%s`.
   - `ping` : la base Ubuntu de Firecracker l’installe (`iputils-ping`), mais ton image peut différer ; `debugfs -R 'stat /usr/bin/ping' rootfs-essai.ext4` le dit (non essayé ici).
4. Relance la VM sur la copie, avec `init=` vers ton script à la place de l’agent, mêmes netns, tap et `ip=`, sortie dans un `console-avant.log` neuf, et laisse-la tourner.
5. Pendant qu’elle tourne, mets le tap hors service depuis le netns pendant quelques secondes, puis remets-le. Lance la preuve.

### Où regarder

- [`internal/packages/sandboxmgr/vm.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L69) : `agentInitArgs` : l’agent est PID 1 via `init=`
- [`internal/packages/sandboxmgr/vm.go:54`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L54) : `defaultBootArgs` : les arguments du noyau d’une sandbox
- [`cmd/agent/init_linux.go:115`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L115) : `openConsole` : l’init de fire2 rouvre `/dev/console` lui-même, car devtmpfs n’est pas encore monté à son lancement
- [`rootfs/install-agent.sh:16`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L16) : modifier une copie d’image sans root avec `debugfs`
- [`firecracker resources/rootfs/setup-ubuntu-ci.sh:12`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/resources/rootfs/setup-ubuntu-ci.sh#L12) : les paquets de la base Ubuntu de Firecracker, dont `iputils-ping`

Notions : PID 1 de l’invité.

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
l="$D/console-avant.log"
echo "== prediction"
v=non
[ -s "$D/prediction-boucle.md" ] && [ "$(stat -c %W "$D/prediction-boucle.md")" -lt "$(stat -c %W "$l")" ] && v=oui
echo "prediction_avant_boucle=$v"
echo "== console de l'invite"
a=$(grep -c '^compteur=' "$l")
sleep 3
b=$(grep -c '^compteur=' "$l")
v=non
[ "${b:-0}" -gt "${a:-0}" ] && v=oui
echo "console_avance=$v"
v=non
grep -o '^compteur=[0-9]*' "$l" | cut -d= -f2 | awk 'NR>1 && $1<=p {bad=1} {p=$1} END {exit (bad || NR<3)}' && v=oui
echo "compteur_croit=$v"
echo "passerelle_ok=$(grep -c '^compteur=[0-9]* passerelle=ok' "$l")"
echo "passerelle_ko=$(grep -c '^compteur=[0-9]* passerelle=ko' "$l")"
v=non
grep -o '^compteur=[0-9]* passerelle=[a-z]*' "$l" | awk '{s=($2=="passerelle=ok")?"o":"k"; if (s=="k" && p=="o") vu=1; if (s=="o" && p=="k" && vu) retour=1; p=s} END {exit !retour}' && v=oui
echo "coupure_puis_reprise=$v"
echo "== trois dernieres lignes"
grep '^compteur=' "$l" | tail -n 3
EOF
)"
```

La prédiction précède la console, la console grossit pendant la mesure, le compteur ne fait que croître, au moins trois lignes disent `passerelle=ok` puis au moins une dit `ko` (la coupure du tap) et des lignes `ok` reviennent après elle.

La VM de la tâche tourne depuis quelques secondes et le tap a été coupé puis remis pendant qu’elle tournait.

- [ ] La prédiction est écrite avant la console
- [ ] La console de l’invité avance en direct, sans reculer
- [ ] Le compteur ne fait que croître
- [ ] Le test de passerelle réussit au moins trois fois
- [ ] Le test voit la coupure du tap puis son retour

<details><summary>Trois indices</summary>

1. Regarde `defaultBootArgs`, `agentInitArgs` et `bootArgs` dans `vm.go` : quel programme est PID 1, et que montent l’agent et les arguments du noyau avant que tes commandes s’exécutent ?
2. Que fait un système d’init quand un processus enfant se termine, et que fait le noyau quand son PID 1 se termine ?
3. Aucune ligne dans la console : l’init n’a pas de console, relis `cmd/agent/init_linux.go:115`. Et comment écrire un fichier exécutable dans une image ext4 sans la monter, puis vérifier avec `e2fsck` que la copie reste saine ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le compteur vit-il dans l’invité et non sur l’hôte, et pourquoi la passerelle est-elle testée au lieu d’être écrite d’office ?

- Un compteur en mémoire de l’invité repart de zéro après un redémarrage : c’est ce qui distingue une restauration d’un nouveau boot.
- Le test depuis l’invité traverse la carte virtuelle puis le tap, comme un vrai paquet ; un ping depuis l’hôte ne montre qu’un sens.
- Une valeur écrite d’office ne prouverait rien : elle serait là même si le réseau était coupé.

</details>

## 5.3 Piloter la VM par sa socket, sans fichier de configuration

*1 h 15 ; à coder seul ; après 5.2*

La VM démarre sans `--config-file`, configurée puis lancée par des requêtes sur la socket d’API, avec le même compteur sur la console ; tu as aussi gardé la réponse de Firecracker à une demande de chargement d’état sur une VM démarrée par fichier.

`jailerArgs` passe toujours `--config-file /vm.json` (`jail.go:72`), et la recherche lit dans Firecracker une contrainte sur le moment où un état peut être chargé (lu, jamais exécuté). Sans cet essai, le second mode de lancement des étapes 12 et 13 reste une hypothèse.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Quelle réponse attends-tu d’une VM démarrée par fichier de configuration quand on lui demande de charger un état ? Écris le code et la phrase avant de tester.

### Le travail

1. Écris `prediction-socket.md` : quel code HTTP et quel message attends-tu d’une VM déjà démarrée par fichier à qui on demande de charger un état, et pourquoi.
2. Relance la VM de 5.2 avec son fichier de configuration et une socket d’API sous `/var/tmp/f2-essai`, demande-lui par cette socket de charger un état (un fichier vide suffit, il n’existe pas encore de vrai état), enregistre la réponse brute, code HTTP compris (garde les en-têtes de la réponse), dans `refus-config-file.txt`, puis arrête-la.
3. Lance Firecracker dans le même netns avec seulement `--api-sock` sous `/var/tmp/f2-essai` et sa sortie dans `console-socket.log`. La VM est alors vide.
4. Configure-la uniquement par la socket, avec les mêmes ressources que ton fichier de configuration (noyau et arguments avec les mêmes `ip=` et `init=`, disque, taille, carte réseau sur le même tap), d’après `firecracker.yaml`, jusqu’à ce que le compteur apparaisse dans `console-socket.log`.
5. Vérifie que le compteur et la passerelle apparaissent dans `console-socket.log` et laisse la VM tourner : la tâche suivante la fige. Garde dans ton dossier d’essai le script ou la liste de commandes qui a marché : `demo.sh` de 5.9 les reprend.

### Où regarder

- [`internal/packages/shim/jail.go:72`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72) : `jailerArgs` : `--config-file` toujours présent
- [`internal/packages/shim/server.go:200`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L200) : le lancement sans jailer (tests) : `--api-sock` et `--config-file`
- [`internal/packages/runtime/client.go:204`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L204) : `VMConfig` : les ressources qu’un fichier de configuration pose aujourd’hui
- [`firecracker src/firecracker/swagger/firecracker.yaml:1`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/firecracker/swagger/firecracker.yaml#L1) : la description de l’API : ressources et actions
- [`firecracker docs/snapshotting/snapshot-support.md:195`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L195) : l’API des snapshots, avec les prérequis de chaque action

Notions : Socket d’API de Firecracker.

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
echo "== reponse d'une VM lancee avec un fichier de configuration"
v=non
[ -s "$D/prediction-socket.md" ] && [ -s "$D/refus-config-file.txt" ] && [ "$(stat -c %W "$D/prediction-socket.md")" -lt "$(stat -c %W "$D/refus-config-file.txt")" ] && v=oui
echo "prediction_avant_refus=$v"
v=non
[ -s "$D/refus-config-file.txt" ] && grep -qE '^HTTP/[0-9.]+ 400' "$D/refus-config-file.txt" && grep -qi 'not supported after' "$D/refus-config-file.txt" && v=oui
echo "refus_vu=$v"
echo "== VM lancee sans fichier de configuration"
pid=
for p in $(pgrep firecracker); do
  tr '\0' ' ' < /proc/$p/cmdline | grep -q 'f2-essai' && pid=$p
done
echo "vm_pid=${pid:-aucun}"
v=non
if [ -n "$pid" ]; then
  c=$(tr '\0' ' ' < /proc/$pid/cmdline)
  echo "$c" | grep -q -- '--config-file' || { echo "$c" | grep -q -- '--api-sock' && v=oui; }
fi
echo "sans_fichier_de_config=$v"
l="$D/console-socket.log"
a=$(grep -c '^compteur=' "$l")
sleep 3
b=$(grep -c '^compteur=' "$l")
v=non
[ "${b:-0}" -gt "${a:-0}" ] && grep -o '^compteur=[0-9]*' "$l" | cut -d= -f2 | awk 'NR>1 && $1<=p {bad=1} {p=$1} END {exit (bad || NR<3)}' && v=oui
echo "compteur_vivant=$v"
echo "passerelle_ok=$(grep -c '^compteur=[0-9]* passerelle=ok' "$l")"
EOF
)"
```

La réponse gardée contient le refus de Firecracker (HTTP 400, message « not supported after starting the microVM »), le processus en cours n’a pas `--config-file` dans sa ligne de commande, et son compteur avance en direct.

La VM sans fichier de configuration tourne, et `refus-config-file.txt` existe.

- [ ] La prédiction est écrite avant la réponse de Firecracker
- [ ] Une VM démarrée par fichier a refusé le chargement
- [ ] La VM en cours n’a pas de fichier de configuration
- [ ] Son compteur avance en direct, sans reculer
- [ ] La passerelle répond depuis l’invité

<details><summary>Trois indices</summary>

1. Ouvre `firecracker.yaml` de la version installée : quelles ressources et quelles actions l’API décrit-elle ?
2. Dans quel état est une VM lancée sans `--config-file` quand elle lit ta première requête, et que doit-elle recevoir pour tourner ?
3. Relis `snapshot-support.md` à la section de l’API : quelles conditions de la VM chaque action pose-t-elle ? Et dans quel état est une VM lancée avec `--config-file`, quel message le dit ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un chargement d’état est-il impossible sur une VM déjà démarrée, et qu’est-ce que cela change à la façon dont le shim de fire2 lance Firecracker ?

- Firecracker refuse la demande et son message dit à quel moment l’opération est permise : une VM déjà démarrée n’est pas dans ce cas.
- Avec un fichier de configuration, Firecracker construit et démarre la VM avant de lire la première requête.
- Le shim passe toujours ce fichier, donc les étapes 12 et 13 ont besoin d’un second mode de lancement et d’un client de l’API dans le shim.

</details>

## 5.4 Geler, tuer, restaurer et voir le compteur continuer

*2 h ; à coder seul ; après 5.3*

La VM de la tâche précédente est figée dans deux fichiers sous `/var/tmp/f2-essai/gel`, son processus est tué, un processus neuf la restaure, et sa console continue le compteur et la passerelle ; tes prédictions étaient écrites avant.

`state.go:54` traduit l’état `Paused` de Firecracker, mais rien dans fire2 ne le produit. Les étapes 12 à 14 reposent sur des tailles, une durée et un comportement de l’invité que la recherche n’a pas pu mesurer (pas de `/dev/kvm`).

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Si tu restaures l’état 60 s après l’avoir pris, l’horloge de l’invité aura-t-elle 60 s de retard ? Et que vaudra le premier `compteur=` de la nouvelle console par rapport au dernier de l’ancienne ? Sans `xsave` dans `/proc/cpuinfo`, la question devient : le snapshot se prend-il, et que répond la restauration ?

### Le travail

1. Avant toute action, écris `prediction-gel.md` avec tes prévisions sur le gel et la restauration.
   - Tailles : celle du fichier mémoire et celle du fichier d’état, pour 256 Mio.
   - Durée : entre la demande et les fichiers écrits.
   - Console : ce qu’elle montre juste après la restauration, et la valeur de `t` de l’invité par rapport à l’heure de l’hôte 60 s plus tard.
   - Disque : ce qu’il devient entre le gel et la restauration, et ce que l’invité verra.
   - Sans `xsave` (`grep -c -w xsave /proc/cpuinfo` rend 0) : écris aussi que le snapshot se prend mais que la restauration échoue, d’après le code du noyau (`kvm_vcpu_ioctl_x86_set_xcrs`) et de Firecracker (`restore_state`) (lu, non essayé).
2. Écris le pid de ton Firecracker dans `pid-avant`, puis obtiens de lui un état figé dans `/var/tmp/f2-essai/gel`, un dossier qui ne contient que ces deux fichiers. Relève `ls -l` et `du` dans `mesures.txt`. La tâche 5.7 restaure plusieurs fois : note dans `mesures.txt` ce que tu fais du disque pour cela, et pourquoi.
3. Tue le processus et regarde ce qui reste : processus, socket d’API, tap, netns (`ip -n f2essai-a link`).
4. Lance un Firecracker neuf dans le même netns, sans fichier de configuration, sortie dans `console-apres.log`, écris son pid dans `pid-apres`, fais-lui restaurer l’état figé et vérifie qu’elle tourne.
5. Note dans `mesures.txt` ce que la console montre juste après, compare à `prediction-gel.md` et écris au moins un écart ; lance la preuve avec la VM restaurée vivante.

### Où regarder

- [`internal/packages/runtime/state.go:54`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L54) : `Paused` est lu et traduit, mais rien ne le produit
- [`firecracker docs/snapshotting/snapshot-support.md:195`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L195) : l’API des snapshots, avec les prérequis de chaque action
- [`firecracker docs/snapshotting/snapshot-support.md:145`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md#L145) : ce qu’un snapshot garantit et ne garantit pas
- [`firecracker src/vmm/src/arch/x86_64/vcpu.rs:967`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/arch/x86_64/vcpu.rs#L967) : la restauration d’un vCPU rend les registres XCR sans condition
- [`linux arch/x86/kvm/x86.c:5325 (v6.1)`](https://github.com/torvalds/linux/blob/v6.1/arch/x86/kvm/x86.c#L5325) : sans `xsave` sur le processeur de l’hôte, ce réglage des registres XCR rend `-EINVAL`

Notions : Snapshot Firecracker, VM en pause.

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
echo "== prediction"
v=non
t=$(find "$D/gel" -type f -exec stat -c %W {} + 2>/dev/null | sort -n | head -n 1)
[ -s "$D/prediction-gel.md" ] && [ -n "$t" ] && [ "$(stat -c %W "$D/prediction-gel.md")" -lt "$t" ] && v=oui
echo "prediction_avant_gel=$v"
echo "== fichiers de l'etat fige"
echo "gel_memoire_octets=$(find "$D/gel" -type f -printf '%s\n' 2>/dev/null | sort -n | tail -n 1)"
echo "gel_etat_octets=$(find "$D/gel" -type f -printf '%s\n' 2>/dev/null | sort -n | head -n 1)"
echo "== compteur de part et d'autre"
n1=$(grep -o '^compteur=[0-9]*' "$D/console-socket.log" | tail -n 1 | cut -d= -f2)
n2=$(grep -o '^compteur=[0-9]*' "$D/console-apres.log" | head -n 1 | cut -d= -f2)
echo "compteur_avant=${n1:-0}"
echo "compteur_apres=${n2:-0}"
a=$(cat "$D/pid-avant" 2>/dev/null)
b=$(cat "$D/pid-apres" 2>/dev/null)
v=non
cl=$(tr '\0' ' ' < /proc/${b:-0}/cmdline 2>/dev/null)
nsb=$(ip netns identify "${b:-0}" 2>/dev/null)
g=$(find "$D/gel" -type f -exec stat -c %W {} + 2>/dev/null | sort -n | tail -n 1)
w=$(stat -c %W "$D/console-apres.log" 2>/dev/null)
if [ -n "$a" ] && [ -n "$b" ] && [ "$a" != "$b" ] && ! kill -0 "$a" 2>/dev/null && kill -0 "$b" 2>/dev/null \
   && echo "$cl" | grep -q -- '--api-sock' && ! echo "$cl" | grep -q -- '--config-file' && echo "$nsb" | grep -q '^f2essai' \
   && [ "${w:-0}" -ge "${g:-1}" ] \
   && [ "${n1:-0}" -gt 5 ] && [ "${n2:-0}" -ge $((${n1:-0} - 2)) ] && [ "${n2:-0}" -le $((${n1:-0} + 60)) ]; then v=oui; fi
echo "reprise_sans_repartir=$v"
echo "passerelle_apres=$(grep -c '^compteur=[0-9]* passerelle=ok' "$D/console-apres.log")"
EOF
)"
```

La prédiction précède les fichiers, l’état figé tient en deux fichiers, l’ancien processus est mort, le nouveau vit, et le compteur reprend près de là où l’ancien s’est arrêté.

La VM restaurée tourne, `prediction-gel.md` est écrite, et `pid-avant` et `pid-apres` contiennent les deux pids. Sans `xsave`, la restauration échoue d’après le code (non essayé) : garde le message de Firecracker, cette preuve ne passera pas sur cette machine, refais 5.1 à 5.4 sur une machine qui en a.

- [ ] La prédiction est écrite avant l’état figé
- [ ] Le fichier mémoire a la taille que tu avais prédite
- [ ] Le fichier d’état est le plus petit des deux
- [ ] Un autre processus a repris le compteur sans repartir de zéro
- [ ] La passerelle répond depuis l’invité restauré

<details><summary>Trois indices</summary>

1. Lis `snapshot-support.md` de Firecracker avant de taper quoi que ce soit : l’API, la création et le chargement donnent les états, les prérequis et les effets de chaque action.
2. Quels fichiers la doc dit-elle que l’action produit, et qu’est-ce qui n’y est pas ?
3. Qu’est-ce que le processus neuf doit retrouver pour restaurer (fichiers, socket, tap, netns) ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Qu’est-ce qui rendrait les deux fichiers incohérents entre eux, que contiennent-ils, et que peut-il arriver au disque entre le gel et la restauration ?

- La mémoire de l’invité et l’état de la VM décrivent un même instant : si l’un des deux vient d’un autre instant, l’invité repart dans un état qui n’a jamais existé.
- Le fichier mémoire a la taille de la RAM de l’invité, le fichier d’état est petit ; le disque n’y est pas, seulement son chemin.
- Un disque qui change entre le gel et la restauration n’est pas détecté : l’invité garde son cache de pages, d’où la cohérence disque et mémoire de l’étape 12.

</details>

## 5.5 Lancer la VM par le jailer, dans un netns nommé

*1 h 30 ; à coder seul ; après 5.2*

Une VM se lance par le jailer, sous un uid sans droits, depuis un netns neuf, dans le netns nommé `f2essai-j` que le jailer rejoint par `--netns` ; son tap appartient à cet uid, le netns de la VM est bien celui du nom, et une VM lancée sans `--netns` n’a que `lo`.

Le schéma de l’étape 6 crée le netns avant le jailer et le lui passe par `--netns`, alors que le shim garde `CLONE_NEWNET` (`server.go:198`) et que Firecracker tourne sous un uid sans capacité (`ARCHITECTURE.md:33`). D’après le code du jailer (`env.rs:665`), il rejoint le netns nommé avant de changer d’uid, et le netns neuf devrait disparaître sans reste, mais rien n’a tourné : s’il fuit, retirer `CLONE_NEWNET` devient la bonne voie. Le tap root et le Firecracker root de 5.1 ne disent rien de ce cas (non essayé).

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Le jailer lancé dans un netns neuf rejoint-il `f2essai-j`, et le tap d’un autre uid que root s’ouvre-t-il quand Firecracker a perdu ses privilèges ? Écris ce que tu attends avant de lancer.

### Le travail

1. Écris `prediction-jailer.md` avant tout lancement : le jailer lancé dans un netns neuf peut-il rejoindre `f2essai-j` avec `--netns`, dans quel netns se trouve ensuite Firecracker, qui doit posséder le tap, et quelles interfaces voit une VM lancée sans `--netns`.
2. Crée le netns `f2essai-j` et un tap persistant dedans, avec le même nom et les mêmes adresses qu’en 5.1, et le propriétaire que ta prédiction a retenu (l’uid de la VM est décrit dans `docs/ARCHITECTURE.md:33`, ainsi que sa plage). Relis `ip -n f2essai-j -d link`. Si le propriétaire est faux, la VM échoue au lancement : le message de Firecracker suffit comme indice.
3. Prépare sous `/var/tmp/f2-essai/jail` le chroot du jailer : le noyau, une copie de `rootfs-essai.ext4` de 5.2 et un fichier de configuration dont les chemins sont ceux vus depuis le chroot. Donne ce qui doit l’être à l’uid de la VM (`docs/jailer.md` dit où le jailer construit le chroot).
4. Lance le jailer (`FIRE2_JAILER_BIN`, `/usr/local/bin/jailer` par défaut, ou ton script de lancement de 1.8, décrit en 4.3, si ton CPU n’a pas `xsave` (il fait `exec` sur le vrai jailer du rôle)) avec le binaire Firecracker de 5.1, l’uid et le gid, `--chroot-base-dir` sous `/var/tmp/f2-essai/jail` et `--netns /run/netns/f2essai-j`. Lance-le lui-même dans un netns neuf, comme le shim, sortie dans `console-jailer.log`, et laisse la VM tourner.
5. Compare le netns du processus Firecracker (`/proc/<pid>/ns/net`) à celui du fichier `/run/netns/f2essai-j`, puis liste les interfaces vues depuis le processus (`nsenter -t <pid> -n`). Relance ensuite la VM sous un autre uid, une autre base de chroot et un autre identifiant, sans `--netns` et sans carte réseau, écris son pid dans `pid-sans-netns` et laisse-la tourner. Lance la preuve.

### Où regarder

- [`firecracker docs/jailer.md:77`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md#L77) : `--netns` : le chemin d’un netns nommé que le jailer rejoint
- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le shim lance le jailer dans un `CLONE_NEWNET` : le netns anonyme qui ne contient que `lo`
- [`docs/ARCHITECTURE.md:33`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L33) : l’identité d’une VM : un uid par VM, sans capacité
- [`docs/ARCHITECTURE.md:90`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L90) : le script de lancement d’un hôte sans `xsave` : il doit faire `exec`
- [`firecracker src/jailer/src/env.rs:665`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L665) : le jailer rejoint le netns nommé avant les limites, le cgroup et le chroot

Notions : Jailer, Interface tap, Espace réseau (netns).

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
ns=f2essai-j
echo "== prediction"
v=non
[ -s "$D/prediction-jailer.md" ] && [ -s "$D/console-jailer.log" ] && [ "$(stat -c %W "$D/prediction-jailer.md")" -lt "$(stat -c %W "$D/console-jailer.log")" ] && v=oui
echo "prediction_avant_jailer=$v"
echo "== processus de la VM"
pid=
for p in $(ip netns pids "$ns" 2>/dev/null); do
  [ "$(ps -o comm= -p "$p")" = firecracker ] && pid=$p
done
echo "vm_pid=${pid:-aucun}"
uid=$(ps -o uid= -p "${pid:-0}" 2>/dev/null | tr -d ' ')
echo "vm_uid=${uid:-0}"
racine=$(readlink "/proc/${pid:-0}/root" 2>/dev/null)
tap=$(ip -n "$ns" -d -o link show 2>/dev/null | awk -F': ' '/tun type tap/ {print $2; exit}')
own=$(ip netns exec "$ns" cat "/sys/class/net/$tap/owner" 2>/dev/null)
echo "tap_proprietaire=${own:-aucun}"
v=non
case "$racine" in "$D"/jail/*) [ -n "$pid" ] && [ "${uid:-0}" -gt 0 ] && [ -n "$tap" ] && [ "$own" = "$uid" ] && v=oui ;; esac
echo "vm_jailee_sans_droits=$v"
echo "== netns de la VM"
a=$(stat -L -c %i "/proc/${pid:-0}/ns/net" 2>/dev/null)
b=$(stat -L -c %i "/run/netns/$ns" 2>/dev/null)
c=$(nsenter -t "${pid:-0}" -n ip -d -o link show 2>/dev/null | grep -c 'tun type tap')
h=$(ip -d -o link show | grep -c 'tun type tap')
echo "netns_de_la_vm=${a:-aucun}"
echo "netns_du_nom=${b:-aucun}"
echo "tap_vus_par_la_vm=${c:-0}"
echo "tap_dans_hote=${h:-0}"
v=non
[ -n "$a" ] && [ "$a" = "$b" ] && [ "${c:-0}" -ge 1 ] && [ "${h:-0}" -eq 0 ] && v=oui
echo "netns_nomme_rejoint=$v"
echo "== ping depuis le netns"
gi=$(grep -o 'ipaddr=[0-9.]*' "$D/console-jailer.log" | tail -n 1 | cut -d= -f2)
r=$(ip netns exec "$ns" ping -c 3 -W 2 "$gi" 2>/dev/null | sed -n 's/.* \([0-9]*\) received.*/\1/p')
echo "ping_recus=${r:-0}"
echo "== sans --netns"
p=$(cat "$D/pid-sans-netns" 2>/dev/null)
i=$(nsenter -t "${p:-0}" -n ip -o link show 2>/dev/null | awk -F': ' '{sub(/@.*/, "", $2); print $2}' | paste -sd, -)
[ -n "$p" ] && [ "$(readlink "/proc/$p/ns/net")" = "$(readlink /proc/1/ns/net)" ] && i="netns_de_l_hote:$i"
echo "sans_netns_interfaces=${i:-aucune}"
v=non
[ "$i" = lo ] && v=oui
echo "sans_netns_ok=$v"
EOF
)"
```

La prédiction précède la console, un Firecracker tourne dans le netns `f2essai-j` avec un uid sans droits et une racine sous `/var/tmp/f2-essai/jail`, le tap appartient à cet uid, le netns de la VM a le numéro de celui du nom, trois pings sur trois reçoivent une réponse, et la VM sans `--netns` ne voit que `lo`.

La VM lancée par le jailer tourne dans `f2essai-j`, celle sans `--netns` tourne avec son pid dans `pid-sans-netns`, et `prediction-jailer.md` est écrite.

- [ ] La prédiction est écrite avant la console du jailer
- [ ] Firecracker tourne dans le netns nommé, par le jailer, sous un uid sans droits qui possède le tap
- [ ] Le netns de la VM est celui du nom, et son tap se voit des deux côtés
- [ ] Trois pings sur trois reçoivent une réponse
- [ ] Sans `--netns` la VM n’a que `lo`

<details><summary>Trois indices</summary>

1. Lis `docs/jailer.md` (`--netns`, la place du chroot) et `docs/ARCHITECTURE.md:33` (l’uid de chaque VM).
2. Le jailer enchaîne plusieurs opérations avant de lancer Firecracker : qui peut les faire, avec quel uid ?
3. Une fois l’uid changé et le chroot posé, quels fichiers et quel tap Firecracker doit-il pouvoir ouvrir, et à qui appartiennent-ils ? Et comment savoir que deux processus, ou un processus et un fichier de `/run/netns`, sont dans le même netns : que donne `stat -L -c %i` sur `/proc/<pid>/ns/net` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le tap doit-il appartenir à l’uid de la VM, et à quoi sert le netns neuf du shim si le jailer rejoint ensuite un netns nommé ?

- Une fois les privilèges perdus, Firecracker n’ouvre qu’un tap dont il est le propriétaire : un tap de root lui serait refusé.
- Le jailer rejoint le netns avant de changer d’uid et de chroot : c’est lui, encore root, qui fait cette étape.
- Le netns neuf est un garde-fou : sans `--netns`, la VM reste dans un netns vide, sans voir le réseau de l’hôte, et tu l’as vu avec le lancement sans `--netns` (`lo` seul).

</details>

## 5.6 Dix lancements par le jailer sans fuite

*1 h 15 ; à coder seul ; après 5.5*

Dix lancements par le jailer, chacun dans un netns neuf qui rejoint un netns nommé avec son tap, ne laissent derrière eux ni netns, ni montage, ni tap, ni chroot ; tu avais prédit ce qui reste.

Le shim garde un `CLONE_NEWNET` (`server.go:198`) : si ce netns neuf fuit à chaque lancement, il reste un netns par sandbox créée, et retirer `CLONE_NEWNET` devient la bonne voie pour l’étape 6.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Après dix lancements, que reste-t-il du netns neuf créé par le shim, et que reste-t-il du netns nommé ?

### Le travail

1. Écris `/var/tmp/f2-essai/prediction-cycles.md` avant tout : ce qui reste, après dix lancements par le jailer dans un netns neuf, du netns neuf, du netns nommé, des montages et du chroot.
2. Écris `/var/tmp/f2-essai/cycles.sh`, qui fait dix fois : lancer par le jailer, dans un netns neuf, une VM qui rejoint un netns nommé `f2essai-c` (avec son tap, comme en 5.5), attendre la réponse au ping et alors afficher `cycle=N ping=ok` (N de 1 à 10), tuer la VM et attendre sa fin (`kill` puis `wait`), supprimer netns, tap et chroot.
3. Lance la preuve, qui rejoue `cycles.sh`.
4. Arrête ensuite les deux VM de 5.5 et supprime `f2essai-j`. Regarde aussi `ls /var/tmp/f2-essai/jail` : la preuve ne lit ni les tap ni les chroot.

### Où regarder

- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le shim lance le jailer dans un `CLONE_NEWNET` : le netns anonyme qui ne contient que `lo`
- [`firecracker src/jailer/src/env.rs:665`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L665) : le jailer rejoint le netns nommé avant les limites, le cgroup et le chroot

Notions : Espace réseau (netns), Jailer.

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
echo "== prediction"
v=non
[ -s "$D/prediction-cycles.md" ] && [ -s "$D/cycles.sh" ] && [ "$(stat -c %W "$D/prediction-cycles.md")" -lt "$(stat -c %W "$D/cycles.sh")" ] && v=oui
echo "prediction_avant_cycles=$v"
echo "== dix cycles"
n1=$(findmnt -rn -t nsfs | wc -l); u1=$(readlink /proc/[0-9]*/ns/net 2>/dev/null | sort -u | wc -l); r1=$(ip netns list | wc -l)
timeout 400 bash "$D/cycles.sh" > "$D/cycles.txt" 2>&1 < /dev/null
code=$?
n2=$(findmnt -rn -t nsfs | wc -l); u2=$(readlink /proc/[0-9]*/ns/net 2>/dev/null | sort -u | wc -l); r2=$(ip netns list | wc -l)
echo "cycles_code=$code"
echo "cycles_ping_ok=$(grep -c '^cycle=[0-9]* ping=ok' "$D/cycles.txt")"
echo "cycles_montages_en_plus=$((n2 - n1))"
echo "cycles_netns_vivants_en_plus=$((u2 - u1))"
echo "cycles_netns_nommes_en_plus=$((r2 - r1))"
v=non
[ "$code" = 0 ] && [ "$((n2 - n1))" -le 0 ] && [ "$((u2 - u1))" -le 0 ] && [ "$((r2 - r1))" -le 0 ] && v=oui
echo "cycles_propres=$v"
EOF
)"
```

La prédiction précède `cycles.sh`, les dix cycles reçoivent leur réponse au ping et se terminent en 0, et ils ne laissent ni montage de netns, ni netns avec processus, ni netns nommé en plus.

`cycles.sh` existe et `prediction-cycles.md` est écrite avant lui.

- [ ] La prédiction est écrite avant le script des cycles
- [ ] Dix lancements ne laissent aucun netns derrière eux
- [ ] Les dix cycles ont reçu leur réponse au ping

<details><summary>Trois indices</summary>

1. Regarde `/proc/<pid>/ns/net` et `findmnt -t nsfs` : qu’est-ce qui garde un netns en vie ?
2. La notion en jeu est la durée de vie d’un netns : qui la tient, et quand elle s’arrête.
3. Si le nombre monte d’un par cycle, quel processus ou quel montage survit à la mort de la VM ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi compter les montages, les netns avec processus et les netns nommés, et pas seulement `ip netns list` ?

- Un netns anonyme n’a pas de nom : `ip netns list` ne le voit jamais.
- Un netns reste vivant tant qu’un processus ou un montage le tient.
- Un compteur qui monte d’un par cycle dit où chercher : le processus ou le montage.

</details>

## 5.7 Casser deux invariants, sonder l’hôte, écrire la page

*1 h 30 ; à coder seul ; après 5.4, 5.5*

Une restauration témoin passe, deux ruptures volontaires sont observées et notées, et `docs/reseau-invariants.md` énonce les invariants avec ce qui casse quand on en change un, et ce que 5.5 a montré du jailer.

La documentation de Firecracker dit que le tap est restauré par son nom enregistré et que chaque invité garde sa configuration IP (`network-for-clones.md`). L’étape 6 en fait une règle : sans avoir vu ce qui casse quand l’une change, ce reste une phrase de doc.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**Avant de commencer, parie.** Parmi les quatre ruptures, lesquelles font échouer la restauration elle-même, lesquelles la laissent passer mais coupent la passerelle, et lesquelles ne changent rien ?

### Le travail

1. Arrête la VM restaurée de 5.4 (tue son processus) et garde `gel/`, le netns `f2essai-a` et son tap. Avant chaque restauration de cette tâche, remets le disque dans l’état que ta décision de 5.4 prévoit : si une restauration échoue ou se comporte mal sans rapport avec la rupture, regarde d’abord le disque.
2. Écris `/var/tmp/f2-essai/prediction-ruptures.md` avant d’essayer. Quatre ruptures : `tap` (le tap a un autre nom), `netns` (la restauration se fait dans un netns sans le tap), `mac` (la MAC du tap, côté hôte, change, pas celle de l’invité), `ip` (l’adresse du tap, côté hôte, change). Pour chacune : la restauration échoue-t-elle, et sinon le compteur et la passerelle continuent-ils ?
3. Fais d’abord une restauration témoin sans rupture dans `/var/tmp/f2-essai/rupture-temoin/`, console dans `console.log`, 10 s. Elle doit montrer au moins trois lignes `passerelle=ok` : sans cela, aucune rupture ne compte.
4. Fais au moins deux ruptures, dont `tap` ou `netns`, chacune dans `/var/tmp/f2-essai/rupture-NOM/` (NOM vaut `tap`, `netns`, `mac` ou `ip`).
   - Choix : `mac` et `ip` peuvent ne rien changer, alors que la preuve veut qu’une rupture coupe la restauration ou la passerelle.
   - Pour chacune : restaure l’état de 5.4 en ne changeant que cette chose, garde la sortie du processus dans le `console.log` du dossier et laisse tourner 10 s.
   - Passerelle qui revient tard : c’est peut-être le cache ARP, note-le.
   - Ensuite : rétablis l’invariant et supprime la VM.
5. Écris dans ton clone `docs/reseau-invariants.md` (le dossier `docs/` existe ; complète le fichier s’il existe déjà), puis lance la preuve.
   - Quatre lignes `cle: valeur` avec les valeurs de ton essai : `ip_invite`, `ip_passerelle`, `mac_invite` (la MAC de l’invité, vue dans la console) et `nom_du_tap`.
   - `jailer_netns:` ce que 5.5 a montré (netns rejoint, propriétaire du tap).
   - `casse_NOM:` ce que tu as vu, une ligne par rupture faite.
   - Dernière ligne : `non_essaye: un netns par VM, testé par les clones de l'étape 14`.

### Où regarder

- [`firecracker docs/snapshotting/network-for-clones.md:11`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/network-for-clones.md#L11) : ce qui empêche le réseau de revenir tel quel pour des clones
- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le netns anonyme que le schéma de l’étape 6 remplace
- [`internal/packages/shim/jail.go:72`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72) : `--config-file` : ce que les restaurations de cette étape contournent

Notions : Invariant, Adresse MAC, Interface tap.

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
page=$(cat)
cle() { printf '%s\n' "$page" | sed -n "s/^$1: *//p" | head -n 1; }
echo "== temoin"
t=$(grep -c '^compteur=[0-9]* passerelle=ok' "$D/rupture-temoin/console.log" 2>/dev/null)
echo "temoin_ok=${t:-0}"
echo "== page des invariants"
ip=$(cle ip_invite); gw=$(cle ip_passerelle); mac=$(cle mac_invite); tap=$(cle nom_du_tap)
v=non
if [ -n "$ip" ] && [ -n "$gw" ] && [ -n "$mac" ] && [ -n "$tap" ] \
   && grep -qiF "hwaddr=$mac" "$D/console-avant.log" && grep -qE "ipaddr=$ip([^0-9]|$)" "$D/console-avant.log" \
   && grep -qE "gw=$gw([^0-9]|$)" "$D/console-avant.log" && [ -n "$(cle jailer_netns)" ] && ip -n f2essai-a link show "$tap" >/dev/null 2>&1; then v=oui; fi
echo "page_coherente=$v"
echo "== ruptures"
k=0
ch=0
for r in "$D"/rupture-*; do
  [ -d "$r" ] || continue
  nom=${r##*/rupture-}
  [ -n "$(cle "casse_$nom")" ] || continue
  [ -s "$D/prediction-ruptures.md" ] && [ "$(stat -c %W "$r")" -gt "$(stat -c %W "$D/prediction-ruptures.md")" ] || continue
  [ -s "$r/console.log" ] || continue
  g=$(grep -c '^compteur=[0-9]* passerelle=ok' "$r/console.log")
  echo "rupture nom=$nom passerelle_ok=${g:-0}"
  k=$((k + 1))
  [ "${g:-0}" -lt 3 ] && ch=$((ch + 1))
done
echo "ruptures_documentees=$k"
echo "ruptures_qui_changent=$ch"
EOF
)" < docs/reseau-invariants.md
```

La restauration témoin a au moins trois lignes `passerelle=ok`, la page donne les valeurs que la console montre, et au moins deux ruptures sont documentées dont une coupe la passerelle ou la restauration.

`docs/reseau-invariants.md` existe dans ton clone, `rupture-temoin/` et les dossiers `rupture-*` sont dans `/var/tmp/f2-essai`, et le netns `f2essai-a` et son tap existent encore.

- [ ] La restauration témoin, sans rupture, garde la passerelle
- [ ] La page des invariants donne les valeurs que l’invité affiche
- [ ] Au moins deux ruptures sont prédites, essayées et notées
- [ ] Au moins une rupture change le résultat

<details><summary>Trois indices</summary>

1. Relis `network-for-clones.md` de Firecracker (netns, tap, adresses) et ce que dit `snapshot-support.md` de la limite sur la connectivité réseau.
2. Un invariant est une valeur qui doit rester identique pour que l’état restauré reste vrai : l’invité croit toujours à sa configuration d’avant.
3. Pour chaque ligne de ta page : qui la connaît (l’état figé, la mémoire de l’invité, l’hôte), et laquelle peux-tu changer sans que personne ne s’en aperçoive ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’invité garde-t-il la même adresse IP après restauration, et qu’est-ce qui rend le tap « le même » pour Firecracker alors que l’hôte peut avoir plusieurs VM ?

- La configuration IP vit dans la mémoire de l’invité : la mémoire restaurée la ramène telle quelle.
- L’état de la carte réseau contient le nom du tap, la MAC et la MTU ; Firecracker rouvre le tap par ce nom dans le netns du processus qui restaure.
- Même nom de tap pour toutes les VM n’est possible qu’avec un netns par VM : c’est le schéma de l’étape 6, et la raison de chacune de tes lignes `casse_`.

</details>

## 5.8 Sonder l’hôte depuis un netns jetable

*1 h 15 ; après 5.1*

Une sonde sans VM montre qu’un paquet d’un netns jetable atteint l’hôte tant qu’aucune règle ne le jette, et que ce que la table `input` jette est compté ; la ligne `hote_sans_regle:` est dans `docs/reseau-invariants.md`.

Un paquet d’une VM vers une adresse de l’hôte est livré en local sans passer par `forward` : sans règle d’entrée, le gRPC du worker lui est ouvert (lu dans le noyau, paquet réel non essayé).

**Avant de commencer, parie.** Un paquet venu d’un netns jetable vers une adresse de l’hôte est-il livré, et la table qui jette sur `input` le compte-t-elle ?

### Le travail

1. Lis `nft list ruleset` et `iptables -S INPUT` sur l’hôte : s’il jette déjà ce qui entre par une interface neuve (ufw, politique `drop`), note-le dans `prediction-hote.md` et lance la sonde avec l’adresse d’écoute d’une interface qu’il autorise (non essayé ici).
2. Écris `/var/tmp/f2-essai/prediction-hote.md` : un paquet venu d’un netns jetable vers une adresse de l’hôte est-il livré, et que change une table `nft` dont la chaîne `input` jette ce qui entre par le veth ?
3. Écris `/var/tmp/f2-essai/sonde-hote.sh`, qui prend `sans` ou `avec` : il monte le netns `f2essai-p` relié à l’hôte par un veth (`f2essai-ph` côté hôte), lance sur l’hôte un écouteur TCP sur une adresse de l’hôte qui n’est pas celle du veth (celle de `tailscale0` si tu en as une), tente une connexion depuis le netns avec `timeout 3` et imprime `code=` suivi du code de sortie.
4. Avec `avec`, il pose avant une table `f2essai_guard` (`policy accept`, un seul `drop` sur le veth, un compteur) et imprime aussi `compteur=` suivi du compteur. Il efface tout à la fin, même après une erreur (le paquet `nftables` s’il manque).
5. Ajoute dans `docs/reseau-invariants.md` (crée-le s’il n’existe pas) une ligne `hote_sans_regle: ce que la sonde a donné, avec et sans table`. Lance la preuve.

### Où regarder

- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le netns anonyme d’une VM : ce que la sonde imite avec un netns jetable

Notions : nftables (`nft`), Paire veth, Espace réseau (netns).

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
page=$(cat)
cle() { printf '%s\n' "$page" | sed -n "s/^$1: *//p" | head -n 1; }
echo "== sonde de l'hote"
h1=$(nft list tables 2>/dev/null | grep -v f2essai_ | sort | sha256sum)
s=$(timeout 60 bash "$D/sonde-hote.sh" sans 2>&1 < /dev/null | sed -n 's/^code=//p' | tail -n 1)
a=$(timeout 60 bash "$D/sonde-hote.sh" avec 2>&1 < /dev/null)
sa=$(printf '%s\n' "$a" | sed -n 's/^code=//p' | tail -n 1)
ca=$(printf '%s\n' "$a" | sed -n 's/^compteur=//p' | tail -n 1)
h2=$(nft list tables 2>/dev/null | grep -v f2essai_ | sort | sha256sum)
reste=$(( $(ip netns list | grep -c '^f2essai-p') + $(ip -o link | grep -c 'f2essai-p') + $(nft list tables 2>/dev/null | grep -c f2essai_guard) ))
echo "sonde_sans_table_code=${s:-aucun}"
echo "sonde_avec_table_code=${sa:-aucun}"
echo "sonde_avec_table_compteur=${ca:-0}"
echo "sonde_reste=$reste"
v=non
[ "$s" = 0 ] && [ -n "$sa" ] && [ "$sa" != 0 ] && [ "${ca:-0}" -ge 1 ] && [ "$h1" = "$h2" ] && [ "$reste" -eq 0 ] && [ -n "$(cle hote_sans_regle)" ] && v=oui
echo "sonde_hote_ok=$v"
EOF
)" < docs/reseau-invariants.md
```

La sonde réussit sans règle, échoue avec la table en comptant le paquet, ne change pas les autres tables de l’hôte et ne laisse rien.

`sonde-hote.sh` est dans `/var/tmp/f2-essai` et `docs/reseau-invariants.md` a sa ligne `hote_sans_regle:`.

- [ ] Sans règle, la connexion du netns jetable atteint l’hôte
- [ ] La table `input` jette le paquet et le compte
- [ ] La sonde ne change pas les autres tables, rien ne traîne, la ligne est dans la page

<details><summary>Trois indices</summary>

1. Relis `recherche/32-firecracker-securite-prod.md` §6.5, point 1 : pourquoi ce paquet ne passe-t-il pas par `forward` ?
2. La notion en jeu est le point du chemin où chaque chaîne `nft` se branche : `input` pour ce qui est livré à l’hôte, `forward` pour ce qui le traverse.
3. Pour ton compteur : sur quelle interface d’entrée la règle `drop` doit-elle porter pour ne rien casser d’autre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le paquet d’un netns jetable atteint-il l’hôte sans passer par la chaîne `forward`, et que protège la chaîne `input` ?

- Une adresse de l’hôte est locale : le paquet est livré à l’hôte lui-même, il n’est pas routé vers une autre machine.
- `forward` ne concerne que ce que l’hôte route pour d’autres : une règle qui n’y est que n’arrête pas ce paquet.
- `input` voit ce qui est livré à l’hôte : c’est là que les services du worker (gRPC) se protègent.

</details>

## 5.9 Rejouer le gel et la restauration en une commande

*1 h 15 ; démo de l’étape ; à coder seul ; après 5.7, 5.8, 5.6*

`demo.sh` rejoue le gel, le kill et la restauration de bout en bout dans un netns `f2essai-demo`, puis nettoie, et les valeurs de la page des invariants sont celles que sa console montre.

Un essai fait à la main ne se rejoue pas : l’étape 6 a besoin d’une référence qu’on relance en une commande, et d’une preuve qu’il ne reste ni VM, ni tap, ni netns.

> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.

**La démo.** Sur la machine KVM, une seule commande boote une VM, fige son état, tue le processus et le restaure : le compteur de l’invité reprend où il s’était arrêté et l’hôte pingue l’invité. La page des invariants donne les valeurs que la console montre, et il ne reste ni VM, ni tap, ni netns.

### Le travail

1. Nettoie ce qui reste des tâches précédentes : VM (celle de `f2essai-j` et celle sans `--netns` comprises), netns `f2essai-a`, `f2essai-j`, `f2essai-c` et `f2essai-p`, taps, veth.
2. Écris `/var/tmp/f2-essai/demo.sh` à partir de ce que tu as lancé à la main : dans un netns `f2essai-demo`, il lance la VM par socket, attend quelques lignes de compteur, fige, tue, restaure, pingue l’invité depuis le netns (sortie brute dans `demo/ping-apres.txt`), garde les consoles dans `demo/avant.log` et `demo/apres.log`, puis supprime VM, tap et netns.
3. Garde une copie de `demo.sh` dans ton clone, sous `docs/essai-snapshot/demo.sh`.
4. Lance la preuve : elle exécute `demo.sh` elle-même.

### Où regarder

- [`internal/packages/shim/jail.go:72`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L72) : `--config-file` : ce que la démo contourne
- [`internal/packages/runtime/state.go:54`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/state.go#L54) : `Paused` est lu et traduit, mais rien ne le produit

Notions : Snapshot Firecracker.

### La preuve

```bash
f2h "$(cat <<'EOF'
D=/var/tmp/f2-essai
page=$(cat)
cle() { printf '%s\n' "$page" | sed -n "s/^$1: *//p" | head -n 1; }
echo "== demo rejouee"
rm -rf "$D/demo"
mkdir -p "$D/demo"
timeout 240 bash "$D/demo.sh" > "$D/demo/sortie.txt" 2>&1
code=$?
echo "demo_code=$code"
n1=$(grep -o '^compteur=[0-9]*' "$D/demo/avant.log" | tail -n 1 | cut -d= -f2)
n2=$(grep -o '^compteur=[0-9]*' "$D/demo/apres.log" | head -n 1 | cut -d= -f2)
echo "compteur_avant=${n1:-0}"
echo "compteur_apres=${n2:-0}"
p=$(sed -n 's/.* \([0-9]*\) received.*/\1/p' "$D/demo/ping-apres.txt" 2>/dev/null | head -n 1)
echo "ping_apres_recus=${p:-0}"
v=non
[ "$code" = 0 ] && [ "${n1:-0}" -gt 5 ] && [ "${n2:-0}" -ge $((${n1:-0} - 2)) ] && [ "${n2:-0}" -le $((${n1:-0} + 60)) ] && [ "${p:-0}" -ge 3 ] && v=oui
echo "demo_ok=$v"
echo "== page des invariants"
ip=$(cle ip_invite); gw=$(cle ip_passerelle); mac=$(cle mac_invite)
v=non
if [ -n "$ip" ] && [ -n "$gw" ] && [ -n "$mac" ] && [ -n "$(cle nom_du_tap)" ] \
   && grep -qiF "hwaddr=$mac" "$D/demo/avant.log" && grep -qE "ipaddr=$ip([^0-9]|$)" "$D/demo/avant.log" \
   && grep -qE "gw=$gw([^0-9]|$)" "$D/demo/avant.log" && grep -qF "PING $ip " "$D/demo/ping-apres.txt"; then v=oui; fi
echo "page_coherente=$v"
echo "== ce qui reste"
n=$(ip netns list | grep -c '^f2essai')
for p in $(pgrep firecracker); do
  tr '\0' ' ' < /proc/$p/cmdline | grep -q 'f2-essai' && n=$((n + 1))
  case "$(readlink /proc/$p/root)" in "$D"/*) n=$((n + 1)) ;; esac
done
echo "reste=$n"
EOF
)" < docs/reseau-invariants.md
```

`demo.sh` se termine sans erreur, le compteur reprend après la restauration et trois pings répondent, la page donne les valeurs que la console de la démo montre, et rien ne reste.

`docs/reseau-invariants.md` existe dans ton clone et `/var/tmp/f2-essai/demo.sh` aussi. La preuve lance `demo.sh` elle-même.

- [ ] La démo gèle, tue, restaure, et le compteur continue
- [ ] La page des invariants donne les valeurs que l’invité affiche
- [ ] Il ne reste ni VM, ni netns de l’essai

<details><summary>Trois indices</summary>

1. Reprends tes commandes de 5.2 à 5.7 dans l’ordre où tu les as tapées : `history` sur la machine KVM les a.
2. Un script de démo doit être rejouable : un nom de netns ou de tap déjà pris est la première cause d’échec au second lancement.
3. Qu’est-ce qui doit être supprimé, dans quel ordre, pour que `ip netns list` et `pgrep firecracker` soient vides ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `demo.sh` doit-il tout supprimer à la fin, et que garantit la page des invariants à celui qui écrira le schéma de l’étape 6 ?

- Une démo qui laisse un netns ou un tap rend la suivante incomparable : un nom déjà pris fausse l’essai.
- La page donne les valeurs que l’invité croit, relevées sur sa console : ce sont elles que le schéma de l’étape 6 doit fournir à chaque restauration.
- Un seul netns de démo suffit ici : `un netns par VM` reste à tester avec les clones de l’étape 14.

</details>

## Les mots de cette étape

- **Adresse MAC** : L’adresse matérielle d’une carte réseau, sur 6 octets. Les machines d’un même lien la retiennent dans un cache (ARP) avec l’adresse IP correspondante.
- **Argument `ip=` du noyau** : Une option de la ligne de commande du noyau invité qui fixe l’adresse, la passerelle et le masque avant le premier processus, sans outil dans l’image. Le noyau doit avoir été compilé avec cette fonction (`IP_PNP`).
- **Espace réseau (netns)** : Une pile réseau privée : ses propres interfaces, routes et règles. Un processus placé dedans ne voit rien de celles de l’hôte, et deux netns peuvent avoir chacun une interface du même nom et la même adresse. Nommé, il vit dans `/run/netns/<nom>` et reste là sans processus, jusqu’à ce qu’on le supprime. fire2 en donne un à chaque VM. ([source](https://man7.org/linux/man-pages/man7/network_namespaces.7.html))
- **Interface tap** : Une interface réseau virtuelle de l’hôte dont l’autre bout est un fichier ouvert par un programme : ici Firecracker, qui y lit et y écrit les trames de la carte de la VM. Créée persistante, elle survit à la fermeture du fichier jusqu’à ce qu’on la supprime, et seul son propriétaire (uid et gid) peut l’ouvrir sans être root. ([source](https://docs.kernel.org/networking/tuntap.html))
- **Invariant** : Une valeur qui doit rester identique pour que l’état restauré reste vrai. Ici : ce que l’invité croit de son réseau, et ce que l’hôte doit lui présenter.
- **Jailer** : Programme de Firecracker qui enferme chaque VM avant de lancer Firecracker : il rejoint un netns si on lui en donne un (`--netns <chemin>`), construit un chroot, change d’uid, crée de nouveaux espaces de noms et un cgroup. Il doit donc démarrer en root. Un worker de fire2 refuse de démarrer sans lui. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md))
- **nftables (`nft`)** : Le pare-feu du noyau Linux, piloté par la commande `nft`. Ses règles vivent dans des chaînes, rangées dans des tables, et chaque chaîne de base s’accroche à un point du chemin d’un paquet (`input` pour ce qui est livré à l’hôte lui-même). Une chaîne en `policy accept` laisse passer ce qu’aucune règle `drop` ne jette. ([source](https://wiki.nftables.org/wiki-nftables/index.php/Quick_reference-nftables_in_10_minutes))
- **Paire veth** : Une paire veth est un câble virtuel : deux interfaces reliées, ce qui entre par l’une sort par l’autre. On met un bout dans un netns et l’autre sur l’hôte. Supprimer un bout supprime l’autre. ([source](https://man7.org/linux/man-pages/man4/veth.4.html))
- **PID 1 de l’invité** : Le premier programme que le noyau invité lance, choisi par `init=`.
- **Snapshot Firecracker** : Deux fichiers : l’état de la VM (processeur, périphériques) et la mémoire de l’invité. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/snapshotting/snapshot-support.md))
- **Socket d’API de Firecracker** : Firecracker écoute des requêtes HTTP sur une socket Unix (`--api-sock`). Elle remplace le fichier de configuration pour poser les ressources d’une VM.
- **VM en pause** : Les vCPU (les processeurs virtuels) sont arrêtés et les périphériques n’avancent plus. Ce n’est pas l’état PAUSED de fire2, qui n’est produit par rien aujourd’hui.
