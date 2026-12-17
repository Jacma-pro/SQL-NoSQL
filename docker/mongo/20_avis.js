// Collection « avis » : règles, index et données de test.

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

// 3. Quatre avis de test.
const ilYA = (jours) => new Date(Date.now() - jours * 24 * 60 * 60 * 1000);

db.avis.insertMany([
  {
    id_sejour: 1, id_hotel: 1, auteur: "Camille L.", note: 4,
    commentaire: "Chambre petite mais très propre.",
    tags: ["propreté", "emplacement"],
    cree_le: ilYA(35),
  },
  {
    id_sejour: 3, id_hotel: 1, auteur: "Inès D.", note: 5,
    commentaire: "Accueil parfait, nous reviendrons !",
    tags: ["accueil", "petit-déjeuner"],
    reponse: { auteur: "Claire, directrice", texte: "Merci Inès !" },
    cree_le: ilYA(18),
  },
  {
    id_sejour: 5, id_hotel: 1, auteur: "Thomas B.", note: 3,
    commentaire: "Bon lit, mais la rue est bruyante.",
    cree_le: ilYA(7),
  },
  {
    id_sejour: 6, id_hotel: 2, auteur: "Anna K.", note: 5,
    commentaire: "Très calme, avec une belle vue.",
    tags: ["calme", "vue"],
    cree_le: ilYA(16),
  },
]);
