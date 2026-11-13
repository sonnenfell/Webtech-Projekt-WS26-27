import { useState } from 'react';
import { ZurueckButton } from './ZurueckButton';

interface NeueListeProps {
  onErstellen: (name: string, beschreibung: string) => void;
  onZurueck: () => void;
}

/** Formular zum Anlegen einer neuen gemeinsamen Pflege-Liste ueber das Nutzermenue. */
export function NeueListe({ onErstellen, onZurueck }: NeueListeProps) {
  const [name, setName] = useState('');
  const [beschreibung, setBeschreibung] = useState('');
  const [fehler, setFehler] = useState('');

  function absenden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setFehler('Bitte gib einen Namen für die neue Liste ein.');
      return;
    }
    onErstellen(name.trim(), beschreibung.trim());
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
            onChange={(event) => {
              setName(event.target.value);
              setFehler('');
            }}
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
            placeholder="z. B. Pflanzen auf der Terrasse und Schildkröte"
            value={beschreibung}
            onChange={(event) => setBeschreibung(event.target.value)}
          />
        </div>

        {fehler && (
          <p className="formular-fehlerbox" role="alert">
            {fehler}
          </p>
        )}

        <div className="formular-aktionen">
          <button type="submit" className="knopf-primaer">
            Liste erstellen
          </button>
          <button type="button" className="knopf-sekundaer" onClick={onZurueck}>
            Abbrechen
          </button>
        </div>
      </form>

      <ZurueckButton onClick={onZurueck} />
    </section>
  );
}
