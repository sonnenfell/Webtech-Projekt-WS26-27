import { describe, expect, it } from 'vitest';
import {
  formatiereRestgueltigkeit as mobileFormatiereRest,
  gueltigeCodesFiltern as mobileGueltigeCodesFiltern,
  istCodeGueltig as mobileIstCodeGueltig,
  normalisiereCodeEingabe as mobileNormalisiereCode,
} from '../../mobile/src/domain/codes.ts';
import {
  berechneAufgabenStatus as mobileBerechneStatus,
  formatiereIntervallKurz as mobileFormatiereIntervall,
  formatiereNaechstenTermin as mobileFormatiereNaechsten,
  formatiereVergangen as mobileFormatiereVergangen,
  normalisiereUhrzeiten as mobileNormalisiereUhrzeiten,
  zuDeutschemWochentag as mobileZuDeutschemWochentag,
} from '../../mobile/src/domain/intervall.ts';
import type { CodeEinstellungen, PflegeEintrag, Zugangscode } from '../../mobile/src/domain/types.ts';
import {
  formatiereRestgueltigkeit as sharedFormatiereRest,
  gueltigeCodesFiltern as sharedGueltigeCodesFiltern,
  istCodeGueltig as sharedIstCodeGueltig,
  normalisiereCodeEingabe as sharedNormalisiereCode,
} from '../../shared/codes.ts';
import {
  berechneAufgabenStatus as sharedBerechneStatus,
  formatiereIntervallKurz as sharedFormatiereIntervall,
  formatiereNaechstenTermin as sharedFormatiereNaechsten,
  formatiereVergangen as sharedFormatiereVergangen,
  normalisiereUhrzeiten as sharedNormalisiereUhrzeiten,
  zuDeutschemWochentag as sharedZuDeutschemWochentag,
} from '../../shared/intervall.ts';

function erstelleEintrag(overrides: Partial<PflegeEintrag> = {}): PflegeEintrag {
  return {
    id: 'test-1',
    name: 'Test-Pflanze',
    kategorie: 'pflanze',
    standort: 'Wohnzimmer',
    aufgabe: '250 ml gießen',
    intervall: {
      typ: 'taeglich',
      uhrzeiten: ['18:00'],
      wochentage: [0, 1, 2, 3, 4, 5, 6],
      woechentag: 0,
    },
    zuletztErledigtAm: '2026-12-21T17:00:00.000Z',
    zuletztErledigtVon: 'Max',
    ...overrides,
  };
}

