/** Einstiegspunkt des PflegeRunde-API-Servers (MongoDB-Verbindung, Seeding und HTTP-Server). */
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.ts';
import { MongoPflegeStore } from './db.ts';
import { seedWennLeer } from './seed.ts';

/** Prüft anhand von SEED_DEMO (oder NODE_ENV), ob Demo-Konten bei leerer DB angelegt werden sollen. */
export function sollDemoSeeden(env: Record<string, string | undefined> = process.env): boolean {
  const explizit = env.SEED_DEMO?.trim().toLowerCase();
  if (explizit === 'true' || explizit === '1') return true;
  if (explizit === 'false' || explizit === '0') return false;
  return env.NODE_ENV !== 'production';
}

async function starten(): Promise<void> {
  // Lokale .env-Datei laden, falls vorhanden (ohne externes dotenv-Paket über Node-Bordmittel).
  if (existsSync('.env')) {
    process.loadEnvFile?.('.env');
  }

  const port = Number(process.env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`Ungültiger PORT-Wert: "${process.env.PORT}"`);
    process.exit(1);
  }

  const store = await MongoPflegeStore.verbinden();
  const bereinigteBilder = await store.bereinigeVerwaisteBilder();
  if (bereinigteBilder > 0) {
    console.log(`${bereinigteBilder} verwaiste oder abgelaufene Standortfotos wurden bereinigt.`);
  }
  if (sollDemoSeeden()) {
    const geseedet = await seedWennLeer(store);
    if (geseedet) {
      console.log('Demo-Benutzer und Beispiellisten wurden in MongoDB angelegt.');
    }
  }

  const app = createApp(store);
  const server = app.listen(port, () => {
    console.log(`PflegeRunde API läuft auf http://localhost:${port}`);
  });

  // Graceful Shutdown: nimmt bei SIGINT/SIGTERM keine neuen Anfragen mehr an und schließt
  // anschließend die MongoDB-Verbindung sauber.
  let wirdBeendet = false;
  const sauberBeenden = (signal: string) => {
    if (wirdBeendet) return;
    wirdBeendet = true;
    console.log(`Signal ${signal} empfangen – Server wird sauber beendet...`);

    server.close(async (closeErr) => {
      if (closeErr) {
        console.error('Fehler beim Schließen des HTTP-Servers:', closeErr);
      }
      try {
        await store.schliessen();
      } catch (dbErr) {
        console.error('Fehler beim Schließen der MongoDB-Verbindung:', dbErr);
      }
      process.exit(closeErr ? 1 : 0);
    });
  };

  process.on('SIGINT', () => sauberBeenden('SIGINT'));
  process.on('SIGTERM', () => sauberBeenden('SIGTERM'));
}

const istDirekterStart =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (istDirekterStart) {
  starten().catch((fehler) => {
    console.error('Serverstart fehlgeschlagen:', fehler);
    process.exit(1);
  });
}
