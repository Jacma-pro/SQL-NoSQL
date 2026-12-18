# Démo MongoDB : les requêtes

MongoDB est ici une **base de démonstration indépendante** : l'application (API, site, appli mobile) ne s'en sert pas. Elle contient les **mêmes données** que le seed SQL (`sql/02_seed.sql`), rangées en documents. Chaque requête de cette page fonctionne seule, même si l'application est arrêtée.

Les questions **Q1 à Q12** sont posées aussi dans la démo SQL, avec les mêmes numéros : sous chaque requête MongoDB, son équivalent SQL, pour comparer à l'oral. Les requêtes **M1 à M6** montrent ce qui est propre à MongoDB.

Le modèle (ce qui est imbriqué, ce qui est une référence) est expliqué dans [`mongodb.md`](mongodb.md).

## Lancer la démo

```sh
docker compose up -d mongo
docker compose exec mongo sh -c 'mongosh -u hotel_api -p "$HOTEL_API_PASSWORD" --authenticationDatabase hotel hotel'
```

- On se connecte avec **`hotel_api`**, l'utilisateur limité à la base `hotel` (rôle `readWrite`), pas avec le super-utilisateur.
- `$HOTEL_API_PASSWORD` est lu **dans le conteneur**, qui le reçoit du `.env` : aucun mot de passe n'est écrit dans la commande.
- On peut aussi coller les requêtes dans l'onglet `>_ MONGOSH` de Compass (connexion dans [`mongodb.md`](mongodb.md)).

Les dates sont relatives au jour où la base a été créée (comme le seed SQL). Pour repartir des données d'origine, voir « Remettre la base à zéro » dans [`mongodb.md`](mongodb.md).

Les variables d'aide sont déclarées avec `var` : on peut relancer un bloc deux fois sans erreur.

## Identifier un document : auto-incrément contre ObjectId

| | PostgreSQL | MongoDB |
|---|---|---|
| Clé | `id_client INT GENERATED … AS IDENTITY` : 1, 2, 3… | `_id` de type **ObjectId**, par exemple `ObjectId('6b25478927fcfd2bcc22ad76')` |
| Qui la crée | la base, avec un compteur (séquence) | MongoDB (ou le pilote) au moment de l'insertion, sans compteur partagé |
| Contenu | un simple numéro | 12 octets : la date de création, un identifiant de machine et de processus, un compteur |
| Unique | dans la table | partout, même entre plusieurs serveurs |
| Lien vers un autre objet | clé étrangère `sejour.id_client` → `client.id_client`, vérifiée par la base | champ `id_client` qui contient l'ObjectId du client, **pas vérifié** par MongoDB |

Conséquence pour la démo : les numéros (« le client 3 ») n'existent pas dans MongoDB. On retrouve un document par un champ **lisible** : le nom d'un hôtel, l'email d'un client, le numéro d'une chambre. Un ObjectId se lit avec `findOne(...)._id` puis se réutilise :

```js
var hotelDuParc = db.hotels.findOne({ nom: "Hôtel du Parc" })._id;
hotelDuParc.getTimestamp();   // la date de création, cachée dans l'ObjectId
```

---

## Les questions communes avec SQL

### Q1 : les chambres d'un hôtel, avec leur catégorie et leur tarif

```js
db.hotels.aggregate([
  { $match: { nom: "Hôtel du Parc" } },
  { $unwind: "$chambres" },
  { $project: { _id: 0, numero: "$chambres.numero", etage: "$chambres.etage",
                categorie: "$chambres.categorie.libelle", tarif: "$chambres.categorie.tarif_nuit" } },
  { $sort: { numero: 1 } },
])
```

**Résultat attendu :** 12 chambres, de la 101 (Simple, 75 €) à la 304 (Suite, 240 €).
**Notion :** documents imbriqués. Les chambres sont **dans** l'hôtel et la catégorie **dans** la chambre : aucune jointure. `$unwind` fait une ligne par chambre.

```sql
SELECT ch.numero, ch.etage, cat.libelle AS categorie, cat.tarif_nuit AS tarif
  FROM chambre ch
  JOIN categorie cat ON cat.id_categorie = ch.id_categorie
  JOIN hotel h       ON h.id_hotel = ch.id_hotel
 WHERE h.nom = 'Hôtel du Parc'
 ORDER BY ch.numero;
```

### Q2 : les chambres à nettoyer

```js
db.hotels.aggregate([
  { $unwind: "$chambres" },
  { $match: { "chambres.etat": "sale" } },
  { $project: { _id: 0, hotel: "$nom", numero: "$chambres.numero" } },
])
```

