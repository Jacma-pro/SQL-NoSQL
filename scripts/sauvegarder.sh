#!/bin/sh
# Sauvegarde de la base locale (conteneur db du Docker Compose) dans
# sauvegardes/hotel_AAAA-MM-JJ_HHMM.sql.
#
# Usage : ./scripts/sauvegarder.sh   (le Docker Compose doit tourner)
#
# Options de pg_dump :
#   --no-owner / --no-privileges : pas de propriétaire ni de GRANT dans le
#     fichier, pour pouvoir le restaurer sur une autre base (Supabase) où les
#     rôles ne sont pas les mêmes ;
#   --clean --if-exists : le fichier commence par des DROP ... IF EXISTS, on
#     peut donc le restaurer plusieurs fois sur la même base.
set -e
cd "$(dirname "$0")/.."

mkdir -p sauvegardes
fichier="sauvegardes/hotel_$(date +%Y-%m-%d_%H%M).sql"

docker compose exec -T db pg_dump -U postgres -d hotel \
  --no-owner --no-privileges --clean --if-exists > "$fichier"

echo "Sauvegarde écrite dans $fichier"
