// Gestion des comptes du personnel, réservée à la direction.
//   GET   /api/direction/comptes      comptes, et employés qui n'en ont pas
//   POST  /api/direction/comptes      { id_employe, identifiant, mot_de_passe, profil }
//   PATCH /api/direction/comptes/:id  { mot_de_passe?, profil?, actif? }
//
// Chaque écriture se fait d'abord dans la base SQL (source de vérité), puis le
// compte est recopié dans MongoDB (copieMongo.js). La réponse dit si la copie
// a réussi : `copie_mongo`.
import { Router } from 'express';
import { dialecte } from '../db.js';
import { ErreurApi } from '../erreurs.js';
import { enAuth, lireParId, lireTous } from '../auth/comptes.js';
import { copierCompte } from '../auth/copieMongo.js';
import { hacher } from '../auth/motDePasse.js';
import { lireChoix, lireEntier } from '../validation.js';

const router = Router();
const PROFILS = ['reception', 'direction', 'menage'];

function lireIdentifiant(valeur) {
  const texte = typeof valeur === 'string' ? valeur.trim().toLowerCase() : '';
  if (!/^[a-z0-9._-]{3,50}$/.test(texte)) {
    throw new ErreurApi(400, 'Identifiant : 3 à 50 caractères (lettres, chiffres, . _ -)');
  }
  return texte;
}

function lireMotDePasse(valeur) {
  if (typeof valeur !== 'string' || valeur.length < 10 || valeur.length > 200) {
    throw new ErreurApi(400, 'Mot de passe : 10 caractères au moins');
  }
  return valeur;
}

router.get('/', async (req, res) => {
  const data = await enAuth(async (q) => {
    const comptes = await lireTous(q);
    const { rows: sansCompte } = await q(
      `SELECT e.id_employe, e.nom, e.prenom, e.poste, e.id_hotel
         FROM employe e
        WHERE NOT EXISTS (SELECT 1 FROM compte c WHERE c.id_employe = e.id_employe)
        ORDER BY e.id_hotel, e.nom`
    );
    return { comptes, employes_sans_compte: sansCompte };
  });
  res.json({ data });
});

router.post('/', async (req, res) => {
  const corps = req.body ?? {};
  const idEmploye = lireEntier(corps.id_employe, 'Employé');
  const identifiant = lireIdentifiant(corps.identifiant);
  const empreinte = await hacher(lireMotDePasse(corps.mot_de_passe));
  const profil = lireChoix(corps.profil, PROFILS, 'Profil');

  const compte = await enAuth(async (q) => {
    const { id } = await dialecte.inserer(
      q,
      `INSERT INTO compte (id_employe, identifiant, mot_de_passe, profil)
       VALUES ($1, $2, $3, $4)`,
      [idEmploye, identifiant, empreinte, profil],
      'id_compte'
    );
    return lireParId(q, id);
  });

  const copie = await copierCompte(compte);
  res.status(201).json({ data: { compte, copie_mongo: copie } });
});

router.patch('/:id', async (req, res) => {
  const idCompte = lireEntier(req.params.id, 'Compte');
  const corps = req.body ?? {};

  // Seuls les champs envoyés sont modifiés.
  const champs = [];
  const valeurs = [];
  if (corps.mot_de_passe !== undefined) {
    valeurs.push(await hacher(lireMotDePasse(corps.mot_de_passe)));
    champs.push(`mot_de_passe = $${valeurs.length}`);
  }
  if (corps.profil !== undefined) {
    valeurs.push(lireChoix(corps.profil, PROFILS, 'Profil'));
    champs.push(`profil = $${valeurs.length}`);
  }
  if (corps.actif !== undefined) {
    if (typeof corps.actif !== 'boolean') throw new ErreurApi(400, 'Actif : true ou false attendu');
    // Un directeur qui se désactive lui-même ne pourrait plus rien réparer.
    if (!corps.actif && idCompte === req.compte.id_compte) {
      throw new ErreurApi(409, 'Vous ne pouvez pas désactiver votre propre compte');
    }
    valeurs.push(corps.actif);
    champs.push(`actif = $${valeurs.length}`);
  }
  if (champs.length === 0) throw new ErreurApi(400, 'Rien à modifier');

  const compte = await enAuth(async (q) => {
    // Les noms de colonnes viennent de la liste ci-dessus, jamais de la saisie.
    valeurs.push(idCompte);
    await q(`UPDATE compte SET ${champs.join(', ')} WHERE id_compte = $${valeurs.length}`, valeurs);
    // Relu plutôt que compter les lignes modifiées : MySQL compte 0 si la
    // nouvelle valeur est la même que l'ancienne.
    const relu = await lireParId(q, idCompte);
    if (!relu) throw new ErreurApi(404, 'Compte introuvable');
    return relu;
  });

  const copie = await copierCompte(compte);
  res.json({ data: { compte, copie_mongo: copie } });
});

export default router;
