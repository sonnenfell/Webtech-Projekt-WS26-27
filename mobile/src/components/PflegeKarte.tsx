/** Einzelne Aufgabenkarte in der mobilen Listenübersicht. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  berechneAufgabenStatus,
  formatiereIntervallKurz,
  formatiereNaechstenTermin,
  formatiereVergangen,
} from '../domain/intervall';
import type { PflegeEintrag } from '../domain/types';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';
import { ErledigtButton } from './ErledigtButton';

interface PflegeKarteProps {
  eintrag: PflegeEintrag;
  jetzt: Date;
  speichert?: boolean;
  onOeffnen: () => void;
  onErledigt: () => void;
}

export function PflegeKarte({
  eintrag,
  jetzt,
  speichert = false,
  onOeffnen,
  onErledigt,
}: PflegeKarteProps) {
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const status = berechneAufgabenStatus(eintrag, jetzt);
  const zuletztText = formatiereVergangen(eintrag.zuletztErledigtAm, jetzt);
  const naechsterText = formatiereNaechstenTermin(status, jetzt);
  const istHaustier = eintrag.kategorie === 'haustier';
  const istGruen = status.typ === 'im_plan' || status.typ === 'bald_faellig';

  const statusFarbe =
    status.typ === 'ueberfaellig'
      ? farben.rotText
      : status.typ === 'faellig'
        ? farben.gelbText
        : farben.gruenText;

  const naechsterFarbe =
    status.typ === 'ueberfaellig'
      ? farben.rotText
      : status.typ === 'faellig' || (status.typ === 'bald_faellig' && status.gelbAnteil > 0.3)
        ? farben.gelbText
        : farben.textSekundaer;

  return (
    <View
      style={[
        styles.karte,
        status.typ === 'ueberfaellig' && styles.karteUeberfaellig,
      ]}
    >
      <Pressable
        onPress={onOeffnen}
        accessibilityRole="button"
        accessibilityLabel={`${eintrag.name} Details öffnen`}
        style={({ pressed }) => [styles.inhalt, pressed && styles.gedrueckt]}
      >
        <View style={styles.kopf}>
          <Text style={styles.titel}>{eintrag.name}</Text>
          <View style={styles.badge}>
            <MaterialCommunityIcons
              name={istHaustier ? 'paw' : 'leaf'}
              size={13}
              color={farben.gruenText}
            />
            <Text style={styles.badgeText}>{istHaustier ? 'Haustier' : 'Pflanze'}</Text>
          </View>
        </View>

        <Text style={styles.zeile}>
          <Text style={styles.label}>Standort: </Text>
          {eintrag.standort}
        </Text>
        <Text style={styles.zeile}>
          <Text style={styles.label}>Aufgabe: </Text>
          {eintrag.aufgabe}
        </Text>
        <Text style={styles.zeile}>
          <Text style={styles.label}>Intervall: </Text>
          {formatiereIntervallKurz(eintrag.intervall)}
        </Text>

        <View style={styles.statusZeile}>
          <MaterialCommunityIcons
            name={istGruen ? 'check-circle-outline' : 'alert-circle-outline'}
            size={15}
            color={statusFarbe}
          />
          <Text style={[styles.statusText, { color: statusFarbe }]}>
            Zuletzt: {zuletztText} ({eintrag.zuletztErledigtVon})
          </Text>
        </View>

        <Text style={[styles.naechster, { color: naechsterFarbe }]}>{naechsterText}</Text>
      </Pressable>

      <View style={styles.buttonSpalte}>
        <ErledigtButton
          eintragName={eintrag.name}
          status={status}
          disabled={speichert}
          onPress={onErledigt}
        />
      </View>
    </View>
  );
}

const erstelleStyles = (farben: FarbPalette) =>
  StyleSheet.create({
  karte: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    padding: abstand.lg,
    gap: abstand.md,
    shadowColor: farben.schatten,
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },
  karteUeberfaellig: {
    borderColor: farben.rotRahmen,
    backgroundColor: farben.bgUeberfaellig,
  },
  inhalt: {
    flex: 1,
    gap: 4,
  },
  gedrueckt: {
    opacity: 0.72,
  },
  kopf: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: abstand.sm,
    marginBottom: 2,
  },
  titel: {
    fontSize: 18,
    fontWeight: '700',
    color: farben.textHaupt,
    flexShrink: 1,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: farben.gruenFlaeche,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radien.pill,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: farben.gruenText,
  },
  zeile: {
    fontSize: 14,
    lineHeight: 20,
    color: farben.textHaupt,
  },
  label: {
    fontWeight: '700',
    color: farben.textSekundaer,
  },
  statusZeile: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    marginTop: 4,
  },
  statusText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  naechster: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    marginTop: 2,
  },
  buttonSpalte: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
