import { istCodeGueltig, normalisiereCodeEingabe } from '../../shared/codes.ts';
import { baueListenAntwort } from '../../server/store.ts';
import type {
  BeitrittErgebnis,
  BildBestand,
  BildErstellenErgebnis,
  EintragErledigtUpdate,
  EintragErsetzenErgebnis,
  ListeUpdateFelder,
  MitgliedEntfernenErgebnis,
  PflegeStore,
  RateLimitPruefung,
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
  RateLimitDokument,
  SitzungDokument,
  Zugangscode,
} from '../../server/types.ts';
import { extrahiereBildId } from '../../server/validation.ts';

function kloneListe(liste: PflegeListeDokument): PflegeListeDokument {
  return structuredClone(liste);
}

function kloneBild(bild: BildDokument): BildDokument {
  const kopie: BildDokument = {
    ...bild,
    daten: Buffer.from(bild.daten),
  };
  if (bild.laeuftAbAm) {
    kopie.laeuftAbAm = new Date(bild.laeuftAbAm.getTime());
  }
  return kopie;
}

/** Schlanker In-Memory-Store für schnelle, isolierte API-Tests ohne laufende MongoDB. */
export class InMemoryPflegeStore implements PflegeStore {
  private readonly benutzer = new Map<string, BenutzerDokument>();
  private readonly sitzungen = new Map<string, SitzungDokument>();
  private readonly listen = new Map<string, PflegeListeDokument>();
  private readonly bilder = new Map<string, BildDokument>();
  private readonly rateLimits = new Map<string, RateLimitDokument>();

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
      const normalisiert = konto.nameNormalisiert ?? konto.name.trim().toLowerCase();
      if (normalisiert === ziel) {
        treffer.push({ ...konto });
        if (treffer.length >= 2) break;
      }
    }
    return treffer;
  }

  async erstelleBenutzer(benutzer: BenutzerDokument): Promise<void> {
    this.benutzer.set(benutzer.id, {
      ...benutzer,
      nameNormalisiert: benutzer.name.trim().toLowerCase(),
    });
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
    const kopie = kloneListe(liste);
    kopie.zugangscodes = kopie.zugangscodes.map((c) => ({
      ...c,
      code: normalisiereCodeEingabe(c.code),
    }));
    this.listen.set(liste.id, kopie);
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

  async ersetzeEintrag(
    listeId: string,
    eintrag: PflegeEintrag,
    erwartetesFoto?: string | null,
  ): Promise<EintragErsetzenErgebnis> {
    const liste = this.listen.get(listeId);
    if (!liste) return 'nicht_gefunden';
    const index = liste.eintraege.findIndex((e) => e.id === eintrag.id);
    if (index === -1) return 'nicht_gefunden';
    if (erwartetesFoto !== undefined) {
      const aktuellesFoto = liste.eintraege[index].foto ?? null;
      if (aktuellesFoto !== erwartetesFoto) {
        return 'konflikt';
      }
    }
    liste.eintraege[index] = structuredClone(eintrag);
    return 'ok';
  }

  async aktualisiereEintragErledigt(
    listeId: string,
    eintragId: string,
    aenderungen: EintragErledigtUpdate,
  ): Promise<PflegeEintrag | null> {
    const liste = this.listen.get(listeId);
    if (!liste) return null;
    const eintrag = liste.eintraege.find((e) => e.id === eintragId);
    if (!eintrag) return null;

    eintrag.zuletztErledigtAm = aenderungen.zuletztErledigtAm;
    eintrag.zuletztErledigtVon = aenderungen.zuletztErledigtVon;
    if (aenderungen.woechentag !== undefined) {
      eintrag.intervall.woechentag = aenderungen.woechentag;
    }
    if (aenderungen.abgedecktBis !== null) {
      eintrag.abgedecktBis = aenderungen.abgedecktBis;
    } else {
      delete eintrag.abgedecktBis;
    }
    return structuredClone(eintrag);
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
    liste.zugangscodes.unshift({
      ...code,
      code: normalisiereCodeEingabe(code.code),
    });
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

  async erstelleBildMitQuote(
    bild: BildDokument,
    maxGesamt: number,
    maxUnverknuepft: number,
    jetzt: Date = new Date(),
  ): Promise<BildErstellenErgebnis> {
    const jetztMs = jetzt.getTime();
    let gesamt = 0;
    let unverknuepft = 0;
    for (const [id, eintrag] of this.bilder.entries()) {
      if (eintrag.listeId !== bild.listeId) continue;
      if (eintrag.laeuftAbAm && eintrag.laeuftAbAm.getTime() <= jetztMs) {
        this.bilder.delete(id);
        continue;
      }
      gesamt += 1;
      if (eintrag.eintragId === undefined) {
        unverknuepft += 1;
      }
    }
    if (gesamt >= maxGesamt) return 'limit_gesamt';
    if (unverknuepft >= maxUnverknuepft) return 'limit_unverknuepft';
    this.bilder.set(bild.id, kloneBild(bild));
    return 'ok';
  }

  async findeBildNachId(id: string): Promise<BildDokument | null> {
    const gefunden = this.bilder.get(id);
    if (!gefunden) return null;
    if (gefunden.laeuftAbAm && gefunden.laeuftAbAm.getTime() <= Date.now()) {
      return null;
    }
    return kloneBild(gefunden);
  }

  async zaehleBilderFuerListe(listeId: string, jetzt: Date = new Date()): Promise<BildBestand> {
    const jetztMs = jetzt.getTime();
    let gesamt = 0;
    let unverknuepft = 0;
    for (const bild of this.bilder.values()) {
      if (bild.listeId !== listeId) continue;
      if (bild.laeuftAbAm && bild.laeuftAbAm.getTime() <= jetztMs) continue;
      gesamt += 1;
      if (bild.eintragId === undefined) {
        unverknuepft += 1;
      }
    }
    return { gesamt, unverknuepft };
  }

  async bindeBildAnEintrag(
    bildId: string,
    listeId: string,
    eintragId: string,
    jetzt: Date = new Date(),
  ): Promise<boolean> {
    const bild = this.bilder.get(bildId);
    if (!bild || bild.listeId !== listeId) return false;
    if (bild.eintragId === eintragId) return true;
    if (bild.eintragId !== undefined) return false;
    if (bild.laeuftAbAm && bild.laeuftAbAm.getTime() <= jetzt.getTime()) return false;

    bild.eintragId = eintragId;
    delete bild.laeuftAbAm;
    return true;
  }

  async loescheBild(id: string): Promise<boolean> {
    return this.bilder.delete(id);
  }

  async loescheBildFuerEintrag(
    listeId: string,
    bildId: string,
    eintragId: string,
  ): Promise<boolean> {
    const bild = this.bilder.get(bildId);
    if (!bild || bild.listeId !== listeId || bild.eintragId !== eintragId) {
      return false;
    }
    return this.bilder.delete(bildId);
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

  async bereinigeAbgelaufeneBilder(jetzt: Date = new Date()): Promise<number> {
    const jetztMs = jetzt.getTime();
    let anzahl = 0;
    for (const [id, bild] of this.bilder.entries()) {
      if (bild.laeuftAbAm && bild.laeuftAbAm.getTime() <= jetztMs) {
        this.bilder.delete(id);
        anzahl += 1;
      }
    }
    return anzahl;
  }

  async bereinigeVerwaisteBilder(jetzt: Date = new Date()): Promise<number> {
    let anzahl = await this.bereinigeAbgelaufeneBilder(jetzt);
    const referenzierteBildIds = new Set<string>();
    for (const liste of this.listen.values()) {
      for (const eintrag of liste.eintraege) {
        const bildId = extrahiereBildId(eintrag.foto);
        if (bildId) referenzierteBildIds.add(bildId);
      }
    }
    for (const [id, bild] of this.bilder.entries()) {
      const listeFehlt = !this.listen.has(bild.listeId);
      const unreferenziertGebunden = bild.eintragId !== undefined && !referenzierteBildIds.has(id);
      if (listeFehlt || unreferenziertGebunden) {
        this.bilder.delete(id);
        anzahl += 1;
      }
    }
    return anzahl;
  }

  async pruefeRateLimit(
    schluessel: string,
    maxAnfragen: number,
    fensterMs: number,
    jetzt: Date = new Date(),
  ): Promise<RateLimitPruefung> {
    const effektivesFensterMs = Math.max(1, fensterMs);
    const jetztMs = jetzt.getTime();
    if (this.rateLimits.size > 1000) {
      for (const [key, eintrag] of this.rateLimits.entries()) {
        if (eintrag.laeuftAbAm.getTime() <= jetztMs) {
          this.rateLimits.delete(key);
        }
      }
    }

    const fensterStart = Math.floor(jetztMs / effektivesFensterMs) * effektivesFensterMs;
    const bucketSchluessel = `${schluessel}:${fensterStart}`;
    const laeuftAbAm = new Date(fensterStart + effektivesFensterMs);

    const vorhanden = this.rateLimits.get(bucketSchluessel);
    const neueAnzahl = vorhanden ? vorhanden.anzahl + 1 : 1;
    this.rateLimits.set(bucketSchluessel, {
      schluessel: bucketSchluessel,
      anzahl: neueAnzahl,
      laeuftAbAm,
    });

    const restSekunden = Math.max(1, Math.ceil((laeuftAbAm.getTime() - jetztMs) / 1000));
    return {
      erlaubt: neueAnzahl <= maxAnfragen,
      restSekunden,
    };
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
