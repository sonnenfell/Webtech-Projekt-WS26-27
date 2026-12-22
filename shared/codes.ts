/** Gemeinsame Zugangscode-Generierung, Normalisierung und Gültigkeitsprüfung für Frontend und Backend. */
import type { CodeEinstellungen, Zugangscode } from './types.ts';

export const CODE_GUELTIGKEIT_24H_MS = 24 * 60 * 60 * 1000;
// Bewusst ohne leicht verwechselbare Zeichen wie 0/O oder 1/I. Genau 32 Zeichen teilen 256 ohne Rest und vermeiden so Modulo-Bias.
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Generiert einen kryptografisch sicheren 8-stelligen Zugangscode (Format "XXXX-XXXX"). */
export function generiereZugangscode(): string {
  const zufallsBytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(zufallsBytes);
  const zeichen = Array.from(
    zufallsBytes,
    (byte) => CODE_ZEICHEN[byte % CODE_ZEICHEN.length],
  );
  return `${zeichen.slice(0, 4).join('')}-${zeichen.slice(4, 8).join('')}`;
}

/** Normalisiert vom Benutzer eingegebene Codes (Großschrift, ohne Leerzeichen). */
export function normalisiereCodeEingabe(eingabe: string): string {
  return eingabe.trim().toUpperCase().replace(/\s+/g, '');
}

/** Berechnet die verbleibende Gültigkeitsdauer eines Codes in Millisekunden (null = unbegrenzt). */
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

/** Prüft, ob ein Zugangscode aktuell noch gültig ist. */
export function istCodeGueltig(
  code: Zugangscode,
  einstellungen: CodeEinstellungen,
  jetzt: Date = new Date(),
): boolean {
  const restMs = verbleibendeCodeMs(code, einstellungen, jetzt);
  return restMs === null || restMs > 0;
}

/** Filtert die aktuell gültigen Codes einer Liste heraus. */
export function gueltigeCodesFiltern(
  codes: Zugangscode[],
  einstellungen: CodeEinstellungen,
  jetzt: Date = new Date(),
): Zugangscode[] {
  return codes.filter((code) => istCodeGueltig(code, einstellungen, jetzt));
}

/** Formatiert die verbleibende Gültigkeitsdauer für die Listenverwaltung. */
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
