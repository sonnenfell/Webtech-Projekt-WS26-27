import { useState } from 'react';
import type { Benutzer } from '../types/pflege';
import { normalisiereCodeEingabe } from '../utils/codes';
import { ZurueckButton } from './ZurueckButton';

interface ListeBeitretenProps {
  benutzer: Benutzer;
  beispielCode?: string;
  onBeitreten: (code: string) => { erfolg: boolean; fehler?: string };
  onZurueck: () => void;
}

/**
 * Seite zum Beitreten einer bestehenden Liste per Zugangscode.
 * Fuegt den angemeldeten Benutzer automatisch mit Account-Name und E-Mail zur Liste hinzu.
 */
export function ListeBeitreten({
  benutzer,
  beispielCode,
  onBeitreten,
  onZurueck,
}: ListeBeitretenProps) {
  const [codeEingabe, setCodeEingabe] = useState('');
  const [fehler, setFehler] = useState('');

  function absenden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const bereinigt = normalisiereCodeEingabe(codeEingabe);
    if (!bereinigt) {
      setFehler('Bitte gib einen Zugangscode ein.');
      return;
    }

    const ergebnis = onBeitreten(bereinigt);
    if (!ergebnis.erfolg) {
      setFehler(ergebnis.fehler ?? 'Der Beitritt war nicht möglich.');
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
            onChange={(event) => {
              setCodeEingabe(event.target.value.toUpperCase());
              setFehler('');
            }}
            aria-invalid={Boolean(fehler)}
            aria-describedby={fehler ? 'beitritt-fehler' : undefined}
          />
        </div>

        {beispielCode && (
          <p className="sektion-erklaerung">
            Zum Ausprobieren steht für &bdquo;Urlaubsvertretung (Familie Weber)&ldquo; der Code{' '}
            <strong>{beispielCode}</strong> bereit.
          </p>
        )}

        {fehler && (
          <p id="beitritt-fehler" className="formular-fehlerbox" role="alert">
            {fehler}
          </p>
        )}

        <div className="formular-aktionen">
          <button type="submit" className="knopf-primaer">
            Liste beitreten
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
