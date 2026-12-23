// Loading, failure, offline and reconnect, on the real screens with the server store.
// Starts its own local page. Needs an existing Playwright, see helpers.mjs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { button, done, focused, go, open } from './helpers.mjs'

let vite, page0
before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, logLevel: 'error', plugins: [react()],
    // One cache for each copy of the project. A cache from another copy is rebuilt during the first page load, which then takes too long.
    cacheDir: join(tmpdir(), 'ieum-review-test-' + createHash('sha256').update(import.meta.url).digest('hex').slice(0, 8)),
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
    optimizeDeps: { entries: ['tests/server-page.html'], include: ['react', 'react-dom/client', 'react-router-dom', 'lucide-react'] },
  })
  await vite.listen()
  await vite.warmupRequest('/tests/server-page.js')
  await vite.waitForRequestsIdle()
  page0 = 'http://127.0.0.1:' + vite.httpServer.address().port + '/tests/server-page.html'
})
after(() => vite.close())

// The first real screen, not the loading or failure state.
const screen = 'main h1:not(.visually-hidden)'
// The toast area is an empty alert outside main.
const alertIn = page => page.getByRole('main').getByRole('alert')

describe('server states', { concurrency: 4 }, () => {
  test('a failed start explains itself and recovers with one button', async () => {
    const page = await open(undefined, false, page0 + '?down', 'main h2')
    await page.getByRole('heading', { name: '내용을 불러오지 못했어요' }).waitFor()
    await page.evaluate(() => { window.control.down = false })
    await button(page, '다시 시도').click()
    await page.getByRole('status').getByText('불러오는 중이에요.').waitFor()
    await page.locator(screen).waitFor()
    await focused(page)
    assert.equal(await button(page, '다시 시도').count(), 0)
    await done(page)
  })

  test('a later failure keeps the page and offers a retry', async () => {
    const page = await open(undefined, false, page0, screen)
    await go(page, '/explore')
    await page.getByRole('heading', { name: '모임 찾기', level: 1 }).waitFor()
    const cards = page.locator('article')
    await cards.first().waitFor()
    const count = await cards.count()
    await page.evaluate(() => { window.control.down = true; window.dispatchEvent(new Event('online')) })
    const alert = alertIn(page)
    await alert.getByText('모임 목록을 불러오지 못했어요.').waitFor()
    assert.equal(await cards.count(), count)
    await page.evaluate(() => { window.control.down = false })
    await button(alert, '다시 시도').click()
    await alert.waitFor({ state: 'detached' })
    await focused(page)
    await done(page)
  })

  test('losing the network is announced and clears when it returns', async () => {
    const page = await open(undefined, false, page0, screen)
    await page.context().setOffline(true)
    await alertIn(page).getByText('인터넷 연결이 끊겼어요').waitFor()
    await page.context().setOffline(false)
    await alertIn(page).waitFor({ state: 'detached' })
    // The browser itself logs what it could not load while offline.
    page.problems = page.problems.filter(text => !text.includes('ERR_INTERNET_DISCONNECTED'))
    await done(page)
  })

  test('chat shows a message from someone else at once, and can reconnect', async () => {
    const page = await open(undefined, false, page0, screen)
    await go(page, '/chat/meeting-3')
    const log = page.getByRole('log')
    await log.locator('[data-self]').nth(2).waitFor()
    await page.evaluate(() => window.control.team.chat.sendMessage('meeting-3', 'user-hyun', '지금 출발해요'))
    await log.getByText('지금 출발해요').waitFor()
    await page.evaluate(() => window.control.link('closed'))
    await alertIn(page).getByText('대화 연결이 끊겼어요').waitFor()
    await button(page, '다시 연결').click()
    await alertIn(page).waitFor({ state: 'detached' })
    assert.equal(await log.getByText('지금 출발해요').count(), 1)
    await done(page)
  })
})
