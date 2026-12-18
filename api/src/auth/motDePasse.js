// Mots de passe : on ne stocke jamais le mot de passe, seulement son empreinte.
//
// Format stocké dans compte.mot_de_passe : « scrypt$<sel>$<empreinte> » (hexa).
// - scrypt : fonction de hachage LENTE exprès (et gourmande en mémoire). Un
//   attaquant qui vole la table doit refaire ce calcul pour chaque essai.
// - sel : 16 octets aléatoires, différents pour chaque compte. Deux comptes au
//   même mot de passe n'ont pas la même empreinte, et les tables d'empreintes
//   précalculées (« rainbow tables ») ne servent à rien.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const LONGUEUR = 64; // octets d'empreinte

/** Empreinte d'un nouveau mot de passe, à stocker dans compte.mot_de_passe. */
export async function hacher(motDePasse) {
  const sel = randomBytes(16);
  const empreinte = await scryptAsync(motDePasse, sel, LONGUEUR);
  return `scrypt$${sel.toString('hex')}$${empreinte.toString('hex')}`;
}

/** true si le mot de passe correspond à l'empreinte stockée. */
export async function verifier(motDePasse, stocke) {
  const [algo, selHex, empreinteHex] = String(stocke).split('$');
  if (algo !== 'scrypt' || !selHex || !empreinteHex) return false;
  const attendue = Buffer.from(empreinteHex, 'hex');
  const calculee = await scryptAsync(motDePasse, Buffer.from(selHex, 'hex'), attendue.length);
  // Comparaison en temps constant : un === s'arrête au premier octet différent,
  // et le temps de réponse dirait combien d'octets étaient justes.
  return calculee.length === attendue.length && timingSafeEqual(calculee, attendue);
}

// Empreinte d'un mot de passe que personne ne connaît. Quand l'identifiant
// n'existe pas, on vérifie quand même contre elle : la réponse prend le même
// temps, et on ne peut pas deviner quels identifiants existent.
export const EMPREINTE_FACTICE = await hacher(randomBytes(16).toString('hex'));
