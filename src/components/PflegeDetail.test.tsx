import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PflegeEintrag } from '../types/pflege';
import { PflegeDetail } from './PflegeDetail';
import styles from './PflegeDetail.module.css';

function basisEintrag(overrides: Partial<PflegeEintrag> = {}): PflegeEintrag {
  return {
    id: 'eintrag-1',
    name: 'Katze Minka',
    kategorie: 'haustier',
    standort: 'Küche am Fenster',
    aufgabe: 'Nassfutter und frisches Wasser geben',
    intervall: {
      typ: 'taeglich',
      uhrzeiten: ['08:00', '18:00'],
      wochentage: [0, 1, 2, 3, 4, 5, 6],
      woechentag: 0,
    },
    zuletztErledigtAm: '2026-11-13T08:00:00',
    zuletztErledigtVon: 'Max',
    ...overrides,
  };
}

function renderDetail(
  eintrag: PflegeEintrag,
  jetzt: Date,
  overrides: {
    listenName?: string;
    speichert?: boolean;
    onBearbeiten?: () => void;
    onErledigt?: () => Promise<void>;
    onLoeschen?: () => Promise<void>;
    onZurueck?: () => void;
  } = {},
) {
  const onBearbeiten = overrides.onBearbeiten ?? vi.fn();
  const onErledigt = overrides.onErledigt ?? vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const onLoeschen = overrides.onLoeschen ?? vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const onZurueck = overrides.onZurueck ?? vi.fn();

  const view = render(
    <PflegeDetail
      eintrag={eintrag}
      listenName={overrides.listenName ?? 'WG-Haushalt'}
      jetzt={jetzt}
      speichert={overrides.speichert}
      onBearbeiten={onBearbeiten}
      onErledigt={onErledigt}
      onLoeschen={onLoeschen}
      onZurueck={onZurueck}
    />,
  );

  return { ...view, onBearbeiten, onErledigt, onLoeschen, onZurueck };
}

