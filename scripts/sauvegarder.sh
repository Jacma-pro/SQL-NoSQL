#!/bin/sh
# Sauvegarde de la base locale (conteneur db du Docker Compose) dans
# sauvegardes/hotel_AAAA-MM-JJ_HHMMSS.sql. Seules les 10 plus récentes sont
# gardées (politique expliquée dans docs/sauvegarde.md).
#
# Usage : ./scripts/sauvegarder.sh   (le Docker Compose doit tourner)
#
# Options de pg_dump :
#   --no-owner / --no-privileges : pas de propriétaire ni de GRANT dans le
#     fichier, pour pouvoir le restaurer sur une autre base (Supabase) où les
#     rôles ne sont pas les mêmes ;
#   --clean --if-exists : le fichier commence par des DROP ... IF EXISTS, on
#     peut donc le restaurer plusieurs fois sur la même base.
#
# PG_CONTAINER permet de viser un autre conteneur (par défaut : service db).
set -e
cd "$(dirname "$0")/.."

GARDER=10
PG_CONTAINER="${PG_CONTAINER:-$(docker compose ps -q db)}"
[ -n "$PG_CONTAINER" ] || { echo "Le service db ne tourne pas." >&2; exit 1; }

mkdir -p sauvegardes
fichier="sauvegardes/hotel_$(date +%Y-%m-%d_%H%M%S).sql"

# Écrit d'abord dans un fichier temporaire : si pg_dump échoue en cours de
# route, on ne garde pas une sauvegarde incomplète qui aurait l'air valide.
docker exec "$PG_CONTAINER" pg_dump -U postgres -d hotel \
  --no-owner --no-privileges --clean --if-exists > "$fichier.part"
if ! tail -n 5 "$fichier.part" | grep -q "PostgreSQL database dump complete"; then
  echo "pg_dump n'est pas allé au bout : sauvegarde incomplète ($fichier.part)." >&2
  exit 1
fi
mv "$fichier.part" "$fichier"
echo "Sauvegarde écrite dans $fichier ($(du -h "$fichier" | cut -f1))"

# Rotation : on supprime les plus anciennes au-delà de $GARDER. Les noms
# contiennent la date : l'ordre alphabétique est l'ordre chronologique.
ls sauvegardes/hotel_*.sql | sort -r | tail -n +$((GARDER + 1)) | while read -r ancien; do
  rm -f "$ancien"
  echo "Ancienne sauvegarde supprimée : $ancien"
done
