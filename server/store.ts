import type {
  BenutzerDokument,
  BenutzerOeffentlich,
  ListenMitgliedAntwort,
  PflegeListeAntwort,
  PflegeListeDokument,
  SitzungDokument,
} from './types.ts';

/** Speicher-Abstraktion fuer Benutzer, Sitzungen und Pflegelisten (MongoDB oder In-Memory). */
export interface PflegeStore {
  zaehleBenutzer(): Promise<number>;
  findeBenutzerDokumentNachId(id: string): Promise<BenutzerDokument | null>;
  findeBenutzerOeffentlichNachId(id: string): Promise<BenutzerOeffentlich | null>;
  findeBenutzerOeffentlichNachIds(ids: string[]): Promise<BenutzerOeffentlich[]>;
  findeBenutzerNachEmail(email: string): Promise<BenutzerDokument | null>;
  findeBenutzerNachKennung(kennung: string): Promise<BenutzerDokument | null>;
  erstelleBenutzer(benutzer: BenutzerDokument): Promise<void>;

  erstelleSitzung(sitzung: SitzungDokument): Promise<void>;
  findeSitzung(token: string): Promise<SitzungDokument | null>;
  loescheSitzung(token: string): Promise<void>;

  zaehleListen(): Promise<number>;
  findeListenFuerBenutzer(userId: string): Promise<PflegeListeAntwort[]>;
  findeListeDokumentNachId(listeId: string): Promise<PflegeListeDokument | null>;
  findeListeNachZugangscode(normalisierterCode: string): Promise<PflegeListeDokument | null>;
  erstelleListe(liste: PflegeListeDokument): Promise<void>;
  aktualisiereListe(liste: PflegeListeDokument): Promise<void>;
  reichereListeAn(liste: PflegeListeDokument, betrachterUserId: string): Promise<PflegeListeAntwort>;
}

/**
 * Wandelt ein Listendokument in eine API-Antwort um:
 * - reichert Mitglieder mit Name & E-Mail aus der Benutzerliste an
 * - blendet Zugangscodes fuer Nicht-Admins aus (zugangscodes: [])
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
