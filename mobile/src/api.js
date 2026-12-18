// Accès à l'API, à travers le serveur Expo (cf. metro.config.js).
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Dans le navigateur, l'adresse relative suffit. Sur un téléphone, hostUri est
// l'adresse du serveur Expo lue dans le QR code (ex. « 192.168.1.20:8081 »).
const BASE = Platform.OS === 'web' ? '' : `http://${Constants.expoConfig?.hostUri}`;

// Jeton de connexion, gardé en mémoire seulement : fermer l'appli déconnecte.
// (Le garder entre deux lancements demanderait expo-secure-store, le coffre
// chiffré du téléphone, jamais un simple fichier.)
let jeton = null;
let surExpiration = () => {};

export function definirJeton(nouveau) {
  jeton = nouveau;
}

/** Fonction appelée quand l'API refuse le jeton (expiré, compte désactivé). */
export function quandSessionExpire(rappel) {
  surExpiration = rappel;
}

/** Appelle une route et renvoie `data`. Lève une erreur avec le message de l'API. */
export async function appelerApi(chemin, methode = 'GET', donnees) {
  let reponse;
  try {
    reponse = await fetch(BASE + chemin, {
      method: methode,
      headers: {
        ...(donnees && { 'Content-Type': 'application/json' }),
        ...(jeton && { Authorization: `Bearer ${jeton}` }),
      },
      body: donnees && JSON.stringify(donnees),
    });
  } catch {
    throw new Error('Connexion impossible. Vérifiez le réseau puis réessayez.');
  }
  const corps = await reponse.json().catch(() => null);
  if (reponse.status === 401 && jeton) {
    jeton = null;
    surExpiration();
  }
  if (!reponse.ok || !corps) throw new Error(corps?.erreur ?? `Erreur ${reponse.status}`);
  return corps.data;
}
