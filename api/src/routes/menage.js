// Routes de l'application mobile « ménage », avec les droits de role_menage
// (aucun accès aux clients, aux séjours ni aux paiements).
import { Router } from 'express';
import { SGBD, avecRole } from '../db.js';
import { ErreurApi } from '../erreurs.js';
import { lireEntier } from '../validation.js';

const router = Router();

// GET /api/menage/hotels/:id/interventions : interventions à faire
router.get('/hotels/:id/interventions', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');
  const { rows, sql } = await avecRole('role_menage', (q) => q(
    `SELECT i.id_intervention, i.type, i.date_intervention,
            c.numero, c.etage, c.etat, cat.libelle AS categorie,
            e.id_employe, CONCAT(e.prenom, ' ', e.nom) AS employe
       FROM intervention i
       JOIN chambre c ON c.numero = i.numero_chambre
       JOIN categorie cat ON cat.id_categorie = c.id_categorie
       JOIN employe e ON e.id_employe = i.id_employe
      WHERE c.id_hotel = $1 AND i.statut = 'a_faire'
      ORDER BY i.date_intervention, c.numero`,
    [idHotel]
  ));
  res.json({ data: rows, sql });
});

// POST /api/menage/interventions/:id/terminer
// Le trigger intervention_terminee met ensuite l'état de la chambre à jour.
router.post('/interventions/:id/terminer', async (req, res) => {
  const idIntervention = lireEntier(req.params.id, 'Intervention');
  const reponse = await avecRole('role_menage', async (q) => {
    let fin;
    if (SGBD === 'mysql') {
      // En MySQL, un trigger ne peut pas modifier sa propre table : le ménage
      // créé après une maintenance passe par cette procédure. Elle refuse
      // elle-même une intervention introuvable ou déjà terminée.
      fin = await q('CALL terminer_intervention($1)', [idIntervention]);
    } else {
      fin = await q(
        `UPDATE intervention SET statut = 'terminee'
          WHERE id_intervention = $1 AND statut = 'a_faire'`,
        [idIntervention]
      );
      if (fin.nb === 0) throw new ErreurApi(409, 'Intervention introuvable ou déjà terminée');
    }
    const { rows } = await q(
      'SELECT id_intervention, numero_chambre AS numero FROM intervention WHERE id_intervention = $1',
      [idIntervention]
    );
    return { data: rows[0], sql: fin.sql };
  });
  res.json(reponse);
});

export default router;
