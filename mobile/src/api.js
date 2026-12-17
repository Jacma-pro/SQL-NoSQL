// Accès à l'API, à travers le serveur Expo (cf. metro.config.js).
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Dans le navigateur, l'adresse relative suffit. Sur un téléphone, hostUri est
// l'adresse du serveur Expo lue dans le QR code (ex. « 192.168.1.20:8081 »).
const BASE = Platform.OS === 'web' ? '' : `http://${Constants.expoConfig?.hostUri}`;

/** Appelle une route et renvoie `data`. Lève une erreur avec le message de l'API. */
export async function appelerApi(chemin, methode = 'GET') {
  let reponse;
  try {
    reponse = await fetch(BASE + chemin, { method: methode });
  } catch {
    throw new Error('Connexion impossible. Vérifiez le réseau puis réessayez.');
  }
  const corps = await reponse.json().catch(() => null);
  if (!reponse.ok || !corps) throw new Error(corps?.erreur ?? `Erreur ${reponse.status}`);
  return corps.data;
}
