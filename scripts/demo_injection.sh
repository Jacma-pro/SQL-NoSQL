#!/bin/sh
# Démo d'injection SQL : chaque saisie est envoyée aux deux versions de la
# recherche de client, la vulnérable puis la sécurisée.
#
# Prérequis : DEMO_INJECTION=1 dans le .env, puis
#   docker compose up -d --force-recreate api
# Usage : ./scripts/demo_injection.sh [adresse de l'API]
# Explications : docs/injection-sql.md
API="${1:-http://localhost:3000/api}"

essayer() {
  titre=$1; saisie=$2
  echo
  echo "=== $titre"
  echo "    saisie : $saisie"
  for version in vulnerable securisee; do
    curl -s -G "$API/demo-injection/$version" --data-urlencode "nom=$saisie" |
      python3 -c '
import json, sys
version = sys.argv[1]
r = json.load(sys.stdin)
erreur = r.get("erreur")
if erreur:
    print("    %-10s -> REFUSÉ par la base : %s" % (version, erreur))
else:
    lignes = r["data"]
    noms = [" ".join(str(v) for v in list(l.values())[1:3]) for l in lignes[:6]]
    suite = " …" if len(lignes) > 6 else ""
    print("    %-10s -> %d ligne(s)%s" % (version, len(lignes), (" : " + ", ".join(noms) + suite) if lignes else ""))
    if version == "vulnerable":
        print("               requête exécutée : " + " ".join(r["sql"]["texte"].split()))
' "$version"
  done
}

essayer "1. Recherche normale" "Moreau"
essayer "2. OR 1=1 : toute la table, clients archivés compris" "x' OR '1'='1"
essayer "3. UNION : lire une autre table (les employés)" "x' UNION SELECT id_employe, nom, prenom, poste FROM employe -- "
essayer "4. UNION sur les salaires : bloqué par le rôle de la réception" "x' UNION SELECT id_employe, nom, prenom, CONCAT(salaire) FROM employe -- "
essayer "5. Deuxième instruction : modifier un client" "x'; UPDATE client SET nom = 'Pirate' WHERE id_client = 1 -- "
