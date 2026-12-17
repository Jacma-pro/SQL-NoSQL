// Champs « coordonnées d'un client », partagés par la réservation publique, la
// réservation à la réception et la modification d'une fiche.
// `valeurs` et `onChanger` : l'état est tenu par le formulaire parent.
export const CLIENT_VIDE = { prenom: '', nom: '', email: '', telephone: '' };

// Longueurs maximales : celles des colonnes de la table client.
const CHAMPS = [
  { nom: 'prenom', libelle: 'Prénom', autoComplete: 'given-name', maxLength: 100, required: true },
  { nom: 'nom', libelle: 'Nom', autoComplete: 'family-name', maxLength: 100, required: true },
  { nom: 'email', libelle: 'E-mail', type: 'email', autoComplete: 'email', maxLength: 255, required: true },
  { nom: 'telephone', libelle: 'Téléphone (facultatif)', type: 'tel', autoComplete: 'tel', maxLength: 20 },
];

export default function ChampsClient({ valeurs, onChanger }) {
  return (
    <div className="champs-client">
      {CHAMPS.map(({ nom, libelle, ...attributs }) => (
        <label key={nom} className="champ">
          <span className="champ__libelle">{libelle}</span>
          <span className="champ__valeur">
            <input
              name={nom}
              value={valeurs[nom] ?? ''}
              onChange={(e) => onChanger({ ...valeurs, [nom]: e.target.value })}
              {...attributs}
            />
          </span>
        </label>
      ))}
    </div>
  );
}
