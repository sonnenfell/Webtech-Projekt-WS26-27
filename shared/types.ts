/** Gemeinsame Domain- und API-Typen für Frontend und Backend von PflegeRunde. */

export type Kategorie = 'haustier' | 'pflanze';

export type IntervallTyp = 'taeglich' | 'woechentlich' | 'benutzerdefiniert';

export interface IntervallConfig {
  typ: IntervallTyp;
  /** Uhrzeiten im 24h-Format "HH:MM" (1 bis 5 Einträge) */
  uhrzeiten: string[];
  /** Aktive Wochentage für "benutzerdefiniert" (0 = Mo ... 6 = So) */
  wochentage: number[];
  /** Fester Wochentag für "woechentlich" (0 = Mo ... 6 = So) */
  woechentag: number;
}

export interface PflegeEintrag {
  id: string;
  name: string;
  kategorie: Kategorie;
  standort: string;
  aufgabe: string;
  intervall: IntervallConfig;
  foto?: string;
  zuletztErledigtAm: string;
  zuletztErledigtVon: string;
  /** Optionaler Zeitstempel, falls eine bald fällige Aufgabe vorzeitig erledigt wurde */
  abgedecktBis?: string;
}

/** Öffentliche Benutzerdarstellung für API-Antworten (niemals mit Passwort oder Hash). */
export interface BenutzerOeffentlich {
  id: string;
  name: string;
  email: string;
}

export type MitgliedRolle = 'admin' | 'mitglied';

/** Für API-Antworten mit Name und E-Mail angereichertes Listenmitglied. */
export interface ListenMitgliedAntwort {
  userId: string;
  name: string;
  email: string;
  rolle: MitgliedRolle;
  beigetretenAm: string;
}

export interface Zugangscode {
  id: string;
  code: string;
  erstelltAm: string;
  erstelltVonName: string;
}

export interface CodeEinstellungen {
  /** Nach einmaliger Nutzung direkt ungültig machen */
  einmalig: boolean;
  /** Gültigkeit aller Codes auf 24 Stunden begrenzen */
  begrenztAuf24h: boolean;
}

/** Für API-Antworten angereicherte Pflegeliste ohne MongoDB-interne "_id". */
export interface PflegeListeAntwort {
  id: string;
  name: string;
  beschreibung?: string;
  mitglieder: ListenMitgliedAntwort[];
  codeEinstellungen: CodeEinstellungen;
  zugangscodes: Zugangscode[];
  eintraege: PflegeEintrag[];
}

export type AufgabenStatusTyp = 'im_plan' | 'bald_faellig' | 'faellig' | 'ueberfaellig';

export interface AufgabenStatus {
  typ: AufgabenStatusTyp;
  naechsterTermin: Date;
  intervallMs: number;
  verbleibendMs: number;
  ueberfaelligMs: number;
  /** Anteil von 0 bis 1, wie stark der Fortschrittsring gelb gefüllt ist (letzte 10 Std.) */
  gelbAnteil: number;
}

export type BildContentType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface BildUploadAntwort {
  id: string;
  url: string;
}

export interface AppKonfiguration {
  demoAktiv: boolean;
}
