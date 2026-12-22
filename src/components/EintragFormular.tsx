import { useEffect, useRef, useState } from 'react';
import { loeseFotoUrlAuf } from '../api/client';
import type { EintragSpeicherEingabe } from '../hooks/usePflegeDaten';
import type { Benutzer, IntervallConfig, Kategorie, PflegeEintrag } from '../types/pflege';
import { verarbeiteFotoDatei } from '../utils/bild';
import { ALLE_WOCHENTAGE, normalisiereUhrzeiten, zuDeutschemWochentag } from '../../shared/intervall';
import { BlattIcon, KameraIcon, PfoteIcon } from './Icons';
import { IntervallAuswahl } from './IntervallAuswahl';
import { ZurueckButton } from './ZurueckButton';
import styles from './EintragFormular.module.css';

interface EintragFormularProps {
  neu: boolean;
  eintrag?: PflegeEintrag;
  aktuellerBenutzer: Benutzer;
  mitgliederNamen: string[];
  speichert?: boolean;
  onSpeichern: (daten: EintragSpeicherEingabe) => Promise<void>;
  onAbbrechen: () => void;
}

/** Formatiert einen ISO-Zeitstempel in das lokale Format "YYYY-MM-DDTHH:MM" für datetime-local-Inputs. */
function zuDatetimeLocalWert(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Formular zum Anlegen oder Bearbeiten eines Pflege-Eintrags.
 * Enthält getrennte Felder für "Aufgabe" und ausklappbares "Intervall"
 * sowie die manuelle Korrektur von "Zuletzt erledigt am / von" im Bearbeitungsmodus.
 */
export function EintragFormular({
  neu,
  eintrag,
  aktuellerBenutzer,
  mitgliederNamen,
  speichert = false,
  onSpeichern,
  onAbbrechen,
}: EintragFormularProps) {
  const [name, setName] = useState(eintrag?.name ?? '');
  const [kategorie, setKategorie] = useState<Kategorie>(eintrag?.kategorie ?? 'haustier');
  const [standort, setStandort] = useState(eintrag?.standort ?? '');
  const [aufgabe, setAufgabe] = useState(eintrag?.aufgabe ?? '');
  const [intervall, setIntervall] = useState<IntervallConfig>(
    () =>
      eintrag?.intervall ?? {
        typ: 'taeglich',
        uhrzeiten: ['09:00'],
        wochentage: [...ALLE_WOCHENTAGE],
        woechentag: zuDeutschemWochentag(new Date()),
      },
  );
  const [foto, setFoto] = useState<string | undefined>(eintrag?.foto);
  const [fotoDatei, setFotoDatei] = useState<Blob | null>(null);
  const [vorschauUrl, setVorschauUrl] = useState<string | undefined>(undefined);
  const [fotoName, setFotoName] = useState(
    eintrag?.foto ? 'Aktuelles Standortfoto' : 'Keine Datei ausgewählt',
  );
  const fotoInputRef = useRef<HTMLInputElement>(null);
  const [initialesZuletztLokal] = useState(() =>
    zuDatetimeLocalWert(eintrag?.zuletztErledigtAm ?? new Date().toISOString()),
  );
  const [zuletztLokal, setZuletztLokal] = useState(initialesZuletztLokal);
  const [zuletztVon, setZuletztVon] = useState(
    eintrag?.zuletztErledigtVon ?? aktuellerBenutzer.name,
  );
  const [fehler, setFehler] = useState('');
  const [fehlerTyp, setFehlerTyp] = useState<'pflichtfelder' | 'datum' | 'foto' | 'server' | null>(
    null,
  );
  const [sendet, setSendet] = useState(false);

  const beschaeftigt = speichert || sendet;

  useEffect(() => {
    return () => {
      if (vorschauUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(vorschauUrl);
      }
    };
  }, [vorschauUrl]);

  async function beiFotoAuswahl(event: React.ChangeEvent<HTMLInputElement>) {
    const datei = event.target.files?.[0];
    if (!datei) return;
    setFehler('');
    setFehlerTyp(null);
    try {
      const blob = await verarbeiteFotoDatei(datei);
      setFotoDatei(blob);
      setFoto(undefined);
      setFotoName(datei.name);
      if (typeof URL.createObjectURL === 'function') {
        setVorschauUrl(URL.createObjectURL(blob));
      }
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Foto konnte nicht geladen werden.');
      setFehlerTyp('foto');
    }
  }

  async function absenden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !standort.trim() || !aufgabe.trim()) {
      setFehler('Bitte fülle Bezeichnung, Standort und Aufgabe aus.');
      setFehlerTyp('pflichtfelder');
      return;
    }

    const saubereUhrzeiten = normalisiereUhrzeiten(intervall.uhrzeiten);
    const sauberesIntervall: IntervallConfig = {
      ...intervall,
      uhrzeiten: saubereUhrzeiten,
      wochentage:
        intervall.wochentage.length > 0 ? intervall.wochentage : [...ALLE_WOCHENTAGE],
    };

    const payload: EintragSpeicherEingabe = {
      id: eintrag?.id,
      name: name.trim(),
      kategorie,
      standort: standort.trim(),
      aufgabe: aufgabe.trim(),
      intervall: sauberesIntervall,
      foto: fotoDatei ? undefined : neu ? foto : (foto ?? null),
      ...(fotoDatei ? { fotoDatei } : {}),
    };

    if (!neu) {
      const korrigiertesDatum = zuletztLokal ? new Date(zuletztLokal) : new Date();
      if (Number.isNaN(korrigiertesDatum.getTime())) {
        setFehler('Bitte gib ein gültiges Datum für die letzte Erledigung an.');
        setFehlerTyp('datum');
        return;
      }
      payload.zuletztErledigtAm = korrigiertesDatum.toISOString();
      payload.zuletztErledigtVon = zuletztVon.trim() || aktuellerBenutzer.name;
      // abgedecktBis nur zurücksetzen, wenn der Erledigungszeitpunkt tatsächlich geändert wurde;
      // bei unverändertem Zeitstempel eine bestehende Vorab-Abdeckung explizit beibehalten
      if (zuletztLokal !== initialesZuletztLokal) {
        payload.abgedecktBis = null;
      } else {
        payload.abgedecktBis = eintrag?.abgedecktBis ?? null;
      }
    }

    setFehler('');
    setFehlerTyp(null);
    setSendet(true);
    try {
      await onSpeichern(payload);
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Der Eintrag konnte nicht gespeichert werden.',
      );
      setFehlerTyp('server');
    } finally {
      setSendet(false);
    }
  }

  const bekanntePersonen = Array.from(
    new Set([aktuellerBenutzer.name, ...mitgliederNamen, zuletztVon].filter(Boolean)),
  );
  const angezeigtesFoto = vorschauUrl ?? loeseFotoUrlAuf(foto);
  const nameUngueltig = (fehlerTyp === 'pflichtfelder' && !name.trim()) || fehlerTyp === 'server';
  const standortUngueltig =
    (fehlerTyp === 'pflichtfelder' && !standort.trim()) || fehlerTyp === 'server';
  const aufgabeUngueltig =
    (fehlerTyp === 'pflichtfelder' && !aufgabe.trim()) || fehlerTyp === 'server';
  const fotoUngueltig = fehlerTyp === 'foto';
  const datumUngueltig =
    fehlerTyp === 'datum' &&
    !neu &&
    Boolean(zuletztLokal) &&
    Number.isNaN(new Date(zuletztLokal).getTime());

  return (
    <section className="formular-seite">
      <h1 className="seiten-titel">{neu ? 'Neuer Eintrag' : 'Eintrag bearbeiten'}</h1>

      <form className="formular-karte" onSubmit={absenden} noValidate>
        <div className="feld-gruppe">
          <label className="feld-label" htmlFor="eintrag-name">
            Bezeichnung (Name)
          </label>
          <input
            id="eintrag-name"
            type="text"
            className={`feld-eingabe${nameUngueltig ? ' feld-eingabe--fehler' : ''}`}
            required
            disabled={beschaeftigt}
            placeholder="z. B. Katze Minka oder Monstera"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={nameUngueltig}
            aria-describedby={nameUngueltig ? 'eintrag-fehler' : undefined}
          />
        </div>

        <div className="feld-gruppe">
          <span className="feld-label" id="kategorie-label">
            Kategorie (Auswahl)
          </span>
          <div className={styles.kategorieAuswahl} role="group" aria-labelledby="kategorie-label">
            <button
              type="button"
              disabled={beschaeftigt}
              className={`${styles.kategorieKnopf}${kategorie === 'haustier' ? ` ${styles.kategorieKnopfAktiv}` : ''}`}
              aria-pressed={kategorie === 'haustier'}
              onClick={() => setKategorie('haustier')}
            >
              <PfoteIcon size={17} />
              <span>Haustier</span>
            </button>
            <button
              type="button"
              disabled={beschaeftigt}
              className={`${styles.kategorieKnopf}${kategorie === 'pflanze' ? ` ${styles.kategorieKnopfAktiv}` : ''}`}
              aria-pressed={kategorie === 'pflanze'}
              onClick={() => setKategorie('pflanze')}
            >
              <BlattIcon size={17} />
              <span>Pflanze</span>
            </button>
          </div>
        </div>

        <div className="feld-gruppe">
          <label className="feld-label" htmlFor="eintrag-standort">
            Standort / Raum (Textbeschreibung)
          </label>
          <input
            id="eintrag-standort"
            type="text"
            className={`feld-eingabe${standortUngueltig ? ' feld-eingabe--fehler' : ''}`}
            required
            disabled={beschaeftigt}
            placeholder="z. B. Küche am Fenster"
            value={standort}
            onChange={(event) => setStandort(event.target.value)}
            aria-invalid={standortUngueltig}
            aria-describedby={standortUngueltig ? 'eintrag-fehler' : undefined}
          />
        </div>

        <div className="feld-gruppe">
          <span className="feld-label">Foto vom Standort (optional)</span>
          <div className={styles.fotoUploadBox}>
            <div className={styles.fotoUploadSteuerung}>
              <label className={styles.fotoAuswahlKnopf} htmlFor="eintrag-foto">
                <KameraIcon size={18} />
                <span>Foto wählen...</span>
                <input
                  ref={fotoInputRef}
                  id="eintrag-foto"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="visuell-versteckt"
                  disabled={beschaeftigt}
                  onChange={beiFotoAuswahl}
                  aria-invalid={fotoUngueltig}
                  aria-describedby={fotoUngueltig ? 'eintrag-fehler' : undefined}
                />
              </label>
              <span className={styles.fotoDateiname}>{fotoName}</span>
            </div>

            {angezeigtesFoto && (
              <div className={styles.fotoVorschauWrap}>
                <img
                  src={angezeigtesFoto}
                  alt={`Vorschau für ${name || 'Eintrag'}`}
                  className={styles.fotoVorschauBild}
                  width={640}
                  height={360}
                />
                <button
                  type="button"
                  className={styles.fotoEntfernenKnopf}
                  disabled={beschaeftigt}
                  onClick={() => {
                    setFotoDatei(null);
                    setVorschauUrl(undefined);
                    setFoto(undefined);
                    setFotoName('Keine Datei ausgewählt');
                    if (fotoInputRef.current) {
                      fotoInputRef.current.value = '';
                    }
                  }}
                >
                  Foto entfernen
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="feld-gruppe">
          <label className="feld-label" htmlFor="eintrag-aufgabe">
            Aufgabe
          </label>
          <input
            id="eintrag-aufgabe"
            type="text"
            className={`feld-eingabe${aufgabeUngueltig ? ' feld-eingabe--fehler' : ''}`}
            required
            disabled={beschaeftigt}
            placeholder="z. B. 500 ml gießen oder füttern"
            value={aufgabe}
            onChange={(event) => setAufgabe(event.target.value)}
            aria-invalid={aufgabeUngueltig}
            aria-describedby={aufgabeUngueltig ? 'eintrag-fehler' : undefined}
          />
        </div>

        <div className="feld-gruppe">
          <span className="feld-label" id="intervall-label">
            Intervall
          </span>
          <IntervallAuswahl
            labelId="intervall-label"
            wert={intervall}
            disabled={beschaeftigt}
            onChange={setIntervall}
          />
        </div>

        {!neu && (
          <div className="feld-gruppe">
            <span className="feld-label">Zuletzt erledigt am / von (Status-Korrektur)</span>
            <div className={styles.statusKorrekturGrid}>
              <div>
                <label className="visuell-versteckt" htmlFor="zuletzt-zeit">
                  Zeitpunkt der letzten Erledigung
                </label>
                <input
                  id="zuletzt-zeit"
                  type="datetime-local"
                  className={`feld-eingabe${datumUngueltig ? ' feld-eingabe--fehler' : ''}`}
                  disabled={beschaeftigt}
                  value={zuletztLokal}
                  onChange={(event) => setZuletztLokal(event.target.value)}
                  aria-invalid={datumUngueltig}
                  aria-describedby={datumUngueltig ? 'eintrag-fehler' : undefined}
                />
              </div>
              <div>
                <label className="visuell-versteckt" htmlFor="zuletzt-person">
                  Erledigt von
                </label>
                <select
                  id="zuletzt-person"
                  className="feld-auswahl"
                  disabled={beschaeftigt}
                  value={zuletztVon}
                  onChange={(event) => setZuletztVon(event.target.value)}
                >
                  {bekanntePersonen.map((person) => (
                    <option key={person} value={person}>
                      {person}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {fehler && (
          <p id="eintrag-fehler" className="formular-fehlerbox" role="alert">
            {fehler}
          </p>
        )}

        <div className="formular-aktionen">
          <button type="submit" className="knopf-primaer" disabled={beschaeftigt}>
            {beschaeftigt ? 'Wird gespeichert…' : 'Speichern'}
          </button>
          <button
            type="button"
            className="knopf-sekundaer"
            onClick={onAbbrechen}
            disabled={beschaeftigt}
          >
            Abbrechen
          </button>
        </div>
      </form>

      <ZurueckButton onClick={onAbbrechen} />
    </section>
  );
}
