# SQL et NoSQL : comparatif

Notre projet utilise les deux : **PostgreSQL** pour la gestion de l'hôtel, **MongoDB** pour les avis. Chacun sert là où il est le plus adapté. Pour l'installation et les requêtes, voir [`mongodb.md`](mongodb.md).

## En bref

| | SQL (PostgreSQL) | NoSQL document (MongoDB) |
|---|---|---|
| On range | des **lignes** dans des **tables** | des **documents** (JSON) dans des **collections** |
| Schéma | fixe, décidé avant (`CREATE TABLE`) | libre, validation possible (`$jsonSchema`) |
| Ajouter un champ | `ALTER TABLE` | on l'écrit dans les nouveaux documents |
| Lien entre données | clé étrangère, vérifiée par la base | documents imbriqués, ou un simple identifiant |
| Lire des données liées | `JOIN` | souvent inutile ; sinon `$lookup` |
| Langage | SQL, presque le même partout | propre à chaque base |
| Garanties | ACID | ACID sur un document ; plus large sous conditions |
| Grossir | surtout un serveur plus puissant | prévu pour répartir sur plusieurs serveurs (*sharding*) |

## Schéma fixe ou libre

Dans nos 4 avis de test, Inès a des tags et une réponse de l'hôtel, Thomas n'a ni l'un ni l'autre :

```js
{ auteur: "Inès D.", note: 5, tags: ["accueil", "petit-déjeuner"], reponse: { auteur: "Claire, directrice", texte: "Merci Inès !" } }
{ auteur: "Thomas B.", note: 3 }
```

En SQL, il faudrait une table `avis`, une table `avis_tag` et des colonnes de réponse souvent à `NULL`.

La souplesse a un prix : sans règle, MongoDB accepterait une note de 12 ou un avis sans auteur. C'est pour ça qu'on a ajouté une validation sur les champs essentiels.

## Jointures ou documents imbriqués

- **SQL** : chaque information est écrite une seule fois, et on la retrouve avec des `JOIN`. Si un client change de nom, on modifie une ligne.
- **MongoDB** : on range ensemble ce qu'on lit ensemble. L'avis contient ses tags et sa réponse : une seule lecture suffit.

L'inconvénient est la **copie**. Le nom de l'auteur est recopié dans l'avis : si le client change de nom dans PostgreSQL, l'avis garde l'ancien. Pour un avis, c'est acceptable. Pour une facture, non.

## ACID et BASE

**ACID**, les garanties d'une transaction :

| | Sens | Exemple dans le projet |
|---|---|---|
| **A**tomicité | tout ou rien | `check_out()` : si la création du ménage échoue, le séjour n'est pas terminé |
| **C**ohérence | les règles sont toujours respectées | une chambre n'a jamais deux séjours en même temps |
| **I**solation | les opérations simultanées ne se gênent pas | deux réservations au même instant : une seule passe |
| **D**urabilité | ce qui est validé reste, même après une panne | un paiement enregistré n'est pas perdu |

**BASE**, l'approche de beaucoup de bases NoSQL réparties :

- **B**asically **A**vailable : le système répond presque toujours ;
- **S**oft state : l'état peut changer pendant que les copies se mettent à jour ;
- **E**ventual consistency : les copies finissent par être identiques, mais pas tout de suite.

Voir un avis avec deux secondes de retard n'est pas grave. Vendre deux fois la même chambre, si.

⚠️ « NoSQL = pas ACID » est **trop simple**. MongoDB est ACID sur **un document** : un avis est écrit en entier ou pas du tout. Il propose aussi des transactions sur plusieurs documents, mais seulement avec plusieurs serveurs (*replica set*) ou un cluster. Sur notre MongoDB, un seul serveur, une transaction est refusée :

> Transaction numbers are only allowed on a replica set member or mongos

## Théorème CAP

Il concerne une base répartie sur **plusieurs serveurs**. Quand le réseau est coupé entre eux (**P**), il faut choisir :

- **C**onsistency : refuser de répondre plutôt que de donner une donnée périmée ;
- **A**vailability : répondre quand même, avec une donnée peut-être périmée.

| Choix | Exemple |
|---|---|
| CP | MongoDB : pendant une coupure, seul le côté majoritaire accepte les écritures |
| AP | Cassandra, avec ses réglages habituels |

Chez nous, chaque base a un seul serveur : la question ne se pose pas encore.

## Les 4 modèles NoSQL

| Modèle | Principe | Exemple | Utile pour |
|---|---|---|---|
| **Document** | des JSON | **MongoDB** | avis, catalogues, contenus variés |
| Clé-valeur | une clé, une valeur | Redis | cache, sessions |
| Colonnes | données groupées par familles de colonnes | Cassandra | très gros volumes d'écriture, mesures |
| Graphe | des nœuds et des liens | Neo4j | réseaux sociaux, recommandations |

## Notre choix

| Données | Base | Pourquoi |
|---|---|---|
| Clients, chambres, séjours, paiements | PostgreSQL | très liées entre elles ; une erreur coûte de l'argent |
| Avis | MongoDB | forme variable, lus en bloc, peu liés au reste |

**Ce que ça nous coûte** : deux bases à installer et à sauvegarder, et aucune clé étrangère entre elles. C'est à l'API de vérifier qu'un avis correspond à un vrai séjour.

PostgreSQL sait aussi stocker du JSON (`JSONB`). Pour un petit projet, il aurait suffi. MongoDB est ici pour apprendre et comparer les deux approches.

## Questions possibles à l'oral

- **Pourquoi ne pas tout mettre dans MongoDB ?** Les réservations ont besoin de clés étrangères, de triggers et de transactions entre plusieurs tables.
- **Pourquoi ne pas tout mettre dans PostgreSQL ?** C'est possible. MongoDB simplifie les données dont la forme varie.
- **MongoDB a-t-il un schéma ?** Pas obligatoire, mais on peut ajouter des règles. On l'a fait.
- **Que se passe-t-il si MongoDB tombe en panne ?** Seuls les avis sont indisponibles : les réservations continuent.
