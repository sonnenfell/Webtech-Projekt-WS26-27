/** Ausklappbare Intervall-Konfiguration (1–5 Uhrzeiten, Täglich / Wöchentlich / Benutzerdefiniert). */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  formatiereIntervallKurz,
  UHRZEIT_MUSTER,
  WOCHENTAGE_KURZ,
} from '../domain/intervall';
import type { IntervallConfig, IntervallTyp } from '../domain/types';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';

interface IntervallAuswahlProps {
  wert: IntervallConfig;
  uhrzeitEingaben: string[];
  disabled?: boolean;
  onUhrzeitenAendern: (neueZeiten: string[]) => void;
  onConfigAendern: (neueConfig: IntervallConfig) => void;
}

const MAX_UHRZEITEN = 5;

const TYP_OPTIONEN: { wert: IntervallTyp; label: string }[] = [
  { wert: 'taeglich', label: 'Täglich' },
  { wert: 'woechentlich', label: 'Wöchentlich' },
  { wert: 'benutzerdefiniert', label: 'Benutzerdefiniert' },
];

export function IntervallAuswahl({
  wert,
  uhrzeitEingaben,
  disabled = false,
  onUhrzeitenAendern,
  onConfigAendern,
}: IntervallAuswahlProps) {
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);
  const [offen, setOffen] = useState(false);
  const [tagHinweis, setTagHinweis] = useState('');

  function uhrzeitAktualisieren(index: number, text: string) {
    const kopie = [...uhrzeitEingaben];
    kopie[index] = text;
    onUhrzeitenAendern(kopie);
    const gueltig = kopie.map((z) => z.trim()).filter((z) => UHRZEIT_MUSTER.test(z));
    if (gueltig.length > 0) {
      onConfigAendern({ ...wert, uhrzeiten: gueltig });
    }
  }

  function uhrzeitHinzufuegen() {
    if (uhrzeitEingaben.length >= MAX_UHRZEITEN) return;
    const vorschlaege = ['08:00', '12:00', '18:00', '20:00', '22:00'];
    const naechste = vorschlaege.find((v) => !uhrzeitEingaben.includes(v)) ?? '14:00';
    const neu = [...uhrzeitEingaben, naechste];
    onUhrzeitenAendern(neu);
    const gueltig = neu.map((z) => z.trim()).filter((z) => UHRZEIT_MUSTER.test(z));
    if (gueltig.length > 0) {
      onConfigAendern({ ...wert, uhrzeiten: gueltig });
    }
  }

  function uhrzeitEntfernen(index: number) {
    if (uhrzeitEingaben.length <= 1) return;
    const neu = uhrzeitEingaben.filter((_, idx) => idx !== index);
    onUhrzeitenAendern(neu);
    const gueltig = neu.map((z) => z.trim()).filter((z) => UHRZEIT_MUSTER.test(z));
    if (gueltig.length > 0) {
      onConfigAendern({ ...wert, uhrzeiten: gueltig });
    }
  }

  function typSetzen(typ: IntervallTyp) {
    setTagHinweis('');
    onConfigAendern({
      ...wert,
      typ,
      wochentage:
        typ === 'benutzerdefiniert' && wert.wochentage.length === 0
          ? [0, 2, 4]
          : wert.wochentage,
    });
  }

  function wochentagUmschalten(tagIndex: number) {
    const aktiv = wert.wochentage.includes(tagIndex);
    if (aktiv && wert.wochentage.length <= 1) {
      setTagHinweis('Mindestens ein Wochentag muss aktiv bleiben.');
      return;
    }
    setTagHinweis('');
    const neu = aktiv
      ? wert.wochentage.filter((t) => t !== tagIndex)
      : [...wert.wochentage, tagIndex].sort((a, b) => a - b);
    onConfigAendern({ ...wert, wochentage: neu });
  }

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => setOffen((prev) => !prev)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ expanded: offen, disabled }}
        accessibilityLabel={`Intervall ${formatiereIntervallKurz(wert)} ${offen ? 'einklappen' : 'ausklappen'}`}
        style={styles.ausloeser}
      >
        <Text style={styles.ausloeserText}>{formatiereIntervallKurz(wert)}</Text>
        <MaterialCommunityIcons
          name={offen ? 'chevron-up' : 'chevron-down'}
          size={22}
          color={farben.textSekundaer}
        />
      </Pressable>

      {offen && (
        <View style={styles.untermenue}>
          <Text style={styles.untertitel}>Uhrzeiten (Format HH:MM, maximal 5)</Text>
          <View style={styles.zeitenListe}>
            {uhrzeitEingaben.map((zeit, index) => {
              const ungueltig = !UHRZEIT_MUSTER.test(zeit.trim());
              return (
                <View key={`zeit-${index}`} style={styles.zeitZeile}>
                  <TextInput
                    style={[styles.zeitInput, ungueltig && styles.inputFehler]}
                    value={zeit}
                    editable={!disabled}
                    placeholder="09:00"
                    placeholderTextColor={farben.textSekundaer}
                    maxLength={5}
                    accessibilityLabel={`Uhrzeit ${index + 1}`}
                    onChangeText={(text) => uhrzeitAktualisieren(index, text)}
                  />
                  {uhrzeitEingaben.length > 1 && (
                    <Pressable
                      onPress={() => uhrzeitEntfernen(index)}
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityLabel={`Uhrzeit ${index + 1} entfernen`}
                      style={styles.entfernenKnopf}
                    >
                      <Text style={styles.entfernenText}>Entfernen</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>

          <Pressable
            onPress={uhrzeitHinzufuegen}
            disabled={disabled || uhrzeitEingaben.length >= MAX_UHRZEITEN}
            accessibilityRole="button"
            style={[
              styles.plusKnopf,
              (disabled || uhrzeitEingaben.length >= MAX_UHRZEITEN) && styles.deaktiviert,
            ]}
          >
            <MaterialCommunityIcons name="plus" size={18} color={farben.gruenText} />
            <Text style={styles.plusText}>
              {uhrzeitEingaben.length >= MAX_UHRZEITEN
                ? 'Maximal 5 Uhrzeiten erreicht'
                : 'Uhrzeit hinzufügen'}
            </Text>
          </Pressable>

          <Text style={[styles.untertitel, { marginTop: abstand.md }]}>Wiederholung</Text>
          <View style={styles.typReihe}>
            {TYP_OPTIONEN.map((opt) => {
              const aktiv = wert.typ === opt.wert;
              return (
                <Pressable
                  key={opt.wert}
                  onPress={() => typSetzen(opt.wert)}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityState={{ selected: aktiv, disabled }}
                  style={[styles.typKnopf, aktiv && styles.typKnopfAktiv]}
                >
                  <Text style={[styles.typText, aktiv && styles.typTextAktiv]}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {wert.typ === 'benutzerdefiniert' && (
            <View style={styles.tageBlock}>
              <Text style={styles.untertitel}>Aktive Wochentage</Text>
              <View style={styles.tageLeiste}>
                {WOCHENTAGE_KURZ.map((kuerzel, tagIndex) => {
                  const aktiv = wert.wochentage.includes(tagIndex);
                  return (
                    <Pressable
                      key={kuerzel}
                      onPress={() => wochentagUmschalten(tagIndex)}
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityLabel={`${kuerzel} ${aktiv ? 'deaktivieren' : 'aktivieren'}`}
                      accessibilityState={{ selected: aktiv, disabled }}
                      style={[styles.tagKnopf, aktiv && styles.tagKnopfAktiv]}
                    >
                      <Text style={[styles.tagText, aktiv && styles.tagTextAktiv]}>{kuerzel}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {tagHinweis !== '' && (
                <Text style={styles.hinweis} accessibilityLiveRegion="polite">
                  {tagHinweis}
                </Text>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const erstelleStyles = (farben: FarbPalette) =>
  StyleSheet.create({
  container: {
    gap: abstand.sm,
  },
  ausloeser: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmenInput,
    backgroundColor: farben.bgKarte,
  },
  ausloeserText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: farben.textHaupt,
  },
  untermenue: {
    padding: abstand.md,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSeite,
    gap: abstand.sm,
  },
  untertitel: {
    fontSize: 13,
    fontWeight: '700',
    color: farben.textSekundaer,
  },
  zeitenListe: {
    gap: abstand.sm,
  },
  zeitZeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: abstand.sm,
  },
  zeitInput: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmenInput,
    backgroundColor: farben.bgKarte,
    color: farben.textHaupt,
    fontSize: 16,
  },
  inputFehler: {
    borderColor: farben.rotKnopf,
  },
  entfernenKnopf: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entfernenText: {
    fontSize: 13,
    fontWeight: '700',
    color: farben.rotText,
  },
  plusKnopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgSekundaer,
    paddingHorizontal: 12,
  },
  plusText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.gruenText,
  },
  typReihe: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: abstand.sm,
  },
  typKnopf: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgKarte,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typKnopfAktiv: {
    backgroundColor: farben.primaer,
    borderColor: farben.primaer,
  },
  typText: {
    fontSize: 14,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  typTextAktiv: {
    color: farben.textWeiss,
  },
  tageBlock: {
    gap: abstand.sm,
    marginTop: 4,
  },
  tageLeiste: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagKnopf: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: radien.eingabe,
    borderWidth: 1.5,
    borderColor: farben.rahmen,
    backgroundColor: farben.bgKarte,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  tagKnopfAktiv: {
    backgroundColor: farben.primaer,
    borderColor: farben.primaer,
  },
  tagText: {
    fontSize: 13,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  tagTextAktiv: {
    color: farben.textWeiss,
  },
  hinweis: {
    fontSize: 13,
    fontWeight: '600',
    color: farben.rotText,
  },
  deaktiviert: {
    opacity: 0.55,
  },
});