describe('Mobile Domain-Parität mit shared/', () => {
  it('berechnet alle vier Status-Typen (im_plan, bald_faellig, faellig, ueberfaellig) identisch zu shared/', () => {
    const eintrag = erstelleEintrag({
      intervall: {
        typ: 'taeglich',
        uhrzeiten: ['18:00'],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: 0,
      },
      zuletztErledigtAm: new Date(2026, 11, 21, 18, 0, 0, 0).toISOString(),
    });

    // > 10 Std. vor Fälligkeit (18:00 am 22.12.) -> im_plan
    const imPlanJetzt = new Date(2026, 11, 22, 6, 0, 0, 0);
    // <= 10 Std. vor Fälligkeit -> bald_faellig (5 Std. vorher -> 0.5)
    const baldJetzt = new Date(2026, 11, 22, 13, 0, 0, 0);
    // 2 Std. über Termin (24h-Intervall, 15% = 3,6 Std.) -> faellig
    const faelligJetzt = new Date(2026, 11, 22, 20, 0, 0, 0);
    // 4 Std. über Termin (> 15% von 24h) -> ueberfaellig
    const ueberfaelligJetzt = new Date(2026, 11, 22, 22, 0, 0, 0);

    const faelle: Array<[Date, string]> = [
      [imPlanJetzt, 'im_plan'],
      [baldJetzt, 'bald_faellig'],
      [faelligJetzt, 'faellig'],
      [ueberfaelligJetzt, 'ueberfaellig'],
    ];

    for (const [jetzt, erwarteterTyp] of faelle) {
      const m = mobileBerechneStatus(eintrag, jetzt);
      const s = sharedBerechneStatus(eintrag, jetzt);
      expect(m).toEqual(s);
      expect(m.typ).toBe(erwarteterTyp);
      expect(mobileFormatiereNaechsten(m, jetzt)).toBe(sharedFormatiereNaechsten(s, jetzt));
      expect(mobileFormatiereVergangen(eintrag.zuletztErledigtAm, jetzt)).toBe(
        sharedFormatiereVergangen(eintrag.zuletztErledigtAm, jetzt),
      );
    }

    expect(mobileBerechneStatus(eintrag, baldJetzt).gelbAnteil).toBeCloseTo(0.5, 5);
  });

  it('berücksichtigt 15-%-Schwelle exakt und respektiert abgedecktBis', () => {
    const basis = new Date(2026, 11, 21, 10, 0, 0, 0);
    const eintrag = erstelleEintrag({
      intervall: {
        typ: 'taeglich',
        uhrzeiten: ['10:00'],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: 0,
      },
      zuletztErledigtAm: basis.toISOString(),
    });

    // Exakt 15 % von 24h = 216 Minuten -> noch 'faellig' (erst > 15 % ist 'ueberfaellig')
    const grenzeJetzt = new Date(2026, 11, 22, 13, 36, 0, 0);
    const knappDrueber = new Date(2026, 11, 22, 13, 37, 0, 0);
    expect(mobileBerechneStatus(eintrag, grenzeJetzt).typ).toBe('faellig');
    expect(sharedBerechneStatus(eintrag, grenzeJetzt).typ).toBe('faellig');
    expect(mobileBerechneStatus(eintrag, knappDrueber).typ).toBe('ueberfaellig');
    expect(sharedBerechneStatus(eintrag, knappDrueber).typ).toBe('ueberfaellig');

    // Vorzeitig erledigt: abgedecktBis schiebt den nächsten Termin auf den 23.12. 10:00 Uhr
    const abgedeckt = erstelleEintrag({
      ...eintrag,
      abgedecktBis: new Date(2026, 11, 22, 10, 0, 0, 0).toISOString(),
    });
    const amAbend = new Date(2026, 11, 22, 18, 0, 0, 0);
    expect(mobileBerechneStatus(abgedeckt, amAbend)).toEqual(
      sharedBerechneStatus(abgedeckt, amAbend),
    );
    expect(mobileBerechneStatus(abgedeckt, amAbend).typ).toBe('im_plan');
  });

  it('normalisiert Uhrzeiten und formatiert Intervalle und Wochentage identisch', () => {
    const roh = [' 19:00 ', 'ungueltig', '08:00', '08:00', '12:30', '14:00', '16:00', '20:00'];
    expect(mobileNormalisiereUhrzeiten(roh)).toEqual(sharedNormalisiereUhrzeiten(roh));
    expect(mobileZuDeutschemWochentag(new Date(2026, 11, 21))).toBe(
      sharedZuDeutschemWochentag(new Date(2026, 11, 21)),
    );

    const benutzerdef = {
      typ: 'benutzerdefiniert' as const,
      uhrzeiten: ['09:00', '18:00'],
      wochentage: [0, 2, 4],
      woechentag: 0,
    };
    expect(mobileFormatiereIntervall(benutzerdef)).toBe(sharedFormatiereIntervall(benutzerdef));
  });

  it('normalisiert und filtert Zugangscodes (inkl. 24h-Ablauf) identisch zu shared/', () => {
    expect(mobileNormalisiereCode('  weber - 24 ')).toBe(sharedNormalisiereCode('  weber - 24 '));
    expect(mobileNormalisiereCode('  weber - 24 ')).toBe('WEBER-24');

    const jetzt = new Date('2026-12-22T12:00:00.000Z');
    const codes: Zugangscode[] = [
      {
        id: 'aktiv',
        code: 'ABCD-2345',
        erstelltAm: '2026-12-22T06:00:00.000Z',
        erstelltVonName: 'Max',
      },
      {
        id: 'abgelaufen',
        code: 'EFGH-6789',
        erstelltAm: '2026-12-21T11:59:59.000Z',
        erstelltVonName: 'Max',
      },
    ];
    const begrenzt: CodeEinstellungen = { einmalig: true, begrenztAuf24h: true };
    const unbegrenzt: CodeEinstellungen = { einmalig: false, begrenztAuf24h: false };

    expect(mobileIstCodeGueltig(codes[0], begrenzt, jetzt)).toBe(true);
    expect(mobileIstCodeGueltig(codes[1], begrenzt, jetzt)).toBe(false);
    expect(mobileGueltigeCodesFiltern(codes, begrenzt, jetzt)).toEqual(
      sharedGueltigeCodesFiltern(codes, begrenzt, jetzt),
    );
    expect(mobileFormatiereRest(codes[0], begrenzt, jetzt)).toBe(
      sharedFormatiereRest(codes[0], begrenzt, jetzt),
    );
    expect(mobileFormatiereRest(codes[1], begrenzt, jetzt)).toBe(
      sharedFormatiereRest(codes[1], begrenzt, jetzt),
    );
    expect(mobileFormatiereRest(codes[1], unbegrenzt, jetzt)).toBe(
      sharedFormatiereRest(codes[1], unbegrenzt, jetzt),
    );
    expect(mobileIstCodeGueltig(codes[1], unbegrenzt, jetzt)).toBe(
      sharedIstCodeGueltig(codes[1], unbegrenzt, jetzt),
    );
  });
});
