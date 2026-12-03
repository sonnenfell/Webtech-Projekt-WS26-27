import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import type { PflegeStore } from './store.ts';
import type { BenutzerDokument, BenutzerOeffentlich } from './types.ts';

export const SESSION_COOKIE_NAME = 'pflegerunde_session';
export const SESSION_DAUER_SEKUNDEN = 86400;
export const SESSION_DAUER_MS = SESSION_DAUER_SEKUNDEN * 1000;

const SCRYPT_KEYLEN = 64;

function scryptAsync(passwort: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(passwort, salt, SCRYPT_KEYLEN, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey);
    });
  });
}

/** Hasht ein Passwort mit scrypt und 16-Byte zufälligem Salt im Format "${salt}:${hash}". */
export async function hashPasswort(passwort: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const abgeleitet = await scryptAsync(passwort, salt);
  return `${salt}:${abgeleitet.toString('hex')}`;
}

/** Prüft ein Klartextpasswort zeitkonstant gegen einen gespeicherten scrypt-Hash. */
export async function pruefePasswort(passwort: string, passwortHash: string): Promise<boolean> {
  const teile = passwortHash.split(':');
  if (teile.length !== 2) return false;
  const [salt, gespeicherterHex] = teile;
  if (!salt || !gespeicherterHex || gespeicherterHex.length % 2 !== 0) return false;

  const gespeichertBuf = Buffer.from(gespeicherterHex, 'hex');
  if (gespeichertBuf.length !== SCRYPT_KEYLEN) return false;

  const berechnetBuf = await scryptAsync(passwort, salt);
  if (berechnetBuf.length !== gespeichertBuf.length) return false;

  return timingSafeEqual(berechnetBuf, gespeichertBuf);
}

/** Erzeugt ein kryptografisch sicheres 32-Byte-Session-Token als Hex-String. */
export function erzeugeSessionToken(): string {
  return randomBytes(32).toString('hex');
}

/** Parst den HTTP-Cookie-Header ohne Zusatzpakete in ein Schlüssel-Wert-Objekt. */
export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const ergebnis: Record<string, string> = {};
  if (!cookieHeader) return ergebnis;

  for (const paar of cookieHeader.split(';')) {
    const trennIndex = paar.indexOf('=');
    if (trennIndex <= 0) continue;
    const name = paar.slice(0, trennIndex).trim();
    const rohWert = paar.slice(trennIndex + 1).trim();
    if (!name) continue;
    try {
      ergebnis[name] = decodeURIComponent(rohWert);
    } catch {
      ergebnis[name] = rohWert;
    }
  }
  return ergebnis;
}

function baueSessionCookieHeader(wert: string, maxAgeSekunden: number): string {
  const teile = [
    `${SESSION_COOKIE_NAME}=${wert}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${maxAgeSekunden}`,
  ];
  if (process.env.NODE_ENV === 'production') {
    teile.push('Secure');
  }
  return teile.join('; ');
}

/** Setzt das HttpOnly-Session-Cookie auf der HTTP-Antwort. */
export function setSessionCookie(res: Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    baueSessionCookieHeader(encodeURIComponent(token), SESSION_DAUER_SEKUNDEN),
  );
}

/** Löscht das Session-Cookie auf der HTTP-Antwort via Max-Age=0. */
export function clearSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', baueSessionCookieHeader('', 0));
}

/** Entfernt sensible Felder wie passwortHash vor der Ausgabe über die API. */
export function zuOeffentlichemBenutzer(benutzer: BenutzerDokument): BenutzerOeffentlich {
  return {
    id: benutzer.id,
    name: benutzer.name,
    email: benutzer.email,
  };
}

/** Liest den authentifizierten Benutzer aus res.locals (gesetzt durch anmeldungPruefen). */
export function holeAngemeldetenBenutzer(res: Response): BenutzerOeffentlich {
  return res.locals.benutzer as BenutzerOeffentlich;
}

/**
 * Middleware-Factory zur Sitzungsprüfung:
 * - liest das Session-Cookie
 * - prüft gültige, nicht abgelaufene Sitzung + zugehörigen Benutzer (ohne passwortHash)
 * - setzt res.locals.benutzer und res.locals.sessionToken
 * - antwortet bei fehlender oder ungültiger Sitzung mit 401
 */
export function erstelleAnmeldungPruefen(store: PflegeStore): RequestHandler {
  return async (req, res, next) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE_NAME];

      if (!token) {
        res.status(401).json({ error: 'Anmeldung erforderlich.' });
        return;
      }

      const sitzung = await store.findeSitzung(token);
      if (!sitzung) {
        res.status(401).json({ error: 'Anmeldung erforderlich.' });
        return;
      }

      if (sitzung.laeuftAbAm.getTime() <= Date.now()) {
        await store.loescheSitzung(token);
        res.status(401).json({ error: 'Anmeldung erforderlich.' });
        return;
      }

      const benutzer = await store.findeBenutzerOeffentlichNachId(sitzung.userId);
      if (!benutzer) {
        // Verwaiste Sitzung direkt entfernen, falls das zugehörige Konto nicht mehr existiert.
        await store.loescheSitzung(token);
        res.status(401).json({ error: 'Anmeldung erforderlich.' });
        return;
      }

      res.locals.benutzer = benutzer;
      res.locals.sessionToken = token;
      next();
    } catch (fehler) {
      next(fehler);
    }
  };
}
