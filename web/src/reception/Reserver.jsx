// Écran « Réserver » de la réception, en trois étapes sur une page :
// dates → chambre libre (fonction SQL chambres_libres) → client existant ou nouveau.
import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { envoyerApi, useApi } from '../api.js';
import Bouton from '../composants/Bouton.jsx';
import ChampsClient, { CLIENT_VIDE } from '../composants/ChampsClient.jsx';
import { dansNJours, dateIso, formaterPrix, nombreNuits } from '../format.js';

export default function Reserver() {
  const { hotel, notifier } = useOutletContext();
  const navigate = useNavigate();
  const aujourdhui = dateIso(new Date());

  const [arrivee, setArrivee] = useState(aujourdhui);
  const [depart, setDepart] = useState(dateIso(dansNJours(1)));
  const [numero, setNumero] = useState(null);
  const [nouveau, setNouveau] = useState(false);
  const [recherche, setRecherche] = useState('');
  const [clientChoisi, setClientChoisi] = useState(null);
  const [coordonnees, setCoordonnees] = useState(CLIENT_VIDE);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);

  const periodeValide = arrivee >= aujourdhui && depart > arrivee;
  const { donnees: chambres, erreur: erreurChambres, recharger } = useApi(
    periodeValide
      ? `/api/reception/hotels/${hotel.id_hotel}/chambres-libres?${new URLSearchParams({ arrivee, depart })}`
      : null
  );
  const { donnees: clients, erreur: erreurClients } = useApi(
    nouveau ? null : `/api/reception/clients?${new URLSearchParams({ recherche })}`,
    250
  );

  // Chambre choisie, si elle est toujours dans la liste (dates ou hôtel changés).
  const chambre = chambres?.find((c) => c.numero === numero) ?? null;
  const nuits = periodeValide ? nombreNuits(arrivee, depart) : 0;

  async function reserver(e) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try {
      const sejour = await envoyerApi('/api/reception/sejours', {
        id_hotel: hotel.id_hotel,
        numero: chambre.numero,
        arrivee,
        depart,
        ...(nouveau ? { client: coordonnees } : { id_client: clientChoisi.id_client }),
      });
      notifier('succes', `Réservation ${sejour.reference} créée : chambre ${sejour.numero}, ${formaterPrix(sejour.total)}.`);
      navigate('/reception/sejours');
    } catch (err) {
      setErreur(err.message);
      setEnvoi(false);
      recharger(); // la chambre vient peut-être d'être prise
    }
  }

  return (
    <main className="reception__contenu">
      <div>
        <h1 className="reception__titre">Réserver</h1>
        <p className="reception__sous-titre">Des dates, une chambre libre, un client.</p>
      </div>

      <form className="reserver" onSubmit={reserver}>
        <section className="panneau">
          <h2 className="panneau__titre panneau__titre--moyen">1. Dates</h2>
          <div className="reserver__dates">
            <label className="champ">
              <span className="champ__libelle">Arrivée</span>
              <span className="champ__valeur">
                <input type="date" required min={aujourdhui} value={arrivee} onChange={(e) => setArrivee(e.target.value)} />
              </span>
            </label>
            <label className="champ">
              <span className="champ__libelle">Départ</span>
              <span className="champ__valeur">
                <input type="date" required min={arrivee} value={depart} onChange={(e) => setDepart(e.target.value)} />
              </span>
            </label>
          </div>
          {!periodeValide && (
            <p className="message-erreur" role="alert">Le départ doit être après l’arrivée, et l’arrivée pas avant aujourd’hui.</p>
          )}
        </section>

        <section className="panneau">
          <h2 className="panneau__titre panneau__titre--moyen">
            2. Chambre{chambres && ` · ${chambres.length} libre${chambres.length > 1 ? 's' : ''}`}
          </h2>
          {erreurChambres && <p className="message-erreur" role="alert">{erreurChambres}</p>}
          {chambres?.length === 0 && <p className="mouvements__vide">Aucune chambre libre sur ces dates.</p>}
          <div className="reserver__chambres">
            {chambres?.map((c) => (
              <button
                key={c.numero}
                type="button"
                className="vignette vignette--libre reserver__chambre"
                aria-pressed={c.numero === numero}
                onClick={() => setNumero(c.numero)}
              >
                <span className="vignette__numero">{c.numero}</span>
                <span className="vignette__categorie">{c.categorie}</span>
                <span className="vignette__detail">{formaterPrix(c.tarif_nuit)} / nuit</span>
              </button>
            ))}
          </div>
        </section>

        <section className="panneau">
          <h2 className="panneau__titre panneau__titre--moyen">3. Client</h2>
          <div className="reserver__choix" role="group" aria-label="Type de client">
            <Bouton petit variante={nouveau ? 'secondaire' : 'primaire'} aria-pressed={!nouveau} onClick={() => setNouveau(false)}>
              Client existant
            </Bouton>
            <Bouton petit variante={nouveau ? 'primaire' : 'secondaire'} aria-pressed={nouveau} onClick={() => setNouveau(true)}>
              Nouveau client
            </Bouton>
          </div>

          {nouveau ? (
            <ChampsClient valeurs={coordonnees} onChanger={setCoordonnees} />
          ) : (
            <>
              <label className="champ">
                <span className="champ__libelle">Rechercher par nom</span>
                <span className="champ__valeur">
                  <input type="search" placeholder="Nom ou prénom…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
                </span>
              </label>
              {erreurClients && <p className="message-erreur" role="alert">{erreurClients}</p>}
              {clients?.length === 0 && <p className="mouvements__vide">Aucune fiche à ce nom.</p>}
              <div className="reserver__choix">
                {clients?.map((c) => (
                  <Bouton
                    key={c.id_client}
                    petit
                    variante={c.id_client === clientChoisi?.id_client ? 'primaire' : 'secondaire'}
                    aria-pressed={c.id_client === clientChoisi?.id_client}
                    title={c.email}
                    onClick={() => setClientChoisi(c)}
                  >
                    {c.prenom} {c.nom}
                  </Bouton>
                ))}
              </div>
            </>
          )}
        </section>

        {erreur && <p className="message-erreur" role="alert">{erreur}</p>}

        <div className="reserver__validation">
          <p>
            {chambre
              ? `Chambre ${chambre.numero} · ${nuits} nuit${nuits > 1 ? 's' : ''} × ${formaterPrix(chambre.tarif_nuit)} = ${formaterPrix(nuits * chambre.tarif_nuit)}`
              : 'Choisissez une chambre.'}
            {!nouveau && clientChoisi && ` · ${clientChoisi.prenom} ${clientChoisi.nom}`}
          </p>
          <Bouton type="submit" disabled={envoi || !chambre || (!nouveau && !clientChoisi)}>
            {envoi ? 'Réservation…' : 'Réserver'}
          </Bouton>
        </div>
      </form>
    </main>
  );
}
