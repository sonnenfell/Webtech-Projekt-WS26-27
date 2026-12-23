import { randomUUID } from 'node:crypto';
import express, { Router } from 'express';
import type { RequestHandler, Response } from 'express';
import { generiereZugangscode, normalisiereCodeEingabe } from '../../shared/codes.ts';
import { markiereEintragErledigt } from '../../shared/intervall.ts';
import { erstelleAnmeldungPruefen, holeAngemeldetenBenutzer } from '../auth.ts';
import { erstelleRateLimiter } from '../rateLimit.ts';
import type { RateLimitOptionen } from '../rateLimit.ts';
import type { PflegeStore } from '../store.ts';
import type {
  BenutzerOeffentlich,
  BildContentType,
  BildDokument,
  ListenMitgliedDokument,
  PflegeEintrag,
  PflegeListeDokument,
  Zugangscode,
} from '../types.ts';
import {
  BILD_UPLOAD_TTL_MS,
  ERLAUBTE_BILD_TYPEN,
  extrahiereBildId,
  MAX_BILD_BYTES,
  MAX_BILDER_PRO_LISTE,
  MAX_UNVERKNUEPFTE_BILDER_PRO_LISTE,
  validiereBeitrittCode,
  validiereBildBytes,
  validiereEintragInput,
  validiereIdParameter,
  validiereListeUpdate,
  validiereMitgliedRolleUpdate,
  validiereNeueListe,
} from '../validation.ts';

export interface ListenRouterOptionen {
  rateLimit?: RateLimitOptionen | false;
}

const STANDARD_BEITRITT_LIMIT: RateLimitOptionen = {
  fensterMs: 15 * 60 * 1000,
  maxAnfragen: 20,
  fehlermeldung: 'Zu viele Beitrittsversuche. Bitte warte einen Moment.',
};

function findeMitglied(
  liste: PflegeListeDokument,
  userId: string,
): ListenMitgliedDokument | undefined {
  return liste.mitglieder.find((m) => m.userId === userId);
}

interface ZugriffOptionen {
  nurAdmin?: boolean;
  adminFehler?: string;
}

interface ListeMitZugriff {
  liste: PflegeListeDokument;
  benutzer: BenutzerOeffentlich;
  mitglied: ListenMitgliedDokument;
}

/** Validiert :listeId, lädt die Liste aus dem Store und prüft Mitgliedschaft (optional Admin-Rolle). */
async function ladeListeMitZugriff(
  store: PflegeStore,
  listeIdParam: unknown,
  res: Response,
  optionen: ZugriffOptionen = {},
): Promise<ListeMitZugriff | null> {
  const idPruefung = validiereIdParameter(listeIdParam, 'Listen-ID');
  if (!idPruefung.ok) {
    res.status(400).json({ error: idPruefung.fehler });
    return null;
  }

  const liste = await store.findeListeDokumentNachId(idPruefung.wert);
  if (!liste) {
    res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
    return null;
  }

  const benutzer = holeAngemeldetenBenutzer(res);
  const mitglied = findeMitglied(liste, benutzer.id);
  if (optionen.nurAdmin) {
    if (!mitglied || mitglied.rolle !== 'admin') {
      res.status(403).json({
        error: optionen.adminFehler ?? 'Nur Verwalter dürfen diese Aktion ausführen.',
      });
      return null;
    }
  } else if (!mitglied) {
    res.status(403).json({ error: 'Kein Zugriff auf diese Liste.' });
    return null;
  }

  return { liste, benutzer, mitglied };
}

/**
 * Bindet eine ausgelagerte `/api/bilder/...`-URL atomar an Liste und Eintrag
 * (entfernt dabei die Upload-TTL), sodass Bilder weder fremdgenutzt noch vorzeitig gelöscht werden.
 */
