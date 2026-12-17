-- =============================================================================
-- mysql/03_vues_fonctions.sql — Fonctions, vues et procédures, version MySQL
-- Projet « Hôtel » — migration PostgreSQL -> MySQL
-- =============================================================================
--
-- Traduction de sql/03_vues_fonctions.sql. Les règles métier sont les mêmes ;
-- seule l'écriture change. Les différences sont signalées par « PG -> MySQL ».
--
-- DELIMITER : dans le client mysql, « ; » termine une commande. Le corps d'une
-- fonction contient des « ; », donc on change de délimiteur le temps de la
-- définir (DELIMITER $$ … $$), puis on revient à « ; ».
-- =============================================================================

SET NAMES utf8mb4;

-- -----------------------------------------------------------------------------
-- 1. FONCTIONS
-- -----------------------------------------------------------------------------
-- PG -> MySQL : une fonction stockée doit déclarer ce qu'elle fait avec les
-- données (READS SQL DATA ici). Avec la journalisation binaire activée (par
-- défaut en MySQL 8), MySQL refuse sinon de la créer.
--
-- PG -> MySQL : DATEDIFF(fin, debut) remplace la soustraction fin - debut,
-- et « date + INTERVAL 1 DAY » remplace « date + 1 ».

DELIMITER $$

-- montant_sejour(id) : nuits x tarif + prestations.
--   SELECT montant_sejour(3);   -> 760.00
CREATE FUNCTION montant_sejour(p_id_sejour INT)
RETURNS DECIMAL(10,2)
READS SQL DATA
BEGIN
  RETURN (
    SELECT DATEDIFF(s.date_fin, s.date_debut) * cat.tarif_nuit
           + COALESCE((SELECT SUM(co.quantite * p.prix_unitaire)
                         FROM consommer co
                         JOIN prestation p ON p.id_prestation = co.id_prestation
                        WHERE co.id_sejour = s.id_sejour), 0)
      FROM sejour s
      JOIN chambre ch    ON ch.numero = s.numero_chambre
      JOIN categorie cat ON cat.id_categorie = ch.id_categorie
     WHERE s.id_sejour = p_id_sejour
  );
END$$


-- chambre_est_libre(numero, debut, fin) : la chambre est-elle réservable ?
--
-- PG -> MySQL : MySQL n'a pas de fonction qui renvoie une TABLE, donc pas de
-- « SELECT * FROM chambres_libres(d1, d2) ». On découpe en deux :
--   - cette fonction BOOLÉENNE, utilisable dans un WHERE :
--       SELECT numero FROM chambre WHERE chambre_est_libre(numero, d1, d2);
--   - la procédure chambres_libres(d1, d2) plus bas, pour la liste complète.
--
-- Mêmes règles qu'en PostgreSQL : pas en maintenance, aucun séjour non annulé
-- qui chevauche, et un client en retard occupe la chambre jusqu'à demain.
CREATE FUNCTION chambre_est_libre(p_numero INT, p_debut DATE, p_fin DATE)
RETURNS BOOLEAN
READS SQL DATA
BEGIN
  RETURN NOT EXISTS (SELECT 1 FROM chambre
                      WHERE numero = p_numero AND etat = 'maintenance')
     AND NOT EXISTS (
           SELECT 1
             FROM sejour s
            WHERE s.numero_chambre = p_numero
              AND s.statut <> 'annule'
              AND s.date_debut < p_fin
              AND p_debut < CASE
                              WHEN s.statut = 'en_cours' AND s.date_fin < CURRENT_DATE
                              THEN CURRENT_DATE + INTERVAL 1 DAY -- départ en retard
                              ELSE s.date_fin
                            END
         );
END$$


-- employe_menage_disponible(hotel) : employé du ménage le moins chargé.
CREATE FUNCTION employe_menage_disponible(p_id_hotel INT)
RETURNS INT
READS SQL DATA
BEGIN
  RETURN (
    SELECT e.id_employe
      FROM employe e
      LEFT JOIN intervention i
             ON i.id_employe = e.id_employe AND i.statut = 'a_faire'
     WHERE e.id_hotel = p_id_hotel
       AND e.poste IN ('Femme de chambre', 'Valet de chambre')
     GROUP BY e.id_employe
     ORDER BY COUNT(i.id_intervention), e.id_employe
     LIMIT 1
  );
END$$


