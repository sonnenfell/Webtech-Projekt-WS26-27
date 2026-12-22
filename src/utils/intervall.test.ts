import { describe, expect, it } from 'vitest';
import type { PflegeEintrag } from '../types/pflege';
import {
  berechneAufgabenStatus,
  formatiereIntervallKurz,
  formatiereUhrzeit,
  markiereEintragErledigt,
  zuDeutschemWochentag,
} from '../../shared/intervall';

function basisEintrag(overrides: Partial<PflegeEintrag> = {}): PflegeEintrag {
  return {
    id: 'test-1',
    name: 'Testpflanze',
    kategorie: 'pflanze',
    standort: 'Wohnzimmer',
    aufgabe: 'Giessen',
    intervall: {
      typ: 'taeglich',
      uhrzeiten: ['18:00'],
      wochentage: [0, 1, 2, 3, 4, 5, 6],
      woechentag: 4,
    },
    zuletztErledigtAm: '2026-11-12T18:05:00',
    zuletztErledigtVon: 'Max',
    ...overrides,
  };
}

function erzeugeStatusAbdeckungsFixture(jetzt: Date): PflegeEintrag[] {
  const stunde = jetzt.getHours();
  const minute = jetzt.getMinutes();
  const stundeMs = 60 * 60 * 1000;

  return [
    // Mehr als 10 Stunden verbleibend: Aufgabe ist noch im Plan
    basisEintrag({
      id: 'fixture-im-plan',
      intervall: {
        typ: 'woechentlich',
        uhrzeiten: [formatiereUhrzeit(stunde, minute)],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: (zuDeutschemWochentag(jetzt) + 6) % 7,
      },
      zuletztErledigtAm: new Date(jetzt.getTime() - 24 * stundeMs).toISOString(),
    }),
    // In 5 Stunden fällig: zählt als bald fällig
    basisEintrag({
      id: 'fixture-bald-faellig',
      intervall: {
        typ: 'taeglich',
        uhrzeiten: [formatiereUhrzeit((stunde + 5) % 24, minute)],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: 0,
      },
      zuletztErledigtAm: new Date(jetzt.getTime() - 18 * stundeMs).toISOString(),
    }),
    // Seit 2 Stunden fällig (noch innerhalb von 15 % des 24h-Intervalls)
    basisEintrag({
      id: 'fixture-faellig',
      intervall: {
        typ: 'taeglich',
        uhrzeiten: [formatiereUhrzeit((stunde + 22) % 24, minute)],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: 0,
      },
      zuletztErledigtAm: new Date(jetzt.getTime() - 25 * stundeMs).toISOString(),
    }),
    // Seit 6 Stunden fällig (mehr als 15 % eines 24h-Intervalls): bereits überfällig
    basisEintrag({
      id: 'fixture-ueberfaellig',
      intervall: {
        typ: 'taeglich',
        uhrzeiten: [formatiereUhrzeit((stunde + 18) % 24, minute)],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: 0,
      },
      zuletztErledigtAm: new Date(jetzt.getTime() - 29 * stundeMs).toISOString(),
    }),
  ];
}

