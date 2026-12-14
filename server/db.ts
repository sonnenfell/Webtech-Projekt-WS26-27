import { Binary, MongoClient } from 'mongodb';
import type { Collection, Db, Filter, UpdateFilter } from 'mongodb';
import { istCodeGueltig, normalisiereCodeEingabe } from '../shared/codes.ts';
import { baueListenAntwort } from './store.ts';
import type {
  BeitrittErgebnis,
  BildBestand,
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

function escapeRegex(wert: string): string {
  return wert.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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

  /** Legt eindeutige Indizes, Referenz-Indizes und TTL-Indizes (Sitzungen, Bilder, Rate-Limits) an. */
  async erstelleIndizes(): Promise<void> {
    await Promise.all([
      this.benutzerCol.createIndex({ id: 1 }, { unique: true }),
      this.benutzerCol.createIndex({ email: 1 }, { unique: true }),
      this.listenCol.createIndex({ id: 1 }, { unique: true }),
      this.listenCol.createIndex({ 'mitglieder.userId': 1 }),
      this.listenCol.createIndex({ 'zugangscodes.code': 1 }),
      this.sitzungenCol.createIndex({ token: 1 }, { unique: true }),
      this.sitzungenCol.createIndex({ laeuftAbAm: 1 }, { expireAfterSeconds: 0 }),
      this.bilderCol.createIndex({ id: 1 }, { unique: true }),
      this.bilderCol.createIndex({ listeId: 1 }),
      this.bilderCol.createIndex({ laeuftAbAm: 1 }, { expireAfterSeconds: 0 }),
      this.rateLimitsCol.createIndex({ schluessel: 1 }, { unique: true }),
      this.rateLimitsCol.createIndex({ laeuftAbAm: 1 }, { expireAfterSeconds: 0 }),
    ]);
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
      { projection: { _id: 0, passwortHash: 0 } },
    );
    if (!doc) return null;
    return { id: doc.id, name: doc.name, email: doc.email };
  }

  async findeBenutzerOeffentlichNachIds(ids: string[]): Promise<BenutzerOeffentlich[]> {
    if (ids.length === 0) return [];
    const docs = await this.benutzerCol
      .find({ id: { $in: ids } }, { projection: { _id: 0, passwortHash: 0 } })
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
    const bereinigt = name.trim();
    if (!bereinigt) return [];
    return this.benutzerCol
      .find(
        { name: { $regex: `^${escapeRegex(bereinigt)}$`, $options: 'i' } },
        { projection: { _id: 0 } },
      )
      .toArray();
  }

  async erstelleBenutzer(benutzer: BenutzerDokument): Promise<void> {
    await this.benutzerCol.insertOne({ ...benutzer });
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
    const direkt = await this.listenCol.findOne(
      { 'zugangscodes.code': ziel },
      { projection: { _id: 0 } },
    );
    if (direkt) return direkt;

    // Fallback für eventuell abweichend formatierte Codes
    const kandidaten = await this.listenCol
      .find({ 'zugangscodes.0': { $exists: true } }, { projection: { _id: 0 } })
      .toArray();
    return (
      kandidaten.find((liste) =>
        liste.zugangscodes.some((c) => normalisiereCodeEingabe(c.code) === ziel),
      ) ?? null
    );
  }

  async erstelleListe(liste: PflegeListeDokument): Promise<void> {
    await this.listenCol.insertOne({ ...liste });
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

    // Bei Nebenläufigkeit (z. B. gleichzeitige Nutzung eines Einmalcodes) aktuellen Zustand prüfen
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

  async ersetzeEintrag(listeId: string, eintrag: PflegeEintrag): Promise<boolean> {
    const res = await this.listenCol.updateOne(
      { id: listeId, 'eintraege.id': eintrag.id },
      { $set: { 'eintraege.$': eintrag } },
    );
    return res.matchedCount === 1;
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
    const res = await this.listenCol.updateOne(
      { id: listeId },
      { $push: { zugangscodes: { $each: [code], $position: 0 } } },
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
    // Atomarer Einzel-Update ohne Vorab-Read: Es müssen stets >= 2 Mitglieder und mindestens
    // ein verbleibender anderer Admin in der Liste vorhanden sein.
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
        $unset: { laeuftAbAm: '' },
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
    const aktiveListenIds = await this.listenCol.distinct('id');
    const verwaist = await this.bilderCol.deleteMany(
      aktiveListenIds.length > 0 ? { listeId: { $nin: aktiveListenIds } } : {},
    );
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
