/**
 * Runder Fortschrittsbutton für PflegeRunde-Einträge (React Native + react-native-svg):
 * - > 10 Std. bis Termin: Ring komplett grün
 * - <= 10 Std. bis Termin: Ring füllt sich zunehmend gelb
 * - fällig: Button selbst wird gelb
 * - > 15 % des Intervalls überfällig: Button wird rot
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { AufgabenStatus } from '../domain/types';
import { useFarben } from '../theme';

interface ErledigtButtonProps {
  eintragName: string;
  status: AufgabenStatus;
  disabled?: boolean;
  onPress: () => void;
}

const RADIUS = 23;
const UMFANG = 2 * Math.PI * RADIUS;

export function ErledigtButton({
  eintragName,
  status,
  disabled = false,
  onPress,
}: ErledigtButtonProps) {
  const farben = useFarben();
  const istVollFarbe = status.typ === 'faellig' || status.typ === 'ueberfaellig';
  const gelbLaenge = status.gelbAnteil * UMFANG;
  const labelText =
    status.typ === 'ueberfaellig'
      ? 'Überfällig'
      : status.typ === 'faellig'
        ? 'Erledigen'
        : 'Erledigt';

  let innenFuellung: string = farben.gruenFlaeche;
  if (status.typ === 'bald_faellig') innenFuellung = farben.gelbFlaeche;
  if (status.typ === 'faellig') innenFuellung = farben.gelbKnopf;
  if (status.typ === 'ueberfaellig') innenFuellung = farben.rotKnopf;

  const rahmenFarbe =
    status.typ === 'ueberfaellig'
      ? farben.rotRahmenDunkel
      : status.typ === 'faellig'
        ? farben.gelbKnopfRahmen
        : farben.gruenAkzent;

  const iconFarbe =
    status.typ === 'ueberfaellig'
      ? farben.textWeiss
      : status.typ === 'faellig'
        ? farben.gelbKnopfIcon
        : farben.gruenText;

  const labelFarbe =
    status.typ === 'ueberfaellig'
      ? farben.rotText
      : status.typ === 'faellig'
        ? farben.gelbText
        : farben.gruenText;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${labelText}, ${eintragName} als erledigt markieren`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.knopf,
        pressed && !disabled && styles.gedrueckt,
        disabled && styles.deaktiviert,
      ]}
    >
      <View style={styles.ringWrap}>
        <Svg width={54} height={54} viewBox="0 0 54 54">
          <Circle
            cx={27}
            cy={27}
            r={RADIUS}
            fill={innenFuellung}
            stroke={rahmenFarbe}
            strokeWidth={istVollFarbe ? 2.5 : 4}
          />
          {status.typ === 'bald_faellig' && status.gelbAnteil > 0 && (
            <Circle
              cx={27}
              cy={27}
              r={RADIUS}
              fill="none"
              stroke={farben.gelbRing}
              strokeWidth={4.4}
              strokeLinecap="butt"
              strokeDasharray={`${gelbLaenge} ${UMFANG}`}
              transform="rotate(-90 27 27)"
            />
          )}
        </Svg>
        <View style={styles.hakenOverlay} pointerEvents="none">
          <MaterialCommunityIcons name="check" size={24} color={iconFarbe} />
        </View>
      </View>
      <Text style={[styles.label, { color: labelFarbe }]}>{labelText}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  knopf: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 68,
    minHeight: 74,
    paddingVertical: 4,
    paddingHorizontal: 2,
    gap: 4,
  },
  ringWrap: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hakenOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  gedrueckt: {
    opacity: 0.78,
  },
  deaktiviert: {
    opacity: 0.55,
  },
});
