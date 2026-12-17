-- =============================================================================
-- 04_triggers.sql — Triggers
-- Projet « Hôtel » — application de réception
-- =============================================================================
--
-- À exécuter APRÈS 01_schema.sql.
--
-- Un trigger = une fonction que PostgreSQL appelle TOUT SEUL quand une ligne
-- est insérée, modifiée ou supprimée. La règle est donc appliquée quelle que
-- soit l'origine de la requête (API, psql, script…), sans pouvoir l'oublier.
--
-- Dans la fonction :
--   - NEW = la ligne telle qu'elle va être écrite ;
--   - OLD = la ligne avant modification (en UPDATE et DELETE) ;
--   - BEFORE … RETURN NEW : on peut encore refuser (RAISE EXCEPTION) ;
--   - AFTER  … RETURN NULL : la ligne est écrite, on agit sur d'autres tables.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Refuser deux séjours qui se chevauchent sur la même chambre
-- -----------------------------------------------------------------------------
-- Une contrainte CHECK ne peut regarder QUE la ligne en cours, pas les autres
-- lignes de la table : il faut donc un trigger.
--
-- Concurrence : deux réceptionnistes réservent la 103 au même instant. Chacune
-- vérifie, ne voit pas l'autre réservation (pas encore validée), et les deux
-- passent. Pour l'éviter, on verrouille la ligne de la chambre (FOR UPDATE) :
-- la seconde réservation attend que la première soit validée, puis la voit.
--
-- SECURITY DEFINER : le verrou FOR UPDATE demande le droit UPDATE sur chambre,
-- que la réception n'a pas (cf. 05_roles.sql). La fonction s'exécute donc avec
-- les droits de son propriétaire.

CREATE FUNCTION trg_sejour_chevauchement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_autre INT;
  v_etat  chambre.etat%TYPE;
BEGIN
  -- Un séjour annulé libère la chambre : rien à vérifier.
  IF NEW.statut = 'annule' THEN
    RETURN NEW;
  END IF;

  SELECT etat INTO v_etat FROM chambre WHERE numero = NEW.numero_chambre FOR UPDATE;

  -- Chambre en maintenance : on ne peut pas y créer de réservation, ni y
  -- déplacer un séjour. Seulement à l'INSERT ou au changement de chambre :
  -- un client déjà dans une chambre qui passe en maintenance doit pouvoir
  -- faire son check-out, et un séjour à venir pouvoir être annulé.
  IF v_etat = 'maintenance'
     AND (TG_OP = 'INSERT' OR NEW.numero_chambre <> OLD.numero_chambre) THEN
    RAISE EXCEPTION 'La chambre % est en maintenance', NEW.numero_chambre;
  END IF;

  SELECT s.id_sejour INTO v_autre
    FROM sejour s
   WHERE s.numero_chambre = NEW.numero_chambre
     AND s.id_sejour <> NEW.id_sejour -- en UPDATE, ne pas se comparer à soi-même
     AND s.statut <> 'annule'
     AND s.date_debut < NEW.date_fin
     -- Même règle que chambres_libres() : un client en retard (en_cours,
     -- date de fin passée) occupe la chambre au moins jusqu'à demain.
     AND NEW.date_debut < CASE
                            WHEN s.statut = 'en_cours' AND s.date_fin < CURRENT_DATE
                            THEN CURRENT_DATE + 1
                            ELSE s.date_fin
                          END
   LIMIT 1;

  IF v_autre IS NOT NULL THEN
    RAISE EXCEPTION 'La chambre % est déjà réservée sur cette période (séjour %)',
      NEW.numero_chambre, v_autre;
  END IF;

  RETURN NEW;
END;
$$;

