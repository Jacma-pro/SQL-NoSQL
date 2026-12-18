-- =============================================================================
-- mysql/05_roles.sql — Droits par profil, version MySQL
-- Projet « Hôtel » — migration PostgreSQL -> MySQL
-- =============================================================================
--
-- Mêmes trois profils qu'en PostgreSQL (sql/05_roles.sql), mêmes droits.
--
-- PG -> MySQL :
--   - les rôles existent depuis MySQL 8.0 (CREATE ROLE), et sont toujours
--     « sans connexion » : seul un utilisateur (CREATE USER) se connecte ;
--   - un GRANT porte sur UN objet à la fois, nommé base.objet (hotel.client) :
--     pas de « GRANT … ON table1, table2 » ;
--   - pas de PUBLIC qui aurait EXECUTE par défaut sur les fonctions : rien à
--     retirer, il faut au contraire accorder EXECUTE explicitement ;
--   - un utilisateur n'utilise un rôle reçu qu'après SET ROLE (sauf s'il est
--     déclaré rôle par défaut). C'est le même comportement que
--     « WITH INHERIT FALSE » côté PostgreSQL ;
--   - MAIS SET ROLE AJOUTE les droits du rôle à ceux de l'utilisateur, alors
--     qu'en PostgreSQL la session DEVIENT le rôle. hotel_api ne doit donc avoir
--     aucun droit direct : sinon role_menage verrait tout ce que voit hotel_api.
--     Le site public passe par role_public (partie 4), actif par défaut et
--     désactivé par SET ROLE.
--
-- L'utilisateur hotel_api (connexion de l'API) est créé par
-- scripts/migrer_vers_mysql.sh, parce que son mot de passe vient du .env.
-- =============================================================================

CREATE ROLE role_reception, role_direction, role_menage, role_public, role_auth;


-- -----------------------------------------------------------------------------
-- 1. RÉCEPTION
-- -----------------------------------------------------------------------------

GRANT SELECT ON hotel.hotel        TO role_reception;
GRANT SELECT ON hotel.categorie    TO role_reception;
GRANT SELECT ON hotel.chambre      TO role_reception;
GRANT SELECT ON hotel.prestation   TO role_reception;
GRANT SELECT ON hotel.intervention TO role_reception;

-- Employés sans la colonne salaire (droit par colonne, comme en PG).
GRANT SELECT (id_employe, nom, prenom, poste, id_hotel, id_responsable)
  ON hotel.employe TO role_reception;

-- Pas de DELETE : suppression logique des clients, annulation des séjours.
GRANT SELECT, INSERT, UPDATE ON hotel.client    TO role_reception;
GRANT SELECT, INSERT, UPDATE ON hotel.sejour    TO role_reception;
GRANT SELECT, INSERT, UPDATE ON hotel.consommer TO role_reception;
GRANT SELECT, INSERT, UPDATE ON hotel.paiement  TO role_reception;

GRANT SELECT ON hotel.v_facture_sejour       TO role_reception;
GRANT SELECT ON hotel.v_chambres_disponibles TO role_reception;
GRANT SELECT ON hotel.v_occupation_du_jour   TO role_reception;

GRANT EXECUTE ON FUNCTION  hotel.montant_sejour    TO role_reception;
GRANT EXECUTE ON FUNCTION  hotel.chambre_est_libre TO role_reception;
GRANT EXECUTE ON PROCEDURE hotel.chambres_libres   TO role_reception;
GRANT EXECUTE ON PROCEDURE hotel.check_in          TO role_reception;
GRANT EXECUTE ON PROCEDURE hotel.check_out         TO role_reception;


-- -----------------------------------------------------------------------------
-- 2. DIRECTION : lecture de tout, aucune écriture
-- -----------------------------------------------------------------------------

