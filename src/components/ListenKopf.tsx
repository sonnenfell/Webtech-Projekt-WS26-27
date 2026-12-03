import { useEffect, useRef, useState } from 'react';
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
 * Das Dropdown-Menue zum Listenwechsel erscheint nur, wenn mindestens zwei Listen verfuegbar sind.
 */
export function ListenKopf({
  aktiveListe,
  verfuegbareListen,
  onListeWaehlen,
  onEinstellungenOeffnen,
}: ListenKopfProps) {
  const [dropdownOffen, setDropdownOffen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hatMehrereListen = verfuegbareListen.length > 1;

  useEffect(() => {
    if (!dropdownOffen) return;

    function beiKlickAusserhalb(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setDropdownOffen(false);
      }
    }

    function beiTaste(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDropdownOffen(false);
      }
    }

    document.addEventListener('mousedown', beiKlickAusserhalb);
    document.addEventListener('keydown', beiTaste);
    return () => {
      document.removeEventListener('mousedown', beiKlickAusserhalb);
      document.removeEventListener('keydown', beiTaste);
    };
  }, [dropdownOffen]);

  return (
    <div className={styles.listenkopf}>
      <div className={styles.titelWrap} ref={wrapRef}>
        {hatMehrereListen ? (
          <>
            <h1 className={styles.ueberschrift}>
              <button
                type="button"
                className={styles.dropdownKnopf}
                aria-expanded={dropdownOffen}
                aria-haspopup="listbox"
                aria-controls="start-listen-auswahl"
                onClick={() => setDropdownOffen((offen) => !offen)}
              >
                <span>{aktiveListe.name}</span>
                <ChevronUntenIcon size={20} />
              </button>
            </h1>
            {dropdownOffen && (
              <div
                id="start-listen-auswahl"
                className={styles.dropdownListe}
                role="listbox"
                aria-label="Liste wechseln"
              >
                {verfuegbareListen.map((liste) => {
                  const aktiv = liste.id === aktiveListe.id;
                  return (
                    <button
                      key={liste.id}
                      type="button"
                      role="option"
                      aria-selected={aktiv}
                      className={`${styles.dropdownOption}${aktiv ? ` ${styles.dropdownOptionAktiv}` : ''}`}
                      onClick={() => {
                        setDropdownOffen(false);
                        onListeWaehlen(liste.id);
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
