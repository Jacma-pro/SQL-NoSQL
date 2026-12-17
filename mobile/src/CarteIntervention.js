// Une intervention à faire : la chambre, le type, et le bouton pour la terminer.
// Deux appuis sont demandés (« Terminé » puis « Confirmer ») : il n'y a pas de
// retour en arrière une fois l'intervention terminée.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COULEURS } from './theme';

const TYPES = {
  menage: { libelle: 'Ménage', bouton: 'Chambre propre', fond: COULEURS.avertissementFond, texte: COULEURS.avertissementTexte },
  maintenance: { libelle: 'Maintenance', bouton: 'Travaux terminés', fond: COULEURS.dangerFond, texte: COULEURS.dangerTexte },
};

function Bouton({ libelle, onPress, secondaire = false, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.bouton,
        secondaire && styles.boutonSecondaire,
        (pressed || disabled) && styles.boutonAttenue,
      ]}
    >
      <Text style={[styles.boutonTexte, secondaire && styles.boutonTexteSecondaire]}>{libelle}</Text>
    </Pressable>
  );
}

export default function CarteIntervention({ intervention, onTerminer }) {
  const [confirmation, setConfirmation] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const type = TYPES[intervention.type];
  // Un ménage peut être prévu dans une chambre encore en travaux.
  const enTravaux = intervention.type === 'menage' && intervention.etat === 'maintenance';

  async function terminer() {
    setEnvoi(true);
    await onTerminer(intervention);
    // En cas d'échec, la carte est toujours là : on revient au premier bouton.
    setEnvoi(false);
    setConfirmation(false);
  }

  return (
    <View style={styles.carte}>
      <View style={styles.entete}>
        <Text style={styles.numero}>{intervention.numero}</Text>
        <View style={[styles.badge, { backgroundColor: type.fond }]}>
          <Text style={[styles.badgeTexte, { color: type.texte }]}>{type.libelle}</Text>
        </View>
      </View>
      <Text style={styles.detail}>Étage {intervention.etage} · {intervention.categorie}</Text>
      <Text style={styles.detail}>{intervention.employe}</Text>
      {enTravaux && <Text style={styles.alerte}>Chambre encore en maintenance</Text>}

      {confirmation ? (
        <View style={styles.boutons}>
          <Bouton libelle={envoi ? 'Envoi…' : 'Confirmer'} onPress={terminer} disabled={envoi} />
          <Bouton libelle="Annuler" secondaire onPress={() => setConfirmation(false)} disabled={envoi} />
        </View>
      ) : (
        <View style={styles.boutons}>
          <Bouton libelle={enTravaux ? 'Ménage terminé' : type.bouton} onPress={() => setConfirmation(true)} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  carte: {
    padding: 18,
    gap: 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COULEURS.bordure,
    backgroundColor: COULEURS.blanc,
  },
  entete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  numero: { fontSize: 32, fontWeight: '700', color: COULEURS.encre },
  badge: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20 },
  badgeTexte: { fontSize: 13, fontWeight: '600' },
  detail: { fontSize: 15, color: COULEURS.encreAttenuee },
  alerte: { fontSize: 14, fontWeight: '600', color: COULEURS.dangerTexte },
  boutons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  bouton: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: COULEURS.primaire,
  },
  boutonSecondaire: { backgroundColor: COULEURS.blanc, borderWidth: 1, borderColor: COULEURS.bordure },
  boutonAttenue: { opacity: 0.6 },
  boutonTexte: { color: COULEURS.blanc, fontSize: 16, fontWeight: '600' },
  boutonTexteSecondaire: { color: COULEURS.encre },
});