**Résultat attendu :** la 102 (Hôtel du Parc) et la 2103 (Hôtel Belledonne).
**Notion :** filtre sur un champ d'un sous-document, avec la notation pointée `"chambres.etat"`.

```sql
SELECT h.nom AS hotel, ch.numero
  FROM chambre ch
  JOIN hotel h ON h.id_hotel = ch.id_hotel
 WHERE ch.etat = 'sale';
```

### Q3 : les chambres qui n'ont jamais eu de séjour

```js
db.hotels.aggregate([
  { $unwind: "$chambres" },
  { $lookup: { from: "sejours", localField: "chambres.numero", foreignField: "chambre.numero", as: "sejours" } },
  { $match: { sejours: { $size: 0 } } },
  { $project: { _id: 0, numero: "$chambres.numero" } },
])
```

**Résultat attendu :** la 2203 et la 2204.
**Notion :** `$lookup` est la jointure de MongoDB. Un tableau `sejours` vide joue le rôle du `IS NULL` d'un `LEFT JOIN`.

```sql
SELECT ch.numero
  FROM chambre ch
  LEFT JOIN sejour s ON s.numero_chambre = ch.numero
 WHERE s.id_sejour IS NULL;
```

### Q4 : les séjours en cours, avec le nom du client

```js
db.sejours.aggregate([
  { $match: { statut: "en_cours" } },
  { $lookup: { from: "clients", localField: "id_client", foreignField: "_id", as: "client" } },
  { $unwind: "$client" },
  { $project: { _id: 0, chambre: "$chambre.numero", nom: "$client.nom", depart: "$date_fin" } },
  { $sort: { depart: 1 } },
])
```

**Résultat attendu :** 5 séjours, du départ le plus proche au plus lointain : Lemoine (chambre 104, part aujourd'hui), Roux, Moreau, Petit, Kowalski.
**Notion :** référence. Le client n'est **pas** dans le séjour (il a plusieurs séjours, sa fiche vit seule) : on va le chercher avec `$lookup`.

```sql
SELECT s.numero_chambre AS chambre, c.nom, s.date_fin AS depart
  FROM sejour s
  JOIN client c ON c.id_client = s.id_client
 WHERE s.statut = 'en_cours'
 ORDER BY s.date_fin;
```

### Q5 : le chiffre d'affaires par catégorie

```js
db.sejours.aggregate([
  { $match: { statut: { $in: ["en_cours", "termine"] } } },
  { $set: {
      nuits: { $toInt: { $dateDiff: { startDate: "$date_debut", endDate: "$date_fin", unit: "day" } } },
      prestations: { $sum: { $map: { input: "$consommations", in: { $multiply: ["$$this.quantite", "$$this.prix_unitaire"] } } } },
  } },
  { $group: {
      _id: "$chambre.categorie",
      nb_sejours: { $sum: 1 },
      ca_nuits: { $sum: { $multiply: ["$nuits", "$chambre.tarif_nuit"] } },
      ca_prestations: { $sum: "$prestations" },
  } },
  { $set: { ca_total: { $add: ["$ca_nuits", "$ca_prestations"] } } },
  { $sort: { ca_total: -1 } },
])
```

**Résultat attendu :** Confort 2 414 €, Supérieure 1 757 €, Simple 1 003,50 €. La Suite n'apparaît pas.
**Notion :** pipeline d'agrégation (`$match` puis `$group`, l'équivalent de `WHERE` puis `GROUP BY`). La vue SQL part de la table `categorie` avec un `LEFT JOIN` : elle affiche **aussi** la Suite, à 0 €. Ici, on part des séjours : une catégorie sans séjour n'a aucun document à regrouper.

```sql
SELECT categorie, nb_sejours, ca_nuits, ca_prestations, ca_total
  FROM v_ca_par_categorie;
```

### Q6 : le montant d'un séjour (nuits et prestations)

Le séjour terminé de la chambre 201 (Inès Da Silva, le séjour 3 en SQL) :

```js
db.sejours.aggregate([
  { $match: { "chambre.numero": 201, statut: "termine" } },
  { $project: {
      nuits: { $dateDiff: { startDate: "$date_debut", endDate: "$date_fin", unit: "day" } },
      prestations: { $sum: { $map: { input: "$consommations", in: { $multiply: ["$$this.quantite", "$$this.prix_unitaire"] } } } },
      tarif: "$chambre.tarif_nuit",
  } },
  { $project: { _id: 0, total: { $toInt: { $add: [{ $multiply: ["$nuits", "$tarif"] }, "$prestations"] } } } },
])
```

