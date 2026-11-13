import { useEffect, useRef, useState } from 'react';
import { Anmeldung } from './components/Anmeldung';
import { EintragFormular } from './components/EintragFormular';
import { Header } from './components/Header';
import { ListeBeitreten } from './components/ListeBeitreten';
import { ListenEinstellungen } from './components/ListenEinstellungen';
import { NeueListe } from './components/NeueListe';
import { PflegeDetail } from './components/PflegeDetail';
import { Startseite } from './components/Startseite';
import { ZurueckButton } from './components/ZurueckButton';
import {
  erzeugeStartZustand,
  ladeAppZustand,
  ladeSitzung,
  speichereAppZustand,
  speichereSitzung,
  type AppSpeicherZustand,
  type SitzungZustand,
} from './data/speicher';
import type {
  Benutzer,
  CodeEinstellungen,
  PflegeEintrag,
  PflegeListe,
} from './types/pflege';
import { generiereZugangscode, gueltigeCodesFiltern, normalisiereCodeEingabe } from './utils/codes';
import { markiereEintragErledigt } from './utils/intervall';
import './App.css';

type Seite =
  | { typ: 'start' }
  | { typ: 'anmelden' }
  | { typ: 'neu' }
  | { typ: 'detail'; eintragId: string }
  | { typ: 'bearbeiten'; eintragId: string }
  | { typ: 'einstellungen' }
  | { typ: 'neueListe' }
  | { typ: 'beitreten' }
  | { typ: 'unbekannt' };

function leseHashPfad(): string {
  const pfad = window.location.hash.slice(1);
  return pfad || '/';
}

function seiteAusPfad(pfad: string): Seite {
  if (!pfad || pfad === '/') return { typ: 'start' };
  if (pfad === '/anmelden') return { typ: 'anmelden' };
  if (pfad === '/eintraege/neu') return { typ: 'neu' };
  if (pfad === '/liste/einstellungen') return { typ: 'einstellungen' };
  if (pfad === '/liste/neu') return { typ: 'neueListe' };
  if (pfad === '/liste/beitreten') return { typ: 'beitreten' };

  const detailMatch = /^\/eintraege\/([^/]+)(\/bearbeiten)?$/.exec(pfad);
  if (detailMatch) {
    try {
      return {
        typ: detailMatch[2] ? 'bearbeiten' : 'detail',
        eintragId: decodeURIComponent(detailMatch[1]),
      };
    } catch {
      return { typ: 'unbekannt' };
    }
  }
  return { typ: 'unbekannt' };
}

