// Serveur de développement d'Expo (Metro), avec un relais vers notre API.
//
// Un téléphone ne peut pas appeler « localhost:3000 » : ce serait lui-même.
// L'appli appelle donc le serveur Expo, qu'elle joint déjà (Wi-Fi ou tunnel),
// et ce serveur transmet à l'API. Même idée que le proxy de web/vite.config.js.
const http = require('http');
const { getDefaultConfig } = require('expo/metro-config');

const API_URL = process.env.API_URL || 'http://127.0.0.1:3000';

// SEULES les routes utiles au ménage sont relayées : le serveur Expo est
// visible sur le réseau, et les autres routes (clients, salaires…) ne sont pas
// encore protégées.
const ROUTES = [
  ['GET', /^\/api\/hotels$/],
  ['GET', /^\/api\/menage\/hotels\/\d+\/interventions$/],
  ['POST', /^\/api\/menage\/interventions\/\d+\/terminer$/],
];

function repondreErreur(res, statut, erreur) {
  res.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ erreur }));
}

function relais(req, res, suivant) {
  if (!req.url.startsWith('/api/')) return suivant();
  if (!ROUTES.some(([methode, route]) => req.method === methode && route.test(req.url))) {
    return repondreErreur(res, 404, 'Route inconnue');
  }
  // Aucune de ces routes n'attend de corps : on ne transmet que l'adresse.
  const requete = http.request(API_URL + req.url, { method: req.method }, (reponse) => {
    res.writeHead(reponse.statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    reponse.pipe(res);
  });
  requete.on('error', () => repondreErreur(res, 502, 'API injoignable : le projet est-il lancé (npm run dev) ?'));
  requete.end();
}

const config = getDefaultConfig(__dirname);
const enhancePrecedent = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, serveur) => {
  const suite = enhancePrecedent ? enhancePrecedent(middleware, serveur) : middleware;
  return (req, res, next) => relais(req, res, () => suite(req, res, next));
};

module.exports = config;
