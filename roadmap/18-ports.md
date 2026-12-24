<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 18. Voir le port 3000

[Feuille de route](../ROADMAP.md#étape-18-voir-le-port-3000) · [avant : 17. La v1.0, mesurée et montrée](17-v1-0.md) · [après : 19. Une liste de domaines](19-domaines.md)

Aujourd’hui rien ne sert un port : `port` est tiré au hasard entre 10000 et 59999 (`defaultSandboxPort`, `http.go:635`), `preview_url` est recopié tel que le client l’envoie (`http.go:193`) et aucun code ne route du trafic vers la VM. Un agent qui lance `npm run dev` dans la sandbox ne peut donc pas montrer le résultat à un humain. L’étape vient après la sortie sur Internet (étape 7) et les processus de fond (étape 8), car un aperçu suppose un serveur qui tourne en fond. Elle est à la carte : l’agent de dev s’en passe avec `curl localhost:3000` dans la VM.

**À la fin** : fire2 sert le port d’un serveur lancé dans une sandbox à une adresse `<port>-<id>.<domaine>`, derrière un jeton, même avec `network: off`, avec un plafond de tunnels par sandbox, et la console l’affiche.

**Si tu t’arrêtes ici** : Après la tâche 18.8 (qui suit 18.7, le plafond de tunnels), un aperçu marche par `curl` avec un jeton, pour une page ou une API, et le worker borne les tunnels par sandbox ; la tâche 18.9 durcit le jeton, 18.11 affiche l’aperçu dans la console ; 18.10 (en option) ajoute le WebSocket et rend le plafond réglable.

| Tâche | Durée |
|---|---|
| [18.1 Écrire le nom d’hôte et le jeton](#181-écrire-le-nom-dhôte-et-le-jeton) | 1 h 15 |
| [18.2 Un tunnel TCP dans l’agent](#182-un-tunnel-tcp-dans-lagent) | 1 h 30 |
| [18.3 Ouvrir un port de la VM depuis le worker](#183-ouvrir-un-port-de-la-vm-depuis-le-worker) | 1 h 15 |
| [18.4 Relayer un port par un appel gRPC en flux](#184-relayer-un-port-par-un-appel-grpc-en-flux) | 1 h 30 |
| [18.5 Rendre vrais port, preview_url et jeton](#185-rendre-vrais-port-preview_url-et-jeton) | 1 h 30 |
| [18.6 Écrire le proxy d’aperçu](#186-écrire-le-proxy-daperçu) | 1 h 45 |
| [18.7 Plafonner les tunnels par sandbox](#187-plafonner-les-tunnels-par-sandbox) | 1 h |
| [18.8 Brancher le proxy sur le worker](#188-brancher-le-proxy-sur-le-worker) | 1 h 30 |
| [18.9 Exiger le jeton sur chaque aperçu](#189-exiger-le-jeton-sur-chaque-aperçu) | 1 h 30 |
| [18.10 WebSocket et plafond réglable](#1810-websocket-et-plafond-réglable) | 1 h 30 |
| [18.11 Afficher l’aperçu dans la console](#1811-afficher-laperçu-dans-la-console) | 1 h 45 |

## 18.1 Écrire le nom d’hôte et le jeton

*1 h 15 ; après 7.9, 8.14, 9.14*

Un paquet `internal/packages/preview` sait lire `<port>-<id>.<domaine>` et le fabriquer, signer un jeton (sandbox, port, expiration) et le vérifier, et le prouve par des tests.

Les identifiants de sandbox sont des UUID (identifiants de 36 caractères, 32 hexadécimaux et 4 tirets ; `IsSandboxID` l’exige) : la lecture d’E2B coupe l’étiquette au deuxième tiret et ne garderait que 8 caractères de l’UUID. Un jeton qui ne lie pas le port ouvrirait tous les ports de la VM (22, outils de debug) : tout cela se règle avant le proxy, sans VM.

**Avant de commencer, parie.** Un hôte `3000-<id>.preview.test:8081` : après avoir retiré `:8081` et le domaine, que reste-t-il, et que rendrait un `strings.Split(label, "-")` si l’id gardait ses tirets ?

### Le travail

1. Écris d’abord `internal/packages/preview/host_test.go` et `token_test.go`, puis lance-les : ils ne compilent pas encore.
   - `TestParseHost`, hôtes : un hôte valide avec et sans `:8081` collé au nom, puis avec des majuscules.
   - `TestParseHost`, ports : le port 0, le port 65536 et un port qui n’est pas un nombre.
   - `TestParseHost`, identifiants : un id de 36 caractères avec tirets, un id de 31 caractères.
   - `TestParseHost`, domaines : le domaine seul (`preview.test`) avec et sans port, un sous-domaine mal formé (`api.preview.test`), un autre domaine, `x.preview.test.evil.example` et `evilpreview.test`. Le domaine doit finir l’hôte, point compris. Erreurs attendues : `ErrNotPreviewHost` hors du domaine, une autre pour le sous-domaine mal formé.
   - `TestHostRoundTrip` : fabriquer l’hôte d’un UUID et d’un port, le relire, retrouver les mêmes valeurs.
   - `TestPreviewToken` : un jeton valide, celui d’un autre id, celui d’un autre port, un jeton expiré, un caractère changé, un jeton vide ou tronqué, un autre secret.
2. Écris `host.go` avec `HostLabel(port int32, sandboxID string) string` et `ParseHost(host, domain string) (port int32, sandboxID string, err error)`.
   - `HostLabel` rend `<port>-<32 hexadécimaux>`, c’est-à-dire l’UUID sans tirets. `ParseHost` rend l’UUID avec tirets.
   - Un port valide va de 1 à 65535.
   - Seul `<port>-<32 hexadécimaux>.<domaine>` est un hôte d’aperçu.
   - Hôte hors du domaine (autre domaine, `evilpreview.test`) ou domaine seul, avec ou sans port : `ErrNotPreviewHost`. L’hôte ordinaire de l’API (`localhost:8081` quand le domaine est `localhost`) n’est jamais pris pour un aperçu.
   - Hôte sous le domaine mais mal formé (`api.preview.test`, port 0, id de 31 caractères) : une autre erreur, que 18.6 distingue de `ErrNotPreviewHost` pour choisir `next` ou `401`.
3. Écris `token.go` : `Mint(secret []byte, sandboxID string, port int32, exp time.Time) string` et `Verify(secret []byte, sandboxID string, port int32, token string, now time.Time) bool`. Forme proposée : `<exp en secondes>.<hex de HMAC-SHA256(secret, id + "." + port + "." + exp)>`. Compare avec `hmac.Equal`, jamais avec `==`.
4. Ne lis aucune variable d’environnement dans ce paquet : le domaine et le secret arrivent par arguments (la tâche 18.5 les lit). Le paquet n’importe ni la base ni gRPC, pour que ses tests tournent sans rien.
5. Relance les tests jusqu’au vert, puis `go vet ./internal/packages/preview/`.

### Où regarder

- [`internal/packages/runtime/reconcile.go:23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/reconcile.go#L23) : `IsSandboxID` : la forme d’un id de sandbox (UUID de 36 caractères)
- [`internal/packages/orchestrator/http.go:175`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L175) : où l’id d’une sandbox naît : `uuid.NewString()`
- [`e2b shared/pkg/proxy/host.go:214-238`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/host.go#L214-L238) : la lecture de l’hôte d’E2B : coupe au deuxième tiret, valable pour des ids sans tirets seulement

Notions : HMAC, En-tête Host.

### La preuve

```bash
echo "== tests du paquet preview"
go test -count=1 -v -run 'TestParseHost|TestHostRoundTrip|TestPreviewToken' ./internal/packages/preview/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les trois tests passent, sans `SKIP`, et le paquet se termine par `ok`.

- [ ] La lecture de l’hôte passe ses cas (UUID sans tirets, port 0, domaine voisin)
- [ ] Fabriquer puis relire un hôte rend les mêmes valeurs
- [ ] Le jeton faux, expiré, altéré, d’une autre sandbox ou d’un autre port est refusé
- [ ] Le paquet se termine par `ok`
- [ ] Aucun test échoué, sauté ou absent

<details><summary>Trois indices</summary>

1. Regarde comment `IsSandboxID` valide un id, et ce que `strings.Split` rend sur un UUID avec tirets.
2. HMAC : une signature qui dépend d’un secret ; `crypto/hmac` et `hmac.Equal` pour comparer sans fuite de temps.
3. Quelle chaîne signes-tu exactement : si l’id ou le port n’en font pas partie, que se passe-t-il quand un jeton sert pour une autre sandbox ou un autre port ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi vérifier le jeton avant de chercher la sandbox dans la base ?

- Un jeton est vérifiable avec le secret et l’id seulement, sans lecture
- Un hôte inconnu et un jeton faux donnent la même réponse : personne n’apprend quelles sandboxes existent
- Une requête sans jeton ne coûte aucune requête SQL

</details>

## 18.2 Un tunnel TCP dans l’agent

*1 h 30 ; après 9.14*

L’agent de la VM écoute sur un second port vsock, ouvre `127.0.0.1:<port>` dans la VM quand l’hôte le demande et copie les octets dans les deux sens. Un serveur lié à `127.0.0.1` est joignable depuis l’hôte, sans réseau.

Aujourd’hui rien ne sort de la VM sauf l’`exec`. Passer par l’adresse de la VM (DNAT, une règle de réseau qui redirige un port vers l’adresse de la VM, comme E2B) n’atteint pas un serveur lié à `127.0.0.1`, ce que font par défaut les serveurs de développement : E2B lance un `socat` par port pour y remédier. Un relais dans l’agent atteint les deux cas et marche avec `network: off`.

**Avant de commencer, parie.** Combien de lignes `OK` l’hôte lit-il avant le premier octet de la page, et qui écrit chacune ?

### Le travail

1. Écris d’abord `internal/packages/agent/tunnel_test.go`, sur le modèle de `newTestClient` (`grpc_server_test.go:24`), puis lance-le : il ne compile pas encore.
   - Décor : un listener en mémoire et un faux serveur TCP sur `127.0.0.1:0`.
   - `TestTunnelCopiesBytes` : un écho dans les deux sens, dont un cas où la requête arrive dans le même envoi que la ligne `PORT`.
   - `TestTunnelServerCloseEndsAll` : le serveur de la VM ferme, l’agent ferme toute la connexion vers l’hôte et les deux copies s’arrêtent.
   - `TestTunnelClosedPort` : réponse `ERR`, puis connexion fermée.
   - `TestTunnelRefusesBadHeader`, en table : `PORT 0`, `PORT 70000`, `PORT 3000 10.0.0.1`, `HOST x`. Une ligne `ERR ...` est lue avant la fermeture.
   - Même test, ligne trop longue : 64 octets sans fin de ligne, fermeture directe et aucune réponse.
2. Écris `internal/packages/agent/tunnel.go` : `ServeTunnel(l net.Listener)` accepte les connexions, une goroutine chacune, et relaie les octets vers `127.0.0.1`.
   - En-tête : la connexion envoie une ligne `PORT <n>`, en 5 s au plus et 64 octets au plus.
   - Lecture de la ligne : lis octet par octet jusqu’à `\n`, ou passe le reste du tampon à la copie. Un `bufio.Reader` avalerait le début de la requête HTTP, qui peut arriver dans le même paquet.
   - Refus : l’agent refuse tout ce qui n’est pas un entier de 1 à 65535. L’agent ne lit jamais d’adresse : la cible est toujours `127.0.0.1`.
   - Réponse à un refus : `ERR <raison>` sur une ligne avant la fermeture. Sans fin de ligne après 64 octets ou 5 s, la fermeture est directe.
   - En-tête valide : l’agent ouvre la connexion (3 s), répond `OK` ou `ERR <raison>` sur une ligne, puis copie dans les deux sens.
   - Fermetures : quand le serveur de la VM ferme, l’agent ferme la connexion vsock. Quand l’hôte ferme, il ferme la connexion TCP.
   - Demi-fermeture : Firecracker n’en a pas côté hôte (`connection.rs:229-243`), l’agent ne s’en sert pas.
3. Dans `cmd/agent/main.go`, ajoute `tunnelVsockPort = 1025` à côté de `vsockPort` (`main.go:13`), une seconde écoute `vsock.Listen` et un `go agent.ServeTunnel(...)` avant le serveur gRPC. Si l’écoute échoue, journalise et continue : l’`exec` ne doit pas dépendre du tunnel. Ajoute `port.tunnel` à `GetInfo` (8.1) : c’est ce que le worker vérifiera en 18.3.
4. Reconstruis l’image dev avec `make image NAME=dev` (9.3), puis lance `~/fire2-essai.sh` (1.8) : il l’importe dans le pool et redéploie le worker.
   - Raison : l’agent vit dans l’image, et un agent ancien n’annonce pas `port.tunnel`.
   - Les sandboxes déjà créées gardent l’ancien agent : crée-en une neuve.
   - Hôte : installe `netcat-openbsd` s’il manque (`nc -U`). Demande d’abord, car c’est un changement du système de la machine.
5. Lance la preuve : elle ouvre la même connexion que fera le worker (18.4) sur `exec.sock` du jail, à la main.

### Où regarder

- [`cmd/agent/main.go:13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L13) : `vsockPort = 1024` : le port du gRPC, à ne pas réutiliser pour des octets bruts
- [`cmd/agent/main.go:23`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/agent/main.go#L23) : `vsock.Listen` : le modèle de la seconde écoute
- [`internal/packages/runtime/client.go:302-338`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L302-L338) : le `dialer` de l’hôte : `CONNECT <port>`, attente du `OK`, délais
- [`firecracker docs/vsock.md:63-76`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md#L63-L76) : le protocole `CONNECT` et `OK`, et la limite de 1023 connexions
- [`e2b envd/internal/port/forward.go:524-528`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/port/forward.go#L524-L528) : ce qu’E2B fait à la place : un `socat` par port (à ne pas copier)
- [`firecracker src/vmm/src/devices/virtio/vsock/csm/connection.rs:229-243`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/vsock/csm/connection.rs#L229-L243) : un EOF lu sur le socket hôte ferme les deux sens côté invité : pas de demi-fermeture côté hôte

Notions : vsock, Bouclage (127.0.0.1).

### La preuve

```bash
tunnel() {  # tunnel ID 'PORT 3000' 'requête brute'
  f2h "s=\$(find /srv/jailer -path '*/firecracker/$1/root/exec.sock' -print -quit 2>/dev/null); printf 'CONNECT 1025\n$2\n$3' | nc -U -w 3 \"\$s\"" | tr -d '\r'
}
echo "== tests de l'agent"
go test -count=1 -v -run 'TestTunnel' ./internal/packages/agent/ 2>&1 | grep -E '^(--- |FAIL|panic)'
id=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2 api POST "/api/sandboxes/$id/processes" '{"command":["/bin/sh","-c","cd /tmp && echo fire2-tunnel-ok > index.html && exec python3 -m http.server 3000 --bind 127.0.0.1"],"tag":"web"}' >/dev/null
sleep 2
echo "== serveur lié à 127.0.0.1:3000 dans la VM"
echo "tunnel_corps_vu=$(tunnel "$id" 'PORT 3000' 'GET / HTTP/1.0\r\n\r\n' | grep -c 'fire2-tunnel-ok')"
echo "== port fermé"
echo "tunnel_port_ferme_refuse=$(tunnel "$id" 'PORT 3001' '' | grep -c '^ERR')"
echo "== cible hors de la boucle locale"
echo "tunnel_cible_externe_refusee=$(tunnel "$id" 'PORT 3000 10.0.0.1' '' | grep -c '^ERR')"
f2 clean
```

Les quatre tests de l’agent passent, la page de la VM arrive par le tunnel, un port fermé et une cible hors de la boucle locale reçoivent `ERR`.

- L’orchestrateur et le worker d’essai tournent, `FIRE2_HOTE` est posé pour `f2h`, et l’image `dev` est reconstruite avec le nouvel agent et réimportée dans le pool (9.6).
- Le chemin du socket suit le code : le jail porte l’id de la sandbox (`jail.go:41`), la base est `FIRE2_JAILER_CHROOT_BASE` (`/srv/jailer` par défaut), et le dossier du binaire `firecracker` suit `FIRECRACKER_BIN`. Si ta machine change la base ou le dossier du binaire, adapte le `find`.
- Chaque appel dure environ 3 s (`nc -w 3`) : sur un faux socket Unix, `nc` n’a pas coupé la réponse à la fin de son entrée. Non vérifié contre un vrai Firecracker.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les tests du tunnel passent (écho, fermeture par le serveur, port fermé, en-tête refusé)
- [ ] La page d’un serveur lié à 127.0.0.1 arrive par le tunnel
- [ ] Un port où rien n’écoute reçoit `ERR`
- [ ] Une cible autre que la boucle locale est refusée
- [ ] Aucun test échoué

<details><summary>Trois indices</summary>

1. `docs/vsock.md` de Firecracker : qui écrit `CONNECT`, qui répond `OK`, ce que devient la connexion ensuite.
2. Côté hôte, Firecracker n’a pas de demi-fermeture : un EOF lu sur le socket Unix ferme les deux sens de la connexion de la VM. Côté VM, `CloseWrite` de TCP existe encore.
3. Quand les deux sens de copie finissent-ils, et que doit faire l’agent de l’autre sens à ce moment-là pour ne pas laisser une goroutine pendante ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’agent ne lit-il que le numéro du port, et jamais l’adresse à joindre ?

- Le worker est de confiance mais l’agent est dans la VM : une adresse libre ferait de la VM un relais vers le réseau de l’hôte ou le tailnet
- La cible fixe `127.0.0.1` borne ce que le tunnel peut atteindre aux serveurs de la VM elle-même
- Le même contrôle sert de garde si un jour le worker relaie une valeur venue d’un client

</details>

## 18.3 Ouvrir un port de la VM depuis le worker

*1 h 15 ; après 18.2*

`DialPort` existe dans `runtime`, dans le manager et dans `WorkerService` : il rend un `net.Conn` vers un port de la boucle locale de la VM, avec les mêmes refus que l’`exec`.

Le seul chemin vers la VM est l’`exec` (`ExecInSandbox`, unaire). Sans une couche `DialPort` qui reprend ses refus (sandbox inconnue, pas en marche), un aperçu viserait une VM qui ne répond jamais.

### Le travail

1. Écris d’abord les tests, puis lance-les : ils ne compilent pas encore.
   - `runtime`, `TestDialPort`, sur le modèle de `newFakeExecSocket` (`exec_test.go:68`) : un faux Firecracker et un faux agent qui répond `OK` puis fait écho.
   - Cas `ERR` : le faux agent répond `ERR`, erreur `ErrPortClosed`, distincte d’un agent injoignable.
   - Cas sans `port.tunnel` : le `GetInfo` du faux ne l’annonce pas, aucune connexion n’est ouverte, erreur `FailedPrecondition`.
   - Le faux traite un EOF reçu de l’hôte comme une fermeture totale, comme Firecracker (`connection.rs:229-243`).
   - `sandboxmgr`, `TestManagerDialPortNotRunning` : sandbox inconnue, `ErrSandboxNotFound` ; pas en marche, `ErrSandboxNotRunning`.
2. Écris `runtime.Client.DialPort(ctx, port)` : il généralise le `dialer` (`client.go:302`), ouvre le tunnel et rend le `net.Conn`.
   - Port vsock : le `dialer` le prend en argument (1024 reste pour l’`exec`).
   - Dialogue : envoie `CONNECT 1025`, puis `PORT <n>`, et lit la réponse de l’agent.
   - Contrôle préalable : appelle `GetInfo` comme en 8.7. Sans `port.tunnel`, refuse par `FailedPrecondition` avec `sandbox agent api_level N has no port.tunnel: rebuild the rootfs`, au lieu de laisser la connexion se fermer.
   - Garde les délais du `dialer`.
3. `sandboxmgr.Manager.DialPort(ctx, id, port)` : mêmes gardes que `Exec` (`manager.go:266`), sans tenir le verrou pendant la copie. Ajoute `DialPort` à l’interface `vm` (`vm.go:18`), à `firecrackerVM` et au faux de `vm_test.go`.
4. `WorkerService.DialPort(ctx, sandboxID, port)` dans `internal/packages/worker/sandbox.go`, sur le modèle de `ExecInSandbox` (`sandbox.go:58`) : ajoute-le à l’interface que le serveur gRPC utilise et aux faux du paquet `worker`.
5. Lance les tests, puis `go build ./...`, `go vet ./...` et `go vet -tags integration ./test/divergence/` (ni `go build` ni `go test` ne compilent le banc de divergence).

### Où regarder

- [`internal/packages/runtime/client.go:302-338`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/client.go#L302-L338) : `dialer` : la poignée de main vsock à généraliser
- [`internal/packages/runtime/exec_test.go:68`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/runtime/exec_test.go#L68) : `newFakeExecSocket` : un faux Firecracker qui rend un vrai agent
- [`internal/packages/sandboxmgr/manager.go:263-285`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L263-L285) : `Exec` : les gardes à reprendre pour `DialPort`
- [`internal/packages/worker/sandbox.go:56-58`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/sandbox.go#L56-L58) : `WorkerService.ExecInSandbox` : la couche que les faux de test remplacent
- [`firecracker src/vmm/src/devices/virtio/vsock/csm/connection.rs:229-243`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/vsock/csm/connection.rs#L229-L243) : un EOF lu sur le socket hôte ferme les deux sens côté invité : pas de demi-fermeture côté hôte

Notions : vsock.

### La preuve

```bash
echo "== DialPort : runtime et manager"
go test -count=1 -v -run 'TestDialPort|TestManagerDialPortNotRunning' ./internal/packages/runtime/ ./internal/packages/sandboxmgr/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== tout le dépôt compile avec WorkerService.DialPort"
go build ./... && go vet ./... && go vet -tags integration ./test/divergence/ && echo build=ok
```

Les deux tests passent et le dépôt, ses tests et le banc de divergence compilent.

- [ ] Le tunnel de `runtime` passe : octets dans les deux sens, `ERR` distinct d’un agent injoignable
- [ ] Le manager refuse une sandbox inconnue ou pas en marche
- [ ] Le dépôt, ses tests et le banc de divergence compilent
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. Regarde comment `Exec` du manager vérifie l’état avant de toucher la VM.
2. Le `dialer` de `client.go` : où il envoie `CONNECT`, où il attend `OK`, quels délais il pose.
3. Si `DialPort` rend un `net.Conn` et que la VM s’arrête, qui apprend que la connexion est morte, et quand ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `Manager.DialPort` ne tient-il pas le verrou pendant que les octets passent ?

- Une page peut rester ouverte des minutes : le verrou bloquerait `exec` et la suppression de la même sandbox
- Le verrou sert à lire l’état et à obtenir le client, la copie n’en a pas besoin
- Si la VM s’arrête pendant la copie, c’est la connexion qui casse, pas un verrou qui reste pris

</details>

## 18.4 Relayer un port par un appel gRPC en flux

*1 h 30 ; après 18.3*

Le worker offre un appel gRPC en flux, `TunnelPort` : on lui donne une sandbox et un port, il relaie les octets dans les deux sens, derrière le jeton du worker.

`ExecInSandbox` est unaire (`worker.proto:15`) et ne peut pas porter une page web. Le serveur du worker n’a aujourd’hui qu’un intercepteur unaire (`grpc_client.go:216`), et l’étape 3 doit en ajouter un pour les flux : un intercepteur unaire ne s’applique pas à un appel en flux, donc sans lui `TunnelPort` s’ouvrirait sans jeton sur tout port local de toute VM du worker.

### Le travail

1. Écris d’abord les tests, dans `internal/packages/worker`, sur `bufconn`. `TestTunnelPortRPC` : un aller-retour de 1 Mio dont le sha256 est identique, les trois erreurs, l’annulation du contexte qui ferme la connexion côté VM, et une fin de flux côté client qui ne coupe pas la réponse en cours. `TestTunnelPortRequiresToken` : un appel en flux sans jeton, ou avec le jeton d’un autre worker, rend `codes.Unauthenticated` et n’appelle pas `WorkerService`.
2. Dans `proto/worker/v1/worker.proto`, ajoute `rpc TunnelPort(stream TunnelPortRequest) returns (stream TunnelPortResponse)`, puis régénère avec `make proto`.
   - Appelant : le premier message dit la sandbox et le port, les suivants portent des blocs d’octets.
   - Réponse : le premier message dit `ouvert` ou `port fermé`, les suivants portent des octets.
   - Fin de connexion : Firecracker n’a pas de demi-fermeture côté hôte (`connection.rs:229-243`). La fin d’envoi du client n’a donc aucun effet ; la connexion vsock se ferme quand la réponse finit, quand le client part ou quand le contexte finit.
   - `make proto` télécharge `protoc` 21.12 : le premier passage demande du réseau, ainsi que `curl` et `unzip` installés.
3. Écris `WorkerGRPCServer.TunnelPort` (`grpc_client.go`) : vérifie l’id avec `checkSandboxID`, appelle `s.service.DialPort` (18.3), copie dans les deux sens par blocs de 32 Kio, ferme tout quand le contexte finit.
   - Erreurs : elles suivent `execError` (`grpc_client.go:155`) : inconnue `NotFound`, pas en marche `FailedPrecondition`, agent injoignable `Unavailable` avec un message fixe (l’original nomme des chemins de l’hôte).
   - Agent sans `port.tunnel` : le refus `FailedPrecondition` de 18.3 passe tel quel.
   - Port fermé : `ErrPortClosed` de 18.3 n’est pas une erreur gRPC. Réponds par le premier message `port fermé`, puis termine le flux ; sur succès, envoie `ouvert` avant les octets.
   - Test : ajoute le cas port fermé à `TestTunnelPortRPC`.
4. Vérifie que `TunnelPort` passe par l’intercepteur de flux de jeton : `WorkerServerOptions` de 3.6 en porte un et 3.11 l’installe sur le worker et sur les serveurs des bancs de test (`grpc_client.go:216`, `test/divergence/simworker.go:127`). S’il manque à l’un de ces endroits, ajoute-le (`grpc.ChainStreamInterceptor`).
5. Lance les tests, puis `go build ./...`, `go vet ./...` et `go vet -tags integration ./test/divergence/` : le code généré doit compiler avec le reste, banc de divergence compris.

### Où regarder

- [`internal/packages/worker/grpc_client.go:116`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L116) : `ExecInSandbox` : un appel du worker, et `execError` à la ligne 155
- [`proto/worker/v1/worker.proto:15`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L15) : les appels du worker, tous unaires aujourd’hui
- [`internal/packages/worker/grpc_client.go:216`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L216) : le serveur du worker : `ChainUnaryInterceptor` seul
- [`test/divergence/simworker.go:127`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/simworker.go#L127) : le serveur du banc de divergence : `UnaryInterceptor` seul
- [`firecracker src/vmm/src/devices/virtio/vsock/csm/connection.rs:229-243`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/vsock/csm/connection.rs#L229-L243) : un EOF lu sur le socket hôte ferme les deux sens côté invité : pas de demi-fermeture côté hôte

Notions : vsock.

### La preuve

```bash
echo "== tunnel du worker : appel en flux et jeton"
go test -count=1 -v -run 'TestTunnelPortRPC|TestTunnelPortRequiresToken' ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
echo "== le code généré compile avec le reste"
go build ./... && go vet ./... && go vet -tags integration ./test/divergence/ && echo build=ok
```

Les deux tests passent et tout le dépôt et le banc de divergence compilent avec le code généré.

- [ ] L’appel gRPC relaie 1 Mio sans perte, mappe les erreurs et garde la réponse quand le client finit d’envoyer
- [ ] Un appel en flux sans jeton ou avec le jeton d’un autre worker est refusé
- [ ] Le dépôt, ses tests et le banc de divergence compilent
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. Regarde comment `execError` traduit les erreurs de l’agent, et les intercepteurs du serveur à `grpc_client.go:216`.
2. Les flux bidirectionnels de gRPC en Go : un `Send` et un `Recv` indépendants, chacun dans sa goroutine ; un intercepteur unaire et un intercepteur de flux sont deux choses distinctes.
3. Quand le client HTTP part au milieu d’un transfert, qui l’apprend en premier, et par quel chemin la connexion côté VM se ferme-t-elle ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un appel gRPC en flux et pas une seconde écoute TCP sur le worker ?

- Le worker n’ouvre aucun port de plus : l’authentification et le tailnet du gRPC existant s’appliquent (étape 3), à condition que l’intercepteur couvre aussi les appels en flux
- Un seul chemin pour joindre le worker, donc une seule chose à fermer et à surveiller
- Le flux porte aussi la fin de connexion et les erreurs typées, qu’un TCP brut ne dit pas

</details>

## 18.5 Rendre vrais port, preview_url et jeton

*1 h 30 ; après 18.1*

Créer une sandbox donne un `port` choisi (3000 par défaut, borné) et une `preview_url` calculée par l’API. `GET /api/sandboxes/{id}/preview?port=N` rend, au propriétaire seul, l’adresse de l’aperçu avec son jeton.

Les deux champs mentent aujourd’hui : `port` est un nombre au hasard (`http.go:153` et `:635`) et `preview_url` est ce que le client envoie (`http.go:193`). Le jeton lie le port et doit sortir d’un endroit qui vérifie le propriétaire (comme `exec`, `http.go:545`) : si n’importe qui peut en obtenir un, l’aperçu n’est protégé par rien.

### Le travail

1. Dans `internal/app/config.go`, sur le modèle de `PORT` (`config.go:68`), ajoute quatre variables d’environnement d’aperçu, puis règle l’orchestrateur d’essai.
   - `PREVIEW_DOMAIN` : s’il est vide, les aperçus sont coupés.
   - `PREVIEW_URL_SCHEME` : `https` par défaut.
   - `PREVIEW_SECRET` : 32 octets au moins. L’API refuse de démarrer si le domaine est posé sans secret valable.
   - `PREVIEW_TOKEN_TTL` : 3600 s par défaut.
   - API d’essai : avant de la lancer, mets dans le `.env` de l’orchestrateur d’essai (`~/fire2-api-essai.sh` de 1.7 le lit) `PREVIEW_DOMAIN=localhost`, `PREVIEW_URL_SCHEME=http` et `PREVIEW_SECRET=<32 caractères ou plus>`, puis relance l’API par `bash ~/fire2-api-essai.sh`. L’API d’essai parle en http simple : avec `https`, l’adresse annoncée ne s’ouvre pas.
   - Sans le domaine, `/preview` répond `404`. Avec `localhost`, Chrome et Firefox envoient `*.localhost` vers 127.0.0.1 (non vérifié ici) : l’adresse est `http://3000-<id>.localhost:<port de l'API>/`, avec le port à ajouter à la main.
   - Vrai domaine : il faut un DNS joker `*.<domaine>` et un certificat joker devant l’API (DuckDNS n’en donne pas de simple). C’est hors de cette étape.
2. Écris d’abord les tests : des fonctions pures, puis la route avec de faux dépôts.
   - `TestSandboxPort` : `nil` donne 3000 ; 0, -1 et 65536 donnent une erreur ; 8080 donne 8080.
   - `TestPreviewURL` : le schéma, le port, l’id sans tirets et le domaine.
   - `TestPreviewMint`, sur le modèle de `newExecEnv` (`http_exec_test.go:77`) : le propriétaire reçoit `200` avec `url`.
   - Même test, refus : un autre utilisateur `404` ; pas `running` `409` ; port hors borne `400` ; domaine vide `404`, dont le message nomme `PREVIEW_DOMAIN`.
3. Dans `createSandbox`, passe `Port` de `createSandboxRequest` en `*int32` et calcule `port` et `preview_url` côté API.
   - Raison du `*int32` : avec `int32`, un champ absent et un `0` donnent la même valeur, et refuser `0` ferait rendre `400` à tous les clients qui n’envoient pas de port.
   - `sandboxPort(p *int32) (int32, error)`, fonction pure : `nil` donne la constante 3000 ; `0` et tout ce qui est hors de 1 à 65535 donnent une erreur que le handler traduit en `400`. Elle remplace `defaultSandboxPort`.
   - Tests : mets à jour ceux qui construisent `createSandboxRequest`.
   - `PreviewURL` : calculée avec `preview.HostLabel` (18.1). La valeur envoyée par le client est ignorée : garde le champ du corps pour ne pas casser les anciens clients, sans le lire.
   - Lignes déjà en base : elles gardent leur ancienne valeur. Note-le dans le README, section aperçus.
4. Ajoute la route `r.Get("/{id}/preview", h.previewLink)` dans `Routes()` (`http.go:54`), avec la même chaîne que `exec`.
   - Chaîne : session, propriétaire (un autre utilisateur reçoit `404`, pas `403`), statut `running`.
   - Port : il vient de `?port=`, par défaut celui de la sandbox. Le jeton est `preview.Mint(secret, id, port, exp)` pour ce port.
   - Réponse : `url` (`<schéma>://<port>-<id>.<domaine>/?fire2_preview=<jeton>`), `port` et `expires_at`.
   - Erreurs : celles de la route et le `400` du pas 3 passent par `writeError` (17.8), avec `invalid_request`, `not_found` ou `conflict`. `TestNoPlainHTTPError` échoue pour tout `http.Error(` ajouté à `http.go`.
5. `NewHTTPHandlers` reçoit la configuration d’aperçu : mets à jour `internal/app/app.go` et les tests qui l’appellent.
6. Reconstruis et relance l’API d’essai (avec le `.env` du pas 1) : le redémarrage du pas 1 s’est fait avant que ce code existe. Puis lance la preuve.

### Où regarder

- [`internal/packages/orchestrator/http.go:153`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L153) : `port` : tiré au hasard quand le client n’en donne pas
- [`internal/packages/orchestrator/http.go:635-637`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L635-L637) : `defaultSandboxPort` : `10000 + UnixNano % 50000`
- [`internal/packages/orchestrator/http.go:193`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L193) : `PreviewURL: body.PreviewURL` : recopié sans contrôle
- [`internal/packages/orchestrator/http.go:545`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L545) : le contrôle du propriétaire de `exec`, à reprendre
- [`internal/packages/orchestrator/http_exec_test.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L77) : `newExecEnv` : des dépôts factices et un faux worker, sans base
- [`internal/packages/sandbox/model.go:25`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandbox/model.go#L25) : les champs `port` et `preview_url` du modèle

Notions : HMAC.

### La preuve

```bash
id=$(f2 new '{"runtime":"node","ttl":600}')
echo "== port et preview_url calculés"
f2 api GET "/api/sandboxes/$id" | sed '/^http=/d' | jq -r '"port=\(.port)", "preview_url=\(.preview_url)"'
echo "== le client ne choisit pas preview_url"
id2=$(f2 new '{"runtime":"node","ttl":600,"preview_url":"http://evil.example/"}')
echo "preview_client_ignoree=$(f2 api GET "/api/sandboxes/$id2" | sed '/^http=/d' | jq -r '.preview_url | contains("evil") | not')"
echo "== ports refusés"
f2 api POST /api/sandboxes '{"runtime":"node","port":70000,"ttl":60}' | tail -n 1
f2 api GET "/api/sandboxes/$id/preview?port=0" | tail -n 1
echo "== lien d'aperçu du propriétaire"
f2 api GET "/api/sandboxes/$id/preview?port=8080" | sed '/^http=/d' | jq -r '"lien_port_8080=\(.url | test("^https?://8080-[0-9a-f]{32}\\.[^/]+/\\?fire2_preview="))"'
f2 clean
```

`port` vaut 3000 sans demande, `preview_url` suit la forme `<port>-<id>.<domaine>`, la valeur du client est ignorée, deux ports hors borne reçoivent `400` et le lien du propriétaire porte le jeton.

L’orchestrateur d’essai a été redémarré avec `PREVIEW_DOMAIN=localhost`, `PREVIEW_URL_SCHEME=http` et un `PREVIEW_SECRET` de 32 caractères ou plus, posés dans son `.env`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le port par défaut est 3000, plus un nombre au hasard
- [ ] `preview_url` a la forme `<port>-<id sans tirets>.<domaine>`
- [ ] Une `preview_url` envoyée par le client est ignorée
- [ ] Les ports 70000 (création) et 0 (lien) reçoivent `400`
- [ ] Le lien du propriétaire porte le jeton

<details><summary>Trois indices</summary>

1. Lis `exec` de `http.go:510` à `:553` : l’ordre session, lecture de la ligne, propriétaire, statut.
2. Ce que `uuid.Parse` accepte, et comment retirer les tirets d’un UUID sans perdre l’information (`strings.ReplaceAll`).
3. Que se passe-t-il, pour les anciens clients qui envoient `preview_url`, si tu refuses la requête au lieu d’ignorer le champ ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un autre utilisateur reçoit-il `404` et non `403` sur le lien d’aperçu ?

- Un `403` dit que la sandbox existe : on apprendrait quels ids sont pris
- `exec` et `GET /{id}` répondent déjà `404` dans ce cas : l’API reste cohérente
- Le jeton est une clé : mieux vaut ne rien dire à qui n’y a pas droit

</details>

## 18.6 Écrire le proxy d’aperçu

*1 h 45 ; après 18.1*

`preview.NewHandler` relaie une requête d’aperçu vers un `Dialer` : codes d’erreur, `Host` réécrit, jeton vérifié avant le `Resolver`, plus un adaptateur `net.Conn` autour d’un flux. Tout est prouvé par des tests, sans base ni VM.

Le relais, ses codes et l’adaptateur sont ce qui casse sans bruit : un `CloseWrite` qui ferme trop coupe la réponse, un `Host` inconnu fait répondre `403` à Vite. Avec de faux `Resolver` et `Dialer`, on les teste avant de toucher au worker.

### Le travail

1. Écris d’abord `internal/packages/preview/proxy_test.go`, avec de faux `Resolver` et `Dialer`.
   - `TestProxyForwards` : le `Dialer` rend un `net.Pipe` relié à un `httptest.Server` ; la requête porte un jeton valide, attendu `200` et le corps.
   - `TestProxyStatusMapping` : les erreurs de l’aperçu sont en texte brut, par `http.Error`, jamais en JSON. Sandbox inconnue `404` ; worker `inactive` `503` avec `Retry-After` ; port fermé `502` (le `Dialer` rend `preview.ErrPortClosed`), avec le corps `nothing listens on port N in the sandbox`.
   - Même test, statut autre que `running` : `409`. Une VM en pause (statut des étapes 13 et 15) accepte la connexion vsock et ne répond jamais : l’aperçu ne la reprend pas.
   - `TestProxyNonPreviewHostGoesNext` : le domaine seul, avec et sans port (`localhost`, `localhost:8081`), arrive à `next` et le `Resolver` n’est pas appelé.
   - `TestProxyHostRewrite` : le serveur voit `Host: localhost:<port>`, `X-Forwarded-Host` et `X-Forwarded-Proto`.
   - `TestStreamConnCloseWrite`, sur un faux flux : `CloseWrite` n’envoie rien et ne coupe pas la lecture de la réponse ; `Close` annule le flux ; `Read` rend `io.EOF` quand le flux finit.
2. Écris `internal/packages/preview/proxy.go` : `NewHandler(cfg, resolver, dialer, next http.Handler) http.Handler`.
   - Aperçu reconnu : si `ParseHost` reconnaît `<port>-<32 hexadécimaux>.<domaine>`, la requête est traitée ici et ne retombe jamais dans `/api`.
   - Hors aperçu : si l’hôte n’est pas sous le domaine, ou est le domaine lui-même, la requête passe à `next`. L’API d’essai se joint par `localhost:8081` quand `PREVIEW_DOMAIN=localhost`.
   - Sous-domaine mal formé : `ParseHost` rend une autre erreur que `ErrNotPreviewHost`, et la requête reçoit le même `401` que les autres refus.
   - Erreurs du `Dialer` : `preview.ErrPortClosed` (`502`, corps `nothing listens on port N in the sandbox`) ; tu la définis dans `preview`.
   - Relais : un `httputil.ReverseProxy` dont le `Transport` appelle le `Dialer` dans `DialContext`.
   - Réglages : `DisableKeepAlives`, car un tunnel inactif garderait une des 1023 places vsock de la VM ; `FlushInterval: -1`, pour ne pas retarder les flux.
3. Réécris `Host` en `localhost:<port>` avant le relais : Vite et webpack-dev-server refusent un nom qu’ils ne connaissent pas, et `3000-<id>.<domaine>` est de ceux-là. Ajoute `X-Forwarded-Host` et `X-Forwarded-Proto`. Ne réécris pas `Location` : à noter dans les limites (non géré ici).
4. Écris `preview.NewStreamConn(s Stream) net.Conn`, avec une petite interface `Stream` (`Send([]byte) error`, `Recv() ([]byte, error)`, `Cancel()`). `Read` lit les messages reçus, `Write` en envoie, `Close` annule. `CloseWrite` ne fait rien côté hôte : Firecracker ferme les deux sens sur un EOF (`connection.rs:229-243`), la connexion ne se ferme qu’à la fin de la réponse.
5. Version simple du jeton : accepte `?fire2_preview=<jeton>` ou l’en-tête `X-Fire2-Preview`, vérifie avec `preview.Verify` (port lu dans l’hôte) avant de lire la base. Le reste (cookie, retrait avant la VM) vient en 18.9.

### Où regarder

- [`internal/app/app.go:68`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L68) : `Router()` : où le handler d’aperçu se posera en 18.8
- [`e2b orchestrator/pkg/proxy/proxy.go:105-125`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L105-L125) : le proxy du nœud d’E2B : plafond de connexions, essais, délai d’inactivité
- [`firecracker src/vmm/src/devices/virtio/vsock/csm/connection.rs:229-243`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/src/vmm/src/devices/virtio/vsock/csm/connection.rs#L229-L243) : un EOF lu sur le socket hôte ferme les deux sens côté invité : pas de demi-fermeture côté hôte

Notions : Reverse proxy, En-tête Host, vsock.

### La preuve

```bash
echo "== proxy d'aperçu et adaptateur de flux"
go test -count=1 -v -run 'TestProxyForwards|TestProxyStatusMapping|TestProxyNonPreviewHostGoesNext|TestProxyHostRewrite|TestStreamConnCloseWrite' ./internal/packages/preview/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les cinq tests passent, sans `SKIP`, et le paquet se termine par `ok`.

- [ ] Une requête avec jeton est relayée jusqu’au faux serveur
- [ ] Les codes 404, 409, 503 et 502 sont rendus
- [ ] L’hôte ordinaire de l’API (le domaine seul) n’est pas pris pour un aperçu
- [ ] `Host` est réécrit et `X-Forwarded-*` posés
- [ ] `CloseWrite` ne coupe pas la réponse
- [ ] Aucun test échoué, sauté ou absent

<details><summary>Trois indices</summary>

1. `httputil.ReverseProxy` : les champs `Director` ou `Rewrite`, `Transport` et `FlushInterval`.
2. Un `Transport` choisit comment on joint le serveur : `DialContext` peut rendre n’importe quel `net.Conn`, y compris un flux gRPC.
3. Quand le flux se ferme au milieu d’une réponse, quel code HTTP le client doit-il voir, et qui le décide ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi réécrire l’en-tête `Host` avant de relayer, et que perds-tu en le faisant ?

- Les serveurs de développement refusent un `Host` inconnu : sans réécriture, un `npm run dev` répond `403` ou une page d’erreur
- L’application ne voit plus son vrai nom : ses liens absolus et ses redirections pointent vers `localhost:<port>`
- `X-Forwarded-Host` rend le nom d’origine à qui sait le lire ; `Location` n’est pas réécrit ici

</details>

## 18.7 Plafonner les tunnels par sandbox

*1 h ; après 18.4, 18.6*

Le worker refuse au-delà de 64 tunnels ouverts par sandbox (plafond fixe écrit en dur) et rend sa place à la fermeture ; le proxy traduit `preview.ErrTooManyTunnels` en `429`. Tout est prouvé par des tests, sans VM.

Les connexions d’aperçu et l’`exec` partagent les 1023 connexions vsock d’une VM (`vsock.md:71-76`) : sans plafond, une page qui boucle sur des requêtes empêche l’`exec` d’ouvrir la sienne.

### Le travail

1. Écris d’abord deux tests. `TestTunnelLimit` dans `worker` : le plafond est un champ du serveur (64 posé par le constructeur) que le test abaisse à 2 ; le troisième appel reçoit `ResourceExhausted` et fermer un tunnel libère sa place. `TestProxyTooManyTunnels` dans `preview` : un `Dialer` qui rend `preview.ErrTooManyTunnels` donne un `429` avec `Retry-After: 1`. Lance-les : ils ne compilent pas encore (`preview.ErrTooManyTunnels` n’existe pas).
2. Dans `TunnelPort` du worker, pose le plafond : constante `maxTunnelsPerSandbox = 64`, sans variable d’environnement (18.10 la rend réglable).
   - Compteur : un par sandbox, place rendue sur toute sortie (`defer`), `ResourceExhausted` au-delà. Le plafond vit dans le worker, car c’est lui qui tient les vsock de la VM.
   - Proxy : dans `preview`, crée `ErrTooManyTunnels` et fais que `NewHandler` (18.6) rende `429` avec `Retry-After: 1` quand le `Dialer` la rend.
   - `Dialer` réel : écrit en 18.8, il traduira `ResourceExhausted` en `preview.ErrTooManyTunnels`.
3. Lance les tests, puis `go build ./...`.

### Où regarder

- [`firecracker docs/vsock.md:71-76`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md#L71-L76) : le plafond de 1023 connexions par VM, et qui perd sa place au plafond
- [`e2b orchestrator/pkg/proxy/proxy.go:105-114`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/proxy/proxy.go#L105-L114) : E2B : plafond de connexions entrantes par sandbox

Notions : vsock.

### La preuve

```bash
echo "== plafond de tunnels par sandbox"
go test -count=1 -v -run 'TestTunnelLimit|TestProxyTooManyTunnels' ./internal/packages/preview/ ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les deux tests passent, sans `SKIP`.

- [ ] Le worker refuse le tunnel suivant au plafond et rend sa place à la fermeture
- [ ] Le proxy rend `429` avec `Retry-After` quand le `Dialer` rend `ErrTooManyTunnels`
- [ ] Aucun test échoué, sauté ou absent

<details><summary>Trois indices</summary>

1. `vsock.md:71-76` de Firecracker : ce que compte le plafond.
2. Un compteur par sandbox protégé par un verrou, et `defer` pour rendre la place.
3. Que doit voir le client HTTP quand le plafond est atteint, et pourquoi `Retry-After` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le plafond vit-il dans le worker et non dans l’API ?

- Le worker tient les 1023 connexions vsock de la VM, `exec` compris
- Plusieurs API ou requêtes parallèles passent par le même worker : seul lui voit le total
- La place doit être rendue sur toute sortie (`defer`), sinon le compteur ne redescend jamais

</details>

## 18.8 Brancher le proxy sur le worker

*1 h 30 ; après 18.4, 18.5, 18.6, 18.7*

Une requête dont l’hôte est `<port>-<id>.<domaine>` arrive à l’API, est reconnue par son jeton, suit `sandboxes.worker_id` jusqu’au worker, traverse le tunnel et rend la réponse du serveur de la VM.

La base sait déjà où est chaque VM (`sandboxes.worker_id`, puis l’adresse du worker, comme `exec` à `http.go:555`) : un seul écouteur public suffit, sans Redis ni second proxy. Sans ce relais, le jeton de 18.5 ne sert à rien et la page de la VM reste invisible.

### Le travail

1. Dans `internal/packages/orchestrator/preview.go`, écris le `Resolver` (lit `sandboxRepo.GetByID` et `workerRepo.Get`, comme `exec`) et le `Dialer` : il ouvre `TunnelPort` par `WorkerClient` (`worker_pool.go:56`) et enveloppe le flux dans `preview.NewStreamConn` (18.6). Il traduit `ResourceExhausted` en `preview.ErrTooManyTunnels` (18.7). Il lit le premier message de la réponse (18.4) : `port fermé` devient `preview.ErrPortClosed` (18.6), que le proxy rend en `502`.
2. Dans `internal/app/app.go`, fais que `Router()` (`app.go:68`) rende le handler d’aperçu devant le routeur chi : un hôte d’aperçu ne passe ni par le CORS ni par `RequireAuth`. Passe-lui toute la configuration d’aperçu de 18.5 (domaine, secret, schéma, durée), `PREVIEW_URL_SCHEME` compris ; mets à jour les tests qui construisent l’application.
3. Redéploie le worker d’essai par `~/fire2-essai.sh` (1.8) : il porte `TunnelPort` (18.4) et le plafond (18.7). Relance l’API d’essai avec les variables de 18.5.
4. Lance la preuve : le serveur de la VM est lié à `127.0.0.1`, la sandbox n’a pas Internet.

### Où regarder

- [`internal/packages/orchestrator/http.go:555-562`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L555-L562) : retrouver le worker d’une sandbox : `workerRepo.Get` puis `WorkerClient`
- [`internal/packages/orchestrator/worker_pool.go:56`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/worker_pool.go#L56) : `WorkerClient` : une connexion gRPC partagée par worker
- [`internal/packages/orchestrator/grpc_client.go:145`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/grpc_client.go#L145) : `normalizeWorkerAddress` : l’adresse à joindre
- [`internal/app/app.go:68`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L68) : `Router()` : où poser le handler d’aperçu

Notions : Reverse proxy.

### La preuve

```bash
id=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2 api POST "/api/sandboxes/$id/processes" '{"command":["/bin/sh","-c","cd /tmp && echo fire2-apercu-ok > index.html && exec python3 -m http.server 3000 --bind 127.0.0.1"],"tag":"web"}' >/dev/null
sleep 2
url=$(f2 api GET "/api/sandboxes/$id/preview?port=3000" | sed '/^http=/d' | jq -r .url)
host=${url#*://}; host=${host%%/*}
jeton=${url##*fire2_preview=}
apercu() { curl -sS -m 10 -H "Host: $1" -w '\nhttp=%{http_code}\n' "http://$API_HOST/$2"; }
echo "== avec jeton, serveur lié à 127.0.0.1"
apercu "$host" "?fire2_preview=$jeton" | grep -E '^(fire2-apercu-ok|http=)'
echo "== sans jeton"
apercu "$host" "" | grep -E '^http='
echo "== rien n'écoute sur 3001"
url1=$(f2 api GET "/api/sandboxes/$id/preview?port=3001" | sed '/^http=/d' | jq -r .url)
apercu "${host/#3000-/3001-}" "?fire2_preview=${url1##*fire2_preview=}" | grep -E '^(nothing listens|http=)'
echo "== la sandbox n'a pas Internet"
f2 run "$id" 'command -v curl >/dev/null && { curl -sS -m 3 -o /dev/null https://example.com; echo rc=$?; }' | grep -qE '^rc=(6|7|28)$' && echo sans_internet=oui
f2 clean
```

La page de la VM arrive avec `200` quand le jeton est là, la même adresse sans jeton reçoit `401`, un port fermé reçoit `502` avec une phrase claire, et la sandbox n’a pas Internet.

L’orchestrateur d’essai tourne avec `PREVIEW_DOMAIN=localhost`, `PREVIEW_URL_SCHEME=http` et un `PREVIEW_SECRET` (18.5), et le worker d’essai avec l’agent de 18.2, `TunnelPort` (18.4) et le plafond de 18.7.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La page d’un serveur lié à 127.0.0.1 arrive avec le jeton
- [ ] La même adresse sans jeton reçoit `401`
- [ ] Un port fermé donne `502` et une phrase qui dit pourquoi
- [ ] La sandbox n’a pas Internet (`curl` existe et échoue sur le réseau) et l’aperçu marche quand même

<details><summary>Trois indices</summary>

1. `WorkerClient` (`worker_pool.go:56`) : comment `exec` retrouve la connexion du worker.
2. Un flux gRPC en Go : `Send` et `Recv` indépendants, `CloseSend` ferme l’envoi du client.
3. Que se passe-t-il pour les requêtes en cours quand le worker redémarre, et quel code HTTP le client doit-il voir ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un seul écouteur public qui lit la base, plutôt qu’un proxy par worker ?

- La base sait déjà où est chaque VM (`sandboxes.worker_id`) : pas de Redis ni de second proxy
- Le jeton se vérifie à un seul endroit, avant toute lecture
- Les workers n’ouvrent aucun port public : ils restent sur le tailnet

</details>

## 18.9 Exiger le jeton sur chaque aperçu

*1 h 30 ; après 18.8*

Aucune requête d’aperçu n’atteint la VM sans un jeton valide, le jeton ne voyage pas jusqu’au serveur de la VM, et un navigateur le garde dans un cookie pendant que l’adresse le perd.

Un serveur de développement n’a presque jamais d’authentification et peut montrer le code et les variables de l’agent : si l’adresse suffit, une adresse collée dans un chat donne la sandbox. Et un jeton relayé jusqu’à l’application finit dans ses journaux ou dans une page d’erreur.

### Le travail

1. Écris d’abord trois tests dans `proxy_test.go` : `TestTokenRequired`, `TestTokenNotForwarded` et `TestCookieRedirect`.
   - `TestTokenRequired` : en table, aucun jeton, jeton d’une autre sandbox, d’un autre port, expiré ou altéré. Le même `401` et le même corps partout, et le `Resolver` n’est jamais appelé.
   - `TestTokenNotForwarded` : le faux serveur ne voit ni le paramètre, ni l’en-tête, ni le cookie `fire2_preview`. Il garde ses autres cookies et le reste de la chaîne de requête.
   - `TestCookieRedirect` : un `GET` avec le paramètre reçoit un `302`. Son `Location` est relatif (chemin et chaîne de requête, sans l’hôte ni `fire2_preview`).
   - `TestCookieRedirect`, `Set-Cookie` : `HttpOnly`, `SameSite=Lax`, `Path=/`, sans `Domain`, et `Max-Age` égal à la validité restante.
   - `TestCookieRedirect`, `Secure` : présent si le schéma de la configuration (`PREVIEW_URL_SCHEME`, pas celui de la requête) est `https`, absent sinon.
2. Vérifie le jeton avant toute lecture en base : un hôte inconnu et un jeton faux reçoivent exactement la même réponse, donc personne n’apprend quelles sandboxes existent.
3. Cherche le jeton à trois endroits : le cookie, l’en-tête `X-Fire2-Preview`, le paramètre `fire2_preview`. Le premier jeton valide gagne.
   - Ordre : un vieux cookie périmé ne doit pas bloquer un paramètre neuf, donc on passe au suivant tant que le jeton n’est pas valide.
   - Paramètre sur un `GET` ou un `HEAD` : réponds `302` avec le cookie et un `Location` relatif (chemin et chaîne de requête, sans l’hôte ni le paramètre).
   - Refus et redirection : `Cache-Control: no-store`.
   - Redirection seulement : ajoute `Referrer-Policy: no-referrer`.
4. Retire du relais le paramètre, l’en-tête et le seul cookie `fire2_preview`. Ne touche pas à `Authorization` ni aux autres cookies : ils sont ceux de l’application de la VM.
5. Écris la limite dans `docs/ARCHITECTURE.md`, dans une section « Aperçus » : un jeton vaut pour une sandbox et un port ; il est une signature sans état, donc un jeton volé vaut jusqu’à son expiration (une heure par défaut) ; changer `PREVIEW_SECRET` les révoque tous d’un coup, et aucun jeton ne se révoque seul.
6. Reconstruis et relance l’API d’essai (avec le `.env` de 18.5) : le jeton et le cookie sont du code de l’API. Puis lance la démo.

### Où regarder

- [`internal/packages/orchestrator/auth_http.go:143`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L143) : `RequireAuth` : le contrôle de la session, que l’aperçu ne traverse pas
- [`internal/app/app.go:35`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L35) : le CORS ouvert (`*`, qui laisse n’importe quelle page appeler l’API) de l’API : un hôte d’aperçu ne doit pas le recevoir
- [`internal/packages/orchestrator/http.go:545`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L545) : le `404` renvoyé aussi bien pour une sandbox inconnue que pour celle d’un autre

Notions : HMAC, En-tête Host.

### La preuve

```bash
echo "== tests du jeton"
go test -count=1 -v -run 'TestTokenRequired|TestTokenNotForwarded|TestCookieRedirect' ./internal/packages/preview/ 2>&1 | grep -E '^(--- |FAIL|panic)'
id=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2 run "$id" "cat > /tmp/echo.py <<'PY'
import http.server as h
class E(h.BaseHTTPRequestHandler):
    def do_GET(s):
        b = (s.requestline + '\n' + str(s.headers)).encode()
        s.send_response(200); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
h.ThreadingHTTPServer(('127.0.0.1', 3000), E).serve_forever()
PY" >/dev/null
f2 api POST "/api/sandboxes/$id/processes" '{"command":["python3","/tmp/echo.py"],"tag":"echo"}' >/dev/null
id2=$(f2 new '{"runtime":"node","ttl":600}')
lien() { f2 api GET "/api/sandboxes/$1/preview?port=$2" | sed '/^http=/d' | jq -r .url; }
url=$(lien "$id" 3000); host=${url#*://}; host=${host%%/*}; jeton=${url##*fire2_preview=}
url2=$(lien "$id2" 3000); jeton2=${url2##*fire2_preview=}
url3=$(lien "$id" 3001); jeton3=${url3##*fire2_preview=}
sleep 2
refus() { curl -s -m 10 -w '%{http_code}' -H "Host: $1" "http://$API_HOST/?fire2_preview=$2"; }
r1=$(curl -s -m 10 -w '%{http_code}' -H "Host: $host" "http://$API_HOST/")
r2=$(refus "$host" "$jeton2")
r3=$(refus "${host%%-*}-$(printf '%032x' 1).${host#*.}" "$jeton")
r4=$(refus "$host" "${jeton}x")
r5=$(refus "$host" "$jeton3")
echo "== jeton absent, d'une autre sandbox, d'un autre port, pour un hôte inconnu, altéré"
[ "${r1: -3}" = 401 ] && [ "$r1" = "$r2" ] && [ "$r1" = "$r3" ] && [ "$r1" = "$r4" ] && [ "$r1" = "$r5" ] && echo "refus_uniformes=oui"
echo "== avec jeton dans l'URL : redirection et cookie"
ent=$(curl -s -m 10 -D - -o /dev/null -H "Host: $host" "http://$API_HOST/x?a=1&fire2_preview=$jeton" | tr -d '\r')
val=$(printf %s "$ent" | sed -n 's/^[Ss]et-[Cc]ookie: fire2_preview=\([^;]*\).*/\1/p')
printf %s "$ent" | grep -qi '^location: /x?a=1$' && printf %s "$ent" | grep -qi '^set-cookie: fire2_preview=.*httponly' && echo "redirection_cookie=oui"
echo "== ce que voit le serveur de la VM"
corps=$(curl -s -m 10 -H "Host: $host" -H "Cookie: theme=dark; fire2_preview=$val" -H "X-Fire2-Preview: $jeton" "http://$API_HOST/x?a=1")
[ -n "$corps" ] && echo "jeton_vu_par_invite=$(printf %s "$corps" | grep -ciE 'fire2_preview|x-fire2-preview')" || echo "jeton_vu_par_invite=aucune_reponse"
echo "cookie_appli_garde=$(printf %s "$corps" | grep -ci '^cookie: theme=dark$')"
f2 clean
```

Les trois tests passent, les cinq refus donnent la même réponse, le jeton de l’adresse devient un cookie `HttpOnly`, et le serveur de la VM ne voit jamais le jeton mais voit son propre cookie.

Même orchestrateur et même worker que 18.8, avec `PREVIEW_URL_SCHEME=http` : le cookie n’a pas `Secure`, et `curl` le renvoie en http.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les trois tests du jeton passent (refus, jeton non relayé, redirection avec cookie)
- [ ] Jeton absent, d’une autre sandbox, d’un autre port, pour un hôte inconnu ou altéré : même `401`, même corps
- [ ] Le jeton de l’adresse devient un cookie `HttpOnly` et la barre d’adresse le perd
- [ ] Le serveur de la VM ne voit jamais le jeton (ni paramètre, ni en-tête, ni cookie)
- [ ] Les autres cookies de l’application passent

<details><summary>Trois indices</summary>

1. `net/http` : `http.Cookie`, `r.Cookies()` et comment réécrire l’en-tête `Cookie` en gardant les autres.
2. Un jeton dans une adresse fuit par `Referer`, l’historique et les journaux ; un cookie `HttpOnly` non.
3. Si le refus d’un hôte inconnu prenait 20 ms de plus que celui d’un jeton faux, que pourrait en tirer quelqu’un qui devine des ids ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le cookie du jeton est-il `HttpOnly`, sans `Domain` et retiré de la requête relayée ?

- `HttpOnly` : une page de la VM ne peut pas lire le cookie avec du JavaScript
- Sans `Domain` : le cookie ne va qu’à l’hôte `<port>-<id>.<domaine>`, pas aux autres sandboxes ni aux autres ports
- Retiré avant le relais : même un serveur de la VM qui journalise ses en-têtes ne voit pas le jeton

</details>

## 18.10 WebSocket et plafond réglable

*1 h 30 ; en option ; après 18.8, 18.7*

L’aperçu laisse passer un WebSocket et un flux d’événements sans les retarder, et le plafond de tunnels de 18.7 se règle par `FIRE2_TUNNEL_MAX` (utile quand un serveur de développement recharge sa page à chaud, ou quand 64 tunnels par sandbox ne suffisent pas).

Un serveur de développement ouvre un WebSocket pour recharger la page à chaud : sans lui, un `npm run dev` se charge mais ne se met jamais à jour. Le plafond fixe de 18.7 (64) convient à un aperçu simple ; une page de gros projet qui ouvre plus de 64 connexions d’un coup reçoit des `429`. Le total d’une VM reste à 1023 (`vsock.md:71-76`), `exec` compris : le plafond réglable garde une borne haute.

### Le travail

1. Écris d’abord les tests : `TestProxyWebSocket` et `TestProxyStreaming` dans `preview`, `TestTunnelMaxFromEnv` dans `worker`. Lance-les : le dernier ne compile pas encore.
   - `TestProxyWebSocket` : un faux serveur accepte `Upgrade: websocket` par `Hijack`, répond `101` et renvoie en écho trois messages. Le client les relit, et tout se ferme quand il part.
   - `TestProxyStreaming` : un serveur écrit une ligne toutes les 100 ms, et le client reçoit la première avant la fin de la réponse.
   - `TestTunnelMaxFromEnv` appelle `TunnelMaxFromEnv(getenv func(string) string) int`, qui n’existe pas encore.
   - Cas de `TestTunnelMaxFromEnv` : variable absente, vide, `0`, `-1` ou `abc` donne 64 ; `5` donne 5 ; `5000` est ramené à 900.
2. Fais passer `TestProxyWebSocket`. `ReverseProxy` gère `Upgrade` si la connexion rendue par ton `Dialer` sait écrire et lire des deux côtés ; sinon le défaut est dans `preview.NewStreamConn` de 18.6, ou dans le `Dialer` de 18.8.
3. Dans `worker`, écris la fonction pure `TunnelMaxFromEnv(getenv func(string) string) int`, puis branche-la dans `cmd/worker/main.go`.
   - Lecture : la fonction lit `FIRE2_TUNNEL_MAX`. Une valeur absente ou invalide donne 64.
   - Borne haute : au-dessus de 900, la valeur est ramenée à 900, pour laisser de la place à l’`exec` sous les 1023 connexions d’une VM.
   - Branchement : appelle-la avec `os.Getenv`, comme les autres variables du worker, et passe le résultat au serveur à la place de la constante `maxTunnelsPerSandbox` de 18.7.
4. Vérifie qu’un client qui part au milieu d’un transfert ferme la connexion côté VM : lance un `curl` lent, coupe-le, regarde `ss -tn` dans la VM avec `f2 run` (ou `cat /proc/net/tcp` si `ss` manque dans l’image). Un tunnel orphelin occuperait une place pour toujours.

### Où regarder

- [`firecracker docs/vsock.md:71-76`](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md#L71-L76) : le plafond de 1023 connexions par VM, et qui perd sa place au plafond
- [`e2b shared/pkg/proxy/proxy.go:126-141`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/shared/pkg/proxy/proxy.go#L126-L141) : E2B : attend les connexions détournées (`Hijack`) à l’arrêt
- [`internal/packages/worker/grpc_client.go:155`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L155) : `execError` : les codes gRPC que l’API sait lire
- [`cmd/worker/main.go:71`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/worker/main.go#L71) : comment le worker lit ses variables d’environnement (`WORKER_CPU_BUDGET`)

Notions : WebSocket, vsock.

### La preuve

```bash
echo "== WebSocket, flux, plafond réglable"
go test -count=1 -v -run 'TestProxyWebSocket|TestProxyStreaming|TestTunnelMaxFromEnv' ./internal/packages/preview/ ./internal/packages/worker/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les trois tests passent. Cette tâche se prouve par des tests ; le WebSocket de bout en bout (VM, vsock, worker, API) n’est pas vérifié ici sur une VM.

- [ ] Un WebSocket traverse le proxy dans les deux sens et se ferme proprement
- [ ] Un flux d’événements arrive ligne par ligne, sans attendre la fin
- [ ] La variable `FIRE2_TUNNEL_MAX` règle le plafond, avec une valeur par défaut et une borne haute
- [ ] Les deux paquets passent
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. `docs/vsock.md` de Firecracker : ce que compte le plafond, et ce qui arrive au plus ancien socket en attente.
2. `net/http/httputil.ReverseProxy` et les réponses `101 Switching Protocols` : la connexion est détournée et copiée dans les deux sens.
3. Quand le plafond est atteint, vaut-il mieux refuser la nouvelle requête ou fermer la plus ancienne, et pourquoi le premier choix est le seul qui ne casse pas une page en cours de chargement ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi un WebSocket demande-t-il que la connexion rendue par le `Dialer` lise et écrive des deux côtés ?

- Après le `101`, `ReverseProxy` détourne la connexion et copie les octets dans les deux sens
- Un `Dialer` dont `Write` ou `Read` s’arrête casse le rechargement à chaud sans casser les pages ordinaires
- Côté hôte, Firecracker ferme les deux sens sur un EOF : `CloseWrite` ne peut pas servir de fin d’envoi

</details>

## 18.11 Afficher l’aperçu dans la console

*1 h 45 ; démo de l’étape ; après 18.9*

La console ouvre l’aperçu d’une sandbox en un clic, dans un onglet ou dans un cadre de la page, et la démo de l’étape passe de bout en bout.

Le tableau de la console (`Dashboard.tsx`) n’affiche ni port ni lien, et le type `Sandbox` porte `preview_url` (`client.ts:25`) sans que rien ne s’en serve. Un humain ne doit pas fabriquer l’adresse à la main : c’est lui, pas l’agent, qui regarde le résultat.

**La démo.** Dans une sandbox sans réseau, `npm run dev` (`node --watch server.js`) écoute sur 127.0.0.1:3000. Dans la console, « Open » ouvre `3000-<id>.<domaine>` avec son jeton : la page répond. La même adresse sans jeton répond `401`. Modifie `server.js` dans la VM : `--watch` relance le serveur, et un rechargement montre le changement.

### Le travail

1. Dans `web/src/api/client.ts`, ajoute le type `PreviewLink` et la méthode `previewLink(token, id, port)` qui appelle `GET /api/sandboxes/{id}/preview?port=`.
2. Dans `Dashboard.tsx`, ajoute une colonne « Preview » avec un champ pour le port et un bouton « Open ».
   - Champ du port : valeur de départ `sbx.port`.
   - Bouton « Open » : désactivé tant que le statut n’est pas `running`.
   - Au clic : appelle `previewLink`, puis `window.open(url, '_blank', 'noopener')`.
   - Erreur de l’API : affichée dans `form-error`. Le `404` « previews disabled » nomme `PREVIEW_DOMAIN`.
3. Ajoute `web/src/pages/Preview.tsx` et sa route : un `iframe` dont `src` est l’adresse avec jeton. Ouvre-la depuis un second bouton « Frame ».
   - Attribut `sandbox="allow-scripts allow-forms allow-same-origin"`, sans `allow-top-navigation` : la page de la VM ne peut pas rediriger la console.
4. Dis dans la page quand le cadre ne marchera pas : le cookie du jeton est tiers si la console et les aperçus n’ont pas le même domaine enregistrable.
   - Avec un domaine : console sur `console.<domaine>` et aperçus sur `*.preview.<domaine>` (même site, cookies acceptés).
   - Sans domaine : utilise seulement l’onglet.
   - Pour ouvrir l’aperçu dans un navigateur : reprends la note de 18.5 (`PREVIEW_DOMAIN=localhost` ; domaine joker et certificat hors de l’étape).
   - Non vérifié ici : la façon dont chaque navigateur traite les cookies tiers dans un cadre.
5. `npm run lint` et `npm run build` (`tsc -b` contrôle les types contre `PreviewLink`). La preuve vérifie aussi que `previewLink` et `window.open` sont dans le code : l’affichage reste à voir de tes yeux.
6. Lance la démo ci-dessous. Elle remplace le serveur de test des tâches précédentes par `npm run dev` (`node --watch`).

### Où regarder

- [`web/src/pages/Dashboard.tsx:95`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/web/src/pages/Dashboard.tsx#L95) : le tableau des sandboxes : où ajouter la colonne
- [`web/src/api/client.ts:25`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/web/src/api/client.ts#L25) : `preview_url` dans le type `Sandbox`, jamais lu
- [`internal/app/app.go:56-63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L56-L63) : les routes `/api` que la console appelle

Notions : Reverse proxy.

### La preuve

```bash
f2 inv avant >/dev/null
id=$(f2 new '{"runtime":"node","image":"dev","ttl":600}')
f2 run "$id" 'mkdir -p /tmp/app && cd /tmp/app && cat > package.json <<\J
{"scripts":{"dev":"node --watch server.js"}}
J
cat > server.js <<\JS
require("http").createServer((q, r) => r.end("fire2-demo-ok " + q.url + "\n")).listen(3000, "127.0.0.1")
JS' >/dev/null
f2 api POST "/api/sandboxes/$id/processes" '{"command":["/bin/sh","-c","cd /tmp/app && NO_UPDATE_NOTIFIER=1 exec npm run dev"],"tag":"dev"}' >/dev/null
sleep 3
url=$(f2 api GET "/api/sandboxes/$id/preview?port=3000" | sed '/^http=/d' | jq -r .url)
host=${url#*://}; host=${host%%/*}
chemin="demo?${url#*\?}"
jar=$(mktemp)
echo "== npm run dev dans la VM, page ouverte avec le jeton"
curl -s -m 10 -L -c "$jar" -b "$jar" -H "Host: $host" "http://$API_HOST/$chemin" | head -n 1
echo "== server.js modifié : --watch relance le serveur"
f2 run "$id" "sed -i 's/fire2-demo-ok/fire2-demo-v2/' /tmp/app/server.js" >/dev/null
sleep 3
curl -s -m 10 -b "$jar" -H "Host: $host" "http://$API_HOST/demo" | head -n 1
echo "== la même adresse sans jeton"
echo "sans_jeton=$(curl -s -m 10 -o /dev/null -w '%{http_code}' -H "Host: $host" "http://$API_HOST/")"
echo "== console"
(cd web && npm ci --silent >/dev/null 2>&1; npm run build >/dev/null 2>&1; echo "console_build=$?")
echo "console_preview=$(grep -q 'previewLink' web/src/api/client.ts && grep -q 'window.open' web/src/pages/Dashboard.tsx && echo oui || echo non)"
f2 clean
f2 inv apres | tail -n 1
```

La page de `npm run dev` répond, change après modification de `server.js`, et la même adresse sans jeton reçoit `401`. La console se construit sans erreur de type, porte `previewLink` et `window.open`, et rien ne reste sur l’hôte. Colonne et cadre : à cliquer toi-même (non vérifié ici). `node --watch` demande Node 18.11 ou plus (non vérifié sur une VM).

Même orchestrateur et même worker que 18.8. `node` et `npm` sont dans l’image `dev` (étape 9). Les dépendances du front s’installent dans la commande (`npm ci`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La page de `npm run dev` répond par l’aperçu, après la redirection du jeton
- [ ] Après modification de `server.js`, `node --watch` a relancé le serveur et l’aperçu montre la nouvelle page (le cookie du jeton suffit)
- [ ] La même adresse sans jeton reçoit `401`
- [ ] La console compile et appelle l’aperçu (`previewLink` dans le client, `window.open` dans le tableau) : l’affichage lui-même se vérifie à l’oeil
- [ ] Rien ne reste sur l’hôte

<details><summary>Trois indices</summary>

1. Dans `Dashboard.tsx`, regarde comment `onDelete` appelle l’API et affiche `ApiError` : le bouton « Open » suit le même motif.
2. Un cookie est « tiers » quand le site de la page et celui de la ressource diffèrent ; `*.preview.<domaine>` et `console.<domaine>` partagent le même site.
3. Que verrait un visiteur qui garde l’adresse de l’onglet trois heures : le cookie a-t-il expiré, et que fait la console pour en obtenir un nouveau ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le jeton est-il vérifié avant la lecture de la base et l’état de la sandbox après, et que se passerait-il dans l’ordre inverse ?

- Le jeton se vérifie avec le secret seul : un hôte inconnu et un jeton faux reçoivent la même réponse
- Dans l’ordre inverse, la réponse (`404` ou `409`) dirait quelles sandboxes existent et dans quel état
- Le chemin ensuite : API, `TunnelPort` du worker (statut et ids contrôlés), vsock, agent qui ne joint que `127.0.0.1:<port>`

</details>

## Les mots de cette étape

- **Bouclage (127.0.0.1)** : Une adresse qui ne sort jamais de la machine. Les serveurs de développement n’écoutent que là par défaut : une règle de réseau qui vise l’adresse de la VM ne les atteint pas, un relais lancé dans la VM les atteint.
- **En-tête Host** : Le nom du serveur que le client croit joindre, dans l’en-tête `Host` de la requête HTTP. Un serveur peut router d’après lui : ici il porte le port et l’id de la sandbox (`3000-<id>.<domaine>`), et certains serveurs de développement refusent un nom qu’ils ne connaissent pas.
- **HMAC** : Code d’authentification fait d’un hash et d’une clé secrète, la graine : sans elle, impossible de produire le code d’un id. Même graine et même id donnent toujours le même code, d’où un jeton qu’on recalcule au lieu de le stocker. Comparer deux codes se fait en temps constant, avec `hmac.Equal`. ([source](https://pkg.go.dev/crypto/hmac))
- **Reverse proxy** : Un serveur HTTP qui reçoit une requête, la renvoie à un autre serveur et rend la réponse. En Go, `httputil.ReverseProxy` le fait, et un `Transport` choisit comment joindre l’autre serveur.
- **vsock** : Un vsock est un canal de socket entre l’hôte et une VM, sans réseau. Firecracker le montre côté hôte comme un socket Unix : l’hôte écrit `CONNECT <port>` et Firecracker relie la connexion à ce que la VM écoute sur ce port. fire2 s’en sert pour parler à l’agent. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md))
- **WebSocket** : Une connexion qui démarre comme une requête HTTP avec `Upgrade: websocket`, puis reste ouverte pour des messages dans les deux sens. Les serveurs de développement l’utilisent pour recharger la page à chaud.
