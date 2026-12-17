// Vérification des entrées. Chaque fonction renvoie la valeur nettoyée, ou
// lève une ErreurApi 400. La base a aussi ses contraintes : ici, on veut
// surtout un message clair pour l'utilisateur.
import { ErreurApi } from './erreurs.js';

const ENTIER_MAX = 2147483647; // limite du type INT de PostgreSQL

/** Entier strictement positif (refuse "1e2", "-1", "abc", 1.5…). */
export function lireEntier(valeur, nom) {
  const texte = String(valeur ?? '');
  if (!/^\d+$/.test(texte) || Number(texte) === 0 || Number(texte) > ENTIER_MAX) {
    throw new ErreurApi(400, `${nom} : un entier positif est attendu`);
  }
  return Number(texte);
}

/** Date "AAAA-MM-JJ" qui existe vraiment (refuse "2026-02-30"). */
export function lireDate(valeur, nom) {
  const texte = String(valeur ?? '');
  const date = new Date(`${texte}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(texte) ||
    Number.isNaN(date.getTime()) ||
    !date.toISOString().startsWith(texte)
  ) {
    throw new ErreurApi(400, `${nom} : une date AAAA-MM-JJ est attendue`);
  }
  return texte;
}

/** Période de séjour. Même règle que CHECK (date_fin > date_debut). */
export function lirePeriode({ arrivee, depart }) {
  const periode = { arrivee: lireDate(arrivee, 'Arrivée'), depart: lireDate(depart, 'Départ') };
  if (periode.depart <= periode.arrivee) {
    throw new ErreurApi(400, "La date de départ doit être après la date d'arrivée");
  }
  return periode;
}

/** Montant positif, 2 décimales au plus, renvoyé en texte (type NUMERIC). */
export function lireMontant(valeur) {
  const texte = String(valeur ?? '').replace(',', '.');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(texte) || Number(texte) === 0) {
    throw new ErreurApi(400, 'Montant : un nombre positif est attendu');
  }
  return texte;
}

/** Une valeur parmi une liste fermée (les mêmes que les CHECK de la base). */
export function lireChoix(valeur, choix, nom) {
  if (!choix.includes(valeur)) {
    throw new ErreurApi(400, `${nom} : valeur attendue parmi ${choix.join(', ')}`);
  }
  return valeur;
}

function lireTexte(valeur, nom, longueurMax) {
  const texte = typeof valeur === 'string' ? valeur.trim() : '';
  if (!texte) throw new ErreurApi(400, `${nom} : champ obligatoire`);
  if (texte.length > longueurMax) {
    throw new ErreurApi(400, `${nom} : ${longueurMax} caractères au maximum`);
  }
  return texte;
}

/** Coordonnées d'un client. Le téléphone est facultatif (null si vide). */
export function lireClient(corps) {
  const { nom, prenom, email, telephone } = corps ?? {};
  const client = {
    nom: lireTexte(nom, 'Nom', 100),
    prenom: lireTexte(prenom, 'Prénom', 100),
    email: lireTexte(email, 'E-mail', 255).toLowerCase(),
    telephone: telephone ? lireTexte(telephone, 'Téléphone', 20) : null,
  };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email)) {
    throw new ErreurApi(400, 'E-mail : adresse invalide');
  }
  if (client.telephone && !/^\+?[\d\s.()-]{6,}$/.test(client.telephone)) {
    throw new ErreurApi(400, 'Téléphone : numéro invalide');
  }
  return client;
}
