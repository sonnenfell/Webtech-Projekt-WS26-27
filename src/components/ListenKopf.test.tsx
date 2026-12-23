import { fireEvent, render, screen, within } from '@testing-library/react';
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
});
