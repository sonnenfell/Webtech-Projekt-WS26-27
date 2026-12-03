import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  abmelden,
  aktualisiereEintrag,
  aktualisiereListe,
  anmelden,
  entferneMitgliedApi,
  erstelleEintrag,
  erstelleListe,
  generiereCodeApi,
  holeAktuellenBenutzer,
  holeListen,
  loescheCodeApi,
  loescheEintrag,
  markiereErledigtApi,
  registrieren,
  treteListeBei,
  type EintragUpdateDaten,
  type NeuerEintragDaten,
} from '../api/client';
import type {
  Benutzer,
  CodeEinstellungen,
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
    // sessionStorage kann im Privatmodus eingeschraenkt sein
  }
}

function fehlerTextAusUnknown(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export interface EintragSpeicherEingabe extends NeuerEintragDaten {
  id?: string;
  zuletztErledigtAm?: string;
  zuletztErledigtVon?: string;
  abgedecktBis?: string | null;
}

export interface RueckgaengigDaten {
  listeId: string;
  eintrag: PflegeEintrag;
}

/**
 * Zentraler Daten- und API-Hook fuer Authentifizierung, Listen, Eintraege,
 * Zugangscodes, Undo-Unterstuetzung und den minuetlichen Zeit-Ticker.
 */
export function usePflegeDaten() {
  const [aktiverBenutzer, setAktiverBenutzer] = useState<Benutzer | null>(null);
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

  const aktualisiereAktiveListeId = useCallback((neueId: string) => {
    setAktiveListeId(neueId);
    speichereAktiveListePraeferenz(neueId);
  }, []);

  useEffect(() => {
    let abgebrochen = false;

    async function ladeStartdaten() {
      try {
        const benutzer = await holeAktuellenBenutzer();
        if (abgebrochen) return;
        const geladeneListen = await holeListen();
        if (abgebrochen) return;

        setAktiverBenutzer(benutzer);
        setListen(geladeneListen);
        setAktiveListeId((bisher) => {
          const gueltig = geladeneListen.some((l) => l.id === bisher)
            ? bisher
            : (geladeneListen[0]?.id ?? '');
          speichereAktiveListePraeferenz(gueltig);
          return gueltig;
        });
      } catch (err) {
        if (abgebrochen) return;
        if (err instanceof ApiError && err.status === 401) {
          setAktiverBenutzer(null);
          setListen([]);
          aktualisiereAktiveListeId('');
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
  }, [ladeVersuch, aktualisiereAktiveListeId]);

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

  const listeWaehlen = useCallback(
    (listeId: string) => {
      aktualisiereAktiveListeId(listeId);
    },
    [aktualisiereAktiveListeId],
  );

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
    async (kennung: string, passwort: string): Promise<Benutzer> => {
      setSpeichert(true);
      setAktionsFehler('');
      try {
        const benutzer = await anmelden(kennung, passwort);
        const geladeneListen = await holeListen();
        setAktiverBenutzer(benutzer);
        setListen(geladeneListen);
        aktualisiereAktiveListeId(geladeneListen[0]?.id ?? '');
        setRueckgaengigDaten(null);
        setMeldung(`Angemeldet als ${benutzer.name}.`);
        return benutzer;
      } finally {
        setSpeichert(false);
      }
    },
    [aktualisiereAktiveListeId],
  );

  const benutzerRegistrieren = useCallback(
    async (name: string, email: string, passwort: string): Promise<Benutzer> => {
      setSpeichert(true);
      setAktionsFehler('');
      try {
        const neuerBenutzer = await registrieren(name, email, passwort);
        setAktiverBenutzer(neuerBenutzer);
        setListen([]);
        aktualisiereAktiveListeId('');
        setRueckgaengigDaten(null);
        setMeldung(`Konto für ${neuerBenutzer.name} erstellt.`);
        return neuerBenutzer;
      } finally {
        setSpeichert(false);
      }
    },
    [aktualisiereAktiveListeId],
  );

  const benutzerAbmelden = useCallback(async () => {
    setSpeichert(true);
    setAktionsFehler('');
    try {
      await abmelden();
      setAktiverBenutzer(null);
      setListen([]);
      aktualisiereAktiveListeId('');
      setRueckgaengigDaten(null);
      setMeldung('Du wurdest abgemeldet.');
    } catch (err) {
      setAktionsFehler(fehlerTextAusUnknown(err, 'Abmeldung fehlgeschlagen.'));
    } finally {
      setSpeichert(false);
    }
  }, [aktualisiereAktiveListeId]);

  const erledigtMarkieren = useCallback(
    async (eintragId: string, zielListeId?: string) => {
      const liste = zielListeId
        ? listen.find((l) => l.id === zielListeId) ?? aktiveListe
        : aktiveListe;
      if (!aktiverBenutzer || !liste) return;
      const bisher = liste.eintraege.find((e) => e.id === eintragId);
      if (!bisher) return;

      setSpeichert(true);
      setAktionsFehler('');
      try {
        const aktualisiert = await markiereErledigtApi(liste.id, eintragId);
        setListen((vorher) =>
          vorher.map((l) =>
            l.id === liste.id
              ? {
                  ...l,
                  eintraege: l.eintraege.map((e) => (e.id === eintragId ? aktualisiert : e)),
                }
              : l,
          ),
        );
        setRueckgaengigDaten({ listeId: liste.id, eintrag: bisher });
        setMeldung(`${bisher.name} als erledigt markiert.`);
      } catch (err) {
        setAktionsFehler(
          fehlerTextAusUnknown(err, 'Aufgabe konnte nicht als erledigt markiert werden.'),
        );
      } finally {
        setSpeichert(false);
      }
    },
    [aktiverBenutzer, aktiveListe, listen],
  );

  const rueckgaengigMachen = useCallback(async () => {
    if (!rueckgaengigDaten) return;
    const { listeId, eintrag } = rueckgaengigDaten;

    setSpeichert(true);
    setAktionsFehler('');
    try {
      const updateDaten: EintragUpdateDaten = {
        name: eintrag.name,
        kategorie: eintrag.kategorie,
        standort: eintrag.standort,
        aufgabe: eintrag.aufgabe,
        intervall: eintrag.intervall,
        foto: eintrag.foto,
        zuletztErledigtAm: eintrag.zuletztErledigtAm,
        zuletztErledigtVon: eintrag.zuletztErledigtVon,
        abgedecktBis: eintrag.abgedecktBis ?? null,
      };
      const wiederhergestellt = await aktualisiereEintrag(listeId, eintrag.id, updateDaten);
      setListen((vorher) =>
        vorher.map((l) =>
          l.id === listeId
            ? {
                ...l,
                eintraege: l.eintraege.map((e) =>
                  e.id === eintrag.id ? wiederhergestellt : e,
                ),
              }
            : l,
        ),
      );
      setRueckgaengigDaten(null);
      setMeldung(`Markierung für ${eintrag.name} zurückgesetzt.`);
    } catch (err) {
      setAktionsFehler(fehlerTextAusUnknown(err, 'Rückgängig machen fehlgeschlagen.'));
    } finally {
      setSpeichert(false);
    }
  }, [rueckgaengigDaten]);

  const eintragSpeichern = useCallback(
    async (daten: EintragSpeicherEingabe, zielListeId?: string): Promise<PflegeEintrag> => {
      const listeId = zielListeId ?? aktiveListe?.id;
      if (!aktiverBenutzer || !listeId) {
        throw new ApiError(400, 'Keine aktive Liste ausgewählt.');
      }

      setSpeichert(true);
      setAktionsFehler('');
      try {
        if (daten.id) {
          const updateDaten: EintragUpdateDaten = {
            name: daten.name,
            kategorie: daten.kategorie,
            standort: daten.standort,
            aufgabe: daten.aufgabe,
            intervall: daten.intervall,
            foto: daten.foto,
            zuletztErledigtAm: daten.zuletztErledigtAm,
            zuletztErledigtVon: daten.zuletztErledigtVon,
            abgedecktBis: daten.abgedecktBis ?? null,
          };
          const aktualisiert = await aktualisiereEintrag(listeId, daten.id, updateDaten);
          setListen((vorher) =>
            vorher.map((l) =>
              l.id === listeId
                ? {
                    ...l,
                    eintraege: l.eintraege.map((e) =>
                      e.id === aktualisiert.id ? aktualisiert : e,
                    ),
                  }
                : l,
            ),
          );
          setMeldung('Änderungen gespeichert.');
          return aktualisiert;
        }

        const neuDaten: NeuerEintragDaten = {
          name: daten.name,
          kategorie: daten.kategorie,
          standort: daten.standort,
          aufgabe: daten.aufgabe,
          intervall: daten.intervall,
          ...(daten.foto ? { foto: daten.foto } : {}),
        };
        const erstellt = await erstelleEintrag(listeId, neuDaten);
        setListen((vorher) =>
          vorher.map((l) =>
            l.id === listeId ? { ...l, eintraege: [erstellt, ...l.eintraege] } : l,
          ),
        );
        setMeldung(`${erstellt.name} wurde hinzugefügt.`);
        return erstellt;
      } finally {
        setSpeichert(false);
      }
    },
    [aktiverBenutzer, aktiveListe],
  );

  const eintragLoeschen = useCallback(
    async (eintragId: string, zielListeId?: string): Promise<boolean> => {
      const liste = zielListeId
        ? listen.find((l) => l.id === zielListeId) ?? aktiveListe
        : aktiveListe;
      if (!aktiverBenutzer || !liste) return false;
      const ziel = liste.eintraege.find((e) => e.id === eintragId);

      setSpeichert(true);
      setAktionsFehler('');
      try {
        await loescheEintrag(liste.id, eintragId);
        setListen((vorher) =>
          vorher.map((l) =>
            l.id === liste.id
              ? { ...l, eintraege: l.eintraege.filter((e) => e.id !== eintragId) }
              : l,
          ),
        );
        setMeldung(`${ziel?.name ?? 'Eintrag'} wurde gelöscht.`);
        return true;
      } catch (err) {
        setAktionsFehler(fehlerTextAusUnknown(err, 'Eintrag konnte nicht gelöscht werden.'));
        return false;
      } finally {
        setSpeichert(false);
      }
    },
    [aktiverBenutzer, aktiveListe, listen],
  );

  const neueListeErstellen = useCallback(
    async (name: string, beschreibung: string): Promise<PflegeListe> => {
      setSpeichert(true);
      setAktionsFehler('');
      try {
        const neueListe = await erstelleListe(name, beschreibung || undefined);
        setListen((vorher) => [...vorher, neueListe]);
        aktualisiereAktiveListeId(neueListe.id);
        setMeldung(`Liste "${neueListe.name}" wurde erstellt.`);
        return neueListe;
      } finally {
        setSpeichert(false);
      }
    },
    [aktualisiereAktiveListeId],
  );

  const listeBeitreten = useCallback(
    async (code: string): Promise<PflegeListe> => {
      setSpeichert(true);
      setAktionsFehler('');
      try {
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
      } finally {
        setSpeichert(false);
      }
    },
    [aktualisiereAktiveListeId],
  );

  const listenNameSpeichern = useCallback(async (listeId: string, neuerName: string) => {
    setSpeichert(true);
    setAktionsFehler('');
    try {
      const aktualisiert = await aktualisiereListe(listeId, { name: neuerName });
      setListen((vorher) => vorher.map((l) => (l.id === listeId ? aktualisiert : l)));
    } finally {
      setSpeichert(false);
    }
  }, []);

  const codeEinstellungenAendern = useCallback(
    async (listeId: string, einstellungen: CodeEinstellungen) => {
      setSpeichert(true);
      setAktionsFehler('');
      try {
        const aktualisiert = await aktualisiereListe(listeId, {
          codeEinstellungen: einstellungen,
        });
        setListen((vorher) => vorher.map((l) => (l.id === listeId ? aktualisiert : l)));
      } finally {
        setSpeichert(false);
      }
    },
    [],
  );

  const codeGenerieren = useCallback(async (listeId: string): Promise<Zugangscode> => {
    setSpeichert(true);
    setAktionsFehler('');
    try {
      const neuerCode = await generiereCodeApi(listeId);
      setListen((vorher) =>
        vorher.map((l) =>
          l.id === listeId ? { ...l, zugangscodes: [neuerCode, ...l.zugangscodes] } : l,
        ),
      );
      setMeldung(`Neuer Zugangscode ${neuerCode.code} erstellt.`);
      return neuerCode;
    } finally {
      setSpeichert(false);
    }
  }, []);

  const codeEntfernen = useCallback(async (listeId: string, codeId: string) => {
    setSpeichert(true);
    setAktionsFehler('');
    try {
      await loescheCodeApi(listeId, codeId);
      setListen((vorher) =>
        vorher.map((l) =>
          l.id === listeId
            ? { ...l, zugangscodes: l.zugangscodes.filter((c) => c.id !== codeId) }
            : l,
        ),
      );
      setMeldung('Zugangscode wurde entfernt und ist ab sofort ungültig.');
    } finally {
      setSpeichert(false);
    }
  }, []);

  const mitgliedEntfernen = useCallback(
    async (listeId: string, userId: string): Promise<{ selbstVerlassen: boolean }> => {
      if (!aktiverBenutzer) {
        return { selbstVerlassen: false };
      }
      const zielListe = listen.find((l) => l.id === listeId);
      const entferntesMitglied = zielListe?.mitglieder.find((m) => m.userId === userId);

      setSpeichert(true);
      setAktionsFehler('');
      try {
        await entferneMitgliedApi(listeId, userId);

        if (userId === aktiverBenutzer.id) {
          const restListen = listen.filter((l) => l.id !== listeId);
          setListen(restListen);
          aktualisiereAktiveListeId(restListen[0]?.id ?? '');
          setMeldung(`Du hast die Liste "${zielListe?.name ?? ''}" verlassen.`);
          return { selbstVerlassen: true };
        }

        setListen((vorher) =>
          vorher.map((l) =>
            l.id === listeId
              ? { ...l, mitglieder: l.mitglieder.filter((m) => m.userId !== userId) }
              : l,
          ),
        );
        setMeldung(`${entferntesMitglied?.name ?? 'Mitglied'} wurde aus der Liste entfernt.`);
        return { selbstVerlassen: false };
      } finally {
        setSpeichert(false);
      }
    },
    [aktiverBenutzer, aktualisiereAktiveListeId, listen],
  );

  return {
    aktiverBenutzer,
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
    listeWaehlen,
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
    codeEinstellungenAendern,
    codeGenerieren,
    codeEntfernen,
    mitgliedEntfernen,
  };
}
