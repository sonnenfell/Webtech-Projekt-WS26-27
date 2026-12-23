import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Ohne expliziten Pfad lädt Vite/Oxc bei Imports aus mobile/ deren tsconfig.json (extends expo/tsconfig.base),
  // was im Root-CI-Job fehlschlägt, wenn mobile/node_modules dort nicht installiert ist.
  tsconfig: './tsconfig.app.json',
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    css: true,
    exclude: ['**/node_modules/**', '**/dist/**', 'mobile/**', 'test/e2e/**'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.{ts,tsx}', 'test/server/*.test.ts', 'test/mobile/**/*.test.ts'],
          exclude: ['test/server/mongo.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'mongo',
          environment: 'node',
          include: ['test/server/mongo.test.ts'],
        },
      },
    ],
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
        'server/server.ts',
        'server/types.ts',
      ],
    },
  },
});
