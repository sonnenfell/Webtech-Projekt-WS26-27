import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  abmelden,
  aendereMitgliedRolleApi,
  aktualisiereEintrag,
  aktualisiereListe,
  anmelden,
  entferneMitgliedApi,
  erstelleEintrag,
  erstelleListe,
  generiereCodeApi,
  holeAktuellenBenutzer,
  holeAppKonfiguration,
  holeListen,
  ladeBildHoch,
  loescheCodeApi,
  loescheEintrag,
  loescheListeApi,
  markiereErledigtApi,
  registrieren,
  treteListeBei,
  type EintragUpdateDaten,
  type NeuerEintragDaten,
} from '../api/client';
import type {
  Benutzer,
  CodeEinstellungen,
  MitgliedRolle,
  PflegeEintrag,
  PflegeListe,
  Zugangscode,
} from '../types/pflege';

const AKTIVE_LISTE_SESSION_KEY = 'pflegerunde_aktive_liste_id';

function leseAktiveListePraeferenz(): string {
  try {
    return window.sessionStorage.getItem(AKTIVE_LISTE_SESSION_KEY) ?? '';
  } catch {
    return '';
  }
}

function speichereAktiveListePraeferenz(listeId: string) {
  try {
    if (listeId) {
      window.sessionStorage.setItem(AKTIVE_LISTE_SESSION_KEY, listeId);
    } else {
      window.sessionStorage.removeItem(AKTIVE_LISTE_SESSION_KEY);
    }
  } catch {
    // sessionStorage kann im Privatmodus eingeschränkt sein
  }
}

