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

# Un fichier coupé (disque plein, copie interrompue) ne contient aucune erreur
# SQL : il s'arrête juste au milieu. psql validerait alors les DROP sans la
# suite, et la base serait vidée. pg_dump termine toujours par cette ligne :
if ! tail -n 5 "$fichier" | grep -q "PostgreSQL database dump complete"; then
  echo "Sauvegarde incomplète (pas de ligne de fin de pg_dump) : restauration refusée." >&2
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
# On retire les « DROP TRIGGER IF EXISTS x ON table » ajoutés par --clean :
# sur une base vide ils échouent (IF EXISTS porte sur le trigger, pas sur la
# table), et ils sont inutiles puisque DROP TABLE supprime déjà ses triggers.
sed '/^DROP TRIGGER IF EXISTS /d' "$fichier" | psql_supabase --single-transaction --quiet

echo "2/3 Rôles par profil, rôle hotel_api et droits"
# pg_dump ne sauvegarde ni les rôles ni les GRANT (--no-privileges), et la
# restauration recrée les tables, ce qui efface leurs GRANT : on rejoue donc
# sql/05_roles.sql à chaque fois. Les rôles, eux, survivent d'une restauration
# à l'autre : on crée seulement ceux qui manquent (role_auth est arrivé après
# les autres), puis on rejoue le fichier sans ses lignes CREATE ROLE.
psql_supabase -X --quiet <<'EOSQL'
SELECT format('CREATE ROLE %I NOLOGIN', r)
  FROM unnest(ARRAY['role_reception', 'role_direction', 'role_menage', 'role_auth']) AS r
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) \gexec
EOSQL
sed '/^CREATE ROLE /d' sql/05_roles.sql | psql_supabase --single-transaction --quiet

# Les variables psql (:'pwd') ne sont pas remplacées dans un bloc DO $$,
# d'où le SELECT format(...) suivi de \gexec, qui exécute la requête générée.
psql_supabase -v pwd="$HOTEL_API_PASSWORD" <<'EOSQL'
SELECT format('CREATE ROLE hotel_api LOGIN PASSWORD %L', :'pwd')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hotel_api') \gexec
SELECT format('ALTER ROLE hotel_api PASSWORD %L', :'pwd') \gexec
GRANT USAGE ON SCHEMA public TO hotel_api;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO hotel_api;
REVOKE ALL ON compte FROM hotel_api;
GRANT role_reception, role_direction, role_menage, role_auth TO hotel_api WITH INHERIT FALSE, SET TRUE;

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
UNION ALL SELECT 'compte', count(*) FROM compte
UNION ALL SELECT 'sejour', count(*) FROM sejour
UNION ALL SELECT 'prestation', count(*) FROM prestation
UNION ALL SELECT 'consommer', count(*) FROM consommer
UNION ALL SELECT 'paiement', count(*) FROM paiement
UNION ALL SELECT 'intervention', count(*) FROM intervention;
EOSQL
