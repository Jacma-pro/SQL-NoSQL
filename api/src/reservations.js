// Opérations partagées par la réception et le site public.
// `q` est la fonction fournie par avecRole() : elles s'exécutent donc dans la
// transaction de l'appelant.
import { ErreurApi } from './erreurs.js';

/** Numéro de réservation affiché : séjour 14 → "SEJ-0014" (calculé, pas stocké). */
export const SQL_REFERENCE =
  `'SEJ-' || lpad(s.id_sejour::text, greatest(4, length(s.id_sejour::text)), '0')`;

/** Refuse une arrivée passée. La date du jour est celle de la base. */
export async function refuserArriveePassee(q, arrivee) {
  const { rows } = await q('SELECT $1::date < CURRENT_DATE AS passee', [arrivee]);
  if (rows[0].passee) throw new ErreurApi(400, "La date d'arrivée est déjà passée");
}

export async function creerClient(q, { nom, prenom, email, telephone }) {
  const { rows } = await q(
    `INSERT INTO client (nom, prenom, email, telephone)
     VALUES ($1, $2, $3, $4)
     RETURNING id_client`,
    [nom, prenom, email, telephone]
  );
  return rows[0].id_client;
}

/**
 * Crée un séjour « reserve » dans la première chambre libre qui convient :
 * une chambre précise (numero) ou n'importe laquelle d'une catégorie.
 *
 * chambres_libres() écarte les chambres en maintenance ou déjà prises. Si deux
 * réservations arrivent au même instant, le trigger sejour_chevauchement
 * refuse la seconde.
 */
export async function creerSejour(q, { idHotel, numero = null, idCategorie = null, idClient, arrivee, depart }) {
  const { rows, sql } = await q(
    `INSERT INTO sejour AS s (id_client, numero_chambre, date_debut, date_fin)
     SELECT $1, l.numero, $2::date, $3::date
       FROM chambres_libres($2::date, $3::date) l
      WHERE l.id_hotel = $4
        AND ($5::int IS NULL OR l.numero = $5)
        AND ($6::int IS NULL OR l.id_categorie = $6)
      ORDER BY l.numero
      LIMIT 1
     RETURNING s.id_sejour, ${SQL_REFERENCE} AS reference, s.numero_chambre AS numero,
               s.date_debut AS arrivee, s.date_fin AS depart`,
    [idClient, arrivee, depart, idHotel, numero, idCategorie]
  );
  if (rows.length === 0) {
    throw new ErreurApi(409, numero
      ? `La chambre ${numero} n'est pas disponible sur ces dates`
      : "Aucune chambre de cette catégorie n'est libre sur ces dates");
  }
  // Requête séparée : une fonction STABLE appelée dans le RETURNING ci-dessus ne
  // verrait pas la ligne qui vient d'être insérée, et renverrait NULL.
  const montant = await q('SELECT montant_sejour($1)::float8 AS total', [rows[0].id_sejour]);
  return { data: { ...rows[0], total: montant.rows[0].total }, sql };
}
