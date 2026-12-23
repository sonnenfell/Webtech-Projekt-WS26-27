/** Startseite der mobilen App mit aktiver Pflegeliste, Listenwechsel, Fortschrittsringen und Retry bei Verbindungsfehlern. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Redirect, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BenutzerMenueModal } from '../components/BenutzerMenueModal';
import { PflegeKarte } from '../components/PflegeKarte';
import { usePflege } from '../context/PflegeContext';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';

export default function StartseiteScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const {
    benutzer,
    listen,
    aktiveListe,
    laedt,
    aktualisiert,
    speichert,
    ladeFehler,
    aktionsFehler,
    meldung,
    rueckgaengigDaten,
    jetzt,
    initialLaden,
    listenAktualisieren,
    listeWaehlen,
    meldungSchliessen,
    aktionsFehlerSchliessen,
    erledigtMarkieren,
    rueckgaengigMachen,
    benutzerAbmelden,
  } = usePflege();

  const [menueOffen, setMenueOffen] = useState(false);
  const ersterFokus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      // Beim ersten Öffnen lädt initialLaden die Daten bereits; bei jeder Rückkehr auf den Screen aktualisieren wir frisch
      if (ersterFokus.current) {
        ersterFokus.current = false;
        return;
      }
      if (benutzer) {
        void listenAktualisieren();
      }
    }, [benutzer, listenAktualisieren]),
  );

  if (laedt) {
    return (
      <View style={styles.zentriert}>
        <ActivityIndicator size="large" color={farben.primaer} />
        <Text style={styles.ladeText}>Pflegelisten werden geladen…</Text>
      </View>
    );
  }

  // Wenn die API beim Start nicht erreichbar ist, direkt einen Retry-Hinweis statt der Anmeldeseite zeigen
  if (!benutzer && ladeFehler !== '') {
    return (
      <View style={styles.zentriert}>
        <View style={styles.fehlerKarte} accessibilityLiveRegion="assertive">
          <MaterialCommunityIcons name="cloud-off-outline" size={36} color={farben.rotText} />
          <Text style={styles.fehlerTitel}>Verbindung fehlgeschlagen</Text>
          <Text style={styles.fehlerBeschreibung}>{ladeFehler}</Text>
          <Pressable
            onPress={() => {
              void initialLaden();
            }}
            accessibilityRole="button"
            style={styles.primaerKnopf}
          >
            <Text style={styles.primaerText}>Erneut versuchen</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!benutzer) {
    return <Redirect href="/anmelden" />;
  }

  return (
    <View style={styles.seite}>
      <Stack.Screen
        options={{
          title: 'PflegeRunde',
          headerRight: () => (
            <Pressable
              onPress={() => setMenueOffen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Nutzermenü für ${benutzer.name} öffnen`}
              style={styles.headerBenutzer}
            >
              <MaterialCommunityIcons name="account-circle-outline" size={20} color={farben.textWeiss} />
              <Text style={styles.headerBenutzerText} numberOfLines={1}>
                {benutzer.name}
              </Text>
            </Pressable>
          ),
        }}
      />

      {ladeFehler !== '' && (
        <View style={styles.fehlerBanner} accessibilityLiveRegion="assertive">
          <Text style={styles.fehlerBannerText}>{ladeFehler}</Text>
          <Pressable
            onPress={() => {
              void listenAktualisieren();
            }}
            accessibilityRole="button"
            style={styles.retryPill}
          >
            <Text style={styles.retryPillText}>Erneut versuchen</Text>
          </Pressable>
        </View>
      )}

      {aktionsFehler !== '' && (
        <View style={styles.fehlerBanner} accessibilityLiveRegion="assertive">
          <Text style={styles.fehlerBannerText}>{aktionsFehler}</Text>
          <Pressable
            onPress={aktionsFehlerSchliessen}
            accessibilityRole="button"
            accessibilityLabel="Fehlermeldung schließen"
            style={styles.retryPill}
          >
            <Text style={styles.retryPillText}>Schließen</Text>
          </Pressable>
        </View>
      )}

      {meldung !== '' && (
        <View style={styles.statusBanner} accessibilityLiveRegion="polite">
          <Text style={styles.statusBannerText}>{meldung}</Text>
          <View style={styles.statusAktionen}>
            {rueckgaengigDaten && (
              <Pressable
                onPress={() => {
                  void rueckgaengigMachen();
                }}
                disabled={speichert}
                accessibilityRole="button"
                style={styles.undoPill}
              >
                <Text style={styles.undoPillText}>Rückgängig</Text>
              </Pressable>
            )}
            <Pressable
              onPress={meldungSchliessen}
              accessibilityRole="button"
              accessibilityLabel="Hinweis schließen"
              style={styles.schliessenIcon}
            >
              <MaterialCommunityIcons name="close" size={18} color={farben.gruenText} />
            </Pressable>
          </View>
        </View>
      )}

      {!aktiveListe ? (
        <View style={styles.leerContainer}>
          <View style={styles.leerKarte}>
            <MaterialCommunityIcons name="format-list-checks" size={40} color={farben.gruenText} />
            <Text style={styles.leerTitel}>Noch keine Liste vorhanden</Text>
            <Text style={styles.leerText}>
              Erstelle eine neue Pflege-Liste oder tritt mit einem Zugangscode einer bestehenden
              Liste bei.
            </Text>
            <Pressable
              onPress={() => router.push('/liste-neu')}
              accessibilityRole="button"
              style={styles.primaerKnopf}
            >
              <Text style={styles.primaerText}>Neue Liste erstellen</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/liste-beitreten')}
              accessibilityRole="button"
              style={styles.sekundaerKnopf}
            >
              <Text style={styles.sekundaerText}>Einer Liste beitreten</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          data={aktiveListe.eintraege}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listenInhalt}
          refreshControl={
            <RefreshControl
              refreshing={aktualisiert}
              onRefresh={() => {
                void listenAktualisieren();
              }}
              colors={[farben.primaer]}
              tintColor={farben.primaer}
            />
          }
          ListHeaderComponent={
            <View style={styles.kopfBereich}>
              <Pressable
                onPress={() => router.push('/neu')}
                accessibilityRole="button"
                style={styles.neuerEintragKnopf}
              >
                <MaterialCommunityIcons name="plus" size={22} color={farben.textWeiss} />
                <Text style={styles.neuerEintragText}>Neuer Eintrag</Text>
              </Pressable>

              <View style={styles.listenTitelZeile}>
                <Text style={styles.listenTitel} accessibilityRole="header">
                  {aktiveListe.name}
                </Text>
                <Pressable
                  onPress={() => router.push('/einstellungen')}
                  accessibilityRole="button"
                  accessibilityLabel={`Einstellungen für ${aktiveListe.name}`}
                  style={styles.einstellungenKnopf}
                >
                  <MaterialCommunityIcons name="cog-outline" size={20} color={farben.gruenText} />
                  <Text style={styles.einstellungenText}>Optionen</Text>
                </Pressable>
              </View>

              {listen.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.listenWechsler}
                >
                  {listen.map((liste) => {
                    const aktiv = liste.id === aktiveListe.id;
                    return (
                      <Pressable
                        key={liste.id}
                        onPress={() => listeWaehlen(liste.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: aktiv }}
                        style={[styles.listenPill, aktiv && styles.listenPillAktiv]}
                      >
                        <Text
                          style={[
                            styles.listenPillText,
                            aktiv && styles.listenPillTextAktiv,
                          ]}
                        >
                          {liste.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          }
          ItemSeparatorComponent={() => <View style={{ height: abstand.md }} />}
          renderItem={({ item }) => (
            <PflegeKarte
              eintrag={item}
              jetzt={jetzt}
              speichert={speichert}
              onOeffnen={() =>
                router.push({
                  pathname: '/eintrag/[id]',
                  params: { id: item.id, listeId: aktiveListe.id },
                })
              }
              onErledigt={() => {
                void erledigtMarkieren(item.id, aktiveListe.id);
              }}
            />
          )}
          ListEmptyComponent={
            <View style={styles.leerKarte}>
              <Text style={styles.leerText}>
                In dieser Liste sind noch keine Pflanzen oder Haustiere eingetragen.
              </Text>
            </View>
          }
        />
      )}

      <BenutzerMenueModal
        sichtbar={menueOffen}
        benutzer={benutzer}
        listen={listen}
        aktiveListeId={aktiveListe?.id ?? ''}
        onSchliessen={() => setMenueOffen(false)}
        onListeWaehlen={listeWaehlen}
        onNeueListe={() => router.push('/liste-neu')}
        onListeBeitreten={() => router.push('/liste-beitreten')}
        onAbmelden={() => {
          void benutzerAbmelden().then(() => {
            router.replace('/anmelden');
          });
        }}
      />
    </View>
  );
}

const erstelleStyles = (farben: FarbPalette) =>
  StyleSheet.create({
  seite: {
    flex: 1,
    backgroundColor: farben.bgSeite,
  },
  zentriert: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: abstand.xl,
    gap: abstand.md,
    backgroundColor: farben.bgSeite,
  },
  ladeText: {
    fontSize: 16,
    color: farben.textSekundaer,
    fontWeight: '600',
  },
  headerBenutzer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: farben.bgHeaderPill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radien.pill,
    marginRight: 8,
    minHeight: 36,
    maxWidth: 140,
  },
  headerBenutzerText: {
    color: farben.textWeiss,
    fontSize: 14,
    fontWeight: '700',
  },
  fehlerKarte: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    gap: abstand.md,
    padding: abstand.xl,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
  },
  fehlerTitel: {
    fontSize: 20,
    fontWeight: '700',
    color: farben.rotText,
  },
  fehlerBeschreibung: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    color: farben.textHaupt,
  },
  fehlerBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
    backgroundColor: farben.rotFlaeche,
    borderBottomWidth: 1.5,
    borderBottomColor: farben.rotRahmen,
    paddingHorizontal: abstand.lg,
    paddingVertical: abstand.md,
  },
  fehlerBannerText: {
    flex: 1,
    minWidth: 180,
    fontSize: 14,
    fontWeight: '700',
    color: farben.rotText,
  },
  retryPill: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radien.eingabe,
    backgroundColor: farben.rotKnopf,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryPillText: {
    color: farben.textWeiss,
    fontSize: 14,
    fontWeight: '700',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
    backgroundColor: farben.gruenFlaeche,
    borderBottomWidth: 1.5,
    borderBottomColor: farben.rahmen,
    paddingHorizontal: abstand.lg,
    paddingVertical: 10,
  },
  statusBannerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: farben.gruenText,
  },
  statusAktionen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  undoPill: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: radien.eingabe,
    backgroundColor: farben.primaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoPillText: {
    color: farben.textWeiss,
    fontSize: 13,
    fontWeight: '700',
  },
  schliessenIcon: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listenInhalt: {
    padding: abstand.lg,
    paddingBottom: abstand.xxl * 2,
  },
  kopfBereich: {
    gap: abstand.md,
    marginBottom: abstand.lg,
  },
  neuerEintragKnopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: abstand.sm,
    minHeight: 50,
    borderRadius: radien.knopf,
    backgroundColor: farben.primaer,
  },
  neuerEintragText: {
    color: farben.textWeiss,
    fontSize: 17,
    fontWeight: '700',
  },
  listenTitelZeile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
  },
  listenTitel: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  einstellungenKnopf: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgKarte,
  },
  einstellungenText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.gruenText,
  },
  listenWechsler: {
    flexDirection: 'row',
    gap: abstand.sm,
  },
  listenPill: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: radien.pill,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgKarte,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listenPillAktiv: {
    backgroundColor: farben.bgHeader,
    borderColor: farben.bgHeader,
  },
  listenPillText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  listenPillTextAktiv: {
    color: farben.textWeiss,
  },
  leerContainer: {
    flex: 1,
    padding: abstand.lg,
    justifyContent: 'center',
  },
  leerKarte: {
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.xl,
    alignItems: 'center',
    gap: abstand.md,
  },
  leerTitel: {
    fontSize: 20,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  leerText: {
    fontSize: 15,
    lineHeight: 22,
    color: farben.textSekundaer,
    textAlign: 'center',
  },
  primaerKnopf: {
    width: '100%',
    minHeight: 50,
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
  sekundaerKnopf: {
    width: '100%',
    minHeight: 50,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSekundaer,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: abstand.lg,
  },
  sekundaerText: {
    color: farben.textHaupt,
    fontSize: 16,
    fontWeight: '700',
  },
});
