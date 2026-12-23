// The review app as the website. It follows the settings the team's app already uses:
//   VITE_DATA_SOURCE=mock (or nothing)   the demo, which reaches no server
//   VITE_DATA_SOURCE=supabase            the real app, with VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and, for the map, VITE_KAKAO_KEY
// npx vite build --config ieum-review/release.config.mjs   writes dist/, the folder that the team's workflow publishes.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { assertKakao, assertPublic } from './database/test-project.mjs'
import { live } from './live.config.mjs'
import { isDraft } from './terms.ts'

const at = path => fileURLToPath(new URL(path, import.meta.url))
export default defineConfig(({ mode }) => {
  const { VITE_DATA_SOURCE: source, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_KAKAO_KEY } = loadEnv(mode, at('..'), 'VITE_')
  const [url, key, kakao] = [VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_KAKAO_KEY].map(value => value?.trim() ?? '')
  const real = source?.trim().toLowerCase() === 'supabase'
  if (real) {
    if (!url || !key) throw Error('VITE_DATA_SOURCE=supabase also needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
    assertPublic(key)
    assertKakao(kakao)
    if (isDraft) console.warn('::warning::ieum-review/terms.ts has gaps, so the app calls its terms and privacy notice a draft. Do not invite the public yet.')
  }
  const app = real ? live({ url: new URL(url).origin, key, kakao }, true) : { root: at('.'), plugins: [react()] }
  return { ...app, build: { outDir: at('../dist'), emptyOutDir: true }, plugins: [...app.plugins, {
    // Old addresses of the team's app, like /meetings/1, open the start page instead of an error.
    name: 'ieum-hosting', generateBundle() { this.emitFile({ type: 'asset', fileName: 'staticwebapp.config.json', source: readFileSync(at('../public/staticwebapp.config.json')) }) },
  }] }
})
