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
    exclude: ['**/node_modules/**', '**/dist/**', 'mobile/**', 'test/e2e/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov', 'json-summary'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}', 'shared/**/*.ts', 'server/**/*.ts'],
      exclude: [
        'src/main.tsx',
        'src/setupTests.ts',
        'src/**/*.test.{ts,tsx}',
        'src/types/**',
        'shared/types.ts',
        'server/types.ts',
      ],
    },
  },
});