-- chambres_libres(debut, fin) : la liste des chambres réservables.
-- PG -> MySQL : c'est une PROCÉDURE qui renvoie un jeu de résultats.
-- On l'appelle avec CALL, mais on ne peut pas l'utiliser dans un FROM.
--   CALL chambres_libres(CURRENT_DATE, CURRENT_DATE + INTERVAL 2 DAY);
CREATE PROCEDURE chambres_libres(IN p_debut DATE, IN p_fin DATE)
READS SQL DATA
BEGIN
  SELECT ch.numero, ch.etage, ch.id_hotel, cat.id_categorie,
         cat.libelle AS categorie, cat.tarif_nuit
    FROM chambre ch
    JOIN categorie cat ON cat.id_categorie = ch.id_categorie
   WHERE chambre_est_libre(ch.numero, p_debut, p_fin)
   ORDER BY ch.numero;
END$$

DELIMITER ;


-- -----------------------------------------------------------------------------
-- 2. VUES
-- -----------------------------------------------------------------------------

CREATE VIEW v_facture_sejour AS
SELECT s.id_sejour,
       s.id_client,
       cl.nom,
       cl.prenom,
       s.numero_chambre,
       s.date_debut,
       s.date_fin,
       s.statut,
       DATEDIFF(s.date_fin, s.date_debut)                     AS nb_nuits,
       cat.tarif_nuit,
       DATEDIFF(s.date_fin, s.date_debut) * cat.tarif_nuit    AS montant_nuits,
       COALESCE(pr.montant, 0)                                 AS montant_prestations,
       DATEDIFF(s.date_fin, s.date_debut) * cat.tarif_nuit
         + COALESCE(pr.montant, 0)                             AS total,
       COALESCE(pa.montant, 0)                                 AS deja_paye,
       DATEDIFF(s.date_fin, s.date_debut) * cat.tarif_nuit
         + COALESCE(pr.montant, 0) - COALESCE(pa.montant, 0)  AS reste_a_payer
  FROM sejour s
  JOIN client cl     ON cl.id_client = s.id_client
  JOIN chambre ch    ON ch.numero = s.numero_chambre
  JOIN categorie cat ON cat.id_categorie = ch.id_categorie
  LEFT JOIN (SELECT co.id_sejour, SUM(co.quantite * p.prix_unitaire) AS montant
               FROM consommer co
               JOIN prestation p ON p.id_prestation = co.id_prestation
              GROUP BY co.id_sejour) pr ON pr.id_sejour = s.id_sejour
  LEFT JOIN (SELECT id_sejour, SUM(montant) AS montant
               FROM paiement
              GROUP BY id_sejour) pa ON pa.id_sejour = s.id_sejour;


-- PG -> MySQL : la fonction-table n'existant pas, la vue filtre avec
-- chambre_est_libre() au lieu de faire SELECT * FROM chambres_libres(…).
CREATE VIEW v_chambres_disponibles AS
SELECT ch.numero, ch.etage, ch.id_hotel, cat.id_categorie,
       cat.libelle AS categorie, cat.tarif_nuit
  FROM chambre ch
  JOIN categorie cat ON cat.id_categorie = ch.id_categorie
 WHERE chambre_est_libre(ch.numero, CURRENT_DATE, CURRENT_DATE + INTERVAL 1 DAY);


-- PG -> MySQL : LATERAL existe aussi en MySQL (depuis 8.0.14), avec la même
-- syntaxe. Une comparaison (a = b) renvoie 1 ou 0 : MySQL n'a pas de vrai
-- type booléen, BOOLEAN est un synonyme de TINYINT(1).
CREATE VIEW v_occupation_du_jour AS
SELECT ch.numero,
       ch.etage,
       ch.id_hotel,
       cat.libelle AS categorie,
       ch.etat,
       CASE
         WHEN ch.etat = 'maintenance' THEN 'maintenance'
         WHEN s.id_sejour IS NOT NULL THEN 'occupee'
         WHEN ch.etat = 'sale'        THEN 'sale'
         ELSE 'libre'
       END AS etat_affiche,
       s.id_sejour,
       cl.nom    AS client_nom,
       cl.prenom AS client_prenom,
       s.date_debut,
       s.date_fin,
       (s.date_debut = CURRENT_DATE) AS arrivee_du_jour,
       (s.date_fin   = CURRENT_DATE) AS depart_du_jour
  FROM chambre ch
  JOIN categorie cat ON cat.id_categorie = ch.id_categorie
  LEFT JOIN LATERAL (
         SELECT s.id_sejour, s.id_client, s.date_debut, s.date_fin
           FROM sejour s
          WHERE s.numero_chambre = ch.numero
            AND (
                  (s.statut IN ('reserve', 'en_cours')
                   AND s.date_debut <= CURRENT_DATE AND CURRENT_DATE < s.date_fin)
               OR (s.statut = 'en_cours' AND s.date_fin <= CURRENT_DATE)
                )
          ORDER BY (s.statut = 'en_cours') DESC
          LIMIT 1
       ) s ON TRUE
  LEFT JOIN client cl ON cl.id_client = s.id_client;


