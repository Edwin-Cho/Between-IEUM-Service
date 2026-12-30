import { test, expect } from '@playwright/test'

const SEOUL = '서울특별시 중구', BUSAN = '부산광역시 중구'
const ULSAN = '울산광역시 북구 정자동', SUWON = '경기도 수원시 장안구 정자동', BUNDANG = '경기도 성남시 분당구 정자동'
const OLD = '별빛마을'
const testMeetings = [
  ['seoul-eulji', '서울 중구 을지로1가 · 합성 장소 A', '1114010400'],
  ['seoul-legacy', '서울 중구 을지로2가 · 합성 장소 B', null],
  ['busan-donggwang', '부산 중구 동광동1가 · 합성 장소 C', '2611011100'],
  ['ulsan-jeongja', ULSAN + ' · 합성 장소 D', '3120011300'],
  ['suwon-jeongja', SUWON + ' · 합성 장소 E', '4111113000'],
  ['bundang-jeongja', BUNDANG + ' · 합성 장소 F', '4113510300'],
  ['legacy-only', OLD + ' · 합성 장소 G', null],
  // A legacy label appearing just in the *place* must not be treated as that region.
  ['elsewhere', '다른 마을 · ' + OLD + ' 기념관', null],
]
const LEGACY_ROUTE = '/?region=' + encodeURIComponent(OLD) + '&menu=' + encodeURIComponent('일식')
const inputOf = page => page.getByRole('combobox', { name: '지역', exact: true })
const option = (page, name) => page.getByRole('listbox', { name: '지역' }).getByRole('option', { name, exact: true })
const card = (page, slug) => page.getByRole('link', { name: 'QA ' + slug + ' 상세 보기', exact: true })
const urlRegion = page => new URL(page.url()).searchParams.get('region')
const y = page => page.evaluate(() => Math.round(window.scrollY))

async function openFilters(page, width) {
  if (width < 768) {
    const toggle = page.getByRole('button', { name: /지역·날짜/ })
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  }
  const input = inputOf(page)
  await input.evaluate(el => el.scrollIntoView({ behavior: 'instant', block: 'center' }))
  return input
}

async function prepare(page, width, url = '/') {
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByRole('link', { name: /강남역 삼겹살 2인분/ })).toBeVisible()
  // Each test gets a new, isolated browser context. Inject only synthetic rows
  // into that context's seeded mock backend; no API requests or account edits.
  await page.evaluate(rows => {
    const key = 'ieum.mock.db.v1'
    const db = JSON.parse(localStorage.getItem(key))
    const template = db.meetings[0]
    db.meetings = rows.map(([slug, location, regionCode]) => ({
      ...template, id: 'qa-' + slug, title: 'QA ' + slug, location, regionCode,
      menuCategory: '일식', status: 'OPEN', maxParticipants: 5,
      meetAt: new Date(Date.now() + 2 * 86400000).toISOString(),
    }))
    localStorage.setItem(key, JSON.stringify(db))
  }, testMeetings)
  await page.goto(url)
  await expect(card(page, url === '/' ? 'seoul-eulji' : 'legacy-only')).toBeVisible()
  return openFilters(page, width)
}

