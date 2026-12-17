// Avis des clients, stockés dans MongoDB.
import { Router } from 'express';
import { avis } from '../mongo.js';
import { lireEntier } from '../validation.js';

const router = Router();

// GET /api/avis?hotel=1 : les avis d'un hôtel, du plus récent au plus ancien.
router.get('/', async (req, res) => {
  const idHotel = lireEntier(req.query.hotel, 'Hôtel');
  const liste = await avis.find({ id_hotel: idHotel }).sort({ cree_le: -1 }).toArray();
  res.json({ data: liste });
});

export default router;
