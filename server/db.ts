import { Binary, MongoClient } from 'mongodb';
import type { Collection, Db, Filter, UpdateFilter } from 'mongodb';
import { istCodeGueltig, normalisiereCodeEingabe } from '../shared/codes.ts';
import { baueListenAntwort } from './store.ts';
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
} from './store.ts';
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
} from './types.ts';
import { extrahiereBildId } from './validation.ts';

function istDuplicateKeyFehler(fehler: unknown): boolean {
  return (
    typeof fehler === 'object' &&
    fehler !== null &&
    'code' in fehler &&
    (fehler as { code?: unknown }).code === 11000
  );
}

interface MongoBildDokument {
  id: string;
  listeId: string;
  contentType: BildDokument['contentType'];
  daten: Binary;
  erstelltVonUserId: string;
  erstelltAm: string;
  eintragId?: string;
  laeuftAbAm?: Date;
  gesamtSlot?: number;
  unverknuepftSlot?: number;
}

export interface MongoVerbindungOptionen {
  url?: string;
  dbName?: string;
}

/**
 * MongoDB-Implementierung des PflegeStore mit Collections benutzer, listen, sitzungen, bilder und rate_limits.
 * Verwendet durchgängig atomare Feld- und Array-Updates ($set, $unset, $push, $pull, $inc, findOneAndUpdate).
 */
export class MongoPflegeStore implements PflegeStore {
  private readonly client: MongoClient;
  private readonly db: Db;
  private readonly benutzerCol: Collection<BenutzerDokument>;
  private readonly listenCol: Collection<PflegeListeDokument>;
  private readonly sitzungenCol: Collection<SitzungDokument>;
  private readonly bilderCol: Collection<MongoBildDokument>;
  private readonly rateLimitsCol: Collection<RateLimitDokument>;

  constructor(client: MongoClient, dbName: string) {
    this.client = client;
    this.db = client.db(dbName);
    this.benutzerCol = this.db.collection<BenutzerDokument>('benutzer');
    this.listenCol = this.db.collection<PflegeListeDokument>('listen');
    this.sitzungenCol = this.db.collection<SitzungDokument>('sitzungen');
    this.bilderCol = this.db.collection<MongoBildDokument>('bilder');
    this.rateLimitsCol = this.db.collection<RateLimitDokument>('rate_limits');
  }

  /** Stellt die Verbindung her, legt Indizes an und liefert den einsatzbereiten Store. */
  static async verbinden(optionen: MongoVerbindungOptionen = {}): Promise<MongoPflegeStore> {
    const url = optionen.url ?? process.env.MONGODB_URL ?? 'mongodb://localhost:27017';
    const dbName = optionen.dbName ?? process.env.MONGODB_DB ?? 'pflegerunde';
    const client = new MongoClient(url);
    await client.connect();
    const store = new MongoPflegeStore(client, dbName);
    await store.erstelleIndizes();
    return store;
  }

