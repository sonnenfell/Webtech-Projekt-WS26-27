import { normalisiereCodeEingabe } from '../../server/codes.ts';
import { baueListenAntwort } from '../../server/store.ts';
import type { PflegeStore } from '../../server/store.ts';
import type {
  BenutzerDokument,
  BenutzerOeffentlich,
  PflegeListeAntwort,
  PflegeListeDokument,
  SitzungDokument,
} from '../../server/types.ts';

function kloneListe(liste: PflegeListeDokument): PflegeListeDokument {
  return structuredClone(liste);
}

/** Schlanker In-Memory-Store fuer schnelle, isolierte API-Tests ohne laufende MongoDB. */
export class InMemoryPflegeStore implements PflegeStore {
  private readonly benutzer = new Map<string, BenutzerDokument>();
  private readonly sitzungen = new Map<string, SitzungDokument>();
  private readonly listen = new Map<string, PflegeListeDokument>();

  async zaehleBenutzer(): Promise<number> {
    return this.benutzer.size;
  }

  async findeBenutzerDokumentNachId(id: string): Promise<BenutzerDokument | null> {
    const gefunden = this.benutzer.get(id);
    return gefunden ? { ...gefunden } : null;
  }

  async findeBenutzerOeffentlichNachId(id: string): Promise<BenutzerOeffentlich | null> {
    const gefunden = this.benutzer.get(id);
    if (!gefunden) return null;
    return { id: gefunden.id, name: gefunden.name, email: gefunden.email };
  }

  async findeBenutzerOeffentlichNachIds(ids: string[]): Promise<BenutzerOeffentlich[]> {
    const ergebnis: BenutzerOeffentlich[] = [];
    for (const id of ids) {
      const gefunden = this.benutzer.get(id);
      if (gefunden) {
        ergebnis.push({ id: gefunden.id, name: gefunden.name, email: gefunden.email });
      }
    }
    return ergebnis;
  }

  async findeBenutzerNachEmail(email: string): Promise<BenutzerDokument | null> {
    const ziel = email.trim().toLowerCase();
    for (const konto of this.benutzer.values()) {
      if (konto.email.toLowerCase() === ziel) {
        return { ...konto };
      }
    }
    return null;
  }

  async findeBenutzerNachKennung(kennung: string): Promise<BenutzerDokument | null> {
    const ziel = kennung.trim().toLowerCase();
    for (const konto of this.benutzer.values()) {
      if (konto.email.toLowerCase() === ziel) {
        return { ...konto };
      }
    }
    for (const konto of this.benutzer.values()) {
      if (konto.name.trim().toLowerCase() === ziel) {
        return { ...konto };
      }
    }
    return null;
  }

  async erstelleBenutzer(benutzer: BenutzerDokument): Promise<void> {
    this.benutzer.set(benutzer.id, { ...benutzer });
  }

  async erstelleSitzung(sitzung: SitzungDokument): Promise<void> {
    this.sitzungen.set(sitzung.token, {
      ...sitzung,
      laeuftAbAm: new Date(sitzung.laeuftAbAm.getTime()),
    });
  }

  async findeSitzung(token: string): Promise<SitzungDokument | null> {
    const gefunden = this.sitzungen.get(token);
    if (!gefunden) return null;
    return { ...gefunden, laeuftAbAm: new Date(gefunden.laeuftAbAm.getTime()) };
  }

  async loescheSitzung(token: string): Promise<void> {
    this.sitzungen.delete(token);
  }

  async zaehleListen(): Promise<number> {
    return this.listen.size;
  }

  async findeListenFuerBenutzer(userId: string): Promise<PflegeListeAntwort[]> {
    const ergebnis: PflegeListeAntwort[] = [];
    for (const liste of this.listen.values()) {
      if (liste.mitglieder.some((m) => m.userId === userId)) {
        ergebnis.push(await this.reichereListeAn(liste, userId));
      }
    }
    return ergebnis;
  }

  async findeListeDokumentNachId(listeId: string): Promise<PflegeListeDokument | null> {
    const gefunden = this.listen.get(listeId);
    return gefunden ? kloneListe(gefunden) : null;
  }

  async findeListeNachZugangscode(normalisierterCode: string): Promise<PflegeListeDokument | null> {
    const ziel = normalisiereCodeEingabe(normalisierterCode);
    for (const liste of this.listen.values()) {
      if (liste.zugangscodes.some((c) => normalisiereCodeEingabe(c.code) === ziel)) {
        return kloneListe(liste);
      }
    }
    return null;
  }

  async erstelleListe(liste: PflegeListeDokument): Promise<void> {
    this.listen.set(liste.id, kloneListe(liste));
  }

  async aktualisiereListe(liste: PflegeListeDokument): Promise<void> {
    this.listen.set(liste.id, kloneListe(liste));
  }

  async reichereListeAn(
    liste: PflegeListeDokument,
    betrachterUserId: string,
  ): Promise<PflegeListeAntwort> {
    const ids = Array.from(new Set(liste.mitglieder.map((m) => m.userId)));
    const konten = await this.findeBenutzerOeffentlichNachIds(ids);
    const map = new Map(konten.map((k) => [k.id, k]));
    return baueListenAntwort(liste, map, betrachterUserId);
  }
}
