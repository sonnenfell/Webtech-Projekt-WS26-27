import { useCallback, useEffect, useRef, useState } from 'react';

export type Route =
  | { typ: 'start' }
  | { typ: 'anmelden' }
  | { typ: 'neu' }
  | { typ: 'detail'; eintragId: string }
  | { typ: 'bearbeiten'; eintragId: string }
  | { typ: 'einstellungen' }
  | { typ: 'neueListe' }
  | { typ: 'beitreten' }
  | { typ: 'unbekannt' };

const INTERNE_ANKER = new Set(['hauptinhalt']);

function istInternerAnker(hashOhneRaute: string): boolean {
  return INTERNE_ANKER.has(hashOhneRaute);
}

function leseHashPfad(): string {
  const pfad = window.location.hash.slice(1);
  if (!pfad || istInternerAnker(pfad)) return '/';
  return pfad;
}

/** Ordnet einen Hash-Pfad (ohne führendes `#`) der passenden Anwendungsroute zu. */
export function parseRoute(pfad: string): Route {
  if (!pfad || pfad === '/') return { typ: 'start' };
  if (pfad === '/anmelden') return { typ: 'anmelden' };
  if (pfad === '/eintraege/neu') return { typ: 'neu' };
  if (pfad === '/liste/einstellungen') return { typ: 'einstellungen' };
  if (pfad === '/liste/neu') return { typ: 'neueListe' };
  if (pfad === '/liste/beitreten') return { typ: 'beitreten' };

  const detailMatch = /^\/eintraege\/([^/]+)(\/bearbeiten)?$/.exec(pfad);
  if (detailMatch) {
    try {
      return {
        typ: detailMatch[2] ? 'bearbeiten' : 'detail',
        eintragId: decodeURIComponent(detailMatch[1]),
      };
    } catch {
      return { typ: 'unbekannt' };
    }
  }
  return { typ: 'unbekannt' };
}

/**
 * Verwaltet das Hash-basierte Routing für PflegeRunde samt Browser-Verlauf.
 */
export function useHashRoute(onWechsel?: () => void) {
  const [pfad, setPfad] = useState<string>(leseHashPfad);
  const letzterPfadRef = useRef(pfad);
  const onWechselRef = useRef(onWechsel);

  useEffect(() => {
    onWechselRef.current = onWechsel;
  }, [onWechsel]);

  useEffect(() => {
    letzterPfadRef.current = pfad;
    const zielHash = `#${pfad}`;
    if (
      window.location.hash !== zielHash &&
      !(pfad === '/' && window.location.hash === '')
    ) {
      window.history.pushState(null, '', zielHash);
    }
  }, [pfad]);

  useEffect(() => {
    // Sowohl hashchange (direkte Hash-Links) als auch popstate (Browser-Zurück/Vor)
    // abfangen; letzterPfadRef verhindert doppelte Verarbeitung bei beiden Events
    const beiVerlaufWechsel = () => {
      const rohPfad = window.location.hash.slice(1);
      if (istInternerAnker(rohPfad)) {
        document.getElementById(rohPfad)?.focus();
        return;
      }
      const neuerPfad = rohPfad || '/';
      if (neuerPfad === letzterPfadRef.current) return;
      letzterPfadRef.current = neuerPfad;
      setPfad(neuerPfad);
      onWechselRef.current?.();
      window.scrollTo({ top: 0 });
    };

    window.addEventListener('hashchange', beiVerlaufWechsel);
    window.addEventListener('popstate', beiVerlaufWechsel);
    return () => {
      window.removeEventListener('hashchange', beiVerlaufWechsel);
      window.removeEventListener('popstate', beiVerlaufWechsel);
    };
  }, []);

  const navigiere = useCallback(
    (zielPfad: string, optionen?: { meldungBehalten?: boolean }) => {
      setPfad(zielPfad);
      if (!optionen?.meldungBehalten) {
        onWechselRef.current?.();
      }
      window.scrollTo({ top: 0 });
    },
    [],
  );

  const geheZurueck = useCallback(
    (fallback = '/') => {
      navigiere(fallback);
    },
    [navigiere],
  );

  const route = parseRoute(pfad);

  return { pfad, route, navigiere, geheZurueck };
}
