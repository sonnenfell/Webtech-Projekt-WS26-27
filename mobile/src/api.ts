/**
 * REST-Client für die mobile PflegeRunde-App:
 * - Im Web (`Platform.OS === 'web'`) erfolgt die Anmeldung über HttpOnly-Cookies (`credentials: 'include'`).
 * - Auf iOS und Android fordert der Client per `X-Auth-Mode: bearer` ein Session-Token an,
 *   speichert es verschlüsselt über `expo-secure-store` und sendet es als `Authorization: Bearer`.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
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
} from './domain/types';
import { normalisiereBildMimeType, pruefeBildUpload } from './utils/medien';

export { normalisiereBildMimeType };

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001').replace(
  /\/+$/,
  '',
);

const TOKEN_STORAGE_KEY = 'pflegerunde_session_token';
const IST_NATIVE = Platform.OS !== 'web';

const NETZWERK_FEHLER_TEXT =
  'Der Server ist aktuell nicht erreichbar. Bitte prüfe die Verbindung und versuche es erneut.';

let aktuellesTokenCache: string | null = null;
let tokenGeladen = false;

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

export function gibAktuellesBearerToken(): string | null {
  return IST_NATIVE ? aktuellesTokenCache : null;
}

async function ladeGespeichertesToken(): Promise<string | null> {
  if (!IST_NATIVE) return null;
  if (tokenGeladen) return aktuellesTokenCache;
  try {
    aktuellesTokenCache = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
  } catch {
    aktuellesTokenCache = null;
  } finally {
    tokenGeladen = true;
  }
  return aktuellesTokenCache;
}

async function speichereToken(token: string | null): Promise<void> {
  if (!IST_NATIVE) return;
  aktuellesTokenCache = token;
  tokenGeladen = true;
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Falls Keychain oder Keystore gerade nicht erreichbar sind, bleibt das Token zumindest für diese Sitzung im Speicher
  }
}

async function anfrage<T>(
  pfad: string,
  init?: RequestInit,
  optionen: { mitBearerOptIn?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {};

  if (init?.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
    Object.assign(headers, init.headers as Record<string, string>);
  }

  if (typeof init?.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (IST_NATIVE) {
    if (optionen.mitBearerOptIn) {
      headers['X-Auth-Mode'] = 'bearer';
    } else {
      const token = await ladeGespeichertesToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  }

  let antwort: Response;
  try {
    antwort = await fetch(`${API_URL}${pfad}`, {
      ...init,
      credentials: 'include',
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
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
    if (antwort.status === 401 && IST_NATIVE && !optionen.mitBearerOptIn) {
      await speichereToken(null);
    }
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
  const ergebnis = await anfrage<{ benutzer: Benutzer; token?: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ kennung, passwort }),
    },
    { mitBearerOptIn: true },
  );
  if (IST_NATIVE && ergebnis.token) {
    await speichereToken(ergebnis.token);
  }
  return ergebnis.benutzer;
}

export async function registrieren(
  name: string,
  email: string,
  passwort: string,
): Promise<Benutzer> {
  const ergebnis = await anfrage<{ benutzer: Benutzer; token?: string }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({ name, email, passwort }),
    },
    { mitBearerOptIn: true },
  );
  if (IST_NATIVE && ergebnis.token) {
    await speichereToken(ergebnis.token);
  }
  return ergebnis.benutzer;
}

export async function abmelden(): Promise<void> {
  try {
    await anfrage<void>('/api/auth/logout', { method: 'POST' });
  } finally {
    await speichereToken(null);
  }
}

// --- Listen ---

export async function holeListen(): Promise<PflegeListe[]> {
  return anfrage<PflegeListe[]>('/api/listen', { method: 'GET' });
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

export async function ladeBildHoch(
  listeId: string,
  uri: string,
  mimeType?: string | null,
): Promise<BildUploadAntwort> {
  let blob: Blob;
  try {
    const res = await fetch(uri);
    blob = await res.blob();
  } catch {
    throw new ApiError(0, 'Das ausgewählte Foto konnte nicht gelesen werden.');
  }

  const pruefung = pruefeBildUpload(blob.size, mimeType || blob.type);
  if (!pruefung.ok) {
    throw new ApiError(pruefung.status, pruefung.fehler);
  }
  return anfrage<BildUploadAntwort>(`/api/listen/${encodeURIComponent(listeId)}/bilder`, {
    method: 'POST',
    headers: { 'Content-Type': pruefung.contentType },
    body: blob,
  });
}

// --- Einträge ---

export async function holeEintrag(listeId: string, eintragId: string): Promise<PflegeEintrag> {
  return anfrage<PflegeEintrag>(
    `/api/listen/${encodeURIComponent(listeId)}/eintraege/${encodeURIComponent(eintragId)}`,
    { method: 'GET' },
  );
}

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
    { method: 'POST' },
  );
}

export async function loescheEintrag(listeId: string, eintragId: string): Promise<void> {
  await anfrage<void>(
    `/api/listen/${encodeURIComponent(listeId)}/eintraege/${encodeURIComponent(eintragId)}`,
    { method: 'DELETE' },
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
    { method: 'DELETE' },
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
    { method: 'DELETE' },
  );
}
