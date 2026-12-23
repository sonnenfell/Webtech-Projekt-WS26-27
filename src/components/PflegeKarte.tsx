import type { PflegeEintrag } from '../types/pflege';
import {
  berechneAufgabenStatus,
  formatiereIntervallKurz,
  formatiereNaechstenTermin,
  formatiereVergangen,
} from '../../shared/intervall';
import { ErledigtButton } from './ErledigtButton';
import { BlattIcon, HakenIcon, PfoteIcon, WarnungIcon } from './Icons';
import styles from './PflegeKarte.module.css';

interface PflegeKarteProps {
  eintrag: PflegeEintrag;
  jetzt: Date;
  speichert?: boolean;
  onErledigt: (eintragId: string) => void;
}

/**
 * Einzelne Aufgabenkarte in der Listenübersicht (Desktop & Mobil).
 * Links öffnet der Karteninhalt die Detailansicht, rechts liegt der Fortschrittsbutton.
 */
export function PflegeKarte({
  eintrag,
  jetzt,
  speichert = false,
  onErledigt,
}: PflegeKarteProps) {
  const status = berechneAufgabenStatus(eintrag, jetzt);
  const zuletztText = formatiereVergangen(eintrag.zuletztErledigtAm, jetzt);
  const zuletztDateTime = Number.isNaN(Date.parse(eintrag.zuletztErledigtAm))
    ? undefined
    : eintrag.zuletztErledigtAm;
  const naechsterText = formatiereNaechstenTermin(status, jetzt);
  const naechsterDateTime = status.naechsterTermin.toISOString();
  const kategorieName = eintrag.kategorie === 'haustier' ? 'Haustier' : 'Pflanze';
  const kategorieKlasse =
    eintrag.kategorie === 'haustier'
      ? 'kategorie-badge kategorie-badge--haustier'
      : 'kategorie-badge kategorie-badge--pflanze';

  const istGruen = status.typ === 'im_plan' || status.typ === 'bald_faellig';
  const statusKlasse =
    status.typ === 'ueberfaellig'
      ? styles.statusRot
      : status.typ === 'faellig'
        ? styles.statusGelb
        : styles.statusGruen;

  const naechsterKlasse =
    status.typ === 'ueberfaellig'
      ? ` ${styles.naechsterRot}`
      : status.typ === 'faellig' || (status.typ === 'bald_faellig' && status.gelbAnteil > 0.3)
        ? ` ${styles.naechsterGelb}`
        : '';

  return (
    <article
      className={`${styles.karte}${status.typ === 'ueberfaellig' ? ` ${styles.karteUeberfaellig}` : ''}`}
    >
      <a href={`#/eintraege/${encodeURIComponent(eintrag.id)}`} className={styles.link}>
        <div className={styles.kopf}>
          <h2 className={styles.titel}>{eintrag.name}</h2>
          <span className={kategorieKlasse}>
            {eintrag.kategorie === 'haustier' ? <PfoteIcon size={14} /> : <BlattIcon size={14} />}
            <span>{kategorieName}</span>
          </span>
        </div>

        <p className={styles.zeile}>
          <strong>Standort:</strong> {eintrag.standort}
        </p>
        <p className={styles.zeile}>
          <strong>Aufgabe:</strong> {eintrag.aufgabe}
        </p>
        <p className={styles.zeile}>
          <strong>Intervall:</strong> {formatiereIntervallKurz(eintrag.intervall)}
        </p>

        <p className={`${styles.status} ${statusKlasse}`}>
          {istGruen ? <HakenIcon size={16} /> : <WarnungIcon size={16} />}
          <span>
            Zuletzt: <time dateTime={zuletztDateTime}>{zuletztText}</time> (
            {eintrag.zuletztErledigtVon})
          </span>
        </p>

        <p className={`${styles.naechster}${naechsterKlasse}`}>
          <time dateTime={naechsterDateTime}>{naechsterText}</time>
        </p>
      </a>

      <ErledigtButton
        eintragName={eintrag.name}
        status={status}
        disabled={speichert}
        onKlick={() => onErledigt(eintrag.id)}
      />
    </article>
  );
}
