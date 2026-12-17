// GET /api/direction/hotels/:id : indicateurs de la direction.
// Exécuté avec role_direction, seul rôle qui lit les salaires et le CA.
import { Router } from 'express';
import { avecRole, dialecte } from '../db.js';
import { lireEntier } from '../validation.js';

const router = Router();

router.get('/hotels/:id', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');

  const reponse = await avecRole('role_direction', async (q) => {
    // La vue regroupe les deux hôtels : ce tableau est donc global.
    const ca = await q(
      `SELECT id_categorie, categorie, nb_sejours, nb_nuits, ca_nuits, ca_prestations, ca_total
         FROM v_ca_par_categorie
        ORDER BY ca_total DESC`
    );

    // Taux d'occupation des 30 dernières nuits : une CTE récursive donne une
    // ligne par nuit (generate_series n'existe qu'en PostgreSQL), croisée avec
    // chaque chambre de l'hôtel.
    const occupation = await q(
      `WITH RECURSIVE nuits (nuit) AS (
         SELECT ${dialecte.plusJours('CURRENT_DATE', -30)}
         UNION ALL
         SELECT ${dialecte.plusJours('nuit', 1)} FROM nuits
          WHERE nuit < ${dialecte.plusJours('CURRENT_DATE', -1)}
       )
       SELECT COUNT(s.id_sejour) AS nuits_occupees,
              COUNT(*) AS nuits_possibles
         FROM nuits
        CROSS JOIN chambre c
         LEFT JOIN sejour s
                ON s.numero_chambre = c.numero
               AND s.statut IN ('en_cours', 'termine')
               AND s.date_debut <= nuits.nuit AND s.date_fin > nuits.nuit
        WHERE c.id_hotel = $1`,
      [idHotel]
    );

    // RANK() : deux clients à égalité ont le même rang.
    const clients = await q(
      `SELECT RANK() OVER (ORDER BY SUM(f.total) DESC) AS rang,
              f.id_client, CONCAT(f.prenom, ' ', f.nom) AS client,
              COUNT(*) AS nb_sejours, SUM(f.total) AS total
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
      `SELECT e.id_employe, CONCAT(e.prenom, ' ', e.nom) AS employe, e.poste,
              e.salaire, e.id_responsable,
              -- CASE : sans responsable, NULL dans les deux SGBD (CONCAT ignore
              -- les NULL en PostgreSQL et renverrait « » ; en MySQL, il renvoie NULL).
              CASE WHEN r.id_employe IS NOT NULL THEN CONCAT(r.prenom, ' ', r.nom) END AS responsable
         FROM employe e
         LEFT JOIN employe r ON r.id_employe = e.id_responsable
        WHERE e.id_hotel = $1
        -- Le directeur (sans responsable) d'abord. NULLS FIRST n'existe pas en
        -- MySQL : on trie d'abord sur « a un responsable » (faux avant vrai).
        ORDER BY e.id_responsable IS NOT NULL, e.id_responsable, e.nom`,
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
