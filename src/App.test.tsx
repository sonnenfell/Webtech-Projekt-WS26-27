import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { Benutzer, PflegeEintrag, PflegeListe, Zugangscode } from './types/pflege';

interface MockServerOptionen {
  startBenutzer?: 'max' | 'lisa' | null;
  netzwerkFehlerAnzahl?: number;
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

  const aufrufe: Array<{ method: string; path: string; body?: unknown }> = [];

  const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const path = new URL(url).pathname;
    const method = (init?.method ?? 'GET').toUpperCase();
    const body =
      typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : undefined;

    aufrufe.push({ method, path, body });

    if (verbleibendeNetzwerkFehler > 0) {
      verbleibendeNetzwerkFehler -= 1;
      throw new TypeError('Failed to fetch');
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

    // Liste aktualisieren (PATCH /api/listen/:listeId)
    const patchListeMatch = /^\/api\/listen\/([^/]+)$/.exec(path);
    if (method === 'PATCH' && patchListeMatch) {
      const listeId = decodeURIComponent(patchListeMatch[1]);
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
        foto: payload.foto === null ? undefined : (payload.foto ?? eintrag.foto),
        abgedecktBis:
          payload.abgedecktBis === null ? undefined : (payload.abgedecktBis ?? eintrag.abgedecktBis),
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

    // Mitglied entfernen / selbst verlassen
    const deleteMitgliedMatch = /^\/api\/listen\/([^/]+)\/mitglieder\/([^/]+)$/.exec(path);
    if (method === 'DELETE' && deleteMitgliedMatch) {
      const listeId = decodeURIComponent(deleteMitgliedMatch[1]);
      const userId = decodeURIComponent(deleteMitgliedMatch[2]);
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

  it('zeigt im abgemeldeten Zustand direkt die Anmeldeseite ohne fremde Liste oder Abbrechen-Sackgasse', async () => {
    erstelleMockFetch({ startBenutzer: null });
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
  });

  it('zeigt bei nicht erreichbarem Backend eine Fehlerkarte und laedt bei "Erneut versuchen" neu', async () => {
    const user = userEvent.setup();
    erstelleMockFetch({ startBenutzer: 'max', netzwerkFehlerAnzahl: 1 });
    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Server ist aktuell nicht erreichbar/i);

    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByRole('button', { name: 'WG-Haushalt' })).toBeInTheDocument();
  });

  it('meldet ueber Demo-Buttons per POST /api/auth/login an (Max sieht Dropdown, Lisa nicht)', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: null });
    render(<App />);

    await screen.findByRole('heading', { level: 1, name: 'Willkommen zurück' });
    await user.click(screen.getByRole('button', { name: /Max.*Direkt anmelden/i }));

    // Max hat 2 Listen -> Dropdown-Button sichtbar
    const listenAuswahl = await screen.findByRole('button', { name: 'WG-Haushalt' });
    expect(listenAuswahl).toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) =>
          a.method === 'POST' &&
          a.path === '/api/auth/login' &&
          (a.body as { kennung?: string })?.kennung === 'max@wg-koblenz.de',
      ),
    ).toBe(true);

    // Abmelden und als Lisa (1 Liste) anmelden
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Abmelden' }));

    await screen.findByRole('heading', { level: 1, name: 'Willkommen zurück' });
    await user.click(screen.getByRole('button', { name: /Lisa.*Direkt anmelden/i }));

    const h1 = await screen.findByRole('heading', { level: 1, name: 'WG-Haushalt' });
    expect(within(h1).queryByRole('button')).not.toBeInTheDocument();
  });

  it('unterstuetzt Erledigt-Markierung (POST), Rueckgaengig (PUT) und Touch-Wischgeste', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    const erledigtKnopf = await screen.findByRole('button', {
      name: /Katze Minka als erledigt markieren/i,
    });
    await user.click(erledigtKnopf);

    expect(await screen.findByText('Katze Minka als erledigt markiert.')).toBeInTheDocument();
    expect(
      aufrufe.some(
        (a) => a.method === 'POST' && a.path === '/api/listen/liste-wg/eintraege/eintrag-minka/erledigt',
      ),
    ).toBe(true);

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

  it('legt neuen Eintrag an (POST) inkl. IntervallAuswahl (max 5 Zeiten, stabiles Entfernen, Mo-So)', async () => {
    const user = userEvent.setup();
    const { aufrufe } = erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Neuer Eintrag' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Neuer Eintrag' })).toBeInTheDocument();

    // Intervall ausklappen
    await user.click(screen.getByRole('button', { name: /Intervall/i }));
    const plusUhrzeit = screen.getByRole('button', { name: 'Uhrzeit hinzufügen' });

    // Auf 3 Uhrzeiten erweitern und mittlere entfernen -> erste & dritte bleiben erhalten
    await user.click(plusUhrzeit); // 08:00
    await user.click(plusUhrzeit); // 12:00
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
      aufrufe.some((a) => a.method === 'POST' && a.path === '/api/listen/liste-wg/eintraege'),
    ).toBe(true);
  });

  it('prueft Rollen in ListenEinstellungen: Admin darf verwalten, Mitglied sieht Nur-Lesen und "Liste verlassen"', async () => {
    const user = userEvent.setup();
    erstelleMockFetch({ startBenutzer: 'max' });
    render(<App />);

    // 1. Admin (Max) öffnet Einstellungen
    await user.click(await screen.findByRole('button', { name: /Einstellungen für WG-Haushalt/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeInTheDocument();

    // Listenname ändern
    const nameInput = screen.getByLabelText('Name der Liste');
    await user.clear(nameInput);
    await user.type(nameInput, 'WG-Koblenz');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Listenname wurde gespeichert.')).toBeInTheDocument();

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
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Ja, entfernen' }));
    await waitFor(() => {
      expect(screen.queryByText('lisa@wg-koblenz.de')).not.toBeInTheDocument();
    });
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
});
