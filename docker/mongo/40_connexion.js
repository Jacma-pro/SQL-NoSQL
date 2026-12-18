db.createCollection("connexions", {      // le nom EXACT de la collection
  validator: {
    $jsonSchema: {
      // Les champs obligatoires
      required: ["identifiant", "reussie", "ip", "le"],

      // Le type de chaque champ
      properties: {
        identifiant: { bsonType: "string" },       
        profil:      { enum: ["reception", "direction", "menage", null] }, 
        reussie:     { bsonType: "bool" },   
        motif:       { enum: ["inconnu", "mot_de_passe", "desactive", "bloque"] },   
        ip:          { bsonType: "string" },    
        le:          { bsonType: "date" },     

      },
    },
  },
});

// Index 1 : retrouver vite les connexions d'une personne, les plus récentes d'abord
db.connexions.createIndex({ identifiant: 1, le: -1 });

// Index 2 (TTL) : MongoDB supprime tout seul les connexions de plus de 90 jours
db.connexions.createIndex({ le: 1 }, { expireAfterSeconds: 7776000 });