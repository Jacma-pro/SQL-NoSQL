// Rangée de boutons « pilules » dont un seul est actif (hôtel, employé).
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { COULEURS } from './theme';

export default function Choix({ options, valeur, onChanger }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.defilement} contentContainerStyle={styles.rangee}>
      {options.map((option) => {
        const actif = option.valeur === valeur;
        return (
          <Pressable
            key={String(option.valeur)}
            onPress={() => onChanger(option.valeur)}
            accessibilityRole="button"
            accessibilityState={{ selected: actif }}
            style={[styles.pilule, actif && styles.piluleActive]}
          >
            <Text style={[styles.texte, actif && styles.texteActif]}>{option.libelle}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  defilement: { flexGrow: 0 },
  rangee: { gap: 8, paddingHorizontal: 20 },
  pilule: {
    minHeight: 44, // taille minimale confortable au doigt
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COULEURS.bordure,
    backgroundColor: COULEURS.blanc,
  },
  piluleActive: { backgroundColor: COULEURS.encre, borderColor: COULEURS.encre },
  texte: { color: COULEURS.encre, fontSize: 14, fontWeight: '600' },
  texteActif: { color: COULEURS.blanc },
});
