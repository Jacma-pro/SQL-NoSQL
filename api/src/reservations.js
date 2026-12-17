// Opérations partagées par la réception et le site public.
// `q` est la fonction fournie par avecRole() : elles s'exécutent donc dans la
// transaction de l'appelant.
import { dialecte } from './db.js';
import { ErreurApi } from './erreurs.js';

/**
 * Numéro de réservation affiché : séjour 14 → "SEJ-0014" (calculé, pas stocké).
 * CONCAT plutôt que || : en MySQL, || veut dire OR. CONCAT(id) convertit
 * l'entier en texte dans les deux SGBD.
 */
export const SQL_REFERENCE =
  `CONCAT('SEJ-', LPAD(CONCAT(s.id_sejour), GREATEST(4, LENGTH(CONCAT(s.id_sejour))), '0'))`;

/** Refuse une arrivée passée. La date du jour est celle de la base. */
export async function refuserArriveePassee(q, arrivee) {
  const { rows } = await q('SELECT CAST($1 AS DATE) < CURRENT_DATE AS passee', [arrivee]);
  if (rows[0].passee) throw new ErreurApi(400, "La date d'arrivée est déjà passée");
}

export async function creerClient(q, { nom, prenom, email, telephone }) {
  const { id } = await dialecte.inserer(
    q,
    'INSERT INTO client (nom, prenom, email, telephone) VALUES ($1, $2, $3, $4)',
    [nom, prenom, email, telephone],
    'id_client'
  );
  return id;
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
  const libre = await q(
    `SELECT l.numero
       FROM ${dialecte.chambresLibres('$1', '$2')} l
      WHERE l.id_hotel = $3
        AND (${dialecte.entier('$4')} IS NULL OR l.numero = $4)
        AND (${dialecte.entier('$5')} IS NULL OR l.id_categorie = $5)
      ORDER BY l.numero
      LIMIT 1`,
    [arrivee, depart, idHotel, numero, idCategorie]
  );
  if (libre.rows.length === 0) {
    throw new ErreurApi(409, numero
      ? `La chambre ${numero} n'est pas disponible sur ces dates`
      : "Aucune chambre de cette catégorie n'est libre sur ces dates");
  }
  const { id: idSejour } = await dialecte.inserer(
    q,
    'INSERT INTO sejour (id_client, numero_chambre, date_debut, date_fin) VALUES ($1, $2, $3, $4)',
    [idClient, libre.rows[0].numero, arrivee, depart],
    'id_sejour'
  );
  const sejour = await q(
    `SELECT s.id_sejour, ${SQL_REFERENCE} AS reference, s.numero_chambre AS numero,
            s.date_debut AS arrivee, s.date_fin AS depart, montant_sejour(s.id_sejour) AS total
       FROM sejour s
      WHERE s.id_sejour = $1`,
    [idSejour]
  );
  return { data: sejour.rows[0], sql: [libre.sql, sejour.sql] };
}