async function verknuepfeFotoMitEintrag(
  store: PflegeStore,
  listeId: string,
  eintragId: string,
  foto: string | null | undefined,
  res: Response,
): Promise<{ ok: boolean; bildId: string | null }> {
  if (typeof foto !== 'string') return { ok: true, bildId: null };
  const bildId = extrahiereBildId(foto);
  if (!bildId) return { ok: true, bildId: null };

  const gebunden = await store.bindeBildAnEintrag(bildId, listeId, eintragId);
  if (!gebunden) {
    res.status(400).json({
      error:
        'Das angegebene Bild existiert nicht, ist abgelaufen oder gehört zu einer anderen Liste bzw. einem anderen Eintrag.',
    });
    return { ok: false, bildId: null };
  }
  return { ok: true, bildId };
}

/** Erstellt den Router für geschützte Listen-, Eintrags-, Code-, Mitglieder- und Bild-Upload-Endpunkte unter /api/listen. */
export function erstelleListenRouter(
  store: PflegeStore,
  optionen: ListenRouterOptionen = {},
): Router {
  const router = Router();
  const anmeldungPruefen = erstelleAnmeldungPruefen(store);
  const beitrittLimitOptionen =
    optionen.rateLimit === false ? null : (optionen.rateLimit ?? STANDARD_BEITRITT_LIMIT);
  const beitrittLimitMiddleware: RequestHandler = beitrittLimitOptionen
    ? erstelleRateLimiter(
        { ...beitrittLimitOptionen, bereich: beitrittLimitOptionen.bereich ?? 'beitritt' },
        store,
      )
    : (_req, _res, next) => next();

  router.use(anmeldungPruefen);
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // GET /api/listen – liefert alle Listen, in denen der Benutzer Mitglied ist
  router.get('/', async (_req, res, next) => {
    try {
      const benutzer = holeAngemeldetenBenutzer(res);
      const listen = await store.findeListenFuerBenutzer(benutzer.id);
      res.status(200).json(listen);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen – legt eine neue Liste an und trägt den Ersteller als Admin ein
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
      res.location(`/api/listen/${encodeURIComponent(neueListe.id)}`);
      res.status(201).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/beitreten – bewusst vor /:listeId registriert; verbraucht Einmalcodes atomar
  router.post('/beitreten', beitrittLimitMiddleware, async (req, res, next) => {
    try {
      const geprueft = validiereBeitrittCode(req.body);
      if (!geprueft.ok) {
        res.status(400).json({ error: geprueft.fehler });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      const jetzt = new Date();
      const ergebnis = await store.treteListeMitCodeBei(
        geprueft.wert,
        {
          userId: benutzer.id,
          rolle: 'mitglied',
          beigetretenAm: jetzt.toISOString(),
        },
        jetzt,
      );

      if (ergebnis.status === 'nicht_gefunden') {
        res.status(404).json({ error: 'Zugangscode wurde nicht gefunden.' });
        return;
      }
      if (ergebnis.status === 'abgelaufen') {
        res.status(400).json({ error: 'Dieser Zugangscode ist abgelaufen.' });
        return;
      }
      if (ergebnis.status === 'bereits_mitglied') {
        res.status(409).json({ error: 'Du bist bereits Mitglied dieser Liste.' });
        return;
      }

      const antwort = await store.reichereListeAn(ergebnis.liste, benutzer.id);
      res.status(200).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // GET /api/listen/:listeId – zugänglich für Mitglieder; Zugangscodes werden nur Admins angezeigt
  router.get('/:listeId', async (req, res, next) => {
    try {
      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      const antwort = await store.reichereListeAn(zugriff.liste, zugriff.benutzer.id);
      res.status(200).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // PATCH /api/listen/:listeId – ändert Listendaten oder Code-Regeln (nur Admins)
  router.patch('/:listeId', async (req, res, next) => {
    try {
      const bodyPruefung = validiereListeUpdate(req.body);
      if (!bodyPruefung.ok) {
        res.status(400).json({ error: bodyPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res, {
        nurAdmin: true,
        adminFehler: 'Nur Verwalter dürfen die Listeneinstellungen ändern.',
      });
      if (!zugriff) return;

      const aktualisierteListe = await store.aktualisiereListeFelder(
        zugriff.liste.id,
        bodyPruefung.wert,
      );
      if (!aktualisierteListe) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      const antwort = await store.reichereListeAn(aktualisierteListe, zugriff.benutzer.id);
      res.status(200).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // DELETE /api/listen/:listeId – löscht die Liste samt aller verknüpften Bilder (nur Admins)
  router.delete('/:listeId', async (req, res, next) => {
    try {
      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res, {
        nurAdmin: true,
        adminFehler: 'Nur Verwalter dürfen eine Liste löschen.',
      });
      if (!zugriff) return;

      const geloescht = await store.loescheListe(zugriff.liste.id);
      if (!geloescht) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/:listeId/bilder – speichert ein hochgeladenes Foto binär in der Collection "bilder"
  const bildUploadVorpruefen: RequestHandler = async (req, res, next) => {
    try {
      const rohTyp = (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase();
      if (!ERLAUBTE_BILD_TYPEN.has(rohTyp as BildContentType)) {
        res.status(415).json({
          error: 'Nicht unterstütztes Bildformat. Erlaubt sind image/jpeg, image/png und image/webp.',
        });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      res.locals.bildContentType = rohTyp as BildContentType;
      res.locals.listeZugriff = zugriff;
      next();
    } catch (fehler) {
      next(fehler);
    }
  };

  router.post(
    '/:listeId/bilder',
    bildUploadVorpruefen,
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_BILD_BYTES }),
    async (req, res, next) => {
      try {
        const zugriff = res.locals.listeZugriff as ListeMitZugriff;
        const contentType = res.locals.bildContentType as BildContentType;

        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Es wurden keine gültigen Bilddaten empfangen.' });
          return;
        }
        if (!validiereBildBytes(contentType, req.body)) {
          res.status(400).json({
            error: 'Die Datei entspricht keinem gültigen JPEG-, PNG- oder WebP-Bild.',
          });
          return;
        }

        const jetzt = new Date();
        const bildId = `bild-${randomUUID()}`;
        const bildDokument: BildDokument = {
          id: bildId,
          listeId: zugriff.liste.id,
          contentType,
          daten: req.body,
          erstelltVonUserId: zugriff.benutzer.id,
          erstelltAm: jetzt.toISOString(),
          laeuftAbAm: new Date(jetzt.getTime() + BILD_UPLOAD_TTL_MS),
        };

        const ergebnis = await store.erstelleBildMitQuote(
          bildDokument,
          MAX_BILDER_PRO_LISTE,
          MAX_UNVERKNUEPFTE_BILDER_PRO_LISTE,
          jetzt,
        );
        if (ergebnis === 'limit_gesamt') {
          res.status(409).json({
            error:
              'Das Speicherlimit für Fotos in dieser Liste ist erreicht. Bitte lösche zuerst nicht mehr benötigte Bilder.',
          });
          return;
        }
        if (ergebnis === 'limit_unverknuepft') {
          res.status(429).json({
            error:
              'Zu viele unverknüpfte Bild-Uploads für diese Liste. Bitte speichere zuerst einen Eintrag oder warte einen Moment.',
          });
          return;
        }

        const url = `/api/bilder/${encodeURIComponent(bildId)}`;
        res.location(url);
        res.status(201).json({ id: bildId, url });
      } catch (fehler) {
        next(fehler);
      }
    },
  );

  // POST /api/listen/:listeId/eintraege – legt einen neuen Pflegeeintrag an (alle Mitglieder)
  router.post('/:listeId/eintraege', async (req, res, next) => {
    try {
      const bodyPruefung = validiereEintragInput(req.body);
      if (!bodyPruefung.ok) {
        res.status(400).json({ error: bodyPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      const { liste, benutzer } = zugriff;
      const input = bodyPruefung.wert;
      const eintragId = `eintrag-${randomUUID()}`;
      const bildBindung = await verknuepfeFotoMitEintrag(
        store,
        liste.id,
        eintragId,
        input.foto,
        res,
      );
      if (!bildBindung.ok) {
        return;
      }

      const neuerEintrag: PflegeEintrag = {
        id: eintragId,
        name: input.name,
        kategorie: input.kategorie,
        standort: input.standort,
        aufgabe: input.aufgabe,
        intervall: input.intervall,
        zuletztErledigtAm: input.zuletztErledigtAm ?? new Date().toISOString(),
        zuletztErledigtVon: input.zuletztErledigtVon ?? benutzer.name,
      };
      if (typeof input.foto === 'string') {
        neuerEintrag.foto = input.foto;
      }
      if (typeof input.abgedecktBis === 'string') {
        neuerEintrag.abgedecktBis = input.abgedecktBis;
      }

      let hinzugefuegt: boolean;
      try {
        hinzugefuegt = await store.fuegeEintragHinzu(liste.id, neuerEintrag);
      } catch (fehler) {
        if (bildBindung.bildId) {
          await store.loescheBildFuerEintrag(liste.id, bildBindung.bildId, eintragId);
        }
        throw fehler;
      }
      if (!hinzugefuegt) {
        if (bildBindung.bildId) {
          await store.loescheBildFuerEintrag(liste.id, bildBindung.bildId, eintragId);
        }
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      res.location(
        `/api/listen/${encodeURIComponent(liste.id)}/eintraege/${encodeURIComponent(neuerEintrag.id)}`,
      );
      res.status(201).json(neuerEintrag);
    } catch (fehler) {
      next(fehler);
    }
  });

  // GET /api/listen/:listeId/eintraege/:eintragId – ruft einen einzelnen Pflegeeintrag ab (alle Mitglieder)
  router.get('/:listeId/eintraege/:eintragId', async (req, res, next) => {
    try {
      const eintragIdPruefung = validiereIdParameter(req.params.eintragId, 'Eintrags-ID');
      if (!eintragIdPruefung.ok) {
        res.status(400).json({ error: eintragIdPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      const eintrag = zugriff.liste.eintraege.find((e) => e.id === eintragIdPruefung.wert);
      if (!eintrag) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      res.status(200).json(eintrag);
    } catch (fehler) {
      next(fehler);
    }
  });

  // PUT /api/listen/:listeId/eintraege/:eintragId – ersetzt den Eintrag vollständig; fehlendes foto oder abgedecktBis löscht das Feld
  router.put('/:listeId/eintraege/:eintragId', async (req, res, next) => {
    try {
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

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      const { liste } = zugriff;
      const bisher = liste.eintraege.find((e) => e.id === eintragIdPruefung.wert);
      if (!bisher) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      const input = bodyPruefung.wert;
      const alteBildId = extrahiereBildId(bisher.foto);
      const bildBindung = await verknuepfeFotoMitEintrag(
        store,
        liste.id,
        bisher.id,
        input.foto,
        res,
      );
      if (!bildBindung.ok) {
        return;
      }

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

      if (typeof input.foto === 'string') {
        aktualisiert.foto = input.foto;
      }
      if (typeof input.abgedecktBis === 'string') {
        aktualisiert.abgedecktBis = input.abgedecktBis;
      }

      let ersetzt: 'ok' | 'nicht_gefunden' | 'konflikt';
      try {
        ersetzt = await store.ersetzeEintrag(liste.id, aktualisiert, bisher.foto ?? null);
      } catch (fehler) {
        if (bildBindung.bildId && bildBindung.bildId !== alteBildId) {
          await store.loescheBildFuerEintrag(liste.id, bildBindung.bildId, bisher.id);
        }
        throw fehler;
      }

      if (ersetzt !== 'ok') {
        if (bildBindung.bildId && bildBindung.bildId !== alteBildId) {
          await store.loescheBildFuerEintrag(liste.id, bildBindung.bildId, bisher.id);
        }
        if (ersetzt === 'konflikt') {
          res.status(409).json({
            error:
              'Das Foto dieses Pflegeeintrags wurde parallel geändert. Bitte lade die Liste neu und versuche es erneut.',
          });
          return;
        }
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      if (alteBildId && alteBildId !== bildBindung.bildId) {
        await store.loescheBildFuerEintrag(liste.id, alteBildId, bisher.id);
      }

      res.status(200).json(aktualisiert);
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/:listeId/eintraege/:eintragId/erledigt – markiert den Eintrag als erledigt (alle Mitglieder)
  router.post('/:listeId/eintraege/:eintragId/erledigt', async (req, res, next) => {
    try {
      const eintragIdPruefung = validiereIdParameter(req.params.eintragId, 'Eintrags-ID');
      if (!eintragIdPruefung.ok) {
        res.status(400).json({ error: eintragIdPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      const { liste, benutzer } = zugriff;
      const bisher = liste.eintraege.find((e) => e.id === eintragIdPruefung.wert);
      if (!bisher) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      const berechnet = markiereEintragErledigt(bisher, benutzer.name, new Date());
      const aktualisiert = await store.aktualisiereEintragErledigt(liste.id, bisher.id, {
        zuletztErledigtAm: berechnet.zuletztErledigtAm,
        zuletztErledigtVon: berechnet.zuletztErledigtVon,
        abgedecktBis: berechnet.abgedecktBis ?? null,
        ...(bisher.intervall.typ === 'woechentlich'
          ? { woechentag: berechnet.intervall.woechentag }
          : {}),
      });
      if (!aktualisiert) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      res.status(200).json(aktualisiert);
    } catch (fehler) {
      next(fehler);
    }
  });

  // DELETE /api/listen/:listeId/eintraege/:eintragId – entfernt den Eintrag samt zugehörigem Foto (alle Mitglieder)
  router.delete('/:listeId/eintraege/:eintragId', async (req, res, next) => {
    try {
      const eintragIdPruefung = validiereIdParameter(req.params.eintragId, 'Eintrags-ID');
      if (!eintragIdPruefung.ok) {
        res.status(400).json({ error: eintragIdPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      const entfernt = await store.loescheEintragAusListe(
        zugriff.liste.id,
        eintragIdPruefung.wert,
      );
      if (!entfernt) {
        res.status(404).json({ error: 'Pflegeeintrag wurde nicht gefunden.' });
        return;
      }

      const bildId = extrahiereBildId(entfernt.foto);
      if (bildId) {
        await store.loescheBildFuerEintrag(zugriff.liste.id, bildId, entfernt.id);
      }

      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  // POST /api/listen/:listeId/codes – erzeugt einen neuen Zugangscode (nur Admins)
  router.post('/:listeId/codes', async (req, res, next) => {
    try {
      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res, {
        nurAdmin: true,
        adminFehler: 'Nur Verwalter dürfen Zugangscodes erstellen.',
      });
      if (!zugriff) return;

      const { liste, benutzer } = zugriff;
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

      const hinzugefuegt = await store.fuegeCodeHinzu(liste.id, neuerCode);
      if (!hinzugefuegt) {
        res.status(404).json({ error: 'Liste wurde nicht gefunden.' });
        return;
      }

      res.location(
        `/api/listen/${encodeURIComponent(liste.id)}/codes/${encodeURIComponent(neuerCode.id)}`,
      );
      res.status(201).json(neuerCode);
    } catch (fehler) {
      next(fehler);
    }
  });

  // GET /api/listen/:listeId/codes/:codeId – liefert einen einzelnen Zugangscode (nur Admins)
  router.get('/:listeId/codes/:codeId', async (req, res, next) => {
    try {
      const codeIdPruefung = validiereIdParameter(req.params.codeId, 'Code-ID');
      if (!codeIdPruefung.ok) {
        res.status(400).json({ error: codeIdPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res, {
        nurAdmin: true,
        adminFehler: 'Nur Verwalter dürfen Zugangscodes abrufen.',
      });
      if (!zugriff) return;

      const code = zugriff.liste.zugangscodes.find((c) => c.id === codeIdPruefung.wert);
      if (!code) {
        res.status(404).json({ error: 'Zugangscode wurde nicht gefunden.' });
        return;
      }

      res.status(200).json(code);
    } catch (fehler) {
      next(fehler);
    }
  });

  // DELETE /api/listen/:listeId/codes/:codeId – widerruft einen Zugangscode (nur Admins)
  router.delete('/:listeId/codes/:codeId', async (req, res, next) => {
    try {
      const codeIdPruefung = validiereIdParameter(req.params.codeId, 'Code-ID');
      if (!codeIdPruefung.ok) {
        res.status(400).json({ error: codeIdPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res, {
        nurAdmin: true,
        adminFehler: 'Nur Verwalter dürfen Zugangscodes entfernen.',
      });
      if (!zugriff) return;

      const geloescht = await store.loescheCodeAusListe(zugriff.liste.id, codeIdPruefung.wert);
      if (!geloescht) {
        res.status(404).json({ error: 'Zugangscode wurde nicht gefunden.' });
        return;
      }

      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  // PATCH /api/listen/:listeId/mitglieder/:userId – vergibt oder entzieht die Admin-Rolle (nur Admins)
  router.patch('/:listeId/mitglieder/:userId', async (req, res, next) => {
    try {
      const userIdPruefung = validiereIdParameter(req.params.userId, 'Benutzer-ID');
      if (!userIdPruefung.ok) {
        res.status(400).json({ error: userIdPruefung.fehler });
        return;
      }

      const bodyPruefung = validiereMitgliedRolleUpdate(req.body);
      if (!bodyPruefung.ok) {
        res.status(400).json({ error: bodyPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res, {
        nurAdmin: true,
        adminFehler: 'Nur Verwalter dürfen Mitgliederrollen ändern.',
      });
      if (!zugriff) return;

      const ergebnis = await store.aendereMitgliedRolle(
        zugriff.liste.id,
        userIdPruefung.wert,
        bodyPruefung.wert,
      );
      if (ergebnis.status === 'nicht_gefunden') {
        res.status(404).json({ error: 'Mitglied wurde in dieser Liste nicht gefunden.' });
        return;
      }
      if (ergebnis.status === 'letzter_admin') {
        res.status(400).json({
          error: 'Mindestens eine Verwaltungsperson muss in der Liste verbleiben.',
        });
        return;
      }

      const antwort = await store.reichereListeAn(ergebnis.liste, zugriff.benutzer.id);
      res.status(200).json(antwort);
    } catch (fehler) {
      next(fehler);
    }
  });

  // DELETE /api/listen/:listeId/mitglieder/:userId – entfernt ein Mitglied (Admin oder eigener Austritt)
  router.delete('/:listeId/mitglieder/:userId', async (req, res, next) => {
    try {
      const userIdPruefung = validiereIdParameter(req.params.userId, 'Benutzer-ID');
      if (!userIdPruefung.ok) {
        res.status(400).json({ error: userIdPruefung.fehler });
        return;
      }

      const zugriff = await ladeListeMitZugriff(store, req.params.listeId, res);
      if (!zugriff) return;

      const { liste, benutzer, mitglied: eigenesMitglied } = zugriff;
      const zielUserId = userIdPruefung.wert;
      if (eigenesMitglied.rolle !== 'admin' && zielUserId !== benutzer.id) {
        res.status(403).json({ error: 'Nur Verwalter dürfen andere Mitglieder entfernen.' });
        return;
      }

      const ergebnis = await store.entferneMitgliedAusListe(liste.id, zielUserId);
      if (ergebnis === 'nicht_gefunden') {
        res.status(404).json({ error: 'Mitglied wurde in dieser Liste nicht gefunden.' });
        return;
      }
      if (ergebnis === 'letztes_mitglied') {
        res.status(400).json({ error: 'Das letzte Mitglied kann nicht aus der Liste entfernt werden.' });
        return;
      }
      if (ergebnis === 'letzter_admin') {
        res.status(400).json({
          error: 'Die einzige Verwaltungsperson kann nicht entfernt werden, solange weitere Mitglieder existieren.',
        });
        return;
      }

      res.status(204).send();
    } catch (fehler) {
      next(fehler);
    }
  });

  return router;
}
