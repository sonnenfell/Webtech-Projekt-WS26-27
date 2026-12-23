// @vitest-environment node
import type { NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { erstelleRateLimiter } from '../../server/rateLimit.ts';
import type { PflegeStore } from '../../server/store.ts';
import {
  extrahiereBildId,
  validiereBeitrittCode,
  validiereBildBytes,
  validiereEintragInput,
  validiereIdParameter,
  validiereListeUpdate,
  validiereLogin,
  validiereMitgliedRolleUpdate,
  validiereNeueListe,
  validiereRegistrierung,
} from '../../server/validation.ts';

function basisEintragPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Katze Minka',
    kategorie: 'haustier',
    standort: 'Küche',
    aufgabe: 'Füttern',
    intervall: {
      typ: 'taeglich',
      uhrzeiten: ['08:00', '18:00'],
      wochentage: [0, 1, 2, 3, 4, 5, 6],
      woechentag: 0,
    },
    ...overrides,
  };
}

function erstelleMockReqRes(ip = '127.0.0.1') {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = undefined;

  const req = {
    ip,
    socket: { remoteAddress: ip },
  } as unknown as Request;

  const res = {
    setHeader: vi.fn((key: string, val: string) => {
      headers[key.toLowerCase()] = val;
    }),
    status: vi.fn((code: number) => {
      statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      body = payload;
      return res;
    }),
  } as unknown as Response;

  const next = vi.fn() as unknown as NextFunction;
  return {
    req,
    res,
    next,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (name: string) => headers[name.toLowerCase()],
  };
}