function neueId(praefix: string): string {
  return `${praefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Zentrale Anwendungskomponente fuer Routing, clientseitigen Zustand und Persistenz.
 */
export function App() {
  const [startLaden] = useState(ladeAppZustand);
  const [zustand, setZustand] = useState<AppSpeicherZustand>(startLaden.zustand);
  const [speicherFehler, setSpeicherFehler] = useState(startLaden.fehler);
  const [sitzung, setSitzung] = useState<SitzungZustand>(ladeSitzung);
  const [aktuellerPfad, setAktuellerPfad] = useState<string>(leseHashPfad);
  const letzterPfadRef = useRef(aktuellerPfad);
  const [meldung, setMeldung] = useState('');
  const [rueckgaengigDaten, setRueckgaengigDaten] = useState<{
    listeId: string;
    eintrag: PflegeEintrag;
  } | null>(null);
  const [, setZeitTick] = useState(0);

  const seite = seiteAusPfad(aktuellerPfad);

  // URL-Hash mit aktuellem Pfad abgleichen (ohne hashchange-Schleife auszuloesen)
  useEffect(() => {
    letzterPfadRef.current = aktuellerPfad;
    const zielHash = `#${aktuellerPfad}`;
    if (
      window.location.hash !== zielHash &&
      !(aktuellerPfad === '/' && window.location.hash === '')
    ) {
      window.history.pushState(null, '', zielHash);
    }
  }, [aktuellerPfad]);

  // Hash- und Verlaufsnavigation fuer Links und Browser-Zurueck/-Vorwaerts unterstuetzen
  useEffect(() => {
    const beiVerlaufWechsel = () => {
      const neuerPfad = leseHashPfad();
      if (neuerPfad === letzterPfadRef.current) return;
      letzterPfadRef.current = neuerPfad;
      setAktuellerPfad(neuerPfad);
      setMeldung('');
      setRueckgaengigDaten(null);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', beiVerlaufWechsel);
    window.addEventListener('popstate', beiVerlaufWechsel);
    return () => {
      window.removeEventListener('hashchange', beiVerlaufWechsel);
      window.removeEventListener('popstate', beiVerlaufWechsel);
    };
  }, []);

  // Fortschrittsanzeigen einmal pro Minute aktualisieren
  useEffect(() => {
    const timer = window.setInterval(() => setZeitTick((t) => t + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const aktiverBenutzer =
    zustand.benutzer.find((b) => b.id === sitzung.aktiverBenutzerId) ?? null;

  const benutzerListen = aktiverBenutzer
    ? zustand.listen.filter((l) => l.mitglieder.some((m) => m.userId === aktiverBenutzer.id))
    : [];

  const aktiveListe: PflegeListe | null = aktiverBenutzer
    ? (benutzerListen.find((l) => l.id === sitzung.aktiveListeId) ?? benutzerListen[0] ?? null)
    : (zustand.listen[0] ?? null);

  function navigiere(pfad: string) {
    setAktuellerPfad(pfad);
    setMeldung('');
    setRueckgaengigDaten(null);
    window.scrollTo({ top: 0 });
  }

  function aktualisiereZustand(neu: AppSpeicherZustand): boolean {
    if (!speichereAppZustand(neu)) {
      setSpeicherFehler(
        'Änderungen konnten nicht im Browser gespeichert werden. Bitte ein kleineres Foto nutzen oder Speicher freigeben.',
      );
      return false;
    }
    setZustand(neu);
    setSpeicherFehler('');
    return true;
  }

  function aktualisiereSitzung(neu: SitzungZustand) {
    setSitzung(neu);
    speichereSitzung(neu);
  }

  function listeAktualisieren(listeId: string, aenderung: (liste: PflegeListe) => PflegeListe): boolean {
    const neueListen = zustand.listen.map((l) => (l.id === listeId ? aenderung(l) : l));
    return aktualisiereZustand({ ...zustand, listen: neueListen });
  }

  function beiListeWaehlen(listeId: string) {
    aktualisiereSitzung({ ...sitzung, aktiveListeId: listeId });
    if (seite.typ !== 'start') {
      navigiere('/');
    }
  }

  function beiAnmeldung(benutzer: Benutzer) {
    const eigeneListen = zustand.listen.filter((l) =>
      l.mitglieder.some((m) => m.userId === benutzer.id),
    );
    aktualisiereSitzung({
      aktiverBenutzerId: benutzer.id,
      aktiveListeId: eigeneListen[0]?.id ?? '',
    });
    navigiere('/');
    setMeldung(`Angemeldet als ${benutzer.name}.`);
  }

  function beiRegistrierung(name: string, email: string, passwort: string) {
    const emailNorm = email.toLowerCase();
    if (zustand.benutzer.some((b) => b.email.toLowerCase() === emailNorm)) {
      return { erfolg: false, fehler: 'Für diese E-Mail-Adresse existiert bereits ein Konto.' };
    }
    const neuerBenutzer: Benutzer = {
      id: neueId('user'),
      name,
      email,
      passwort,
    };
    const erfolg = aktualisiereZustand({
      ...zustand,
      benutzer: [...zustand.benutzer, neuerBenutzer],
    });
    if (!erfolg) return { erfolg: false, fehler: 'Speichern fehlgeschlagen.' };
    aktualisiereSitzung({ aktiverBenutzerId: neuerBenutzer.id, aktiveListeId: '' });
    navigiere('/');
    setMeldung(`Konto für ${neuerBenutzer.name} erstellt.`);
    return { erfolg: true };
  }

  function beiAbmeldung() {
    aktualisiereSitzung({ ...sitzung, aktiverBenutzerId: null });
    navigiere('/');
    setMeldung('Du wurdest abgemeldet.');
  }

  function beiErledigt(eintragId: string) {
    if (!aktiverBenutzer || !aktiveListe) return;
    const bisher = aktiveListe.eintraege.find((e) => e.id === eintragId);
    if (!bisher) return;

    const aktualisiert = markiereEintragErledigt(bisher, aktiverBenutzer.name);
    const gespeichert = listeAktualisieren(aktiveListe.id, (liste) => ({
      ...liste,
      eintraege: liste.eintraege.map((e) => (e.id === eintragId ? aktualisiert : e)),
    }));
    if (gespeichert) {
      setRueckgaengigDaten({ listeId: aktiveListe.id, eintrag: bisher });
      setMeldung(`${bisher.name} als erledigt markiert.`);
    }
  }

  function beiRueckgaengig() {
    if (!rueckgaengigDaten) return;
    const { listeId, eintrag } = rueckgaengigDaten;
    if (
      listeAktualisieren(listeId, (liste) => ({
        ...liste,
        eintraege: liste.eintraege.map((e) => (e.id === eintrag.id ? eintrag : e)),
      }))
    ) {
      setRueckgaengigDaten(null);
      setMeldung(`Markierung für ${eintrag.name} zurückgesetzt.`);
    }
  }

  function beiEintragSpeichern(daten: Omit<PflegeEintrag, 'id'> & { id?: string }) {
    if (!aktiverBenutzer || !aktiveListe) return;
    const istNeu = !daten.id;
    const eintragId = daten.id ?? neueId('eintrag');
    const neuerEintrag: PflegeEintrag = { ...daten, id: eintragId };

    const gespeichert = listeAktualisieren(aktiveListe.id, (liste) => ({
      ...liste,
      eintraege: istNeu
        ? [neuerEintrag, ...liste.eintraege]
        : liste.eintraege.map((e) => (e.id === eintragId ? neuerEintrag : e)),
    }));
    if (gespeichert) {
      navigiere(istNeu ? '/' : `/eintraege/${encodeURIComponent(eintragId)}`);
      setMeldung(istNeu ? `${neuerEintrag.name} wurde hinzugefügt.` : 'Änderungen gespeichert.');
    }
  }

  function beiEintragLoeschen(eintragId: string) {
    if (!aktiverBenutzer || !aktiveListe) return;
    const ziel = aktiveListe.eintraege.find((e) => e.id === eintragId);
    if (
      listeAktualisieren(aktiveListe.id, (liste) => ({
        ...liste,
        eintraege: liste.eintraege.filter((e) => e.id !== eintragId),
      }))
    ) {
      navigiere('/');
      setMeldung(`${ziel?.name ?? 'Eintrag'} wurde gelöscht.`);
    }
  }

  function beiNeueListeErstellen(name: string, beschreibung: string) {
    if (!aktiverBenutzer) return;
    const neueListeObj: PflegeListe = {
      id: neueId('liste'),
      name,
      beschreibung: beschreibung || undefined,
      mitglieder: [
        {
          userId: aktiverBenutzer.id,
          rolle: 'admin',
          beigetretenAm: new Date().toISOString(),
        },
      ],
      codeEinstellungen: { einmalig: false, begrenztAuf24h: true },
      zugangscodes: [],
      eintraege: [],
    };
    if (aktualisiereZustand({ ...zustand, listen: [...zustand.listen, neueListeObj] })) {
      aktualisiereSitzung({ ...sitzung, aktiveListeId: neueListeObj.id });
      navigiere('/');
      setMeldung(`Liste "${name}" wurde erstellt.`);
    }
  }

  function beiListeBeitreten(codeEingabe: string) {
    if (!aktiverBenutzer) return { erfolg: false, fehler: 'Bitte zuerst anmelden.' };
    const codeNorm = normalisiereCodeEingabe(codeEingabe);
    const jetzt = new Date();

    for (const liste of zustand.listen) {
      const gueltige = gueltigeCodesFiltern(liste.zugangscodes, liste.codeEinstellungen, jetzt);
      const treffer = gueltige.find((c) => normalisiereCodeEingabe(c.code) === codeNorm);
      if (!treffer) continue;

      if (liste.mitglieder.some((m) => m.userId === aktiverBenutzer.id)) {
        return {
          erfolg: false,
          fehler: `Du bist bereits Mitglied der Liste "${liste.name}".`,
        };
      }

      const neueMitglieder = [
        ...liste.mitglieder,
        {
          userId: aktiverBenutzer.id,
          rolle: 'mitglied' as const,
          beigetretenAm: jetzt.toISOString(),
        },
      ];
      // Bei aktiviertem Einmalcode-Modus wird der benutzte Code direkt ungueltig
      const neueCodes = liste.codeEinstellungen.einmalig
        ? liste.zugangscodes.filter((c) => c.id !== treffer.id)
        : liste.zugangscodes;

      const gespeichert = listeAktualisieren(liste.id, (bisher) => ({
        ...bisher,
        mitglieder: neueMitglieder,
        zugangscodes: neueCodes,
      }));
      if (!gespeichert) return { erfolg: false, fehler: 'Speichern fehlgeschlagen.' };

      aktualisiereSitzung({ ...sitzung, aktiveListeId: liste.id });
      navigiere('/');
      setMeldung(`Du bist der Liste "${liste.name}" beigetreten.`);
      return { erfolg: true };
    }

    return {
      erfolg: false,
      fehler: 'Dieser Zugangscode ist ungültig oder bereits abgelaufen.',
    };
  }

  function beiMitgliedEntfernen(listeId: string, userId: string) {
    if (!aktiverBenutzer) return;
    const zielListe = zustand.listen.find((l) => l.id === listeId);
    if (!zielListe || zielListe.mitglieder.length <= 1) return;

    const entfernter = zustand.benutzer.find((b) => b.id === userId);
    const gespeichert = listeAktualisieren(listeId, (liste) => ({
      ...liste,
      mitglieder: liste.mitglieder.filter((m) => m.userId !== userId),
    }));

    if (!gespeichert) return;

    if (userId === aktiverBenutzer.id) {
      const restListen = benutzerListen.filter((l) => l.id !== listeId);
      aktualisiereSitzung({ ...sitzung, aktiveListeId: restListen[0]?.id ?? '' });
      navigiere('/');
      setMeldung(`Du hast die Liste "${zielListe.name}" verlassen.`);
    } else {
      setMeldung(`${entfernter?.name ?? 'Mitglied'} wurde aus der Liste entfernt.`);
    }
  }

  function beiCodeEinstellungen(listeId: string, einstellungen: CodeEinstellungen) {
    listeAktualisieren(listeId, (liste) => ({
      ...liste,
      codeEinstellungen: einstellungen,
    }));
  }

  function beiCodeGenerieren(listeId: string) {
    if (!aktiverBenutzer) return;
    const neuerCode = {
      id: neueId('code'),
      code: generiereZugangscode(),
      erstelltAm: new Date().toISOString(),
      erstelltVonName: aktiverBenutzer.name,
    };
    listeAktualisieren(listeId, (liste) => ({
      ...liste,
      zugangscodes: [neuerCode, ...liste.zugangscodes],
    }));
    setMeldung(`Neuer Zugangscode ${neuerCode.code} erstellt.`);
  }

  function beiCodeEntfernen(listeId: string, codeId: string) {
    listeAktualisieren(listeId, (liste) => ({
      ...liste,
      zugangscodes: liste.zugangscodes.filter((c) => c.id !== codeId),
    }));
    setMeldung('Zugangscode wurde entfernt und ist ab sofort ungültig.');
  }

  function beiDemoZuruecksetzen() {
    const neu = erzeugeStartZustand();
    aktualisiereZustand(neu);
    aktualisiereSitzung({
      aktiverBenutzerId: 'user-max',
      aktiveListeId: neu.listen[0].id,
    });
    navigiere('/');
    setMeldung('Beispieldaten wurden zurückgesetzt.');
  }

  function findeEintragMitListe(eintragId: string) {
    if (aktiveListe) {
      const direkt = aktiveListe.eintraege.find((e) => e.id === eintragId);
      if (direkt) return { eintrag: direkt, liste: aktiveListe };
    }
    const suchPool = aktiverBenutzer ? benutzerListen : zustand.listen.slice(0, 1);
    for (const l of suchPool) {
      const treffer = l.eintraege.find((e) => e.id === eintragId);
      if (treffer) return { eintrag: treffer, liste: l };
    }
    return null;
  }

  function weberBeispielCode(): string | undefined {
    const weber = zustand.listen.find((l) => l.id === 'liste-weber');
    if (!weber || (aktiverBenutzer && weber.mitglieder.some((m) => m.userId === aktiverBenutzer.id))) {
      return undefined;
    }
    const gueltige = gueltigeCodesFiltern(weber.zugangscodes, weber.codeEinstellungen);
    return gueltige[0]?.code;
  }

  function inhaltRendern() {
    if (seite.typ === 'anmelden') {
      return (
        <Anmeldung
          benutzerListe={zustand.benutzer}
          onAnmelden={beiAnmeldung}
          onRegistrieren={beiRegistrierung}
          onZurueck={() => navigiere('/')}
        />
      );
    }

    if (seite.typ === 'start') {
      if (aktiverBenutzer && !aktiveListe) {
        return (
          <section className="ohne-listen-karte">
            <h1>Noch keine Liste vorhanden</h1>
            <p>
              Du bist aktuell Mitglied in keiner Pflege-Liste. Erstelle eine neue Liste oder tritt einer
              bestehenden Liste mit einem Zugangscode bei.
            </p>
            <div className="ohne-listen-aktionen">
              <button type="button" className="knopf-primaer" onClick={() => navigiere('/liste/neu')}>
                Neue Liste erstellen
              </button>
              <button type="button" className="knopf-sekundaer" onClick={() => navigiere('/liste/beitreten')}>
                Einer Liste beitreten
              </button>
            </div>
          </section>
        );
      }

      if (!aktiveListe) {
        return <p>Keine Daten geladen.</p>;
      }

      return (
        <Startseite
          aktiveListe={aktiveListe}
          verfuegbareListen={benutzerListen}
          istAngemeldet={Boolean(aktiverBenutzer)}
          onListeWaehlen={beiListeWaehlen}
          onNeuerEintrag={() => navigiere('/eintraege/neu')}
          onEinstellungenOeffnen={() => navigiere('/liste/einstellungen')}
          onErledigt={beiErledigt}
          onAnmeldenOeffnen={() => navigiere('/anmelden')}
        />
      );
    }

    if (seite.typ === 'detail') {
      const treffer = findeEintragMitListe(seite.eintragId);
      if (!treffer) {
        return (
          <section className="formular-seite">
            <h1 className="seiten-titel">Eintrag nicht gefunden</h1>
            <p>Dieser Pflege-Eintrag existiert nicht mehr oder gehört zu einer anderen Liste.</p>
            <ZurueckButton onClick={() => navigiere('/')} />
          </section>
        );
      }
      return (
        <PflegeDetail
          eintrag={treffer.eintrag}
          listenName={treffer.liste.name}
          istAngemeldet={Boolean(aktiverBenutzer)}
          onBearbeiten={() => navigiere(`/eintraege/${encodeURIComponent(treffer.eintrag.id)}/bearbeiten`)}
          onErledigt={() => beiErledigt(treffer.eintrag.id)}
          onLoeschen={() => beiEintragLoeschen(treffer.eintrag.id)}
          onZurueck={() => navigiere('/')}
        />
      );
    }

    // Geschuetzte Ansichten erfordern eine Anmeldung
    if (!aktiverBenutzer) {
      return (
        <Anmeldung
          benutzerListe={zustand.benutzer}
          onAnmelden={beiAnmeldung}
          onRegistrieren={beiRegistrierung}
          onZurueck={() => navigiere('/')}
        />
      );
    }

    if (seite.typ === 'neueListe') {
      return (
        <NeueListe
          onErstellen={beiNeueListeErstellen}
          onZurueck={() => navigiere('/')}
        />
      );
    }

    if (seite.typ === 'beitreten') {
      return (
        <ListeBeitreten
          benutzer={aktiverBenutzer}
          beispielCode={weberBeispielCode()}
          onBeitreten={beiListeBeitreten}
          onZurueck={() => navigiere('/')}
        />
      );
    }

    if (seite.typ === 'neu' && aktiveListe) {
      const mitgliederNamen = aktiveListe.mitglieder
        .map((m) => zustand.benutzer.find((b) => b.id === m.userId)?.name)
        .filter((n): n is string => Boolean(n));
      return (
        <EintragFormular
          neu
          aktuellerBenutzer={aktiverBenutzer}
          mitgliederNamen={mitgliederNamen}
          onSpeichern={beiEintragSpeichern}
          onAbbrechen={() => navigiere('/')}
        />
      );
    }

    if (seite.typ === 'bearbeiten') {
      const treffer = findeEintragMitListe(seite.eintragId);
      if (!treffer) {
        return (
          <section className="formular-seite">
            <h1 className="seiten-titel">Eintrag nicht gefunden</h1>
            <ZurueckButton onClick={() => navigiere('/')} />
          </section>
        );
      }
      const mitgliederNamen = treffer.liste.mitglieder
        .map((m) => zustand.benutzer.find((b) => b.id === m.userId)?.name)
        .filter((n): n is string => Boolean(n));
      return (
        <EintragFormular
          neu={false}
          eintrag={treffer.eintrag}
          aktuellerBenutzer={aktiverBenutzer}
          mitgliederNamen={mitgliederNamen}
          onSpeichern={beiEintragSpeichern}
          onAbbrechen={() => navigiere(`/eintraege/${encodeURIComponent(treffer.eintrag.id)}`)}
        />
      );
    }

    if (seite.typ === 'einstellungen' && aktiveListe) {
      return (
        <ListenEinstellungen
          key={aktiveListe.id}
          liste={aktiveListe}
          alleBenutzer={zustand.benutzer}
          aktuellerBenutzer={aktiverBenutzer}
          onNameSpeichern={(neuerName) => {
            listeAktualisieren(aktiveListe.id, (liste) => ({ ...liste, name: neuerName }));
          }}
          onMitgliedEntfernen={(userId) => beiMitgliedEntfernen(aktiveListe.id, userId)}
          onCodeEinstellungenAendern={(einstellungen) =>
            beiCodeEinstellungen(aktiveListe.id, einstellungen)
          }
          onCodeGenerieren={() => beiCodeGenerieren(aktiveListe.id)}
          onCodeEntfernen={(codeId) => beiCodeEntfernen(aktiveListe.id, codeId)}
          onZurueck={() => navigiere('/')}
        />
      );
    }

    return (
      <section className="formular-seite">
        <h1 className="seiten-titel">Seite nicht gefunden</h1>
        <p>Die aufgerufene Seite ist nicht verfügbar.</p>
        <ZurueckButton onClick={() => navigiere('/')} />
      </section>
    );
  }

  return (
    <div className="app-schale">
      <a href="#hauptinhalt" className="skip-link">
        Zum Hauptinhalt springen
      </a>

      <Header
        benutzer={aktiverBenutzer}
        listen={benutzerListen}
        aktiveListeId={aktiveListe?.id ?? ''}
        onLogoKlick={() => navigiere('/')}
        onAnmeldenKlick={() => navigiere('/anmelden')}
        onListeWaehlen={beiListeWaehlen}
        onNeueListeKlick={() => navigiere('/liste/neu')}
        onListeBeitretenKlick={() => navigiere('/liste/beitreten')}
        onAbmelden={beiAbmeldung}
      />

      <main id="hauptinhalt" className="app-hauptbereich">
        {speicherFehler && (
          <p className="app-speicherfehler" role="alert">
            {speicherFehler}
          </p>
        )}

        {meldung && (
          <div className="app-statusmeldung" role="status" aria-live="polite">
            <span>{meldung}</span>
            {rueckgaengigDaten && (
              <button type="button" className="app-status-rueckgaengig" onClick={beiRueckgaengig}>
                Rückgängig
              </button>
            )}
          </div>
        )}

        {inhaltRendern()}
      </main>

      <footer className="app-footer">
        <div className="app-footer-innen">
          <p>PflegeRunde (Frontend-Prototyp mit lokaler Browser-Speicherung)</p>
          <button type="button" className="footer-reset-knopf" onClick={beiDemoZuruecksetzen}>
            Beispieldaten zurücksetzen
          </button>
        </div>
      </footer>
    </div>
  );
}

export default App;
