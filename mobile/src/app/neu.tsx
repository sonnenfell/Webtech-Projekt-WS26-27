/** Screen zum Anlegen eines neuen Pflegeeintrags in der aktiven Liste. */
import { Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { EintragFormular } from '../components/EintragFormular';
import { usePflege } from '../context/PflegeContext';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';
import { zurueckOderStartseite } from '../utils/navigation';

export default function NeuerEintragScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const { benutzer, aktiveListe, laedt, speichert, eintragSpeichern } = usePflege();

  if (laedt) {
    return (
      <View style={styles.zentriert}>
        <ActivityIndicator size="large" color={farben.primaer} />
      </View>
    );
  }

  if (!benutzer) {
    return <Redirect href="/anmelden" />;
  }

  if (!aktiveListe) {
    return (
      <View style={styles.zentriert}>
        <View style={styles.leerKarte}>
          <Text style={styles.fehlerTitel}>Keine aktive Liste</Text>
          <Text style={styles.leerText}>
            Bitte erstelle zuerst eine Liste oder tritt einer bestehenden Liste bei, bevor du einen
            Eintrag anlegst.
          </Text>
          <Pressable
            onPress={() => router.replace('/liste-neu')}
            accessibilityRole="button"
            style={styles.primaerKnopf}
          >
            <Text style={styles.primaerText}>Neue Liste erstellen</Text>
          </Pressable>
          <Pressable
            onPress={() => zurueckOderStartseite(router)}
            accessibilityRole="button"
            style={styles.zurueckKnopf}
          >
            <Text style={styles.zurueckText}>← Zurück</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const mitgliederNamen = aktiveListe.mitglieder.map((m) => m.name);

  return (
    <EintragFormular
      neu
      benutzer={benutzer}
      mitgliederNamen={mitgliederNamen}
      speichert={speichert}
      onSpeichern={async (eingabe) => {
        await eintragSpeichern(eingabe, aktiveListe.id);
        zurueckOderStartseite(router);
      }}
      onAbbrechen={() => zurueckOderStartseite(router)}
    />
  );
}

const erstelleStyles = (farben: FarbPalette) =>
  StyleSheet.create({
  zentriert: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: abstand.xl,
    backgroundColor: farben.bgSeite,
  },
  leerKarte: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.xl,
    gap: abstand.md,
  },
  fehlerTitel: {
    fontSize: 20,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  leerText: {
    fontSize: 15,
    lineHeight: 22,
    color: farben.textSekundaer,
  },
  primaerKnopf: {
    minHeight: 50,
    borderRadius: radien.knopf,
    backgroundColor: farben.primaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaerText: {
    color: farben.textWeiss,
    fontSize: 16,
    fontWeight: '700',
  },
  zurueckKnopf: {
    minHeight: 50,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSekundaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zurueckText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
});
