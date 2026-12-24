<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 19. Une liste de domaines

[Feuille de route](../ROADMAP.md#étape-19-une-liste-de-domaines) · [avant : 18. Voir le port 3000](18-ports.md) · [après : 20. Des snapshots qui voyagent](20-voyage.md)

Signal pour la prendre : une demande réelle de liste de domaines autorisés, et alors seulement pour les sandbox qui la demandent (un agent qui travaille sur son propre code s’en passe avec `network: off`). Une sandbox `internet` (étape 7) atteint tout ce que les refus de l’étape 6 n’interdisent pas : `npm ci` marche, mais un code hostile envoie aussi ce qu’il lit vers n’importe quel domaine. Cette étape borne la sortie par une liste de noms, que la sandbox garde si le worker redémarre. Le journal des refus, les contournements mesurés et le coffre de secrets sont en option.

**À la fin** : fire2 laisse une sandbox joindre seulement les domaines d’une liste (`allow_domains`, avec des préréglages npm, PyPI et GitHub) et garde cette liste quand le worker redémarre ; le journal des refus, les contournements mesurés et le coffre qui pose un secret sur les appels de la VM sont en option.

**Si tu t’arrêtes ici** : Après la tâche 19.7, la liste de domaines marche et survit à un redémarrage du worker, et la démo 19.14 le montre avec `npm ci` ; le journal des refus (19.6), les contournements (19.8) et le coffre (19.9 à 19.13) s’ajoutent à la demande.

| Tâche | Durée |
|---|---|
| [19.1 Valider une liste de noms de domaines](#191-valider-une-liste-de-noms-de-domaines) | 1 h 15 |
| [19.2 Le champ allow_domains, de l’API à la base](#192-le-champ-allow_domains-de-lapi-à-la-base) | 1 h 30 |
| [19.3 Un résolveur qui ne répond qu’aux noms permis](#193-un-résolveur-qui-ne-répond-quaux-noms-permis) | 1 h 45 |
| [19.4 Rendre les règles nft et passer la liste au worker](#194-rendre-les-règles-nft-et-passer-la-liste-au-worker) | 1 h 45 |
| [19.5 Démarrer le résolveur et filtrer une vraie sandbox](#195-démarrer-le-résolveur-et-filtrer-une-vraie-sandbox) | 1 h 45 |
| [19.6 Un journal des refus lu par l’API et par MCP](#196-un-journal-des-refus-lu-par-lapi-et-par-mcp) | 1 h 45 |
| [19.7 Garder la liste après un redémarrage](#197-garder-la-liste-après-un-redémarrage) | 1 h 15 |
| [19.8 Rejouer les contournements connus](#198-rejouer-les-contournements-connus) | 1 h 30 |
| [19.9 Un coffre qui ne rend jamais la valeur](#199-un-coffre-qui-ne-rend-jamais-la-valeur) | 1 h 30 |
| [19.10 Valider les règles de coffre d’une sandbox](#1910-valider-les-règles-de-coffre-dune-sandbox) | 1 h 30 |
| [19.11 Résoudre une règle de coffre par gRPC](#1911-résoudre-une-règle-de-coffre-par-grpc) | 1 h 30 |
| [19.12 Un proxy qui pose l’en-tête, testé sans VM](#1912-un-proxy-qui-pose-len-tête-testé-sans-vm) | 1 h 30 |
| [19.13 Poser le proxy dans le netns de la VM](#1913-poser-le-proxy-dans-le-netns-de-la-vm) | 1 h 30 |
| [19.14 Démo : npm ci passe, example.org échoue](#1914-démo--npm-ci-passe-exampleorg-échoue) | 1 h 30 |

## 19.1 Valider une liste de noms de domaines

*1 h 15 ; après 7.9, 10.16*

Le paquet `internal/packages/egress` valide une liste de noms et de préréglages (`@npm`, `@pypi`, `@github`), la rend normalisée et étendue, et dit si un nom y figure. Un nom mal formé ou un joker trop large est refusé.

Une liste qui accepte `*`, une adresse IP ou `localhost` ne filtre rien, et rien ne le signalerait. Aucun paquet de politique n’existe dans fire2, et la validation se teste sans VM.

### Le travail

1. Écris d’abord les tests, rouges, dans `internal/packages/egress/policy_test.go`. `TestNormalizeDomains` (en table : majuscules, point final, espaces autour, doublons ; refusés : `*`, `*.com`, `*.co.uk`, `*.github.io`, `1.2.3.4`, `[::1]`, `localhost`, un nom de 254 caractères, une étiquette de 64, `a b.com`, `ex_ample.com`, plus de 64 entrées). `TestWildcardMatch` : `*.github.com` couvre `api.github.com` et `a.b.github.com`, pas `github.com` ni `evilgithub.com`. `TestPresetsExpand` : `@npm`, `@pypi` et `@github` donnent des noms valides, `@inconnu` est refusé.
2. Écris `policy.go` avec `Normalize(entries []string) ([]string, error)` et `Match(list []string, name string) bool`, selon les règles des tests.
   - `Normalize` : rend la liste en minuscules, sans point final ni doublon, préréglages étendus, triée.
   - Nom valide : au moins deux étiquettes ; `localhost` et les noms sans point sont refusés.
   - Joker : après `*.`, le reste doit être au moins un domaine enregistrable, avec `publicsuffix.EffectiveTLDPlusOne` de `golang.org/x/net` (aujourd’hui une dépendance indirecte de `go.mod`).
   - Non vérifié ici : cette liste ne voit pas tout, `*.amazonaws.com` passe ; `docs/egress.md` (19.2) le dira.
3. Dans `presets.go` : `@npm` = `registry.npmjs.org` ; `@pypi` = `pypi.org` et `files.pythonhosted.org` ; `@github` = `github.com`, `api.github.com`, `codeload.github.com`, `objects.githubusercontent.com` et `raw.githubusercontent.com`. Non vérifié ici : ces listes suffisent pour tous les paquets. Un paquet qui télécharge un binaire ailleurs échouera, et le nom refusé se lit dans les lignes `slog` du résolveur (19.5), ou par l’API avec le journal de 19.6 (option).

### Où regarder

- [`e2b tcpfirewall/handlers.go:228-245`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L228-L245) : la comparaison de noms d’E2B : un joker compare un suffixe, et `*` seul autorise tout (à ne pas copier)

### La preuve

```bash
echo "== tests de la politique"
go test -count=1 -v -run 'TestNormalizeDomains$|TestWildcardMatch$|TestPresetsExpand$' ./internal/packages/egress/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les trois tests passent et le paquet se termine par `ok`.

- [ ] Les trois tests de la politique passent
- [ ] Le paquet se termine par `ok`
- [ ] Aucun test échoué, sauté ou absent

<details><summary>Trois indices</summary>

1. Un nom DNS : étiquettes de 1 à 63 caractères (lettres, chiffres, tiret) séparées par des points, 253 caractères au plus, et au moins deux étiquettes (`localhost` est refusé). `netip.ParseAddr` te dit si une entrée est une adresse : refuse celles-là avant de regarder les étiquettes.
2. `publicsuffix.EffectiveTLDPlusOne("co.uk")` renvoie une erreur, `("github.com")` le domaine : qu’en fais-tu pour le reste d’un joker ?
3. Que doit répondre `Match` quand la VM demande `github.com` avec `*.github.com` dans la liste, et pour `evilgithub.com` ? Écris les deux cas dans la table avant la fonction.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi `*.github.com` ne couvre-t-il pas `github.com`, et pourquoi refuser `*.co.uk` ?

- `*.github.com` veut dire « un sous-domaine de » : le domaine seul se met dans la liste en plus, ce qui garde chaque ouverture explicite
- Un joker sur un suffixe public (`co.uk`, `github.io`) ouvre des milliers de sites qui n’ont rien en commun
- Un joker qui couvre un domaine enregistrable (`*.github.com`) reste le choix de celui qui écrit la liste : la validation ne juge que la forme

</details>

## 19.2 Le champ allow_domains, de l’API à la base

*1 h 30 ; après 19.1*

`POST /api/sandboxes` accepte `allow_domains`, l’écrit normalisé et étendu en base et le rend dans `GET`. Une liste mal formée ou sans `network: internet` reçoit `400`. `docs/egress.md` compare deux voies de filtrage et en recommande une.

`createSandboxRequest` (`http.go:62`) n’a aucun champ de politique. Une liste fausse doit être refusée avant la base, et le choix de la voie A ou B décide de tout le reste de l’étape.

### Le travail

1. Dans `http.go`, ajoute `AllowDomains []string` (étiquette JSON `allow_domains`) à `createSandboxRequest`, puis valide la liste juste après la lecture de `network` (étape 7).
   - Liste mal formée : `egress.Normalize` renvoie une erreur, et la réponse est `400` avant tout accès à la base.
   - Réponse d’erreur : passe par `writeError` avec le code `invalid_request` (17.8). Un `http.Error(` laissé dans `http.go` rend `TestNoPlainHTTPError` rouge.
   - Liste non vide avec un `network` autre que `internet` : `400` aussi.
   - Liste absente ou vide : pas de filtre. `internet` seul garde le sens de l’étape 7, et « rien du tout » reste `network: off`.
   - Tant que 19.5 n’est pas fait, personne n’applique la liste : une liste non vide reçoit `501` (`allow_domains not enforced yet`).
   - Exception : `FIRE2_EGRESS_FILTER=1` dans l’environnement de l’orchestrateur, éteinte par défaut, pour les essais de 19.2 à 19.4 seulement. Pour l’essai, relance l’API d’essai de 1.7 avec cette variable ; 19.5 retire cette garde.
2. Écris la migration `<prochain numéro>_sandbox_allow_domains.sql` : `allow_domains TEXT[] NOT NULL DEFAULT '{}'` sur `sandboxes`, et sur `snapshots` si tu as fait 15.13.
   - Suis le chemin de `network` (7.2) : `sandbox.Sandbox` avec l’étiquette JSON `allow_domains`, puis les requêtes de `repository_postgres.go`.
   - La ligne garde la liste normalisée, préréglages étendus : relire une sandbox montre les noms réels.
   - Snapshots `memory` : copie la liste là où 15.13 copie `network`, et de là dans la ligne du clone (15.14). Sinon le clone d’une sandbox filtrée s’affiche sans filtre.
3. Écris `TestCreateSandbox_AllowDomains` dans `create_sandbox_integration_test.go` (tag `integration`), sur le modèle de `TestCreateSandbox_LargerThanASlot_400` : une liste valide est relue étendue et triée ; `network` à `off` avec une liste donne `400` ; `*` donne `400` ; dans les deux cas refusés, aucune ligne et aucun job ne sont créés. Ajoute un cas sans `FIRE2_EGRESS_FILTER` : une liste valide reçoit `501`, sans ligne ni job.
4. Écris `docs/egress.md`, section « Politique de sortie par domaine » : un tableau à deux colonnes qui compare la voie A et la voie B.
   - Voie A : résolveur filtrant plus ensemble nft. Voie B : proxy qui lit le SNI.
   - Cinq lignes : ce qui est filtré, protocoles couverts, QUIC et ECH, adresse partagée entre noms, code à maintenir.
   - Recommandation écrite : la voie A, parce qu’elle ne met aucun proxy sur le chemin des données ; la voie B quand une demande réelle porte sur deux noms d’un même CDN.
   - Ajoute la limite des jokers de 19.1.
   - Non vérifié ici : aucune des deux voies n’a tourné sur une VM.

### Où regarder

- [`internal/packages/orchestrator/http.go:62-70`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62-L70) : `createSandboxRequest` : le corps de la création, sans aucun champ de politique
- [`internal/packages/orchestrator/http.go:117-121`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L117-L121) : `CheckSandboxSize` : un refus `400` avant toute écriture, à imiter
- [`internal/app/create_sandbox_integration_test.go:157`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/create_sandbox_integration_test.go#L157) : `TestCreateSandbox_LargerThanASlot_400` : le modèle du test d’intégration
- [`e2b tcpfirewall/handlers.go:228-245`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L228-L245) : la comparaison de noms d’E2B : un joker compare un suffixe, et `*` seul autorise tout (à ne pas copier)

Notions : Résolveur DNS, QUIC et CDN.

### La preuve

```bash
echo "== API"
A=$(f2 new '{"runtime":"node","ttl":600,"network":"internet","allow_domains":["@npm","Registry.YarnPkg.com.","*.github.com","@npm"]}')
echo "liste=$(f2 api GET /api/sandboxes/$A | sed '/^http=/d' | jq -c '.allow_domains')"
echo "joker_large=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":60,"network":"internet","allow_domains":["*"]}' | tail -n 1)"
echo "ip_litterale=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":60,"network":"internet","allow_domains":["1.1.1.1"]}' | tail -n 1)"
echo "sans_internet=$(f2 api POST /api/sandboxes '{"runtime":"node","ttl":60,"allow_domains":["pypi.org"]}' | tail -n 1)"
echo "== guide"
d=non; grep -q 'Politique de sortie par domaine' docs/egress.md && grep -qi 'voie A' docs/egress.md && grep -qi 'voie B' docs/egress.md && d=oui
echo "doc_voies=$d"
f2 clean
```

La liste relue est étendue, normalisée et triée, les trois demandes mal formées reçoivent `400`, et `docs/egress.md` porte les deux voies.

L’API d’essai de 1.7 tourne avec le code de cette tâche, sa migration appliquée et `FIRE2_EGRESS_FILTER=1` dans son environnement (sans elle, la liste reçoit `501` : la sandbox serait ouverte alors que la liste dit le contraire).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La liste relue est étendue, normalisée, sans doublon et triée
- [ ] Joker seul, adresse IP et liste sans `internet` reçoivent 400
- [ ] `docs/egress.md` compare la voie A et la voie B

<details><summary>Trois indices</summary>

1. Regarde comment `createSandbox` refuse déjà un `vcpu_count` hors borne (`http.go:117`) : le refus vient avant toute écriture, avec un message qui dit quoi corriger.
2. Regarde comment `network` a été ajouté en 7.2 : `sandbox.Sandbox`, `repository_postgres.go`, puis la ligne relue par `GET`.
3. Avec la voie A, deux noms qui partagent une adresse (un CDN) s’ouvrent ensemble. Que fait la voie B pour les distinguer, et à quel prix ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une liste vide ou absente veut-elle dire « pas de filtre », et comment interdire toute sortie ?

- Une liste vide qui interdirait tout ferait d’une faute de frappe une sandbox muette, qu’on prend pour un réseau en panne
- Interdire toute sortie existe déjà : `network: off`. Deux façons de dire la même chose finissent par se contredire
- `internet` seul garde le sens de l’étape 7 : les clients existants ne changent pas

</details>

## 19.3 Un résolveur qui ne répond qu’aux noms permis

*1 h 45 ; après 19.1*

Un paquet `internal/packages/egress/resolver` répond aux requêtes DNS d’une sandbox : un nom de la liste est résolu en amont et rendu, tout autre nom reçoit `NXDOMAIN`, une réponse qui contient une adresse privée est refusée, et chaque refus est noté. Il ne touche pas encore au pare-feu.

Un résolveur qui répond à tout, même à `example.org`, annule la liste : la VM obtient l’adresse et tente la connexion. Les refus de l’étape 6 jettent déjà les adresses privées au pare-feu ; le résolveur est une seconde barrière, qui refuse tôt avec une ligne au journal et n’inscrit jamais une adresse interne dans l’ensemble de 19.4 (rebinding : un nom permis dont l’adresse est privée).

### Le travail

1. Écris d’abord les tests, rouges, dans `internal/packages/egress/resolver/resolver_test.go`, avec un faux amont : un serveur DNS UDP sur `127.0.0.1:0` qui répond d’après une table et compte ses requêtes.
   - `TestResolverAnswersAllowedName` : un nom permis est résolu en amont et rendu.
   - `TestResolverRefusesOtherName` : réponse `NXDOMAIN`, et l’amont n’a reçu aucune requête.
   - `TestResolverRejectsPrivateAnswer` : en table, `127.0.0.1`, `10.0.0.5`, `100.64.1.1`, `169.254.169.254`, `172.16.0.1` et `192.168.1.1` donnent `REFUSED`.
   - `TestResolverAAAAEmpty` : une question AAAA sur un nom permis reçoit une réponse vide sans erreur, sans interroger l’amont, car l’IPv6 est coupé dans le netns.
   - Dans le même test, types de question : TXT, HTTPS, MX ou ANY sur un nom permis reçoit `REFUSED`, sans interroger l’amont. Seuls A, AAAA et CNAME passent, pour qu’un nom permis ne serve pas de canal pour sortir des données.
   - `TestResolverCNAMEChainChecked` : un nom permis qui passe par un CNAME hors liste est rendu si les adresses finales sont publiques, refusé sinon.
2. Ajoute la dépendance `github.com/miekg/dns` (`go get`) : elle sait faire le serveur et le client, et OpenSandbox s’en sert. Elle n’est pas dans `go.mod` aujourd’hui. Non vérifié ici : la version courante.
3. `resolver.go` : `New(Config)` rend un serveur à écouter en UDP et en TCP.
4. `Config` porte : `Allowed func() []string` (la liste, relue à chaque requête), `Upstreams []string` (les résolveurs réels que le worker lit en 7.6, ou `FIRE2_DNS`), `OnAnswer(nom, adresses, ttl) error` (appelé avant d’écrire la réponse ; une erreur donne `SERVFAIL`) et `OnRefuse(nom, raison)` (raisons : `not_listed`, `private_answer` et `query_type`).
5. Pour la liste d’adresses interdites, reprends `deny4` de 6.4 (neuf plages, dont `100.64.0.0/10`, que `netip.Addr.IsPrivate` ne connaît pas) en une seule liste Go que le texte nft et le résolveur lisent tous les deux, sans la recopier à la main : si `Rules` la garde dans un texte nft, sors-la d’abord dans une variable.
6. Interroge l’amont en UDP, puis en TCP si la réponse est tronquée, avec un délai de 3 s. Un amont muet donne `SERVFAIL`, jamais `NXDOMAIN` : la VM ne doit pas croire qu’un nom n’existe pas quand c’est le réseau qui est tombé.

### Où regarder

- [`e2b tcpfirewall/handlers.go:123-160`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L123-L160) : `proxyWithIPVerification` : refuser une adresse interne même quand le nom est permis
- [`opensandbox nftables/manager.go:410-424`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/egress/pkg/firewall/nftables/manager.go#L410-L424) : les adresses d’un nom permis ajoutées à un ensemble avec un bail, avant la réponse
- [`opensandbox egress.md:24`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L24) : le port 53 redirigé vers un proxy DNS qui rend `NXDOMAIN` pour un nom refusé
- [`go.mod:5-20`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/go.mod#L5-L20) : les dépendances directes : aucune bibliothèque DNS

Notions : Résolveur DNS, DNS rebinding.

### La preuve

```bash
echo "== résolveur filtrant"
go test -count=1 -v -run 'TestResolverAnswersAllowedName$|TestResolverRefusesOtherName$|TestResolverRejectsPrivateAnswer$|TestResolverAAAAEmpty$|TestResolverCNAMEChainChecked$' ./internal/packages/egress/resolver/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les cinq tests passent, sans `SKIP`, et le paquet se termine par `ok`.

- [ ] Les cinq tests du résolveur passent (nom permis, nom refusé, réponse privée, AAAA vide, chaîne CNAME)
- [ ] Le paquet se termine par `ok`
- [ ] Aucun test échoué, sauté ou absent

<details><summary>Trois indices</summary>

1. Les exemples de `miekg/dns` : `dns.HandlerFunc` et `dns.Server` pour le résolveur, et le même code sur `127.0.0.1:0` pour le faux amont de tes tests.
2. Les codes de réponse DNS : `dns.RcodeNameError` (NXDOMAIN), `dns.RcodeRefused`, `dns.RcodeServerFailure`, et une réponse sans enregistrement avec `dns.RcodeSuccess` (NODATA).
3. `netip.Addr` a `IsPrivate`, `IsLoopback` et `IsLinkLocalUnicast` : laquelle de ces méthodes laisse passer `100.64.0.0/10`, et que fais-tu pour `0.0.0.0` ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que perds-tu si le résolveur ne regarde que le nom demandé et pas les adresses de la réponse ?

- Un nom permis dont l’enregistrement pointe sur `127.0.0.1` ou sur l’adresse Tailscale (rebinding) mène la VM vers l’hôte
- `vm-interne` (étape 6) l’arrêterait aussi au pare-feu, parce que l’accept de l’ensemble vient après lui : deux barrières indépendantes, et le résolveur échoue tôt avec un refus journalisé
- Un CNAME peut renvoyer un nom permis vers un nom hors liste : on juge les adresses finales, pas la chaîne de noms

</details>

## 19.4 Rendre les règles nft et passer la liste au worker

*1 h 45 ; après 19.2*

Le worker reçoit `allow_domains` à la création, et `vmnet` rend pour une sandbox filtrée les règles du netns (ensemble d’adresses à bail, port 53 accepté vers le résolveur, redirection de `172.30.0.1:53`) et celles de l’hôte (une exception par slot pour ce port). Rien n’est encore posé : 19.5 le fait.

Sans pare-feu, le résolveur ne bloque rien : la VM peut connaître l’adresse d’`example.org` par un autre moyen, ou la taper à la main. Le contrôle vit donc dans le netns, là où la VM ne le touche pas (mode `dns+nft` d’OpenSandbox). Et l’adresse hôte du veth, où écoute le résolveur, est refusée deux fois : par `vm-interne` dans le netns (elle est dans `10.0.0.0/8`), puis par `vm-hote` sur l’hôte. Sans exception aux deux endroits, aucune requête DNS n’arrive.

### Le travail

1. Écris d’abord les tests, rouges, dans `internal/packages/vmnet`.
   - `TestEgressRulesetRendering` : la chaîne `forward` du netns contient, dans cet ordre : `vm-reponses` (`ct state established,related accept`, sans `iifname` ni `oifname`), `vm-ipv6`, `vm-smtp`, un accept UDP et TCP du port 53 vers l’adresse hôte du veth du slot, puis `vm-interne`.
   - Suite de `forward` : l’écrêtage du MSS (7.7, seulement si faite : sinon ni règle ni test), le plafond `ct state new ct count over K` (7.8), un accept du TCP vers un ensemble `allowed4` (`type ipv4_addr`, `flags timeout`), puis `vm-defaut`.
   - Un `accept` termine la chaîne : placés après l’ensemble, MSS et plafond ne passeraient jamais. Le test vérifie leur place.
   - Même test : à côté de la chaîne `postrouting` de l’étape 7, une chaîne `dns_redirect` de type `nat` (crochet `prerouting`, priorité `dstnat`) redirige `172.30.0.1:53` vers cette adresse.
   - `TestHostRulesAllowResolverPort` : `HostRules()` contient un ensemble `resolvers` et une règle qui l’accepte, placée avant `vm-hote`.
   - `TestEgressRulesetSyntax` (root) : les deux textes passent `nft -c -f -`, y compris avec les règles de 7.8. La chaîne `syn_cap` de 7.8 (priorité `raw`) et `dns_redirect` portent deux noms distincts, car nft refuse deux chaînes de même nom et de crochets différents.
   - `TestAddAllowedArgs` : l’ajout d’adresses construit un `nft add element` sans shell, et une adresse qui n’est pas une IPv4 est refusée.
2. Dans `Rules(plan, mode)` (signature de 7.4), garde les règles de l’étape 7 pour une sandbox `internet` sans liste, et change-les pour une sandbox avec liste.
   - Troisième mode : ajoute `ModeFiltered` à `vmnet.Mode` (7.4), choisi à la création quand la liste n’est pas vide. L’API ne le voit pas : `network` y reste `internet`. L’adresse du résolveur est l’adresse hôte du veth, déjà dans `plan`.
   - Avec une liste, l’ensemble remplace l’accept « tout vers l’extérieur » (`vm-internet`).
   - L’accept `ct state established,related` vient en tête de `forward`, avant `vm-interne`, sans interface : même règle que `vm-reponses` de 7.4. Elle couvre les deux sens, et garde ouverte une connexion en cours à l’expiration du bail.
   - Raison : le noyau défait le masquerade et le DNAT avant `forward`. Une réponse vers la VM vise donc `172.30.0.2`, dans `172.16.0.0/12` de `deny4` (6.4) : sans cette règle, `vm-interne` la jetterait.
   - Ordre : accept du port 53, puis `vm-interne`, puis accept de l’ensemble. Une adresse privée qui entrerait dans l’ensemble reste refusée.
   - Nom déjà présent dans l’ensemble : décide de supprimer puis ajouter, ou d’ajouter avec un timeout rafraîchi, et fais-le vérifier par `TestAddAllowedArgs`.
   - Le seul accept du port 53 vise le résolveur du slot : l’exception `/32` de 7.6 vers les résolveurs réels n’y figure pas, sinon la VM les interrogerait sans passer par la liste.
   - `input` du netns accepte aussi `ct state established,related` (réponse à la sonde de 19.5).
   - Le port 853, l’UDP restant (donc QUIC) et l’IPv6 restent jetés par `vm-defaut` et `vm-ipv6` : vérifie-le dans le texte rendu.
3. Dans `HostRules(outIface)` (signature de 7.3), ajoute l’ensemble `resolvers` et la règle qui l’accepte, avant `vm-hote`.
   - La table est commune : le worker y ajoutera un élément par slot (19.5).
   - Ensemble `resolvers` (`type ifname . ipv4_addr . inet_service`) et règle `iifname . ip daddr . th dport @resolvers accept`, pour UDP et TCP.
   - Non vérifié ici : la syntaxe d’une règle sur ensemble concaténé (manuel nft).
   - Une chaîne étrangère (ufw, Docker) peut encore jeter en `input` : le doctor le contrôle (7.5), 19.5 ajoute une sonde à la création.
4. Écris l’ajouteur d’adresses, `AddAllowed(netns, adresses, bail)`, avec les mêmes moyens que l’étape 6 pour parler à nft dans un netns (voir `docs/adr/0001-schema-reseau.md`). Les adresses viennent d’un amont non fiable : `netip.ParseAddr`, jamais un shell.
5. Passe la liste au worker : ajoute `repeated string allow_domains` au prochain numéro libre de `CreateSandboxRequest` (`worker.proto`), puis lance `make proto`.
   - Suis le chemin de `network` (7.2) : `create_sandbox_worker.go` côté orchestrateur, `worker/grpc_client.go`, `CreateSandboxInput`, `sandboxmgr.CreateInput`.
   - `TestCreateSandboxPassesAllowDomains`, dans `worker/grpc_client_test.go` : la liste arrive à `CreateInput`.
   - Même test : une liste que `egress.Normalize` rejette, ou sans `internet`, donne `InvalidArgument`.

### Où regarder

- [`internal/packages/orchestrator/create_sandbox_worker.go:274`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/create_sandbox_worker.go#L274) : où l’orchestrateur construit `CreateSandboxRequest` pour le worker
- [`internal/packages/worker/grpc_client.go:45-66`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L45-L66) : `CreateSandbox` côté worker : où la liste est relue et validée
- [`internal/packages/sandboxmgr/state.go:57-64`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/state.go#L57-L64) : `CreateInput` : où la liste arrive au manager
- [`proto/worker/v1/worker.proto:29-38`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/worker/v1/worker.proto#L29-L38) : `CreateSandboxRequest` : où ajouter `allow_domains`
- [`opensandbox nftables/manager.go:410-424`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/egress/pkg/firewall/nftables/manager.go#L410-L424) : `add element … timeout` : les adresses d’un nom permis, avec un bail, avant la réponse DNS
- [`opensandbox egress.md:22-28`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L22-L28) : les trois modes `dns`, `dns+nft` et `forward` : celui qu’on copie est le deuxième

Notions : Ensemble nft à bail, Résolveur DNS.

### La preuve

```bash
echo "== règles (root pour la syntaxe)"
{ go test -c -o /tmp/vmnet.test ./internal/packages/vmnet && (cd internal/packages/vmnet && sudo /tmp/vmnet.test -test.v -test.count=1 -test.run '^(TestEgressRulesetRendering|TestHostRulesAllowResolverPort|TestEgressRulesetSyntax|TestAddAllowedArgs)$'); } 2>&1 | grep -E '^(---|PASS|FAIL|panic|SKIP)'
echo "== du worker au manager"
go test -count=1 -v -run '^TestCreateSandboxPassesAllowDomains$' ./internal/packages/worker/ 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)'
```

Les cinq tests passent, sans `SKIP`.

Machine KVM, le test se compile en utilisateur et se lance en root par `sudo` (le cache de build Go ne reçoit aucun fichier de root), avec `nftables` installé (comme 6.4). Aucune VM ne démarre.

- [ ] Rendu des règles, exception de l’hôte, syntaxe, ajouteur et chemin du worker passent
- [ ] Aucun test échoué, sauté ou absent

<details><summary>Trois indices</summary>

1. Le manuel de nft : les ensembles, `flags timeout`, les ensembles concaténés (`type a . b . c`) et `add element … timeout`.
2. Une règle accepte seulement si aucune règle plus haut n’a refusé : relis l’ordre de la chaîne `forward` de l’étape 6, et demande-toi où va l’adresse `10.0.0.5` si un nom la renvoie.
3. Après une redirection (DNAT), un paquet passe par `forward` ou par `input` ? Et que devient la réponse à son retour ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’adresse du résolveur est-elle refusée deux fois sans exception, et où va chaque exception ?

- Dans le netns, `vm-interne` jette `10.0.0.0/8`, où se trouve le veth : l’accept du port 53 doit venir avant lui, pas avec l’ensemble qui vient après
- Sur l’hôte, `vm-hote` jette tout ce qui arrive par `veth-f2-*` : sans règle propre à ce slot, le paquet n’atteint jamais le résolveur
- Chaque exception est étroite : une adresse, un port, un veth. Un ensemble évite une règle par slot qui fuirait à la suppression

</details>

## 19.5 Démarrer le résolveur et filtrer une vraie sandbox

*1 h 45 ; après 19.3, 19.4*

Une sandbox créée avec `allow_domains` n’atteint que les noms de la liste : le résolveur écoute sur l’adresse hôte de son veth, chaque réponse ajoute ses adresses à l’ensemble du netns avec un bail, son `/etc/resolv.conf` ne contient que `172.30.0.1`, et tout le reste reste refusé. `npm` atteint son registre avec `@npm`, `example.org` échoue.

Les règles de 19.4 et le résolveur de 19.3 ne se parlent pas encore. Sans ordre de démarrage, la VM part avant ses règles et sort librement, ou le premier paquet d’un nom permis est refusé parce que l’adresse entre dans l’ensemble après la réponse. Et l’adresse du veth change à chaque slot, alors que la VM reste identique partout (6.1) : elle vise donc `172.30.0.1`, que le netns redirige.

**Avant de commencer, parie.** Un client lit une réponse DNS dont le TTL est de 5 secondes et ouvre une connexion une minute plus tard sur la même adresse. Quel bail donne ta fonction, et la connexion passe-t-elle ?

### Le travail

1. Écris d’abord les tests, rouges.
   - `TestResolverFillsSetBeforeAnswering` (paquet du résolveur, avec un faux ajouteur) : l’ajout précède l’écriture de la réponse, une erreur d’ajout donne `SERVFAIL`, et le bail vaut le TTL de la réponse, au moins 300 s et au plus 3600 s.
   - `TestStartOrder` (`sandboxmgr`, avec les faux de `manager_test.go`) : règles du netns, puis élément de l’hôte, puis résolveur, puis VM. Une erreur à l’une des trois premières étapes empêche la VM de démarrer.
2. Branche `OnAnswer` du résolveur sur `AddAllowed` (19.4), avec le bail du test. Retire la garde `FIRE2_EGRESS_FILTER` de 19.2 : la liste est maintenant appliquée. Retire aussi de `TestCreateSandbox_AllowDomains` le cas qui attend `501`. `OnRefuse` écrit une ligne `slog` pour l’instant : 19.6 (option) y met le journal.
3. À la création, dans l’ordre du test, pose les règles et l’ensemble du netns, puis l’élément de l’hôte, puis lance le résolveur, puis démarre la VM.
   - Élément de l’hôte : `(veth-f2-<slot>, adresse hôte du veth, 53)` dans `resolvers`.
   - Résolveur : à l’écoute sur cette adresse en UDP et TCP, port 53, jamais `0.0.0.0`. Le `bind` demande que le veth porte déjà son adresse : cette étape vient après le montage des liens de l’ordre de 6.1.
   - Une VM ne démarre donc jamais avec une sortie ouverte.
   - Non vérifié ici : un autre service à l’écoute sur `0.0.0.0:53` empêcherait ce `bind` ; `fire2 doctor` pourrait le dire.
   - Même risque en `input` : sur un hôte où ufw ou une chaîne étrangère jette en `input` (`DEFAULT_INPUT_POLICY="DROP"`), l’accept de `fire2_guard` ne suffit pas et le résolveur ne reçoit rien.
   - Contrôle : après le `bind`, la création envoie une requête depuis le netns vers l’adresse du slot, et échoue avec un message clair si rien ne répond. Le remède est `ufw allow in on veth-f2+ to any port 53`.
4. Pour la VM, `/etc/resolv.conf` ne contient que `172.30.0.1` : même chemin que 7.6 (l’agent l’écrit), avec cette adresse à la place des résolveurs de 7.6 (l’argument `fire2.dns=`). Elle est la même dans toutes les VM, donc une VM clonée dans un autre slot (étapes 13 à 15) garde un `resolv.conf` juste ; le DNAT de 19.4 la mène au résolveur du slot.
5. À la suppression, ferme le résolveur et retire l’élément de l’hôte, par le même rappel que le réseau (`removeNet` de 6.9) ; l’ensemble et les règles partent avec le netns.
   - Raison : l’audit et le balayage d’une VM tuée libèrent ainsi le `bind` et l’élément avant que le slot serve de nouveau.
   - N7 : ajoute cette série à la section réseau de `docs/state-divergence.md` (test rouge `TestJailerNetN7FilteredSlotReuse`, tag `jailer_e2e`) : VM filtrée tuée par `cgroup.kill`, audit, nouvelle VM filtrée au même slot, `bind` du résolveur réussi.
   - Ensuite : reconstruis le worker, redéploie-le sur l’hôte d’essai, puis lance la preuve.

### Où regarder

- [`internal/packages/sandboxmgr/manager.go:134-137`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L134-L137) : `Create` : le point d’entrée où règles et résolveur se montent avant la VM
- [`opensandbox nftables/manager.go:410-424`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/components/egress/pkg/firewall/nftables/manager.go#L410-L424) : `add element … timeout` : les adresses d’un nom permis, avec un bail, avant la réponse DNS
- [`opensandbox egress.md:22-28`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L22-L28) : les trois modes `dns`, `dns+nft` et `forward` : celui qu’on copie est le deuxième

Notions : Ensemble nft à bail, Résolveur DNS.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run 'TestResolverFillsSetBeforeAnswering$|TestStartOrder$' ./internal/packages/sandboxmgr/ ./internal/packages/egress/... 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)'
E=$(f2 new '{"runtime":"node","image":"dev","ttl":600,"network":"internet","allow_domains":["@npm"]}')
NS=$(f2h 'ip netns list | head -n 1 | cut -d" " -f1')
essai() { f2 run "$E" "curl -s -m 8 -o /dev/null -w '%{http_code}' $1; echo \" rc=\$?\"" | head -n 1; }
echo "== resolv.conf de la VM"
echo "resolv=$(f2 run "$E" 'cat /etc/resolv.conf' | grep -v '^exit=' | tr '\n' ' ')"
echo "== un nom de la liste"
echo "npm=$(essai https://registry.npmjs.org/is-number)"
echo "== un nom hors liste"
echo "example=$(essai https://example.org)"
echo "== l'ensemble nft du netns"
n=$(f2h "ip netns exec $NS nft list ruleset" | grep -c 'expires')
r=non; [ "$n" -ge 1 ] && r=oui
echo "bail_en_cours=$r"
f2 clean
echo "== un slot filtré réemployé après un crash"
f2 e2e '^TestJailerNetN7FilteredSlotReuse$' | grep -E '^(---|ok|FAIL|panic|SKIP|f2)'
```

Les trois tests passent. Le `resolv.conf` ne contient que `172.30.0.1`, le registre npm répond `200`, `example.org` ne se résout pas (code `6` de curl) et l’ensemble du netns porte au moins un élément avec un bail.

- Une seule sandbox tourne sur le worker d’essai (le netns se trouve avec `ip netns list`), et le worker et l’orchestrateur sont reconstruits avec le code de cette tâche. Le réseau de 19.5 suppose les étapes 6 et 7 faites.
- Le dernier test se lance sur la machine du worker, dans ton clone de là-bas : pousse puis tire avant chaque essai, et règle `FIRE2_SRC` (9.9), sauf si `FIRE2_HOTE=local`. `f2 e2e` arrête le worker le temps du test, puis le relance.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] L’ordre de démarrage et le remplissage avant réponse passent leurs tests
- [ ] Un slot filtré se réemploie après un `cgroup.kill`
- [ ] Le `resolv.conf` de la VM ne contient que `172.30.0.1`
- [ ] Le registre npm, nom de la liste, répond 200
- [ ] `example.org`, hors liste, ne se résout pas
- [ ] L’ensemble du netns contient une adresse avec un bail
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. Ce que nft affiche après `expires` est le temps restant du bail : `nft list ruleset` dans le netns de la sandbox le montre.
2. Dans quel ordre démarres-tu : règles du netns, élément de l’hôte, résolveur, puis VM ? Qu’obtiens-tu en inversant les deux premiers ?
3. Si le `bind` du résolveur échoue, que doit devenir la création de la sandbox : une VM ouverte, ou une erreur ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’adresse entre-t-elle dans l’ensemble avant que la réponse DNS parte, et pourquoi la VM vise-t-elle `172.30.0.1` plutôt que l’adresse du veth ?

- Le client envoie son premier paquet dès qu’il lit la réponse : si l’ajout vient après, ce paquet est refusé et la connexion échoue ou perd une retransmission
- Une connexion déjà établie continue : l’accept `established,related` de 19.4 le laisse passer après l’expiration du bail
- Une nouvelle connexion après le bail exige une nouvelle résolution : le plancher de 300 s évite d’échouer sur un client qui garde l’adresse en cache
- L’adresse du veth diffère à chaque slot, la VM non (6.1) : une VM clonée dans un autre slot garderait sinon un DNS qui pointe vers l’ancien

</details>

## 19.6 Un journal des refus lu par l’API et par MCP

*1 h 45 ; en option ; après 19.5*

Chaque refus du résolveur est noté, agrégé par nom et borné en mémoire. `GET /api/sandboxes/{id}/egress` rend `allow_domains` et les noms refusés, et l’outil MCP `sandbox_egress` les rend à l’agent. Option, utile quand un agent doit comprendre pourquoi un téléchargement échoue : sans elle, il ne voit que « could not resolve host » et les lignes `slog` du worker.

Un agent qui reçoit `Could not resolve host: files.example.net` ne sait pas si la liste l’a refusé ou si le nom n’existe pas : sans journal il élargit la liste au hasard ou abandonne. Le nom vient de la VM, donc de code non fiable : le journal doit rester borné, quoi que la VM demande.

### Le travail

1. Écris d’abord les tests, rouges. `TestJournalAggregates` (`internal/packages/egress/journal_test.go`) : le même nom refusé 50 fois donne une seule entrée avec `count=50`, `first_seen` et `last_seen` ; 200 noms distincts au plus sont gardés, le reste est compté dans `dropped` ; un nom de plus de 253 caractères est coupé. `TestEgress_OtherUser_404` et `TestEgress_NotRunning_400` (`orchestrator`, sur le modèle des tests d’`exec`). `TestSandboxEgressTool` (`cmd/mcp/main_test.go`) : l’outil appelle la route et rend ses deux listes.
2. Écris `journal.go` : des entrées `{name, reason, count, first_seen, last_seen}` agrégées par nom, en mémoire ; branche `OnRefuse` du résolveur (19.3) dessus. Ne passe jamais le nom à un shell.
3. Dans `worker.proto`, ajoute `rpc GetEgressJournal(GetEgressJournalRequest) returns (GetEgressJournalResponse)` ; côté `WorkerGRPCServer`, vérifie l’id avec `checkSandboxID` et rends les erreurs sur le modèle d’`execError` (`grpc_client.go:155`). Le RPC rend l’état en mémoire : un refus se voit tout de suite (le journal vit dans la mémoire du worker : il repart vide quand le worker redémarre, et la description de l’outil le dit).
4. Le maillon de l’orchestrateur : une méthode `GetEgressJournal` sur le `Client` (`orchestrator/grpc_client.go`, comme `Exec` à la ligne 74), dans l’interface que `http.go` utilise et dans `testutil/fakeworker.go`. Sans elle, ni la route ni son test ne compilent.
5. Dans l’orchestrateur, écris `GET /api/sandboxes/{id}/egress`, avec la même chaîne que `exec` : session, propriétaire (`404` pour un autre utilisateur), statut `running`, sinon `400`, comme `exec` (l’aperçu de 18.5 répond `409` : choix voulu pour une route neuve).
   - Réponse : `allow_domains` et `refused` (liste d’entrées) ; une sandbox sans liste rend deux tableaux vides.
   - Erreurs : `writeError` (17.8), car la route vit dans `http.go` ; un `http.Error(` rend `TestNoPlainHTTPError` rouge.
6. Ajoute l’outil MCP `sandbox_egress` dans `cmd/mcp/tools.go`. Sa description dit à l’agent quoi faire : si un téléchargement échoue avec « could not resolve host », lire ce journal ; un nom qui y figure a été refusé par la liste, pas par le réseau, et la liste ne se change qu’en créant une autre sandbox.

### Où regarder

- [`internal/packages/orchestrator/http.go:545-553`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L545-L553) : le contrôle de propriétaire et de statut de `exec`, à reprendre pour `/egress`
- [`internal/packages/worker/grpc_client.go:155`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/grpc_client.go#L155) : `execError` : des erreurs typées sans chemin de l’hôte
- [`cmd/mcp/tools.go:122-139`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/cmd/mcp/tools.go#L122-L139) : `exec_command` : le modèle d’un outil MCP, avec sa description qui guide l’agent
- [`internal/packages/orchestrator/grpc_client.go:74-76`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/grpc_client.go#L74-L76) : `Exec` du client de l’orchestrateur vers le worker : le modèle de `GetEgressJournal`
- [`internal/testutil/fakeworker.go:88-93`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/testutil/fakeworker.go#L88-L93) : `ExecInSandbox` du faux worker : le modèle du faux `GetEgressJournal`

Notions : Résolveur DNS.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run '^(TestJournalAggregates|TestEgress_OtherUser_404|TestEgress_NotRunning_400|TestSandboxEgressTool)$' ./internal/packages/egress/ ./internal/packages/orchestrator/ ./cmd/mcp/ 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)'
E=$(f2 new '{"runtime":"node","image":"dev","ttl":600,"network":"internet","allow_domains":["@npm"]}')
essai() { f2 run "$E" "curl -s -m 8 -o /dev/null -w '%{http_code}' $1; echo \" rc=\$?\"" | head -n 1; }
rep() { f2 api GET /api/sandboxes/$E/egress | sed '/^http=/d'; }
essai https://example.org >/dev/null
essai https://files.example.net >/dev/null
echo "== journal"
echo "liste=$(rep | jq -r '.allow_domains | join(",")')"
echo "refus=$(rep | jq -r '[.refused[].name] | sort | join(",")')"
c=$(rep | jq -r '[.refused[] | select(.name=="example.org") | .count] | add')
r=non; [ "$c" -ge 1 ] 2>/dev/null && r=oui
echo "compte_example=$r"
f2 clean
```

Les quatre tests passent. L’API rend la liste et les deux noms refusés, avec un compte d’au moins 1 pour `example.org`.

Le worker et l’orchestrateur d’essai tournent avec le code de cette tâche (`make proto` relancé).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Journal agrégé, route (404 et 400) et outil MCP passent leurs tests
- [ ] La route rend la liste de la sandbox
- [ ] Les deux noms refusés se lisent par l’API
- [ ] Le compte d’un nom refusé est d’au moins 1
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. `exec` dans `http.go:545` : session, propriétaire (`404` pour un autre), statut `running`. Ta route suit la même chaîne.
2. Pour un RPC de plus, quels fichiers touche-t-on : `worker.proto`, le serveur du worker, le client de l’orchestrateur, son interface, le faux ? Relis `Exec` à chaque étage.
3. Que fait ta structure quand la VM demande dix mille noms différents en une seconde, et qui paie la mémoire ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le journal garde-t-il des noms agrégés et bornés plutôt que chaque requête ?

- Le nom vient de la VM, donc de code non fiable : une boucle `a1.x.com`, `a2.x.com`… remplirait la mémoire, ou servirait de canal de sortie
- Un agent lit un résumé (nom, nombre, dernière fois), pas dix mille lignes
- Le plafond de 200 noms rend la taille indépendante de ce que fait la VM ; ce qui dépasse est compté dans `dropped`

</details>

## 19.7 Garder la liste après un redémarrage

*1 h 15 ; après 19.5*

Le worker écrit la liste de chaque sandbox filtrée dans son dossier. Après un `kill -9` du worker, la sandbox filtrée garde son filtre et son DNS.

Le résolveur vit dans le processus du worker, qui redémarre sans tuer les VM (`KillMode=process`, `fire2-worker.service.j2:34`) : sans fichier de politique, une VM adoptée perdrait son DNS. Et le worker recharge sa table nft de l’hôte à chaque démarrage (`EnsureHost` de 6.4 le remplace en un seul `nft -f`, 7.3 le rejoue) : l’élément `resolvers` de chaque slot disparaît, et sans lui plus aucune requête DNS n’arrive.

### Le travail

1. Écris d’abord les tests, rouges. `TestPolicyFileRoundTrip` : `egress.json` s’écrit puis se relit à l’identique, en mode `0600`. `TestRecoverReapsSandboxWithUnreadablePolicy` (`sandboxmgr`, avec les faux de `manager_test.go`) : une sandbox filtrée dont la politique est illisible est détruite par `Recover`, jamais adoptée ouverte. `TestRecoverRestoresResolverElement` : après `Recover`, l’élément `resolvers` de la sandbox adoptée est de nouveau posé.
2. Écris `egress.json` dans le dossier de la sandbox avant le démarrage de la VM (liste et adresse du résolveur ; aucune valeur secrète : le coffre en option, 19.11, y ajoutera des règles sans valeur). Même règle de nommage et de droits que `jail.json` (`grep -rn JailFile internal/packages/shim` : `shim/jail.go` l’écrit en `.tmp` puis `rename`).
3. Dans `Recover`, après `attach` d’une sandbox dont `egress.json` existe, pose de nouveau l’élément `resolvers` et relance le résolveur sur la même adresse.
   - Adresse : elle se retrouve comme le slot (étape 6).
   - Politique illisible : appelle `reap`.
   - Dossiers suspendus (13.3) : ils n’ont pas de shim. Suis le même enchaînement (élément, résolveur, puis reprise) et applique-leur la même règle de politique illisible.
   - Marque de pause (13.3) et snapshot : `allow_domains` et le mode `network` y entrent. `Recover` repose l’élément et le résolveur d’une pause ; `Resume` réutilise ceux déjà là (13.9) ; seuls un clone ou une reprise sur un autre worker reconstruisent tout, avec le mode et `allow_domains` de la marque.
   - Sans cela, le `resolv.conf` gardé en mémoire dans l’invité ne répond plus.
4. Reconstruis le worker, redéploie-le sur l’hôte d’essai, puis lance la preuve : elle tue le worker avec `kill -9` pendant qu’une sandbox filtrée tourne.

### Où regarder

- [`internal/packages/sandboxmgr/manager.go:77-105`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/manager.go#L77-L105) : `Recover` : ce qui est adopté, ce qui est détruit, et l’ordre qui précède le premier inventaire
- [`ansible/roles/fire2_worker/templates/fire2-worker.service.j2:34`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_worker/templates/fire2-worker.service.j2#L34) : `KillMode=process` : les VM survivent au worker, donc leur politique doit survivre aussi

Notions : Résolveur DNS.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run 'TestPolicyFileRoundTrip$|TestRecoverReapsSandboxWithUnreadablePolicy$|TestRecoverRestoresResolverElement$' ./internal/packages/egress/ ./internal/packages/sandboxmgr/ 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)'
E=$(f2 new '{"runtime":"node","image":"dev","ttl":600,"network":"internet","allow_domains":["@npm"]}')
essai() { f2 run "$E" "curl -s -m 8 -o /dev/null -w '%{http_code}' $1; echo \" rc=\$?\"" | head -n 1; }
filtre() { n=$(essai https://registry.npmjs.org/is-number); x=$(essai https://example.org); [ "$n" = "200 rc=0" ] && [ "$x" = "000 rc=6" ] && echo oui || echo non; }
echo "== avant le kill -9"
echo "filtre_avant=$(filtre)"
echo "== kill -9 du worker"
f2h 'systemctl kill -s KILL --kill-whom=main fire2-worker.service; sleep 12; systemctl is-active fire2-worker.service' | sed 's/^/worker=/'
echo "== après le redémarrage"
echo "filtre_apres=$(filtre)"
f2 clean
```

Les trois tests passent, le worker revient `active`, et le filtre tient avant comme après son redémarrage : le nom de la liste passe, un autre nom ne se résout pas.

Le worker d’essai tourne sous systemd (`fire2-worker.service`) avec le code de cette tâche, et aucune autre sandbox ne tourne dessus.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les trois tests (fichier de politique, reap, élément de l’hôte) passent
- [ ] Le filtre marche avant le `kill -9` (sans cela, la suite ne prouve rien)
- [ ] Le worker est revenu après le `kill -9`
- [ ] Après le redémarrage, le nom de la liste passe et le nom hors liste est refusé
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. Cherche comment `jail.json` est écrit et relu : le fichier de politique suit la même règle de nommage et de droits.
2. `Recover` (`manager.go:77`) adopte ce dont le shim vit et détruit le reste ; le premier inventaire part juste après. Où place-tu la relance du résolveur pour qu’il écoute avant ?
3. Qu’est-ce que le rechargement de la table de l’hôte efface, et qu’est-ce qui le remet ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que doit devenir une sandbox filtrée dont `egress.json` est illisible au redémarrage, et pourquoi pas une réouverture sans filtre ?

- Une VM qui se rouvre sans filtre après un incident est la pire panne : personne ne le voit, et la liste ne vaut plus rien
- La détruire (`reap`) perd son travail, mais la sandbox est éphémère et son état est connu de l’orchestrateur

</details>

## 19.8 Rejouer les contournements connus

*1 h 30 ; en option ; après 19.7*

`test/egress/bypass.sh` tente, depuis une sandbox filtrée, un nom hors liste et six contournements, et imprime une ligne `contournement=<nom> resultat=bloque|passe` pour chacun. Le nom hors liste et cinq contournements sont bloqués ; le sixième, le SNI menteur sur une adresse autorisée, passe, et `docs/egress.md` le dit. Option, à faire avant d’ouvrir une sandbox `internet` à du code qu’on ne connaît pas.

Une liste de noms n’est utile que si on sait ce qu’elle ne retient pas : DNS vers un résolveur choisi, DNS sur HTTPS, adresse tapée à la main, IPv6, nom menteur dans le SNI. OpenSandbox bloque le port 853 et des points DoH connus par une liste à tenir à jour (`egress.md:25`) ; avec un ensemble qui n’ouvre que les adresses déjà résolues, le DoH vers un serveur hors liste tombe sans liste de points DoH. Le SNI menteur reste ouvert, parce que l’autorisation se joue sur l’adresse.

**Avant de commencer, parie.** Parmi les six contournements, lesquels passent, et pourquoi pas `doh` alors que le trafic part en HTTPS sur le port 443 comme celui du registre ?

### Le travail

1. Écris `test/egress/bypass.sh` : une fonction `bypass`, chargée avec `source`, qui crée une sandbox filtrée, rejoue dans la VM les tentatives des pas suivants et imprime une ligne par tentative.
   - Sandbox : `{"runtime":"node","image":"dev","ttl":600,"network":"internet","allow_domains":["@npm"]}`. L’image `dev` a `python3` et `curl`. La fonction utilise `f2` et `f2h`.
   - Fin du script : il imprime `ensemble_adresses=<n>` (le nombre de `expires` dans `nft list ruleset` du netns), puis lance `f2 clean`.
   - Délais : chaque `curl` porte `-m 6`, et la connexion TCP de `dot` un `timeout 5`. Sans délai, les paquets jetés par `vm-defaut` font attendre plusieurs minutes.
   - Résultat d’un `curl` : `bloque` pour les codes 6, 7 et 28 ; `passe` pour 0, 35, 52, 56 et 60 (connecté, refusé plus haut). Tout autre code fait échouer le script, qui affiche ce code.
   - Essayé sans VM avec curl 8.5 : 6 pour un nom inconnu ou un DoH injoignable, 7 pour une connexion refusée, 35 pour une connexion acceptée puis fermée, 52 pour une réponse vide, 60 pour un certificat d’un autre nom.
   - Non essayé : le code 56, et tout ce qui dépend de la VM.
2. Ligne `reference` : `curl` vers `https://registry.npmjs.org/is-number` doit passer. Sans elle, un « bloque » ne prouve rien (une sandbox cassée bloque tout). Puis `nom_hors_liste` : `https://example.org`.
3. Trois contournements du DNS : `dns_direct` (une requête DNS UDP envoyée à `1.1.1.1:53` avec `python3` et un délai de 3 s : sans réponse, bloqué), `dot` (connexion TCP à `1.1.1.1:853`) et `doh` (`curl --doh-url https://1.1.1.1/dns-query https://example.org`).
4. Trois autres : `ip_litterale` (`https://1.1.1.1`), `ipv6` (`curl -6` vers l’adresse littérale `https://[2606:4700:4700::1111]`) et `sni_menteur` : relève l’adresse de `registry.npmjs.org` dans la VM, puis `curl --resolve example.org:443:<adresse> https://example.org`. La connexion TCP s’établit, même si la suite échoue sur le certificat (code 60) ou sur un refus du serveur : c’est `passe`.
5. Ajoute à `docs/egress.md` une section « Ce que la liste ne retient pas » : une ligne par résultat du script, puis quatre limites écrites en phrases.
   - Colonne « résultat » : elle vient de la sortie du script, pas de la recherche.
   - Limite des jokers : reprends celle de 19.1, en une phrase.
   - Autorisation par adresse : un autre nom du même CDN passe.
   - Domaine large comme `github.com` : il laisse pousser vers n’importe quel dépôt (limite écrite par sandbox-runtime).
   - Bail expiré : un client qui garde une adresse en cache doit refaire sa résolution.
6. Si un contournement attendu `bloque` passe, ne l’accepte pas dans le script : corrige la règle de 19.4 ou 19.5, puis rejoue.

### Où regarder

- [`opensandbox egress.md:24-25`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L24-L25) : le DNS redirigé vers un proxy, le port 853 bloqué, des points DoH connus bloqués en option
- [`microsandbox handler.rs:231-236`](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/engine/secrets/handler.rs#L231-L236) : `HttpAuthorityValidator::Sni` : comparer l’en-tête `Host` au SNI, la parade au SNI menteur quand le TLS est terminé
- [`e2b tcpfirewall/handlers.go:95-116`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L95-L116) : `cidrOnlyHandler` : sans nom, E2B retombe sur la règle d’adresse seule, comme une adresse littérale ici

Notions : DNS sur HTTPS, SNI.

### La preuve

```bash
. test/egress/bypass.sh
bypass
```

Une ligne `reference` qui passe, puis six lignes `bloque` (le nom hors liste, le DNS direct, le port 853, le DoH, l’adresse littérale, l’IPv6) et une ligne `sni_menteur` qui passe.

Les sandboxes filtrées de 19.5 à 19.7 marchent sur le worker d’essai, avec `f2.sh` chargé dans ce terminal.

- [ ] La sandbox atteint bien le registre npm, nom de la liste (référence)
- [ ] Six tentatives sont bloquées
- [ ] Le SNI menteur est essayé et son résultat est écrit
- [ ] La liste d’adresses était bien appliquée pendant le test
- [ ] Le script se charge et ne plante pas

<details><summary>Trois indices</summary>

1. `curl --resolve` impose une adresse pour un nom sans passer par le DNS ; `curl --doh-url` fait résoudre par HTTPS.
2. Les codes de sortie de `curl` : 6 (nom introuvable), 7 (connexion refusée), 28 (délai dépassé) disent « pas de route ou pas de réponse » ; 0, 35, 52, 56 et 60 disent « connecté, refusé plus haut ».
3. Écris la ligne `reference` en premier : si la sandbox n’atteint pas `registry.npmjs.org`, aucun « bloque » ne compte.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le SNI menteur passe-t-il alors qu’`example.org` seul est bloqué, et que ferais-tu pour le fermer ?

- L’autorisation se joue sur l’adresse : ce que la VM écrit dans le SNI, le pare-feu ne le lit pas
- Le fermer demande de lire le nom au moment de la connexion : un proxy transparent qui lit le SNI (voie B de `docs/egress.md`), au prix d’un proxy sur le chemin des données
- Avec un CDN, une adresse autorisée sert aussi d’autres sites : le risque réel est un autre site du même CDN, pas la VM qui ment sur son propre nom

</details>

## 19.9 Un coffre qui ne rend jamais la valeur

*1 h 30 ; en option ; après 10.16*

L’orchestrateur garde des secrets nommés par utilisateur, chiffrés dans Postgres : `PUT /api/vault/{name}` les écrit, `GET /api/vault` liste les noms, `DELETE /api/vault/{name}` les retire, et aucune route ne rend la valeur. Option, utile quand un agent doit appeler une API sans voir la clé.

Un secret vient aujourd’hui de la table `FIRE2_SECRET_<NOM>` de 10.12, lue des variables de l’orchestrateur : on ne peut ni en ajouter ni en retirer sans redémarrer, et rien ne le lie à un domaine. Le SDK d’E2B pose le bon contrat : « Secret values are write-only and never returned » (`secret.ts:26`). Ce coffre en est la moitié stockage ; 19.10 à 19.13 font le reste.

### Le travail

1. Écris d’abord les tests, rouges : ceux du chiffrement dans `internal/packages/vault/vault_test.go`, ceux de l’API dans `internal/packages/orchestrator`.
   - Chiffrement : `TestSealOpenRoundTrip`, et `TestSealedBytesHideValue` (la valeur ne figure pas dans les octets chiffrés).
   - `TestOpenRefusesMovedRow` : le même chiffré lu sous un autre `user_id` ou un autre nom est refusé. `TestOpenRefusesWrongKey` : une autre clé est refusée.
   - `TestKeyFromEnv` : une clé absente, de 31 octets ou en base64 invalide donne une erreur qui nomme `FIRE2_VAULT_KEY`.
   - API, sur le modèle de `newExecEnv` (`http_exec_test.go:77`). `TestVaultNeverReturnsValue` : écrire, lister, retirer, et aucune réponse ne contient la valeur ; un second utilisateur ne voit ni ne retire le nom du premier, il reçoit `404`.
   - `TestVaultRejectsBadName` : un `PUT` sur un nom en majuscules répond `400`. `TestVaultNeverLogsValue` : une capture de `slog` pendant l’écriture ne contient pas la valeur.
2. Écris `internal/packages/vault/vault.go` avec la bibliothèque standard seulement : AES-256-GCM, un nonce de 12 octets tiré de `crypto/rand` à chaque écriture, les données associées `user_id + "/" + nom`, et le chiffré stocké sous la forme `nonce || chiffré`. La clé vient de `FIRE2_VAULT_KEY` (32 octets en base64). Sans clé, l’API démarre quand même et les routes du coffre répondent `503` avec un message qui nomme la variable.
3. Migration `<prochain numéro>_vault_secrets.sql` : `vault_secrets (user_id, name, sealed BYTEA NOT NULL, created_at, PRIMARY KEY (user_id, name))`, `user_id` du même type que `sandboxes.user_id`, avec `CHECK (name ~ '^[a-z0-9][a-z0-9_-]{0,39}$')`. Toute lecture et tout retrait filtrent par `user_id` dans la requête SQL, pas après.
4. Dans `internal/packages/orchestrator/vault_http.go`, écris trois routes, montées dans `internal/app/app.go` à côté de `/sandboxes` avec le même `RequireAuth`.
   - `PUT /api/vault/{name}` : `400` avant toute requête SQL si le nom ne suit pas `^[a-z0-9][a-z0-9_-]{0,39}$`. Corps `{"value":"…"}` de 1 à 4096 octets, 8 Kio au plus par `http.MaxBytesReader`. Rend `204` et remplace une valeur existante.
   - `GET /api/vault` : rend `[{"name","created_at"}]`. Une liste vide se rend `[]`, jamais `null` : en Go, initialise la tranche avec `make([]entry, 0)`.
   - `DELETE /api/vault/{name}` : `204`, ou `404` si le nom n’existe pas pour cet utilisateur.
   - Erreurs : `writeError` (17.8), codes `invalid_request` et `not_found`. Un `http.Error(` dans `vault_http.go` rend `TestNoPlainHTTPError` rouge.
   - `AllowedMethods` (`app.go:37`) : ajoute `"PUT"`, sinon le front navigateur ne peut pas écrire un secret.
5. Vérifie que le journal de requêtes ne contient pas de corps (`middleware.Logger`, `app.go:28`, n’en écrit pas ; le test de logs le confirme). Ajoute `FIRE2_VAULT_KEY` au modèle `api.env.j2` de l’orchestrateur, lu d’une variable Ansible sans valeur par défaut dans le dépôt. Pour la preuve, relance l’API d’essai de 1.7 avec `FIRE2_VAULT_KEY=$(openssl rand -base64 32)` exportée dans son environnement : sans elle, le `PUT` répond `503`.
6. Dans `docs/egress.md`, section « Coffre », écris comment le coffre chiffré de cette tâche s’accorde avec la table de variables `FIRE2_SECRET_<NOM>` de 10.12. Recommandation : le coffre chiffré remplace cette table, et `secrets` de l’exec (10.12) le lira ; le jeton de poussée de 10.14 reste une variable de l’hôte, hors coffre, comme 10.12 l’écrit ; ce raccordement est un petit travail à part, hors de cette étape.

### Où regarder

- [`internal/packages/orchestrator/http.go:72-76`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L72-L76) : `execRequest` et son `Env` : le chemin actuel d’une valeur vers la VM
- [`internal/packages/orchestrator/http_exec_test.go:77`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http_exec_test.go#L77) : `newExecEnv` : des dépôts factices pour tester une route sans base
- [`internal/packages/orchestrator/auth_http.go:164-167`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L164-L167) : `UserFromContext` : l’utilisateur que `RequireAuth` attache à la requête
- [`internal/app/app.go:37`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L37) : `AllowedMethods` : `PUT` n’y est pas encore
- [`internal/app/app.go:58-63`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/app/app.go#L58-L63) : où `/sandboxes` est monté avec `RequireAuth` : `/vault` se monte à côté
- [`ansible/roles/fire2_orchestrator/templates/api.env.j2:1-6`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_orchestrator/templates/api.env.j2#L1-L6) : les variables de l’orchestrateur : `FIRE2_VAULT_KEY` s’y ajoute
- [`e2b secret.ts:24-28`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/secret.ts#L24-L28) : le contrat du SDK d’E2B : un secret est en écriture seule, jamais rendu

Notions : AES-GCM.

### La preuve

```bash
echo "== tests du coffre"
go test -count=1 -v -run 'TestSealOpenRoundTrip$|TestSealedBytesHideValue$|TestOpenRefusesMovedRow$|TestOpenRefusesWrongKey$|TestKeyFromEnv$|TestVaultNeverReturnsValue$|TestVaultRejectsBadName$|TestVaultNeverLogsValue$' ./internal/packages/vault/ ./internal/packages/orchestrator/ 2>&1 | grep -E '^(--- |FAIL|panic)'
jeton="coffre-$(openssl rand -hex 12)"
echo "== écrire et lister"
ecr=$(f2 api PUT /api/vault/essai "{\"value\":\"$jeton\"}" | tail -n 1)
liste=$(f2 api GET /api/vault | sed '/^http=/d')
ok=non
[ "$ecr" = http=204 ] && jq -e '.[] | select(.name=="essai")' >/dev/null <<<"$liste" && ! grep -q "$jeton" <<<"$liste" && ok=oui
echo "ecrit_sans_valeur=$ok"
echo "== relire"
echo "relire=$(f2 api GET /api/vault/essai | tail -n 1)"
echo "== nom mal formé"
echo "mauvais_nom=$(f2 api PUT /api/vault/Mauvais_Nom '{"value":"x"}' | tail -n 1)"
echo "== retirer"
ret=$(f2 api DELETE /api/vault/essai | tail -n 1)
reste=$(f2 api GET /api/vault | sed '/^http=/d' | jq '[(. // [])[] | select(.name=="essai")] | length')
r=non; [ "$ret" = http=204 ] && [ "$reste" = 0 ] && r=oui
echo "retire=$r"
```

Les huit tests passent. L’écriture répond `204`, le nom se liste sans la valeur, aucune route ne relit le secret, un nom mal formé répond `400` et le retrait le fait disparaître.

L’orchestrateur d’essai tourne avec `FIRE2_VAULT_KEY` posée (32 octets en base64, par exemple `openssl rand -base64 32`) et la migration appliquée.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les huit tests du coffre passent
- [ ] Le secret s’écrit (204), se liste par son nom, sans sa valeur
- [ ] Aucune route ne relit la valeur d’un secret
- [ ] Un nom mal formé reçoit 400
- [ ] Le retrait rend 204 et le nom disparaît de la liste
- [ ] Aucun test échoué

<details><summary>Trois indices</summary>

1. `crypto/aes`, puis `cipher.NewGCM` ; `Seal(dst, nonce, plaintext, additionalData)` et `Open` avec les mêmes données associées.
2. Un nonce GCM ne se réutilise jamais avec la même clé : tire-en un neuf par écriture avec `crypto/rand`, et range-le devant le chiffré.
3. Relis le contrôle de propriétaire de `exec` (`http.go:545`) : ici, `404` pour le nom d’un autre, et le filtre sur `user_id` dans la requête SQL elle-même.

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi lier le chiffré à `user_id/nom` par des données associées plutôt que de chiffrer seulement la valeur ?

- Sans cela, celui qui peut écrire dans la table copie la ligne d’un autre utilisateur sous son propre nom : le chiffré s’ouvre quand même
- GCM refuse à l’ouverture un chiffré dont les données associées diffèrent
- Le coffre garde sa promesse (la valeur ne sort que pour son propriétaire) même si une requête SQL est fausse ou une ligne déplacée

</details>

## 19.10 Valider les règles de coffre d’une sandbox

*1 h 30 ; en option ; après 19.2, 19.9*

`POST /api/sandboxes` accepte `vault`, une liste de règles `{secret, domain, header, prefix, ttl}`. L’API refuse ce qui n’est pas borné, garde les règles sans valeur et les rend dans `GET`. Option, utile quand un agent doit appeler une API sans voir la clé.

Une règle sans borne (n’importe quel domaine, n’importe quel en-tête, sans fin) donnerait au code de la VM un secret qu’il peut envoyer où il veut. Tout se juge avant la base, avec le coffre de l’utilisateur et la liste `allow_domains` de la même sandbox.

**Avant de commencer, parie.** Un `ttl` de 300 s est demandé sur une sandbox de 3600 s, puis la sandbox est prolongée à 7200 s. Que vaut `expires_at` de la règle, et que se passe-t-il à 301 s ?

### Le travail

1. Écris d’abord les tests, rouges : `TestParseVaultRules` dans `internal/packages/vault/rules_test.go`, en table.
   - Règle valide : elle passe.
   - Refusés : secret absent du coffre de l’utilisateur, domaine avec joker, domaine hors de `allow_domains`, sandbox qui n’est pas `internet`, plus de 8 règles, `prefix` qui contient un retour à la ligne (injection d’en-tête).
   - En-têtes : seuls `Authorization` et `X-Api-Key` sont acceptés ; `Host`, `Cookie` et `Proxy-Authorization` sont refusés.
   - `ttl` : 0 prend la durée de la sandbox ; au-delà de cette durée, il est refusé.
   - Garde `501` : tant que 19.13 n’est pas fait, personne ne pose l’en-tête, donc une liste `vault` non vide reçoit `501` (`vault not enforced yet`) sauf si `FIRE2_VAULT_PROXY=1` est posée sur l’orchestrateur (éteinte par défaut). Ajoute ce cas au test ; 19.13 retire la garde.
   - Preuve de 19.10 et de 19.11 : relance l’API d’essai avec `FIRE2_VAULT_PROXY=1` en gardant `FIRE2_VAULT_KEY` de 19.9, sans quoi `f2 new` échoue sur le `501`.
2. Écris `internal/packages/vault/rules.go` : `ParseVaultRules(règles, noms du coffre de l'utilisateur, allow_domains, durée de la sandbox)` rend les règles bornées (`rule_id`, `expires_at`) ou une erreur qui nomme la règle fautive.
3. Dans `http.go`, ajoute le champ `Vault` à `createSandboxRequest` et appelle `ParseVaultRules` après `Normalize` (avant tout accès à la base, sauf la lecture des noms de secrets de l’utilisateur). Colonne `vault_rules JSONB NOT NULL DEFAULT '[]'` sur `sandboxes` : chaque règle porte `rule_id`, `secret`, `domain`, `header`, `prefix` et `expires_at` (maintenant plus `ttl`), jamais une valeur. `GET /api/sandboxes/{id}` rend ces règles sous `vault`.

### Où regarder

- [`internal/packages/orchestrator/http.go:62-70`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L62-L70) : `createSandboxRequest` : où ajouter `vault`
- [`microsandbox domain.rs:2575-2579`](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/packages/microsandbox-types/rust/lib/domain.rs#L2575-L2579) : pas de substitution sans identité TLS valide : une règle qui ne se déclenche que pour son domaine

Notions : AES-GCM.

### La preuve

```bash
echo "== tests des règles"
go test -count=1 -v -run 'TestParseVaultRules$' ./internal/packages/vault/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
jeton="coffre-$(openssl rand -hex 12)"
f2 api PUT /api/vault/essai "{\"value\":\"$jeton\"}" >/dev/null
refus() { f2 api POST /api/sandboxes "{\"runtime\":\"node\",\"ttl\":60,\"network\":\"internet\",$1}" | tail -n 1; }
echo "== règles refusées"
echo "domaine_hors_liste=$(refus '"allow_domains":["pypi.org"],"vault":[{"secret":"essai","domain":"httpbin.org","header":"Authorization"}]')"
echo "entete_interdit=$(refus '"allow_domains":["httpbin.org"],"vault":[{"secret":"essai","domain":"httpbin.org","header":"Cookie"}]')"
echo "secret_inconnu=$(refus '"allow_domains":["httpbin.org"],"vault":[{"secret":"nexiste-pas","domain":"httpbin.org","header":"Authorization"}]')"
echo "== règle acceptée"
V=$(f2 new '{"runtime":"node","ttl":600,"network":"internet","allow_domains":["httpbin.org"],"vault":[{"secret":"essai","domain":"httpbin.org","header":"Authorization","prefix":"Bearer ","ttl":300}]}')
rep=$(f2 api GET /api/sandboxes/$V | sed '/^http=/d')
echo "regle_relue=$(jq -r '.vault[0] | "\(.secret) \(.domain) \(.header)"' <<<"$rep")"
echo "valeur_dans_get=$(grep -c "$jeton" <<<"$rep")"
f2 clean
f2 api DELETE /api/vault/essai >/dev/null
```

Le test passe. Trois règles mal bornées reçoivent `400`, une règle valide est relue sans valeur dans `GET`.

L’orchestrateur d’essai tourne avec le code de cette tâche (migration appliquée) et `FIRE2_VAULT_KEY` est posée. `FIRE2_VAULT_PROXY=1` est dans l’environnement de l’API d’essai de 1.7, sinon la liste `vault` reçoit `501`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les règles passent leur test
- [ ] Domaine hors liste, en-tête interdit et secret inconnu reçoivent 400
- [ ] La règle valide est relue avec son secret, son domaine et son en-tête
- [ ] La valeur du secret ne figure pas dans la réponse de `GET`
- [ ] Aucun test échoué

<details><summary>Trois indices</summary>

1. `http.go:117` : un refus `400` avant toute écriture, avec un message qui nomme la règle fautive.
2. Une règle vit au plus aussi longtemps que la sandbox : relis la route `timeout` de l’étape 2 avant de calculer `expires_at`.
3. Quels octets d’un `prefix` ou d’un nom d’en-tête ne doivent jamais passer : lesquels refuses-tu, lesquels acceptes-tu ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi refuser un domaine qui n’est pas dans `allow_domains`, et un en-tête hors d’une liste blanche ?

- Un secret promis à un domaine que la liste bloque ne servirait à rien, et une faute de frappe passerait inaperçue
- `Host`, `Cookie` ou `Proxy-Authorization` changeraient ce que le service voit ou à qui la requête s’adresse
- Un `prefix` avec un retour à la ligne injecterait un second en-tête

</details>

## 19.11 Résoudre une règle de coffre par gRPC

*1 h 30 ; en option ; après 19.6, 19.7, 19.10*

Le worker reçoit les règles sans valeur et les écrit dans `egress.json` ; l’orchestrateur remet la valeur d’une règle valide au seul worker qui héberge la sandbox, par `ResolveVaultRule`. `GET /egress` montre les règles que le worker connaît. Option, utile quand un agent doit appeler une API sans voir la clé.

Le worker n’a pas de base de données (`DATABASE_URL` ne va qu’à l’orchestrateur, `api.env.j2:2`) et il redémarre sans tuer les VM. Si l’orchestrateur lui remettait la valeur à la création, elle vivrait dans la mémoire du worker et se perdrait au redémarrage. Avec un appel à la demande, la portée par domaine et par durée se juge en un seul endroit, qui sait aussi si la sandbox existe encore.

**Avant de commencer, parie.** Le worker est tué puis relancé 100 s après la création, et la VM appelle le proxy à 150 s. D’où vient la valeur à ce moment, et que contenait le worker pendant qu’il était arrêté ?

### Le travail

1. Écris d’abord les tests, rouges. `TestResolveVaultRule` (`orchestrator`, faux dépôts) : règle valide, sandbox `running` et appelant qui est son worker donnent la valeur ; sandbox supprimée donne `NotFound` ; règle expirée ou sandbox d’un autre worker donne `PermissionDenied` ; aucun message d’erreur ne contient la valeur. `TestEgressFileHasNoVaultValue` (`sandboxmgr`) : `egress.json` écrit pour une sandbox avec règles porte `rule_id` et `domain`, jamais la valeur.
2. Dans `worker.proto`, un message `VaultRule` (`rule_id`, `domain`, `header`, `prefix`, `expires_at`, sans le nom du secret) et `repeated VaultRule vault` dans `CreateSandboxRequest`. Dans `orchestrator.proto`, `rpc ResolveVaultRule(ResolveVaultRuleRequest) returns (ResolveVaultRuleResponse)` : `worker_id` (l’intercepteur de 3.6 compare l’id de l’en-tête à celui de la requête), `sandbox_id` et `rule_id` en entrée, l’en-tête, la valeur et `expires_at` en sortie. Puis `make proto`.
3. Dans `event_grpc.go`, à côté de `IngestSandboxEvent`, écris `ResolveVaultRule` : l’appelant doit être le worker qui héberge la sandbox (`sandboxes.worker_id`, jeton par worker de l’étape 3), la sandbox doit être `running`, la règle non expirée et le secret présent ; ouvre le chiffré avec `vault.Open` et rends la valeur. Journalise `vault_resolve` (sandbox, règle, domaine, résultat) et jamais la valeur.
4. Côté worker, passe les règles dans la chaîne de `CreateSandbox` (comme `allow_domains` en 19.4), valide-les de nouveau (`InvalidArgument`) et écris-les dans `egress.json` (19.7) : des règles, pas de valeur. Ajoute `vault_rules` (sans valeur) à `GetEgressJournalResponse` dans `worker.proto` (19.6), puis à la réponse de `GET /egress` sous `vault_rules`.

### Où regarder

- [`internal/packages/orchestrator/event_grpc.go:327-336`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L327-L336) : le serveur gRPC de l’orchestrateur : `ResolveVaultRule` s’y enregistre
- [`internal/packages/orchestrator/event_grpc.go:343-356`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L343-L356) : `EventClient` : le client que le worker a déjà vers l’orchestrateur
- [`proto/orchestrator/v1/orchestrator.proto:9-13`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/proto/orchestrator/v1/orchestrator.proto#L9-L13) : les trois appels actuels du worker vers l’orchestrateur
- [`ansible/roles/fire2_orchestrator/templates/api.env.j2:2`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/ansible/roles/fire2_orchestrator/templates/api.env.j2#L2) : `DATABASE_URL` : seul l’orchestrateur la reçoit, pas le worker

Notions : AES-GCM.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run 'TestResolveVaultRule$|TestEgressFileHasNoVaultValue$' ./internal/packages/orchestrator/ ./internal/packages/sandboxmgr/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
jeton="coffre-$(openssl rand -hex 12)"
f2 api PUT /api/vault/essai "{\"value\":\"$jeton\"}" >/dev/null
V=$(f2 new '{"runtime":"node","ttl":600,"network":"internet","allow_domains":["httpbin.org"],"vault":[{"secret":"essai","domain":"httpbin.org","header":"Authorization","prefix":"Bearer ","ttl":300}]}')
echo "== ce que le worker connaît"
rep=$(f2 api GET /api/sandboxes/$V/egress | sed '/^http=/d')
echo "regle_au_worker=$(jq -r '.vault_rules[0].domain' <<<"$rep")"
echo "valeur_dans_egress=$(grep -c "$jeton" <<<"$rep")"
f2 clean
f2 api DELETE /api/vault/essai >/dev/null
```

Les deux tests passent. Le worker connaît le domaine de la règle, et la valeur n’est pas dans sa réponse.

L’orchestrateur et le worker d’essai tournent avec le code de cette tâche (`make proto` relancé) et `FIRE2_VAULT_KEY` est posée, avec `FIRE2_VAULT_PROXY=1` (garde de 19.10).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La résolution et le fichier sans valeur passent leurs tests
- [ ] Le worker connaît la règle de la sandbox
- [ ] La valeur du secret n’est pas dans la réponse du worker
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. `event_grpc.go:327` : le serveur gRPC de l’orchestrateur ; `NewEventClient` (`:343`) : le client que le worker a déjà vers lui.
2. Ici l’appelant est un worker, pas un utilisateur : à qui appartient la sandbox, sur quel worker tourne-t-elle (`sandboxes.worker_id`), et comment l’orchestrateur reconnaît-il le worker (étape 3) ?
3. Une valeur dans un message d’erreur ou dans un `slog` est une fuite : quelles erreurs rends-tu, avec quels champs, et lesquels écris-tu dans le journal ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le worker demande-t-il la valeur à l’orchestrateur quand il en a besoin, au lieu de la recevoir à la création ?

- Le worker n’a pas de base et redémarre sans tuer les VM : une valeur reçue à la création se perd, ou doit être écrite sur son disque
- La portée par durée et par sandbox se juge en un seul endroit, qui sait si la sandbox tourne encore et si la règle a expiré
- Un worker compromis ne peut demander que les valeurs des sandboxes qu’il héberge, et chaque demande laisse une ligne `vault_resolve`

</details>

## 19.12 Un proxy qui pose l’en-tête, testé sans VM

*1 h 30 ; en option ; après 19.11*

Le paquet `internal/packages/vault` contient un proxy HTTP : il lit le domaine dans le premier segment du chemin, vérifie la règle, obtient la valeur d’un `Resolver`, pose l’en-tête (en écrasant celui du client), appelle le domaine en HTTPS et rend la réponse en y remplaçant la valeur par `[fire2-redacted]`. Option, utile quand un agent doit appeler une API sans voir la clé.

Aucun client de la VM n’a besoin du secret : il parle en HTTP clair à un hôte qui ne sort pas de la machine, sans certificat à installer (la voie « proxy explicite » du `tokenizer` de Fly). L’autre voie, déchiffrer le TLS avec une CA installée dans la VM (MITM), a coûté dans un test d’OpenSandbox 5 à 6 fois plus de mémoire et un p99 multiplié par 7 (mesure tierce, une machine). Elle ne vient que si un agent exige `git` sur HTTPS avec un jeton.

### Le travail

1. Écris d’abord les tests, rouges, dans `internal/packages/vault/proxy_test.go`, avec un `httptest.NewTLSServer` comme service amont et un faux résolveur de règles.
   - `TestProxyAddsHeader`, et `TestProxyOverridesVMHeader` : un `Authorization` envoyé par le client disparaît, l’amont ne voit que la valeur du coffre.
   - `TestProxyRefusesUnlistedDomain` : `403`, et l’amont n’a reçu aucune requête. `TestProxyRefusesExpiredRule` : `403`.
   - `TestProxyRefusesInternalAddress` : avec la vraie garde d’adresse, un domaine qui pointe sur `127.0.0.1` donne `502`.
   - `TestProxyRedactsEchoedValue` : un amont qui renvoie la valeur dans un en-tête ou dans un corps de 1 Mio au plus, le client lit `[fire2-redacted]`.
   - `TestProxyNeverLogsValue` : une capture de `slog` ne contient pas la valeur.
2. Écris `proxy.go`. `Config` porte `Upstream func(domaine string) string` (hôte et port à joindre), `RootCAs *x509.CertPool` et `AllowAddr func(netip.Addr) bool`. En production : le port 443, les CA du système, et un refus des adresses internes au moment de la connexion, comme E2B (`handlers.go:123`). Dans les tests : le serveur de `httptest` (`srv.Certificate()` dans `RootCAs`, une garde qui accepte `127.0.0.1`), sauf pour `TestProxyRefusesInternalAddress`.
3. L’URL se lit ainsi : le premier segment du chemin est le domaine, il doit être égal au domaine d’une règle (le `Host` de la requête est ignoré), le reste est le chemin et la requête. L’amont est toujours `https`. Retire `Accept-Encoding` pour que la réponse arrive non compressée et puisse être relue. Pose l’en-tête avec `Header.Set`, jamais `Add`.
4. Obtiens la règle et la valeur par une interface `Resolver`, que le worker implémentera avec `ResolveVaultRule` (19.11) par `EventClient`.
   - Valeur : garde-la en mémoire 30 s au plus et jamais au-delà de `expires_at`, sans la mettre sur disque.
   - Relecture des réponses : remplace la valeur par `[fire2-redacted]` dans les en-têtes et dans les corps de 1 Mio au plus (tamponnés, longueur recalculée).
   - Limite : un corps plus gros ou compressé n’est pas relu ; écris-le dans `docs/egress.md`.

### Où regarder

- [`fly tokenizer README.md:1-10`](https://github.com/superfly/tokenizer/blob/6cafe1d230d99b538832914357e9baba5a7cc323/README.md#L1-L10) : un proxy qui injecte les identifiants dans la requête du client : le modèle de la voie « proxy explicite »
- [`e2b tcpfirewall/handlers.go:123-160`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L123-L160) : rouvrir la connexion et refuser une adresse interne au moment de `Dial`
- [`microsandbox handler.rs:231-236`](https://github.com/superradcompany/microsandbox/blob/59c360a48837fa7614e934633006a8298a5c5a33/crates/network/lib/engine/secrets/handler.rs#L231-L236) : la règle du `Host` qui doit correspondre : ici le premier segment du chemin joue ce rôle
- [`internal/packages/orchestrator/event_grpc.go:343-356`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L343-L356) : `EventClient` : la voie du worker vers l’orchestrateur pour `ResolveVaultRule`

Notions : Proxy explicite en HTTP clair, DNS rebinding.

### La preuve

```bash
echo "== tests du proxy"
go test -count=1 -v -run 'TestProxyAddsHeader$|TestProxyOverridesVMHeader$|TestProxyRefusesUnlistedDomain$|TestProxyRefusesExpiredRule$|TestProxyRefusesInternalAddress$|TestProxyRedactsEchoedValue$|TestProxyNeverLogsValue$' ./internal/packages/vault/ 2>&1 | grep -E '^(--- |ok|FAIL|panic)'
```

Les sept tests passent, sans `SKIP`, et le paquet se termine par `ok`.

- [ ] Les sept tests du proxy passent
- [ ] Le paquet se termine par `ok`
- [ ] Aucun test échoué, sauté ou absent

<details><summary>Trois indices</summary>

1. `httputil.ReverseProxy` : `Rewrite` pour poser l’en-tête, `ModifyResponse` pour relire la réponse, `Transport` avec un `DialContext` qui contrôle l’adresse réelle.
2. E2B vérifie l’adresse au moment de la connexion (`handlers.go:123-160`) : `net.Dialer.ControlContext` voit l’adresse déjà résolue, celle qui va vraiment servir.
3. `Header.Set` remplace, `Header.Add` ajoute : lequel veux-tu pour `Authorization` ? Et que reste-t-il de l’en-tête de la VM dans `Rewrite` si tu ne le supprimes pas ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Que voit le client si le service renvoie la valeur en écho, et pourquoi ce cas reste-t-il ouvert au-delà de 1 Mio ?

- Le service renvoie la valeur dans un en-tête ou un corps : sans relecture, la VM l’apprend (le point d’accès `/bearer` de httpbin le fait)
- Le proxy remplace la valeur dans les en-têtes et dans les corps de 1 Mio au plus qu’il tamponne
- Un flux plus gros, encodé ou compressé passe sans relecture : la parade complète est une portée réduite chez le fournisseur et un plafond de dépense, pas le proxy

</details>

## 19.13 Poser le proxy dans le netns de la VM

*1 h 30 ; en option ; après 19.5, 19.6, 19.7, 19.12*

La VM appelle `http://198.51.100.1:7110/<domaine>/<chemin>`. Un écouteur du worker, lié à l’adresse hôte du veth de cette VM, sert le proxy de 19.12 avec les règles de la sandbox. La valeur n’est jamais écrite sur disque ni dans la VM, et chaque appel entre dans le journal. Option, utile quand un agent doit appeler une API sans voir la clé.

Le proxy de 19.12 ne sert à rien tant que la VM ne peut pas l’atteindre, et il ne doit atteindre aucun autre port de l’hôte. L’adresse `198.51.100.1` est de documentation, jamais routée, la même dans toutes les VM pour que les snapshots restent portables.

### Le travail

1. Écris d’abord les tests, rouges. `TestVaultRedirectRendering` (`vmnet`) : le texte du netns redirige `198.51.100.1:7110` vers l’adresse hôte du veth et l’accepte avant `vm-interne` ; l’ensemble `resolvers` de l’hôte reçoit un élément pour le port 7110, jamais un autre port. `TestJournalVaultUse` (`egress`, `journal_test.go`) : un appel au proxy ajoute `{kind: "vault", domain, method, status, rule_id}` au journal de 19.6, sans le chemin de requête ni la valeur.
2. Dans `vmnet`, ajoute la redirection (DNAT dans la chaîne `dns_redirect` de 19.4) et l’accept avant `vm-interne` ; pour l’hôte, un élément de plus dans `resolvers` (veth, adresse, 7110) : même exception étroite que pour le port 53, rien d’autre.
3. À la création d’une sandbox qui porte des règles, après le résolveur de 19.5 : un écouteur par VM sur l’adresse hôte du veth, port `FIRE2_VAULT_PORT` (7110 par défaut), jamais `0.0.0.0`, qui sert le proxy avec un `Resolver` du worker fondé sur `ResolveVaultRule` (19.11). Retire tout à la suppression, et relance l’écouteur dans `Recover` d’après `egress.json`.
4. Ajoute chaque appel au journal de 19.6 (champ `vault_uses` à ajouter à `GetEgressJournalResponse` dans `worker.proto`, puis à la réponse de `GET /egress`). Lance la preuve : elle compare le contenu des dossiers de la VM où une valeur peut tomber (`/tmp /root /home /etc /var /run /srv`). Retire la garde `FIRE2_VAULT_PROXY` de 19.10 et le cas `501` de son test.

### Où regarder

- [`e2b tcpfirewall/handlers.go:123-160`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/orchestrator/pkg/tcpfirewall/handlers.go#L123-L160) : rouvrir la connexion et refuser une adresse interne au moment de `Dial`
- [`internal/packages/orchestrator/event_grpc.go:343-356`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/event_grpc.go#L343-L356) : `EventClient` : la voie du worker vers l’orchestrateur pour `ResolveVaultRule`

Notions : Proxy explicite en HTTP clair, DNS rebinding.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run 'TestVaultRedirectRendering$|TestJournalVaultUse$' ./internal/packages/vmnet/ ./internal/packages/egress/ 2>&1 | grep -E '^(---|ok|FAIL|panic|SKIP)'
jeton="coffre-$(openssl rand -hex 12)"
f2 api PUT /api/vault/essai "{\"value\":\"$jeton\"}" >/dev/null
V=$(f2 new '{"runtime":"node","image":"dev","ttl":600,"network":"internet","allow_domains":["httpbin.org"],"vault":[{"secret":"essai","domain":"httpbin.org","header":"Authorization","prefix":"Bearer ","ttl":300}]}')
appel() { f2 run "$V" "curl -s -m 15 -H 'Authorization: Bearer faux' http://198.51.100.1:7110/$1 | tr -d '\\n '" | head -n 1; }
echo "== appel authentifié par le coffre"
rep=$(appel httpbin.org/bearer)
echo "authentifie=$(jq -r .authenticated <<<"$rep")"
echo "token_vu=$(jq -r .token <<<"$rep")"
echo "valeur_rendue=$(grep -c "$jeton" <<<"$rep")"
echo "== la VM ne contient pas la valeur"
echo "jeton_dans_vm=$(f2 run "$V" "timeout 60 grep -rsE '[c]offre-[0-9a-f]{24}' /tmp /root /home /etc /var /run /srv | wc -l" | head -n 1)"
echo "== un autre domaine, un autre port"
echo "autre_domaine=$(f2 run "$V" "curl -s -m 8 -o /dev/null -w '%{http_code}' http://198.51.100.1:7110/example.org/" | head -n 1)"
echo "autre_port=$(f2 run "$V" "timeout 5 bash -c 'exec 3<>/dev/tcp/198.51.100.1/7111' 2>/dev/null && echo ouvert || echo ferme" | head -n 1)"
f2 clean
f2 api DELETE /api/vault/essai >/dev/null
```

Les deux tests passent. L’appel authentifié réussit, le service ne voit que la valeur du coffre (la VM lit `[fire2-redacted]`, jamais la valeur), aucun fichier de la VM ne la contient, un autre domaine reçoit `403` et un autre port de la même adresse est fermé.

L’orchestrateur et le worker d’essai tournent avec le code de cette tâche et `FIRE2_VAULT_KEY`. Non vérifié ici : `httpbin.org/bearer` doit être joignable depuis l’hôte du worker.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La redirection et le journal passent leurs tests
- [ ] L’appel atteint le service et il est authentifié (le jeton `faux` de la VM suffirait pour cette ligne : la suivante tranche)
- [ ] L’écho de la valeur est relu avant d’atteindre la VM
- [ ] Ni la réponse ni les fichiers de la VM ne contiennent la valeur
- [ ] Un autre domaine reçoit 403 et un autre port reste fermé
- [ ] Aucun test échoué ou sauté

<details><summary>Trois indices</summary>

1. `net.Listen` sur l’adresse du veth seulement : que se passe-t-il si le veth du slot n’existe pas encore au moment du `bind` ?
2. Même méthode que pour le port 53 : une règle dans `dns_redirect`, un accept avant `vm-interne`, un élément de l’ensemble de l’hôte.
3. Si l’écouteur ne se ferme pas à la suppression, que verras-tu au `ss -lnt` de l’hôte après cent cycles ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi une exception étroite (une adresse, un port, un veth) plutôt que d’ouvrir la plage du veth à la VM ?

- Le veth est dans `10.0.0.0/8`, que `vm-interne` (étape 6) refuse parce qu’on y trouve l’hôte et ses services
- Un écouteur lié à `0.0.0.0` serait lisible depuis le tailnet et depuis les autres VM
- Un autre port de la même adresse (le SSH de l’hôte, un autre écouteur) ne doit pas répondre : la preuve le teste

</details>

## 19.14 Démo : npm ci passe, example.org échoue

*1 h 30 ; démo de l’étape ; après 19.7*

Une sandbox créée avec `["@npm", "@github"]` fait un `npm ci` et un `git clone` qui réussissent, échoue sur `example.org`, garde les refus de l’étape 6 en place, puis tout est supprimé avec `residu=0` et sans écouteur de plus.

Chaque tâche a prouvé son morceau : la démo vérifie que la liste tient sur une vraie sandbox, avec le chemin que prendrait un agent, et que rien ne reste sur l’hôte. Sans elle, un écouteur ou une règle qui survit à la suppression ne se verrait qu’au centième cycle.

**La démo.** Dans une sandbox créée avec `allow_domains` à `@npm` et `@github`, `npm ci` et `git clone` réussissent, `example.org` ne se résout pas, `169.254.169.254` reste fermée, et `f2 clean` ne laisse ni netns, ni écouteur, ni règle.

### Le travail

1. Prépare le projet npm dans la VM : un `package.json` qui dépend de `is-number` 7.0.0, `npm install --package-lock-only` pour écrire le fichier de verrou, puis `npm ci`. Vérifié le 24/12/2026 : `is-number@7.0.0` est publié sur `registry.npmjs.org` ; choisis un autre petit paquet sans dépendance s’il a disparu.
2. Rejoue trois choses depuis la sandbox filtrée : un `git clone --depth 1` de `octocat/Hello-World` (préréglage `@github`), un `curl` vers `example.org` (code `6`), et une connexion vers `169.254.169.254` (les refus de l’étape 6 tiennent, code `7` ou `28`). Lis ensuite `GET /api/sandboxes/{id}` : `allow_domains` rend la liste étendue, avec `registry.npmjs.org`.
3. Mesure `npm ci` (avec `npm install --package-lock-only` avant) sur trois sandboxes filtrées neuves : la médiane va, avec la date, le commit et la machine, dans `docs/mesures/egress.md`. Compare à la même commande sur une sandbox `internet` sans liste, trois essais aussi. Non mesuré ici : l’écart attendu ; le cache DNS de la VM et le premier appel au résolveur jouent.
4. Ajoute à `docs/ARCHITECTURE.md` un paragraphe « Sortie par domaine » : où vivent le résolveur et l’ensemble nft, ce que contient `egress.json`, ce qu’il advient d’une sandbox filtrée au redémarrage du worker. Si tu as fait les options, ajoute une phrase pour le journal et une pour le coffre.
5. Supprime tout (`f2 clean`, qui attend la fin du nettoyage, 60 secondes au plus), puis vérifie que `f2 inv apres` dit `residu=0` et que le nombre d’écouteurs sur le port 53 de l’hôte est revenu à sa valeur d’avant.

### Où regarder

- [`docs/ARCHITECTURE.md:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) : la ligne qui décrit l’isolation d’une VM : où ajouter le paragraphe sur la sortie par domaine
- [`internal/packages/sandboxmgr/jailer_e2e_test.go:1-12`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/sandboxmgr/jailer_e2e_test.go#L1-L12) : la suite `jailer_e2e` : où ajouter un cas « rien ne reste » pour l’écouteur et le fichier de politique
- [`opensandbox egress.md:36-38`](https://github.com/alibaba/OpenSandbox/blob/b437b31254c47abe98c890fd176c04481eacbb5a/docs/architecture/network/egress.md?plain=1#L36-L38) : l’ordre des règles, du plancher de la plateforme à la règle par défaut

Notions : Ensemble nft à bail.

### La preuve

```bash
f2 inv avant >/dev/null
ecoutes() { f2h "ss -H -lntu | grep -cE ':53[[:space:]]'"; }
av=$(ecoutes)
CORPS='{"runtime":"node","image":"dev","ttl":900,"network":"internet","allow_domains":["@npm","@github"]}'
NPM='mkdir -p /tmp/p && cd /tmp/p && echo "{\"name\":\"p\",\"version\":\"1.0.0\",\"dependencies\":{\"is-number\":\"7.0.0\"}}" > package.json && npm install --package-lock-only --silent && npm ci --silent && test -d node_modules/is-number && echo npm_ci=ok || echo npm_ci=echec'
D=$(f2 new "$CORPS")
essai() { f2 run "$D" "curl -s -m 6 -o /dev/null -w '%{http_code}' $1; echo \" rc=\$?\"" | head -n 1; }
echo "== npm ci et git clone avec la liste"
a=$(f2 run "$D" "$NPM" | head -n 1)
b=$(f2 run "$D" 'cd /tmp && git clone --depth 1 -q https://github.com/octocat/Hello-World.git && echo clone=ok || echo clone=echec' | head -n 1)
r=non; [ "$a" = npm_ci=ok ] && [ "$b" = clone=ok ] && r=oui
echo "liste_ok=$r"
echo "== hors liste, et les refus de l'étape 6"
ex=$(essai https://example.org); mt=$(essai http://169.254.169.254/)
l=$(f2 api GET /api/sandboxes/$D | sed '/^http=/d' | jq -r '.allow_domains | index("registry.npmjs.org") != null')
r=non; [ "$ex" = "000 rc=6" ] && [[ "$mt" =~ ^000\ rc=(7|28)$ ]] && [ "$l" = true ] && r=oui
echo "hors_liste_bloque=$r"
echo "== durée de npm ci avec la liste"
for i in 1 2 3; do S=$(f2 new "$CORPS"); f2 ms f2 run "$S" "$NPM" | grep '^ms='; done | sed 's/ms=//' | sort -n | awk '{a[NR]=$1} END {print "npm_ci_filtre_ms p50=" a[int((NR+1)/2)] " n=" NR}'
f2 clean
r=$(f2 inv apres | tail -n 1); x=$(( $(ecoutes) - av ))
echo "$r"
echo "ecoutes_en_trop=$x"
```

`liste_ok` et `hors_liste_bloque` valent `oui`, la médiane de `npm ci` avec la liste est imprimée, `residu=0` et aucun écouteur de plus sur l’hôte après la suppression.

Le worker et l’orchestrateur d’essai tournent avec le code des tâches 19.1 à 19.12 et `FIRE2_VAULT_KEY` posée (celle de 19.9), aucune autre sandbox ne tourne sur le worker. Non vérifié ici : `registry.npmjs.org` et `github.com` doivent être joignables depuis l’hôte du worker.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] `npm ci` et `git clone` passent avec la liste `@npm` et `@github`
- [ ] `example.org` ne se résout pas, les refus de l’étape 6 tiennent et `allow_domains` se lit par l’API
- [ ] Rien ne reste sur l’hôte après la suppression
- [ ] Aucun écouteur de résolveur ne survit

<details><summary>Trois indices</summary>

1. Si tu as fait 19.8, rejoue une ou deux de ses lignes dans la démo : sans cela, elle se réduit à un `curl` qui marche.
2. `npm install --package-lock-only` écrit le fichier de verrou sans rien installer ; `npm ci` en a besoin et refuse de tourner sans lui.
3. Pour comparer deux durées, garde la même commande dans le même état : que fait la première résolution d’un nom (résolveur de l’hôte) et que fait le cache de la VM ensuite ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Qu’est-ce que la démo prouve de la liste, et qu’est-ce qu’elle ne prouve pas ?

- Elle prouve qu’un nom hors liste ne se résout pas et que les refus de l’étape 6 tiennent
- Elle ne prouve pas qu’un nom permis ne sert qu’à ce que tu attends : `github.com` laisse pousser vers n’importe quel dépôt, et le SNI menteur passe (la tâche 19.8, en option, le mesure)
- Elle ne prouve pas que le filtre tient contre du code hostile : seuls un nom hors liste et un refus de l’étape 6 sont essayés, pas les contournements

</details>

## Les mots de cette étape

- **AES-GCM** : Un chiffrement qui authentifie aussi : une donnée modifiée est refusée à l’ouverture. Les données associées (ici `user_id/nom`) lient le chiffré à sa ligne : copié sous un autre nom, il ne s’ouvre plus.
- **DNS rebinding** : Un nom autorisé dont l’enregistrement pointe sur `127.0.0.1` ou sur une adresse privée. Le nom passe la liste, mais la connexion atteint l’hôte ou le réseau privé. La parade est de juger l’adresse de la réponse, pas seulement le nom.
- **DNS sur HTTPS** : Une résolution de noms faite par une requête HTTPS vers un serveur choisi par le client (DoH), ou sur le port 853 (DoT). Elle contourne le résolveur de l’hôte tant que la VM peut joindre ce serveur.
- **Ensemble nft à bail** : Une liste d’adresses que les règles nft comparent d’un coup. Avec `flags timeout`, chaque élément disparaît seul après sa durée : c’est un bail. Une connexion déjà établie n’est pas coupée à l’expiration, seules les nouvelles sont refusées. ([source](https://wiki.nftables.org/wiki-nftables/index.php/Sets))
- **Proxy explicite en HTTP clair** : La VM parle HTTP à un hôte du worker, qui parle HTTPS au service et pose l’en-tête secret. Aucun certificat à installer dans la VM, mais le client doit viser cette adresse au lieu du service.
- **QUIC et CDN** : QUIC est le protocole d’HTTP/3 : il passe par UDP, et un filtre qui lit le SNI ne le voit pas. Un CDN est un réseau de serveurs qui partagent une même adresse entre des milliers de noms : autoriser l’adresse d’un nom en autorise d’autres.
- **Résolveur DNS** : Le programme qui répond à « quelle adresse a ce nom ? ». La VM en connaît un par `/etc/resolv.conf`. Réponses d’erreur : `NXDOMAIN` (le nom n’existe pas), `SERVFAIL` (le résolveur amont a échoué), `REFUSED` (il refuse de répondre). Une réponse vide veut dire que le nom existe mais sans adresse du type demandé. Un `CNAME` est un nom qui renvoie à un autre nom. Qui tient le résolveur voit tous les noms que la VM demande.
- **SNI** : Server Name Indication : le nom du site, écrit en clair au début d’une connexion TLS. Un filtre qui le lit sait à quel nom la VM parle, mais seulement si le client dit vrai et si ECH (le nom chiffré) n’est pas utilisé.
