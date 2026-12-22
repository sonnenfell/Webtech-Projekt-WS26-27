/** Gemeinsames Formular zum Anlegen und Bearbeiten eines Pflegeeintrags (inkl. Foto-Upload & Validierung). */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { EintragSpeicherEingabe } from '../context/PflegeContext';
import {
  formatiereUhrzeit,
  UHRZEIT_MUSTER,
  zuDeutschemWochentag,
} from '../domain/intervall';
import type { Benutzer, IntervallConfig, Kategorie, PflegeEintrag } from '../domain/types';
import { abstand, farben, radien } from '../theme';
import { loeseBildQuelle } from '../utils/bilder';
import { IntervallAuswahl } from './IntervallAuswahl';

interface EintragFormularProps {
  neu: boolean;
  eintrag?: PflegeEintrag;
  benutzer: Benutzer;
  mitgliederNamen: string[];
  speichert?: boolean;
  onSpeichern: (eingabe: EintragSpeicherEingabe) => Promise<void>;
  onAbbrechen: () => void;
}

function zuLokalDatumText(iso?: string): string {
  const datum = iso ? new Date(iso) : new Date();
  if (Number.isNaN(datum.getTime())) return '';
  const jahr = datum.getFullYear();
  const monat = String(datum.getMonth() + 1).padStart(2, '0');
  const tag = String(datum.getDate()).padStart(2, '0');
  return `${jahr}-${monat}-${tag} ${formatiereUhrzeit(datum.getHours(), datum.getMinutes())}`;
}

function parseLokalDatum(text: string): string | null {
  const treffer = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(text.trim());
  if (!treffer) return null;
  const [, jStr, mStr, tStr, hStr, minStr] = treffer;
  const datum = new Date(
    Number(jStr),
    Number(mStr) - 1,
    Number(tStr),
    Number(hStr),
    Number(minStr),
    0,
    0,
  );
  if (Number.isNaN(datum.getTime())) return null;
  return datum.toISOString();
}

