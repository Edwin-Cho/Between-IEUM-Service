// The real map page on a pretend Kakao (kakao.js), including the days when Kakao does not answer.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { describe, test } from 'node:test'
import { button, DESKTOP, done, focused, go, open, PHONE, until } from './helpers.mjs'
import { serve } from './serve.mjs'

const home = await serve('map') + '?accounts&maps', sdk = fileURLToPath(new URL('kakao.js', import.meta.url))
/** `kakao` false: the script itself does not load. */
async function visit(path, { size = PHONE, kakao = true, clock = false } = {}) {
  const page = await open(size, clock, 'about:blank', 'html')
  page.kakao = kakao
  page.asked = 0
  await page.route('https://dapi.kakao.com/**', route => { page.asked++; return page.kakao ? route.fulfill({ path: sdk, contentType: 'text/javascript' }) : route.abort() })
  await page.goto(home + '#' + path)
  await page.locator('h1:not(.visually-hidden)').waitFor({ timeout: 15000 })
  return page
}
const calls = page => page.evaluate(() => window.pretend.calls)
const count = (page, n) => page.getByText('가까운 식당 ' + n + '곳').waitFor()
const map = page => page.getByRole('group', { name: '식당 지도' })
const find = async (page, text) => { await page.getByLabel('역이나 동네').fill(text); await page.keyboard.press('Enter') }
async function signIn(page) {
  await page.locator('header').getByRole('link', { name: '로그인' }).click()
  await page.locator('main [name=email]').fill('me@example.com')
  await page.locator('main [name=password]').fill('password1')
  await page.locator('main form button[type=submit]').click()
  await page.locator('header').getByRole('link', { name: / · 내 프로필$/ }).waitFor()
}

