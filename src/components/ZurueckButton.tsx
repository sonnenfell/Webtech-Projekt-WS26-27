import { PfeilLinksIcon } from './Icons';
import styles from './ZurueckButton.module.css';

interface ZurueckButtonProps {
  onClick: () => void;
  beschriftung?: string;
}

/**
 * Grosser, ergonomischer Zurueck-Button am unteren Seitenende,
 * damit die einhaendige Bedienung am Smartphone ohne versehentliche Fehltipps gelingt.
 */
export function ZurueckButton({ onClick, beschriftung = 'Zurück' }: ZurueckButtonProps) {
  return (
    <div className={styles.bereich}>
      <button type="button" className={styles.knopf} onClick={onClick}>
        <PfeilLinksIcon size={20} />
        <span>{beschriftung}</span>
      </button>
    </div>
  );
}
