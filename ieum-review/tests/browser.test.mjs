// Screen regressions against a running preview. Uses an existing Playwright. Nothing is downloaded.
//   IEUM_PLAYWRIGHT=<folder containing playwright> IEUM_URL=http://127.0.0.1:43190/ node --test ieum-review/tests/browser.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, describe, test } from 'node:test'

const { chromium } = createRequire(import.meta.url)(process.env.IEUM_PLAYWRIGHT || 'playwright')
const url = process.env.IEUM_URL || 'http://127.0.0.1:43190/'
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname), 'Use a local preview only')
const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1440, height: 900 }
let browser
before(async () => { browser = await chromium.launch() })
after(() => browser?.close())

async function open(viewport = PHONE, clock) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
  context.setDefaultTimeout(4000)
  const page = await context.newPage()
  if (clock) await page.clock.install()
  page.problems = []
  page.on('pageerror', e => page.problems.push(e.message))
  page.on('console', m => { if (m.type() === 'error') page.problems.push(m.text()) })
  await page.goto(url)
  await page.locator('h1').first().waitFor()
  return page
}
const go = (page, hash) => page.evaluate(h => { location.hash = h }, hash)
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
async function as(page, name) {
  await page.locator('header').getByRole('button', { name: /계정 전환/ }).click()
  await page.locator('dialog[open]').getByRole('button', { name: name ? new RegExp('^' + name) : '체험 로그아웃' }).click()
  await page.locator('header').getByText((name || '손님') + ' · 체험 모드').waitFor()
}
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 4000 })
// Focus must land on something meaningful, never fall back to the document body.
const focused = page => until(page, () => document.activeElement && document.activeElement !== document.body)
async function pressed(page, locator) { await locator.focus(); await page.keyboard.press('Enter') }
async function done(page) { assert.deepEqual(page.problems, []); await page.context().close() }

