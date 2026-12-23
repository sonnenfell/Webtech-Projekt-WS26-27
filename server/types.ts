/** Datenbank-Dokumenttypen und Re-Export der gemeinsamen Domain- und API-Typen. */
import type {
  CodeEinstellungen,
  MitgliedRolle,
  PflegeEintrag,
  Zugangscode,
} from '../shared/types.ts';

export * from '../shared/types.ts';

/** In MongoDB persistiertes Benutzerdokument. */
export interface BenutzerDokument {
  id: string;
  name: string;
  /** Normalisierte Kleinschreibvariante von `name` für den indizierten Login-Lookup (nicht öffentlich). */
  nameNormalisiert?: string;
  email: string;
  passwortHash: string;
  erstelltAm: string;
}

/** In MongoDB gespeicherte Mitgliedsreferenz auf die Collection "benutzer". */
export interface ListenMitgliedDokument {
  userId: string;
  rolle: MitgliedRolle;
  beigetretenAm: string;
}

/** In MongoDB persistiertes Listendokument (Einträge und Codes eingebettet, Mitglieder referenziert). */
export interface PflegeListeDokument {
  id: string;
  name: string;
  beschreibung?: string;
  mitglieder: ListenMitgliedDokument[];
  codeEinstellungen: CodeEinstellungen;
  zugangscodes: Zugangscode[];
  eintraege: PflegeEintrag[];
}

/** In MongoDB persistierte Benutzersitzung mit Ablaufdatum für TTL-Index. */
export interface SitzungDokument {
  token: string;
  userId: string;
  erstelltAm: string;
  laeuftAbAm: Date;
}

/** In MongoDB persistiertes Standortfoto (ausgelagert aus dem Listendokument). */
export interface BildDokument {
  id: string;
  listeId: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  daten: Buffer;
  erstelltVonUserId: string;
  erstelltAm: string;
  /** Verknüpfter Pflegeeintrag; schützt vor Mehrfachverwendung und fremder Löschung. */
  eintragId?: string;
  /** Ablaufzeitpunkt noch unverknüpfter Uploads für den TTL-Index (wird bei Verknüpfung entfernt). */
  laeuftAbAm?: Date;
}

/** In MongoDB persistierter Fixed-Window-Zähler für verteiltes Rate-Limiting über API-Replikas hinweg. */
export interface RateLimitDokument {
  schluessel: string;
  anzahl: number;
  laeuftAbAm: Date;
}