CREATE VIEW v_ca_par_categorie AS
SELECT cat.id_categorie,
       cat.libelle                             AS categorie,
       COUNT(f.id_sejour)                      AS nb_sejours,
       COALESCE(SUM(f.nb_nuits), 0)            AS nb_nuits,
       COALESCE(SUM(f.montant_nuits), 0)       AS ca_nuits,
       COALESCE(SUM(f.montant_prestations), 0) AS ca_prestations,
       COALESCE(SUM(f.total), 0)               AS ca_total
  FROM categorie cat
  LEFT JOIN chambre ch ON ch.id_categorie = cat.id_categorie
  LEFT JOIN v_facture_sejour f
         ON f.numero_chambre = ch.numero
        AND f.statut IN ('en_cours', 'termine')
 GROUP BY cat.id_categorie, cat.libelle
 ORDER BY ca_total DESC;


-- -----------------------------------------------------------------------------
-- 3. PROCÉDURES
-- -----------------------------------------------------------------------------
-- PG -> MySQL, trois différences importantes :
--
--   1. TRANSACTION : en PostgreSQL, un CALL tourne dans une transaction et une
--      erreur annule tout. En MySQL, en mode autocommit, chaque instruction est
--      validée aussitôt : une erreur au milieu laisserait la moitié des
--      changements. La procédure ouvre donc sa transaction (START TRANSACTION)
--      et un gestionnaire d'erreur (EXIT HANDLER) fait ROLLBACK puis renvoie
--      l'erreur (RESIGNAL).
--      Attention : START TRANSACTION valide d'abord toute transaction déjà
--      ouverte. Ces procédures ne doivent pas être appelées au milieu d'une
--      transaction de l'appelant.
--
--   2. ERREURS : RAISE EXCEPTION devient SIGNAL SQLSTATE '45000' (code
--      « erreur définie par l'utilisateur »). Le message doit être une
--      variable ou un littéral, d'où le CONCAT préparé dans v_msg.
--
--   3. VARIABLES : pas de %ROWTYPE (une variable « ligne entière ») : on lit
--      chaque colonne dans sa propre variable.
--
-- SQL SECURITY DEFINER : comme SECURITY DEFINER en PG, la procédure tourne
-- avec les droits de son créateur (c'est d'ailleurs la valeur par défaut en
-- MySQL). Pas de search_path à protéger : MySQL n'a pas cette notion.

DELIMITER $$

-- check_in(id) : le client arrive.
CREATE PROCEDURE check_in(IN p_id_sejour INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_statut   VARCHAR(20);
  DECLARE v_debut    DATE;
  DECLARE v_fin      DATE;
  DECLARE v_numero   INT;
  DECLARE v_etat     VARCHAR(15);
  DECLARE v_occupant INT;
  DECLARE v_msg      VARCHAR(255);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT statut, date_debut, date_fin, numero_chambre
    INTO v_statut, v_debut, v_fin, v_numero
    FROM sejour WHERE id_sejour = p_id_sejour FOR UPDATE;

  IF v_statut IS NULL THEN
    SET v_msg = CONCAT('Séjour ', p_id_sejour, ' introuvable');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;
  IF v_statut <> 'reserve' THEN
    SET v_msg = CONCAT('Check-in impossible : le séjour ', p_id_sejour, ' est « ', v_statut, ' »');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;
  IF v_debut > CURRENT_DATE THEN
    SET v_msg = CONCAT('Check-in impossible : le séjour ', p_id_sejour, ' commence le ', v_debut);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;
  IF v_fin <= CURRENT_DATE THEN
    SET v_msg = CONCAT('Check-in impossible : le séjour ', p_id_sejour, ' est déjà fini');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  SELECT etat INTO v_etat FROM chambre WHERE numero = v_numero FOR UPDATE;
  IF v_etat <> 'propre' THEN
    SET v_msg = CONCAT('Check-in impossible : la chambre ', v_numero, ' est « ', v_etat, ' »');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  -- FOR SHARE : lire les dernières données validées, pas la « photo » de la
  -- transaction (REPEATABLE READ, cf. verifier_sejour dans 04_triggers.sql).
  SELECT id_sejour INTO v_occupant
    FROM sejour
   WHERE numero_chambre = v_numero AND statut = 'en_cours'
   LIMIT 1
     FOR SHARE;
  IF v_occupant IS NOT NULL THEN
    SET v_msg = CONCAT('Check-in impossible : la chambre ', v_numero,
                       ' est encore occupée (séjour ', v_occupant, '), faites d''abord son check-out');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  UPDATE sejour SET statut = 'en_cours' WHERE id_sejour = p_id_sejour;

  COMMIT;
END$$


-- check_out(id) : le client part. Mêmes étapes qu'en PostgreSQL.
CREATE PROCEDURE check_out(IN p_id_sejour INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_statut   VARCHAR(20);
  DECLARE v_debut    DATE;
  DECLARE v_fin      DATE;
  DECLARE v_numero   INT;
  DECLARE v_reste    DECIMAL(10,2);
  DECLARE v_id_hotel INT;
  DECLARE v_employe  INT;
  DECLARE v_msg      VARCHAR(255);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  -- 1. Le séjour
  SELECT statut, date_debut, date_fin, numero_chambre
    INTO v_statut, v_debut, v_fin, v_numero
    FROM sejour WHERE id_sejour = p_id_sejour FOR UPDATE;

  IF v_statut IS NULL THEN
    SET v_msg = CONCAT('Séjour ', p_id_sejour, ' introuvable');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;
  IF v_statut <> 'en_cours' THEN
    SET v_msg = CONCAT('Check-out impossible : le séjour ', p_id_sejour, ' est « ', v_statut, ' »');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  -- Départ anticipé : facture recalculée sur les nuits passées.
  IF v_fin > CURRENT_DATE THEN
    UPDATE sejour
       SET date_fin = GREATEST(CURRENT_DATE, v_debut + INTERVAL 1 DAY)
     WHERE id_sejour = p_id_sejour;
  END IF;

  -- 2. Tout est payé ?
  SELECT reste_a_payer INTO v_reste FROM v_facture_sejour WHERE id_sejour = p_id_sejour;
  IF v_reste > 0 THEN
    SET v_msg = CONCAT('Check-out impossible : il reste ', v_reste, ' € à payer sur le séjour ', p_id_sejour);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  -- 3. Séjour terminé
  UPDATE sejour SET statut = 'termine' WHERE id_sejour = p_id_sejour;

  -- 4. Chambre sale (sauf si elle est en maintenance)
  UPDATE chambre SET etat = 'sale' WHERE numero = v_numero AND etat <> 'maintenance';
  SELECT id_hotel INTO v_id_hotel FROM chambre WHERE numero = v_numero;

  -- 5. Ménage
  SET v_employe = employe_menage_disponible(v_id_hotel);
  IF v_employe IS NULL THEN
    SET v_msg = CONCAT('Check-out impossible : aucun employé de ménage dans l''hôtel ', v_id_hotel);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  INSERT INTO intervention (numero_chambre, id_employe, type)
  VALUES (v_numero, v_employe, 'menage');

  COMMIT;
END$$


-- terminer_intervention(id) : un employé valide son intervention.
--
-- PG -> MySQL : en PostgreSQL, le trigger de fin d'intervention crée lui-même
-- le ménage après une maintenance (INSERT INTO intervention). MySQL interdit
-- à un trigger de modifier la table qui l'a déclenché (erreur 1442). Le
-- trigger (04_triggers.sql) garde le changement d'état de la chambre, et cette
-- procédure ajoute le ménage. L'appli doit donc appeler
-- CALL terminer_intervention(id), et non faire l'UPDATE elle-même.
CREATE PROCEDURE terminer_intervention(IN p_id_intervention INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_numero   INT;
  DECLARE v_type     VARCHAR(15);
  DECLARE v_statut   VARCHAR(10);
  DECLARE v_etat     VARCHAR(15);
  DECLARE v_id_hotel INT;
  DECLARE v_employe  INT;
  DECLARE v_msg      VARCHAR(255);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT numero_chambre, type, statut INTO v_numero, v_type, v_statut
    FROM intervention WHERE id_intervention = p_id_intervention FOR UPDATE;

  IF v_statut IS NULL THEN
    SET v_msg = CONCAT('Intervention ', p_id_intervention, ' introuvable');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;
  IF v_statut <> 'a_faire' THEN
    SET v_msg = CONCAT('L''intervention ', p_id_intervention, ' est déjà terminée');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
  END IF;

  -- Le trigger intervention_terminee met à jour l'état de la chambre.
  UPDATE intervention SET statut = 'terminee' WHERE id_intervention = p_id_intervention;

  -- Fin de maintenance : si la chambre en est sortie (elle est maintenant
  -- « sale ») et qu'aucun ménage n'est prévu, on en crée un.
  IF v_type = 'maintenance' THEN
    SELECT etat, id_hotel INTO v_etat, v_id_hotel FROM chambre WHERE numero = v_numero;
    IF v_etat = 'sale'
       AND NOT EXISTS (SELECT 1 FROM intervention
                        WHERE numero_chambre = v_numero AND statut = 'a_faire') THEN
      SET v_employe = employe_menage_disponible(v_id_hotel);
      IF v_employe IS NOT NULL THEN
        INSERT INTO intervention (numero_chambre, id_employe, type)
        VALUES (v_numero, v_employe, 'menage');
      END IF;
    END IF;
  END IF;

  COMMIT;
END$$

DELIMITER ;
