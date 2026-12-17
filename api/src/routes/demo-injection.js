// DÉMO PÉDAGOGIQUE : injection SQL (cours « 04 Injection SQL »).
//
// La même recherche de client écrite deux fois :
//   GET /api/demo-injection/vulnerable?nom=…  la saisie est COLLÉE dans la requête
//   GET /api/demo-injection/securisee?nom=…   requête préparée : $1 + valeurs à part
//
// ⚠️ Ces routes n'existent que si DEMO_INJECTION=1 dans le .env (cf. server.js).
// Ne jamais l'activer ailleurs qu'en local. Scénario : docs/injection-sql.md.
//
// Même pour la démo, les dégâts restent limités par la base elle-même :
// - la requête tourne avec role_reception : pas de salaires, pas de suppression ;
// - la transaction est en LECTURE SEULE (PostgreSQL) et une requête préparée
//   MySQL n'accepte qu'une instruction : « '; UPDATE … » est refusé.
import { Router } from 'express';
import { SGBD, avecRole } from '../db.js';

const router = Router();

// Une erreur SQL est renvoyée telle quelle : c'est le but de la démo de voir
// ce que la base refuse. (Les vraies routes ne montrent jamais ces messages.)
async function executer(res, travail) {
  try {
    const { rows, sql } = await avecRole('role_reception', async (q) => {
      if (SGBD === 'postgres') await q('SET TRANSACTION READ ONLY');
      return travail(q);
    });
    res.json({ data: rows, sql });
  } catch (err) {
    res.status(400).json({ erreur: err.message });
  }
}

// ❌ VULNÉRABLE : la saisie est collée dans le texte SQL. Une apostrophe dans
// `nom` termine la chaîne, et la suite est lue comme du CODE SQL.
router.get('/vulnerable', (req, res) => {
  const nom = String(req.query.nom ?? '');
  return executer(res, (q) => q(
    `SELECT id_client, nom, prenom, email FROM client
      WHERE supprime_le IS NULL AND nom = '${nom}'`
  ));
});

// ✅ SÉCURISÉE : $1 est un emplacement. La saisie part à part, et reste une
// simple DONNÉE : la base cherche un client qui s'appelle vraiment « x' OR … ».
router.get('/securisee', (req, res) => {
  const nom = String(req.query.nom ?? '');
  return executer(res, (q) => q(
    `SELECT id_client, nom, prenom, email FROM client
      WHERE supprime_le IS NULL AND nom = $1`,
    [nom]
  ));
});

export default router;
