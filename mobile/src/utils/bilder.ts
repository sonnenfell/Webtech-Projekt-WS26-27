/** Auflösung von Demo-Standortfotos (lokal gebündelt) und geschützten Backend-Bild-URLs. */
import { Platform } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { API_URL, gibAktuellesBearerToken } from '../api';

const DEMO_BILDER: Record<string, ImageSourcePropType> = {
  '/images/katze-futterplatz.webp': require('../../assets/images/demo/katze-futterplatz.webp'),
  '/images/monstera-fensterbank.webp': require('../../assets/images/demo/monstera-fensterbank.webp'),
  '/images/balkon-tomaten.webp': require('../../assets/images/demo/balkon-tomaten.webp'),
};

/**
 * Liefert eine React-Native-`ImageSource`:
 * - Demo-Pfade (`/images/...`) verweisen auf die in `mobile/assets/images/demo/` gebündelten WebP-Dateien.
 * - Hochgeladene Fotos (`/api/bilder/...`) zeigen auf `API_URL` (auf iOS/Android inkl. Bearer-Header).
 */
export function loeseBildQuelle(foto?: string): ImageSourcePropType | undefined {
  if (!foto) return undefined;

  const demoAsset = DEMO_BILDER[foto];
  if (demoAsset) return demoAsset;

  if (foto.startsWith('/api/')) {
    const uri = `${API_URL}${foto}`;
    const token = gibAktuellesBearerToken();
    if (Platform.OS !== 'web' && token) {
      return {
        uri,
        headers: { Authorization: `Bearer ${token}` },
      };
    }
    return { uri };
  }

  return { uri: foto };
}
