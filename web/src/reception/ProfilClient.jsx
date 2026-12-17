// Colonne de gauche de la fiche client : identité, coordonnées, bilan des
// séjours passés, et modification des coordonnées.
import { useState } from 'react';
import { envoyerApi } from '../api.js';
import ChampsClient from '../composants/ChampsClient.jsx';
import Badge from '../composants/Badge.jsx';
import Bouton from '../composants/Bouton.jsx';
import { formaterDate, formaterPrix, nombreNuits } from '../format.js';

export default function ProfilClient({ client, sejours, onModifie }) {
  const initiales = `${client.prenom[0]}${client.nom[0]}`.toUpperCase();
  const archivee = client.supprime_le !== null;

  // null = lecture ; sinon, les coordonnées en cours de modification.
  const [saisie, setSaisie] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function enregistrer(e) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try {
      await envoyerApi(`/api/reception/clients/${client.id_client}`, saisie, 'PUT');
      setSaisie(null);
      onModifie();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  }

  // Bilan des séjours terminés.
  const termines = sejours.filter((s) => s.statut === 'termine');
  const nuits = termines.reduce((total, s) => total + nombreNuits(s.arrivee, s.depart), 0);
  const montant = termines.reduce((total, s) => total + s.total, 0);
  const resteDu = termines.reduce((total, s) => total + s.reste, 0);
  // Premier séjour = le plus ancien (les séjours arrivent du plus récent au plus ancien).
  const premierSejour = sejours.at(-1);

  return (
    <div className="profil-client">
      <section className="panneau profil-client__carte">
        <h2 className="panneau__titre panneau__titre--moyen">{client.prenom} {client.nom}</h2>

        <div className="profil-client__identite">
          <span className="profil-client__initiales" aria-hidden="true">{initiales}</span>
          <div className="profil-client__statut">
            {archivee ? (
              <Badge variante="neutre">Fiche archivée</Badge>
            ) : (
              <Badge>Fiche active</Badge>
            )}
            {premierSejour && (
              <p className="profil-client__depuis">Premier séjour le {formaterDate(premierSejour.arrivee)}</p>
            )}
          </div>
        </div>

        <hr className="separateur" />

        <div className="profil-client__coordonnees">
          <p className="profil-client__rubrique">COORDONNÉES</p>
          <p>{client.email}</p>
          {client.telephone && <p>{client.telephone}</p>}
        </div>

        <hr className="separateur" />

        <p className="profil-client__bilan">
          <span className="profil-client__ligne">
            {termines.length} séjour{termines.length > 1 ? 's' : ''} terminé{termines.length > 1 ? 's' : ''} ·{' '}
            {nuits} nuit{nuits > 1 ? 's' : ''}
          </span>
          <span className="profil-client__ligne">
            {formaterPrix(montant)} de séjours passés,{' '}
            {resteDu > 0 ? `dont ${formaterPrix(resteDu)} à régler` : 'réglés'}
          </span>
        </p>

        {/* Une fiche archivée est en lecture seule. */}
        {!archivee && !saisie && (
          <Bouton
            variante="secondaire"
            pleineLargeur
            onClick={() => { setErreur(null); setSaisie(client); }}
          >
            Modifier les coordonnées
          </Bouton>
        )}
        {!archivee && saisie && (
          <form className="profil-client__formulaire" onSubmit={enregistrer}>
            <ChampsClient valeurs={saisie} onChanger={setSaisie} />
            {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
            <div className="reserver__choix">
              <Bouton petit type="submit" disabled={envoi}>Enregistrer</Bouton>
              <Bouton petit variante="secondaire" onClick={() => setSaisie(null)}>Annuler</Bouton>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
