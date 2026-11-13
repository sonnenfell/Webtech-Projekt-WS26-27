# PflegeRunde (Webtech Projekt WS26/27)

PflegeRunde (Platzhaltername, wenn mir noch was besseres einfällt ändere ich den) ist eine responsive Webanwendung zur gemeinsamen Organisation von Pflanzen- und Haustierpflege in Wohngemeinschaften, Büros und Familien. Das Projekt setzt den Frontend-Meilenstein (Aufgabe 2) des Moduls "Webtechnologien und mobile Anwendungen" (WiSe 2026/27) auf Basis des Figma-Konzepts aus Aufgabe 1 um.

## Umgesetzte Funktionen und Screens

- **Startseite (`#/`)**: Übersicht aller Einträge der aktiven Liste (1-spaltig auf Smartphones, 2-spaltig ab Tablet-Breite, 3-spaltig auf dem Desktop). Auf Mobilgeräten kann bei mehreren Listen zusätzlich per horizontaler Wischgeste zwischen Listen gewechselt werden.
- **Listen-Dropdown und Einstellungen**: Hat der angemeldete Nutzer mehr als eine Liste, erscheint der Listenname auf der Startseite als Dropdown zum Listenwechsel. Daneben liegt direkt der Einstellungsbutton für die aktive Liste.
- **Schlankes Nutzermenü**: Über den Benutzerbutton oben rechts stehen ausschliesslich der Listenwechsel, "Neü Liste erstellen", "Einer Liste beitreten" und "Abmelden" zur Verfügung.
- **"Erledigt"-Fortschrittsbutton**: Der Kreis um den Button bleibt über 10 Stunden vor dem nächsten Termin komplett grün, füllt sich ab 10 Stunden Restzeit schrittweise gelb, wird bei Fälligkeit vollständig gelb und färbt sich rot, sobald mehr als 15 Prozent der Intervalllänge überzogen wurden. Nach dem Abhaken erscheint eine Rückgängig-Möglichkeit.
- **Pflege-Details (`#/einträge/:id`)**: Zeigt Standortfoto (oder leeren Platzhalter mit Hinweis), Kategorie, Standort, Aufgabe, Intervall, letzten Bearbeiter und nächsten Termin sowie Bearbeiten, Erledigt-Markierung und Löschdialog mit Bestätigung.
- **Eintrag anlegen und bearbeiten (`#/einträge/neu`, `#/einträge/:id/bearbeiten`)**: Getrennte Felder für "Aufgabe" (Textfeld) und das ausklappbare "Intervall" (1 bis maximal 5 Uhrzeiten, Dropdown "Täglich", "Wöchentlich" und "Benutzerdefiniert" samt Wochentags-Buttons Mo bis So, die standardmässig alle aktiviert sind) sowie Status-Korrektur und Bildkompression für `localStorage`.
- **Listeneinstellungen samt Nutzer- und Codeverwaltung (`#/liste/einstellungen`)**: Listenname ändern, Mitgliederliste (automatisch mit Name und E-Mail aus den Konten befüllt) mit Bestätigungsdialog zum Entfernen sowie Verwaltung von Zugangscodes. Zwei globale Checkboxen für alle Codes einer Liste steürn Einmalnutzung und eine 24-Stunden-Ablaufzeit. Alle gültigen Codes samt Restlaufzeit können eingesehen, kopiert und manüll entfernt werden.
- **Neü Liste erstellen (`#/liste/neu`) und Einer Liste beitreten (`#/liste/beitreten`)**: Erstellt neü Listen oder fügt angemeldete Nutzer per Zugangscode direkt einer bestehenden Liste hinzu.
- **Anmeldung und Registrierung (`#/anmelden`)**: Login per Nutzername oder E-Mail, Kontörstellung mit eigenem Namen und Demo-Schnellzugängen.
- **Softwareergonomie**: Jede Unterseite endet mit einem grossen "Zurück"-Button am unteren Bildschirmrand für die einhändige Smartphone-Bedienung. Ein Klick auf das Logo in der Kopfzeile führt jederzeit zur Hauptansicht zurück.

## Demo-Konten und Beispiellisten

Beim ersten Oeffnen ist `Max` angemeldet, damit alle Funktionen sofort sichtbar sind. Im Anmeldebildschirm lassen sich mit einem Klick vier vorkonfigurierte Konten testen (Passwort jeweils `Pflege123!`):

- **Max** (`max@wg-koblenz.de`): Mitglied in zwei Listen ("WG-Haushalt" und "Büro-Pflanzen (Etage 2)"), ideal zum Testen des Listen-Dropdowns und der Wischgeste.
- **Lisa** (`lisa@wg-koblenz.de`): Mitglied in einer Liste ("WG-Haushalt"), zeigt das Ausblenden des Listen-Dropdowns bei nur einer Liste.
- **Tom** (`tom@büro-koblenz.de`): Mitglied im "Büro-Pflanzen (Etage 2)" und "Urlaubsvertretung (Familie Weber)". Einmalcode für das Büro: `BUERO-7X2P`.
- **Petra** (`petra@nachbarschaft.de`): Verwalterin der Liste "Urlaubsvertretung (Familie Weber)". Daürhaft gültiger Beitrittscode zum Testen mit Max oder Lisa: `WEBER-24`.

Über den Button "Beispieldaten zurücksetzen" in der Fusszeile lässt sich der Ausgangszustand jederzeit wiederherstellen.

## Technologiewahl und Architektur

- **Frontend-Stack**: React 19 mit TypeScript und Vite, strukturiert in wiederverwendbare Komponenten (`src/components/`), reine Domain-Logik (`src/utils/`) und schema-validierte Browser-Persistenz via `localStorage` (`src/data/speicher.ts`).
- **Styling**: Modulares CSS mit Design-Tokens in `src/index.css` ohne schwere UI- oder Icon-Bibliotheken und ohne externe Schriftarten für kurze Ladezeiten.
- **Barrierefreiheit und Qualität**: Semantisches HTML5, WCAG-AA-Kontraste, Fokusfalle in modalen Dialogen (`role="alertdialog"`), vollständige Tastaturbedienbarkeit sowie geprüfte Google-Lighthouse-Werte (100/100 in Performance, Accessibility, Best Practices und SEO auf Mobilgeräten und Desktop).

## Lokale Entwicklung und Prüfung

```bash
npm install
npm run dev
```

Weitere Skripte:

- `npm run lint`: Prüft Code-Qualität mit ESLint.
- `npm run typecheck`: Führt die TypeScript-Typprüfung (`tsc -b`) aus.
- `npm test`: Führt alle Unit- und Integrationstests mit Vitest und Testing Library aus.
- `npm run build`: Erstellt den Produktions-Build im Ordner `dist/`.

## Geplanter Ausbau in Aufgabe 3

In diesem Frontend-Meilenstein werden alle Daten lokal im Browser gespeichert (`localStorage`). Die Anbindung an ein Express-Backend mit zentraler Datenbank und echter Authentifizierung erfolgt im nächsten Projektabschnitt.
