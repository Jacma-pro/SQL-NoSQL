// Routes de la réception, toutes exécutées avec les droits de role_reception.
// (tableau de bord, séjours, paiements, consommations, clients)
//
// ⚠ Comme prévu dans projet.md, il n'y a pas de comptes : le profil est choisi
// dans l'appli. Le rôle SQL limite ce que fait chaque écran, mais rien
// n'empêche encore d'appeler ces routes directement.
import { Router } from 'express';
import { SGBD, avecRole, dialecte } from '../db.js';
import { ErreurApi } from '../erreurs.js';
import { SQL_REFERENCE, creerClient, creerSejour, refuserArriveePassee } from '../reservations.js';
import { lireChoix, lireClient, lireDate, lireEntier, lireMontant, lirePeriode } from '../validation.js';

const router = Router();
const enReception = (travail) => avecRole('role_reception', travail);

const STATUTS = ['reserve', 'en_cours', 'termine', 'annule'];
const MODES_PAIEMENT = ['cb', 'especes', 'virement'];

// Colonnes d'un séjour, dans la forme attendue par les écrans. v_facture_sejour
// porte déjà le client, les nuits et les montants. Un séjour annulé ne doit rien.
const SQL_SEJOURS = `
  SELECT s.id_sejour, ${SQL_REFERENCE} AS reference,
         s.id_client, CONCAT(s.prenom, ' ', s.nom) AS client,
         s.numero_chambre AS numero, cat.libelle AS categorie,
         h.id_hotel, h.nom AS hotel,
         s.date_debut AS arrivee, s.date_fin AS depart, s.statut,
         s.tarif_nuit, s.montant_nuits, s.montant_prestations,
         CASE WHEN s.statut = 'annule' THEN 0 ELSE s.total END AS total,
         s.deja_paye AS paye,
         CASE WHEN s.statut = 'annule' THEN 0 ELSE s.reste_a_payer END AS reste,
         d.nuits_en_moins,
         s.reste_a_payer - d.nuits_en_moins * s.tarif_nuit AS reste_au_depart
    FROM v_facture_sejour s
    -- Départ anticipé : nuits que check_out() retirerait si le client partait
    -- aujourd'hui (même calcul que la procédure : au moins une nuit facturée).
    -- 0 pour un départ à l'heure ou en retard, ou si le séjour n'est pas en cours.
    CROSS JOIN LATERAL (
      SELECT CASE WHEN s.statut = 'en_cours' AND s.date_fin > CURRENT_DATE
                  THEN ${dialecte.joursEntre(
                    `GREATEST(CURRENT_DATE, ${dialecte.plusJours('s.date_debut', 1)})`, 's.date_fin')}
                  ELSE 0
             END AS nuits_en_moins
    ) d
    JOIN chambre c ON c.numero = s.numero_chambre
    JOIN categorie cat ON cat.id_categorie = c.id_categorie
    JOIN hotel h ON h.id_hotel = c.id_hotel`;

// --- Établissements et tableau de bord ---------------------------------------

// GET /api/reception/hotels : hôtels et nombre de chambres
router.get('/hotels', async (req, res) => {
  const { rows, sql } = await enReception((q) => q(
    `SELECT h.id_hotel, h.nom, h.adresse, COUNT(c.numero) AS nombre_chambres
       FROM hotel h
       LEFT JOIN chambre c ON c.id_hotel = h.id_hotel
      GROUP BY h.id_hotel
      ORDER BY h.id_hotel`
  ));
  res.json({ data: rows, sql });
});

