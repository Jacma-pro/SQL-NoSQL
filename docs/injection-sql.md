# Démo : injection SQL

Illustration du cours `04 Injection SQL.pdf` : **une injection SQL, c'est une donnée interprétée comme du code.**

## Le principe

La même recherche de client existe en deux versions, dans `api/src/routes/demo-injection.js` :

```js
// ❌ Vulnérable : la saisie est COLLÉE dans la requête
q(`SELECT … FROM client WHERE supprime_le IS NULL AND nom = '${nom}'`)

// ✅ Sécurisée : $1 est un emplacement, la saisie part à part
q(`SELECT … FROM client WHERE supprime_le IS NULL AND nom = $1`, [nom])
```

Dans la version vulnérable, une apostrophe dans la saisie **ferme la chaîne SQL** : tout ce qui suit est lu comme du code. Dans la version sécurisée, la base reçoit la requête et la valeur séparément. La saisie reste donc une donnée, quoi qu'elle contienne.

## Lancer la démo

```sh
# dans le .env : DEMO_INJECTION=1
docker compose up -d --force-recreate api
./scripts/demo_injection.sh
# après la démo : DEMO_INJECTION=0, puis la même commande docker
```

⚠️ **La route vulnérable n'existe que si `DEMO_INJECTION=1`** : sinon, elle renvoie une erreur 404. Elle ne doit jamais être activée ailleurs qu'en local.

## Les 5 essais

| Saisie | Route vulnérable | Route sécurisée |
|---|---|---|
| `Moreau` | 1 client | 1 client |
| `x' OR '1'='1` | **les 11 clients**, archivés compris | 0 |
| `x' UNION SELECT id_employe, nom, prenom, poste FROM employe -- ` | **la liste des employés**, une autre table | 0 |
| `x' UNION SELECT …, CONCAT(salaire) FROM employe -- ` | refusé : la réception n'a pas le droit de lire `salaire` | 0 |
| `x'; UPDATE client SET nom = 'Pirate' WHERE id_client = 1 -- ` | refusé (voir ci-dessous) | 0 |

Le script affiche aussi la **requête réellement exécutée**. Par exemple, avec `x' OR '1'='1` :

```sql
SELECT … FROM client WHERE supprime_le IS NULL AND nom = 'x' OR '1'='1'
```

`AND` passe avant `OR`, et `'1'='1'` est toujours vrai : la base renvoie toute la table, y compris les clients archivés que la condition `supprime_le IS NULL` devait cacher.

## Pourquoi les essais 4 et 5 échouent quand même

La route vulnérable laisse l'attaquant écrire du SQL, mais la base limite encore ce qu'il peut faire. C'est la **défense en profondeur** : plusieurs protections, chacune utile si une autre a cédé.

- **Le rôle** : la requête tourne avec `role_reception`, qui ne lit pas les salaires et ne supprime rien (`sql/05_roles.sql`). L'injection ne donne jamais plus de droits que le rôle.
- **Une seule instruction** :
  - **PostgreSQL** : la bibliothèque `pg` accepte plusieurs instructions dans une requête sans paramètre. Sans protection, le `UPDATE` serait exécuté ; c'est vérifié. La démo met donc sa transaction en lecture seule (`SET TRANSACTION READ ONLY`).
  - **MySQL** : une requête préparée n'accepte qu'une instruction. D'où l'erreur de syntaxe.

Ces protections **ne remplacent pas** la requête préparée : l'essai 2 réussit malgré elles et expose tous les clients.

## Le « faux ami » du cours, vérifié

Sous MySQL, la route vulnérable passe par `execute()` : c'est une **vraie requête préparée**. Elle reste pourtant vulnérable, parce que la saisie a été collée dans la chaîne **avant** la préparation :

> Préparer une requête déjà concaténée ne protège de rien. (`04 Injection SQL.pdf`, page 9)

La protection vient du **marqueur** (`$1` ou `?`) avec la valeur envoyée à part, pas du mot « préparer ».

## Et dans le reste de l'API ?

Toutes les autres routes utilisent des marqueurs (`$1, $2…`), jamais de concaténation de saisie. Les seuls morceaux insérés dans le texte SQL sont écrits par nous, jamais par l'utilisateur :
- le nom du rôle dans `SET ROLE` : `SET ROLE` n'accepte pas de paramètre, donc le nom est pris dans une liste fermée (`db.js`) ;
- les fragments du `dialecte` (`DATEDIFF`, `CAST`…), qui sont des constantes du code.

La saisie de l'utilisateur, elle, passe toujours par un marqueur.
