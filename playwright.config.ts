import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  expect: {timeout: 15000},
  timeout: 60000,
  use: { launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
         actionTimeout: 12000, baseURL: 'http://127.0.0.1:3197', channel: process.env.BROWSER_CHANNEL || 'chrome' },
  webServer: [
    { command: 'python -m tests.browser_server', cwd: 'backend', url: 'http://127.0.0.1:8197/health' },
    { command: 'npm run dev -- --host 127.0.0.1 --port 3197 --strictPort',
      env: { VITE_API_BASE_URL: 'http://127.0.0.1:8197/api/v1' }, url: 'http://127.0.0.1:3197' }
  ]
});
