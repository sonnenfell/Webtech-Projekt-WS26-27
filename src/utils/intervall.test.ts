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
    // > 10 Std. verbleibend -> im_plan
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
    // in 5 Std. fällig -> bald_faellig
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
    // seit 2 Std. fällig (<= 15% von 24h) -> faellig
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
    // seit 6 Std. überfällig (> 15% von 24h) -> ueberfaellig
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
  it('bleibt bei mehr als 10 Stunden Restzeit komplett gruen (im_plan)', () => {
    const eintrag = basisEintrag();
    const jetzt = new Date('2026-11-13T07:00:00'); // noch 11 Std. bis 18:00
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('im_plan');
    expect(status.gelbAnteil).toBe(0);
  });

  it('zeigt innerhalb der letzten 10 Stunden einen wachsenden Gelbanteil', () => {
    const eintrag = basisEintrag();
    const jetzt5h = new Date('2026-11-13T13:00:00'); // noch 5 Std. -> 50% gelb
    const status5h = berechneAufgabenStatus(eintrag, jetzt5h);
    expect(status5h.typ).toBe('bald_faellig');
    expect(status5h.gelbAnteil).toBeCloseTo(0.5, 2);

    const jetzt2h = new Date('2026-11-13T16:00:00'); // noch 2 Std. -> 80% gelb
    const status2h = berechneAufgabenStatus(eintrag, jetzt2h);
    expect(status2h.typ).toBe('bald_faellig');
    expect(status2h.gelbAnteil).toBeCloseTo(0.8, 2);
  });

  it('wird bei Faelligkeit bis 15% des Intervalls gelb (faellig)', () => {
    const eintrag = basisEintrag(); // Intervall 24h -> 15% sind 3.6h (3h 36m)
    const jetzt = new Date('2026-11-13T20:00:00'); // 2 Std. überfällig (< 3.6h)
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('faellig');
  });

  it('wird bei mehr als 15% Ueberfaelligkeit rot (ueberfaellig)', () => {
    const eintrag = basisEintrag(); // 15% von 24h = 3.6h
    const jetzt = new Date('2026-11-13T22:00:00'); // 4 Std. überfällig (> 3.6h)
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('ueberfaellig');
  });

  it('beruecksichtigt bei benutzerdefinierten Tagen nur ausgewaehlte Wochentage', () => {
    // 2026-11-13 ist Freitag (Index 4). Nur Montag (0) und Mittwoch (2) aktiv.
    const eintrag = basisEintrag({
      intervall: {
        typ: 'benutzerdefiniert',
        uhrzeiten: ['09:00'],
        wochentage: [0, 2],
        woechentag: 0,
      },
      zuletztErledigtAm: '2026-11-11T09:05:00', // Mittwoch erledigt
    });
    const jetzt = new Date('2026-11-13T12:00:00'); // Freitag -> nächster Termin Montag 16.11. 09:00
    const status = berechneAufgabenStatus(eintrag, jetzt);
    expect(status.typ).toBe('im_plan');
    expect(status.naechsterTermin.getDay()).toBe(1); // Montag
    expect(formatiereIntervallKurz(eintrag.intervall)).toBe('Mo, Mi (09:00 Uhr)');
  });

  it('setzt woechentliche Aufgaben beim Erledigen sauber um eine Woche weiter', () => {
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
    const eintrag = basisEintrag(); // täglich 18:00
    const um1430 = new Date('2026-11-13T14:30:00'); // 3.5 Std. vor 18:00 -> bald_faellig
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
