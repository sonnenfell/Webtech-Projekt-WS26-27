// @vitest-environment node
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app.ts';
import { MongoPflegeStore } from '../../server/db.ts';
import { DEMO_PASSWORT, seedWennLeer } from '../../server/seed.ts';
import type { PflegeEintrag, PflegeListeAntwort } from '../../server/types.ts';

describe('PflegeRunde MongoDB-Integrationstest', () => {
  const testDbName = `pflegerunde_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  let store: MongoPflegeStore;
  let server: Server;
  let baseUrl: string;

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

  it('legt Indizes inkl. Unique-Indizes und TTL-Index fuer Sitzungen an', async () => {
    const db = store.getDb();
    const benutzerIndizes = await db.collection('benutzer').indexes();
    const listenIndizes = await db.collection('listen').indexes();
    const sitzungenIndizes = await db.collection('sitzungen').indexes();

    expect(benutzerIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(benutzerIndizes.some((idx) => idx.key.email === 1 && idx.unique === true)).toBe(true);
    expect(listenIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(sitzungenIndizes.some((idx) => idx.key.token === 1 && idx.unique === true)).toBe(true);
    expect(
      sitzungenIndizes.some((idx) => idx.key.laeuftAbAm === 1 && idx.expireAfterSeconds === 0),
    ).toBe(true);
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

  it('persistiert Login, Listen, Eintraege und Erledigt-Status dauerhaft in MongoDB', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];
    expect(cookie).toContain('pflegerunde_session=');

    // Neue Liste anlegen
    const listeRes = await fetch(`${baseUrl}/api/listen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Mongo-Testliste', beschreibung: 'Persistenztest' }),
    });
    expect(listeRes.status).toBe(201);
    const liste = (await listeRes.json()) as PflegeListeAntwort;
    expect(liste).not.toHaveProperty('_id');

    // Eintrag anlegen
    const eintragRes = await fetch(`${baseUrl}/api/listen/${liste.id}/eintraege`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Orchidee',
        kategorie: 'pflanze',
        standort: 'Wohnzimmer',
        aufgabe: 'Tauchen und abtropfen lassen',
        intervall: { typ: 'woechentlich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 5 },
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
    expect(neuGelesen?.eintraege[0].zuletztErledigtAm).toBe(erledigt.zuletztErledigtAm);
    expect(neuGelesen?.eintraege[0].zuletztErledigtVon).toBe('Max');
  });
});
