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
  // null = fermé ; 'consultation', ou 'depart' s'il faut encaisser avant le check-out.
  const [dossier, setDossier] = useState(null);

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
    // On relit le séjour : celui de la liste peut être dépassé (paiement
    // encaissé à l'instant, ou depuis un autre poste).
    let aJour;
    setEnvoi(true);
    try {
      aJour = await appelerApi(`/api/reception/sejours/${sejour.id_sejour}`);
    } catch (e) {
      notifier('erreur', e.message);
      return;
    } finally {
      setEnvoi(false);
    }

    // Départ anticipé : seules les nuits passées sont dues (reste_au_depart).
    const { nuits_en_moins: nuitsEnMoins, reste_au_depart: reste } = aJour;
    if (reste > 0) {
      // On ouvre le dossier pour encaisser, au lieu d'un simple refus.
      notifier('erreur', `Il reste ${formaterPrix(reste)} à encaisser avant le check-out.`);
      setDossier('depart');
      return;
    }
    const tropPercu = reste < 0 ? ` Trop-perçu à rembourser : ${formaterPrix(-reste)}.` : '';
    if (nuitsEnMoins > 0) {
      const nuits = `${nuitsEnMoins} nuit${nuitsEnMoins > 1 ? 's' : ''}`;
      if (!window.confirm(`Départ anticipé de ${sejour.client} : ${nuits} en moins, le séjour s'arrête aujourd'hui.${tropPercu} Confirmer ?`)) return;
    }
    await executer(
      'check-out',
      `Check-out de ${sejour.client} effectué. Ménage demandé pour la ${sejour.numero}.${tropPercu}`
    );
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
      <button type="button" className="lien-discret" onClick={() => setDossier('consultation')}>Dossier</button>
      {sejour.statut === 'reserve' && (
        <button type="button" className="lien-danger" disabled={envoi} onClick={annuler}>Annuler</button>
      )}

      {dossier && (
        <DossierSejour
          idSejour={sejour.id_sejour}
          pourDepart={dossier === 'depart'}
          onFermer={() => setDossier(null)}
          onChange={onChange}
        />
      )}
    </div>
  );
}