  /** Legt eindeutige Indizes, Referenz-Indizes, Slot-Quoten-Indizes und TTL-Indizes an. */
  async erstelleIndizes(): Promise<void> {
    await Promise.all([
      this.benutzerCol.createIndex({ id: 1 }, { unique: true }),
      this.benutzerCol.createIndex({ email: 1 }, { unique: true }),
      this.benutzerCol.createIndex({ nameNormalisiert: 1 }),
      this.listenCol.createIndex({ id: 1 }, { unique: true }),
      this.listenCol.createIndex({ 'mitglieder.userId': 1 }),
      this.listenCol.createIndex({ 'zugangscodes.code': 1 }),
      this.sitzungenCol.createIndex({ token: 1 }, { unique: true }),
      this.sitzungenCol.createIndex({ laeuftAbAm: 1 }, { expireAfterSeconds: 0 }),
      this.bilderCol.createIndex({ id: 1 }, { unique: true }),
      this.bilderCol.createIndex({ listeId: 1 }),
      this.bilderCol.createIndex({ laeuftAbAm: 1 }, { expireAfterSeconds: 0 }),
      this.bilderCol.createIndex(
        { listeId: 1, gesamtSlot: 1 },
        { unique: true, partialFilterExpression: { gesamtSlot: { $type: 'number' } } },
      ),
      this.bilderCol.createIndex(
        { listeId: 1, unverknuepftSlot: 1 },
        { unique: true, partialFilterExpression: { unverknuepftSlot: { $type: 'number' } } },
      ),
      this.rateLimitsCol.createIndex({ schluessel: 1 }, { unique: true }),
      this.rateLimitsCol.createIndex({ laeuftAbAm: 1 }, { expireAfterSeconds: 0 }),
    ]);

    // Bestandsdokumente ohne nameNormalisiert einmalig nachpflegen, damit der Index-Lookup greift
    const ohneNormalisierung = await this.benutzerCol
      .find({ nameNormalisiert: { $exists: false } }, { projection: { _id: 0, id: 1, name: 1 } })
      .toArray();
    for (const doc of ohneNormalisierung) {
      await this.benutzerCol.updateOne(
        { id: doc.id },
        { $set: { nameNormalisiert: doc.name.trim().toLowerCase() } },
      );
    }
  }

  /** Liefert die zugrunde liegende Db-Instanz (z. B. für Integrations-Tests). */
  getDb(): Db {
    return this.db;
  }

  /** Schließt die MongoDB-Verbindung sauber. */
  async schliessen(): Promise<void> {
    await this.client.close();
  }

  async zaehleBenutzer(): Promise<number> {
    return this.benutzerCol.countDocuments();
  }

  async findeBenutzerOeffentlichNachId(id: string): Promise<BenutzerOeffentlich | null> {
    const doc = await this.benutzerCol.findOne(
      { id },
      { projection: { _id: 0, passwortHash: 0, nameNormalisiert: 0 } },
    );
    if (!doc) return null;
    return { id: doc.id, name: doc.name, email: doc.email };
  }

  async findeBenutzerOeffentlichNachIds(ids: string[]): Promise<BenutzerOeffentlich[]> {
    if (ids.length === 0) return [];
    const docs = await this.benutzerCol
      .find(
        { id: { $in: ids } },
        { projection: { _id: 0, passwortHash: 0, nameNormalisiert: 0 } },
      )
      .toArray();
    return docs.map((doc) => ({ id: doc.id, name: doc.name, email: doc.email }));
  }

  async findeBenutzerNachEmail(email: string): Promise<BenutzerDokument | null> {
    return this.benutzerCol.findOne(
      { email: email.trim().toLowerCase() },
      { projection: { _id: 0 } },
    );
  }

  async findeBenutzerNachName(name: string): Promise<BenutzerDokument[]> {
    const ziel = name.trim().toLowerCase();
    if (!ziel) return [];
    return this.benutzerCol
      .find({ nameNormalisiert: ziel }, { projection: { _id: 0 } })
      .limit(2)
      .toArray();
  }

  async erstelleBenutzer(benutzer: BenutzerDokument): Promise<void> {
    await this.benutzerCol.insertOne({
      ...benutzer,
      nameNormalisiert: benutzer.name.trim().toLowerCase(),
    });
  }

  async erstelleSitzung(sitzung: SitzungDokument): Promise<void> {
    await this.sitzungenCol.insertOne({ ...sitzung });
  }

  async findeSitzung(token: string): Promise<SitzungDokument | null> {
    return this.sitzungenCol.findOne({ token }, { projection: { _id: 0 } });
  }

  async loescheSitzung(token: string): Promise<void> {
    await this.sitzungenCol.deleteOne({ token });
  }

  async zaehleListen(): Promise<number> {
    return this.listenCol.countDocuments();
  }

