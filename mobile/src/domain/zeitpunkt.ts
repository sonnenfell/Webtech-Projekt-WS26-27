/** Hilfsfunktionen für Formatierung und strikte Validierung lokaler Datums-/Uhrzeiteingaben. */
import { formatiereUhrzeit } from './intervall';

const LOKAL_DATUM_MUSTER = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/;

/** Formatiert einen ISO-Zeitstempel als lokales "JJJJ-MM-TT HH:MM". */
export function zuLokalDatumText(iso?: string): string {
  const datum = iso ? new Date(iso) : new Date();
  if (Number.isNaN(datum.getTime())) return '';
  const jahr = datum.getFullYear();
  const monat = String(datum.getMonth() + 1).padStart(2, '0');
  const tag = String(datum.getDate()).padStart(2, '0');
  return `${jahr}-${monat}-${tag} ${formatiereUhrzeit(datum.getHours(), datum.getMinutes())}`;
}

/**
 * Parst "JJJJ-MM-TT HH:MM" als lokales Datum und lehnt Überlauf-/Fantasiedaten
 * (z. B. 2026-02-31 09:00 oder 2026-12-22 25:00) per Round-Trip-Prüfung ab.
 */
export function parseLokalDatum(text: string): string | null {
  const treffer = LOKAL_DATUM_MUSTER.exec(text.trim());
  if (!treffer) return null;
  const [, jStr, mStr, tStr, hStr, minStr] = treffer;
  const jahr = Number(jStr);
  const monat = Number(mStr);
  const tag = Number(tStr);
  const stunde = Number(hStr);
  const minute = Number(minStr);

  if (
    monat < 1 ||
    monat > 12 ||
    tag < 1 ||
    tag > 31 ||
    stunde < 0 ||
    stunde > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const datum = new Date(jahr, monat - 1, tag, stunde, minute, 0, 0);
  if (
    Number.isNaN(datum.getTime()) ||
    datum.getFullYear() !== jahr ||
    datum.getMonth() !== monat - 1 ||
    datum.getDate() !== tag ||
    datum.getHours() !== stunde ||
    datum.getMinutes() !== minute
  ) {
    return null;
  }

  return datum.toISOString();
}
