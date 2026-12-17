// Accès à l'API, partagé par le site public et la réception :
// les deux interfaces lisent les mêmes routes, donc les mêmes données.
import { useCallback, useEffect, useState } from 'react';

/**
 * Appelle une route de l'API et renvoie le champ `data` de la réponse.
 * Lève une erreur avec le message renvoyé par l'API si la requête échoue.
 */
export async function appelerApi(url, options) {
  const reponse = await fetch(url, options);
  // Réponse sans JSON : l'API est arrêtée, c'est le proxy qui a répondu.
  const corps = await reponse.json().catch(() => null);
  if (!reponse.ok || !corps) {
    throw new Error(corps?.erreur || `Le serveur ne répond pas (erreur ${reponse.status})`);
  }
  return corps.data;
}

/** Envoie des données à l'API (POST par défaut, ou PUT pour une modification). */
export function envoyerApi(url, donnees = {}, methode = 'POST') {
  return appelerApi(url, {
    method: methode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(donnees),
  });
}

/**
 * Charge une route dans un composant : { donnees, erreur, recharger }.
 *
 * - `url` null : rien n'est chargé.
 * - `delai` (ms) : attend une pause dans la saisie avant d'appeler l'API.
 * - Pendant un rechargement, les anciennes données restent affichées.
 */
export function useApi(url, delai = 0) {
  const [etat, setEtat] = useState({ donnees: null, erreur: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!url) {
      setEtat({ donnees: null, erreur: null });
      return undefined;
    }
    // Une réponse arrivée après un changement d'URL est ignorée : sinon, une
    // requête lente pourrait écraser le résultat de la suivante.
    let actif = true;
    const minuterie = setTimeout(() => {
      appelerApi(url)
        .then((donnees) => actif && setEtat({ donnees, erreur: null }))
        .catch((e) => actif && setEtat({ donnees: null, erreur: e.message }));
    }, delai);
    return () => {
      actif = false;
      clearTimeout(minuterie);
    };
  }, [url, version, delai]);

  const recharger = useCallback(() => setVersion((v) => v + 1), []);
  return { ...etat, recharger };
}
