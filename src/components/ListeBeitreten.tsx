import { useState } from 'react';
import type { Benutzer } from '../types/pflege';
import { normalisiereCodeEingabe } from '../../shared/codes';
import { ZurueckButton } from './ZurueckButton';

interface ListeBeitretenProps {
  benutzer: Benutzer;
  speichert?: boolean;
  onBeitreten: (code: string) => Promise<void>;
  onZurueck: () => void;
}

/**
 * Seite zum Beitreten einer bestehenden Liste per Zugangscode.
 * Fügt den angemeldeten Benutzer automatisch mit Account-Name und E-Mail zur Liste hinzu.
 */
export function ListeBeitreten({
  benutzer,
  speichert = false,
  onBeitreten,
  onZurueck,
}: ListeBeitretenProps) {
  const [codeEingabe, setCodeEingabe] = useState('');
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);

  const beschaeftigt = speichert || sendet;

  async function absenden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const bereinigt = normalisiereCodeEingabe(codeEingabe);
    if (!bereinigt) {
      setFehler('Bitte gib einen Zugangscode ein.');
      return;
    }

    setFehler('');
    setSendet(true);
    try {
      await onBeitreten(bereinigt);
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Der Beitritt war nicht möglich.',
      );
    } finally {
      setSendet(false);
    }
  }

  return (
    <section className="formular-seite">
      <h1 className="seiten-titel">Einer Liste beitreten</h1>

      <form className="formular-karte" onSubmit={absenden} noValidate>
        <p className="sektion-erklaerung">
          Gib den Zugangscode einer bestehenden Liste ein. Du wirst dort automatisch als{' '}
          <strong>{benutzer.name}</strong> ({benutzer.email}) hinzugefügt.
        </p>

        <div className="feld-gruppe">
          <label className="feld-label" htmlFor="beitritt-code">
            Zugangscode
          </label>
          <input
            id="beitritt-code"
            type="text"
            className={`feld-eingabe${fehler ? ' feld-eingabe--fehler' : ''}`}
            required
            autoCapitalize="characters"
            placeholder="z. B. WEBER-24"
            value={codeEingabe}
            disabled={beschaeftigt}
            onChange={(event) => {
              setCodeEingabe(event.target.value.toUpperCase());
              setFehler('');
            }}
            aria-invalid={Boolean(fehler)}
            aria-describedby={fehler ? 'beitritt-fehler' : undefined}
          />
        </div>

        {fehler && (
          <p id="beitritt-fehler" className="formular-fehlerbox" role="alert">
            {fehler}
          </p>
        )}

        <div className="formular-aktionen">
          <button type="submit" className="knopf-primaer" disabled={beschaeftigt}>
            {beschaeftigt ? 'Tritt bei…' : 'Liste beitreten'}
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
