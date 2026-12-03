import cors from 'cors';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { erstelleAuthRouter } from './routes/auth.ts';
import { erstelleListenRouter } from './routes/listen.ts';
import type { PflegeStore } from './store.ts';

export interface AppOptionen {
  /** Liste explizit erlaubter Frontend-Origins (niemals "*"). */
  allowedOrigins?: string[];
}

const STANDARD_ORIGIN = 'http://localhost:5173';

// Bei credentials: true verweigern Browser ein Wildcard-Origin ("*"); "*" wird daher konsequent verworfen.
function normalisiereErlaubteOrigins(eintraege: string[]): string[] {
  const origins = eintraege
    .map((eintrag) => eintrag.trim())
    .filter((eintrag) => eintrag.length > 0 && eintrag !== '*');

  return origins.length > 0 ? origins : [STANDARD_ORIGIN];
}

function parseErlaubteOrigins(rohWert: string | undefined): string[] {
  const quelle = rohWert && rohWert.trim().length > 0 ? rohWert : STANDARD_ORIGIN;
  return normalisiereErlaubteOrigins(quelle.split(','));
}

/** Erstellt und konfiguriert die Express-Web-API-Anwendung für PflegeRunde. */
export function createApp(store: PflegeStore, options: AppOptionen = {}): Express {
  const app = express();
  app.disable('x-powered-by');

  const erlaubteOrigins =
    options.allowedOrigins && options.allowedOrigins.length > 0
      ? normalisiereErlaubteOrigins(options.allowedOrigins)
      : parseErlaubteOrigins(process.env.FRONTEND_ORIGIN ?? process.env.CORS_ORIGIN);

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
    }),
  );

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (req, res) => {
    void req;
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/auth', erstelleAuthRouter(store));
  app.use('/api/listen', erstelleListenRouter(store));

  // 404-Fallback für unbekannte API-Endpunkte (Express 5 kompatibel ohne Wildcard-Pfad)
  app.use('/api', (req, res) => {
    void req;
    res.status(404).json({ error: 'API-Endpunkt nicht gefunden.' });
  });

  // Zentraler Error-Handler (JSON-Syntaxfehler, PayloadTooLarge und unerwartete Fehler)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    void req;
    void next;

    if (typeof err === 'object' && err !== null) {
      const fehlerObj = err as { type?: string; status?: number; statusCode?: number };
      if (
        fehlerObj.type === 'entity.too.large' ||
        fehlerObj.status === 413 ||
        fehlerObj.statusCode === 413
      ) {
        res.status(413).json({ error: 'Anfragekörper ist zu groß (maximal 2 MB).' });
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
