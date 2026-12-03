import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import {
  clearSessionCookie,
  erstelleAnmeldungPruefen,
  erzeugeSessionToken,
  hashPasswort,
  holeAngemeldetenBenutzer,
  parseCookies,
  pruefePasswort,
  SESSION_COOKIE_NAME,
  SESSION_DAUER_MS,
  setSessionCookie,
  zuOeffentlichemBenutzer,
} from '../auth.ts';
import type { PflegeStore } from '../store.ts';
import type { BenutzerDokument } from '../types.ts';
import { validiereLogin, validiereRegistrierung } from '../validation.ts';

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

/** Legt eine neue Sitzung im Store an und setzt das zugehörige HttpOnly-Cookie. */
async function sitzungStarten(
  store: PflegeStore,
  res: Response,
  userId: string,
  jetzt: Date = new Date(),
): Promise<void> {
  const token = erzeugeSessionToken();
  await store.erstelleSitzung({
    token,
    userId,
    erstelltAm: jetzt.toISOString(),
    laeuftAbAm: new Date(jetzt.getTime() + SESSION_DAUER_MS),
  });
  setSessionCookie(res, token);
}

/** Erstellt den Router für Authentifizierungs-Endpunkte unter /api/auth. */
export function erstelleAuthRouter(store: PflegeStore): Router {
  const router = Router();
  const anmeldungPruefen = erstelleAnmeldungPruefen(store);

  // POST /api/auth/register – neues Konto anlegen und direkt anmelden
  router.post('/register', async (req, res, next) => {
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

      await sitzungStarten(store, res, neuerBenutzer.id, jetzt);
      res.status(201).json({ benutzer: zuOeffentlichemBenutzer(neuerBenutzer) });
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/auth/login – Anmeldung per E-Mail-Adresse oder Benutzername
  router.post('/login', async (req, res, next) => {
    try {
      const geprueft = validiereLogin(req.body);
      if (!geprueft.ok) {
        res.status(400).json({ error: geprueft.fehler });
        return;
      }

      const { kennung, passwort } = geprueft.wert;
      const benutzer = await store.findeBenutzerNachKennung(kennung);
      if (!benutzer) {
        res.status(401).json({ error: 'Ungültige Anmeldedaten.' });
        return;
      }

      const passwortKorrekt = await pruefePasswort(passwort, benutzer.passwortHash);
      if (!passwortKorrekt) {
        res.status(401).json({ error: 'Ungültige Anmeldedaten.' });
        return;
      }

      await sitzungStarten(store, res, benutzer.id);
      res.status(200).json({ benutzer: zuOeffentlichemBenutzer(benutzer) });
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/auth/logout – aktuelle Sitzung im Store löschen und Cookie entfernen
  router.post('/logout', async (req, res, next) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE_NAME];
      if (token) {
        await store.loescheSitzung(token);
      }
      clearSessionCookie(res);
      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  // GET /api/auth/me – liefert den aktuell angemeldeten Benutzer
  router.get('/me', anmeldungPruefen, (req, res) => {
    void req;
    const benutzer = holeAngemeldetenBenutzer(res);
    res.status(200).json({ benutzer });
  });

  return router;
}
