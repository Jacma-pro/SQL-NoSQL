# Avancement du projet « Hôtel »

Mis à jour le **18/12/2026**. Le plan complet est dans [`projet.md`](projet.md) ; ce fichier dit seulement **où on en est** et **qui fait quoi**.

## Comment s'en servir

1. **Avant de commencer une tâche**, mettez votre prénom dans la colonne « Qui » et passez-la en 🟡, dans une PR ou un commit sur `main`. Comme ça, personne ne la commence en double.
2. **Une tâche = une branche = une PR.** On ne pousse pas directement sur `main`.
3. **Faites `git pull` avant de coder**, surtout après avoir fusionné une PR sur GitHub.
4. **Une fois la PR fusionnée**, passez la tâche en ✅ ici.

✅ fait · 🟡 en cours · ⬜ à faire · ❓ à décider

## Échéances

| Date | Séance | Objectif |
|---|---|---|
| 18/12 | en autonomie | MongoDB, application mobile minimale, sécurité |
| **27/01** | **dernière séance, évaluation individuelle** | migration MySQL, documentation, démo |

L'évaluation est **individuelle** : chacun doit savoir expliquer **toutes** les parties, pas seulement les siennes.

---

## Ce qui est fait

| Partie | Contenu | Où |
|---|---|---|
| Modélisation | MCD et MLD | FigJam « SQL » |
| Tables et contraintes | 10 tables, clés, `CHECK`, `UNIQUE`, index | `sql/01_schema.sql` |
| Données de test | seed avec des dates relatives, qui reste valable quel que soit le jour | `sql/02_seed.sql` |
| Vues et fonctions | `v_facture_sejour`, `v_chambres_disponibles`, `v_occupation_du_jour`, `v_ca_par_categorie`, `montant_sejour()`, `chambres_libres()`, `employe_menage_disponible()` | `sql/03_vues_fonctions.sql` |
| Procédures (transactions) | `check_in()` et `check_out()`, y compris départ anticipé et départ en retard | `sql/03_vues_fonctions.sql` |
| Triggers | refus des réservations qui se chevauchent ou sur une chambre en maintenance ; après un ménage, chambre « propre » ; après une maintenance, chambre « sale » et ménage créé | `sql/04_triggers.sql` |
| Rôles | `role_reception`, `role_direction`, `role_menage` (droits par table et par colonne) | `sql/05_roles.sql` |
| Environnement | Docker Compose : PostgreSQL 16, API, front | `docker-compose.yml` |
| API | routes réception, direction, ménage, réservation publique ; chaque route dans une transaction avec `SET LOCAL ROLE`, sauf les lectures du site public (cf. Sécurité) ; requêtes paramétrées | `api/` |
| Front | site public, réception (tableau de bord, réserver, séjours, dossier, clients), direction | `web/` |
| Sauvegarde | `pg_dump` vers `sauvegardes/`, restauration testée en local | `scripts/sauvegarder.sh`, `scripts/restaurer_local.sh`, `docs/sauvegarde.md` |
| Restauration et mise en ligne | restauration sur Supabase, rôles recréés, accès public (`anon`) fermé, vérification du nombre de lignes | `scripts/restaurer_supabase.sh`, projet Supabase `hotel-sql` |

---

## Ce qui reste à faire

### 1. Sécurité

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| Rôle pour le site public, et retrait du `GRANT SELECT ON ALL TABLES` provisoire de `hotel_api` | Les routes publiques (`hotels.js`, `categories.js`, `prestations.js`) se connectent en `hotel_api`, qui peut tout lire, y compris les salaires et le chiffre d'affaires | | ⬜ |
| Authentification par profil (réception, direction, ménage) : un mot de passe ou un jeton par profil, **vérifié par l'API** | Les routes réception et direction, salaires compris, sont ouvertes à quiconque peut joindre l'API. Choisir un profil dans l'interface ne suffit pas : on peut toujours appeler les routes directement. API, front et appli mobile faits : `docs/authentification.md`. Les comptes sont uniquement dans PostgreSQL | Grégory | 🟡 |
| Démo d'injection SQL : une version vulnérable à côté de la version sécurisée | Notion du cours (`04 Injection SQL.pdf`). Route vulnérable dans son propre fichier, désactivée par défaut. ⚠️ La PR #15 a été fusionnée dans `feature/api-mysql`, **pas dans `main`** : il faut une PR de `feature/api-mysql` vers `main` | Dorian | 🟡 |
| Passer la liste OWASP de base (XSS, validation des entrées, `.env`) | Notion du cours (page 4) | | ⬜ |

