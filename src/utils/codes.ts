import type { CodeEinstellungen, Zugangscode } from '../types/pflege';

export const CODE_GUELTIGKEIT_24H_MS = 24 * 60 * 60 * 1000;
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Generiert einen gut lesbaren 8-stelligen Zugangscode (z. B. "K4M9-P2XQ"). */
export function generiereZugangscode(): string {
  const zufallsBytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(zufallsBytes);
  const zeichen = Array.from(
    zufallsBytes,
    (byte) => CODE_ZEICHEN[byte % CODE_ZEICHEN.length],
  );
  return `${zeichen.slice(0, 4).join('')}-${zeichen.slice(4, 8).join('')}`;
}

/** Berechnet die verbleibende Gueltigkeitsdauer eines Codes in Millisekunden (null = unbegrenzt). */
export function verbleibendeCodeMs(
  code: Zugangscode,
  einstellungen: CodeEinstellungen,
  jetzt: Date = new Date(),
): number | null {
  if (!einstellungen.begrenztAuf24h) return null;
  const erstelltMs = Date.parse(code.erstelltAm);
  if (!Number.isFinite(erstelltMs)) return 0;
  return erstelltMs + CODE_GUELTIGKEIT_24H_MS - jetzt.getTime();
}

/** Prueft, ob ein Zugangscode aktuell noch gueltig ist. */
export function istCodeGueltig(
  code: Zugangscode,
  einstellungen: CodeEinstellungen,
  jetzt: Date = new Date(),
): boolean {
  const restMs = verbleibendeCodeMs(code, einstellungen, jetzt);
  return restMs === null || restMs > 0;
}

/** Filtert die aktuell gueltigen Codes einer Liste heraus. */
export function gueltigeCodesFiltern(
  codes: Zugangscode[],
  einstellungen: CodeEinstellungen,
  jetzt: Date = new Date(),
): Zugangscode[] {
  return codes.filter((code) => istCodeGueltig(code, einstellungen, jetzt));
}

/** Formatiert die verbleibende Gueltigkeitsdauer fuer die Listenverwaltung. */
export function formatiereRestgueltigkeit(
  code: Zugangscode,
  einstellungen: CodeEinstellungen,
  jetzt: Date = new Date(),
): string {
  const restMs = verbleibendeCodeMs(code, einstellungen, jetzt);
  if (restMs === null) {
    return einstellungen.einmalig
      ? 'Einmalig gültig bis zur Nutzung oder Entfernung'
      : 'Unbegrenzt gültig bis zur Entfernung';
  }
  if (restMs <= 0) return 'Abgelaufen';

  const gesamtMinuten = Math.ceil(restMs / 60000);
  const stunden = Math.floor(gesamtMinuten / 60);
  const minuten = gesamtMinuten % 60;
  const zeit = stunden > 0 ? `${stunden} Std. ${minuten} Min.` : `${minuten} Min.`;
  return einstellungen.einmalig ? `Einmalcode, noch ${zeit} gültig` : `Noch ${zeit} gültig`;
}

/** Normalisiert vom Benutzer eingegebene Codes (Grossschrift, ohne Leerzeichen). */
export function normalisiereCodeEingabe(eingabe: string): string {
  return eingabe.trim().toUpperCase().replace(/\s+/g, '');
}
