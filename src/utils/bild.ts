/** Clientseitige Bildvalidierung und kompakte Komprimierung fuer API-Uebertragung und MongoDB. */

export const MAX_BILD_DATEI_BYTES = 5 * 1024 * 1024;
const ERLAUBTE_TYPEN = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Liest ein ausgewaehltes Foto ein und verkleinert es bei Bedarf auf max. 900px Breite,
 * damit die Uebertragung an die Web-API und die Speicherung in MongoDB kompakt bleiben.
 */
export async function verarbeiteFotoDatei(datei: File): Promise<string> {
  if (!ERLAUBTE_TYPEN.has(datei.type)) {
    throw new Error('Bitte nur JPG-, PNG- oder WebP-Bilder auswählen.');
  }
  if (datei.size > MAX_BILD_DATEI_BYTES) {
    throw new Error('Das Bild ist größer als 5 MB. Bitte ein kleineres Foto wählen.');
  }

  const rohDataUrl = await leseDateiAlsDataUrl(datei);

  // Wenn das Bild bereits klein ist (< 250 KB) oder kein Canvas unterstuetzt wird, direkt nutzen
  if (rohDataUrl.length < 250_000 || typeof document === 'undefined') {
    return rohDataUrl;
  }

  return verkleinereBild(rohDataUrl, 900);
}

function leseDateiAlsDataUrl(datei: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Bild konnte nicht gelesen werden.'));
    };
    reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
    reader.readAsDataURL(datei);
  });
}

function verkleinereBild(dataUrl: string, maxBreite: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const skalierung = img.width > maxBreite ? maxBreite / img.width : 1;
      const breite = Math.round(img.width * skalierung);
      const hoehe = Math.round(img.height * skalierung);

      const canvas = document.createElement('canvas');
      canvas.width = breite;
      canvas.height = hoehe;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, breite, hoehe);
      const komprimiert = canvas.toDataURL('image/jpeg', 0.8);
      resolve(komprimiert.length < dataUrl.length ? komprimiert : dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
