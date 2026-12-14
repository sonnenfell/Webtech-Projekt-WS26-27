# PflegeRunde (Webtech-Projekt WiSe 2026/27)

**PflegeRunde** ist eine responsive Full-Stack-Webanwendung zur gemeinsamen Organisation von Pflanzen- und Haustierpflege in Wohngemeinschaften, Büros und Familien. Das Projekt entstand im Rahmen des Moduls *Webtechnologien und mobile Anwendungen* (WiSe 2026/27) auf Basis des Figma-Konzepts (Aufgabe 1), des React-Frontends (Aufgabe 2), der Express-/MongoDB-Web-API mit Authentifizierung (Aufgabe 3) sowie der Docker-Containerisierung (Aufgabe 4).

## Umgesetzte Funktionen und Screens

- **Startseite (`#/`)**: Übersicht aller Einträge der aktiven Liste (1-spaltig auf Smartphones, 2-spaltig ab Tablet-Breite, 3-spaltig auf dem Desktop). Bei mehreren Listen lässt sich über das Listen-Dropdown im Kopfbereich oder auf Mobilgeräten per horizontaler Wischgeste wechseln.
- **Listen-Dropdown und Einstellungen**: Hat der angemeldete Nutzer mehr als eine Liste, erscheint der Listenname auf der Startseite als Dropdown zum Listenwechsel. Daneben liegt direkt der Einstellungsbutton für die aktive Liste.
- **Schlankes Nutzermenü**: Über den Benutzerbutton oben rechts stehen der Listenwechsel, „Neue Liste erstellen“, „Einer Liste beitreten“ und „Abmelden“ zur Verfügung.
- **„Erledigt“-Fortschrittsbutton**: Der Ring um den Button bleibt über 10 Stunden vor dem nächsten Termin komplett grün, füllt sich ab 10 Stunden Restzeit schrittweise gelb, wird bei Fälligkeit vollständig gelb und färbt sich rot, sobald mehr als 15 Prozent der Intervalllänge überzogen wurden. Nach dem Abhaken erscheint eine Rückgängig-Möglichkeit.
- **Pflege-Details (`#/eintraege/:id`)**: Zeigt Standortfoto (oder leeren Platzhalter mit Hinweis), Kategorie, Standort, Aufgabe, Intervall, letzten Bearbeiter und nächsten Termin sowie Bearbeiten, Erledigt-Markierung und Löschdialog mit Bestätigung.
- **Eintrag anlegen und bearbeiten (`#/eintraege/neu`, `#/eintraege/:id/bearbeiten`)**: Getrennte Felder für „Aufgabe“ und das ausklappbare „Intervall“ (1 bis maximal 5 Uhrzeiten, „Täglich“, „Wöchentlich“ oder „Benutzerdefiniert“ mit Wochentags-Buttons Mo–So) sowie Status-Korrektur und clientseitige Bildkomprimierung vor dem binären Upload an `/api/listen/:listeId/bilder`.
- **Rollenbasierte Listeneinstellungen (`#/liste/einstellungen`)**:
  - **Verwaltung (`admin`)**: Listenname ändern, Mitglieder anzeigen, Verwaltungsrechte übertragen/entziehen, Mitglieder per Bestätigungsdialog entfernen, Liste komplett löschen, globale Code-Optionen (Einmalcodes / 24-Stunden-Gültigkeit) steuern sowie kryptografisch erzeugte Zugangscodes einsehen, kopieren und manuell entfernen.
  - **Reguläre Mitglieder (`mitglied`)**: Nur-Lesen-Ansicht für Listenname und Mitgliederliste sowie Möglichkeit, die Liste selbst zu verlassen. Verwaltungsaktionen sind sowohl in der Oberfläche als auch serverseitig (`403 Forbidden`) gesperrt.
- **Neue Liste erstellen (`#/liste/neu`) und Einer Liste beitreten (`#/liste/beitreten`)**: Legt neue Listen über die API an oder fügt angemeldete Nutzer per Zugangscode direkt einer bestehenden Liste hinzu.
- **Anmeldung und Registrierung (`#/anmelden`)**: Serverseitige Session-Authentifizierung per `HttpOnly`-Cookie, Passwort-Hashing mit `crypto.scrypt` (gesalzen), Registrierung mit Duplikatsprüfung (`409 Conflict`) sowie Demo-Schnellzugängen, die den regulären Login-Endpunkt nutzen. Abgemeldete Besucher sehen keine fremden Haushaltsdaten.
- **Lade- und Fehlerzustände**: Sichtbare Ladeanzeigen beim Datenabruf, gesperrte Submit-Buttons während laufender Schreibvorgänge sowie Fehlermeldungen mit „Erneut versuchen“-Button bei nicht erreichbarem Backend.
- **Softwareergonomie**: Jede Unterseite endet mit einem großen „Zurück“-Button am unteren Bildschirmrand für die einhändige Smartphone-Bedienung. Ein Klick auf das Logo in der Kopfzeile führt jederzeit zur Hauptansicht zurück.

