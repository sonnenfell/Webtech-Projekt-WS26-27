import type { RequestHandler } from 'express';
import type { PflegeStore } from './store.ts';

export interface RateLimitOptionen {
  fensterMs: number;
  maxAnfragen: number;
  fehlermeldung?: string;
  bereich?: string;
}

interface FensterZaehler {
  anzahl: number;
  laeuftAbAm: number;
}

/**
 * Fixed-Window-Rate-Limit-Middleware pro Client-IP ohne Hintergrund-Timer:
 * - Mit übergebenem `store` werden Zähler zentral über MongoDB (Collection "rate_limits") geteilt,
 *   sodass Limits auch über mehrere API-Replikas hinweg konsistent greifen.
 * - Ohne `store` dient eine prozesslokale Map als Fallback.
 */
export function erstelleRateLimiter(
  optionen: RateLimitOptionen,
  store?: PflegeStore,
): RequestHandler {
  const meldung =
    optionen.fehlermeldung ?? 'Zu viele Anfragen. Bitte warte einen Moment und versuche es erneut.';
  const bereich = optionen.bereich ?? 'standard';

  if (store) {
    return async (req, res, next) => {
      try {
        const clientSchluessel = req.ip || req.socket.remoteAddress || 'unbekannt';
        const pruefung = await store.pruefeRateLimit(
          `${bereich}:${clientSchluessel}`,
          optionen.maxAnfragen,
          optionen.fensterMs,
        );
        if (!pruefung.erlaubt) {
          res.setHeader('Retry-After', String(pruefung.restSekunden));
          res.status(429).json({ error: meldung });
          return;
        }
        next();
      } catch (fehler) {
        next(fehler);
      }
    };
  }

  const zaehler = new Map<string, FensterZaehler>();

  return (req, res, next) => {
    const jetzt = Date.now();
    // Abgelaufene Zeitfenster erst bereinigen, wenn die Map deutlich gewachsen ist
    if (zaehler.size > 1000) {
      for (const [schluessel, eintrag] of zaehler.entries()) {
        if (eintrag.laeuftAbAm <= jetzt) {
          zaehler.delete(schluessel);
        }
      }
    }

    const clientSchluessel = req.ip || req.socket.remoteAddress || 'unbekannt';
    const schluessel = `${bereich}:${clientSchluessel}`;
    const aktuell = zaehler.get(schluessel);

    if (!aktuell || aktuell.laeuftAbAm <= jetzt) {
      zaehler.set(schluessel, {
        anzahl: 1,
        laeuftAbAm: jetzt + optionen.fensterMs,
      });
      next();
      return;
    }

    if (aktuell.anzahl >= optionen.maxAnfragen) {
      const restSekunden = Math.max(1, Math.ceil((aktuell.laeuftAbAm - jetzt) / 1000));
      res.setHeader('Retry-After', String(restSekunden));
      res.status(429).json({ error: meldung });
      return;
    }

    aktuell.anzahl += 1;
    next();
  };
}
