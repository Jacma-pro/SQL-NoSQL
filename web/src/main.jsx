import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import MiseEnPagePublique from './public/MiseEnPagePublique.jsx';
import Accueil from './public/Accueil.jsx';
import Resultats from './public/Resultats.jsx';
import FicheChambre from './public/FicheChambre.jsx';
import Reservation from './public/Reservation.jsx';
import PageIntrouvable from './public/PageIntrouvable.jsx';
import MiseEnPageReception from './reception/MiseEnPageReception.jsx';
import TableauDeBord from './reception/TableauDeBord.jsx';
import Sejours from './reception/Sejours.jsx';
import FicheClient from './reception/FicheClient.jsx';
import Reserver from './reception/Reserver.jsx';
import Direction from './reception/Direction.jsx';
import Comptes from './reception/Comptes.jsx';
import Connexion from './reception/Connexion.jsx';
import './styles/main.scss';

// Plan des écrans. Chaque interface a sa mise en page (route parente) :
// le site public (navigation + pied de page) et la réception (barre latérale).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<MiseEnPagePublique />}>
          <Route path="/" element={<Accueil />} />
          <Route path="/resultats" element={<Resultats />} />
          <Route path="/chambres/:idCategorie" element={<FicheChambre />} />
          <Route path="/reservation" element={<Reservation />} />
          {/* Toute autre adresse : page introuvable, dans le cadre public. */}
          <Route path="*" element={<PageIntrouvable />} />
        </Route>

        {/* Connexion du personnel : hors des deux mises en page. */}
        <Route path="/connexion" element={<Connexion />} />

        <Route path="/reception" element={<MiseEnPageReception />}>
          <Route index element={<TableauDeBord />} />
          <Route path="reserver" element={<Reserver />} />
          <Route path="sejours" element={<Sejours />} />
          <Route path="clients" element={<FicheClient />} />
          <Route path="clients/:idClient" element={<FicheClient />} />
          <Route path="direction" element={<Direction />} />
          <Route path="comptes" element={<Comptes />} />
          <Route path="*" element={<PageIntrouvable />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>
);
