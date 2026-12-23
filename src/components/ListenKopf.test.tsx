import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PflegeListe } from '../types/pflege';
import { ListenKopf } from './ListenKopf';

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

describe('ListenKopf', () => {
  const wgListe = erstelleListe('liste-wg', 'WG-Haushalt');
  const bueroListe = erstelleListe('liste-buero', 'Büro-Pflanzen');

  it('zeigt bei nur einer Liste die Überschrift ohne Dropdown und öffnet Einstellungen', async () => {
    const user = userEvent.setup();
    const onEinstellungenOeffnen = vi.fn();

    render(
      <ListenKopf
        aktiveListe={wgListe}
        verfuegbareListen={[wgListe]}
        onListeWaehlen={vi.fn()}
        onEinstellungenOeffnen={onEinstellungenOeffnen}
      />,
    );

    const ueberschrift = screen.getByRole('heading', { level: 1, name: 'WG-Haushalt' });
    expect(within(ueberschrift).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Einstellungen für WG-Haushalt' }));
    expect(onEinstellungenOeffnen).toHaveBeenCalledTimes(1);
  });

  it('öffnet das Listen-Dropdown mit ARIA-Zuständen, wechselt die Liste und schließt per Toggle', async () => {
    const user = userEvent.setup();
    const onListeWaehlen = vi.fn();
    const onEinstellungenOeffnen = vi.fn();

    render(
      <ListenKopf
        aktiveListe={wgListe}
        verfuegbareListen={[wgListe, bueroListe]}
        onListeWaehlen={onListeWaehlen}
        onEinstellungenOeffnen={onEinstellungenOeffnen}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'WG-Haushalt' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-controls', 'start-listen-auswahl');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const listbox = screen.getByRole('listbox', { name: 'Liste wechseln' });
    expect(listbox).toHaveAttribute('id', 'start-listen-auswahl');
    expect(within(listbox).getByRole('option', { name: 'WG-Haushalt' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(listbox).getByRole('option', { name: 'Büro-Pflanzen' })).toHaveAttribute(
      'aria-selected',
      'false',
    );

    // Ein zweiter Klick auf den Auslöser schließt das Menü wieder ohne Listenwechsel
    await user.click(trigger);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(onListeWaehlen).not.toHaveBeenCalled();

    // Die Auswahl einer anderen Liste meldet deren ID und schließt das Menü
    await user.click(trigger);
    await user.click(screen.getByRole('option', { name: 'Büro-Pflanzen' }));
    expect(onListeWaehlen).toHaveBeenCalledWith('liste-buero');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Einstellungen für WG-Haushalt' }));
    expect(onEinstellungenOeffnen).toHaveBeenCalledTimes(1);
  });

  it('schließt das geöffnete Dropdown per Escape und Klick außerhalb, aber nicht bei Klicks im Inneren', async () => {
    const user = userEvent.setup();

    render(
      <div>
        <ListenKopf
          aktiveListe={wgListe}
          verfuegbareListen={[wgListe, bueroListe]}
          onListeWaehlen={vi.fn()}
          onEinstellungenOeffnen={vi.fn()}
        />
        <div data-testid="aussenbereich">Außen</div>
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'WG-Haushalt' });

    // Andere Tasten lassen das Menü geöffnet, Escape schließt es
    await user.click(trigger);
    fireEvent.keyDown(document, { key: 'a' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Ein Klick innerhalb des Menüs lässt es geöffnet, erst ein Klick außerhalb schließt es
    await user.click(trigger);
    fireEvent.mouseDown(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByTestId('aussenbereich'));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('unterstützt Tastaturnavigation mit ArrowDown/Up, Home/End, Enter, Escape, Shift+Tab, Tab und focusin', async () => {
    const user = userEvent.setup();
    const onListeWaehlen = vi.fn();
    const gartenListe = erstelleListe('liste-garten', 'Balkon & Garten');

    render(
      <div>
        <ListenKopf
          aktiveListe={bueroListe}
          verfuegbareListen={[wgListe, bueroListe, gartenListe]}
          onListeWaehlen={onListeWaehlen}
          onEinstellungenOeffnen={vi.fn()}
        />
        <button type="button">Außerhalb</button>
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'Büro-Pflanzen' });
    trigger.focus();

    // ArrowDown am geschlossenen Trigger öffnet die Listbox und fokussiert die aktuell aktive Option
    await user.keyboard('{ArrowDown}');
    const wgOption = screen.getByRole('option', { name: 'WG-Haushalt' });
    const bueroOption = screen.getByRole('option', { name: 'Büro-Pflanzen' });
    const gartenOption = screen.getByRole('option', { name: 'Balkon & Garten' });
    expect(bueroOption).toHaveFocus();

    // Zyklisches Navigieren sowie Home und End
    await user.keyboard('{ArrowDown}');
    expect(gartenOption).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(wgOption).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(gartenOption).toHaveFocus();
    await user.keyboard('{Home}');
    expect(wgOption).toHaveFocus();
    await user.keyboard('{End}');
    expect(gartenOption).toHaveFocus();

    // Andere Taste ändert den Fokus nicht
    await user.keyboard('x');
    expect(gartenOption).toHaveFocus();

    // Enter wählt Option, schließt die Listbox und gibt Fokus an Trigger zurück
    await user.keyboard('{Enter}');
    expect(onListeWaehlen).toHaveBeenCalledWith('liste-garten');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // ArrowUp am geschlossenen Trigger öffnet und fokussiert die aktive Option
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('option', { name: 'Büro-Pflanzen' })).toHaveFocus();

    // Escape in der Listbox schließt sie und gibt Fokus an Trigger zurück
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Shift+Tab schließt und fokussiert Trigger
    await user.keyboard('{Enter}');
    expect(screen.getByRole('option', { name: 'Büro-Pflanzen' })).toHaveFocus();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Fokus außerhalb (focusin) schließt die Listbox
    await user.keyboard('{ArrowDown}');
    act(() => {
      screen.getByRole('button', { name: 'Außerhalb' }).focus();
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Escape auf document mit Fokus im Bereich schließt und gibt Fokus an Trigger zurück
    await user.click(trigger);
    trigger.focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // ArrowDown am bereits offenen Trigger springt zur aktiven Option
    await user.click(trigger);
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Büro-Pflanzen' })).toHaveFocus();

    // Tab schließt asynchron und erlaubt natürlichen Fokuswechsel
    await user.keyboard('{Tab}');
    expect(screen.getByRole('button', { name: /Einstellungen für Büro-Pflanzen/i })).toHaveFocus();
  });
});
