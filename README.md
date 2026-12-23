# PflegeRunde (Webtech-Projekt WiSe 2026/27)

**PflegeRunde** ist eine responsive Full-Stack-Webanwendung inklusive mobiler App (React Native / Expo) zur gemeinsamen Organisation von Pflanzen- und Haustierpflege in Wohngemeinschaften, Büros und Familien. Das Projekt entstand im Rahmen des Moduls *Webtechnologien und mobile Anwendungen* (WiSe 2026/27) auf Basis des Figma-Konzepts (Aufgabe 1), des React-Frontends (Aufgabe 2), der Express-/MongoDB-Web-API mit Authentifizierung (Aufgabe 3), der Docker-Containerisierung (Aufgabe 4) sowie der mobilen Anwendung mit React Native / Expo Router (Aufgabe 5).

> **Konsolidierte Abschlussdokumentation:** Eine kompakte Gesamtübersicht zu System- und Container-Architektur, MongoDB-Datenmodell & Indizes, WCAG-2.2-AA-Prüfprotokoll, Dark Mode / Forced Colors Mode sowie allen gemessenen Test- und Coverage-Ergebnissen liegt unter [`docs/ABSCHLUSSDOKUMENTATION.md`](docs/ABSCHLUSSDOKUMENTATION.md).

## Umgesetzte Funktionen und Screens

- **Startseite (`#/`)**: Übersicht aller Einträge der aktiven Liste (1-spaltig auf Smartphones, 2-spaltig ab Tablet-Breite, 3-spaltig auf dem Desktop). Bei mehreren Listen lässt sich über das Listen-Dropdown im Kopfbereich oder auf Mobilgeräten per horizontaler Wischgeste wechseln.
- **Listen-Dropdown und Einstellungen**: Hat der angemeldete Nutzer mehr als eine Liste, erscheint der Listenname auf der Startseite als Dropdown zum Listenwechsel (inkl. voller Tastatursteuerung per Pfeiltasten, `Home`/`End`, `Enter` und `Escape`). Daneben liegt direkt der Einstellungsbutton für die aktive Liste.
- **Schlankes Nutzermenü**: Über den Benutzerbutton oben rechts stehen der Listenwechsel, „Neue Liste erstellen“, „Einer Liste beitreten“ und „Abmelden“ zur Verfügung (WAI-ARIA-Menü mit Pfeiltasten, `Home`/`End`, `Escape` und Fokus-Rückgabe).
- **„Erledigt“-Fortschrittsbutton**: Der Ring um den Button bleibt über 10 Stunden vor dem nächsten Termin komplett grün, füllt sich ab 10 Stunden Restzeit schrittweise gelb, wird bei Fälligkeit vollständig gelb und färbt sich rot, sobald mehr als 15 Prozent der Intervalllänge überzogen wurden. Nach dem Abhaken erscheint eine Rückgängig-Möglichkeit.
- **Pflege-Details (`#/eintraege/:id`)**: Zeigt Standortfoto (oder leeren Platzhalter mit Hinweis), Kategorie, Standort, Aufgabe, Intervall, letzten Bearbeiter und nächsten Termin sowie Bearbeiten, Erledigt-Markierung und Löschdialog mit Bestätigung.
- **Eintrag anlegen und bearbeiten (`#/eintraege/neu`, `#/eintraege/:id/bearbeiten`)**: Getrennte Felder für „Aufgabe“ und das ausklappbare „Intervall“ (1 bis maximal 5 Uhrzeiten, „Täglich“, „Wöchentlich“ oder „Benutzerdefiniert“ mit Wochentags-Buttons Mo–So) sowie Status-Korrektur und clientseitige Bildkomprimierung vor dem binären Upload an `/api/listen/:listeId/bilder`.
- **Rollenbasierte Listeneinstellungen (`#/liste/einstellungen`)**:
  - **Verwaltung (`admin`)**: Listenname ändern, Mitglieder anzeigen, Verwaltungsrechte übertragen/entziehen, Mitglieder per Bestätigungsdialog entfernen, Liste komplett löschen, globale Code-Optionen (Einmalcodes / 24-Stunden-Gültigkeit) steuern sowie kryptografisch erzeugte Zugangscodes einsehen, kopieren und manuell entfernen.
  - **Reguläre Mitglieder (`mitglied`)**: Nur-Lesen-Ansicht für Listenname und Mitgliederliste sowie Möglichkeit, die Liste selbst zu verlassen. Verwaltungsaktionen sind sowohl in der Oberfläche als auch serverseitig (`403 Forbidden`) gesperrt.
