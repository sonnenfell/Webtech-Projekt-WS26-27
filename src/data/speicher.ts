import type { Benutzer, PflegeEintrag, PflegeListe } from '../types/pflege';
import { BEISPIEL_BENUTZER, erzeugeBeispielListen } from './beispieldaten';

export const SPEICHER_SCHLUESSEL = 'pflegerunde.zustand.v1';
export const SITZUNG_SCHLUESSEL = 'pflegerunde.sitzung.v1';

export interface AppSpeicherZustand {
  benutzer: Benutzer[];
  listen: PflegeListe[];
}

export interface SitzungZustand {
  /** null bedeutet explizit abgemeldet */
  aktiverBenutzerId: string | null;
  aktiveListeId: string;
}

function istText(wert: unknown): wert is string {
  return typeof wert === 'string' && wert.trim().length > 0;
}

function istBenutzer(wert: unknown): wert is Benutzer {
  if (!wert || typeof wert !== 'object') return false;
  const b = wert as Partial<Benutzer>;
  return istText(b.id) && istText(b.name) && istText(b.email) && typeof b.passwort === 'string';
}

function istEintrag(wert: unknown): wert is PflegeEintrag {
  if (!wert || typeof wert !== 'object') return false;
  const e = wert as Partial<PflegeEintrag>;
  return (
    istText(e.id) &&
    istText(e.name) &&
    (e.kategorie === 'haustier' || e.kategorie === 'pflanze') &&
    istText(e.standort) &&
    istText(e.aufgabe) &&
    Boolean(e.intervall && Array.isArray(e.intervall.uhrzeiten)) &&
    istText(e.zuletztErledigtAm) &&
    istText(e.zuletztErledigtVon)
  );
}

function istListe(wert: unknown): wert is PflegeListe {
  if (!wert || typeof wert !== 'object') return false;
  const l = wert as Partial<PflegeListe>;
  return (
    istText(l.id) &&
    istText(l.name) &&
    Array.isArray(l.mitglieder) &&
    Boolean(l.codeEinstellungen) &&
    Array.isArray(l.zugangscodes) &&
    Array.isArray(l.eintraege) &&
    l.eintraege.every(istEintrag)
  );
}

export function erzeugeStartZustand(jetzt: Date = new Date()): AppSpeicherZustand {
  return {
    benutzer: BEISPIEL_BENUTZER.map((b) => ({ ...b })),
    listen: erzeugeBeispielListen(jetzt),
  };
}

/** Laedt Benutzer und Listen aus localStorage oder legt beim ersten Aufruf die Beispieldaten an. */
export function ladeAppZustand(): { zustand: AppSpeicherZustand; fehler: string } {
  try {
    const roh = window.localStorage.getItem(SPEICHER_SCHLUESSEL);
    if (!roh) {
      const start = erzeugeStartZustand();
      speichereAppZustand(start);
      return { zustand: start, fehler: '' };
    }
    const daten: unknown = JSON.parse(roh);
    if (!daten || typeof daten !== 'object') throw new Error('Ungueltige Daten');
    const obj = daten as Partial<AppSpeicherZustand>;
    if (
      !Array.isArray(obj.benutzer) ||
      !obj.benutzer.every(istBenutzer) ||
      !Array.isArray(obj.listen) ||
      !obj.listen.every(istListe)
    ) {
      throw new Error('Ungueltige Struktur');
    }
    return {
      zustand: { benutzer: obj.benutzer, listen: obj.listen },
      fehler: '',
    };
  } catch {
    const fallback = erzeugeStartZustand();
    return {
      zustand: fallback,
      fehler: 'Gespeicherte Daten konnten nicht gelesen werden. Es werden die Beispieldaten angezeigt.',
    };
  }
}

export function speichereAppZustand(zustand: AppSpeicherZustand): boolean {
  try {
    window.localStorage.setItem(SPEICHER_SCHLUESSEL, JSON.stringify(zustand));
    return true;
  } catch {
    return false;
  }
}

/** Laedt den aktuellen Demo-Login und die zuletzt gewaehlte Liste. */
export function ladeSitzung(): SitzungZustand {
  try {
    const roh = window.localStorage.getItem(SITZUNG_SCHLUESSEL);
    if (!roh) {
      // Beim ersten Besuch direkt als Demo-Nutzer Max anmelden, damit alle Funktionen sichtbar sind
      return { aktiverBenutzerId: 'user-max', aktiveListeId: 'liste-wg-haushalt' };
    }
    const parsed: unknown = JSON.parse(roh);
    if (!parsed || typeof parsed !== 'object') {
      return { aktiverBenutzerId: 'user-max', aktiveListeId: 'liste-wg-haushalt' };
    }
    const s = parsed as Partial<SitzungZustand>;
    return {
      aktiverBenutzerId: typeof s.aktiverBenutzerId === 'string' || s.aktiverBenutzerId === null ? s.aktiverBenutzerId : 'user-max',
      aktiveListeId: typeof s.aktiveListeId === 'string' ? s.aktiveListeId : 'liste-wg-haushalt',
    };
  } catch {
    return { aktiverBenutzerId: 'user-max', aktiveListeId: 'liste-wg-haushalt' };
  }
}

export function speichereSitzung(sitzung: SitzungZustand): void {
  try {
    window.localStorage.setItem(SITZUNG_SCHLUESSEL, JSON.stringify(sitzung));
  } catch {
    // Falls Storage deaktiviert ist, laeuft die Sitzung nur im Arbeitsspeicher weiter
  }
}
