// Session du personnel connecté : le jeton renvoyé par POST /api/auth/connexion
// et le compte (nom, profil, hôtel).
//
// Gardée dans sessionStorage : elle disparaît quand on ferme l'onglet, ce qui
// convient à un poste de réception partagé. Comme tout ce qui est lisible en
// JavaScript, un script injecté (XSS) pourrait la lire : React échappe déjà
// tout ce qu'il affiche, et le jeton expire après 8 heures.
const CLE = 'hotel.session';

/** { jeton, compte } ou null si personne n'est connecté. */
export function lireSession() {
  try {
    return JSON.parse(sessionStorage.getItem(CLE));
  } catch {
    return null;
  }
}

export function enregistrerSession(session) {
  sessionStorage.setItem(CLE, JSON.stringify(session));
}

export function oublierSession() {
  sessionStorage.removeItem(CLE);
}

/** Page d'accueil de chaque profil, après la connexion. */
export function accueilDuProfil(profil) {
  return profil === 'direction' ? '/reception/direction' : '/reception';
}
