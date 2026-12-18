// Écran de connexion de l'appli ménage. Les autres profils utilisent le site.
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { appelerApi } from './api';
import { COULEURS } from './theme';

export default function Connexion({ onConnecte, message }) {
  const [identifiant, setIdentifiant] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState(message);
  const [envoi, setEnvoi] = useState(false);

  async function seConnecter() {
    setEnvoi(true);
    setErreur(null);
    try {
      const { jeton, compte } = await appelerApi('/api/auth/connexion', 'POST', { identifiant, mot_de_passe: motDePasse });
      if (!['menage', 'direction'].includes(compte.profil)) {
        setErreur('Cette application est réservée au ménage.');
        return;
      }
      onConnecte({ jeton, compte });
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoi(false);
      setMotDePasse('');
    }
  }

  return (
    <View style={styles.ecran}>
      <Text style={styles.titre}>Ménage</Text>
      <Text style={styles.sousTitre}>Parc &amp; Belledonne</Text>

      <Text style={styles.libelle}>Identifiant</Text>
      <TextInput
        style={styles.champ}
        value={identifiant}
        onChangeText={setIdentifiant}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
      />
      <Text style={styles.libelle}>Mot de passe</Text>
      <TextInput
        style={styles.champ}
        value={motDePasse}
        onChangeText={setMotDePasse}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={seConnecter}
      />

      {erreur && <Text style={styles.erreur} accessibilityRole="alert">{erreur}</Text>}

      <Pressable
        onPress={seConnecter}
        disabled={envoi || !identifiant || !motDePasse}
        accessibilityRole="button"
        style={[styles.bouton, (envoi || !identifiant || !motDePasse) && styles.boutonInactif]}
      >
        {envoi ? <ActivityIndicator color={COULEURS.blanc} /> : <Text style={styles.boutonTexte}>Se connecter</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  ecran: { flex: 1, justifyContent: 'center', padding: 24, gap: 8, backgroundColor: COULEURS.fond },
  titre: { fontSize: 30, fontWeight: '700', color: COULEURS.encre },
  sousTitre: { fontSize: 15, color: COULEURS.encreAttenuee, marginBottom: 24 },
  libelle: { fontSize: 13, fontWeight: '600', color: COULEURS.encreAttenuee, marginTop: 8 },
  champ: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COULEURS.bordure,
    borderRadius: 10,
    backgroundColor: COULEURS.blanc,
    fontSize: 16,
    color: COULEURS.encre,
  },
  erreur: { marginTop: 8, fontSize: 14, color: COULEURS.dangerTexte },
  bouton: { marginTop: 20, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: COULEURS.primaire },
  boutonInactif: { opacity: 0.5 },
  boutonTexte: { fontSize: 16, fontWeight: '600', color: COULEURS.blanc },
});
