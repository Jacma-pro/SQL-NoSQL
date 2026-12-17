// Accès à PostgreSQL.
//
// pg.Pool lit tout seul les variables d'environnement PGHOST, PGPORT,
// PGDATABASE, PGUSER et PGPASSWORD (fournies par docker-compose.yml) :
// aucune information de connexion n'est écrite ici.
import pg from 'pg';

// Par défaut, pg transforme une DATE en objet Date JavaScript (à minuit, heure
// locale), ce qui peut décaler d'un jour une fois converti en JSON. On garde
// donc le texte envoyé par PostgreSQL : "2026-12-17".
pg.types.setTypeParser(pg.types.builtins.DATE, (texte) => texte);

const pool = new pg.Pool();

// Rôles créés par sql/05_roles.sql. Cette liste fermée est la seule source du
// nom injecté dans SET ROLE, qui n'accepte pas de paramètre $1.
const ROLES = ['role_reception', 'role_direction', 'role_menage'];

/**
 * Exécute une requête PARAMÉTRÉE et renvoie ses lignes ainsi que la requête
 * elle-même.
 *
 * @param {string} texte   requête avec des marqueurs $1, $2… (jamais de concaténation)
 * @param {Array}  valeurs valeurs des marqueurs, envoyées séparément au serveur
 */
export async function query(texte, valeurs = []) {
  const resultat = await pool.query(texte, valeurs);
  return { rows: resultat.rows, sql: { texte, valeurs } };
}

/**
 * Exécute `travail` dans UNE transaction, avec les droits d'un rôle métier.
 * Si une étape échoue, tout est annulé (ROLLBACK) et l'erreur est relancée.
 *
 * SET LOCAL ROLE ne dure que le temps de la transaction : la connexion,
 * partagée par le pool, redevient hotel_api pour la requête suivante.
 *
 *   await avecRole('role_reception', async (q) => {
 *     await q('INSERT …', […]);
 *     await q('UPDATE …', […]);
 *   });
 */
export async function avecRole(role, travail) {
  if (!ROLES.includes(role)) throw new Error(`Rôle inconnu : ${role}`);

  const client = await pool.connect();
  let erreurConnexion;
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL ROLE ${role}`);
    const resultat = await travail(async (texte, valeurs = []) => {
      const { rows } = await client.query(texte, valeurs);
      return { rows, sql: { texte, valeurs } };
    });
    await client.query('COMMIT');
    return resultat;
  } catch (err) {
    // Si même le ROLLBACK échoue, la connexion est inutilisable : release(err)
    // la retire du pool au lieu de la rendre avec un rôle encore actif.
    await client.query('ROLLBACK').catch((e) => { erreurConnexion = e; });
    throw err;
  } finally {
    client.release(erreurConnexion);
  }
}