// GET /api/reception/hotels/:id/tableau-de-bord
router.get('/hotels/:id/tableau-de-bord', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');

  const reponse = await enReception(async (q) => {
    // occupant : client dont le check-in est fait. attendu : client qui doit
    // arriver. Une chambre peut avoir les deux (un départ puis une arrivée).
    const chambres = await q(
      `SELECT v.numero, v.etage, v.categorie, v.etat,
              (SELECT CONCAT(f.prenom, ' ', f.nom)
                 FROM v_facture_sejour f
                WHERE f.numero_chambre = v.numero AND f.statut = 'en_cours'
                LIMIT 1) AS occupant,
              (SELECT CONCAT(f.prenom, ' ', f.nom)
                 FROM v_facture_sejour f
                WHERE f.numero_chambre = v.numero AND f.statut = 'reserve'
                  AND f.date_debut <= CURRENT_DATE AND f.date_fin > CURRENT_DATE
                LIMIT 1) AS attendu
         FROM v_occupation_du_jour v
        WHERE v.id_hotel = $1
        ORDER BY v.numero`,
      [idHotel]
    );
    // « <= » : on garde aussi les arrivées et départs en retard, sinon ils
    // disparaîtraient de l'écran sans avoir été traités.
    const arrivees = await q(
      `${SQL_SEJOURS}
        WHERE h.id_hotel = $1 AND s.statut = 'reserve'
          AND s.date_debut <= CURRENT_DATE AND s.date_fin > CURRENT_DATE
        ORDER BY s.date_debut, s.nom`,
      [idHotel]
    );
    const departs = await q(
      `${SQL_SEJOURS}
        WHERE h.id_hotel = $1 AND s.statut = 'en_cours' AND s.date_fin <= CURRENT_DATE
        ORDER BY s.date_fin, s.nom`,
      [idHotel]
    );
    return {
      data: { chambres: chambres.rows, arrivees: arrivees.rows, departs: departs.rows },
      sql: [chambres.sql, arrivees.sql, departs.sql],
    };
  });
  res.json(reponse);
});

// GET /api/reception/hotels/:id/chambres-libres?arrivee=…&depart=…
router.get('/hotels/:id/chambres-libres', async (req, res) => {
  const idHotel = lireEntier(req.params.id, 'Hôtel');
  const { arrivee, depart } = lirePeriode(req.query);
  const { rows, sql } = await enReception((q) => q(
    `SELECT l.numero, l.etage, l.categorie, l.tarif_nuit
       FROM ${dialecte.chambresLibres('$1', '$2')} l
      WHERE l.id_hotel = $3
      ORDER BY l.tarif_nuit, l.numero`,
    [arrivee, depart, idHotel]
  ));
  res.json({ data: rows, sql });
});

// --- Séjours -----------------------------------------------------------------

// GET /api/reception/hotels/:id/sejours?recherche=&du=&au=&statut=&page=&parPage=
router.get('/hotels/:id/sejours', async (req, res) => {
  const { recherche, du, au, statut, page = 1, parPage = 8 } = req.query;
  const taille = Math.min(lireEntier(parPage, 'Taille de page'), 1000);
  const valeurs = [
    lireEntier(req.params.id, 'Hôtel'),
    recherche ? String(recherche).trim() : '',
    du ? lireDate(du, 'Début') : null,
    au ? lireDate(au, 'Fin') : null,
  ];
  const statutVoulu = statut ? lireChoix(statut, STATUTS, 'Statut') : null;

  // Recherche sans majuscules ni accents (« lefevre » trouve « Lefèvre »).
  const filtre = `
        WHERE h.id_hotel = $1
          AND ${dialecte.contient(`CONCAT_WS(' ', s.prenom, s.nom, s.numero_chambre, ${SQL_REFERENCE})`, '$2')}
          AND (CAST($3 AS DATE) IS NULL OR s.date_fin >= $3)
          AND (CAST($4 AS DATE) IS NULL OR s.date_debut <= $4)`;

  const reponse = await enReception(async (q) => {
    const total = await q(
      // COUNT(CASE …) : un compte filtré. FILTER (WHERE …) n'existe qu'en PostgreSQL.
      `SELECT COUNT(*) AS tous,
              COUNT(CASE WHEN ${dialecte.texte('$5')} IS NULL OR statut = $5 THEN 1 END) AS filtres
         FROM (${SQL_SEJOURS} ${filtre}) t`,
      [...valeurs, statutVoulu]
    );
    // À venir et en cours d'abord (ordre chronologique), puis l'historique
    // (du plus récent au plus ancien).
    const sejours = await q(
      `${SQL_SEJOURS} ${filtre}
          AND (${dialecte.texte('$5')} IS NULL OR s.statut = $5)
        ORDER BY CASE s.statut WHEN 'reserve' THEN 0 WHEN 'en_cours' THEN 1 ELSE 2 END,
                 CASE WHEN s.statut IN ('reserve', 'en_cours') THEN s.date_debut END,
                 s.date_debut DESC, s.id_sejour
        LIMIT $6 OFFSET $7`,
      [...valeurs, statutVoulu, taille, (lireEntier(page, 'Page') - 1) * taille]
    );
    return {
      data: {
        sejours: sejours.rows,
        total: total.rows[0].filtres,
        totalTousStatuts: total.rows[0].tous,
      },
      sql: [total.sql, sejours.sql],
    };
  });
  res.json(reponse);
});