describe('seven reported bugs', { concurrency: 6 }, () => {
  test('1. a quick reply is added to typed text, and the draft survives leaving and reloading', async () => {
    const page = await open()
    await go(page, '/chat/chicken')
    const field = page.locator('input[name=message]')
    await field.fill('10분 늦을 것 같아요')
    await button(page, '안녕하세요!').click()
    assert.equal(await field.inputValue(), '10분 늦을 것 같아요 안녕하세요!')
    await page.locator('#back').click()
    await page.locator('#talk-chicken').click()
    assert.equal(await field.inputValue(), '10분 늦을 것 같아요 안녕하세요!')
    await page.reload()
    assert.equal(await field.inputValue(), '10분 늦을 것 같아요 안녕하세요!')
    await as(page, '하늘')
    assert.equal(await field.inputValue(), '', 'another account must not see the draft')
    await as(page, '민지')
    await field.press('Enter')
    await page.getByRole('log').getByText('10분 늦을 것 같아요 안녕하세요!').waitFor()
    await page.reload()
    assert.equal(await field.inputValue(), '', 'a sent draft must not return')
    await field.fill('가'.repeat(498))
    await button(page, '안녕하세요!').click()
    assert.equal((await field.inputValue()).length, 498, 'the length limit still applies')
    await done(page)
  })

  test('2. declining asks first, and the diner can apply again', async () => {
    const page = await open(DESKTOP)
    await go(page, '/meetings/pork')
    await button(page, '참여 신청').click()
    await as(page, '지우')
    await go(page, '/matches?tab=host')
    const card = page.locator('[data-meeting=pork]')
    await button(card, '거절').click()
    await button(card, '돌아가기').click()
    await button(card, '승인').waitFor()
    await button(card, '거절').click()
    await button(card, '거절 확인').click()
    await card.getByText('민지 · 신청 거절').waitFor()
    await as(page, '민지')
    await go(page, '/meetings/pork')
    await button(page, '다시 신청').click()
    await page.getByText('호스트의 승인을 기다리고 있어요.').waitFor()
    await done(page)
  })

  test('3. an unsaved edit is announced and can be discarded', async () => {
    const page = await open()
    await as(page, '지우')
    await go(page, '/create?edit=pork')
    const title = page.locator('input[name=title]')
    await title.fill('저장 안 한 제목')
    await go(page, '/matches?tab=host')
    await page.locator('[data-meeting=pork]').waitFor()
    await go(page, '/create?edit=pork')
    await page.getByText('저장하지 않은 수정 내용이에요').waitFor()
    assert.equal(await title.inputValue(), '저장 안 한 제목')
    await button(page, '저장된 내용으로 되돌리기').click()
    assert.equal(await title.inputValue(), '삼겹살 같이 드실 분')
    await focused(page)
    await go(page, '/matches?tab=host')
    await page.locator('[data-meeting=pork]').waitFor()
    await go(page, '/create?edit=pork')
    await title.waitFor()
    assert.equal(await page.getByText('저장하지 않은 수정 내용이에요').count(), 0)
    await done(page)
  })

  test('3b. a new meal draft is labelled, and typing back to the original leaves none', async () => {
    const page = await open()
    await go(page, '/create')
    const title = page.locator('input[name=title]')
    await title.fill('전골 번개')
    await page.reload()
    await page.getByText('작성하던 내용을 불러왔어요').waitFor()
    assert.equal(await title.inputValue(), '전골 번개')
    await button(page, '새로 작성하기').click()
    assert.equal(await title.inputValue(), '')
    await title.fill('가')
    await title.fill('')
    await page.reload()
    await title.waitFor()
    assert.equal(await page.getByText('작성하던 내용을 불러왔어요').count(), 0)
    await done(page)
  })

  test('4. guest bookmarks stay after login and clear for a different account', async () => {
    const page = await open()
    await as(page, '')
    await go(page, '/explore')
    await page.getByRole('button', { name: '보쌈 정식 함께해요 저장' }).click()
    await as(page, '민지')
    assert.equal(await page.locator('#saved-link b').innerText(), '1')
    await as(page, '지우')
    assert.equal(await page.locator('#saved-link b').innerText(), '0')
    await done(page)
  })

  test('5. Explore and Home list the soonest meal first', async () => {
    const page = await open(DESKTOP)
    const times = () => page.locator('article time').evaluateAll(list => list.map(t => t.dateTime))
    for (const hash of ['/', '/explore']) {
      await go(page, hash)
      await until(page, n => document.querySelectorAll('article').length === n, hash === '/' ? 3 : 6)
      const order = await times()
      assert.deepEqual(order, [...order].sort())
    }
    await done(page)
  })

  test('5b. invalid values in a shared link are ignored while valid ones still apply', async () => {
    const page = await open(DESKTOP)
    await go(page, '/explore?status=BAD&limit=abc&menu=없음&area=없음&date=2026-02-31')
    await page.getByRole('heading', { name: '모임 6개' }).waitFor()
    await go(page, '/explore?status=BAD&limit=15000')
    await page.getByRole('heading', { name: '모임 3개' }).waitFor()
    await go(page, '/explore')
    await button(page, '상세 필터').click()
    const date = page.locator('input[name=date]')
    // Typing a year passes through values such as 0002-12-24. They must not wipe the field.
    await date.evaluate(el => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '0002-12-24')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await until(page, () => location.hash.includes('0002-12-24'))
    assert.equal(await date.inputValue(), '0002-12-24')
    await page.getByRole('heading', { name: '모임 6개' }).waitFor()
    await done(page)
  })

  test('6. an expired demo explains itself and restarts with new dates', async () => {
    const page = await open(PHONE, true)
    await as(page, '하늘')
    await page.clock.setSystemTime(Date.now() + 4 * 864e5)
    await page.reload()
    await page.getByText('체험 모임의 날짜가 모두 지났어요').waitFor()
    await go(page, '/explore')
    await page.getByText('체험 모임의 날짜가 모두 지났어요').waitFor()
    await button(page, '새 날짜로 다시 시작').click()
    await until(page, () => document.querySelectorAll('article').length === 6 && !document.body.innerText.includes('모집 종료\n'))
    assert.equal(await page.locator('article [data-tone=off]').count(), 0)
    await page.locator('header').getByText('하늘 · 체험 모드').waitFor()
    await done(page)
  })

  test('6b. the account menu can restart the demo after a confirmation', async () => {
    const page = await open()
    await go(page, '/meetings/pork')
    await button(page, '참여 신청').click()
    const account = page.locator('header').getByRole('button', { name: /계정 전환/ })
    await account.click()
    await button(page.locator('dialog[open]'), '체험 처음부터 다시 시작').click()
    await page.keyboard.press('Escape')
    await account.click()
    await button(page.locator('dialog[open]'), '체험 처음부터 다시 시작').click()
    await button(page.locator('dialog[open]'), '다시 시작').click()
    await page.getByRole('heading', { name: '동네에서 함께 먹어요' }).waitFor()
    await go(page, '/meetings/pork')
    await button(page, '참여 신청').waitFor()
    await done(page)
  })

  test('7. focus is kept and results are announced after each action', async () => {
    const page = await open(DESKTOP)
    const said = text => page.getByRole('status').getByText(text).waitFor()
    await go(page, '/meetings/pork')
    await pressed(page, button(page, '참여 신청'))
    await said('참여를 신청했어요')
    await focused(page)
    await pressed(page, button(page, '참여 취소'))
    await until(page, () => document.activeElement.textContent === '돌아가기')
    await page.keyboard.press('Enter')
    await until(page, () => document.activeElement.textContent === '참여 취소')
    await page.keyboard.press('Enter')
    await pressed(page, button(page, '취소 확인'))
    await said('참여를 취소했어요')
    await focused(page)
    await button(page, '참여 신청').click()
    await as(page, '지우')
    await go(page, '/matches?tab=host')
    await pressed(page, button(page, '승인'))
    await said('민지님의 참여를 승인했어요')
    await until(page, () => document.activeElement.id === 'panel-pork')
    await as(page, '민지')
    await go(page, '/matches')
    const card = page.locator('[data-meeting=pork]')
    await button(card, '참여 취소').click()
    await pressed(page, button(card, '취소 확인'))
    await card.waitFor({ state: 'detached' })
    await focused(page)
    await go(page, '/profile')
    await pressed(page, button(page, '프로필 수정'))
    await until(page, () => document.activeElement.name === 'nickname')
    await pressed(page, button(page, '프로필 저장'))
    await said('프로필을 저장했어요')
    await until(page, () => document.activeElement.textContent === '프로필 수정')
    await go(page, '/explore?q=없는메뉴')
    await pressed(page, button(page, '모든 모임 보기'))
    await page.getByRole('heading', { name: '모임 6개' }).waitFor()
    await focused(page)
    await done(page)
  })

  test('7a. result messages never cover the menu, the account button or the message field', async () => {
    for (const viewport of [PHONE, { width: 1024, height: 768 }]) {
      const page = await open(viewport)
      await go(page, '/meetings/pork')
      await button(page, '참여 신청').click()
      await page.getByRole('status').getByText('참여를 신청했어요').waitFor()
      const reachable = selector => page.locator(selector).evaluateAll(list => list.every(el => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }))
      assert.ok(await reachable('header button[aria-label$="계정 전환"], nav a, #back'))
      await go(page, '/chat/chicken')
      await page.locator('input[name=message]').waitFor()
      assert.ok(await page.getByRole('status').getByText('참여를 신청했어요').isVisible())
      assert.ok(await reachable('header button[aria-label$="계정 전환"], #back, input[name=message], form button'))
      await done(page)
    }
  })

  test('7b. each screen has its own title, and the skip link moves past the menu', async () => {
    const page = await open(DESKTOP)
    const expected = { '/': '홈', '/explore': '모임 찾기', '/meetings/pork': '삼겹살 같이 드실 분', '/create': '모임 만들기',
      '/matches': '내 모임', '/chat/chicken': '퇴근 후 닭갈비 어때요? 채팅', '/profile': '프로필', '/insights': '운영 인사이트',
      '/nearby': '주변 식당 지도', '/saved': '저장한 모임', '/none': '페이지를 찾을 수 없어요' }
    for (const [hash, title] of Object.entries(expected)) {
      await go(page, hash)
      await until(page, t => document.title === t, title + ' · IEUM.')
    }
    await page.locator('header').getByText('본문으로 건너뛰기').focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'MAIN')
    assert.equal(await page.evaluate(() => location.hash), '#/none', 'the skip link must not change the route')
    await go(page, '/explore')
    await page.getByRole('heading', { name: '모임 6개' }).waitFor()
    const levels = await page.locator('h1,h2,h3').evaluateAll(list => list.map(h => +h.tagName[1]))
    assert.ok(levels.every((n, i) => !i || n <= levels[i - 1] + 1), 'heading levels must not skip')
    await done(page)
  })

  test('Saved sorts by price with unknown last, and by free seats', async () => {
    const page = await open(DESKTOP)
    await go(page, '/explore')
    for (const name of ['점심에 보쌈 드실래요?', '삼겹살 같이 드실 분', '보쌈 정식 함께해요']) await page.getByRole('button', { name: name + ' 저장' }).click()
    await page.locator('#saved-link').click()
    const order = expected => until(page, names => [...document.querySelectorAll('article h2')].map(h => h.textContent).join() === names, expected.join())
    await order(['보쌈 정식 함께해요', '삼겹살 같이 드실 분', '점심에 보쌈 드실래요?'])
    await button(page, '낮은 비용순').click()
    await order(['보쌈 정식 함께해요', '삼겹살 같이 드실 분', '점심에 보쌈 드실래요?'])
    await button(page, '빈자리 많은 순').click()
    await until(page, () => document.querySelector('article:last-of-type h2').textContent === '삼겹살 같이 드실 분')
    await done(page)
  })

  test('Saved cards sit side by side with even gaps', async () => {
    for (const viewport of [PHONE, { width: 768, height: 1024 }, DESKTOP]) {
      const page = await open(viewport)
      await go(page, '/explore')
      for (const name of ['삼겹살 같이 드실 분', '보쌈 정식 함께해요']) await page.getByRole('button', { name: name + ' 저장' }).click()
      await page.locator('#saved-link').click()
      await page.getByRole('heading', { name: '저장한 모임' }).waitFor()
      const [a, b] = await page.locator('article').evaluateAll(list => list.map(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right } }))
      assert.equal(a.y, b.y)
      assert.ok(b.x - a.right >= 8 && b.x - a.right <= 24, `gap was ${b.x - a.right}px at ${viewport.width}px`)
      await done(page)
    }
  })
})
