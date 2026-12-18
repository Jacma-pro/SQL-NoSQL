#!/bin/sh
# Migration de la base PostgreSQL (service db) vers MySQL (service mysql).
#
# Usage :
#   docker compose --profile mysql up -d db mysql
#   ./scripts/migrer_vers_mysql.sh
#
# ⚠️ La base MySQL « hotel » est supprimée puis recréée à chaque lancement.
# La base PostgreSQL n'est que lue.
#
# Étapes (le même ordre que pg_dump : structure, données, puis le reste) :
#   1. base MySQL vide, puis les tables (sql/mysql/01_schema.sql)
#   2. export de chaque table PostgreSQL en CSV (\copy)
#   3. import des CSV dans MySQL (LOAD DATA INFILE)
#   4. vues, fonctions, procédures, puis triggers (créés APRÈS les données,
#      pour ne pas revérifier l'historique)
#   5. rôles et utilisateur hotel_api
#   6. vérification : mêmes lignes et mêmes montants des deux côtés
#
# Variables lues dans .env : MYSQL_ROOT_PASSWORD, HOTEL_API_PASSWORD.
# PG_CONTAINER et MYSQL_CONTAINER permettent de viser d'autres conteneurs
# (par défaut, ceux du Docker Compose).
set -e
cd "$(dirname "$0")/.."

set -a; . ./.env; set +a
: "${MYSQL_ROOT_PASSWORD:?à définir dans .env}"
: "${HOTEL_API_PASSWORD:?à définir dans .env}"

PG_CONTAINER="${PG_CONTAINER:-$(docker compose ps -q db)}"
MYSQL_CONTAINER="${MYSQL_CONTAINER:-$(docker compose ps -q mysql)}"
[ -n "$PG_CONTAINER" ]    || { echo "Le service db ne tourne pas." >&2; exit 1; }
[ -n "$MYSQL_CONTAINER" ] || { echo "Le service mysql ne tourne pas : docker compose --profile mysql up -d mysql" >&2; exit 1; }

pg() {
  docker exec -i "$PG_CONTAINER" psql -U postgres -d hotel -X -v ON_ERROR_STOP=1 "$@"
}
# MYSQL_PWD : le mot de passe passe par l'environnement, pas par la ligne de
# commande (sinon MySQL affiche un avertissement, et il serait visible dans ps).
my() {
  docker exec -i -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" "$MYSQL_CONTAINER" \
    mysql -uroot --default-character-set=utf8mb4 "$@"
}

# Tables et colonnes, dans un ordre quelconque : les clés étrangères sont
# désactivées pendant l'import. Les colonnes TIMESTAMPTZ (@) sont converties en
# texte UTC sans fuseau, seul format accepté par une colonne DATETIME ; les
# BOOLEAN (%) en 1 ou 0.
TABLES="
categorie|id_categorie, libelle, description, tarif_nuit
client|id_client, nom, prenom, email, telephone, @supprime_le
prestation|id_prestation, libelle, prix_unitaire
hotel|id_hotel, nom, adresse, id_directeur
employe|id_employe, nom, prenom, poste, salaire, id_hotel, id_responsable
chambre|numero, etage, etat, id_categorie, id_hotel
sejour|id_sejour, id_client, numero_chambre, date_debut, date_fin, statut
consommer|id_sejour, id_prestation, date_conso, quantite
paiement|id_paiement, id_sejour, montant, mode, @date_paiement
intervention|id_intervention, numero_chambre, id_employe, type, date_intervention, statut
compte|id_compte, id_employe, identifiant, mot_de_passe, profil, %actif, @cree_le
"

echo "1/6 Base MySQL vide et tables"
my <<'EOSQL'
DROP DATABASE IF EXISTS hotel;
CREATE DATABASE hotel CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
DROP USER IF EXISTS hotel_api;
DROP ROLE IF EXISTS role_reception, role_direction, role_menage, role_public, role_auth;
EOSQL
my hotel < sql/mysql/01_schema.sql

echo "2/6 Export CSV depuis PostgreSQL"
dossier="sauvegardes/migration_mysql"
mkdir -p "$dossier"
echo "$TABLES" | while IFS='|' read -r table colonnes; do
  [ -n "$table" ] || continue
  # « @col » = colonne TIMESTAMPTZ à convertir ; « %col » = BOOLEAN, exporté
  # par PostgreSQL en t/f, que MySQL refuse : on l'écrit 1 ou 0.
  select=$(echo "$colonnes" | sed -E \
    -e "s/@([a-z_]+)/to_char(\1 AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS \1/g" \
    -e "s/%([a-z_]+)/CAST(\1 AS INT) AS \1/g")
  # NULL 'NULL' : un NULL est écrit NULL sans guillemets ; un texte valant
  # « NULL » serait, lui, entre guillemets. MySQL fait la même distinction.
  # < /dev/null : sinon docker exec -i lirait la liste des tables de la
  # boucle, et l'export s'arrêterait après la première.
  pg -c "\\copy (SELECT $select FROM $table) TO STDOUT WITH (FORMAT csv, HEADER, NULL 'NULL')" \
    < /dev/null > "$dossier/$table.csv"
  echo "   $table : $(($(wc -l < "$dossier/$table.csv") - 1)) lignes"
