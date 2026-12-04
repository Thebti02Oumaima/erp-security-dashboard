#!/usr/bin/env sh
# ─────────────────────────────────────────────────────────────────────────────
# Smoke test HTTPS (Linux / macOS / CI) — équivalent de smoke-test.ps1.
#
#   ./scripts/smoke-test.sh
#   HTTPS_PORT=8443 HTTP_PORT=8080 ./scripts/smoke-test.sh
# Ports : HTTPS_PORT/HTTP_PORT, sinon CADDY_HTTPS_PORT/CADDY_HTTP_PORT de .env,
# sinon 443/80.
#   N8N_SMOKE_USER=admin N8N_SMOKE_PASSWORD=... ./scripts/smoke-test.sh
#
# La chaîne de certificats est vérifiée contre l'autorité mkcert
# (CA_FILE, défaut : "$(mkcert -CAROOT)/rootCA.pem"). Jamais de --insecure.
# ─────────────────────────────────────────────────────────────────────────────
set -u

HOST_IP="${HOST_IP:-127.0.0.1}"
ENV_FILE="$(dirname "$0")/../.env"
env_port() { # lit uniquement une valeur numérique CADDY_* dans .env
  [ -r "$ENV_FILE" ] && sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*[\"']\{0,1\}\([0-9][0-9]*\).*/\1/p" "$ENV_FILE" | head -n 1
}
HTTPS_PORT="${HTTPS_PORT:-$(env_port CADDY_HTTPS_PORT)}"; HTTPS_PORT="${HTTPS_PORT:-443}"
HTTP_PORT="${HTTP_PORT:-$(env_port CADDY_HTTP_PORT)}"; HTTP_PORT="${HTTP_PORT:-80}"
if [ "$HTTPS_PORT" = 443 ]; then HS=""; else HS=":$HTTPS_PORT"; fi
if [ "$HTTP_PORT" = 80 ]; then HP=""; else HP=":$HTTP_PORT"; fi
APP_URL="https://localhost$HS"
N8N_URL="https://n8n.localhost$HS"
if [ -z "${CA_FILE:-}" ]; then
  if command -v mkcert >/dev/null 2>&1; then
    CA_FILE="$(mkcert -CAROOT)/rootCA.pem"
  else
    echo "mkcert introuvable : définissez CA_FILE=/chemin/rootCA.pem" >&2
    exit 1
  fi
fi
[ -r "$CA_FILE" ] || { echo "CA introuvable : $CA_FILE" >&2; exit 1; }

RESOLVE="--resolve localhost:$HTTPS_PORT:$HOST_IP --resolve localhost:$HTTP_PORT:$HOST_IP --resolve n8n.localhost:$HTTPS_PORT:$HOST_IP"
failures=0
body="$(mktemp)"
trap 'rm -f "$body"' EXIT

tls_msg() {
  case "$1" in
    0) echo "TLS OK" ;;
    7) echo "ERREUR : connexion refusée (stack démarrée ?)" ;;
    35) echo "ERREUR TLS : poignée de main échouée (curl 35)" ;;
    51|60) echo "ERREUR TLS : certificat non approuvé / nom invalide (curl $1)" ;;
    *) echo "ERREUR curl $1" ;;
  esac
}

# check NOM URL CODE_ATTENDU [TEXTE_ATTENDU] [options curl supplémentaires…]
# LOCATION_PREFIX (variable) : préfixe attendu de l'en-tête Location
check() {
  name="$1"; url="$2"; expected="$3"; must="${4:-}"
  shift 4 2>/dev/null || shift $#
  # shellcheck disable=SC2086
  out="$(curl -sS --cacert "$CA_FILE" --max-time 15 -o "$body" -w '%{http_code}|%{redirect_url}' $RESOLVE "$@" "$url" 2>/dev/null)"
  rc=$?
  code="${out%%|*}"; location="${out#*|}"
  ok=1
  [ "$rc" -eq 0 ] && [ "$code" = "$expected" ] || ok=0
  if [ "$ok" -eq 1 ] && [ -n "${LOCATION_PREFIX:-}" ]; then
    # https://hote:443/... et https://hote/... sont la meme URL (443 = port HTTPS
    # par defaut) : on retire uniquement un ":443" explicite avant de comparer.
    norm_location="$(printf '%s' "$location" | sed 's#^\(https://[^/:]*\):443/#\1/#')"
    case "$norm_location" in "$LOCATION_PREFIX"*) ;; *) ok=0; echo "    redirection vers '$location' (attendu $LOCATION_PREFIX…)";; esac
  fi
  if [ "$ok" -eq 1 ] && [ -n "$must" ]; then grep -q "$must" "$body" || ok=0; fi
  if [ "$ok" -eq 1 ]; then mark=PASS; else mark=FAIL; failures=$((failures + 1)); fi
  printf '[%s] %-38s HTTP %s (attendu %s) — %s\n' "$mark" "$name" "$code" "$expected" "$(tls_msg "$rc")"
}

echo "Smoke test HTTPS — $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "Ports : HTTPS $HTTPS_PORT, HTTP $HTTP_PORT"
check "App /api/health" "$APP_URL/api/health" 200 '"status":"ok"'
LOCATION_PREFIX="$APP_URL/"
check "Redirection HTTP -> HTTPS (port conservé)" "http://localhost$HP/" 308 ""
LOCATION_PREFIX=""
check "n8n sans identifiants (basic auth)" "$N8N_URL/" 401 ""
if [ -n "${N8N_SMOKE_USER:-}" ] && [ -n "${N8N_SMOKE_PASSWORD:-}" ]; then
  # Identifiants via un fichier de config curl (mode 600, supprimé ensuite) :
  # invisibles dans la liste des processus. Pas de pipe : `check` doit
  # s'exécuter dans le shell courant pour comptabiliser les échecs.
  cfg="$(mktemp)"; chmod 600 "$cfg"
  trap 'rm -f "$body" "$cfg"' EXIT
  printf 'user = "%s:%s"\n' "$N8N_SMOKE_USER" "$N8N_SMOKE_PASSWORD" > "$cfg"
  check "n8n avec identifiants" "$N8N_URL/" 200 "" -K "$cfg"
  rm -f "$cfg"
else
  echo "[SKIP] n8n avec identifiants (définir N8N_SMOKE_USER / N8N_SMOKE_PASSWORD)"
fi

echo
echo "URLs :"
echo "  Application : $APP_URL"
echo "  n8n         : $N8N_URL"
[ "$failures" -eq 0 ] || { echo "$failures vérification(s) en échec."; exit 1; }
echo "Toutes les vérifications sont passées."
