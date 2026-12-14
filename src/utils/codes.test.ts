import { describe, expect, it } from 'vitest';
import type { CodeEinstellungen, Zugangscode } from '../types/pflege';
import {
  formatiereRestgueltigkeit,
  generiereZugangscode,
  gueltigeCodesFiltern,
  istCodeGueltig,
  normalisiereCodeEingabe,
} from '../../shared/codes';

describe('Zugangscodes', () => {
  const basisCode: Zugangscode = {
    id: 'c1',
    code: 'WG-1234',
    erstelltAm: '2026-11-13T10:00:00.000Z',
    erstelltVonName: 'Max',
  };

  it('generiert formatierte 8-stellige Codes', () => {
    const code = generiereZugangscode();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it('prueft 24-Stunden-Gueltigkeit global fuer alle Codes', () => {
    const einstellungen24h: CodeEinstellungen = { einmalig: false, begrenztAuf24h: true };
    const nach10h = new Date('2026-11-13T20:00:00.000Z');
    const nach25h = new Date('2026-11-14T11:00:00.000Z');

    expect(istCodeGueltig(basisCode, einstellungen24h, nach10h)).toBe(true);
    expect(istCodeGueltig(basisCode, einstellungen24h, nach25h)).toBe(false);
    expect(gueltigeCodesFiltern([basisCode], einstellungen24h, nach25h)).toHaveLength(0);

    // Wenn 24h-Beschränkung deaktiviert wird, bleibt derselbe Code unbegrenzt gültig
    const unbegrenzt: CodeEinstellungen = { einmalig: false, begrenztAuf24h: false };
    expect(istCodeGueltig(basisCode, unbegrenzt, nach25h)).toBe(true);
    expect(formatiereRestgueltigkeit(basisCode, unbegrenzt, nach25h)).toContain('Unbegrenzt');
  });

  it('normalisiert Code-Eingaben unabhaengig von Leerzeichen und Schreibweise', () => {
    expect(normalisiereCodeEingabe('  weber-24 ')).toBe('WEBER-24');
  });
});