- **Neue Liste erstellen (`#/liste/neu`) und Einer Liste beitreten (`#/liste/beitreten`)**: Legt neue Listen über die API an oder fügt angemeldete Nutzer per Zugangscode direkt einer bestehenden Liste hinzu.
- **Anmeldung und Registrierung (`#/anmelden`)**: Serverseitige Session-Authentifizierung per `HttpOnly`-Cookie, Passwort-Hashing mit `crypto.scrypt` (gesalzen), Registrierung mit Duplikatsprüfung (`409 Conflict`), WAI-ARIA-Tabs mit Pfeiltasten-Navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End` + Unterstrich-Indikator) sowie optionale Demo-Schnellzugänge, die über `GET /api/config` (`{ demoAktiv }`) strikt an `SEED_DEMO` gekoppelt sind. Abgemeldete Besucher sehen keine fremden Haushaltsdaten.
- **Lade- und Fehlerzustände**: Sichtbare Ladeanzeigen beim Datenabruf, gesperrte Submit-Buttons während laufender Schreibvorgänge sowie Fehlermeldungen mit „Erneut versuchen“-Button bei nicht erreichbarem Backend.
- **Softwareergonomie**: Jede Unterseite endet mit einem großen „Zurück“-Button am unteren Bildschirmrand für die einhändige Smartphone-Bedienung. Ein Klick auf das Logo in der Kopfzeile führt jederzeit zur Hauptansicht zurück.

## Demo-Konten und Beispiellisten

Beim ersten Start des Servers gegen eine leere MongoDB-Datenbank legt das Seed-Skript (steuerbar über `SEED_DEMO`, Standard im Entwicklungsmodus `true`, bei `NODE_ENV=production` / Docker Compose `false`) automatisch vier Demo-Konten (Passwort jeweils `Pflege123!`, serverseitig mit Salt & `scrypt` gehasht) sowie drei Beispiellisten mit dynamisch relativ zur aktuellen Uhrzeit berechneten Zeitstempeln an.

Über den öffentlichen Endpunkt **`GET /api/config`** (`Cache-Control: no-store`) meldet die API `{ "demoAktiv": true | false }` direkt passend zu `SEED_DEMO`. Sowohl die Web-App als auch die mobile App zeigen die Demo-Schnellzugänge auf der Anmeldeseite **nur** bei `demoAktiv: true` an (*Fail-Closed* bei deaktiviertem `SEED_DEMO` oder Fehler):

- **Max** (`max@wg-koblenz.de`): Verwalter (`admin`) von „WG-Haushalt“ und Mitglied in „Büro-Pflanzen (Etage 2)“ – ideal zum Testen von Listen-Dropdown, Wischgeste und Admin-Funktionen.
- **Lisa** (`lisa@wg-koblenz.de`): Reguläres Mitglied (`mitglied`) in „WG-Haushalt“ – zeigt das Ausblenden des Listen-Dropdowns bei nur einer Liste sowie die eingeschränkte Mitglieder-Ansicht (`403` bei Verwaltungsaktionen).
- **Tom** (`tom@buero-koblenz.de`): Verwalter von „Büro-Pflanzen (Etage 2)“ und Mitglied in „Urlaubsvertretung (Familie Weber)“. Einmalcode für das Büro: `BUERO-7X2P`.
- **Petra** (`petra@nachbarschaft.de`): Verwalterin von „Urlaubsvertretung (Familie Weber)“. Dauerhaft gültiger Beitrittscode zum Testen mit Max oder Lisa: `WEBER-24`.

## Technologiewahl und Architektur

- **Gemeinsame Fachlogik (`shared/`)**: Typen (`shared/types.ts` inkl. `AppKonfiguration`), Intervall-/Fälligkeitsberechnung (`shared/intervall.ts`) und Zugangscode-Hilfsfunktionen (`shared/codes.ts`) werden ohne Duplizierung von Frontend und Backend genutzt.
- **Frontend (`src/`) & PWA**: React 19, TypeScript (`strict: true`) und Vite mit `vite-plugin-pwa` (`manifest.webmanifest`, `192`/`512`/maskable/`apple-touch-icon` PNG-Icons und Workbox-`NetworkFirst`-Caching für App-Shell & öffentliche Assets bei striktem Ausschluss von `/api/*`), entflochten in API-Client (`src/api/client.ts`), Custom Hooks (`src/hooks/useHashRoute.ts`, `src/hooks/usePflegeDaten.ts`), modulare Komponenten (`src/components/`) mit CSS Modules (`*.module.css`) und semantische Design-Tokens für Light Mode, automatischen **Dark Mode** (`color-scheme: light dark` & `prefers-color-scheme: dark`) sowie **Forced Colors Mode** (`src/index.css`, `src/styles/shared.css`).
- **Backend (`server/`)**: Node.js 22+ mit Express 5 und nativer TypeScript-Ausführung (`node server/server.ts`, `strict: true`), `64 KB`-JSON-Payload-Limit (`express.json`, getrennt von binären Foto-Uploads via `express.raw`), gezielter Multi-Origin-CORS-Konfiguration (`credentials: true`, ohne Wildcard `*`), aktiver CSRF-`Origin`-Prüfung für schreibende Methoden (`POST`/`PUT`/`PATCH`/`DELETE`), globalen Sicherheitsheadern (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), Dual-Auth (`HttpOnly`-Cookie im Browser, optional `Authorization: Bearer <token>` per `X-Auth-Mode: bearer` für native Mobile-Clients), normalisiertem Login-Index (`nameNormalisiert`) ohne `409`-Vorab-Enumeration (`401` + Dummy-`scrypt`-Hash bei 0 oder >1 Namenstreffern), konfigurierbarem `trust proxy` (`TRUST_PROXY`, Standard `false`) und `COOKIE_SECURE`, über MongoDB verteiltem Rate-Limiting (`429`), zentraler Auth-Middleware (`anmeldungPruefen`), `Cache-Control: no-store` auf privaten Endpunkten inklusive `/api/bilder/:bildId` sowie `/api/config`, `Location`-Headern bei `201 Created`, serverseitiger Eingabe- und Magic-Byte-Validierung, Upload-Quoten/TTL sowie rollenbasierter Autorisierung (`admin` vs. `mitglied`).
- **Datenbank (MongoDB)**: Offizieller `mongodb`-Treiber mit atomaren Updates (u. a. gezieltes `$set`/`$unset` auf `/erledigt` statt Vollersatz, `$push`, `$pull`, `$inc`, `findOneAndUpdate`) und **15 Indizes** (inkl. `nameNormalisiert` mit automatischem Legacy-Backfill, indiziertem Zugangscode-Lookup ohne Collection-Scan-Fallback, 3 TTL- und 2 Partial-Unique-Slot-Indizes) über die fünf Collections `benutzer`, `listen` (Einträge und Zugangscodes eingebettet, Mitglieder per `userId` referenziert), `sitzungen`, `bilder` (ausgelagerte binäre Standortfotos als BSON `Binary` mit Eintragsbindung und Upload-TTL) und `rate_limits` (replikaübergreifende Rate-Limit-Fenster).
- **Barrierefreiheit und Qualität**: Semantisches HTML5 inkl. `<time dateTime>` für Zeitstempel, WCAG-2.2-AA-Kontraste in Light & Dark Mode (automatisiert per `@axe-core/playwright` mit 0 Verstößen), Skip-Link, dauerhafte Live-Region, Fokusfalle in modalen Dialogen (`role="alertdialog"`), vollständige WAI-ARIA-Pfeiltasten-Navigation (`Header`, `ListenKopf`, `Anmeldung`), `scroll-padding-top` für den fixierten Header sowie entkoppelte Unit-, Komponenten-, API-, Validierungs-, Mobile-Domain-Paritäts-, MongoDB- und Playwright-E2E-Tests (`chromium` Desktop & `Pixel 7` Mobile, `> 75 %` Coverage auch ohne laufende MongoDB). Details siehe [`docs/ABSCHLUSSDOKUMENTATION.md`](docs/ABSCHLUSSDOKUMENTATION.md).

## Mobile Anwendung (`mobile/` · Aufgabe 5)

Ergänzend zur React-Webanwendung liegt im Unterordner `mobile/` eine eigenständige **React-Native-App mit Expo (SDK 58) und Expo Router** (`src/app/`). Sie teilt sich dieselbe REST-API und MongoDB-Datenbank wie das Web-Frontend.

- **Screens & Navigation**:
  - `anmelden` (Login, Registrierung & Demo-Schnellzugänge; Weiterleitung bei aktiver Sitzung)
  - `index` (Startseite mit aktiver Liste, Listen-Wechsler-Pills, `react-native-svg`-Fortschrittsringen, Pull-to-Refresh, Focus-Refresh, Rückgängig-Banner & Fehler-Retry)
  - `eintrag/[id]` (Detailansicht mit Frischabruf per `GET /api/listen/:listeId/eintraege/:id`, Standortfoto, Erledigt-Button, Bearbeiten & Löschdialog)
  - `neu` & `eintrag/[id]/bearbeiten` (gemeinsames Formular mit ausklappbarer `IntervallAuswahl`, `expo-image-picker`-Foto-Upload & Status-Korrektur)
  - `einstellungen` (rollenbasierte Verwaltung von Name, Mitgliedern/Rollen, `Switch`-Code-Optionen, `expo-clipboard`-Kopieren & Listenlöschung/Verlassen)
  - `liste-neu` & `liste-beitreten` (neue Liste erstellen bzw. per Zugangscode beitreten)
- **Dual-Auth (`mobile/src/api.ts`)**: Im Browser (`Platform.OS === 'web'`) werden ausschließlich `HttpOnly`-Cookies (`credentials: 'include'`) verwendet – kein Token gelangt in JavaScript oder `localStorage`. Auf iOS/Android sendet der Client `X-Auth-Mode: bearer`, speichert das Token verschlüsselt über `expo-secure-store` und hängt `Authorization: Bearer <token>` an geschützte API- und Bild-Anfragen an.
- **Dark Mode (`mobile/src/theme.ts`, `mobile/src/themePalette.ts`)**: `userInterfaceStyle: "automatic"` in `mobile/app.json` steuert Light- und Dark-Mode-Paletten automatisch über `useColorScheme()`, `useFarben()` und `useThemenStyles()` (WCAG-AA-Kontraste ≥ 4,5:1 durch `test/mobile/domain.test.ts` geprüft).
- **Konfiguration (`EXPO_PUBLIC_API_URL`)**: Lege bei Bedarf `mobile/.env` auf Basis von `mobile/.env.example` an:
  - Browser / Docker-Web-Ansicht: `EXPO_PUBLIC_API_URL=http://localhost:3001`
  - Smartphone mit Expo Go: LAN-IP deines Rechners, z. B. `EXPO_PUBLIC_API_URL=http://192.168.178.20:3001`
  - Nach jeder Änderung von `mobile/.env` den Entwicklungsserver bzw. das Docker-Image neu starten/bauen, da Expo `EXPO_PUBLIC_*` zur Build-Zeit einbettet.
- **Lokal starten**:

```bash
cd mobile
npm ci
npx expo start          # Expo Go / Dev-Server auf Port 8081
# oder direkt im Browser:
npx expo start --web
```

- **Prüfungen (`mobile/`)**: `npx tsc --noEmit` und `npx expo export --platform web` (zusätzlich im Root via `npx vitest run test/mobile/domain.test.ts` auf 100 % Gleichheit zu `shared/` und WCAG-AA-Kontraste in Light/Dark Mode geprüft).

## Betrieb mit Docker & Docker Compose

Alle vier Komponenten (**React-Frontend**, **Mobile Web-Ansicht**, **Express-Web-API** und **MongoDB**) lassen sich unabhängig von der lokalen Node-/Datenbank-Installation reproduzierbar in getrennten Containern starten.

### Schnellstart mit Docker Compose (Standard: 4 Container)

```bash
# Images bauen und alle vier Container im Hintergrund starten (ohne Demo-Konten;
# für lokale Demo-Daten stattdessen: SEED_DEMO=true docker compose up -d --build)
docker compose up -d --build

# Status und Healthchecks prüfen
docker compose ps

# Container stoppen (benanntes Volume "mongo-daten" bleibt erhalten)
docker compose down
```

- **Frontend (`frontend`)**: Läuft unter `http://localhost:8080` (`nginx:stable-alpine`, Multi-Stage-Build aus `Dockerfile.frontend`).
- **Mobile Web-Ansicht (`mobile`)**: Läuft unter `http://localhost:8082` (Container-Port `8081`, Multi-Stage-Build `node:26-alpine` → `nginx:stable-alpine` aus `mobile/Dockerfile`, `mobile/nginx.conf` mit SPA-Deep-Link-Fallback, `gzip`, Sicherheitsheadern und Build-Arg `EXPO_PUBLIC_API_URL=http://localhost:3001`). Durch den Multi-Stage-Build landen keine Expo-CLI-Build-Pakete im Laufzeit-Image.
- **Web API (`api`)**: Läuft unter `http://localhost:3001` (`node:26-alpine`, `Dockerfile.api` mit `NODE_ENV=production`, `CORS_ORIGIN=http://localhost:8080,http://localhost:8081,http://localhost:8082`, `COOKIE_SECURE=auto`, `SEED_DEMO=false` als sicherer Standard, `TZ=Europe/Berlin` und Healthcheck-Abhängigkeit zu `mongo`).
- **Datenbank (`mongo`)**: Offizielles `mongo:9`-Image, nur intern im Compose-Netzwerk unter `mongodb://mongo:27017` erreichbar, mit persistentem Volume `mongo-daten` unter `/data/db`.

### Optionales Load Balancing hinter nginx

Mit `compose.loadbalancer.yaml` wird die Web API auf drei zustandslose Replikas skaliert und über einen `nginx`-Load-Balancer (`least_conn`, Konfiguration in `nginx/api.conf`, `TRUST_PROXY=1`) unter Port `3001` angesprochen. Da Sessions und Rate-Limit-Zähler zentral in MongoDB gespeichert sind, Schreibzugriffe atomar über MongoDB-Operatoren laufen und parallele Seeding-Aufrufe beim Erststart gegen `E11000`-Duplikate abgesichert sind, funktionieren Anfragen über beliebige Instanzen hinweg ohne Sticky Sessions.

```bash
# 7 Container starten (frontend, mobile, nginx-LB, 3x api, mongo)
docker compose -f compose.yaml -f compose.loadbalancer.yaml up -d --build

# Anfrageverteilung anhand der Hostnamen in den API-Logs beobachten
docker compose -f compose.yaml -f compose.loadbalancer.yaml logs -f api

# Komplett beenden (mit -v zusätzlich Volume löschen)
docker compose -f compose.yaml -f compose.loadbalancer.yaml down
```

### Manueller Einzelstart (ohne Compose)

```bash
# 1. Eigenes Netzwerk und MongoDB-Container starten
docker network create pflegerunde-netz
docker run -d --name mongo --network pflegerunde-netz -v mongo-daten:/data/db mongo:9

# 2. Images lokal bauen
docker build -f Dockerfile.api -t pflegerunde-api .
docker build -f Dockerfile.frontend -t pflegerunde-frontend .
docker build -t pflegerunde-mobile ./mobile

# 3. API-, Frontend- und Mobile-Container starten
docker run -d --name api --network pflegerunde-netz -p 3001:3001 \
  -e MONGODB_URL=mongodb://mongo:27017 \
  -e CORS_ORIGIN=http://localhost:8080,http://localhost:8081,http://localhost:8082 pflegerunde-api
docker run -d --name frontend --network pflegerunde-netz -p 8080:80 pflegerunde-frontend
docker run -d --name mobile --network pflegerunde-netz -p 8082:8081 pflegerunde-mobile
```

### Umgesetzte Optimierungen

- **Schlanke Images & stabiles Caching**: `Dockerfile.frontend` und `mobile/Dockerfile` nutzen Multi-Stage-Builds (`node:26-alpine` → `nginx:stable-alpine`), sodass Build-Tooling (inkl. Expo-CLI-Build-Abhängigkeiten) nicht im Laufzeit-Image landet. `.dockerignore` schließt `mobile` aus den Root-Images aus. `Dockerfile.api` entfernt in einer eigenen Build-Stage Frontend-Pakete (`react`, `react-dom`) vor dem Übertragen der Produktions-Abhängigkeiten, setzt `tzdata` mit `TZ=Europe/Berlin` und läuft als Nicht-Root-User (`USER node`).
- **nginx (`nginx/frontend.conf`, `mobile/nginx.conf`)**: `try_files` als SPA-Fallback für Deep-Links, `gzip`-Komprimierung (inkl. `application/manifest+json`), Sicherheitsheader (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) auf Server- und `location`-Ebene, `Cache-Control: public, max-age=31536000, immutable` auf gehashten Build-Assets sowie `no-cache` für `index.html`, `sw.js`, `registerSW.js` und `manifest.webmanifest`.
- **nginx-Load-Balancer (`nginx/api.conf`)**: Dynamische Docker-DNS-Auflösung (`resolver 127.0.0.11` mit `zone` und `resolve`) für skalierte bzw. neu gestartete API-Replikas ohne Neustart von `nginx` sowie `client_max_body_size 2m` für binäre Standortfoto-Uploads und JSON-Payloads.

## Lokale Einrichtung und Start

### Voraussetzungen

- Node.js 22+ (empfohlen: Node 22 oder 24)
- Laufende MongoDB-Instanz (lokal unter `mongodb://localhost:27017` oder per Docker):

```bash
docker run -d --name pflegerunde-mongo -p 27017:27017 mongo:9
```

### Konfiguration (`.env`)

Kopiere bei Bedarf `.env.example` nach `.env` und passe die Werte an:

| Variable | Standardwert | Beschreibung |
|---|---|---|
| `PORT` | `3001` | Port der Express-Web-API |
| `MONGODB_URL` | `mongodb://localhost:27017` | Verbindungs-URL zu MongoDB |
| `MONGODB_DB` | `pflegerunde` | Datenbankname in MongoDB |
| `FRONTEND_ORIGIN` | `http://localhost:5173,http://localhost:8081` | Erlaubte Frontend-Origin(s) für CORS und CSRF-Origin-Prüfung (kommagetrennt, kein `*`; im Docker-Betrieb via `CORS_ORIGIN` um `http://localhost:8082` ergänzt) |
| `TRUST_PROXY` | `false` | Reverse-Proxy-Vertrauenseinstellung (`false` bei Direktzugriff, `1` hinter `nginx`/Proxy) |
| `COOKIE_SECURE` | `auto` | Steuert das `Secure`-Cookie-Attribut (`auto` über `req.secure` / `X-Forwarded-Proto`, oder `true`/`false`) |
| `SEED_DEMO` | `true` (dev) | Legt Demo-Daten bei leerer DB an (`false` für Produktion ohne Demo-Konten) |
| `TZ` | `Europe/Berlin` | Server-Zeitzone für einheitliche Termin- und Wochentagsberechnung |
| `VITE_API_URL` | `http://localhost:3001` | Basis-URL der API für das Vite-Frontend |
| `EXPO_PUBLIC_API_URL` | `http://localhost:3001` | Basis-URL der API für die mobile Expo-App (`mobile/.env` bzw. Docker-Build-Arg) |

### Starten

```bash
npm install

# Terminal 1: Express-API starten (seedet Demo-Daten bei leerer DB automatisch)
npm run server

# Terminal 2: React-Frontend starten (http://localhost:5173)
npm run dev
```

### Prüf- und Build-Skripte

- `npm run lint`: Prüft Frontend, Shared-Modul, Mobile-Domain-Tests und Backend mit ESLint.
- `npm run typecheck`: Führt die strikte TypeScript-Typprüfung (`tsc -b`, `"strict": true`) für Client, Shared und Server aus.
- `npm test` / `npm run test:unit`: Führt das Vitest-Projekt `unit` (Komponenten-, Hook-, API-, Validierungs-, Rate-Limit- und Mobile-Domain-Paritätstests) ohne MongoDB-Abhängigkeit aus.
- `npm run test:mongo`: Führt das Vitest-Projekt `mongo` (`test/server/mongo.test.ts`) gegen eine laufende MongoDB-Instanz aus.
- `npm run test:all`: Führt sämtliche Vitest-Projekte (`unit` und `mongo`) aus.
- `npm run test:coverage`: Führt das Projekt `unit` mit V8-Coverage-Reporting (`coverage/`) ohne MongoDB aus (**> 75 %** über alle Metriken).
- `npm run test:coverage:all`: Führt `unit` und `mongo` mit V8-Coverage-Reporting aus (wird in CI genutzt).
- `npm run test:e2e`: Führt die Playwright-E2E-Smoke-Tests standardmäßig mit Chromium Desktop und `mobile-chromium` (`Pixel 7`) aus (inkl. Pfeiltasten-Navigation, Skip-Link, Dark Mode, `<time dateTime>`, Mobile-/Reflow-Checks sowie `@axe-core/playwright` WCAG-2.2-AA-Scans).
- `npm run test:e2e:mobile`: Führt die E2E-Tests gezielt im Smartphone-Geräteprojekt (`Pixel 7`) aus.
- `npm run test:e2e:firefox` / `npm run test:e2e:webkit` / `npm run test:e2e:all`: Optionale Cross-Browser-Läufe (benötigen vorab `npx playwright install firefox webkit`).
- `npm run build`: Erstellt den Produktions-Build inkl. PWA-Manifest und Service Worker (`NetworkFirst`, ohne `/api/*`) im Ordner `dist/`.
- `test/server/api.http`: Ausführbare REST-Client-Sammlung mit `client.assert`-Prüfungen über alle 38 Anfragen zum direkten Testen aller Endpunkte und Fehlerfälle (`400`, `401`, `403`, `404`, `409`, `415`).

## REST-API-Übersicht

Alle geschützten Routen nutzen im Browser ein `HttpOnly`-Session-Cookie (`pflegerunde_session`). Native Mobile-Clients können beim Login/Registrieren über `X-Auth-Mode: bearer` zusätzlich ein Session-Token anfordern und per `Authorization: Bearer <token>` senden. Private API-Antworten (inklusive ausgelagerter Fotos) sowie `/api/config` senden `Cache-Control: no-store`; `201 Created`-Antworten setzen einen `Location`-Header, der jeweils per `GET` auflösbar ist. Unverknüpfte Bild-Uploads laufen nach 15 Minuten automatisch per TTL ab und sind pro Liste begrenzt. Fehlerantworten liefern JSON im Format `{ "error": "..." }`.

| Methode | Pfad | Auth / Rolle | Zweck | Statuscodes |
|---|---|---|---|---|
| `GET` | `/api/health` | Öffentlich | Statusprüfung der API | `200` |
| `GET` | `/api/config` | Öffentlich | Laufzeit-Konfiguration (`{ demoAktiv }`, gekoppelt an `SEED_DEMO`) | `200` |
| `POST` | `/api/auth/register` | Öffentlich | Neues Konto anlegen & anmelden (mit Rate-Limit) | `201`, `400`, `409`, `429` |
| `POST` | `/api/auth/login` | Öffentlich | Anmeldung per E-Mail/eindeutigem Namen & Passwort (ohne `409`-Vorab-Enumeration) | `200`, `400`, `401`, `429` |
| `POST` | `/api/auth/logout` | Öffentlich | Sitzung beenden & Cookie löschen | `204` |
| `GET` | `/api/auth/me` | Angemeldet | Aktuell angemeldetes Konto abrufen | `200`, `401` |
| `GET` | `/api/listen` | Angemeldet | Alle Listen des angemeldeten Nutzers abrufen | `200`, `401` |
| `POST` | `/api/listen` | Angemeldet | Neue Pflege-Liste erstellen (Ersteller wird `admin`) | `201`, `400`, `401` |
| `POST` | `/api/listen/beitreten` | Angemeldet | Bestehender Liste per Zugangscode atomar beitreten | `200`, `400`, `401`, `404`, `409`, `429` |
| `GET` | `/api/listen/:listeId` | Listenmitglied | Einzelne Pflege-Liste abrufen (Zugangscodes nur für `admin`) | `200`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/listen/:listeId` | `admin` | Listenname, Beschreibung oder Code-Optionen ändern | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId` | `admin` | Liste inklusive aller Einträge, Codes & Bilder löschen | `204`, `400`, `401`, `403`, `404` |
| `POST` | `/api/listen/:listeId/bilder` | Listenmitglied | Standortfoto binär (JPEG/PNG/WebP, max. 1,5 MB, mit Listen-Quote & 15-Min.-TTL) hochladen | `201`, `400`, `401`, `403`, `404`, `409`, `413`, `415`, `429` |
| `GET` | `/api/bilder/:bildId` | Listenmitglied | Ausgelagertes Standortfoto privat (`no-store`) abrufen | `200`, `400`, `401`, `403`, `404` |
| `POST` | `/api/listen/:listeId/eintraege` | Listenmitglied | Neuen Pflege-Eintrag anlegen | `201`, `400`, `401`, `403`, `404` |
| `GET` | `/api/listen/:listeId/eintraege/:eintragId` | Listenmitglied | Einzelnen Pflege-Eintrag abrufen | `200`, `400`, `401`, `403`, `404` |
| `PUT` | `/api/listen/:listeId/eintraege/:eintragId` | Listenmitglied | Pflege-Eintrag vollständig ersetzen (inkl. Status-Korrektur/Undo) | `200`, `400`, `401`, `403`, `404`, `409` |
| `POST` | `/api/listen/:listeId/eintraege/:eintragId/erledigt` | Listenmitglied | Pflege-Eintrag per gezieltem `$set`/`$unset` als erledigt markieren | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId/eintraege/:eintragId` | Listenmitglied | Pflege-Eintrag (und verknüpftes Bild) löschen | `204`, `400`, `401`, `403`, `404` |
| `POST` | `/api/listen/:listeId/codes` | `admin` | Kryptografischen Zugangscode generieren | `201`, `400`, `401`, `403`, `404` |
| `GET` | `/api/listen/:listeId/codes/:codeId` | `admin` | Einzelnen Zugangscode abrufen | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId/codes/:codeId` | `admin` | Zugangscode löschen | `204`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/listen/:listeId/mitglieder/:userId` | `admin` | Mitgliedsrolle zwischen `admin` und `mitglied` ändern | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId/mitglieder/:userId` | `admin` / selbst | Mitglied entfernen (`mitglied` nur sich selbst) | `204`, `400`, `401`, `403`, `404` |
