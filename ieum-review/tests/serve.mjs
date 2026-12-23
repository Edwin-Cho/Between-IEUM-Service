// Serves server-page.html to one test file: the real screens on the server store, with the team's demo data behind it.
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'

/** The address of the page. The server stops with the tests of the file that asked. */
export async function serve(name) {
  const vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, logLevel: 'error', plugins: [react()],
    // One cache for each test file and copy of the project. A cache from another copy is rebuilt during the first page load, which then takes too long.
    cacheDir: join(tmpdir(), 'ieum-review-test-' + createHash('sha256').update(import.meta.url + name).digest('hex').slice(0, 8)),
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
    optimizeDeps: { entries: ['tests/server-page.html'], include: ['react', 'react-dom/client', 'react-router-dom', 'lucide-react'] },
  })
  after(() => vite.close())
  await vite.listen()
  await vite.warmupRequest('/tests/server-page.js')
  await vite.waitForRequestsIdle()
  return 'http://127.0.0.1:' + vite.httpServer.address().port + '/tests/server-page.html'
}
