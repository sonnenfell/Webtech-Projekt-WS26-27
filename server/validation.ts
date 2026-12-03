import { ALLE_WOCHENTAGE } from './intervall.ts';
import type { CodeEinstellungen, IntervallConfig, IntervallTyp, Kategorie } from './types.ts';

export type ValidierungsErgebnis<T> =
  | { ok: true; wert: T }
  | { ok: false; fehler: string };

export interface RegistrierungInput {
  name: string;
  email: string;
  passwort: string;
}

export interface LoginInput {
  kennung: string;
  passwort: string;
}

export interface NeueListeInput {
  name: string;
  beschreibung?: string;
  codeEinstellungen: CodeEinstellungen;
}

export interface ListeUpdateInput {
  name?: string;
  beschreibung?: string | null;
  codeEinstellungen?: CodeEinstellungen;
}

export interface EintragInput {
  name: string;
  kategorie: Kategorie;
  standort: string;
  aufgabe: string;
  intervall: IntervallConfig;
  foto?: string | null;
  zuletztErledigtAm?: string;
  zuletztErledigtVon?: string;
  abgedecktBis?: string | null;
}

const ID_MUSTER = /^[a-zA-Z0-9_-]{1,100}$/;
const EMAIL_MUSTER = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UHRZEIT_MUSTER = /^([01]\d|2[0-3]):[0-5]\d$/;
const RELATIVER_BILD_PFAD = /^\/images\/[a-zA-Z0-9._-]+$/;
const DATA_URL_BILD_MUSTER = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_FOTO_LAENGE = 1_500_000;

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === 'object' && wert !== null && !Array.isArray(wert);
}

/** Validiert Pfad- und ID-Parameter gegen leere Werte, Überlänge und unzulässige Zeichen. */
export function validiereIdParameter(wert: unknown, bezeichnung = 'ID'): ValidierungsErgebnis<string> {
  if (typeof wert !== 'string') {
    return { ok: false, fehler: `${bezeichnung} muss eine Zeichenkette sein.` };
  }
  const bereinigt = wert.trim();
  if (bereinigt.length === 0 || bereinigt.length > 100 || !ID_MUSTER.test(bereinigt)) {
    return { ok: false, fehler: `Ungültige ${bezeichnung}.` };
  }
  return { ok: true, wert: bereinigt };
}

/** Validiert Daten für die Registrierung eines neuen Benutzerkontos. */
export function validiereRegistrierung(body: unknown): ValidierungsErgebnis<RegistrierungInput> {
  if (!istObjekt(body)) {
    return { ok: false, fehler: 'Ungültiger Anfragekörper.' };
  }

  if (typeof body.name !== 'string') {
    return { ok: false, fehler: 'Bitte gib einen Namen ein.' };
  }
  const name = body.name.trim();
  if (name.length < 1 || name.length > 80) {
    return { ok: false, fehler: 'Der Name muss zwischen 1 und 80 Zeichen lang sein.' };
  }

  if (typeof body.email !== 'string') {
    return { ok: false, fehler: 'Bitte gib eine gültige E-Mail-Adresse ein.' };
  }
  const email = body.email.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_MUSTER.test(email)) {
    return { ok: false, fehler: 'Bitte gib eine gültige E-Mail-Adresse ein.' };
  }

  if (typeof body.passwort !== 'string' || body.passwort.length < 6 || body.passwort.length > 128) {
    return { ok: false, fehler: 'Das Passwort muss zwischen 6 und 128 Zeichen lang sein.' };
  }

  return { ok: true, wert: { name, email, passwort: body.passwort } };
}

/** Validiert Anmeldedaten (akzeptiert kennung oder email als Fallback). */
export function validiereLogin(body: unknown): ValidierungsErgebnis<LoginInput> {
  if (!istObjekt(body)) {
    return { ok: false, fehler: 'Ungültiger Anfragekörper.' };
  }

  const rohKennung = body.kennung !== undefined ? body.kennung : body.email;
  if (typeof rohKennung !== 'string') {
    return { ok: false, fehler: 'Bitte gib deinen Namen oder deine E-Mail-Adresse ein.' };
  }
  const kennung = rohKennung.trim();
  if (kennung.length === 0 || kennung.length > 254) {
    return { ok: false, fehler: 'Bitte gib deinen Namen oder deine E-Mail-Adresse ein.' };
  }

  if (typeof body.passwort !== 'string' || body.passwort.length === 0 || body.passwort.length > 128) {
    return { ok: false, fehler: 'Bitte gib dein Passwort ein.' };
  }

  return { ok: true, wert: { kennung, passwort: body.passwort } };
}

