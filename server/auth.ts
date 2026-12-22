import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type { PflegeStore } from './store.ts';
import type { BenutzerDokument, BenutzerOeffentlich } from './types.ts';

export const SESSION_COOKIE_NAME = 'pflegerunde_session';
export const SESSION_DAUER_SEKUNDEN = 86400;
export const SESSION_DAUER_MS = SESSION_DAUER_SEKUNDEN * 1000;

export type CookieSecureModus = 'auto' | boolean;

const SCRYPT_KEYLEN = 64;

/** Fester Dummy-Hash (16-Byte-Salt und 64-Byte-scrypt-Hash) als Ziel bei unbekannten Konten, damit das Login keine Rückschlüsse über die Antwortzeit erlaubt. */
export const DUMMY_PASSWORT_HASH =
  'd00168a9d8e3e515fd243761b73834cf:44732a32008c31797696921002f68517a7be4f7e385e56b29d456e85ce20a9cabf8f6edf67003456adc11d05eb58e6e5a6b39b4e586780fe3e741fd9c297c4c2';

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

/** Parst den HTTP-Cookie-Header in ein prototypfreies Objekt (Object.create(null)), um Prototype-Kollisionen auszuschließen. */
export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const ergebnis = Object.create(null) as Record<string, string>;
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

/**
 * Extrahiert das Session-Token bevorzugt aus `Authorization: Bearer <token>`
 * (für native Mobile-Clients) und fällt ansonsten auf das HttpOnly-Session-Cookie zurück.
 */
export function extrahiereSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
    const teile = authHeader.trim().split(/\s+/);
    if (teile.length === 2 && teile[0]?.toLowerCase() === 'bearer') {
      const token = teile[1]?.trim() ?? '';
      return token.length > 0 && token.length <= 256 ? token : null;
    }
    return null;
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  return cookieToken && cookieToken.length <= 256 ? cookieToken : null;
}

/** Wertet COOKIE_SECURE ("true"/"1", "false"/"0" oder "auto") für direkten HTTP- und HTTPS-Proxy-Betrieb aus. */
export function parseCookieSecureModus(rohWert: string | undefined): CookieSecureModus {
  const bereinigt = rohWert?.trim().toLowerCase();
  if (bereinigt === 'true' || bereinigt === '1') return true;
  if (bereinigt === 'false' || bereinigt === '0') return false;
  return 'auto';
}

export function istCookieSicher(req: Request, modus: CookieSecureModus): boolean {
  if (typeof modus === 'boolean') return modus;
  return Boolean(req.secure);
}

function baueSessionCookieHeader(wert: string, maxAgeSekunden: number, sicher: boolean): string {
  const teile = [
    `${SESSION_COOKIE_NAME}=${wert}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${maxAgeSekunden}`,
  ];
  if (sicher) {
    teile.push('Secure');
  }
  return teile.join('; ');
}

/** Setzt das HttpOnly-Session-Cookie auf der HTTP-Antwort. */
export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  cookieSecureModus: CookieSecureModus = parseCookieSecureModus(process.env.COOKIE_SECURE),
): void {
  res.setHeader(
    'Set-Cookie',
    baueSessionCookieHeader(
      encodeURIComponent(token),
      SESSION_DAUER_SEKUNDEN,
      istCookieSicher(req, cookieSecureModus),
    ),
  );
}

/** Löscht das Session-Cookie auf der HTTP-Antwort via Max-Age=0. */
export function clearSessionCookie(
  req: Request,
  res: Response,
  cookieSecureModus: CookieSecureModus = parseCookieSecureModus(process.env.COOKIE_SECURE),
): void {
  res.setHeader(
    'Set-Cookie',
    baueSessionCookieHeader('', 0, istCookieSicher(req, cookieSecureModus)),
  );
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
 * - liest das Session-Token (Authorization: Bearer oder HttpOnly-Session-Cookie)
 * - prüft, ob die Sitzung gültig und nicht abgelaufen ist und lädt das zugehörige Konto (ohne passwortHash)
 * - setzt res.locals.benutzer und res.locals.sessionToken
 * - antwortet bei fehlender oder ungültiger Sitzung mit 401
 */
export function erstelleAnmeldungPruefen(store: PflegeStore): RequestHandler {
  return async (req, res, next) => {
    try {
      const token = extrahiereSessionToken(req);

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
