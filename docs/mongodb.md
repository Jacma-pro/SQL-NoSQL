# MongoDB : les avis des clients

Les clients, chambres et séjours restent dans PostgreSQL. MongoDB stocke seulement les **avis**, dont la forme varie d'un avis à l'autre.

## Installer

1. Ajouter dans le `.env` (voir `.env.example`). **Sans cette ligne, `docker compose` refuse de démarrer** :
   ```sh
   MONGO_ROOT_PASSWORD=un_mot_de_passe
   ```
2. Lancer, en recréant l'API pour qu'elle installe la bibliothèque `mongodb` :
   ```sh
   docker compose up -d --force-recreate api
   ```
3. Vérifier : <http://localhost:3000/api/avis?hotel=1> renvoie 3 avis.

## Comment ça marche

```
navigateur → server.js → routes/avis.js → mongo.js → MongoDB
```

| Fichier | Rôle |
|---|---|
| `docker/mongo/10_user_api.js` | Crée `hotel_api`, limité à la base `hotel` |
| `docker/mongo/20_avis.js` | Crée la collection `avis` : règles, index, 4 avis de test |
| `api/src/mongo.js` | Connexion à MongoDB (l'équivalent de `db.js`) |
| `api/src/routes/avis.js` | `GET /api/avis?hotel=1` : avis d'un hôtel, du plus récent au plus ancien |

Les deux scripts de `docker/mongo/` ne sont lus **qu'au premier démarrage**, quand le volume est vide. Pour les rejouer sans toucher à PostgreSQL (les avis ajoutés depuis sont perdus) :

```sh
docker compose rm -sf mongo
docker volume ls                        # trouver le volume qui finit par _mongodata
docker volume rm <projet>_mongodata
docker compose up -d
```

## Forme d'un avis

| Champ | Obligatoire | Remarque |
|---|---|---|
| `id_sejour` | oui | Séjour dans PostgreSQL. Index unique : un seul avis par séjour |
| `id_hotel`, `auteur`, `commentaire`, `cree_le` | oui | |
| `note` | oui | Entier de 1 à 5 |
| `tags` | non | Liste, par exemple `["calme", "vue"]` |
| `reponse` | non | Document imbriqué : la réponse de l'hôtel |

MongoDB n'impose pas de schéma. On ajoute une validation (`$jsonSchema`) pour garantir le minimum, et les autres champs restent libres. En SQL, `tags` et `reponse` auraient demandé des tables en plus ou des colonnes souvent vides.

**Pas de clé étrangère** : MongoDB ne sait pas si le séjour existe dans PostgreSQL. Ce sera à l'API de le vérifier quand on pourra ajouter un avis.

## Quelques requêtes

Avec le terminal :

```sh
docker compose exec mongo mongosh -u root -p
```

Ou avec MongoDB Compass : `mongodb://root:MOT_DE_PASSE@127.0.0.1:27018/?authSource=admin`

| But | SQL | MongoDB (après `use hotel`) |
|---|---|---|
| Filtrer | `WHERE note >= 4` | `db.avis.find({ note: { $gte: 4 } })` |
| Trier | `ORDER BY cree_le DESC` | `db.avis.find().sort({ cree_le: -1 })` |
| Chercher dans une liste | table en plus et jointure | `db.avis.find({ tags: "calme" })` |
| Champ absent | `IS NULL` | `db.avis.find({ tags: { $exists: false } })` |
| Moyenne par hôtel | `GROUP BY` et `AVG` | `db.avis.aggregate([{ $group: { _id: "$id_hotel", moyenne: { $avg: "$note" } } }])` |

Pour comprendre le choix de MongoDB, voir [`comparatif-sql-nosql.md`](comparatif-sql-nosql.md).

## Les index servent-ils ?

Ajouter `.explain("executionStats")` à une requête, comme `EXPLAIN ANALYZE` en SQL :

| Requête | Parcours | Documents lus |
|---|---|---|
| `find({ id_hotel: 1 }).sort({ cree_le: -1 })` | `IXSCAN` : par l'index, déjà trié | 3 sur 4 |
| `find({ tags: "calme" })` | `COLLSCAN` : toute la collection | 4 sur 4 |

Avec 4 avis, ça ne change rien. Avec 100 000, il faudrait un index sur `tags`.

## Sauvegarder et restaurer

`scripts/sauvegarder.sh` ne concerne que PostgreSQL. Pour les avis :

```sh
# Sauvegarder
docker compose exec -T mongo sh -c 'mongodump -u root -p "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --db hotel --archive --gzip' > sauvegardes/avis.gz

# Restaurer (⚠️ --drop remplace les avis actuels)
docker compose exec -T mongo sh -c 'mongorestore -u root -p "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --archive --gzip --drop' < sauvegardes/avis.gz
```

Testé dans un MongoDB vide : les 4 avis, les index et les règles de validation sont bien revenus. L'utilisateur `hotel_api` n'est pas dans la sauvegarde : `10_user_api.js` le recrée au premier démarrage.
