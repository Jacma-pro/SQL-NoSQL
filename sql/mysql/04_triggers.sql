-- =============================================================================
-- mysql/04_triggers.sql — Triggers, version MySQL
-- Projet « Hôtel » — migration PostgreSQL -> MySQL
-- =============================================================================
--
-- PG -> MySQL, ce qui change pour les triggers :
--   - pas de « fonction trigger » séparée : le code est écrit dans le trigger ;
--   - un trigger = UN seul événement : INSERT OR UPDATE devient deux triggers,
--     qui appellent la même procédure pour ne pas dupliquer la règle ;
--   - pas de UPDATE OF colonnes ni de WHEN : on teste dans le corps (IF) ;
--   - pas de TG_OP : on sait déjà si c'est un INSERT ou un UPDATE ;
--   - un trigger ne peut pas modifier la table qui l'a déclenché (erreur 1442),
--     d'où la procédure terminer_intervention() dans 03_vues_fonctions.sql.
--
-- Ce fichier est joué APRÈS l'import des données (comme pg_dump, qui crée les
-- triggers après les données) : les séjours passés, par exemple dans la 301
-- aujourd'hui en maintenance, ne doivent pas être revérifiés.
-- =============================================================================

SET NAMES utf8mb4;

DELIMITER $$

-- -----------------------------------------------------------------------------
-- 1. Refuser deux séjours qui se chevauchent, ou un séjour en maintenance
-- -----------------------------------------------------------------------------
-- Procédure partagée par les deux triggers (INSERT et UPDATE).
-- p_nouvelle_chambre : vrai pour un INSERT ou un changement de chambre ; c'est
-- seulement dans ce cas qu'on refuse une chambre en maintenance.
CREATE PROCEDURE verifier_sejour(
  IN p_id_sejour INT,
  IN p_numero INT,
  IN p_debut DATE,
  IN p_fin DATE,
  IN p_statut VARCHAR(20),
  IN p_nouvelle_chambre BOOLEAN
)
BEGIN
  DECLARE v_etat  VARCHAR(15);
  DECLARE v_autre INT;
  DECLARE v_msg   VARCHAR(255);

  -- Un séjour annulé libère la chambre : rien à vérifier.
  IF p_statut <> 'annule' THEN
    -- Verrou sur la chambre : deux réservations simultanées passent l'une
    -- après l'autre (même raisonnement qu'en PostgreSQL).
    SELECT etat INTO v_etat FROM chambre WHERE numero = p_numero FOR UPDATE;

    IF v_etat = 'maintenance' AND p_nouvelle_chambre THEN
      SET v_msg = CONCAT('La chambre ', p_numero, ' est en maintenance');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;

    SELECT s.id_sejour INTO v_autre
      FROM sejour s
     WHERE s.numero_chambre = p_numero
       AND s.id_sejour <> p_id_sejour
       AND s.statut <> 'annule'
       AND s.date_debut < p_fin
       AND p_debut < CASE
                       WHEN s.statut = 'en_cours' AND s.date_fin < CURRENT_DATE
                       THEN CURRENT_DATE + INTERVAL 1 DAY
                       ELSE s.date_fin
                     END
     LIMIT 1
     -- PG -> MySQL : FOR SHARE est indispensable ici. MySQL est en
     -- REPEATABLE READ : une lecture ordinaire lit la « photo » prise à la
     -- première lecture de la transaction (la recherche d'une chambre libre),
     -- AVANT l'attente sur le verrou ci-dessus. Elle ne verrait donc pas la
     -- réservation que l'autre transaction vient de valider. Une lecture
     -- verrouillante lit, elle, les dernières données validées.
     -- PostgreSQL est en READ COMMITTED : chaque requête voit les données à jour.
       FOR SHARE;

    IF v_autre IS NOT NULL THEN
      SET v_msg = CONCAT('La chambre ', p_numero, ' est déjà réservée sur cette période (séjour ', v_autre, ')');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;
  END IF;
END$$

-- En BEFORE INSERT, NEW.id_sejour vaut 0 tant que l'AUTO_INCREMENT n'a pas
-- donné l'id : la comparaison « id_sejour <> 0 » ne gêne donc pas.
CREATE TRIGGER sejour_chevauchement_insert
BEFORE INSERT ON sejour
FOR EACH ROW
BEGIN
  CALL verifier_sejour(NEW.id_sejour, NEW.numero_chambre, NEW.date_debut,
                       NEW.date_fin, NEW.statut, TRUE);
END$$

-- Équivalent de « UPDATE OF numero_chambre, date_debut, date_fin, statut » :
-- on ne vérifie que si l'une de ces colonnes change. <=> est l'égalité qui
-- traite NULL comme une valeur (NULL <=> NULL vaut vrai).
CREATE TRIGGER sejour_chevauchement_update
BEFORE UPDATE ON sejour
FOR EACH ROW
BEGIN
  IF NOT (NEW.numero_chambre <=> OLD.numero_chambre
          AND NEW.date_debut <=> OLD.date_debut
          AND NEW.date_fin   <=> OLD.date_fin
          AND NEW.statut     <=> OLD.statut) THEN
    CALL verifier_sejour(NEW.id_sejour, NEW.numero_chambre, NEW.date_debut,
                         NEW.date_fin, NEW.statut,
                         NEW.numero_chambre <> OLD.numero_chambre);
  END IF;
END$$


-- -----------------------------------------------------------------------------
-- 2. Un employé n'est pas son propre responsable
-- -----------------------------------------------------------------------------
-- PG -> MySQL : en PostgreSQL, c'est un CHECK (id_responsable <> id_employe).
-- MySQL refuse un CHECK sur une colonne AUTO_INCREMENT : on passe par des
-- triggers. À l'INSERT, l'id vaut 0 s'il n'est pas fourni : rien à comparer.

CREATE TRIGGER employe_responsable_insert
BEFORE INSERT ON employe
FOR EACH ROW
BEGIN
  IF NEW.id_employe <> 0 AND NEW.id_responsable = NEW.id_employe THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Un employé ne peut pas être son propre responsable';
  END IF;
END$$

CREATE TRIGGER employe_responsable_update
BEFORE UPDATE ON employe
FOR EACH ROW
BEGIN
  IF NEW.id_responsable = NEW.id_employe THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Un employé ne peut pas être son propre responsable';
  END IF;
END$$


-- -----------------------------------------------------------------------------
-- 3. État de la chambre quand une intervention est terminée
-- -----------------------------------------------------------------------------
-- Mêmes transitions qu'en PostgreSQL :
--   ménage terminé      : sale -> propre (une chambre en maintenance le reste)
--   maintenance terminée : maintenance -> sale
-- La création du ménage après une maintenance est faite par la procédure
-- terminer_intervention() : un trigger sur intervention ne peut pas insérer
-- dans intervention (erreur 1442). Lire la table, en revanche, est permis.

CREATE TRIGGER intervention_terminee
AFTER UPDATE ON intervention
FOR EACH ROW
BEGIN
  IF OLD.statut = 'a_faire' AND NEW.statut = 'terminee'
     AND NOT EXISTS (SELECT 1 FROM intervention
                      WHERE numero_chambre = NEW.numero_chambre
                        AND type = NEW.type
                        AND statut = 'a_faire') THEN
    IF NEW.type = 'menage' THEN
      UPDATE chambre SET etat = 'propre'
       WHERE numero = NEW.numero_chambre AND etat = 'sale';
    ELSE
      UPDATE chambre SET etat = 'sale'
       WHERE numero = NEW.numero_chambre AND etat = 'maintenance';
    END IF;
  END IF;
END$$

DELIMITER ;
