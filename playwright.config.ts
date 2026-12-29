import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
    ['allure-playwright', { resultsDir: 'allure-results' }],
  ],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:4010',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run mock:server',
    url: 'http://127.0.0.1:4010/health',
    reuseExistingServer: !process.env.CI,
    timeout: 10_000,
  },
});