  async findeListenFuerBenutzer(userId: string): Promise<PflegeListeAntwort[]> {
    const listen = await this.listenCol
      .find({ 'mitglieder.userId': userId }, { projection: { _id: 0 } })
      .toArray();

    if (listen.length === 0) return [];

    const benutzerIds = Array.from(
      new Set(listen.flatMap((liste) => liste.mitglieder.map((m) => m.userId))),
    );
    const benutzerListe = await this.findeBenutzerOeffentlichNachIds(benutzerIds);
    const benutzerMap = new Map(benutzerListe.map((b) => [b.id, b]));

    return listen.map((liste) => baueListenAntwort(liste, benutzerMap, userId));
  }

  async findeListeDokumentNachId(listeId: string): Promise<PflegeListeDokument | null> {
    return this.listenCol.findOne({ id: listeId }, { projection: { _id: 0 } });
  }

  private async findeListeNachZugangscode(
    normalisierterCode: string,
  ): Promise<PflegeListeDokument | null> {
    const ziel = normalisiereCodeEingabe(normalisierterCode);
    if (!ziel) return null;
    return this.listenCol.findOne({ 'zugangscodes.code': ziel }, { projection: { _id: 0 } });
  }

  async erstelleListe(liste: PflegeListeDokument): Promise<void> {
    await this.listenCol.insertOne({
      ...liste,
      zugangscodes: liste.zugangscodes.map((c) => ({
        ...c,
        code: normalisiereCodeEingabe(c.code),
      })),
    });
  }

  async aktualisiereListeFelder(
    listeId: string,
    aenderungen: ListeUpdateFelder,
  ): Promise<PflegeListeDokument | null> {
    const setFelder: Partial<PflegeListeDokument> = {};
    if (aenderungen.name !== undefined) {
      setFelder.name = aenderungen.name;
    }
    if (aenderungen.codeEinstellungen !== undefined) {
      setFelder.codeEinstellungen = aenderungen.codeEinstellungen;
    }
    if (typeof aenderungen.beschreibung === 'string') {
      setFelder.beschreibung = aenderungen.beschreibung;
    }

    const updateOp: UpdateFilter<PflegeListeDokument> = {};
    if (Object.keys(setFelder).length > 0) {
      updateOp.$set = setFelder;
    }
    if (aenderungen.beschreibung === null) {
      updateOp.$unset = { beschreibung: '' };
    }

    if (!updateOp.$set && !updateOp.$unset) {
      return this.findeListeDokumentNachId(listeId);
    }

    return this.listenCol.findOneAndUpdate({ id: listeId }, updateOp, {
      returnDocument: 'after',
      projection: { _id: 0 },
    });
  }

  async loescheListe(listeId: string): Promise<boolean> {
    const ergebnis = await this.listenCol.deleteOne({ id: listeId });
    if (ergebnis.deletedCount === 0) return false;
    // Standalone-MongoDB ohne Replica Set unterstützt keine Multi-Document-Transaktionen.
    // Ein direkter Retry plus `bereinigeVerwaisteBilder()` beim Serverstart verhindert dauerhafte Bild-Waisen.
    try {
      await this.loescheBilderFuerListe(listeId);
    } catch (ersterFehler) {
      try {
        await this.loescheBilderFuerListe(listeId);
      } catch (zweiterFehler) {
        console.error(
          `Kaskadierendes Löschen der Bilder für Liste "${listeId}" fehlgeschlagen (Bereinigung beim nächsten Start):`,
          ersterFehler,
          zweiterFehler,
        );
      }
    }
    return true;
  }

