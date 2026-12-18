// Collection « avis » : règles et index. Les données sont dans 50_hotel.js.

// 1. Les champs obligatoires. Les autres (tags, reponse…) restent libres.
db.createCollection("avis", {
  validator: {
    $jsonSchema: {
      required: ["id_sejour", "id_hotel", "auteur", "note", "commentaire", "cree_le"],
      properties: {
        id_sejour: { bsonType: "objectId" }, // le séjour avisé (collection sejours)
        id_hotel: { bsonType: "objectId" },  // son hôtel (collection hotels)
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

// 3. Les quatre avis de test sont insérés à la fin de 50_hotel.js : ils
//    citent un séjour et un hôtel par leur ObjectId, qui n'existent qu'une fois
//    ces documents créés.