function fehlerTextAusUnknown(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export interface EintragSpeicherEingabe extends Omit<NeuerEintragDaten, 'foto'> {
  id?: string;
  foto?: string | null;
  fotoDatei?: Blob;
  zuletztErledigtAm?: string;
  zuletztErledigtVon?: string;
  abgedecktBis?: string | null;
}

export interface RueckgaengigDaten {
  listeId: string;
  eintrag: PflegeEintrag;
}

/**
 * Zentraler Daten- und API-Hook für Authentifizierung, Listen, Einträge,
 * Bilder, Zugangscodes, Undo-Unterstützung und den minütlichen Zeit-Ticker.
 *
 * Fehlerbehandlung:
 * - Hintergrund-/Direktaktionen (Abmelden, Erledigen, Undo, Löschen) schreiben Fehler in `aktionsFehler`.
 * - Formular-Aktionen werfen Fehler weiter, damit das jeweilige Formular sie direkt am Feld anzeigen kann.
 */
export function usePflegeDaten() {
  const [aktiverBenutzer, setAktiverBenutzer] = useState<Benutzer | null>(null);
  const [demoAktiv, setDemoAktiv] = useState(false);
  const [listen, setListen] = useState<PflegeListe[]>([]);
  const [aktiveListeId, setAktiveListeId] = useState<string>(leseAktiveListePraeferenz);
  const [laedt, setLaedt] = useState(true);
  const [speichert, setSpeichert] = useState(false);
  const [ladeFehler, setLadeFehler] = useState('');
  const [aktionsFehler, setAktionsFehler] = useState('');
  const [meldung, setMeldung] = useState('');
  const [rueckgaengigDaten, setRueckgaengigDaten] = useState<RueckgaengigDaten | null>(null);
  const [jetzt, setJetzt] = useState<Date>(() => new Date());

  const [ladeVersuch, setLadeVersuch] = useState(0);

  const ladeDemoStatus = useCallback(async (): Promise<boolean> => {
    try {
      const konfig = await holeAppKonfiguration();
      return konfig.demoAktiv === true;
    } catch {
      return false;
    }
  }, []);

  const aktualisiereAktiveListeId = useCallback((neueId: string) => {
    setAktiveListeId(neueId);
    speichereAktiveListePraeferenz(neueId);
  }, []);

  const aktualisiereListeImState = useCallback(
    (listeId: string, aktualisierer: (liste: PflegeListe) => PflegeListe) => {
      setListen((vorher) =>
        vorher.map((l) => (l.id === listeId ? aktualisierer(l) : l)),
      );
    },
    [],
  );

  const mitSpeicherStatus = useCallback(async <T,>(aktion: () => Promise<T>): Promise<T> => {
    setSpeichert(true);
    setAktionsFehler('');
    try {
      return await aktion();
    } finally {
      setSpeichert(false);
    }
  }, []);

  useEffect(() => {
    // Verhindert State-Updates, falls die Komponente während des Ladens bereits ausgehängt wurde
    let abgebrochen = false;

    async function ladeStartdaten() {
      try {
        const benutzer = await holeAktuellenBenutzer();
        if (abgebrochen) return;
        const geladeneListen = await holeListen();
        if (abgebrochen) return;

        setAktiverBenutzer(benutzer);
        setListen(geladeneListen);
        const bisher = leseAktiveListePraeferenz();
        const gueltig = geladeneListen.some((l) => l.id === bisher)
          ? bisher
          : (geladeneListen[0]?.id ?? '');
        aktualisiereAktiveListeId(gueltig);
      } catch (err) {
        if (abgebrochen) return;
        // HTTP 401 bedeutet hier schlicht "nicht angemeldet" und ist kein Verbindungsfehler
        if (err instanceof ApiError && err.status === 401) {
          setAktiverBenutzer(null);
          setListen([]);
          aktualisiereAktiveListeId('');
          const aktiv = await ladeDemoStatus();
          if (abgebrochen) return;
          setDemoAktiv(aktiv);
        } else {
          setLadeFehler(
            fehlerTextAusUnknown(
              err,
              'Die Daten konnten nicht vom Server geladen werden. Bitte versuche es erneut.',
            ),
          );
        }
      } finally {
        if (!abgebrochen) {
          setLaedt(false);
        }
      }
    }

    void ladeStartdaten();
    return () => {
      abgebrochen = true;
    };
  }, [ladeVersuch, aktualisiereAktiveListeId, ladeDemoStatus]);

  // Minütlicher Ticker hält Fälligkeitsstatus und Fortschrittsringe live aktuell
  useEffect(() => {
    const timer = window.setInterval(() => setJetzt(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const erneutLaden = useCallback(() => {
    setLaedt(true);
    setLadeFehler('');
    setLadeVersuch((v) => v + 1);
  }, []);

  const aktiveListe: PflegeListe | null =
    listen.find((l) => l.id === aktiveListeId) ?? listen[0] ?? null;

  const meldungenZuruecksetzen = useCallback(() => {
    setMeldung('');
    setAktionsFehler('');
    setRueckgaengigDaten(null);
  }, []);

  const aktionsFehlerSchliessen = useCallback(() => {
    setAktionsFehler('');
  }, []);

  const findeEintragMitListe = useCallback(
    (eintragId: string): { eintrag: PflegeEintrag; liste: PflegeListe } | null => {
      if (aktiveListe) {
        const direkt = aktiveListe.eintraege.find((e) => e.id === eintragId);
        if (direkt) return { eintrag: direkt, liste: aktiveListe };
      }
      for (const l of listen) {
        const treffer = l.eintraege.find((e) => e.id === eintragId);
        if (treffer) return { eintrag: treffer, liste: l };
      }
      return null;
    },
    [aktiveListe, listen],
  );

  const benutzerAnmelden = useCallback(
    async (kennung: string, passwort: string): Promise<Benutzer> =>
      mitSpeicherStatus(async () => {
        const benutzer = await anmelden(kennung, passwort);
        const geladeneListen = await holeListen();
        setAktiverBenutzer(benutzer);
        setListen(geladeneListen);
        aktualisiereAktiveListeId(geladeneListen[0]?.id ?? '');
        setRueckgaengigDaten(null);
        setMeldung(`Angemeldet als ${benutzer.name}.`);
        return benutzer;
      }),
    [aktualisiereAktiveListeId, mitSpeicherStatus],
  );

  const benutzerRegistrieren = useCallback(
    async (name: string, email: string, passwort: string): Promise<Benutzer> =>
      mitSpeicherStatus(async () => {
        const neuerBenutzer = await registrieren(name, email, passwort);
        setAktiverBenutzer(neuerBenutzer);
        setListen([]);
        aktualisiereAktiveListeId('');
        setRueckgaengigDaten(null);
        setMeldung(`Konto für ${neuerBenutzer.name} erstellt.`);
        return neuerBenutzer;
      }),
    [aktualisiereAktiveListeId, mitSpeicherStatus],
  );

  const benutzerAbmelden = useCallback(async () => {
    await mitSpeicherStatus(async () => {
      try {
        await abmelden();
        setAktiverBenutzer(null);
        setListen([]);
        aktualisiereAktiveListeId('');
        setRueckgaengigDaten(null);
        setDemoAktiv(await ladeDemoStatus());
        setMeldung('Du wurdest abgemeldet.');
      } catch (err) {
        setAktionsFehler(fehlerTextAusUnknown(err, 'Abmeldung fehlgeschlagen.'));
      }
    });
  }, [aktualisiereAktiveListeId, ladeDemoStatus, mitSpeicherStatus]);

  const erledigtMarkieren = useCallback(
    async (eintragId: string, zielListeId?: string) => {
      const liste = zielListeId
        ? listen.find((l) => l.id === zielListeId) ?? aktiveListe
        : aktiveListe;
      if (!aktiverBenutzer || !liste) return;
      const bisher = liste.eintraege.find((e) => e.id === eintragId);
      if (!bisher) return;

      await mitSpeicherStatus(async () => {
        try {
          const aktualisiert = await markiereErledigtApi(liste.id, eintragId);
          aktualisiereListeImState(liste.id, (l) => ({
            ...l,
            eintraege: l.eintraege.map((e) => (e.id === eintragId ? aktualisiert : e)),
          }));
          setRueckgaengigDaten({ listeId: liste.id, eintrag: bisher });
          setMeldung(`${bisher.name} als erledigt markiert.`);
        } catch (err) {
          setAktionsFehler(
            fehlerTextAusUnknown(err, 'Aufgabe konnte nicht als erledigt markiert werden.'),
          );
        }
      });
    },
    [aktiverBenutzer, aktiveListe, aktualisiereListeImState, listen, mitSpeicherStatus],
  );

  // Stellt den vorherigen Zustand eines erledigten Eintrags per PUT auf dem Server wieder her
  const rueckgaengigMachen = useCallback(async () => {
    if (!rueckgaengigDaten) return;
    const { listeId, eintrag } = rueckgaengigDaten;

    await mitSpeicherStatus(async () => {
      try {
        const updateDaten: EintragUpdateDaten = {
          name: eintrag.name,
          kategorie: eintrag.kategorie,
          standort: eintrag.standort,
          aufgabe: eintrag.aufgabe,
          intervall: eintrag.intervall,
          foto: eintrag.foto ?? null,
          zuletztErledigtAm: eintrag.zuletztErledigtAm,
          zuletztErledigtVon: eintrag.zuletztErledigtVon,
          abgedecktBis: eintrag.abgedecktBis ?? null,
        };
        const wiederhergestellt = await aktualisiereEintrag(listeId, eintrag.id, updateDaten);
        aktualisiereListeImState(listeId, (l) => ({
          ...l,
          eintraege: l.eintraege.map((e) => (e.id === eintrag.id ? wiederhergestellt : e)),
        }));
        setRueckgaengigDaten(null);
        setMeldung(`Markierung für ${eintrag.name} zurückgesetzt.`);
      } catch (err) {
        setAktionsFehler(fehlerTextAusUnknown(err, 'Rückgängig machen fehlgeschlagen.'));
      }
    });
  }, [aktualisiereListeImState, mitSpeicherStatus, rueckgaengigDaten]);

  const eintragSpeichern = useCallback(
    async (daten: EintragSpeicherEingabe, zielListeId?: string): Promise<PflegeEintrag> => {
      const listeId = zielListeId ?? aktiveListe?.id;
      if (!aktiverBenutzer || !listeId) {
        throw new ApiError(400, 'Keine aktive Liste ausgewählt.');
      }

      return mitSpeicherStatus(async () => {
        let endgueltigesFoto = daten.foto;
        if (daten.fotoDatei) {
          const hochgeladen = await ladeBildHoch(listeId, daten.fotoDatei);
          endgueltigesFoto = hochgeladen.url;
        }

        if (daten.id) {
          const updateDaten: EintragUpdateDaten = {
            name: daten.name,
            kategorie: daten.kategorie,
            standort: daten.standort,
            aufgabe: daten.aufgabe,
            intervall: daten.intervall,
            foto: endgueltigesFoto ?? null,
            zuletztErledigtAm: daten.zuletztErledigtAm,
            zuletztErledigtVon: daten.zuletztErledigtVon,
            abgedecktBis: daten.abgedecktBis ?? null,
          };
          const aktualisiert = await aktualisiereEintrag(listeId, daten.id, updateDaten);
          aktualisiereListeImState(listeId, (l) => ({
            ...l,
            eintraege: l.eintraege.map((e) => (e.id === aktualisiert.id ? aktualisiert : e)),
          }));
          setMeldung('Änderungen gespeichert.');
          return aktualisiert;
        }

        const neuDaten: NeuerEintragDaten = {
          name: daten.name,
          kategorie: daten.kategorie,
          standort: daten.standort,
          aufgabe: daten.aufgabe,
          intervall: daten.intervall,
          ...(typeof endgueltigesFoto === 'string' ? { foto: endgueltigesFoto } : {}),
        };
        const erstellt = await erstelleEintrag(listeId, neuDaten);
        aktualisiereListeImState(listeId, (l) => ({
          ...l,
          eintraege: [erstellt, ...l.eintraege],
        }));
        setMeldung(`${erstellt.name} wurde hinzugefügt.`);
        return erstellt;
      });
    },
    [aktiverBenutzer, aktiveListe, aktualisiereListeImState, mitSpeicherStatus],
  );

  const eintragLoeschen = useCallback(
    async (eintragId: string, zielListeId?: string): Promise<boolean> => {
      const liste = zielListeId
        ? listen.find((l) => l.id === zielListeId) ?? aktiveListe
        : aktiveListe;
      if (!aktiverBenutzer || !liste) return false;
      const ziel = liste.eintraege.find((e) => e.id === eintragId);

      return mitSpeicherStatus(async () => {
        try {
          await loescheEintrag(liste.id, eintragId);
          aktualisiereListeImState(liste.id, (l) => ({
            ...l,
            eintraege: l.eintraege.filter((e) => e.id !== eintragId),
          }));
          setRueckgaengigDaten((prev) => (prev?.eintrag.id === eintragId ? null : prev));
          setMeldung(`${ziel?.name ?? 'Eintrag'} wurde gelöscht.`);
          return true;
        } catch (err) {
          setAktionsFehler(fehlerTextAusUnknown(err, 'Eintrag konnte nicht gelöscht werden.'));
          return false;
        }
      });
    },
    [aktiverBenutzer, aktiveListe, aktualisiereListeImState, listen, mitSpeicherStatus],
  );

  const neueListeErstellen = useCallback(
    async (name: string, beschreibung: string): Promise<PflegeListe> =>
      mitSpeicherStatus(async () => {
        const neueListe = await erstelleListe(name, beschreibung || undefined);
        setListen((vorher) => [...vorher, neueListe]);
        aktualisiereAktiveListeId(neueListe.id);
        setMeldung(`Liste "${neueListe.name}" wurde erstellt.`);
        return neueListe;
      }),
    [aktualisiereAktiveListeId, mitSpeicherStatus],
  );

  const listeBeitreten = useCallback(
    async (code: string): Promise<PflegeListe> =>
      mitSpeicherStatus(async () => {
        const beigetreteneListe = await treteListeBei(code);
        setListen((vorher) => {
          const existiert = vorher.some((l) => l.id === beigetreteneListe.id);
          return existiert
            ? vorher.map((l) => (l.id === beigetreteneListe.id ? beigetreteneListe : l))
            : [...vorher, beigetreteneListe];
        });
        aktualisiereAktiveListeId(beigetreteneListe.id);
        setMeldung(`Du bist der Liste "${beigetreteneListe.name}" beigetreten.`);
        return beigetreteneListe;
      }),
    [aktualisiereAktiveListeId, mitSpeicherStatus],
  );

  const listenNameSpeichern = useCallback(
    async (listeId: string, neuerName: string) =>
      mitSpeicherStatus(async () => {
        const aktualisiert = await aktualisiereListe(listeId, { name: neuerName });
        aktualisiereListeImState(listeId, () => aktualisiert);
      }),
    [aktualisiereListeImState, mitSpeicherStatus],
  );

  const listeLoeschen = useCallback(
    async (listeId: string): Promise<boolean> => {
      const zielListe = listen.find((l) => l.id === listeId);
      return mitSpeicherStatus(async () => {
        await loescheListeApi(listeId);
        const restListen = listen.filter((l) => l.id !== listeId);
        setListen(restListen);
        if (aktiveListeId === listeId || !restListen.some((l) => l.id === aktiveListeId)) {
          aktualisiereAktiveListeId(restListen[0]?.id ?? '');
        }
        setRueckgaengigDaten((prev) => (prev?.listeId === listeId ? null : prev));
        setMeldung(`Liste "${zielListe?.name ?? ''}" wurde dauerhaft gelöscht.`);
        return true;
      });
    },
    [aktiveListeId, aktualisiereAktiveListeId, listen, mitSpeicherStatus],
  );

  const codeEinstellungenAendern = useCallback(
    async (listeId: string, einstellungen: CodeEinstellungen) =>
      mitSpeicherStatus(async () => {
        const aktualisiert = await aktualisiereListe(listeId, {
          codeEinstellungen: einstellungen,
        });
        aktualisiereListeImState(listeId, () => aktualisiert);
      }),
    [aktualisiereListeImState, mitSpeicherStatus],
  );

  const codeGenerieren = useCallback(
    async (listeId: string): Promise<Zugangscode> =>
      mitSpeicherStatus(async () => {
        const neuerCode = await generiereCodeApi(listeId);
        aktualisiereListeImState(listeId, (l) => ({
          ...l,
          zugangscodes: [neuerCode, ...l.zugangscodes],
        }));
        setMeldung(`Neuer Zugangscode ${neuerCode.code} erstellt.`);
        return neuerCode;
      }),
    [aktualisiereListeImState, mitSpeicherStatus],
  );

  const codeEntfernen = useCallback(
    async (listeId: string, codeId: string) =>
      mitSpeicherStatus(async () => {
        await loescheCodeApi(listeId, codeId);
        aktualisiereListeImState(listeId, (l) => ({
          ...l,
          zugangscodes: l.zugangscodes.filter((c) => c.id !== codeId),
        }));
        setMeldung('Zugangscode wurde entfernt und ist ab sofort ungültig.');
      }),
    [aktualisiereListeImState, mitSpeicherStatus],
  );

  const mitgliedRolleAendern = useCallback(
    async (listeId: string, userId: string, rolle: MitgliedRolle) =>
      mitSpeicherStatus(async () => {
        const aktualisiert = await aendereMitgliedRolleApi(listeId, userId, rolle);
        aktualisiereListeImState(listeId, () => aktualisiert);
        const mitglied = aktualisiert.mitglieder.find((m) => m.userId === userId);
        setMeldung(
          `${mitglied?.name ?? 'Mitglied'} hat jetzt die Rolle "${rolle === 'admin' ? 'Verwaltung' : 'Mitglied'}".`,
        );
      }),
    [aktualisiereListeImState, mitSpeicherStatus],
  );

  const mitgliedEntfernen = useCallback(
    async (listeId: string, userId: string): Promise<{ selbstVerlassen: boolean }> => {
      if (!aktiverBenutzer) {
        return { selbstVerlassen: false };
      }
      const zielListe = listen.find((l) => l.id === listeId);
      const entferntesMitglied = zielListe?.mitglieder.find((m) => m.userId === userId);

      return mitSpeicherStatus(async () => {
        await entferneMitgliedApi(listeId, userId);

        if (userId === aktiverBenutzer.id) {
          const restListen = listen.filter((l) => l.id !== listeId);
          setListen(restListen);
          aktualisiereAktiveListeId(restListen[0]?.id ?? '');
          setRueckgaengigDaten((prev) => (prev?.listeId === listeId ? null : prev));
          setMeldung(`Du hast die Liste "${zielListe?.name ?? ''}" verlassen.`);
          return { selbstVerlassen: true };
        }

        aktualisiereListeImState(listeId, (l) => ({
          ...l,
          mitglieder: l.mitglieder.filter((m) => m.userId !== userId),
        }));
        setMeldung(`${entferntesMitglied?.name ?? 'Mitglied'} wurde aus der Liste entfernt.`);
        return { selbstVerlassen: false };
      });
    },
    [aktiverBenutzer, aktualisiereAktiveListeId, aktualisiereListeImState, listen, mitSpeicherStatus],
  );

  return {
    aktiverBenutzer,
    demoAktiv,
    listen,
    aktiveListe,
    laedt,
    speichert,
    ladeFehler,
    aktionsFehler,
    meldung,
    rueckgaengigDaten,
    jetzt,
    erneutLaden,
    meldungenZuruecksetzen,
    aktionsFehlerSchliessen,
    listeWaehlen: aktualisiereAktiveListeId,
    findeEintragMitListe,
    benutzerAnmelden,
    benutzerRegistrieren,
    benutzerAbmelden,
    erledigtMarkieren,
    rueckgaengigMachen,
    eintragSpeichern,
    eintragLoeschen,
    neueListeErstellen,
    listeBeitreten,
    listenNameSpeichern,
    listeLoeschen,
    codeEinstellungenAendern,
    codeGenerieren,
    codeEntfernen,
    mitgliedRolleAendern,
    mitgliedEntfernen,
  };
}
