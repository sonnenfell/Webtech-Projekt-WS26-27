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
 * Kopfzeile mit klickbarem Logo (zurück zur Hauptansicht) und Benutzerbutton.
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
  const benutzerKnopfRef = useRef<HTMLButtonElement>(null);
  const menueRef = useRef<HTMLDivElement>(null);
  const naechsterFokusRef = useRef<'erste' | 'letzte' | null>(null);

  function holeAktiveMenueEintraege(): HTMLButtonElement[] {
    if (!menueRef.current) return [];
    return Array.from(
      menueRef.current.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)',
      ),
    );
  }

  useEffect(() => {
    if (!menueOffen) return;

    if (naechsterFokusRef.current !== null) {
      const eintraege = holeAktiveMenueEintraege();
      if (eintraege.length > 0) {
        const ziel =
          naechsterFokusRef.current === 'letzte' ? eintraege[eintraege.length - 1] : eintraege[0];
        ziel.focus();
      }
      naechsterFokusRef.current = null;
    }

    function beiKlickAusserhalb(event: MouseEvent) {
      if (bereichRef.current && !bereichRef.current.contains(event.target as Node)) {
        setMenueOffen(false);
      }
    }

    function beiFokusAusserhalb(event: FocusEvent) {
      const ziel = event.target as Node | null;
      if (bereichRef.current && ziel && !bereichRef.current.contains(ziel)) {
        setMenueOffen(false);
      }
    }

    function beiTaste(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        const hatteFokusImBereich =
          bereichRef.current?.contains(document.activeElement) ?? false;
        setMenueOffen(false);
        if (hatteFokusImBereich) {
          benutzerKnopfRef.current?.focus();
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
  }, [menueOffen]);

  function beiTriggerTaste(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (menueOffen) {
        holeAktiveMenueEintraege()[0]?.focus();
      } else {
        naechsterFokusRef.current = 'erste';
        setMenueOffen(true);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (menueOffen) {
        const eintraege = holeAktiveMenueEintraege();
        eintraege[eintraege.length - 1]?.focus();
      } else {
        naechsterFokusRef.current = 'letzte';
        setMenueOffen(true);
      }
    }
  }

  function beiMenueTaste(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setMenueOffen(false);
      benutzerKnopfRef.current?.focus();
      return;
    }

    if (event.key === 'Tab') {
      if (event.shiftKey) {
        event.preventDefault();
        setMenueOffen(false);
        benutzerKnopfRef.current?.focus();
      } else {
        window.setTimeout(() => setMenueOffen(false), 0);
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

    const eintraege = holeAktiveMenueEintraege();
    if (eintraege.length === 0) return;
    event.preventDefault();

    const aktuell = eintraege.indexOf(document.activeElement as HTMLButtonElement);
    let zielIndex: number;
    if (event.key === 'Home') {
      zielIndex = 0;
    } else if (event.key === 'End') {
      zielIndex = eintraege.length - 1;
    } else if (event.key === 'ArrowDown') {
      zielIndex = aktuell < 0 ? 0 : (aktuell + 1) % eintraege.length;
    } else {
      zielIndex = aktuell <= 0 ? eintraege.length - 1 : aktuell - 1;
    }
    eintraege[zielIndex]?.focus();
  }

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
              ref={benutzerKnopfRef}
              id="benutzer-menue-ausloeser"
              type="button"
              className={styles.benutzerKnopf}
              aria-expanded={menueOffen}
              aria-haspopup="menu"
              aria-controls="benutzer-menue-popover"
              onClick={(event) => {
                if (!menueOffen && event.detail === 0) {
                  naechsterFokusRef.current = 'erste';
                }
                setMenueOffen((vorher) => !vorher);
              }}
              onKeyDown={beiTriggerTaste}
            >
              <BenutzerIcon size={18} />
              <span>{benutzer.name}</span>
              <ChevronUntenIcon size={16} />
            </button>

            {menueOffen && (
              <div
                ref={menueRef}
                id="benutzer-menue-popover"
                className={styles.menue}
                role="menu"
                aria-labelledby="benutzer-menue-ausloeser"
                onKeyDown={beiMenueTaste}
              >
                <div className={styles.menueKopf}>
                  <span className={styles.menueName}>{benutzer.name}</span>
                  <span className={styles.menueEmail}>{benutzer.email}</span>
                </div>

                {listen.length > 0 && (
                  <div
                    className={styles.menueGruppe}
                    role="group"
                    aria-labelledby="benutzer-menue-listen-titel"
                  >
                    <p id="benutzer-menue-listen-titel" className={styles.menueUeberschrift}>
                      Zwischen Listen wechseln
                    </p>
                    {listen.map((liste) => {
                      const aktiv = liste.id === aktiveListeId;
                      return (
                        <button
                          key={liste.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={aktiv}
                          tabIndex={-1}
                          className={`${styles.menueEintrag}${aktiv ? ` ${styles.menueEintragAktiv}` : ''}`}
                          onClick={() => {
                            setMenueOffen(false);
                            onListeWaehlen(liste.id);
                            benutzerKnopfRef.current?.focus();
                          }}
                        >
                          <span>{liste.name}</span>
                          {aktiv && <HakenIcon size={16} />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div
                  className={styles.menueGruppe}
                  role="group"
                  aria-labelledby="benutzer-menue-aktionen-titel"
                >
                  <p id="benutzer-menue-aktionen-titel" className={styles.menueUeberschrift}>
                    Liste hinzufügen
                  </p>
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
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
                    tabIndex={-1}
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
                    tabIndex={-1}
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
