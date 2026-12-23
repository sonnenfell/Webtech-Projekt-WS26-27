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

  it('legt Indizes inkl. Unique-Indizes, Bilder-Indizes und TTL-Indizes für Sitzungen, Bilder und Rate-Limits an', async () => {
    const db = store.getDb();
    const benutzerIndizes = await db.collection('benutzer').indexes();
    const listenIndizes = await db.collection('listen').indexes();
    const sitzungenIndizes = await db.collection('sitzungen').indexes();
    const bilderIndizes = await db.collection('bilder').indexes();
    const rateLimitsIndizes = await db.collection('rate_limits').indexes();

    expect(benutzerIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(benutzerIndizes.some((idx) => idx.key.email === 1 && idx.unique === true)).toBe(true);
    expect(benutzerIndizes.some((idx) => idx.key.nameNormalisiert === 1)).toBe(true);
    expect(listenIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(listenIndizes.some((idx) => idx.key['zugangscodes.code'] === 1)).toBe(true);
    expect(sitzungenIndizes.some((idx) => idx.key.token === 1 && idx.unique === true)).toBe(true);
    expect(
      sitzungenIndizes.some((idx) => idx.key.laeuftAbAm === 1 && idx.expireAfterSeconds === 0),
    ).toBe(true);
    expect(bilderIndizes.some((idx) => idx.key.id === 1 && idx.unique === true)).toBe(true);
    expect(bilderIndizes.some((idx) => idx.key.listeId === 1)).toBe(true);
    expect(
      bilderIndizes.some((idx) => idx.key.laeuftAbAm === 1 && idx.expireAfterSeconds === 0),
    ).toBe(true);
    expect(
      bilderIndizes.some(
        (idx) => idx.key.listeId === 1 && idx.key.gesamtSlot === 1 && idx.unique === true,
      ),
    ).toBe(true);
    expect(
      bilderIndizes.some(
        (idx) => idx.key.listeId === 1 && idx.key.unverknuepftSlot === 1 && idx.unique === true,
      ),
    ).toBe(true);
    expect(rateLimitsIndizes.some((idx) => idx.key.schluessel === 1 && idx.unique === true)).toBe(
      true,
    );
    expect(
      rateLimitsIndizes.some((idx) => idx.key.laeuftAbAm === 1 && idx.expireAfterSeconds === 0),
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

  it('persistiert Listen, ausgelagerte binäre Bilder, atomare Updates und Kaskadenlöschung in MongoDB', async () => {
    const cookie = await anmelden('max@wg-koblenz.de');

    const listeRes = await fetch(`${baseUrl}/api/listen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Mongo-Testliste', beschreibung: 'Persistenztest' }),
    });
    expect(listeRes.status).toBe(201);
    const liste = (await listeRes.json()) as PflegeListeAntwort;
    expect(liste).not.toHaveProperty('_id');

    const bildUploadRes = await fetch(`${baseUrl}/api/listen/${liste.id}/bilder`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', Cookie: cookie },
      body: PNG_BYTES,
    });
    expect(bildUploadRes.status).toBe(201);
    const bild = (await bildUploadRes.json()) as BildUploadAntwort;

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

    const erledigtRes = await fetch(
      `${baseUrl}/api/listen/${liste.id}/eintraege/${eintrag.id}/erledigt`,
      { method: 'POST', headers: { Cookie: cookie } },
    );
    expect(erledigtRes.status).toBe(200);
    const erledigt = (await erledigtRes.json()) as PflegeEintrag;

    // Direkt aus MongoDB neu lesen, um die echte Persistenz zu prüfen
    const neuGelesen = await store.findeListeDokumentNachId(liste.id);
    expect(neuGelesen).not.toBeNull();
    expect(neuGelesen?.name).toBe('Mongo-Testliste');
    expect(neuGelesen?.eintraege).toHaveLength(1);
    expect(neuGelesen?.eintraege[0].foto).toBe(bild.url);
    expect(neuGelesen?.eintraege[0].zuletztErledigtAm).toBe(erledigt.zuletztErledigtAm);
    expect(neuGelesen?.eintraege[0].zuletztErledigtVon).toBe('Max');

    const gespeichertesBild = await store.findeBildNachId(bild.id);
    expect(gespeichertesBild?.daten).toEqual(PNG_BYTES);
    expect(gespeichertesBild?.eintragId).toBe(eintrag.id);
    expect(gespeichertesBild?.laeuftAbAm).toBeUndefined();

    // Beim Löschen der Liste wird das verknüpfte Bild kaskadierend mit entfernt
    const deleteRes = await fetch(`${baseUrl}/api/listen/${liste.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    expect(deleteRes.status).toBe(204);
    expect(await store.findeListeDokumentNachId(liste.id)).toBeNull();
    expect(await store.findeBildNachId(bild.id)).toBeNull();
  });

  it('löst einen Einmal-Zugangscode bei parallelen Beitritten atomar nur genau einmal ein', async () => {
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

  it('erhält mindestens einen Admin bei parallelen Herabstufungen und parallelem Entfernen', async () => {
    const maxCookie = await anmelden('max@wg-koblenz.de');
    const lisaCookie = await anmelden('lisa@wg-koblenz.de');

    // Eigene Testliste mit Max und Lisa als zwei Admins vorbereiten
    const listeRes = await fetch(`${baseUrl}/api/listen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
      body: JSON.stringify({ name: 'Parallel-Admin-Test' }),
    });
    expect(listeRes.status).toBe(201);
    const liste = (await listeRes.json()) as PflegeListeAntwort;

    try {
      const codeRes = await fetch(`${baseUrl}/api/listen/${liste.id}/codes`, {
        method: 'POST',
        headers: { Cookie: maxCookie },
      });
      expect(codeRes.status).toBe(201);
      const { code } = (await codeRes.json()) as { code: string };

      const beitrittRes = await fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({ code }),
      });
      expect(beitrittRes.status).toBe(200);

      const befoerdernRes = await fetch(
        `${baseUrl}/api/listen/${liste.id}/mitglieder/user-lisa`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
          body: JSON.stringify({ rolle: 'admin' }),
        },
      );
      expect(befoerdernRes.status).toBe(200);

      // Paralleles Herabstufen beider Admins: genau einer muss scheitern (400 oder 403)
      const [demoteMax, demoteLisa] = await Promise.all([
        fetch(`${baseUrl}/api/listen/${liste.id}/mitglieder/user-max`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
          body: JSON.stringify({ rolle: 'mitglied' }),
        }),
        fetch(`${baseUrl}/api/listen/${liste.id}/mitglieder/user-lisa`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
          body: JSON.stringify({ rolle: 'mitglied' }),
        }),
      ]);
      const demoteStatus = [demoteMax.status, demoteLisa.status].sort((a, b) => a - b);
      expect(demoteStatus[0]).toBe(200);
      expect([400, 403]).toContain(demoteStatus[1]);

      const nachDemote = await store.findeListeDokumentNachId(liste.id);
      const adminsNachDemote = nachDemote?.mitglieder.filter((m) => m.rolle === 'admin') ?? [];
      expect(adminsNachDemote).toHaveLength(1);

      // Zweites Mitglied wieder zum Admin machen und parallelen Austritt beider Admins prüfen
      const wiederAdminCookie = adminsNachDemote[0].userId === 'user-max' ? maxCookie : lisaCookie;
      const herabgestufteId = adminsNachDemote[0].userId === 'user-max' ? 'user-lisa' : 'user-max';
      const rePromote = await fetch(
        `${baseUrl}/api/listen/${liste.id}/mitglieder/${herabgestufteId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: wiederAdminCookie },
          body: JSON.stringify({ rolle: 'admin' }),
        },
      );
      expect(rePromote.status).toBe(200);

      const [delMax, delLisa] = await Promise.all([
        fetch(`${baseUrl}/api/listen/${liste.id}/mitglieder/user-max`, {
          method: 'DELETE',
          headers: { Cookie: maxCookie },
        }),
        fetch(`${baseUrl}/api/listen/${liste.id}/mitglieder/user-lisa`, {
          method: 'DELETE',
          headers: { Cookie: lisaCookie },
        }),
      ]);
      expect([delMax.status, delLisa.status].sort((a, b) => a - b)).toEqual([204, 400]);

      const nachAustritt = await store.findeListeDokumentNachId(liste.id);
      expect(nachAustritt?.mitglieder).toHaveLength(1);
      expect(nachAustritt?.mitglieder[0].rolle).toBe('admin');
    } finally {
      const aktuell = await store.findeListeDokumentNachId(liste.id);
      if (aktuell) {
        const restAdmin = aktuell.mitglieder.find((m) => m.rolle === 'admin');
        if (restAdmin) {
          const cookie = restAdmin.userId === 'user-max' ? maxCookie : lisaCookie;
          await fetch(`${baseUrl}/api/listen/${liste.id}`, {
            method: 'DELETE',
            headers: { Cookie: cookie },
          });
        }
      }
    }
  });

  it('teilt Rate-Limit-Zähler über MongoDB hinweg zwischen mehreren API-Instanzen', async () => {
    await store.getDb().collection('rate_limits').deleteMany({});
    const app1 = createApp(store, { rateLimit: { fensterMs: 60_000, maxAnfragen: 2 } });
    const app2 = createApp(store, { rateLimit: { fensterMs: 60_000, maxAnfragen: 2 } });

    let server1!: Server;
    let server2!: Server;
    await Promise.all([
      new Promise<void>((resolve) => {
        server1 = app1.listen(0, '127.0.0.1', () => resolve());
      }),
      new Promise<void>((resolve) => {
        server2 = app2.listen(0, '127.0.0.1', () => resolve());
      }),
    ]);

    try {
      const url1 = `http://127.0.0.1:${(server1.address() as AddressInfo).port}`;
      const url2 = `http://127.0.0.1:${(server2.address() as AddressInfo).port}`;

      const req1 = await fetch(`${url1}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
      });
      expect(req1.status).toBe(200);

      const req2 = await fetch(`${url2}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: 'Falsch' }),
      });
      expect(req2.status).toBe(401);

      const req3 = await fetch(`${url1}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
      });
      expect(req3.status).toBe(429);
      expect(Number(req3.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    } finally {
      await Promise.all([
        new Promise<void>((resolve, reject) => {
          server1.close((err) => (err ? reject(err) : resolve()));
        }),
        new Promise<void>((resolve, reject) => {
          server2.close((err) => (err ? reject(err) : resolve()));
        }),
      ]);
      await store.getDb().collection('rate_limits').deleteMany({});
    }
  });

  it('bereinigt verwaiste, abgelaufene und unreferenzierte gebundene Bilder über bereinigeVerwaisteBilder', async () => {
    const cookie = await anmelden('max@wg-koblenz.de');
    const uploadRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', Cookie: cookie },
      body: PNG_BYTES,
    });
    expect(uploadRes.status).toBe(201);
    const hochgeladen = (await uploadRes.json()) as { id: string; url: string };

    const eintragRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Orphan-Referenztest',
        kategorie: 'pflanze',
        standort: 'Flur',
        aufgabe: 'Gießen',
        intervall: { typ: 'woechentlich', uhrzeiten: ['08:00'], wochentage: [0], woechentag: 1 },
        foto: hochgeladen.url,
      }),
    });
    expect(eintragRes.status).toBe(201);
    const eintrag = (await eintragRes.json()) as { id: string };

    await store.erstelleBild({
      id: 'bild-waise-liste',
      listeId: 'liste-gibts-nicht',
      contentType: 'image/png',
      daten: PNG_BYTES,
      erstelltVonUserId: 'user-max',
      erstelltAm: new Date().toISOString(),
      eintragId: 'eintrag-alt',
    });
    await store.erstelleBild({
      id: 'bild-abgelaufen-mongo',
      listeId: 'liste-wg-haushalt',
      contentType: 'image/png',
      daten: PNG_BYTES,
      erstelltVonUserId: 'user-max',
      erstelltAm: new Date(Date.now() - 60_000).toISOString(),
      laeuftAbAm: new Date(Date.now() - 1_000),
    });
    await store.erstelleBild({
      id: 'bild-unreferenziert-gebunden',
      listeId: 'liste-wg-haushalt',
      contentType: 'image/png',
      daten: PNG_BYTES,
      erstelltVonUserId: 'user-max',
      erstelltAm: new Date().toISOString(),
      eintragId: 'eintrag-gibts-nicht-mehr',
    });
    await store.erstelleBild({
      id: 'bild-aktiv-unverknuepft',
      listeId: 'liste-wg-haushalt',
      contentType: 'image/png',
      daten: PNG_BYTES,
      erstelltVonUserId: 'user-max',
      erstelltAm: new Date().toISOString(),
      laeuftAbAm: new Date(Date.now() + 60_000),
    });

    try {
      const bereinigt = await store.bereinigeVerwaisteBilder();
      expect(bereinigt).toBe(3);
      expect(await store.findeBildNachId('bild-waise-liste')).toBeNull();
      expect(await store.findeBildNachId('bild-abgelaufen-mongo')).toBeNull();
      expect(await store.findeBildNachId('bild-unreferenziert-gebunden')).toBeNull();
      expect(await store.findeBildNachId('bild-aktiv-unverknuepft')).not.toBeNull();
      expect(await store.findeBildNachId(hochgeladen.id)).not.toBeNull();
    } finally {
      await store.loescheBild('bild-aktiv-unverknuepft');
      await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`, {
        method: 'DELETE',
        headers: { Cookie: cookie },
      });
    }
  });

  it('hält die Upload-Quote bei parallelen Bild-Uploads atomar per Slot-Index ein', async () => {
    const cookie = await anmelden('max@wg-koblenz.de');
    const listeRes = await fetch(`${baseUrl}/api/listen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Parallele-Upload-Quote' }),
    });
    expect(listeRes.status).toBe(201);
    const liste = (await listeRes.json()) as PflegeListeAntwort;

    try {
      const antworten = await Promise.all(
        Array.from({ length: 14 }, () =>
          fetch(`${baseUrl}/api/listen/${liste.id}/bilder`, {
            method: 'POST',
            headers: { 'Content-Type': 'image/png', Cookie: cookie },
            body: PNG_BYTES,
          }),
        ),
      );

      const statusCodes = antworten.map((r) => r.status);
      const erfolgreich = statusCodes.filter((s) => s === 201).length;
      const begrenzt = statusCodes.filter((s) => s === 429).length;
      expect(erfolgreich).toBe(10);
      expect(begrenzt).toBe(4);
      const bestand = await store.zaehleBilderFuerListe(liste.id);
      expect(bestand.unverknuepft).toBe(10);
    } finally {
      await fetch(`${baseUrl}/api/listen/${liste.id}`, {
        method: 'DELETE',
        headers: { Cookie: cookie },
      });
    }
  });

  it('schützt parallele PUT-Foto-Änderungen atomar gegen Löschen aktiver Bilder und verwaiste Uploads', async () => {
    const cookie = await anmelden('max@wg-koblenz.de');
    const listeRes = await fetch(`${baseUrl}/api/listen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Paralleler-Foto-Tausch' }),
    });
    expect(listeRes.status).toBe(201);
    const liste = (await listeRes.json()) as PflegeListeAntwort;

    const bildHochladen = async () => {
      const res = await fetch(`${baseUrl}/api/listen/${liste.id}/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', Cookie: cookie },
        body: PNG_BYTES,
      });
      expect(res.status).toBe(201);
      return (await res.json()) as { id: string; url: string };
    };

    try {
      const bildA = await bildHochladen();
      const bildB = await bildHochladen();
      const bildC = await bildHochladen();

      const basisEintrag = {
        name: 'Monstera Paralleltest',
        kategorie: 'pflanze',
        standort: 'Wohnzimmer',
        aufgabe: 'Gießen',
        intervall: { typ: 'woechentlich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 5 },
      };

      const angelegtRes = await fetch(`${baseUrl}/api/listen/${liste.id}/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ ...basisEintrag, foto: bildA.url }),
      });
      expect(angelegtRes.status).toBe(201);
      const eintrag = (await angelegtRes.json()) as { id: string };

      // Hält die beiden PUT-Anfragen vor bindeBildAnEintrag kurz zusammen,
      // damit beide sicher dasselbe Ausgangsfoto lesen und um den CAS-Update konkurrieren.
      let barriereAktiv = true;
      let ankoemmlinge = 0;
      let barriereFreigeben: (() => void) | undefined;
      let barriereTimer: ReturnType<typeof setTimeout> | undefined;
      const barriereVersprechen = new Promise<void>((resolve) => {
        barriereFreigeben = () => {
          if (barriereTimer !== undefined) {
            clearTimeout(barriereTimer);
            barriereTimer = undefined;
          }
          resolve();
        };
        barriereTimer = setTimeout(() => {
          barriereTimer = undefined;
          resolve();
        }, 2_000);
      });

      const barriereStore = new Proxy(store, {
        get(target, prop, receiver) {
          if (prop === 'bindeBildAnEintrag') {
            return async (
              bildId: string,
              zielListeId: string,
              eintragId: string,
              jetzt?: Date,
            ): Promise<boolean> => {
              if (barriereAktiv) {
                ankoemmlinge += 1;
                if (ankoemmlinge >= 2) {
                  barriereAktiv = false;
                  barriereFreigeben?.();
                } else {
                  await barriereVersprechen;
                }
              }
              return target.bindeBildAnEintrag(bildId, zielListeId, eintragId, jetzt);
            };
          }
          const wert: unknown = Reflect.get(target, prop, target);
          return typeof wert === 'function' ? wert.bind(target) : (wert ?? Reflect.get(target, prop, receiver));
        },
      });

      const barriereApp = createApp(barriereStore, { rateLimit: false });
      let barriereServer!: Server;
      await new Promise<void>((resolve) => {
        barriereServer = barriereApp.listen(0, '127.0.0.1', () => resolve());
      });

      try {
        const barriereUrl = `http://127.0.0.1:${(barriereServer.address() as AddressInfo).port}`;

        const [putB, putC] = await Promise.all([
          fetch(`${barriereUrl}/api/listen/${liste.id}/eintraege/${eintrag.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ ...basisEintrag, name: 'Variante B', foto: bildB.url }),
          }),
          fetch(`${barriereUrl}/api/listen/${liste.id}/eintraege/${eintrag.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ ...basisEintrag, name: 'Variante C', foto: bildC.url }),
          }),
        ]);

        expect(ankoemmlinge).toBe(2);
        expect([putB.status, putC.status].sort((a, b) => a - b)).toEqual([200, 409]);

        const gewinnerBild = putB.status === 200 ? bildB : bildC;
        const verliererBild = putB.status === 200 ? bildC : bildB;

        // Nur das Gewinner-Foto bleibt abrufbar; das alte Foto A und das Verlierer-Foto wurden gelöscht.
        expect(
          (await fetch(`${baseUrl}${gewinnerBild.url}`, { headers: { Cookie: cookie } })).status,
        ).toBe(200);
        expect((await fetch(`${baseUrl}${bildA.url}`, { headers: { Cookie: cookie } })).status).toBe(
          404,
        );
        expect(
          (await fetch(`${baseUrl}${verliererBild.url}`, { headers: { Cookie: cookie } })).status,
        ).toBe(404);
        expect(await store.zaehleBilderFuerListe(liste.id)).toEqual({
          gesamt: 1,
          unverknuepft: 0,
        });
      } finally {
        barriereFreigeben?.();
        await new Promise<void>((resolve, reject) => {
          barriereServer.close((err) => (err ? reject(err) : resolve()));
        });
      }
    } finally {
      await fetch(`${baseUrl}/api/listen/${liste.id}`, {
        method: 'DELETE',
        headers: { Cookie: cookie },
      });
    }
  });

  it('nutzt Indizes für nameNormalisiert und zugangscodes.code (inkl. Legacy-Backfill) sowie gezieltes $set bei /erledigt', async () => {
    const db = store.getDb();

    // Legacy-Benutzer ohne nameNormalisiert einfügen und Backfill durch erstelleIndizes() prüfen
    const legacyId = 'user-legacy-index';
    await db.collection('benutzer').insertOne({
      id: legacyId,
      name: 'Erika Muster',
      email: 'erika.legacy@beispiel.de',
      passwortHash: (await store.findeBenutzerNachEmail('max@wg-koblenz.de'))!.passwortHash,
      erstelltAm: new Date().toISOString(),
    });
    await store.erstelleIndizes();

    const legacyDoc = await db.collection('benutzer').findOne({ id: legacyId });
    expect(legacyDoc?.nameNormalisiert).toBe('erika muster');

    // Case-insensitiver Login über den Index liefert 200; ein zweiter Nutzer mit gleichem Namen liefert 401 (kein 409)
    const loginLegacy = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kennung: 'eRiKa MuStEr', passwort: DEMO_PASSWORT }),
    });
    expect(loginLegacy.status).toBe(200);

    const zweiter = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Erika Muster',
        email: 'erika.zwei@beispiel.de',
        passwort: DEMO_PASSWORT,
      }),
    });
    expect(zweiter.status).toBe(201);

    const mehrdeutigLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kennung: 'Erika Muster', passwort: DEMO_PASSWORT }),
    });
    expect(mehrdeutigLogin.status).toBe(401);

    // Query-Plan für zugangscodes.code nutzt einen Index-Scan (kein Collection-Scan)
    const erklaerung = await db
      .collection('listen')
      .find({ 'zugangscodes.code': 'WG-4K9M' })
      .explain('queryPlanner');
    expect(JSON.stringify(erklaerung)).toContain('IXSCAN');

    // Unnormalisiert direkt in MongoDB eingetragener Code wird ohne Collection-Scan-Fallback nicht gefunden
    const maxCookie = await anmelden('max@wg-koblenz.de');
    const rohListeRes = await fetch(`${baseUrl}/api/listen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
      body: JSON.stringify({ name: 'Erledigt-Set-Test' }),
    });
    expect(rohListeRes.status).toBe(201);
    const rohListe = (await rohListeRes.json()) as PflegeListeAntwort;

    try {
      await db.collection<Pick<PflegeListeAntwort, 'id' | 'zugangscodes'>>('listen').updateOne(
        { id: rohListe.id },
        {
          $push: {
            zugangscodes: {
              id: 'code-unnorm',
              code: 'klein-99',
              erstelltAm: new Date().toISOString(),
              erstelltVonName: 'Max',
            },
          },
        },
      );
      const beitrittUnnorm = await fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({ code: 'KLEIN-99' }),
      });
      expect(beitrittUnnorm.status).toBe(404);

      // Parallele Standort-/Foto-Änderung wird durch gezieltes $set bei /erledigt nicht überschrieben
      const eintragRes = await fetch(`${baseUrl}/api/listen/${rohListe.id}/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Farn',
          kategorie: 'pflanze',
          standort: 'Alt',
          aufgabe: 'Sprühen',
          intervall: { typ: 'taeglich', uhrzeiten: ['09:00'], wochentage: [0, 1, 2, 3, 4, 5, 6], woechentag: 0 },
        }),
      });
      expect(eintragRes.status).toBe(201);
      const eintrag = (await eintragRes.json()) as PflegeEintrag;

      const proxyStore = new Proxy(store, {
        get(target, prop, receiver) {
          if (prop === 'aktualisiereEintragErledigt') {
            return async (
              listeId: string,
              eintragId: string,
              aenderungen: Parameters<MongoPflegeStore['aktualisiereEintragErledigt']>[2],
            ) => {
              await db.collection('listen').updateOne(
                { id: listeId, 'eintraege.id': eintragId },
                {
                  $set: {
                    'eintraege.$.standort': 'Neu (parallel)',
                    'eintraege.$.foto': '/images/monstera-fensterbank.webp',
                  },
                },
              );
              return target.aktualisiereEintragErledigt(listeId, eintragId, aenderungen);
            };
          }
          const wert: unknown = Reflect.get(target, prop, target);
          return typeof wert === 'function' ? wert.bind(target) : (wert ?? Reflect.get(target, prop, receiver));
        },
      });
      const proxyApp = createApp(proxyStore, { rateLimit: false });
      let proxyServer!: Server;
      await new Promise<void>((resolve) => {
        proxyServer = proxyApp.listen(0, '127.0.0.1', () => resolve());
      });
      try {
        const proxyUrl = `http://127.0.0.1:${(proxyServer.address() as AddressInfo).port}`;
        const erledigtRes = await fetch(
          `${proxyUrl}/api/listen/${rohListe.id}/eintraege/${eintrag.id}/erledigt`,
          { method: 'POST', headers: { Cookie: maxCookie } },
        );
        expect(erledigtRes.status).toBe(200);
        const aktualisiert = (await erledigtRes.json()) as PflegeEintrag;
        expect(aktualisiert.standort).toBe('Neu (parallel)');
        expect(aktualisiert.foto).toBe('/images/monstera-fensterbank.webp');
        expect(aktualisiert.zuletztErledigtVon).toBe('Max');
      } finally {
        await new Promise<void>((resolve, reject) => {
          proxyServer.close((err) => (err ? reject(err) : resolve()));
        });
      }
    } finally {
      await fetch(`${baseUrl}/api/listen/${rohListe.id}`, {
        method: 'DELETE',
        headers: { Cookie: maxCookie },
      });
      await db.collection('benutzer').deleteMany({
        email: { $in: ['erika.legacy@beispiel.de', 'erika.zwei@beispiel.de'] },
      });
    }
  });
});
