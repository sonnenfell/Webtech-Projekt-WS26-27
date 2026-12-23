import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_BILD_DATEI_BYTES, verarbeiteFotoDatei } from './bild';

function erstelleDatei(name: string, type: string, size: number): File {
  const datei = new File(['bilddaten'], name, { type });
  Object.defineProperty(datei, 'size', { value: size });
  return datei;
}

interface ImageMockOptionen {
  width?: number;
  height?: number;
  fehler?: boolean;
}

// jsdom dekodiert keine echten Bilddaten und bietet keinen 2D-Canvas-Kontext; beides wird für die Skalierungstests gezielt simuliert.
function mockImage(optionen: ImageMockOptionen = {}) {
  const width = optionen.width ?? 1800;
  const height = optionen.height ?? 1200;
  const fehler = optionen.fehler ?? false;

  class MockImage {
    width = width;
    height = height;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private gespeicherteSrc = '';

    get src(): string {
      return this.gespeicherteSrc;
    }

    set src(wert: string) {
      this.gespeicherteSrc = wert;
      queueMicrotask(() => {
        if (fehler) {
          this.onerror?.();
        } else {
          this.onload?.();
        }
      });
    }
  }

  vi.stubGlobal('Image', MockImage);
}

interface CanvasMockOptionen {
  ctxVorhanden?: boolean;
  toBlobErgebnis?: Blob | null;
}

function mockCanvas(optionen: CanvasMockOptionen = {}) {
  const drawImage = vi.fn();
  const toBlob = vi.fn((callback: BlobCallback) => {
    callback(optionen.toBlobErgebnis === undefined ? null : optionen.toBlobErgebnis);
  });
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => (optionen.ctxVorhanden === false ? null : { drawImage })),
    toBlob,
  };

  const originalCreateElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
    if (tagName === 'canvas') {
      return canvas as unknown as HTMLCanvasElement;
    }
    return originalCreateElement(tagName);
  });

  return { canvas, drawImage, toBlob };
}

