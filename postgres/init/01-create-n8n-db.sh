#!/bin/sh
# ─────────────────────────────────────────────────────────────────────────────
# Crée la base dédiée à n8n au PREMIER démarrage de PostgreSQL.
# Les scripts de /docker-entrypoint-initdb.d ne s'exécutent QUE si le volume
# pgdata est vide : une base existante n'est jamais modifiée par ce script.
# ─────────────────────────────────────────────────────────────────────────────
set -eu

N8N_DB="${N8N_DB_NAME:-n8n_db}"

# Le nom est validé (lettres/chiffres/_) avant d'être injecté dans le SQL
case "$N8N_DB" in
  *[!A-Za-z0-9_]*|'') echo "N8N_DB_NAME invalide : $N8N_DB" >&2; exit 1 ;;
esac

if psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -tAc \
     "SELECT 1 FROM pg_database WHERE datname = '$N8N_DB'" | grep -q 1; then
  echo "Base $N8N_DB déjà présente — rien à faire."
else
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
       -c "CREATE DATABASE \"$N8N_DB\" OWNER \"$POSTGRES_USER\";"
  echo "Base $N8N_DB créée."
fi
