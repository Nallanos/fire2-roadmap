# f2.sh : la trousse des preuves de fire2-quest. À charger dans ton terminal, depuis ton clone de fire2 :
#   export API_HOST=localhost:8081      ton orchestrateur d'essai, jamais la production
#   export FIRE2_HOTE=worker-essai      machine KVM où tourne ton worker d'essai (nom ssh), ou "local"
#   source ../fire2-roadmap/outils/f2.sh
#
#   f2 new [json]            crée une sandbox (ttl 600 s), imprime son id
#   f2 run ID 'commande'     lance la commande avec sh -c, imprime sa sortie puis exit=N
#   f2 api METHODE CHEMIN [json]   appel brut, imprime le corps puis http=CODE
#   f2 put CHEMIN FICHIER    envoie un fichier local tel quel, imprime http=CODE
#   f2 get CHEMIN FICHIER    écrit la réponse brute dans un fichier local, imprime http=CODE
#   f2 rm ID                 supprime une sandbox (l'API rend la main avant la fin du nettoyage)
#   f2 clean                 supprime toutes celles créées par ce terminal et attend la fin du nettoyage
#   f2 ms COMMANDE...        lance une commande, imprime ms=DURÉE
#   f2 inv avant | f2 inv apres    compte ce qui vit sur le worker, puis dit ce qui n'est pas rentré (residu=N)
#   f2h 'commande'           lance la commande en root sur la machine du worker
#   f2 e2e 'MOTIF' [VAR=valeur...]   lance les tests jailer_e2e de ce nom sur cette machine, dans FIRE2_SRC (ton clone
#                            là-bas, à jour ; par défaut le dossier courant), worker arrêté puis relancé
#   f2 essai                 déclare une fois la machine de FIRE2_HOTE « machine d'essai » : sans ça, f2h refuse
# Dépendances : bash, curl, jq, ssh.

F2_LISTE=$(mktemp "${TMPDIR:-/tmp}/f2-sandboxes.XXXXXX")

# Les adresses de production connues : PROD_API_HOST de ton terminal, de .env ou de make/sandbox.mk.
_f2_prod() {
  printf '%s\n' "${PROD_API_HOST:-}"
  sed -n 's/^\(export  *\)\{0,1\}PROD_API_HOST *[?:]*= *//p' .env make/sandbox.mk 2>/dev/null | tr -d "\"' "
}

_f2_garde() {
  if [ -z "${API_HOST:-}" ]; then
    echo "f2: API_HOST est vide. FIX: export API_HOST=localhost:8081" >&2; return 2
  fi
  if _f2_prod | grep -qxF -- "$API_HOST"; then
    echo "f2: API_HOST vise la production, refus. FIX: export API_HOST=<orchestrateur d'essai>" >&2; return 2
  fi
}

_f2_jeton() {
  [ -n "${FIRE2_TOKEN:-}" ] && { printf %s "$FIRE2_TOKEN"; return; }
  cat .sandbox/token-local 2>/dev/null || {
    echo "f2: pas de jeton. FIX: make sandbox-token API_HOST=$API_HOST, ou export FIRE2_TOKEN=..." >&2; return 2; }
}

# Le jeton passe par l'entrée standard de curl : il n'apparaît ni dans la sortie ni dans la liste des processus.
_f2_curl() {
  local jeton; jeton=$(_f2_jeton) || return 2
  printf 'header = "Authorization: Bearer %s"\n' "$jeton" |
    curl -sS --max-time "${F2_DELAI:-120}" -K - -H 'Content-Type: application/json' "$@"
}

# Vrai quand la sandbox n'a plus rien sur un worker.
_f2_partie() {
  local rep; rep=$(_f2_curl -w '\n%{http_code}' "http://$API_HOST/api/sandboxes/$1") || return 1
  [ "${rep##*$'\n'}" = 404 ] || jq -e '.status | IN("stopped", "failed", "cleaned_up")' >/dev/null 2>&1 <<<"${rep%$'\n'*}"
}