## Demo-Konten und Beispiellisten

Beim ersten Start des Servers gegen eine leere MongoDB-Datenbank legt das Seed-Skript (steuerbar über `SEED_DEMO`) automatisch vier Demo-Konten (Passwort jeweils `Pflege123!`, serverseitig mit Salt & `scrypt` gehasht) sowie drei Beispiellisten mit dynamisch relativ zur aktuellen Uhrzeit berechneten Zeitstempeln an:

- **Max** (`max@wg-koblenz.de`): Verwalter (`admin`) von „WG-Haushalt“ und Mitglied in „Büro-Pflanzen (Etage 2)“ – ideal zum Testen von Listen-Dropdown, Wischgeste und Admin-Funktionen.
- **Lisa** (`lisa@wg-koblenz.de`): Reguläres Mitglied (`mitglied`) in „WG-Haushalt“ – zeigt das Ausblenden des Listen-Dropdowns bei nur einer Liste sowie die eingeschränkte Mitglieder-Ansicht (`403` bei Verwaltungsaktionen).
- **Tom** (`tom@buero-koblenz.de`): Verwalter von „Büro-Pflanzen (Etage 2)“ und Mitglied in „Urlaubsvertretung (Familie Weber)“. Einmalcode für das Büro: `BUERO-7X2P`.
- **Petra** (`petra@nachbarschaft.de`): Verwalterin von „Urlaubsvertretung (Familie Weber)“. Dauerhaft gültiger Beitrittscode zum Testen mit Max oder Lisa: `WEBER-24`.

## Technologiewahl und Architektur

- **Gemeinsame Fachlogik (`shared/`)**: Typen (`shared/types.ts`), Intervall-/Fälligkeitsberechnung (`shared/intervall.ts`) und Zugangscode-Hilfsfunktionen (`shared/codes.ts`) werden ohne Duplizierung von Frontend und Backend genutzt.
- **Frontend (`src/`)**: React 19, TypeScript (`strict: true`) und Vite, entflochten in API-Client (`src/api/client.ts`), Custom Hooks (`src/hooks/useHashRoute.ts`, `src/hooks/usePflegeDaten.ts`), modulare Komponenten (`src/components/`) mit CSS Modules (`*.module.css`) und gemeinsame Design-Tokens (`src/index.css`, `src/styles/shared.css`).
- **Backend (`server/`)**: Node.js 22+ mit Express 5 und nativer TypeScript-Ausführung (`node server/server.ts`, `strict: true`), gezielter CORS-Konfiguration (`credentials: true`, ohne Wildcard `*`), konfigurierbarem `trust proxy` (`TRUST_PROXY`, Standard `false`) und `COOKIE_SECURE`, über MongoDB verteiltem Rate-Limiting (`429`), zentraler Auth-Middleware (`anmeldungPruefen`), `Cache-Control: no-store` auf privaten Endpunkten inklusive `/api/bilder/:bildId`, `Location`-Headern bei `201 Created`, serverseitiger Eingabe- und Magic-Byte-Validierung, Upload-Quoten/TTL sowie rollenbasierter Autorisierung (`admin` vs. `mitglied`).
- **Datenbank (MongoDB)**: Offizieller `mongodb`-Treiber mit atomaren Updates (`$set`, `$unset`, `$push`, `$pull`, `$inc`, `findOneAndUpdate`) über die fünf Collections `benutzer`, `listen` (Einträge und Zugangscodes eingebettet, Mitglieder per `userId` referenziert), `sitzungen` (inkl. TTL-Index), `bilder` (ausgelagerte binäre Standortfotos als BSON `Binary` mit Eintragsbindung und Upload-TTL statt Base64 im Listendokument) und `rate_limits` (replikaübergreifende Rate-Limit-Fenster mit TTL-Index).
- **Barrierefreiheit und Qualität**: Semantisches HTML5, WCAG-AA-Kontraste, Fokusfalle in modalen Dialogen (`role="alertdialog"`), Tastaturbedienbarkeit sowie automatisierte Frontend-, API- und MongoDB-Tests.

## Betrieb mit Docker & Docker Compose

Alle drei Komponenten (**React-Frontend**, **Express-Web-API** und **MongoDB**) lassen sich unabhängig von der lokalen Node-/Datenbank-Installation reproduzierbar in getrennten Containern starten.

### Schnellstart mit Docker Compose (Standard: 3 Container)

```bash
# Images bauen und alle drei Container im Hintergrund starten
docker compose up -d --build

# Status und Healthchecks prüfen
docker compose ps

# Container stoppen (benanntes Volume "mongo-daten" bleibt erhalten)
docker compose down
```

