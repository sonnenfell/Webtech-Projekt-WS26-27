import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';

describe('PflegeRunde Gesamtanwendung', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '#/');
  });

  it('zeigt Listen-Dropdown bei mehreren Listen, Einstellungsbutton und schlankes Nutzermenue', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Max hat 2 Listen -> Listenname ist ein Dropdown-Button auf der Startseite
    const listenAuswahl = screen.getByRole('button', { name: 'WG-Haushalt' });
    expect(listenAuswahl).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Einstellungen für WG-Haushalt/i })).toBeInTheDocument();

    // Listenwechsel ueber das Dropdown auf der Startseite
    await user.click(listenAuswahl);
    const optionBuero = screen.getByRole('option', { name: 'Büro-Pflanzen (Etage 2)' });
    await user.click(optionBuero);
    expect(screen.getByRole('heading', { name: 'Büro-Pflanzen (Etage 2)' })).toBeInTheDocument();

    // Nutzermenue enthaelt nur Listenwechsel, Liste hinzufuegen (erstellen/beitreten) und Abmelden
    const benutzerKnopf = screen.getByRole('button', { name: 'Max' });
    await user.click(benutzerKnopf);
    const menue = screen.getByRole('menu');
    expect(within(menue).getByRole('menuitem', { name: 'Neue Liste erstellen' })).toBeInTheDocument();
    expect(within(menue).getByRole('menuitem', { name: 'Einer Liste beitreten' })).toBeInTheDocument();
    expect(within(menue).getByRole('menuitem', { name: 'Abmelden' })).toBeInTheDocument();
    expect(within(menue).queryByText(/Einstellungen/i)).not.toBeInTheDocument();
  });

  it('blendet das Listen-Dropdown aus, wenn der Nutzer nur eine Liste hat', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Abmelden und als Lisa (nur 1 Liste) anmelden
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Abmelden' }));

    await user.click(screen.getByRole('button', { name: 'Anmelden' }));
    await user.click(screen.getByRole('button', { name: /Lisa.*Direkt anmelden/i }));

    const h1 = screen.getByRole('heading', { level: 1, name: 'WG-Haushalt' });
    expect(within(h1).queryByRole('button')).not.toBeInTheDocument();
  });

  it('unterstuetzt Erledigt-Markierung samt Rueckgaengig und Wischwechsel zwischen Listen', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole('button', { name: /Katze Minka als erledigt markieren/i }));
    expect(screen.getByText('Katze Minka als erledigt markiert.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(screen.getByText('Markierung für Katze Minka zurückgesetzt.')).toBeInTheDocument();

    // Horizontale Wischgeste auf der Startseite wechselt zwischen Max' Listen
    const bereich = container.querySelector('.startseite-bereich');
    expect(bereich).not.toBeNull();
    if (bereich) {
      fireEvent.touchStart(bereich, { touches: [{ clientX: 300, clientY: 200 }] });
      fireEvent.touchEnd(bereich, { changedTouches: [{ clientX: 120, clientY: 205 }] });
      expect(screen.getByRole('heading', { name: 'Büro-Pflanzen (Etage 2)' })).toBeInTheDocument();
    }
  });

  it('trennt Aufgabe und ausklappbares Intervall (max 5 Uhrzeiten, Standard-Wochentage Mo..So) und bietet Zurueck-Button', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Neuer Eintrag' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Neuer Eintrag' })).toBeInTheDocument();

    const aufgabeInput = screen.getByLabelText('Aufgabe');
    expect(aufgabeInput).toHaveAttribute('type', 'text');

    // Intervall ausklappen: standardmaessig 1 Uhrzeit, bis maximal 5 erweiterbar
    const intervallTrigger = screen.getByRole('button', { name: /Intervall/i });
    await user.click(intervallTrigger);
    expect(screen.getAllByLabelText(/^Uhrzeit \d+$/i)).toHaveLength(1);

    const plusUhrzeit = screen.getByRole('button', { name: 'Uhrzeit hinzufügen' });
    for (let i = 0; i < 4; i += 1) {
      await user.click(plusUhrzeit);
    }
    expect(screen.getAllByLabelText(/^Uhrzeit \d+$/i)).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Maximal 5 Uhrzeiten erreicht' })).toBeDisabled();

    // Wiederholung "Benutzerdefiniert" zeigt Mo..So, standardmaessig alle aktiviert
    await user.selectOptions(screen.getByLabelText('Wiederholung'), 'benutzerdefiniert');
    for (const tag of ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']) {
      expect(screen.getByRole('button', { name: tag })).toHaveAttribute('aria-pressed', 'true');
    }

    await user.type(screen.getByLabelText('Bezeichnung (Name)'), 'Farn im Bad');
    await user.type(screen.getByLabelText('Standort / Raum (Textbeschreibung)'), 'Badezimmer Regal');
    await user.type(aufgabeInput, 'Mit Spruehflasche befeuchten');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(screen.getByRole('heading', { name: 'Farn im Bad' })).toBeInTheDocument();

    // Zurueck-Button auf Unterseiten bringt zur Startseite zurueck
    await user.click(screen.getByRole('button', { name: 'Neuer Eintrag' }));
    await user.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(screen.getByRole('button', { name: 'WG-Haushalt' })).toBeInTheDocument();
  });

  it('verwaltet Nutzer mit Bestaetigungsdialog, globale Code-Optionen, Beitritt und Logo-Ruecksprung', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Listeneinstellungen oeffnen
    await user.click(screen.getByRole('button', { name: /Einstellungen für WG-Haushalt/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeInTheDocument();
    expect(screen.getByText('lisa@wg-koblenz.de')).toBeInTheDocument();

    // Nutzer entfernen erfordert Bestaetigungsdialog
    const mitgliedZeilen = screen.getAllByRole('listitem');
    const lisaZeile = mitgliedZeilen.find((li) => li.textContent?.includes('lisa@wg-koblenz.de'));
    expect(lisaZeile).toBeDefined();
    if (lisaZeile) {
      await user.click(within(lisaZeile).getByRole('button', { name: 'Entfernen' }));
    }

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(/Nutzer wirklich entfernen/i);
    await user.click(within(dialog).getByRole('button', { name: 'Ja, entfernen' }));
    expect(screen.queryByText('lisa@wg-koblenz.de')).not.toBeInTheDocument();

    // Checkbox "Gueltigkeit auf 24 Stunden begrenzen" wirkt global auf Codes
    const begrenztBox = screen.getByLabelText(/Gültigkeit auf 24 Stunden begrenzen/i);
    await user.click(begrenztBox);
    expect(screen.getByText(/Unbegrenzt gültig/i)).toBeInTheDocument();

    // Neuen Code generieren und ueber Logo zur Startseite zurueckkehren
    await user.click(screen.getByRole('button', { name: 'Neuen Zugangscode generieren' }));
    expect(screen.getAllByRole('button', { name: /Zugangscode .* entfernen/i }).length).toBeGreaterThanOrEqual(2);

    await user.click(screen.getByRole('button', { name: 'PflegeRunde Startseite öffnen' }));
    expect(screen.getByRole('button', { name: 'Neuer Eintrag' })).toBeInTheDocument();

    // Ueber Nutzermenue einer fremden Liste per Zugangscode beitreten (inkl. Account-Daten)
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Einer Liste beitreten' }));
    await user.type(screen.getByLabelText('Zugangscode'), 'WEBER-24');
    await user.click(screen.getByRole('button', { name: 'Liste beitreten' }));

    expect(screen.getByRole('button', { name: 'Urlaubsvertretung (Familie Weber)' })).toBeInTheDocument();
  });

  it('erstellt neue Listen und entwertet Einmalcodes direkt nach erster Nutzung', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Als Max eine neue Liste erstellen
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Neue Liste erstellen' }));
    await user.type(screen.getByLabelText('Listenname'), 'Wintergarten');
    await user.click(screen.getByRole('button', { name: 'Liste erstellen' }));
    expect(screen.getByRole('button', { name: 'Wintergarten' })).toBeInTheDocument();

    // Als Lisa anmelden und mit Einmalcode BUERO-7X2P dem Buero beitreten
    await user.click(screen.getByRole('button', { name: 'Max' }));
    await user.click(screen.getByRole('menuitem', { name: 'Abmelden' }));
    await user.click(screen.getByRole('button', { name: 'Anmelden' }));
    await user.click(screen.getByRole('button', { name: /Lisa.*Direkt anmelden/i }));

    await user.click(screen.getByRole('button', { name: 'Lisa' }));
    await user.click(screen.getByRole('menuitem', { name: 'Einer Liste beitreten' }));
    await user.type(screen.getByLabelText('Zugangscode'), 'BUERO-7X2P');
    await user.click(screen.getByRole('button', { name: 'Liste beitreten' }));
    expect(screen.getByRole('button', { name: 'Büro-Pflanzen (Etage 2)' })).toBeInTheDocument();

    // Als Petra versuchen denselben Einmalcode nochmal einzugeben -> ungueltig
    await user.click(screen.getByRole('button', { name: 'Lisa' }));
    await user.click(screen.getByRole('menuitem', { name: 'Abmelden' }));
    await user.click(screen.getByRole('button', { name: 'Anmelden' }));
    await user.click(screen.getByRole('button', { name: /Petra.*Direkt anmelden/i }));

    await user.click(screen.getByRole('button', { name: 'Petra' }));
    await user.click(screen.getByRole('menuitem', { name: 'Einer Liste beitreten' }));
    await user.type(screen.getByLabelText('Zugangscode'), 'BUERO-7X2P');
    await user.click(screen.getByRole('button', { name: 'Liste beitreten' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/ungültig oder bereits abgelaufen/i);
  });
});
