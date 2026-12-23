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

    // Mehr als 10 Stunden vor dem Termin (18:00 Uhr am 22.12.) liegt die Aufgabe noch im Plan
    const imPlanJetzt = new Date(2026, 11, 22, 6, 0, 0, 0);
    // Innerhalb der letzten 10 Stunden gilt sie als bald fällig (5 Stunden vorher ergeben 0,5)
    const baldJetzt = new Date(2026, 11, 22, 13, 0, 0, 0);
    // 2 Stunden nach Termin bei einem 24h-Intervall (15 % entsprechen 3,6 Stunden): noch fällig
    const faelligJetzt = new Date(2026, 11, 22, 20, 0, 0, 0);
    // 4 Stunden nach Termin (über 15 % von 24 Stunden): bereits überfällig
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

    // Exakt 15 % von 24 Stunden sind 216 Minuten: noch "faellig", erst danach "ueberfaellig"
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

describe('Mobile Zeitpunkts-, Medien- und Navigations-Helfer', () => {
  it('validiert lokale Datums- und Uhrzeiteingaben strikt ohne Kalender-Überlauf', async () => {
    const { parseLokalDatum, zuLokalDatumText } = await import(
      '../../mobile/src/domain/zeitpunkt.ts'
    );

    const schaltjahrIso = parseLokalDatum('2028-02-29 14:30');
    expect(schaltjahrIso).not.toBeNull();
    expect(zuLokalDatumText(schaltjahrIso!)).toBe('2028-02-29 14:30');

    const gueltig = parseLokalDatum('2026-12-22 09:05');
    expect(gueltig).not.toBeNull();
    expect(zuLokalDatumText(gueltig!)).toBe('2026-12-22 09:05');
    expect(zuLokalDatumText('kein-datum')).toBe('');

    for (const ungueltig of [
      '2026-02-31 09:00',
      '2026-02-29 09:00',
      '2026-13-01 09:00',
      '2026-00-10 09:00',
      '2026-12-22 25:00',
      '2026-12-22 12:60',
      '22.12.2026 09:00',
      '',
    ]) {
      expect(parseLokalDatum(ungueltig), ungueltig).toBeNull();
    }
  });

  it('normalisiert MIME-Typen und prüft Dateigröße vor dem Bild-Upload', async () => {
    const { MAX_BILD_BYTES, normalisiereBildMimeType, pruefeBildUpload } = await import(
      '../../mobile/src/utils/medien.ts'
    );

    expect(normalisiereBildMimeType('image/jpeg')).toBe('image/jpeg');
    expect(normalisiereBildMimeType('image/jpg')).toBe('image/jpeg');
    expect(normalisiereBildMimeType('image/png; charset=utf-8')).toBe('image/png');
    expect(normalisiereBildMimeType('image/webp')).toBe('image/webp');
    expect(normalisiereBildMimeType('')).toBe('image/jpeg');
    expect(normalisiereBildMimeType(null)).toBe('image/jpeg');
    expect(normalisiereBildMimeType(undefined)).toBe('image/jpeg');
    expect(normalisiereBildMimeType('application/octet-stream')).toBe('image/jpeg');
    expect(normalisiereBildMimeType('image/gif')).toBeNull();
    expect(normalisiereBildMimeType('image/svg+xml')).toBeNull();
    expect(normalisiereBildMimeType('application/pdf')).toBeNull();

    expect(pruefeBildUpload(0, 'image/png')).toMatchObject({ ok: false, status: 400 });
    expect(pruefeBildUpload(MAX_BILD_BYTES + 1, 'image/png')).toMatchObject({
      ok: false,
      status: 413,
    });
    expect(pruefeBildUpload(1024, 'image/svg+xml')).toMatchObject({ ok: false, status: 415 });
    expect(pruefeBildUpload(1024, 'image/gif')).toMatchObject({ ok: false, status: 415 });
    expect(pruefeBildUpload(MAX_BILD_BYTES, 'image/png')).toEqual({
      ok: true,
      contentType: 'image/png',
    });
    expect(pruefeBildUpload(512, null)).toEqual({ ok: true, contentType: 'image/jpeg' });
  });

  it('fällt in zurueckOderStartseite sicher auf "/" zurück, wenn keine Historie existiert', async () => {
    const { zurueckOderStartseite } = await import('../../mobile/src/utils/navigation.ts');

    let backAufrufe = 0;
    let replaceZiel = '';
    zurueckOderStartseite({
      canGoBack: () => true,
      back: () => {
        backAufrufe += 1;
      },
      replace: (href) => {
        replaceZiel = href;
      },
    });
    expect(backAufrufe).toBe(1);
    expect(replaceZiel).toBe('');

    zurueckOderStartseite({
      canGoBack: () => false,
      back: () => {
        backAufrufe += 1;
      },
      replace: (href) => {
        replaceZiel = href;
      },
    });
    expect(backAufrufe).toBe(1);
    expect(replaceZiel).toBe('/');
  });
});

