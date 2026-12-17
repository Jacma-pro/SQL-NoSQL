// Utilisateur limité pour l'API : lecture/écriture sur la base « hotel » uniquement,
// jamais le super-utilisateur (même principe que hotel_api côté Postgres).
db.getSiblingDB("hotel").createUser({
  user: "hotel_api",
  pwd: process.env.HOTEL_API_PASSWORD,
  roles: [{ role: "readWrite", db: "hotel" }],
});