> **Sicherheitshinweis:** `compose.yaml` ist für lokale Demo- und Bewertungsstarts ausgelegt und legt bei leerer Datenbank standardmäßig die Demo-Konten mit dem öffentlich bekannten Passwort `Pflege123!` an (`SEED_DEMO=${SEED_DEMO:-true}`). Für eine echte Bereitstellung das Seeding beim ersten Start deaktivieren:
>
> ```bash
> SEED_DEMO=false docker compose up -d --build
> ```
>
> Bereits angelegte Demo-Konten bleiben in einem bestehenden Volume erhalten; in diesem Fall vorher `docker compose down -v` ausführen (löscht alle Daten).

- **Frontend (`frontend`)**: Läuft unter `http://localhost:8080` (`nginx:stable-alpine`, Multi-Stage-Build aus `Dockerfile.frontend`).
- **Web API (`api`)**: Läuft unter `http://localhost:3001` (`node:26-alpine`, `Dockerfile.api` mit `NODE_ENV=production`, `COOKIE_SECURE=auto`, `TZ=Europe/Berlin` und Healthcheck-Abhängigkeit zu `mongo`).
- **Datenbank (`mongo`)**: Offizielles `mongo:9`-Image, nur intern im Compose-Netzwerk unter `mongodb://mongo:27017` erreichbar, mit persistentem Volume `mongo-daten` unter `/data/db`.

### Optionales Load Balancing hinter nginx

Mit `compose.loadbalancer.yaml` wird die Web API auf drei zustandslose Replikas skaliert und über einen `nginx`-Load-Balancer (`least_conn`, Konfiguration in `nginx/api.conf`, `TRUST_PROXY=1`) unter Port `3001` angesprochen. Da Sessions und Rate-Limit-Zähler zentral in MongoDB gespeichert sind, Schreibzugriffe atomar über MongoDB-Operatoren laufen und parallele Seeding-Aufrufe beim Erststart gegen `E11000`-Duplikate abgesichert sind, funktionieren Anfragen über beliebige Instanzen hinweg ohne Sticky Sessions.

```bash
# 6 Container starten (frontend, nginx-LB, 3x api, mongo)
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

# 3. API- und Frontend-Container starten
docker run -d --name api --network pflegerunde-netz -p 3001:3001 \
  -e MONGODB_URL=mongodb://mongo:27017 -e CORS_ORIGIN=http://localhost:8080 pflegerunde-api
docker run -d --name frontend --network pflegerunde-netz -p 8080:80 pflegerunde-frontend
```

### Umgesetzte Optimierungen

- **Schlanke Images & stabiles Caching**: `Dockerfile.frontend` nutzt einen Multi-Stage-Build (`node:26-alpine` → `nginx:stable-alpine`) und selektive `COPY`-Anweisungen (`src/`, `shared/`, `public/`), sodass Server-Änderungen den Frontend-Build-Cache nicht invalidieren. `Dockerfile.api` entfernt in einer eigenen Build-Stage Frontend-Pakete (`react`, `react-dom`) vor dem Übertragen der Produktions-Abhängigkeiten, setzt `tzdata` mit `TZ=Europe/Berlin` und läuft als Nicht-Root-User (`USER node`).
- **nginx-Frontend (`nginx/frontend.conf`)**: `try_files` als allgemeiner SPA-Fallback für direkt angefragte Nicht-Hash-Pfade (die App selbst verwendet Hash-Routing `#/...`), `gzip`-Komprimierung (Green-Software-Pattern) sowie `Cache-Control: public, max-age=31536000, immutable` auf gehashte `/assets/`-Dateien bei `no-cache` für `index.html`.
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
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Erlaubte Frontend-Origin(s) für CORS (kommagetrennt, kein `*`) |
| `TRUST_PROXY` | `false` | Reverse-Proxy-Vertrauenseinstellung (`false` bei Direktzugriff, `1` hinter `nginx`/Proxy) |
| `COOKIE_SECURE` | `auto` | Steuert das `Secure`-Cookie-Attribut (`auto` über `req.secure` / `X-Forwarded-Proto`, oder `true`/`false`) |
| `SEED_DEMO` | `true` außer bei `NODE_ENV=production`; in `compose.yaml` `true` | Legt Demo-Daten bei leerer DB an (für Produktion unbedingt `false`, z. B. `SEED_DEMO=false docker compose up -d --build`) |
| `TZ` | `Europe/Berlin` | Server-Zeitzone für einheitliche Termin- und Wochentagsberechnung |
| `VITE_API_URL` | `http://localhost:3001` | Basis-URL der API für das Vite-Frontend |

### Starten

```bash
npm install

# Terminal 1: Express-API starten (seedet Demo-Daten bei leerer DB automatisch)
npm run server

# Terminal 2: React-Frontend starten (http://localhost:5173)
npm run dev
```