f2() {
  case "${1:-}" in
    essai) _f2_essai; return ;;
    e2e) shift; _f2_e2e "$@"; return ;;
  esac
  _f2_garde || return
  local verbe=${1:-aide}; [ $# -gt 0 ] && shift
  case "$verbe" in
    api) # METHODE CHEMIN [JSON]
      _f2_curl -X "$1" -w '\nhttp=%{http_code}\n' ${3:+--data "$3"} "http://$API_HOST$2" ;;
    put) # CHEMIN FICHIER
      _f2_curl -X PUT --data-binary "@$2" -o /dev/null -w 'http=%{http_code}\n' "http://$API_HOST$1" ;;
    get) # CHEMIN FICHIER
      _f2_curl -o "$2" -w 'http=%{http_code}\n' "http://$API_HOST$1" ;;
    new)
      local rep id
      rep=$(_f2_curl -X POST --data "${1:-{\"runtime\":\"node\",\"ttl\":600\}}" "http://$API_HOST/api/sandboxes") || return
      id=$(jq -r '.id // empty' <<<"$rep" 2>/dev/null)
      [ -n "$id" ] || { echo "f2 new: création refusée : $rep" >&2; return 1; }
      echo "$id" >>"$F2_LISTE"; echo "$id" ;;
    run) # ID COMMANDE
      local rep corps
      corps=$(jq -nc --arg c "$2" '{command:["/bin/sh","-c",$c]}')
      rep=$(_f2_curl -X POST --data "$corps" "http://$API_HOST/api/sandboxes/$1/exec") || return
      # Un refus de l'API : du texte, ou l'objet JSON de la tâche 17.8.
      jq -e . >/dev/null 2>&1 <<<"$rep" || { echo "f2 run: $rep"; return 1; }
      jq -e 'has("error_code")' >/dev/null <<<"$rep" && { jq -r '"f2 run: \(.error_code): \(.message // "")"' <<<"$rep"; return 1; }
      jq -r '(.stdout, .stderr | select(. != null and . != "") | rtrimstr("\n")), "exit=\(.exit_code // 0)"' <<<"$rep" ;;
    rm)
      _f2_curl -X DELETE -o /dev/null -w 'suppression http=%{http_code}\n' "http://$API_HOST/api/sandboxes/$1"
      sed -i "/^$1\$/d" "$F2_LISTE" ;;
    clean)
      local s reste fin
      reste=$(cat "$F2_LISTE"); fin=$(( $(date +%s) + ${F2_ATTENTE:-60} ))
      for s in $reste; do f2 rm "$s"; done
      for s in $reste; do
        until _f2_partie "$s"; do
          [ "$(date +%s)" -lt "$fin" ] || { echo "f2 clean: $s n'est pas nettoyée après ${F2_ATTENTE:-60} s"; break; }
          sleep 1
        done
      done ;;
    ms)
      local a b code; a=$(date +%s%N); "$@"; code=$?; b=$(date +%s%N)
      echo "ms=$(( (b - a) / 1000000 ))"; return $code ;;
    inv) # avant | apres
      local etat
      etat=$(f2h "$_F2_INVENTAIRE" </dev/null) || return
      if [ "$1" = avant ]; then F2_AVANT=$etat; echo "$etat" | sed 's/^/avant /'; return; fi
      [ -n "${F2_AVANT:-}" ] || { echo "f2 inv: lance d'abord 'f2 inv avant'" >&2; return 2; }
      echo "$etat" | sed 's/^/apres /'
      paste -d' ' <(echo "$F2_AVANT") <(echo "$etat") |
        awk '{split($1,a,"="); split($2,b,"="); d=b[2]-a[2]; if (d>0) {n+=d; print "pas rentré: " a[1] " +" d}} END {print "residu=" n+0}' ;;
    *) sed -n '2,20p' "${BASH_SOURCE[0]}" ;;
  esac
}

