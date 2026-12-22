import { useState } from 'react';
import type { IntervallConfig, IntervallTyp } from '../types/pflege';
import {
  ALLE_WOCHENTAGE,
  WOCHENTAGE_KURZ,
  formatiereIntervallKurz,
} from '../../shared/intervall';
import { ChevronUntenIcon, PlusIcon } from './Icons';
import styles from './IntervallAuswahl.module.css';

interface IntervallAuswahlProps {
  labelId?: string;
  wert: IntervallConfig;
  disabled?: boolean;
  onChange: (neu: IntervallConfig) => void;
}

interface UhrzeitZeile {
  id: string;
  wert: string;
}

const MAX_UHRZEITEN = 5;
let naechsteZeilenNummer = 1;

function neueZeilenId(): string {
  const id = `uhrzeit-${naechsteZeilenNummer}`;
  naechsteZeilenNummer += 1;
  return id;
}

function initialisiereZeilen(uhrzeiten: string[]): UhrzeitZeile[] {
  const basis = uhrzeiten.length > 0 ? uhrzeiten : ['09:00'];
  return basis.map((zeit) => ({ id: neueZeilenId(), wert: zeit }));
}

/**
 * Ausklappbares Intervall-Feld:
 * - Liste von 1 bis 5 Uhrzeiten (mit stabilen Zeilen-IDs gegen State-Sprünge beim Entfernen)
 * - Synchronisiert externe Prop-Änderungen an `wert.uhrzeiten` während des Renderns
 * - Dropdown mit "Täglich", "Wöchentlich" und "Benutzerdefiniert"
 * - Bei "Benutzerdefiniert" erscheinen 7 Wochentags-Buttons (Mo..So), standardmäßig alle aktiv
 */