### Prüf- und Build-Skripte

- `npm run lint`: Prüft Frontend, Shared-Modul und Backend mit ESLint.
- `npm run typecheck`: Führt die strikte TypeScript-Typprüfung (`tsc -b`, `"strict": true`) für Client, Shared und Server aus.
- `npm test`: Führt alle Frontend-, API- und MongoDB-Integrationstests mit Vitest aus.
- `npm run build`: Erstellt den Produktions-Build im Ordner `dist/`.
- `test/server/api.http`: Ausführbare REST-Client-Sammlung zum direkten Testen aller Endpunkte und Fehlerfälle (`400`, `401`, `403`, `404`, `409`, `415`).

## REST-API-Übersicht

Alle geschützten Routen nutzen ein `HttpOnly`-Session-Cookie (`pflegerunde_session`). Private API-Antworten (inklusive ausgelagerter Fotos) senden `Cache-Control: no-store`; `201 Created`-Antworten setzen einen `Location`-Header. Unverknüpfte Bild-Uploads laufen nach 15 Minuten automatisch per TTL ab und sind pro Liste begrenzt. Fehlerantworten liefern JSON im Format `{ "error": "..." }`.

| Methode | Pfad | Auth / Rolle | Zweck | Statuscodes |
|---|---|---|---|---|
| `GET` | `/api/health` | Öffentlich | Statusprüfung der API | `200` |
| `POST` | `/api/auth/register` | Öffentlich | Neues Konto anlegen & anmelden (mit Rate-Limit) | `201`, `400`, `409`, `429` |
| `POST` | `/api/auth/login` | Öffentlich | Anmeldung per E-Mail/eindeutigem Namen & Passwort | `200`, `400`, `401`, `409`, `429` |
| `POST` | `/api/auth/logout` | Öffentlich | Sitzung beenden & Cookie löschen | `204` |
| `GET` | `/api/auth/me` | Angemeldet | Aktuell angemeldetes Konto abrufen | `200`, `401` |
| `GET` | `/api/listen` | Angemeldet | Alle Listen des angemeldeten Nutzers abrufen | `200`, `401` |
| `POST` | `/api/listen` | Angemeldet | Neue Pflege-Liste erstellen (Ersteller wird `admin`) | `201`, `400`, `401` |
| `POST` | `/api/listen/beitreten` | Angemeldet | Bestehender Liste per Zugangscode atomar beitreten | `200`, `400`, `401`, `404`, `409`, `429` |
| `PATCH` | `/api/listen/:listeId` | `admin` | Listenname, Beschreibung oder Code-Optionen ändern | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId` | `admin` | Liste inklusive aller Einträge, Codes & Bilder löschen | `204`, `400`, `401`, `403`, `404` |
| `POST` | `/api/listen/:listeId/bilder` | Listenmitglied | Standortfoto binär (JPEG/PNG/WebP, max. 1,5 MB, mit Listen-Quote & 15-Min.-TTL) hochladen | `201`, `400`, `401`, `403`, `404`, `409`, `413`, `415`, `429` |
| `GET` | `/api/bilder/:bildId` | Listenmitglied | Ausgelagertes Standortfoto privat (`no-store`) abrufen | `200`, `400`, `401`, `403`, `404` |
| `POST` | `/api/listen/:listeId/eintraege` | Listenmitglied | Neuen Pflege-Eintrag anlegen | `201`, `400`, `401`, `403`, `404` |
| `GET` | `/api/listen/:listeId/eintraege/:eintragId` | Listenmitglied | Einzelnen Pflege-Eintrag abrufen | `200`, `400`, `401`, `403`, `404` |
| `PUT` | `/api/listen/:listeId/eintraege/:eintragId` | Listenmitglied | Pflege-Eintrag vollständig ersetzen (inkl. Status-Korrektur/Undo) | `200`, `400`, `401`, `403`, `404` |
| `POST` | `/api/listen/:listeId/eintraege/:eintragId/erledigt` | Listenmitglied | Pflege-Eintrag als erledigt markieren | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId/eintraege/:eintragId` | Listenmitglied | Pflege-Eintrag (und verknüpftes Bild) löschen | `204`, `400`, `401`, `403`, `404` |
| `POST` | `/api/listen/:listeId/codes` | `admin` | Kryptografischen Zugangscode generieren | `201`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId/codes/:codeId` | `admin` | Zugangscode löschen | `204`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/listen/:listeId/mitglieder/:userId` | `admin` | Mitgliedsrolle zwischen `admin` und `mitglied` ändern | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/listen/:listeId/mitglieder/:userId` | `admin` / selbst | Mitglied entfernen (`mitglied` nur sich selbst) | `204`, `400`, `401`, `403`, `404` |
