-- =============================================================================
-- 03_vues_fonctions.sql — Fonctions, vues et procédures
-- Projet « Hôtel » — application de réception
-- =============================================================================
--
-- À exécuter APRÈS 01_schema.sql (02_seed.sql n'est pas obligatoire).
--
-- Ordre du fichier : les fonctions d'abord, car certaines vues les utilisent.
--   1. Fonctions   : montant_sejour(), chambres_libres(),
--                    employe_menage_disponible()
--   2. Vues        : v_facture_sejour, v_chambres_disponibles,
--                    v_occupation_du_jour, v_ca_par_categorie
--   3. Procédures  : check_in(), check_out()
--
-- Rappel fonction / procédure (PostgreSQL) :
--   - une FONCTION renvoie une valeur ; on l'appelle dans un SELECT ;
--   - une PROCÉDURE ne renvoie rien ; on l'appelle avec CALL.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. FONCTIONS
-- -----------------------------------------------------------------------------

-- montant_sejour(id) : total dû pour un séjour = nuits x tarif + prestations.
-- Fonction SCALAIRE : elle renvoie une seule valeur.
-- Renvoie NULL si le séjour n'existe pas.
--
--   SELECT montant_sejour(3);   -> 760.00
CREATE FUNCTION montant_sejour(p_id_sejour INT)
RETURNS NUMERIC(10,2)
LANGUAGE sql
STABLE -- ne modifie rien et donne le même résultat dans une même requête
AS $$
  SELECT (s.date_fin - s.date_debut) * cat.tarif_nuit
         + COALESCE((SELECT SUM(co.quantite * p.prix_unitaire)
                       FROM consommer co
                       JOIN prestation p ON p.id_prestation = co.id_prestation
                      WHERE co.id_sejour = s.id_sejour), 0)
    FROM sejour s
    JOIN chambre ch  ON ch.numero = s.numero_chambre
    JOIN categorie cat ON cat.id_categorie = ch.id_categorie
   WHERE s.id_sejour = p_id_sejour;
$$;


-- chambres_libres(debut, fin) : chambres réservables sur une période.
-- Fonction qui renvoie une TABLE : on l'utilise comme une table dans le FROM.
--
-- Une chambre est libre si :
--   - elle n'est pas en maintenance ;
--   - aucun séjour non annulé ne la chevauche.
-- Deux périodes [a, b[ et [c, d[ se chevauchent si a < d ET c < b.
-- (Le jour de départ d'un client peut être le jour d'arrivée du suivant.)
--
-- Départ en retard : un séjour 'en_cours' dont la date de fin est passée
-- (check-out pas encore fait) occupe toujours la chambre. On considère qu'il
-- se termine au plus tôt demain : la chambre n'est pas proposée ce soir.
--
--   SELECT * FROM chambres_libres(CURRENT_DATE, CURRENT_DATE + 2);
CREATE FUNCTION chambres_libres(p_debut DATE, p_fin DATE)
RETURNS TABLE (
  numero INT,
  etage SMALLINT,
  id_hotel INT,
  id_categorie INT,
  categorie VARCHAR(50),
  tarif_nuit NUMERIC(10,2)
)
LANGUAGE sql
STABLE
AS $$
  SELECT ch.numero, ch.etage, ch.id_hotel, cat.id_categorie, cat.libelle, cat.tarif_nuit
    FROM chambre ch
    JOIN categorie cat ON cat.id_categorie = ch.id_categorie
   WHERE ch.etat <> 'maintenance'
     AND NOT EXISTS (
           SELECT 1
             FROM sejour s
            WHERE s.numero_chambre = ch.numero
              AND s.statut <> 'annule'
              AND s.date_debut < p_fin
              AND p_debut < CASE
                              WHEN s.statut = 'en_cours' AND s.date_fin < CURRENT_DATE
                              THEN CURRENT_DATE + 1 -- départ en retard
                              ELSE s.date_fin
                            END
         )
   ORDER BY ch.numero;
$$;


-- employe_menage_disponible(hotel) : la femme ou le valet de chambre de
-- l'hôtel qui a le moins d'interventions à faire (à égalité, le plus petit id).
-- Renvoie NULL si l'hôtel n'a personne au ménage.
-- Utilisée par check_out() et par le trigger de fin de maintenance.
--
--   SELECT employe_menage_disponible(1);
CREATE FUNCTION employe_menage_disponible(p_id_hotel INT)
RETURNS INT
LANGUAGE sql
STABLE
AS $$
  SELECT e.id_employe
    FROM employe e
    LEFT JOIN intervention i
           ON i.id_employe = e.id_employe AND i.statut = 'a_faire'
   WHERE e.id_hotel = p_id_hotel
     AND e.poste IN ('Femme de chambre', 'Valet de chambre')
   GROUP BY e.id_employe
   ORDER BY COUNT(i.id_intervention), e.id_employe
   LIMIT 1;
$$;


-- -----------------------------------------------------------------------------
-- 2. VUES
-- -----------------------------------------------------------------------------
-- Une vue est une requête enregistrée sous un nom : on la lit comme une table,
-- mais elle ne stocke rien, elle est recalculée à chaque lecture.

-- Facture d'un séjour : nuits + prestations − paiements = reste à payer.
-- Sert à la note du check-out et à la procédure check_out().
CREATE VIEW v_facture_sejour AS
SELECT s.id_sejour,
       s.id_client,
       cl.nom,
       cl.prenom,
       s.numero_chambre,
       s.date_debut,
       s.date_fin,
       s.statut,
       s.date_fin - s.date_debut                          AS nb_nuits,
       cat.tarif_nuit,
       (s.date_fin - s.date_debut) * cat.tarif_nuit       AS montant_nuits,
       COALESCE(pr.montant, 0)                             AS montant_prestations,
       (s.date_fin - s.date_debut) * cat.tarif_nuit
         + COALESCE(pr.montant, 0)                         AS total,
       COALESCE(pa.montant, 0)                             AS deja_paye,
       (s.date_fin - s.date_debut) * cat.tarif_nuit
         + COALESCE(pr.montant, 0) - COALESCE(pa.montant, 0) AS reste_a_payer
  FROM sejour s
  JOIN client cl     ON cl.id_client = s.id_client
  JOIN chambre ch    ON ch.numero = s.numero_chambre
  JOIN categorie cat ON cat.id_categorie = ch.id_categorie
  -- Les totaux sont calculés AVANT la jointure (sous-requêtes groupées).
  -- Joindre consommer et paiement directement multiplierait les lignes :
  -- 2 prestations x 2 paiements = 4 lignes, et les sommes seraient doublées.
  LEFT JOIN (SELECT co.id_sejour, SUM(co.quantite * p.prix_unitaire) AS montant
               FROM consommer co
               JOIN prestation p ON p.id_prestation = co.id_prestation
              GROUP BY co.id_sejour) pr ON pr.id_sejour = s.id_sejour
  LEFT JOIN (SELECT id_sejour, SUM(montant) AS montant
               FROM paiement
              GROUP BY id_sejour) pa ON pa.id_sejour = s.id_sejour;


-- Chambres libres pour la nuit qui vient (aujourd'hui -> demain).
-- Simple raccourci vers la fonction, pratique pour le tableau de bord.
CREATE VIEW v_chambres_disponibles AS
SELECT *
  FROM chambres_libres(CURRENT_DATE, CURRENT_DATE + 1);


-- Plan des chambres du jour : une ligne par chambre avec son état d'affichage.
-- Sert au tableau de bord (une couleur par état) et à l'encadré
-- « arrivées / départs du jour ».
--
-- etat_affiche, par ordre de priorité :
--   maintenance > occupee > sale > libre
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
  -- Séjour qui occupe la chambre aujourd'hui. On garde aussi le client qui
  -- part aujourd'hui, ou qui aurait dû partir avant (départ en retard), tant
  -- que son check-out n'est pas fait ('en_cours').
  -- S'il y a à la fois un départ et une arrivée le même jour, on affiche
  -- celui qui est dans la chambre (en_cours) : d'où le LATERAL … LIMIT 1,
  -- qui garantit une seule ligne par chambre.
  LEFT JOIN LATERAL (
         SELECT *
           FROM sejour s
          WHERE s.numero_chambre = ch.numero
            AND (
                  (s.statut IN ('reserve', 'en_cours')
                   AND s.date_debut <= CURRENT_DATE AND CURRENT_DATE < s.date_fin)
               OR (s.statut = 'en_cours' AND s.date_fin <= CURRENT_DATE)
                )
          ORDER BY (s.statut = 'en_cours') DESC
          LIMIT 1
       ) s ON true
  LEFT JOIN client cl ON cl.id_client = s.id_client;


-- Chiffre d'affaires par catégorie de chambre (page Direction).
-- On compte les séjours commencés (en cours ou terminés) : une réservation
-- future ou annulée n'est pas encore du chiffre d'affaires.
-- LEFT JOIN depuis categorie : une catégorie sans séjour apparaît avec 0.
CREATE VIEW v_ca_par_categorie AS
SELECT cat.id_categorie,
       cat.libelle                     AS categorie,
       COUNT(f.id_sejour)              AS nb_sejours,
       COALESCE(SUM(f.nb_nuits), 0)    AS nb_nuits,
       COALESCE(SUM(f.montant_nuits), 0)       AS ca_nuits,
       COALESCE(SUM(f.montant_prestations), 0) AS ca_prestations,
       COALESCE(SUM(f.total), 0)       AS ca_total
  FROM categorie cat
  LEFT JOIN chambre ch ON ch.id_categorie = cat.id_categorie
  LEFT JOIN v_facture_sejour f
         ON f.numero_chambre = ch.numero
        AND f.statut IN ('en_cours', 'termine')
 GROUP BY cat.id_categorie, cat.libelle
 ORDER BY ca_total DESC;


-- -----------------------------------------------------------------------------
-- 3. PROCÉDURES (check-in et check-out)
-- -----------------------------------------------------------------------------
-- TRANSACTION : un CALL s'exécute dans une transaction. Si une étape lève une
-- erreur (RAISE EXCEPTION), TOUT ce que la procédure a déjà modifié est annulé :
-- on ne peut pas se retrouver avec un séjour « terminé » et une chambre
-- restée « propre », par exemple.
--
-- SECURITY DEFINER : la procédure s'exécute avec les droits de son
-- PROPRIÉTAIRE, pas de celui qui l'appelle. La réception peut donc faire un
-- check-out (qui modifie chambre et intervention) sans avoir elle-même le
-- droit de modifier ces tables. SET search_path empêche un appelant de
-- détourner la procédure avec ses propres tables du même nom.
--
-- FOR UPDATE verrouille la ligne lue jusqu'à la fin de la transaction : deux
-- réceptionnistes ne peuvent pas faire le check-out du même séjour en même temps.

-- check_in(id) : le client arrive.
--   - le séjour doit être 'reserve' et commencer aujourd'hui (ou avant) ;
--   - la chambre doit être propre ;
--   - personne ne doit encore l'occuper : le jour d'un départ, le client
--     suivant attend que le check-out du précédent soit fait.
--
--   CALL check_in(13);
CREATE PROCEDURE check_in(p_id_sejour INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sejour   sejour%ROWTYPE;
  v_etat     chambre.etat%TYPE;
  v_occupant INT;
BEGIN
  SELECT * INTO v_sejour FROM sejour WHERE id_sejour = p_id_sejour FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Séjour % introuvable', p_id_sejour;
  END IF;
  IF v_sejour.statut <> 'reserve' THEN
    RAISE EXCEPTION 'Check-in impossible : le séjour % est « % »', p_id_sejour, v_sejour.statut;
  END IF;
  IF v_sejour.date_debut > CURRENT_DATE THEN
    RAISE EXCEPTION 'Check-in impossible : le séjour % commence le %', p_id_sejour, v_sejour.date_debut;
  END IF;
  IF v_sejour.date_fin <= CURRENT_DATE THEN
    RAISE EXCEPTION 'Check-in impossible : le séjour % est déjà fini', p_id_sejour;
  END IF;

  SELECT etat INTO v_etat FROM chambre WHERE numero = v_sejour.numero_chambre FOR UPDATE;
  IF v_etat <> 'propre' THEN
    RAISE EXCEPTION 'Check-in impossible : la chambre % est « % »', v_sejour.numero_chambre, v_etat;
  END IF;

  -- Le trigger anti-chevauchement ne suffit pas ici : le séjour qui part
  -- aujourd'hui finit le jour où celui-ci commence, ce n'est donc pas un
  -- chevauchement de dates. C'est le check-out qui libère la chambre.
  -- (Le verrou FOR UPDATE posé sur la chambre juste au-dessus empêche un
  -- check-in simultané dans la même chambre.)
  SELECT id_sejour INTO v_occupant
    FROM sejour
   WHERE numero_chambre = v_sejour.numero_chambre
     AND statut = 'en_cours'
   LIMIT 1;
  IF v_occupant IS NOT NULL THEN
    RAISE EXCEPTION 'Check-in impossible : la chambre % est encore occupée (séjour %), faites d''abord son check-out',
      v_sejour.numero_chambre, v_occupant;
  END IF;

  UPDATE sejour SET statut = 'en_cours' WHERE id_sejour = p_id_sejour;
END;
$$;


-- check_out(id) : le client part.
--   1. le séjour doit être 'en_cours' ;
--      départ anticipé : la date de fin est ramenée à aujourd'hui (au plus
--      tôt le lendemain de l'arrivée, à cause du CHECK date_fin > date_debut).
--      La chambre est ainsi libérée pour les nuits suivantes, et seules les
--      nuits passées sont facturées ;
--   2. tout doit être payé (v_facture_sejour.reste_a_payer = 0) ;
--   3. le séjour passe à 'termine' ;
--   4. la chambre passe à 'sale' (sauf si elle est en maintenance) ;
--   5. une intervention de ménage est créée, confiée à la femme ou au valet
--      de chambre de l'hôtel qui a le moins d'interventions à faire.
--
--   CALL check_out(12);
CREATE PROCEDURE check_out(p_id_sejour INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sejour   sejour%ROWTYPE;
  v_reste    NUMERIC(10,2);
  v_id_hotel INT;
  v_employe  INT;
BEGIN
  -- 1. Le séjour
  SELECT * INTO v_sejour FROM sejour WHERE id_sejour = p_id_sejour FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Séjour % introuvable', p_id_sejour;
  END IF;
  IF v_sejour.statut <> 'en_cours' THEN
    RAISE EXCEPTION 'Check-out impossible : le séjour % est « % »', p_id_sejour, v_sejour.statut;
  END IF;

  -- Départ anticipé. Fait AVANT le contrôle du paiement : la facture est
  -- recalculée sur les nuits réellement passées. Si une erreur survient plus
  -- loin, ce changement est annulé avec le reste.
  IF v_sejour.date_fin > CURRENT_DATE THEN
    UPDATE sejour
       SET date_fin = GREATEST(CURRENT_DATE, v_sejour.date_debut + 1)
     WHERE id_sejour = p_id_sejour;
  END IF;

  -- 2. Tout est payé ?
  SELECT reste_a_payer INTO v_reste FROM v_facture_sejour WHERE id_sejour = p_id_sejour;
  IF v_reste > 0 THEN
    RAISE EXCEPTION 'Check-out impossible : il reste % € à payer sur le séjour %', v_reste, p_id_sejour;
  END IF;

  -- 3. Séjour terminé
  UPDATE sejour SET statut = 'termine' WHERE id_sejour = p_id_sejour;

  -- 4. Chambre sale. Une chambre en maintenance le reste : c'est la fin de
  -- la maintenance qui la remettra à 'sale' ou 'propre' (cf. 04_triggers.sql).
  UPDATE chambre SET etat = 'sale'
   WHERE numero = v_sejour.numero_chambre AND etat <> 'maintenance';

  SELECT id_hotel INTO v_id_hotel FROM chambre WHERE numero = v_sejour.numero_chambre;

  -- 5. Ménage : l'employé du ménage le moins chargé de cet hôtel
  v_employe := employe_menage_disponible(v_id_hotel);

  IF v_employe IS NULL THEN
    -- Fait aussi échouer les étapes 3 et 4 : tout est annulé.
    RAISE EXCEPTION 'Check-out impossible : aucun employé de ménage dans l''hôtel %', v_id_hotel;
  END IF;

  INSERT INTO intervention (numero_chambre, id_employe, type)
  VALUES (v_sejour.numero_chambre, v_employe, 'menage');
END;
$$;


-- =============================================================================
-- VÉRIFICATIONS (à lancer à la main, sur la base du seed)
-- =============================================================================
--
--   SELECT montant_sejour(3);                                   -> 760.00
--   SELECT * FROM chambres_libres(CURRENT_DATE, CURRENT_DATE + 2);
--   SELECT id_sejour, total, deja_paye, reste_a_payer FROM v_facture_sejour;
--   SELECT etat_affiche, COUNT(*) FROM v_occupation_du_jour GROUP BY 1;
--   SELECT * FROM v_ca_par_categorie;
--
--   CALL check_out(12);   -- accepté : séjour soldé
--   CALL check_out(8);    -- refusé  : il reste à payer
--   CALL check_in(14);    -- accepté : arrivée du jour, chambre propre
--   CALL check_in(15);    -- refusé  : le séjour commence dans 5 jours
-- =============================================================================
