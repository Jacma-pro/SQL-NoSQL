// Jetons de connexion (JWT, JSON Web Token).
//
// Un JWT, c'est trois morceaux en base64 séparés par des points :
//   en-tête (algorithme) . contenu ({ sub: "3", exp: … }) . signature
// Le contenu est LISIBLE par tout le monde (ce n'est pas chiffré), mais la
// signature est calculée avec JWT_SECRET, que seule l'API connaît : modifier
// le contenu (« sub: 1 ») casse la signature, et le jeton est refusé.
//
// Le jeton dit seulement QUI est connecté (sub = id_compte). Le profil et
// l'état actif sont relus dans la base à chaque requête (cf. exigerProfil.js) :
// un compte désactivé ou changé de profil l'est tout de suite, sans attendre
// la fin du jeton.
import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET;
// Sans secret, ou avec un secret trop court, l'API refuse de démarrer : mieux
// vaut une panne visible qu'une connexion que n'importe qui peut forger.
// La valeur d'exemple de .env.example est publique (elle est sur GitHub) : refusée aussi.
if (!SECRET || SECRET.length < 32 || SECRET.startsWith('change-moi')) {
  throw new Error('JWT_SECRET manquant, trop court ou laissé à sa valeur d’exemple dans le .env (openssl rand -hex 32)');
}

const DUREE = '8h'; // une journée de travail

export function creerJeton(idCompte) {
  return jwt.sign({}, SECRET, { subject: String(idCompte), expiresIn: DUREE, algorithm: 'HS256' });
}

/** id_compte contenu dans le jeton, ou null s'il est faux, modifié ou expiré. */
export function lireJeton(jeton) {
  try {
    // algorithms : on n'accepte QUE HS256. Sans ça, un jeton qui annonce
    // « alg: none » (pas de signature) pourrait être accepté par d'anciennes
    // bibliothèques.
    const contenu = jwt.verify(jeton, SECRET, { algorithms: ['HS256'] });
    const id = Number(contenu.sub);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
