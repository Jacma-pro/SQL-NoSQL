// Dossier d'un séjour, dans une fenêtre : facture détaillée (nuits,
// prestations, paiements, reste à payer), ajout d'une prestation, encaissement.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { envoyerApi, useApi } from '../api.js';
import Badge from '../composants/Badge.jsx';
import Bouton from '../composants/Bouton.jsx';
import { formaterDate, formaterPrix, nombreNuits } from '../format.js';
import { STATUTS_SEJOUR } from './statutsSejour.js';

const MODES = { cb: 'Carte bancaire', especes: 'Espèces', virement: 'Virement' };

function LigneFacture({ libelle, montant, forte = false }) {
  return (
    <p className={`facture__ligne ${forte ? 'facture__ligne--forte' : ''}`}>
      <span>{libelle}</span>
      <span>{montant}</span>
    </p>
  );
}

function AjoutPrestation({ onAjouter, envoi }) {
  const { donnees: prestations } = useApi('/api/prestations');
  const [idPrestation, setIdPrestation] = useState('');
  const [quantite, setQuantite] = useState(1);

  async function valider(e) {
    e.preventDefault();
    if (await onAjouter('consommations', { id_prestation: idPrestation, quantite })) {
      setIdPrestation('');
      setQuantite(1);
    }
  }

  return (
    <form className="dossier__formulaire" onSubmit={valider}>
      <label className="champ">
        <span className="champ__libelle">Ajouter une prestation</span>
        <span className="champ__valeur">
          <select required value={idPrestation} onChange={(e) => setIdPrestation(e.target.value)}>
            <option value="">Choisir…</option>
            {prestations?.map((p) => (
              <option key={p.id_prestation} value={p.id_prestation}>
                {p.libelle} · {formaterPrix(p.prix_unitaire)}
              </option>
            ))}
          </select>
        </span>
      </label>
      <label className="champ dossier__champ-court">
        <span className="champ__libelle">Quantité</span>
        <span className="champ__valeur">
          <input type="number" min="1" step="1" required value={quantite} onChange={(e) => setQuantite(e.target.value)} />
        </span>
      </label>
      <Bouton type="submit" variante="secondaire" disabled={envoi}>Ajouter</Bouton>
    </form>
  );
}

// Montant prérempli avec ce qui est dû (cas le plus courant).
function Encaissement({ reste, onAjouter, envoi }) {
  const [montant, setMontant] = useState(reste);
  const [mode, setMode] = useState('cb');

  function valider(e) {
    e.preventDefault();
    onAjouter('paiements', { montant, mode });
  }

  return (
    <form className="dossier__formulaire" onSubmit={valider}>
      <label className="champ">
        <span className="champ__libelle">Encaisser (€)</span>
        <span className="champ__valeur">
          <input
            type="number" min="0.01" max={reste} step="0.01" required
            value={montant} onChange={(e) => setMontant(e.target.value)}
          />
        </span>
      </label>
      <label className="champ">
        <span className="champ__libelle">Mode</span>
        <span className="champ__valeur">
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            {Object.entries(MODES).map(([code, libelle]) => <option key={code} value={code}>{libelle}</option>)}
          </select>
        </span>
      </label>
      <Bouton type="submit" disabled={envoi}>Encaisser</Bouton>
    </form>
  );
}

// pourDepart : ouvert par « Check-out ». On encaisse alors ce qui est dû en
// partant aujourd'hui, et non le prix du séjour prévu.
export default function DossierSejour({ idSejour, pourDepart = false, onFermer, onChange }) {
  const fenetre = useRef(null);
  const { donnees: s, erreur: erreurChargement, recharger } = useApi(`/api/reception/sejours/${idSejour}`);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);

  // showModal() gère le fond grisé, la touche Échap et le focus clavier.
  useEffect(() => {
    const element = fenetre.current;
    element.showModal();
    return () => element.close();
  }, []);

  /** Envoie une ligne (paiement ou consommation). Renvoie true si elle est acceptée. */
  async function ajouter(route, donnees) {
    setEnvoi(true);
    setErreur(null);
    try {
      await envoyerApi(`/api/reception/sejours/${idSejour}/${route}`, donnees);
      recharger();
      onChange();
      return true;
    } catch (e) {
      setErreur(e.message);
      return false;
    } finally {
      setEnvoi(false);
    }
  }

  const nuits = s ? nombreNuits(s.arrivee, s.depart) : 0;
  const du = s && pourDepart ? s.reste_au_depart : s?.reste;

  return (
    <dialog ref={fenetre} className="dossier" aria-label="Dossier du séjour" onCancel={(e) => { e.preventDefault(); onFermer(); }}>
      <div className="dossier__entete">
        <h2 className="panneau__titre">{s ? `${s.client} · ${s.reference}` : 'Dossier du séjour'}</h2>
        <Bouton petit variante="secondaire" onClick={onFermer}>Fermer</Bouton>
      </div>

      {erreurChargement && <p className="message-erreur" role="alert">{erreurChargement}</p>}
      {!s && !erreurChargement && <p>Chargement…</p>}

      {s && (
        <>
          <p className="dossier__resume">
            <Badge variante={STATUTS_SEJOUR[s.statut].badge}>{STATUTS_SEJOUR[s.statut].libelle}</Badge>
            <span>
              {s.hotel} · {s.numero} {s.categorie} · {formaterDate(s.arrivee)} → {formaterDate(s.depart)}
            </span>
            <Link to={`/reception/clients/${s.id_client}`} className="lien-discret" onClick={onFermer}>Fiche client →</Link>
          </p>

          {s.statut === 'annule' ? (
            <p className="dossier__resume">Séjour annulé : rien à facturer.</p>
          ) : (
            <div className="facture">
              <LigneFacture
                libelle={`${nuits} nuit${nuits > 1 ? 's' : ''} × ${formaterPrix(s.tarif_nuit)}`}
                montant={formaterPrix(s.montant_nuits)}
              />
              {s.prestations.map((p) => (
                <LigneFacture
                  key={`${p.id_prestation}-${p.date_conso}`}
                  libelle={`${p.libelle} × ${p.quantite} · ${formaterDate(p.date_conso)}`}
                  montant={formaterPrix(p.montant)}
                />
              ))}
              <LigneFacture forte libelle="Total" montant={formaterPrix(s.total)} />
              {s.paiements.map((p) => (
                <LigneFacture
                  key={p.id_paiement}
                  libelle={`${MODES[p.mode]} · ${formaterDate(p.date_paiement)}`}
                  montant={`− ${formaterPrix(p.montant)}`}
                />
              ))}
              <LigneFacture forte libelle="Reste à payer" montant={formaterPrix(s.reste)} />
              {s.nuits_en_moins > 0 && (
                <LigneFacture
                  forte={pourDepart}
                  libelle={`En partant aujourd'hui (${s.nuits_en_moins} nuit${s.nuits_en_moins > 1 ? 's' : ''} en moins)`}
                  montant={s.reste_au_depart < 0
                    ? `${formaterPrix(-s.reste_au_depart)} à rembourser`
                    : formaterPrix(s.reste_au_depart)}
                />
              )}
            </div>
          )}

          {s.statut === 'en_cours' && <AjoutPrestation onAjouter={ajouter} envoi={envoi} />}
          {/* key : le montant prérempli est remis à jour quand le reste change. */}
          {s.statut !== 'annule' && du > 0 && (
            <Encaissement key={du} reste={du} onAjouter={ajouter} envoi={envoi} />
          )}
          {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
        </>
      )}
    </dialog>
  );
}
