import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Anmeldung } from './Anmeldung';

describe('Anmeldung', () => {
  it('validiert leere Login-Eingaben, blendet Demo-Zugänge ohne demoAktiv aus und sendet getrimmte Werte', async () => {
    const user = userEvent.setup();
    let resolveLogin!: () => void;
    const onAnmelden = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveLogin = resolve;
        }),
    );
    const onRegistrieren = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    render(<Anmeldung onAnmelden={onAnmelden} onRegistrieren={onRegistrieren} />);

    // Fail-closed: Ohne demoAktiv=true erscheinen keine Demo-Schnellzugänge oder Passworthinweise
    expect(screen.queryByRole('complementary', { name: 'Testzugänge' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Pflege123!/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Direkt anmelden/i })).not.toBeInTheDocument();

    // Leeres Absenden setzt Fehlerbox sowie ARIA-Verknüpfungen
    await user.click(screen.getByRole('button', { name: 'Anmelden' }));
    const fehlerbox = screen.getByRole('alert');
    expect(fehlerbox).toHaveAttribute('id', 'anmeldung-fehler');
    expect(fehlerbox).toHaveTextContent('Bitte gib Nutzername/E-Mail-Adresse und Passwort ein.');
    expect(screen.getByLabelText('Nutzername oder E-Mail-Adresse')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText('Passwort')).toHaveAttribute(
      'aria-describedby',
      'anmeldung-fehler',
    );
    expect(onAnmelden).not.toHaveBeenCalled();

    // Gültiger Submit trimmt die Kennung und sperrt Formular sowie Tabs während des Ladens
    await user.type(screen.getByLabelText('Nutzername oder E-Mail-Adresse'), '  max@wg-koblenz.de  ');
    await user.type(screen.getByLabelText('Passwort'), 'Geheim123!');
    await user.click(screen.getByRole('button', { name: 'Anmelden' }));

    expect(onAnmelden).toHaveBeenCalledWith('max@wg-koblenz.de', 'Geheim123!');
    expect(screen.getByRole('button', { name: 'Wird angemeldet…' })).toBeDisabled();
    expect(screen.getByRole('tab', { name: 'Konto erstellen' })).toBeDisabled();
    expect(screen.getByLabelText('Passwort')).toBeDisabled();

    // Tastaturwechsel auf der Tabliste wird während laedt=true ignoriert
    const tabAnmelden = screen.getByRole('tab', { name: 'Anmelden' });
    tabAnmelden.focus();
    await user.keyboard('{ArrowRight}');
    expect(tabAnmelden).toHaveAttribute('aria-selected', 'true');

    resolveLogin();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Anmelden' })).toBeEnabled();
    });
  });

  it('behandelt Error- und Nicht-Error-Fehler bei der Anmeldung', async () => {
    const user = userEvent.setup();
    const onAnmelden = vi
      .fn()
      .mockRejectedValueOnce(new Error('Konto gesperrt.'))
      .mockRejectedValueOnce('unbekannt');

    render(<Anmeldung onAnmelden={onAnmelden} onRegistrieren={vi.fn()} />);

    await user.type(screen.getByLabelText('Nutzername oder E-Mail-Adresse'), 'max@wg-koblenz.de');
    await user.type(screen.getByLabelText('Passwort'), 'falsch');
    await user.click(screen.getByRole('button', { name: 'Anmelden' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Konto gesperrt.');

    await user.click(screen.getByRole('button', { name: 'Anmelden' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nutzername/E-Mail-Adresse oder Passwort ist falsch.',
    );
  });

  it('validiert Registrierung, löscht Fehler/Passwort beim Tab-Wechsel und zeigt Lade- sowie Fehlerzustände', async () => {
    const user = userEvent.setup();
    let resolveReg!: () => void;
    const onRegistrieren = vi
      .fn()
      .mockRejectedValueOnce(new Error('E-Mail bereits vergeben.'))
      .mockRejectedValueOnce('unbekannt')
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveReg = resolve;
          }),
      );

    render(<Anmeldung onAnmelden={vi.fn()} onRegistrieren={onRegistrieren} />);

    await user.click(screen.getByRole('tab', { name: 'Konto erstellen' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Konto erstellen' })).toBeInTheDocument();

    // Zu kurzes Passwort / fehlende Felder
    await user.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    expect(screen.getByRole('alert')).toHaveAttribute('id', 'registrierung-fehler');
    expect(screen.getByRole('alert')).toHaveTextContent(/mindestens 6 Zeichen/i);

    await user.type(screen.getByLabelText('Dein Name (wird in Listen angezeigt)'), '  Jonas  ');
    await user.type(screen.getByLabelText('E-Mail-Adresse'), '  jonas@beispiel.de  ');
    await user.type(screen.getByLabelText('Passwort (mindestens 6 Zeichen)'), '123456');

    // Error-Objekt
    await user.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-Mail bereits vergeben.');
    expect(onRegistrieren).toHaveBeenCalledWith('Jonas', 'jonas@beispiel.de', '123456');

    // Nicht-Error-Fallback
    await user.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Konto konnte nicht erstellt werden.');

    // Ladezustand beim dritten Versuch
    await user.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    expect(screen.getByRole('button', { name: 'Wird erstellt…' })).toBeDisabled();
    resolveReg();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Konto erstellen' })).toBeEnabled();
    });

    // Tab-Wechsel zurück auf "Anmelden" und wieder vor löscht Passwort & Fehlermeldung
    await user.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    await user.clear(screen.getByLabelText('Dein Name (wird in Listen angezeigt)'));
    await user.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Anmelden' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Passwort')).toHaveValue('');
  });

  it('unterstützt Roving-tabIndex und ArrowRight/ArrowLeft/Home/End auf der Tabliste', async () => {
    const user = userEvent.setup();
    render(<Anmeldung onAnmelden={vi.fn()} onRegistrieren={vi.fn()} />);

    const tabAnmelden = screen.getByRole('tab', { name: 'Anmelden' });
    const tabRegistrieren = screen.getByRole('tab', { name: 'Konto erstellen' });

    expect(tabAnmelden).toHaveAttribute('tabindex', '0');
    expect(tabRegistrieren).toHaveAttribute('tabindex', '-1');

    tabAnmelden.focus();
    await user.keyboard('{ArrowRight}');
    expect(tabRegistrieren).toHaveFocus();
    expect(tabRegistrieren).toHaveAttribute('aria-selected', 'true');
    expect(tabRegistrieren).toHaveAttribute('tabindex', '0');
    expect(tabAnmelden).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel', { name: 'Konto erstellen' })).toBeInTheDocument();

    await user.keyboard('{ArrowRight}');
    expect(tabAnmelden).toHaveFocus();
    expect(tabAnmelden).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowLeft}');
    expect(tabRegistrieren).toHaveFocus();
    expect(tabRegistrieren).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Home}');
    expect(tabAnmelden).toHaveFocus();
    expect(tabAnmelden).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{End}');
    expect(tabRegistrieren).toHaveFocus();
    expect(tabRegistrieren).toHaveAttribute('aria-selected', 'true');

    // Unrelated key leaves state unchanged
    await user.keyboard('x');
    expect(tabRegistrieren).toHaveAttribute('aria-selected', 'true');
  });

  it('rendert Demo-Schnellzugänge nur mit demoAktiv=true und meldet damit an', async () => {
    const user = userEvent.setup();
    const onAnmelden = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Demo-Login fehlgeschlagen.'));

    render(<Anmeldung demoAktiv onAnmelden={onAnmelden} onRegistrieren={vi.fn()} />);

    expect(screen.getByRole('complementary', { name: 'Testzugänge' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Direkt anmelden/i })).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: /Max.*Direkt anmelden/i }));
    expect(onAnmelden).toHaveBeenCalledWith('max@wg-koblenz.de', 'Pflege123!');

    await user.click(screen.getByRole('button', { name: /Petra.*Direkt anmelden/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Demo-Login fehlgeschlagen.');
  });
});
