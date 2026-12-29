import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { DEMO_PORTRAITS, demoHostPortrait, loadDemoPortrait } from '../src/features/auth/demo/demoPortraits.ts'
import { inspectAvatarInput } from '../src/features/auth/avatarImage.ts'
import { createSeedDatabase } from '../src/mocks/seedData.ts'

test('only four known pristine seed hosts can have a display-only portrait', () => {
  const profiles = createSeedDatabase().profiles
  const expected = new Map([['user-jiwoo', '01'], ['user-minho', '02'], ['user-seoyeon', '03'], ['user-hyun', '04']])
  for (const p of profiles) {
    const n = expected.get(p.id)
    assert.equal(demoHostPortrait(p), n ? `/demo-media/portraits/profile-${n}.webp` : null)
    assert.equal(p.avatarUrl, undefined)
    assert.equal(demoHostPortrait({ ...p, avatarPath: null, avatarUrl: null }), null)
    assert.equal(demoHostPortrait({ ...p, avatarPath: 'chosen', avatarUrl: 'chosen' }), null)
  }
  assert.equal(demoHostPortrait({ id: 'user-new' }), null)
  assert.equal(demoHostPortrait({ id: '__proto__' }), null)
})

test('all 24 picker entries resolve to distinct, static local WebP files', async () => {
  assert.equal(DEMO_PORTRAITS.length, 24)
  const hashes = new Set()
  for (const [i, { number, url }] of DEMO_PORTRAITS.entries()) {
    assert.equal(number, String(i+1).padStart(2, '0'))
    assert.equal(url, `/demo-media/portraits/profile-${number}.webp`)
    const bytes = await readFile(new URL(`../public${url}`, import.meta.url))
    const { width, height } = await inspectAvatarInput(new Blob([bytes], { type: 'image/webp' }))
    assert.ok(width >= 256 && height >= 256, url)
    hashes.add(createHash('sha256').update(bytes).digest('hex'))
  }
  assert.equal(hashes.size, 24)
})

test('unlisted sample numbers and arbitrary URLs are rejected before fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected fetch') })
  for (const bad of ['00', '25', '../profile-01.webp', 'https://example.invalid/01']) {
    await assert.rejects(loadDemoPortrait(bad), /목록/)
  }
  assert.equal(fetch.mock.callCount(), 0)
})