  async treteListeMitCodeBei(
    code: string,
    mitglied: ListenMitgliedDokument,
    jetzt: Date,
  ): Promise<BeitrittErgebnis> {
    const normCode = normalisiereCodeEingabe(code);
    const liste = await this.findeListeNachZugangscode(normCode);
    if (!liste) {
      return { status: 'nicht_gefunden' };
    }

    const gefundenerCode = liste.zugangscodes.find(
      (c) => normalisiereCodeEingabe(c.code) === normCode,
    );
    if (!gefundenerCode) {
      return { status: 'nicht_gefunden' };
    }

    if (!istCodeGueltig(gefundenerCode, liste.codeEinstellungen, jetzt)) {
      return { status: 'abgelaufen' };
    }

    if (liste.mitglieder.some((m) => m.userId === mitglied.userId)) {
      return { status: 'bereits_mitglied' };
    }

    const einmalig = liste.codeEinstellungen.einmalig;
    const updateOp: UpdateFilter<PflegeListeDokument> = einmalig
      ? {
          $push: { mitglieder: mitglied },
          $pull: { zugangscodes: { id: gefundenerCode.id } },
        }
      : {
          $push: { mitglieder: mitglied },
        };

    const aktualisiert = await this.listenCol.findOneAndUpdate(
      {
        id: liste.id,
        'mitglieder.userId': { $ne: mitglied.userId },
        'zugangscodes.id': gefundenerCode.id,
        'codeEinstellungen.einmalig': einmalig,
      },
      updateOp,
      { returnDocument: 'after', projection: { _id: 0 } },
    );

    if (aktualisiert) {
      return { status: 'ok', liste: aktualisiert };
    }

    // Falls parallel eine andere Anfrage denselben Einmalcode verbraucht hat, aktuellen Zustand prüfen
    const aktuell = await this.findeListeDokumentNachId(liste.id);
    if (!aktuell) {
      return { status: 'nicht_gefunden' };
    }
    if (aktuell.mitglieder.some((m) => m.userId === mitglied.userId)) {
      return { status: 'bereits_mitglied' };
    }
    return { status: 'nicht_gefunden' };
  }

  async fuegeEintragHinzu(listeId: string, eintrag: PflegeEintrag): Promise<boolean> {
    const res = await this.listenCol.updateOne(
      { id: listeId },
      { $push: { eintraege: { $each: [eintrag], $position: 0 } } },
    );
    return res.matchedCount === 1;
  }

  async ersetzeEintrag(
    listeId: string,
    eintrag: PflegeEintrag,
    erwartetesFoto?: string | null,
  ): Promise<EintragErsetzenErgebnis> {
    if (erwartetesFoto === undefined) {
      const res = await this.listenCol.updateOne(
        { id: listeId, 'eintraege.id': eintrag.id },
        { $set: { 'eintraege.$': eintrag } },
      );
      return res.matchedCount === 1 ? 'ok' : 'nicht_gefunden';
    }

    // Atomare Bedingung auf das erwartete aktuelle Foto: verhindert, dass parallele PUT-Anfragen
    // gegenseitig gerade zugewiesene Bilder überschreiben oder löschen.
    const eintragFilter: Filter<PflegeEintrag> =
      erwartetesFoto === null
        ? { id: eintrag.id, foto: { $exists: false } }
        : { id: eintrag.id, foto: erwartetesFoto };

    const res = await this.listenCol.updateOne(
      { id: listeId, eintraege: { $elemMatch: eintragFilter } },
      { $set: { 'eintraege.$': eintrag } },
    );
    if (res.matchedCount === 1) {
      return 'ok';
    }

    const existiert =
      (await this.listenCol.countDocuments(
        { id: listeId, 'eintraege.id': eintrag.id },
        { limit: 1 },
      )) > 0;
    return existiert ? 'konflikt' : 'nicht_gefunden';
  }

