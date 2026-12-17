-- =============================================================================
-- 05_roles.sql — Droits par profil
-- Projet « Hôtel » — application de réception
-- =============================================================================
--
-- À exécuter APRÈS 01, 03 et 04 (les tables, vues et procédures doivent exister).
--
-- Trois profils métier, un rôle SQL chacun :
--
--   | Rôle            | Lit                                | Modifie                          |
--   |-----------------|------------------------------------|----------------------------------|
--   | role_reception  | tout sauf salaires et CA           | clients, séjours, conso, paiements |
--   | role_direction  | tout (salaires et CA compris)      | rien                             |
--   | role_menage     | chambres, catégories, interventions | état des chambres, statut des interventions |
--
-- Ce sont des rôles « groupes » (NOLOGIN) : personne ne s'y connecte
-- directement. L'API se connecte avec hotel_api (docker/postgres/10_role_api.sh)
-- puis fait SET ROLE role_reception (ou direction, ou menage) selon le profil
-- choisi au lancement de l'appli.
--
-- Principe du moindre privilège : on part de « aucun droit » et on n'accorde
-- que ce dont chaque profil a besoin.
-- =============================================================================

CREATE ROLE role_reception NOLOGIN;
CREATE ROLE role_direction NOLOGIN;
CREATE ROLE role_menage    NOLOGIN;

GRANT USAGE ON SCHEMA public TO role_reception, role_direction, role_menage;


-- -----------------------------------------------------------------------------
-- 0. Fonctions et procédures : on retire le droit par défaut
-- -----------------------------------------------------------------------------
-- PostgreSQL donne EXECUTE à PUBLIC (= tout le monde) sur chaque fonction.
-- check_in et check_out sont SECURITY DEFINER (elles tournent avec les droits
-- du propriétaire) : les laisser ouvertes à tous serait une faille.

REVOKE EXECUTE ON ALL FUNCTIONS  IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL PROCEDURES IN SCHEMA public FROM PUBLIC;


-- -----------------------------------------------------------------------------
-- 1. RÉCEPTION
-- -----------------------------------------------------------------------------

-- Lecture du référentiel
GRANT SELECT ON hotel, categorie, chambre, prestation, intervention TO role_reception;

-- Employés : lecture SANS la colonne salaire (droit par colonne).
-- Un SELECT * sur employe sera refusé ; il faut lister les colonnes.
GRANT SELECT (id_employe, nom, prenom, poste, id_hotel, id_responsable)
  ON employe TO role_reception;

-- Clients : pas de DELETE, la suppression est logique (UPDATE supprime_le).
GRANT SELECT, INSERT, UPDATE ON client TO role_reception;

-- Séjours, consommations, paiements : saisie courante de la réception.
-- Pas de DELETE non plus : un séjour s'annule (statut 'annule').
GRANT SELECT, INSERT, UPDATE ON sejour, consommer, paiement TO role_reception;

-- Les INSERT avec un id auto-généré n'ont pas besoin de droit sur la séquence
-- avec GENERATED … AS IDENTITY (contrairement à SERIAL).

-- Vues utiles à l'accueil (pas v_ca_par_categorie : c'est pour la direction)
GRANT SELECT ON v_facture_sejour, v_chambres_disponibles, v_occupation_du_jour
  TO role_reception;

-- Une vue s'exécute avec les droits de son propriétaire : la réception lit
-- v_facture_sejour sans avoir de droit sur les colonnes cachées des tables.
-- En revanche, les fonctions appelées DANS une vue sont vérifiées pour
-- l'utilisateur : v_chambres_disponibles demande donc EXECUTE sur chambres_libres.
GRANT EXECUTE ON FUNCTION montant_sejour(INT), chambres_libres(DATE, DATE)
  TO role_reception;
GRANT EXECUTE ON PROCEDURE check_in(INT), check_out(INT) TO role_reception;


-- -----------------------------------------------------------------------------
-- 2. DIRECTION
-- -----------------------------------------------------------------------------
-- Lecture de tout (tables et vues), mais aucune écriture.

GRANT SELECT ON ALL TABLES IN SCHEMA public TO role_direction;
GRANT EXECUTE ON FUNCTION montant_sejour(INT), chambres_libres(DATE, DATE)
  TO role_direction;


-- -----------------------------------------------------------------------------
-- 3. MÉNAGE (appli mobile)
-- -----------------------------------------------------------------------------
-- Ne voit ni les clients, ni les séjours, ni les paiements.

GRANT SELECT ON chambre, categorie, intervention TO role_menage;

-- Droits par colonne : seul l'état de la chambre et le statut de
-- l'intervention sont modifiables. Un UPDATE chambre SET id_categorie = …
-- sera refusé.
GRANT UPDATE (etat)   ON chambre      TO role_menage;
GRANT UPDATE (statut) ON intervention TO role_menage;

-- Liste des employés pour afficher « qui fait quoi », sans les salaires.
GRANT SELECT (id_employe, nom, prenom, poste, id_hotel)
  ON employe TO role_menage;


-- =============================================================================
-- VÉRIFICATIONS (en super-utilisateur)
-- =============================================================================
--
-- SET ROLE permet de « devenir » un rôle pour tester ses droits ;
-- RESET ROLE revient au rôle de départ.
--
--   SET ROLE role_reception;
--   SELECT nom, poste FROM employe;          -- OK
--   SELECT salaire FROM employe;             -- refusé : pas le droit sur la colonne
--   SELECT * FROM v_ca_par_categorie;        -- refusé
--   DELETE FROM client WHERE id_client = 10; -- refusé : soft delete uniquement
--   RESET ROLE;
--
--   SET ROLE role_menage;
--   UPDATE chambre SET etat = 'propre' WHERE numero = 102;      -- OK
--   UPDATE chambre SET id_categorie = 4 WHERE numero = 102;     -- refusé
--   SELECT * FROM client;                                       -- refusé
--   RESET ROLE;
-- =============================================================================