-- PG -> MySQL : en PostgreSQL, « toutes les tables » puis REVOKE sur compte.
-- MySQL ne sait pas retirer une table d'un GRANT … ON hotel.* : on liste donc
-- les tables et les vues, toutes sauf compte (réservée à role_auth, partie 5).
GRANT SELECT ON hotel.hotel                  TO role_direction;
GRANT SELECT ON hotel.categorie              TO role_direction;
GRANT SELECT ON hotel.chambre                TO role_direction;
GRANT SELECT ON hotel.client                 TO role_direction;
GRANT SELECT ON hotel.employe                TO role_direction;
GRANT SELECT ON hotel.sejour                 TO role_direction;
GRANT SELECT ON hotel.consommer              TO role_direction;
GRANT SELECT ON hotel.paiement               TO role_direction;
GRANT SELECT ON hotel.prestation             TO role_direction;
GRANT SELECT ON hotel.intervention           TO role_direction;
GRANT SELECT ON hotel.v_facture_sejour       TO role_direction;
GRANT SELECT ON hotel.v_chambres_disponibles TO role_direction;
GRANT SELECT ON hotel.v_occupation_du_jour   TO role_direction;
GRANT SELECT ON hotel.v_ca_par_categorie     TO role_direction;
GRANT EXECUTE ON FUNCTION  hotel.montant_sejour    TO role_direction;
GRANT EXECUTE ON FUNCTION  hotel.chambre_est_libre TO role_direction;
GRANT EXECUTE ON PROCEDURE hotel.chambres_libres   TO role_direction;


-- -----------------------------------------------------------------------------
-- 3. MÉNAGE
-- -----------------------------------------------------------------------------

GRANT SELECT ON hotel.chambre      TO role_menage;
GRANT SELECT ON hotel.categorie    TO role_menage;
GRANT SELECT ON hotel.intervention TO role_menage;
GRANT UPDATE (etat) ON hotel.chambre TO role_menage;
GRANT SELECT (id_employe, nom, prenom, poste, id_hotel) ON hotel.employe TO role_menage;

-- PG -> MySQL : pas d'UPDATE direct sur intervention. Terminer une
-- intervention passe par la procédure, qui crée aussi le ménage après une
-- maintenance (ce que le trigger fait tout seul en PostgreSQL).
GRANT EXECUTE ON PROCEDURE hotel.terminer_intervention TO role_menage;


-- -----------------------------------------------------------------------------
-- 4. SITE PUBLIC (lectures sans rôle métier : catégories, prestations, chambres)
-- -----------------------------------------------------------------------------
-- En PostgreSQL, ces lectures utilisent un SELECT provisoire donné directement
-- à hotel_api (docker/postgres/10_role_api.sh). En MySQL, ce droit direct
-- resterait actif après SET ROLE (cf. en-tête) : il passe donc par ce rôle, que
-- scripts/migrer_vers_mysql.sh déclare rôle par défaut de hotel_api.

GRANT SELECT ON hotel.categorie  TO role_public;
GRANT SELECT ON hotel.prestation TO role_public;
GRANT SELECT ON hotel.chambre    TO role_public;


-- -----------------------------------------------------------------------------
-- 5. AUTHENTIFICATION (connexion du personnel, gestion des comptes)
-- -----------------------------------------------------------------------------
-- Même rôle qu'en PostgreSQL : le seul qui lit les empreintes des mots de passe.

GRANT SELECT, INSERT ON hotel.compte TO role_auth;
GRANT UPDATE (mot_de_passe, profil, actif) ON hotel.compte TO role_auth;
GRANT SELECT (id_employe, nom, prenom, poste, id_hotel) ON hotel.employe TO role_auth;
GRANT SELECT (id_hotel, nom) ON hotel.hotel TO role_auth;


-- =============================================================================
-- VÉRIFICATIONS (connecté en hotel_api)
-- =============================================================================
--
--   SET ROLE role_reception;
--   SELECT nom, poste FROM employe;          -- OK
--   SELECT salaire FROM employe;             -- refusé
--   SELECT * FROM v_ca_par_categorie;        -- refusé
--   DELETE FROM client WHERE id_client = 10; -- refusé
--
--   SET ROLE role_menage;
--   CALL terminer_intervention(1);           -- OK
--   SELECT * FROM client;                    -- refusé
-- =============================================================================