  async aktualisiereEintragErledigt(
    listeId: string,
    eintragId: string,
    aenderungen: EintragErledigtUpdate,
  ): Promise<PflegeEintrag | null> {
    const setFelder: Record<string, unknown> = {
      'eintraege.$.zuletztErledigtAm': aenderungen.zuletztErledigtAm,
      'eintraege.$.zuletztErledigtVon': aenderungen.zuletztErledigtVon,
    };
    if (aenderungen.woechentag !== undefined) {
      setFelder['eintraege.$.intervall.woechentag'] = aenderungen.woechentag;
    }
    const updateOp: UpdateFilter<PflegeListeDokument> = { $set: setFelder };
    if (aenderungen.abgedecktBis !== null) {
      setFelder['eintraege.$.abgedecktBis'] = aenderungen.abgedecktBis;
    } else {
      updateOp.$unset = { 'eintraege.$.abgedecktBis': '' };
    }

    const aktualisiert = await this.listenCol.findOneAndUpdate(
      { id: listeId, 'eintraege.id': eintragId },
      updateOp,
      {
        returnDocument: 'after',
        projection: { _id: 0, eintraege: { $elemMatch: { id: eintragId } } },
      },
    );
    return aktualisiert?.eintraege[0] ?? null;
  }

  async loescheEintragAusListe(listeId: string, eintragId: string): Promise<PflegeEintrag | null> {
    const vorher = await this.listenCol.findOneAndUpdate(
      { id: listeId, 'eintraege.id': eintragId },
      { $pull: { eintraege: { id: eintragId } } },
      { returnDocument: 'before', projection: { _id: 0 } },
    );
    if (!vorher) return null;
    return vorher.eintraege.find((e) => e.id === eintragId) ?? null;
  }

  async fuegeCodeHinzu(listeId: string, code: Zugangscode): Promise<boolean> {
    const normalisiert: Zugangscode = {
      ...code,
      code: normalisiereCodeEingabe(code.code),
    };
    const res = await this.listenCol.updateOne(
      { id: listeId },
      { $push: { zugangscodes: { $each: [normalisiert], $position: 0 } } },
    );
    return res.matchedCount === 1;
  }

  async loescheCodeAusListe(listeId: string, codeId: string): Promise<boolean> {
    const res = await this.listenCol.updateOne(
      { id: listeId, 'zugangscodes.id': codeId },
      { $pull: { zugangscodes: { id: codeId } } },
    );
    return res.modifiedCount === 1;
  }

  async aendereMitgliedRolle(
    listeId: string,
    userId: string,
    rolle: MitgliedRolle,
  ): Promise<RolleAendernErgebnis> {
    // MongoDB wertet Filter und Update in findOneAndUpdate innerhalb der Dokument-Atomarität
    // (inkl. WiredTiger-WriteConflict-Retry) aus: Zwei parallele Herabstufungen serialisieren sich,
    // sodass mindestens ein Admin garantiert erhalten bleibt.
    const filter: Filter<PflegeListeDokument> =
      rolle === 'mitglied'
        ? {
            id: listeId,
            'mitglieder.userId': userId,
            mitglieder: { $elemMatch: { rolle: 'admin', userId: { $ne: userId } } },
          }
        : {
            id: listeId,
            'mitglieder.userId': userId,
          };

    const aktualisiert = await this.listenCol.findOneAndUpdate(
      filter,
      { $set: { 'mitglieder.$[ziel].rolle': rolle } },
      {
        arrayFilters: [{ 'ziel.userId': userId }],
        returnDocument: 'after',
        projection: { _id: 0 },
      },
    );

    if (aktualisiert) {
      return { status: 'ok', liste: aktualisiert };
    }

    const liste = await this.findeListeDokumentNachId(listeId);
    const ziel = liste?.mitglieder.find((m) => m.userId === userId);
    if (!liste || !ziel) {
      return { status: 'nicht_gefunden' };
    }
    return { status: 'letzter_admin' };
  }

