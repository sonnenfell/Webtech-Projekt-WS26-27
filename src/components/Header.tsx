import { useEffect, useRef, useState } from 'react';
import type { Benutzer, PflegeListe } from '../types/pflege';
import { BenutzerIcon, ChevronUntenIcon, HakenIcon, LogoIcon } from './Icons';
import styles from './Header.module.css';

interface HeaderProps {
  benutzer: Benutzer | null;
  listen: PflegeListe[];
  aktiveListeId: string;
  speichert?: boolean;
  onLogoKlick: () => void;
  onListeWaehlen: (listeId: string) => void;
  onNeueListeKlick: () => void;
  onListeBeitretenKlick: () => void;
  onAbmelden: () => Promise<void>;
}

/**
 * Kopfzeile mit klickbarem Logo (zurueck zur Hauptansicht) und Benutzerbutton.
 * Im abgemeldeten Zustand wird ein schlichtes Layout ohne fremde Daten gezeigt.
 */
export function Header({
  benutzer,
  listen,
  aktiveListeId,
  speichert = false,
  onLogoKlick,
  onListeWaehlen,
  onNeueListeKlick,
  onListeBeitretenKlick,
  onAbmelden,
}: HeaderProps) {
  const [menueOffen, setMenueOffen] = useState(false);
  const bereichRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menueOffen) return;

    function beiKlickAusserhalb(event: MouseEvent) {
      if (bereichRef.current && !bereichRef.current.contains(event.target as Node)) {
        setMenueOffen(false);
      }
    }

    function beiTaste(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenueOffen(false);
      }
    }

    document.addEventListener('mousedown', beiKlickAusserhalb);
    document.addEventListener('keydown', beiTaste);
    return () => {
      document.removeEventListener('mousedown', beiKlickAusserhalb);
      document.removeEventListener('keydown', beiTaste);
    };
  }, [menueOffen]);

  return (
    <header className={styles.header}>
      <div className={styles.innen}>
        <button
          type="button"
          className={styles.logoKnopf}
          onClick={() => {
            setMenueOffen(false);
            onLogoKlick();
          }}
          aria-label="PflegeRunde Startseite öffnen"
        >
          <LogoIcon size={28} />
          <span>PflegeRunde</span>
        </button>

        {benutzer ? (
          <div className={styles.benutzerBereich} ref={bereichRef}>
            <button
              type="button"
              className={styles.benutzerKnopf}
              aria-expanded={menueOffen}
              aria-haspopup="menu"
              aria-controls="benutzer-menue-popover"
              onClick={() => setMenueOffen((vorher) => !vorher)}
            >
              <BenutzerIcon size={18} />
              <span>{benutzer.name}</span>
              <ChevronUntenIcon size={16} />
            </button>

            {menueOffen && (
              <div id="benutzer-menue-popover" className={styles.menue} role="menu">
                <div className={styles.menueKopf}>
                  <span className={styles.menueName}>{benutzer.name}</span>
                  <span className={styles.menueEmail}>{benutzer.email}</span>
                </div>

                {listen.length > 0 && (
                  <div className={styles.menueGruppe}>
                    <p className={styles.menueUeberschrift}>Zwischen Listen wechseln</p>
                    {listen.map((liste) => {
                      const aktiv = liste.id === aktiveListeId;
                      return (
                        <button
                          key={liste.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={aktiv}
                          className={`${styles.menueEintrag}${aktiv ? ` ${styles.menueEintragAktiv}` : ''}`}
                          onClick={() => {
                            setMenueOffen(false);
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

                <div className={styles.menueGruppe}>
                  <p className={styles.menueUeberschrift}>Liste hinzufügen</p>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menueEintrag}
                    onClick={() => {
                      setMenueOffen(false);
                      onNeueListeKlick();
                    }}
                  >
                    <span>Neue Liste erstellen</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menueEintrag}
                    onClick={() => {
                      setMenueOffen(false);
                      onListeBeitretenKlick();
                    }}
                  >
                    <span>Einer Liste beitreten</span>
                  </button>
                </div>

                <div className={styles.menueGruppe}>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={speichert}
                    className={`${styles.menueEintrag} ${styles.menueEintragAbmelden}`}
                    onClick={() => {
                      setMenueOffen(false);
                      void onAbmelden();
                    }}
                  >
                    <span>Abmelden</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <span className={styles.abgemeldetBadge}>
            <BenutzerIcon size={16} />
            <span>Anmeldung</span>
          </span>
        )}
      </div>
    </header>
  );
}
