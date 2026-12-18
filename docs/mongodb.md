# MongoDB : la base de démonstration NoSQL

**PostgreSQL est la base de l'application** (API, site, appli mobile). **MongoDB est une base de démonstration indépendante** : elle contient les **mêmes données** que le seed SQL, rangées en documents, et l'application ne s'en sert pas. Chaque base se démontre seule : si l'une est arrêtée, l'autre fonctionne.

- Les requêtes de démo : [`mongodb-requetes.md`](mongodb-requetes.md)
- La comparaison des deux approches : [`comparatif-sql-nosql.md`](comparatif-sql-nosql.md)

## Lancer

1. Dans le `.env` (voir `.env.example`), il faut `MONGO_ROOT_PASSWORD` et `HOTEL_API_PASSWORD`. Sans eux, `docker compose` refuse de démarrer.
2. Démarrer MongoDB seul, ou avec le reste :
   ```sh
   docker compose up -d mongo      # MongoDB seul
   npm run dev                     # tout le projet
   ```

Au **premier démarrage** (volume vide), MongoDB exécute les scripts de `docker/mongo/` dans l'ordre :

| Script | Contenu |
|---|---|
| `10_user_api.js` | l'utilisateur `hotel_api`, limité à la base `hotel` (`readWrite`) |
| `20_avis.js` | `avis` : règles et index |
| `30_utilisateur.js` | `utilisateurs` : règles et index des comptes du personnel |
| `40_connexion.js` | `connexions` : règles, index composé et index TTL (90 jours) |
| `50_hotel.js` | `categories`, `prestations`, `hotels`, `employes`, `clients`, `sejours`, `interventions` : règles, index et données du seed ; remplit aussi `utilisateurs`, `connexions` et `avis` |

## Se connecter

**Terminal** (mongosh dans le conteneur, sans écrire de mot de passe : il est lu dans le conteneur) :

```sh
docker compose exec mongo sh -c 'mongosh -u hotel_api -p "$HOTEL_API_PASSWORD" --authenticationDatabase hotel hotel'
```

**Compass** : nouvelle connexion, en remplaçant `MOT_DE_PASSE` par la valeur de `HOTEL_API_PASSWORD` du `.env` :

```
mongodb://hotel_api:MOT_DE_PASSE@127.0.0.1:27018/hotel?authSource=hotel
```

Le port est **27018** côté machine, pour ne pas gêner un MongoDB déjà installé.

## Le modèle : imbriquer ou référencer ?

En SQL, une table par notion et des clés étrangères. En MongoDB, on se demande pour chaque lien : **est-ce qu'on le lit en même temps que son parent ?**

| Collection | Contient | Choix |
|---|---|---|
| `hotels` | l'hôtel, son directeur et **ses chambres** | **imbriqué** : une chambre n'existe pas sans son hôtel, et leur nombre est limité |
| `sejours` | le séjour, **ses consommations et ses paiements**, une copie de la chambre et de son tarif | **imbriqué** pour les consommations et paiements ; **copie** du tarif et des prix, qui gardent la valeur du jour de la réservation |
| `sejours.id_client` | le numéro du client | **référence** : un client a plusieurs séjours, sa fiche vit seule (`$lookup` pour la lire) |
| `employes` | un document par employé, `id_responsable` | **référence** vers la même collection, comme l'auto-jointure SQL |
| `clients`, `prestations`, `categories`, `interventions` | une collection chacune | comme les tables SQL |
| `utilisateurs` | les comptes, avec l'employé et son hôtel dedans | **imbriqué**, et **jamais** de mot de passe |
| `connexions`, `avis` | historique des connexions, avis des clients | propres à MongoDB |

**Identifiants.** Chaque document a un `_id` de type **ObjectId**, créé par MongoDB à l'insertion (en SQL : un auto-incrément 1, 2, 3…). Une **référence** (`id_client`, `id_hotel`, `id_employe`, `id_prestation`, `id_responsable`…) contient l'ObjectId du document lié, et la règle `$jsonSchema` exige le type `objectId`. Les sous-documents imbriqués (chambres, consommations, paiements) n'ont pas d'`_id`. Le numéro d'une chambre (« la 102 ») est une donnée métier, pas un identifiant : il reste un nombre.

Dans `50_hotel.js`, les documents parents sont insérés d'abord (catégories, prestations, hôtels, employés, clients), leur `_id` est récupéré avec `insertOne(...).insertedId`, puis réutilisé dans les documents qui les citent (séjours, interventions, comptes, avis). Comme en SQL, hôtel et directeur se citent mutuellement : hôtels sans directeur, puis employés, puis `updateOne` sur les hôtels.

**Ce que MongoDB ne fait pas :** il n'y a ni clé étrangère ni trigger. Un séjour peut citer un client qui n'existe pas, et deux séjours peuvent se chevaucher (démontré dans Q11). En SQL, la base le refuse.

## Les règles

Chaque collection a une validation `$jsonSchema` (champs obligatoires, types, listes de valeurs : l'équivalent des `NOT NULL` et des `CHECK`) et des index :

| Index | Équivalent SQL |
|---|---|
| `clients.email`, `categories.libelle`, `prestations.libelle`, `utilisateurs.identifiant` : **uniques** | `UNIQUE` |
| `hotels.chambres.numero` : **unique**, sur un champ de tableau | clé primaire `chambre.numero` |
| `sejours` : `{ "chambre.numero": 1, date_debut: 1 }` (**composé**) et `id_client` | `idx_sejour_chambre_dates`, `idx_sejour_client` |
| `connexions.le` : **TTL**, 90 jours | aucun : il faudrait un `DELETE` planifié |

`$jsonSchema` ne sait pas comparer deux champs : la règle « départ après l'arrivée » des séjours (`CHECK (date_fin > date_debut)` en SQL) passe par `$expr`, à côté du schéma.

## Remettre la base à zéro

Les scripts ne sont lus **qu'au premier démarrage**. Pour les rejouer, sans toucher à PostgreSQL (⚠️ tout ce qui a été ajouté dans MongoDB est perdu) :

```sh
docker compose rm -sf mongo
docker volume ls                        # trouver le volume qui finit par _mongodata
docker volume rm <projet>_mongodata
docker compose up -d mongo
```

## Sauvegarder et restaurer

`scripts/sauvegarder.sh` ne concerne que PostgreSQL. Pour MongoDB :

```sh
# Sauvegarder
docker compose exec -T mongo sh -c 'mongodump -u root -p "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --db hotel --archive --gzip' > sauvegardes/mongo.gz

# Restaurer (⚠️ --drop remplace les collections actuelles)
docker compose exec -T mongo sh -c 'mongorestore -u root -p "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --archive --gzip --drop' < sauvegardes/mongo.gz
```

La sauvegarde contient les documents, les index et les règles de validation. L'utilisateur `hotel_api` n'y est pas : `10_user_api.js` le recrée au premier démarrage.
