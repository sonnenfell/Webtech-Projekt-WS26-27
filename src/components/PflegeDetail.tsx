import { useState } from 'react';
import { loeseFotoUrlAuf } from '../api/client';
import type { PflegeEintrag } from '../types/pflege';
import {
  berechneAufgabenStatus,
  formatiereIntervallKurz,
  formatiereNaechstenTermin,
  formatiereVergangen,
} from '../../shared/intervall';
import { BestaetigungsDialog } from './BestaetigungsDialog';
import { BlattIcon, KameraIcon, PfoteIcon } from './Icons';
import { ZurueckButton } from './ZurueckButton';
import styles from './PflegeDetail.module.css';

interface PflegeDetailProps {
  eintrag: PflegeEintrag;
  listenName: string;
  jetzt: Date;
  speichert?: boolean;
  onBearbeiten: () => void;
  onErledigt: () => Promise<void>;
  onLoeschen: () => Promise<void>;
  onZurueck: () => void;
}

/**
 * Detailansicht eines Pflege-Eintrags mit Standortfoto, Aufgaben- und Intervallinfos,
 * Bearbeitungs- und Löschfunktion sowie großem Zurück-Button am unteren Ende.
 */
export function PflegeDetail({
  eintrag,
  listenName,
  jetzt,
  speichert = false,
  onBearbeiten,
  onErledigt,
  onLoeschen,
  onZurueck,
}: PflegeDetailProps) {
  const [loeschenOffen, setLoeschenOffen] = useState(false);
  const status = berechneAufgabenStatus(eintrag, jetzt);
  const statusKlasse =
    status.typ === 'ueberfaellig'
      ? styles.statusRot
      : status.typ === 'faellig'
        ? styles.statusGelb
        : styles.statusGruen;
  const kategorieKlasse =
    eintrag.kategorie === 'haustier'
      ? 'kategorie-badge kategorie-badge--haustier'
      : 'kategorie-badge kategorie-badge--pflanze';
  const fotoSrc = loeseFotoUrlAuf(eintrag.foto);
  const zuletztDateTime = Number.isNaN(Date.parse(eintrag.zuletztErledigtAm))
    ? undefined
    : eintrag.zuletztErledigtAm;
  const naechsterDateTime = status.naechsterTermin.toISOString();

  return (
    <article className={styles.seite}>
      <div className={styles.karte}>
        <div className={styles.fotoRahmen}>
          {fotoSrc ? (
            <img
              src={fotoSrc}
              alt={`Standortfoto von ${eintrag.name}`}
              className={styles.foto}
              width={640}
              height={360}
            />
          ) : (
            <div className={styles.fotoLeer}>
              <KameraIcon size={36} />
              <strong>Kein Foto hochgeladen</strong>
              <p>
                Gehe auf &bdquo;Bearbeiten&ldquo;, um ein Foto von &bdquo;{eintrag.standort}&ldquo;
                hinzuzufügen.
              </p>
            </div>
          )}
        </div>

        <div className={styles.kopf}>
          <h1 className={styles.titel}>{eintrag.name}</h1>
          <span className={kategorieKlasse}>
            {eintrag.kategorie === 'haustier' ? <PfoteIcon size={15} /> : <BlattIcon size={15} />}
            <span>{eintrag.kategorie === 'haustier' ? 'Haustier' : 'Pflanze'}</span>
          </span>
        </div>

        <dl className={styles.liste}>
          <div className={styles.eintrag}>
            <dt>Standort / Ort</dt>
            <dd>{eintrag.standort}</dd>
          </div>
          <div className={styles.eintrag}>
            <dt>Aufgabe</dt>
            <dd>{eintrag.aufgabe}</dd>
          </div>
          <div className={styles.eintrag}>
            <dt>Intervall</dt>
            <dd>{formatiereIntervallKurz(eintrag.intervall)}</dd>
          </div>
          <div className={styles.eintrag}>
            <dt>Zuletzt versorgt am / von</dt>
            <dd className={statusKlasse}>
              <time dateTime={zuletztDateTime}>
                {formatiereVergangen(eintrag.zuletztErledigtAm, jetzt)}
              </time>{' '}
              (von {eintrag.zuletztErledigtVon})
            </dd>
          </div>
          <div className={styles.eintrag}>
            <dt>Nächster Termin</dt>
            <dd className={statusKlasse}>
              <time dateTime={naechsterDateTime}>{formatiereNaechstenTermin(status, jetzt)}</time>
            </dd>
          </div>
        </dl>
      </div>

      <div className={styles.aktionen}>
        <button
          type="button"
          className={styles.knopfErledigt}
          disabled={speichert}
          onClick={() => {
            void onErledigt();
          }}
        >
          Jetzt als erledigt markieren
        </button>
        <button
          type="button"
          className="knopf-primaer"
          disabled={speichert}
          onClick={onBearbeiten}
        >
          Bearbeiten / Status korrigieren
        </button>
        <button
          type="button"
          className={styles.knopfLoeschen}
          disabled={speichert}
          onClick={() => setLoeschenOffen(true)}
        >
          Eintrag löschen
        </button>
      </div>

      {loeschenOffen && (
        <BestaetigungsDialog
          titel="Eintrag wirklich löschen?"
          beschreibung={`Möchtest du "${eintrag.name}" dauerhaft aus der Liste (${listenName}) entfernen?`}
          bestaetigenText="Ja, löschen"
          disabled={speichert}
          onBestaetigen={() => {
            setLoeschenOffen(false);
            void onLoeschen();
          }}
          onAbbrechen={() => setLoeschenOffen(false)}
        />
      )}

      <ZurueckButton onClick={onZurueck} />
    </article>
  );
}
