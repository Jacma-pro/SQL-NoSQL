// Lecture des comptes dans la base SQL (source de vérité), avec role_auth :
// le seul rôle qui lit les empreintes des mots de passe (sql/05_roles.sql).
import { avecRole } from '../db.js';

export const enAuth = (travail) => avecRole('role_auth', travail);

// Un compte avec son employé et son hôtel : de quoi répondre au front et
// remplir le document MongoDB, sans jamais les salaires.
const SQL_COMPTE = `
  SELECT c.id_compte, c.identifiant, c.mot_de_passe, c.profil, c.actif,
         e.id_employe, e.nom, e.prenom, e.poste,
         h.id_hotel, h.nom AS hotel
    FROM compte c
    JOIN employe e ON e.id_employe = c.id_employe
    JOIN hotel h ON h.id_hotel = e.id_hotel`;

/** Met une ligne SQL en forme. L'empreinte n'en sort jamais. */
export function enForme(ligne) {
  return {
    id_compte: ligne.id_compte,
    identifiant: ligne.identifiant,
    profil: ligne.profil,
    actif: Boolean(ligne.actif), // MySQL renvoie 0 ou 1
    employe: {
      id_employe: ligne.id_employe,
      nom: ligne.nom,
      prenom: ligne.prenom,
      poste: ligne.poste,
      hotel: { id_hotel: ligne.id_hotel, nom: ligne.hotel },
    },
  };
}

/** Ligne brute (avec l'empreinte), pour la vérification du mot de passe. */
export async function lireParIdentifiant(q, identifiant) {
  const { rows } = await q(`${SQL_COMPTE} WHERE c.identifiant = $1`, [identifiant]);
  return rows[0] ?? null;
}

export async function lireParId(q, idCompte) {
  const { rows } = await q(`${SQL_COMPTE} WHERE c.id_compte = $1`, [idCompte]);
  return rows[0] ? enForme(rows[0]) : null;
}

export async function lireTous(q) {
  const { rows } = await q(`${SQL_COMPTE} ORDER BY h.id_hotel, c.profil, e.nom`);
  return rows.map(enForme);
}
