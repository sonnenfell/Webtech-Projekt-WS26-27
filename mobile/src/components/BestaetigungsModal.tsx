/** Barrierefreier Bestätigungsdialog für destruktive Aktionen (Löschen / Verlassen). */
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { abstand, radien, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';

interface BestaetigungsModalProps {
  sichtbar: boolean;
  titel: string;
  beschreibung: string;
  bestaetigenText: string;
  abbrechenText?: string;
  disabled?: boolean;
  onBestaetigen: () => void;
  onAbbrechen: () => void;
}

export function BestaetigungsModal({
  sichtbar,
  titel,
  beschreibung,
  bestaetigenText,
  abbrechenText = 'Abbrechen',
  disabled = false,
  onBestaetigen,
  onAbbrechen,
}: BestaetigungsModalProps) {
  const styles = useThemenStyles(erstelleStyles);

  return (
    <Modal
      visible={sichtbar}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!disabled) onAbbrechen();
      }}
    >
      <Pressable
        style={styles.hintergrund}
        onPress={() => {
          if (!disabled) onAbbrechen();
        }}
        accessibilityRole="button"
        accessibilityLabel="Dialog schließen"
      >
        <Pressable style={styles.karte} onPress={(event) => event.stopPropagation()}>
          <Text style={styles.titel} accessibilityRole="header">
            {titel}
          </Text>
          <Text style={styles.text}>{beschreibung}</Text>
          <View style={styles.aktionen}>
            <Pressable
              onPress={onBestaetigen}
              disabled={disabled}
              accessibilityRole="button"
              style={[styles.knopf, styles.gefahr, disabled && styles.deaktiviert]}
            >
              <Text style={styles.gefahrText}>{bestaetigenText}</Text>
            </Pressable>
            <Pressable
              onPress={onAbbrechen}
              disabled={disabled}
              accessibilityRole="button"
              style={[styles.knopf, styles.abbrechen]}
            >
              <Text style={styles.abbrechenText}>{abbrechenText}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const erstelleStyles = (farben: FarbPalette) =>
  StyleSheet.create({
  hintergrund: {
    flex: 1,
    backgroundColor: farben.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: abstand.xl,
  },
  karte: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: farben.bgKarte,
    borderRadius: radien.karte,
    padding: abstand.xl,
    gap: abstand.md,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
  },
  titel: {
    fontSize: 20,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
    color: farben.textSekundaer,
  },
  aktionen: {
    gap: abstand.sm,
    marginTop: abstand.sm,
  },
  knopf: {
    minHeight: 48,
    borderRadius: radien.knopf,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: abstand.lg,
  },
  gefahr: {
    backgroundColor: farben.rotKnopf,
  },
  gefahrText: {
    color: farben.textWeiss,
    fontSize: 16,
    fontWeight: '700',
  },
  abbrechen: {
    backgroundColor: farben.bgSekundaer,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
  },
  abbrechenText: {
    color: farben.textHaupt,
    fontSize: 16,
    fontWeight: '700',
  },
  deaktiviert: {
    opacity: 0.6,
  },
});