done

echo "3/6 Import dans MySQL (LOAD DATA INFILE)"
# LOAD DATA INFILE lit les fichiers sur le SERVEUR MySQL, et seulement dans le
# dossier autorisé par secure_file_priv : on les copie donc dans le conteneur.
for f in "$dossier"/*.csv; do
  docker cp -q "$f" "$MYSQL_CONTAINER:/var/lib/mysql-files/$(basename "$f")"
done
{
  echo "SET FOREIGN_KEY_CHECKS = 0;"
  echo "$TABLES" | while IFS='|' read -r table colonnes; do
    [ -n "$table" ] || continue
    echo "LOAD DATA INFILE '/var/lib/mysql-files/$table.csv' INTO TABLE $table
      CHARACTER SET utf8mb4
      FIELDS TERMINATED BY ',' OPTIONALLY ENCLOSED BY '\"' ESCAPED BY ''
      LINES TERMINATED BY '\\n' IGNORE 1 LINES
      ($(echo "$colonnes" | tr -d '@%'));"
  done
  echo "SET FOREIGN_KEY_CHECKS = 1;"
} | my hotel

echo "4/6 Vues, fonctions, procédures et triggers"
my hotel < sql/mysql/03_vues_fonctions.sql
my hotel < sql/mysql/04_triggers.sql

echo "5/6 Rôles et utilisateur hotel_api"
my hotel < sql/mysql/05_roles.sql
# Le mot de passe est écrit dans une chaîne SQL : on double les antislashs et
# les apostrophes pour qu'il ne puisse pas en sortir (même idée qu'une requête
# paramétrée, que CREATE USER n'accepte pas).
mdp=$(printf '%s' "$HOTEL_API_PASSWORD" | sed -e 's/\\/\\\\/g' -e "s/'/''/g")
my hotel <<EOSQL
CREATE USER hotel_api IDENTIFIED BY '$mdp';
-- Rôles métier : actifs seulement après SET ROLE, comme en PostgreSQL.
GRANT role_reception, role_direction, role_menage, role_public, role_auth TO hotel_api;
-- role_public est actif dès la connexion (lectures du site public), et
-- remplacé par le rôle métier lors d'un SET ROLE.
SET DEFAULT ROLE role_public TO hotel_api;
EOSQL

echo "6/6 Vérification : PostgreSQL | MySQL"
# Tout est converti en DECIMAL(12,2) : dans une UNION, MySQL donne à la
# colonne le type le plus large (ici celui des SUM), PostgreSQL non. Sans ça,
# « 4 » et « 4.00 » seraient comptés comme une différence.
requete="SELECT 'categorie', CAST(COUNT(*) AS DECIMAL(12,2)) FROM categorie
UNION ALL SELECT 'hotel', CAST(COUNT(*) AS DECIMAL(12,2)) FROM hotel
UNION ALL SELECT 'employe', CAST(COUNT(*) AS DECIMAL(12,2)) FROM employe
UNION ALL SELECT 'chambre', CAST(COUNT(*) AS DECIMAL(12,2)) FROM chambre
UNION ALL SELECT 'client', CAST(COUNT(*) AS DECIMAL(12,2)) FROM client
UNION ALL SELECT 'sejour', CAST(COUNT(*) AS DECIMAL(12,2)) FROM sejour
UNION ALL SELECT 'prestation', CAST(COUNT(*) AS DECIMAL(12,2)) FROM prestation
UNION ALL SELECT 'consommer', CAST(COUNT(*) AS DECIMAL(12,2)) FROM consommer
UNION ALL SELECT 'paiement', CAST(COUNT(*) AS DECIMAL(12,2)) FROM paiement
UNION ALL SELECT 'intervention', CAST(COUNT(*) AS DECIMAL(12,2)) FROM intervention
UNION ALL SELECT 'compte', CAST(COUNT(*) AS DECIMAL(12,2)) FROM compte
UNION ALL SELECT 'total des paiements', CAST(SUM(montant) AS DECIMAL(12,2)) FROM paiement
UNION ALL SELECT 'total des salaires', CAST(SUM(salaire) AS DECIMAL(12,2)) FROM employe;"
pg -At -F ' ' -c "$requete" > "$dossier/verif_pg.txt"
my hotel -N -B -e "$requete" | tr '\t' ' ' > "$dossier/verif_mysql.txt"
paste -d '|' "$dossier/verif_pg.txt" "$dossier/verif_mysql.txt" | sed 's/^/   /'
if diff -q "$dossier/verif_pg.txt" "$dossier/verif_mysql.txt" > /dev/null; then
  echo "Migration réussie : les deux bases contiennent les mêmes données."
else
  echo "⚠️ Différences entre les deux bases (voir ci-dessus)." >&2
  exit 1
fi
