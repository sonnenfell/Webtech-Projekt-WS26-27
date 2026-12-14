import type { RequestHandler } from 'express';

export interface RateLimitOptionen {
  fensterMs: number;
  maxAnfragen: number;
  fehlermeldung?: string;
}

interface FensterZaehler {
  anzahl: number;
  laeuftAbAm: number;
}

/**
 * Schlanke Fixed-Window-Rate-Limit-Middleware pro Client-IP ohne Hintergrund-Timer,
 * damit Prozesse und Test-Runner ohne offene Handles sauber beenden.
 */
export function erstelleRateLimiter(optionen: RateLimitOptionen): RequestHandler {
  const zaehler = new Map<string, FensterZaehler>();
  const meldung =
    optionen.fehlermeldung ?? 'Zu viele Anfragen. Bitte warte einen Moment und versuche es erneut.';

  return (req, res, next) => {
    const jetzt = Date.now();
    // Bei großem Map-Bestand abgelaufene Fenster verzögert bereinigen
    if (zaehler.size > 1000) {
      for (const [schluessel, eintrag] of zaehler.entries()) {
        if (eintrag.laeuftAbAm <= jetzt) {
          zaehler.delete(schluessel);
        }
      }
    }

    const clientSchluessel = req.ip || req.socket.remoteAddress || 'unbekannt';
    const aktuell = zaehler.get(clientSchluessel);

    if (!aktuell || aktuell.laeuftAbAm <= jetzt) {
      zaehler.set(clientSchluessel, {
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
