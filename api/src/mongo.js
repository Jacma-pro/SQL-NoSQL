// Connexion à MongoDB. Les identifiants viennent de docker-compose.yml.
import { MongoClient } from 'mongodb';

const client = new MongoClient(`mongodb://${process.env.MONGO_HOST}:27017`, {
  auth: { username: process.env.MONGO_USER, password: process.env.MONGO_PASSWORD },
  authSource: process.env.MONGO_DATABASE, // base où hotel_api a été créé
  serverSelectionTimeoutMS: 3000, // si MongoDB est arrêté, erreur après 3 secondes
});

const base = client.db(process.env.MONGO_DATABASE);

export const avis = base.collection('avis');
// Copie des comptes du personnel (la source de vérité reste la base SQL) et
// historique des tentatives de connexion. Collections créées par
// docker/mongo/30_utilisateurs.js et 40_connexions.js.
export const utilisateurs = base.collection('utilisateurs');
export const connexions = base.collection('connexions');
