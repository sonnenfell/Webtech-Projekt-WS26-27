/** Anmelde- und Registrierungsscreen mit echter API-Authentifizierung und Demo-Schnellzugängen. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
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

const DEMO_KONTEN = [
  { name: 'Max', email: 'max@wg-koblenz.de', hinweis: '2 Listen · Admin' },
  { name: 'Lisa', email: 'lisa@wg-koblenz.de', hinweis: '1 Liste · Mitglied' },
  { name: 'Tom', email: 'tom@buero-koblenz.de', hinweis: '2 Listen · Büro-Admin' },
  { name: 'Petra', email: 'petra@nachbarschaft.de', hinweis: '1 Liste · Admin' },
] as const;

const DEMO_PASSWORT = 'Pflege123!';

export default function AnmeldenScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const { benutzer, demoAktiv, laedt, benutzerAnmelden, benutzerRegistrieren } = usePflege();

  const [modus, setModus] = useState<'anmelden' | 'registrieren'>('anmelden');
  const [kennung, setKennung] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);

  if (!laedt && benutzer) {
    return <Redirect href="/" />;
  }

  function modusWechseln(neu: 'anmelden' | 'registrieren') {
    setModus(neu);
    setFehler('');
    setPasswort('');
  }

  async function loginAusfuehren(userKennung: string, userPasswort: string) {
    setFehler('');
    setSendet(true);
    try {
      await benutzerAnmelden(userKennung, userPasswort);
      router.replace('/');
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Nutzername/E-Mail-Adresse oder Passwort ist falsch.',
      );
    } finally {
      setSendet(false);
    }
  }

  async function beiLoginAbsenden() {
    const bereinigt = kennung.trim();
    if (!bereinigt || !passwort) {
      setFehler('Bitte gib Nutzername/E-Mail-Adresse und Passwort ein.');
      return;
    }
    await loginAusfuehren(bereinigt, passwort);
  }

  async function beiRegistrierenAbsenden() {
    if (!regName.trim() || !regEmail.trim() || passwort.length < 6) {
      setFehler('Bitte gib Name, E-Mail-Adresse und ein Passwort mit mindestens 6 Zeichen ein.');
      return;
    }
    setFehler('');
    setSendet(true);
    try {
      await benutzerRegistrieren(regName.trim(), regEmail.trim(), passwort);
      router.replace('/');
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Konto konnte nicht erstellt werden.',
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
      <View style={styles.hero}>
        <View style={styles.logoKreis}>
          <MaterialCommunityIcons name="sprout" size={32} color={farben.textWeiss} />
        </View>
        <Text style={styles.titel} accessibilityRole="header">
          {modus === 'anmelden' ? 'Willkommen zurück' : 'Konto erstellen'}
        </Text>
        <Text style={styles.untertitel}>
          {modus === 'anmelden'
            ? 'Melde dich an, um deine gemeinsamen Pflege-Listen zu öffnen und Aufgaben abzuhaken.'
            : 'Erstelle dein Konto, um eigene Listen anzulegen oder per Zugangscode beizutreten.'}
        </Text>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        <Pressable
          onPress={() => modusWechseln('anmelden')}
          disabled={sendet}
          accessibilityRole="tab"
          accessibilityState={{ selected: modus === 'anmelden' }}
          style={[styles.tab, modus === 'anmelden' && styles.tabAktiv]}
        >
          <Text style={[styles.tabText, modus === 'anmelden' && styles.tabTextAktiv]}>
            Anmelden
          </Text>
        </Pressable>
        <Pressable
          onPress={() => modusWechseln('registrieren')}
          disabled={sendet}
          accessibilityRole="tab"
          accessibilityState={{ selected: modus === 'registrieren' }}
          style={[styles.tab, modus === 'registrieren' && styles.tabAktiv]}
        >
          <Text style={[styles.tabText, modus === 'registrieren' && styles.tabTextAktiv]}>
            Konto erstellen
          </Text>
        </Pressable>
      </View>

      <View style={styles.karte}>
        {modus === 'anmelden' ? (
          <>
            <View style={styles.gruppe}>
              <Text style={styles.label}>Nutzername oder E-Mail-Adresse</Text>
              <TextInput
                style={styles.eingabe}
                value={kennung}
                onChangeText={setKennung}
                editable={!sendet}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="max@wg-koblenz.de"
                placeholderTextColor={farben.textSekundaer}
                accessibilityLabel="Nutzername oder E-Mail-Adresse"
              />
            </View>
            <View style={styles.gruppe}>
              <Text style={styles.label}>Passwort</Text>
              <TextInput
                style={styles.eingabe}
                value={passwort}
                onChangeText={setPasswort}
                editable={!sendet}
                secureTextEntry
                placeholder="Passwort eingeben"
                placeholderTextColor={farben.textSekundaer}
                accessibilityLabel="Passwort"
              />
            </View>
          </>
        ) : (
          <>
            <View style={styles.gruppe}>
              <Text style={styles.label}>Dein Name</Text>
              <TextInput
                style={styles.eingabe}
                value={regName}
                onChangeText={setRegName}
                editable={!sendet}
                placeholder="z. B. Jonas"
                placeholderTextColor={farben.textSekundaer}
                accessibilityLabel="Dein Name"
              />
            </View>
            <View style={styles.gruppe}>
              <Text style={styles.label}>E-Mail-Adresse</Text>
              <TextInput
                style={styles.eingabe}
                value={regEmail}
                onChangeText={setRegEmail}
                editable={!sendet}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="jonas@beispiel.de"
                placeholderTextColor={farben.textSekundaer}
                accessibilityLabel="E-Mail-Adresse"
              />
            </View>
            <View style={styles.gruppe}>
              <Text style={styles.label}>Passwort (mindestens 6 Zeichen)</Text>
              <TextInput
                style={styles.eingabe}
                value={passwort}
                onChangeText={setPasswort}
                editable={!sendet}
                secureTextEntry
                placeholder="Passwort wählen"
                placeholderTextColor={farben.textSekundaer}
                accessibilityLabel="Passwort"
              />
            </View>
          </>
        )}

        {fehler !== '' && (
          <View style={styles.fehlerBox} accessibilityLiveRegion="assertive">
            <Text style={styles.fehlerText}>{fehler}</Text>
          </View>
        )}

        <Pressable
          onPress={() => {
            void (modus === 'anmelden' ? beiLoginAbsenden() : beiRegistrierenAbsenden());
          }}
          disabled={sendet}
          accessibilityRole="button"
          accessibilityState={{ disabled: sendet, busy: sendet }}
          style={[styles.primaerKnopf, sendet && styles.deaktiviert]}
        >
          {sendet ? (
            <ActivityIndicator color={farben.textWeiss} />
          ) : (
            <Text style={styles.primaerText}>
              {modus === 'anmelden' ? 'Anmelden' : 'Konto erstellen'}
            </Text>
          )}
        </Pressable>
      </View>

      {demoAktiv && (
        <View style={styles.demoKarte}>
          <Text style={styles.demoTitel}>Demo-Testzugänge (Passwort: Pflege123!)</Text>
          <Text style={styles.demoHinweis}>
            Tippe auf ein Konto, um dich direkt über die Web API anzumelden:
          </Text>
          <View style={styles.demoListe}>
            {DEMO_KONTEN.map((konto) => (
              <Pressable
                key={konto.email}
                onPress={() => {
                  void loginAusfuehren(konto.email, DEMO_PASSWORT);
                }}
                disabled={sendet}
                accessibilityRole="button"
                accessibilityLabel={`Als ${konto.name} anmelden`}
                style={[styles.demoKnopf, sendet && styles.deaktiviert]}
              >
                <View style={styles.demoInfo}>
                  <Text style={styles.demoName}>
                    {konto.name}{' '}
                    <Text style={styles.demoBadge}>· {konto.hinweis}</Text>
                  </Text>
                  <Text style={styles.demoEmail}>{konto.email}</Text>
                </View>
                <Text style={styles.demoAktion}>Anmelden →</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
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
  hero: {
    alignItems: 'center',
    gap: abstand.sm,
    paddingTop: abstand.sm,
  },
  logoKreis: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: farben.bgHeader,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titel: {
    fontSize: 24,
    fontWeight: '700',
    color: farben.textHaupt,
    textAlign: 'center',
  },
  untertitel: {
    fontSize: 15,
    lineHeight: 21,
    color: farben.textSekundaer,
    textAlign: 'center',
    maxWidth: 340,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: farben.bgSekundaer,
    borderRadius: radien.knopf,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: radien.eingabe,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabAktiv: {
    backgroundColor: farben.bgKarte,
    borderWidth: 1,
    borderColor: farben.rahmen,
  },
  tabText: {
    fontSize: 15,
    fontWeight: '700',
    color: farben.textSekundaer,
  },
  tabTextAktiv: {
    color: farben.gruenText,
  },
  karte: {
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.lg,
    gap: abstand.md,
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
    fontSize: 16,
    color: farben.textHaupt,
    backgroundColor: farben.bgKarte,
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
    marginTop: 4,
  },
  primaerText: {
    fontSize: 17,
    fontWeight: '700',
    color: farben.textWeiss,
  },
  demoKarte: {
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.lg,
    gap: abstand.sm,
  },
  demoTitel: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  demoHinweis: {
    fontSize: 13,
    color: farben.textSekundaer,
    marginBottom: 4,
  },
  demoListe: {
    gap: abstand.sm,
  },
  demoKnopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSeite,
  },
  demoInfo: {
    flex: 1,
  },
  demoName: {
    fontSize: 15,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  demoBadge: {
    fontSize: 13,
    fontWeight: '600',
    color: farben.textSekundaer,
  },
  demoEmail: {
    fontSize: 13,
    color: farben.textSekundaer,
  },
  demoAktion: {
    fontSize: 13,
    fontWeight: '700',
    color: farben.gruenText,
  },
  deaktiviert: {
    opacity: 0.6,
  },
});