function relativeLuminanz(hex: string): number {
  const bereinigt = hex.replace('#', '');
  const r = Number.parseInt(bereinigt.slice(0, 2), 16) / 255;
  const g = Number.parseInt(bereinigt.slice(2, 4), 16) / 255;
  const b = Number.parseInt(bereinigt.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function kontrastVerhaeltnis(vordergrund: string, hintergrund: string): number {
  const l1 = relativeLuminanz(vordergrund);
  const l2 = relativeLuminanz(hintergrund);
  const hell = Math.max(l1, l2);
  const dunkel = Math.min(l1, l2);
  return (hell + 0.05) / (dunkel + 0.05);
}

describe('Mobile Theme-Paletten (Light & Dark Mode)', () => {
  it('liefert vollständige, konsistente Paletten und erfüllt WCAG-AA-Kontraste (≥ 4,5:1)', async () => {
    const { farbenDunkel, farbenHell, gibFarben } = await import(
      '../../mobile/src/themePalette.ts'
    );

    expect(gibFarben('light')).toBe(farbenHell);
    expect(gibFarben(null)).toBe(farbenHell);
    expect(gibFarben(undefined)).toBe(farbenHell);
    expect(gibFarben('dark')).toBe(farbenDunkel);
    expect(Object.keys(farbenDunkel).sort()).toEqual(Object.keys(farbenHell).sort());

    for (const [name, p] of [
      ['Light', farbenHell],
      ['Dark', farbenDunkel],
    ] as const) {
      const paarungen: Array<[string, string, string]> = [
        ['textHaupt/bgSeite', p.textHaupt, p.bgSeite],
        ['textHaupt/bgKarte', p.textHaupt, p.bgKarte],
        ['textHaupt/bgUeberfaellig', p.textHaupt, p.bgUeberfaellig],
        ['textSekundaer/bgSeite', p.textSekundaer, p.bgSeite],
        ['textSekundaer/bgKarte', p.textSekundaer, p.bgKarte],
        ['textWeiss/bgHeader', p.textWeiss, p.bgHeader],
        ['textWeiss/primaer', p.textWeiss, p.primaer],
        ['textWeiss/rotKnopf', p.textWeiss, p.rotKnopf],
        ['gruenText/bgKarte', p.gruenText, p.bgKarte],
        ['gruenText/gruenFlaeche', p.gruenText, p.gruenFlaeche],
        ['gruenText/bgSeite', p.gruenText, p.bgSeite],
        ['gelbText/bgKarte', p.gelbText, p.bgKarte],
        ['gelbKnopfIcon/gelbKnopf', p.gelbKnopfIcon, p.gelbKnopf],
        ['rotText/bgKarte', p.rotText, p.bgKarte],
        ['rotText/bgUeberfaellig', p.rotText, p.bgUeberfaellig],
        ['rotText/rotFlaeche', p.rotText, p.rotFlaeche],
      ];
      for (const [label, fg, bg] of paarungen) {
        expect(
          kontrastVerhaeltnis(fg, bg),
          `${name} ${label} (${fg} auf ${bg})`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
