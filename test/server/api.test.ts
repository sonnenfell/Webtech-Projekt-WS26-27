// @vitest-environment node
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app.ts';
import { hashPasswort, pruefePasswort, SESSION_COOKIE_NAME } from '../../server/auth.ts';
import { DEMO_PASSWORT, seedWennLeer } from '../../server/seed.ts';
import type { PflegeEintrag, PflegeListeAntwort, Zugangscode } from '../../server/types.ts';
import { InMemoryPflegeStore } from './memoryStore.ts';

function extrahiereCookiePaar(response: Response): string {
  const setCookie = response.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0] ?? '';
}

describe('PflegeRunde Web-API (In-Memory)', () => {
  let store: InMemoryPflegeStore;
  let server: Server;
  let baseUrl: string;

  async function starteTestServer() {
    store = new InMemoryPflegeStore();
    await seedWennLeer(store);
    const app = createApp(store, {
      allowedOrigins: ['http://localhost:5173', 'http://localhost:4173'],
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const adresse = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${adresse.port}`;
        resolve();
      });
    });
  }

  async function stoppeTestServer() {
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  async function anmeldenAls(kennung: string, passwort = DEMO_PASSWORT): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kennung, passwort }),
    });
    expect(res.status).toBe(200);
    return extrahiereCookiePaar(res);
  }

  afterAll(async () => {
    await stoppeTestServer();
  });

  beforeEach(async () => {
    await stoppeTestServer();
    await starteTestServer();
  });

  describe('Basis, CORS & Fehlerbehandlung', () => {
    it('liefert 200 auf GET /api/health', async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'ok' });
    });

    it('setzt CORS-Header gezielt fuer erlaubte Origins und niemals "*"', async () => {
      const erlaubt = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'http://localhost:5173' },
      });
      expect(erlaubt.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
      expect(erlaubt.headers.get('access-control-allow-credentials')).toBe('true');

      const fremd = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'https://evil.example' },
      });
      expect(fremd.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('liefert 404 fuer unbekannte /api-Routen', async () => {
      const res = await fetch(`${baseUrl}/api/nicht-vorhanden`);
      expect(res.status).toBe(404);
      const daten = (await res.json()) as { error: string };
      expect(daten.error).toBeTruthy();
    });

    it('liefert 400 bei ungueltigem JSON und 413 bei zu grossem Body', async () => {
      const defekt = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"kennung": ',
      });
      expect(defekt.status).toBe(400);

      const zuGross = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'a'.repeat(2_200_000), passwort: 'x' }),
      });
      expect(zuGross.status).toBe(413);
    });

    it('nutzt CORS_ORIGIN-Fallback auch wenn FRONTEND_ORIGIN fehlt oder leer ist', async () => {
      const vorherFrontend = process.env.FRONTEND_ORIGIN;
      const vorherCors = process.env.CORS_ORIGIN;
      let tempServer: Server | undefined;

      try {
        process.env.FRONTEND_ORIGIN = '';
        process.env.CORS_ORIGIN = 'http://localhost:8080';
        const envApp = createApp(store);
        await new Promise<void>((resolve) => {
          tempServer = envApp.listen(0, '127.0.0.1', () => resolve());
        });
        const adresse = tempServer!.address() as AddressInfo;
        const envUrl = `http://127.0.0.1:${adresse.port}`;

        const erlaubt = await fetch(`${envUrl}/api/health`, {
          headers: { Origin: 'http://localhost:8080' },
        });
        expect(erlaubt.headers.get('access-control-allow-origin')).toBe('http://localhost:8080');
        expect(erlaubt.headers.get('access-control-allow-credentials')).toBe('true');

        delete process.env.FRONTEND_ORIGIN;
        const envAppUnset = createApp(store);
        await new Promise<void>((resolve) => {
          tempServer!.close(() => {
            tempServer = envAppUnset.listen(0, '127.0.0.1', () => resolve());
          });
        });
        const adresseUnset = tempServer!.address() as AddressInfo;
        const erlaubtUnset = await fetch(`http://127.0.0.1:${adresseUnset.port}/api/health`, {
          headers: { Origin: 'http://localhost:8080' },
        });
        expect(erlaubtUnset.headers.get('access-control-allow-origin')).toBe(
          'http://localhost:8080',
        );
      } finally {
        if (tempServer) {
          await new Promise<void>((resolve, reject) => {
            tempServer!.close((err) => (err ? reject(err) : resolve()));
          });
        }
        if (vorherFrontend === undefined) {
          delete process.env.FRONTEND_ORIGIN;
        } else {
          process.env.FRONTEND_ORIGIN = vorherFrontend;
        }
        if (vorherCors === undefined) {
          delete process.env.CORS_ORIGIN;
        } else {
          process.env.CORS_ORIGIN = vorherCors;
        }
      }
    });

    it('ignoriert E11000-Duplikatfehler beim parallelen Seeding', async () => {
      const leererStore = new InMemoryPflegeStore();
      const duplikatFehler = Object.assign(new Error('E11000 duplicate key error'), {
        code: 11000,
      });
      const urspruenglichBenutzer = leererStore.erstelleBenutzer.bind(leererStore);
      const urspruenglichListe = leererStore.erstelleListe.bind(leererStore);

      let benutzerAufrufe = 0;
      leererStore.erstelleBenutzer = async (benutzer) => {
        benutzerAufrufe += 1;
        if (benutzerAufrufe === 1) {
          throw duplikatFehler;
        }
        await urspruenglichBenutzer(benutzer);
      };

      let listenAufrufe = 0;
      leererStore.erstelleListe = async (liste) => {
        listenAufrufe += 1;
        if (listenAufrufe === 1) {
          throw duplikatFehler;
        }
        await urspruenglichListe(liste);
      };

      const geseedet = await seedWennLeer(leererStore);
      expect(geseedet).toBe(true);
      expect(await leererStore.zaehleBenutzer()).toBe(3);
      expect(await leererStore.zaehleListen()).toBe(2);
    });
  });

  describe('Passwort-Hashing & Authentifizierung', () => {
    it('hasht Passwoerter gesalzen mit scrypt und prueft zeitkonstant', async () => {
      const hash1 = await hashPasswort('Geheim123!');
      const hash2 = await hashPasswort('Geheim123!');
      expect(hash1).not.toBe(hash2);
      expect(hash1).toContain(':');
      expect(await pruefePasswort('Geheim123!', hash1)).toBe(true);
      expect(await pruefePasswort('Falsch123!', hash1)).toBe(false);
    });

    it('registriert, prueft /me, meldet ab und lehnt doppelte E-Mail mit 409 ab', async () => {
      const reg = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Clara',
          email: 'Clara@Beispiel.de',
          passwort: 'SicherPassword1!',
        }),
      });
      expect(reg.status).toBe(201);
      const setCookie = reg.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).toContain('Max-Age=86400');

      const regBody = (await reg.json()) as { benutzer: Record<string, unknown> };
      expect(regBody.benutzer.name).toBe('Clara');
      expect(regBody.benutzer.email).toBe('clara@beispiel.de');
      expect(regBody.benutzer.passwortHash).toBeUndefined();
      expect(regBody.benutzer.passwort).toBeUndefined();

      const cookie = extrahiereCookiePaar(reg);
      const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
      expect(me.status).toBe(200);
      expect(((await me.json()) as { benutzer: { email: string } }).benutzer.email).toBe(
        'clara@beispiel.de',
      );

      // Doppelte E-Mail -> 409
      const doppelt = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Clara 2',
          email: 'clara@beispiel.de',
          passwort: 'SicherPassword1!',
        }),
      });
      expect(doppelt.status).toBe(409);

      // Logout -> 204 & Sitzung ungueltig
      const logout = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookie },
      });
      expect(logout.status).toBe(204);
      expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');

      const meNachLogout = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
      expect(meNachLogout.status).toBe(401);
    });

    it('erlaubt Login mit Name oder E-Mail, lehnt falsche Daten mit 401 und abgelaufene Sitzung mit 401 ab', async () => {
      const loginName = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'Max', passwort: DEMO_PASSWORT }),
      });
      expect(loginName.status).toBe(200);

      const loginEmailFallback = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'lisa@wg-koblenz.de', passwort: DEMO_PASSWORT }),
      });
      expect(loginEmailFallback.status).toBe(200);

      const falsch = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'Max', passwort: 'Falsch!' }),
      });
      expect(falsch.status).toBe(401);

      const unvollstaendig = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: '' }),
      });
      expect(unvollstaendig.status).toBe(400);

      // Abgelaufene Sitzung direkt im Store pruefen
      await store.erstelleSitzung({
        token: 'abgelaufen-token',
        userId: 'user-max',
        erstelltAm: new Date(Date.now() - 100_000).toISOString(),
        laeuftAbAm: new Date(Date.now() - 1_000),
      });
      const abgelaufen = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=abgelaufen-token` },
      });
      expect(abgelaufen.status).toBe(401);
    });
  });

  describe('Listen, Rollen & Zugriffsschutz', () => {
    it('blockiert unangemeldete Anfragen an /api/listen mit 401', async () => {
      const res = await fetch(`${baseUrl}/api/listen`);
      expect(res.status).toBe(401);
    });

    it('reichert Mitglieder an und blendet Zugangscodes fuer Nicht-Admins aus', async () => {
      const maxCookie = await anmeldenAls('Max');
      const maxRes = await fetch(`${baseUrl}/api/listen`, { headers: { Cookie: maxCookie } });
      expect(maxRes.status).toBe(200);
      const maxListen = (await maxRes.json()) as PflegeListeAntwort[];
      expect(maxListen).toHaveLength(2);

      const wg = maxListen.find((l) => l.id === 'liste-wg-haushalt')!;
      expect(wg.mitglieder[0]).toMatchObject({
        userId: 'user-max',
        name: 'Max',
        email: 'max@wg-koblenz.de',
        rolle: 'admin',
      });
      expect(wg.zugangscodes).toHaveLength(1);

      // Max ist im Buero nur Mitglied -> keine Zugangscodes sichtbar
      const buero = maxListen.find((l) => l.id === 'liste-buero')!;
      expect(buero.zugangscodes).toEqual([]);
    });

    it('erlaubt Liste anlegen (201) und PATCH nur fuer Admins (403 fuer Mitglied / Fremde, 404 unbekannt)', async () => {
      const lisaCookie = await anmeldenAls('Lisa');
      const erstellt = await fetch(`${baseUrl}/api/listen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({ name: 'Balkon-Oase', beschreibung: 'Sommerpflanzen' }),
      });
      expect(erstellt.status).toBe(201);
      const neueListe = (await erstellt.json()) as PflegeListeAntwort;
      expect(neueListe.name).toBe('Balkon-Oase');
      expect(neueListe.mitglieder[0].rolle).toBe('admin');

      // Lisa ist in WG-Haushalt nur Mitglied -> 403
      const verboten = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({ name: 'Fremdgeaendert' }),
      });
      expect(verboten.status).toBe(403);

      // Admin Max darf PATCH ausfuehren -> 200
      const maxCookie = await anmeldenAls('Max');
      const okPatch = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'WG Koblenz Neu',
          codeEinstellungen: { einmalig: true, begrenztAuf24h: false },
        }),
      });
      expect(okPatch.status).toBe(200);
      const gepatcht = (await okPatch.json()) as PflegeListeAntwort;
      expect(gepatcht.name).toBe('WG Koblenz Neu');
      expect(gepatcht.codeEinstellungen).toEqual({ einmalig: true, begrenztAuf24h: false });

      // Unbekannte Liste -> 404, ungueltige ID -> 400
      expect(
        (
          await fetch(`${baseUrl}/api/listen/gibts-nicht`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
            body: JSON.stringify({ name: 'Test' }),
          })
        ).status,
      ).toBe(404);

      expect(
        (
          await fetch(`${baseUrl}/api/listen/id$ungueltig`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
            body: JSON.stringify({ name: 'Test' }),
          })
        ).status,
      ).toBe(400);
    });
  });

  describe('Pflegeeintraege (CRUD, Erledigt, Statuskorrektur & Validierung)', () => {
    it('unterstuetzt Erstellen, Lesen, Bearbeiten, Erledigen, Rueckgaengig via abgedecktBis: null und Loeschen', async () => {
      const lisaCookie = await anmeldenAls('Lisa');

      // Erstellen als normales Listenmitglied
      const erstelltRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({
          name: 'Kaktus Kurt',
          kategorie: 'pflanze',
          standort: 'Arbeitszimmer',
          aufgabe: 'Wenig giessen',
          intervall: {
            typ: 'woechentlich',
            uhrzeiten: ['10:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 1,
          },
          foto: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        }),
      });
      expect(erstelltRes.status).toBe(201);
      const eintrag = (await erstelltRes.json()) as PflegeEintrag;
      expect(eintrag.id).toMatch(/^eintrag-/);
      expect(eintrag.zuletztErledigtVon).toBe('Lisa');

      // Lesen
      const getRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
        { headers: { Cookie: lisaCookie } },
      );
      expect(getRes.status).toBe(200);

      // Als erledigt markieren (Balkon-Tomaten ist in ~3.5h faellig -> setzt abgedecktBis)
      const erledigtRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/eintrag-tomaten/erledigt`,
        { method: 'POST', headers: { Cookie: lisaCookie } },
      );
      expect(erledigtRes.status).toBe(200);
      const erledigtEintrag = (await erledigtRes.json()) as PflegeEintrag;
      expect(erledigtEintrag.zuletztErledigtVon).toBe('Lisa');
      expect(erledigtEintrag.abgedecktBis).toBeTruthy();

      // Bearbeiten ohne Änderung von zuletztErledigtAm erhält abgedecktBis und foto
      const ohneAenderungRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/eintrag-tomaten`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
          body: JSON.stringify({
            name: erledigtEintrag.name,
            kategorie: erledigtEintrag.kategorie,
            standort: 'Balkon Süd-West',
            aufgabe: erledigtEintrag.aufgabe,
            intervall: erledigtEintrag.intervall,
            zuletztErledigtAm: erledigtEintrag.zuletztErledigtAm,
            zuletztErledigtVon: erledigtEintrag.zuletztErledigtVon,
          }),
        },
      );
      expect(ohneAenderungRes.status).toBe(200);
      const erhalten = (await ohneAenderungRes.json()) as PflegeEintrag;
      expect(erhalten.abgedecktBis).toBe(erledigtEintrag.abgedecktBis);
      expect(erhalten.foto).toBe(erledigtEintrag.foto);

      // Rueckgaengig / Statuskorrektur mit abgedecktBis: null und Foto entfernen mit foto: null
      const korrekturRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/eintrag-tomaten`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
          body: JSON.stringify({
            name: erledigtEintrag.name,
            kategorie: erledigtEintrag.kategorie,
            standort: 'Balkon Westseite',
            aufgabe: erledigtEintrag.aufgabe,
            intervall: erledigtEintrag.intervall,
            foto: null,
            zuletztErledigtAm: '2026-01-01T08:00:00.000Z',
            zuletztErledigtVon: 'Max',
            abgedecktBis: null,
          }),
        },
      );
      expect(korrekturRes.status).toBe(200);
      const korrigiert = (await korrekturRes.json()) as PflegeEintrag;
      expect(korrigiert.standort).toBe('Balkon Westseite');
      expect(korrigiert.foto).toBeUndefined();
      expect(korrigiert.abgedecktBis).toBeUndefined();
      expect(korrigiert.zuletztErledigtVon).toBe('Max');

      // Loeschen -> 204, danach 404
      const delRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
        { method: 'DELETE', headers: { Cookie: lisaCookie } },
      );
      expect(delRes.status).toBe(204);

      const nachLoeschen = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
        { headers: { Cookie: lisaCookie } },
      );
      expect(nachLoeschen.status).toBe(404);
    });

    it('lehnt ungueltige Eingaben mit 400 und fremde Benutzer mit 403 ab', async () => {
      const petraCookie = await anmeldenAls('Petra');
      // Petra ist nicht Mitglied von liste-wg-haushalt -> 403
      const fremdRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/eintrag-katze`,
        { headers: { Cookie: petraCookie } },
      );
      expect(fremdRes.status).toBe(403);

      const maxCookie = await anmeldenAls('Max');
      // Ungueltige Kategorie / Uhrzeit / Foto-URL (XSS / SVG)
      const ungueltigFoto = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Test',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: 'Giessen',
          intervall: { typ: 'taeglich', uhrzeiten: ['08:00'], wochentage: [0], woechentag: 0 },
          foto: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        }),
      });
      expect(ungueltigFoto.status).toBe(400);

      const leereTage = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Test',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: 'Giessen',
          intervall: { typ: 'benutzerdefiniert', uhrzeiten: ['08:00'], wochentage: [], woechentag: 0 },
        }),
      });
      expect(leereTage.status).toBe(400);
    });
  });

  describe('Zugangscodes (Erstellen, Einmalcode, 24h-Ablauf, Loeschen)', () => {
    it('erlaubt Code-Verwaltung nur fuer Admins und prueft Einmalcodes sowie 24h-Ablauf', async () => {
      const lisaCookie = await anmeldenAls('Lisa');
      const maxCookie = await anmeldenAls('Max');
      const petraCookie = await anmeldenAls('Petra');

      // Nicht-Admin darf keinen Code erstellen -> 403
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes`, {
            method: 'POST',
            headers: { Cookie: lisaCookie },
          })
        ).status,
      ).toBe(403);

      // Admin erstellt Code -> 201
      const codeRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes`, {
        method: 'POST',
        headers: { Cookie: maxCookie },
      });
      expect(codeRes.status).toBe(201);
      const neuerCode = (await codeRes.json()) as Zugangscode;
      expect(neuerCode.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

      // Admin loescht Code -> 204
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes/${neuerCode.id}`, {
            method: 'DELETE',
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(204);

      // Einmalcode BUERO-7X2P: Lisa tritt bei (200), danach ist Code verbraucht (Petra bekommt 404)
      const beitritt1 = await fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({ code: '  buero-7x2p  ' }),
      });
      expect(beitritt1.status).toBe(200);
      const bueroListe = (await beitritt1.json()) as PflegeListeAntwort;
      expect(bueroListe.id).toBe('liste-buero');
      expect(bueroListe.zugangscodes).toEqual([]);

      const beitritt2 = await fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: petraCookie },
        body: JSON.stringify({ code: 'BUERO-7X2P' }),
      });
      expect(beitritt2.status).toBe(404);

      // Bereits Mitglied -> 409 (Max tritt WEBER-24 bei, danach nochmal -> 409)
      expect(
        (
          await fetch(`${baseUrl}/api/listen/beitreten`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
            body: JSON.stringify({ code: 'WEBER-24' }),
          })
        ).status,
      ).toBe(200);

      expect(
        (
          await fetch(`${baseUrl}/api/listen/beitreten`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
            body: JSON.stringify({ code: 'WEBER-24' }),
          })
        ).status,
      ).toBe(409);

      // 24h abgelaufener Code -> 400
      const wgDoc = (await store.findeListeDokumentNachId('liste-wg-haushalt'))!;
      wgDoc.zugangscodes.push({
        id: 'code-alt',
        code: 'ALT1-2345',
        erstelltAm: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
        erstelltVonName: 'Max',
      });
      await store.aktualisiereListe(wgDoc);

      const abgelaufenRes = await fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: petraCookie },
        body: JSON.stringify({ code: 'ALT1-2345' }),
      });
      expect(abgelaufenRes.status).toBe(400);
    });
  });

  describe('Mitgliederverwaltung', () => {
    it('schuetzt Admin-Rechte, das letzte Mitglied und die einzige Verwaltungsperson', async () => {
      const maxCookie = await anmeldenAls('Max');
      const lisaCookie = await anmeldenAls('Lisa');

      // Lisa (Mitglied) darf Max nicht entfernen -> 403
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-max`, {
            method: 'DELETE',
            headers: { Cookie: lisaCookie },
          })
        ).status,
      ).toBe(403);

      // Max (einziger Admin bei 2 Mitgliedern) darf sich nicht entfernen -> 400
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-max`, {
            method: 'DELETE',
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(400);

      // Lisa darf sich selbst entfernen -> 204
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-lisa`, {
            method: 'DELETE',
            headers: { Cookie: lisaCookie },
          })
        ).status,
      ).toBe(204);

      // Max ist jetzt letztes Mitglied -> darf nicht entfernt werden -> 400
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-max`, {
            method: 'DELETE',
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(400);

      // Unbekanntes Mitglied -> 404
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-unbekannt`, {
            method: 'DELETE',
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(404);
    });
  });
});