_F2_INVENTAIRE='
echo vm=$(pgrep -c -x firecracker)
echo shim=$(pgrep -c -x fire2-shim)
echo volumes=$(dmsetup ls 2>/dev/null | grep -c "^fire2-sb-")
echo netns=$(ip netns list | wc -l)
echo cartes=$(ip -o link show | grep -cE ": (veth|tap)")
echo cgroups=$(find /sys/fs/cgroup/fire2 -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l)
true'

_f2_sur_hote() {
  case "$FIRE2_HOTE" in
    local) sudo bash -c "$1" ;;
    *) ssh -o BatchMode=yes "$FIRE2_HOTE" "sudo bash -c $(printf %q "$1")" ;;
  esac
}

# Les tests jailer_e2e lisent l'environnement du worker et partagent son dossier : son audit détruirait leurs VM, donc il s'arrête le temps du test.
_f2_e2e() {
  local motif=${1:?usage : f2 e2e MOTIF [VAR=valeur...]} vars='' go=/usr/local/go/bin v; shift
  for v in "$@"; do vars+=" $(printf %q "$v")"; done
  [ "${FIRE2_HOTE:-}" = local ] && command -v go >/dev/null && go=$(dirname "$(command -v go)")
  f2h "cd $(printf %q "${FIRE2_SRC:-$PWD}") || { echo 'f2 e2e: clone absent. FIX: export FIRE2_SRC=<ton clone sur la machine du worker>'; exit 2; }
    [ -r /opt/fire2/worker.env ] || { echo 'f2 e2e: /opt/fire2/worker.env absent. FIX: ~/fire2-essai.sh (tâche 1.8)'; exit 2; }
    set -a; . /opt/fire2/worker.env; set +a
    export PATH=\$PATH:$(printf %q "$go") GOFLAGS=-buildvcs=false
    systemctl is-active --quiet fire2-worker && { trap 'systemctl start fire2-worker' EXIT; systemctl stop fire2-worker; }
    env$vars go test -tags jailer_e2e -count=1 -v -run $(printf %q "$motif") ./internal/packages/sandboxmgr 2>&1" </dev/null
}

# À faire une fois par machine : f2h y lance des commandes en root, dont certaines arrêtent le worker ou changent le réseau.
_f2_essai() {
  [ -n "${FIRE2_HOTE:-}" ] || { echo "f2 essai: FIRE2_HOTE est vide. FIX: export FIRE2_HOTE=local, ou un nom ssh" >&2; return 2; }
  echo "Machine : $(_f2_sur_hote 'hostname; systemctl is-active fire2-worker 2>/dev/null' </dev/null | paste -sd' ')"
  local mot; read -rp "Les preuves y lanceront des commandes en root. Écris « essai » si aucune instance en ligne n'en dépend : " mot
  [ "$mot" = essai ] || { echo "f2 essai: rien n'a changé" >&2; return 1; }
  _f2_sur_hote 'touch /etc/fire2-essai' && echo "marquée : /etc/fire2-essai"
}

f2h() {
  [ -n "${FIRE2_HOTE:-}" ] || {
    echo "f2h: FIRE2_HOTE est vide. FIX: export FIRE2_HOTE=local, ou le nom ssh de ton worker d'essai" >&2; return 2; }
  case " ${_F2_ESSAIS:-} " in
    *" $FIRE2_HOTE "*) ;;
    # Sans </dev/null, ssh avalerait ici l'entrée destinée à la commande.
    *) _f2_sur_hote 'test -e /etc/fire2-essai' </dev/null || {
         echo "f2h: $FIRE2_HOTE est injoignable, ou pas déclarée machine d'essai. FIX: f2 essai" >&2; return 2; }
       _F2_ESSAIS="${_F2_ESSAIS:-} $FIRE2_HOTE" ;;
  esac
  _f2_sur_hote "$1"
}
