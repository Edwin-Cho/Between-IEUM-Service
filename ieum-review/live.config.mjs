// Builds the review app on the separate Supabase test project. The demo build does not use this file.
//   node node_modules/vite/bin/vite.js build --config ieum-review/live.config.mjs --outDir <folder outside the repository>
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { testSettings } from './database/test-project.mjs'

/** The app on one Supabase project. The real site uses this too, see release.config.mjs. */
export function live({ url, key, kakao }, release = false) {
  const swap = (html, from, to) => { if (!html.includes(from)) throw Error('index.html no longer contains ' + from); return html.replace(from, to) }
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    define: { IEUM_TEST_URL: JSON.stringify(url), IEUM_TEST_PUBLIC_KEY: JSON.stringify(key), IEUM_KAKAO_KEY: JSON.stringify(kakao ?? ''), IEUM_RELEASE: JSON.stringify(release) },
    plugins: [react(), {
      name: 'ieum-live',
      // The page may talk to this one address, to Kakao's three when it has a map, and to no other.
      // On an http page like the local one, Kakao asks for its own files over http. The browser turns those into https.
      transformIndexHtml: { order: 'pre', handler: html => [["connect-src 'none'", `connect-src ${url} ${url.replace(/^http/, 'ws')}${kakao ? ` https://dapi.kakao.com; script-src 'self' https://dapi.kakao.com https://t1.kakaocdn.net; upgrade-insecure-requests` : ''}`],
        ...kakao ? [["img-src 'self' data:", "img-src 'self' data: https://t1.kakaocdn.net https://mts.kakaocdn.net"]] : [],
        ['./main.tsx', './live.ts'], [' 체험<', '<']].reduce((page, [from, to]) => swap(page, from, to), html) },
    }],
  }
}
export default defineConfig(() => {
  const settings = testSettings()
  if (!settings.url || !settings.key) throw Error('No test project yet. Fill in test-project.env first.')
  return live(settings)
})