describe('verarbeiteFotoDatei', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lehnt nicht unterstützte MIME-Typen ab', async () => {
    for (const type of ['image/gif', 'image/svg+xml', 'application/pdf']) {
      await expect(verarbeiteFotoDatei(erstelleDatei('test', type, 1024))).rejects.toThrow(
        'Bitte nur JPG-, PNG- oder WebP-Bilder auswählen.',
      );
    }
  });

  it('lehnt Dateien größer als 5 MB ab', async () => {
    const zuGross = erstelleDatei('riesig.jpg', 'image/jpeg', MAX_BILD_DATEI_BYTES + 1);
    await expect(verarbeiteFotoDatei(zuGross)).rejects.toThrow(
      'Das Bild ist größer als 5 MB. Bitte ein kleineres Foto wählen.',
    );
  });

  it('gibt kleine gültige JPEG-, PNG- und WebP-Dateien unverändert zurück', async () => {
    for (const [name, type] of [
      ['foto.jpg', 'image/jpeg'],
      ['foto.png', 'image/png'],
      ['foto.webp', 'image/webp'],
    ] as const) {
      const datei = erstelleDatei(name, type, 100_000);
      await expect(verarbeiteFotoDatei(datei)).resolves.toBe(datei);
    }
  });

  it('gibt große Dateien ohne document unverändert zurück', async () => {
    const datei = erstelleDatei('gross.jpg', 'image/jpeg', 300_000);
    // setupTests.ts ruft nach jedem Test cleanup() auf, daher muss document noch vor Testende wiederhergestellt werden
    try {
      vi.stubGlobal('document', undefined);
      await expect(verarbeiteFotoDatei(datei)).resolves.toBe(datei);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('skaliert breite Bilder auf maximal 900 Pixel herunter und komprimiert als JPEG', async () => {
    const datei = erstelleDatei('panorama.png', 'image/png', 300_000);
    const komprimiert = new Blob(['klein'], { type: 'image/jpeg' });
    mockImage({ width: 1800, height: 1200 });
    const { canvas, drawImage, toBlob } = mockCanvas({ toBlobErgebnis: komprimiert });

    const ergebnis = await verarbeiteFotoDatei(datei);

    expect(canvas.width).toBe(900);
    expect(canvas.height).toBe(600);
    expect(drawImage).toHaveBeenCalledWith(expect.any(Object), 0, 0, 900, 600);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.8);
    expect(ergebnis).toBe(komprimiert);
  });

  it('behält die Originalmaße bei schmalen Bildern unter 900 Pixeln Breite bei', async () => {
    const datei = erstelleDatei('hochformat.jpg', 'image/jpeg', 300_000);
    const komprimiert = new Blob(['kompakt'], { type: 'image/jpeg' });
    mockImage({ width: 600, height: 400 });
    const { canvas, drawImage } = mockCanvas({ toBlobErgebnis: komprimiert });

    const ergebnis = await verarbeiteFotoDatei(datei);

    expect(canvas.width).toBe(600);
    expect(canvas.height).toBe(400);
    expect(drawImage).toHaveBeenCalledWith(expect.any(Object), 0, 0, 600, 400);
    expect(ergebnis).toBe(komprimiert);
  });

  it('fällt auf die Originaldatei zurück, wenn toBlob kein kleineres Ergebnis liefert', async () => {
    const datei = erstelleDatei('bereits-kompakt.jpg', 'image/jpeg', 300_000);
    const groesser = new Blob(['x'], { type: 'image/jpeg' });
    Object.defineProperty(groesser, 'size', { value: 350_000 });
    mockImage({ width: 1200, height: 800 });
    mockCanvas({ toBlobErgebnis: groesser });

    await expect(verarbeiteFotoDatei(datei)).resolves.toBe(datei);

    mockCanvas({ toBlobErgebnis: null });
    await expect(verarbeiteFotoDatei(datei)).resolves.toBe(datei);
  });

  it('fällt bei fehlendem 2D-Kontext oder Bild-Ladefehler auf die Originaldatei zurück', async () => {
    const datei = erstelleDatei('fallback.jpg', 'image/jpeg', 300_000);

    mockImage({ width: 1200, height: 800 });
    mockCanvas({ ctxVorhanden: false });
    await expect(verarbeiteFotoDatei(datei)).resolves.toBe(datei);

    mockImage({ fehler: true });
    mockCanvas({ toBlobErgebnis: new Blob(['klein'], { type: 'image/jpeg' }) });
    await expect(verarbeiteFotoDatei(datei)).resolves.toBe(datei);
  });

  it('lehnt das Ergebnis ab, wenn es weiterhin größer als 1,5 MB ist', async () => {
    const datei = erstelleDatei('zu-gross-nach-fallback.jpg', 'image/jpeg', 1_600_000);
    mockImage({ width: 1600, height: 1200 });
    mockCanvas({ toBlobErgebnis: null });

    await expect(verarbeiteFotoDatei(datei)).rejects.toThrow(
      'Das verkleinerte Foto überschreitet die maximale Upload-Größe von 1,5 MB.',
    );
  });

  it('meldet einen Lesefehler bei FileReader.onerror und nicht-textuellem Ergebnis', async () => {
    const datei = erstelleDatei('defekt.jpg', 'image/jpeg', 300_000);

    class FehlerFileReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('FileReader', FehlerFileReader);
    await expect(verarbeiteFotoDatei(datei)).rejects.toThrow('Bild konnte nicht gelesen werden.');

    class NichtStringFileReader {
      result: string | ArrayBuffer | null = new ArrayBuffer(4);
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('FileReader', NichtStringFileReader);
    await expect(verarbeiteFotoDatei(datei)).rejects.toThrow('Bild konnte nicht gelesen werden.');
  });
});