  async entferneMitgliedAusListe(
    listeId: string,
    userId: string,
  ): Promise<MitgliedEntfernenErgebnis> {
    // Einzelnes atomares Update ohne Vorab-Read: stellt sicher, dass mindestens zwei Mitglieder und ein weiterer Admin übrig bleiben.
    const res = await this.listenCol.updateOne(
      {
        id: listeId,
        'mitglieder.userId': userId,
        'mitglieder.1': { $exists: true },
        mitglieder: { $elemMatch: { rolle: 'admin', userId: { $ne: userId } } },
      },
      {
        $pull: { mitglieder: { userId } },
      },
    );
    if (res.modifiedCount === 1) {
      return 'ok';
    }

    const aktuell = await this.findeListeDokumentNachId(listeId);
    const aktuellZiel = aktuell?.mitglieder.find((m) => m.userId === userId);
    if (!aktuell || !aktuellZiel) return 'nicht_gefunden';
    if (aktuell.mitglieder.length <= 1) return 'letztes_mitglied';
    return 'letzter_admin';
  }

  async erstelleBild(bild: BildDokument): Promise<void> {
    const doc: MongoBildDokument = {
      id: bild.id,
      listeId: bild.listeId,
      contentType: bild.contentType,
      daten: new Binary(bild.daten),
      erstelltVonUserId: bild.erstelltVonUserId,
      erstelltAm: bild.erstelltAm,
    };
    if (bild.eintragId !== undefined) {
      doc.eintragId = bild.eintragId;
    }
    if (bild.laeuftAbAm !== undefined) {
      doc.laeuftAbAm = bild.laeuftAbAm;
    }
    await this.bilderCol.insertOne(doc);
  }

  /**
   * Legt ein neues Bild nur an, wenn die Listen-Quoten (gesamt & unverknüpft) eingehalten werden.
   * Die Eindeutigkeit der belegten Slots (0..max-1) wird über Unique-Partial-Indizes in MongoDB
   * atomar erzwungen, sodass parallele Uploads das Limit auch über mehrere Replikas nicht überschreiten.
   */
  async erstelleBildMitQuote(
    bild: BildDokument,
    maxGesamt: number,
    maxUnverknuepft: number,
    jetzt: Date = new Date(),
  ): Promise<BildErstellenErgebnis> {
    await this.bilderCol.deleteMany({ listeId: bild.listeId, laeuftAbAm: { $lte: jetzt } });

    const maxVersuche = Math.max(maxGesamt, maxUnverknuepft) + 8;
    for (let versuch = 0; versuch < maxVersuche; versuch += 1) {
      const belegte = await this.bilderCol
        .find(
          {
            listeId: bild.listeId,
            $or: [{ laeuftAbAm: { $exists: false } }, { laeuftAbAm: { $gt: jetzt } }],
          },
          { projection: { _id: 0, eintragId: 1, gesamtSlot: 1, unverknuepftSlot: 1 } },
        )
        .toArray();

      if (belegte.length >= maxGesamt) {
        return 'limit_gesamt';
      }
      const unverknuepftAnzahl = belegte.filter((d) => d.eintragId === undefined).length;
      if (unverknuepftAnzahl >= maxUnverknuepft) {
        return 'limit_unverknuepft';
      }

      const belegteGesamtSlots = new Set<number>();
      const belegteUnverknuepftSlots = new Set<number>();
      for (const d of belegte) {
        if (typeof d.gesamtSlot === 'number') belegteGesamtSlots.add(d.gesamtSlot);
        if (typeof d.unverknuepftSlot === 'number') {
          belegteUnverknuepftSlots.add(d.unverknuepftSlot);
        }
      }

      const freieGesamtSlots: number[] = [];
      for (let slot = 0; slot < maxGesamt; slot += 1) {
        if (!belegteGesamtSlots.has(slot)) freieGesamtSlots.push(slot);
      }
      if (freieGesamtSlots.length === 0) {
        return 'limit_gesamt';
      }

      const freieUnverknuepftSlots: number[] = [];
      for (let slot = 0; slot < maxUnverknuepft; slot += 1) {
        if (!belegteUnverknuepftSlots.has(slot)) freieUnverknuepftSlots.push(slot);
      }
      if (freieUnverknuepftSlots.length === 0) {
        return 'limit_unverknuepft';
      }

      // Beim ersten Versuch den niedrigsten freien Slot wählen, bei parallelen Kollisionen streuen.
      const gesamtSlot =
        versuch === 0
          ? freieGesamtSlots[0]
          : freieGesamtSlots[Math.floor(Math.random() * freieGesamtSlots.length)];
      const unverknuepftSlot =
        versuch === 0
          ? freieUnverknuepftSlots[0]
          : freieUnverknuepftSlots[Math.floor(Math.random() * freieUnverknuepftSlots.length)];

      const doc: MongoBildDokument = {
        id: bild.id,
        listeId: bild.listeId,
        contentType: bild.contentType,
        daten: new Binary(bild.daten),
        erstelltVonUserId: bild.erstelltVonUserId,
        erstelltAm: bild.erstelltAm,
        gesamtSlot,
        unverknuepftSlot,
      };
      if (bild.laeuftAbAm !== undefined) {
        doc.laeuftAbAm = bild.laeuftAbAm;
      }

      try {
        await this.bilderCol.insertOne(doc);
        return 'ok';
      } catch (fehler) {
        if (istDuplicateKeyFehler(fehler)) {
          continue;
        }
        throw fehler;
      }
    }

    const bestand = await this.zaehleBilderFuerListe(bild.listeId, jetzt);
    return bestand.gesamt >= maxGesamt ? 'limit_gesamt' : 'limit_unverknuepft';
  }

