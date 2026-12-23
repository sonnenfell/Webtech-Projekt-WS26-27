import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ErledigtButton } from './components/ErledigtButton';
import { IntervallAuswahl } from './components/IntervallAuswahl';
import type {
  Benutzer,
  IntervallConfig,
  MitgliedRolle,
  PflegeEintrag,
  PflegeListe,
  Zugangscode,
} from './types/pflege';

interface MockServerOptionen {
  startBenutzer?: 'max' | 'lisa' | null;
  netzwerkFehlerAnzahl?: number;
  demoAktiv?: boolean;
}

const BENUTZER_MAP: Record<string, Benutzer> = {
  'user-max': { id: 'user-max', name: 'Max', email: 'max@wg-koblenz.de' },
  'user-lisa': { id: 'user-lisa', name: 'Lisa', email: 'lisa@wg-koblenz.de' },
  'user-tom': { id: 'user-tom', name: 'Tom', email: 'tom@buero-koblenz.de' },
  'user-petra': { id: 'user-petra', name: 'Petra', email: 'petra@nachbarschaft.de' },
};

function erstelleTestListen(): PflegeListe[] {
  const jetztIso = new Date().toISOString();
  const vorEinerStundeIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  return [
    {
      id: 'liste-wg',
      name: 'WG-Haushalt',
      beschreibung: 'Gemeinsame Wohnung',
      mitglieder: [
        {
          userId: 'user-max',
          name: 'Max',
          email: 'max@wg-koblenz.de',
          rolle: 'admin',
          beigetretenAm: vorEinerStundeIso,
        },
        {
          userId: 'user-lisa',
          name: 'Lisa',
          email: 'lisa@wg-koblenz.de',
          rolle: 'mitglied',
          beigetretenAm: vorEinerStundeIso,
        },
      ],
      codeEinstellungen: { einmalig: false, begrenztAuf24h: true },
      zugangscodes: [
        {
          id: 'code-wg-1',
          code: 'WG-1234',
          erstelltAm: jetztIso,
          erstelltVonName: 'Max',
        },
      ],
      eintraege: [
        {
          id: 'eintrag-minka',
          name: 'Katze Minka',
          kategorie: 'haustier',
          standort: 'Küche',
          aufgabe: 'Füttern',
          intervall: {
            typ: 'taeglich',
            uhrzeiten: ['08:00', '18:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 0,
          },
          zuletztErledigtAm: vorEinerStundeIso,
          zuletztErledigtVon: 'Lisa',
        },
      ],
    },
    {
      id: 'liste-buero',
      name: 'Büro-Pflanzen (Etage 2)',
      beschreibung: 'Büro',
      mitglieder: [
        {
          userId: 'user-max',
          name: 'Max',
          email: 'max@wg-koblenz.de',
          rolle: 'admin',
          beigetretenAm: vorEinerStundeIso,
        },
        {
          userId: 'user-tom',
          name: 'Tom',
          email: 'tom@buero-koblenz.de',
          rolle: 'mitglied',
          beigetretenAm: vorEinerStundeIso,
        },
      ],
      codeEinstellungen: { einmalig: true, begrenztAuf24h: true },
      zugangscodes: [
        {
          id: 'code-buero-1',
          code: 'BUERO-7X2P',
          erstelltAm: jetztIso,
          erstelltVonName: 'Max',
        },
      ],
      eintraege: [
        {
          id: 'eintrag-monstera',
          name: 'Monstera',
          kategorie: 'pflanze',
          standort: 'Besprechungsraum',
          aufgabe: 'Gießen',
          intervall: {
            typ: 'woechentlich',
            uhrzeiten: ['10:00'],
            wochentage: [0, 1, 2, 3, 4, 5, 6],
            woechentag: 2,
          },
          zuletztErledigtAm: vorEinerStundeIso,
          zuletztErledigtVon: 'Max',
        },
      ],
    },
    {
      id: 'liste-weber',
      name: 'Urlaubsvertretung (Familie Weber)',
      mitglieder: [
        {
          userId: 'user-petra',
          name: 'Petra',
          email: 'petra@nachbarschaft.de',
          rolle: 'admin',
          beigetretenAm: vorEinerStundeIso,
        },
      ],
      codeEinstellungen: { einmalig: false, begrenztAuf24h: true },
      zugangscodes: [
        {
          id: 'code-weber-1',
          code: 'WEBER-24',
          erstelltAm: jetztIso,
          erstelltVonName: 'Petra',
        },
      ],
      eintraege: [],
    },
  ];
}

function jsonResponse(status: number, body?: unknown): Response {
  if (status === 204) {
    return new Response(null, { status: 204 });
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function extrahiereHeaderMap(headersInit?: HeadersInit): Record<string, string> {
  const map: Record<string, string> = {};
  if (!headersInit) return map;
  new Headers(headersInit).forEach((wert, schluessel) => {
    map[schluessel.toLowerCase()] = wert;
  });
  return map;
}

function erstelleMockFetch(optionen: MockServerOptionen = {}) {
  let aktiverBenutzer: Benutzer | null =
    optionen.startBenutzer === 'max'
      ? BENUTZER_MAP['user-max']
      : optionen.startBenutzer === 'lisa'
        ? BENUTZER_MAP['user-lisa']
        : null;
  let verbleibendeNetzwerkFehler = optionen.netzwerkFehlerAnzahl ?? 0;
  let listen = erstelleTestListen();
  let zaehler = 1;

  const aufrufe: Array<{
    method: string;
    path: string;
    body?: unknown;
    headers: Record<string, string>;
  }> = [];

  const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const path = new URL(url).pathname;
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = extrahiereHeaderMap(init?.headers);
    const body =
      typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : undefined;

    aufrufe.push({ method, path, body, headers });

    if (verbleibendeNetzwerkFehler > 0) {
      verbleibendeNetzwerkFehler -= 1;
      throw new TypeError('Failed to fetch');
    }

    // Öffentliche Konfiguration
    if (method === 'GET' && path === '/api/config') {
      return jsonResponse(200, { demoAktiv: optionen.demoAktiv ?? true });
    }

    // Auth-Endpunkte
    if (method === 'GET' && path === '/api/auth/me') {
      if (!aktiverBenutzer) {
        return jsonResponse(401, { error: 'Nicht angemeldet.' });
      }
      return jsonResponse(200, { benutzer: aktiverBenutzer });
    }

    if (method === 'POST' && path === '/api/auth/login') {
      const { kennung, passwort } = body as { kennung: string; passwort: string };
      const treffer = Object.values(BENUTZER_MAP).find(
        (b) =>
          (b.email.toLowerCase() === kennung.toLowerCase() ||
            b.name.toLowerCase() === kennung.toLowerCase()) &&
          passwort === 'Pflege123!',
      );
      if (!treffer) {
        return jsonResponse(401, { error: 'Ungültige Zugangsdaten.' });
      }
      aktiverBenutzer = treffer;
      return jsonResponse(200, { benutzer: treffer });
    }

    if (method === 'POST' && path === '/api/auth/logout') {
      aktiverBenutzer = null;
      return jsonResponse(204);
    }

    if (!aktiverBenutzer) {
      return jsonResponse(401, { error: 'Nicht angemeldet.' });
    }

    // Listen abrufen
    if (method === 'GET' && path === '/api/listen') {
      const eigene = listen.filter((l) =>
        l.mitglieder.some((m) => m.userId === aktiverBenutzer?.id),
      );
      return jsonResponse(200, eigene);
    }

    // Neue Liste erstellen
    if (method === 'POST' && path === '/api/listen') {
      const { name, beschreibung } = body as { name: string; beschreibung?: string };
      const neu: PflegeListe = {
        id: `liste-neu-${zaehler++}`,
        name,
        beschreibung,
        mitglieder: [
          {
            userId: aktiverBenutzer.id,
            name: aktiverBenutzer.name,
            email: aktiverBenutzer.email,
            rolle: 'admin',
            beigetretenAm: new Date().toISOString(),
          },
        ],
        codeEinstellungen: { einmalig: false, begrenztAuf24h: true },
        zugangscodes: [],
        eintraege: [],
      };
      listen = [...listen, neu];
      return jsonResponse(201, neu);
    }

    // Liste beitreten
    if (method === 'POST' && path === '/api/listen/beitreten') {
      const { code } = body as { code: string };
      const norm = code.trim().toUpperCase();
      const ziel = listen.find((l) => l.zugangscodes.some((c) => c.code.toUpperCase() === norm));
      if (!ziel) {
        return jsonResponse(404, {
          error: 'Dieser Zugangscode ist ungültig oder bereits abgelaufen.',
        });
      }
      if (ziel.mitglieder.some((m) => m.userId === aktiverBenutzer?.id)) {
        return jsonResponse(409, { error: 'Du bist bereits Mitglied dieser Liste.' });
      }
      const aktualisiert: PflegeListe = {
        ...ziel,
        mitglieder: [
          ...ziel.mitglieder,
          {
            userId: aktiverBenutzer.id,
            name: aktiverBenutzer.name,
            email: aktiverBenutzer.email,
            rolle: 'mitglied',
            beigetretenAm: new Date().toISOString(),
          },
        ],
        zugangscodes: ziel.codeEinstellungen.einmalig
          ? ziel.zugangscodes.filter((c) => c.code.toUpperCase() !== norm)
          : ziel.zugangscodes,
      };
      listen = listen.map((l) => (l.id === ziel.id ? aktualisiert : l));
      return jsonResponse(200, aktualisiert);
    }

    // Liste aktualisieren / löschen
    const listeMatch = /^\/api\/listen\/([^/]+)$/.exec(path);
    if (method === 'PATCH' && listeMatch) {
      const listeId = decodeURIComponent(listeMatch[1]);
      const ziel = listen.find((l) => l.id === listeId);
      if (!ziel) return jsonResponse(404, { error: 'Liste nicht gefunden.' });
      const mitglied = ziel.mitglieder.find((m) => m.userId === aktiverBenutzer?.id);
      if (mitglied?.rolle !== 'admin') {
        return jsonResponse(403, { error: 'Nur Administratoren dürfen diese Aktion ausführen.' });
      }
      const patch = body as Partial<Pick<PflegeListe, 'name' | 'beschreibung' | 'codeEinstellungen'>>;
      const aktualisiert: PflegeListe = { ...ziel, ...patch };
      listen = listen.map((l) => (l.id === listeId ? aktualisiert : l));
      return jsonResponse(200, aktualisiert);
    }

    if (method === 'DELETE' && listeMatch) {
      const listeId = decodeURIComponent(listeMatch[1]);
      const ziel = listen.find((l) => l.id === listeId);
      if (!ziel) return jsonResponse(404, { error: 'Liste nicht gefunden.' });
      const mitglied = ziel.mitglieder.find((m) => m.userId === aktiverBenutzer?.id);
      if (mitglied?.rolle !== 'admin') {
        return jsonResponse(403, { error: 'Nur Administratoren dürfen diese Aktion ausführen.' });
      }
      listen = listen.filter((l) => l.id !== listeId);
      return jsonResponse(204);
    }

    // Bild hochladen
    const postBildMatch = /^\/api\/listen\/([^/]+)\/bilder$/.exec(path);
    if (method === 'POST' && postBildMatch) {
      const id = `bild-test-${zaehler++}`;
      return jsonResponse(201, { id, url: `/api/bilder/${id}` });
    }

    // Eintrag erstellen
    const postEintragMatch = /^\/api\/listen\/([^/]+)\/eintraege$/.exec(path);
    if (method === 'POST' && postEintragMatch) {
      const listeId = decodeURIComponent(postEintragMatch[1]);
      const ziel = listen.find((l) => l.id === listeId);
      if (!ziel) return jsonResponse(404, { error: 'Liste nicht gefunden.' });
      const daten = body as Omit<PflegeEintrag, 'id' | 'zuletztErledigtAm' | 'zuletztErledigtVon'>;
      const neu: PflegeEintrag = {
        ...daten,
        id: `eintrag-neu-${zaehler++}`,
        zuletztErledigtAm: new Date().toISOString(),
        zuletztErledigtVon: aktiverBenutzer.name,
      };
      listen = listen.map((l) =>
        l.id === listeId ? { ...l, eintraege: [neu, ...l.eintraege] } : l,
      );
      return jsonResponse(201, neu);
    }

    // Eintrag erledigt markieren
    const erledigtMatch = /^\/api\/listen\/([^/]+)\/eintraege\/([^/]+)\/erledigt$/.exec(path);
    if (method === 'POST' && erledigtMatch) {
      const listeId = decodeURIComponent(erledigtMatch[1]);
      const eintragId = decodeURIComponent(erledigtMatch[2]);
      const ziel = listen.find((l) => l.id === listeId);
      const eintrag = ziel?.eintraege.find((e) => e.id === eintragId);
      if (!ziel || !eintrag) return jsonResponse(404, { error: 'Eintrag nicht gefunden.' });
      const aktualisiert: PflegeEintrag = {
        ...eintrag,
        zuletztErledigtAm: new Date().toISOString(),
        zuletztErledigtVon: aktiverBenutzer.name,
      };
      listen = listen.map((l) =>
        l.id === listeId
          ? {
              ...l,
              eintraege: l.eintraege.map((e) => (e.id === eintragId ? aktualisiert : e)),
            }
          : l,
      );
      return jsonResponse(200, aktualisiert);
    }

    // Eintrag aktualisieren (PUT)
    const putEintragMatch = /^\/api\/listen\/([^/]+)\/eintraege\/([^/]+)$/.exec(path);
    if (method === 'PUT' && putEintragMatch) {
      const listeId = decodeURIComponent(putEintragMatch[1]);
      const eintragId = decodeURIComponent(putEintragMatch[2]);
      const ziel = listen.find((l) => l.id === listeId);
      const eintrag = ziel?.eintraege.find((e) => e.id === eintragId);
      if (!ziel || !eintrag) return jsonResponse(404, { error: 'Eintrag nicht gefunden.' });
      const payload = body as Partial<PflegeEintrag> & {
        abgedecktBis?: string | null;
        foto?: string | null;
      };
      const aktualisiert: PflegeEintrag = {
        ...eintrag,
        ...payload,
        foto: payload.foto === null || payload.foto === undefined ? undefined : payload.foto,
        abgedecktBis:
          payload.abgedecktBis === null || payload.abgedecktBis === undefined
            ? undefined
            : payload.abgedecktBis,
      };
      listen = listen.map((l) =>
        l.id === listeId
          ? {
              ...l,
              eintraege: l.eintraege.map((e) => (e.id === eintragId ? aktualisiert : e)),
            }
          : l,
      );
      return jsonResponse(200, aktualisiert);
    }

    // Eintrag löschen (DELETE)
    if (method === 'DELETE' && putEintragMatch) {
      const listeId = decodeURIComponent(putEintragMatch[1]);
      const eintragId = decodeURIComponent(putEintragMatch[2]);
      const ziel = listen.find((l) => l.id === listeId);
      if (!ziel?.eintraege.some((e) => e.id === eintragId)) {
        return jsonResponse(404, { error: 'Eintrag nicht gefunden.' });
      }
      listen = listen.map((l) =>
        l.id === listeId ? { ...l, eintraege: l.eintraege.filter((e) => e.id !== eintragId) } : l,
      );
      return jsonResponse(204);
    }

    // Code generieren
    const postCodeMatch = /^\/api\/listen\/([^/]+)\/codes$/.exec(path);
    if (method === 'POST' && postCodeMatch) {
      const listeId = decodeURIComponent(postCodeMatch[1]);
      const ziel = listen.find((l) => l.id === listeId);
      if (!ziel) return jsonResponse(404, { error: 'Liste nicht gefunden.' });
      const mitglied = ziel.mitglieder.find((m) => m.userId === aktiverBenutzer?.id);
      if (mitglied?.rolle !== 'admin') {
        return jsonResponse(403, { error: 'Nur Administratoren dürfen Codes generieren.' });
      }
      const neuerCode: Zugangscode = {
        id: `code-neu-${zaehler++}`,
        code: `NEU4-CODE`,
        erstelltAm: new Date().toISOString(),
        erstelltVonName: aktiverBenutzer.name,
      };
      listen = listen.map((l) =>
        l.id === listeId ? { ...l, zugangscodes: [neuerCode, ...l.zugangscodes] } : l,
      );
      return jsonResponse(201, neuerCode);
    }

    // Mitgliedsrolle ändern / Mitglied entfernen
    const mitgliedMatch = /^\/api\/listen\/([^/]+)\/mitglieder\/([^/]+)$/.exec(path);
    if (method === 'PATCH' && mitgliedMatch) {
      const listeId = decodeURIComponent(mitgliedMatch[1]);
      const userId = decodeURIComponent(mitgliedMatch[2]);
      const ziel = listen.find((l) => l.id === listeId);
      if (!ziel) return jsonResponse(404, { error: 'Liste nicht gefunden.' });
      const anfragender = ziel.mitglieder.find((m) => m.userId === aktiverBenutzer?.id);
      if (anfragender?.rolle !== 'admin') {
        return jsonResponse(403, { error: 'Nur Administratoren dürfen Rollen ändern.' });
      }
      const { rolle } = body as { rolle: MitgliedRolle };
      const aktualisiert: PflegeListe = {
        ...ziel,
        mitglieder: ziel.mitglieder.map((m) => (m.userId === userId ? { ...m, rolle } : m)),
      };
      listen = listen.map((l) => (l.id === listeId ? aktualisiert : l));
      return jsonResponse(200, aktualisiert);
    }

    if (method === 'DELETE' && mitgliedMatch) {
      const listeId = decodeURIComponent(mitgliedMatch[1]);
      const userId = decodeURIComponent(mitgliedMatch[2]);
      const ziel = listen.find((l) => l.id === listeId);
      if (!ziel) return jsonResponse(404, { error: 'Liste nicht gefunden.' });
      const anfragender = ziel.mitglieder.find((m) => m.userId === aktiverBenutzer?.id);
      if (userId !== aktiverBenutzer.id && anfragender?.rolle !== 'admin') {
        return jsonResponse(403, { error: 'Keine Berechtigung.' });
      }
      listen = listen.map((l) =>
        l.id === listeId
          ? { ...l, mitglieder: l.mitglieder.filter((m) => m.userId !== userId) }
          : l,
      );
      return jsonResponse(204);
    }

    return jsonResponse(404, { error: `Unbekannte Route: ${method} ${path}` });
  });

  vi.stubGlobal('fetch', mockFetch);
  return { mockFetch, aufrufe };
}

describe('PflegeRunde Frontend (API-Integration)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '#/');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('zeigt im abgemeldeten Zustand direkt die Anmeldeseite ohne unnötigen Content-Type-Header bei GET', async () => {
    const { aufrufe } = erstelleMockFetch({ startBenutzer: null });
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Willkommen zurück' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('WG-Haushalt')).not.toBeInTheDocument();
    expect(screen.queryByText('Katze Minka')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abbrechen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zurück' })).not.toBeInTheDocument();
    expect(screen.getByText('PflegeRunde · Webtech-Projekt WiSe 2026/27')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Beispieldaten zurücksetzen/i }),
    ).not.toBeInTheDocument();

    const getAuthMe = aufrufe.find((a) => a.method === 'GET' && a.path === '/api/auth/me');
    expect(getAuthMe).toBeDefined();
    expect(getAuthMe?.headers['content-type']).toBeUndefined();
  });

  it('zeigt bei nicht erreichbarem Backend eine Fehlerkarte und lädt bei "Erneut versuchen" neu', async () => {
    const user = userEvent.setup();
    erstelleMockFetch({ startBenutzer: 'max', netzwerkFehlerAnzahl: 1 });
    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Server ist aktuell nicht erreichbar/i);

    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByRole('button', { name: 'WG-Haushalt' })).toBeInTheDocument();
  });

  it('meldet über Demo-Buttons per POST /api/auth/login an und setzt Content-Type gezielt nur bei Body', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: null });
    render(<App />);

    await screen.findByRole('heading', { level: 1, name: 'Willkommen zurück' });
    await user.click(screen.getByRole('button', { name: /Max.*Direkt anmelden/i }));

    // Max hat zwei Listen, daher erscheint das Auswahl-Dropdown im Kopfbereich
    const listenAuswahl = await screen.findByRole('button', { name: 'WG-Haushalt' });
    expect(listenAuswahl).toBeInTheDocument();
    const loginAufruf = aufrufe.find(
      (a) =>
        a.method === 'POST' &&
        a.path === '/api/auth/login' &&
        (a.body as { kennung?: string })?.kennung === 'max@wg-koblenz.de',
    );
    expect(loginAufruf).toBeDefined();
    expect(loginAufruf?.headers['content-type']).toBe('application/json');

    const getListenAufruf = aufrufe.find((a) => a.method === 'GET' && a.path === '/api/listen');
    expect(getListenAufruf?.headers['content-type']).toBeUndefined();

    // Abmelden und als Lisa (1 Liste) anmelden
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Abmelden' }));

    await screen.findByRole('heading', { level: 1, name: 'Willkommen zurück' });
    await user.click(screen.getByRole('button', { name: /Lisa.*Direkt anmelden/i }));

    const h1 = await screen.findByRole('heading', { level: 1, name: 'WG-Haushalt' });
    expect(within(h1).queryByRole('button')).not.toBeInTheDocument();
  });

  it('unterstützt Erledigt-Markierung (POST), Rückgängig (PUT) und Touch-Wischgeste', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    const erledigtKnopf = await screen.findByRole('button', {
      name: /Katze Minka als erledigt markieren/i,
    });
    await user.click(erledigtKnopf);

    expect(await screen.findByText('Katze Minka als erledigt markiert.')).toBeInTheDocument();
    const erledigtAufruf = aufrufe.find(
      (a) => a.method === 'POST' && a.path === '/api/listen/liste-wg/eintraege/eintrag-minka/erledigt',
    );
    expect(erledigtAufruf).toBeDefined();
    expect(erledigtAufruf?.headers['content-type']).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(await screen.findByText('Markierung für Katze Minka zurückgesetzt.')).toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) => a.method === 'PUT' && a.path === '/api/listen/liste-wg/eintraege/eintrag-minka',
      ),
    ).toBe(true);

    // Touch-Wischgeste wechselt zwischen Max' Listen
    const bereich = screen.getByTestId('startseite-bereich');
    fireEvent.touchStart(bereich, { touches: [{ clientX: 300, clientY: 200 }] });
    fireEvent.touchEnd(bereich, { changedTouches: [{ clientX: 120, clientY: 205 }] });

    expect(
      await screen.findByRole('heading', { name: 'Büro-Pflanzen (Etage 2)' }),
    ).toBeInTheDocument();
  });

  it('lädt Fotos binär über POST /bilder hoch und legt neuen Eintrag (POST) an', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Neuer Eintrag' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Neuer Eintrag' })).toBeInTheDocument();

    // Foto auswählen
    const bildDatei = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'farn.png', {
      type: 'image/png',
    });
    const fotoInput = document.getElementById('eintrag-foto') as HTMLInputElement;
    await user.upload(fotoInput, bildDatei);
    expect(await screen.findByText('farn.png')).toBeInTheDocument();

    // Intervall ausklappen
    await user.click(screen.getByRole('button', { name: /Intervall/i }));
    const plusUhrzeit = screen.getByRole('button', { name: 'Uhrzeit hinzufügen' });

    // Auf drei Uhrzeiten erweitern und die mittlere entfernen – erste und dritte müssen erhalten bleiben
    await user.click(plusUhrzeit); // ergänzt automatisch 08:00
    await user.click(plusUhrzeit); // ergänzt automatisch 12:00
    const dreiFelder = screen.getAllByLabelText(/^Uhrzeit \d+$/i) as HTMLInputElement[];
    expect(dreiFelder.map((f) => f.value)).toEqual(['09:00', '08:00', '12:00']);

    await user.click(screen.getByRole('button', { name: /Uhrzeit 2 \(08:00 Uhr\) entfernen/i }));
    const zweiFelder = screen.getAllByLabelText(/^Uhrzeit \d+$/i) as HTMLInputElement[];
    expect(zweiFelder.map((f) => f.value)).toEqual(['09:00', '12:00']);

    // Bis maximal 5 Zeiten auffüllen
    await user.click(plusUhrzeit);
    await user.click(plusUhrzeit);
    await user.click(plusUhrzeit);
    expect(screen.getAllByLabelText(/^Uhrzeit \d+$/i)).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Maximal 5 Uhrzeiten erreicht' })).toBeDisabled();

    // Benutzerdefiniert zeigt Mo..So standardmäßig aktiv
    await user.selectOptions(screen.getByLabelText('Wiederholung'), 'benutzerdefiniert');
    for (const tag of ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']) {
      expect(screen.getByRole('button', { name: tag })).toHaveAttribute('aria-pressed', 'true');
    }

    await user.type(screen.getByLabelText('Bezeichnung (Name)'), 'Farn im Bad');
    await user.type(screen.getByLabelText('Standort / Raum (Textbeschreibung)'), 'Bad Regal');
    await user.type(screen.getByLabelText('Aufgabe'), 'Besprühen');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByRole('heading', { name: 'Farn im Bad' })).toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) =>
          a.method === 'POST' &&
          a.path === '/api/listen/liste-wg/bilder' &&
          a.headers['content-type'] === 'image/png',
      ),
    ).toBe(true);
    const createAufruf = aufrufe.find(
      (a) => a.method === 'POST' && a.path === '/api/listen/liste-wg/eintraege',
    );
    expect((createAufruf?.body as { foto?: string })?.foto).toMatch(/^\/api\/bilder\/bild-/);
  });

  it('prüft Rollenübergabe, Listenlöschung und Admin-Schutz in ListenEinstellungen', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    // Admin Max öffnet die Listeneinstellungen
    await user.click(await screen.findByRole('button', { name: /Einstellungen für WG-Haushalt/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeInTheDocument();

    // Listenname ändern
    const nameInput = screen.getByLabelText('Name der Liste');
    await user.clear(nameInput);
    await user.type(nameInput, 'WG-Koblenz');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Listenname wurde gespeichert.')).toBeInTheDocument();

    // Rollenübergabe an Lisa
    await user.click(screen.getByRole('button', { name: /Lisa zur Verwaltung machen/i }));
    expect(await screen.findByText(/Lisa hat jetzt die Rolle "Verwaltung"/i)).toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) =>
          a.method === 'PATCH' &&
          a.path === '/api/listen/liste-wg/mitglieder/user-lisa' &&
          (a.body as { rolle?: string })?.rolle === 'admin',
      ),
    ).toBe(true);

    // Checkbox umschalten und neuen Code generieren
    const begrenztBox = screen.getByLabelText(/Gültigkeit auf 24 Stunden begrenzen/i);
    await user.click(begrenztBox);
    expect(await screen.findByText(/Unbegrenzt gültig/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Neuen Zugangscode generieren' }));
    expect(await screen.findByText('NEU4-CODE')).toBeInTheDocument();

    // Mitglied entfernen (mit Bestätigungsdialog)
    const zeilen = screen.getAllByRole('listitem');
    const lisaZeile = zeilen.find((li) => li.textContent?.includes('lisa@wg-koblenz.de'));
    expect(lisaZeile).toBeDefined();
    if (lisaZeile) {
      await user.click(within(lisaZeile).getByRole('button', { name: 'Entfernen' }));
    }
    const entfernenDialog = screen.getByRole('alertdialog');
    await user.click(within(entfernenDialog).getByRole('button', { name: 'Ja, entfernen' }));
    await waitFor(() => {
      expect(screen.queryByText('lisa@wg-koblenz.de')).not.toBeInTheDocument();
    });

    // Liste dauerhaft löschen und bestätigen; danach springt die Ansicht zur verbleibenden Liste
    await user.click(screen.getByRole('button', { name: 'Liste dauerhaft löschen' }));
    const loeschDialog = screen.getByRole('alertdialog');
    expect(loeschDialog).toHaveTextContent(/Liste wirklich löschen/i);
    await user.click(within(loeschDialog).getByRole('button', { name: 'Ja, Liste löschen' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Büro-Pflanzen (Etage 2)' }),
    ).toBeInTheDocument();
    expect(aufrufe.some((a) => a.method === 'DELETE' && a.path === '/api/listen/liste-wg')).toBe(
      true,
    );
  });

  it('zeigt normalen Mitgliedern in ListenEinstellungen Nur-Lesen-Ansicht und "Liste verlassen" ohne Admin-Aktionen', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'lisa' });
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Einstellungen für WG-Haushalt/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeInTheDocument();

    // Keine Admin-Steuerelemente vorhanden
    expect(screen.queryByLabelText('Name der Liste')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Nur die Listenverwaltung kann den Listennamen, Mitglieder und Zugangscodes ändern/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Entfernen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /zur Verwaltung machen/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Liste dauerhaft löschen' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Neuen Zugangscode generieren' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Einmalcodes aktivieren/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Nur die Listenverwaltung darf Zugangscodes einsehen und verwalten/i),
    ).toBeInTheDocument();

    // Nur beim eigenen Eintrag erscheint "Liste verlassen"
    const verlassenButtons = screen.getAllByRole('button', { name: 'Liste verlassen' });
    expect(verlassenButtons).toHaveLength(1);
    await user.click(verlassenButtons[0]);

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(/Liste wirklich verlassen/i);
    await user.click(within(dialog).getByRole('button', { name: 'Ja, verlassen' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Noch keine Liste vorhanden' }),
    ).toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) => a.method === 'DELETE' && a.path === '/api/listen/liste-wg/mitglieder/user-lisa',
      ),
    ).toBe(true);
  });

  it('erstellt neue Liste (POST /api/listen) und tritt fremder Liste per Code bei (POST /api/listen/beitreten)', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    await screen.findByRole('button', { name: 'WG-Haushalt' });

    // Neue Liste erstellen
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Neue Liste erstellen' }));
    expect(screen.getByPlaceholderText('z. B. Terrasse und Balkon')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Listenname'), 'Wintergarten');
    await user.click(screen.getByRole('button', { name: 'Liste erstellen' }));

    expect(await screen.findByRole('button', { name: 'Wintergarten' })).toBeInTheDocument();
    expect(aufrufe.some((a) => a.method === 'POST' && a.path === '/api/listen')).toBe(true);

    // Fremder Liste per Zugangscode beitreten
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Einer Liste beitreten' }));
    await user.type(screen.getByLabelText('Zugangscode'), 'WEBER-24');
    await user.click(screen.getByRole('button', { name: 'Liste beitreten' }));

    expect(
      await screen.findByRole('button', { name: 'Urlaubsvertretung (Familie Weber)' }),
    ).toBeInTheDocument();
    expect(aufrufe.some((a) => a.method === 'POST' && a.path === '/api/listen/beitreten')).toBe(
      true,
    );
  });

  it('synchronisiert IntervallAuswahl bei extern geänderten wert.uhrzeiten-Props', async () => {
    const user = userEvent.setup();
    const initial: IntervallConfig = {
      typ: 'taeglich',
      uhrzeiten: ['09:00'],
      wochentage: [0, 1, 2, 3, 4, 5, 6],
      woechentag: 0,
    };
    const { rerender } = render(<IntervallAuswahl wert={initial} onChange={() => {}} />);

    await user.click(screen.getByRole('button', { name: /Täglich \(09:00 Uhr\)/i }));
    const feldAlt = screen.getAllByLabelText(/^Uhrzeit \d+$/i) as HTMLInputElement[];
    expect(feldAlt.map((f) => f.value)).toEqual(['09:00']);

    const geaendert: IntervallConfig = {
      typ: 'taeglich',
      uhrzeiten: ['07:30', '19:45'],
      wochentage: [0, 1, 2, 3, 4, 5, 6],
      woechentag: 0,
    };
    rerender(<IntervallAuswahl wert={geaendert} onChange={() => {}} />);

    const felderNeu = screen.getAllByLabelText(/^Uhrzeit \d+$/i) as HTMLInputElement[];
    expect(felderNeu.map((f) => f.value)).toEqual(['07:30', '19:45']);
  });

  it('repariert Skip-Link-Fokus und schützt Unterseiten vor direktem #hauptinhalt-hashchange', async () => {
    const user = userEvent.setup();
    erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    await screen.findByRole('button', { name: 'WG-Haushalt' });

    const hauptinhalt = document.getElementById('hauptinhalt');
    expect(hauptinhalt).not.toBeNull();
    expect(hauptinhalt).toHaveAttribute('tabindex', '-1');

    // Klick auf Skip-Link auf der Startseite fokussiert <main> ohne Routenwechsel
    const skipLink = screen.getByRole('link', { name: 'Zum Hauptinhalt springen' });
    await user.click(skipLink);
    expect(hauptinhalt).toHaveFocus();
    expect(screen.getByRole('button', { name: 'WG-Haushalt' })).toBeInTheDocument();
    expect(screen.queryByText('Seite nicht gefunden')).not.toBeInTheDocument();

    // Auch auf einer Unterseite bleibt die Route beim Klick und bei direktem hashchange erhalten
    await user.click(screen.getByRole('button', { name: /Einstellungen für WG-Haushalt/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeInTheDocument();

    await user.click(skipLink);
    expect(hauptinhalt).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeInTheDocument();
    expect(screen.queryByText('Seite nicht gefunden')).not.toBeInTheDocument();

    hauptinhalt?.blur();
    window.history.pushState(null, '', '#hauptinhalt');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await waitFor(() => {
      expect(hauptinhalt).toHaveFocus();
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeInTheDocument();
    expect(screen.queryByText('Seite nicht gefunden')).not.toBeInTheDocument();
  });

  it('hält aria-live="polite" dauerhaft im DOM und verwendet #B87B00 im ErledigtButton', async () => {
    const user = userEvent.setup();
    erstelleMockFetch({ startBenutzer: 'max' });
    const { unmount } = render(<App />);

    await screen.findByRole('button', { name: 'WG-Haushalt' });

    const liveRegionVorher = document.querySelector('main#hauptinhalt [aria-live="polite"]');
    expect(liveRegionVorher).not.toBeNull();
    expect(liveRegionVorher).toHaveTextContent('');

    await user.click(
      screen.getByRole('button', { name: /Katze Minka als erledigt markieren/i }),
    );
    expect(await screen.findByText('Katze Minka als erledigt markiert.')).toBeInTheDocument();

    const liveRegionNachher = document.querySelector('main#hauptinhalt [aria-live="polite"]');
    expect(liveRegionNachher).toBe(liveRegionVorher);

    unmount();

    const { container } = render(
      <ErledigtButton
        eintragName="Testpflanze"
        status={{
          typ: 'bald_faellig',
          naechsterTermin: new Date(),
          intervallMs: 86_400_000,
          verbleibendMs: 18_000_000,
          ueberfaelligMs: 0,
          gelbAnteil: 0.5,
        }}
        onKlick={() => {}}
      />,
    );
    expect(container.querySelector('circle[stroke="#B87B00"]')).not.toBeNull();
    expect(container.querySelector('circle[stroke="#C98A00"]')).toBeNull();
  });

  it('setzt aria-invalid und aria-describedby einheitlich in NeueListe, EintragFormular und ListenEinstellungen', async () => {
    const user = userEvent.setup();
    erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    await screen.findByRole('button', { name: 'WG-Haushalt' });

    // Fehlerzustand im Formular "Neue Liste" prüfen
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Neue Liste erstellen' }));
    await user.click(screen.getByRole('button', { name: 'Liste erstellen' }));
    expect(await screen.findByRole('alert')).toHaveAttribute('id', 'neue-liste-fehler');
    expect(screen.getByLabelText('Listenname')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Listenname')).toHaveAttribute(
      'aria-describedby',
      'neue-liste-fehler',
    );

    // Fehlerzustand im Eintragsformular prüfen
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await user.click(await screen.findByRole('button', { name: 'Neuer Eintrag' }));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('alert')).toHaveAttribute('id', 'eintrag-fehler');
    const nameFeld = screen.getByLabelText('Bezeichnung (Name)');
    const standortFeld = screen.getByLabelText('Standort / Raum (Textbeschreibung)');
    const aufgabeFeld = screen.getByLabelText('Aufgabe');
    for (const feld of [nameFeld, standortFeld, aufgabeFeld]) {
      expect(feld).toHaveAttribute('aria-invalid', 'true');
      expect(feld).toHaveAttribute('aria-describedby', 'eintrag-fehler');
    }
    await user.type(nameFeld, 'Minze');
    expect(nameFeld).toHaveAttribute('aria-invalid', 'false');
    expect(standortFeld).toHaveAttribute('aria-invalid', 'true');
    expect(aufgabeFeld).toHaveAttribute('aria-invalid', 'true');

    // Fehlerzustand beim Umbenennen in den Listeneinstellungen prüfen
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await user.click(await screen.findByRole('button', { name: /Einstellungen für WG-Haushalt/i }));
    const listenNameInput = screen.getByLabelText('Name der Liste');
    await user.clear(listenNameInput);
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('alert')).toHaveAttribute('id', 'liste-name-fehler');
    expect(listenNameInput).toHaveAttribute('aria-invalid', 'true');
    expect(listenNameInput).toHaveAttribute('aria-describedby', 'liste-name-fehler');
  });

  it('blendet Demo-Schnellzugänge bei demoAktiv=false initial und nach dem Abmelden aus', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: null, demoAktiv: false });
    const { unmount } = render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Willkommen zurück' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Testzugänge' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Direkt anmelden/i })).not.toBeInTheDocument();
    expect(aufrufe.some((a) => a.method === 'GET' && a.path === '/api/config')).toBe(true);

    unmount();

    // Nach Abmeldung einer bestehenden Sitzung wird /api/config erneut ausgewertet
    erstelleMockFetch({ startBenutzer: 'max', demoAktiv: false });
    render(<App />);

    await screen.findByRole('button', { name: 'WG-Haushalt' });
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Abmelden' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Willkommen zurück' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Testzugänge' })).not.toBeInTheDocument();
  });

  it('navigiert zu Detail-, Bearbeiten-, Löschen-, Nicht-gefunden- und unbekannten Routen', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    await screen.findByRole('button', { name: 'WG-Haushalt' });

    // Unbekannte Route -> "Seite nicht gefunden"
    window.location.hash = '#/gibts-nicht';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Seite nicht gefunden' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(await screen.findByRole('button', { name: 'WG-Haushalt' })).toBeInTheDocument();

    // Nicht gefundener Eintrag (Detail & Bearbeiten)
    window.location.hash = '#/eintraege/unbekannt';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Eintrag nicht gefunden' }),
    ).toBeInTheDocument();

    window.location.hash = '#/eintraege/unbekannt/bearbeiten';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Eintrag nicht gefunden' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Zurück' }));

    // Detailansicht öffnen, bearbeiten (PUT) und wieder löschen (DELETE)
    await user.click(await screen.findByRole('link', { name: /Katze Minka/i }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Katze Minka' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bearbeiten / Status korrigieren' }));
    const nameFeld = await screen.findByLabelText('Bezeichnung (Name)');
    await user.clear(nameFeld);
    await user.type(nameFeld, 'Katze Minka Neu');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Katze Minka Neu' }),
    ).toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) => a.method === 'PUT' && a.path === '/api/listen/liste-wg/eintraege/eintrag-minka',
      ),
    ).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Eintrag löschen' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ja, löschen' }));
    expect(await screen.findByRole('button', { name: 'WG-Haushalt' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Katze Minka Neu' })).not.toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) => a.method === 'DELETE' && a.path === '/api/listen/liste-wg/eintraege/eintrag-minka',
      ),
    ).toBe(true);
  });

  it('rendert semantische <time dateTime>-Elemente in Aufgabenkarten und bei 24-Stunden-Zugangscodes', async () => {
    const user = userEvent.setup();
    erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    await screen.findByRole('button', { name: 'WG-Haushalt' });

    const kartenZeiten = document.querySelectorAll('article time[datetime]');
    expect(kartenZeiten.length).toBeGreaterThanOrEqual(2);
    for (const zeitEl of kartenZeiten) {
      expect(zeitEl.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }

    await user.click(screen.getByRole('button', { name: /Einstellungen für WG-Haushalt/i }));
    const codesListe = await screen.findByRole('list', { name: 'Aktuell gültige Zugangscodes' });
    const codeZeit = codesListe.querySelector('time[datetime]');
    expect(codeZeit).not.toBeNull();
    expect(codeZeit?.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