// GET /api/reception/sejours/:id : dossier complet (facture détaillée)
router.get('/sejours/:id', async (req, res) => {
  const idSejour = lireEntier(req.params.id, 'Séjour');
  const reponse = await enReception(async (q) => {
    const sejour = await q(`${SQL_SEJOURS} WHERE s.id_sejour = $1`, [idSejour]);
    if (sejour.rows.length === 0) throw new ErreurApi(404, 'Séjour introuvable');
    const prestations = await q(
      `SELECT p.id_prestation, p.libelle, co.date_conso, co.quantite,
              co.quantite * p.prix_unitaire AS montant
         FROM consommer co
         JOIN prestation p ON p.id_prestation = co.id_prestation
        WHERE co.id_sejour = $1
        ORDER BY co.date_conso, p.libelle`,
      [idSejour]
    );
    const paiements = await q(
      `SELECT id_paiement, montant, mode, DATE(date_paiement) AS date_paiement
         FROM paiement
        WHERE id_sejour = $1
        ORDER BY paiement.date_paiement, id_paiement`,
      [idSejour]
    );
    return {
      data: { ...sejour.rows[0], prestations: prestations.rows, paiements: paiements.rows },
      sql: [sejour.sql, prestations.sql, paiements.sql],
    };
  });
  res.json(reponse);
});

// POST /api/reception/sejours : réserver
// Corps : { id_hotel, numero, arrivee, depart } + { id_client } OU { client: {…} }
router.post('/sejours', async (req, res) => {
  const corps = req.body ?? {};
  const idHotel = lireEntier(corps.id_hotel, 'Hôtel');
  const numero = lireEntier(corps.numero, 'Chambre');
  const periode = lirePeriode(corps);
  const nouveau = corps.client ? lireClient(corps.client) : null;
  const idExistant = nouveau ? null : lireEntier(corps.id_client, 'Client');

  // Une seule transaction : si la chambre est prise, le nouveau client n'est
  // pas créé non plus.
  const reponse = await enReception(async (q) => {
    await refuserArriveePassee(q, periode.arrivee);
    if (idExistant) {
      const { rows } = await q(
        'SELECT 1 FROM client WHERE id_client = $1 AND supprime_le IS NULL',
        [idExistant]
      );
      if (rows.length === 0) throw new ErreurApi(400, 'Client introuvable ou archivé');
    }
    const idClient = idExistant ?? (await creerClient(q, nouveau));
    return creerSejour(q, { idHotel, numero, idClient, ...periode });
  });
  res.status(201).json(reponse);
});

// POST …/check-in et …/check-out : procédures SQL. Leurs refus (chambre sale,
// reste à payer…) deviennent des réponses 409 avec leur message.
router.post('/sejours/:id/check-in', async (req, res) => {
  const idSejour = lireEntier(req.params.id, 'Séjour');
  const { sql } = await enReception((q) => q('CALL check_in($1)', [idSejour]));
  res.json({ data: { id_sejour: idSejour, statut: 'en_cours' }, sql });
});