  async findeBildNachId(id: string): Promise<BildDokument | null> {
    const doc = await this.bilderCol.findOne({ id }, { projection: { _id: 0 } });
    if (!doc) return null;
    if (doc.laeuftAbAm && doc.laeuftAbAm.getTime() <= Date.now()) {
      return null;
    }
    const daten = Buffer.from(doc.daten.buffer.subarray(0, doc.daten.length()));
    const bild: BildDokument = {
      id: doc.id,
      listeId: doc.listeId,
      contentType: doc.contentType,
      daten,
      erstelltVonUserId: doc.erstelltVonUserId,
      erstelltAm: doc.erstelltAm,
    };
    if (doc.eintragId !== undefined) {
      bild.eintragId = doc.eintragId;
    }
    if (doc.laeuftAbAm !== undefined) {
      bild.laeuftAbAm = doc.laeuftAbAm;
    }
    return bild;
  }

  async zaehleBilderFuerListe(listeId: string, jetzt: Date = new Date()): Promise<BildBestand> {
    const aktivFilter: Filter<MongoBildDokument> = {
      listeId,
      $or: [{ laeuftAbAm: { $exists: false } }, { laeuftAbAm: { $gt: jetzt } }],
    };
    const [gesamt, unverknuepft] = await Promise.all([
      this.bilderCol.countDocuments(aktivFilter),
      this.bilderCol.countDocuments({
        ...aktivFilter,
        eintragId: { $exists: false },
      }),
    ]);
    return { gesamt, unverknuepft };
  }

  async bindeBildAnEintrag(
    bildId: string,
    listeId: string,
    eintragId: string,
    jetzt: Date = new Date(),
  ): Promise<boolean> {
    const res = await this.bilderCol.updateOne(
      {
        id: bildId,
        listeId,
        $or: [
          { eintragId },
          {
            $and: [
              { eintragId: { $exists: false } },
              { $or: [{ laeuftAbAm: { $exists: false } }, { laeuftAbAm: { $gt: jetzt } }] },
            ],
          },
        ],
      },
      {
        $set: { eintragId },
        $unset: { laeuftAbAm: '', unverknuepftSlot: '' },
      },
    );
    // matchedCount statt modifiedCount prüfen, damit ein erneutes Speichern desselben Eintrags
    // (z. B. PUT oder Rückgängig ohne Foto-Änderung) idempotent erfolgreich bleibt.
    return res.matchedCount === 1;
  }

  async loescheBild(id: string): Promise<boolean> {
    const res = await this.bilderCol.deleteOne({ id });
    return res.deletedCount === 1;
  }

