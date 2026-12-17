// GET /api/direction/hotels/:id : indicateurs de la direction.
// Exécuté avec role_direction, seul rôle qui lit les salaires et le CA.
import { Router } from 'express';
import { avecRole } from '../db.js';
import { lireEntier } from '../validation.js';

const router = Router();

router.get('/hotels/:id', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');

  const reponse = await avecRole('role_direction', async (q) => {
    // La vue regroupe les deux hôtels : ce tableau est donc global.
    const ca = await q(
      `SELECT id_categorie, categorie, nb_sejours::int AS nb_sejours, nb_nuits::int AS nb_nuits,
              ca_nuits::float8 AS ca_nuits, ca_prestations::float8 AS ca_prestations,
              ca_total::float8 AS ca_total
         FROM v_ca_par_categorie
        ORDER BY ca_total DESC`
    );

    // Taux d'occupation des 30 dernières nuits : generate_series donne une
    // ligne par nuit, croisée avec chaque chambre de l'hôtel.
    const occupation = await q(
      `SELECT COUNT(s.id_sejour)::int AS nuits_occupees,
              COUNT(*)::int AS nuits_possibles
         FROM generate_series(CURRENT_DATE - 30, CURRENT_DATE - 1, interval '1 day') AS nuit
        CROSS JOIN chambre c
         LEFT JOIN sejour s
                ON s.numero_chambre = c.numero
               AND s.statut IN ('en_cours', 'termine')
               AND s.date_debut <= nuit::date AND s.date_fin > nuit::date
        WHERE c.id_hotel = $1`,
      [idHotel]
    );

    // RANK() : deux clients à égalité ont le même rang.
    const clients = await q(
      `SELECT RANK() OVER (ORDER BY SUM(f.total) DESC)::int AS rang,
              f.id_client, f.prenom || ' ' || f.nom AS client,
              COUNT(*)::int AS nb_sejours, SUM(f.total)::float8 AS total
         FROM v_facture_sejour f
         JOIN chambre c ON c.numero = f.numero_chambre
        WHERE c.id_hotel = $1 AND f.statut IN ('en_cours', 'termine')
        GROUP BY f.id_client, f.prenom, f.nom
        ORDER BY rang, f.nom
        LIMIT 5`,
      [idHotel]
    );

    // Auto-jointure : le responsable est lui-même un employé.
    const employes = await q(
      `SELECT e.id_employe, e.prenom || ' ' || e.nom AS employe, e.poste,
              e.salaire::float8 AS salaire, e.id_responsable,
              r.prenom || ' ' || r.nom AS responsable
         FROM employe e
         LEFT JOIN employe r ON r.id_employe = e.id_responsable
        WHERE e.id_hotel = $1
        ORDER BY e.id_responsable NULLS FIRST, e.nom`,
      [idHotel]
    );

    return {
      data: {
        ca: ca.rows,
        occupation: occupation.rows[0],
        clients: clients.rows,
        employes: employes.rows,
      },
      sql: [ca.sql, occupation.sql, clients.sql, employes.sql],
    };
  });
  res.json(reponse);
});

export default router;