export function EintragFormular({
  neu,
  eintrag,
  benutzer,
  mitgliederNamen,
  speichert = false,
  onSpeichern,
  onAbbrechen,
}: EintragFormularProps) {
  const [name, setName] = useState(eintrag?.name ?? '');
  const [kategorie, setKategorie] = useState<Kategorie>(eintrag?.kategorie ?? 'pflanze');
  const [standort, setStandort] = useState(eintrag?.standort ?? '');
  const [aufgabe, setAufgabe] = useState(eintrag?.aufgabe ?? '');
  const [foto, setFoto] = useState<string | undefined>(eintrag?.foto);
  const [lokalesFotoUri, setLokalesFotoUri] = useState<string | undefined>();
  const [lokalesFotoMime, setLokalesFotoMime] = useState<string | null>(null);
  const [intervall, setIntervall] = useState<IntervallConfig>(
    eintrag?.intervall ?? {
      typ: 'taeglich',
      uhrzeiten: ['09:00'],
      wochentage: [0, 1, 2, 3, 4, 5, 6],
      woechentag: zuDeutschemWochentag(new Date()),
    },
  );
  const [uhrzeitEingaben, setUhrzeitEingaben] = useState<string[]>(
    eintrag?.intervall.uhrzeiten ?? ['09:00'],
  );
  const [zuletztText, setZuletztText] = useState(() => zuLokalDatumText(eintrag?.zuletztErledigtAm));
  const [zuletztVon, setZuletztVon] = useState(eintrag?.zuletztErledigtVon ?? benutzer.name);
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);

  const beschaeftigt = speichert || sendet;
  const bekanntePersonen = Array.from(
    new Set([...mitgliederNamen, benutzer.name, ...(eintrag?.zuletztErledigtVon ? [eintrag.zuletztErledigtVon] : [])]),
  );

  async function fotoAuswaehlen() {
    setFehler('');
    try {
      const ergebnis = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.75,
      });
      if (ergebnis.canceled || !ergebnis.assets[0]) return;
      const asset = ergebnis.assets[0];
      setLokalesFotoUri(asset.uri);
      setLokalesFotoMime(asset.mimeType ?? null);
    } catch {
      setFehler('Das Foto konnte nicht geöffnet werden. Bitte erlaube den Zugriff auf deine Fotos.');
    }
  }

  function fotoEntfernen() {
    setLokalesFotoUri(undefined);
    setLokalesFotoMime(null);
    setFoto(undefined);
  }

  async function speichern() {
    const bereinigterName = name.trim();
    const bereinigterStandort = standort.trim();
    const bereinigteAufgabe = aufgabe.trim();

    if (!bereinigterName || !bereinigterStandort || !bereinigteAufgabe) {
      setFehler('Bitte fülle Name, Standort und Aufgabe vollständig aus.');
      return;
    }

    const uhrzeiten = uhrzeitEingaben.map((z) => z.trim());
    if (uhrzeiten.some((z) => !UHRZEIT_MUSTER.test(z))) {
      setFehler('Bitte gib gültige Uhrzeiten im Format HH:MM ein (z. B. 08:30).');
      return;
    }

    let zuletztIso: string | undefined;
    let abgedecktBis: string | null | undefined = eintrag?.abgedecktBis ?? null;
    if (!neu) {
      const geparst = parseLokalDatum(zuletztText);
      if (!geparst) {
        setFehler('Bitte gib den Zeitpunkt im Format JJJJ-MM-TT HH:MM ein (z. B. 2026-12-22 09:00).');
        return;
      }
      zuletztIso = geparst;
      // Wenn der Zeitpunkt manuell korrigiert wurde, vorzeitige Abdeckung zurücksetzen
      if (eintrag && Math.abs(Date.parse(geparst) - Date.parse(eintrag.zuletztErledigtAm)) > 60_000) {
        abgedecktBis = null;
      }
    }

    setFehler('');
    setSendet(true);
    try {
      await onSpeichern({
        ...(eintrag ? { id: eintrag.id } : {}),
        name: bereinigterName,
        kategorie,
        standort: bereinigterStandort,
        aufgabe: bereinigteAufgabe,
        intervall: {
          ...intervall,
          uhrzeiten: Array.from(new Set(uhrzeiten)).sort(),
        },
        foto: lokalesFotoUri ? undefined : (foto ?? null),
        lokalesFotoUri,
        lokalesFotoMime,
        ...(zuletztIso ? { zuletztErledigtAm: zuletztIso, zuletztErledigtVon: zuletztVon } : {}),
        abgedecktBis,
      });
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Der Eintrag konnte nicht gespeichert werden.',
      );
    } finally {
      setSendet(false);
    }
  }

  const vorschauQuelle = lokalesFotoUri ? { uri: lokalesFotoUri } : loeseBildQuelle(foto);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.karte}>
        <View style={styles.gruppe}>
          <Text style={styles.label}>Bezeichnung (Name)</Text>
          <TextInput
            style={styles.eingabe}
            value={name}
            onChangeText={setName}
            editable={!beschaeftigt}
            placeholder="z. B. Katze Minka oder Monstera"
            placeholderTextColor={farben.textSekundaer}
            accessibilityLabel="Bezeichnung (Name)"
          />
        </View>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Kategorie</Text>
          <View style={styles.kategorieReihe}>
            <Pressable
              onPress={() => setKategorie('haustier')}
              disabled={beschaeftigt}
              accessibilityRole="button"
              accessibilityState={{ selected: kategorie === 'haustier', disabled: beschaeftigt }}
              style={[
                styles.kategorieKnopf,
                kategorie === 'haustier' && styles.kategorieKnopfAktiv,
              ]}
            >
              <MaterialCommunityIcons
                name="paw"
                size={18}
                color={kategorie === 'haustier' ? farben.textWeiss : farben.gruenText}
              />
              <Text
                style={[
                  styles.kategorieText,
                  kategorie === 'haustier' && styles.kategorieTextAktiv,
                ]}
              >
                Haustier
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setKategorie('pflanze')}
              disabled={beschaeftigt}
              accessibilityRole="button"
              accessibilityState={{ selected: kategorie === 'pflanze', disabled: beschaeftigt }}
              style={[
                styles.kategorieKnopf,
                kategorie === 'pflanze' && styles.kategorieKnopfAktiv,
              ]}
            >
              <MaterialCommunityIcons
                name="leaf"
                size={18}
                color={kategorie === 'pflanze' ? farben.textWeiss : farben.gruenText}
              />
              <Text
                style={[
                  styles.kategorieText,
                  kategorie === 'pflanze' && styles.kategorieTextAktiv,
                ]}
              >
                Pflanze
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Standort / Raum</Text>
          <TextInput
            style={styles.eingabe}
            value={standort}
            onChangeText={setStandort}
            editable={!beschaeftigt}
            placeholder="z. B. Küche am Fenster"
            placeholderTextColor={farben.textSekundaer}
            accessibilityLabel="Standort oder Raum"
          />
        </View>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Foto vom Standort (optional)</Text>
          <View style={styles.fotoBox}>
            <Pressable
              onPress={() => {
                void fotoAuswaehlen();
              }}
              disabled={beschaeftigt}
              accessibilityRole="button"
              style={styles.fotoKnopf}
            >
              <MaterialCommunityIcons name="camera-outline" size={20} color={farben.gruenText} />
              <Text style={styles.fotoKnopfText}>
                {vorschauQuelle ? 'Anderes Foto wählen…' : 'Foto aus Galerie wählen…'}
              </Text>
            </Pressable>
            {vorschauQuelle && (
              <View style={styles.vorschauWrap}>
                <Image
                  source={vorschauQuelle}
                  style={styles.vorschauBild}
                  resizeMode="cover"
                  accessibilityLabel={`Vorschau für ${name || 'Eintrag'}`}
                />
                <Pressable
                  onPress={fotoEntfernen}
                  disabled={beschaeftigt}
                  accessibilityRole="button"
                  style={styles.fotoEntfernen}
                >
                  <Text style={styles.fotoEntfernenText}>Foto entfernen</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Aufgabe</Text>
          <TextInput
            style={styles.eingabe}
            value={aufgabe}
            onChangeText={setAufgabe}
            editable={!beschaeftigt}
            placeholder="z. B. 500 ml gießen oder füttern"
            placeholderTextColor={farben.textSekundaer}
            accessibilityLabel="Aufgabe"
          />
        </View>

        <View style={styles.gruppe}>
          <Text style={styles.label}>Intervall</Text>
          <IntervallAuswahl
            wert={intervall}
            uhrzeitEingaben={uhrzeitEingaben}
            disabled={beschaeftigt}
            onUhrzeitenAendern={setUhrzeitEingaben}
            onConfigAendern={setIntervall}
          />
        </View>

        {!neu && (
          <View style={styles.gruppe}>
            <Text style={styles.label}>Zuletzt erledigt (Status-Korrektur)</Text>
            <TextInput
              style={styles.eingabe}
              value={zuletztText}
              onChangeText={setZuletztText}
              editable={!beschaeftigt}
              placeholder="2026-12-22 09:00"
              placeholderTextColor={farben.textSekundaer}
              accessibilityLabel="Zeitpunkt der letzten Erledigung im Format JJJJ-MM-TT HH:MM"
            />
            <Text style={styles.hilfstext}>Format: JJJJ-MM-TT HH:MM</Text>
            <View style={styles.personenReihe}>
              {bekanntePersonen.map((person) => {
                const aktiv = person === zuletztVon;
                return (
                  <Pressable
                    key={person}
                    onPress={() => setZuletztVon(person)}
                    disabled={beschaeftigt}
                    accessibilityRole="button"
                    accessibilityState={{ selected: aktiv, disabled: beschaeftigt }}
                    style={[styles.personPill, aktiv && styles.personPillAktiv]}
                  >
                    <Text style={[styles.personText, aktiv && styles.personTextAktiv]}>
                      {person}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {fehler !== '' && (
          <View style={styles.fehlerBox} accessibilityLiveRegion="assertive">
            <Text style={styles.fehlerText}>{fehler}</Text>
          </View>
        )}

        <View style={styles.aktionen}>
          <Pressable
            onPress={() => {
              void speichern();
            }}
            disabled={beschaeftigt}
            accessibilityRole="button"
            accessibilityState={{ disabled: beschaeftigt, busy: beschaeftigt }}
            style={[styles.primaerKnopf, beschaeftigt && styles.deaktiviert]}
          >
            {beschaeftigt ? (
              <ActivityIndicator color={farben.textWeiss} />
            ) : (
              <Text style={styles.primaerText}>Speichern</Text>
            )}
          </Pressable>
          <Pressable
            onPress={onAbbrechen}
            disabled={beschaeftigt}
            accessibilityRole="button"
            style={styles.sekundaerKnopf}
          >
            <Text style={styles.sekundaerText}>Abbrechen</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: farben.bgSeite,
  },
  container: {
    padding: abstand.lg,
    paddingBottom: abstand.xxl * 2,
  },
  karte: {
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.lg,
    gap: abstand.lg,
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
  hilfstext: {
    fontSize: 12,
    color: farben.textSekundaer,
  },
  kategorieReihe: {
    flexDirection: 'row',
    gap: abstand.sm,
  },
  kategorieKnopf: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSekundaer,
  },
  kategorieKnopfAktiv: {
    backgroundColor: farben.primaer,
    borderColor: farben.primaer,
  },
  kategorieText: {
    fontSize: 15,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  kategorieTextAktiv: {
    color: farben.textWeiss,
  },
  fotoBox: {
    gap: abstand.sm,
    padding: abstand.md,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSeite,
  },
  fotoKnopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: radien.eingabe,
    backgroundColor: farben.bgSekundaer,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    paddingHorizontal: 12,
  },
  fotoKnopfText: {
    fontSize: 15,
    fontWeight: '700',
    color: farben.gruenText,
  },
  vorschauWrap: {
    gap: abstand.sm,
  },
  vorschauBild: {
    width: '100%',
    height: 180,
    borderRadius: radien.eingabe,
  },
  fotoEntfernen: {
    minHeight: 44,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fotoEntfernenText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.rotText,
  },
  personenReihe: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: abstand.sm,
    marginTop: 4,
  },
  personPill: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radien.pill,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSeite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personPillAktiv: {
    backgroundColor: farben.primaer,
    borderColor: farben.primaer,
  },
  personText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  personTextAktiv: {
    color: farben.textWeiss,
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
  aktionen: {
    gap: abstand.sm,
    marginTop: abstand.xs,
  },
  primaerKnopf: {
    minHeight: 52,
    borderRadius: radien.knopf,
    backgroundColor: farben.primaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaerText: {
    fontSize: 17,
    fontWeight: '700',
    color: farben.textWeiss,
  },
  sekundaerKnopf: {
    minHeight: 50,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSekundaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sekundaerText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  deaktiviert: {
    opacity: 0.6,
  },
});
