/**
 * Zentraler Zustandskontext für die mobile App. Er verwaltet Anmeldung,
 * aktive Liste, API-Synchronisation (auch beim Zurückkehren auf den Screen),
 * Status- und Rückgängig-Banner sowie den minütlichen Fälligkeits-Ticker.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  abmelden,
  aendereMitgliedRolleApi,
  aktualisiereEintrag,
  aktualisiereListe,
  anmelden,
  ApiError,
  entferneMitgliedApi,
  erstelleEintrag,
  erstelleListe,
  generiereCodeApi,
  holeAktuellenBenutzer,
  holeAppKonfiguration,
  holeEintrag,
  holeListen,
  ladeBildHoch,
  loescheCodeApi,
  loescheEintrag,
  loescheListeApi,
  markiereErledigtApi,
  registrieren,
  treteListeBei,
} from '../api';
import type { NeuerEintragDaten } from '../api';
import type {
  Benutzer,
  CodeEinstellungen,
  MitgliedRolle,
  PflegeEintrag,
  PflegeListe,
  Zugangscode,
} from '../domain/types';

export interface EintragSpeicherEingabe extends Omit<NeuerEintragDaten, 'foto'> {
  id?: string;
  foto?: string | null;
  lokalesFotoUri?: string;
  lokalesFotoMime?: string | null;
  zuletztErledigtAm?: string;
  zuletztErledigtVon?: string;
  abgedecktBis?: string | null;
}

export interface RueckgaengigDaten {
  listeId: string;
  eintrag: PflegeEintrag;
}

interface PflegeContextWert {
  benutzer: Benutzer | null;
  demoAktiv: boolean;
  listen: PflegeListe[];
  aktiveListe: PflegeListe | null;
  laedt: boolean;
  aktualisiert: boolean;
  speichert: boolean;
  ladeFehler: string;
  aktionsFehler: string;
  meldung: string;
  rueckgaengigDaten: RueckgaengigDaten | null;
  jetzt: Date;
  initialLaden: () => Promise<void>;
  listenAktualisieren: () => Promise<void>;
  listeWaehlen: (listeId: string) => void;
  meldungSchliessen: () => void;
  aktionsFehlerSchliessen: () => void;
  findeEintragMitListe: (
    eintragId: string,
    listeId?: string,
  ) => { eintrag: PflegeEintrag; liste: PflegeListe } | null;
  eintragVomServerLaden: (listeId: string, eintragId: string) => Promise<PflegeEintrag>;
  benutzerAnmelden: (kennung: string, passwort: string) => Promise<Benutzer>;
  benutzerRegistrieren: (name: string, email: string, passwort: string) => Promise<Benutzer>;
  benutzerAbmelden: () => Promise<void>;
  erledigtMarkieren: (eintragId: string, zielListeId?: string) => Promise<boolean>;
  rueckgaengigMachen: () => Promise<void>;
  eintragSpeichern: (
    eingabe: EintragSpeicherEingabe,
    zielListeId?: string,
  ) => Promise<PflegeEintrag>;
  eintragLoeschen: (eintragId: string, zielListeId?: string) => Promise<boolean>;
  neueListeErstellen: (name: string, beschreibung: string) => Promise<PflegeListe>;
  listeBeitreten: (code: string) => Promise<PflegeListe>;
  listenNameSpeichern: (listeId: string, neuerName: string) => Promise<void>;
  listeLoeschen: (listeId: string) => Promise<boolean>;
  codeEinstellungenAendern: (
    listeId: string,
    einstellungen: CodeEinstellungen,
  ) => Promise<void>;
  codeGenerieren: (listeId: string) => Promise<Zugangscode>;
  codeEntfernen: (listeId: string, codeId: string) => Promise<void>;
  mitgliedRolleAendern: (
    listeId: string,
    userId: string,
    rolle: MitgliedRolle,
  ) => Promise<void>;
  mitgliedEntfernen: (
    listeId: string,
    userId: string,
  ) => Promise<{ selbstVerlassen: boolean }>;
}

const PflegeContext = createContext<PflegeContextWert | null>(null);

function fehlerText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

export function PflegeProvider({ children }: { children: React.ReactNode }) {
  const [benutzer, setBenutzer] = useState<Benutzer | null>(null);
  const [demoAktiv, setDemoAktiv] = useState(false);
  const [listen, setListen] = useState<PflegeListe[]>([]);
  const [aktiveListeId, setAktiveListeId] = useState('');
  const [laedt, setLaedt] = useState(true);
  const [aktualisiert, setAktualisiert] = useState(false);
  const [speichert, setSpeichert] = useState(false);
  const [ladeFehler, setLadeFehler] = useState('');
  const [aktionsFehler, setAktionsFehler] = useState('');
  const [meldung, setMeldung] = useState('');
  const [rueckgaengigDaten, setRueckgaengigDaten] = useState<RueckgaengigDaten | null>(null);
  const [jetzt, setJetzt] = useState<Date>(() => new Date());

  const aktiveListeIdRef = useRef(aktiveListeId);
  aktiveListeIdRef.current = aktiveListeId;

  const ladeDemoStatus = useCallback(async (): Promise<boolean> => {
    try {
      const konfig = await holeAppKonfiguration();
      return konfig.demoAktiv === true;
    } catch {
      return false;
    }
  }, []);

  const aktualisiereListeImState = useCallback(
    (listeId: string, updater: (liste: PflegeListe) => PflegeListe) => {
      setListen((vorher) => vorher.map((l) => (l.id === listeId ? updater(l) : l)));
    },
    [],
  );

  const sitzungAblaufenLassen = useCallback(() => {
    setBenutzer(null);
    setListen([]);
    setAktiveListeId('');
    setRueckgaengigDaten(null);
    setMeldung('Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.');
  }, []);

  const mitSpeicherStatus = useCallback(
    async <T,>(
      aktion: () => Promise<T>,
      optionen: { bei401Abmelden?: boolean } = {},
    ): Promise<T> => {
      const bei401Abmelden = optionen.bei401Abmelden ?? true;
      setSpeichert(true);
      setAktionsFehler('');
      try {
        return await aktion();
      } catch (err) {
        if (bei401Abmelden && err instanceof ApiError && err.status === 401) {
          sitzungAblaufenLassen();
        }
        throw err;
      } finally {
        setSpeichert(false);
      }
    },
    [sitzungAblaufenLassen],
  );

  const waehleGueltigeListe = useCallback((neueListen: PflegeListe[]) => {
    const bisher = aktiveListeIdRef.current;
    const gueltig = neueListen.some((l) => l.id === bisher)
      ? bisher
      : (neueListen[0]?.id ?? '');
    setAktiveListeId(gueltig);
  }, []);

  const initialLaden = useCallback(async () => {
    setLaedt(true);
    setLadeFehler('');
    try {
      const aktiver = await holeAktuellenBenutzer();
      const geladeneListen = await holeListen();
      setBenutzer(aktiver);
      setListen(geladeneListen);
      waehleGueltigeListe(geladeneListen);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setBenutzer(null);
        setListen([]);
        setAktiveListeId('');
        setDemoAktiv(await ladeDemoStatus());
      } else {
        setLadeFehler(
          fehlerText(
            err,
            'Die Daten konnten nicht vom Server geladen werden. Bitte versuche es erneut.',
          ),
        );
      }
    } finally {
      setLaedt(false);
    }
  }, [ladeDemoStatus, waehleGueltigeListe]);

  const listenAktualisieren = useCallback(async () => {
    setAktualisiert(true);
    try {
      const geladeneListen = await holeListen();
      setListen(geladeneListen);
      waehleGueltigeListe(geladeneListen);
      setLadeFehler('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setBenutzer(null);
        setListen([]);
        setAktiveListeId('');
      } else {
        setLadeFehler(
          fehlerText(
            err,
            'Die Daten konnten nicht aktualisiert werden. Bitte versuche es erneut.',
          ),
        );
      }
    } finally {
      setAktualisiert(false);
    }
  }, [waehleGueltigeListe]);

  useEffect(() => {
    void initialLaden();
  }, [initialLaden]);

  // Minütlicher Ticker hält Fälligkeitsstatus und Fortschrittsringe live aktuell
  useEffect(() => {
    const timer = setInterval(() => setJetzt(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const aktiveListe = listen.find((l) => l.id === aktiveListeId) ?? listen[0] ?? null;

  const findeEintragMitListe = useCallback(
    (eintragId: string, listeId?: string): { eintrag: PflegeEintrag; liste: PflegeListe } | null => {
      if (listeId) {
        const zielListe = listen.find((l) => l.id === listeId);
        const treffer = zielListe?.eintraege.find((e) => e.id === eintragId);
        if (zielListe && treffer) return { eintrag: treffer, liste: zielListe };
      }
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

  const eintragVomServerLaden = useCallback(
    async (listeId: string, eintragId: string): Promise<PflegeEintrag> => {
      const eintrag = await holeEintrag(listeId, eintragId);
      aktualisiereListeImState(listeId, (l) => {
        const existiert = l.eintraege.some((e) => e.id === eintrag.id);
        return {
          ...l,
          eintraege: existiert
            ? l.eintraege.map((e) => (e.id === eintrag.id ? eintrag : e))
            : [eintrag, ...l.eintraege],
        };
      });
      return eintrag;
    },
    [aktualisiereListeImState],
  );

  const benutzerAnmelden = useCallback(
    async (kennung: string, passwort: string): Promise<Benutzer> =>
      mitSpeicherStatus(
        async () => {
          const angemeldeter = await anmelden(kennung, passwort);
          const geladeneListen = await holeListen();
          setBenutzer(angemeldeter);
          setListen(geladeneListen);
          setAktiveListeId(geladeneListen[0]?.id ?? '');
          setLadeFehler('');
          setRueckgaengigDaten(null);
          setMeldung(`Angemeldet als ${angemeldeter.name}.`);
          return angemeldeter;
        },
        { bei401Abmelden: false },
      ),
    [mitSpeicherStatus],
  );

  const benutzerRegistrieren = useCallback(
    async (name: string, email: string, passwort: string): Promise<Benutzer> =>
      mitSpeicherStatus(
        async () => {
          const neuer = await registrieren(name, email, passwort);
          setBenutzer(neuer);
          setListen([]);
          setAktiveListeId('');
          setLadeFehler('');
          setRueckgaengigDaten(null);
          setMeldung(`Konto für ${neuer.name} erstellt.`);
          return neuer;
        },
        { bei401Abmelden: false },
      ),
    [mitSpeicherStatus],
  );

  const benutzerAbmelden = useCallback(async () => {
    await mitSpeicherStatus(
      async () => {
        try {
          await abmelden();
        } catch (err) {
          setAktionsFehler(fehlerText(err, 'Abmeldung fehlgeschlagen.'));
        } finally {
          setBenutzer(null);
          setListen([]);
          setAktiveListeId('');
          setRueckgaengigDaten(null);
          setLadeFehler('');
          setDemoAktiv(await ladeDemoStatus());
          setMeldung('Du wurdest abgemeldet.');
        }
      },
      { bei401Abmelden: false },
    );
  }, [ladeDemoStatus, mitSpeicherStatus]);

  const erledigtMarkieren = useCallback(
    async (eintragId: string, zielListeId?: string): Promise<boolean> => {
      const liste = zielListeId
        ? (listen.find((l) => l.id === zielListeId) ?? aktiveListe)
        : aktiveListe;
      if (!benutzer || !liste) return false;
      const bisher = liste.eintraege.find((e) => e.id === eintragId);
      if (!bisher) return false;

      return mitSpeicherStatus(async () => {
        try {
          const aktualisierter = await markiereErledigtApi(liste.id, eintragId);
          aktualisiereListeImState(liste.id, (l) => ({
            ...l,
            eintraege: l.eintraege.map((e) => (e.id === eintragId ? aktualisierter : e)),
          }));
          setRueckgaengigDaten({ listeId: liste.id, eintrag: bisher });
          setMeldung(`${bisher.name} wurde von ${benutzer.name} als erledigt markiert.`);
          return true;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            sitzungAblaufenLassen();
            return false;
          }
          setAktionsFehler(fehlerText(err, 'Status konnte nicht gespeichert werden.'));
          return false;
        }
      });
    },
    [aktiveListe, aktualisiereListeImState, benutzer, listen, mitSpeicherStatus, sitzungAblaufenLassen],
  );

  const rueckgaengigMachen = useCallback(async () => {
    if (!rueckgaengigDaten) return;
    const { listeId, eintrag } = rueckgaengigDaten;

    await mitSpeicherStatus(async () => {
      try {
        const wiederhergestellt = await aktualisiereEintrag(listeId, eintrag.id, {
          name: eintrag.name,
          kategorie: eintrag.kategorie,
          standort: eintrag.standort,
          aufgabe: eintrag.aufgabe,
          intervall: eintrag.intervall,
          foto: eintrag.foto ?? null,
          zuletztErledigtAm: eintrag.zuletztErledigtAm,
          zuletztErledigtVon: eintrag.zuletztErledigtVon,
          abgedecktBis: eintrag.abgedecktBis ?? null,
        });
        aktualisiereListeImState(listeId, (l) => ({
          ...l,
          eintraege: l.eintraege.map((e) => (e.id === eintrag.id ? wiederhergestellt : e)),
        }));
        setMeldung(`Änderung für ${eintrag.name} rückgängig gemacht.`);
        setRueckgaengigDaten(null);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          sitzungAblaufenLassen();
          return;
        }
        setAktionsFehler(fehlerText(err, 'Änderung konnte nicht rückgängig gemacht werden.'));
      }
    });
  }, [aktualisiereListeImState, mitSpeicherStatus, rueckgaengigDaten, sitzungAblaufenLassen]);

  const eintragSpeichern = useCallback(
    async (eingabe: EintragSpeicherEingabe, zielListeId?: string): Promise<PflegeEintrag> => {
      const liste = zielListeId
        ? (listen.find((l) => l.id === zielListeId) ?? aktiveListe)
        : aktiveListe;
      if (!benutzer || !liste) {
        throw new Error('Keine aktive Liste ausgewählt.');
      }

      return mitSpeicherStatus(async () => {
        let fotoWert: string | null | undefined = eingabe.foto;
        if (eingabe.lokalesFotoUri) {
          const upload = await ladeBildHoch(
            liste.id,
            eingabe.lokalesFotoUri,
            eingabe.lokalesFotoMime,
          );
          fotoWert = upload.url;
        }

        if (eingabe.id) {
          const aktualisierter = await aktualisiereEintrag(liste.id, eingabe.id, {
            name: eingabe.name,
            kategorie: eingabe.kategorie,
            standort: eingabe.standort,
            aufgabe: eingabe.aufgabe,
            intervall: eingabe.intervall,
            foto: fotoWert ?? null,
            zuletztErledigtAm: eingabe.zuletztErledigtAm,
            zuletztErledigtVon: eingabe.zuletztErledigtVon,
            abgedecktBis: eingabe.abgedecktBis ?? null,
          });
          aktualisiereListeImState(liste.id, (l) => ({
            ...l,
            eintraege: l.eintraege.map((e) => (e.id === aktualisierter.id ? aktualisierter : e)),
          }));
          setRueckgaengigDaten(null);
          setMeldung(`Änderungen an "${aktualisierter.name}" gespeichert.`);
          return aktualisierter;
        }

        const erstellter = await erstelleEintrag(liste.id, {
          name: eingabe.name,
          kategorie: eingabe.kategorie,
          standort: eingabe.standort,
          aufgabe: eingabe.aufgabe,
          intervall: eingabe.intervall,
          ...(typeof fotoWert === 'string' ? { foto: fotoWert } : {}),
        });
        aktualisiereListeImState(liste.id, (l) => ({
          ...l,
          eintraege: [erstellter, ...l.eintraege],
        }));
        setRueckgaengigDaten(null);
        setMeldung(`"${erstellter.name}" wurde angelegt.`);
        return erstellter;
      });
    },
    [aktiveListe, aktualisiereListeImState, benutzer, listen, mitSpeicherStatus],
  );

  const eintragLoeschen = useCallback(
    async (eintragId: string, zielListeId?: string): Promise<boolean> => {
      const liste = zielListeId
        ? (listen.find((l) => l.id === zielListeId) ?? aktiveListe)
        : aktiveListe;
      if (!benutzer || !liste) return false;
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
          if (err instanceof ApiError && err.status === 401) {
            sitzungAblaufenLassen();
            return false;
          }
          setAktionsFehler(fehlerText(err, 'Eintrag konnte nicht gelöscht werden.'));
          return false;
        }
      });
    },
    [aktiveListe, aktualisiereListeImState, benutzer, listen, mitSpeicherStatus, sitzungAblaufenLassen],
  );

  const neueListeErstellen = useCallback(
    async (name: string, beschreibung: string): Promise<PflegeListe> =>
      mitSpeicherStatus(async () => {
        const neueListe = await erstelleListe(name, beschreibung || undefined);
        setListen((vorher) => [...vorher, neueListe]);
        setAktiveListeId(neueListe.id);
        setMeldung(`Liste "${neueListe.name}" wurde erstellt.`);
        return neueListe;
      }),
    [mitSpeicherStatus],
  );

  const listeBeitreten = useCallback(
    async (code: string): Promise<PflegeListe> =>
      mitSpeicherStatus(async () => {
        const beigetretene = await treteListeBei(code);
        setListen((vorher) => {
          const existiert = vorher.some((l) => l.id === beigetretene.id);
          return existiert
            ? vorher.map((l) => (l.id === beigetretene.id ? beigetretene : l))
            : [...vorher, beigetretene];
        });
        setAktiveListeId(beigetretene.id);
        setMeldung(`Du bist der Liste "${beigetretene.name}" beigetreten.`);
        return beigetretene;
      }),
    [mitSpeicherStatus],
  );

  const listenNameSpeichern = useCallback(
    async (listeId: string, neuerName: string) =>
      mitSpeicherStatus(async () => {
        const aktualisierte = await aktualisiereListe(listeId, { name: neuerName });
        aktualisiereListeImState(listeId, () => aktualisierte);
        setMeldung(`Listenname zu "${aktualisierte.name}" geändert.`);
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
        setAktiveListeId(restListen[0]?.id ?? '');
        setRueckgaengigDaten((prev) => (prev?.listeId === listeId ? null : prev));
        setMeldung(`Liste "${zielListe?.name ?? ''}" wurde dauerhaft gelöscht.`);
        return true;
      });
    },
    [listen, mitSpeicherStatus],
  );

  const codeEinstellungenAendern = useCallback(
    async (listeId: string, einstellungen: CodeEinstellungen) =>
      mitSpeicherStatus(async () => {
        const aktualisierte = await aktualisiereListe(listeId, {
          codeEinstellungen: einstellungen,
        });
        aktualisiereListeImState(listeId, () => aktualisierte);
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
        const aktualisierte = await aendereMitgliedRolleApi(listeId, userId, rolle);
        aktualisiereListeImState(listeId, () => aktualisierte);
        const mitglied = aktualisierte.mitglieder.find((m) => m.userId === userId);
        setMeldung(
          `${mitglied?.name ?? 'Mitglied'} hat jetzt die Rolle "${rolle === 'admin' ? 'Verwaltung' : 'Mitglied'}".`,
        );
      }),
    [aktualisiereListeImState, mitSpeicherStatus],
  );

  const mitgliedEntfernen = useCallback(
    async (listeId: string, userId: string): Promise<{ selbstVerlassen: boolean }> => {
      if (!benutzer) return { selbstVerlassen: false };
      const zielListe = listen.find((l) => l.id === listeId);
      const entferntes = zielListe?.mitglieder.find((m) => m.userId === userId);

      return mitSpeicherStatus(async () => {
        await entferneMitgliedApi(listeId, userId);

        if (userId === benutzer.id) {
          const restListen = listen.filter((l) => l.id !== listeId);
          setListen(restListen);
          setAktiveListeId(restListen[0]?.id ?? '');
          setRueckgaengigDaten((prev) => (prev?.listeId === listeId ? null : prev));
          setMeldung(`Du hast die Liste "${zielListe?.name ?? ''}" verlassen.`);
          return { selbstVerlassen: true };
        }

        aktualisiereListeImState(listeId, (l) => ({
          ...l,
          mitglieder: l.mitglieder.filter((m) => m.userId !== userId),
        }));
        setMeldung(`${entferntes?.name ?? 'Mitglied'} wurde aus der Liste entfernt.`);
        return { selbstVerlassen: false };
      });
    },
    [aktualisiereListeImState, benutzer, listen, mitSpeicherStatus],
  );

  return (
    <PflegeContext.Provider
      value={{
        benutzer,
        demoAktiv,
        listen,
        aktiveListe,
        laedt,
        aktualisiert,
        speichert,
        ladeFehler,
        aktionsFehler,
        meldung,
        rueckgaengigDaten,
        jetzt,
        initialLaden,
        listenAktualisieren,
        listeWaehlen: setAktiveListeId,
        meldungSchliessen: () => {
          setMeldung('');
          setRueckgaengigDaten(null);
        },
        aktionsFehlerSchliessen: () => setAktionsFehler(''),
        findeEintragMitListe,
        eintragVomServerLaden,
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
      }}
    >
      {children}
    </PflegeContext.Provider>
  );
}

export function usePflege(): PflegeContextWert {
  const kontext = useContext(PflegeContext);
  if (!kontext) {
    throw new Error('usePflege muss innerhalb von PflegeProvider verwendet werden.');
  }
  return kontext;
}
