import { randomInt } from 'node:crypto';
import type { CodeEinstellungen, Zugangscode } from './types.ts';

export const CODE_GUELTIGKEIT_24H_MS = 24 * 60 * 60 * 1000;
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Generiert einen kryptografisch sicheren 8-stelligen Zugangscode (Format "XXXX-XXXX"). */
export function generiereZugangscode(): string {
  const teil = (laenge: number): string => {
    let ergebnis = '';
    for (let i = 0; i < laenge; i += 1) {
      ergebnis += CODE_ZEICHEN[randomInt(0, CODE_ZEICHEN.length)];
    }
    return ergebnis;
  };
  return `${teil(4)}-${teil(4)}`;
}

/** Normalisiert vom Benutzer eingegebene Codes (Grossschrift, ohne Leerzeichen). */
export function normalisiereCodeEingabe(eingabe: string): string {
  return eingabe.trim().toUpperCase().replace(/\s+/g, '');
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
