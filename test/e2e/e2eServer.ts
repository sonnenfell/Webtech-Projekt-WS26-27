/** Isolierter E2E-API-Runner mit echtem Express-Router und zurücksetzbarem In-Memory-Store. */
import type { Server } from 'node:http';
import express from 'express';
import { createApp } from '../../server/app.ts';
import { seedWennLeer } from '../../server/seed.ts';
import { InMemoryPflegeStore } from '../server/memoryStore.ts';

const port = Number(process.env.E2E_API_PORT ?? '3101');
const frontendOrigin = process.env.E2E_FRONTEND_ORIGIN ?? 'http://127.0.0.1:4173';

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Ungültiger E2E_API_PORT-Wert: "${process.env.E2E_API_PORT}"`);
  process.exit(1);
}

let aktiverApiHandler = await erstelleFrischeApiApp();

async function erstelleFrischeApiApp() {
  const store = new InMemoryPflegeStore();
  await seedWennLeer(store);
  return createApp(store, {
    allowedOrigins: [frontendOrigin],
    logRequests: false,
    rateLimit: false,
    demoAktiv: true,
  });
}

const wrapper = express();
wrapper.disable('x-powered-by');

// Nur in diesem E2E-Test-Wrapper verfügbar; setzt vor jedem Test auf frische Demo-Daten zurück.
wrapper.post('/__e2e/reset', (_req, res, next) => {
  void erstelleFrischeApiApp()
    .then((neueApp) => {
      aktiverApiHandler = neueApp;
      res.status(204).send();
    })
    .catch(next);
});

wrapper.use((req, res, next) => {
  aktiverApiHandler(req, res, next);
});

const server: Server = wrapper.listen(port, '127.0.0.1', () => {
  console.log(`PflegeRunde E2E-API läuft auf http://127.0.0.1:${port}`);
});

let wirdBeendet = false;
function sauberBeenden(signal: string) {
  if (wirdBeendet) return;
  wirdBeendet = true;
  console.log(`Signal ${signal} empfangen – E2E-API wird beendet...`);
  server.close((err) => {
    if (err) {
      console.error('Fehler beim Schließen der E2E-API:', err);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => sauberBeenden('SIGINT'));
process.on('SIGTERM', () => sauberBeenden('SIGTERM'));