**Résultat attendu :** `{ total: 760 }`, comme `montant_sejour(3)`.
**Notion :** calcul sur un tableau imbriqué (`$map`, `$sum`). Le tarif et le prix des prestations sont **copiés** dans le séjour : une hausse de prix plus tard ne change pas les anciennes factures.

```sql
SELECT montant_sejour(3);   -- séjour 3 = chambre 201, Inès Da Silva
```

### Q7 : les 3 prestations les plus consommées

```js
db.sejours.aggregate([
  { $unwind: "$consommations" },
  { $group: { _id: "$consommations.libelle", quantite: { $sum: "$consommations.quantite" } } },
  { $sort: { quantite: -1 } },
  { $limit: 3 },
])
```

**Résultat attendu :** Petit-déjeuner 27, Parking 6, Minibar 4.
**Notion :** `$unwind` (une ligne par consommation), `$group`, `$sort`, `$limit`.

```sql
SELECT p.libelle, SUM(co.quantite) AS quantite
  FROM consommer co
  JOIN prestation p ON p.id_prestation = co.id_prestation
 GROUP BY p.libelle
 ORDER BY quantite DESC
 LIMIT 3;
```

### Q8 : les clients qui ont au moins 2 séjours (hors annulés)

```js
db.sejours.aggregate([
  { $match: { statut: { $ne: "annule" } } },
  { $group: { _id: "$id_client", nb: { $sum: 1 } } },
  { $match: { nb: { $gte: 2 } } },
  { $lookup: { from: "clients", localField: "_id", foreignField: "_id", as: "client" } },
  { $project: { _id: 0, nom: { $first: "$client.nom" }, nb: 1 } },
  { $sort: { nb: -1, nom: 1 } },
])
```

**Résultat attendu :** 7 clients : Lefèvre avec 3 séjours, puis Bernard, Da Silva, Hassani, Kowalski, Moreau et Petit avec 2.
**Notion :** un `$match` **après** le `$group` filtre les groupes : c'est le `HAVING` de SQL.

```sql
SELECT c.nom, COUNT(*) AS nb
  FROM sejour s
  JOIN client c ON c.id_client = s.id_client
 WHERE s.statut <> 'annule'
 GROUP BY s.id_client, c.nom
HAVING COUNT(*) >= 2
 ORDER BY nb DESC, c.nom;
```

### Q9 : les employés d'un hôtel et leur responsable

```js
var hotelDuParc = db.hotels.findOne({ nom: "Hôtel du Parc" })._id;
db.employes.aggregate([
  { $match: { id_hotel: hotelDuParc } },
  { $lookup: { from: "employes", localField: "id_responsable", foreignField: "_id", as: "responsable" } },
  { $project: { _id: 0, employe: "$nom", responsable: { $ifNull: [{ $first: "$responsable.nom" }, "—"] } } },
])
```

**Résultat attendu :** 7 employés ; Lopez et Traoré dépendent de Nguyen, Marchand (la directrice) n'a personne au-dessus.
**Notion :** `$lookup` sur **la même** collection, comme l'auto-jointure SQL. On lit d'abord l'ObjectId de l'hôtel avec `findOne`, puis on filtre dessus.

```sql
SELECT e.nom AS employe, COALESCE(r.nom, '—') AS responsable
  FROM employe e
  LEFT JOIN employe r ON r.id_employe = e.id_responsable
  JOIN hotel h ON h.id_hotel = e.id_hotel
 WHERE h.nom = 'Hôtel du Parc';
```

### Q10 : chercher un client par son nom, sans puis avec index

On crée d'abord une collection de 200 000 clients fictifs, puis on mesure la même recherche avant et après l'index.

```js
db.clients_volume.drop();
var lot = [];
for (let i = 1; i <= 200000; i++) lot.push({ nom: "Nom" + i, email: `client${i}@example.com` });
var resultat = db.clients_volume.insertMany(lot);   // quelques secondes

function mesurer(titre) {
  const plan = db.clients_volume.find({ nom: "Nom123456" }).explain("executionStats");
  const parcours = plan.queryPlanner.winningPlan.inputStage?.stage ?? plan.queryPlanner.winningPlan.stage;
  print(titre, ":", parcours, "-", plan.executionStats.totalDocsExamined, "document(s) lu(s) -",
        plan.executionStats.executionTimeMillis, "ms");
}
mesurer("Sans index");
db.clients_volume.createIndex({ nom: 1 });
mesurer("Avec index");

db.clients_volume.drop();   // on remet la base comme avant
```

