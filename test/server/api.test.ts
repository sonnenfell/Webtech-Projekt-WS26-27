// @vitest-environment node
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app.ts';
import {
  hashPasswort,
  parseCookies,
  pruefePasswort,
  SESSION_COOKIE_NAME,
} from '../../server/auth.ts';
import { DEMO_PASSWORT, seedWennLeer } from '../../server/seed.ts';
import { sollDemoSeeden } from '../../server/server.ts';
import type { BildUploadAntwort, PflegeEintrag, PflegeListeAntwort, Zugangscode } from '../../server/types.ts';
import { MAX_UNVERKNUEPFTE_BILDER_PRO_LISTE } from '../../server/validation.ts';
import { InMemoryPflegeStore } from './memoryStore.ts';

function extrahiereCookiePaar(response: Response): string {
  const setCookie = response.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0] ?? '';
}

const PNG_TEST_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

const JPEG_TEST_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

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

  describe('Basis, CORS, Proxy, Seeding & Rate-Limiting', () => {
    it('liefert 200 auf GET /api/health', async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'ok' });
    });

    it('setzt CORS-Header gezielt für erlaubte Origins und niemals "*"', async () => {
      const erlaubt = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'http://localhost:5173' },
      });
      expect(erlaubt.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
      expect(erlaubt.headers.get('access-control-allow-credentials')).toBe('true');

      const fremd = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'https://evil.example' },
      });
      expect(fremd.headers.get('access-control-allow-origin')).toBeNull();
      expect(erlaubt.headers.get('x-content-type-options')).toBe('nosniff');
      expect(erlaubt.headers.get('x-frame-options')).toBe('DENY');
      expect(erlaubt.headers.get('referrer-policy')).toBe('no-referrer');
    });

    it('blockt schreibende Anfragen von unerlaubten Origins aktiv mit 403 (CSRF-Schutz)', async () => {
      const maxCookie = await anmeldenAls('Max');
      const vorher = (await (
        await fetch(`${baseUrl}/api/listen`, { headers: { Cookie: maxCookie } })
      ).json()) as PflegeListeAntwort[];

      const angriff = await fetch(`${baseUrl}/api/listen`, {
        method: 'POST',
        headers: {
          Cookie: maxCookie,
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Böse Liste' }),
      });
      expect(angriff.status).toBe(403);

      const nachher = (await (
        await fetch(`${baseUrl}/api/listen`, { headers: { Cookie: maxCookie } })
      ).json()) as PflegeListeAntwort[];
      expect(nachher).toHaveLength(vorher.length);
    });

    it('erlaubt mehrere CORS-Origins für Web, Expo Dev und Expo Container (8080/8081/8082)', async () => {
      const multiApp = createApp(store, {
        allowedOrigins: [
          'http://localhost:8080',
          'http://localhost:8081',
          'http://localhost:8082',
        ],
      });
      let multiServer!: Server;
      await new Promise<void>((resolve) => {
        multiServer = multiApp.listen(0, '127.0.0.1', () => resolve());
      });
      try {
        const multiUrl = `http://127.0.0.1:${(multiServer.address() as AddressInfo).port}`;
        for (const origin of [
          'http://localhost:8080',
          'http://localhost:8081',
          'http://localhost:8082',
        ]) {
          const res = await fetch(`${multiUrl}/api/health`, { headers: { Origin: origin } });
          expect(res.headers.get('access-control-allow-origin')).toBe(origin);
          expect(res.headers.get('access-control-allow-credentials')).toBe('true');
        }
        const abgelehnt = await fetch(`${multiUrl}/api/health`, {
          headers: { Origin: 'http://localhost:9999' },
        });
        expect(abgelehnt.headers.get('access-control-allow-origin')).toBeNull();

        // CORS-Preflight (OPTIONS) für Expo-Web-Container (Port 8082) mit Dual-Auth-Headern
        const preflight = await fetch(`${multiUrl}/api/auth/login`, {
          method: 'OPTIONS',
          headers: {
            Origin: 'http://localhost:8082',
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'content-type, authorization, x-auth-mode',
          },
        });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get('access-control-allow-origin')).toBe('http://localhost:8082');
        expect(preflight.headers.get('access-control-allow-credentials')).toBe('true');
        const allowHeaders = (preflight.headers.get('access-control-allow-headers') ?? '').toLowerCase();
        expect(allowHeaders).toContain('content-type');
        expect(allowHeaders).toContain('authorization');
        expect(allowHeaders).toContain('x-auth-mode');
      } finally {
        await new Promise<void>((resolve, reject) => {
          multiServer.close((err) => (err ? reject(err) : resolve()));
        });
      }
    });

    it('unterstützt den vollständigen nativen Mobile-Workflow per Bearer-Token ohne Cookies oder Origin', async () => {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Mode': 'bearer',
        },
        body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
      });
      expect(loginRes.status).toBe(200);
      const loginDaten = (await loginRes.json()) as { token?: string };
      expect(typeof loginDaten.token).toBe('string');
      const authHeader = { Authorization: `Bearer ${loginDaten.token}` };

      const listenRes = await fetch(`${baseUrl}/api/listen`, { headers: authHeader });
      expect(listenRes.status).toBe(200);
      const listen = (await listenRes.json()) as PflegeListeAntwort[];
      expect(listen.length).toBeGreaterThan(0);

      const bildRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { ...authHeader, 'Content-Type': 'image/png' },
        body: PNG_TEST_BYTES,
      });
      expect(bildRes.status).toBe(201);
      const bild = (await bildRes.json()) as BildUploadAntwort;

      const eintragRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { ...authHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Mobile-Ficus',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: '200 ml gießen',
          intervall: {
            typ: 'taeglich',
            uhrzeiten: ['09:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 0,
          },
          foto: bild.url,
        }),
      });
      expect(eintragRes.status).toBe(201);
      const eintrag = (await eintragRes.json()) as PflegeEintrag;

      const detailRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
        { headers: authHeader },
      );
      expect(detailRes.status).toBe(200);

      const fotoGetRes = await fetch(`${baseUrl}${bild.url}`, { headers: authHeader });
      expect(fotoGetRes.status).toBe(200);
      expect(fotoGetRes.headers.get('cache-control')).toBe('no-store');
      expect(Buffer.from(await fotoGetRes.arrayBuffer())).toEqual(PNG_TEST_BYTES);

      const erledigtRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}/erledigt`,
        { method: 'POST', headers: authHeader },
      );
      expect(erledigtRes.status).toBe(200);

      const delRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
        { method: 'DELETE', headers: authHeader },
      );
      expect(delRes.status).toBe(204);

      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: authHeader,
      });
      expect(logoutRes.status).toBe(204);

      const meNachLogout = await fetch(`${baseUrl}/api/auth/me`, { headers: authHeader });
      expect(meNachLogout.status).toBe(401);
    });

    it('liefert 404 für unbekannte /api-Routen', async () => {
      const res = await fetch(`${baseUrl}/api/nicht-vorhanden`);
      expect(res.status).toBe(404);
      const daten = (await res.json()) as { error: string };
      expect(daten.error).toBeTruthy();
    });

    it('liefert 400 bei ungültigem JSON und 413 bei zu großem Body', async () => {
      const defekt = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"kennung": ',
      });
      expect(defekt.status).toBe(400);

      const zuGross = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'a'.repeat(80_000), passwort: 'x' }),
      });
      expect(zuGross.status).toBe(413);

      // Binäre Bild-Uploads nutzen weiterhin express.raw (MAX_BILD_BYTES) und sind nicht vom 64-KB-JSON-Limit betroffen
      const maxCookie = await anmeldenAls('max@wg-koblenz.de');
      const pngSignatur = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
        0x52,
      ]);
      const grossesPng = Buffer.concat([pngSignatur, Buffer.alloc(80_000)]);
      const bildUpload = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', Cookie: maxCookie },
        body: grossesPng,
      });
      expect(bildUpload.status).toBe(201);
      const { id: bildId } = (await bildUpload.json()) as { id: string };
      await store.loescheBild(bildId);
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

    it('steuert Secure-Cookie über COOKIE_SECURE und ignoriert X-Forwarded-Proto ohne trustProxy', async () => {
      const testeModus = async (
        cookieSecure: 'auto' | boolean,
        forwardedProto?: string,
        trustProxy?: boolean | number | string,
      ): Promise<string> => {
        const tempApp = createApp(store, { cookieSecure, trustProxy });
        let tempServer!: Server;
        await new Promise<void>((resolve) => {
          tempServer = tempApp.listen(0, '127.0.0.1', () => resolve());
        });
        try {
          const adresse = tempServer.address() as AddressInfo;
          const res = await fetch(`http://127.0.0.1:${adresse.port}/api/auth/login`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(forwardedProto ? { 'X-Forwarded-Proto': forwardedProto } : {}),
            },
            body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
          });
          expect(res.status).toBe(200);
          return res.headers.get('set-cookie') ?? '';
        } finally {
          await new Promise<void>((resolve, reject) => {
            tempServer.close((err) => (err ? reject(err) : resolve()));
          });
        }
      };

      expect(await testeModus('auto')).not.toContain('Secure');
      // Ohne explizites trustProxy wird ein gespoofter Proxy-Header ignoriert
      expect(await testeModus('auto', 'https')).not.toContain('Secure');
      // Mit aktiviertem trustProxy (z. B. TRUST_PROXY=1 hinter nginx) greift X-Forwarded-Proto
      expect(await testeModus('auto', 'https', 1)).toContain('; Secure');
      expect(await testeModus(true)).toContain('; Secure');
      expect(await testeModus(false, 'https', 1)).not.toContain('Secure');
    });

    it('steuert Demo-Seeding sauber über SEED_DEMO und NODE_ENV', () => {
      expect(sollDemoSeeden({ SEED_DEMO: 'true', NODE_ENV: 'production' })).toBe(true);
      expect(sollDemoSeeden({ SEED_DEMO: 'false', NODE_ENV: 'development' })).toBe(false);
      expect(sollDemoSeeden({ NODE_ENV: 'production' })).toBe(false);
      expect(sollDemoSeeden({})).toBe(true);
    });

    it('liefert GET /api/config mit demoAktiv passend zu demoAktiv-Option und SEED_DEMO/NODE_ENV', async () => {
      const testeConfig = async (optionen?: { demoAktiv?: boolean }) => {
        const tempApp = createApp(store, optionen);
        let tempServer!: Server;
        await new Promise<void>((resolve) => {
          tempServer = tempApp.listen(0, '127.0.0.1', () => resolve());
        });
        try {
          const url = `http://127.0.0.1:${(tempServer.address() as AddressInfo).port}/api/config`;
          const res = await fetch(url);
          return {
            status: res.status,
            cacheControl: res.headers.get('cache-control'),
            body: (await res.json()) as { demoAktiv: boolean },
          };
        } finally {
          await new Promise<void>((resolve, reject) => {
            tempServer.close((err) => (err ? reject(err) : resolve()));
          });
        }
      };

      expect(await testeConfig({ demoAktiv: true })).toEqual({
        status: 200,
        cacheControl: 'no-store',
        body: { demoAktiv: true },
      });
      expect(await testeConfig({ demoAktiv: false })).toEqual({
        status: 200,
        cacheControl: 'no-store',
        body: { demoAktiv: false },
      });

      const alterSeed = process.env.SEED_DEMO;
      const alterEnv = process.env.NODE_ENV;
      try {
        process.env.SEED_DEMO = 'false';
        process.env.NODE_ENV = 'development';
        expect((await testeConfig()).body).toEqual({ demoAktiv: false });

        delete process.env.SEED_DEMO;
        process.env.NODE_ENV = 'production';
        expect((await testeConfig()).body).toEqual({ demoAktiv: false });

        process.env.SEED_DEMO = 'true';
        expect((await testeConfig()).body).toEqual({ demoAktiv: true });
      } finally {
        if (alterSeed === undefined) delete process.env.SEED_DEMO;
        else process.env.SEED_DEMO = alterSeed;
        if (alterEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = alterEnv;
      }
    });

    it('begrenzt Anmelde- und Beitrittsversuche mit 429 und ignoriert X-Forwarded-For ohne trustProxy', async () => {
      const limitApp = createApp(store, {
        rateLimit: { fensterMs: 60_000, maxAnfragen: 2 },
      });
      let limitServer!: Server;
      await new Promise<void>((resolve) => {
        limitServer = limitApp.listen(0, '127.0.0.1', () => resolve());
      });
      try {
        const limitUrl = `http://127.0.0.1:${(limitServer.address() as AddressInfo).port}`;

        const login1 = await fetch(`${limitUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.1' },
          body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
        });
        expect(login1.status).toBe(200);
        const cookie = extrahiereCookiePaar(login1);

        const login2 = await fetch(`${limitUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.2' },
          body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: 'Falsch' }),
        });
        expect(login2.status).toBe(401);

        // Trotz rotiertem X-Forwarded-For-Header greift das Limit (da trustProxy standardmäßig aus ist)
        const login3 = await fetch(`${limitUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.3' },
          body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
        });
        expect(login3.status).toBe(429);
        expect(Number(login3.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

        // Beitritt besitzt eigenes Rate-Limit-Fenster (maxAnfragen: 2)
        for (let i = 0; i < 2; i += 1) {
          const res = await fetch(`${limitUrl}/api/listen/beitreten`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ code: 'XXXX-9999' }),
          });
          expect(res.status).toBe(404);
        }
        const beitrittLimit = await fetch(`${limitUrl}/api/listen/beitreten`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ code: 'XXXX-9999' }),
        });
        expect(beitrittLimit.status).toBe(429);
        expect(Number(beitrittLimit.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
      } finally {
        await new Promise<void>((resolve, reject) => {
          limitServer.close((err) => (err ? reject(err) : resolve()));
        });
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
    it('hasht Passwörter gesalzen mit scrypt und prüft zeitkonstant', async () => {
      const hash1 = await hashPasswort('Geheim123!');
      const hash2 = await hashPasswort('Geheim123!');
      expect(hash1).not.toBe(hash2);
      expect(hash1).toContain(':');
      expect(await pruefePasswort('Geheim123!', hash1)).toBe(true);
      expect(await pruefePasswort('Falsch123!', hash1)).toBe(false);
    });

    it('registriert mit Location-Header, setzt Cache-Control: no-store und lehnt doppelte E-Mail ab', async () => {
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
      expect(reg.headers.get('location')).toBe('/api/auth/me');
      expect(reg.headers.get('cache-control')).toBe('no-store');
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
      expect(me.headers.get('cache-control')).toBe('no-store');
      expect(((await me.json()) as { benutzer: { email: string } }).benutzer.email).toBe(
        'clara@beispiel.de',
      );

      // Eine zweite Registrierung mit derselben E-Mail-Adresse liefert 409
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

      // Nach dem Abmelden (204) ist dieselbe Sitzung sofort ungültig
      const logout = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookie },
      });
      expect(logout.status).toBe(204);
      expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');

      const meNachLogout = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
      expect(meNachLogout.status).toBe(401);
    });

    it('verhindert 409-Vorab-Enumeration bei mehrdeutigen Benutzernamen und erlaubt normalisierten Namens- sowie E-Mail-Login', async () => {
      const zweiterMax = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Max',
          email: 'max2@beispiel.de',
          passwort: DEMO_PASSWORT,
        }),
      });
      expect(zweiterMax.status).toBe(201);

      const mehrdeutigFalsch = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'Max', passwort: 'FalschesPasswort1!' }),
      });
      expect(mehrdeutigFalsch.status).toBe(401);

      const mehrdeutigKorrekt = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'max', passwort: DEMO_PASSWORT }),
      });
      expect(mehrdeutigKorrekt.status).toBe(401);

      const eindeutigerNameNormalisiert = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'lIsA', passwort: DEMO_PASSWORT }),
      });
      expect(eindeutigerNameNormalisiert.status).toBe(200);

      const perEmail = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'max2@beispiel.de', passwort: DEMO_PASSWORT }),
      });
      expect(perEmail.status).toBe(200);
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

      // Abgelaufene Sitzung direkt im Store prüfen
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

    it('unterstützt Bearer-Auth per X-Auth-Mode: bearer und gibt ohne Header kein Token im Body zurück', async () => {
      // Standard-Web-Login: kein token im JSON-Body (XSS-Schutz)
      const webLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
      });
      expect(webLogin.status).toBe(200);
      const webBody = (await webLogin.json()) as Record<string, unknown>;
      expect(webBody.token).toBeUndefined();

      // Nativer Login mit X-Auth-Mode: bearer liefert Token für Authorization-Header
      const nativeLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Auth-Mode': 'bearer' },
        body: JSON.stringify({ kennung: 'max@wg-koblenz.de', passwort: DEMO_PASSWORT }),
      });
      expect(nativeLogin.status).toBe(200);
      const nativeBody = (await nativeLogin.json()) as { benutzer: { name: string }; token?: string };
      expect(nativeBody.benutzer.name).toBe('Max');
      expect(typeof nativeBody.token).toBe('string');
      expect(nativeBody.token!.length).toBeGreaterThanOrEqual(32);

      const authHeaders = { Authorization: `Bearer ${nativeBody.token}` };
      const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: authHeaders });
      expect(meRes.status).toBe(200);

      const listenRes = await fetch(`${baseUrl}/api/listen`, { headers: authHeaders });
      expect(listenRes.status).toBe(200);

      // Geschütztes Bild über Bearer-Token abrufen
      const uploadRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'image/png' },
        body: PNG_TEST_BYTES,
      });
      expect(uploadRes.status).toBe(201);
      const { url } = (await uploadRes.json()) as BildUploadAntwort;
      const bildRes = await fetch(`${baseUrl}${url}`, { headers: authHeaders });
      expect(bildRes.status).toBe(200);

      // Logout mit Bearer-Token invalidiert die Sitzung
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: authHeaders,
      });
      expect(logoutRes.status).toBe(204);

      const nachLogout = await fetch(`${baseUrl}/api/auth/me`, { headers: authHeaders });
      expect(nachLogout.status).toBe(401);

      // Registrierung mit Bearer-Opt-In liefert ebenfalls Token
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Auth-Mode': 'bearer' },
        body: JSON.stringify({
          name: 'MobilTest',
          email: 'mobil@beispiel.de',
          passwort: DEMO_PASSWORT,
        }),
      });
      expect(regRes.status).toBe(201);
      const regBody = (await regRes.json()) as { token?: string };
      expect(typeof regBody.token).toBe('string');
      expect((await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${regBody.token}` },
      })).status).toBe(200);

      // Ungültiger Authorization-Header darf nicht still auf ein gültiges Cookie zurückfallen
      const maxCookie = extrahiereCookiePaar(webLogin);
      const gemischt = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: maxCookie, Authorization: 'Bearer ungueltiges-token' },
      });
      expect(gemischt.status).toBe(401);
    });

    it('parst Cookies geschützt gegen Prototype-Pollution', () => {
      const cookies = parseCookies('__proto__=polluted; constructor=evil; ok=wert%201');
      expect(Object.getPrototypeOf(cookies)).toBeNull();
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(cookies.ok).toBe('wert 1');
    });
  });

  describe('Listen, Rollen, Listenlöschung & Zugriffsschutz', () => {
    it('blockiert unangemeldete Anfragen an /api/listen mit 401', async () => {
      const res = await fetch(`${baseUrl}/api/listen`);
      expect(res.status).toBe(401);
    });

    it('reichert Mitglieder an, setzt Cache-Control: no-store und blendet Codes für Nicht-Admins aus', async () => {
      const maxCookie = await anmeldenAls('Max');
      const maxRes = await fetch(`${baseUrl}/api/listen`, { headers: { Cookie: maxCookie } });
      expect(maxRes.status).toBe(200);
      expect(maxRes.headers.get('cache-control')).toBe('no-store');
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

      // Max ist in der Büro-Liste nur Mitglied und darf daher keine Zugangscodes sehen
      const buero = maxListen.find((l) => l.id === 'liste-buero')!;
      expect(buero.zugangscodes).toEqual([]);
    });

    it('erlaubt Liste anlegen (201 + Location), GET, PATCH und DELETE mit rollenbasiertem Zugriff', async () => {
      const lisaCookie = await anmeldenAls('Lisa');
      const petraCookie = await anmeldenAls('Petra');
      const erstellt = await fetch(`${baseUrl}/api/listen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({ name: 'Balkon-Oase', beschreibung: 'Sommerpflanzen' }),
      });
      expect(erstellt.status).toBe(201);
      const neueListe = (await erstellt.json()) as PflegeListeAntwort;
      const listeLocation = erstellt.headers.get('location');
      expect(listeLocation).toBe(`/api/listen/${neueListe.id}`);
      expect(neueListe.name).toBe('Balkon-Oase');
      expect(neueListe.mitglieder[0].rolle).toBe('admin');

      // Der Location-Header lässt sich direkt per GET abrufen (200 mit Cache-Control: no-store)
      const getNeu = await fetch(`${baseUrl}${listeLocation}`, {
        headers: { Cookie: lisaCookie },
      });
      expect(getNeu.status).toBe(200);
      expect(getNeu.headers.get('cache-control')).toBe('no-store');
      expect(await getNeu.json()).toEqual(neueListe);

      // Zugriffsprüfung: ohne Sitzung 401, Fremde 403; Mitglieder sehen keine Zugangscodes, Admins schon
      expect((await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`)).status).toBe(401);
      expect(
        (await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`, { headers: { Cookie: petraCookie } }))
          .status,
      ).toBe(403);
      const getWgAlsLisa = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`, {
        headers: { Cookie: lisaCookie },
      });
      expect(getWgAlsLisa.status).toBe(200);
      expect(((await getWgAlsLisa.json()) as PflegeListeAntwort).zugangscodes).toEqual([]);

      // Als normales Mitglied erhält Lisa beim Ändern oder Löschen der Liste 403
      const verboten = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({ name: 'Fremdgeaendert' }),
      });
      expect(verboten.status).toBe(403);

      const delVerboten = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`, {
        method: 'DELETE',
        headers: { Cookie: lisaCookie },
      });
      expect(delVerboten.status).toBe(403);

      // Als Admin darf Max die Liste samt Zugangscodes lesen und per PATCH aktualisieren
      const maxCookie = await anmeldenAls('Max');
      const getWgAlsMax = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt`, {
        headers: { Cookie: maxCookie },
      });
      expect(getWgAlsMax.status).toBe(200);
      expect(
        ((await getWgAlsMax.json()) as PflegeListeAntwort).zugangscodes.length,
      ).toBeGreaterThan(0);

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

      // Lisa darf ihre eigene Liste löschen (204); ein anschließendes GET liefert 404
      const okDelete = await fetch(`${baseUrl}/api/listen/${neueListe.id}`, {
        method: 'DELETE',
        headers: { Cookie: lisaCookie },
      });
      expect(okDelete.status).toBe(204);
      expect(await store.findeListeDokumentNachId(neueListe.id)).toBeNull();
      expect(
        (await fetch(`${baseUrl}${listeLocation}`, { headers: { Cookie: lisaCookie } })).status,
      ).toBe(404);

      // Unbekannte Listen liefern 404, syntaktisch ungültige IDs liefern 400 (bei GET und PATCH)
      expect(
        (await fetch(`${baseUrl}/api/listen/gibts-nicht`, { headers: { Cookie: maxCookie } }))
          .status,
      ).toBe(404);
      expect(
        (await fetch(`${baseUrl}/api/listen/id$ungueltig`, { headers: { Cookie: maxCookie } }))
          .status,
      ).toBe(400);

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

  describe('Ausgelagerter Bild-Upload & Datenschutz', () => {
    it('speichert Bilder binär, prüft Magic Bytes / Listenzugehörigkeit / Eintragsbindung und bereinigt verwaiste Bilder', async () => {
      const maxCookie = await anmeldenAls('Max');
      const lisaCookie = await anmeldenAls('Lisa');
      const petraCookie = await anmeldenAls('Petra');

      // SVG-Uploads werden als nicht unterstütztes Format (415) abgelehnt
      const svgRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/svg+xml', Cookie: maxCookie },
        body: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      });
      expect(svgRes.status).toBe(415);

      // Eine Datei ohne gültige PNG-Magic-Bytes wird mit 400 abgewiesen
      const fakePng = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', Cookie: maxCookie },
        body: Buffer.from('kein-echtes-png'),
      });
      expect(fakePng.status).toBe(400);

      // Inline-Base64-Bilder im JSON-Body sind nicht erlaubt (400)
      const base64Abgelehnt = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Test',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: 'Gießen',
          intervall: { typ: 'taeglich', uhrzeiten: ['08:00'], wochentage: [0], woechentag: 0 },
          foto: 'data:image/png;base64,iVBORw0KGgo=',
        }),
      });
      expect(base64Abgelehnt.status).toBe(400);

      // Gültiges PNG wird mit 201 und passendem Location-Header gespeichert
      const uploadRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', Cookie: lisaCookie },
        body: PNG_TEST_BYTES,
      });
      expect(uploadRes.status).toBe(201);
      const hochgeladen = (await uploadRes.json()) as BildUploadAntwort;
      expect(hochgeladen.id).toMatch(/^bild-/);
      expect(hochgeladen.url).toBe(`/api/bilder/${hochgeladen.id}`);
      expect(uploadRes.headers.get('location')).toBe(hochgeladen.url);

      // Listenmitglied Lisa darf das Foto abrufen; no-store verhindert veraltete Kopien nach Logout oder Löschung
      const getOk = await fetch(`${baseUrl}${hochgeladen.url}`, { headers: { Cookie: lisaCookie } });
      expect(getOk.status).toBe(200);
      expect(getOk.headers.get('content-type')).toContain('image/png');
      expect(getOk.headers.get('cache-control')).toBe('no-store');
      expect(getOk.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await getOk.arrayBuffer())).toEqual(PNG_TEST_BYTES);

      // Nicht-Mitglieder wie Petra erhalten beim Bildabruf 403
      const getFremd = await fetch(`${baseUrl}${hochgeladen.url}`, { headers: { Cookie: petraCookie } });
      expect(getFremd.status).toBe(403);

      // Cross-List-IDOR: Bild aus liste-wg-haushalt darf nicht in liste-buero verknüpft werden
      const crossList = await fetch(`${baseUrl}/api/listen/liste-buero/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Fremdbild-Versuch',
          kategorie: 'pflanze',
          standort: 'Büro',
          aufgabe: 'Gießen',
          intervall: { typ: 'taeglich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 0 },
          foto: hochgeladen.url,
        }),
      });
      expect(crossList.status).toBe(400);

      // Eintrag in passender Liste mit Bild anlegen
      const erstelltRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({
          name: 'Orchidee',
          kategorie: 'pflanze',
          standort: 'Wohnzimmer',
          aufgabe: 'Tauchen',
          intervall: { typ: 'woechentlich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 1 },
          foto: hochgeladen.url,
        }),
      });
      expect(erstelltRes.status).toBe(201);
      const eintrag = (await erstelltRes.json()) as PflegeEintrag;

      // Ein bereits verknüpftes Bild darf nicht an einen zweiten Eintrag gebunden werden (400)
      const zweitVerwendung = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Zweitversuch',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: 'Gießen',
          intervall: { typ: 'taeglich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 0 },
          foto: hochgeladen.url,
        }),
      });
      expect(zweitVerwendung.status).toBe(400);

      // Ein erneutes PUT desselben Eintrags mit seinem bisherigen Bild bleibt erfolgreich (200)
      const putGleichesBild = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
          body: JSON.stringify({
            name: eintrag.name,
            kategorie: eintrag.kategorie,
            standort: 'Wohnzimmer Fensterbank',
            aufgabe: eintrag.aufgabe,
            intervall: eintrag.intervall,
            foto: hochgeladen.url,
          }),
        },
      );
      expect(putGleichesBild.status).toBe(200);

      // Wird das Bild per PUT durch ein neues JPEG ersetzt, entfernt der Server das alte Bild automatisch
      const upload2Res = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg', Cookie: maxCookie },
        body: JPEG_TEST_BYTES,
      });
      expect(upload2Res.status).toBe(201);
      const bild2 = (await upload2Res.json()) as BildUploadAntwort;

      const putRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: eintrag.name,
          kategorie: eintrag.kategorie,
          standort: eintrag.standort,
          aufgabe: eintrag.aufgabe,
          intervall: eintrag.intervall,
          foto: bild2.url,
        }),
      });
      expect(putRes.status).toBe(200);
      expect(
        (await fetch(`${baseUrl}${hochgeladen.url}`, { headers: { Cookie: maxCookie } })).status,
      ).toBe(404);

      // Löschen des Eintrags entfernt auch das verbliebene Bild
      const delRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`, {
        method: 'DELETE',
        headers: { Cookie: maxCookie },
      });
      expect(delRes.status).toBe(204);
      expect((await fetch(`${baseUrl}${bild2.url}`, { headers: { Cookie: maxCookie } })).status).toBe(
        404,
      );
    });

    it('begrenzt unverknüpfte Bild-Uploads pro Liste (429) und lehnt abgelaufene Uploads ab', async () => {
      const maxCookie = await anmeldenAls('Max');

      // Ein abgelaufener Upload liefert beim Abruf 404 und lässt sich nicht mehr verknüpfen (400)
      await store.erstelleBild({
        id: 'bild-abgelaufen',
        listeId: 'liste-wg-haushalt',
        contentType: 'image/png',
        daten: PNG_TEST_BYTES,
        erstelltVonUserId: 'user-max',
        erstelltAm: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        laeuftAbAm: new Date(Date.now() - 1000),
      });

      const getAbgelaufen = await fetch(`${baseUrl}/api/bilder/bild-abgelaufen`, {
        headers: { Cookie: maxCookie },
      });
      expect(getAbgelaufen.status).toBe(404);

      const postAbgelaufen = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Abgelaufen',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: 'Gießen',
          intervall: { typ: 'taeglich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 0 },
          foto: '/api/bilder/bild-abgelaufen',
        }),
      });
      expect(postAbgelaufen.status).toBe(400);

      // Sobald das Limit unverknüpfter Uploads erreicht ist, wird der nächste mit 429 abgewiesen
      for (let i = 0; i < MAX_UNVERKNUEPFTE_BILDER_PRO_LISTE; i += 1) {
        const res = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
          method: 'POST',
          headers: { 'Content-Type': 'image/png', Cookie: maxCookie },
          body: PNG_TEST_BYTES,
        });
        expect(res.status).toBe(201);
      }

      const ueberLimit = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', Cookie: maxCookie },
        body: PNG_TEST_BYTES,
      });
      expect(ueberLimit.status).toBe(429);
    });
  });

  describe('Pflegeeinträge (CRUD, Erledigt, striktes PUT & Validierung)', () => {
    it('unterstützt Erstellen (Location), Lesen, striktes PUT, Erledigen und Löschen', async () => {
      const lisaCookie = await anmeldenAls('Lisa');

      // Bild hochladen für den neuen Eintrag
      const bildRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', Cookie: lisaCookie },
        body: PNG_TEST_BYTES,
      });
      expect(bildRes.status).toBe(201);
      const bild = (await bildRes.json()) as BildUploadAntwort;

      // Erstellen als normales Listenmitglied
      const erstelltRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
        body: JSON.stringify({
          name: 'Kaktus Kurt',
          kategorie: 'pflanze',
          standort: 'Arbeitszimmer',
          aufgabe: 'Wenig gießen',
          intervall: {
            typ: 'woechentlich',
            uhrzeiten: ['10:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 1,
          },
          foto: bild.url,
        }),
      });
      expect(erstelltRes.status).toBe(201);
      const eintrag = (await erstelltRes.json()) as PflegeEintrag;
      expect(erstelltRes.headers.get('location')).toBe(
        `/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
      );
      expect(eintrag.id).toMatch(/^eintrag-/);
      expect(eintrag.zuletztErledigtVon).toBe('Lisa');

      // Neu angelegten Eintrag direkt einzeln abrufen
      const getRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/${eintrag.id}`,
        { headers: { Cookie: lisaCookie } },
      );
      expect(getRes.status).toBe(200);

      // Da die Balkon-Tomaten bald fällig sind, setzt das Erledigen automatisch abgedecktBis
      const erledigtRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/eintrag-tomaten/erledigt`,
        { method: 'POST', headers: { Cookie: lisaCookie } },
      );
      expect(erledigtRes.status).toBe(200);
      const erledigtEintrag = (await erledigtRes.json()) as PflegeEintrag;
      expect(erledigtEintrag.zuletztErledigtVon).toBe('Lisa');
      expect(erledigtEintrag.abgedecktBis).toBeTruthy();

      // Vollständiges PUT mit explizitem foto und abgedecktBis erhält beide Felder
      const mitFeldernRes = await fetch(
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
            foto: erledigtEintrag.foto,
            zuletztErledigtAm: erledigtEintrag.zuletztErledigtAm,
            zuletztErledigtVon: erledigtEintrag.zuletztErledigtVon,
            abgedecktBis: erledigtEintrag.abgedecktBis,
          }),
        },
      );
      expect(mitFeldernRes.status).toBe(200);
      const erhalten = (await mitFeldernRes.json()) as PflegeEintrag;
      expect(erhalten.abgedecktBis).toBe(erledigtEintrag.abgedecktBis);
      expect(erhalten.foto).toBe(erledigtEintrag.foto);

      // Striktes PUT: Weglassen optionaler Felder (foto/abgedecktBis) entfernt diese vollständig
      const ohneOptionaleRes = await fetch(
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
            zuletztErledigtAm: '2026-01-01T08:00:00.000Z',
            zuletztErledigtVon: 'Max',
          }),
        },
      );
      expect(ohneOptionaleRes.status).toBe(200);
      const ersetzt = (await ohneOptionaleRes.json()) as PflegeEintrag;
      expect(ersetzt.standort).toBe('Balkon Westseite');
      expect(ersetzt.foto).toBeUndefined();
      expect(ersetzt.abgedecktBis).toBeUndefined();
      expect(ersetzt.zuletztErledigtVon).toBe('Max');

      // Gezieltes /erledigt-Update überschreibt keine parallel geänderten Standort-/Foto-Felder
      const vorherigerEintrag = (await store.findeListeDokumentNachId('liste-wg-haushalt'))!
        .eintraege.find((e) => e.id === 'eintrag-monstera')!;
      const aktualisiertErledigt = await store.aktualisiereEintragErledigt(
        'liste-wg-haushalt',
        'eintrag-monstera',
        {
          zuletztErledigtAm: '2026-12-23T10:00:00.000Z',
          zuletztErledigtVon: 'Lisa',
          abgedecktBis: null,
          woechentag: 2,
        },
      );
      expect(aktualisiertErledigt?.name).toBe(vorherigerEintrag.name);
      expect(aktualisiertErledigt?.standort).toBe(vorherigerEintrag.standort);
      expect(aktualisiertErledigt?.foto).toBe(vorherigerEintrag.foto);
      expect(aktualisiertErledigt?.zuletztErledigtVon).toBe('Lisa');
      expect(aktualisiertErledigt?.intervall.woechentag).toBe(2);
      expect(aktualisiertErledigt?.abgedecktBis).toBeUndefined();

      // Nach dem Löschen (204) liefert ein weiterer GET-Abruf 404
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

    it('lehnt ungültige Eingaben mit 400 und fremde Benutzer mit 403 ab', async () => {
      const petraCookie = await anmeldenAls('Petra');
      const fremdRes = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/eintraege/eintrag-katze`,
        { headers: { Cookie: petraCookie } },
      );
      expect(fremdRes.status).toBe(403);

      const maxCookie = await anmeldenAls('Max');
      const ungueltigFoto = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
        body: JSON.stringify({
          name: 'Test',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: 'Gießen',
          intervall: { typ: 'taeglich', uhrzeiten: ['08:00'], wochentage: [0], woechentag: 0 },
          foto: 'https://evil.example/bild.png',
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
          aufgabe: 'Gießen',
          intervall: { typ: 'benutzerdefiniert', uhrzeiten: ['08:00'], wochentage: [], woechentag: 0 },
        }),
      });
      expect(leereTage.status).toBe(400);
    });
  });

  describe('Zugangscodes (Erstellen, Location, Einmalcode, 24h-Ablauf, Löschen)', () => {
    it('erlaubt Code-Verwaltung nur für Admins und prüft Einmalcodes sowie 24h-Ablauf', async () => {
      const lisaCookie = await anmeldenAls('Lisa');
      const maxCookie = await anmeldenAls('Max');
      const petraCookie = await anmeldenAls('Petra');

      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes`, {
            method: 'POST',
            headers: { Cookie: lisaCookie },
          })
        ).status,
      ).toBe(403);

      const codeRes = await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes`, {
        method: 'POST',
        headers: { Cookie: maxCookie },
      });
      expect(codeRes.status).toBe(201);
      const neuerCode = (await codeRes.json()) as Zugangscode;
      const codeLocation = codeRes.headers.get('location');
      expect(codeLocation).toBe(`/api/listen/liste-wg-haushalt/codes/${neuerCode.id}`);
      expect(neuerCode.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

      // Der Location-Header liefert für Admins 200 mit no-store, für Mitglieder und Fremde 403
      const getCodeAdmin = await fetch(`${baseUrl}${codeLocation}`, {
        headers: { Cookie: maxCookie },
      });
      expect(getCodeAdmin.status).toBe(200);
      expect(getCodeAdmin.headers.get('cache-control')).toBe('no-store');
      expect(await getCodeAdmin.json()).toEqual(neuerCode);

      expect(
        (await fetch(`${baseUrl}${codeLocation}`, { headers: { Cookie: lisaCookie } })).status,
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}${codeLocation}`, { headers: { Cookie: petraCookie } })).status,
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes/code-gibts-nicht`, {
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes/code$ungueltig`, {
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(400);

      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/codes/${neuerCode.id}`, {
            method: 'DELETE',
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(204);

      expect(
        (await fetch(`${baseUrl}${codeLocation}`, { headers: { Cookie: maxCookie } })).status,
      ).toBe(404);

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

      // Ein nach 24 Stunden abgelaufener Zugangscode wird mit 400 abgelehnt
      await store.fuegeCodeHinzu('liste-wg-haushalt', {
        id: 'code-alt',
        code: 'ALT1-2345',
        erstelltAm: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
        erstelltVonName: 'Max',
      });

      const abgelaufenRes = await fetch(`${baseUrl}/api/listen/beitreten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: petraCookie },
        body: JSON.stringify({ code: 'ALT1-2345' }),
      });
      expect(abgelaufenRes.status).toBe(400);
    });
  });

  describe('Mitgliederverwaltung & Admin-Übergabe', () => {
    it('schützt Admin-Rechte, das letzte Mitglied und erlaubt Rollenübergabe vor Austritt', async () => {
      const maxCookie = await anmeldenAls('Max');
      const lisaCookie = await anmeldenAls('Lisa');

      // Als normales Mitglied darf Lisa weder Max entfernen noch Rollen ändern (403)
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-max`, {
            method: 'DELETE',
            headers: { Cookie: lisaCookie },
          })
        ).status,
      ).toBe(403);

      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-lisa`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: lisaCookie },
            body: JSON.stringify({ rolle: 'admin' }),
          })
        ).status,
      ).toBe(403);

      // Als einziger Admin einer Liste mit zwei Mitgliedern darf Max sich weder entfernen noch herabstufen (400)
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-max`, {
            method: 'DELETE',
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(400);

      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-max`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
            body: JSON.stringify({ rolle: 'mitglied' }),
          })
        ).status,
      ).toBe(400);

      // Admin-Rolle zunächst an Lisa übergeben
      const befoerdern = await fetch(
        `${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-lisa`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: maxCookie },
          body: JSON.stringify({ rolle: 'admin' }),
        },
      );
      expect(befoerdern.status).toBe(200);
      const wgMitZweiAdmins = (await befoerdern.json()) as PflegeListeAntwort;
      expect(wgMitZweiAdmins.mitglieder.find((m) => m.userId === 'user-lisa')?.rolle).toBe('admin');

      // Danach kann Max die Liste selbst verlassen (204)
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-max`, {
            method: 'DELETE',
            headers: { Cookie: maxCookie },
          })
        ).status,
      ).toBe(204);

      // Als letztes verbleibendes Mitglied kann Lisa sich nicht entfernen (400); stattdessen muss die Liste gelöscht werden
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-lisa`, {
            method: 'DELETE',
            headers: { Cookie: lisaCookie },
          })
        ).status,
      ).toBe(400);

      // Das Entfernen eines unbekannten Mitglieds liefert 404
      expect(
        (
          await fetch(`${baseUrl}/api/listen/liste-wg-haushalt/mitglieder/user-unbekannt`, {
            method: 'DELETE',
            headers: { Cookie: lisaCookie },
          })
        ).status,
      ).toBe(404);
    });
  });

  describe('Konsistente 201-Location-Header', () => {
    it('löst alle fünf 201-Location-Header (register, listen, bilder, eintraege, codes) per GET mit 200 auf', async () => {
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'LocationTester',
          email: 'location@beispiel.de',
          passwort: 'SicherPassword1!',
        }),
      });
      expect(regRes.status).toBe(201);
      const regLoc = regRes.headers.get('location');
      expect(regLoc).toBe('/api/auth/me');
      const cookie = extrahiereCookiePaar(regRes);
      expect((await fetch(`${baseUrl}${regLoc}`, { headers: { Cookie: cookie } })).status).toBe(
        200,
      );

      const listeRes = await fetch(`${baseUrl}/api/listen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ name: 'Location-Liste' }),
      });
      expect(listeRes.status).toBe(201);
      const listeLoc = listeRes.headers.get('location');
      expect(listeLoc).toMatch(/^\/api\/listen\/liste-/);
      expect((await fetch(`${baseUrl}${listeLoc}`, { headers: { Cookie: cookie } })).status).toBe(
        200,
      );

      const bildRes = await fetch(`${baseUrl}${listeLoc}/bilder`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', Cookie: cookie },
        body: PNG_TEST_BYTES,
      });
      expect(bildRes.status).toBe(201);
      const bildLoc = bildRes.headers.get('location');
      expect(bildLoc).toMatch(/^\/api\/bilder\/bild-/);
      expect((await fetch(`${baseUrl}${bildLoc}`, { headers: { Cookie: cookie } })).status).toBe(
        200,
      );

      const eintragRes = await fetch(`${baseUrl}${listeLoc}/eintraege`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Location-Pflanze',
          kategorie: 'pflanze',
          standort: 'Flur',
          aufgabe: 'Gießen',
          intervall: { typ: 'taeglich', uhrzeiten: ['09:00'], wochentage: [0], woechentag: 0 },
          foto: bildLoc,
        }),
      });
      expect(eintragRes.status).toBe(201);
      const eintragLoc = eintragRes.headers.get('location');
      expect(eintragLoc).toMatch(/^\/api\/listen\/liste-.*\/eintraege\/eintrag-/);
      expect(
        (await fetch(`${baseUrl}${eintragLoc}`, { headers: { Cookie: cookie } })).status,
      ).toBe(200);

      const codeRes = await fetch(`${baseUrl}${listeLoc}/codes`, {
        method: 'POST',
        headers: { Cookie: cookie },
      });
      expect(codeRes.status).toBe(201);
      const codeLoc = codeRes.headers.get('location');
      expect(codeLoc).toMatch(/^\/api\/listen\/liste-.*\/codes\/code-/);
      expect((await fetch(`${baseUrl}${codeLoc}`, { headers: { Cookie: cookie } })).status).toBe(
        200,
      );
    });
  });
});
