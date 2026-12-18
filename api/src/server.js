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
import routesAvis from './routes/avis.js';
import routesAuth from './routes/auth.js';
import routesComptes from './routes/comptes.js';
import { exigerProfil } from './auth/exigerProfil.js';
import { copierTousLesComptes } from './auth/copieMongo.js';
import { traduireErreur } from './erreurs.js';

const app = express();
app.use(express.json());

app.use('/api/sante', routesSante);
app.use('/api/hotels', routesHotels);
app.use('/api/categories', routesCategories);
app.use('/api/prestations', routesPrestations);
app.use('/api/reservations', routesReservations);
app.use('/api/avis', routesAvis);
app.use('/api/auth', routesAuth);

// Routes du personnel : connexion obligatoire (cf. auth/exigerProfil.js).
// La direction a aussi accès aux écrans de la réception et du ménage.
// Le profil choisit QUI peut appeler la route ; le rôle SQL de la route
// (SET ROLE) limite ensuite CE QUE la requête peut faire dans la base.
app.use('/api/reception', exigerProfil('reception', 'direction'), routesReception);
app.use('/api/direction/comptes', exigerProfil('direction'), routesComptes);
app.use('/api/direction', exigerProfil('direction'), routesDirection);
app.use('/api/menage', exigerProfil('menage', 'direction'), routesMenage);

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
  // Rattrape les copies MongoDB manquées (MongoDB arrêté pendant une création
  // de compte, par exemple). Ne bloque pas le démarrage.
  copierTousLesComptes();
});
