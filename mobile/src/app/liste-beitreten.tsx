/** Screen zum Beitreten einer bestehenden Pflege-Liste per Zugangscode. */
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
import { normalisiereCodeEingabe } from '../domain/codes';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';
import { zurueckOderStartseite } from '../utils/navigation';

export default function ListeBeitretenScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const { benutzer, laedt, speichert, listeBeitreten } = usePflege();

  const [codeEingabe, setCodeEingabe] = useState('');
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
    const code = normalisiereCodeEingabe(codeEingabe);
    if (!code) {
      setFehler('Bitte gib einen gültigen Zugangscode ein.');
      return;
    }

    setFehler('');
    setSendet(true);
    try {
      await listeBeitreten(code);
      router.replace('/');
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Der Zugangscode ist ungültig oder abgelaufen.',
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
          Gib den Zugangscode ein, den du von der Listenverwaltung erhalten hast. Du trittst
          automatisch mit deinem aktuellen Konto bei.
        </Text>

        <View style={styles.kontoBox}>
          <Text style={styles.kontoLabel}>Angemeldetes Konto</Text>
          <Text style={styles.kontoName}>{benutzer.name}</Text>
          <Text style={styles.kontoEmail}>{benutzer.email}</Text>
        </View>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Zugangscode</Text>
          <TextInput
            style={[styles.eingabe, styles.codeEingabe]}
            value={codeEingabe}
            onChangeText={setCodeEingabe}
            editable={!beschaeftigt}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="z. B. WEBER-24"
            placeholderTextColor={farben.textSekundaer}
            accessibilityLabel="Zugangscode"
          />
          <Text style={styles.hilfstext}>
            Demo-Tipp: Mit WEBER-24 trittst du der Liste „Urlaubsvertretung (Familie Weber)“ bei.
          </Text>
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
            <Text style={styles.primaerText}>Liste beitreten</Text>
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
  kontoBox: {
    backgroundColor: farben.gruenFlaeche,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.md,
    gap: 2,
  },
  kontoLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: farben.gruenText,
  },
  kontoName: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  kontoEmail: {
    fontSize: 14,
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
    minHeight: 50,
    borderWidth: 1.5,
    borderColor: farben.rahmenInput,
    borderRadius: radien.eingabe,
    paddingHorizontal: 14,
    fontSize: 16,
    color: farben.textHaupt,
    backgroundColor: farben.bgKarte,
  },
  codeEingabe: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  hilfstext: {
    fontSize: 13,
    lineHeight: 18,
    color: farben.textSekundaer,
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
