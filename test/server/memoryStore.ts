import { istCodeGueltig, normalisiereCodeEingabe } from '../../shared/codes.ts';
import { baueListenAntwort } from '../../server/store.ts';
import type {
  BeitrittErgebnis,
  ListeUpdateFelder,
  MitgliedEntfernenErgebnis,
  PflegeStore,
  RolleAendernErgebnis,
} from '../../server/store.ts';
import type {
  BenutzerDokument,
  BenutzerOeffentlich,
  BildDokument,
  ListenMitgliedDokument,
  MitgliedRolle,
  PflegeEintrag,
  PflegeListeAntwort,
  PflegeListeDokument,
  SitzungDokument,
  Zugangscode,
} from '../../server/types.ts';

function kloneListe(liste: PflegeListeDokument): PflegeListeDokument {
  return structuredClone(liste);
}

function kloneBild(bild: BildDokument): BildDokument {
  return {
    ...bild,
    daten: Buffer.from(bild.daten),
  };
}

/** Schlanker In-Memory-Store für schnelle, isolierte API-Tests ohne laufende MongoDB. */
export class InMemoryPflegeStore implements PflegeStore {
  private readonly benutzer = new Map<string, BenutzerDokument>();
  private readonly sitzungen = new Map<string, SitzungDokument>();
  private readonly listen = new Map<string, PflegeListeDokument>();
  private readonly bilder = new Map<string, BildDokument>();

