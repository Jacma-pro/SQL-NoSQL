// Collections de l'hôtel : les MÊMES données que sql/02_seed.sql, rangées en
// documents. MongoDB est une base de démonstration indépendante : l'application
// ne s'en sert pas. Les requêtes de démo sont dans docs/mongodb-requetes.md.
//
// Choix de modélisation (détaillés dans docs/mongodb.md) :
//   - chaque document a un _id de type ObjectId, créé par MongoDB ;
//   - une RÉFÉRENCE (id_client, id_hotel, id_employe…) contient l'ObjectId du
//     document lié ;
//   - IMBRIQUÉ quand la donnée n'existe pas sans son parent et reste petite :
//     les chambres dans leur hôtel, les consommations et paiements dans leur
//     séjour (ces sous-documents n'ont pas d'_id) ;
//   - COPIE figée quand on veut garder la valeur du moment : le tarif de la
//     chambre et le prix des prestations sont copiés dans le séjour.
//
// Ordre d'insertion : d'abord les documents parents, on récupère leur _id
// (insertOne(...).insertedId), puis on s'en sert dans les documents qui les
// citent. Les numéros du seed SQL (client 3, séjour 8…) ne servent QU'À faire
// ces liens dans ce script : ils ne sont pas enregistrés dans MongoDB.
//
// Les dates sont RELATIVES, comme dans le seed SQL : jour(-2) = avant-hier.

const aujourdhui = new Date();
const minuit = Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth(), aujourdhui.getUTCDate());
const jour = (n) => new Date(minuit + n * 24 * 60 * 60 * 1000);

// Pour les champs « nombre » : un prix comme 75 est un entier, 9.5 un décimal.
const nombre = { bsonType: ["int", "long", "double", "decimal"] };
const objectId = { bsonType: "objectId" };


// =============================================================================
// 1. LES RÈGLES ($jsonSchema) ET LES INDEX
// =============================================================================

db.createCollection("categories", {
  validator: { $jsonSchema: {
    required: ["libelle", "tarif_nuit"],
    properties: {
      _id:         objectId,
      libelle:     { bsonType: "string" },
      description: { bsonType: "string" },
      tarif_nuit:  { ...nombre, minimum: 0, exclusiveMinimum: true },  // CHECK (tarif_nuit > 0)
    },
  } },
});
db.categories.createIndex({ libelle: 1 }, { unique: true });

db.createCollection("prestations", {
  validator: { $jsonSchema: {
    required: ["libelle", "prix_unitaire"],
    properties: {
      _id:           objectId,
      libelle:       { bsonType: "string" },
      prix_unitaire: { ...nombre, minimum: 0 },
    },
  } },
});
db.prestations.createIndex({ libelle: 1 }, { unique: true });

// Un hôtel et SES chambres : une chambre n'existe pas sans son hôtel, et il y
// en a un nombre limité. La catégorie est copiée dans chaque chambre.
db.createCollection("hotels", {
  validator: { $jsonSchema: {
    required: ["nom", "adresse", "chambres"],
    properties: {
      _id:       objectId,
      nom:       { bsonType: "string" },
      adresse:   { bsonType: "string" },
      directeur: {
        bsonType: "object",
        required: ["id_employe", "nom", "prenom"],
        properties: { id_employe: objectId },
      },
      chambres: {
        bsonType: "array",
        items: {
          bsonType: "object",
          required: ["numero", "etage", "etat", "categorie"],
          properties: {
            numero:    { bsonType: "int", minimum: 1 },
            etage:     { bsonType: "int" },
            etat:      { enum: ["propre", "sale", "maintenance"] },
            categorie: {
              bsonType: "object",
              required: ["id_categorie", "libelle", "tarif_nuit"],
              properties: { id_categorie: objectId },
            },
          },
        },
      },
    },
  } },
});
// Le numéro de chambre est une donnée métier (« la 102 »), pas un _id : il
// reste un nombre. Index sur un champ d'un tableau (« multikey ») : un numéro
// ne peut pas être dans deux hôtels, comme la clé primaire chambre.numero en SQL.
db.hotels.createIndex({ "chambres.numero": 1 }, { unique: true });
db.hotels.createIndex({ nom: 1 }, { unique: true });

