import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Vite 8 / Oxc sucht sonst bei Imports aus mobile/ die dortige tsconfig.json (extends expo/tsconfig.base),
  // die im Root-CI-Job ohne mobile/node_modules nicht existiert.
  tsconfig: './tsconfig.app.json',
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    css: true,
    exclude: ['**/node_modules/**', '**/dist/**', 'mobile/**'],
  },
});
