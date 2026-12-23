/** Rollenbasierte Listeneinstellungen für Listenname, Mitgliederverwaltung, Zugangscodes sowie Löschen und Verlassen. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Clipboard from 'expo-clipboard';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BestaetigungsModal } from '../components/BestaetigungsModal';
import { usePflege } from '../context/PflegeContext';
import { formatiereRestgueltigkeit, gueltigeCodesFiltern } from '../domain/codes';
import type { ListenMitglied, MitgliedRolle } from '../domain/types';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';
import { zurueckOderStartseite } from '../utils/navigation';

export default function EinstellungenScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const {
    benutzer,
    aktiveListe,
    laedt,
    speichert,
    listenNameSpeichern,
    listeLoeschen,
    codeEinstellungenAendern,
    codeGenerieren,
    codeEntfernen,
    mitgliedRolleAendern,
    mitgliedEntfernen,
  } = usePflege();

  const [listenName, setListenName] = useState(aktiveListe?.name ?? '');
  const [nameMeldung, setNameMeldung] = useState('');
  const [fehler, setFehler] = useState('');
  const [kopiertId, setKopiertId] = useState('');
  const [entfernenKandidat, setEntfernenKandidat] = useState<ListenMitglied | null>(null);
  const [listeLoeschenOffen, setListeLoeschenOffen] = useState(false);
  const [lokalBeschaeftigt, setLokalBeschaeftigt] = useState(false);
  const [jetzt, setJetzt] = useState(() => new Date());
  const kopiertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Eingabefeld synchron halten, wenn eine andere Liste ausgewählt oder frisch geladen wurde
  useEffect(() => {
    setListenName(aktiveListe?.name ?? '');
  }, [aktiveListe?.id, aktiveListe?.name]);

  // Verbleibende Code-Gültigkeit regelmäßig aktualisieren
  useEffect(() => {
    const timer = setInterval(() => setJetzt(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (kopiertTimerRef.current !== null) {
        clearTimeout(kopiertTimerRef.current);
      }
    };
  }, []);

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
        <View style={styles.karte}>
          <Text style={styles.sektionTitel}>Keine aktive Liste</Text>
          <Text style={styles.erklaerung}>
            Erstelle eine neue Liste oder tritt einer bestehenden Liste bei, um Einstellungen zu
            bearbeiten.
          </Text>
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

  const liste = aktiveListe;
  const aktuelleMitgliedschaft = liste.mitglieder.find((m) => m.userId === benutzer.id);
  const istAdmin = aktuelleMitgliedschaft?.rolle === 'admin';
  const anzahlAdmins = liste.mitglieder.filter((m) => m.rolle === 'admin').length;
  const beschaeftigt = speichert || lokalBeschaeftigt;
  const gueltigeCodes = gueltigeCodesFiltern(
    liste.zugangscodes,
    liste.codeEinstellungen,
    jetzt,
  );
  const entferntSichSelbst = entfernenKandidat?.userId === benutzer.id;

  async function fuehreAktionAus(aktion: () => Promise<void>, fallbackFehler: string) {
    setFehler('');
    setLokalBeschaeftigt(true);
    try {
      await aktion();
    } catch (err) {
      setFehler(err instanceof Error && err.message ? err.message : fallbackFehler);
    } finally {
      setLokalBeschaeftigt(false);
    }
  }

  async function beiNameSpeichern() {
    const bereinigt = listenName.trim();
    if (!istAdmin || !bereinigt) {
      setFehler('Bitte gib einen gültigen Listennamen ein.');
      return;
    }
    setNameMeldung('');
    await fuehreAktionAus(async () => {
      await listenNameSpeichern(liste.id, bereinigt);
      setNameMeldung('Listenname wurde gespeichert.');
    }, 'Der Listenname konnte nicht gespeichert werden.');
  }

  async function codeKopieren(codeId: string, codeText: string) {
    try {
      await Clipboard.setStringAsync(codeText);
      setKopiertId(codeId);
      if (kopiertTimerRef.current !== null) {
        clearTimeout(kopiertTimerRef.current);
      }
      kopiertTimerRef.current = setTimeout(() => {
        setKopiertId('');
        kopiertTimerRef.current = null;
      }, 2000);
    } catch {
      setFehler('Der Zugangscode konnte nicht in die Zwischenablage kopiert werden.');
    }
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      {fehler !== '' && (
        <View style={styles.fehlerBox} accessibilityLiveRegion="assertive">
          <Text style={styles.fehlerText}>{fehler}</Text>
        </View>
      )}

      <View style={styles.karte}>
        <Text style={styles.sektionTitel} accessibilityRole="header">
          Listenname
        </Text>
        {istAdmin ? (
          <>
            <Text style={styles.label}>Name der Liste</Text>
            <TextInput
              style={styles.eingabe}
              value={listenName}
              onChangeText={(text) => {
                setListenName(text);
                setNameMeldung('');
              }}
              editable={!beschaeftigt}
              placeholder="z. B. WG-Haushalt"
              placeholderTextColor={farben.textSekundaer}
              accessibilityLabel="Name der Liste"
            />
            <Pressable
              onPress={() => {
                void beiNameSpeichern();
              }}
              disabled={beschaeftigt}
              accessibilityRole="button"
              style={[styles.primaerKnopf, beschaeftigt && styles.deaktiviert]}
            >
              <Text style={styles.primaerText}>Speichern</Text>
            </Pressable>
            {nameMeldung !== '' && (
              <Text style={styles.lokalMeldung} accessibilityLiveRegion="polite">
                {nameMeldung}
              </Text>
            )}
          </>
        ) : (
          <>
            <Text style={styles.nameLesend}>{liste.name}</Text>
            <Text style={styles.erklaerung}>
              Nur die Listenverwaltung kann den Listennamen, Mitglieder und Zugangscodes ändern.
            </Text>
          </>
        )}
      </View>

      <View style={styles.karte}>
        <Text style={styles.sektionTitel} accessibilityRole="header">
          Nutzerverwaltung ({liste.mitglieder.length})
        </Text>
        <Text style={styles.erklaerung}>
          Neue Mitglieder treten per Zugangscode bei. Name und E-Mail-Adresse stammen automatisch
          aus dem jeweiligen Konto.
        </Text>

        <View style={styles.listStapel}>
          {liste.mitglieder.map((mitglied) => {
            const istLetztesMitglied = liste.mitglieder.length <= 1;
            const istEigenesKonto = mitglied.userId === benutzer.id;
            const istEinzigerAdmin = mitglied.rolle === 'admin' && anzahlAdmins <= 1;
            const istEinzigerAdminMitWeiteren = istEinzigerAdmin && liste.mitglieder.length > 1;
            const entfernenGesperrt = istLetztesMitglied || istEinzigerAdminMitWeiteren;
            const naechsteRolle: MitgliedRolle =
              mitglied.rolle === 'admin' ? 'mitglied' : 'admin';
            const rolleHerabstufenGesperrt = mitglied.rolle === 'admin' && istEinzigerAdmin;

            return (
              <View key={mitglied.userId} style={styles.mitgliedKarte}>
                <View style={styles.mitgliedKopf}>
                  <Text style={styles.mitgliedName}>
                    {mitglied.name}
                    {istEigenesKonto ? ' (Du)' : ''}
                  </Text>
                  <View
                    style={[
                      styles.rolleBadge,
                      mitglied.rolle === 'admin' && styles.rolleBadgeAdmin,
                    ]}
                  >
                    <Text
                      style={[
                        styles.rolleBadgeText,
                        mitglied.rolle === 'admin' && styles.rolleBadgeTextAdmin,
                      ]}
                    >
                      {mitglied.rolle === 'admin' ? 'Verwaltung' : 'Mitglied'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.mitgliedEmail}>{mitglied.email}</Text>

                {istAdmin ? (
                  <View style={styles.aktionReihe}>
                    <Pressable
                      onPress={() => {
                        void fuehreAktionAus(
                          () => mitgliedRolleAendern(liste.id, mitglied.userId, naechsteRolle),
                          'Die Rolle konnte nicht geändert werden.',
                        );
                      }}
                      disabled={beschaeftigt || rolleHerabstufenGesperrt}
                      accessibilityRole="button"
                      accessibilityLabel={
                        mitglied.rolle === 'admin'
                          ? `${mitglied.name} als Mitglied einstufen`
                          : `${mitglied.name} zur Verwaltung machen`
                      }
                      style={[
                        styles.kleinKnopf,
                        (beschaeftigt || rolleHerabstufenGesperrt) && styles.deaktiviert,
                      ]}
                    >
                      <Text style={styles.kleinKnopfText}>
                        {mitglied.rolle === 'admin'
                          ? 'Als Mitglied einstufen'
                          : 'Zur Verwaltung machen'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setEntfernenKandidat(mitglied)}
                      disabled={beschaeftigt || entfernenGesperrt}
                      accessibilityRole="button"
                      style={[
                        styles.kleinKnopf,
                        styles.kleinKnopfGefahr,
                        (beschaeftigt || entfernenGesperrt) && styles.deaktiviert,
                      ]}
                    >
                      <Text style={styles.kleinKnopfGefahrText}>
                        {istEigenesKonto ? 'Liste verlassen' : 'Entfernen'}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  istEigenesKonto && (
                    <View style={styles.aktionReihe}>
                      <Pressable
                        onPress={() => setEntfernenKandidat(mitglied)}
                        disabled={beschaeftigt || istLetztesMitglied}
                        accessibilityRole="button"
                        style={[
                          styles.kleinKnopf,
                          styles.kleinKnopfGefahr,
                          (beschaeftigt || istLetztesMitglied) && styles.deaktiviert,
                        ]}
                      >
                        <Text style={styles.kleinKnopfGefahrText}>Liste verlassen</Text>
                      </Pressable>
                    </View>
                  )
                )}
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.karte}>
        <Text style={styles.sektionTitel} accessibilityRole="header">
          Zugangscodes verwalten
        </Text>

        {istAdmin ? (
          <>
            <Text style={styles.erklaerung}>
              Diese Einstellungen gelten gleichzeitig für alle bestehenden und neuen Codes dieser
              Liste.
            </Text>

            <View style={styles.switchZeile}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.switchTitel}>Einmalcodes aktivieren</Text>
                <Text style={styles.switchHinweis}>
                  Codes werden nach einmaliger Nutzung automatisch ungültig.
                </Text>
              </View>
              <Switch
                value={liste.codeEinstellungen.einmalig}
                disabled={beschaeftigt}
                accessibilityLabel="Einmalcodes aktivieren"
                trackColor={{ false: farben.rahmen, true: farben.primaer }}
                thumbColor={farben.textWeiss}
                onValueChange={(neuerWert) => {
                  void fuehreAktionAus(
                    () =>
                      codeEinstellungenAendern(liste.id, {
                        ...liste.codeEinstellungen,
                        einmalig: neuerWert,
                      }),
                    'Code-Einstellungen konnten nicht gespeichert werden.',
                  );
                }}
              />
            </View>

            <View style={styles.switchZeile}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.switchTitel}>Gültigkeit auf 24 Stunden begrenzen</Text>
                <Text style={styles.switchHinweis}>
                  Codes laufen 24 Stunden nach Erstellung automatisch ab.
                </Text>
              </View>
              <Switch
                value={liste.codeEinstellungen.begrenztAuf24h}
                disabled={beschaeftigt}
                accessibilityLabel="Gültigkeit auf 24 Stunden begrenzen"
                trackColor={{ false: farben.rahmen, true: farben.primaer }}
                thumbColor={farben.textWeiss}
                onValueChange={(neuerWert) => {
                  void fuehreAktionAus(
                    () =>
                      codeEinstellungenAendern(liste.id, {
                        ...liste.codeEinstellungen,
                        begrenztAuf24h: neuerWert,
                      }),
                    'Code-Einstellungen konnten nicht gespeichert werden.',
                  );
                }}
              />
            </View>

            <Pressable
              onPress={() => {
                void fuehreAktionAus(async () => {
                  await codeGenerieren(liste.id);
                }, 'Zugangscode konnte nicht generiert werden.');
              }}
              disabled={beschaeftigt}
              accessibilityRole="button"
              style={[styles.codeGenKnopf, beschaeftigt && styles.deaktiviert]}
            >
              <MaterialCommunityIcons name="plus" size={20} color={farben.textWeiss} />
              <Text style={styles.primaerText}>Neuen Zugangscode generieren</Text>
            </Pressable>

            {gueltigeCodes.length > 0 ? (
              <View style={styles.listStapel}>
                {gueltigeCodes.map((eintrag) => (
                  <View key={eintrag.id} style={styles.codeKarte}>
                    <Text style={styles.codeWert} selectable>
                      {eintrag.code}
                    </Text>
                    <Text style={styles.codeGueltigkeit}>
                      {formatiereRestgueltigkeit(eintrag, liste.codeEinstellungen, jetzt)} (erstellt
                      von {eintrag.erstelltVonName})
                    </Text>
                    <View style={styles.aktionReihe}>
                      <Pressable
                        onPress={() => {
                          void codeKopieren(eintrag.id, eintrag.code);
                        }}
                        accessibilityRole="button"
                        style={styles.kleinKnopf}
                      >
                        <Text style={styles.kleinKnopfText}>
                          {kopiertId === eintrag.id ? 'Kopiert!' : 'Kopieren'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          void fuehreAktionAus(
                            () => codeEntfernen(liste.id, eintrag.id),
                            'Zugangscode konnte nicht entfernt werden.',
                          );
                        }}
                        disabled={beschaeftigt}
                        accessibilityRole="button"
                        accessibilityLabel={`Zugangscode ${eintrag.code} entfernen`}
                        style={[
                          styles.kleinKnopf,
                          styles.kleinKnopfGefahr,
                          beschaeftigt && styles.deaktiviert,
                        ]}
                      >
                        <Text style={styles.kleinKnopfGefahrText}>Entfernen</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.leerBox}>
                <Text style={styles.erklaerung}>
                  Aktuell sind keine gültigen Zugangscodes für diese Liste vorhanden.
                </Text>
              </View>
            )}
          </>
        ) : (
          <Text style={styles.erklaerung}>
            Nur die Listenverwaltung darf Zugangscodes einsehen und verwalten.
          </Text>
        )}
      </View>

      {istAdmin && (
        <View style={styles.karte}>
          <Text style={styles.sektionTitel} accessibilityRole="header">
            Liste löschen
          </Text>
          <Text style={styles.erklaerung}>
            Entfernt diese Liste inklusive aller Pflegeeinträge, Fotos und Zugangscodes dauerhaft
            für alle Mitglieder.
          </Text>
          <Pressable
            onPress={() => setListeLoeschenOffen(true)}
            disabled={beschaeftigt}
            accessibilityRole="button"
            style={[styles.listeLoeschenKnopf, beschaeftigt && styles.deaktiviert]}
          >
            <Text style={styles.kleinKnopfGefahrText}>Liste dauerhaft löschen</Text>
          </Pressable>
        </View>
      )}

      <Pressable
        onPress={() => zurueckOderStartseite(router)}
        accessibilityRole="button"
        style={styles.zurueckKnopf}
      >
        <Text style={styles.zurueckText}>← Zurück</Text>
      </Pressable>

      <BestaetigungsModal
        sichtbar={entfernenKandidat !== null}
        titel={entferntSichSelbst ? 'Liste wirklich verlassen?' : 'Nutzer wirklich entfernen?'}
        beschreibung={
          entferntSichSelbst
            ? `Möchtest du die Liste "${liste.name}" wirklich verlassen? Du benötigst danach einen neuen Zugangscode, um wieder beizutreten.`
            : `Möchtest du "${entfernenKandidat?.name ?? ''}" (${entfernenKandidat?.email ?? ''}) wirklich aus der Liste "${liste.name}" entfernen?`
        }
        bestaetigenText={entferntSichSelbst ? 'Ja, verlassen' : 'Ja, entfernen'}
        disabled={beschaeftigt}
        onBestaetigen={() => {
          if (!entfernenKandidat) return;
          const userId = entfernenKandidat.userId;
          setEntfernenKandidat(null);
          void fuehreAktionAus(
            async () => {
              const ergebnis = await mitgliedEntfernen(liste.id, userId);
              if (ergebnis.selbstVerlassen) {
                router.replace('/');
              }
            },
            entferntSichSelbst
              ? 'Die Liste konnte nicht verlassen werden.'
              : 'Das Mitglied konnte nicht entfernt werden.',
          );
        }}
        onAbbrechen={() => setEntfernenKandidat(null)}
      />

      <BestaetigungsModal
        sichtbar={listeLoeschenOffen}
        titel="Liste wirklich löschen?"
        beschreibung={`Möchtest du die Liste "${liste.name}" inklusive aller Einträge und Fotos dauerhaft löschen?`}
        bestaetigenText="Ja, Liste löschen"
        disabled={beschaeftigt}
        onBestaetigen={() => {
          setListeLoeschenOffen(false);
          void fuehreAktionAus(async () => {
            await listeLoeschen(liste.id);
            router.replace('/');
          }, 'Die Liste konnte nicht gelöscht werden.');
        }}
        onAbbrechen={() => setListeLoeschenOffen(false)}
      />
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
    gap: abstand.md,
  },
  sektionTitel: {
    fontSize: 19,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: farben.textSekundaer,
  },
  erklaerung: {
    fontSize: 14,
    lineHeight: 20,
    color: farben.textSekundaer,
  },
  nameLesend: {
    fontSize: 18,
    fontWeight: '700',
    color: farben.textHaupt,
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
  primaerKnopf: {
    minHeight: 48,
    borderRadius: radien.knopf,
    backgroundColor: farben.primaer,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: abstand.lg,
  },
  codeGenKnopf: {
    flexDirection: 'row',
    gap: abstand.sm,
    minHeight: 48,
    borderRadius: radien.knopf,
    backgroundColor: farben.primaer,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: abstand.lg,
  },
  primaerText: {
    color: farben.textWeiss,
    fontSize: 16,
    fontWeight: '700',
  },
  lokalMeldung: {
    fontSize: 14,
    fontWeight: '600',
    color: farben.gruenText,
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
  listStapel: {
    gap: abstand.sm,
  },
  mitgliedKarte: {
    backgroundColor: farben.bgSeite,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.md,
    gap: 6,
  },
  mitgliedKopf: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
  },
  mitgliedName: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  rolleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radien.pill,
    backgroundColor: farben.bgSekundaer,
  },
  rolleBadgeAdmin: {
    backgroundColor: farben.bgHeader,
  },
  rolleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: farben.gruenText,
  },
  rolleBadgeTextAdmin: {
    color: farben.textWeiss,
  },
  mitgliedEmail: {
    fontSize: 13,
    color: farben.textSekundaer,
  },
  aktionReihe: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: abstand.sm,
    marginTop: 4,
  },
  kleinKnopf: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgKarte,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kleinKnopfText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  kleinKnopfGefahr: {
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
  },
  kleinKnopfGefahrText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.rotText,
  },
  switchZeile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.md,
    paddingVertical: 6,
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  switchTitel: {
    fontSize: 15,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  switchHinweis: {
    fontSize: 13,
    lineHeight: 18,
    color: farben.textSekundaer,
  },
  codeKarte: {
    backgroundColor: farben.bgSeite,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.md,
    gap: 6,
  },
  codeWert: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: farben.gruenText,
  },
  codeGueltigkeit: {
    fontSize: 13,
    lineHeight: 18,
    color: farben.textSekundaer,
  },
  leerBox: {
    backgroundColor: farben.bgSeite,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: farben.rahmen,
    padding: abstand.md,
  },
  listeLoeschenKnopf: {
    minHeight: 46,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
    alignItems: 'center',
    justifyContent: 'center',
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
    opacity: 0.55,
  },
});