// Les employés : une collection à part, car le responsable est un autre
// employé (référence vers la même collection, comme l'auto-jointure SQL).
db.createCollection("employes", {
  validator: { $jsonSchema: {
    required: ["nom", "prenom", "poste", "salaire", "id_hotel"],
    properties: {
      _id:            objectId,
      nom:            { bsonType: "string" },
      prenom:         { bsonType: "string" },
      poste:          { bsonType: "string" },
      salaire:        { ...nombre, minimum: 0, exclusiveMinimum: true },
      id_hotel:       objectId,
      id_responsable: { bsonType: ["objectId", "null"] },
    },
  } },
});
db.employes.createIndex({ id_hotel: 1 });

db.createCollection("clients", {
  validator: { $jsonSchema: {
    required: ["nom", "prenom", "email"],
    properties: {
      _id:         objectId,
      nom:         { bsonType: "string" },
      prenom:      { bsonType: "string" },
      email:       { bsonType: "string", pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$" },
      telephone:   { bsonType: "string" },
      supprime_le: { bsonType: ["date", "null"] },  // soft delete, comme en SQL
    },
  } },
});
db.clients.createIndex({ email: 1 }, { unique: true });

// Un séjour avec SES consommations et SES paiements : ils n'existent pas sans
// lui. Le client reste une référence : il a sa propre vie (plusieurs séjours).
// $jsonSchema ne sait pas comparer deux champs : la règle « fin après début »
// (CHECK chk_sejour_dates en SQL) passe par $expr, à côté du schéma.
db.createCollection("sejours", {
  validator: {
    $and: [
      { $jsonSchema: {
        required: ["id_client", "id_hotel", "chambre", "date_debut", "date_fin", "statut", "consommations", "paiements"],
        properties: {
          _id:        objectId,
          id_client:  objectId,
          id_hotel:   objectId,
          chambre: {
            bsonType: "object",
            required: ["numero", "categorie", "tarif_nuit"],
            properties: {
              numero:     { bsonType: "int" },
              categorie:  { bsonType: "string" },
              tarif_nuit: { ...nombre, minimum: 0, exclusiveMinimum: true },
            },
          },
          date_debut: { bsonType: "date" },
          date_fin:   { bsonType: "date" },
          statut:     { enum: ["reserve", "en_cours", "termine", "annule"] },
          consommations: {
            bsonType: "array",
            items: {
              bsonType: "object",
              required: ["id_prestation", "libelle", "prix_unitaire", "quantite", "date"],
              properties: {
                id_prestation: objectId,
                prix_unitaire: { ...nombre, minimum: 0 },
                quantite:      { bsonType: "int", minimum: 1 },
                date:          { bsonType: "date" },
              },
            },
          },
          paiements: {
            bsonType: "array",
            items: {
              bsonType: "object",
              required: ["montant", "mode", "date"],
              properties: {
                montant: { ...nombre, minimum: 0, exclusiveMinimum: true },
                mode:    { enum: ["cb", "especes", "virement"] },
                date:    { bsonType: "date" },
              },
            },
          },
        },
      } },
      { $expr: { $gt: ["$date_fin", "$date_debut"] } },
    ],
  },
});
db.sejours.createIndex({ "chambre.numero": 1, date_debut: 1 });
db.sejours.createIndex({ id_client: 1 });

db.createCollection("interventions", {
  validator: { $jsonSchema: {
    required: ["numero_chambre", "id_hotel", "id_employe", "type", "date", "statut"],
    properties: {
      _id:            objectId,
      numero_chambre: { bsonType: "int" },
      id_hotel:       objectId,
      id_employe:     objectId,
      type:           { enum: ["menage", "maintenance"] },
      date:           { bsonType: "date" },
      statut:         { enum: ["a_faire", "terminee"] },
    },
  } },
});
db.interventions.createIndex({ statut: 1, type: 1 });


// =============================================================================
// 2. LES DONNÉES (les mêmes que sql/02_seed.sql)
// =============================================================================
// Chaque objet « idXxx » fait le lien numéro du seed → ObjectId créé.

// --- Catégories et prestations : elles ne citent personne ---------------------
const idCategorie = {};
const categories = {};
for (const [n, libelle, description, tarif_nuit] of [
  [1, "Simple",     "Lit simple, douche",                            75],
  [2, "Confort",    "Lit double, baignoire",                         110],
  [3, "Supérieure", "Lit double, baignoire, vue sur les montagnes", 150],
  [4, "Suite",      "Chambre et salon séparés, baignoire, vue",     240],
]) {
  idCategorie[n] = db.categories.insertOne({ libelle, description, tarif_nuit }).insertedId;
  categories[n] = { id_categorie: idCategorie[n], libelle, tarif_nuit };
}

const prestations = {};
for (const [n, libelle, prix_unitaire] of [
  [1, "Petit-déjeuner", 14], [2, "Spa", 35], [3, "Parking", 12],
  [4, "Blanchisserie", 9.5], [5, "Minibar", 6], [6, "Navette aéroport", 28],
]) {
  prestations[n] = { id_prestation: db.prestations.insertOne({ libelle, prix_unitaire }).insertedId, libelle, prix_unitaire };
}

// --- Hôtels et leurs chambres -----------------------------------------------
// Comme dans le seed SQL : l'hôtel cite son directeur, et le directeur cite son
// hôtel. On casse le cercle en trois temps : hôtels sans directeur, puis
// employés, puis on complète les hôtels (updateOne).
// [numéro, étage, état, catégorie, hôtel]
const chambres = [
  [101, 1, "propre", 1, 1], [102, 1, "sale", 1, 1], [103, 1, "propre", 2, 1], [104, 1, "propre", 2, 1],
  [201, 2, "propre", 2, 1], [202, 2, "propre", 2, 1], [203, 2, "propre", 3, 1], [204, 2, "propre", 3, 1],
  [301, 3, "maintenance", 3, 1], [302, 3, "propre", 3, 1], [303, 3, "propre", 4, 1], [304, 3, "propre", 4, 1],
  [2101, 1, "propre", 1, 2], [2102, 1, "propre", 1, 2], [2103, 1, "sale", 2, 2], [2104, 1, "propre", 2, 2],
  [2201, 2, "propre", 2, 2], [2202, 2, "propre", 3, 2], [2203, 2, "propre", 3, 2], [2204, 2, "maintenance", 4, 2],
].map(([numero, etage, etat, categorie, hotel]) => ({ numero, etage, etat, categorie: categories[categorie], hotel }));
const hotelDeLaChambre = (numero) => chambres.find((c) => c.numero === numero).hotel;

const idHotel = {};
const nomHotel = { 1: "Hôtel du Parc", 2: "Hôtel Belledonne" };
for (const [n, adresse] of [[1, "12 avenue Félix Viallet, 38000 Grenoble"], [2, "4 place Monge, 73000 Chambéry"]]) {
  idHotel[n] = db.hotels.insertOne({
    nom: nomHotel[n],
    adresse,
    chambres: chambres.filter((c) => c.hotel === n).map(({ hotel, ...chambre }) => chambre),
  }).insertedId;
}

// --- Employés -----------------------------------------------------------------
// Le responsable est inséré AVANT ceux qu'il encadre (1 et 8 les directrices,
// puis 4 la gouvernante) : son _id est donc connu quand on en a besoin.
// [n°, nom, prénom, poste, salaire, hôtel, responsable]
const idEmploye = {};
const employes = {};
for (const [n, nom, prenom, poste, salaire, hotel, responsable] of [
  [1,  "Marchand", "Claire", "Directrice",           4200, 1, null],
  [2,  "Dubois",   "Marc",   "Réceptionniste",       2100, 1, 1],
  [3,  "Perrin",   "Sofia",  "Réceptionniste",       2050, 1, 1],
  [4,  "Nguyen",   "Linh",   "Gouvernante",          2400, 1, 1],
  [5,  "Lopez",    "Ana",    "Femme de chambre",     1850, 1, 4],
  [6,  "Traoré",   "Idriss", "Valet de chambre",     1850, 1, 4],
  [7,  "Benali",   "Karim",  "Agent de maintenance", 2200, 1, 1],
  [8,  "Rossi",    "Elena",  "Directrice",           4000, 2, null],
  [9,  "Garnier",  "Hugo",   "Réceptionniste",       2050, 2, 8],
  [10, "Faure",    "Lucie",  "Femme de chambre",     1850, 2, 8],
  [11, "Moreau",   "Thomas", "Agent de maintenance", 2150, 2, 8],
]) {
  idEmploye[n] = db.employes.insertOne({
    nom, prenom, poste, salaire,
    id_hotel: idHotel[hotel],
    id_responsable: responsable === null ? null : idEmploye[responsable],
  }).insertedId;
  employes[n] = { nom, prenom, poste, hotel };
}

for (const [hotel, directrice] of [[1, 1], [2, 8]]) {
  const { nom, prenom } = employes[directrice];
  db.hotels.updateOne({ _id: idHotel[hotel] }, { $set: { directeur: { id_employe: idEmploye[directrice], nom, prenom } } });
}

// --- Clients ------------------------------------------------------------------
// [n°, nom, prénom, email, téléphone, supprimé le]
const idClient = {};
for (const [n, nom, prenom, email, telephone, supprime_le] of [
  [1,  "Lefèvre",  "Camille", "camille.lefevre@example.com",  "0612345678", null],
  [2,  "Moreau",   "Julien",  "julien.moreau@example.com",    "0623456789", null],
  [3,  "Da Silva", "Inès",    "ines.dasilva@example.com",     "0634567890", null],
  [4,  "Bernard",  "Thomas",  "thomas.bernard@example.com",   "0645678901", null],
  [5,  "Kowalski", "Anna",    "anna.kowalski@example.com",    "0656789012", null],
  [6,  "Hassani",  "Youssef", "youssef.hassani@example.com",  "0667890123", null],
  [7,  "Petit",    "Chloé",   "chloe.petit@example.com",      "0678901234", null],
  [8,  "Roux",     "Gabriel", "gabriel.roux@example.com",     "0689012345", null],
  [9,  "Lemoine",  "Sarah",   "sarah.lemoine@example.com",    "0690123456", null],
  [10, "Girard",   "Pierre",  "pierre.girard@example.com",    "0601234567", null],
  [11, "Lefevre",  "Camille", "c.lefevre.ancien@example.com", "0612345678", jour(-30)], // doublon supprimé logiquement
]) {
  idClient[n] = db.clients.insertOne({ nom, prenom, email, telephone, supprime_le }).insertedId;
}

// --- Séjours, avec leurs consommations et leurs paiements ---------------------
// Consommations : [séjour, prestation, jour, quantité]
const consommations = [
  [1, 1, -39, 3], [2, 3, -30, 2], [3, 1, -24, 10], [3, 2, -22, 2], [4, 5, -14, 4], [6, 1, -19, 2],
  [7, 6, -9, 2], [8, 1, -1, 4], [9, 2, 0, 1], [10, 3, -3, 4], [11, 4, 0, 1], [12, 1, -3, 8],
];
// Paiements : [séjour, montant, mode, jour]
const paiements = [
  [1, 267, "cb", -37], [2, 174, "especes", -28], [3, 300, "virement", -30], [3, 460, "cb", -20],
  [4, 474, "cb", -12], [5, 220, "cb", -8], [6, 178, "cb", -18], [7, 386, "virement", -6],
  [8, 150, "cb", -2], [9, 200, "virement", -1], [10, 300, "cb", -3], [11, 100, "especes", -1],
  [12, 552, "cb", 0], [13, 135, "cb", -6], [15, 90, "virement", -2], [16, 216, "cb", -1], [18, 144, "cb", 0],
];

// [n°, client, chambre, début, fin, statut]
const idSejour = {};
for (const [n, client, numero, debut, fin, statut] of [
  [1, 1, 101, -40, -37, "termine"],   [2, 2, 102, -30, -28, "termine"],   [3, 3, 201, -25, -20, "termine"],
  [4, 1, 301, -15, -12, "termine"],   [5, 4, 202, -10, -8, "termine"],    [6, 5, 2101, -20, -18, "termine"],
  [7, 6, 2201, -9, -6, "termine"],
  [8, 2, 103, -2, 2, "en_cours"],     [9, 7, 203, -1, 3, "en_cours"],     [10, 8, 302, -3, 1, "en_cours"],
  [11, 5, 2102, -1, 4, "en_cours"],   [12, 9, 104, -4, 0, "en_cours"],
  [13, 10, 204, 0, 3, "reserve"],     [14, 3, 2202, 0, 2, "reserve"],     [15, 4, 101, 5, 9, "reserve"],
  [16, 6, 303, 7, 10, "reserve"],     [17, 7, 2103, 12, 15, "reserve"],   [18, 1, 304, 20, 22, "reserve"],
  [19, 8, 102, 3, 6, "annule"],       [20, 9, 2104, -5, -3, "annule"],
]) {
  const { categorie } = chambres.find((c) => c.numero === numero);
  idSejour[n] = db.sejours.insertOne({
    id_client: idClient[client],
    id_hotel: idHotel[hotelDeLaChambre(numero)],
    chambre: { numero, categorie: categorie.libelle, tarif_nuit: categorie.tarif_nuit },
    date_debut: jour(debut),
    date_fin: jour(fin),
    statut,
    consommations: consommations.filter(([s]) => s === n).map(([, p, j, quantite]) => ({ ...prestations[p], quantite, date: jour(j) })),
    paiements: paiements.filter(([s]) => s === n).map(([, montant, mode, j]) => ({ montant, mode, date: jour(j) })),
  }).insertedId;
}

// --- Interventions --------------------------------------------------------------
// [chambre, employé, type, jour, statut]
db.interventions.insertMany([
  [102, 5, "menage", 0, "a_faire"],         [2103, 10, "menage", 0, "a_faire"],
  [301, 7, "maintenance", -1, "a_faire"],   [2204, 11, "maintenance", -2, "a_faire"],
  [202, 6, "menage", -8, "terminee"],       [201, 5, "menage", -20, "terminee"],
  [2101, 10, "menage", -18, "terminee"],
].map(([numero_chambre, employe, type, j, statut]) => ({
  numero_chambre, id_hotel: idHotel[hotelDeLaChambre(numero_chambre)], id_employe: idEmploye[employe],
  type, date: jour(j), statut,
})));

// --- Comptes du personnel (collection créée par 30_utilisateur.js) ---------------
// Sans mot de passe. [identifiant, employé, profil]
db.utilisateurs.insertMany([
  ["cmarchand", 1, "direction"], ["mdubois", 2, "reception"], ["sperrin", 3, "reception"],
  ["lnguyen", 4, "menage"],      ["alopez", 5, "menage"],     ["itraore", 6, "menage"],
  ["erossi", 8, "direction"],    ["hgarnier", 9, "reception"], ["lfaure", 10, "menage"],
].map(([identifiant, n, profil]) => {
  const { nom, prenom, poste, hotel } = employes[n];
  return {
    identifiant, profil, actif: true, maj_le: jour(0),
    employe: { id_employe: idEmploye[n], nom, prenom, poste, hotel: { id_hotel: idHotel[hotel], nom: nomHotel[hotel] } },
  };
}));

// --- Tentatives de connexion (collection créée par 40_connexion.js) --------------
const ilYAHeures = (h) => new Date(Date.now() - h * 60 * 60 * 1000);
db.connexions.insertMany([
  { identifiant: "cmarchand", profil: "direction", reussie: true,  ip: "192.168.1.10", le: ilYAHeures(30) },
  { identifiant: "mdubois",   profil: "reception", reussie: false, motif: "mot_de_passe", ip: "192.168.1.21", le: ilYAHeures(5) },
  { identifiant: "mdubois",   profil: "reception", reussie: true,  ip: "192.168.1.21", le: ilYAHeures(5) },
  { identifiant: "jdupont",   profil: null,        reussie: false, motif: "inconnu", ip: "203.0.113.7", le: ilYAHeures(2) },
  { identifiant: "lfaure",    profil: "menage",    reussie: true,  ip: "192.168.1.35", le: ilYAHeures(1) },
]);

// --- Avis des clients (collection créée par 20_avis.js) ---------------------------
// [séjour, auteur, note, commentaire, il y a n jours, champs en plus]
db.avis.insertMany([
  [1, "Camille L.", 4, "Chambre petite mais très propre.", 35, { tags: ["propreté", "emplacement"] }],
  [3, "Inès D.", 5, "Accueil parfait, nous reviendrons !", 18,
    { tags: ["accueil", "petit-déjeuner"], reponse: { auteur: "Claire, directrice", texte: "Merci Inès !" } }],
  [5, "Thomas B.", 3, "Bon lit, mais la rue est bruyante.", 7, {}],
  [6, "Anna K.", 5, "Très calme, avec une belle vue.", 16, { tags: ["calme", "vue"] }],
].map(([sejour, auteur, note, commentaire, ilYA, enPlus]) => ({
  id_sejour: idSejour[sejour],
  id_hotel: db.sejours.findOne({ _id: idSejour[sejour] }).id_hotel,
  auteur, note, commentaire, ...enPlus,
  cree_le: jour(-ilYA),
})));
