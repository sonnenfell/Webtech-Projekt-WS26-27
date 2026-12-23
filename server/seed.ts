import { hashPasswort } from './auth.ts';
import { formatiereUhrzeit, zuDeutschemWochentag } from '../shared/intervall.ts';
import type { PflegeStore } from './store.ts';
import type { BenutzerDokument, PflegeListeDokument } from './types.ts';

export const DEMO_PASSWORT = 'Pflege123!';

/** Prüft anhand von SEED_DEMO (oder NODE_ENV), ob Demo-Konten bei leerer DB angelegt und im Login angeboten werden sollen. */
export function sollDemoSeeden(env: Record<string, string | undefined> = process.env): boolean {
  const explizit = env.SEED_DEMO?.trim().toLowerCase();
  if (explizit === 'true' || explizit === '1') return true;
  if (explizit === 'false' || explizit === '0') return false;
  return env.NODE_ENV !== 'production';
}

const DEMO_BENUTZER_VORLAGEN = [
  { id: 'user-max', name: 'Max', email: 'max@wg-koblenz.de' },
  { id: 'user-lisa', name: 'Lisa', email: 'lisa@wg-koblenz.de' },
  { id: 'user-tom', name: 'Tom', email: 'tom@buero-koblenz.de' },
  { id: 'user-petra', name: 'Petra', email: 'petra@nachbarschaft.de' },
] as const;

function uhrzeitRelativ(jetzt: Date, stundenOffset: number): { zeit: string; datum: Date } {
  const ziel = new Date(jetzt.getTime() + stundenOffset * 60 * 60 * 1000);
  // Auf volle 15 Minuten runden, damit die Beispiel-Uhrzeiten natürlich aussehen
  const gerundetMin = Math.round(ziel.getMinutes() / 15) * 15;
  const bereinigt = new Date(
    ziel.getFullYear(),
    ziel.getMonth(),
    ziel.getDate(),
    ziel.getHours(),
    gerundetMin,
    0,
    0,
  );
  return {
    zeit: formatiereUhrzeit(bereinigt.getHours(), bereinigt.getMinutes()),
    datum: bereinigt,
  };
}

/** Erstellt die 4 Demo-Benutzerkonten mit gehashtem Demo-Passwort. */
export async function erzeugeBeispielBenutzer(jetzt: Date = new Date()): Promise<BenutzerDokument[]> {
  const erstelltAm = jetzt.toISOString();
  return Promise.all(
    DEMO_BENUTZER_VORLAGEN.map(async (vorlage) => ({
      id: vorlage.id,
      name: vorlage.name,
      nameNormalisiert: vorlage.name.trim().toLowerCase(),
      email: vorlage.email,
      passwortHash: await hashPasswort(DEMO_PASSWORT),
      erstelltAm,
    })),
  );
}

/**
 * Erstellt die 3 realistischen Beispiellisten mit dynamisch relativ zu `jetzt` berechneten Zeitstempeln,
 * sodass alle Statusfarben (Grün, Gelb-Verlauf, Gelb fällig, Rot überfällig) sichtbar sind.
 */
