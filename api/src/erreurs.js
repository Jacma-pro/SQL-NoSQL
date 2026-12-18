// Erreurs de l'API et leur traduction en réponses HTTP.

/** Erreur prévue, dont le message peut être montré à l'utilisateur. */
export class ErreurApi extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

// Erreurs MySQL (numéro errno) et leur équivalent PostgreSQL (SQLSTATE).
const ERREURS_MYSQL = {
  1644: 'P0001', // SIGNAL de nos procédures et triggers
  1062: '23505', // UNIQUE
  1451: '23503', // FOREIGN KEY (ligne encore référencée)
  1452: '23503', // FOREIGN KEY (référence inexistante)
  3819: '23514', // CHECK
  1406: '22001', // texte trop long
  1264: '22003', // nombre trop grand
};

// Contraintes UNIQUE dont on sait expliquer le refus à l'utilisateur.
const MESSAGES_UNIQUE = {
  uq_client_email: 'Un client utilise déjà cette adresse e-mail',
  uq_compte_identifiant: 'Cet identifiant est déjà pris',
  uq_compte_employe: 'Cet employé a déjà un compte',
};

/**
 * Traduit une erreur en { statut, message }.
 * Les codes à 5 caractères sont ceux de PostgreSQL (SQLSTATE) ; une erreur
 * MySQL est d'abord ramenée à son équivalent.
 */
export function traduireErreur(err) {
  if (err instanceof ErreurApi) return { statut: err.statut, message: err.message };

  let { code, constraint } = err;
  if (err.errno in ERREURS_MYSQL) {
    code = ERREURS_MYSQL[err.errno];
    // MySQL ne donne pas le nom de la contrainte à part : il est dans le message.
    constraint = Object.keys(MESSAGES_UNIQUE).find((nom) => err.message.includes(nom));
  }

  switch (code) {
    // RAISE EXCEPTION (ou SIGNAL) de nos procédures et triggers : le message est écrit par
    // nous, en français, pour être affiché (« il reste 130 € à payer… »).
    case 'P0001':
      return { statut: 409, message: err.message };
    case '23505': // UNIQUE
      return { statut: 409, message: MESSAGES_UNIQUE[constraint] ?? 'Cette donnée existe déjà' };
    case '23503': // FOREIGN KEY
      return { statut: 400, message: 'Un élément indiqué n’existe pas' };
    case '23514': // CHECK
    case '22001': // texte trop long
    case '22003': // nombre trop grand
      return { statut: 400, message: 'Une valeur saisie n’est pas acceptée' };
    default:
  }

  // Corps JSON illisible ou trop gros (levé par express.json()).
  if (err.type?.startsWith('entity.')) return { statut: err.status, message: 'Requête illisible' };

  // Tout le reste : message générique, on ne divulgue pas la structure de la base.
  return { statut: 500, message: 'Erreur interne du serveur' };
}
