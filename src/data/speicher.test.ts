import { beforeEach, describe, expect, it } from 'vitest';
import {
  SPEICHER_SCHLUESSEL,
  erzeugeStartZustand,
  ladeAppZustand,
  speichereAppZustand,
} from './speicher';

describe('LocalStorage Speicher', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('initialisiert beim ersten Start Beispieldaten und speichert sie', () => {
    const { zustand, fehler } = ladeAppZustand();
    expect(fehler).toBe('');
    expect(zustand.listen.length).toBeGreaterThanOrEqual(3);
    expect(zustand.benutzer.length).toBeGreaterThanOrEqual(4);
    expect(window.localStorage.getItem(SPEICHER_SCHLUESSEL)).not.toBeNull();
  });

  it('faellt bei defekten Speicherdaten sicher auf Beispieldaten zurueck', () => {
    window.localStorage.setItem(SPEICHER_SCHLUESSEL, '{ungueltig');
    const { zustand, fehler } = ladeAppZustand();
    expect(fehler).not.toBe('');
    expect(zustand.listen.length).toBeGreaterThanOrEqual(3);
  });

  it('speichert und laedt geaenderte Listen konsistent', () => {
    const start = erzeugeStartZustand();
    start.listen[0].name = 'Test-WG';
    expect(speichereAppZustand(start)).toBe(true);
    const geladen = ladeAppZustand();
    expect(geladen.zustand.listen[0].name).toBe('Test-WG');
  });
});