export function IntervallAuswahl({
  labelId,
  wert,
  disabled = false,
  onChange,
}: IntervallAuswahlProps) {
  const [offen, setOffen] = useState(false);
  const [tagHinweis, setTagHinweis] = useState('');
  const [zeilen, setZeilen] = useState<UhrzeitZeile[]>(() =>
    initialisiereZeilen(wert.uhrzeiten),
  );
  const propUhrzeitenSchluessel = wert.uhrzeiten.join('|');
  const [letzterPropSchluessel, setLetzterPropSchluessel] = useState(propUhrzeitenSchluessel);

  if (propUhrzeitenSchluessel !== letzterPropSchluessel) {
    setLetzterPropSchluessel(propUhrzeitenSchluessel);
    const internerSchluessel = zeilen.map((z) => z.wert).join('|');
    if (internerSchluessel !== propUhrzeitenSchluessel) {
      setZeilen(initialisiereZeilen(wert.uhrzeiten));
    }
  }

  function uhrzeitAendern(zeilenId: string, neueZeit: string) {
    const aktualisiert = zeilen.map((z) =>
      z.id === zeilenId ? { ...z, wert: neueZeit } : z,
    );
    setZeilen(aktualisiert);
    onChange({ ...wert, uhrzeiten: aktualisiert.map((z) => z.wert) });
  }

  function uhrzeitHinzufuegen() {
    if (zeilen.length >= MAX_UHRZEITEN) return;
    const vorhandene = zeilen.map((z) => z.wert);
    const vorschlaege = ['08:00', '12:00', '18:00', '20:00', '22:00'];
    const naechste = vorschlaege.find((v) => !vorhandene.includes(v)) ?? '18:00';
    const aktualisiert = [...zeilen, { id: neueZeilenId(), wert: naechste }];
    setZeilen(aktualisiert);
    onChange({ ...wert, uhrzeiten: aktualisiert.map((z) => z.wert) });
  }

  function uhrzeitEntfernen(zeilenId: string) {
    if (zeilen.length <= 1) return;
    const aktualisiert = zeilen.filter((z) => z.id !== zeilenId);
    setZeilen(aktualisiert);
    onChange({
      ...wert,
      uhrzeiten: aktualisiert.map((z) => z.wert),
    });
  }

  function typAendern(neuerTyp: IntervallTyp) {
    setTagHinweis('');
    if (neuerTyp === 'benutzerdefiniert') {
      // Standardmäßig alle 7 Wochentage aktivieren, falls noch keine eigene Auswahl existiert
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
    <div className={styles.feld}>
      <button
        id="intervall-ausklappen"
        type="button"
        className={styles.ausloeser}
        disabled={disabled}
        aria-labelledby={labelId ? `${labelId} intervall-ausklappen-text` : undefined}
        aria-expanded={offen}
        aria-controls="intervall-untermenue"
        onClick={() => setOffen((vorher) => !vorher)}
      >
        <span id="intervall-ausklappen-text" className={styles.ausloeserText}>
          {formatiereIntervallKurz(wert)}
        </span>
        <span className={`${styles.chevron}${offen ? ` ${styles.chevronOffen}` : ''}`}>
          <ChevronUntenIcon size={18} />
        </span>
      </button>

      {offen && (
        <div id="intervall-untermenue" className={styles.untermenue}>
          <p className={styles.untertitel}>Uhrzeiten (maximal 5)</p>
          <div className={styles.uhrzeitenListe}>
            {zeilen.map((zeile, index) => (
              <div key={zeile.id} className={styles.uhrzeitZeile}>
                <input
                  type="time"
                  className={styles.uhrzeitEingabe}
                  value={zeile.wert}
                  required
                  disabled={disabled}
                  aria-label={`Uhrzeit ${index + 1}`}
                  onChange={(event) => uhrzeitAendern(zeile.id, event.target.value)}
                />
                {zeilen.length > 1 && (
                  <button
                    type="button"
                    className={styles.uhrzeitEntfernen}
                    disabled={disabled}
                    aria-label={`Uhrzeit ${index + 1} (${zeile.wert} Uhr) entfernen`}
                    onClick={() => uhrzeitEntfernen(zeile.id)}
                  >
                    Entfernen
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            className={styles.uhrzeitHinzufuegen}
            onClick={uhrzeitHinzufuegen}
            disabled={disabled || zeilen.length >= MAX_UHRZEITEN}
          >
            <PlusIcon size={16} />
            <span>
              {zeilen.length >= MAX_UHRZEITEN
                ? 'Maximal 5 Uhrzeiten erreicht'
                : 'Uhrzeit hinzufügen'}
            </span>
          </button>

          <div className={styles.typBereich}>
            <label htmlFor="intervall-haeufigkeit">Wiederholung</label>
            <select
              id="intervall-haeufigkeit"
              className={styles.select}
              value={wert.typ}
              disabled={disabled}
              onChange={(event) => typAendern(event.target.value as IntervallTyp)}
            >
              <option value="taeglich">Täglich</option>
              <option value="woechentlich">Wöchentlich</option>
              <option value="benutzerdefiniert">Benutzerdefiniert</option>
            </select>

            {wert.typ === 'benutzerdefiniert' && (
              <fieldset className={styles.wochentageFieldset}>
                <legend>Aktive Wochentage</legend>
                <div className={styles.wochentageLeiste}>
                  {WOCHENTAGE_KURZ.map((kuerzel, tagIndex) => {
                    const aktiv = wert.wochentage.includes(tagIndex);
                    return (
                      <button
                        key={kuerzel}
                        type="button"
                        disabled={disabled}
                        aria-pressed={aktiv}
                        className={`${styles.wochentagKnopf}${aktiv ? ` ${styles.wochentagKnopfAktiv}` : ''}`}
                        onClick={() => wochentagUmschalten(tagIndex)}
                      >
                        {kuerzel}
                      </button>
                    );
                  })}
                </div>
                <div role="status" aria-live="polite" aria-atomic="true">
                  {tagHinweis && <p className={styles.hinweis}>{tagHinweis}</p>}
                </div>
              </fieldset>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
