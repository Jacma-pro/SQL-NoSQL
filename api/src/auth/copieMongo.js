// La même donnée dans deux bases : les comptes sont dans la base SQL (source
// de vérité, utilisée pour la connexion) et RECOPIÉS dans MongoDB, sous forme
// de documents dénormalisés (l'employé et l'hôtel sont dans le document).
//
// Règle : une panne de MongoDB ne bloque jamais la base SQL. Si la copie
// échoue, la création du compte est quand même validée ; la copie sera
// rattrapée au prochain démarrage de l'API (copierTousLesComptes). C'est de
// la « cohérence à terme » : le E de BASE (cf. docs/comparatif-sql-nosql.md).
import { connexions, utilisateurs } from '../mongo.js';
import { enAuth, lireTous } from './comptes.js';

/** Document MongoDB d'un compte (déjà mis en forme par comptes.enForme). */
function versDocument(compte) {
  return { ...compte, maj_le: new Date() };
}

/**
 * Copie un compte dans MongoDB. Upsert : met à jour le document s'il existe
 * (même id_compte), le crée sinon. Renvoie true si la copie a réussi.
 */
export async function copierCompte(compte) {
  try {
    await utilisateurs.replaceOne({ id_compte: compte.id_compte }, versDocument(compte), { upsert: true });
    return true;
  } catch (err) {
    console.error(`Copie du compte ${compte.id_compte} dans MongoDB impossible :`, err.message);
    return false;
  }
}

/** Recopie tous les comptes. Lancé au démarrage, avec quelques essais. */
export async function copierTousLesComptes({ essais = 5, pause = 5000 } = {}) {
  for (let essai = 1; essai <= essais; essai += 1) {
    try {
      const comptes = await enAuth(lireTous);
      if (comptes.length > 0) {
        await utilisateurs.bulkWrite(comptes.map((c) => ({
          replaceOne: { filter: { id_compte: c.id_compte }, replacement: versDocument(c), upsert: true },
        })));
      }
      console.log(`Comptes recopiés dans MongoDB : ${comptes.length}`);
      return;
    } catch (err) {
      // 42P01 / 1146 : la table compte n'existe pas, la base locale est trop ancienne.
      if (err.code === '42P01' || err.errno === 1146) {
        console.error('Table compte absente : recréez la base (docker compose down -v, puis npm run dev).');
        return;
      }
      console.error(`Copie des comptes dans MongoDB, essai ${essai}/${essais} :`, err.message);
      if (essai < essais) await new Promise((r) => { setTimeout(r, pause); });
    }
  }
}

/**
 * Note une tentative de connexion. Jamais bloquant : si MongoDB est arrêté,
 * on se connecte quand même, l'historique a juste un trou.
 */
export async function noterConnexion({ identifiant, compte, reussie, motif, ip }) {
  try {
    await connexions.insertOne({
      identifiant,
      id_compte: compte?.id_compte ?? null,
      profil: compte?.profil ?? null,
      reussie,
      ...(motif && { motif }),
      ip,
      le: new Date(),
    });
  } catch (err) {
    console.error('Historique des connexions indisponible :', err.message);
  }
}
