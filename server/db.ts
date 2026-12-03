import { MongoClient } from 'mongodb';
import type { Collection, Db } from 'mongodb';
import { normalisiereCodeEingabe } from './codes.ts';
import { baueListenAntwort } from './store.ts';
import type { PflegeStore } from './store.ts';
import type {
  BenutzerDokument,
  BenutzerOeffentlich,
  PflegeListeAntwort,
  PflegeListeDokument,
  SitzungDokument,
} from './types.ts';

function escapeRegex(wert: string): string {
  return wert.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface MongoVerbindungOptionen {
  url?: string;
  dbName?: string;
}

/** MongoDB-Implementierung des PflegeStore mit offiziellen Collections benutzer, listen und sitzungen. */
export class MongoPflegeStore implements PflegeStore {
  private readonly client: MongoClient;
  private readonly db: Db;
  private readonly benutzerCol: Collection<BenutzerDokument>;
  private readonly listenCol: Collection<PflegeListeDokument>;
  private readonly sitzungenCol: Collection<SitzungDokument>;

  constructor(client: MongoClient, dbName: string) {
    this.client = client;
    this.db = client.db(dbName);
    this.benutzerCol = this.db.collection<BenutzerDokument>('benutzer');
    this.listenCol = this.db.collection<PflegeListeDokument>('listen');
    this.sitzungenCol = this.db.collection<SitzungDokument>('sitzungen');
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

  /** Legt eindeutige Indizes und den TTL-Index fuer abgelaufene Sitzungen an. */
  async erstelleIndizes(): Promise<void> {
    await Promise.all([
      this.benutzerCol.createIndex({ id: 1 }, { unique: true }),
      this.benutzerCol.createIndex({ email: 1 }, { unique: true }),
      this.listenCol.createIndex({ id: 1 }, { unique: true }),
      this.listenCol.createIndex({ 'mitglieder.userId': 1 }),
      this.listenCol.createIndex({ 'zugangscodes.code': 1 }),
      this.sitzungenCol.createIndex({ token: 1 }, { unique: true }),
      this.sitzungenCol.createIndex({ laeuftAbAm: 1 }, { expireAfterSeconds: 0 }),
    ]);
  }

  /** Liefert die zugrunde liegende Db-Instanz (z. B. fuer Integrations-Tests). */
  getDb(): Db {
    return this.db;
  }

  /** Schliesst die MongoDB-Verbindung sauber. */
  async schliessen(): Promise<void> {
    await this.client.close();
  }

  async zaehleBenutzer(): Promise<number> {
    return this.benutzerCol.countDocuments();
  }

  async findeBenutzerDokumentNachId(id: string): Promise<BenutzerDokument | null> {
    return this.benutzerCol.findOne({ id }, { projection: { _id: 0 } });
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

  async findeBenutzerNachKennung(kennung: string): Promise<BenutzerDokument | null> {
    const bereinigt = kennung.trim();
    const nachEmail = await this.findeBenutzerNachEmail(bereinigt);
    if (nachEmail) return nachEmail;

    return this.benutzerCol.findOne(
      { name: { $regex: `^${escapeRegex(bereinigt)}$`, $options: 'i' } },
      { projection: { _id: 0 } },
    );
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

  async findeListeNachZugangscode(normalisierterCode: string): Promise<PflegeListeDokument | null> {
    const ziel = normalisiereCodeEingabe(normalisierterCode);
    const direkt = await this.listenCol.findOne(
      { 'zugangscodes.code': ziel },
      { projection: { _id: 0 } },
    );
    if (direkt) return direkt;

    // Fallback fuer eventuell abweichend formatierte Codes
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

  async aktualisiereListe(liste: PflegeListeDokument): Promise<void> {
    await this.listenCol.replaceOne({ id: liste.id }, { ...liste });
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
