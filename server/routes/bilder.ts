import { Router } from 'express';
import { erstelleAnmeldungPruefen, holeAngemeldetenBenutzer } from '../auth.ts';
import type { PflegeStore } from '../store.ts';
import { validiereIdParameter } from '../validation.ts';

/** Erstellt den geschützten Router zum Abruf ausgelagerter Standortfotos unter /api/bilder. */
export function erstelleBilderRouter(store: PflegeStore): Router {
  const router = Router();
  const anmeldungPruefen = erstelleAnmeldungPruefen(store);

  router.use(anmeldungPruefen);

  // GET /api/bilder/:bildId – liefert Binärdaten nur für Mitglieder der zugehörigen Liste
  router.get('/:bildId', async (req, res, next) => {
    try {
      const idPruefung = validiereIdParameter(req.params.bildId, 'Bild-ID');
      if (!idPruefung.ok) {
        res.status(400).json({ error: idPruefung.fehler });
        return;
      }

      const bild = await store.findeBildNachId(idPruefung.wert);
      if (!bild) {
        res.status(404).json({ error: 'Bild wurde nicht gefunden.' });
        return;
      }

      const liste = await store.findeListeDokumentNachId(bild.listeId);
      if (!liste) {
        res.status(404).json({ error: 'Zugehörige Liste wurde nicht gefunden.' });
        return;
      }

      const benutzer = holeAngemeldetenBenutzer(res);
      const istMitglied = liste.mitglieder.some((m) => m.userId === benutzer.id);
      if (!istMitglied) {
        res.status(403).json({ error: 'Kein Zugriff auf dieses Bild.' });
        return;
      }

      res.setHeader('Content-Type', bild.contentType);
      res.setHeader('Content-Length', String(bild.daten.length));
      // Unveränderliches Bild unter UUID-ID nur privat cachen (nicht im öffentlichen Shared-Cache)
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(bild.daten);
    } catch (fehler) {
      next(fehler);
    }
  });

  return router;
}