export function erzeugeBeispielListen(jetzt: Date = new Date()): PflegeListeDokument[] {
  const stdMs = 60 * 60 * 1000;
  const tagMs = 24 * stdMs;

  // Katze Minka: zweimal täglich, vor etwa 2 Stunden gefüttert; der nächste Termin liegt über 10 Stunden entfernt (grün)
  const katzeVorher = uhrzeitRelativ(jetzt, -2);
  const katzeNaechste = uhrzeitRelativ(jetzt, 12);
  const katzeZeiten =
    katzeVorher.zeit === katzeNaechste.zeit
      ? [katzeVorher.zeit, uhrzeitRelativ(jetzt, 11).zeit]
      : [katzeVorher.zeit, katzeNaechste.zeit];

  // Balkon-Tomaten: einmal täglich, in etwa 3,5 Stunden fällig (Ring teilweise gelb)
  const tomatenNaechste = uhrzeitRelativ(jetzt, 3.5);
  const tomatenZuletzt = new Date(tomatenNaechste.datum.getTime() - tagMs + 10 * 60 * 1000);

  // Goldfisch Bubbles: einmal täglich, seit etwa 1 Stunde fällig (noch unter 15 % von 24 Stunden, daher gelber Button)
  const fischFaellig = uhrzeitRelativ(jetzt, -1);
  const fischZuletzt = new Date(fischFaellig.datum.getTime() - tagMs);

  // Monstera: wöchentlich, seit 2 Tagen über dem Termin (mehr als 15 % einer Woche, daher roter Button)
  const monsteraVor2Tagen = new Date(jetzt.getTime() - 2 * tagMs);
  const monsteraSlot = uhrzeitRelativ(monsteraVor2Tagen, 0);
  const monsteraZuletzt = new Date(monsteraSlot.datum.getTime() - 7 * tagMs);

  // Kräuterbeet: benutzerdefiniert an ausgewählten Wochentagen, in etwa 6,5 Stunden fällig
  const kraeuterNaechste = uhrzeitRelativ(jetzt, 6.5);
  const naechsterTagIndex = zuDeutschemWochentag(kraeuterNaechste.datum);
  const kraeuterTage = Array.from(new Set([0, 2, 4, 6, naechsterTagIndex])).sort((a, b) => a - b);
  const kraeuterZuletzt = new Date(kraeuterNaechste.datum.getTime() - 20 * stdMs);

  // Referenzzeiten für die Büro-Liste
  const bueroMorgen = uhrzeitRelativ(jetzt, 2);
  const bueroVor2h = new Date(jetzt.getTime() - 2 * stdMs);

  return [
    {
      id: 'liste-wg-haushalt',
      name: 'WG-Haushalt',
      beschreibung: 'Gemeinsame Wohnung in Koblenz mit Pflanzen und Haustieren.',
      mitglieder: [
        { userId: 'user-max', rolle: 'admin', beigetretenAm: new Date(jetzt.getTime() - 30 * tagMs).toISOString() },
        { userId: 'user-lisa', rolle: 'mitglied', beigetretenAm: new Date(jetzt.getTime() - 28 * tagMs).toISOString() },
      ],
      codeEinstellungen: {
        einmalig: false,
        begrenztAuf24h: true,
      },
      zugangscodes: [
        {
          id: 'code-wg-1',
          code: 'WG-4K9M',
          erstelltAm: new Date(jetzt.getTime() - 2 * stdMs).toISOString(),
          erstelltVonName: 'Max',
        },
      ],
      eintraege: [
        {
          id: 'eintrag-katze',
          name: 'Katze Minka',
          kategorie: 'haustier',
          standort: 'Küche (Futterplatz am Fenster)',
          aufgabe: '1 Dose Nassfutter und frisches Wasser',
          intervall: {
            typ: 'taeglich',
            uhrzeiten: katzeZeiten,
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: zuDeutschemWochentag(jetzt),
          },
          foto: '/images/katze-futterplatz.webp',
          zuletztErledigtAm: new Date(katzeVorher.datum.getTime() + 10 * 60 * 1000).toISOString(),
          zuletztErledigtVon: 'Max',
        },
        {
          id: 'eintrag-monstera',
          name: 'Monstera Deliciosa',
          kategorie: 'pflanze',
          standort: 'Wohnzimmer (Fenster links)',
          aufgabe: 'Kräftig gießen und Staub von den Blättern wischen',
          intervall: {
            typ: 'woechentlich',
            uhrzeiten: [monsteraSlot.zeit],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: zuDeutschemWochentag(monsteraSlot.datum),
          },
          foto: '/images/monstera-fensterbank.webp',
          zuletztErledigtAm: monsteraZuletzt.toISOString(),
          zuletztErledigtVon: 'Lisa',
        },
        {
          id: 'eintrag-tomaten',
          name: 'Balkon-Tomaten',
          kategorie: 'pflanze',
          standort: 'Balkon Südseite',
          aufgabe: 'Mit abgestandenem Wasser gleichmäßig gießen',
          intervall: {
            typ: 'taeglich',
            uhrzeiten: [tomatenNaechste.zeit],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: zuDeutschemWochentag(jetzt),
          },
          foto: '/images/balkon-tomaten.webp',
          zuletztErledigtAm: tomatenZuletzt.toISOString(),
          zuletztErledigtVon: 'Max',
        },
        {
          id: 'eintrag-goldfisch',
          name: 'Goldfisch Bubbles',
          kategorie: 'haustier',
          standort: 'Flur (Sideboard am Eingang)',
          aufgabe: '1 kleine Prise Flockenfutter geben',
          intervall: {
            typ: 'taeglich',
            uhrzeiten: [fischFaellig.zeit],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: zuDeutschemWochentag(jetzt),
          },
          zuletztErledigtAm: fischZuletzt.toISOString(),
          zuletztErledigtVon: 'Max',
        },
        {
          id: 'eintrag-kraeuter',
          name: 'Kräuterbeet (Basilikum & Minze)',
          kategorie: 'pflanze',
          standort: 'Küchenfensterbank',
          aufgabe: 'Erde prüfen und bei Trockenheit leicht gießen',
          intervall: {
            typ: 'benutzerdefiniert',
            uhrzeiten: [kraeuterNaechste.zeit],
            wochentage: kraeuterTage,
            woechentag: naechsterTagIndex,
          },
          zuletztErledigtAm: kraeuterZuletzt.toISOString(),
          zuletztErledigtVon: 'Lisa',
        },
      ],
    },
    {
      id: 'liste-buero',
      name: 'Büro-Pflanzen (Etage 2)',
      beschreibung: 'Pflegeplan für Empfang, Konferenzraum und Teeküche (Mo bis Fr).',
      mitglieder: [
        { userId: 'user-tom', rolle: 'admin', beigetretenAm: new Date(jetzt.getTime() - 40 * tagMs).toISOString() },
        { userId: 'user-max', rolle: 'mitglied', beigetretenAm: new Date(jetzt.getTime() - 14 * tagMs).toISOString() },
      ],
      codeEinstellungen: {
        einmalig: true,
        begrenztAuf24h: false,
      },
      zugangscodes: [
        {
          id: 'code-buero-1',
          code: 'BUERO-7X2P',
          erstelltAm: new Date(jetzt.getTime() - 5 * tagMs).toISOString(),
          erstelltVonName: 'Tom',
        },
      ],
      eintraege: [
        {
          id: 'eintrag-ficus',
          name: 'Ficus Benjamini',
          kategorie: 'pflanze',
          standort: 'Empfangsbereich links',
          aufgabe: '500 ml gießen und Topf leicht drehen',
          intervall: {
            typ: 'benutzerdefiniert',
            uhrzeiten: [bueroMorgen.zeit],
            wochentage: [0, 2, 4],
            woechentag: 0,
          },
          zuletztErledigtAm: new Date(jetzt.getTime() - 2 * tagMs).toISOString(),
          zuletztErledigtVon: 'Tom',
        },
        {
          id: 'eintrag-aquarium',
          name: 'Büro-Aquarium',
          kategorie: 'haustier',
          standort: 'Konferenzraum Nord',
          aufgabe: 'Fischfutter geben und Filtertemperatur prüfen',
          intervall: {
            typ: 'benutzerdefiniert',
            uhrzeiten: ['08:30', '16:30'],
            wochentage: [0, 1, 2, 3, 4],
            woechentag: 0,
          },
          zuletztErledigtAm: bueroVor2h.toISOString(),
          zuletztErledigtVon: 'Max',
        },
        {
          id: 'eintrag-kaffee-basilikum',
          name: 'Teeküchen-Sukkulenten',
          kategorie: 'pflanze',
          standort: 'Teeküche Fensterbrett',
          aufgabe: 'Nur wenig gießen, Substrat muss trocken sein',
          intervall: {
            typ: 'woechentlich',
            uhrzeiten: ['10:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 2,
          },
          zuletztErledigtAm: new Date(jetzt.getTime() - 4 * tagMs).toISOString(),
          zuletztErledigtVon: 'Tom',
        },
      ],
    },
    {
      id: 'liste-weber',
      name: 'Urlaubsvertretung (Familie Weber)',
      beschreibung: 'Nachbarschaftshilfe während des Urlaubs.',
      mitglieder: [
        { userId: 'user-petra', rolle: 'admin', beigetretenAm: new Date(jetzt.getTime() - 10 * tagMs).toISOString() },
        { userId: 'user-tom', rolle: 'mitglied', beigetretenAm: new Date(jetzt.getTime() - 3 * tagMs).toISOString() },
      ],
      codeEinstellungen: {
        einmalig: false,
        begrenztAuf24h: false,
      },
      zugangscodes: [
        {
          id: 'code-weber-1',
          code: 'WEBER-24',
          erstelltAm: new Date(jetzt.getTime() - 1 * tagMs).toISOString(),
          erstelltVonName: 'Petra',
        },
      ],
      eintraege: [
        {
          id: 'eintrag-bello',
          name: 'Hund Bello',
          kategorie: 'haustier',
          standort: 'Hausflur und Garten',
          aufgabe: 'Trockenfutter abwiegen und 30 Min. spazieren gehen',
          intervall: {
            typ: 'taeglich',
            uhrzeiten: ['07:30', '13:00', '19:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 0,
          },
          zuletztErledigtAm: new Date(jetzt.getTime() - 3 * stdMs).toISOString(),
          zuletztErledigtVon: 'Petra',
        },
        {
          id: 'eintrag-voegel',
          name: 'Wellensittiche Kiwi & Coco',
          kategorie: 'haustier',
          standort: 'Wohnzimmer-Ecke',
          aufgabe: 'Trinkwasser wechseln und Körnernapf auffüllen',
          intervall: {
            typ: 'taeglich',
            uhrzeiten: ['09:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 0,
          },
          zuletztErledigtAm: new Date(jetzt.getTime() - 22 * stdMs).toISOString(),
          zuletztErledigtVon: 'Tom',
        },
      ],
    },
  ];
}

function istDuplikatFehler(fehler: unknown): boolean {
  return (
    typeof fehler === 'object' &&
    fehler !== null &&
    'code' in fehler &&
    (fehler as { code?: unknown }).code === 11000
  );
}

/** Legt die Demo-Benutzer und Beispiellisten nur an, wenn beide Collections leer sind. */
export async function seedWennLeer(store: PflegeStore, jetzt: Date = new Date()): Promise<boolean> {
  const [anzahlBenutzer, anzahlListen] = await Promise.all([
    store.zaehleBenutzer(),
    store.zaehleListen(),
  ]);

  if (anzahlBenutzer > 0 || anzahlListen > 0) {
    return false;
  }

  let etwasAngelegt = false;

  const benutzer = await erzeugeBeispielBenutzer(jetzt);
  for (const konto of benutzer) {
    try {
      await store.erstelleBenutzer(konto);
      etwasAngelegt = true;
    } catch (fehler) {
      if (!istDuplikatFehler(fehler)) throw fehler;
    }
  }

  const listen = erzeugeBeispielListen(jetzt);
  for (const liste of listen) {
    try {
      await store.erstelleListe(liste);
      etwasAngelegt = true;
    } catch (fehler) {
      if (!istDuplikatFehler(fehler)) throw fehler;
    }
  }

  return etwasAngelegt;
}
