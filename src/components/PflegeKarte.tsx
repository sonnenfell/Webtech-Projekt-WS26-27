import type { PflegeEintrag } from '../types/pflege';
import {
  berechneAufgabenStatus,
  formatiereIntervallKurz,
  formatiereNaechstenTermin,
  formatiereVergangen,
} from '../utils/intervall';
import { ErledigtButton } from './ErledigtButton';
import { BlattIcon, HakenIcon, PfoteIcon, WarnungIcon } from './Icons';
import './PflegeKarte.css';

interface PflegeKarteProps {
  eintrag: PflegeEintrag;
  istAngemeldet: boolean;
  onErledigt: (eintragId: string) => void;
}

/**
 * Einzelne Aufgabenkarte in der Listenuebersicht (Desktop & Mobil).
 * Links oeffnet der Karteninhalt die Detailansicht, rechts liegt der Fortschrittsbutton.
 */
export function PflegeKarte({ eintrag, istAngemeldet, onErledigt }: PflegeKarteProps) {
  const jetzt = new Date();
  const status = berechneAufgabenStatus(eintrag, jetzt);
  const zuletztText = formatiereVergangen(eintrag.zuletztErledigtAm, jetzt);
  const naechsterText = formatiereNaechstenTermin(status, jetzt);
  const kategorieName = eintrag.kategorie === 'haustier' ? 'Haustier' : 'Pflanze';

  const statusKlasse =
    status.typ === 'ueberfaellig'
      ? 'rot'
      : status.typ === 'faellig'
        ? 'gelb'
        : 'gruen';

  const naechsterKlasse =
    status.typ === 'ueberfaellig'
      ? ' pflege-karte-naechster--rot'
      : status.typ === 'faellig' || (status.typ === 'bald_faellig' && status.gelbAnteil > 0.3)
        ? ' pflege-karte-naechster--gelb'
        : '';

  return (
    <article
      className={`pflege-karte${status.typ === 'ueberfaellig' ? ' pflege-karte--ueberfaellig' : ''}`}
    >
      <a href={`#/eintraege/${encodeURIComponent(eintrag.id)}`} className="pflege-karte-link">
        <div className="pflege-karte-kopf">
          <h2 className="pflege-karte-titel">{eintrag.name}</h2>
          <span className="kategorie-badge">
            {eintrag.kategorie === 'haustier' ? <PfoteIcon size={14} /> : <BlattIcon size={14} />}
            <span>{kategorieName}</span>
          </span>
        </div>

        <p className="pflege-karte-zeile">
          <strong>Standort:</strong> {eintrag.standort}
        </p>
        <p className="pflege-karte-zeile">
          <strong>Aufgabe:</strong> {eintrag.aufgabe}
        </p>
        <p className="pflege-karte-zeile">
          <strong>Intervall:</strong> {formatiereIntervallKurz(eintrag.intervall)}
        </p>

        <p className={`pflege-karte-status pflege-karte-status--${statusKlasse}`}>
          {statusKlasse === 'gruen' ? <HakenIcon size={16} /> : <WarnungIcon size={16} />}
          <span>
            Zuletzt: {zuletztText} ({eintrag.zuletztErledigtVon})
          </span>
        </p>

        {istAngemeldet && (
          <p className={`pflege-karte-naechster${naechsterKlasse}`}>{naechsterText}</p>
        )}
      </a>

      {istAngemeldet && (
        <ErledigtButton
          eintragName={eintrag.name}
          status={status}
          onKlick={() => onErledigt(eintrag.id)}
        />
      )}
    </article>
  );
}