### 2. SQL

Les trois premières tâches viennent de la relecture de la #5 par Grégory, qui y donne les requêtes pour reproduire chaque cas. Elles sont classées par priorité.

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| `check_in()` : refuser s'il y a déjà un séjour `en_cours` dans la chambre | Le jour d'un départ pas encore fait, deux clients peuvent être en cours dans la même chambre | Dorian | ✅ |
| Ménage terminé : ne remettre « propre » qu'une chambre `sale`, jamais une chambre en maintenance | Le trigger ne regarde pas l'état de la chambre | Dorian | ✅ |
| Trigger : refuser une réservation sur une chambre en maintenance | L'API passe par `chambres_libres()`, qui les écarte, mais un `INSERT` direct est accepté | Dorian | ✅ |
| Fin de maintenance : chambre toujours « sale » et ménage créé automatiquement | Un ménage fait pendant les travaux laissait la chambre « propre » alors que les travaux ont pu la salir (remarque de Grégory sur la #7) | Dorian | ✅ |
| Décider si les nuits de retard sont facturées | Aujourd'hui, seules les nuits prévues le sont | | ❓ |
| Démo `EXPLAIN` avec et sans index, sur un gros volume de séjours | Notion du cours : index (page 12). Côté MongoDB, c'est fait (Q10 de `docs/mongodb-requetes.md`) ; côté SQL, prévu dans la démo SQL (`docs/sql-requetes.md`) | | ⬜ |
| Montrer les notions du PDF encore absentes : tables temporaires, insertion en masse (CSV), `TRUNCATE` | Points listés pages 10 à 12. Déjà présents : `CROSS JOIN` (`direction.js`) et `UNION ALL` (`restaurer_supabase.sh`) | | ⬜ |
| Remboursement quand un client a trop payé (`reste_a_payer` négatif après un départ anticipé) | Facultatif | | ⬜ |

### 3. Front

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| Check-out anticipé : réclamer le montant recalculé (`ActionsSejour.jsx`) | L'écran demande encore le prix du séjour prévu : 346 € au lieu de 126 € pour le séjour 8, ce qui bloque le départ anticipé | Grégory | ✅ |
| Site public : calculer les disponibilités avec `chambres_libres()` | `hotels.js` a ses propres requêtes : en cas de départ en retard, une chambre peut s'afficher libre. La réservation elle-même reste correcte | Grégory | ✅ |

### 4. Sauvegarde

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| Une page `docs/sauvegarde.md` : quoi, quand, combien de temps on garde, où (règle 3-2-1), comment on teste la restauration | Fait : `docs/sauvegarde.md`. Rotation des 10 dernières sauvegardes | Dorian | ✅ |
| Script de restauration en local, pas seulement vers Supabase | `scripts/restaurer_local.sh` : test de restauration dans une base à part, ou `--remplacer` | Dorian | ✅ |

### 5. NoSQL (MongoDB)

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| Base MongoDB : démonstration indépendante de l'application | Partie NoSQL du module (`03 BD NoSQL.pdf`). Mêmes données que le seed SQL, `_id` en ObjectId, règles `$jsonSchema`, index unique, composé et TTL. L'API ne s'en sert plus. Installation : `docs/mongodb.md` ; requêtes Q1 à Q12 (comparées au SQL) et M1 à M6 : `docs/mongodb-requetes.md` | Grégory | 🟡 PR `feature/mongodb-autonome` |
| Collection `avis` (note, commentaire, tags, réponse) | Données à schéma libre, dans la base de démo (requêtes M3 et M4). La route `/api/avis` est retirée : plus d'écran prévu | Grégory | 🟡 PR `feature/mongodb-autonome` |
| Collection `journal` : chaque action de l'API (qui, quand, quelle requête, durée) | Supposait que l'API écrive dans MongoDB, qui est maintenant indépendant de l'application : à abandonner, ou à remplacer par des données de démo | Dorian | ❓ |
| Comparatif SGBDR et NoSQL (ACID et BASE, schéma, jointures et documents imbriqués) | Livrable. Le cours donne la matière : ACID et BASE, théorème CAP, les 4 modèles NoSQL. Première version : `docs/comparatif-sql-nosql.md`, à relire à deux. ⚠️ À mettre à jour : il dit encore que l'application utilise MongoDB pour les avis | les deux | 🟡 |

### 6. Application mobile (ménage)

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| Appli Expo : liste des interventions et bouton « Chambre propre » | Fusionnée (PR #10). Reste à l'essayer sur un vrai téléphone | Grégory | 🟡 |
| Signaler un incident sur une chambre, stocké dans MongoDB | Supposait que l'appli écrive dans MongoDB, qui est maintenant indépendant : à abandonner, ou à stocker dans PostgreSQL | | ❓ |

### 7. Migration vers MySQL

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| Convertir le DDL : `IDENTITY` devient `AUTO_INCREMENT`, plus les types, procédures et triggers | Exigence du module. Fait dans `sql/mysql/` (tables, vues, fonctions, procédures, triggers, rôles) | Dorian | ✅ |
| Exporter les données et les importer dans MySQL | `scripts/migrer_vers_mysql.sh` : export CSV, `LOAD DATA INFILE`, puis vérification des deux côtés | Dorian | ✅ |
| Rebrancher l'API sur MySQL | L'API marche sur les deux bases, au choix avec `SGBD` dans le `.env`. Détails à la fin de `docs/migration-mysql.md` | Dorian | ✅ |
| Lister les différences rencontrées | Livrable : `docs/migration-mysql.md` | Dorian | ✅ |

### 8. Documentation et démo

| Tâche | Pourquoi | Qui | État |
|---|---|---|---|
| Dossier `docs/` : MCD, MLD, captures, comparatifs | Livrable | | ⬜ |
| `README.md` : comment lancer le projet | | | ⬜ |
| Mettre à jour `projet.md` | Il ne décrit pas le site public et prévoit toujours le panneau « SQL exécuté » | | ⬜ |
| Scénario de démo pour le 27/01 : quoi montrer, dans quel ordre | | | ⬜ |
| Chacun relit et sait expliquer les parties de l'autre | Évaluation individuelle | les deux | ⬜ |

---

## À décider ou à demander au prof

| Question | État |
|---|---|
| Qu'est-ce que le « Grand Projet Applicatif » ? Le sujet de l'hôtel convient-il ? | ❓ |
| Docker vers Supabase (PostgreSQL vers PostgreSQL) compte-t-il comme migration, ou faut-il bien MySQL ? | ❓ Par sécurité, on prévoit MySQL |
| On remet le panneau « SQL exécuté » dans le front ? L'API renvoie toujours la requête (`sql`) dans chaque réponse | ❓ |

---

## Bon à savoir

- **Après une modification des fichiers `sql/`**, il faut recréer la base locale : `docker compose down -v` puis `npm run dev`. **Ça efface la base locale.**
- **Mettre à jour Supabase** : une sauvegarde, puis `./scripts/restaurer_supabase.sh sauvegardes/<fichier>.sql`. Ensuite, attendez quelques secondes avant de vous connecter avec `hotel_api` : le pooler de Supabase garde l'ancien mot de passe en cache un court instant.
- **Migration vers MySQL** : `docker compose --profile mysql up -d db mysql` puis `./scripts/migrer_vers_mysql.sh`. Il faut `MYSQL_ROOT_PASSWORD` dans le `.env` (voir `.env.example`). Pour faire tourner l'API sur MySQL : `SGBD=mysql` dans le `.env`, puis `docker compose --profile mysql up -d --force-recreate api`. Détails dans `docs/migration-mysql.md`.
- **Ne commitez jamais le `.env`.** Il est dans le `.gitignore` ; seul `.env.example`, avec des valeurs factices, est versionné.
