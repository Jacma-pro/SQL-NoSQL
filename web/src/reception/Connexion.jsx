// Page de connexion du personnel (réception et direction).
// Le ménage se connecte dans l'application mobile.
import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import Signature from '../composants/Signature.jsx';
import Bouton from '../composants/Bouton.jsx';
import { envoyerApi } from '../api.js';
import { accueilDuProfil, enregistrerSession, lireSession } from '../session.js';

export default function Connexion() {
  const naviguer = useNavigate();
  const [parametres] = useSearchParams();
  const [identifiant, setIdentifiant] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState(
    parametres.get('expiree') ? 'Votre session a expiré : reconnectez-vous.' : null
  );
  const [envoi, setEnvoi] = useState(false);

  // Déjà connecté : directement à son écran.
  const session = lireSession();
  if (session) return <Navigate to={accueilDuProfil(session.compte.profil)} replace />;

  async function seConnecter(e) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try {
      const { jeton, compte } = await envoyerApi('/api/auth/connexion', { identifiant, mot_de_passe: motDePasse });
      if (compte.profil === 'menage') {
        setErreur('Le profil ménage se connecte dans l’application mobile.');
        return;
      }
      enregistrerSession({ jeton, compte });
      naviguer(accueilDuProfil(compte.profil), { replace: true });
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
      setMotDePasse('');
    }
  }

  return (
    <main className="connexion">
      <form className="panneau connexion__carte" onSubmit={seConnecter}>
        <Signature sousTitre="ESPACE PERSONNEL" href="/" />
        <h1 className="panneau__titre panneau__titre--moyen">Connexion</h1>

        <label className="champ">
          <span className="champ__libelle">Identifiant</span>
          <span className="champ__valeur">
            <input
              autoComplete="username"
              autoCapitalize="none"
              required
              value={identifiant}
              onChange={(e) => setIdentifiant(e.target.value)}
            />
          </span>
        </label>
        <label className="champ">
          <span className="champ__libelle">Mot de passe</span>
          <span className="champ__valeur">
            <input
              type="password"
              autoComplete="current-password"
              required
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
            />
          </span>
        </label>

        {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
        <Bouton type="submit" pleineLargeur disabled={envoi}>{envoi ? 'Connexion…' : 'Se connecter'}</Bouton>
      </form>
    </main>
  );
}