-- UPDATE OF … : le trigger ne se déclenche que si l'une de ces colonnes change
-- (un check-in, qui ne touche que le statut, est aussi revérifié : un séjour
-- annulé qu'on réactive doit retrouver une chambre libre).
CREATE TRIGGER sejour_chevauchement
BEFORE INSERT OR UPDATE OF numero_chambre, date_debut, date_fin, statut ON sejour
FOR EACH ROW
EXECUTE FUNCTION trg_sejour_chevauchement();


-- -----------------------------------------------------------------------------
-- 2. État de la chambre quand une intervention est terminée
-- -----------------------------------------------------------------------------
-- Quand un employé valide son intervention sur l'appli mobile
-- (statut 'a_faire' -> 'terminee'), l'état de la chambre suit :
--
--   | Intervention terminée | Chambre avant | Chambre après                       |
--   |-----------------------|---------------|-------------------------------------|
--   | ménage                | sale          | propre                              |
--   | ménage                | maintenance   | inchangée : les travaux continuent  |
--   | maintenance           | maintenance   | sale, et un ménage est créé         |
--
-- Après des travaux, la chambre est toujours à nettoyer, même si un ménage a
-- été fait pendant : les travaux ont pu la salir. Le ménage est créé
-- automatiquement (sauf s'il y en a déjà un à faire) et confié à l'employé
-- le moins chargé, comme au check-out.
--
-- Une transition n'a lieu que s'il ne reste plus d'intervention du MÊME type
-- à faire sur la chambre (deux ménages prévus : il faut finir les deux).

CREATE FUNCTION trg_intervention_terminee()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id_hotel INT;
  v_employe  INT;
BEGIN
  -- Encore une intervention du même type à faire : on ne touche à rien.
  IF EXISTS (
       SELECT 1
         FROM intervention
        WHERE numero_chambre = NEW.numero_chambre
          AND type = NEW.type
          AND statut = 'a_faire'
     ) THEN
    RETURN NULL;
  END IF;

  IF NEW.type = 'menage' THEN
    -- Seule une chambre sale redevient propre. Une chambre en maintenance
    -- le reste : c'est la fin de la maintenance qui la libère.
    UPDATE chambre SET etat = 'propre'
     WHERE numero = NEW.numero_chambre AND etat = 'sale';
  ELSE
    -- Fin des travaux : la chambre est à nettoyer.
    UPDATE chambre SET etat = 'sale'
     WHERE numero = NEW.numero_chambre AND etat = 'maintenance'
    RETURNING id_hotel INTO v_id_hotel;

    -- Ménage créé seulement si la chambre sortait bien de maintenance
    -- (v_id_hotel non NULL) et qu'aucun ménage n'est déjà prévu.
    IF v_id_hotel IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM intervention
          WHERE numero_chambre = NEW.numero_chambre
            AND type = 'menage' AND statut = 'a_faire'
       ) THEN
      v_employe := employe_menage_disponible(v_id_hotel);
      -- Hôtel sans personne au ménage : la chambre reste « sale », la
      -- réception le voit sur le plan ; on ne bloque pas la fin des travaux.
      IF v_employe IS NOT NULL THEN
        INSERT INTO intervention (numero_chambre, id_employe, type)
        VALUES (NEW.numero_chambre, v_employe, 'menage');
      END IF;
    END IF;
  END IF;

  RETURN NULL; -- valeur ignorée pour un trigger AFTER
END;
$$;

-- WHEN : le trigger ne se déclenche que sur le passage à 'terminee'.
CREATE TRIGGER intervention_terminee
AFTER UPDATE OF statut ON intervention
FOR EACH ROW
WHEN (OLD.statut = 'a_faire' AND NEW.statut = 'terminee')
EXECUTE FUNCTION trg_intervention_terminee();


-- =============================================================================
-- VÉRIFICATIONS (à lancer à la main, sur la base du seed)
-- =============================================================================
--
-- Refusé : la 103 est occupée par le séjour 8 jusqu'à CURRENT_DATE + 2.
--
--   INSERT INTO sejour (id_client, numero_chambre, date_debut, date_fin)
--   VALUES (4, 103, CURRENT_DATE, CURRENT_DATE + 1);
--
-- Accepté : arrivée le jour du départ du séjour 8.
--
--   INSERT INTO sejour (id_client, numero_chambre, date_debut, date_fin)
--   VALUES (4, 103, CURRENT_DATE + 2, CURRENT_DATE + 4);
--
-- Ménage terminé : la 102 passe de 'sale' à 'propre'.
--
--   UPDATE intervention SET statut = 'terminee' WHERE id_intervention = 1;
--   SELECT etat FROM chambre WHERE numero = 102;              -> propre
-- =============================================================================
