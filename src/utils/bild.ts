/** Clientseitige Bildvalidierung und kompakte Binär-Komprimierung für den Bilder-Upload. */

export const MAX_BILD_DATEI_BYTES = 5 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 1_500_000;
const ERLAUBTE_TYPEN = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Liest ein ausgewähltes Foto ein und verkleinert es bei Bedarf auf max. 900px Breite,
 * damit die Übertragung als binärer Upload kompakt unter 1,5 MB bleibt.
 */
export async function verarbeiteFotoDatei(datei: File): Promise<Blob> {
  if (!ERLAUBTE_TYPEN.has(datei.type)) {
    throw new Error('Bitte nur JPG-, PNG- oder WebP-Bilder auswählen.');
  }
  if (datei.size > MAX_BILD_DATEI_BYTES) {
    throw new Error('Das Bild ist größer als 5 MB. Bitte ein kleineres Foto wählen.');
  }

  // Kleine Dateien oder Umgebungen ohne DOM/Canvas direkt unverändert zurückgeben
  if (datei.size < 250_000 || typeof document === 'undefined') {
    return datei;
  }

  const rohDataUrl = await leseDateiAlsDataUrl(datei);
  const ergebnis = await verkleinereBild(rohDataUrl, 900, datei);
  if (ergebnis.size > MAX_UPLOAD_BYTES) {
    throw new Error('Das verkleinerte Foto überschreitet die maximale Upload-Größe von 1,5 MB.');
  }
  return ergebnis;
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

function verkleinereBild(dataUrl: string, maxBreite: number, original: File): Promise<Blob> {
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
        resolve(original);
        return;
      }
      ctx.drawImage(img, 0, 0, breite, hoehe);
      canvas.toBlob(
        (komprimiert) => {
          if (komprimiert && komprimiert.size < original.size) {
            resolve(komprimiert);
            return;
          }
          resolve(original);
        },
        'image/jpeg',
        0.8,
      );
    };
    img.onerror = () => resolve(original);
    img.src = dataUrl;
  });
}
