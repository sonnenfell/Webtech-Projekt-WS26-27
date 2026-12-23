/**
 * REST-Client für das PflegeRunde-Backend.
 * Nutzt Cookie-basierte Sessions (`credentials: 'include'`); die Basis-URL lässt sich
 * über `VITE_API_URL` konfigurieren (Standard: `http://localhost:3001`).
 */
import type {
  AppKonfiguration,
  Benutzer,
  BildUploadAntwort,
  CodeEinstellungen,
  IntervallConfig,
  Kategorie,
  MitgliedRolle,
  PflegeEintrag,
  PflegeListe,
  Zugangscode,
} from '../types/pflege';

const API_BASIS = (import.meta.env.VITE_API_URL ?? 'http://localhost:3001').replace(/\/+$/, '');

const NETZWERK_FEHLER_TEXT =
  'Der Server ist aktuell nicht erreichbar. Bitte prüfe die Verbindung und versuche es erneut.';

/** Löst relative Backend-Bildpfade (`/api/bilder/...`) gegen `VITE_API_URL` auf. */
export function loeseFotoUrlAuf(foto?: string): string | undefined {
  if (!foto) return undefined;
  if (foto.startsWith('/api/')) {
    return `${API_BASIS}${foto}`;
  }
  return foto;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface NeuerEintragDaten {
  name: string;
  kategorie: Kategorie;
  standort: string;
  aufgabe: string;
  intervall: IntervallConfig;
  foto?: string;
}

export interface EintragUpdateDaten extends Omit<NeuerEintragDaten, 'foto'> {
  foto?: string | null;
  zuletztErledigtAm?: string;
  zuletztErledigtVon?: string;
  abgedecktBis?: string | null;
}

export interface ListeUpdateDaten {
  name?: string;
  beschreibung?: string;
  codeEinstellungen?: CodeEinstellungen;
}

/**
 * Führt eine Anfrage gegen die API aus:
 * - setzt `Content-Type: application/json` nur bei vorhandenem String-Body (vermeidet unnötige OPTIONS-Preflights bei GET/DELETE)
 * - gibt bei HTTP 204 `undefined` zurück
 * - liest bei Fehlerstatus `{ error }` aus dem Antwort-Body
 * - wirft `ApiError(0, ...)` bei fehlender Netzwerkverbindung
 */
async function anfrage<T>(pfad: string, init?: RequestInit): Promise<T> {
  let headers: HeadersInit | undefined = init?.headers;
  if (typeof init?.body === 'string') {
    headers = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
  }

  let antwort: Response;
  try {
    antwort = await fetch(`${API_BASIS}${pfad}`, {
      ...init,
      credentials: 'include',
      ...(headers ? { headers } : {}),
    });
  } catch {
    throw new ApiError(0, NETZWERK_FEHLER_TEXT);
  }

  if (antwort.status === 204) {
    return undefined as T;
  }

  const text = await antwort.text();
  let daten: unknown = undefined;
  if (text) {
    try {
      daten = JSON.parse(text);
    } catch {
      daten = undefined;
    }
  }

  if (!antwort.ok) {
    const fehlerMeldung =
      daten &&
      typeof daten === 'object' &&
      'error' in daten &&
      typeof (daten as { error: unknown }).error === 'string'
        ? (daten as { error: string }).error
        : `Anfrage fehlgeschlagen (HTTP ${antwort.status}).`;
    throw new ApiError(antwort.status, fehlerMeldung);
  }

  return daten as T;
}

// --- Konfiguration ---

export async function holeAppKonfiguration(): Promise<AppKonfiguration> {
  return anfrage<AppKonfiguration>('/api/config', {
    method: 'GET',
  });
}

// --- Auth ---

export async function holeAktuellenBenutzer(): Promise<Benutzer> {
  const ergebnis = await anfrage<{ benutzer: Benutzer }>('/api/auth/me', {
    method: 'GET',
  });
  return ergebnis.benutzer;
}

export async function anmelden(kennung: string, passwort: string): Promise<Benutzer> {
  const ergebnis = await anfrage<{ benutzer: Benutzer }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ kennung, passwort }),
  });
  return ergebnis.benutzer;
}

