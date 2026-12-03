/** Gemeinsame Domain-, Datenbank- und API-Typen fuer das PflegeRunde-Backend. */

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
  /** Optionaler Zeitstempel, falls eine bald faellige Aufgabe vorzeitig erledigt wurde */
  abgedecktBis?: string;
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

/** Oeffentliche Benutzerdarstellung fuer API-Antworten (niemals mit Passwort oder Hash). */
export interface BenutzerOeffentlich {
  id: string;
  name: string;
  email: string;
}

/** In MongoDB persistiertes Benutzerdokument. */
export interface BenutzerDokument {
  id: string;
  name: string;
  email: string;
  passwortHash: string;
  erstelltAm: string;
}

export type MitgliedRolle = 'admin' | 'mitglied';

/** In MongoDB gespeicherte Mitgliedsreferenz auf die Collection "benutzer". */
export interface ListenMitgliedDokument {
  userId: string;
  rolle: MitgliedRolle;
  beigetretenAm: string;
}

/** Fuer API-Antworten mit Name und E-Mail angereichertes Listenmitglied. */
export interface ListenMitgliedAntwort {
  userId: string;
  name: string;
  email: string;
  rolle: MitgliedRolle;
  beigetretenAm: string;
}

/** In MongoDB persistiertes Listendokument (Eintraege und Codes eingebettet, Mitglieder referenziert). */
export interface PflegeListeDokument {
  id: string;
  name: string;
  beschreibung?: string;
  mitglieder: ListenMitgliedDokument[];
  codeEinstellungen: CodeEinstellungen;
  zugangscodes: Zugangscode[];
  eintraege: PflegeEintrag[];
}

/** Fuer API-Antworten angereicherte Pflegeliste ohne MongoDB-interne "_id". */
export interface PflegeListeAntwort {
  id: string;
  name: string;
  beschreibung?: string;
  mitglieder: ListenMitgliedAntwort[];
  codeEinstellungen: CodeEinstellungen;
  zugangscodes: Zugangscode[];
  eintraege: PflegeEintrag[];
}

/** In MongoDB persistierte Benutzersitzung mit Ablaufdatum fuer TTL-Index. */
export interface SitzungDokument {
  token: string;
  userId: string;
  erstelltAm: string;
  laeuftAbAm: Date;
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