function validiereCodeEinstellungen(raw: unknown): ValidierungsErgebnis<CodeEinstellungen> {
  if (!istObjekt(raw)) {
    return { ok: false, fehler: 'codeEinstellungen muss ein Objekt sein.' };
  }
  if (typeof raw.einmalig !== 'boolean' || typeof raw.begrenztAuf24h !== 'boolean') {
    return { ok: false, fehler: 'codeEinstellungen erfordert die Wahrheitswerte einmalig und begrenztAuf24h.' };
  }
  return {
    ok: true,
    wert: {
      einmalig: raw.einmalig,
      begrenztAuf24h: raw.begrenztAuf24h,
    },
  };
}

/** Validiert die Eingaben zum Erstellen einer neuen Pflegeliste. */
export function validiereNeueListe(body: unknown): ValidierungsErgebnis<NeueListeInput> {
  if (!istObjekt(body)) {
    return { ok: false, fehler: 'Ungültiger Anfragekörper.' };
  }

  if (typeof body.name !== 'string') {
    return { ok: false, fehler: 'Bitte gib einen Listennamen ein.' };
  }
  const name = body.name.trim();
  if (name.length < 1 || name.length > 80) {
    return { ok: false, fehler: 'Der Listenname muss zwischen 1 und 80 Zeichen lang sein.' };
  }

  let beschreibung: string | undefined;
  if (body.beschreibung !== undefined && body.beschreibung !== null) {
    if (typeof body.beschreibung !== 'string') {
      return { ok: false, fehler: 'Die Beschreibung muss eine Zeichenkette sein.' };
    }
    const bereinigt = body.beschreibung.trim();
    if (bereinigt.length > 300) {
      return { ok: false, fehler: 'Die Beschreibung darf höchstens 300 Zeichen lang sein.' };
    }
    if (bereinigt.length > 0) {
      beschreibung = bereinigt;
    }
  }

  let codeEinstellungen: CodeEinstellungen = { einmalig: false, begrenztAuf24h: true };
  if (body.codeEinstellungen !== undefined) {
    const geprueft = validiereCodeEinstellungen(body.codeEinstellungen);
    if (!geprueft.ok) return geprueft;
    codeEinstellungen = geprueft.wert;
  }

  return { ok: true, wert: { name, beschreibung, codeEinstellungen } };
}

/** Validiert Teilaktualisierungen (PATCH) einer bestehenden Pflegeliste. */
export function validiereListeUpdate(body: unknown): ValidierungsErgebnis<ListeUpdateInput> {
  if (!istObjekt(body)) {
    return { ok: false, fehler: 'Ungültiger Anfragekörper.' };
  }

  const update: ListeUpdateInput = {};
  let hatAenderung = false;

  if (body.name !== undefined) {
    if (typeof body.name !== 'string') {
      return { ok: false, fehler: 'Der Listenname muss eine Zeichenkette sein.' };
    }
    const name = body.name.trim();
    if (name.length < 1 || name.length > 80) {
      return { ok: false, fehler: 'Der Listenname muss zwischen 1 und 80 Zeichen lang sein.' };
    }
    update.name = name;
    hatAenderung = true;
  }

  if (body.beschreibung !== undefined) {
    if (body.beschreibung === null) {
      update.beschreibung = null;
      hatAenderung = true;
    } else if (typeof body.beschreibung === 'string') {
      const bereinigt = body.beschreibung.trim();
      if (bereinigt.length > 300) {
        return { ok: false, fehler: 'Die Beschreibung darf höchstens 300 Zeichen lang sein.' };
      }
      update.beschreibung = bereinigt.length > 0 ? bereinigt : null;
      hatAenderung = true;
    } else {
      return { ok: false, fehler: 'Die Beschreibung muss eine Zeichenkette sein.' };
    }
  }

  if (body.codeEinstellungen !== undefined) {
    const geprueft = validiereCodeEinstellungen(body.codeEinstellungen);
    if (!geprueft.ok) return geprueft;
    update.codeEinstellungen = geprueft.wert;
    hatAenderung = true;
  }

  if (!hatAenderung) {
    return { ok: false, fehler: 'Mindestens ein Feld zum Aktualisieren muss angegeben werden.' };
  }

  return { ok: true, wert: update };
}