export async function registrieren(
  name: string,
  email: string,
  passwort: string,
): Promise<Benutzer> {
  const ergebnis = await anfrage<{ benutzer: Benutzer }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, passwort }),
  });
  return ergebnis.benutzer;
}

export async function abmelden(): Promise<void> {
  await anfrage<void>('/api/auth/logout', {
    method: 'POST',
  });
}

// --- Listen ---

export async function holeListen(): Promise<PflegeListe[]> {
  return anfrage<PflegeListe[]>('/api/listen', {
    method: 'GET',
  });
}

export async function erstelleListe(name: string, beschreibung?: string): Promise<PflegeListe> {
  return anfrage<PflegeListe>('/api/listen', {
    method: 'POST',
    body: JSON.stringify({
      name,
      ...(beschreibung ? { beschreibung } : {}),
    }),
  });
}

export async function aktualisiereListe(
  listeId: string,
  daten: ListeUpdateDaten,
): Promise<PflegeListe> {
  return anfrage<PflegeListe>(`/api/listen/${encodeURIComponent(listeId)}`, {
    method: 'PATCH',
    body: JSON.stringify(daten),
  });
}

export async function loescheListeApi(listeId: string): Promise<void> {
  await anfrage<void>(`/api/listen/${encodeURIComponent(listeId)}`, {
    method: 'DELETE',
  });
}

export async function treteListeBei(code: string): Promise<PflegeListe> {
  return anfrage<PflegeListe>('/api/listen/beitreten', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

// --- Bilder ---

export async function ladeBildHoch(listeId: string, bild: Blob): Promise<BildUploadAntwort> {
  const contentType = bild.type || 'image/jpeg';
  return anfrage<BildUploadAntwort>(`/api/listen/${encodeURIComponent(listeId)}/bilder`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: bild,
  });
}

// --- Einträge ---

export async function erstelleEintrag(
  listeId: string,
  daten: NeuerEintragDaten,
): Promise<PflegeEintrag> {
  return anfrage<PflegeEintrag>(`/api/listen/${encodeURIComponent(listeId)}/eintraege`, {
    method: 'POST',
    body: JSON.stringify(daten),
  });
}

export async function aktualisiereEintrag(
  listeId: string,
  eintragId: string,
  daten: EintragUpdateDaten,
): Promise<PflegeEintrag> {
  return anfrage<PflegeEintrag>(
    `/api/listen/${encodeURIComponent(listeId)}/eintraege/${encodeURIComponent(eintragId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(daten),
    },
  );
}

export async function markiereErledigtApi(
  listeId: string,
  eintragId: string,
): Promise<PflegeEintrag> {
  return anfrage<PflegeEintrag>(
    `/api/listen/${encodeURIComponent(listeId)}/eintraege/${encodeURIComponent(eintragId)}/erledigt`,
    {
      method: 'POST',
    },
  );
}

export async function loescheEintrag(listeId: string, eintragId: string): Promise<void> {
  await anfrage<void>(
    `/api/listen/${encodeURIComponent(listeId)}/eintraege/${encodeURIComponent(eintragId)}`,
    {
      method: 'DELETE',
    },
  );
}

// --- Codes & Mitglieder ---

export async function generiereCodeApi(listeId: string): Promise<Zugangscode> {
  return anfrage<Zugangscode>(`/api/listen/${encodeURIComponent(listeId)}/codes`, {
    method: 'POST',
  });
}

export async function loescheCodeApi(listeId: string, codeId: string): Promise<void> {
  await anfrage<void>(
    `/api/listen/${encodeURIComponent(listeId)}/codes/${encodeURIComponent(codeId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function aendereMitgliedRolleApi(
  listeId: string,
  userId: string,
  rolle: MitgliedRolle,
): Promise<PflegeListe> {
  return anfrage<PflegeListe>(
    `/api/listen/${encodeURIComponent(listeId)}/mitglieder/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ rolle }),
    },
  );
}

export async function entferneMitgliedApi(listeId: string, userId: string): Promise<void> {
  await anfrage<void>(
    `/api/listen/${encodeURIComponent(listeId)}/mitglieder/${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
    },
  );
}