for (const width of [390, 1440]) {
  test('home region search disambiguates official districts and dongs, cancels IME and preserves feed scroll (' + width + 'px)', async ({ page }) => {
    const input = await prepare(page, width)
    await input.fill('중구')
    await expect(option(page, SEOUL)).toBeVisible()
    await expect(option(page, BUSAN)).toBeVisible()
    await input.press('ArrowDown')
    await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(urlRegion(page)).toBeNull()
    await expect(card(page, 'busan-donggwang')).toBeVisible()
    const before = await y(page)
    await option(page, SEOUL).click()
    await expect.poll(() => urlRegion(page)).toBe(SEOUL)
    await expect(card(page, 'seoul-eulji')).toBeVisible()
    await expect(card(page, 'seoul-legacy')).toBeVisible()
    await expect(card(page, 'busan-donggwang')).toHaveCount(0)
    // Pointer selection inside the fixed options list must not jump the document.
    expect(Math.abs((await y(page)) - before)).toBeLessThanOrEqual(3)

    const link = card(page, 'seoul-eulji')
    await link.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const savedY = await y(page)
    expect(savedY).toBeGreaterThan(0)
    await link.click()
    await expect(page).toHaveURL(/\/meetings\/qa-seoul-eulji$/)
    await page.getByRole('link', { name: '모임 둘러보기', exact: true }).click()
    await expect.poll(() => urlRegion(page)).toBe(SEOUL)
    await expect(card(page, 'seoul-eulji')).toBeVisible()
    await expect.poll(async () => Math.abs((await y(page)) - savedY)).toBeLessThanOrEqual(3)
    await openFilters(page, width)

    await input.fill('정자동')
    for (const label of [ULSAN, SUWON, BUNDANG]) await expect(option(page, label)).toBeVisible()
    await option(page, ULSAN).click()
    await expect.poll(() => urlRegion(page)).toBe(ULSAN)
    await expect(card(page, 'ulsan-jeongja')).toBeVisible()
    await expect(card(page, 'suwon-jeongja')).toHaveCount(0)
    await expect(card(page, 'bundang-jeongja')).toHaveCount(0)
    await expect(card(page, 'seoul-eulji')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    // The fix is only for discovery; the two brand images remain in their slots.
    await expect(page.locator('section[aria-labelledby="home-hero-title"] img')).toHaveAttribute('src', /hero-ieum-together/)
    await expect(page.locator('section[aria-labelledby="story-title"]')).toHaveCount(0)
    await expect(page.getByRole('link',{name:'이용 안내',exact:true}).filter({visible:true}).first()).toBeVisible()
  })

  test('home distinguishes an unknown search from an empty official region, restores legacy links, clears only region (' + width + 'px)', async ({ page }) => {
    const input = await prepare(page, width, LEGACY_ROUTE)
    await expect(input).toHaveValue(OLD)
    await expect(card(page, 'elsewhere')).toHaveCount(0)
    await input.fill('별빛')
    await expect(option(page, OLD)).toHaveText(/기존 모임 지역/)
    await expect(option(page, OLD)).toHaveAttribute('aria-selected', 'true')
    await input.fill('존재하지않는가상지역')
    await expect(option(page, '일치하는 지역이 없어요.')).toHaveAttribute('aria-disabled', 'true')
    expect(urlRegion(page)).toBe(OLD)
    await expect(card(page, 'legacy-only')).toBeVisible()
    await input.press('Escape')
    await expect(input).toHaveValue(OLD)
    const emptyDistrict = '경상남도 창원시 의창구'
    await input.fill('창원 의창구')
    await option(page, emptyDistrict).click()
    await expect.poll(() => urlRegion(page)).toBe(emptyDistrict)
    await expect(page.getByRole('heading', { name: '조건에 맞는 모임이 없어요' })).toBeVisible()
    await expect(card(page, 'legacy-only')).toHaveCount(0)
    await page.getByRole('button', { name: '지역 필터 해제', exact: true }).click()
    await expect.poll(() => urlRegion(page)).toBeNull()
    expect(new URL(page.url()).searchParams.get('menu')).toBe('일식')
    await expect(card(page, 'legacy-only')).toBeVisible()
    await expect(card(page, 'elsewhere')).toBeVisible()
    await input.fill('별빛')
    await option(page, OLD).click()
    await expect.poll(() => urlRegion(page)).toBe(OLD)
    await expect(card(page, 'elsewhere')).toHaveCount(0)
    await page.reload()
    await openFilters(page, width)
    await expect(input).toHaveValue(OLD)
    await expect(card(page, 'legacy-only')).toBeVisible()
  })
}
