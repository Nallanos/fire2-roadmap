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
#   f2 rm ID | f2 clean      supprime une sandbox | toutes celles créées par ce terminal
#   f2 ms COMMANDE...        lance une commande, imprime ms=DURÉE
#   f2 inv avant | f2 inv apres    compte ce qui vit sur le worker, puis dit ce qui n'est pas rentré (residu=N)
#   f2h 'commande'           lance la commande en root sur la machine du worker
# Dépendances : bash, curl, jq, ssh.

F2_LISTE=$(mktemp "${TMPDIR:-/tmp}/f2-sandboxes.XXXXXX")

_f2_garde() {
  if [ -z "${API_HOST:-}" ]; then
    echo "f2: API_HOST est vide. FIX: export API_HOST=localhost:8081" >&2; return 2
  fi
  local prod
  prod=$(sed -n 's/^PROD_API_HOST *?*= *//p' make/sandbox.mk 2>/dev/null)
  if [ -n "$prod" ] && [ "$API_HOST" = "$prod" ]; then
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

f2() {
  _f2_garde || return
  local verbe=${1:-aide}; shift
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
      jq -e . >/dev/null 2>&1 <<<"$rep" || { echo "f2 run: $rep"; return 1; }
      jq -r '(.stdout, .stderr | select(. != null and . != "") | rtrimstr("\n")), "exit=\(.exit_code // 0)"' <<<"$rep" ;;
    rm)
      _f2_curl -X DELETE -o /dev/null -w 'suppression http=%{http_code}\n' "http://$API_HOST/api/sandboxes/$1"
      sed -i "/^$1\$/d" "$F2_LISTE" ;;
    clean)
      local s; for s in $(cat "$F2_LISTE"); do f2 rm "$s"; done ;;
    ms)
      local a b code; a=$(date +%s%N); "$@"; code=$?; b=$(date +%s%N)
      echo "ms=$(( (b - a) / 1000000 ))"; return $code ;;
    inv) # avant | apres
      local etat
      etat=$(f2h "$_F2_INVENTAIRE") || return
      if [ "$1" = avant ]; then F2_AVANT=$etat; echo "$etat" | sed 's/^/avant /'; return; fi
      [ -n "${F2_AVANT:-}" ] || { echo "f2 inv: lance d'abord 'f2 inv avant'" >&2; return 2; }
      echo "$etat" | sed 's/^/apres /'
      paste -d' ' <(echo "$F2_AVANT") <(echo "$etat") |
        awk '{split($1,a,"="); split($2,b,"="); d=b[2]-a[2]; if (d>0) {n+=d; print "pas rentré: " a[1] " +" d}} END {print "residu=" n+0}' ;;
    *) sed -n '2,16p' "${BASH_SOURCE[0]}" ;;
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

f2h() {
  case "${FIRE2_HOTE:-}" in
    '') echo "f2h: FIRE2_HOTE est vide. FIX: export FIRE2_HOTE=local, ou le nom ssh de ton worker d'essai" >&2; return 2 ;;
    local) sudo bash -c "$1" ;;
    *) ssh -o BatchMode=yes "$FIRE2_HOTE" "sudo bash -c $(printf %q "$1")" ;;
  esac
}