/** Prüft Intervalltyp, 1–5 Uhrzeiten im Format HH:MM sowie die je nach Typ erforderlichen Wochentage. */
function validiereIntervall(raw: unknown): ValidierungsErgebnis<IntervallConfig> {
  if (!istObjekt(raw)) {
    return { ok: false, fehler: 'Bitte gib ein gültiges Intervall an.' };
  }

  const erlaubteTypen: IntervallTyp[] = ['taeglich', 'woechentlich', 'benutzerdefiniert'];
  if (typeof raw.typ !== 'string' || !erlaubteTypen.includes(raw.typ as IntervallTyp)) {
    return { ok: false, fehler: 'Ungültiger Intervalltyp.' };
  }
  const typ = raw.typ as IntervallTyp;

  if (!Array.isArray(raw.uhrzeiten) || raw.uhrzeiten.length < 1 || raw.uhrzeiten.length > 5) {
    return { ok: false, fehler: 'Es müssen zwischen 1 und 5 Uhrzeiten angegeben werden.' };
  }
  const uhrzeitenSet = new Set<string>();
  for (const eintrag of raw.uhrzeiten) {
    if (typeof eintrag !== 'string') {
      return { ok: false, fehler: 'Jede Uhrzeit muss im Format HH:MM angegeben werden.' };
    }
    const zeit = eintrag.trim();
    if (!UHRZEIT_MUSTER.test(zeit)) {
      return { ok: false, fehler: `Ungültige Uhrzeit: "${zeit}". Erwartet wird das Format HH:MM.` };
    }
    uhrzeitenSet.add(zeit);
  }
  const uhrzeiten = Array.from(uhrzeitenSet).sort();

  let wochentage = [...ALLE_WOCHENTAGE];
  if (raw.wochentage !== undefined) {
    if (!Array.isArray(raw.wochentage)) {
      return { ok: false, fehler: 'wochentage muss eine Liste von Zahlen zwischen 0 und 6 sein.' };
    }
    const tageSet = new Set<number>();
    for (const tag of raw.wochentage) {
      if (typeof tag !== 'number' || !Number.isInteger(tag) || tag < 0 || tag > 6) {
        return { ok: false, fehler: 'Wochentage müssen ganze Zahlen zwischen 0 (Mo) und 6 (So) sein.' };
      }
      tageSet.add(tag);
    }
    wochentage = Array.from(tageSet).sort((a, b) => a - b);
  }

  if (typ === 'benutzerdefiniert' && (!Array.isArray(raw.wochentage) || wochentage.length === 0)) {
    return { ok: false, fehler: 'Für ein benutzerdefiniertes Intervall muss mindestens ein Wochentag gewählt sein.' };
  }

  let woechentag = 0;
  if (raw.woechentag !== undefined) {
    if (
      typeof raw.woechentag !== 'number' ||
      !Number.isInteger(raw.woechentag) ||
      raw.woechentag < 0 ||
      raw.woechentag > 6
    ) {
      return { ok: false, fehler: 'woechentag muss eine ganze Zahl zwischen 0 (Mo) und 6 (So) sein.' };
    }
    woechentag = raw.woechentag;
  } else if (typ === 'woechentlich') {
    return { ok: false, fehler: 'Für ein wöchentliches Intervall muss ein gültiger Wochentag (0 bis 6) angegeben werden.' };
  }

  return {
    ok: true,
    wert: {
      typ,
      uhrzeiten,
      wochentage,
      woechentag,
    },
  };
}

/**
 * Erlaubt ausschließlich lokale /images/-Pfade (ohne ".." gegen Path-Traversal) sowie
 * Base64-Data-URLs für JPEG, PNG oder WebP (kein SVG oder javascript:-Schema gegen XSS).
 */
function validiereFoto(raw: unknown): ValidierungsErgebnis<string | null | undefined> {
  if (raw === undefined) {
    return { ok: true, wert: undefined };
  }
  if (raw === null || raw === '') {
    return { ok: true, wert: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, fehler: 'Das Foto muss eine gültige Bild-URL oder Data-URL sein.' };
  }
  const wert = raw.trim();
  if (wert.length === 0) {
    return { ok: true, wert: null };
  }
  if (wert.length > MAX_FOTO_LAENGE) {
    return { ok: false, fehler: 'Das Foto überschreitet die maximale Größe von 1,5 MB.' };
  }
  if (RELATIVER_BILD_PFAD.test(wert) && !wert.includes('..')) {
    return { ok: true, wert };
  }
  if (DATA_URL_BILD_MUSTER.test(wert)) {
    return { ok: true, wert };
  }
  return {
    ok: false,
    fehler: 'Ungültiges Bildformat. Erlaubt sind lokale /images/-Pfade sowie JPEG-, PNG- oder WebP-Bilder.',
  };
}

function validiereIsoDatum(raw: unknown, feldname: string): ValidierungsErgebnis<string> {
  if (typeof raw !== 'string') {
    return { ok: false, fehler: `${feldname} muss ein gültiges ISO-Datum sein.` };
  }
  const bereinigt = raw.trim();
  if (bereinigt.length === 0 || bereinigt.length > 64) {
    return { ok: false, fehler: `${feldname} muss ein gültiges ISO-Datum sein.` };
  }
  const ms = Date.parse(bereinigt);
  if (!Number.isFinite(ms)) {
    return { ok: false, fehler: `${feldname} enthält kein gültiges Datum.` };
  }
  return { ok: true, wert: new Date(ms).toISOString() };
}

