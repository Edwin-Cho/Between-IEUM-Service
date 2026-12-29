import { test, expect } from '@playwright/test'

const prefill = '/meetings/new?' + new URLSearchParams({
  from: 'recommend', title: '격리 테스트 맛집', menu: '삼겹살', region: '서울 강남구',
  place: '테스트 식당', note: '테스트 사전 입력',
})

async function signInDemo(page) {
  await page.goto('/profile')
  await page.getByRole('button', { name: '체험 계정으로 시작하기' }).click()
  await expect(page.getByRole('button', { name: /로그아웃/ })).toBeVisible()
}

test('home shows actual meeting and navigation remains usable on mobile and desktop', async ({ page }) => {
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport)
    await page.goto('/')
    const card = page.locator('main a[href^="/meetings/"]:not([href="/meetings/new"])').first()
    await expect(card).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => true))
    const box = await card.locator('xpath=ancestor::li[1]').boundingBox()
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - (viewport.width < 768 ? 64 : 0))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
  }
})

test('mobile more dialog contains keyboard focus and closes across navigation', async ({ page }) => {
  await page.goto('/')
  const more = page.getByRole('button', { name: '더보기', exact: true })
  await more.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  for (let i = 0; i < 8; i++) {
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Tab')
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(more).toBeFocused()
  await more.click()
  await dialog.locator('a[href="/support"]').click()
  await expect(page).toHaveURL(/\/support$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
  await expect(dialog).toBeHidden()
})

test('ordinary and prefilled drafts remain independent through reloads', async ({ page }) => {
  await signInDemo(page)
  await page.goto('/meetings/new')
  const title = page.locator('#meeting-title')
  await title.fill('일반 독립 초안')
  await expect(title).toHaveValue('일반 독립 초안')
  await page.goto(prefill)
  await expect(title).toHaveValue('격리 테스트 맛집')
  await title.fill('수정된 맛집 초안')
  await page.reload()
  await expect(title).toHaveValue('수정된 맛집 초안')
  await page.goto('/meetings/new')
  await expect(title).toHaveValue('일반 독립 초안')
  await page.goto(prefill)
  await expect(title).toHaveValue('수정된 맛집 초안')
})

test('unconfigured restaurant location is disabled; recommendation leads to OPEN meetings', async ({ page }) => {
  await page.addInitScript(() => {
    window.__locationCalls = 0
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: (_success, error) => { window.__locationCalls++; error?.({ code: 1, message: 'fixture denied' }) },
    })
  })
  await page.goto('/restaurants')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await page.evaluate(() => window.__locationCalls)).toBe(0)
  await expect(page.getByRole('button', { name: '내 위치로 검색', exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: '음식점 위치 지도' })).toBeVisible()
  await expect(page.getByText('지도 미연결 시에는 기기 위치를 요청하지 않아요.')).toBeVisible()
  expect(await page.evaluate(() => window.__locationCalls)).toBe(0)
  await page.goto('/recommend')
  await page.getByRole('button', { name: /오늘의 메뉴 추천받기|바로 추천|메뉴 추천받기/ }).first().click()
  const link = page.getByRole('link', { name: /열린 모임 보기/ })
  await expect(link).toHaveAttribute('href', /[?&]status=OPEN(?:&|$)/)
  await link.click()
  await expect(page).toHaveURL(/[?&]status=OPEN(?:&|$)/)
})

test('support draft is not retained across synthetic account switch in another tab', async ({ page, context }) => {
  await signInDemo(page)
  await page.goto('/support')
  await page.getByRole('button', { name: /새 문의 작성/ }).first().click()
  const title = page.locator('#support-title')
  await expect(title).toBeVisible()
  await title.fill('QA_ONLY_account_A')
  await page.locator('#support-content').fill('Synthetic QA content, never a real inquiry.')
  const second = await context.newPage()
  await second.goto('/profile')
  await second.evaluate(() => localStorage.setItem('ieum.mock.currentUserId', 'user-jiwoo'))
  await expect(title).toBeHidden()
  await page.getByRole('button', { name: /새 문의 작성/ }).first().click()
  await expect(title).not.toHaveValue('QA_ONLY_account_A')
  await expect(page.locator('#support-content')).not.toHaveValue('Synthetic QA content, never a real inquiry.')
  await second.close()
})

test('public mock routes render without runtime exceptions or horizontal overflow', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  for (const route of ['/', '/restaurants', '/recommend', '/partners', '/support', '/matches', '/profile', '/insights', '/meetings/new']) {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
  expect(errors).toEqual([])
})



test('restaurant guest flow returns after login, creates a meeting, and preserves it on reload', async ({ page }) => {
  await page.goto('/restaurants')
  const restaurant = page.getByRole('link', { name: /이 식당으로 모임 만들기/ }).first()
  const target = await restaurant.getAttribute('href')
  const params = new URL(target, 'http://localhost').searchParams
  expect([...params.keys()].sort()).toEqual(['from', 'sampleId'])
  const name = await restaurant.locator('xpath=ancestor::li[1]').getByRole('heading',{level:3}).innerText()
  const title = (name + ' 함께 갈 분').slice(0,80)
  await restaurant.click()
  await page.getByRole('link', { name: /로그인하고 모임 만들기/ }).click()
  await page.getByRole('button', { name: '체험 계정으로 시작하기' }).click()
  await expect(page.locator('#meeting-title')).toHaveValue(title)
  const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  await page.locator('#meeting-date').fill(date)
  await page.locator('#meeting-time').fill('19:00')
  await page.locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(/\/meetings\/(?!new)[^/?#]+$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title)
})

test('synthetic support submission is saved as a demo inquiry, not external contact', async ({ page }) => {
  await signInDemo(page)
  await page.goto('/support')
  await page.getByRole('button', { name: /새 문의 작성/ }).first().click()
  await page.locator('#support-title').fill('QA_ONLY_문의')
  await page.locator('#support-content').fill('합성 QA 테스트입니다. 실제 문의가 아닙니다.')
  await page.getByRole('dialog').locator('button[type="submit"]').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('heading', { name: 'QA_ONLY_문의', exact: true })).toBeVisible()
})