router.post('/sejours/:id/check-out', async (req, res) => {
  const idSejour = lireEntier(req.params.id, 'Séjour');
  const { sql } = await enReception((q) => q('CALL check_out($1)', [idSejour]));
  res.json({ data: { id_sejour: idSejour, statut: 'termine' }, sql });
});

// POST …/annulation : seulement tant que le client n'est pas arrivé
router.post('/sejours/:id/annulation', async (req, res) => {
  const idSejour = lireEntier(req.params.id, 'Séjour');
  // Pas de RETURNING en MySQL : nb = nombre de lignes modifiées.
  const { nb, sql } = await enReception((q) => q(
    `UPDATE sejour SET statut = 'annule'
      WHERE id_sejour = $1 AND statut = 'reserve'`,
    [idSejour]
  ));
  if (nb === 0) throw new ErreurApi(409, 'Seule une réservation à venir peut être annulée');
  res.json({ data: { id_sejour: idSejour, statut: 'annule' }, sql });
});

// POST …/paiements : { montant, mode }
router.post('/sejours/:id/paiements', async (req, res) => {
  const idSejour = lireEntier(req.params.id, 'Séjour');
  const montant = lireMontant(req.body?.montant);
  const mode = lireChoix(req.body?.mode, MODES_PAIEMENT, 'Mode de paiement');

  const reponse = await enReception(async (q) => {
    // FOR UPDATE : deux encaissements simultanés passent l'un après l'autre,
    // le second voit donc le premier et ne peut pas dépasser le reste à payer.
    await q('SELECT 1 FROM sejour WHERE id_sejour = $1 FOR UPDATE', [idSejour]);
    const { rows } = await q(
      `SELECT statut, reste_a_payer, CAST($2 AS DECIMAL(10, 2)) > reste_a_payer AS depasse
         FROM v_facture_sejour WHERE id_sejour = $1`,
      [idSejour, montant]
    );
    if (rows.length === 0) throw new ErreurApi(404, 'Séjour introuvable');
    if (rows[0].statut === 'annule') throw new ErreurApi(409, 'Ce séjour est annulé');
    if (rows[0].depasse) {
      throw new ErreurApi(409,
        `Le montant dépasse le reste à payer (${rows[0].reste_a_payer.toFixed(2)} €)`);
    }
    return dialecte.inserer(
      q,
      'INSERT INTO paiement (id_sejour, montant, mode) VALUES ($1, $2, $3)',
      [idSejour, montant, mode],
      'id_paiement'
    );
  });
  res.status(201).json({ data: { id_paiement: reponse.id }, sql: reponse.sql });
});

// POST …/consommations : { id_prestation, quantite }
router.post('/sejours/:id/consommations', async (req, res) => {
  const idSejour = lireEntier(req.params.id, 'Séjour');
  const idPrestation = lireEntier(req.body?.id_prestation, 'Prestation');
  const quantite = lireEntier(req.body?.quantite, 'Quantité');

  const reponse = await enReception(async (q) => {
    const { rows } = await q('SELECT statut FROM sejour WHERE id_sejour = $1 FOR UPDATE', [idSejour]);
    if (rows.length === 0) throw new ErreurApi(404, 'Séjour introuvable');
    if (rows[0].statut !== 'en_cours') {
      throw new ErreurApi(409, 'Une prestation ne s’ajoute que pendant le séjour');
    }
    // Même prestation déjà notée aujourd'hui : on augmente la quantité (la clé
    // primaire est séjour + prestation + date). Les deux SGBD le savent faire,
    // chacun avec sa syntaxe.
    const ajout = await q(
      SGBD === 'mysql'
        ? `INSERT INTO consommer (id_sejour, id_prestation, quantite) VALUES ($1, $2, $3) AS nouvelle
           ON DUPLICATE KEY UPDATE quantite = consommer.quantite + nouvelle.quantite`
        : `INSERT INTO consommer (id_sejour, id_prestation, quantite) VALUES ($1, $2, $3)
           ON CONFLICT (id_sejour, id_prestation, date_conso)
           DO UPDATE SET quantite = consommer.quantite + EXCLUDED.quantite`,
      [idSejour, idPrestation, quantite]
    );
    const ligne = await q(
      `SELECT id_prestation, date_conso, quantite FROM consommer
        WHERE id_sejour = $1 AND id_prestation = $2 AND date_conso = CURRENT_DATE`,
      [idSejour, idPrestation]
    );
    return { data: ligne.rows[0], sql: ajout.sql };
  });
  res.status(201).json(reponse);
});

