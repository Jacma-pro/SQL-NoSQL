#!/bin/sh
# Restauration d'une sauvegarde (faite par sauvegarder.sh) dans la base locale.
#
#   ./scripts/restaurer_local.sh sauvegardes/hotel_....sql
#       TEST DE RESTAURATION : restaure dans une base à part, hotel_restauration,
#       compare son contenu avec la base hotel, puis la supprime.
#       La base hotel n'est pas modifiée.
#
#   ./scripts/restaurer_local.sh --remplacer sauvegardes/hotel_....sql
#       VRAIE RESTAURATION : remplace le contenu de la base hotel par la
#       sauvegarde. Une sauvegarde de sécurité de l'état actuel est faite avant.
#
# Explications : docs/sauvegarde.md
# PG_CONTAINER permet de viser un autre conteneur (par défaut : service db).
set -e
cd "$(dirname "$0")/.."

remplacer=non
if [ "$1" = "--remplacer" ]; then remplacer=oui; shift; fi
fichier="$1"
if [ -z "$fichier" ] || [ ! -f "$fichier" ]; then
  echo "Usage : $0 [--remplacer] sauvegardes/hotel_....sql" >&2
  exit 1
fi

# Un fichier coupé (disque plein, copie interrompue) ne contient aucune erreur
# SQL : il s'arrête juste au milieu. psql validerait alors les DROP sans la
# suite, et la base serait vidée. pg_dump termine toujours par cette ligne :
if ! tail -n 5 "$fichier" | grep -q "PostgreSQL database dump complete"; then
  echo "Sauvegarde incomplète (pas de ligne de fin de pg_dump) : restauration refusée." >&2
  exit 1
fi

PG_CONTAINER="${PG_CONTAINER:-$(docker compose ps -q db)}"
[ -n "$PG_CONTAINER" ] || { echo "Le service db ne tourne pas." >&2; exit 1; }
export PG_CONTAINER

# psql dans le conteneur, en super-utilisateur, arrêt à la première erreur.
psql_base() {
  base="$1"; shift
  docker exec -i -e PGOPTIONS=--client-min-messages=warning "$PG_CONTAINER" psql -U postgres -d "$base" -X -q -v ON_ERROR_STOP=1 "$@"
}

# Ce qu'on compare : nombre de lignes par table, et deux montants.
CONTENU="SELECT 'categorie', count(*)::text FROM categorie
UNION ALL SELECT 'hotel', count(*)::text FROM hotel
UNION ALL SELECT 'employe', count(*)::text FROM employe
UNION ALL SELECT 'chambre', count(*)::text FROM chambre
UNION ALL SELECT 'client', count(*)::text FROM client
UNION ALL SELECT 'sejour', count(*)::text FROM sejour
UNION ALL SELECT 'prestation', count(*)::text FROM prestation
UNION ALL SELECT 'consommer', count(*)::text FROM consommer
UNION ALL SELECT 'paiement', count(*)::text FROM paiement
UNION ALL SELECT 'intervention', count(*)::text FROM intervention
UNION ALL SELECT 'total des paiements', sum(montant)::text FROM paiement
UNION ALL SELECT 'vues et fonctions', (SELECT count(*) FROM pg_views WHERE schemaname = 'public')
                                  || ' vues, ' ||
                                  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                                    WHERE n.nspname = 'public') || ' fonctions'
UNION ALL SELECT 'triggers', count(*)::text FROM pg_trigger WHERE NOT tgisinternal;"

if [ "$remplacer" = non ]; then
  echo "1/3 Base de test hotel_restauration (la base hotel n'est pas touchée)"
  psql_base postgres -c "DROP DATABASE IF EXISTS hotel_restauration" \
                     -c "CREATE DATABASE hotel_restauration"

  echo "2/3 Restauration de $fichier (une seule transaction : tout ou rien)"
  # Lignes « DROP TRIGGER IF EXISTS x ON table » retirées : sur une base
  # vide, elles échouent (cf. restaurer_supabase.sh).
  sed '/^DROP TRIGGER IF EXISTS /d' "$fichier" |
    psql_base hotel_restauration --single-transaction > /dev/null

  echo "3/3 Comparaison : sauvegarde restaurée | base hotel actuelle"
  tmp=$(mktemp -d)
  psql_base hotel_restauration -At -F ' : ' -c "$CONTENU" > "$tmp/restauree"
  psql_base hotel -At -F ' : ' -c "$CONTENU" > "$tmp/actuelle"
  paste -d '|' "$tmp/restauree" "$tmp/actuelle" | sed 's/^/   /; s/|/   |   /'
  if diff -q "$tmp/restauree" "$tmp/actuelle" > /dev/null; then
    echo "Test réussi : la sauvegarde contient exactement la base actuelle."
  else
    echo "Différences ci-dessus : normal si la base a changé depuis la sauvegarde."
    echo "Ce qui compte : la restauration est allée au bout, sans erreur."
  fi
  rm -rf "$tmp"
  psql_base postgres -c "DROP DATABASE hotel_restauration"
  echo "Base de test supprimée."
  exit 0
fi

echo "⚠️  Le contenu de la base hotel va être remplacé par $fichier"
echo "1/4 Sauvegarde de sécurité de l'état actuel (au cas où)"
./scripts/sauvegarder.sh | sed 's/^/    /'

echo "2/4 Restauration de $fichier (une seule transaction : tout ou rien)"
sed '/^DROP TRIGGER IF EXISTS /d' "$fichier" | psql_base hotel --single-transaction > /dev/null

echo "3/4 Droits"
# La sauvegarde ne contient pas les GRANT (--no-privileges), et les tables
# recréées les ont perdus : on rejoue sql/05_roles.sql (les rôles existent
# déjà, d'où le retrait des CREATE ROLE), puis les droits de hotel_api
# (docker/postgres/10_role_api.sh).
sed '/^CREATE ROLE /d' sql/05_roles.sql | psql_base hotel --single-transaction > /dev/null
psql_base hotel <<'EOSQL'
GRANT USAGE ON SCHEMA public TO hotel_api;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO hotel_api;
EOSQL

echo "4/4 Contenu de la base hotel après restauration"
psql_base hotel -At -F ' : ' -c "$CONTENU" | sed 's/^/   /'
echo "Restauration terminée."
