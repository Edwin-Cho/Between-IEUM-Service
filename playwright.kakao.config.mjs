import base from './playwright.config.mjs'
import { defineConfig } from '@playwright/test'

// Isolated SDK contract browser test. The synthetic key never makes a live request.
export default defineConfig({
  ...base,
  testDir: './e2e-map',
  use: { ...base.use, baseURL: 'http://127.0.0.1:4189' },
  webServer: {
    ...base.webServer,
    command: 'npm run dev -- --host 127.0.0.1 --port 4189 --strictPort',
    url: 'http://127.0.0.1:4189',
    env: { ...base.webServer.env, VITE_KAKAO_MAP_KEY: 'qa-kakao-sdk-fixture' },
  },
})