/** Validiert die Eingabedaten zum Anlegen oder Aktualisieren eines Pflegeeintrags. */
export function validiereEintragInput(body: unknown): ValidierungsErgebnis<EintragInput> {
  if (!istObjekt(body)) {
    return { ok: false, fehler: 'Ungültiger Anfragekörper.' };
  }

  if (typeof body.name !== 'string') {
    return { ok: false, fehler: 'Bitte gib einen Namen für den Eintrag ein.' };
  }
  const name = body.name.trim();
  if (name.length < 1 || name.length > 100) {
    return { ok: false, fehler: 'Der Name muss zwischen 1 und 100 Zeichen lang sein.' };
  }

  if (body.kategorie !== 'haustier' && body.kategorie !== 'pflanze') {
    return { ok: false, fehler: 'Die Kategorie muss "haustier" oder "pflanze" sein.' };
  }
  const kategorie: Kategorie = body.kategorie;

  if (typeof body.standort !== 'string') {
    return { ok: false, fehler: 'Bitte gib einen Standort an.' };
  }
  const standort = body.standort.trim();
  if (standort.length < 1 || standort.length > 100) {
    return { ok: false, fehler: 'Der Standort muss zwischen 1 und 100 Zeichen lang sein.' };
  }

  if (typeof body.aufgabe !== 'string') {
    return { ok: false, fehler: 'Bitte beschreibe die Pflegeaufgabe.' };
  }
  const aufgabe = body.aufgabe.trim();
  if (aufgabe.length < 1 || aufgabe.length > 500) {
    return { ok: false, fehler: 'Die Aufgabe muss zwischen 1 und 500 Zeichen lang sein.' };
  }

  const intervallErgebnis = validiereIntervall(body.intervall);
  if (!intervallErgebnis.ok) return intervallErgebnis;

  const fotoErgebnis = validiereFoto(body.foto);
  if (!fotoErgebnis.ok) return fotoErgebnis;

  let zuletztErledigtAm: string | undefined;
  if (body.zuletztErledigtAm !== undefined) {
    const datumErgebnis = validiereIsoDatum(body.zuletztErledigtAm, 'zuletztErledigtAm');
    if (!datumErgebnis.ok) return datumErgebnis;
    zuletztErledigtAm = datumErgebnis.wert;
  }

  let zuletztErledigtVon: string | undefined;
  if (body.zuletztErledigtVon !== undefined) {
    if (typeof body.zuletztErledigtVon !== 'string') {
      return { ok: false, fehler: 'zuletztErledigtVon muss eine Zeichenkette sein.' };
    }
    const von = body.zuletztErledigtVon.trim();
    if (von.length < 1 || von.length > 80) {
      return { ok: false, fehler: 'zuletztErledigtVon muss zwischen 1 und 80 Zeichen lang sein.' };
    }
    zuletztErledigtVon = von;
  }

  let abgedecktBis: string | null | undefined;
  if (body.abgedecktBis !== undefined) {
    if (body.abgedecktBis === null || body.abgedecktBis === '') {
      abgedecktBis = null;
    } else {
      const abgedecktErgebnis = validiereIsoDatum(body.abgedecktBis, 'abgedecktBis');
      if (!abgedecktErgebnis.ok) return abgedecktErgebnis;
      abgedecktBis = abgedecktErgebnis.wert;
    }
  }

  return {
    ok: true,
    wert: {
      name,
      kategorie,
      standort,
      aufgabe,
      intervall: intervallErgebnis.wert,
      foto: fotoErgebnis.wert,
      zuletztErledigtAm,
      zuletztErledigtVon,
      abgedecktBis,
    },
  };
}

/** Validiert die Zugangscode-Eingabe für den Beitritt zu einer Liste. */
export function validiereBeitrittCode(body: unknown): ValidierungsErgebnis<string> {
  if (!istObjekt(body)) {
    return { ok: false, fehler: 'Ungültiger Anfragekörper.' };
  }
  if (typeof body.code !== 'string') {
    return { ok: false, fehler: 'Bitte gib einen Zugangscode ein.' };
  }
  const bereinigt = body.code.trim();
  if (bereinigt.length === 0 || bereinigt.length > 50) {
    return { ok: false, fehler: 'Bitte gib einen gültigen Zugangscode ein.' };
  }
  return { ok: true, wert: bereinigt };
}
