// Collection « utilisateurs » : copie des comptes du personnel.
// La source de vérité est la table compte de PostgreSQL : l'API recopie ici
// chaque compte, avec son employé et son hôtel dedans, SANS le mot de passe.

// 1. Les règles
db.createCollection("utilisateurs", {
  validator: {
    $jsonSchema: {
      // Les 5 champs obligatoires
      required: ["identifiant", "profil", "actif", "employe", "maj_le"],

      // Le type de chaque champ
      properties: {
        identifiant: { bsonType: "string" },    // "mdubois"  → du texte
        profil:      { enum: ["reception", "direction", "menage"] }, // une des 3 valeurs, rien d'autre
        actif:       { bsonType: "bool" },      // true       → vrai ou faux
        maj_le:      { bsonType: "date" },      // une date

        // employe est une boîte : on décrit aussi ce qu'il y a dedans
        employe: {
          bsonType: "object",
          required: ["id_employe", "nom", "prenom", "hotel"],
          properties: {
            id_employe: { bsonType: "objectId" }, // l'employé (collection employes)
            nom:        { bsonType: "string" },
            prenom:     { bsonType: "string" },
            poste:      { bsonType: "string" },

            // hotel est une boîte dans la boîte
            hotel: {
              bsonType: "object",
              required: ["id_hotel", "nom"],
              properties: {
                id_hotel: { bsonType: "objectId" }, // l'hôtel (collection hotels)
                nom:      { bsonType: "string" },
              },
            },
          },
        },
      },
    },
  },
});

// 2. Les index : deux comptes ne peuvent pas avoir le même numéro ni le même identifiant
db.utilisateurs.createIndex({ identifiant: 1 }, { unique: true });
