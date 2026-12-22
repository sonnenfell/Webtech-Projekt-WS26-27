/** Zentrale Design-Tokens für Farben, Abstände und Radien (abgestimmt auf src/index.css mit WCAG-AA-Kontrast von mindestens 4,5:1). */
export const farben = {
  bgSeite: '#F3F6F2',
  bgKarte: '#FFFFFF',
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
} as const;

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
