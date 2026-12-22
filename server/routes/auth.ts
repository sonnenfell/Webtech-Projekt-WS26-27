import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Request, RequestHandler, Response } from 'express';
import {
  clearSessionCookie,
  DUMMY_PASSWORT_HASH,
  erstelleAnmeldungPruefen,
  erzeugeSessionToken,
  extrahiereSessionToken,
  hashPasswort,
  holeAngemeldetenBenutzer,
  parseCookieSecureModus,
  pruefePasswort,
  SESSION_DAUER_MS,
  setSessionCookie,
  zuOeffentlichemBenutzer,
} from '../auth.ts';
import type { CookieSecureModus } from '../auth.ts';
import { erstelleRateLimiter } from '../rateLimit.ts';
import type { RateLimitOptionen } from '../rateLimit.ts';
import type { PflegeStore } from '../store.ts';
import type { BenutzerDokument } from '../types.ts';
import { validiereLogin, validiereRegistrierung } from '../validation.ts';

export interface AuthRouterOptionen {
  cookieSecure?: CookieSecureModus;
  rateLimit?: RateLimitOptionen | false;
}

const STANDARD_AUTH_LIMIT: RateLimitOptionen = {
  fensterMs: 15 * 60 * 1000,
  maxAnfragen: 20,
  fehlermeldung: 'Zu viele Anmelde- oder Registrierungsversuche. Bitte warte einen Moment.',
};

// Fängt den MongoDB-Duplicate-Key-Fehler (Code 11000) ab, falls zwei parallele Registrierungen
// zwischen Vorabprüfung und insertOne dieselbe E-Mail-Adresse verwenden.
function istDuplicateKeyFehler(fehler: unknown): boolean {
  return (
    typeof fehler === 'object' &&
    fehler !== null &&
    'code' in fehler &&
    (fehler as { code?: unknown }).code === 11000
  );
}

/** Prüft, ob ein nativer Client explizit ein Bearer-Token im JSON-Body anfordert (`X-Auth-Mode: bearer`). */
function fordertBearerTokenAn(req: Request): boolean {
  const modus = req.headers['x-auth-mode'];
  return typeof modus === 'string' && modus.trim().toLowerCase() === 'bearer';
}

/** Legt eine neue Sitzung im Store an, setzt das HttpOnly-Cookie und gibt das Token zurück. */
async function sitzungStarten(
  store: PflegeStore,
  req: Request,
  res: Response,
  userId: string,
  cookieSecure: CookieSecureModus,
  jetzt: Date = new Date(),
): Promise<string> {
  const token = erzeugeSessionToken();
  await store.erstelleSitzung({
    token,
    userId,
    erstelltAm: jetzt.toISOString(),
    laeuftAbAm: new Date(jetzt.getTime() + SESSION_DAUER_MS),
  });
  setSessionCookie(req, res, token, cookieSecure);
  return token;
}

/** Erstellt den Router für Authentifizierungs-Endpunkte unter /api/auth. */
export function erstelleAuthRouter(store: PflegeStore, optionen: AuthRouterOptionen = {}): Router {
  const router = Router();
  const anmeldungPruefen = erstelleAnmeldungPruefen(store);
  const cookieSecure =
    optionen.cookieSecure ?? parseCookieSecureModus(process.env.COOKIE_SECURE);
  const authLimitOptionen =
    optionen.rateLimit === false ? null : (optionen.rateLimit ?? STANDARD_AUTH_LIMIT);
  const authLimitMiddleware: RequestHandler = authLimitOptionen
    ? erstelleRateLimiter(
        { ...authLimitOptionen, bereich: authLimitOptionen.bereich ?? 'auth' },
        store,
      )
    : (_req, _res, next) => next();

  // Private Auth-Antworten niemals im Browser- oder Proxy-Cache speichern
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // POST /api/auth/register – neues Konto anlegen und direkt anmelden
  router.post('/register', authLimitMiddleware, async (req, res, next) => {
    try {
      const geprueft = validiereRegistrierung(req.body);
      if (!geprueft.ok) {
        res.status(400).json({ error: geprueft.fehler });
        return;
      }

      const { name, email, passwort } = geprueft.wert;
      const vorhanden = await store.findeBenutzerNachEmail(email);
      if (vorhanden) {
        res.status(409).json({ error: 'Für diese E-Mail-Adresse existiert bereits ein Konto.' });
        return;
      }

      const passwortHash = await hashPasswort(passwort);
      const jetzt = new Date();
      const neuerBenutzer: BenutzerDokument = {
        id: `user-${randomUUID()}`,
        name,
        email,
        passwortHash,
        erstelltAm: jetzt.toISOString(),
      };

      try {
        await store.erstelleBenutzer(neuerBenutzer);
      } catch (fehler) {
        if (istDuplicateKeyFehler(fehler)) {
          res.status(409).json({ error: 'Für diese E-Mail-Adresse existiert bereits ein Konto.' });
          return;
        }
        throw fehler;
      }

      const token = await sitzungStarten(store, req, res, neuerBenutzer.id, cookieSecure, jetzt);
      res.location('/api/auth/me');
      const antwort = fordertBearerTokenAn(req)
        ? { benutzer: zuOeffentlichemBenutzer(neuerBenutzer), token }
        : { benutzer: zuOeffentlichemBenutzer(neuerBenutzer) };
      res.status(201).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/auth/login – Anmeldung per E-Mail-Adresse oder eindeutigem Benutzernamen
  router.post('/login', authLimitMiddleware, async (req, res, next) => {
    try {
      const geprueft = validiereLogin(req.body);
      if (!geprueft.ok) {
        res.status(400).json({ error: geprueft.fehler });
        return;
      }

      const { kennung, passwort } = geprueft.wert;
      let benutzer = await store.findeBenutzerNachEmail(kennung);
      if (!benutzer) {
        const namenTreffer = await store.findeBenutzerNachName(kennung);
        if (namenTreffer.length > 1) {
          res.status(409).json({
            error:
              'Dieser Benutzername ist mehrfach vergeben. Bitte melde dich mit deiner E-Mail-Adresse an.',
          });
          return;
        }
        benutzer = namenTreffer[0] ?? null;
      }

      if (!benutzer) {
        // Gleichmäßige scrypt-Laufzeit verhindert Konto-Enumeration über Antwortzeiten.
        await pruefePasswort(passwort, DUMMY_PASSWORT_HASH);
        res.status(401).json({ error: 'Ungültige Anmeldedaten.' });
        return;
      }

      const passwortKorrekt = await pruefePasswort(passwort, benutzer.passwortHash);
      if (!passwortKorrekt) {
        res.status(401).json({ error: 'Ungültige Anmeldedaten.' });
        return;
      }

      const token = await sitzungStarten(store, req, res, benutzer.id, cookieSecure);
      const antwort = fordertBearerTokenAn(req)
        ? { benutzer: zuOeffentlichemBenutzer(benutzer), token }
        : { benutzer: zuOeffentlichemBenutzer(benutzer) };
      res.status(200).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/auth/logout – aktuelle Sitzung (Cookie oder Bearer) löschen und Cookie entfernen
  router.post('/logout', async (req, res, next) => {
    try {
      const token = extrahiereSessionToken(req);
      if (token) {
        await store.loescheSitzung(token);
      }
      clearSessionCookie(req, res, cookieSecure);
      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  // GET /api/auth/me – liefert den aktuell angemeldeten Benutzer
  router.get('/me', anmeldungPruefen, (_req, res) => {
    const benutzer = holeAngemeldetenBenutzer(res);
    res.status(200).json({ benutzer });
  });

  return router;
}
