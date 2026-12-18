#!/bin/sh
# Crée le rôle de connexion de l'API, exécuté après les fichiers sql/01 à 05.
#
# hotel_api peut « devenir » role_reception, role_direction, role_menage ou
# role_auth (créés par sql/05_roles.sql) avec SET ROLE, selon le profil choisi dans l'appli.
# WITH INHERIT FALSE : il n'hérite PAS de leurs droits automatiquement, il doit
# faire SET ROLE explicitement (PostgreSQL 16+).
#
# PROVISOIRE : hotel_api garde aussi la lecture de toutes les tables, pour que
# les routes actuelles de l'API marchent sans SET ROLE. À retirer quand l'API
# fera SET ROLE à chaque requête.
#
# Le mot de passe vient de la variable d'environnement HOTEL_API_PASSWORD
# (fichier .env) : il n'est jamais écrit dans le code.
set -e

# -v pwd=... crée une variable psql ; :'pwd' l'insère correctement échappée
# entre apostrophes. Le heredoc est entre apostrophes ('EOSQL') pour que le
# shell ne touche à rien dans le SQL.
psql -v ON_ERROR_STOP=1 -v pwd="$HOTEL_API_PASSWORD" \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'EOSQL'
CREATE ROLE hotel_api LOGIN PASSWORD :'pwd';
GRANT USAGE ON SCHEMA public TO hotel_api;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO hotel_api;
-- Jamais les comptes en direct : la connexion passe par SET ROLE role_auth.
REVOKE ALL ON compte FROM hotel_api;
GRANT role_reception, role_direction, role_menage, role_auth TO hotel_api WITH INHERIT FALSE, SET TRUE;
EOSQL
