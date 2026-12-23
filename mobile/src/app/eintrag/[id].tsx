/** Detailansicht eines Pflegeeintrags, die den aktuellen Stand direkt über die API lädt. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BestaetigungsModal } from '../../components/BestaetigungsModal';
import { usePflege } from '../../context/PflegeContext';
import {
  berechneAufgabenStatus,
  formatiereIntervallKurz,
  formatiereNaechstenTermin,
  formatiereVergangen,
} from '../../domain/intervall';
import type { PflegeEintrag } from '../../domain/types';
import { abstand, radien, useFarben, useThemenStyles } from '../../theme';
import type { FarbPalette } from '../../theme';
import { loeseBildQuelle } from '../../utils/bilder';
import { zurueckOderStartseite } from '../../utils/navigation';

export default function EintragDetailScreen() {
  const router = useRouter();
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const params = useLocalSearchParams<{ id?: string; listeId?: string }>();
  const eintragId = typeof params.id === 'string' ? params.id : '';
  const paramListeId = typeof params.listeId === 'string' ? params.listeId : undefined;

  const {
    benutzer,
    laedt: appLaedt,
    speichert,
    aktionsFehler,
    meldung,
    rueckgaengigDaten,
    jetzt,
    findeEintragMitListe,
    eintragVomServerLaden,
    erledigtMarkieren,
    rueckgaengigMachen,
    meldungSchliessen,
    aktionsFehlerSchliessen,
    eintragLoeschen,
  } = usePflege();

  const treffer = findeEintragMitListe(eintragId, paramListeId);
  const zielListeId = paramListeId ?? treffer?.liste.id;

  const [geladenerEintrag, setGeladenerEintrag] = useState<PflegeEintrag | null>(
    treffer?.eintrag ?? null,
  );
  const [laedt, setLaedt] = useState(!treffer);
  const [fehler, setFehler] = useState('');
  const [loeschenOffen, setLoeschenOffen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!benutzer || !eintragId || !zielListeId) {
        setLaedt(false);
        return;
      }
      let abgebrochen = false;
      setFehler('');
      eintragVomServerLaden(zielListeId, eintragId)
        .then((frisch) => {
          if (!abgebrochen) {
            setGeladenerEintrag(frisch);
          }
        })
        .catch((err) => {
          if (!abgebrochen) {
            setFehler(
              err instanceof Error && err.message
                ? err.message
                : 'Der Eintrag konnte nicht geladen werden.',
            );
          }
        })
        .finally(() => {
          if (!abgebrochen) {
            setLaedt(false);
          }
        });

      return () => {
        abgebrochen = true;
      };
    }, [benutzer, eintragId, eintragVomServerLaden, zielListeId]),
  );

  if (appLaedt) {
    return (
      <View style={styles.zentriert}>
        <ActivityIndicator size="large" color={farben.primaer} />
      </View>
    );
  }

  if (!benutzer) {
    return <Redirect href="/anmelden" />;
  }

  const eintrag = treffer?.eintrag ?? geladenerEintrag;
  const listenName = treffer?.liste.name ?? 'Pflegeliste';

  if (laedt) {
    return (
      <View style={styles.zentriert}>
        <ActivityIndicator size="large" color={farben.primaer} />
        <Text style={styles.ladeText}>Eintrag wird geladen…</Text>
      </View>
    );
  }

  if (!eintrag || !zielListeId) {
    return (
      <View style={styles.zentriert}>
        <View style={styles.fehlerKarte}>
          <Text style={styles.fehlerTitel}>Eintrag nicht gefunden</Text>
          <Text style={styles.fehlerText}>
            {fehler || 'Dieser Pflege-Eintrag existiert nicht mehr oder ist nicht verfügbar.'}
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

  const status = berechneAufgabenStatus(eintrag, jetzt);
  const statusFarbe =
    status.typ === 'ueberfaellig'
      ? farben.rotText
      : status.typ === 'faellig'
        ? farben.gelbText
        : farben.gruenText;
  const istHaustier = eintrag.kategorie === 'haustier';
  const bildQuelle = loeseBildQuelle(eintrag.foto);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      {fehler !== '' && (
        <View style={styles.fehlerBanner} accessibilityLiveRegion="assertive">
          <Text style={styles.fehlerBannerText}>{fehler}</Text>
        </View>
      )}

      {aktionsFehler !== '' && (
        <View style={styles.fehlerBannerReihe} accessibilityLiveRegion="assertive">
          <Text style={[styles.fehlerBannerText, styles.bannerFlex]}>{aktionsFehler}</Text>
          <Pressable
            onPress={aktionsFehlerSchliessen}
            accessibilityRole="button"
            accessibilityLabel="Fehlermeldung schließen"
            style={styles.bannerSchliessenFehler}
          >
            <Text style={styles.bannerSchliessenFehlerText}>Schließen</Text>
          </Pressable>
        </View>
      )}

      {meldung !== '' && (
        <View style={styles.statusBanner} accessibilityLiveRegion="polite">
          <Text style={styles.statusBannerText}>{meldung}</Text>
          <View style={styles.statusAktionen}>
            {rueckgaengigDaten?.eintrag.id === eintrag.id && (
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

      <View style={styles.karte}>
        <View style={styles.fotoRahmen}>
          {bildQuelle ? (
            <Image
              source={bildQuelle}
              style={styles.foto}
              resizeMode="cover"
              accessibilityLabel={`Standortfoto von ${eintrag.name}`}
            />
          ) : (
            <View style={styles.fotoLeer}>
              <MaterialCommunityIcons name="camera-off-outline" size={38} color={farben.textSekundaer} />
              <Text style={styles.fotoLeerTitel}>Kein Foto hochgeladen</Text>
              <Text style={styles.fotoLeerText}>
                Tippe auf „Bearbeiten“, um ein Foto von „{eintrag.standort}“ hinzuzufügen.
              </Text>
            </View>
          )}
        </View>

        <View style={styles.kopf}>
          <Text style={styles.titel} accessibilityRole="header">
            {eintrag.name}
          </Text>
          <View style={styles.badge}>
            <MaterialCommunityIcons
              name={istHaustier ? 'paw' : 'leaf'}
              size={14}
              color={farben.gruenText}
            />
            <Text style={styles.badgeText}>{istHaustier ? 'Haustier' : 'Pflanze'}</Text>
          </View>
        </View>

        <View style={styles.infoListe}>
          <View style={styles.infoBlock}>
            <Text style={styles.infoLabel}>Standort / Ort</Text>
            <Text style={styles.infoWert}>{eintrag.standort}</Text>
          </View>
          <View style={styles.infoBlock}>
            <Text style={styles.infoLabel}>Aufgabe</Text>
            <Text style={styles.infoWert}>{eintrag.aufgabe}</Text>
          </View>
          <View style={styles.infoBlock}>
            <Text style={styles.infoLabel}>Intervall</Text>
            <Text style={styles.infoWert}>{formatiereIntervallKurz(eintrag.intervall)}</Text>
          </View>
          <View style={styles.infoBlock}>
            <Text style={styles.infoLabel}>Zuletzt versorgt am / von</Text>
            <Text style={[styles.infoWert, { color: statusFarbe }]}>
              {formatiereVergangen(eintrag.zuletztErledigtAm, jetzt)} (von{' '}
              {eintrag.zuletztErledigtVon})
            </Text>
          </View>
          <View style={[styles.infoBlock, { borderBottomWidth: 0 }]}>
            <Text style={styles.infoLabel}>Nächster Termin</Text>
            <Text style={[styles.infoWert, { color: statusFarbe }]}>
              {formatiereNaechstenTermin(status, jetzt)}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.aktionen}>
        <Pressable
          onPress={() => {
            void erledigtMarkieren(eintrag.id, zielListeId);
          }}
          disabled={speichert}
          accessibilityRole="button"
          style={[styles.erledigtKnopf, speichert && styles.deaktiviert]}
        >
          <MaterialCommunityIcons name="check-circle-outline" size={20} color={farben.gruenText} />
          <Text style={styles.erledigtText}>Jetzt als erledigt markieren</Text>
        </Pressable>

        <Pressable
          onPress={() =>
            router.push({
              pathname: '/eintrag/[id]/bearbeiten',
              params: { id: eintrag.id, listeId: zielListeId },
            })
          }
          disabled={speichert}
          accessibilityRole="button"
          style={[styles.primaerKnopf, speichert && styles.deaktiviert]}
        >
          <Text style={styles.primaerText}>Bearbeiten / Status korrigieren</Text>
        </Pressable>

        <Pressable
          onPress={() => setLoeschenOffen(true)}
          disabled={speichert}
          accessibilityRole="button"
          style={[styles.loeschenKnopf, speichert && styles.deaktiviert]}
        >
          <Text style={styles.loeschenText}>Eintrag löschen</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={() => zurueckOderStartseite(router)}
        accessibilityRole="button"
        style={styles.zurueckKnopf}
      >
        <Text style={styles.zurueckText}>← Zurück</Text>
      </Pressable>

      <BestaetigungsModal
        sichtbar={loeschenOffen}
        titel="Eintrag wirklich löschen?"
        beschreibung={`Möchtest du "${eintrag.name}" dauerhaft aus der Liste (${listenName}) entfernen?`}
        bestaetigenText="Ja, löschen"
        disabled={speichert}
        onBestaetigen={() => {
          setLoeschenOffen(false);
          void eintragLoeschen(eintrag.id, zielListeId).then((geloescht) => {
            if (geloescht) zurueckOderStartseite(router);
          });
        }}
        onAbbrechen={() => setLoeschenOffen(false)}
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
    gap: abstand.md,
    backgroundColor: farben.bgSeite,
  },
  ladeText: {
    fontSize: 15,
    color: farben.textSekundaer,
    fontWeight: '600',
  },
  fehlerKarte: {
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
  fehlerText: {
    fontSize: 15,
    color: farben.textSekundaer,
  },
  fehlerBanner: {
    padding: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
  },
  fehlerBannerReihe: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
    padding: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
  },
  bannerFlex: {
    flex: 1,
    minWidth: 160,
  },
  bannerSchliessenFehler: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: radien.eingabe,
    backgroundColor: farben.rotKnopf,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerSchliessenFehlerText: {
    color: farben.textWeiss,
    fontSize: 13,
    fontWeight: '700',
  },
  fehlerBannerText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.rotText,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.gruenFlaeche,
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
    minHeight: 36,
    paddingHorizontal: 10,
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
    minWidth: 34,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  karte: {
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    overflow: 'hidden',
  },
  fotoRahmen: {
    width: '100%',
    height: 220,
    backgroundColor: farben.bgSekundaer,
  },
  foto: {
    width: '100%',
    height: '100%',
  },
  fotoLeer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: abstand.xl,
    gap: 6,
  },
  fotoLeerTitel: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  fotoLeerText: {
    fontSize: 13,
    lineHeight: 19,
    color: farben.textSekundaer,
    textAlign: 'center',
  },
  kopf: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: abstand.sm,
    paddingHorizontal: abstand.lg,
    paddingTop: abstand.lg,
  },
  titel: {
    fontSize: 24,
    fontWeight: '700',
    color: farben.textHaupt,
    flexShrink: 1,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: farben.gruenFlaeche,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radien.pill,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: farben.gruenText,
  },
  infoListe: {
    padding: abstand.lg,
    paddingTop: abstand.md,
  },
  infoBlock: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: farben.bgSekundaer,
    gap: 2,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: farben.textSekundaer,
  },
  infoWert: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: farben.textHaupt,
  },
  aktionen: {
    gap: abstand.sm,
  },
  erledigtKnopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: abstand.sm,
    minHeight: 50,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.primaer,
    backgroundColor: farben.gruenFlaeche,
  },
  erledigtText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.gruenText,
  },
  primaerKnopf: {
    minHeight: 52,
    borderRadius: radien.knopf,
    backgroundColor: farben.primaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaerText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.textWeiss,
  },
  loeschenKnopf: {
    minHeight: 50,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loeschenText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.rotText,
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