describe('PflegeDetail', () => {
  it('rendert alle Eintragsdaten, das Haustier-Badge und löst Backend-Bild-URLs auf', () => {
    const eintrag = basisEintrag({ foto: '/api/bilder/bild-123' });
    const jetzt = new Date('2026-11-13T07:00:00');

    const { rerender } = renderDetail(eintrag, jetzt);

    expect(screen.getByRole('heading', { level: 1, name: 'Katze Minka' })).toBeInTheDocument();

    const badge = screen.getByText('Haustier').parentElement;
    expect(badge).toHaveClass('kategorie-badge', 'kategorie-badge--haustier');

    const bild = screen.getByRole('img', { name: 'Standortfoto von Katze Minka' });
    expect(bild).toHaveAttribute('src', 'http://localhost:3001/api/bilder/bild-123');

    expect(screen.getByText('Küche am Fenster')).toBeInTheDocument();
    expect(screen.getByText('Nassfutter und frisches Wasser geben')).toBeInTheDocument();
    expect(screen.getByText('Täglich (08:00, 18:00 Uhr)')).toBeInTheDocument();
    expect(screen.getByText(/\(von Max\)/)).toBeInTheDocument();
    const zuletztDd = screen.getByText('Zuletzt versorgt am / von').nextElementSibling;
    const zuletztTime = zuletztDd?.querySelector('time');
    expect(zuletztTime).toHaveAttribute('datetime', eintrag.zuletztErledigtAm);
    const naechsterDd = screen.getByText('Nächster Termin').nextElementSibling;
    expect(naechsterDd).toBeInTheDocument();
    const naechsterTime = naechsterDd?.querySelector('time');
    expect(naechsterTime?.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // Lokale Demo-Bilder werden ohne API-Basis-URL unverändert übernommen
    rerender(
      <PflegeDetail
        eintrag={basisEintrag({ foto: '/images/katze-futterplatz.webp' })}
        listenName="WG-Haushalt"
        jetzt={jetzt}
        onBearbeiten={vi.fn()}
        onErledigt={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onLoeschen={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onZurueck={vi.fn()}
      />,
    );
    expect(screen.getByRole('img', { name: 'Standortfoto von Katze Minka' })).toHaveAttribute(
      'src',
      '/images/katze-futterplatz.webp',
    );
  });

  it('zeigt das Pflanzen-Badge und einen Platzhalter-Hinweis ohne Foto', () => {
    const eintrag = basisEintrag({
      name: 'Monstera',
      kategorie: 'pflanze',
      standort: 'Wohnzimmer Regal',
      aufgabe: 'Erde leicht feucht halten',
      foto: undefined,
    });
    renderDetail(eintrag, new Date('2026-11-13T07:00:00'));

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Kein Foto hochgeladen')).toBeInTheDocument();
    expect(
      screen.getByText(/um ein Foto von „Wohnzimmer Regal“ hinzuzufügen/i),
    ).toBeInTheDocument();

    const badge = screen.getByText('Pflanze').parentElement;
    expect(badge).toHaveClass('kategorie-badge', 'kategorie-badge--pflanze');
  });

  it('setzt die passende Statusklasse für im_plan, faellig und ueberfaellig', () => {
    const taeglich = basisEintrag({
      intervall: {
        typ: 'taeglich',
        uhrzeiten: ['18:00'],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: 0,
      },
      zuletztErledigtAm: '2026-11-12T18:00:00',
    });

    // Mehr als 10 Stunden vor dem Termin bleibt der Status grün
    const { rerender } = renderDetail(taeglich, new Date('2026-11-13T07:00:00'));
    expect(screen.getByText('Zuletzt versorgt am / von').nextElementSibling).toHaveClass(
      styles.statusGruen,
    );
    expect(screen.getByText('Nächster Termin').nextElementSibling).toHaveClass(styles.statusGruen);

    // Weniger als 10 Stunden vor dem Termin (bald_faellig) zeigt weiterhin den grünen Textstatus
    rerender(
      <PflegeDetail
        eintrag={taeglich}
        listenName="WG-Haushalt"
        jetzt={new Date('2026-11-13T12:00:00')}
        onBearbeiten={vi.fn()}
        onErledigt={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onLoeschen={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onZurueck={vi.fn()}
      />,
    );
    expect(screen.getByText('Zuletzt versorgt am / von').nextElementSibling).toHaveClass(
      styles.statusGruen,
    );
    expect(screen.getByText('Nächster Termin').nextElementSibling).toHaveClass(styles.statusGruen);

    // Zwei Stunden nach dem Termin (unter 15 % des 24-Stunden-Intervalls) zählt die Aufgabe als fällig (gelb)
    rerender(
      <PflegeDetail
        eintrag={taeglich}
        listenName="WG-Haushalt"
        jetzt={new Date('2026-11-13T20:00:00')}
        onBearbeiten={vi.fn()}
        onErledigt={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onLoeschen={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onZurueck={vi.fn()}
      />,
    );
    expect(screen.getByText('Zuletzt versorgt am / von').nextElementSibling).toHaveClass(
      styles.statusGelb,
    );
    expect(screen.getByText('Nächster Termin').nextElementSibling).toHaveClass(styles.statusGelb);

    // Vier Stunden nach dem Termin (über 15 % des 24-Stunden-Intervalls) zählt die Aufgabe als überfällig (rot)
    rerender(
      <PflegeDetail
        eintrag={taeglich}
        listenName="WG-Haushalt"
        jetzt={new Date('2026-11-13T22:00:00')}
        onBearbeiten={vi.fn()}
        onErledigt={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onLoeschen={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onZurueck={vi.fn()}
      />,
    );
    expect(screen.getByText('Zuletzt versorgt am / von').nextElementSibling).toHaveClass(
      styles.statusRot,
    );
    expect(screen.getByText('Nächster Termin').nextElementSibling).toHaveClass(styles.statusRot);
  });

  it('löst die Aktions-Callbacks aus und sperrt Buttons während speichert=true', async () => {
    const user = userEvent.setup();
    const eintrag = basisEintrag();
    const jetzt = new Date('2026-11-13T07:00:00');
    const { onErledigt, onBearbeiten, onZurueck, rerender } = renderDetail(eintrag, jetzt);

    await user.click(screen.getByRole('button', { name: 'Jetzt als erledigt markieren' }));
    await user.click(screen.getByRole('button', { name: 'Bearbeiten / Status korrigieren' }));
    await user.click(screen.getByRole('button', { name: 'Zurück' }));

    expect(onErledigt).toHaveBeenCalledTimes(1);
    expect(onBearbeiten).toHaveBeenCalledTimes(1);
    expect(onZurueck).toHaveBeenCalledTimes(1);

    rerender(
      <PflegeDetail
        eintrag={eintrag}
        listenName="WG-Haushalt"
        jetzt={jetzt}
        speichert
        onBearbeiten={onBearbeiten}
        onErledigt={onErledigt}
        onLoeschen={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
        onZurueck={onZurueck}
      />,
    );

    expect(screen.getByRole('button', { name: 'Jetzt als erledigt markieren' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bearbeiten / Status korrigieren' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Eintrag löschen' })).toBeDisabled();
  });

  it('öffnet den Löschdialog mit Fokusfalle und bestätigt bzw. bricht sauber ab', async () => {
    const user = userEvent.setup();
    const onLoeschen = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    renderDetail(basisEintrag(), new Date('2026-11-13T07:00:00'), {
      listenName: 'Büro-Pflanzen',
      onLoeschen,
    });

    await user.click(screen.getByRole('button', { name: 'Eintrag löschen' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Eintrag wirklich löschen?');
    expect(dialog).toHaveTextContent('Katze Minka');
    expect(dialog).toHaveTextContent('Büro-Pflanzen');

    const abbrechen = within(dialog).getByRole('button', { name: 'Abbrechen' });
    const bestaetigen = within(dialog).getByRole('button', { name: 'Ja, löschen' });
    expect(abbrechen).toHaveFocus();

    // Tab wechselt den Fokus zyklisch innerhalb des Dialogs
    await user.tab();
    expect(bestaetigen).toHaveFocus();
    await user.tab();
    expect(abbrechen).toHaveFocus();

    // Ein Klick auf "Abbrechen" schließt den Dialog, ohne zu löschen
    await user.click(abbrechen);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onLoeschen).not.toHaveBeenCalled();

    // Escape schließt den Dialog ebenfalls, ohne zu löschen
    await user.click(screen.getByRole('button', { name: 'Eintrag löschen' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onLoeschen).not.toHaveBeenCalled();

    // Ein Klick auf den abgedunkelten Hintergrund bricht ebenfalls ab
    await user.click(screen.getByRole('button', { name: 'Eintrag löschen' }));
    const hintergrund = screen.getByRole('alertdialog').parentElement;
    expect(hintergrund).not.toBeNull();
    await user.click(hintergrund!);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onLoeschen).not.toHaveBeenCalled();

    // Erst die Bestätigung schließt den Dialog und löst onLoeschen genau einmal aus
    await user.click(screen.getByRole('button', { name: 'Eintrag löschen' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ja, löschen' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onLoeschen).toHaveBeenCalledTimes(1);
  });
});