describe('server/validation', () => {
  it('prüft validiereIdParameter auf Typ, Länge und erlaubte Zeichen', () => {
    expect(validiereIdParameter(42, 'Listen-ID').ok).toBe(false);
    expect(validiereIdParameter('   ', 'Listen-ID').ok).toBe(false);
    expect(validiereIdParameter('a'.repeat(101), 'Listen-ID').ok).toBe(false);
    expect(validiereIdParameter('ungueltig/id', 'Listen-ID').ok).toBe(false);
    expect(validiereIdParameter('  liste_1-ok  ', 'Listen-ID')).toEqual({
      ok: true,
      wert: 'liste_1-ok',
    });
  });

  it('prüft validiereRegistrierung für gültige und ungültige Eingaben', () => {
    expect(validiereRegistrierung(null).ok).toBe(false);
    expect(validiereRegistrierung({ name: 123, email: 'a@b.de', passwort: '123456' }).ok).toBe(false);
    expect(validiereRegistrierung({ name: '   ', email: 'a@b.de', passwort: '123456' }).ok).toBe(false);
    expect(validiereRegistrierung({ name: 'a'.repeat(81), email: 'a@b.de', passwort: '123456' }).ok).toBe(false);
    expect(validiereRegistrierung({ name: 'Max', email: 123, passwort: '123456' }).ok).toBe(false);
    expect(validiereRegistrierung({ name: 'Max', email: 'kaputt', passwort: '123456' }).ok).toBe(false);
    expect(validiereRegistrierung({ name: 'Max', email: 'a@b.de', passwort: '123' }).ok).toBe(false);
    expect(validiereRegistrierung({ name: 'Max', email: 'a@b.de', passwort: 'x'.repeat(129) }).ok).toBe(false);
    expect(
      validiereRegistrierung({ name: ' Max ', email: ' MAX@WG.DE ', passwort: 'Geheim1!' }),
    ).toEqual({
      ok: true,
      wert: { name: 'Max', email: 'max@wg.de', passwort: 'Geheim1!' },
    });
  });

  it('prüft validiereLogin inkl. email-Fallback und Fehlerfällen', () => {
    expect(validiereLogin([]).ok).toBe(false);
    expect(validiereLogin({ kennung: 123, passwort: 'pw' }).ok).toBe(false);
    expect(validiereLogin({ kennung: '  ', passwort: 'pw' }).ok).toBe(false);
    expect(validiereLogin({ kennung: 'a'.repeat(255), passwort: 'pw' }).ok).toBe(false);
    expect(validiereLogin({ kennung: 'max@wg.de', passwort: '' }).ok).toBe(false);
    expect(validiereLogin({ kennung: 'max@wg.de', passwort: 'x'.repeat(129) }).ok).toBe(false);
    expect(validiereLogin({ email: ' lisa@wg.de ', passwort: 'pw' })).toEqual({
      ok: true,
      wert: { kennung: 'lisa@wg.de', passwort: 'pw' },
    });
  });

  it('prüft validiereNeueListe, validiereListeUpdate und validiereMitgliedRolleUpdate', () => {
    expect(validiereNeueListe('kein-objekt').ok).toBe(false);
    expect(validiereNeueListe({ name: 5 }).ok).toBe(false);
    expect(validiereNeueListe({ name: '  ' }).ok).toBe(false);
    expect(validiereNeueListe({ name: 'a'.repeat(81) }).ok).toBe(false);
    expect(validiereNeueListe({ name: 'WG', beschreibung: 123 }).ok).toBe(false);
    expect(validiereNeueListe({ name: 'WG', beschreibung: 'b'.repeat(301) }).ok).toBe(false);
    expect(validiereNeueListe({ name: 'WG', codeEinstellungen: 'falsch' }).ok).toBe(false);
    expect(
      validiereNeueListe({ name: 'WG', codeEinstellungen: { einmalig: 'ja', begrenztAuf24h: true } }).ok,
    ).toBe(false);
    expect(
      validiereNeueListe({
        name: ' WG ',
        beschreibung: '   ',
        codeEinstellungen: { einmalig: true, begrenztAuf24h: false },
      }),
    ).toEqual({
      ok: true,
      wert: {
        name: 'WG',
        beschreibung: undefined,
        codeEinstellungen: { einmalig: true, begrenztAuf24h: false },
      },
    });
    expect(validiereNeueListe({ name: 'WG', beschreibung: ' Hinweis ' })).toEqual({
      ok: true,
      wert: {
        name: 'WG',
        beschreibung: 'Hinweis',
        codeEinstellungen: { einmalig: false, begrenztAuf24h: true },
      },
    });

    expect(validiereListeUpdate(null).ok).toBe(false);
    expect(validiereListeUpdate({}).ok).toBe(false);
    expect(validiereListeUpdate({ name: 123 }).ok).toBe(false);
    expect(validiereListeUpdate({ name: '' }).ok).toBe(false);
    expect(validiereListeUpdate({ beschreibung: 42 }).ok).toBe(false);
    expect(validiereListeUpdate({ beschreibung: 'b'.repeat(301) }).ok).toBe(false);
    expect(validiereListeUpdate({ codeEinstellungen: {} }).ok).toBe(false);
    expect(validiereListeUpdate({ beschreibung: null })).toEqual({
      ok: true,
      wert: { beschreibung: null },
    });
    expect(validiereListeUpdate({ beschreibung: '   ' })).toEqual({
      ok: true,
      wert: { beschreibung: null },
    });
    expect(validiereListeUpdate({ name: ' Neu ', beschreibung: ' Text ' })).toEqual({
      ok: true,
      wert: { name: 'Neu', beschreibung: 'Text' },
    });

    expect(validiereMitgliedRolleUpdate(null).ok).toBe(false);
    expect(validiereMitgliedRolleUpdate({ rolle: 'superadmin' }).ok).toBe(false);
    expect(validiereMitgliedRolleUpdate({ rolle: 'admin' })).toEqual({ ok: true, wert: 'admin' });
    expect(validiereMitgliedRolleUpdate({ rolle: 'mitglied' })).toEqual({
      ok: true,
      wert: 'mitglied',
    });
  });

  it('prüft alle Zweige von validiereEintragInput (Intervall, Foto, Zeitstempel)', () => {
    expect(validiereEintragInput(null).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ name: 123 })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ name: ' ' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ kategorie: 'stein' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ standort: 123 })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ standort: '' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ aufgabe: 123 })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ aufgabe: 'a'.repeat(501) })).ok).toBe(false);

    // Intervall-Zweige
    expect(validiereEintragInput(basisEintragPayload({ intervall: null })).ok).toBe(false);
    expect(
      validiereEintragInput(basisEintragPayload({ intervall: { typ: 'jaehrlich', uhrzeiten: ['08:00'] } })).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(basisEintragPayload({ intervall: { typ: 'taeglich', uhrzeiten: [] } })).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(
        basisEintragPayload({
          intervall: { typ: 'taeglich', uhrzeiten: ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00'] },
        }),
      ).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(basisEintragPayload({ intervall: { typ: 'taeglich', uhrzeiten: [800] } })).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(basisEintragPayload({ intervall: { typ: 'taeglich', uhrzeiten: ['25:99'] } })).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(
        basisEintragPayload({ intervall: { typ: 'taeglich', uhrzeiten: ['08:00'], wochentage: 'mo' } }),
      ).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(
        basisEintragPayload({ intervall: { typ: 'taeglich', uhrzeiten: ['08:00'], wochentage: [7] } }),
      ).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(
        basisEintragPayload({ intervall: { typ: 'benutzerdefiniert', uhrzeiten: ['08:00'], wochentage: [] } }),
      ).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(
        basisEintragPayload({ intervall: { typ: 'woechentlich', uhrzeiten: ['08:00'] } }),
      ).ok,
    ).toBe(false);
    expect(
      validiereEintragInput(
        basisEintragPayload({ intervall: { typ: 'woechentlich', uhrzeiten: ['08:00'], woechentag: 9 } }),
      ).ok,
    ).toBe(false);

    // Foto-Zweige
    expect(validiereEintragInput(basisEintragPayload({ foto: 123 })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ foto: 'data:image/png;base64,abc' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ foto: 'https://evil.example/a.png' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ foto: '/images/../secret.png' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ foto: '   ' }))).toMatchObject({
      ok: true,
      wert: { foto: null },
    });
    expect(validiereEintragInput(basisEintragPayload({ foto: null }))).toMatchObject({
      ok: true,
      wert: { foto: null },
    });
    expect(validiereEintragInput(basisEintragPayload({ foto: '/images/test.webp' }))).toMatchObject({
      ok: true,
      wert: { foto: '/images/test.webp' },
    });
    expect(
      validiereEintragInput(basisEintragPayload({ foto: '/api/bilder/bild-abc-123' })),
    ).toMatchObject({
      ok: true,
      wert: { foto: '/api/bilder/bild-abc-123' },
    });

    // Zeitstempel und Bearbeiter
    expect(validiereEintragInput(basisEintragPayload({ zuletztErledigtAm: 123 })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ zuletztErledigtAm: ' ' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ zuletztErledigtAm: 'kein-datum' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ zuletztErledigtVon: 123 })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ zuletztErledigtVon: '   ' })).ok).toBe(false);
    expect(validiereEintragInput(basisEintragPayload({ abgedecktBis: 'kaputt' })).ok).toBe(false);
    expect(
      validiereEintragInput(
        basisEintragPayload({
          zuletztErledigtAm: '2026-12-01T10:00:00.000Z',
          zuletztErledigtVon: ' Lisa ',
          abgedecktBis: '',
        }),
      ),
    ).toMatchObject({
      ok: true,
      wert: {
        zuletztErledigtAm: '2026-12-01T10:00:00.000Z',
        zuletztErledigtVon: 'Lisa',
        abgedecktBis: null,
      },
    });
    expect(
      validiereEintragInput(basisEintragPayload({ abgedecktBis: '2026-12-02T10:00:00.000Z' })),
    ).toMatchObject({
      ok: true,
      wert: { abgedecktBis: '2026-12-02T10:00:00.000Z' },
    });
  });

  it('prüft validiereBildBytes, extrahiereBildId und validiereBeitrittCode', () => {
    expect(validiereBildBytes('image/jpeg', Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
    expect(validiereBildBytes('image/jpeg', Buffer.from([0xff, 0xd8]))).toBe(false);
    expect(
      validiereBildBytes('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe(true);
    expect(validiereBildBytes('image/png', Buffer.from([0x89, 0x50]))).toBe(false);
    expect(validiereBildBytes('image/webp', Buffer.from('RIFF1234WEBP'))).toBe(true);
    expect(validiereBildBytes('image/webp', Buffer.from('RIFF1234NOPE'))).toBe(false);

    expect(extrahiereBildId(undefined)).toBeNull();
    expect(extrahiereBildId('/images/demo.webp')).toBeNull();
    expect(extrahiereBildId(' /api/bilder/bild-xyz_1 ')).toBe('bild-xyz_1');

    expect(validiereBeitrittCode(null).ok).toBe(false);
    expect(validiereBeitrittCode({ code: 123 }).ok).toBe(false);
    expect(validiereBeitrittCode({ code: '  ' }).ok).toBe(false);
    expect(validiereBeitrittCode({ code: 'A'.repeat(51) }).ok).toBe(false);
    expect(validiereBeitrittCode({ code: '  WEBER-24  ' })).toEqual({
      ok: true,
      wert: 'WEBER-24',
    });
  });
});

describe('server/rateLimit', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('nutzt ohne Store den In-Memory-Fallback, setzt Retry-After und öffnet nach Ablauf wieder', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T12:00:00.000Z'));

    const limiter = erstelleRateLimiter({
      fensterMs: 5_000,
      maxAnfragen: 2,
      bereich: 'test',
    });

    const r1 = erstelleMockReqRes('10.0.0.1');
    limiter(r1.req, r1.res, r1.next);
    expect(r1.next).toHaveBeenCalledTimes(1);

    const r2 = erstelleMockReqRes('10.0.0.1');
    limiter(r2.req, r2.res, r2.next);
    expect(r2.next).toHaveBeenCalledTimes(1);

    const r3 = erstelleMockReqRes('10.0.0.1');
    limiter(r3.req, r3.res, r3.next);
    expect(r3.next).not.toHaveBeenCalled();
    expect(r3.getStatus()).toBe(429);
    expect(r3.getHeader('retry-after')).toBe('5');

    // Nach Ablauf des Zeitfensters wird der Zähler zurückgesetzt
    vi.advanceTimersByTime(5_001);
    const r4 = erstelleMockReqRes('10.0.0.1');
    limiter(r4.req, r4.res, r4.next);
    expect(r4.next).toHaveBeenCalledTimes(1);
  });

  it('leitet Store-Fehler an Express next(fehler) weiter', async () => {
    const boom = new Error('DB down');
    const kaputterStore = {
      pruefeRateLimit: vi.fn().mockRejectedValue(boom),
    } as unknown as PflegeStore;

    const limiter = erstelleRateLimiter({ fensterMs: 1000, maxAnfragen: 5 }, kaputterStore);
    const ctx = erstelleMockReqRes('10.0.0.2');
    await limiter(ctx.req, ctx.res, ctx.next);
    expect(ctx.next).toHaveBeenCalledWith(boom);
  });
});
