import { useEffect, useRef } from 'react';
import './BestaetigungsDialog.css';

interface BestaetigungsDialogProps {
  titel: string;
  beschreibung: string;
  bestaetigenText: string;
  abbrechenText?: string;
  onBestaetigen: () => void;
  onAbbrechen: () => void;
}

/**
 * Barrierefreier Bestaetigungsdialog mit Fokusfalle, Escape-Schliessung
 * und Wiederherstellung des vorherigen Fokus beim Schliessen.
 */
export function BestaetigungsDialog({
  titel,
  beschreibung,
  bestaetigenText,
  abbrechenText = 'Abbrechen',
  onBestaetigen,
  onAbbrechen,
}: BestaetigungsDialogProps) {
  const abbrechenRef = useRef<HTMLButtonElement>(null);
  const bestaetigenRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const vorherigerFokus = document.activeElement as HTMLElement | null;
    const alterOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Sicherheitsprinzip: Fokus auf die sichere "Abbrechen"-Aktion setzen
    abbrechenRef.current?.focus();

    return () => {
      document.body.style.overflow = alterOverflow;
      vorherigerFokus?.focus();
    };
  }, []);

  function beiTastendruck(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onAbbrechen();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      if (document.activeElement === abbrechenRef.current) {
        bestaetigenRef.current?.focus();
      } else {
        abbrechenRef.current?.focus();
      }
    }
  }

  return (
    <div
      className="dialog-hintergrund"
      onClick={(event) => {
        if (event.target === event.currentTarget) onAbbrechen();
      }}
    >
      <div
        className="dialog-karte"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-titel"
        aria-describedby="dialog-text"
        onKeyDown={beiTastendruck}
      >
        <h2 id="dialog-titel" className="dialog-titel">
          {titel}
        </h2>
        <p id="dialog-text" className="dialog-text">
          {beschreibung}
        </p>
        <div className="dialog-aktionen">
          <button
            ref={bestaetigenRef}
            type="button"
            className="dialog-knopf dialog-knopf--gefahr"
            onClick={onBestaetigen}
          >
            {bestaetigenText}
          </button>
          <button
            ref={abbrechenRef}
            type="button"
            className="dialog-knopf dialog-knopf--abbrechen"
            onClick={onAbbrechen}
          >
            {abbrechenText}
          </button>
        </div>
      </div>
    </div>
  );
}
