/** Grundlegende Domain-Typen fuer Listen, Aufgaben, Benutzer und Zugangscodes. */

export type Kategorie = 'haustier' | 'pflanze';

export type IntervallTyp = 'taeglich' | 'woechentlich' | 'benutzerdefiniert';

export interface IntervallConfig {
  typ: IntervallTyp;
  /** Uhrzeiten im 24h-Format "HH:MM" (1 bis 5 Eintraege) */
  uhrzeiten: string[];
  /** Aktive Wochentage fuer "benutzerdefiniert" (0 = Mo ... 6 = So) */
  wochentage: number[];
  /** Fester Wochentag fuer "woechentlich" (0 = Mo ... 6 = So) */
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
  /** Optionaler Zeitstempel, falls eine bald faellige Aufgabe leicht vorzeitig erledigt wurde */
  abgedecktBis?: string;
}

export interface Benutzer {
  id: string;
  name: string;
  email: string;
}

export interface ListenMitglied {
  userId: string;
  name: string;
  email: string;
  rolle: 'admin' | 'mitglied';
  beigetretenAm: string;
}

export interface Zugangscode {
  id: string;
  code: string;
  erstelltAm: string;
  erstelltVonName: string;
}

export interface CodeEinstellungen {
  /** Nach einmaliger Nutzung direkt ungueltig machen */
  einmalig: boolean;
  /** Gueltigkeit aller Codes auf 24 Stunden begrenzen */
  begrenztAuf24h: boolean;
}

export interface PflegeListe {
  id: string;
  name: string;
  beschreibung?: string;
  mitglieder: ListenMitglied[];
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
  /** Anteil von 0 bis 1, wie stark der Fortschrittsring gelb gefuellt ist (letzte 10 Std.) */
  gelbAnteil: number;
}
