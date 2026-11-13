import { useState } from 'react';
import type { Benutzer } from '../types/pflege';
import { ZurueckButton } from './ZurueckButton';
import './Anmeldung.css';

interface AnmeldungProps {
  benutzerListe: Benutzer[];
  onAnmelden: (benutzer: Benutzer) => void;
  onRegistrieren: (name: string, email: string, passwort: string) => { erfolg: boolean; fehler?: string };
  onZurueck: () => void;
}

/**
 * Anmelde- und Registrierungsseite gemaess Abgabe 1 inklusive Fehlerzustand
 * sowie Schnellauswahl der Demo-Konten zum Testen mehrerer Benutzer und Listen.
 */
export function Anmeldung({
  benutzerListe,
  onAnmelden,
  onRegistrieren,
  onZurueck,
}: AnmeldungProps) {
  const [modus, setModus] = useState<'anmelden' | 'registrieren'>('anmelden');
  const [nameOderEmail, setNameOderEmail] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');

  function modusWechseln(neu: 'anmelden' | 'registrieren') {
    setModus(neu);
    setFehler('');
    setPasswort('');
  }

  function beiAnmeldung(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const eingabe = nameOderEmail.trim().toLowerCase();
    const treffer = benutzerListe.find(
      (b) =>
        (b.email.toLowerCase() === eingabe || b.name.toLowerCase() === eingabe) &&
        b.passwort === passwort,
    );

    if (!treffer) {
      setFehler('Nutzername/E-Mail-Adresse oder Passwort ist falsch.');
      return;
    }

    setFehler('');
    onAnmelden(treffer);
  }

  function beiRegistrierung(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!regName.trim() || !regEmail.trim() || passwort.length < 6) {
      setFehler('Bitte gib Name, E-Mail-Adresse und ein Passwort mit mindestens 6 Zeichen ein.');
      return;
    }
    const ergebnis = onRegistrieren(regName.trim(), regEmail.trim(), passwort);
    if (!ergebnis.erfolg) {
      setFehler(ergebnis.fehler ?? 'Konto konnte nicht erstellt werden.');
    }
  }

  return (
    <section className="anmeldung-seite">
      <h1 className="seiten-titel">
        {modus === 'anmelden' ? 'Willkommen zurück' : 'Konto erstellen'}
      </h1>
      <p className="anmeldung-intro">
        {modus === 'anmelden'
          ? 'Melde dich für deinen Haushalt oder dein Team an.'
          : 'Erstelle dein Konto, um eigene Listen anzulegen oder per Code beizutreten.'}
      </p>

      <div className="modus-tabs" role="tablist" aria-label="Anmeldeart wählen">
        <button
          id="tab-anmelden"
          type="button"
          role="tab"
          aria-selected={modus === 'anmelden'}
          aria-controls="panel-anmelden"
          className={`modus-tab${modus === 'anmelden' ? ' modus-tab--aktiv' : ''}`}
          onClick={() => modusWechseln('anmelden')}
        >
          Anmelden
        </button>
        <button
          id="tab-registrieren"
          type="button"
          role="tab"
          aria-selected={modus === 'registrieren'}
          aria-controls="panel-registrieren"
          className={`modus-tab${modus === 'registrieren' ? ' modus-tab--aktiv' : ''}`}
          onClick={() => modusWechseln('registrieren')}
        >
          Konto erstellen
        </button>
      </div>

      {modus === 'anmelden' ? (
        <form
          id="panel-anmelden"
          role="tabpanel"
          aria-labelledby="tab-anmelden"
          className="formular-karte"
          onSubmit={beiAnmeldung}
          noValidate
        >
          <div className="feld-gruppe">
            <label className="feld-label" htmlFor="login-kennung">
              Nutzername oder E-Mail-Adresse
            </label>
            <input
              id="login-kennung"
              type="text"
              autoComplete="username"
              className={`feld-eingabe${fehler ? ' feld-eingabe--fehler' : ''}`}
              placeholder="max@wg-koblenz.de"
              value={nameOderEmail}
              onChange={(event) => setNameOderEmail(event.target.value)}
              aria-invalid={Boolean(fehler)}
              aria-describedby={fehler ? 'anmeldung-fehler' : undefined}
            />
          </div>

          <div className="feld-gruppe">
            <label className="feld-label" htmlFor="login-passwort">
              Passwort
            </label>
            <input
              id="login-passwort"
              type="password"
              autoComplete="current-password"
              className={`feld-eingabe${fehler ? ' feld-eingabe--fehler' : ''}`}
              placeholder="Passwort eingeben"
              value={passwort}
              onChange={(event) => setPasswort(event.target.value)}
              aria-invalid={Boolean(fehler)}
              aria-describedby={fehler ? 'anmeldung-fehler' : undefined}
            />
          </div>

          {fehler && (
            <div id="anmeldung-fehler" className="anmeldung-fehlerbox" role="alert">
              <strong>Fehler bei der Anmeldung:</strong>
              <span>{fehler}</span>
            </div>
          )}

          <div className="formular-aktionen">
            <button type="submit" className="knopf-primaer">
              Anmelden
            </button>
            <button type="button" className="knopf-sekundaer" onClick={onZurueck}>
              Abbrechen
            </button>
          </div>
        </form>
      ) : (
        <form
          id="panel-registrieren"
          role="tabpanel"
          aria-labelledby="tab-registrieren"
          className="formular-karte"
          onSubmit={beiRegistrierung}
          noValidate
        >
          <div className="feld-gruppe">
            <label className="feld-label" htmlFor="reg-name">
              Dein Name (wird in Listen angezeigt)
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              className="feld-eingabe"
              placeholder="z. B. Jonas"
              value={regName}
              onChange={(event) => setRegName(event.target.value)}
            />
          </div>

          <div className="feld-gruppe">
            <label className="feld-label" htmlFor="reg-email">
              E-Mail-Adresse
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              className="feld-eingabe"
              placeholder="jonas@beispiel.de"
              value={regEmail}
              onChange={(event) => setRegEmail(event.target.value)}
            />
          </div>

          <div className="feld-gruppe">
            <label className="feld-label" htmlFor="reg-passwort">
              Passwort (mindestens 6 Zeichen)
            </label>
            <input
              id="reg-passwort"
              type="password"
              autoComplete="new-password"
              className="feld-eingabe"
              placeholder="Passwort wählen"
              value={passwort}
              onChange={(event) => setPasswort(event.target.value)}
            />
          </div>

          {fehler && (
            <div className="anmeldung-fehlerbox" role="alert">
              <strong>Registrierung fehlgeschlagen:</strong>
              <span>{fehler}</span>
            </div>
          )}

          <div className="formular-aktionen">
            <button type="submit" className="knopf-primaer">
              Konto erstellen
            </button>
            <button type="button" className="knopf-sekundaer" onClick={onZurueck}>
              Abbrechen
            </button>
          </div>
        </form>
      )}

      <aside className="demo-zugaenge" aria-label="Testzugänge">
        <h2>Testzugänge (Passwort: Pflege123!)</h2>
        <p className="demo-zugaenge-hinweis">
          Max hat zwei Listen (mit Dropdown und Wischwechsel), Lisa hat eine Liste (ohne Dropdown).
        </p>
        <div className="demo-konto-liste">
          {benutzerListe.slice(0, 4).map((konto) => (
            <button
              key={konto.id}
              type="button"
              className="demo-konto-knopf"
              onClick={() => onAnmelden(konto)}
            >
              <span className="demo-konto-info">
                <strong>{konto.name}</strong>
                <span>{konto.email}</span>
              </span>
              <span className="demo-konto-aktion">Direkt anmelden</span>
            </button>
          ))}
        </div>
      </aside>

      <ZurueckButton onClick={onZurueck} />
    </section>
  );
}
