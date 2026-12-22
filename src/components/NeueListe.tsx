import { useState } from 'react';
import { ZurueckButton } from './ZurueckButton';

interface NeueListeProps {
  speichert?: boolean;
  onErstellen: (name: string, beschreibung: string) => Promise<void>;
  onZurueck: () => void;
}

/** Formular zum Anlegen einer neuen gemeinsamen Pflege-Liste über das Nutzermenü. */
export function NeueListe({ speichert = false, onErstellen, onZurueck }: NeueListeProps) {
  const [name, setName] = useState('');
  const [beschreibung, setBeschreibung] = useState('');
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);

  const beschaeftigt = speichert || sendet;

  async function absenden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setFehler('Bitte gib einen Namen für die neue Liste ein.');
      return;
    }
    setFehler('');
    setSendet(true);
    try {
      await onErstellen(name.trim(), beschreibung.trim());
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Die Liste konnte nicht erstellt werden.',
      );
    } finally {
      setSendet(false);
    }
  }

  return (
    <section className="formular-seite">
      <h1 className="seiten-titel">Neue Liste erstellen</h1>

      <form className="formular-karte" onSubmit={absenden} noValidate>
        <div className="feld-gruppe">
          <label className="feld-label" htmlFor="neue-liste-name">
            Listenname
          </label>
          <input
            id="neue-liste-name"
            type="text"
            className={`feld-eingabe${fehler ? ' feld-eingabe--fehler' : ''}`}
            required
            placeholder="z. B. Ferienhaus oder Gewächshaus"
            value={name}
            disabled={beschaeftigt}
            onChange={(event) => {
              setName(event.target.value);
              setFehler('');
            }}
            aria-invalid={Boolean(fehler)}
            aria-describedby={fehler ? 'neue-liste-fehler' : undefined}
          />
        </div>

        <div className="feld-gruppe">
          <label className="feld-label" htmlFor="neue-liste-beschreibung">
            Kurze Beschreibung (optional)
          </label>
          <input
            id="neue-liste-beschreibung"
            type="text"
            className="feld-eingabe"
            placeholder="z. B. Terrasse und Balkon"
            value={beschreibung}
            disabled={beschaeftigt}
            onChange={(event) => setBeschreibung(event.target.value)}
          />
        </div>

        {fehler && (
          <p id="neue-liste-fehler" className="formular-fehlerbox" role="alert">
            {fehler}
          </p>
        )}

        <div className="formular-aktionen">
          <button type="submit" className="knopf-primaer" disabled={beschaeftigt}>
            {beschaeftigt ? 'Wird erstellt…' : 'Liste erstellen'}
          </button>
          <button
            type="button"
            className="knopf-sekundaer"
            onClick={onZurueck}
            disabled={beschaeftigt}
          >
            Abbrechen
          </button>
        </div>
      </form>

      <ZurueckButton onClick={onZurueck} />
    </section>
  );
}
