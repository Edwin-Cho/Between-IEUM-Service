import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4188',
    browserName: 'chromium',
    viewport: { width: 390, height: 844 },
    timezoneId: 'Asia/Seoul',
    launchOptions: process.env.PLAYWRIGHT_CHROME_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH }
      : {},
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4188 --strictPort',
    url: 'http://127.0.0.1:4188',
    reuseExistingServer: false,
    timeout: 30000,
    env: { VITE_DATA_SOURCE: 'mock', VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_KAKAO_MAP_KEY: '' },
  },
})
