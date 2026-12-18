// Accès à la base : PostgreSQL ou MySQL, selon la variable SGBD du .env.
//
// Les deux fichiers de bases/ offrent la même interface : les routes ne savent
// pas quelle base elles utilisent, sauf pour les quelques morceaux de SQL qui
// s'écrivent différemment (dialecte, ci-dessous).
import * as postgres from './bases/postgres.js';
import * as mysql from './bases/mysql.js';

// Une faute de frappe (« mysq ») arrête l'API au démarrage, au lieu de la
// lancer sans prévenir sur l'autre base.
export const SGBD = process.env.SGBD || 'postgres';
if (!['postgres', 'mysql'].includes(SGBD)) {
  throw new Error(`SGBD="${SGBD}" inconnu dans le .env : postgres ou mysql attendu`);
}
const base = SGBD === 'mysql' ? mysql : postgres;

// Rôles créés par sql/05_roles.sql (et sql/mysql/05_roles.sql). Cette liste
// fermée est la seule source du nom injecté dans SET ROLE, qui n'accepte pas
// de paramètre.
// role_auth : connexion et gestion des comptes (api/src/auth/).
const ROLES = ['role_reception', 'role_direction', 'role_menage', 'role_auth'];

/**
 * Exécute une requête PARAMÉTRÉE et renvoie { rows, nb, sql } :
 * les lignes, le nombre de lignes lues ou modifiées, et la requête elle-même.
 *
 * @param {string} texte   requête avec des marqueurs $1, $2… (jamais de concaténation)
 * @param {Array}  valeurs valeurs des marqueurs, envoyées séparément au serveur
 */
export function query(texte, valeurs = []) {
  return base.query(texte, valeurs);
}

/**
 * Exécute `travail` dans UNE transaction, avec les droits d'un rôle métier.
 * Si une étape échoue, tout est annulé (ROLLBACK) et l'erreur est relancée.
 *
 *   await avecRole('role_reception', async (q) => {
 *     await q('INSERT …', […]);
 *     await q('UPDATE …', […]);
 *   });
 */
export function avecRole(role, travail) {
  if (!ROLES.includes(role)) throw new Error(`Rôle inconnu : ${role}`);
  return base.avecRole(role, travail);
}

/**
 * Morceaux de SQL propres à chaque SGBD :
 * - entier($1), texte($1)  : type d'un paramètre. Nécessaire en PostgreSQL
 *   quand il apparaît seul (« $1 IS NULL ») : sinon, il ne sait pas son type.
 * - joursEntre(debut, fin) : nombre de jours entre deux dates
 * - plusJours(date, n)     : date + n jours
 * - contient(texte, recherche) : recherche sans casse ni accents
 * - chambresLibres(debut, fin) : à mettre dans un FROM (colonnes de chambres_libres())
 * - inserer(q, texte, valeurs, colonneId) : INSERT qui renvoie { id, sql }
 */
export const dialecte = base.dialecte;
