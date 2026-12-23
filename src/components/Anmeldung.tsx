import { useRef, useState } from 'react';
import styles from './Anmeldung.module.css';

interface AnmeldungProps {
  /** Steuert anhand von GET /api/config (SEED_DEMO), ob Demo-Schnellzugänge angezeigt werden. */
  demoAktiv?: boolean;
  onAnmelden: (kennung: string, passwort: string) => Promise<void>;
  onRegistrieren: (name: string, email: string, passwort: string) => Promise<void>;
}

const DEMO_KONTEN = [
  { name: 'Max', email: 'max@wg-koblenz.de' },
  { name: 'Lisa', email: 'lisa@wg-koblenz.de' },
  { name: 'Tom', email: 'tom@buero-koblenz.de' },
  { name: 'Petra', email: 'petra@nachbarschaft.de' },
] as const;

const DEMO_PASSWORT = 'Pflege123!';

/**
 * Anmelde- und Registrierungsseite mit echter Backend-Authentifizierung
 * sowie optionaler Schnellauswahl der Demo-Testzugänge (nur bei aktivem SEED_DEMO).
 */
export function Anmeldung({ demoAktiv = false, onAnmelden, onRegistrieren }: AnmeldungProps) {
  const [modus, setModus] = useState<'anmelden' | 'registrieren'>('anmelden');
  const [nameOderEmail, setNameOderEmail] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);

  const anmeldenTabRef = useRef<HTMLButtonElement>(null);
  const registrierenTabRef = useRef<HTMLButtonElement>(null);

  function modusWechseln(neu: 'anmelden' | 'registrieren') {
    setModus(neu);
    setFehler('');
    setPasswort('');
  }

  function beiTabTaste(event: React.KeyboardEvent<HTMLDivElement>) {
    if (laedt) return;

    let ziel: 'anmelden' | 'registrieren' | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      ziel = modus === 'anmelden' ? 'registrieren' : 'anmelden';
    } else if (event.key === 'Home') {
      ziel = 'anmelden';
    } else if (event.key === 'End') {
      ziel = 'registrieren';
    }

    if (!ziel) return;
    event.preventDefault();
    modusWechseln(ziel);
    if (ziel === 'anmelden') {
      anmeldenTabRef.current?.focus();
    } else {
      registrierenTabRef.current?.focus();
    }
  }

  async function fuehreAnmeldungAus(kennung: string, pw: string) {
    setFehler('');
    setLaedt(true);
    try {
      await onAnmelden(kennung, pw);
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Nutzername/E-Mail-Adresse oder Passwort ist falsch.',
      );
    } finally {
      setLaedt(false);
    }
  }

  async function beiAnmeldung(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const eingabe = nameOderEmail.trim();
    if (!eingabe || !passwort) {
      setFehler('Bitte gib Nutzername/E-Mail-Adresse und Passwort ein.');
      return;
    }
    await fuehreAnmeldungAus(eingabe, passwort);
  }

  async function beiRegistrierung(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!regName.trim() || !regEmail.trim() || passwort.length < 6) {
      setFehler('Bitte gib Name, E-Mail-Adresse und ein Passwort mit mindestens 6 Zeichen ein.');
      return;
    }

    setFehler('');
    setLaedt(true);
    try {
      await onRegistrieren(regName.trim(), regEmail.trim(), passwort);
    } catch (err) {
      setFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Konto konnte nicht erstellt werden.',
      );
    } finally {
      setLaedt(false);
    }
  }

  return (
    <section className={styles.seite}>
      <h1 className="seiten-titel">
        {modus === 'anmelden' ? 'Willkommen zurück' : 'Konto erstellen'}
      </h1>
      <p className={styles.intro}>
        {modus === 'anmelden'
          ? 'Melde dich an, um deine gemeinsamen Pflege-Listen zu öffnen und Aufgaben abzuhaken.'
          : 'Erstelle dein Konto, um eigene Listen anzulegen oder per Zugangscode beizutreten.'}
      </p>

      <div
        className={styles.modusTabs}
        role="tablist"
        aria-label="Anmeldeart wählen"
        onKeyDown={beiTabTaste}
      >
        <button
          ref={anmeldenTabRef}
          id="tab-anmelden"
          type="button"
          role="tab"
          aria-selected={modus === 'anmelden'}
          aria-controls="panel-anmelden"
          tabIndex={modus === 'anmelden' ? 0 : -1}
          className={`${styles.modusTab}${modus === 'anmelden' ? ` ${styles.modusTabAktiv}` : ''}`}
          onClick={() => modusWechseln('anmelden')}
          disabled={laedt}
        >
          Anmelden
        </button>
        <button
          ref={registrierenTabRef}
          id="tab-registrieren"
          type="button"
          role="tab"
          aria-selected={modus === 'registrieren'}
          aria-controls="panel-registrieren"
          tabIndex={modus === 'registrieren' ? 0 : -1}
          className={`${styles.modusTab}${modus === 'registrieren' ? ` ${styles.modusTabAktiv}` : ''}`}
          onClick={() => modusWechseln('registrieren')}
          disabled={laedt}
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
              disabled={laedt}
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
              disabled={laedt}
              aria-invalid={Boolean(fehler)}
              aria-describedby={fehler ? 'anmeldung-fehler' : undefined}
            />
          </div>

          {fehler && (
            <div id="anmeldung-fehler" className={styles.fehlerbox} role="alert">
              <strong>Fehler bei der Anmeldung:</strong>
              <span>{fehler}</span>
            </div>
          )}

          <div className="formular-aktionen">
            <button type="submit" className="knopf-primaer" disabled={laedt}>
              {laedt ? 'Wird angemeldet…' : 'Anmelden'}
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
              className={`feld-eingabe${fehler ? ' feld-eingabe--fehler' : ''}`}
              placeholder="z. B. Jonas"
              value={regName}
              onChange={(event) => setRegName(event.target.value)}
              disabled={laedt}
              aria-invalid={Boolean(fehler)}
              aria-describedby={fehler ? 'registrierung-fehler' : undefined}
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
              className={`feld-eingabe${fehler ? ' feld-eingabe--fehler' : ''}`}
              placeholder="jonas@beispiel.de"
              value={regEmail}
              onChange={(event) => setRegEmail(event.target.value)}
              disabled={laedt}
              aria-invalid={Boolean(fehler)}
              aria-describedby={fehler ? 'registrierung-fehler' : undefined}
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
              className={`feld-eingabe${fehler ? ' feld-eingabe--fehler' : ''}`}
              placeholder="Passwort wählen"
              value={passwort}
              onChange={(event) => setPasswort(event.target.value)}
              disabled={laedt}
              aria-invalid={Boolean(fehler)}
              aria-describedby={fehler ? 'registrierung-fehler' : undefined}
            />
          </div>

          {fehler && (
            <div id="registrierung-fehler" className={styles.fehlerbox} role="alert">
              <strong>Registrierung fehlgeschlagen:</strong>
              <span>{fehler}</span>
            </div>
          )}

          <div className="formular-aktionen">
            <button type="submit" className="knopf-primaer" disabled={laedt}>
              {laedt ? 'Wird erstellt…' : 'Konto erstellen'}
            </button>
          </div>
        </form>
      )}

      {demoAktiv && (
        <aside className={styles.demoZugaenge} aria-label="Testzugänge">
          <h2>Testzugänge (Passwort: Pflege123!)</h2>
          <p className={styles.demoHinweis}>
            Max hat zwei Listen (mit Dropdown und Wischwechsel), Lisa hat eine Liste (ohne Dropdown).
          </p>
          <div className={styles.demoKontoListe}>
            {DEMO_KONTEN.map((konto) => (
              <button
                key={konto.email}
                type="button"
                className={styles.demoKontoKnopf}
                disabled={laedt}
                onClick={() => {
                  void fuehreAnmeldungAus(konto.email, DEMO_PASSWORT);
                }}
              >
                <span className={styles.demoKontoInfo}>
                  <strong>{konto.name}</strong>
                  <span>{konto.email}</span>
                </span>
                <span className={styles.demoKontoAktion}>Direkt anmelden</span>
              </button>
            ))}
          </div>
        </aside>
      )}
    </section>
  );
}
