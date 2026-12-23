/** Zentrale Design-Tokens und Hooks für automatischen Light-/Dark-Mode in der mobilen App. */
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { abstand, farbenDunkel, farbenHell, gibFarben, radien } from './themePalette';
import type { FarbPalette } from './themePalette';

export { abstand, farbenDunkel, farbenHell, gibFarben, radien };
export type { FarbPalette };

/** Abwärtskompatibler Standard-Export (Light Mode). Neue Komponenten nutzen `useFarben()`. */
export const farben: FarbPalette = farbenHell;

/** Liefert die zur System-Darstellung (Light/Dark Mode) passende Farbpalette. */
export function useFarben(): FarbPalette {
  const schema = useColorScheme();
  return gibFarben(schema);
}

/** Erzeugt memoized StyleSheet-Objekte passend zum aktuellen Farbschema. */
export function useThemenStyles<T>(erstelleStyles: (palette: FarbPalette) => T): T {
  const palette = useFarben();
  return useMemo(() => erstelleStyles(palette), [erstelleStyles, palette]);
}
