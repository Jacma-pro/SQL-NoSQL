# Connexion du personnel

Avant, n'importe qui pouvait appeler `/api/reception` ou `/api/direction`, salaires compris : choisir un profil dans l'interface ne protégeait rien. Maintenant, chaque route du personnel demande un **jeton**, obtenu avec un identifiant et un mot de passe.

## Essayer

Comptes de démonstration, tous avec le mot de passe **`Hotel2026!`** :

| Identifiant | Employé | Profil | Hôtel |
|---|---|---|---|
| `cmarchand` | Claire Marchand, directrice | direction | du Parc |
| `mdubois`, `sperrin` | réceptionnistes | reception | du Parc |
| `lnguyen`, `alopez`, `itraore` | gouvernante, ménage | menage | du Parc |
| `erossi` | Elena Rossi, directrice | direction | Belledonne |
| `hgarnier` | réceptionniste | reception | Belledonne |
| `lfaure` | ménage | menage | Belledonne |

- **Site** : <http://localhost:5173/connexion>. La direction a en plus les écrans « Direction » et « Comptes ».
- **Appli mobile** : un compte ménage (ou direction).

Installation : `JWT_SECRET` dans le `.env` (voir `.env.example`), puis recréer la base, car la table `compte` est nouvelle : `docker compose down -v` puis `npm run dev`.

## Qui a accès à quoi

| Routes | Profils | Rôle SQL utilisé ensuite |
|---|---|---|
| `/api/hotels`, `/api/reservations`, `/api/avis`… (site public) | tout le monde | — |
| `/api/reception` | reception, direction | `role_reception` |
| `/api/direction` | direction | `role_direction` |
| `/api/direction/comptes` | direction | `role_auth` |
| `/api/menage` | menage, direction | `role_menage` |

**Deux verrous** : le profil (dans l'API) décide **qui** peut appeler une route ; le rôle SQL (`SET ROLE`) limite **ce que** la requête peut faire dans la base. Une faille dans l'un ne suffit pas.

## Comment ça marche

```
POST /api/auth/connexion { identifiant, mot_de_passe }
  → role_auth lit le compte dans la base SQL
  → scrypt compare le mot de passe à l'empreinte
  → la tentative est notée dans MongoDB (connexions)
  ← { jeton, compte }

GET /api/reception/...   Authorization: Bearer <jeton>
  → exigerProfil : signature et date du jeton, puis compte relu dans la base (actif ? profil ?)
  → la route, avec SET ROLE role_reception
```

| Fichier | Rôle |
|---|---|
| `sql/01_schema.sql` | Table `compte`, liée à `employe` par clé étrangère |
| `sql/05_roles.sql` | `role_auth` : le **seul** rôle qui lit les empreintes |
| `api/src/auth/motDePasse.js` | Hachage scrypt avec sel |
| `api/src/auth/jeton.js` | Création et vérification des JWT |
| `api/src/auth/exigerProfil.js` | Le middleware qui protège les routes |
| `api/src/auth/copieMongo.js` | Copie des comptes dans MongoDB, historique des connexions |
| `api/src/routes/auth.js` | Connexion, limite des essais |
| `api/src/routes/comptes.js` | Création, désactivation, changement de profil |
| `web/src/session.js`, `reception/Connexion.jsx`, `reception/Comptes.jsx` | Le front |
| `mobile/src/Connexion.js` | L'appli mobile |

## Les notions

**Hachage avec sel.** On ne stocke jamais le mot de passe, seulement `scrypt$<sel>$<empreinte>`. scrypt est lent exprès : un voleur de la table doit refaire ce calcul à chaque essai. Le sel, différent pour chaque compte, fait que deux mots de passe identiques n'ont pas la même empreinte : dans le seed, les 9 comptes ont le même mot de passe et 9 empreintes différentes.

**JWT.** `en-tête.contenu.signature`, en base64. Le contenu (`{ sub: "2", exp: … }`) est **lisible** par tout le monde, mais la signature est calculée avec `JWT_SECRET`, que seule l'API connaît. Changer `sub` en `1` pour devenir la directrice casse la signature : refusé (testé). Un jeton `alg: none`, sans signature, est refusé aussi.

**Le jeton dit qui, la base dit quoi.** Le jeton ne contient que l'`id_compte`. À chaque requête, l'API relit le compte : un compte désactivé est bloqué tout de suite, même avec un jeton encore valable.

**Ne rien laisser deviner.** Identifiant inconnu ou mot de passe faux : le même message, et le même temps de réponse (on calcule quand même un scrypt sur une empreinte factice). Sinon, on pourrait tester quels identifiants existent.

**Force brute.** Après 5 mots de passe faux sur un identifiant, refus pendant 15 minutes (429).

**401 ou 403.** 401 : « je ne sais pas qui tu es » (pas de jeton, jeton faux, compte désactivé). 403 : « je sais qui tu es, et c'est non » (un compte ménage sur `/api/direction`).

## La même donnée dans deux bases

| | Base SQL (`compte`) | MongoDB (`utilisateurs`) |
|---|---|---|
| Rôle | **source de vérité** : la connexion se vérifie ici | copie, pour la lecture |
| Forme | une ligne, l'employé est une clé étrangère | un document, l'employé et son hôtel **dedans** |
| Mot de passe | l'empreinte | **jamais**, même hachée |
| Garantie | clé étrangère, `UNIQUE`, `CHECK` | règles `$jsonSchema` |

Chaque création ou modification écrit d'abord dans la base SQL, puis recopie le compte dans MongoDB (*upsert* : mise à jour s'il existe, création sinon). Si MongoDB est arrêté, le compte est quand même créé, et la réponse dit `copie_mongo: false`. La copie est rattrapée au prochain démarrage de l'API, qui recopie tous les comptes : c'est la **cohérence à terme** de BASE (testé).

La collection `connexions` garde chaque tentative : `{ identifiant, id_compte, profil, reussie, motif, ip, le }`. `motif` vaut `inconnu`, `mot_de_passe`, `desactive` ou `bloque`. `id_compte` et `profil` sont `null` si l'identifiant n'existe pas.

## Limites connues

- Le jeton est gardé dans `sessionStorage` : un script injecté (XSS) pourrait le lire. Un cookie `HttpOnly` serait plus sûr, mais demande de gérer le CSRF.
- La limite des essais est en mémoire : remise à zéro au redémarrage de l'API.
- Un compte réception peut lire les séjours des deux hôtels : le jeton ne limite pas encore à l'hôtel de l'employé.
