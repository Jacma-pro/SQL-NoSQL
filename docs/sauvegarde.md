# Sauvegarde et restauration

Une sauvegarde ne vaut que si **on sait la restaurer**. Cette page dit quoi sauvegarder, quand, combien de temps on garde, où, et comment on vérifie que ça marche.

## En pratique

```sh
./scripts/sauvegarder.sh                                    # sauvegarde la base locale
./scripts/restaurer_local.sh sauvegardes/hotel_….sql        # TEST : restaure à côté et compare
./scripts/restaurer_local.sh --remplacer sauvegardes/hotel_….sql   # remet vraiment la base dans cet état
./scripts/restaurer_supabase.sh sauvegardes/hotel_….sql     # met la sauvegarde en ligne
```

## Quoi ?

| Sauvegardé | Pas sauvegardé, et pourquoi |
|---|---|
| Tables, données, vues, fonctions, triggers, index, contraintes (`pg_dump`) | **Les rôles et les mot de passe** : ils appartiennent au serveur, pas à la base. On les recrée avec `sql/05_roles.sql`. |
| | **Les `GRANT`** (`--no-privileges`), pour pouvoir restaurer sur une autre base (Supabase). Ils sont rejoués après la restauration. |
| | **Le `.env`** (secrets) : jamais dans une sauvegarde ni dans Git. |

Le code (schéma, scripts) est déjà sauvegardé par **Git et GitHub**. La sauvegarde ne concerne donc que les **données**.

Le format est un fichier **SQL texte** : on peut l'ouvrir, le lire, et le restaurer avec n'importe quel `psql`.

## Quand ?

| Situation | Fréquence |
|---|---|
| Notre projet (données de démo) | à la main, **avant chaque opération risquée** : migration, restauration, démo |
| Un vrai hôtel | **une par nuit**, automatique (tâche `cron`), et une **avant chaque mise à jour** |

Ce qu'on accepte de perdre se décide d'abord : c'est le **RPO** (*Recovery Point Objective*). Avec une sauvegarde par nuit, on peut perdre jusqu'à 24 h de réservations. Pour perdre moins, il faut aller plus loin que `pg_dump` : archiver le journal des transactions (WAL) permet de restaurer jusqu'à la seconde près (*Point-In-Time Recovery*). Supabase le propose dans ses offres payantes.

L'autre chiffre est le **RTO** (*Recovery Time Objective*) : combien de temps l'hôtel peut rester sans base. Notre restauration prend quelques secondes ; sur une vraie base de plusieurs Go, ce serait plusieurs minutes, d'où l'intérêt de l'avoir déjà testée.

## Combien de temps on garde ?

`sauvegarder.sh` garde **les 10 plus récentes** et supprime les plus anciennes (rotation).

Pour un vrai hôtel, une rotation classique (« grand-père, père, fils ») :
- **7** sauvegardes quotidiennes ;
- **4** hebdomadaires ;
- **12** mensuelles.

On peut ainsi revenir à hier, mais aussi au mois dernier, si une erreur est découverte tard.

⚠️ Le **RGPD** limite cette durée : une sauvegarde contient les données des clients. Un client supprimé reste dans les anciennes sauvegardes jusqu'à ce qu'elles expirent. C'est l'une des raisons de ne pas les garder indéfiniment.

## Où ? La règle 3-2-1

- **3** copies des données ;
- sur **2** supports différents ;
- dont **1** hors site.

| Copie | Chez nous | Pour un vrai hôtel |
|---|---|---|
| 1. La base elle-même | volume Docker `pgdata` | le serveur de production |
| 2. Support local | dossier `sauvegardes/`, hors de Git (`.gitignore`) | un disque ou un NAS **séparé** du serveur |
| 3. Hors site | Supabase (une copie restaurée), au moins temporairement | un stockage cloud (S3, Backblaze…), **chiffré** et dans un autre lieu |

**Pourquoi hors site** : un incendie, un vol ou un rançongiciel touche tout ce qui est dans le même bâtiment, ou sur le même réseau.

**Pourquoi pas dans Git** : les sauvegardes contiennent des données personnelles (noms, e-mails, téléphones). Un dépôt n'est pas fait pour ça : tout ce qui y entre reste dans l'historique.

## Comment on vérifie que ça marche ?

C'est l'étape la plus oubliée. `restaurer_local.sh` sans option fait un **test de restauration** :
1. il crée une base à part, `hotel_restauration` ;
2. il y restaure la sauvegarde, en une seule transaction ;
3. il compare avec la base actuelle : nombre de lignes par table, total des paiements, nombre de vues, fonctions et triggers ;
4. il supprime la base de test.

La base `hotel` n'est pas touchée. Exemple :

```
   paiement : 17   |   paiement : 18
   total des paiements : 4346.00   |   total des paiements : 4445.00
```

Ici, un paiement a été enregistré depuis la sauvegarde. Le test réussit quand même : ce qui compte, c'est que la restauration soit allée au bout.

Pour un vrai hôtel : un test de restauration **régulier** (par exemple tous les mois), noté avec sa date et sa durée.

## Les protections des scripts

| Risque | Protection |
|---|---|
| Restaurer par erreur sur la vraie base | Sans `--remplacer`, on restaure dans une base de test |
| Regretter une restauration | `--remplacer` fait d'abord une sauvegarde de l'état actuel |
| Restauration qui échoue au milieu | une seule transaction (`--single-transaction`) : tout ou rien |
| Fichier coupé (disque plein, copie interrompue) | refusé : `pg_dump` finit toujours par `-- PostgreSQL database dump complete` |
| Sauvegarde ratée qui a l'air valide | `pg_dump` écrit dans un `.part`, renommé seulement s'il est complet |
| Disque rempli par les sauvegardes | rotation : 10 maximum |

Le fichier coupé, c'est un piège trouvé en testant. Il ne contient **aucune erreur SQL** : il s'arrête juste au milieu. Sans la vérification, `psql` validait les `DROP TABLE` du début sans les `CREATE` de la suite, et la base se retrouvait vide. Le « tout ou rien » ne protège que contre les erreurs, pas contre un fichier incomplet.

## Et MySQL ?

La base MySQL est **recréée à partir de PostgreSQL** par `scripts/migrer_vers_mysql.sh`. Sauvegarder PostgreSQL suffit donc. Si MySQL devenait la base principale, l'équivalent de `pg_dump` serait `mysqldump --single-transaction --routines --triggers`.
