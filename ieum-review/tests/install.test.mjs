// Installing on a phone: everything a browser asks for, and what happens without a connection. Not tried on a real phone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { button, open, until, url } from './helpers.mjs'

test('the app can be installed: name, colours and icons in the promised sizes', async () => {
  const page = await open()
  const link = await page.locator('link[rel=manifest]').getAttribute('href')
  const manifest = await (await page.request.get(new URL(link, url).href)).json()
  assert.deepEqual([manifest.short_name, manifest.display, manifest.start_url, manifest.scope], ['이음', 'standalone', './', './'])
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'))
  for (const icon of manifest.icons) {
    const png = await (await page.request.get(new URL(icon.src, url).href)).body()
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes)
  }
  const session = await page.context().newCDPSession(page)
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors')
  assert.deepEqual(installabilityErrors.filter(e => e.errorId !== 'in-incognito'), [])
  await page.context().close()
})

test('opened without a connection it explains itself, and comes back by itself with the newest version', async () => {
  const page = await open()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await until(page, () => navigator.serviceWorker.controller)
  assert.deepEqual((await page.evaluate(async () => (await (await caches.open('ieum-offline-1')).keys()).map(r => new URL(r.url).pathname))).sort(), ['/icon-192.png', '/offline.html'])
  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('heading', { name: '인터넷에 연결되지 않았어요' }).waitFor()
  await until(page, () => document.images[0].naturalWidth > 0)
  await button(page, '다시 시도').click()
  await page.getByRole('heading', { name: '인터넷에 연결되지 않았어요' }).waitFor()
  await page.context().setOffline(false)
  await page.getByRole('heading', { name: '동네에서 함께 먹어요' }).waitFor({ timeout: 8000 })
  await page.context().close()
})
