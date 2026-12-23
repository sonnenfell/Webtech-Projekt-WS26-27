import { useCallback, useEffect, useRef, useState } from 'react';
import type { PflegeListe } from '../types/pflege';
import { ChevronUntenIcon, EinstellungenIcon, HakenIcon } from './Icons';
import styles from './ListenKopf.module.css';

interface ListenKopfProps {
  aktiveListe: PflegeListe;
  verfuegbareListen: PflegeListe[];
  onListeWaehlen: (listeId: string) => void;
  onEinstellungenOeffnen: () => void;
}

/**
 * Zeigt den aktuellen Listennamen und rechts den Einstellungsbutton.
 * Das Dropdown-Menü zum Listenwechsel erscheint nur, wenn mindestens zwei Listen verfügbar sind.
 */
export function ListenKopf({
  aktiveListe,
  verfuegbareListen,
  onListeWaehlen,
  onEinstellungenOeffnen,
}: ListenKopfProps) {
  const [dropdownOffen, setDropdownOffen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const naechsterFokusRef = useRef<'aktiv' | 'erste' | 'letzte' | null>(null);
  const hatMehrereListen = verfuegbareListen.length > 1;

  const holeOptionen = useCallback((): HTMLButtonElement[] => {
    if (!listboxRef.current) return [];
    return Array.from(listboxRef.current.querySelectorAll<HTMLButtonElement>('button[role="option"]'));
  }, []);

  const fokussiereOption = useCallback(
    (modus: 'aktiv' | 'erste' | 'letzte') => {
      const optionen = holeOptionen();
      if (optionen.length === 0) return;
      if (modus === 'erste') {
        optionen[0].focus();
        return;
      }
      if (modus === 'letzte') {
        optionen[optionen.length - 1].focus();
        return;
      }
      const aktiveOption = optionen.find((btn) => btn.getAttribute('aria-selected') === 'true');
      (aktiveOption ?? optionen[0]).focus();
    },
    [holeOptionen],
  );

  useEffect(() => {
    if (!dropdownOffen) return;

    if (naechsterFokusRef.current !== null) {
      fokussiereOption(naechsterFokusRef.current);
      naechsterFokusRef.current = null;
    }

    function beiKlickAusserhalb(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setDropdownOffen(false);
      }
    }

    function beiFokusAusserhalb(event: FocusEvent) {
      const ziel = event.target as Node | null;
      if (wrapRef.current && ziel && !wrapRef.current.contains(ziel)) {
        setDropdownOffen(false);
      }
    }

    function beiTaste(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        const hatteFokusImBereich = wrapRef.current?.contains(document.activeElement) ?? false;
        setDropdownOffen(false);
        if (hatteFokusImBereich) {
          triggerRef.current?.focus();
        }
      }
    }

    document.addEventListener('mousedown', beiKlickAusserhalb);
    document.addEventListener('focusin', beiFokusAusserhalb);
    document.addEventListener('keydown', beiTaste);
    return () => {
      document.removeEventListener('mousedown', beiKlickAusserhalb);
      document.removeEventListener('focusin', beiFokusAusserhalb);
      document.removeEventListener('keydown', beiTaste);
    };
  }, [dropdownOffen, fokussiereOption]);

  function beiTriggerTaste(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (dropdownOffen) {
        fokussiereOption('aktiv');
      } else {
        naechsterFokusRef.current = 'aktiv';
        setDropdownOffen(true);
      }
    }
  }

  function beiListboxTaste(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDropdownOffen(false);
      triggerRef.current?.focus();
      return;
    }

    if (event.key === 'Tab') {
      if (event.shiftKey) {
        event.preventDefault();
        setDropdownOffen(false);
        triggerRef.current?.focus();
      } else {
        window.setTimeout(() => setDropdownOffen(false), 0);
      }
      return;
    }

    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }

    const optionen = holeOptionen();
    if (optionen.length === 0) return;
    event.preventDefault();

    const aktuell = optionen.indexOf(document.activeElement as HTMLButtonElement);
    let zielIndex: number;
    if (event.key === 'Home') {
      zielIndex = 0;
    } else if (event.key === 'End') {
      zielIndex = optionen.length - 1;
    } else if (event.key === 'ArrowDown') {
      zielIndex = aktuell < 0 ? 0 : (aktuell + 1) % optionen.length;
    } else {
      zielIndex = aktuell <= 0 ? optionen.length - 1 : aktuell - 1;
    }
    optionen[zielIndex]?.focus();
  }

  return (
    <div className={styles.listenkopf}>
      <div className={styles.titelWrap} ref={wrapRef}>
        {hatMehrereListen ? (
          <>
            <h1 className={styles.ueberschrift}>
              <button
                ref={triggerRef}
                type="button"
                className={styles.dropdownKnopf}
                aria-expanded={dropdownOffen}
                aria-haspopup="listbox"
                aria-controls="start-listen-auswahl"
                onClick={(event) => {
                  if (!dropdownOffen && event.detail === 0) {
                    naechsterFokusRef.current = 'aktiv';
                  }
                  setDropdownOffen((offen) => !offen);
                }}
                onKeyDown={beiTriggerTaste}
              >
                <span>{aktiveListe.name}</span>
                <ChevronUntenIcon size={20} />
              </button>
            </h1>
            {dropdownOffen && (
              <div
                ref={listboxRef}
                id="start-listen-auswahl"
                className={styles.dropdownListe}
                role="listbox"
                aria-label="Liste wechseln"
                onKeyDown={beiListboxTaste}
              >
                {verfuegbareListen.map((liste) => {
                  const aktiv = liste.id === aktiveListe.id;
                  return (
                    <button
                      key={liste.id}
                      type="button"
                      role="option"
                      aria-selected={aktiv}
                      tabIndex={-1}
                      className={`${styles.dropdownOption}${aktiv ? ` ${styles.dropdownOptionAktiv}` : ''}`}
                      onClick={() => {
                        setDropdownOffen(false);
                        onListeWaehlen(liste.id);
                        triggerRef.current?.focus();
                      }}
                    >
                      <span>{liste.name}</span>
                      {aktiv && <HakenIcon size={16} />}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <h1 className={styles.ueberschrift}>{aktiveListe.name}</h1>
        )}
      </div>

      <button
        type="button"
        className={styles.einstellungen}
        onClick={onEinstellungenOeffnen}
        aria-label={`Einstellungen für ${aktiveListe.name}`}
      >
        <EinstellungenIcon size={18} />
        <span>Einstellungen</span>
      </button>
    </div>
  );
}
