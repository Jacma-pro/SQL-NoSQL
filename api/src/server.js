// Point d'entrée de l'API Express.
import express from 'express';
import routesSante from './routes/sante.js';
import routesHotels from './routes/hotels.js';
import routesCategories from './routes/categories.js';
import routesPrestations from './routes/prestations.js';
import routesReservations from './routes/reservations.js';
import routesReception from './routes/reception.js';
import routesDirection from './routes/direction.js';
import routesMenage from './routes/menage.js';
import routesDemoInjection from './routes/demo-injection.js';
import { traduireErreur } from './erreurs.js';

const app = express();
app.use(express.json());

app.use('/api/sante', routesSante);
app.use('/api/hotels', routesHotels);
app.use('/api/categories', routesCategories);
app.use('/api/prestations', routesPrestations);
app.use('/api/reservations', routesReservations);
app.use('/api/reception', routesReception);
app.use('/api/direction', routesDirection);
app.use('/api/menage', routesMenage);

// Démo d'injection SQL (docs/injection-sql.md) : désactivée par défaut, et
// seulement pour une démonstration en local.
if (process.env.DEMO_INJECTION === '1') {
  app.use('/api/demo-injection', routesDemoInjection);
  console.warn('⚠️ DEMO_INJECTION=1 : la route volontairement vulnérable est active');
}

// Gestionnaire d'erreurs : Express 5 y envoie automatiquement les erreurs des
// routes async. Les erreurs prévues gardent leur message ; pour les autres, le
// détail reste dans les logs du serveur (cf. erreurs.js).
app.use((err, req, res, next) => {
  const { statut, message } = traduireErreur(err);
  if (statut >= 500) console.error(err);
  res.status(statut).json({ erreur: message });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`API à l'écoute sur le port ${port}`);
});
