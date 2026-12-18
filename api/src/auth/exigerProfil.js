// Middleware Express : protège un groupe de routes.
//
//   app.use('/api/direction', exigerProfil('direction'), routesDirection);
//
// 1. Lit le jeton dans l'en-tête « Authorization: Bearer <jeton> ».
// 2. Vérifie sa signature et sa date de fin (jeton.js) : sinon 401.
// 3. Relit le compte dans la base : supprimé ou désactivé → 401.
// 4. Compare son profil à ceux autorisés : sinon 403.
// Le compte est ensuite disponible dans les routes : req.compte.
//
// 401 = « je ne sais pas qui tu es » ; 403 = « je sais qui tu es, et c'est non ».
import { ErreurApi } from '../erreurs.js';
import { enAuth, lireParId } from './comptes.js';
import { lireJeton } from './jeton.js';

export function exigerProfil(...profils) {
  return async (req, res, next) => {
    const [type, jeton] = (req.get('Authorization') ?? '').split(' ');
    const idCompte = type === 'Bearer' && jeton ? lireJeton(jeton) : null;
    if (!idCompte) throw new ErreurApi(401, 'Connexion requise');

    const compte = await enAuth((q) => lireParId(q, idCompte));
    if (!compte?.actif) throw new ErreurApi(401, 'Compte désactivé : reconnectez-vous');
    if (!profils.includes(compte.profil)) {
      throw new ErreurApi(403, 'Votre profil ne donne pas accès à cette page');
    }

    req.compte = compte;
    next();
  };
}