// --- Clients -----------------------------------------------------------------

// GET /api/reception/clients?recherche= : fiches ACTIVES, 50 au plus
router.get('/clients', async (req, res) => {
  const recherche = String(req.query.recherche ?? '').trim();
  const { rows, sql } = await enReception((q) => q(
    `SELECT id_client, nom, prenom, email, telephone
       FROM client
      WHERE supprime_le IS NULL
        AND ${dialecte.contient("CONCAT_WS(' ', prenom, nom, prenom)", '$1')}
      ORDER BY nom, prenom
      LIMIT 50`,
    [recherche]
  ));
  res.json({ data: rows, sql });
});

// GET /api/reception/clients/:id : fiche (même archivée) et tous ses séjours
router.get('/clients/:id', async (req, res) => {
  const idClient = lireEntier(req.params.id, 'Client');
  const reponse = await enReception(async (q) => {
    const client = await q(
      `SELECT id_client, nom, prenom, email, telephone, DATE(supprime_le) AS supprime_le
         FROM client WHERE id_client = $1`,
      [idClient]
    );
    if (client.rows.length === 0) throw new ErreurApi(404, 'Cette fiche client n’existe pas');
    const sejours = await q(
      `${SQL_SEJOURS} WHERE s.id_client = $1 ORDER BY s.date_debut DESC`,
      [idClient]
    );
    return {
      data: { client: client.rows[0], sejours: sejours.rows },
      sql: [client.sql, sejours.sql],
    };
  });
  res.json(reponse);
});

// PUT /api/reception/clients/:id : modifier les coordonnées (fiche active)
router.put('/clients/:id', async (req, res) => {
  const idClient = lireEntier(req.params.id, 'Client');
  const { nom, prenom, email, telephone } = lireClient(req.body);
  const { nb, sql } = await enReception((q) => q(
    `UPDATE client SET nom = $2, prenom = $3, email = $4, telephone = $5
      WHERE id_client = $1 AND supprime_le IS NULL`,
    [idClient, nom, prenom, email, telephone]
  ));
  if (nb === 0) throw new ErreurApi(404, 'Client introuvable ou archivé');
  res.json({ data: { id_client: idClient }, sql });
});

// POST …/archivage et …/restauration : soft delete (la ligne reste en base)
router.post('/clients/:id/archivage', async (req, res) => {
  const idClient = lireEntier(req.params.id, 'Client');
  const reponse = await enReception(async (q) => {
    const { rows } = await q(
      `SELECT 1 FROM sejour WHERE id_client = $1 AND statut IN ('reserve', 'en_cours') LIMIT 1`,
      [idClient]
    );
    if (rows.length > 0) {
      throw new ErreurApi(409, 'Archivage impossible : ce client a un séjour en cours ou à venir');
    }
    return q(
      `UPDATE client SET supprime_le = CURRENT_TIMESTAMP
        WHERE id_client = $1 AND supprime_le IS NULL`,
      [idClient]
    );
  });
  if (reponse.nb === 0) throw new ErreurApi(404, 'Client introuvable ou déjà archivé');
  res.json({ data: { id_client: idClient }, sql: reponse.sql });
});

router.post('/clients/:id/restauration', async (req, res) => {
  const idClient = lireEntier(req.params.id, 'Client');
  const { nb, sql } = await enReception((q) => q(
    'UPDATE client SET supprime_le = NULL WHERE id_client = $1',
    [idClient]
  ));
  if (nb === 0) throw new ErreurApi(404, 'Client introuvable');
  res.json({ data: { id_client: idClient }, sql });
});

export default router;
