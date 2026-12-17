// Cadre commun aux écrans de la réception (maquette : « Navigation réception »
// + « Sélecteur établissement ») : barre latérale foncée à gauche, sélecteur
// d'hôtel en haut, écran courant au milieu (<Outlet />).
//
// L'hôtel choisi et notifier() sont transmis aux écrans via useOutletContext().
import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import Signature from '../composants/Signature.jsx';
import Icone from '../composants/Icone.jsx';
import { useApi } from '../api.js';
import { decouperAdresse } from '../format.js';
import iconeTableau from '../assets/icones/layout-dashboard.svg';
import iconeReserver from '../assets/icones/calendar-check.svg';
import iconeSejours from '../assets/icones/calendar-range.svg';
import iconeClients from '../assets/icones/users-round.svg';
import iconeDirection from '../assets/icones/chart-no-axes-combined.svg';
import iconeImmeuble from '../assets/icones/building-2.svg';
import iconeChevron from '../assets/icones/chevron-down.svg';

const LIENS = [
  { to: '/reception', libelle: 'Tableau de bord', icone: iconeTableau, end: true },
  { to: '/reception/reserver', libelle: 'Réserver', icone: iconeReserver },
  { to: '/reception/sejours', libelle: 'Séjours', icone: iconeSejours },
  { to: '/reception/clients', libelle: 'Fiche client', icone: iconeClients },
  { to: '/reception/direction', libelle: 'Direction', icone: iconeDirection },
];

// « Lundi 09/11/2026 »
const formatJour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });
const formatDate = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
function aujourdhuiEnToutesLettres() {
  const maintenant = new Date();
  const jour = formatJour.format(maintenant);
  return `${jour.charAt(0).toUpperCase()}${jour.slice(1)} ${formatDate.format(maintenant)}`;
}

export default function MiseEnPageReception() {
  const { donnees: hotels, erreur } = useApi('/api/reception/hotels');
  const [idHotel, setIdHotel] = useState(null);
  const hotel = hotels?.find((h) => h.id_hotel === idHotel) ?? hotels?.[0];

  // Message affiché en haut de l'écran après une action : { type, texte }.
  // Il reste visible si l'écran change (ex. après une réservation).
  const [notification, setNotification] = useState(null);
  const notifier = useCallback((type, texte) => setNotification({ type, texte }), []);
  useEffect(() => {
    if (!notification) return undefined;
    const minuterie = setTimeout(() => setNotification(null), 8000);
    return () => clearTimeout(minuterie);
  }, [notification]);

  return (
    <div className="reception">
      <aside className="reception__navigation">
        <Signature sousTitre="ESPACE RÉCEPTION" href="/reception" variante="sombre" />

        <nav className="reception__liens" aria-label="Espace réception">
          {LIENS.map((lien) => (
            // NavLink ajoute la classe "active" sur l'entrée de l'écran courant.
            <NavLink key={lien.to} to={lien.to} end={lien.end} className="reception__lien">
              <Icone src={lien.icone} taille={18} teinte />
              {lien.libelle}
            </NavLink>
          ))}
        </nav>

        <div className="reception__session">
          <hr className="separateur" />
          <p className="reception__session-nom">Profil réception</p>
          <p className="reception__session-detail">{aujourdhuiEnToutesLettres()}</p>
        </div>
      </aside>

      <div className="reception__espace">
        {erreur && <p className="message-erreur reception__contenu" role="alert">{erreur}</p>}
        {!hotel && !erreur && <p className="reception__contenu">Chargement…</p>}

        {hotel && (
          <>
            <header className="reception__entete">
              <label className="reception__etablissement">
                <Icone src={iconeImmeuble} taille={20} />
                <span className="visuellement-cache">Établissement</span>
                <select value={hotel.id_hotel} onChange={(e) => setIdHotel(Number(e.target.value))}>
                  {hotels.map((h) => (
                    <option key={h.id_hotel} value={h.id_hotel}>{h.nom} · {decouperAdresse(h.adresse).ville}</option>
                  ))}
                </select>
                <Icone src={iconeChevron} taille={16} />
              </label>
              <p className="reception__adresse">
                {hotel.nombre_chambres} chambres · {decouperAdresse(hotel.adresse).rue}
              </p>
            </header>

            {notification && (
              <p
                className={`notification notification--${notification.type}`}
                role={notification.type === 'erreur' ? 'alert' : 'status'}
              >
                {notification.texte}
                <button type="button" className="lien-discret" onClick={() => setNotification(null)}>Fermer</button>
              </p>
            )}

            <Outlet context={{ hotel, notifier }} />
          </>
        )}
      </div>
    </div>
  );
}
