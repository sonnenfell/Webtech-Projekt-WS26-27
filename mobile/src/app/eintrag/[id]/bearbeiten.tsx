/** Screen zum Bearbeiten eines bestehenden Pflegeeintrags inklusive Status-Korrektur. */
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { EintragFormular } from '../../../components/EintragFormular';
import { usePflege } from '../../../context/PflegeContext';
import { abstand, radien, useFarben, useThemenStyles } from '../../../theme';
import type { FarbPalette } from '../../../theme';
import { zurueckOderStartseite } from '../../../utils/navigation';

export default function EintragBearbeitenScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const params = useLocalSearchParams<{ id?: string; listeId?: string }>();
  const eintragId = typeof params.id === 'string' ? params.id : '';
  const paramListeId = typeof params.listeId === 'string' ? params.listeId : undefined;

  const { benutzer, laedt, speichert, findeEintragMitListe, eintragSpeichern } = usePflege();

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

  const treffer = findeEintragMitListe(eintragId, paramListeId);
  if (!treffer) {
    return (
      <View style={styles.zentriert}>
        <Text style={styles.fehlerTitel}>Eintrag nicht gefunden</Text>
        <Pressable
          onPress={() => zurueckOderStartseite(router)}
          accessibilityRole="button"
          style={styles.zurueckKnopf}
        >
          <Text style={styles.zurueckText}>← Zurück</Text>
        </Pressable>
      </View>
    );
  }

  const mitgliederNamen = treffer.liste.mitglieder.map((m) => m.name);

  return (
    <EintragFormular
      key={treffer.eintrag.id}
      neu={false}
      eintrag={treffer.eintrag}
      benutzer={benutzer}
      mitgliederNamen={mitgliederNamen}
      speichert={speichert}
      onSpeichern={async (eingabe) => {
        await eintragSpeichern(eingabe, treffer.liste.id);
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
    gap: abstand.md,
    backgroundColor: farben.bgSeite,
  },
  fehlerTitel: {
    fontSize: 20,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  zurueckKnopf: {
    minHeight: 50,
    minWidth: 160,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgKarte,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: abstand.lg,
  },
  zurueckText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
});
