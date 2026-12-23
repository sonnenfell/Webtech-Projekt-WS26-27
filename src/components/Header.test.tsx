import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Benutzer, PflegeListe } from '../types/pflege';
import { Header } from './Header';

const MAX: Benutzer = {
  id: 'user-max',
  name: 'Max',
  email: 'max@wg-koblenz.de',
};

function erstelleListe(id: string, name: string): PflegeListe {
  return {
    id,
    name,
    mitglieder: [],
    eintraege: [],
    zugangscodes: [],
    codeEinstellungen: { einmalig: false, begrenztAuf24h: true },
  };
}

describe('Header', () => {
  const wgListe = erstelleListe('liste-wg', 'WG-Haushalt');
  const bueroListe = erstelleListe('liste-buero', 'Büro-Pflanzen');

  it('zeigt im abgemeldeten Zustand das Badge ohne Benutzermenü und erlaubt Logo-Klick', async () => {
    const user = userEvent.setup();
    const onLogoKlick = vi.fn();

    render(
      <Header
        benutzer={null}
        listen={[]}
        aktiveListeId=""
        onLogoKlick={onLogoKlick}
        onListeWaehlen={vi.fn()}
        onNeueListeKlick={vi.fn()}
        onListeBeitretenKlick={vi.fn()}
        onAbmelden={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByText('Anmeldung')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Max' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'PflegeRunde Startseite öffnen' }));
    expect(onLogoKlick).toHaveBeenCalledTimes(1);
  });

  it('rendert ARIA-Gruppen im Benutzermenü, führt Aktionen aus und schließt bei Klick/Fokus außerhalb', async () => {
    const user = userEvent.setup();
    const onLogoKlick = vi.fn();
    const onListeWaehlen = vi.fn();
    const onNeueListeKlick = vi.fn();
    const onListeBeitretenKlick = vi.fn();
    const onAbmelden = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    render(
      <div>
        <Header
          benutzer={MAX}
          listen={[wgListe, bueroListe]}
          aktiveListeId="liste-wg"
          onLogoKlick={onLogoKlick}
          onListeWaehlen={onListeWaehlen}
          onNeueListeKlick={onNeueListeKlick}
          onListeBeitretenKlick={onListeBeitretenKlick}
          onAbmelden={onAbmelden}
        />
        <button type="button">Außerhalb</button>
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'Max' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const menu = screen.getByRole('menu', { name: 'Max' });
    expect(within(menu).getByRole('group', { name: 'Zwischen Listen wechseln' })).toBeInTheDocument();
    expect(within(menu).getByRole('group', { name: 'Liste hinzufügen' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitemradio', { name: 'WG-Haushalt' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(menu).getByRole('menuitemradio', { name: 'Büro-Pflanzen' })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    // Klick innerhalb des Menüs hält es geöffnet, Klick außerhalb schließt es
    fireEvent.mouseDown(menu);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Außerhalb' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // Fokus außerhalb (focusin) schließt ebenfalls
    await user.click(trigger);
    act(() => {
      screen.getByRole('button', { name: 'Außerhalb' }).focus();
    });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // Listenwechsel schließt Menü und gibt Fokus an Trigger zurück
    await user.click(trigger);
    await user.click(screen.getByRole('menuitemradio', { name: 'Büro-Pflanzen' }));
    expect(onListeWaehlen).toHaveBeenCalledWith('liste-buero');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Neue Liste / Liste beitreten / Abmelden / Logo-Klick
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'Neue Liste erstellen' }));
    expect(onNeueListeKlick).toHaveBeenCalledTimes(1);

    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'Einer Liste beitreten' }));
    expect(onListeBeitretenKlick).toHaveBeenCalledTimes(1);

    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'Abmelden' }));
    expect(onAbmelden).toHaveBeenCalledTimes(1);

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'PflegeRunde Startseite öffnen' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(onLogoKlick).toHaveBeenCalledTimes(1);
  });

  it('unterstützt vollständige Tastaturnavigation mit ArrowDown/Up, Home/End, Enter, Escape, Shift+Tab und Tab', async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <div>
        <Header
          benutzer={MAX}
          listen={[wgListe, bueroListe]}
          aktiveListeId="liste-wg"
          onLogoKlick={vi.fn()}
          onListeWaehlen={vi.fn()}
          onNeueListeKlick={vi.fn()}
          onListeBeitretenKlick={vi.fn()}
          onAbmelden={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        />
        <button type="button">Nächster Fokus</button>
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'Max' });
    trigger.focus();

    // ArrowDown am geschlossenen Trigger öffnet Menü und fokussiert den ersten Eintrag
    await user.keyboard('{ArrowDown}');
    const wgItem = screen.getByRole('menuitemradio', { name: 'WG-Haushalt' });
    const bueroItem = screen.getByRole('menuitemradio', { name: 'Büro-Pflanzen' });
    const neuItem = screen.getByRole('menuitem', { name: 'Neue Liste erstellen' });
    const beitretenItem = screen.getByRole('menuitem', { name: 'Einer Liste beitreten' });
    const abmeldenItem = screen.getByRole('menuitem', { name: 'Abmelden' });
    expect(wgItem).toHaveFocus();

    // Zyklisches Vorwärts-/Rückwärtsnavigieren sowie Home und End
    await user.keyboard('{ArrowDown}');
    expect(bueroItem).toHaveFocus();
    await user.keyboard('{End}');
    expect(abmeldenItem).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(wgItem).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(abmeldenItem).toHaveFocus();
    await user.keyboard('{Home}');
    expect(wgItem).toHaveFocus();

    // Andere Taste ändert den Fokus nicht
    await user.keyboard('x');
    expect(wgItem).toHaveFocus();

    // Escape schließt Menü und gibt Fokus an Trigger zurück
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // ArrowUp am geschlossenen Trigger öffnet und fokussiert den letzten Eintrag
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Abmelden' })).toHaveFocus();

    // Shift+Tab schließt Menü und fokussiert Trigger
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Enter am geschlossenen Trigger öffnet Menü und fokussiert ersten Eintrag
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitemradio', { name: 'WG-Haushalt' })).toHaveFocus();

    // ArrowDown / ArrowUp am bereits geöffneten Trigger springen an Anfang / Ende
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Abmelden' })).toHaveFocus();
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'WG-Haushalt' })).toHaveFocus();

    // Tab verlässt das Menü und schließt es asynchron
    await user.keyboard('{Tab}');
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    // Deaktiviertes "Abmelden" während speichert=true wird von Pfeiltasten übersprungen
    rerender(
      <div>
        <Header
          benutzer={MAX}
          listen={[wgListe, bueroListe]}
          aktiveListeId="liste-wg"
          speichert
          onLogoKlick={vi.fn()}
          onListeWaehlen={vi.fn()}
          onNeueListeKlick={vi.fn()}
          onListeBeitretenKlick={vi.fn()}
          onAbmelden={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        />
        <button type="button">Nächster Fokus</button>
      </div>,
    );
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Einer Liste beitreten' })).toHaveFocus();
    expect(screen.getByRole('menuitem', { name: 'Abmelden' })).toBeDisabled();

    // Escape auf document schließt ebenfalls und gibt Fokus an Trigger zurück
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Unused references guard
    expect(neuItem).not.toBeInTheDocument();
    expect(beitretenItem).not.toBeInTheDocument();
  });
});