**Résultat attendu :** `Sans index : COLLSCAN - 200000 document(s) lu(s)`, puis `Avec index : IXSCAN - 1 document(s) lu(s)`. Les durées en ms varient d'une machine à l'autre.
**Notion :** `explain()`, l'équivalent d'`EXPLAIN ANALYZE`. COLLSCAN = toute la collection est lue ; IXSCAN = on passe par l'index.

```sql
-- Dans la démo SQL : une table temporaire remplie avec generate_series, puis
EXPLAIN ANALYZE SELECT * FROM clients_volume WHERE nom = 'Nom123456';  -- Seq Scan
CREATE INDEX ON clients_volume (nom);
EXPLAIN ANALYZE SELECT * FROM clients_volume WHERE nom = 'Nom123456';  -- Index Scan
```

### Q11 : une réservation qui chevauche une autre

La chambre 103 est occupée (séjour 8). On essaie d'y réserver une nuit à partir d'aujourd'hui :

```js
var aujourdhui = new Date(new Date().setUTCHours(0, 0, 0, 0));
var demain = new Date(aujourdhui.getTime() + 24 * 60 * 60 * 1000);
var bernard = db.clients.findOne({ email: "thomas.bernard@example.com" })._id;
var hotelDuParc = db.hotels.findOne({ nom: "Hôtel du Parc" })._id;
var nouveau = db.sejours.insertOne({
  id_client: bernard, id_hotel: hotelDuParc,
  chambre: { numero: 103, categorie: "Confort", tarif_nuit: 110 },
  date_debut: aujourdhui, date_fin: demain, statut: "reserve",
  consommations: [], paiements: [],
});
nouveau;
db.sejours.countDocuments({ "chambre.numero": 103, statut: { $in: ["reserve", "en_cours"] },
                            date_debut: { $lt: demain }, date_fin: { $gt: aujourdhui } });
db.sejours.deleteOne({ _id: nouveau.insertedId });   // on remet la base comme avant
```

**Résultat attendu :** l'insertion est **acceptée** (`insertedId: ObjectId('…')`), et le comptage renvoie **2** séjours sur la même chambre la même nuit.
**Notion :** MongoDB n'a **pas de trigger** qui compare un document aux autres. En SQL, le trigger `sejour_chevauchement` refuse cette réservation. Avec MongoDB, c'est à l'application de faire ce contrôle.

```sql
BEGIN;
INSERT INTO sejour (id_client, numero_chambre, date_debut, date_fin)
VALUES (4, 103, CURRENT_DATE, CURRENT_DATE + 1);   -- ERREUR levée par le trigger
ROLLBACK;
```

### Q12 : des données invalides ou en double

```js
var bernard = db.clients.findOne({ email: "thomas.bernard@example.com" })._id;
var hotelDuParc = db.hotels.findOne({ nom: "Hôtel du Parc" })._id;
db.sejours.insertOne({                                  // statut inconnu
  id_client: bernard, id_hotel: hotelDuParc, chambre: { numero: 101, categorie: "Simple", tarif_nuit: 75 },
  date_debut: new Date(), date_fin: new Date(Date.now() + 86400000), statut: "parti",
  consommations: [], paiements: [],
});
db.sejours.insertOne({                                  // départ AVANT l'arrivée
  id_client: bernard, id_hotel: hotelDuParc, chambre: { numero: 101, categorie: "Simple", tarif_nuit: 75 },
  date_debut: new Date(Date.now() + 86400000), date_fin: new Date(), statut: "reserve",
  consommations: [], paiements: [],
});
db.clients.insertOne({ nom: "Test", prenom: "Doublon", email: "camille.lefevre@example.com" });
```

**Résultat attendu :** les deux premiers : `Document failed validation` ; le troisième : `E11000 duplicate key error … email_1`.
**Notion :** `$jsonSchema` joue le rôle des `CHECK` (statut dans une liste) ; `$expr` compare deux champs (`date_fin > date_debut`) ; un index **unique** joue le rôle de `UNIQUE`. Un `id_client` qui ne serait pas un ObjectId serait refusé aussi (règle `bsonType: "objectId"`) ; un ObjectId qui ne correspond à aucun client, lui, serait accepté : pas de clé étrangère.

```sql
BEGIN;
UPDATE sejour SET statut = 'parti' WHERE id_sejour = 1;            -- viole chk_sejour_statut
ROLLBACK;
BEGIN;
UPDATE sejour SET date_fin = date_debut - 1 WHERE id_sejour = 1;   -- viole chk_sejour_dates
ROLLBACK;
BEGIN;
INSERT INTO client (nom, prenom, email)
VALUES ('Test', 'Doublon', 'camille.lefevre@example.com');         -- viole uq_client_email
ROLLBACK;
```

