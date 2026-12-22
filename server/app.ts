import { hostname } from 'node:os';
import cors from 'cors';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import type { CookieSecureModus } from './auth.ts';
import type { RateLimitOptionen } from './rateLimit.ts';
import { erstelleAuthRouter } from './routes/auth.ts';
import { erstelleBilderRouter } from './routes/bilder.ts';
import { erstelleListenRouter } from './routes/listen.ts';
import type { PflegeStore } from './store.ts';

export interface AppOptionen {
  /** Liste explizit erlaubter Frontend-Origins (niemals "*"). */
  allowedOrigins?: string[];
  /** Protokolliert eingehende HTTP-Anfragen (Standard: aktiv außerhalb von Tests). */
  logRequests?: boolean;
  /** Reverse-Proxy-Vertrauenseinstellung (Standard: false bzw. TRUST_PROXY). */
  trustProxy?: boolean | number | string;
  /** Steuerung des Secure-Attributs für Session-Cookies ("auto" prüft req.secure). */
  cookieSecure?: CookieSecureModus;
  /** Rate-Limiting für Auth-/Beitritts-Endpunkte (oder false zum Deaktivieren in Tests). */
  rateLimit?: RateLimitOptionen | false;
}

const STANDARD_ORIGINS = ['http://localhost:5173', 'http://localhost:8081'];
const ZUSTANDSAENDERNDE_METHODEN = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Parst TRUST_PROXY ("false"/"0", "true", positive Hop-Anzahl oder Proxy-Bereich), Standard: false. */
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

// Bei credentials: true verweigern Browser ein Wildcard-Origin ("*"); "*" wird daher konsequent verworfen.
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

  // Globale Sicherheitsheader für alle API-Antworten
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

  // CSRF-Origin-Schutz: cors() unterdrückt nur Response-Header; fremde Origins werden bei Schreibzugriffen aktiv geblockt.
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

  app.use(express.json({ limit: '2mb' }));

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

  app.use(
    '/api/auth',
    erstelleAuthRouter(store, {
      cookieSecure: options.cookieSecure,
      rateLimit: options.rateLimit,
    }),
  );
  app.use('/api/listen', erstelleListenRouter(store, { rateLimit: options.rateLimit }));
  app.use('/api/bilder', erstelleBilderRouter(store));

  // 404-Fallback für unbekannte API-Endpunkte (Express 5 kompatibel ohne Wildcard-Pfad)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API-Endpunkt nicht gefunden.' });
  });

  // Zentraler Error-Handler (JSON-Syntaxfehler, PayloadTooLarge und unerwartete Fehler)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    // 4. Parameter ist für Express zur Erkennung als Error-Middleware zwingend erforderlich.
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
