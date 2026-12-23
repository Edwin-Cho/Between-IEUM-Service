// Shared by the browser tests. They need a running preview and an existing Playwright. Nothing is downloaded.
//   IEUM_PLAYWRIGHT=<folder containing playwright> IEUM_URL=http://127.0.0.1:43190/ node --test ieum-review/tests/*.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before } from 'node:test'

const { chromium } = createRequire(import.meta.url)(process.env.IEUM_PLAYWRIGHT || 'playwright')
export const url = process.env.IEUM_URL || 'http://127.0.0.1:43190/'
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname), 'Use a local preview only')
export const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1440, height: 900 }
let browser
before(async () => { browser = await chromium.launch() })
after(() => browser?.close())

export async function open(viewport = PHONE, clock = false, address = url, ready = 'h1') {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
  context.setDefaultTimeout(4000)
  context.setDefaultNavigationTimeout(15000)
  const page = await context.newPage()
  if (clock) await page.clock.install()
  page.problems = []
  page.on('pageerror', e => page.problems.push(e.message))
  page.on('console', m => { if (m.type() === 'error') page.problems.push(m.text()) })
  await page.goto(address)
  await page.locator(ready).first().waitFor({ timeout: 15000 })
  return page
}
export const go = (page, hash) => page.evaluate(h => { location.hash = h }, hash)
export const button = (scope, name) => scope.getByRole('button', { name, exact: true })
export async function as(page, name) {
  await page.locator('header').getByRole('button', { name: /계정 전환/ }).click()
  await page.locator('dialog[open]').getByRole('button', { name: name ? new RegExp('^' + name) : '체험 로그아웃' }).click()
  await page.locator('header').getByText((name || '손님') + ' · 체험 모드').waitFor()
}
export const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 4000 })
// Focus must land on something meaningful, never fall back to the document body.
export const focused = page => until(page, () => document.activeElement && document.activeElement !== document.body)
/** What the page looks like now, for a failure that cannot be repeated. */
export const state = page => page.evaluate(() => [document.title, location.href, JSON.stringify({ ...localStorage }), document.querySelector('main, body').innerText.slice(0, 200)].join('\n'))
export async function pressed(page, locator) { await locator.focus(); await page.keyboard.press('Enter') }
export async function done(page) { assert.deepEqual(page.problems, []); await page.context().close() }
