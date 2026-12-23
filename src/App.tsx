import { useRef } from 'react';
import { Anmeldung } from './components/Anmeldung';
import { EintragFormular } from './components/EintragFormular';
import { Header } from './components/Header';
import { ListeBeitreten } from './components/ListeBeitreten';
import { ListenEinstellungen } from './components/ListenEinstellungen';
import { NeueListe } from './components/NeueListe';
import { PflegeDetail } from './components/PflegeDetail';
import { Startseite } from './components/Startseite';
import { ZurueckButton } from './components/ZurueckButton';
import { useHashRoute } from './hooks/useHashRoute';
import { usePflegeDaten } from './hooks/usePflegeDaten';
import styles from './App.module.css';

/**
 * Zentrale Anwendungskomponente für PflegeRunde.
 * Verbindet Lade- und Fehlerzustände, Anmeldung, Routing und die einzelnen Ansichten.
 */
export function App() {
  const daten = usePflegeDaten();
  const { route, navigiere, geheZurueck } = useHashRoute(daten.meldungenZuruecksetzen);
  const hauptinhaltRef = useRef<HTMLElement>(null);

  function beiListeWaehlen(listeId: string) {
    daten.listeWaehlen(listeId);
    if (route.typ !== 'start') {
      navigiere('/');
    }
  }

  function inhaltRendern() {
    if (daten.laedt) {
      return (
        <section className={styles.ladeKarte} role="status" aria-live="polite">
          <div className={styles.spinner} aria-hidden="true" />
          <p>Daten werden geladen…</p>
        </section>
      );
    }

    if (daten.ladeFehler) {
      return (
        <section className={styles.fehlerKarte} role="alert">
          <h1>Verbindung zum Server fehlgeschlagen</h1>
          <p>{daten.ladeFehler}</p>
          <button
            type="button"
            className="knopf-primaer"
            onClick={() => {
              void daten.erneutLaden();
            }}
          >
            Erneut versuchen
          </button>
        </section>
      );
    }

    if (!daten.aktiverBenutzer) {
      return (
        <Anmeldung
          demoAktiv={daten.demoAktiv}
          onAnmelden={async (kennung, passwort) => {
            await daten.benutzerAnmelden(kennung, passwort);
            navigiere('/', { meldungBehalten: true });
          }}
          onRegistrieren={async (name, email, passwort) => {
            await daten.benutzerRegistrieren(name, email, passwort);
            navigiere('/', { meldungBehalten: true });
          }}
        />
      );
    }

    const benutzer = daten.aktiverBenutzer;

    if (route.typ === 'start' || route.typ === 'anmelden') {
      if (!daten.aktiveListe) {
        return (
          <section className={styles.ohneListenKarte}>
            <h1>Noch keine Liste vorhanden</h1>
            <p>
              Du bist aktuell Mitglied in keiner Pflege-Liste. Erstelle eine neue Liste oder tritt
              einer bestehenden Liste mit einem Zugangscode bei.
            </p>
            <div className={styles.ohneListenAktionen}>
              <button
                type="button"
                className="knopf-primaer"
                onClick={() => navigiere('/liste/neu')}
              >
                Neue Liste erstellen
              </button>
              <button
                type="button"
                className="knopf-sekundaer"
                onClick={() => navigiere('/liste/beitreten')}
              >
                Einer Liste beitreten
              </button>
            </div>
          </section>
        );
      }

      return (
        <Startseite
          aktiveListe={daten.aktiveListe}
          verfuegbareListen={daten.listen}
          jetzt={daten.jetzt}
          speichert={daten.speichert}
          onListeWaehlen={beiListeWaehlen}
          onNeuerEintrag={() => navigiere('/eintraege/neu')}
          onEinstellungenOeffnen={() => navigiere('/liste/einstellungen')}
          onErledigt={(id) => {
            void daten.erledigtMarkieren(id);
          }}
        />
      );
    }

    if (route.typ === 'detail') {
      const treffer = daten.findeEintragMitListe(route.eintragId);
      if (!treffer) {
        return (
          <section className="formular-seite">
            <h1 className="seiten-titel">Eintrag nicht gefunden</h1>
            <p>Dieser Pflege-Eintrag existiert nicht mehr oder gehört zu einer anderen Liste.</p>
            <ZurueckButton onClick={() => geheZurueck('/')} />
          </section>
        );
      }
      return (
        <PflegeDetail
          eintrag={treffer.eintrag}
          listenName={treffer.liste.name}
          jetzt={daten.jetzt}
          speichert={daten.speichert}
          onBearbeiten={() =>
            navigiere(`/eintraege/${encodeURIComponent(treffer.eintrag.id)}/bearbeiten`)
          }
          onErledigt={() => daten.erledigtMarkieren(treffer.eintrag.id, treffer.liste.id)}
          onLoeschen={async () => {
            const geloescht = await daten.eintragLoeschen(treffer.eintrag.id, treffer.liste.id);
            if (geloescht) navigiere('/', { meldungBehalten: true });
          }}
          onZurueck={() => geheZurueck('/')}
        />
      );
    }

    if (route.typ === 'neueListe') {
      return (
        <NeueListe
          speichert={daten.speichert}
          onErstellen={async (name, beschreibung) => {
            await daten.neueListeErstellen(name, beschreibung);
            navigiere('/', { meldungBehalten: true });
          }}
          onZurueck={() => geheZurueck('/')}
        />
      );
    }

    if (route.typ === 'beitreten') {
      return (
        <ListeBeitreten
          benutzer={benutzer}
          speichert={daten.speichert}
          onBeitreten={async (code) => {
            await daten.listeBeitreten(code);
            navigiere('/', { meldungBehalten: true });
          }}
          onZurueck={() => geheZurueck('/')}
        />
      );
    }

    if (route.typ === 'neu' && daten.aktiveListe) {
      const mitgliederNamen = daten.aktiveListe.mitglieder.map((m) => m.name);
      return (
        <EintragFormular
          neu
          aktuellerBenutzer={benutzer}
          mitgliederNamen={mitgliederNamen}
          speichert={daten.speichert}
          onSpeichern={async (eingabe) => {
            await daten.eintragSpeichern(eingabe);
            navigiere('/', { meldungBehalten: true });
          }}
          onAbbrechen={() => geheZurueck('/')}
        />
      );
    }

    if (route.typ === 'bearbeiten') {
      const treffer = daten.findeEintragMitListe(route.eintragId);
      if (!treffer) {
        return (
          <section className="formular-seite">
            <h1 className="seiten-titel">Eintrag nicht gefunden</h1>
            <ZurueckButton onClick={() => geheZurueck('/')} />
          </section>
        );
      }
      const mitgliederNamen = treffer.liste.mitglieder.map((m) => m.name);
      return (
        <EintragFormular
          key={treffer.eintrag.id}
          neu={false}
          eintrag={treffer.eintrag}
          aktuellerBenutzer={benutzer}
          mitgliederNamen={mitgliederNamen}
          speichert={daten.speichert}
          onSpeichern={async (eingabe) => {
            const aktualisiert = await daten.eintragSpeichern(eingabe, treffer.liste.id);
            navigiere(`/eintraege/${encodeURIComponent(aktualisiert.id)}`, {
              meldungBehalten: true,
            });
          }}
          onAbbrechen={() =>
            geheZurueck(`/eintraege/${encodeURIComponent(treffer.eintrag.id)}`)
          }
        />
      );
    }

    if (route.typ === 'einstellungen' && daten.aktiveListe) {
      const listeId = daten.aktiveListe.id;
      return (
        <ListenEinstellungen
          key={listeId}
          liste={daten.aktiveListe}
          aktuellerBenutzer={benutzer}
          speichert={daten.speichert}
          onNameSpeichern={(neuerName) => daten.listenNameSpeichern(listeId, neuerName)}
          onMitgliedRolleAendern={(userId, rolle) =>
            daten.mitgliedRolleAendern(listeId, userId, rolle)
          }
          onMitgliedEntfernen={async (userId) => {
            const ergebnis = await daten.mitgliedEntfernen(listeId, userId);
            if (ergebnis.selbstVerlassen) navigiere('/', { meldungBehalten: true });
          }}
          onListeLoeschen={async () => {
            const geloescht = await daten.listeLoeschen(listeId);
            if (geloescht) navigiere('/', { meldungBehalten: true });
          }}
          onCodeEinstellungenAendern={(einstellungen) =>
            daten.codeEinstellungenAendern(listeId, einstellungen)
          }
          onCodeGenerieren={async () => {
            await daten.codeGenerieren(listeId);
          }}
          onCodeEntfernen={(codeId) => daten.codeEntfernen(listeId, codeId)}
          onZurueck={() => geheZurueck('/')}
        />
      );
    }

    return (
      <section className="formular-seite">
        <h1 className="seiten-titel">Seite nicht gefunden</h1>
        <p>Die aufgerufene Seite ist nicht verfügbar.</p>
        <ZurueckButton onClick={() => geheZurueck('/')} />
      </section>
    );
  }

  return (
    <div className={styles.schale}>
      <a
        href="#hauptinhalt"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          hauptinhaltRef.current?.focus();
        }}
      >
        Zum Hauptinhalt springen
      </a>

      <Header
        benutzer={daten.aktiverBenutzer}
        listen={daten.listen}
        aktiveListeId={daten.aktiveListe?.id ?? ''}
        speichert={daten.speichert}
        onLogoKlick={() => navigiere('/')}
        onListeWaehlen={beiListeWaehlen}
        onNeueListeKlick={() => navigiere('/liste/neu')}
        onListeBeitretenKlick={() => navigiere('/liste/beitreten')}
        onAbmelden={async () => {
          await daten.benutzerAbmelden();
          navigiere('/', { meldungBehalten: true });
        }}
      />

      <main
        id="hauptinhalt"
        ref={hauptinhaltRef}
        tabIndex={-1}
        className={styles.hauptbereich}
      >
        {daten.aktionsFehler && (
          <div className={styles.aktionsFehler} role="alert">
            <span>{daten.aktionsFehler}</span>
            <button
              type="button"
              className={styles.fehlerSchliessen}
              onClick={daten.aktionsFehlerSchliessen}
              aria-label="Fehlermeldung schließen"
            >
              Schließen
            </button>
          </div>
        )}

        <div role="status" aria-live="polite" aria-atomic="true">
          {daten.meldung && (
            <div className={styles.statusmeldung}>
              <span>{daten.meldung}</span>
              {daten.rueckgaengigDaten && (
                <button
                  type="button"
                  className={styles.rueckgaengigKnopf}
                  disabled={daten.speichert}
                  onClick={() => {
                    void daten.rueckgaengigMachen();
                  }}
                >
                  Rückgängig
                </button>
              )}
            </div>
          )}
        </div>

        {inhaltRendern()}
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInnen}>
          <p>PflegeRunde · Webtech-Projekt WiSe 2026/27</p>
        </div>
      </footer>
    </div>
  );
}

export default App;