describe('map', { concurrency: 3 }, () => {
  test('a station: pick the right one, look at a restaurant, and start a meal there', async () => {
    const page = await visit('/nearby')
    await page.getByText('어디에서 먹을까요?').waitFor()
    assert.equal(page.asked, 0, 'nothing is loaded before the person asks')
    await page.evaluate(() => window.control.team.auth.updateProfile('user-demo', { preferredArea: '대전 둔산동' }))
    await signIn(page)
    await count(page, 15) // The home neighbourhood is already filled in.
    assert.equal(await page.getByLabel('역이나 동네').inputValue(), '대전 둔산동')
    assert.deepEqual((await calls(page)).splice(0), ['address 대전 둔산동', 'FD6 36.3520 127.3780 1000 distance 1'])
    await page.evaluate(() => { window.pretend.calls = [] })
    await find(page, '시청역')
    await page.getByText('시청역 대전1호선에서 직선').waitFor()
    // Kakao puts Seoul first. This person lives in 대전.
    assert.deepEqual(await page.getByLabel('기준 위치').locator('option').allInnerTexts(), ['시청역 대전1호선 · 대전 서구 둔산동 1', '시청역 1호선 · 서울 가상구 견본동 1'])
    assert.deepEqual(await calls(page), ['word 시청역 SW8', 'FD6 36.3595 127.3848 1000 distance 1'])
    await page.getByLabel('기준 위치').selectOption({ index: 1 })
    await until(page, () => window.pretend.calls.length === 3)
    await page.getByText('시청역 1호선에서 직선').waitFor()
    await page.getByLabel('기준 위치').selectOption({ index: 0 })
    await page.getByText('시청역 대전1호선에서 직선').waitFor()

    await button(page, '목록 보기').click()
    await page.getByRole('button', { name: /^견본식당 3 ?중식/ }).click()
    const panel = page.locator('section[aria-live]')
    await panel.getByRole('heading', { name: '견본식당 3' }).waitFor()
    const link = panel.getByRole('link', { name: /카카오맵에서 보기/ })
    assert.deepEqual(await link.evaluate(a => [a.href, a.target, a.rel]), ['https://place.map.kakao.com/1002', '_blank', 'noreferrer'])
    const before = (await calls(page)).length
    await panel.getByRole('link', { name: '이 식당에서 모임 만들기' }).click()
    await page.getByRole('heading', { name: '모임 만들기' }).waitFor()
    assert.deepEqual(await page.evaluate(() => ['area', 'location', 'menu'].map(name => document.querySelector(`main [name=${name}]`).value)), ['대전 둔산동', '견본식당 3 입구', '중식'])
    await page.locator('#back').click()
    await panel.getByRole('heading', { name: '견본식당 3' }).waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.id), 'prefill')
    assert.equal((await calls(page)).length, before, 'coming back asks Kakao nothing')

    await panel.getByRole('link', { name: '이 식당에서 모임 만들기' }).click()
    await page.locator('main [name=title]').fill('지도에서 만든 모임')
    await page.locator('main form button[type=submit]').click()
    await page.locator('[id^=panel-]').getByText('지도에서 만든 모임').waitFor()
    const kept = await page.evaluate(async () => JSON.stringify([await window.control.team.meetings.list(), { ...localStorage }, { ...sessionStorage }]))
    assert.match(kept, /대전 둔산동 · 견본식당 3 입구/)
    assert.doesNotMatch(kept, /place\.map|1002|36\.3|127\.38/, 'no place number, link or position is saved')
    await done(page)
  })

  test('a neighbourhood leads to its meals', async () => {
    const page = await visit('/nearby?near=서울 마포구', { size: DESKTOP })
    await count(page, 15)
    await page.getByRole('link', { name: '‘마포구’ 모임 찾아보기' }).click()
    await page.getByRole('heading', { name: /^모임 [1-9]\d*개$/ }).waitFor()
    await done(page)
  })

  test('the map: grouped pins, zoom, another area, and more restaurants', async () => {
    const page = await visit('/nearby?near=망원동')
    await count(page, 15)
    const pins = () => map(page).getByRole('button')
    const grouped = await pins().count()
    assert.ok(grouped < 15, 'restaurants close together share a pin: ' + grouped)
    // No pin hides the middle of another one.
    assert.deepEqual(await pins().evaluateAll(all => all.filter(b => { const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.top > 0 && r.bottom < innerHeight - 70 && !b.contains(top) && top?.closest('[role=group]') }).map(b => b.ariaLabel)), [])
    await button(page, '지도 확대').click()
    await until(page, before => document.querySelectorAll('[role=group] button').length > before, grouped)
    const pair = map(page).getByRole('button', { name: '견본식당 1 등 4곳' }).or(map(page).getByRole('button', { name: '견본식당 2 등 3곳' })).first()
    await pair.click()
    assert.equal(await pair.getAttribute('aria-pressed'), 'true')
    await button(page, '견본식당 4').click()
    await page.getByRole('heading', { name: '견본식당 4' }).waitFor()
    await focused(page)

    assert.equal(await button(page, '이 지역에서 찾기').count(), 0)
    const fitted = await page.evaluate(() => { const m = window.pretend.maps.at(-1); m.fitted = 0; m.drag(.01, .01); return [m.center.lat + '', m.level] })
    await button(page, '이 지역에서 찾기').click()
    await page.getByText('지도 가운데에서 직선').waitFor()
    assert.match((await calls(page)).at(-1), /^FD6 37\.56\d+ 126\.9\d+ 1000 distance 1$/)
    assert.deepEqual(await page.evaluate(() => { const m = window.pretend.maps.at(-1); return [m.center.lat + '', m.level, m.fitted] }), [...fitted, 0], 'the map stays where the person put it')
    assert.equal(await page.getByLabel('기준 위치').locator('option:checked').innerText(), '지도 가운데')

    await button(page, '더 보기').click(); await count(page, 30)
    await button(page, '더 보기').click(); await count(page, 33)
    assert.equal(await button(page, '더 보기').count(), 0)
    assert.equal(await page.evaluate(() => window.pretend.maps.length), 1, 'one map for the whole visit')
    await done(page)
  })

  test('a late answer never replaces a newer one', async () => {
    const page = await visit('/nearby?near=망원동')
    await count(page, 15)
    await page.evaluate(() => { window.pretend.slow = 700 })
    await find(page, '시청역')
    await until(page, () => window.pretend.calls.at(-1).startsWith('word'))
    await page.evaluate(() => { window.pretend.slow = 0 })
    await find(page, '둔산동')
    await page.getByText('대전 서구 둔산동에서 직선').waitFor()
    await page.waitForTimeout(1000)
    assert.equal(await page.getByText('대전 서구 둔산동에서 직선').count(), 1)
    await done(page)
  })

  test('returning to the earlier place while the next search runs or has failed leaves no trace of the other', async () => {
    const page = await visit('/nearby?near=망원동')
    await count(page, 15)
    for (const [setting, sign] of [[{ slow: 700 }, '식당을 찾고 있어요.'], [{ slow: 0, fail: 'ERROR' }, '식당을 찾지 못했어요.']]) {
      await page.evaluate(next => { Object.assign(window.pretend, next) }, setting)
      await find(page, '시청역')
      await page.getByText(sign).first().waitFor()
      await find(page, '망원동')
      await count(page, 15)
      await page.waitForTimeout(800)
      assert.deepEqual([await page.getByText(sign).count(), await page.getByRole('main').getByRole('alert').count(), await button(page, '더 보기').isEnabled(), await page.getByText('서울 마포구 망원동에서 직선').count()], [0, 0, true, 1], sign)
    }
    await done(page)
  })

  test('one map stays for every search, with Kakao’s own mark in view', async () => {
    const page = await visit('/nearby?near=망원동')
    await count(page, 15)
    await page.evaluate(() => { window.pretend.maps[0].drag(.01, .01) })
    await button(page, '이 지역에서 찾기').waitFor()
    await find(page, '둔산동')
    await page.getByText('대전 서구 둔산동에서 직선').waitFor()
    assert.deepEqual([await page.evaluate(() => window.pretend.maps.length), await button(page, '이 지역에서 찾기').count()], [1, 0])
    const [mark, frame] = await Promise.all([map(page).locator('a img').boundingBox(), map(page).boundingBox()])
    assert.ok(mark.height > 5 && mark.y >= frame.y && mark.y + mark.height <= frame.y + frame.height, JSON.stringify([mark, frame]))
    await done(page)
  })

  test('nothing found: an unknown word, and a place without restaurants', async () => {
    const page = await visit('/nearby?near=없는곳')
    await page.getByText('‘없는곳’ 위치를 찾지 못했어요').waitFor()
    assert.deepEqual(await calls(page), ['address 없는곳', 'word 없는곳'])
    await page.evaluate(() => { window.pretend.empty = true })
    await find(page, '망원동')
    await page.getByText('1km 안에 식당이 없어요').waitFor()
    assert.equal(await map(page).count(), 1, 'the map stays, to move to another area')
    await done(page)
  })

  test('Kakao is blocked: people can still go on, and trying again works', async () => {
    const page = await visit('/nearby?near=망원동', { kakao: false })
    await page.getByRole('alert').getByText('지도를 불러오지 못했어요').waitFor()
    assert.equal(await page.getByRole('main').getByRole('link', { name: '모임 만들기' }).count(), 1)
    assert.match(await page.getByRole('main').getByRole('link', { name: /카카오맵에서 찾기/ }).getAttribute('href'), /^https:\/\/map\.kakao\.com\/link\/search\//)
    assert.equal(page.asked, 1, 'no try by itself')
    page.kakao = true
    await button(page, '다시 시도').click()
    await count(page, 15)
    assert.equal(await page.getByRole('main').getByRole('alert').count(), 0)
    assert.deepEqual(page.problems.filter(text => !text.includes('ERR_FAILED')), [])
    await page.context().close()
  })

  test('the daily limit is used up, or no answer comes: said once, and never asked again by itself', async () => {
    const page = await visit('/nearby', { clock: true })
    await page.evaluate(() => { window.pretend = { fail: 'ERROR' } })
    await find(page, '망원동')
    await page.getByRole('alert').getByText('식당을 찾지 못했어요').waitFor()
    await page.clock.runFor(120_000)
    assert.equal((await calls(page)).length, 1)
    await page.evaluate(() => { window.pretend.fail = 'never' })
    await button(page, '다시 시도').click()
    await until(page, () => window.pretend.calls.length === 2)
    await page.clock.runFor(8100)
    await page.getByRole('alert').getByText('식당을 찾지 못했어요').waitFor()
    await page.evaluate(() => { window.pretend.fail = '' })
    await button(page, '다시 시도').click()
    await page.clock.runFor(1000)
    await count(page, 15)
    await done(page)
  })

  test('meal details lead to the meeting place on Kakao Map', async () => {
    const page = await visit('/explore')
    await page.locator('article a').first().click()
    const link = page.getByRole('main').getByRole('link', { name: /카카오맵에서 찾기/ })
    const [href, target] = await link.evaluate(a => [decodeURIComponent(a.href), a.target])
    assert.match(href, /^https:\/\/map\.kakao\.com\/link\/search\/\S+/)
    assert.equal(target, '_blank')
    assert.equal(page.asked, 0)
    await done(page)
  })
})
