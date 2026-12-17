// Écran « Direction » : occupation, chiffre d'affaires, meilleurs clients et
// équipe. L'API le lit avec role_direction (seul rôle qui voit salaires et CA).
import { Link, useOutletContext } from 'react-router-dom';
import { useApi } from '../api.js';
import { formaterPrix } from '../format.js';
import Indicateur from './Indicateur.jsx';

// Organigramme : chaque employé, puis les personnes qu'il encadre (récursif).
function Equipe({ employes, idResponsable = null }) {
  const membres = employes.filter((e) => e.id_responsable === idResponsable);
  if (membres.length === 0) return null;
  return (
    <ul className="equipe">
      {membres.map((e) => (
        <li key={e.id_employe}>
          <p className="equipe__membre">
            <span><strong>{e.employe}</strong> · {e.poste}</span>
            <span>{formaterPrix(e.salaire)}</span>
          </p>
          <Equipe employes={employes} idResponsable={e.id_employe} />
        </li>
      ))}
    </ul>
  );
}

export default function Direction() {
  const { hotel } = useOutletContext();
  const { donnees, erreur } = useApi(`/api/direction/hotels/${hotel.id_hotel}`);

  if (erreur) return <main className="reception__contenu"><p className="message-erreur" role="alert">{erreur}</p></main>;
  if (!donnees) return <main className="reception__contenu">Chargement…</main>;

  const { ca, occupation, clients, employes } = donnees;
  const taux = occupation.nuits_possibles
    ? Math.round((occupation.nuits_occupees / occupation.nuits_possibles) * 100)
    : 0;
  const caTotal = ca.reduce((total, c) => total + c.ca_total, 0);
  const masseSalariale = employes.reduce((total, e) => total + e.salaire, 0);
  const caMax = Math.max(...ca.map((c) => c.ca_total), 1);

  return (
    <main className="reception__contenu">
      <div>
        <h1 className="reception__titre">Direction</h1>
        <p className="reception__sous-titre">Occupation, chiffre d’affaires et équipe.</p>
      </div>

      <div className="indicateurs indicateurs--trois">
        <Indicateur
          libelle="Occupation · 30 dernières nuits"
          valeur={`${taux} %`}
          detail={`${occupation.nuits_occupees} nuits vendues sur ${occupation.nuits_possibles} · ${hotel.nom}`}
        />
        <Indicateur libelle="Chiffre d’affaires" valeur={formaterPrix(caTotal)} detail="Tous établissements · séjours commencés" />
        <Indicateur
          libelle="Salaires mensuels"
          valeur={formaterPrix(masseSalariale)}
          detail={`${employes.length} employés · ${hotel.nom}`}
        />
      </div>

      <section className="panneau">
        <h2 className="panneau__titre panneau__titre--moyen">Chiffre d’affaires par catégorie · tous établissements</h2>
        <ul className="ca">
          {ca.map((c) => (
            <li key={c.id_categorie} className="ca__ligne">
              <span className="ca__categorie">{c.categorie}</span>
              <span className="ca__piste" aria-hidden="true">
                <span className="ca__barre" style={{ width: `${(c.ca_total / caMax) * 100}%` }} />
              </span>
              <span className="ca__montant">{formaterPrix(c.ca_total)}</span>
              <span className="ca__detail">
                {c.nb_sejours} séjour{c.nb_sejours > 1 ? 's' : ''} · dont prestations {formaterPrix(c.ca_prestations)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mouvements-du-jour">
        <section className="panneau">
          <h2 className="panneau__titre panneau__titre--moyen">Meilleurs clients · {hotel.nom}</h2>
          {clients.length === 0 && <p className="mouvements__vide">Aucun séjour pour l’instant.</p>}
          {clients.map((c) => (
            <p key={c.id_client} className="equipe__membre">
              <span>
                {c.rang}. <Link to={`/reception/clients/${c.id_client}`}>{c.client}</Link> · {c.nb_sejours} séjour{c.nb_sejours > 1 ? 's' : ''}
              </span>
              <span>{formaterPrix(c.total)}</span>
            </p>
          ))}
        </section>
        <section className="panneau">
          <h2 className="panneau__titre panneau__titre--moyen">Équipe · {hotel.nom}</h2>
          <Equipe employes={employes} />
        </section>
      </div>
    </main>
  );
}
