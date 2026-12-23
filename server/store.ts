import type {
  BenutzerDokument,
  BenutzerOeffentlich,
  BildDokument,
  CodeEinstellungen,
  ListenMitgliedAntwort,
  ListenMitgliedDokument,
  MitgliedRolle,
  PflegeEintrag,
  PflegeListeAntwort,
  PflegeListeDokument,
  SitzungDokument,
  Zugangscode,
} from './types.ts';

export interface ListeUpdateFelder {
  name?: string;
  beschreibung?: string | null;
  codeEinstellungen?: CodeEinstellungen;
}

export type BeitrittErgebnis =
  | { status: 'ok'; liste: PflegeListeDokument }
  | { status: 'nicht_gefunden' }
  | { status: 'abgelaufen' }
  | { status: 'bereits_mitglied' };

export type RolleAendernErgebnis =
  | { status: 'ok'; liste: PflegeListeDokument }
  | { status: 'nicht_gefunden' }
  | { status: 'letzter_admin' };

export type MitgliedEntfernenErgebnis =
  | 'ok'
  | 'nicht_gefunden'
  | 'letztes_mitglied'
  | 'letzter_admin';

export type EintragErsetzenErgebnis = 'ok' | 'nicht_gefunden' | 'konflikt';

export interface EintragErledigtUpdate {
  zuletztErledigtAm: string;
  zuletztErledigtVon: string;
  abgedecktBis: string | null;
  woechentag?: number;
}

export type BildErstellenErgebnis = 'ok' | 'limit_gesamt' | 'limit_unverknuepft';

export interface BildBestand {
  gesamt: number;
  unverknuepft: number;
}

export interface RateLimitPruefung {
  erlaubt: boolean;
  restSekunden: number;
}

/** Speicher-Abstraktion für Benutzer, Sitzungen, Pflegelisten, ausgelagerte Bilder und Rate-Limits. */
export interface PflegeStore {
  zaehleBenutzer(): Promise<number>;
  findeBenutzerOeffentlichNachId(id: string): Promise<BenutzerOeffentlich | null>;
  findeBenutzerOeffentlichNachIds(ids: string[]): Promise<BenutzerOeffentlich[]>;
  findeBenutzerNachEmail(email: string): Promise<BenutzerDokument | null>;
  findeBenutzerNachName(name: string): Promise<BenutzerDokument[]>;
  erstelleBenutzer(benutzer: BenutzerDokument): Promise<void>;

  erstelleSitzung(sitzung: SitzungDokument): Promise<void>;
  findeSitzung(token: string): Promise<SitzungDokument | null>;
  loescheSitzung(token: string): Promise<void>;

  zaehleListen(): Promise<number>;
  findeListenFuerBenutzer(userId: string): Promise<PflegeListeAntwort[]>;
  findeListeDokumentNachId(listeId: string): Promise<PflegeListeDokument | null>;
  erstelleListe(liste: PflegeListeDokument): Promise<void>;
  aktualisiereListeFelder(
    listeId: string,
    aenderungen: ListeUpdateFelder,
  ): Promise<PflegeListeDokument | null>;
  loescheListe(listeId: string): Promise<boolean>;
  treteListeMitCodeBei(
    code: string,
    mitglied: ListenMitgliedDokument,
    jetzt: Date,
  ): Promise<BeitrittErgebnis>;

  fuegeEintragHinzu(listeId: string, eintrag: PflegeEintrag): Promise<boolean>;
  ersetzeEintrag(
    listeId: string,
    eintrag: PflegeEintrag,
    erwartetesFoto?: string | null,
  ): Promise<EintragErsetzenErgebnis>;
  aktualisiereEintragErledigt(
    listeId: string,
    eintragId: string,
    aenderungen: EintragErledigtUpdate,
  ): Promise<PflegeEintrag | null>;
  loescheEintragAusListe(listeId: string, eintragId: string): Promise<PflegeEintrag | null>;

  fuegeCodeHinzu(listeId: string, code: Zugangscode): Promise<boolean>;
  loescheCodeAusListe(listeId: string, codeId: string): Promise<boolean>;

  aendereMitgliedRolle(
    listeId: string,
    userId: string,
    rolle: MitgliedRolle,
  ): Promise<RolleAendernErgebnis>;
  entferneMitgliedAusListe(listeId: string, userId: string): Promise<MitgliedEntfernenErgebnis>;

  erstelleBild(bild: BildDokument): Promise<void>;
  erstelleBildMitQuote(
    bild: BildDokument,
    maxGesamt: number,
    maxUnverknuepft: number,
    jetzt?: Date,
  ): Promise<BildErstellenErgebnis>;
  findeBildNachId(id: string): Promise<BildDokument | null>;
  zaehleBilderFuerListe(listeId: string, jetzt?: Date): Promise<BildBestand>;
  bindeBildAnEintrag(
    bildId: string,
    listeId: string,
    eintragId: string,
    jetzt?: Date,
  ): Promise<boolean>;
  loescheBild(id: string): Promise<boolean>;
  loescheBildFuerEintrag(listeId: string, bildId: string, eintragId: string): Promise<boolean>;
  loescheBilderFuerListe(listeId: string): Promise<number>;
  bereinigeAbgelaufeneBilder(jetzt?: Date): Promise<number>;
  bereinigeVerwaisteBilder(jetzt?: Date): Promise<number>;

  pruefeRateLimit(
    schluessel: string,
    maxAnfragen: number,
    fensterMs: number,
    jetzt?: Date,
  ): Promise<RateLimitPruefung>;

  reichereListeAn(liste: PflegeListeDokument, betrachterUserId: string): Promise<PflegeListeAntwort>;
}

/**
 * Wandelt ein Listendokument in eine API-Antwort um:
 * - reichert Mitglieder mit Name & E-Mail aus der Benutzerliste an
 * - blendet Zugangscodes für Nicht-Admins aus (zugangscodes: [])
 */
export function baueListenAntwort(
  liste: PflegeListeDokument,
  benutzerMap: Map<string, BenutzerOeffentlich>,
  betrachterUserId: string,
): PflegeListeAntwort {
  const mitglieder: ListenMitgliedAntwort[] = liste.mitglieder.map((m) => {
    const benutzer = benutzerMap.get(m.userId);
    return {
      userId: m.userId,
      name: benutzer?.name ?? 'Unbekannt',
      email: benutzer?.email ?? '',
      rolle: m.rolle,
      beigetretenAm: m.beigetretenAm,
    };
  });

  const istAdmin = liste.mitglieder.some(
    (m) => m.userId === betrachterUserId && m.rolle === 'admin',
  );

  const antwort: PflegeListeAntwort = {
    id: liste.id,
    name: liste.name,
    mitglieder,
    codeEinstellungen: { ...liste.codeEinstellungen },
    zugangscodes: istAdmin ? liste.zugangscodes.map((c) => ({ ...c })) : [],
    eintraege: liste.eintraege.map((e) => ({
      ...e,
      intervall: {
        ...e.intervall,
        uhrzeiten: [...e.intervall.uhrzeiten],
        wochentage: [...e.intervall.wochentage],
      },
    })),
  };

  if (liste.beschreibung !== undefined) {
    antwort.beschreibung = liste.beschreibung;
  }

  return antwort;
}
