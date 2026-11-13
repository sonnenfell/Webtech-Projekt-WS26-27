import { useState } from 'react';
import type { IntervallConfig, IntervallTyp } from '../types/pflege';
import {
  ALLE_WOCHENTAGE,
  WOCHENTAGE_KURZ,
  formatiereIntervallKurz,
} from '../utils/intervall';
import { ChevronUntenIcon, PlusIcon } from './Icons';
import './IntervallAuswahl.css';

interface IntervallAuswahlProps {
  labelId?: string;
  wert: IntervallConfig;
  onChange: (neu: IntervallConfig) => void;
}

const MAX_UHRZEITEN = 5;

/**
 * Ausklappbares Intervall-Feld:
 * - Liste von 1 bis 5 Uhrzeiten (standardmaessig 1 Eintrag) + Button am Listenende
 * - Dropdown mit "Taeglich", "Woechentlich" und "Benutzerdefiniert"
 * - Bei "Benutzerdefiniert" erscheinen 7 Wochentags-Buttons (Mo..So), standardmaessig alle aktiv
 */
export function IntervallAuswahl({ labelId, wert, onChange }: IntervallAuswahlProps) {
  const [offen, setOffen] = useState(false);
  const [tagHinweis, setTagHinweis] = useState('');

  function uhrzeitAendern(index: number, neueZeit: string) {
    const aktualisiert = wert.uhrzeiten.map((z, i) => (i === index ? neueZeit : z));
    onChange({ ...wert, uhrzeiten: aktualisiert });
  }

  function uhrzeitHinzufuegen() {
    if (wert.uhrzeiten.length >= MAX_UHRZEITEN) return;
    const vorschlaege = ['08:00', '12:00', '18:00', '20:00', '22:00'];
    const naechste = vorschlaege.find((v) => !wert.uhrzeiten.includes(v)) ?? '18:00';
    onChange({ ...wert, uhrzeiten: [...wert.uhrzeiten, naechste] });
  }

  function uhrzeitEntfernen(index: number) {
    if (wert.uhrzeiten.length <= 1) return;
    onChange({
      ...wert,
      uhrzeiten: wert.uhrzeiten.filter((_, i) => i !== index),
    });
  }

  function typAendern(neuerTyp: IntervallTyp) {
    setTagHinweis('');
    if (neuerTyp === 'benutzerdefiniert') {
      // Standardmaessig alle 7 Wochentage aktivieren, falls noch keine eigene Auswahl existiert
      const tage = wert.wochentage.length > 0 ? wert.wochentage : [...ALLE_WOCHENTAGE];
      onChange({ ...wert, typ: neuerTyp, wochentage: tage });
      return;
    }
    onChange({ ...wert, typ: neuerTyp });
  }

  function wochentagUmschalten(tagIndex: number) {
    const aktiv = wert.wochentage.includes(tagIndex);
    if (aktiv) {
      if (wert.wochentage.length <= 1) {
        setTagHinweis('Mindestens ein Wochentag muss ausgewählt bleiben.');
        return;
      }
      setTagHinweis('');
      onChange({
        ...wert,
        wochentage: wert.wochentage.filter((t) => t !== tagIndex),
      });
    } else {
      setTagHinweis('');
      onChange({
        ...wert,
        wochentage: [...wert.wochentage, tagIndex].sort((a, b) => a - b),
      });
    }
  }

  return (
    <div className="intervall-feld">
      <button
        id="intervall-ausklappen"
        type="button"
        className="intervall-ausloeser"
        aria-labelledby={labelId ? `${labelId} intervall-ausklappen-text` : undefined}
        aria-expanded={offen}
        aria-controls="intervall-untermenue"
        onClick={() => setOffen((vorher) => !vorher)}
      >
        <span id="intervall-ausklappen-text" className="intervall-ausloeser-text">
          {formatiereIntervallKurz(wert)}
        </span>
        <span className={`intervall-chevron${offen ? ' intervall-chevron--offen' : ''}`}>
          <ChevronUntenIcon size={18} />
        </span>
      </button>

      {offen && (
        <div id="intervall-untermenue" className="intervall-untermenue">
          <p className="intervall-untertitel">Uhrzeiten (maximal 5)</p>
          <div className="uhrzeiten-liste">
            {wert.uhrzeiten.map((zeit, index) => (
              <div key={index} className="uhrzeit-zeile">
                <input
                  type="time"
                  className="uhrzeit-eingabe"
                  value={zeit}
                  required
                  aria-label={`Uhrzeit ${index + 1}`}
                  onChange={(event) => uhrzeitAendern(index, event.target.value)}
                />
                {wert.uhrzeiten.length > 1 && (
                  <button
                    type="button"
                    className="uhrzeit-entfernen"
                    aria-label={`Uhrzeit ${index + 1} (${zeit} Uhr) entfernen`}
                    onClick={() => uhrzeitEntfernen(index)}
                  >
                    Entfernen
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            className="uhrzeit-hinzufuegen"
            onClick={uhrzeitHinzufuegen}
            disabled={wert.uhrzeiten.length >= MAX_UHRZEITEN}
          >
            <PlusIcon size={16} />
            <span>
              {wert.uhrzeiten.length >= MAX_UHRZEITEN
                ? 'Maximal 5 Uhrzeiten erreicht'
                : 'Uhrzeit hinzufügen'}
            </span>
          </button>

          <div className="intervall-typ-bereich">
            <label htmlFor="intervall-haeufigkeit">Wiederholung</label>
            <select
              id="intervall-haeufigkeit"
              className="intervall-select"
              value={wert.typ}
              onChange={(event) => typAendern(event.target.value as IntervallTyp)}
            >
              <option value="taeglich">Täglich</option>
              <option value="woechentlich">Wöchentlich</option>
              <option value="benutzerdefiniert">Benutzerdefiniert</option>
            </select>

            {wert.typ === 'benutzerdefiniert' && (
              <fieldset className="wochentage-fieldset">
                <legend>Aktive Wochentage</legend>
                <div className="wochentage-leiste">
                  {WOCHENTAGE_KURZ.map((kuerzel, tagIndex) => {
                    const aktiv = wert.wochentage.includes(tagIndex);
                    return (
                      <button
                        key={kuerzel}
                        type="button"
                        aria-pressed={aktiv}
                        className={`wochentag-knopf${aktiv ? ' wochentag-knopf--aktiv' : ''}`}
                        onClick={() => wochentagUmschalten(tagIndex)}
                      >
                        {kuerzel}
                      </button>
                    );
                  })}
                </div>
                {tagHinweis && (
                  <p className="intervall-hinweis" role="status">
                    {tagHinweis}
                  </p>
                )}
              </fieldset>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
