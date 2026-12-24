<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->

# Étape 21. Parler le SDK d’E2B

[Feuille de route](../ROADMAP.md#étape-21-parler-le-sdk-de2b) · [avant : 20. Des snapshots qui voyagent](20-voyage.md)

Aujourd’hui un programme écrit pour le SDK d’E2B (la bibliothèque que ses clients importent en js ou en Python) ne peut pas parler à fire2. L’API de fire2 s’appelle `POST /api/sandboxes` avec un jeton Bearer (`http.go:52`, `auth_http.go:129`), alors que le SDK appelle `POST /v2/sandboxes` avec `X-API-Key`, puis parle à un second serveur, `envd`, pour les commandes et les fichiers. L’étape vient après les clés d’API (étape 3), les fichiers (étape 10) et les aperçus (étape 18), dont elle réutilise le tunnel pour atteindre `envd`. Elle est à la carte, mais elle suppose l’étape 18. Claude Code et Codex n’utilisent pas ce SDK : elle ne sert que si au moins une personne veut vraiment le SDK E2B tel quel, par exemple un harnais pour agents qu’elle ne veut pas réécrire (recherche 82, section 2 : sans cette demande, ne la prends pas). Cette demande est la première décision, au pas 1 de 21.1.

**À la fin** : fire2 fait tourner, avec deux adresses et une clé pour seul changement, un programme écrit pour le SDK E2B 2.68.0 en js (créer, lister, prolonger et tuer une sandbox, lancer des commandes, lire et écrire des fichiers) ; le SDK Python tient l’exemple de démarrage seulement, avec la liste publique de ce qui n’est pas couvert.

**Si tu t’arrêtes ici** : Après la tâche 21.9, le vrai SDK js crée une sandbox fire2 et y lance une commande ; la tâche 21.10 ajoute le code de sortie, l’utilisateur et la commande longue, puis 21.14 publie ce qui n’est pas couvert et joue l’exemple de démarrage ; les tâches 21.11, 21.12 et 21.13 (en option) rejouent douze cas du SDK, d’abord à la main puis en CI sans VM. Si 21.3 décide `translate`, fais 21.4 à 21.6 puis arrête-toi : la capacité de cette étape n’est alors pas livrée (pas de commandes ni de fichiers), et une étape de traduction, à écrire à ce moment-là, remplace 21.7 à 21.14.

| Tâche | Durée |
|---|---|
| [21.1 Voir le SDK appeler l’API](#211-voir-le-sdk-appeler-lapi) | 1 h |
| [21.2 Relever les neuf appels et leurs routes](#212-relever-les-neuf-appels-et-leurs-routes) | 1 h 15 |
| [21.3 Essayer le vrai envd et trancher](#213-essayer-le-vrai-envd-et-trancher) | 2 h |
| [21.4 Écrire les identifiants, le jeton et les erreurs](#214-écrire-les-identifiants-le-jeton-et-les-erreurs) | 1 h 15 |
| [21.5 Créer et tuer avec une clé d’API](#215-créer-et-tuer-avec-une-clé-dapi) | 1 h 45 |
| [21.6 Lister, relire et prolonger une sandbox](#216-lister-relire-et-prolonger-une-sandbox) | 2 h |
| [21.7 Relayer le plan de données jusqu’à envd](#217-relayer-le-plan-de-données-jusquà-envd) | 1 h 45 |
| [21.8 Mettre envd dans l’image](#218-mettre-envd-dans-limage) | 1 h 45 |
| [21.9 Lancer envd à la création, poser le jeton](#219-lancer-envd-à-la-création-poser-le-jeton) | 2 h |
| [21.10 Tester les commandes du SDK, dont celle de 70 s](#2110-tester-les-commandes-du-sdk-dont-celle-de-70-s) | 1 h 15 |
| [21.11 Écrire la suite du SDK en douze cas](#2111-écrire-la-suite-du-sdk-en-douze-cas) | 1 h 30 |
| [21.12 Rejouer la suite sans VM, avec envd local](#2112-rejouer-la-suite-sans-vm-avec-envd-local) | 1 h 45 |
| [21.13 Lancer la suite en CI, avec contre-épreuve](#2113-lancer-la-suite-en-ci-avec-contre-épreuve) | 1 h 15 |
| [21.14 Démo : l’exemple du SDK tourne sur fire2](#2114-démo--lexemple-du-sdk-tourne-sur-fire2) | 2 h |

## 21.1 Voir le SDK appeler l’API

*1 h ; après 10.16, 18.11*

Un dossier `test/e2bsdk/` épingle le SDK js 2.68.0, un faux serveur note la requête de `Sandbox.create()`, et le SDK refuse d’en envoyer une sans clé.

Sans ce relevé, l’adaptateur se construit sur ce que la doc d’E2B raconte et non sur ce que le SDK envoie. La tâche suppose l’étape 18 (aperçus) : son tunnel donne accès à `envd` dès 21.3.

**Avant de commencer, parie.** Quand `Sandbox.create()` tourne sans `E2B_API_KEY`, combien de requêtes le SDK envoie-t-il au serveur : 0, 1 ou 2 ?

### Le travail

1. Décide d’abord si l’étape a lieu d’être : la prends-tu parce qu’une personne réelle veut le SDK E2B tel quel (une issue, un message, une demande d’un utilisateur) ? Écris dans le message du commit de cette tâche qui l’a demandé et en quels mots. Sans demande réelle, arrête-toi ici : la recherche (82, section 2) refuse de copier `envd` sans ce signal.
2. Crée `test/e2bsdk/`, lance `npm init -y` dedans, mets `"type": "module"` dans son `package.json` puis `npm install --save-exact e2b@2.68.0`. La ligne `dependencies` doit dire `2.68.0` sans `^`. Ajoute `test/e2bsdk/node_modules/` à `.gitignore`. Le SDK demande Node 22.19 ou plus (champ `engines` de son `package.json`).
3. Écris `test/e2bsdk/faux-serveur.mjs` : `demarrer()` ouvre un serveur HTTP sur `127.0.0.1` (port libre) et rend `{url, journal, arreter}`. Il note chaque requête (méthode, chemin, présence de `X-API-Key`) et répond `404` à tout.
4. Écris `test/e2bsdk/releve.mjs` : il pointe `E2B_API_URL` et `E2B_SANDBOX_URL` vers le faux serveur, pose `E2B_API_KEY`, appelle `Sandbox.create()` dans un `try` (le faux serveur ne donne aucune réponse valable, seule la requête reçue compte), puis refait l’appel sans `E2B_API_KEY`.
5. Fais-lui imprimer `sdk=<version lue dans node_modules/e2b/package.json>`, une ligne `route api <MÉTHODE> <chemin>` par route vue, `cle_sur_chaque_appel_api=oui|non`, `appels_sans_cle=N` (les requêtes reçues pendant l’appel sans clé) et `essai_sans_cle=erreur:<nom de la classe d'erreur attrapée>`.
6. Commite `package.json` et le lockfile : la tâche 21.2 repart de ce dossier.

### Où regarder

- [`internal/packages/orchestrator/http.go:52`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L52) : les routes natives de fire2 : cinq, sans version dans l’URL
- [`e2b js-sdk/src/connectionConfig.ts:572`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/connectionConfig.ts#L572) : comment le SDK choisit l’adresse du plan de données quand `E2B_SANDBOX_URL` est posée
- [`e2b js-sdk/src/api/index.ts:111`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/api/index.ts#L111) : le SDK lève une erreur avant tout appel quand la clé manque

Notions : SDK E2B, Épingler une version, Plan de contrôle et plan de données.

### La preuve

```bash
echo "== SDK épinglé"
npm ci --silent --prefix test/e2bsdk 2>&1 | tail -3
[ "$(jq -r '.dependencies.e2b' test/e2bsdk/package.json)" = "2.68.0" ] && echo "epingle=oui" || echo "epingle=non"
echo "== première requête"
node test/e2bsdk/releve.mjs
```

La ligne `dependencies` est épinglée, le SDK installé est le 2.68.0, la création passe par `POST /v2/sandboxes` avec la clé, et sans clé le SDK lève une erreur sans rien envoyer.

Node 22.19 ou plus et npm (accès à npm pour `npm ci`). Rien d’autre : le relevé n’utilise ni VM ni orchestrateur.

- [ ] Le SDK installé est la version épinglée
- [ ] La création passe par POST /v2/sandboxes
- [ ] La clé est sur l’appel API
- [ ] Sans clé le SDK lève une erreur et n’envoie rien

<details><summary>Trois indices</summary>

1. Où regarder : `packages/js-sdk/src/api/index.ts` vers la ligne 111, et `connectionConfig.ts` vers la ligne 572.
2. La notion : le SDK a deux adresses, `E2B_API_URL` pour la vie de la sandbox et `E2B_SANDBOX_URL` pour ce qui tourne dedans.
3. Une question qui débloque : à quel endroit le SDK vérifie-t-il la présence de la clé, avant ou après avoir ouvert une connexion ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le SDK refuse-t-il d’envoyer une requête sans clé, et qu’est-ce que ça change pour l’adaptateur ?

- Le SDK lève `AuthenticationError` avant tout appel réseau : une fausse clé, elle, part au serveur, qui doit répondre `401`.
- L’adaptateur ne verra donc jamais le SDK sans clé, mais d’autres clients (curl) peuvent l’appeler sans : il refuse aussi ce cas.
- La clé n’est que sur le plan de contrôle : le plan de données, relevé en 21.2, a un autre mécanisme.

</details>

## 21.2 Relever les neuf appels et leurs routes

*1 h 15 ; après 21.1*

`releve.mjs` rejoue neuf appels du SDK contre un faux serveur qui parle Connect, et les routes réellement appelées sont écrites dans `test/e2bsdk/routes.txt`.

Le relevé fixe le périmètre de l’adaptateur, et sert de référence le jour où le SDK changera.

**Avant de commencer, parie.** Combien de routes différentes le SDK appelle-t-il pour créer une sandbox, lancer `echo`, écrire un fichier et tuer la sandbox : 2, 4 ou 8 ? Sur combien de serveurs ?

### Le travail

1. Complète `faux-serveur.mjs` : il note aussi la présence de `E2b-Sandbox-Id` et `E2b-Sandbox-Port`, et répond `201` à `POST /v2/sandboxes` (`templateID`, `sandboxID`, `clientID`, `envdVersion`), `204` aux `DELETE` et au `timeout`, `[]` à `GET /v2/sandboxes`, `404` à tout le reste.
2. Fais répondre `POST /process.Process/Start` par un flux Connect : chaque message est une enveloppe de 5 octets d’en-tête (un octet de drapeau, la longueur sur 4 octets, big-endian, octet de poids fort d’abord) suivie du JSON. Envoie `{"event":{"start":{"pid":1}}}`, `{"event":{"data":{"stdout":"<base64>"}}}`, `{"event":{"end":{"exitCode":0,"exited":true,"status":"exited"}}}` avec le drapeau 0, puis `{}` avec le drapeau 2. Réponds `POST /files` par un tableau `[{"path":…,"name":…,"type":"file"}]` et `GET /files` par du texte.
3. Dans `releve.mjs`, rejoue neuf appels : `Sandbox.create()`, `commands.run('echo hello')`, `files.write`, `files.read`, `files.list`, `getInfo()`, `setTimeout(120000)`, `Sandbox.list().nextItems()` et `kill()`, chacun dans un `try`. Le SDK peut aussi sonder `GET /health` d’envd : classe cette route avec les autres.
4. Imprime `sdk=…`, une ligne `route api …` ou `route envd …` par route distincte (l’id de sandbox remplacé par `{id}`, lignes triées ; une requête est `envd` quand elle porte `E2b-Sandbox-Id`), puis `cle_sur_chaque_appel_api`, `id_et_port_sur_chaque_appel_envd`, `appels_sans_cle` et `essai_sans_cle` comme en 21.1.
5. Avec l’option `--ecrire`, le script écrit les lignes `route` dans `test/e2bsdk/routes.txt`. Lance-le avec, puis commite ce fichier : les tâches 21.5, 21.6 et 21.14 s’en servent.

### Où regarder

- [`internal/packages/orchestrator/http.go:52`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L52) : les routes natives de fire2 : cinq, sans version dans l’URL
- [`e2b js-sdk/src/connectionConfig.ts:572`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/connectionConfig.ts#L572) : comment le SDK choisit l’adresse du plan de données quand `E2B_SANDBOX_URL` est posée
- [`e2b js-sdk/src/sandbox/index.ts:162`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/index.ts#L162) : les en-têtes `E2b-Sandbox-Id` et `E2b-Sandbox-Port` ajoutés à chaque appel `envd`

Notions : SDK E2B, Plan de contrôle et plan de données, Connect RPC.

### La preuve

```bash
echo "== SDK épinglé"
npm ci --silent --prefix test/e2bsdk 2>&1 | tail -3
[ "$(jq -r '.dependencies.e2b' test/e2bsdk/package.json)" = "2.68.0" ] && echo "epingle=oui" || echo "epingle=non"
echo "== relevé"
S=$(mktemp)
node test/e2bsdk/releve.mjs | tee "$S"
grep '^route ' "$S" | diff -q - test/e2bsdk/routes.txt >/dev/null && echo "routes_txt_a_jour=oui" || echo "routes_txt_a_jour=non"
```

La ligne `dependencies` est épinglée, le SDK installé est le 2.68.0, au moins neuf routes sont relevées (cinq sur l’API, quatre sur `envd`), la clé est sur chaque appel API, l’identifiant et le port sur chaque appel `envd`, un SDK sans clé n’envoie rien, et `routes.txt` est à jour.

Comme en 21.1 : Node 22.19 ou plus, accès à npm. Aucune VM ni orchestrateur.

- [ ] Le SDK installé est la version épinglée
- [ ] Neuf routes sont relevées, sur l’API et sur envd
- [ ] La création passe par l’API, la commande par envd
- [ ] La clé est sur l’API, l’identifiant et le port sur envd
- [ ] Le relevé commité est à jour

<details><summary>Trois indices</summary>

1. Où regarder : `packages/js-sdk/src/connectionConfig.ts` vers la ligne 572, et la table 3 de `recherche/25-e2b-sdk-api.md`.
2. La notion : le SDK parle à deux serveurs. L’API pour la vie de la sandbox, `envd` (le démon dans la VM) pour les commandes et les fichiers.
3. Une question qui débloque : que se passe-t-il quand `E2B_API_KEY` manque, et à quel endroit le SDK refuse-t-il ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’adaptateur de fire2 devra-t-il répondre à deux sortes de requêtes, alors que le SDK n’a que deux adresses à configurer ?

- `E2B_API_URL` et `E2B_SANDBOX_URL` peuvent recevoir la même adresse, mais le trafic reste de deux sortes : la vie de la sandbox, et ce qui tourne dedans.
- Les routes de l’API portent `X-API-Key` ; celles d’`envd` portent `E2b-Sandbox-Id`, `E2b-Sandbox-Port` et, plus tard, `X-Access-Token`.
- La clé n’arrive jamais sur le plan de données : l’adaptateur doit y reconnaître l’appelant par un autre moyen.

</details>

## 21.3 Essayer le vrai envd et trancher

*2 h ; après 21.2*

Le binaire `envd` 0.14.0, vérifié par sa somme, tourne dans une sandbox, répond par le tunnel d’aperçu, écrit un fichier, et ses mesures au repos sont écrites dans `docs/decisions/e2b-envd.md` avec une décision : embarquer ou traduire.

Les commandes et les fichiers du SDK peuvent passer par deux chemins : le vrai `envd` publié par E2B, ou un traducteur écrit dans l’adaptateur vers les processus (étape 8) et les fichiers (étape 10) de fire2. Je recommande `envd`, mais je ne l’ai jamais lancé dans une VM. Les tâches 21.7 à 21.14 supposent `envd` : la réponse se prend avec une mesure, avant d’écrire une route.

**Avant de commencer, parie.** Quelle mémoire résidente pour `envd` au repos : 5 Mio, 20 Mio ou 80 Mio ? Sur une VM de 256 Mio, à partir de combien devient-ce gênant ?

### Le travail

1. Écris `rootfs/envd.lock` : trois lignes `version=0.14.0`, `url=https://storage.googleapis.com/e2b-artifact-binaries/envd/v0.14.0/envd` et `sha256=<somme>` (amd64 seulement). Prends la somme dans le fichier `.sha256` publié à côté du binaire et compare-la à celle de `recherche/25-e2b-sdk-api.md` section 6.2 avant de commiter.
2. Dans une sandbox `internet` (étape 7), télécharge `envd` avec `curl` à l’adresse du lock, vérifie la somme avec `sha256sum -c`, rends-le exécutable, puis lance-le comme processus de fond (étape 8) sous `root`.
   - Arguments : `-isnotfc -no-cgroups -verbose -port 49983`. `-verbose` écrit une ligne de journal par requête : c’est pour cet essai court, 21.9 le retire.
   - `-isnotfc` saute la boucle MMDS et l’exportateur de journaux (aide du drapeau, `main.go:80`).
   - `-no-cgroups` évite des limites que l’image n’a pas préparées pour `envd`.
   - Corps de la requête qui lance le processus : `id`, `user`, `command` et `tag` (`id` et `tag` comme dans la preuve de 8.8, `user` comme en 8.12).
3. Joins-le par l’aperçu de l’étape 18 : `GET …/preview?port=49983` rend une adresse et un jeton ; envoie `GET /health` à `API_HOST` avec l’en-tête `Host` de cette adresse et `X-Fire2-Preview`. Attends `204` et note le délai depuis le lancement du processus. Refais la requête sans jeton : l’aperçu doit refuser.
4. Envoie un fichier par `POST /files?path=/tmp/t.txt` (corps brut, `Content-Type: application/octet-stream`, pris en charge par `envd` d’après `upload.go`) par le même chemin, puis relis-le avec `f2 run`.
5. Laisse `envd` au repos vingt secondes en mesurant sa mémoire et son CPU, puis écris `docs/decisions/e2b-envd.md`, en anglais.
   - Mémoire : `VmRSS` dans `/proc/<pid>/status`.
   - CPU : champs 14 et 15 de `/proc/<pid>/stat`, en ticks de 100 par seconde sous Linux x86.
   - Avec `-isnotfc`, la boucle qui interroge MMDS (le service de métadonnées de Firecracker) ne tourne pas : vingt secondes montrent si autre chose tourne.
   - Tableau de la page : `| Resident memory | … |`, `| Idle CPU | … |`, `| First /health | … |`, avec tes mesures.
   - Sous le tableau : ce que fire2 a déjà pour traduire (processus de fond, fichiers) et ce qui manque (PTY, `Stat`, `Move`, `WatchDir`, signal par pid).
6. Écris dans la page une ligne `Decision: envd` ou `Decision: translate`. Je recommande `envd`, sauf si une mesure dépasse son seuil.
   - Seuils : mémoire 64 Mio, CPU 1 %, premier `/health` 2 s ; durcis-les si tu veux.
   - Décision `translate` : fais encore 21.4 à 21.6 (le plan de contrôle : créer, lister, prolonger, tuer ; elles ne lancent pas `envd`), puis arrête-toi.
   - 21.7 à 21.14 ne s’appliquent plus, la démo 21.14 comprise : l’étape ne livre ni commandes ni fichiers.
   - Il faudra écrire à ce moment-là une étape de traduction, qui reprendra la place de la démo : des handlers Connect dans l’adaptateur pour `process.Process/Start`, `filesystem.*` et `/files`, appelant les routes des étapes 8 et 10, sans `/init`.
   - `Start` : l’adaptateur appelle `POST …/processes`, puis lit `…/logs` en boucle par lectures longues (8.8).
   - Le flux d’événements SSE (des lignes envoyées au fil de l’eau sur une réponse HTTP qui reste ouverte) et l’entrée standard sont des options de l’étape 8.
   - L’adaptateur est le seul à écrire le cadre Connect et il tient une table entre le `pid` que le SDK reçoit et l’`id` du processus fire2.
   - Il annonce un `envdVersion` bas : `0.6.1` ou `0.5.7` chez deux projets qui ont réécrit `envd` (recherche 25 section 6.2).

### Où regarder

- [`e2b envd main.go:80`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/main.go#L80) : le drapeau `isnotfc` : ce qu’il coupe
- [`e2b envd main.go:357`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/main.go#L357) : `envd` écoute sur `0.0.0.0` dans la VM
- [`e2b envd internal/api/auth.go:27`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/auth.go#L27) : les seules routes ouvertes sans jeton
- [`rootfs/install-agent.sh:85`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L85) : où l’image reçoit un binaire : le même motif servira pour `envd` en 21.6

Notions : envd, Mémoire résidente (RSS), Épingler une version, Plan de contrôle et plan de données, MMDS, Pseudo-terminal (PTY), vsock.

### La preuve

```bash
. rootfs/envd.lock
S=$(f2 new '{"runtime":"node","ttl":900,"network":"internet"}')
echo "== binaire épinglé"
R=$(f2 run $S "curl -fsSL -o /tmp/envd $url && echo '$sha256  /tmp/envd' | sha256sum -c - && chmod +x /tmp/envd")
echo "sha_ok=$(grep -q ': OK$' <<<"$R" && echo oui || echo non)"
echo "envd_version=$(f2 run $S '/tmp/envd -version' | head -1)"
echo "== envd par l'aperçu"
t0=$(date +%s%N)
f2 api POST "/api/sandboxes/$S/processes" '{"id":"envd","tag":"envd","user":"root","command":["/tmp/envd","-isnotfc","-no-cgroups","-verbose","-port","49983"]}' >/dev/null
L=$(f2 api GET "/api/sandboxes/$S/preview?port=49983" | grep -v '^http=' | jq -r '.url')
H=$(sed -E 's#^[a-z]+://([^/]+)/.*#\1#' <<<"$L"); T=$(sed -E 's/.*fire2_preview=//' <<<"$L")
sante() { curl -s -o /dev/null -w '%{http_code}' -H "Host: $H" -H "X-Fire2-Preview: $T" "http://$API_HOST/health"; }
for i in $(seq 1 100); do [ "$(sante)" = 204 ] && break; sleep 0.05; done
t1=$(date +%s%N)
echo "health_http=$(sante)"
echo "ms_premier_health=$(( (t1 - t0) / 1000000 ))"
echo "sans_jeton_http=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: $H" "http://$API_HOST/health")"
printf salut | curl -s -o /dev/null -X POST -H "Host: $H" -H "X-Fire2-Preview: $T" -H 'Content-Type: application/octet-stream' --data-binary @- "http://$API_HOST/files?path=/tmp/t.txt"
echo "fichier_ecrit=$(f2 run $S 'cat /tmp/t.txt' | head -1)"
echo "== mesures au repos"
P=$(f2 run $S 'for p in /proc/[0-9]*; do [ "$(cat $p/comm 2>/dev/null)" = envd ] && basename $p; done' | head -1)
echo "envd_rss_kib=$(f2 run $S "grep VmRSS /proc/$P/status" | awk '/VmRSS/ {print $2}')"
C1=$(f2 run $S "cut -d' ' -f14,15 /proc/$P/stat" | head -1 | awk '{print $1+$2}'); sleep 20
C2=$(f2 run $S "cut -d' ' -f14,15 /proc/$P/stat" | head -1 | awk '{print $1+$2}')
echo "envd_cpu_pct=$(awk -v a=$C1 -v b=$C2 'BEGIN {printf "%.1f", (b-a)/20}')"
echo "== décision écrite"
echo "decision=$(sed -n 's/^Decision: //p' docs/decisions/e2b-envd.md | head -1)"
echo "lignes_de_mesure=$(grep -cE '^\| (Resident memory|Idle CPU|First /health) \| [0-9]' docs/decisions/e2b-envd.md)"
f2 clean
```

Le binaire a la somme du lock et affiche sa version, `/health` répond `204` par l’aperçu et `401` sans jeton, le fichier envoyé est relu, la mémoire et le CPU au repos sont imprimés, et la page de décision contient une décision et ses trois lignes de mesure.

Un orchestrateur et un worker d’essai tournent avec le code des étapes 7, 8, 10 et 18 (réseau `internet`, processus de fond, aperçus avec `PREVIEW_DOMAIN` et `PREVIEW_SECRET` posés), `API_HOST` et `FIRE2_HOTE` sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait. L’image contient `curl` (étape 4). Les trois lignes du tableau de `docs/decisions/e2b-envd.md` commencent par les libellés exacts de l’énoncé.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le binaire téléchargé a la somme épinglée et la bonne version
- [ ] envd répond par l’aperçu, et l’aperçu refuse sans jeton
- [ ] Un fichier écrit par envd est relu dans la VM
- [ ] La mémoire résidente d’envd au repos est mesurée
- [ ] La décision est écrite (envd, ou translate : l’étape s’arrête), avec ses trois lignes de mesure

<details><summary>Trois indices</summary>

1. Où regarder : `packages/envd/main.go` (les drapeaux, ligne 80) et `recherche/25-e2b-sdk-api.md` section 6.1 (ce que `envd` fait au démarrage).
2. La notion : `-isnotfc` retire la boucle MMDS et l’écouteur vsock, `envd` n’écoute plus qu’en TCP. Le tunnel de l’étape 18 le rend joignable sans vsock, par `127.0.0.1` dans la VM.
3. Une question qui débloque : si `envd` meurt, qui le relance, et que devient le jeton qu’il gardait en mémoire ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Quelle mesure te ferait traduire plutôt qu’embarquer `envd`, et pourquoi pas la seule taille du binaire ?

- La mémoire résidente et le CPU au repos se paient dans chaque sandbox ; la taille du binaire, une fois par image.
- Le délai avant le premier `/health` s’ajoute à chaque création de sandbox.
- Traduire coûte du code à maintenir (PTY, signaux, `Stat`, `Move`, `WatchDir`) que `envd` donne déjà, et chaque version du SDK peut en demander plus.
- La sécurité compte aussi : `envd` écoute sur `0.0.0.0` dans la VM et tourne en root, donc le jeton de `/init` et le tunnel décident de qui l’atteint.
- `translate` arrête l’étape : les tâches suivantes supposent `envd`.

</details>

## 21.4 Écrire les identifiants, le jeton et les erreurs

*1 h 15 ; après 21.3*

Le paquet `internal/packages/e2bcompat/` convertit un UUID en identifiant de 32 hexadécimaux, calcule le jeton d’accès par HMAC et écrit les erreurs au format du SDK : quatre tests le prouvent, sans serveur.

L’API native génère un UUID avec tirets (`http.go:175`) ; le SDK et l’aperçu de l’étape 18 veulent `<port>-<32 hexadécimaux>`. Montrer dès maintenant l’identifiant sans tirets évite de migrer des identifiants plus tard.

### Le travail

1. Écris d’abord les quatre tests dans `internal/packages/e2bcompat/`, puis lance-les : ils ne compilent pas encore.
   - `TestSandboxIDRoundTrip` : un UUID rend 32 hexadécimaux minuscules et le même UUID revient. Refus de 31 ou 33 caractères, d’une majuscule, d’un caractère non hexadécimal, d’un UUID avec tirets.
   - `TestAccessToken` : même id et même secret, même jeton ; autre id ou autre secret, autre jeton.
   - `TestErrorBody` : toute erreur est `{"code":N,"message":"…"}`.
   - `TestEnvdVersionMatchesLock` : la constante `EnvdVersion` égale la ligne `version=` de `rootfs/envd.lock` (tâche 21.3).
2. Écris `ids.go` (`ToE2B`, `FromE2B`), `token.go` (`AccessToken(secret, id)` : HMAC-SHA256 de l’id à 32 hexadécimaux, le secret en clé, rendu en hexadécimal minuscule de 64 caractères), `errors.go` et `version.go` (`const EnvdVersion = "0.14.0"`).
3. Lance les quatre tests, puis la preuve.

### Où regarder

- [`internal/packages/orchestrator/http.go:175`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L175) : où naît l’identifiant : `uuid.NewString()`
- [`e2b spec/openapi.yml:1115`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/spec/openapi.yml#L1115) : le schéma `Sandbox` : les quatre champs obligatoires de la réponse de création

Notions : HMAC, Plan de contrôle et plan de données.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run '^(TestSandboxIDRoundTrip|TestAccessToken|TestErrorBody|TestEnvdVersionMatchesLock)$' ./internal/packages/e2bcompat/ 2>&1 | grep -E '^(--- |FAIL|ok|#)|\.go:[0-9]+'
echo "== version"
L=$(sed -n 's/^version=//p' rootfs/envd.lock)
C=$(grep -oE 'EnvdVersion *= *"[0-9.]+"' internal/packages/e2bcompat/version.go | grep -oE '[0-9]+(\.[0-9]+)+')
echo "version_alignee=$([ -n "$L" ] && [ "$L" = "$C" ] && echo oui || echo non)"
```

Les quatre tests passent, le paquet se termine par `ok` et la constante `EnvdVersion` égale la version du lock.

`rootfs/envd.lock` existe (tâche 21.3). Ni orchestrateur ni VM.

- [ ] Les quatre tests passent
- [ ] Le paquet compile et se termine par ok
- [ ] Aucun échec ni erreur de compilation
- [ ] La version d’envd annoncée est celle du lock

<details><summary>Trois indices</summary>

1. Où regarder : `http.go:175` (naissance de l’UUID) et le schéma `Sandbox` de `spec/openapi.yml` d’E2B pour les champs de la réponse.
2. La notion : un HMAC rend un jeton que l’adaptateur recalcule sans rien stocker, tant qu’il garde son secret.
3. Une question qui débloque : que se passe-t-il pour les sandboxes déjà créées si tu redémarres l’adaptateur avec le même secret ? avec un autre ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi le jeton d’accès est-il un HMAC de l’identifiant plutôt qu’une valeur aléatoire gardée en base ?

- L’adaptateur n’a pas de base : il recalcule le jeton à chaque requête, après n’importe quel redémarrage.
- Il suffit de garder le secret : changer le secret révoque tous les jetons d’un coup.
- Comparer deux jetons se fait avec `hmac.Equal`, en temps constant.

</details>

## 21.5 Créer et tuer avec une clé d’API

*1 h 45 ; après 21.4*

Le SDK fait `Sandbox.create()` et `kill()` contre un nouveau binaire `cmd/fire2-e2b` : il reçoit la clé dans `X-API-KEY`, la transmet à l’API native, et rend un identifiant de 32 hexadécimaux et un jeton d’accès ; les champs de création que fire2 ne sait pas tenir sont refusés.

L’API native ne connaît ni `POST /v2/sandboxes` ni l’en-tête du SDK, et exige un champ `runtime` (`http.go:113`). Le corps du SDK porte aussi `volumeMounts`, `network`, `iam`, `mcp`, `autoPause` et `autoResume` : les ignorer en silence donnerait une sandbox sans volume, sans que le programme le sache.

### Le travail

1. Écris d’abord les tests dans `internal/packages/e2bcompat/`, avec une fausse API native, puis lance-les : ils ne compilent pas encore.
   - `TestCreateBodyMapping`, en table : `{"templateID":"base"}` avec `timeout` et `envVars` vides ; `templateID` inconnu : `404` ; `allow_internet_access` à `true` : devient `network: internet`.
   - Même test, tailles : `cpuCount` et `memoryMB` deviennent `vcpu_count` et `mem_size_mib`, avec `400` au-dessus des bornes de l’API native (`MaxSandboxVcpu` et `MaxSandboxMemMiB`, posées en 9.10 et lues par `CheckSandboxSize`, `monitoring.go:69`).
   - Même test, champs refusés : `501` avec le nom du champ pour `metadata`, `volumeMounts`, `network`, `iam` et `mcp` non vides, `autoPause: true` et `autoResume.enabled: true`.
   - `TestNativeStatusMapping` : `401`, `404`, `429` et `503` de l’API native gardent leur code.
   - `TestKillAlreadyStopped` : l’API native répond `204` à une sandbox déjà arrêtée, E2B répond `404` (le SDK rend alors `false`) : rends `404`.
   - `TestConfigRefusesShortSecret` : `ConfigFromEnv` avec un secret de 31 octets doit rendre une erreur.
2. Écris `native.go` : un client de l’API native qui prend l’URL de base et recopie `X-API-Key` de la requête entrante vers la requête native. Ne journalise jamais la valeur de la clé.
3. Écris `server.go` : `POST /v2/sandboxes` crée la sandbox, `DELETE /sandboxes/{id}` la tue et `GET /health` rend `200`.
   - Création : lis `templateID` (`base` et `dev` donnent `runtime: node` et `image: dev`), `timeout` (secondes, devient `ttl`), `envVars` et `allow_internet_access`.
   - Création : appelle `POST /api/sandboxes` natif, puis rends `201` avec `templateID`, `sandboxID`, `clientID: "fire2"`, `envdVersion` (`EnvdVersion`) et `envdAccessToken`.
   - Tuer : appelle `DELETE /api/sandboxes/{uuid}` natif ; `202` natif devient `204`, `204` natif et `404` natif deviennent `404`.
   - Sans `X-API-KEY` : `401`, sans appeler l’API native.
   - Sans `allow_internet_access`, ne pose pas `network` : le défaut de fire2 est `off`, celui d’E2B est ouvert, la page de 21.14 le dira.
4. Écris `config.go` dans `internal/packages/e2bcompat/` : `ConfigFromEnv()` lit `FIRE2_E2B_LISTEN` (défaut `127.0.0.1:3100`), `FIRE2_E2B_API_URL` (obligatoire) et `FIRE2_E2B_SECRET` (au moins 32 octets, sinon elle rend une erreur : c’est ce que vérifie `TestConfigRefusesShortSecret`). Écris ensuite `cmd/fire2-e2b/main.go` : il appelle `ConfigFromEnv` et sort en erreur s’il échoue. Pas de `ReadTimeout` ni de `WriteTimeout` sur le serveur (les flux de 21.7 durent autant que la commande) : pose seulement `ReadHeaderTimeout`.
5. Lance l’adaptateur dans un second terminal : `FIRE2_E2B_API_URL=http://$API_HOST go run ./cmd/fire2-e2b`, avec `FIRE2_E2B_SECRET` exporté dans les deux terminaux (une valeur d’essai de 32 caractères ou plus, jamais celle d’une production). Puis lance la preuve.

### Où regarder

- [`internal/packages/orchestrator/http.go:113`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L113) : le champ `runtime` est obligatoire
- [`internal/packages/orchestrator/auth_http.go:129`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/auth_http.go#L129) : `bearerToken` : l’authentification native, que l’étape 3 complète avec `X-API-Key`
- [`internal/packages/worker/monitoring.go:69`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/worker/monitoring.go#L69) : `CheckSandboxSize` : les bornes de vcpu et de mémoire
- [`e2b js-sdk/src/sandbox/sandboxApi.ts:2208`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L2208) : le corps de création que le SDK envoie, champ par champ

Notions : Clé d’API, Plan de contrôle et plan de données.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run '^(TestCreateBodyMapping|TestNativeStatusMapping|TestKillAlreadyStopped|TestConfigRefusesShortSecret)$' ./internal/packages/e2bcompat/ 2>&1 | grep -E '^(--- |FAIL|ok|#)|\.go:[0-9]+'
A=${FIRE2_E2B_URL:-http://127.0.0.1:3100}; J='Content-Type: application/json'
R=$(f2 api POST /api/keys '{"name":"e2b-quest"}' | grep -v '^http=')
K=$(jq -r '.key // empty' <<<"$R"); KID=$(jq -r '.id // empty' <<<"$R")
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
echo "== refus"
echo "sans_cle=$(code -X POST -H "$J" "$A/v2/sandboxes" -d '{"templateID":"base"}')"
echo "mauvaise_cle=$(code -X POST -H "$J" -H 'X-API-KEY: pas-une-cle' "$A/v2/sandboxes" -d '{"templateID":"base"}')"
echo "volume_http=$(code -X POST -H "$J" -H "X-API-KEY: $K" "$A/v2/sandboxes" -d '{"templateID":"base","volumeMounts":[{"name":"v","path":"/data"}]}')"
echo "== création"
C=$(curl -s -X POST -H "$J" -H "X-API-KEY: $K" "$A/v2/sandboxes" -d '{"templateID":"base","timeout":600}')
ID=$(jq -r '.sandboxID // empty' <<<"$C")
echo "id_sans_tirets=$([[ $ID =~ ^[0-9a-f]{32}$ ]] && echo oui || echo non)"
echo "token_longueur=$(jq -r '.envdAccessToken // "" | length' <<<"$C")"
U=$(sed -E 's/^(.{8})(.{4})(.{4})(.{4})(.{12})$/\1-\2-\3-\4-\5/' <<<"$ID")
echo "statut_natif=$(f2 api GET "/api/sandboxes/$U" | grep -v '^http=' | jq -r '.status')"
echo "== tuer"
echo "kill_http=$(code -X DELETE -H "X-API-KEY: $K" "$A/sandboxes/$ID")"
echo "kill_deja_tuee_http=$(code -X DELETE -H "X-API-KEY: $K" "$A/sandboxes/$ID")"
echo "kill_inconnue_http=$(code -X DELETE -H "X-API-KEY: $K" "$A/sandboxes/00000000000000000000000000000000")"
f2 api DELETE "/api/keys/$KID" >/dev/null
```

Les quatre tests passent, le paquet se termine par `ok`. Sans clé ou avec une fausse clé : `401` ; avec un volume : `501`. La création rend un identifiant de 32 hexadécimaux et un jeton de 64 caractères, la sandbox est `running` côté natif sous son UUID, `kill` rend `204`, et tuer une sandbox tuée ou inconnue rend `404`.

Orchestrateur et worker d’essai tournent, `API_HOST` et `FIRE2_HOTE` sont posés, `f2.sh` est chargé. L’adaptateur tourne sur `127.0.0.1:3100` (ou `FIRE2_E2B_URL` le dit). `POST /api/keys` (étape 3) rend `id` et `key` : si l’étape 3 a choisi d’autres noms de champs, change les deux `jq`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les quatre tests de l’adaptateur passent
- [ ] Le paquet compile et se termine par ok
- [ ] Aucun échec ni erreur de compilation
- [ ] Une requête sans clé ou avec une fausse clé est refusée, un volume est refusé en 501
- [ ] La création rend un identifiant sans tirets et un jeton de 64 caractères
- [ ] La sandbox existe côté natif sous son UUID et tourne
- [ ] Tuer rend 204 ; une sandbox déjà tuée ou inconnue rend 404

<details><summary>Trois indices</summary>

1. Où regarder : `http.go:113` (le champ `runtime` obligatoire), `sandboxApi.ts:2208` (le corps que le SDK envoie) et le schéma `Sandbox` de `spec/openapi.yml` d’E2B.
2. La notion : l’adaptateur est un client de l’API native. Il recopie la clé de l’appelant et laisse l’API native la juger, il ne la garde nulle part.
3. Une question qui débloque : que doit répondre l’adaptateur quand l’API native rend `401`, et que lit le SDK dans ce code ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’adaptateur transmet-il la clé à l’API native au lieu de la vérifier lui-même ?

- Les clés vivent dans la base de l’API (étape 3) : une seule vérité, et une révocation agit tout de suite.
- L’adaptateur n’a pas de base : c’est un client de l’API publique, qu’on peut arrêter sans toucher à fire2.
- Il ne doit jamais écrire la clé dans ses journaux ni la renvoyer.
- Un `401` natif devient un `401` que le SDK sait lire (`AuthenticationError`) ; un autre code ne serait pas reconnu.

</details>

## 21.6 Lister, relire et prolonger une sandbox

*2 h ; après 21.5*

Le SDK liste ses sandboxes par pages, relit l’une d’elles, repousse sa fin et se reconnecte ; les appels que l’adaptateur ne couvre pas rendent `501` avec le nom de la fonction.

`GET /api/sandboxes` rend tout d’un bloc, sans pagination ni filtre (`http.go:354`), alors que le SDK envoie `limit`, `nextToken` et `order` et lit la page suivante dans l’en-tête `x-next-token`. Le SDK relit aussi `endAt` avec `new Date(…)` : un champ absent donne une date invalide sans erreur claire. Un appel non couvert qui répondrait `404` passerait pour une sandbox absente (`pause()` lève alors `SandboxNotFoundError`) : il doit répondre `501` en le disant.

### Le travail

1. Écris d’abord les sept tests dans `internal/packages/e2bcompat/`, avec une fausse API native, puis lance-les : ils ne compilent pas encore.
   - `TestListPagination` : cinq sandboxes ; `limit=2` rend deux éléments et `x-next-token` ; le jeton rend les deux suivants, puis le dernier sans en-tête ; ordre stable ; jeton altéré : `400`.
   - `TestListRefusesMetadataFilter` : `501`. `TestListStateFilter` : `state=paused` rend `[]`.
   - `TestSandboxDetailFields` : les douze champs obligatoires de `SandboxDetail` sont là, dates au format ISO 8601, par exemple `2026-12-24T10:00:00Z`.
   - `TestSetTimeoutMapsToNative` : `{"timeout":120}` devient `POST …/timeout {"ttl":120}` et rend `204`.
   - `TestConnectUnknownIs404` : se connecter à une sandbox inconnue rend `404`.
   - `TestUnsupportedRoutesAre501` : `pause`, `snapshots`, `fork`, `metrics`, `network` et `paused-retention`, avec un message qui nomme la fonction.
2. `GET /v2/sandboxes` : appelle `GET /api/sandboxes`, trie par date de création puis identifiant (sens de `order`), découpe selon `limit` (100 par défaut, 1000 au plus) et encode le curseur (date et identifiant) en base64 dans `x-next-token`. Rends les champs de `ListedSandbox` (`openapi.yml:1314`) : `diskSizeMB` à `0` (fire2 ne l’expose pas), `clientID` constant, `endAt` et `expiresAt` égaux à `expires_at` (étape 2), `pausedRetentionSeconds` à `0`.
3. `GET /sandboxes/{id}` rend `SandboxDetail` pour une sandbox `running`, `404` sinon. `POST /sandboxes/{id}/timeout` appelle `POST /api/sandboxes/{uuid}/timeout` avec `ttl` et rend `204`. `POST /v2/sandboxes/{id}/connect` rend `200` avec le corps de la création (même jeton) et, si le corps porte `timeout`, repousse la fin ; `404` si la sandbox n’est pas `running` (fire2 n’a pas de reprise ici).
4. Dans `coverage.go`, écris la table des routes non couvertes (méthode, chemin, fonction du SDK, raison) et un handler unique qui répond `501` avec `{"code":501,"message":"fire2 does not support pause; see docs/E2B.md"}`. La table est aussi la source de la page de 21.14 : ne la copie pas ailleurs.
5. Écris `test/e2bsdk/cycle.mjs` (le vrai SDK, `E2B_API_URL` et `E2B_SANDBOX_URL` vers l’adaptateur) : crée trois sandboxes, parcourt `Sandbox.list({limit: 2})` page par page, appelle `setTimeout(1800000)` puis `getInfo()` sur l’une, tue les trois, tue un identifiant inconnu, appelle `pause()`. Imprime ces lignes, dans cet ordre : `cree=N`, `pages=N`, `limite_respectee=oui|non`, `trouvees=N`, `etat=<état lu par getInfo>`, `fin_avancee_ms=<nouvelle fin moins ancienne fin>`, `kill_inconnu=true|false`, `pause=<code HTTP lu dans l'erreur>`. Calcule-les d’après ce que le SDK a reçu.

### Où regarder

- [`internal/packages/orchestrator/http.go:354`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L354) : `listSandboxes` : tout d’un bloc, sans pagination
- [`e2b spec/openapi.yml:1314`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/spec/openapi.yml#L1314) : le schéma `ListedSandbox` : douze champs obligatoires
- [`e2b js-sdk/src/paginator.ts:59`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/paginator.ts#L59) : le SDK lit le jeton de la page suivante dans `x-next-token`
- [`e2b js-sdk/src/sandbox/sandboxApi.ts:1644`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/sandboxApi.ts#L1644) : un `404` sur `kill` devient `false` : pourquoi `501` et pas `404` pour le reste

Notions : Plan de contrôle et plan de données.

### La preuve

```bash
echo "== tests"
go test -count=1 -v -run '^(TestListPagination|TestListRefusesMetadataFilter|TestListStateFilter|TestSandboxDetailFields|TestSetTimeoutMapsToNative|TestConnectUnknownIs404|TestUnsupportedRoutesAre501)$' ./internal/packages/e2bcompat/ 2>&1 | grep -E '^(--- |FAIL|ok|#)|\.go:[0-9]+'
A=${FIRE2_E2B_URL:-http://127.0.0.1:3100}
R=$(f2 api POST /api/keys '{"name":"e2b-quest"}' | grep -v '^http=')
K=$(jq -r '.key // empty' <<<"$R"); KID=$(jq -r '.id // empty' <<<"$R")
echo "== le SDK js, contre l'adaptateur"
E2B_API_URL=$A E2B_SANDBOX_URL=$A E2B_API_KEY=$K node test/e2bsdk/cycle.mjs
echo "== un filtre non couvert"
echo "metadata_http=$(curl -s -o /dev/null -w '%{http_code}' -H "X-API-KEY: $K" "$A/v2/sandboxes?metadata=a%3Db")"
f2 api DELETE "/api/keys/$KID" >/dev/null
```

Les sept tests passent et le paquet se termine par `ok`. Trois sandboxes sont créées et retrouvées en parcourant au moins deux pages de deux éléments au plus, la fin de l’une est repoussée d’au moins dix minutes, l’état relu est `running`, tuer un inconnu rend `false`, `pause()` rend `501` et un filtre `metadata` aussi.

Orchestrateur, worker d’essai et adaptateur tournent comme à la tâche précédente, avec `expires_at` dans les réponses natives (étape 2). `node test/e2bsdk/cycle.mjs` tue ses trois sandboxes lui-même ; si tu l’interromps, supprime-les avec `f2 api DELETE`.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les sept tests de l’adaptateur passent
- [ ] Le paquet compile et se termine par ok
- [ ] Aucun échec ni erreur de compilation
- [ ] Trois sandboxes créées, toutes retrouvées en parcourant les pages
- [ ] La liste est découpée en au moins deux pages, sans dépasser limit
- [ ] setTimeout repousse la fin d’au moins dix minutes
- [ ] L’état relu par getInfo est running
- [ ] Tuer un inconnu rend false et pause rend 501
- [ ] Un filtre non couvert est refusé en 501

<details><summary>Trois indices</summary>

1. Où regarder : `packages/js-sdk/src/paginator.ts` (comment le SDK lit `x-next-token`) et `http.go:354`.
2. La notion : un jeton de page est un curseur (où on s’est arrêté), pas un numéro de page : il reste juste quand des sandboxes apparaissent entre deux appels.
3. Une question qui débloque : que se passe-t-il à la page 2 si une sandbox de la page 1 est tuée entre les deux appels ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi répondre `501` à `pause()` plutôt que `404`, ou faire semblant d’avoir mis en pause ?

- Le SDK lit `404` sur `pause` comme « sandbox absente » (`SandboxNotFoundError`) : le message serait faux.
- Une pause simulée qui ne gèle rien ferait croire qu’un état est sauvegardé : fire2 a bien une pause native (étape 15), mais pas son équivalent E2B ici, et dire `501` est l’honnête.
- Le `501` nomme la fonction : la page de 21.14 en est la liste lisible, générée de la même table.

</details>

## 21.7 Relayer le plan de données jusqu’à envd

*1 h 45 ; après 21.3, 21.6*

Une requête qui porte `E2b-Sandbox-Id`, `E2b-Sandbox-Port: 49983` et un `X-Access-Token` valide traverse l’adaptateur, l’aperçu de l’étape 18, le worker et le tunnel jusqu’au port 49983 de la VM ; sans jeton, vers une route interne ou vers un autre port, elle est refusée avant.

Le SDK n’envoie aucune clé sur le plan de données (relevé de 21.2) : le jeton d’accès rendu à la création est la seule preuve que l’appelant a créé la sandbox. `envd` expose aussi des routes réservées à l’hôte (`/init`, `/freeze`…) et tourne en root : un relais qui laisse tout passer les ouvrirait au premier venu. Le SDK distingue « sandbox absente » et « port fermé » par deux sous-chaînes dans un `502` : sans elles, les erreurs de commande mentent.

### Le travail

1. Écris d’abord `relay_test.go` avec un faux amont : six tests, à écrire avant le relais.
   - `TestRelayRequiresAccessToken` : sans jeton, jeton faux, jeton d’une autre sandbox ou identifiant mal formé : `401` en JSON `{code,message}`, amont jamais appelé. `GET /health` passe sans jeton.
   - `TestRelayRefusesInternalRoutes` : `/init`, `/freeze`, `/unfreeze`, `/collapse`, `/memory/reclaim`, `/fsfreeze`, `/fsthaw` : `404`.
   - `TestRelayRefusesOtherPorts` : `E2b-Sandbox-Port: 3000` : `403`.
   - `TestRelayRewritesHostAndToken` : l’amont voit `Host: 49983-<32 hexadécimaux>.<domaine>` et un `X-Fire2-Preview` que `preview.Verify(secret, uuid, 49983, jeton, now)` accepte.
   - `TestRelayStatusMapping`, aperçu : un `404` ou `409` de l’aperçu (texte brut, sans `Content-Type: application/json`) devient un `502` de message `The sandbox was not found`.
   - Même test : un `502` dont le corps contient `nothing listens on port` devient `The sandbox is running but port is not open` ; le reste passe tel quel, dont `503` et `Retry-After`.
   - Même test, `envd` : un `404` JSON venu d’`envd` (`{"code":404,"message":"path '/tmp/x' does not exist"}`, `Content-Type: application/json`, comme `jsonError`, `error.go:9`) passe tel quel, sinon le SDK ne lèverait jamais `FileNotFoundError`.
   - `TestRelayStreams` : un flux d’enveloppes toutes les 50 ms, la première lue avant la fin.
2. Écris `relay.go` : un `httputil.ReverseProxy` vers `FIRE2_E2B_API_URL`, qui contrôle le jeton, le port et la route avant de relayer.
   - Identifiant et jeton : retrouve l’UUID (`FromE2B`) et compare le jeton avec `hmac.Equal` (`AccessToken` de 21.4).
   - Refus : tout port autre que 49983, et les routes internes.
   - Réécriture : `Host` devient `preview.HostLabel(49983, uuid)` plus le domaine ; `X-Fire2-Preview` vaut `preview.Mint([]byte(secret), uuid, 49983, time.Now().Add(10*time.Minute))`, posé à chaque requête. Le jeton d’aperçu est lié au port 49983 ; un HMAC coûte peu, donc pas de cache à invalider.
   - `ModifyResponse` : ne traduis un `404` ou un `409` que s’il n’est pas en `application/json`, comparé par préfixe (`envd` écrit `application/json; charset=utf-8`, `error.go:10`).
   - Raison : `envd` rend toutes ses erreurs en JSON, alors que l’aperçu de 18.6 rend les siennes en texte brut (`http.Error`).
   - Flux : `FlushInterval: -1`, aucun délai de réponse.
   - Entrée interne : expose aussi une fonction qui relaie une requête vers une sandbox donnée, sans filtre de route ni jeton client. 21.9 s’en sert pour `/init` ; le handler HTTP du relais ne s’en sert jamais.
3. Lis `FIRE2_E2B_PREVIEW_DOMAIN` et `FIRE2_E2B_PREVIEW_SECRET` dans `main.go` : mêmes valeurs que `PREVIEW_DOMAIN` et `PREVIEW_SECRET` de l’API (`18.5`). Refuse de démarrer si le secret a moins de 32 octets. Écris dans un commentaire la conséquence : l’adaptateur sait signer l’aperçu de n’importe quelle sandbox, donc il tourne sur la même machine de confiance que l’API, jamais exposé tel quel.
4. Dans `server.go`, envoie au relais toute requête qui porte `E2b-Sandbox-Id` ; les autres vont aux routes de contrôle. Redémarre l’adaptateur avec les deux variables, puis lance la preuve : elle n’a pas besoin d’`envd` (il n’est pas encore dans l’image), et le message `port is not open` montre justement que le chemin entier a été parcouru.

### Où regarder

- [`internal/packages/orchestrator/http.go:52`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/internal/packages/orchestrator/http.go#L52) : les routes natives : l’adaptateur n’en ajoute aucune
- [`e2b envd internal/api/auth.go:27`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/auth.go#L27) : les routes ouvertes sans jeton chez `envd`
- [`e2b js-sdk/src/errors.ts:122`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/errors.ts#L122) : les classes d’erreur que le SDK tire des messages `502`

Notions : Reverse proxy, En-tête Host, HMAC, Plan de contrôle et plan de données.

### La preuve

```bash
A=${FIRE2_E2B_URL:-http://127.0.0.1:3100}
R=$(f2 api POST /api/keys '{"name":"e2b-quest"}' | grep -v '^http=')
K=$(jq -r '.key // empty' <<<"$R"); KID=$(jq -r '.id // empty' <<<"$R")
J='Content-Type: application/json'
hm() { printf %s "$1" | openssl dgst -sha256 -hmac "$FIRE2_E2B_SECRET" -r | cut -d' ' -f1; }
echo "== tests du relais"
go test -count=1 -v -run '^(TestRelayRequiresAccessToken|TestRelayRefusesInternalRoutes|TestRelayRefusesOtherPorts|TestRelayRewritesHostAndToken|TestRelayStatusMapping|TestRelayStreams)$' ./internal/packages/e2bcompat/ 2>&1 | grep -E '^(--- |FAIL|ok|#)|\.go:[0-9]+'
C=$(curl -s -X POST -H "$J" -H "X-API-KEY: $K" "$A/v2/sandboxes" -d '{"templateID":"base"}')
ID=$(jq -r '.sandboxID // empty' <<<"$C"); TOK=$(jq -r '.envdAccessToken // empty' <<<"$C")
code() { curl -s -o /dev/null -w '%{http_code}' -H "E2b-Sandbox-Id: $ID" -H 'E2b-Sandbox-Port: 49983' "$@"; }
AUTRE=$(hm 00000000000000000000000000000001)
echo "== refus avant le tunnel"
echo "sans_jeton_http=$(code "$A/files?path=/tmp/x")"
echo "jeton_autre_sandbox_http=$(code -H "X-Access-Token: $AUTRE" "$A/files?path=/tmp/x")"
echo "route_interne_http=$(code -H "X-Access-Token: $TOK" -X POST "$A/init")"
echo "autre_port_http=$(curl -s -o /dev/null -w '%{http_code}' -H "E2b-Sandbox-Id: $ID" -H 'E2b-Sandbox-Port: 3000' -H "X-Access-Token: $TOK" "$A/files?path=/tmp/x")"
echo "== le chemin jusqu'à la VM"
echo "envd_absent=$(curl -s -H "E2b-Sandbox-Id: $ID" -H 'E2b-Sandbox-Port: 49983' -H "X-Access-Token: $TOK" "$A/files?path=/tmp/x" | jq -r '.message // empty')"
echo "statut_envd_absent=$(code -H "X-Access-Token: $TOK" "$A/files?path=/tmp/x")"
echo "inconnue=$(curl -s -H 'E2b-Sandbox-Id: 00000000000000000000000000000001' -H 'E2b-Sandbox-Port: 49983' -H "X-Access-Token: $AUTRE" "$A/files?path=/tmp/x" | jq -r '.message // empty')"
curl -s -o /dev/null -X DELETE -H "X-API-KEY: $K" "$A/sandboxes/$ID"
f2 api DELETE "/api/keys/$KID" >/dev/null
```

Les six tests passent, sans jeton ou avec le jeton d’une autre sandbox c’est `401`, une route interne `404`, un autre port `403`, et vers une sandbox qui tourne sans `envd` le message est « port is not open » avec le statut `502` (« was not found » pour un identifiant inconnu).

Comme à la tâche précédente, avec `FIRE2_E2B_SECRET` exporté dans ce terminal (la même valeur que celle de l’adaptateur), l’adaptateur redémarré avec `FIRE2_E2B_PREVIEW_DOMAIN` et `FIRE2_E2B_PREVIEW_SECRET` égaux à `PREVIEW_DOMAIN` et `PREVIEW_SECRET` de l’API, et `openssl` installé. La sandbox créée n’a pas encore `envd` (l’image reçoit son `envd` en 21.8) : c’est voulu.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les six tests du relais passent
- [ ] Sans jeton ou avec le jeton d’une autre sandbox : 401
- [ ] Une route interne est 404 et un autre port 403
- [ ] Le chemin jusqu’à la VM rend le statut 502 et les deux messages que le SDK lit

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/25-e2b-sdk-api.md` section 4 (les deux sous-chaînes du `502`) et `internal/packages/preview/proxy.go` (l’aperçu de l’étape 18).
2. La notion : un reverse proxy réécrit `Host` pour que le serveur d’après le reconnaisse ; ici `Host` est le nom d’aperçu, et le jeton d’aperçu est signé par l’adaptateur.
3. Une question qui débloque : quel est le premier contrôle qui doit échouer pour qu’aucune connexion ne parte vers le worker ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’adaptateur vérifie-t-il lui-même le jeton d’accès au lieu de s’en remettre à `envd` ?

- `envd` garde le jeton en mémoire : s’il redémarre, il le perd et laisse tout passer jusqu’au prochain `/init`.
- L’adaptateur recalcule le jeton par HMAC, il le retrouve après n’importe quel redémarrage.
- Le refus a lieu avant d’ouvrir un tunnel : une requête sans jeton ne coûte aucune place vsock (1023 au plus par VM).
- Les routes internes d’`envd` ne doivent jamais être joignables par un client : seul l’adaptateur appelle `/init`.

</details>

## 21.8 Mettre envd dans l’image

*1 h 45 ; après 21.3*

`rootfs/fetch-envd.sh` rend le binaire `envd` vérifié par sa somme, et l’image des sandboxes contient `envd` et un compte `user`.

Aujourd’hui l’image n’a pas `envd` : le relais de 21.7 répond « port is not open ». Un binaire téléchargé sans vérification de somme, dans une image que toutes les sandboxes partagent, ouvre une porte à tous. `/init` demandera le compte `user`, que l’étape 8 (tâche 8.12) crée à l’uid et au gid 1001 dans cette même recette.

### Le travail

1. Écris `rootfs/fetch-envd.sh <dossier>` : il lit `rootfs/envd.lock` (ou le fichier de `ENVD_LOCK`) et rend le chemin du binaire `envd` vérifié.
   - Dossier : il le crée s’il manque (`mkdir -p`) et télécharge seulement si `<dossier>/envd` manque (nom fixe, sans version).
   - Sortie : il vérifie `sha256sum` et imprime le chemin sur la sortie standard, les messages sur l’erreur.
   - Somme différente : il sort en erreur sans écraser le fichier présent ; le message dit de le supprimer à la main pour passer à une autre version.
2. Dans `rootfs/install-agent.sh` (`l.85` : le motif `write` puis `set_inode_field`), ajoute un quatrième argument optionnel (9.3 l’appelle avec la base, l’agent et la sortie) qui copie `envd` dans `/usr/local/bin/envd`, mode `0755`, root. Ajoute une cible `envd` au `Makefile`, dont dépend `image` (9.3), et passe son fichier à `install-agent.sh` dans `rootfs/build-image.sh`.
3. Vérifie que l’image a déjà le compte `user` : `getent passwd user` doit rendre l’uid 1001 et le home `/home/user`, et `/home/user` doit appartenir à ce compte (8.12 les crée dans `rootfs/install-agent.sh`). Ne recrée rien ; si le compte manque, c’est que 8.12 n’est pas déployée.
4. Reconstruis l’image (`make image NAME=dev`), lance `~/fire2-essai.sh` (1.8), qui la pose et l’importe, puis lance la preuve. Les sandboxes déjà créées gardent l’ancienne image.

### Où regarder

- [`rootfs/install-agent.sh:85`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/rootfs/install-agent.sh#L85) : où l’image reçoit l’agent : copie ce motif pour `envd`
- [`Makefile:126`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/Makefile#L126) : la cible `rootfs` d’aujourd’hui ; 9.3 a ajouté `image` à côté, et c’est elle qui dépend de `envd`

Notions : envd, Épingler une version.

### La preuve

```bash
. rootfs/envd.lock
echo "== script"
D=$(mktemp -d)
E=$(bash rootfs/fetch-envd.sh "$D")
echo "fetch_somme_ok=$([ -n "$sha256" ] && [ -f "$E" ] && [ "$(sha256sum "$E" | cut -d' ' -f1)" = "$sha256" ] && echo oui || echo non)"
[ -f "$E" ] && printf x >> "$E"
T=$(sha256sum "$E" 2>/dev/null | cut -d' ' -f1)
if [ -f rootfs/fetch-envd.sh ] && ! bash rootfs/fetch-envd.sh "$D" >/dev/null 2>&1; then echo "somme_fausse_refusee=oui"; else echo "somme_fausse_refusee=non"; fi
echo "fichier_intact=$([ -f "$E" ] && [ "$(sha256sum "$E" | cut -d' ' -f1)" = "$T" ] && echo oui || echo non)"
echo "== image"
S=$(f2 new '{"runtime":"node","ttl":300}')
echo "image_somme=$(f2 run $S 'sha256sum /usr/local/bin/envd' | head -1 | cut -d' ' -f1 | grep -qx "$sha256" && echo oui || echo non)"
echo "image_version=$(f2 run $S '/usr/local/bin/envd -version' | head -1)"
echo "image_mode=$(f2 run $S 'stat -c %a:%U /usr/local/bin/envd' | head -1)"
echo "image_compte=$(f2 run $S 'getent passwd user | cut -d: -f1,6' | head -1)"
f2 clean
```

Le script rend un binaire à la somme du lock, refuse, sans y toucher, un fichier présent dont la somme diffère du lock (la preuve l’altère elle-même), et l’image a `envd` à la même somme, en mode 755 root, avec sa version et un compte `user` dont le home est `/home/user`.

Un orchestrateur et un worker d’essai tournent avec l’image reconstruite par `make image NAME=dev` et importée, `API_HOST` et `FIRE2_HOTE` sont posés et `source ../fire2-roadmap/outils/f2.sh` est fait. `rootfs/envd.lock` existe (21.3) et la machine a accès à Internet pour le premier téléchargement.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Le script rend un binaire à la somme épinglée
- [ ] Une somme fausse est refusée sans écraser le fichier
- [ ] L’image contient le binaire épinglé, en 755 root
- [ ] L’image lance envd et connaît le compte user

<details><summary>Trois indices</summary>

1. Où regarder : `rootfs/install-agent.sh` vers la ligne 85 et la cible `rootfs` du `Makefile`.
2. La notion : épingler une somme de contrôle rend la version du binaire vérifiable à chaque construction.
3. Une question qui débloque : que doit faire le script quand le fichier existe déjà et que sa somme est bonne ? fausse ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi vérifier la somme dans `fetch-envd.sh` et refuser d’écraser, plutôt que télécharger à chaque construction ?

- Le binaire tourne en root dans toutes les sandboxes : un binaire remplacé en amont compromettrait toute la flotte.
- La somme est dans le dépôt, donc changer de version est un commit relu, pas un hasard du réseau.
- Refuser d’écraser évite de détruire un binaire déjà valide quand un téléchargement échoue à moitié.

</details>

## 21.9 Lancer envd à la création, poser le jeton

*2 h ; après 21.6, 21.7, 21.8*

Le vrai SDK crée une sandbox, y lance une commande `echo` et la tue : l’adaptateur lance `envd` dans la sandbox et lui envoie `/init`.

Sans `/init`, `envd` laisse passer toute requête et ne connaît ni l’utilisateur par défaut (`root`, alors que le SDK suppose `/home/user`) ni l’horloge. Et sans lancement d’`envd` à la création, `Sandbox.create()` rendrait `201` pour une sandbox dont personne ne peut lancer de commande.

### Le travail

1. Écris d’abord les cinq tests dans `internal/packages/e2bcompat/`.
   - `TestInitBodyIsFresh` : deux essais donnent deux `timestamp` différents. Ne rejoue jamais un corps figé : `envd` ignore un `/init` plus ancien que le dernier.
   - `TestInitRetriesWhileEnvdStarts` : on réessaie (50 ms entre essais, 10 s au plus) sur une connexion refusée et sur un `502` « The sandbox is running but port is not open ». C’est la réponse du relais de 21.7 juste après `POST …/processes`.
   - `TestInitRetriesWhileEnvdStarts`, fins d’essais : `204` veut dire fini ; `401`, `502` « The sandbox was not found » ou tout autre statut font échouer sans réessai.
   - `TestCreateKillsSandboxWhenInitFails` : l’adaptateur appelle `DELETE` natif et rend `502`, jamais un `201`.
   - `TestEnvdVersionHeaderMatches` : si `X-Envd-Version` du `204` diffère de `EnvdVersion`, la création échoue avec les deux versions dans le message.
   - `TestEnvdStartIsIdempotent` : un `409` (l’id `envd` est déjà vivant, refusé par 8.2) n’est pas une erreur.
2. Dans `POST /v2/sandboxes`, après le `201` natif, lance `envd` par `POST /api/sandboxes/{uuid}/processes` avec la clé de l’appelant.
   - Corps : `id` `envd`, `user` `root`, `command` : `/usr/local/bin/envd` (posé par 21.8) suivi des arguments de 21.3 sans `-verbose`, soit `-isnotfc -no-cgroups -port 49983`.
   - `timeout_s` et `log_max` négatifs : sans échéance ni plafond de journal. Sinon l’agent tue `envd` au bout de 3600 s (8.3) ou à 16 Mio de journal (`FIRE2_AGENT_LOG_MAX`, 8.4).
   - `409` : `envd` tourne déjà, continue.
   - Agent redémarré : sa table est vide alors qu’`envd` vit encore (8.5). Le `POST` rend `201`, le second `envd` sort faute de pouvoir prendre le port 49983, et le premier reste en service (non vérifié ici).
3. Envoie ensuite `POST /init` par le relais de 21.7, en interne (la route reste refusée aux clients), jusqu’à un `204`.
   - Corps : `timestamp` recalculé à chaque essai, `accessToken` égal au jeton de la sandbox, `defaultUser`, `defaultWorkdir`, `envVars` du corps de création, `exposeLocalhostPorts` à `false`.
   - Réessaie à chaque erreur de connexion et à chaque `502` « port is not open » : juste après `POST …/processes`, `envd` n’écoute pas encore et le relais rend ce `502`, pas une connexion refusée.
   - Tout autre statut met fin aux essais.
   - Réglages à ajouter : `FIRE2_E2B_DEFAULT_USER` (défaut `user`) et `FIRE2_E2B_DEFAULT_WORKDIR` (défaut `/home/user`). 21.12, en option, les change.
4. Compare `X-Envd-Version` à `EnvdVersion`. Si l’un des deux appels échoue, fais un `DELETE` natif puis rends `502`.
   - Fais la même chose dans `connect`, où le lancement d’`envd` rend `409` puisque le processus existe déjà.
   - `connect` : si `/init` rend « port is not open » sur une sandbox `running`, `envd` est mort (crash du processus, ou VM redémarrée). Relance-le par le même `POST …/processes`, puis refais `/init`.
5. Écris `test/e2bsdk/bonjour.mjs` (le vrai SDK) : `Sandbox.create()`, `commands.run('echo hello')`, puis `kill()` dans un `finally`. Il imprime `stdout=` (la sortie rendue) et `code_ok=` (le code de sortie).
6. Redémarre l’adaptateur, puis lance la preuve (l’image de 21.8 doit être déployée). Les commandes plus riches (code d’échec, utilisateur, commande de 70 s) sont dans 21.10.

### Où regarder

- [`e2b envd internal/api/init.go:198`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/api/init.go#L198) : `PostInit` : l’en-tête `X-Envd-Version` et les champs lus

Notions : envd, Connect RPC, Épingler une version.

### La preuve

```bash
A=${FIRE2_E2B_URL:-http://127.0.0.1:3100}
R=$(f2 api POST /api/keys '{"name":"e2b-quest"}' | grep -v '^http=')
K=$(jq -r '.key // empty' <<<"$R"); KID=$(jq -r '.id // empty' <<<"$R")
echo "== tests de l'adaptateur"
go test -count=1 -v -run '^(TestInitBodyIsFresh|TestInitRetriesWhileEnvdStarts|TestCreateKillsSandboxWhenInitFails|TestEnvdVersionHeaderMatches|TestEnvdStartIsIdempotent)$' ./internal/packages/e2bcompat/ 2>&1 | grep -E '^(--- |FAIL|ok|#)|\.go:[0-9]+'
echo "== le SDK js lance une commande"
E2B_API_URL=$A E2B_SANDBOX_URL=$A E2B_API_KEY=$K node test/e2bsdk/bonjour.mjs
f2 api DELETE "/api/keys/$KID" >/dev/null
```

Les cinq tests passent et le SDK rend la sortie `hello` et le code 0 d’une commande lancée dans la sandbox.

L’image de la machine d’essai est celle de 21.8, le worker et l’orchestrateur tournent avec les étapes 8, 10 et 18, l’adaptateur tourne avec les variables de 21.7. `node test/e2bsdk/bonjour.mjs` tue sa sandbox lui-même.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Les tests de `/init` et du nettoyage passent
- [ ] Une commande réussie rend sa sortie et le code 0

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/25-e2b-sdk-api.md` section 6.3 (le contenu de `/init`).
2. La notion : `/init` est le seul appel que l’adaptateur fait lui-même à `envd` ; le jeton de la sandbox y sert de secret partagé.
3. Une question qui débloque : que voit le SDK quand la connexion tombe en plein flux, et quel `502` doit alors rendre le relais ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi l’adaptateur recalcule-t-il le `timestamp` à chaque essai de `/init`, et pourquoi tue-t-il la sandbox si `/init` échoue ?

- `envd` règle l’horloge d’après le `timestamp` et ignore un `/init` plus ancien que le dernier appliqué, sans erreur : un corps figé rejoué ne règle plus rien.
- Sans `/init` réussi, `envd` n’a pas de jeton et laisse tout passer : rendre un `201` dans cet état ouvrirait la sandbox.
- Une sandbox créée mais jamais rendue au client est invisible pour lui : sans `DELETE` elle tournerait jusqu’à son TTL.
- La version lue dans `X-Envd-Version` est la version réelle ; annoncer une autre version ferait activer au SDK des fonctions absentes.

</details>

## 21.10 Tester les commandes du SDK, dont celle de 70 s

*1 h 15 ; après 21.9*

Le vrai SDK lance des commandes dans une sandbox fire2 : sortie, code de sortie, utilisateur `user`, commande de plus de 60 s et délai court ; le temps de la première commande est mesuré.

`commands.run` envoie `Connect-Timeout-Ms: 60000` : une commande longue est un piège qu’un `echo` ne montre pas. Et sans `defaultUser` correct dans `/init`, les commandes tournent en `root` alors que le SDK suppose `/home/user`.

**Avant de commencer, parie.** Que fait une commande de 70 s lancée avec le délai par défaut du SDK : elle réussit, elle est coupée à 60 s côté client, ou `envd` la tue ? Vérifie-le avec `timeoutMs: 0` puis sans.

### Le travail

1. Écris `test/e2bsdk/commande.mjs` (le vrai SDK) : `commands.run('echo hello')` ; `echo err >&2; exit 3` (`CommandExitError`) ; `whoami` et `pwd` ; `sleep 70 && echo fin` avec `timeoutMs: 0` ; `sleep 30` avec `timeoutMs: 5000`, qui doit lever une erreur en moins de 20 s. Il mesure aussi le temps entre l’appel à `Sandbox.create()` et la fin de la première commande.
2. Il imprime, calculées d’après ce que le SDK a rendu : `stdout=`, `code_ok=`, `code_echec=` et `stderr_echec=` (lus dans le `CommandExitError`), `utilisateur=` et `dossier=` (sorties de `whoami` et `pwd`), `longue_70s=fin` si la commande de 70 s rend `fin`, `timeout_court=erreur` si celle de 5 s lève une erreur en moins de 20 s, et `premiere_commande_ms=`. Il tue sa sandbox dans un `finally`.
3. Réponds d’abord à la prédiction, puis lance la preuve. Elle dure un peu plus d’une minute et demie à cause de la commande de 70 s.

### Où regarder

- [`e2b js-sdk/src/sandbox/commands/index.ts:155`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/sandbox/commands/index.ts#L155) : `Connect-Timeout-Ms` : 60 s par défaut pour `commands.run`

Notions : Signe de vie, Connect RPC.

### La preuve

```bash
A=${FIRE2_E2B_URL:-http://127.0.0.1:3100}
R=$(f2 api POST /api/keys '{"name":"e2b-quest"}' | grep -v '^http=')
K=$(jq -r '.key // empty' <<<"$R"); KID=$(jq -r '.id // empty' <<<"$R")
echo "== le SDK js lance des commandes"
E2B_API_URL=$A E2B_SANDBOX_URL=$A E2B_API_KEY=$K node test/e2bsdk/commande.mjs
f2 api DELETE "/api/keys/$KID" >/dev/null
```

Une commande rend sa sortie et le code 0, une commande qui échoue lève une erreur avec le code 3 et son message d’erreur, les commandes s’exécutent en `user` dans `/home/user`, la commande de 70 s se termine, celle qui dépasse son délai de 5 s lève une erreur, et le temps de la première commande est mesuré.

21.9 est faite : l’image de 21.8 est déployée et l’adaptateur tourne. `node test/e2bsdk/commande.mjs` tue sa sandbox lui-même.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Une commande réussie rend sa sortie et le code 0
- [ ] Une commande qui échoue lève une erreur avec son code et sa sortie d’erreur
- [ ] Les commandes tournent en user dans /home/user
- [ ] La commande de 70 s finit, celle qui dépasse son délai échoue

<details><summary>Trois indices</summary>

1. Où regarder : `recherche/25-e2b-sdk-api.md` section 6.4 (délais et signes de vie).
2. La notion : un signe de vie (`keepalive`) évite qu’un proxy coupe un flux qui ne dit rien pendant 60 s ; le SDK le demande avec `Keepalive-Ping-Interval: 50`.
3. Une question qui débloque : que voit le SDK quand la connexion tombe en plein flux, et quel `502` doit alors rendre le relais ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi tester une commande de 70 s avec le vrai SDK, et pas seulement avec `curl` ?

- Le SDK fixe lui-même le délai de la requête (`Connect-Timeout-Ms`, 60 s par défaut) : `curl` n’envoie pas cet en-tête.
- Un flux qui ne dit rien pendant 60 s est coupé par les proxys : le signe de vie toutes les 50 s demandé par le SDK l’évite.
- `timeoutMs: 0` doit lever la limite côté SDK, et un délai court doit faire échouer le client en moins de 20 s.

</details>

## 21.11 Écrire la suite du SDK en douze cas

*1 h 30 ; en option ; après 21.9, 21.10*

`test/e2bsdk/suite.mjs` joue douze cas du SDK js 2.68.0 contre l’adaptateur et une vraie sandbox fire2, à la main, et chaque cas imprime `ok` ; utile dès qu’une montée de version du SDK ou d’`envd` doit être vérifiée d’un seul lancement.

Le SDK change vite (trois générations de routes de création, deux variables d’adresse déjà dépréciées, recherche 25 section 9) : une compatibilité sans suite se casse au prochain `npm update` sans que personne le voie.

### Le travail

1. Écris `test/e2bsdk/suite.mjs` : douze cas, chacun imprime `ok <nom>` ou `pas ok <nom> : <raison>`.
   - Chaque cas crée ce dont il a besoin, ne garde qu’une sandbox vivante à la fois et la supprime dans un `finally`. 21.12 rejoue la suite avec un seul identifiant de sandbox, donc un seul jeton.
   - Création et commandes : `create_et_kill`, `run_stdout`, `run_code_sortie`, `run_utilisateur_dossier` (l’utilisateur attendu vient de `FIRE2_E2B_EXPECT_USER`).
   - Processus : `arriere_plan_et_kill` (`background: true`, puis `kill()` rend `true`) et `stdin_sur_un_processus` (`sendStdin` sur `cat`).
   - Fichiers : `fichier_ecrit_et_relu`, `fichier_absent` (`FileNotFoundError`) et `liste_dossier`.
   - Gestion : `lister_et_prolonger`, `kill_inconnu` (rend `false`) et `mauvaise_cle` (`AuthenticationError`).
2. Joue les douze cas jusqu’au bout, sans t’arrêter au premier `pas ok`, puis sors en erreur à la fin s’il y a eu au moins une ligne `pas ok`. Sans `FIRE2_E2B_EXPECT_USER`, le cas `run_utilisateur_dossier` attend `user`.
3. Lance la preuve contre la machine d’essai de 21.9 : douze `ok` et aucune sandbox restante. La tâche 21.12 rejouera les mêmes cas sans VM.

### Où regarder

- [`e2b js-sdk/CHANGELOG.md:170`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/CHANGELOG.md#L170) : la dépréciation de `E2B_API_URL` et `E2B_SANDBOX_URL` : à surveiller à chaque montée

Notions : SDK E2B, Épingler une version.

### La preuve

```bash
A=${FIRE2_E2B_URL:-http://127.0.0.1:3100}
f2 inv avant >/dev/null
R=$(f2 api POST /api/keys '{"name":"e2b-quest"}' | grep -v '^http=')
K=$(jq -r '.key // empty' <<<"$R"); KID=$(jq -r '.id // empty' <<<"$R")
echo "== douze cas du SDK, sur une vraie sandbox"
E2B_API_URL=$A E2B_SANDBOX_URL=$A E2B_API_KEY=$K FIRE2_E2B_EXPECT_USER=user node test/e2bsdk/suite.mjs
f2 api DELETE "/api/keys/$KID" >/dev/null
echo "== nettoyage"
for i in $(seq 15); do r=$(f2 inv apres | tail -n 1); [ "$r" = residu=0 ] && break; sleep 2; done
echo "$r"
```

Douze lignes `ok <nom>`, aucune ligne `pas ok`, et la dernière ligne est `residu=0`.

21.9 et 21.10 sont faites : l’image de 21.8 est déployée et l’adaptateur tourne. Node 22.19 ou plus. La machine d’essai est déclarée (`f2 essai`, une fois par machine) : `f2 inv` lit l’hôte.

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] Douze cas du SDK passent
- [ ] Aucun cas n’échoue
- [ ] Rien ne reste sur le worker

<details><summary>Trois indices</summary>

1. Où regarder : `packages/js-sdk/CHANGELOG.md` vers la ligne 170, pour ce qui change d’une version à l’autre.
2. La notion : une suite de conformité dit ce qui casse quand tu changes l’épingle du SDK.
3. Une question qui débloque : que doit imprimer le script si un cas lève une erreur imprévue ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi chaque cas supprime-t-il lui-même ses sandboxes, et pourquoi le script échoue-t-il s’il imprime moins de douze `ok` ?

- Une sandbox oubliée tourne jusqu’à son TTL et fausse les cas suivants (lister, prolonger).
- Un script qui meurt au cinquième cas imprime sept `ok` de moins sans qu’aucune ligne `pas ok` ne l’annonce : seul le compte le montre.
- Les douze noms sont un contrat : ajouter un cas, c’est changer le chiffre à deux endroits.

</details>

## 21.12 Rejouer la suite sans VM, avec envd local

*1 h 45 ; en option ; après 21.11*

Un test `TestSDKConformance` rejoue les douze cas de 21.11 contre l’adaptateur, le vrai relais d’aperçu et le vrai `envd` lancé en local, sans VM ; utile dès que d’autres personnes envoient des PR ou que la CI doit le lancer (21.13).

`jailer_e2e` ne couvre pas la compatibilité du SDK et les runners gratuits n’offrent peut-être pas KVM (sonde de l’étape 1) : le test doit tourner sans VM, sinon personne ne le lance.

### Le travail

1. Écris `test/e2bsdk/conformance_test.go` (tag `e2bsdk`, paquet `e2bsdk`) : il monte tout en local, lance `suite.mjs` de 21.11 et crée un sous-test par ligne (`t.Run`).
   - `envd` local : binaire `FIRE2_ENVD_BIN`, arguments `-isnotfc -no-cgroups -port 49983`, sous `sudo -n -E` sauf si le test est déjà root. `envd` pose les groupes de l’utilisateur sur chaque processus (`spawn_unix.go:50`), ce que Linux refuse sans root.
   - Fausse API native en `httptest` : création, liste, lecture, suppression, `timeout` et `processes` répondent comme l’étape 8, sans rien lancer, et rendent `401` pour toute clé autre que celle du test. La création rend toujours le même UUID.
   - Un seul UUID pour les douze cas : un seul `envd` les sert, avec un seul jeton d’accès (HMAC de l’identifiant). Sans MMDS (`-isnotfc`), il accepte un premier `/init`, puis refuse en `401` tout autre jeton (`validateInitAccessToken`, `init.go:49`) : un UUID neuf par cas ferait échouer le deuxième.
   - Relais : le vrai `preview.NewHandler(cfg, resolver, dialer, next)` de 18.6, avec un faux `Resolver` et un `Dialer` qui ouvre `127.0.0.1:49983`. Puis l’adaptateur, en mémoire.
   - Réglages de l’adaptateur : `FIRE2_E2B_DEFAULT_USER` égal à `user.Current()`, `FIRE2_E2B_DEFAULT_WORKDIR` égal à un `t.TempDir()`. Le `/home/user` de la VM n’existe pas sur un runner, et `envd` y ferait un `chdir` (`handler.go:218`).
   - Exécution : `node test/e2bsdk/suite.mjs` avec `FIRE2_E2B_EXPECT_USER` égal au même utilisateur. Le test échoue sur chaque `pas ok` et sur moins de douze cas.
   - Le test saute avec `t.Skip` quand `FIRE2_ENVD_BIN` est vide : la CI le fournit (21.13).
2. Écris `TestSDKPinned` dans `test/e2bsdk/epingle_test.go` (le fichier de `TestPythonPinned` en 21.14 ; crée-le s’il n’existe pas encore) : la dépendance `e2b` de `test/e2bsdk/package.json` n’a ni `^` ni `~`, et le lockfile dit `2.68.0`. L’épinglage de `requirements.txt` est testé en 21.14.
3. Lance la preuve : `fetch-envd.sh` télécharge `envd` la première fois, puis le test tourne sans réseau ni KVM.

### Où regarder

- [`test/divergence/main_test.go:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/main_test.go#L1) : comment un banc de test de l’étape 1 est monté et filtré par tag
- [`e2b envd main.go:80`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/main.go#L80) : les drapeaux pour lancer `envd` sur une machine ordinaire
- [`e2b envd internal/services/process/handler/spawn_unix.go:50`](https://github.com/e2b-dev/infra/blob/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd/internal/services/process/handler/spawn_unix.go#L50) : les identifiants et groupes posés sur chaque processus : il faut root

Notions : envd, Épingler une version, SDK E2B.

### La preuve

```bash
echo "== SDK et envd épinglés"
npm ci --silent --prefix test/e2bsdk 2>&1 | tail -3
E=$(bash rootfs/fetch-envd.sh "$HOME/.cache/fire2/envd")
echo "envd_epingle=$([ "$("$E" -version)" = "$(sed -n 's/^version=//p' rootfs/envd.lock)" ] && echo oui || echo non)"
echo "== douze cas du SDK, sans VM"
FIRE2_ENVD_BIN="$E" go test -tags e2bsdk -count=1 -v -run '^(TestSDKConformance|TestSDKPinned)$' ./test/e2bsdk/ 2>&1 | grep -E '^[[:space:]]*--- (PASS|FAIL|SKIP)|^(ok|FAIL|#)[[:space:]]|\.go:[0-9]+'
```

`envd` affiche sa version, les deux tests passent, les douze sous-tests de `TestSDKConformance` sont en `PASS` sans `FAIL` ni `SKIP`, et le paquet se termine par `ok`.

Node 22.19 ou plus, npm, Go, `sudo` sans mot de passe (`sudo -n true`) et l’accès à Internet (pour `fetch-envd.sh` la première fois). Ni orchestrateur, ni worker, ni KVM : tout tourne en local.

- [ ] L’envd local est celui qui est épinglé dans le lock
- [ ] Douze cas du SDK passent
- [ ] Aucun test échoué ni sauté
- [ ] Les tests parents passent, dont l’épinglage du SDK
- [ ] Le paquet se termine par ok

<details><summary>Trois indices</summary>

1. Où regarder : `test/divergence/main_test.go` (tags, bancs sans VM) et `.github/workflows/ci.yml` de l’étape 1.
2. La notion : épingler une version rend un changement volontaire ; un test de conformité dit ce qui casse quand tu la changes.
3. Une question qui débloque : que doit faire le test si `suite.mjs` imprime onze lignes au lieu de douze ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi tester contre un `envd` lancé en local plutôt que contre une vraie sandbox, et qu’est-ce que ce test ne prouve pas ?

- Les runners gratuits n’ont pas forcément KVM, et un test qui exige une VM ne tournerait pas à chaque PR.
- Le SDK, l’adaptateur, le relais d’aperçu et `envd` sont les vrais : ce qui peut casser en montant une version est couvert.
- Il ne prouve rien sur l’image, l’agent, le tunnel vsock ou le worker : c’est le travail de `jailer_e2e` et de la preuve de 21.9.
- Le temps de démarrage et la mémoire d’`envd` dans une VM ne se mesurent pas ici.

</details>

## 21.13 Lancer la suite en CI, avec contre-épreuve

*1 h 15 ; en option ; après 21.12*

Un job `e2b-sdk` de la CI lance `TestSDKConformance` à chaque PR, le README dit comment monter la version du SDK, et la suite devient rouge quand on casse la réponse de création.

Une suite que personne ne lance ne protège rien, et une suite qui ne devient jamais rouge ne prouve rien : la contre-épreuve montre qu’elle voit une vraie casse.

### Le travail

1. Écris `test/e2bsdk/README.md` : comment monter la version du SDK (changer l’épingle, relancer le test, lire le CHANGELOG) ; 21.14 le recopie dans `docs/E2B.md`.
2. Dans `.github/workflows/ci.yml` (étape 1), ajoute un job `e2b-sdk` qui lance `TestSDKConformance`.
   - Préparation : `actions/setup-go`, `actions/setup-node` avec `node-version: 22.19` au moins (le SDK l’exige), un cache de `~/.cache/fire2/envd` indexé sur `hashFiles('rootfs/envd.lock')`, puis `npm ci --prefix test/e2bsdk`.
   - Test : `E=$(bash rootfs/fetch-envd.sh "$HOME/.cache/fire2/envd")`, puis `FIRE2_ENVD_BIN="$E" go test -tags e2bsdk -count=1 -v ./test/e2bsdk/`. Le job échoue si la sortie de `go test` contient `--- SKIP`.
   - Les runners GitHub ont `sudo` sans mot de passe.
   - Ne rends pas le job obligatoire avant dix passages verts de suite.
3. Contre-épreuve : dans `server.go`, retire `envdAccessToken` de la réponse de création, relance le test (plusieurs cas doivent passer au rouge), puis remets-le. Refais avec `x-next-token` renommé. La preuve en fait la première moitié toute seule.
4. Commite tout, puis lance la preuve : elle modifie un fichier un instant et le restaure.

### Où regarder

- [`test/divergence/main_test.go:1`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/test/divergence/main_test.go#L1) : comment un banc de test de l’étape 1 est monté et filtré par tag

Notions : Épingler une version.

### La preuve

```bash
mkdir -p "$HOME/.cache/fire2/envd"
E=$(bash rootfs/fetch-envd.sh "$HOME/.cache/fire2/envd")
echo "== le job de CI"
echo "job_ci=$(grep -q '^  e2b-sdk:' .github/workflows/ci.yml && grep -q 'rootfs/envd.lock' .github/workflows/ci.yml && echo oui || echo non)"
echo "== contre-épreuve : réponse de création sans jeton"
F=$(grep -rlE '"envdAccessToken[",]' internal/packages/e2bcompat --include='*.go' | grep -v '_test.go' | head -n 1)
if [ -z "$F" ]; then
  echo "cas_rouges=0"
  echo "fichier_restaure=non"
else
  cp "$F" "$F.orig" && sed -i -E 's/"envdAccessToken([",])/"envdAccessTokenX\1/g' "$F"
  N=$(FIRE2_ENVD_BIN="$E" go test -tags e2bsdk -count=1 -v -run '^TestSDKConformance$' ./test/e2bsdk/ 2>&1 | grep -cE '^[[:space:]]+--- FAIL: TestSDKConformance/')
  mv "$F.orig" "$F"
  echo "cas_rouges=$N"
  echo "fichier_restaure=$(git diff --quiet -- "$F" && echo oui || echo non)"
fi
```

Le job `e2b-sdk` existe dans la CI, au moins deux cas passent au rouge quand la réponse de création perd son jeton, et le fichier est restauré.

21.12 est faite et tout est commité (la contre-épreuve restaure le fichier avec `git diff`). Node 22.19 ou plus, `sudo` sans mot de passe, Internet la première fois. Non vérifié ici : combien de cas deviennent rouges quand le jeton disparaît.

- [ ] Le job de CI existe et lit le lock d’`envd`
- [ ] La suite devient rouge quand le jeton disparaît
- [ ] Le fichier est remis en l’état

<details><summary>Trois indices</summary>

1. Où regarder : `.github/workflows/ci.yml` de l’étape 1, pour le style des jobs existants.
2. La notion : épingler une version rend un changement volontaire ; la contre-épreuve vérifie que le test le verrait.
3. Une question qui débloque : quel autre champ de la création, renommé, devrait aussi faire passer des cas au rouge ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi casser volontairement la réponse de création et regarder la suite devenir rouge ?

- Un test qui n’a jamais échoué n’a jamais prouvé qu’il peut échouer.
- Le nombre de cas rouges dit ce que la suite surveille vraiment : un seul cas rouge signale un test trop étroit.
- Le cache de la CI indexé sur `rootfs/envd.lock` change d’`envd` seulement par un commit voulu.

</details>

## 21.14 Démo : l’exemple du SDK tourne sur fire2

*2 h ; démo de l’étape ; après 21.9*

`docs/E2B.md` dit comment pointer le SDK vers fire2, quelles versions sont testées et ce qui n’est pas couvert (liste générée et testée) ; l’exemple de démarrage du SDK, en js et en Python, tourne sans changement sur fire2.

Une compatibilité partielle sans liste publique ment par omission : le SDK sait faire `pause()` et `getHost()`, fire2 pas ou pas pareil, et un `501` qui surgit en production est une surprise. Les deux variables d’adresse du SDK sont dépréciées et seront retirées à la prochaine version majeure (`connectionConfig.ts:77`) : le plan de repli doit être écrit avant d’en avoir besoin.

**La démo.** Avec `E2B_API_URL`, `E2B_SANDBOX_URL` et `E2B_API_KEY` posés, l’exemple de démarrage du SDK js (copié du README, sans changement) puis le même en Python affichent `Hello from E2B!` depuis une sandbox fire2, une mauvaise clé est refusée, et tout est supprimé (`residu=0`).

**Avant de commencer, parie.** L’exemple js du SDK ne contient pas de `kill()`. Combien de sandboxes restent après son exécution : 0, 1 ou plusieurs ? Qui les supprime, et quand ?

### Le travail

1. Dans `coverage.go` (21.6), complète la table des routes et ajoute la sous-commande `fire2-e2b coverage`, qui l’imprime en markdown.
   - Chaque route de `routes.txt` est `supported` ou `through envd`. Les routes d’`envd` relayées sont `through envd`.
   - `not supported`, avec leur raison : pause, snapshots, fork, métriques, réseau, volumes, templates, secrets et webhooks.
   - Champs de création refusés en 21.5, aussi `not supported` : `metadata`, `volumeMounts`, `network`, `iam`, `mcp`, `autoPause`, `autoResume`.
   - `cpuCount` et `memoryMB` sont listés avec leurs bornes.
   - `TestCoverageDocIsCurrent` : la section de `docs/E2B.md` entre `<!-- coverage:start -->` et `<!-- coverage:end -->` égale la sortie de la sous-commande.
   - `TestEverySDKRouteIsCovered` : chaque ligne de `test/e2bsdk/routes.txt` est dans la table, ni `not supported` ni absente.
   - `main.go` traite `coverage` avant d’appeler `ConfigFromEnv` : cette sous-commande ne lit aucune variable.
2. Écris `docs/E2B.md` en anglais, comme `docs/ARCHITECTURE.md`.
   - Branchement du SDK : les deux adresses et la clé.
   - Versions testées : SDK js et Python 2.68.0, `envd` 0.14.0 lue dans `rootfs/envd.lock`. Une ligne dit que le SDK Python n’est testé que sur l’exemple de démarrage.
   - Section générée du pas 1, entre les deux marques `coverage`.
   - Écarts à connaître : `allow_internet_access` absent veut dire fermé (ouvert chez E2B), `diskSizeMB` à 0, identifiants de 32 hexadécimaux, `metadata` refusé, pas de limites cgroup dans `envd` à cause de `-no-cgroups`.
   - `getHost()` rend une adresse d’aperçu qui exige un jeton que le SDK n’ajoute pas.
   - Sécurité : l’adaptateur détient le secret d’aperçu et écoute sur `127.0.0.1` par défaut.
   - Montée de version : change l’épingle dans `package.json` et `requirements.txt`, relance `releve.mjs` et compare à `routes.txt`, relance l’exemple de démarrage, lis le CHANGELOG du SDK. Si tu as fait 21.12, relance aussi son test.
   - Repli si les deux variables d’adresse disparaissent : adaptateur sur `api.<domaine>` et `*.<domaine>` en HTTPS avec un certificat joker (non essayé ici).
3. Ajoute au README de fire2 une ligne vers `docs/E2B.md`, marquée expérimentale.
   - Si `docs/NOT.md` existe (étape 17), remplace la ligne « pas de compatibilité avec l’API d’E2B en v1.0 » par « adaptateur expérimental, voir `docs/E2B.md` ».
   - Garde les garanties de `docs/NOT.md` : pas de promesse de suivre les versions du SDK.
4. Copie les exemples de démarrage des deux SDK sans y changer une lettre, puis épingle le SDK Python.
   - JS : `test/e2bsdk/demarrage.mjs` reçoit le bloc `ts` de `packages/js-sdk/README.md:40` (cinq lignes, ligne vide comprise, avec `import { Sandbox } from 'e2b'`). Lance la ligne `awk` de la commande de preuve et redirige sa sortie vers ce fichier : aucune différence d’espaces ne s’y glisse.
   - Python : `test/e2bsdk/demarrage.py` reçoit le bloc `py` de `packages/python-sdk/README.md:40` du dépôt d’E2B (`with Sandbox.create() as sandbox:`, le même est dans le paquet pip).
   - Écris `test/e2bsdk/requirements.txt` avec `e2b==2.68.0` (Python 3.11 ou plus).
   - Ajoute `TestPythonPinned` dans `test/e2bsdk/epingle_test.go` (tag et paquet `e2bsdk`) : le `requirements.txt` épingle `e2b` avec `==`.
   - Crée le venv : `python3 -m venv test/e2bsdk/.venv`, puis `test/e2bsdk/.venv/bin/pip install -r test/e2bsdk/requirements.txt`. Ajoute `.venv/` à `.gitignore`.
5. Lance la preuve. Elle supprime les sandboxes nées pendant qu’elle tournait. Si tu as fait 21.13, ouvre une PR : son job `e2b-sdk` doit rester vert.

### Où regarder

- [`e2b js-sdk/README.md:40`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/README.md#L40) : l’exemple de démarrage du SDK js
- [`e2b js-sdk/src/connectionConfig.ts:77`](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/src/connectionConfig.ts#L77) : la dépréciation de `apiUrl` et `E2B_API_URL` (et `sandboxUrl` plus bas)
- [`docs/ARCHITECTURE.md:39`](https://github.com/Nallanos/fire2/blob/3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7/docs/ARCHITECTURE.md#L39) : le style de la doc de fire2 : anglais, tableaux, un fait par ligne

Notions : SDK E2B, Épingler une version, Plan de contrôle et plan de données.

### La preuve

```bash
A=${FIRE2_E2B_URL:-http://127.0.0.1:3100}
R=$(f2 api POST /api/keys '{"name":"e2b-quest"}' | grep -v '^http=')
K=$(jq -r '.key // empty' <<<"$R"); KID=$(jq -r '.id // empty' <<<"$R")
ids() { f2 api GET /api/sandboxes | grep -v '^http=' | jq -r '.[].id' | sort; }
f2 inv avant >/dev/null
AVANT=$(ids)
echo "== la liste du non-couvert est à jour"
go test -count=1 -v -run '^(TestCoverageDocIsCurrent|TestEverySDKRouteIsCovered)$' ./internal/packages/e2bcompat/ 2>&1 | grep -E '^(--- |FAIL|ok|#)|\.go:[0-9]+'
go test -tags e2bsdk -count=1 -v -run '^TestPythonPinned$' ./test/e2bsdk/ 2>&1 | grep -E '^(--- |FAIL|ok|#)|\.go:[0-9]+'
echo "== exemple du README du SDK js, sans changement"
awk 'f&&/^[`][`][`]$/{exit} /^[`][`][`]ts$/{f=1;next} f' test/e2bsdk/node_modules/e2b/README.md | diff -q - test/e2bsdk/demarrage.mjs >/dev/null && echo "exemple_js_identique=oui" || echo "exemple_js_identique=non"
export E2B_API_URL=$A E2B_SANDBOX_URL=$A E2B_API_KEY=$K
node test/e2bsdk/demarrage.mjs
echo "== le même exemple en Python"
test/e2bsdk/.venv/bin/python test/e2bsdk/demarrage.py
echo "== mauvaise clé"
echo "mauvaise_cle_refusee=$(E2B_API_KEY=pas-une-cle node test/e2bsdk/demarrage.mjs 2>&1 | grep -q 'Unauthorized, please check your credentials' && echo oui || echo non)"
echo "== nettoyage"
for s in $(comm -13 <(echo "$AVANT") <(ids)); do f2 rm "$s"; done
f2 api DELETE "/api/keys/$KID" >/dev/null
for i in $(seq 15); do r=$(f2 inv apres | tail -n 1); [ "$r" = residu=0 ] && break; sleep 2; done
echo "$r"
```

Les trois tests de la liste passent, l’exemple js est identique à celui du README, js et Python affichent `Hello from E2B!` depuis une sandbox fire2, une mauvaise clé est refusée par un message du SDK, et la dernière ligne est `residu=0`.

- Tout ce qui sert à 21.9 : l’orchestrateur, le worker d’essai avec l’image qui contient `envd`, l’adaptateur. Plus la machine d’essai déclarée (`f2 essai`, une fois par machine : `f2 inv` lit l’hôte), `npm ci --prefix test/e2bsdk` (21.1) et le venv Python de la tâche.
- Vérifié pour 2.68.0 : le paquet npm `e2b` contient son `README.md`, et son bloc `ts` de la ligne 40 est celui du dépôt. Si une version suivante ne l’embarque plus, compare avec le fichier du dépôt d’E2B à la même version.
- Non vérifié ici : le SDK Python 2.68.0 face à l’adaptateur n’a jamais tourné. Sa lecture montre les mêmes routes `/v2/sandboxes` et une comparaison de la version d’`envd` avant d’activer des fonctions (`e2b/sandbox_async/commands/command.py:199`).

Cette preuve parle à ta pile d’essai : mets-la d’abord à la version de ton clone par `~/fire2-essai.sh` (tâche 1.8 : migrations, images, worker, puis API). Une variable que la tâche demande à l’API se met devant `bash ~/fire2-api-essai.sh`, lancé après.

- [ ] La liste du non-couvert est à jour, couvre les routes relevées, et le Python est épinglé
- [ ] L’exemple js est celui du README, sans changement
- [ ] Le js et le Python affichent la sortie de la commande lancée dans la sandbox
- [ ] Une mauvaise clé est refusée avec le message du SDK
- [ ] Rien ne reste sur le worker

<details><summary>Trois indices</summary>

1. Où regarder : `packages/js-sdk/README.md` vers la ligne 40 et `docs/ARCHITECTURE.md` pour le ton de la doc.
2. La notion : un contrat testé ne dérive pas ; la page est une sortie du programme, pas un texte à côté.
3. Une question qui débloque : quelle ligne de `routes.txt` ferait échouer `TestEverySDKRouteIsCovered` si le SDK 2.69 ajoutait un appel ?

</details>

<details><summary>Pour vérifier que c’est compris</summary>

Pourquoi générer la liste de ce qui n’est pas couvert depuis la table des routes, plutôt que l’écrire à la main dans la page ?

- Une page écrite à la main dérive : un `501` ajouté sans la mettre à jour, et la page ment.
- `TestEverySDKRouteIsCovered` échoue quand le SDK ajoute un appel qui n’est dans aucune liste : tu le vois à la montée de version, pas en production.
- La même table pilote le code (les `501`) et la page : un seul endroit à changer.
- La page garde à la main ce qu’une table ne dit pas : les écarts de comportement, la sécurité et le repli.

</details>

## Les mots de cette étape

- **Clé d’API** : Une longue chaîne secrète qu’un programme envoie dans un en-tête pour s’identifier. L’API n’en garde qu’une empreinte et peut la révoquer seule, sans toucher au mot de passe.
- **Connect RPC** : Des appels de procédure au-dessus de HTTP. Un appel qui rend un flux envoie des enveloppes : un octet de drapeau, quatre octets de longueur, puis du JSON ; l’enveloppe finale porte le drapeau 2. ([source](https://connectrpc.com/docs/protocol/))
- **En-tête Host** : Le nom du serveur que le client croit joindre, dans l’en-tête `Host` de la requête HTTP. Un serveur peut router d’après lui : ici il porte le port et l’id de la sandbox (`3000-<id>.<domaine>`), et certains serveurs de développement refusent un nom qu’ils ne connaissent pas.
- **envd** : Le démon qu’E2B met dans chaque VM : il lance les commandes et lit ou écrit les fichiers, en HTTP et en Connect. fire2 peut embarquer un binaire publié au lieu de réécrire ce travail. ([source](https://github.com/e2b-dev/infra/tree/17530141eaf09b873dd3fe0707398891fb44c063/packages/envd))
- **Épingler une version** : Écrire la version exacte (`2.68.0`, sans `^`) ou la somme de contrôle d’un binaire, pour qu’une mise à jour soit un commit voulu et non un hasard de l’installation.
- **HMAC** : Code d’authentification fait d’un hash et d’une clé secrète, la graine : sans elle, impossible de produire le code d’un id. Même graine et même id donnent toujours le même code, d’où un jeton qu’on recalcule au lieu de le stocker. Comparer deux codes se fait en temps constant, avec `hmac.Equal`. ([source](https://pkg.go.dev/crypto/hmac))
- **Mémoire résidente (RSS)** : La part de la mémoire d’un processus qui est vraiment en mémoire vive. Sous Linux, `VmRSS` dans `/proc/<pid>/status`.
- **MMDS** : Le service de métadonnées de Firecracker : la VM y lit des données que l’hôte y a posées. `envd` l’interroge au démarrage, sauf avec `-isnotfc`.
- **Plan de contrôle et plan de données** : Le plan de contrôle crée, liste et supprime les sandboxes : une API HTTP avec une clé. Le plan de données parle à ce qui tourne dans la VM (commandes, fichiers) avec un jeton propre à la sandbox.
- **Pseudo-terminal (PTY)** : Un faux terminal qui permet de lancer un programme interactif (un shell, un éditeur) avec ses couleurs et sa taille d’écran. `envd` en offre un, l’agent de fire2 pas encore.
- **Reverse proxy** : Un serveur HTTP qui reçoit une requête, la renvoie à un autre serveur et rend la réponse. En Go, `httputil.ReverseProxy` le fait, et un `Transport` choisit comment joindre l’autre serveur.
- **SDK E2B** : La bibliothèque (`e2b` sur npm et sur pip) que les programmes importent pour créer des sandboxes chez E2B. Elle lit trois variables : `E2B_API_KEY`, `E2B_API_URL` et `E2B_SANDBOX_URL`. ([source](https://github.com/e2b-dev/E2B/blob/3740c6686fa2710fba329972d697659077358537/packages/js-sdk/README.md))
- **Signe de vie** : Un message envoyé à intervalle régulier sur une connexion silencieuse pour qu’un proxy ne la coupe pas. Le SDK demande `Keepalive-Ping-Interval: 50` (secondes) et `envd` répond par un événement `keepalive`.
- **vsock** : Un vsock est un canal de socket entre l’hôte et une VM, sans réseau. Firecracker le montre côté hôte comme un socket Unix : l’hôte écrit `CONNECT <port>` et Firecracker relie la connexion à ce que la VM écoute sur ce port. fire2 s’en sert pour parler à l’agent. ([source](https://github.com/firecracker-microvm/firecracker/blob/4c4355622379786165d92128ee3c452cc8362fd1/docs/vsock.md))
