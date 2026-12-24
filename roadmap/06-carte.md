<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 6. Une carte réseau, tout refusé

[Feuille de route](../ROADMAP.md#étape-6-une-carte-réseau-tout-refusé) · [avant : 5. Un snapshot à la main](05-essai.md) · [après : 7. Sortir sur Internet](07-sortie.md)

Aujourd’hui une VM n’a pas de carte réseau : le shim lui donne un netns anonyme qui ne contient que `lo` (`internal/packages/shim/server.go:198`) et `vm.json` ne décrit aucune interface (`internal/packages/runtime/client.go:205`). La carte doit exister avant le premier snapshot gardé, parce qu’un snapshot fige le nom du tap et l’adresse de l’invité et que les périphériques de fire2 sont tous en virtio-mmio (`internal/packages/sandboxmgr/vm.go:49`), sans ajout de carte après le démarrage (recherche 81, non essayé ici). Une carte qui laisserait la VM joindre l’hôte, l’IP Tailscale ou les métadonnées du cloud serait pire que pas de carte : les règles de refus sont donc posées avant que l’interface monte, et rien ne sort vers Internet avant l’étape 7.

**À la fin** : fire2 donne à chaque VM une carte réseau dans son propre netns, avec la même IP, la même MAC et le même nom de tap partout, refuse tout ce qui en sort sauf la réponse de sa passerelle, et ne laisse rien sur l’hôte après la suppression de la VM.

**Si tu t’arrêtes ici** : Si tu t’arrêtes après 6.11, le réseau de chaque VM se crée et se défait tout seul, prouvé par des sondes que des règles jettent, et le schéma est prêt pour l’accès Internet de l’étape 7 : le NAT (traduction d’adresse, avec un SNAT dans le netns) y ajoute des `accept` devant deux règles `drop` de l’hôte.

| Tâche | Durée |
|---|---|
| [6.1 Écrire l’ADR et le plan d’adresses](#61-écrire-ladr-et-le-plan-dadresses) | 1 h 15 |
| [6.2 Créer le netns nommé et le tap](#62-créer-le-netns-nommé-et-le-tap) | 1 h 30 |
| [6.3 Relier le netns à l’hôte par un veth](#63-relier-le-netns-à-lhôte-par-un-veth) | 1 h 15 |
| [6.4 Écrire et poser les règles de refus](#64-écrire-et-poser-les-règles-de-refus) | 1 h 30 |
| [6.5 Monter les liens et voir passer un paquet](#65-monter-les-liens-et-voir-passer-un-paquet) | 1 h 45 |
| [6.6 Passer le netns au jailer et déclarer la carte](#66-passer-le-netns-au-jailer-et-déclarer-la-carte) | 1 h 15 |
| [6.7 Câbler le réseau dans la création d’une VM](#67-câbler-le-réseau-dans-la-création-dune-vm) | 2 h |
| [6.8 Configurer l’interface de l’invité par l’agent](#68-configurer-linterface-de-linvité-par-lagent) | 1 h 30 |
| [6.9 Défaire le réseau à la suppression et au crash](#69-défaire-le-réseau-à-la-suppression-et-au-crash) | 1 h 45 |
| [6.10 Survivre au redémarrage et refuser un hôte mal réglé](#610-survivre-au-redémarrage-et-refuser-un-hôte-mal-réglé) | 1 h 30 |
| [6.11 Deux VM, même IP, tout refusé](#611-deux-vm-même-ip-tout-refusé) | 1 h 30 |

## 6.1 Écrire l’ADR et le plan d’adresses

*1 h 15 ; après 5.5, 5.7*

La page `docs/adr/0001-schema-reseau.md` écrit le schéma, et le paquet `internal/packages/vmnet` en tire une fonction pure, `Ranges.Plan(slot)`, qui rend pour un slot tous les noms et adresses ; un test prouve les invariants sur les 4096 slots.

Le noyau refuse un nom de lien de plus de 15 caractères, et la trousse de preuves ne compte que les liens `veth*` et `tap*` : un nom mal choisi rend une fuite invisible. Sans décision écrite, l’IP, la MAC ou le nom du tap risquent aussi de dépendre du slot, et un snapshot pris dans une VM ne se restaurerait plus dans une autre.

**Avant de commencer, parie.** Combien d’adresses IPv4 faut-il pour 4096 VM avec un /31 chacune, et quel préfixe de plage en découle ?

### Le travail

1. Relis `docs/reseau-invariants.md` (tâche 5.7) et la ligne `jailer_netns` de la tâche 5.5.
   - Machine : 5.7 a été faite sur la « Machine des snapshots » de `docs/mesures/hote.md`. Si ce n’est pas celle de ton worker, commite la page et tire-la ici, ou lance 6.1 là-bas (6.2 et suivantes tournent sans `xsave`).
   - Adresses : celles de la page viennent de ton essai, l’ADR ci-dessous fixe celles de fire2. Seule la règle « identiques dans toute VM » passe telle quelle.
   - Jailer : l’essai de 5.5 lance le jailer dans un netns neuf puis lui passe `--netns`, comme le shim (`internal/packages/shim/server.go:198`). Le shim lui-même n’est essayé qu’en 6.7 ; si 6.7 échoue sur ce point, reviens à l’ADR.
2. Crée `docs/adr/0001-schema-reseau.md` avec six sections : `## Décision`, `## Invariants`, `## Noms et adresses`, `## Ordre de montage`, `## Nettoyage` et `## Hors de cette étape`.
   - Par VM : un netns `fire2-<slot>`, un tap `tap0`, une interface `eth0`, et partout la même IP `172.30.0.2/30` avec la passerelle `172.30.0.1`.
   - MAC : `06:00:AC:1E:00:02` pour l’invité, `02:fc:00:00:00:01` pour la passerelle.
   - Veth : `veth-f2-<slot>` côté hôte, `vpeer` côté netns, un /31 par slot dans `10.200.0.0/19`.
   - Plages : elles se règlent par `FIRE2_NET_GUEST_CIDR` et `FIRE2_NET_VETH_CIDR`.
3. Remplis les autres sections de l’ADR : montage, nettoyage, décision, invariants et hors périmètre.
   - `## Ordre de montage` : netns, tap, veth, règles, liens montés, jailer avec `--netns`, VM. Une interface montée avant ses règles est un trou.
   - `## Nettoyage` : l’ordre inverse, avec l’ancre du netns en dernier. Le réseau d’une VM vivante n’est jamais touché au démarrage du worker (`KillMode=process`).
   - `## Décision` : la carte existe toujours. `off` (étape 7) voudra dire « carte présente, tout refusé ».
   - `## Invariants` : IPv6 coupé dans tout le netns, pas seulement dans `forward`. Le SNAT de `172.30.0.2` vers l’adresse de `vpeer` viendra à l’étape 7.
   - `## Hors de cette étape` : sur un hôte cloud dont l’hyperviseur a une adresse publique (Azure : `168.63.129.16`, non vérifié ici), ajoute-la en `/32` à `deny4`. Les VPS visés par fire2 n’en ont pas besoin.
4. Écris d’abord `TestPlanInvariants` dans `internal/packages/vmnet/plan_test.go`. Il échoue, car le paquet n’existe pas.
   - Entrée : `NewRanges("", "")` (plages par défaut de l’ADR ; la fonction s’écrit au pas 5), puis `Ranges.Plan` sur les slots 0 à 4095.
   - Vérifie : IP, MAC et nom du tap invités identiques ; veth hôte tous différents ; aucun nom de lien au-delà de 15 caractères ; chaque /31 dans la plage.
   - Sortie par `t.Logf`, avec des valeurs calculées sur les 4096 plans et jamais écrites en dur : `plan slots=4096 invites_distincts=<n> veth_hote_distincts=<n> plus_long_nom=<n>`. `invites_distincts` compte les identités invitées différentes : 1 attendu.
   - Seconde ligne : `plan gabarit_veth=<plage> slot0=<premier /31> slot4095=<dernier /31>`.
5. Écris dans `plan.go` `NewRanges(guest, veth string) (Ranges, error)` puis `Ranges.Plan(slot int) (Plan, error)`, et le test des plages refusées.
   - `NewRanges` : lit les deux plages (une chaîne vide prend le défaut de l’ADR) et refuse celles qui sont incohérentes.
   - `Plan` : fonction pure, sans appel système, qui refuse un slot hors de la plage.
   - Suite de `vmnet` : `Create(plan, uid)`, `Guard(plan)`, `Up(plan)` et `Setup(plan, uid)` prennent ce `Plan` ; `Delete(slot)` n’a besoin que du slot.
   - `TestPlanRejectsBadRanges` : `NewRanges` refuse une plage de veth trop petite pour 4096 slots, qui chevauche la plage invitée ou qui touche `100.64.0.0/10`, avec un message qui dit laquelle.
   - Sortie par `t.Logf` : `plan plage_refusee=<cause>`, la cause étant lue dans l’erreur de la dernière plage refusée.

### Où regarder

- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : `CLONE_NEWPID | CLONE_NEWNET` : le netns anonyme d’aujourd’hui
- [`internal/packages/sandboxmgr/jailer.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L69) : `FIRE2_JAILER_UID_BASE` : d’où vient le slot
- [`docs/ARCHITECTURE.md:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) : la ligne des namespaces, « network (only lo) »

Notions : ADR, Slot, Espace réseau (netns), Interface tap, Paire veth, SNAT.

### La preuve

```bash
echo "== plan d'adresses sur les 4096 slots"
go test -count=1 -v -run 'TestPlanInvariants|TestPlanRejectsBadRanges' ./internal/packages/vmnet 2>&1 | grep -E '^(---|ok|FAIL|panic)|plan_test'
echo "== decision ecrite"
echo "adr_sections=$(grep -cE '^## (Décision|Invariants|Noms et adresses|Ordre de montage|Nettoyage|Hors de cette étape)$' docs/adr/0001-schema-reseau.md)"
```

Les deux tests passent, le test d’invariants affiche une seule identité invitée pour les 4096 slots et un nom de lien d’au plus 15 caractères, et l’ADR a ses six sections.

Aucune machine KVM n’est nécessaire : ces tests ne créent rien sur le système.

- [ ] les invariants du plan tiennent sur les 4096 slots
- [ ] les plages incohérentes sont refusées
- [ ] une seule identité invitée (IP, MAC, tap) pour tous les slots
- [ ] aucun nom de lien ne dépasse 15 caractères
- [ ] l’ADR a ses sections

<details><summary>Trois indices</summary>

1. Où regarder : le tableau de l’isolation dans `docs/ARCHITECTURE.md` et `internal/packages/sandboxmgr/jailer.go` pour l’UID.
2. La notion : un snapshot enregistre le nom du tap et Firecracker le rouvre par ce nom à la restauration (recherche 31 §8, non essayé ici).
3. Une question : si deux VM avaient chacune leur propre /30 invité, que faudrait-il changer dans un snapshot pour le restaurer dans l’autre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’IP, la MAC et le nom du tap invités sont-ils les mêmes dans toutes les VM, alors que le veth change avec le slot ?

- Un snapshot garde le nom du tap et l’adresse de l’invité : une VM restaurée doit les retrouver tels quels
- Deux netns séparés peuvent porter la même adresse sans conflit : seul le lien vers l’hôte doit être unique
- Le veth est le seul lien que l’hôte voit : son /31 distingue les VM côté hôte

</details>

## 6.2 Créer le netns nommé et le tap

*1 h 30 ; après 6.1*

`vmnet.Create` fait naître `/run/netns/fire2-<slot>` et, dedans, un tap `tap0` persistant qui appartient à l’uid et au gid de la VM, avec la MAC de la passerelle ; `vmnet.Delete` défait tout, et rejouer l’un ou l’autre ne casse rien.

Firecracker tourne sous l’uid de la VM sans aucune capacité : il n’ouvre un tap que si l’uid et le gid du tap sont les siens. La bibliothèque netlink crée un tap d’uid 0 et de gid 0 quand on ne renseigne pas `Owner` et `Group` (recherche 30 §5), et la VM échoue alors au démarrage. Le job de création est rejoué jusqu’à 5 fois (`internal/app/orchestrator.go:53`) : `Create` doit réclamer ce qu’une tentative précédente a laissé.

### Le travail

1. Ajoute `github.com/vishvananda/netlink` et `github.com/vishvananda/netns` à `go.mod` (ni l’un ni l’autre n’y est aujourd’hui). Écris dans l’ADR : netlink pour les liens et les adresses, la commande `nft` pour les règles ; les appels `ip` à la place évitent la dépendance, au prix d’un processus par opération.
2. Écris `TestNetnsTapOwner` d’abord, dans `internal/packages/vmnet/netns_test.go`. Il tourne en root, sans VM.
   - Entrée : l’uid `FIRE2_JAILER_UID_BASE + 7` et le plan du slot 7 (`NewRanges("", "")` puis `Plan(7)`). Il appelle `Create`, puis relit tout sans ta bibliothèque : `ip netns list`, `ip netns exec fire2-7 ip tuntap list`, et les fichiers `owner` et `group` de `/sys/class/net/tap0` lus par `ip netns exec`.
   - Rejeu : il appelle ensuite `Create` puis `Delete` deux fois chacun.
   - Sortie par `t.Logf`, avec des valeurs relues par `ip` et `/sys` : `netns fire2-7 ancre=oui tap0 persistant=oui` (`oui` seulement si la relecture le confirme).
   - Lignes suivantes : `tap0 uid=<n> gid=<n> attendu=<n> mac_passerelle=<mac>`, puis `rejeu create=ok delete=ok delete_deux_fois=ok` (`ok` seulement si l’appel a réussi).
   - Root : le test commence par `needRoot(t)`, une aide à écrire dans `netns_test.go` : `if os.Geteuid() != 0 { t.Skip("needs root") }`, comme `internal/packages/thin/dm_test.go:105`. Sans root, `go test ./...` (1.5) reste vert ; 6.3 à 6.5 reprennent la même aide.
3. `Create(plan, uid)` commence par `Delete` du même slot, puis `netns.NewNamed`. Cette fonction bascule le thread dans le nouveau netns : verrouille la goroutine, et remets le netns d’origine avec `defer`, sinon le worker change de netns sans le savoir.
4. Dans le nouveau netns, par un handle netlink : écris `1` dans `net.ipv6.conf.all.disable_ipv6` et `default.disable_ipv6` avant de monter quoi que ce soit (sinon le noyau émet seul des paquets IPv6), crée `tap0` avec `Owner` et `Group` égaux à l’uid, persistant, avec la MAC `02:fc:00:00:00:01`, monte `lo` et laisse `tap0` DOWN.
5. `Delete(slot)` supprime le tap par son nom puis l’ancre en dernier (`netns.DeleteNamed`) ; si l’ancre n’est plus un montage (EINVAL), supprime le fichier ; un netns ou un tap absent n’est pas une erreur.
6. Lance le test en root sur la machine KVM : il doit passer sans qu’aucune VM démarre, et `/run/netns` doit être revenu à l’état d’avant.

### Où regarder

- [`internal/packages/sandboxmgr/jailer.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L69) : l’uid de base : l’uid de test s’en déduit
- [`internal/app/orchestrator.go:53`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/orchestrator.go#L53) : `MaxAttempts: 5` : le job de création est rejoué
- [`docs/ARCHITECTURE.md:61`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L61) : le jailer n’est pas idempotent, la création reconstruit tout

Notions : Espace réseau (netns), Interface tap.

### La preuve

```bash
gt() { sudo -E env "PATH=$PATH" "HOME=$HOME" "GOCACHE=$(go env GOCACHE)" "GOMODCACHE=$(go env GOMODCACHE)" go test "$@"; }
echo "== netns nomme et tap persistant"
gt -count=1 -v -run '^TestNetnsTapOwner$' ./internal/packages/vmnet 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)|_test\.go'
echo "== ancres restantes"
echo "ancres_restantes=$(ls /run/netns 2>/dev/null | grep -c '^fire2-')"
```

Le test passe : le netns a son ancre, le tap est persistant, son uid et son gid sont ceux de la VM, un second `Create` et deux `Delete` ne cassent rien, et aucune ancre `fire2-*` ne reste.

Sur la machine KVM (celle de `FIRE2_HOTE`), dans un clone de fire2 : `git clone`, puis `go version`. Lance `sudo -v` avant de coller : le mot de passe se tape avant, pas pendant. Le test a besoin de root et ne démarre aucune VM.

- [ ] le test passe (il n’est pas sauté)
- [ ] l’ancre du netns existe et le tap est persistant
- [ ] le tap appartient à l’uid et au gid de la VM, pas à root
- [ ] créer et supprimer deux fois ne casse rien
- [ ] aucune ancre ne reste dans /run/netns

<details><summary>Trois indices</summary>

1. Où regarder : les champs `Owner`, `Group` et `NonPersist` de `netlink.Tuntap`, et `netns.NewNamed` / `netns.DeleteNamed` dans la documentation du paquet `vishvananda/netns`.
2. La notion : un tap persistant (`TUNSETPERSIST`) survit à la fermeture de son descripteur, et `TUNSETOWNER` / `TUNSETGROUP` décident qui peut l’ouvrir.
3. Une question : que lit `/sys/class/net/tap0/owner` si tu l’ouvres depuis l’hôte sans entrer dans le netns ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’ancre du netns est-elle supprimée en dernier, et seulement si le reste est parti ?

- L’ancre est la seule trace qui permet de retrouver un morceau resté après un crash
- Un tap persistant n’est détruit par personne tant qu’on ne le supprime pas
- Supprimer l’ancre d’abord ferait perdre le nom du netns et laisserait des liens que plus rien ne désigne

</details>

## 6.3 Relier le netns à l’hôte par un veth

*1 h 15 ; après 6.2*

`Create` ajoute au netns une paire veth /31 vers l’hôte, l’adresse de la passerelle sur `tap0` et `ip_forward=1` dans le netns seulement ; tous les liens restent DOWN, donc rien ne circule encore ; `Delete` retire d’abord le veth par son nom.

Un veth recréé sous le même nom juste après la suppression d’un netns peut entrer en course avec la destruction asynchrone de l’ancien (recherche 30 §5, vu chez E2B) : le bout hôte se supprime par son nom, avant le netns. Et `ip_forward` global ferait de l’hôte un routeur pour toutes ses interfaces : la valeur de l’hôte ne bouge pas dans cette étape.

### Le travail

1. Écris `TestVethPair` d’abord, dans `internal/packages/vmnet/veth_test.go` (root). Il fait `Create` du slot 7, relit tout avec `ip` sans ta bibliothèque, puis appelle `Delete`.
   - Relit : l’adresse de `veth-f2-7` sur l’hôte ; celles de `vpeer` et de `tap0` dans le netns, avec leur état ; `disable_ipv6` du netns.
   - `ip_forward` : relit `net.ipv4.ip_forward` dans le netns et sur l’hôte, avant (après l’avoir mis à 0, pas 3) et après `Create`. Après `Delete`, il compte ce qui reste.
   - Première ligne, par `t.Logf` et valeurs relues par `ip` : `hote veth-f2-7 <adr>/31 pair vpeer <adr>/31 meme_31=<oui ou non> etat=down`. `meme_31=oui` seulement si les deux adresses relues ont le même préfixe /31 (par exemple `netip.PrefixFrom(a, 31).Masked()`) et sont différentes.
   - Deuxième ligne : `tap0 172.30.0.1/30 etat=down lo=up ip_forward netns=<n> hote_avant=<n> hote_apres=<n>`, puis `ipv6_netns=coupe` seulement si `disable_ipv6` relu vaut 1.
   - Après `Delete` : `delete veth_restants=<n> netns_restants=<n>`. Le test commence par `needRoot(t)` (6.2).
2. Dans `Create`, crée la paire depuis l’hôte : bout hôte `veth-f2-<slot>` avec la première adresse du /31 du slot, bout `vpeer` créé directement dans le netns avec la seconde. Le préfixe `veth` compte : la trousse `f2 inv` compte les liens dont le nom commence par `veth` ou `tap`, et ne verrait pas une fuite sous un autre nom.
3. Pose `172.30.0.1/30` sur `tap0`, et écris `1` dans `net.ipv4.ip_forward` à l’intérieur du netns seulement.
   - Écriture : thread verrouillé dans le netns, ou `ip netns exec`.
   - Test : il met d’abord `net.ipv4.ip_forward` de l’hôte à `0`, relit la valeur d’avant et la remet par `t.Cleanup`.
   - Raison : un netns neuf copie la valeur de l’hôte, qui vaut déjà 1 avec Docker ou Tailscale. Avec l’hôte à 0, le 1 du netns ne peut venir que de `Create`.
   - Après `Create`, la valeur de l’hôte doit toujours valoir 0.
4. Ne monte aucun lien : `Create` rend un netns où tout est DOWN. La montée vient à la tâche 6.5, après les règles.
5. `Delete` supprime le veth par son nom côté hôte, puis le tap, puis l’ancre ; un veth du même nom sans netns (reste d’un crash) part aussi.

### Où regarder

- [`internal/packages/runtime/jail.go:95`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L95) : `buildJail` : le jailer n’est pas idempotent, tout est refait à chaque tentative
- [`docs/ARCHITECTURE.md:61`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L61) : la création est rejouée jusqu’à 5 fois

Notions : Paire veth, Espace réseau (netns), Interface tap.

### La preuve

```bash
gt() { sudo -E env "PATH=$PATH" "HOME=$HOME" "GOCACHE=$(go env GOCACHE)" "GOMODCACHE=$(go env GOMODCACHE)" go test "$@"; }
echo "== paire veth, adresses, forward"
gt -count=1 -v -run '^TestVethPair$' ./internal/packages/vmnet 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)|_test\.go'
```

Le test passe : le bout hôte et le bout netns du veth ont chacun une adresse d’un même /31, tout est DOWN, `ip_forward` vaut 1 dans le netns et n’a pas bougé sur l’hôte, et `Delete` ne laisse ni veth ni netns.

Même terminal que la tâche 6.2, sur la machine KVM, avec `sudo` encore en cache. Aucune VM ne démarre. Le test met `ip_forward` de l’hôte à 0 pendant quelques centaines de millisecondes puis le remet : à lancer sur la machine d’essai, pas sur un hôte qui sert du trafic.

- [ ] le test passe (il n’est pas sauté)
- [ ] les deux bouts du veth sont dans un même /31 et éteints
- [ ] la passerelle est sur tap0 et le transfert n’est activé que dans le netns
- [ ] la suppression ne laisse ni veth ni netns
- [ ] l’IPv6 est coupé dans le netns

<details><summary>Trois indices</summary>

1. Où regarder : `ip -n fire2-7 -br addr` pour le netns, `ip -br addr show veth-f2-7` pour l’hôte, et `sysctl -n net.ipv4.ip_forward` des deux côtés.
2. La notion : `ip_forward` est un réglage par netns, un netns neuf copie la valeur de l’hôte à sa création (lu dans la doc du noyau, non essayé ici : relis-la dans ton test avant d’écrire).
3. Une question : que se passe-t-il pour l’hôte si tu écris `ip_forward` depuis le thread resté dans le netns de l’hôte ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `Create` laisse-t-il tous les liens DOWN ?

- Une interface montée avant ses règles laisse passer ce que les règles auraient refusé, même quelques millisecondes
- Les règles se posent sur un netns qui existe déjà : le netns naît d’abord, les liens montent après
- La route par défaut ne s’ajoute qu’une fois le lien monté : elle vient avec `Up`

</details>

## 6.4 Écrire et poser les règles de refus

*1 h 30 ; après 6.3*

Deux tables nftables, `fire2_vm` dans chaque netns et `fire2_guard` sur l’hôte, se génèrent en texte, passent `nft -c` et se posent de façon atomique et rejouable, sans monter aucun lien.

Une règle d’`input` sur l’hôte est la seule chose qui sépare une VM du port gRPC du worker sur l’IP Tailscale : Linux livre à l’hôte un paquet adressé à n’importe laquelle de ses adresses, quelle que soit l’interface d’arrivée (recherche 32 §6.5, déduction que la tâche suivante confirme). Les règles de Tailscale sont dans d’autres tables et ne protègent pas les VM.

### Le travail

1. Écris `TestRulesRender` d’abord, dans `internal/packages/vmnet/rules_test.go`.
   - Root : `nft -c` a besoin des droits réseau (non vérifié ici sans). Le test commence par `needRoot(t)` (6.2) et saute aussi si `nft` est absent.
   - Rendu : `Rules(plan)` donne la table du netns, `HostRules()` celle de l’hôte ; le test passe les deux à `nft -c -f -`.
   - Texte vérifié : `policy drop` sur `input` et `forward` du netns, aucun `accept` vers `100.64.0.0/10`.
   - Commentaires attendus : `vm-passerelle`, `vm-ipv6`, `vm-smtp`, `vm-interne`, `vm-defaut` (netns), puis `vm-hote`, `vm-vm`, `vm-sortie`, `vm-vers-vm` (hôte).
   - Sortie par `t.Logf` : `rules nft_check=<ok ou refus> policy_netns=<drop ou autre> accept_tailnet=<n>`. `nft_check` vient du code de retour de `nft -c`, `accept_tailnet` se compte dans le texte rendu.
2. Écris la table du netns `inet fire2_vm`, avec les chaînes `input` et `forward` toutes deux en `policy drop`.
   - `input` : accepte `lo`, et l’écho ICMP vers la passerelle avec `comment "vm-passerelle"`.
   - `forward` : quatre règles de refus dans cet ordre, chacune écrite `counter drop comment "…"` : `meta nfproto ipv6` (`vm-ipv6`), `tcp dport {25, 465, 587}` (`vm-smtp`), `ip daddr @deny4` (`vm-interne`), puis la règle finale sans condition (`vm-defaut`). L’étape 7 insérera l’accès Internet avant elle.
   - `deny4` : `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `224.0.0.0/3`.
3. Écris la table de l’hôte `inet fire2_guard`, de priorité -10, avec les chaînes `input` et `forward` en `policy accept`.
   - Portée : elle n’ajoute rien aux chaînes de Tailscale ni de Docker et ne jette que ce qui touche un `veth-f2-*`.
   - `input` : jette ce qui arrive par `veth-f2-*` (`vm-hote`).
   - `forward` : jette veth vers veth (`vm-vm`), tout ce qui vient d’un veth (`vm-sortie`) et tout ce qui va vers un veth (`vm-vers-vm`).
   - Chaque `drop` porte `counter` et son `comment`, comme dans le netns.
   - ADR, `## Hors de cette étape` : l’étape 7 garde `vm-sortie` et `vm-vers-vm` comme dernières règles `drop` de cette table, derrière les `accept` qu’elle y ajoute (7.3), et ajoute `vm-dnat`. Elle y joint le SNAT du netns : un `accept` d’une autre table ne lèverait pas ces `drop`.
4. Pose chaque table par un seul `nft -f` atomique : `add table`, `delete table`, puis la définition complète, pour qu’un rejeu remplace sans jamais laisser une fenêtre sans règle. Dans le netns, passe par `ip netns exec <netns> nft -f -`.
5. Écris `Guard(plan)` (table du netns) et `EnsureHost()` (table de l’hôte), puis ajoute dans Ansible les paquets et l’ordre de démarrage.
   - `EnsureHost` : remplace la table de l’hôte de façon atomique ; les compteurs repartent à 0.
   - Étape 7 : elle donnera un mode à `Rules`, `Guard` et `Setup`, et une interface de sortie à `HostRules` et `EnsureHost`. Inutile de le prévoir ici.
   - Paquets : ajoute `iproute2` et `nftables` aux paquets d’`ansible/roles/fire2_worker/tasks`, sur le modèle de `thinpool.yml`. Aucun des deux n’y figure aujourd’hui.
   - Unité : dans `ansible/roles/fire2_worker/templates/fire2-worker.service.j2`, ajoute `nftables.service docker.service tailscaled.service` à la ligne `After=`. `nftables.service` lance un `flush ruleset` au démarrage et au rechargement, ce qui efface la table de l’hôte : le worker doit démarrer après lui.
   - Docker et Tailscale : démarrer après eux garantit que leurs règles existent déjà. Une unité absente est ignorée par `After=`.
6. Écris `TestGuardApplied` dans `internal/packages/vmnet/guard_test.go` (root) : `Create`, deux `Guard`, `EnsureHost`, puis lis `nft -j list ruleset` des deux côtés.
   - Vérifie : une table de chaque côté ; tous les compteurs à 0, chaque règle de refus en portant un (6.5 et 6.11 les lisent par leur `comment`) ; aucun lien autre que `lo` en UP (`liens_up` les compte).
   - Sortie par `t.Logf`, relue dans `nft -j list ruleset` : `guard tables netns=<n> hote=<n> compteurs_non_nuls=<n>`.
   - Après la seconde pose : `guard apres_deux_poses tables netns=<n> hote=<n> liens_up=<n>`.

### Où regarder

- [`ansible/roles/fire2_worker/tasks/thinpool.yml:15`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/tasks/thinpool.yml#L15) : un exemple de tâche `apt` à copier
- [`internal/packages/sandboxmgr/jailer.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114) : `Config.Validate` : où le worker refuse de démarrer, modèle pour la tâche 6.10

Notions : nftables, Espace réseau (netns), SNAT.

### La preuve

```bash
gt() { sudo -E env "PATH=$PATH" "HOME=$HOME" "GOCACHE=$(go env GOCACHE)" "GOMODCACHE=$(go env GOMODCACHE)" go test "$@"; }
echo "== regles : syntaxe, contenu, pose dans un vrai netns"
gt -count=1 -v -run '^(TestRulesRender|TestGuardApplied)$' ./internal/packages/vmnet 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)|_test\.go'
```

Les deux tests passent : `nft -c` accepte les deux tables, le netns a une table et l’hôte une table, rejouer `Guard` n’en crée pas une deuxième, les compteurs sont à 0 et aucun lien autre que `lo` n’est UP.

Machine KVM, `sudo` en cache, avec les paquets `iproute2` et `nftables` installés. Aucune VM ne démarre.

- [ ] le rendu des règles passe le test
- [ ] la pose dans un vrai netns passe le test
- [ ] nft accepte les tables, politique drop, aucun accept vers le tailnet
- [ ] une table par côté, compteurs à zéro
- [ ] rejouer la pose ne double rien et ne monte aucun lien (hors `lo`)

<details><summary>Trois indices</summary>

1. Où regarder : le manuel de `nft` (`nft -c -f` et le statement `comment`) et le jeu de règles de la recherche 32 §6.5.
2. La notion : les chaînes d’un même hook passent par priorité croissante, et un `drop` termine l’évaluation de tout le jeu de règles.
3. Une question : si tu supprimes puis recrées une table en deux commandes `nft`, que voit un paquet qui arrive entre les deux ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la table de l’hôte est-elle une table à part, et pas une règle ajoutée dans `FORWARD` ou dans les chaînes de Tailscale ?

- Tailscale réinsère ses propres sauts au démarrage : une règle ajoutée dans ses chaînes serait déplacée ou perdue
- Un `accept` d’une autre table n’annule pas notre `drop` : chaque table décide pour elle
- Une table à nous se remplace d’un bloc sans toucher à celles des autres

</details>

## 6.5 Monter les liens et voir passer un paquet

*1 h 45 ; après 6.4*

`Up` monte les liens et ajoute la route par défaut, `Setup` enchaîne `Create`, `Guard`, `Up`, et un test sonde depuis un faux invité : sans règles un paquet sort du netns, avec la table de l’hôte seule la sonde de l’hôte est jetée et comptée. Une mesure donne le coût de `Setup`.

Un refus peut venir d’une route absente et ne rien prouver. Le test compte donc les paquets qui sortent du netns (`/sys/class/net/vpeer/statistics/tx_packets`) : la phase sans règles montre que la sonde sait voir un paquet qui passe. Aucune connexion n’aboutit ici : le paquet garde la source `172.30.0.2` et l’hôte n’a pas de route de retour (le SNAT vient à l’étape 7).

**Avant de commencer, parie.** Combien de millisecondes le montage du réseau d’une VM ajoute-t-il, à ton avis, face aux 75 ms que la VM met à passer `Running` après le spawn (`sandboxmgr/vm.go:84`) ? Écris ta valeur avant de lancer la mesure.

### Le travail

1. Écris le test d’abord, dans `internal/packages/vmnet/probes_test.go` ; il est rouge. Il construit un faux invité avec `fauxInvite(t, slot)`.
   - `fauxInvite` : remplace le tap persistant par un veth nommé `tap0` (même adresse, même MAC), dont l’autre bout `eth0` vit dans un troisième netns.
   - Dans ce troisième netns : IP `172.30.0.2/30`, MAC invitée, route par défaut vers `172.30.0.1`.
   - Les règles ne regardent que le nom `tap0` : elles voient ce faux invité comme le vrai. `TestProbesGap` porte les phases des pas 3 et 4.
2. Écris `Up(plan)` et `Setup(plan, uid)`, avec leur test d’échec.
   - `Up` : monte `tap0`, `vpeer` et le veth hôte, puis ajoute dans le netns la route par défaut vers l’adresse hôte du veth.
   - `Setup` : appelle `Create(plan, uid)`, `Guard(plan)`, `Up(plan)` dans cet ordre. Si `Guard` échoue, il appelle `Delete` et rend l’erreur : un lien ne monte jamais sans ses règles.
   - Test : dans `vmnet`, `Guard` obtient son texte par une variable non exportée, `rulesText = Rules`, que le test remplace par une fonction qui rend un texte cassé.
   - `TestSetupGuardFails`, dans `setup_test.go`, affiche `setup garde_en_echec erreur=oui liens_up=0 netns_restants=0`.
3. Phase sans règles (le trou) : fais `Create` et `Up` sans `Guard`, puis lance deux sondes depuis le faux invité.
   - Sonde jetable d’abord, vers l’adresse hôte du veth : elle résout l’ARP de `vpeer` vers l’hôte. Sans elle, la requête ARP seule ferait monter `tx_packets`, car les règles `inet` ne filtrent pas l’ARP.
   - Sondes mesurées : TCP vers l’adresse hôte du veth, puis vers `192.0.2.1:80`, chacune par `ip netns exec <invité> timeout 0.5 bash -c 'exec 3<>/dev/tcp/IP/PORT'`. Un seul SYN part (Linux le renvoie après 1 s).
   - Aucune connexion n’aboutit, c’est normal. Le test exige que `tx_packets` de `vpeer`, lu avant et après chaque sonde mesurée, monte d’au moins 1. Si rien ne sort, le test ne prouve rien : corrige-le avant de continuer.
   - Sortie par `t.Logf`, une ligne par sonde : `phase=sans_regles sonde=<hote ou sortie-publique> sortie_du_netns=<oui si tx_packets a monté, sinon non>`.
4. Phase hôte seule : `Delete` puis `Create` et `Up` du même slot, `EnsureHost` sans `Guard`, puis sonde l’adresse hôte du veth.
   - Attendu : la sonde est jetée et `vm-hote`, dans la table de l’hôte, monte d’au moins 1, lu avant et après la sonde mesurée (après une sonde jetable, comme au pas 3).
   - `rp_filter` : mets `net.ipv4.conf.all.rp_filter` et celui du veth hôte à 0 le temps de cette phase, puis remets-les. En mode strict (1), le noyau jette un paquet de source `172.30.0.2` avant la table de l’hôte et le compteur ne monte pas.
   - ADR : note-le (non vérifié ici sans machine KVM : si le compteur reste à 0, lis d’abord `rp_filter`).
   - Transfert : les règles de transfert de l’hôte ne sont pas éprouvées ici, car l’hôte ne transfère pas avant l’étape 7.
   - Sortie : `phase=hote_seule sonde=hote sortie_du_netns=<oui ou non> compteur=vm-hote+<n>`, où n est l’écart du compteur lu dans `nft -j list table inet fire2_guard`.
5. Mesure : `TestSetupLatency`, dans `latency_test.go` (root, sans VM), monte puis défait 10 réseaux avec `Setup` et `Delete`, et affiche la médiane et le p95 de `Setup`. Note la valeur dans l’ADR : c’est la référence pour la suite. Il imprime `net_setup_ms p50=<n> p95=<n> n=10`, et 6.11 reprendra le nom `net_setup_ms`.

### Où regarder

- [`docs/ARCHITECTURE.md:87`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L87) : la commande des tests qui demandent root
- [`internal/packages/sandboxmgr/vm.go:84`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L84) : le commentaire « Running about 75 ms after the spawn »

Notions : nftables, Espace réseau (netns), SNAT.

### La preuve

```bash
gt() { sudo -E env "PATH=$PATH" "HOME=$HOME" "GOCACHE=$(go env GOCACHE)" "GOMODCACHE=$(go env GOMODCACHE)" go test "$@"; }
echo "== le trou : sans regles, puis la table de l'hote seule"
gt -count=1 -v -run '^(TestProbesGap|TestSetupGuardFails|TestSetupLatency)$' ./internal/packages/vmnet 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)|_test\.go'
```

Sans règles, un paquet sort du netns pour chaque sonde. Avec la table de l’hôte seule, la sonde de l’hôte est jetée par `vm-hote`. Un `Setup` dont les règles échouent ne laisse aucun lien monté, et la médiane de `Setup` s’affiche.

Machine KVM, `sudo` en cache, avec `bash` sur l’hôte. Aucune VM ne démarre : le faux invité est un netns de plus.

- [ ] les trois tests passent (aucun n’est sauté)
- [ ] sans règles, la sonde vers l’hôte fait sortir un paquet du netns (le trou est visible)
- [ ] sans règles, la sonde vers l’extérieur fait aussi sortir un paquet
- [ ] la table de l’hôte seule jette la sonde et compte le paquet
- [ ] un Setup dont les règles échouent ne laisse ni lien monté ni netns
- [ ] le montage du réseau se mesure

<details><summary>Trois indices</summary>

1. Où regarder : `/sys/class/net/vpeer/statistics/tx_packets` dans le netns et `nft -j list table inet fire2_guard` sur l’hôte.
2. La notion : un SYN jeté en silence est renvoyé après 1 s, donc un compteur monte d’au moins 1 ; `rp_filter` en mode strict jette un paquet dont la source n’est pas joignable par l’interface d’arrivée.
3. Une question : pourquoi ne peux-tu pas prouver « la sonde passe » par une connexion qui aboutit ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi la phase sans règles fait-elle partie du test ?

- Sans elle, un refus peut venir d’une route absente ou d’un lien éteint
- Elle montre que la sonde sait voir un paquet qui passe : un test qui ne peut pas échouer ne prouve rien
- Elle fixe la référence : ce qui change entre les phases vient des règles

</details>

## 6.6 Passer le netns au jailer et déclarer la carte

*1 h 15 ; après 6.1*

`jail.json` porte le chemin du netns, le jailer reçoit `--netns` avant le `--`, `vm.json` déclare l’interface `eth0` reliée à `tap0` avec la MAC invitée, et un `jail.json` écrit avant cette étape se lit toujours.

Firecracker construit ses cartes réseau pendant la lecture de `vm.json` (`src/vmm/src/resources.rs:247` dans son dépôt), avant tout appel d’API, et le jailer ne rejoint le netns demandé qu’avant de fermer la prison (`src/jailer/src/env.rs:665`). Le tap doit donc exister avant le lancement. Le `CLONE_NEWNET` du shim reste : un `jail.json` sans netns donne un netns vide plutôt que celui de l’hôte.

### Le travail

1. Écris d’abord les trois tests ; ils sont rouges.
   - `TestJailArgsNetns` dans `internal/packages/shim/jail_test.go`, sur le modèle de `TestJailPathsAndArgs`.
   - `TestReadJailWithoutNetns` : un `jail.json` sans clé `netns` se lit, avec `Netns` vide.
   - `TestVMConfigNetworkInterface` dans `internal/packages/runtime/client_test.go`.
   - Sortie : chaque test imprime par `t.Logf` une ligne calculée sur le résultat : `jail args_netns=<les deux arguments avant le --, joints par une espace> avant_separateur=<oui ou non>`, `jail jail.json_ancien netns=<vide ou la valeur> lecture=<ok ou erreur>`, `vmconfig network-interfaces iface=<…> tap=<…> mac=<…> sans_interface=<absent ou présent>`.
   - Provenance : ces valeurs sont relues dans le JSON produit, pas dans tes constantes.
2. Ajoute `Netns string` avec la balise `json:"netns,omitempty"` à `Jail` (`shim/jail.go:25`) et, dans `jailerArgs` (`jail.go:53`), `--netns <chemin>` avant le `--` quand il est renseigné.
3. Ajoute un champ `NetworkInterfaces` à `VMConfig` (`runtime/client.go:205`) : `iface_id` `eth0`, `host_dev_name` `tap0`, `guest_mac` (les noms de la section `network-interfaces` de la configuration de Firecracker, dans `docs/network-setup.md` de son dépôt). La clé est absente du JSON tant que la requête n’a pas d’interface.
4. Ajoute à `SpawnRequest` (`runtime/client.go:39`) un champ qui alimente `NetworkInterfaces` dans `buildJail` (`client.go:189`), vide par défaut.
5. Laisse `CLONE_NEWNET` à `shim/server.go:198` et corrige le commentaire au-dessus (« holds nothing but lo ») : ce netns anonyme est maintenant le garde-fou, celui où la VM tombe si `--netns` manque.

### Où regarder

- [`internal/packages/shim/jail.go:53`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail.go#L53) : `jailerArgs` : la ligne de commande du jailer
- [`internal/packages/runtime/client.go:205`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L205) : `VMConfig` : le format du `--config-file`
- [`internal/packages/shim/server.go:198`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/server.go#L198) : le `CLONE_NEWNET` qui devient garde-fou
- [`internal/packages/shim/jail_test.go:28`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/shim/jail_test.go#L28) : `TestJailPathsAndArgs` : le test à imiter
- [`firecracker src/jailer/src/env.rs:665`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/jailer/src/env.rs#L665-L667) : le jailer rejoint le netns avant le chroot

Notions : Jailer, Espace réseau (netns), Interface tap.

### La preuve

```bash
echo "== arguments du jailer, jail.json, config de la VM"
go test -count=1 -v -run '^(TestJailArgsNetns|TestReadJailWithoutNetns|TestVMConfigNetworkInterface)$' ./internal/packages/shim ./internal/packages/runtime 2>&1 | grep -E '^(---|ok|FAIL|panic)|_test.go'
```

Les trois tests passent. Le jailer reçoit `--netns /run/netns/fire2-7` avant le `--`, un ancien `jail.json` se lit encore, et `vm.json` déclare `eth0` sur `tap0` avec la MAC invitée, et ne contient aucune interface quand la requête n’en a pas.

Pas besoin de root ni de KVM : ce sont des tests unitaires.

- [ ] les trois tests passent
- [ ] `--netns` arrive avant le séparateur `--`
- [ ] un ancien jail.json sans netns se lit encore
- [ ] vm.json déclare eth0 sur tap0 avec la MAC invitée, et rien sans interface
- [ ] aucun test échoué ni sauté

<details><summary>Trois indices</summary>

1. Où regarder : `docs/jailer.md` du dépôt Firecracker (`--netns`) et `shim/jail_test.go` pour le style des tests.
2. La notion : les options placées avant `--` sont celles du jailer, celles placées après sont passées à Firecracker.
3. Une question : que lit un worker mis à jour dans le `jail.json` d’une VM lancée par l’ancienne version ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi garder `CLONE_NEWNET` dans le shim alors que le jailer rejoint déjà un netns nommé ?

- Si `--netns` manque (ancien `jail.json`, erreur du worker), la VM démarre dans le netns créé par le shim, qui ne contient que `lo`
- Sans lui, Firecracker tournerait dans le netns de l’hôte, où un tap du même nom pourrait exister
- Le jailer fait `setns` avant le chroot : quand `--netns` est là, le netns anonyme est simplement abandonné

</details>

## 6.7 Câbler le réseau dans la création d’une VM

*2 h ; après 6.5, 6.6*

Une sandbox créée par le worker reçoit son netns, son tap et ses règles avant le jailer, démarre dans son netns avec `tap0` ouvert, répond à `exec` et ne laisse rien après sa suppression ; un `jail.json` sans netns refuse de démarrer au lieu d’ouvrir un tap sur l’hôte.

`firecrackerVM.Create` (`sandboxmgr/vm.go:298`) acquiert l’UID, construit le jail et lance le shim sans rien préparer côté réseau. Le slot vient de l’UID : le réseau se crée juste après `UIDs.Acquire` et avant `Spawn`, et `Cleanup` (`vm.go:365`) le défait avant de rendre l’UID.

### Le travail

1. Écris `TestJailerNet` et `TestJailerNetGuard` d’abord, dans `internal/packages/sandboxmgr/jailer_e2e_test.go` (tag `jailer_e2e`, avec `e2eManager`, `e2eCreate` et `e2eExec`).
   - `TestJailerNet` : crée une VM, relève `ip netns identify` du pid de Firecracker, l’état et la porteuse de `tap0`, lance un `exec`, supprime la VM par `m.Remove(id)` et appelle `assertB1`, qui imprime la ligne `B1 <id>: …` étendue au dernier pas.
   - Lecture de `tap0` : l’état vient des drapeaux de `ip link` (`UP`), la porteuse de `/sys/class/net/tap0/carrier` ; le champ `state` d’un tap affiche souvent `UNKNOWN`.
   - `TestJailerNetGuard`, premier cas : met `netSetup` (pas suivant) à une fonction qui ne crée rien, et exige que le démarrage soit refusé et qu’aucun `tap0` n’apparaisse sur l’hôte.
   - `TestJailerNetGuard`, second cas : supprime la table à la main (`nft delete table inet fire2_guard`), crée une VM, et exige que la table soit revenue.
   - Sortie de `TestJailerNet`, par `t.Logf` avec des valeurs relues : `net sandbox=<id> netns=<nom> firecracker_dans_netns=<oui ou non> tap0=<UP ou DOWN> carrier=<0 ou 1> exec=<ok ou ko>`.
   - Sorties de `TestJailerNetGuard` : `net garde_fou sans_netns demarrage=<refuse ou accepte> tap0_sur_hote=<oui ou non>` et `net table_supprimee vm_suivante=<creee ou refusee> table_hote=<oui ou non>`.
   - `table_hote` : relu par `nft list table inet fire2_guard`, après la création.
2. Ajoute à `Config` (`vm.go:90`) les champs `Ranges` et `netSetup`, puis câble le réseau dans `Create`, juste après `UIDs.Acquire` (`vm.go:318`).
   - `Ranges` : de type `vmnet.Ranges`, rempli par `vmnet.NewRanges` avec `FIRE2_NET_GUEST_CIDR` et `FIRE2_NET_VETH_CIDR`, aux défauts de l’ADR.
   - `netSetup` : champ non exporté de type `func(vmnet.Plan, int) error`, qui vaut `vmnet.Setup` par défaut ; `TestJailerNetGuard` le remplace, sur le modèle de `jailerFromEnv` (`jailer.go:63`).
   - Table de garde absente : si `nft list table inet fire2_guard` échoue (un `flush ruleset` ou un rechargement de nftables l’a effacée), appelle `vmnet.EnsureHost()`. Si la table manque encore, refuse la création : sans elle, une VM atteindrait l’hôte par son IP publique.
   - Ensuite : slot = uid moins `UIDBase`, `plan, err := f.cfg.Ranges.Plan(slot)`, `netSetup(plan, uid)`, puis le netns dans le jail et l’interface dans la requête de `Spawn`.
3. `Cleanup` (`vm.go:365`) : après `RemoveJail`, lis l’UID par `f.cfg.Jailer.UIDs.Lookup(f.in.ID)` et, s’il existe, appelle `vmnet.Delete(uid - UIDBase)` avant `releaseUID`. N’utilise pas `client.Jail()` : il vaut nil quand `Create` échoue avant `Spawn`, et ce chemin passe aussi par `Cleanup`. Vérifie-le avec un `Setup` qui réussit suivi d’un `Spawn` qui échoue.
4. Dans `cmd/worker/main.go`, appelle `vmnet.EnsureHost()` juste après `Validate` (`main.go:77`), pour que la table de l’hôte existe avant la première VM.
5. Étends `assertB1` (`jailer_e2e_test.go:111`) pour qu’il vérifie aussi le réseau, et corrige la ligne « network (only `lo`) » de `docs/ARCHITECTURE.md:39`.
   - UID : `assertB1` construit son jail avec l’UID 0, donc ne déduis rien de ses arguments.
   - Relevé : liste les `/run/netns/fire2-*` et les liens `veth-f2-*` de tout l’hôte (ces tests ne lancent pas d’autre VM).
   - Message final : `B1 <id>: no process, jail, cgroup, volume, directory, netns nor veth left`.
   - A8 : `TestJailerConfinement` (`jailer_e2e_test.go:288`) attend un seul lien `lo` ; adapte-le pour qu’il attende `lo`, `tap0` et `vpeer` dans le netns de la VM.
6. Avant la preuve, déploie 6.6 et 6.7 et libère le dossier des VM : les tests `jailer_e2e` lisent l’environnement du worker.
   - Déploiement : lance `~/fire2-essai.sh` (1.8). Le shim installé en 1.8 ne connaît pas `Netns` : sans `--netns`, la VM tombe dans le netns anonyme et `tap0` ne s’ouvre pas.
   - Worker : `f2 e2e '<nom du test>'` lance le test avec l’environnement de `/opt/fire2/worker.env`, `fire2-worker` arrêté puis relancé. À la main, ces gestes sont pour toi : l’audit de 30 s du worker détruit les VM qu’il ne suit pas, et sans cet environnement `e2eConfig` échoue sur `Validate`.
   - Preuve : elle fait l’arrêt, le chargement et le redémarrage du worker ; 6.9 et 6.10 font de même.

### Où regarder

- [`internal/packages/sandboxmgr/vm.go:298`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L298) : `Create` : où poser le réseau
- [`internal/packages/sandboxmgr/vm.go:365`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L365) : `Cleanup` : où le défaire
- [`internal/packages/sandboxmgr/jailer.go:63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L63) : `jailerFromEnv` : le modèle pour lire les plages

Notions : Jailer, Espace réseau (netns), Interface tap, Slot.

### La preuve

```bash
echo "== une VM demarre dans son netns avec sa carte"
f2 e2e '^(TestJailerNet|TestJailerNetGuard)$' | grep -E '^(---|ok|FAIL|panic|SKIP|f2)|_test\.go'
```

Les deux tests passent. Firecracker tourne dans le netns `fire2-<slot>`, `tap0` est UP avec une porteuse (Firecracker l’a ouvert), `exec` répond, une VM sans netns refuse de démarrer sans toucher à l’hôte, et `assertB1` ne trouve plus ni netns ni veth.

- Machine KVM où `~/fire2-essai.sh` a déployé le shim de 6.6 et le worker de 6.7, avec un pool thin et un noyau invité qui a `CONFIG_VIRTIO_NET` (étape 4). La VM n’a pas encore d’adresse : elle ouvre sa carte, rien de plus.
- Le test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (son chemin là-bas), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance. Il charge aussi `/opt/fire2/worker.env`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les deux tests de VM passent
- [ ] Firecracker tourne dans son netns, ouvre tap0, et `exec` répond
- [ ] sans netns, la VM refuse de démarrer et rien n’apparaît sur l’hôte
- [ ] si la table de garde de l’hôte a disparu, la VM suivante la retrouve
- [ ] rien ne reste après la suppression : ni netns ni veth

<details><summary>Trois indices</summary>

1. Où regarder : `Create` et `Cleanup` dans `sandboxmgr/vm.go`, et `TestJailerB5SameIDAgain` (`jailer_e2e_test.go:524`) pour le rejeu d’un même ID.
2. La notion : le jailer rejoint le netns donné par `--netns` avant le chroot, puis Firecracker ouvre le tap par son nom.
3. Une question : que doit faire `Setup` si le netns du même slot existe déjà ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le réseau est-il créé après `UIDs.Acquire` mais avant `Spawn` ?

- Le slot, donc tous les noms et adresses, vient de l’UID
- Firecracker lit `vm.json` et ouvre le tap au démarrage : le tap doit exister avant
- En cas d’échec, `Cleanup` défait le réseau avec l’UID qu’il tient encore, avant de le rendre

</details>

## 6.8 Configurer l’interface de l’invité par l’agent

*1 h 30 ; après 6.7*

L’agent, init de la VM, lit `fire2.ip` et `fire2.gw` sur la ligne de commande du noyau, donne à `eth0` son adresse et sa route par défaut, coupe l’IPv6 de cette interface et la monte ; une VM sans ces arguments démarre comme avant.

Firecracker donne la MAC et rien d’autre : l’adresse, la route et l’IPv6 sont l’affaire de l’invité. L’agent est déjà PID 1 et monte `lo` (`cmd/agent/init_linux.go:69`). L’option `ip=` du noyau règle l’adresse mais ni la MAC ni la MTU, et demande `CONFIG_IP_PNP` dans le noyau (recherche 30 §6) : l’agent évite cette dépendance.

### Le travail

1. Écris `TestParseNetArgs` d’abord, dans `cmd/agent/init_test.go` (modèle : `TestHostnameFrom`, ligne 128) : une ligne de commande avec `fire2.ip=172.30.0.2/30 fire2.gw=172.30.0.1` donne une configuration ; sans ces arguments, ou avec une adresse invalide, le résultat est vide, sans panique.
2. Côté worker, `Config.bootArgs()` (`sandboxmgr/vm.go:135`) ajoute `fire2.ip=172.30.0.2/30` et `fire2.gw=172.30.0.1`, les constantes de l’ADR : elles sont les mêmes pour tous les slots, `bootArgs` n’en connaît aucun. Seulement quand `Config` porte les plages réseau de 6.7 : les tests de `vm_test.go:87` ne doivent pas changer. Relis le second appel, `vm.go:187`.
3. Côté agent, à côté de l’appel `loopbackUp()` (`init_linux.go:69`), lis `/proc/cmdline` puis configure `eth0` : IPv6 coupé, adresse, interface montée, route par défaut.
   - IPv6 : écris `1` dans `/proc/sys/net/ipv6/conf/eth0/disable_ipv6`, avant de monter l’interface ; l’IPv6 est coupé sur `eth0` seulement, `::1` reste.
   - Échec de configuration : il se journalise comme celui de `lo` et ne bloque pas le boot.
   - Adresse et route, recommandé : `github.com/vishvananda/netlink`, déjà dans `go.mod` depuis 6.2. Relève `ls -l dist/agent` avant et après, et note la taille dans l’ADR.
   - Si l’agent grossit de plus de 1 Mio : passe aux appels `unix.IoctlIfreq` comme `loopbackUp` (`SIOCSIFADDR`, `SIOCSIFNETMASK`) et à `SIOCADDRT` avec une `rtentry` écrite à la main (non vérifié ici : `x/sys/unix` n’en expose pas le type).
4. Reconstruis l’agent et le rootfs, puis lance `~/fire2-essai.sh` (1.8) : il importe l’image dans le pool et redéploie le worker.
   - Agent : `make agent` (`Makefile:116`).
   - Rootfs : `make rootfs ROOTFS_BASE=dist/base-tools.ext4` (`Makefile:126`). La base d’origine n’a ni git, ni curl, ni `ip`, ajoutés en 4.7 ; si `dist/` a été vidé, refais cette base par `make rootfs-tools ROOTFS_BASE=<base d'origine>`.
   - `make sandbox-worker` (`make/sandbox.mk:37`) ne convient pas : il lance seulement `go run ./cmd/worker` en local, ne redéploie rien et n’installe pas le shim.
   - Raison : l’agent vit dans l’image et le worker porte 6.6 et 6.7 ; sans cela rien ne change dans la VM.
5. Lance la preuve et lis la sortie : adresse, route, MAC et IPv6 doivent être ceux de l’ADR.

### Où regarder

- [`cmd/agent/init_linux.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_linux.go#L69) : où `lo` est monté : la configuration d’`eth0` vient à côté
- [`cmd/agent/init_test.go:128`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/init_test.go#L128) : `TestHostnameFrom` : le style de test à imiter
- [`internal/packages/sandboxmgr/vm.go:135`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L135) : `bootArgs` : la ligne de commande du noyau
- [`Makefile:116`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L116) : `make agent`
- [`Makefile:126`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L126) : `make rootfs`
- [`go.mod:17`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/go.mod#L17) : `golang.org/x/sys` est là ; netlink arrive avec 6.2

Notions : Espace réseau (netns).

### La preuve

```bash
echo "== configuration de l'invite"
id=$(f2 new)
f2 run $id 'ip -4 -o addr show eth0; ip route show default; cat /sys/class/net/eth0/address; cat /proc/sys/net/ipv6/conf/eth0/disable_ipv6'
f2 rm $id
```

La VM voit `eth0` avec `172.30.0.2/30`, une route par défaut vers `172.30.0.1`, la MAC `06:00:ac:1e:00:02` et l’IPv6 coupé sur `eth0`.

Le worker d’essai tourne avec les tâches 6.1 à 6.7 déployées et le rootfs reconstruit, le noyau invité a `CONFIG_VIRTIO_NET` et l’image a `ip` (étape 4). Charge la trousse : `source ../fire2-roadmap/outils/f2.sh` après avoir réglé `API_HOST` et `FIRE2_HOTE`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] eth0 a l’adresse invitée de l’ADR
- [ ] la route par défaut passe par la passerelle
- [ ] la MAC est celle que Firecracker a reçue
- [ ] l’IPv6 est coupé sur eth0
- [ ] la commande dans la VM a réussi

<details><summary>Trois indices</summary>

1. Où regarder : `/proc/cmdline` dans la VM, et `openConsole` et `loopbackUp` dans `cmd/agent/init_linux.go` pour le style des appels système de l’init.
2. La notion : `disable_ipv6` se règle par interface, sous `/proc/sys/net/ipv6/conf/<interface>/`.
3. Une question : que doit faire l’agent si `eth0` n’existe pas, par exemple sur un noyau sans `CONFIG_VIRTIO_NET` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi passer l’adresse par la ligne de commande du noyau, lue par l’agent, plutôt que par un appel gRPC après le boot ?

- La carte doit être prête avant que quiconque appelle l’agent : la ligne de commande est là dès le premier instant
- Elle ne demande aucun changement de `agent.proto` ni de connexion vsock
- Une VM restaurée garde la même adresse : rien à reconfigurer après un snapshot

</details>

## 6.9 Défaire le réseau à la suppression et au crash

*1 h 45 ; après 6.7*

Le réseau d’une VM disparaît à sa suppression, à l’échec de sa création, quand son `jail.json` est perdu et quand elle est tuée sans le worker.

`ReapSandbox` (`runtime/reconcile.go:82`) défait déjà le jail, le volume et le dossier d’une sandbox, mais pas son réseau : sans cette tâche, chaque sandbox nettoyée par `ReapSandbox` laisse un netns. Le job de création est rejoué jusqu’à 5 fois (`internal/app/orchestrator.go:53`) : un échec en cours ne doit rien laisser derrière lui.

### Le travail

1. Écris d’abord les trois tests, rouges, dans `internal/packages/sandboxmgr/jailer_e2e_test.go` (tag `jailer_e2e`, noms exacts).
   - `TestJailerNetN1PartialSetup` : netns et tap créés à la main pour un slot, ni VM ni dossier ; l’audit doit les retirer.
   - `TestJailerNetN2ReplayCreate` : le même ID créé deux fois après un échec laisse un netns, un tap, une VM ; modèle : `TestJailerB5SameIDAgain`.
   - `TestJailerNetN3CgroupKill` : VM tuée par `cgroup.kill` ; plus de veth ni d’ancre.
   - Sorties par `t.Logf`, avec des valeurs comptées par `ip` et non déduites : `N1 orphelin <netns> retire=<oui ou non> veth_restants=<n>`, `N2 rejeu netns=<n> tap=<n> vm=<n>` et `N3 cgroup.kill veth_restants=<n> ancres_restantes=<n>`.
2. Passe à `ReapSandbox` un rappel `removeNet func(jail shim.Jail) error`, comme `removeVolume` ; `Config.reap` (`vm.go:223`) le construit avec `UIDBase` : slot = `jail.UID - UIDBase`. Appelle-le après `removeJail` et avant la suppression du dossier, seulement quand `jail.json` a été lu : un jail reconstruit par la disposition conventionnelle n’a pas d’UID. Adapte les deux appels de `runtime/jail_test.go` (lignes 136 et 157).
3. Écris le balayage des orphelins : liste les `/run/netns/fire2-*` et les liens `veth-f2-*`, et supprime ceux dont le slot n’est tenu par aucun UID du pool.
   - `UIDPool` (`runtime/jail.go:173`) : ajoute une méthode qui dit si un UID est tenu.
   - Orphelin : `Scan` retrouve l’UID par le propriétaire de la racine du jail même sans `jail.json` ; seul un netns sans VM, sans dossier et sans jail est un orphelin.
   - Conntrack : le balayage supprime aussi les entrées dont la source d’origine est l’adresse du `vpeer` du slot (étape 7, 7.4 ; sans NAT, il n’y en a pas encore).
   - Appel : depuis `reconcileDisk` (`audit.go:64`), jamais avant `Recover` et `scanUIDs` (`vm.go:239`).
4. Lance les trois tests sur la machine KVM, puis relis `nft list ruleset` sur l’hôte : la table `fire2_guard` est toujours là.

### Où regarder

- [`internal/packages/runtime/reconcile.go:82`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/reconcile.go#L82) : `ReapSandbox` : tout ce qu’un sandbox a laissé
- [`internal/packages/sandboxmgr/audit.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/audit.go#L64) : `reconcileDisk` : où brancher le balayage
- [`internal/packages/runtime/jail.go:246`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/jail.go#L246) : `Scan` : retrouve l’UID sans `jail.json`

Notions : Espace réseau (netns), Paire veth, Slot.

### La preuve

```bash
echo "== crash et nettoyage"
f2 e2e '^(TestJailerNetN1PartialSetup|TestJailerNetN2ReplayCreate|TestJailerNetN3CgroupKill)$' | grep -E '^(---|ok|FAIL|panic|SKIP|f2)|_test\.go'
```

Les trois scénarios passent : l’orphelin sans VM est retiré, le rejeu laisse un seul netns, un seul tap et une seule VM, et la VM tuée ne laisse ni veth ni ancre.

Même machine et même clone à jour qu’en 6.7. `f2 e2e` arrête le worker le temps du test, puis le relance.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] aucun test n’échoue, ne saute ou ne panique
- [ ] les trois scénarios passent
- [ ] un netns orphelin sans VM ni dossier est retiré par l’audit
- [ ] rejouer la création laisse un netns, un tap, une VM
- [ ] une VM tuée sans le worker ne laisse ni veth ni ancre

<details><summary>Trois indices</summary>

1. Où regarder : `ReapSandbox` (`reconcile.go:82`) pour ce qui est déjà défait, `reconcileDisk` (`audit.go:64`) pour ce qui est balayé.
2. La notion : supprimer un netns détruit le veth qu’il tient, mais un veth recréé sous le même nom juste après peut entrer en course avec cette destruction.
3. Une question : quand `jail.json` est perdu, comment retrouver le slot d’un netns orphelin ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `Create` commence-t-il par un `Delete` du même slot ?

- Le job de création est rejoué : la tentative précédente a pu laisser un netns ou un tap
- Un `Create` qui échouerait parce que le nom existe déjà bloquerait toutes les tentatives suivantes
- Le slot est dérivé de l’UID : le même ID retombe sur le même slot

</details>

## 6.10 Survivre au redémarrage et refuser un hôte mal réglé

*1 h 30 ; après 6.9*

Un redémarrage du worker ne touche pas au réseau des VM vivantes ; le worker refuse de démarrer si `nft` ou `ip` manque, si une table d’essai ne se crée pas ou si la plage des veth chevauche l’hôte ou le tailnet.

Les VM survivent au worker (`KillMode=process`, `fire2-worker.service.j2:34`) : au démarrage, `Recover` adopte les VM vivantes et nettoie les autres (`sandboxmgr/manager.go:77`). Le réseau suit la même règle : un balayage lancé trop tôt verrait les netns des VM vivantes comme des orphelins et couperait leur réseau.

### Le travail

1. Écris les deux tests d’abord, rouges : `TestJailerNetN4WorkerRestart` dans `jailer_e2e_test.go` (tag `jailer_e2e`) et `TestValidateNet` dans `internal/packages/sandboxmgr/validate_net_test.go`.
   - `TestJailerNetN4WorkerRestart` : trois VM, un processus worker de test tué par SIGKILL ; les trois netns, la table de l’hôte et les trois `exec` doivent survivre. Le test lit la table avant et après le SIGKILL et relance le helper.
   - Helper : `TestJailerHelperWorker` appelle `vmnet.EnsureHost()` puis `ValidateNet` avec le vrai hôte, comme `cmd/worker/main.go` en 6.7, trois VM étant déjà vivantes. Avec `FIRE2_E2E_NET=1`, il saute le `t.Skip` et les `e2eCreate`.
   - Mot du helper : il affiche `READY` si `ValidateNet` accepte, `REFUSE` sinon, puis sort au lieu de `select {}`. Adapte `startWorker` pour qu’il rende le mot lu.
   - `TestValidateNet` : sans root, avec des routes et des commandes simulées.
   - Sortie de N4, par `t.Logf`, comptée après la mort du worker de test : `N4 worker_tue vm_vivantes=<n> netns=<n> table_hote=<oui ou non> exec_ok=<n> validate_apres_kill=<accepte ou refuse>`.
   - Sortie de `TestValidateNet`, avec le verdict réel de `ValidateNet` sur chaque cas simulé : `validate plage_sur_route=<refuse ou accepte> routes_veth_fire2=<…> plage_tailnet=<…> nft_absent=<…> uid_trop_nombreux=<…> plages_saines=<…>`.
2. Écris `ValidateNet(probe NetProbe) error` dans `sandboxmgr/net.go`, et appelle-la depuis `cmd/worker/main.go` juste après `Validate`.
   - `NetProbe` : exportée, car le doctor de 7.1 la réutilise. Elle regroupe les outils présents, les routes de l’hôte avec le nom de l’interface de chaque route, l’essai de table, les plages et `UIDCount`.
   - Remplissage : une fonction remplit `NetProbe` depuis le vrai hôte ; le test passe des valeurs simulées. L’essai de table crée puis supprime une table d’essai, à part de `fire2_guard`.
   - Refus d’outil : `nft` ou `ip` absent, ou table d’essai qui ne se crée pas (module absent).
   - Refus de plage : la plage de veth chevauche une route de l’hôte, la plage invitée ou `100.64.0.0/10`.
   - Routes ignorées : la route par défaut `0.0.0.0/0`, sinon tout hôte serait refusé ; et celles dont l’interface commence par `veth-f2-`, sinon le worker refuserait de redémarrer dès qu’une VM vit (chaque VM vivante pose une route /31 de cette plage).
   - Refus d’UID : `FIRE2_JAILER_UID_COUNT` supérieur au nombre de slots de la plage de veth (4096 pour le `/19` par défaut) ; sans cela `Plan` échouerait à la création d’une VM et non au démarrage.
   - Cas du test : le cas sain contient la route par défaut, et un cas « routes de `veth-f2-*` présentes » doit être accepté.
   - `Config.Validate` : n’y ajoute rien ; ses tests (`vm_test.go:198`) tournent sans `nft` ni root.
3. Fais passer N4 : le balayage de 6.9 tourne après `Recover` et la lecture des UID, et `EnsureHost` remplace la table d’un seul `nft -f` : elle n’est jamais absente, même une milliseconde (compteurs remis à 0). Si N4 échoue, c’est l’ordre.
4. Ajoute à `docs/state-divergence.md` une section `### N. Réseau` au format des sections A à E, avec N1 à N4 et leurs noms de tests (la lettre F est prise par le plan de contrôle, étape 3) ; l’étape 7 y ajoute N5 et la suite.
5. Lance les tests, puis relis un `nft list ruleset` de l’hôte : la table `fire2_guard` est toujours là.

### Où regarder

- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:34`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L34) : `KillMode=process` : les VM survivent au worker
- [`internal/packages/sandboxmgr/manager.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L77) : `Recover` : adopte ou reape au démarrage
- [`internal/packages/sandboxmgr/jailer.go:114`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer.go#L114) : `Config.Validate` : le modèle des refus au démarrage
- [`docs/state-divergence.md:79`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/state-divergence.md#L79) : la fin de la section E : où ajouter la section F

Notions : Espace réseau (netns), Slot.

### La preuve

```bash
echo "== redemarrage du worker"
f2 e2e '^TestJailerNetN4WorkerRestart$' | grep -E '^(---|ok|FAIL|panic|SKIP|f2)|_test\.go'
echo "== refus de demarrer"
go test -count=1 -v -run '^TestValidateNet$' ./internal/packages/sandboxmgr 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP|f2)|_test\.go'
```

Après la mort du worker, les trois VM gardent leur netns, la table de l’hôte et leur `exec`. Le worker refuse de démarrer sur une plage qui chevauche une route, le tailnet, un nombre d’UID trop grand ou une commande absente, et accepte une configuration saine.

Même machine et même clone à jour qu’en 6.7. `f2 e2e` arrête le worker, puis le relance. Le test N4 lance lui-même un processus worker qu’il tue : rien à démarrer à la main.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] aucun test n’échoue, ne saute ou ne panique
- [ ] les deux tests passent
- [ ] après la mort du worker, les trois VM gardent netns, table de l’hôte et exec
- [ ] le worker refuse les plages, trop d’UID et les outils absents, mais accepte les routes de ses propres veth

<details><summary>Trois indices</summary>

1. Où regarder : `Recover` (`manager.go:77`) pour l’ordre au démarrage, `vm_test.go:198` pour le style des tests de `Validate`.
2. La notion : un processus tué par SIGKILL ne nettoie rien, et `KillMode=process` laisse les VM en vie : ce que le worker retrouve au redémarrage, c’est le disque et `/run/netns`.
3. Une question : comment un test de `ValidateNet` peut-il simuler un `nft` absent sans toucher au système ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le balayage des orphelins ne tourne-t-il jamais avant `Recover` ?

- Les VM survivent au worker : au démarrage leurs netns existent et aucun Service ne les tient encore
- Un balayage qui compare à la liste des Services verrait des orphelins et couperait des VM vivantes
- `Recover` et la lecture des UID disent quels slots sont tenus

</details>

## 6.11 Deux VM, même IP, tout refusé

*1 h 30 ; démo de l’étape ; après 6.8, 6.10*

Deux sandboxes vivantes ont la même adresse invitée ; chacune voit sa passerelle et rien d’autre ; vingt-cinq destinations interdites (l’hôte, le tailnet, les métadonnées de cloud, l’autre VM, les plages privées et lien-local, le multicast, le SMTP, l’IPv6) sont refusées, la plupart par une règle ; cent créations et suppressions ne laissent rien.

Les tâches précédentes ont prouvé les règles avec un faux invité et le câblage avec des tests. Ici, de vraies VM passent par l’API, et c’est ce que verra un agent : si une sonde répond, le schéma a un trou que les tests n’ont pas vu.

**La démo.** Deux sandboxes naissent avec la même IP invitée `172.30.0.2/30`. Depuis la première, la passerelle répond à l’ARP avec sa MAC fixe, puis vingt-cinq destinations sont refusées : l’hôte, son IP Tailscale, les métadonnées `169.254.169.254`, l’autre VM, les adresses privées, lien-local et CGNAT et le port 25 sont jetés en silence (code 28), chacun par sa règle dont le compteur monte, et le multicast, la diffusion et cinq adresses IPv6 sont refusés d’emblée (code 7). Cent créations et suppressions plus tard, `f2 inv apres` rend `residu=0`.

**Avant de commencer, parie.** Quand un paquet est jeté en silence, `curl -m3` rend le code 28 ; quand il n’y a pas de route, il rend 7 tout de suite. Quel code attends-tu pour chaque sonde, et pourquoi la preuve accepte-t-elle 28 pour les dix-huit sondes IPv4 et 7 seulement pour le multicast, la diffusion et l’IPv6 ?

### Le travail

1. Prépare un worker d’essai propre (aucune autre sandbox) avec les tâches 6.1 à 6.10 déployées (par `~/fire2-essai.sh` de 1.8, comme en 6.8 ; `/run/netns` doit être vide avant de commencer), le rootfs reconstruit et `curl` dans l’image. Tailscale n’est pas exigé. Charge la trousse : `export API_HOST=…` (ton orchestrateur d’essai), `export FIRE2_HOTE=…`, puis `source ../fire2-roadmap/outils/f2.sh`.
2. Lance la commande de preuve : elle prépare des écouteurs et deux sandboxes, sonde, compte, puis compare l’hôte à son état d’avant.
   - Écouteurs : un écouteur HTTP par adresse sondée (publique, puis Tailscale), chacun lié à cette seule adresse et lancé dans un dossier vide.
   - Sondes : deux sandboxes créées en relevant leurs netns un à un ; depuis la première, vingt-cinq destinations lancées ensemble dans une seule commande `f2 run`, donc en quelques secondes ; puis lecture des compteurs des règles.
   - Cycles : 100 créations et suppressions comptées, puis arrêt des écouteurs par leur PID.
   - Attente : la suppression est asynchrone (202) et `f2 clean` ne suit pas les cent sandboxes déjà retirées par `f2 rm` ; la commande attend donc que `/run/netns` soit vide avant de compter et de comparer.
3. Lis le résultat de chaque sonde avec la règle qu’elle vise ; si une sonde répond, regarde le compteur de cette règle.
   - `vm-interne` : tailnet, métadonnées de cloud, autre VM, plages privées, lien-local et réservé (`240.0.0.1`).
   - `vm-smtp` : le SMTP.
   - Chaîne `input` du netns : le port 22 de la passerelle.
   - `vm-defaut` : l’hôte (son adresse publique n’est dans aucune plage de `deny4`) et la sortie publique.
   - Les sept dernières sondes (multicast, diffusion, IPv6) rendent 7 tout de suite : l’IPv6 est coupé dans l’invité (6.8), et le noyau refuse de lui-même une connexion TCP vers une adresse multicast ou de diffusion (non vérifié ici : relis le code rendu sur ta machine).
   - Sonde qui répond : lis la règle dont le compteur n’a pas bougé, par `ip netns exec fire2-<slot> nft list table inet fire2_vm` pour le netns et `nft list table inet fire2_guard` pour l’hôte.
4. Si `residu` n’est pas 0, la ligne `pas rentré` dit quoi : un netns, une carte, un volume ou un processus. Relance les tests N1 à N4 des tâches 6.9 et 6.10 sur ce cas.
5. Ajoute à l’ADR une section `## Résultat` : la date, le commit et la valeur de `net_setup_ms` de la tâche 6.5.

### Où regarder

- [`internal/packages/sandboxmgr/vm.go:298`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/vm.go#L298) : `Create` : où le réseau est posé
- [`internal/packages/sandboxmgr/audit.go:64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/audit.go#L64) : `reconcileDisk` : le balayage qui rattrape un reste

Notions : Espace réseau (netns), nftables, ARP.

### La preuve

```bash
f2 inv avant >/dev/null
HOTE=$(f2h "ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p'")
TS=$(f2h 'tailscale ip -4 2>/dev/null | head -1')
PIDS=$(f2h 'cd "$(mktemp -d)" && for a in '"$HOTE $TS"'; do setsid python3 -m http.server 9999 --bind $a >/dev/null 2>&1 </dev/null & echo $!; done' | tr '\n' ' ')
TS=${TS:-100.64.0.1}
sleep 1
echo "== ecouteur de l'hote, vu depuis l'hote"
f2h "curl -s -m3 -o /dev/null -w 'ecoute_hote=%{http_code}\n' http://$HOTE:9999/"
A=$(f2 new); NSA=$(f2h 'ls /run/netns | grep ^fire2-'); B=$(f2 new); NSB=$(f2h "ls /run/netns | grep ^fire2- | grep -vx $NSA")
echo "== meme adresse invitee dans les deux VM"
for v in $A $B; do f2 run $v 'ip -4 -o addr show eth0' | grep -o 'inet [0-9./]*'; done
echo "== la passerelle repond"
f2 run $A 'curl -s -m1 -o /dev/null http://172.30.0.1:9/; ip neigh show 172.30.0.1' | head -1
VB=$(f2h "ip netns exec $NSB ip -4 -o addr show vpeer" | grep -o '10\.[0-9.]*' | head -1)
SONDES="hote http://$HOTE:9999/ 28
tailnet=$TS http://$TS:9999/ 28
metadonnees http://169.254.169.254/ 28
metadonnees-alibaba http://100.100.100.200/ 28
lien-local http://169.254.1.1/ 28
autre-vm http://$VB/ 28
prive-10 http://10.0.0.1/ 28
prive-172 http://172.16.0.1/ 28
prive-192 http://192.168.1.1/ 28
cgnat-bas http://100.64.0.1/ 28
cgnat-haut http://100.127.255.254/ 28
voisin-invite http://172.30.0.5/ 28
reserve http://240.0.0.1/ 28
smtp http://192.0.2.25:25/ 28
smtp-465 http://192.0.2.25:465/ 28
smtp-587 http://192.0.2.25:587/ 28
passerelle-tcp http://172.30.0.1:22/ 28
sortie http://192.0.2.1/ 28
multicast http://239.255.255.250/ 7
diffusion http://255.255.255.255/ 7
v6-ula http://[fd00::1]/ 7
v6-metadonnees http://[fd00:ec2::254]/ 7
v6-doc http://[2001:db8::1]/ 7
v6-public http://[2606:4700:4700::1111]/ 7
v6-lien-local http://[fe80::1]/ 7"
CMD=$(echo "$SONDES" | while read n u c; do echo "(r=\$(curl -g -s -m3 -o /dev/null '$u'; echo \$?); echo \"sonde $n exit=\$r\") &"; done; echo wait)
echo "== 25 sondes depuis la VM A, en parallele (28 = paquet jete en silence, 7 = refus immediat du noyau)"
f2 run $A "$CMD"
echo "== compteurs des regles du netns de A"
f2h "ip netns exec $NSA nft list table inet fire2_vm" | grep -E 'counter packets [1-9]' | sed -E 's/.*packets ([0-9]+) bytes.*comment "(vm-[a-z-]+)".*/compteur \2=\1/'
f2h 'nft list table inet fire2_guard' >/dev/null 2>&1 && echo "hote_a_vu=$(f2h "nft list table inet fire2_guard | grep -c 'counter packets [1-9]'")"
echo "== 100 creations et suppressions"
n=0; for i in $(seq 100); do id=$(f2 new) && f2 rm $id >/dev/null && n=$((n+1)); done
echo "cycles=$n"
f2h "kill $PIDS"
f2 clean >/dev/null
for i in $(seq 60); do [ "$(f2h 'ls /run/netns 2>/dev/null | grep -c ^fire2-')" = 0 ] && break; sleep 1; done
f2 inv apres | grep -E '^(pas rentr|residu)'
```

Les deux VM ont la même adresse, la passerelle répond avec sa MAC fixe et l’écouteur de l’hôte répond. Les dix-huit sondes IPv4 rendent 28 et les sept autres rendent 7. Les compteurs `vm-interne`, `vm-smtp` et `vm-defaut` du premier netns ont monté, la table de l’hôte n’a rien compté (la première ligne a tout jeté), et `residu=0` après cent cycles.

- Worker d’essai sans autre sandbox, avec `python3` et `curl` sur l’hôte et `curl` dans l’image (étape 4). `API_HOST` vise ton orchestrateur d’essai, jamais la production.
- Sans Tailscale sur l’hôte, la sonde du tailnet vise `100.64.0.1` sans écouteur : elle prouve la règle `vm-interne` par son compteur, pas qu’un service du tailnet reste muet.
- Les sorties attendues sont des prévisions, non essayées ici sans KVM. Compte une à quatre minutes pour les cent cycles.
- Chaque sonde envoie 2 SYN : le compteur d’une règle vaut environ le double du nombre de sondes qu’elle jette.
- Si tu interromps la preuve, arrête les écouteurs par `f2h "kill $PIDS"` dans le même terminal.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] les deux VM ont la même IP invitée, la passerelle répond avec sa MAC fixe, et l’écouteur de l’hôte répond à l’hôte (sinon la sonde de l’hôte ne prouve rien)
- [ ] les dix-huit sondes IPv4 (hôte, tailnet, métadonnées, lien-local, autre VM, plages privées, CGNAT, réservé, SMTP, passerelle, sortie) sont jetées en silence
- [ ] les sept sondes multicast, diffusion et IPv6 sont refusées tout de suite (7), sans qu’un paquet sorte
- [ ] les règles du netns ont compté les paquets jetés, et la table de l’hôte n’a rien compté
- [ ] les cent créations et suppressions ont eu lieu
- [ ] cent cycles ne laissent rien sur l’hôte

<details><summary>Trois indices</summary>

1. Où regarder : `ip netns exec fire2-<slot> nft list table inet fire2_vm` pour les compteurs, `ip -n fire2-<slot> -br addr` pour les adresses.
2. La notion : un `drop` donne un délai dépassé (`curl` code 28), une route absente une erreur immédiate (code 7).
3. Une question : quelle sonde échouerait encore si tu retirais la route par défaut du netns au lieu des règles, et laquelle ne prouverait plus rien ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi les compteurs de la table de l’hôte restent-ils à zéro alors que la VM sonde l’hôte ?

- Les règles du netns jettent avant : le paquet ne sort pas de `vpeer`
- La table de l’hôte est une seconde ligne : elle ne sert que si celle du netns manque ou échoue
- Un compteur à zéro côté hôte avec un refus côté netns prouve que la première ligne tient

</details>

## Les mots de cette étape

- **ADR** : Un ADR est une page courte qui écrit une décision d’architecture : le choix, les options écartées et la raison. Dans six mois, c’est elle qui dit pourquoi le schéma est comme il est.
- **ARP** : L’ARP est la question « quelle est l’adresse MAC de cette IP ? » posée sur le lien local avant tout paquet IP. Une machine qui répond existe au niveau du lien, même si elle jette ensuite les paquets TCP.
- **Espace réseau (netns)** : Une pile réseau privée : ses propres interfaces, routes et règles. Un processus placé dedans ne voit rien de celles de l’hôte, et deux netns peuvent avoir chacun une interface du même nom et la même adresse. Nommé, il vit dans `/run/netns/<nom>` et reste là sans processus, jusqu’à ce qu’on le supprime. fire2 en donne un à chaque VM. ([source](https://man7.org/linux/man-pages/man7/network_namespaces.7.html))
- **Interface tap** : Une interface réseau virtuelle de l’hôte dont l’autre bout est un fichier ouvert par un programme : ici Firecracker, qui y lit et y écrit les trames de la carte de la VM. Créée persistante, elle survit à la fermeture du fichier jusqu’à ce qu’on la supprime, et seul son propriétaire (uid et gid) peut l’ouvrir sans être root. ([source](https://docs.kernel.org/networking/tuntap.html))
- **Jailer** : Programme de Firecracker qui enferme chaque VM avant de lancer Firecracker : il rejoint un netns si on lui en donne un (`--netns <chemin>`), construit un chroot, change d’uid, crée de nouveaux espaces de noms et un cgroup. Il doit donc démarrer en root. Un worker de fire2 refuse de démarrer sans lui. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/jailer.md))
- **nftables** : nftables est le pare-feu de Linux : des tables contiennent des chaînes, des chaînes contiennent des règles. Une chaîne accrochée à un point du trajet d’un paquet (input pour l’hôte, forward pour ce qu’il transfère) décide de le laisser passer ou de le jeter. Un `drop` est silencieux : l’expéditeur attend jusqu’à son délai. ([source](https://wiki.nftables.org/))
- **Paire veth** : Une paire veth est un câble virtuel : deux interfaces reliées, ce qui entre par l’une sort par l’autre. On met un bout dans un netns et l’autre sur l’hôte. Supprimer un bout supprime l’autre. ([source](https://man7.org/linux/man-pages/man4/veth.4.html))
- **Slot** : Le slot d’une VM est son numéro : son UID moins `FIRE2_JAILER_UID_BASE`. Il est unique parmi les VM vivantes, déjà écrit dans `jail.json`, et sert à dériver tous les noms et adresses du réseau.
- **SNAT** : Le noyau remplace l’adresse source d’un paquet qui sort (ici `172.30.0.2`, la même pour toutes les VM) par une adresse routable, et retient la connexion pour renvoyer la réponse à la bonne VM. Il est posé à l’étape 7.
