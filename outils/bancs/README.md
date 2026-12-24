# Bancs de mesure de la recherche

Petits programmes qui ont produit des mesures citées dans `recherche/`. Sources seules : pas de binaire, pas de dépendance installée. Les chiffres du document ont été pris sur une machine partagée et chargée : relance sur une machine calme avant de comparer.

| Dossier | Ce que c'est | Lancer | Cité par |
|---|---|---|---|
| `bench40/` | coût CPU d'une pile TCP/IP Go (gVisor `pkg/tcpip`), deux piles reliées en mémoire, sans noyau | `sh outils/bancs/bench40/run.sh` (Go 1.27 ou plus) | [40](../../recherche/40-microsandbox-cubesandbox.md) |
| `bench43/` | coût CPU des fautes de page de N clones d'un fichier mémoire de 256 Mio, quatre modes (`private`, `uffd4k`, `uffd64k`, `copy`) | `gcc -O2 -pthread -o bench outils/bancs/bench43/bench.c` puis `./bench <mode> <n> <pourcentage touché> seq|rand <écriture 0/1> <cold 0/1> <fichier>`, par exemple `./bench private 8 10 seq 0 0 /tmp/mem.bin` (il crée le fichier de 256 Mio s'il manque) ; pas de `/dev/kvm` nécessaire | [43](../../recherche/43-vmm-et-plateformes.md) |
| `sdk-test/` | un faux serveur E2B (`fake.mjs`, 127.0.0.1:38081) et des scripts qui appellent le SDK js (`npm install` puis `node run.mjs`) ou Python (`run.py`) pour observer les requêtes envoyées | `node fake.mjs &` puis `node run.mjs` | [25](../../recherche/25-e2b-sdk-api.md) |

Non rejouable : les essais sur `envd` du document [23](../../recherche/23-e2b-envd.md) (copie d'`envd`, test `creack/pty`) n'ont pas été gardés.
