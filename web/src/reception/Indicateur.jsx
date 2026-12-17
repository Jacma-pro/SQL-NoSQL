// Carte d'indicateur : libellé, grande valeur, détail.
export default function Indicateur({ libelle, valeur, detail }) {
  return (
    <div className="indicateur">
      <p className="indicateur__libelle">{libelle}</p>
      <p className="indicateur__valeur">{valeur}</p>
      <p className="indicateur__detail">{detail}</p>
    </div>
  );
}
