#!/bin/sh
# Restaure une sauvegarde (faite par sauvegarder.sh) sur la base Supabase,
# puis recrée le rôle hotel_api et ferme l'accès public de Supabase.
#
# Usage : ./scripts/restaurer_supabase.sh sauvegardes/hotel_....sql
#
# Variables lues dans .env :
#   SUPABASE_DB_URL     chaîne de connexion « Session pooler » du projet
#   HOTEL_API_PASSWORD  mot de passe du rôle hotel_api
#
# psql n'est pas installé sur nos machines : on utilise celui de l'image
# postgres:16 (déjà téléchargée pour le Docker Compose).
set -e
cd "$(dirname "$0")/.."

fichier="$1"
if [ -z "$fichier" ] || [ ! -f "$fichier" ]; then
  echo "Usage : $0 sauvegardes/hotel_....sql" >&2
  exit 1
fi

set -a; . ./.env; set +a
: "${SUPABASE_DB_URL:?à définir dans .env}"
: "${HOTEL_API_PASSWORD:?à définir dans .env}"

psql_supabase() {
  docker run --rm -i -e PGSSLMODE=require postgres:16 \
    psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 "$@"
}

echo "1/3 Restauration de $fichier (une seule transaction : tout ou rien)"
psql_supabase --single-transaction --quiet < "$fichier"

echo "2/3 Rôle hotel_api et droits"
# Les variables psql (:'pwd') ne sont pas remplacées dans un bloc DO $$,
# d'où le SELECT format(...) suivi de \gexec, qui exécute la requête générée.
psql_supabase -v pwd="$HOTEL_API_PASSWORD" <<'EOSQL'
SELECT format('CREATE ROLE hotel_api LOGIN PASSWORD %L', :'pwd')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hotel_api') \gexec
SELECT format('ALTER ROLE hotel_api PASSWORD %L', :'pwd') \gexec
GRANT USAGE ON SCHEMA public TO hotel_api;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO hotel_api;

-- Supabase expose le schéma public sur Internet (API REST avec la clé
-- « anon », visible dans le navigateur). Sans ces REVOKE, n'importe qui
-- pourrait lire ou modifier nos tables sans passer par notre API.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
EOSQL

echo "3/3 Vérification : nombre de lignes par table"
psql_supabase <<'EOSQL'
SELECT 'categorie' AS table_, count(*) FROM categorie
UNION ALL SELECT 'hotel', count(*) FROM hotel
UNION ALL SELECT 'employe', count(*) FROM employe
UNION ALL SELECT 'chambre', count(*) FROM chambre
UNION ALL SELECT 'client', count(*) FROM client
UNION ALL SELECT 'sejour', count(*) FROM sejour
UNION ALL SELECT 'prestation', count(*) FROM prestation
UNION ALL SELECT 'consommer', count(*) FROM consommer
UNION ALL SELECT 'paiement', count(*) FROM paiement
UNION ALL SELECT 'intervention', count(*) FROM intervention;
EOSQL