  async loescheBildFuerEintrag(
    listeId: string,
    bildId: string,
    eintragId: string,
  ): Promise<boolean> {
    const res = await this.bilderCol.deleteOne({ id: bildId, listeId, eintragId });
    return res.deletedCount === 1;
  }

  async loescheBilderFuerListe(listeId: string): Promise<number> {
    const res = await this.bilderCol.deleteMany({ listeId });
    return res.deletedCount;
  }

  async bereinigeAbgelaufeneBilder(jetzt: Date = new Date()): Promise<number> {
    const res = await this.bilderCol.deleteMany({ laeuftAbAm: { $lte: jetzt } });
    return res.deletedCount;
  }

  async bereinigeVerwaisteBilder(jetzt: Date = new Date()): Promise<number> {
    const abgelaufen = await this.bereinigeAbgelaufeneBilder(jetzt);
    const listen = await this.listenCol
      .find({}, { projection: { _id: 0, id: 1, 'eintraege.foto': 1 } })
      .toArray();
    const aktiveListenIds = listen.map((l) => l.id);
    const referenzierteBildIds: string[] = [];
    for (const liste of listen) {
      for (const eintrag of liste.eintraege) {
        const bildId = extrahiereBildId(eintrag.foto);
        if (bildId) {
          referenzierteBildIds.push(bildId);
        }
      }
    }

    const verwaistFilter: Filter<MongoBildDokument> =
      aktiveListenIds.length === 0
        ? {}
        : {
            $or: [
              { listeId: { $nin: aktiveListenIds } },
              {
                eintragId: { $exists: true },
                ...(referenzierteBildIds.length > 0
                  ? { id: { $nin: referenzierteBildIds } }
                  : {}),
              },
            ],
          };
    const verwaist = await this.bilderCol.deleteMany(verwaistFilter);
    return abgelaufen + verwaist.deletedCount;
  }

  async pruefeRateLimit(
    schluessel: string,
    maxAnfragen: number,
    fensterMs: number,
    jetzt: Date = new Date(),
  ): Promise<RateLimitPruefung> {
    const effektivesFensterMs = Math.max(1, fensterMs);
    const fensterStart = Math.floor(jetzt.getTime() / effektivesFensterMs) * effektivesFensterMs;
    const bucketSchluessel = `${schluessel}:${fensterStart}`;
    const laeuftAbAm = new Date(fensterStart + effektivesFensterMs);

    const erhoeheZaehler = () =>
      this.rateLimitsCol.findOneAndUpdate(
        { schluessel: bucketSchluessel },
        {
          $inc: { anzahl: 1 },
          $setOnInsert: { schluessel: bucketSchluessel, laeuftAbAm },
        },
        { upsert: true, returnDocument: 'after', projection: { _id: 0 } },
      );

    let doc: RateLimitDokument | null;
    try {
      doc = await erhoeheZaehler();
    } catch (fehler) {
      // Bei gleichzeitigem ersten Upsert auf denselben Bucket greift der Unique-Index; erneutes Inkrementieren genügt.
      if (istDuplicateKeyFehler(fehler)) {
        doc = await erhoeheZaehler();
      } else {
        throw fehler;
      }
    }

    const anzahl = doc?.anzahl ?? 1;
    const restSekunden = Math.max(1, Math.ceil((laeuftAbAm.getTime() - jetzt.getTime()) / 1000));
    return {
      erlaubt: anzahl <= maxAnfragen,
      restSekunden,
    };
  }

  async reichereListeAn(
    liste: PflegeListeDokument,
    betrachterUserId: string,
  ): Promise<PflegeListeAntwort> {
    const benutzerIds = Array.from(new Set(liste.mitglieder.map((m) => m.userId)));
    const benutzerListe = await this.findeBenutzerOeffentlichNachIds(benutzerIds);
    const benutzerMap = new Map(benutzerListe.map((b) => [b.id, b]));
    return baueListenAntwort(liste, benutzerMap, betrachterUserId);
  }
}
