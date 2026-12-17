// Erreurs de l'API et leur traduction en réponses HTTP.

/** Erreur prévue, dont le message peut être montré à l'utilisateur. */
export class ErreurApi extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

/**
 * Traduit une erreur en { statut, message }.
 * Les codes à 5 caractères sont ceux de PostgreSQL (SQLSTATE).
 */
export function traduireErreur(err) {
  if (err instanceof ErreurApi) return { statut: err.statut, message: err.message };

  switch (err.code) {
    // RAISE EXCEPTION de nos procédures et triggers : le message est écrit par
    // nous, en français, pour être affiché (« il reste 130 € à payer… »).
    case 'P0001':
      return { statut: 409, message: err.message };
    case '23505': // UNIQUE
      return {
        statut: 409,
        message: err.constraint === 'uq_client_email'
          ? 'Un client utilise déjà cette adresse e-mail'
          : 'Cette donnée existe déjà',
      };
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
