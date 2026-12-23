/** Domain- und API-Typen für die mobile App (lokale Kopie von shared/types.ts für Expo/Metro). */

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

export interface Benutzer {
  id: string;
  name: string;
  email: string;
}

export type MitgliedRolle = 'admin' | 'mitglied';

export interface ListenMitglied {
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
  einmalig: boolean;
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
