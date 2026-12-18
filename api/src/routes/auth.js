// Connexion du personnel.
//   POST /api/auth/connexion { identifiant, mot_de_passe } → { jeton, compte }
//   GET  /api/auth/moi  (avec le jeton)                    → { compte }
import { Router } from 'express';
import { ErreurApi } from '../erreurs.js';
import { enAuth, enForme, lireParIdentifiant } from '../auth/comptes.js';
import { noterConnexion } from '../auth/copieMongo.js';
import { exigerProfil } from '../auth/exigerProfil.js';
import { creerJeton } from '../auth/jeton.js';
import { EMPREINTE_FACTICE, verifier } from '../auth/motDePasse.js';

const router = Router();

// --- Limite des essais (force brute) ------------------------------------------
// Après 5 mots de passe faux pour un même identifiant, on refuse pendant
// 15 minutes. Gardé en mémoire : remis à zéro si l'API redémarre, et propre à
// un seul serveur. Suffisant ici ; en production, on le mettrait dans une base
// partagée.
const ESSAIS_MAX = 5;
const BLOCAGE_MS = 15 * 60 * 1000;
const echecs = new Map(); // identifiant → { nombre, premier }

function estBloque(identifiant) {
  const e = echecs.get(identifiant);
  if (!e) return false;
  if (Date.now() - e.premier > BLOCAGE_MS) {
    echecs.delete(identifiant);
    return false;
  }
  return e.nombre >= ESSAIS_MAX;
}

function noterEchec(identifiant) {
  const e = echecs.get(identifiant) ?? { nombre: 0, premier: Date.now() };
  e.nombre += 1;
  echecs.set(identifiant, e);
}

// --- Routes -------------------------------------------------------------------

router.post('/connexion', async (req, res) => {
  const { identifiant: saisi, mot_de_passe: motDePasse } = req.body ?? {};
  if (typeof saisi !== 'string' || typeof motDePasse !== 'string' || !saisi.trim() || !motDePasse) {
    throw new ErreurApi(400, 'Identifiant et mot de passe requis');
  }
  // Même identifiant quelle que soit la casse (MySQL l'ignore, PostgreSQL non).
  const identifiant = saisi.trim().toLowerCase().slice(0, 50);
  const { ip } = req;

  if (estBloque(identifiant)) {
    await noterConnexion({ identifiant, reussie: false, motif: 'bloque', ip });
    throw new ErreurApi(429, 'Trop d’essais : réessayez dans 15 minutes');
  }

  const ligne = await enAuth((q) => lireParIdentifiant(q, identifiant));
  // Toujours un calcul scrypt, même pour un identifiant inconnu (cf. motDePasse.js).
  const motDePasseJuste = await verifier(motDePasse, ligne?.mot_de_passe ?? EMPREINTE_FACTICE);

  let motif = null;
  if (!ligne) motif = 'inconnu';
  else if (!motDePasseJuste) motif = 'mot_de_passe';
  else if (!ligne.actif) motif = 'desactive';

  const compte = ligne ? enForme(ligne) : null;
  await noterConnexion({ identifiant, compte, reussie: !motif, motif, ip });

  if (motif) {
    noterEchec(identifiant);
    // Le même message dans tous les cas : on ne dit pas si l'identifiant existe.
    throw new ErreurApi(401, 'Identifiant ou mot de passe incorrect');
  }

  echecs.delete(identifiant);
  res.json({ data: { jeton: creerJeton(compte.id_compte), compte } });
});

router.get('/moi', exigerProfil('reception', 'direction', 'menage'), (req, res) => {
  res.json({ data: { compte: req.compte } });
});

export default router;