  async zaehleBenutzer(): Promise<number> {
    return this.benutzer.size;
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

  async findeBenutzerNachName(name: string): Promise<BenutzerDokument[]> {
    const ziel = name.trim().toLowerCase();
    if (!ziel) return [];
    const treffer: BenutzerDokument[] = [];
    for (const konto of this.benutzer.values()) {
      if (konto.name.trim().toLowerCase() === ziel) {
        treffer.push({ ...konto });
      }
    }
    return treffer;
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

  async erstelleListe(liste: PflegeListeDokument): Promise<void> {
    this.listen.set(liste.id, kloneListe(liste));
  }

  async aktualisiereListeFelder(
    listeId: string,
    aenderungen: ListeUpdateFelder,
  ): Promise<PflegeListeDokument | null> {
    const gefunden = this.listen.get(listeId);
    if (!gefunden) return null;
    const kopie = kloneListe(gefunden);
    if (aenderungen.name !== undefined) kopie.name = aenderungen.name;
    if (aenderungen.codeEinstellungen !== undefined) {
      kopie.codeEinstellungen = { ...aenderungen.codeEinstellungen };
    }
    if (aenderungen.beschreibung === null) {
      delete kopie.beschreibung;
    } else if (aenderungen.beschreibung !== undefined) {
      kopie.beschreibung = aenderungen.beschreibung;
    }
    this.listen.set(listeId, kopie);
    return kloneListe(kopie);
  }

  async loescheListe(listeId: string): Promise<boolean> {
    const geloescht = this.listen.delete(listeId);
    if (!geloescht) return false;
    await this.loescheBilderFuerListe(listeId);
    return true;
  }

  async treteListeMitCodeBei(
    code: string,
    mitglied: ListenMitgliedDokument,
    jetzt: Date,
  ): Promise<BeitrittErgebnis> {
    const normCode = normalisiereCodeEingabe(code);
    let zielListe: PflegeListeDokument | undefined;
    for (const liste of this.listen.values()) {
      if (liste.zugangscodes.some((c) => normalisiereCodeEingabe(c.code) === normCode)) {
        zielListe = liste;
        break;
      }
    }
    if (!zielListe) return { status: 'nicht_gefunden' };

    const gefundenerCode = zielListe.zugangscodes.find(
      (c) => normalisiereCodeEingabe(c.code) === normCode,
    );
    if (!gefundenerCode) return { status: 'nicht_gefunden' };
    if (!istCodeGueltig(gefundenerCode, zielListe.codeEinstellungen, jetzt)) {
      return { status: 'abgelaufen' };
    }
    if (zielListe.mitglieder.some((m) => m.userId === mitglied.userId)) {
      return { status: 'bereits_mitglied' };
    }

    const kopie = kloneListe(zielListe);
    kopie.mitglieder.push({ ...mitglied });
    if (kopie.codeEinstellungen.einmalig) {
      kopie.zugangscodes = kopie.zugangscodes.filter((c) => c.id !== gefundenerCode.id);
    }
    this.listen.set(kopie.id, kopie);
    return { status: 'ok', liste: kloneListe(kopie) };
  }

  async fuegeEintragHinzu(listeId: string, eintrag: PflegeEintrag): Promise<boolean> {
    const liste = this.listen.get(listeId);
    if (!liste) return false;
    liste.eintraege.unshift(structuredClone(eintrag));
    return true;
  }

  async ersetzeEintrag(listeId: string, eintrag: PflegeEintrag): Promise<boolean> {
    const liste = this.listen.get(listeId);
    if (!liste) return false;
    const index = liste.eintraege.findIndex((e) => e.id === eintrag.id);
    if (index === -1) return false;
    liste.eintraege[index] = structuredClone(eintrag);
    return true;
  }

  async loescheEintragAusListe(listeId: string, eintragId: string): Promise<PflegeEintrag | null> {
    const liste = this.listen.get(listeId);
    if (!liste) return null;
    const index = liste.eintraege.findIndex((e) => e.id === eintragId);
    if (index === -1) return null;
    const [entfernt] = liste.eintraege.splice(index, 1);
    return structuredClone(entfernt);
  }

  async fuegeCodeHinzu(listeId: string, code: Zugangscode): Promise<boolean> {
    const liste = this.listen.get(listeId);
    if (!liste) return false;
    liste.zugangscodes.unshift({ ...code });
    return true;
  }

  async loescheCodeAusListe(listeId: string, codeId: string): Promise<boolean> {
    const liste = this.listen.get(listeId);
    if (!liste) return false;
    const vorher = liste.zugangscodes.length;
    liste.zugangscodes = liste.zugangscodes.filter((c) => c.id !== codeId);
    return liste.zugangscodes.length < vorher;
  }

  async aendereMitgliedRolle(
    listeId: string,
    userId: string,
    rolle: MitgliedRolle,
  ): Promise<RolleAendernErgebnis> {
    const liste = this.listen.get(listeId);
    if (!liste) return { status: 'nicht_gefunden' };
    const mitglied = liste.mitglieder.find((m) => m.userId === userId);
    if (!mitglied) return { status: 'nicht_gefunden' };

    if (
      rolle === 'mitglied' &&
      !liste.mitglieder.some((m) => m.rolle === 'admin' && m.userId !== userId)
    ) {
      return { status: 'letzter_admin' };
    }

    mitglied.rolle = rolle;
    return { status: 'ok', liste: kloneListe(liste) };
  }

  async entferneMitgliedAusListe(
    listeId: string,
    userId: string,
  ): Promise<MitgliedEntfernenErgebnis> {
    const liste = this.listen.get(listeId);
    if (!liste) return 'nicht_gefunden';
    const mitglied = liste.mitglieder.find((m) => m.userId === userId);
    if (!mitglied) return 'nicht_gefunden';
    if (liste.mitglieder.length <= 1) return 'letztes_mitglied';
    if (
      mitglied.rolle === 'admin' &&
      !liste.mitglieder.some((m) => m.rolle === 'admin' && m.userId !== userId)
    ) {
      return 'letzter_admin';
    }
    liste.mitglieder = liste.mitglieder.filter((m) => m.userId !== userId);
    return 'ok';
  }

  async erstelleBild(bild: BildDokument): Promise<void> {
    this.bilder.set(bild.id, kloneBild(bild));
  }

  async findeBildNachId(id: string): Promise<BildDokument | null> {
    const gefunden = this.bilder.get(id);
    return gefunden ? kloneBild(gefunden) : null;
  }

  async loescheBild(id: string): Promise<boolean> {
    return this.bilder.delete(id);
  }

  async loescheBilderFuerListe(listeId: string): Promise<number> {
    let anzahl = 0;
    for (const [id, bild] of this.bilder.entries()) {
      if (bild.listeId === listeId) {
        this.bilder.delete(id);
        anzahl += 1;
      }
    }
    return anzahl;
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
