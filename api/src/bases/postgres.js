// Accès à PostgreSQL (SGBD=postgres, la valeur par défaut).
//
// pg.Pool lit tout seul les variables d'environnement PGHOST, PGPORT,
// PGDATABASE, PGUSER et PGPASSWORD (fournies par docker-compose.yml) :
// aucune information de connexion n'est écrite ici.
import pg from 'pg';

// Types renvoyés en JSON, les mêmes qu'avec MySQL :
// - DATE reste le texte envoyé par PostgreSQL ("2026-12-17"). Par défaut, pg
//   en fait un objet Date à minuit heure locale, qui peut décaler d'un jour.
// - COUNT (BIGINT) et NUMERIC deviennent des nombres. pg les renvoie en texte
//   par défaut, car ils peuvent dépasser la précision d'un nombre JavaScript :
//   aucun risque ici avec des montants à 2 décimales.
pg.types.setTypeParser(pg.types.builtins.DATE, (texte) => texte);
pg.types.setTypeParser(pg.types.builtins.INT8, (texte) => Number(texte));
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (texte) => Number(texte));

const pool = new pg.Pool();

/** Exécute une requête sur une connexion, et renvoie le même format que mysql.js. */
async function executer(connexion, texte, valeurs) {
  const resultat = await connexion.query(texte, valeurs);
  return { rows: resultat.rows, nb: resultat.rowCount, sql: { texte, valeurs } };
}

export function query(texte, valeurs = []) {
  return executer(pool, texte, valeurs);
}

/** Cf. db.js. */
export async function avecRole(role, travail) {
  const client = await pool.connect();
  let erreurConnexion;
  try {
    await client.query('BEGIN');
    // SET LOCAL ROLE ne dure que le temps de la transaction : la connexion,
    // partagée par le pool, redevient hotel_api pour la requête suivante.
    await client.query(`SET LOCAL ROLE ${role}`);
    const resultat = await travail((texte, valeurs = []) => executer(client, texte, valeurs));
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

// Morceaux de SQL qui s'écrivent différemment dans les deux SGBD (cf. db.js).
const sansAccents = (expression) =>
  `translate(lower(${expression}), 'àâäáãçéèêëíìîïñóòôöõúùûüÿ', 'aaaaaceeeeiiiinooooouuuuy')`;

export const dialecte = {
  entier: (parametre) => `CAST(${parametre} AS INT)`,
  texte: (parametre) => `CAST(${parametre} AS TEXT)`,
  joursEntre: (debut, fin) => `(${fin} - ${debut})`,
  plusJours: (date, n) => `(${date} + ${n})`,
  contient: (texte, recherche) =>
    `position(${sansAccents(`${recherche}::text`)} IN ${sansAccents(texte)}) > 0`,
  chambresLibres: (debut, fin) => `chambres_libres(${debut}, ${fin})`,
  async inserer(q, texte, valeurs, colonneId) {
    const { rows, sql } = await q(`${texte} RETURNING ${colonneId}`, valeurs);
    return { id: rows[0][colonneId], sql };
  },
};
