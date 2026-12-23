/** Screen zum Erstellen einer neuen gemeinsamen Pflege-Liste. */
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { usePflege } from '../context/PflegeContext';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';
import { zurueckOderStartseite } from '../utils/navigation';

export default function ListeNeuScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const { benutzer, laedt, speichert, neueListeErstellen } = usePflege();

  const [name, setName] = useState('');
  const [beschreibung, setBeschreibung] = useState('');
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);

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

  const beschaeftigt = speichert || sendet;

  async function absenden() {
    const bereinigt = name.trim();
    if (!bereinigt) {
      setFehler('Bitte gib einen Namen für die neue Liste ein.');
      return;
    }

    setFehler('');
    setSendet(true);
    try {
      await neueListeErstellen(bereinigt, beschreibung.trim());
      router.replace('/');
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Die Liste konnte nicht erstellt werden.',
      );
    } finally {
      setSendet(false);
    }
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.karte}>
        <Text style={styles.beschreibung}>
          Erstelle eine neue Liste für deine Pflanzen oder Haustiere. Du bist automatisch die
          Verwaltungsperson und kannst danach Zugangscodes zum Einladen generieren.
        </Text>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Name der Liste</Text>
          <TextInput
            style={styles.eingabe}
            value={name}
            onChangeText={setName}
            editable={!beschaeftigt}
            placeholder="z. B. Balkon & Garten"
            placeholderTextColor={farben.textSekundaer}
            accessibilityLabel="Name der Liste"
          />
        </View>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Beschreibung (optional)</Text>
          <TextInput
            style={[styles.eingabe, styles.mehrzeilig]}
            value={beschreibung}
            onChangeText={setBeschreibung}
            editable={!beschaeftigt}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            placeholder="z. B. Urlaubsvertretung für Juli"
            placeholderTextColor={farben.textSekundaer}
            accessibilityLabel="Beschreibung (optional)"
          />
        </View>

        {fehler !== '' && (
          <View style={styles.fehlerBox} accessibilityLiveRegion="assertive">
            <Text style={styles.fehlerText}>{fehler}</Text>
          </View>
        )}

        <Pressable
          onPress={() => {
            void absenden();
          }}
          disabled={beschaeftigt}
          accessibilityRole="button"
          accessibilityState={{ disabled: beschaeftigt, busy: beschaeftigt }}
          style={[styles.primaerKnopf, beschaeftigt && styles.deaktiviert]}
        >
          {beschaeftigt ? (
            <ActivityIndicator color={farben.textWeiss} />
          ) : (
            <Text style={styles.primaerText}>Liste erstellen</Text>
          )}
        </Pressable>
      </View>

      <Pressable
        onPress={() => zurueckOderStartseite(router)}
        accessibilityRole="button"
        style={styles.zurueckKnopf}
      >
        <Text style={styles.zurueckText}>← Zurück</Text>
      </Pressable>
    </ScrollView>
  );
}

const erstelleStyles = (farben: FarbPalette) =>
  StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: farben.bgSeite,
  },
  container: {
    padding: abstand.lg,
    gap: abstand.lg,
    paddingBottom: abstand.xxl * 2,
  },
  zentriert: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: abstand.xl,
    backgroundColor: farben.bgSeite,
  },
  karte: {
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.lg,
    gap: abstand.lg,
  },
  beschreibung: {
    fontSize: 15,
    lineHeight: 22,
    color: farben.textSekundaer,
  },
  gruppe: {
    gap: 6,
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: farben.textSekundaer,
  },
  eingabe: {
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: farben.rahmenInput,
    borderRadius: radien.eingabe,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    color: farben.textHaupt,
    backgroundColor: farben.bgKarte,
  },
  mehrzeilig: {
    minHeight: 96,
  },
  fehlerBox: {
    padding: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rotKnopf,
    backgroundColor: farben.rotFlaeche,
  },
  fehlerText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.rotText,
  },
  primaerKnopf: {
    minHeight: 52,
    borderRadius: radien.knopf,
    backgroundColor: farben.primaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaerText: {
    color: farben.textWeiss,
    fontSize: 17,
    fontWeight: '700',
  },
  zurueckKnopf: {
    minHeight: 52,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgKarte,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zurueckText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  deaktiviert: {
    opacity: 0.6,
  },
});
