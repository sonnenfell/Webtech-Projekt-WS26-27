/** Plattformneutrale Farbpaletten (Light & Dark Mode) abgestimmt auf src/index.css (WCAG AA ≥ 4,5:1). */
export interface FarbPalette {
  bgSeite: string;
  bgKarte: string;
  bgUeberfaellig: string;
  bgHeader: string;
  bgHeaderPill: string;
  bgHeaderPillHover: string;
  bgSekundaer: string;
  bgSekundaerHover: string;

  rahmen: string;
  rahmenInput: string;

  textHaupt: string;
  textSekundaer: string;
  textWeiss: string;

  primaer: string;
  primaerHover: string;
  gruenAkzent: string;

  gruenText: string;
  gruenFlaeche: string;

  gelbRing: string;
  gelbFlaeche: string;
  gelbKnopf: string;
  gelbKnopfRahmen: string;
  gelbKnopfIcon: string;
  gelbText: string;

  rotKnopf: string;
  rotKnopfHover: string;
  rotRahmenDunkel: string;
  rotText: string;
  rotFlaeche: string;
  rotRahmen: string;

  fokusRing: string;
  overlay: string;
  schatten: string;
}

export const farbenHell: FarbPalette = {
  bgSeite: '#F3F6F2',
  bgKarte: '#FFFFFF',
  bgUeberfaellig: '#FFFDFD',
  bgHeader: '#284724',
  bgHeaderPill: '#426A3E',
  bgHeaderPillHover: '#4E7C49',
  bgSekundaer: '#E2EBE0',
  bgSekundaerHover: '#D4E1D1',

  rahmen: '#CBD8C7',
  rahmenInput: '#6C7E69',

  textHaupt: '#1C2B1A',
  textSekundaer: '#465744',
  textWeiss: '#FFFFFF',

  primaer: '#3A6B38',
  primaerHover: '#2F582D',
  gruenAkzent: '#3A6B38',

  gruenText: '#225420',
  gruenFlaeche: '#EAF3E9',

  gelbRing: '#B87B00',
  gelbFlaeche: '#FAF6E4',
  gelbKnopf: '#F2B705',
  gelbKnopfRahmen: '#8A6000',
  gelbKnopfIcon: '#1F1800',
  gelbText: '#7A4D00',

  rotKnopf: '#B91C1C',
  rotKnopfHover: '#991B1B',
  rotRahmenDunkel: '#7F1D1D',
  rotText: '#991B1B',
  rotFlaeche: '#FEF2F2',
  rotRahmen: '#C53030',

  fokusRing: '#1C3D18',
  overlay: 'rgba(20, 32, 18, 0.55)',
  schatten: '#1C2B1A',
};

export const farbenDunkel: FarbPalette = {
  bgSeite: '#111811',
  bgKarte: '#1A241A',
  bgUeberfaellig: '#261818',
  bgHeader: '#172B15',
  bgHeaderPill: '#294626',
  bgHeaderPillHover: '#345730',
  bgSekundaer: '#243323',
  bgSekundaerHover: '#2E412D',

  rahmen: '#354834',
  rahmenInput: '#7D947A',

  textHaupt: '#EEF4ED',
  textSekundaer: '#B7C8B5',
  textWeiss: '#FFFFFF',

  primaer: '#2F6B2D',
  primaerHover: '#255723',
  gruenAkzent: '#5AB855',

  gruenText: '#94E38F',
  gruenFlaeche: '#1D331D',

  gelbRing: '#B87B00',
  gelbFlaeche: '#2F2814',
  gelbKnopf: '#F2B705',
  gelbKnopfRahmen: '#D99E00',
  gelbKnopfIcon: '#1F1800',
  gelbText: '#F5CB4C',

  rotKnopf: '#B91C1C',
  rotKnopfHover: '#991B1B',
  rotRahmenDunkel: '#F87171',
  rotText: '#FCA5A5',
  rotFlaeche: '#3B1919',
  rotRahmen: '#F87171',

  fokusRing: '#9BE696',
  overlay: 'rgba(0, 0, 0, 0.7)',
  schatten: '#000000',
};

/** Liefert die passende Farbpalette für das aktive System-Farbschema (Standard: hell). */
export function gibFarben(schema: 'light' | 'dark' | null | undefined): FarbPalette {
  return schema === 'dark' ? farbenDunkel : farbenHell;
}

export const radien = {
  karte: 14,
  knopf: 12,
  eingabe: 10,
  pill: 999,
} as const;

export const abstand = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;
