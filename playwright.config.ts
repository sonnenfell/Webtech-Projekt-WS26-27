import { defineConfig, devices } from '@playwright/test';

const chromiumExecutablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() || undefined;
const firefoxExecutablePath = process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE_PATH?.trim() || undefined;
const webkitExecutablePath = process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH?.trim() || undefined;

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  // npm run test:e2e startet standardmäßig Chromium Desktop und mobile-chromium (Pixel 7); Firefox und WebKit laufen optional über --project oder npm run test:e2e:all
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(chromiumExecutablePath ? { launchOptions: { executablePath: chromiumExecutablePath } } : {}),
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Pixel 7'],
        ...(chromiumExecutablePath ? { launchOptions: { executablePath: chromiumExecutablePath } } : {}),
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        ...(firefoxExecutablePath ? { launchOptions: { executablePath: firefoxExecutablePath } } : {}),
      },
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
        ...(webkitExecutablePath ? { launchOptions: { executablePath: webkitExecutablePath } } : {}),
      },
    },
  ],
  webServer: [
    {
      command: 'node test/e2e/e2eServer.ts',
      url: 'http://127.0.0.1:3101/api/health',
      reuseExistingServer: !process.env.CI,
      env: {
        E2E_API_PORT: '3101',
        E2E_FRONTEND_ORIGIN: 'http://127.0.0.1:4173',
      },
    },
    {
      command: 'npx vite --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      env: {
        VITE_API_URL: 'http://127.0.0.1:3101',
      },
    },
  ],
});
