import { useState } from 'react';
import type { PflegeEintrag } from '../types/pflege';
import {
  berechneAufgabenStatus,
  formatiereIntervallKurz,
  formatiereNaechstenTermin,
  formatiereVergangen,
} from '../utils/intervall';
import { BestaetigungsDialog } from './BestaetigungsDialog';
import { BlattIcon, KameraIcon, PfoteIcon } from './Icons';
import { ZurueckButton } from './ZurueckButton';
import './PflegeDetail.css';

interface PflegeDetailProps {
  eintrag: PflegeEintrag;
  listenName: string;
  istAngemeldet: boolean;
  onBearbeiten: () => void;
  onErledigt: () => void;
  onLoeschen: () => void;
  onZurueck: () => void;
}

/**
 * Detailansicht eines Pflege-Eintrags mit Standortfoto, Aufgaben- und Intervallinfos,
 * Bearbeitungs- und Loeschfunktion sowie grossem Zurueck-Button am unteren Ende.
 */
export function PflegeDetail({
  eintrag,
  listenName,
  istAngemeldet,
  onBearbeiten,
  onErledigt,
  onLoeschen,
  onZurueck,
}: PflegeDetailProps) {
  const [loeschenOffen, setLoeschenOffen] = useState(false);
  const jetzt = new Date();
  const status = berechneAufgabenStatus(eintrag, jetzt);
  const statusKlasse =
    status.typ === 'ueberfaellig'
      ? 'detail-status--rot'
      : status.typ === 'faellig'
        ? 'detail-status--gelb'
        : 'detail-status--gruen';

  return (
    <article className="detail-seite">
      <div className="detail-karte">
        <div className="detail-foto-rahmen">
          {eintrag.foto ? (
            <img
              src={eintrag.foto}
              alt={`Standortfoto von ${eintrag.name}`}
              className="detail-foto"
              width={640}
              height={360}
            />
          ) : (
            <div className="detail-foto-leer">
              <KameraIcon size={36} />
              <strong>Kein Foto hochgeladen</strong>
              <p>
                Gehe auf &bdquo;Bearbeiten&ldquo;, um ein Foto von &bdquo;{eintrag.standort}&ldquo; hinzuzufügen.
              </p>
            </div>
          )}
        </div>

        <div className="detail-kopf">
          <h1 className="detail-titel">{eintrag.name}</h1>
          <span className="kategorie-badge">
            {eintrag.kategorie === 'haustier' ? <PfoteIcon size={15} /> : <BlattIcon size={15} />}
            <span>{eintrag.kategorie === 'haustier' ? 'Haustier' : 'Pflanze'}</span>
          </span>
        </div>

        <dl className="detail-liste">
          <div className="detail-eintrag">
            <dt>Standort / Ort</dt>
            <dd>{eintrag.standort}</dd>
          </div>
          <div className="detail-eintrag">
            <dt>Aufgabe</dt>
            <dd>{eintrag.aufgabe}</dd>
          </div>
          <div className="detail-eintrag">
            <dt>Intervall</dt>
            <dd>{formatiereIntervallKurz(eintrag.intervall)}</dd>
          </div>
          <div className="detail-eintrag">
            <dt>Zuletzt versorgt am / von</dt>
            <dd className={statusKlasse}>
              {formatiereVergangen(eintrag.zuletztErledigtAm, jetzt)} (von {eintrag.zuletztErledigtVon})
            </dd>
          </div>
          <div className="detail-eintrag">
            <dt>Nächster Termin</dt>
            <dd className={statusKlasse}>{formatiereNaechstenTermin(status, jetzt)}</dd>
          </div>
        </dl>
      </div>

      {istAngemeldet && (
        <div className="detail-aktionen">
          <button type="button" className="detail-knopf-erledigt" onClick={onErledigt}>
            Jetzt als erledigt markieren
          </button>
          <button type="button" className="knopf-primaer" onClick={onBearbeiten}>
            Bearbeiten / Status korrigieren
          </button>
          <button
            type="button"
            className="detail-knopf-loeschen"
            onClick={() => setLoeschenOffen(true)}
          >
            Eintrag löschen
          </button>
        </div>
      )}

      {loeschenOffen && (
        <BestaetigungsDialog
          titel="Eintrag wirklich löschen?"
          beschreibung={`Möchtest du "${eintrag.name}" dauerhaft aus der Liste (${listenName}) entfernen?`}
          bestaetigenText="Ja, löschen"
          onBestaetigen={() => {
            setLoeschenOffen(false);
            onLoeschen();
          }}
          onAbbrechen={() => setLoeschenOffen(false)}
        />
      )}

      <ZurueckButton onClick={onZurueck} />
    </article>
  );
}
