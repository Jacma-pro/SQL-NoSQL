// Connexion à MongoDB. Les identifiants viennent de docker-compose.yml.
import { MongoClient } from 'mongodb';

const client = new MongoClient(`mongodb://${process.env.MONGO_HOST}:27017`, {
  auth: { username: process.env.MONGO_USER, password: process.env.MONGO_PASSWORD },
  authSource: process.env.MONGO_DATABASE, // base où hotel_api a été créé
  serverSelectionTimeoutMS: 3000, // si MongoDB est arrêté, erreur après 3 secondes
});

export const avis = client.db(process.env.MONGO_DATABASE).collection('avis');
