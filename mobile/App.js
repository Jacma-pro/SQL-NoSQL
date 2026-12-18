// Application « Ménage » : les interventions à faire d'un hôtel, et un bouton
// pour les terminer. L'API l'exécute avec role_menage, qui ne voit ni les
// clients ni les séjours. Le trigger intervention_terminee met ensuite l'état
// de la chambre à jour.
//
// Il faut d'abord se connecter (src/Connexion.js) : l'API refuse les routes
// /api/menage sans jeton d'un compte ménage ou direction.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { appelerApi, definirJeton, quandSessionExpire } from './src/api';
import CarteIntervention from './src/CarteIntervention';
import Choix from './src/Choix';
import Connexion from './src/Connexion';
import { COULEURS } from './src/theme';

function Ecran({ compte, onDeconnexion }) {
  const [hotels, setHotels] = useState([]);
  const [idHotel, setIdHotel] = useState(null);
  const [idEmploye, setIdEmploye] = useState(null); // null = toute l'équipe
  const [interventions, setInterventions] = useState(null); // null = pas encore chargées
  const [actualisation, setActualisation] = useState(false);
  const [message, setMessage] = useState(null); // { erreur: bool, texte }

  // Numéro de la dernière demande : une réponse plus ancienne est ignorée
  // (ex. on change d'hôtel avant que la première liste soit arrivée).
  const demande = useRef(0);

  const charger = useCallback(async () => {
    const numero = ++demande.current;
    try {
      if (idHotel === null) {
        const liste = await appelerApi('/api/hotels');
        if (numero !== demande.current) return;
        setHotels(liste);
        // Par défaut l'hôtel de l'employé connecté. Relance charger() pour cet hôtel.
        const sien = liste.find((h) => h.id_hotel === compte.employe.hotel.id_hotel);
        setIdHotel((sien ?? liste[0])?.id_hotel ?? null);
        return;
      }
      const liste = await appelerApi(`/api/menage/hotels/${idHotel}/interventions`);
      if (numero === demande.current) setInterventions(liste);
    } catch (e) {
      if (numero === demande.current) setMessage({ erreur: true, texte: e.message });
    }
  }, [idHotel, compte]);

  useEffect(() => { charger(); }, [charger]);

  async function actualiser() {
    setActualisation(true);
    setMessage(null);
    await charger();
    setActualisation(false);
  }

  function changerHotel(id) {
    if (id === idHotel) return;
    setIdHotel(id);
    setIdEmploye(null);
    setInterventions(null);
    setMessage(null);
  }

  async function terminer({ id_intervention: id, numero, type }) {
    try {
      await appelerApi(`/api/menage/interventions/${id}/terminer`, 'POST');
      setMessage({
        erreur: false,
        texte: type === 'menage'
          ? `Ménage de la ${numero} terminé.`
          : `Travaux de la ${numero} terminés : la chambre est à nettoyer.`,
      });
    } catch (e) {
      setMessage({ erreur: true, texte: e.message });
    }
    await charger(); // aussi après un refus : un collègue l'a peut-être déjà terminée
  }

  // Employés qui ont quelque chose à faire, pour filtrer la liste.
  const employes = [...new Map((interventions ?? []).map((i) => [i.id_employe, i.employe]))];
  // Si l'employé choisi a tout terminé, on garde son filtre (liste vide).
  const affichees = (interventions ?? []).filter((i) => idEmploye === null || i.id_employe === idEmploye);

  return (
    <View style={styles.ecran}>
      <View style={styles.entete}>
        <Text style={styles.titre}>À faire</Text>
        <Text style={styles.compteur}>{interventions ? affichees.length : ''}</Text>
      </View>
      <View style={styles.session}>
        <Text style={styles.sessionNom}>{compte.employe.prenom} {compte.employe.nom}</Text>
        <Pressable onPress={onDeconnexion} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.sessionLien}>Se déconnecter</Text>
        </Pressable>
      </View>

      <View style={styles.filtres}>
        <Choix
          options={hotels.map((h) => ({ valeur: h.id_hotel, libelle: h.nom }))}
          valeur={idHotel}
          onChanger={changerHotel}
        />
        {interventions?.length > 0 && (
          <Choix
            options={[{ valeur: null, libelle: "Toute l'équipe" }, ...employes.map(([valeur, libelle]) => ({ valeur, libelle }))]}
            valeur={idEmploye}
            onChanger={setIdEmploye}
          />
        )}
      </View>

      {message && (
        <Pressable
          onPress={() => setMessage(null)}
          accessibilityRole="alert"
          style={[styles.message, message.erreur && styles.messageErreur]}
        >
          <Text style={[styles.messageTexte, message.erreur && styles.messageTexteErreur]}>{message.texte}</Text>
        </Pressable>
      )}

      {!interventions && !message?.erreur && <ActivityIndicator style={styles.attente} color={COULEURS.primaire} />}
      {!interventions && message?.erreur && (
        <Pressable onPress={actualiser} accessibilityRole="button" style={styles.reessayer}>
          <Text style={styles.reessayerTexte}>Réessayer</Text>
        </Pressable>
      )}

      {interventions && (
        <FlatList
          data={affichees}
          keyExtractor={(i) => String(i.id_intervention)}
          renderItem={({ item }) => <CarteIntervention intervention={item} onTerminer={terminer} />}
          contentContainerStyle={styles.liste}
          refreshControl={<RefreshControl refreshing={actualisation} onRefresh={actualiser} />}
          ListEmptyComponent={<Text style={styles.vide}>Tout est fait.</Text>}
        />
      )}
    </View>
  );
}

export default function App() {
  const [session, setSession] = useState(null); // { jeton, compte }
  const [message, setMessage] = useState(null);

  // Jeton refusé par l'API (expiré, compte désactivé) : retour à la connexion.
  useEffect(() => {
    quandSessionExpire(() => {
      setSession(null);
      setMessage('Session expirée : reconnectez-vous.');
    });
  }, []);

  function connecter(nouvelle) {
    definirJeton(nouvelle.jeton);
    setMessage(null);
    setSession(nouvelle);
  }

  function deconnecter() {
    definirJeton(null);
    setSession(null);
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.ecran}>
        <StatusBar style="dark" />
        {session
          ? <Ecran compte={session.compte} onDeconnexion={deconnecter} />
          : <Connexion onConnecte={connecter} message={message} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: COULEURS.fond },
  entete: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  titre: { fontSize: 30, fontWeight: '700', color: COULEURS.encre },
  compteur: { fontSize: 22, fontWeight: '600', color: COULEURS.encreAttenuee },
  session: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 12 },
  sessionNom: { fontSize: 14, color: COULEURS.encreAttenuee },
  sessionLien: { fontSize: 14, fontWeight: '600', color: COULEURS.primaire },
  filtres: { gap: 10, paddingBottom: 12 },
  message: { marginHorizontal: 20, marginBottom: 12, padding: 14, borderRadius: 10, backgroundColor: COULEURS.succesFond },
  messageErreur: { backgroundColor: COULEURS.dangerFond },
  messageTexte: { fontSize: 15, fontWeight: '600', color: COULEURS.succesTexte },
  messageTexteErreur: { color: COULEURS.dangerTexte },
  attente: { marginTop: 40 },
  reessayer: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 20 },
  reessayerTexte: { fontSize: 16, fontWeight: '600', color: COULEURS.primaire },
  liste: { paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  vide: { marginTop: 40, textAlign: 'center', fontSize: 16, color: COULEURS.encreAttenuee },
});
