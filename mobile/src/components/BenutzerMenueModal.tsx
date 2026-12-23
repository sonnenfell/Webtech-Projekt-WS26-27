/** Schlankes Nutzermenü als Modal zum Listenwechsel, Anlegen/Beitreten und Abmelden. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Benutzer, PflegeListe } from '../domain/types';
import { abstand, radien, useFarben, useThemenStyles } from '../theme';
import type { FarbPalette } from '../theme';

interface BenutzerMenueModalProps {
  sichtbar: boolean;
  benutzer: Benutzer;
  listen: PflegeListe[];
  aktiveListeId: string;
  onSchliessen: () => void;
  onListeWaehlen: (listeId: string) => void;
  onNeueListe: () => void;
  onListeBeitreten: () => void;
  onAbmelden: () => void;
}

export function BenutzerMenueModal({
  sichtbar,
  benutzer,
  listen,
  aktiveListeId,
  onSchliessen,
  onListeWaehlen,
  onNeueListe,
  onListeBeitreten,
  onAbmelden,
}: BenutzerMenueModalProps) {
  const farben = useFarben();
  const styles = useThemenStyles(erstelleStyles);

  return (
    <Modal visible={sichtbar} transparent animationType="fade" onRequestClose={onSchliessen}>
      <Pressable style={styles.hintergrund} onPress={onSchliessen}>
        <Pressable style={styles.blatt} onPress={(event) => event.stopPropagation()}>
          <View style={styles.kopf}>
            <View>
              <Text style={styles.name}>{benutzer.name}</Text>
              <Text style={styles.email}>{benutzer.email}</Text>
            </View>
            <Pressable
              onPress={onSchliessen}
              accessibilityRole="button"
              accessibilityLabel="Menü schließen"
              style={styles.schliessenKnopf}
            >
              <MaterialCommunityIcons name="close" size={22} color={farben.textHaupt} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll}>
            {listen.length > 0 && (
              <View style={styles.gruppe}>
                <Text style={styles.gruppenTitel}>Zwischen Listen wechseln</Text>
                {listen.map((liste) => {
                  const aktiv = liste.id === aktiveListeId;
                  return (
                    <Pressable
                      key={liste.id}
                      onPress={() => {
                        onListeWaehlen(liste.id);
                        onSchliessen();
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: aktiv }}
                      style={[styles.eintrag, aktiv && styles.eintragAktiv]}
                    >
                      <Text style={[styles.eintragText, aktiv && styles.eintragTextAktiv]}>
                        {liste.name}
                      </Text>
                      {aktiv && (
                        <MaterialCommunityIcons name="check" size={18} color={farben.gruenText} />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View style={styles.gruppe}>
              <Text style={styles.gruppenTitel}>Liste hinzufügen</Text>
              <Pressable
                onPress={() => {
                  onSchliessen();
                  onNeueListe();
                }}
                accessibilityRole="button"
                style={styles.eintrag}
              >
                <View style={styles.iconText}>
                  <MaterialCommunityIcons name="plus-circle-outline" size={20} color={farben.gruenText} />
                  <Text style={styles.eintragText}>Neue Liste erstellen</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => {
                  onSchliessen();
                  onListeBeitreten();
                }}
                accessibilityRole="button"
                style={styles.eintrag}
              >
                <View style={styles.iconText}>
                  <MaterialCommunityIcons name="key-outline" size={20} color={farben.gruenText} />
                  <Text style={styles.eintragText}>Einer Liste beitreten</Text>
                </View>
              </Pressable>
            </View>

            <View style={styles.trenner} />

            <Pressable
              onPress={() => {
                onSchliessen();
                onAbmelden();
              }}
              accessibilityRole="button"
              style={styles.abmeldenKnopf}
            >
              <MaterialCommunityIcons name="logout" size={20} color={farben.rotText} />
              <Text style={styles.abmeldenText}>Abmelden</Text>
            </Pressable>
          </ScrollView>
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
    justifyContent: 'flex-end',
  },
  blatt: {
    backgroundColor: farben.bgKarte,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: abstand.xl,
    maxHeight: '80%',
    gap: abstand.md,
  },
  kopf: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: farben.rahmen,
    paddingBottom: abstand.md,
  },
  name: {
    fontSize: 18,
    fontWeight: '700',
    color: farben.textHaupt,
  },
  email: {
    fontSize: 14,
    color: farben.textSekundaer,
  },
  schliessenKnopf: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: radien.pill,
    backgroundColor: farben.bgSekundaer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
  },
  gruppe: {
    marginBottom: abstand.md,
    gap: 6,
  },
  gruppenTitel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: farben.textSekundaer,
    marginBottom: 2,
  },
  eintrag: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radien.eingabe,
    backgroundColor: farben.bgSeite,
  },
  eintragAktiv: {
    backgroundColor: farben.gruenFlaeche,
    borderWidth: 1.5,
    borderColor: farben.primaer,
  },
  iconText: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: abstand.sm,
  },
  eintragText: {
    fontSize: 16,
    fontWeight: '600',
    color: farben.textHaupt,
  },
  eintragTextAktiv: {
    color: farben.gruenText,
    fontWeight: '700',
  },
  trenner: {
    height: 1,
    backgroundColor: farben.rahmen,
    marginVertical: abstand.sm,
  },
  abmeldenKnopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: abstand.sm,
    minHeight: 48,
    borderRadius: radien.knopf,
    borderWidth: 1.5,
    borderColor: farben.rotRahmen,
    backgroundColor: farben.rotFlaeche,
    marginBottom: abstand.sm,
  },
  abmeldenText: {
    fontSize: 16,
    fontWeight: '700',
    color: farben.rotText,
  },
});
