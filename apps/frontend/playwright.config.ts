import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  use: { baseURL: 'http://localhost:5173', browserName: 'chromium', channel: process.env.PHASE5_SYSTEM_CHROME === '1' ? 'chrome' : undefined, trace: 'retain-on-failure', actionTimeout: 15000 },
  webServer: { command: 'pnpm dev', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 30000 },
  outputDir: './test-results',
  timeout: 30000,
});
