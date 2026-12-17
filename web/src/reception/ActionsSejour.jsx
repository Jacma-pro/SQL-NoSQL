// Boutons d'un séjour selon son statut, partagés par le tableau de bord,
// l'écran Séjours et la fiche client :
//   réservé  → Check-in, Annuler     en cours → Check-out     + Dossier (toujours)
//
// Les règles (chambre propre, séjour soldé…) sont vérifiées par les procédures
// SQL : si elles refusent, leur message s'affiche en haut de l'écran.
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { appelerApi, envoyerApi } from '../api.js';
import Bouton from '../composants/Bouton.jsx';
import { formaterPrix } from '../format.js';
import DossierSejour from './DossierSejour.jsx';

export default function ActionsSejour({ sejour, onChange }) {
  const { notifier } = useOutletContext();
  const [envoi, setEnvoi] = useState(false);
  const [dossierOuvert, setDossierOuvert] = useState(false);

  async function executer(action, succes) {
    setEnvoi(true);
    try {
      await envoyerApi(`/api/reception/sejours/${sejour.id_sejour}/${action}`);
      notifier('succes', succes);
      onChange();
    } catch (e) {
      notifier('erreur', e.message);
    } finally {
      setEnvoi(false);
    }
  }

  async function checkOut() {
    // On relit le reste à payer : celui de la liste peut être dépassé (paiement
    // encaissé à l'instant, ou depuis un autre poste).
    setEnvoi(true);
    try {
      const { reste } = await appelerApi(`/api/reception/sejours/${sejour.id_sejour}`);
      if (reste > 0) {
        // On ouvre le dossier pour encaisser, au lieu d'un simple refus.
        notifier('erreur', `Il reste ${formaterPrix(reste)} à encaisser avant le check-out.`);
        setDossierOuvert(true);
        return;
      }
    } catch (e) {
      notifier('erreur', e.message);
      return;
    } finally {
      setEnvoi(false);
    }
    await executer('check-out', `Check-out de ${sejour.client} effectué. Ménage demandé pour la ${sejour.numero}.`);
  }

  function annuler() {
    if (window.confirm(`Annuler la réservation ${sejour.reference} de ${sejour.client} ?`)) {
      executer('annulation', `Réservation ${sejour.reference} annulée.`);
    }
  }

  return (
    <div className="actions-sejour">
      {sejour.statut === 'reserve' && (
        <Bouton
          petit
          disabled={envoi}
          onClick={() => executer('check-in', `Check-in de ${sejour.client} effectué, chambre ${sejour.numero}.`)}
        >
          Check-in
        </Bouton>
      )}
      {sejour.statut === 'en_cours' && (
        <Bouton petit variante="secondaire" disabled={envoi} onClick={checkOut}>Check-out</Bouton>
      )}
      <button type="button" className="lien-discret" onClick={() => setDossierOuvert(true)}>Dossier</button>
      {sejour.statut === 'reserve' && (
        <button type="button" className="lien-danger" disabled={envoi} onClick={annuler}>Annuler</button>
      )}

      {dossierOuvert && (
        <DossierSejour idSejour={sejour.id_sejour} onFermer={() => setDossierOuvert(false)} onChange={onChange} />
      )}
    </div>
  );
}