describe('berechneAufgabenStatus', () => {
  it('bleibt bei mehr als 10 Stunden Restzeit komplett grün (im_plan)', () => {
    const eintrag = basisEintrag();
    const jetzt = new Date('2026-11-13T07:00:00'); // Noch 11 Stunden bis 18:00 Uhr
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('im_plan');
    expect(status.gelbAnteil).toBe(0);
  });

  it('zeigt innerhalb der letzten 10 Stunden einen wachsenden Gelbanteil', () => {
    const eintrag = basisEintrag();
    const jetzt5h = new Date('2026-11-13T13:00:00'); // 5 Stunden Restzeit ergeben 50 % Gelbanteil
    const status5h = berechneAufgabenStatus(eintrag, jetzt5h);
    expect(status5h.typ).toBe('bald_faellig');
    expect(status5h.gelbAnteil).toBeCloseTo(0.5, 2);

    const jetzt2h = new Date('2026-11-13T16:00:00'); // 2 Stunden Restzeit ergeben 80 % Gelbanteil
    const status2h = berechneAufgabenStatus(eintrag, jetzt2h);
    expect(status2h.typ).toBe('bald_faellig');
    expect(status2h.gelbAnteil).toBeCloseTo(0.8, 2);
  });

  it('wird bei Fälligkeit bis 15% des Intervalls gelb (faellig)', () => {
    const eintrag = basisEintrag(); // Bei 24 Stunden Intervall entsprechen 15 % genau 3,6 Stunden (3 Std. 36 Min.)
    const jetzt = new Date('2026-11-13T20:00:00'); // 2 Stunden nach Termin (unter 3,6 Stunden)
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('faellig');
  });

  it('wird bei mehr als 15% Überfälligkeit rot (ueberfaellig)', () => {
    const eintrag = basisEintrag(); // 15 % von 24 Stunden sind 3,6 Stunden
    const jetzt = new Date('2026-11-13T22:00:00'); // 4 Stunden nach Termin (über 3,6 Stunden)
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('ueberfaellig');
  });

  it('berücksichtigt bei benutzerdefinierten Tagen nur ausgewählte Wochentage', () => {
    // Der 13.11.2026 ist ein Freitag (Index 4); aktiv sind nur Montag (0) und Mittwoch (2)
    const eintrag = basisEintrag({
      intervall: {
        typ: 'benutzerdefiniert',
        uhrzeiten: ['09:00'],
        wochentage: [0, 2],
        woechentag: 0,
      },
      zuletztErledigtAm: '2026-11-11T09:05:00', // Mittwoch erledigt
    });
    const jetzt = new Date('2026-11-13T12:00:00'); // Von Freitag aus ist der nächste Termin Montag, 16.11., 09:00 Uhr
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('im_plan');
    expect(status.naechsterTermin.getDay()).toBe(1); // Montag
    expect(formatiereIntervallKurz(eintrag.intervall)).toBe('Mo, Mi (09:00 Uhr)');
  });

  it('setzt wöchentliche Aufgaben beim Erledigen sauber um eine Woche weiter', () => {
    const eintrag = basisEintrag({
      intervall: {
        typ: 'woechentlich',
        uhrzeiten: ['14:00'],
        wochentage: [0, 1, 2, 3, 4, 5, 6],
        woechentag: 2,
      },
      zuletztErledigtAm: '2026-11-04T14:00:00',
    });
    const freitag = new Date('2026-11-13T15:00:00');
    const erledigt = markiereEintragErledigt(eintrag, 'Max', freitag);
    const neuerStatus = berechneAufgabenStatus(erledigt, freitag);
    expect(neuerStatus.typ).toBe('im_plan');
    expect(neuerStatus.naechsterTermin.getDate()).toBe(20);
  });

  it('deckt beim Erledigen im gelben 10h-Fenster den baldigen Termin sauber mit ab', () => {
    const eintrag = basisEintrag(); // Täglich um 18:00 Uhr
    const um1430 = new Date('2026-11-13T14:30:00'); // 3,5 Stunden vor 18:00 Uhr, also bald fällig
    expect(berechneAufgabenStatus(eintrag, um1430).typ).toBe('bald_faellig');

    const erledigt = markiereEintragErledigt(eintrag, 'Max', um1430);
    const neuerStatus = berechneAufgabenStatus(erledigt, um1430);
    expect(neuerStatus.typ).toBe('im_plan');
    expect(neuerStatus.naechsterTermin.getDate()).toBe(14);
  });

  it('deckt alle vier Statusfarben zu jeder vollen Stunde ab', () => {
    for (let stunde = 0; stunde < 24; stunde += 1) {
      const testZeit = new Date(2026, 10, 13, stunde, 20, 0);
      const eintraege = erzeugeStatusAbdeckungsFixture(testZeit);
      const statusListe = eintraege.map((e) => berechneAufgabenStatus(e, testZeit).typ);
      expect(statusListe).toContain('im_plan');
      expect(statusListe).toContain('bald_faellig');
      expect(statusListe).toContain('faellig');
      expect(statusListe).toContain('ueberfaellig');
    }
  });
});
