/** Reine Validierungs- und MIME-Typ-Hilfsfunktionen für mobile Standortfoto-Uploads. */
import type { BildContentType } from '../domain/types';

export const MAX_BILD_BYTES = Math.floor(1.5 * 1024 * 1024);

export type BildUploadPruefung =
  | { ok: true; contentType: BildContentType }
  | { ok: false; status: 400 | 413 | 415; fehler: string };

/**
 * Normalisiert MIME-Typen für JPEG, PNG und WebP.
 * Fehlt der Typ oder liefert das Gerät nur `application/octet-stream`, wird `'image/jpeg'` angenommen.
 * Ausdrücklich nicht unterstützte Formate (z. B. GIF oder SVG) liefern `null`.
 */
export function normalisiereBildMimeType(roh?: string | null): BildContentType | null {
  const bereinigt = (roh ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (!bereinigt || bereinigt === 'application/octet-stream') return 'image/jpeg';
  if (bereinigt === 'image/jpeg' || bereinigt === 'image/jpg') return 'image/jpeg';
  if (bereinigt === 'image/png') return 'image/png';
  if (bereinigt === 'image/webp') return 'image/webp';
  return null;
}

/** Prüft Dateigröße und MIME-Typ clientseitig vor dem binären Upload an die API. */
export function pruefeBildUpload(groesseBytes: number, mimeType?: string | null): BildUploadPruefung {
  if (!Number.isFinite(groesseBytes) || groesseBytes <= 0) {
    return {
      ok: false,
      status: 400,
      fehler: 'Die ausgewählte Bilddatei ist leer oder ungültig.',
    };
  }
  if (groesseBytes > MAX_BILD_BYTES) {
    return {
      ok: false,
      status: 413,
      fehler: 'Das ausgewählte Foto ist größer als 1,5 MB. Bitte wähle ein kleineres Bild.',
    };
  }
  const contentType = normalisiereBildMimeType(mimeType);
  if (contentType === null) {
    return {
      ok: false,
      status: 415,
      fehler: 'Nicht unterstütztes Bildformat. Erlaubt sind JPEG, PNG und WebP.',
    };
  }
  return { ok: true, contentType };
}
