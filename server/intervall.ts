import type { AufgabenStatus, IntervallConfig, PflegeEintrag } from './types.ts';

export const ZEHN_STUNDEN_MS = 10 * 60 * 60 * 1000;
export const UEBERFAELLIG_SCHWELLE = 0.15;
export const ALLE_WOCHENTAGE = [0, 1, 2, 3, 4, 5, 6];

/** Wandelt Date.getDay() (0 = So) in 0 = Mo ... 6 = So um. */
export function zuDeutschemWochentag(datum: Date): number {
  return (datum.getDay() + 6) % 7;
}

/** Formatiert Stunde und Minute als "HH:MM". */
export function formatiereUhrzeit(stunde: number, minute: number): string {
  return `${String(stunde).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Sortiert und bereinigt Uhrzeiten ("HH:MM"), max. 5 Stück, mindestens 1 Fallback. */
export function normalisiereUhrzeiten(uhrzeiten: string[]): string[] {
  const gueltig = Array.from(
    new Set(
      uhrzeiten
        .map((zeit) => zeit.trim())
        .filter((zeit) => /^([01]\d|2[0-3]):[0-5]\d$/.test(zeit)),
    ),
  ).sort();
  return gueltig.length > 0 ? gueltig.slice(0, 5) : ['09:00'];
}

function aktiveWochentage(config: IntervallConfig): number[] {
  if (config.typ === 'taeglich') return ALLE_WOCHENTAGE;
  if (config.typ === 'woechentlich') return [Math.max(0, Math.min(6, config.woechentag))];
  const bereinigt = Array.from(new Set(config.wochentage.filter((t) => t >= 0 && t <= 6))).sort((a, b) => a - b);
  return bereinigt.length > 0 ? bereinigt : ALLE_WOCHENTAGE;
}

/** Erzeugt alle geplanten Zeitpunkte in einem Tagesfenster rund um ein Referenzdatum. */
function erzeugeTermine(config: IntervallConfig, anker: Date, tageZurueck: number, tageVoraus: number): Date[] {
  const zeiten = normalisiereUhrzeiten(config.uhrzeiten);
  const tage = new Set(aktiveWochentage(config));
  const basis = new Date(anker.getFullYear(), anker.getMonth(), anker.getDate());
  const termine: Date[] = [];

  for (let offset = -tageZurueck; offset <= tageVoraus; offset += 1) {
    const tag = new Date(basis.getFullYear(), basis.getMonth(), basis.getDate() + offset);
    if (!tage.has(zuDeutschemWochentag(tag))) continue;

    for (const zeit of zeiten) {
      const [h, m] = zeit.split(':').map(Number);
      termine.push(new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), h, m, 0, 0));
    }
  }
  return termine.sort((a, b) => a.getTime() - b.getTime());
}

function bewerteZeitdifferenz(naechsterTermin: Date, intervallMs: number, jetzt: Date): AufgabenStatus {
  const verbleibendMs = naechsterTermin.getTime() - jetzt.getTime();

  if (verbleibendMs > ZEHN_STUNDEN_MS) {
    return {
      typ: 'im_plan',
      naechsterTermin,
      intervallMs,
      verbleibendMs,
      ueberfaelligMs: 0,
      gelbAnteil: 0,
    };
  }

  if (verbleibendMs > 0) {
    const gelbAnteil = Math.min(1, Math.max(0, (ZEHN_STUNDEN_MS - verbleibendMs) / ZEHN_STUNDEN_MS));
    return {
      typ: 'bald_faellig',
      naechsterTermin,
      intervallMs,
      verbleibendMs,
      ueberfaelligMs: 0,
      gelbAnteil,
    };
  }

  const ueberfaelligMs = Math.abs(verbleibendMs);
  const typ = ueberfaelligMs > intervallMs * UEBERFAELLIG_SCHWELLE ? 'ueberfaellig' : 'faellig';

  return {
    typ,
    naechsterTermin,
    intervallMs,
    verbleibendMs,
    ueberfaelligMs,
    gelbAnteil: 1,
  };
}

/**
 * Berechnet Fälligkeit, Intervalllänge und Fortschrittsanteil für einen Pflegeeintrag.
 * - > 10 Std. verbleibend: "im_plan"
 * - <= 10 Std. verbleibend: "bald_faellig"
 * - fällig bis <= 15 % des Intervalls überfällig: "faellig"
 * - > 15 % des Intervalls überfällig: "ueberfaellig"
 */
export function berechneAufgabenStatus(eintrag: PflegeEintrag, jetzt: Date = new Date()): AufgabenStatus {
  const erledigtMs = Date.parse(eintrag.zuletztErledigtAm);
  const abgedecktMs = eintrag.abgedecktBis ? Date.parse(eintrag.abgedecktBis) : Number.NaN;
  const referenzMs = Math.max(
    Number.isFinite(erledigtMs) ? erledigtMs : jetzt.getTime(),
    Number.isFinite(abgedecktMs) ? abgedecktMs : 0,
  );
  const anker = new Date(referenzMs);

  const termine = erzeugeTermine(eintrag.intervall, anker, 14, 21);
  let trefferIndex = termine.findIndex((termin) => termin.getTime() > referenzMs);

  if (trefferIndex === -1) {
    const fallbackTermin = new Date(referenzMs + 24 * 60 * 60 * 1000);
    return {
      typ: 'im_plan',
      naechsterTermin: fallbackTermin,
      intervallMs: 24 * 60 * 60 * 1000,
      verbleibendMs: fallbackTermin.getTime() - jetzt.getTime(),
      ueberfaelligMs: 0,
      gelbAnteil: 0,
    };
  }

  // Liegt im Standard-Rückblick (-14 Tage) kein vorheriger Termin, erweitern wir das Fenster auf 21 Tage,
  // um auch bei seltenen Intervallen einen realistischen Abstand zum Vorgängertermin zu bestimmen.
  if (trefferIndex === 0) {
    const erweitert = erzeugeTermine(eintrag.intervall, anker, 21, 21);
    trefferIndex = erweitert.findIndex((termin) => termin.getTime() > referenzMs);
    const naechster = erweitert[trefferIndex];
    const vorheriger = trefferIndex > 0 ? erweitert[trefferIndex - 1] : null;
    const intervallMs = vorheriger
      ? Math.max(60 * 60 * 1000, naechster.getTime() - vorheriger.getTime())
      : 24 * 60 * 60 * 1000;
    return bewerteZeitdifferenz(naechster, intervallMs, jetzt);
  }

  const naechster = termine[trefferIndex];
  const vorheriger = termine[trefferIndex - 1];
  const intervallMs = Math.max(60 * 60 * 1000, naechster.getTime() - vorheriger.getTime());
  return bewerteZeitdifferenz(naechster, intervallMs, jetzt);
}

/**
 * Aktualisiert einen Eintrag beim Erledigen.
 * Liegt der nächste Termin im 10h-/50%-Fenster, wird er über abgedecktBis direkt mit abgedeckt.
 * Bei wöchentlichen Aufgaben rollt der Wochentag auf den aktuellen Tag weiter.
 */
export function markiereEintragErledigt(
  eintrag: PflegeEintrag,
  benutzerName: string,
  jetzt: Date = new Date(),
): PflegeEintrag {
  const aktuellerStatus = berechneAufgabenStatus(eintrag, jetzt);
  const vorzeitigFenster = Math.min(aktuellerStatus.intervallMs * 0.5, ZEHN_STUNDEN_MS);
  const decktBaldigenTerminAb =
    aktuellerStatus.verbleibendMs > 0 && aktuellerStatus.verbleibendMs <= vorzeitigFenster;

  const naechstesIntervall: IntervallConfig =
    eintrag.intervall.typ === 'woechentlich'
      ? { ...eintrag.intervall, woechentag: zuDeutschemWochentag(jetzt) }
      : eintrag.intervall;

  const aktualisiert: PflegeEintrag = {
    ...eintrag,
    intervall: naechstesIntervall,
    zuletztErledigtAm: jetzt.toISOString(),
    zuletztErledigtVon: benutzerName,
  };

  if (decktBaldigenTerminAb) {
    aktualisiert.abgedecktBis = aktuellerStatus.naechsterTermin.toISOString();
  } else {
    delete aktualisiert.abgedecktBis;
  }

  return aktualisiert;
}
