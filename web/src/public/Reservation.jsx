// Écran « Réservation » du site public : coordonnées, puis confirmation.
//
// Adresse : /reservation?hotel=1&categorie=2&arrivee=…&depart=…&voyageurs=1
// (bouton « Réserver » de la fiche chambre). Le paiement se fait à l'hôtel :
// aucune donnée bancaire n'est demandée ici.
import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { envoyerApi, useApi } from '../api.js';
import { decouperAdresse, formaterDate, formaterPrix, nombreNuits } from '../format.js';
import Bouton from '../composants/Bouton.jsx';
import ChampsClient, { CLIENT_VIDE } from '../composants/ChampsClient.jsx';
import RecapitulatifReservation from './RecapitulatifReservation.jsx';
import { texteAnnulation } from './annulation.js';
import { GALERIES_CATEGORIES, PHOTOS_CATEGORIES } from './images.js';

export default function Reservation() {
  const { hotels } = useOutletContext();
  const [parametres] = useSearchParams();
  const idHotel = parametres.get('hotel') ?? '';
  const idCategorie = parametres.get('categorie') ?? '';
  const arrivee = parametres.get('arrivee') ?? '';
  const depart = parametres.get('depart') ?? '';
  const voyageurs = Number(parametres.get('voyageurs') ?? 1);

  const [client, setClient] = useState(CLIENT_VIDE);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [confirmation, setConfirmation] = useState(null);

  const complet = idHotel && idCategorie && arrivee && depart;
  const { donnees: categorie, erreur: erreurChargement } = useApi(
    complet
      ? `/api/hotels/${encodeURIComponent(idHotel)}/categories/${encodeURIComponent(idCategorie)}?${new URLSearchParams({ arrivee, depart })}`
      : null
  );
  const hotel = hotels.find((h) => String(h.id_hotel) === idHotel);

  const criteres = new URLSearchParams({ hotel: idHotel, arrivee, depart, voyageurs });
  const lienFiche = `/chambres/${encodeURIComponent(idCategorie)}?${criteres}`;

  async function reserver(e) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try {
      setConfirmation(
        await envoyerApi('/api/reservations', {
          id_hotel: idHotel, id_categorie: idCategorie, arrivee, depart, ...client,
        })
      );
      window.scrollTo(0, 0);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  }

  if (!complet || erreurChargement) {
    return (
      <main className="fiche">
        <p className="resultats__message resultats__message--erreur" role="alert">
          {erreurChargement ?? 'Choisissez d’abord un hôtel, une chambre et des dates.'}
        </p>
        <Link to="/" className="fiche__retour">← Revenir à l’accueil</Link>
      </main>
    );
  }
  if (!categorie || !hotel) {
    return <main className="fiche"><p className="resultats__message">Chargement…</p></main>;
  }

  if (confirmation) {
    return (
      <main className="fiche">
        <div className="confirmation" role="status">
          <p className="surtitre">RÉSERVATION CONFIRMÉE</p>
          <h1 className="fiche__titre">Merci {client.prenom}, à bientôt.</h1>
          <p className="confirmation__reference">{confirmation.reference}</p>
          <p className="fiche__texte">
            {hotel.nom} · {categorie.libelle} · Chambre {confirmation.numero}
            <br />
            {formaterDate(confirmation.arrivee)} → {formaterDate(confirmation.depart)} ·{' '}
            {formaterPrix(confirmation.total)}, à régler à l’hôtel
          </p>
          <p className="fiche__texte">Notez cette référence : elle vous sera demandée à votre arrivée.</p>
          <Bouton to="/">Revenir à l’accueil</Bouton>
        </div>
      </main>
    );
  }

  const { ville } = decouperAdresse(hotel.adresse);
  const numeroChambre = categorie.chambres_libres[0] ?? null;

  return (
    <main className="fiche">
      <p className="fil-ariane">
        <Link to={lienFiche}>← {categorie.libelle}</Link> / {hotel.nom} / Réservation
      </p>

      <div className="fiche__corps">
        <form className="fiche__presentation" onSubmit={reserver}>
          <div className="fiche__identite">
            <p className="surtitre">VOTRE RÉSERVATION</p>
            <h1 className="fiche__titre">Vos coordonnées</h1>
            <p className="fiche__texte">Le règlement se fait à l’hôtel : aucun paiement n’est demandé maintenant.</p>
          </div>
          <ChampsClient valeurs={client} onChanger={setClient} />
          {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
          <Bouton type="submit" disabled={envoi || !numeroChambre}>
            {envoi ? 'Réservation…' : 'Confirmer la réservation'}
          </Bouton>
        </form>

        <aside className="fiche__reservation">
          <RecapitulatifReservation
            photo={GALERIES_CATEGORIES[categorie.id_categorie]?.recapitulatif ?? PHOTOS_CATEGORIES[categorie.id_categorie]}
            hotel={hotel}
            ville={ville}
            categorie={categorie}
            numeroChambre={numeroChambre}
            arrivee={arrivee}
            depart={depart}
            nuits={nombreNuits(arrivee, depart)}
            voyageurs={voyageurs}
            lienModifier={`/resultats?${criteres}`}
          />
          <p className="fiche__annulation">{texteAnnulation(arrivee)}</p>
        </aside>
      </div>
    </main>
  );
}
