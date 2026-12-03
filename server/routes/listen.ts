import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { erstelleAnmeldungPruefen, holeAngemeldetenBenutzer } from '../auth.ts';
import { generiereZugangscode, istCodeGueltig, normalisiereCodeEingabe } from '../codes.ts';
import { markiereEintragErledigt } from '../intervall.ts';
import type { PflegeStore } from '../store.ts';
import type { ListenMitgliedDokument, PflegeEintrag, PflegeListeDokument, Zugangscode } from '../types.ts';
import {
  validiereBeitrittCode,
  validiereEintragInput,
  validiereIdParameter,
  validiereListeUpdate,
  validiereNeueListe,
} from '../validation.ts';

function findeMitglied(liste: PflegeListeDokument, userId: string): ListenMitgliedDokument | undefined {
  return liste.mitglieder.find((m) => m.userId === userId);
}

/** Erstellt den Router fuer geschuetzte Listen-, Eintrags-, Code- und Mitglieder-Endpunkte unter /api/listen. */
export function erstelleListenRouter(store: PflegeStore): Router {
  const router = Router();
  const anmeldungPruefen = erstelleAnmeldungPruefen(store);

  router.use(anmeldungPruefen);

  // GET /api/listen
  router.get('/', async (req, res, next) => {
    void req;
    try {
      const benutzer = holeAngemeldetenBenutzer(res);
      const listen = await store.findeListenFuerBenutzer(benutzer.id);
      res.status(200).json(listen);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen
  router.post('/', async (req, res, next) => {
    try {
      const geprueft = validiereNeueListe(req.body);
      if (!geprueft.ok) {
        res.status(400).json({ error: geprueft.fehler });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      const jetztIso = new Date().toISOString();
      const neueListe: PflegeListeDokument = {
        id: `liste-${randomUUID()}`,
        name: geprueft.wert.name,
        mitglieder: [
          {
            userId: benutzer.id,
            rolle: 'admin',
            beigetretenAm: jetztIso,
          },
        ],
        codeEinstellungen: geprueft.wert.codeEinstellungen,
        zugangscodes: [],
        eintraege: [],
      };
      if (geprueft.wert.beschreibung !== undefined) {
        neueListe.beschreibung = geprueft.wert.beschreibung;
      }

      await store.erstelleListe(neueListe);
      const antwort = await store.reichereListeAn(neueListe, benutzer.id);
      res.status(201).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/beitreten (bewusst VOR /:listeId registriert)
  router.post('/beitreten', async (req, res, next) => {
    try {
      const geprueft = validiereBeitrittCode(req.body);
      if (!geprueft.ok) {
        res.status(400).json({ error: geprueft.fehler });
        return;
      }

      const normCode = normalisiereCodeEingabe(geprueft.wert);
      const liste = await store.findeListeNachZugangscode(normCode);
      if (!liste) {
        res.status(404).json({ error: 'Zugangscode wurde nicht gefunden.' });
        return;
      }

      const gefundenerCode = liste.zugangscodes.find(
        (c) => normalisiereCodeEingabe(c.code) === normCode,
      );
      if (!gefundenerCode) {
        res.status(404).json({ error: 'Zugangscode wurde nicht gefunden.' });
        return;
      }

      const jetzt = new Date();
      if (!istCodeGueltig(gefundenerCode, liste.codeEinstellungen, jetzt)) {
        res.status(400).json({ error: 'Dieser Zugangscode ist abgelaufen.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      if (findeMitglied(liste, benutzer.id)) {
        res.status(409).json({ error: 'Du bist bereits Mitglied dieser Liste.' });
        return;
      }

      const aktualisierteCodes = liste.codeEinstellungen.einmalig
        ? liste.zugangscodes.filter((c) => c.id !== gefundenerCode.id)
        : liste.zugangscodes;

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        mitglieder: [
          ...liste.mitglieder,
          {
            userId: benutzer.id,
            rolle: 'mitglied',
            beigetretenAm: jetzt.toISOString(),
          },
        ],
        zugangscodes: aktualisierteCodes,
      };

      await store.aktualisiereListe(aktualisierteListe);
      const antwort = await store.reichereListeAn(aktualisierteListe, benutzer.id);
      res.status(200).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // PATCH /api/listen/:listeId (nur Admin)
  router.patch('/:listeId', async (req, res, next) => {
    try {
      const idPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!idPruefung.ok) {
        res.status(400).json({ error: idPruefung.fehler });
        return;
      }

      const bodyPruefung = validiereListeUpdate(req.body);
      if (!bodyPruefung.ok) {
        res.status(400).json({ error: bodyPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(idPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      const mitglied = findeMitglied(liste, benutzer.id);
      if (!mitglied || mitglied.rolle !== 'admin') {
        res.status(403).json({ error: 'Nur Verwalter dürfen die Listeneinstellungen ändern.' });
        return;
      }

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        name: bodyPruefung.wert.name ?? liste.name,
        codeEinstellungen: bodyPruefung.wert.codeEinstellungen ?? liste.codeEinstellungen,
      };

      if (bodyPruefung.wert.beschreibung === null) {
        delete aktualisierteListe.beschreibung;
      } else if (bodyPruefung.wert.beschreibung !== undefined) {
        aktualisierteListe.beschreibung = bodyPruefung.wert.beschreibung;
      }

      await store.aktualisiereListe(aktualisierteListe);
      const antwort = await store.reichereListeAn(aktualisierteListe, benutzer.id);
      res.status(200).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/:listeId/eintraege (alle Listenmitglieder)
  router.post('/:listeId/eintraege', async (req, res, next) => {
    try {
      const idPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!idPruefung.ok) {
        res.status(400).json({ error: idPruefung.fehler });
        return;
      }

      const bodyPruefung = validiereEintragInput(req.body);
      if (!bodyPruefung.ok) {
        res.status(400).json({ error: bodyPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(idPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      if (!findeMitglied(liste, benutzer.id)) {
        res.status(403).json({ error: 'Kein Zugriff auf diese Liste.' });
        return;
      }

      const input = bodyPruefung.wert;
      const neuerEintrag: PflegeEintrag = {
        id: `eintrag-${randomUUID()}`,
        name: input.name,
        kategorie: input.kategorie,
        standort: input.standort,
        aufgabe: input.aufgabe,
        intervall: input.intervall,
        zuletztErledigtAm: input.zuletztErledigtAm ?? new Date().toISOString(),
        zuletztErledigtVon: input.zuletztErledigtVon ?? benutzer.name,
      };
      if (input.foto !== undefined) {
        neuerEintrag.foto = input.foto;
      }
      if (typeof input.abgedecktBis === 'string') {
        neuerEintrag.abgedecktBis = input.abgedecktBis;
      }

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        eintraege: [neuerEintrag, ...liste.eintraege],
      };

      await store.aktualisiereListe(aktualisierteListe);
      res.status(201).json(neuerEintrag);
    } catch (fehler) {
      next(fehler);
    }
  });

  // GET /api/listen/:listeId/eintraege/:eintragId (alle Listenmitglieder)
  router.get('/:listeId/eintraege/:eintragId', async (req, res, next) => {
    try {
      const listeIdPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!listeIdPruefung.ok) {
        res.status(400).json({ error: listeIdPruefung.fehler });
        return;
      }
      const eintragIdPruefung = validiereIdParameter(req.params.eintragId, 'Eintrags-ID');
      if (!eintragIdPruefung.ok) {
        res.status(400).json({ error: eintragIdPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(listeIdPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      if (!findeMitglied(liste, benutzer.id)) {
        res.status(403).json({ error: 'Kein Zugriff auf diese Liste.' });
        return;
      }

      const eintrag = liste.eintraege.find((e) => e.id === eintragIdPruefung.wert);
      if (!eintrag) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      res.status(200).json(eintrag);
    } catch (fehler) {
      next(fehler);
    }
  });

  // PUT /api/listen/:listeId/eintraege/:eintragId (alle Listenmitglieder)
  router.put('/:listeId/eintraege/:eintragId', async (req, res, next) => {
    try {
      const listeIdPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!listeIdPruefung.ok) {
        res.status(400).json({ error: listeIdPruefung.fehler });
        return;
      }
      const eintragIdPruefung = validiereIdParameter(req.params.eintragId, 'Eintrags-ID');
      if (!eintragIdPruefung.ok) {
        res.status(400).json({ error: eintragIdPruefung.fehler });
        return;
      }

      const bodyPruefung = validiereEintragInput(req.body);
      if (!bodyPruefung.ok) {
        res.status(400).json({ error: bodyPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(listeIdPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      if (!findeMitglied(liste, benutzer.id)) {
        res.status(403).json({ error: 'Kein Zugriff auf diese Liste.' });
        return;
      }

      const bisher = liste.eintraege.find((e) => e.id === eintragIdPruefung.wert);
      if (!bisher) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      const input = bodyPruefung.wert;
      const aktualisiert: PflegeEintrag = {
        id: bisher.id,
        name: input.name,
        kategorie: input.kategorie,
        standort: input.standort,
        aufgabe: input.aufgabe,
        intervall: input.intervall,
        zuletztErledigtAm: input.zuletztErledigtAm ?? bisher.zuletztErledigtAm,
        zuletztErledigtVon: input.zuletztErledigtVon ?? bisher.zuletztErledigtVon,
      };

      if (input.foto !== undefined) {
        aktualisiert.foto = input.foto;
      }

      if (typeof input.abgedecktBis === 'string') {
        aktualisiert.abgedecktBis = input.abgedecktBis;
      } else if (input.abgedecktBis === undefined && input.zuletztErledigtAm === undefined && bisher.abgedecktBis) {
        aktualisiert.abgedecktBis = bisher.abgedecktBis;
      }

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        eintraege: liste.eintraege.map((e) => (e.id === bisher.id ? aktualisiert : e)),
      };

      await store.aktualisiereListe(aktualisierteListe);
      res.status(200).json(aktualisiert);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/:listeId/eintraege/:eintragId/erledigt (alle Listenmitglieder)
  router.post('/:listeId/eintraege/:eintragId/erledigt', async (req, res, next) => {
    try {
      const listeIdPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!listeIdPruefung.ok) {
        res.status(400).json({ error: listeIdPruefung.fehler });
        return;
      }
      const eintragIdPruefung = validiereIdParameter(req.params.eintragId, 'Eintrags-ID');
      if (!eintragIdPruefung.ok) {
        res.status(400).json({ error: eintragIdPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(listeIdPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      if (!findeMitglied(liste, benutzer.id)) {
        res.status(403).json({ error: 'Kein Zugriff auf diese Liste.' });
        return;
      }

      const bisher = liste.eintraege.find((e) => e.id === eintragIdPruefung.wert);
      if (!bisher) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      const aktualisiert = markiereEintragErledigt(bisher, benutzer.name, new Date());
      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        eintraege: liste.eintraege.map((e) => (e.id === bisher.id ? aktualisiert : e)),
      };

      await store.aktualisiereListe(aktualisierteListe);
      res.status(200).json(aktualisiert);
    } catch (fehler) {
      next(fehler);
    }
  });

  // DELETE /api/listen/:listeId/eintraege/:eintragId (alle Listenmitglieder)
  router.delete('/:listeId/eintraege/:eintragId', async (req, res, next) => {
    try {
      const listeIdPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!listeIdPruefung.ok) {
        res.status(400).json({ error: listeIdPruefung.fehler });
        return;
      }
      const eintragIdPruefung = validiereIdParameter(req.params.eintragId, 'Eintrags-ID');
      if (!eintragIdPruefung.ok) {
        res.status(400).json({ error: eintragIdPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(listeIdPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      if (!findeMitglied(liste, benutzer.id)) {
        res.status(403).json({ error: 'Kein Zugriff auf diese Liste.' });
        return;
      }

      const existiert = liste.eintraege.some((e) => e.id === eintragIdPruefung.wert);
      if (!existiert) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        eintraege: liste.eintraege.filter((e) => e.id !== eintragIdPruefung.wert),
      };

      await store.aktualisiereListe(aktualisierteListe);
      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/:listeId/codes (nur Admin)
  router.post('/:listeId/codes', async (req, res, next) => {
    try {
      const listeIdPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!listeIdPruefung.ok) {
        res.status(400).json({ error: listeIdPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(listeIdPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      const mitglied = findeMitglied(liste, benutzer.id);
      if (!mitglied || mitglied.rolle !== 'admin') {
        res.status(403).json({ error: 'Nur Verwalter dürfen Zugangscodes erstellen.' });
        return;
      }

      let codeWert = generiereZugangscode();
      const vorhandeneCodes = new Set(liste.zugangscodes.map((c) => normalisiereCodeEingabe(c.code)));
      while (vorhandeneCodes.has(normalisiereCodeEingabe(codeWert))) {
        codeWert = generiereZugangscode();
      }

      const neuerCode: Zugangscode = {
        id: `code-${randomUUID()}`,
        code: codeWert,
        erstelltAm: new Date().toISOString(),
        erstelltVonName: benutzer.name,
      };

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        zugangscodes: [neuerCode, ...liste.zugangscodes],
      };

      await store.aktualisiereListe(aktualisierteListe);
      res.status(201).json(neuerCode);
    } catch (fehler) {
      next(fehler);
    }
  });

  // DELETE /api/listen/:listeId/codes/:codeId (nur Admin)
  router.delete('/:listeId/codes/:codeId', async (req, res, next) => {
    try {
      const listeIdPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!listeIdPruefung.ok) {
        res.status(400).json({ error: listeIdPruefung.fehler });
        return;
      }
      const codeIdPruefung = validiereIdParameter(req.params.codeId, 'Code-ID');
      if (!codeIdPruefung.ok) {
        res.status(400).json({ error: codeIdPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(listeIdPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      const mitglied = findeMitglied(liste, benutzer.id);
      if (!mitglied || mitglied.rolle !== 'admin') {
        res.status(403).json({ error: 'Nur Verwalter dürfen Zugangscodes entfernen.' });
        return;
      }

      const existiert = liste.zugangscodes.some((c) => c.id === codeIdPruefung.wert);
      if (!existiert) {
        res.status(404).json({ error: 'Zugangscode wurde nicht gefunden.' });
        return;
      }

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        zugangscodes: liste.zugangscodes.filter((c) => c.id !== codeIdPruefung.wert),
      };

      await store.aktualisiereListe(aktualisierteListe);
      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  // DELETE /api/listen/:listeId/mitglieder/:userId
  router.delete('/:listeId/mitglieder/:userId', async (req, res, next) => {
    try {
      const listeIdPruefung = validiereIdParameter(req.params.listeId, 'Listen-ID');
      if (!listeIdPruefung.ok) {
        res.status(400).json({ error: listeIdPruefung.fehler });
        return;
      }
      const userIdPruefung = validiereIdParameter(req.params.userId, 'Benutzer-ID');
      if (!userIdPruefung.ok) {
        res.status(400).json({ error: userIdPruefung.fehler });
        return;
      }

      const liste = await store.findeListeDokumentNachId(listeIdPruefung.wert);
      if (!liste) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      const eigenesMitglied = findeMitglied(liste, benutzer.id);
      if (!eigenesMitglied) {
        res.status(403).json({ error: 'Kein Zugriff auf diese Liste.' });
        return;
      }

      const zielUserId = userIdPruefung.wert;
      if (eigenesMitglied.rolle !== 'admin' && zielUserId !== benutzer.id) {
        res.status(403).json({ error: 'Nur Verwalter dürfen andere Mitglieder entfernen.' });
        return;
      }

      const zielMitglied = findeMitglied(liste, zielUserId);
      if (!zielMitglied) {
        res.status(404).json({ error: 'Mitglied wurde in dieser Liste nicht gefunden.' });
        return;
      }

      if (liste.mitglieder.length <= 1) {
        res.status(400).json({ error: 'Das letzte Mitglied kann nicht aus der Liste entfernt werden.' });
        return;
      }

      const anzahlAdmins = liste.mitglieder.filter((m) => m.rolle === 'admin').length;
      if (zielMitglied.rolle === 'admin' && anzahlAdmins <= 1) {
        res.status(400).json({
          error: 'Die einzige Verwaltungsperson kann nicht entfernt werden, solange weitere Mitglieder existieren.',
        });
        return;
      }

      const aktualisierteListe: PflegeListeDokument = {
        ...liste,
        mitglieder: liste.mitglieder.filter((m) => m.userId !== zielUserId),
      };

      await store.aktualisiereListe(aktualisierteListe);
      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  return router;
}
