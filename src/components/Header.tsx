import { useEffect, useRef, useState } from 'react';
import type { Benutzer, PflegeListe } from '../types/pflege';
import { BenutzerIcon, ChevronUntenIcon, HakenIcon, LogoIcon } from './Icons';
import './Header.css';

interface HeaderProps {
  benutzer: Benutzer | null;
  listen: PflegeListe[];
  aktiveListeId: string;
  onLogoKlick: () => void;
  onAnmeldenKlick: () => void;
  onListeWaehlen: (listeId: string) => void;
  onNeueListeKlick: () => void;
  onListeBeitretenKlick: () => void;
  onAbmelden: () => void;
}

/**
 * Kopfzeile mit klickbarem Logo (zurueck zur Hauptansicht) und Benutzerbutton.
 * Das Nutzermenue enthaelt ausschliesslich Listenwechsel, Neue Liste / Beitreten und Abmelden.
 */
export function Header({
  benutzer,
  listen,
  aktiveListeId,
  onLogoKlick,
  onAnmeldenKlick,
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
    <header className="app-header">
      <div className="app-header-innen">
        <button
          type="button"
          className="header-logo-knopf"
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
          <div className="header-benutzer-bereich" ref={bereichRef}>
            <button
              type="button"
              className="header-benutzer-knopf"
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
              <div id="benutzer-menue-popover" className="benutzer-menue" role="menu">
                <div className="benutzer-menue-kopf">
                  <span className="benutzer-menue-name">{benutzer.name}</span>
                  <span className="benutzer-menue-email">{benutzer.email}</span>
                </div>

                {listen.length > 0 && (
                  <div className="benutzer-menue-gruppe">
                    <p className="benutzer-menue-ueberschrift">Zwischen Listen wechseln</p>
                    {listen.map((liste) => {
                      const aktiv = liste.id === aktiveListeId;
                      return (
                        <button
                          key={liste.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={aktiv}
                          className={`benutzer-menue-eintrag${aktiv ? ' benutzer-menue-eintrag--aktiv' : ''}`}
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

                <div className="benutzer-menue-gruppe">
                  <p className="benutzer-menue-ueberschrift">Liste hinzufügen</p>
                  <button
                    type="button"
                    role="menuitem"
                    className="benutzer-menue-eintrag"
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
                    className="benutzer-menue-eintrag"
                    onClick={() => {
                      setMenueOffen(false);
                      onListeBeitretenKlick();
                    }}
                  >
                    <span>Einer Liste beitreten</span>
                  </button>
                </div>

                <div className="benutzer-menue-gruppe">
                  <button
                    type="button"
                    role="menuitem"
                    className="benutzer-menue-eintrag benutzer-menue-eintrag--abmelden"
                    onClick={() => {
                      setMenueOffen(false);
                      onAbmelden();
                    }}
                  >
                    <span>Abmelden</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <button type="button" className="header-benutzer-knopf" onClick={onAnmeldenKlick}>
            <BenutzerIcon size={18} />
            <span>Anmelden</span>
          </button>
        )}
      </div>
    </header>
  );
}
