// Routes de lecture des hôtels et de leurs chambres.
// Chaque réponse a la forme { data, sql } : sql = requête paramétrée + valeurs.
import { Router } from 'express';
import { avecRole, dialecte, query } from '../db.js';
import { ErreurApi } from '../erreurs.js';
import { lireEntier, lirePeriode } from '../validation.js';

const router = Router();

// Les disponibilités viennent de la fonction SQL chambres_libres(), la même que
// pour réserver : maintenance, chevauchements et départs en retard sont donc
// traités à un seul endroit. hotel_api n'a pas le droit de l'exécuter, d'où
// role_reception. PROVISOIRE : à remplacer par un rôle réservé au site public
// (cf. AVANCEMENT.md, partie Sécurité).
const lireDisponibilites = (travail) => avecRole('role_reception', travail);

// GET /api/hotels : liste des hôtels, avec le nombre de chambres libres ce soir.
router.get('/', async (req, res) => {
  const { rows, sql } = await lireDisponibilites((q) => q(
    `SELECT h.id_hotel, h.nom, h.adresse,
            COUNT(v.numero) AS chambres_disponibles
       FROM hotel h
       LEFT JOIN v_chambres_disponibles v ON v.id_hotel = h.id_hotel
      GROUP BY h.id_hotel
      ORDER BY h.id_hotel`
  ));
  res.json({ data: rows, sql });
});

// GET /api/hotels/:id/chambres : chambres d'un hôtel avec leur catégorie
router.get('/:id/chambres', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');

  // $1 est remplacé par le serveur de base de données, pas par du JavaScript :
  // la valeur ne peut donc jamais être interprétée comme du SQL.
  const { rows, sql } = await query(
    `SELECT c.numero, c.etage, c.etat, cat.libelle AS categorie
       FROM chambre c
       JOIN categorie cat ON cat.id_categorie = c.id_categorie
      WHERE c.id_hotel = $1
      ORDER BY c.numero`,
    [idHotel]
  );
  res.json({ data: rows, sql });
});

// GET /api/hotels/:id/disponibilites?arrivee=AAAA-MM-JJ&depart=AAAA-MM-JJ
// Catégories ayant au moins une chambre libre sur toute la période, avec le
// nombre de chambres libres. Utilisé par l'écran public « Résultats ».
router.get('/:id/disponibilites', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');
  const { arrivee, depart } = lirePeriode(req.query);

  const { rows, sql } = await lireDisponibilites((q) => q(
    `SELECT cat.id_categorie, cat.libelle, cat.description, cat.tarif_nuit,
            COUNT(*) AS chambres_libres
       FROM ${dialecte.chambresLibres('$2', '$3')} l
       JOIN categorie cat ON cat.id_categorie = l.id_categorie
      WHERE l.id_hotel = $1
      GROUP BY cat.id_categorie
      ORDER BY cat.tarif_nuit`,
    [idHotel, arrivee, depart]
  ));
  res.json({ data: rows, sql });
});

// GET /api/hotels/:id/categories/:idCategorie?arrivee=…&depart=…
// Une catégorie, avec les numéros de ses chambres libres dans cet hôtel sur
// la période. Utilisé par la fiche chambre publique. 404 si elle n'existe pas.
router.get('/:id/categories/:idCategorie', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');
  const idCategorie = lireEntier(req.params.idCategorie, 'Catégorie');
  const { arrivee, depart } = lirePeriode(req.query);

  // Deux requêtes : la catégorie, puis la liste de ses chambres libres.
  // (PostgreSQL saurait tout renvoyer d'un coup avec array_agg, mais MySQL n'a
  // pas de tableaux.)
  const reponse = await lireDisponibilites(async (q) => {
    const categorie = await q(
      `SELECT id_categorie, libelle, description, tarif_nuit
         FROM categorie
        WHERE id_categorie = $1`,
      [idCategorie]
    );
    if (categorie.rows.length === 0) throw new ErreurApi(404, 'Catégorie de chambre introuvable');
    const libres = await q(
      `SELECT l.numero
         FROM ${dialecte.chambresLibres('$1', '$2')} l
        WHERE l.id_categorie = $3 AND l.id_hotel = $4
        ORDER BY l.numero`,
      [arrivee, depart, idCategorie, idHotel]
    );
    return {
      data: { ...categorie.rows[0], chambres_libres: libres.rows.map((l) => l.numero) },
      sql: [categorie.sql, libres.sql],
    };
  });
  res.json(reponse);
});

export default router;
