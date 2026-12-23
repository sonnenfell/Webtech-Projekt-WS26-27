# PflegeRunde – Konsolidierte Abschlussdokumentation

*Modul Webtechnologien und mobile Anwendungen (WiSe 2026/27) · Finn Schwab · Stand: 23.12.2026 · Repository: [`sonnenfell/Webtech-Projekt-WS26-27`](https://github.com/sonnenfell/Webtech-Projekt-WS26-27)*

---

## 1. Projektüberblick und Meilensteine

**PflegeRunde** ist eine responsive Full-Stack-Webanwendung inklusive mobiler Begleit-App zur gemeinsamen Organisation von Pflanzen- und Haustierpflege in Wohngemeinschaften, Büros und Familien.

| Meilenstein | Schwerpunkt | Zentrale Ergebnisse |
|---|---|---|
| **Aufgabe 1** | Figma-Design | Responsive Mobile-/Desktop-Screens, User-Flows, 4-stufiger Fortschrittsring |
| **Aufgabe 2** | React-Frontend | React 19 + TypeScript (`strict`) + Vite, CSS Modules, Hash-Routing, barrierefreie Komponenten |
| **Aufgabe 3** | Web-API & Auth | Express 5 (`node server/server.ts`), MongoDB 9, `scrypt`-Passwort-Hashing, `HttpOnly`-Sessions, RBAC |
| **Aufgabe 4** | Containerisierung | Multi-Stage-Dockerfiles, Compose-Stack (4 Container), optionales `nginx`-Load-Balancing (7 Container) |
| **Aufgabe 5** | Mobile App | Expo SDK 58 / Expo Router (`mobile/`), Dual-Auth (Cookie im Web, Bearer + `expo-secure-store` nativ) |
| **Finale Härtung** | Sicherheit, PWA, A11y & Tests | Demo-Zugänge über `GET /api/config` an `SEED_DEMO` gekoppelt, `test:unit` vs. `test:mongo`, normalisierter Login-Index ohne `409`-Vorab-Enumeration, `64 KB`-JSON-Limit, gezieltes `$set`/`$unset` auf `/erledigt`, PWA (`vite-plugin-pwa`, `NetworkFirst` ohne `/api/*`), `<time dateTime>`, `@axe-core/playwright` + `Pixel 7` E2E-Projekt, `client.assert` in `api.http`, Mobile Dark Mode & Forced Colors Mode |

---

## 2. System- und Container-Architektur

Beide Clients teilen sich dieselbe Express-5-REST-API und MongoDB-9-Datenbank. Fachlogik (Intervall-/Fälligkeitsberechnung, Zugangscodes, Typen) liegt zentral in `shared/` und wird über `test/mobile/domain.test.ts` auf Parität zur lokalen Expo-Kopie (`mobile/src/domain/`) geprüft.

```mermaid
flowchart LR
  Web["React Web-App\n(nginx:stable-alpine :8080)"]
  MobWeb["Mobile Web-Ansicht\n(Expo RN Web / nginx :8082)"]
  MobNat["Mobile App\n(iOS / Android, Expo Go)"]
  LB["Optional: nginx-LB\n(least_conn, TRUST_PROXY=1 :3001)"]
  API["Express 5 Web-API\n(1-3x node:26-alpine :3001)"]
  DB[("MongoDB 9\n(Volume mongo-daten :27017)")]
  Shared["shared/\n(Typen, Intervall, Codes)"]

  Web -- "REST + HttpOnly-Cookie" --> LB
  MobWeb -- "REST + HttpOnly-Cookie" --> LB
  MobNat -- "REST + Bearer-Token" --> LB
  LB --> API
  API -- "mongodb Treiber\n(atomare Updates, TTL)" --> DB
  Shared -.-> Web
  Shared -.-> API
  Shared -.-> MobWeb
```

### Sicherheits- und Architekturprinzipien

| Bereich | Umsetzung | Nachweis im Code |
|---|---|---|
| **Dual-Auth & Timing-Schutz** | Browser: `HttpOnly`-Cookie (`pflegerunde_session`, `COOKIE_SECURE=auto`); nativ: `X-Auth-Mode: bearer` + `Authorization: Bearer <token>`. Login-Lookup per indiziertem `nameNormalisiert` (`limit(2)`) **ohne `409`-Vorab-Enumeration**: Bei `0` oder `> 1` Namenstreffern läuft immer genau einmal `DUMMY_PASSWORT_HASH` (`crypto.scrypt`) und es folgt einheitlich `401`. | `server/auth.ts`, `server/routes/auth.ts`, `server/db.ts`, `mobile/src/api.ts` |
| **JSON-Payload-Limit** | `express.json({ limit: '64kb' })` schützt JSON-Endpunkte gegen überdimensionierte Payloads (`413`). Binäre Foto-Uploads bleiben sauber getrennt auf `express.raw` (`MAX_BILD_BYTES` = 1,5 MB). | `server/app.ts`, `server/routes/listen.ts` |
| **CORS & CSRF-Origin-Schutz** | Explizite Multi-Origin-Whitelist (`FRONTEND_ORIGIN` / `CORS_ORIGIN`, niemals `*`) mit `credentials: true`. Schreibende Methoden (`POST`/`PUT`/`PATCH`/`DELETE`) mit fremdem `Origin` werden aktiv mit `403` abgelehnt. | `server/app.ts` |
| **Sicherheits- & Cache-Header** | Global: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`. Private Endpunkte, `/api/bilder/:bildId` und `/api/config` senden `Cache-Control: no-store`. `nginx/frontend.conf` setzt `no-cache` für `index.html`, `sw.js`, `registerSW.js` und `manifest.webmanifest`. | `server/app.ts`, `server/routes/*.ts`, `nginx/*.conf` |
| **PWA-Fähigkeit (V10)** | `vite-plugin-pwa` mit `manifest.webmanifest`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png` und `apple-touch-icon.png`. Workbox-`NetworkFirst`-Strategie für App-Shell (`pflegerunde-seiten`) und öffentliche Assets (`pflegerunde-assets`) ohne doppelte Precache-Einträge und ohne `NavigationRoute`-Überschattung; `/api/*` ist strikt ausgeschlossen (`Cache-Control: no-store` bleibt wirksam). | `vite.config.ts`, `index.html`, `public/`, `nginx/frontend.conf` |
| **Demo-Flag-Kopplung (`SEED_DEMO`)** | `GET /api/config` liefert `{ demoAktiv }` direkt aus `sollDemoSeeden()` (`SEED_DEMO` bzw. `NODE_ENV !== 'production'`). Sowohl Web (`src/components/Anmeldung.tsx`) als auch Mobile (`mobile/src/app/anmelden.tsx`) blenden Demo-Schnellzugänge bei `demoAktiv: false` oder nicht erreichbarer Konfiguration vollständig aus (*Fail-Closed*). | `server/seed.ts`, `server/app.ts`, `src/hooks/usePflegeDaten.ts`, `mobile/src/context/PflegeContext.tsx` |
| **Rate-Limiting & Skalierbarkeit** | Replikaübergreifendes Fixed-Window-Rate-Limiting in MongoDB (`rate_limits`, mit prozesslokalem In-Memory-Fallback ohne Store) und `TRUST_PROXY` (`false` bzw. `1` hinter `nginx`). | `server/rateLimit.ts`, `server/db.ts`, `compose.loadbalancer.yaml` |
| **Foto-Uploads & Integrität** | Binär-Upload (JPEG/PNG/WebP, max. 1,5 MB) mit Magic-Byte-Validierung, Eintragsbindung, Listen-Quoten (50 gesamt / 10 unverknüpft) und 15-Min.-TTL für verworfene Uploads. | `server/validation.ts`, `server/routes/bilder.ts`, `server/db.ts` |
| **RBAC & Last-Admin-Schutz** | Listenrollen `admin` vs. `mitglied` werden client- und serverseitig (`403`) durchgesetzt. Atomare Filter in `findOneAndUpdate`/`updateOne` verhindern das Entfernen oder Herabstufen des letzten Admins bzw. letzten Mitglieds. | `server/routes/listen.ts`, `server/db.ts` |

### Container-Topologie (`compose.yaml` & `compose.loadbalancer.yaml`)

- **Standard (4 Container):** `frontend` (`:8080`, Multi-Stage → `nginx:stable-alpine`), `mobile` (`:8082 → 8081`, Multi-Stage → `nginx:stable-alpine`), `api` (`:3001`, `node:26-alpine`, `USER node`, `SEED_DEMO=false` als sicherer Standard), `mongo` (`mongo:9`, nur intern unter `mongodb://mongo:27017`).
- **Load-Balancer-Override (7 Container):** skaliert `api` auf 3 zustandslose Replikas hinter `nginx` (`least_conn`, dynamische DNS-Auflösung via `127.0.0.11`, `TRUST_PROXY=1`).

---

## 3. Datenbank-Übersicht (MongoDB 9)

Die Persistenz nutzt den offiziellen `mongodb`-Treiber ohne ORM über fünf Collections. Pflegeeinträge und Zugangscodes sind **eingebettet** (atomare Aktualisierung pro Liste ohne Joins); Benutzerkonten werden über `userId` **referenziert**; Sitzungen, Bilder (`BSON Binary`) und Rate-Limit-Buckets sind **ausgelagert**.

```mermaid
erDiagram
  BENUTZER ||--o{ LISTEN_MITGLIED : "referenziert (userId)"
  BENUTZER ||--o{ SITZUNGEN : "besitzt (userId)"
  LISTEN ||--o{ BILDER : "speichert Fotos (listeId)"
  LISTEN {
    string id PK
    string name
    string beschreibung
    array mitglieder "eingebettete userId + rolle"
    object codeEinstellungen "einmalig, begrenztAuf24h"
    array zugangscodes "eingebettet, normalisiert"
    array eintraege "eingebettet"
  }
  BENUTZER {
    string id PK
    string name
    string nameNormalisiert "indexiert, nicht oeffentlich"
    string email UK
    string passwortHash "scrypt + Salt"
    string erstelltAm
  }
  SITZUNGEN {
    string token PK
    string userId FK
    string erstelltAm
    date laeuftAbAm "TTL expireAfterSeconds: 0"
  }
  BILDER {
    string id PK
    string listeId FK
    string eintragId "optional, nach Verknuepfung"
    string contentType "jpeg | png | webp"
    binData daten "max 1.5 MB"
    date laeuftAbAm "TTL fuer unverknuepfte Uploads"
    number gesamtSlot "Partial Unique 0..49"
    number unverknuepftSlot "Partial Unique 0..9"
  }
  RATE_LIMITS {
    string schluessel PK
    number anzahl "atomar per $inc"
    date laeuftAbAm "TTL expireAfterSeconds: 0"
  }
```

### Indizes (15 insgesamt, angelegt in `server/db.ts`)

| Collection | Index-Schlüssel | Eigenschaften / Zweck |
|---|---|---|
| `benutzer` | `{ id: 1 }`, `{ email: 1 }` | 2× Unique – schnelle ID-Auflösung und eindeutige Registrierung (`E11000` → `409`) |
| `benutzer` | `{ nameNormalisiert: 1 }` | Lookup – case-insensitiver Login ohne `$regex`-Scan (inkl. automatischem Legacy-Backfill beim Start) |
| `listen` | `{ id: 1 }` | Unique – primäre Listenadressierung |
| `listen` | `{ 'mitglieder.userId': 1 }` | Lookup – Abruf eigener Listen pro Benutzer |
| `listen` | `{ 'zugangscodes.code': 1 }` | Lookup (`IXSCAN`) – indizierter Code-Beitritt ohne Collection-Scan-Fallback; Codes werden beim Schreiben normalisiert |
| `sitzungen` | `{ token: 1 }` | Unique – Sitzungsauflösung per Cookie oder Bearer-Token |
| `sitzungen` | `{ laeuftAbAm: 1 }` | TTL (`expireAfterSeconds: 0`) – automatische Bereinigung abgelaufener Sessions |
| `bilder` | `{ id: 1 }`, `{ listeId: 1 }` | Unique / Lookup – Bildabruf und kaskadierende Listenbereinigung |
| `bilder` | `{ laeuftAbAm: 1 }` | TTL (`expireAfterSeconds: 0`) – entfernt unverknüpfte Uploads nach 15 Min. |
| `bilder` | `{ listeId: 1, gesamtSlot: 1 }` | Unique + Partial Filter (`$type: 'number'`) – erzwingt Limit 50/Liste atomar |
| `bilder` | `{ listeId: 1, unverknuepftSlot: 1 }` | Unique + Partial Filter (`$type: 'number'`) – erzwingt Limit 10 unverknüpft/Liste atomar |
| `rate_limits` | `{ schluessel: 1 }` | Unique – eindeutige Fixed-Window-Buckets |
| `rate_limits` | `{ laeuftAbAm: 1 }` | TTL (`expireAfterSeconds: 0`) – automatische Bereinigung abgelaufener Zeitfenster |

*Atomare Update-Garantien:* Alle schreibenden Operationen nutzen `$set`, `$unset`, `$push`, `$pull`, `$inc` und `findOneAndUpdate`. Insbesondere aktualisiert `POST /api/listen/:listeId/eintraege/:eintragId/erledigt` über `aktualisiereEintragErledigt` gezielt nur `zuletztErledigtAm`, `zuletztErledigtVon`, `abgedecktBis` (`$set`/`$unset`) sowie ggf. `intervall.woechentag`, sodass parallele Foto- oder Standortänderungen erhalten bleiben. Optimistischer Foto-Konfliktschutz per `$elemMatch` greift weiter beim vollständigen `PUT`. Bei Standalone-MongoDB ohne Multi-Document-Transaktionen sorgt ein Retry beim Listenlöschen plus `bereinigeVerwaisteBilder()` beim Serverstart für Konsistenz.

---

## 4. WCAG-2.2-AA-Prüfprotokoll

Die Web-Oberfläche wurde gegen die relevanten Erfolgskriterien der **WCAG 2.2 Level AA** umgesetzt und automatisiert (Vitest/Testing Library + Playwright + **`@axe-core/playwright`** in Light & Dark Mode auf Desktop und `Pixel 7`) sowie manuell (Tastaturfluss, Farbkontrastberechnung) geprüft.

| Kriterium | Status | Umsetzung im Code | Prüfnachweis |
|---|---|---|---|
| **1.1.1** Nicht-Text-Inhalte | Konform | Sprechende `alt`-Texte für Standortfotos; dekorative SVGs mit `aria-hidden="true"`. | `PflegeDetail.test.tsx`, `smoke.spec.ts` (`axe-core`) |
| **1.3.1** Info und Beziehungen | Konform | Landmarks (`<header>`, `<main>`, `<footer>`, `<aside>`), eine `<h1>` pro Ansicht, `<label htmlFor>`/`id`, `<dl>` in Details, semantische `<time dateTime>`-Elemente in `PflegeKarte`, `PflegeDetail` und bei 24-h-Zugangscodes in `ListenEinstellungen`, `role="group"` + `aria-labelledby` in `Header` & Formularen. | `Header.test.tsx`, `PflegeDetail.test.tsx`, `App.test.tsx`, `smoke.spec.ts` |
| **1.3.5** Eingabezweck bestimmen | Konform | `autoComplete`-Attribute (`username`, `current-password`, `name`, `email`, `new-password`). | `Anmeldung.tsx` |
| **1.4.1** Einsatz von Farbe | Konform | Status durch Text + Symbol + Form differenziert (`Erledigt` / `Erledigen` / `Überfällig`, Haken-Ring). Aktiver Tab in `Anmeldung` mit 3-px-Unterstrich (`::after` via `border-block-end`) statt nur Farbe/Schatten. | `Anmeldung.module.css`, `ErledigtButton.tsx` |
| **1.4.3** Kontrast (Minimum) | Konform | Alle Text-Vordergrund-/Hintergrund-Paare ≥ 6,2:1 in Light **und** Dark Mode (Web) sowie ≥ 4,5:1 in beiden Mobile-Paletten (deutlich über 4,5:1). | Abschnitt 5, `smoke.spec.ts` (`axe-core`), `test/mobile/domain.test.ts` |
| **1.4.10** Reflow (`320 px`) | Konform | Responsive Grid-/Flex-Layouts ohne horizontalen Überlauf bei `375×812`, `Pixel 7` und `320×568` (inkl. Zugangscodes). | `smoke.spec.ts` (`chromium` & `mobile-chromium`) |
| **1.4.11** Nicht-Text-Kontrast | Konform | Input-Rahmen ≥ 4,35:1, Fortschrittsring `#B87B00` ≥ 3,30:1 (Light) / ≥ 4,09:1 (Dark), Fokus-Ringe ≥ 10,79:1, `--gruen-akzent` auf dunklen Karten 6,42:1. | Abschnitt 5 (berechnete Werte) |
| **2.1.1** Tastatur | Konform | Vollständige WAI-ARIA-Steuerung: **`Anmeldung` Tabs** (`ArrowLeft`/`ArrowRight`/`Home`/`End`, Roving `tabIndex`); **`Header` Menü** (`ArrowDown`/`ArrowUp`/`Home`/`End`/`Escape`/`Shift+Tab`/`Tab`/`focusin`); **`ListenKopf` Listbox** (`ArrowDown`/`ArrowUp`/`Home`/`End`/`Enter`/`Escape`/`Shift+Tab`/`Tab`/`focusin`). | `Anmeldung.test.tsx`, `Header.test.tsx`, `ListenKopf.test.tsx`, `smoke.spec.ts` |
| **2.1.2** Keine Tastaturfalle | Konform | Dialoge schließen mit `Escape`/Abbrechen; Menüs und Listboxen lassen `Tab` passieren und schließen sauber. | `PflegeDetail.test.tsx`, `Header.test.tsx`, `ListenKopf.test.tsx` |
| **2.4.1** Blöcke umgehen | Konform | Sichtbar fokussierbarer Skip-Link „Zum Hauptinhalt springen“ auf `<main id="hauptinhalt" tabIndex={-1}>` ohne Routenverlust. | `App.test.tsx`, `smoke.spec.ts` |
| **2.4.3** Fokus-Reihenfolge | Konform | Logische DOM-Reihenfolge; `BestaetigungsDialog` setzt Fokus initial auf „Abbrechen“ und stellt vorherigen Fokus nach Schließen wieder her; Menüs/Listboxen geben Fokus an Trigger zurück. | `PflegeDetail.test.tsx`, `Header.test.tsx`, `ListenKopf.test.tsx` |
| **2.4.7** Fokus sichtbar | Konform | Globales `:focus-visible` mit `outline: 3px solid var(--fokus-ring); outline-offset: 2px;` (weiß im Header, `Highlight` im Forced Colors Mode). | `src/index.css`, `Header.module.css` |
| **2.4.11** Fokus nicht verdeckt | Konform | `html { scroll-padding-top: 80px; }` verhindert Verdeckung durch den fixierten Header beim Scrollen. | `src/index.css` |
| **2.5.8** Zielgröße (Minimum) | Konform | Alle Buttons, Inputs, Menü-/Listbox-Optionen ≥ 44 px (primäre Aktionen 48–56 px, Wischpunkte 28×28 px). | CSS Modules |
| **3.3.1 / 3.3.2** Fehler & Beschriftungen | Konform | Klare Fehlermeldungen (`role="alert"`) mit `aria-invalid` und `aria-describedby` in Login, Registrierung, Eintrag, Neue Liste, Beitreten und Einstellungen. | `Anmeldung.test.tsx`, `App.test.tsx`, `smoke.spec.ts` |
| **4.1.2** Name, Role, Value | Konform | Native `<button>`/`<input>`/`<select>`, saubere ARIA-Rollen (`tablist`/`tab`/`tabpanel`, `menu`/`menuitemradio`/`menuitem`/`group`, `listbox`/`option`, `alertdialog`), `aria-expanded`/`aria-checked`/`aria-selected`/`aria-pressed`. | Komponententests & `smoke.spec.ts` (`axe-core`) |
| **4.1.3** Statusmeldungen | Konform | Dauerhaft im DOM verankerte `role="status" aria-live="polite" aria-atomic="true"`-Region in `<main>`. | `App.test.tsx`, `smoke.spec.ts` |

---

## 5. Dark Mode und Forced Colors Mode

Die Farbsysteme folgen den aktuellen Empfehlungen von **Modern Web Guidance** (`color-scheme: light dark`, automatische Übernahme der Betriebssystempräferenz ohne Flash of Unstyled Content und ohne überladenen Dauer-Umschalter im Header):

- **Web (`index.html`, `src/index.css`):** `<meta name="color-scheme" content="light dark" />`, medienabhängige `<meta name="theme-color">` (`#284724` Light / `#172b15` Dark), `:root { color-scheme: light dark; accent-color: var(--gruen-akzent); }`. Alle Farben, dezenten Flächen (`--bg-subtil`), Schatten (`--schatten-popover`, `--schatten-karte-hover`), Overlays (`--hintergrund-overlay`) und Status-SVG-Füllungen (`ErledigtButton.tsx`) sind als semantische CSS-Tokens abgebildet.
- **Mobile (`mobile/app.json`, `mobile/src/themePalette.ts`, `mobile/src/theme.ts`):** `userInterfaceStyle: "automatic"` aktiviert den System-Farbmodus. Alle 15 Screens und Komponenten nutzen `useFarben()` und memoized `useThemenStyles(erstelleStyles)` mit den auf `src/index.css` abgestimmten Paletten `farbenHell` und `farbenDunkel` (inkl. `bgUeberfaellig`, `gruenAkzent`, `schatten`; Zugangscodes in `einstellungen.tsx` nutzen `gruenText` statt `bgHeader` für klaren Dark-Mode-Kontrast). `test/mobile/domain.test.ts` prüft die vollständige Schlüsselparität sowie WCAG-AA-Kontraste (≥ 4,5:1) beider Paletten.
- **Akzent-Trennung:** Im Dark Mode trennt `--primaer` (`#2f6b2d`, 6,44:1 mit weißem Text) von `--gruen-akzent` (`#5ab855`, 6,42:1 als Rahmen/Ring/Fortschrittspunkt auf `#1a241a`).
- **Forced Colors Mode:** `@media (forced-colors: active)` sichert Fokus-Ringe (`Highlight`) sowie Button-/Kartenrahmen (`ButtonText`).
- **Hinweis Fortschrittsring:** Der gelbe Verlaufskreis im `ErledigtButton` behält `#B87B00` als konsistenten WCAG-1.4.11-Wert in beiden Modi (Light: 3,30:1 / Dark: 4,09:1 auf jeweiliger Ringfläche).

### Auszug verifizierter Kontrastverhältnisse

| Paarung (Vordergrund / Hintergrund) | Light Mode | Dark Mode | WCAG-Schwelle |
|---|---|---|---|
| `--text-haupt` / `--bg-seite` | **13,67 : 1** | **16,17 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--text-haupt` / `--bg-karte` | **14,90 : 1** | **14,34 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--text-sekundaer` / `--bg-karte` | **7,76 : 1** | **9,11 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--text-sekundaer` / `--bg-sekundaer` | **6,35 : 1** | **7,59 : 1** | ≥ 4,5 : 1 (AA Text) |
| `#ffffff` / `--bg-header` | **10,41 : 1** | **15,08 : 1** | ≥ 4,5 : 1 (AA Text) |
| `#ffffff` / `--primaer` | **6,29 : 1** | **6,44 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--gruen-text` / `--gruen-flaeche` | **7,85 : 1** | **8,84 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--gelb-text` / `--bg-karte` | **7,27 : 1** | **10,32 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--gelb-knopf-icon` / `--gelb-knopf` | **9,72 : 1** | **9,72 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--rot-text` / `--rot-flaeche` | **7,60 : 1** | **8,26 : 1** | ≥ 4,5 : 1 (AA Text) |
| `#ffffff` / `--rot-knopf` | **6,47 : 1** | **6,47 : 1** | ≥ 4,5 : 1 (AA Text) |
| `--rahmen-input` / `--bg-karte` | **4,35 : 1** | **4,87 : 1** | ≥ 3,0 : 1 (AA UI) |
| `--gelb-ring` (`#b87b00`) / `--gelb-flaeche` | **3,30 : 1** | **4,09 : 1** | ≥ 3,0 : 1 (AA UI) |
| `--fokus-ring` / `--bg-karte` | **12,14 : 1** | **10,79 : 1** | ≥ 3,0 : 1 (AA Fokus) |

---

## 6. Qualitätssicherung, Teststrategie und Ergebnisse

### Saubere Entkopplung über Vitest Projects (`vitest.config.ts`)

| Skript | Vitest-Projekt | MongoDB nötig? | Umfang |
|---|---|---|---|
| `npm test` / `npm run test:unit` | `unit` | **Nein** | Frontend-Komponenten, Hooks, Utils, API (In-Memory), Validierung, Rate-Limit, Mobile-Domain-Parität |
| `npm run test:mongo` | `mongo` | Ja (`:27017`) | Reale `mongo:9`-Integrationstests (`test/server/mongo.test.ts`) |
| `npm run test:all` | beide | Ja (`:27017`) | Gesamte Unit- + MongoDB-Suite |
| `npm run test:coverage` | `unit` | **Nein** | V8-Coverage (`coverage/`) ohne laufende Datenbank |
| `npm run test:coverage:all` | beide | Ja (`:27017`) | Vollständige V8-Coverage inkl. `server/db.ts` (wird in CI genutzt) |
| `npm run test:e2e` | Playwright | **Nein** | Chromium Desktop + `mobile-chromium` (`Pixel 7`) gegen isolierten In-Memory-Server (`e2eServer.ts`) inkl. `@axe-core/playwright` |

*Hinweis:* `server/server.ts` (reiner Prozess-Start/Shutdown mit `app.listen`, `SIGINT`/`SIGTERM`, `process.exit`) ist analog zu `src/main.tsx` von der Coverage-Messung ausgenommen; `server/db.ts` bleibt bewusst im `coverage.include`.

### Gemessene Prüfergebnisse (Stand 23.12.2026)

| Prüfung | Ergebnis | Details |
|---|---|---|
| `npm run lint` | **Erfolgreich** | 0 Fehler, 0 Warnungen |
| `npm run typecheck` | **Erfolgreich** | `tsc -b` (`strict: true`), 0 Fehler |
| `npm run build` | **Erfolgreich** | `dist/index.html` 1,16 kB (gzip 0,59 kB), CSS 32,89 kB (gzip 6,59 kB), JS 299,34 kB (gzip 88,85 kB), `manifest.webmanifest` 0,56 kB, `registerSW.js` 0,13 kB, `sw.js` (`NetworkFirst` ohne `/api/*`, 8 eindeutige Precache-Einträge) |
| `mobile`: `npx tsc --noEmit` & `expo export --platform web` | **Erfolgreich** | 894 Module gebündelt (React Compiler aktiv), 0 Typfehler |
| `npm run test:coverage` (`unit`, ohne MongoDB) | **11 Dateien / 98 Tests grün** | **78,00 %** Stmts · **75,05 %** Branch · **78,93 %** Funcs · **79,77 %** Lines |
| `npm run test:mongo` (`mongo:9` via Docker) | **1 Datei / 10 Tests grün** | Reale Persistenz, 15 Indizes (`IXSCAN` + Legacy-Backfill), TTL, `401` bei doppeltem Namen, gezieltes `$set` auf `/erledigt`, atomare Parallelitäts- & Bild-Quoten-Tests |
| `npm run test:coverage:all` (inkl. `mongo:9`) | **12 Dateien / 108 Tests grün** | **86,07 %** Stmts · **80,35 %** Branch · **88,27 %** Funcs · **87,83 %** Lines |
| `npm run test:e2e` (Desktop Chromium & `Pixel 7`) | **8 / 8 Specs grün** | 4 Specs × 2 Geräteprojekte: Tastaturfluss, Mobile `375×812` & Reflow `320×568`, Dark Mode, `<time dateTime>` & `@axe-core/playwright` (**0 Violations** in Light & Dark Mode) |
| `test/server/api.http` | **Assertions nachgerüstet** | `client.assert`-Prüfungen (Statuscodes, Body-Felder, `Location`, `Cache-Control: no-store`) über alle 38 Anfragen |
| `npm audit --audit-level=low` (Root & `mobile/`) | **0 Vulnerabilities** | Root: transitive `glob`/`minimatch` aus `vite-plugin-pwa`/`workbox-build` per `overrides` (`glob@^15.0.10`, `minimatch@^11.0.22`) behoben; `mobile/`: `domutils@^4.1.2`, `css-select@^7.0.0` |

### Coverage ausgewählter Kernmodule (`test:coverage:all`)

- `src/components/PflegeDetail.tsx`: **100 %** Stmts · **94,11 %** Branch · **100 %** Funcs · **100 %** Lines
- `src/components/Anmeldung.tsx`: **98,38 %** Stmts · **98,71 %** Branch · **100 %** Funcs · **100 %** Lines
- `src/components/Header.tsx`: **97,87 %** Stmts · **90,27 %** Branch · **100 %** Funcs · **100 %** Lines
- `src/components/ListenKopf.tsx`: **92,30 %** Stmts · **85,91 %** Branch · **100 %** Funcs · **95,23 %** Lines
- `server/validation.ts`: **100 %** Stmts · **99,60 %** Branch · **100 %** Funcs · **100 %** Lines
- `server/rateLimit.ts`: **91,17 %** Stmts · **70,83 %** Branch · **100 %** Funcs · **91,17 %** Lines
- `server/db.ts`: **76,49 %** Stmts · **59,31 %** Branch · **85,00 %** Funcs · **78,66 %** Lines

### CI/CD-Pipeline (`.github/workflows/ci.yml`)

1. **`pruefung`:** Node 24 + `mongo:9` Service-Container → `lint`, `typecheck`, `test:coverage:all` (Artefakt `vitest-coverage`), `build`.
2. **`e2e`:** Playwright Chromium Desktop & `Pixel 7` Mobile inkl. `@axe-core/playwright` (optional per `workflow_dispatch` auch Firefox & WebKit).
3. **`mobile`:** `mobile/` `npm ci`, `npx tsc --noEmit`, `npx expo export --platform web`.
4. **`docker`:** `docker compose config` (Standard + Load-Balancer) sowie Image-Builds für `api`, `frontend` und `mobile`.
