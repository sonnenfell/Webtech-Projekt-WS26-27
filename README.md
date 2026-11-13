# PflegeRunde (Webtech Projekt WS26/27)

PflegeRunde ist eine responsive Webanwendung zur gemeinsamen Organisation von Pflanzen- und Haustierpflege in Wohngemeinschaften, Bueros und Familien. Das Projekt setzt den Frontend-Meilenstein (Aufgabe 2) des Moduls "Webtechnologien und mobile Anwendungen" (WiSe 2026/27) auf Basis des Figma-Konzepts aus Aufgabe 1 um.

## Umgesetzte Funktionen und Screens

- **Startseite (`#/`)**: Uebersicht aller Eintraege der aktiven Liste (1-spaltig auf Smartphones, 2-spaltig ab Tablet-Breite, 3-spaltig auf dem Desktop). Auf Mobilgeraeten kann bei mehreren Listen zusaetzlich per horizontaler Wischgeste zwischen Listen gewechselt werden.
- **Listen-Dropdown und Einstellungen**: Hat der angemeldete Nutzer mehr als eine Liste, erscheint der Listenname auf der Startseite als Dropdown zum Listenwechsel. Daneben liegt direkt der Einstellungsbutton fuer die aktive Liste.
- **Schlankes Nutzermenue**: Ueber den Benutzerbutton oben rechts stehen ausschliesslich der Listenwechsel, "Neue Liste erstellen", "Einer Liste beitreten" und "Abmelden" zur Verfuegung.
- **"Erledigt"-Fortschrittsbutton**: Der Kreis um den Button bleibt ueber 10 Stunden vor dem naechsten Termin komplett gruen, fuellt sich ab 10 Stunden Restzeit schrittweise gelb, wird bei Faelligkeit vollstaendig gelb und faerbt sich rot, sobald mehr als 15 Prozent der Intervalllaenge ueberzogen wurden. Nach dem Abhaken erscheint eine Rueckgaengig-Moeglichkeit.
- **Pflege-Details (`#/eintraege/:id`)**: Zeigt Standortfoto (oder leeren Platzhalter mit Hinweis), Kategorie, Standort, Aufgabe, Intervall, letzten Bearbeiter und naechsten Termin sowie Bearbeiten, Erledigt-Markierung und Loeschdialog mit Bestaetigung.
- **Eintrag anlegen und bearbeiten (`#/eintraege/neu`, `#/eintraege/:id/bearbeiten`)**: Getrennte Felder fuer "Aufgabe" (Textfeld) und das ausklappbare "Intervall" (1 bis maximal 5 Uhrzeiten, Dropdown "Taeglich", "Woechentlich" und "Benutzerdefiniert" samt Wochentags-Buttons Mo bis So, die standardmaessig alle aktiviert sind) sowie Status-Korrektur und Bildkompression fuer `localStorage`.
- **Listeneinstellungen samt Nutzer- und Codeverwaltung (`#/liste/einstellungen`)**: Listenname aendern, Mitgliederliste (automatisch mit Name und E-Mail aus den Konten befuellt) mit Bestaetigungsdialog zum Entfernen sowie Verwaltung von Zugangscodes. Zwei globale Checkboxen fuer alle Codes einer Liste steuern Einmalnutzung und eine 24-Stunden-Ablaufzeit. Alle gueltigen Codes samt Restlaufzeit koennen eingesehen, kopiert und manuell entfernt werden.
- **Neue Liste erstellen (`#/liste/neu`) und Einer Liste beitreten (`#/liste/beitreten`)**: Erstellt neue Listen oder fuegt angemeldete Nutzer per Zugangscode direkt einer bestehenden Liste hinzu.
- **Anmeldung und Registrierung (`#/anmelden`)**: Login per Nutzername oder E-Mail, Kontoerstellung mit eigenem Namen und Demo-Schnellzugaengen.
- **Softwareergonomie**: Jede Unterseite endet mit einem grossen "Zurueck"-Button am unteren Bildschirmrand fuer die einhaendige Smartphone-Bedienung. Ein Klick auf das Logo in der Kopfzeile fuehrt jederzeit zur Hauptansicht zurueck.

## Demo-Konten und Beispiellisten

Beim ersten Oeffnen ist `Max` angemeldet, damit alle Funktionen sofort sichtbar sind. Im Anmeldebildschirm lassen sich mit einem Klick vier vorkonfigurierte Konten testen (Passwort jeweils `Pflege123!`):

- **Max** (`max@wg-koblenz.de`): Mitglied in zwei Listen ("WG-Haushalt" und "Buero-Pflanzen (Etage 2)"), ideal zum Testen des Listen-Dropdowns und der Wischgeste.
- **Lisa** (`lisa@wg-koblenz.de`): Mitglied in einer Liste ("WG-Haushalt"), zeigt das Ausblenden des Listen-Dropdowns bei nur einer Liste.
- **Tom** (`tom@buero-koblenz.de`): Mitglied im "Buero-Pflanzen (Etage 2)" und "Urlaubsvertretung (Familie Weber)". Einmalcode fuer das Buero: `BUERO-7X2P`.
- **Petra** (`petra@nachbarschaft.de`): Verwalterin der Liste "Urlaubsvertretung (Familie Weber)". Dauerhaft gueltiger Beitrittscode zum Testen mit Max oder Lisa: `WEBER-24`.

Ueber den Button "Beispieldaten zuruecksetzen" in der Fusszeile laesst sich der Ausgangszustand jederzeit wiederherstellen.

## Technologiewahl und Architektur

- **Frontend-Stack**: React 19 mit TypeScript und Vite, strukturiert in wiederverwendbare Komponenten (`src/components/`), reine Domain-Logik (`src/utils/`) und schema-validierte Browser-Persistenz via `localStorage` (`src/data/speicher.ts`).
- **Styling**: Modulares CSS mit Design-Tokens in `src/index.css` ohne schwere UI- oder Icon-Bibliotheken und ohne externe Schriftarten fuer kurze Ladezeiten.
- **Barrierefreiheit und Qualitaet**: Semantisches HTML5, WCAG-AA-Kontraste, Fokusfalle in modalen Dialogen (`role="alertdialog"`), vollstaendige Tastaturbedienbarkeit sowie gepruefte Google-Lighthouse-Werte (100/100 in Performance, Accessibility, Best Practices und SEO auf Mobilgeraeten und Desktop).

## Lokale Entwicklung und Pruefung

```bash
npm install
npm run dev
```

Weitere Skripte:

- `npm run lint`: Prueft Code-Qualitaet mit ESLint.
- `npm run typecheck`: Fuehrt die TypeScript-Typpruefung (`tsc -b`) aus.
- `npm test`: Fuehrt alle Unit- und Integrationstests mit Vitest und Testing Library aus.
- `npm run build`: Erstellt den Produktions-Build im Ordner `dist/`.

## Geplanter Ausbau in Aufgabe 3

In diesem Frontend-Meilenstein werden alle Daten lokal im Browser gespeichert (`localStorage`). Die Anbindung an ein Express-Backend mit zentraler Datenbank und echter Authentifizierung erfolgt im naechsten Projektabschnitt.
