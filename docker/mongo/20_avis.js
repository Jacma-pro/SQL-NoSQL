// Collection « avis » : règles et index.

// 1. Les champs obligatoires. Les autres (tags, reponse…) restent libres.
db.createCollection("avis", {
  validator: {
    $jsonSchema: {
      required: ["id_sejour", "id_hotel", "auteur", "note", "commentaire", "cree_le"],
      properties: {
        id_sejour: { bsonType: "int" },
        id_hotel: { bsonType: "int" },
        auteur: { bsonType: "string" },
        note: { bsonType: "int", minimum: 1, maximum: 5 },
        commentaire: { bsonType: "string" },
        cree_le: { bsonType: "date" },
      },
    },
  },
});

// 2. Les index : un seul avis par séjour, et une liste rapide par hôtel.
db.avis.createIndex({ id_sejour: 1 }, { unique: true });
db.avis.createIndex({ id_hotel: 1, cree_le: -1 });
