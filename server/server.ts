import { existsSync } from 'node:fs';
import { createApp } from './app.ts';
import { MongoPflegeStore } from './db.ts';
import { seedWennLeer } from './seed.ts';

if (existsSync('.env')) {
  process.loadEnvFile?.('.env');
}

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Ungültiger PORT-Wert: "${process.env.PORT}"`);
  process.exit(1);
}

async function starten(): Promise<void> {
  const store = await MongoPflegeStore.verbinden();
  const geseedet = await seedWennLeer(store);
  if (geseedet) {
    console.log('Demo-Benutzer und Beispiellisten wurden in MongoDB angelegt.');
  }

  const app = createApp(store);
  const server = app.listen(port, () => {
    console.log(`PflegeRunde API läuft auf http://localhost:${port}`);
  });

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

starten().catch((fehler) => {
  console.error('Serverstart fehlgeschlagen:', fehler);
  process.exit(1);
});
