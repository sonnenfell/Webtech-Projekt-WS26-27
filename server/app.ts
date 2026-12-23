import { hostname } from 'node:os';
import cors from 'cors';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import type { CookieSecureModus } from './auth.ts';
import type { RateLimitOptionen } from './rateLimit.ts';
import { erstelleAuthRouter } from './routes/auth.ts';
import { erstelleBilderRouter } from './routes/bilder.ts';
import { erstelleListenRouter } from './routes/listen.ts';
import { sollDemoSeeden } from './seed.ts';
import type { PflegeStore } from './store.ts';

export interface AppOptionen {
  /** Liste explizit erlaubter Frontend-Origins (niemals "*"). */
  allowedOrigins?: string[];
  /** Protokolliert eingehende HTTP-Anfragen (Standard: aktiv außerhalb von Tests). */
  logRequests?: boolean;
  /** Vertrauenseinstellung für einen Reverse-Proxy (Standard: false bzw. TRUST_PROXY). */
  trustProxy?: boolean | number | string;
  /** Steuerung des Secure-Attributs für Session-Cookies ("auto" prüft req.secure). */
  cookieSecure?: CookieSecureModus;
  /** Rate-Limiting für Auth-/Beitritts-Endpunkte (oder false zum Deaktivieren in Tests). */
  rateLimit?: RateLimitOptionen | false;
  /** Steuert, ob GET /api/config Demo-Schnellzugänge meldet (Standard: sollDemoSeeden()). */
  demoAktiv?: boolean;
}

const STANDARD_ORIGINS = ['http://localhost:5173', 'http://localhost:8081'];
const ZUSTANDSAENDERNDE_METHODEN = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Parst TRUST_PROXY ("false"/"0", "true", positive Hop-Anzahl oder Proxy-Adresse). Bei leerem Wert gilt false. */
export function parseTrustProxy(rohWert: string | undefined): boolean | number | string {
  const bereinigt = rohWert?.trim();
  if (!bereinigt) return false;
  const klein = bereinigt.toLowerCase();
  if (klein === 'false' || klein === '0') return false;
  if (klein === 'true') return true;
  if (/^\d+$/.test(bereinigt)) {
    const anzahl = Number(bereinigt);
    if (Number.isSafeInteger(anzahl) && anzahl > 0) return anzahl;
  }
  return bereinigt;
}

// Browser lehnen ein Wildcard-Origin ("*") bei credentials: true ab, daher wird "*" verworfen.
function normalisiereErlaubteOrigins(eintraege: string[]): string[] {
  const origins = eintraege
    .map((eintrag) => eintrag.trim())
    .filter((eintrag) => eintrag.length > 0 && eintrag !== '*');

  return origins.length > 0 ? origins : [...STANDARD_ORIGINS];
}

function parseErlaubteOrigins(rohWert: string | undefined): string[] {
  const quelle = rohWert && rohWert.trim().length > 0 ? rohWert : STANDARD_ORIGINS.join(',');
  return normalisiereErlaubteOrigins(quelle.split(','));
}

/** Erstellt und konfiguriert die Express-Web-API-Anwendung für PflegeRunde. */
export function createApp(store: PflegeStore, options: AppOptionen = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? parseTrustProxy(process.env.TRUST_PROXY));

  // Sicherheitsheader für alle API-Antworten
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  const erlaubteOrigins =
    options.allowedOrigins && options.allowedOrigins.length > 0
      ? normalisiereErlaubteOrigins(options.allowedOrigins)
      : parseErlaubteOrigins(
          process.env.FRONTEND_ORIGIN?.trim() || process.env.CORS_ORIGIN?.trim(),
        );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || erlaubteOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Auth-Mode'],
      exposedHeaders: ['Location', 'Retry-After'],
    }),
  );

  // Zusätzlicher CSRF-Origin-Schutz: cors() lässt Antwort-Header weg, stoppt die Anfrage allein aber nicht. Fremde Origins werden bei Schreibzugriffen daher direkt mit 403 blockiert.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      ZUSTANDSAENDERNDE_METHODEN.has(req.method) &&
      typeof origin === 'string' &&
      origin.length > 0 &&
      !erlaubteOrigins.includes(origin)
    ) {
      res.status(403).json({ error: 'Anfrage von nicht erlaubtem Origin abgelehnt.' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  const anfragenLoggen =
    options.logRequests ?? (process.env.NODE_ENV !== 'test' && !process.env.VITEST);
  if (anfragenLoggen) {
    const instanz = hostname();
    app.use((req, _res, next) => {
      console.log(`[${instanz}] ${req.method} ${req.url}`);
      next();
    });
  }

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  const demoAktiv = options.demoAktiv ?? sollDemoSeeden();
  app.get('/api/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ demoAktiv });
  });

  app.use(
    '/api/auth',
    erstelleAuthRouter(store, {
      cookieSecure: options.cookieSecure,
      rateLimit: options.rateLimit,
    }),
  );
  app.use('/api/listen', erstelleListenRouter(store, { rateLimit: options.rateLimit }));
  app.use('/api/bilder', erstelleBilderRouter(store));

  // Unbekannte API-Pfade mit 404 beantworten (ohne Wildcard-Syntax für Express 5)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API-Endpunkt nicht gefunden.' });
  });

  // Zentrale Fehlerbehandlung für zu große Payloads, defektes JSON und unerwartete Serverfehler
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    // Express erkennt eine Fehler-Middleware erst anhand von vier Parametern, daher bleibt next in der Signatur.
    void next;

    if (typeof err === 'object' && err !== null) {
      const fehlerObj = err as { type?: string; status?: number; statusCode?: number };
      if (
        fehlerObj.type === 'entity.too.large' ||
        fehlerObj.status === 413 ||
        fehlerObj.statusCode === 413
      ) {
        res.status(413).json({ error: 'Anfragekörper ist zu groß.' });
        return;
      }
      if (
        fehlerObj.type === 'entity.parse.failed' ||
        (err instanceof SyntaxError && (fehlerObj.status === 400 || fehlerObj.statusCode === 400))
      ) {
        res.status(400).json({ error: 'Ungültiges JSON im Anfragekörper.' });
        return;
      }
    }

    console.error('Unerwarteter Serverfehler:', err);
    res.status(500).json({ error: 'Interner Serverfehler.' });
  });

  return app;
}
