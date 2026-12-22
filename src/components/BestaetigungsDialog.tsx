import { useEffect, useRef } from 'react';
import styles from './BestaetigungsDialog.module.css';

interface BestaetigungsDialogProps {
  titel: string;
  beschreibung: string;
  bestaetigenText: string;
  abbrechenText?: string;
  disabled?: boolean;
  onBestaetigen: () => void;
  onAbbrechen: () => void;
}

/**
 * Barrierefreier Bestätigungsdialog mit Fokusfalle, Escape-Schließung
 * und Wiederherstellung des vorherigen Fokus beim Schließen.
 */
export function BestaetigungsDialog({
  titel,
  beschreibung,
  bestaetigenText,
  abbrechenText = 'Abbrechen',
  disabled = false,
  onBestaetigen,
  onAbbrechen,
}: BestaetigungsDialogProps) {
  const abbrechenRef = useRef<HTMLButtonElement>(null);
  const bestaetigenRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const vorherigerFokus = document.activeElement as HTMLElement | null;
    const alterOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Fokus bewusst auf "Abbrechen" setzen, damit ein versehentliches Enter nichts löscht
    abbrechenRef.current?.focus();

    return () => {
      document.body.style.overflow = alterOverflow;
      vorherigerFokus?.focus();
    };
  }, []);

  useEffect(() => {
    const beiEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!disabled) onAbbrechen();
      }
    };
    document.addEventListener('keydown', beiEscape);
    return () => document.removeEventListener('keydown', beiEscape);
  }, [disabled, onAbbrechen]);

  function beiTastendruck(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab') {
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
      className={styles.hintergrund}
      onClick={(event) => {
        if (event.target === event.currentTarget && !disabled) onAbbrechen();
      }}
    >
      <div
        className={styles.karte}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-titel"
        aria-describedby="dialog-text"
        onKeyDown={beiTastendruck}
      >
        <h2 id="dialog-titel" className={styles.titel}>
          {titel}
        </h2>
        <p id="dialog-text" className={styles.text}>
          {beschreibung}
        </p>
        <div className={styles.aktionen}>
          <button
            ref={bestaetigenRef}
            type="button"
            className={`${styles.knopf} ${styles.gefahr}`}
            disabled={disabled}
            onClick={onBestaetigen}
          >
            {bestaetigenText}
          </button>
          <button
            ref={abbrechenRef}
            type="button"
            className={`${styles.knopf} ${styles.abbrechen}`}
            disabled={disabled}
            onClick={onAbbrechen}
          >
            {abbrechenText}
          </button>
        </div>
      </div>
    </div>
  );
}
