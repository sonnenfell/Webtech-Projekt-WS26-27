// @vitest-environment node
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app.ts';
import { MongoPflegeStore } from '../../server/db.ts';
import { DEMO_PASSWORT, seedWennLeer } from '../../server/seed.ts';
import type { BildUploadAntwort, PflegeEintrag, PflegeListeAntwort } from '../../server/types.ts';

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe('PflegeRunde MongoDB-Integrationstest', () => {
  const testDbName = `pflegerunde_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  let store: MongoPflegeStore;
  let server: Server;
  let baseUrl: string;

  async function anmelden(kennung: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kennung, passwort: DEMO_PASSWORT }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }

  beforeAll(async () => {
    store = await MongoPflegeStore.verbinden({
      url: process.env.MONGODB_URL ?? 'mongodb://localhost:27017',
      dbName: testDbName,
    });

    const app = createApp(store);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const adresse = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${adresse.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    if (store) {
      await store.getDb().dropDatabase();
      await store.schliessen();
    }
  });

  it('legt Indizes inkl. Unique-Indizes, Bilder-Indizes und TTL-Index fuer Sitzungen an', async () => {
    const db = store.getDb();
    const benutzerIndizes = await db.collection('benutzer').indexes();
    const listenIndizes = await db.collection('listen').indexes();
    const sitzungenIndizes = await db.collection('sitzungen').indexes();
    const bilderIndizes = await db.collection('bilder').indexes();

    expect(benutzerIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(benutzerIndizes.some((idx) => idx.key.email === 1 && idx.unique === true)).toBe(true);
    expect(listenIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(sitzungenIndizes.some((idx) => idx.key.token === 1 && idx.unique === true)).toBe(true);
    expect(
      sitzungenIndizes.some((idx) => idx.key.laeuftAbAm === 1 && idx.expireAfterSeconds === 0),
    ).toBe(true);
    expect(bilderIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(bilderIndizes.some((idx) => idx.key.listeId === 1)).toBe(true);
  });

  it('seedet Demo-Daten idempotent und blendet passwortHash sowie _id per Projektion aus', async () => {
    const ersterLauf = await seedWennLeer(store);
    const zweiterLauf = await seedWennLeer(store);

    expect(ersterLauf).toBe(true);
    expect(zweiterLauf).toBe(false);
    expect(await store.zaehleBenutzer()).toBe(4);
    expect(await store.zaehleListen()).toBe(3);

    const oeffentlich = (await store.findeBenutzerOeffentlichNachId('user-max')) as Record<
      string,
      unknown
    > | null;
    expect(oeffentlich).toEqual({
      id: 'user-max',
      name: 'Max',
      email: 'max@wg-koblenz.de',
    });
    expect(oeffentlich).not.toHaveProperty('passwortHash');
    expect(oeffentlich).not.toHaveProperty('_id');
  });

  it('persistiert Listen, ausgelagerte binaere Bilder, atomare Updates und Kaskadenloeschung in MongoDB', async () => {
    const cookie = await anmelden('max@wg-koblenz.de');

    // Neue Liste anlegen
    const listeRes = await fetch(`${baseUrl}/api/listen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Mongo-Testliste', beschreibung: 'Persistenztest' }),
    });
    expect(listeRes.status).toBe(201);
    const liste = (await listeRes.json()) as PflegeListeAntwort;
    expect(liste).not.toHaveProperty('_id');

    // Binaeres Bild in Collection "bilder" hochladen
    const bildUploadRes = await fetch(`${baseUrl}/api/listen/${liste.id}/bilder`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', Cookie: cookie },
      body: PNG_BYTES,
    });
    expect(bildUploadRes.status).toBe(201);
    const bild = (await bildUploadRes.json()) as BildUploadAntwort;

    // Eintrag mit Bildreferenz anlegen
    const eintragRes = await fetch(`${baseUrl}/api/listen/${liste.id}/eintraege`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Orchidee',
        kategorie: 'pflanze',
        standort: 'Wohnzimmer',
        aufgabe: 'Tauchen und abtropfen lassen',
        intervall: { typ: 'woechentlich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 5 },
        foto: bild.url,
      }),
    });
    expect(eintragRes.status).toBe(201);
    const eintrag = (await eintragRes.json()) as PflegeEintrag;

    // Als erledigt markieren
    const erledigtRes = await fetch(
      `${baseUrl}/api/listen/${liste.id}/eintraege/${eintrag.id}/erledigt`,
      { method: 'POST', headers: { Cookie: cookie } },
    );
    expect(erledigtRes.status).toBe(200);
    const erledigt = (await erledigtRes.json()) as PflegeEintrag;

    // Direkt aus MongoDB neu lesen und Persistenz verifizieren
    const neuGelesen = await store.findeListeDokumentNachId(liste.id);
    expect(neuGelesen).not.toBeNull();
    expect(neuGelesen?.name).toBe('Mongo-Testliste');
    expect(neuGelesen?.eintraege).toHaveLength(1);
    expect(neuGelesen?.eintraege[0].foto).toBe(bild.url);
    expect(neuGelesen?.eintraege[0].zuletztErledigtAm).toBe(erledigt.zuletztErledigtAm);
    expect(neuGelesen?.eintraege[0].zuletztErledigtVon).toBe('Max');

    const gespeichertesBild = await store.findeBildNachId(bild.id);
    expect(gespeichertesBild?.daten).toEqual(PNG_BYTES);

    // Liste per DELETE loeschen -> entfernt Liste und verknuepftes Bild kaskadierend
    const deleteRes = await fetch(`${baseUrl}/api/listen/${liste.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    expect(deleteRes.status).toBe(204);
    expect(await store.findeListeDokumentNachId(liste.id)).toBeNull();
    expect(await store.findeBildNachId(bild.id)).toBeNull();
  });

  it('loest einen Einmal-Zugangscode bei parallelen Beitritten atomar nur genau einmal ein', async () => {
    const lisaCookie = await anmelden('lisa@wg-koblenz.de');
    const petraCookie = await anmelden('petra@nachbarschaft.de');

    const [resLisa, resPetra] = await Promise.all([
      fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({ code: 'BUERO-7X2P' }),
      }),
      fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: petraCookie },
        body: JSON.stringify({ code: 'BUERO-7X2P' }),
      }),
    ]);

    const stati = [resLisa.status, resPetra.status].sort((a, b) => a - b);
    expect(stati).toEqual([200, 404]);

    const buero = await store.findeListeDokumentNachId('liste-buero');
    expect(buero?.zugangscodes).toEqual([]);
  });
});
