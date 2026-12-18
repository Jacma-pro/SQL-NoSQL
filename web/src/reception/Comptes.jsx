// Écran « Comptes » (direction) : comptes du personnel, création, activation.
//
// Chaque modification est écrite dans la base SQL, puis recopiée dans MongoDB
// (collection utilisateurs). L'API dit si la copie a réussi : copie_mongo.
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Badge from '../composants/Badge.jsx';
import Bouton from '../composants/Bouton.jsx';
import { envoyerApi, useApi } from '../api.js';
import { lireSession } from '../session.js';

const PROFILS = { reception: 'Réception', direction: 'Direction', menage: 'Ménage' };

/** Message après une écriture, qui dit aussi si MongoDB a suivi. */
function compteRendu(texte, copieMongo) {
  return copieMongo ? `${texte} Copie MongoDB à jour.` : `${texte} ⚠ Copie MongoDB en retard : rattrapée au prochain démarrage de l’API.`;
}

function NouveauCompte({ employes, onCree }) {
  const { notifier } = useOutletContext();
  const [champs, setChamps] = useState({ id_employe: '', identifiant: '', mot_de_passe: '', profil: 'reception' });
  const [erreur, setErreur] = useState(null);
  const modifier = (nom) => (e) => setChamps((c) => ({ ...c, [nom]: e.target.value }));

  async function creer(e) {
    e.preventDefault();
    setErreur(null);
    try {
      const { compte, copie_mongo: copie } = await envoyerApi('/api/direction/comptes', champs);
      notifier(copie ? 'succes' : 'erreur', compteRendu(`Compte « ${compte.identifiant} » créé.`, copie));
      setChamps({ id_employe: '', identifiant: '', mot_de_passe: '', profil: 'reception' });
      onCree();
    } catch (err) {
      setErreur(err.message);
    }
  }

  if (employes.length === 0) return null;
  return (
    <form className="panneau" onSubmit={creer}>
      <h2 className="panneau__titre panneau__titre--moyen">Nouveau compte</h2>
      <div className="champs-client">
        <label className="champ">
          <span className="champ__libelle">Employé</span>
          <span className="champ__valeur">
            <select required value={champs.id_employe} onChange={modifier('id_employe')}>
              <option value="">Choisir…</option>
              {employes.map((e) => (
                <option key={e.id_employe} value={e.id_employe}>{e.prenom} {e.nom} · {e.poste}</option>
              ))}
            </select>
          </span>
        </label>
        <label className="champ">
          <span className="champ__libelle">Identifiant</span>
          <span className="champ__valeur">
            <input required autoComplete="off" value={champs.identifiant} onChange={modifier('identifiant')} />
          </span>
        </label>
        <label className="champ">
          <span className="champ__libelle">Mot de passe (10 caractères au moins)</span>
          <span className="champ__valeur">
            <input type="password" required minLength={10} autoComplete="new-password" value={champs.mot_de_passe} onChange={modifier('mot_de_passe')} />
          </span>
        </label>
        <label className="champ">
          <span className="champ__libelle">Profil</span>
          <span className="champ__valeur">
            <select value={champs.profil} onChange={modifier('profil')}>
              {Object.entries(PROFILS).map(([code, libelle]) => <option key={code} value={code}>{libelle}</option>)}
            </select>
          </span>
        </label>
      </div>
      {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
      <div><Bouton type="submit" petit>Créer le compte</Bouton></div>
    </form>
  );
}

export default function Comptes() {
  const { notifier } = useOutletContext();
  const { donnees, erreur, recharger } = useApi('/api/direction/comptes');
  const moi = lireSession()?.compte.id_compte;

  async function basculer(compte) {
    try {
      const { copie_mongo: copie } = await envoyerApi(`/api/direction/comptes/${compte.id_compte}`, { actif: !compte.actif }, 'PATCH');
      notifier(copie ? 'succes' : 'erreur', compteRendu(`Compte « ${compte.identifiant} » ${compte.actif ? 'désactivé' : 'réactivé'}.`, copie));
    } catch (err) {
      notifier('erreur', err.message);
    }
    recharger();
  }

  if (erreur) return <main className="reception__contenu"><p className="message-erreur" role="alert">{erreur}</p></main>;
  if (!donnees) return <main className="reception__contenu">Chargement…</main>;

  return (
    <main className="reception__contenu">
      <div>
        <h1 className="reception__titre">Comptes</h1>
        <p className="reception__sous-titre">Qui peut se connecter, avec quel profil. Tous établissements.</p>
      </div>

      <div className="tableau">
        <div className="tableau__defilement">
          <table className="tableau-comptes">
            <thead>
              <tr>
                <th scope="col">Employé</th>
                <th scope="col">Identifiant</th>
                <th scope="col">Profil</th>
                <th scope="col">État</th>
                <th scope="col"><span className="visuellement-cache">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {donnees.comptes.map((c) => (
                <tr key={c.id_compte}>
                  <td>
                    <p><strong>{c.employe.prenom} {c.employe.nom}</strong></p>
                    <p className="tableau-comptes__secondaire">{c.employe.poste} · {c.employe.hotel.nom}</p>
                  </td>
                  <td className="tableau-comptes__identifiant">{c.identifiant}</td>
                  <td>{PROFILS[c.profil]}</td>
                  <td>{c.actif ? <Badge>Actif</Badge> : <Badge variante="neutre">Désactivé</Badge>}</td>
                  <td>
                    {c.id_compte !== moi && (
                      <button type="button" className={c.actif ? 'lien-danger' : 'lien-discret'} onClick={() => basculer(c)}>
                        {c.actif ? 'Désactiver' : 'Réactiver'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <NouveauCompte employes={donnees.employes_sans_compte} onCree={recharger} />
    </main>
  );
}
