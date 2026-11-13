import type { AufgabenStatus } from '../types/pflege';
import { HakenIcon } from './Icons';
import './ErledigtButton.css';

interface ErledigtButtonProps {
  eintragName: string;
  status: AufgabenStatus;
  onKlick: () => void;
}

const RADIUS = 23;
const UMFANG = 2 * Math.PI * RADIUS;

/**
 * Runder Fortschrittsbutton an jedem Listeneintrag:
 * - > 10 Std. bis Termin: Ring komplett gruen
 * - <= 10 Std. bis Termin: Ring wird zunehmend gelb
 * - faellig: Button selbst wird gelb
 * - > 15% des Intervalls ueberfaellig: Button wird rot
 */
export function ErledigtButton({ eintragName, status, onKlick }: ErledigtButtonProps) {
  const istVollFarbe = status.typ === 'faellig' || status.typ === 'ueberfaellig';
  const gelbLaenge = status.gelbAnteil * UMFANG;
  const labelText =
    status.typ === 'ueberfaellig'
      ? 'Überfällig'
      : status.typ === 'faellig'
        ? 'Erledigen'
        : 'Erledigt';

  let innenFuellung = '#EAF3E9';
  if (status.typ === 'bald_faellig') innenFuellung = '#FAF6E4';
  if (status.typ === 'faellig') innenFuellung = '#F2B705';
  if (status.typ === 'ueberfaellig') innenFuellung = '#B91C1C';

  return (
    <button
      type="button"
      className={`erledigt-knopf erledigt-knopf--${status.typ}`}
      onClick={(event) => {
        event.stopPropagation();
        onKlick();
      }}
      aria-label={`${labelText}, ${eintragName} als erledigt markieren`}
    >
      <span className="erledigt-ring-wrap" aria-hidden="true">
        <svg className="erledigt-svg" viewBox="0 0 54 54">
          <circle
            cx="27"
            cy="27"
            r={RADIUS}
            fill={innenFuellung}
            stroke={
              status.typ === 'ueberfaellig'
                ? '#7F1D1D'
                : status.typ === 'faellig'
                  ? '#8A6000'
                  : '#3A6B38'
            }
            strokeWidth={istVollFarbe ? 2.5 : 4}
          />
          {status.typ === 'bald_faellig' && status.gelbAnteil > 0 && (
            <circle
              cx="27"
              cy="27"
              r={RADIUS}
              fill="none"
              stroke="#C98A00"
              strokeWidth="4.4"
              strokeLinecap="butt"
              strokeDasharray={`${gelbLaenge} ${UMFANG}`}
              transform="rotate(-90 27 27)"
            />
          )}
        </svg>
        <span className="erledigt-haken">
          <HakenIcon size={22} />
        </span>
      </span>
      <span className="erledigt-label">{labelText}</span>
    </button>
  );
}
