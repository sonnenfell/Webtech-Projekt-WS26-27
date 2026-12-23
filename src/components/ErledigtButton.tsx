import type { AufgabenStatus, AufgabenStatusTyp } from '../types/pflege';
import { HakenIcon } from './Icons';
import styles from './ErledigtButton.module.css';

interface ErledigtButtonProps {
  eintragName: string;
  status: AufgabenStatus;
  disabled?: boolean;
  onKlick: () => void;
}

const RADIUS = 23;
const UMFANG = 2 * Math.PI * RADIUS;

const STATUS_KLASSEN: Record<AufgabenStatusTyp, string> = {
  im_plan: styles.imPlan,
  bald_faellig: styles.baldFaellig,
  faellig: styles.faellig,
  ueberfaellig: styles.ueberfaellig,
};

/**
 * Runder Fortschrittsbutton an jedem Listeneintrag:
 * - > 10 Std. bis Termin: Ring komplett grün
 * - <= 10 Std. bis Termin: Ring wird zunehmend gelb
 * - fällig: Button selbst wird gelb
 * - > 15% des Intervalls überfällig: Button wird rot
 */
export function ErledigtButton({
  eintragName,
  status,
  disabled = false,
  onKlick,
}: ErledigtButtonProps) {
  const istVollFarbe = status.typ === 'faellig' || status.typ === 'ueberfaellig';
  const gelbLaenge = status.gelbAnteil * UMFANG;
  const labelText =
    status.typ === 'ueberfaellig'
      ? 'Überfällig'
      : status.typ === 'faellig'
        ? 'Erledigen'
        : 'Erledigt';

  let innenFuellung = 'var(--gruen-flaeche)';
  if (status.typ === 'bald_faellig') innenFuellung = 'var(--gelb-flaeche)';
  if (status.typ === 'faellig') innenFuellung = 'var(--gelb-knopf)';
  if (status.typ === 'ueberfaellig') innenFuellung = 'var(--rot-knopf)';

  return (
    <button
      type="button"
      className={`${styles.knopf} ${STATUS_KLASSEN[status.typ]}`}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onKlick();
      }}
      aria-label={`${labelText}, ${eintragName} als erledigt markieren`}
    >
      <span className={styles.ringWrap} aria-hidden="true">
        <svg className={styles.svg} viewBox="0 0 54 54">
          <circle
            cx="27"
            cy="27"
            r={RADIUS}
            fill={innenFuellung}
            stroke={
              status.typ === 'ueberfaellig'
                ? 'var(--rot-ring)'
                : status.typ === 'faellig'
                  ? 'var(--gelb-knopf-rahmen)'
                  : 'var(--gruen-akzent)'
            }
            strokeWidth={istVollFarbe ? 2.5 : 4}
          />
          {status.typ === 'bald_faellig' && status.gelbAnteil > 0 && (
            <circle
              cx="27"
              cy="27"
              r={RADIUS}
              fill="none"
              stroke="#B87B00"
              strokeWidth="4.4"
              strokeLinecap="butt"
              strokeDasharray={`${gelbLaenge} ${UMFANG}`}
              transform="rotate(-90 27 27)"
            />
          )}
        </svg>
        <span className={styles.haken}>
          <HakenIcon size={22} />
        </span>
      </span>
      <span className={styles.label}>{labelText}</span>
    </button>
  );
}
