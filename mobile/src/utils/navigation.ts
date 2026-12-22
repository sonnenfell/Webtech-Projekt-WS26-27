/** Hilfsfunktion für deep-link- und reload-sichere Zurück-Navigation mit Expo Router. */
interface NavigationsRouter {
  canGoBack: () => boolean;
  back: () => void;
  replace: (href: '/') => void;
}

export function zurueckOderStartseite(router: NavigationsRouter): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}
