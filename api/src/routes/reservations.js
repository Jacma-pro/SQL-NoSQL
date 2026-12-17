// POST /api/reservations : réservation depuis le site public.
// Corps : { id_hotel, id_categorie, arrivee, depart, nom, prenom, email, telephone }
import { Router } from 'express';
import { avecRole } from '../db.js';
import { creerClient, creerSejour, refuserArriveePassee } from '../reservations.js';
import { lireClient, lireEntier, lirePeriode } from '../validation.js';

const router = Router();

router.post('/', async (req, res) => {
  const corps = req.body ?? {};
  const idHotel = lireEntier(corps.id_hotel, 'Hôtel');
  const idCategorie = lireEntier(corps.id_categorie, 'Catégorie');
  const periode = lirePeriode(corps);
  const client = lireClient(corps);

  const reponse = await avecRole('role_reception', async (q) => {
    await refuserArriveePassee(q, periode.arrivee);

    // Client déjà connu : on rattache le séjour à sa fiche, SANS modifier ses
    // coordonnées (n'importe qui peut saisir l'e-mail d'un autre). Une fiche
    // archivée redevient active, puisqu'elle a un séjour à venir.
    const { rows } = await q(
      'SELECT id_client, supprime_le FROM client WHERE lower(email) = $1',
      [client.email]
    );
    const idClient = rows[0]?.id_client ?? (await creerClient(q, client));
    if (rows[0]?.supprime_le) {
      await q('UPDATE client SET supprime_le = NULL WHERE id_client = $1', [idClient]);
    }

    return creerSejour(q, { idHotel, idCategorie, idClient, ...periode });
  });
  res.status(201).json(reponse);
});

export default router;
