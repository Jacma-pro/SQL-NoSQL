// Accès à MySQL (SGBD=mysql), base créée par scripts/migrer_vers_mysql.sh.
//
// Même interface que postgres.js. Les routes gardent les marqueurs $1, $2 de
// PostgreSQL : ils sont convertis ici en « ? », le marqueur de MySQL.
import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT) || 3306,
  database: process.env.MYSQL_DATABASE,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  // Même collation que la base : comparaisons sans casse ni accents.
  charset: 'utf8mb4_0900_ai_ci',
  // Dates en texte ("2026-12-17") et DECIMAL en nombres, comme postgres.js.
  dateStrings: true,
  decimalNumbers: true,
  // Heure UTC, comme les dates importées depuis PostgreSQL.
  timezone: 'Z',
  // Connexion chiffrée (TLS). Sans elle, l'authentification par défaut de
  // MySQL 8 (caching_sha2_password) devrait faire transiter le mot de passe
  // avec une clé que personne ne vérifie. Le certificat, créé par MySQL lui-même
  // au premier démarrage, n'est signé par personne : on ne le vérifie pas.
  // Acceptable sur le réseau privé de Docker ; pas sur un serveur distant.
  ssl: { rejectUnauthorized: false },
});

/**
 * "… WHERE a = $1 AND b = $2 OR c = $1", [x, y]
 *   → "… WHERE a = ? AND b = ? OR c = ?", [x, y, x]
 * Un « ? » ne sert qu'une fois : une valeur utilisée deux fois est répétée.
 */
function versMysql(texte, valeurs) {
  const ordonnees = [];
  const converti = texte.replace(/\$(\d+)/g, (_, n) => {
    ordonnees.push(valeurs[Number(n) - 1]);
    return '?';
  });
  return { texte: converti, valeurs: ordonnees };
}

/**
 * Exécute une requête PRÉPARÉE (execute) : comme avec PostgreSQL, les valeurs
 * sont envoyées au serveur à part, jamais collées dans le texte SQL.
 * Renvoie { rows, nb, id, sql } : id = AUTO_INCREMENT créé par un INSERT.
 */
async function executer(connexion, texteInitial, valeursInitiales) {
  const sql = versMysql(texteInitial, valeursInitiales);
  // MySQL refuse un nombre JavaScript pour LIMIT ? : les entiers partent en texte.
  const valeurs = sql.valeurs.map((v) => (Number.isInteger(v) ? String(v) : v ?? null));
  const [resultat] = await connexion.execute(sql.texte, valeurs);
  if (Array.isArray(resultat)) return { rows: resultat, nb: resultat.length, sql };
  // INSERT, UPDATE, CALL : pas de lignes, un compte rendu.
  return { rows: [], nb: resultat.affectedRows, id: resultat.insertId, sql };
}

export function query(texte, valeurs = []) {
  return executer(pool, texte, valeurs);
}

/** Cf. db.js. */
export async function avecRole(role, travail) {
  const connexion = await pool.getConnection();
  let connexionSure = true;
  try {
    // En MySQL, SET ROLE dure jusqu'à la fin de la SESSION (pas de SET LOCAL) :
    // le finally le défait avant de rendre la connexion au pool.
    await connexion.query(`SET ROLE ${role}`);
    await connexion.beginTransaction();
    const resultat = await travail((texte, valeurs = []) => executer(connexion, texte, valeurs));
    await connexion.commit();
    return resultat;
  } catch (err) {
    await connexion.rollback().catch(() => { connexionSure = false; });
    throw err;
  } finally {
    // Retour aux rôles par défaut (role_public). Si ça échoue, la connexion
    // garde peut-être un rôle métier : on la détruit au lieu de la rendre.
    await connexion.query('SET ROLE DEFAULT').catch(() => { connexionSure = false; });
    if (connexionSure) connexion.release();
    else connexion.destroy();
  }
}

export const dialecte = {
  entier: (parametre) => `CAST(${parametre} AS SIGNED)`,
  texte: (parametre) => `CAST(${parametre} AS CHAR)`,
  joursEntre: (debut, fin) => `DATEDIFF(${fin}, ${debut})`,
  plusJours: (date, n) => `(${date} + INTERVAL ${n} DAY)`,
  // LIKE suit la collation, qui ignore déjà la casse et les accents (LOCATE,
  // lui, tient compte des accents). Les « % » et « _ » saisis sont précédés
  // de « ! » (ESCAPE '!') : ils restent de simples caractères.
  contient: (texte, recherche) =>
    `${texte} LIKE CONCAT('%', REPLACE(REPLACE(REPLACE(${recherche}, '!', '!!'), '%', '!%'), '_', '!_'), '%') ESCAPE '!'`,
  // MySQL n'a pas de fonction qui renvoie une table : une sous-requête fait
  // le même travail, avec la fonction booléenne chambre_est_libre().
  chambresLibres: (debut, fin) => `(
    SELECT c.numero, c.etage, c.id_hotel, c.id_categorie,
           cat.libelle AS categorie, cat.tarif_nuit
      FROM chambre c
      JOIN categorie cat ON cat.id_categorie = c.id_categorie
     WHERE chambre_est_libre(c.numero, ${debut}, ${fin}))`,
  // Pas de RETURNING : l'identifiant créé est dans le compte rendu de l'INSERT.
  async inserer(q, texte, valeurs) {
    const { id, sql } = await q(texte, valeurs);
    return { id, sql };
  },
};
