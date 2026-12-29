import { defineConfig } from '@playwright/test';
import { envConfig } from './config/env';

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
    baseURL: envConfig.baseURL,
    trace: 'retain-on-failure',
  },
  webServer: envConfig.isLocal
    ? {
        command: 'npm run mock:server',
        url: `${envConfig.baseURL}/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 10_000,
      }
    : undefined,
});