---

## Propre à MongoDB

### M1 : CRUD (créer, lire, modifier, supprimer)

```js
db.clients.insertOne({ nom: "Martin", prenom: "Léa", email: "lea.martin@example.com" });
db.clients.find({ email: "lea.martin@example.com" });
db.clients.updateOne({ email: "lea.martin@example.com" }, { $set: { telephone: "0611223344" } });
db.clients.find({ email: "lea.martin@example.com" }, { _id: 0, nom: 1, telephone: 1 });
db.clients.deleteOne({ email: "lea.martin@example.com" });
```

**Résultat attendu :** `insertedId: ObjectId('…')` (créé par MongoDB), la fiche, `modifiedCount: 1`, `{ nom: 'Martin', telephone: '0611223344' }`, puis `deletedCount: 1`.
**Notion :** les 4 opérations de base. On n'écrit pas de `_id` : MongoDB le crée, comme l'auto-incrément en SQL. On retrouve la fiche par son email, qui est unique. `$set` ne change que les champs donnés, comme `UPDATE … SET`.

### M2 : filtres et projections

```js
db.employes.find({ salaire: { $gte: 2100 }, poste: { $ne: "Directrice" } }, { _id: 0, nom: 1, poste: 1, salaire: 1 }).sort({ salaire: -1 });
db.clients.find({ nom: /^L/, supprime_le: null }, { _id: 0, nom: 1, prenom: 1 });
```

**Résultat attendu :** Nguyen (2 400), Benali (2 200), Moreau (2 150), Dubois (2 100) ; puis Lefèvre et Lemoine, sans la fiche supprimée.
**Notion :** opérateurs de comparaison (`$gte`, `$ne`), expression régulière, et projection (le 2ᵉ argument : `1` = afficher, `0` = masquer).

### M3 : la note moyenne des avis par hôtel

```js
db.avis.aggregate([
  { $group: { _id: "$id_hotel", moyenne: { $avg: "$note" }, nb: { $sum: 1 } } },
  { $lookup: { from: "hotels", localField: "_id", foreignField: "_id", as: "hotel" } },
  { $project: { _id: 0, hotel: { $first: "$hotel.nom" }, moyenne: { $round: ["$moyenne", 1] }, nb: 1 } },
  { $sort: { hotel: 1 } },
])
```

**Résultat attendu :** Hôtel Belledonne 5 (1 avis), Hôtel du Parc 4 (3 avis).
**Notion :** les avis n'ont pas tous la même forme (tags, réponse de l'hôtel facultatifs) : c'est la souplesse du modèle document. Ils n'existent que dans MongoDB.

### M4 : chercher dans un tableau

```js
db.avis.find({ tags: "calme" }, { _id: 0, auteur: 1, tags: 1 });
db.avis.find({ reponse: { $exists: true } }, { _id: 0, auteur: 1, "reponse.texte": 1 });
```

**Résultat attendu :** l'avis d'Anna K. ; puis celui d'Inès D., le seul avec une réponse.
**Notion :** un filtre sur un tableau cherche **dans** le tableau ; `$exists` teste si un champ est présent (en SQL : une table de tags en plus, ou `IS NOT NULL`).

### M5 : le TTL, ou la suppression automatique

```js
db.connexions.getIndexes().filter((i) => i.expireAfterSeconds);
db.connexions.insertOne({ identifiant: "ancien", profil: null, reussie: false, motif: "inconnu",
                          ip: "10.0.0.1", le: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000) });
db.connexions.countDocuments({ identifiant: "ancien" });
// … attendre une minute, puis :
db.connexions.countDocuments({ identifiant: "ancien" });
```

**Résultat attendu :** l'index `le_1` avec `expireAfterSeconds: 7776000` (90 jours) ; `1`, puis `0` une minute plus tard.
**Notion :** un index **TTL** supprime tout seul les documents trop vieux. MongoDB vérifie toutes les 60 secondes. SQL n'a pas d'équivalent : il faudrait une tâche planifiée qui lance un `DELETE`.

### M6 : un document qui ne respecte pas les règles d'une collection

```js
db.utilisateurs.insertOne({ identifiant: "test", profil: "patron", actif: "oui" });
db.getCollectionInfos({ name: "utilisateurs" })[0].options.validator;
```

**Résultat attendu :** `Document failed validation` (profil hors liste, `actif` n'est pas un booléen, champs obligatoires absents), puis l'affichage des règles.
**Notion :** sans `$jsonSchema`, MongoDB aurait accepté ce document. Le schéma est **facultatif** en MongoDB, **obligatoire** en SQL.
