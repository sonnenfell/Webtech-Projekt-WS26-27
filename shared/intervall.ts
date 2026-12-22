/** Gemeinsame Intervall-, Fälligkeits- und Formatierungslogik für Frontend und Backend. */
import type { AufgabenStatus, IntervallConfig, PflegeEintrag } from './types.ts';

export const ZEHN_STUNDEN_MS = 10 * 60 * 60 * 1000;
export const UEBERFAELLIG_SCHWELLE = 0.15;
export const WOCHENTAGE_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
export const ALLE_WOCHENTAGE = [0, 1, 2, 3, 4, 5, 6];

/** Rechnet Date.getDay() (0 = Sonntag) auf eine Montag-bis-Sonntag-Skala (0 bis 6) um. */
export function zuDeutschemWochentag(datum: Date): number {
  return (datum.getDay() + 6) % 7;
}

/** Formatiert Stunde und Minute als "HH:MM". */
export function formatiereUhrzeit(stunde: number, minute: number): string {
  return `${String(stunde).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Bereinigt und sortiert Uhrzeiten im Format "HH:MM" (maximal 5 Stück, mit "09:00" als Fallback). */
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
  const bereinigt = Array.from(new Set(config.wochentage.filter((t) => t >= 0 && t <= 6))).sort(
    (a, b) => a - b,
  );
  return bereinigt.length > 0 ? bereinigt : ALLE_WOCHENTAGE;
}

/** Erzeugt alle geplanten Zeitpunkte in einem Tagesfenster rund um ein Referenzdatum. */
function erzeugeTermine(
  config: IntervallConfig,
  anker: Date,
  tageZurueck: number,
  tageVoraus: number,
): Date[] {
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

function bewerteZeitdifferenz(
  naechsterTermin: Date,
  intervallMs: number,
  jetzt: Date,
): AufgabenStatus {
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
 * Berechnet Fälligkeit, Intervalllänge und Fortschrittsanteil für den Erledigt-Button.
 * - > 10 Std. verbleibend: komplett grün ("im_plan")
 * - <= 10 Std. verbleibend: zunehmender Gelbanteil im Ring ("bald_faellig")
 * - fällig bis <= 15% des Intervalls überfällig: gelb ("faellig")
 * - > 15% des Intervalls überfällig: rot ("ueberfaellig")
 */
export function berechneAufgabenStatus(
  eintrag: PflegeEintrag,
  jetzt: Date = new Date(),
): AufgabenStatus {
  const erledigtMs = Date.parse(eintrag.zuletztErledigtAm);
  const abgedecktMs = eintrag.abgedecktBis ? Date.parse(eintrag.abgedecktBis) : Number.NaN;
  const referenzMs = Math.max(
    Number.isFinite(erledigtMs) ? erledigtMs : jetzt.getTime(),
    Number.isFinite(abgedecktMs) ? abgedecktMs : 0,
  );
  const anker = new Date(referenzMs);

  // Genügend Tage vor und nach dem Anker abdecken (auch für wöchentliche Aufgaben)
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

  // Sicherstellen, dass auch ein Vorgängertermin für die Intervalllänge existiert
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
 * Erstellt die aktualisierten Felder beim Klick auf "Erledigt" / "Erledigen".
 * Wenn die Aufgabe bereits im gelben Fortschrittsfenster (<= 10 Std. bzw. <= 50% des Intervalls)
 * fällig wird, gilt der nächste unmittelbar bevorstehende Termin direkt mit als abgedeckt.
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

/** Formatiert das Intervall kompakt und menschlich lesbar. */
export function formatiereIntervallKurz(intervall: IntervallConfig): string {
  const zeitenText = normalisiereUhrzeiten(intervall.uhrzeiten).join(', ') + ' Uhr';
  if (intervall.typ === 'taeglich') {
    return `Täglich (${zeitenText})`;
  }
  if (intervall.typ === 'woechentlich') {
    return `Wöchentlich (${zeitenText})`;
  }
  const aktiveTage = aktiveWochentage(intervall);
  if (aktiveTage.length === 7) {
    return `Benutzerdefiniert: täglich (${zeitenText})`;
  }
  const tageKuerzel = aktiveTage.map((t) => WOCHENTAGE_KURZ[t]).join(', ');
  return `${tageKuerzel} (${zeitenText})`;
}

/** Formatiert einen Zeitstempel relativ zu heute (z. B. "Heute, 08:00 Uhr" oder "vor 3 Tagen"). */
export function formatiereVergangen(isoDatum: string, jetzt: Date = new Date()): string {
  const datum = new Date(isoDatum);
  if (Number.isNaN(datum.getTime())) return 'Unbekannt';

  const heuteStart = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()).getTime();
  const datumStart = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate()).getTime();
  const tagesDifferenz = Math.round((heuteStart - datumStart) / (24 * 60 * 60 * 1000));
  const uhrzeit = formatiereUhrzeit(datum.getHours(), datum.getMinutes());

  if (tagesDifferenz === 0) return `Heute, ${uhrzeit} Uhr`;
  if (tagesDifferenz === 1) return `Gestern, ${uhrzeit} Uhr`;
  if (tagesDifferenz > 1 && tagesDifferenz <= 14) return `vor ${tagesDifferenz} Tagen`;

  return `${datum.toLocaleDateString('de-DE')}, ${uhrzeit} Uhr`;
}

function formatiereDauerKurz(ms: number): string {
  const minutenGesamt = Math.max(1, Math.round(ms / 60000));
  if (minutenGesamt < 60) return `${minutenGesamt} Min.`;
  const stunden = Math.floor(minutenGesamt / 60);
  const restMin = minutenGesamt % 60;
  if (stunden < 24) {
    return restMin >= 15 ? `${stunden} Std. ${restMin} Min.` : `${stunden} Std.`;
  }
  const tage = Math.round(stunden / 24);
  return tage === 1 ? '1 Tag' : `${tage} Tagen`;
}

/** Beschreibt, wann die Aufgabe wieder fällig ist oder wie lange sie überfällig ist. */
export function formatiereNaechstenTermin(status: AufgabenStatus, jetzt: Date = new Date()): string {
  if (status.typ === 'ueberfaellig' || status.typ === 'faellig') {
    if (status.ueberfaelligMs < 60 * 1000) {
      return 'Jetzt fällig';
    }
    const dauer = formatiereDauerKurz(status.ueberfaelligMs);
    return status.typ === 'ueberfaellig'
      ? `Seit ${dauer} überfällig, bitte bald erledigen`
      : `Fällig seit ${dauer}`;
  }

  const heuteStart = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()).getTime();
  const zielStart = new Date(
    status.naechsterTermin.getFullYear(),
    status.naechsterTermin.getMonth(),
    status.naechsterTermin.getDate(),
  ).getTime();
  const tagDiff = Math.round((zielStart - heuteStart) / (24 * 60 * 60 * 1000));
  const uhrzeit = formatiereUhrzeit(
    status.naechsterTermin.getHours(),
    status.naechsterTermin.getMinutes(),
  );
  const inDauer = formatiereDauerKurz(status.verbleibendMs);

  if (tagDiff === 0) return `Wieder heute, ${uhrzeit} Uhr (in ${inDauer})`;
  if (tagDiff === 1) return `Wieder morgen, ${uhrzeit} Uhr (in ${inDauer})`;
  if (tagDiff === 7) return `Wieder in 1 Woche (${uhrzeit} Uhr)`;
  return `Wieder am ${WOCHENTAGE_KURZ[zuDeutschemWochentag(status.naechsterTermin)]}, ${uhrzeit} Uhr (in ${inDauer})`;
}
